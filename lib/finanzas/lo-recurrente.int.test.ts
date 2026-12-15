/**
 * lib/finanzas/lo-recurrente.int.test.ts — la tanda 3 del plan «Finanzas para 2027» contra una base REAL (con el SQL de
 * verdad: las columnas nuevas de `ServicioContratado` y `PlanDePago` y las tablas `DecisionDeSuscripcion`, `LineaDeVenta`
 * y `DecisionDeRecurrenteVendido`, con sus CHECK):
 *  · el tipo de cada servicio se guarda con quién y cuándo;
 *  · «Que siga sola desde…» deja el plan como suscripción (en el mismo servicio o en uno que lo continúa) y crea sus
 *    cuotas, una sola vez; lo que espera a Alex no se confirma hasta que dirección contesta;
 *  · «Facturar desde…» crea el servicio de una línea vendida, y «No se factura» pide la razón;
 *  · el contrato que terminó (ACCCSA) marca la venta y termina los servicios sin cuotas pendientes.
 * Correr con la base local: `npm run test:int`.
 */
import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));

import { prisma } from "@/lib/db/prisma";
import { CobranzaError, generateCobros, setPlanActivo } from "@/lib/cobranza/mutations";
import { cargarListaDeTipos, cargarRecurrentesVendidos, cargarSuscripcionesPropuestas } from "./lo-recurrente-server";
import { confirmarTipos, decidirRecurrenteVendido, decidirSuscripcion, responderSuscripcion } from "./lo-recurrente-escritura-server";
import { marcarContratoTerminado } from "@/lib/ventas/amarre-de-ventas-escritura-server";
import { copiarLineasDeVentas } from "@/lib/ventas/lineas-de-venta";

const AHORA = new Date("2026-12-14T15:00:00Z");
const HOY = "2026-12-14";
const ALEX = "alex@smarteam.test";
const MJ = "mj@smarteam.test";
let deal = 19_000;
let item = 7_000;

async function cliente(nombre: string) {
  const client = await prisma.client.create({ data: { name: nombre } });
  const cuenta = await prisma.cuentaFinanciera.create({ data: { clientId: client.id, viaCobro: "ODOO" } });
  return { client, cuenta };
}

/** Un servicio mensual con su plan parejo y sus cuotas, como los carga Cobranza. */
async function mensualConPlan(cuentaId: string, descripcion: string, mensual: number, meses: number, inicio: string) {
  const s = await prisma.servicioContratado.create({
    data: {
      cuentaId, tipoServicio: "CONECTOR", modalidad: "RECURRENTE", montoTotal: mensual * meses, moneda: "USD", descripcion,
      fechaInicioFacturacion: new Date(`${inicio}T00:00:00Z`), duracionMeses: meses,
    },
  });
  await setPlanActivo(s.id, { template: "PAREJO", numCuotas: meses, cuotas: [] });
  await generateCobros(s.id, MJ, HOY);
  return s;
}

function venta(clientId: string, nombre: string, monto: number, fechaCierre: string) {
  return prisma.ventaGanada.create({
    data: {
      hubspotDealId: String(deal++), nombre, fechaCierre: new Date(`${fechaCierre}T00:00:00Z`), monto, montoConvertidoHubspot: monto, moneda: "USD",
      pipelineId: "default", etapaId: "closedwon", sincronizadoEn: AHORA, clientId,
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

const periodos = async (servicioId: string) =>
  (await prisma.cobro.findMany({ where: { servicioId }, orderBy: { periodo: "asc" }, select: { periodo: true } })).map((c) => c.periodo);

describe("el tipo de cada servicio (tanda 3.1)", () => {
  it("confirmar guarda el tipo con quién y cuándo, y sale de la lista; la base no acepta un tipo inventado", async () => {
    const n = await cliente("Ferretería Noelito");
    const s = await prisma.servicioContratado.create({
      data: { cuentaId: n.cuenta.id, tipoServicio: "CONECTOR", modalidad: "RECURRENTE", montoTotal: 289, moneda: "USD", descripcion: "conectores-saas: Smartflow Noelito" },
    });
    const antes = await cargarListaDeTipos();
    expect(antes.pendientes.find((f) => f.servicioId === s.id)?.propuesto).toMatchObject({ tipo: "SMARTFLOW", seguro: true });

    expect(await confirmarTipos([{ servicioId: s.id, tipo: "SMARTFLOW" }], "MJ@Smarteam.test")).toEqual({ confirmados: 1 });
    const fila = await prisma.servicioContratado.findUniqueOrThrow({ where: { id: s.id } });
    expect([fila.tipoFinanzas, fila.tipoFinanzasPor, fila.tipoFinanzasEn !== null]).toEqual(["SMARTFLOW", MJ, true]);
    expect((await cargarListaDeTipos()).pendientes.some((f) => f.servicioId === s.id)).toBe(false);

    await expect(prisma.servicioContratado.update({ where: { id: s.id }, data: { tipoFinanzas: "CAFE" } })).rejects.toThrow();
    // Las tres columnas van juntas.
    await expect(prisma.servicioContratado.update({ where: { id: s.id }, data: { tipoFinanzasPor: null } })).rejects.toThrow();
    expect((await rechazo(confirmarTipos([{ servicioId: "no-existe", tipo: "HOSTING" }], MJ))).status).toBe(404);
  });
});

describe("lo mensual que sigue solo (tanda 3.2)", () => {
  it("un servicio de 12 cuotas que se sigue facturando: lo continúa una suscripción desde enero, una sola vez", async () => {
    const amc = await cliente("AMC");
    const s = await mensualConPlan(amc.cuenta.id, "conectores-saas: Smartflow AMC", 250, 12, "2026-01-05");
    expect(await periodos(s.id)).toHaveLength(12);

    const lista = await cargarSuscripcionesPropuestas(HOY);
    expect(lista.propuestas.find((p) => p.servicioId === s.id)).toMatchObject({ desde: "2027-01", montoMensual: 250, enElMismoServicio: false, estado: "PROPUESTA" });

    // Un mes que ya tiene cuota no se acepta: la cobraría dos veces.
    expect((await rechazo(decidirSuscripcion({ servicioId: s.id, decision: "SIGUE_SOLA", desdePeriodo: "2026-12" }, MJ, HOY))).status).toBe(409);

    const r = await decidirSuscripcion({ servicioId: s.id, decision: "SIGUE_SOLA", desdePeriodo: "2027-01" }, MJ, HOY);
    expect(r).toMatchObject({ desde: "2027-01", aviso: null });
    expect(r.nuevoServicioId).not.toBeNull();
    const nuevo = await prisma.servicioContratado.findUniqueOrThrow({ where: { id: r.nuevoServicioId! }, include: { planes: true } });
    expect([Number(nuevo.montoTotal), nuevo.duracionMeses, nuevo.tipoFinanzas, nuevo.planes.map((p) => [p.template, p.activo])]).toEqual([250, null, "SMARTFLOW", [["SUSCRIPCION", true]]]);
    expect((await periodos(nuevo.id))[0]).toBe("2027-01");
    expect(r.cuotas).toBeGreaterThan(0);
    // El de hoy no cambia de monto y sus 12 cuotas siguen; como diciembre todavía no se cobra, sigue activo con su fin escrito.
    expect(await periodos(s.id)).toHaveLength(12);
    const original = await prisma.servicioContratado.findUniqueOrThrow({ where: { id: s.id } });
    expect([original.estado, Number(original.montoTotal), original.contratoFin?.toISOString().slice(0, 10)]).toEqual(["ACTIVO", 3000, "2026-12-31"]);

    // Sale de la lista y el segundo clic no crea otro.
    expect((await cargarSuscripcionesPropuestas(HOY)).propuestas.some((p) => p.servicioId === s.id)).toBe(false);
    expect((await rechazo(decidirSuscripcion({ servicioId: s.id, decision: "SIGUE_SOLA", desdePeriodo: "2027-01" }, MJ, HOY))).status).toBe(409);
    expect(await prisma.servicioContratado.count({ where: { cuentaId: amc.cuenta.id } })).toBe(2);
  });

  it("si el servicio ya cobra su monto cada mes, la suscripción queda en el mismo, sin duración, desde el mes elegido", async () => {
    const iia = await cliente("IIA");
    const s = await prisma.servicioContratado.create({
      data: {
        cuentaId: iia.cuenta.id, tipoServicio: "WEB", modalidad: "RECURRENTE", montoTotal: 60, moneda: "USD", descripcion: "continuidad-web: Hosting IIA",
        fechaInicioFacturacion: new Date("2026-01-05T00:00:00Z"), duracionMeses: 12, contratoFin: new Date("2026-12-31T00:00:00Z"),
      },
    });
    // Las 12 cuotas del histórico, importadas sin número de cuota (como las de la hoja de Alex).
    for (let m = 1; m <= 12; m++) {
      const periodo = `2026-${String(m).padStart(2, "0")}`;
      await prisma.cobro.create({
        data: { servicioId: s.id, cuentaId: iia.cuenta.id, periodo, fechaProgramada: new Date(`${periodo}-28T00:00:00Z`), monto: 60, moneda: "USD", estado: m < 12 ? "COBRADO" : "POR_COBRAR", origen: "IMPORTACION" },
      });
    }
    const r = await decidirSuscripcion({ servicioId: s.id, decision: "SIGUE_SOLA", desdePeriodo: "2027-01", nota: "Lo dijo Alex" }, MJ, HOY);
    expect(r.nuevoServicioId).toBeNull();
    const despues = await prisma.servicioContratado.findUniqueOrThrow({ where: { id: s.id }, include: { planes: { where: { activo: true } } } });
    // Sin duración y sin el fin de diciembre: la suscripción no se corta.
    expect([despues.duracionMeses, despues.contratoFin, despues.planes.map((p) => [p.template, p.desdePeriodo])]).toEqual([null, null, [["SUSCRIPCION", "2027-01"]]]);
    // Ninguna cuota antes de enero de 2027: las de 2026 son las importadas y no se duplican.
    const todas = await periodos(s.id);
    expect(todas.filter((p) => p < "2027-01")).toHaveLength(12);
    expect(todas.filter((p) => p >= "2027-01")).toEqual(["2027-01", "2027-02", "2027-03"]);
    // Otra vuelta del motor (el corte) no inventa los meses de antes.
    await generateCobros(s.id, MJ, HOY);
    expect(await periodos(s.id)).toEqual(todas);
    const decision = await prisma.decisionDeSuscripcion.findFirstOrThrow({ where: { servicioId: s.id } });
    expect([decision.decision, decision.desdePeriodo, decision.nota, decision.decididoPor]).toEqual(["SIGUE_SOLA", "2027-01", "Lo dijo Alex", MJ]);

    // Editar el plan en Cobranza (otra nota) conserva el «desde», y los cortes de los meses que siguen no rellenan 2026.
    await setPlanActivo(s.id, { template: "SUSCRIPCION", numCuotas: null, cuotas: [], notas: "Ajuste de Cobranza" });
    expect((await prisma.planDePago.findFirstOrThrow({ where: { servicioId: s.id, activo: true } })).desdePeriodo).toBe("2027-01");
    for (const dia of ["2027-02-15", "2027-04-01"]) {
      await generateCobros(s.id, MJ, dia);
      const ahora = await periodos(s.id);
      expect(ahora.filter((p) => p < "2027-01")).toHaveLength(12);
      expect(new Set(ahora).size).toBe(ahora.length);
    }
    // Pasarlo a otro plan y volver a suscripción lo pierde a propósito: ese plan ya no es el que se confirmó aquí.
    await setPlanActivo(s.id, { template: "PAREJO", numCuotas: 12, cuotas: [] });
    await setPlanActivo(s.id, { template: "SUSCRIPCION", numCuotas: null, cuotas: [] });
    expect((await prisma.planDePago.findFirstOrThrow({ where: { servicioId: s.id, activo: true } })).desdePeriodo).toBeNull();
  });

  it("FACO · Honda espera a Alex: no se confirma hasta que dirección dice que sigue", async () => {
    const h = await cliente("Honda Costa Rica");
    const s = await mensualConPlan(h.cuenta.id, "continuidad-crm: Revenue Operations FACO", 4000, 12, "2026-04-10");
    expect((await cargarSuscripcionesPropuestas(HOY)).propuestas.find((p) => p.servicioId === s.id)).toMatchObject({ estado: "ESPERA_A_ALEX", desde: "2027-04" });
    expect((await rechazo(decidirSuscripcion({ servicioId: s.id, decision: "SIGUE_SOLA" }, MJ, HOY))).message).toContain("Espera a Alex");
    // «No es mensual» tampoco: la pregunta tiene que llegarle a Alex (la pantalla no muestra el botón; el servidor lo frena).
    expect((await rechazo(decidirSuscripcion({ servicioId: s.id, decision: "NO_ES_MENSUAL" }, MJ, HOY))).message).toContain("Espera a Alex");

    await responderSuscripcion({ servicioId: s.id, respuesta: "SIGUE_DESPUES" }, ALEX, HOY);
    expect((await cargarSuscripcionesPropuestas(HOY)).propuestas.find((p) => p.servicioId === s.id)).toMatchObject({ estado: "PROPUESTA", respuesta: { texto: "Sí, sigue" } });
    const r = await decidirSuscripcion({ servicioId: s.id, decision: "SIGUE_SOLA" }, MJ, HOY);
    expect(r.desde).toBe("2027-04");
  });

  it("la base no acepta una suscripción «desde» sin mes ni un «desde» en un plan que no es de suscripción", async () => {
    await expect(prisma.decisionDeSuscripcion.create({ data: { servicioId: "x", decision: "SIGUE_SOLA", decididoPor: MJ } })).rejects.toThrow();
    const c = await cliente("Otra");
    const s = await prisma.servicioContratado.create({ data: { cuentaId: c.cuenta.id, tipoServicio: "OTRO", modalidad: "PROYECTO", montoTotal: 100, moneda: "USD" } });
    await expect(prisma.planDePago.create({ data: { servicioId: s.id, template: "PAREJO", numCuotas: 2, desdePeriodo: "2027-01" } })).rejects.toThrow();
  });
});

describe("recurrente vendido sin facturar (tanda 3.3)", () => {
  it("«Facturar desde…» crea el servicio con sus cuotas una sola vez; «No se factura» pide la razón", async () => {
    const d = await cliente("DISTELSA");
    const v = await venta(d.client.id, "DISTELSA - SAP", 3_600, "2026-01-20");
    const conector = String(item++);
    const otra = String(item++);
    await prisma.lineaDeVenta.createMany({
      data: [
        { ventaId: v.id, hubspotLineItemId: conector, nombre: "Smarteam SAP ↔ HubSpot Connector", cantidad: 1, precio: 300, monto: 300, moneda: "USD", frecuencia: "monthly", sincronizadoEn: AHORA },
        { ventaId: v.id, hubspotLineItemId: otra, nombre: "Hosting web DISTELSA", cantidad: 1, precio: 65, monto: 65, moneda: "USD", frecuencia: "monthly", plazoMeses: 6, sincronizadoEn: AHORA },
      ],
    });
    const lista = await cargarRecurrentesVendidos(HOY);
    expect(lista.pendientes.filter((f) => f.ventaId === v.id).map((f) => [f.hubspotLineItemId, f.tipo, f.montoMensual, f.plazoMeses])).toEqual([
      [otra, "HOSTING", 65, 6],
      [conector, "SMARTFLOW", 300, null],
    ]);
    expect(lista.pendientes[0]!.notas.join(" ")).toContain("Alejandro Salas");

    const r = await decidirRecurrenteVendido({ hubspotLineItemId: conector, decision: "FACTURAR", desdePeriodo: "2027-01" }, MJ, HOY);
    const s = await prisma.servicioContratado.findUniqueOrThrow({ where: { id: r.servicioId! }, include: { planes: true } });
    expect([s.tipoServicio, Number(s.montoTotal), s.duracionMeses, s.tipoFinanzas, s.planes.map((p) => p.template)]).toEqual(["CONECTOR", 300, null, "SMARTFLOW", ["SUSCRIPCION"]]);
    expect((await periodos(s.id))[0]).toBe("2027-01");
    expect((await rechazo(decidirRecurrenteVendido({ hubspotLineItemId: conector, decision: "FACTURAR", desdePeriodo: "2027-01" }, MJ, HOY))).status).toBe(409);

    // Con plazo: cuotas parejas por esos meses.
    const conPlazo = await decidirRecurrenteVendido({ hubspotLineItemId: otra, decision: "FACTURAR", desdePeriodo: "2027-02" }, MJ, HOY);
    const h = await prisma.servicioContratado.findUniqueOrThrow({ where: { id: conPlazo.servicioId! }, include: { planes: true } });
    expect([Number(h.montoTotal), h.duracionMeses, h.planes.map((p) => [p.template, p.numCuotas])]).toEqual([390, 6, [["PAREJO", 6]]]);
    expect(await periodos(h.id)).toEqual(["2027-02", "2027-03", "2027-04", "2027-05", "2027-06", "2027-07"]);

    const despues = await cargarRecurrentesVendidos(HOY);
    expect(despues.pendientes.some((f) => f.ventaId === v.id)).toBe(false);
  });

  it("sin cuenta de cobro no se factura; «No se factura» guarda la razón; la base no acepta uno sin razón", async () => {
    const p = await prisma.client.create({ data: { name: "Grupo Printer" } });
    const v = await venta(p.id, "Grupo Printer - WhatsApp", 4_000, "2026-11-25");
    const id = String(item++);
    await prisma.lineaDeVenta.create({ data: { ventaId: v.id, hubspotLineItemId: id, nombre: "Conector WhatsApp", precio: 200, monto: 200, moneda: "USD", frecuencia: "monthly", sincronizadoEn: AHORA } });
    expect((await rechazo(decidirRecurrenteVendido({ hubspotLineItemId: id, decision: "FACTURAR", desdePeriodo: "2027-01" }, MJ, HOY))).message).toContain("cuenta de cobro");
    expect((await rechazo(decidirRecurrenteVendido({ hubspotLineItemId: id, decision: "NO_SE_FACTURA", razon: "  " }, MJ, HOY))).status).toBe(400);
    await decidirRecurrenteVendido({ hubspotLineItemId: id, decision: "NO_SE_FACTURA", razon: "Lo confirma Alejandro Salas" }, MJ, HOY);
    expect((await cargarRecurrentesVendidos(HOY)).decididos.find((x) => x.hubspotLineItemId === id)?.texto).toBe("No se factura: Lo confirma Alejandro Salas");
    await expect(prisma.decisionDeRecurrenteVendido.create({ data: { hubspotLineItemId: "1", ventaId: v.id, decision: "NO_SE_FACTURA", decididoPor: MJ } })).rejects.toThrow();
  });

  it("la copia de líneas: un lote que falla o un trato que no vuelve no borra nada; una línea quitada sí; una igual no se reescribe", async () => {
    const c = await cliente("Iberorutas");
    const v = await venta(c.client.id, "Iberorutas - QuickBooks", 1_800, "2026-03-02");
    const props = (nombre: string, precio: string) => ({ name: nombre, price: precio, quantity: "1", amount: precio, hs_line_item_currency_code: "USD", recurringbillingfrequency: "monthly" });
    const hs = (asociaciones: Record<string, string[]>, lineas: Record<string, Record<string, string>>, fallan = false) => ({
      apiRequest: async ({ path, body }: { method: string; path: string; body?: unknown }) => {
        const ids = (body as { inputs: Array<{ id: string }> }).inputs.map((i) => i.id);
        if (path.includes("associations")) {
          return { ok: true, status: 207, json: async () => ({ results: ids.filter((id) => asociaciones[id]).map((id) => ({ from: { id }, to: asociaciones[id]!.map((t) => ({ toObjectId: t })) })) }) };
        }
        if (fallan) return { ok: false, status: 500, json: async () => ({}) };
        return { ok: true, status: 200, json: async () => ({ results: ids.filter((id) => lineas[id]).map((id) => ({ id, properties: lineas[id] })) }) };
      },
    });
    const ventas = new Map([["d-ibero", v.id]]);
    const dos = { L1: props("SAAS - Conector QuickBooks", "83.3333"), L2: props("Hosting", "65") };
    expect(await copiarLineasDeVentas(hs({ "d-ibero": ["L1", "L2"] }, dos), ventas, AHORA)).toEqual({ copiadas: 2, borradas: 0, errores: [] });
    // Igual que antes (con un precio de más de dos decimales): no se reescribe.
    expect(await copiarLineasDeVentas(hs({ "d-ibero": ["L1", "L2"] }, dos), ventas, AHORA)).toEqual({ copiadas: 0, borradas: 0, errores: [] });
    // Falla la lectura de las líneas: nada se borra.
    const falla = await copiarLineasDeVentas(hs({ "d-ibero": ["L1"] }, dos, true), ventas, AHORA);
    expect([falla.borradas, falla.errores.length]).toEqual([0, 1]);
    // El trato no vino en la respuesta (un 207 con error): nada se borra.
    expect((await copiarLineasDeVentas(hs({}, dos), ventas, AHORA)).borradas).toBe(0);
    expect(await prisma.lineaDeVenta.count({ where: { ventaId: v.id } })).toBe(2);
    // Le quitaron una línea en HubSpot: esa se borra, la otra queda.
    expect((await copiarLineasDeVentas(hs({ "d-ibero": ["L1"] }, dos), ventas, AHORA)).borradas).toBe(1);
    expect((await prisma.lineaDeVenta.findMany({ where: { ventaId: v.id } })).map((l) => [l.hubspotLineItemId, Number(l.precio)])).toEqual([["L1", 83.33]]);
  });

  it("borrar la venta borra sus líneas", async () => {
    const c = await cliente("Spectrum");
    const v = await venta(c.client.id, "Spectrum - SAAS 6 meses", 600, "2026-06-03");
    await prisma.lineaDeVenta.create({ data: { ventaId: v.id, hubspotLineItemId: String(item++), nombre: "SAAS - Conector posventa", cantidad: 6, precio: 100, monto: 600, sincronizadoEn: AHORA } });
    await prisma.ventaGanada.delete({ where: { id: v.id } });
    expect(await prisma.lineaDeVenta.count({ where: { ventaId: v.id } })).toBe(0);
  });
});

describe("el contrato que terminó (tanda 3.4)", () => {
  it("ACCCSA: la venta no genera cobro y los servicios sin cuotas pendientes quedan terminados en junio", async () => {
    const a = await cliente("ACCCSA");
    const v = await venta(a.client.id, "ACCCSA - CONTRATO 2026", 25_200, "2026-01-19");
    const cerrado = await prisma.servicioContratado.create({ data: { cuentaId: a.cuenta.id, tipoServicio: "OTRO", modalidad: "RECURRENTE", montoTotal: 2_100, moneda: "USD", descripcion: "Contrato 2026" } });
    // Uno que se facturó y cobró en julio: termina, pero su fin no queda antes de esa cuota.
    const stand = await prisma.servicioContratado.create({ data: { cuentaId: a.cuenta.id, tipoServicio: "SOPORTE", modalidad: "PROYECTO", montoTotal: 1_000, moneda: "USD", descripcion: "Stand" } });
    await prisma.cobro.create({ data: { servicioId: stand.id, cuentaId: a.cuenta.id, periodo: "2026-07", fechaProgramada: new Date("2026-07-15T00:00:00Z"), monto: 500, moneda: "USD", estado: "COBRADO", origen: "MANUAL" } });
    const conPendiente = await prisma.servicioContratado.create({ data: { cuentaId: a.cuenta.id, tipoServicio: "OTRO", modalidad: "PROYECTO", montoTotal: 500, moneda: "USD", descripcion: "Ajuste" } });
    // Uno que empezó después de junio (una renovación) no es de ese contrato: ni se termina ni se nombra.
    const renovacion = await prisma.servicioContratado.create({
      data: { cuentaId: a.cuenta.id, tipoServicio: "OTRO", modalidad: "RECURRENTE", montoTotal: 900, moneda: "USD", descripcion: "Renovación 2027", fechaInicioFacturacion: new Date("2027-02-01T00:00:00Z") },
    });
    await prisma.cobro.create({ data: { servicioId: conPendiente.id, cuentaId: a.cuenta.id, periodo: "2026-07", fechaProgramada: new Date("2026-07-05T00:00:00Z"), monto: 500, moneda: "USD", estado: "POR_COBRAR", origen: "MANUAL" } });

    const r = await marcarContratoTerminado(v.id, MJ);
    expect({ ...r, terminados: [...r.terminados].sort() }).toEqual({ venta: "ACCCSA - CONTRATO 2026", terminados: ["Contrato 2026", "Stand"], siguenActivos: ["Ajuste"] });
    expect((await prisma.servicioContratado.findUniqueOrThrow({ where: { id: stand.id } })).contratoFin?.toISOString().slice(0, 10)).toBe("2026-07-31");
    const fila = await prisma.ventaGanada.findUniqueOrThrow({ where: { id: v.id } });
    expect([fila.noGeneraCobroMotivo, fila.noGeneraCobroPor]).toEqual(["El contrato terminó en junio de 2026 (Alex, 14 dic).", MJ]);
    const s = await prisma.servicioContratado.findUniqueOrThrow({ where: { id: cerrado.id } });
    expect([s.estado, s.contratoFin?.toISOString().slice(0, 10)]).toEqual(["FINALIZADO", "2026-06-30"]);
    expect((await prisma.servicioContratado.findUniqueOrThrow({ where: { id: conPendiente.id } })).estado).toBe("ACTIVO");
    expect((await prisma.servicioContratado.findUniqueOrThrow({ where: { id: renovacion.id } })).estado).toBe("ACTIVO");
    // Una venta de ACCCSA ganada después de junio no trae el botón y el servidor la rechaza.
    const nueva = await venta(a.client.id, "ACCCSA - RENOVACIÓN 2027", 9_000, "2027-02-10");
    expect((await rechazo(marcarContratoTerminado(nueva.id, MJ))).status).toBe(409);

    // Otro cliente: Nexus no sabe que su contrato terminó.
    const w = await cliente("Wherex");
    const otra = await venta(w.client.id, "Wherex - Deal", 8_500, "2026-05-14");
    expect((await rechazo(marcarContratoTerminado(otra.id, MJ))).status).toBe(409);
  });
});
