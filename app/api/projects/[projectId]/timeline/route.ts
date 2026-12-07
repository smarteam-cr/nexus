/**
 * /api/projects/[projectId]/timeline
 *
 * Endpoints del cronograma estructurado del proyecto (Fase 2 módulo externo;
 * extendido en D.1 con tareas anidadas + tipo de actividad).
 *
 *   GET    → estado actual del cronograma (o { exists: false } si no hay)
 *   PUT    → bulk edit: crea/edita/borra fases — y sus tareas — en una transacción
 *   DELETE → borra todo el cronograma (cascade borra phases y tasks)
 *
 * Todos guarded con guardAccessToProject. El acceso es interno (CSE) —
 * el cliente externo NUNCA toca este endpoint; su vista sale del chokepoint
 * lib/external/kickoff-view.ts (gated por detailConfirmedAt).
 *
 * Patrón de PUT bulk: el frontend manda el array completo de phases con cada
 * edición. Las phases con `id` que matchea existente → UPDATE (source pasa de
 * AGENT a MODIFIED si lo era). Phases existentes que no aparecen en el body
 * → DELETE. Phases del body sin `id` → CREATE con source=HUMAN.
 *
 * D.1 — tareas anidadas: cada phase puede traer `tasks`.
 *   - `tasks === undefined` → NO tocar las tareas de esa fase (backward compat:
 *     el payload del editor pre-D.1 no borra nada; anti-carrera con el Gantt).
 *   - `tasks: []` → borrar todas las tareas de la fase.
 *   - Diff por tarea: id→UPDATE (flip AGENT→MODIFIED SOLO si cambió contenido;
 *     el mismo cambio limpia needsValidation — humano revisó), ausente→DELETE,
 *     sin id→CREATE (source=HUMAN, status=PENDING).
 *   - El `status` NO viaja por acá: solo por PATCH /timeline/tasks/[taskId]
 *     (PUT = estructura, PATCH = operación).
 *
 * Auditoría del deshacer (2026-10-05, lib/timeline/guardado-del-cronograma.ts):
 *   - Un id (de fase o de tarea) que YA NO EXISTE en el cronograma se RECREA, con el `respaldo`
 *     de la pantalla (estado, origen); la respuesta trae `recreadas` (viejo → nuevo). Es lo que
 *     manda deshacer un borrado después del autoguardado. Antes era un 400 que trababa todo.
 *   - Con `version` (la de la foto), si el cronograma cambió desde entonces → 409 CRONOGRAMA_CAMBIO.
 *   - `borradas`: lo que la persona borró a mano se borra aunque esté protegido (solo el
 *     autoguardado, con permiso de borrar).
 *
 * Si no existía cronograma y llega un PUT, se crea sobre la marcha
 * (lastEditedByHuman = now, todas las phases nacen como HUMAN).
 */
import { NextRequest, NextResponse } from "next/server";
import * as Sentry from "@sentry/nextjs";
import { guardAccessToProject, guardTimelineEdit, guardTimelineDelete } from "@/lib/auth/api-guards";
import { prisma } from "@/lib/db/prisma";
import { withDbRetry } from "@/lib/db/retry";
import { getKickoffSessionDate } from "@/lib/sessions/project-sessions";
import { countDeliverySessionsByPhase, nombresDeFasesSolapadas } from "@/lib/timeline/delivery-sessions";
import { Prisma } from "@prisma/client";
import type {
  TimelinePhaseSource,
  TimelineActivityType,
  TimelineTaskStatus,
  TimelineChangeKind,
  TaskParty,
  TimelineTaskType,
} from "@prisma/client";

// Validador + tipos del body del PUT. Lo que acuerda el chat del cronograma lo arma
// la pantalla con este mismo shape (el aplicador de operaciones de CronogramaCanvas)
// y lo manda por este PUT: aplicarlo es un PUT normal. «Pedir cambio con IA» (su
// ruta propia) se retiró en E4.
import { validateTimelinePayload, type PutBody } from "@/lib/timeline/validate";
import { huellasEnMovimiento, idsBorrablesPorOmision } from "@/lib/timeline/rescate-progreso";
import { partitionByValidation } from "@/lib/timeline/particularidad-state";
// Eventos crudos para el watchdog de Éxito del cliente. El PUT los acumula
// mientras camina su propio diff y los emite DESPUÉS de la tx (best-effort):
// la tx ya sufrió P2028 contra el pooler — no se engorda con más writes.
import { emitTimelineEventsSafe, diffFields, type DraftEvent } from "@/lib/cs/timeline-events";
import { projectedEnd, describeEndShift, fmtFull } from "@/lib/timeline/weeks";
import { mensajeDeLaPropuestaAbierta } from "@/lib/timeline/borrador";
import { leerEstadoDeLasTareas, type EstadoDeLasTareasDelBorrador } from "@/lib/timeline/borrador-del-detalle";
import { leerAutoriaDeLasPropuestas } from "@/lib/timeline/leer-autoria";
import type { AutoriaDeLaPropuesta } from "@/lib/timeline/autoria-de-la-propuesta";
import { leerReferenciasDeLaPropuesta } from "@/lib/timeline/leer-referencias";
import type { ReferenciasDeLaPropuesta } from "@/lib/timeline/referencias-de-la-propuesta";
import { loadProjectSummaryDesdeArbol } from "@/lib/portfolio/load";
import type { ProjectSummary } from "@/lib/portfolio/summary";
import { limitesDeLaFila, type LimitesDelCronograma } from "@/lib/timeline/limites";
import { SELECT_LIMITES, conSemanaCeroDelPipeline } from "@/lib/timeline/limites-servidor";
import { semanasQueCaben } from "@/lib/timeline/weeks";
import { publicadoConTareas } from "@/lib/timeline/foto-publicada";
import { publicacionDelArbol, type PublicacionDelCronograma } from "@/lib/timeline/cambios-sin-publicar";
// Auditoría del deshacer (2026-10-05): la versión de la foto (T2), recrear lo borrado (T1) y el borrado
// explícito de la persona (T5). Puro, con sus tests en lib/timeline/guardado-del-cronograma.test.ts.
import {
  CODIGO_CRONOGRAMA_CAMBIO,
  MENSAJE_CRONOGRAMA_CAMBIO,
  datosParaRecrearFase,
  datosParaRecrearTarea,
  fotoVieja,
  honrarBorradas,
  huellasDeLasRecreadas,
  leerBorradas,
  leerVersionBase,
  queHacerConLaTarea,
  versionDelCronograma,
  type IdsRecreados,
} from "@/lib/timeline/guardado-del-cronograma";

// Normaliza un string de fecha entrante al MISMO ISO que produce el lado DB
// (Date.toISOString()). El validador acepta cualquier formato parseable: comparar
// el string crudo generaba updates no-op y eventos MOVED espurios hacia el watchdog.
const isoDate = (v: string | null | undefined): string | null => {
  if (!v) return null;
  const t = Date.parse(v);
  return Number.isNaN(t) ? v : new Date(t).toISOString();
};

// ── Helpers de respuesta ─────────────────────────────────────────────────────

interface TimelineTaskResponse {
  id: string;
  title: string;
  weekIndex: number;
  order: number;
  status: TimelineTaskStatus;
  notes: string | null;
  needsValidation: boolean;
  source: TimelinePhaseSource;
}

// D.2 — borrador de avance que propone el agente (no es status real; el CSE confirma).
export interface PendingProgress {
  currentPhaseId: string | null;
  asOfSessionId: string | null;
  reasoning: string;
  /** D-12: cuándo se generó el borrador (ISO). Ausente en los anteriores al 2026-09-04. */
  generatedAt?: string | null;
  phases: Array<{ id: string; done: boolean }>;
  tasks: Array<{ id: string; done: boolean }>;
}

// Borrador de una particularidad propuesta por el agente (el CSE acepta por-ítem en el banner).
export interface PendingParticularidad {
  kind: string;
  party: string;
  title: string;
  detail: string | null;
  weeksImpact: number | null;
  /** Fecha ISO de la sesión del hecho (occurredAt de la particularidad). null = default now(). */
  occurredAt: string | null;
  /** Cita interna que respalda el hecho. NUNCA cruza al cliente (fail-closed en el chokepoint). */
  sourceQuote: string | null;
  /** Huella estable del hecho: si ya hay una particularidad con esta huella, el apply la ACTUALIZA. */
  fingerprint?: string | null;
  phaseId: string | null;
}

/** Una particularidad tal como la ve el CSE (interna: incluye sourceQuote y la autoría).
 *  El mismo shape sirve para las CONFIRMADAS y para las SUGERIDAS — lo que las separa es
 *  en qué lista del payload viajan, no sus campos. */
export interface ParticularidadDTO {
  id: string;
  kind: string;
  party: string;
  title: string;
  detail: string | null;
  sourceQuote: string | null; // cita interna para el CSE — NO cruza al cliente
  weeksImpact: number | null;
  visibleExternal: boolean;
  source: string;
  needsValidation: boolean;
  createdByEmail: string | null;
  phaseId: string | null;
  occurredAt: string;
  convertedTaskId?: string | null;
}

interface TimelineResponse {
  exists: true;
  /** T2 (auditoría del deshacer, 2026-10-05): la VERSIÓN de lo que el PUT escribe (fases, tareas, arranque y
   *  cierre fijado). La pantalla la devuelve en su autoguardado; si el cronograma cambió desde esa versión, el
   *  PUT responde 409 en vez de pisar con una foto vieja. Ver lib/timeline/guardado-del-cronograma.ts. */
  version: string;
  /** Señales del proyecto (avance, atrasos, alcance vs lo vendido, alarmas de etapa, estancamiento).
   *  Alimenta el panel "Qué hacer acá" — antes solo existía en la vista de cartera, así que el canvas
   *  no podía consumirlas y el CSE armaba el estado del proyecto de memoria. */
  summary: ProjectSummary | null;
  anchorStartDate: string | null;
  /** Tanda K — cierre fijado a mano por el CSE. null = seguir el proyectado (derivado en el
   *  cliente vía `displayedEnd`; este endpoint solo persiste/devuelve el override crudo). */
  closeDateOverride: string | null;
  /** Los límites acordados (fecha límite y duración vendida), lo que propuso la IA y quién confirmó
   *  (2026-10-02, lib/timeline/limites.ts). La revisión contra el plan la hace la pantalla. */
  limites: LimitesDelCronograma;
  lastEditedByHuman: string | null;
  generatedByAgentRunId: string | null;
  detailConfirmedAt: string | null;
  /** D.1.5 — flag de publicación de la superficie externa del cronograma (vive
   *  en Project). El preview interno del kickoff lo espeja para ser fiel. */
  timelinePublishedAt: string | null;
  /** ¿El cronograma se publicó AL MENOS UNA VEZ? (ProjectTimeline.publishedSnapshot != null).
   *  Persiste aunque se despublique → distingue 1ra publicación (sin modal de motivo, #3) de
   *  re-publicación, y bloquea "Generar cronograma" sobre un cronograma ya vivo (#2). */
  hasPublishedOnce: boolean;
  /** Publicado Y con tareas en la foto que ve el cliente (lib/timeline/foto-publicada.ts). Sin esto, «Generar
   *  cronograma» se ofrece aunque esté publicado (Total Finco, 2 dic 2026). */
  publicadoConTareas: boolean;
  /** ¿El cliente ve la versión al día? Comparando el CONTENIDO (la foto publicada contra lo que congelaría «Publicar»),
   *  no fechas: lo decide la línea de arriba del cronograma y su botón (lib/timeline/cambios-sin-publicar.ts, 7 dic). */
  publicacion: PublicacionDelCronograma;
  /**
   * Las particularidades que el cliente REALMENTE está leyendo hoy — las del `publishedSnapshot`
   * congelado, NO las que tienen `visibleExternal` en vivo.
   *
   * Son tres números distintos y confundirlos es el defecto que esto cierra: el CSE marcaba tres
   * desviaciones como visibles, no publicaba, y la pantalla le decía "El cliente lee: …" sobre algo
   * que el cliente todavía no había visto. `visibleExternal` es lo que leerá al «Subir»; esto es lo
   * que lee ahora. Vacío = nunca se publicó, o se publicó antes de que existieran.
   */
  publicadas: Array<{
    kind: string;
    title: string;
    weeksImpact: number | null;
    party: string;
    phaseId: string | null;
    occurredAt: string;
    /** El texto que lee el cliente: corregirlo también es algo por publicar (`pendiente-de-subir.ts`). */
    detail: string | null;
    /** Ausente en los snapshots viejos = abierta (ver `pendiente-de-subir.ts`). */
    estado?: string | null;
  }>;
  /** Fecha de la sesión de kickoff del proyecto (ISO) o null. Solo informativo: la UI
   *  la ofrece como sugerencia del anchor cuando difiere del actual. */
  kickoffSessionDate: string | null;
  /** Propuesta pendiente de re-generación del agente (re-run con timeline ya existente).
   *  Shape del PUT (fases id-aware, sin `tasks`); null = sin propuesta. El canvas la
   *  muestra como vista previa aplicable. Se limpia al aplicar (PUT) o descartar (DELETE). */
  pendingProposal: PutBody | null;
  pendingProposalRunId: string | null;
  /** E2a: el estado de las TAREAS del borrador (el paso 2 de «Regenerar todo»), deducido de su
   *  corrida: «armando» (con la fase que reporta), «faltan», «fallo» (con su motivo) o «listas».
   *  null = no hay un borrador que espere tareas. Solo se lee. */
  tareasDelBorrador: EstadoDeLasTareasDelBorrador | null;
  /** E2b P7: de dónde viene la propuesta guardada, quién la dejó y cuándo (la corrida del token).
   *  null = no hay propuesta. La barra lo dice en su línea de origen. */
  autoriaDeLaPropuesta: AutoriaDeLaPropuesta | null;
  /** L4 (2026-09-26): contra qué se compara la propuesta abierta —lo último que se subió al cliente, el último
   *  handoff (aproximado) y con qué material se armó— para el mensaje de arriba del Gantt. Solo con un borrador-v1
   *  guardado; si no (o si falla la lectura), null. Lo arma lib/timeline/leer-referencias.ts. */
  referenciasDeLaPropuesta: ReferenciasDeLaPropuesta | null;
  // D.2 — borrador de avance (separado de pendingProposal; no es status real).
  pendingProgress: PendingProgress | null;
  pendingProgressRunId: string | null;
  // Borrador de PARTICULARIDADES propuestas por el agente (separado de pendingProgress; apply propio).
  pendingParticularidades: PendingParticularidad[] | null;
  pendingParticularidadesRunId: string | null;
  // Particularidades CONFIRMADAS (desviaciones curadas) — el CSE ve todas (visibles y ocultas),
  // con la marca visibleExternal para saber cuáles cruzan al cliente. Orden por occurredAt desc.
  // NO incluye las sugeridas: esas viajan en `sugerencias` (ver la partición en loadTimeline).
  particularidades: ParticularidadDTO[];
  /**
   * SUGERENCIAS pendientes: propuestas (needsValidation=true) que alguien —típicamente el equipo
   * técnico desde el canvas Desarrollo— mandó al CSE. NO son desviaciones todavía: no suman al
   * corrimiento, no salen al cliente y no cuentan en ningún resumen hasta que el CSE aprueba.
   */
  sugerencias: ParticularidadDTO[];
  phases: Array<{
    id: string;
    name: string;
    order: number;
    durationWeeks: number;
    /** Inicio explícito (offset 0-based). null = contigua tras la anterior. Habilita paralelo/solape. */
    startWeek: number | null;
    sessionCount: number | null;
    /** Sesiones de entrega (CSE/dev + cliente) ejecutadas en la ventana de la fase.
     *  Calculado en lectura (no persistido). number en fases ya iniciadas; null en
     *  futuras o si no hay anchorStartDate → la UI cae al estimado `sessionCount`. */
    actualSessionCount: number | null;
    /** Nombres de las fases con las que ésta comparte semanas. Vacío = ventana propia.
     *  Con solape, `actualSessionCount` cuenta las MISMAS reuniones en las dos —
     *  correcto por fase, engañoso si alguien las suma. La UI lo dice en el tooltip. */
    solapaCon: string[];
    notes: string | null;
    activityType: TimelineActivityType | null;
    source: TimelinePhaseSource;
    status: TimelineTaskStatus;
    needsValidation: boolean;
    tasks: TimelineTaskResponse[];
  }>;
}

/**
 * Lee las particularidades del snapshot congelado — lo que el cliente tiene delante AHORA.
 *
 * Tolerante a propósito: hay snapshots publicados antes de que las particularidades existieran, y
 * otros con el shape viejo. Cualquier cosa que no parsee se ignora en silencio en vez de romper el
 * cronograma entero; el peor caso es que el CSE vea "0 comunicadas", que es el default seguro.
 */
function readPublishedParticularidades(snapshot: unknown): TimelineResponse["publicadas"] {
  const raw = (snapshot as { particularidades?: unknown } | null)?.particularidades;
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((p) => {
    const o = p as Record<string, unknown>;
    if (typeof o?.kind !== "string" || typeof o?.title !== "string") return [];
    return [{
      kind: o.kind,
      title: o.title,
      weeksImpact: typeof o.weeksImpact === "number" ? o.weeksImpact : null,
      party: typeof o.party === "string" ? o.party : "SIN_ATRIBUIR",
      phaseId: typeof o.phaseId === "string" ? o.phaseId : null,
      occurredAt: typeof o.occurredAt === "string" ? o.occurredAt : "",
      detail: typeof o.detail === "string" ? o.detail : null,
      // Los snapshots anteriores al 2026-08-16 no lo traen; `undefined` se lee como ABIERTA en
      // `pendiente-de-subir.ts`, que es lo que evita que TODO proyecto publicado amanezca
      // diciendo «falta subir» el día del deploy.
      estado: typeof o.estado === "string" ? o.estado : null,
    }];
  });
}

/** C-17: quita `actualStart`/`actualEnd` — el select los trae para el summary, no para el cable. */
function sinFechasReales<T extends { actualStart: unknown; actualEnd: unknown }>(x: T): Omit<T, "actualStart" | "actualEnd"> {
  const copia = { ...x } as Record<string, unknown>;
  delete copia.actualStart;
  delete copia.actualEnd;
  return copia as Omit<T, "actualStart" | "actualEnd">;
}

async function loadTimeline(projectId: string): Promise<TimelineResponse | { exists: false }> {
  const tl = await prisma.projectTimeline.findUnique({
    where: { projectId },
    select: {
      anchorStartDate: true,
      closeDateOverride: true,
      ...SELECT_LIMITES,
      lastEditedByHuman: true,
      generatedByAgentRunId: true,
      detailConfirmedAt: true,
      pendingProposal: true,
      pendingProposalRunId: true,
      pendingProgress: true,
      pendingProgressRunId: true,
      pendingParticularidades: true,
      pendingParticularidadesRunId: true,
      publishedSnapshot: true,
      // Viaja con la foto: para comparar lo que el cliente ve contra lo que vería (la publicación, abajo).
      paginaDelCliente: true,
      project: { select: { timelinePublishedAt: true, status: true, healthStatusOverride: true, hubspotPipelineId: true } },
      // C-17 (2026-09-04): lo que el summary del panel «Qué hacer acá» necesita y este select no
      // traía (más las fechas reales de fases y tareas, abajo). Antes `loadProjectSummary` volvía
      // a leer fases y tareas ENTERAS para conseguirlo: dos veces el árbol por cada GET.
      baselines: { where: { isActive: true }, take: 1, select: { snapshot: true, firmness: true } },
      changes: { where: { kind: "PROGRESS" }, orderBy: { createdAt: "desc" }, take: 1, select: { createdAt: true } },
      particularidades: {
        orderBy: { occurredAt: "desc" },
        select: {
          id: true,
          kind: true,
          party: true,
          title: true,
          detail: true,
          sourceQuote: true,
          weeksImpact: true,
          visibleExternal: true,
          source: true,
          needsValidation: true,
          createdByEmail: true, // quién sugirió (se muestra al CSE al revisar)
          phaseId: true,
          occurredAt: true,
          // El link a la tarea que persigue el hecho: decide en qué grupo cae la fila.
          convertedTaskId: true,
          // ¿Sigue vigente? Decide si la fila pide acción; sus semanas cuentan igual.
          estado: true,
          resueltaEn: true,
          resueltaPor: true,
          resueltaNota: true,
        },
      },
      phases: {
        orderBy: { order: "asc" },
        select: {
          id: true,
          name: true,
          order: true,
          durationWeeks: true,
          startWeek: true,
          sessionCount: true,
          notes: true,
          activityType: true,
          source: true,
          status: true,
          needsValidation: true,
          // 2026-11-19 (plan general): solo para el respaldo de deshacer; el PUT no lo escribe en una fase que existe.
          loopNumero: true,
          actualStart: true, // C-17: para el summary; no viaja al cable (sinFechasReales)
          actualEnd: true,
          tasks: {
            orderBy: [{ weekIndex: "asc" }, { order: "asc" }],
            select: {
              id: true,
              title: true,
              weekIndex: true,
              order: true,
              status: true,
              notes: true,
              needsValidation: true,
              source: true,
              statusSource: true,
              statusChangedByEmail: true,
              statusChangedAt: true,
              party: true,
              type: true,
              startDateOverride: true,
              dueDateOverride: true,
              actualStart: true, // C-17: para el summary; no viaja al cable
              actualEnd: true,
              // 2026-11-18: las horas que puso el detalle, para comparar contra las horas vendidas (lib/timeline/limites.ts).
              horasEstimadas: true,
              // 2026-11-19: cuántas semanas dura la tarea (null = una). Se edita en el detalle de la tarea y
              // manda ni las toca; se editan por .../tasks/[taskId]/campos.
              semanas: true,
            },
          },
        },
      },
    },
  });
  // Por `projectId`: siempre tiene proyecto (un cronograma de plan no tiene, DECISIONS «El plan general es un objeto…»).
  if (!tl?.project) return { exists: false };
  const proyecto = tl.project;
  // El summary alimenta el panel "Qué hacer acá". Va en try/catch a propósito: es contexto de apoyo,
  // y si falla no puede tumbar el cronograma en sí.
  const [kickoffDate, summary, referenciasDeLaPropuesta] = await Promise.all([
    getKickoffSessionDate(projectId),
    // C-17: el summary sale del árbol que ya se leyó arriba; el único viaje extra es el ciclo de vida.
    loadProjectSummaryDesdeArbol(projectId, {
      status: proyecto.status,
      healthStatusOverride: proyecto.healthStatusOverride,
      timeline: tl,
    }).catch(() => null),
    /* L4: contra qué se compara la propuesta (solo con un borrador-v1). También es contexto de apoyo: si falla,
       el mensaje dice menos, pero el cronograma carga. El handoff va con caché por token (una lectura por propuesta). */
    leerReferenciasDeLaPropuesta({
      projectId,
      guardado: tl.pendingProposal,
      token: tl.pendingProposalRunId,
      publishedSnapshot: tl.publishedSnapshot,
      publicadoEn: proyecto.timelinePublishedAt,
    }).catch(() => null),
  ]);
  // Sesiones de entrega reales por fase (calculado, no persistido). null por fase
  // = futura o sin anchor → la UI usa el estimado `sessionCount`.
  const deliveryByPhase = await countDeliverySessionsByPhase({
    projectId,
    anchorStartDate: tl.anchorStartDate,
    phases: tl.phases.map((p) => ({ id: p.id, durationWeeks: p.durationWeeks, startWeek: p.startWeek })),
  });
  const solapes = nombresDeFasesSolapadas(tl.phases);
  // Al cable van los mismos campos de siempre: las fechas reales que trajo el select son del summary.
  const phases = tl.phases.map((p) => ({
    ...sinFechasReales(p),
    tasks: p.tasks.map(sinFechasReales),
    actualSessionCount: deliveryByPhase?.get(p.id) ?? null,
    solapaCon: solapes.get(p.id) ?? [],
  }));
  return {
    exists: true,
    // T2: con lo MISMO que lee el PUT para compararla (las fases y tareas de la base, el arranque y el cierre).
    version: versionDelCronograma({
      anchorStartDate: tl.anchorStartDate,
      closeDateOverride: tl.closeDateOverride,
      phases: tl.phases,
    }),
    summary,
    anchorStartDate: tl.anchorStartDate?.toISOString() ?? null,
    closeDateOverride: tl.closeDateOverride?.toISOString() ?? null,
    limites: limitesDeLaFila({ ...tl, conSemanaCero: conSemanaCeroDelPipeline(proyecto.hubspotPipelineId) }),
    lastEditedByHuman: tl.lastEditedByHuman?.toISOString() ?? null,
    generatedByAgentRunId: tl.generatedByAgentRunId,
    detailConfirmedAt: tl.detailConfirmedAt?.toISOString() ?? null,
    timelinePublishedAt: proyecto.timelinePublishedAt?.toISOString() ?? null,
    hasPublishedOnce: tl.publishedSnapshot != null,
    publicadoConTareas: publicadoConTareas(tl.publishedSnapshot),
    publicacion: publicacionDelArbol(tl, proyecto.timelinePublishedAt),
    publicadas: readPublishedParticularidades(tl.publishedSnapshot),
    kickoffSessionDate: kickoffDate?.toISOString() ?? null,
    pendingProposal: (tl.pendingProposal as PutBody | null) ?? null,
    pendingProposalRunId: tl.pendingProposalRunId,
    tareasDelBorrador: await leerEstadoDeLasTareas(tl.pendingProposal),
    autoriaDeLaPropuesta:
      (await leerAutoriaDeLasPropuestas([{ token: tl.pendingProposalRunId, guardado: tl.pendingProposal }]))[0] ?? null,
    referenciasDeLaPropuesta,
    pendingProgress: (tl.pendingProgress as PendingProgress | null) ?? null,
    pendingProgressRunId: tl.pendingProgressRunId,
    pendingParticularidades: (tl.pendingParticularidades as PendingParticularidad[] | null) ?? null,
    pendingParticularidadesRunId: tl.pendingParticularidadesRunId,
    // PARTICIÓN por `needsValidation` (regla única en lib/timeline/particularidad-state).
    // Una SUGERENCIA todavía NO es una desviación real: si viajara junto a las confirmadas
    // sumaría su `weeksImpact` al corrimiento y se leería como un hecho registrado — el bug
    // de "13 semanas mostradas, 8 reales". Va en una lista APARTE que la UI pinta como
    // propuestas a revisar.
    ...(() => {
      const { confirmadas, sugerencias } = partitionByValidation(tl.particularidades);
      const iso = (pt: (typeof tl.particularidades)[number]) => ({
        ...pt,
        occurredAt: pt.occurredAt.toISOString(),
      });
      return { particularidades: confirmadas.map(iso), sugerencias: sugerencias.map(iso) };
    })(),
    phases,
  };
}

// ── GET ──────────────────────────────────────────────────────────────────────

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ projectId: string }> },
) {
  const { projectId } = await params;
  const guard = await guardAccessToProject(projectId);
  if (guard instanceof NextResponse) return guard;

  try {
    // Retry ante presión transitoria del pool → un pico breve se auto-cura en vez de 500ear.
    const result = await withDbRetry(() => loadTimeline(projectId));
    return NextResponse.json(result);
  } catch (e) {
    // Antes: un throw acá salía como 500 CRUDO (no-JSON) y el front reventaba en res.json() con un
    // mensaje mudo. Ahora devuelve JSON estructurado (+ log/Sentry) → el cliente muestra error claro.
    console.error(`[api] GET /api/projects/${projectId}/timeline:`, e);
    Sentry.captureException(e instanceof Error ? e : new Error(String(e)));
    return NextResponse.json(
      { error: "INTERNAL_ERROR", message: "No se pudo cargar el cronograma. Reintentá en un momento." },
      { status: 500 },
    );
  }
}

// ── PUT (bulk edit con diff de fases y tareas) ───────────────────────────────

export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ projectId: string }> },
) {
  const { projectId } = await params;
  const guard = await guardTimelineEdit(projectId);
  if (guard instanceof NextResponse) return guard;

  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return NextResponse.json({ error: "JSON inválido" }, { status: 400 });
  }

  const validation = validateTimelinePayload(raw);
  if (!validation.valid || !validation.parsed) {
    return NextResponse.json(
      { error: "Body inválido", details: validation.errors },
      { status: 400 },
    );
  }
  const { anchorStartDate, closeDateOverride, phases: incomingPhases } = validation.parsed;

  // #4 — razón del cambio, con un snapshot del estado resultante (TimelineChange) para
  // que D.3 compare lo vendido contra lo real. Los AUTO-GUARDADOS del cronograma mandan
  // skipAudit:true → no exigen razón ni escriben TimelineChange (serían decenas de filas
  // con razón genérica que nadie lee; el audit que importa queda en el "Subir" y en la IA).
  // Los caminos que SÍ auditan (aplicar propuesta IA, crear 1ra fase) mandan razón.
  const rawObj = (raw ?? {}) as Record<string, unknown>;
  const skipAudit = rawObj.skipAudit === true;
  const reason = typeof rawObj.reason === "string" ? rawObj.reason.trim() : "";
  const changeKind: TimelineChangeKind = rawObj.kind === "AI_ASSIST" ? "AI_ASSIST" : "MANUAL";
  const changeInstruction =
    typeof rawObj.instruction === "string" && rawObj.instruction.trim()
      ? rawObj.instruction.trim()
      : null;
  /* La corrida del modificador que produjo esta propuesta, si vino de ahí. Cerrarle el desenlace
     es lo único que convierte «cuántas propuestas se generaron» en «cuántas se usaron» — la
     pregunta que decide si al modificador le hace falta un chat encima o solo más contexto. */
  const assistRunId =
    typeof rawObj.assistRunId === "string" && rawObj.assistRunId.trim()
      ? rawObj.assistRunId.trim()
      : null;
  if (!reason && !skipAudit) {
    return NextResponse.json(
      { error: "Falta la razón del cambio (obligatoria)." },
      { status: 400 },
    );
  }
  /* ⛔ T2 (auditoría del deshacer, 2026-10-05): la versión en la que se basó la foto que llega. El autoguardado de
     la pantalla la manda; si el cronograma cambió desde entonces (lo escribió el servidor, otra pestaña u otra
     persona), la foto es VIEJA y aplicarla borraría en cascada lo que ella no tenía: 409, sin escribir. Sin
     versión (los demás llamadores) no se compara, como hasta hoy. */
  const versionBase = leerVersionBase(rawObj);
  /* T5: lo que la persona borró A MANO (el «Eliminar tarea» del cajón) se borra aunque `isKept` lo proteja: si
     no, una tarea escrita a mano reaparecía. Solo en el autoguardado y con el permiso de borrar del cronograma
     (`honrarBorradas`): ni el chat (AI_ASSIST) ni una regeneración pueden usarlo. */
  const borradasPedidas = changeKind === "MANUAL" ? leerBorradas(rawObj) : [];
  const puedeBorrar =
    borradasPedidas.length > 0 && !((await guardTimelineDelete(projectId)) instanceof NextResponse);
  const borradasAMano = new Set(honrarBorradas(changeKind, puedeBorrar) ? borradasPedidas : []);
  /* T1: lo que se recreó porque su id ya no existía (viejo → nuevo). Viaja en la respuesta: la pantalla adopta
     los ids nuevos, o el guardado siguiente volvería a recrearlo. */
  const fasesRecreadas: Record<string, string> = {};
  const tareasRecreadas: Record<string, string> = {};

  const now = new Date();
  const anchorDate = anchorStartDate ? new Date(anchorStartDate) : null;
  /* Tanda K — closeDateOverride SÍ distingue "no vino" (undefined → no tocar la columna) de
     "vino explícito" (incl. null → volver al proyectado). El Gantt del CSE siempre lo declara
     (ver buildPutBody en CronogramaCanvas), así que en el uso normal esto nunca queda undefined;
     la rama existe para que un caller futuro que no conozca el campo no lo borre por omisión. */
  const closeOverrideProvided = closeDateOverride !== undefined;
  const closeOverrideDate = closeDateOverride ? new Date(closeDateOverride) : null;
  let timelineId = ""; // #4 — capturado dentro de la tx para registrar el cambio después
  const draftEvents: DraftEvent[] = []; // eventos crudos del watchdog (se emiten post-tx)
  /* Tareas que hubo que correr porque su fase se acortó. Viajan en la respuesta: el silencio
     acá es cómo se juntaron 34 tareas fuera de rango sin que nadie se enterara. */
  const avisosDeReubicacion: string[] = [];
  /* La fecha de arranque es el ÚNICO campo que un auto-guardado audita (ver el bloque #6). */
  let anchorRealmenteCambio = false;
  let anchorPrevioISO: string | null = null;

  // Transacción: upsert del timeline + diff de phases + diff de tasks por phase
  try {
    await prisma.$transaction(async (tx) => {
      /* ⛔ UN GUARDADO CON MOTIVO YA NO BORRA LA PROPUESTA ABIERTA EN SILENCIO (E1 del borrador del
         cronograma, 2026-09-24). Antes, un PUT con motivo (aplicar lo del modificador o lo acordado
         en el chat) limpiaba `pendingProposal` sin preguntar: las sugerencias del handoff o de las
         reuniones se perdían a mitad de la revisión, y la única guarda vivía en la pantalla. Ahora
         responde 409 y no escribe nada; el autoguardado (skipAudit) sigue igual: editar a mano con
         una propuesta abierta está permitido, y lo que choque lo excluye la revisión. */
      if (!skipAudit) {
        /* Revisión de E4 (#5c): el texto depende de lo guardado. Lo que no se sabe leer no se aplica: se
           descarta en su línea, y el 409 no dice «aplícala». */
        const abierta = await tx.projectTimeline.findFirst({
          where: { projectId, pendingProposal: { not: Prisma.DbNull } },
          select: { pendingProposal: true },
        });
        if (abierta) {
          throw Object.assign(new Error(mensajeDeLaPropuestaAbierta(abierta.pendingProposal)), { statusCode: 409 });
        }
      }
      // Anchor previo (solo para detectar ANCHOR_CHANGED — select trivial por PK).
      // T2: también el cierre fijado, para calcular la versión de lo que había (`versionDelCronograma`).
      const prevTl = await tx.projectTimeline.findUnique({
        where: { projectId },
        select: { anchorStartDate: true, closeDateOverride: true },
      });
      // 1. Upsert del timeline
      const tl = await tx.projectTimeline.upsert({
        where: { projectId },
        create: {
          projectId,
          anchorStartDate: anchorDate,
          closeDateOverride: closeOverrideDate,
          lastEditedByHuman: now,
          // generatedByAgentRunId queda null — cronograma creado a mano sin agente
        },
        update: {
          anchorStartDate: anchorDate,
          ...(closeOverrideProvided ? { closeDateOverride: closeOverrideDate } : {}),
          lastEditedByHuman: now,
          // `pendingProposal` NO se toca acá: con una propuesta abierta, el guardado con motivo
          // ya salió con 409 (arriba) y el autoguardado nunca la borró. Se resuelve solo en la
          // barra de revisión (POST /timeline/borrador/aplicar) o con «Descartar».
        },
        select: { id: true },
      });
      timelineId = tl.id; // #4 — para registrar el TimelineChange tras la transacción

      // ANCHOR_CHANGED: solo si el timeline ya existía y la fecha de arranque cambió.
      if (prevTl && (prevTl.anchorStartDate?.getTime() ?? null) !== (anchorDate?.getTime() ?? null)) {
        anchorRealmenteCambio = true;
        anchorPrevioISO = prevTl.anchorStartDate?.toISOString() ?? null;
        draftEvents.push({
          entityType: "TIMELINE",
          entityId: tl.id,
          label: "Fecha de arranque",
          action: "ANCHOR_CHANGED",
          before: { anchorStartDate: prevTl.anchorStartDate?.toISOString() ?? null },
          after: { anchorStartDate: anchorDate?.toISOString() ?? null },
        });
      }

      // 2. Phases existentes en DB (con sus tasks para el diff anidado).
      // Se seleccionan TODOS los campos editables para detectar no-ops: el PUT
      // manda siempre el árbol completo, y escribir filas sin cambios saturaba
      // la transacción contra el pooler remoto (P2028 a los 5s con ~30 tareas).
      const existingPhases = await tx.timelinePhase.findMany({
        where: { timelineId: tl.id },
        select: {
          id: true,
          name: true,
          order: true,
          durationWeeks: true,
          startWeek: true,
          sessionCount: true,
          notes: true,
          activityType: true,
          source: true,
          tasks: {
            select: {
              id: true,
              title: true,
              weekIndex: true,
              order: true,
              notes: true,
              source: true,
              // ⚠ `status` NO estaba en este select hasta el 2026-08-18, y por eso el PUT no podía
              // proteger aunque hubiera querido: borraba por omisión sin poder saber qué estaba
              // hecho. Lo lee `idsBorrablesPorOmision`.
              status: true,
              party: true,
              type: true,
              startDateOverride: true,
              dueDateOverride: true,
              semanas: true,
            },
          },
        },
      });
      /* ⛔ T2 · UNA FOTO VIEJA NO PISA (auditoría del deshacer, 2026-10-05). Ctrl+Z después de que el SERVIDOR
         escribió (aplicar lo del chat, el avance, una propuesta…) restauraba una foto de antes y el autoguardado la
         mandaba entera: las fases que esa foto no tenía se borraban en cascada (abajo no se protegen fases). Si la
         versión de lo que hay no es la de la foto, 409 y la transacción no escribe nada (el upsert de arriba se
         deshace con ella).
         Se compara DESPUÉS del upsert a propósito: el upsert toma el candado de la fila del cronograma, así que dos
         guardados a la vez se ordenan y el segundo ve las fases que escribió el primero. */
      if (versionBase !== null) {
        const versionActual = versionDelCronograma({
          anchorStartDate: prevTl?.anchorStartDate ?? null,
          closeDateOverride: prevTl?.closeDateOverride ?? null,
          phases: existingPhases,
        });
        if (fotoVieja(versionBase, versionActual)) {
          throw Object.assign(new Error(MENSAJE_CRONOGRAMA_CAMBIO), { statusCode: 409, code: CODIGO_CRONOGRAMA_CAMBIO });
        }
      }
      const existingById = new Map(existingPhases.map((p) => [p.id, p]));
      const incomingIds = new Set(
        incomingPhases.filter((p) => p.id).map((p) => p.id as string),
      );
      // T1: en qué fase está HOY cada tarea del cronograma. Un id que no aparece acá ya no existe: se recrea.
      const faseDeCadaTarea = new Map<string, string>();
      for (const ep of existingPhases) for (const et of ep.tasks) faseDeCadaTarea.set(et.id, ep.id);
      // Se calcula UNA vez sobre el body entero, no por fase: una tarea que se mueve sale de una
      // fase y entra en otra, así que mirar solo la fase de origen no la encontraría.
      // T1: volver a su fase con el id viejo (deshacer «Tarea movida» después del autoguardado) también es
      // moverse: la copia que quedó en la fase destino se puede borrar (si no, quedaría duplicada).
      const huellasDeTareasEnMovimiento = new Set([
        ...huellasEnMovimiento(incomingPhases),
        ...huellasDeLasRecreadas(incomingPhases, faseDeCadaTarea),
      ]);

      // 3. DELETE: phases en DB que no aparecen en el body (cascade borra tasks).
      // NB: el "no borrar" del CSE se aplica en la UI (sin botones de borrar fase/tarea);
      // acá NO se bloquea porque un MOVE entre fases borra-del-origen + crea-en-destino, y
      // bloquearlo duplicaría la tarea. El nuke del cronograma entero (DELETE) sí está gateado.
      const idsToDelete = existingPhases
        .filter((p) => !incomingIds.has(p.id))
        .map((p) => p.id);
      if (idsToDelete.length > 0) {
        await tx.timelinePhase.deleteMany({
          where: { id: { in: idsToDelete } },
        });
        for (const pid of idsToDelete) {
          const prev = existingById.get(pid);
          draftEvents.push({
            entityType: "PHASE",
            entityId: pid,
            label: prev?.name ?? "(fase)",
            action: "DELETED",
            before: { order: prev?.order, durationWeeks: prev?.durationWeeks, tasks: prev?.tasks.length ?? 0 },
          });
        }
      }

      // Tareas nuevas de TODAS las fases — se insertan en un solo createMany
      // al final (cada create individual era un round trip más al pooler).
      const tasksToCreate: {
        phaseId: string;
        title: string;
        weekIndex: number;
        order: number;
        notes: string | null;
        party: TaskParty | null;
        type: TimelineTaskType | null;
        startDateOverride: Date | null;
        dueDateOverride: Date | null;
        semanas: number | null;
        source: TimelinePhaseSource;
        status: TimelineTaskStatus;
        needsValidation: boolean;
      }[] = [];

      // 4. UPDATE + CREATE de phases (y diff de tasks donde venga el array)
      for (const p of incomingPhases) {
        const existing = p.id ? existingById.get(p.id) : undefined;

        let phaseId: string;
        if (p.id && existing) {
          // UPDATE solo si algo cambió — un no-op no escribe ni flipea source
          // (guardar solo el anchor ya no marca MODIFIED a todas las fases).
          const phaseChanged =
            existing.name !== p.name ||
            existing.order !== p.order ||
            existing.durationWeeks !== p.durationWeeks ||
            (p.startWeek !== undefined && (existing.startWeek ?? null) !== (p.startWeek ?? null)) ||
            (existing.sessionCount ?? null) !== (p.sessionCount ?? null) ||
            (existing.notes ?? null) !== (p.notes ?? null) ||
            // undefined = "sin cambio" en el body (Prisma también lo ignora)
            (p.activityType !== undefined && existing.activityType !== p.activityType);
          if (phaseChanged) {
            // source AGENT → MODIFIED si fue editado por humano
            const newSource: TimelinePhaseSource =
              existing.source === "AGENT" ? "MODIFIED" : existing.source;
            await tx.timelinePhase.update({
              where: { id: p.id },
              data: {
                name: p.name,
                order: p.order,
                durationWeeks: p.durationWeeks,
                startWeek: p.startWeek, // undefined = sin cambio (Prisma lo ignora)
                sessionCount: p.sessionCount,
                notes: p.notes,
                activityType: p.activityType,
                source: newSource,
                needsValidation: false, // humano revisó la fase → se limpia el flag "estimada"
              },
            });
            // Evento del watchdog: diff MATERIAL (notes = cosmético, se ignora).
            // MOVED si cambió el timing (duración/inicio/orden); EDITED el resto.
            const d = diffFields(
              {
                name: existing.name,
                order: existing.order,
                durationWeeks: existing.durationWeeks,
                startWeek: existing.startWeek ?? null,
                sessionCount: existing.sessionCount ?? null,
                activityType: existing.activityType ?? null,
              },
              {
                name: p.name,
                order: p.order,
                durationWeeks: p.durationWeeks,
                startWeek: p.startWeek !== undefined ? (p.startWeek ?? null) : (existing.startWeek ?? null),
                sessionCount: p.sessionCount ?? null,
                activityType: p.activityType !== undefined ? p.activityType : (existing.activityType ?? null),
              },
            );
            if (d) {
              const moved = ["durationWeeks", "startWeek", "order"].some((k) => k in d.after);
              draftEvents.push({
                entityType: "PHASE",
                entityId: p.id,
                label: p.name,
                action: moved ? "MOVED" : "EDITED",
                before: d.before,
                after: d.after,
              });
            }
          }
          phaseId = p.id;
        } else {
          // CREATE: phase nueva, source=HUMAN.
          /* T1: con un id que ya no existe (se borró y la persona lo deshizo) vuelve con su estado y su origen
             (el `respaldo` de la pantalla), y la respuesta dice qué id nuevo tomó. */
          const recreada = p.id ? datosParaRecrearFase(p.respaldo) : null;
          const created = await tx.timelinePhase.create({
            data: {
              timelineId: tl.id,
              name: p.name,
              order: p.order,
              durationWeeks: p.durationWeeks,
              startWeek: p.startWeek ?? null,
              sessionCount: p.sessionCount,
              notes: p.notes,
              activityType: p.activityType ?? null,
              source: recreada?.source ?? "HUMAN",
              ...(recreada ? { status: recreada.status, loopNumero: recreada.loopNumero } : {}),
            },
            select: { id: true },
          });
          phaseId = created.id;
          if (p.id) fasesRecreadas[p.id] = created.id;
          draftEvents.push({
            entityType: "PHASE",
            entityId: created.id,
            label: p.name,
            action: "CREATED",
            after: { order: p.order, durationWeeks: p.durationWeeks, startWeek: p.startWeek ?? null },
          });
        }

        /* ── ACORTAR UNA FASE NO PUEDE DEJAR SUS TAREAS EN UNA SEMANA QUE NO EXISTE ────────────
           ⭐ LA CAUSA RAÍZ, medida el 2026-08-20: **34 tareas en 7 fases de 5 proyectos** están
           guardadas en una semana ≥ durationWeeks. Multiquimica tiene 10 tareas en una fase de
           UNA semana.

           El mecanismo es este `continue` de abajo: `tasks` es opcional en el contrato del PUT
           («undefined = no tocar»), y el VALIDADOR solo mira las tareas que vienen EN el payload.
           Así que un cuerpo que solo acorta `durationWeeks` pasa limpio y deja las tareas
           existentes fuera de rango, sin error y sin aviso.

           El daño no es cosmético: el modificador de IA devuelve el cronograma COMPLETO, así que
           copia fielmente esas semanas inválidas y su propuesta se rechaza entera. O sea que esos
           5 proyectos **no podían usar «Pedir cambio con IA» en absoluto** — 231 s y $0,29 de
           modelo quemados por intento, con un mensaje que nadie puede accionar.

           Se acomodan a la última semana que existe, que es el mismo criterio de
           `repararPropuesta` y de `rescate-progreso`. ⚠ Y se REPORTA: si una fase de 2 semanas
           tuvo que absorber tareas de la 4, capaz lo que hace falta es más fase, no menos tarea. */
        if (p.tasks === undefined && p.id && existing && p.durationWeeks < existing.durationWeeks) {
          const reubicadas = await tx.timelineTask.updateMany({
            where: { phaseId, weekIndex: { gte: p.durationWeeks } },
            data: { weekIndex: p.durationWeeks - 1 },
          });
          if (reubicadas.count > 0) {
            avisosDeReubicacion.push(
              `«${p.name}» pasó a ${p.durationWeeks} ${p.durationWeeks === 1 ? "semana" : "semanas"} y ` +
                `${reubicadas.count === 1 ? "1 tarea quedaba" : `${reubicadas.count} tareas quedaban`} ` +
                `más allá: ${reubicadas.count === 1 ? "se movió" : "se movieron"} a la última semana.`,
            );
          }
        }

        // ── Diff de tasks (solo si el body trae el array; undefined = no tocar) ──
        if (p.tasks === undefined) continue;

        const existingTasks = existing?.tasks ?? [];
        const existingTaskById = new Map(existingTasks.map((t) => [t.id, t]));
        const incomingTaskIds = new Set(
          p.tasks.filter((t) => t.id).map((t) => t.id as string),
        );

        // DELETE: tasks de la fase que no aparecen en el body — SALVO las que tienen trabajo
        // encima (DONE/en curso/cargadas a mano). Ver `idsBorrablesPorOmision`: la protección es
        // del CAMINO DE ESCRITURA, no de un llamador. Una protegida sí se borra cuando su título
        // viaja sin id (se está MOVIENDO de fase, y mover es borrar-en-origen + crear-en-destino).
        // T5: lo que la persona borró a mano (`borradasAMano`) se borra aunque esté protegido.
        const taskIdsToDelete = idsBorrablesPorOmision(
          existingTasks,
          incomingTaskIds,
          huellasDeTareasEnMovimiento,
          borradasAMano,
        );
        if (taskIdsToDelete.length > 0) {
          await tx.timelineTask.deleteMany({ where: { id: { in: taskIdsToDelete } } });
          for (const tid of taskIdsToDelete) {
            const prev = existingTaskById.get(tid);
            draftEvents.push({
              entityType: "TASK",
              entityId: tid,
              label: prev?.title ?? "(tarea)",
              action: "DELETED",
              before: { weekIndex: prev?.weekIndex, party: prev?.party ?? null, type: prev?.type ?? null },
            });
          }
        }

        for (const t of p.tasks) {
          const existingTask = t.id ? existingTaskById.get(t.id) : undefined;
          /* ⛔ T1 (auditoría del deshacer, 2026-10-05): un id que no es de esta fase YA NO es un 400 que traba el
             guardado. Deshacer un borrado (o una fase borrada, o una tarea movida) después del autoguardado manda
             el id de una fila que ya no existe: se RECREA con lo que la pantalla sabe (`respaldo`). Antes el 400
             volvía con cada edición siguiente y todo lo editado después se perdía al recargar.
             Solo un id que existe en OTRA fase sigue siendo un error (el PUT no mueve por id), con un texto claro. */
          const destino = queHacerConLaTarea(t.id, existingTaskById, faseDeCadaTarea);
          if (destino === "de-otra-fase") {
            throw Object.assign(
              new Error(`La tarea «${t.title}» está en otra fase del cronograma: recarga para ver dónde quedó.`),
              { statusCode: 400 },
            );
          }
          if (destino === "recrear" && t.id) {
            const r = datosParaRecrearTarea(t.respaldo, changeKind === "AI_ASSIST" ? "MODIFIED" : "HUMAN");
            const recreada = await tx.timelineTask.create({
              data: {
                phaseId,
                title: t.title,
                weekIndex: t.weekIndex,
                order: t.order,
                notes: t.notes ?? null,
                party: t.party ?? null,
                type: t.type ?? null,
                startDateOverride: t.startDateOverride ? new Date(t.startDateOverride) : null,
                dueDateOverride: t.dueDateOverride ? new Date(t.dueDateOverride) : null,
                // Recrear (también moverla de fase) conserva cuánto dura, recortado a lo que cabe.
                semanas: semanasQueCaben(t.semanas, t.weekIndex, p.durationWeeks),
                ...r,
              },
              select: { id: true },
            });
            tareasRecreadas[t.id] = recreada.id;
            draftEvents.push({
              entityType: "TASK",
              entityId: recreada.id,
              label: t.title,
              action: "CREATED",
              after: { weekIndex: t.weekIndex, party: t.party ?? null, type: t.type ?? null, recreadaDe: t.id },
            });
            continue;
          }
          if (t.id && existingTask) {
            // UPDATE solo si cambió contenido — el flip AGENT→MODIFIED y la
            // limpieza de needsValidation acompañan al cambio (humano revisó).
            const contentChanged =
              existingTask.title !== t.title ||
              existingTask.weekIndex !== t.weekIndex ||
              existingTask.order !== t.order ||
              (existingTask.notes ?? null) !== (t.notes ?? null) ||
              (t.party !== undefined && (existingTask.party ?? null) !== (t.party ?? null)) ||
              (t.type !== undefined && (existingTask.type ?? null) !== (t.type ?? null)) ||
              (t.startDateOverride !== undefined && (existingTask.startDateOverride?.toISOString() ?? null) !== isoDate(t.startDateOverride)) ||
              (t.dueDateOverride !== undefined && (existingTask.dueDateOverride?.toISOString() ?? null) !== isoDate(t.dueDateOverride)) ||
              (t.semanas !== undefined && (existingTask.semanas ?? null) !== semanasQueCaben(t.semanas, t.weekIndex, p.durationWeeks));
            if (contentChanged) {
              await tx.timelineTask.update({
                where: { id: t.id },
                data: {
                  title: t.title,
                  weekIndex: t.weekIndex,
                  order: t.order,
                  notes: t.notes ?? null,
                  party: t.party, // undefined = sin cambio (Prisma lo ignora)
                  type: t.type, // undefined = sin cambio
                  // #4 — override de fechas por tarea (undefined = sin cambio; null = volver a derivada).
                  startDateOverride: t.startDateOverride !== undefined ? (t.startDateOverride ? new Date(t.startDateOverride) : null) : undefined,
                  dueDateOverride: t.dueDateOverride !== undefined ? (t.dueDateOverride ? new Date(t.dueDateOverride) : null) : undefined,
                  // Cuántas semanas dura (undefined = sin cambio), recortado a lo que cabe en la fase.
                  semanas: t.semanas !== undefined ? semanasQueCaben(t.semanas, t.weekIndex, p.durationWeeks) : undefined,
                  source: existingTask.source === "AGENT" ? "MODIFIED" : existingTask.source,
                  needsValidation: false, // humano revisó el contenido
                },
              });
              // Evento del watchdog: diff MATERIAL (order intra-semana y notes =
              // cosméticos, se ignoran). MOVED si cambió semana/fechas; EDITED el resto.
              const d = diffFields(
                {
                  title: existingTask.title,
                  weekIndex: existingTask.weekIndex,
                  party: existingTask.party ?? null,
                  type: existingTask.type ?? null,
                  startDateOverride: existingTask.startDateOverride?.toISOString() ?? null,
                  dueDateOverride: existingTask.dueDateOverride?.toISOString() ?? null,
                  semanas: existingTask.semanas ?? null,
                },
                {
                  title: t.title,
                  weekIndex: t.weekIndex,
                  party: t.party !== undefined ? (t.party ?? null) : (existingTask.party ?? null),
                  type: t.type !== undefined ? (t.type ?? null) : (existingTask.type ?? null),
                  startDateOverride:
                    t.startDateOverride !== undefined
                      ? isoDate(t.startDateOverride)
                      : (existingTask.startDateOverride?.toISOString() ?? null),
                  dueDateOverride:
                    t.dueDateOverride !== undefined
                      ? isoDate(t.dueDateOverride)
                      : (existingTask.dueDateOverride?.toISOString() ?? null),
                  semanas: t.semanas !== undefined ? semanasQueCaben(t.semanas, t.weekIndex, p.durationWeeks) : (existingTask.semanas ?? null),
                },
              );
              if (d) {
                const moved = ["weekIndex", "startDateOverride", "dueDateOverride", "semanas"].some((k) => k in d.after);
                draftEvents.push({
                  entityType: "TASK",
                  entityId: t.id,
                  label: t.title,
                  action: moved ? "MOVED" : "EDITED",
                  before: d.before,
                  after: d.after,
                });
              }
            }
          } else {
            // CREATE: task nueva del CSE — se acumula para un único createMany
            tasksToCreate.push({
              phaseId,
              title: t.title,
              weekIndex: t.weekIndex,
              order: t.order,
              notes: t.notes ?? null,
              party: t.party ?? null,
              type: t.type ?? null,
              startDateOverride: t.startDateOverride ? new Date(t.startDateOverride) : null,
              dueDateOverride: t.dueDateOverride ? new Date(t.dueDateOverride) : null,
              // Una tarea que cruza de fase llega sin id y conserva cuánto dura, recortado a lo que cabe.
              semanas: semanasQueCaben(t.semanas, t.weekIndex, p.durationWeeks),
              /**
               * ⛔ QUIÉN LA CREÓ, y hasta hoy siempre decía «una persona».
               *
               * Elías, 2026-08-21: *«me dijo que Revisión conjunta está cargada a mano, pero esa
               * tarea la creó el chat»*. Tenía razón y el daño es doble:
               *
               * 1. El chat le AFIRMA al CSE algo falso sobre la procedencia.
               * 2. `isKept` protege lo `HUMAN`, así que el chat no podía borrar ni mover lo que
               *    él mismo acababa de crear — y al intentarlo avisaba que «pierde ese estado».
               *
               * `MODIFIED` es el valor honesto para este camino: el contenido lo escribió la IA,
               * pero lo dictó una persona en una conversación. No es `AGENT` —que es lo que el
               * agente infiere solo— ni `HUMAN` —que es alguien tecleando en el Gantt—.
               *
               * ⚠ Y no queda desprotegida por accidente: `isKept` cubre igual todo lo que tenga
               * estado distinto de PENDING. Lo que se recupera es que el chat pueda deshacer lo
               * que hizo, que es lo que se le pide todo el tiempo.
               */
              source: changeKind === "AI_ASSIST" ? "MODIFIED" : "HUMAN",
              status: "PENDING",
              needsValidation: false,
            });
            // Evento del watchdog (sin entityId: createMany no devuelve ids; el
            // label + weekIndex alcanzan para el triage).
            draftEvents.push({
              entityType: "TASK",
              label: t.title,
              action: "CREATED",
              after: { weekIndex: t.weekIndex, party: t.party ?? null, type: t.type ?? null },
            });
          }
        }
      }

      // 5. CREATE batcheado: un solo round trip para todas las tareas nuevas
      if (tasksToCreate.length > 0) {
        await tx.timelineTask.createMany({ data: tasksToCreate });
      }
    },
    // Red de seguridad: un re-armado grande (p.ej. aplicar una propuesta de la
    // IA que toca todas las tareas) sigue siendo secuencial sobre un pooler
    // remoto — los 5000ms default del interactive transaction quedan cortos.
    { maxWait: 10000, timeout: 30000 });
  } catch (err) {
    const status = (err as { statusCode?: number })?.statusCode;
    if (status === 400) {
      return NextResponse.json({ error: (err as Error).message }, { status: 400 });
    }
    if (status === 409) {
      // T2: la foto vieja tiene su propio código (la pantalla deja de reintentar y ofrece recargar).
      if ((err as { code?: unknown }).code === CODIGO_CRONOGRAMA_CAMBIO) {
        return NextResponse.json({ error: (err as Error).message, code: CODIGO_CRONOGRAMA_CAMBIO }, { status: 409 });
      }
      // `error` lleva el texto: es lo que la pantalla y el chat muestran tal cual.
      return NextResponse.json({ error: (err as Error).message, code: "PROPUESTA_ABIERTA" }, { status: 409 });
    }
    throw err;
  }

  // Eventos crudos del watchdog — DESPUÉS de la tx, best-effort (perder un evento
  // es aceptable; alargar la tx no). Incluye los guardados skipAudit (auto-guardados:
  // son ediciones reales del CSE) y el apply de propuesta IA (source distinto).
  if (draftEvents.length > 0) {
    const proj = await prisma.project.findUnique({
      where: { id: projectId },
      select: { clientId: true },
    });
    if (proj) {
      await emitTimelineEventsSafe(
        prisma,
        {
          projectId,
          clientId: proj.clientId,
          timelineId,
          actorEmail: guard.user.email ?? null,
          source: changeKind === "AI_ASSIST" ? "AI_ASSIST_APPLY" : "UI_PUT",
        },
        draftEvents,
      );
    }
  }

  // 5. Re-cargar el estado final
  const updated = await loadTimeline(projectId);

  /* ── LA EXCEPCIÓN ANGOSTA DEL AUTOSAVE (Tanda J) ────────────────────────────
     El autosave NO audita, y está bien: decenas de filas con razón genérica que nadie lee son
     peores que ninguna. Pero la fecha de arranque no es una tecla — es un clic en un
     calendario, y es el único campo que (i) redefine TODAS las fechas del proyecto, (ii) se
     copia a la fecha de facturación del servicio y dispara ARRANQUE_CAMBIADO en cobranza, y
     (iii) es el input del cierre proyectado. Son un puñado de filas por vida de proyecto y sin
     ellas el movimiento más consecuente del cronograma no deja rastro.
     Sin riesgo de duplicar: el reintento del autosave manda el mismo ancla y la condición de
     arriba solo dispara cuando cambió de verdad. */
  if (skipAudit && anchorRealmenteCambio && timelineId && "exists" in updated && updated.exists) {
    try {
      const fases = updated.phases.map((p) => ({
        durationWeeks: p.durationWeeks,
        startWeek: p.startWeek,
      }));
      const antes = projectedEnd(anchorPrevioISO, fases);
      const despues = projectedEnd(updated.anchorStartDate ?? null, fases);
      const corrimiento = describeEndShift(antes, despues);
      /* ⚠ Las fechas del ARRANQUE salen del ancla, NO de `projectedEnd` (auditoría de la Tanda
         J): `.label` es el CIERRE proyectado, así que rotularlo «Fecha de arranque» imprimía el
         mismo par de fechas dos veces bajo dos nombres distintos y el arranque real no aparecía
         en ninguna parte. Esta razón es el único rastro legible del cambio y la cartera la pinta
         como el porqué del proyecto. */
      const arranqueAntes = anchorPrevioISO ? fmtFull(anchorPrevioISO) : "sin fecha";
      const arranqueDespues = updated.anchorStartDate
        ? fmtFull(new Date(updated.anchorStartDate).toISOString())
        : "sin fecha";
      await prisma.timelineChange.create({
        data: {
          timelineId,
          reason:
            `Fecha de arranque cambiada en el Gantt: ${arranqueAntes} → ${arranqueDespues}.` +
            (corrimiento ? ` ${corrimiento}` : ""),
          kind: "MANUAL",
          instruction: null,
          changedByEmail: guard.user.email ?? null,
          snapshot: { anchorStartDate: updated.anchorStartDate } as Prisma.InputJsonValue,
        },
      });
    } catch (e) {
      console.error("[timeline PUT] audit del ancla (autosave) falló:", e instanceof Error ? e.message : e);
    }
  }

  // 6. #4 — registrar el cambio con su razón + snapshot del estado resultante.
  // El snapshot (estado canónico tras aplicar) deja a D.3 comparar lo "vendido"
  // (primer snapshot) contra lo "real" (último) y explicar los desvíos con su motivo.
  // skipAudit (auto-guardados) NO escribe: el audit vive en el "Subir" y en la IA.
  if (!skipAudit && timelineId && "exists" in updated && updated.exists) {
    await prisma.timelineChange.create({
      data: {
        timelineId,
        reason,
        kind: changeKind,
        instruction: changeInstruction,
        changedByEmail: guard.user.email ?? null,
        snapshot: {
          anchorStartDate: updated.anchorStartDate,
          phases: updated.phases.map((p) => ({
            id: p.id,
            name: p.name,
            order: p.order,
            durationWeeks: p.durationWeeks,
            startWeek: p.startWeek,
            sessionCount: p.sessionCount,
            activityType: p.activityType,
            status: p.status,
            tasks: p.tasks.map((t) => ({
              id: t.id,
              title: t.title,
              weekIndex: t.weekIndex,
              order: t.order,
              status: t.status,
            })),
          })),
        } as Prisma.InputJsonValue,
      },
    });
  }

  /* 7. El desenlace de la propuesta del modificador: aplicada. Se marca acá y no en el front
     porque acá es donde la escritura REALMENTE ocurrió. Una corrida que se queda en `propuesta`
     es una que nadie usó — y esa resta es la medición entera.
     Best-effort a propósito: el cronograma ya se guardó; no puede fallar por la telemetría. */
  if (assistRunId) {
    await prisma.agentRun
      .update({
        where: { id: assistRunId },
        data: {
          output: JSON.stringify({
            desenlace: "aplicada",
            aplicadaEn: new Date().toISOString(),
            aplicadaPor: guard.user.email ?? null,
          }),
        },
      })
      .catch((e) => {
        console.error("[timeline] no se pudo cerrar el desenlace del assist:", e instanceof Error ? e.message : e);
      });
  }

  /* ⚠ Los avisos van EN LA RESPUESTA, no en un log: acortar una fase mueve tareas de semana, y
     eso cambia fechas que el cliente puede estar mirando. Un `console.warn` es exactamente cómo
     esto pasó desapercibido hasta juntar 34 tareas fuera de rango. */
  /* T1: los ids nuevos de lo recreado, para que la pantalla los adopte (por id, nunca por posición). */
  const recreadas: IdsRecreados | null =
    Object.keys(fasesRecreadas).length > 0 || Object.keys(tareasRecreadas).length > 0
      ? { fases: fasesRecreadas, tareas: tareasRecreadas }
      : null;
  return NextResponse.json({
    ...updated,
    ...(avisosDeReubicacion.length > 0 ? { avisos: avisosDeReubicacion } : {}),
    ...(recreadas ? { recreadas } : {}),
  });
}

// ── DELETE (cascade borra todas las phases y tasks) ──────────────────────────

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ projectId: string }> },
) {
  const { projectId } = await params;
  const guard = await guardTimelineDelete(projectId);
  if (guard instanceof NextResponse) return guard;

  const existing = await prisma.projectTimeline.findUnique({
    where: { projectId },
    select: { id: true, project: { select: { clientId: true } } },
  });
  if (!existing) {
    return NextResponse.json({ deleted: false, reason: "no_timeline" }, { status: 404 });
  }

  await prisma.projectTimeline.delete({
    where: { projectId },
  });

  // Evento crudo del watchdog: borrar el cronograma ENTERO es exactamente el tipo
  // de acción que la líder de CS debe poder ver (best-effort; timelineId queda
  // como string — el evento sobrevive al borrado).
  await emitTimelineEventsSafe(
    prisma,
    {
      projectId,
      clientId: guard.clientId,
      timelineId: existing.id,
      actorEmail: guard.user.email ?? null,
      source: "UI_PATCH",
    },
    [{ entityType: "TIMELINE", entityId: existing.id, label: "Cronograma", action: "TIMELINE_DELETED" }],
  );

  return NextResponse.json({ deleted: true });
}
