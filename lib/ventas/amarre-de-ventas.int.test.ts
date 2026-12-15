/**
 * lib/ventas/amarre-de-ventas.int.test.ts — la tanda 2 del plan «Finanzas para 2027» contra una base REAL (con el SQL de
 * verdad: las tablas `CostoDeLicencia`, `AmarreDeVenta` y `RespuestaSobreLaVenta`, con sus CHECK):
 *  · los costos de un contrato de licencias: lo que había en las tres columnas de antes se lee como el primer costo, y
 *    guardar el contrato los pasa a la tabla nueva sin perder nada;
 *  · la venta de un cliente que revende licencias no se amarra hasta que dirección responde qué es;
 *  · con «Sí, es solo el servicio» y la cuota del contrato, el plan de los tres meses (kölbi Q1) queda creado y amarrado,
 *    una sola vez;
 *  · la licencia de cada venta (14 dic): la que el cliente le paga a HubSpot sale de las ventas sin plan, de una mixta
 *    solo cuenta el servicio, y la corrección de una persona manda.
 * Correr con la base local: `npm run test:int`.
 */
import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));

import { prisma } from "@/lib/db/prisma";
import { CobranzaError } from "@/lib/cobranza/mutations";
import { actualizarLicencia } from "@/lib/finanzas/licencias-escritura-server";
import { cargarLicencias } from "@/lib/finanzas/licencias-server";
import { cargarAmarres } from "./amarre-de-ventas-server";
import { crearElPlanDelTrimestre, decidirAmarre, decidirLicenciaDeLaVenta, responderSobreLaVenta } from "./amarre-de-ventas-escritura-server";
import { cargarLicenciasDeLasVentas } from "./licencia-de-la-venta-server";
import { cargarVentasSinServicio } from "./ventas-sin-servicio-server";
import { medirVentasSinCobro } from "@/lib/cobranza/seguimiento-server";
import { NOTA_DEL_PLAN } from "./amarre-de-ventas";
import { clientesQueRevendenLicencias } from "@/lib/rentabilidad/queries";

const AHORA = new Date("2026-12-14T15:00:00Z");
const HOY = "2026-12-14";
const ALEX = "alex@smarteam.test";
const MJ = "mj@smarteam.test";
let deal = 9_000;

async function cliente(nombre: string) {
  const client = await prisma.client.create({ data: { name: nombre } });
  const cuenta = await prisma.cuentaFinanciera.create({ data: { clientId: client.id, viaCobro: "ODOO" } });
  return { client, cuenta };
}

/** El contrato en colones de kölbi del primer trimestre: ₡20.833.333 al mes, 34,7 % de servicio. */
function contratoEnColones(cuentaId: string, extra: Record<string, unknown> = {}) {
  return prisma.licenciaRevendida.create({
    data: {
      cuentaId, moneda: "CRC", montoContrato: 62_499_999, montoServicio: 21_687_500, proveedor: "HubSpot", fuente: "Contrato Q1 2027",
      creadoPor: ALEX, actualizadoPor: ALEX, ...extra,
    },
  });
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

describe("los costos de un contrato de licencias (tanda 2.1)", () => {
  it("lo de las columnas de antes es el primer costo; guardar lo pasa a la tabla y suma otro proveedor", async () => {
    const k = await cliente("kölbi");
    const l = await contratoEnColones(k.cuenta.id, { costoMonto: 9_000, costoMoneda: "USD", costoCadaMeses: 3 });
    expect((await cargarLicencias())[0]!.costos).toEqual([{ proveedor: "HubSpot", monto: 9_000, moneda: "USD", cadaMeses: 3 }]);

    const [antes] = await cargarLicencias();
    // Al guardar, el de HubSpot lleva sus dos meses de crédito (Alex, 14 dic) y se suma otro proveedor sin el dato.
    await actualizarLicencia(
      l.id,
      {
        ...antes!,
        costos: [
          // Lo de HubSpot, desde octubre de 2026 (14 dic: el costo de kölbi no es de todo el año).
          { ...antes!.costos[0]!, mesesDeCredito: 2, desdeMes: "2026-10" },
          { proveedor: "WhatsApp", monto: 400_000, moneda: "CRC", cadaMeses: 1, hastaMes: "2027-06" },
        ],
      },
      ALEX,
    );
    // Una pestaña de antes del deploy (un solo costo, sin la lista) no borra los demás: pide recargar.
    const vieja = await rechazo(actualizarLicencia(l.id, { ...antes!, costos: [{ ...antes!.costos[0]! }], sinListaDeCostos: true }, ALEX));
    expect([vieja.status, vieja.message]).toEqual([409, expect.stringContaining("recarga la página")]);
    const fila = await prisma.licenciaRevendida.findUniqueOrThrow({ where: { id: l.id } });
    expect([fila.costoMonto, fila.costoMoneda, fila.costoCadaMeses]).toEqual([null, null, null]);
    expect(await prisma.costoDeLicencia.count({ where: { licenciaId: l.id } })).toBe(2);
    expect((await cargarLicencias())[0]!.costos).toEqual([
      { proveedor: "HubSpot", monto: 9_000, moneda: "USD", cadaMeses: 3, mesesDeCredito: 2, desdeMes: "2026-10", hastaMes: null },
      { proveedor: "WhatsApp", monto: 400_000, moneda: "CRC", cadaMeses: 1, mesesDeCredito: null, desdeMes: null, hastaMes: "2027-06" },
    ]);
    // La base repite la regla: un mes mal escrito o al revés no entra aunque alguien se salte la validación.
    for (const meses of [{ desdeMes: "2026-13" }, { desdeMes: "2027-01", hastaMes: "2026-12" }]) {
      await expect(
        prisma.costoDeLicencia.create({ data: { licenciaId: l.id, proveedor: "HubSpot", monto: 1, moneda: "USD", cadaMeses: 1, creadoPor: ALEX, ...meses } }),
      ).rejects.toThrow();
    }

    // Quitar todos los costos los quita de verdad (no vuelve el de las columnas de antes).
    await actualizarLicencia(l.id, { ...antes!, costos: [] }, ALEX);
    expect((await cargarLicencias())[0]!.costos).toEqual([]);
  });
});

describe("el amarre de una venta, con filas reales (tanda 2.2)", () => {
  it("un cliente sin licencias: amarrar y «No es este servicio» guardan el clic, y vale el más nuevo", async () => {
    const w = await cliente("Wherex");
    const s = await prisma.servicioContratado.create({
      data: { cuentaId: w.cuenta.id, tipoServicio: "IMPLEMENTACION", modalidad: "PROYECTO", montoTotal: 8_500, moneda: "USD", descripcion: "Objeto Deal" },
    });
    const v = await venta(w.client.id, "Wherex - Nuevo tipo de objeto Deal", 8_500, "2026-05-14");
    await decidirAmarre({ ventaId: v.id, servicioId: s.id, decision: "AMARRA" }, MJ);
    const ventas = [{ id: v.id, nombre: v.nombre, fechaCierre: "2026-05-14", clientId: w.client.id, monto: 8_500, moneda: "USD", montoConvertidoHubspot: 8_500, noGeneraCobro: false }];
    const leer = () => cargarAmarres({ ventas, monedaPresentacion: "USD", tasas: [], grupos: new Map() });
    expect((await leer()).amarres.get(v.id)).toMatchObject({ estado: "AMARRADA", servicioIds: [s.id], amarradaPor: MJ });

    await new Promise((r) => setTimeout(r, 5));
    await decidirAmarre({ ventaId: v.id, servicioId: s.id, decision: "NO_ES", nota: "Es otro proyecto" }, MJ);
    expect((await leer()).amarres.get(v.id)!.estado).toBe("SIN_SERVICIO");
    // Un cliente que no revende licencias no tiene nada que responder.
    expect((await rechazo(responderSobreLaVenta({ ventaId: v.id, respuesta: "SERVICIO" }, ALEX))).status).toBe(409);
  });

  it("kölbi: sin la respuesta de dirección no se amarra; con «solo el servicio» y la cuota, el plan de enero a marzo, una vez", async () => {
    const k = await cliente("kölbi");
    await contratoEnColones(k.cuenta.id);
    const viejo = await prisma.servicioContratado.create({
      data: { cuentaId: k.cuenta.id, tipoServicio: "OTRO", modalidad: "RECURRENTE", montoTotal: 69_247_499.8, moneda: "CRC", descripcion: "Contrato 2026" },
    });
    const q1 = await venta(k.client.id, "EXTENSIÓN DE CONTRATO | KOLBI Q1", 48_000, "2026-12-07");

    expect((await rechazo(decidirAmarre({ ventaId: q1.id, servicioId: viejo.id, decision: "AMARRA" }, MJ))).status).toBe(409);
    expect((await rechazo(crearElPlanDelTrimestre(q1.id, MJ, HOY))).status).toBe(409);
    // «Sí, solo el servicio» sin la cuota no se guarda; una respuesta de la otra pregunta, tampoco.
    expect((await rechazo(responderSobreLaVenta({ ventaId: q1.id, respuesta: "SOLO_EL_SERVICIO" }, ALEX))).status).toBe(400);
    expect((await rechazo(responderSobreLaVenta({ ventaId: q1.id, respuesta: "LICENCIA" }, ALEX))).status).toBe(400);
    expect(await prisma.respuestaSobreLaVenta.count()).toBe(0);

    await responderSobreLaVenta({ ventaId: q1.id, respuesta: "SOLO_EL_SERVICIO", cuotaMensual: 20_833_333, moneda: "CRC" }, ALEX);
    const { servicioId, cuotas } = await crearElPlanDelTrimestre(q1.id, MJ, HOY);
    expect(cuotas).toBe(3);
    const s = await prisma.servicioContratado.findUniqueOrThrow({ where: { id: servicioId } });
    expect([Number(s.montoTotal), s.moneda, s.tipoServicio, s.modalidad, s.duracionMeses]).toEqual([62_499_999, "CRC", "OTRO", "RECURRENTE", 3]);
    const cobros = await prisma.cobro.findMany({ where: { servicioId }, orderBy: { periodo: "asc" }, select: { periodo: true, monto: true, estado: true } });
    expect(cobros.map((c) => [c.periodo, Number(c.monto), c.estado])).toEqual([
      ["2027-01", 20_833_333, "PROGRAMADO"],
      ["2027-02", 20_833_333, "PROGRAMADO"],
      ["2027-03", 20_833_333, "PROGRAMADO"],
    ]);
    // Dos clics no crean dos servicios.
    expect((await rechazo(crearElPlanDelTrimestre(q1.id, MJ, HOY))).status).toBe(409);
    expect(await prisma.servicioContratado.count({ where: { cuentaId: k.cuenta.id } })).toBe(2);

    const leido = await cargarAmarres({
      ventas: [{ id: q1.id, nombre: q1.nombre, fechaCierre: "2026-12-07", clientId: k.client.id, monto: 48_000, moneda: "USD", montoConvertidoHubspot: 48_000, noGeneraCobro: false }],
      monedaPresentacion: "USD",
      tasas: [],
      grupos: new Map(),
    });
    expect(leido.amarres.get(q1.id)).toMatchObject({ estado: "AMARRADA", servicioIds: [servicioId], amarradaPor: MJ });
    // Con el plan entero (plan activo y sus tres cuotas), «Terminar el plan» ya no se ofrece.
    expect(leido.amarres.get(q1.id)!.plan).toBeNull();
  });

  it("dos clics al mismo tiempo crean un solo servicio", async () => {
    const k = await cliente("kölbi");
    await contratoEnColones(k.cuenta.id);
    const q1 = await venta(k.client.id, "EXTENSIÓN DE CONTRATO | KOLBI Q1", 48_000, "2026-12-07");
    await responderSobreLaVenta({ ventaId: q1.id, respuesta: "SOLO_EL_SERVICIO", cuotaMensual: 20_833_333, moneda: "CRC" }, ALEX);
    const r = await Promise.allSettled([crearElPlanDelTrimestre(q1.id, MJ, HOY), crearElPlanDelTrimestre(q1.id, MJ, HOY)]);
    expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    expect(await prisma.servicioContratado.count({ where: { cuentaId: k.cuenta.id } })).toBe(1);
    expect(await prisma.cobro.count({ where: { cuentaId: k.cuenta.id } })).toBe(3);
  });

  it("dos ventas de la misma cuenta, al mismo tiempo, no crean dos servicios para los mismos meses", async () => {
    const k = await cliente("kölbi");
    await contratoEnColones(k.cuenta.id);
    const a = await venta(k.client.id, "EXTENSIÓN DE CONTRATO | KOLBI Q1", 48_000, "2026-12-07");
    const b = await venta(k.client.id, "KOLBI Q1 · anexo", 48_000, "2026-12-08");
    for (const v of [a, b]) await responderSobreLaVenta({ ventaId: v.id, respuesta: "SOLO_EL_SERVICIO", cuotaMensual: 20_833_333, moneda: "CRC" }, ALEX);
    const r = await Promise.allSettled([crearElPlanDelTrimestre(a.id, MJ, HOY), crearElPlanDelTrimestre(b.id, MJ, HOY)]);
    expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    expect(await prisma.servicioContratado.count({ where: { cuentaId: k.cuenta.id } })).toBe(1);
    expect(await prisma.cobro.count({ where: { cuentaId: k.cuenta.id } })).toBe(3);
  });

  it("no crea el plan si ya hay un servicio en esos meses, ni si el contrato de licencias no rige ahí", async () => {
    const k = await cliente("kölbi");
    const contrato = await contratoEnColones(k.cuenta.id);
    const q1 = await venta(k.client.id, "EXTENSIÓN DE CONTRATO | KOLBI Q1", 48_000, "2026-12-07");
    await responderSobreLaVenta({ ventaId: q1.id, respuesta: "SOLO_EL_SERVICIO", cuotaMensual: 20_833_333, moneda: "CRC" }, ALEX);

    // Cobranza ya cargó la extensión a mano: se amarra a esa, no se crea otra (se cobraría dos veces).
    const aMano = await prisma.servicioContratado.create({
      data: {
        cuentaId: k.cuenta.id, tipoServicio: "OTRO", modalidad: "RECURRENTE", montoTotal: 62_000_000, moneda: "CRC", descripcion: "Extensión Q1 a mano",
        fechaInicioFacturacion: new Date("2027-01-01T00:00:00Z"), duracionMeses: 3,
      },
    });
    const choca = await rechazo(crearElPlanDelTrimestre(q1.id, MJ, HOY));
    expect([choca.status, choca.message]).toEqual([409, expect.stringContaining("«Extensión Q1 a mano»")]);
    await prisma.servicioContratado.delete({ where: { id: aMano.id } });

    // El contrato termina en diciembre: sin él la cuota entera contaría como servicio.
    await prisma.licenciaRevendida.update({ where: { id: contrato.id }, data: { hasta: new Date("2026-12-31T00:00:00Z") } });
    const sinContrato = await rechazo(crearElPlanDelTrimestre(q1.id, MJ, HOY));
    expect([sinContrato.status, sinContrato.message]).toEqual([409, expect.stringContaining("enero de 2027, febrero de 2027, marzo de 2027")]);
    expect(await prisma.servicioContratado.count({ where: { cuentaId: k.cuenta.id } })).toBe(0);
  });

  it("un servicio en otra moneda no frena el plan; uno sin fecha que vale lo mismo, sí; y el plan entero no se vuelve a ofrecer", async () => {
    const k = await cliente("kölbi");
    await contratoEnColones(k.cuenta.id);
    const q1 = await venta(k.client.id, "EXTENSIÓN DE CONTRATO | KOLBI Q1", 48_000, "2026-12-07");
    await responderSobreLaVenta({ ventaId: q1.id, respuesta: "SOLO_EL_SERVICIO", cuotaMensual: 20_833_333, moneda: "CRC" }, ALEX);
    // La extensión cargada a mano sin fecha, esperando la confirmación: vale lo que el plan.
    const sinFecha = await prisma.servicioContratado.create({
      data: { cuentaId: k.cuenta.id, tipoServicio: "OTRO", modalidad: "RECURRENTE", montoTotal: 62_499_999, moneda: "CRC", descripcion: "Extensión sin fecha" },
    });
    expect((await rechazo(crearElPlanDelTrimestre(q1.id, MJ, HOY))).message).toContain("«Extensión sin fecha»");
    await prisma.servicioContratado.delete({ where: { id: sinFecha.id } });

    // El anexo en dólares cobra esos mismos meses, pero es otro contrato: el plan en colones se crea igual.
    await prisma.servicioContratado.create({
      data: {
        cuentaId: k.cuenta.id, tipoServicio: "OTRO", modalidad: "RECURRENTE", montoTotal: 30_000, moneda: "USD", descripcion: "Anexo en dólares",
        fechaInicioFacturacion: new Date("2027-01-01T00:00:00Z"), duracionMeses: 3,
      },
    });
    const { servicioId, cuotas } = await crearElPlanDelTrimestre(q1.id, MJ, HOY);
    expect(cuotas).toBe(3);
    const amarres = await cargarAmarres({
      ventas: [{ id: q1.id, nombre: q1.nombre, fechaCierre: "2026-12-07", clientId: k.client.id, monto: 48_000, moneda: "USD", montoConvertidoHubspot: 48_000, noGeneraCobro: false }],
      monedaPresentacion: "USD",
      tasas: [],
      grupos: new Map(),
    });
    expect(amarres.amarres.get(q1.id)).toMatchObject({ estado: "AMARRADA", servicioIds: [servicioId], plan: null });
  });

  it("un plan que quedó a medias (servicio y amarre sin cuotas) se termina con el segundo clic, sin crear otro servicio", async () => {
    const k = await cliente("kölbi");
    await contratoEnColones(k.cuenta.id);
    const q1 = await venta(k.client.id, "EXTENSIÓN DE CONTRATO | KOLBI Q1", 48_000, "2026-12-07");
    await responderSobreLaVenta({ ventaId: q1.id, respuesta: "SOLO_EL_SERVICIO", cuotaMensual: 20_833_333, moneda: "CRC" }, ALEX);
    const aMedias = await prisma.servicioContratado.create({
      data: {
        cuentaId: k.cuenta.id, tipoServicio: "OTRO", modalidad: "RECURRENTE", montoTotal: 62_499_999, moneda: "CRC", descripcion: "kölbi Q1",
        fechaInicioFacturacion: new Date("2027-01-01T00:00:00Z"), duracionMeses: 3,
      },
    });
    // El clic que lo dejó a medias fue hace cinco minutos (uno de hace menos de un minuto puede estar todavía poniendo las cuotas).
    const clic = { ventaId: q1.id, servicioId: aMedias.id, decision: "AMARRA", nota: NOTA_DEL_PLAN, decididoPor: MJ };
    const reciente = await prisma.amarreDeVenta.create({ data: clic });
    expect((await rechazo(crearElPlanDelTrimestre(q1.id, MJ, HOY))).message).toContain("está creando el plan");
    await prisma.amarreDeVenta.update({ where: { id: reciente.id }, data: { decididoEn: new Date(Date.now() - 5 * 60_000) } });

    expect(await crearElPlanDelTrimestre(q1.id, MJ, HOY)).toEqual({ servicioId: aMedias.id, cuotas: 3 });
    expect(await prisma.servicioContratado.count({ where: { cuentaId: k.cuenta.id } })).toBe(1);
    // Terminado, el tercer clic no hace nada.
    expect((await rechazo(crearElPlanDelTrimestre(q1.id, MJ, HOY))).status).toBe(409);
  });

  it("«Amarrar» solo a un servicio de la misma empresa", async () => {
    const w = await cliente("Wherex");
    const otra = await cliente("Cicadex");
    const s = await prisma.servicioContratado.create({
      data: { cuentaId: otra.cuenta.id, tipoServicio: "IMPLEMENTACION", modalidad: "PROYECTO", montoTotal: 8_500, moneda: "USD", descripcion: "De otra empresa" },
    });
    const v = await venta(w.client.id, "Wherex - Objeto Deal", 8_500, "2026-05-14");
    expect((await rechazo(decidirAmarre({ ventaId: v.id, servicioId: s.id, decision: "AMARRA" }, MJ))).status).toBe(409);
    expect(await prisma.amarreDeVenta.count()).toBe(0);
  });
});

describe("las cuentas que revenden licencias, para el aviso de las fotos viejas de Rentabilidad (14 dic)", () => {
  it("del contrato al cliente: el que revende sale con su id de cliente; uno sin contrato o todo servicio, no", async () => {
    const k = await cliente("kölbi");
    const otro = await cliente("Wherex");
    const todoServicio = await cliente("Plastimex");
    // kölbi: el contrato de colones, que termina en marzo de 2027; su cuota de marzo puede cobrarse en abril.
    await contratoEnColones(k.cuenta.id, { desde: new Date("2027-01-01T00:00:00Z"), hasta: new Date("2027-03-31T00:00:00Z") });
    await contratoEnColones(todoServicio.cuenta.id, { montoServicio: 62_499_999 });
    const r = await clientesQueRevendenLicencias(["2026-12", "2027-01", "2027-04"]);
    expect([...r.get("2026-12")!]).toEqual([]);
    expect([...r.get("2027-01")!]).toEqual([k.client.id]);
    expect([...r.get("2027-04")!]).toEqual([k.client.id]);
    expect(r.get("2027-01")!.has(otro.client.id)).toBe(false);
    expect(r.get("2027-01")!.has(todoServicio.client.id)).toBe(false);
  });
});

describe("la licencia de cada venta, con filas reales (14 dic)", () => {
  async function kaizenConSusVentas() {
    const k = await cliente("KAIZEN KAPITAL");
    const hubs = await venta(k.client.id, "KAIZEN KAPITAL | HUBS NUEVOS", 15_500, "2026-09-29");
    const mixta = await venta(k.client.id, "Kaizen - Onboarding", 10_000, "2026-10-01");
    const reimpl = await venta(k.client.id, "Kaizen - Reimplementación CRM", 6_000, "2026-10-15");
    await prisma.lineaDeVenta.createMany({
      data: [
        { ventaId: mixta.id, hubspotLineItemId: "li-1", nombre: "Sales Hub Professional", monto: 3_000, moneda: "USD", sincronizadoEn: AHORA },
        { ventaId: mixta.id, hubspotLineItemId: "li-2", nombre: "Implementación Sales Hub", monto: 7_000, moneda: "USD", sincronizadoEn: AHORA },
      ],
    });
    return { k, hubs, mixta, reimpl };
  }
  const paraCargar = (vs: Array<{ id: string; nombre: string; pipelineId: string; clientId: string | null }>) =>
    vs.map((v) => ({ id: v.id, nombre: v.nombre, pipelineId: v.pipelineId, clientId: v.clientId }));

  it("por el nombre, con las líneas y con un servicio de licencias; la corrección de una persona manda, y vale la más nueva", async () => {
    const { hubs, mixta } = await kaizenConSusVentas();
    const f = await cliente("Fundauna");
    // Fundauna factura su licenciamiento en Cobranza sin contrato de licencias cargado: la revendemos.
    await prisma.servicioContratado.create({
      data: { cuentaId: f.cuenta.id, tipoServicio: "IMPLEMENTACION", modalidad: "PROYECTO", montoTotal: 12_444_012, moneda: "CRC", descripcion: "Licenciamiento Mensual" },
    });
    const mkt = await venta(f.client.id, "Fundauna - MKT+Sales+Service+Creditos", 8_000, "2026-03-01");
    const ventas = paraCargar([hubs, mixta, mkt]);

    let r = await cargarLicenciasDeLasVentas({ ventas, clientesConLicencias: new Set() });
    expect(r.conSql).toBe(true);
    expect([hubs, mixta, mkt].map((v) => [v.nombre, r.licencias.get(v.id)?.grupo, r.licencias.get(v.id)?.directa, r.licencias.get(v.id)?.reventa])).toEqual([
      ["KAIZEN KAPITAL | HUBS NUEVOS", "DIRECTA", 1, 0],
      ["Kaizen - Onboarding", "SERVICIO", 0.3, 0],
      ["Fundauna - MKT+Sales+Service+Creditos", "REVENTA", 0, 1],
    ]);

    await decidirLicenciaDeLaVenta({ ventaId: hubs.id, decision: "LICENCIA_REVENTA" }, MJ, false);
    await decidirLicenciaDeLaVenta({ ventaId: hubs.id, decision: "SERVICIO", nota: "Era la implementación" }, ALEX, true);
    r = await cargarLicenciasDeLasVentas({ ventas, clientesConLicencias: new Set() });
    expect(r.licencias.get(hubs.id)).toMatchObject({ grupo: "SERVICIO", fuente: "PERSONA", decision: { decision: "SERVICIO", por: ALEX, nota: "Era la implementación" } });

    // La base solo acepta las tres decisiones; una venta que no está entre las ganadas, 404.
    await expect(prisma.decisionDeLicenciaDeVenta.create({ data: { ventaId: hubs.id, decision: "OTRA", decididoPor: MJ } })).rejects.toThrow();
    await prisma.ventaGanada.update({ where: { id: mkt.id }, data: { excluida: true } });
    expect((await rechazo(decidirLicenciaDeLaVenta({ ventaId: mkt.id, decision: "SERVICIO" }, MJ, false))).status).toBe(404);
  });

  it("Seguimiento y Pendientes: la licencia del cliente sale de las ventas sin plan a su grupo; de la mixta solo cuenta el servicio", async () => {
    const { hubs, mixta, reimpl } = await kaizenConSusVentas();
    const { lista } = await medirVentasSinCobro(HOY);
    expect(lista.map((v) => [v.nombre, v.monto, v.descubierto])).toEqual([
      ["Kaizen - Onboarding", 10_000, 7_000],
      ["Kaizen - Reimplementación CRM", 6_000, 6_000],
    ]);
    const p = await cargarVentasSinServicio(HOY);
    expect(p.pendientes.map((v) => [v.id, v.licencia.grupo, v.licencia.partes])).toEqual([
      [mixta.id, "SERVICIO", { servicio: 7_000, reventa: 0, directa: 3_000 }],
      [reimpl.id, "SERVICIO", null],
    ]);
    expect(p.pagaElCliente.map((x) => [x.id, x.monto])).toEqual([[hubs.id, 15_500]]);

    // Una persona dice que los hubs nuevos son servicio: vuelven a las pendientes, enteros.
    await decidirLicenciaDeLaVenta({ ventaId: hubs.id, decision: "SERVICIO" }, ALEX, true);
    const despues = await medirVentasSinCobro(HOY);
    expect(despues.lista.find((v) => v.id === hubs.id)?.descubierto).toBe(15_500);
    expect((await cargarVentasSinServicio(HOY)).pagaElCliente).toEqual([]);
  });

  it("revisión del 15 dic: en un cliente que revende, «La paga el cliente a HubSpot» solo la dice dirección", async () => {
    const k = await cliente("kölbi");
    await contratoEnColones(k.cuenta.id);
    const q1 = await venta(k.client.id, "KOLBI Q1", 48_000, "2026-12-01");
    const f = await cliente("Fundauna");
    await prisma.servicioContratado.create({
      data: { cuentaId: f.cuenta.id, tipoServicio: "IMPLEMENTACION", modalidad: "PROYECTO", montoTotal: 1_000, moneda: "CRC", descripcion: "Licenciamiento Mensual" },
    });
    const mkt = await venta(f.client.id, "Fundauna - Sales Hub Pro", 8_000, "2026-03-01");
    const { reimpl } = await kaizenConSusVentas();

    // Quien edita Cobranza sin ser dirección: 403 en kölbi (contrato) y en Fundauna (servicio de licencias), y no se guarda.
    for (const v of [q1, mkt]) {
      const e = await rechazo(decidirLicenciaDeLaVenta({ ventaId: v.id, decision: "LICENCIA_DIRECTA" }, MJ, false));
      expect([e.status, e.message]).toEqual([403, expect.stringContaining("lo decide dirección")]);
    }
    expect(await prisma.decisionDeLicenciaDeVenta.count()).toBe(0);
    // Las otras dos decisiones las sigue viendo cuenta entera: se guardan. Y en un cliente que no revende, también la directa.
    await decidirLicenciaDeLaVenta({ ventaId: q1.id, decision: "SERVICIO" }, MJ, false);
    await decidirLicenciaDeLaVenta({ ventaId: reimpl.id, decision: "LICENCIA_DIRECTA" }, MJ, false);
    // Dirección sí.
    await decidirLicenciaDeLaVenta({ ventaId: mkt.id, decision: "LICENCIA_DIRECTA" }, ALEX, true);
    expect(await prisma.decisionDeLicenciaDeVenta.count()).toBe(3);
    // La lista lo sabe, para no ofrecer el botón.
    const p = await cargarVentasSinServicio(HOY);
    expect(p.pendientes.find((v) => v.id === q1.id)?.licencia.laDecideDireccion).toBe(true);
    expect(p.pagaElCliente.find((x) => x.id === mkt.id)?.laDecideDireccion).toBe(true);
    // Una venta sin cliente tampoco: no se sabe si revende (revisión del 15 dic).
    const suelta = await prisma.ventaGanada.create({
      data: {
        hubspotDealId: "suelta-1", nombre: "Nueva Empresa SA - Sales Hub Pro", fechaCierre: new Date("2026-11-01T00:00:00Z"), monto: 2_000, montoConvertidoHubspot: 2_000,
        moneda: "USD", pipelineId: "default", etapaId: "closedwon", sincronizadoEn: AHORA,
      },
    });
    expect((await rechazo(decidirLicenciaDeLaVenta({ ventaId: suelta.id, decision: "LICENCIA_DIRECTA" }, MJ, false))).status).toBe(403);
    await decidirLicenciaDeLaVenta({ ventaId: suelta.id, decision: "LICENCIA_DIRECTA" }, ALEX, true);
  });

  it("sin la tabla de las correcciones: la lista se lee con lo que propone Nexus y corregir responde 503 con el SQL", async () => {
    const { hubs } = await kaizenConSusVentas();
    const falta = () => Promise.reject(Object.assign(new Error('The table `public.DecisionDeLicenciaDeVenta` does not exist in the current database.'), { code: "P2021" }));
    const lee = vi.spyOn(prisma.decisionDeLicenciaDeVenta, "findMany").mockImplementation(falta as never);
    const escribe = vi.spyOn(prisma.decisionDeLicenciaDeVenta, "create").mockImplementation(falta as never);
    try {
      const r = await cargarLicenciasDeLasVentas({ ventas: paraCargar([hubs]), clientesConLicencias: new Set() });
      expect([r.conSql, r.licencias.get(hubs.id)?.grupo]).toEqual([false, "DIRECTA"]);
      const p = await cargarVentasSinServicio(HOY);
      expect([p.conSqlDeLicencias, p.pagaElCliente.map((x) => x.id)]).toEqual([false, [hubs.id]]);
      const e = await rechazo(decidirLicenciaDeLaVenta({ ventaId: hubs.id, decision: "SERVICIO" }, ALEX, true));
      expect([e.status, e.message]).toEqual([503, expect.stringContaining("2026-12-14-licencia-de-cada-venta.sql")]);
    } finally {
      lee.mockRestore();
      escribe.mockRestore();
    }
  });
});
