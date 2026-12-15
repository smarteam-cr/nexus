/**
 * lib/finanzas/fuente-del-facturado.ts — lo facturado y lo cobrado del punto de equilibrio con la fuente en FACTURAS
 * (plan «Finanzas sin diferencias», paso 8, 2026-12-13). PURO: sin Prisma, sin red, sin reloj.
 *
 * Con la decisión `fuente-del-facturado` en FACTURAS (lib/finanzas/decisiones-server.ts), el reporte deja de contar lo
 * facturado y lo cobrado desde las cuotas y los cuenta desde los documentos del año (lib/finanzas/documentos.ts), con
 * la misma regla que la columna «con facturas» del antes y después: lo que Alex revisó es lo que pasa a mostrar.
 *
 *  - Lo FACTURADO: el servicio de cada mes y, si el reporte cuenta el ingreso entero, la licencia.
 *  - Lo COBRADO: lo de cada pago, en su día, con las mismas líneas.
 *  - Lo POR COBRAR: lo que falta de cada factura del año, en el mes de la factura, con la misma parte; vencido con la
 *    regla de Cobranza, la fecha de la factura más los días de crédito de la cuenta (`vencimientoDe`, la calcula quien
 *    llama). La parte de servicio y de licencia es la del antes y después (`partesDeLaFactura`, una sola regla).
 *  - Lo PAGADO SIN FECHA (un pago sin su día, antes de que se copiaran los pagos): no entra en ningún mes; se avisa.
 *
 * Lo que no sale de acá sigue igual: las comisiones de aliados (Comisiones de aliados), lo que no es venta (Ingresos
 * variables), lo programado por facturar (las cuotas sin factura) y lo por cobrar de años anteriores (las cuotas).
 * ⛔ Las comisiones con factura y lo que no es venta de las facturas no entran: ya están en sus propias filas.
 */
import { partesDeLaFactura } from "./antes-y-despues";
import type { DocumentoDelAnio, DocumentosDelAnio } from "./documentos";
import type { IngresoDeMes, MonedaEq } from "./equilibrio";
import { LICENCIAS_CON_FACTURAS, SERVICIO_CON_FACTURAS } from "./claves-con-facturas";

/** Las dos claves del desglose por servicio con las facturas (viven en un módulo sin imports: lo usa el equilibrio). */
export { LICENCIAS_CON_FACTURAS, SERVICIO_CON_FACTURAS };
export const ETIQUETAS_CON_FACTURAS: Record<string, string> = {
  [SERVICIO_CON_FACTURAS]: "Servicio (facturas)",
  [LICENCIAS_CON_FACTURAS]: "Licencias (facturas)",
};

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * El primer año que lee de las facturas: los pagos se copian desde octubre de 2025, así que un año anterior saldría casi
 * sin cobrado (lo pagado antes no tiene su día). Con la decisión en FACTURAS, los años anteriores siguen con las cuotas.
 */
export const PRIMER_ANIO_CON_FACTURAS = 2026;

/** ¿Ya venció la factura? `venceISO`: la fecha de la factura más el crédito de su cuenta. Sin ella, vence el día de la factura. */
export function estaVencida(d: Pick<DocumentoDelAnio, "fechaISO">, venceISO: string | null | undefined, hoyISO: string): boolean {
  return (venceISO ?? d.fechaISO) < hoyISO;
}

/**
 * Lo facturado de un documento que cuenta como venta: el servicio y, si las licencias cuentan, la licencia. Sin las
 * comisiones con factura (son la comisión de aliados) ni lo que no es venta. null: es de otro año o su mes no tiene tasa.
 * La misma regla que las filas FACTURADO del reporte, para que la meta y la rentabilidad den lo mismo (tanda F).
 */
export function facturadoQueCuenta(d: Pick<DocumentoDelAnio, "facturado">, conLicencias: boolean): number | null {
  if (!d.facturado) return null;
  // Sin redondear: la suma de un mes se redondea una sola vez, como en el reporte.
  return d.facturado.servicio + (conLicencias ? d.facturado.licencias : 0);
}

/** Lo que falta cobrar de una factura, repartido en servicio y licencia con la parte que cuenta. */
export function saldoQueCuenta(d: Pick<DocumentoDelAnio, "facturado" | "porCobrar">, conLicencias: boolean): { servicio: number; licencias: number } {
  if (d.porCobrar <= 0) return { servicio: 0, licencias: 0 };
  const p = partesDeLaFactura(d);
  return { servicio: round2(d.porCobrar * p.servicio), licencias: conLicencias ? round2(d.porCobrar * p.licencias) : 0 };
}

/** Lo pagado sin el día del pago, con la misma parte: no entra en lo cobrado (no se le inventa un mes) y se avisa. */
export function pagadoSinFechaQueCuenta(documentos: Pick<DocumentosDelAnio, "documentos">, conLicencias: boolean): number {
  let total = 0;
  for (const d of documentos.documentos) {
    if (d.pagadoSinFecha <= 0) continue;
    const p = partesDeLaFactura(d);
    total += d.pagadoSinFecha * (p.servicio + (conLicencias ? p.licencias : 0));
  }
  return round2(total);
}

/**
 * De lo cobrado, lo que va con el día APROXIMADO (el vencimiento de una factura de Mercury pagada sin ningún día, 15 dic),
 * con la misma parte: sí entra en lo cobrado y se avisa, para que nadie lo lea como un día del banco.
 */
export function cobradoConDiaAproximadoQueCuenta(documentos: Pick<DocumentosDelAnio, "documentos">, conLicencias: boolean): number {
  let total = 0;
  for (const d of documentos.documentos) for (const p of d.conDiaAproximado) total += p.servicio + (conLicencias ? p.licencias : 0);
  return round2(total);
}

/**
 * Las filas de ingreso de las facturas para el motor (`TipoIngresoDeFacturas`), en la moneda de los documentos. Sin
 * ninguna fila de cobro de las cuotas del año: quien las llame no las mezcla (el motor contaría dos veces).
 */
export function ingresosDeLasFacturas(p: {
  documentos: DocumentosDelAnio;
  conLicencias: boolean;
  /** Cuándo vence cada documento con saldo, por id: la fecha de la factura más el crédito de su cuenta (`vencimientoDe`). */
  vencimientos: ReadonlyMap<string, string | null>;
  hoyISO: string;
  /**
   * Las cuentas marcadas incobrables (2026-12-15, lib/cobranza/incobrable-server.ts): el saldo de sus documentos va a la
   * línea aparte (INCOBRABLE) y no a lo por cobrar. Lo facturado no cambia: lo trae FACTURADO.
   */
  incobrables?: ReadonlySet<string>;
}): IngresoDeMes[] {
  const moneda: MonedaEq = p.documentos.moneda;
  const filas: IngresoDeMes[] = [];
  const fila = (periodo: string, tipo: IngresoDeMes["tipo"], monto: number, tipoServicio: string, enPlazo?: boolean) => {
    if (monto === 0) return;
    filas.push({ periodo, tipo, monto: round2(monto), moneda, tipoServicio, ...(enPlazo === undefined ? {} : { enPlazo }) });
  };
  for (const m of p.documentos.meses) {
    fila(m.periodo, "FACTURADO", m.facturado.servicio, SERVICIO_CON_FACTURAS);
    if (p.conLicencias) fila(m.periodo, "FACTURADO", m.facturado.licencias, LICENCIAS_CON_FACTURAS);
    fila(m.periodo, "PAGO", m.cobrado.servicio, SERVICIO_CON_FACTURAS);
    if (p.conLicencias) fila(m.periodo, "PAGO", m.cobrado.licencias, LICENCIAS_CON_FACTURAS);
  }
  for (const d of p.documentos.documentos) {
    const saldo = saldoQueCuenta(d, p.conLicencias);
    if (saldo.servicio === 0 && saldo.licencias === 0) continue;
    const periodo = d.fechaISO.slice(0, 7);
    if (d.cuentaId && p.incobrables?.has(d.cuentaId)) {
      fila(periodo, "INCOBRABLE", saldo.servicio, SERVICIO_CON_FACTURAS);
      fila(periodo, "INCOBRABLE", saldo.licencias, LICENCIAS_CON_FACTURAS);
      continue;
    }
    const enPlazo = !estaVencida(d, p.vencimientos.get(d.id), p.hoyISO);
    fila(periodo, "SALDO", saldo.servicio, SERVICIO_CON_FACTURAS, enPlazo);
    fila(periodo, "SALDO", saldo.licencias, LICENCIAS_CON_FACTURAS, enPlazo);
  }
  return filas;
}
