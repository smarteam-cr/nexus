/**
 * lib/casos-de-uso/en-la-preventa.ts — el catálogo de casos de uso dentro de la preventa. PURO.
 *
 * Un caso del catálogo elegido en una preventa se guarda con el id `cat-<id del catálogo>`: así no se confunde con
 * un caso libre del agente (`ia-…`) ni con una fila de la tabla `UseCase` (esa trae precio y entra a la propuesta
 * como `BusinessCaseUseCase`). El de `cat-` no tiene precio todavía (fase 2): entra a la propuesta como contexto,
 * con lo que el cliente obtiene. La nota interna del caso (`aviso`) nunca sale de acá.
 */
import { CATALOGO_DE_CASOS, casoPorId, tituloVigente, type CasoDelCatalogo } from "./catalogo";

const PREFIJO = "cat-";

export function idEnLaPreventa(casoId: string): string {
  return `${PREFIJO}${casoId}`;
}

/** El caso del catálogo detrás de un id de la preventa, si lo es. */
export function casoDeLaPreventa(useCaseId: string): CasoDelCatalogo | undefined {
  return useCaseId.startsWith(PREFIJO) ? casoPorId(useCaseId.slice(PREFIJO.length)) : undefined;
}

/**
 * Los títulos con que el agente reconoce un caso que ya está (compara por nombre): el del catálogo de hoy (lo guardado
 * antes del 2026-11-06 puede traer el nombre viejo) y, si se adaptó a la empresa (2026-11-08), también el adaptado.
 */
export function titulosDelCaso(useCaseId: string, c: { titulo: string; tituloDelCatalogo?: string; renombrado?: { antes: string } }): string[] {
  const delCatalogo = casoDeLaPreventa(useCaseId)?.titulo;
  // 2026-12-02: uno que renombró el vendedor cuenta también con el título de antes (el del agente lo volvería a proponer).
  const renombrado = c.renombrado ? [c.titulo, c.renombrado.antes] : [];
  if (c.tituloDelCatalogo) return [...new Set([c.titulo, delCatalogo ?? c.tituloDelCatalogo, ...renombrado])];
  return [...new Set([delCatalogo ?? tituloVigente(c.titulo), ...renombrado])];
}

/** Los casos que tocan alguna de las áreas en juego (los complementarios también: acompañan a cualquiera). */
export function casosParaLasAreas(areas: readonly string[]): CasoDelCatalogo[] {
  return CATALOGO_DE_CASOS.filter((c) => c.areas.some((a) => areas.includes(a)));
}

/** Las dimensiones que mueve el caso en un área (para guardarlas con el caso elegido). */
export function dimensionesEnElArea(caso: Pick<CasoDelCatalogo, "mueve">, areaId: string | null): string[] {
  return caso.mueve.filter((m) => !areaId || m.dimension.split(".")[0] === areaId).map((m) => m.dimension);
}

/**
 * El catálogo como lo lee el agente de casos: id, título, para qué área, el salto que da y cómo lo diría el cliente.
 * Sin la nota interna ni los servicios: lo que el agente escribe llega a la propuesta.
 */
export function catalogoParaElAgente(casos: readonly CasoDelCatalogo[]): string {
  return casos
    .map((c) => {
      const mueve = c.mueve.length ? c.mueve.map((m) => `${m.dimension} ${m.desde}→${m.hasta}`).join(", ") : "no mueve la escala";
      // 2026-11-09 (capas.ts): su capa y en qué se apoya o a qué alimenta, para que el agente arme el plan en orden.
      const apoyo = [...(c.requiere ?? []), ...(c.requiereUnoDe ?? []), ...(c.seApoyaEn ?? [])];
      const conexiones = [apoyo.length ? `se apoya en ${apoyo.join(", ")}` : "", c.alimenta?.length ? `alimenta ${c.alimenta.join(", ")}` : ""].filter(Boolean).join("; ");
      return `- [${c.id}] ${c.titulo}. ${c.promesa} Áreas: ${c.areas.join(", ")}. Capa: ${c.capa}.${conexiones ? ` Conexiones: ${conexiones}.` : ""} Mueve: ${mueve}. Lo dice así: ${c.sintomas.map((s) => `«${s}»`).join(" ")}`;
    })
    .join("\n");
}
