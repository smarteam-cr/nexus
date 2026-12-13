/**
 * lib/finanzas/fuente-del-facturado.int.test.ts — el clic de la fuente contra una base REAL (plan «Finanzas sin
 * diferencias», paso 8 y punto 11): el mismo clic cambia el punto de equilibrio, lo que guarda el cierre y lo que compara
 * el antes y después, y se vuelve atrás con el mismo clic; y un mes cerrado se compara contra su reexpresión. Con cuotas
 * y facturas a la vez no cuenta dos veces; un mes cerrado con las facturas no salta al volver a las cuotas; lo vencido
 * usa el crédito de la cuenta; un año anterior a 2026 sigue con las cuotas.
 * Correr con la base local: `npm run test:int`.
 */
import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));

import { prisma } from "@/lib/db/prisma";
import { loadReporteAnual } from "@/lib/cobranza/queries";
import { cargarAntesYDespues } from "./antes-y-despues-server";
import { guardarDecisionFuente, leerDecisionFuente } from "./decisiones-server";
import { cargarDocumentosDelAnio } from "./documentos-server";
import { huellaConDocumentos } from "./reexpresion";

const AHORA = new Date("2026-12-13T15:00:00Z");
const HOY = "2026-12-13";

async function sembrar() {
  const client = await prisma.client.create({ data: { name: "Electrocaribe" } });
  const cuenta = await prisma.cuentaFinanciera.create({ data: { clientId: client.id, viaCobro: "ODOO" } });
  // Marzo: US$1.000 sin IVA (1.130 con IVA), la mitad pagada en abril y la otra mitad por cobrar, vencida en abril.
  const factura = await prisma.facturaOdoo.create({
    data: {
      odooMoveId: 1, numero: "FAC/2026/0001", moveType: "out_invoice", state: "posted", paymentState: "partial",
      invoiceDate: new Date("2026-03-10T00:00:00Z"), invoiceDateDue: new Date("2026-04-09T00:00:00Z"),
      montoNeto: 1000, montoTotal: 1130, montoResidual: 565, montoImpuesto: 130, montoTotalSigned: 1130,
      moneda: "USD", odooPartnerId: 1, odooPartnerNombre: "Electrocaribe", sincronizadoEn: AHORA, cuentaId: cuenta.id,
    },
  });
  await prisma.pagoDeFactura.create({
    data: {
      fuente: "ODOO", facturaOdooId: factura.id, idExterno: "p-1", fecha: new Date("2026-04-17T00:00:00Z"), monto: 565, moneda: "USD",
      tipo: "PAGO", origen: "CONCILIACION", sincronizadoEn: AHORA,
    },
  });
  return { cuenta };
}

const mes = (r: Awaited<ReturnType<typeof loadReporteAnual>>, p: string) => r.meses.find((m) => m.periodo === p)!;

/**
 * Las cuotas de la misma venta: la de marzo, facturada y cobrada entera (como la cargó alguien a mano); la de diciembre,
 * programada pero con el número de una factura que ya está en Odoo; y la de noviembre, programada y sin factura.
 */
async function sembrarCuotas(cuentaId: string) {
  const servicio = await prisma.servicioContratado.create({
    data: { cuentaId, tipoServicio: "OTRO", modalidad: "RECURRENTE", montoTotal: 1500, moneda: "USD", estado: "ACTIVO", descripcion: "Implementación" },
  });
  const cuota = (data: Record<string, unknown>) =>
    prisma.cobro.create({ data: { servicioId: servicio.id, cuentaId, moneda: "USD", ...data } as never });
  await cuota({
    periodo: "2026-03", fechaProgramada: new Date("2026-03-10T00:00:00Z"), monto: 1000, estado: "COBRADO", numeroFactura: "FAC/2026/0001",
    fechaEmision: new Date("2026-03-10T00:00:00Z"), fechaCobro: new Date("2026-04-17T00:00:00Z"),
  });
  await cuota({ periodo: "2026-12", fechaProgramada: new Date("2026-12-20T00:00:00Z"), monto: 300, numeroFactura: "FAC/2026/0002" });
  await cuota({ periodo: "2026-11", fechaProgramada: new Date("2026-11-20T00:00:00Z"), monto: 200 });
  await prisma.facturaOdoo.create({
    data: {
      odooMoveId: 3, numero: "FAC/2026/0002", moveType: "out_invoice", state: "posted", paymentState: "not_paid",
      invoiceDate: new Date("2026-12-05T00:00:00Z"), montoNeto: 300, montoTotal: 339, montoResidual: 339, montoImpuesto: 39, montoTotalSigned: 339,
      moneda: "USD", odooPartnerId: 1, odooPartnerNombre: "Electrocaribe", sincronizadoEn: AHORA, cuentaId,
    },
  });
}

describe("la fuente de lo facturado, con filas reales", () => {
  it("el mismo clic cambia el reporte, el antes y después sigue comparando con las cuotas, y se vuelve atrás", async () => {
    await sembrar();

    // Sin decidir: las cuotas (no hay ninguna), como al desplegar.
    expect((await leerDecisionFuente()).fuente).toBe("CUOTAS");
    const antes = await loadReporteAnual(2026, HOY);
    expect(antes.fuenteDelFacturado.activa).toBe("CUOTAS");
    expect(mes(antes, "2026-03").facturado).toBe(0);
    expect(antes.conCuotas).toBeUndefined();

    await guardarDecisionFuente("FACTURAS", "alex@smarteam.test", "Revisado el antes y después");
    const con = await loadReporteAnual(2026, HOY);
    expect(con.fuenteDelFacturado).toMatchObject({ fuente: "FACTURAS", activa: "FACTURAS", decididoPor: "alex@smarteam.test" });
    expect(mes(con, "2026-03")).toMatchObject({ facturado: 1000, cobrado: 0, porCobrar: 500, porCobrarVencido: 500 });
    expect(mes(con, "2026-04")).toMatchObject({ facturado: 0, cobrado: 500 });
    // La huella que guardaría el cierre es la de los documentos.
    expect(con.huellas["2026-03"]!.facturas).toEqual({ "CRC·ALIADOS": 0, "USD·ALIADOS": 0, "USD·SERVICIO": 1000 });
    // Lo de las cuotas sigue a mano para comparar: el antes y después muestra la diferencia de verdad, no cero.
    expect(con.conCuotas?.[2]).toEqual({ facturado: 0, cobrado: 0 });
    const ayd = await cargarAntesYDespues(2026, HOY, con);
    const marzo = ayd.meses.find((m) => m.periodo === "2026-03")!;
    expect(marzo.facturado).toMatchObject({ hoy: 0, conFacturas: 1000, diferencia: 1000 });

    // El llamador puede medir con la otra sin tocar la decisión.
    expect(mes(await loadReporteAnual(2026, HOY, { fuente: "CUOTAS" }), "2026-03").facturado).toBe(0);

    await guardarDecisionFuente("CUOTAS", "alex@smarteam.test", null);
    const despues = await loadReporteAnual(2026, HOY);
    expect(despues.fuenteDelFacturado.activa).toBe("CUOTAS");
    expect(mes(despues, "2026-03").facturado).toBe(0);
    expect(despues.huellas["2026-03"]!.facturas).toEqual({});
  });

  it("un mes cerrado con las cuotas y después reexpresado se compara con su reexpresión", async () => {
    const { cuenta } = await sembrar();
    await prisma.cierreMes.create({
      data: {
        periodo: "2026-03", estado: "CERRADO", cerradoPor: "alex@smarteam.test", cerradoEn: new Date("2026-10-16T12:00:00Z"),
        numeros: { moneda: "USD", egresos: 0, facturado: 0, cobrado: 0, ingresosTotales: 0, huella: { gastos: {}, facturas: {} } },
      },
    });
    // Sin reexpresión: se compara con la huella de las cuotas, que no cambió.
    expect((await loadReporteAnual(2026, HOY)).cierres.find((c) => c.periodo === "2026-03")!.cambio).toBe(false);

    const docs = await cargarDocumentosDelAnio(2026, HOY);
    await prisma.reexpresionDelMes.create({
      data: {
        periodo: "2026-03", motivo: "Cambio de fuente: facturas", antes: { facturado: 0, cobrado: 0 }, despues: { facturado: 1000, cobrado: 0 },
        huella: huellaConDocumentos("2026-03", docs.documentos, {}) as object, reexpresadaPor: "alex@smarteam.test", reexpresadaEn: AHORA,
      },
    });
    expect((await loadReporteAnual(2026, HOY)).cierres.find((c) => c.periodo === "2026-03")!.cambio).toBe(false);

    // Una nota de crédito de marzo después de la reexpresión: el mes cambió (con las cuotas no se habría visto).
    await prisma.facturaOdoo.create({
      data: {
        odooMoveId: 2, numero: "RFAC/2026/0001", moveType: "out_refund", state: "posted", paymentState: "not_paid",
        invoiceDate: new Date("2026-03-20T00:00:00Z"), montoNeto: 100, montoTotal: 113, montoResidual: 0, montoImpuesto: 13, montoTotalSigned: -113,
        moneda: "USD", odooPartnerId: 1, odooPartnerNombre: "Electrocaribe", sincronizadoEn: AHORA, cuentaId: cuenta.id,
      },
    });
    // Con las facturas manda la reexpresión: la nota la cambió. Con las cuotas, la que se mira, el mes sigue igual.
    await guardarDecisionFuente("FACTURAS", "alex@smarteam.test", null);
    expect((await loadReporteAnual(2026, HOY)).cierres.find((c) => c.periodo === "2026-03")!.cambio).toBe(true);
    await guardarDecisionFuente("CUOTAS", "alex@smarteam.test", null);
    const r = await loadReporteAnual(2026, HOY);
    expect(r.fuenteDelFacturado.activa).toBe("CUOTAS");
    expect(r.cierres.find((c) => c.periodo === "2026-03")!.cambio).toBe(false);
  });

  it("con cuotas y facturas a la vez no cuenta dos veces, y una cuota programada con su factura en Odoo sale de lo por facturar", async () => {
    const { cuenta } = await sembrar();
    await sembrarCuotas(cuenta.id);

    const cuotas = await loadReporteAnual(2026, HOY);
    // Con las cuotas, lo cobrado es facturado en el mes del cobro (facturado = cobrado + por cobrar).
    expect(mes(cuotas, "2026-04")).toMatchObject({ facturado: 1000, cobrado: 1000 });
    expect(mes(cuotas, "2026-12")).toMatchObject({ facturado: 0, pendienteFacturar: 300 });

    await guardarDecisionFuente("FACTURAS", "alex@smarteam.test", null);
    const con = await loadReporteAnual(2026, HOY);
    // Marzo: la factura, no la factura más la cuota. Abril: el pago, no el pago más la cuota cobrada.
    expect(mes(con, "2026-03")).toMatchObject({ facturado: 1000, porCobrar: 500 });
    expect(mes(con, "2026-04")).toMatchObject({ facturado: 0, cobrado: 500 });
    // Diciembre: la factura de Odoo cuenta en lo facturado y su cuota ya no va a lo por facturar.
    expect(mes(con, "2026-12")).toMatchObject({ facturado: 300, pendienteFacturar: 0 });
    // Noviembre: la cuota sin factura sigue por facturar.
    expect(mes(con, "2026-11").pendienteFacturar).toBe(200);
    expect(con.fuenteDelFacturado).toMatchObject({ pagadoSinFecha: 0, sinTasa: 0 });
  });

  it("un mes cerrado con las facturas no salta al volver a las cuotas; una nota de ese mes sí lo marca", async () => {
    const { cuenta } = await sembrar();
    await sembrarCuotas(cuenta.id);
    await guardarDecisionFuente("FACTURAS", "alex@smarteam.test", null);
    const alCerrar = await loadReporteAnual(2026, HOY);
    await prisma.cierreMes.create({
      data: {
        periodo: "2026-03", estado: "CERRADO", cerradoPor: "alex@smarteam.test", cerradoEn: new Date("2026-04-05T12:00:00Z"),
        numeros: { moneda: "USD", egresos: 0, facturado: 1000, cobrado: 0, ingresosTotales: 1000, fuente: "FACTURAS", huella: alCerrar.huellas["2026-03"] } as object,
      },
    });
    expect((await loadReporteAnual(2026, HOY)).cierres.find((c) => c.periodo === "2026-03")!.cambio).toBe(false);

    await guardarDecisionFuente("CUOTAS", "alex@smarteam.test", null);
    expect((await loadReporteAnual(2026, HOY)).cierres.find((c) => c.periodo === "2026-03")!.cambio).toBe(false);

    await prisma.facturaOdoo.create({
      data: {
        odooMoveId: 4, numero: "RFAC/2026/0002", moveType: "out_refund", state: "posted", paymentState: "not_paid",
        invoiceDate: new Date("2026-03-25T00:00:00Z"), montoNeto: 50, montoTotal: 56.5, montoResidual: 0, montoImpuesto: 6.5, montoTotalSigned: -56.5,
        moneda: "USD", odooPartnerId: 1, odooPartnerNombre: "Electrocaribe", sincronizadoEn: AHORA, cuentaId: cuenta.id,
      },
    });
    expect((await loadReporteAnual(2026, HOY)).cierres.find((c) => c.periodo === "2026-03")!.cambio).toBe(true);
  });

  it("lo vencido usa el crédito de la cuenta, no la fecha de vencimiento de Odoo", async () => {
    const { cuenta } = await sembrar();
    await prisma.facturaOdoo.create({
      data: {
        odooMoveId: 5, numero: "FAC/2026/0003", moveType: "out_invoice", state: "posted", paymentState: "not_paid",
        invoiceDate: new Date("2026-11-20T00:00:00Z"), invoiceDateDue: new Date("2026-11-20T00:00:00Z"),
        montoNeto: 400, montoTotal: 452, montoResidual: 452, montoImpuesto: 52, montoTotalSigned: 452,
        moneda: "USD", odooPartnerId: 1, odooPartnerNombre: "Electrocaribe", sincronizadoEn: AHORA, cuentaId: cuenta.id,
      },
    });
    await guardarDecisionFuente("FACTURAS", "alex@smarteam.test", null);
    // Sin crédito en la cuenta: 15 días, vence el 5 de diciembre.
    expect(mes(await loadReporteAnual(2026, HOY), "2026-11")).toMatchObject({ porCobrar: 400, porCobrarVencido: 400 });
    // Con 45 días: vence el 4 de enero, en plazo, aunque Odoo diga el 20 de noviembre.
    await prisma.cuentaFinanciera.update({ where: { id: cuenta.id }, data: { creditoDias: 45 } });
    expect(mes(await loadReporteAnual(2026, HOY), "2026-11")).toMatchObject({ porCobrar: 400, porCobrarVencido: 0 });
  });

  it("con las facturas, «Lo que no cuadra» no pide sumar lo facturado en Odoo a clientes sin cuenta", async () => {
    await sembrar();
    await prisma.facturaOdoo.create({
      data: {
        odooMoveId: 6, numero: "FAC/2026/0004", moveType: "out_invoice", state: "posted", paymentState: "not_paid",
        invoiceDate: new Date("2026-05-04T00:00:00Z"), montoNeto: 700, montoTotal: 791, montoResidual: 791, montoImpuesto: 91, montoTotalSigned: 791,
        moneda: "USD", odooPartnerId: 9, odooPartnerNombre: "Publimark", sincronizadoEn: AHORA,
      },
    });
    const codigos = (r: Awaited<ReturnType<typeof loadReporteAnual>>) => r.inconsistencias.map((i) => i.codigo);
    expect(codigos(await loadReporteAnual(2026, HOY))).toContain("ODOO_FACTURADO_SIN_CUENTA");
    await guardarDecisionFuente("FACTURAS", "alex@smarteam.test", null);
    const con = await loadReporteAnual(2026, HOY);
    expect(codigos(con)).not.toContain("ODOO_FACTURADO_SIN_CUENTA");
    // Ya está en lo facturado de mayo.
    expect(mes(con, "2026-05").facturado).toBe(700);
  });

  it("un año anterior a 2026 sigue con las cuotas aunque la decisión diga facturas", async () => {
    await sembrar();
    await guardarDecisionFuente("FACTURAS", "alex@smarteam.test", null);
    const r2025 = await loadReporteAnual(2025, HOY);
    expect(r2025.fuenteDelFacturado).toMatchObject({ fuente: "FACTURAS", activa: "CUOTAS" });
    expect(r2025.conCuotas).toBeUndefined();
  });
});
