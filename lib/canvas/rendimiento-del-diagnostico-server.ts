import "server-only";

/**
 * lib/canvas/rendimiento-del-diagnostico-server.ts — la escala medida de la empresa del proyecto, para el diagnóstico
 * (2026-12-03). SERVIDOR. Pasa por la puerta `escalaDeLaEmpresaParaElDiagnostico` (lib/exploraciones/lectores.test.ts
 * la censa): solo lo confirmado de la empresa DUEÑA del proyecto, nunca de otra (invariante #1).
 */
import { prisma } from "@/lib/db/prisma";
import { escalaDeLaEmpresaParaElDiagnostico } from "@/lib/exploraciones/escala-de-la-empresa";
import type { EscalaMedida } from "./rendimiento-del-diagnostico";

export async function escalaMedidaDelProyecto(projectId: string): Promise<EscalaMedida | null> {
  const p = await prisma.project.findUnique({ where: { id: projectId }, select: { clientId: true } });
  if (!p?.clientId) return null;
  return escalaDeLaEmpresaParaElDiagnostico(p.clientId);
}
