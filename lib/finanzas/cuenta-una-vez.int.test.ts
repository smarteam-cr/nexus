/**
 * lib/finanzas/cuenta-una-vez.int.test.ts — toda factura cuenta una vez (2026-12-13), contra una base REAL. La factura
 * cuyo número está en una comisión (en `facturaAliado` o escrito en el concepto, como las cargó Alex) o en Ingresos
 * variables queda por confirmar con «Comisión» o «No es venta» primero y el porqué: Nexus propone y una persona confirma
 * (Elías). Lo dudoso sigue por confirmar con la propuesta de su cliente. INV67 se pone en rojo si una factura cuenta a la
 * vez como venta y como comisión o ingreso variable: la confirmada como venta siempre, y la por confirmar si lo facturado
 * ya sale de las facturas.
 * Correr con la base local: `npm run test:int`.
 */
import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));

import { prisma } from "@/lib/db/prisma";
import { INV67 } from "@/lib/invariantes/facturas";
import { cargarFacturasPorConfirmar, confirmarClaseDeFactura, leerDocumentosDeVenta } from "./clase-de-factura-server";
import { guardarDecisionFuente } from "./decisiones-server";

const AHORA = new Date("2026-12-13T15:00:00Z");
const HOY = "2026-12-13";
let moveId = 1;

async function odoo(numero: string, partnerId: number, partner: string, montoNeto: number, extra: Record<string, unknown> = {}) {
  return prisma.facturaOdoo.create({
    data: {
      odooMoveId: moveId++, numero, moveType: "out_invoice", state: "posted", paymentState: "paid",
      invoiceDate: new Date("2026-10-28T00:00:00Z"), montoNeto, montoTotal: montoNeto, montoResidual: 0, montoImpuesto: 0, montoTotalSigned: montoNeto,
      moneda: "USD", odooPartnerId: partnerId, odooPartnerNombre: partner, sincronizadoEn: AHORA, ...extra,
    },
  });
}

async function mercury(numero: string, monto: number, cliente: string, nombre: string) {
  return prisma.facturaMercury.create({
    data: {
      mercuryInvoiceId: `m-${numero}`, numero, invoiceDate: new Date("2026-06-05T00:00:00Z"), monto, moneda: "USD", estado: "Paid",
      mercuryCustomerId: cliente, clienteNombre: nombre, creadaEnMercury: AHORA, actualizadaEnMercury: AHORA, sincronizadoEn: AHORA,
    },
  });
}

const registradoPor = "alex@smarteam.test";
const comision = (partner: string, monto: number, data: Record<string, unknown>) =>
  prisma.comisionPartner.create({ data: { partner, monto, moneda: "USD", fecha: new Date("2026-10-28T00:00:00Z"), estado: "COBRADO", confirmadoPor: registradoPor, registradoPor, ...data } });

/**
 * B B Consultores: su factura de comisión FAC/2026/0378 (el número en el concepto, como las cargó Alex) y una nota sin
 * número que no nombra ninguna. Fruitpoint: FAC/2026/0222 en `facturaAliado`. Insider: el MDF INV-26 en Ingresos
 * variables y, además, en una comisión (el doble de los datos, para Alex). Larce: una factura de servicio sin cuenta, y
 * una comisión que nombra FAC/2026/03831, un número que la contiene pero es otro.
 */
async function sembrar() {
  const bb = await odoo("FAC/2026/0378", 40, "B B CONSULTORES ARTAVIA SOCIEDAD ANONIMA", 2592);
  await odoo("NC/2026/0031", 40, "B B CONSULTORES ARTAVIA SOCIEDAD ANONIMA", 100, { moveType: "out_refund", montoTotalSigned: -100 });
  await comision("B B Consultores Artavia", 2592, { concepto: "Comisión · factura FAC/2026/0378" });
  const fruitpoint = await odoo("FAC/2026/0222", 56, "FRUITPOINT DE COSTA RICA", 1110, { paymentState: "not_paid", montoResidual: 1110 });
  await comision("Fruitpoint", 1110, { facturaAliado: "FAC/2026/0222", concepto: "Comisión · factura FAC/2026/0222" });
  const insider = await mercury("INV-26", 5226, "cus-insider", "INSIDER DIGITAL SOCIEDAD ANONIMA");
  await prisma.ingresoVariable.create({
    data: { concepto: "Fondo de mercadeo (MDF) de Insider", monto: 5226, moneda: "USD", fecha: new Date("2026-06-05T00:00:00Z"), referenciaExterna: "INV-26", categoria: "REEMBOLSO", registradoPor },
  });
  await comision("Insider Digital", 5226, { concepto: "Comisión · factura INV-26" });
  await odoo("FAC/2026/0383", 77, "DISTRIBUIDORA LARCE SOCIEDAD ANONIMA", 1750);
  await comision("Otro aliado", 10, { concepto: "Comisión · factura FAC/2026/03831" });
  return { bb, fruitpoint, insider };
}

const claseDe = async () => {
  const docs = await leerDocumentosDeVenta(new Date("2026-01-01T00:00:00Z"), new Date("2027-01-01T00:00:00Z"));
  return new Map(docs.map((d) => [d.numero, d.clasificacion]));
};

describe("toda factura cuenta una vez (2026-12-13)", () => {
  it("la factura que está en una comisión o un ingreso variable queda por confirmar, con la propuesta y dónde está", async () => {
    await sembrar();
    const { pendientes } = await cargarFacturasPorConfirmar(HOY, AHORA);
    const fila = Object.fromEntries(pendientes.map((p) => [p.numero, [p.motivo, p.propuesta, p.porque]]));
    expect(Object.keys(fila).sort()).toEqual(["FAC/2026/0222", "FAC/2026/0378", "FAC/2026/0383", "INV-26", "NC/2026/0031"]);
    // El número en el concepto, como las cargó Alex, y en facturaAliado: las dos proponen «Comisión» y dicen cuál.
    expect(fila["FAC/2026/0378"]).toEqual(["EN_UNA_COMISION", "COMISION", "Está en la comisión de B B Consultores Artavia de octubre de 2026: si es la misma plata, es una comisión."]);
    expect(fila["FAC/2026/0222"]).toEqual(["EN_UNA_COMISION", "COMISION", "Está en la comisión de Fruitpoint de octubre de 2026: si es la misma plata, es una comisión."]);
    // Insider: en Ingresos variables y en una comisión. Se dicen los dos y se propone «No es venta».
    expect(fila["INV-26"]).toEqual([
      "EN_INGRESO_VARIABLE",
      "NO_ES_VENTA",
      "Está en el ingreso variable «Fondo de mercadeo (MDF) de Insider» de junio de 2026 y en la comisión de Insider Digital de octubre de 2026: si es la misma plata, está cargada dos veces y sobra una; la factura no es venta.",
    ]);
    // FAC/2026/03831 no es FAC/2026/0383: Larce sigue proponiendo servicio. La nota de B B no nombra su factura, pero
    // otra factura de B B está en una comisión: lo dudoso propone «Comisión».
    expect(fila["FAC/2026/0383"].slice(0, 2)).toEqual(["SIN_CUENTA", "SERVICIO"]);
    expect(fila["NC/2026/0031"].slice(0, 2)).toEqual(["SIN_CUENTA", "COMISION"]);
    // Mientras nadie confirme, cuenta como servicio.
    expect((await claseDe()).get("FAC/2026/0378")).toMatchObject({ clase: "POR_CONFIRMAR", parteDeServicio: 1 });
  });

  it("confirmada como propone Nexus, cuenta una vez y sale de la lista", async () => {
    const { bb, insider } = await sembrar();
    await confirmarClaseDeFactura({ fuente: "ODOO", facturaId: bb.id, clase: "COMISION" }, registradoPor);
    await confirmarClaseDeFactura({ fuente: "MERCURY", facturaId: insider.id, clase: "NO_ES_VENTA" }, registradoPor);
    const c = await claseDe();
    expect(c.get("FAC/2026/0378")).toMatchObject({ clase: "COMISION", parteDeServicio: 0 });
    expect(c.get("INV-26")).toMatchObject({ clase: "NO_ES_VENTA", motivoNoEsVenta: "CONFIRMADO", parteDeServicio: 0 });
    const { pendientes } = await cargarFacturasPorConfirmar(HOY, new Date());
    expect(pendientes.map((p) => p.numero).sort()).toEqual(["FAC/2026/0222", "FAC/2026/0383", "NC/2026/0031"]);
  });

  it("INV67: con las cuotas, las por confirmar se cuentan en el verde; con las facturas son rojo; la confirmada como servicio, siempre", async () => {
    const { bb, fruitpoint, insider } = await sembrar();
    // Con las cuotas (sin decisión), todavía no cuentan en ningún número: el verde dice cuántas hay que confirmar.
    const conCuotas = await INV67.correr(prisma, AHORA);
    expect(conCuotas.ok).toBe(true);
    expect(conCuotas.lineas[0]).toContain("3 por confirmar están en una comisión o un ingreso variable: confirmarlas antes de usar las facturas");
    // Insider: la misma plata en una comisión y en un ingreso variable. No es rojo de INV67, pero se nombra.
    expect(conCuotas.lineas[0]).toContain("Aparte: INV-26 está en una comisión y en un ingreso variable a la vez");

    // Con las facturas, las tres cuentan como servicio y además en su comisión o su ingreso variable.
    await guardarDecisionFuente("FACTURAS", registradoPor, null);
    const conFacturas = await INV67.correr(prisma, AHORA);
    expect(conFacturas.ok).toBe(false);
    expect(conFacturas.lineas[0]).toContain("3 factura(s) cuentan dos veces");
    expect(conFacturas.lineas[0]).toContain(
      "FAC/2026/0378 (B B CONSULTORES ARTAVIA SOCIEDAD ANONIMA, USD 2592) sigue por confirmar y cuenta como servicio y está en la comisión de B B Consultores Artavia de octubre de 2026",
    );

    // Confirmadas como propone Nexus, vuelve a verde.
    await confirmarClaseDeFactura({ fuente: "ODOO", facturaId: bb.id, clase: "COMISION" }, registradoPor);
    await confirmarClaseDeFactura({ fuente: "ODOO", facturaId: fruitpoint.id, clase: "COMISION" }, registradoPor);
    await confirmarClaseDeFactura({ fuente: "MERCURY", facturaId: insider.id, clase: "NO_ES_VENTA" }, registradoPor);
    expect(await INV67.correr(prisma, AHORA)).toMatchObject({ ok: true });

    // Una persona la cambia a servicio (una fila nueva: la más reciente manda): rojo, también de vuelta en las cuotas.
    await prisma.claseConfirmada.create({
      data: { fuente: "ODOO", facturaOdooId: bb.id, clase: "SERVICIO", confirmadaPor: "marco@smarteam.test", confirmadaEn: new Date(Date.now() + 60_000) },
    });
    await guardarDecisionFuente("CUOTAS", registradoPor, null);
    const r = await INV67.correr(prisma, AHORA);
    expect(r.ok).toBe(false);
    expect(r.lineas[0]).toContain("cuenta como «SERVICIO» (la confirmó marco@smarteam.test) y está en la comisión de B B Consultores Artavia");
    // Se corrige con un clic: la lista la muestra entre las confirmadas aunque hayan pasado más de 30 días.
    const dentroDeDosMeses = new Date(Date.now() + 60 * 86_400_000);
    const { confirmadas } = await cargarFacturasPorConfirmar(HOY, dentroDeDosMeses);
    expect(confirmadas.map((x) => [x.numero, x.confirmada?.clase])).toEqual([["FAC/2026/0378", "SERVICIO"]]);
  });
});
