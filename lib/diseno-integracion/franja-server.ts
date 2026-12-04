import "server-only";

/**
 * lib/diseno-integracion/franja-server.ts — lo que el servidor junta para la franja de pasos de la portada (solo el editor;
 * el armado es `./pasos-de-la-portada.ts`, puro). SERVIDOR. Lo devuelve la ruta de las firmas junto con ellas: las dos
 * cosas cambian cuando cambia el documento y la pantalla ya las vuelve a leer en ese momento.
 *
 * Lee datos de la FICHA del proyecto de la copia (la ruta ya comprobó el acceso): los tratos de sus proyectos y de la
 * empresa, las versiones de ESTA copia y el cronograma del proyecto. La reunión de handoff sale por el chokepoint, con la
 * misma regla de la generación (`reunionDeHandoffDelDiseno`).
 */
import { prisma } from "@/lib/db/prisma";
import { reunionDeHandoffDelDiseno } from "./fuente-principal-server";
import { construccionDe, elegirLaVenta, type DatosDeLaFranja, type TratoDeLaFranja } from "./pasos-de-la-portada";

export async function datosDeLaFranja(projectId: string, canvasId: string): Promise<DatosDeLaFranja> {
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: { hubspotDealId: true, handoffGeneratedAt: true, clientId: true },
  });
  const clientId = project?.clientId ?? null;
  const [reunion, otros, ultima, fases] = await Promise.all([
    clientId ? reunionDeHandoffDelDiseno({ clientId, projectId }) : null,
    clientId
      ? prisma.project.findMany({ where: { clientId, id: { not: projectId }, hubspotDealId: { not: null } }, select: { hubspotDealId: true } })
      : [],
    prisma.versionDeDocumento.findFirst({ where: { canvasId }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], select: { createdAt: true } }),
    prisma.timelinePhase.findMany({ where: { timeline: { projectId } }, select: { name: true, status: true, order: true }, orderBy: { order: "asc" } }),
  ]);
  const deals = [project?.hubspotDealId, ...otros.map((p) => p.hubspotDealId)].filter((d): d is string => !!d);
  const [ventas, roster] = await Promise.all([
    deals.length || clientId
      ? prisma.ventaGanada.findMany({
          where: { OR: [...(deals.length ? [{ hubspotDealId: { in: deals } }] : []), ...(clientId ? [{ clientId }] : [])] },
          orderBy: [{ fechaCierre: "desc" }, { id: "desc" }],
          take: 50,
          select: { hubspotDealId: true, fechaCierre: true, vendedor: { select: { name: true } } },
        })
      : [],
    // Solo si hace falta: el equipo de Ventas, para la reunión (pocas filas).
    reunion?.participants.length
      ? prisma.teamMember.findMany({
          where: { OR: [{ area: { in: ["Ventas", "Sales"] } }, { roleEnum: "VENTAS" }] },
          select: { email: true, name: true, area: true, roleEnum: true },
        })
      : [],
  ]);
  const tratos: TratoDeLaFranja[] = ventas.map((v) => ({
    hubspotDealId: v.hubspotDealId,
    vendedor: v.vendedor?.name ?? null,
    // `@db.Date`: solo el día, sin pasar por la zona horaria (si no, el 1 sep se lee 31 ago en Costa Rica).
    cerradaEn: v.fechaCierre.toISOString().slice(0, 10),
  }));
  return {
    venta: elegirLaVenta({
      dealDelProyecto: project?.hubspotDealId ?? null,
      dealsDeOtrosProyectos: otros.map((p) => p.hubspotDealId).filter((d): d is string => !!d),
      tratos,
      reunion,
      roster,
      handoffGeneradoEn: project?.handoffGeneratedAt?.toISOString() ?? null,
    }),
    version: ultima ? { en: ultima.createdAt.toISOString() } : null,
    construccion: construccionDe(fases),
  };
}
