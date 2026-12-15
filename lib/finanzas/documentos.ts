/**
 * lib/finanzas/documentos.ts — los documentos del año: lo facturado, lo cobrado y lo que falta, por mes, de las facturas
 * de Odoo y de Mercury (plan «Finanzas sin diferencias», paso 5, 2026-12-13). PURO: sin Prisma, sin red, sin reloj.
 *
 * Es LA función que lee facturas para el reporte, la meta, la huella, la rentabilidad y el Excel. Hasta el paso 8 del
 * plan (el clic de Alex que cambia la fuente) nadie la usa para mostrar nada: lo facturado y lo cobrado siguen saliendo
 * de las cuotas. La carga vive en documentos-server.ts.
 *
 * Las reglas (plan, puntos 2, 3 y 5):
 *  - Lo FACTURADO va en el mes de la factura, sin IVA, con las notas de crédito restando en su mes y en la línea de su
 *    clase (`clasificarFactura`). Una anulada con su nota en el mismo mes da cero.
 *  - Lo COBRADO va en el día de cada pago (`PagoDeFactura`): un pago en dos partes cuenta en dos meses, y una factura de
 *    2025 pagada en 2026 es cobrado de 2026. Sin IVA: lo aplicado por la proporción neto/total de su factura. Solo un
 *    pago vigente de una factura de venta es cobrado (`porQueNoEsCobrado`).
 *  - Lo que la fuente da por pagado y no tiene pago guardado es PAGADO SIN FECHA, en el mes de su factura: no se le
 *    inventa un mes.
 *  - Un pago con el día APROXIMADO (una factura de Mercury pagada sin ningún día: su vencimiento, 15 dic) es cobrado en
 *    ese día y además se cuenta aparte (`cobradoConDiaAproximado`), para decirlo donde se muestra lo cobrado.
 *  - Las comisiones con factura salen en su línea para que lo facturado cuadre con Odoo, pero son la misma plata que la
 *    comisión cargada en Comisiones de aliados: ⛔ quien arme el reporte NO las suma a esas comisiones.
 *  - Las de colones se pasan a la moneda del reporte con la tasa de su mes (`convertir`, el único punto). Sin tasa, el
 *    monto no se suma y se cuenta en `sinTasa`.
 */
import { convertir, type MonedaEq, type TasaDeMes } from "./equilibrio";
import { LINEAS_EN_CERO, repartirEnLineas, type ClaseDeFactura, type Clasificacion, type FuenteDeFactura, type LineasDeVenta } from "./clase-de-factura";

/** Una factura o nota de crédito de venta, ya clasificada. */
export interface DocumentoDeVenta {
  fuente: FuenteDeFactura;
  /** `FacturaOdoo.id` o `FacturaMercury.id`. */
  id: string;
  numero: string;
  cliente: string;
  cuentaId: string | null;
  esNota: boolean;
  /** La fecha de la factura, `YYYY-MM-DD`. */
  fechaISO: string;
  moneda: string;
  /** Sin IVA y con signo: una nota de crédito en negativo. */
  neto: number;
  /** Con IVA y con signo. Sirve para pasar a sin IVA lo que se le aplicó (un pago de Odoo trae el IVA). */
  total: number;
  /** Lo que la fuente da por cobrar, sin IVA (≥ 0). */
  porCobrar: number;
  /** Lo que la fuente da por pagado, sin IVA (≥ 0). */
  pagado: number;
  /** Odoo `in_payment`: pagada y sin conciliar con el banco. */
  sinConciliar: boolean;
  clasificacion: Pick<Clasificacion, "clase" | "parteDeServicio" | "porque" | "motivoNoEsVenta" | "confirmada">;
}

/** Un pago guardado de un documento (`PagoDeFactura`). */
export interface PagoDeUnDocumento {
  documentoId: string;
  fechaISO: string;
  /** Lo aplicado a la factura, en su moneda. En Odoo, con IVA. */
  monto: number;
  tipo: string;
  estadoEspejo: string;
  /** El día es el vencimiento de la factura y no un día del pago (`ORIGEN_APROXIMADO`, Mercury sin ningún día). */
  aproximado?: boolean;
}

export type PorQueNoEsCobrado = "DESHECHO" | "NO_ES_UN_PAGO" | "EN_CERO" | "ENTRE_SOCIEDADES" | "NO_ES_VENTA";

/**
 * Por qué un pago guardado NO es cobrado, o null si lo es (regla 1 del plan: un pago cuenta como cobrado solo si paga
 * una factura de venta). Lo que saldó una nota de crédito y un pago que la fuente deshizo no cuentan. El pago de una
 * factura que no es venta (entre sociedades, en cero o así confirmada) se guarda y no cuenta.
 */
export function porQueNoEsCobrado(
  pago: Pick<PagoDeUnDocumento, "tipo" | "estadoEspejo">,
  c: Pick<Clasificacion, "clase" | "motivoNoEsVenta">,
): PorQueNoEsCobrado | null {
  if (pago.estadoEspejo !== "VIGENTE") return "DESHECHO";
  if (pago.tipo !== "PAGO") return "NO_ES_UN_PAGO";
  if (c.clase === "NO_ES_VENTA") return c.motivoNoEsVenta === "EN_CERO" || c.motivoNoEsVenta === "ENTRE_SOCIEDADES" ? c.motivoNoEsVenta : "NO_ES_VENTA";
  return null;
}

/** Lo cobrado de un mes, por línea. Lo que no es venta nunca es cobrado. */
export type LineasCobradas = Omit<LineasDeVenta, "noEsVenta">;

export interface MesDeDocumentos {
  /** `YYYY-MM`. */
  periodo: string;
  /** Por mes de la factura. */
  facturado: LineasDeVenta;
  /** De `facturado.servicio`, lo que está por confirmar (cuenta como servicio mientras nadie confirme). */
  porConfirmar: number;
  /** Por día del pago. */
  cobrado: LineasCobradas;
  /** De lo cobrado del mes, lo de facturas pagadas y sin conciliar con el banco (Odoo `in_payment`). */
  pagadoSinConciliar: number;
  /** Lo que falta cobrar de las facturas de venta de este mes, como lo da hoy la fuente. */
  porCobrar: number;
  /** Lo que la fuente da por pagado en las facturas de venta de este mes y no tiene un pago con su día. */
  pagadoSinFecha: number;
  /** Pagos del mes que se guardan y no son cobrado: los de facturas que no son venta. */
  pagosQueNoSonCobrado: number;
  /** De `cobrado`, lo que va en un día aproximado (el vencimiento de la factura), por línea. */
  cobradoConDiaAproximado: LineasCobradas;
}

/** Un documento del año, con lo que suma (en la moneda del reporte). */
export interface DocumentoDelAnio {
  fuente: FuenteDeFactura;
  id: string;
  numero: string;
  cliente: string;
  cuentaId: string | null;
  esNota: boolean;
  fechaISO: string;
  moneda: string;
  /** En la moneda de la factura. */
  neto: number;
  clase: ClaseDeFactura;
  porque: string;
  confirmada: boolean;
  /** null = es de otro año (está por sus pagos de este año) o su mes no tiene tasa. */
  facturado: LineasDeVenta | null;
  /** Lo cobrado en el año (las tres líneas juntas). */
  cobradoEnElAnio: number;
  porCobrar: number;
  pagadoSinFecha: number;
  /** Lo cobrado en el año con el día aproximado (el vencimiento), por mes del pago: servicio y licencia. */
  conDiaAproximado: Array<{ periodo: string; servicio: number; licencias: number }>;
}

export interface DocumentosDelAnio {
  anio: number;
  moneda: MonedaEq;
  meses: MesDeDocumentos[];
  total: Omit<MesDeDocumentos, "periodo">;
  documentos: DocumentoDelAnio[];
  /** Montos que no se sumaron por falta de tasa de su mes (o por una moneda que no es USD ni CRC). */
  sinTasa: number;
}

const round2 = (n: number) => Math.round(n * 100) / 100;
const CENTAVO = 0.005;

function enCero(): Omit<MesDeDocumentos, "periodo"> {
  return {
    facturado: { ...LINEAS_EN_CERO },
    porConfirmar: 0,
    cobrado: { servicio: 0, licencias: 0, comisiones: 0 },
    pagadoSinConciliar: 0,
    porCobrar: 0,
    pagadoSinFecha: 0,
    pagosQueNoSonCobrado: 0,
    cobradoConDiaAproximado: { servicio: 0, licencias: 0, comisiones: 0 },
  };
}

const mesVacio = (periodo: string): MesDeDocumentos => ({ periodo, ...enCero() });

function sumarLineas<T extends object>(a: T, b: T): void {
  for (const k of Object.keys(b) as (keyof T)[]) (a[k] as number) += b[k] as number;
}

function redondear(m: Omit<MesDeDocumentos, "periodo">): void {
  for (const k of Object.keys(m.facturado) as (keyof LineasDeVenta)[]) m.facturado[k] = round2(m.facturado[k]);
  for (const k of Object.keys(m.cobrado) as (keyof LineasCobradas)[]) m.cobrado[k] = round2(m.cobrado[k]);
  for (const k of Object.keys(m.cobradoConDiaAproximado) as (keyof LineasCobradas)[]) m.cobradoConDiaAproximado[k] = round2(m.cobradoConDiaAproximado[k]);
  m.porConfirmar = round2(m.porConfirmar);
  m.pagadoSinConciliar = round2(m.pagadoSinConciliar);
  m.porCobrar = round2(m.porCobrar);
  m.pagadoSinFecha = round2(m.pagadoSinFecha);
  m.pagosQueNoSonCobrado = round2(m.pagosQueNoSonCobrado);
}

/** Lo aplicado a un documento, sin IVA: por la proporción neto/total de la factura. */
export function sinIva(d: Pick<DocumentoDeVenta, "neto" | "total">, monto: number): number {
  if (d.total === 0) return 0;
  return monto * Math.abs(d.neto / d.total);
}

/** Los documentos de un año, por mes. Ver las reglas en la cabecera. */
export function armarDocumentosDelAnio(p: {
  anio: number;
  moneda: MonedaEq;
  documentos: readonly DocumentoDeVenta[];
  pagos: readonly PagoDeUnDocumento[];
  tasas: ReadonlyMap<string, TasaDeMes>;
}): DocumentosDelAnio {
  const prefijo = `${p.anio}-`;
  const meses = Array.from({ length: 12 }, (_, i) => mesVacio(`${p.anio}-${String(i + 1).padStart(2, "0")}`));
  const delMes = (periodo: string) => meses[Number(periodo.slice(5, 7)) - 1];
  let sinTasa = 0;
  const aMoneda = (monto: number, moneda: string, periodo: string): number | null => {
    if (moneda !== "USD" && moneda !== "CRC") return null;
    return convertir(monto, moneda, p.moneda, p.tasas.get(periodo) ?? null)?.monto ?? null;
  };

  const pagosDe = new Map<string, PagoDeUnDocumento[]>();
  for (const pago of p.pagos) {
    const lista = pagosDe.get(pago.documentoId);
    if (lista) lista.push(pago);
    else pagosDe.set(pago.documentoId, [pago]);
  }

  const documentos: DocumentoDelAnio[] = [];
  for (const d of p.documentos) {
    const c = d.clasificacion;
    const periodo = d.fechaISO.slice(0, 7);
    const delAnio = d.fechaISO.startsWith(prefijo);
    const pagos = pagosDe.get(d.id) ?? [];
    const salida: DocumentoDelAnio = {
      fuente: d.fuente,
      id: d.id,
      numero: d.numero,
      cliente: d.cliente,
      cuentaId: d.cuentaId,
      esNota: d.esNota,
      fechaISO: d.fechaISO,
      moneda: d.moneda,
      neto: d.neto,
      clase: c.clase,
      porque: c.porque,
      confirmada: c.confirmada !== null,
      facturado: null,
      cobradoEnElAnio: 0,
      porCobrar: 0,
      pagadoSinFecha: 0,
      conDiaAproximado: [],
    };

    if (delAnio) {
      const m = delMes(periodo);
      const neto = aMoneda(d.neto, d.moneda, periodo);
      if (neto === null) sinTasa++;
      else {
        const lineas = repartirEnLineas(c, neto);
        sumarLineas(m.facturado, lineas);
        salida.facturado = lineas;
        if (c.clase === "POR_CONFIRMAR") m.porConfirmar += neto;
      }
      if (c.clase !== "NO_ES_VENTA") {
        // Lo que tiene un pago guardado (con su día) cubre lo pagado; lo que sobra no tiene fecha.
        const cubierto = pagos.filter((x) => x.estadoEspejo === "VIGENTE").reduce((s, x) => s + sinIva(d, x.monto), 0);
        const sinFecha = d.pagado - cubierto > CENTAVO ? d.pagado - cubierto : 0;
        for (const [monto, campo] of [
          [d.porCobrar, "porCobrar"],
          [sinFecha, "pagadoSinFecha"],
        ] as const) {
          if (monto <= CENTAVO) continue;
          const v = aMoneda(monto, d.moneda, periodo);
          if (v === null) sinTasa++;
          else {
            m[campo] += v;
            salida[campo] = round2(v);
          }
        }
      }
    }

    for (const pago of pagos) {
      if (!pago.fechaISO.startsWith(prefijo)) continue;
      const motivo = porQueNoEsCobrado(pago, c);
      if (motivo === "DESHECHO" || motivo === "NO_ES_UN_PAGO") continue;
      const periodoDelPago = pago.fechaISO.slice(0, 7);
      const v = aMoneda(sinIva(d, pago.monto), d.moneda, periodoDelPago);
      if (v === null) {
        sinTasa++;
        continue;
      }
      const m = delMes(periodoDelPago);
      if (motivo) {
        m.pagosQueNoSonCobrado += v;
        continue;
      }
      const { servicio, licencias, comisiones } = repartirEnLineas(c, v);
      sumarLineas(m.cobrado, { servicio, licencias, comisiones });
      if (pago.aproximado) {
        sumarLineas(m.cobradoConDiaAproximado, { servicio, licencias, comisiones });
        salida.conDiaAproximado.push({ periodo: periodoDelPago, servicio: round2(servicio), licencias: round2(licencias) });
      }
      if (d.sinConciliar) m.pagadoSinConciliar += v;
      salida.cobradoEnElAnio = round2(salida.cobradoEnElAnio + v);
    }

    if (delAnio || salida.cobradoEnElAnio !== 0) documentos.push(salida);
  }

  const total = enCero();
  for (const m of meses) {
    redondear(m);
    sumarLineas(total.facturado, m.facturado);
    sumarLineas(total.cobrado, m.cobrado);
    sumarLineas(total.cobradoConDiaAproximado, m.cobradoConDiaAproximado);
    total.porConfirmar += m.porConfirmar;
    total.pagadoSinConciliar += m.pagadoSinConciliar;
    total.porCobrar += m.porCobrar;
    total.pagadoSinFecha += m.pagadoSinFecha;
    total.pagosQueNoSonCobrado += m.pagosQueNoSonCobrado;
  }
  redondear(total);
  documentos.sort((a, b) => a.fechaISO.localeCompare(b.fechaISO) || a.numero.localeCompare(b.numero));
  return { anio: p.anio, moneda: p.moneda, meses, total, documentos, sinTasa };
}
