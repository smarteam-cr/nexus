/**
 * lib/plantillas/aislado.ts — CÓMO SE MUESTRA un HTML subido por el conector (el piloto de plantillas HTML, 5 dic;
 * DECISIONS «Plantillas HTML del conector»). Lo arma el SERVIDOR (usa la huella sha256 de node), lo mismo para el editor
 * interno, la página de la plantilla y el enlace del cliente; la pantalla solo recibe el `srcdoc` listo.
 *
 * El HTML nunca se pinta dentro de una página de Nexus: va en un `<iframe srcdoc>` (Nexus manda `X-Frame-Options: DENY`,
 * así que un iframe con dirección propia no carga). Tres barreras:
 *   · el iframe lleva `sandbox="allow-scripts"` SIN `allow-same-origin` (components/plantillas/MarcoAislado.tsx): el
 *     documento corre con un origen opaco, así que no ve las cookies, la sesión ni el DOM de Nexus, no abre ventanas, no
 *     envía formularios ni navega la página de arriba;
 *   · una CSP propia, la PRIMERA etiqueta del documento (antes de cualquier cosa que no sea un comentario o el doctype: un
 *     «<head» escrito en un comentario o en un script no la corre de lugar), sin red (`connect-src 'none'`), imágenes solo
 *     `data:`/`blob:` y las letras de Google como única excepción externa (style-src y font-src);
 *   · corren SOLO los scripts aprobados por su huella (`script-src 'sha256-…'`), nunca `'unsafe-inline'`: el KIT DE
 *     INTERACCIONES de Nexus (./kit.ts: pestañas, mostrar y ocultar, copiar, por atributos), que va con todo documento, y
 *     los de la plantilla. Un script que el Claude de la persona agregó o cambió no corre, ni un `onclick=` ni un
 *     `javascript:`. Por qué: lo único que ningún navegador deja cerrar es que el documento navegue SU marco a otra
 *     dirección, y un script que lo hiciera podría llevarse en esa dirección el texto de un documento lleno con datos de la
 *     cuenta (un pedido escondido en una reunión basta para que Claude lo escriba). Los scripts de una plantilla los sube
 *     quien tiene `plantillas.edit` y su página los muestra para revisarlos.
 * Una CSP que el documento traiga solo puede sumar restricciones: las políticas se cruzan, no se pisan.
 *
 * El marco tiene un alto fijo y se recorre adentro (como una página): medirlo desde afuera no se puede (origen opaco), y
 * hacerlo crecer con lo que avisa el documento entra en bucle con una portada de `100vh`.
 *
 * Los enlaces a un ancla («#decisiones»): en un `srcdoc` se resuelven contra la dirección de la página de Nexus, así que el
 * clic navegaría el marco a Nexus (que no se deja enmarcar) y el documento desaparecería. El kit los atiende: si el
 * documento no lo hizo ya, cambia el ancla dentro del mismo documento (y los scripts de la plantilla oyen `hashchange`).
 */
import { createHash } from "node:crypto";
import { Parser } from "htmlparser2";
import { KIT_DE_INTERACCIONES } from "./kit";

const LETRAS_CSS = "https://fonts.googleapis.com";
const LETRAS_ARCHIVOS = "https://fonts.gstatic.com";

/** El texto de un script como lo ve el navegador al calcular su huella: los saltos de línea, normalizados. */
const normalizado = (s: string) => s.replace(/\r\n?/g, "\n");

/** La huella de un script, como la pide la CSP. */
export function huellaDelScript(texto: string): string {
  return `'sha256-${createHash("sha256").update(normalizado(texto), "utf8").digest("base64")}'`;
}

/** La marca con que `conElKit` escribe el kit en un documento (no da permiso de nada: el kit corre por su huella). */
const MARCA_DEL_KIT = "data-kit-de-nexus";

interface ScriptDelHtml {
  texto: string;
  /** Lleva la marca del kit (`<script data-kit-de-nexus>`), sea o no el kit tal cual. */
  marcadoComoKit: boolean;
}

/** Cada `<script>` escrito adentro (sin `src`; los externos se rechazan al subir), tal cual, con su marca. */
function leerScripts(html: string): ScriptDelHtml[] {
  const out: ScriptDelHtml[] = [];
  let actual: ScriptDelHtml | null = null;
  const p = new Parser(
    {
      onopentag(name, a) {
        if (name === "script" && !a.src) actual = { texto: "", marcadoComoKit: MARCA_DEL_KIT in a };
      },
      ontext(t) {
        if (actual !== null) actual.texto += t;
      },
      onclosetag(name) {
        if (name === "script" && actual !== null) {
          out.push(actual);
          actual = null;
        }
      },
    },
    { lowerCaseTags: true, lowerCaseAttributeNames: true },
  );
  p.write(html);
  p.end();
  return out;
}

/** El texto de cada `<script>` escrito adentro (sin `src`; los externos se rechazan al subir), tal cual. */
export function scriptsDelHtml(html: string): string[] {
  return leerScripts(html).map((s) => s.texto);
}

/**
 * El HTML con el kit de interacciones escrito adentro (antes del último `</body>`, o al final), como lo entrega
 * `leer_plantilla`: así el documento funciona igual fuera de Nexus (la vista previa de Claude no tiene quien lo inyecte).
 * Si ya lo trae, igual. En Nexus el kit copiado se reconoce por su huella: no cuenta como script propio y corre una vez
 * (./kit.ts).
 */
export function conElKit(html: string): string {
  const kit = huellaDelScript(KIT_DE_INTERACCIONES);
  if (scriptsDelHtml(html).some((s) => huellaDelScript(s) === kit)) return html;
  const etiqueta = `<script ${MARCA_DEL_KIT}>${KIT_DE_INTERACCIONES}</script>`;
  const i = cierreDelBody(html);
  return i >= 0 ? html.slice(0, i) + etiqueta + html.slice(i) : html + etiqueta;
}

/**
 * Dónde empieza el último `</body>` de verdad, -1 si no tiene. Con el lector y no buscando el texto: un «</body» dentro de un
 * script o un comentario no es el cierre, y pasar a minúsculas corre las posiciones (la «İ» se vuelve dos letras).
 */
function cierreDelBody(html: string): number {
  let i = -1;
  const p: Parser = new Parser(
    {
      onclosetag(name, implicito) {
        if (name === "body" && !implicito) i = p.startIndex;
      },
    },
    { lowerCaseTags: true },
  );
  p.write(html);
  p.end();
  return i;
}

/** La CSP del HTML subido, con las huellas de los scripts que pueden correr. Sin `sandbox` ni `frame-ancestors` (en un `<meta>` no valen). */
export function cspDelHtmlSubido(huellas: readonly string[]): string {
  return [
    "default-src 'none'",
    `script-src ${[...new Set(huellas)].join(" ")}`,
    `style-src 'unsafe-inline' ${LETRAS_CSS}`,
    `font-src ${LETRAS_ARCHIVOS} data:`,
    "img-src data: blob:",
    "connect-src 'none'",
    "media-src 'none'",
    "frame-src 'none'",
    "worker-src 'none'",
    "object-src 'none'",
    "manifest-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
  ].join("; ");
}

/**
 * Dónde va lo primero del documento: después de la marca de orden de bytes, los espacios y el doctype que estén AL
 * PRINCIPIO, y antes de todo lo demás. Nunca antes del doctype (el navegador caería en modo de compatibilidad). Una etiqueta
 * ahí, antes de `<html>`, el navegador la pone en el `<head>` que crea; el `<head>` del documento se junta.
 * ⛔ Los comentarios NO se saltan: el navegador cierra uno en lugares que una expresión no imita (`<!-->`, `--!>`), y un
 * script escondido así correría antes de la CSP. Un documento con un comentario antes del doctype pierde el doctype.
 */
export function inicioDelDocumento(html: string): number {
  const m = /^\uFEFF?\s*(?:<!doctype\b[^>]*>)?/i.exec(html);
  return m ? m[0].length : 0;
}

export interface MarcoListo {
  srcDoc: string;
  /** Cuántos scripts del documento no corren (no son de la plantilla ni el kit). */
  scriptsQueNoCorren: number;
  /** Su texto, para decirle a Claude cómo pasarlos al kit (./kit.ts › comoPasarAlKit). */
  textosQueNoCorren: string[];
  /**
   * Trae un script marcado como el kit que NO es el kit tal cual (Claude le cambió algo, o es de antes de un cambio del kit).
   * En Nexus no corre, como todo script que no es el kit ni de la plantilla; no se cuenta como script propio (el kit
   * inyectado anda igual) y a Claude se le dice que la próxima vez lo deje exacto, sin pedirle otra subida ni que lo quite
   * (sin él, su vista previa queda sin pestañas).
   */
  kitCambiado: boolean;
}

/**
 * El HTML listo para el `srcdoc`: la CSP primero, después el script de Nexus. Corren los scripts del documento que están
 * en `scriptsPermitidos` (los de la plantilla); con `todosSusScripts` (la página de la misma plantilla), todos los suyos.
 */
export function htmlParaElMarco(html: string, o: { scriptsPermitidos?: readonly string[]; todosSusScripts?: boolean } = {}): MarcoListo {
  const scripts = leerScripts(html);
  const propios = scripts.map((s) => s.texto);
  const permitidas = new Set((o.todosSusScripts ? propios : (o.scriptsPermitidos ?? [])).map(huellaDelScript));
  const kit = huellaDelScript(KIT_DE_INTERACCIONES);
  const noCorren = scripts.filter((s) => !permitidas.has(huellaDelScript(s.texto)) && huellaDelScript(s.texto) !== kit);
  const textosQueNoCorren = noCorren.filter((s) => !s.marcadoComoKit).map((s) => s.texto);
  const kitCambiado = noCorren.some((s) => s.marcadoComoKit);
  const csp = cspDelHtmlSubido([huellaDelScript(KIT_DE_INTERACCIONES), ...permitidas]);
  const i = inicioDelDocumento(html);
  const etiquetas = `<meta http-equiv="Content-Security-Policy" content="${csp}"><script>${KIT_DE_INTERACCIONES}</script>`;
  return { srcDoc: html.slice(0, i) + etiquetas + html.slice(i), scriptsQueNoCorren: textosQueNoCorren.length, textosQueNoCorren, kitCambiado };
}
