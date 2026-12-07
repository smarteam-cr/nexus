/**
 * lib/timeline/publicacion-server.ts — ¿el cliente ve la versión al día del cronograma de un proyecto? SERVIDOR.
 *
 * Lee el árbol (fases, tareas, particularidades, la página y la foto publicada) y decide con la regla pura
 * (`publicacionDelArbol`, lib/timeline/cambios-sin-publicar.ts). La usan la barra del cronograma después de cada
 * guardado (GET /api/projects/[projectId]/timeline/publicacion) y la barra del kickoff, que publica el cronograma junto
 * con el kickoff cuando el que ve el cliente quedó atrás. El GET del cronograma calcula lo mismo desde el árbol que ya
 * leyó, sin esta lectura.
 */
import { prisma } from "@/lib/db/prisma";
import {
  SELECT_FASE_PARA_EL_CLIENTE,
  SELECT_PARTICULARIDAD_PARA_EL_CLIENTE,
  SELECT_TAREA_PARA_EL_CLIENTE,
} from "@/lib/external/cronograma-para-el-cliente";
import { publicacionDelArbol, type PublicacionDelCronograma } from "./cambios-sin-publicar";

/** null = el proyecto no tiene cronograma. */
export async function publicacionDelCronograma(projectId: string): Promise<PublicacionDelCronograma | null> {
  const tl = await prisma.projectTimeline.findUnique({
    where: { projectId },
    select: {
      anchorStartDate: true,
      detailConfirmedAt: true,
      paginaDelCliente: true,
      publishedSnapshot: true,
      project: { select: { timelinePublishedAt: true } },
      phases: { select: { ...SELECT_FASE_PARA_EL_CLIENTE, tasks: { select: SELECT_TAREA_PARA_EL_CLIENTE } } },
      particularidades: { select: SELECT_PARTICULARIDAD_PARA_EL_CLIENTE },
    },
  });
  if (!tl?.project) return null;
  return publicacionDelArbol(tl, tl.project.timelinePublishedAt);
}
