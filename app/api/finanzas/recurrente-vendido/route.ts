/**
 * /api/finanzas/recurrente-vendido — «Recurrente vendido sin facturar» en Finanzas › Pendientes (plan «Finanzas para
 * 2027», tanda 3.3, 2026-12-14).
 *   POST { hubspotLineItemId, decision: "FACTURAR" | "NO_SE_FACTURA", desdePeriodo?, razon? } → `decidirRecurrenteVendido`.
 *     «Facturar desde…» crea el servicio de la línea en la cuenta del cliente (suscripción, o cuotas parejas si se vendió
 *     por un plazo) y sus cuotas; «No se factura» pide la razón. 409 si la línea ya se decidió o el cliente no tiene cuenta.
 * Acceso: `guardCobranzaEditor` (cobranza.write): crear un servicio en Cobranza.
 * ⛔ No escribe en Odoo, Mercury ni HubSpot. Sin el SQL de la tanda 3, 503.
 */
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { guardCobranzaEditor } from "@/lib/auth/api-guards";
import { decidirRecurrenteVendido } from "@/lib/finanzas/lo-recurrente-escritura-server";
import { leerCuerpo, responderError } from "@/lib/finanzas/rutas";
import { crDateParts } from "@/lib/jobs/time";

export const dynamic = "force-dynamic";

const recurrenteSchema = z
  .strictObject({
    hubspotLineItemId: z.string().regex(/^\d{1,20}$/, "No es una línea de HubSpot"),
    decision: z.enum(["FACTURAR", "NO_SE_FACTURA"]),
    desdePeriodo: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "El mes tiene que ser AAAA-MM").nullish(),
    razon: z.string().trim().max(300).nullish(),
  })
  .refine((d) => d.decision !== "NO_SE_FACTURA" || !!d.razon, { message: "Escribe por qué no se factura", path: ["razon"] });

export async function POST(req: NextRequest) {
  const guard = await guardCobranzaEditor();
  if (guard instanceof NextResponse) return guard;
  const data = await leerCuerpo(req, recurrenteSchema);
  if (data instanceof NextResponse) return data;
  try {
    return NextResponse.json({ ok: true, ...(await decidirRecurrenteVendido(data, guard.user.email, crDateParts(new Date()).dateKey)) });
  } catch (e) {
    return responderError(e, "recurrente-vendido");
  }
}
