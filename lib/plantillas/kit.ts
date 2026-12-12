/**
 * lib/plantillas/kit.ts — EL KIT DE INTERACCIONES de los documentos subidos (piloto de plantillas HTML, 5 dic; DECISIONS
 * «Plantillas HTML del conector»). PURO.
 *
 * Por qué: en el marco aislado corren solo los scripts aprobados por su huella (./aislado.ts), porque un script que el
 * Claude de la persona escribiera podría llevarse el documento (un pedido escondido en una reunión basta). Pero cada
 * artefacto de Claude trae su propio script de pestañas, y así no corría nada. El kit es UN script de Nexus, aprobado por
 * huella, que va con TODO documento subido y hace funcionar por ATRIBUTOS lo común de un artefacto:
 *   · pestañas: `data-tab="x"` (un botón o un enlace) muestra el `data-panel="x"` y oculta los otros paneles de su grupo
 *     (el `data-tabs` más cercano, o todo el documento). Arranca en el panel del ancla de la dirección, o en el que trae
 *     `data-activo`, o en el primero. La pestaña activa lleva `aria-selected="true"` (para darle estilo);
 *   · mostrar y ocultar: `data-alternar="id"` prende y apaga `hidden` del elemento con ese id (y su `aria-expanded`);
 *   · plegables: `<details>`/`<summary>`, que no necesitan script;
 *   · copiar: `data-copiar-de="id"` copia al portapapeles el texto VISIBLE de ese elemento (el botón lleva
 *     `data-copiado` un momento). No hay «copiar este texto» suelto: el botón copiaría algo distinto de lo que se lee;
 *   · los enlaces a un ancla (`#…`) cambian el ancla dentro del documento (en un `srcdoc` navegarían el marco a Nexus).
 *   · ⛔ todo enlace que SALE del documento se cancela (en la fase de captura, antes que nadie): un enlace invisible
 *     sobre toda la página se llevaría en su dirección el texto del documento con el primer clic (revisión del 5 dic).
 * Nada usa la red. El texto del script cambia solo a propósito: su huella es la que permite la CSP.
 *
 * Fuera de Nexus (la vista previa de Claude) no hay quien lo inyecte: por eso `leer_plantilla` entrega la plantilla con el
 * kit escrito adentro (./aislado.ts › `conElKit`), y el documento subido lo trae. En Nexus corre UNA vez: el que inyecta
 * Nexus va primero y marca la ventana; la copia del documento ve la marca y no hace nada (corriendo dos veces, un
 * `data-alternar` se prendería y apagaría en el mismo clic). La marca tiene que ser `true`: un elemento con `id="kitDeNexus"`
 * también aparece en la ventana (y en Nexus el inyectado corre antes de que exista ninguno). 9 dic: en la vista previa de
 * Claude las pestañas no andaban.
 */

export const KIT_DE_INTERACCIONES = `(function(){
if(window.kitDeNexus===true)return;window.kitDeNexus=true;
var d=document;
function limpio(n){return String(n||"").split('"').join("").split(String.fromCharCode(92)).join("");}
function ancla(){try{return decodeURIComponent((location.hash||"").slice(1));}catch(e){return "";}}
function grupo(el){var g=el.parentElement&&el.parentElement.closest("[data-tabs]");return g||d;}
function paneles(g){return [].filter.call(g.querySelectorAll("[data-panel]"),function(p){return grupo(p)===g;});}
function enGrupo(g,n){return paneles(g).filter(function(p){return p.getAttribute("data-panel")===n;})[0]||null;}
function destino(t){var n=t.getAttribute("data-tab");return enGrupo(grupo(t),n)||d.querySelector('[data-panel="'+limpio(n)+'"]');}
function mostrar(nombre,g,subir){
var ps=paneles(g);
if(!enGrupo(g,nombre))return false;
ps.forEach(function(p){p.hidden=p.getAttribute("data-panel")!==nombre;});
[].forEach.call(d.querySelectorAll("[data-tab]"),function(t){var p=destino(t);if(p&&grupo(p)===g)t.setAttribute("aria-selected",p.getAttribute("data-panel")===nombre?"true":"false");});
if(subir){var p=enGrupo(g,nombre);if(p&&p.getBoundingClientRect().top<0)p.scrollIntoView();}
return true;
}
function porAncla(subir){var n=ancla();if(!n)return false;var p=d.querySelector('[data-panel="'+limpio(n)+'"]');return p?mostrar(n,grupo(p),subir):false;}
function arrancar(){
var grupos=[];
[].forEach.call(d.querySelectorAll("[data-panel]"),function(p){var g=grupo(p);if(grupos.indexOf(g)<0)grupos.push(g);});
var a0=ancla();
grupos.forEach(function(g){var ps=paneles(g),el=enGrupo(g,a0)||ps.filter(function(p){return p.hasAttribute("data-activo");})[0]||ps[0];if(el)mostrar(el.getAttribute("data-panel"),g,false);});
}
function copiar(texto,boton){
function listo(){boton.setAttribute("data-copiado","");setTimeout(function(){boton.removeAttribute("data-copiado");},1500);}
function aMano(){var t=d.createElement("textarea");t.value=texto;t.style.position="fixed";t.style.opacity="0";d.body.appendChild(t);t.select();try{if(d.execCommand("copy"))listo();}catch(e){}t.remove();}
try{navigator.clipboard.writeText(texto).then(listo,aMano);}catch(e){aMano();}
}
d.addEventListener("click",function(e){
var l=e.target&&e.target.closest?e.target.closest("a,area"):null;
if(!l)return;
var h=l.getAttribute("href")||l.getAttribute("xlink:href")||"";
if(h.charAt(0)!=="#")e.preventDefault();
},true);
d.addEventListener("click",function(e){
if(!e.target||!e.target.closest)return;
var l0=e.target.closest("a,area"),h0=l0?(l0.getAttribute("href")||l0.getAttribute("xlink:href")||""):"";
if(e.defaultPrevented&&!(l0&&h0.charAt(0)!=="#"))return;
var t=e.target.closest("[data-tab]");
if(t){var p=destino(t);if(p){e.preventDefault();mostrar(p.getAttribute("data-panel"),grupo(p),true);}return;}
var a=e.target.closest("[data-alternar]");
if(a){var x=d.getElementById(a.getAttribute("data-alternar"));if(x){e.preventDefault();x.hidden=!x.hidden;a.setAttribute("aria-expanded",x.hidden?"false":"true");}return;}
var c=e.target.closest("[data-copiar-de]");
if(c){e.preventDefault();var el=d.getElementById(c.getAttribute("data-copiar-de"));if(el&&el.getClientRects().length)copiar(el.innerText,c);return;}
if(!l0||h0.charAt(0)!=="#")return;
e.preventDefault();
var id=h0.slice(1);
if(id){location.hash=id}else{scrollTo(0,0)}
});
addEventListener("hashchange",function(){porAncla(true);});
if(d.readyState==="loading")d.addEventListener("DOMContentLoaded",arrancar);else arrancar();
})();`;

/** Lo que `leer_plantilla` le explica a Claude, en dos líneas y un ejemplo. */
export const COMO_USAR_EL_KIT = {
  regla:
    "No escribas scripts propios: en Nexus no corren (ni un onclick=). La interacción la da el kit de Nexus por atributos: pestañas con data-tab y data-panel (agrupadas por data-tabs si hay varias), mostrar y ocultar con data-alternar=\"id\", copiar con data-copiar-de=\"id\" (copia el texto visible de ese elemento); los plegables, con <details>. Los enlaces a otra página no abren.",
  // La plantilla llega con el kit escrito adentro (./aislado.ts › conElKit): sin él, las pestañas no andan en la vista previa.
  script:
    "El HTML trae al final el script del kit de Nexus (<script data-kit-de-nexus>): déjalo tal cual, sin cambiarle nada, y súbelo con él. Con él las pestañas funcionan en tu vista previa igual que en Nexus, y Nexus lo reconoce: no cuenta como un script tuyo.",
  // Lo interno (12 dic, lib/artefactos/lo-interno.ts): no es interacción, pero viaja con ella para que Claude lo lea junto.
  interno:
    "Lo marcado con data-interno es solo para el equipo: Nexus lo saca antes de mostrárselo al cliente (enlace y PDF), y el equipo lo ve con el rótulo «Solo para el equipo». Conserva esas marcas; lo que sumes del equipo va dentro de un elemento con data-interno=\"qué es\", cerrado con su etiqueta. Con un hueco [[ ]] fuera de lo interno, el documento no se le puede mostrar al cliente.",
  ejemplo:
    '<nav><a href="#negocio" data-tab="negocio">Para el negocio</a> <a href="#integra" data-tab="integra">Para quien integra</a></nav>\n<section data-panel="negocio">…</section>\n<section data-panel="integra" hidden>…</section>',
} as const;

/**
 * Cómo pasar al kit lo que hacía cada script propio que no va a correr, en palabras para el Claude que lo subió. Mira el
 * texto del script (sin ejecutarlo): pestañas, mostrar y ocultar, copiar; lo demás, que lo quite.
 */
export function comoPasarAlKit(scripts: readonly string[]): string[] {
  const out = new Set<string>();
  for (const s of scripts) {
    const t = s.toLowerCase();
    let algo = false;
    // «tab» sí (openTab, tablinks, tabcontent, activeTab), «table» no: el script de etiquetas de tablas del CEMACO caía acá.
    if (/hash|tab(?!le)|pesta|\bvistas?\b|\bviews?\b|panel|\.hidden\s*=|data-v\b/.test(t)) {
      out.add("Para las pestañas o vistas, usa data-tab=\"x\" en cada botón o enlace y data-panel=\"x\" en lo que muestra (los demás con hidden), en lugar de tu script.");
      algo = true;
    }
    if (/classlist\.toggle|toggle\(|display\s*=\s*["']none|\.hidden\s*=\s*!/.test(t)) {
      out.add("Para mostrar y ocultar, usa data-alternar=\"id\" en el botón (y hidden en lo que se oculta), o un <details>.");
      algo = true;
    }
    if (/clipboard|execcommand\(["']copy/.test(t)) {
      out.add("Para copiar, usa data-copiar-de=\"id\" en el botón (copia el texto visible de ese elemento).");
      algo = true;
    }
    if (!algo) out.add("Lo que hace tu script no lo cubre el kit: quítalo, o resuélvelo con HTML y CSS (<details>, :target).");
  }
  // El del kit de Nexus se queda: sin él, la vista previa de Claude vuelve a quedar sin pestañas (9 dic).
  if (out.size) out.add("Quita los <script> propios (deja tal cual el del kit de Nexus, <script data-kit-de-nexus>) y vuelve a subirlo con documento (el mismo id): queda como una versión nueva.");
  return [...out];
}
