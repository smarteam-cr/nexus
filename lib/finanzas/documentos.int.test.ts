/**
 * lib/finanzas/documentos.int.test.ts — la clase de cada factura y los documentos del año contra una base REAL (con el
 * SQL de verdad: los CHECK de `ClaseConfirmada`): qué entra de cada copia, el clic que confirma una clase, la lista de
 * por confirmar, y los meses de lo facturado y lo cobrado con filas reales (plan «Finanzas sin diferencias», pasos 4 y 5).
 * Correr con la base local: `npm run test:int`.
 */
import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));

import { prisma } from "@/lib/db/prisma";
import { CobranzaError } from "@/lib/cobranza/mutations";
import { cargarFacturasPorConfirmar, confirmarClaseDeFactura } from "./clase-de-factura-server";
import { cargarDocumentosDelAnio } from "./documentos-server";

const AHORA = new Date("2026-12-13T15:00:00Z");
let moveId = 1;

async function cuenta(nombre: string) {
  const client = await prisma.client.create({ data: { name: nombre } });
  return prisma.cuentaFinanciera.create({ data: { clientId: client.id, viaCobro: "ODOO" } });
}

async function odoo(extra: Record<string, unknown> = {}) {
  const id = moveId++;
  const total = (extra.montoTotal as number | undefined) ?? 1130;
  return prisma.facturaOdoo.create({
    data: {
      odooMoveId: id, numero: `FAC/2026/${String(id).padStart(4, "0")}`, moveType: "out_invoice", state: "posted", paymentState: "paid",
      invoiceDate: new Date("2026-01-15T00:00:00Z"), montoNeto: 1000, montoTotal: total, montoResidual: 0, montoImpuesto: 130,
      // El CHECK de la copia: con signo y en la moneda del documento (`montoConSigno`).
      montoTotalSigned: extra.moveType === "out_refund" ? -total : total,
      moneda: "USD", odooPartnerId: id, odooPartnerNombre: "Cliente", sincronizadoEn: AHORA, ...extra,
    },
  });
}

async function mercury(numero: string, extra: Record<string, unknown> = {}) {
  return prisma.facturaMercury.create({
    data: {
      mercuryInvoiceId: `m-${numero}`, numero, invoiceDate: new Date("2026-03-02T00:00:00Z"), monto: 1000, moneda: "USD", estado: "Paid",
      mercuryCustomerId: "cli-1", clienteNombre: "Teamnet", creadaEnMercury: AHORA, actualizadaEnMercury: AHORA, sincronizadoEn: AHORA, ...extra,
    },
  });
}

async function pago(fuente: "ODOO" | "MERCURY", facturaId: string, fecha: string, monto: number, extra: Record<string, unknown> = {}) {
  return prisma.pagoDeFactura.create({
    data: {
      fuente, facturaOdooId: fuente === "ODOO" ? facturaId : null, facturaMercuryId: fuente === "MERCURY" ? facturaId : null,
      idExterno: `${facturaId}-${fecha}-${monto}`, fecha: new Date(`${fecha}T00:00:00Z`), monto, moneda: "USD", tipo: "PAGO",
      origen: fuente === "ODOO" ? "CONCILIACION" : "VISTA_PAGADA", sincronizadoEn: AHORA, ...extra,
    },
  });
}

describe("la clase de las facturas y los documentos del año, con filas reales", () => {
  it("arma los meses de lo facturado y lo cobrado con lo que entra de cada copia", async () => {
    const a = await cuenta("Electrocaribe");
    const b = await cuenta("Publimark");
    await prisma.sociedadPropia.create({ data: { clave: "smarteam-llc", nombre: "Smarteam Consultora LLC", alias: ["smarteam consultora"], plataforma: "MERCURY" } });
    await prisma.licenciaRevendida.create({
      data: { cuentaId: b.id, moneda: "CRC", montoContrato: 1000, montoServicio: 347, fuente: "Anexo 1.0", creadoPor: "alex@smarteam.test", actualizadoPor: "alex@smarteam.test" },
    });
    await prisma.tipoCambioMes.create({ data: { periodo: "2026-02", crcPorUsd: 500, fuente: "BCCR", registradoPor: "alex@smarteam.test", registradoEn: AHORA } });
    await prisma.comisionPartner.create({
      data: { partner: "Alpiña", monto: 300, moneda: "USD", fecha: new Date("2026-03-01T00:00:00Z"), facturaAliado: "INV-3", registradoPor: "alex@smarteam.test" },
    });
    await prisma.clienteMercury.create({ data: { mercuryCustomerId: "cli-1", nombre: "Teamnet", cuentaId: a.id, sincronizadoEn: AHORA } });

    // Odoo: servicio pagado en dos partes (enero y abril), con IVA en lo aplicado.
    const servicio = await odoo({ cuentaId: a.id });
    await pago("ODOO", servicio.id, "2026-01-29", 565);
    await pago("ODOO", servicio.id, "2026-04-17", 565);
    // Su nota de crédito de febrero resta en febrero.
    await odoo({ cuentaId: a.id, moveType: "out_refund", invoiceDate: new Date("2026-02-03T00:00:00Z"), montoNeto: 100, montoTotal: 113 });
    // Licencia en colones (Publimark): 34,7 % servicio, a la tasa de febrero; por cobrar entera.
    await odoo({ cuentaId: b.id, moneda: "CRC", invoiceDate: new Date("2026-02-10T00:00:00Z"), montoNeto: 500_000, montoTotal: 565_000, montoResidual: 565_000, paymentState: "not_paid" });
    // Entre sociedades: se guarda su pago y no es cobrado.
    const soc = await odoo({ odooPartnerNombre: "Smarteam Consultora LLC", invoiceDate: new Date("2026-03-20T00:00:00Z"), montoNeto: 8387, montoTotal: 8387 });
    await pago("ODOO", soc.id, "2026-03-30", 8387);
    // De 2025, pagada en enero de 2026: cobrado de 2026, no facturado.
    const vieja = await odoo({ cuentaId: a.id, numero: "FAC/2025/0180", invoiceDate: new Date("2025-12-18T00:00:00Z"), montoNeto: 1867, montoTotal: 1867 });
    await pago("ODOO", vieja.id, "2026-01-12", 1867);
    // Lo que no entra: anulada en borrador, desaparecida de la copia.
    await odoo({ cuentaId: a.id, state: "cancel", invoiceDate: new Date("2026-02-01T00:00:00Z") });
    await odoo({ cuentaId: a.id, estadoEspejo: "DESAPARECIDA", invoiceDate: new Date("2026-02-01T00:00:00Z") });
    // Mercury: pagada sin pago guardado (sin día), anulada, y la de una comisión.
    await mercury("INV-1");
    await mercury("INV-2", { estado: "Cancelled" });
    const deLaComision = await mercury("INV-3", { monto: 300 });
    // Nexus la deja por confirmar con «Comisión» primero (está en facturaAliado); Alex confirmó la propuesta.
    await prisma.claseConfirmada.create({ data: { fuente: "MERCURY", facturaMercuryId: deLaComision.id, clase: "COMISION", confirmadaPor: "alex@smarteam.test" } });

    const r = await cargarDocumentosDelAnio(2026, "2026-12-13");
    const m = (n: number) => r.meses[n - 1];
    expect(m(1).facturado).toEqual({ servicio: 1000, licencias: 0, comisiones: 0, noEsVenta: 0 });
    expect(m(1).cobrado.servicio).toBe(2367); // 500 de la de enero y 1867 de la de 2025
    expect(m(4).cobrado.servicio).toBe(500);
    expect(m(2).facturado).toEqual({ servicio: -100 + 347, licencias: 653, comisiones: 0, noEsVenta: 0 });
    expect(m(2).porCobrar).toBe(1000);
    expect(m(3).facturado).toEqual({ servicio: 1000, licencias: 0, comisiones: 300, noEsVenta: 8387 });
    expect(m(3).cobrado).toEqual({ servicio: 0, licencias: 0, comisiones: 0 });
    expect(m(3).pagosQueNoSonCobrado).toBe(8387);
    expect(m(3).pagadoSinFecha).toBe(1300); // INV-1 e INV-3 pagadas en Mercury sin día guardado
    expect(r.sinTasa).toBe(0);
    expect(r.documentos.map((d) => d.numero).sort()).toEqual(["FAC/2025/0180", "FAC/2026/0001", "FAC/2026/0002", "FAC/2026/0003", "FAC/2026/0004", "INV-1", "INV-3"]);
  });

  it("una sin cuenta queda por confirmar; el clic la confirma, firmado, y la saca de la lista", async () => {
    const f = await odoo({ odooPartnerNombre: "AGRIKOVA SOCIEDAD ANONIMA", invoiceDate: new Date("2026-02-10T00:00:00Z") });
    const antes = await cargarFacturasPorConfirmar("2026-12-13", AHORA);
    expect(antes.pendientes.map((x) => [x.numero, x.motivo, x.propuesta])).toEqual([[f.numero, "SIN_CUENTA", "SERVICIO"]]);
    expect(antes.confirmadas).toEqual([]);
    expect((await cargarDocumentosDelAnio(2026, "2026-12-13")).meses[1].porConfirmar).toBe(1000);

    await confirmarClaseDeFactura({ fuente: "ODOO", facturaId: f.id, clase: "LICENCIA" }, "alex@smarteam.test");
    const despues = await cargarFacturasPorConfirmar("2026-12-13", new Date());
    expect(despues.pendientes).toEqual([]);
    expect(despues.confirmadas.map((x) => [x.numero, x.confirmada?.clase, x.confirmada?.por])).toEqual([[f.numero, "LICENCIA", "alex@smarteam.test"]]);
    // En la confirmada se ve lo que decía Nexus, no «Lo confirmó…» dos veces.
    expect(despues.confirmadas[0]).toMatchObject({ motivo: "SIN_CUENTA", propuesta: "SERVICIO" });
    expect(despues.confirmadas[0].porque).toContain("no tiene cuenta");
    const r = await cargarDocumentosDelAnio(2026, "2026-12-13");
    expect(r.meses[1].facturado).toEqual({ servicio: 0, licencias: 1000, comisiones: 0, noEsVenta: 0 });
    expect(r.meses[1].porConfirmar).toBe(0);

    // Cambiar de idea es otra fila: vale la más nueva, y la anterior queda.
    await confirmarClaseDeFactura({ fuente: "ODOO", facturaId: f.id, clase: "SERVICIO" }, "marco@smarteam.test");
    expect((await cargarDocumentosDelAnio(2026, "2026-12-13")).meses[1].facturado.servicio).toBe(1000);
    expect(await prisma.claseConfirmada.count()).toBe(2);
  });

  it("lee el estado de cada factura: pagada en parte, sin conciliar, impaga, en proceso y los recibos", async () => {
    const a = await cuenta("Electrocaribe");
    // Pagada en parte: queda la mitad por cobrar; de lo pagado, 250 tienen día y 250 no.
    const parcial = await odoo({ cuentaId: a.id, paymentState: "partial", montoResidual: 565, invoiceDate: new Date("2026-05-04T00:00:00Z") });
    await pago("ODOO", parcial.id, "2026-05-20", 282.5);
    // Pagada sin conciliar con el banco: es cobrado, y se cuenta aparte.
    const enPago = await odoo({ cuentaId: a.id, paymentState: "in_payment", invoiceDate: new Date("2026-06-03T00:00:00Z") });
    await pago("ODOO", enPago.id, "2026-06-25", 1130);
    // Un recibo de venta cuenta como factura.
    const recibo = await odoo({ cuentaId: a.id, moveType: "out_receipt", montoNeto: 400, montoTotal: 452, invoiceDate: new Date("2026-08-02T00:00:00Z") });
    await pago("ODOO", recibo.id, "2026-08-02", 452);
    // Mercury: impaga y en proceso son por cobrar.
    await mercury("INV-20", { estado: "Unpaid", monto: 2000, invoiceDate: new Date("2026-07-01T00:00:00Z") });
    await mercury("INV-21", { estado: "Processing", monto: 500, invoiceDate: new Date("2026-07-09T00:00:00Z") });

    const r = await cargarDocumentosDelAnio(2026, "2026-12-13");
    const m = (n: number) => r.meses[n - 1];
    expect([m(5).porCobrar, m(5).pagadoSinFecha, m(5).cobrado.servicio]).toEqual([500, 250, 250]);
    expect([m(6).porCobrar, m(6).pagadoSinFecha, m(6).cobrado.servicio, m(6).pagadoSinConciliar]).toEqual([0, 0, 1000, 1000]);
    expect([m(7).porCobrar, m(7).pagadoSinFecha]).toEqual([2500, 0]);
    expect([m(8).facturado.servicio, m(8).cobrado.servicio]).toEqual([400, 400]);
  });

  it("de enero a marzo la lista sigue con las de diciembre del año que se cierra", async () => {
    const f = await odoo({ odooPartnerNombre: "FINCA MUELLE S.A.", invoiceDate: new Date("2026-12-18T00:00:00Z") });
    const enero = await cargarFacturasPorConfirmar("2027-01-04", new Date("2027-01-04T15:00:00Z"));
    expect(enero.pendientes.map((x) => x.numero)).toEqual([f.numero]);
    const abril = await cargarFacturasPorConfirmar("2027-04-01", new Date("2027-04-01T15:00:00Z"));
    expect(abril.pendientes).toEqual([]);
  });

  it("no confirma una factura que no está en la copia, y la base rechaza una clase que no existe", async () => {
    await expect(confirmarClaseDeFactura({ fuente: "MERCURY", facturaId: "no-existe", clase: "SERVICIO" }, "alex@smarteam.test")).rejects.toBeInstanceOf(CobranzaError);
    const f = await mercury("INV-9");
    await expect(prisma.claseConfirmada.create({ data: { fuente: "MERCURY", facturaMercuryId: f.id, clase: "OTRA", confirmadaPor: "x" } })).rejects.toThrow();
    await expect(prisma.claseConfirmada.create({ data: { fuente: "ODOO", facturaMercuryId: f.id, clase: "SERVICIO", confirmadaPor: "x" } })).rejects.toThrow();
  });
});
