/**
 * components/landing/configs/templates.defs.ts
 *
 * REGISTRY de templates de Business Case — metadatos server-safe (sin React).
 * La COMPOSICIÓN de cada template (qué secciones, orden, schemas, briefs) vive en
 * código TS deliberadamente: versionable en git, cero riesgo dual-PC (una tabla de
 * templates en DB podría volar con un `db push` ajeno), y los schemas están
 * acoplados a los componentes de todos modos. Lo editable sin deploy ya existe por
 * BC: briefs/títulos/eyebrows/hidden (Plantilla v0 + overrides).
 *
 * Toda resolución pasa por templateById()/landingConfigFor() — si algún día se
 * quiere una capa de override en DB, se inyecta acá sin tocar call sites.
 *
 * Versionado: el id lleva la versión ("hubspot_v1"). Ediciones aditivas mutan en el
 * lugar; cambios breaking (quitar/renombrar sección, schema incompatible) = id nuevo.
 */
import type { BCSectionDef } from "./business-case.defs";
import { BC_SECTION_DEFS } from "./business-case.defs";
import {
  CASOS_FASE_2_DEF,
  ESCALA_PROPUESTA_DEF,
  FORMA_DE_PAGO_DEF,
  PAYBACK_DEF,
  makeDiagramArchitectureDef,
  makeProcessMappingDef,
  USE_CASES_DEF,
} from "./shared-sections.defs";
import { WEBSITE_SECTION_DEFS } from "./website.defs";
import { RECURRENTE_SECTION_DEFS } from "./recurrente.defs";
import { HUBSPOT_TEMPLATE_ID, RECURRENTE_TEMPLATE_ID, WEBSITE_TEMPLATE_ID } from "@/lib/business-cases/case-types";
import { esCustomKey } from "@/lib/landing/custom-sections";
import { customDef } from "@/lib/landing/catalogo-de-secciones";

export interface BcTemplateDef {
  id: string;
  /** Rótulo del canvas versionado de cara al CSE (v0 = "Plantilla"; v1+ = `${caseLabel} N`). */
  caseLabel: string;
  /** Intro del system prompt del agente para este template (ausente = la de hubspot). */
  agentIntro?: string;
  /** max_tokens de la generación completa (ausente = 8000). */
  maxTokens?: number;
  /** false = generador TÉCNICO (p.ej. desarrollo): sin las reglas de voz de marca
   *  comercial (metáfora eléctrica, CTA-pregunta). Default true. */
  brandVoice?: boolean;
  features?: {
    /** El checklist de casos de uso aplica a este template (default true). */
    useCaseChecklist?: boolean;
  };
  sections: BCSectionDef[];
}

/**
 * La forma de pago va JUSTO DEBAJO de la inversión en las dos propuestas (2026-10-07): se lee como
 * su continuación —«cuánto» y después «cómo se paga»—. Se inserta por la key y no por posición
 * para que mover la inversión no deje la forma de pago colgada en otro lado.
 */
function despuesDeLaInversion(defs: BCSectionDef[]): BCSectionDef[] {
  const i = defs.findIndex((d) => d.key === "inversion");
  return i === -1 ? defs : [...defs.slice(0, i + 1), FORMA_DE_PAGO_DEF, ...defs.slice(i + 1)];
}

/** El payback va justo después de la forma de pago (solo la propuesta de HubSpot: es la que nace de una preventa). */
function conElPayback(defs: BCSectionDef[]): BCSectionDef[] {
  const i = defs.findIndex((d) => d.key === FORMA_DE_PAGO_DEF.key);
  return i === -1 ? defs : [...defs.slice(0, i + 1), PAYBACK_DEF, ...defs.slice(i + 1)];
}

export const BC_TEMPLATES: Record<string, BcTemplateDef> = {
  [HUBSPOT_TEMPLATE_ID]: {
    id: HUBSPOT_TEMPLATE_ID,
    // "Propuesta N" y no "Caso de uso N" (2026-08-21, pedido de Elías): el selector nombraba
    // las versiones igual que el CATÁLOGO DE CASOS DE USO del checklist, que es otra cosa
    // completamente. Las dos plantillas de propuesta dicen lo mismo ahora.
    caseLabel: "Propuesta",
    // Antes 8000 para 9 secciones; con las 2 nuevas (array-heavy) el tope quedaba
    // corto → riesgo de truncado (JSON inválido → caso vacío). Ver guard en canvas-agent.
    maxTokens: 12000,
    // 9 históricas + `casos_de_uso` (determinística: la llena el checklist del
    // catálogo, vacía = invisible) + 2 nuevas que NACEN OCULTAS (defaultHidden →
    // hidden:true en el Json del canvas al crear): el cliente no ve nada nuevo por
    // default. Canvases viejos (9) no cambian — adoptan la composición al regenerar.
    sections: [
      ...BC_SECTION_DEFS.slice(0, 2), // hero · dolores
      // La Escala va DETRÁS de los dolores y antes del antes/después: los dolores dicen qué pasa,
      // la Escala dice dónde está la operación y cuál es la brecha — el porqué de lo que sigue.
      ESCALA_PROPUESTA_DEF,
      ...BC_SECTION_DEFS.slice(2, 4), // antes_despues · solucion
      USE_CASES_DEF,
      // La fase 2 (2026-12-02): pegada a los casos incluidos, para que se lea el contraste de un vistazo —lo que se
      // aprueba arriba, lo que se recomienda para después abajo— y antes de la Inversión, que no la suma.
      CASOS_FASE_2_DEF,
      // roi · cronograma · inversion · forma_de_pago · payback · partner · cta. El payback (2026-12-02) va después de la
      // forma de pago —«cuánto», «cómo se paga», «en cuánto lo recuperas»— y nace oculto.
      ...conElPayback(despuesDeLaInversion(BC_SECTION_DEFS.slice(4))),
      // Motor de diagramas interactivo (la data vieja de tech_architecture se
      // convierte lazy en el renderer — sin migración de DB).
      makeDiagramArchitectureDef({
        key: "arquitectura_tecnologica",
        canvasLabel: "Arquitectura tecnológica",
        label: "Arquitectura tecnológica",
        defaultHidden: true,
      }),
      makeProcessMappingDef({
        key: "mapeo_procesos",
        canvasLabel: "Mapeo de procesos",
        label: "Mapeo de procesos",
        defaultHidden: true,
      }),
    ],
  },
  [WEBSITE_TEMPLATE_ID]: {
    id: WEBSITE_TEMPLATE_ID,
    caseLabel: "Propuesta",
    agentIntro:
      "Eres un consultor de Smarteam (Elite HubSpot Partner · Partner de Insider, LATAM) que arma una PROPUESTA DE SITIO WEB (diseño + desarrollo, típicamente sobre HubSpot Content Hub) para un prospecto, a partir de transcripts de reuniones comerciales y notas. Posicionamiento de la marca: Smarteam no vende software — lo pone a producir.\n\nESTA PROPUESTA SE PRESENTA EN PANTALLA, EN VIVO: escribe en estilo ejecutivo y ESCUETO. Frases cortas; NINGÚN campo de texto de más de 2 líneas (~25 palabras); títulos de 3 a 6 palabras; detalles de UNA línea. Prefiere sustantivos concretos sobre narrativa. Menos es más: si dudas entre incluir o recortar, recorta.",
    maxTokens: 12000, // 8 secciones más ricas que las del BC clásico
    features: { useCaseChecklist: false }, // sin sección de materialización en las 8 (F7)
    sections: despuesDeLaInversion(WEBSITE_SECTION_DEFS),
  },
  /* El SERVICIO RECURRENTE (2026-10-18, roadmap «La siguiente serie», iniciativa 3): lo que Ventas ya vendió a mano a
     Cayalá y a Grupo Inve, como secciones del motor. Lo que es compromiso (cadencia, ciclo, nivel de servicio) lo siembra
     Nexus desde el catálogo de servicios (lib/servicios/propuesta.ts); el agente escribe el resto. */
  [RECURRENTE_TEMPLATE_ID]: {
    id: RECURRENTE_TEMPLATE_ID,
    caseLabel: "Propuesta",
    agentIntro:
      "Eres un consultor de Smarteam (Elite HubSpot Partner · Partner de Insider, LATAM) que arma la PROPUESTA DE UN SERVICIO RECURRENTE para una empresa: un servicio que se hace todos los meses, con su cadencia, sus reuniones fijas y su nivel de servicio, no un proyecto que se entrega una vez. Posicionamiento de la marca: Smarteam no vende software — lo pone a producir.\n\nESTA PROPUESTA SE PRESENTA EN PANTALLA, EN VIVO: escribe en estilo ejecutivo y ESCUETO, en tuteo. Frases cortas; ningún campo de más de 2 líneas; títulos de 3 a 6 palabras. La cadencia, el ciclo y el nivel de servicio los escribe Nexus: no los repitas ni les cambies los tiempos en otras secciones.",
    maxTokens: 8000,
    sections: despuesDeLaInversion(RECURRENTE_SECTION_DEFS),
  },
};

/** Template por id, con fallback al de HubSpot (null/desconocido = comportamiento legacy). */
export function templateById(id?: string | null): BcTemplateDef {
  return (id && BC_TEMPLATES[id]) || BC_TEMPLATES[HUBSPOT_TEMPLATE_ID];
}

/** Lookup key → def dentro de un template (con el mismo fallback). */
export function templateDefsByKey(id?: string | null): Record<string, BCSectionDef> {
  return Object.fromEntries(templateById(id).sections.map((d) => [d.key, d]));
}

/**
 * Lookup key → def para un CANVAS concreto: las de la plantilla MÁS una def sintetizada
 * por cada sección personalizada que el vendedor creó (`custom:*`).
 *
 * Existe porque `templateDefsByKey` solo conoce la plantilla, y todos sus consumidores
 * descartan en silencio la key que no encuentran (`filter(Boolean)`, `if (!Component)
 * return null`). El modo de falla no es un error: la sección DESAPARECE, y encima
 * desaparece en una superficie y no en la otra — se ve en el editor y falta en el PDF, o
 * peor, falta justo en la propuesta que abre el prospecto. Un solo resolver deja un solo
 * lugar donde arreglarlo y uno solo donde testearlo.
 */
export function defsForCanvas(
  id: string | null | undefined,
  rows: Array<{ key: string; label?: string | null }>,
): Record<string, BCSectionDef> {
  const defs = templateDefsByKey(id);
  for (const r of rows) {
    if (!defs[r.key] && esCustomKey(r.key)) defs[r.key] = customDef(r.key, r.label);
  }
  return defs;
}

/** La def de UNA sección del canvas: la de la plantilla o, si es personalizada, la
 *  sintetizada. El fallback histórico a `findDefAcrossTemplates` lo agrega quien lo
 *  necesite (regenerate) — acá no se asume. */
export function defForCanvasSection(
  id: string | null | undefined,
  key: string,
  label?: string | null,
): BCSectionDef | undefined {
  return templateDefsByKey(id)[key] ?? (esCustomKey(key) ? customDef(key, label) : undefined);
}

/** Busca una def por key EN CUALQUIER template (fallback legacy de regenerateSectionData:
 *  un bloque de un canvas viejo cuyo template ya no la define no debe perder su data). */
export function findDefAcrossTemplates(sectionKey: string): BCSectionDef | undefined {
  for (const tpl of Object.values(BC_TEMPLATES)) {
    const def = tpl.sections.find((d) => d.key === sectionKey);
    if (def) return def;
  }
  return undefined;
}
