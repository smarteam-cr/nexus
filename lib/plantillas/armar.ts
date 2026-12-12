/**
 * lib/plantillas/armar.ts — ARMA una plantilla HTML del conector con las secciones comunes (11 dic; DECISIONS «Las
 * plantillas del conector se arman con secciones comunes»). PURO.
 *
 * Una semilla (lib/plantillas/semillas/*.ts) dice QUÉ lleva su plantilla: sus vistas, sus portadas, los bloques comunes
 * que usa con el contenido del ejemplo y sus secciones propias. Este armador pone lo que es igual en todas: el documento,
 * la hoja de estilos única, la franja del ejemplo, la leyenda de los chips, las pestañas de las vistas, el fondo alternado
 * de las secciones y las instrucciones para Claude (los pasos de siempre, cómo se llena cada bloque común, los chips, los
 * datos obligatorios sacados del HTML y las reglas del HTML). Cambiar un bloque o una regla aquí cambia todas las
 * plantillas en la próxima siembra (scripts/sembrar-plantillas-html.ts).
 */
import { AVISO_DE_EJEMPLO } from "@/lib/artefactos/lo-interno";
import { leerEstructura } from "./estructura";
import { loInternoDelHtml } from "./para-el-cliente";
import { BLOQUES, type ClaveDeBloque } from "./secciones/catalogo";
import { chipsEnPalabras, leyendaDe } from "./secciones/chips";
import { ESTILOS, LETRAS } from "./secciones/estilos";
import { attr } from "./secciones/html";
import { pintarPortada, pintarSeccion, type Portada, type Seccion } from "./secciones/seccion";

export interface Vista {
  /** El nombre del panel (`data-panel`) y del ancla: «negocio». */
  id: string;
  /** El texto de su pestaña: «Para el negocio». */
  pestana: string;
  /** La nota a la derecha de las pestañas. */
  nota?: string;
  portada: Portada;
  secciones: readonly Seccion[];
}

export interface InstruccionesDePlantilla {
  /** Qué es el documento y quién lo lee (un párrafo). */
  queEs: string;
  /** Cómo lo pide la persona: «arma la planificación de Casa Brisa». */
  pedido: string;
  /** Qué proyecto de la cuenta usar. */
  proyecto: string;
  /** Las fuentes del paso 2, en orden. */
  fuentes: readonly string[];
  /** Los datos que trae Nexus y que Claude no inventa. */
  deNexus: readonly string[];
  /** Cómo se llenan las secciones propias y las reglas de este documento. */
  comoSeLlena: readonly string[];
  /** Qué resume Claude antes de subir (el paso 4). */
  resumen: string;
}

export interface DefDePlantilla {
  slug: string;
  nombre: string;
  paraQue: string;
  /** El tipo de artefacto de Nexus (lib/artefactos/tipos.ts): decide el permiso al subir. */
  tipoArtefacto: string;
  /** El `<title>` del ejemplo. */
  titulo: string;
  /** La empresa inventada del ejemplo y la línea que la presenta. */
  ejemplo: { cliente: string; texto: string };
  /** La franja de la leyenda de los chips de origen, debajo de la portada. */
  leyendaDeChips?: boolean;
  /** Con una sola vista: la barra con los enlaces a cada sección. */
  indice?: boolean;
  vistas: readonly Vista[];
  pie: string;
  instrucciones: InstruccionesDePlantilla;
}

export interface PlantillaArmada {
  slug: string;
  nombre: string;
  paraQue: string;
  tipoArtefacto: string;
  html: string;
  instrucciones: string;
  /** Todas las secciones, de todas las vistas, en orden. */
  secciones: readonly Seccion[];
  /** Los bloques comunes que usa, sin repetir. */
  bloques: readonly ClaveDeBloque[];
}

function nav(def: DefDePlantilla, v: Vista): string {
  if (def.vistas.length > 1) {
    const enlaces = def.vistas
      .map((x) => `<a href="#${attr(x.id)}" data-tab="${attr(x.id)}" aria-selected="${x.id === v.id}">${x.pestana}</a>`)
      .join("\n");
    return `<nav class="vistas noprint" aria-label="Las vistas"><div class="ancho">\n${enlaces}${v.nota ? `\n<span class="nota">${v.nota}</span>` : ""}\n</div></nav>`;
  }
  if (!def.indice) return "";
  const enlaces = v.secciones.map((s) => `<a href="#${attr(s.clave)}">${s.nombre}</a>`).join("\n");
  return `<nav class="vistas indice noprint" aria-label="Las secciones"><div class="ancho">\n${enlaces}\n</div></nav>`;
}

function pintarVista(def: DefDePlantilla, v: Vista, i: number): string {
  const leyenda = def.leyendaDeChips ? `<div class="leyenda noprint"><div class="ancho">${leyendaDe("origen")}</div></div>` : "";
  const secciones = v.secciones.map((s, k) => pintarSeccion(s, k % 2 === 1)).join("\n\n");
  const cuerpo = [pintarPortada(v.portada), nav(def, v), leyenda, secciones].filter(Boolean).join("\n\n");
  if (def.vistas.length === 1) return cuerpo;
  return `<div data-panel="${attr(v.id)}"${i === 0 ? "" : " hidden"}>\n${cuerpo}\n</div>`;
}

/** Los avisos de una definición mal armada (claves repetidas, una sola vista con pestañas…). Vacío = bien. */
export function problemasDeLaDefinicion(def: DefDePlantilla): string[] {
  const out: string[] = [];
  const claves = def.vistas.flatMap((v) => [v.portada.clave, ...v.secciones.map((s) => s.clave)]);
  const repetidas = claves.filter((c, i) => claves.indexOf(c) !== i);
  if (repetidas.length) out.push(`Claves repetidas: ${[...new Set(repetidas)].join(", ")}`);
  const ids = def.vistas.map((v) => v.id);
  if (ids.some((id) => claves.includes(id))) out.push("El id de una vista coincide con la clave de una sección");
  if (!def.vistas.length) out.push("Sin vistas");
  return out;
}

export function armarHtml(def: DefDePlantilla): string {
  const vistas = def.vistas.map((v, i) => pintarVista(def, v, i)).join("\n\n");
  return `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${def.titulo}</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="${attr(LETRAS)}">
<!--
  PLANTILLA de Nexus: «${def.nombre}». Lo que está escrito es un EJEMPLO (${def.ejemplo.cliente}, una empresa inventada):
  se reemplaza entero con el caso del cliente. Las marcas data-seccion, data-nombre, data-palabras, data-bloque,
  data-variante, data-obligatorio y data-patron se conservan tal cual aunque cambien los títulos: con ellas Nexus compara
  el documento con esta plantilla. Las secciones con data-bloque son las mismas en todas las plantillas de Nexus.
  Lo marcado con data-interno es solo para el equipo: Nexus no se lo muestra al cliente. Esa marca también se conserva.
-->
<style>
${ESTILOS}
</style>
</head>
<body>
<div class="doc">
<div class="ejemplo noprint" data-interno="${AVISO_DE_EJEMPLO}"><b>Ejemplo del formato.</b><span>${def.ejemplo.texto}</span></div>

${vistas}

<footer class="pie-doc"><div class="ancho">${def.pie}</div></footer>
</div>
</body>
</html>
`;
}

/** Lo interno y los huecos (12 dic): el documento se presenta al cliente tal cual, menos lo marcado. */
const LO_INTERNO = [
  "- Lo marcado con `data-interno` es **solo para el equipo**: Nexus lo saca del enlace del cliente y del PDF, y el equipo lo ve con el rótulo «Solo para el equipo». Conserva esas marcas. Si sumas algo del equipo (de dónde salió un dato, quién lo validó por dentro, un pendiente técnico), ponlo dentro de un elemento con `data-interno=\"qué es\"`, cerrado con su etiqueta.",
  "- Todo lo demás lo lee el cliente tal cual: ahí no nombres a Ventas ni una reunión interna, ni digas de dónde salió una frase (la idea se queda). Una fecha comprometida va sola: si depende de algo del cliente, esa condición va en «Lo que necesitamos de ti».",
  "- Con un hueco `[[ ]]` o un «Falta el dato» fuera de lo interno, Nexus no deja mostrárselo al cliente: antes de subir, dile a la persona cuáles quedan.",
].join("\n");

const REGLAS_DEL_HTML = [
  "- Un solo archivo HTML, menos de 2 MB. Conserva el aspecto: la hoja de estilos de la plantilla tal cual (no la cambies ni sumes otra), los colores (azul marino #051849, azul #0B58D3, amarillo #FFD84A) y las letras Plus Jakarta Sans y JetBrains Mono.",
  "- Sin `<script src>`, `<iframe>`, `<object>`, `<embed>`, `<base>` ni `<meta http-equiv=\"refresh\">`.",
  "- **No escribas scripts propios**: en Nexus no corren, ni un `onclick=` en una etiqueta. La interacción la da el kit de Nexus, por atributos: las pestañas, con `data-tab=\"x\"` en cada botón o enlace y `data-panel=\"x\"` en lo que muestra (los demás con `hidden`; varias pestañas en una sección se agrupan con `data-tabs`), como ya trae la plantilla; mostrar y ocultar, con `data-alternar=\"id\"`; copiar, con `data-copiar-de=\"id\"`; un plegable, con `<details>`. Los enlaces a otra página no abren dentro de Nexus: escribe la dirección como texto.",
  "- `<link>` solo a fonts.googleapis.com o fonts.gstatic.com.",
  "- Ninguna imagen ni recurso externo (`src=` o `url(...)` con http). Los diagramas van como SVG o HTML dentro del archivo; si necesitas una imagen, va dentro del HTML (`data:`).",
].join("\n");

export function armarInstrucciones(def: DefDePlantilla, html: string): string {
  const i = def.instrucciones;
  const obligatorios = leerEstructura(html).obligatorios;
  const noPuedenFaltar = obligatorios.length ? obligatorios.map((o) => o.nombre).join(", ") : "nada en particular";
  const bloques = [...new Set(def.vistas.flatMap((v) => v.secciones.map((s) => s.bloque)).filter((b): b is ClaveDeBloque => !!b && b in BLOQUES))];
  const comunes = bloques.map((b) => `- **${BLOQUES[b].nombre}** (\`${BLOQUES[b].clave}\`): ${BLOQUES[b].comoSeLlena}`).join("\n");
  const piezasInternas = loInternoDelHtml(html).piezas;
  const vistas =
    def.vistas.length > 1
      ? `Tiene ${def.vistas.length} pestañas: ${def.vistas.map((v) => `«${v.pestana}»`).join(" y ")}; cada una abre con su portada.`
      : "";
  return `# Cómo llenar «${def.nombre}»

${i.queEs}${vistas ? `\n${vistas}` : ""}

## Cómo trabajas cuando te lo piden
Basta con que la persona diga algo como «${i.pedido}». Los pasos 1 a 3 los haces tú. Preguntas solo dos cosas, y solo si la persona no las dijo ya: qué reuniones usar (muéstrale las candidatas como te lo pide \`leer_plantilla\`) y cuál es la cuenta o el proyecto, si es ambiguo.
1. **Ubica la cuenta y el proyecto** con \`buscar_cuenta\` y \`memoria_de_la_cuenta\`. ${i.proyecto}
2. **Junta el contexto tú mismo** (de las reuniones, las que la persona eligió), en este orden:
${i.fuentes.map((f) => `   - ${f}`).join("\n")}
   Lee las reuniones con \`leer_reunion\` y \`buscar_en_reuniones\`. Al empezar, di en 3 a 6 líneas qué fuentes vas a usar.
3. **Arma el documento** sobre la plantilla. De qué reunión sale cada dato importante va en el resumen del paso 4 o dentro de lo marcado como solo para el equipo, nunca a la vista del cliente (si dudas de una cita, compruébala con \`verificar_cita\`). No inventes un dato que no esté en las fuentes: si falta, déjalo como hueco \`[[ ]]\`, márcalo «Supuesto» o llévalo a una decisión pendiente, con a quién preguntarle.
4. **Muéstraselo antes de subir:** ${i.resumen} Ajusta lo que la persona pida.
5. **Súbelo solo cuando la persona lo diga** (ver «Al terminar»).

## Lo que viene de Nexus (no lo inventes)
${i.deNexus.map((x) => `- ${x}`).join("\n")}
- Si Nexus no lo tiene, deja el hueco \`[[ ]]\` y dilo en el resumen del paso 4.

## Cómo se llena
- Lo que trae la plantilla es un EJEMPLO (${def.ejemplo.cliente}, una empresa inventada). Reemplázalo TODO con el caso del cliente: textos, tablas, diagramas, nombres, fechas y números. Quita también la franja de arriba («Ejemplo del formato»).
- **Conserva las marcas** \`data-seccion\`, \`data-nombre\`, \`data-palabras\`, \`data-bloque\`, \`data-variante\`, \`data-obligatorio\`, \`data-patron\` y \`data-interno\` tal cual, aunque cambies el título de una sección: con ellas Nexus compara tu documento con la plantilla.
- **No pueden faltar:** ${noPuedenFaltar}.
${i.comoSeLlena.map((x) => `- ${x}`).join("\n")}
- Si el cliente lo pide, puedes agregar o quitar secciones. Nexus lo anota para mejorar la plantilla; no hace falta justificarlo en el documento.
- Al cliente le hablas de tú (tuteo), claro y sin jerga.

## Lo que el cliente no ve
${LO_INTERNO}
${piezasInternas.length ? `- En esta plantilla es solo para el equipo: ${piezasInternas.map((x) => `«${x}»`).join(", ")}.` : "- Esta plantilla no trae nada marcado como solo para el equipo."}

## Las secciones comunes
Las secciones con \`data-bloque\` son las mismas en todas las plantillas de Nexus: conserva su forma (las columnas, su orden y los chips) y cambia solo el contenido.
${comunes || "- Esta plantilla no usa secciones comunes."}

## Los chips
${chipsEnPalabras()}

## Reglas del HTML (si no se cumplen, Nexus lo rechaza)
${REGLAS_DEL_HTML}

## Al terminar
Súbelo con \`subir_documento\` al proyecto del cliente, pasando el id de esta plantilla. Nexus te devuelve lo que cambió frente a la plantilla y si falta algún dato obligatorio: si falta, complétalo y vuelve a subirlo.
Al subir, pasa en \`reuniones\` los ids de las reuniones que usaste (los que da la herramienta \`reuniones\`).
`;
}

export function armarPlantilla(def: DefDePlantilla): PlantillaArmada {
  const problemas = problemasDeLaDefinicion(def);
  if (problemas.length) throw new Error(`La plantilla «${def.slug}» está mal armada: ${problemas.join(" · ")}`);
  const html = armarHtml(def);
  const secciones = def.vistas.flatMap((v) => v.secciones);
  const bloques = [...new Set(secciones.map((s) => s.bloque).filter((b): b is ClaveDeBloque => !!b && b in BLOQUES))];
  return {
    slug: def.slug,
    nombre: def.nombre,
    paraQue: def.paraQue,
    tipoArtefacto: def.tipoArtefacto,
    html,
    instrucciones: armarInstrucciones(def, html),
    secciones,
    bloques,
  };
}
