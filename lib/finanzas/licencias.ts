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
 * ── LO QUE SE LE PAGA AL PROVEEDOR (plan «Finanzas para 2027», tanda 2.1, 2026-12-14) ─────────────────────────────
 * Un contrato tiene uno o varios costos (`CostoDeLicencia`): HubSpot, Infobip, WhatsApp, cada uno con su monto, su moneda
 * y cada cuántos meses se paga. Hasta ese día cabía uno solo, en tres columnas del contrato; un contrato sin filas de costo
 * se sigue leyendo con esas columnas, como su primer costo (`costosDelContrato`). Con los costos, la «Ganancia sobre
 * licencias» (`gananciaSobreLicencias`) va en su propia línea del punto de equilibrio: lo facturado como licencia menos lo
 * que se le paga al proveedor. No cubre el piso, como las comisiones.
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

export const PROVEEDORES_SUGERIDOS: readonly string[] = ["HubSpot", "Infobip", "WhatsApp", "Insider"];

/** Lo que se le paga a un proveedor por las licencias de un contrato: cada `cadaMeses` meses (3 = trimestral). */
export interface CostoDeContrato {
  proveedor: string;
  monto: number;
  moneda: string;
  cadaMeses: number;
  /**
   * Los meses que el proveedor da para pagar después de cada factura (14 dic, Alex: HubSpot a kölbi, 2). No cambia la
   * ganancia. Hoy solo se guarda y se muestra: la caja lo usará con `mesDelPago` en su tanda (todavía no lo lee). Sin el
   * dato (null o ausente), se paga el mes de la factura.
   */
  mesesDeCredito?: number | null;
  /**
   * Desde y hasta qué mes vale (`AAAA-MM`, inclusive; 14 dic, Elías). Sin fecha (null o ausente) vale en todos los meses
   * del contrato, como antes de que existieran. Así un contrato que rige desde siempre (kölbi) puede decir que lo que se
   * le paga a HubSpot es desde octubre, y el costo no cae sobre meses que no lo tenían.
   */
  desdeMes?: string | null;
  hastaMes?: string | null;
}

/** El formato de un mes de costo: `AAAA-MM`. */
export const FORMATO_DE_MES = /^\d{4}-(0[1-9]|1[0-2])$/;

/** Si el costo vale en ese mes (`AAAA-MM`). Sin fechas, en todos. */
export function costoVigenteEn(c: Pick<CostoDeContrato, "desdeMes" | "hastaMes">, periodo: string): boolean {
  if (c.desdeMes && periodo < c.desdeMes) return false;
  if (c.hastaMes && periodo > c.hastaMes) return false;
  return true;
}

/**
 * Si las fechas del costo dicen algo que las del contrato no dicen: empieza después de que el contrato rige, o termina
 * antes. Un costo que empieza el mismo mes que el contrato (lo que propone el formulario) no cambia nada.
 */
export function fechasDelCostoCuentan(c: Pick<CostoDeContrato, "desdeMes" | "hastaMes">, contrato: { desde: string | null; hasta: string | null }): boolean {
  const desde = contrato.desde?.slice(0, 7) ?? null;
  const hasta = contrato.hasta?.slice(0, 7) ?? null;
  return Boolean((c.desdeMes && (!desde || c.desdeMes > desde)) || (c.hastaMes && (!hasta || c.hastaMes < hasta)));
}

/** El mes en que se paga una factura del proveedor de ese mes (`AAAA-MM`), con su crédito. */
export function mesDelPago(c: Pick<CostoDeContrato, "mesesDeCredito">, periodoDeLaFactura: string): string {
  const credito = c.mesesDeCredito ?? 0;
  const [a, m] = periodoDeLaFactura.split("-").map(Number) as [number, number];
  const total = a * 12 + (m - 1) + credito;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, "0")}`;
}

/** Un contrato con licencias, como lo lee el punto de equilibrio y la pantalla. */
export interface LicenciaDeContrato {
  id: string;
  cuentaId: string;
  cuentaNombre: string;
  moneda: string;
  montoContrato: number;
  montoServicio: number;
  /** El proveedor principal (el de la licencia). Cada costo dice el suyo. */
  proveedor: string;
  /** Lo que se le paga a cada proveedor. Vacío = todavía no se sabe. */
  costos: CostoDeContrato[];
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

/**
 * Cuántas cuentas revenden licencias y no tienen ningún costo cargado en ninguno de sus contratos. Por cuenta y no por
 * contrato: kölbi paga a HubSpot una sola vez por sus dos anexos (dólares y colones), y Alex carga el pago en uno.
 * Un contrato sin parte de licencia (todo servicio) no cuenta.
 */
export function cuentasSinCosto(licencias: readonly LicenciaDeContrato[]): number {
  const conLicencia = new Set(licencias.filter((l) => parteDeServicioDe(l) < 1).map((l) => l.cuentaId));
  const conCosto = new Set(licencias.filter((l) => l.costos.length > 0).map((l) => l.cuentaId));
  return [...conLicencia].filter((c) => !conCosto.has(c)).length;
}

/**
 * Las cuentas cuyo ingreso de ese mes (`AAAA-MM`) puede traer licencia: las de un contrato con parte de licencia que ya
 * regía ese mes, aunque haya terminado antes (la cuota de su último mes puede cobrarse el mes siguiente, y el ingreso se
 * anota en el mes del cobro). Un contrato todo servicio no cuenta: no resta nada. Lo usa el aviso de las fotos viejas de
 * Rentabilidad: un aviso de más cuesta menos que uno escondido.
 */
export function cuentasQueRevendenEn(licencias: readonly LicenciaDeContrato[], periodo: string): Set<string> {
  return new Set(licencias.filter((l) => parteDeServicioDe(l) < 1 && (!l.desde || periodo >= l.desde.slice(0, 7))).map((l) => l.cuentaId));
}

/** Lo que se le paga a un proveedor en un mes: el costo repartido en los meses que cubre. null = no se puede repartir. */
export function costoMensual(c: Pick<CostoDeContrato, "monto" | "cadaMeses">): number | null {
  if (!Number.isFinite(c.monto) || !c.cadaMeses || c.cadaMeses < 1) return null;
  return round2(c.monto / c.cadaMeses);
}

/**
 * Los costos de un contrato: sus filas de `CostoDeLicencia` y, si no tiene ninguna, el costo de las tres columnas de
 * antes (2026-10-17 a 2026-12-14), si está completo. Así ningún costo cargado se pierde, sin copiar nada con un script.
 */
export function costosDelContrato(
  filas: ReadonlyArray<CostoDeContrato>,
  columnas: { costoMonto: number | null; costoMoneda: string | null; costoCadaMeses: number | null; proveedor: string },
): CostoDeContrato[] {
  if (filas.length > 0) return [...filas];
  if (columnas.costoMonto === null || !columnas.costoMoneda || !columnas.costoCadaMeses) return [];
  return [{ proveedor: columnas.proveedor, monto: columnas.costoMonto, moneda: columnas.costoMoneda, cadaMeses: columnas.costoCadaMeses }];
}

/** Si otro contrato anterior de la lista ya rige ese mes para la misma cuenta y moneda (el «manda el primero»). */
function tapado(licencias: readonly LicenciaDeContrato[], i: number, periodo: string): boolean {
  const l = licencias[i]!;
  return licencias.slice(0, i).some((x) => x.cuentaId === l.cuentaId && x.moneda === l.moneda && rigeEn(x, periodo));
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
    for (const periodo of periodos) {
      if (!rigeEn(l, periodo)) continue;
      /* El mismo «manda el primero» que `parteDeServicio`: si un contrato anterior de la lista rige ese mes para esa
         cuenta y moneda, éste no aporta costo. Con la carga a mano sola no pasa (la base impide dos vivos por cuenta y
         moneda); pasa cuando una propuesta ganada reemplaza a un contrato a mano (lib/finanzas/lo-vendido.ts). Sin
         esto, el costo de la licencia se contaría dos veces. */
      if (tapado(licencias, i, periodo)) continue;
      for (const [j, c] of l.costos.entries()) {
        if (!costoVigenteEn(c, periodo)) continue;
        const mensual = costoMensual(c);
        if (mensual === null || mensual <= 0 || !c.moneda) continue;
        out.push({
          periodo,
          concepto: `Licencias ${c.proveedor} · ${l.cuentaNombre}`,
          // El primero conserva la clave de antes: un contrato con un solo costo da el mismo egreso que ayer.
          conceptoClave: j === 0 ? `licencia-${l.id}` : `licencia-${l.id}:${j + 1}`,
          monto: mensual,
          moneda: c.moneda,
        });
      }
    }
  }
  return out;
}

export interface ResumenDeLicencia {
  id: string;
  cuentaId: string;
  cuentaNombre: string;
  moneda: string;
  proveedor: string;
  /** Porcentaje de servicio, con un decimal (16,5). */
  pctServicio: number;
  /** Lo que se le paga a cada proveedor, repartido por mes. Vacío = sin costo cargado. */
  costos: Array<{
    proveedor: string;
    mensual: number | null;
    moneda: string;
    monto: number;
    cadaMeses: number;
    mesesDeCredito: number | null;
    desdeMes: string | null;
    hastaMes: string | null;
  }>;
  fuente: string;
}

export function resumenDeLicencias(licencias: readonly LicenciaDeContrato[]): ResumenDeLicencia[] {
  return licencias
    .map((l) => ({
      id: l.id,
      cuentaId: l.cuentaId,
      cuentaNombre: l.cuentaNombre,
      moneda: l.moneda,
      proveedor: l.proveedor,
      pctServicio: Math.round(parteDeServicioDe(l) * 1000) / 10,
      costos: l.costos.map((c) => ({
        proveedor: c.proveedor,
        mensual: costoMensual(c),
        moneda: c.moneda,
        monto: c.monto,
        cadaMeses: c.cadaMeses,
        mesesDeCredito: c.mesesDeCredito ?? null,
        desdeMes: c.desdeMes ?? null,
        hastaMes: c.hastaMes ?? null,
      })),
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
  /** Lo que se le paga a cada proveedor. Vacío = todavía no se sabe. */
  costos: CostoDeContrato[];
  desde: string | null;
  hasta: string | null;
  fuente: string;
  notas: string | null;
}

/** Cuántos costos caben en un contrato: HubSpot, Infobip, WhatsApp y alguno más. */
export const MAXIMO_DE_COSTOS = 8;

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
  if (d.costos.length > MAXIMO_DE_COSTOS) out.push(`Caben hasta ${MAXIMO_DE_COSTOS} costos por contrato.`);
  for (const c of d.costos) {
    const quien = c.proveedor.trim() || "un proveedor";
    if (!c.proveedor.trim()) out.push("Cada costo dice a qué proveedor se le paga.");
    if (!Number.isFinite(c.monto)) out.push(`Lo que se le paga a ${quien} no es un número.`);
    else if (c.monto < 0) out.push(`Lo que se le paga a ${quien} no puede ser negativo.`);
    if (c.moneda !== "USD" && c.moneda !== "CRC") out.push(`Di en qué moneda se le paga a ${quien}.`);
    if (!Number.isFinite(c.cadaMeses)) out.push(`Elige cada cuántos meses se le paga a ${quien}.`);
    else if (c.cadaMeses < 1 || c.cadaMeses > 36 || !Number.isInteger(c.cadaMeses)) out.push(`Cada cuántos meses se le paga a ${quien}: de 1 a 36.`);
    const credito = c.mesesDeCredito;
    if (credito !== undefined && credito !== null && (!Number.isInteger(credito) || credito < 0 || credito > 12)) {
      out.push(`Los meses de crédito de ${quien}: de 0 a 12.`);
    }
    if (c.desdeMes && !FORMATO_DE_MES.test(c.desdeMes)) out.push(`Desde qué mes vale lo de ${quien}: elige un mes.`);
    if (c.hastaMes && !FORMATO_DE_MES.test(c.hastaMes)) out.push(`Hasta qué mes vale lo de ${quien}: elige un mes.`);
    if (c.desdeMes && c.hastaMes && c.desdeMes > c.hastaMes) out.push(`Lo de ${quien}: «desde» va antes de «hasta».`);
  }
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
        costos: [],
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

// ── La ganancia sobre licencias (plan «Finanzas para 2027», tanda 2.1, 2026-12-14) ─────────────────────────────────────
// Lo facturado como licencia (la parte de cada factura que no es servicio, según su contrato) menos lo que se le paga a
// los proveedores en esos meses. Va en su propia línea del punto de equilibrio, aparte del servicio y de las comisiones:
// no cubre el piso (decisión del plan). kölbi, con US$70.524 por trimestre a HubSpot: unos US$12.900 por trimestre antes
// de Infobip. Una cuenta sin ningún costo cargado no tiene ganancia que decir: se lista «sin costo» y no suma.

/** Lo facturado como licencia de una cuenta en un mes, en la moneda en que se facturó. */
export interface LicenciaFacturada {
  cuentaId: string;
  cuentaNombre?: string;
  /** `YYYY-MM`. */
  periodo: string;
  monto: number;
  moneda: string;
}

export interface GananciaDeCuenta {
  cuentaId: string;
  cuentaNombre: string;
  /** Lo facturado como licencia en los meses que se miran, en la moneda del reporte. */
  facturado: number;
  /** Lo que se le paga a los proveedores en esos meses, repartido parejo. null = ningún mes con costo. */
  costo: number | null;
  /** Lo facturado en los meses con costo menos el costo. null = ningún mes con costo. */
  ganancia: number | null;
  /** Lo facturado en los meses sin ningún costo vigente: no entra en la ganancia. */
  facturadoSinCosto: number;
  /** Tiene costo cargado, pero ninguno vale en los meses que se miran (uno que empieza después o que ya terminó). */
  costoEnOtrosMeses: boolean;
}

export interface GananciaSobreLicencias {
  moneda: string;
  /** Los meses que se miran (`YYYY-MM`): los del año hasta el mes en curso. null = ninguno. */
  desde: string | null;
  hasta: string | null;
  porCuenta: GananciaDeCuenta[];
  /** De los meses con costo, de todas las cuentas. */
  facturado: number;
  costo: number;
  ganancia: number;
  /** Lo facturado como licencia en meses sin ningún costo vigente (una cuenta sin costo, o meses antes de su «desde»): no suma. */
  facturadoSinCosto: number;
  /** Cuántos montos no se pudieron pasar a la moneda del reporte (sin la tasa del mes): no suman. */
  sinTasa: number;
}

/**
 * La ganancia sobre licencias de los meses dados. `convertir` pasa un monto a la moneda del reporte con la tasa de su mes
 * (null = sin tasa). El costo es el mismo estimado parejo que `egresosDeLicencias` (con su «manda el primero»): el pago
 * real cae en un solo mes, así que la ganancia se lee por el año, no por mes.
 *
 * Mes por mes y cuenta por cuenta (14 dic): un mes cuenta solo con los costos vigentes en ese mes (`costoVigenteEn`). Lo
 * facturado en un mes sin ningún costo vigente no entra: se dice aparte (`facturadoSinCosto`). Sin esto, un costo cargado
 * desde octubre dejaba de ganancia toda la licencia de enero a septiembre.
 *
 * Si un mes «tiene costo» lo deciden solo las fechas del COSTO, no las del contrato: lo facturado se anota en el mes del
 * cobro, que puede caer después de que el contrato terminó (Fundauna termina en agosto de 2027 y sus últimas cuotas se
 * cobran en septiembre y octubre). Así un costo sin meses da exactamente lo de antes: todos los meses cuentan. El MONTO
 * del costo, en cambio, sigue cayendo solo en los meses en que el contrato rige y no lo tapa otro.
 */
export function gananciaSobreLicencias(p: {
  licencias: readonly LicenciaDeContrato[];
  facturado: readonly LicenciaFacturada[];
  periodos: readonly string[];
  monedaPresentacion: string;
  convertir: (monto: number, moneda: string, periodo: string) => number | null;
}): GananciaSobreLicencias {
  const meses = new Set(p.periodos);
  const ordenados = [...meses].sort();
  /* `conCostos`: tiene algún costo cargado. `costoQueRige`: en algún mes mirado rige un contrato suyo con un costo vigente
     (la regla de antes del 14 dic para decir que la cuenta «tiene costo»). `mesesConCosto`: los meses en que algún costo
     suyo vale, por sus propias fechas. */
  const cuentas = new Map<
    string,
    { nombre: string; facturado: Map<string, number>; costo: number; mesesConCosto: Set<string>; conCostos: boolean; costoQueRige: boolean }
  >();
  // El nombre de cada cuenta sale de sus contratos: lo facturado con las cuotas no lo trae.
  const nombreDeLosContratos = new Map<string, string>();
  for (const l of p.licencias) if (l.cuentaNombre && !nombreDeLosContratos.has(l.cuentaId)) nombreDeLosContratos.set(l.cuentaId, l.cuentaNombre);
  const cuenta = (id: string, nombre?: string) => {
    let c = cuentas.get(id);
    if (!c) cuentas.set(id, (c = { nombre: "", facturado: new Map(), costo: 0, mesesConCosto: new Set(), conCostos: false, costoQueRige: false }));
    if (!c.nombre && nombre) c.nombre = nombre;
    return c;
  };
  let sinTasa = 0;
  for (const f of p.facturado) {
    if (!meses.has(f.periodo) || f.monto === 0) continue;
    const m = p.convertir(f.monto, f.moneda, f.periodo);
    if (m === null) {
      sinTasa++;
      continue;
    }
    const c = cuenta(f.cuentaId, f.cuentaNombre);
    c.facturado.set(f.periodo, (c.facturado.get(f.periodo) ?? 0) + m);
  }
  for (const [i, l] of p.licencias.entries()) {
    const conMonto = l.costos.filter((k) => costoMensual(k) !== null);
    if (!conMonto.length) continue;
    const c = cuenta(l.cuentaId, l.cuentaNombre);
    c.conCostos = true;
    for (const periodo of ordenados) {
      const vigentes = conMonto.filter((k) => costoVigenteEn(k, periodo));
      if (!vigentes.length) continue;
      c.mesesConCosto.add(periodo);
      if (!rigeEn(l, periodo) || tapado(p.licencias, i, periodo)) continue;
      c.costoQueRige = true;
      for (const k of vigentes) {
        const m = p.convertir(costoMensual(k)!, k.moneda, periodo);
        if (m === null) {
          sinTasa++;
          continue;
        }
        c.costo += m;
      }
    }
  }
  const porCuenta: GananciaDeCuenta[] = [...cuentas.entries()]
    .map(([cuentaId, c]) => {
      let conCosto = 0;
      let sinCosto = 0;
      const tieneCosto = c.costoQueRige;
      for (const [periodo, monto] of c.facturado) {
        if (tieneCosto && c.mesesConCosto.has(periodo)) conCosto += monto;
        else sinCosto += monto;
      }
      return {
        cuentaId,
        cuentaNombre: c.nombre || nombreDeLosContratos.get(cuentaId) || "Sin nombre",
        facturado: round2(conCosto + sinCosto),
        costo: tieneCosto ? round2(c.costo) : null,
        ganancia: tieneCosto ? round2(conCosto - c.costo) : null,
        facturadoSinCosto: round2(sinCosto),
        costoEnOtrosMeses: !tieneCosto && c.conCostos,
      };
    })
    .filter((c) => c.facturado !== 0 || c.costo !== null)
    .sort((a, b) => a.cuentaNombre.localeCompare(b.cuentaNombre, "es"));
  const con = porCuenta.filter((c) => c.costo !== null);
  const costo = round2(con.reduce((t, c) => t + c.costo!, 0));
  const ganancia = round2(con.reduce((t, c) => t + c.ganancia!, 0));
  return {
    moneda: p.monedaPresentacion,
    desde: ordenados[0] ?? null,
    hasta: ordenados.at(-1) ?? null,
    porCuenta,
    facturado: round2(con.reduce((t, c) => t + c.facturado - c.facturadoSinCosto, 0)),
    costo,
    ganancia,
    facturadoSinCosto: round2(porCuenta.reduce((t, c) => t + c.facturadoSinCosto, 0)),
    sinTasa,
  };
}

// ── El costo que propone Nexus desde los pagos a HubSpot (tanda 2.1) ──────────────────────────────────────────────────
// Lo que una persona asignó a un cliente en «Pagos a HubSpot» (tanda 1.4) es la evidencia de cuánto se le paga al
// proveedor. Nexus propone el último pago como el costo, y cada cuántos meses por la distancia entre los dos últimos;
// con un solo pago no lo sabe y lo deja para que Alex lo elija. Nada se guarda sin que Alex guarde el contrato.

export interface CostoPropuesto {
  proveedor: string;
  monto: number;
  moneda: string;
  /** null = con un solo pago Nexus no sabe cada cuántos meses. */
  cadaMeses: number | null;
  porque: string;
}

const FRECUENCIAS_CONOCIDAS = [1, 3, 6, 12];
const MESES_CORTOS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const diaCorto = (iso: string) => `${Number(iso.slice(8, 10))} ${MESES_CORTOS[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}`;

/** Los meses entre dos fechas, a la frecuencia conocida más cercana (±20 días); null si no se parece a ninguna. */
function frecuenciaEntre(antes: string, despues: string): number | null {
  const dias = (Date.parse(`${despues}T00:00:00Z`) - Date.parse(`${antes}T00:00:00Z`)) / 86_400_000;
  const f = FRECUENCIAS_CONOCIDAS.find((m) => Math.abs(dias - m * 30.44) <= 20);
  return f ?? null;
}

/**
 * El costo que Nexus propone para una cuenta desde los pagos asignados a ella (todos de HubSpot, en dólares). null = no
 * hay pagos asignados.
 */
export function costoPropuestoDesdeLosPagos(pagos: ReadonlyArray<{ fechaISO: string; monto: number; moneda: string }>): CostoPropuesto | null {
  const enDolares = pagos.filter((x) => x.moneda === "USD" && x.monto > 0).sort((a, b) => a.fechaISO.localeCompare(b.fechaISO));
  const ultimo = enDolares.at(-1);
  if (!ultimo) return null;
  const penultimo = enDolares.at(-2);
  const cadaMeses = penultimo ? frecuenciaEntre(penultimo.fechaISO, ultimo.fechaISO) : null;
  const porque =
    `El último pago a HubSpot asignado a este cliente: ${fmtMontoLibro(ultimo.monto, "USD")} el ${diaCorto(ultimo.fechaISO)}. ` +
    (cadaMeses
      ? `El anterior fue el ${diaCorto(penultimo!.fechaISO)}: cada ${cadaMeses === 1 ? "mes" : `${cadaMeses} meses`}.`
      : penultimo
        ? `El anterior fue el ${diaCorto(penultimo.fechaISO)} y la distancia no es de un mes, un trimestre, un semestre ni un año: elige cada cuántos meses.`
        : "Con un solo pago Nexus no sabe cada cuántos meses: elígelo.");
  return { proveedor: "HubSpot", monto: round2(ultimo.monto), moneda: "USD", cadaMeses, porque };
}
