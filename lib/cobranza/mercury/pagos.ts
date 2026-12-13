/**
 * lib/cobranza/mercury/pagos.ts — el pago de cada factura de Mercury, con su día (2026-12-13, plan «Finanzas sin
 * diferencias», paso 2). PURO: sin Prisma, sin red, sin reloj.
 *
 * Mercury no dice qué día se pagó una factura (su `updatedAt` no cambia al pagarse, medido el 2026-10-22). El día sale
 * del mismo lugar del que lo saca el libro para cobrar (lib/cobranza/libro/hechos.ts › `decidir`), y en el mismo
 * orden: el depósito que la pagó, atado por el nombre de quien pagó o solo por el monto (`entradasDeFacturasConDetalle`),
 * o, sin depósito (tarjeta por Stripe, pago externo), el día en que la copia la vio pagada (`diaVistoPagada`). Así lo
 * guardado y lo que el libro cobra dicen el mismo día, salvo en un empate: dos facturas iguales (mismo cliente, monto y
 * día) se reparten los depósitos por el orden en que llegan, y el libro no desempata (la copia sí, por id). Lo cierra el
 * paso 3 del plan, que reparte los depósitos entre las facturas.
 *
 * ⚠ Una factura que sigue pagada pero esta vez no trae día (otra igual se llevó su depósito) conserva el pago que tenía
 * (lib/cobranza/pagos-de-facturas-copia.ts): dos facturas pueden quedar con el mismo depósito. El monto de cada una es
 * cierto (Mercury dice que las dos están pagadas); el día de la segunda es dudoso.
 *
 * Un pago por factura, por su monto entero, el día en que quedó pagada. Pagada sin ninguno de los dos días, no hay
 * fila: no se le inventa un mes. Una en cero también se guarda (no es cobrada: `porQueNoEsCobrado`, lib/finanzas/documentos.ts).
 *
 * ⚠ LÍMITE DE ESTE PASO: un pago en partes no se lee. Mercury solo da el monto y el estado de la factura, y un depósito
 * de una parte no calza con el monto entero. INV-30 (US$6.333, pagada en dos partes de US$3.167, junio y julio) queda
 * como un pago de 6.333 en julio, o sin pago si ese día no se sabe. Lo arregla el reparto de los depósitos entre las
 * facturas (paso 3 del plan). En Odoo no pasa: cada parte es su conciliación.
 */
import { diaVistoPagada } from "@/lib/cobranza/libro/hechos";
import type { PagoLeido } from "@/lib/cobranza/pagos-de-facturas";
import { entradasDeFacturasConDetalle, type EntradaParaCruzar, type FacturaMercuryParaCruzar } from "./diferencias";

/** Una factura de Mercury para el pago: la del libro, más su id en Mercury. */
export interface FacturaMercuryDelPago extends FacturaMercuryParaCruzar {
  mercuryInvoiceId: string;
}

/** Un depósito de un cliente (ya filtrado con `esEntradaDeCliente`), con su transacción de Mercury. */
export interface EntradaDelPago extends EntradaParaCruzar {
  mercuryTransactionId: string;
}

/** Los pagos de las facturas pagadas de Mercury, desde `desde` (`PAGOS_DESDE`). */
export function pagosDeMercury(
  facturas: readonly FacturaMercuryDelPago[],
  entradas: readonly EntradaDelPago[],
  desde: string,
): PagoLeido[] {
  const atadas = entradasDeFacturasConDetalle(facturas, entradas);
  const transaccion = new Map(entradas.map((e) => [e.id, e.mercuryTransactionId]));
  const out: PagoLeido[] = [];
  for (const f of facturas) {
    if (f.estado !== "Paid") continue;
    const x = atadas.get(f.id);
    const fecha = x ? x.entrada.fecha : diaVistoPagada(f);
    if (!fecha || fecha < desde) continue;
    out.push({
      idExterno: f.mercuryInvoiceId,
      facturaId: f.id,
      pagoExterno: x ? (transaccion.get(x.entrada.id) ?? null) : null,
      fecha,
      monto: Math.round(f.monto * 100) / 100,
      moneda: f.moneda,
      tipo: "PAGO",
      origen: x ? (x.porNombre ? "DEPOSITO_POR_NOMBRE" : "DEPOSITO_POR_MONTO") : "VISTA_PAGADA",
      diario: null,
    });
  }
  return out;
}
