/**
 * lib/cobranza/odoo/fechas-de-pago.ts — el día en que entró la plata de una factura de Odoo (2026-10-16). Solo lectura.
 *
 * El espejo copia el ESTADO de pago (`payment_state`) pero no el día: Odoo no lo tiene en la factura, lo tiene en el
 * movimiento con que la concilió. Para cada factura se sigue la línea por cobrar → sus conciliaciones parciales → la
 * línea del pago, y se toma su fecha. Es el mismo camino que usaba scripts/cargar-cuenta-desde-odoo.ts.
 *
 * ⚠ Las conciliaciones de diferencia de cambio (monto 0 en la moneda de la factura) no cuentan: una factura en dólares
 * se concilia días después por 0 dólares y algunos colones, y tomarla corría el día del pago al asiento de fin de mes.
 * Con varios pagos, el último: la factura quedó pagada cuando entró el último.
 *
 * Desde el 2026-12-13 el camino vive en pagos.ts (`leerConciliacionesDeOdoo`), que también lo usa la copia de los pagos:
 * acá solo se toma el último día de cada factura, como siempre.
 *
 * Habla con Odoo solo por el puerto (`OdooTransport`): ni HTTP ni base acá (guardas.test.ts).
 */
import type { OdooTransport } from "./transporte";
import { leerConciliacionesDeOdoo } from "./pagos";

/**
 * odooMoveId → `YYYY-MM-DD`. Una factura sin pago encontrado no está en el mapa.
 * En lote: tres pedidos por cada 200 facturas (las líneas por cobrar, sus conciliaciones, las líneas del pago), en
 * vez de tres por factura. Si Odoo falla, lanza: quien llama decide qué hacer con las facturas sin día.
 */
export async function fechasDePagoEnOdoo(t: OdooTransport, odooMoveIds: readonly number[]): Promise<Map<number, string>> {
  const out = new Map<number, string>();
  const { conciliaciones } = await leerConciliacionesDeOdoo(t, odooMoveIds);
  for (const c of conciliaciones) {
    if (!c.fecha) continue;
    const antes = out.get(c.odooMoveId);
    if (!antes || c.fecha > antes) out.set(c.odooMoveId, c.fecha);
  }
  return out;
}
