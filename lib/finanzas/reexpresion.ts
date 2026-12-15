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
 * ⚠ «Cambió después del cierre» compara contra la reexpresión solo con la fuente en FACTURAS (paso 8,
 * `cambioDelMesCerrado`): con las cuotas, los números que se ven son los de las cuotas y se compara contra el cierre.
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
export function huellaConDocumentos(
  periodo: string,
  documentos: readonly Pick<DocumentoDelAnio, "fechaISO" | "moneda" | "clase" | "neto">[],
  gastos: Record<string, number>,
  /** Las comisiones de aliados confirmadas del mes, por moneda (2026-12-13): confirmar una cambia el mes, como con las cuotas. */
  comisiones?: Readonly<Record<string, number>>,
): HuellaDelMes {
  const facturas = new Map<string, number>();
  for (const d of documentos) {
    if (d.fechaISO.slice(0, 7) !== periodo) continue;
    const k = `${d.moneda}·${d.clase}`;
    facturas.set(k, (facturas.get(k) ?? 0) + Math.round(d.neto * 100));
  }
  /* Con las comisiones, las dos monedas van siempre, en cero si no hay: es la marca de una huella que las cuenta. Una
     guardada antes (sin la marca) no se compara por ellas (`sinComisionesSiEsVieja`). */
  if (comisiones) {
    for (const moneda of new Set(["USD", "CRC", ...Object.keys(comisiones)])) {
      facturas.set(`${moneda}${SUFIJO_ALIADOS}`, Math.round((comisiones[moneda] ?? 0) * 100));
    }
  }
  return { gastos: { ...gastos }, facturas: Object.fromEntries([...facturas].sort(([a], [b]) => a.localeCompare(b)).map(([k, c]) => [k, c / 100])) };
}

export type NumerosReexpresados = { facturado: number; cobrado: number };

/** Lo que se guarda en `ReexpresionDelMes.despues`: los números y las piezas que los explican. */
/** `conDiaAproximado` (15 dic): de lo cobrado, lo que va en el vencimiento de la factura. Las de antes no lo traen. */
export type DespuesDeLaReexpresion = NumerosReexpresados & { pagadoSinFecha: number; conDiaAproximado?: number; piezas: Record<Pieza, number> };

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
  conFacturas: NumerosReexpresados & { pagadoSinFecha: number; conDiaAproximado: number };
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
  return (
    cambioDespuesDelCierre(
      { moneda: "USD", egresos: 0, facturado: 0, cobrado: 0, ingresosTotales: 0, huella: guardada.huella },
      sinComisionesSiEsVieja(guardada.huella, hoy),
    ) === true
  );
}

const SUFIJO_ALIADOS = "·ALIADOS";

/**
 * Una huella con documentos guardada antes del 2026-12-13 no contaba las comisiones de aliados: contra ella, la de hoy
 * se compara sin ellas (si no, todo mes con una comisión saldría «cambió» sin que nada cambiara).
 */
export function sinComisionesSiEsVieja(guardada: HuellaDelMes, hoy: HuellaDelMes): HuellaDelMes {
  if (Object.keys(guardada.facturas).some((k) => k.endsWith(SUFIJO_ALIADOS))) return hoy;
  return { gastos: hoy.gastos, facturas: Object.fromEntries(Object.entries(hoy.facturas).filter(([k]) => !k.endsWith(SUFIJO_ALIADOS))) };
}

/**
 * ¿Cambió un mes cerrado? (lo que dice el punto de equilibrio junto al mes, 2026-12-13). Con la fuente en FACTURAS,
 * contra la última reexpresión si es posterior al cierre (con la huella de los documentos, que es la que ella guardó).
 * Si no, contra el cierre, con la huella de la fuente con la que se cerró: un mes cerrado con las facturas se compara con
 * las facturas aunque después se vuelva a las cuotas, y al revés. Con las cuotas la reexpresión no manda: los números que
 * se ven son los de las cuotas, y un cambio en una cuota tiene que avisar. null: un cierre sin huella (anterior al
 * 2026-10-06) y sin reexpresión que mande.
 */
export function cambioDelMesCerrado(e: {
  guardados: NumerosDelCierre | null;
  cerradoEn: Date | string | null;
  /** La fuente con la que se arma el reporte que se mira. */
  fuente: "CUOTAS" | "FACTURAS";
  reexpresion: { huella: HuellaDelMes; en: string } | null;
  huellaDeCuotas: HuellaDelMes | undefined;
  /** undefined: los documentos no se cargaron (no hizo falta). */
  huellaDeDocumentos: HuellaDelMes | undefined;
}): boolean | null {
  const vacia: HuellaDelMes = { gastos: {}, facturas: {} };
  const cerrado = e.cerradoEn ? new Date(e.cerradoEn).toISOString() : "";
  if (e.fuente === "FACTURAS" && e.reexpresion && e.reexpresion.en >= cerrado) return cambioDespuesDeLaReexpresion(e.reexpresion, e.huellaDeDocumentos ?? vacia);
  if (!e.guardados) return null;
  if (e.guardados.fuente === "FACTURAS") {
    const hoy = e.huellaDeDocumentos ?? vacia;
    return cambioDespuesDelCierre(e.guardados, e.guardados.huella ? sinComisionesSiEsVieja(e.guardados.huella, hoy) : hoy);
  }
  return cambioDespuesDelCierre(e.guardados, e.huellaDeCuotas);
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
  const conFacturas = {
    facturado: e.mes.facturado.conFacturas,
    cobrado: e.mes.cobrado.conFacturas,
    pagadoSinFecha: e.mes.cobrado.pagadoSinFecha,
    conDiaAproximado: e.mes.cobrado.conDiaAproximado,
  };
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
    despues: {
      facturado: v.conFacturas.facturado,
      cobrado: v.conFacturas.cobrado,
      pagadoSinFecha: v.conFacturas.pagadoSinFecha,
      conDiaAproximado: v.conFacturas.conDiaAproximado,
      piezas: v.piezas,
    },
    huella: v.huella,
  };
}

/** ¿Lo que vio la persona sigue siendo lo de ahora? Si no, el clic no se guarda (409). */
export function sigueIgual(visto: NumerosReexpresados, v: VistaDeLaReexpresion): boolean {
  return Math.abs(visto.facturado - v.conFacturas.facturado) <= TOLERANCIA_DEL_CLIC && Math.abs(visto.cobrado - v.conFacturas.cobrado) <= TOLERANCIA_DEL_CLIC;
}
