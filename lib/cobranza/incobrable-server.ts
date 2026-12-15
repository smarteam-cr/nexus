/**
 * lib/cobranza/incobrable-server.ts — marcar (o desmarcar) una cuenta de Cobranza como INCOBRABLE. Escritor único de
 * `CuentaFinanciera.incobrableEn / incobrablePor / incobrableMotivo` (2026-12-15, Finanzas en el conector). SERVER-ONLY.
 *
 * Qué hace la marca: lo que la cuenta debe (lo facturado sin cobrar y lo programado) sale de lo por cobrar y de lo
 * comprometido —la cola de Cobranza, la proyección, la caja y el punto de equilibrio (`CUENTA_QUE_SE_COBRA` y la fila
 * INCOBRABLE de lib/finanzas/equilibrio.ts)— y se ve aparte, en la línea «Incobrable» del punto de equilibrio. Lo ya
 * cobrado no cambia, y lo facturado de un mes tampoco: se facturó.
 *
 * Lo marcan dos puertas, con la MISMA regla: la cuenta en Cobranza (`/api/cobranza/cuentas/[id]/incobrable`, con
 * `guardCobranzaEditor`) y el conector de Claude (`finanzas_marcar_incobrable`, con la aprobación de la persona en
 * Claude). Cada cambio queda firmado (quién y cuándo) y en la bitácora de la cuenta; deshacerlo deja las tres columnas en
 * null y la cuenta vuelve a cobrarse como antes. ⛔ NO toca `estadoCuenta`, los cobros ni las facturas.
 */
import "server-only";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { crDateParts } from "@/lib/jobs/time";
import { cerrarAlertasPorClave, CobranzaError } from "./mutations";

export const MOTIVO_MINIMO = 3;
export const MOTIVO_MAXIMO = 500;

/** La entrada de las dos puertas. Para marcar hace falta el motivo; para deshacer, no. */
export const incobrableSchema = z
  .object({
    incobrable: z.boolean(),
    motivo: z.string().trim().max(MOTIVO_MAXIMO).optional(),
  })
  .refine((v) => !v.incobrable || (v.motivo?.length ?? 0) >= MOTIVO_MINIMO, {
    message: "Para marcarla incobrable, escribe por qué (al menos 3 letras).",
    path: ["motivo"],
  });
export type IncobrableInput = z.infer<typeof incobrableSchema>;

export interface ResultadoDeIncobrable {
  cuentaId: string;
  cliente: string;
  /** false = ya estaba así: no se escribió nada. */
  cambio: boolean;
  incobrable: { en: string; por: string; motivo: string } | null;
}

/** El texto de la bitácora, puro (para la prueba). */
export function textoDeLaBitacora(
  p: { incobrable: true; motivo: string; quien: string } | { incobrable: false; quien: string; antes: { por: string; enISO: string; motivo: string } },
): string {
  if (p.incobrable) return `Marcada incobrable por ${p.quien}. Motivo: ${p.motivo}`;
  return `${p.quien} deshizo la marca de incobrable (la puso ${p.antes.por} el ${crDateParts(new Date(p.antes.enISO)).dateKey}: «${p.antes.motivo}»). La cuenta vuelve a cobrarse.`;
}

/**
 * Marca o desmarca la cuenta. Idempotente: si ya estaba así, no escribe (`cambio: false`). Marcar una cuenta ya
 * marcada NO pisa el motivo ni la firma de quien la marcó: para cambiarlos, se deshace y se vuelve a marcar.
 */
export async function marcarIncobrable(cuentaId: string, input: IncobrableInput, quien: string): Promise<ResultadoDeIncobrable> {
  const r = await prisma.$transaction(async (tx) => {
    const cuenta = await tx.cuentaFinanciera.findUnique({
      where: { id: cuentaId },
      select: { id: true, incobrableEn: true, incobrablePor: true, incobrableMotivo: true, client: { select: { name: true } } },
    });
    if (!cuenta) throw new CobranzaError("La cuenta no existe", 404);
    const estaba = cuenta.incobrableEn !== null;
    const actual = estaba ? { en: cuenta.incobrableEn!.toISOString(), por: cuenta.incobrablePor ?? "", motivo: cuenta.incobrableMotivo ?? "" } : null;
    if (estaba === input.incobrable) return { cuentaId, cliente: cuenta.client.name, cambio: false, incobrable: actual };

    if (input.incobrable) {
      const motivo = input.motivo!.trim();
      const en = new Date();
      /* Solo si sigue sin marcar: dos clics a la vez no firman dos veces. */
      const n = await tx.cuentaFinanciera.updateMany({
        where: { id: cuentaId, incobrableEn: null },
        data: { incobrableEn: en, incobrablePor: quien, incobrableMotivo: motivo },
      });
      if (n.count === 0) throw new CobranzaError("Otra persona la marcó al mismo tiempo. Vuelve a abrir la cuenta.", 409);
      await tx.bitacoraCobro.create({
        data: { cuentaId, tipo: "NOTA", contenido: textoDeLaBitacora({ incobrable: true, motivo, quien }), usuarioEmail: quien },
      });
      return { cuentaId, cliente: cuenta.client.name, cambio: true, incobrable: { en: en.toISOString(), por: quien, motivo } };
    }

    const n = await tx.cuentaFinanciera.updateMany({
      where: { id: cuentaId, incobrableEn: { not: null } },
      data: { incobrableEn: null, incobrablePor: null, incobrableMotivo: null },
    });
    if (n.count === 0) throw new CobranzaError("Otra persona la cambió al mismo tiempo. Vuelve a abrir la cuenta.", 409);
    await tx.bitacoraCobro.create({
      data: { cuentaId, tipo: "NOTA", contenido: textoDeLaBitacora({ incobrable: false, quien, antes: { por: actual!.por, enISO: actual!.en, motivo: actual!.motivo } }), usuarioEmail: quien },
    });
    return { cuentaId, cliente: cuenta.client.name, cambio: true, incobrable: null };
  });

  /* Marcada: sus alertas de cobro vivas ya no aplican (el motor no la alerta, engine.ts). Después del commit y sin frenar:
     si falla solo avisa en el log, y el refresco de la noche hace el mismo cierre. Al deshacer, el refresco de la noche
     vuelve a abrir la deuda vencida. */
  if (r.cambio && input.incobrable) await cerrarAlertasPorClave(cuentaId, crDateParts(new Date()).dateKey);
  return r;
}
