/**
 * lib/recorridos/comentarios.ts — LOS COMENTARIOS POR SECCIÓN de un documento (Elías, 4 dic: el recorrido del Diseño de
 * la integración). PURO y client-safe: lo usan la ruta que los guarda, la generación que los aplica y la pantalla.
 *
 * Mientras alguien recorre el documento deja, en cada sección, lo que ve mal o lo que falta («esto está mal», «falta el
 * ERP»). Después, «Regenerar con mis comentarios» reescribe SOLO las secciones comentadas, cada una con sus comentarios
 * como instrucción (lib/artefactos/generar-server.ts), y los marca aplicados.
 *
 * ── DÓNDE VIVEN ──────────────────────────────────────────────────────────────
 * En la entry reservada `__comentarios` del Json `ProjectCanvas.sections`, como las instrucciones (`__doc`) y las reuniones
 * elegidas (`__contexto`): sin DDL, el doble guion bajo dice «no soy una sección» y ninguna UI la lista. Guardarlos no toca
 * `contentUpdatedAt` (no es contenido del documento) ni viaja al cliente: el enlace y el PDF leen las secciones, no esta entry.
 *
 * Un comentario aplicado NO se borra: queda con su fecha de aplicado (`aplicadoEn`), así se ve qué se pidió y cuándo se
 * aplicó, y no vuelve a entrar en la próxima regeneración. Borrar es a mano.
 */

export const CLAVE_DE_LOS_COMENTARIOS = "__comentarios";

/** El tope de un comentario: lo que se dice en una mesa, no un documento. */
export const LARGO_DEL_COMENTARIO = 1000;
/** Cuántos guarda un documento: los más viejos aplicados salen primero cuando se pasa. */
export const TOPE_DE_COMENTARIOS = 200;
/**
 * Cuántos PENDIENTES acepta un documento (revisión del 4 dic): todos van juntos a la IA al regenerar, y sin tope el Json y
 * el pedido crecían sin freno. Pasado el tope, la ruta no guarda otro y dice por qué (`MENSAJE_DEL_TOPE`).
 */
export const TOPE_DE_PENDIENTES = 60;
export const MENSAJE_DEL_TOPE = `Este documento ya tiene ${TOPE_DE_PENDIENTES} comentarios por aplicar: aplícalos con «Regenerar con mis comentarios» o borra alguno antes de dejar otro.`;

export interface ComentarioDeSeccion {
  id: string;
  /** La key de la sección comentada. */
  seccion: string;
  texto: string;
  /** Quién lo dejó: su nombre (o su correo si no hay nombre). */
  por: string;
  /** ISO. */
  en: string;
  /** ISO: cuándo lo usó una regeneración. null = pendiente. */
  aplicadoEn: string | null;
}

type Entry = Record<string, unknown>;

const entradas = (sections: unknown): Entry[] => (Array.isArray(sections) ? sections.filter((x): x is Entry => !!x && typeof x === "object") : []);
const texto = (v: unknown): string => (typeof v === "string" ? v : "");

/** Los comentarios guardados, en orden de llegada. Tolerante a basura: lo que no tiene forma de comentario se ignora. */
export function comentariosDe(sections: unknown): ComentarioDeSeccion[] {
  const lista = entradas(sections).find((e) => e.key === CLAVE_DE_LOS_COMENTARIOS)?.comentarios;
  if (!Array.isArray(lista)) return [];
  return lista.flatMap((c): ComentarioDeSeccion[] => {
    if (!c || typeof c !== "object") return [];
    const o = c as Entry;
    const id = texto(o.id);
    const seccion = texto(o.seccion);
    const t = texto(o.texto).trim();
    if (!id || !seccion || !t) return [];
    return [{ id, seccion, texto: t, por: texto(o.por), en: texto(o.en), aplicadoEn: texto(o.aplicadoEn) || null }];
  });
}

/** El Json con la entry de comentarios reemplazada. Toca SOLO esa entry (`label` como toda entry: lo exige `parseSectionEntries`). */
function conLista(sections: unknown, comentarios: readonly ComentarioDeSeccion[]): Entry[] {
  const lista = [...comentarios];
  // Pasado el tope, salen los aplicados más viejos; los pendientes nunca se pierden en silencio.
  while (lista.length > TOPE_DE_COMENTARIOS) {
    const i = lista.findIndex((c) => c.aplicadoEn);
    if (i < 0) break;
    lista.splice(i, 1);
  }
  return [...entradas(sections).filter((e) => e.key !== CLAVE_DE_LOS_COMENTARIOS), { key: CLAVE_DE_LOS_COMENTARIOS, label: CLAVE_DE_LOS_COMENTARIOS, comentarios: lista }];
}

/** Normaliza el texto de un comentario: sin espacios de más y con el tope. */
export function textoDelComentario(t: string): string {
  const limpio = t.replace(/\r\n/g, "\n").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
  return limpio.length <= LARGO_DEL_COMENTARIO ? limpio : `${limpio.slice(0, LARGO_DEL_COMENTARIO - 1).trimEnd()}…`;
}

export function conComentario(sections: unknown, nuevo: Omit<ComentarioDeSeccion, "aplicadoEn">): Entry[] {
  return conLista(sections, [...comentariosDe(sections), { ...nuevo, texto: textoDelComentario(nuevo.texto), aplicadoEn: null }]);
}

export function sinComentario(sections: unknown, id: string): Entry[] {
  return conLista(
    sections,
    comentariosDe(sections).filter((c) => c.id !== id),
  );
}

/** Marca aplicados esos comentarios (los que ya lo estaban conservan su fecha). */
export function conAplicados(sections: unknown, ids: readonly string[], en: string): Entry[] {
  const set = new Set(ids);
  return conLista(
    sections,
    comentariosDe(sections).map((c) => (set.has(c.id) && !c.aplicadoEn ? { ...c, aplicadoEn: en } : c)),
  );
}

export const pendientes = (comentarios: readonly ComentarioDeSeccion[]): ComentarioDeSeccion[] => comentarios.filter((c) => !c.aplicadoEn);

/** ¿Cabe otro pendiente? (`TOPE_DE_PENDIENTES`). */
export const cabeOtroComentario = (sections: unknown): boolean => pendientes(comentariosDe(sections)).length < TOPE_DE_PENDIENTES;

/** Los pendientes agrupados por sección, en el orden en que se comentó cada una por primera vez. */
export function pendientesPorSeccion(comentarios: readonly ComentarioDeSeccion[]): Map<string, ComentarioDeSeccion[]> {
  const out = new Map<string, ComentarioDeSeccion[]>();
  for (const c of pendientes(comentarios)) out.set(c.seccion, [...(out.get(c.seccion) ?? []), c]);
  return out;
}

/**
 * Lo que la IA recibe de los comentarios de UNA sección: cada uno en su línea, con quién lo dijo. Va como «lo que agregó
 * el equipo» en el pedido de esa sección (lib/diseno-integracion/mensaje.ts › `pedidoDeUnaSeccion`).
 */
export function instruccionDeLosComentarios(comentarios: readonly Pick<ComentarioDeSeccion, "texto" | "por">[]): string {
  return comentarios.map((c) => `- ${c.texto.replace(/\s*\n\s*/g, " ")}${c.por ? ` (${c.por})` : ""}`).join("\n");
}
