/**
 * /api/projects/[projectId]/kickoff-content
 *
 * STAGING (D.3) del CONTENIDO del kickoff (los bloques de las secciones). Los
 * bloques se auto-guardan en vivo (borrador), pero el cliente ve el SNAPSHOT
 * congelado en el último "Subir" — no las ediciones en curso.
 *
 *   GET  → estado para la barra "cambios sin subir"
 *          { publishedSnapshotAt, contentUpdatedAt, dirty, cronogramaSinSubir, cronogramaSinPublicar }
 *   POST → "Subir": congela el snapshot client-safe (secciones + bloques CONFIRMED
 *          + procesos confirmados) — TODO lo que ve el cliente — hasta el próximo Subir.
 *
 * El filtro de visibilidad (hiddenKickoffKeys) NO se aplica acá: queda dinámico,
 * se persiste por separado (kickoff-visibility) y lo aplica la LECTURA externa
 * (kickoff-view) sobre el snapshot. Guarded con guardAccessToProject. Espejo
 * conceptual de publish-timeline para el cronograma.
 *
 * `dirty` y `cronogramaSinSubir` se deciden por el CONTENIDO desde el 7 dic 2026: la foto publicada contra lo que
 * congelaría «Subir» ahora (lib/canvas/kickoff-foto.ts y lib/timeline/cambios-sin-publicar.ts). Antes eran fechas
 * (`contentUpdatedAt`, `lastEditedByHuman`) que solo estampan algunos caminos: un proceso validado en Procesos o el
 * estado de una tarea cambiaban lo que ve el cliente y la barra no aparecía. Las fechas quedan para un kickoff que
 * todavía no tiene foto.
 */
import { NextRequest, NextResponse } from "next/server";
import { guardAccessToProject } from "@/lib/auth/api-guards";
import { prisma } from "@/lib/db/prisma";
import { armarFotoDelKickoff, freezeKickoffSnapshot } from "@/lib/canvas/kickoff-snapshot";
import { kickoffSinSubir } from "@/lib/canvas/kickoff-foto";
import { canvasOf } from "@/lib/pieces/canvas-query";
import { publicacionDelCronograma } from "@/lib/timeline/publicacion-server";

type Params = Promise<{ projectId: string }>;

/** Una lectura que, si falla, no apaga la barra: devuelve null y se usa la regla de fechas. */
async function oNull<T>(p: Promise<T>, que: string): Promise<T | null> {
  try {
    return await p;
  } catch (e) {
    console.error(`[kickoff-content] no se pudo leer ${que}:`, e instanceof Error ? e.message : e);
    return null;
  }
}

export async function GET(_req: NextRequest, { params }: { params: Params }) {
  const { projectId } = await params;
  const guard = await guardAccessToProject(projectId);
  if (guard instanceof NextResponse) return guard;

  const [canvas, proyecto, tl] = await Promise.all([
    prisma.projectCanvas.findFirst({
      where: { projectId, ...canvasOf("kickoff") },
      select: { publishedSnapshotAt: true, contentUpdatedAt: true, publishedSnapshot: true },
    }),
    prisma.project.findUnique({ where: { id: projectId }, select: { timelinePublishedAt: true, hiddenKickoffKeys: true } }),
    prisma.projectTimeline.findUnique({ where: { projectId }, select: { _count: { select: { phases: true } } } }),
  ]);
  const conFases = (tl?._count.phases ?? 0) > 0;
  const publicadoAt = proyecto?.timelinePublishedAt ?? null;

  /* Lo caro, solo si hace falta: la foto de hoy del kickoff solo si hay una publicada contra la cual compararla, y la
     publicación del cronograma solo si está publicado y tiene fases. */
  const [hoy, publicacion] = await Promise.all([
    canvas?.publishedSnapshot != null ? oNull(armarFotoDelKickoff(projectId), "la foto de hoy del kickoff") : Promise.resolve(null),
    conFases && publicadoAt ? oNull(publicacionDelCronograma(projectId), "la publicación del cronograma") : Promise.resolve(null),
  ]);

  /* ── EL CRONOGRAMA QUE VE EL CLIENTE DENTRO DEL KICKOFF (2026-10-02) ────────────────────────
     La fecha de arranque y el cronograma del enlace del kickoff salen de la FOTO PUBLICADA DEL
     CRONOGRAMA, no del kickoff. «Subir» el kickoff no la renovaba, así que en «CAV - SHP» Nexus
     decía 21-sep y el cliente leía 1-sep, y corregirla no cambiaba el enlace. Acá se avisa:
     `cronogramaSinSubir` = publicado y lo que ve el cliente quedó atrás (cualquier cambio: fecha, fases, tareas…);
     «Subir» el kickoff lo publica junto. `cronogramaSinPublicar` = existe y nunca se subió (el cliente lee «Por definir»). */
  const cronogramaSinSubir = conFases && publicacion?.estado === "desactualizado";
  const cronogramaSinPublicar = conFases && !publicadoAt;

  // El kickoff: lo que el cliente ve de la foto contra lo que «Subir» congelaría ahora, con las mismas ocultas.
  const ocultas = proyecto?.hiddenKickoffKeys ?? [];
  const dirty = canvas
    ? kickoffSinSubir({
        foto: canvas.publishedSnapshot,
        hoy: hoy?.foto ?? null,
        publicadoEn: canvas.publishedSnapshotAt,
        editadoEn: canvas.contentUpdatedAt,
        ocultas,
        cronogramaALaVista: !!publicadoAt && !ocultas.includes("cronograma"),
      })
    : false;

  return NextResponse.json({
    publishedSnapshotAt: canvas?.publishedSnapshotAt?.toISOString() ?? null,
    contentUpdatedAt: canvas?.contentUpdatedAt?.toISOString() ?? null,
    dirty,
    cronogramaSinSubir,
    cronogramaSinPublicar,
  });
}

export async function POST(_req: NextRequest, { params }: { params: Params }) {
  const { projectId } = await params;
  const guard = await guardAccessToProject(projectId);
  if (guard instanceof NextResponse) return guard;

  const snapshotAt = await freezeKickoffSnapshot(projectId, guard.user.email ?? null);
  if (!snapshotAt) {
    return NextResponse.json({ error: "El proyecto no tiene canvas de Kickoff." }, { status: 404 });
  }
  return NextResponse.json({ publishedSnapshotAt: snapshotAt.toISOString(), dirty: false });
}
