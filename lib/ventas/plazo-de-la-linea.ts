/**
 * lib/ventas/plazo-de-la-linea.ts — el plazo de una línea de venta de HubSpot, en meses (plan «Finanzas para 2027», tanda
 * 3.3). SIN IMPORTS a propósito: lo usan la copia de líneas (servidor, en el arranque por los jobs) y la lista de lo
 * recurrente vendido (que también lee la pantalla). Un import compartido entre esos dos lados tumbó el build el 25 nov
 * (docs/KNOWN-ERRORS.md, «Dependency tracking is disabled»).
 */

/** 'P6M', 'P1Y', 'P1Y6M' → meses; o el número de `hs_term_in_months`. null si no se entiende. */
export function plazoEnMeses(periodo: string | null | undefined, terminoEnMeses?: string | number | null): number | null {
  const m = /^P(?:(\d+)Y)?(?:(\d+)M)?(?:\d+[WD])?$/i.exec((periodo ?? "").trim());
  if (m && (m[1] || m[2])) {
    const meses = Number(m[1] ?? 0) * 12 + Number(m[2] ?? 0);
    if (meses >= 1 && meses <= 120) return meses;
  }
  const n = Number(terminoEnMeses);
  return Number.isInteger(n) && n >= 1 && n <= 120 ? n : null;
}
