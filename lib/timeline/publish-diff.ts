/**
 * lib/timeline/publish-diff.ts
 *
 * Sugerencia de "razón del cambio" al «Subir al cliente» — diff DETERMINISTA (no IA) entre la
 * última foto publicada (`publishedSnapshot`) y la que se va a publicar (`readClientTimeline`).
 * Describe EXACTAMENTE lo que el cliente verá distinto: tareas agregadas/quitadas, fases
 * agregadas/quitadas, particularidades que se hicieron visibles/se ocultaron, y si se movió el
 * arranque. Función PURA (sin Prisma), para precargar el textarea del modal (editable).
 */
import type { ExternalTimelineData } from "@/lib/external/timeline-view-types";
import { compactarPagina } from "@/lib/external/pagina-del-cliente";
import { projectedEnd, endShiftFragment } from "./weeks";

/** Día de calendario de un ISO, para comparar fechas sin que el instante meta ruido. */
const dia = (iso: string | null | undefined): string | null => (iso ? iso.slice(0, 10) : null);

/** Las fases ordenadas por `order` — `computePhaseRanges` lo exige y un snapshot viejo puede
 *  no venir ordenado (el de hoy sí, pero ordenar es barato y evita un span mal en silencio). */
const ordenadas = (data: ExternalTimelineData) =>
  [...(data.phases ?? [])].sort((a, b) => a.order - b.order);

// ── Claves de identidad para los diffs de conjunto ──────────────────────────────
// Las tareas del snapshot externo NO tienen id → clave por (fase|título|semana).
const taskKeys = (data: ExternalTimelineData): Set<string> => {
  const keys = new Set<string>();
  for (const ph of data.phases ?? []) {
    for (const t of ph.tasks ?? []) keys.add(`${ph.id}|${t.title}|${t.weekIndex}`);
  }
  return keys;
};
// Particularidades VISIBLES por (título|fecha) — el snapshot solo trae las visibles.
const partKeys = (data: ExternalTimelineData): Set<string> => {
  const keys = new Set<string>();
  for (const p of data.particularidades ?? []) keys.add(`${p.title}|${p.occurredAt}`);
  return keys;
};

/** Cardinal de A \ B (elementos de A que no están en B). */
const countMissing = (a: Set<string>, b: Set<string>): number => {
  let n = 0;
  for (const k of a) if (!b.has(k)) n++;
  return n;
};

const tareas = (n: number) => `${n} ${n === 1 ? "tarea" : "tareas"}`;
const fases = (n: number) => `${n} ${n === 1 ? "fase" : "fases"}`;
const parts = (n: number) => `${n} ${n === 1 ? "particularidad" : "particularidades"}`;

/** Une fragmentos con comas y "y" antes del último; capitaliza la primera letra + punto final. */
function joinSentence(fragments: string[]): string {
  if (fragments.length === 0) return "";
  let body: string;
  if (fragments.length === 1) body = fragments[0];
  else body = `${fragments.slice(0, -1).join(", ")} y ${fragments[fragments.length - 1]}`;
  const s = body.charAt(0).toUpperCase() + body.slice(1);
  return s.endsWith(".") ? s : `${s}.`;
}

/**
 * Frase sugerida para el modal de publicación. `prev` = último snapshot publicado (null si es la
 * primera vez, aunque ese caso no abre el modal); `next` = lo que se va a publicar. String vacío si
 * no hay cambios visibles para el cliente (el placeholder del textarea queda).
 */
export function suggestPublishReason(
  prev: ExternalTimelineData | null,
  next: ExternalTimelineData,
): string {
  if (!prev) return "";
  const fragments: string[] = [];

  // Tareas
  const prevTasks = taskKeys(prev);
  const nextTasks = taskKeys(next);
  const tasksAdded = countMissing(nextTasks, prevTasks);
  const tasksRemoved = countMissing(prevTasks, nextTasks);
  if (tasksAdded > 0) fragments.push(`se ${tasksAdded === 1 ? "agregó" : "agregaron"} ${tareas(tasksAdded)}`);
  if (tasksRemoved > 0) fragments.push(`se ${tasksRemoved === 1 ? "quitó" : "quitaron"} ${tareas(tasksRemoved)}`);

  // Fases (por id)
  const prevPhaseIds = new Set((prev.phases ?? []).map((p) => p.id));
  const nextPhaseIds = new Set((next.phases ?? []).map((p) => p.id));
  const phasesAdded = countMissing(nextPhaseIds, prevPhaseIds);
  const phasesRemoved = countMissing(prevPhaseIds, nextPhaseIds);
  if (phasesAdded > 0) fragments.push(`se ${phasesAdded === 1 ? "agregó" : "agregaron"} ${fases(phasesAdded)}`);
  if (phasesRemoved > 0) fragments.push(`se ${phasesRemoved === 1 ? "quitó" : "quitaron"} ${fases(phasesRemoved)}`);

  // Particularidades visibles
  const prevParts = partKeys(prev);
  const nextParts = partKeys(next);
  const partsShown = countMissing(nextParts, prevParts);
  const partsHidden = countMissing(prevParts, nextParts);
  if (partsShown > 0) fragments.push(`se ${partsShown === 1 ? "hizo visible" : "hicieron visibles"} ${parts(partsShown)}`);
  if (partsHidden > 0) fragments.push(`se ${partsHidden === 1 ? "ocultó" : "ocultaron"} ${parts(partsHidden)}`);

  // Fecha de arranque — comparada por DÍA DE CALENDARIO, no por instante (Tanda J).
  // Antes se comparaban los ISO completos: dos strings distintos del MISMO día (por ejemplo
  // "2026-06-01" vs "2026-06-01T00:00:00.000Z") producían un fragmento falso. Es el mismo
  // criterio que ya usan proposal-deltas (`day()`) y reanchor.
  if (dia(prev.anchorStartDate) !== dia(next.anchorStartDate)) {
    fragments.push("se movió la fecha de arranque");
  }

  /* ── LA FECHA DE CIERRE (Tanda J) ─────────────────────────────────────────
     El agujero que esto cierra: alargar una fase tres semanas NO generaba ningún fragmento
     —no cambian los ids de fase, ni las claves de tarea, ni el arranque— así que el cliente
     recibía la publicación con el plan corrido y sin una palabra de por qué. La duración vivía
     fuera de todos los diffs de conjunto.
     Se dice el CIERRE y no "se alargó una fase N semanas" porque con fases en paralelo lo
     segundo es ortogonal al fin: dos señales para el mismo hecho es cómo se degrada un diff. */
  const fin = endShiftFragment(
    projectedEnd(prev.anchorStartDate, ordenadas(prev)),
    projectedEnd(next.anchorStartDate, ordenadas(next)),
  );
  if (fin) fragments.push(fin);

  fragments.push(...cambiosDeDetalle(prev, next, { finMovido: !!fin }));

  return joinSentence(fragments);
}

/* ── LO QUE LOS DIFFS DE CONJUNTO NO VEN (7 dic 2026) ─────────────────────────────────────────
   Marcar tareas como hechas, cambiar el responsable, renombrar una fase o cerrar una particularidad no agregan ni
   quitan nada: el cliente ve otra cosa y la frase quedaba vacía. Ahora la pantalla dice arriba del cronograma «hay
   cambios sin publicar» comparando el contenido (lib/timeline/cambios-sin-publicar.ts), y esta frase es la que explica
   cuáles. Lo de una misma tarea se reconoce por (fase|título|semana), como arriba. */

type TareaExt = NonNullable<ExternalTimelineData["phases"][number]["tasks"]>[number];

function tareasPorClave(data: ExternalTimelineData): Map<string, TareaExt> {
  const m = new Map<string, TareaExt>();
  for (const ph of data.phases ?? []) for (const t of ph.tasks ?? []) m.set(`${ph.id}|${t.title}|${t.weekIndex}`, t);
  return m;
}

const estado = (t: TareaExt) => t.status ?? null;
const sesion = (t: TareaExt) => t.type === "SESSION";
const semanas = (t: TareaExt) => (typeof t.semanas === "number" && t.semanas > 1 ? t.semanas : 1);

function cambiosDeDetalle(prev: ExternalTimelineData, next: ExternalTimelineData, o: { finMovido: boolean }): string[] {
  const out: string[] = [];

  // Tareas que siguen y cambiaron.
  const antes = tareasPorClave(prev);
  const ahora = tareasPorClave(next);
  let deEstado = 0;
  let deResponsable = 0;
  let deOtro = 0;
  for (const [k, t] of ahora) {
    const a = antes.get(k);
    if (!a) continue;
    if (estado(a) !== estado(t)) deEstado++;
    if ((a.party ?? null) !== (t.party ?? null)) deResponsable++;
    if (sesion(a) !== sesion(t) || semanas(a) !== semanas(t)) deOtro++;
  }
  if (deEstado > 0) out.push(`${tareas(deEstado)} ${deEstado === 1 ? "cambió" : "cambiaron"} de estado`);
  if (deResponsable > 0) out.push(`cambió el responsable de ${tareas(deResponsable)}`);
  if (deOtro > 0) out.push(`cambió la duración o el tipo de ${tareas(deOtro)}`);

  // Fases que siguen y cambiaron.
  const fasesAntes = new Map((prev.phases ?? []).map((p) => [p.id, p]));
  let renombradas = 0;
  let deFechas = 0;
  let deNotas = 0;
  let deDetalle = 0;
  for (const p of next.phases ?? []) {
    const a = fasesAntes.get(p.id);
    if (!a) continue;
    if (a.name !== p.name) renombradas++;
    if (a.durationWeeks !== p.durationWeeks || (a.startWeek ?? null) !== (p.startWeek ?? null) || a.order !== p.order) deFechas++;
    if ((a.notes ?? null) !== (p.notes ?? null)) deNotas++;
    if ((a.sessionCount ?? null) !== (p.sessionCount ?? null) || (a.activityType ?? null) !== (p.activityType ?? null)) deDetalle++;
  }
  if (renombradas > 0) out.push(`se ${renombradas === 1 ? "renombró" : "renombraron"} ${fases(renombradas)}`);
  // Si el cierre se movió ya está dicho; si no, que se movió una fase igual se nota en el Gantt.
  if (deFechas > 0 && !o.finMovido) out.push(`cambiaron las semanas de ${fases(deFechas)}`);
  if (deNotas > 0) out.push(`cambiaron las notas de ${fases(deNotas)}`);
  if (deDetalle > 0) out.push(`cambió el tipo o las sesiones de ${fases(deDetalle)}`);

  // Particularidades que siguen visibles y cambiaron (cerrada, otro detalle, otro impacto).
  const pAntes = new Map((prev.particularidades ?? []).map((p) => [`${p.title}|${p.occurredAt}`, p]));
  let partsCambiadas = 0;
  for (const p of next.particularidades ?? []) {
    const a = pAntes.get(`${p.title}|${p.occurredAt}`);
    if (!a) continue;
    if (
      (a.estado ?? "ABIERTA") !== (p.estado ?? "ABIERTA") ||
      (a.detail ?? null) !== (p.detail ?? null) ||
      (a.weeksImpact ?? null) !== (p.weeksImpact ?? null) ||
      a.party !== p.party ||
      a.kind !== p.kind ||
      (a.phaseId ?? null) !== (p.phaseId ?? null)
    )
      partsCambiadas++;
  }
  if (partsCambiadas > 0) out.push(`se ${partsCambiadas === 1 ? "actualizó" : "actualizaron"} ${parts(partsCambiadas)}`);

  // La página (título, logo, bienvenida, qué se muestra).
  const pagina = (d: ExternalTimelineData) => JSON.stringify(ordenarClaves(d.pagina ? compactarPagina(d.pagina) : null));
  if (pagina(prev) !== pagina(next)) {
    out.push("cambió el encabezado de la página del cliente");
  }
  return out;
}

function ordenarClaves(v: unknown): unknown {
  if (!v || typeof v !== "object" || Array.isArray(v)) return v;
  return Object.fromEntries(Object.entries(v as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
}
