/**
 * components/landing/configs/diseno-integracion.ts
 *
 * Lado CLIENT del registry del DISEÑO DE LA INTEGRACIÓN: mapa `sectionType → componente` + `landingConfigForDisenoIntegracion()`.
 * La portada y el cierre son los renderers del requerimiento técnico; la prosa y la tabla, los genéricos del motor; y las tres
 * secciones de diagrama, las suyas (components/landing/diseno-integracion/). Las defs server-safe viven en
 * `diseno-integracion.defs.ts`.
 */
import type { FC } from "react";
import type { LandingConfig, SectionDef, SectionProps } from "../types";
import { DI_HISTORIA_TYPE, DI_MODELO_TYPE, DI_TRAMAS_TYPE, DISENO_INTEGRACION_SECTION_DEFS } from "./diseno-integracion.defs";
import { COMPONENTES_CREABLES, toSectionDef } from "./templates";
import { DesarrolloHeroSection } from "@/components/canvas/desarrollo-sections/DesarrolloSections";
import { KickoffCtaSection, KickoffProseSection } from "@/components/canvas/kickoff-sections/KickoffSections";
import { HistoriaSection, ModeloSection, TramasSection } from "../diseno-integracion/SeccionesDelDiseno";
import { TABLA_TYPE } from "@/lib/landing/catalogo-de-secciones";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const DISENO_INTEGRACION_SECTION_COMPONENTS: Record<string, FC<SectionProps<any>>> = {
  desarrollo_hero: DesarrolloHeroSection,
  desarrollo_cta: KickoffCtaSection,
  kickoff_prose: KickoffProseSection,
  [TABLA_TYPE]: COMPONENTES_CREABLES[TABLA_TYPE],
  [DI_HISTORIA_TYPE]: HistoriaSection,
  [DI_MODELO_TYPE]: ModeloSection,
  [DI_TRAMAS_TYPE]: TramasSection,
};

const DISENO_INTEGRACION_LANDING_CONFIG: LandingConfig = {
  type: "diseno-integracion",
  sections: DISENO_INTEGRACION_SECTION_DEFS.map((d) => toSectionDef(d, DISENO_INTEGRACION_SECTION_COMPONENTS)).filter((s): s is SectionDef => s !== null),
  // El aspecto del diseño aprobado en Claude Design (4 dic): ver `AparienciaDelDocumento`.
  apariencia: "editorial",
};

/** Config completa del diseño de la integración (todas las secciones en orden canónico, las dos vistas). */
export function landingConfigForDisenoIntegracion(): LandingConfig {
  return DISENO_INTEGRACION_LANDING_CONFIG;
}
