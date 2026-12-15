/**
 * /api/finanzas/suscripciones/respuesta — dirección contesta la pregunta de una propuesta de suscripción que espera a
 * Alex (plan «Finanzas para 2027», tanda 3.2, 2026-12-14): FACO · Honda, «¿sigue después de marzo?».
 *   POST { servicioId, respuesta: "SIGUE_DESPUES" | "NO_SIGUE", nota? } → `responderSuscripcion`. Con «Sí, sigue», la
 *     propuesta se puede confirmar; con «No sigue», sale de la lista. Vale la respuesta más nueva.
 * Acceso: `guardCostosAccess` (dirección), como las demás preguntas a Alex en Pendientes.
 * ⛔ No escribe en Odoo, Mercury ni HubSpot. Sin el SQL de la tanda 3, 503.
 */
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { guardCostosAccess } from "@/lib/auth/api-guards";
import { idDeBase } from "@/lib/cobranza/schema";
import { responderSuscripcion } from "@/lib/finanzas/lo-recurrente-escritura-server";
import { leerCuerpo, responderError } from "@/lib/finanzas/rutas";
import { crDateParts } from "@/lib/jobs/time";

export const dynamic = "force-dynamic";

const respuestaSchema = z.strictObject({
  servicioId: idDeBase,
  respuesta: z.enum(["SIGUE_DESPUES", "NO_SIGUE"]),
  nota: z.string().trim().max(300).nullish(),
});

export async function POST(req: NextRequest) {
  const guard = await guardCostosAccess();
  if (guard instanceof NextResponse) return guard;
  const data = await leerCuerpo(req, respuestaSchema);
  if (data instanceof NextResponse) return data;
  try {
    return NextResponse.json({ ok: true, ...(await responderSuscripcion(data, guard.user.email, crDateParts(new Date()).dateKey)) });
  } catch (e) {
    return responderError(e, "suscripciones/respuesta");
  }
}
