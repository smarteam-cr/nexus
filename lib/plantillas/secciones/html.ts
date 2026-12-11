/**
 * lib/plantillas/secciones/html.ts — las piezas de HTML que comparten los bloques y las secciones propias de cada
 * plantilla (11 dic; DECISIONS «Las plantillas del conector se arman con secciones comunes»). PURO.
 *
 * Los textos que reciben son HTML de confianza: los escribe el código de las semillas (pueden traer <b>, <span class="mono">
 * o un hueco «[[…]]»). Solo los atributos se escapan.
 */
import { sinTildes } from "../estructura";

/** Un atributo seguro entre comillas dobles. */
export const attr = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;");

/** Junta piezas de HTML, una por línea. */
export const juntar = (xs: readonly (string | false | null | undefined)[]) => xs.filter(Boolean).join("\n");

/** Un identificador para un atributo id o data-tab: sin tildes, en minúsculas y con guiones. */
export const idDe = (s: string) =>
  sinTildes(s)
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "x";

/** Un nombre interno, un campo o un código: en letra de código. */
export const mono = (s: string) => `<span class="mono">${s}</span>`;

/** Un DATO OBLIGATORIO de la plantilla (lo lee lib/plantillas/estructura.ts). */
export interface Obligatorio {
  clave: string;
  /** Cómo se nombra en el aviso de que falta («la fecha comprometida»). */
  nombre: string;
  /**
   * Expresión que lo encuentra en el texto de un documento que perdió la marca. Tiene que pedir el VALOR, nunca solo el
   * rótulo: el rótulo ya viene escrito en la plantilla y con un hueco [[ ]] sin llenar el dato contaría como puesto (lo
   * cuida secciones.test.ts). Arma el patrón con `despuesDe` o `FECHA`; sin un valor que se reconozca, sin patrón.
   */
  patron?: string;
}

/** Una fecha escrita como la escribe un documento: «15 nov», «8 de dic», «2026-12-08» o «8/12». */
export const FECHA = "\\d{1,2}( de)? (ene|feb|mar|abr|may|jun|jul|ago|sep|oct|nov|dic)[a-z]*|\\d{4}-\\d{1,2}-\\d{1,2}|\\d{1,2}/\\d{1,2}";

/**
 * El patrón de «un rótulo seguido de algo que no es un hueco [[ ]]». El rótulo, sin partes opcionales: con «( cs)?» la
 * expresión retrocede y toma la «c» de «cs» como el dato.
 */
// Una letra o un dígito, no `\\S`: Nexus pasa el patrón a minúsculas (sinTildes) y `\\S` se volvería `\\s`.
export const despuesDe = (rotulo: string) => `${rotulo} (?!\\[\\[)[a-z0-9]`;

/** El patrón de «un rótulo seguido de una fecha». */
export const fechaDespuesDe = (rotulo: string) => `(${rotulo}) (${FECHA})`;

/** Envuelve `interior` con la marca de un obligatorio; sin obligatorio, lo deja tal cual. */
export function conObligatorio(o: Obligatorio | undefined, interior: string, clase?: string): string {
  if (!o) return interior;
  const patron = o.patron ? ` data-patron="${attr(o.patron)}"` : "";
  const c = clase ? ` class="${clase}"` : "";
  return `<div${c} data-obligatorio="${attr(o.clave)}" data-nombre="${attr(o.nombre)}"${patron}>${interior}</div>`;
}

/** Una columna de tabla: su texto y, si hace falta, su ancho («18%»). */
export type Columna = string | { texto: string; ancho?: string };

/**
 * Una tabla del aspecto editorial: encabezado en mayúsculas sobre la raya navy, la primera columna en negrita. Las filas
 * son celdas de HTML; una fila `{ grupo }` es el rótulo de un grupo (como el de la ficha de HubSpot).
 */
export function tabla(columnas: readonly Columna[], filas: readonly (readonly string[] | { grupo: string; n?: number })[], opciones: { densa?: boolean } = {}): string {
  const th = columnas
    .map((c) => (typeof c === "string" ? `<th>${c}</th>` : `<th${c.ancho ? ` style="width:${c.ancho}"` : ""}>${c.texto}</th>`))
    .join("");
  const tr = filas
    .map((f) =>
      "grupo" in f
        ? `<tr class="grupo"><td colspan="${columnas.length}">${f.grupo}${f.n != null ? `<span class="n">${f.n}</span>` : ""}</td></tr>`
        : `<tr>${(f as readonly string[]).map((c) => `<td>${c}</td>`).join("")}</tr>`,
    )
    .join("\n");
  return `<div class="caja-tabla"><table class="tb${opciones.densa ? " tp" : ""}"><thead><tr>${th}</tr></thead><tbody>\n${tr}\n</tbody></table></div>`;
}

/** Bloques de texto con raya navy arriba: «Lo que entra / Lo que no entra / Para qué». */
export function rayas(items: readonly { titulo: string; texto: string }[]): string {
  return `<div class="rayas">${items.map((i) => `<div><b>${i.titulo}</b>${i.texto}</div>`).join("")}</div>`;
}

/** Tarjetas blancas con título, texto y un pie opcional. */
export function tarjetas(items: readonly { titulo: string; texto: string; pie?: string }[]): string {
  return `<div class="tarjetas">${items
    .map((i) => `<div class="tarjeta"><b>${i.titulo}</b><div class="texto">${i.texto}</div>${i.pie ? `<div class="pie">${i.pie}</div>` : ""}</div>`)
    .join("\n")}</div>`;
}

/** Un subtítulo dentro de una sección («Las conexiones», «Fuera de esta etapa»). */
export const subRotulo = (s: string) => `<div class="sub-rotulo">${s}</div>`;

/** Una nota corta al pie de un bloque. */
export const nota = (s: string) => `<p class="nota">${s}</p>`;
