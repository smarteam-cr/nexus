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
