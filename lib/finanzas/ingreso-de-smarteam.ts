/**
 * lib/finanzas/ingreso-de-smarteam.ts — UNA definición del ingreso de Smarteam (2026-12-16, Elías). PURO: sin Prisma, sin
 * red, sin reloj.
 *
 * Para kölbi circulaban tres porcentajes (25, 30 y 44 %) porque cada uno medía algo distinto: solo el servicio, el
 * servicio con las licencias, o las cuotas. Desde hoy el número de Nexus es uno:
 *
 *   INGRESO DE SMARTEAM = lo facturado como servicio (las facturas de Odoo y Mercury, las notas de crédito restan, sin
 *   las licencias que se le pagan a HubSpot) + las comisiones de aliados con monto confirmado (Comisiones de aliados, por
 *   la fecha de la comisión). En dólares, al tipo de cambio de cada mes.
 *
 * ── LAS PIEZAS ─────────────────────────────────────────────────────────────────────────────────────────────────────
 *  · El servicio sale de los documentos del año (lib/finanzas/documentos.ts): la misma clase de factura que Conciliación
 *    y que la fuente «con facturas» del punto de equilibrio. Las comisiones con factura NO se suman: son la misma plata
 *    que la comisión de aliados (lo dice documentos.ts).
 *  · Las comisiones son las del punto de equilibrio (`partnership` de cada mes: monto confirmado, cobrada o no). Las
 *    estimadas no entran: se dicen aparte, como en la pantalla.
 *  · HubSpot paga el trimestre en un solo monto. Para verlo por cliente, cada pago se reparte entre las cuentas con la
 *    comisión que HubSpot Partner proyecta para cada una (la que quedó guardada con ese pago o, si no, la de la copia de
 *    hoy con los meses que cuentan): es un ESTIMADO y se dice. Las demás comisiones (Atom Chat, Cooby…) no son de un
 *    cliente: van en su fila.
 *
 * ⛔ INTERNO: la comisión por cuenta es dato de partner (lib/cobranza/comision-hubspot.ts). Nunca va a un documento del
 * cliente.
 */
import {
  DIA_DE_PAGO_HUBSPOT,
  DIAS_DE_TOLERANCIA_DE_LA_FECHA,
  MESES_DE_PAGO_HUBSPOT,
  estimarComisionDeHubspot,
  pagoDeLaFecha,
  type CuentaConComision,
  type DetalleDePartner,
  type PagoDeHubspot,
} from "@/lib/cobranza/comision-hubspot";
import { facturasQueCuentanDosVeces, normalizarNumero, type ClaseDeFactura } from "./clase-de-factura";
import { juntarYaCargados, type NumerosYaCargados } from "./numeros-ya-cargados";

const round2 = (n: number) => Math.round(n * 100) / 100;
const pct = (n: number, de: number) => (de > 0 ? Math.round((n / de) * 1000) / 10 : 0);

export const DEFINICION_DEL_INGRESO =
  "Ingreso de Smarteam = lo facturado como servicio (facturas de Odoo y Mercury; las notas de crédito restan; sin las licencias que se le pagan a HubSpot) + las comisiones de aliados con monto confirmado (Finanzas › Comisiones de aliados, por la fecha de la comisión; las estimadas van aparte). Sin los ingresos variables (el fondo de mercadeo de un aliado): suman a la caja y no a los ingresos, como en el Punto de equilibrio. En dólares, al tipo de cambio de cada mes.";

/** Las otras medidas que circulan, y en qué se diferencian del ingreso de Smarteam: para cuando alguien pide otra. */
export const OTRAS_MEDIDAS: ReadonlyArray<{ medida: string; enQueSeDiferencia: string }> = [
  {
    medida: "Solo el servicio facturado",
    enQueSeDiferencia: "No suma las comisiones de aliados. Sirve para ver lo que factura Smarteam, no todo lo que gana.",
  },
  {
    medida: "Lo facturado con licencias",
    enQueSeDiferencia:
      "Suma las licencias que se revenden, que es plata que se le pasa a HubSpot. Infla el peso de quien compra licencias por medio de Smarteam (kölbi, sobre todo).",
  },
  {
    medida: "Lo facturado del Punto de equilibrio",
    enQueSeDiferencia:
      "Mientras «Usar las facturas» esté apagado, sale de las cuotas de Cobranza: no ve las facturas que ninguna cuota nombra y cuenta cada cuota en su mes. Las comisiones van aparte.",
  },
  {
    medida: "Lo vendido",
    enQueSeDiferencia:
      "Es lo ganado en HubSpot por la fecha de cierre del trato: lo firmado, no lo facturado. Un trato se factura en los meses que siguen.",
  },
];

/** Lo que va en toda respuesta que da el ingreso: la definición y las otras medidas. */
export const QUE_MIDE_EL_INGRESO = { definicion: DEFINICION_DEL_INGRESO, otrasMedidas: OTRAS_MEDIDAS } as const;

export const METODO_DEL_REPARTO_DE_HUBSPOT =
  "Estimado: HubSpot paga cada trimestre en un solo monto. Nexus lo reparte por cuenta con la comisión que HubSpot Partner proyecta para cada una (la que quedó guardada con ese pago o, si no, la de la copia de hoy, solo por los meses en que la venta ya existía).";

// ── El reparto de la comisión de HubSpot ───────────────────────────────────────────────────────────────────────────

/** Un pago de HubSpot con monto confirmado. */
export interface PagoConfirmadoDeHubspot {
  /** AAAA-MM-DD, la fecha de la comisión. */
  fecha: string;
  /** En dólares. */
  monto: number;
  /** El estimado por cuenta que quedó guardado con el pago, si lo armó el job de Partner. */
  detalle: DetalleDePartner | null;
}

export interface ComisionDeHubspotDeUnaCuenta {
  clientId: string | null;
  nombre: string;
  monto: number;
}

export interface RepartoDeHubspot {
  /** Lo que se repartió (la suma de los pagos que tenían con qué repartirse). */
  total: number;
  /** Por cliente de Nexus (clientId) o, si la cuenta de Partner no tiene cliente, por su nombre (`partner:…`). */
  porCuenta: Map<string, ComisionDeHubspotDeUnaCuenta>;
  /** Pagos que no se pudieron repartir: la copia de Partner no trae cuentas con comisión. */
  sinRepartir: number;
}

/** El pago de HubSpot de una fecha: el día exacto o, si se movió, el más cercano a menos de 45 días. */
export function pagoMasCercano(fechaISO: string): PagoDeHubspot | null {
  const exacto = pagoDeLaFecha(fechaISO);
  if (exacto) return exacto;
  const anio = Number(fechaISO.slice(0, 4));
  const t = Date.parse(`${fechaISO}T00:00:00Z`);
  let mejor: { pago: PagoDeHubspot; dias: number } | null = null;
  for (const a of [anio - 1, anio, anio + 1]) {
    for (const m of MESES_DE_PAGO_HUBSPOT) {
      const pago = pagoDeLaFecha(`${a}-${String(m + 1).padStart(2, "0")}-${String(DIA_DE_PAGO_HUBSPOT).padStart(2, "0")}`)!;
      const dias = Math.abs(Date.parse(`${pago.fecha}T00:00:00Z`) - t) / 86_400_000;
      if (dias <= DIAS_DE_TOLERANCIA_DE_LA_FECHA && (!mejor || dias < mejor.dias)) mejor = { pago, dias };
    }
  }
  return mejor?.pago ?? null;
}

/** Los pesos de un pago: lo guardado con él o, si no, el estimado de su trimestre con la copia de hoy. */
function pesosDelPago(p: PagoConfirmadoDeHubspot, cuentas: readonly CuentaConComision[]): Array<{ clientId: string | null; nombre: string; peso: number }> {
  const guardados = (p.detalle?.cuentas ?? []).filter((c) => c.aporte > 0);
  // Una cuenta que ese día no tenía cliente de Nexus y hoy sí: va con su cliente, no partida en otra fila.
  const clienteDeHoy = new Map(cuentas.flatMap((c) => (c.clientId ? [[c.id, c.clientId] as const] : [])));
  if (guardados.length) return guardados.map((c) => ({ clientId: c.clientId ?? clienteDeHoy.get(c.id) ?? null, nombre: c.nombre, peso: c.aporte }));
  const pago = pagoMasCercano(p.fecha);
  const estimado = pago
    ? estimarComisionDeHubspot(cuentas, pago).cuentas.map((c) => ({ clientId: c.clientId, nombre: c.nombre, peso: c.aporte }))
    : cuentas.filter((c) => (c.comisionMensual ?? 0) > 0 && (c.moneda ?? "USD").toUpperCase() === "USD").map((c) => ({ clientId: c.clientId, nombre: c.nombre, peso: c.comisionMensual! }));
  return estimado.filter((c) => c.peso > 0);
}

/** Reparte cada pago de HubSpot entre las cuentas, en proporción a lo que Partner proyecta de cada una. */
export function repartirComisionesDeHubspot(pagos: readonly PagoConfirmadoDeHubspot[], cuentas: readonly CuentaConComision[]): RepartoDeHubspot {
  const crudo = new Map<string, ComisionDeHubspotDeUnaCuenta>();
  let total = 0;
  let sinRepartir = 0;
  for (const p of pagos) {
    if (!(p.monto > 0)) continue;
    const pesos = pesosDelPago(p, cuentas);
    const suma = pesos.reduce((n, c) => n + c.peso, 0);
    if (!(suma > 0)) {
      sinRepartir = round2(sinRepartir + p.monto);
      continue;
    }
    total += p.monto;
    for (const c of pesos) {
      const clave = c.clientId ?? `partner:${c.nombre}`;
      const g = crudo.get(clave) ?? { clientId: c.clientId, nombre: c.nombre, monto: 0 };
      g.monto += (p.monto * c.peso) / suma;
      crudo.set(clave, g);
    }
  }
  const porCuenta = new Map([...crudo].map(([k, g]) => [k, { ...g, monto: round2(g.monto) }] as const));
  return { total: round2(total), porCuenta, sinRepartir };
}

// ── El ingreso del año, por cliente ────────────────────────────────────────────────────────────────────────────────

/** Un documento del año con lo justo: su cuenta (y el cliente de esa cuenta) y lo facturado en dólares. */
export interface DocumentoParaElIngreso {
  /** El cliente de Nexus de la cuenta de cobro de la factura. null: la factura no está ligada a ninguna cuenta. */
  clientId: string | null;
  /** El nombre con que se muestra: el de la cuenta en Nexus o, sin cuenta, la razón social de la factura. */
  cliente: string;
  /** null: es de otro año (está por sus pagos) o su mes no tiene tasa. */
  facturado: { servicio: number; licencias: number } | null;
  numero?: string;
  /** El mes de la factura (AAAA-MM), para el servicio de cada mes. */
  periodo?: string;
  /**
   * La comisión de aliado o el ingreso variable que ya nombra esta factura por su número, si la factura además cuenta
   * como venta (servicio o licencia, confirmada o por confirmar). Es la misma plata: ya está en las comisiones (o no es
   * venta), así que no se suma al servicio. La regla de INV67 (`facturasQueCuentanDosVeces`).
   */
  yaCargadaEn?: string | null;
}

/** Una factura que no se sumó al servicio porque su plata ya está en una comisión o en un ingreso variable. */
export interface FacturaYaCargada {
  numero: string;
  cliente: string;
  /** Servicio y licencias de la factura, en dólares. */
  monto: number;
  en: string;
}

export interface IngresoDeUnCliente {
  clientId: string | null;
  cliente: string;
  servicio: number;
  licencias: number;
  /** La comisión de HubSpot que le toca, estimada (ver METODO_DEL_REPARTO_DE_HUBSPOT). */
  comisionDeHubspot: number;
  /** servicio + comisionDeHubspot. */
  ingreso: number;
  /** Su parte del ingreso de Smarteam del año, en %. */
  parte: number;
  /** Su parte de lo facturado como servicio (la medida «solo servicio»). */
  parteSoloServicio: number;
  /** Su parte de lo facturado con licencias. */
  parteConLicencias: number;
}

export interface IngresoDelAnio {
  servicio: number;
  licencias: number;
  /** Las comisiones de aliados confirmadas del año (todas). */
  comisiones: number;
  /** De esas, las de HubSpot repartidas por cuenta. */
  comisionesDeHubspot: number;
  /** De esas, las que no son de un cliente: las de otros aliados y lo de HubSpot que no se pudo repartir. */
  comisionesSinCliente: number;
  /** servicio + comisiones. */
  ingreso: number;
  /** Las comisiones estimadas del año: no entran al ingreso. */
  comisionesEstimadas: number;
  /** Facturas que no se suman al servicio: su plata ya está en una comisión de aliado o en un ingreso variable. */
  yaCargadas: { total: number; facturas: FacturaYaCargada[] };
  /** El servicio facturado de cada mes (AAAA-MM), con la misma regla que el del año. */
  servicioPorMes: Record<string, number>;
  /** De mayor a menor ingreso. */
  clientes: IngresoDeUnCliente[];
  /** Cuánto se llevan los 1, 3, 5 y 10 primeros, en % del ingreso. */
  primeros: { "1": number; "3": number; "5": number; "10": number };
}

const normalizar = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

/**
 * El ingreso de Smarteam del año, en total y por cliente. `comisiones` y `comisionesEstimadas` son los totales del año del
 * punto de equilibrio (en dólares); `hubspot`, el reparto de los pagos confirmados de HubSpot del año. Lo de HubSpot
 * nunca puede pasar del total de comisiones: si pasa (un pago en otra moneda, una fila mal), se recorta en el total y en
 * cada cliente por igual, y `comisionesSinCliente` queda en cero. Una factura cuya plata ya está en una comisión o en un
 * ingreso variable (`yaCargadaEn`) no suma al servicio: va a `yaCargadas`.
 */
/**
 * Las facturas del año cuya plata ya está en una comisión de aliado o en un ingreso variable: id → dónde está. Es la regla
 * de INV67 contando también las por confirmar (casi todas lo están): con las comisiones del Punto de equilibrio sumadas,
 * contarían dos veces. Sin las anuladas en Odoo (`anuladas`, sus números): una factura revertida y su nota de crédito se
 * cancelan solas, y sacar solo la factura dejaría la nota restando.
 */
export function facturasYaCargadasEnElIngreso(
  docs: ReadonlyArray<{ id: string; fuente: string; numero: string; clase: ClaseDeFactura }>,
  numeros: Pick<NumerosYaCargados, "deComisiones" | "deIngresosVariables">,
  anuladas: ReadonlySet<string>,
): Map<string, string> {
  const anuladasLimpias = new Set([...anuladas].map(normalizarNumero));
  const vivas = docs.filter((d) => !(d.fuente === "ODOO" && anuladasLimpias.has(normalizarNumero(d.numero))));
  return new Map(
    facturasQueCuentanDosVeces(
      vivas.map((d) => ({ id: d.id, numero: d.numero, clasificacion: { clase: d.clase } })),
      juntarYaCargados(numeros),
      { contarLasPorConfirmar: true },
    ).map((d) => [d.id, d.tambienEn] as const),
  );
}

export function armarIngresoDelAnio(input: {
  documentos: readonly DocumentoParaElIngreso[];
  /**
   * null: no se cargaron (quien pregunta no tiene la Caja y la respuesta no da el total). Entonces lo de HubSpot de cada
   * cliente no se recorta: no hay contra qué.
   */
  comisiones: number | null;
  comisionesEstimadas: number;
  hubspot: RepartoDeHubspot;
  /** El nombre de cada cliente de Nexus, para las cuentas de Partner que no facturaron este año. */
  nombres: ReadonlyMap<string, string>;
}): IngresoDelAnio {
  const por = new Map<string, { clientId: string | null; cliente: string; servicio: number; licencias: number; comisionDeHubspot: number }>();
  const fila = (clave: string, clientId: string | null, cliente: string) => {
    const g = por.get(clave) ?? { clientId, cliente, servicio: 0, licencias: 0, comisionDeHubspot: 0 };
    por.set(clave, g);
    return g;
  };
  const yaCargadas: FacturaYaCargada[] = [];
  const servicioPorMes: Record<string, number> = {};
  for (const d of input.documentos) {
    if (!d.facturado) continue;
    if (d.yaCargadaEn) {
      yaCargadas.push({ numero: d.numero ?? "", cliente: d.cliente, monto: round2(d.facturado.servicio + d.facturado.licencias), en: d.yaCargadaEn });
      continue;
    }
    if (d.periodo) servicioPorMes[d.periodo] = round2((servicioPorMes[d.periodo] ?? 0) + d.facturado.servicio);
    const g = d.clientId ? fila(d.clientId, d.clientId, d.cliente) : fila(`nombre:${normalizar(d.cliente)}`, null, d.cliente);
    g.servicio += d.facturado.servicio;
    g.licencias += d.facturado.licencias;
  }
  const comisiones = round2(input.comisiones ?? input.hubspot.total);
  // Si lo de HubSpot pasa del total de comisiones, cada cliente se recorta en la misma proporción que el total: si no, las
  // partes podrían sumar más del 100 %.
  const recorte = input.comisiones !== null && input.hubspot.total > comisiones && input.hubspot.total > 0 ? Math.max(0, comisiones) / input.hubspot.total : 1;
  for (const [clave, h] of input.hubspot.porCuenta) {
    const nombre = (h.clientId && input.nombres.get(h.clientId)) || h.nombre;
    fila(clave, h.clientId, nombre).comisionDeHubspot += h.monto * recorte;
  }
  const servicio = round2([...por.values()].reduce((n, g) => n + g.servicio, 0));
  const licencias = round2([...por.values()].reduce((n, g) => n + g.licencias, 0));
  const comisionesDeHubspot = round2(Math.min(input.hubspot.total, comisiones));
  const ingreso = round2(servicio + comisiones);
  const clientes = [...por.values()]
    .map((g) => ({ ...g, ingreso: g.servicio + g.comisionDeHubspot }))
    .filter((g) => Math.abs(g.ingreso) >= 0.005 || Math.abs(g.licencias) >= 0.005)
    .sort((a, b) => b.ingreso - a.ingreso || a.cliente.localeCompare(b.cliente))
    .map((g) => ({
      clientId: g.clientId,
      cliente: g.cliente,
      servicio: round2(g.servicio),
      licencias: round2(g.licencias),
      comisionDeHubspot: round2(g.comisionDeHubspot),
      ingreso: round2(g.ingreso),
      parte: pct(g.ingreso, ingreso),
      parteSoloServicio: pct(g.servicio, servicio),
      parteConLicencias: pct(g.servicio + g.licencias, servicio + licencias),
    }));
  const parteDe = (k: number) => pct(clientes.slice(0, k).reduce((n, g) => n + g.ingreso, 0), ingreso);
  return {
    servicio,
    licencias,
    comisiones,
    comisionesDeHubspot,
    comisionesSinCliente: round2(Math.max(0, comisiones - comisionesDeHubspot)),
    ingreso,
    comisionesEstimadas: round2(input.comisionesEstimadas),
    yaCargadas: { total: round2(yaCargadas.reduce((n, f) => n + f.monto, 0)), facturas: yaCargadas.sort((a, b) => b.monto - a.monto) },
    servicioPorMes,
    clientes,
    primeros: { "1": parteDe(1), "3": parteDe(3), "5": parteDe(5), "10": parteDe(10) },
  };
}

/** La fila de un cliente en el ingreso del año, por su id de Nexus. */
export function ingresoDelCliente(i: IngresoDelAnio, clientId: string): IngresoDeUnCliente | null {
  return i.clientes.find((c) => c.clientId === clientId) ?? null;
}
