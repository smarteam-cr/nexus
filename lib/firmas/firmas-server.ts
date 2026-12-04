/**
 * lib/firmas/firmas-server.ts — escribir una firma en la entry `__firmas` de una copia (lib/firmas/firmas.ts). SERVIDOR.
 * Con la fila bloqueada, como los comentarios: dos que firman a la vez no se pisan. No toca `contentUpdatedAt`.
 */
import "server-only";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { conFirma, firmasDe, type Firma } from "./firmas";

export async function guardarFirma(canvasId: string, firma: Firma): Promise<Firma[]> {
  return prisma.$transaction(
    async (tx) => {
      await tx.$queryRaw`SELECT id FROM "ProjectCanvas" WHERE id = ${canvasId} FOR UPDATE`;
      const fila = await tx.projectCanvas.findUniqueOrThrow({ where: { id: canvasId }, select: { sections: true } });
      const nuevo = conFirma(fila.sections, firma);
      await tx.projectCanvas.update({ where: { id: canvasId }, data: { sections: nuevo as Prisma.InputJsonValue } });
      return firmasDe(nuevo);
    },
    { maxWait: 5000, timeout: 10000 },
  );
}
