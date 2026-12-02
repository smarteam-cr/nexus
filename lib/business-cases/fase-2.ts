/**
 * lib/business-cases/fase-2.ts — «Fase 2: siguiente etapa recomendada» de la propuesta (2026-12-02, Elías con Líneas
 * Hospitalarias). PURO: lo usan la sección del documento, la ruta del catálogo y las pruebas.
 *
 * La fase 2 es una RECOMENDACIÓN, no lo que se aprueba:
 *   - va en su propia sección, después de «Casos de uso incluidos» y antes de la Inversión;
 *   - NO suma al total de la Inversión ni a la forma de pago (la Inversión y la forma de pago solo leen la sección
 *     `inversion`: esta sección nunca entra ahí);
 *   - lleva su propio total, con una nota que dice que el precio se confirma al cerrar el diagnóstico de la fase 1.
 *
 * Los casos salen del MISMO catálogo de Nexus (`CATALOGO_DE_CASOS`) con el precio mínimo de sus actividades por
 * defecto (horas × tarifa del segmento), en la moneda de la propuesta. Se pueden retocar a mano después.
 */
import { formatRango, sumaLineas } from "@/lib/landing/money";
import { cifraDeLinea, enLaMoneda } from "./casos-a-la-propuesta";

/** La key de la sección. */
export const SECCION_FASE_2 = "casos_fase_2";

/** Un caso del catálogo como lo ofrece el selector de la fase 2 (lo arma el servidor: las horas no viajan al navegador). */
export interface CasoParaLaFase2 {
  casoId: string;
  titulo: string;
  /** Qué resuelve: la promesa del catálogo, en una frase. */
  resuelve: string;
  /** El precio mínimo en dólares (horas × tarifa del segmento). 0 = el caso no tiene actividades con tiempo. */
  usd: number;
}

/** Una fila de la sección (el mismo shape que `CasoFase2Item` en components/landing/types.ts). */
export interface FilaDeLaFase2 {
  title: string;
  detail: string;
  price: string;
  casoId?: string;
}

/**
 * La fila de un caso del catálogo, con su precio en la moneda de la propuesta. Sin tipo de cambio (propuesta en otra
 * moneda que no declaró cuántos vale un dólar) o sin horas, el precio queda vacío: Ventas lo escribe, no se inventa.
 */
export function filaDeLaFase2(caso: CasoParaLaFase2, moneda: string, tipoDeCambio: number | null): FilaDeLaFase2 {
  const monto = caso.usd > 0 ? enLaMoneda(caso.usd, moneda, tipoDeCambio) : null;
  return { title: caso.titulo, detail: caso.resuelve, price: monto === null ? "" : cifraDeLinea(monto), casoId: caso.casoId };
}

/** El total de la fase 2, como se pinta. `pendientes` = filas con algo escrito que no es un monto (no entran a la suma). */
export function totalDeLaFase2(
  items: readonly { price?: string | null }[] | null | undefined,
  moneda: string,
): { texto: string; pendientes: number } {
  const s = sumaLineas((items ?? []).map((i) => ({ monto: i?.price ?? "" })), moneda);
  return { texto: s.total ? formatRango(s.total, moneda) : "", pendientes: s.pendientes };
}

/** Lo que sale de un id de la preventa (`cat-…`) para compararlo con el del catálogo. */
const idDelCatalogo = (id: string) => id.trim().replace(/^cat-/, "");
const normal = (t: string) => t.trim().toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/\s+/g, " ");

/**
 * Los casos que el selector de la fase 2 puede ofrecer: el catálogo SIN los que ya están en «Casos de uso incluidos»
 * (por su `casoId` o por el mismo título). Un caso no se cobra en la Inversión y se recomienda a la vez como «no incluido».
 */
export function casosParaLaFase2(
  catalogo: readonly CasoParaLaFase2[],
  secciones: readonly { key: string; data: unknown }[],
): CasoParaLaFase2[] {
  const fase1 = secciones.find((s) => s.key === "casos_de_uso")?.data as { items?: { casoId?: unknown; title?: unknown }[] } | null | undefined;
  const items = Array.isArray(fase1?.items) ? fase1.items : [];
  const ids = new Set(items.map((i) => (typeof i?.casoId === "string" ? idDelCatalogo(i.casoId) : "")).filter(Boolean));
  const titulos = new Set(items.map((i) => (typeof i?.title === "string" ? normal(i.title) : "")).filter(Boolean));
  return catalogo.filter((c) => !ids.has(c.casoId) && !titulos.has(normal(c.titulo)));
}
