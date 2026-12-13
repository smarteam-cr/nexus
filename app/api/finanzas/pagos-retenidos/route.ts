/**
 * /api/finanzas/pagos-retenidos — «Pagos retenidos» en Finanzas › Pendientes (plan «Finanzas sin diferencias», paso 7,
 * 2026-12-13).
 *   POST { decision: "DESHACER" | "DEJAR_VIGENTE", pagoIds: string[] } → decide para el lote que se vio, firmado. 409 si
 *        alguno ya no está retenido (la copia corrió u otra persona decidió): no cambia nada.
 *   POST { decision: "DESHACER_LOS_VIGENTES", pagoIds } → deshace un lote que se dejó vigente por error, firmado. 409 si
 *        alguno ya no está así.
 * Acceso: `guardSupervisionFinanzas` (dirección). El plan le da la decisión a Alex, y «dejarlos vigentes» hace que un pago
 * siga contando aunque la fuente no lo dé: no es de quien registra.
 * ⛔ No escribe en Odoo ni en Mercury.
 */
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { guardSupervisionFinanzas } from "@/lib/auth/api-guards";
import { decidirPagosRetenidos, deshacerLosQueSeDejaronVigentes } from "@/lib/cobranza/pagos-retenidos-server";
import { leerCuerpo, responderError } from "@/lib/finanzas/rutas";

export const dynamic = "force-dynamic";

const decisionSchema = z.object({
  decision: z.enum(["DESHACER", "DEJAR_VIGENTE", "DESHACER_LOS_VIGENTES"]),
  pagoIds: z.array(z.string().trim().min(1).max(100)).min(1, "No llegó ningún pago").max(20_000),
});

export async function POST(req: NextRequest) {
  const guard = await guardSupervisionFinanzas();
  if (guard instanceof NextResponse) return guard;
  const data = await leerCuerpo(req, decisionSchema);
  if (data instanceof NextResponse) return data;
  try {
    const r =
      data.decision === "DESHACER_LOS_VIGENTES"
        ? await deshacerLosQueSeDejaronVigentes(data.pagoIds, guard.user.email)
        : await decidirPagosRetenidos(data.pagoIds, data.decision, guard.user.email);
    return NextResponse.json({ ok: true, ...r });
  } catch (e) {
    return responderError(e, "pagos-retenidos");
  }
}
