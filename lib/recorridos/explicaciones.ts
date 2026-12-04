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
import { repairTruncatedJson } from "@/lib/ai/json-cortado";
import { loQueFalta } from "@/lib/landing/lo-que-falta";

export const CLAVE_DEL_RECORRIDO = "__recorrido";
/** El Haiku vigente de Nexus (el mismo de la ficha de la reunión y del orden de las listas). */
export const MODELO_DEL_RECORRIDO = "claude-haiku-4-5-20251001";
export const ORIGEN_DEL_RECORRIDO = "artefactos/recorrido";
/** El tope de una explicación ya limpia: 2 a 4 frases caben holgadas. */
export const LARGO_DE_LA_EXPLICACION = 700;
/**
 * Cuánto del contenido de una sección viaja en el pedido. Las secciones con estructura (tramas, modelo, historia, tablas)
 * viajan RESUMIDAS, un renglón por elemento (`contenidoParaExplicar`): las cinco tramas de Cemaco caben enteras con aire.
 * Si igual no entra, se corta por elementos enteros y se avisa cuántos hay en total.
 */
export const TOPE_DEL_CONTENIDO = 6000;
const TOPE_DE_LA_GUIA = 600;
/** El tope de un campo de un elemento (el nombre de una trama, sus reglas…) y de una celda de una tabla. */
const TOPE_DEL_CAMPO = 160;
const TOPE_DE_LA_CELDA = 120;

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
export const VERSION_DEL_RECORRIDO = 7;

/** La huella de una sección: su título y su data. Cambia si cambia cualquiera de los dos (también lo que le falta). */
export function huellaDeLaSeccion(s: Pick<SeccionParaExplicar, "titulo" | "data">): string {
  const t = jsonCanonico({ v: VERSION_DEL_RECORRIDO, titulo: s.titulo.trim(), data: s.data ?? null });
  return `${cyrb53(t, 1)}-${cyrb53(t, 7)}`;
}

/**
 * Con qué título y qué data se explica una sección, sacados de su fila: el título que le puso el equipo, el de su definición
 * o el de la fila; la data, la del primer bloque CARD (la que escribe la generación y guardan los editores). Lo usan el
 * servidor (al pedir) y la pantalla (al mandar la huella de lo que ve): los dos sacan la misma huella del mismo contenido.
 */
export function seccionDeLaFila(f: {
  titleOverride?: string | null;
  label: string;
  labelDeLaDefinicion?: string;
  blocks: readonly { blockType?: string; order?: number; data?: unknown }[];
}): Pick<SeccionParaExplicar, "titulo" | "data"> {
  const card = [...f.blocks].filter((b) => b.blockType === undefined || b.blockType === "CARD").sort((a, b) => (a.order ?? 0) - (b.order ?? 0))[0];
  return { titulo: f.titleOverride?.trim() || f.labelDeLaDefinicion || f.label, data: card?.data ?? null };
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
 * El Json con la entry del recorrido actualizada: suma las `nuevas` a las que ya estaban guardadas (releídas con la fila
 * bloqueada: dos pedidos cruzados no se borran lo suyo) y quita SOLO las de secciones que ya no existen en la copia
 * (`existen`: todas sus secciones, también las ocultas; ocultar y volver a mostrar una sección no vuelve a gastar).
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
  "- En español: nada de palabras en inglés cuando hay una en español (disparador y no trigger, de punta a punta y no end-to-end), salvo los nombres de sistemas y de objetos de HubSpot.",
  "- No afirmes que algo funciona, está probado o está listo si la sección no lo dice: el documento es un diseño, no una prueba.",
  "- Nunca uses nombres internos de campos (headline, subhead, hallazgo, chips, tags, eyebrow, cta, items, filas, celdas): habla de lo que se ve en la página («el título», «la frase de abajo del título», «las etiquetas», «el rótulo de arriba», «el botón», «la tabla»).",
  "",
  'Responde SOLO un JSON: {"explicaciones":[{"key":"<la key>","texto":"<la explicación>"}]}, una entrada por sección pedida, en el mismo orden.',
].join("\n");

const recortar = (t: string, tope: number) => {
  const l = t.replace(/\s+/g, " ").trim();
  return l.length <= tope ? l : `${l.slice(0, tope - 1).trimEnd()}…`;
};

const comoTexto = (v: unknown): string => (typeof v === "string" ? v : typeof v === "number" || typeof v === "boolean" ? String(v) : "");
const listaDeObjetos = (v: unknown): Entry[] => (Array.isArray(v) ? v.filter((x): x is Entry => !!x && typeof x === "object" && !Array.isArray(x)) : []);
/** «rótulo: valor · rótulo: valor», sin los vacíos y con cada valor recortado. */
const campos = (pares: readonly (readonly [string, unknown])[], tope = TOPE_DEL_CAMPO) =>
  pares
    .map(([r, v]) => [r, recortar(comoTexto(v), tope)] as const)
    .filter(([, v]) => v)
    .map(([r, v]) => (r ? `${r}: ${v}` : v))
    .join(" · ");

/** Un grupo de elementos de una sección (las tramas, los objetos, los pasos, las filas…), un renglón por elemento. */
interface GrupoDelResumen {
  /** En plural y en minúscula: «tramas», «filas». */
  nombre: string;
  renglones: string[];
}

/** Las keys que el resumen ya cuenta en sus grupos: no se repiten como campo suelto. */
const KEYS_DE_LOS_GRUPOS = new Set(["tramas", "objetos", "asociaciones", "pasos", "caminos", "columnas", "filas"]);

/**
 * El resumen de una sección CON ESTRUCTURA (lo que no tiene, null): por trama su id, nombre, estado, operación, dirección,
 * disparador, participantes, si falla, reglas y cuántos datos mapea (sin el JSON de ejemplo ni el detalle campo por
 * campo); por objeto su nombre, tipo, llave, campos y si es el central, y sus asociaciones; por paso de la historia su
 * número, etapa, sistema, título y detalle, y sus caminos; de una tabla las columnas y cada fila con sus celdas recortadas.
 * Lo que la sección trae suelto (la intro, la nota, la persona) va arriba.
 */
function gruposDelResumen(o: Entry): { arriba: string[]; grupos: GrupoDelResumen[] } | null {
  const grupos: GrupoDelResumen[] = [];
  if (Array.isArray(o.tramas)) {
    grupos.push({
      nombre: "tramas",
      renglones: listaDeObjetos(o.tramas).map((t) =>
        campos([
          ["", [comoTexto(t.id), comoTexto(t.nombre)].filter((x) => x.trim()).join(": ")],
          ["estado", t.estado],
          ["operación", t.operacion],
          ["dirección", t.direccion],
          ["disparador", t.disparador],
          ["participantes", t.participantes],
          ["si falla", t.si_falla],
          ["reglas", t.reglas],
          ["datos que mapea", listaDeObjetos(t.datos).length || ""],
        ]),
      ),
    });
  }
  if (Array.isArray(o.objetos)) {
    grupos.push({
      nombre: "objetos",
      renglones: listaDeObjetos(o.objetos).map((x) =>
        campos([
          ["", x.nombre],
          ["tipo", x.tipo],
          ["llave", x.llave],
          ["campos", x.campos],
          ["central", /^(s[ií]|true|1|x)$/i.test(comoTexto(x.centro).trim()) ? "sí" : ""],
        ]),
      ),
    });
    grupos.push({
      nombre: "asociaciones",
      renglones: listaDeObjetos(o.asociaciones).map((a) =>
        campos([
          ["", [comoTexto(a.de), comoTexto(a.verbo), comoTexto(a.a)].filter((x) => x.trim()).join(" ")],
          ["cardinalidad", [comoTexto(a.cardinalidad_de), comoTexto(a.cardinalidad_a)].filter((x) => x.trim()).join(" a ")],
        ]),
      ),
    });
  }
  if (Array.isArray(o.pasos)) {
    grupos.push({
      nombre: "pasos",
      renglones: listaDeObjetos(o.pasos).map((p) =>
        campos([
          ["paso", p.n],
          ["etapa", p.zona],
          ["sistema", p.sistema],
          ["", p.titulo],
          ["detalle", p.detalle],
        ]),
      ),
    });
    grupos.push({
      nombre: "caminos",
      renglones: listaDeObjetos(o.caminos).map((c) =>
        campos([
          ["", `${comoTexto(c.de)} → ${comoTexto(c.a)}`],
          ["", c.rotulo],
          ["estado", c.estado],
        ]),
      ),
    });
  }
  const columnas = listaDeObjetos(o.columnas).map((c) => recortar(comoTexto(c.titulo), TOPE_DE_LA_CELDA));
  if (Array.isArray(o.filas)) {
    grupos.push({
      nombre: "filas",
      renglones: listaDeObjetos(o.filas).map((f) => (Array.isArray(f.celdas) ? f.celdas : []).map((c) => recortar(comoTexto(c), TOPE_DE_LA_CELDA) || "—").join(" | ")),
    });
  }
  if (!grupos.length) return null;
  const arriba = Object.entries(o)
    .filter(([k, v]) => !KEYS_DE_LOS_GRUPOS.has(k) && comoTexto(v).trim())
    .map(([k, v]) => `${k}: ${recortar(comoTexto(v), 400)}`);
  if (columnas.some(Boolean)) arriba.push(`columnas: ${columnas.join(" | ")}`);
  for (const g of grupos) g.renglones = g.renglones.filter((r) => r.trim() && r !== "—");
  return { arriba, grupos };
}

/** Arma el resumen con el tope: se corta por renglones enteros y, si falta alguno, se dice cuántos hay en total. */
function resumenConTope(arriba: readonly string[], grupos: readonly GrupoDelResumen[]): string {
  const lineas = [...arriba];
  const avisos: string[] = [];
  // El aire para los avisos del final.
  let resta = TOPE_DEL_CONTENIDO - 300 - arriba.reduce((n, l) => n + l.length + 1, 0);
  for (const g of grupos) {
    const total = g.renglones.length;
    lineas.push(total ? `${g.nombre} (${total}):` : `${g.nombre} (0)`);
    resta -= g.nombre.length + 8;
    let van = 0;
    for (const r of g.renglones) {
      const l = `- ${r}`;
      if (l.length + 1 > resta) break;
      lineas.push(l);
      resta -= l.length + 1;
      van++;
    }
    if (van < total) avisos.push(`(Por largo, de las ${total} ${g.nombre} van solo las primeras ${van}: la sección tiene ${total} en total.)`);
  }
  return [...lineas, ...avisos].join("\n");
}

/**
 * El contenido de una sección para el pedido, sin las marcas internas (`__*`): RESUMIDO si tiene estructura (un renglón por
 * trama, objeto, paso o fila: así Haiku ve la sección entera y no un tercio del JSON), y si no, en JSON compacto. Lo que no
 * entra en `TOPE_DEL_CONTENIDO` se corta avisando: por elementos enteros, con cuántos hay en total, o con «(recortado)».
 */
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
  const conForma = limpio && typeof limpio === "object" && !Array.isArray(limpio) ? gruposDelResumen(limpio as Entry) : null;
  if (conForma) return resumenConTope(conForma.arriba, conForma.grupos);
  const t = typeof limpio === "string" ? limpio : JSON.stringify(limpio);
  const aviso = " … (recortado: la sección sigue)";
  return t.length <= TOPE_DEL_CONTENIDO ? t : `${t.slice(0, TOPE_DEL_CONTENIDO - aviso.length)}${aviso}`;
}

/**
 * Los nombres internos de los campos, por lo que se ve en la página (4 dic: en producción se colaban «el subhead», «el
 * hallazgo» en la explicación). Se aplica a la guía, al propósito y al contenido antes de mandarlos.
 */
const NOMBRES_DE_CAMPO: readonly [RegExp, string][] = [
  [/`?\bheadline\b`?/gi, "el título"],
  [/`?\bsubhead\b`?/gi, "la frase de abajo del título"],
  [/`?\beyebrow\b`?/gi, "el rótulo de arriba del título"],
  [/`?\b(?:tags|chips)\b`?/gi, "las etiquetas"],
  [/`?\bbuttonLabel\b`?/gi, "el texto del botón"],
  [/`?\bcta\b`?/gi, "el botón"],
  [/\bel hallazgo\b/gi, "la frase principal"],
  [/\bhallazgo\b/gi, "frase principal"],
];

/** El texto sin nombres internos de campos (ver `NOMBRES_DE_CAMPO`). */
export function sinNombresDeCampo(texto: string): string {
  return NOMBRES_DE_CAMPO.reduce((t, [re, por]) => t.replace(re, por), texto);
}

/** El mensaje con las secciones a explicar, cada una con su propósito, su guía, lo que le falta y lo que dice hoy. */
export function pedidoDelRecorrido(o: { documento: string; cliente: string; secciones: readonly SeccionParaExplicar[] }): string {
  const bloques = o.secciones.map((s) => {
    const falta = loQueFalta(s.data);
    return [
      `### key: ${s.key}`,
      `Título: ${s.titulo}`,
      s.proposito.trim() ? `Para qué sirve: ${sinNombresDeCampo(recortar(s.proposito, 400))}` : "",
      s.guia.trim() ? `Cómo se escribe (guía; sus ejemplos son de otros clientes): ${sinNombresDeCampo(recortar(s.guia, TOPE_DE_LA_GUIA))}` : "",
      falta ? `Lo que le falta: ${falta}` : "",
      `Contenido de hoy:\n${sinNombresDeCampo(contenidoParaExplicar(s.data))}`,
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

/**
 * Lee el texto que devolvió la IA como objeto. Si vino CORTADO (se le acabaron los tokens a media entrada), se queda con
 * las explicaciones que sí llegaron enteras: corta el texto en la última entrada cerrada de la lista y cierra lo abierto
 * con `repairTruncatedJson`. La entrada a medias se descarta entera (nunca se guarda media explicación). `cortada` dice si
 * hubo que reparar. Nada legible: `{}`.
 */
export function leerRespuestaDelRecorrido(texto: string): { respuesta: Record<string, unknown>; cortada: boolean } {
  let s = texto.trim();
  const cerco = s.match(/```(?:json)?\s*([\s\S]*?)(?:```|$)/);
  if (cerco) s = cerco[1].trim();
  const inicio = s.indexOf("{");
  if (inicio === -1) return { respuesta: {}, cortada: false };
  s = s.slice(inicio);
  const comoObjeto = (t: string): Record<string, unknown> | null => {
    try {
      const o: unknown = JSON.parse(t);
      return o && typeof o === "object" && !Array.isArray(o) ? (o as Record<string, unknown>) : null;
    } catch {
      return null;
    }
  };
  const fin = s.lastIndexOf("}");
  const entera = fin === -1 ? null : comoObjeto(s.slice(0, fin + 1));
  if (entera) return { respuesta: entera, cortada: false };
  // Dónde termina la última entrada ENTERA de la lista: un «}» que, fuera de un texto, deja abiertos solo el objeto de
  // afuera y la lista.
  const pila: string[] = [];
  let enTexto = false;
  let escape = false;
  let ultima = -1;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (escape) {
      escape = false;
      continue;
    }
    if (enTexto) {
      if (c === "\\") escape = true;
      else if (c === '"') enTexto = false;
      continue;
    }
    if (c === '"') enTexto = true;
    else if (c === "{" || c === "[") pila.push(c);
    else if (c === "}" || c === "]") {
      pila.pop();
      if (c === "}" && pila.length === 2 && pila[1] === "[") ultima = i;
    }
  }
  if (ultima === -1) return { respuesta: {}, cortada: true };
  const recortado = s.slice(0, ultima + 1);
  const reparada = comoObjeto(repairTruncatedJson(recortado) ?? recortado);
  return { respuesta: reparada ?? {}, cortada: true };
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
