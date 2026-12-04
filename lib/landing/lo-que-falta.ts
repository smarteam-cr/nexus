/**
 * lib/landing/lo-que-falta.ts — LO QUE LE FALTA A UNA SECCIÓN (el Diseño de la integración, Elías, 4 dic). PURO y
 * client-safe: lo usan el generador que lo escribe, el editor que lo pinta y los chokepoints que lo sacan.
 *
 * Cuando la fuente no alcanza para una sección, la IA no inventa: escribe en `__falta` una o dos frases concretas de qué
 * falta y a quién preguntárselo («Falta saber qué sistema manda en las facturas: pregúntaselo a TI de Cemaco»). Es la
 * hermana de `__porQueVacia` (lib/landing/por-que-vacia.ts), con una diferencia: vale también para una sección que tiene
 * contenido a medias.
 *
 * ── LAS REGLAS ───────────────────────────────────────────────────────────────
 *  · Es del EQUIPO: el editor lo pinta arriba de la sección, en un recuadro ámbar con el botón para agregar contexto y
 *    regenerar solo esa sección. El cliente NUNCA lo ve: el enlace y el PDF lo sacan de la data (`sinFalta`), y no cuenta
 *    como contenido (`NO_CONTENIDO`, lib/landing/is-blank.ts).
 *  · Regenerar lo vuelve a calcular: lo escribe solo la IA, y una sección que ya tiene lo que necesita lo pierde.
 */

export const CLAVE_DE_LO_QUE_FALTA = "__falta";

/** El tope: son una o dos frases, no un párrafo. */
export const LARGO_DE_LO_QUE_FALTA = 400;

/** Lo que falta guardado en la data de la sección, o null. */
export function loQueFalta(data: unknown): string | null {
  if (!data || typeof data !== "object" || Array.isArray(data)) return null;
  const v = (data as Record<string, unknown>)[CLAVE_DE_LO_QUE_FALTA];
  return typeof v === "string" && v.trim() ? v.trim() : null;
}

/** La data con lo que falta (o sin él, con `null` o un texto vacío). No toca nada más. */
export function conLoQueFalta<T extends object>(data: T, falta: string | null): T {
  const out = { ...(data as Record<string, unknown>) };
  const t = (falta ?? "").replace(/\s+/g, " ").trim();
  if (t) out[CLAVE_DE_LO_QUE_FALTA] = t.length <= LARGO_DE_LO_QUE_FALTA ? t : `${t.slice(0, LARGO_DE_LO_QUE_FALTA - 1).trimEnd()}…`;
  else delete out[CLAVE_DE_LO_QUE_FALTA];
  return out as T;
}

/** La data sin lo que falta: lo que viaja al cliente. Acepta cualquier cosa (un bloque de markdown no es un objeto). */
export function sinLoQueFalta<T>(data: T): T {
  if (!data || typeof data !== "object" || Array.isArray(data) || !(CLAVE_DE_LO_QUE_FALTA in (data as object))) return data;
  return conLoQueFalta(data as unknown as object, null) as unknown as T;
}
