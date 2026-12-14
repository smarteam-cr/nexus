/**
 * /api/finanzas/amarre-de-ventas/plan — crea el servicio de los tres meses que nombra una venta, con su plan y sus cuotas,
 * cuando dirección ya dijo que es solo el servicio y cuánto factura el contrato al mes (plan «Finanzas para 2027», tanda
 * 2.2, 2026-12-14: la «Extensión de contrato · kölbi Q1»).
 *   POST { ventaId } → `crearElPlanDelTrimestre`: el servicio en la moneda del contrato, cuotas parejas (los mismos pasos
 *     que Cobranza: plan y `generateCobros`, con su bitácora) y el amarre con la venta. Un candado por venta: dos clics no
 *     crean dos servicios (409 la segunda vez). La parte de licencia la separa el contrato de licencias de la cuenta.
 * Acceso: `guardCobranzaEditor` (cobranza.write): crear un servicio en Cobranza.
 * ⛔ No escribe en Odoo, Mercury ni HubSpot. Sin el SQL de la tanda 2, 503.
 */
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { guardCobranzaEditor } from "@/lib/auth/api-guards";
import { idDeBase } from "@/lib/cobranza/schema";
import { crearElPlanDelTrimestre } from "@/lib/ventas/amarre-de-ventas-escritura-server";
import { leerCuerpo, responderError } from "@/lib/finanzas/rutas";
import { crDateParts } from "@/lib/jobs/time";

export const dynamic = "force-dynamic";

const planSchema = z.strictObject({ ventaId: idDeBase });

export async function POST(req: NextRequest) {
  const guard = await guardCobranzaEditor();
  if (guard instanceof NextResponse) return guard;
  const data = await leerCuerpo(req, planSchema);
  if (data instanceof NextResponse) return data;
  try {
    return NextResponse.json({ ok: true, ...(await crearElPlanDelTrimestre(data.ventaId, guard.user.email, crDateParts(new Date()).dateKey)) });
  } catch (e) {
    return responderError(e, "amarre-de-ventas/plan");
  }
}
