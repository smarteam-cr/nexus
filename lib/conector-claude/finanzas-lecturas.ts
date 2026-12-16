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
import { normalizarNumero } from "@/lib/finanzas/clase-de-factura";
import { DE_LA_LINEA } from "@/lib/finanzas/conciliacion-por-documento";
import { calzaPorPalabras, normalizarNombre } from "./cuenta-por-nombre";

export const round2 = (n: number) => Math.round(n * 100) / 100;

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
  /**
   * Cuántas EMPRESAS distintas (no ventas), con el mismo grupo que su monto y sus ventas. `nuevas`: las que compraron
   * como cliente nuevo; `yaClientes`: las que compraron como cliente que ya lo era; `enLasDos`: las que están en los dos
   * (su primera venta y una ampliación el mismo año): las distintas son nuevas + yaClientes − enLasDos.
   * `ventasNuevasSinEmpresa`: las ventas que HubSpot marca «nuevo» y no están ligadas a una empresa de Nexus: suman a las
   * ventas nuevas, no a las empresas.
   */
  empresas: { nuevas: number; yaClientes: number; enLasDos: number; ventasNuevasSinEmpresa: number };
  /** Cuántas no tienen el tipo marcado en HubSpot y se dedujeron por la primera venta. */
  deducidas: number;
  /** Cuántas no tienen el tipo marcado en HubSpot: las deducidas y las sin empresa que tampoco lo tienen. */
  sinTipo: number;
}

const TIPOS_MARCADOS = new Set(["NUEVO", "EXPANSION", "RENOVACION"]);

/**
 * A quién le cuenta una venta: LA regla del modelo de comisiones (lib/finanzas/modelo-comisiones/reglas.ts ›
 * aQuienLeCuenta), una sola vez para la lista de ventas sin tipo y para lo vendido. Si HubSpot dice el tipo, manda; si no,
 * la primera venta ganada de la empresa (de cualquier año) es cliente nuevo y las demás, de un cliente que ya lo era. Sin
 * empresa en Nexus, aparte. `deducida` = HubSpot no dijo el tipo y lo puso Nexus.
 */
export function aQuienCuentaLaVenta(
  v: Pick<VentaDelAnio, "clientId" | "fecha" | "tipoDeNegocio">,
  primeraVentaDe: ReadonlyMap<string, string>,
): { cuenta: "nuevo" | "yaCliente" | "sinEmpresa"; deducida: boolean; primera: string | null } {
  const tipo = (v.tipoDeNegocio ?? "").toUpperCase();
  if (tipo === "NUEVO") return { cuenta: "nuevo", deducida: false, primera: null };
  if (tipo === "EXPANSION" || tipo === "RENOVACION") return { cuenta: "yaCliente", deducida: false, primera: null };
  if (!v.clientId) return { cuenta: "sinEmpresa", deducida: false, primera: null };
  const primera = primeraVentaDe.get(v.clientId) ?? null;
  return { cuenta: !primera || primera >= v.fecha ? "nuevo" : "yaCliente", deducida: true, primera };
}

/** Una venta ganada del año, con lo que hace falta para corregirle el tipo en HubSpot. */
export interface VentaParaRevisarElTipo extends VentaDelAnio {
  trato: string;
  /** El trato no tiene monto en HubSpot (`monto` va en cero). */
  sinMonto: boolean;
  cliente: string | null;
  vendedor: string | null;
  /** La ficha del trato en HubSpot. */
  enHubspot: string | null;
}

export interface VentaSinTipo extends VentaParaRevisarElTipo {
  /** Lo que Nexus cuenta mientras nadie la marca: cliente nuevo, ya cliente o, sin empresa en Nexus, nada. */
  nexusCuenta: "cliente nuevo" | "ya era cliente" | "no se puede deducir";
  porque: string;
}

const grupoDelOrden = (v: Pick<VentaParaRevisarElTipo, "sinMonto" | "moneda">) => (v.sinMonto ? 2 : v.moneda !== "USD" ? 1 : 0);

/**
 * Las ventas que no dicen en HubSpot si el cliente era nuevo (finanzas_crecimiento, que: "ventas_sin_tipo"), con lo que
 * Nexus cuenta mientras tanto y por qué (la misma regla que `vendidoPorCliente`). De la más grande a la más chica: las
 * primeras son las que más mueven lo vendido a clientes nuevos. Las sin monto, al final.
 */
export function ventasSinTipo(ventas: readonly VentaParaRevisarElTipo[], primeraVentaDe: ReadonlyMap<string, string>): VentaSinTipo[] {
  return ventas
    .filter((v) => !TIPOS_MARCADOS.has((v.tipoDeNegocio ?? "").toUpperCase()))
    .map((v): VentaSinTipo => {
      const { cuenta, primera } = aQuienCuentaLaVenta(v, primeraVentaDe);
      if (cuenta === "sinEmpresa") return { ...v, nexusCuenta: "no se puede deducir", porque: "El trato no está ligado a ninguna empresa de Nexus: va aparte, como «sin empresa»." };
      return cuenta === "nuevo"
        ? { ...v, nexusCuenta: "cliente nuevo", porque: "Es la primera venta ganada de la empresa." }
        : { ...v, nexusCuenta: "ya era cliente", porque: `La primera venta ganada de la empresa fue el ${primera}.` };
    })
    // Las en dólares primero (de la más grande a la más chica), después las de otra moneda (un monto en colones no se
    // compara con uno en dólares) y al final las sin monto.
    .sort((a, b) => grupoDelOrden(a) - grupoDelOrden(b) || b.monto - a.monto || b.fecha.localeCompare(a.fecha));
}

/**
 * Lo vendido partido en cliente nuevo y cliente que ya lo era. La regla del modelo de comisiones: si HubSpot dice el
 * tipo, manda; si no, la primera venta de la empresa (de cualquier año) es cliente nuevo y las demás, de un cliente que
 * ya lo era. Sin empresa en Nexus, aparte.
 */
export function vendidoPorCliente(ventas: readonly VentaDelAnio[], primeraVentaDe: ReadonlyMap<string, string>): VendidoPorCliente {
  const out: VendidoPorCliente = {
    nuevo: {},
    yaCliente: {},
    sinEmpresa: {},
    ventas: { nuevo: 0, yaCliente: 0, sinEmpresa: 0 },
    empresas: { nuevas: 0, yaClientes: 0, enLasDos: 0, ventasNuevasSinEmpresa: 0 },
    deducidas: 0,
    sinTipo: 0,
  };
  let ventasNuevasSinEmpresa = 0;
  const nuevas = new Set<string>();
  const yaClientes = new Set<string>();
  const sumar = (k: "nuevo" | "yaCliente" | "sinEmpresa", v: VentaDelAnio) => {
    out[k][v.moneda] = round2((out[k][v.moneda] ?? 0) + v.monto);
    out.ventas[k]++;
  };
  for (const v of ventas) {
    if (!TIPOS_MARCADOS.has((v.tipoDeNegocio ?? "").toUpperCase())) out.sinTipo++;
    const { cuenta, deducida } = aQuienCuentaLaVenta(v, primeraVentaDe);
    if (deducida) out.deducidas++;
    sumar(cuenta, v);
    if (cuenta === "nuevo") {
      if (v.clientId) nuevas.add(v.clientId);
      else ventasNuevasSinEmpresa++;
    }
    if (v.clientId && cuenta === "yaCliente") yaClientes.add(v.clientId);
  }
  out.empresas = { nuevas: nuevas.size, yaClientes: yaClientes.size, enLasDos: [...yaClientes].filter((c) => nuevas.has(c)).length, ventasNuevasSinEmpresa };
  return out;
}

// ── La meta: la recurrencia del camino y contra qué se compara (16 dic, ciclos 12 y 13) ─────────

export interface CuentaQueDejoDeTenerRecurrencia {
  cuentaId: string;
  /** Lo que aporta al promedio de la recurrencia, al mes: en dólares de su mes y sin licencias, como el promedio. */
  alMes: number;
}

/**
 * Las cuentas que aportan al promedio de la recurrencia de la meta y ya no tienen ninguna cuota recurrente del mes de hoy
 * en adelante (`siguen` son las que sí): o se fueron, o se les factura sin cuota. `porCuenta` es lo que la meta contó de
 * cada una en los `meses` del promedio (`MetaYPorFacturar.recurrencia`): el aporte sale de la misma cuenta que el
 * promedio, nunca de las cuotas enteras (que llevan la licencia y pueden estar en colones). De la que más pesa a la que menos.
 */
export function recurrenciaQueSeCorto(
  porCuenta: ReadonlyArray<{ cuentaId: string; usd: number }>,
  meses: number,
  siguen: ReadonlySet<string>,
): CuentaQueDejoDeTenerRecurrencia[] {
  if (meses <= 0) return [];
  return porCuenta
    .filter((c) => !siguen.has(c.cuentaId) && c.usd / meses >= 0.5)
    .map((c) => ({ cuentaId: c.cuentaId, alMes: round2(c.usd / meses) }))
    .sort((a, b) => b.alMes - a.alMes || a.cuentaId.localeCompare(b.cuentaId));
}

/**
 * El aviso de la cuenta cuando las cuotas y las facturas no cuadran. Separa lo que explican las facturas sin cuota, lo
 * que ya está en la comisión de un aliado o en un ingreso variable (no le falta una cuota) y, con las cuotas en cero, el
 * resto: facturas que alguna cuota explica, cada una con su línea de Conciliación (`facturasConCuotaSinPagar`). No se
 * afirma que la cuota esté cobrada: puede faltar marcarla facturada.
 */
export function avisoDeNoCuadra(x: {
  segunLasCuotas: string;
  cuotasEnCero: boolean;
  porCobrarFacturas: number;
  sinCuotaSinPagar: number;
  porCobrarSinCuota: number;
  porCobrarEnOtroLado: number;
}): string {
  const resto = round2(x.porCobrarFacturas - x.porCobrarSinCuota - x.porCobrarEnOtroLado);
  const cuantas = x.sinCuotaSinPagar === 1 ? "una factura sin pagar" : `${x.sinCuotaSinPagar} facturas sin pagar`;
  return [
    `⚠ No cuadra. Según las cuotas de Cobranza ${x.segunLasCuotas}; según Odoo y Mercury, debe ${monto(x.porCobrarFacturas, "USD")}.`,
    x.porCobrarSinCuota > 1
      ? `De eso, ${monto(x.porCobrarSinCuota, "USD")} son ${cuantas} que ninguna cuota explica (las mismas que lista Finanzas › Conciliación): abajo, en facturasSinCuota, cuáles son, qué revisar y quién. El estado de cuenta de Cobranza no las muestra.`
      : "",
    x.porCobrarEnOtroLado > 1
      ? `${monto(x.porCobrarEnOtroLado, "USD")} son facturas que ya están en la comisión de un aliado o en un ingreso variable (abajo, en facturasSinCuota, dice dónde): no les falta una cuota, se siguen en Finanzas › Comisiones de aliados o Ingresos variables.`
      : "",
    x.cuotasEnCero && resto > 1
      ? `${x.porCobrarSinCuota > 1 || x.porCobrarEnOtroLado > 1 ? "El resto" : "Todo eso"}, ${monto(resto, "USD")}, son facturas sin pagar que alguna cuota explica: abajo, en facturasConCuotaSinPagar, en qué línea de Finanzas › Conciliación está cada una y qué se hace.`
      : "",
    "Díselo a la persona.",
  ]
    .filter(Boolean)
    .join(" ");
}

/**
 * «Si se fueron», qué le pasa a la meta: lo que faltaría sin el aporte de esas cuentas, con la MISMA regla que el camino
 * (`caminoALaMeta`: la meta menos la recurrencia del año y el pipeline, nunca negativo), comparado con lo que falta hoy.
 */
export function faltariaSinEllas(
  camino: { meta: number; recurrenciaAnual: number; expansiones: number; nuevos: number; falta: number },
  cortadoAlMes: number,
  usd: (n: number) => string,
): string {
  const sinEllas = Math.max(0, camino.meta - Math.max(0, camino.recurrenciaAnual - cortadoAlMes * 12) - camino.expansiones - camino.nuevos);
  const mas = Math.round((sinEllas - camino.falta) * 100) / 100;
  return mas > 0.5 ? `a la meta le faltarían ${usd(mas)} más` : "la meta seguiría cubierta con el pipeline";
}

/**
 * Las dos listas del margen (que: "rentabilidad"). Las que más dejan: las 10 de más margen entre las que tienen ingreso.
 * Las que menos: las 10 de menos margen del resto, también las que tienen horas y no ingreso o un ingreso negativo (que
 * suelen ser las que más pierden); ninguna cuenta sale en las dos.
 */
export function listasDeMargen<F extends { clienteId: string; margen: number }>(
  conIngreso: readonly F[],
  sinIngreso: readonly F[],
  n = 10,
): { lasQueMas: F[]; lasQueMenos: F[] } {
  const lasQueMas = [...conIngreso].sort((a, b) => b.margen - a.margen).slice(0, n);
  const arriba = new Set(lasQueMas.map((f) => f.clienteId));
  const lasQueMenos = [...conIngreso, ...sinIngreso].filter((f) => !arriba.has(f.clienteId)).sort((a, b) => a.margen - b.margen).slice(0, n);
  return { lasQueMas, lasQueMenos };
}

const veces = (x: number) => x.toLocaleString("es-CR", { maximumFractionDigits: 1 });
const porciento = (x: number) => `${Math.round(x * 100)} %`;

/**
 * Contra qué se compara la meta. La pantalla compara contra el último año completo, y la copia de facturas de antes de
 * `primerAnio` está incompleta: esa base no sirve. Con la meta de un año que viene, se compara contra el cierre del año en
 * curso (lo facturado más lo programado). Con la meta del año en curso (desde el 1 de enero), lo que dice algo es cuánto
 * lleva de ella: «la meta son 115 veces lo que lleva enero» no sirve para nada. `lleva` es lo que lleva el año en curso
 * con la medida de la barra y con el ingreso de Smarteam (null si no se mide).
 */
export function comparacionesDeLaMeta(o: {
  meta: { anio: number; montoUsd: number };
  enCurso: { anio: number; facturado: number; porFacturar: number } | null;
  base: { anio: number; usd: number } | null;
  crecimiento: number | null;
  primerAnio: number;
  /** Cuántos meses de facturas tiene la copia del año base, en palabras («facturas en 9 de 12 meses»). */
  mesesDeLaBase: string;
  lleva: { barra: number; ingreso: number | null };
  usd: (n: number) => string;
}): Record<string, string> {
  const { meta, enCurso, base, usd } = o;
  const out: Record<string, string> = {};
  const cierre = enCurso ? enCurso.facturado + enCurso.porFacturar : 0;
  if (enCurso) out.esteAnio = `${enCurso.anio}: lleva ${usd(enCurso.facturado)} y tiene ${usd(enCurso.porFacturar)} programados por facturar.`;
  const delAnioEnCurso = !!enCurso && enCurso.anio >= meta.anio;
  if (enCurso && !delAnioEnCurso && cierre > 0) {
    out.contraEsteAnio = `La meta es ${porciento(meta.montoUsd / cierre - 1)} más que los ${usd(cierre)} con que cerraría ${enCurso.anio} si se factura lo programado (${veces(meta.montoUsd / cierre)} veces), con esta misma medida.`;
  }
  if (enCurso && delAnioEnCurso && meta.montoUsd > 0) {
    out.avance = `Lleva ${usd(o.lleva.barra)} de los ${usd(meta.montoUsd)} (${porciento(o.lleva.barra / meta.montoUsd)}) con la medida de la barra${o.lleva.ingreso !== null ? `; con el ingreso de Smarteam, ${usd(o.lleva.ingreso)} (${porciento(o.lleva.ingreso / meta.montoUsd)})` : ""}. Con lo programado por facturar llegaría a ${usd(cierre)} (${porciento(cierre / meta.montoUsd)}), con la medida de la barra.`;
  }
  if (base && o.crecimiento !== null) {
    out.contraElUltimoAnio =
      base.anio < o.primerAnio
        ? `La pantalla compara contra ${base.anio} («${porciento(o.crecimiento)} más que los ${usd(base.usd)}»), pero la copia de facturas de ${base.anio} está incompleta (${o.mesesDeLaBase}): no sirve de base. ${out.contraEsteAnio ? "Usa contraEsteAnio y dilo." : "No hay otro año completo para comparar: dilo."}`
        : `${porciento(o.crecimiento)} más que los ${usd(base.usd)} de ${base.anio} (el último año completo, con esta misma medida).`;
  }
  // Las veces con una y otra medida, solo con la meta de un año que viene: con la del año en curso, lo dice el avance.
  if (enCurso && !delAnioEnCurso && o.lleva.barra > 0 && o.lleva.ingreso !== null && o.lleva.ingreso > 0) {
    out.siLaMetaSeMidieraConElIngreso = `Con la medida de la barra, ${usd(meta.montoUsd)} son ${veces(meta.montoUsd / o.lleva.barra)} veces lo que lleva ${enCurso.anio} hasta hoy; con el ingreso de Smarteam serían ${veces(meta.montoUsd / o.lleva.ingreso)} veces. Con qué medida se cuenta la meta lo decide dirección: todavía no está decidido.`;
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

/**
 * Qué hace `finanzas_cargar_saldo` con un saldo pedido (la única herramienta que escribe en la caja; su lógica, sin base,
 * para poder probarla). Un día que no llegó no se carga; Mercury tampoco (lo trae la copia diaria); con otro saldo ese día,
 * sin `reemplazar` no se pisa; con el MISMO monto no se escribe (pisaría quién lo cargó y su nota sin cambiar nada).
 */
export type QueHacerConElSaldo = "futura" | "de-mercury" | "pide-reemplazar" | "igual" | "guardar";

export function queHacerConElSaldo(p: {
  hoy: string;
  fecha: string;
  esDeMercury: boolean;
  anterior: number | null;
  monto: number;
  reemplazar?: boolean;
}): QueHacerConElSaldo {
  if (p.fecha > p.hoy) return "futura";
  if (p.esDeMercury) return "de-mercury";
  if (p.anterior === null) return "guardar";
  if (Math.abs(p.anterior - p.monto) < 0.005) return "igual";
  return p.reemplazar ? "guardar" : "pide-reemplazar";
}

// ── Las facturas que ninguna cuota explica (16 dic, ciclo 6) ────────────────────────────────────────────────────────────

/** Una factura de Odoo o Mercury, con lo justo para ver si alguna cuota de Cobranza la explica. */
export interface FacturaParaLasCuotas {
  fuente: string;
  /** El id de la factura en la copia (FacturaOdoo o FacturaMercury). */
  id: string;
  numero: string;
  esNota: boolean;
  /** En dólares, al tipo de cambio de su mes. */
  porCobrar: number;
  cuentaId: string | null;
  /** La razón social de la factura. */
  cliente: string;
  fechaISO: string;
}

/** La clave con que Finanzas › Conciliación nombra la fila de una factura: `f:<id>` (Odoo) o `fm:<id>` (Mercury). */
export function claveDeConciliacion(x: Pick<FacturaParaLasCuotas, "fuente" | "id">): string {
  return `${x.fuente === "MERCURY" ? "fm" : "f"}:${x.id}`;
}

/**
 * Las líneas de Finanzas › Conciliación que dicen que ninguna cuota explica una factura: sin un cobro que la explique, o
 * de un cliente que no está en ninguna cuenta de Nexus (Odoo y Mercury).
 */
export const LINEAS_SIN_CUOTA: ReadonlySet<string> = new Set(["ODOO-FACTURA-SIN-COBRO", "MERCURY-FACTURA-SIN-COBRO", "ODOO-SIN-CUENTA", "MERCURY-SIN-CUENTA"]);

/** Lo que Conciliación tiene pendiente de cada documento: su clave (`f:`, `fm:`, `c:`…) → los códigos de sus líneas. */
export type LoPendienteEnConciliacion = ReadonlyMap<string, readonly string[]>;

/**
 * Las líneas de Finanzas › Conciliación (Odoo y Mercury, como las arman sus detectores), por documento: la clave de cada
 * fila pendiente y la de cada documento que nombra (una fila de «sin cuenta» de Mercury es un cliente con todas sus
 * facturas). Lo desestimado ya no está: la línea lo saca de sus filas.
 */
export function loPendientePorDocumento(
  lineas: ReadonlyArray<{ codigo: string; items: ReadonlyArray<{ fila?: { clave: string; documentos: ReadonlyArray<{ clave: string }> } }> }>,
): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const l of lineas) {
    for (const i of l.items) {
      if (!i.fila) continue;
      for (const k of new Set([i.fila.clave, ...i.fila.documentos.map((d) => d.clave)])) {
        const cs = out.get(k) ?? [];
        if (!cs.includes(l.codigo)) cs.push(l.codigo);
        out.set(k, cs);
      }
    }
  }
  return out;
}

/**
 * Las facturas que ninguna cuota de Cobranza explica, con LA regla de Finanzas › Conciliación: las que tiene pendientes en
 * «Facturas de Odoo sin un cobro que las explique», «… de Mercury que ningún cobro de Nexus tiene» y las dos de «sin
 * cuenta en Nexus». Esa regla empareja por número y por monto (también sumando cuotas), deja fuera la historia, lo liberado,
 * lo anulado, lo que alguien desestimó y los clientes de Mercury marcados «No es cliente nuestro». Sin las notas de
 * crédito. Hasta el 16 dic el conector miraba solo el número (Transportes Juanva, TEC · AE) y sumaba siempre las de un
 * cliente sin cuenta, aunque Conciliación no las listara.
 */
export function facturasSinCuota<T extends FacturaParaLasCuotas>(docs: readonly T[], pendiente: LoPendienteEnConciliacion): T[] {
  return docs.filter((x) => !x.esNota && (pendiente.get(claveDeConciliacion(x)) ?? []).some((c) => LINEAS_SIN_CUOTA.has(c)));
}

/** En qué línea de Conciliación está un documento y qué se hace ahí, en palabras («No hay una cuota … → Cargar la cuota …»). */
export function dondeEstaEnConciliacion(codigos: readonly string[] | undefined): string {
  if (!codigos?.length) return "Conciliación no tiene nada pendiente de ella: alguna cuota la explica (puede estar cobrada en Nexus y sin pagar en Odoo o Mercury, o alguien la marcó «está bien así»). Se mira en la cuota con ese número, en el cronograma de la cuenta.";
  return codigos.map((c) => (DE_LA_LINEA[c] ? `${DE_LA_LINEA[c].razon} → ${DE_LA_LINEA[c].queHacer}` : `En la línea ${c} de Conciliación`)).join(". ");
}

/**
 * Los años de facturas que mira lo que nos deben: desde `desde` (el primero con la copia de Odoo que se usa) hasta este, y
 * al menos el anterior. El 1 de enero una factura sin pagar del año anterior al anterior no puede desaparecer.
 */
export function aniosDeLaDeuda(anio: number, desde: number): number[] {
  const out: number[] = [];
  for (let a = Math.min(desde, anio - 1); a <= anio; a++) out.push(a);
  return out;
}

/** Una factura sin cuota que ya está cargada como comisión de un aliado o ingreso variable: no le falta una cuota. */
export interface FacturaYaCargadaEnOtroLado {
  numero: string;
  cliente: string;
  porCobrar: number;
  /** Dónde está: «la comisión de … de octubre de 2026», «el ingreso variable …». */
  en: string;
}

export interface DeudaSinCuotaDeUnCliente {
  cliente: string;
  /** null: la factura no está ligada a ninguna cuenta de Nexus (va por la razón social). */
  cuentaId: string | null;
  facturas: number;
  porCobrar: number;
  /** AAAA-MM-DD de la factura sin pagar más vieja. */
  desde: string;
}

/**
 * Lo que se debe según las facturas sin cuota y sin pagar, por cliente (de la que más debe a la que menos). Las que ya están
 * cargadas como comisión de un aliado o ingreso variable (`yaCargadas`, por número: el fondo de mercadeo de Insider) van
 * aparte: Conciliación las lista, pero no les falta una cuota y no se cobran desde Cobranza.
 */
export function deudaSinCuotaPorCliente(
  sinCuota: readonly FacturaParaLasCuotas[],
  nombreDeCuenta: ReadonlyMap<string, string>,
  yaCargadas: ReadonlyMap<string, string> = new Map(),
): { facturas: number; total: number; porCliente: DeudaSinCuotaDeUnCliente[]; enOtroLado: FacturaYaCargadaEnOtroLado[] } {
  const enOtroLado: FacturaYaCargadaEnOtroLado[] = [];
  const sinPagar = sinCuota.filter((x) => {
    if (!(x.porCobrar > 0.005)) return false;
    const en = yaCargadas.get(normalizarNumero(x.numero));
    if (en) enOtroLado.push({ numero: x.numero.trim(), cliente: (x.cuentaId && nombreDeCuenta.get(x.cuentaId)) || x.cliente, porCobrar: Math.round(x.porCobrar * 100) / 100, en });
    return !en;
  });
  const por = new Map<string, DeudaSinCuotaDeUnCliente>();
  for (const x of sinPagar) {
    const nombre = (x.cuentaId && nombreDeCuenta.get(x.cuentaId)) || x.cliente;
    const clave = x.cuentaId && nombreDeCuenta.has(x.cuentaId) ? x.cuentaId : `razon:${normalizarNombre(x.cliente)}`;
    const g = por.get(clave) ?? { cliente: nombre, cuentaId: x.cuentaId && nombreDeCuenta.has(x.cuentaId) ? x.cuentaId : null, facturas: 0, porCobrar: 0, desde: x.fechaISO };
    g.facturas += 1;
    g.porCobrar += x.porCobrar;
    if (x.fechaISO < g.desde) g.desde = x.fechaISO;
    por.set(clave, g);
  }
  const r2 = (n: number) => Math.round(n * 100) / 100;
  return {
    facturas: sinPagar.length,
    total: r2(sinPagar.reduce((n, x) => n + x.porCobrar, 0)),
    porCliente: [...por.values()].map((g) => ({ ...g, porCobrar: r2(g.porCobrar) })).sort((a, b) => b.porCobrar - a.porCobrar || a.cliente.localeCompare(b.cliente)),
    enOtroLado: enOtroLado.sort((a, b) => b.porCobrar - a.porCobrar),
  };
}

/** Qué revisar de una factura que ninguna cuota explica: lo dicen la cuenta y el total de lo que nos deben. */
export const QUE_REVISAR_DE_UNA_FACTURA_SIN_CUOTA = [
  "Si es de un servicio vigente: falta cargar ese servicio o su plan de pago en Cobranza, o anotarle el número de la factura a la cuota que le toca.",
  "Si la factura es de otro cliente: se arregla en Finanzas › Conciliación › Emparejar.",
  "Si es algo que Nexus no planifica: se desestima la fila en Finanzas › Conciliación (Facturas de Odoo sin un cobro que las explique) con el motivo.",
  "Si es de un aliado (su comisión o un fondo de mercadeo): se carga en Finanzas › Comisiones de aliados o Ingresos variables con el número de la factura, y pasa a la lista aparte (no le falta una cuota).",
] as const;

// ── Lo vendido a una cuenta (16 dic, ciclo 8) ──────────────────────────────────────────────────────────────────────────

/** Una venta ganada de la cuenta, con lo justo. `monto` en `moneda` (dólares si HubSpot lo convirtió). */
export interface VentaDeLaCuenta {
  trato: string;
  fecha: string;
  monto: number | null;
  moneda: string;
  tipoDeNegocio: string | null;
}

const NOMBRE_DEL_TIPO_DE_NEGOCIO: Record<string, string> = { NUEVO: "cliente nuevo", EXPANSION: "expansión", RENOVACION: "renovación" };

/**
 * Lo vendido a una cuenta en HubSpot, por año de cierre: este y el anterior, con las últimas ventas. Es lo FIRMADO, no lo
 * facturado: se muestra al lado de las facturas, nunca sumado ni restado.
 */
export function vendidoDeLaCuenta(ventas: readonly VentaDeLaCuenta[], anio: number) {
  const delAnio = (a: number) => {
    const vs = ventas.filter((v) => v.fecha.startsWith(`${a}-`));
    const conMonto = vs.filter((v) => v.monto !== null);
    return {
      anio: a,
      ventas: vs.length,
      monto: montosPorMoneda(sumarPorMoneda(conMonto.map((v) => ({ monto: v.monto!, moneda: v.moneda })))),
      ...(vs.length > conMonto.length ? { sinMontoEnHubspot: vs.length - conMonto.length } : {}),
    };
  };
  return {
    esteAnio: delAnio(anio),
    elAnterior: delAnio(anio - 1),
    ultimas: [...ventas]
      .sort((a, b) => b.fecha.localeCompare(a.fecha))
      .slice(0, 8)
      .map((v) => `${v.fecha} · ${v.trato} · ${v.monto === null ? "sin monto en HubSpot" : monto(v.monto, v.moneda)} · ${v.tipoDeNegocio ? NOMBRE_DEL_TIPO_DE_NEGOCIO[v.tipoDeNegocio] ?? v.tipoDeNegocio : "sin tipo en HubSpot"}`),
  };
}
