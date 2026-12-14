/**
 * lib/finanzas/licencias.ts — las licencias revendidas por contrato y cómo entran al punto de equilibrio (plan «Un solo
 * libro financiero», etapa «Servicio y licencia», 2026-10-17). PURO: sin Prisma, sin red, sin reloj.
 *
 * Un contrato que revende licencias (kölbi, Fundauna, el Ministerio de Economía, Global Supply…) factura dos cosas en la
 * misma factura: la licencia, que Smarteam le paga a un proveedor (HubSpot, Infobip), y el servicio de Smarteam. El
 * detalle de la factura no alcanza para separarlas (las de McCann dicen «pago de la herramienta HubSpot» y el anexo
 * dice que el 35 % es servicio), así que cada contrato se carga en Nexus (`LicenciaRevendida`): de cuánto es, cuánto es
 * servicio y cuánto se le paga al proveedor. Reemplaza la lista fija de kölbi de lib/finanzas/parte-de-servicio.ts.
 *
 * ── LAS DOS FORMAS DE CONTARLO ───────────────────────────────────────────────
 *  · SOLO_SERVICIO (Alex, 16-oct; la que rige hoy): de lo facturado a ese contrato cuenta solo la parte de servicio.
 *    La licencia ni entra como ingreso ni sale como gasto.
 *  · INGRESO_Y_COSTO (Marco, 16-oct, en la tarde): todo lo facturado cuenta como ingreso y lo que se le paga al
 *    proveedor sale como gasto de esa venta (rubro LICENCIA). Así se ve el margen real de la licencia (kölbi: se pagan
 *    unos US$70.000 por trimestre y se cobran unos US$82.000).
 * Lo decide dirección en el punto de equilibrio («Para decidir»), como lo de los aliados; mientras nadie decide, rige
 * `MODO_LICENCIAS_POR_DEFECTO`. ⚠ Con INGRESO_Y_COSTO, un contrato sin costo cargado cuenta el ingreso entero sin su
 * gasto: el reporte lo avisa contrato por contrato.
 */
import { fmtMontoLibro } from "@/lib/cobranza/montos";

export type ModoLicencias = "SOLO_SERVICIO" | "INGRESO_Y_COSTO";
export const MODOS_LICENCIAS: readonly ModoLicencias[] = ["SOLO_SERVICIO", "INGRESO_Y_COSTO"];

/** El que rige mientras dirección no decide: el que ya estaba aplicado a kölbi (decisión de Alex del 16-oct). */
export const MODO_LICENCIAS_POR_DEFECTO: ModoLicencias = "SOLO_SERVICIO";

export const PROVEEDORES_SUGERIDOS: readonly string[] = ["HubSpot", "Infobip", "Insider"];

/** Un contrato con licencias, como lo lee el punto de equilibrio y la pantalla. */
export interface LicenciaDeContrato {
  id: string;
  cuentaId: string;
  cuentaNombre: string;
  moneda: string;
  montoContrato: number;
  montoServicio: number;
  proveedor: string;
  costoMonto: number | null;
  costoMoneda: string | null;
  costoCadaMeses: number | null;
  /** `YYYY-MM-DD` o null. */
  desde: string | null;
  hasta: string | null;
  fuente: string;
  notas: string | null;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** La fracción de lo facturado que es servicio de Smarteam (0 a 1). */
export function parteDeServicioDe(l: Pick<LicenciaDeContrato, "montoContrato" | "montoServicio">): number {
  if (!(l.montoContrato > 0)) return 1;
  return Math.min(1, Math.max(0, l.montoServicio / l.montoContrato));
}

/** Si el contrato rige en ese mes (`YYYY-MM`): desde y hasta se comparan por mes, inclusive. */
export function rigeEn(l: Pick<LicenciaDeContrato, "desde" | "hasta">, periodo: string): boolean {
  if (l.desde && periodo < l.desde.slice(0, 7)) return false;
  if (l.hasta && periodo > l.hasta.slice(0, 7)) return false;
  return true;
}

/**
 * La parte de servicio de un cobro de esa cuenta, moneda y mes. 1 = no hay licencias conocidas: todo es servicio.
 * Si dos contratos vivos chocaran (la base lo impide con un índice único), manda el primero.
 */
export function parteDeServicio(licencias: readonly LicenciaDeContrato[], cuentaId: string, moneda: string, periodo: string): number {
  const l = licencias.find((x) => x.cuentaId === cuentaId && x.moneda === moneda && rigeEn(x, periodo));
  return l ? parteDeServicioDe(l) : 1;
}

/** Lo que se le paga al proveedor en un mes: el costo repartido en los meses que cubre. null = sin costo cargado. */
export function costoMensual(l: Pick<LicenciaDeContrato, "costoMonto" | "costoCadaMeses">): number | null {
  if (l.costoMonto === null || !l.costoCadaMeses || l.costoCadaMeses < 1) return null;
  return round2(l.costoMonto / l.costoCadaMeses);
}

export interface EgresoDeLicencia {
  periodo: string;
  concepto: string;
  conceptoClave: string;
  monto: number;
  moneda: string;
}

/**
 * El costo de las licencias mes a mes, para el rubro LICENCIA del punto de equilibrio (solo con INGRESO_Y_COSTO). Un
 * contrato sin costo no da egreso: lo dice `resumenDeLicencias`. ⚠ Es un ESTIMADO repartido parejo: el pago real al
 * proveedor (trimestral, anual) cae en un solo mes y se mira en Mercury.
 */
export function egresosDeLicencias(licencias: readonly LicenciaDeContrato[], periodos: readonly string[]): EgresoDeLicencia[] {
  const out: EgresoDeLicencia[] = [];
  for (const [i, l] of licencias.entries()) {
    const mensual = costoMensual(l);
    if (mensual === null || mensual <= 0 || !l.costoMoneda) continue;
    for (const periodo of periodos) {
      if (!rigeEn(l, periodo)) continue;
      /* El mismo «manda el primero» que `parteDeServicio`: si un contrato anterior de la lista rige ese mes para esa
         cuenta y moneda, éste no aporta costo. Con la carga a mano sola no pasa (la base impide dos vivos por cuenta y
         moneda); pasa cuando una propuesta ganada reemplaza a un contrato a mano (lib/finanzas/lo-vendido.ts). Sin
         esto, el costo de la licencia se contaría dos veces. */
      const tapado = licencias
        .slice(0, i)
        .some((x) => x.cuentaId === l.cuentaId && x.moneda === l.moneda && rigeEn(x, periodo));
      if (tapado) continue;
      out.push({
        periodo,
        concepto: `Licencias ${l.proveedor} · ${l.cuentaNombre}`,
        conceptoClave: `licencia-${l.id}`,
        monto: mensual,
        moneda: l.costoMoneda,
      });
    }
  }
  return out;
}

export interface ResumenDeLicencia {
  id: string;
  cuentaNombre: string;
  moneda: string;
  proveedor: string;
  /** Porcentaje de servicio, con un decimal (16,5). */
  pctServicio: number;
  costoMensual: number | null;
  costoMoneda: string | null;
  fuente: string;
}

export function resumenDeLicencias(licencias: readonly LicenciaDeContrato[]): ResumenDeLicencia[] {
  return licencias
    .map((l) => ({
      id: l.id,
      cuentaNombre: l.cuentaNombre,
      moneda: l.moneda,
      proveedor: l.proveedor,
      pctServicio: Math.round(parteDeServicioDe(l) * 1000) / 10,
      costoMensual: costoMensual(l),
      costoMoneda: l.costoMoneda,
      fuente: l.fuente,
    }))
    .sort((a, b) => a.cuentaNombre.localeCompare(b.cuentaNombre, "es") || a.moneda.localeCompare(b.moneda));
}

/* ── Lo que se puede guardar ─────────────────────────────────────────────────────── */

export interface DatosDeLicencia {
  cuentaId: string;
  moneda: string;
  montoContrato: number;
  montoServicio: number;
  proveedor: string;
  costoMonto: number | null;
  costoMoneda: string | null;
  costoCadaMeses: number | null;
  desde: string | null;
  hasta: string | null;
  fuente: string;
  notas: string | null;
}

/**
 * Lo que no puede pasar, dicho para una persona. Vacío = se puede guardar. Las mismas reglas que los CHECK del SQL, para
 * que el formulario lo diga antes de llegar a la base.
 */
export function problemasDeLicencia(d: DatosDeLicencia): string[] {
  const out: string[] = [];
  if (!(d.montoContrato > 0)) out.push("El monto del contrato tiene que ser mayor que cero.");
  if (!Number.isFinite(d.montoServicio)) out.push("La parte de servicio no es un número.");
  if (d.montoServicio < 0) out.push("La parte de servicio no puede ser negativa.");
  if (d.montoServicio > d.montoContrato) out.push("La parte de servicio no puede ser mayor que el contrato.");
  const conCosto = [d.costoMonto, d.costoMoneda, d.costoCadaMeses].filter((x) => x !== null && x !== "").length;
  if (conCosto > 0 && conCosto < 3) out.push("El costo va completo: cuánto, en qué moneda y cada cuántos meses.");
  if (d.costoMonto !== null && !Number.isFinite(d.costoMonto)) out.push("Lo que se le paga no es un número.");
  if (d.costoMonto !== null && d.costoMonto < 0) out.push("El costo no puede ser negativo.");
  if (d.costoCadaMeses !== null && !Number.isFinite(d.costoCadaMeses)) out.push("Cada cuántos meses no es un número.");
  if (d.costoCadaMeses !== null && (d.costoCadaMeses < 1 || d.costoCadaMeses > 36)) out.push("Cada cuántos meses: de 1 a 36.");
  if (d.desde && d.hasta && d.desde > d.hasta) out.push("«Desde» va antes de «hasta».");
  if (!d.fuente.trim()) out.push("Di de dónde salen los números (el anexo, la propuesta).");
  return out;
}

// ── El contrato que propone Nexus (plan «Finanzas para 2027», tanda 1.3, 2026-12-14) ─────────────────────────────────
// Un servicio de la cartera que es reventa de licencias y no tiene contrato: el caso que lo abrió es el «Licenciamiento
// Mensual» de Fundauna (₡1.037.001 al mes, de septiembre de 2026 a agosto de 2027), que hoy cuenta como servicio en lo
// facturado, en lo por facturar y en la proyección. Nexus propone su contrato y una persona lo confirma con un clic
// (la misma ruta que «Agregar contrato»); con el contrato, `parteDeServicio` hace el resto sin otro cambio.
//
// Un contrato es por cuenta y moneda (uno vivo por par): no sabe de qué servicio es cada cuota ni cada factura. Por eso
// la propuesta rige solo en los meses en que el servicio de licencias es el único de la cuenta en esa moneda, y ahí la
// parte de servicio es cero. Los meses de antes, en que las facturas juntan los dos (Fundauna, septiembre a noviembre:
// ₡2.302.601 = ₡1.265.600 de servicio + ₡1.037.001 de licencias), siguen como hoy y el porqué lo dice. Si en todos los
// meses hay otro servicio, la propuesta cubre todo el período con la parte de servicio de esos otros servicios.

/** Las palabras de una descripción que dicen «reventa de licencias». */
const ES_LICENCIA = /\blicenci/i;

export interface ServicioParaProponer {
  id: string;
  descripcion: string;
  cuentaId: string;
  cuentaNombre: string;
  moneda: string;
  /** Sus cuotas: el mes (`YYYY-MM`) y el monto, en la moneda del servicio. */
  cuotas: ReadonlyArray<{ periodo: string; monto: number }>;
}

export interface LicenciaPropuesta {
  /** `servicio:<id>`: la clave de su «No es licencia» (RevisionDeFinanzas). */
  clave: string;
  servicioId: string;
  servicioDescripcion: string;
  cuentaNombre: string;
  /** Lo que se guarda al confirmar (POST /api/cobranza/licencias). */
  datos: DatosDeLicencia;
  porque: string;
}

const fmt = (monto: number, moneda: string) => fmtMontoLibro(Math.abs(monto), moneda);
const MESES_LARGOS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const mesLargo = (periodo: string) => `${MESES_LARGOS[Number(periodo.slice(5, 7)) - 1]} de ${periodo.slice(0, 4)}`;

/**
 * Los contratos que propone Nexus. `servicios` son todos los servicios vivos de las cuentas (los de licencias y los
 * demás, para saber en qué meses se mezclan); `contratos`, los vivos (a mano y de las propuestas ganadas): una cuenta y
 * moneda con contrato no recibe propuesta. `descartadas`: las claves con «No es licencia».
 */
export function proponerLicencias(
  servicios: readonly ServicioParaProponer[],
  contratos: ReadonlyArray<Pick<LicenciaDeContrato, "cuentaId" | "moneda">>,
  descartadas: ReadonlySet<string>,
): LicenciaPropuesta[] {
  const out: LicenciaPropuesta[] = [];
  for (const s of servicios) {
    const clave = `servicio:${s.id}`;
    if (!ES_LICENCIA.test(s.descripcion) || descartadas.has(clave)) continue;
    if (contratos.some((c) => c.cuentaId === s.cuentaId && c.moneda === s.moneda)) continue;
    const cuotas = [...s.cuotas].filter((c) => c.monto > 0).sort((a, b) => a.periodo.localeCompare(b.periodo));
    if (!cuotas.length) continue;
    // Lo que facturan los otros servicios de la cuenta en la misma moneda, mes por mes.
    const otros = new Map<string, number>();
    for (const o of servicios) {
      if (o.id === s.id || o.cuentaId !== s.cuentaId || o.moneda !== s.moneda) continue;
      for (const c of o.cuotas) if (c.monto > 0) otros.set(c.periodo, round2((otros.get(c.periodo) ?? 0) + c.monto));
    }
    // El contrato rige DESPUÉS del último mes en que la cuenta factura otro servicio (mirando todos los meses, no solo los
    // de la licencia: una licencia trimestral con un servicio mensual no tiene un solo mes «solo»). Ahí la parte de
    // servicio es cero de verdad: un contrato es de toda la cuenta y su proporción se aplica a todos sus meses.
    const ultimaLicencia = cuotas.at(-1)!.periodo;
    const mesesDeOtros = [...otros.keys()].filter((p) => p <= ultimaLicencia).sort();
    const ultimoOtro = mesesDeOtros.at(-1) ?? null;
    const solos = cuotas.filter((c) => !ultimoOtro || c.periodo > ultimoOtro);
    const mezclados = cuotas.filter((c) => !!ultimoOtro && c.periodo <= ultimoOtro);
    if (!solos.length) {
      // Sin meses solos, una sola proporción sirve solo si el otro servicio factura exactamente los mismos meses que la
      // licencia, en la misma proporción cada mes (±2 %). Si no, ningún contrato cuenta bien y Nexus no propone.
      const enElRango = mesesDeOtros.filter((p) => p >= cuotas[0]!.periodo);
      const mismosMeses = enElRango.length === cuotas.length && cuotas.every((c) => otros.has(c.periodo));
      const partes = cuotas.map((c) => (otros.get(c.periodo) ?? 0) / (c.monto + (otros.get(c.periodo) ?? 0)));
      if (!mismosMeses || partes.some((p) => Math.abs(p - partes[0]!) > 0.02)) continue;
    }
    const rigen = solos.length ? solos : cuotas;
    const licencia = round2(rigen.reduce((t, c) => t + c.monto, 0));
    const servicio = solos.length ? 0 : round2(rigen.reduce((t, c) => t + (otros.get(c.periodo) ?? 0), 0));
    const desde = `${rigen[0]!.periodo}-01`;
    const hasta = `${rigen.at(-1)!.periodo}-01`;
    const enLosMezclados = round2(mezclados.reduce((t, c) => t + c.monto, 0));
    const porque =
      `«${s.descripcion}» de ${s.cuentaNombre} es reventa de licencias y cuenta hoy como servicio ` +
      `(${fmt(cuotas[0]!.monto, s.moneda)} al mes, de ${mesLargo(cuotas[0]!.periodo)} a ${mesLargo(cuotas.at(-1)!.periodo)}). ` +
      (solos.length
        ? `Nexus propone su contrato de licencias de ${mesLargo(solos[0]!.periodo)} a ${mesLargo(solos.at(-1)!.periodo)}, con la parte de servicio en cero.` +
          (mezclados.length
            ? ` De ${mesLargo(mezclados[0]!.periodo)} a ${mesLargo(mezclados.at(-1)!.periodo)} la cuenta tiene otro servicio en ${s.moneda} y las facturas juntan los dos: ` +
              `esos meses siguen contando enteros como servicio (${fmt(enLosMezclados, s.moneda)} de licencias), porque un contrato es de toda la cuenta.`
            : "")
        : `Todos sus meses tienen otro servicio de la cuenta en ${s.moneda}, en la misma proporción: Nexus propone el contrato de todo el período con la parte de servicio de esos otros servicios (${fmt(servicio, s.moneda)}).`) +
      " Después lo puedes editar como cualquier contrato.";
    out.push({
      clave,
      servicioId: s.id,
      servicioDescripcion: s.descripcion,
      cuentaNombre: s.cuentaNombre,
      datos: {
        cuentaId: s.cuentaId,
        moneda: s.moneda,
        montoContrato: round2(licencia + servicio),
        montoServicio: servicio,
        proveedor: "HubSpot",
        costoMonto: null,
        costoMoneda: null,
        costoCadaMeses: null,
        desde,
        hasta,
        fuente: `Propuesta de Nexus: las cuotas de «${s.descripcion}» (Cobranza).`,
        notas: null,
      },
      porque,
    });
  }
  return out.sort((a, b) => a.cuentaNombre.localeCompare(b.cuentaNombre));
}
