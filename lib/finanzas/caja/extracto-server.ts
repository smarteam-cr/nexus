/**
 * lib/finanzas/caja/extracto-server.ts — registrar y leer el extracto de un mes de una cuenta de banco cargada a mano (el
 * BCR), 2026-12-15. Escritor único de `ExtractoDeBanco` y `MovimientoDeExtracto`. SERVER-ONLY.
 *
 * Lo registra una persona con permiso de cargar los saldos de «Caja y pagos» (`tesoreria.write`): hoy, desde el
 * conector de Claude (`finanzas_registrar_extracto_bcr`), con su aprobación. En una transacción:
 *   1. Revisa el extracto (./extracto.ts › revisarExtracto). Si no cuadra al centavo, no guarda NADA y dice la diferencia.
 *   2. Si el mes ya estaba, lo reemplaza solo si se pidió (`reemplazar`): el anterior queda guardado con `reemplazadoEn`.
 *   3. Guarda el extracto y sus movimientos.
 *   4. Guarda el saldo final como el saldo de la cuenta del último día del mes, con el mismo escritor que la pantalla
 *      (./mutaciones-server.ts › guardarSaldo). Ese saldo es el que lee «Dónde está la plata».
 *
 * ⛔ Mercury no: sus movimientos y saldos los trae su copia diaria. Nada de esto toca un cobro, un costo ni una factura.
 */
import "server-only";
import { prisma } from "@/lib/db/prisma";
import { crDateParts } from "@/lib/jobs/time";
import { fmtMontoLibro } from "@/lib/cobranza/montos";
import { guardarSaldo, ErrorDeCaja } from "./mutaciones-server";
import { finDelMesAnterior, revisarExtracto, ultimoDiaDelMes, type ExtractoInput, type SumaPorTipo, type TipoDeMovimiento } from "./extracto";

const dia = (iso: string) => new Date(`${iso}T00:00:00Z`);
const num = (d: { toString(): string } | null | undefined) => (d == null ? null : Number(d.toString()));

export interface ExtractoRegistrado {
  extractoId: string;
  cuenta: string;
  moneda: string;
  periodo: string;
  saldoInicial: number;
  saldoFinal: number;
  movimientos: number;
  entradas: number;
  salidas: number;
  porTipo: SumaPorTipo[];
  /** El saldo final quedó como el saldo de la cuenta de este día. */
  saldoDelDia: string;
  /** Reemplazó un extracto del mismo mes. */
  reemplazo: boolean;
  /** Lo que no frena pero hay que mirar: el saldo inicial no es el que Nexus tenía, un cobro que sale… */
  /** El saldo que había ese último día y que el extracto pisó: el rastro lo guarda (la tabla no tiene historia). */
  saldoAnteriorDelDia: { monto: number; registradoPor: string } | null;
  avisos: string[];
}

/** Registra el extracto. Lanza `ErrorDeCaja` (400/404/409) con el porqué si no se puede: entonces no guardó nada. */
export async function registrarExtracto(input: ExtractoInput, quien: string, origen: "claude" | "pantalla"): Promise<ExtractoRegistrado> {
  const cuenta = await prisma.cuentaDeBanco.findUnique({ where: { id: input.cuentaId }, select: { id: true, nombre: true, moneda: true, origen: true, activa: true } });
  if (!cuenta) throw new ErrorDeCaja("Esa cuenta no existe.", 404);
  if (cuenta.origen === "MERCURY") throw new ErrorDeCaja("Los movimientos y el saldo de Mercury los trae su copia diaria: no se cargan a mano.", 409);
  const formato = (n: number) => fmtMontoLibro(n, cuenta.moneda);
  const hoyISO = crDateParts(new Date()).dateKey;
  const revision = revisarExtracto(input, hoyISO, formato);
  if (!revision.ok) throw new ErrorDeCaja(revision.motivo, 409);

  const avisos = [...revision.avisos];
  // El saldo inicial contra lo que Nexus sabía al cierre del mes anterior (el último saldo cargado hasta ese día).
  const finAnterior = finDelMesAnterior(input.periodo);
  const previo = await prisma.saldoDeCuenta.findFirst({
    where: { cuentaId: cuenta.id, fecha: { lte: dia(finAnterior) } },
    orderBy: { fecha: "desc" },
    select: { fecha: true, monto: true },
  });
  if (previo && Math.round(num(previo.monto)! * 100) !== Math.round(input.saldoInicial * 100)) {
    const cuando = previo.fecha.toISOString().slice(0, 10);
    avisos.push(
      `El saldo inicial del extracto (${formato(input.saldoInicial)}) no es el último saldo que Nexus tenía de esta cuenta ` +
        `(${formato(num(previo.monto)!)} el ${cuando}${cuando === finAnterior ? "" : ", que no es el cierre del mes anterior"}).`,
    );
  }
  const finDelMes = ultimoDiaDelMes(input.periodo);
  const yaHabia = await prisma.saldoDeCuenta.findUnique({
    where: { cuentaId_fecha: { cuentaId: cuenta.id, fecha: dia(finDelMes) } },
    select: { monto: true, registradoPor: true },
  });
  if (yaHabia && Math.round(num(yaHabia.monto)! * 100) !== Math.round(input.saldoFinal * 100)) {
    avisos.push(`El saldo del ${finDelMes} era ${formato(num(yaHabia.monto)!)} (lo cargó ${yaHabia.registradoPor}); ahora es el del extracto.`);
  }

  const r = await prisma.$transaction(async (tx) => {
    /* Un candado por cuenta y mes, hasta el fin de la transacción: dos registros a la vez del mismo mes (un reintento, o
       dos personas) no dejan dos extractos vigentes. El índice del mes no es único. */
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`extracto:${cuenta.id}:${input.periodo}`}))`;
    const vigente = await tx.extractoDeBanco.findFirst({
      where: { cuentaId: cuenta.id, periodo: input.periodo, reemplazadoEn: null },
      orderBy: { createdAt: "desc" },
      select: { id: true, registradoPor: true, createdAt: true },
    });
    if (vigente && !input.reemplazar) {
      throw new ErrorDeCaja(
        `El extracto de ${input.periodo} de ${cuenta.nombre} ya está registrado (lo registró ${vigente.registradoPor} el ` +
          `${crDateParts(vigente.createdAt).dateKey}). Para cambiarlo, pide reemplazarlo: el anterior queda guardado. No se guardó nada.`,
        409,
      );
    }
    if (vigente) {
      /* Solo si sigue vigente: dos registros a la vez no dejan dos vigentes. */
      const n = await tx.extractoDeBanco.updateMany({ where: { id: vigente.id, reemplazadoEn: null }, data: { reemplazadoEn: new Date(), reemplazadoPor: quien } });
      if (n.count === 0) throw new ErrorDeCaja("Otra persona registró ese mes al mismo tiempo. Vuelve a intentarlo.", 409);
    }
    const extracto = await tx.extractoDeBanco.create({
      data: {
        cuentaId: cuenta.id,
        periodo: input.periodo,
        saldoInicial: input.saldoInicial,
        saldoFinal: input.saldoFinal,
        registradoPor: quien,
        origen,
        movimientos: {
          createMany: {
            data: input.movimientos.map((m, i) => ({
              fecha: dia(m.fecha),
              descripcion: m.descripcion,
              referencia: m.referencia,
              monto: m.monto,
              tipo: m.tipo,
              orden: i,
            })),
          },
        },
      },
      select: { id: true },
    });
    /* El saldo que va a pisar, leído DENTRO del candado: el de antes puede haber cambiado mientras se esperaba. */
    const pisado = await tx.saldoDeCuenta.findUnique({
      where: { cuentaId_fecha: { cuentaId: cuenta.id, fecha: dia(finDelMes) } },
      select: { monto: true, registradoPor: true },
    });
    await guardarSaldo(
      {
        cuentaId: cuenta.id,
        fecha: finDelMes,
        monto: input.saldoFinal,
        nota: `Saldo final del extracto de ${input.periodo}${origen === "claude" ? ", registrado desde Claude" : ""}.`,
      },
      quien,
      tx,
    );
    return { extractoId: extracto.id, reemplazo: !!vigente, pisado };
  });

  return {
    extractoId: r.extractoId,
    cuenta: cuenta.nombre,
    moneda: cuenta.moneda,
    periodo: input.periodo,
    saldoInicial: input.saldoInicial,
    saldoFinal: input.saldoFinal,
    movimientos: input.movimientos.length,
    entradas: revision.entradas,
    salidas: revision.salidas,
    porTipo: revision.porTipo,
    saldoDelDia: finDelMes,
    reemplazo: r.reemplazo,
    /** El saldo que había ese último día y que el extracto pisó (para el rastro: la tabla no guarda historia). */
    saldoAnteriorDelDia: r.pisado ? { monto: num(r.pisado.monto)!, registradoPor: r.pisado.registradoPor } : null,
    avisos,
  };
}

export interface MovimientoLeido {
  fecha: string;
  descripcion: string;
  referencia: string | null;
  monto: number;
  tipo: TipoDeMovimiento;
}

/** El extracto vigente de una cuenta y mes, o null. */
export async function leerExtracto(cuentaId: string, periodo: string) {
  const e = await prisma.extractoDeBanco.findFirst({
    where: { cuentaId, periodo, reemplazadoEn: null },
    orderBy: { createdAt: "desc" },
    select: {
      periodo: true,
      saldoInicial: true,
      saldoFinal: true,
      registradoPor: true,
      createdAt: true,
      movimientos: { orderBy: { orden: "asc" }, select: { fecha: true, descripcion: true, referencia: true, monto: true, tipo: true } },
    },
  });
  if (!e) return null;
  return {
    periodo: e.periodo,
    saldoInicial: num(e.saldoInicial)!,
    saldoFinal: num(e.saldoFinal)!,
    registradoPor: e.registradoPor,
    registradoEl: crDateParts(e.createdAt).dateKey,
    movimientos: e.movimientos.map<MovimientoLeido>((m) => ({
      fecha: m.fecha.toISOString().slice(0, 10),
      descripcion: m.descripcion,
      referencia: m.referencia,
      monto: num(m.monto)!,
      tipo: m.tipo as TipoDeMovimiento,
    })),
  };
}
