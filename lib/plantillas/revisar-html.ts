/**
 * lib/plantillas/revisar-html.ts — LO MÍNIMO SEGURO de un HTML que se sube a Nexus (el piloto de plantillas HTML, 5 dic;
 * DECISIONS «Plantillas HTML del conector»). PURO.
 *
 * La barrera de verdad es el aislamiento al servirlo (./aislado.ts): un iframe con sandbox sin `allow-same-origin` y una
 * CSP sin red. Esta revisión es la segunda: lo que el aislamiento igual bloquearía, se RECHAZA al subir con un mensaje que
 * dice qué arreglar, en vez de guardar un documento que se ve roto. Nunca se reescribe el HTML a escondidas.
 *
 * Se rechaza:
 *   · más de 2 MB, o un texto sin ninguna etiqueta HTML;
 *   · un `<script src>` (los scripts van escritos adentro);
 *   · `<iframe>`, `<frame>`, `<object>`, `<embed>`, `<applet>`, `<portal>`, `<base>` y `<meta http-equiv="refresh">`;
 *   · un `<link>` que no sea a las letras de Google (fonts.googleapis.com, fonts.gstatic.com) ni algo ya incrustado
 *     (`data:`, el ícono de la pestaña);
 *   · una imagen o un recurso externo (`src`, `srcset`, `poster`, `href` de `<image>`/`<use>` en SVG, `url(…)` en el CSS):
 *     solo `data:` (la imagen dentro del HTML) o un ancla del mismo documento (`#…`);
 *   · un `@import` de CSS que no sea de las letras de Google.
 * Los enlaces `<a href>` a otras páginas quedan: el marco no abre ventanas.
 */
import { Parser } from "htmlparser2";
import { leerEstructura } from "./estructura";

export const TOPE_DEL_HTML = 2 * 1024 * 1024;

const PROHIBIDOS = new Set(["iframe", "frame", "frameset", "object", "embed", "applet", "portal", "base"]);
const LETRAS = /^https:\/\/fonts\.(googleapis|gstatic)\.com(\/|$)/i;
/** Lo que se puede cargar: la imagen dentro del HTML, un blob o un ancla del documento. */
const LOCAL = /^\s*(data:|blob:|#)/i;

export interface RevisionDelHtml {
  ok: boolean;
  /** Cada problema, en palabras de quien lo arregla (en Claude), con el recurso tal cual. Vacío si ok. */
  problemas: string[];
  bytes: number;
}

const corto = (s: string) => (s.length > 90 ? `${s.slice(0, 87)}…` : s);

/** Las URL de `url(…)` y `@import` de un CSS que no son locales ni de las letras. */
function externasDelCss(css: string): string[] {
  const out: string[] = [];
  for (const m of css.matchAll(/url\(\s*(['"]?)([^'")]+)\1\s*\)/gi)) {
    const u = m[2].trim();
    if (!LOCAL.test(u) && !LETRAS.test(u)) out.push(u);
  }
  for (const m of css.matchAll(/@import\s+(?:url\()?\s*['"]?([^'")\s;]+)/gi)) {
    const u = m[1].trim();
    if (!LETRAS.test(u) && !out.includes(u)) out.push(u);
  }
  return out;
}

/**
 * Las direcciones de un `srcset`, como las lee el navegador: cada candidata es una dirección (todo hasta un espacio) y sus
 * descriptores hasta la coma. Partir por la coma rompería una imagen `data:` (lleva una coma adentro).
 */
export function urlsDelSrcset(srcset: string): string[] {
  const out: string[] = [];
  let i = 0;
  while (i < srcset.length) {
    while (i < srcset.length && /[\s,]/.test(srcset[i])) i++;
    if (i >= srcset.length) break;
    let j = i;
    while (j < srcset.length && !/\s/.test(srcset[j])) j++;
    let url = srcset.slice(i, j);
    i = j;
    if (url.endsWith(",")) url = url.replace(/,+$/, "");
    else {
      // Los descriptores («2x», «480w») hasta la coma que separa la siguiente candidata.
      while (i < srcset.length && srcset[i] !== ",") i++;
    }
    if (url) out.push(url);
  }
  return out;
}

/**
 * Lo que el lector de Nexus (htmlparser2) y el navegador leen DISTINTO, y que por eso no se acepta: un comentario que el
 * navegador cierra donde el lector no (`--!>`, `<!-->`, `<!--->`) y las secciones CDATA. Escondido ahí, un
 * `<meta http-equiv="refresh">` pasaba la revisión y el navegador lo cumplía (revisión del 5 dic).
 */
const LECTURA_DISTINTA: Array<[RegExp, string]> = [
  [/--!>/, "Trae un comentario cerrado con «--!>»: ciérralo con «-->»."],
  [/<!--->|<!-->/, "Trae un comentario vacío («<!-->» o «<!--->»): quítalo."],
  [/<!\[CDATA\[/i, "Trae una sección <![CDATA[: escribe ese texto como texto normal."],
];

/** Las referencias numéricas resueltas (`&#114;` → «r»), como las lee el navegador en un atributo. */
const conLasReferencias = (s: string) =>
  s.replace(/&#(x[0-9a-f]+|\d+);?/gi, (_m, n: string) => {
    const c = n[0].toLowerCase() === "x" ? parseInt(n.slice(1), 16) : parseInt(n, 10);
    return c > 0 && c < 0x110000 ? String.fromCodePoint(c) : "";
  });

/**
 * Lo que hace saltar el marco a otra dirección sin un clic: un `<meta http-equiv="refresh">`. Además de buscarlo como
 * etiqueta, se busca en TODO el texto con las referencias resueltas: así no se escapa donde el navegador lo lee y el lector
 * no (dentro de un `<style>` de un SVG, por ejemplo).
 */
export function navegaSolo(html: string): boolean {
  return /http-equiv\s*=\s*["']?\s*refresh/i.test(conLasReferencias(html));
}

export function revisarHtml(html: string): RevisionDelHtml {
  const bytes = Buffer.byteLength(html, "utf8");
  const problemas: string[] = [];
  if (bytes > TOPE_DEL_HTML) {
    problemas.push(`Pesa ${(bytes / 1024 / 1024).toFixed(1)} MB y el tope es 2 MB: achica las imágenes incrustadas o pártelo.`);
    return { ok: false, problemas, bytes };
  }
  if (!/<[a-z!][^>]*>/i.test(html)) {
    problemas.push("No es HTML: no trae ninguna etiqueta.");
    return { ok: false, problemas, bytes };
  }
  const anotar = (p: string) => {
    if (!problemas.includes(p) && problemas.length < 20) problemas.push(p);
  };
  for (const [re, p] of LECTURA_DISTINTA) if (re.test(html)) anotar(p);
  if (navegaSolo(html)) anotar("Trae un <meta http-equiv=\"refresh\">: quítalo.");
  let enStyle = false;
  let css = "";

  const parser = new Parser(
    {
      onopentag(name, a) {
        const tag = name.toLowerCase();
        if (PROHIBIDOS.has(tag)) anotar(`Trae un <${tag}>: Nexus no los acepta; quítalo.`);
        if (tag === "meta" && (a["http-equiv"] ?? "").toLowerCase() === "refresh") anotar("Trae un <meta http-equiv=\"refresh\">: quítalo.");
        if (tag === "script" && a.src) anotar(`Trae un script externo (${corto(a.src)}): escribe su código dentro del HTML o quítalo.`);
        if (tag === "link") {
          const href = (a.href ?? "").trim();
          if (href && !LETRAS.test(href) && !LOCAL.test(href)) anotar(`Trae un <link> a ${corto(href)}: solo se aceptan las letras de Google; incrusta lo demás.`);
        }
        if (tag === "style") enStyle = true;
        for (const attr of ["src", "poster", "background"]) {
          const v = a[attr];
          if (v && !LOCAL.test(v) && !(tag === "script" && attr === "src")) {
            anotar(`Trae una imagen o un recurso externo (${corto(v)}): sube la imagen como parte del HTML (data:).`);
          }
        }
        if (a.srcset && urlsDelSrcset(a.srcset).some((u) => !LOCAL.test(u))) anotar(`Trae un srcset externo: sube la imagen como parte del HTML (data:).`);
        if (tag === "image" || tag === "use" || tag === "feimage") {
          const h = a.href ?? a["xlink:href"];
          if (h && !LOCAL.test(h)) anotar(`Trae una imagen externa en un SVG (${corto(h)}): incrústala (data:).`);
        }
        if (a.style) for (const u of externasDelCss(a.style)) anotar(`El estilo pide un recurso externo (${corto(u)}): incrústalo (data:).`);
      },
      ontext(t) {
        if (enStyle) css += t;
      },
      onclosetag(name) {
        if (name.toLowerCase() === "style") {
          for (const u of externasDelCss(css)) anotar(`El CSS pide un recurso externo (${corto(u)}): incrústalo (data:) o usa las letras de Google.`);
          enStyle = false;
          css = "";
        }
      },
    },
    { decodeEntities: true, lowerCaseTags: true, lowerCaseAttributeNames: true, recognizeSelfClosing: true },
  );
  parser.write(html);
  parser.end();
  return { ok: problemas.length === 0, problemas, bytes };
}

/** Lo que tiene que cumplir el HTML de una PLANTILLA (además de lo mínimo seguro): al menos una sección marcada. */
export function problemasDeLaPlantilla(html: string): string[] {
  const r = revisarHtml(html);
  if (!r.ok) return r.problemas;
  if (!leerEstructura(html).secciones.some((s) => s.clave)) {
    return ["No trae ninguna sección marcada con data-seccion: sin marcas no hay con qué comparar lo que suban."];
  }
  return [];
}
