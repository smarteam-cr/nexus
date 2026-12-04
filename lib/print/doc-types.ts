/**
 * lib/print/doc-types.ts — qué documentos se pueden imprimir, y cómo.
 *
 * PURO y client-safe (sin prisma, sin React): lo importan el botón de descarga, la página
 * de impresión, el endpoint y los guards. Agregar un tipo es agregar una entrada acá.
 *
 * ── QUÉ NO VIVE ACÁ ──────────────────────────────────────────────────────────
 * La `LandingConfig` y el adaptador de cada tipo son módulos de React: viven en
 * `components/print/PrintDocView.tsx`, del lado cliente. Este registro guarda solo lo que
 * se puede serializar, que es justo lo que necesitan el guard y el botón.
 *
 * ── EL CAMINO GENÉRICO NO CUBRE TODO, A PROPÓSITO ────────────────────────────
 * Solo los documentos del MOTOR de landings entran acá. El handoff, la información del
 * cliente, el «Resumen» y los canvas a medida del CSE no tienen definición en el motor y
 * siguen imprimiéndose por `/print/canvas/**`, que es genérico por diseño. Ojo con la
 * condición para quedarse afuera: esa vista solo sabe leer CanvasSection/CanvasBlock y las
 * ClientContextCard del «Resumen». Una pieza que no esté en ninguna de las dos y tampoco
 * acá exporta una hoja vacía, siempre — le pasó al Cronograma durante meses, ver
 * lib/print/camino-generico.test.ts.
 * Quién va por cuál camino lo decide el botón leyendo `hasPrintDoc(slug)` — un canvas sin
 * pieza cae al fallback por construcción, sin un `if` que haya que mantener.
 */

/**
 * De dónde sale el contenido y, por lo tanto, quién autoriza. `company-document` (2026-12-04): un documento de la EMPRESA,
 * sin proyecto ni propuesta (lib/clients/documentos-de-la-empresa-compartir.ts); el id de la URL es el del canvas y
 * autoriza el acceso a SU empresa.
 */
export type PrintScope = "project-piece" | "business-case" | "role" | "company-document";

export interface PrintDocType {
  /** Identidad en la URL y en `PrintJobToken.docType`. Estable: nunca cambia. */
  id: string;
  /** Pieza de `lib/pieces/registry.ts`. null cuando el documento no es una pieza de proyecto. */
  pieceSlug: string | null;
  scope: PrintScope;
  /** Cómo se nombra en la UI (el botón, los mensajes de error). */
  label: string;
  /**
   * Paleta del motor. "internal" = grises + un solo ámbar, para los documentos que el
   * CLIENTE NO VE. Ojo: no alcanza con envolver — entra por prop a `LandingView`, ver
   * lib/ui/landing-palette-scope.test.ts.
   */
  palette: "brand" | "internal";
  /**
   * ¿Ya imprime por el camino genérico? Un tipo entra al registro cuando se decide que va a
   * migrar, y se prende cuando su cargador existe: así el archivo dice qué falta en vez de
   * esconderlo. Los apagados no resuelven ni en la ruta ni en el botón —caen al camino de
   * siempre— y `lib/print/doc-types.test.ts` cuida que ninguno quede prendido sin adaptador.
   */
  ready: boolean;
  /**
   * Secciones cuyo contenido NO sale de un `CanvasBlock` sino de `ctx` (el cronograma, que
   * vive en `ProjectTimeline`; los procesos, que viven en flowcharts). El cargador les
   * inyecta una fila SINTÉTICA para que la config las incluya — y solo cuando su canal trae
   * algo, para que `rows: []` siga significando "no hay nada que imprimir".
   */
  ctxSections?: readonly string[];
  /** Solo `company-document`: la pieza (el `slug` del documento de la empresa) que imprime. Otro slug es 404. */
  slugDeLaEmpresa?: string;
}

export const PRINT_DOC_TYPES: PrintDocType[] = [
  {
    id: "business-case",
    pieceSlug: null, // cuelga de BusinessCase, no de un proyecto
    scope: "business-case",
    label: "Caso de negocio",
    palette: "brand",
    ready: true,
  },
  {
    id: "kickoff",
    pieceSlug: "kickoff",
    scope: "project-piece",
    label: "Kickoff",
    palette: "brand", // lo ve el cliente
    ready: true,
    ctxSections: ["cronograma", "procesos"],
  },
  {
    id: "tech-requirements",
    pieceSlug: "tech-requirements",
    scope: "project-piece",
    label: "Requerimiento técnico",
    palette: "brand", // se comparte con el desarrollador y con el cliente
    ready: true,
  },
  {
    id: "diagnosis",
    pieceSlug: "diagnosis",
    scope: "project-piece",
    // Marca A PROPÓSITO aunque hoy no se publique: es de cara al cliente y la vía de
    // entrega es la sesión en vivo y este export (ver el header de DiagnosticoWorkspace).
    label: "Diagnóstico",
    palette: "brand",
    ready: true,
  },
  {
    id: "planning",
    pieceSlug: "planning",
    scope: "project-piece",
    label: "Planificación",
    palette: "internal",
    ready: true,
  },
  {
    id: "implementation",
    pieceSlug: "implementation",
    scope: "project-piece",
    label: "Implementación",
    palette: "internal",
    ready: true,
  },
  {
    id: "exploration",
    pieceSlug: "exploration",
    scope: "project-piece",
    label: "Exploración",
    palette: "internal", // documento INTERNO: no existe superficie externa, por diseño
    ready: true,
  },
  {
    id: "timeline",
    pieceSlug: "timeline",
    scope: "project-piece",
    label: "Cronograma",
    // De cara al CLIENTE: el mismo contenido ya se le entrega en /external/cronograma.
    palette: "brand",
    ready: true,
    // TODO su contenido es ctx-driven: el canvas de Cronograma no tiene ni una CanvasSection
    // (`lib/canvas/canvas-defs.ts` lo declara con `sections: []`), y eso es a propósito —
    // la fuente única es ProjectTimeline. La portada la sintetiza el cargador.
    ctxSections: ["cronograma"],
  },
  /* Los tipos de artefacto nuevos (docs/artefactos-plan.md, 2026-10-29): no son una pieza, así que no hay «el de
     siempre» que cargar por slug — todas sus filas son copias, y se imprimen siempre con `canvasId`. El id es el del tipo (lib/artefactos/tipos.ts). Sin `canvasId`, el cargador responde que no hay
     documento. */
  {
    id: "adoption-plan",
    pieceSlug: null,
    scope: "project-piece",
    label: "Plan de adopción",
    palette: "brand", // lo ve el cliente
    ready: true,
  },
  {
    id: "integration",
    pieceSlug: null,
    scope: "project-piece",
    label: "Requerimiento técnico",
    palette: "brand", // se comparte con el cliente y con quien integra
    ready: true,
  },
  {
    id: "roadmap",
    pieceSlug: null,
    scope: "project-piece",
    label: "Hoja de ruta",
    palette: "brand", // lo ve el cliente
    ready: true,
  },
  /* Una COPIA del diseño de la integración en un proyecto (4 dic): con id propio, porque «integration-design» es el de la
     empresa y autoriza por la empresa. Las dos vistas, una detrás de la otra. */
  {
    id: "project-integration-design",
    pieceSlug: null,
    scope: "project-piece",
    label: "Diseño de la integración",
    palette: "brand", // lo ve el cliente y quien integra
    ready: true,
  },
  /* Los documentos de la EMPRESA (2026-12-04): el id de la URL es el del canvas. El diseño de la integración sale con sus
     dos vistas, una detrás de la otra; el diagnóstico de la empresa salió gratis con el mismo camino. */
  {
    id: "integration-design",
    pieceSlug: null,
    scope: "company-document",
    label: "Diseño de la integración",
    palette: "brand", // lo ve el cliente y quien integra
    ready: true,
    slugDeLaEmpresa: "integration-design",
  },
  {
    id: "company-diagnosis",
    pieceSlug: null,
    scope: "company-document",
    label: "Diagnóstico",
    palette: "brand", // como el diagnóstico de un proyecto
    ready: true,
    slugDeLaEmpresa: "diagnosis",
  },
  {
    id: "role",
    pieceSlug: null, // vive en RoleProfile.content, no en CanvasBlock
    scope: "role",
    label: "Perfil de puesto",
    palette: "brand",
    ready: true,
  },
];

/* Los índices solo llevan los tipos PRENDIDOS: un tipo a medio migrar no debe resolver ni
   por URL ni por botón. Que la lista completa siga visible arriba es la documentación. */
const LISTOS = PRINT_DOC_TYPES.filter((t) => t.ready);
const POR_ID = new Map(LISTOS.map((t) => [t.id, t]));
const POR_SLUG = new Map(LISTOS.filter((t) => t.pieceSlug).map((t) => [t.pieceSlug!, t]));

/** `null` para un tipo que no existe o no está prendido — el caller responde 404 ANTES de
 *  tocar la base. */
export function printDocType(id: string | null | undefined): PrintDocType | null {
  return id ? (POR_ID.get(id) ?? null) : null;
}

/** El PDF de un documento de la EMPRESA de esa pieza, o null si no tiene. Lo consulta su editor. */
export function printDocDeLaEmpresa(slug: string | null | undefined): PrintDocType | null {
  return slug ? (LISTOS.find((t) => t.scope === "company-document" && t.slugDeLaEmpresa === slug) ?? null) : null;
}

/**
 * El tipo de impresión de una COPIA de un tipo de artefacto, y al revés: el requerimiento técnico y el diseño de la
 * integración imprimen sus copias con un id propio (`integration` tiene todas sus secciones; `integration-design` es el de
 * la empresa). Los demás, con el id del tipo.
 */
const IMPRESION_DE_LA_COPIA: Readonly<Record<string, string>> = {
  "tech-requirements": "integration",
  "integration-design": "project-integration-design",
};
export function impresionDeLaCopia(tipo: string | null | undefined): string | null {
  return tipo ? (IMPRESION_DE_LA_COPIA[tipo] ?? tipo) : null;
}
export function tipoQueImprimeLaCopia(impresion: string): string {
  return Object.entries(IMPRESION_DE_LA_COPIA).find(([, i]) => i === impresion)?.[0] ?? impresion;
}

/** ¿Esta pieza tiene PDF propio, o va por el camino genérico? Lo consulta el botón. */
export function printDocForPiece(slug: string | null | undefined): PrintDocType | null {
  return slug ? (POR_SLUG.get(slug) ?? null) : null;
}
