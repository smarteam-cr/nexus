/**
 * /api/finanzas/suscripciones — «Lo mensual que sigue solo» en Finanzas › Pendientes (plan «Finanzas para 2027», tanda
 * 3.2, 2026-12-14).
 *   POST { servicioId, decision: "SIGUE_SOLA" | "NO_ES_MENSUAL", desdePeriodo?, nota? } → `decidirSuscripcion`. Con
 *     «Que siga sola desde…», el servicio pasa a una suscripción desde ese mes (o se crea uno que lo continúa) y Nexus crea
 *     sus cuotas; el corte las sigue extendiendo hasta que alguien lo termine. 409 si la propuesta espera a Alex, si el
 *     motor borraría alguna cuota o si ya se decidió.
 * Acceso: `guardCobranzaEditor` (cobranza.write): cambiar el plan de un servicio en Cobranza.
 * ⛔ No escribe en Odoo, Mercury ni HubSpot. Sin el SQL de la tanda 3, 503.
 */
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { guardCobranzaEditor } from "@/lib/auth/api-guards";
import { idDeBase } from "@/lib/cobranza/schema";
import { decidirSuscripcion } from "@/lib/finanzas/lo-recurrente-escritura-server";
import { leerCuerpo, responderError } from "@/lib/finanzas/rutas";
import { crDateParts } from "@/lib/jobs/time";

export const dynamic = "force-dynamic";

const suscripcionSchema = z.strictObject({
  servicioId: idDeBase,
  decision: z.enum(["SIGUE_SOLA", "NO_ES_MENSUAL"]),
  desdePeriodo: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "El mes tiene que ser AAAA-MM").nullish(),
  nota: z.string().trim().max(300).nullish(),
});

export async function POST(req: NextRequest) {
  const guard = await guardCobranzaEditor();
  if (guard instanceof NextResponse) return guard;
  const data = await leerCuerpo(req, suscripcionSchema);
  if (data instanceof NextResponse) return data;
  try {
    return NextResponse.json({ ok: true, ...(await decidirSuscripcion(data, guard.user.email, crDateParts(new Date()).dateKey)) });
  } catch (e) {
    return responderError(e, "suscripciones");
  }
}
