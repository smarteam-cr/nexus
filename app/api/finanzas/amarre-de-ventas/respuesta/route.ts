/**
 * /api/finanzas/amarre-de-ventas/respuesta — dirección dice qué es una venta de un cliente que revende licencias (plan
 * «Finanzas para 2027», tanda 2.2, 2026-12-14): «¿los US$48.000 son solo el servicio de enero a marzo?», «¿servicio o
 * licencia?». Hasta esa respuesta la venta no se amarra ni se ofrece confirmarla.
 *   POST { ventaId, respuesta, cuotaMensual?, moneda?, nota? } → `responderSobreLaVenta`. Con «Sí, es solo el servicio»
 *     pide lo que factura el contrato al mes y su moneda (con eso Nexus arma las tres cuotas). Vale la respuesta más nueva.
 * Acceso: `guardCostosAccess` (dirección), quien decide qué es licencia, como en los contratos de licencias.
 * ⛔ No escribe en Odoo, Mercury ni HubSpot. Sin el SQL de la tanda 2, 503.
 */
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { guardCostosAccess } from "@/lib/auth/api-guards";
import { idDeBase } from "@/lib/cobranza/schema";
import { responderSobreLaVenta } from "@/lib/ventas/amarre-de-ventas-escritura-server";
import { leerCuerpo, responderError } from "@/lib/finanzas/rutas";

export const dynamic = "force-dynamic";

const respuestaSchema = z.strictObject({
  ventaId: idDeBase,
  respuesta: z.enum(["SOLO_EL_SERVICIO", "SERVICIO_Y_LICENCIA", "SERVICIO", "LICENCIA", "OTRA_COSA"]),
  cuotaMensual: z.number().positive("La cuota tiene que ser mayor que cero").max(1e10).multipleOf(0.01, "Máximo 2 decimales").nullish(),
  moneda: z.enum(["USD", "CRC"]).nullish(),
  nota: z.string().trim().max(300).nullish(),
});

export async function POST(req: NextRequest) {
  const guard = await guardCostosAccess();
  if (guard instanceof NextResponse) return guard;
  const data = await leerCuerpo(req, respuestaSchema);
  if (data instanceof NextResponse) return data;
  try {
    return NextResponse.json({ ok: true, ...(await responderSobreLaVenta(data, guard.user.email)) });
  } catch (e) {
    return responderError(e, "amarre-de-ventas/respuesta");
  }
}
