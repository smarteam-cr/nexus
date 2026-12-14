/**
 * /api/finanzas/pagos-a-hubspot — a qué cliente corresponde un pago a HubSpot (tarjeta de licencias del Punto de
 * equilibrio; plan «Finanzas para 2027», tanda 1.4, 2026-12-14).
 *   POST { fuente: "MERCURY" | "BANCO_ODOO", movimientoId, cuentaId | null } → una fila en PagoAHubspotAsignado (vale la
 *     más nueva). cuentaId null = «Sin asignar»: el pago no se le suma a ningún cliente.
 * Acceso: `guardCostosAccess` (solo dirección), el mismo que los contratos de licencias.
 * ⛔ No escribe en Mercury, Odoo ni HubSpot.
 */
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { guardCostosAccess } from "@/lib/auth/api-guards";
import { asignarPagoAHubspot } from "@/lib/finanzas/pagos-a-hubspot-server";
import { leerCuerpo, responderError } from "@/lib/finanzas/rutas";

export const dynamic = "force-dynamic";

const asignacionSchema = z.object({
  fuente: z.enum(["MERCURY", "BANCO_ODOO"]),
  movimientoId: z.string().trim().min(1, "Falta el pago").max(100),
  cuentaId: z.string().trim().min(1).max(100).nullable(),
});

export async function POST(req: NextRequest) {
  const guard = await guardCostosAccess();
  if (guard instanceof NextResponse) return guard;
  const data = await leerCuerpo(req, asignacionSchema);
  if (data instanceof NextResponse) return data;
  try {
    await asignarPagoAHubspot(data, guard.user.email);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return responderError(e, "pagos-a-hubspot");
  }
}
