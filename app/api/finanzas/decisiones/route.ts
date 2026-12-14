/**
 * /api/finanzas/decisiones — las decisiones de dirección del punto de equilibrio (2026-10-05).
 *   POST { clave: "aliados-cubren-piso", valor: "SI" | "NO", nota? } → la guarda, firmada por quien la toma.
 *   POST { clave: "licencias-en-equilibrio", valor: "SOLO_SERVICIO" | "INGRESO_Y_COSTO", nota? } → ídem (2026-10-17).
 *   POST { clave: "fuente-del-facturado", valor: "CUOTAS" | "FACTURAS", nota? } → de dónde salen lo facturado y lo
 *     cobrado (2026-12-13, plan «Finanzas sin diferencias», paso 8). Volver atrás es mandar la otra. Pasar a FACTURAS
 *     pide la misma guarda que la reexpresión: las dos copias de los pagos terminaron bien al menos una vez (409 si no).
 *     Y, desde el 2026-12-14 (decisión 1 del plan «Finanzas para 2027»), que no quede ninguna factura por confirmar con
 *     propuesta «Comisión» o «No es venta» (409 con cuántas faltan): con las facturas, contarían como venta. Volver a las
 *     cuotas se puede siempre.
 * Solo dirección (Super Admin): es la misma barrera que el reporte, que mezcla ingresos con planilla.
 */
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { guardSupervisionFinanzas } from "@/lib/auth/api-guards";
import {
  CLAVE_ALIADOS,
  CLAVE_FUENTE,
  CLAVE_LICENCIAS,
  FUENTES_DEL_FACTURADO,
  guardarDecisionAliados,
  guardarDecisionFuente,
  guardarDecisionLicencias,
} from "@/lib/finanzas/decisiones-server";
import { leerCuerpo, responderError } from "@/lib/finanzas/rutas";
import { pagosCopiados } from "@/lib/finanzas/reexpresion-server";
import { cuantasFrenanLaFuente } from "@/lib/finanzas/clase-de-factura-server";
import { porqueFrenaLaFuente } from "@/lib/finanzas/clase-de-factura";
import { crDateParts } from "@/lib/jobs/time";
import { CobranzaError } from "@/lib/cobranza/mutations";

const nota = z.string().trim().max(1000).nullable().optional();
const decisionSchema = z.discriminatedUnion("clave", [
  z.object({ clave: z.literal(CLAVE_ALIADOS), valor: z.enum(["SI", "NO"]), nota }),
  z.object({ clave: z.literal(CLAVE_LICENCIAS), valor: z.enum(["SOLO_SERVICIO", "INGRESO_Y_COSTO"]), nota }),
  z.object({ clave: z.literal(CLAVE_FUENTE), valor: z.enum(FUENTES_DEL_FACTURADO), nota }),
]);

export async function POST(req: NextRequest) {
  const guard = await guardSupervisionFinanzas();
  if (guard instanceof NextResponse) return guard;
  const data = await leerCuerpo(req, decisionSchema);
  if (data instanceof NextResponse) return data;
  try {
    if (data.clave === CLAVE_FUENTE) {
      if (data.valor === "FACTURAS" && !(await pagosCopiados()))
        throw new CobranzaError("Todavía no terminó bien la copia de los pagos de Odoo y de Mercury: sin ella, lo cobrado con las facturas saldría incompleto.", 409);
      if (data.valor === "FACTURAS") {
        const porque = porqueFrenaLaFuente(await cuantasFrenanLaFuente(crDateParts(new Date()).dateKey, new Date()));
        if (porque) throw new CobranzaError(porque, 409);
      }
      await guardarDecisionFuente(data.valor, guard.user.email, data.nota ?? null);
    }
    else if (data.clave === CLAVE_LICENCIAS) await guardarDecisionLicencias(data.valor, guard.user.email, data.nota ?? null);
    else await guardarDecisionAliados(data.valor === "SI", guard.user.email, data.nota ?? null);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return responderError(e, "decisiones");
  }
}
