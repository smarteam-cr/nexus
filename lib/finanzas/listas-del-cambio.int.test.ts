/**
 * lib/finanzas/listas-del-cambio.int.test.ts — las listas que preparan el cambio de fuente, contra una base REAL (con el
 * SQL de verdad: los CHECK de `CuotaSinFactura` y `ReexpresionDelMes`): «Cobros sin factura» con su propuesta, el clic que
 * amarra por el chokepoint, la marca «no tiene factura», y la reexpresión de un mes cerrado que nunca toca
 * `CierreMes.numeros` (plan «Finanzas sin diferencias», paso 7). Correr con la base local: `npm run test:int`.
 */
import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));

import { prisma } from "@/lib/db/prisma";
import { CobranzaError } from "@/lib/cobranza/mutations";
import { amarrarCuota, cargarCuotasSinFactura, marcarSinFactura, quitarMarcaSinFactura } from "./cuotas-sin-factura-server";
import { cargarReexpresion, reexpresarMes } from "./reexpresion-server";

const AHORA = new Date("2026-12-13T15:00:00Z");
const HOY = "2026-12-13";
const QUIEN = "alex@smarteam.test";
let moveId = 50;

async function cuenta(nombre: string) {
  const client = await prisma.client.create({ data: { name: nombre } });
  const c = await prisma.cuentaFinanciera.create({ data: { clientId: client.id, viaCobro: "ODOO" } });
  const servicio = await prisma.servicioContratado.create({
    data: { cuentaId: c.id, tipoServicio: "OTRO", modalidad: "RECURRENTE", montoTotal: 12000, moneda: "USD", descripcion: "Programa" },
  });
  return { cuenta: c, servicio };
}

async function odoo(cuentaId: string, fecha: string, neto: number, extra: Record<string, unknown> = {}) {
  const id = moveId++;
  const total = Math.round(neto * 113) / 100;
  return prisma.facturaOdoo.create({
    data: {
      odooMoveId: id, numero: `FAC/2026/${String(id).padStart(4, "0")}`, moveType: "out_invoice", state: "posted", paymentState: "paid",
      invoiceDate: new Date(`${fecha}T00:00:00Z`), montoNeto: neto, montoTotal: total, montoResidual: 0, montoImpuesto: total - neto,
      montoTotalSigned: total, moneda: "USD", odooPartnerId: id, odooPartnerNombre: "Cliente", sincronizadoEn: AHORA, cuentaId, ...extra,
    },
  });
}

/** Una cuota cobrada. `emision: null` = cobrada sin fecha de emisión (las importadas). */
function cobrada(a: Awaited<ReturnType<typeof cuenta>>, periodo: string, monto: number, extra: { emision?: string | null; numeroFactura?: string } = {}) {
  const emision = extra.emision === undefined ? `${periodo}-12` : extra.emision;
  return prisma.cobro.create({
    data: {
      servicioId: a.servicio.id, cuentaId: a.cuenta.id, periodo, fechaProgramada: new Date(`${periodo}-15T00:00:00Z`), monto, moneda: "USD",
      estado: "COBRADO", fechaEmision: emision ? new Date(`${emision}T00:00:00Z`) : null, facturadoPor: emision ? QUIEN : null,
      facturadoEn: emision ? AHORA : null, fechaCobro: new Date(`${periodo}-28T00:00:00Z`), confirmadoPor: QUIEN, confirmadoEn: AHORA,
      numeroFactura: extra.numeroFactura ?? null, numeroFacturaPor: extra.numeroFactura ? QUIEN : null, numeroFacturaEn: extra.numeroFactura ? AHORA : null,
    },
  });
}

async function rechazo(p: Promise<unknown>): Promise<CobranzaError> {
  try {
    await p;
  } catch (e) {
    if (e instanceof CobranzaError) return e;
    throw e;
  }
  throw new Error("se esperaba un rechazo");
}

describe("«Cobros sin factura», con filas reales", () => {
  it("propone la factura probable, amarra por el chokepoint y marca «no tiene factura»", async () => {
    const wherex = await cuenta("Wherex");
    const otra = await cuenta("Publimark");
    const mayo = await odoo(wherex.cuenta.id, "2026-05-10", 1000);
    const julio = await odoo(wherex.cuenta.id, "2026-07-01", 500);
    const ajena = await odoo(otra.cuenta.id, "2026-05-10", 777);
    // Mercury: INV-78 de Wherex (por su cliente emparejado).
    await prisma.clienteMercury.create({ data: { mercuryCustomerId: "cli-w", nombre: "Wherex", cuentaId: wherex.cuenta.id, sincronizadoEn: AHORA } });
    await prisma.facturaMercury.create({
      data: {
        mercuryInvoiceId: "m-78", numero: "INV-78", invoiceDate: new Date("2026-08-02T00:00:00Z"), monto: 900, moneda: "USD", estado: "Paid",
        mercuryCustomerId: "cli-w", clienteNombre: "Wherex", creadaEnMercury: AHORA, actualizadaEnMercury: AHORA, sincronizadoEn: AHORA,
      },
    });

    const porMonto = await cobrada(wherex, "2026-05", 1130); // el total de FAC de mayo, con IVA
    const sinEmision = await cobrada(wherex, "2026-07", 500, { emision: null });
    const conTypo = await cobrada(wherex, "2026-08", 900, { numeroFactura: "IINV-78" });
    const sinNada = await cobrada(wherex, "2026-09", 777);
    // Una amarrada no está en la lista.
    await cobrada(wherex, "2026-10", 1000, { numeroFactura: mayo.numero });

    const lista = await cargarCuotasSinFactura(HOY);
    const de = (id: string) => lista.pendientes.find((c) => c.cobroId === id);
    expect(lista.pendientes.map((c) => c.cobroId).sort()).toEqual([porMonto.id, sinEmision.id, conTypo.id, sinNada.id].sort());
    // La de mayo ya la anota la cuota de octubre: no se propone (una factura anotada no es «libre»).
    expect(de(porMonto.id)?.propuesta).toBeNull();
    expect(de(sinEmision.id)?.propuesta).toMatchObject({ numero: julio.numero });
    expect(de(conTypo.id)).toMatchObject({ motivo: "NUMERO_QUE_NO_ESTA", numeroQueTiene: "IINV-78", propuesta: { numero: "INV-78" } });
    // La de otra cuenta, del mismo monto, nunca se propone ni se ofrece.
    expect(de(sinNada.id)?.propuesta).toBeNull();
    expect(de(sinNada.id)?.otras.map((f) => f.numero)).not.toContain(ajena.numero);

    // Amarrar a la factura de julio: le pone el número y, como no tenía emisión, la fecha de la factura. Con bitácora.
    await amarrarCuota(sinEmision.id, julio.numero, null, QUIEN);
    const amarrada = await prisma.cobro.findUniqueOrThrow({ where: { id: sinEmision.id } });
    expect(amarrada.numeroFactura).toBe(julio.numero);
    expect(amarrada.numeroFacturaPor).toBe(QUIEN);
    expect(amarrada.fechaEmision?.toISOString().slice(0, 10)).toBe("2026-07-01");
    expect(amarrada.estado).toBe("COBRADO");
    expect(Number(amarrada.monto)).toBe(500);
    expect((await prisma.bitacoraCobro.findMany({ where: { cobroId: sinEmision.id } })).some((b) => b.contenido.includes(julio.numero))).toBe(true);

    // Una factura de otra cuenta no se amarra.
    expect((await rechazo(amarrarCuota(sinNada.id, ajena.numero, null, QUIEN))).status).toBe(409);

    // Lo visto: alguien le corrigió el número a la cuota después de abrir la lista. El clic viejo no lo pisa.
    await prisma.cobro.update({ where: { id: conTypo.id }, data: { numeroFactura: "FAC/2026/9999" } });
    expect((await rechazo(amarrarCuota(conTypo.id, "INV-78", "IINV-78", QUIEN))).status).toBe(409);
    expect((await prisma.cobro.findUniqueOrThrow({ where: { id: conTypo.id } })).numeroFactura).toBe("FAC/2026/9999");

    // Una cuota que todavía no cuenta (programada, sin emisión ni número) no se marca.
    const programada = await prisma.cobro.create({
      data: { servicioId: wherex.servicio.id, cuentaId: wherex.cuenta.id, periodo: "2026-11", fechaProgramada: new Date("2026-11-15T00:00:00Z"), monto: 100, moneda: "USD" },
    });
    expect((await rechazo(marcarSinFactura(programada.id, null, QUIEN))).status).toBe(409);

    // «No tiene factura»: sale de pendientes y queda en marcadas, firmada; quitarla la devuelve.
    await marcarSinFactura(sinNada.id, "Pago en efectivo, sin factura", QUIEN);
    expect((await rechazo(marcarSinFactura(sinNada.id, null, QUIEN))).status).toBe(409);
    const conMarca = await cargarCuotasSinFactura(HOY);
    expect(conMarca.pendientes.map((c) => c.cobroId)).not.toContain(sinNada.id);
    expect(conMarca.pendientes.map((c) => c.cobroId)).not.toContain(sinEmision.id);
    expect(conMarca.marcadas.map((c) => [c.cobroId, c.marca?.por, c.marca?.nota])).toEqual([[sinNada.id, QUIEN, "Pago en efectivo, sin factura"]]);
    await quitarMarcaSinFactura(sinNada.id, "marco@smarteam.test");
    const sinMarca = await cargarCuotasSinFactura(HOY);
    expect(sinMarca.marcadas).toEqual([]);
    expect(sinMarca.pendientes.map((c) => c.cobroId)).toContain(sinNada.id);
    // Append-only: las dos filas quedan.
    expect(await prisma.cuotaSinFactura.count({ where: { cobroId: sinNada.id } })).toBe(2);
  });
});

describe("la reexpresión de un mes cerrado, con filas reales", () => {
  it("guarda lo recalculado, firmado, y nunca toca los números del cierre", async () => {
    const a = await cuenta("Electrocaribe");
    await odoo(a.cuenta.id, "2026-05-10", 1000);
    const numeros = { moneda: "USD", egresos: 0, facturado: 999, cobrado: 888, ingresosTotales: 999, huella: { gastos: {}, facturas: {} } };
    await prisma.cierreMes.create({ data: { periodo: "2026-05", estado: "CERRADO", cerradoPor: QUIEN, cerradoEn: AHORA, numeros } });

    // Un mes abierto no se reexpresa.
    expect(await cargarReexpresion("2026-06", HOY)).toBeNull();
    expect((await rechazo(reexpresarMes("2026-06", { facturado: 0, cobrado: 0 }, QUIEN, HOY))).status).toBe(409);

    const v = (await cargarReexpresion("2026-05", HOY))!;
    expect(v.alCerrar).toEqual({ facturado: 999, cobrado: 888 });
    expect(v.conFacturas.facturado).toBe(1000);
    expect(v.contraElCierre.facturado).toBe(1);
    expect(v.piezas.B).toBe(1000); // la factura sin cuota
    expect(v.confirmada).toBeNull();
    expect(v.alDia).toBe(false);

    // Sin la primera carga de las copias de los pagos, lo cobrado saldría en cero: no se puede confirmar.
    expect(v.noSePuede).not.toBeNull();
    expect((await rechazo(reexpresarMes("2026-05", { facturado: 1000, cobrado: 0 }, QUIEN, HOY))).status).toBe(409);
    // Con una sola de las dos (Odoo bien, Mercury nunca bien) tampoco: lo cobrado de Mercury saldría en cero.
    await prisma.cronJobState.create({ data: { id: "odoo-pagos-copia", lastResult: { ok: true, at: AHORA.toISOString() } } });
    await prisma.cronJobState.create({ data: { id: "mercury-pagos-copia", lastResult: { ok: false, at: AHORA.toISOString(), ultimaBuena: null } } });
    expect((await cargarReexpresion("2026-05", HOY))!.noSePuede).not.toBeNull();
    expect((await rechazo(reexpresarMes("2026-05", { facturado: 1000, cobrado: 0 }, QUIEN, HOY))).status).toBe(409);
    await prisma.cronJobState.update({ where: { id: "mercury-pagos-copia" }, data: { lastResult: { ok: true, at: AHORA.toISOString() } } });
    expect((await cargarReexpresion("2026-05", HOY))!.noSePuede).toBeNull();

    // Lo que vio la persona ya no es lo de ahora: 409 y nada guardado.
    expect((await rechazo(reexpresarMes("2026-05", { facturado: 1200, cobrado: 0 }, QUIEN, HOY))).status).toBe(409);
    expect(await prisma.reexpresionDelMes.count()).toBe(0);

    await reexpresarMes("2026-05", { facturado: v.conFacturas.facturado, cobrado: v.conFacturas.cobrado }, QUIEN, HOY);
    const fila = await prisma.reexpresionDelMes.findFirstOrThrow({ where: { periodo: "2026-05" } });
    expect(fila).toMatchObject({ motivo: "Cambio de fuente: facturas", reexpresadaPor: QUIEN });
    expect(fila.antes).toEqual({ facturado: 999, cobrado: 888 });
    expect(fila.despues).toMatchObject({ facturado: 1000, cobrado: 0 });
    expect(fila.huella).toMatchObject({ facturas: { "USD·SERVICIO": 1000 } });
    // ⛔ El cierre queda como estaba.
    expect((await prisma.cierreMes.findUniqueOrThrow({ where: { periodo: "2026-05" } })).numeros).toEqual(numeros);

    const despues = (await cargarReexpresion("2026-05", HOY))!;
    expect(despues.alDia).toBe(true);
    expect(despues.confirmada).toMatchObject({ por: QUIEN, cambioDesde: false });

    // Una factura nueva en el mes lo marca: ya no está al día y se puede volver a reexpresar.
    await odoo(a.cuenta.id, "2026-05-20", 50);
    const cambiado = (await cargarReexpresion("2026-05", HOY))!;
    expect(cambiado.confirmada?.cambioDesde).toBe(true);
    expect(cambiado.alDia).toBe(false);
  });
});

// ── Plan «Finanzas para 2027», tanda 1 (2026-12-14), con el SQL de verdad (los CHECK de RevisionDeFinanzas y la FK de
// PagoAHubspotAsignado) ─────────────────────────────────────────────────────────────────────────────────────────────
import { cargarCuentaDosVeces, decidirDoble } from "./cuenta-dos-veces-server";
import { descartarPropuesta } from "./cuotas-sin-factura-server";
import { asignarPagoAHubspot, cargarPagosAHubspot } from "./pagos-a-hubspot-server";
import { cargarFacturasPorConfirmar, cuantasFrenanLaFuente } from "./clase-de-factura-server";
import { cargarLicenciasPropuestas, descartarLicenciaPropuesta } from "./licencias-propuestas-server";

describe("«Cuenta dos veces», con filas reales", () => {
  it("queda el ingreso variable: borra la comisión (con su copia) y confirma la factura como «No es venta»", async () => {
    const insider = await cuenta("Insider Digital");
    const factura = await odoo(insider.cuenta.id, "2026-06-01", 5226);
    await prisma.comisionPartner.create({
      data: { partner: "Insider Digital", monto: 5226, moneda: "USD", fecha: new Date("2026-06-05T00:00:00Z"), estado: "COBRADO", confirmadoPor: QUIEN, confirmadoEn: AHORA, facturaAliado: factura.numero, registradoPor: QUIEN },
    });
    await prisma.ingresoVariable.create({
      data: { concepto: "MDF Insider", monto: 5226, moneda: "USD", fecha: new Date("2026-06-05T00:00:00Z"), referenciaExterna: factura.numero, registradoPor: QUIEN },
    });
    const [par] = await cargarCuentaDosVeces(HOY);
    expect(par).toMatchObject({ tipo: "COMISION_E_INGRESO", propuesta: { decision: "QUEDA_EL_INGRESO" } });

    // Una opción que no es del par no se aplica.
    expect((await rechazo(decidirDoble({ clave: par!.clave, decision: "QUEDA_EL_INGRESO", borrar: "otro" }, QUIEN, HOY))).status).toBe(409);
    const r = await decidirDoble({ clave: par!.clave, decision: "QUEDA_EL_INGRESO", borrar: par!.propuesta!.borrar }, QUIEN, HOY);
    expect(r).toEqual({ borrado: "La comisión de Insider Digital", facturas: [factura.numero] });
    expect(await prisma.comisionPartner.count()).toBe(0);
    expect(await prisma.ingresoVariable.count()).toBe(1);
    const revisado = await prisma.revisionDeFinanzas.findFirstOrThrow();
    expect(revisado).toMatchObject({ tipo: "COMISION_E_INGRESO", decision: "QUEDA_EL_INGRESO", decididoPor: QUIEN });
    expect(revisado.borrado).toMatchObject({ modelo: "COMISION", fila: { partner: "Insider Digital", monto: "5226" } });
    expect(await prisma.claseConfirmada.findFirstOrThrow()).toMatchObject({ facturaOdooId: factura.id, clase: "NO_ES_VENTA", confirmadaPor: QUIEN });
    expect(await cargarCuentaDosVeces(HOY)).toEqual([]);
    // El mismo clic otra vez: el par ya no está.
    expect((await rechazo(decidirDoble({ clave: par!.clave, decision: "QUEDA_EL_INGRESO", borrar: par!.propuesta!.borrar }, QUIEN, HOY))).status).toBe(409);
  });

  it("«Son distintas» no borra nada y saca el par de la lista", async () => {
    const base = { partner: "Fruitpoint", monto: 1110, moneda: "USD" as const, registradoPor: QUIEN };
    await prisma.comisionPartner.create({ data: { ...base, fecha: new Date("2026-03-02T00:00:00Z"), estado: "COBRADO", confirmadoPor: QUIEN, confirmadoEn: AHORA } });
    await prisma.comisionPartner.create({ data: { ...base, fecha: new Date("2026-03-04T00:00:00Z") } });
    const [par] = await cargarCuentaDosVeces(HOY);
    // Sin una factura en común ni una nota de crédito, Nexus no propone cuál sobra.
    expect(par!.propuesta).toBeNull();
    await decidirDoble({ clave: par!.clave, decision: "SON_DISTINTAS", borrar: null }, QUIEN, HOY);
    expect(await prisma.comisionPartner.count()).toBe(2);
    expect(await cargarCuentaDosVeces(HOY)).toEqual([]);
  });

  it("«Anular» borra justo la por cobrar, y «Queda la comisión» borra el ingreso y confirma «Comisión»", async () => {
    const fruit = await cuenta("Fruitpoint");
    const f = await odoo(fruit.cuenta.id, "2026-03-02", 1110);
    const base = { partner: "Fruitpoint", monto: 1110, moneda: "USD" as const, registradoPor: QUIEN, facturaAliado: f.numero };
    const laCobrada = await prisma.comisionPartner.create({ data: { ...base, fecha: new Date("2026-03-02T00:00:00Z"), estado: "COBRADO", confirmadoPor: QUIEN, confirmadoEn: AHORA } });
    const laPorCobrar = await prisma.comisionPartner.create({ data: { ...base, fecha: new Date("2026-03-04T00:00:00Z") } });
    let [par] = await cargarCuentaDosVeces(HOY);
    expect(par!.propuesta).toMatchObject({ decision: "SE_ANULA", borrar: laPorCobrar.id, texto: `Anular la de ${f.numero} (por cobrar)` });
    await decidirDoble({ clave: par!.clave, decision: "SE_ANULA", borrar: laPorCobrar.id }, QUIEN, HOY);
    expect((await prisma.comisionPartner.findMany()).map((c) => c.id)).toEqual([laCobrada.id]);

    const otra = await odoo(fruit.cuenta.id, "2026-04-02", 700);
    const ingreso = await prisma.ingresoVariable.create({
      data: { concepto: "Bono", monto: 700, moneda: "USD", fecha: new Date("2026-04-02T00:00:00Z"), referenciaExterna: otra.numero, registradoPor: QUIEN },
    });
    await prisma.comisionPartner.create({ data: { ...base, monto: 700, facturaAliado: otra.numero, fecha: new Date("2026-04-02T00:00:00Z") } });
    [par] = await cargarCuentaDosVeces(HOY);
    await decidirDoble({ clave: par!.clave, decision: "QUEDA_LA_COMISION", borrar: ingreso.id }, QUIEN, HOY);
    expect(await prisma.ingresoVariable.count()).toBe(0);
    expect(await prisma.comisionPartner.count()).toBe(2);
    expect(await prisma.claseConfirmada.findFirstOrThrow()).toMatchObject({ facturaOdooId: otra.id, clase: "COMISION" });
  });

  it("una comisión que otro par eligió conservar no se borra en el segundo", async () => {
    const ins = await cuenta("Insider Digital");
    const a = await odoo(ins.cuenta.id, "2026-06-01", 600);
    const b = await odoo(ins.cuenta.id, "2026-06-02", 400);
    const comision = await prisma.comisionPartner.create({
      data: { partner: "Insider Digital", monto: 1000, moneda: "USD", fecha: new Date("2026-06-05T00:00:00Z"), facturaAliado: `${a.numero} y ${b.numero}`, registradoPor: QUIEN },
    });
    const ingresoA = await prisma.ingresoVariable.create({
      data: { concepto: "MDF A", monto: 600, moneda: "USD", fecha: new Date("2026-06-05T00:00:00Z"), referenciaExterna: a.numero, registradoPor: QUIEN },
    });
    await prisma.ingresoVariable.create({
      data: { concepto: "MDF B", monto: 400, moneda: "USD", fecha: new Date("2026-06-05T00:00:00Z"), referenciaExterna: b.numero, registradoPor: QUIEN },
    });
    const pares = await cargarCuentaDosVeces(HOY);
    expect(pares).toHaveLength(2);
    // Otro monto y otras facturas: ninguno trae propuesta.
    expect(pares.map((p) => p.propuesta)).toEqual([null, null]);
    const conA = pares.find((p) => p.b.id === ingresoA.id)!;
    const conB = pares.find((p) => p.b.id !== ingresoA.id)!;
    await decidirDoble({ clave: conA.clave, decision: "QUEDA_LA_COMISION", borrar: ingresoA.id }, QUIEN, HOY);
    const [segundo] = await cargarCuentaDosVeces(HOY);
    expect(segundo!.opciones.map((o) => o.decision)).toEqual(["QUEDA_LA_COMISION", "SON_DISTINTAS"]);
    expect((await rechazo(decidirDoble({ clave: conB.clave, decision: "QUEDA_EL_INGRESO", borrar: comision.id }, QUIEN, HOY))).status).toBe(409);
    expect(await prisma.comisionPartner.count()).toBe(1);
  });
});

describe("el freno del interruptor mira desde 2026, con filas reales", () => {
  it("en mayo de 2027, una factura de 2026 con propuesta «Comisión» sigue en la lista y frena", async () => {
    const ins = await cuenta("Insider Digital");
    const f = await odoo(ins.cuenta.id, "2026-06-01", 5226);
    await prisma.comisionPartner.create({
      data: { partner: "Insider Digital", monto: 5226, moneda: "USD", fecha: new Date("2026-06-05T00:00:00Z"), facturaAliado: f.numero, registradoPor: QUIEN },
    });
    const enMayo = await cargarFacturasPorConfirmar("2027-05-01", new Date("2027-05-01T15:00:00Z"));
    expect(enMayo.pendientes.map((p) => [p.numero, p.propuesta])).toEqual([[f.numero, "COMISION"]]);
    expect(await cuantasFrenanLaFuente("2027-05-01", new Date("2027-05-01T15:00:00Z"))).toEqual({ comision: 1, noEsVenta: 0, total: 1 });
  });
});

describe("las programadas con su factura, con filas reales", () => {
  it("propone la factura a la programada, «No es esta factura» la saca y amarrar le pone número y emisión", async () => {
    const noelito = await cuenta("Ferreteria Noelito");
    const inv = await odoo(noelito.cuenta.id, "2026-12-01", 289);
    const cuota = await prisma.cobro.create({
      data: { servicioId: noelito.servicio.id, cuentaId: noelito.cuenta.id, periodo: "2026-12", fechaProgramada: new Date("2026-12-30T00:00:00Z"), monto: 289, moneda: "USD", estado: "PROGRAMADO" },
    });
    let lista = await cargarCuotasSinFactura(HOY);
    expect(lista.pendientes).toEqual([expect.objectContaining({ cobroId: cuota.id, programada: true, propuesta: expect.objectContaining({ numero: inv.numero }) })]);
    // «No tiene factura» no corre para una programada: todavía no cuenta.
    expect((await rechazo(marcarSinFactura(cuota.id, null, QUIEN))).status).toBe(409);

    await descartarPropuesta(cuota.id, inv.numero, QUIEN);
    expect((await cargarCuotasSinFactura(HOY)).pendientes).toEqual([]);
    await prisma.revisionDeFinanzas.deleteMany();

    lista = await cargarCuotasSinFactura(HOY);
    await amarrarCuota(cuota.id, lista.pendientes[0]!.propuesta!.numero, null, QUIEN);
    const despues = await prisma.cobro.findUniqueOrThrow({ where: { id: cuota.id } });
    expect(despues).toMatchObject({ numeroFactura: inv.numero, estado: "PROGRAMADO" });
    expect(despues.fechaEmision?.toISOString().slice(0, 10)).toBe("2026-12-01");
    expect((await cargarCuotasSinFactura(HOY)).pendientes).toEqual([]);
  });
});

describe("los pagos a HubSpot y la licencia propuesta, con filas reales", () => {
  it("lista el pago del banco de Odoo, lo asigna y «Sin asignar» no suma", async () => {
    const kolbi = await cuenta("kölbi");
    const pago = await prisma.movimientoBancoOdoo.create({
      data: {
        odooLineId: 9001, fecha: new Date("2026-10-28T00:00:00Z"), monto: -70524, moneda: "USD", referencia: "W/T-S22718 HUBSPOT, INC.", odooJournalId: 7,
        diario: "BAC Dolares (USD)", estadoEspejo: "CONCILIADA", vistaEn: AHORA, sincronizadoEn: AHORA,
      },
    });
    // Un cargo de HubSpot en colones no entra: el mínimo de 1.000 es en dólares.
    await prisma.movimientoBancoOdoo.create({
      data: {
        odooLineId: 9002, fecha: new Date("2026-11-03T00:00:00Z"), monto: -500000, moneda: "CRC", referencia: "HUBSPOT", odooJournalId: 8,
        diario: "VISA 7724 Colones", estadoEspejo: "CONCILIADA", vistaEn: AHORA, sincronizadoEn: AHORA,
      },
    });
    let r = await cargarPagosAHubspot(2026);
    expect(r).toMatchObject({ total: 70524, sinAsignar: 70524, porCliente: [] });
    expect(r.pagos).toHaveLength(1);
    expect(r.pagos[0]).toMatchObject({ fuente: "BANCO_ODOO", cuenta: "BAC Dolares (USD)", propuesta: null });
    await asignarPagoAHubspot({ fuente: "BANCO_ODOO", movimientoId: pago.id, cuentaId: kolbi.cuenta.id }, QUIEN);
    r = await cargarPagosAHubspot(2026);
    expect(r).toMatchObject({ sinAsignar: 0, porCliente: [{ cuentaId: kolbi.cuenta.id, monto: 70524 }] });
    await asignarPagoAHubspot({ fuente: "BANCO_ODOO", movimientoId: pago.id, cuentaId: null }, QUIEN);
    expect(await cargarPagosAHubspot(2026)).toMatchObject({ sinAsignar: 70524, porCliente: [] });
    expect((await rechazo(asignarPagoAHubspot({ fuente: "MERCURY", movimientoId: pago.id, cuentaId: null }, QUIEN))).status).toBe(404);
  });

  it("propone el contrato del servicio de licencias y «No es licencia» lo saca", async () => {
    const fundauna = await cuenta("Fundauna");
    const lic = await prisma.servicioContratado.create({
      data: { cuentaId: fundauna.cuenta.id, tipoServicio: "OTRO", modalidad: "RECURRENTE", montoTotal: 3111003, moneda: "CRC", descripcion: "Licenciamiento Mensual" },
    });
    for (const periodo of ["2026-12", "2027-01", "2027-02"]) {
      await prisma.cobro.create({
        data: { servicioId: lic.id, cuentaId: fundauna.cuenta.id, periodo, fechaProgramada: new Date(`${periodo}-28T00:00:00Z`), monto: 1037001, moneda: "CRC", estado: "PROGRAMADO" },
      });
    }
    const [p] = await cargarLicenciasPropuestas();
    expect(p!.datos).toMatchObject({ cuentaId: fundauna.cuenta.id, moneda: "CRC", montoContrato: 3111003, montoServicio: 0, desde: "2026-12-01", hasta: "2027-02-01" });
    await descartarLicenciaPropuesta(lic.id, QUIEN);
    expect(await cargarLicenciasPropuestas()).toEqual([]);
  });
});
