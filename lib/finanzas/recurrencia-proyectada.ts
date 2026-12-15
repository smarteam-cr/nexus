/**
 * lib/finanzas/recurrencia-proyectada.ts — la recurrencia que el plan ya dice y que el motor todavía no cargó como cuota
 * (2026-12-11, revisión de Finanzas con Marco y Alex, cambio 2). PURO: sin Prisma, sin red, sin reloj.
 *
 * ── POR QUÉ ─────────────────────────────────────────────────────────────────────
 * La línea «Por facturar» del punto de equilibrio son las cuotas cargadas sin factura (`FilaMes.pendienteFacturar`).
 * Una suscripción el motor la carga solo hasta hoy + `HORIZONTE_SUSCRIPCION_MESES` (3): lo que se va a facturar en el
 * mes 4, 5… de un contrato recurrente ya vendido no estaba en ninguna línea, y la recurrencia es lo que más importa para
 * el año que viene.
 *
 * ── QUÉ CUENTA ──────────────────────────────────────────────────────────────────
 * Solo los servicios ACTIVOS con plan SUSCRIPCION: es la única plantilla que el motor corta por horizonte (PAREJO,
 * ENTRADA_Y_RESTO y PERSONALIZADO se cargan enteras). Desde la cuota que sigue a la última cargada, hasta el fin del
 * contrato (`finDelContrato`: el fin que dice el contrato, o el inicio + la duración; sin ninguno de los dos, hasta el
 * último mes pedido) y nunca antes del mes en curso. Con el mismo cálculo de fecha que el motor (`materializeCobros`),
 * para que el mes de la proyección sea el mismo en que después va a nacer la cuota.
 *
 * ⚠ No escribe nada ni se suma a lo programado del reporte: es una proyección y viaja aparte
 * (`ReporteAnualDTO.recurrenciaProyectada`). La pantalla la suma a la línea y la nombra en su lectura.
 */
import { materializeCobros } from "@/lib/cobranza/engine";
import { finDelContrato } from "@/lib/cobranza/contratos";

export interface SuscripcionParaProyectar {
  montoMensual: number;
  moneda: "CRC" | "USD";
  /** AAAA-MM-DD. Sin inicio no hay cuotas (el motor tampoco las carga). */
  fechaInicioFacturacion: string | null;
  duracionMeses: number | null;
  /** AAAA-MM-DD, el fin escrito en el contrato. */
  contratoFin: string | null;
  diaCobroAncla: number | null;
  /** El numCuota más alto ya cargado (`ultimaCuotaCargada`). null = ninguna. */
  ultimaCuotaCargada: number | null;
  /** Desde qué mes genera cuotas la suscripción (`PlanDePago.desdePeriodo`, tanda 3.2). Ausente = desde el inicio. */
  desdePeriodo?: string | null;
}

export interface CuotaProyectada {
  periodo: string;
  monto: number;
  moneda: "CRC" | "USD";
}

const mesesEntre = (a: string, b: string) => (Number(b.slice(0, 4)) - Number(a.slice(0, 4))) * 12 + (Number(b.slice(5, 7)) - Number(a.slice(5, 7)));

/**
 * Las cuotas que faltan cargar de cada suscripción, mes por mes, hasta `hastaPeriodo` (incluido). `hoyISO` decide el
 * mes desde el que se proyecta: lo que ya pasó sin cuota no es «por facturar», es otra pregunta (la cuenta sin cuotas).
 */
export function recurrenciaProyectada(
  suscripciones: readonly SuscripcionParaProyectar[],
  opciones: { hoyISO: string; hastaPeriodo: string },
): CuotaProyectada[] {
  const mesHoy = opciones.hoyISO.slice(0, 7);
  const out: CuotaProyectada[] = [];
  for (const s of suscripciones) {
    if (!s.fechaInicioFacturacion || !(s.montoMensual > 0)) continue;
    const fin = finDelContrato({ fechaInicioFacturacion: s.fechaInicioFacturacion, duracionMeses: s.duracionMeses, contratoFin: s.contratoFin });
    // El horizonte que hace llegar la expansión hasta el último mes pedido.
    const horizonte = Math.max(0, mesesEntre(mesHoy, opciones.hastaPeriodo)) + 1;
    const drafts = materializeCobros(
      { id: "proyeccion", montoTotal: s.montoMensual, moneda: s.moneda, fechaInicioFacturacion: s.fechaInicioFacturacion, duracionMeses: s.duracionMeses, diaCobroAncla: s.diaCobroAncla },
      { template: "SUSCRIPCION", numCuotas: null, cuotas: [], ...(s.desdePeriodo ? { desdePeriodo: s.desdePeriodo } : {}) },
      { todayISO: opciones.hoyISO, horizonMeses: horizonte, ultimaCuotaCargada: s.ultimaCuotaCargada },
    );
    for (const d of drafts) {
      if (s.ultimaCuotaCargada !== null && d.numCuota <= s.ultimaCuotaCargada) continue;
      if (d.periodo < mesHoy || d.periodo > opciones.hastaPeriodo) continue;
      // El fin del contrato es el día en que deja de regir: la cuota de ese día ya no se cobra.
      if (fin && d.fechaProgramadaISO >= fin) continue;
      out.push({ periodo: d.periodo, monto: d.monto, moneda: s.moneda });
    }
  }
  return out;
}

/**
 * «Por facturar» de un mes con la recurrencia proyectada sumada: UNA sola cuenta para todo lo que lo lee (el gráfico,
 * la tabla mes a mes, el detalle del mes, lo que viene, de la venta a la caja, la meta del año y la lectura de
 * Rentabilidad). La parte sumada queda en `recurrenciaProyectada` del mes, para nombrarla y para el desglose de la meta.
 * Idempotente: un mes que ya la tiene no la suma dos veces. Devuelve el mismo objeto si no hay nada que sumar.
 */
export function conRecurrenciaProyectada<M extends { periodo: string; pendienteFacturar: number; recurrenciaProyectada?: number }>(
  m: M,
  proyectada: Readonly<Record<string, number>> | undefined,
): M {
  const extra = proyectada?.[m.periodo] ?? 0;
  if (extra <= 0 || m.recurrenciaProyectada !== undefined) return m;
  return { ...m, pendienteFacturar: Math.round((m.pendienteFacturar + extra) * 100) / 100, recurrenciaProyectada: extra };
}

type ReporteConMeses = {
  meses: Array<{ periodo: string; pendienteFacturar: number; recurrenciaProyectada?: number }>;
  recurrenciaProyectada?: Record<string, number>;
  indicadores?: { pendienteFacturarTotal: number };
};

/**
 * El reporte con «Por facturar» de cada mes ya sumado, y el total del año (`indicadores.pendienteFacturarTotal`) con él.
 * Se aplica UNA vez donde se lee el reporte: la página del punto de equilibrio, la meta y la lectura de Rentabilidad.
 */
export function reporteConRecurrenciaProyectada<R extends ReporteConMeses>(r: R): R {
  if (!r.recurrenciaProyectada) return r;
  let sumado = 0;
  const meses = r.meses.map((m) => {
    const n = conRecurrenciaProyectada(m, r.recurrenciaProyectada);
    if (n !== m) sumado += n.recurrenciaProyectada ?? 0;
    return n;
  });
  if (sumado === 0) return r;
  return {
    ...r,
    meses,
    ...(r.indicadores ? { indicadores: { ...r.indicadores, pendienteFacturarTotal: Math.round((r.indicadores.pendienteFacturarTotal + sumado) * 100) / 100 } } : {}),
  };
}
