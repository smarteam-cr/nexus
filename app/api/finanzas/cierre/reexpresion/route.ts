/**
 * /api/finanzas/cierre/reexpresion — «Reexpresar con la fuente nueva» en el cierre de un mes cerrado (plan «Finanzas sin
 * diferencias», punto 8 y paso 7, 2026-12-13).
 *   POST { periodo, facturado, cobrado } → guarda la reexpresión del mes, firmada, con lo recalculado en el servidor.
 *        `facturado` y `cobrado` son los que la persona vio: si ya no son los de ahora, 409 y no guarda nada.
 * ⛔ No toca `CierreMes.numeros`. ⛔ Lee el punto de equilibrio: solo dirección (`guardSupervisionFinanzas`).
 */
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { guardSupervisionFinanzas } from "@/lib/auth/api-guards";
import { crDateParts } from "@/lib/jobs/time";
import { reexpresarMes } from "@/lib/finanzas/reexpresion-server";
import { leerCuerpo, responderError } from "@/lib/finanzas/rutas";

export const dynamic = "force-dynamic";

const reexpresarSchema = z.object({
  periodo: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "El mes no es válido"),
  facturado: z.number().finite(),
  cobrado: z.number().finite(),
});

export async function POST(req: NextRequest) {
  const guard = await guardSupervisionFinanzas();
  if (guard instanceof NextResponse) return guard;
  const data = await leerCuerpo(req, reexpresarSchema);
  if (data instanceof NextResponse) return data;
  try {
    await reexpresarMes(data.periodo, { facturado: data.facturado, cobrado: data.cobrado }, guard.user.email, crDateParts(new Date()).dateKey);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return responderError(e, "cierre/reexpresion");
  }
}
