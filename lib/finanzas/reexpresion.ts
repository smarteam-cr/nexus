/**
 * lib/finanzas/reexpresion.ts — la reexpresión de un mes cerrado con la fuente nueva (plan «Finanzas sin diferencias»,
 * punto 8 y paso 7, 2026-12-13). Puro.
 *
 * El cambio de fuente mueve todos los meses cerrados. En vez de moverlos en silencio, en el cierre de cada mes aparece el
 * número con la fuente nueva, la lista de lo que lo mueve (las cinco piezas del antes y después) y «Reexpresar con la
 * fuente nueva». Alex confirma con un clic y queda guardado quién, cuándo, el motivo, los números de antes y de después
 * y una huella hecha con documentos (`ReexpresionDelMes`).
 *
 * ⛔ `CierreMes.numeros` no se toca nunca: la reexpresión va al lado.
 * ⚠ «Cambió después del cierre» sigue comparando contra el cierre hasta el cambio de fuente (paso 8): hoy lo facturado
 * sale de las cuotas y su huella también. Desde el cambio, compara contra la reexpresión (`cambioDespuesDeLaReexpresion`).
 */
import { cambioDespuesDelCierre, type HuellaDelMes, type NumerosDelCierre } from "./cierre";
import type { DocumentoDelAnio } from "./documentos";
import type { LineaDelDetalle, MesAntesYDespues, Pieza } from "./antes-y-despues";

export const MOTIVO_DE_LA_REEXPRESION = "Cambio de fuente: facturas";
/** Hasta cuánto (en dólares) puede moverse un número entre que se vio y el clic sin que haga falta volver a mirarlo. */
export const TOLERANCIA_DEL_CLIC = 0.5;

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * La huella del mes con documentos: los gastos como hasta hoy, y las facturas por moneda y clase, por su neto (una
 * factura nueva, una anulada o una clase confirmada distinta marcan el mes). En centavos al sumar, como `huellasPorMes`.
 */
export function huellaConDocumentos(periodo: string, documentos: readonly Pick<DocumentoDelAnio, "fechaISO" | "moneda" | "clase" | "neto">[], gastos: Record<string, number>): HuellaDelMes {
  const facturas = new Map<string, number>();
  for (const d of documentos) {
    if (d.fechaISO.slice(0, 7) !== periodo) continue;
    const k = `${d.moneda}·${d.clase}`;
    facturas.set(k, (facturas.get(k) ?? 0) + Math.round(d.neto * 100));
  }
  return { gastos: { ...gastos }, facturas: Object.fromEntries([...facturas].sort(([a], [b]) => a.localeCompare(b)).map(([k, c]) => [k, c / 100])) };
}

export type NumerosReexpresados = { facturado: number; cobrado: number };

/** Lo que se guarda en `ReexpresionDelMes.despues`: los números y las piezas que los explican. */
export type DespuesDeLaReexpresion = NumerosReexpresados & { pagadoSinFecha: number; piezas: Record<Pieza, number> };

export interface ReexpresionGuardada {
  antes: NumerosReexpresados;
  despues: DespuesDeLaReexpresion;
  huella: HuellaDelMes;
  por: string;
  /** ISO. */
  en: string;
}

export interface VistaDeLaReexpresion {
  periodo: string;
  /** Lo que se guardó al cerrar. */
  alCerrar: NumerosReexpresados;
  /** Lo que muestra hoy el punto de equilibrio (las cuotas). */
  hoy: NumerosReexpresados;
  /** Con la fuente nueva. */
  conFacturas: NumerosReexpresados & { pagadoSinFecha: number };
  /** La fuente nueva contra el cierre. */
  contraElCierre: NumerosReexpresados;
  piezas: Record<Pieza, number>;
  detalle: Record<Pieza, LineaDelDetalle[]>;
  huella: HuellaDelMes;
  /** La última reexpresión confirmada, y si el mes cambió desde ella. */
  confirmada: (ReexpresionGuardada & { cambioDesde: boolean }) | null;
  /** Lo confirmado es lo de hoy: no hay nada nuevo que confirmar. */
  alDia: boolean;
  /**
   * Por qué todavía no se puede confirmar (null: se puede). Hoy, uno: la copia de los pagos no terminó su primera carga y
   * lo cobrado con facturas saldría en cero (lo encontró la revisión del 13 dic).
   */
  noSePuede: string | null;
}

/** Desde el cambio de fuente: ¿el mes cambió después de su reexpresión? Compara las huellas, como el cierre. */
export function cambioDespuesDeLaReexpresion(guardada: Pick<ReexpresionGuardada, "huella">, hoy: HuellaDelMes): boolean {
  return cambioDespuesDelCierre({ moneda: "USD", egresos: 0, facturado: 0, cobrado: 0, ingresosTotales: 0, huella: guardada.huella }, hoy) === true;
}

/** Lo que se ve en el cierre de un mes cerrado. */
export function vistaDeLaReexpresion(e: {
  periodo: string;
  numeros: Pick<NumerosDelCierre, "facturado" | "cobrado">;
  mes: MesAntesYDespues;
  huella: HuellaDelMes;
  ultima: ReexpresionGuardada | null;
  /** La copia de los pagos de Odoo y la de Mercury terminaron bien al menos una vez. */
  pagosCopiados: boolean;
}): VistaDeLaReexpresion {
  const conFacturas = { facturado: e.mes.facturado.conFacturas, cobrado: e.mes.cobrado.conFacturas, pagadoSinFecha: e.mes.cobrado.pagadoSinFecha };
  const confirmada = e.ultima ? { ...e.ultima, cambioDesde: cambioDespuesDeLaReexpresion(e.ultima, e.huella) } : null;
  const igual = (a: number, b: number) => Math.abs(a - b) <= TOLERANCIA_DEL_CLIC;
  return {
    periodo: e.periodo,
    alCerrar: { facturado: round2(e.numeros.facturado), cobrado: round2(e.numeros.cobrado) },
    hoy: { facturado: e.mes.facturado.hoy, cobrado: e.mes.cobrado.hoy },
    conFacturas,
    contraElCierre: { facturado: round2(conFacturas.facturado - e.numeros.facturado), cobrado: round2(conFacturas.cobrado - e.numeros.cobrado) },
    piezas: e.mes.facturado.piezas,
    detalle: e.mes.facturado.detalle,
    huella: e.huella,
    confirmada,
    alDia:
      !!confirmada &&
      !confirmada.cambioDesde &&
      igual(confirmada.despues.facturado, conFacturas.facturado) &&
      igual(confirmada.despues.cobrado, conFacturas.cobrado),
    noSePuede: e.pagosCopiados
      ? null
      : "Todavía no: la copia de los pagos de Odoo y Mercury no terminó su primera carga, y lo cobrado con facturas saldría en cero.",
  };
}

/** Lo que se guarda al confirmar: siempre lo recalculado en el servidor, nunca lo que mandó la pantalla. */
export function filaDeLaReexpresion(v: VistaDeLaReexpresion): { antes: NumerosReexpresados; despues: DespuesDeLaReexpresion; huella: HuellaDelMes } {
  return {
    antes: v.alCerrar,
    despues: { facturado: v.conFacturas.facturado, cobrado: v.conFacturas.cobrado, pagadoSinFecha: v.conFacturas.pagadoSinFecha, piezas: v.piezas },
    huella: v.huella,
  };
}

/** ¿Lo que vio la persona sigue siendo lo de ahora? Si no, el clic no se guarda (409). */
export function sigueIgual(visto: NumerosReexpresados, v: VistaDeLaReexpresion): boolean {
  return Math.abs(visto.facturado - v.conFacturas.facturado) <= TOLERANCIA_DEL_CLIC && Math.abs(visto.cobrado - v.conFacturas.cobrado) <= TOLERANCIA_DEL_CLIC;
}
