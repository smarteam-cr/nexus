import "server-only";

/**
 * lib/diseno-integracion/franja-server.ts — lo que el servidor junta para la franja de pasos de la portada (solo el editor;
 * el armado es `./pasos-de-la-portada.ts`, puro). SERVIDOR. Lo devuelve la ruta de las firmas junto con ellas: las dos
 * cosas cambian cuando cambia el documento y la pantalla ya las vuelve a leer en ese momento.
 *
 * Solo lee datos del PROYECTO de la copia (la ruta ya comprobó el acceso): su venta por el trato, su handoff, las versiones
 * de ESTA copia y su cronograma. Ninguna reunión: no toca el chokepoint de sesiones.
 */
import { prisma } from "@/lib/db/prisma";
import { construccionDe, type DatosDeLaFranja } from "./pasos-de-la-portada";

export async function datosDeLaFranja(projectId: string, canvasId: string): Promise<DatosDeLaFranja> {
  const project = await prisma.project.findUnique({ where: { id: projectId }, select: { hubspotDealId: true, handoffGeneratedAt: true } });
  const [venta, ultima, fases] = await Promise.all([
    project?.hubspotDealId
      ? prisma.ventaGanada.findUnique({
          where: { hubspotDealId: project.hubspotDealId },
          select: { fechaCierre: true, vendedor: { select: { name: true } } },
        })
      : null,
    prisma.versionDeDocumento.findFirst({ where: { canvasId }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], select: { createdAt: true } }),
    prisma.timelinePhase.findMany({ where: { timeline: { projectId } }, select: { name: true, status: true, order: true }, orderBy: { order: "asc" } }),
  ]);
  const vendedor = venta?.vendedor?.name?.trim() || null;
  const handoffEn = project?.handoffGeneratedAt?.toISOString() ?? null;
  return {
    venta: vendedor || handoffEn || venta ? { vendedor, handoffEn, // `@db.Date`: solo el día, sin pasar por la zona horaria (si no, el 1 sep se lee 31 ago en Costa Rica).
      cerradaEn: venta?.fechaCierre?.toISOString().slice(0, 10) ?? null } : null,
    version: ultima ? { en: ultima.createdAt.toISOString() } : null,
    construccion: construccionDe(fases),
  };
}
