/**
 * lib/cobranza/odoo/pagos.ts — las conciliaciones de cada factura de Odoo, con su monto y su día (2026-12-13, plan
 * «Finanzas sin diferencias», paso 2). Solo lectura.
 *
 * Es el camino que hacía `fechasDePagoEnOdoo` (fechas-de-pago.ts), que ahora lo usa: la línea por cobrar de la factura
 * → sus conciliaciones parciales → la línea de la contrapartida. La diferencia es lo que devuelve: cada conciliación con
 * lo que aplicó a la factura y el asiento que la pagó, no solo el último día. Un pago que paga varias facturas son
 * varias conciliaciones con el mismo `odooPagoMoveId`; una factura pagada en partes, varias conciliaciones.
 *
 * ⚠ Las conciliaciones de diferencia de cambio (monto 0 en la moneda de la contrapartida) no se devuelven: una factura
 * en dólares se concilia días después por 0 dólares y algunos colones. Es la misma regla de siempre de
 * `fechasDePagoEnOdoo`, que no puede cambiar sin cambiar el día con que el libro cobra.
 * ⚠ Qué saldó la factura (`tipo`) sale de la contrapartida: un pago registrado o una línea del extracto del banco es
 * `PAGO`; una nota de crédito, `NOTA_DE_CREDITO` (no entró plata); cualquier otro asiento, `OTRO`.
 *
 * Habla con Odoo solo por el puerto (`OdooTransport`): ni HTTP ni base acá (guardas.test.ts).
 */
import type { PagoLeido, TipoDePago } from "@/lib/cobranza/pagos-de-facturas";
import type { OdooTransport } from "./transporte";

/** De a cuántas facturas se pide (cada pedido es un `id in [...]`: un dominio enorme no lo acepta cualquier servidor). */
const LOTE = 200;

const idDe = (v: unknown): number => (Array.isArray(v) ? Number(v[0]) : Number(v));
const nombreDe = (v: unknown): string | null => (Array.isArray(v) && typeof v[1] === "string" ? v[1] : null);
const tieneId = (v: unknown): boolean => (Array.isArray(v) ? Number(v[0]) > 0 : Number(v) > 0);

/** Una conciliación de la línea por cobrar de una factura, tal como la da Odoo. */
export interface ConciliacionDeOdoo {
  odooPartialId: number;
  /** La factura (`account.move`). */
  odooMoveId: number;
  /** Lo aplicado, en la moneda de la factura (`debit_amount_currency`). */
  montoFactura: number;
  /** La línea de la contrapartida y su asiento (0 si Odoo no la devolvió). */
  odooPagoLineId: number;
  odooPagoMoveId: number;
  /** `YYYY-MM-DD` de la línea de la contrapartida, o null si Odoo no la dio. */
  fecha: string | null;
  tipo: TipoDePago;
  diario: string | null;
}

/** Qué saldó la factura, por la línea de la contrapartida. */
export function tipoDeContrapartida(linea: Record<string, unknown>): TipoDePago {
  if (tieneId(linea.payment_id) || tieneId(linea.statement_line_id)) return "PAGO";
  if (linea.move_type === "out_refund" || linea.move_type === "in_refund") return "NOTA_DE_CREDITO";
  return "OTRO";
}

/** Los campos de la línea de la contrapartida. */
export const ODOO_CAMPOS_CONTRAPARTIDA = ["id", "date", "move_id", "payment_id", "statement_line_id", "move_type", "journal_id"] as const;

export interface LecturaDeConciliaciones {
  conciliaciones: ConciliacionDeOdoo[];
  /**
   * Las facturas que Odoo devolvió enteras: su línea por cobrar, cada conciliación y cada contrapartida con su día. De
   * ellas, lo que no vino no está conciliado. Si falta una pieza (un permiso, una lectura cortada), la factura no está
   * acá y la copia no deshace ninguno de sus pagos.
   */
  vistas: Set<number>;
  /** Cuántas llamadas a Odoo hizo (para medir la copia horaria). */
  pedidos: number;
}

/**
 * Las conciliaciones de las facturas pedidas, sin las diferencias de cambio. En lote: hasta tres pedidos por cada
 * `LOTE` facturas (las líneas por cobrar, sus conciliaciones, las contrapartidas). Si Odoo falla, lanza: quien llama
 * decide qué hacer.
 */
export async function leerConciliacionesDeOdoo(t: OdooTransport, odooMoveIds: readonly number[]): Promise<LecturaDeConciliaciones> {
  const out: LecturaDeConciliaciones = { conciliaciones: [], vistas: new Set(), pedidos: 0 };
  const ids = [...new Set(odooMoveIds)];
  for (let i = 0; i < ids.length; i += LOTE) {
    const lote = ids.slice(i, i + LOTE);
    out.pedidos++;
    const lineas = await t.buscarYLeer(
      "account.move.line",
      [["move_id", "in", lote], ["account_id.account_type", "=", "asset_receivable"]],
      ["id", "move_id", "matched_credit_ids"],
      {},
    );
    /** conciliación → la factura a la que pertenece. */
    const facturaDelParcial = new Map<number, number>();
    for (const l of lineas) {
      const moveId = idDe(l.move_id);
      out.vistas.add(moveId);
      for (const p of Array.isArray(l.matched_credit_ids) ? (l.matched_credit_ids as number[]) : []) facturaDelParcial.set(Number(p), moveId);
    }
    if (!facturaDelParcial.size) continue;
    out.pedidos++;
    const recs = await t.buscarYLeer(
      "account.partial.reconcile",
      [["id", "in", [...facturaDelParcial.keys()]]],
      ["id", "debit_amount_currency", "credit_amount_currency", "credit_move_id"],
      {},
    );
    /* Una conciliación que Odoo no devolvió (se pidió por id y no vino): la lectura de esa factura no está completa. */
    const devueltos = new Set(recs.map((r) => Number(r.id)));
    for (const [parcial, moveId] of facturaDelParcial) if (!devueltos.has(parcial)) out.vistas.delete(moveId);
    const parciales = recs.filter(
      (r) => Number(r.credit_amount_currency) > 0 && Array.isArray(r.credit_move_id) && facturaDelParcial.has(Number(r.id)),
    );
    if (!parciales.length) continue;
    out.pedidos++;
    const contrapartidas = new Map(
      (
        await t.buscarYLeer(
          "account.move.line",
          [["id", "in", [...new Set(parciales.map((r) => idDe(r.credit_move_id)))]]],
          [...ODOO_CAMPOS_CONTRAPARTIDA],
          {},
        )
      ).map((l) => [Number(l.id), l]),
    );
    for (const r of parciales) {
      const lineaId = idDe(r.credit_move_id);
      const linea = contrapartidas.get(lineaId);
      const d = linea ? String(linea.date ?? "").slice(0, 10) : "";
      /* Una contrapartida que no vino, o sin día: tampoco está completa. */
      if (!linea || !/^\d{4}-\d{2}-\d{2}$/.test(d)) out.vistas.delete(facturaDelParcial.get(Number(r.id))!);
      out.conciliaciones.push({
        odooPartialId: Number(r.id),
        odooMoveId: facturaDelParcial.get(Number(r.id))!,
        montoFactura: Number(r.debit_amount_currency) || 0,
        odooPagoLineId: lineaId,
        odooPagoMoveId: linea && tieneId(linea.move_id) ? idDe(linea.move_id) : 0,
        fecha: /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : null,
        tipo: linea ? tipoDeContrapartida(linea) : "OTRO",
        diario: linea ? nombreDe(linea.journal_id) : null,
      });
    }
  }
  return out;
}

/* ── Qué leer y qué guardar (puro) ──────────────────────────────────────────────── */

/**
 * Cada cuántas horas se relee una factura aunque no haya cambiado. Atrapa lo que Odoo cambia sin tocar la factura
 * (desconciliar y volver a conciliar por el mismo monto). Con la copia de 6:00 a 19:00, es una vez por día.
 */
export const HORAS_PARA_RELEER_PAGOS = 20;

/**
 * Las facturas cuyos pagos hay que leer en esta copia: las que no tienen la marca (las nuevas, la primera carga, las que
 * cambiaron: la copia de las facturas se la borra en la misma escritura del cambio, y las que el freno retuvo) y las
 * que no se leen hace más de `HORAS_PARA_RELEER_PAGOS`. Con eso la copia horaria casi nunca le pide nada más a Odoo.
 */
export function facturasPorLeer<F extends { pagosLeidosEn: Date | null }>(facturas: readonly F[], ahora: Date): F[] {
  const vence = ahora.getTime() - HORAS_PARA_RELEER_PAGOS * 3_600_000;
  return facturas.filter((f) => !f.pagosLeidosEn || f.pagosLeidosEn.getTime() <= vence);
}

/**
 * Las conciliaciones como pagos de Nexus: desde `desde` (`PAGOS_DESDE`), con monto, y de una factura conocida. Una
 * conciliación sin día no se guarda: no se le inventa un mes.
 */
export function pagosDeLasConciliaciones(
  conciliaciones: readonly ConciliacionDeOdoo[],
  facturas: ReadonlyMap<number, { id: string; moneda: string }>,
  desde: string,
): PagoLeido[] {
  const out: PagoLeido[] = [];
  for (const c of conciliaciones) {
    const f = facturas.get(c.odooMoveId);
    if (!f || !c.fecha || c.fecha < desde || !(c.montoFactura > 0)) continue;
    out.push({
      idExterno: String(c.odooPartialId),
      facturaId: f.id,
      pagoExterno: c.odooPagoMoveId > 0 ? String(c.odooPagoMoveId) : null,
      fecha: c.fecha,
      monto: Math.round(c.montoFactura * 100) / 100,
      moneda: f.moneda,
      tipo: c.tipo,
      origen: "CONCILIACION",
      diario: c.diario,
    });
  }
  return out;
}
