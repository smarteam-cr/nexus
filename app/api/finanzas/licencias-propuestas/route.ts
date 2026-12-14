/**
 * /api/finanzas/licencias-propuestas — «No es licencia» sobre un contrato que propone Nexus (tarjeta de licencias del
 * Punto de equilibrio; plan «Finanzas para 2027», tanda 1.3, 2026-12-14).
 *   POST { servicioId } → una fila en RevisionDeFinanzas: Nexus no vuelve a proponer el contrato de ese servicio.
 * Confirmar la propuesta no pasa por acá: es guardar el contrato en POST /api/cobranza/licencias.
 * Acceso: `guardCostosAccess` (solo dirección), el mismo que los contratos de licencias.
 */
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { guardCostosAccess } from "@/lib/auth/api-guards";
import { descartarLicenciaPropuesta } from "@/lib/finanzas/licencias-propuestas-server";
import { leerCuerpo, responderError } from "@/lib/finanzas/rutas";

export const dynamic = "force-dynamic";

const descarteSchema = z.object({ servicioId: z.string().trim().min(1, "Falta el servicio").max(100) });

export async function POST(req: NextRequest) {
  const guard = await guardCostosAccess();
  if (guard instanceof NextResponse) return guard;
  const data = await leerCuerpo(req, descarteSchema);
  if (data instanceof NextResponse) return data;
  try {
    await descartarLicenciaPropuesta(data.servicioId, guard.user.email);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return responderError(e, "licencias-propuestas");
  }
}
