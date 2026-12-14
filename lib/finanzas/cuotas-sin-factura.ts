/**
 * lib/finanzas/cuotas-sin-factura.ts — «Cobros sin factura» (plan «Finanzas sin diferencias», paso 7, 2026-12-13). Puro.
 *
 * Las cuotas que cuentan hoy en lo facturado y no tienen su factura en Odoo ni en Mercury: sin número, o con un número
 * que no está en las copias («Cuotas con factura que no encuentro», el caso de IINV-78). Con el cambio de fuente
 * (paso 8) salen de lo facturado y de lo cobrado, así que antes una persona revisa cada una:
 *  · amarrarla a la factura que propone Nexus (un clic), o a otra de su cuenta;
 *  · o marcarla «no tiene factura»: queda como cobrado sin factura, en una línea aparte, a la vista.
 *
 * La factura probable, en este orden:
 *  1. El número anotado contiene el de una factura de la cuenta, o al revés («INVOICE NO.INV-48» → INV-48,
 *     «IINV-78» → INV-78).
 *  2. Misma cuenta y moneda, el mismo monto (neto o con IVA, hasta US$1 de diferencia), de seis meses antes a uno
 *     después de la cuota, y que ninguna otra cuota anote. La más cercana en fecha; si dos empatan, ninguna: elegir
 *     ahí es adivinar.
 * Una factura se propone a una sola cuota.
 *
 * Las PROGRAMADAS (plan «Finanzas para 2027», tanda 1.2, 2026-12-14): una cuota programada o por cobrar sin número ni
 * fecha de emisión todavía no cuenta como facturada, pero su factura puede existir ya (Ferretería Noelito: la cuota de
 * diciembre de US$289 y INV-98 del 1 de diciembre). Entran solo con una factura propuesta, y después de las que ya
 * cuentan: una cobrada o emitida nunca pierde su factura por una programada. Su clic es el mismo («Amarrar», que le
 * escribe el número y la fecha de la factura); en vez de «No tiene factura», «No es esta factura»: esa factura no se le
 * vuelve a proponer (`descartadas`).
 */
import { normalizarNumero } from "./clase-de-factura";
import type { FuenteDeFactura } from "./clase-de-factura";

/** Hasta cuánto difieren la cuota y su factura probable (US$1, o 1 en la moneda de la factura). */
export const TOLERANCIA_DEL_MONTO = 1;
/** De cuántos días antes a cuántos después de la cuota se busca la factura probable. */
export const VENTANA_DE_LA_PROPUESTA = { antes: 186, despues: 31 } as const;
/**
 * Lo mismo para una cuota PROGRAMADA o por cobrar: todavía no se facturó, así que su factura es de su mes (con margen).
 * Los seis meses de arriba sirven a las cobradas, que se pagan meses después de facturarse; a una programada le
 * amarrarían una factura de julio y lo facturado cambiaría de mes.
 */
export const VENTANA_DE_LA_PROGRAMADA = { antes: 45, despues: 31 } as const;
/** Cuántos caracteres tiene que tener un número para buscarlo dentro de otro. */
const LARGO_MINIMO_DEL_NUMERO = 4;
/** Cuántas facturas de la cuenta se ofrecen para «elegir otra». */
const OTRAS_COMO_MUCHO = 20;

export interface CuotaQueRevisar {
  cobroId: string;
  cuentaId: string;
  cuenta: string;
  /** El mes en que cuenta hoy. */
  periodo: string;
  cobrada: boolean;
  montoEnSuMoneda: number;
  moneda: string;
  fechaEmisionISO: string | null;
  fechaCobroISO: string | null;
  numeroFactura: string | null;
  /** Programada o por cobrar, sin número ni emisión: todavía no cuenta como facturada. Entra solo con propuesta. */
  programada?: boolean;
}

/** La factura que una persona dijo que no es la de esa cuota. */
export const claveDeCuotaYFactura = (cobroId: string, numero: string) => `cuota:${cobroId}|factura:${normalizarNumero(numero)}`;

export interface FacturaDeLaCopia {
  fuente: FuenteDeFactura;
  id: string;
  numero: string;
  cliente: string;
  cuentaId: string | null;
  esNota: boolean;
  fechaISO: string;
  moneda: string;
  neto: number;
  total: number;
}

export interface MarcaSinFactura {
  decision: "NO_TIENE_FACTURA" | "QUITADA";
  por: string;
  /** ISO. */
  en: string;
  nota: string | null;
}

export interface FacturaPropuesta {
  fuente: FuenteDeFactura;
  numero: string;
  fechaISO: string;
  moneda: string;
  neto: number;
  porque: string;
}

export interface CuotaSinFactura {
  cobroId: string;
  cuentaId: string;
  cuenta: string;
  periodo: string;
  cobrada: boolean;
  /** Todavía no cuenta como facturada (`CuotaQueRevisar.programada`): solo está porque su factura ya existe. */
  programada: boolean;
  /** La de emisión, o la del cobro si no tiene. */
  fechaISO: string | null;
  monto: number;
  moneda: string;
  motivo: "SIN_NUMERO" | "NUMERO_QUE_NO_ESTA";
  numeroQueTiene: string | null;
  propuesta: FacturaPropuesta | null;
  /**
   * Las facturas de su cuenta que se pueden elegir (sin la propuesta), la más cercana primero. Incluye las que ya anota
   * otra cuota (una factura puede cubrir varias), con eso en `porque`.
   */
  otras: FacturaPropuesta[];
  /** La marca «no tiene factura», si está puesta. */
  marca: { por: string; en: string; nota: string | null } | null;
}

export interface ListaDeCuotasSinFactura {
  pendientes: CuotaSinFactura[];
  /** Las marcadas «no tiene factura»: se ven aparte y se pueden desmarcar. */
  marcadas: CuotaSinFactura[];
}

const DIA = 86_400_000;
const dias = (a: string, b: string) => Math.round((Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / DIA);
const fechaDeReferencia = (c: CuotaQueRevisar) => c.fechaEmisionISO ?? c.fechaCobroISO ?? `${c.periodo}-15`;
const comoPropuesta = (f: FacturaDeLaCopia, porque: string): FacturaPropuesta => ({
  fuente: f.fuente,
  numero: f.numero,
  fechaISO: f.fechaISO,
  moneda: f.moneda,
  neto: f.neto,
  porque,
});

/** El número de una factura de la cuenta que está dentro del anotado, o que lo contiene. */
function porElNumero(c: CuotaQueRevisar, deLaCuenta: readonly FacturaDeLaCopia[]): FacturaDeLaCopia | null {
  const anotado = normalizarNumero(c.numeroFactura);
  if (!anotado || anotado.length < LARGO_MINIMO_DEL_NUMERO) return null;
  const calzan = deLaCuenta.filter((f) => {
    const n = normalizarNumero(f.numero);
    return n.length >= LARGO_MINIMO_DEL_NUMERO && n !== anotado && (anotado.endsWith(n) || n.endsWith(anotado));
  });
  return calzan.length === 1 ? calzan[0]! : null;
}

const mismoMonto = (c: CuotaQueRevisar, f: FacturaDeLaCopia) =>
  Math.abs(c.montoEnSuMoneda - f.neto) <= TOLERANCIA_DEL_MONTO || Math.abs(c.montoEnSuMoneda - f.total) <= TOLERANCIA_DEL_MONTO;

/** La lista, con la factura probable de cada cuota y las demás de su cuenta para elegir. */
export function armarCuotasSinFactura(e: {
  cuotas: readonly CuotaQueRevisar[];
  facturas: readonly FacturaDeLaCopia[];
  /** Los números (con `normalizarNumero`) que ya anota alguna cuota. */
  anotados: ReadonlySet<string>;
  /** Las marcas de cada cuota, en el orden en que se hicieron. */
  marcas: ReadonlyMap<string, readonly MarcaSinFactura[]>;
  /** `claveDeCuotaYFactura` de las facturas que una persona dijo que no son de esa cuota: no se le vuelven a proponer. */
  descartadas?: ReadonlySet<string>;
}): ListaDeCuotasSinFactura {
  const descartada = (c: CuotaQueRevisar, f: FacturaDeLaCopia) => !!e.descartadas?.has(claveDeCuotaYFactura(c.cobroId, f.numero));
  const yaAnotada = (f: FacturaDeLaCopia) => e.anotados.has(normalizarNumero(f.numero));
  const deCuenta = e.facturas.filter((f) => !f.esNota && f.cuentaId);
  // Para proponer, solo las libres (una factura propuesta a una sola cuota). Para elegir a mano, todas las de la cuenta.
  const porCuenta = new Map<string, FacturaDeLaCopia[]>();
  const todasPorCuenta = new Map<string, FacturaDeLaCopia[]>();
  for (const f of deCuenta) {
    todasPorCuenta.set(f.cuentaId!, [...(todasPorCuenta.get(f.cuentaId!) ?? []), f]);
    if (!yaAnotada(f)) porCuenta.set(f.cuentaId!, [...(porCuenta.get(f.cuentaId!) ?? []), f]);
  }
  const usadas = new Set<string>();
  const clave = (f: FacturaDeLaCopia) => `${f.fuente}:${f.id}`;

  // Las más viejas primero: una factura se propone a la cuota que la tiene más cerca en el tiempo de las que van antes.
  // Las programadas van después de todas las que ya cuentan: solo se quedan con lo que esas no usan.
  const enOrden = [...e.cuotas].sort(
    (a, b) =>
      Number(!!a.programada) - Number(!!b.programada) || fechaDeReferencia(a).localeCompare(fechaDeReferencia(b)) || a.cobroId.localeCompare(b.cobroId),
  );
  const marcaDe = (c: CuotaQueRevisar) => {
    const ultima = e.marcas.get(c.cobroId)?.at(-1);
    return ultima?.decision === "NO_TIENE_FACTURA" ? ultima : null;
  };
  // Una marcada no se queda con la factura: si alguna vez se desmarca, se vuelve a proponer.
  const reservar = (c: CuotaQueRevisar, f: FacturaDeLaCopia) => {
    if (!marcaDe(c)) usadas.add(clave(f));
  };

  // Primera pasada: el número anotado gana sobre el monto, así una cuota sin número no le quita a otra la factura que
  // esa nombra (la de julio sin número y la de agosto con «IINV-78», las dos de 900).
  const porNumero = new Map<string, FacturaPropuesta & { f: FacturaDeLaCopia }>();
  for (const c of enOrden) {
    const f = porElNumero(c, (porCuenta.get(c.cuentaId) ?? []).filter((x) => !usadas.has(clave(x)) && !descartada(c, x)));
    if (!f) continue;
    porNumero.set(c.cobroId, { ...comoPropuesta(f, `El número anotado (${c.numeroFactura}) es el de esta factura con algo de más.`), f });
    reservar(c, f);
  }

  // Segunda pasada: por el monto, con lo que quedó libre.
  const filas: CuotaSinFactura[] = [];
  for (const c of enOrden) {
    const ref = fechaDeReferencia(c);
    let propuesta: FacturaPropuesta | null = null;
    let elegida: FacturaDeLaCopia | null = null;
    const delNumero = porNumero.get(c.cobroId);
    if (delNumero) {
      const { f, ...p } = delNumero;
      elegida = f;
      propuesta = p;
    } else {
      const cercanas = (porCuenta.get(c.cuentaId) ?? [])
        .filter((f) => !usadas.has(clave(f)) && !descartada(c, f) && f.moneda === c.moneda && mismoMonto(c, f))
        .map((f) => ({ f, d: dias(f.fechaISO, ref) }))
        .filter(({ d }) => {
          const v = c.programada ? VENTANA_DE_LA_PROGRAMADA : VENTANA_DE_LA_PROPUESTA;
          return d >= -v.antes && d <= v.despues;
        })
        .sort((a, b) => Math.abs(a.d) - Math.abs(b.d));
      const [primera, segunda] = cercanas;
      if (primera && (!segunda || Math.abs(segunda.d) !== Math.abs(primera.d))) {
        elegida = primera.f;
        const cuando = primera.d === 0 ? "del mismo día" : `de ${Math.abs(primera.d)} días ${primera.d < 0 ? "antes" : "después"}`;
        propuesta = comoPropuesta(elegida, `Misma cuenta y el mismo monto, ${cuando}.`);
        reservar(c, elegida);
      }
    }
    // Una programada sin factura propuesta no es un pendiente: todavía no se factura.
    if (c.programada && !propuesta) continue;
    const ultima = c.programada ? null : marcaDe(c);
    const otras = (todasPorCuenta.get(c.cuentaId) ?? [])
      .filter((f) => !elegida || clave(f) !== clave(elegida))
      .sort((a, b) => Math.abs(dias(a.fechaISO, ref)) - Math.abs(dias(b.fechaISO, ref)))
      .slice(0, OTRAS_COMO_MUCHO)
      .map((f) => comoPropuesta(f, yaAnotada(f) ? "ya la anota otra cuota" : ""));
    filas.push({
      cobroId: c.cobroId,
      cuentaId: c.cuentaId,
      cuenta: c.cuenta,
      periodo: c.periodo,
      cobrada: c.cobrada,
      programada: !!c.programada,
      fechaISO: c.fechaEmisionISO ?? c.fechaCobroISO,
      monto: c.montoEnSuMoneda,
      moneda: c.moneda,
      motivo: c.numeroFactura?.trim() ? "NUMERO_QUE_NO_ESTA" : "SIN_NUMERO",
      numeroQueTiene: c.numeroFactura?.trim() || null,
      propuesta,
      otras,
      marca: ultima ? { por: ultima.por, en: ultima.en, nota: ultima.nota } : null,
    });
  }
  const porFecha = (a: CuotaSinFactura, b: CuotaSinFactura) => (a.fechaISO ?? a.periodo).localeCompare(b.fechaISO ?? b.periodo) || a.cobroId.localeCompare(b.cobroId);
  return {
    pendientes: filas.filter((f) => !f.marca).sort(porFecha),
    marcadas: filas.filter((f) => f.marca).sort(porFecha),
  };
}
