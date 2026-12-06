/**
 * lib/plantillas/estructura.ts — LA ESTRUCTURA de un HTML: sus secciones y sus datos obligatorios (el piloto de plantillas
 * HTML del conector, 5 dic: Nexus es dueño de las plantillas; DECISIONS «Plantillas HTML del conector»). PURO.
 *
 * Una SECCIÓN es un título h1 o h2 (los h3 son el detalle de cada cliente y no se comparan). Si el título está dentro de un
 * elemento con `data-seccion="clave"`, la sección lleva esa clave; la plantilla la marca así, y también su nombre de
 * siempre (`data-nombre`) y las palabras que la reconocen en un documento que perdió la marca (`data-palabras`, separadas
 * por coma). Un h1 es una VISTA (la portada de cada pestaña).
 *
 * Un DATO OBLIGATORIO lo marca la plantilla con `data-obligatorio="clave"` (+ `data-nombre` y, opcional, `data-patron`: una
 * expresión que lo encuentra en el texto de un documento sin la marca). En un documento, el dato está si el elemento marcado
 * tiene texto que no es un hueco por llenar («[[…]]»), o si el patrón aparece en su texto.
 *
 * El texto se toma tal cual (los títulos se muestran como están en la vista del aprendizaje): sin scripts ni estilos.
 */
import { Parser } from "htmlparser2";

export interface SeccionDelHtml {
  /** La clave de `data-seccion` del elemento que la contiene, o null si no tiene marca. */
  clave: string | null;
  /** El título, tal cual (espacios juntados). */
  titulo: string;
  nivel: 1 | 2;
  /** Solo en una plantilla: su nombre de siempre y las palabras que la reconocen. */
  nombre?: string;
  palabras?: string[];
}

export interface ObligatorioDeLaPlantilla {
  clave: string;
  nombre: string;
  /** Expresión (sin barras, sin distinguir mayúsculas ni tildes) que encuentra el dato en el texto. */
  patron: string | null;
}

export interface EstructuraDelHtml {
  /** El `<title>` del documento. */
  titulo: string | null;
  secciones: SeccionDelHtml[];
  /** Los obligatorios que el HTML MARCA (en una plantilla, su definición; en un documento, si quedaron llenos). */
  obligatorios: Array<ObligatorioDeLaPlantilla & { lleno: boolean }>;
  /** Todo el texto visible, sin tildes y en minúsculas (para los patrones). */
  texto: string;
}

export const sinTildes = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

const juntar = (s: string) => s.replace(/\s+/g, " ").trim();
/** Un hueco por llenar de la plantilla: «[[la fecha]]». */
export const esHueco = (s: string) => /\[\[[^\]]*\]\]/.test(s);

/** La estructura de un HTML. Nunca tira: un HTML roto da lo que se pudo leer. */
export function leerEstructura(html: string): EstructuraDelHtml {
  const secciones: SeccionDelHtml[] = [];
  const obligatorios: EstructuraDelHtml["obligatorios"] = [];
  let titulo: string | null = null;
  const partesDelTexto: string[] = [];

  /** Los elementos abiertos, con su marca de sección u obligatorio. */
  const pila: Array<{ tag: string; seccion?: { clave: string; nombre?: string; palabras?: string[] }; obligatorio?: number }> = [];
  let ignorando = 0; // dentro de <script>/<style>/<template>
  let enTitle = false;
  let titleBuf = "";
  let heading: { nivel: 1 | 2; buf: string } | null = null;
  /** Para cada obligatorio abierto, su texto. */
  const textoDeObligatorio = new Map<number, string>();

  const parser = new Parser(
    {
      onopentag(name, attrs) {
        const tag = name.toLowerCase();
        const e: (typeof pila)[number] = { tag };
        if (tag === "script" || tag === "style" || tag === "template" || tag === "noscript") ignorando++;
        if (tag === "title") enTitle = true;
        const clave = attrs["data-seccion"]?.trim();
        if (clave) {
          const palabras = (attrs["data-palabras"] ?? "")
            .split(",")
            .map((p) => sinTildes(p).trim())
            .filter(Boolean);
          e.seccion = { clave, nombre: attrs["data-nombre"]?.trim() || undefined, palabras: palabras.length ? palabras : undefined };
        }
        const obl = attrs["data-obligatorio"]?.trim();
        if (obl) {
          obligatorios.push({ clave: obl, nombre: attrs["data-nombre"]?.trim() || obl, patron: attrs["data-patron"]?.trim() || null, lleno: false });
          e.obligatorio = obligatorios.length - 1;
          textoDeObligatorio.set(e.obligatorio, "");
        }
        if ((tag === "h1" || tag === "h2") && !ignorando) heading = { nivel: tag === "h1" ? 1 : 2, buf: "" };
        pila.push(e);
      },
      ontext(t) {
        if (enTitle) titleBuf += t;
        if (ignorando) return;
        partesDelTexto.push(t);
        if (heading) heading.buf += t;
        for (const e of pila) if (e.obligatorio !== undefined) textoDeObligatorio.set(e.obligatorio, (textoDeObligatorio.get(e.obligatorio) ?? "") + t);
      },
      onclosetag(name) {
        const tag = name.toLowerCase();
        // Cierra hasta el elemento con ese nombre (HTML tolerante: un cierre que falta no rompe la pila).
        const i = pila.map((e) => e.tag).lastIndexOf(tag);
        if (i < 0) return;
        const cerrados = pila.splice(i);
        for (const e of cerrados.reverse()) {
          if (e.tag === "script" || e.tag === "style" || e.tag === "template" || e.tag === "noscript") ignorando = Math.max(0, ignorando - 1);
          if (e.tag === "title") {
            enTitle = false;
            titulo = juntar(titleBuf) || null;
          }
          if ((e.tag === "h1" || e.tag === "h2") && heading) {
            const t = juntar(heading.buf);
            if (t) {
              const marca = [...pila].reverse().find((x) => x.seccion)?.seccion;
              secciones.push({ clave: marca?.clave ?? null, titulo: t, nivel: heading.nivel, nombre: marca?.nombre, palabras: marca?.palabras });
            }
            heading = null;
          }
          if (e.obligatorio !== undefined) {
            const t = juntar(textoDeObligatorio.get(e.obligatorio) ?? "");
            obligatorios[e.obligatorio].lleno = !!t && !esHueco(t);
          }
          partesDelTexto.push(" ");
        }
      },
    },
    { decodeEntities: true, lowerCaseTags: true, lowerCaseAttributeNames: true, recognizeSelfClosing: true },
  );
  try {
    parser.write(html);
    parser.end();
  } catch {
    /* lo leído hasta acá */
  }
  // Una sección marcada aparece una vez: la primera vez que su clave trae un título (una sección con h1 y h2 adentro es una).
  const vistas = new Set<string>();
  const unicas = secciones.filter((s) => {
    if (!s.clave) return true;
    if (vistas.has(s.clave)) return false;
    vistas.add(s.clave);
    return true;
  });
  return { titulo, secciones: unicas, obligatorios, texto: sinTildes(juntar(partesDelTexto.join(" "))) };
}

/** ¿El dato obligatorio está en el documento? Por su marca llena, o por su patrón en el texto. */
export function estaElObligatorio(o: ObligatorioDeLaPlantilla, doc: EstructuraDelHtml): boolean {
  if (doc.obligatorios.some((x) => x.clave === o.clave && x.lleno)) return true;
  if (!o.patron) return false;
  try {
    return new RegExp(sinTildes(o.patron), "i").test(doc.texto);
  } catch {
    return false;
  }
}
