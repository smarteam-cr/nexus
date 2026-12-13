/**
 * lib/cobranza/pagos-de-facturas.ts — los pagos de cada factura (`PagoDeFactura`): qué se escribe y qué cuenta como
 * cobrado (2026-12-13, plan «Finanzas sin diferencias», paso 2). PURO: sin Prisma, sin red, sin reloj.
 *
 * Los escriben solas las copias horarias de Odoo y de Mercury (las dos en lib/cobranza/pagos-de-facturas-copia.ts).
 * Acá vive lo que las dos comparten: el corte de la primera carga, la comparación entre lo guardado y lo leído, el
 * freno de los deshechos en masa y la regla de qué pago es cobrado.
 *
 * ⚠ Hasta el paso 5 del plan nadie lee esta tabla para mostrar nada: lo cobrado sigue saliendo de las cuotas.
 */
import { sociedadPorTexto, type SociedadPropiaDTO } from "@/lib/sociedades/sociedades";

/**
 * El primer día de los pagos que se guardan. La primera carga va de octubre de 2025 a hoy (plan, paso 2): un pago
 * anterior no se guarda, aunque sea de una factura que todavía se paga.
 */
export const PAGOS_DESDE = "2025-10-01";

export type FuenteDePago = "ODOO" | "MERCURY";
/** Qué saldó la factura. Una nota de crédito la salda sin que entre plata. */
export type TipoDePago = "PAGO" | "NOTA_DE_CREDITO" | "OTRO";
/** De dónde sale el día. En Mercury, el mismo orden de confianza del libro (lib/cobranza/libro/hechos.ts › `DiaDeMercury`). */
export type OrigenDelDia = "CONCILIACION" | "DEPOSITO_POR_NOMBRE" | "DEPOSITO_POR_MONTO" | "VISTA_PAGADA";
export type EstadoDelPago = "VIGENTE" | "DESHECHO";

/** Un pago como lo da la fuente, ya en el idioma de Nexus. */
export interface PagoLeido {
  /** El id de la fila en la fuente (Odoo: la conciliación; Mercury: la factura). Único por fuente. */
  idExterno: string;
  /** La factura en Nexus (`FacturaOdoo.id` o `FacturaMercury.id`). */
  facturaId: string;
  /** El pago entero en la fuente, compartido por las facturas que paga. null = Mercury sin depósito. */
  pagoExterno: string | null;
  /** `YYYY-MM-DD`. */
  fecha: string;
  /** En la moneda de la factura. */
  monto: number;
  moneda: string;
  tipo: TipoDePago;
  origen: OrigenDelDia;
  diario: string | null;
}

export interface PagoGuardado extends PagoLeido {
  id: string;
  estadoEspejo: string;
}

export interface CambiosDePagos {
  crear: PagoLeido[];
  /** Los que cambiaron, y los deshechos que la fuente vuelve a dar. */
  actualizar: Array<{ id: string; pago: PagoLeido }>;
  /** Ids de Nexus de los vigentes que la fuente ya no da. */
  deshacer: string[];
}

const centavos = (n: number) => Math.round(n * 100);

/** Lo que, si cambia, reescribe la fila. */
function huella(p: PagoLeido): string {
  return [p.facturaId, p.pagoExterno ?? "", p.fecha, centavos(p.monto), p.moneda, p.tipo, p.origen, p.diario ?? ""].join("|");
}

/**
 * Qué escribir. `leidas` son las facturas (ids de Nexus) cuya lectura fue completa: solo de ellas se deshace un pago
 * vigente que no vino. De una factura que la fuente no devolvió no se concluye nada: el silencio no deshace un pago.
 * Nunca se borra una fila: se marca DESHECHO, y si la fuente lo vuelve a dar, vuelve a VIGENTE.
 */
export function cambiosDePagos(
  previos: readonly PagoGuardado[],
  leidos: readonly PagoLeido[],
  leidas: ReadonlySet<string>,
): CambiosDePagos {
  const out: CambiosDePagos = { crear: [], actualizar: [], deshacer: [] };
  const porId = new Map(previos.map((p) => [p.idExterno, p]));
  const vistos = new Set<string>();
  for (const l of leidos) {
    if (vistos.has(l.idExterno)) continue;
    vistos.add(l.idExterno);
    const previo = porId.get(l.idExterno);
    if (!previo) out.crear.push(l);
    else if (previo.estadoEspejo !== "VIGENTE" || huella(previo) !== huella(l)) out.actualizar.push({ id: previo.id, pago: l });
  }
  for (const p of previos) {
    if (p.estadoEspejo === "VIGENTE" && !vistos.has(p.idExterno) && leidas.has(p.facturaId)) out.deshacer.push(p.id);
  }
  return out;
}

/**
 * Los que se deshacen sin reemplazo (sus ids): su factura no trae ningún pago en esta lectura. Es lo que mide el freno
 * de los deshechos en masa (`esBorradoMasivo`). Una conciliación que el contador deshizo y rehízo trae su pago nuevo y
 * no cuenta: si contara, rehacer la conciliación de una transferencia que paga seis facturas trabaría la copia.
 */
export function deshechosSinReemplazo(c: CambiosDePagos, previos: readonly PagoGuardado[], leidos: readonly PagoLeido[]): string[] {
  const conPago = new Set(leidos.map((l) => l.facturaId));
  const facturaDe = new Map(previos.map((p) => [p.id, p.facturaId]));
  return c.deshacer.filter((id) => !conPago.has(facturaDe.get(id) ?? ""));
}

/** Lo mínimo de la factura para decidir si su pago es cobrado. */
export interface FacturaDelPago {
  montoTotal: number;
  /** El cliente de la factura, como lo da la fuente («Smarteam Consultora LLC»). */
  nombreDelCliente: string;
}

export type PorQueNoEsCobrado = "DESHECHO" | "NO_ES_UN_PAGO" | "EN_CERO" | "ENTRE_SOCIEDADES";

/**
 * Por qué un pago guardado NO es cobrado, o null si lo es (regla 1 del plan: un pago cuenta como cobrado solo si paga
 * una factura de venta). Una factura entre sociedades (el cliente es una empresa de Smarteam, reconocida por los alias
 * de `SociedadPropia`) o en cero no es venta: su pago se guarda y no cuenta. Tampoco cuenta lo que saldó una nota de
 * crédito, ni un pago que la fuente deshizo.
 * ⚠ El paso 4 del plan (`clasificarFactura`) va a decidir la clase de cada factura; cuando exista, esta regla la usa.
 */
export function porQueNoEsCobrado(
  pago: { tipo: string; estadoEspejo: string },
  factura: FacturaDelPago,
  sociedades: ReadonlyArray<Pick<SociedadPropiaDTO, "id" | "alias">>,
): PorQueNoEsCobrado | null {
  if (pago.estadoEspejo !== "VIGENTE") return "DESHECHO";
  if (pago.tipo !== "PAGO") return "NO_ES_UN_PAGO";
  if (centavos(factura.montoTotal) === 0) return "EN_CERO";
  if (sociedadPorTexto([factura.nombreDelCliente], sociedades)) return "ENTRE_SOCIEDADES";
  return null;
}

/** La línea del registro del job con lo que hizo la copia de los pagos («» si la copia no llegó hasta ahí). */
export function textoDeLaCopiaDePagos(
  r: { ok: boolean; facturasLeidas: number; pedidos: number; nuevos: number; actualizados: number; deshechos: number; error: string | null } | undefined,
): string {
  if (!r) return "";
  if (!r.ok) return ` · pagos: FALLÓ (${r.error ?? "?"})`;
  return ` · pagos: ${r.facturasLeidas} facturas leídas en ${r.pedidos} llamadas, ${r.nuevos} nuevos, ${r.actualizados} cambiados, ${r.deshechos} deshechos`;
}

/**
 * El día de la última copia buena de los pagos, desde el resultado que guardó en `CronJobState` (`ultimaBuena`, o `at`
 * si la última salió bien). Tolerante: un Json que no se entiende da null.
 */
export function ultimaCopiaBuenaDePagos(lastResult: unknown): Date | null {
  if (!lastResult || typeof lastResult !== "object") return null;
  const r = lastResult as { ok?: unknown; at?: unknown; ultimaBuena?: unknown };
  const texto = typeof r.ultimaBuena === "string" ? r.ultimaBuena : r.ok === true && typeof r.at === "string" ? r.at : null;
  const d = texto ? new Date(texto) : null;
  return d && Number.isFinite(d.getTime()) ? d : null;
}
