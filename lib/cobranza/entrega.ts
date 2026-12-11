/**
 * Pagos contra entrega (2026-12-11, cambio 5 de Finanzas — Librería Internacional y CEMACO).
 *
 * Una cuota contra entrega no se vence por el paso del tiempo: espera a que alguien confirme la entrega
 * (`esperaLaEntrega` en engine.ts). Este módulo decide (puro) y escribe (una función) esa confirmación.
 *
 * ⚠ Solo toca `contraEntrega`, `entregadoEn` y `entregaConfirmadaPor`: el estado, el monto y la factura siguen yendo
 * por el chokepoint `cambiarEstadoCobro`. Deja una línea en la bitácora de la cuenta.
 */
import { prisma } from "@/lib/db/prisma";
import { CobranzaError } from "./mutations";

export interface CambioDeEntrega {
  /** El día de la entrega, o null para deshacerla (vuelve a esperar). */
  entregadoEn?: string | null;
  /** Marcar o desmarcar el cobro como contra entrega. */
  contraEntrega?: boolean;
}

export interface CobroParaEntrega {
  estado: string;
  contraEntrega: boolean;
  entregadoEnISO: string | null;
}

/**
 * Qué se escribe, o por qué no. Puro: la regla se prueba sin base.
 *  - Un cobro COBRADO no cambia de entrega (ya se pagó).
 *  - La entrega no puede ser futura (se confirma lo que ya pasó).
 *  - Confirmar una entrega deja el cobro como contra entrega (si no lo era, lo es: la entrega no tendría sentido).
 *  - Quitar «contra entrega» borra la entrega.
 */
export function decidirEntrega(
  cobro: CobroParaEntrega,
  cambio: CambioDeEntrega,
  hoyISO: string,
): { ok: true; data: { contraEntrega: boolean; entregadoEnISO: string | null } } | { ok: false; error: string } {
  if (cobro.estado === "COBRADO") return { ok: false, error: "Este cobro ya está cobrado: la entrega no cambia nada." };
  if (cambio.entregadoEn === undefined && cambio.contraEntrega === undefined) return { ok: false, error: "Nada que guardar." };
  if (cambio.entregadoEn && cambio.entregadoEn > hoyISO) {
    return { ok: false, error: "La entrega no puede ser futura: confírmala el día que pase." };
  }
  let contraEntrega = cambio.contraEntrega ?? cobro.contraEntrega;
  let entregadoEnISO = cambio.entregadoEn === undefined ? cobro.entregadoEnISO : cambio.entregadoEn;
  if (cambio.contraEntrega === false) entregadoEnISO = null;
  else if (entregadoEnISO) contraEntrega = true;
  if (contraEntrega === cobro.contraEntrega && entregadoEnISO === cobro.entregadoEnISO) {
    return { ok: false, error: "Nada que guardar." };
  }
  return { ok: true, data: { contraEntrega, entregadoEnISO } };
}

/** La línea de la bitácora. */
export function lineaDeEntrega(
  antes: CobroParaEntrega,
  despues: { contraEntrega: boolean; entregadoEnISO: string | null },
  quien: string,
  cuota: string,
): string {
  if (despues.entregadoEnISO && despues.entregadoEnISO !== antes.entregadoEnISO) {
    return `${quien} confirmó la entrega de ${cuota} el ${despues.entregadoEnISO}: desde ahí corre el cobro.`;
  }
  if (!despues.entregadoEnISO && antes.entregadoEnISO && despues.contraEntrega) {
    return `${quien} deshizo la entrega de ${cuota}: vuelve a esperar la entrega.`;
  }
  return despues.contraEntrega
    ? `${quien} marcó ${cuota} como pago contra entrega: no se vence hasta la entrega.`
    : `${quien} quitó «contra entrega» de ${cuota}: vuelve a vencerse por su fecha.`;
}

const dia = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);

export async function cambiarEntrega(cobroId: string, cambio: CambioDeEntrega, byEmail: string, hoyISO: string) {
  return prisma.$transaction(async (tx) => {
    const cobro = await tx.cobro.findUnique({
      where: { id: cobroId },
      select: { id: true, cuentaId: true, numCuota: true, periodo: true, estado: true, contraEntrega: true, entregadoEn: true },
    });
    if (!cobro) throw new CobranzaError("El cobro no existe.", 404);
    const antes: CobroParaEntrega = {
      estado: cobro.estado,
      contraEntrega: cobro.contraEntrega,
      entregadoEnISO: dia(cobro.entregadoEn),
    };
    const d = decidirEntrega(antes, cambio, hoyISO);
    if (!d.ok) throw new CobranzaError(d.error, 400);
    await tx.cobro.update({
      where: { id: cobroId },
      data: {
        contraEntrega: d.data.contraEntrega,
        entregadoEn: d.data.entregadoEnISO ? new Date(`${d.data.entregadoEnISO}T00:00:00.000Z`) : null,
        entregaConfirmadaPor: d.data.entregadoEnISO ? byEmail : null,
      },
    });
    const cuota = cobro.numCuota ? `la cuota ${cobro.numCuota} (${cobro.periodo})` : `el cobro de ${cobro.periodo}`;
    await tx.bitacoraCobro.create({
      data: {
        cuentaId: cobro.cuentaId,
        cobroId,
        tipo: "NOTA",
        contenido: lineaDeEntrega(antes, d.data, byEmail, cuota),
        usuarioEmail: byEmail,
      },
    });
    return d.data;
  });
}
