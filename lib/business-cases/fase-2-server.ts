/**
 * lib/business-cases/fase-2-server.ts — los casos del catálogo con su precio mínimo, para el selector de «Fase 2:
 * siguiente etapa recomendada» (lib/business-cases/fase-2.ts). SERVIDOR: las actividades y sus horas no viajan al
 * navegador; viaja solo el precio en dólares de cada caso.
 */
import "server-only";
import { prisma } from "@/lib/db/prisma";
import { horasDelCaso, precioMinimo, tarifaDe } from "@/lib/casos-de-uso/armado";
import { actividadesPorDefectoDelCaso, bibliotecaPorId } from "@/lib/casos-de-uso/armado-server";
import { CATALOGO_DE_CASOS } from "@/lib/casos-de-uso/catalogo";
import type { CasoParaLaFase2 } from "./fase-2";

/** null = la propuesta no existe. */
export async function catalogoParaLaFase2(businessCaseId: string): Promise<{ casos: CasoParaLaFase2[]; tarifa: string } | null> {
  const bc = await prisma.businessCase.findUnique({
    where: { id: businessCaseId },
    select: { client: { select: { segmento: true } } },
  });
  if (!bc) return null;
  const tarifa = tarifaDe(bc.client?.segmento);
  const porId = bibliotecaPorId();
  const casos = CATALOGO_DE_CASOS.map((c) => {
    const { horas } = horasDelCaso(actividadesPorDefectoDelCaso(c.id), porId);
    return { casoId: c.id, titulo: c.titulo, resuelve: c.promesa, usd: horas > 0 ? precioMinimo(horas, tarifa) : 0 };
  });
  return { casos, tarifa: tarifa.nombre };
}
