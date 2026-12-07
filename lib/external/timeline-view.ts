/**
 * lib/external/timeline-view.ts
 *
 * D.1.5 — lectura EXTERNA del cronograma, en dos piezas:
 *
 *   - readClientTimeline(projectId): EL filtro de seguridad del cronograma en
 *     UN solo lugar. Fases {name/order/durationWeeks/sessionCount/notes} y
 *     tareas {title, weekIndex, status, party} SOLO si detailConfirmedAt. Lo consumen los DOS
 *     chokepoints (kickoff-view para la sección embebida y el de esta página):
 *     un único select decide qué cruza al cliente — sin drift entre superficies.
 *   - getPublishedTimelineForToken(credencial, accesoId): chokepoint de /external/cronograma/[acceso].
 *     Doble check OBLIGATORIO en CADA lectura: acceso activo (forma del token +
 *     existencia + revokedAt, vía resolveActiveAccess) + timelinePublishedAt
 *     != null. Cualquiera falla → null (la cookie nunca otorga acceso sola).
 *
 * Por tarea cruzan {title, weekIndex, status, party}: el status y el party
 * (responsable) los muestra la página compartible del cronograma (gated por
 * "Subir"). NUNCA cruzan: notes/source/needsValidation de tarea, ni el source de
 * fase. Las tareas SUSPENDED (E) y las «por validar» (needsValidation, D0) se EXCLUYEN
 * por completo — algo descartado del plan o sin revisar no es parte del cronograma del cliente. SÍ cruzan, by-design: las notas de
 * FASE (lenguaje cliente, D.1) y el activityType (D.1.5 — el Gantt del cliente
 * colorea y arma leyenda por tipo).
 *
 * PARTICULARIDADES (desviaciones curadas): cruzan SOLO las visibleExternal=true, y de
 * ellas solo {kind, party, title, detail, weeksImpact, phaseId, occurredAt}. NUNCA cruzan
 * source/needsValidation/createdByEmail. Gate por-registro (visibleExternal), fail-closed,
 * igual que el filtro de SUSPENDED — quedan congeladas en publishedSnapshot al "Subir".
 */
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { resolveActiveAccess, touchAccess } from "./access";
import type { ExternalTimelineData } from "./timeline-view-types";
import { normalizePublishedTimeline } from "./snapshot-normalize";
import {
  proyectarCronogramaParaElCliente,
  SELECT_FASE_PARA_EL_CLIENTE,
  SELECT_PARTICULARIDAD_PARA_EL_CLIENTE,
  SELECT_TAREA_PARA_EL_CLIENTE,
} from "./cronograma-para-el-cliente";
import type { DuenoDelCronograma } from "@/lib/timeline/una-tarea";

/** Lo que la página /external/cronograma pasa a su render. */
export interface ExternalTimelinePage {
  projectName: string;
  /** Nombre de la EMPRESA cliente — el titular de la página lo lleva. */
  clientName: string;
  /** Logo de la EMPRESA cliente (Client.logoUrl, bucket público) o null. */
  clientLogoUrl: string | null;
  /** Tamaño base del logo en % (Client.logoScale). El cronograma NO tiene ajuste propio:
   *  no es un canvas con bloques, así que usa la base del cliente. Ver lib/ui/logo-scale.ts. */
  clientLogoScale: number | null;
  timeline: ExternalTimelineData;
}

/**
 * Lectura del cronograma en shape cliente. NO chequea publicación ni acceso —
 * eso es de los chokepoints que la llaman. Server-side only.
 * `comoAlPublicar`: con las tareas aunque el detalle no esté confirmado, que es lo que congela «Publicar» (confirma el
 * detalle antes; app/api/projects/[projectId]/publish-timeline).
 */
export async function readClientTimeline(projectId: string, o: { comoAlPublicar?: boolean } = {}): Promise<ExternalTimelineData> {
  return leerParaElCliente({ projectId }, o);
}

/**
 * El MISMO filtro para el cronograma de un plan general (sus fases propias, 2026-11-26): un cronograma puede ser de un
 * proyecto o de un plan (DECISIONS «El plan general es un objeto de la cuenta»), y lo que cruza al cliente se decide en
 * un solo select. Lo une lib/plan-general con los loops de sus proyectos.
 */
export async function readClientTimelineDelPlan(planId: string): Promise<ExternalTimelineData> {
  return leerParaElCliente({ planId });
}

/** Lee las filas y las proyecta con `proyectarCronogramaParaElCliente` (lib/external/cronograma-para-el-cliente.ts): el
 *  filtro de lo que cruza vive ahí, en una función pura que también usa el GET del cronograma para decir si el
 *  cliente ve la versión al día. */
async function leerParaElCliente(dueno: DuenoDelCronograma, o: { comoAlPublicar?: boolean } = {}): Promise<ExternalTimelineData> {
  const tl = await prisma.projectTimeline.findUnique({
    where: dueno,
    select: {
      id: true,
      anchorStartDate: true,
      detailConfirmedAt: true,
      paginaDelCliente: true,
      phases: { orderBy: { order: "asc" }, select: SELECT_FASE_PARA_EL_CLIENTE },
    },
  });
  if (!tl) return proyectarCronogramaParaElCliente(null);

  // Acciones por semana SOLO si el CSE confirmó el detalle (D.1) o si es lo que congelaría «Publicar». Gate
  // server-side: sin eso las tareas ni se consultan — jamás llegan al JSON del browser.
  const conTareas = !!tl.detailConfirmedAt || o.comoAlPublicar === true;
  const [tareas, particularidades] = await Promise.all([
    conTareas
      ? prisma.timelineTask.findMany({ where: { phase: { timelineId: tl.id } }, select: SELECT_TAREA_PARA_EL_CLIENTE })
      : Promise.resolve(null),
    // DOS barreras a propósito (defensa en profundidad): visibleExternal=true (el CSE decidió comunicarlo) y
    // needsValidation=false (es un hecho confirmado). La proyección las vuelve a aplicar. ⚠ El `where` NO gana un
    // filtro de estado, a propósito: una desviación resuelta se sigue comunicando, marcada.
    prisma.particularidad.findMany({
      where: { timelineId: tl.id, visibleExternal: true, needsValidation: false },
      select: SELECT_PARTICULARIDAD_PARA_EL_CLIENTE,
    }),
  ]);

  return proyectarCronogramaParaElCliente(
    {
      anchorStartDate: tl.anchorStartDate,
      detailConfirmedAt: tl.detailConfirmedAt,
      paginaDelCliente: tl.paginaDelCliente,
      phases: tl.phases,
      tareas,
      particularidades,
    },
    { conDetalle: o.comoAlPublicar === true },
  );
}

/**
 * Lectura EXTERNA con STAGING (D.3): el cliente ve SOLO el SNAPSHOT publicado (la
 * foto client-safe congelada en el último "Subir"). Editar/guardar el plan NO la
 * toca → el cliente la ve recién al re-subir.
 *
 * Backfill perezoso (auto-migración): si la superficie está publicada pero todavía
 * NO tiene snapshot (cronograma publicado antes de D.3), congelamos el vivo actual
 * como snapshot y lo devolvemos — el cliente no ve vacío y, a partir de ahí, dejan
 * de filtrarse las ediciones (leer en vivo era el leak). Si ni siquiera existe el
 * timeline → vacío (fail-closed: NUNCA el vivo sin congelar). NO chequea publicación
 * ni acceso (eso es de los chokepoints que la llaman). Server-side only.
 */
export async function readPublishedClientTimeline(projectId: string): Promise<ExternalTimelineData> {
  const tl = await prisma.projectTimeline.findUnique({
    where: { projectId },
    select: { publishedSnapshot: true },
  });
  if (tl?.publishedSnapshot) {
    // El snapshot nace sin tareas SUSPENDED ni «por validar»: se congela desde readClientTimeline (que
    // las filtra) en publish-timeline y en el backfill de abajo. ⚠ Lo congelado ANTES del 2026-10-24 (D0)
    // puede traer tareas «por validar»: la foto no guarda la marca, así que acá no se pueden filtrar; se
    // corrige cuando el CSE vuelve a subir el cronograma (en producción, solo Wherex).
    // SANEO antes de devolver: era un cast crudo, y un snapshot congelado viejo sin `phases`
    // reventaba al consumidor (el read vivo sí guarda `?? []`; el congelado no lo hacía).
    return normalizePublishedTimeline(tl.publishedSnapshot) as unknown as ExternalTimelineData;
  }
  if (!tl) return { exists: false, anchorStartDate: null, phases: [] };

  // Publicado sin snapshot → congelar el vivo actual (= lo que el cliente ya veía
  // por el fallback viejo) y devolverlo. Best-effort: si el update falla, igual
  // devolvemos esta foto (se reintenta en la próxima lectura).
  const live = await readClientTimeline(projectId);
  try {
    await prisma.projectTimeline.update({
      where: { projectId },
      data: { publishedSnapshot: live as unknown as Prisma.InputJsonValue },
    });
  } catch (e) {
    console.error("[timeline-view] backfill de snapshot falló:", e instanceof Error ? e.message : e);
  }
  return live;
}

/**
 * Chokepoint de /external/cronograma. Devuelve el shape listo para render o
 * null si el acceso no aplica (token inválido/inexistente, revocado, o
 * cronograma NO publicado) — el motivo nunca se revela.
 */
export async function getPublishedTimelineForToken(
  credencial: string,
  accesoId: string,
): Promise<ExternalTimelinePage | null> {
  // Acceso activo Y que sea el que nombra la dirección: una credencial de otro proyecto → null.
  const access = await resolveActiveAccess(credencial, accesoId);
  if (!access) return null;

  // Check de superficie EXPLÍCITO (regla unificada D.1.5): despublicar el
  // cronograma corta el acceso a esta página en el render siguiente.
  if (!access.project.timelinePublishedAt) return null;

  const timeline = await readPublishedClientTimeline(access.project.id);
  await touchAccess(access.accessId);

  return {
    projectName: access.project.name,
    clientName: access.project.client.name,
    clientLogoUrl: access.project.client.logoUrl,
    clientLogoScale: access.project.client.logoScale,
    timeline,
  };
}
