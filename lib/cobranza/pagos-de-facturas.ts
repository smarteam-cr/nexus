/**
 * lib/cobranza/pagos-de-facturas.ts — los pagos de cada factura (`PagoDeFactura`): qué se escribe y qué cuenta como
 * cobrado (2026-12-13, plan «Finanzas sin diferencias», paso 2). PURO: sin Prisma, sin red, sin reloj.
 *
 * Los escriben solas las copias horarias de Odoo y de Mercury (las dos en lib/cobranza/pagos-de-facturas-copia.ts).
 * Acá vive lo que las dos comparten: el corte de la primera carga, la comparación entre lo guardado y lo leído, el
 * freno de los deshechos en masa. Qué pago es cobrado lo decide `porQueNoEsCobrado` (lib/finanzas/documentos.ts), con la
 * clase de su factura.
 *
 * ⚠ Hasta el paso 8 del plan nadie lee esta tabla para mostrar nada: lo cobrado sigue saliendo de las cuotas.
 */
/**
 * El primer día de los pagos que se guardan. La primera carga va de octubre de 2025 a hoy (plan, paso 2): un pago
 * anterior no se guarda, aunque sea de una factura que todavía se paga.
 */
export const PAGOS_DESDE = "2025-10-01";

export type FuenteDePago = "ODOO" | "MERCURY";
/** Qué saldó la factura. Una nota de crédito la salda sin que entre plata. */
export type TipoDePago = "PAGO" | "NOTA_DE_CREDITO" | "OTRO";
/**
 * De dónde sale el día. En Mercury, el mismo orden de confianza del libro (lib/cobranza/libro/hechos.ts › `DiaDeMercury`),
 * más «VENCIMIENTO» (15 dic): pagada sin ningún día, va el vencimiento de la factura, y el día es APROXIMADO
 * (`ORIGEN_APROXIMADO`). El libro no lo usa para cobrar cuotas: solo lo cobrado con facturas.
 */
export type OrigenDelDia = "CONCILIACION" | "DEPOSITO_POR_NOMBRE" | "DEPOSITO_POR_MONTO" | "VISTA_PAGADA" | "VENCIMIENTO";
/** El origen de un día aproximado: quien muestre lo cobrado lo dice aparte. */
export const ORIGEN_APROXIMADO: OrigenDelDia = "VENCIMIENTO";

/**
 * ¿La base acepta el origen aproximado? `defs`: las definiciones del CHECK "PagoDeFactura_origen" (null = no se pudo
 * leer). Sin CHECK no hay nada que lo frene; con uno que no lo nombra, guardar ese pago rompería la copia entera.
 */
export function aceptaElOrigenAproximado(defs: readonly string[] | null): boolean {
  if (!defs) return false;
  return defs.every((d) => d.includes(ORIGEN_APROXIMADO));
}

/**
 * Los pagos con día aproximado que no se escriben: los de una factura que ya tiene un pago vigente con un día mejor (un
 * depósito, o el día en que se la vio pagada). Pasa cuando otra factura igual se lleva su depósito: antes del 15 dic
 * conservaba ese pago, y lo sigue conservando (lo encontró la revisión del 15 dic con INV-89 e INV-90 de Visual Branding).
 */
export function sinAproximadoSobreUnDiaMejor<T extends Pick<PagoLeido, "facturaId" | "origen">>(
  leidos: readonly T[],
  previos: ReadonlyArray<{ facturaId: string | null; origen: string; vigente: boolean }>,
): T[] {
  const conDiaMejor = new Set(previos.filter((p) => p.vigente && p.facturaId && p.origen !== ORIGEN_APROXIMADO).map((p) => p.facturaId!));
  return leidos.filter((l) => l.origen !== ORIGEN_APROXIMADO || !conDiaMejor.has(l.facturaId));
}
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
  /**
   * Una persona dijo «dejarlos vigentes» en «Pagos retenidos» (2026-12-13, plan, paso 7): no se deshace mientras su
   * factura no traiga ningún pago (lo que retiene el freno). Si la factura trae otro pago, se deshace como siempre: si no,
   * la factura contaría dos veces lo cobrado. Se apaga cuando la fuente lo vuelve a dar.
   */
  mantenerVigente?: boolean;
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
 * Nunca se borra una fila: se marca DESHECHO, y si la fuente lo vuelve a dar, vuelve a VIGENTE. Un pago que una persona
 * mandó mantener vigente (`mantenerVigente`) no se deshace mientras su factura no traiga ningún pago; con un pago de
 * reemplazo, sí (la conciliación rehecha en Odoo, con otro id).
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
  const conPago = new Set(leidos.map((l) => l.facturaId));
  for (const p of previos) {
    const protegido = p.mantenerVigente === true && !conPago.has(p.facturaId);
    if (p.estadoEspejo === "VIGENTE" && !protegido && !vistos.has(p.idExterno) && leidas.has(p.facturaId)) out.deshacer.push(p.id);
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

/** La línea del registro del job con lo que hizo la copia de los pagos («» si la copia no llegó hasta ahí). */
export function textoDeLaCopiaDePagos(
  r: { ok: boolean; facturasLeidas: number; pedidos: number; nuevos: number; actualizados: number; deshechos: number; error: string | null } | undefined,
): string {
  if (!r) return "";
  if (!r.ok) return ` · pagos: FALLÓ (${r.error ?? "?"})`;
  return ` · pagos: ${r.facturasLeidas} facturas leídas en ${r.pedidos} llamadas, ${r.nuevos} nuevos, ${r.actualizados} cambiados, ${r.deshechos} deshechos`;
}

/**
 * Las filas de `CronJobState` con el resultado de la última copia de los pagos. Acá, en el módulo sin imports, para que
 * las pantallas (la reexpresión del cierre) las lean sin traer el código de la copia horaria.
 */
export const CLAVE_PAGOS_DE_ODOO = "odoo-pagos-copia";
export const CLAVE_PAGOS_DE_MERCURY = "mercury-pagos-copia";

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
