/**
 * /api/finanzas/amarre-de-ventas/licencia — corregir qué es la licencia de una venta en «Ventas sin servicio que las
 * cobre» (2026-12-14).
 *   POST { ventaId, decision: SERVICIO | LICENCIA_DIRECTA | LICENCIA_REVENTA, nota? } → `decidirLicenciaDeLaVenta`. Vale
 *     la más nueva de la venta, para la venta entera. 503 sin el SQL 2026-12-14-licencia-de-cada-venta.sql.
 * Acceso: `guardCobranzaEditor` (cobranza.write), quien ve la lista en Pendientes. «La paga el cliente a HubSpot» en la
 * venta de un cliente que revende licencias, o de una sin cliente, solo dirección (`isCostosRole`, como las preguntas de
 * la tanda 2.2): 403.
 * ⛔ No escribe en Odoo, Mercury ni HubSpot.
 */
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { guardCobranzaEditor } from "@/lib/auth/api-guards";
import { isCostosRole } from "@/lib/auth/cobranza-roles";
import { idDeBase } from "@/lib/cobranza/schema";
import { decidirLicenciaDeLaVenta } from "@/lib/ventas/amarre-de-ventas-escritura-server";
import { leerCuerpo, responderError } from "@/lib/finanzas/rutas";

export const dynamic = "force-dynamic";

const licenciaSchema = z.strictObject({
  ventaId: idDeBase,
  decision: z.enum(["SERVICIO", "LICENCIA_DIRECTA", "LICENCIA_REVENTA"]),
  nota: z.string().trim().max(300).nullable().optional(),
});

export async function POST(req: NextRequest) {
  const guard = await guardCobranzaEditor();
  if (guard instanceof NextResponse) return guard;
  const data = await leerCuerpo(req, licenciaSchema);
  if (data instanceof NextResponse) return data;
  try {
    return NextResponse.json({ ok: true, ...(await decidirLicenciaDeLaVenta(data, guard.user.email, isCostosRole(guard.role))) });
  } catch (e) {
    return responderError(e, "amarre-de-ventas/licencia");
  }
}
