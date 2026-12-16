/**
 * lib/plantillas/semillas — LAS PLANTILLAS HTML que Nexus siembra para el conector de Claude (11 dic; DECISIONS «Las
 * plantillas del conector se arman con secciones comunes»). PURO.
 *
 * Cada semilla se arma con lib/plantillas/armar.ts y las secciones comunes de lib/plantillas/secciones. Por qué estas y en
 * este orden (el uso medido en producción, pedido del 11 dic): el Diseño de la integración ya existía; el Diagnóstico es
 * donde más se corrige a mano lo de la IA (27 %); la Entrega e informe de avance es la que más llega al cliente (las 8
 * llegaron); el Kickoff es el más usado; la Planificación casi no se corrige pero es la que más bloques comunes junta; y el
 * Diagnóstico de rendimiento es el de La escala de la preventa. «Proceso» e «Intención de negocio» (16 dic) son las del método
 * de diagramas: un proceso o una intención mapeados siempre con la misma estructura, para clientes y para Smarteam.
 *
 * No tienen plantilla, a propósito: el cronograma y la cobranza (son cálculo, no texto), el handoff (su generador ya sirve),
 * el requerimiento técnico (lo cubre el Diseño de la integración), la propuesta comercial (vive en la preventa, sin
 * proyecto, y lleva montos) y el plan de adopción y la hoja de ruta (nadie los creó nunca: se hacen cuando alguien los pida).
 */
import { armarPlantilla, type DefDePlantilla, type PlantillaArmada } from "../armar";
import { DIAGNOSTICO } from "./diagnostico";
import { DIAGNOSTICO_DE_RENDIMIENTO } from "./diagnostico-de-rendimiento";
import { DISENO_DE_INTEGRACION } from "./diseno-de-integracion";
import { ENTREGA_E_INFORME_DE_AVANCE } from "./entrega-e-informe-de-avance";
import { KICKOFF } from "./kickoff";
import { PLANIFICACION } from "./planificacion";
import { PROCESO_DE_NEGOCIO } from "./proceso";
import { INTENCION_DE_NEGOCIO } from "./intencion-de-negocio";

export const SEMILLAS: readonly DefDePlantilla[] = [
  DISENO_DE_INTEGRACION,
  DIAGNOSTICO,
  ENTREGA_E_INFORME_DE_AVANCE,
  KICKOFF,
  PLANIFICACION,
  DIAGNOSTICO_DE_RENDIMIENTO,
  // 16 dic: mapear procesos e intenciones siempre igual, con el método de diagramas (lib/diagramas).
  PROCESO_DE_NEGOCIO,
  INTENCION_DE_NEGOCIO,
];

/** Todas las plantillas, armadas. */
export function plantillasArmadas(): PlantillaArmada[] {
  return SEMILLAS.map(armarPlantilla);
}

/** Una plantilla armada por su slug, o null. */
export function plantillaArmada(slug: string): PlantillaArmada | null {
  const def = SEMILLAS.find((s) => s.slug === slug);
  return def ? armarPlantilla(def) : null;
}
