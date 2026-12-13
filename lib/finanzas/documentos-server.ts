/**
 * lib/finanzas/documentos-server.ts — carga los documentos del año para `armarDocumentosDelAnio` (lib/finanzas/documentos.ts,
 * plan «Finanzas sin diferencias», paso 5, 2026-12-13). SERVER-ONLY. Solo lee.
 *
 * Entran las facturas y notas de crédito del año, más las de otros años que tienen pagos este año (una de 2025 pagada en
 * 2026 es cobrado de 2026), y los pagos vigentes del año o de esas facturas. Las tasas son las del año
 * (`cargarTasasDelAnio`: los meses que faltan, con la última tasa conocida).
 *
 * ⚠ Los pagos se guardan desde `PAGOS_DESDE` (octubre de 2025): para un año anterior, lo pagado antes de esa fecha sale
 * como «pagado sin fecha».
 */
import "server-only";
import { prisma } from "@/lib/db/prisma";
import type { MonedaEq } from "./equilibrio";
import { cargarTasasDelAnio } from "./tipo-cambio-server";
import { leerDocumentosDeVenta } from "./clase-de-factura-server";
import { armarDocumentosDelAnio, type DocumentosDelAnio, type PagoDeUnDocumento } from "./documentos";

const dia = (d: Date) => d.toISOString().slice(0, 10);

/** Los documentos de un año, por mes, en la moneda que se pide. */
export async function cargarDocumentosDelAnio(anio: number, hoyISO: string, moneda: MonedaEq = "USD"): Promise<DocumentosDelAnio> {
  const desde = new Date(`${anio}-01-01T00:00:00Z`);
  const hasta = new Date(`${anio + 1}-01-01T00:00:00Z`);
  const rango = { gte: desde, lt: hasta };
  const [filas, tasas] = await Promise.all([
    prisma.pagoDeFactura.findMany({
      where: {
        estadoEspejo: "VIGENTE",
        OR: [{ fecha: rango }, { facturaOdoo: { invoiceDate: rango } }, { facturaMercury: { invoiceDate: rango } }],
      },
      select: { facturaOdooId: true, facturaMercuryId: true, fecha: true, monto: true, tipo: true, estadoEspejo: true },
    }),
    cargarTasasDelAnio(anio, hoyISO),
  ]);
  const pagos: PagoDeUnDocumento[] = filas.map((p) => ({
    documentoId: (p.facturaOdooId ?? p.facturaMercuryId) as string,
    fechaISO: dia(p.fecha),
    monto: Number(p.monto),
    tipo: p.tipo,
    estadoEspejo: p.estadoEspejo,
  }));
  const documentos = await leerDocumentosDeVenta(desde, hasta, {
    odoo: [...new Set(filas.flatMap((p) => (p.facturaOdooId ? [p.facturaOdooId] : [])))],
    mercury: [...new Set(filas.flatMap((p) => (p.facturaMercuryId ? [p.facturaMercuryId] : [])))],
  });
  return armarDocumentosDelAnio({ anio, moneda, documentos, pagos, tasas: new Map(tasas.tasas.map((t) => [t.periodo, t])) });
}
