/**
 * GET /api/projects/[projectId]/propuesta-comercial — la propuesta que se le vendió al cliente, para la tarjeta del
 * resumen del proyecto (2 dic 2026). Primero la de Nexus, después la «Propuesta aceptada (enlace)» de HubSpot
 * (lib/clients/propuesta-comercial.ts). Alcanza con el acceso al cliente del proyecto.
 */
import { NextResponse } from "next/server";
import { guardAccessToProject } from "@/lib/auth/api-guards";
import { can } from "@/lib/auth/permissions/engine";
import { cargarPropuestaComercial } from "@/lib/clients/propuesta-comercial-server";

type Params = Promise<{ projectId: string }>;

export async function GET(_req: Request, { params }: { params: Params }) {
  const { projectId } = await params;
  const guard = await guardAccessToProject(projectId);
  if (guard instanceof NextResponse) return guard;
  const tm = guard.user.teamMember;
  const puedeVerVentas = tm ? await can(tm, "ventas", "read") : false;
  const propuesta = await cargarPropuestaComercial(projectId, { puedeVerVentas });
  return NextResponse.json({ propuesta });
}
