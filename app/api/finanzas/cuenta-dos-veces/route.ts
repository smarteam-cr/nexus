/**
 * /api/finanzas/cuenta-dos-veces — «Cuenta dos veces» en Finanzas › Pendientes (plan «Finanzas para 2027», tanda 1.2,
 * 2026-12-14).
 *   POST { clave, decision, borrar } → el clic sobre un par (lib/finanzas/cuenta-dos-veces-server.ts, `decidirDoble`):
 *     borra el registro que sobra (con su copia en RevisionDeFinanzas) y, con una comisión y un ingreso variable, confirma la
 *     clase de sus facturas; «Son distintas» solo lo anota. 409 si el par cambió desde que se abrió la lista.
 * Acceso: `guardCobranzaEditor` (cobranza.write), quien ve la lista en Pendientes; borrar una comisión o un ingreso en
 * Cobranza pide menos (cobranza.read).
 * ⛔ No escribe en Odoo, Mercury ni HubSpot.
 */
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { guardCobranzaEditor } from "@/lib/auth/api-guards";
import { decidirDoble } from "@/lib/finanzas/cuenta-dos-veces-server";
import { DECISIONES_DE_DOBLE, type DecisionDeDoble } from "@/lib/finanzas/cuenta-dos-veces";
import { leerCuerpo, responderError } from "@/lib/finanzas/rutas";
import { crDateParts } from "@/lib/jobs/time";

export const dynamic = "force-dynamic";

const decisionSchema = z.object({
  clave: z.string().trim().min(1, "Falta el par").max(300),
  decision: z.enum(DECISIONES_DE_DOBLE as [DecisionDeDoble, ...DecisionDeDoble[]]),
  borrar: z.string().trim().min(1).max(100).nullable(),
});

export async function POST(req: NextRequest) {
  const guard = await guardCobranzaEditor();
  if (guard instanceof NextResponse) return guard;
  const data = await leerCuerpo(req, decisionSchema);
  if (data instanceof NextResponse) return data;
  try {
    return NextResponse.json({ ok: true, ...(await decidirDoble(data, guard.user.email, crDateParts(new Date()).dateKey)) });
  } catch (e) {
    return responderError(e, "cuenta-dos-veces");
  }
}
