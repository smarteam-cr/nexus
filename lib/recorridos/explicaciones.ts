/**
 * lib/recorridos/explicaciones.ts — LO QUE EXPLICA LA IA EN «RECORRER EL DISEÑO» (Elías, 4 dic: «el recorrido no explica:
 * repite»). PURO: lo usan el servidor que la pide (lib/artefactos/recorrido-server.ts) y las pruebas.
 *
 * Cada paso del recorrido trae, en 2 a 4 frases simples, qué significa esa sección para ESTE cliente, por qué importa y qué
 * conviene revisar o preguntar. Lo escribe Haiku en UNA sola llamada para todas las secciones que hagan falta, con lo que
 * cada sección dice HOY y su propósito (la etiqueta, el tip y la guía de su definición). Solo explica lo que la sección dice
 * y lo que le falta: nunca agrega datos.
 *
 * ── LA CACHÉ ─────────────────────────────────────────────────────────────────
 * En la entry reservada `__recorrido` del Json `ProjectCanvas.sections` (como `__comentarios`; sin DDL), una explicación
 * por sección con la HUELLA del contenido del que salió (`huellaDeLaSeccion`: el título y la data, en JSON canónico). Al
 * abrir el recorrido se pide solo lo que cambió: una sección que el equipo editó o que la IA regeneró tiene otra huella y
 * se vuelve a explicar; las demás salen de la caché sin gastar. Guardarla no toca `contentUpdatedAt` (no es contenido del
 * documento) ni viaja al cliente.
 */
import { loQueFalta } from "@/lib/landing/lo-que-falta";

export const CLAVE_DEL_RECORRIDO = "__recorrido";
/** El Haiku vigente de Nexus (el mismo de la ficha de la reunión y del orden de las listas). */
export const MODELO_DEL_RECORRIDO = "claude-haiku-4-5-20251001";
export const ORIGEN_DEL_RECORRIDO = "artefactos/recorrido";
/** El tope de una explicación ya limpia: 2 a 4 frases caben holgadas. */
export const LARGO_DE_LA_EXPLICACION = 700;
/** Cuánto del contenido de una sección viaja en el pedido. */
export const TOPE_DEL_CONTENIDO = 3500;
const TOPE_DE_LA_GUIA = 600;

export interface SeccionParaExplicar {
  key: string;
  titulo: string;
  /** Para qué sirve (el tip de la definición). */
  proposito: string;
  /** Con qué guía la escribió la IA (el `brief` de la definición), recortada. */
  guia: string;
  data: unknown;
}

export interface ExplicacionGuardada {
  huella: string;
  texto: string;
  /** ISO. */
  en: string;
}

type Entry = Record<string, unknown>;
const entradas = (sections: unknown): Entry[] => (Array.isArray(sections) ? sections.filter((x): x is Entry => !!x && typeof x === "object" && !Array.isArray(x)) : []);

// ── La huella ────────────────────────────────────────────────────────────────────────────────────────────────────────

/** JSON con las claves ordenadas: el mismo contenido da el mismo texto, venga en el orden que venga. */
export function jsonCanonico(v: unknown): string {
  if (v === undefined) return "null";
  if (v === null || typeof v !== "object") return JSON.stringify(v) ?? "null";
  if (Array.isArray(v)) return `[${v.map(jsonCanonico).join(",")}]`;
  const o = v as Record<string, unknown>;
  return `{${Object.keys(o)
    .filter((k) => o[k] !== undefined)
    .sort()
    .map((k) => `${JSON.stringify(k)}:${jsonCanonico(o[k])}`)
    .join(",")}}`;
}

/** Un hash de 53 bits por mitad (cyrb53), dos veces con semillas distintas: sin dependencias, igual en todos lados. */
function cyrb53(t: string, semilla: number): string {
  let h1 = 0xdeadbeef ^ semilla;
  let h2 = 0x41c6ce57 ^ semilla;
  for (let i = 0; i < t.length; i++) {
    const c = t.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

/**
 * La versión de las reglas: entra en la huella, así un cambio de las reglas (o del modelo) rehace las explicaciones
 * guardadas la próxima vez que alguien abre el recorrido. Súbela al cambiar `REGLAS_DEL_RECORRIDO` o `MODELO_DEL_RECORRIDO`.
 */
export const VERSION_DEL_RECORRIDO = 4;

/** La huella de una sección: su título y su data. Cambia si cambia cualquiera de los dos (también lo que le falta). */
export function huellaDeLaSeccion(s: Pick<SeccionParaExplicar, "titulo" | "data">): string {
  const t = jsonCanonico({ v: VERSION_DEL_RECORRIDO, titulo: s.titulo.trim(), data: s.data ?? null });
  return `${cyrb53(t, 1)}-${cyrb53(t, 7)}`;
}

// ── La caché en el Json de la copia ──────────────────────────────────────────────────────────────────────────────────

/** Las explicaciones guardadas, por key de sección. Tolerante a basura. */
export function explicacionesGuardadas(sections: unknown): Record<string, ExplicacionGuardada> {
  const raw = entradas(sections).find((e) => e.key === CLAVE_DEL_RECORRIDO)?.explicaciones;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out: Record<string, ExplicacionGuardada> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!v || typeof v !== "object") continue;
    const o = v as Entry;
    if (typeof o.huella === "string" && typeof o.texto === "string" && o.texto.trim()) {
      out[k] = { huella: o.huella, texto: o.texto, en: typeof o.en === "string" ? o.en : "" };
    }
  }
  return out;
}

/** Las secciones que hay que (volver a) explicar: sin explicación o con otra huella. En el orden dado. */
export function porExplicar(secciones: readonly { key: string; huella: string }[], guardadas: Readonly<Record<string, ExplicacionGuardada>>): string[] {
  return secciones.filter((s) => guardadas[s.key]?.huella !== s.huella).map((s) => s.key);
}

/** Las explicaciones que siguen valiendo: las guardadas cuya huella es la de hoy. */
export function vigentes(secciones: readonly { key: string; huella: string }[], guardadas: Readonly<Record<string, ExplicacionGuardada>>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const s of secciones) if (guardadas[s.key]?.huella === s.huella) out[s.key] = guardadas[s.key].texto;
  return out;
}

/**
 * El Json con la entry del recorrido actualizada: suma las `nuevas` y quita las de secciones que ya no están (`existen`).
 * Toca SOLO esa entry (con `label`, como toda entry: lo exige `parseSectionEntries`).
 */
export function conExplicaciones(sections: unknown, nuevas: Readonly<Record<string, ExplicacionGuardada>>, existen: readonly string[]): Entry[] {
  const quedan = new Set(existen);
  const todas = { ...explicacionesGuardadas(sections), ...nuevas };
  const explicaciones = Object.fromEntries(Object.entries(todas).filter(([k]) => quedan.has(k)));
  return [...entradas(sections).filter((e) => e.key !== CLAVE_DEL_RECORRIDO), { key: CLAVE_DEL_RECORRIDO, label: CLAVE_DEL_RECORRIDO, explicaciones }];
}

// ── El pedido ────────────────────────────────────────────────────────────────────────────────────────────────────────

export const REGLAS_DEL_RECORRIDO = [
  "Acompañas a una persona del equipo de Smarteam a recorrer un documento, sección por sección, antes de mostrárselo al equipo o al cliente.",
  "Para CADA sección que te paso escribe una explicación de 2 a 4 frases cortas y simples (70 palabras como mucho): qué significa esa sección para ESTE cliente, por qué importa y qué conviene revisar o preguntar.",
  "",
  "Reglas:",
  "- Le hablas a la persona de Smarteam que recorre el documento, no al cliente: al cliente lo nombras por su nombre o como «el cliente» (nunca «tu operación», «tu equipo» ni «lo que compraste»).",
  "- Español con tuteo: revisa, pregunta, puedes, confirma, agrégalas. Nunca voseo (revisá, preguntá, podés, vos) ni usted (revise, pregunte, agréguelas, usted).",
  "- Explica SOLO lo que la sección dice y lo que le falta. Nunca agregues datos, sistemas, nombres, cifras, fechas ni decisiones que no estén en su contenido, y nunca la contradigas.",
  "- No copies frases de la sección ni enumeres lo que trae (fila por fila, punto por punto, trama por trama): di de qué se trata en conjunto y nombra a lo sumo una o dos cosas concretas (un sistema, un objeto, una trama) por su nombre.",
  "- Si la sección trae «Lo que le falta», dilo como lo que conviene preguntar o resolver, y a quién si lo dice.",
  "- Si la sección está vacía, di para qué sirve y qué habría que averiguar para llenarla.",
  "- El propósito y la guía de cada sección te dicen para qué existe; sus ejemplos son de otros clientes: nunca los tomes como contenido.",
  "- Palabras de todos los días: nada de markdown, viñetas, títulos ni comillas largas. Sin saludos ni cierre.",
  "",
  'Responde SOLO un JSON: {"explicaciones":[{"key":"<la key>","texto":"<la explicación>"}]}, una entrada por sección pedida, en el mismo orden.',
].join("\n");

/** El contenido de una sección para el pedido: la data sin las marcas internas (`__*`), en JSON compacto y recortado. */
export function contenidoParaExplicar(data: unknown): string {
  const sinMarcas = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(sinMarcas);
    if (v && typeof v === "object") {
      return Object.fromEntries(Object.entries(v as Record<string, unknown>).filter(([k]) => !k.startsWith("__")).map(([k, x]) => [k, sinMarcas(x)]));
    }
    return v;
  };
  const vacio = (v: unknown): boolean =>
    v === null || v === undefined || (typeof v === "string" && !v.trim()) || (Array.isArray(v) ? v.every(vacio) : typeof v === "object" ? Object.values(v as object).every(vacio) : false);
  const limpio = sinMarcas(data);
  if (vacio(limpio)) return "(vacía)";
  const t = typeof limpio === "string" ? limpio : JSON.stringify(limpio);
  return t.length <= TOPE_DEL_CONTENIDO ? t : `${t.slice(0, TOPE_DEL_CONTENIDO - 1)}…`;
}

const recortar = (t: string, tope: number) => {
  const l = t.replace(/\s+/g, " ").trim();
  return l.length <= tope ? l : `${l.slice(0, tope - 1).trimEnd()}…`;
};

/** El mensaje con las secciones a explicar, cada una con su propósito, su guía, lo que le falta y lo que dice hoy. */
export function pedidoDelRecorrido(o: { documento: string; cliente: string; secciones: readonly SeccionParaExplicar[] }): string {
  const bloques = o.secciones.map((s) => {
    const falta = loQueFalta(s.data);
    return [
      `### key: ${s.key}`,
      `Título: ${s.titulo}`,
      s.proposito.trim() ? `Para qué sirve: ${recortar(s.proposito, 400)}` : "",
      s.guia.trim() ? `Cómo se escribe (guía; sus ejemplos son de otros clientes): ${recortar(s.guia, TOPE_DE_LA_GUIA)}` : "",
      falta ? `Lo que le falta: ${falta}` : "",
      `Contenido de hoy: ${contenidoParaExplicar(s.data)}`,
    ]
      .filter(Boolean)
      .join("\n");
  });
  return [`Documento: ${o.documento}`, `Cliente: ${o.cliente}`, `Secciones a explicar (${o.secciones.length}):`, "", bloques.join("\n\n")].join("\n");
}

/** Limpia una explicación: sin markdown ni espacios de más, con el tope. null si no queda nada que sirva. */
export function textoDeLaExplicacion(t: unknown): string | null {
  if (typeof t !== "string") return null;
  const l = t
    .replace(/\*\*|__|`|#+\s/g, "")
    .replace(/^\s*[-*•]\s+/gm, "")
    .replace(/\s+/g, " ")
    .trim();
  if (l.length < 20) return null;
  if (l.length <= LARGO_DE_LA_EXPLICACION) return l;
  // Pasado el tope, hasta la última frase entera que cabe.
  const corte = l.slice(0, LARGO_DE_LA_EXPLICACION);
  const fin = Math.max(corte.lastIndexOf(". "), corte.lastIndexOf("? "));
  return fin > 80 ? corte.slice(0, fin + 1) : `${corte.slice(0, LARGO_DE_LA_EXPLICACION - 1).trimEnd()}…`;
}

/** Lo que devolvió la IA (ya leído como objeto), por key: solo las pedidas y con texto que sirva. */
export function leerExplicaciones(respuesta: unknown, pedidas: readonly string[]): Record<string, string> {
  const lista = respuesta && typeof respuesta === "object" ? (respuesta as Entry).explicaciones : null;
  if (!Array.isArray(lista)) return {};
  const validas = new Set(pedidas);
  const out: Record<string, string> = {};
  for (const x of lista) {
    if (!x || typeof x !== "object") continue;
    const key = (x as Entry).key;
    const texto = textoDeLaExplicacion((x as Entry).texto);
    if (typeof key === "string" && validas.has(key) && texto && !out[key]) out[key] = texto;
  }
  return out;
}
