/**
 * /api/finanzas/amarre-de-ventas/contrato-terminado — «No genera cobro: el contrato terminó en junio» en «Ventas sin
 * servicio que las cobre» (plan «Finanzas para 2027», tanda 3.4, 2026-12-14: ACCCSA).
 *   POST { ventaId } → `marcarContratoTerminado`: la venta queda «no genera cobro» con el motivo y los servicios activos
 *     de la cuenta quedan terminados ese mes (uno con cuotas sin cobrar se queda activo y se dice cuál). 409 si Nexus no
 *     sabe que el contrato de ese cliente terminó.
 * Acceso: `guardCobranzaEditor` (cobranza.write), quien ve la lista en Pendientes.
 * ⛔ No escribe en Odoo, Mercury ni HubSpot.
 */
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { guardCobranzaEditor } from "@/lib/auth/api-guards";
import { idDeBase } from "@/lib/cobranza/schema";
import { marcarContratoTerminado } from "@/lib/ventas/amarre-de-ventas-escritura-server";
import { leerCuerpo, responderError } from "@/lib/finanzas/rutas";

export const dynamic = "force-dynamic";

const contratoSchema = z.strictObject({ ventaId: idDeBase });

export async function POST(req: NextRequest) {
  const guard = await guardCobranzaEditor();
  if (guard instanceof NextResponse) return guard;
  const data = await leerCuerpo(req, contratoSchema);
  if (data instanceof NextResponse) return data;
  try {
    return NextResponse.json({ ok: true, ...(await marcarContratoTerminado(data.ventaId, guard.user.email)) });
  } catch (e) {
    return responderError(e, "amarre-de-ventas/contrato-terminado");
  }
}
