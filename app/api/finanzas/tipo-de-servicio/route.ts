/**
 * /api/finanzas/tipo-de-servicio — el tipo de cada servicio para Finanzas, en Finanzas › Pendientes («El tipo de cada
 * servicio», plan «Finanzas para 2027», tanda 3.1, 2026-12-14).
 *   POST { confirmaciones: [{ servicioId, tipo }] } → `confirmarTipos`: guarda el tipo de uno o varios servicios (con
 *     quién y cuándo). El tipo de cobranza del servicio no cambia. 404 si ninguno existe.
 * Acceso: `guardCobranzaEditor` (cobranza.write), quien ve la lista en Pendientes.
 * ⛔ No escribe en Odoo, Mercury ni HubSpot. Sin el SQL de la tanda 3, 503.
 */
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { guardCobranzaEditor } from "@/lib/auth/api-guards";
import { idDeBase } from "@/lib/cobranza/schema";
import { TIPOS_FINANZAS } from "@/lib/finanzas/tipo-de-servicio";
import { confirmarTipos } from "@/lib/finanzas/lo-recurrente-escritura-server";
import { leerCuerpo, responderError } from "@/lib/finanzas/rutas";

export const dynamic = "force-dynamic";

const tiposSchema = z.strictObject({
  confirmaciones: z
    .array(z.strictObject({ servicioId: idDeBase, tipo: z.enum(TIPOS_FINANZAS) }))
    .min(1)
    .max(200),
});

export async function POST(req: NextRequest) {
  const guard = await guardCobranzaEditor();
  if (guard instanceof NextResponse) return guard;
  const data = await leerCuerpo(req, tiposSchema);
  if (data instanceof NextResponse) return data;
  try {
    return NextResponse.json({ ok: true, ...(await confirmarTipos(data.confirmaciones, guard.user.email)) });
  } catch (e) {
    return responderError(e, "tipo-de-servicio");
  }
}
