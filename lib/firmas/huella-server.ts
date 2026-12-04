/**
 * lib/firmas/huella-server.ts — la huella del contenido de un documento, leída de la base (lib/firmas/huella.ts). SERVIDOR.
 */
import "server-only";
import { prisma } from "@/lib/db/prisma";
import { hiddenKeysFrom } from "@/lib/business-cases/section-briefs";
import { huellaDelContenido } from "./huella";

export async function huellaDelDocumento(canvasId: string): Promise<string> {
  const [canvas, secciones] = await Promise.all([
    prisma.projectCanvas.findUniqueOrThrow({ where: { id: canvasId }, select: { sections: true } }),
    prisma.canvasSection.findMany({
      where: { canvasId },
      orderBy: [{ order: "asc" }, { key: "asc" }],
      select: { key: true, titleOverride: true, eyebrowOverride: true, blocks: { orderBy: { order: "asc" }, select: { blockType: true, content: true, data: true } } },
    }),
  ]);
  const ocultas = hiddenKeysFrom(canvas.sections);
  return huellaDelContenido(
    secciones.map((s) => ({
      key: s.key,
      titleOverride: s.titleOverride,
      eyebrowOverride: s.eyebrowOverride,
      hidden: ocultas.has(s.key),
      data: s.blocks.map((b) => [b.blockType, b.content ?? null, b.data ?? null]),
    })),
  );
}
