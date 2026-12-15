/**
 * lib/finanzas/caja/extracto.ts — el extracto de un mes de una cuenta cuyos movimientos Nexus no copia (el BCR), puro
 * (2026-12-15, Finanzas en el conector). Lo que se acepta y la regla del cuadre; lo que escribe vive en
 * ./extracto-server.ts.
 *
 * ⛔ EL CUADRE: saldo inicial + la suma de los movimientos = saldo final, al centavo. Si no cuadra, no se guarda nada y
 * se dice la diferencia: un extracto mal copiado no puede dejar un saldo falso en «Dónde está la plata».
 *
 * Cada movimiento dice qué es para Finanzas (`TipoDeMovimiento`). Un TRASLADO entre cuentas propias no es un cobro ni un
 * gasto: mover plata del BCR al BAC no es venta ni costo.
 */
import { z } from "zod";

export const TIPOS_DE_MOVIMIENTO = ["TRASLADO", "COBRO", "GASTO", "INTERES", "OTRO"] as const;
export type TipoDeMovimiento = (typeof TIPOS_DE_MOVIMIENTO)[number];

export const NOMBRE_DEL_TIPO: Record<TipoDeMovimiento, string> = {
  TRASLADO: "traslado entre cuentas propias",
  COBRO: "pago de un cliente",
  GASTO: "pago nuestro",
  INTERES: "intereses o cargos del banco",
  OTRO: "otro",
};

const montoDeBanco = z.number().finite().gt(-1e12).lt(1e12);

export const movimientoDeExtractoSchema = z.object({
  fecha: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "La fecha va como AAAA-MM-DD."),
  descripcion: z.string().trim().min(1, "Cada movimiento lleva su descripción.").max(300),
  referencia: z
    .string()
    .trim()
    .max(80)
    .nullish()
    .transform((v) => (v ? v : null)),
  /** Con signo: positivo entra, negativo sale. */
  monto: montoDeBanco.refine((n) => Math.round(n * 100) !== 0, "Un movimiento no puede ser cero."),
  tipo: z.enum(TIPOS_DE_MOVIMIENTO),
});
export type MovimientoDeExtractoInput = z.infer<typeof movimientoDeExtractoSchema>;

export const extractoSchema = z.object({
  cuentaId: z.string().trim().min(1).max(64),
  periodo: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "El mes va como AAAA-MM."),
  saldoInicial: montoDeBanco,
  saldoFinal: montoDeBanco,
  movimientos: z.array(movimientoDeExtractoSchema).max(2000),
  /** El mes ya está registrado y se quiere reemplazar (el anterior queda guardado como reemplazado). */
  reemplazar: z.boolean().default(false),
});
export type ExtractoInput = z.infer<typeof extractoSchema>;

const centavos = (n: number) => Math.round(n * 100);
const deCentavos = (c: number) => c / 100;

export interface SumaPorTipo {
  tipo: TipoDeMovimiento;
  movimientos: number;
  entradas: number;
  salidas: number;
}

export type RevisionDelExtracto =
  | {
      ok: true;
      entradas: number;
      salidas: number;
      porTipo: SumaPorTipo[];
      /** Lo raro que no frena: un cobro que sale, un gasto que entra. */
      avisos: string[];
    }
  | { ok: false; motivo: string; diferencia?: number };

/** El último día del mes, AAAA-MM-DD. */
export function ultimoDiaDelMes(periodo: string): string {
  const [a, m] = periodo.split("-").map(Number) as [number, number];
  return new Date(Date.UTC(a, m, 0)).toISOString().slice(0, 10);
}

/** El último día del mes anterior, AAAA-MM-DD: el saldo inicial de un mes es el saldo final del anterior. */
export function finDelMesAnterior(periodo: string): string {
  const [a, m] = periodo.split("-").map(Number) as [number, number];
  return new Date(Date.UTC(a, m - 1, 0)).toISOString().slice(0, 10);
}

/**
 * La revisión de un extracto antes de guardarlo: que el mes ya haya empezado, que cada movimiento sea de ese mes y que
 * cuadre al centavo. `formato` pone los montos en palabras de la cuenta («₡1.234,50»).
 */
export function revisarExtracto(e: ExtractoInput, hoyISO: string, formato: (n: number) => string): RevisionDelExtracto {
  if (e.periodo > hoyISO.slice(0, 7)) return { ok: false, motivo: `El mes ${e.periodo} todavía no empezó.` };
  const fuera = e.movimientos.filter((m) => m.fecha.slice(0, 7) !== e.periodo);
  if (fuera.length > 0) {
    const m = fuera[0]!;
    return {
      ok: false,
      motivo: `${fuera.length === 1 ? "Un movimiento no es" : `${fuera.length} movimientos no son`} de ${e.periodo} (por ejemplo, «${m.descripcion}» del ${m.fecha}). Un extracto es de un solo mes.`,
    };
  }
  const suma = e.movimientos.reduce((n, m) => n + centavos(m.monto), 0);
  const esperado = centavos(e.saldoInicial) + suma;
  const diferencia = centavos(e.saldoFinal) - esperado;
  if (diferencia !== 0) {
    return {
      ok: false,
      diferencia: deCentavos(diferencia),
      motivo:
        `No cuadra: el saldo inicial (${formato(e.saldoInicial)}) más los movimientos (${formato(deCentavos(suma))}) da ` +
        `${formato(deCentavos(esperado))}, y el extracto dice que el saldo final es ${formato(e.saldoFinal)}: ` +
        `la diferencia es ${formato(deCentavos(diferencia))}. Revisa si falta un movimiento o si algún monto está mal copiado. No se guardó nada.`,
    };
  }

  const porTipo = new Map<TipoDeMovimiento, { movimientos: number; entradas: number; salidas: number }>();
  const avisos: string[] = [];
  for (const m of e.movimientos) {
    const t = porTipo.get(m.tipo) ?? { movimientos: 0, entradas: 0, salidas: 0 };
    t.movimientos++;
    if (m.monto > 0) t.entradas += centavos(m.monto);
    else t.salidas += centavos(-m.monto);
    porTipo.set(m.tipo, t);
    if (m.tipo === "COBRO" && m.monto < 0) avisos.push(`«${m.descripcion}» (${m.fecha}) está como pago de un cliente pero es una salida.`);
    if (m.tipo === "GASTO" && m.monto > 0) avisos.push(`«${m.descripcion}» (${m.fecha}) está como pago nuestro pero es una entrada.`);
  }
  const lista = TIPOS_DE_MOVIMIENTO.flatMap((tipo) => {
    const t = porTipo.get(tipo);
    return t ? [{ tipo, movimientos: t.movimientos, entradas: deCentavos(t.entradas), salidas: deCentavos(t.salidas) }] : [];
  });
  return {
    ok: true,
    entradas: deCentavos(e.movimientos.reduce((n, m) => n + (m.monto > 0 ? centavos(m.monto) : 0), 0)),
    salidas: deCentavos(e.movimientos.reduce((n, m) => n + (m.monto < 0 ? centavos(-m.monto) : 0), 0)),
    porTipo: lista,
    avisos,
  };
}
