/**
 * lib/artefactos/comentarios-server.ts — escribir los COMENTARIOS POR SECCIÓN de una copia (lib/recorridos/comentarios.ts:
 * la entry `__comentarios` del Json `ProjectCanvas.sections`). SERVIDOR.
 *
 * Con la fila bloqueada mientras se lee y se escribe: en una mesa comentan varios a la vez, y la regeneración marca los
 * aplicados al terminar; sin el bloqueo, el último en escribir borraba lo del otro. Solo toca esa entry y NO toca
 * `contentUpdatedAt`: un comentario no es contenido del documento.
 */
import "server-only";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { comentariosDe, type ComentarioDeSeccion } from "@/lib/recorridos/comentarios";

/** Cambia la entry de comentarios con `cambiar` (que recibe el Json vigente y devuelve el nuevo). Devuelve los comentarios que quedaron. */
export async function cambiarComentarios(canvasId: string, cambiar: (sections: unknown) => unknown): Promise<ComentarioDeSeccion[]> {
  return prisma.$transaction(
    async (tx) => {
      await tx.$queryRaw`SELECT id FROM "ProjectCanvas" WHERE id = ${canvasId} FOR UPDATE`;
      const fila = await tx.projectCanvas.findUniqueOrThrow({ where: { id: canvasId }, select: { sections: true } });
      const nuevo = cambiar(fila.sections);
      await tx.projectCanvas.update({ where: { id: canvasId }, data: { sections: nuevo as Prisma.InputJsonValue } });
      return comentariosDe(nuevo);
    },
    { maxWait: 5000, timeout: 10000 },
  );
}
