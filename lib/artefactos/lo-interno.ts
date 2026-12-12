/**
 * lib/artefactos/lo-interno.ts — LO QUE ES SOLO PARA EL EQUIPO en un documento (12 dic, pedido de Elías: los documentos
 * listos para presentar al cliente). PURO y client-safe: lo leen el editor (para pintar el rótulo), las plantillas HTML,
 * el enlace del cliente y el PDF.
 *
 * Lo interno se OCULTA al presentar, no se quita: el CSE lo sigue viendo en Nexus mientras trabaja, con el rótulo «Solo
 * para el equipo»; el enlace del cliente y el PDF no lo llevan. Una sola marca, en dos formas según de dónde sale el
 * documento:
 *   · un documento del MOTOR (secciones con bloques): la sección está en `SECCIONES_INTERNAS` de su tipo;
 *   · un documento HTML armado en Claude: el elemento lleva el atributo `data-interno` (`MARCA_INTERNA`), y la plantilla de
 *     la que partió dice cuáles de sus secciones son internas.
 * Lo saca SIEMPRE el servidor, antes de servir (lib/artefactos/secciones-del-enlace.ts, lib/print/load-doc.ts, los
 * documentos de la empresa y lib/plantillas/para-el-cliente.ts); esconderlo con CSS en el navegador no alcanza, porque
 * el texto viajaría igual.
 */
import { originalDeLaCopia } from "@/lib/landing/custom-sections";
import { TIPO_DISENO_DE_INTEGRACION, TIPO_REQUERIMIENTO_TECNICO } from "./tipos";

/** El atributo que marca lo interno en un documento HTML. */
export const MARCA_INTERNA = "data-interno";

/** El rótulo que ve el equipo sobre lo interno, en el editor y en la vista previa. */
export const ROTULO_INTERNO = "Solo para el equipo";
/**
 * La franja «Ejemplo del formato» de una plantilla va marcada con este valor: es del equipo, pero Claude la quita al armar
 * el documento, así que no cuenta para saber si el documento perdió las marcas de su plantilla.
 */
export const AVISO_DE_EJEMPLO = "El aviso de que es un ejemplo";

/**
 * Las secciones del motor que el cliente nunca ve, por tipo: lo que estima, decide o trabaja el equipo por dentro.
 * ⚠ Sumar una acá la saca del enlace, del PDF y de la foto de un documento de la empresa, y le pone el rótulo en el editor.
 */
export const SECCIONES_INTERNAS: Readonly<Record<string, readonly string[]>> = {
  [TIPO_REQUERIMIENTO_TECNICO]: ["estimacion"],
  // Lo que la entrega de cierre calcula o guarda sin mostrar (`logros` lleva objetivos propuestos con su evidencia): un informe de avance no lo lleva.
  delivery: ["logros", "cumplimiento", "impacto", "escala", "desafio_resuelto", "alcance", "pendientes", "continuidad"],
  // Lo técnico que falta para llegar a la fecha es del equipo: al cliente le va «Lo que tienen que entregarnos» (12 dic).
  [TIPO_DISENO_DE_INTEGRACION]: ["pendientes_tecnicos"],
};

/** ¿Esta sección de este tipo es solo para el equipo? La copia de una sección interna sigue siendo interna. */
export function esSeccionInterna(tipo: string | null | undefined, key: string): boolean {
  if (!tipo) return false;
  const original = originalDeLaCopia(key);
  if (original) return esSeccionInterna(tipo, original);
  return (SECCIONES_INTERNAS[tipo] ?? []).includes(key);
}

/**
 * El estilo del rótulo «Solo para el equipo» sobre lo interno: lo trae la hoja de estilos de las plantillas (para la
 * vista previa en Claude) y Nexus lo vuelve a poner en la vista del equipo, por si el documento lo perdió.
 */
export const ESTILO_DE_LO_INTERNO = `[${MARCA_INTERNA}]{outline:2px dashed #B7791F;outline-offset:6px}
[${MARCA_INTERNA}]::before{content:"${ROTULO_INTERNO}";display:block;width:max-content;margin:0 0 8px;padding:2px 10px;border-radius:999px;border:1px dashed #B7791F;background:#FFF7E6;color:#7A4A00;font:600 12px/1.6 system-ui,sans-serif;letter-spacing:0;text-transform:none}
:is(span,b,i,em,small,strong,a,code)[${MARCA_INTERNA}]::before{display:inline-block;margin:0 6px 0 0}`;
