"use client";

/**
 * components/canvas/CronogramaCanvas.tsx
 *
 * Canvas "Cronograma" (D.1): el GANTT es la única vista — la edición pasa EN
 * el cronograma, no en pestañas:
 *
 *   - Tareas: título/nota/semana/agregar/eliminar inline en el Gantt expandido
 *     (dirty + "Guardar" → PUT bulk con diff server-side). El ESTADO se togglea
 *     inmediato vía PATCH (optimista).
 *   - Cambios con IA: el CHAT del cronograma (💬, o el «IA» de una fase) acuerda
 *     operaciones que se leen antes de aplicar; sin propuesta abierta van al PUT
 *     normal, con una van a la propuesta. E4 (2026-09): se retiró «Pedir cambio
 *     con IA», que reescribía el cronograma entero en una vista previa en memoria.
 *   - La nota de una fase (la que lee el cliente) solo la cambia el chat
 *     (`fase.nota`); nombre, semanas, arranque y orden también se editan a mano
 *     en el Gantt.
 *
 * Generación inicial del detalle: agente "agent-timeline-detail" vía
 * POST /api/clients/[clientId]/analyze. Confirmación (gate de la vista
 * cliente): POST/DELETE /timeline/confirm-detail. Regeneración («Regenerar todo»
 * o «Regenerar» de una fase): deja UNA propuesta guardada que se revisa arriba del
 * Gantt (lib/timeline/borrador.ts) — aplicar nunca toca lo que tiene avance ni lo
 * escrito a mano.
 *
 * Render INTERNO (tema oscuro del panel de canvas), no el design system del Kickoff.
 */

import VeloDeGeneracion from "@/components/canvas/VeloDeGeneracion";
import { useState, useEffect, useCallback, useRef, useMemo } from "react";
import {
  plural,
  computePhaseRanges,
  currentWeekIndex,
  projectedEnd,
  describeEndShift,
} from "@/lib/timeline/weeks";
import { createPortal } from "react-dom";
import ChatDelAsistente, {
  ID_DEL_CAJON,
  type AcuerdoDelChat,
  type ResultadoDeAplicar,
} from "@/components/asistente/ChatDelAsistente";
import { ChatDeSeccionDisponible, ChatDeSeccionProvider } from "@/components/asistente/chat-de-seccion";
import {
  abiertoTrasTocarElChat,
  accionesDeLaApertura,
  anotarEnLaEspera,
  debeAbrirseElChat,
  esCampoDeEscritura,
  ESPERA_DE_UN_CAMPO,
  faltaParaQueTermineElGesto,
  faltaParaReintentarPorElCampo,
  gestoEnCurso,
  leerApertura,
  motivoParaPosponer,
  recordarApertura,
  avisoDelChat,
  divisoriaDelChat,
  ejemplosDelResumen,
  estadoParaElChat,
  seVuelveADecidir,
  type EntradaDeLaApertura,
  type EntradaDelChat,
  type EventoDeLaEspera,
  type GestoEnElGantt,
  type MotivoDePosposicion,
} from "@/lib/timeline/apertura-del-chat";
import {
  ACUERDO_DE_OTRA_VERSION,
  claseDeAcuerdo,
  motivoParaElAcuerdo,
  NOTA_AVANCE_REEVALUANDOSE,
  textoDeLosRechazos,
} from "@/lib/asistente/textos-del-acuerdo";
import { grupoDeParticularidad } from "@/lib/timeline/particularidad-to-task";
import { useToast } from "@/components/ui/Toast";
import { useUndo, useUndoScope } from "@/components/ui/UndoProvider";
/* Auditoría del deshacer (2026-10-05): lo que decide el autoguardado y el deshacer del cronograma, puro y con sus
   pruebas (lib/timeline/guardado-del-cronograma.test.ts). */
import {
  adoptarIdsRecreados,
  AVISO_DESHACER_VACIADO,
  borradasAMano,
  idsVigentes,
  idVigente,
  leerIdsRecreados,
  MENSAJE_CRONOGRAMA_CAMBIO,
  trasUnGuardadoFallido,
} from "@/lib/timeline/guardado-del-cronograma";
import { notifyAgentDone, maybeRequestPermission } from "@/lib/notifications/client";
import { useAgentRun } from "@/hooks/useAgentRun";
import CronogramaContextSection from "./CronogramaContextSection";
import PaginaDelClienteEnNexus from "./PaginaDelClienteEnNexus";
import TimelineGantt, { type GanttPhase, type GanttTask, type GanttTaskStatus, type GanttParticularidad, PARTY_META, PARTICULARIDAD_KIND_META, effParty } from "./TimelineGantt";
import ParticularidadEditModal, { type ParticularidadPatch } from "./ParticularidadEditModal";
import SugerenciasParticularidad, { type SugerenciaItem } from "./SugerenciasParticularidad";
import ParticularidadToTaskModal, { type ConvertPayload } from "./ParticularidadToTaskModal";
import TaskDetailDrawer from "./TaskDetailDrawer";
/* E4 (2026-09): se fueron el diálogo de «Pedir cambio con IA» y el diff por ítem de su vista previa (con
   su banner de aceptar/descartar): se retiró ese botón. Todo cambio con IA pasa por el chat. */
import { aplicarOperaciones, type FaseActual, type Operacion } from "@/lib/timeline/operaciones";
import PublishBar from "./PublishBar";
import { lineaDeLaPublicacion, type PublicacionDelCronograma } from "@/lib/timeline/cambios-sin-publicar";
import { useMe } from "@/hooks/useMe";
import CronogramaProgressButton from "@/components/clients/CronogramaProgressButton";
import { useWorkspace } from "@/components/clients/WorkspaceContext";
import { useHydrated } from "@/lib/hooks/useHydrated";
import { actionsFromSignals } from "@/lib/timeline/project-actions-input";
import ProjectActionsLine from "./ProjectActionsLine";
import RevisionDeLaPropuesta from "./RevisionDeLaPropuesta";
import LimitesDelCronograma from "./LimitesDelCronograma";
import { limitesVigentes, type LimitesDelCronograma as LimitesDelCronogramaData } from "@/lib/timeline/limites";
import { useBorradorDelCronograma } from "./useBorradorDelCronograma";
import { motivoDeLasCasillasSinGuardar, type ResultadoDeGuardarCasillas } from "@/lib/timeline/cola-de-casillas";
import { useRecalculoDeLasTareas } from "./useRecalculoDeLasTareas";
import {
  corridasDeLaPropuesta,
  pedirElRecalculo,
  puedeLanzarElRecalculo,
  tareasDelGet,
  type TareasDelBorradorEnPantalla,
} from "@/lib/timeline/recalculo-de-tareas";
import LineaDeLasTareas, { type TareasEnPantalla } from "./LineaDeLasTareas";
import {
  abiertoPara,
  AVISO_SUBIR_CON_PROPUESTA,
  CHAT_CON_EL_VACIO_FALLIDO,
  deDondeViene,
  desdeDeLaPropuesta,
  desenlaceDelSeguimiento,
  esBorradorV1,
  esperaEnCurso,
  estadoDelVacio,
  excluidosDelGuardado,
  juntarObservaciones,
  MENSAJE_PROPUESTA_ABIERTA,
  mensajeDeLaPropuestaAbierta,
  observacionesDeLaFranja,
  observacionesParaElPaso2,
  textoDelChipDeEspera,
  traeCambiosDeFases,
  versionDelBorrador,
  type EstadoDeLasTareas,
  type OperacionDeCasillas,
  type UnidadNumerada,
  type Vivo,
} from "@/lib/timeline/borrador";
import {
  atajoDelSiguiente,
  avanceQueSeCruza,
  cierreParaElGantt,
  fasesADesplegarAlEntrar,
  vistaEnLasFilas,
} from "@/lib/timeline/vista-de-la-propuesta";
import { fraseDeAutoria, leerAutoria, type AutoriaDeLaPropuesta } from "@/lib/timeline/autoria-de-la-propuesta";
import { mensajeDeLaPropuesta } from "@/lib/timeline/mensaje-de-la-propuesta";
import { explicacionEnPantalla } from "@/lib/timeline/explicacion-de-la-propuesta";
import type { ReferenciasDeLaPropuesta } from "@/lib/timeline/referencias-de-la-propuesta";
import { origenDePropuesta } from "@/lib/timeline/proposal-deltas";
import {
  ACUERDO_PARA_EL_VIGENTE,
  AVISO_PROPUESTA_PENDIENTE,
  pasoTrasEstructura,
  pasoTrasResolver,
  trasElDescarte,
  type RespuestaDeEstructura,
} from "@/lib/timeline/propuesta-de-estructura";
import ObservacionesDelPaso1 from "./ObservacionesDelPaso1";
import { targetFor, ANCHORS } from "@/lib/timeline/project-action-targets";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Modal } from "@/components/ui/Modal";
/* E2b (2026-09-25): se fue `PhaseRegenModal` (la curación de dos columnas de «Regenerar» de una fase).
   Esa propuesta se revisa en la barra de arriba del Gantt, como las demás. */
import {
  crearRelecturaAlVolver,
  decidirRefrescoTrasHandoff,
  debeReemplazarPropuesta,
  esLaMismaMasVieja,
} from "@/lib/timeline/refresco-tras-handoff";
/* E2a (2026-09-25): `AllPhasesRegenModal` ya no se monta. «Regenerar todo» deja UNA propuesta con
   fases y tareas que se revisa en la barra de arriba del Gantt (el archivo se borra en E2b). */
import type { ProjectSummary } from "@/lib/portfolio/summary";
import { CronogramaSkeleton } from "@/components/clients/skeletons";
import { Spinner } from "@/components/ui";
import {
  LOGO_SCALE_DEFAULT, LOGO_SCALE_MAX, LOGO_SCALE_MIN, LOGO_SCALE_STEP,
  logoHeightCalc, logoScaleStyle, resolveLogoScale,
} from "@/lib/ui/logo-scale";
import { ScaleSlider } from "@/components/ui/ScaleSlider";
import { usePopoverDismiss } from "@/components/ui/usePopoverDismiss";
import { diasSinConfirmar } from "@/lib/timeline/avance-sin-confirmar";
import { TOPE_INSTRUCCIONES_DEL_DOC } from "@/lib/business-cases/section-briefs";
import { BOTON_DE_HERRAMIENTA, BOTON_DE_HERRAMIENTA_ACTIVO } from "@/components/ui/sistema";
import PreguntaDeTiempo from "@/components/tiempos/PreguntaDeTiempo";
import PreguntasDelAvance from "@/components/tiempos/PreguntasDelAvance";
import type { PreguntaParaResponder } from "@/lib/tiempos/tipos";

/* ── E3 P5: LO QUE EL CRONOGRAMA LE CONTESTA AL CHAT (tuteo, cortos: se leen en el botón o en el hilo) ── */
const MOTIVO_SIN_APLICAR = "Espera: la propuesta se está aplicando o descartando.";
const MOTIVO_PROPUESTA_CAMBIO_DESDE_EL_ACUERDO = "La propuesta cambió desde que lo acordamos: pídemelo de nuevo.";
const MOTIVO_CRONOGRAMA_CAMBIO_DESDE_EL_ACUERDO = "El cronograma cambió desde que lo acordamos: pídemelo de nuevo.";
const MOTIVO_OTRA_PROPUESTA = "Llegó otra propuesta del cronograma: revísala.";
const MOTIVO_NO_SE_DESCARTO = "No se pudo descartar la propuesta: vuelve a intentar.";
/* Revisión de E3 (#24): los motivos del BOTÓN del chat, y la regla que elige uno, viven en
   lib/asistente/textos-del-acuerdo.ts (`MOTIVOS_DEL_CHAT`, `motivoParaElAcuerdo`), donde su tabla los corre. */

interface TaskDraft {
  id?: string;
  title: string;
  weekIndex: number;
  notes: string | null;
  status: GanttTaskStatus;
  needsValidation: boolean;
  source?: string;
  statusSource?: string;
  statusChangedByEmail?: string | null;
  statusChangedAt?: string | null;
  party?: "CLIENTE" | "SMARTEAM" | "AMBOS" | "DEV" | null;
  type?: "SESSION" | "TASK" | null;
  startDateOverride?: string | null; // #4 — ISO o null (null = derivar de la semana)
  dueDateOverride?: string | null;
  /** 2026-11-18: las horas que puso el detalle (solo lectura: el PUT no las manda). Las suma el aviso de las horas vendidas. */
  horasEstimadas?: number | null;
  /** 2026-11-19: cuántas semanas dura (null = una). Se edita en el detalle de la tarea (aquí o en el plan general). */
  semanas?: number | null;
  _key: string;
}

interface Phase {
  id?: string;
  name: string;
  durationWeeks: number;
  /** Inicio explícito (offset 0-based). null = contigua tras la anterior. Habilita paralelo. */
  startWeek?: number | null;
  sessionCount: number | null;
  /** Sesiones de entrega reales (CSE/dev + cliente) calculadas por el server.
   *  Solo-lectura, derivado; NO se envía en el PUT. null = fase futura o sin anchor. */
  actualSessionCount?: number | null;
  /** Fases que comparten semanas con ésta (derivado del server) — el contador de sesiones
   *  cuenta las mismas reuniones en todas ellas. Solo-lectura, no viaja en el PUT. */
  solapaCon?: string[];
  notes: string | null;
  activityType: string | null;
  source?: string;
  status?: GanttTaskStatus; // D.2 — avance a nivel fase
  needsValidation?: boolean; // fase estimada por el agente del handoff (badge "estimada")
  /** 2026-11-19: el número de loop (plan general). Solo viaja en el respaldo: deshacer su borrado lo conserva. */
  loopNumero?: number | null;
  tasks: TaskDraft[];
  _key: string;
}

/* La propuesta GUARDADA (`pendingProposal`), tal como llega del servidor. E4 (2026-09): ya no se lee
   campo por campo acá: la leen los lectores de lib/timeline/borrador.ts y proposal-deltas.ts. Lo que no
   saben leer se ofrece descartar (`propuestaIlegible`). Antes llevaba la forma de la vista previa de
   «Pedir cambio con IA», que se retiró. */
type PropuestaGuardada = Record<string, unknown>;

interface ServerTask {
  id: string;
  title: string;
  weekIndex: number;
  order: number;
  status: GanttTaskStatus;
  notes: string | null;
  needsValidation: boolean;
  source: string;
  statusSource?: string;
  statusChangedByEmail?: string | null;
  statusChangedAt?: string | null;
  party: "CLIENTE" | "SMARTEAM" | "AMBOS" | "DEV" | null;
  type: "SESSION" | "TASK" | null;
  startDateOverride?: string | null; // #4
  dueDateOverride?: string | null;
  horasEstimadas?: number | null;
  semanas?: number | null;
}

interface ServerPhase {
  id: string;
  name: string;
  order: number;
  durationWeeks: number;
  startWeek?: number | null;
  sessionCount: number | null;
  actualSessionCount?: number | null;
  solapaCon?: string[];
  notes: string | null;
  activityType: string | null;
  source: string;
  status: GanttTaskStatus;
  needsValidation: boolean;
  loopNumero?: number | null;
  tasks: ServerTask[];
}

// D.2 — borrador de avance que propone el agente (el CSE confirma → status real).
interface PendingProgress {
  /** D-12: cuándo se generó el borrador (ISO). Ausente en los anteriores al 2026-09-04. */
  generatedAt?: string | null;
  currentPhaseId: string | null;
  asOfSessionId: string | null;
  reasoning: string;
  phases: Array<{ id: string; done: boolean }>;
  tasks: Array<{ id: string; done: boolean }>;
}

// Borrador de una particularidad propuesta por el agente (el CSE acepta por-ítem en el banner).
interface PendingParticularidadDraft {
  kind: string;
  party: string;
  title: string;
  detail: string | null;
  weeksImpact: number | null;
  occurredAt: string | null;
  sourceQuote: string | null;
  phaseId: string | null;
}

/* ── LAS TAREAS DE LA PROPUESTA (E2a del borrador, 2026-09-25) ───────────────────────────────
   «Regenerar todo» deja UN `borrador-v1` con fases y tareas; las tareas las arma una corrida aparte.
   Su estado («armando», «faltan», «fallo», «listas») NO se guarda: lo calcula el servidor en el GET
   del cronograma, de la corrida. Acá viaja junto con el token y la corrida del MISMO GET: así el
   estado nunca se lee contra otra propuesta, y se sabe qué corrida seguir.
   Revisión de E2c: `TareasDelBorradorEnPantalla` y `tareasDelGet` viven en
   lib/timeline/recalculo-de-tareas.ts, donde sus guardas los LLAMAN (el recálculo del GET llega a la
   barra por ahí). */

/** Un día YYYY-MM-DD de una fecha fijada a mano (ISO), o null. */
const diaFijado = (s: string | null | undefined): string | null => (s ? s.slice(0, 10) : null);

/** Las corridas de las tareas ya anunciadas en esta pestaña (vive lo que vive el módulo). */
const CORRIDAS_ANUNCIADAS = new Set<string>();

/* E2b (2026-09-25): se fue `esPropuestaViejaDeLasReuniones` con la cadena vieja de dos pasos. Una
   propuesta de las reuniones del formato de antes se aplica o se descarta como cualquier otra. */

export default function CronogramaCanvas({
  projectId,
  clientId,
  headerSlot,
  onOcupado,
  onIrAlResumen,
  pedidoDePublicar = 0,
}: {
  projectId: string;
  clientId: string;
  headerSlot?: HTMLElement | null;
  /** «Más › Publicar ahora» del panel (7 dic 2026): cada vez que sube, se publica como desde la línea de arriba, esté
   *  o no al día. Para los casos raros en que alguien quiere volver a congelar la foto igual. */
  pedidoDePublicar?: number;
  /** Avisa al panel cuando el cronograma espera a la IA o aplica algo: el panel no deja cambiar de
   *  pieza en ese rato (desmontar el cronograma tiraría la propuesta que se está armando). */
  onOcupado?: (ocupado: boolean) => void;
  /** Lleva al Resumen del proyecto y hace scroll al ancla. Lo usa «Ir a la etapa»: el bloque «Etapa»
   *  vive en el widget, que desde 14b8c920 solo se ve en el Resumen. Sin esto el botón no hacía nada. */
  onIrAlResumen?: (ancla: string) => void;
}) {
  const toast = useToast();
  const { pushUndo, clearScope } = useUndo();
  const undoScope = `cronograma:${projectId}`;
  useUndoScope(undoScope); // purga el historial de undo al desmontar (no aplica a otro proyecto)
  // Destino del click en la notificación: la pestaña del proyecto (donde vive el
  // cronograma), no la home del cliente.
  /* Con `&canvas=timeline`: la URL sin `canvas` es el Resumen desde 14b8c920, así que el aviso de
     «Listo: cronograma» dejaba a la persona en el widget y no en el Gantt. */
  const cronogramaUrl = `/clients/${clientId}?tab=${encodeURIComponent(projectId)}&canvas=timeline`;
  /* El Resumen del proyecto, donde vive el handoff: el «Ir al Handoff» del cronograma vacío. Con
     `cronogramaUrl` (que ahora lleva `&canvas=timeline`) el botón volvía al mismo cronograma vacío. */
  const resumenUrl = `/clients/${clientId}?tab=${encodeURIComponent(projectId)}`;

  const [phases, setPhases] = useState<Phase[]>([]);
  const [anchor, setAnchor] = useState<string>(""); // yyyy-mm-dd o ""
  const [closeOverride, setCloseOverride] = useState<string>(""); // Tanda K — cierre fijado a mano, yyyy-mm-dd o ""
  // 2026-10-02 — la fecha límite y la duración vendida (lib/timeline/limites.ts). null = sin cargar.
  const [limites, setLimites] = useState<LimitesDelCronogramaData | null>(null);
  const [kickoffDate, setKickoffDate] = useState<string>(""); // yyyy-mm-dd de la sesión de kickoff (sugerencia)
  const [loading, setLoading] = useState(true);
  // `loading` = primera carga (pinta el skeleton). `refreshing` = refetch tras una acción
  // (mantiene el Gantt en pantalla). Separarlos evita que confirmar un avance colapse la
  // página al esqueleto y pierda el scroll.
  const [refreshing, setRefreshing] = useState(false);
  const loadedOnceRef = useRef(false);
  const [saving, setSaving] = useState(false);
  const [chainingProgress, setChainingProgress] = useState(false); // F — fase "evaluando avance" del encadenado
  const [dirty, setDirty] = useState(false);
  /* Instrucciones del CSE para ESTE documento (X1, 2026-08-08): la entry `__doc` del canvas.
     El flag `briefDirty` copia la lección del bug de «Regenerar» del handoff: el draft se
     re-siembra desde el servidor mientras NADIE haya tipeado, y solo se guarda lo que una
     persona escribió — comparar contra el status era lo que borraba notas. */
  const [docBrief, setDocBrief] = useState("");
  const [briefDirty, setBriefDirty] = useState(false);
  const [briefGuardado, setBriefGuardado] = useState<string | null>(null);
  const [showBrief, setShowBrief] = useState(false);
  const [savingBrief, setSavingBrief] = useState(false);

  useEffect(() => {
    let vivo = true;
    fetch(`/api/projects/${projectId}/doc-brief?slug=timeline`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { brief: string | null } | null) => {
        if (!vivo || !d) return;
        setBriefGuardado(d.brief);
        setBriefDirty((sucio) => {
          if (!sucio) setDocBrief(d.brief ?? "");
          return sucio;
        });
      })
      .catch(() => {});
    return () => { vivo = false; };
  }, [projectId]);

  /* Paso 0 de toda corrida del detalle (auditoría 2026-08-08): si el CSE tipeó
     instrucciones y apretó Regenerar sin Guardar, el draft sucio se PATCHea antes de
     disparar — el mismo arreglo «visto en RC» de las exclusiones del handoff. Best-effort:
     si el PATCH falla, la corrida sigue (sin la regla nueva, como antes). */
  const flushDocBrief = useCallback(async () => {
    if (!briefDirty || docBrief.trim() === (briefGuardado ?? "")) return;
    try {
      const r = await fetch(`/api/projects/${projectId}/doc-brief`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slug: "timeline", brief: docBrief.trim() || null }),
      });
      if (r.ok) {
        setBriefGuardado(docBrief.trim() || null);
        setBriefDirty(false);
      }
    } catch { /* best-effort */ }
  }, [projectId, briefDirty, docBrief, briefGuardado]);

  const saveDocBrief = useCallback(async () => {
    setSavingBrief(true);
    try {
      const r = await fetch(`/api/projects/${projectId}/doc-brief`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slug: "timeline", brief: docBrief.trim() || null }),
      });
      if (r.ok) {
        const d = (await r.json()) as { brief: string | null };
        setBriefGuardado(d.brief);
        setBriefDirty(false);
      } else {
        setError("No se pudieron guardar las instrucciones.");
      }
    } catch {
      setError("Error de conexión al guardar las instrucciones.");
    }
    setSavingBrief(false);
  }, [projectId, docBrief]);
  const [error, setError] = useState<string | null>(null);
  // ── Publicación al cliente (in-canvas) ──
  const [publishedAt, setPublishedAt] = useState<string | null>(null);
  // ¿Se publicó al menos una vez? (publishedSnapshot != null). Gobierna: primera publicación
  // sin modal (#3) + bloquear "Generar cronograma" sobre un cronograma ya vivo (#2).
  const [hasPublishedOnce, setHasPublishedOnce] = useState(false);
  // Publicado con tareas en lo que ve el cliente (lib/timeline/foto-publicada.ts): lo que esconde «Generar cronograma».
  const [publicadoConTareas, setPublicadoConTareas] = useState(false);
  // Gate del detalle: las tareas por semana solo cruzan al cliente si esto != null. Antes se
  // seteaba SOLO como efecto oculto de "Subir al cliente" — ahora el CSE lo confirma explícito
  // ("Confirmar detalle") sin verse obligado a publicar (son dos decisiones distintas).
  const [detailConfirmedAt, setDetailConfirmedAt] = useState<string | null>(null);
  const [confirmingDetail, setConfirmingDetail] = useState(false);
  const [approvingPlan, setApprovingPlan] = useState(false);
  // Particularidades (desviaciones curadas) — el CSE ve todas; se pasan al Gantt para el resumen.
  const [particularidades, setParticularidades] = useState<GanttParticularidad[]>([]);
  // Propuestas del equipo técnico (needsValidation=true). Llegan en una lista APARTE del GET
  // justamente para que no se mezclen con las confirmadas: no suman semanas ni salen al cliente.
  const [sugerencias, setSugerencias] = useState<SugerenciaItem[]>([]);
  // Señales del proyecto para el panel "Qué hacer acá" (vienen con el GET del cronograma).
  const [summary, setSummary] = useState<ProjectSummary | null>(null);
  // Lo que el cliente lee AHORA (del snapshot congelado), distinto de lo que leerá al «Subir».
  /* ⚠ El estado y el título viajan porque la señal de «falta subir» se compara por CONTENIDO y
     no por suma de semanas: cerrar una desviación no mueve ni una semana, así que con la suma el
     cambio más nuevo del sistema era justo el invisible. Ver `lib/timeline/pendiente-de-subir.ts`. */
  const [publicadas, setPublicadas] = useState<
    Array<{ kind: string; party: string; title: string; weeksImpact: number | null; detail?: string | null; estado?: string | null }>
  >([]);
  // Cambió una particularidad VISIBLE (visibilidad/contenido/borrado) desde la última publicación
  // → la barra "Subir" avisa que hay algo para re-publicar (lo ve el cliente recién al «Subir»).
  const [particularidadesDirty, setParticularidadesDirty] = useState(false);
  // Particularidad en edición (modal). null = cerrado.
  const [editingParticularidadId, setEditingParticularidadId] = useState<string | null>(null);
  const [creatingParticularidad, setCreatingParticularidad] = useState(false);
  const [convertingParticularidadId, setConvertingParticularidadId] = useState<string | null>(null);
  // Confirmación de "Confirmar detalle" cuando se dispara desde el panel: el CTA ejecuta, pero
  // hacer que las tareas crucen al cliente merece un "¿seguro?" de por medio.
  const [confirmDetailOpen, setConfirmDetailOpen] = useState(false);
  /* E2b (2026-09-25): se fueron `regenPhase`, `regenPreview`, `regenLoading` y `regenApplying`.
     «Regenerar» de una fase ya no arma una vista previa en memoria: deja una propuesta guardada, y
     su espera es `armando`, como la de «Regenerar todo». */
  /* E2a (2026-09-25): se fueron `allRegenPreview`, `allRegenModo`, `allRegenRunId`, `allRegenLoading`
     y `allRegenApplying`. El resultado de «Regenerar todo» ya no vive en la memoria de la pantalla
     (un acordeón aparte, aplicado con apply-all): queda en el servidor, en la MISMA propuesta que las
     fases, y se revisa en la barra de arriba del Gantt. */
  /* ── «REGENERAR TODO» Y «GENERAR CRONOGRAMA» (E2a del borrador, 2026-09-25) ──────────────────
     Con reuniones, notas o instrucciones elegidas, el paso 1 (POST /timeline/estructura) propone
     cambios de fases y tiempos y los guarda como UNA propuesta (`borrador-v1`); el paso 2 (/analyze)
     arma las tareas ENSEGUIDA, sobre esa estructura propuesta, y las suma a la misma propuesta. El
     CSE revisa todo junto arriba del Gantt.
     · `armando` — ESTA pantalla está pidiendo algo: el paso 1 corriendo (`paso: 1`) o el pedido del
       paso 2 en vuelo (`paso: 2`). ⛔ Ya NO bloquea el Gantt ni el cambio de pieza: el resultado queda
       en el servidor, así que la espera se dice con un chip en el encabezado y una línea arriba del
       Gantt. Después del pedido, la corrida la sigue el borrador (`tareasDelBorrador`), no esto.
     · `ofrecerTareas` — la línea suelta OFRECE armar las tareas, nunca se dispara sola: después de
       aplicar una propuesta cuyas tareas no llegaron, o de descartar el borrador vacío cuya corrida
       falló (`pasoTrasResolver`). E2b (2026-09-25) borró la cadena vieja de dos pasos
       (`pasoTareasRef`, `encadenado`, `fijarPasoTareas`) y su franja `PasoDeTareasPendiente`.
     · `observacionesPaso1` — lo que notó el paso 1 cuando no dejó propuesta (la dice la franja
       «La IA también notó» mientras no haya una propuesta en pantalla). */
  /* `soloFase` (revisión de E2b): el pedido es «Regenerar» de ESA fase; la espera la nombra. */
  const [armando, setArmando] = useState<{ paso: 1 | 2; modo: "primera" | "regen"; soloFase?: string } | null>(null);
  /* «Paso 1 de 2 · Revisando fases y tiempos…» se dice SOLO si el CSE eligió material que la
     revisión va a leer (revisión del paso A2, segunda vuelta). Lo informa el «Contexto del
     cronograma» (`onMaterial`, con `hayMaterialParaElPaso1`). Antes lo decidía un reloj de 1,2 s, y
     sin material la ruta igual lee el cronograma, los permisos y lo elegido: en un prod lento el
     cartel salía aunque nadie eligiera nada. Sin material la línea dice algo neutro
     (`textoDeLaLineaDeTareas`, «paso-1»). */
  const [materialElegido, setMaterialElegido] = useState(false);
  const [ofrecerTareas, setOfrecerTareas] = useState(false);
  /* Lo que se resolvió antes de ofrecer las tareas traía cambios de fases. Sin ellos (el borrador vacío
     cuya corrida falló) la oferta no dice que se aplicaron fases (revisión de E2a). */
  const [ofertaConFases, setOfertaConFases] = useState(true);
  const [observacionesPaso1, setObservacionesPaso1] = useState<string[]>([]);
  /* El token del borrador vacío cuya franja «La IA también notó» cerró el CSE: lo que guardó ese
     borrador ya no se muestra (cerrar no lo borra del servidor). */
  const [franjaCerradaPara, setFranjaCerradaPara] = useState<string | null>(null);
  // Pedido del panel "Qué hacer acá" de abrir un grupo de la lista. El nonce hace que re-clickear
  // el mismo CTA lo vuelva a abrir aunque el CSE lo haya cerrado a mano.
  const [focusGroup, setFocusGroup] = useState<{ key: string; nonce: number } | null>(null);
  /** El cajón de borradores del agente (avance + particularidades propuestas). Cerrado por
   *  defecto: son decisiones que esperan, no información que haya que leer al entrar. */
  const [draftsOpen, setDraftsOpen] = useState(false);
  const [savingParticularidad, setSavingParticularidad] = useState(false);
  // Señal del workspace: al generar el handoff, el cronograma (si está vacío) recarga sus fases.
  const { timelineRefreshSignal, bumpGpsRefresh } = useWorkspace();
  // #1/#3 — RBAC del cronograma. `editTimeline` lo tiene TODO interno (incl. CSE): editar,
  // renombrar, mover, fechas, agregar, estado. `deleteTimeline` (NO el CSE) habilita BORRAR
  // tareas/fases — el CSE en su lugar SUSPENDE. El server lo refuerza (guardTimelineEdit/Delete +
  // el diff del PUT no borra sin deleteTimeline); esto es el gating cosmético de la UI.
  const me = useMe();
  const canEdit = me?.capabilities.includes("editTimeline") ?? false;
  const canDelete = me?.capabilities.includes("deleteTimeline") ?? false;
  // Cambiar el cronograma CON IA una vez generado queda para quien tenga
  // cronograma.regenerate (default CSE, CSL y Super Admin). La PRIMERA pasada con IA pide
  // cronograma.generate (default todo interno). Espeja los gates del server
  // (analyze y el paso 1 de «Regenerar todo») — la matriz es editable desde /team.
  const canRegenerateTimeline = me?.permissions?.sections?.cronograma?.regenerate === true;
  const canGenerateTimeline = me?.permissions?.sections?.cronograma?.generate === true;
  const [lastEditedAt, setLastEditedAt] = useState<string | null>(null);
  /* ¿El cliente ve la versión al día? (7 dic 2026) Lo decide el SERVIDOR comparando el contenido: la foto publicada
     contra lo que congelaría «Publicar» ahora (lib/timeline/cambios-sin-publicar.ts). Antes la barra comparaba
     `lastEditedByHuman` contra la fecha de publicación, y esa fecha la estampan solo algunos caminos: el estado de una
     tarea, el avance, una particularidad… cambiaban lo que vería el cliente sin que apareciera «Publicar» (un cliente
     recibió un cronograma viejo). Llega con el GET y se vuelve a pedir después de cada guardado de esta pantalla.
     `publicacionPedida`/`publicacionAplicada` ordenan las respuestas: una vieja (una recarga que salió antes de un
     guardado) no pisa a una más nueva. */
  const [publicacion, setPublicacion] = useState<PublicacionDelCronograma | null>(null);
  const [revisandoPublicacion, setRevisandoPublicacion] = useState(false);
  const publicacionPedida = useRef(0);
  const publicacionAplicada = useRef(0);
  /** `p` undefined = la respuesta falló: no cambia lo que se sabe, pero deja de esperar. */
  const aplicarPublicacion = useCallback((n: number, p: PublicacionDelCronograma | null | undefined) => {
    if (n < publicacionAplicada.current) return;
    publicacionAplicada.current = n;
    if (p !== undefined) setPublicacion(p);
    setRevisandoPublicacion(n < publicacionPedida.current);
  }, []);
  /* «Lo que ve el cliente» (2026-11-27): la página del cronograma tal como la verá al «Subir», editable encima (título,
     logo, bienvenida, qué se muestra). El Gantt del equipo sigue montado por detrás (oculto): volver no lo reabre de cero. */
  const [verComoCliente, setVerComoCliente] = useState(false);
  // Cambia cada vez que el Gantt termina de guardarse: «Lo que ve el cliente» se relee (no con lo de la página misma).
  const [guardadoDelGantt, setGuardadoDelGantt] = useState<string | null>(null);
  const [publishWorking, setPublishWorking] = useState(false);
  // Modal de razón del cambio — SOLO al "Subir al cliente" (no en el auto-guardado).
  const [publishReasonOpen, setPublishReasonOpen] = useState(false);
  const [suggestingReason, setSuggestingReason] = useState(false); // fetch de la razón sugerida
  const [publishReasonText, setPublishReasonText] = useState("");
  // ── Asistente IA ──
  /* El asistente que CONVERSA antes de generar. Vive acá y no en el panel del proyecto porque su
     «Aplicar» escribe sobre el cronograma que este componente tiene en memoria: un acuerdo con
     operaciones entra por `aplicarOperacionesAcordadas` (PUT directo, sin modelo ni vista previa).
     E4 (2026-09): un acuerdo viejo, guardado solo como instrucción de texto, ya no se ejecuta (se
     retiró «Pedir cambio con IA»): su botón pide que se vuelva a pedir. Desde el 2026-09-23 el chat
     lee también las reuniones y notas elegidas en «Contexto del cronograma». */
  const [chatAbierto, setChatAbierto] = useState(false);
  /* E3 P5: el chat se abrió SOLO (llegó una propuesta): no toma el foco. El botón 💬 lo apaga. */
  const [aperturaAutomatica, setAperturaAutomatica] = useState(false);
  /* Revisión antes del push: cuándo se abrió solo por última vez y cuándo se apretó el 💬 (`Date.now()`). Si se
     abrió solo en medio del clic en el 💬, ese clic no lo cierra (`abiertoTrasTocarElChat`). Refs: no pintan. */
  const abiertoSoloEnRef = useRef<number | null>(null);
  const apretadoDelChatRef = useRef<number | null>(null);
  /* Revisión de E3 (#17): la propuesta llegó mientras la persona estaba en otra cosa (escribiendo, en medio de
     un gesto en el Gantt…): el chat no se abrió, y el 💬 lleva un punto hasta que lo abra. El token de ESA
     propuesta: con otra, el punto se apaga solo. */
  const [puntoDelChat, setPuntoDelChat] = useState<string | null>(null);
  /* E4 P1: el «IA» de una fase abre el chat con esa fase señalada (el proveedor del chip de abajo, en el
     `return`). Abierto a mano: toma el foco (y apaga el punto del 💬). ⛔ ESTABLE (`useCallback` sin
     dependencias): el proveedor rehace su `abrirCon` con cada `onAbrir` nuevo, y una flecha suelta lo rehace
     en cada render.
     Revisión de E4 (#10): con el cajón YA abierto, `chatAbierto` no cambia y el foco se quedaba en el «IA»: el
     pedido de foco (un contador que el cajón escucha) lleva el cursor al campo de escribir. Solo lo sube este
     gesto: la apertura automática nunca toma el foco. */
  const [pedidoDeFoco, setPedidoDeFoco] = useState(0);
  const abrirElChatDesdeUnaFase = useCallback(() => {
    setAperturaAutomatica(false);
    setChatAbierto(true);
    setPuntoDelChat(null);
    setPedidoDeFoco((n) => n + 1);
  }, []);
  // Drawer de detalle de tarea: se resuelve la tarea VIVA desde `phases` por _key.
  const [selectedTask, setSelectedTask] = useState<{ phaseKey: string; taskKey: string } | null>(null);
  // Si la tarea seleccionada desaparece (borrada o re-zip de _key tras guardar), cerrar el drawer.
  useEffect(() => {
    if (!selectedTask) return;
    const ph = phases.find((p) => p._key === selectedTask.phaseKey);
    if (!ph?.tasks.some((t) => t._key === selectedTask.taskKey)) setSelectedTask(null);
  }, [selectedTask, phases]);
  const [proposal, setProposal] = useState<PropuestaGuardada | null>(null);
  /* E2a: el estado de las tareas de la propuesta guardada, del GET (lo leen `load`,
     `traerPropuestaPendiente` y `refrescarPropuesta`). null = no espera tareas. */
  const [tareasDelBorrador, setTareasDelBorrador] = useState<TareasDelBorradorEnPantalla | null>(null);
  /* L4: contra qué se compara la propuesta guardada (lo prometido, el último handoff, con qué material se armó), del
     GET, con el token de la propuesta a la que pertenece: `load` no reemplaza la de la pantalla, y el GET pudo traer las
     de otra (como `tareasDelBorrador`). */
  const [referencias, setReferencias] = useState<{ token: string | null; valor: ReferenciasDeLaPropuesta | null }>({
    token: null,
    valor: null,
  });
  const [applying, setApplying] = useState(false);
  /* Aplicando la propuesta de fases (POST /timeline/borrador/aplicar). Bloquea como `applying`: el
     Gantt no puede cambiar mientras el servidor compara lo vivo con lo que viste. */
  const [aplicandoBorrador, setAplicandoBorrador] = useState(false);
  /* Descartando la propuesta (DELETE /timeline/proposal). Sin esto, mientras corría el DELETE los dos
     botones seguían vivos: un doble clic mandaba dos DELETE (el segundo, 409 «otra propuesta») y un
     «Aplicar» caía en PROPUESTA_CAMBIO. El ref frena la re-entrada; el estado apaga los botones. */
  const [descartando, setDescartando] = useState(false);
  const descartandoRef = useRef(false);
  /* Revisión de E4 (#1): la confirmación de «Descartarla» sobre lo que esta versión no sabe leer. */
  const [confirmarDescarteIlegible, setConfirmarDescarteIlegible] = useState(false);
  /* E4 (2026-09): se fueron la instrucción, lo descartado por ítem y la revisión de la vista previa de
     «Pedir cambio con IA». La razón de un cambio del chat es su resumen (`aplicarOperacionesAcordadas`). */
  // ── Avance detectado por el agente (D.2) — borrador que el CSE confirma ──
  const [pendingProgress, setPendingProgress] = useState<PendingProgress | null>(null);
  // «¿Cuánto te tomó?» (2026-10-05, lib/tiempos): la de la tarea recién marcada, debajo de su fila; la del avance
  // aplicado, en una tarjeta arriba del Gantt. Las dos las decide el servidor y llegan en la respuesta.
  const [preguntaDeTarea, setPreguntaDeTarea] = useState<PreguntaParaResponder | null>(null);
  const [preguntasDelAvance, setPreguntasDelAvance] = useState<{ preguntas: PreguntaParaResponder[]; marcadas: number } | null>(null);
  const [progressPhaseSel, setProgressPhaseSel] = useState<Set<string>>(new Set());
  const [progressTaskSel, setProgressTaskSel] = useState<Set<string>>(new Set());
  const [progressSuspendedSel, setProgressSuspendedSel] = useState<Set<string>>(new Set());
  const [applyingProgress, setApplyingProgress] = useState(false);
  // ── Particularidades propuestas por el agente — borrador separado (aceptación por-ítem) ──
  const [pendingParticularidades, setPendingParticularidades] = useState<PendingParticularidadDraft[] | null>(null);
  const [particSel, setParticSel] = useState<Set<number>>(new Set()); // índices aceptados
  const [particVis, setParticVis] = useState<Set<number>>(new Set()); // índices marcados visibleExternal
  const [applyingPartic, setApplyingPartic] = useState(false);
  const [clientLogoUrl, setClientLogoUrl] = useState<string | null>(null);
  const [clientLogoScale, setClientLogoScale] = useState<number | null>(null);
  // Lo que se arrastra AHORA (solo pinta). El guardado va al soltar, una vez.
  const [previewScale, setPreviewScale] = useState<number | null>(null);
  /**
   * ⭐ CUÁNDO EL CRONOGRAMA ESTÁ OCUPADO — UNA SOLA FUENTE, Y ES LO QUE FALTABA.
   *
   * La primera versión del velo solo miraba `applying`, así que durante la GENERACIÓN de tareas
   * —que es la espera larga, la de verdad— la pantalla quedaba viva y editable. Elías lo probó y
   * lo dijo así: *«di clic en el cronograma mientras cargaba y como que se desbloqueó»*. No se
   * desbloqueó: nunca había estado bloqueado.
   *
   * Cada estado trae su rótulo porque las esperas no duran lo mismo: aplicar son ~1 ms más el
   * viaje; generar las tareas es un agente y tarda. Un cartel genérico haría que las dos se lean
   * igual, y enseña a ignorar el que sí avisa una espera real.
   */
  const ocupado: { activo: boolean; rotulo: string; detalle: string } =
    /* ⛔ «Regenerar todo» y «Generar cronograma» YA NO van acá (E2a, 2026-09-25). Bloqueaban porque
       su resultado vivía solo en la memoria de la pantalla (cambiar de pieza lo tiraba, y lo que el
       CSE tipeara en el medio lo pisaba el acordeón). Ahora queda en el servidor, en la propuesta:
       lo editado después de la propuesta CHOCA y queda fuera (el núcleo del borrador), y la espera
       la dicen el chip del encabezado y la línea de arriba del Gantt.
       E2b (2026-09-25): «Regenerar» de UNA fase tampoco. Su resultado ya no es una vista previa en
       memoria: es una propuesta guardada, con la misma espera y la misma protección.
       E4 (2026-09): se fue también la espera más larga, la de «Pedir cambio con IA» (reescribía el
       cronograma entero en minutos): se retiró. */
      chainingProgress
          ? { activo: true, rotulo: "Re-evaluando el avance", detalle: "Con el cronograma nuevo." }
          : applying
            ? {
                activo: true,
                rotulo: "Aplicando el cambio",
                detalle: "El cronograma se está actualizando.",
              }
            : aplicandoBorrador
            ? {
                activo: true,
                rotulo: "Aplicando la propuesta",
                detalle: "El cronograma se está actualizando.",
              }
            : applyingProgress
              ? {
                  activo: true,
                  rotulo: "Aplicando el avance",
                  detalle: "Marcando lo que se confirmó.",
                }
              : applyingPartic
                ? {
                    activo: true,
                    rotulo: "Aplicando las desviaciones",
                    detalle: "Un momento.",
                  }
              : { activo: false, rotulo: "", detalle: "" };

  /**
   * ⛔ EL HEADER TAMBIÉN, y es LA fuga que hacía parecer que no bloqueaba.
   *
   * Los botones del cronograma («Generar cronograma», «Regenerar todo», «Aprobar el plan»…)
   * se inyectan en el header del panel POR PORTAL, así que viven en otro nodo del DOM: ni el velo
   * los tapa ni el `inert` del contenido los alcanza. Durante la generación seguían clickeables —
   * que es exactamente lo que Elías vio cuando dijo que «como que se desbloqueó».
   *
   * Se marca inerte el SLOT entero y no botón por botón a propósito: el que se agregue mañana
   * queda cubierto sin que nadie se acuerde. El chat sigue usable igual — su panel se portaliza a
   * `body`, no acá.
   */
  useEffect(() => {
    if (!headerSlot) return;
    headerSlot.inert = ocupado.activo;
    return () => {
      headerSlot.inert = false;
    };
  }, [headerSlot, ocupado.activo]);

  /**
   * ⛔ Y NO SE SALE DEL CRONOGRAMA A MITAD DE UNA ESPERA (2026-09-24). Hasta que el aviso pasó a
   * vivir en el cronograma (Elías: «que no esté en un modal o pop-up»), las esperas de «Regenerar
   * todo» y de «Regenerar» una fase eran una ventana que tapaba la página entera. Sin ella, cambiar
   * de pieza o cerrar la pestaña desmonta el cronograma y la propuesta que se estaba armando —ya
   * pagada— se pierde: la vista previa no se guarda en ningún lado. El panel desactiva el selector
   * de piezas (`onOcupado`) y el navegador pregunta antes de cerrar o recargar.
   */
  useEffect(() => {
    onOcupado?.(ocupado.activo);
    if (!ocupado.activo) return;
    const alSalir = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener("beforeunload", alSalir);
    return () => {
      window.removeEventListener("beforeunload", alSalir);
      onOcupado?.(false);
    };
  }, [ocupado.activo, onOcupado]);

  /**
   * El foco entra al cartel de bloqueo y vuelve de donde vino.
   *
   * Sin esto, apretar un botón que enciende el bloqueo lo vuelve inerte con el foco adentro: el
   * navegador lo desenfoca y el foco cae a `body`. Quien navega con teclado termina al principio
   * del documento, sin saber que algo está corriendo.
   */
  const carteldeBloqueoRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!ocupado.activo) return;
    const previo = document.activeElement as HTMLElement | null;
    const t = window.setTimeout(() => carteldeBloqueoRef.current?.focus(), 0);
    return () => {
      window.clearTimeout(t);
      previo?.focus?.();
    };
  }, [ocupado.activo]);

  const keyCounter = useRef(0);
  const nextKey = () => `new-${keyCounter.current++}`;
  // Auto-guardado: cuenta de ediciones locales. Si cambia DURANTE un PUT, no pisamos
  // el estado con la respuesta del server (evita perder lo que el CSE tipeó mientras guardaba).
  const editSeq = useRef(0);
  const markDirty = () => { editSeq.current++; setDirty(true); };
  /* ── AUDITORÍA DEL DESHACER (2026-10-05) ── lo que el autoguardado y el deshacer necesitan recordar. Refs: los
     leen callbacks async y el efecto del autoguardado, y no pintan nada.
     · `versionRef` (T2): la versión del cronograma en la que se basa lo que hay en pantalla (la traen el GET y cada
       guardado). El autoguardado la devuelve: si el cronograma cambió desde entonces, el PUT responde 409 en vez
       de pisar con una foto vieja.
     · `guardadoBloqueadoRef` (T1): el autoguardado chocó con ese 409. No se reintenta hasta recargar (cada intento
       sería otro 409); la franja de error ofrece «Recargar».
     · `idsRecreadosRef` (T1): lo que el servidor recreó porque su id ya no existía (viejo → nuevo): una foto vieja
       del deshacer se traduce antes de ponerse, y el deshacer de un estado encuentra su fila.
     · `borradasRef` (T5): las tareas que la persona borró A MANO (el «Eliminar tarea» del cajón).
     · `hayDeshacerRef` (T2): hay algo en la pila del cronograma (para avisar cuando una escritura del servidor la
       vacía).
     · `linajeRef` (T2): las versiones por las que pasó ESTA pantalla desde la última recarga (la que trajo el GET y
       las que dejaron sus propios guardados). Una foto del deshacer tomada en otra versión es de antes de una
       escritura del servidor: no se restaura (la pila ya se vacía al recargar; esto cubre lo que se cuele). */
  const versionRef = useRef<string | null>(null);
  const linajeRef = useRef(new Set<string | null>([null]));
  const guardadoBloqueadoRef = useRef(false);
  const idsRecreadosRef = useRef(new Map<string, string>());
  const borradasRef = useRef(new Set<string>());
  const hayDeshacerRef = useRef(false);
  /* T1: la franja de error ofrece «Recargar» (volver a lo último guardado) cuando el guardado no se puede arreglar
     solo con la próxima edición. */
  const [ofrecerRecarga, setOfrecerRecarga] = useState(false);
  // Undo: captura el estado pre-edición (phases+anchor+cierre del render actual) y registra un comando
  // que lo restaura. El restore llama markDirty (reprograma el autosave) pero NO vuelve a registrar
  // undo → sin loop. Snapshot por referencia: los updates de phases son inmutables (arrays nuevos).
  const pushTimelineUndo = (label: string, coalesceKey?: string) => {
    const snapPhases = phases;
    const snapAnchor = anchor;
    /* ⛔ T3 (auditoría del deshacer, 2026-10-05): el cierre fijado a mano TAMBIÉN. La foto guardaba fases y
       arranque pero no el cierre: deshacer «Cierre fijado a mano» no lo soltaba, y deshacer cualquier otra cosa
       dejaba el cierre de DESPUÉS sobre las fases de antes. */
    const snapCloseOverride = closeOverride;
    // T2: en qué versión del cronograma se tomó la foto (ver `linajeRef`).
    const snapVersion = versionRef.current;
    hayDeshacerRef.current = true;
    pushUndo({
      scope: undoScope,
      label,
      coalesceKey,
      undo: () => {
        /* ⛔ T2: una foto de ANTES de una escritura del servidor no se restaura: el autoguardado la mandaría entera y
           borraría lo que el servidor escribió. El aviso «No se pudo deshacer (el contenido cambió)» lo da el
           proveedor. Con solo guardados propios en el medio, sí (es deshacer lo propio). */
        if (!linajeRef.current.has(snapVersion)) return Promise.resolve(false);
        /* T1: con los ids de AHORA. Si una fila de la foto se borró y el servidor ya la recreó con otro id, se
           edita la recreada en su lugar en vez de recrearla otra vez. */
        setPhases(adoptarIdsRecreados(snapPhases, idsVigentes(idsRecreadosRef.current)));
        setAnchor(snapAnchor);
        setCloseOverride(snapCloseOverride);
        markDirty();
      },
    });
  };
  // Si un auto-guardado FALLA, guardamos el editSeq fallido: el efecto no reintenta
  // hasta que haya una edición nueva (evita una tormenta de PUTs cada 1.5 s si el server rechaza).
  const lastFailedSeqRef = useRef<number | null>(null);

  // Adopta los ids asignados por el server SOBRE el estado local, preservando el
  // contenido que el CSE tipeó durante el PUT. Solo zipea por posición cuando las
  // cantidades coinciden (no hubo add/remove durante el PUT) → nunca reasigna un id a
  // otra fila. Evita DUPLICAR ítems nuevos (sin id) al re-guardar, sin pisar ediciones.
  const mergeServerIds = (local: Phase[], server: ServerPhase[]): Phase[] => {
    if (server.length !== local.length) return local; // estructura cambió → no es seguro zipear
    return local.map((p, pi) => {
      const sp = server[pi];
      // Las tareas en blanco son borradores locales que NO se enviaron (buildPutBody las filtra),
      // así que el server devuelve solo las NO-vacías. Zipeamos por posición contra esas y
      // conservamos los borradores tal cual (idless) — así la adopción de ids no se rompe.
      const localNonBlank = p.tasks.filter((t) => t.title.trim() !== "");
      const sameTaskCount = (sp.tasks?.length ?? 0) === localNonBlank.length;
      let si = 0; // índice sobre las tareas del server (que son las NO-vacías, en orden)
      return {
        ...p,
        id: p.id ?? sp.id,
        _key: p.id ? p._key : sp.id,
        tasks: sameTaskCount
          ? p.tasks.map((t) => {
              if (t.title.trim() === "") return t; // borrador local sin enviar → intacto
              const st = sp.tasks[si];
              si += 1;
              /* ⚠ `source` y `status` VIAJAN CON EL ID, y no es cosmético: el servidor acaba
                 de crear esta fila —`source: HUMAN`— y sin adoptarlos el estado local se queda
                 con los campos vacíos. El chat evalúa `isKept` sobre ese estado local, así que
                 una tarea protegida se le vería borrable: vuelve el borrado silencioso que
                 `tarea.borrar` acaba de cerrar, por la puerta de al lado. */
              return t.id
                ? t
                : {
                    ...t,
                    id: st.id,
                    _key: st.id,
                    source: st.source ?? t.source,
                    status: st.status ?? t.status,
                  };
            })
          : p.tasks,
      };
    });
  };

  const mapServerPhases = (serverPhases: ServerPhase[]): Phase[] =>
    serverPhases.map((p) => ({
      id: p.id,
      name: p.name,
      durationWeeks: p.durationWeeks,
      startWeek: p.startWeek,
      sessionCount: p.sessionCount,
      actualSessionCount: p.actualSessionCount,
      solapaCon: p.solapaCon,
      notes: p.notes,
      activityType: p.activityType,
      source: p.source,
      status: p.status,
      needsValidation: p.needsValidation,
      loopNumero: p.loopNumero ?? null,
      tasks: (p.tasks ?? []).map((t) => ({
        id: t.id,
        title: t.title,
        weekIndex: t.weekIndex,
        notes: t.notes,
        status: t.status,
        needsValidation: t.needsValidation,
        source: t.source,
        statusSource: t.statusSource,
        statusChangedByEmail: t.statusChangedByEmail ?? null,
        statusChangedAt: t.statusChangedAt ?? null,
        party: t.party,
        type: t.type,
        startDateOverride: t.startDateOverride ?? null,
        dueDateOverride: t.dueDateOverride ?? null,
        // 2026-11-18: sin esto el aviso de las horas vendidas decía siempre «las tareas todavía no tienen horas».
        horasEstimadas: t.horasEstimadas ?? null,
        semanas: t.semanas ?? null,
        _key: t.id,
      })),
      _key: p.id,
    }));

  const load = useCallback(async () => {
    // El skeleton SOLO en la primera carga. `load()` se re-llama tras cada acción
    // (confirmar avance, guardar, aplicar propuesta, crear particularidad…): poner
    // `loading=true` ahí reemplazaba el Gantt entero por el esqueleto, colapsando la
    // página a ~300px y perdiendo la posición de scroll cada vez. Un refetch de acción
    // mantiene el contenido en pantalla y solo marca `refreshing`.
    if (loadedOnceRef.current) setRefreshing(true);
    else setLoading(true);
    const nPublicacion = ++publicacionPedida.current;
    try {
      const res = await fetch(`/api/projects/${projectId}/timeline`);
      if (!res.ok) {
        // El GET ahora devuelve JSON estructurado en error (antes: 500 crudo → res.json() reventaba
        // → mensaje mudo). Mostramos el mensaje real del server y no caemos al estado vacío.
        const err = await res.json().catch(() => null);
        throw new Error(err?.message ?? "No se pudo cargar el cronograma.");
      }
      const data = await res.json();
      /* T2: lo que hay en pantalla pasa a ser la versión que trajo el GET; lo borrado a mano que no se mandó se va
         con el resto de lo que no se guardó, y el autoguardado vuelve a andar (T1). */
      versionRef.current = data.exists && typeof data.version === "string" ? data.version : null;
      linajeRef.current = new Set([versionRef.current]);
      borradasRef.current.clear();
      guardadoBloqueadoRef.current = false;
      setOfrecerRecarga(false);
      if (data.exists) {
        setPhases(mapServerPhases(data.phases ?? []));
        setAnchor(data.anchorStartDate ? String(data.anchorStartDate).slice(0, 10) : "");
        setCloseOverride(data.closeDateOverride ? String(data.closeDateOverride).slice(0, 10) : "");
        setLimites((data.limites as LimitesDelCronogramaData | undefined) ?? null);
        setKickoffDate(data.kickoffSessionDate ? String(data.kickoffSessionDate).slice(0, 10) : "");
        setPublishedAt(data.timelinePublishedAt ?? null);
        setHasPublishedOnce(!!data.hasPublishedOnce);
        setPublicadoConTareas(!!data.publicadoConTareas);
        setDetailConfirmedAt(data.detailConfirmedAt ?? null);
        setParticularidades((data.particularidades as GanttParticularidad[] | undefined) ?? []);
        setSugerencias((data.sugerencias as SugerenciaItem[] | undefined) ?? []);
        setParticularidadesDirty(false);
        setSummary((data.summary as ProjectSummary | null) ?? null);
        setPublicadas(
          (data.publicadas as Array<{
            kind: string; party: string; title: string; weeksImpact: number | null; detail?: string | null; estado?: string | null;
          }>) ?? [],
        );
        setLastEditedAt(data.lastEditedByHuman ?? null);
        aplicarPublicacion(nPublicacion, (data.publicacion as PublicacionDelCronograma | undefined) ?? null);
        // La propuesta guardada (del handoff, de «Regenerar todo», del chat…): se revisa en la barra de
        // arriba del Gantt. La que ya está en pantalla no se pisa acá (prev tiene prioridad): la
        // reemplazan `refrescarPropuesta` y `traerPropuestaPendiente`, que comparan token y versión.
        setProposal((prev) => {
          if (prev) return prev;
          proposalMeta.current = {
            runId: data.pendingProposalRunId ?? null,
            autoria: leerAutoria(data.autoriaDeLaPropuesta),
          };
          return data.pendingProposal ? (data.pendingProposal as PropuestaGuardada) : null;
        });
        /* El estado de las tareas de la GUARDADA, con su token: si en pantalla queda otra (la de arriba
           no se reemplaza), la pantalla no lo usa (`tareasEnPantalla` compara el token). */
        setTareasDelBorrador(tareasDelGet(data));
        // L4: contra qué se compara la GUARDADA, con su token (en pantalla se usa solo si es la misma propuesta).
        setReferencias({ token: data.pendingProposalRunId ?? null, valor: data.referenciasDeLaPropuesta ?? null });
        /* E2b (2026-09-25): `load` ya no ofrece las tareas. Lo hacía la cadena vieja de dos pasos
           cuando su propuesta desaparecía sin pasar por esta pantalla; se fue con ella. Ofrecer lo
           deciden solo aplicar y descartar (`pasoTrasResolver`), con lo que se resolvió enfrente. */
        // D.2 — borrador de avance: lo expone el GET. Pre-tildá las fases propuestas y, de las
        // tareas, SOLO las que el agente infirió hechas (done:true). El resto arranca Pendiente
        // y nada Suspendido — el CSE resuelve cada tarea (hecha/suspendida) antes de cerrar la fase.
        const ppRaw = data.pendingProgress ? (data.pendingProgress as PendingProgress) : null;
        // Si el borrador no trae NADA hecho (sin fases completas ni tareas inferidas hechas), es
        // "todo pendiente" → no hay nada que confirmar, se omite el banner (guarda por si quedó
        // persistido un borrador viejo; la generación nueva ya no lo crea).
        const ppHasProgress =
          !!ppRaw && ((ppRaw.phases?.length ?? 0) > 0 || (ppRaw.tasks ?? []).some((t) => t.done));
        const pp = ppHasProgress ? ppRaw : null;
        setPendingProgress(pp);
        setProgressPhaseSel(new Set((pp?.phases ?? []).map((p) => p.id)));
        setProgressTaskSel(new Set((pp?.tasks ?? []).filter((t) => t.done).map((t) => t.id)));
        setProgressSuspendedSel(new Set());
        // Borrador de particularidades propuesto por el agente — pre-tildá TODAS (el CSE destilda
        // las que no quiera) y ninguna como visible por defecto (visibleExternal opt-in por ítem).
        const ppartRaw = (data.pendingParticularidades as PendingParticularidadDraft[] | null) ?? null;
        const ppart = ppartRaw && ppartRaw.length > 0 ? ppartRaw : null;
        setPendingParticularidades(ppart);
        setParticSel(new Set((ppart ?? []).map((_, i) => i)));
        setParticVis(new Set());
      } else {
        setPhases([]);
        setAnchor("");
        setKickoffDate("");
        setTareasDelBorrador(null);
        setReferencias({ token: null, valor: null });
        setPendingProgress(null);
        setPendingParticularidades(null);
        setPublishedAt(null);
        setHasPublishedOnce(false);
        setPublicadoConTareas(false);
        setDetailConfirmedAt(null);
        setParticularidades([]);
        setSugerencias([]);
        setParticularidadesDirty(false);
        setSummary(null);
        setPublicadas([]);
        setLastEditedAt(null);
        aplicarPublicacion(nPublicacion, null);
      }
      setError(null);
    } catch (e) {
      aplicarPublicacion(nPublicacion, undefined);
      setError(e instanceof Error && e.message ? e.message : "No se pudo cargar el cronograma.");
    }
    setLoading(false);
    setRefreshing(false);
    loadedOnceRef.current = true;
    setDirty(false);
  }, [projectId, aplicarPublicacion]);

  /** Vuelve a preguntar si el cliente ve la versión al día. Después de cada escritura de esta pantalla que no recarga
   *  el cronograma ni trae la respuesta (el estado de una tarea, una particularidad, la página del cliente): el
   *  autoguardado no la usa, su PUT ya la devuelve. */
  const refrescarPublicacion = useCallback(async () => {
    const n = ++publicacionPedida.current;
    setRevisandoPublicacion(true);
    try {
      const r = await fetch(`/api/projects/${projectId}/timeline/publicacion`);
      aplicarPublicacion(n, r.ok ? ((await r.json()) as PublicacionDelCronograma) : undefined);
    } catch {
      aplicarPublicacion(n, undefined);
    }
  }, [projectId, aplicarPublicacion]);

  useEffect(() => {
    load();
  }, [load]);

  /**
   * ⛔ T2 · DESPUÉS DE QUE EL SERVIDOR ESCRIBIÓ EL CRONOGRAMA, NO HAY DESHACER (auditoría del deshacer,
   * 2026-10-05). Las fotos de la pila son de ANTES de esa escritura: Ctrl+Z restauraba una y el autoguardado
   * la mandaba entera, borrando en cascada lo que el servidor acababa de crear (las fases del chat, la tarea
   * de un hecho convertido…). Toda recarga que viene de una escritura del servidor vacía la pila del
   * cronograma, DESPUÉS de recargar (también lo que se registró mientras tanto), y si había algo para
   * deshacer lo dice (`avisar`: el chat no muestra avisos, su hilo cuenta lo que pasó). Si igual llegara
   * una foto vieja, el PUT la rechaza por versión (409).
   */
  const vaciarElDeshacer = (avisar: boolean) => {
    clearScope(undoScope);
    if (hayDeshacerRef.current && avisar) toast.info(AVISO_DESHACER_VACIADO);
    hayDeshacerRef.current = false;
  };
  const recargarTrasEscribir = async (opts?: { avisar?: boolean }) => {
    await load();
    vaciarElDeshacer(opts?.avisar ?? true);
  };

  /* De DÓNDE salió la propuesta que está en pantalla. Viaja en un ref y no en estado porque solo
     se lee dentro de callbacks async: no pinta nada, y como estado obligaría a meterlo en las deps
     de `load` —que tiene `[projectId]`— para no leerlo viejo.
     `runId` es el token de la propuesta en pantalla: lo manda aplicar y descartar, y decide si la del
     servidor es otra. E4 (2026-09): ya no dice si la propuesta es la vista previa en memoria de «Pedir
     cambio con IA», que se retiró: la propuesta en pantalla es siempre la guardada.
     E2b P7: `autoria` (de dónde, quién y cuándo) la trae el GET, y solo la escriben los tres sitios
     que ponen la guardada; cualquier otra asignación la deja afuera, así que nunca queda la de otra. */
  const proposalMeta = useRef<{ runId: string | null; autoria?: AutoriaDeLaPropuesta | null }>({
    runId: null,
  });

  /**
   * Trae SOLO la propuesta del servidor, sin tocar nada más del cronograma.
   *
   * ⛔ Deliberadamente NO es `load()`. Cuando el handoff deja una propuesta sobre un cronograma que
   * ya tiene fases, el servidor no tocó las fases: recargar entero pisaría `phases`, apagaría
   * `dirty` (y con él el autosave pendiente), resetearía `particularidadesDirty` y las selecciones
   * del banner de avance — sobre un cronograma que el CSE puede estar editando en ese momento.
   * Es un refresco OPORTUNISTA: si falla, se calla. El CSE no lo pidió y el cartel del widget
   * sigue avisando que hay algo para revisar.
   */
  const refrescarPropuesta = useCallback(async () => {
    try {
      const res = await fetch(`/api/projects/${projectId}/timeline`);
      if (!res.ok) return;
      const data = await res.json();
      const nueva = data.pendingProposal ? (data.pendingProposal as PropuestaGuardada) : null;
      const runIdNuevo = (data.pendingProposalRunId as string | null) ?? null;
      setProposal((prev) => {
        const reemplaza = debeReemplazarPropuesta({
          hayPropuesta: !!prev,
          runIdEnPantalla: proposalMeta.current.runId,
          runIdNuevo,
          // E3: la misma corrida con una versión mayor también (lo que marcó otra computadora).
          versionEnPantalla: versionDelBorrador(prev),
          versionNueva: versionDelBorrador(nueva),
        });
        if (!reemplaza) return prev;
        proposalMeta.current = { runId: runIdNuevo, autoria: leerAutoria(data.autoriaDeLaPropuesta) };
        return nueva;
      });
      setTareasDelBorrador(tareasDelGet(data));
      setReferencias({ token: runIdNuevo, valor: data.referenciasDeLaPropuesta ?? null });
    } catch {
      /* refresco oportunista: el cartel del widget ya avisa que hay algo sin revisar */
    }
  }, [projectId]);

  /**
   * Trae la propuesta GUARDADA y la pone en pantalla, reemplazando la que haya: la llaman quienes
   * saben que la del servidor cambió (el 409 del paso 1, o el de aplicar la propuesta cuando la que
   * se estaba revisando ya no es la guardada). Devuelve la propuesta (null = no hay ninguna) y el
   * estado de sus tareas; `ok: false` si el GET falló, que NO es lo mismo que «no hay propuesta»
   * (revisión de E2a: el seguimiento de la corrida avisaba «no propone cambios» por un 5xx, y la
   * pantalla quedaba «armando» sin volver a mirar).
   * E4 (2026-09): se fue la opción de leer sin poner en pantalla, que existía para no pisar la vista
   * previa de «Pedir cambio con IA». Sin ella, lo que se lee siempre se pone.
   */
  const traerPropuestaPendiente = async (): Promise<
    { ok: true; propuesta: PropuestaGuardada | null; tareas: TareasDelBorradorEnPantalla | null } | { ok: false }
  > => {
    try {
      const res = await fetch(`/api/projects/${projectId}/timeline`);
      if (!res.ok) return { ok: false };
      const data = await res.json();
      const nueva = data.pendingProposal ? (data.pendingProposal as PropuestaGuardada) : null;
      const runIdLeido = (data.pendingProposalRunId as string | null) ?? null;
      /* E3: la versión en pantalla nunca baja. Un GET que salió antes de guardar unas casillas y volvió
         después de adoptar su respuesta trae la MISMA propuesta, más vieja: ponerla volvería a marcar lo
         recién desmarcado. */
      const masVieja = esLaMismaMasVieja(
        { runId: proposalMeta.current.runId, version: revisionRef.current.version },
        { runId: runIdLeido, version: versionDelBorrador(nueva) },
      );
      if (!masVieja) {
        proposalMeta.current = {
          runId: runIdLeido,
          autoria: leerAutoria(data.autoriaDeLaPropuesta),
        };
        setProposal(nueva);
        setTareasDelBorrador(tareasDelGet(data));
        setReferencias({ token: runIdLeido, valor: data.referenciasDeLaPropuesta ?? null });
      }
      bumpGpsRefresh();
      return { ok: true, propuesta: nueva, tareas: tareasDelGet(data) };
    } catch {
      return { ok: false };
    }
  };

  /**
   * El PUT con motivo respondió 409 PROPUESTA_ABIERTA: hay una propuesta de fases GUARDADA que esta
   * pantalla no tiene enfrente (entró desde otra pantalla u otra persona). El texto del servidor dice
   * «arriba del Gantt», y sin esto no había ninguna barra: un callejón sin salida. Se trae la guardada
   * (su barra aparece arriba del Gantt, como dice el mensaje) y se devuelve el mensaje para el CSE.
   */
  const anteLaPropuestaGuardada = async (): Promise<string> => {
    const traida = await traerPropuestaPendiente();
    // Revisión de E4 (#5c): con algo que no se sabe leer, el mensaje no dice «aplícala» (no hay barra).
    return traida.ok && traida.propuesta !== null ? mensajeDeLaPropuestaAbierta(traida.propuesta) : MENSAJE_PROPUESTA_ABIERTA;
  };

  // "Hoy" recién después de hidratar: en SSR no existe, y calcularlo en el primer render
  // desincroniza servidor y cliente (mismo patrón que TimelineGantt).
  const hydrated = useHydrated();
  const hydratedNow = useMemo(() => (hydrated ? new Date() : null), [hydrated]);

  /* Acá vivía un efecto que en CADA montaje le pegaba a `/timeline/publish-suggestion` solo para
     decidir si mostrar la fila "hay cambios que el cliente no vio". Se fue con esa fila: publicar
     es conversación de la barra de arriba (`PublishBar`), que lo sabe por `publicacion`: llega con el
     GET del cronograma (comparando el CONTENIDO, desde el 7 dic 2026) y se refresca tras cada guardado.
     No es solo limpieza: ese endpoint corre `readClientTimeline` entero —arma el snapshot externo
     completo— y era el único bloqueante real para resolver las acciones de 13-17 proyectos de una,
     que es lo que necesita la bandeja del CSE. El endpoint sigue existiendo y se llama cuando
     corresponde: al ABRIR el modal de publicar, para sugerir el motivo del cambio. */

  /* Generar el handoff toca el cronograma, y el handoff bumpea `timelineRefreshSignal`.
     ⛔ Este efecto SOLO decide; el criterio vive en `decidirRefrescoTrasHandoff` porque los tests
     de este repo corren sin DOM y adentro del componente no se puede probar.

     La versión anterior era `if (phases.length === 0 && !loading) void load();` — pensada para el
     caso «el handoff CREA las fases», y correcta en no pisar un cronograma con ediciones. Pero
     dejaba mudo justo el caso opuesto: cuando ya hay fases, el servidor NO las toca, solo escribe
     `pendingProposal`. O sea que el caso que produce una propuesta era el caso que no hacía nada,
     y el CSE veía el cartel «hay una propuesta sin revisar» con el canvas vacío de sugerencias
     hasta recargar a mano.
     Con fases, ahora se trae SOLO la propuesta: las fases en pantalla siguen siendo correctas y
     ese camino no escribe nada editable (ver el docblock del módulo). */
  const lastTimelineSignal = useRef(timelineRefreshSignal);
  useEffect(() => {
    if (timelineRefreshSignal === lastTimelineSignal.current) return;
    const decision = decidirRefrescoTrasHandoff({ hayFases: phases.length > 0, cargando: loading });
    /* ⚠ La señal se consume solo si se actuó. Antes el ref avanzaba ANTES de evaluar la condición,
       así que una señal descartada se perdía para siempre; con `loading` en las deps, el caso
       «esperar» se reintenta solo cuando la carga en vuelo termina. */
    if (decision === "esperar") return;
    lastTimelineSignal.current = timelineRefreshSignal;
    // T2: el handoff ESCRIBIÓ las fases: la pila de deshacer (de antes) se vacía con la recarga.
    if (decision === "recargar-todo") void recargarTrasEscribir();
    else void refrescarPropuesta();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timelineRefreshSignal, phases.length, loading]);

  // Logo del cliente — mismo branding que ve el cliente, también del lado de Nexus.
  useEffect(() => {
    fetch(`/api/projects/${projectId}/client-logo`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        setClientLogoUrl(d?.logoUrl ?? null);
        setClientLogoScale(typeof d?.logoScale === "number" ? d.logoScale : null);
      })
      .catch(() => setClientLogoUrl(null));
  }, [projectId]);

  // ── Publicar / actualizar / ocultar el cronograma para el cliente ──────────────
  // Publicar confirma el detalle (las tareas) junto con la foto: lo hace el servidor
  // (publish-timeline, 7 dic 2026), para todas las pantallas que publican.
  const publishTimeline = async (publish: boolean, reason?: string) => {
    setPublishWorking(true);
    setError(null);
    try {
      const res = await fetch(`/api/projects/${projectId}/publish-timeline`, {
        method: publish ? "POST" : "DELETE",
        ...(publish
          ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify({ reason: reason ?? "" }) }
          : {}),
      });
      if (!res.ok) {
        // Mostrar el motivo REAL del server (ej. "Definí la fecha de arranque del proyecto antes
        // de publicar.") en vez del genérico — sino el CSE no sabe qué falta.
        const d = await res.json().catch(() => ({}));
        setError(d?.error ?? "No se pudo cambiar la publicación del cronograma.");
        return;
      }
      bumpGpsRefresh(); // el pill de cronograma del widget pasa a publicado / borrador
      setPublishReasonOpen(false);
      setPublishReasonText("");
      await load();
      toast.success(publish ? "Cronograma publicado." : "Cronograma ocultado.");
    } catch {
      setError("Error de conexión al publicar el cronograma.");
    } finally {
      setPublishWorking(false);
    }
  };

  // Abrir el modal de re-publicación precargando la razón sugerida (diff vs lo ya publicado).
  // Best-effort: si falla el fetch, abre con el textarea vacío (comportamiento previo).
  const openPublishModal = async () => {
    setPublishReasonText("");
    setPublishReasonOpen(true);
    setSuggestingReason(true);
    try {
      const res = await fetch(`/api/projects/${projectId}/timeline/publish-suggestion`);
      if (res.ok) {
        const d = await res.json().catch(() => ({}));
        // No pisar lo que el CSE ya haya empezado a tipear mientras cargaba.
        setPublishReasonText((cur) => (cur.trim() === "" && typeof d?.suggestion === "string" ? d.suggestion : cur));
      }
    } catch {
      /* sin sugerencia */
    } finally {
      setSuggestingReason(false);
    }
  };

  // ── Confirmar el DETALLE (tareas) sin publicar ─────────────────────────────────
  // Acto de primera clase (antes escondido dentro de "Subir al cliente"): habilita que
  // las acciones por semana crucen a la vista del cliente (gate detailConfirmedAt), pero
  // NO publica — el CSE valida el detalle y decide publicar por separado. Feedback real
  // (toast en éxito/error), no el `.catch(()=>{})` mudo que tenía el fetch incrustado.
  /**
   * «Aprobar el plan»: congela la FOTO contra la que se mide el alcance, SIN mostrarle nada al
   * cliente. Hasta que existió este botón la foto solo se tomaba al publicar, y por eso 14 de 132
   * proyectos activos la tenían — el alcance excedido era inmedible en 9 de cada 10.
   *
   * ⚠ A diferencia de publicar, acá un fallo del congelado es un ERROR de verdad: si no congeló,
   * no aprobó. El endpoint responde 502 y esto lo muestra tal cual en vez de celebrar.
   */
  const approvePlan = async () => {
    setApprovingPlan(true);
    setError(null);
    try {
      const res = await fetch(`/api/projects/${projectId}/timeline/approve`, { method: "POST" });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(d?.error ?? "No se pudo aprobar el plan.");
        toast.error(d?.error ?? "No se pudo aprobar el plan.");
        return;
      }
      /* `created:false` = el plan es idéntico al ya congelado. No es un error ni una versión
         nueva: decirlo distinto evita que alguien crea que quedó una foto que no se tomó. */
      toast.success(
        d?.created
          ? `Plan aprobado — quedó congelado como versión ${d.version}.`
          : "Este plan ya estaba aprobado: no cambió nada desde la última foto.",
      );
    } catch {
      setError("Error de conexión al aprobar el plan.");
      toast.error("Error de conexión al aprobar el plan.");
    } finally {
      setApprovingPlan(false);
    }
  };

  const confirmDetail = async () => {
    setConfirmingDetail(true);
    setError(null);
    try {
      const res = await fetch(`/api/projects/${projectId}/timeline/confirm-detail`, { method: "POST" });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        setError(d?.error ?? "No se pudo confirmar el detalle del cronograma.");
        toast.error("No se pudo confirmar el detalle.");
        return;
      }
      const d = await res.json().catch(() => ({}));
      setDetailConfirmedAt(d?.confirmedAt ?? new Date().toISOString());
      toast.success("Detalle confirmado — las tareas por semana ya pueden cruzar al cliente al publicar.");
    } catch {
      setError("Error de conexión al confirmar el detalle.");
      toast.error("Error de conexión al confirmar el detalle.");
    } finally {
      setConfirmingDetail(false);
    }
  };


  // ── Edición de tareas (inline en el Gantt) ────────────────────────────────────
  const updateTask = (phaseKey: string, taskKey: string, patch: Partial<TaskDraft>) => {
    // Coalesce por tarea+campos: tipear un título o ajustar un campo = 1 paso de undo.
    pushTimelineUndo("Cambio en la tarea", `${undoScope}|task|${taskKey}|${Object.keys(patch).sort().join(",")}`);
    setPhases((ps) =>
      ps.map((p) =>
        p._key === phaseKey
          ? { ...p, tasks: p.tasks.map((t) => (t._key === taskKey ? { ...t, ...patch } : t)) }
          : p,
      ),
    );
    markDirty();
  };
  const addTask = (phaseKey: string, weekIndex: number) => {
    pushTimelineUndo("Tarea agregada");
    setPhases((ps) =>
      ps.map((p) =>
        p._key === phaseKey
          ? {
              ...p,
              tasks: [
                ...p.tasks,
                { title: "", weekIndex, notes: null, status: "PENDING" as const, needsValidation: false, party: "SMARTEAM" as const, type: "TASK" as const, _key: nextKey() },
              ],
            }
          : p,
      ),
    );
    markDirty();
  };
  const removeTask = (phaseKey: string, taskKey: string) => {
    pushTimelineUndo("Tarea eliminada");
    /* ⛔ T5 (auditoría del deshacer, 2026-10-05): el borrado EXPLÍCITO de la persona viaja aparte. Una tarea escrita
       a mano nace HUMAN, y el guardado no borra lo protegido por solo faltar en el body: «Eliminar tarea» la sacaba
       de la pantalla y el guardado la reponía. Si la persona lo deshace, la tarea vuelve a la foto y no se manda
       (`borradasAMano`). */
    const borrada = phases.find((p) => p._key === phaseKey)?.tasks.find((t) => t._key === taskKey);
    if (borrada?.id) borradasRef.current.add(borrada.id);
    setPhases((ps) =>
      ps.map((p) => (p._key === phaseKey ? { ...p, tasks: p.tasks.filter((t) => t._key !== taskKey) } : p)),
    );
    markDirty();
  };

  // ── Edición DIRECTA de fases (además de la barra de IA) ───────────────────────
  // Persiste por el mismo auto-guardado (PUT): nombre/duración/sesiones, agregar y eliminar.
  const updatePhase = (phaseKey: string, patch: { name?: string; durationWeeks?: number; sessionCount?: number | null; startWeek?: number | null }) => {
    // Coalesce por fase+campos: tipear el nombre o arrastrar el inicio = 1 paso de undo.
    pushTimelineUndo("Cambio en la fase", `${undoScope}|phase|${phaseKey}|${Object.keys(patch).sort().join(",")}`);
    setPhases((ps) => ps.map((p) => (p._key === phaseKey ? { ...p, ...patch } : p)));
    markDirty();
  };
  const addPhase = () => {
    pushTimelineUndo("Fase agregada");
    setPhases((ps) => [
      ...ps,
      { name: "", durationWeeks: 1, startWeek: null, sessionCount: null, notes: null, activityType: null, status: "PENDING" as const, needsValidation: false, tasks: [], _key: nextKey() },
    ]);
    markDirty();
  };
  const removePhase = (phaseKey: string) => {
    pushTimelineUndo("Fase eliminada");
    setPhases((ps) => ps.filter((p) => p._key !== phaseKey));
    markDirty();
  };

  // Drag&drop de tareas: mover a (semana, posición) dentro de su fase. El order por semana lo
  // recalcula buildPutBody desde la posición en el array, así que reordenamos el array de la fase.
  const moveTask = (taskKey: string, toPhaseKey: string, toWeekIndex: number, toOrder: number) => {
    pushTimelineUndo("Tarea movida");
    setPhases((ps) => {
      // 1) sacar la tarea de su fase actual (sea cual sea).
      let moved: TaskDraft | undefined;
      let fromPhaseKey: string | undefined;
      const removed = ps.map((p) => {
        const found = p.tasks.find((t) => t._key === taskKey);
        if (!found) return p;
        moved = found;
        fromPhaseKey = p._key;
        return { ...p, tasks: p.tasks.filter((t) => t._key !== taskKey) };
      });
      if (!moved || fromPhaseKey === undefined) return ps;
      // Mover ENTRE fases: el PUT no permite reasignar la fase de una tarea con id, así que al
      // cruzar de fase soltamos el id → se recrea en la fase destino (pierde estado; aceptable).
      // T1 (2026-10-05): deshacerlo DESPUÉS del autoguardado devuelve la tarea con su id viejo (ya borrado):
      // el PUT la recrea en su fase, con su estado, y borra la copia del destino (no queda duplicada).
      const crossPhase = fromPhaseKey !== toPhaseKey;
      const updated: TaskDraft = { ...moved, weekIndex: toWeekIndex, ...(crossPhase ? { id: undefined } : {}) };
      // 2) insertar en la fase destino, en la posición toOrder dentro de su semana.
      return removed.map((p) => {
        if (p._key !== toPhaseKey) return p;
        const result: TaskDraft[] = [];
        let inserted = false;
        let weekSeen = 0;
        for (const t of p.tasks) {
          if (t.weekIndex === toWeekIndex) {
            if (weekSeen === toOrder) { result.push(updated); inserted = true; }
            weekSeen++;
          }
          result.push(t);
        }
        if (!inserted) result.push(updated);
        return { ...p, tasks: result };
      });
    });
    markDirty();
  };

  // Drag&drop de fases: reordenar el array → buildPutBody manda order = índice.
  const reorderPhases = (activeKey: string, overKey: string) => {
    pushTimelineUndo("Fases reordenadas");
    setPhases((ps) => {
      const from = ps.findIndex((p) => p._key === activeKey);
      const to = ps.findIndex((p) => p._key === overKey);
      if (from < 0 || to < 0 || from === to) return ps;
      const next = [...ps];
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      return next;
    });
    markDirty();
  };

  // ── Guardar (PUT bulk — fases + tareas; anchorOverride para fijar desde el Gantt) ──
  const buildPutBody = (phasesToSave: Phase[], anchorYmd: string, closeOverrideYmd: string) => ({
    anchorStartDate: anchorYmd ? new Date(anchorYmd).toISOString() : null,
    // Tanda K — siempre se declara (nunca undefined) para que el autosave del CSE haga round-trip
    // exacto del override: "" → null (volver al proyectado), fecha → fijar.
    closeDateOverride: closeOverrideYmd ? new Date(closeOverrideYmd).toISOString() : null,
    phases: phasesToSave.map((p, i) => {
      const perWeek = new Map<number, number>();
      // Las tareas con título VACÍO son borradores locales (recién agregadas, sin titular aún):
      // no se persisten ni se envían al server (evita el 400 por título vacío) y NO deben bloquear
      // el guardado del resto — viven solo en el estado local hasta que se les pone título.
      const tasks = p.tasks
        .filter((t) => t.title.trim() !== "")
        .map((t) => {
        const weekIndex = Math.min(Math.max(t.weekIndex, 0), Math.max(p.durationWeeks - 1, 0));
        const order = perWeek.get(weekIndex) ?? 0;
        perWeek.set(weekIndex, order + 1);
        return {
          ...(t.id ? { id: t.id } : {}),
          title: t.title.trim(),
          weekIndex,
          order,
          notes: t.notes?.trim() ? t.notes.trim() : null,
          party: t.party ?? null,
          type: t.type ?? null,
          startDateOverride: t.startDateOverride ?? null,
          dueDateOverride: t.dueDateOverride ?? null,
          // Cuántas semanas dura (null = una); el servidor la recorta a lo que cabe en la fase.
          semanas: t.semanas ?? null,
          /* T1 (auditoría del deshacer, 2026-10-05): lo que la pantalla sabe de la fila y el PUT no escribe (el
             estado y su procedencia, el origen). El servidor lo lee SOLO si el id ya no existe (un borrado que la
             persona deshizo después del autoguardado) para recrearla como estaba. */
          ...(t.id
            ? {
                respaldo: {
                  status: t.status,
                  source: t.source,
                  statusSource: t.statusSource,
                  statusChangedAt: t.statusChangedAt ?? undefined,
                  statusChangedByEmail: t.statusChangedByEmail ?? undefined,
                  needsValidation: t.needsValidation,
                },
              }
            : {}),
        };
      });
      return {
        ...(p.id ? { id: p.id } : {}),
        // T1: igual que la tarea, por si la fase se borró y la persona lo deshizo.
        ...(p.id ? { respaldo: { status: p.status, source: p.source, ...(p.loopNumero != null ? { loopNumero: p.loopNumero } : {}) } } : {}),
        name: p.name.trim(),
        order: i,
        durationWeeks: p.durationWeeks,
        startWeek: p.startWeek ?? null,
        sessionCount: p.sessionCount,
        notes: p.notes?.trim() ? p.notes.trim() : null,
        activityType: p.activityType || null,
        tasks,
      };
    }),
  });

  const validateLocal = (): string | null => {
    for (const p of phases) {
      if (!p.name.trim()) return "Cada fase necesita un nombre.";
      if (!Number.isInteger(p.durationWeeks) || p.durationWeeks <= 0)
        return "La duración de cada fase debe ser un entero mayor que 0.";
      if (p.sessionCount != null && (!Number.isInteger(p.sessionCount) || p.sessionCount <= 0))
        return "Las sesiones deben ser un entero mayor que 0 (o vacío).";
      // NB: una tarea con título vacío NO invalida el cronograma — es un borrador local que
      // buildPutBody omite. Si bloqueáramos acá, una tarea en blanco congelaría TODO el
      // auto-guardado (incluido el borrado de otras tareas) — era la causa del bug de borrado.
    }
    return null;
  };

  // Auto-guardado INTERNO (debounced). NO publica al cliente (eso es "Subir"). Razón
  // automática para el audit (TimelineChange). Single-flight (el efecto no lo dispara
  // mientras hay uno en curso). Si el CSE editó DURANTE el PUT (editSeq cambió) NO
  // pisamos su trabajo con la respuesta del server — dejamos dirty para re-guardar.
  /* ⛔ UN SOLO GUARDADO EN VUELO, Y SE PUEDE ESPERAR (revisión adversarial, 2026-09-24). El paso 1
     de «Regenerar todo» lee las fases de la BASE: si arrancaba con un autoguardado en vuelo (el
     `saving` de su closure no lo veía), leía la foto de ANTES y su propuesta traía de vuelta lo que
     el CSE acababa de cambiar. La promesa se fija ANTES del primer await: un segundo llamado (el
     timer, o el paso 1) espera la MISMA en vez de mandar otro PUT con la misma foto y sin los ids
     que el primero acaba de crear. */
  const guardadoEnVueloRef = useRef<Promise<void> | null>(null);
  const autoSave = (): Promise<void> => {
    if (guardadoEnVueloRef.current) return guardadoEnVueloRef.current;
    if (validateLocal() !== null) return Promise.resolve();
    const enVuelo = guardarAhora().finally(() => {
      guardadoEnVueloRef.current = null;
    });
    guardadoEnVueloRef.current = enVuelo;
    return enVuelo;
  };
  const guardarAhora = async () => {
    const seq = editSeq.current;
    // La respuesta del PUT trae `publicacion` (es el GET del cronograma): la línea de arriba no la vuelve a pedir.
    const nPublicacion = ++publicacionPedida.current;
    // T5: lo que la persona borró a mano y esta foto ya no tiene (si lo deshizo, está en la foto y no viaja).
    const borradas = borradasAMano(borradasRef.current, phases);
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/projects/${projectId}/timeline`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...buildPutBody(phases, anchor, closeOverride),
          // Auto-guardado interno: persiste sin escribir TimelineChange (el audit va en "Subir").
          skipAudit: true,
          // T2: la versión en la que se basa esta foto. Si el cronograma cambió desde entonces, 409 en vez de pisar.
          ...(versionRef.current ? { version: versionRef.current } : {}),
          ...(borradas.length > 0 ? { borradas } : {}),
        }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        /* ⛔ T1 (auditoría del deshacer, 2026-10-05): un guardado que falla no deja el cronograma trabado. El
           texto dice qué pasó y la franja ofrece «Recargar» (`trasUnGuardadoFallido`); un 409 de foto vieja no
           se reintenta (sería otro 409 con cada edición), el resto sí, con la próxima edición. */
        const tras = trasUnGuardadoFallido(res.status, d);
        setError(tras.mensaje);
        setOfrecerRecarga(tras.ofrecerRecarga);
        if (tras.bloquear) guardadoBloqueadoRef.current = true;
        lastFailedSeqRef.current = seq; // no reintentar hasta una edición nueva
        aplicarPublicacion(nPublicacion, undefined);
        setSaving(false);
        return;
      }
      const data = await res.json();
      lastFailedSeqRef.current = null; // éxito → habilitar el auto-guardado de nuevo
      setOfrecerRecarga(false);
      /* T2: la versión nueva es la base de lo que sigue, también si se editó durante el PUT (lo de pantalla es esta
         versión más lo editado después). */
      versionRef.current = typeof data.version === "string" ? data.version : null;
      // T2: una versión que dejó ESTA pantalla: las fotos del deshacer tomadas antes siguen valiendo.
      linajeRef.current.add(versionRef.current);
      // T5: lo borrado a mano ya se mandó.
      for (const id of borradas) borradasRef.current.delete(id);
      /* T1: lo que el servidor RECREÓ (un borrado deshecho después del autoguardado) tomó un id nuevo. Se adopta
         por id —sin esto, el guardado siguiente mandaría el viejo y se recrearía otra vez—, y lo borrado a mano
         con el id viejo pasa al nuevo. */
      const recreadas = leerIdsRecreados(data.recreadas);
      if (recreadas) {
        for (const [viejo, nuevo] of Object.entries({ ...recreadas.fases, ...recreadas.tareas })) {
          idsRecreadosRef.current.set(viejo, nuevo);
        }
        for (const [viejo, nuevo] of Object.entries(recreadas.tareas ?? {})) {
          if (borradasRef.current.delete(viejo)) borradasRef.current.add(nuevo);
        }
      }
      if (editSeq.current === seq) {
        // Quedó quieto durante el PUT → adoptar el estado canónico (ids nuevos) + limpiar dirty.
        // Si hay borradores en blanco locales (no enviados), preservarlos: mergeServerIds adopta
        // ids sin tirar los blancos; mapServerPhases (reemplazo total) los perdería.
        if (data.exists) {
          const hasBlankDrafts = phases.some((p) => p.tasks.some((t) => !t.title.trim()));
          setPhases((cur) =>
            hasBlankDrafts
              ? mergeServerIds(adoptarIdsRecreados(cur, recreadas), data.phases ?? [])
              : mapServerPhases(data.phases ?? []),
          );
          setAnchor(data.anchorStartDate ? String(data.anchorStartDate).slice(0, 10) : "");
          setCloseOverride(data.closeDateOverride ? String(data.closeDateOverride).slice(0, 10) : "");
        }
        setDirty(false);
      } else if (data.exists) {
        // Editó durante el PUT → preservar su contenido pero adoptar los ids nuevos
        // (evita duplicar ítems sin id en el próximo guardado). dirty queda true → re-guarda.
        setPhases((cur) => mergeServerIds(adoptarIdsRecreados(cur, recreadas), data.phases ?? []));
      }
      // El PUT setea lastEditedByHuman = now (lo usa la barra solo si no llegó `publicacion`).
      setLastEditedAt(new Date().toISOString());
      setGuardadoDelGantt(String(seq));
      aplicarPublicacion(nPublicacion, (data.publicacion as PublicacionDelCronograma | undefined) ?? undefined);
    } catch {
      aplicarPublicacion(nPublicacion, undefined);
      const tras = trasUnGuardadoFallido(null, null);
      setError(tras.mensaje);
      setOfrecerRecarga(tras.ofrecerRecarga);
      lastFailedSeqRef.current = seq; // idem ante error de red
    }
    setSaving(false);
  };

  // ── LA PROPUESTA GUARDADA (el borrador) ────────────────────────────────────────────────────────
  // El handoff, «Regenerar todo», «Regenerar» de una fase, el recálculo y el chat guardan UNA
  // propuesta (`borrador-v1`): se revisa en la barra de arriba del Gantt, con un solo botón que
  // alterna «Ver como estaba antes» ↔ «Ver la propuesta», y el cronograma actual sigue editable.
  const hayBorrador = !!proposal && esBorradorV1(proposal);
  /* E4 (2026-09): una propuesta guardada que esta versión NO sabe leer: todo lo que no es un v1 (el
     formato viejo ya no se lee: se convierte una vez con scripts/propuestas-abiertas.ts). No traba
     nada: una línea ofrece descartarla y el cronograma sigue editable. */
  const propuestaIlegible = !!proposal && !hayBorrador;
  /* El cronograma de la pantalla en la forma del núcleo del borrador: solo lo GUARDADO (una fase
     o una tarea sin id todavía no existe para la base). Memoizado: de él cuelgan la lista, los
     choques y la vista de la propuesta.
     E2a: con sus TAREAS, con lo mismo que viaja en el cable. Las fechas fijadas a mano entran en la
     foto de la tarea: una tarea que se va y que alguien fijó después de la propuesta choca, no se
     borra (lib/timeline/borrador.ts, CHOQUE_TAREA_EDITADA). */
  const vivo: Vivo = useMemo(
    () => ({
      ancla: anchor || null,
      fases: phases
        .filter((p): p is Phase & { id: string } => !!p.id)
        .map((p) => ({
          id: p.id,
          name: p.name,
          durationWeeks: p.durationWeeks,
          startWeek: p.startWeek ?? null,
          sessionCount: p.sessionCount ?? null,
          notes: p.notes ?? null,
          activityType: p.activityType ?? null,
          /* E3: el estado de la fase, igual que en el servidor (`vivoDeLaBase`): «quitar una fase» choca
             si ya arrancó. Sin él acá, la huella de la pantalla y la del servidor no coincidirían. */
          status: p.status ?? "PENDING",
          tareas: p.tasks
            .filter((t): t is TaskDraft & { id: string } => !!t.id)
            .map((t) => ({
              id: t.id,
              title: t.title,
              weekIndex: t.weekIndex,
              notes: t.notes ?? null,
              party: t.party ?? null,
              type: t.type ?? null,
              status: t.status,
              source: t.source ?? "AGENT",
              inicioFijado: diaFijado(t.startDateOverride),
              finFijado: diaFijado(t.dueDateOverride),
              needsValidation: t.needsValidation,
            })),
        })),
    }),
    [phases, anchor],
  );
  /* El estado de las tareas solo vale para la propuesta que está EN PANTALLA (mismo token): `load`
     no reemplaza la de la pantalla, y el GET pudo traer el de otra. */
  const tareasEnPantalla: TareasDelBorradorEnPantalla | null =
    hayBorrador && tareasDelBorrador && tareasDelBorrador.token === proposalMeta.current.runId ? tareasDelBorrador : null;
  /* L4: lo mismo con las referencias del mensaje (lo prometido, el handoff, el material): solo las de ESTA propuesta. */
  const referenciasEnPantalla: ReferenciasDeLaPropuesta | null =
    hayBorrador && referencias.token !== null && referencias.token === proposalMeta.current.runId ? referencias.valor : null;
  /* E2b P7: de dónde viene la propuesta EN PANTALLA, quién la dejó y cuándo. Viaja con su token en
     `proposalMeta` (misma invariante: todo `setProposal` lo escribe). null = no se sabe, y la barra
     dice solo de dónde viene. */
  const autoriaEnPantalla = proposal ? (proposalMeta.current.autoria ?? null) : null;
  /* E2a P6: mientras ESTA pantalla pide las tareas de la propuesta en pantalla (el pedido del paso 2
     en vuelo), sus tareas ya se están pidiendo: se ven y se tratan como «armando» aunque el servidor
     todavía diga «faltan» o «fallo». Sin esto, en ese segundo la barra ofrecía «Armar las tareas»
     (una segunda corrida) y dejaba aplicar solo las fases de una propuesta cuyas tareas ya venían. */
  const estadoDeLasTareasEnPantalla: EstadoDeLasTareas | null =
    tareasEnPantalla && armando !== null && (tareasEnPantalla.estado === "faltan" || tareasEnPantalla.estado === "fallo")
      ? "armando"
      : (tareasEnPantalla?.estado ?? null);
  /* Lo que muestra la franja «La IA también notó»: lo del paso 1 de esta pantalla JUNTO con lo que
     guardó el borrador vacío en pantalla. Cierre de la revisión de E2a: vivía solo en `useState`, y
     al recargar con el vacío «armando» no se veía en ningún lado. */
  const observacionesDeLaFranjaEnPantalla = observacionesDeLaFranja({
    delPaso1: observacionesPaso1,
    guardado: hayBorrador ? proposal : null,
    cerradaLaDelGuardado: franjaCerradaPara !== null && franjaCerradaPara === proposalMeta.current.runId,
  });
  /* Lo desmarcado, la vista y el lugar del scroll viven en el hook; lo que decide, en
     lib/timeline/borrador.ts. La identidad de la propuesta es su token (la corrida): con ella el hook
     RECUERDA lo desmarcado entre montajes (cambiar de canvas, «Chequear avance», recargar). E4: sin
     foto (solo servía para convertir el formato viejo).
     ⚠ El token se lee de `proposalMeta` en el render a propósito: TODO `setProposal` que pone una
     propuesta escribe `proposalMeta` antes (o en su mismo updater), así que el render que la muestra
     ya ve su token. La guarda de revision-de-la-propuesta.test.ts cuida esa invariante. */
  /* ── E3 P3: LO DESMARCADO SE GUARDA EN EL SERVIDOR (lo ve cualquier computadora) ─────────────────
     La respuesta de POST /timeline/borrador/operaciones se ADOPTA sin otro GET: con otro token (la
     propuesta cambió) se trae la guardada; una versión menor que la de pantalla se ignora (la versión
     nunca baja); si trae `propuesta` (el servidor tenía otra versión que la que se veía), se pone
     entera; si no, solo la versión y lo desmarcado. */
  const adoptarPropuesta = (r: { token?: unknown; version?: unknown; excluidos?: unknown; propuesta?: unknown }) => {
    if (typeof r.token !== "string" || r.token !== proposalMeta.current.runId) {
      void traerPropuestaPendiente();
      return;
    }
    const token = r.token;
    const version = typeof r.version === "number" ? r.version : null;
    if (version === null) return;
    setProposal((p) => {
      const enPantalla = versionDelBorrador(p);
      if (p === null || enPantalla === null || version < enPantalla) return p;
      proposalMeta.current = { ...proposalMeta.current, runId: token };
      if (r.propuesta && typeof r.propuesta === "object") return r.propuesta as PropuestaGuardada;
      return { ...p, version, ...(Array.isArray(r.excluidos) ? { excluidos: r.excluidos } : {}) };
    });
  };
  /* Las casillas de la barra (las junta y encadena el hook). Un 409 (se aplicó, se descartó o llegó otra
     propuesta) trae la guardada y lo dice; cualquier otra falla también se dice. El hook revierte lo que
     no subió: la lista vuelve a lo del servidor. */
  const guardarCasillas = async (ops: OperacionDeCasillas[], token: string): Promise<ResultadoDeGuardarCasillas> => {
    try {
      const res = await fetch(`/api/projects/${projectId}/timeline/borrador/operaciones`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        // `version` es informativa: si el servidor tiene otra, la respuesta trae la propuesta entera.
        body: JSON.stringify({ token, version: revisionRef.current.version ?? 0, origen: "casillas", operaciones: ops }),
      });
      const d = await res.json().catch(() => ({}));
      if (res.ok) {
        adoptarPropuesta(d);
        return { ok: true };
      }
      /* Revisión de E3 (#20): el 409 trae la guardada y dice lo suyo (no el «no se aplicó nada» de aplicar). */
      if (res.status === 409) {
        const ahora = await traerPropuestaPendiente();
        const motivo = motivoDeLasCasillasSinGuardar(d, !ahora.ok ? null : ahora.propuesta ? "hay" : "ninguna");
        toast.info(motivo);
        return { ok: false, motivo };
      }
      const motivo = motivoDeLasCasillasSinGuardar(d, null);
      toast.error(motivo);
      return { ok: false, motivo };
    } catch {
      const motivo = "Error de conexión al guardar lo que marcaste: vuelve a intentar.";
      toast.error(motivo);
      return { ok: false, motivo };
    }
  };
  const revision = useBorradorDelCronograma({
    projectId,
    propuesta: hayBorrador ? proposal : null,
    token: hayBorrador ? proposalMeta.current.runId : null,
    vivo,
    tareas: estadoDeLasTareasEnPantalla,
    // E3: solo quien edita guarda lo que marca (la misma vara que la ruta); quien mira no ve la barra.
    guardarCasillas: canEdit ? guardarCasillas : undefined,
    // L3 P3d: las semanas que «ya pasaron» en la vista de la propuesta (null antes de hidratar).
    hoy: hydratedNow,
    /* L2 · LA LLEGADA (revisión de L1–L7, #2): el hook mira el foco en el render en que la propuesta termina de armarse,
       ANTES de que el Gantt pase a la propuesta y desmonte el campo donde se escribía. */
    escribiendo: () => typeof document !== "undefined" && esCampoDeEscritura(document.activeElement as HTMLElement | null),
  });
  /* L2 (2026-09-26): qué muestra la pantalla de la propuesta. Mientras el paso 2 arma sus tareas
     («armandose») NO hay propuesta en pantalla: ni barra ni vista de la propuesta; el Gantt es el de hoy,
     editable, con la línea «Armando la propuesta…». Aparece entera cuando llegan las tareas.
     Revisión de L1–L7 (#2): lo calcula el hook (`modoDeLaPropuesta`, con lo mismo), que decide la vista de la llegada
     en el mismo render. */
  const modo = revision.modo;
  /* Solo quien edita ve la vista de la propuesta: la barra que la explica (y la alterna) es suya. Quien
     solo mira ve el cronograma actual, que es el que rige hasta que alguien aplique. */
  const verPropuesta = canEdit && hayBorrador && modo === "barra" && !!revision.proyeccion && revision.vista === "propuesta";
  /* ⭐ L4 · EL MENSAJE DE ARRIBA, con los números del código (lib/timeline/mensaje-de-la-propuesta.ts): el título y el
     tono por el nivel de la propuesta ENTERA (`resumenEntero`), el cierre y su causa, lo prometido y el handoff, las
     tareas, el material y las atrasadas con lo marcado. `hoy` recién después de hidratar (sin él, sin atrasadas). */
  const mensajeDeLaBarra = useMemo(
    () =>
      revision.resumen && revision.resumenEntero && revision.borrador
        ? mensajeDeLaPropuesta({
            vivo,
            borrador: revision.borrador,
            r: revision.resumen,
            entera: revision.resumenEntero,
            referencias: referenciasEnPantalla,
            atrasos: particularidades,
            cierreFijado: closeOverride || null,
            hoy: hydratedNow,
            limites,
          })
        : null,
    [revision.resumen, revision.resumenEntero, revision.borrador, vivo, referenciasEnPantalla, particularidades, closeOverride, hydratedNow, limites],
  );
  /* ⭐ L6 · EL PORQUÉ CON FUENTES NUEVAS: lo escribió la fusión del paso 2 en la propuesta GUARDADA (`explicacion`), con
     la huella de los cambios que escribió. Si hoy los cambios son otros (el chat los editó), es «de cuando se generó».
     Lo usan la barra (la frase general y, en «Más», las fases sin material nuevo) y el porqué de cada fase del Gantt. */
  const explicacionDeLaPropuesta = useMemo(() => (hayBorrador ? explicacionEnPantalla(proposal) : null), [hayBorrador, proposal]);
  /* Lo ÚLTIMO de la revisión, para leerlo desde el aplicar (async): la closure del clic tiene la
     del render en que se apretó, y esperar el guardado puede mover lo vivo. */
  const revisionRef = useRef(revision);
  useEffect(() => {
    revisionRef.current = revision;
  });
  /* L2 · LA LLEGADA: la propuesta terminó de armarse (el modo pasa de «armandose» a «barra»). Si el CSE está
     escribiendo en un campo, el Gantt no se le cambia bajo el cursor: la barra aparece en la vista «antes». Lo decide
     el hook en el MISMO render (`escribiendo`, arriba): un efecto acá corría después de pintar, con el campo ya
     desmontado (revisión de L1–L7, #2). El aviso lo da el seguimiento de la corrida, con la misma mirada al foco
     (`desenlaceDelSeguimiento` con `escribiendo`), que corre antes de ese render: «Llegó la propuesta: la ves con
     «Ver la propuesta».». */
  /* L3 P3d · «SIGUIENTE NÚMERO»: despliega la fase del próximo número del Gantt, la centra y enfoca su casilla (lo
     hace el Gantt con `irA`; el `nonce` repite el pedido aunque sea el mismo número). En la vista «antes», primero
     pasa a la propuesta. Los atajos `n` y `p`, en la vista de la propuesta, sin modificadores y fuera de un campo
     de escritura (`atajoDelSiguiente`). */
  /* Revisión de L1–L7 (#3): el pedido va atado a la propuesta en la que se hizo (`token`): con otra propuesta en la misma
     pantalla, el Gantt no lo recibe. El `nonce` nunca vuelve a empezar (el Gantt atiende cada uno una sola vez). */
  const [irA, setIrA] = useState<{ token: string | null; unidad: UnidadNumerada; nonce: number } | null>(null);
  const irAlSiguiente = (dir: 1 | -1) => {
    const unidad = revision.siguiente(dir);
    if (!unidad) return;
    if (revision.vista !== "propuesta") revision.alternar();
    const token = proposalMeta.current.runId;
    setIrA((prev) => ({ token, unidad, nonce: (prev?.nonce ?? 0) + 1 }));
  };
  const irAEnElGantt = irA && irA.token === proposalMeta.current.runId ? { unidad: irA.unidad, nonce: irA.nonce } : null;
  const irAlSiguienteRef = useRef(irAlSiguiente);
  useEffect(() => {
    irAlSiguienteRef.current = irAlSiguiente;
  });
  useEffect(() => {
    if (!verPropuesta) return;
    const alTeclear = (e: KeyboardEvent) => {
      // Con un diálogo abierto (la confirmación de aplicar, una tarea), la tecla es de él: no se salta detrás.
      if (e.defaultPrevented || document.querySelector('[aria-modal="true"]')) return;
      const escribiendo =
        esCampoDeEscritura(e.target instanceof HTMLElement ? e.target : null) ||
        esCampoDeEscritura(document.activeElement as HTMLElement | null);
      const dir = atajoDelSiguiente(e, escribiendo);
      if (dir === null) return;
      e.preventDefault();
      irAlSiguienteRef.current(dir);
    };
    document.addEventListener("keydown", alTeclear);
    return () => document.removeEventListener("keydown", alTeclear);
  }, [verPropuesta]);
  /* E3 P5: la propuesta de AHORA, para leer lo desmarcado del servidor desde un callback async (el
     aplicar del chat, después de esperar el guardado y las casillas). */
  const proposalRef = useRef(proposal);
  useEffect(() => {
    proposalRef.current = proposal;
  });
  /* E3 P3: al volver a la pestaña (o a la ventana), la propuesta se relee: lo que marcó otra computadora
     o lo que editó el chat sube la versión, y `refrescarPropuesta` la reemplaza solo si es más nueva.
     Mientras haya una propuesta guardada en pantalla.
     Revisión de E4 (#2): también con una que no se sabe leer: la conversión de las viejas corre justo después
     del deploy, y al volver a la pestaña se ve la convertida en vez de «Descartarla». */
  useEffect(() => {
    if (!hayBorrador && !propuestaIlegible) return;
    // Revisión de E3 (#23): los dos eventos de la vuelta hacen UNA relectura (en vuelo o recién hecha, no otra).
    const releer = crearRelecturaAlVolver(refrescarPropuesta);
    const alVolver = () => {
      if (document.visibilityState !== "visible") return;
      releer();
    };
    document.addEventListener("visibilitychange", alVolver);
    window.addEventListener("focus", alVolver);
    return () => {
      document.removeEventListener("visibilitychange", alVolver);
      window.removeEventListener("focus", alVolver);
    };
  }, [hayBorrador, propuestaIlegible, refrescarPropuesta]);
  /* Las fases actuales CON sus tareas, en la forma que ejecutan las operaciones del chat
     (`aplicarOperacionesAcordadas`): borrar o mover una tarea mira su estado y su origen. */
  const fasesParaOperaciones: FaseActual[] = useMemo(
    () =>
      phases
        .filter((p): p is Phase & { id: string } => !!p.id)
        .map((p) => ({
          id: p.id,
          name: p.name,
          durationWeeks: p.durationWeeks,
          startWeek: p.startWeek ?? null,
          sessionCount: p.sessionCount ?? null,
          notes: p.notes ?? null,
          activityType: p.activityType ?? null,
          tasks: p.tasks
            .filter((t): t is TaskDraft & { id: string } => !!t.id)
            .map((t) => ({
              id: t.id,
              title: t.title,
              weekIndex: t.weekIndex,
              notes: t.notes ?? null,
              party: t.party ?? null,
              type: t.type ?? null,
              status: t.status,
              source: t.source,
            })),
        })),
    [phases],
  );

  // Debounce: auto-guarda ~1.5 s después de la última edición. Se reinicia con cada
  // cambio (phases/anchor). No corre mientras guarda, con el cronograma inválido, ni si el último
  // intento falló. Con una propuesta guardada SÍ corre: en «Ver como estaba antes» el cronograma
  // actual sigue editable (el PUT de autosave nunca borra la propuesta, y lo que choque con ella lo
  // excluye la revisión — ver lib/timeline/borrador.ts). E4 (2026-09): tampoco lo frena una
  // propuesta que no se sabe leer (antes, la vista previa de «Pedir cambio con IA», que congelaba el
  // Gantt): el cronograma sigue editable y la línea ofrece descartarla.
  useEffect(() => {
    if (!dirty || saving || !canEdit) return; // el CSE no autosalva (no edita)
    if (validateLocal() !== null) return;
    if (editSeq.current === lastFailedSeqRef.current) return;
    /* T1: chocó con una foto vieja (409): cada intento sería otro 409. Se vuelve a guardar después de recargar
       (`load` lo suelta). Es un ref y no va en las deps: cuando cambia, también cambian `saving` o `dirty`. */
    if (guardadoBloqueadoRef.current) return;
    const t = setTimeout(() => { void autoSave(); }, 1500);
    return () => clearTimeout(t);
    /* ⛔ `closeOverride` VA EN LAS DEPS, y su ausencia perdía el dato en silencio.
       El `setTimeout` congela la closure del render en que se armó, y `autoSave` lee de ahí. Si
       `dirty` YA era true (por ejemplo, se tecleó la duración de una fase) y dentro de los 1,5 s
       se fija el cierre en el picker, el efecto no vuelve a correr: el timer viejo dispara con
       `closeDateOverride: null`, y como la respuesta entra por la rama de adopción, el picker se
       VACÍA en pantalla y `dirty` queda en false — nada lo reintenta.
       `anchor` está listado desde siempre por exactamente la misma razón.

       ⚠ Y la directiva de abajo va PEGADA a las deps: si se le mete un comentario en el medio
       deja de proteger la línea siguiente, la regla vuelve a quejarse y la directiva queda
       marcada como inútil. Pasó justo al escribir este comentario. */
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dirty, phases, anchor, closeOverride, proposal, saving]);

  /* Lo ÚLTIMO de la pantalla, para esperar el guardado desde un callback async: el `dirty` y el
     `autoSave` de su closure son los del render en que se apretó el botón (y ese `autoSave`
     mandaría la foto de entonces, sin los ids que el guardado en vuelo acaba de crear). */
  const ultimoParaGuardarRef = useRef<{ dirty: boolean; autoSave: () => Promise<void>; invalido: string | null }>({
    dirty: false,
    autoSave: () => Promise.resolve(),
    invalido: null,
  });
  useEffect(() => {
    ultimoParaGuardarRef.current = { dirty, autoSave, invalido: validateLocal() };
  });
  /**
   * ⭐ ESPERA A QUE LO EDITADO QUEDE EN LA BASE antes de que el paso 1 la lea (revisión adversarial,
   * 2026-09-24): el guardado en vuelo, y si después sigue quedando algo sin mandar, uno más con el
   * estado de ESTE momento. null = guardado; si no, por qué no se pudo (el paso 1 no arranca: leería
   * una foto que no es la que el CSE tiene enfrente).
   */
  const esperarQueSeGuarde = async (): Promise<string | null> => {
    const unRespiro = () => new Promise<void>((r) => window.setTimeout(r, 60));
    for (let vuelta = 0; vuelta < 6; vuelta++) {
      const enVuelo = guardadoEnVueloRef.current;
      if (enVuelo) {
        await enVuelo;
        await unRespiro(); // que la pantalla adopte lo que devolvió el guardado
        continue;
      }
      const ultimo = ultimoParaGuardarRef.current;
      if (!ultimo.dirty) return null;
      if (ultimo.invalido) return ultimo.invalido;
      // T1: con el guardado trabado por una foto vieja, el motivo es ése (recargar), no «revísalo».
      if (guardadoBloqueadoRef.current) return MENSAJE_CRONOGRAMA_CAMBIO;
      if (editSeq.current === lastFailedSeqRef.current) break;
      await ultimo.autoSave();
      await unRespiro();
    }
    return ultimoParaGuardarRef.current.dirty
      ? "No se pudo guardar lo último que cambiaste en el cronograma: revísalo y vuelve a intentar."
      : null;
  };

  // Fijar/cambiar la fecha de arranque desde el Gantt: actualiza el preview (fechas
  // reales) y marca dirty — se PERSISTE con "Guardar cronograma", no al instante.
  const setAnchorFromGantt = (ymd: string) => {
    /* Mover el arranque corre TODAS las fechas del proyecto, y la que importa afuera es la de
       cierre. El chip del encabezado ya la muestra actualizada, pero el toast dice el DELTA —
       que es lo que uno quiere saber justo después de tocar el calendario (Tanda J).
       Solo para el ancla: la duración se edita tecleando y un toast por tecla es ruido que
       enseña a ignorar los toasts. Para eso está el chip, que es continuo. */
    const aviso = describeEndShift(
      projectedEnd(anchor || null, phases),
      projectedEnd(ymd || null, phases),
    );
    pushTimelineUndo("Fecha de inicio cambiada", `${undoScope}|anchor`);
    setAnchor(ymd);
    markDirty();
    if (aviso) toast.info(aviso);
  };

  // Fijar/soltar el cierre a mano desde el Gantt (Tanda K): "" vuelve a seguir el proyectado.
  // Igual que el arranque, se PERSISTE con el autosave, no al instante — el picker solo marca dirty.
  const setCloseOverrideFromGantt = (ymd: string) => {
    pushTimelineUndo(ymd ? "Cierre fijado a mano" : "Cierre vuelto a automático", `${undoScope}|closeOverride`);
    setCloseOverride(ymd);
    markDirty();
  };


  /* ── Proponer el detalle del cronograma (tareas por semana) ─────────────────────
     ⛔ Las DOS puertas —la primera generación y «Regenerar todo el cronograma»— piden lo mismo:
     una PROPUESTA que el CSE cura antes de que se escriba una sola fila. Hasta el 2026-08-16 la
     primera escribía DIRECTO: era la única del cronograma que entraba sin que nadie la mirara, y
     justo la que más tareas crea. Ahora las dos terminan en la misma propuesta, y el servidor ya
     no tiene una rama que persista sin curar.

     ⭐ UNA SOLA PROPUESTA, SIN ESPERAR AL CSE ENTRE LOS PASOS (E2a del borrador, 2026-09-25).
     Paso 1: POST /timeline/estructura revisa si las reuniones, notas e instrucciones elegidas cambian
     FASES o TIEMPOS; si propone algo, lo guarda como `borrador-v1` y devuelve su token. Paso 2:
     POST /analyze con `borrador: { token, version }` (detached) arma las tareas sobre la estructura
     PROPUESTA y las suma a ESA propuesta; sin token (sin material, sin cambios, o si el paso 1
     falló) crea la suya. La pantalla no espera la corrida: trae la propuesta «armando» y desde ahí la
     sigue el borrador (su línea y `useAgentRun`). Hasta E2a el paso 2 esperaba a que el CSE
     decidiera las fases, y su resultado vivía solo en memoria (un acordeón aparte).
     ⛔ La continuación (`saltarEstructura`: «Armar las tareas», «Volver a intentar», la línea que
     las ofrece) SIEMPRE salta el paso 1: si no, re-propondría fases en bucle. Y una falla del paso 1
     nunca traba al CSE: sigue con las tareas. */
  const pedirPropuestaDeDetalle = async (
    modo: "primera" | "regen",
    /* `ajustarALoVendido` (2026-11-18): el botón del aviso de los límites. El paso 1 corre aunque no haya material
       elegido, con el pedido de que el plan entre en lo vendido (puede juntar fases sin empezar). */
    opts?: { saltarEstructura?: boolean; ajustarALoVendido?: boolean },
  ) => {
    await flushDocBrief();
    setOfrecerTareas(false);
    /* La propuesta a la que el paso 2 le suma sus tareas: su token y la versión que se VE (si el
       servidor la reescribió en el medio, no marca nada y responde 409). null = ninguna: el paso 2
       crea la suya, y solo si no hay otra guardada. */
    let token: string | null = null;
    let version: number | null = null;
    /* Lo que notó el paso 1 sin proponer: viaja en el pedido con token null y nace dentro del borrador
       vacío (así la barra lo muestra y sobrevive a recargar o a descartar). Revisión de E2a. */
    let observacionesDelPaso1: string[] = [];
    if (opts?.saltarEstructura) {
      /* «Armar las tareas» / «Volver a intentar»: sobre la propuesta de la pantalla, cuyas tareas
         faltan o fallaron. Sin un `borrador-v1` en pantalla (la línea que las ofrece después de
         aplicar o descartar), sobre ninguna. */
      if (esBorradorV1(proposal)) {
        /* E3: cada casilla sube la versión: primero que se guarde lo marcado (si no se pudo, ya se dijo),
           y la versión es la de DESPUÉS (la del hook, no la de la closure del clic). */
        if (await revisionRef.current.esperarCasillas()) return;
        token = proposalMeta.current.runId;
        version = revisionRef.current.version;
      }
      /* Sin propuesta en pantalla (después de descartar el vacío que falló, o de aplicar una sin sus
         tareas): lo que muestra la franja viaja y nace dentro del borrador nuevo. Cierre de la revisión
         de E2a: la oferta de armarlas lo dejaba afuera, y al recargar se perdía. */
      if (token === null) observacionesDelPaso1 = observacionesParaElPaso2(observacionesDeLaFranjaEnPantalla);
    } else {
      /* ⛔ UN BORRADOR POR PROYECTO: con una propuesta sin decidir (del handoff, o de otro «Regenerar
         todo»), primero esa. Pedir otra daría 409, y las tareas se armarían sobre fases que el CSE
         todavía no aceptó ni descartó. E2b: el aviso es siempre el mismo, y nada sigue solo al
         decidirla (se fue la cadena vieja). */
      if (hayBorrador) {
        document.getElementById("cronograma-propuesta")?.scrollIntoView({ behavior: "smooth", block: "start" });
        toast.info(AVISO_PROPUESTA_PENDIENTE);
        return;
      }
      /* El paso 1 lee la BASE: primero tiene que estar ahí lo que el CSE editó, también lo que un
         autoguardado EN VUELO todavía está mandando (antes solo se miraba `dirty && !saving`, y
         con un PUT en curso la ruta leía la foto de antes: la propuesta revertía lo recién
         cambiado). Si no se puede guardar, el paso 1 no arranca. */
      const sinGuardar = await esperarQueSeGuarde();
      if (sinGuardar) {
        toast.error(sinGuardar);
        return;
      }
      setObservacionesPaso1([]);
      setArmando({ paso: 1, modo });
      let respuesta: RespuestaDeEstructura;
      let estructura: { proposal?: unknown; runId?: unknown; observaciones?: unknown } = {};
      try {
        const res = await fetch(
          `/api/projects/${projectId}/timeline/estructura`,
          opts?.ajustarALoVendido
            ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ajustarALoVendido: true }) }
            : { method: "POST" },
        );
        const d = await res.json().catch(() => ({}));
        estructura = d ?? {};
        respuesta = {
          status: res.status,
          estado: d?.estado,
          message: d?.message,
          acordadoSinEntrar: d?.acordadoSinEntrar,
          runId: d?.runId,
          error: d?.error,
          observaciones: d?.observaciones,
        };
      } catch {
        respuesta = { red: true };
      }
      const paso = pasoTrasEstructura(respuesta);
      if (paso.paso === "detener") {
        // Sin permiso, o el paso 1 ya corre para este proyecto (otra pestaña u otra persona).
        setArmando(null);
        toast.error(paso.mensaje);
        return;
      }
      if (paso.paso === "decidir") {
        /* 409: YA hay una propuesta sin decidir (del handoff, o de una revisión que se pidió en otra
           pestaña o la pidió otra persona). ⛔ NO se arma el detalle —la corrida más cara del
           cronograma— sobre fases que nadie decidió (revisión adversarial, 2026-09-24): se trae esa
           propuesta a la pantalla y se dice que primero se decide. E2b: nada sigue solo al decidirla. */
        await traerPropuestaPendiente();
        setArmando(null);
        toast.info(AVISO_PROPUESTA_PENDIENTE);
        window.setTimeout(
          () => document.getElementById("cronograma-propuesta")?.scrollIntoView({ behavior: "smooth", block: "start" }),
          150,
        );
        return;
      }
      if (paso.token) {
        /* La propuesta de fases ya está GUARDADA (recargar no la pierde): se muestra enseguida, con
           sus tareas «faltan», y el paso 2 se las suma sin esperar al CSE. Versión 0: la que acaba de
           escribir el paso 1. */
        token = paso.token;
        version = 0;
        proposalMeta.current = { runId: paso.token };
        setProposal(estructura.proposal as PropuestaGuardada);
        setTareasDelBorrador({ estado: "faltan", fase: null, motivo: null, token: paso.token, corrida: null });
        bumpGpsRefresh();
        window.setTimeout(
          () => document.getElementById("cronograma-propuesta")?.scrollIntoView({ behavior: "smooth", block: "start" }),
          150,
        );
      } else {
        observacionesDelPaso1 = observacionesParaElPaso2(estructura.observaciones);
        setObservacionesPaso1(observacionesDelPaso1);
      }
      if (paso.aviso) toast.info(paso.aviso);
    }
    /* ── PASO 2: las tareas, DETACHED y sobre la propuesta. La respuesta vuelve apenas la corrida
       arranca y el borrador queda «armando»: desde ahí lo sigue el borrador (la línea de arriba del
       Gantt y `useAgentRun`), no esta función. */
    setArmando({ paso: 2, modo });
    if (modo === "primera") maybeRequestPermission();
    setError(null);
    try {
      const label = modo === "primera" ? "Detalle de cronograma" : "Regenerar cronograma completo";
      const res = await fetch(`/api/clients/${clientId}/analyze`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          stage: 1, step: 0, stepLabel: label, sectionLabel: label,
          agentId: "agent-timeline-detail", projectId,
          async: true,
          borrador: { token, version, observaciones: token === null ? observacionesDelPaso1 : undefined },
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        // La propuesta quedó «armando», con su corrida: se trae, y el seguimiento la toma.
        await traerPropuestaPendiente();
      } else if (res.status === 409) {
        /* La propuesta cambió en el medio (se aplicó, se descartó, entró otra, o ya se están armando
           sus tareas): no se lanzó ninguna corrida. Se trae la que está y se dice por qué. */
        await traerPropuestaPendiente();
        toast.info(data?.message ?? data?.error ?? AVISO_PROPUESTA_PENDIENTE);
      } else {
        const msg = data?.message ?? data?.error ?? "No se pudo armar la propuesta de tareas.";
        /* Sin aviso del sistema acá (E2a): la corrida la anuncia el centro de corridas, y el aviso
           del cronograma sale solo del seguimiento de la corrida de las tareas (un solo aviso). */
        if (modo === "primera") setError(msg);
        else toast.error(msg);
      }
    } catch {
      const msg = "Error de conexión al armar la propuesta de tareas.";
      if (modo === "primera") setError(msg);
      else toast.error(msg);
    } finally {
      setArmando(null);
    }
  };

  /* ── «REGENERAR» DE UNA FASE (E2b del borrador, 2026-09-25) ─────────────────────────────────────
     El mismo camino que el paso 2 de «Regenerar todo»: POST /analyze DETACHED con `borrador` sin token,
     que nace como una propuesta vacía con `soloFase` y se llena con las tareas de ESA fase. Se revisa en
     la barra de arriba del Gantt y se aplica con /borrador/aplicar. El alcance lo decide el servidor con
     lo que guardó, no este pedido. Hasta E2b era una vista previa en memoria (un modal de dos columnas
     aplicado por /timeline/phases/…/apply, sin token ni versión).
     ⛔ Primero se espera el guardado: si un cambio de nombre o de semanas de la fase llega a la base
     después de que la IA la leyó, todas sus tareas chocan. */
  const pedirRegenerarFase = async (phase: GanttPhase) => {
    await flushDocBrief();
    if (!phase.id || proposal || armando !== null || ocupado.activo) return;
    const sinGuardar = await esperarQueSeGuarde();
    if (sinGuardar) {
      toast.error(sinGuardar);
      return;
    }
    setOfrecerTareas(false);
    setArmando({ paso: 2, modo: "regen", soloFase: phase.id });
    try {
      const res = await fetch(`/api/clients/${clientId}/analyze`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          stage: 1, step: 0, stepLabel: "Regenerar fase", sectionLabel: "Regenerar fase",
          agentId: "agent-timeline-detail", projectId, regeneratePhaseId: phase.id, async: true,
          borrador: { token: null, version: null },
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok || res.status === 409) {
        // La propuesta quedó «armando» (o ya había otra): se trae, y el seguimiento la toma.
        await traerPropuestaPendiente();
        if (!res.ok) toast.info(data?.message ?? AVISO_PROPUESTA_PENDIENTE);
      } else {
        toast.error(data?.message ?? data?.error ?? "No se pudo pedir la propuesta de esa fase.");
      }
    } catch {
      toast.error("Error de conexión al pedir la propuesta de esa fase.");
    } finally {
      setArmando(null);
    }
  };


  /* E2a (2026-09-25): se fue `applyAllRegen` (el aplicar del acordeón de «Regenerar todo», por
     /timeline/detail/apply-all). Las tareas de la propuesta se aplican con sus fases en
     `aplicarBorrador` (POST /timeline/borrador/aplicar), que también encadena la reevaluación del
     avance cuando tocó tareas. apply-all fue una lápida hasta E4, que la borró. */

  // El detalle (tareas) ya NO se auto-genera en silencio: lo crea el CTA explícito
  // "Generar cronograma" (#2). Ver el portal de acciones más abajo.

  /* E4 (2026-09): acá vivía el pedido de «Pedir cambio con IA» (instrucción → propuesta en memoria →
     aplicar/descartar desde su banner). Se retiró: todo cambio con IA pasa por el chat, que acuerda
     operaciones (abajo) o, con una propuesta abierta, la edita (`pasarALaPropuesta`). */

  /**
   * ⭐ EL CAMINO RÁPIDO: las operaciones acordadas en el chat se ejecutan acá, sin volver a
   * llamar a ningún modelo.
   *
   * Medido el 2026-08-20: pedirle al modelo que reescribiera el cronograma entero tardaba
   * **217 segundos**; el ejecutor tarda **1 ms**. Y no es solo velocidad — reescribir todo para
   * cambiar una duración soltó el `startWeek` de seis fases y corrió el cierre 70 días. Una
   * operación toca lo que nombra.
   *
   * ⛔ NO ES UN SEGUNDO CAMINO DE ESCRITURA: produce el payload y lo manda al MISMO PUT, con su
   * rescate de progreso, su reparación de semanas y su auditoría.
   */
  const aplicarOperacionesAcordadas = async (
    ops: Operacion[],
    resumen: string,
    /* Las líneas de lo mandado, alineadas con `ops` (revisión de E3, #19): el rechazo las cita. */
    lineas?: readonly string[],
  ): Promise<{ fallo: string | null; avisos: string[] }> => {
    /* ⛔ CON CAMBIOS DE FASES SIN DECIDIR, EL CHAT NO APLICA (2026-09-23). Este camino guarda con
       un PUT con motivo, y ese PUT borraba `pendingProposal`: las sugerencias del handoff o de las
       reuniones se perdían a mitad de la revisión y la cadena de «Regenerar todo» quedaba esperando
       un paso 2 que nunca llegaba. Desde E1 el servidor además responde 409 (timeline/route.ts),
       pero la pantalla frena antes y dice por qué; el acuerdo sigue ahí para aplicarlo después.
       Con el borrador VACÍO que espera sus tareas no hay nada que decidir todavía: se dice que la IA
       las está armando (revisión de E2a: mandaba a decidir una propuesta que no estaba). Y si su
       corrida ya falló o quedó colgada, que hay que descartarlo: «espera» no tenía salida (cierre de
       la revisión). */
    if (hayBorrador) {
      const vacio = estadoDelVacio(proposal, estadoDeLasTareasEnPantalla);
      return {
        fallo:
          vacio === "armando"
            ? esperaEnCurso("la IA está armando las tareas")
            : vacio === "fallo"
              ? CHAT_CON_EL_VACIO_FALLIDO
              : /* E3 P5: se acordó para el cronograma de hoy y la propuesta llegó después: se pide de
                   nuevo y va a la propuesta. */
                ACUERDO_PARA_EL_VIGENTE,
        avisos: [],
      };
    }
    /* ⛔ NI MIENTRAS LA IA CALCULA (2026-09-24). El chat queda usable durante una espera —su cajón
       está encima del velo, a propósito—, pero escribir en ese rato es el riesgo exacto por el que
       el cronograma se bloquea: la propuesta que llega después se calculó sobre la versión anterior,
       y como la foto se toma al recibirla, lo que escribió el chat no aparecería como choque y
       «Aplicar todo» lo revertiría. Antes lo frenaba una ventana que tapaba la página; ya no está. */
    if (ocupado.activo) {
      return { fallo: esperaEnCurso(ocupado.rotulo), avisos: [] };
    }
    /* ⛔ Ni mientras ESTA pantalla pide la propuesta de «Regenerar todo» (E2a): la espera ya no
       bloquea (queda en el servidor), pero la propuesta que llega se calculó sobre la versión de
       antes y lo que escribiera el chat quedaría debajo de ella. */
    if (armando !== null) {
      return { fallo: esperaEnCurso("armando la propuesta del cronograma"), avisos: [] };
    }
    const { payload, avisos, rechazadas } = aplicarOperaciones(
      fasesParaOperaciones,
      anchor || null,
      ops,
    );
    /* ⛔ Una operación rechazada NO se ignora: el CSE ya leyó y aprobó esa línea, así que
       aplicar el resto en silencio sería aplicar algo distinto de lo que confirmó. */
    if (rechazadas.length > 0) {
      /* ⚠ Con lotes de doce operaciones, «no se pudo aplicar: esa tarea no existe» no dice
         CUÁL de las doce. El índice sale gratis: `rechazar` empuja la MISMA referencia que se
         está iterando, así que `indexOf` da la posición exacta en lo MANDADO, y con ella se cita
         la línea que la persona leyó (revisión de E3, #19: el número contaba solo lo marcado). */
      const conIndice = rechazadas.map((r) => ({ indice: ops.indexOf(r.operacion), motivo: r.motivo }));
      // El índice es la posición en lo mandado; `lineas` viene alineada con `ops` (`loQueSeManda`).
      const motivo = textoDeLosRechazos(conIndice, lineas);
      setError(`No se pudo aplicar: ${motivo}`);
      return { fallo: motivo, avisos };
    }
    setApplying(true);
    setError(null);
    try {
      const res = await fetch(`/api/projects/${projectId}/timeline`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...payload,
          reason: resumen || "Cambio acordado con Nexus",
          kind: "AI_ASSIST",
          instruction: resumen || null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const motivo =
          res.status === 409 && data?.code === "PROPUESTA_ABIERTA"
            ? await anteLaPropuestaGuardada()
            : (data?.details?.[0] ?? data?.error ?? "el cronograma rechazó el cambio");
        setError(motivo);
        return { fallo: motivo, avisos };
      }
      /* Los avisos del PUT (tareas reubicadas) se suman a los del ejecutor: los dos son «el
         sistema hizo algo además de lo pedido». */
      const delPut: string[] = Array.isArray(data?.avisos) ? data.avisos : [];
      // T2: el chat escribió el cronograma: la pila de deshacer (de antes) se vacía. Sin aviso: lo cuenta el hilo.
      await recargarTrasEscribir({ avisar: false });
      return { fallo: null, avisos: [...avisos, ...delPut] };
    } catch {
      const motivo = "Error de conexión al aplicar el cambio.";
      setError(motivo);
      return { fallo: motivo, avisos };
    } finally {
      setApplying(false);
    }
  };

  /* E3 P5: devuelve cómo terminó: «descartada» (el servidor la borró),
     «otra» (la guardada ya era otra: no se borró nada) o «fallo» (el DELETE no anduvo, o ya había uno en
     curso). El chat da éxito SOLO con «descartada»; la barra no mira el resultado.
     Revisión de E3 (#24): `token` = qué propuesta se quiere descartar (el chat manda la del ACUERDO); sin él,
     la de la pantalla. `desdeElChat`: el fallo lo dice el chat, no un toast (#14).
     Revisión de E4 (#1): `ilegible` = se descarta lo que esta versión no sabe leer. El servidor guarda una copia
     y, si lo guardado ya es un v1 (se convirtió en el medio), responde 409: se trae y no se borra. */
  const discardProposal = async (
    reason?: string,
    opts?: { token?: string | null; desdeElChat?: boolean; ilegible?: boolean },
  ): Promise<"descartada" | "otra" | "fallo"> => {
    /* Revisión de E2b: la oferta de las tareas es de lo que se resolvió ANTES. Resolver otra propuesta
       (la del handoff que la tapaba) la apaga: si no, volvía a aparecer después de este «Descartar».
       Si corresponde, `pasoTrasResolver` la vuelve a prender abajo. */
    setOfrecerTareas(false);
    /* Se leen ANTES de limpiar: de dónde salió (lo que notó la IA de las reuniones se junta en la
       franja) y lo que decide si se ofrecen las tareas. */
    const origenDescartado = origenDePropuesta(proposal);
    // Lo que el CSE ya cerró en la franja (la de este borrador vacío) no vuelve a aparecer al descartarlo.
    // E4: se leen del borrador ya leído (`leerBorrador`), no del JSON crudo.
    const observacionesDescartadas =
      franjaCerradaPara !== null && franjaCerradaPara === proposalMeta.current.runId ? [] : (revision.borrador?.observaciones ?? []);
    // E2a: el estado de las tareas de la que se descarta (null = no esperaba tareas), ANTES de limpiar.
    const tareasDescartadas = tareasEnPantalla?.estado ?? null;
    /* Revisión de E2a: la corrida que armaba sus tareas (su seguimiento sigue vivo: al terminar no
       avisa nada de una propuesta que el CSE descartó a propósito) y si traía cambios de fases (con
       ellos, descartar no ofrece las tareas: el CSE rechazó esas fases). E2b: y si era «Regenerar» de
       una fase (nunca se ofrece: «Volver a intentar» lanzaría una corrida de todas las fases).
       Revisión de E2c: y la de su RECÁLCULO (`corridasDeLaPropuesta`): si en ese rato entraba otra
       propuesta, avisaba «Listas las tareas recalculadas…» sobre la otra. */
    const corridasDescartadas = corridasDeLaPropuesta(tareasEnPantalla);
    const conFasesLaDescartada = traeCambiosDeFases(proposal);
    const soloFaseLaDescartada = !!revision.borrador?.soloFase;
    /* La propuesta está persistida en `pendingProposal`: se limpia en el servidor para que no reaparezca
       al recargar, y solo si es la misma que esta pantalla tiene enfrente (`runId`: la ruta responde 409
       si es otra). E4 (2026-09): se fue la rama de la vista previa en memoria de «Pedir cambio con IA»
       (descartarla no tocaba el servidor).
       Revisión de E3 (#14): el estado local ya NO se limpia pase lo que pase. Qué se hace con cada
       respuesta lo decide `trasElDescarte` (puro, con su tabla): si el DELETE falló a mano, la propuesta
       sigue guardada y sigue en pantalla, así «vuelve a intentar» es cierto. */
    let respuesta: { ok: boolean; status: number } | null = null;
    // Un doble clic (o el descarte automático encima del manual): el primer DELETE sigue en curso.
    if (descartandoRef.current) return "fallo";
    descartandoRef.current = true;
    setDescartando(true);
    try {
      const res = await fetch(`/api/projects/${projectId}/timeline/proposal`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        // Tanda M — `reason` es opcional: solo el auto-descarte silencioso lo manda, para
        // dejar un log server-side con la corrida que se evaporó (ver la ruta).
        body: JSON.stringify({
          runId: opts?.token !== undefined ? opts.token : proposalMeta.current.runId,
          ...(reason ? { reason } : {}),
          ...(opts?.ilegible ? { ilegible: true } : {}),
        }),
      });
      respuesta = { ok: res.ok, status: res.status };
    } catch {
      /* Sin conexión: `respuesta` queda en null (es un fallo). */
    } finally {
      descartandoRef.current = false;
      setDescartando(false);
    }
    const tras = trasElDescarte(respuesta, !!reason);
    /* Solo se olvida lo recordado si el servidor ya no tiene ESTA propuesta (borrada, o ya era otra). Si el
       DELETE falló, la propuesta sigue guardada, y lo desmarcado con ella. */
    if (tras.olvidar) revisionRef.current.olvidar();
    // Descartada a mano mientras se armaban (o se recalculaban) sus tareas: sus corridas terminan sin aviso.
    if (tras.olvidar && !reason) for (const c of corridasDescartadas) CORRIDAS_ANUNCIADAS.add(c);
    if (!tras.soltar) {
      /* El DELETE no anduvo (sin conexión, un error del servidor, la sesión vencida): la propuesta sigue
         guardada y sigue acá, con su barra y el botón del chat vivos para reintentar. */
      if (!opts?.desdeElChat) toast.error(MOTIVO_NO_SE_DESCARTO);
      return "fallo";
    }
    proposalMeta.current = { runId: null };
    setProposal(null);
    setTareasDelBorrador(null);
    /* ⚠ Sin esto el cartel ámbar del widget queda encendido sobre una propuesta que ya no existe.
       Con el bug de refresco casi no se veía (la propuesta ni llegaba a cargarse); ahora que
       aparece siempre, un cartel fantasma se leería como que el arreglo no sirvió. */
    bumpGpsRefresh();
    if (tras.resultado === "otra") {
      /* La guardada ya no es la que se descartó (otra la reemplazó): no se borró nada, se trae la que
         está y no se ofrece nada por la descartada. */
      void traerPropuestaPendiente();
      return "otra";
    }
    if (origenDescartado === "contexto") {
      /* Se JUNTAN, no se reemplazan: el borrador vacío del paso 2 pudo nacer sin observaciones, y
         reemplazar borraba lo que notó el paso 1 (revisión de E2a). */
      setObservacionesPaso1((previas) => juntarObservaciones(previas, observacionesDescartadas));
    }
    /* E2b (2026-09-25): descartar NUNCA pide las tareas solo (se fue la cadena vieja, que las pedía al
       descartar la propuesta de las reuniones). Solo se OFRECEN tras descartar el borrador vacío cuya
       corrida falló; nunca con cambios de fases (el CSE los rechazó) ni con «Regenerar» de una fase. */
    const siguiente = pasoTrasResolver({
      como: "descartar",
      tareas: tareasDescartadas,
      conCambiosDeFases: conFasesLaDescartada,
      soloFase: soloFaseLaDescartada,
    });
    if (siguiente === "ofrecer") {
      setOfertaConFases(conFasesLaDescartada);
      setOfrecerTareas(true);
    }
    return tras.resultado;
  };

  // ── APLICAR LA PROPUESTA DE FASES (la del handoff, o la de las reuniones) ─────────────────────
  // Una sola vez y entera: lo marcado se escribe; lo desmarcado y lo que choca con una edición
  // posterior se descartan con ella. El servidor decide (POST /timeline/borrador/aplicar): recalcula
  // el plan en su transacción y, si no es la lista que ves, no escribe nada.
  /* E3 P5: también lo aplica el chat («aplícala»), con la lista que se ACORDÓ (`acordada`: su versión y
     su huella). La línea del chat fue la confirmación: sin diálogo ni toasts, y el resultado vuelve al
     chat (`{ fallo, avisos, destino }`). La barra lo sigue llamando sin nada (y con `void`). */
  const aplicarBorrador = async (opts?: {
    acordada?: { version?: number; huella?: string };
    desdeElChat?: boolean;
  }): Promise<ResultadoDeAplicar> => {
    const desdeElChat = !!opts?.desdeElChat;
    const resultado = (fallo: string | null, avisos: string[] = []): ResultadoDeAplicar => ({
      fallo,
      avisos,
      destino: "cronograma",
    });
    /* Lo que la barra dice con un toast, el chat lo recibe como el motivo del fallo. */
    const decir = (motivo: string, tono: "error" | "info" = "error"): ResultadoDeAplicar => {
      if (!desdeElChat) {
        if (tono === "info") toast.info(motivo);
        else toast.error(motivo);
      }
      return resultado(motivo);
    };
    // Con un descarte en curso, aplicar caería en el 409 de «la propuesta cambió».
    if (aplicandoBorrador || descartandoRef.current || !revisionRef.current.resumen) return resultado(MOTIVO_SIN_APLICAR);
    setAplicandoBorrador(true);
    // Revisión de E2b: la oferta de antes se apaga (ver `discardProposal`); `pasoTrasResolver` decide la de esta.
    setOfrecerTareas(false);
    /* Qué notó la IA y lo que decide si se ofrecen las tareas: se leen ANTES de limpiar la propuesta
       (después ya no está). E2b: si traía fases y si era «Regenerar» de una fase. */
    const observacionesDeLaPropuesta = revisionRef.current.resumen.observaciones;
    const conFasesLaResuelta = traeCambiosDeFases(proposal);
    const soloFaseLaResuelta = !!revisionRef.current.borrador?.soloFase;
    // E2a: el estado de sus tareas (null = no esperaba tareas), ANTES de limpiar la propuesta.
    const tareasResueltas = tareasEnPantalla?.estado ?? null;
    // Revisión de E2c: sus corridas (la del armado y la del recálculo), para darlas por avisadas al aplicar.
    const corridasResueltas = corridasDeLaPropuesta(tareasEnPantalla);
    let siguiente: "nada" | "ofrecer" = "nada";
    let final = resultado(null);
    try {
      /* Lo que editaste a mano tiene que estar en la base ANTES: el servidor compara contra ella. Si
         no se puede guardar, no se aplica (compararía contra otra cosa que la que ves). */
      const sinGuardar = await esperarQueSeGuarde();
      if (sinGuardar) return decir(sinGuardar);
      /* E3: lo que marcaste también tiene que estar guardado: cada casilla sube la versión que viaja. Si
         no se pudo, ya se dijo y la lista volvió a lo del servidor: no se aplica algo que no viste. */
      const sinCasillas = await revisionRef.current.esperarCasillas();
      if (sinCasillas) return resultado(sinCasillas);
      /* E3 P5: desde el chat se aplica EXACTAMENTE la lista que se acordó (D7): la versión de la pantalla
         tiene que ser la acordada. Si la pantalla va atrás (otra computadora marcó, o el chat editó), se
         trae la guardada y se compara una vez más; si es otra, no se escribe nada. */
      if (desdeElChat) {
        const acordada = opts?.acordada?.version ?? null;
        if (acordada !== null && (revisionRef.current.version ?? -1) < acordada) {
          await traerPropuestaPendiente();
          await new Promise<void>((r) => window.setTimeout(r, 60));
        }
        if (acordada === null || revisionRef.current.version !== acordada) return resultado(MOTIVO_PROPUESTA_CAMBIO_DESDE_EL_ACUERDO);
      }
      /* Lo ÚLTIMO de la revisión (el guardado de recién pudo mover lo vivo): la lista y la huella que
         viajan son las de este momento. Y el historial de deshacer se limpia antes: un «deshacer» a
         mitad del aplicar mandaría el cronograma de antes por encima del aplicado. */
      await new Promise<void>((r) => window.setTimeout(r, 60));
      const { resumen, sin, forzadas } = revisionRef.current;
      if (!resumen) return resultado(MOTIVO_SIN_APLICAR);
      /* E2c: con un bloqueo (tareas que se recalculan o se arman) no se manda nada: el servidor lo
         rechazaría igual. La pantalla ya lo dice; esto cubre un clic que llegó justo antes. */
      if (resumen.bloqueo) {
        return decir(resumen.bloqueo, "info");
      }
      clearScope(undoScope);
      const res = await fetch(`/api/projects/${projectId}/timeline/borrador/aplicar`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        /* `token`: la propuesta que tienes ENFRENTE. Si la guardada es otra (el handoff la reemplazó,
           o se resolvió en otra pestaña), la ruta no aplica nada y responde 409.
           `version` (E2a): la del `borrador-v1` que ves. E4: sin `foto` (ya no hay formato viejo que
           convertir; la ruta la tolera si una pestaña de antes la manda). Si el servidor lo
           reescribió en el medio (llegaron las tareas), responde 409 PROPUESTA_CAMBIO con la nueva,
           que se trae abajo: sin ella, un «Aplicar» caía una y otra vez en PLAN_CAMBIO (el `load` no
           reemplaza la propuesta de la pantalla).
           `forzar` (E2c): las fases desfasadas de «Aplicar de todos modos»: sus tareas van tal cual.
           E3 P5: desde el chat, la huella ACORDADA (la lista que se leyó en la línea), lo desmarcado del
           servidor (con lo que se calculó esa huella) y nada forzado: si el plan de ahora no es ese, la
           ruta responde PLAN_CAMBIO y no escribe nada. */
        body: JSON.stringify({
          token: proposalMeta.current.runId,
          sin: desdeElChat ? (excluidosDelGuardado(proposalRef.current) ?? [...sin]) : [...sin],
          huella: opts?.acordada?.huella ?? resumen.huella,
          version: revisionRef.current.version,
          forzar: desdeElChat ? [] : [...forzadas],
        }),
      });
      if (res.status === 409) {
        const d = await res.json().catch(() => ({}));
        const motivo = desdeElChat
          ? d?.error === "PLAN_CAMBIO"
            ? MOTIVO_CRONOGRAMA_CAMBIO_DESDE_EL_ACUERDO
            : MOTIVO_PROPUESTA_CAMBIO_DESDE_EL_ACUERDO
          : (d?.message ?? "La propuesta o el cronograma cambiaron mientras la revisabas: revisa la lista actualizada.");
        if (!desdeElChat) toast.error(motivo);
        if (d?.error === "PLAN_CAMBIO") {
          /* La misma propuesta, otro cronograma (otra pestaña u otra persona): se recarga lo vivo y
             la lista se recalcula contra el mismo `desde` (lo nuevo aparece como choque). */
          await load();
        } else {
          await traerPropuestaPendiente();
        }
        return resultado(motivo);
      }
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        return decir(d?.message ?? d?.error ?? "No se pudo aplicar la propuesta.");
      }
      const d = (await res.json()) as {
        aplicadas: number;
        total: number;
        pendientes?: number;
        avisos?: string[];
        /** E2a: las tareas creadas + las quitadas. Con alguna, el avance se vuelve a evaluar. */
        tareasTocadas?: number;
      };
      const avisosDelAplicar: string[] = Array.isArray(d.avisos) ? d.avisos : [];
      /* E3 P5: desde el chat no hay toasts: el desenlace del hilo lo dice (con los avisos). */
      if (!desdeElChat) {
        toast.success(
          d.aplicadas === d.total
            ? `Propuesta aplicada: ${plural(d.aplicadas, "cambio", "cambios")}.`
            : `Se aplicaron ${d.aplicadas} de ${d.total} cambios; el resto quedó fuera.`,
        );
        /* Las tareas que se corrieron porque su fase se acortó: el CSE tiene que enterarse de que se
           mudaron a la última semana. */
        for (const aviso of avisosDelAplicar) toast.info(aviso, { duration: 12000 });
      }
      final = resultado(null, avisosDelAplicar);
      // La propuesta ya no existe: se vacía ANTES de recargar (el load la toma con `prev ?? …`), y
      // lo que se recordaba de ella (lo desmarcado) se olvida.
      revisionRef.current.olvidar();
      // Sus corridas no avisan nada de una propuesta que ya se aplicó (ni sobre la próxima que entre).
      for (const c of corridasResueltas) CORRIDAS_ANUNCIADAS.add(c);
      proposalMeta.current = { runId: null };
      setProposal(null);
      setTareasDelBorrador(null);
      await load();
      /* T2: la pila ya se vació antes de aplicar (arriba); esto se lleva también lo que se haya registrado
         mientras tanto, y avisa si había algo (desde el chat, no: lo cuenta el hilo). */
      vaciarElDeshacer(!desdeElChat);
      bumpGpsRefresh();
      /* E2a: si se crearon o quitaron tareas, el avance se vuelve a evaluar con el cronograma nuevo
         (lo mismo que hacía el camino viejo de «Regenerar todo» al aplicar). Best-effort: si falla,
         el cronograma ya quedó aplicado. Las fases nuevas solas no lo piden. */
      if (typeof d.tareasTocadas === "number" && d.tareasTocadas > 0) {
        const reevaluarElAvance = async () => {
          setChainingProgress(true);
          try {
            const pres = await fetch(`/api/projects/${projectId}/timeline/progress`, { method: "POST" });
            const pdata = await pres.json().catch(() => ({}));
            if (pres.ok && pdata?.status === "ok") {
              await load();
              toast.success("Avance re-evaluado con el cronograma nuevo — confirma abajo.");
            }
          } catch { /* best-effort, mismo criterio que el camino viejo */ }
          setChainingProgress(false);
        };
        /* Revisión de E3 (#10, #15): desde el chat, el botón termina apenas se aplicó (la re-evaluación es
           otra llamada a la IA, larga: la dice el velo del Gantt) y el hilo la cuenta como NOTA, aparte. Iba
           como aviso, y el hilo quedaba con «⚠ el editor hizo algo distinto», un desvío que no hubo. */
        if (desdeElChat) {
          final = { ...final, notas: [NOTA_AVANCE_REEVALUANDOSE] };
          void reevaluarElAvance();
        } else {
          await reevaluarElAvance();
        }
      }
      siguiente = pasoTrasResolver({
        como: "aplicar",
        tareas: tareasResueltas,
        conCambiosDeFases: conFasesLaResuelta,
        soloFase: soloFaseLaResuelta,
      });
    } catch {
      return decir("Error de conexión al aplicar la propuesta.");
    } finally {
      setAplicandoBorrador(false);
      /* E2c: la fuerza vale para ESTE aplicar. Uno fallido o con 409 no la deja puesta para el
         siguiente (crítica de datos #10.4). */
      revisionRef.current.forzar([]);
    }
    /* Las tareas no llegaron: se OFRECEN en la línea de arriba del Gantt, nunca se piden solas. E2b
       (2026-09-25): se fue la cadena vieja, que al aplicar la propuesta de las reuniones pedía sola el
       paso 2 (una corrida pagada que nadie apretó). */
    if (siguiente === "ofrecer") {
      setObservacionesPaso1((previas) => juntarObservaciones(previas, observacionesDeLaPropuesta));
      setOfertaConFases(conFasesLaResuelta);
      setOfrecerTareas(true);
    }
    return final;
  };

  // Propuesta de fases donde TODO ya está así (stale: anterior al guard de no-op, o el CSE ya
  // igualó el cronograma a mano) → no hay nada que decidir: se descarta sola, así no queda el
  // aviso fantasma en "Qué hacer acá". ⚠ Un choque NO la descarta: el ⚠ se tiene que ver.
  useEffect(() => {
    // `dirty` es clave: la lista se calcula contra el estado LOCAL, así que una edición sin
    // guardar que casualmente coincida con la propuesta la hacía desaparecer del server — y al
    // deshacer ya no volvía. Con cambios sin guardar no se descarta nada.
    /* E2a: ni mientras esta pantalla pide la propuesta (`armando`): la que acaba de llegar del paso 1
       espera sus tareas, y la regla del núcleo (`debeDescartarseSolo`) hace el resto. */
    if (hayBorrador && revision.nadaQueDecidir && !aplicandoBorrador && !loading && !dirty && !saving && armando === null) {
      void discardProposal("auto-zero-deltas");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hayBorrador, revision.nadaQueDecidir, loading, dirty, saving, armando]);

  /* ── EL SEGUIMIENTO DE LA CORRIDA QUE ARMA LAS TAREAS (E2a del borrador, 2026-09-25) ────────────
     Con la propuesta EN PANTALLA «armando», se sigue su corrida con `useAgentRun`: consulta cada 3 s
     y trae la fase que reporta, que pinta la línea de la barra. Al terminar se trae la propuesta
     guardada (con sus tareas, o ninguna si no propuso nada) y se avisa UNA sola vez: `track` marca la
     corrida como anunciada en el centro de corridas, así que el aviso es este. Recargar o volver a
     entrar a mitad de camino no lanza otra corrida: el GET trae «armando» y se sigue la misma.
     ⛔ El aviso del sistema del cronograma (`notifyAgentDone`) sale SOLO de acá: dos avisos por la
     misma corrida enseñan a ignorarlos.
     Revisión de E2a: qué se dice lo decide `desenlaceDelSeguimiento` (borrador.ts, con sus tests):
     nada si la propuesta guardada ya no es la de esta corrida (se descartó o entró otra), la causa en
     palabras del CSE y nunca el código de la corrida, y un solo aviso cuando una corrida colgada pasa a
     «fallo». Si el GET falla no se sabe nada: se vuelve a mirar, sin avisar ni darla por avisada.
     Los avisos, solo con `canEdit`: la barra, la línea y la vista de la propuesta son de quien edita.
     Quien solo mira también la sigue, pero en silencio: al terminar se relee el cronograma y su chip
     «Armando las tareas…» se apaga (cierre de la revisión de E2a: quedaba fijo hasta recargar). */
  const { phase: faseDelArmado, track } = useAgentRun(clientId);
  const siguiendoRef = useRef<string | null>(null);
  const [vueltaDelSeguimiento, setVueltaDelSeguimiento] = useState(0);
  /* E2c: también la del RECÁLCULO de las fases desfasadas (del mismo GET), con la del armado primero. */
  const corridaQueArma = tareasEnPantalla?.estado === "armando" ? tareasEnPantalla.corrida : tareasEnPantalla?.recalculo?.estado === "armando" ? tareasEnPantalla.recalculo.corrida : null;
  const puedeEditarRef = useRef(canEdit);
  useEffect(() => {
    puedeEditarRef.current = canEdit;
  });
  useEffect(() => {
    if (!corridaQueArma || siguiendoRef.current === corridaQueArma) return;
    const corrida = corridaQueArma;
    siguiendoRef.current = corrida;
    /* E2c: si es un recálculo, sus fases se nombran con lo de AHORA (al terminar ya no está en el GET). */
    const recalcula = tareasEnPantalla?.recalculo?.corrida === corrida ? tareasEnPantalla.recalculo.nombres : null;
    void (async () => {
      const r = await track(corrida);
      siguiendoRef.current = null;
      /* Se trae la guardada y se pone en pantalla. E4 (2026-09): ya no hay una vista previa en memoria
         que no se pueda pisar («Pedir cambio con IA» se retiró). */
      const leida = await traerPropuestaPendiente();
      const desenlace = desenlaceDelSeguimiento({
        corrida,
        estado: r.status,
        lectura: leida.ok ? { hayPropuesta: leida.propuesta !== null, tareas: leida.tareas, recalculo: leida.tareas?.recalculo ?? null } : null,
        aviso: r.timelineSyncError,
        recalculo: recalcula,
        // L2: si el CSE está escribiendo, la barra llega en «antes» (el hook, en el render de la llegada) y el aviso lo dice.
        escribiendo: esCampoDeEscritura(document.activeElement as HTMLElement | null),
      });
      if (desenlace.que === "seguir") {
        // Sigue «armando» (~6 min sin terminar) o el GET falló: se relee y se vuelve a seguir.
        setVueltaDelSeguimiento((n) => n + 1);
        return;
      }
      /* Revisión de E2b: lo que notó la IA en una corrida que terminó sin cambios va a la franja «La IA
         también notó»; el toast solo dice el desenlace y cuántas. Se JUNTA con lo que ya muestra. */
      const notadas = desenlace.que === "avisar" ? desenlace.observaciones : undefined;
      if (notadas && notadas.length > 0) setObservacionesPaso1((previas) => juntarObservaciones(previas, notadas));
      /* Quien solo mira: ya se releyó el cronograma (el chip dice lo de ahora). Los avisos son de quien
         edita, con el permiso de AHORA: `useMe` puede llegar después de que empezó el seguimiento. */
      if (!puedeEditarRef.current) return;
      /* Si el cronograma se desmontó y se volvió a montar a mitad de camino (cambiar de pieza), el
         seguimiento viejo y el nuevo terminan juntos: se avisa una sola vez por corrida. */
      if (CORRIDAS_ANUNCIADAS.has(corrida)) return;
      CORRIDAS_ANUNCIADAS.add(corrida);
      if (desenlace.que === "callar") return;
      if (desenlace.tono === "exito") toast.success(desenlace.texto);
      else if (desenlace.tono === "error") toast.error(desenlace.texto);
      else toast.info(desenlace.texto);
      void notifyAgentDone({ group: "cronograma", ok: desenlace.ok, url: cronogramaUrl });
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [corridaQueArma, vueltaDelSeguimiento]);
  /* Lo que ve la barra de las tareas: el estado del servidor (o «armando» mientras esta pantalla las
     pide), con la fase EN VIVO mientras se sigue. */
  const tareasDeLaBarra: TareasEnPantalla | null =
    tareasEnPantalla && estadoDeLasTareasEnPantalla
      ? {
          estado: estadoDeLasTareasEnPantalla,
          fase: faseDelArmado ?? tareasEnPantalla.fase,
          motivo: tareasEnPantalla.motivo,
        }
      : null;
  /* ¿El cronograma ya tiene detalle de la IA? Decide qué pide «Regenerar todo» / «Generar cronograma»
     y con qué permiso. E2b: se declara antes de la línea suelta, que lo usa para ofrecer las tareas. */
  const hasAiDetail = phases.some((p) => p.tasks.some((t) => t.source === "AGENT" || t.source === "MODIFIED"));
  /* ── LA LÍNEA SUELTA (E2a P6): la misma línea de las tareas, arriba del Gantt, cuando no hay barra
     que la lleve: mientras corre el paso 1 (todavía no hay propuesta), mientras sale el pedido del
     paso 2 sin propuesta en pantalla, o con una propuesta SIN cambios todavía (la que el paso 2 crea
     vacía y llena al terminar). Con la barra montada, la línea va adentro de ella.
     E2b (2026-09-25): también «ofrecer» — sin propuesta y sin nada en curso, después de aplicar una
     propuesta cuyas tareas no llegaron o de descartar el vacío que falló (`ofrecerTareas`), y solo con
     el permiso que el servidor va a exigir. Reemplaza a la franja de la cadena vieja.
     L2: también mientras se arma la propuesta (`modo` «armandose»), aunque ya traiga cambios de fases: la
     barra sale recién cuando llegan las tareas. */
  const lineaSuelta: { estado: EstadoDeLasTareas | "paso-1" | "ofrecer"; fase: string | null; motivo: string | null } | null =
    armando?.paso === 1
      ? { estado: "paso-1", fase: null, motivo: null }
      : hayBorrador && revision.resumen && modo === "barra"
        ? null
        : tareasDeLaBarra
          ? tareasDeLaBarra
          : armando?.paso === 2
            ? { estado: "armando", fase: null, motivo: null }
            : !hayBorrador && armando === null && ofrecerTareas && (hasAiDetail ? canRegenerateTimeline : canGenerateTimeline)
              ? { estado: "ofrecer", fase: null, motivo: null }
              : null;
  /* Revisión de E2b: la espera de «Regenerar» de una fase dice QUÉ fase (la línea y el chip). Mientras
     sale el pedido, la del pedido; después, la que guardó el borrador vacío. El nombre, el de hoy. */
  const idDeLaFaseQueSeArma = armando?.soloFase ?? revision.borrador?.soloFase ?? null;
  const faseQueSeArma = idDeLaFaseQueSeArma ? (phases.find((p) => p.id === idDeLaFaseQueSeArma)?.name ?? null) : null;
  /* «Armar las tareas» / «Volver a intentar» (en la barra y en la línea suelta): el paso 2 sobre la
     propuesta en pantalla, SALTANDO el paso 1. Solo con el permiso que el servidor va a exigir: la
     primera pasada pide `generate`; después, `regenerate`. Sin él la línea informa sin botón (revisión
     de E2a: se ofrecía y el servidor respondía 403, mientras que la oferta equivalente y «Regenerar
     todo» ya se ocultaban).
     E2b: nunca sobre «Regenerar» de una fase. Tomaría el token de ESA propuesta y armaría las tareas de
     todo el cronograma (una corrida pagada que nadie pidió): sin botón, la línea solo informa.
     E2c: la vara es UNA constante (`puedeArmarTareas`), la misma que pide recalcular las tareas. */
  const puedeArmarTareas = revision.borrador?.pedido === "primera" ? canGenerateTimeline : canRegenerateTimeline;
  const armarLasTareas =
    !revision.borrador?.soloFase && puedeArmarTareas
      ? () =>
          void pedirPropuestaDeDetalle(revision.borrador?.pedido === "primera" ? "primera" : "regen", {
            saltarEstructura: true,
          })
      : undefined;

  /* ── EL RECÁLCULO DE LAS TAREAS DE LAS FASES DESFASADAS (E2c P3, 2026-09-25) ─────────────────────
     Si el CSE quita un cambio de fase, las tareas de esa fase se armaron para otra forma: se recalculan
     solas, en UNA corrida para todas, 4 s después de la última casilla (`useRecalculoDeLasTareas`). El
     pedido es el paso 2 sobre ESTA propuesta con `recalcular: { sin }` (todo lo desmarcado): qué fases
     recalcular lo calcula el servidor. Mientras corre no se traba nada; aplicar espera.
     ⛔ No usa `pedirPropuestaDeDetalle` ni `armando`: `armando` frena el chat y «Generar», y su «Volver
     a intentar» arma TODAS las fases. `automatico`: lo lanzó la espera (sin avisos, salvo un error).
     Revisión de E2c: el pedido (`pedirElRecalculo`), cuándo se puede lanzar (`puedeLanzarElRecalculo`)
     y lo que ve la barra (`recalc.barra`) viven fuera del Canvas, donde sus guardas los CORREN. Acá solo
     se les pasa lo de la pantalla, leído en el momento. */
  const pedirRecalculo = async (automatico: boolean) => {
    await flushDocBrief();
    await pedirElRecalculo(
      {
        clientId,
        projectId,
        propuesta: () => ({
          token: proposalMeta.current.runId,
          sePuedePedir: !!revisionRef.current.borrador && !descartandoRef.current,
        }),
        esperarQueSeGuarde,
        esperarCasillas: () => revisionRef.current.esperarCasillas(),
        revision: () => revisionRef.current,
        fetch: (url, init) => fetch(url, init),
        traerPropuesta: () => traerPropuestaPendiente(),
        recargar: () => load(),
        avisar: (tono, texto) => (tono === "error" ? toast.error(texto) : toast.info(texto)),
      },
      automatico,
    );
  };
  const lanzamientoDelRecalculo = puedeLanzarElRecalculo({
    puedeEditar: canEdit,
    hayBorrador,
    armando: armando !== null,
    aplicando: aplicandoBorrador,
    descartando,
    tareas: tareasEnPantalla,
  });
  const recalc = useRecalculoDeLasTareas({
    marcasDelCse: revision.marcasDelCse,
    desfasadas: revision.desfasadas,
    servidor: tareasEnPantalla?.recalculo ?? null,
    faseDeLaCorrida: faseDelArmado,
    puedePedir: canEdit && puedeArmarTareas,
    puedeLanzar: lanzamientoDelRecalculo.puedeLanzar,
    puedeEsperar: lanzamientoDelRecalculo.puedeEsperar,
    lanzar: (automatico) => pedirRecalculo(automatico),
  });
  const recalculoDeLaBarra = recalc.barra;

  /* ── E3 P5: EL CHAT CON UNA PROPUESTA ABIERTA ─────────────────────────────────────────────────────
     Un acuerdo sin propuesta (`borrador` null) va por el PUT directo (`aplicarOperacionesAcordadas`).
     E4 (2026-09): un acuerdo viejo de texto (sin operaciones) ya no tiene carril: «Pedir cambio con IA»
     se retiró, y su botón dice que se vuelva a pedir (`ACUERDO_DE_OTRA_VERSION`). Uno acordado para una
     propuesta va a ELLA (`pasarALaPropuesta`): la edita (POST /timeline/borrador/operaciones), la aplica
     entera con la lista acordada (el mismo `aplicarBorrador` de la barra) o la descarta. */
  const tareasArmandoEnPantalla =
    estadoDeLasTareasEnPantalla === "armando" ||
    tareasEnPantalla?.recalculo?.estado === "armando" ||
    estadoDelVacio(proposal, estadoDeLasTareasEnPantalla) === "armando";
  /* La propuesta trae cambios que esta versión no sabe leer: el chat no la puede tocar (se resuelve en su
     barra). La misma vara para el botón, la apertura sola y la referencia del cajón (revisión de E3, #12). */
  const conDesconocidos = hayBorrador && (revision.borrador?.desconocidos ?? 0) > 0;
  /* L1: el borrador VACÍO cuya corrida ya no va a traer nada. El chat no lo edita ni lo aplica (el servidor
     responde 409): el botón y el aviso del cajón mandan a descartarlo. */
  const vacioFallido = hayBorrador && estadoDelVacio(proposal, estadoDeLasTareasEnPantalla) === "fallo";
  /** Por qué el botón del chat no aplica ESTE acuerdo ahora (va en el botón: ≤ 60 caracteres), o null.
   *  Revisión de E3 (#24, #11): la regla es pura (`motivoParaElAcuerdo`, con su tabla corrida); acá solo se
   *  le pasa lo que hay en pantalla, leído en el momento. */
  const motivoDelChat = (a: AcuerdoDelChat): string | null =>
    motivoParaElAcuerdo(a, {
      hayBorrador,
      ilegible: propuestaIlegible,
      token: hayBorrador ? proposalMeta.current.runId : null,
      version: revision.version ?? null,
      conDesconocidos,
      vacioFallido,
      tareasArmando: tareasArmandoEnPantalla,
      bloqueada: !!revision.resumen?.bloqueo,
    });
  const pasarALaPropuesta = async (acuerdo: AcuerdoDelChat): Promise<ResultadoDeAplicar> => {
    const falla = (fallo: string): ResultadoDeAplicar => ({ fallo, avisos: [], destino: "propuesta" });
    /* 1 · Los frenos de los otros carriles: nada se escribe mientras el cronograma está ocupado o esta
       pantalla pide una propuesta (la que llega se calculó sobre la versión de antes). */
    if (ocupado.activo) {
      return { fallo: esperaEnCurso(ocupado.rotulo), avisos: [] };
    }
    if (armando !== null) {
      return { fallo: esperaEnCurso("armando la propuesta del cronograma"), avisos: [] };
    }
    // 2 · Ni con la propuesta aplicándose o descartándose desde la barra.
    if (aplicandoBorrador || descartandoRef.current) return falla(MOTIVO_SIN_APLICAR);
    // 3 · Para qué propuesta se acordó, y si ahora se puede tocar.
    const motivo = motivoDelChat(acuerdo);
    if (motivo) return falla(motivo);
    const ops = (acuerdo.operaciones ?? []) as Array<{ op?: unknown; version?: number; huella?: string }>;
    const clase = claseDeAcuerdo(acuerdo);
    // 4 · «Aplícala»: la lista ACORDADA, por el mismo aplicar de la barra (sin diálogo: la línea lo fue).
    if (clase === "aplicar") {
      return aplicarBorrador({ acordada: { version: ops[0]?.version, huella: ops[0]?.huella }, desdeElChat: true });
    }
    /* 5 · «Descártala»: éxito SOLO si el servidor la borró (con otra guardada no se borró nada).
       Revisión de E3 (#24): el DELETE lleva el token del ACUERDO, no el de la pantalla: si la guardada es
       otra, la ruta responde 409 y no borra nada, aunque el motivo de arriba dejara pasar el botón. */
    if (clase === "descartar") {
      const r = await discardProposal(undefined, { token: acuerdo.borrador ?? null, desdeElChat: true });
      if (r === "descartada") return { fallo: null, avisos: [], destino: "descarte" };
      return falla(r === "otra" ? MOTIVO_OTRA_PROPUESTA : MOTIVO_NO_SE_DESCARTO);
    }
    // 6 · Lo demás EDITA la propuesta: primero lo editado a mano y lo marcado (el `desde` es lo de ahora).
    const sinGuardar = await esperarQueSeGuarde();
    if (sinGuardar) return falla(sinGuardar);
    const sinCasillas = await revisionRef.current.esperarCasillas();
    if (sinCasillas) return falla(sinCasillas);
    try {
      const res = await fetch(`/api/projects/${projectId}/timeline/borrador/operaciones`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: acuerdo.borrador, version: revisionRef.current.version ?? 0, origen: "chat", operaciones: ops }),
      });
      const d = await res.json().catch(() => ({}));
      if (res.status === 422 && Array.isArray(d?.rechazadas)) {
        // Revisión de E3 (#19): se cita la línea que se leyó en la cajita, no un número (contaba solo las marcadas).
        return falla(
          textoDeLosRechazos(d.rechazadas as Array<{ indice: number; motivo: string }>, acuerdo.lineas),
        );
      }
      if (res.status === 409) {
        await traerPropuestaPendiente();
        return falla(d?.message ?? MOTIVO_PROPUESTA_CAMBIO_DESDE_EL_ACUERDO);
      }
      if (!res.ok) return falla(d?.message ?? d?.error ?? "No se pudo pasar a la propuesta.");
      adoptarPropuesta(d);
      // La marca de E2c: sacar un cambio de fase desde el chat también puede dejar tareas desfasadas.
      revisionRef.current.contarMarcaDelChat();
      // Lo que se pasó se ve: la vista de la propuesta.
      if (revisionRef.current.vista === "antes") revisionRef.current.alternar();
      return { fallo: null, avisos: Array.isArray(d?.avisos) ? d.avisos : [], destino: "propuesta" };
    } catch {
      return falla("Error de conexión al pasar a la propuesta.");
    }
  };
  /** El botón del chat: sin propuesta, las operaciones por el PUT; con una, a la propuesta. Sin
   *  operaciones no hay carril (E4: el acuerdo es de una versión anterior). */
  const atenderElAcuerdo = (acuerdo: AcuerdoDelChat): Promise<ResultadoDeAplicar> =>
    acuerdo.borrador == null
      ? Array.isArray(acuerdo.operaciones) && acuerdo.operaciones.length > 0
        ? aplicarOperacionesAcordadas(acuerdo.operaciones as Operacion[], acuerdo.resumen, acuerdo.lineas)
        : Promise.resolve({ fallo: ACUERDO_DE_OTRA_VERSION, avisos: [] })
      : pasarALaPropuesta(acuerdo);

  /* ── E3 P5: EL CHAT SE ABRE SOLO CON UNA PROPUESTA NUEVA ──────────────────────────────────────────
     Una vez por persona y por propuesta (lo recuerdan el servidor y este navegador), sin tomar el foco,
     en pantallas anchas y nunca encima de otra capa. Lo decide `debeAbrirseElChat` (puro).
     Revisión de E3 (#12, #17, #26): se decide UNA vez, cuando la propuesta llega y queda lista (lo que la
     frena mientras tanto son sus tareas o el cronograma ocupado). Si la persona está en otra cosa —escribiendo,
     con otra capa, en una pantalla angosta o en medio de un gesto en el Gantt— se POSPONE: un punto en el 💬, y
     no se abre sola en un momento cualquiera (antes la abría el primer clic en una casilla, corriendo el Gantt
     bajo el cursor). Ni con «Regenerar» de una fase ni sobre una propuesta que el chat no puede editar. Qué hace
     el cronograma con cada decisión lo dice `accionesDeLaApertura` (pura, con su tabla).
     Revisión de los arreglos: el puntero QUIETO encima de `#cronograma-gantt` (la barra, la línea de las tareas y
     el Gantt: casi toda la pantalla) ya no pospone; sí un gesto en curso ahí (`gestoEnCurso`: el botón apretado,
     o un clic o una tecla en los últimos 2 s). Y lo pasajero que pospuso (el gesto, un campo con foco, una capa)
     se espera: cuando termina, se vuelve a decidir UNA vez (`reintento`, los efectos de abajo). */
  const tokenParaLaApertura = hayBorrador ? proposalMeta.current.runId : null;
  const aperturaVistaRef = useRef<string | null>(null);
  /* Por qué se pospuso, y para qué propuesta; y el reintento (el token) cuando eso terminó. Estado y no refs: el
     reintento vuelve a correr la decisión, y lo pospuesto arma la espera de lo que la frenó. */
  const [pospuestaDeLaApertura, setPospuestaDeLaApertura] = useState<{ token: string; motivo: MotivoDePosposicion } | null>(null);
  const [reintentoDeLaApertura, setReintentoDeLaApertura] = useState<string | null>(null);
  /* El gesto en el Gantt: el botón apretado y lo último que se hizo ahí. Refs: cambia con cada clic y no pinta
     nada. Lo registran el `pointerdown` y las teclas del contenedor del Gantt, y el `pointerup` del documento (el
     botón se puede soltar afuera). `alCambiarElGestoRef`: la espera del reintento, si hay una. */
  const gestoDelGanttRef = useRef<GestoEnElGantt>({ apretado: false, ultimaActividad: null });
  const alCambiarElGestoRef = useRef<(() => void) | null>(null);
  const registrarGestoEnElGantt = useCallback((tipo: "apretar" | "soltar" | "tecla") => {
    const g = gestoDelGanttRef.current;
    if (tipo === "apretar") g.apretado = true;
    else if (tipo === "soltar") g.apretado = false;
    g.ultimaActividad = Date.now();
    alCambiarElGestoRef.current?.();
  }, []);
  useEffect(() => {
    const soltar = () => {
      if (gestoDelGanttRef.current.apretado) registrarGestoEnElGantt("soltar");
    };
    document.addEventListener("pointerup", soltar, true);
    document.addEventListener("pointercancel", soltar, true);
    return () => {
      document.removeEventListener("pointerup", soltar, true);
      document.removeEventListener("pointercancel", soltar, true);
    };
  }, [registrarGestoEnElGantt]);
  const recalculandoEnPantalla = tareasEnPantalla?.recalculo?.estado === "armando";
  const soloFaseEnPantalla = !!revision.borrador?.soloFase;
  /* L1 · QUÉ DICE EL CHAT (2026-09-26): qué edita lo que se pide en el cajón, según lo que hay en pantalla. Lo
     decide `estadoParaElChat` (puro, con su tabla en apertura-del-chat.test.ts). Sin permiso de editar no ofrece
     ningún cambio; con una propuesta que el chat no resuelve (versión nueva, ilegible, vacía que falló), dice
     cómo salir. Las tareas «armando» son las de la propuesta (y el vacío que las espera); el recálculo va aparte. */
  const entradaDelChat: EntradaDelChat = {
    puedeEditar: canEdit,
    hayBorrador,
    ilegible: propuestaIlegible,
    conDesconocidos,
    vacioFallido,
    tareasArmando:
      estadoDeLasTareasEnPantalla === "armando" || estadoDelVacio(proposal, estadoDeLasTareasEnPantalla) === "armando",
    recalculando: recalculandoEnPantalla,
    desde: desdeDeLaPropuesta(deDondeViene(proposal)),
    ejemplos: ejemplosDelResumen(revision.resumen),
  };
  useEffect(() => {
    if (!tokenParaLaApertura || aperturaVistaRef.current === tokenParaLaApertura) return;
    const reintento = reintentoDeLaApertura === tokenParaLaApertura;
    const entrada: EntradaDeLaApertura = {
      puedeEditar: canEdit && phases.length > 0,
      puedeConversar: me?.permissions?.sections?.asistente?.read === true,
      hayBorrador,
      token: tokenParaLaApertura,
      editable: !conDesconocidos,
      soloFase: soloFaseEnPantalla,
      conCambios: !!revision.resumen,
      nadaQueDecidir: revision.nadaQueDecidir,
      tareasArmando: tareasArmandoEnPantalla,
      recalculando: recalculandoEnPantalla,
      ocupado: ocupado.activo || armando !== null,
      conOtraCapa: !!selectedTask || !!document.querySelector('[aria-modal="true"]'),
      chatAbierto,
      anchoSuficiente: window.matchMedia("(min-width: 1280px)").matches,
      escribiendo: esCampoDeEscritura(document.activeElement as HTMLElement | null),
      gestoEnCurso: gestoEnCurso(gestoDelGanttRef.current, Date.now()),
      // Se pasa y la regla NO lo cuenta (su fila en apertura-del-chat.test.ts): el puntero quieto no pospone.
      punteroEnElGantt: !!document.querySelector("#cronograma-gantt:hover"),
      pospuesta: pospuestaDeLaApertura?.token === tokenParaLaApertura,
      reintento,
      abiertoEnElServidor: abiertoPara(proposal, me?.email),
      recordadoLocal: leerApertura(projectId, tokenParaLaApertura),
    };
    const decision = debeAbrirseElChat(entrada);
    const acciones = accionesDeLaApertura(decision);
    // El reintento se gasta al decidir (abrir, marcar o volver a posponer); con «nada» se guarda (no estaba lista).
    if (reintento && (acciones.decidida || acciones.posponer)) setReintentoDeLaApertura(null);
    const motivo = motivoParaPosponer(entrada);
    if (acciones.posponer && motivo) {
      setPospuestaDeLaApertura({ token: tokenParaLaApertura, motivo });
      setPuntoDelChat(tokenParaLaApertura);
    }
    if (!acciones.decidida) return;
    aperturaVistaRef.current = tokenParaLaApertura;
    setPospuestaDeLaApertura(null);
    if (acciones.abrir) {
      setChatAbierto(true);
      setAperturaAutomatica(acciones.automatica);
      abiertoSoloEnRef.current = Date.now();
    }
    if (!acciones.recordar) return;
    recordarApertura(projectId, tokenParaLaApertura);
    // De mejor esfuerzo: si no llega, este navegador igual lo recuerda.
    void fetch(`/api/projects/${projectId}/timeline/borrador/operaciones`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        token: tokenParaLaApertura,
        version: revision.version ?? 0,
        origen: "apertura",
        operaciones: [{ op: "chat-abierto" }],
      }),
    }).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tokenParaLaApertura, canEdit, phases.length, me, revision.resumen, revision.nadaQueDecidir, conDesconocidos, soloFaseEnPantalla, tareasArmandoEnPantalla, recalculandoEnPantalla, ocupado.activo, armando, selectedTask, chatAbierto, pospuestaDeLaApertura, reintentoDeLaApertura]);

  /* Revisión de los arreglos: la espera de lo que pospuso la apertura. Cuando termina, el reintento vuelve a correr
     la decisión UNA vez (si otra cosa la frena, se pospone de nuevo por eso y se espera eso). La pantalla angosta
     no se espera (`seVuelveADecidir`): queda el punto en el 💬.
     · El gesto: se suelta el botón y pasa `VENTANA_DEL_GESTO_MS` sin clics ni teclas en el Gantt.
     · El campo: pierde el foco (`focusout`) y termina el gesto en TODO el documento (revisión antes del push: el
       `focusout` llega en el pointerdown del clic que saca el foco; reintentar ahí abría el cajón a mitad del clic,
       y si el clic era en el 💬, su click lo cerraba). Se espera al soltar más la ventana, y otro pointerdown en el
       medio vuelve a esperar (`faltaParaReintentarPorElCampo`). */
  useEffect(() => {
    const p = pospuestaDeLaApertura;
    if (!p || !seVuelveADecidir(p.motivo) || p.motivo === "capa") return;
    let hecho = false;
    const reintentar = () => {
      if (hecho) return;
      hecho = true;
      setReintentoDeLaApertura(p.token);
    };
    if (p.motivo === "escribiendo") {
      let espera = ESPERA_DE_UN_CAMPO;
      let reloj: ReturnType<typeof setTimeout> | undefined;
      const mirar = () => {
        clearTimeout(reloj);
        const falta = faltaParaReintentarPorElCampo(espera, Date.now());
        if (falta === null) return; // el campo sigue con el foco, o el botón sigue apretado: lo despierta el soltar
        if (falta === 0) reintentar();
        else reloj = setTimeout(mirar, falta);
      };
      const anotar = (evento: EventoDeLaEspera) => () => {
        espera = anotarEnLaEspera(espera, evento, Date.now());
        mirar();
      };
      const alPerderElFoco = anotar("foco-afuera");
      const alApretar = anotar("apretar");
      const alSoltar = anotar("soltar");
      document.addEventListener("focusout", alPerderElFoco);
      document.addEventListener("pointerdown", alApretar, true);
      document.addEventListener("pointerup", alSoltar, true);
      document.addEventListener("pointercancel", alSoltar, true);
      return () => {
        clearTimeout(reloj);
        document.removeEventListener("focusout", alPerderElFoco);
        document.removeEventListener("pointerdown", alApretar, true);
        document.removeEventListener("pointerup", alSoltar, true);
        document.removeEventListener("pointercancel", alSoltar, true);
      };
    }
    let espera: ReturnType<typeof setTimeout> | undefined;
    const esperar = () => {
      clearTimeout(espera);
      const falta = faltaParaQueTermineElGesto(gestoDelGanttRef.current, Date.now());
      if (falta === null) return; // el botón sigue apretado: lo despierta el soltar
      if (falta === 0) reintentar();
      else espera = setTimeout(esperar, falta);
    };
    alCambiarElGestoRef.current = esperar;
    esperar();
    return () => {
      clearTimeout(espera);
      if (alCambiarElGestoRef.current === esperar) alCambiarElGestoRef.current = null;
    };
  }, [pospuestaDeLaApertura]);

  /* · La capa: se cierra el detalle de la tarea y no queda ningún diálogo (`aria-modal`) abierto. */
  useEffect(() => {
    const p = pospuestaDeLaApertura;
    if (!p || p.motivo !== "capa") return;
    const libre = () => !selectedTask && !document.querySelector('[aria-modal="true"]');
    if (libre()) {
      setReintentoDeLaApertura(p.token);
      return;
    }
    const observador = new MutationObserver(() => {
      if (!libre()) return;
      observador.disconnect();
      setReintentoDeLaApertura(p.token);
    });
    observador.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["aria-modal"] });
    return () => observador.disconnect();
  }, [pospuestaDeLaApertura, selectedTask]);

  // ── D/E — banner de avance: meta de tareas (título + fase) y regla de cierre de fase ──
  const progressTaskMeta = new Map<string, { title: string; phaseId: string; phaseName: string; party: "CLIENTE" | "SMARTEAM" | "AMBOS" | "DEV" | null }>();
  for (const p of phases) for (const t of p.tasks) if (t.id && p.id) progressTaskMeta.set(t.id, { title: t.title, phaseId: p.id, phaseName: p.name, party: t.party ?? null });
  const phaseToTaskIds = new Map<string, string[]>();
  if (pendingProgress) {
    for (const tk of pendingProgress.tasks) {
      const ph = progressTaskMeta.get(tk.id)?.phaseId;
      if (!ph) continue;
      const arr = phaseToTaskIds.get(ph);
      if (arr) arr.push(tk.id);
      else phaseToTaskIds.set(ph, [tk.id]);
    }
  }
  // Agrupación del banner por fase: las que tienen tareas a confirmar + las propuestas como
  // completas + el "hoy", en el orden del cronograma. proposedDone = las que el agente cierra.
  const proposedDone = new Set((pendingProgress?.phases ?? []).map((p) => p.id));
  const bannerPhaseIds = pendingProgress
    ? phases
        .filter((p) => p.id && (phaseToTaskIds.has(p.id) || proposedDone.has(p.id)))
        .map((p) => p.id as string)
    : [];
  // Visibilidad de los DOS banners de propuesta del agente (avance + particularidades). Se
  // muestran lado a lado (2 columnas) cuando ambos están; uno solo ocupa el ancho completo.
  const showProgressBanner = !!pendingProgress && (bannerPhaseIds.length > 0 || !!pendingProgress.reasoning);
  const showParticBanner = canEdit && !!pendingParticularidades && pendingParticularidades.length > 0;
  // Una fase de pendingProgress.phases solo cierra si TODAS sus tareas del borrador quedan
  // resueltas (Hecha o Suspendida). Refuerza el 400 del apply.
  const isPhaseResolvable = (phaseId: string): boolean =>
    (phaseToTaskIds.get(phaseId) ?? []).every((id) => progressTaskSel.has(id) || progressSuspendedSel.has(id));
  const setTaskState = (id: string, state: "done" | "suspended" | "pending") => {
    setProgressTaskSel((s) => { const n = new Set(s); if (state === "done") n.add(id); else n.delete(id); return n; });
    setProgressSuspendedSel((s) => { const n = new Set(s); if (state === "suspended") n.add(id); else n.delete(id); return n; });
  };

  // ── Avance (D.2): aplicar lo que el CSE confirmó / descartar el borrador ──────
  const applyProgress = async () => {
    if (!pendingProgress) return;
    setApplyingProgress(true);
    setError(null);
    try {
      const res = await fetch(`/api/projects/${projectId}/timeline/progress/apply`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          // Solo fases con TODAS sus tareas resueltas (la UI lo exige; el server lo revalida).
          phaseIds: [...progressPhaseSel].filter(isPhaseResolvable),
          taskIds: [...progressTaskSel],
          suspendedTaskIds: [...progressSuspendedSel],
          currentPhaseId: pendingProgress.currentPhaseId,
        }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        setError(d?.error ?? "No se pudo aplicar el avance.");
      } else {
        const cuerpo = (await res.json().catch(() => null)) as { tasksDone?: number; preguntasDeTiempo?: PreguntaParaResponder[] } | null;
        if (cuerpo?.preguntasDeTiempo?.length) {
          setPreguntasDelAvance({ preguntas: cuerpo.preguntasDeTiempo, marcadas: cuerpo.tasksDone ?? cuerpo.preguntasDeTiempo.length });
        }
        setPendingProgress(null);
        // T2: el servidor marcó el avance: la pila de deshacer (de antes) se vacía con la recarga.
        await recargarTrasEscribir();
        // El avance es INTERNO (alimenta el panel de cartera) — el cliente NO ve el
        // estado de cada tarea, así que NO dispara el banner de "subir". Toast de cierre.
        toast.success("Avance aplicado — se refleja en el panel de cartera.");
      }
    } catch {
      setError("Error de conexión al aplicar el avance.");
    }
    setApplyingProgress(false);
  };

  const discardProgress = async () => {
    try {
      await fetch(`/api/projects/${projectId}/timeline/progress`, { method: "DELETE" });
    } catch {
      /* limpiar local igual */
    }
    setPendingProgress(null);
  };

  // ── Particularidades (PT-5): aplicar las aceptadas / descartar el borrador ─────
  const applyParticularidades = async () => {
    if (!pendingParticularidades) return;
    if (particSel.size === 0) { toast.info("No hay particularidades tildadas para crear."); return; }
    setApplyingPartic(true);
    setError(null);
    try {
      const accepted = [...particSel].map((index) => ({ index, visibleExternal: particVis.has(index) }));
      const res = await fetch(`/api/projects/${projectId}/timeline/particularidades/apply`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accepted }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        setError(d?.error ?? "No se pudieron crear las particularidades.");
        toast.error("No se pudieron crear las particularidades.");
      } else {
        const d = await res.json().catch(() => ({}));
        setPendingParticularidades(null);
        // Trae las particularidades creadas → aparecen en el resumen. T2: y vacía la pila de deshacer (de antes).
        await recargarTrasEscribir();
        // El apply ahora FUSIONA: si el hecho ya estaba registrado lo actualiza en vez de duplicarlo.
        const nuevas = (d?.created ?? 0) as number;
        const fusionadas = (d?.updated ?? 0) as number;
        const partes: string[] = [];
        if (nuevas > 0) partes.push(`${nuevas} ${nuevas === 1 ? "nueva" : "nuevas"}`);
        if (fusionadas > 0) partes.push(`${fusionadas} actualizada${fusionadas === 1 ? "" : "s"} (ya estaba${fusionadas === 1 ? "" : "n"} registrada${fusionadas === 1 ? "" : "s"})`);
        toast.success(partes.length > 0 ? `Particularidades: ${partes.join(" · ")}.` : "Sin cambios.");
      }
    } catch {
      setError("Error de conexión al crear las particularidades.");
      toast.error("Error de conexión al crear las particularidades.");
    }
    setApplyingPartic(false);
  };

  const discardParticularidades = async () => {
    try {
      await fetch(`/api/projects/${projectId}/timeline/particularidades/apply`, { method: "DELETE" });
    } catch {
      /* limpiar local igual */
    }
    setPendingParticularidades(null);
  };

  // Togglear la visibilidad de una particularidad YA creada (optimista + PATCH). La visibilidad
  // recién llega al cliente al «Subir» → marcamos particularidadesDirty para que la barra invite a re-publicar.
  const toggleParticularidadVisible = async (id: string, next: boolean) => {
    const prev = particularidades;
    setParticularidades((ps) => ps.map((p) => (p.id === id ? { ...p, visibleExternal: next } : p)));
    setParticularidadesDirty(true);
    try {
      const res = await fetch(`/api/projects/${projectId}/timeline/particularidades/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ visibleExternal: next }),
      });
      if (!res.ok) {
        setParticularidades(prev); // revertir
        const d = await res.json().catch(() => ({}));
        toast.error(d?.error ?? "No se pudo cambiar la visibilidad.");
      } else {
        void refrescarPublicacion();
      }
    } catch {
      setParticularidades(prev);
      toast.error("Error de conexión al cambiar la visibilidad.");
    }
  };

  /**
   * Dar por RESUELTA una desviación, o reabrirla.
   *
   * ⛔ Cerrar no resta semanas ni oculta nada: el plan ya se corrió y la bitácora sigue siendo la
   * bitácora. Lo que se apaga es la acción — deja de pedir que alguien la persiga.
   *
   * ⚠ Igual marca `particularidadesDirty`. Lo que el cliente lee es un SNAPSHOT congelado, así que
   * cerrar no cambia nada de su lado hasta que alguien vuelva a subir; sin esta marca, la barra no
   * invitaría a re-publicar y el cliente seguiría leyendo el estado viejo por tiempo indefinido,
   * sin que nada avise.
   */
  const cerrarParticularidad = async (id: string, accion: "cerrar" | "reabrir", nota: string) => {
    const prev = particularidades;
    const ahora = new Date().toISOString();
    setParticularidades((ps) =>
      ps.map((p) =>
        p.id === id
          ? {
              ...p,
              estado: accion === "cerrar" ? "CERRADA" : "ABIERTA",
              ...(accion === "cerrar"
                ? { resueltaEn: ahora, resueltaNota: nota || null }
                : {}),
            }
          : p,
      ),
    );
    setParticularidadesDirty(true);
    /* ⛔ Sin esto, resolver una desviación la hacía DESAPARECER a los ojos del CSE: la fila se
       mueve al grupo "Lo que ya pasó", que arranca SIEMPRE colapsado (es la bitácora, nunca pide
       nada) — y si era la primera fila resuelta del cronograma, ese grupo ni siquiera existía en
       pantalla todavía (0 ítems = 0 render). El CSE clickeaba "Dar por resuelta" y la fila se
       esfumaba de la sección donde la venía mirando, reapareciendo colapsada en otra parte de la
       página. Reusa el mismo mecanismo que ya abre grupos desde el panel "Qué hacer acá", y el
       MISMO criterio de clasificación que usa esa pantalla (`grupoDeParticularidad`) — sin
       duplicados propios: "cerrar" da CERRADA, que la función ya resuelve siempre a "historia";
       "reabrir" da ABIERTA sin chequeo de gemelas —caso raro, y equivocarse ahí solo abre un
       grupo de más, no de menos—. */
    const item = prev.find((p) => p.id === id);
    const grupoDestino = item
      ? grupoDeParticularidad({ ...item, estado: accion === "cerrar" ? "CERRADA" : "ABIERTA" }, new Set())
      : "historia";
    setFocusGroup((f) => ({ key: grupoDestino, nonce: (f?.nonce ?? 0) + 1 }));
    try {
      const res = await fetch(
        `/api/projects/${projectId}/timeline/particularidades/${id}/cerrar`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ accion, nota }),
        },
      );
      if (!res.ok) {
        setParticularidades(prev); // revertir: pintar optimista solo es honesto si el fallo deshace
        const d = await res.json().catch(() => ({}));
        toast.error(d?.error ?? "No se pudo cambiar el estado de la desviación.");
      } else {
        toast.success(accion === "cerrar" ? "Desviación resuelta." : "Desviación reabierta.");
        void refrescarPublicacion();
      }
    } catch {
      setParticularidades(prev);
      toast.error("Error de conexión al cambiar el estado.");
    }
  };

  // Editar el CONTENIDO de una particularidad (desde el modal). PATCH con todos los campos; update
  // local del estado. Marca particularidadesDirty si el cambio afecta al cliente (es o era visible).
  // Crear un AVISO a mano (el CSE le escribe al cliente). Espejo de saveParticularidad, pero POST:
  // el endpoint lo marca source=HUMAN y visible por defecto, así que nace listo para subir.
  const createParticularidad = async (patch: ParticularidadPatch) => {
    setSavingParticularidad(true);
    try {
      const res = await fetch(`/api/projects/${projectId}/timeline/particularidades`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        toast.error(d?.error ?? "No se pudo crear el aviso.");
        return;
      }
      const created = await res.json();
      setParticularidades((ps) => [created, ...ps]);
      if (created.visibleExternal) setParticularidadesDirty(true);
      void refrescarPublicacion();
      setCreatingParticularidad(false);
      toast.success("Aviso creado.");
    } catch {
      toast.error("Error de conexión al crear el aviso.");
    } finally {
      setSavingParticularidad(false);
    }
  };

  const saveParticularidad = async (id: string, patch: ParticularidadPatch) => {
    const before = particularidades.find((p) => p.id === id);
    setSavingParticularidad(true);
    try {
      const res = await fetch(`/api/projects/${projectId}/timeline/particularidades/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        toast.error(d?.error ?? "No se pudo guardar la particularidad.");
        return;
      }
      const updated = await res.json();
      setParticularidades((ps) => ps.map((p) => (p.id === id ? { ...p, ...updated } : p)));
      if (before?.visibleExternal || patch.visibleExternal) setParticularidadesDirty(true);
      void refrescarPublicacion();
      setEditingParticularidadId(null);
      toast.success("Particularidad actualizada.");
    } catch {
      toast.error("Error de conexión al guardar la particularidad.");
    } finally {
      setSavingParticularidad(false);
    }
  };

  const deleteParticularidad = async (id: string) => {
    const before = particularidades.find((p) => p.id === id);
    setSavingParticularidad(true);
    try {
      const res = await fetch(`/api/projects/${projectId}/timeline/particularidades/${id}`, { method: "DELETE" });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        toast.error(d?.error ?? "No se pudo eliminar la particularidad.");
        return;
      }
      setParticularidades((ps) => ps.filter((p) => p.id !== id));
      if (before?.visibleExternal) setParticularidadesDirty(true);
      void refrescarPublicacion();
      setEditingParticularidadId(null);
      toast.success("Particularidad eliminada.");
    } catch {
      toast.error("Error de conexión al eliminar la particularidad.");
    } finally {
      setSavingParticularidad(false);
    }
  };

  // ── Convertir un hecho en TRABAJO ──────────────────────────────────────────────
  // El hecho queda como registro de por qué pasó; la tarea es quién lo hace y para cuándo. Nada de
  // esto se aplica solo: el CSE elige dueño, fase y semana en el modal.
  const convertParticularidad = async (id: string, payload: ConvertPayload) => {
    setSavingParticularidad(true);
    try {
      const res = await fetch(`/api/projects/${projectId}/timeline/particularidades/${id}/convert`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(d?.error ?? "No se pudo crear la tarea.");
        return;
      }
      setConvertingParticularidadId(null);
      // Trae la tarea nueva al Gantt y el link a la fila (que cambia de grupo). T2: y vacía la pila de deshacer:
      // una foto de antes no tiene la tarea nueva.
      await recargarTrasEscribir();
      // Si el hecho dejó de mostrarse al cliente, eso recién llega al «Subir».
      if (d?.hiddenFromClient) setParticularidadesDirty(true);
      const fase = phases.find((p) => p.id === payload.phaseId)?.name ?? "el cronograma";
      toast.success(`Tarea creada en ${fase} · semana ${payload.weekIndex + 1}.`, {
        duration: 12000,
        action: { label: "Deshacer", onClick: () => void undoConvert(id) },
      });
    } catch {
      toast.error("Error de conexión al crear la tarea.");
    } finally {
      setSavingParticularidad(false);
    }
  };

  const undoConvert = async (id: string) => {
    try {
      const res = await fetch(`/api/projects/${projectId}/timeline/particularidades/${id}/convert`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        toast.error(d?.error ?? "No se pudo deshacer.");
        return;
      }
      // T2: el servidor borró la tarea de la conversión: la pila de deshacer (de antes) se vacía con la recarga.
      await recargarTrasEscribir();
      toast.info("Conversión deshecha.");
    } catch {
      toast.error("Error de conexión al deshacer.");
    }
  };

  const toggleSet = (s: Set<string>, id: string): Set<string> => {
    const n = new Set(s);
    if (n.has(id)) n.delete(id);
    else n.add(id);
    return n;
  };


  // ── Toggle de estado desde el Gantt (PATCH, optimista) ────────────────────────
  // `fromUndo` evita registrar un nuevo comando de undo cuando el toggle viene del propio undo.
  const toggleStatus = async (taskId: string, next: GanttTaskStatus, fromUndo = false) => {
    // Undo del estado: re-PATCH al estado previo (no pasa por phases+autosave; es su propia vía).
    if (!fromUndo) {
      let prev: GanttTaskStatus | undefined;
      for (const p of phases) {
        const t = p.tasks.find((x) => x.id === taskId);
        if (t) { prev = t.status; break; }
      }
      if (prev !== undefined && prev !== next) {
        const prevStatus = prev;
        hayDeshacerRef.current = true;
        pushUndo({
          scope: undoScope,
          label: "Estado de tarea cambiado",
          coalesceKey: `${undoScope}|status|${taskId}`,
          // T1: si la tarea se recreó en el medio (un borrado deshecho), el estado vuelve a la recreada.
          undo: () => { void toggleStatus(idVigente(taskId, idsRecreadosRef.current), prevStatus, true); },
        });
      }
    }
    // Optimista: cambia el status de la tarea y, por coherencia, reconcilia el de su fase
    // (todas resueltas → DONE; deja de estarlo y estaba DONE → IN_PROGRESS). El server hace lo
    // mismo de forma autoritativa; si el PATCH falla, load() corrige.
    setPhases((ps) =>
      ps.map((p) => {
        if (!p.tasks.some((t) => t.id === taskId)) return p;
        const tasks = p.tasks.map((t) => (t.id === taskId ? { ...t, status: next } : t));
        let status = p.status;
        const allResolved = tasks.length > 0 && tasks.every((t) => t.status === "DONE" || t.status === "SUSPENDED");
        if (allResolved && p.status !== "DONE") status = "DONE";
        else if (!allResolved && p.status === "DONE") status = "IN_PROGRESS";
        return { ...p, tasks, status };
      }),
    );
    try {
      const res = await fetch(`/api/projects/${projectId}/timeline/tasks/${taskId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: next }),
      });
      if (!res.ok) {
        await load();
        return;
      }
      // El estado de una tarea no estampa `lastEditedByHuman`, pero el cliente lo ve: la línea de arriba se relee.
      void refrescarPublicacion();
      if (next === "DONE") {
        const cuerpo = (await res.json().catch(() => null)) as { preguntasDeTiempo?: PreguntaParaResponder[] } | null;
        const p = cuerpo?.preguntasDeTiempo?.[0];
        if (p) setPreguntaDeTarea(p);
      } else {
        // Desmarcada: el servidor retiró su pregunta; la de la fila se va con ella.
        setPreguntaDeTarea((p) => (p?.taskId === taskId ? null : p));
      }
    } catch {
      await load();
    }
  };

  /* L3 P3d: memoizado. Se rearmaba en cada render, y todo memo que dependía de él (la vista de la propuesta, la
     lista de acciones) era decorativo: cada casilla del Gantt rearmaba todo. `phases` cambia solo cuando cambia
     el cronograma. */
  const ganttPhases: GanttPhase[] = useMemo(() => phases.map((p) => ({
    key: p._key,
    id: p.id,
    name: p.name || "(sin nombre)",
    durationWeeks: p.durationWeeks,
    startWeek: p.startWeek ?? null,
    sessionCount: p.sessionCount,
    actualSessionCount: p.actualSessionCount ?? null,
    solapaCon: p.solapaCon ?? [],
    activityType: p.activityType,
    status: p.status,
    needsValidation: p.needsValidation,
    tasks: p.tasks.map((t) => ({
      key: t._key,
      id: t.id,
      title: t.title,
      weekIndex: Math.min(t.weekIndex, Math.max(p.durationWeeks - 1, 0)),
      status: t.status,
      notes: t.notes,
      needsValidation: t.needsValidation,
      source: t.source,
      statusSource: t.statusSource,
      statusChangedByEmail: t.statusChangedByEmail ?? null,
      statusChangedAt: t.statusChangedAt ?? null,
      party: t.party,
      type: t.type,
      startDateOverride: t.startDateOverride ?? null,
      dueDateOverride: t.dueDateOverride ?? null,
      semanas: t.semanas ?? null,
    })),
    loopNumero: p.loopNumero ?? null,
  })), [phases]);

  /* ── LA VISTA «VER LA PROPUESTA» ─────────────────────────────────────────────
     Las fases como quedarían (`proyectar`, lib/timeline/borrador.ts) con sus tareas: las que
     sobreviven (con su avance de siempre, por id) y, desde E2a, las nuevas marcadas. La `key` de una
     fase existente es la MISMA que en el cronograma actual —así las fases abiertas siguen abiertas al
     alternar— y una fase nueva usa su clave (`nueva:<i>` o `n:…`). Lo mismo con las tareas: una que
     ya existe reusa su fila (misma `key`); una nueva usa la clave de su cambio (`t:…`). Las semanas ya
     vienen acotadas a la duración final (el acotado vive en `proyectar`, igual que en el servidor).
     L3 P3d: todo memoizado sobre la proyección y `ganttPhases` (cada casilla recalcula el resumen: lo que no
     cambió no se rearma). */
  const ganttPorId = useMemo(() => new Map(ganttPhases.filter((g) => g.id).map((g) => [g.id as string, g])), [ganttPhases]);
  /* E3: la fila de una tarea que ya existe se busca en TODO el Gantt: una que se muda llega de otra fase
     con su misma fila (su avance y su key), y una que cambia se ve con su título, semana, dueño y tipo
     de la propuesta. */
  const filaPorId = useMemo(
    () => new Map(ganttPhases.flatMap((g) => g.tasks).filter((t) => t.id).map((t) => [t.id as string, t])),
    [ganttPhases],
  );
  const fasesDeLaPropuesta: GanttPhase[] = useMemo(() => (revision.proyeccion?.fases ?? []).map((f) => {
    const actual = f.id ? ganttPorId.get(f.id) : undefined;
    const tasks: GanttTask[] = f.tareas.map((t) => {
      const fila = t.id ? filaPorId.get(t.id) : undefined;
      if (fila) return { ...fila, title: t.title, weekIndex: t.weekIndex, party: t.party, type: t.type };
      return {
        key: t.clave,
        title: t.title,
        weekIndex: t.weekIndex,
        status: "PENDING",
        notes: t.notes,
        needsValidation: t.needsValidation,
        source: "AGENT",
        party: t.party,
        type: t.type,
      };
    });
    // Una tarea recién escrita que el autoguardado todavía no mandó (sin id) también se ve.
    for (const t of actual?.tasks ?? []) {
      if (!t.id) tasks.push({ ...t, weekIndex: Math.min(t.weekIndex, Math.max(f.durationWeeks - 1, 0)) });
    }
    return {
      key: actual?.key ?? f.clave,
      id: f.id ?? undefined,
      name: f.name || "(sin nombre)",
      durationWeeks: f.durationWeeks,
      startWeek: f.startWeek,
      sessionCount: f.sessionCount,
      actualSessionCount: actual?.actualSessionCount ?? null,
      solapaCon: actual?.solapaCon ?? [],
      activityType: f.activityType,
      status: actual?.status ?? "PENDING",
      needsValidation: actual?.needsValidation,
      tasks,
    };
  }), [revision.proyeccion, ganttPorId, filaPorId]);
  const marcasDeLaPropuesta = useMemo(
    () =>
      new Map(
        (revision.proyeccion?.fases ?? []).flatMap((f, i) =>
          f.marca ? [[fasesDeLaPropuesta[i].key, f.marca] as const] : [],
        ),
      ),
    [revision.proyeccion, fasesDeLaPropuesta],
  );
  /* ⭐ L3 P3d · LA PROPUESTA SE DECIDE EN EL GANTT. La vista (`revision.vistaDelGantt`) habla de claves (el id de
     la viva, o `t:…`); el Gantt, de las `key` de sus filas. `vistaEnLasFilas` las pasa con `filaPorId`: una viva
     usa la key de su fila de hoy, y la fila extra de la que se quita (key = su id) también, así marcarla o
     desmarcarla no cambia la key (React conserva el nodo y el foco). */
  const filasDeLaPropuesta = useMemo(
    () =>
      revision.vistaDelGantt && revision.proyeccion
        ? vistaEnLasFilas(
            revision.vistaDelGantt,
            revision.proyeccion.fases.map((f, i) => ({ clave: f.clave, key: fasesDeLaPropuesta[i].key })),
            (id) => filaPorId.get(id)?.key,
          )
        : null,
    [revision.vistaDelGantt, revision.proyeccion, fasesDeLaPropuesta, filaPorId],
  );
  /* Al entrar, UNA vez por propuesta (su token): si las filas de las fases con cambios suman 40 o menos, esas fases
     se despliegan; si pasan (la propuesta grande), todo plegado: las filas de fase ya muestran cada número. */
  const desplegarAlEntrar =
    verPropuesta && revision.vistaDelGantt
      ? { clave: proposalMeta.current.runId ?? "propuesta", fases: fasesADesplegarAlEntrar(revision.vistaDelGantt) }
      : null;
  /* Lo que el Gantt necesita para pintar la propuesta y decidirla en sus filas: cada casilla va por la misma cola
     que sube al servidor (`revision.marcar`/`marcarVarios`: lo desmarcado es el `excluidos` de la propuesta). */
  const propuestaEnElGantt =
    revision.vistaDelGantt && filasDeLaPropuesta
      ? {
          vista: revision.vistaDelGantt,
          marcasPorKey: filasDeLaPropuesta.marcasPorKey,
          semanasPorKey: filasDeLaPropuesta.semanasPorKey,
          onMarcar: revision.marcar,
          onMarcarVarios: revision.marcarVarios,
          trabajando: aplicandoBorrador || descartando,
          irA: irAEnElGantt,
          desplegarAlEntrar,
          // Revisión de L1–L7 (#9): con el cierre fijado a mano, el chip dice que aplicar no lo cambia.
          cierre: revision.resumen ? cierreParaElGantt(revision.resumen, closeOverride || null) : null,
          recalculo: recalculoDeLaBarra,
          // L4: el porqué de cada fase muestra su fuente solo si calza con una real (`fuenteDelMotivo`).
          fuentes: referenciasEnPantalla?.fuentes ?? null,
          // L6: la frase de cada fase, con fuentes nuevas (manda sobre el motivo del paso 1).
          explicacion: explicacionDeLaPropuesta,
        }
      : null;
  /* El avance sin revisar (el cajón «Lo que detectó el agente»): la barra ofrece revisarlo y, si toca tareas que la
     propuesta quita o cambia, pide hacerlo antes de aplicar. */
  const avanceDeLaBarra =
    showProgressBanner && pendingProgress
      ? { hay: true, seCruza: avanceQueSeCruza(pendingProgress.tasks.map((t) => t.id), revision.borrador?.cambios ?? []) > 0 }
      : null;
  /* En «Ver la propuesta» el Gantt es de solo lectura también en lo que no es estructura
     (particularidades, sugerencias del equipo): lo que se mira ahí todavía no existe. */
  const puedeEditarElGantt = canEdit && !verPropuesta;

  /* ── Panel "Qué hacer acá" ────────────────────────────────────────────────────
     El armado del input se mudó a `lib/timeline/project-actions-input.ts` (puro), porque la
     bandeja del CSE tiene que resolver las acciones de 13-17 proyectos sin montar 17 canvases.
     Acá sigue calculándose LOCAL a propósito: la lista tiene que reaccionar a `ganttPhases`
     apenas el CSE toca una tarea, antes de que vuelva el próximo `load()`. Misma función, dos
     llamadores, cero divergencia posible. */
  const projectActions = useMemo(
    () =>
      actionsFromSignals(
        {
          anchorStartDate: anchor || null,
          detailConfirmedAt,
          hasTasks: hasAiDetail,
          pendingProgress: showProgressBanner,
          pendingProgressDias: showProgressBanner ? diasSinConfirmar(pendingProgress, null, new Date()) : null,
          pendingParticularidades: showParticBanner ? (pendingParticularidades?.length ?? 0) : 0,
          pendingProposal: !!proposal,
          /* El borrador vacío que espera sus tareas: «La IA está armando las tareas», sin «Revisar»; o,
             con su corrida muerta, que hay que descartarlo (cierre de la revisión de E2a). */
          armandoTareas: estadoDelVacio(proposal, estadoDeLasTareasEnPantalla) === "armando",
          tareasFallaron: estadoDelVacio(proposal, estadoDeLasTareasEnPantalla) === "fallo",
          pendingProposalAutoria: autoriaEnPantalla,
          particularidades,
          sugerenciasDelEquipo: sugerencias.length,
          phases: ganttPhases,
        },
        summary,
        hydratedNow,
      ),
    [
      ganttPhases, anchor, hydratedNow, summary, showProgressBanner, showParticBanner,
      pendingParticularidades, proposal, estadoDeLasTareasEnPantalla, detailConfirmedAt, hasAiDetail,
      particularidades, sugerencias, autoriaEnPantalla,
    ],
  );

  // El destino de cada acción vive en una TABLA PURA (`project-action-targets`), no en un if-chain.
  // Antes había un `return` final que mandaba lo no contemplado al tope del Gantt, y terminaron
  // cayendo ahí 8 de 16 acciones sin que nada avisara. Ahora el destino es explícito por id y hay un
  // test que exige que toda acción emitida tenga uno.
  const handleProjectAction = (id: string) => {
    const target = targetFor(id);
    if (!target) {
      // Solo pasa si alguien agregó una acción al motor sin destino — el test lo caza antes, pero en
      // runtime preferimos no hacer nada a mandarlo a un lugar cualquiera.
      console.warn(`[cronograma] acción sin destino declarado: ${id}`);
      return;
    }
    switch (target.kind) {
      case "drawer":
        // Los borradores del agente ya no son un banner: se abren.
        return setDraftsOpen(true);
      case "run":
        // Confirmar el detalle: el click ES la decisión (con confirmación de por medio). Mandarlo a
        // scrollear a un botón que dice lo mismo es fricción sin propósito.
        return setConfirmDetailOpen(true);
      case "particularidades":
        // El grupo viene de la TABLA, no de un if-chain acá: antes era
        // `id === "compromisos-sin-tarea" ? "compromisos" : "arreglar"`, o sea que cualquier
        // acción nueva caía en "arreglar" en silencio — el mismo fallback que este archivo
        // dice haber matado, escondido una capa más abajo.
        setFocusGroup((f) => ({ key: target.group, nonce: (f?.nonce ?? 0) + 1 }));
        return void document
          .getElementById(ANCHORS.particularidades)
          ?.scrollIntoView({ behavior: "smooth", block: "start" });
      case "anchor":
        /* El ancla de la etapa está en el widget del Resumen, oculto mientras se mira el cronograma:
           hay que cambiar de vista antes de hacer scroll (con el widget oculto no se mueve nada). */
        if (target.anchor === ANCHORS.etapa && onIrAlResumen) return onIrAlResumen(target.anchor);
        return void document
          .getElementById(target.anchor)
          ?.scrollIntoView({ behavior: "smooth", block: "start" });
      case "none":
        return; // la fila se renderiza sin botón; no debería llegar acá
    }
  };

  const publicarDesdeLaBarra = () => {
    setError(null);
    // #3 — Primera publicación: SIN modal de motivo. Reason vacío → el endpoint usa su
    // default genérico ("Publicación al cliente"), que el panel ya muestra como "sin
    // motivo". Republicaciones (ya publicado antes) SÍ piden el motivo del cambio.
    if (!hasPublishedOnce) void publishTimeline(true, "");
    else void openPublishModal();
  };
  /* «Más › Publicar ahora» (ProjectCanvasPanel): publicar aunque la línea diga «al día», para casos raros (el cliente
     dice que no ve algo). Hace lo mismo que el botón de la barra. El 0 inicial no publica. */
  /* Antes de publicar espera a que lo editado quede en la base (`esperarQueSeGuarde`, como «Regenerar todo»): la
     foto se arma con lo guardado, y sin esperar se publicaba lo de antes y la recarga borraba la edición en pantalla.
     Un pedido que llega mientras el cronograma carga se atiende al terminar de cargar. */
  const ultimoPedidoDePublicar = useRef(pedidoDePublicar);
  useEffect(() => {
    if (pedidoDePublicar === ultimoPedidoDePublicar.current || loading) return;
    ultimoPedidoDePublicar.current = pedidoDePublicar;
    if (!canEdit) {
      toast.error("No tienes permiso para publicar el cronograma.");
      return;
    }
    if (phases.length === 0) {
      toast.error("El cronograma no tiene fases todavía: no se puede publicar vacío.");
      return;
    }
    if (publishWorking) return;
    void (async () => {
      const motivo = await esperarQueSeGuarde();
      if (motivo) {
        toast.error(`No se publicó: ${motivo}`);
        return;
      }
      publicarDesdeLaBarra();
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- solo el pedido (o el fin de la carga) dispara
  }, [pedidoDePublicar, loading]);

  // Cáscara del Gantt a ancho completo (el skeleton viejo tenía `max-w-3xl`, así que la
  // página además saltaba en ancho al resolver).
  if (loading) return <CronogramaSkeleton />;

  /* Acá se contaban `totalTasks`, `pendingValidation` y `estimatedPhases`, y existían SOLO para
     alimentar los dos avisos ámbar permanentes que se borraron. ⚠ La tarea «por validar» NO tiene
     marca en el Gantt (desde c29efc3b, se reemplazó por la procedencia IA/CSE): el CSE la ve en la
     curación antes de aplicar, y la marca queda en la base (firmeza del baseline). Ver el
     encabezado de TimelineGantt.tsx. */

  // ── Drawer de detalle de tarea: resolución de la tarea VIVA + navegación ──────
  const drawerRanges = computePhaseRanges(phases);
  const selPhaseIdx = selectedTask ? phases.findIndex((p) => p._key === selectedTask.phaseKey) : -1;
  const selPhase = selPhaseIdx >= 0 ? phases[selPhaseIdx] : null;
  const selDraft = selPhase && selectedTask ? selPhase.tasks.find((t) => t._key === selectedTask.taskKey) ?? null : null;
  const drawerTask: GanttTask | null = selDraft
    ? {
        key: selDraft._key,
        id: selDraft.id,
        title: selDraft.title,
        weekIndex: selDraft.weekIndex,
        status: (selDraft.status ?? "PENDING") as GanttTaskStatus,
        notes: selDraft.notes,
        needsValidation: selDraft.needsValidation ?? false,
        source: selDraft.source,
        party: selDraft.party,
        type: selDraft.type,
        startDateOverride: selDraft.startDateOverride ?? null,
        dueDateOverride: selDraft.dueDateOverride ?? null,
      }
    : null;
  // Lista plana (orden de render) para navegar ↑/↓ entre tareas sin cerrar el drawer.
  const flatTasks = phases.flatMap((p) => p.tasks.map((t) => ({ phaseKey: p._key, taskKey: t._key })));
  const flatIdx = selectedTask
    ? flatTasks.findIndex((f) => f.phaseKey === selectedTask.phaseKey && f.taskKey === selectedTask.taskKey)
    : -1;
  const navigateTask = (dir: -1 | 1) => {
    if (flatIdx < 0) return;
    const next = flatTasks[flatIdx + dir];
    if (next) setSelectedTask(next);
  };

  /* E4 (2026-09): acá se proyectaba la vista previa de «Pedir cambio con IA» sobre el Gantt (de solo
     lectura, con el estado de cada tarea repuesto por id) y se contaba su resumen (tareas y fases que
     cambiaban, y el corrimiento del cierre). Se retiró con el botón: lo que el chat acuerda se lee en su
     lista numerada, con el corrimiento («LAS FECHAS SE DICEN SIEMPRE», lib/asistente/turno.ts). */

  /* ¿El cliente no ve lo guardado? Lo dice `publicacion` (el servidor compara el CONTENIDO publicado contra lo que se
     publicaría ahora; 7 dic 2026). Solo si no llegó (una respuesta que falló) queda la regla de fechas de antes: nunca
     se publicó, se editó (`lastEditedByHuman`) después, o cambió una particularidad visible en esta pantalla. */
  const hasUnpublishedChanges =
    phases.length > 0 &&
    (publicacion
      ? publicacion.estado !== "al-dia"
      : !publishedAt || (!!lastEditedAt && new Date(lastEditedAt) > new Date(publishedAt)) || particularidadesDirty);
  const lineaDePublicacion = publicacion ? lineaDeLaPublicacion(publicacion, hydratedNow) : null;
  // Para la barra: si hay ediciones sin guardar pero el cronograma está inválido,
  // mostramos el motivo (el auto-guardado espera a que se completen los campos).
  const validationMsg = phases.length > 0 ? validateLocal() : null;

  return (
    /* E4 P1: el PROVEEDOR DEL CHIP propio del cronograma, anidado adentro del del panel. Sin él, el «IA»
       de una fase no abría nada (el `onAbrir` del panel abre el cajón de los documentos, que acá no se
       monta), y un «Cambiar» tocado en otro documento se colaba como chip en este chat. Envuelve el
       Gantt, el chat y el header portalizado (el contexto cruza el portal). Se ofrece con la misma
       condición que el botón 💬. */
    <ChatDeSeccionProvider onAbrir={abrirElChatDesdeUnaFase}>
    <ChatDeSeccionDisponible cuando={canEdit && phases.length > 0} />
    {/* E3 P5: con el chat abierto sobre una propuesta, el cronograma se corre (en pantallas anchas): el
        cajón tapaba «Aplicar» y «Descartar» de la barra. Sin propuesta sigue tapando, a propósito
        (ChatDelAsistente.tsx). L3 P3d: desde `lg` (1024 px), no `xl`: entre 1024 y 1280 el cajón tapaba «Aplicar». */}
    <div className={chatAbierto && hayBorrador ? "relative lg:pr-[400px]" : "relative"}>
      {/* ⭐ EL CRONOGRAMA SE BLOQUEA MIENTRAS SE APLICA UN CAMBIO.

          Con las operaciones aplicar tarda ~1 ms más el viaje al servidor, así que la ventana es
          corta — pero corta no es cero, y en esa ventana el Gantt sigue siendo editable y muestra
          datos que están por cambiar. Alguien que arrastre una tarea justo ahí escribe sobre lo
          que se está escribiendo.

          ⚠ Va por ENCIMA del contenido (z-30) pero por DEBAJO del cajón del asistente (z-45): el
          chat tiene que seguir visible y usable mientras el cronograma se acomoda — es donde está
          el aviso de qué pasó. */}
      {ocupado.activo && <VeloDeGeneracion rotulo={ocupado.rotulo} detalle={ocupado.detalle} carteRef={carteldeBloqueoRef} />}
      {/* ⛔ `inert` ES LO QUE BLOQUEA DE VERDAD, y el velo solo lo hace parecer. Sin esto el
          contenido de abajo sigue siendo enfocable con Tab, editable desde el teclado, y
          clickeable por cualquier hijo con un z mayor que el del velo. `inert` saca el subárbol
          entero del foco y de los eventos: es el único «bloqueado» que no depende de adivinar
          z-index uno por uno. (React 19 lo pasa como atributo booleano.) */}
      {/* ⚠ MONTADA SIEMPRE, aunque esté vacía: una región viva tiene que estar en el DOM ANTES
          del cambio para que el lector de pantalla la observe. Insertarla ya con el texto adentro
          no anuncia nada. Va FUERA del subárbol inerte, o dejaría de leerse justo cuando importa. */}
      <p role="status" aria-live="polite" className="sr-only">
        {ocupado.activo ? `${ocupado.rotulo}. ${ocupado.detalle}` : ""}
      </p>
      <div className="space-y-4" inert={ocupado.activo}>
      {/* Logo del cliente — paridad con el preview del kickoff (lado Nexus). Clickeable
          para ajustar el tamaño: acá se edita la BASE del cliente y no un ajuste local,
          porque el cronograma NO es un canvas con bloques donde guardar uno. Por eso el
          popover lo dice con todas las letras. */}
      {clientLogoUrl && (
        <div className="flex items-center">
          <LogoSizePopover
            clientId={clientId}
            scale={clientLogoScale}
            onScale={setClientLogoScale}
            onPreview={setPreviewScale}
            editable={canEdit}
          >
            {/* `h-9` (36px) sale de la clase y pasa al calc: es el mismo valor, multiplicado. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={clientLogoUrl}
              alt="Logo del cliente"
              className="w-auto object-contain"
              style={{
                ...logoScaleStyle(resolveLogoScale(previewScale ?? clientLogoScale)),
                height: logoHeightCalc(36),
                // El tope de ancho ESCALA con el logo. Fijo en 180px, una banda 6,2:1 ya lo
                // toca al 100% y a partir de ahí subir el % no hacía nada visible.
                maxWidth: logoHeightCalc(180),
              }}
            />
          </LogoSizePopover>
        </div>
      )}

      {/* Acciones del cronograma → se pintan en el HEADER del panel (junto a "Acceso
          activo"), vía portal, para que estén al mismo nivel sin duplicar barras.
          El estado "Publicado" / Ocultar / Publicar vive SOLO en el pop-up de acceso. */}
      {headerSlot && createPortal(
        <>
          {/* Conversar el cambio ANTES de generarlo. Solo con cronograma armado: un asistente
              sobre un documento vacío no tiene qué modificar. */}
          {phases.length > 0 && (
            <button
              type="button"
              onClick={() => setVerComoCliente((v) => !v)}
              aria-pressed={verComoCliente}
              className={verComoCliente ? BOTON_DE_HERRAMIENTA_ACTIVO : BOTON_DE_HERRAMIENTA}
              title="La página del cronograma tal como la verá el cliente al publicarla. Su título, su logo y lo que muestra se editan ahí."
            >
              {verComoCliente ? "Volver al cronograma" : "Lo que ve el cliente"}
            </button>
          )}
          {canEdit && phases.length > 0 && (
            <button data-recorrido="cronograma.asistente"
              onPointerDown={() => {
                apretadoDelChatRef.current = Date.now();
              }}
              onClick={(e) => {
                // E3 P5: abierto a mano, el cajón sí toma el foco.
                setAperturaAutomatica(false);
                /* Revisión antes del push: alterna, salvo que se haya abierto SOLO en medio de este clic (el botón va
                   por portal, fuera del Gantt, y la apertura automática podía llegar entre su pointerdown y su click):
                   ese clic era para abrirlo, no lo cierra. Con el teclado (`detail` 0) no hay pointerdown: alterna. */
                const apretadoEn = e.detail > 0 ? apretadoDelChatRef.current : null;
                apretadoDelChatRef.current = null;
                const abiertoSoloEn = abiertoSoloEnRef.current;
                setChatAbierto((v) => abiertoTrasTocarElChat({ abierto: v, apretadoEn, abiertoSoloEn }));
                setPuntoDelChat(null);
              }}
              /* Sin esto, un lector de pantalla anuncia «Asistente, botón» idéntico abierto y
                 cerrado: la única señal del estado era el color. */
              aria-expanded={chatAbierto}
              aria-controls={ID_DEL_CAJON}
              className={
                chatAbierto
                  ? BOTON_DE_HERRAMIENTA_ACTIVO
                  : BOTON_DE_HERRAMIENTA
              }
              title="Conversa el cambio con Nexus: te dice qué se puede y qué fecha mueve."
            >
              {/* Mismo botón que «Nexus» en los demás documentos (rediseño del 2026-10-04; se llamaba «Asistente» hasta el 24 nov). */}
              <svg className="h-[15px] w-[15px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true">
                <path d="M21 12a8 8 0 01-11.6 7.1L4 20l1-4.6A8 8 0 1121 12z" />
              </svg>
              Nexus
              {/* Revisión de E3 (#17): llegó una propuesta y el chat no se abrió solo (la persona estaba en
                  otra cosa): el punto lo dice hasta que lo abra. */}
              {puntoDelChat !== null && puntoDelChat === tokenParaLaApertura && !chatAbierto ? (
                <>
                  <span aria-hidden="true" className="h-2 w-2 rounded-full bg-brand" />
                  <span className="sr-only">(hay una propuesta nueva para conversar)</span>
                </>
              ) : null}
            </button>
          )}
          {/* E2a: la espera de «Regenerar todo» / «Generar cronograma» se dice acá (y en la línea de
              arriba del Gantt), sin bloquear nada: el resultado queda en el servidor. También cuando
              la corrida de las tareas sigue sola (recargaste, o la pidió otra pestaña). Sin región
              viva propia: la que anuncia es la línea (`LineaDeLasTareas`), una sola vez. */}
          {(armando !== null || tareasDelBorrador?.estado === "armando") && (
            <span className="flex items-center gap-1.5 text-xs font-medium text-info-ink">
              <span className="w-3 h-3 border-2 border-info-line border-t-info-ink rounded-full animate-spin" />
              {/* El mismo criterio que la línea: «Revisando fases y tiempos…» solo con material elegido. */}
              {textoDelChipDeEspera(armando?.paso === 1, materialElegido, faseQueSeArma)}
            </span>
          )}
          {/* La propuesta de estructura, en la MISMA fila que las demás acciones.
              ── LA FALLA QUE ARREGLA ─────────────────────────────────────────
              Con una propuesta pendiente, esta fila quedaba VACÍA: el gate `!proposal` escondía
              los tres botones. Pero una propuesta de estructura NO congela el cronograma —el
              Gantt sigue editable y el aviso ámbar de abajo igual ofrece "Genera las tareas"—,
              así que la acción existía pero solo enterrada en un banner. Quedaban cuatro avisos
              apilados antes de ver el Gantt y ningún botón donde uno los busca.
              NO aplica: baja hasta la barra de revisión, donde cada cambio se ve con su detalle.
              L2: mientras se arma la propuesta no sale (no hay barra hasta que llegan las tareas). */}
          {canEdit && hayBorrador && revision.resumen && revision.resumen.total > 0 && modo === "barra" && (
            <button
              onClick={() =>
                document
                  .getElementById("cronograma-propuesta")
                  ?.scrollIntoView({ behavior: "smooth", block: "start" })
              }
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-primary text-primary-fg hover:bg-primary-hover transition-colors"
              title="La IA propuso cambios del cronograma: se revisan arriba del Gantt, antes de aplicarlos"
            >
              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-3 7h3m-3 4h3m-6-4h.01M9 16h.01" /></svg>
              {/* Con un cambio masivo, "Revisar 11 cambios" subestima lo que hay abajo: no son
                  once ajustes, es otro plan. El texto cambia; la CONDICIÓN del botón, no.
                  E2a: con tareas, «Revisar 57 cambios» mezclaría fases y tareas: se revisa «la propuesta». */}
              {revision.resumen.grupos.length > 0
                ? "Revisar la propuesta"
                : revision.resumen.magnitud.esCronogramaNuevo
                  ? "Revisar el cronograma nuevo"
                  : `Revisar ${revision.resumen.total} ${revision.resumen.total === 1 ? "cambio" : "cambios"}`}
            </button>
          )}
          {/* CTA bi-estado (#2): sin tareas (y nunca publicado) → "Generar cronograma" (crea las
              tareas iniciales); ya con tareas o publicado → "Chequear avance" (D.2). El gate
              !publicadoConTareas evita regenerar sobre un cronograma vivo (borraría fechas/avance).
              Publicado sin ninguna tarea (Total Finco, 2 dic 2026) no tiene nada que perder: sí se ofrece. */}
          {canEdit && phases.length > 0 && !propuestaIlegible && (
            !publicadoConTareas && !hasAiDetail ? (
              // Cronograma VIRGEN: "Generar cronograma" solo si tiene el permiso; si no,
              // no mostrar nada (NO caer al botón de avance — no hay avance que chequear
              // sobre un esqueleto sin tareas y el usuario no puede generarlas).
              canGenerateTimeline ? (
                <button data-recorrido="cronograma.generar"
                  onClick={() => void pedirPropuestaDeDetalle("primera")}
                  disabled={armando !== null || tareasDelBorrador?.estado === "armando"}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-white bg-brand hover:bg-brand-dark disabled:opacity-60 transition-colors"
                  title="Crea las tareas iniciales del cronograma con IA, sobre las fases del handoff. Si elegiste reuniones o notas, o escribiste instrucciones adicionales, primero revisa fases y tiempos con eso (tú decides cada cambio)"
                >
                  <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" /></svg>
                  Generar cronograma
                </button>
              ) : null
            ) : (
              <CronogramaProgressButton projectId={projectId} onDone={load} />
            )
          )}
          {/* E4 (2026-09): acá estaba «Pedir cambio con IA». Se retiró: los cambios con IA se piden en
              el chat (💬, o el «IA» de cada fase). */}
          {/* Tanda N — "Regenerar todo el cronograma": mismo gate que "Regenerar" por fase
              (hasAiDetail && canRegenerateTimeline). Preview de TODAS las fases → curación
              fase por fase en acordeón → aplicar todo en una transacción. */}
          {canEdit && phases.length > 0 && !proposal && hasAiDetail && canRegenerateTimeline && (
            <button data-recorrido="cronograma.generar"
              onClick={() => void pedirPropuestaDeDetalle("regen")}
              disabled={armando !== null || tareasDelBorrador?.estado === "armando"}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors bg-surface-muted border-line text-fg-secondary hover:bg-surface-hover disabled:opacity-60"
              title="Si elegiste reuniones o notas, o escribiste instrucciones adicionales, primero revisa fases y tiempos con eso; después arma las tareas de todas las fases. Todo llega en UNA propuesta que revisas arriba del Gantt antes de aplicarla"
            >
              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" /></svg>
              {/* Texto fijo (E2a): la espera la dicen el chip de al lado y la línea de arriba del Gantt. */}
              Regenerar todo el cronograma
            </button>
          )}
          {/* PT-0b — "Confirmar detalle" desacoplado de "Subir al cliente": habilita el gate
              detailConfirmedAt (las tareas por semana pueden cruzar al cliente) SIN publicar.
              Visible cuando hay tareas IA (source AGENT/MODIFIED) y el detalle aún no se confirmó.
              "Subir al cliente" lo sigue confirmando como red de seguridad idempotente. */}
          {canEdit && phases.length > 0 && !proposal && hasAiDetail && !detailConfirmedAt && (
            <button
              onClick={() => void confirmDetail()}
              disabled={confirmingDetail}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors bg-emerald-900/30 border-emerald-700/50 text-emerald-300 hover:bg-emerald-900/50 hover:border-emerald-600 disabled:opacity-60"
              title="Marca el detalle (tareas por semana) como validado para que pueda cruzar al cliente — no publica todavía"
            >
              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
              {confirmingDetail ? "Confirmando…" : "Confirmar detalle"}
            </button>
          )}
          {/* «Aprobar el plan» — congela la foto contra la que se mide el alcance, sin publicar
              nada. Va JUNTO a «Confirmar detalle» porque es el otro gesto explícito y terminal
              del canvas, y tiene el mismo dueño (el CSE).
              ⚠ Se pide ancla para mostrarlo: sin fecha de arranque el endpoint responde 400, y un
              botón que solo sirve para dar error enseña a ignorar los botones. */}
          {canEdit && phases.length > 0 && !proposal && anchor && (
            <button
              onClick={() => void approvePlan()}
              disabled={approvingPlan}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-line text-xs font-semibold text-fg-secondary hover:text-fg hover:border-fg-muted transition-colors disabled:opacity-60"
              title="Congela este plan como la promesa contra la que se mide el alcance. No le muestra nada al cliente."
            >
              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" /></svg>
              {approvingPlan ? "Aprobando…" : "Aprobar el plan"}
            </button>
          )}
        </>,
        headerSlot,
      )}

      {/* Refetch en curso tras una acción: el Gantt SIGUE en pantalla (no se reemplaza por
          el skeleton), solo se avisa que los datos se están actualizando. */}
      {refreshing && (
        <p className="text-xs text-fg-muted flex items-center gap-1.5" aria-live="polite">
          <Spinner size="xs" color="border-fg-muted" />
          Actualizando…
        </p>
      )}

      {/* Barra ÚNICA de guardar/publicar — mismo diseño que en el kickoff. El guardado es AUTOMÁTICO
          (interno): "Guardando…". «Publicar» es el único paso que congela la foto que ve el cliente.
          SIEMPRE a la vista (7 dic 2026): dice qué ve el cliente («la versión al día», «una versión de
          hace N días: hay cambios sin publicar» con qué cambió, «todavía no se publicó»), decidido por el
          contenido en el servidor (`publicacion`). Mientras relee después de guardar dice "Guardando…":
          un «al día» de antes del guardado no se muestra.
          ⭐ Con una propuesta de fases abierta queda LIBRE, con aviso (respuesta 4 de Elías,
          2026-09-24): antes se escondía, y el CSE no podía subir un avance porque había una
          sugerencia sin decidir. */}
      {canEdit && phases.length > 0 && (
        <PublishBar
          saving={saving || (dirty && validationMsg === null) || revisandoPublicacion}
          hint={dirty && validationMsg !== null ? validationMsg : undefined}
          unpublished={!dirty && hasUnpublishedChanges}
          onPublish={publicarDesdeLaBarra}
          publishing={publishWorking}
          pendingChip={lineaDePublicacion ? "Sin publicar" : "Guardado"}
          detail={lineaDePublicacion?.detalle ?? null}
          cleanMessage={lineaDePublicacion?.mensaje ?? "El cliente ve la versión al día."}
          savedMessage={
            (lineaDePublicacion?.mensaje ?? "Cambios guardados — el cliente todavía no los ve.") +
            (hayBorrador ? ` ${AVISO_SUBIR_CON_PROPUESTA}` : "")
          }
        />
      )}

      {/* La propuesta de fases guardada se revisa en SU barra, arriba del Gantt (más abajo,
          `RevisionDeLaPropuesta`): el mismo Gantt alterna «Ver como estaba antes» ↔ «Ver la
          propuesta». Ya no hay recuadros ni filas fantasma dentro del cronograma editable. */}

      {/* ── E4 (2026-09): LA PROPUESTA QUE ESTA VERSIÓN NO SABE LEER ─────────────────────────────
          Acá estaba el banner de la vista previa de «Pedir cambio con IA» (se retiró). Si en el
          servidor hubiera una propuesta guardada que no es un borrador, no traba nada: se dice en una
          línea y se ofrece descartarla; el cronograma sigue editable. */}
      {/* Revisión de E4 (#1): «Descartarla» pide confirmación (lo que proponía se pierde de la pantalla) y el
          servidor guarda una copia. La línea ya no invita a descartar. */}
      {propuestaIlegible && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-warn-line bg-warn-surface px-3 py-2 text-xs text-warn-ink">
          <span>Hay una propuesta guardada que esta versión no sabe leer.</span>
          {canEdit && (
            <button
              onClick={() => setConfirmarDescarteIlegible(true)}
              disabled={descartando}
              className="ml-auto rounded-lg border border-line px-2.5 py-1 font-semibold text-fg-muted hover:text-fg hover:bg-surface-hover disabled:opacity-60"
            >
              Descartarla
            </button>
          )}
        </div>
      )}

      {/* ── "Qué hacer acá", en UNA LÍNEA. Todo lo que antes ocupaba media pantalla arriba del
             Gantt vive acá adentro: se abre si el CSE quiere, y por defecto no compite con el
             documento que esta pantalla existe para mostrar. ── */}
      {!loading && phases.length > 0 && (
        <ProjectActionsLine actions={projectActions} onAction={handleProjectAction} />
      )}

      {/* ── EL CAJÓN DE BORRADORES DEL AGENTE ────────────────────────────────────────
          Avance detectado + particularidades propuestas. Los dos vivían como banners fijos
          arriba del Gantt; son decisiones que esperan, no información que haya que leer cada
          vez que se entra. Ahora se abren desde la línea de arriba ("Revisar avance" /
          "Revisar particularidades") y desde el enlace profundo de la bandeja.
          Las dos secciones conviven en el mismo cajón porque son la misma pregunta —qué
          detectó el agente desde la última sesión— y separarlas obligaba a abrir dos veces. */}
      <Modal
        open={draftsOpen && (showProgressBanner || showParticBanner)}
        onClose={() => setDraftsOpen(false)}
        title="Lo que detectó el agente"
        description="Nada de esto se aplicó todavía: revisa y confirma."
        size="xxl"
      >
      {/* Sin `id`: el ancla `cronograma-borradores` se borró de la tabla de destinos junto con el
          banner. Estos bloques ya no se alcanzan por scroll sino abriendo el cajón. */}
      <div className={`grid gap-4 items-start ${showProgressBanner && showParticBanner ? "lg:grid-cols-2" : "grid-cols-1"}`}>
        {showProgressBanner && (
          <div className="rounded-2xl border border-line bg-surface-muted px-5 py-4 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-8 h-8 rounded-lg bg-emerald-900/30 border border-emerald-700/40 flex items-center justify-center flex-shrink-0">
                <svg className="w-4 h-4 text-emerald-300" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6" /></svg>
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-fg">Avance detectado</p>
                <p className="text-xs text-fg-muted mt-0.5">Revisa lo que propone el agente y confirma antes de aplicar</p>
              </div>
              <div className="ml-auto flex items-center gap-2 flex-shrink-0">
                <button
                  onClick={discardProgress}
                  disabled={applyingProgress}
                  className="text-xs font-medium text-fg-muted hover:text-fg border border-line hover:bg-surface-hover rounded-lg px-3 py-1.5 disabled:opacity-50 transition-colors"
                >
                  Descartar
                </button>
                <button
                  onClick={applyProgress}
                  disabled={applyingProgress}
                  className="text-xs font-semibold text-white bg-brand hover:bg-brand-dark disabled:opacity-50 px-3.5 py-1.5 rounded-lg transition-colors"
                >
                  {applyingProgress ? "Aplicando…" : "Aplicar avance"}
                </button>
              </div>
            </div>

            {pendingProgress.reasoning && (
              <div className="flex gap-2.5">
                <svg className="w-4 h-4 text-fg-muted flex-shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 3v4M3 5h4M6 17v4m-2-2h4m5-16l2.286 6.857L21 12l-5.714 2.143L13 21l-2.286-6.857L5 12l5.714-2.143L13 3z" /></svg>
                <p className="text-[13px] leading-relaxed text-fg-secondary">{pendingProgress.reasoning}</p>
              </div>
            )}

            {bannerPhaseIds.map((pid) => {
              const phaseName = phases.find((p) => p.id === pid)?.name ?? "(fase)";
              const taskIds = phaseToTaskIds.get(pid) ?? [];
              const isHoy = pendingProgress.currentPhaseId === pid;
              const isProposedDone = proposedDone.has(pid);
              const resolvable = isPhaseResolvable(pid);
              const checked = resolvable && progressPhaseSel.has(pid);
              const pendingCount = taskIds.filter((id) => !progressTaskSel.has(id) && !progressSuspendedSel.has(id)).length;
              return (
                <div key={pid} className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-semibold text-fg">{phaseName}</span>
                    {isHoy && (
                      <span className="text-2xs font-semibold uppercase tracking-wide text-blue-300 bg-blue-900/30 border border-blue-700/40 rounded px-1.5 py-0.5">Hoy</span>
                    )}
                    {isProposedDone && (resolvable ? (
                      <button
                        type="button"
                        onClick={() => setProgressPhaseSel((s) => toggleSet(s, pid))}
                        className={`inline-flex items-center gap-1 text-2xs font-semibold rounded px-2 py-0.5 border transition-colors ${checked ? "text-emerald-300 bg-emerald-900/30 border-emerald-700/40" : "text-fg-muted border-line hover:bg-surface-hover"}`}
                      >
                        <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" /></svg>
                        {checked ? "Fase completada" : "Cerrar fase"}
                      </button>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-2xs font-medium text-amber-300">
                        <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v4m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" /></svg>
                        resuelve {pendingCount} {pendingCount === 1 ? "tarea" : "tareas"} para cerrarla
                      </span>
                    ))}
                  </div>
                  {taskIds.map((tid) => {
                    const meta = progressTaskMeta.get(tid);
                    const title = meta?.title ?? "(tarea)";
                    const party = effParty(meta?.party);
                    const isDone = progressTaskSel.has(tid);
                    const isSusp = progressSuspendedSel.has(tid);
                    const state: "done" | "suspended" | "pending" = isDone ? "done" : isSusp ? "suspended" : "pending";
                    return (
                      <div key={tid} className="flex flex-wrap items-center gap-2 py-1 pl-0.5">
                        <div className="flex-1 min-w-0 flex items-center gap-2 flex-wrap">
                          <span className={`text-sm ${isSusp ? "line-through text-fg-muted" : "text-fg-secondary"}`}>{title}</span>
                          <span
                            className={`text-[9px] font-bold uppercase tracking-wider rounded px-1.5 py-0.5 flex-shrink-0 border ${PARTY_META[party].cls}`}
                            title="Responsable de la tarea en el plan compartido"
                          >
                            {PARTY_META[party].label}
                          </span>
                        </div>
                        <div className="inline-flex rounded-lg border border-line overflow-hidden text-2xs font-semibold">
                          {([
                            { k: "done", label: "Hecha", on: "bg-emerald-900/30 text-emerald-300" },
                            { k: "suspended", label: "Suspendida", on: "bg-amber-900/30 text-amber-300" },
                            { k: "pending", label: "Pendiente", on: "bg-surface-hover text-fg" },
                          ] as const).map((opt) => (
                            <button
                              key={opt.k}
                              type="button"
                              onClick={() => setTaskState(tid, opt.k)}
                              className={`px-2.5 py-1 transition-colors ${state === opt.k ? opt.on : "text-fg-muted hover:text-fg"}`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              );
            })}

            <p className="text-xs text-fg-muted pt-3 border-t border-line leading-relaxed">
              Marca cada tarea como hecha, suspendida o pendiente. Una fase se cierra solo cuando todas sus tareas quedan resueltas. El agente propone; tú confirmas.
            </p>
          </div>
        )}

        {/* ── Banner: PARTICULARIDADES propuestas por el agente (PT-5) ── */}
        {/* Borrador SEPARADO del avance: el CSE tilda cuáles registrar y cuáles ve el cliente
            (visibleExternal por ítem). "Crear" persiste como Particularidad; "Descartar" tira el borrador.
            Misma estructura de header que "Avance detectado" (tile + título + subtítulo + acciones). */}
        {showParticBanner && pendingParticularidades && (
          <div className="rounded-2xl border border-line bg-surface-muted px-5 py-4 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-8 h-8 rounded-lg bg-violet-900/30 border border-violet-700/40 flex items-center justify-center flex-shrink-0">
                <svg className="w-4 h-4 text-violet-300" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z" /></svg>
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-fg">Particularidades detectadas</p>
                <p className="text-xs text-fg-muted mt-0.5">Marca cuáles registrar y cuáles verá el cliente</p>
              </div>
              <div className="ml-auto flex items-center gap-2 flex-shrink-0">
                <button
                  onClick={() => void discardParticularidades()}
                  disabled={applyingPartic}
                  className="text-xs font-medium text-fg-muted hover:text-fg border border-line hover:bg-surface-hover rounded-lg px-3 py-1.5 disabled:opacity-50 transition-colors"
                >
                  Descartar
                </button>
                <button
                  onClick={() => void applyParticularidades()}
                  disabled={applyingPartic || particSel.size === 0}
                  className="text-xs font-semibold text-white bg-brand hover:bg-brand-dark disabled:opacity-50 px-3.5 py-1.5 rounded-lg transition-colors"
                >
                  {applyingPartic ? "Creando…" : `Crear ${particSel.size}`}
                </button>
              </div>
            </div>

            <div className="space-y-2">
              {pendingParticularidades.map((pt, i) => {
                const kMeta = PARTICULARIDAD_KIND_META[pt.kind] ?? { label: pt.kind, cls: "text-fg-muted bg-surface-hover border-line" };
                const pMeta = PARTY_META[pt.party] ?? PARTY_META.SMARTEAM;
                const accepted = particSel.has(i);
                const visible = particVis.has(i);
                return (
                  <div key={i} className={`rounded-xl border border-line px-3 py-2.5 transition-colors ${accepted ? "bg-surface" : "bg-surface/40 opacity-55"}`}>
                    <div className="flex items-start gap-2.5">
                      <input
                        type="checkbox"
                        checked={accepted}
                        onChange={() => setParticSel((s) => { const n = new Set(s); if (n.has(i)) n.delete(i); else n.add(i); return n; })}
                        className="mt-0.5 h-3.5 w-3.5 accent-violet-500 flex-shrink-0"
                        title="Registrar esta particularidad"
                      />
                      <div className="flex-1 min-w-0 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className={`text-[9px] font-bold uppercase tracking-wider rounded px-1.5 py-0.5 border ${kMeta.cls}`}>{kMeta.label}</span>
                          <span className={`text-[9px] font-bold uppercase tracking-wider rounded px-1.5 py-0.5 border ${pMeta.cls}`}>{pMeta.label}</span>
                          {pt.weeksImpact != null && pt.weeksImpact > 0 && (
                            <span className="text-[11px] font-semibold text-red-300">+{plural(pt.weeksImpact, "semana", "semanas")}</span>
                          )}
                        </div>
                        <p className="text-sm text-fg font-medium leading-snug">{pt.title}</p>
                        {pt.detail && <p className="text-[12.5px] text-fg-secondary leading-relaxed">{pt.detail}</p>}
                        {/* Cita interna (fecha de la sesión + fragmento) — respalda el hecho; nunca cruza al cliente. */}
                        {pt.sourceQuote && (
                          <p className="text-[11px] text-fg-muted italic leading-relaxed">
                            {pt.occurredAt && <span className="not-italic text-fg-muted/70 mr-1">[{pt.occurredAt.slice(0, 10)}]</span>}
                            «{pt.sourceQuote}»
                          </p>
                        )}
                        <label className={`inline-flex items-center gap-1.5 text-[11px] font-medium cursor-pointer select-none ${accepted ? "text-fg-muted hover:text-fg" : "text-fg-muted/40 pointer-events-none"}`} title="Que el cliente la vea en su cronograma compartido">
                          <input
                            type="checkbox"
                            checked={visible}
                            disabled={!accepted}
                            onChange={() => setParticVis((s) => { const n = new Set(s); if (n.has(i)) n.delete(i); else n.add(i); return n; })}
                            className="h-3.5 w-3.5 accent-emerald-500"
                          />
                          Visible al cliente
                        </label>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            <p className="text-xs text-fg-muted pt-3 border-t border-line leading-relaxed">
              El agente las infirió de las sesiones. Registra solo las reales; marca «Visible al cliente» las que quieras exponer en su cronograma.
            </p>
          </div>
        )}
      </div>
      </Modal>

      {/* ── Error ── */}
      {error && (
        <div className="flex items-center gap-3 px-4 py-3 rounded-xl bg-red-900/20 border border-red-700/50 text-red-300">
          <span className="text-sm font-medium flex-1">{error}</span>
          {/* T1 (auditoría del deshacer, 2026-10-05): la salida de un guardado que no se puede arreglar solo con la
              próxima edición. Recarga lo último guardado (lo que no se guardó se pierde, y el texto de arriba lo dice). */}
          {ofrecerRecarga && (
            <button
              onClick={() => void recargarTrasEscribir({ avisar: false })}
              title="Vuelve a lo último guardado del cronograma"
              className="text-xs font-semibold text-danger-ink px-2 py-1 rounded border border-line bg-surface hover:bg-surface-hover"
            >
              Recargar
            </button>
          )}
          <button onClick={() => setError(null)} className="text-xs font-semibold text-red-200 hover:text-white px-2 py-1 rounded hover:bg-red-800/40">Cerrar</button>
        </div>
      )}

      {/* Acá vivían dos avisos ámbar permanentes: "N fases estimadas" y "se generó con handoff
          limitado". Los dos se fueron, y no se reemplazan por nada.
          Fallan el criterio de admisión que el propio motor de acciones declara: (a) no tienen una
          acción concreta —dicen "revisá", que no es un gesto—, (b) no empeoran si nadie los
          atiende, y (c) la fase estimada ya se lee en su fila (en el indicador de la fase). ⚠ La
          tarea sin validar NO tiene marca en el Gantt desde c29efc3b: se ve en la curación, antes
          de aplicar (ver el encabezado de TimelineGantt.tsx). Eran un índice permanente de marcas,
          ocupando el lugar del documento. Un aviso crónico deja de leerse a
          la semana; lo que consigue es que tampoco se lean los que sí importan. */}

      {/* ── EL cronograma. Propuesta guardada → su barra fija arriba del Gantt y el MISMO Gantt
             alterna «Ver la propuesta» (solo lectura, con marcas) ↔ «Ver como estaba antes» (el
             cronograma actual, editable). E4 (2026-09): se fue la vista previa de solo lectura de
             «Pedir cambio con IA». ── */}
      {/* ── INSTRUCCIONES DEL CSE PARA ESTE DOCUMENTO (X1) ─────────────────────
          Texto libre que el agente de detalle recibe como regla dura al generar/regenerar
          las tareas («las fases de QA van al final», «sin capacitaciones»). Vive en la entry
          `__doc` del canvas — no en una columna — y se pinta acá porque una instrucción que
          existe y no se ve termina re-escrita a mano en cada regeneración. */}
      {/* ── CONTEXTO DEL CRONOGRAMA (2026-09-23) ──────────────────────────────
          Las reuniones que alimentan al cronograma (la X y el «Agregar» del CSE) y sus notas a
          mano, con la caja de instrucciones de abajo como tercera pieza. Reemplaza a la caja suelta
          en el mismo lugar: arriba del documento no crece nada. */}
      {canEdit && (
        <CronogramaContextSection
          projectId={projectId}
          canEdit={canEdit}
          instruccionesActivas={!!briefGuardado}
          onMaterial={setMaterialElegido}
        >
        <div className="rounded-xl border border-line bg-surface px-4 py-2.5">
          <button
            onClick={() => setShowBrief((v) => !v)}
            className="flex items-center gap-1.5 text-xs font-semibold text-fg hover:text-brand transition-colors"
          >
            <svg className={`w-3 h-3 transition-transform ${showBrief ? "rotate-90" : ""}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
            </svg>
            Instrucciones adicionales
            {briefDirty && docBrief.trim() !== (briefGuardado ?? "") ? (
              <span className="text-[9px] font-bold uppercase tracking-wider text-amber-700 bg-amber-50 border border-amber-200 rounded-full px-1.5 py-0.5">
                sin guardar
              </span>
            ) : briefGuardado ? (
              <span className="text-[9px] font-bold uppercase tracking-wider text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-full px-1.5 py-0.5">
                activas
              </span>
            ) : null}
          </button>
          {showBrief && (
            <div className="mt-2 space-y-2">
              <p className="text-[11px] text-fg-muted leading-relaxed">
                El agente las cumple al detallar o regenerar el cronograma (ej. &quot;las tareas de QA
                van en la última semana de cada fase&quot;, &quot;no incluyas capacitaciones&quot;).
              </p>
              <textarea
                value={docBrief}
                onChange={(e) => { setDocBrief(e.target.value); setBriefDirty(true); }}
                rows={3}
                maxLength={TOPE_INSTRUCCIONES_DEL_DOC}
                placeholder='Ej.: "El pase a producción siempre es la última tarea de la fase de Entrega."'
                className="w-full px-3 py-2 text-xs bg-surface border border-line rounded-lg text-fg focus:outline-none focus:border-brand resize-y"
              />
              {/* El contador y el aviso del tope (2026-09-23): lo que pasa del tope no entra —el
                  navegador lo corta al pegar y la ruta lo corta al guardar—, y sin esto nadie se
                  enteraba. El número es la MISMA constante que usa la ruta. */}
              <div className="flex items-center justify-between gap-2">
                <p
                  className={`text-[10px] ${docBrief.length >= TOPE_INSTRUCCIONES_DEL_DOC ? "text-warn-ink" : "text-fg-muted"}`}
                  aria-live="polite"
                >
                  {docBrief.length.toLocaleString("es-CR")} / {TOPE_INSTRUCCIONES_DEL_DOC.toLocaleString("es-CR")}
                  {docBrief.length >= TOPE_INSTRUCCIONES_DEL_DOC && " · Llegaste al tope: lo que pegues de más no entra."}
                </p>
                <button
                  onClick={saveDocBrief}
                  disabled={savingBrief || !briefDirty || docBrief.trim() === (briefGuardado ?? "")}
                  className="text-xs font-semibold text-primary-fg bg-brand hover:opacity-90 disabled:opacity-50 px-3 py-1.5 rounded-lg transition-opacity"
                >
                  {savingBrief ? "Guardando…" : "Guardar instrucciones"}
                </button>
              </div>
            </div>
          )}
        </div>
        </CronogramaContextSection>
      )}

      {phases.length === 0 ? (
        /* ── EL POZO SIN SALIDA, TAPADO ─────────────────────────────────────────
           Acá había la misma frase y NINGÚN botón. El botón "Generar cronograma" que está
           arriba exige `phases.length > 0` —genera TAREAS dentro de fases que ya existen, no
           las fases— así que un proyecto sin handoff quedaba mirando una instrucción sin ningún
           gesto disponible: había que adivinar que el handoff vive en OTRA pestaña.
           No es un caso de borde: era el estado permanente de los 2 hermanos menores (cuyo
           handoff se redirigía al mayor, y por lo tanto sus fases aterrizaban allá) y es el
           estado de cualquier Implementación a la que todavía no se le generó el handoff. */
        <div className="rounded-2xl border border-dashed border-gray-700 px-5 py-8 text-center text-gray-400 space-y-4">
          <p className="text-sm">
            Genera el <span className="font-medium text-gray-300">Handoff</span> para ver el cronograma inicial — las fases salen de ahí.
          </p>
          <a
            href={resumenUrl}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-brand text-primary-fg text-sm font-medium hover:opacity-90 transition-opacity"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7h12m0 0l-4-4m4 4l-4 4m4 6H4m0 0l4 4m-4-4l4-4" />
            </svg>
            Ir al Handoff del proyecto
          </a>
        </div>
      ) : (
        // `space-y-4` propio: el wrapper existe para que el panel "Qué hacer acá" pueda saltar acá
        // (scrollIntoView), y replica el espaciado que estos hijos tenían sueltos en el contenedor.
        // Revisión de los arreglos: el clic y las teclas acá son el gesto que pospone la apertura del chat (el
        // puntero quieto encima, no).
        <div id="cronograma-gantt" className="space-y-4 scroll-mt-24" onPointerDownCapture={() => registrarGestoEnElGantt("apretar")} onKeyDownCapture={() => registrarGestoEnElGantt("tecla")}>
          {/* Revisión de E2a: con una propuesta abierta no se ofrece (sus tareas ya se arman o ya llegaron:
              el enlace solo daba «hay una propuesta sin decidir»), y el texto dice lo mismo que el
              `disabled`: mientras la IA arma, no vuelve a decir «Genera las tareas». E2b: ni con la
              línea que ofrece las tareas (dos llamados a lo mismo). Revisión de E4 (#5a): ni con una que no se
              sabe leer (`!proposal`; el botón de arriba tampoco se ofrece): el enlace terminaba en «resuélvela»
              sin barra donde resolverla. */}
          {canEdit && !hasAiDetail && !publicadoConTareas && canGenerateTimeline && !proposal && !ofrecerTareas && (
            <div className="flex items-start gap-2.5 px-4 py-3 rounded-xl bg-amber-500/10 border border-amber-700/50 text-amber-200">
              <svg className="w-4 h-4 flex-shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" /></svg>
              <p className="text-xs leading-relaxed">
                Este cronograma inicial fue creado con la información del <span className="font-semibold">Handoff</span>.{" "}
                <button
                  type="button"
                  onClick={() => void pedirPropuestaDeDetalle("primera")}
                  disabled={armando !== null || tareasDelBorrador?.estado === "armando"}
                  className="font-semibold underline underline-offset-2 hover:opacity-80 disabled:opacity-70 disabled:no-underline"
                >
                  {armando !== null || tareasDelBorrador?.estado === "armando" ? "Armando la propuesta…" : "Genera las tareas"}
                </button>{" "}
                para detallarlo y consensuar el avance con el cliente.
              </p>
            </div>
          )}
          {/* Lo que notó el paso 1 cuando no dejó propuesta (sin cambios, o lo acordado que no se pudo
              proponer): el aviso «los ves en «La IA también notó»» no puede quedar como una promesa
              rota. Se ve cuando esta pantalla ya no está pidiendo nada y no hay una barra que lo
              muestre: sin propuesta, o con el borrador vacío que espera sus tareas (no tiene barra;
              revisión de E2a). Con barra, lo muestra ella. Lo del vacío sale de lo GUARDADO, así se ve
              también al recargar (cierre de la revisión). */}
          {observacionesDeLaFranjaEnPantalla.length > 0 &&
            armando === null &&
            (!hayBorrador || !revision.resumen) && (
              <ObservacionesDelPaso1
                observaciones={observacionesDeLaFranjaEnPantalla}
                onCerrar={() => {
                  setObservacionesPaso1([]);
                  setFranjaCerradaPara(hayBorrador ? proposalMeta.current.runId : null);
                }}
              />
            )}
          {/* ⭐ LA REVISIÓN DE LA PROPUESTA DE FASES (E1 del borrador, 2026-09-24): UNA barra fija
              arriba del Gantt, con UN botón que alterna «Ver como estaba antes» ↔ «Ver la propuesta»
              sobre el MISMO Gantt (no se desmonta: las fases abiertas siguen abiertas y el scroll
              queda en su lugar), la lista numerada con casillas y el cierre antes → después.
              ⛔ La barra y el Gantt son HERMANOS dentro de este contenedor: un `sticky` no sale de su
              bloque padre, y así la barra queda fija mientras se recorre el Gantt entero. El Gantt es
              siempre el último hijo: aparecer o irse la barra no lo remonta. */}
          {verComoCliente && (
            <PaginaDelClienteEnNexus
              url={`/api/projects/${projectId}/timeline/pagina-del-cliente`}
              puedeEditar={canEdit}
              // Guardar enciende «Subir al cliente», como cualquier cambio del cronograma (el servidor marcó la edición).
              onGuardado={() => {
                setLastEditedAt(new Date().toISOString());
                void refrescarPublicacion();
              }}
              /* Si el cronograma termina de guardarse con la vista abierta (se cambió algo y se apretó enseguida), la
                 vista se relee: si no, mostraría fechas de antes del guardado. */
              recargarCon={saving ? null : guardadoDelGantt}
            />
          )}
          <div ref={revision.contenedorRef} className={verComoCliente ? "hidden" : "space-y-3"}>
          {/* E2a P6: la línea de las tareas SUELTA, en el mismo lugar que la barra, cuando no hay barra
              que la lleve (ver `lineaSuelta`): «Paso 1 de 2 · Revisando…» solo con material elegido.
              Revisión de E2a: suelta, la propuesta no tiene cambios (ni de fases), así que no promete
              aplicar «solo los cambios de fases»; y con un borrador guardado trae «Descartar», que vive
              en la barra (sin él, el borrador vacío que espera tareas no tenía salida).
              E2b: «ofrecer» — sin propuesta, pide el paso 2 SALTANDO el paso 1 (si no, re-propondría
              fases en bucle), dice si se aplicaron fases, y «Ahora no» la esconde. */}
          {canEdit && lineaSuelta && (
            <LineaDeLasTareas
              estado={lineaSuelta.estado}
              fase={lineaSuelta.fase}
              motivo={lineaSuelta.motivo}
              conMaterial={materialElegido}
              conCambiosDeFases={lineaSuelta.estado === "ofrecer" && ofertaConFases}
              deLaFase={faseQueSeArma}
              onAccion={
                lineaSuelta.estado === "ofrecer"
                  ? () => void pedirPropuestaDeDetalle(hasAiDetail ? "regen" : "primera", { saltarEstructura: true })
                  : armarLasTareas
              }
              onSecundaria={lineaSuelta.estado === "ofrecer" ? () => setOfrecerTareas(false) : undefined}
              onDescartar={hayBorrador && (!revision.resumen || modo === "armandose") ? () => void discardProposal() : undefined}
              descartando={descartando}
              trabajando={armando !== null}
              suelta
              /* L2: sin barra, la línea es el ancla de la propuesta: «Revisar…» y los avisos bajan hasta acá. */
              id={modo === "barra" ? undefined : "cronograma-propuesta"}
            />
          )}
          {canEdit && modo === "barra" && revision.resumen && mensajeDeLaBarra && (
            <RevisionDeLaPropuesta
              resumen={revision.resumen}
              mensaje={mensajeDeLaBarra}
              explicacion={explicacionDeLaPropuesta}
              vista={revision.vista}
              onAlternar={revision.alternar}
              onSiguiente={() => irAlSiguiente(1)}
              posicion={revision.posicion}
              onAplicar={() => void aplicarBorrador()}
              onDescartar={() => void discardProposal()}
              desde={autoriaEnPantalla ? fraseDeAutoria(autoriaEnPantalla) : desdeDeLaPropuesta(deDondeViene(proposal))}
              tareas={tareasDeLaBarra}
              onArmarTareas={armarLasTareas}
              recalculo={recalculoDeLaBarra}
              onRecalcular={canEdit && puedeArmarTareas ? recalc.lanzarYa : undefined}
              onForzar={canEdit && puedeArmarTareas ? revision.forzar : undefined}
              avance={avanceDeLaBarra}
              onRevisarAvance={() => setDraftsOpen(true)}
              enCurso={aplicandoBorrador ? "aplicar" : descartando ? "descartar" : null}
              cierreFijado={closeOverride || null}
              barraRef={revision.barraRef}
            />
          )}
          {/* 2026-10-02 · Lo acordado con el cliente (fecha límite y duración vendida) contra el cronograma de HOY.
              Con una propuesta en pantalla, la barra de arriba dice cómo queda con ella. */}
          {preguntasDelAvance && !verPropuesta && (
            <PreguntasDelAvance
              preguntas={preguntasDelAvance.preguntas}
              tareasMarcadas={preguntasDelAvance.marcadas}
              onCerrar={() => setPreguntasDelAvance(null)}
            />
          )}
          <LimitesDelCronograma
            projectId={projectId}
            limites={limites}
            ancla={anchor}
            fases={phases}
            canEdit={canEdit}
            onCambio={setLimites}
            /* 2026-11-18: la misma vara que «Regenerar todo» (sin permiso de IA, el botón no aparece) y nunca con una
               propuesta abierta: primero se decide esa. */
            onAjustarALoVendido={
              (hasAiDetail ? canRegenerateTimeline : canGenerateTimeline) && !proposal && !propuestaIlegible
                ? () => void pedirPropuestaDeDetalle(hasAiDetail ? "regen" : "primera", { ajustarALoVendido: true })
                : undefined
            }
            ajustando={armando !== null}
          />
          <TimelineGantt
            /* «Ver la propuesta»: el cronograma como quedaría, SOLO LECTURA y con marcas. Nunca pasa
               por `setPhases` ni por el guardado (plan §3.4): sale de `proyectar`. */
            anchor={verPropuesta && revision.proyeccion ? revision.proyeccion.ancla : anchor || null}
            phases={verPropuesta ? fasesDeLaPropuesta : ganttPhases}
            readOnly={verPropuesta || !canEdit}
            marcas={verPropuesta ? marcasDeLaPropuesta : undefined}
            /* L3 P3d: la propuesta se decide acá, en las filas (sus casillas, «Siguiente número», el cierre). */
            propuesta={verPropuesta ? (propuestaEnElGantt ?? undefined) : undefined}
            canDelete={canDelete}
            onToggleStatus={toggleStatus}
            debajoDeLaTarea={
              preguntaDeTarea && !verPropuesta
                ? (taskId) =>
                    taskId === preguntaDeTarea.taskId ? (
                      <PreguntaDeTiempo
                        key={preguntaDeTarea.id}
                        pregunta={preguntaDeTarea}
                        variante="fila"
                        onCerrar={() => setPreguntaDeTarea(null)}
                        onListo={() => {
                          const id = preguntaDeTarea.id;
                          window.setTimeout(() => setPreguntaDeTarea((p) => (p?.id === id ? null : p)), 6000);
                        }}
                      />
                    ) : null
                : undefined
            }
            onUpdateTask={(phaseKey, taskKey, patch) => updateTask(phaseKey, taskKey, patch)}
            onAddTask={addTask}
            onUpdatePhase={updatePhase}
            onAddPhase={addPhase}
            onRemovePhase={removePhase}
            onMoveTask={moveTask}
            onReorderPhases={reorderPhases}
            onSetAnchor={verPropuesta ? undefined : setAnchorFromGantt}
            /* El cierre fijado a mano (Tanda K) se ve en LAS DOS vistas: aplicar no lo toca, así que
               es la fecha que muestra el cronograma después de aplicar. Antes la propuesta pasaba
               null y la fecha del encabezado saltaba al alternar aunque nada moviera el cierre. En la
               vista de la propuesta es de solo lectura (sin `onSetCloseOverride`). */
            closeOverride={closeOverride}
            onSetCloseOverride={verPropuesta ? undefined : setCloseOverrideFromGantt}
            fechaLimite={limites ? (limitesVigentes(limites).fecha?.valor ?? null) : null}
            /* E4 P1: el «IA» de cada fase abre el chat con esa fase señalada (el Gantt lo toma del
               proveedor del chip de arriba), con y sin propuesta. Con una propuesta abierta, el chat la
               edita (E3). */
            onRegeneratePhase={
              // Rehacer una fase solo tiene sentido cuando YA hay detalle IA, y queda para quien puede
              // regenerar (cronograma.regenerate).
              // Con una propuesta en pantalla, no: hay UN borrador por proyecto (el servidor responde
              // 409). Sin propuesta tampoco hay vista de la propuesta. E2b: ni mientras esta pantalla
              // ya pide algo (`armando`): sería una segunda corrida pagada.
              hasAiDetail && canRegenerateTimeline && !proposal && armando === null
                ? (phase) => void pedirRegenerarFase(phase)
                : undefined
            }
            onOpenTask={(pk, tk) => setSelectedTask({ phaseKey: pk, taskKey: tk })}
            kickoffDate={kickoffDate || null}
            particularidades={particularidades}
            publicadas={publicadas}
            onToggleParticularidadVisible={puedeEditarElGantt ? toggleParticularidadVisible : undefined}
            onCerrarParticularidad={puedeEditarElGantt ? cerrarParticularidad : undefined}
            onEditParticularidad={puedeEditarElGantt ? setEditingParticularidadId : undefined}
            onAddParticularidad={puedeEditarElGantt ? () => setCreatingParticularidad(true) : undefined}
            sugerenciasSlot={
              // El componente se auto-oculta si no hay ninguna. Solo para quien puede editar el
              // cronograma: aprobar una sugerencia ES escribir (y en la vista de la propuesta, no).
              puedeEditarElGantt ? (
                <SugerenciasParticularidad projectId={projectId} sugerencias={sugerencias} onResolved={load} />
              ) : undefined
            }
            onConvertParticularidad={puedeEditarElGantt ? setConvertingParticularidadId : undefined}
            onOpenConvertedTask={
              verPropuesta
                ? undefined
                : (taskId) => {
                    // El id de la tarea no dice en qué fase vive; el drawer se abre por (phaseKey, taskKey).
                    for (const p of phases) {
                      const t = p.tasks.find((tk) => tk.id === taskId);
                      if (t) return setSelectedTask({ phaseKey: p._key, taskKey: t._key });
                    }
                    toast.info("Esa tarea ya no está en el cronograma.");
                  }
            }
            focusGroup={focusGroup}
          />
          </div>
        </div>
      )}

      <TaskDetailDrawer
        open={!!drawerTask}
        task={drawerTask}
        phaseKey={selectedTask?.phaseKey ?? null}
        phaseName={selPhase?.name ?? ""}
        phaseDurationWeeks={selPhase?.durationWeeks ?? 1}
        absolutePhaseStart={selPhaseIdx >= 0 ? drawerRanges[selPhaseIdx].start : 0}
        anchor={anchor || null}
        onClose={() => setSelectedTask(null)}
        onToggleStatus={toggleStatus}
        onUpdateTask={(pk, tk, patch) => updateTask(pk, tk, patch)}
        onRemoveTask={removeTask}
        canDelete={canDelete}
        onNavigate={navigateTask}
        hasPrev={flatIdx > 0}
        hasNext={flatIdx >= 0 && flatIdx < flatTasks.length - 1}
      />

      {/* Editar una particularidad ya creada (contenido + visibilidad + fase + borrar) */}
      {(() => {
        const editing = editingParticularidadId ? particularidades.find((p) => p.id === editingParticularidadId) : null;
        if (!editing) return null;
        return (
          <ParticularidadEditModal
            particularidad={editing}
            phases={phases}
            saving={savingParticularidad}
            onSave={(patch) => void saveParticularidad(editing.id, patch)}
            onDelete={() => void deleteParticularidad(editing.id)}
            onClose={() => setEditingParticularidadId(null)}
          />
        );
      })()}

      {/* Crear un AVISO a mano: mismo formulario, sin Eliminar, arranca en "Aviso" y visible */}
      {creatingParticularidad && (
        <ParticularidadEditModal
          particularidad={null}
          phases={phases}
          saving={savingParticularidad}
          onSave={(patch) => void createParticularidad(patch)}
          onClose={() => setCreatingParticularidad(false)}
        />
      )}

      {/* "Confirmar detalle" disparado desde el panel: el CTA ejecuta en vez de mandarte a buscar
          el botón, pero hacer que las tareas por semana crucen al cliente merece un "¿seguro?". */}
      <ConfirmDialog
        open={confirmDetailOpen}
        title="Confirmar el detalle de tareas"
        description="Las tareas por semana van a cruzar al cronograma que ve el cliente. Puedes seguir editándolas después."
        confirmLabel="Confirmar detalle"
        loading={confirmingDetail}
        onConfirm={async () => {
          await confirmDetail();
          setConfirmDetailOpen(false);
        }}
        onCancel={() => setConfirmDetailOpen(false)}
      />

      {/* Revisión de E4 (#1): descartar lo que esta versión no sabe leer. El servidor guarda una copia del JSON
          (TimelineChange), pero en pantalla no se vuelve a ver. */}
      <ConfirmDialog
        open={confirmarDescarteIlegible}
        title="Descartar la propuesta"
        description="Lo que proponía se pierde de la pantalla. El cronograma no cambia."
        confirmLabel="Descartarla"
        loading={descartando}
        onConfirm={async () => {
          await discardProposal(undefined, { ilegible: true });
          setConfirmarDescarteIlegible(false);
        }}
        onCancel={() => setConfirmarDescarteIlegible(false)}
      />

      {/* E2b (2026-09-25): «Regenerar» de una fase abría acá su modal de dos columnas
          (`PhaseRegenModal`), armado en memoria con la vista previa. Ahora deja una propuesta
          guardada que se revisa en la barra de arriba del Gantt; el aviso de «esta tarea ya existe en
          otra fase» sale del núcleo del borrador (`resumir`). */}

      {/* Tanda N — "Regenerar todo el cronograma" abría acá su acordeón de dos columnas
          (`AllPhasesRegenModal`), armado en memoria con el resultado del paso 2. Desde E2a
          (2026-09-25) ese resultado queda en el servidor, dentro de la MISMA propuesta que las
          fases, y se revisa en la barra de arriba del Gantt: el acordeón ya no se monta. Sus
          esperas tampoco abren una ventana encima (Elías, 2026-09-24: «que no esté en un modal o
          pop-up»): las dicen el chip del encabezado y la línea de arriba del Gantt. */}

      {/* Convertir un hecho en trabajo: dueño, fase y semana. Nada se aplica solo. */}
      {(() => {
        const conv = convertingParticularidadId
          ? particularidades.find((p) => p.id === convertingParticularidadId)
          : null;
        if (!conv) return null;
        return (
          <ParticularidadToTaskModal
            particularidad={conv}
            phases={ganttPhases}
            anchor={anchor || null}
            currentWeek={hydratedNow ? currentWeekIndex(anchor || null, hydratedNow) : null}
            saving={savingParticularidad}
            onConvert={(payload) => void convertParticularidad(conv.id, payload)}
            onClose={() => setConvertingParticularidadId(null)}
          />
        );
      })()}


      {/* Razón del cambio — SOLO al "Subir al cliente" (no en el auto-guardado). Queda
          registrada con un snapshot de lo publicado (TimelineChange) para D.3 (vendido vs real). */}
      {publishReasonOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
          onClick={() => { if (!publishWorking) setPublishReasonOpen(false); }}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-gray-900 border border-gray-700 shadow-2xl p-5 space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div>
              <h3 className="text-sm font-semibold text-gray-100">Publicar</h3>
              <p className="text-xs text-gray-400 mt-0.5">
                Indica qué cambió en esta versión. Queda registrado con un snapshot de lo publicado
                para comparar después lo planificado contra lo real.
              </p>
            </div>
            {/* Subir queda libre con una propuesta abierta, pero se dice (respuesta 4 de Elías). */}
            {hayBorrador && (
              <p className="rounded-lg border border-warn-line bg-warn-surface px-2.5 py-1.5 text-[11px] leading-relaxed text-warn-ink">
                {AVISO_SUBIR_CON_PROPUESTA}
              </p>
            )}
            <div className="flex items-center gap-1.5 text-[11px] text-gray-500">
              <svg className="w-3 h-3 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" /></svg>
              {suggestingReason ? "Analizando los cambios…" : "Sugerencia automática según los cambios — edita si quieres."}
            </div>
            <textarea
              value={publishReasonText}
              onChange={(e) => setPublishReasonText(e.target.value)}
              rows={3}
              autoFocus
              placeholder="Ej: el cliente pidió correr la fase de arquitectura una semana."
              className="w-full px-3 py-2 text-sm bg-gray-800 border border-gray-700 rounded-lg text-gray-100 placeholder-gray-500 focus:outline-none focus:border-blue-500 resize-none"
            />
            {error && <p className="text-xs text-red-400">{error}</p>}
            <div className="flex items-center justify-end gap-2">
              <button
                onClick={() => setPublishReasonOpen(false)}
                disabled={publishWorking}
                className="text-xs font-medium text-gray-400 hover:text-white border border-gray-700 hover:border-gray-500 rounded-lg px-3 py-1.5 disabled:opacity-50 transition-colors"
              >
                Cancelar
              </button>
              <button
                onClick={() => publishTimeline(true, publishReasonText)}
                disabled={publishWorking || publishReasonText.trim().length === 0}
                className="text-xs font-semibold text-white bg-amber-600 hover:bg-amber-500 disabled:opacity-40 px-4 py-1.5 rounded-lg transition-colors"
              >
                {publishWorking ? "Publicando…" : "Publicar"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ⭐ Un acuerdo con operaciones entra por `aplicarOperacionesAcordadas`: un PUT directo, sin
          modelo ni vista previa (lo que se revisa es la lista numerada del chat). El chat acuerda;
          escribir sigue siendo de esta pantalla, con su permiso. */}
      <ChatDelAsistente
        base={`/api/projects/${projectId}`}
        pieza="timeline"
        piezaLabel="Cronograma"
        abierto={chatAbierto}
        onClose={() => setChatAbierto(false)}
        /* ⭐ UN SOLO CARRIL. Con operaciones se ejecuta acá mismo, en milisegundos. E4 (2026-09): el
           carril lento («Pedir cambio con IA», para los acuerdos viejos de texto) se retiró; escribir
           texto nuevo en la nota de una fase es `fase.nota`. Un acuerdo viejo pide que se lo vuelva a
           pedir (`motivoDelChat`).
           E3 P5: un acuerdo hecho para una propuesta va a ELLA (`atenderElAcuerdo`). */
        onAplicar={atenderElAcuerdo}
        motivoParaNoAplicar={motivoDelChat}
        /* Abierto solo (llegó una propuesta): no se le roba el foco a quien estaba en otra cosa. */
        enfocarAlAbrir={!aperturaAutomatica}
        /* Revisión de E4 (#10): el «IA» de una fase con el cajón ya abierto también lleva el cursor al campo. */
        pedidoDeFoco={pedidoDeFoco}
        /* L1: el subtítulo, el aviso fijo (aunque haya historial), la ayuda del campo y la bienvenida, por
           estado (`entradaDelChat`). Reemplaza a la referencia de E3 (#12), que solo existía con una propuesta
           editable y callaba en todo lo demás. */
        aviso={avisoDelChat(estadoParaElChat(entradaDelChat))}
        /* L1: dónde empieza la propuesta en la conversación: la corrida de su token (se mueve sola si llega otra). */
        divisoria={divisoriaDelChat(estadoParaElChat(entradaDelChat), autoriaEnPantalla?.cuando ?? null)}
      />
      </div>
    </div>
    </ChatDeSeccionProvider>
  );
}



/**
 * Ajuste del tamaño del logo desde el cronograma.
 *
 * Acá se edita la BASE del cliente (`Client.logoScale`), no un ajuste local: el cronograma
 * no es un canvas con bloques donde guardar uno propio. El popover lo dice explícitamente
 * — cambiarlo desde acá mueve también la portada del kickoff, la propuesta y el PDF, y eso
 * tiene que estar a la vista ANTES de tocar la barra, no descubrirse después.
 */
function LogoSizePopover({
  clientId, scale, onScale, onPreview, editable, children,
}: {
  clientId: string;
  scale: number | null;
  onScale: (pct: number | null) => void;
  onPreview: (pct: number | null) => void;
  editable: boolean;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  usePopoverDismiss(open, useCallback(() => setOpen(false), []), wrapRef);

  if (!editable) return <>{children}</>;

  const guardar = (pct: number | null) => {
    onPreview(null);
    onScale(pct);
    void fetch(`/api/clients/${clientId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ logoScale: pct }),
    }).catch(() => {});
  };

  return (
    <div ref={wrapRef} className="relative inline-flex items-center">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        title="Ajustar el tamaño del logo"
        className="inline-flex cursor-pointer rounded-md p-0.5 hover:bg-surface-hover"
      >
        {children}
      </button>
      {open && (
        <div
          role="dialog"
          className="absolute left-0 top-full z-30 mt-2 w-64 rounded-xl border border-line bg-surface p-3 shadow-lg"
        >
          <ScaleSlider
            value={scale}
            base={LOGO_SCALE_DEFAULT}
            min={LOGO_SCALE_MIN}
            max={LOGO_SCALE_MAX}
            step={LOGO_SCALE_STEP}
            label="Tamaño del logo"
            resetLabel="Volver al normal"
            onPreview={onPreview}
            onCommit={guardar}
          />
          <p className="mt-2 text-[11px] text-fg-muted">
            Es el tamaño del cliente: afecta también el kickoff, la propuesta y el PDF.
          </p>
        </div>
      )}
    </div>
  );
}
