/**
 * /api/finanzas/facturas/clase — la clase de una factura que confirma una persona (plan «Finanzas sin diferencias»,
 * paso 4, 2026-12-13): los botones de «Facturas por confirmar» en Finanzas › Pendientes.
 *   POST { fuente: "ODOO" | "MERCURY", facturaId, clase: "SERVICIO" | "LICENCIA" | "COMISION" | "NO_ES_VENTA" }
 *     → agrega una fila a `ClaseConfirmada`, firmada por quien hace clic. Nunca cambia ni borra las anteriores.
 * Acceso: `guardCobranzaEditor` (cobranza.write): mueve en qué línea cuenta la plata de una factura.
 * ⛔ No escribe en Odoo ni en Mercury, ni toca la factura de la copia.
 */
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { guardCobranzaEditor } from "@/lib/auth/api-guards";
import { CLASES_CONFIRMABLES, type ClaseConfirmable } from "@/lib/finanzas/clase-de-factura";
import { confirmarClaseDeFactura } from "@/lib/finanzas/clase-de-factura-server";
import { leerCuerpo, responderError } from "@/lib/finanzas/rutas";

export const dynamic = "force-dynamic";

const confirmarSchema = z.object({
  fuente: z.enum(["ODOO", "MERCURY"]),
  facturaId: z.string().trim().min(1, "Falta la factura").max(100),
  clase: z.enum(CLASES_CONFIRMABLES as [ClaseConfirmable, ...ClaseConfirmable[]]),
});

export async function POST(req: NextRequest) {
  const guard = await guardCobranzaEditor();
  if (guard instanceof NextResponse) return guard;
  const data = await leerCuerpo(req, confirmarSchema);
  if (data instanceof NextResponse) return data;
  try {
    await confirmarClaseDeFactura(data, guard.user.email);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return responderError(e, "facturas/clase");
  }
}
