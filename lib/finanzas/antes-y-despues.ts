/**
 * lib/finanzas/antes-y-despues.ts — lo facturado y lo cobrado de cada mes de las dos formas: «hoy» (las cuotas, lo que
 * muestra el punto de equilibrio) y «con facturas» (los documentos de Odoo y Mercury), con las cinco piezas que explican
 * la diferencia y cada cuota o factura por su nombre (plan «Finanzas sin diferencias», paso 6, 2026-12-13). Puro.
 *
 * Solo lectura: lo muestra el punto de equilibrio para que Alex lo revise antes del cambio (paso 8), y el cierre de cada
 * mes cerrado lo usa para la reexpresión. No cambia ningún número de ninguna pantalla.
 *
 * Las cinco piezas de lo facturado (con signo: lo que sube «con facturas» va positivo), y suman exacto:
 *  A · Cuotas sin factura: cuentan hoy y su número no está en las copias (o no tienen número). Restan.
 *  B · Facturas sin cuota: ninguna cuota anota su número (las notas de crédito, restando). Suman.
 *  C · Cobros de facturas de otro mes: hoy cuentan en el mes del cobro y con facturas van al mes de la factura. Restan.
 *  D · Facturas cobradas en otro mes: la otra punta de C, en el mes de la factura. Suman.
 *  E · Montos distintos: la factura y sus cuotas no dicen lo mismo. Lleva aparte el resto de redondeo y de tasa contra
 *      el número del reporte, para que las cinco sumen exacto la diferencia que se ve.
 */
import { normalizarNumero } from "./clase-de-factura";
import type { DocumentoDelAnio, DocumentosDelAnio } from "./documentos";

/** Una cuota tal como cuenta hoy en lo facturado del punto de equilibrio. */
export interface CuotaDeHoy {
  cobroId: string;
  cuenta: string;
  numeroFactura: string | null;
  /** El mes en que cuenta hoy: el del cobro si está cobrada, el de la emisión si no (`tipoIngresoDeCobro`). */
  periodo: string;
  cobrada: boolean;
  /** En dólares, la parte que cuenta (sin licencias, como el reporte). null = sin tasa. */
  monto: number | null;
}

export type Pieza = "A" | "B" | "C" | "D" | "E";
export const PIEZAS: readonly Pieza[] = ["A", "B", "C", "D", "E"];

export const NOMBRE_DE_LA_PIEZA: Record<Pieza, string> = {
  A: "Cuotas sin factura",
  B: "Facturas sin cuota",
  C: "Cobros de facturas de otro mes",
  D: "Facturas cobradas en otro mes",
  E: "Montos distintos",
};

/** Una línea del detalle: una cuota o una factura por su nombre, con lo que aporta a la pieza (con signo). */
export interface LineaDelDetalle {
  texto: string;
  monto: number;
}

export interface MesAntesYDespues {
  periodo: string;
  facturado: {
    hoy: number;
    conFacturas: number;
    diferencia: number;
    piezas: Record<Pieza, number>;
    detalle: Record<Pieza, LineaDelDetalle[]>;
  };
  cobrado: {
    hoy: number;
    /** Lo cobrado con el día de cada pago. */
    conFacturas: number;
    /** Lo pagado sin un pago con día, en el mes de su factura: no se le inventa un mes. */
    pagadoSinFecha: number;
    diferencia: number;
    sinFecha: LineaDelDetalle[];
    /** De `conFacturas`, lo que va en un día aproximado: el vencimiento de la factura (Mercury sin ningún día, 15 dic). */
    conDiaAproximado: number;
    diaAproximado: LineaDelDetalle[];
  };
}

export interface AntesYDespues {
  anio: number;
  /** Con las licencias enteras (el reporte cuenta el ingreso entero) o solo la parte de servicio. */
  conLicencias: boolean;
  meses: MesAntesYDespues[];
  total: {
    facturado: { hoy: number; conFacturas: number; diferencia: number; piezas: Record<Pieza, number> };
    cobrado: { hoy: number; conFacturas: number; pagadoSinFecha: number; diferencia: number; conDiaAproximado: number };
  };
}

const round2 = (n: number) => Math.round(n * 100) / 100;
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const nombreDelMes = (p: string) => MESES[Number(p.slice(5, 7)) - 1] ?? p;
const enCeroPiezas = (): Record<Pieza, number> => ({ A: 0, B: 0, C: 0, D: 0, E: 0 });
const enCeroDetalle = (): Record<Pieza, LineaDelDetalle[]> => ({ A: [], B: [], C: [], D: [], E: [] });

/** Lo que una factura suma a lo facturado de «con facturas»: el servicio y, si el reporte cuenta el ingreso entero, la licencia. */
export function montoConFacturas(d: Pick<DocumentoDelAnio, "facturado">, conLicencias: boolean): number | null {
  if (!d.facturado) return null;
  return round2(d.facturado.servicio + (conLicencias ? d.facturado.licencias : 0));
}

/**
 * La parte de una factura que cuenta en esta tabla: la de servicio (y la de licencia, si el reporte cuenta el ingreso
 * entero), según cómo se repartió su facturado. Lo pagado sin fecha viene entero, y se compara con lo cobrado de hoy,
 * que es solo servicio.
 */
export function parteQueCuenta(d: Pick<DocumentoDelAnio, "facturado">, conLicencias: boolean): number {
  const p = partesDeLaFactura(d);
  return p.servicio + (conLicencias ? p.licencias : 0);
}

/**
 * Qué parte de una factura es servicio y qué parte licencia, según cómo se repartió su facturado. La regla única: la usan
 * esta tabla y el reporte con la fuente en FACTURAS (lib/finanzas/fuente-del-facturado.ts) para repartir un saldo o lo
 * pagado sin fecha.
 */
export function partesDeLaFactura(d: Pick<DocumentoDelAnio, "facturado">): { servicio: number; licencias: number } {
  const f = d.facturado;
  if (!f) return { servicio: 0, licencias: 0 };
  const todo = f.servicio + f.licencias + f.comisiones + f.noEsVenta;
  return todo === 0 ? { servicio: 0, licencias: 0 } : { servicio: f.servicio / todo, licencias: f.licencias / todo };
}

const nombreDeFactura = (d: Pick<DocumentoDelAnio, "numero" | "cliente" | "esNota">) => `${d.esNota ? "Nota de crédito " : ""}${d.numero} · ${d.cliente}`;

export interface EntradaAntesYDespues {
  anio: number;
  conLicencias: boolean;
  /** Lo facturado y lo cobrado de cada mes según el reporte de hoy (12 meses, en dólares). */
  hoy: { facturado: readonly number[]; cobrado: readonly number[] };
  cuotas: readonly CuotaDeHoy[];
  documentos: DocumentosDelAnio;
  /** Los números (normalizados) que están en las copias pero son de otro año: una cuota que los anota está amarrada. */
  numerosDeOtroAnio: ReadonlyMap<string, string>;
}

/** El antes y después del año. */
export function armarAntesYDespues(e: EntradaAntesYDespues): AntesYDespues {
  const periodos = Array.from({ length: 12 }, (_, i) => `${e.anio}-${String(i + 1).padStart(2, "0")}`);
  const piezas = new Map(periodos.map((p) => [p, enCeroPiezas()]));
  const detalle = new Map(periodos.map((p) => [p, enCeroDetalle()]));
  const anotar = (periodo: string, pieza: Pieza, texto: string, monto: number) => {
    const ps = piezas.get(periodo);
    if (!ps || Math.abs(monto) < 0.005) return;
    ps[pieza] += monto;
    detalle.get(periodo)![pieza].push({ texto, monto: round2(monto) });
  };

  // Las facturas del año, por número.
  const delAnio = new Map<string, DocumentoDelAnio>();
  for (const d of e.documentos.documentos) {
    if (d.facturado) delAnio.set(normalizarNumero(d.numero), d);
  }
  const cuotasDe = new Map<string, CuotaDeHoy[]>();
  for (const c of e.cuotas) {
    if (!periodos.includes(c.periodo) || c.monto === null) continue;
    const clave = normalizarNumero(c.numeroFactura);
    const comoCuota = `Cuota de ${c.cuenta}`;
    if (clave && delAnio.has(clave)) {
      cuotasDe.set(clave, [...(cuotasDe.get(clave) ?? []), c]);
      continue;
    }
    const otroAnio = clave ? e.numerosDeOtroAnio.get(clave) : undefined;
    if (otroAnio) {
      // Amarrada a una factura de otro año: sale de este mes y va al año de la factura (fuera de esta tabla).
      anotar(c.periodo, "C", `${comoCuota} (${c.numeroFactura}): la factura es de ${nombreDelMes(otroAnio)} de ${otroAnio.slice(0, 4)}`, -c.monto);
      continue;
    }
    const porque = !c.numeroFactura?.trim() ? "sin número de factura" : `con el número ${c.numeroFactura}, que no está en Odoo ni en Mercury`;
    anotar(c.periodo, "A", `${comoCuota}, ${c.cobrada ? "cobrada" : "facturada"} ${porque}`, -c.monto);
  }

  for (const d of delAnio.values()) {
    const v = montoConFacturas(d, e.conLicencias)!;
    const y = d.fechaISO.slice(0, 7);
    const cuotas = cuotasDe.get(normalizarNumero(d.numero)) ?? [];
    if (!cuotas.length) {
      anotar(y, "B", `${nombreDeFactura(d)}: ninguna cuota la anota`, v);
      continue;
    }
    let deLasCuotas = 0;
    for (const c of cuotas) {
      deLasCuotas += c.monto!;
      if (c.periodo === y) continue;
      anotar(c.periodo, "C", `Cuota de ${c.cuenta} cobrada en ${nombreDelMes(c.periodo)}: su factura ${d.numero} es de ${nombreDelMes(y)}`, -c.monto!);
      anotar(y, "D", `${nombreDeFactura(d)}: hoy cuenta en ${nombreDelMes(c.periodo)}`, c.monto!);
    }
    const distinto = v - deLasCuotas;
    if (Math.abs(distinto) >= 0.005) {
      anotar(y, "E", `${nombreDeFactura(d)}: la factura dice ${round2(v)} y ${cuotas.length === 1 ? "su cuota" : `sus ${cuotas.length} cuotas`} ${round2(deLasCuotas)}`, distinto);
    }
  }

  const meses: MesAntesYDespues[] = periodos.map((periodo, i) => {
    const doc = e.documentos.meses[i]!;
    const hoyF = round2(e.hoy.facturado[i] ?? 0);
    const conF = round2(doc.facturado.servicio + (e.conLicencias ? doc.facturado.licencias : 0));
    const ps = piezas.get(periodo)!;
    // Lo que falta para que las piezas sumen la diferencia del reporte: redondeo y tasas (y una cuota que el reporte
    // cuenta y esta lectura no). Va en E, a la vista.
    const resto = round2(conF - hoyF - PIEZAS.reduce((s, p) => s + ps[p], 0));
    if (Math.abs(resto) >= 0.01) {
      ps.E += resto;
      detalle.get(periodo)!.E.push({ texto: "Redondeo y tipo de cambio contra el reporte de hoy", monto: resto });
    }
    for (const p of PIEZAS) ps[p] = round2(ps[p]);
    const hoyC = round2(e.hoy.cobrado[i] ?? 0);
    const conC = round2(doc.cobrado.servicio + (e.conLicencias ? doc.cobrado.licencias : 0));
    const sinFecha = e.documentos.documentos
      .filter((d) => d.pagadoSinFecha > 0 && d.fechaISO.slice(0, 7) === periodo)
      .map((d) => ({ texto: nombreDeFactura(d), monto: round2(d.pagadoSinFecha * parteQueCuenta(d, e.conLicencias)) }))
      .filter((l) => l.monto !== 0);
    const diaAproximado = e.documentos.documentos
      .flatMap((d) =>
        d.conDiaAproximado
          .filter((p) => p.periodo === periodo)
          .map((p) => ({ texto: `${nombreDeFactura(d)}: día aproximado (su vencimiento o su fecha)`, monto: round2(p.servicio + (e.conLicencias ? p.licencias : 0)) })),
      )
      .filter((l) => l.monto !== 0);
    return {
      periodo,
      facturado: { hoy: hoyF, conFacturas: conF, diferencia: round2(conF - hoyF), piezas: ps, detalle: detalle.get(periodo)! },
      cobrado: {
        hoy: hoyC,
        conFacturas: conC,
        pagadoSinFecha: round2(sinFecha.reduce((s, l) => s + l.monto, 0)),
        diferencia: round2(conC - hoyC),
        sinFecha,
        conDiaAproximado: round2(diaAproximado.reduce((s, l) => s + l.monto, 0)),
        diaAproximado,
      },
    };
  });

  const suma = (f: (m: MesAntesYDespues) => number) => round2(meses.reduce((s, m) => s + f(m), 0));
  const piezasDelAnio = enCeroPiezas();
  for (const p of PIEZAS) piezasDelAnio[p] = suma((m) => m.facturado.piezas[p]);
  return {
    anio: e.anio,
    conLicencias: e.conLicencias,
    meses,
    total: {
      facturado: { hoy: suma((m) => m.facturado.hoy), conFacturas: suma((m) => m.facturado.conFacturas), diferencia: suma((m) => m.facturado.diferencia), piezas: piezasDelAnio },
      cobrado: {
        hoy: suma((m) => m.cobrado.hoy),
        conFacturas: suma((m) => m.cobrado.conFacturas),
        pagadoSinFecha: suma((m) => m.cobrado.pagadoSinFecha),
        diferencia: suma((m) => m.cobrado.diferencia),
        conDiaAproximado: suma((m) => m.cobrado.conDiaAproximado),
      },
    },
  };
}
