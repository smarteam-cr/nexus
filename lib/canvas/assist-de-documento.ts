/**
 * lib/canvas/assist-de-documento.ts — QUÉ DOCUMENTOS SE PUEDEN MODIFICAR CON IA.
 *
 * El registro vive acá y no en la ruta a propósito: así lo puede leer su guarda
 * (`assist-de-documento.test.ts`) y afirmar de verdad sobre él, en vez de escanear texto.
 * La ruta (`app/api/projects/[projectId]/canvas-assist/route.ts`) solo lo consume.
 */
import type { BcTemplateDef } from "@/components/landing/configs/templates.defs";
import type { BCSectionDef } from "@/components/landing/configs/business-case.defs";
import { KICKOFF_DEF_BY_KEY, KICKOFF_HANDOFF_KEYS, KICKOFF_TEMPLATE } from "@/components/landing/configs/kickoff.defs";
import {
  ACCIONES_KEY,
  BRIEF_DE_LAS_ACCIONES_CON_DETALLE,
  DIAGNOSTICO_DEF_BY_KEY,
  DIAGNOSTICO_HANDOFF_KEYS,
  DIAGNOSTICO_TEMPLATE,
} from "@/components/landing/configs/diagnostico.defs";
import { esDeAntesDelEnfoqueCorto } from "@/lib/canvas/acciones-del-enfoque";
import { PLANIFICACION_DEF_BY_KEY, PLANIFICACION_HANDOFF_KEYS, PLANIFICACION_TEMPLATE } from "@/components/landing/configs/planificacion.defs";
import { IMPLEMENTACION_DEF_BY_KEY, IMPLEMENTACION_TEMPLATE } from "@/components/landing/configs/implementacion.defs";
import { ENTREGA_DEF_BY_KEY, ENTREGA_HANDOFF_KEYS, ENTREGA_TEMPLATE } from "@/components/landing/configs/entrega.defs";
import { ADOPCION_DEF_BY_KEY, ADOPCION_HANDOFF_KEYS, ADOPCION_TEMPLATE } from "@/components/landing/configs/adopcion.defs";
import { INTEGRACION_DEF_BY_KEY, INTEGRACION_HANDOFF_KEYS, INTEGRACION_TEMPLATE } from "@/components/landing/configs/integracion.defs";
import { ENTREGA_DEF_BY_KEY_CON_ADICIONALES, PLANIFICACION_DEF_BY_KEY_CON_ADICIONALES } from "@/components/landing/configs/plantillas-adicionales.defs";
import { HOJA_DE_RUTA_DEF_BY_KEY, HOJA_DE_RUTA_HANDOFF_KEYS, HOJA_DE_RUTA_TEMPLATE } from "@/components/landing/configs/hoja-de-ruta.defs";
import { DISENO_INTEGRACION_DEF_BY_KEY, DISENO_INTEGRACION_HANDOFF_KEYS, DISENO_INTEGRACION_TEMPLATE } from "@/components/landing/configs/diseno-integracion.defs";
import { TIPO_DISENO_DE_INTEGRACION, TIPO_HOJA_DE_RUTA, TIPO_PLAN_DE_ADOPCION } from "@/lib/artefactos/tipos";

export interface DocConAssist {
  /** La fila de `Agent` (sus instrucciones adicionales). null en los tipos nuevos, que no tienen fila: la corrida va con
   *  `agentSlug` («artefacto:<tipo>»), como su generación. */
  agentId: string | null;
  docLabel: string;
  defs: Record<string, BCSectionDef>;
  /** El template del CÓDIGO — de acá sale la VOZ (agentIntro + gate brandVoice).
   *  El `systemPrompt` del Agent en DB es una NOTA-PUNTERO (ver
   *  scripts/seed-kickoff-agent.ts), no sirve como prompt. */
  tpl: BcTemplateDef;
  /** Allowlist de secciones del handoff. `null` = el handoff ENTERO, y solo vale para
   *  documentos internos (`clientFacing: false` en el registro de piezas). */
  handoffKeys: readonly string[] | null;
  /** Solo el kickoff muestra el cronograma; los demás no lo necesitan en el prompt. */
  conCronograma?: true;
  /** La guía de una sección según lo que tiene guardado, cuando no es la de la def. `undefined` = la de la def. */
  briefSegunLoGuardado?: (key: string, data: unknown) => string | undefined;
}

/**
 * Los documentos que aceptan assist, POR SLUG DE PIEZA.
 *
 * ⚠ Antes esto se indexaba por `canvas.name` — el rótulo visible. El registro de piezas
 * (`lib/pieces/registry.ts`) existe justamente para que la identidad de un documento sea su
 * `slug` y no su nombre: renombrar «Desarrollo» a «Requerimientos técnicos» (renombre ya
 * planeado) habría apagado su assist en silencio, sin error y sin test en rojo. Con 6 filas el
 * riesgo se multiplica, así que se paga antes de sumarlas.
 *
 * ⛔ EXPLORACIÓN NO ENTRA, y no es un olvido (su lienzo trae su propio asistente): aplicar una propuesta pasa por
 * `preserveNonSchemaKeys` (lib/ai/assist.ts), que es SHALLOW — solo conserva keys de PRIMER
 * NIVEL fuera del schema. Las marcas «ya la pregunté» del plan de sesiones viven anidadas en
 * `sesiones[].preguntas[].hecha`, así que una propuesta que toque `sesiones` las borraría TODAS
 * sin ningún aviso. Ver lib/canvas/exploracion-preguntas.ts.
 *
 * ⚠ LA AUDITORÍA QUE HAY QUE HACER ANTES DE SUMAR UNA FILA: si el schema de esa pieza guarda
 * ESTADO CURADO POR UNA PERSONA ANIDADO dentro de una key, no puede entrar hasta que el merge
 * sea profundo. Las cuatro que se sumaron el 2026-08-19 se auditaron: Diagnóstico, Planificación
 * y Entrega no tienen componentes de sección propios, y lo único fuera del schema —los KPIs
 * confirmados de Entrega— vive en el PRIMER nivel a propósito. Implementación tiene un
 * componente propio (los prompts de Breeze) pero solo escribe campos que su schema declara.
 */
export const DOC: Record<string, DocConAssist> = {
  kickoff: {
    agentId: "agent-kickoff-canvas",
    docLabel: "kickoff (landing de arranque de cara al cliente)",
    defs: KICKOFF_DEF_BY_KEY,
    tpl: KICKOFF_TEMPLATE,
    handoffKeys: KICKOFF_HANDOFF_KEYS,
    conCronograma: true,
  },
  "tech-requirements": {
    agentId: "agent-desarrollo-canvas",
    docLabel: "requerimiento técnico de integración",
    // Las de las copias incluidas: el contrato sale de las secciones que el documento tiene de verdad.
    defs: INTEGRACION_DEF_BY_KEY,
    tpl: INTEGRACION_TEMPLATE,
    handoffKeys: INTEGRACION_HANDOFF_KEYS,
  },
  diagnosis: {
    agentId: "agent-diagnostico-canvas",
    docLabel: "diagnóstico de rendimiento (se presenta al cliente)",
    defs: DIAGNOSTICO_DEF_BY_KEY,
    tpl: DIAGNOSTICO_TEMPLATE,
    handoffKeys: DIAGNOSTICO_HANDOFF_KEYS,
    /* Decisión 16 (2026-10-28): las acciones de un diagnóstico de ANTES se mejoran con la guía de antes. Con la nueva, la
       IA le propondría tres o cuatro acciones y el detalle vacío, y el diagnóstico viejo dejaría de verse igual. */
    briefSegunLoGuardado: (key, data) =>
      key === ACCIONES_KEY && esDeAntesDelEnfoqueCorto(data) ? BRIEF_DE_LAS_ACCIONES_CON_DETALLE : undefined,
  },
  planning: {
    agentId: "agent-planificacion-canvas",
    docLabel: "plan de trabajo (se proyecta frente al cliente)",
    // Las de las plantillas de las copias incluidas: el contrato sale de las secciones que el documento tiene de verdad.
    defs: PLANIFICACION_DEF_BY_KEY_CON_ADICIONALES,
    tpl: PLANIFICACION_TEMPLATE,
    handoffKeys: PLANIFICACION_HANDOFF_KEYS,
  },
  implementation: {
    agentId: "agent-implementacion-canvas",
    docLabel: "guía de construcción en HubSpot (interna del CSE)",
    defs: IMPLEMENTACION_DEF_BY_KEY,
    tpl: IMPLEMENTACION_TEMPLATE,
    /* ⚠ La ÚNICA sin allowlist, y es deliberado: la guía de implementación es interna
       (`clientFacing: false`) y su propia generación carga el handoff entero
       (lib/canvas/implementacion-generate.ts:55). El assist tiene que ver lo MISMO que la
       generación, o propone contra un contexto más pobre del que produjo el documento. */
    handoffKeys: null,
  },
  delivery: {
    agentId: "agent-entrega-canvas",
    docLabel: "documento de entrega (cierre de cara al cliente)",
    defs: ENTREGA_DEF_BY_KEY_CON_ADICIONALES,
    tpl: ENTREGA_TEMPLATE,
    handoffKeys: ENTREGA_HANDOFF_KEYS,
  },
};

/**
 * Los TIPOS NUEVOS de artefacto (etapa V6 adelantada, docs/artefactos-plan.md): no son piezas del registro, así que no van
 * en `DOC` (su guarda exige que cada slug sea una pieza). La celda de permiso sale del registro de tipos
 * (lib/artefactos/tipos.ts › permiso), y `assist-de-documento.test.ts` la verifica igual que para las piezas.
 */
export const DOC_DE_LOS_TIPOS_NUEVOS: Record<string, DocConAssist> = {
  [TIPO_PLAN_DE_ADOPCION]: {
    agentId: null,
    docLabel: "plan de adopción (se comparte con el cliente)",
    defs: ADOPCION_DEF_BY_KEY,
    tpl: ADOPCION_TEMPLATE,
    handoffKeys: ADOPCION_HANDOFF_KEYS,
  },
  [TIPO_HOJA_DE_RUTA]: {
    agentId: null,
    docLabel: "hoja de ruta (se comparte con el cliente)",
    defs: HOJA_DE_RUTA_DEF_BY_KEY,
    tpl: HOJA_DE_RUTA_TEMPLATE,
    handoffKeys: HOJA_DE_RUTA_HANDOFF_KEYS,
  },
  /* El diseño de la integración (2026-12-04): sin estado curado anidado fuera de su esquema (las tres especificaciones
     son puro esquema), así que el merge superficial no borra nada. Hoy es de la EMPRESA y su editor se llena a mano; queda
     registrado para la segunda mitad, que lo genera. */
  [TIPO_DISENO_DE_INTEGRACION]: {
    agentId: null,
    docLabel: "diseño de la integración (se comparte con el cliente y con quien integra)",
    defs: DISENO_INTEGRACION_DEF_BY_KEY,
    tpl: DISENO_INTEGRACION_TEMPLATE,
    handoffKeys: DISENO_INTEGRACION_HANDOFF_KEYS,
  },
};

/** El documento con assist de un TIPO (el slug de una pieza, o un tipo nuevo). Una copia usa el de su tipo. */
export function docConAssist(tipo: string | null): DocConAssist | null {
  if (!tipo) return null;
  return DOC[tipo] ?? DOC_DE_LOS_TIPOS_NUEVOS[tipo] ?? null;
}
