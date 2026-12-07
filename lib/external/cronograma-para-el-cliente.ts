/**
 * lib/external/cronograma-para-el-cliente.ts — LO QUE CRUZA AL CLIENTE del cronograma, armado desde las filas. PURO.
 *
 * Es la proyección que se congela al publicar (`ProjectTimeline.publishedSnapshot`). La usan:
 *   · `readClientTimeline` (lib/external/timeline-view.ts): lee las filas y proyecta. Es lo que publica «Publicar».
 *   · el GET del cronograma (app/api/projects/[projectId]/timeline): proyecta el árbol que ya leyó, sin otra consulta,
 *     y lo compara contra la foto publicada para decir si el cliente ve la versión al día
 *     (lib/timeline/cambios-sin-publicar.ts).
 * Una sola función: lo que el GET dice que «cambió» es exactamente lo que publicar le mostraría al cliente.
 *
 * Reglas del filtro (las de siempre, ver timeline-view.ts):
 *   · Tareas SOLO con el detalle confirmado; no cruzan las SUSPENDED ni las «por validar» (`cruzaAlCliente`).
 *     Por tarea: título, semana, duración (solo si es más de una), estado, responsable y tipo. Nada más.
 *   · Particularidades SOLO visibles y confirmadas (`visibleExternal && !needsValidation`), con sus 8 campos.
 *   · La página del cliente (título, logo, qué se muestra) viaja con la foto.
 *
 * Orden: fases por `order`; tareas por semana, `order` y, si empatan, por id (antes el empate lo decidía la base y dos
 * lecturas de lo mismo podían salir en otro orden); particularidades de la más nueva a la más vieja.
 */
import { cruzaAlCliente } from "./tarea-del-cronograma";
import { leerPaginaDelCliente } from "./pagina-del-cliente";
import { semanasDeLaTarea } from "@/lib/timeline/weeks";
import type { ExternalParticularidad, ExternalTimelineData, ExternalTimelineTask } from "./timeline-view-types";

export interface FaseParaElCliente {
  id: string;
  name: string;
  order: number;
  durationWeeks: number;
  startWeek: number | null;
  sessionCount: number | null;
  notes: string | null;
  activityType: string | null;
}

export interface TareaParaElCliente {
  id: string;
  phaseId: string;
  title: string;
  weekIndex: number;
  order: number;
  semanas: number | null;
  status: string;
  party: string | null;
  type: string | null;
  needsValidation: boolean;
}

export interface ParticularidadParaElCliente {
  kind: string;
  party: string;
  title: string;
  detail: string | null;
  weeksImpact: number | null;
  phaseId: string | null;
  occurredAt: Date;
  estado: string | null;
  visibleExternal: boolean;
  needsValidation: boolean;
}

/** Las filas que hacen falta. `tareas: null` = no se leyeron (sin el detalle confirmado no se consultan). */
export interface FilasDelCronograma {
  anchorStartDate: Date | null;
  detailConfirmedAt: Date | null;
  paginaDelCliente: unknown;
  phases: FaseParaElCliente[];
  tareas: TareaParaElCliente[] | null;
  particularidades: ParticularidadParaElCliente[];
}

/** Los campos de una tarea que pide la proyección (para el `select` de Prisma). */
export const SELECT_TAREA_PARA_EL_CLIENTE = {
  id: true,
  phaseId: true,
  title: true,
  weekIndex: true,
  order: true,
  semanas: true,
  status: true,
  party: true,
  type: true,
  needsValidation: true,
} as const;

/** Los campos de una fase que pide la proyección. */
export const SELECT_FASE_PARA_EL_CLIENTE = {
  id: true,
  name: true,
  order: true,
  durationWeeks: true,
  startWeek: true,
  sessionCount: true,
  notes: true,
  activityType: true,
} as const;

/** Los campos de una particularidad que pide la proyección (incluye las dos marcas que filtran y nunca cruzan). */
export const SELECT_PARTICULARIDAD_PARA_EL_CLIENTE = {
  kind: true,
  party: true,
  title: true,
  detail: true,
  weeksImpact: true,
  phaseId: true,
  occurredAt: true,
  estado: true,
  visibleExternal: true,
  needsValidation: true,
} as const;

/**
 * Proyecta las filas a lo que ve el cliente. `null` = no hay cronograma.
 * `conDetalle: true` proyecta las tareas aunque el detalle no esté confirmado: es lo que hace «Publicar» (confirma el
 * detalle antes de congelar). Sin las tareas leídas (`tareas: null`) no hay tareas que proyectar.
 */
export function proyectarCronogramaParaElCliente(
  filas: FilasDelCronograma | null,
  o: { conDetalle?: boolean } = {},
): ExternalTimelineData {
  if (!filas) return { exists: false, anchorStartDate: null, phases: [], particularidades: [] };

  const conTareas = (!!filas.detailConfirmedAt || o.conDetalle === true) && filas.tareas !== null;
  let tareasPorFase: Map<string, ExternalTimelineTask[]> | null = null;
  if (conTareas) {
    tareasPorFase = new Map();
    const ordenadas = [...(filas.tareas ?? [])].sort(
      (a, b) => a.weekIndex - b.weekIndex || a.order - b.order || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
    );
    for (const t of ordenadas) {
      // Una SUSPENDED se descartó del plan y una «por validar» el CSE no la revisó: ninguna es del cliente.
      if (!cruzaAlCliente(t)) continue;
      const lista = tareasPorFase.get(t.phaseId) ?? [];
      const semanas = semanasDeLaTarea(t.semanas);
      // La duración cruza solo si es más de una semana (una foto de antes y una de ahora de lo mismo, iguales).
      lista.push({ title: t.title, weekIndex: t.weekIndex, ...(semanas > 1 ? { semanas } : {}), status: t.status, party: t.party, type: t.type });
      tareasPorFase.set(t.phaseId, lista);
    }
  }

  const fases = [...filas.phases].sort((a, b) => a.order - b.order);

  // DOS barreras a propósito: visible (el CSE decidió comunicarla) y confirmada (no es una sugerencia sin revisar).
  const particularidades: ExternalParticularidad[] = filas.particularidades
    .filter((p) => p.visibleExternal && !p.needsValidation)
    .sort((a, b) => b.occurredAt.getTime() - a.occurredAt.getTime())
    .map((p) => ({
      kind: p.kind,
      party: p.party,
      title: p.title,
      detail: p.detail,
      weeksImpact: p.weeksImpact,
      phaseId: p.phaseId,
      occurredAt: p.occurredAt.toISOString(),
      estado: p.estado,
    }));

  const pagina = leerPaginaDelCliente(filas.paginaDelCliente);
  return {
    exists: true,
    anchorStartDate: filas.anchorStartDate?.toISOString() ?? null,
    phases: fases.map((f) => ({
      id: f.id,
      name: f.name,
      order: f.order,
      durationWeeks: f.durationWeeks,
      startWeek: f.startWeek,
      sessionCount: f.sessionCount,
      notes: f.notes,
      activityType: f.activityType,
      ...(tareasPorFase ? { tasks: tareasPorFase.get(f.id) ?? [] } : {}),
    })),
    particularidades,
    ...(pagina ? { pagina } : {}),
  };
}
