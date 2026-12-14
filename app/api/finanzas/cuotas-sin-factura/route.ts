/**
 * /api/finanzas/cuotas-sin-factura — «Cobros sin factura» en Finanzas › Pendientes (plan «Finanzas sin diferencias»,
 * paso 7, 2026-12-13).
 *   POST { accion: "AMARRAR", cobroId, numero, numeroVisto } → le escribe a la cuota el número de su factura (y la
 *                                                        fecha de la factura si es una cobrada sin emisión), por el
 *                                                        chokepoint. 409 si la cuota ya no tiene `numeroVisto`.
 *   POST { accion: "SIN_FACTURA", cobroId, nota? }    → la marca «no tiene factura», firmada.
 *   POST { accion: "QUITAR_MARCA", cobroId }          → quita esa marca (otra fila; la anterior queda).
 *   POST { accion: "NO_ES_ESTA", cobroId, numero }    → una programada: esa factura no es la suya (2026-12-14, plan
 *                                                        «Finanzas para 2027», tanda 1.2). No se le vuelve a proponer.
 * Acceso: `guardCobranzaEditor` (cobranza.write), el mismo que anotar el número de una factura en Cobranza.
 * ⛔ No escribe en Odoo ni en Mercury, ni cambia el estado, el monto o el día de cobro de ninguna cuota.
 */
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { guardCobranzaEditor } from "@/lib/auth/api-guards";
import { amarrarCuota, descartarPropuesta, marcarSinFactura, quitarMarcaSinFactura } from "@/lib/finanzas/cuotas-sin-factura-server";
import { leerCuerpo, responderError } from "@/lib/finanzas/rutas";
import { NUMERO_FACTURA_MAX } from "@/lib/cobranza/numero-factura";

export const dynamic = "force-dynamic";

const cobroId = z.string().trim().min(1, "Falta la cuota").max(100);
const accionSchema = z.discriminatedUnion("accion", [
  z.object({
    accion: z.literal("AMARRAR"),
    cobroId,
    numero: z.string().trim().min(1, "Falta el número de la factura").max(NUMERO_FACTURA_MAX),
    // El número que la cuota tenía cuando se abrió la lista (null: ninguno).
    numeroVisto: z.string().trim().max(NUMERO_FACTURA_MAX).nullable(),
  }),
  z.object({ accion: z.literal("SIN_FACTURA"), cobroId, nota: z.string().trim().max(500).optional() }),
  z.object({ accion: z.literal("QUITAR_MARCA"), cobroId }),
  z.object({ accion: z.literal("NO_ES_ESTA"), cobroId, numero: z.string().trim().min(1, "Falta el número de la factura").max(NUMERO_FACTURA_MAX) }),
]);

export async function POST(req: NextRequest) {
  const guard = await guardCobranzaEditor();
  if (guard instanceof NextResponse) return guard;
  const data = await leerCuerpo(req, accionSchema);
  if (data instanceof NextResponse) return data;
  try {
    if (data.accion === "AMARRAR") return NextResponse.json({ ok: true, ...(await amarrarCuota(data.cobroId, data.numero, data.numeroVisto, guard.user.email)) });
    if (data.accion === "NO_ES_ESTA") await descartarPropuesta(data.cobroId, data.numero, guard.user.email);
    else if (data.accion === "SIN_FACTURA") await marcarSinFactura(data.cobroId, data.nota || null, guard.user.email);
    else await quitarMarcaSinFactura(data.cobroId, guard.user.email);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return responderError(e, "cuotas-sin-factura");
  }
}
