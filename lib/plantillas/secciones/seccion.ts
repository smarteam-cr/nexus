/**
 * lib/plantillas/secciones/seccion.ts — LA FORMA de una sección y de una portada (11 dic). PURO.
 *
 * Toda sección de toda plantilla sale de `pintarSeccion`: el mismo envoltorio (rótulo royal, título de 30, bajada) con las
 * marcas que lee lib/plantillas/estructura.ts (`data-seccion`, `data-nombre`, `data-palabras`) y, si viene de un bloque
 * común, `data-bloque` y `data-variante` (para las pruebas de que un bloque tiene una sola forma). Una sección PROPIA de una
 * plantilla se arma con `propia()`: el cuerpo es suyo, el envoltorio no. Una sección que es solo para el equipo lleva
 * `interno` (qué es): sale con `data-interno` y Nexus no se la muestra al cliente (lib/plantillas/para-el-cliente.ts).
 */
import { MARCA_INTERNA } from "@/lib/artefactos/lo-interno";
import { attr, conObligatorio, type Obligatorio } from "./html";

export interface Cabeza {
  /** El rótulo en mayúsculas, arriba del título. */
  rotulo: string;
  /** El título (h2): el del caso del cliente («Dos decisiones de Casa Brisa»). */
  titulo: string;
  bajada?: string;
}

export interface Seccion {
  /** La clave de `data-seccion`. Para un bloque común, la del bloque (siempre la misma en todas las plantillas). */
  clave: string;
  /** El nombre de siempre (`data-nombre`). */
  nombre: string;
  /** Las palabras que la reconocen en un documento que perdió la marca. */
  palabras: readonly string[];
  /** El bloque común del que sale, o null si es propia de la plantilla. */
  bloque: string | null;
  variante?: string;
  cabeza: Cabeza;
  cuerpo: string;
  /** La franja navy del final (la aprobación). */
  navy?: boolean;
  /** Solo para el equipo: qué es («Los cambios frente a lo vendido»). El cliente no la ve. */
  interno?: string;
}

/** Una sección propia de una plantilla: su cuerpo es suyo; el envoltorio, el de todas. */
export function propia(s: { clave: string; nombre: string; palabras: readonly string[]; cabeza: Cabeza; cuerpo: string; interno?: string }): Seccion {
  return { ...s, bloque: null };
}

/** Las marcas de una sección (o de una portada). */
function marcas(s: { clave: string; nombre: string; palabras: readonly string[]; bloque: string | null; variante?: string }): string {
  const bloque = s.bloque ? ` data-bloque="${attr(s.bloque)}"${s.variante ? ` data-variante="${attr(s.variante)}"` : ""}` : "";
  const palabras = s.palabras.length ? ` data-palabras="${attr(s.palabras.join(","))}"` : "";
  return `data-seccion="${attr(s.clave)}" data-nombre="${attr(s.nombre)}"${palabras}${bloque}`;
}

/** El HTML de una sección. `gris` alterna el fondo (lo decide quien arma la plantilla, no la sección). */
export function pintarSeccion(s: Seccion, gris: boolean): string {
  const clase = s.navy ? "sec navy" : gris ? "sec gris" : "sec";
  const bajada = s.cabeza.bajada ? `\n<p class="bajada">${s.cabeza.bajada}</p>` : "";
  const interno = s.interno ? ` ${MARCA_INTERNA}="${attr(s.interno)}"` : "";
  return `<section id="${attr(s.clave)}" class="${clase}" ${marcas(s)}${interno}>
<div class="ancho">
<div class="rotulo">${s.cabeza.rotulo}</div>
<h2>${s.cabeza.titulo}</h2>${bajada}
${s.cuerpo}
</div>
</section>`;
}

/** La portada navy de una vista: el h1 de la plantilla (cada vista abre con una). */
export interface Portada {
  clave: string;
  nombre: string;
  palabras?: readonly string[];
  /** La línea de arriba: «Diseño de la integración · Almacenes Ceiba». */
  ceja: string;
  titulo: string;
  bajada: string;
  /** El recuadro amarillo: la fecha que importa. */
  caja?: { rotulo: string; valor: string; nota?: string; obligatorio?: Obligatorio };
  /** Los chips claros de la portada (los sistemas, los hubs). */
  etiquetas?: { items: readonly string[]; obligatorio?: Obligatorio };
  /** La fila de cifras de abajo. */
  cifras?: readonly { rotulo: string; valor: string }[];
}

export function pintarPortada(p: Portada): string {
  const caja = p.caja
    ? conObligatorio(
        p.caja.obligatorio,
        `<div class="caja"><span>${p.caja.rotulo}</span><b>${p.caja.valor}</b>${p.caja.nota ? `<small>${p.caja.nota}</small>` : ""}</div>`,
      )
    : "";
  const etiquetas = p.etiquetas
    ? conObligatorio(p.etiquetas.obligatorio, `<ul class="etiquetas">${p.etiquetas.items.map((e) => `<li>${e}</li>`).join("")}</ul>`)
    : "";
  const cifras = p.cifras?.length
    ? `<div class="cifras">${p.cifras.map((c) => `<div><span>${c.rotulo}</span><b>${c.valor}</b></div>`).join("")}</div>`
    : "";
  return `<header id="${attr(p.clave)}" class="portada" ${marcas({ clave: p.clave, nombre: p.nombre, palabras: p.palabras ?? [], bloque: "portada" })}>
<div class="ancho">
<div class="arriba">
<div class="textos">
<div class="ceja">${p.ceja}</div>
<h1>${p.titulo}</h1>
<p class="bajada">${p.bajada}</p>
</div>
${caja}
</div>
${etiquetas}
${cifras}
</div>
</header>`;
}
