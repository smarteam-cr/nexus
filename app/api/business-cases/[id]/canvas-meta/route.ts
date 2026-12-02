/**
 * GET /api/business-cases/[id]/canvas-meta
 *
 * Metadatos de versiones del canvas del business case (para el selector de
 * "Propuesta N" del workspace): el canvas activo + la lista de versiones. El contenido
 * se lee aparte por /canvas-sections?canvasId=. Gateado con guardSalesAccess.
 */
import { NextRequest, NextResponse } from "next/server";
import { guardSalesAccess } from "@/lib/auth/api-guards";
import { prisma } from "@/lib/db/prisma";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const guard = await guardSalesAccess();
  if (guard instanceof NextResponse) return guard;

  const canvases = await prisma.projectCanvas.findMany({
    where: { businessCaseId: id },
    orderBy: { version: "desc" },
    select: { id: true, version: true, isActive: true, name: true, contentUpdatedAt: true },
  });

  const activeCanvasId = canvases.find((c) => c.isActive)?.id ?? canvases[0]?.id ?? null;

  /* Lo subido (2026-12-02): la versión la anota la subida en su foto desde ese día; para una subida de antes, la última
     versión del historial marcada como publicada (lib/versiones). Sin ninguna de las dos, no se sabe y solo cuenta la fecha. */
  const bc = await prisma.businessCase.findUnique({ where: { id }, select: { publishedAt: true, publishedSnapshot: true } });
  let subida: { en: string; canvasId: string | null } | null = null;
  if (bc?.publishedAt) {
    const foto = bc.publishedSnapshot as { canvasId?: unknown } | null;
    let canvasId = typeof foto?.canvasId === "string" ? foto.canvasId : null;
    if (!canvasId && canvases.length > 1) {
      const ultima = await prisma.versionDeDocumento
        .findFirst({
          where: { publicada: true, canvasId: { in: canvases.map((c) => c.id) } },
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          select: { canvasId: true },
        })
        .catch(() => null);
      canvasId = ultima?.canvasId ?? null;
    }
    if (!canvasId && canvases.length === 1) canvasId = canvases[0].id;
    subida = { en: bc.publishedAt.toISOString(), canvasId };
  }

  return NextResponse.json({
    activeCanvasId,
    subida,
    versions: canvases.map((c) => ({
      canvasId: c.id,
      version: c.version,
      isActive: c.isActive,
      name: c.name,
      contentUpdatedAt: c.contentUpdatedAt?.toISOString() ?? null,
    })),
  });
}
