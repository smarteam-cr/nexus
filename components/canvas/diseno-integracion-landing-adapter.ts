/**
 * components/canvas/diseno-integracion-landing-adapter.ts
 *
 * Adaptador COMPARTIDO del diseño de la integración entre su editor (components/clients/DocumentoDeLaEmpresaWorkspace.tsx),
 * su enlace (components/external/DocumentoDeLaEmpresaClientView.tsx) y su PDF (components/print/PrintDocView.tsx): las tres
 * superficies arman la config y el `data` con estas funciones, así el CSE ve lo mismo que el cliente y que el papel
 * (ARCHITECTURE §1-WEB punto 6). Wrapper delgado del núcleo `components/landing/build-landing.ts`: portada primero,
 * cierre último, contenido en el orden vivo.
 *
 * Las dos vistas: el editor y el enlace muestran UNA a la vez (`configDeLaVista`, lib/diseno-integracion/vistas.ts, sobre
 * esta misma config); el PDF, la config entera, que ya va con la vista del negocio primero y la de quien integra después.
 */
import type { LandingConfig } from "@/components/landing/types";
import { buildLandingConfigFromOrder, landingRowData, type LandingSectionRow } from "@/components/landing/build-landing";
import { sintetizarSeccionCreada } from "@/components/landing/configs/templates";
import { landingConfigForDisenoIntegracion } from "@/components/landing/configs/diseno-integracion";

export const DISENO_INTEGRACION_HERO = "portada";
export const DISENO_INTEGRACION_PINNED_TAIL = ["cierre"] as const;

/** Config: portada primero, `cierre` último, contenido en el orden vivo en el medio. Las dos vistas. */
export function buildDisenoIntegracionConfig(orderedKeys: string[]): LandingConfig {
  // El aspecto (editorial) viaja con la config: el núcleo arma solo las secciones.
  const { apariencia } = landingConfigForDisenoIntegracion();
  const config = buildLandingConfigFromOrder(
    {
      type: "diseno-integracion",
      allDefs: landingConfigForDisenoIntegracion().sections,
      heroKey: DISENO_INTEGRACION_HERO,
      pinnedTail: DISENO_INTEGRACION_PINNED_TAIL,
      // Las secciones CREADAS EN RUNTIME (`custom:*`) se sintetizan desde su key, como en los demás documentos.
      sintetizar: sintetizarSeccionCreada,
    },
    orderedKeys,
  );
  return apariencia ? { ...config, apariencia } : config;
}

/** Filas → `data` por sección (CARD tipada | `{__legacyMd}` + overrides de la portada). */
export function buildDisenoIntegracionSections(rows: LandingSectionRow[]): Array<{ key: string; data: unknown }> {
  return rows.map((r) => ({ key: r.key, data: landingRowData(r, DISENO_INTEGRACION_HERO) }));
}
