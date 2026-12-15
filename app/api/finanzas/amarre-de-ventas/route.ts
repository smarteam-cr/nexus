/**
 * /api/finanzas/amarre-de-ventas — el amarre de una venta con el servicio que la cobra, en Finanzas › Pendientes («Ventas
 * sin servicio que las cobre», plan «Finanzas para 2027», tanda 2.2, 2026-12-14).
 *   POST { ventaId, servicioId, decision: "AMARRA" | "NO_ES", nota? } → `decidirAmarre`: guarda el clic (vale el más nuevo
 *     de cada par venta–servicio). 409 si la venta espera a dirección; 404 si la venta o el servicio ya no están.
 * Acceso: `guardCobranzaEditor` (cobranza.write), quien ve la lista en Pendientes.
 * ⛔ No escribe en Odoo, Mercury ni HubSpot. Sin el SQL de la tanda 2, 503.
 */
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { guardCobranzaEditor } from "@/lib/auth/api-guards";
import { idDeBase } from "@/lib/cobranza/schema";
import { decidirAmarre } from "@/lib/ventas/amarre-de-ventas-escritura-server";
import { leerCuerpo, responderError } from "@/lib/finanzas/rutas";

export const dynamic = "force-dynamic";

const amarreSchema = z.strictObject({
  ventaId: idDeBase,
  servicioId: idDeBase,
  decision: z.enum(["AMARRA", "NO_ES"]),
  nota: z.string().trim().max(300).nullish(),
});

export async function POST(req: NextRequest) {
  const guard = await guardCobranzaEditor();
  if (guard instanceof NextResponse) return guard;
  const data = await leerCuerpo(req, amarreSchema);
  if (data instanceof NextResponse) return data;
  try {
    return NextResponse.json({ ok: true, ...(await decidirAmarre(data, guard.user.email)) });
  } catch (e) {
    return responderError(e, "amarre-de-ventas");
  }
}
