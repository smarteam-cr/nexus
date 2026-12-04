/**
 * lib/artefactos/recorrido-del-tipo.ts — QUÉ DOCUMENTOS SE RECORREN, SE COMENTAN, SE REGENERAN POR PARTES Y SE FIRMAN, y qué
 * secciones reescribe la IA en ellos. PURO y client-safe.
 *
 * Una sola fuente (revisión del 4 dic: cinco listas sueltas que no se ponían de acuerdo; una Planificación aceptaba
 * comentarios por el servidor y después no se podía regenerar con ellos). La leen la pantalla
 * (components/artefactos/ArtefactoWorkspace.tsx) y las rutas de comentarios, de generar y de firmas, y la generación
 * (lib/artefactos/generar-server.ts). Por ahora, un tipo: el diseño de la integración. Sumar otro es sumar su entrada acá.
 *
 * La IA NO reescribe una sección propia (`custom:`, duplicada o creada a mano), una curada (`agentGenerated: false`, el
 * cierre) ni una que lee el proyecto (`ctxDriven`). En esas no se ofrece comentar para regenerar ni regenerar sola.
 */
import type { BCSectionDef } from "@/components/landing/configs/business-case.defs";
import { DISENO_INTEGRACION_DEF_BY_KEY } from "@/components/landing/configs/diseno-integracion.defs";
import { esCustomKey } from "@/lib/landing/custom-sections";
import { TIPO_DISENO_DE_INTEGRACION } from "./tipos";

const DEFS_DEL_RECORRIDO: Readonly<Record<string, Readonly<Record<string, BCSectionDef>>>> = {
  [TIPO_DISENO_DE_INTEGRACION]: DISENO_INTEGRACION_DEF_BY_KEY,
};

/** ¿Este tipo se recorre, se comenta, se regenera por partes y se firma? */
export function tieneRecorrido(tipo: string): boolean {
  return Object.prototype.hasOwnProperty.call(DEFS_DEL_RECORRIDO, tipo);
}

/** Las definiciones de sus secciones (de ahí sale el `sectionType` de cada paso), o null si el tipo no se recorre. */
export function defsDelRecorrido(tipo: string): Readonly<Record<string, BCSectionDef>> | null {
  return tieneRecorrido(tipo) ? DEFS_DEL_RECORRIDO[tipo] : null;
}

/** ¿La IA reescribe esta sección en un documento de este tipo? Solo en los que se recorren. */
export function laIaReescribe(tipo: string, key: string): boolean {
  if (esCustomKey(key)) return false;
  const d = defsDelRecorrido(tipo)?.[key];
  return !!d && d.agentGenerated !== false && !d.ctxDriven;
}
