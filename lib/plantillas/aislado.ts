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
 *   · los scripts corren SOLO si son de la plantilla: la CSP los permite por su huella (`script-src 'sha256-…'`), no con
 *     `'unsafe-inline'`. Un script que el Claude de la persona agregó o cambió no corre, ni un `onclick=` ni un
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
 * clic navegaría el marco a Nexus (que no se deja enmarcar) y el documento desaparecería. El script de Nexus los atiende:
 * si el documento no lo hizo ya, cambia el ancla dentro del mismo documento (y los scripts de la plantilla oyen
 * `hashchange` como siempre).
 */
import { createHash } from "node:crypto";
import { Parser } from "htmlparser2";

const LETRAS_CSS = "https://fonts.googleapis.com";
const LETRAS_ARCHIVOS = "https://fonts.gstatic.com";

/** Lo que Nexus le suma a todo documento: atender los enlaces a un ancla sin salir del documento. */
export const SCRIPT_DE_NEXUS =
  `(function(){document.addEventListener("click",function(e){if(e.defaultPrevented)return;` +
  `var t=e.target,l=t&&t.closest?t.closest("a[href^='#']"):null;if(!l)return;e.preventDefault();` +
  `var id=l.getAttribute("href").slice(1);if(id){location.hash=id}else{scrollTo(0,0)}})})();`;

/** El texto de un script como lo ve el navegador al calcular su huella: los saltos de línea, normalizados. */
const normalizado = (s: string) => s.replace(/\r\n?/g, "\n");

/** La huella de un script, como la pide la CSP. */
export function huellaDelScript(texto: string): string {
  return `'sha256-${createHash("sha256").update(normalizado(texto), "utf8").digest("base64")}'`;
}

/** El texto de cada `<script>` escrito adentro (sin `src`; los externos se rechazan al subir), tal cual. */
export function scriptsDelHtml(html: string): string[] {
  const out: string[] = [];
  let actual: string | null = null;
  const p = new Parser(
    {
      onopentag(name, a) {
        if (name === "script" && !a.src) actual = "";
      },
      ontext(t) {
        if (actual !== null) actual += t;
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
  /** Cuántos scripts del documento no corren (no son de la plantilla). */
  scriptsQueNoCorren: number;
}

/**
 * El HTML listo para el `srcdoc`: la CSP primero, después el script de Nexus. Corren los scripts del documento que están
 * en `scriptsPermitidos` (los de la plantilla); con `todosSusScripts` (la página de la misma plantilla), todos los suyos.
 */
export function htmlParaElMarco(html: string, o: { scriptsPermitidos?: readonly string[]; todosSusScripts?: boolean } = {}): MarcoListo {
  const propios = scriptsDelHtml(html);
  const permitidas = new Set((o.todosSusScripts ? propios : (o.scriptsPermitidos ?? [])).map(huellaDelScript));
  const scriptsQueNoCorren = propios.filter((s) => !permitidas.has(huellaDelScript(s))).length;
  const csp = cspDelHtmlSubido([huellaDelScript(SCRIPT_DE_NEXUS), ...permitidas]);
  const i = inicioDelDocumento(html);
  const etiquetas = `<meta http-equiv="Content-Security-Policy" content="${csp}"><script>${SCRIPT_DE_NEXUS}</script>`;
  return { srcDoc: html.slice(0, i) + etiquetas + html.slice(i), scriptsQueNoCorren };
}
