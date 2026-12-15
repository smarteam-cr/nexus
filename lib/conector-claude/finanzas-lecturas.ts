/**
 * lib/conector-claude/finanzas-lecturas.ts — las cuentas puras de las herramientas de Finanzas del conector
 * (./finanzas-server.ts, 2026-12-15). PURO: sin base, para poder probarlo.
 *
 * ⛔ Nada de acá recalcula un número que una pantalla ya calcula: arma lo que los cargadores de Nexus ya devuelven (la
 * cola de Cobranza, el reporte del punto de equilibrio, los saldos de los bancos) en la forma de una respuesta. Las
 * únicas reglas propias son las que no existen todavía en otro lado, y cada una dice de dónde sale:
 *  - lo recurrente por tipo: la MISMA regla de la meta «MRR de servicios recurrentes» (los cobros del mes en curso de
 *    los servicios recurrentes activos, lib/finanzas/metas-de-gerencia.ts), partida por el tipo de «Lo recurrente»;
 *  - lo vendido a clientes que ya lo eran: la regla del modelo de comisiones (la primera venta de una empresa es
 *    cliente nuevo, lib/finanzas/modelo-comisiones/reglas.ts › aQuienLeCuenta);
 *  - qué movimiento de un banco es un traslado entre cuentas propias: la de Mercury (`esEntradaDeCliente`) y, para lo
 *    demás, el nombre de una empresa de la casa.
 */
import { fmtMontoLibro } from "@/lib/cobranza/montos";
import { NOMBRE_DEL_TIPO, TIPOS_RECURRENTES, type TipoFinanzas } from "@/lib/finanzas/tipo-de-servicio";
import type { TipoDeMovimiento } from "@/lib/finanzas/caja/extracto";
import { calzaPorPalabras, normalizarNombre } from "./cuenta-por-nombre";

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Un monto con su moneda, como lo escribe Cobranza: «US$1.000», «₡23.126.343». */
export const monto = (n: number, moneda: string) => fmtMontoLibro(round2(n), moneda);

/** Montos por moneda, nunca sumados entre sí: «US$1.000 y ₡500.000». Vacío o todo en cero: «nada». */
export function montosPorMoneda(porMoneda: Readonly<Record<string, number>>): string {
  const partes = Object.entries(porMoneda)
    .filter(([, n]) => Math.round(n * 100) !== 0)
    .sort(([a], [b]) => (a === "USD" ? -1 : b === "USD" ? 1 : a.localeCompare(b)))
    .map(([moneda, n]) => monto(n, moneda));
  if (!partes.length) return "nada";
  return partes.length === 1 ? partes[0] : `${partes.slice(0, -1).join(", ")} y ${partes.at(-1)}`;
}

/** Suma por moneda. */
export function sumarPorMoneda(filas: readonly { monto: number; moneda: string }[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const f of filas) out[f.moneda] = round2((out[f.moneda] ?? 0) + f.monto);
  return out;
}

// ── Lo recurrente de cada mes, por tipo ─────────────────────────────────────────

export interface ServicioRecurrenteConTipo {
  tipo: TipoFinanzas;
  /** true = una persona confirmó el tipo; false = es el que propone Nexus. */
  confirmado: boolean;
  cobrosDelMes: readonly { monto: number; moneda: string }[];
}

export interface RecurrentePorTipo {
  tipo: TipoFinanzas;
  nombre: string;
  servicios: number;
  /** Cuántos de esos tienen el tipo propuesto por Nexus y no confirmado por una persona. */
  sinConfirmar: number;
  porMoneda: Record<string, number>;
}

/**
 * Lo recurrente del mes por tipo: los cobros del mes de los servicios recurrentes activos, por el tipo de «Lo
 * recurrente». Un servicio recurrente sin cobro este mes no suma (como en la meta). Un servicio de tipo Proyecto o
 * Licencia que se cobra cada mes va aparte: no es ingreso recurrente de Smarteam.
 */
export function recurrentePorTipo(servicios: readonly ServicioRecurrenteConTipo[]): {
  porTipo: RecurrentePorTipo[];
  otros: RecurrentePorTipo[];
  sinCobroEsteMes: number;
} {
  const grupos = new Map<TipoFinanzas, RecurrentePorTipo>();
  let sinCobroEsteMes = 0;
  for (const s of servicios) {
    if (!s.cobrosDelMes.length) {
      sinCobroEsteMes++;
      continue;
    }
    const g = grupos.get(s.tipo) ?? { tipo: s.tipo, nombre: NOMBRE_DEL_TIPO[s.tipo], servicios: 0, sinConfirmar: 0, porMoneda: {} };
    g.servicios++;
    if (!s.confirmado) g.sinConfirmar++;
    for (const c of s.cobrosDelMes) g.porMoneda[c.moneda] = round2((g.porMoneda[c.moneda] ?? 0) + c.monto);
    grupos.set(s.tipo, g);
  }
  const todos = [...grupos.values()];
  const orden = (a: RecurrentePorTipo, b: RecurrentePorTipo) => (b.porMoneda.USD ?? 0) - (a.porMoneda.USD ?? 0);
  return {
    porTipo: todos.filter((g) => TIPOS_RECURRENTES.has(g.tipo)).sort(orden),
    otros: todos.filter((g) => !TIPOS_RECURRENTES.has(g.tipo)).sort(orden),
    sinCobroEsteMes,
  };
}

// ── Lo vendido: a clientes nuevos o a los que ya lo eran ─────────────────────────

export interface VentaDelAnio {
  clientId: string | null;
  /** `YYYY-MM-DD`. */
  fecha: string;
  monto: number;
  moneda: string;
  /** El tipo que marcó HubSpot (NUEVO, EXPANSION, RENOVACION…). null = nadie lo marcó. */
  tipoDeNegocio: string | null;
}

export interface VendidoPorCliente {
  nuevo: Record<string, number>;
  yaCliente: Record<string, number>;
  sinEmpresa: Record<string, number>;
  ventas: { nuevo: number; yaCliente: number; sinEmpresa: number };
  /** Cuántas no tienen el tipo marcado en HubSpot y se dedujeron por la primera venta. */
  deducidas: number;
}

/**
 * Lo vendido partido en cliente nuevo y cliente que ya lo era. La regla del modelo de comisiones: si HubSpot dice el
 * tipo, manda; si no, la primera venta de la empresa (de cualquier año) es cliente nuevo y las demás, de un cliente que
 * ya lo era. Sin empresa en Nexus, aparte.
 */
export function vendidoPorCliente(ventas: readonly VentaDelAnio[], primeraVentaDe: ReadonlyMap<string, string>): VendidoPorCliente {
  const out: VendidoPorCliente = { nuevo: {}, yaCliente: {}, sinEmpresa: {}, ventas: { nuevo: 0, yaCliente: 0, sinEmpresa: 0 }, deducidas: 0 };
  const sumar = (k: "nuevo" | "yaCliente" | "sinEmpresa", v: VentaDelAnio) => {
    out[k][v.moneda] = round2((out[k][v.moneda] ?? 0) + v.monto);
    out.ventas[k]++;
  };
  for (const v of ventas) {
    const tipo = (v.tipoDeNegocio ?? "").toUpperCase();
    if (tipo === "NUEVO") sumar("nuevo", v);
    else if (tipo === "EXPANSION" || tipo === "RENOVACION") sumar("yaCliente", v);
    else if (!v.clientId) sumar("sinEmpresa", v);
    else {
      out.deducidas++;
      const primera = primeraVentaDe.get(v.clientId);
      sumar(!primera || primera >= v.fecha ? "nuevo" : "yaCliente", v);
    }
  }
  return out;
}

// ── Los movimientos de un banco ─────────────────────────────────────────────────

/** ¿El texto nombra a una empresa de la casa? (Smarteam y las sociedades propias.) */
export function nombraAUnaPropia(texto: string | null | undefined, propias: readonly string[]): boolean {
  const t = normalizarNombre(texto ?? "");
  if (!t) return false;
  return propias.some((p) => {
    const n = normalizarNombre(p);
    return n.length >= 4 && t.includes(n);
  });
}

export interface MovimientoDeMercuryParaClasificar {
  monto: number;
  estado: string;
  tipo: string;
  contraparteNombre: string | null;
  conTarjeta: boolean;
  /** `esEntradaDeCliente` de lib/cobranza/mercury/espejo.ts, ya calculado. */
  esDeCliente: boolean;
}

/** Los tipos de Mercury que mueven plata entre las cuentas propias. */
const TRASLADOS_DE_MERCURY = new Set(["internalTransfer", "treasuryTransfer"]);
/** Los tipos de Mercury que son del banco: intereses y sus comisiones. */
const CARGOS_DE_MERCURY = new Set(["interestPayment", "billingEngineSubscriptionFee", "cardInternationalTransactionFee"]);
/** La otra punta es una cuenta nuestra en Mercury: «Mercury Checking ••6736», «Mercury Savings», o la tarjeta («Mercury Credit»). */
const CUENTA_PROPIA_EN_MERCURY = /^mercury (checking|savings|treasury|credit)\b/;

/**
 * Qué es un movimiento de Mercury: un pago de un cliente (la regla de Cobranza); una compra con tarjeta (pago nuestro, o
 * su devolución); un traslado entre cuentas propias (los internos, lo que va o viene de otra cuenta nuestra en Mercury
 * —el pago de la tarjeta de crédito incluido— y de una empresa de la casa); lo del banco (intereses, sus comisiones, el
 * cashback), o un pago nuestro. Medido en producción el 2026-12-15: «creditCardTransaction» son las compras con la
 * tarjeta (Anthropic, HubSpot, Facebook…), no traslados.
 */
export function tipoDeMovimientoDeMercury(m: MovimientoDeMercuryParaClasificar, propias: readonly string[]): TipoDeMovimiento {
  if (m.esDeCliente) return "COBRO";
  if (m.conTarjeta) return m.monto < 0 ? "GASTO" : "OTRO";
  const quien = normalizarNombre(m.contraparteNombre ?? "");
  if (TRASLADOS_DE_MERCURY.has(m.tipo) || CUENTA_PROPIA_EN_MERCURY.test(quien) || nombraAUnaPropia(m.contraparteNombre, propias)) return "TRASLADO";
  if (CARGOS_DE_MERCURY.has(m.tipo) || quien.startsWith("mercury")) return "INTERES";
  return m.monto < 0 ? "GASTO" : "OTRO";
}

/**
 * Qué es una línea del banco de Odoo (BAC): un traslado si nombra a una empresa de la casa; si no, una entrada que no
 * se sabe de quién es (Odoo no trae el cliente: medido el 2026-10-25, 0 de 98) o un pago nuestro.
 */
export function tipoDeLineaDeOdoo(l: { monto: number; referencia: string | null; partner: string | null }, propias: readonly string[]): TipoDeMovimiento {
  if (nombraAUnaPropia(l.referencia, propias) || nombraAUnaPropia(l.partner, propias)) return "TRASLADO";
  return l.monto < 0 ? "GASTO" : "OTRO";
}

/** El diario de Odoo de una cuenta de banco cargada a mano: hoy, solo el BAC («BAC San José» ↔ «BAC Colones»). */
export function diarioDeLaCuenta<D extends { diario: string; moneda: string }>(cuenta: { nombre: string; moneda: string }, diarios: readonly D[]): D | null {
  const primera = normalizarNombre(cuenta.nombre).split(" ")[0];
  if (primera !== "bac") return null;
  return diarios.find((d) => normalizarNombre(d.diario).split(" ")[0] === primera && d.moneda === cuenta.moneda) ?? null;
}

// ── La cuenta de Cobranza por su nombre ──────────────────────────────────────────

export interface CuentaDeCobro {
  id: string;
  clientId: string;
  nombre: string;
  tipo: string;
}

export type CuentaDeCobroElegida = { tipo: "una"; cuenta: CuentaDeCobro } | { tipo: "varias"; cuentas: CuentaDeCobro[] } | { tipo: "ninguna" };

/**
 * La cuenta de Cobranza que pide la persona: por su id, por el id del cliente, o por el nombre del cliente (completo,
 * o, si no se pide `exacto`, por el principio de sus palabras). Si calzan varias, todas.
 */
export function cuentaDeCobroPorNombre(pedida: string, cuentas: readonly CuentaDeCobro[], opciones: { exacto?: boolean } = {}): CuentaDeCobroElegida {
  const p = pedida.trim();
  const porId = cuentas.filter((c) => c.id === p || c.clientId === p);
  if (porId.length === 1) return { tipo: "una", cuenta: porId[0] };
  if (porId.length > 1) return { tipo: "varias", cuentas: porId };
  const buscada = normalizarNombre(p);
  if (!buscada) return { tipo: "ninguna" };
  const iguales = cuentas.filter((c) => normalizarNombre(c.nombre) === buscada);
  if (iguales.length === 1) return { tipo: "una", cuenta: iguales[0] };
  if (iguales.length > 1) return { tipo: "varias", cuentas: iguales };
  // La misma comparación por palabras que `cuentaPorNombre` (y la misma regla: al escribir, solo el nombre completo).
  const calzan = cuentas.filter((c) => calzaPorPalabras(buscada, c.nombre));
  if (calzan.length === 1 && !opciones.exacto) return { tipo: "una", cuenta: calzan[0] };
  if (calzan.length >= 1) return { tipo: "varias", cuentas: calzan };
  return { tipo: "ninguna" };
}

const TIPO_DE_CUENTA: Record<string, string> = { NACIONAL: "nacional", INTERNACIONAL: "internacional" };

export function mensajeDeVariasDeCobro(pedida: string, cuentas: readonly CuentaDeCobro[], exacto: boolean): string {
  const lista = cuentas
    .slice(0, 10)
    .map((c) => `«${c.nombre}» (cuenta ${TIPO_DE_CUENTA[c.tipo] ?? c.tipo.toLowerCase()}, id ${c.id})`)
    .join("; ");
  const mas = cuentas.length > 10 ? ` y ${cuentas.length - 10} más` : "";
  if (exacto && cuentas.length === 1) {
    return `«${pedida}» no es el nombre exacto de ninguna cuenta de Cobranza; se parece a ${lista}. Para guardar, Nexus necesita la cuenta exacta: confírmale a la persona que es esa y vuelve a llamar con su id.`;
  }
  return `«${pedida}» calza con ${cuentas.length} cuentas de Cobranza: ${lista}${mas}. Pregúntale a la persona cuál y vuelve a llamar con su id.`;
}

export const mensajeDeNingunaDeCobro = (pedida: string) =>
  `No hay ninguna cuenta en Cobranza que se llame «${pedida}». Prueba con una parte del nombre del cliente.`;

// ── La concentración por cliente ─────────────────────────────────────────────────

export interface DocumentoParaConcentracion {
  cuentaId: string | null;
  cliente: string;
  /** Lo facturado del documento en dólares, partido (null sin tasa o de otro año: no suma). Una nota de crédito resta. */
  facturado: { servicio: number; licencias: number } | null;
}

export interface Concentracion {
  /** Lo facturado del año, en dólares: servicio de Smarteam, y con las licencias que se revenden. */
  servicio: number;
  conLicencias: number;
  clientes: number;
  /** Los primeros, por servicio: su monto y su parte del total. */
  top: Array<{ cliente: string; servicio: number; pct: number; conLicencias: number; pctConLicencias: number }>;
  /** La parte del servicio que se llevan los 1, 3, 5 y 10 primeros. */
  primeros: Record<"1" | "3" | "5" | "10", number>;
}

/**
 * Cuánto de lo facturado se lleva cada cliente (finanzas_crecimiento, que: "concentracion"). Por cuenta de Cobranza; un
 * documento sin cuenta, por el nombre del cliente. Ordena por lo que es servicio de Smarteam (las licencias que se
 * revenden son plata que pasa a HubSpot) y da también la parte con licencias.
 */
export function concentracionPorCliente(docs: readonly DocumentoParaConcentracion[], tope = 10): Concentracion {
  const por = new Map<string, { cliente: string; servicio: number; licencias: number }>();
  for (const d of docs) {
    if (!d.facturado) continue;
    const clave = d.cuentaId ?? `nombre:${normalizarNombre(d.cliente)}`;
    const g = por.get(clave) ?? { cliente: d.cliente, servicio: 0, licencias: 0 };
    g.servicio += d.facturado.servicio;
    g.licencias += d.facturado.licencias;
    por.set(clave, g);
  }
  const filas = [...por.values()].filter((g) => Math.abs(g.servicio) >= 0.005 || Math.abs(g.licencias) >= 0.005).sort((a, b) => b.servicio - a.servicio);
  const servicio = round2(filas.reduce((n, g) => n + g.servicio, 0));
  const conLicencias = round2(filas.reduce((n, g) => n + g.servicio + g.licencias, 0));
  const pct = (n: number, de: number) => (de > 0 ? Math.round((n / de) * 1000) / 10 : 0);
  const parteDe = (k: number) => pct(filas.slice(0, k).reduce((n, g) => n + g.servicio, 0), servicio);
  return {
    servicio,
    conLicencias,
    clientes: filas.length,
    top: filas.slice(0, tope).map((g) => ({
      cliente: g.cliente,
      servicio: round2(g.servicio),
      pct: pct(g.servicio, servicio),
      conLicencias: round2(g.servicio + g.licencias),
      pctConLicencias: pct(g.servicio + g.licencias, conLicencias),
    })),
    primeros: { "1": parteDe(1), "3": parteDe(3), "5": parteDe(5), "10": parteDe(10) },
  };
}

// ── Lo comprometido sin un cliente ───────────────────────────────────────────────

/**
 * Las cuotas de un cliente en un año, en dólares por mes (lo comprometido «sin kölbi»): cada cuota por el mes que cubre,
 * convertida con la tasa de ese mes del reporte. Una cuota en colones sin tasa no se suma: se cuenta.
 */
export function cuotasEnDolaresPorMes(
  cuotas: readonly { periodo: string; monto: number; moneda: string }[],
  tasas: readonly { periodo: string; crcPorUsd: number }[],
): { porMes: Record<string, number>; total: number; sinTasa: number } {
  const tasa = new Map(tasas.map((t) => [t.periodo, t.crcPorUsd]));
  const porMes: Record<string, number> = {};
  let sinTasa = 0;
  for (const c of cuotas) {
    const t = tasa.get(c.periodo);
    const usd = c.moneda === "USD" ? c.monto : c.moneda === "CRC" && t && t > 0 ? c.monto / t : null;
    if (usd === null) {
      sinTasa++;
      continue;
    }
    porMes[c.periodo] = round2((porMes[c.periodo] ?? 0) + usd);
  }
  return { porMes, total: round2(Object.values(porMes).reduce((n, x) => n + x, 0)), sinTasa };
}

// ── Los días que tarda un cliente en pagar ───────────────────────────────────────

const diasEntre = (desde: string, hasta: string) => Math.round((Date.parse(`${hasta}T00:00:00Z`) - Date.parse(`${desde}T00:00:00Z`)) / 86_400_000);

/**
 * Cuántos días tarda en pagar un cliente (finanzas_cuenta): de la factura al cobro, en promedio, en sus cuotas cobradas
 * que tienen los dos días desde `desde`. Un pago antes de la factura (un adelanto) cuenta cero. Sin cuotas así, null.
 */
export function diasPromedioDePago(
  cuotas: readonly { fechaEmision: string | null; fechaCobro: string | null }[],
  desde: string,
): { dias: number | null; cuotas: number; laMasLarga: number | null } {
  const dias = cuotas
    .filter((c): c is { fechaEmision: string; fechaCobro: string } => !!c.fechaEmision && !!c.fechaCobro && c.fechaCobro >= desde)
    .map((c) => Math.max(0, diasEntre(c.fechaEmision.slice(0, 10), c.fechaCobro.slice(0, 10))));
  if (!dias.length) return { dias: null, cuotas: 0, laMasLarga: null };
  return { dias: Math.round(dias.reduce((n, d) => n + d, 0) / dias.length), cuotas: dias.length, laMasLarga: Math.max(...dias) };
}

// ── Buscar una factura por su monto ──────────────────────────────────────────────

/** ¿El monto pedido es este (sin o con impuestos)? Con una holgura del 0,1 % (o un dólar/colón): «2.812,50» no trae las de 2.800. */
export function calzaElMonto(pedido: number, ...montos: number[]): boolean {
  const holgura = Math.max(1, Math.abs(pedido) * 0.001);
  return montos.some((m) => Math.abs(Math.abs(m) - Math.abs(pedido)) <= holgura);
}
