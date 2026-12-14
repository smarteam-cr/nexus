/**
 * lib/finanzas/fuente-del-facturado-lectores.int.test.ts — la meta y la rentabilidad por cliente siguen el clic de la
 * fuente de lo facturado (tanda F, 2026-12-13) contra una base REAL. Con las facturas, la meta y la suma de las cuentas
 * dan lo facturado del punto de equilibrio: sin la factura entre sociedades, sin la factura de un aliado (ya está en su
 * comisión) y sin una cuota programada cuya factura ya existe. Con las cuotas, todo sigue como antes.
 * Correr con la base local: `npm run test:int`.
 */
import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));

import { prisma } from "@/lib/db/prisma";
import { loadReporteAnual } from "@/lib/cobranza/queries";
import { cargarRentabilidadDelRango } from "@/lib/rentabilidad/queries";
import { rangoDelMes } from "@/lib/rentabilidad/margen";
import { tomarFotoDelMes } from "@/lib/rentabilidad/foto-server";
import { guardarDecisionFuente } from "./decisiones-server";
import { cargarMetaYPorFacturar } from "./meta-server";

const AHORA = new Date("2026-12-13T15:00:00Z");
const HOY = "2026-12-13";
let moveId = 1;

async function odoo(extra: Record<string, unknown>) {
  const id = moveId++;
  return prisma.facturaOdoo.create({
    data: {
      odooMoveId: id, numero: `FAC/2026/${String(id).padStart(4, "0")}`, moveType: "out_invoice", state: "posted", paymentState: "not_paid",
      invoiceDate: new Date("2026-03-10T00:00:00Z"), montoNeto: 1000, montoTotal: 1130, montoResidual: 1130, montoImpuesto: 130, montoTotalSigned: 1130,
      moneda: "USD", odooPartnerId: id, odooPartnerNombre: "Electrocaribe", sincronizadoEn: AHORA, ...extra,
    },
  });
}

async function mercury(numero: string, monto: number, clienteNombre: string, invoiceDate: string) {
  return prisma.facturaMercury.create({
    data: {
      mercuryInvoiceId: `m-${numero}`, numero, invoiceDate: new Date(`${invoiceDate}T00:00:00Z`), monto, moneda: "USD", estado: "Unpaid",
      mercuryCustomerId: `cli-${numero}`, clienteNombre, creadaEnMercury: AHORA, actualizadaEnMercury: AHORA, sincronizadoEn: AHORA,
    },
  });
}

/**
 * Electrocaribe: una factura de servicio de US$1.000 en marzo (con su cuota cobrada en abril, como la cargó alguien) y
 * una de US$400 en diciembre con su cuota programada. Una factura de US$500 en abril a una sociedad de Smarteam, y la de
 * un aliado (US$300, su comisión confirmada en marzo). Una factura de US$700 en marzo de un cliente sin cuenta en Nexus.
 * Dos estimaciones de comisión: US$200 que ya se cobró y US$5.000 que no.
 */
async function sembrar() {
  const client = await prisma.client.create({ data: { name: "Electrocaribe" } });
  const cuenta = await prisma.cuentaFinanciera.create({ data: { clientId: client.id, viaCobro: "ODOO" } });
  await odoo({ cuentaId: cuenta.id });
  await odoo({ cuentaId: cuenta.id, numero: "FAC/2026/0400", invoiceDate: new Date("2026-12-02T00:00:00Z"), montoNeto: 400, montoTotal: 452, montoResidual: 452, montoTotalSigned: 452 });
  await odoo({ odooPartnerNombre: "Publimark", montoNeto: 700, montoTotal: 791, montoResidual: 791, montoTotalSigned: 791 });
  await prisma.sociedadPropia.create({ data: { clave: "smarteam-llc", nombre: "Smarteam Consultora LLC", alias: ["smarteam consultora"], plataforma: "MERCURY" } });
  await mercury("INV-1", 500, "Smarteam Consultora LLC", "2026-04-05");
  await prisma.comisionPartner.create({
    data: { partner: "Alpiña", monto: 300, moneda: "USD", fecha: new Date("2026-03-01T00:00:00Z"), facturaAliado: "INV-3", registradoPor: "alex@smarteam.test" },
  });
  const deLaComision = await mercury("INV-3", 300, "Alpiña", "2026-03-01");
  // Nexus la deja por confirmar con «Comisión» primero (está en facturaAliado); Alex confirmó la propuesta.
  await prisma.claseConfirmada.create({ data: { fuente: "MERCURY", facturaMercuryId: deLaComision.id, clase: "COMISION", confirmadaPor: "alex@smarteam.test" } });
  // Una estimación de HubSpot que ya entró (cuenta) y otra que todavía no (no cuenta).
  const estimacion = (monto: number, fecha: string, estado: "COBRADO" | "POR_COBRAR") =>
    prisma.comisionPartner.create({
      data: { partner: "HubSpot", monto, moneda: "USD", fecha: new Date(`${fecha}T00:00:00Z`), estado, montoEsProyeccion: true, registradoPor: "alex@smarteam.test" },
    });
  await estimacion(200, "2026-05-15", "COBRADO");
  await estimacion(5000, "2026-06-15", "POR_COBRAR");
  const servicio = await prisma.servicioContratado.create({
    data: { cuentaId: cuenta.id, tipoServicio: "OTRO", modalidad: "RECURRENTE", montoTotal: 1400, moneda: "USD", estado: "ACTIVO", descripcion: "Implementación" },
  });
  const cuota = (data: Record<string, unknown>) => prisma.cobro.create({ data: { servicioId: servicio.id, cuentaId: cuenta.id, moneda: "USD", ...data } as never });
  await cuota({
    periodo: "2026-03", fechaProgramada: new Date("2026-03-10T00:00:00Z"), monto: 1000, estado: "COBRADO", numeroFactura: "FAC/2026/0001",
    fechaEmision: new Date("2026-03-10T00:00:00Z"), fechaCobro: new Date("2026-04-17T00:00:00Z"),
  });
  await cuota({ periodo: "2026-12", fechaProgramada: new Date("2026-12-20T00:00:00Z"), monto: 400, numeroFactura: "FAC/2026/0400" });
  return { client };
}

const suma = (xs: number[]) => Math.round(xs.reduce((a, b) => a + b, 0) * 100) / 100;

describe("la meta y la rentabilidad siguen la fuente de lo facturado", () => {
  it("con las facturas, la meta da lo facturado del punto de equilibrio y lo por facturar no cuenta la cuota con factura", async () => {
    await sembrar();
    const conCuotas = await cargarMetaYPorFacturar(HOY);
    expect(conCuotas.fuenteDelFacturado).toBe("CUOTAS");
    const de2026 = (m: typeof conCuotas) => m.anios.find((a) => a.anio === 2026)!;
    // Con las cuotas, la meta lee las facturas enteras, como siempre: la de la sociedad y la del aliado incluidas.
    expect(de2026(conCuotas).usdPorFuente).toEqual({ odoo: 2100, mercury: 800, aliados: 300 });

    await guardarDecisionFuente("FACTURAS", "alex@smarteam.test", null);
    const conFacturas = await cargarMetaYPorFacturar(HOY);
    expect(conFacturas.fuenteDelFacturado).toBe("FACTURAS");
    const reporte = await loadReporteAnual(2026, HOY);
    expect(reporte.fuenteDelFacturado.activa).toBe("FACTURAS");
    const a = de2026(conFacturas);
    // Con las facturas, los aliados siguen la regla del reporte: la estimación que ya entró cuenta.
    expect(a.usdPorFuente).toEqual({ odoo: 2100, mercury: 0, aliados: 500 });
    expect(a.usdPorFuente.odoo + a.usdPorFuente.mercury).toBe(suma(reporte.meses.map((m) => m.facturado)));
    expect(a.usdPorFuente.aliados).toBe(suma(reporte.meses.map((m) => m.partnership)));

    // Sin el reporte (como la abre Rentabilidad), lo por facturar sale de las cuotas: la de diciembre ya tiene factura.
    await prisma.metaDeFacturacion.create({ data: { anio: 2026, montoUsd: 50_000, nota: null, definidaPor: "elias@smarteam.test" } });
    expect((await cargarMetaYPorFacturar(HOY, null, { fuente: "CUOTAS" })).meta?.enCurso?.porFacturar).toBe(400);
    expect((await cargarMetaYPorFacturar(HOY)).meta?.enCurso?.porFacturar).toBe(0);
  });

  it("con las facturas, el ingreso de cada cuenta sale de sus facturas y lo que no es de una cuenta se avisa", async () => {
    const { client } = await sembrar();
    const marzo = rangoDelMes("2026-03");
    const abril = rangoDelMes("2026-04");
    const ingreso = (d: Awaited<ReturnType<typeof cargarRentabilidadDelRango>>) => d.cuentas.find((c) => c.clienteId === client.id);

    // Con las cuotas: la cuota cobrada en abril cuenta en abril; en marzo, sin cobros, toma la factura de Odoo de respaldo.
    expect(ingreso(await cargarRentabilidadDelRango(marzo, AHORA, { fuente: "CUOTAS" }))).toMatchObject({ ingreso: 1000, fuenteDelIngreso: "Odoo" });
    expect(ingreso(await cargarRentabilidadDelRango(abril, AHORA, { fuente: "CUOTAS" }))).toMatchObject({ ingreso: 1000, fuenteDelIngreso: "Cobranza" });

    // Con las facturas: la factura cuenta en marzo, y la de Publimark (sin cuenta) se avisa con su monto.
    const conFacturas = await cargarRentabilidadDelRango(marzo, AHORA, { fuente: "FACTURAS" });
    expect(ingreso(conFacturas)).toMatchObject({ ingreso: 1000, fuenteDelIngreso: "Facturas" });
    expect(conFacturas.avisos.join(" ")).toMatch(/1 factura por US\$700 no es de una cuenta de la cartera/);
    expect(ingreso(await cargarRentabilidadDelRango(abril, AHORA, { fuente: "FACTURAS" }))?.ingreso ?? 0).toBe(0);

    // La suma de las cuentas más lo avisado es lo facturado del punto de equilibrio en el mes.
    const reporte = await loadReporteAnual(2026, HOY, { fuente: "FACTURAS" });
    const marzoDelReporte = reporte.meses.find((m) => m.periodo === "2026-03")!.facturado;
    expect(suma(conFacturas.cuentas.map((c) => c.ingreso)) + 700).toBe(marzoDelReporte);

    // Sin forzarla, manda la decisión.
    await guardarDecisionFuente("FACTURAS", "alex@smarteam.test", null);
    expect(ingreso(await cargarRentabilidadDelRango(marzo, AHORA))?.fuenteDelIngreso).toBe("Facturas");
  });

  it("con las facturas: la licencia, la nota de crédito sola, la ficha que no es cliente, la factura sin tasa, el día 1 y la foto", async () => {
    const cliente = async (name: string, kind: "CLIENTE" | "PROSPECTO" = "CLIENTE") => {
      const c = await prisma.client.create({ data: { name, kind } });
      return { client: c, cuenta: await prisma.cuentaFinanciera.create({ data: { clientId: c.id, viaCobro: "ODOO" } }) };
    };
    const mayo = new Date("2026-05-12T00:00:00Z");
    // Honda tiene un contrato de licencia en dólares: el 25 % de cada factura es servicio.
    const honda = await cliente("Honda");
    await prisma.licenciaRevendida.create({
      data: { cuentaId: honda.cuenta.id, moneda: "USD", montoContrato: 1000, montoServicio: 250, fuente: "Anexo", creadoPor: "alex@smarteam.test", actualizadoPor: "alex@smarteam.test" },
    });
    await odoo({ cuentaId: honda.cuenta.id, invoiceDate: mayo, montoNeto: 2000, montoTotal: 2260, montoResidual: 2260, montoTotalSigned: 2260 });
    // Del 1 de junio: es de junio, no de mayo (la fecha de Odoo es un día).
    await odoo({ cuentaId: honda.cuenta.id, invoiceDate: new Date("2026-06-01T00:00:00Z"), montoNeto: 100, montoTotal: 113, montoResidual: 113, montoTotalSigned: 113 });
    // En colones y sin el tipo de cambio de mayo: no se suma y se avisa.
    await odoo({ cuentaId: honda.cuenta.id, invoiceDate: mayo, moneda: "CRC", montoNeto: 50_000, montoTotal: 56_500, montoResidual: 56_500, montoTotalSigned: 56_500 });
    // Almotec: la factura en abril y la nota de crédito que la anula en mayo.
    const almotec = await cliente("Almotec");
    await odoo({ cuentaId: almotec.cuenta.id, invoiceDate: new Date("2026-04-20T00:00:00Z"), montoNeto: 300, montoTotal: 339, montoResidual: 339, montoTotalSigned: 339 });
    await odoo({ cuentaId: almotec.cuenta.id, moveType: "out_refund", invoiceDate: mayo, montoNeto: 300, montoTotal: 339, montoResidual: 0, montoTotalSigned: -339 });
    // Un prospecto con cuenta: su factura está en lo facturado y en ninguna fila de la cartera.
    const prospecto = await cliente("Prospecto", "PROSPECTO");
    await odoo({ cuentaId: prospecto.cuenta.id, invoiceDate: mayo, montoNeto: 800, montoTotal: 904, montoResidual: 904, montoTotalSigned: 904 });

    await guardarDecisionFuente("FACTURAS", "alex@smarteam.test", null);
    const reporte = await loadReporteAnual(2026, HOY);
    const facturadoDe = (p: string) => reporte.meses.find((m) => m.periodo === p)!.facturado;
    // Mayo: Honda 500 (su servicio) − Almotec 300 + el prospecto 800. Las licencias no cuentan.
    expect(facturadoDe("2026-05")).toBe(1000);

    const meta = await cargarMetaYPorFacturar(HOY);
    const a = meta.anios.find((x) => x.anio === 2026)!;
    expect(a.usdPorFuente.odoo).toBe(1325);
    expect(a.usdPorFuente.odoo + a.usdPorFuente.mercury).toBe(suma(reporte.meses.map((m) => m.facturado)));
    expect(meta.sinConvertir).toEqual([{ anio: 2026, moneda: "CRC", monto: 50_000 }]);

    const d = await cargarRentabilidadDelRango(rangoDelMes("2026-05"), AHORA);
    const de = (id: string) => d.cuentas.find((c) => c.clienteId === id);
    expect(de(honda.client.id)).toMatchObject({ ingreso: 500, fuenteDelIngreso: "Facturas" });
    expect(de(almotec.client.id)).toMatchObject({ ingreso: -300, fuenteDelIngreso: "Facturas" });
    expect(de(prospecto.client.id)).toBeUndefined();
    expect(d.fuentesDelIngreso).toEqual(["Facturas"]);
    // Un mes con las facturas dice «Facturado» aunque ninguna cuenta de la cartera tenga una factura (julio no tiene).
    expect((await cargarRentabilidadDelRango(rangoDelMes("2026-07"), AHORA)).fuentesDelIngreso).toEqual(["Facturas"]);
    const avisos = d.avisos.join(" ");
    expect(avisos).toMatch(/1 cuenta queda en negativo \(−US\$300\), casi siempre por una nota de crédito cuya factura es de otro mes: Almotec\. Está en el último grupo/);
    expect(avisos).toMatch(/1 factura por US\$800 no es de una cuenta de la cartera/);
    expect(avisos).toMatch(/1 factura sin el tipo de cambio de su mes no se sumó/);
    // Las cuentas y lo avisado dan lo facturado del mes.
    expect(suma(d.cuentas.map((c) => c.ingreso)) + 800).toBe(facturadoDe("2026-05"));

    // La foto de mayo se guarda con las facturas (la regla de la base acepta «Facturas»).
    const foto = await tomarFotoDelMes("2026-05", { por: "sistema", ahora: AHORA });
    expect(foto.estado).toBe("tomada");
    const guardada = await prisma.fotoMargenCuenta.findFirst({ where: { mes: "2026-05", clientId: honda.client.id }, select: { fuenteIngreso: true, ingreso: true } });
    expect(guardada).toMatchObject({ fuenteIngreso: "Facturas" });
    expect(Number(guardada?.ingreso)).toBe(500);
  });

  it("antes de 2026, la rentabilidad sigue con las cuotas aunque la decisión diga facturas", async () => {
    const client = await prisma.client.create({ data: { name: "Honda" } });
    const cuenta = await prisma.cuentaFinanciera.create({ data: { clientId: client.id, viaCobro: "ODOO" } });
    await odoo({ cuentaId: cuenta.id, numero: "FAC/2025/0100", invoiceDate: new Date("2025-11-10T00:00:00Z") });
    const servicio = await prisma.servicioContratado.create({
      data: { cuentaId: cuenta.id, tipoServicio: "OTRO", modalidad: "PROYECTO", montoTotal: 800, moneda: "USD", estado: "ACTIVO", descripcion: "Implementación" },
    });
    await prisma.cobro.create({
      data: {
        servicioId: servicio.id, cuentaId: cuenta.id, moneda: "USD", periodo: "2025-11", fechaProgramada: new Date("2025-11-10T00:00:00Z"), monto: 800,
        estado: "COBRADO", fechaEmision: new Date("2025-11-10T00:00:00Z"), fechaCobro: new Date("2025-11-20T00:00:00Z"),
      } as never,
    });
    const d = await cargarRentabilidadDelRango(rangoDelMes("2025-11"), AHORA, { fuente: "FACTURAS" });
    expect(d.cuentas.find((c) => c.clienteId === client.id)).toMatchObject({ ingreso: 800, fuenteDelIngreso: "Cobranza" });
  });
});
