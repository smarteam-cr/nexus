/**
 * lib/conector-claude/atajos.ts — LOS ATAJOS del conector en Claude (2026-12-09): un prompt de MCP por cada plantilla
 * HTML activa de Nexus, para elegirla desde Claude sin escribir el pedido. PURO (la prueba es ./atajos.test.ts); el
 * registro y el completado de la cuenta están en app/api/mcp/route.ts y ./atajos-server.ts.
 *
 * Todos se llaman «plantilla-…» y su título empieza por «Plantilla:», así quien escribe «plantilla» en Claude los ve
 * juntos, como una lista. Piden la cuenta (su nombre o parte) y, si quiere, qué más pide la persona.
 *
 * El atajo no lee nada de Nexus: arma el pedido. Lo demás lo hace el Claude de la persona con las herramientas, como si lo
 * hubiera escrito: trae la plantilla con `leer_plantilla`, sigue sus instrucciones, propone las reuniones de la cuenta y
 * pregunta cuáles usar (10 dic: la persona decide el contexto), y no sube nada hasta que la persona lo diga.
 */

/** Lo que el atajo necesita de una plantilla HTML activa. */
export interface PlantillaDelAtajo {
  slug: string;
  nombre: string;
  paraQue: string;
}

export const PREFIJO_DEL_ATAJO = "plantilla-";

/** El protocolo deja devolver hasta 100 valores al completar. */
export const TOPE_AL_COMPLETAR = 100;

export const nombreDelAtajo = (slug: string) => `${PREFIJO_DEL_ATAJO}${slug}`;
export const tituloDelAtajo = (nombre: string) => `Plantilla: ${nombre}`;

/** Quita las comillas angulares de lo que escribió la persona, para que no rompa las del pedido. */
export const limpio = (s: string) => s.replace(/[«»]/g, "").replace(/\s+/g, " ").trim();

/** El pedido que el atajo pone en Claude, en tuteo y como si lo escribiera la persona. */
export function mensajeDelAtajo(p: Pick<PlantillaDelAtajo, "slug" | "nombre">, a: { cuenta: string; instrucciones?: string | null }): string {
  const cuenta = limpio(a.cuenta);
  const extra = a.instrucciones?.trim();
  return [
    `Arma «${p.nombre}» con la plantilla de Nexus para la cuenta «${cuenta}».`,
    "",
    `1. Trae la plantilla con leer_plantilla (plantilla: "${p.slug}") y sigue sus instrucciones: ahí dice cómo ubicar la cuenta y su proyecto y qué buscar en sus reuniones y en lo que Nexus sabe de ella.`,
    `2. Ubica la cuenta con buscar_cuenta («${cuenta}»). Si hay más de una parecida, pregúntame cuál antes de seguir.`,
    "3. Antes de armarlo, muéstrame las reuniones candidatas (con la herramienta reuniones): por proyecto o por serie, las del cliente aparte de las de puertas adentro, con su fecha y de qué trató, y marca cuáles propones usar. Pregúntame «¿Uso estas o eliges otras?», salvo que ya te haya dicho cuáles.",
    "4. Muéstrame el documento y no lo subas a Nexus hasta que yo te lo diga. Cuando lo subas con subir_documento, pasa en reuniones los ids de las reuniones que usaste.",
    ...(extra ? ["", `Además: ${extra}`] : []),
  ].join("\n");
}

/** Lo que devuelve el completado: los nombres sin repetir (hasta 100), cuántos hay y si quedaron más. */
export function valoresAlCompletar(nombres: readonly string[]): { values: string[]; total: number; hasMore: boolean } {
  const unicos = [...new Set(nombres)];
  return { values: unicos.slice(0, TOPE_AL_COMPLETAR), total: unicos.length, hasMore: unicos.length > TOPE_AL_COMPLETAR };
}
