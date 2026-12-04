/**
 * lib/artefactos/copia-bloqueada-server.ts — LEER Y ESCRIBIR EL JSON `sections` DE UNA COPIA CON LA FILA BLOQUEADA. SERVIDOR.
 *
 * Lo usan las entries reservadas que se escriben de a una mientras otros escriben otras: los comentarios
 * (lib/artefactos/comentarios-server.ts), las firmas (lib/firmas/firmas-server.ts) y las reuniones elegidas
 * (lib/artefactos/contexto-server.ts). Antes eran tres copias del mismo «bloquear, leer, cambiar, escribir» que ya diferían
 * (revisión del 4 dic): un arreglo quedaba en una sola.
 *
 * El bloqueo protege entre quienes lo usan. Los escritores viejos del Json (el ojo de una sección, las instrucciones, «+
 * Agregar sección») reescriben `sections` sin él: si caen en la misma fracción de segundo que un comentario o una firma,
 * pueden pisarlo. Es una ventana aceptada (DECISIONS «El Diseño de la integración»), no algo que este helper garantice.
 */
import "server-only";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";

/** `fn` recibe la transacción y las `sections` releídas con la fila bloqueada. La copia tiene que existir. */
export async function conLaCopiaBloqueada<T>(canvasId: string, fn: (tx: Prisma.TransactionClient, sections: unknown) => Promise<T>): Promise<T> {
  return prisma.$transaction(
    async (tx) => {
      await tx.$queryRaw`SELECT id FROM "ProjectCanvas" WHERE id = ${canvasId} FOR UPDATE`;
      const fila = await tx.projectCanvas.findUniqueOrThrow({ where: { id: canvasId }, select: { sections: true } });
      return fn(tx, fila.sections);
    },
    { maxWait: 5000, timeout: 10000 },
  );
}

/** Cambia el Json con `cambiar` (recibe el vigente, devuelve el nuevo) y devuelve el nuevo. No toca `contentUpdatedAt`. */
export async function cambiarSectionsDeLaCopia(canvasId: string, cambiar: (sections: unknown) => unknown): Promise<unknown> {
  return conLaCopiaBloqueada(canvasId, async (tx, sections) => {
    const nuevo = cambiar(sections);
    if (nuevo !== sections) await tx.projectCanvas.update({ where: { id: canvasId }, data: { sections: nuevo as Prisma.InputJsonValue } });
    return nuevo;
  });
}
