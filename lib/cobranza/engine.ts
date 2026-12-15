/**
 * lib/cobranza/engine.ts
 *
 * MOTOR PURO del módulo Cobranza: materialización de cobros desde el plan de
 * pago, reconciliación idempotente, catch-up, semáforos y cómputo de alertas.
 *
 * Reglas de la casa (patrón lib/portfolio/summary.ts + lib/timeline/weeks.ts):
 *  - CERO Prisma/red/env: inputs y outputs son tipos propios serializables.
 *  - TODA la matemática de fechas en UTC (getUTC* / setUTC*) — las fechas de
 *    calendario viven como instantes UTC (patrón anchorStartDate); mezclar
 *    getters locales reproduce el hydration mismatch que ya nos quemó.
 *  - Montos como number redondeado a 2 decimales; la última cuota absorbe el
 *    residuo de redondeo (invariante: la suma de un plan completo === montoTotal).
 *  - Autonomía en la derivación, confirmación en el dinero: este motor PROPONE
 *    (drafts); nunca marca nada COBRADO — eso es de la persona (INV3).
 */

// ── Tipos de input (client-safe, sin Prisma) ────────────────────────────────────

export interface ServicioEngineInput {
  id: string;
  montoTotal: number; // para SUSCRIPCION = monto MENSUAL
  moneda: "CRC" | "USD";
  fechaInicioFacturacion: string | null; // ISO date (YYYY-MM-DD o ISO completo)
  duracionMeses: number | null;
  diaCobroAncla: number | null; // de la cuenta (ej. 15); null = día del arranque
}

export interface CuotaPlanInput {
  orden: number; // 1-based
  base: "PORCENTAJE" | "MONTO_FIJO";
  valor: number; // 0-100 si PORCENTAJE; monto absoluto si MONTO_FIJO
  offsetMeses: number; // 0 = mes de arranque
  descripcion?: string | null;
  /**
   * La fecha de la cuota en el calendario (2026-12-11, cambio 5 de Finanzas). Si está, manda sobre `offsetMeses`: la
   * cuota cae ese día, aunque se salte meses o comparta el mes con otras. Ausente = «mes N desde el arranque», como
   * siempre. Solo la lee PERSONALIZADO (las otras plantillas no tienen cuotas propias).
   */
  fechaISO?: string | null;
  /** La cuota se paga contra entrega: el tiempo no la vence (`esperaLaEntrega`). Ausente = no. */
  contraEntrega?: boolean;
}

export interface PlanEngineInput {
  template: "PAREJO" | "ENTRADA_Y_RESTO" | "SUSCRIPCION" | "PERSONALIZADO";
  numCuotas: number | null;
  cuotas: CuotaPlanInput[];
  /**
   * Solo SUSCRIPCION (tanda 3.2 del plan «Finanzas para 2027», 2026-12-14): desde qué mes ('AAAA-MM') genera cuotas. Los
   * meses de antes que no tienen cuota cargada no se rellenan: se facturaron por fuera de Cobranza (Electrocaribe tiene
   * cuotas hasta julio y facturas hasta noviembre). Ausente = desde el inicio del servicio, como siempre.
   */
  desdePeriodo?: string | null;
}

export interface CobroDraft {
  numCuota: number;
  periodo: string; // "YYYY-MM"
  fechaProgramadaISO: string; // "YYYY-MM-DD"
  monto: number;
  descripcion?: string;
  /** Solo cuando la cuota del plan es contra entrega (la clave no aparece si no lo es: el golden no cambia). */
  contraEntrega?: true;
}

export interface CobroExistente {
  id: string;
  numCuota: number | null;
  estado: string; // CobranzaEstadoCobro
  origen: string; // CobranzaOrigenCobro
  fechaEmision: string | null;
  fechaProgramadaISO: string;
  monto: number;
  /** El cobro ya guardado es contra entrega. Ausente = no. */
  contraEntrega?: boolean;
}

export interface ReconcileResult {
  /** Un cobro NUEVO nace con el «contra entrega» de su cuota del plan. */
  toCreate: CobroDraft[];
  /**
   * ⚠ Sin `contraEntrega`: en un cobro que ya existe, la marca la manda el COBRO (se pone y se quita a mano en el
   * cronograma, con su línea en la bitácora). Regenerar, guardar el plan o el corte de la noche no la tocan. Cuando la
   * persona cambia la marca de una cuota del plan, `setPlanActivo` la lleva a sus cobros, de frente.
   */
  toUpdate: Array<{ id: string; fechaProgramadaISO: string; monto: number; periodo: string }>;
  toDelete: string[]; // ids de PROGRAMADO origen PLAN que el plan ya no contempla
  untouched: string[]; // ids intocables (cobrados/emitidos/manuales) o sin cambios
}

export type Semaforo = "verde" | "amarillo" | "azul" | "gris" | "rojo";

export interface AlertaDraft {
  dedupeKey: string;
  tipo:
    | "COBRO_PROXIMO"
    | "FACTURACION_ATRASADA"
    | "COBRO_VENCIDO"
    | "CUENTA_SIN_DATOS"
    | "INCONSISTENCIA_CICLO"
    | "ARRANQUE_CAMBIADO"
    | "MONTOS_DESCUADRADOS"
    | "PROMESA_INCUMPLIDA"
    | "SYNC_ODOO_FALLIDO"
    | "FACTURA_SIN_COBRO";
  urgencia: "ALTA" | "MEDIA" | "BAJA";
  cuentaId: string;
  cobroId?: string;
  mensaje: string;
  evidencia?: Record<string, unknown>;
}

/** Input del cómputo de alertas: la cartera aplanada (la arma queries.ts). */
export interface CarteraEngineInput {
  cuentas: Array<{
    cuentaId: string;
    clienteNombre: string;
    excluidaOperacion: boolean;
    /**
     * Marcada incobrable (2026-12-15, lib/cobranza/incobrable-server.ts): no abre alertas ni entra a la cobertura ni al
     * riesgo de pago, pero SIGUE evaluada (`cuentasEvaluadas`): sus alertas vivas se cierran como «ya no aplica».
     * Ausente = no.
     */
    incobrable?: boolean;
    tieneCuenta: boolean; // false = cliente con proyecto activo SIN CuentaFinanciera
    /**
     * false = empresa creada/importada en Cobranza SIN proyecto en Nexus: sus
     * CUENTA_SIN_DATOS bajan a urgencia BAJA (backlog de datos, no operación en
     * riesgo — evita inundar el digest tras un import). Ausente = true (compat).
     */
    tieneProyectoReal?: boolean;
    /** FASE 3 (opcional — compat): estado de la cuenta para la cobertura de métricas. */
    estadoCuenta?: string | null;
    /** Tanda B (opcional — compat): CuentaFinanciera.creditoDias resuelto por
     *  queries.ts (ya con el fallback a DEFAULT_CREDITO_DIAS aplicado si hace
     *  falta). Ausente = usa DEFAULT_CREDITO_DIAS acá mismo. */
    creditoDias?: number | null;
    servicios: Array<{
      servicioId: string;
      descripcion: string | null;
      estado: string; // CobranzaEstadoServicio
      fechaInicioFacturacion: string | null;
      anchorActualISO: string | null; // anchorStartDate ACTUAL del project vinculado
      /** Para MONTOS_DESCUADRADOS (queries los computa con sumaPlanExpandido). Ausentes = no evaluar. */
      montoTotal?: number | null;
      planTemplate?: string | null;
      sumaPlan?: number | null;
      /** Etapa 14 (opcional — compat): RECURRENTE | PROYECTO, para la recurrencia que se apaga
       *  (`recurrenciaSinCuotas`). Ausente = no se evalúa. */
      modalidad?: string | null;
    }>;
    cobros: Array<{
      cobroId: string;
      servicioId: string;
      estado: string;
      origen: string;
      fechaProgramadaISO: string;
      monto: number;
      /** FASE 3 (opcionales — compat con fixtures): métricas por moneda, historia de pago y promesa. */
      moneda?: "CRC" | "USD";
      fechaCobroISO?: string | null;
      promesaPagoISO?: string | null;
      /** Tanda B (opcional — compat): ausente/null = nunca se facturó. */
      fechaEmisionISO?: string | null;
      /** Contra entrega (2026-12-11, opcionales — compat): ver `esperaLaEntrega`. */
      contraEntrega?: boolean;
      entregadoEnISO?: string | null;
    }>;
  }>;
}

export interface DiffAlertas {
  nuevas: AlertaDraft[];
  resueltas: AlertaDraft[];
  persistentes: number;
  sinCambios: boolean;
}

// ── Constantes del preview (hardcodeadas a propósito; configurables post-demo) ──

/** Días después de fechaProgramada sin cobrar → rojo/COBRO_VENCIDO. SOLO lo usan
 *  proyectarIngresos y computeMetricasCartera (aging/DSO, Tanda C) — semaforoCobro/
 *  semaforoCuenta/computeAlertSet (Tanda B, dos relojes) NO la leen más. */
export const UMBRAL_VENCIDO_DIAS = 3;
/** Ventana de "entra a la quincena" — usada por COBRO_PROXIMO y por semaforoCobro
 *  para decidir amarillo (en ventana) vs gris (todavía lejos) cuando falta facturar. */
export const VENTANA_PROXIMA_DIAS = 15;
/** Meses de horizonte rolling para SUSCRIPCION (se extiende en cada digest). */
export const HORIZONTE_SUSCRIPCION_MESES = 3;
/** Con cuántos días de anticipación se avisa que un servicio recurrente sin plan se queda sin cuotas (etapa 14). */
export const AVISO_RECURRENCIA_DIAS = 45;

// ── Constantes del motor de crédito (Tanda B — dos relojes) ─────────────────────

/** Días de crédito por defecto tras fechaEmision cuando la cuenta no trae el suyo
 *  (CuentaFinanciera.creditoDias null). 15 = el término real que opera Alex con la
 *  mayoría de la cartera hoy (Colby es la excepción, con creditoDias=90 propio). */
export const DEFAULT_CREDITO_DIAS = 15;
/** Días de gracia tras fechaProgramada sin fechaEmision antes de escalar la alerta
 *  de "falta facturar" a FACTURACION_ATRASADA (urgencia ALTA). 5 — facturar NO es un
 *  acto puntual: es un período de facturación + envío de ~5 días (confirmado por Alex),
 *  porque la fecha de cobro no siempre cae entre semana. Con gracia 0 la alerta ALTA
 *  saltaba el día 1 del proceso normal de Alex, cada quincena, en cada cobro — ruido
 *  puro. Recién al día 6 sin facturar escala a ALTA; días 1–5 son COBRO_PROXIMO (MEDIA).
 *  NO afecta el color (semaforoCobro no distingue "por facturar" de "por facturar
 *  atrasado" — mismo amarillo, ver Pieza 3). */
export const GRACIA_FACTURACION_DIAS = 5;

// ── Helpers de fecha (UTC estricto) ─────────────────────────────────────────────

function toUTCDate(iso: string): Date {
  // Acepta "YYYY-MM-DD" o ISO completo; normaliza a medianoche UTC del día.
  const d = new Date(iso);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

function toISODate(d: Date): string {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function daysInMonthUTC(year: number, monthIndex0: number): number {
  // Día 0 del mes siguiente = último día del mes pedido.
  return new Date(Date.UTC(year, monthIndex0 + 1, 0)).getUTCDate();
}

/** Diferencia en días (b - a), sobre medianoches UTC. Exportado: la cola de cobros
 * (server y UI) muestra "hace N d" con la MISMA aritmética del motor. */
export function diffDays(aISO: string, bISO: string): number {
  const a = toUTCDate(aISO).getTime();
  const b = toUTCDate(bISO).getTime();
  return Math.round((b - a) / 86_400_000);
}

/**
 * Último día de la quincena que contiene la fecha: día 1–15 → día 15; día 16+ →
 * fin de mes (clampeado — febrero 28/29). Misma regla de quincenas de
 * proyectarIngresos; la cola de cobros agrupa "Esta quincena" con esto.
 */
export function finQuincenaISO(iso: string): string {
  const d = toUTCDate(iso);
  const fin =
    d.getUTCDate() <= 15 ? 15 : daysInMonthUTC(d.getUTCFullYear(), d.getUTCMonth());
  return toISODate(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), fin)));
}

/** Meses calendario completos entre dos fechas (piso; 0 si b < a). */
export function monthsBetween(aISO: string, bISO: string): number {
  const a = toUTCDate(aISO);
  const b = toUTCDate(bISO);
  let months = (b.getUTCFullYear() - a.getUTCFullYear()) * 12 + (b.getUTCMonth() - a.getUTCMonth());
  if (b.getUTCDate() < a.getUTCDate()) months -= 1;
  return Math.max(0, months);
}

const round2 = (n: number) => Math.round(n * 100) / 100;

// ── 1-2. Expansión del plan + fecha de cada cobro ───────────────────────────────

export class PlanInvalidoError extends Error {}

/**
 * Cómo se expande un plan. `todayISO` y `horizonMeses` solo los lee la SUSCRIPCION, igual que
 * `ultimaCuotaCargada`.
 *
 * ── `ultimaCuotaCargada`: UNA SUSCRIPCION NO SE ACHICA SOLA ─────────────────────
 * El horizonte que rueda (hoy + 3 meses) es hasta dónde el motor PROYECTA, no hasta dónde llega el
 * contrato. Pero `reconcileCobros` borra toda cuota PROGRAMADA sin factura que el plan no pide (G7,
 * Wherex), así que sin esto la cuota cargada más allá del horizonte se leía como «el plan ya no la
 * quiere» y se borraba.
 *
 * Medido en solo lectura el 2026-09-13: IIA, APRECAP, Ferretería Noelito e Iberorutas tienen sus
 * cuotas importadas hasta el 30-dic. Con el plan de suscripción que les tiene que poner Alex,
 * «Generar cobros» —o el corte, que extiende las suscripciones— les borraba la de diciembre, y la
 * recurrencia que esta etapa quiere mantener viva se acortaba en el mismo acto.
 *
 * ⚠ Va en la EXPANSIÓN y no en la reconciliación a propósito: el aviso del panel y el diálogo de
 * soltar facturas (lib/cobranza/plan-vs-cobros.ts) comparan contra los drafts. Si la regla viviera
 * en `reconcileCobros`, el panel seguiría anunciando que diciembre se borra mientras el motor no lo
 * borra. Todo el que materializa una suscripción con cobros ya cargados pasa `ultimaCuotaCargada`.
 */
export interface OpcionesDeExpansion {
  todayISO: string;
  horizonMeses?: number;
  /** El numCuota más alto que el servicio ya tiene cargado (`ultimaCuotaCargada`). null = ninguno. */
  ultimaCuotaCargada?: number | null;
  /**
   * Solo con `desdePeriodo` (tanda 3.2): el numCuota más alto ya cargado en un mes ANTERIOR al «desde»
   * (`ultimaCuotaAntesDe`). Esas cuotas siguen en el plan; las demás de antes del «desde» no existen. Sin el dato, ninguna:
   * el plan empieza en el «desde» (es lo que quiere la proyección). No sirve `ultimaCuotaCargada`: con cuotas importadas
   * sin número, la primera cuota de la suscripción la subía a 13 y el corte siguiente rellenaba enero a diciembre.
   */
  ultimaCuotaAntesDelDesde?: number | null;
}

/** El numCuota más alto entre los cobros de un mes anterior a `desde` (para `ultimaCuotaAntesDelDesde`). */
export function ultimaCuotaAntesDe(cobros: ReadonlyArray<{ numCuota: number | null; periodo: string }>, desde: string | null | undefined): number | null {
  return desde ? ultimaCuotaCargada(cobros.filter((c) => c.periodo < desde)) : null;
}

/** El numCuota más alto entre los cobros del servicio. Los que no tienen cuota (manuales) no cuentan. */
export function ultimaCuotaCargada(cobros: ReadonlyArray<{ numCuota: number | null }>): number | null {
  let max: number | null = null;
  for (const c of cobros) if (c.numCuota !== null && (max === null || c.numCuota > max)) max = c.numCuota;
  return max;
}

interface CuotaExpandida {
  numCuota: number;
  offsetMeses: number;
  monto: number;
  descripcion?: string;
  /** La fecha propia de la cuota (PERSONALIZADO), AAAA-MM-DD. */
  fechaISO?: string;
  contraEntrega?: true;
}

/**
 * Expande el plan a cuotas {numCuota, offsetMeses, monto}. Reglas por template:
 *  - PAREJO: N = numCuotas ?? duracionMeses (error si ambos null). División pareja;
 *    la ÚLTIMA absorbe el residuo (sum === montoTotal exacto).
 *  - ENTRADA_Y_RESTO: cuotas[0] = entrada (PORCENTAJE, offset 0); el resto se
 *    reparte parejo en numCuotas mensualidades desde offset 1 (mismo residuo).
 *  - SUSCRIPCION: rolling — desde offset 0 hasta monthsBetween(inicio, hoy) +
 *    horizonte, o hasta la última cuota ya cargada si llega más lejos. Monto =
 *    montoTotal (mensual) cada una.
 *  - PERSONALIZADO: mapea las cuotas tal cual (sin invariante de suma — puede ser
 *    parcial a propósito; la UI muestra plan-vs-montoTotal como dato).
 */
export function expandPlanCuotas(
  servicio: ServicioEngineInput,
  plan: PlanEngineInput,
  opts: OpcionesDeExpansion,
): CuotaExpandida[] {
  const total = servicio.montoTotal;

  switch (plan.template) {
    case "PAREJO": {
      const n = plan.numCuotas ?? servicio.duracionMeses;
      if (!n || n < 1) {
        throw new PlanInvalidoError("PAREJO necesita numCuotas o duracionMeses del servicio.");
      }
      const base = round2(total / n);
      const out: CuotaExpandida[] = [];
      let acumulado = 0;
      for (let i = 1; i <= n; i++) {
        const monto = i === n ? round2(total - acumulado) : base;
        acumulado = round2(acumulado + monto);
        out.push({ numCuota: i, offsetMeses: i - 1, monto });
      }
      return out;
    }
    case "ENTRADA_Y_RESTO": {
      const entrada = plan.cuotas.find((c) => c.orden === 1);
      if (!entrada || entrada.base !== "PORCENTAJE" || entrada.valor <= 0 || entrada.valor >= 100) {
        throw new PlanInvalidoError(
          "ENTRADA_Y_RESTO necesita cuota 1 PORCENTAJE con 0 < valor < 100.",
        );
      }
      const n = plan.numCuotas;
      if (!n || n < 1) throw new PlanInvalidoError("ENTRADA_Y_RESTO necesita numCuotas del resto.");
      const montoEntrada = round2((total * entrada.valor) / 100);
      const resto = round2(total - montoEntrada);
      const base = round2(resto / n);
      const out: CuotaExpandida[] = [
        { numCuota: 1, offsetMeses: 0, monto: montoEntrada, descripcion: `Entrada ${entrada.valor}%` },
      ];
      let acumulado = 0;
      for (let i = 1; i <= n; i++) {
        const monto = i === n ? round2(resto - acumulado) : base;
        acumulado = round2(acumulado + monto);
        out.push({ numCuota: i + 1, offsetMeses: i, monto });
      }
      return out;
    }
    case "SUSCRIPCION": {
      if (!servicio.fechaInicioFacturacion) return [];
      const horizonte = opts.horizonMeses ?? HORIZONTE_SUSCRIPCION_MESES;
      const transcurridos = monthsBetween(servicio.fechaInicioFacturacion, opts.todayISO);
      // En la suscripción la cuota N es el offset N-1: llegar a la última cargada es llegar a su offset.
      const hasta = Math.max(transcurridos + horizonte, (opts.ultimaCuotaCargada ?? 0) - 1);
      const desde = plan.desdePeriodo ?? null;
      const antes = opts.ultimaCuotaAntesDelDesde ?? 0;
      const out: CuotaExpandida[] = [];
      for (let off = 0; off <= hasta; off++) {
        // Con «desde», un mes anterior sin cuota numerada cargada se salta; la numeración no se corre (la cuota de
        // enero de 2027 sigue siendo la 13), así el corte siguiente la reconoce.
        if (desde && off + 1 > antes && cobroDateFor(servicio.fechaInicioFacturacion, off, null).periodo < desde) continue;
        out.push({ numCuota: off + 1, offsetMeses: off, monto: round2(total) });
      }
      return out;
    }
    case "PERSONALIZADO": {
      if (plan.cuotas.length === 0) {
        throw new PlanInvalidoError("PERSONALIZADO necesita al menos una cuota.");
      }
      return [...plan.cuotas]
        .sort((a, b) => a.orden - b.orden)
        .map((c) => ({
          numCuota: c.orden,
          offsetMeses: c.offsetMeses,
          monto: c.base === "PORCENTAJE" ? round2((total * c.valor) / 100) : round2(c.valor),
          descripcion: c.descripcion ?? undefined,
          // Las claves nuevas solo aparecen cuando se usan: lo de siempre sale idéntico (golden).
          ...(c.fechaISO ? { fechaISO: toISODate(toUTCDate(c.fechaISO)) } : {}),
          ...(c.contraEntrega ? { contraEntrega: true as const } : {}),
        }));
    }
  }
}

/**
 * Suma de la expansión del plan (para la alerta MONTOS_DESCUADRADOS): cuánto
 * suman las cuotas del plan vs el montoTotal del servicio. null si no aplica:
 * SUSCRIPCION (rolling, sin total), plan inválido, o datos insuficientes.
 * No necesita "hoy" — las plantillas no-SUSCRIPCION lo ignoran.
 */
export function sumaPlanExpandido(
  servicio: Pick<ServicioEngineInput, "montoTotal" | "duracionMeses">,
  plan: PlanEngineInput,
): number | null {
  if (plan.template === "SUSCRIPCION") return null;
  try {
    const cuotas = expandPlanCuotas(
      {
        id: "suma-check",
        montoTotal: servicio.montoTotal,
        moneda: "CRC", // irrelevante para la suma
        fechaInicioFacturacion: null, // no-SUSCRIPCION no la usa para expandir
        duracionMeses: servicio.duracionMeses,
        diaCobroAncla: null,
      },
      plan,
      { todayISO: "2000-01-01" }, // ignorado por las plantillas no-SUSCRIPCION
    );
    return round2(cuotas.reduce((acc, c) => acc + c.monto, 0));
  } catch {
    return null; // PlanInvalidoError → la alerta de descuadre no aplica (otro flujo lo reporta)
  }
}

/**
 * Fecha programada de un cobro: fechaInicio + offsetMeses, con el día del mes =
 * diaCobroAncla (o el día del arranque si no hay ancla), CLAMPEADO al largo del
 * mes destino (ancla 31 en febrero → 28/29). Devuelve también el periodo YYYY-MM.
 */
export function cobroDateFor(
  fechaInicioISO: string,
  offsetMeses: number,
  diaCobroAncla: number | null,
): { periodo: string; fechaProgramadaISO: string } {
  const inicio = toUTCDate(fechaInicioISO);
  const targetYear = inicio.getUTCFullYear();
  const targetMonth0 = inicio.getUTCMonth() + offsetMeses; // Date.UTC normaliza overflow
  const diaDeseado = diaCobroAncla ?? inicio.getUTCDate();
  // Normalizar año/mes con un Date intermedio (día 1 para no arrastrar el día).
  const primerDia = new Date(Date.UTC(targetYear, targetMonth0, 1));
  const y = primerDia.getUTCFullYear();
  const m0 = primerDia.getUTCMonth();
  const dia = Math.min(diaDeseado, daysInMonthUTC(y, m0));
  const fecha = new Date(Date.UTC(y, m0, dia));
  return {
    periodo: `${y}-${String(m0 + 1).padStart(2, "0")}`,
    fechaProgramadaISO: toISODate(fecha),
  };
}

// ── 3. Materialización ──────────────────────────────────────────────────────────

/**
 * Materializa los drafts de Cobro desde el plan. Devuelve [] si el servicio no
 * tiene fechaInicioFacturacion (la cuenta queda PENDIENTE_DATOS — cero fabricación).
 */
export function materializeCobros(
  servicio: ServicioEngineInput,
  plan: PlanEngineInput,
  opts: OpcionesDeExpansion,
): CobroDraft[] {
  if (!servicio.fechaInicioFacturacion) return [];
  const cuotas = expandPlanCuotas(servicio, plan, opts);
  return cuotas.map((c) => {
    // Una cuota con su fecha del calendario cae ese día; las demás, «mes N desde el arranque» con el día de cobro.
    const { periodo, fechaProgramadaISO } = c.fechaISO
      ? { periodo: c.fechaISO.slice(0, 7), fechaProgramadaISO: c.fechaISO }
      : cobroDateFor(servicio.fechaInicioFacturacion!, c.offsetMeses, servicio.diaCobroAncla);
    return {
      numCuota: c.numCuota,
      periodo,
      fechaProgramadaISO,
      monto: c.monto,
      descripcion: c.descripcion,
      ...(c.contraEntrega ? { contraEntrega: true as const } : {}),
    };
  });
}

// ── 4. Reconciliación idempotente ───────────────────────────────────────────────

/**
 * Diff drafts-vs-existentes por numCuota. INTOCABLES (van a untouched y su draft
 * colisionante se DESCARTA — jamás se pisa ni duplica): estado ≠ PROGRAMADO, o
 * fechaEmision seteada, u origen MANUAL. PROGRAMADO con fecha/monto distinto →
 * toUpdate. PROGRAMADO sin draft (el plan se achicó) → toDelete.
 * Re-run sin cambios ⇒ cero mutaciones (idempotencia: el botón se aprieta 2 veces
 * sin efecto — y el @@unique([servicioId, numCuota]) es la red dura en DB).
 *
 * ⚠ El borrado pedía ADEMÁS `origen ∈ {PLAN, CATCH_UP}`, y esa condición hacía que
 * achicar un plan no borrara nunca nada: los 202 cobros de la base son IMPORTACION,
 * así que esa rama jamás se ejecutó en producción. Salió midiendo el caso Wherex —
 * se cortó el contrato, el plan bajó de 4 cuotas a 2, y el cobro #4 (PROGRAMADO, sin
 * factura, que el plan ya no quiere) se quedaba igual.
 *
 * Se sacó porque no protegía nada que `esIntocable` no proteja ya: lo COBRADO, lo
 * FACTURADO y lo MANUAL siguen intactos. Lo que queda —un cobro futuro, sin factura,
 * que el plan activo dejó de pedir— no es historia importada: es una proyección que
 * el plan contradice, y dejarla es lo que hace que el cronograma mienta.
 */
/**
 * ¿El motor NO va a poder reescribir este cobro al regenerar?
 *
 * Tres motivos en OR, y la distinción importa: **no alcanza con quitarle la factura** si además
 * salió de PROGRAMADO. Es el nudo que hacía que «Revertir factura» no desbloqueara nada.
 *
 * ⚠ La firma es ESTRUCTURAL a propósito. Esta regla se necesita en dos formas distintas —el
 * `CobroExistente` del motor y el DTO de la pantalla— y hasta el 2026-09-04 estaba **escrita
 * dos veces**, con un comentario pidiendo sincronizarlas a mano. Nada las ataba: la pantalla
 * podía prometer algo que el motor no hacía.
 */
export function esIntocable(c: { estado: string; fechaEmision: string | null; origen: string }): boolean {
  return c.estado !== "PROGRAMADO" || c.fechaEmision !== null || c.origen === "MANUAL";
}

export function reconcileCobros(drafts: CobroDraft[], existing: CobroExistente[]): ReconcileResult {
  const result: ReconcileResult = { toCreate: [], toUpdate: [], toDelete: [], untouched: [] };
  const byNumCuota = new Map<number, CobroExistente>();
  for (const e of existing) {
    if (e.numCuota !== null) byNumCuota.set(e.numCuota, e);
  }

  const draftNums = new Set<number>();
  for (const d of drafts) {
    draftNums.add(d.numCuota);
    const match = byNumCuota.get(d.numCuota);
    if (!match) {
      result.toCreate.push(d);
    } else if (esIntocable(match)) {
      result.untouched.push(match.id);
    } else if (match.fechaProgramadaISO !== d.fechaProgramadaISO || match.monto !== d.monto) {
      result.toUpdate.push({
        id: match.id,
        fechaProgramadaISO: d.fechaProgramadaISO,
        monto: d.monto,
        periodo: d.periodo,
      });
    } else {
      result.untouched.push(match.id);
    }
  }

  for (const e of existing) {
    if (e.numCuota === null) {
      result.untouched.push(e.id); // manuales sin orden: nunca se tocan
      continue;
    }
    if (!draftNums.has(e.numCuota)) {
      // El único guardarraíl es `esIntocable`: cobrado, facturado o manual no se borran.
      if (esIntocable(e)) result.untouched.push(e.id);
      else result.toDelete.push(e.id);
    }
  }

  return result;
}

// ── 5. Catch-up ─────────────────────────────────────────────────────────────────

/**
 * Separa los drafts a crear en regulares vs catch-up (fechaProgramada < hoy —
 * períodos ya pasados sin cobro, caso Teamnet). Los catch-up se persisten con
 * origen=CATCH_UP + estado PROGRAMADO y disparan la alerta INCONSISTENCIA_CICLO:
 * Alex los revisa y confirma (autonomía en la derivación, confirmación en el dinero).
 */
export function splitCatchUp(
  toCreate: CobroDraft[],
  todayISO: string,
): { regulares: CobroDraft[]; catchUp: CobroDraft[] } {
  const regulares: CobroDraft[] = [];
  const catchUp: CobroDraft[] = [];
  for (const d of toCreate) {
    if (diffDays(d.fechaProgramadaISO, todayISO) > 0) catchUp.push(d);
    else regulares.push(d);
  }
  return { regulares, catchUp };
}

/**
 * ¿Este cobro sigue siendo un catch-up que alguien tiene que confirmar? Un catch-up es un período
 * YA pasado (misma regla que `splitCatchUp`: fecha estrictamente anterior a hoy) que todavía nadie
 * tocó. Lo usan la alerta INCONSISTENCIA_CICLO y `catchUpYaNoVencidos`: una sola regla.
 *
 * ⚠ La fecha entra en la regla porque el plan puede correrla. Kaizen, 2026-09-11: «Generar cobros»
 * creó 7 catch-up (feb a ago), el plan se corrigió minutos después y el motor los movió a oct-2026
 * … abr-2027. Quedaron con origen CATCH_UP y 7 alertas pidiendo confirmar cuotas que todavía no
 * tocan. Una fecha pasada no se vuelve futura sola, así que «ya no está en el pasado» solo puede
 * significar que el plan la movió.
 */
export function esCatchUpPendiente(
  c: { origen: string; estado: string; fechaProgramadaISO: string },
  todayISO: string,
): boolean {
  return c.origen === "CATCH_UP" && c.estado === "PROGRAMADO" && diffDays(c.fechaProgramadaISO, todayISO) > 0;
}

/**
 * Los catch-up que, con la reconciliación aplicada, dejaron de estar en el pasado: el plan los
 * corrió al futuro y vuelven a ser cuotas del plan (origen PLAN). Sin esto el cronograma les
 * seguía poniendo la etiqueta «catch-up» a cuotas de 2027.
 *
 * Solo los que el motor todavía maneja (`esIntocable` falso) y que la reconciliación no borra: uno
 * facturado o cobrado ya lo tocó una persona y conserva su historia.
 */
export function catchUpYaNoVencidos(
  existentes: readonly CobroExistente[],
  rec: ReconcileResult,
  todayISO: string,
): string[] {
  const fechaNueva = new Map(rec.toUpdate.map((u) => [u.id, u.fechaProgramadaISO]));
  const borrados = new Set(rec.toDelete);
  return existentes
    .filter(
      (c) =>
        c.origen === "CATCH_UP" &&
        !esIntocable(c) &&
        !borrados.has(c.id) &&
        !esCatchUpPendiente({ ...c, fechaProgramadaISO: fechaNueva.get(c.id) ?? c.fechaProgramadaISO }, todayISO),
    )
    .map((c) => c.id);
}

// ── 6. Semáforos ────────────────────────────────────────────────────────────────

/**
 * Semáforo de un cobro — DOS RELOJES independientes (Tanda B):
 *   Reloj 1 (¿facturaste?): sin fechaEmision, la fecha programada manda — gris si
 *     todavía falta mucho, amarillo si está en ventana o ya atrasado (mismo color,
 *     la edad se expresa en la alerta, no en el semáforo).
 *   Reloj 2 (¿te pagaron?): ya facturado — azul mientras el crédito no corrió,
 *     rojo si se venció.
 * Fallback duro: un cobro SIN fechaEmision NUNCA es "vencido" — no facturar es
 * trabajo pendiente de Alex, no mora del cliente.
 *
 * ⛔ UNA PROMESA DE PAGO NO CAMBIA EL COLOR (decisión de Alex, 2026-09-12). Hasta entonces una
 * promesa vigente volvía azul una factura vencida y, como la cola, Reportes y el corte solo cuentan
 * como vencido lo rojo, registrarla sacaba la plata del vencido sin que entrara un colón: los
 * US$4.298 de AMVAC y AMC desaparecían de Reportes mientras Proyección, que nunca miró la promesa,
 * los seguía contando. La promesa es una marca al lado (`marcaPromesa`), no un descuento.
 *
 * ⚠ Por eso el parámetro ya no la declara. Un objeto armado en otra variable puede seguir
 * trayéndola (ahí TypeScript no protesta) y da igual: acá no se lee.
 */
export function semaforoCobro(
  cobro: {
    estado: string;
    fechaProgramadaISO: string;
    fechaEmisionISO: string | null;
  } & EntregaDelCobro,
  todayISO: string,
  creditoDias: number = DEFAULT_CREDITO_DIAS,
  ventanaProximaDias: number = VENTANA_PROXIMA_DIAS,
): Semaforo {
  if (cobro.estado === "COBRADO") return "verde";

  // Contra entrega sin entregar: el tiempo no la apura. Sin factura queda gris (no entra a la quincena); facturada,
  // azul (en plazo): se vence recién con la entrega.
  if (esperaLaEntrega(cobro)) return cobro.fechaEmisionISO ? "azul" : "gris";

  if (!cobro.fechaEmisionISO) {
    const diasPasados = diffDays(inicioDeLaFacturacion(cobro.fechaProgramadaISO, cobro), todayISO);
    return diasPasados >= -ventanaProximaDias ? "amarillo" : "gris";
  }

  const vencimientoISO = addDaysISO(inicioDelCredito(cobro.fechaEmisionISO, cobro), creditoDias);
  return diffDays(vencimientoISO, todayISO) > 0 ? "rojo" : "azul";
}

/** Lo de la entrega de un cobro contra entrega (2026-12-11). Opcional: ausente = un cobro como siempre. */
export interface EntregaDelCobro {
  contraEntrega?: boolean;
  entregadoEnISO?: string | null;
}

/**
 * ¿El cobro espera una entrega? (2026-12-11, cambio 5 de Finanzas: Librería Internacional se pactó a dos meses, va por
 * el tercero y se paga contra entrega.) Mientras nadie confirme la entrega, el tiempo no lo vence ni lo atrasa: ni
 * rojo, ni FACTURACION_ATRASADA, ni COBRO_VENCIDO.
 */
export function esperaLaEntrega(c: EntregaDelCobro): boolean {
  return c.contraEntrega === true && !c.entregadoEnISO;
}

/**
 * Las cuotas del plan a las que la persona les CAMBIÓ la marca «contra entrega» al guardar el plan, agrupadas por la
 * marca nueva: `setPlanActivo` la lleva a sus cobros. Una cuota nueva (sin «antes») cuenta como cambiada solo si nace
 * marcada. Una cuota que estaba marcada y ya no está (se quitó, o el plan pasó a otra plantilla) cuenta como desmarcada:
 * si no, su cobro quedaría contra entrega para siempre. Las demás no se tocan: en un cobro que existe manda su marca (ver
 * `ReconcileResult.toUpdate`).
 */
export function cuotasConEntregaCambiada(
  antes: ReadonlyMap<number, boolean>,
  ahora: ReadonlyArray<{ orden: number; contraEntrega?: boolean }>,
): Array<[boolean, number[]]> {
  const marcar: number[] = [];
  const desmarcar: number[] = [];
  for (const c of ahora) {
    const nueva = c.contraEntrega === true;
    const vieja = antes.get(c.orden) ?? false;
    if (nueva === vieja) continue;
    (nueva ? marcar : desmarcar).push(c.orden);
  }
  const siguen = new Set(ahora.map((c) => c.orden));
  for (const [orden, vieja] of antes) if (vieja && !siguen.has(orden)) desmarcar.push(orden);
  desmarcar.sort((a, b) => a - b);
  const out: Array<[boolean, number[]]> = [];
  if (marcar.length > 0) out.push([true, marcar]);
  if (desmarcar.length > 0) out.push([false, desmarcar]);
  return out;
}

/** Desde cuándo toca facturar: el día programado, o la entrega si llegó después (un contra entrega sin factura). */
export function inicioDeLaFacturacion(fechaProgramadaISO: string, c: EntregaDelCobro): string {
  const entrega = c.contraEntrega && c.entregadoEnISO ? toISODate(toUTCDate(c.entregadoEnISO)) : null;
  return entrega && entrega > fechaProgramadaISO ? entrega : fechaProgramadaISO;
}

/** Desde cuándo corre el crédito: la factura, o la entrega si llegó después (un contra entrega facturado antes). */
export function inicioDelCredito(fechaEmisionISO: string, c: EntregaDelCobro): string {
  const entrega = c.contraEntrega && c.entregadoEnISO ? toISODate(toUTCDate(c.entregadoEnISO)) : null;
  return entrega && entrega > fechaEmisionISO ? entrega : fechaEmisionISO;
}

const SEMAFORO_PESO: Record<Semaforo, number> =
  { rojo: 4, amarillo: 3, azul: 2, gris: 1, verde: 0 };

/**
 * Semáforo agregado de la cuenta: el PEOR entre sus cobros no-verdes vivos.
 * Cuenta SIN cobros → GRIS (neutro): verde significa "al día", no "vacío" — una
 * cuenta recién configurada o pendiente de datos no puede verse como cobrada.
 * amarillo pesa más que azul: "por facturar" depende 100% de Alex, más urgente
 * que una cuenta que ya factura y solo espera al cliente.
 */
export function semaforoCuenta(
  cobros: Array<
    {
      estado: string;
      fechaProgramadaISO: string;
      fechaEmisionISO: string | null;
    } & EntregaDelCobro
  >,
  todayISO: string,
  creditoDias: number = DEFAULT_CREDITO_DIAS,
  ventanaProximaDias: number = VENTANA_PROXIMA_DIAS,
): Semaforo {
  if (cobros.length === 0) return "gris";
  let peor: Semaforo = "verde";
  for (const c of cobros) {
    const s = semaforoCobro(c, todayISO, creditoDias, ventanaProximaDias);
    if (SEMAFORO_PESO[s] > SEMAFORO_PESO[peor]) peor = s;
  }
  return peor;
}

/** Qué dice HOY la promesa de pago de un cobro. `null` = no hay nada que marcar. */
export type MarcaPromesa = "vigente" | "incumplida";

/**
 * La marca de la promesa de pago: UNA sola regla para las alertas, la antigüedad, el corte, la
 * cola y el borrador de correo.
 *
 *  - `null` si no hay promesa, si el cobro ya entró o si todavía NO TIENE FACTURA: sin factura el
 *    cliente no debe nada y lo que falta es emitirla (Reloj 1 manda). Es Real Shipping, con una
 *    promesa al 5-oct sobre una cuota que nunca se facturó.
 *  - `"vigente"` hasta el día prometido inclusive: si prometió pagar hoy, hoy todavía puede.
 *  - `"incumplida"` desde el día siguiente sin depósito.
 *
 * ⚠ No mira el crédito a propósito: una promesa rota está rota aunque el crédito no haya corrido.
 * Y no le cambia el color a nadie: el semáforo mira solo el crédito (`semaforoCobro`).
 */
export function marcaPromesa(
  cobro: { estado: string; fechaEmisionISO: string | null; promesaPagoISO?: string | null },
  todayISO: string,
): MarcaPromesa | null {
  if (cobro.estado === "COBRADO" || !cobro.fechaEmisionISO || !cobro.promesaPagoISO) return null;
  return diffDays(cobro.promesaPagoISO, todayISO) > 0 ? "incumplida" : "vigente";
}

// ── 6 bis. La recurrencia que se apaga (etapa 14) ───────────────────────────────

/**
 * ¿Este servicio recurrente se queda sin cuotas por delante? UNA regla para la alerta del feed
 * (`computeAlertSet`) y para la lista de Finanzas (`servicioSinCuotasPorDelante`).
 *
 * ── POR QUÉ ─────────────────────────────────────────────────────────────────────
 * Los conectores y las webs recurrentes entraron por el cargador del libro de Alex: el servicio y sus
 * cuotas, sin plan. Sin plan nada genera la cuota siguiente, así que la recurrencia termina en la
 * última cargada, en silencio. Medido en solo lectura el 2026-09-13, son US$904 al mes: Seléctrica no
 * tiene cuotas desde el 15-ago ni Electrocaribe desde el 15-jul, e IIA, APRECAP, Noelito, Iberorutas
 * y AMC terminan el 30-dic. El aviso que había (SERVICIO_SIN_COBROS) preguntaba por servicios con
 * CERO cobros, y a estos no los iba a ver nunca: arrastran su cola de cuotas importadas.
 *
 * ── LA REGLA ────────────────────────────────────────────────────────────────────
 * ACTIVO, RECURRENTE y SIN plan activo, y su última cuota —en cualquier estado— ya pasó o cae dentro
 * de los próximos 45 días. Sin ninguna cuota cuenta como apagada.
 *  - Con plan no avisa: la SUSCRIPCION la extiende el corte, y un plan con fin lo decidió una persona.
 *    Es Honda CRM (PAREJO, última cuota el 15-ago): si sigue o terminó lo tiene que decir Alex.
 *  - `modalidad` o `planTemplate` ausentes = no se evalúa, igual que MONTOS_DESCUADRADOS.
 *  - ⚠ Don Juan Tours (US$720, una sola cuota en junio) sale como apagada. Si es un pago anual, lo
 *    sucio es la modalidad, y lo resuelve Alex con un plan o dándolo por finalizado.
 */
export interface RecurrenciaSinCuotas {
  /** La última cuota cargada (YYYY-MM-DD). null = no tiene ninguna. */
  ultimaCuotaISO: string | null;
  /** De hoy a la última cuota: negativo = ya pasó. null = no tiene ninguna. */
  diasHastaUltima: number | null;
  /** Ya no le queda ninguna cuota de hoy en adelante. */
  apagada: boolean;
}

export function recurrenciaSinCuotas(
  servicio: { estado: string; modalidad?: string | null; planTemplate?: string | null },
  fechasDeSusCuotas: readonly string[],
  todayISO: string,
  avisoDias: number = AVISO_RECURRENCIA_DIAS,
): RecurrenciaSinCuotas | null {
  if (servicio.estado !== "ACTIVO" || servicio.modalidad !== "RECURRENTE") return null;
  if (servicio.planTemplate !== null) return null; // con plan, o sin saber si lo tiene (ausente)
  let ultima: string | null = null;
  for (const f of fechasDeSusCuotas) {
    const dia = toISODate(toUTCDate(f));
    if (ultima === null || dia > ultima) ultima = dia;
  }
  if (ultima === null) return { ultimaCuotaISO: null, diasHastaUltima: null, apagada: true };
  const dias = diffDays(todayISO, ultima);
  if (dias > avisoDias) return null;
  return { ultimaCuotaISO: ultima, diasHastaUltima: dias, apagada: dias < 0 };
}

/** Por qué un servicio activo no tiene cuotas por delante. */
export type SinCuotasPorDelante =
  | { motivo: "recurrencia"; recurrencia: RecurrenciaSinCuotas }
  | { motivo: "sin-cobros" };

/**
 * La lista «Servicios sin cuotas por delante» de Finanzas (SERVICIO_SIN_COBROS): lo que cazaba
 * siempre —un servicio activo que nunca generó un cobro, de cualquier modalidad (ALFA+, Alliance
 * RH)— más la recurrencia que se apaga, con la MISMA regla que la alerta.
 */
export function servicioSinCuotasPorDelante(
  servicio: { estado: string; modalidad?: string | null; planTemplate?: string | null },
  fechasDeSusCuotas: readonly string[],
  todayISO: string,
): SinCuotasPorDelante | null {
  if (servicio.estado !== "ACTIVO") return null;
  const recurrencia = recurrenciaSinCuotas(servicio, fechasDeSusCuotas, todayISO);
  if (recurrencia) return { motivo: "recurrencia", recurrencia };
  return fechasDeSusCuotas.length === 0 ? { motivo: "sin-cobros" } : null;
}

const SUFIJO_RECURRENCIA = "recurrencia";

/**
 * La clave de la alerta. Es un CUENTA_SIN_DATOS —un tipo nuevo exigía SQL— con sufijo propio: no pisa
 * el «sin fecha de arranque» del mismo servicio, y se cierra por su clave cuando deja de salir
 * (lib/cobranza/alertas-cierre.ts).
 */
export function claveDeRecurrencia(cuentaId: string, servicioId: string): string {
  return `CUENTA_SIN_DATOS:${cuentaId}:${servicioId}:${SUFIJO_RECURRENCIA}`;
}

/**
 * ¿Es la alerta de una recurrencia que se apaga? No es backlog de datos: es facturación que deja de
 * existir. La leen el refresco de la noche (la abre) y el feed (la muestra entre las operativas).
 */
export function esAlertaDeRecurrencia(a: { tipo: string; dedupeKey?: string | null }): boolean {
  return a.tipo === "CUENTA_SIN_DATOS" && !!a.dedupeKey && a.dedupeKey.endsWith(`:${SUFIJO_RECURRENCIA}`);
}

/** Cómo se nombra en pantalla, en lugar de «Cuenta sin datos». */
export const ETIQUETA_ALERTA_RECURRENCIA = "Recurrente sin cuotas";

function mensajeDeRecurrencia(cliente: string, descripcion: string | null, r: RecurrenciaSinCuotas): string {
  const servicio = `el servicio recurrente${descripcion ? ` "${descripcion}"` : ""}`;
  const situacion =
    r.ultimaCuotaISO === null || r.diasHastaUltima === null
      ? "no tiene ninguna cuota cargada"
      : r.apagada
        ? `se quedó sin cuotas: la última fue el ${r.ultimaCuotaISO}, hace ${-r.diasHastaUltima} día(s)`
        : `se queda sin cuotas: la última es el ${r.ultimaCuotaISO}, en ${r.diasHastaUltima} día(s)`;
  return `${cliente}: ${servicio} ${situacion}, y no tiene plan que genere las siguientes. Ponle el plan de suscripción, o márcalo finalizado si terminó.`;
}

// ── 7. Cómputo del set de alertas ───────────────────────────────────────────────

/**
 * Computa el set completo de alertas de la cartera. dedupeKey estable entre
 * corridas: `${tipo}:${cuentaId}:${cobroId | servicioId | "cuenta"}` — es la
 * base del merge/supresión en DB y del diff del digest.
 */
export function computeAlertSet(
  cartera: CarteraEngineInput,
  opts: {
    todayISO: string;
    ventanaProximaDias?: number;
    graciaFacturacionDias?: number;
    creditoDiasDefault?: number;
  },
): AlertaDraft[] {
  const ventana = opts.ventanaProximaDias ?? VENTANA_PROXIMA_DIAS;
  const gracia = opts.graciaFacturacionDias ?? GRACIA_FACTURACION_DIAS;
  const creditoDefault = opts.creditoDiasDefault ?? DEFAULT_CREDITO_DIAS;
  const out: AlertaDraft[] = [];

  for (const cuenta of cartera.cuentas) {
    if (cuenta.excluidaOperacion) continue; // Colby: fuera de la operación estándar
    if (cuenta.incobrable) continue; // ya no se le cobra: nada que alertar (sus alertas vivas se cierran)

    // Sin proyecto real (empresa creada/importada en Cobranza), los "sin datos" son
    // backlog de captura, no operación en riesgo → urgencia BAJA (no inundar el digest).
    const urgenciaSinDatos = cuenta.tieneProyectoReal === false ? "BAJA" : "MEDIA";
    const creditoDias = cuenta.creditoDias ?? creditoDefault;

    // CUENTA_SIN_DATOS — cliente con proyecto sin cuenta / sin servicios / servicio sin arranque
    if (!cuenta.tieneCuenta) {
      out.push({
        dedupeKey: `CUENTA_SIN_DATOS:${cuenta.cuentaId}:cuenta`,
        tipo: "CUENTA_SIN_DATOS",
        urgencia: urgenciaSinDatos,
        cuentaId: cuenta.cuentaId,
        mensaje: `${cuenta.clienteNombre}: tiene proyecto activo pero no tiene cuenta financiera configurada.`,
      });
      continue; // sin cuenta no hay servicios/cobros que evaluar
    }
    if (cuenta.servicios.length === 0) {
      out.push({
        dedupeKey: `CUENTA_SIN_DATOS:${cuenta.cuentaId}:cuenta`,
        tipo: "CUENTA_SIN_DATOS",
        urgencia: urgenciaSinDatos,
        cuentaId: cuenta.cuentaId,
        mensaje: `${cuenta.clienteNombre}: la cuenta no tiene servicios contratados configurados.`,
      });
    }

    // Las fechas de las cuotas de cada servicio, para la recurrencia que se apaga.
    const cuotasPorServicio = new Map<string, string[]>();
    for (const c of cuenta.cobros) {
      const fechas = cuotasPorServicio.get(c.servicioId);
      if (fechas) fechas.push(c.fechaProgramadaISO);
      else cuotasPorServicio.set(c.servicioId, [c.fechaProgramadaISO]);
    }

    for (const s of cuenta.servicios) {
      if (s.estado !== "ACTIVO") continue;
      if (!s.fechaInicioFacturacion) {
        out.push({
          dedupeKey: `CUENTA_SIN_DATOS:${cuenta.cuentaId}:${s.servicioId}`,
          tipo: "CUENTA_SIN_DATOS",
          urgencia: urgenciaSinDatos,
          cuentaId: cuenta.cuentaId,
          mensaje: `${cuenta.clienteNombre}: el servicio${s.descripcion ? ` "${s.descripcion}"` : ""} no tiene fecha de inicio de facturación — no se generan cobros.`,
          evidencia: { servicioId: s.servicioId },
        });
      }

      // La recurrencia que se apaga (etapa 14). Sin ninguna cuota y sin arranque ya lo dice el aviso de
      // arriba: la causa es la misma y se arregla en el mismo lugar.
      const recurrencia = recurrenciaSinCuotas(s, cuotasPorServicio.get(s.servicioId) ?? [], opts.todayISO);
      if (recurrencia && (recurrencia.ultimaCuotaISO !== null || s.fechaInicioFacturacion)) {
        out.push({
          dedupeKey: claveDeRecurrencia(cuenta.cuentaId, s.servicioId),
          tipo: "CUENTA_SIN_DATOS",
          // ⚠ No baja a BAJA sin proyecto real: casi todas estas cuentas vinieron del libro y no tienen
          // proyecto, y lo que se pierde no es un dato sino la facturación de cada mes.
          urgencia: recurrencia.apagada ? "ALTA" : "MEDIA",
          cuentaId: cuenta.cuentaId,
          mensaje: mensajeDeRecurrencia(cuenta.clienteNombre, s.descripcion, recurrencia),
          evidencia: {
            servicioId: s.servicioId,
            ultimaCuota: recurrencia.ultimaCuotaISO,
            diasHastaUltima: recurrencia.diasHastaUltima,
          },
        });
      }

      // MONTOS_DESCUADRADOS — el plan activo no suma el montoTotal del servicio
      // (aviso, NO invariante: PERSONALIZADO parcial es legal — Alex decide).
      if (
        s.planTemplate &&
        s.planTemplate !== "SUSCRIPCION" &&
        s.sumaPlan != null &&
        s.montoTotal != null &&
        Math.abs(s.sumaPlan - s.montoTotal) > 0.01
      ) {
        const diferencia = Math.round((s.sumaPlan - s.montoTotal) * 100) / 100;
        out.push({
          dedupeKey: `MONTOS_DESCUADRADOS:${cuenta.cuentaId}:${s.servicioId}`,
          tipo: "MONTOS_DESCUADRADOS",
          urgencia: "MEDIA",
          cuentaId: cuenta.cuentaId,
          mensaje: `${cuenta.clienteNombre}: el plan de pago${s.descripcion ? ` de "${s.descripcion}"` : ""} suma ${s.sumaPlan.toLocaleString("es-CR")} pero el servicio vale ${s.montoTotal.toLocaleString("es-CR")} (diferencia ${diferencia.toLocaleString("es-CR")}).`,
          evidencia: { servicioId: s.servicioId, montoTotal: s.montoTotal, sumaPlan: s.sumaPlan, diferencia },
        });
      }

      if (
        s.fechaInicioFacturacion &&
        s.anchorActualISO &&
        toISODate(toUTCDate(s.fechaInicioFacturacion)) !== toISODate(toUTCDate(s.anchorActualISO))
      ) {
        // ARRANQUE_CAMBIADO — el CSE movió el anchor DESPUÉS de configurar el servicio.
        // Detección en el cómputo (sin plumbing de eventos): Alex decide si ajustar.
        out.push({
          dedupeKey: `ARRANQUE_CAMBIADO:${cuenta.cuentaId}:${s.servicioId}`,
          tipo: "ARRANQUE_CAMBIADO",
          urgencia: "ALTA",
          cuentaId: cuenta.cuentaId,
          mensaje: `${cuenta.clienteNombre}: el arranque del proyecto cambió (cronograma: ${toISODate(toUTCDate(s.anchorActualISO))}) y difiere de la facturación configurada (${toISODate(toUTCDate(s.fechaInicioFacturacion))}). Los cobros emitidos/cobrados NO se regeneran — revisa si hay que ajustar.`,
          evidencia: {
            servicioId: s.servicioId,
            fechaFacturacion: toISODate(toUTCDate(s.fechaInicioFacturacion)),
            anchorActual: toISODate(toUTCDate(s.anchorActualISO)),
          },
        });
      }
    }

    for (const c of cuenta.cobros) {
      if (c.estado === "COBRADO") continue;
      // Contra entrega sin entregar: ni «falta facturar» por tiempo ni vencido (2026-12-11).
      if (esperaLaEntrega(c)) continue;
      const fechaEmisionISO = c.fechaEmisionISO ?? null;

      // Reloj 1 (¿facturaste?) SIEMPRE prioritario — misma prioridad que
      // semaforoCobro: una promesa de pago NO exime de facturar, así que acá ni
      // se mira c.promesaPagoISO. Fallback duro: sin fechaEmision, NUNCA vencido.
      if (!fechaEmisionISO) {
        const diasPasados = diffDays(inicioDeLaFacturacion(c.fechaProgramadaISO, c), opts.todayISO);
        if (diasPasados > gracia) {
          out.push({
            dedupeKey: `FACTURACION_ATRASADA:${cuenta.cuentaId}:${c.cobroId}`,
            tipo: "FACTURACION_ATRASADA",
            urgencia: "ALTA",
            cuentaId: cuenta.cuentaId,
            cobroId: c.cobroId,
            mensaje: `${cuenta.clienteNombre}: sin facturar hace ${diasPasados} día(s) (programado ${c.fechaProgramadaISO}) — ${c.monto.toLocaleString("es-CR")}.`,
            evidencia: { servicioId: c.servicioId, fechaProgramada: c.fechaProgramadaISO, monto: c.monto, diasPasados },
          });
        } else if (diasPasados >= -ventana) {
          out.push({
            dedupeKey: `COBRO_PROXIMO:${cuenta.cuentaId}:${c.cobroId}`,
            tipo: "COBRO_PROXIMO",
            urgencia: "MEDIA",
            cuentaId: cuenta.cuentaId,
            cobroId: c.cobroId,
            mensaje: `${cuenta.clienteNombre}: falta facturar ${c.monto.toLocaleString("es-CR")} — entra a la quincena (programado ${c.fechaProgramadaISO}).`,
            evidencia: { servicioId: c.servicioId, fechaProgramada: c.fechaProgramadaISO, monto: c.monto },
          });
        }
        // fuera de ventana hacia el futuro: silencio (gris, sin alerta)
      } else {
        // Reloj 2 (¿te pagaron?) — ya facturado. Manda el crédito; la promesa es una marca.
        //  - Promesa INCUMPLIDA (la fecha pasó sin COBRADO) → PROMESA_INCUMPLIDA (ALTA). Ocupa el
        //    lugar del vencido: 1 alerta por cobro, y en la base es la misma fila que sube.
        //  - Crédito corrido → COBRO_VENCIDO (ALTA), haya o no una promesa vigente, y el mensaje
        //    dice la fecha prometida. ⛔ Hasta el 2026-09-12 la promesa vigente la callaba y la
        //    alerta desaparecía hasta la fecha prometida. Decisión de Alex: no desaparece.
        const promesaISO = c.promesaPagoISO ?? null;
        const marca = marcaPromesa(
          { estado: c.estado, fechaEmisionISO, promesaPagoISO: promesaISO },
          opts.todayISO,
        );
        const vencimientoISO = addDaysISO(inicioDelCredito(fechaEmisionISO, c), creditoDias);
        const diasVencido = diffDays(vencimientoISO, opts.todayISO);
        if (promesaISO && marca === "incumplida") {
          const diasDesdePromesa = diffDays(promesaISO, opts.todayISO);
          out.push({
            dedupeKey: `PROMESA_INCUMPLIDA:${cuenta.cuentaId}:${c.cobroId}`,
            tipo: "PROMESA_INCUMPLIDA",
            urgencia: "ALTA",
            cuentaId: cuenta.cuentaId,
            cobroId: c.cobroId,
            mensaje: `${cuenta.clienteNombre}: prometió pagar ${c.monto.toLocaleString("es-CR")} el ${promesaISO} y ya pasaron ${diasDesdePromesa} día(s) sin cobro.`,
            evidencia: {
              servicioId: c.servicioId,
              promesaPago: promesaISO,
              fechaProgramada: c.fechaProgramadaISO,
              monto: c.monto,
              diasDesdePromesa,
            },
          });
        } else if (diasVencido > 0) {
          const prometio = promesaISO && marca === "vigente" ? promesaISO : null;
          out.push({
            dedupeKey: `COBRO_VENCIDO:${cuenta.cuentaId}:${c.cobroId}`,
            tipo: "COBRO_VENCIDO",
            urgencia: "ALTA",
            cuentaId: cuenta.cuentaId,
            cobroId: c.cobroId,
            mensaje: `${cuenta.clienteNombre}: cobro de ${c.monto.toLocaleString("es-CR")} vencido hace ${diasVencido} día(s) (facturado ${fechaEmisionISO}, crédito ${creditoDias}d)${prometio ? ` — prometió pagar el ${prometio}` : ""}.`,
            evidencia: {
              servicioId: c.servicioId,
              fechaEmision: fechaEmisionISO,
              creditoDias,
              monto: c.monto,
              diasVencido,
              ...(prometio ? { promesaPago: prometio } : {}),
            },
          });
        }
        // dentro del crédito y sin promesa rota: silencio — estado sano, no debe generar ruido
      }

      // Solo mientras sigue en el pasado: un catch-up que el plan corrió al futuro no pide nada.
      if (esCatchUpPendiente(c, opts.todayISO)) {
        out.push({
          dedupeKey: `INCONSISTENCIA_CICLO:${cuenta.cuentaId}:${c.cobroId}`,
          tipo: "INCONSISTENCIA_CICLO",
          urgencia: "MEDIA",
          cuentaId: cuenta.cuentaId,
          cobroId: c.cobroId,
          mensaje: `${cuenta.clienteNombre}: cobro de catch-up generado por desfase de arranque (${c.fechaProgramadaISO}) — pendiente de tu confirmación.`,
          evidencia: { servicioId: c.servicioId, fechaProgramada: c.fechaProgramadaISO, monto: c.monto },
        });
      }
    }
  }

  return out;
}

// ── 8. Diff del digest ──────────────────────────────────────────────────────────

/** Diff por dedupeKey entre la corrida anterior y la actual (el corte quincenal de los días 1 y 15). */
export function diffAlertSets(prev: AlertaDraft[], current: AlertaDraft[]): DiffAlertas {
  const prevKeys = new Set(prev.map((a) => a.dedupeKey));
  const currKeys = new Set(current.map((a) => a.dedupeKey));
  const nuevas = current.filter((a) => !prevKeys.has(a.dedupeKey));
  const resueltas = prev.filter((a) => !currKeys.has(a.dedupeKey));
  const persistentes = current.length - nuevas.length;
  return { nuevas, resueltas, persistentes, sinCambios: nuevas.length === 0 && resueltas.length === 0 };
}

// ── 9. Proyección de ingresos ("plata que viene") ───────────────────────────────

/** Meses de horizonte de la proyección (rango pedido: 3-6). */
export const PROYECCION_HORIZONTE_MESES = 6;
/** Cuántos meses (desde el actual) se desglosan por QUINCENA; el resto va mensual. */
export const PROYECCION_MESES_EN_QUINCENAS = 2;

export interface CobroProyeccionInput {
  cobroId: string;
  cuentaId: string;
  clienteNombre: string;
  estado: string; // COBRADO se excluye adentro
  fechaProgramadaISO: string;
  monto: number;
  moneda: "CRC" | "USD";
  /** Criterio único de vencido (2026-07-24). Ausente/null = nunca se facturó. */
  fechaEmisionISO?: string | null;
  /** Crédito de la cuenta ya resuelto. Ausente = DEFAULT_CREDITO_DIAS. */
  creditoDias?: number | null;
  /** Contra entrega (`esperaLaEntrega`): sin entrega no está vencido. Ausente = no. */
  contraEntrega?: boolean;
  entregadoEnISO?: string | null;
}

/** Totales por moneda SEPARADOS — jamás se convierten ni suman entre sí. */
export interface TotalesMoneda {
  CRC: number;
  USD: number;
}

export interface BucketProyeccion {
  key: string; // "2026-07-Q2" | "2026-09"
  etiqueta: string; // "16–31 jul" | "sep 2026"
  granularidad: "quincena" | "mes";
  desdeISO: string;
  hastaISO: string;
  totales: TotalesMoneda;
  cobros: CobroProyeccionInput[];
}

export interface ProyeccionIngresos {
  /** Vencidos (facturado + crédito consumido) "en riesgo" — APARTE de los buckets futuros. */
  vencidos: { totales: TotalesMoneda; cobros: CobroProyeccionInput[] };
  /** Atrasado y SIN factura emitida. Ni vencido (el cliente no debe nada todavía) ni
   *  proyectable (no se sabe cuándo se emitirá) → bloque propio, FUERA del neto.
   *  Decisión de Finanzas 2026-07-24. */
  porFacturar: { totales: TotalesMoneda; cobros: CobroProyeccionInput[] };
  buckets: BucketProyeccion[]; // quincenas del horizonte cercano, luego meses; vacíos SÍ se emiten
  fueraDeHorizonte: number; // count informativo de cobros más allá del horizonte
}

const MESES_CORTOS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

/** Un bucket del esqueleto, ANTES de que cada lado lo decore (totales/items). */
interface BucketBase {
  key: string; // "2026-07-Q2" | "2026-09"
  etiqueta: string; // "16–31 jul" | "sep 2026"
  granularidad: "quincena" | "mes";
  desdeISO: string;
  hastaISO: string;
}

/**
 * Esqueleto COMPARTIDO de buckets — lo consumen el lado ENTRA (proyectarIngresos)
 * y el lado SALE (proyectarCostos, fase 4): quincenas del mes actual (la Q1 ya
 * pasada del mes actual NO se emite si hoy > 15) y de los siguientes
 * `mesesEnQuincenas`, luego meses hasta el horizonte. El clamp de
 * mesesEnQuincenas vive ACÁ para que ambos lados lo hereden idéntico — es la
 * garantía de que la caja neta matchea buckets por key.
 */
function esqueletoBuckets(
  todayISO: string,
  horizonteMeses: number,
  mesesEnQuincenasRaw: number,
): { base: BucketBase[]; finHorizonteISO: string } {
  const mesesEnQuincenas = Math.min(mesesEnQuincenasRaw, horizonteMeses);
  const hoy = toUTCDate(todayISO);
  const hoyISO = toISODate(hoy);
  const y0 = hoy.getUTCFullYear();
  const m0 = hoy.getUTCMonth();
  const dia0 = hoy.getUTCDate();

  const base: BucketBase[] = [];
  const mk = (y: number, mIdx: number) => new Date(Date.UTC(y, mIdx, 1));
  for (let off = 0; off < mesesEnQuincenas; off++) {
    const b = mk(y0, m0 + off);
    const y = b.getUTCFullYear();
    const mi = b.getUTCMonth();
    const mm = String(mi + 1).padStart(2, "0");
    const fin = daysInMonthUTC(y, mi);
    const mitades: Array<{ q: 1 | 2; desde: number; hasta: number }> = [
      { q: 1, desde: 1, hasta: 15 },
      { q: 2, desde: 16, hasta: fin },
    ];
    for (const { q, desde, hasta } of mitades) {
      if (off === 0 && q === 1 && dia0 > 15) continue; // la quincena YA pasada del mes actual no se emite
      base.push({
        key: `${y}-${mm}-Q${q}`,
        etiqueta: `${desde}–${hasta} ${MESES_CORTOS[mi]}`,
        granularidad: "quincena",
        desdeISO: `${y}-${mm}-${String(desde).padStart(2, "0")}`,
        hastaISO: `${y}-${mm}-${String(hasta).padStart(2, "0")}`,
      });
    }
  }
  for (let off = mesesEnQuincenas; off < horizonteMeses; off++) {
    const b = mk(y0, m0 + off);
    const y = b.getUTCFullYear();
    const mi = b.getUTCMonth();
    const mm = String(mi + 1).padStart(2, "0");
    const fin = daysInMonthUTC(y, mi);
    base.push({
      key: `${y}-${mm}`,
      etiqueta: `${MESES_CORTOS[mi]} ${y}`,
      granularidad: "mes",
      desdeISO: `${y}-${mm}-01`,
      hastaISO: `${y}-${mm}-${String(fin).padStart(2, "0")}`,
    });
  }
  const finHorizonteISO = base.length > 0 ? base[base.length - 1].hastaISO : hoyISO;
  return { base, finHorizonteISO };
}

/**
 * Proyección de ingresos por QUINCENA (horizonte cercano) + MES (resto), con
 * totales CRC y USD SEPARADOS (sin tipo de cambio — otra iteración). Reglas:
 *  - COBRADO se excluye (ya entró).
 *  - atrasado y SIN factura → `porFacturar` (aparte, no proyectable).
 *  - vencido (facturado + crédito consumido) → `vencidos` (en riesgo), NO a los buckets.
 *  - pasado pero aún sin vencer → bucket de la quincena ACTUAL (entra ya).
 *  - quincena = día 1–15 / 16–fin de mes (fin clampeado: febrero 16–28/29).
 *  - buckets vacíos intermedios SÍ se emiten (la línea de tiempo no salta meses).
 *  - más allá del horizonte → `fueraDeHorizonte` (contador).
 */
export function proyectarIngresos(
  cobros: CobroProyeccionInput[],
  opts: {
    todayISO: string;
    horizonteMeses?: number;
    mesesEnQuincenas?: number;
    /** Crédito por defecto si el cobro no trae el de su cuenta. */
    creditoDiasDefault?: number;
  },
): ProyeccionIngresos {
  const horizonteMeses = opts.horizonteMeses ?? PROYECCION_HORIZONTE_MESES;
  const creditoDefault = opts.creditoDiasDefault ?? DEFAULT_CREDITO_DIAS;
  const hoyISO = toISODate(toUTCDate(opts.todayISO));

  const { base, finHorizonteISO } = esqueletoBuckets(
    opts.todayISO,
    horizonteMeses,
    opts.mesesEnQuincenas ?? PROYECCION_MESES_EN_QUINCENAS,
  );
  const buckets: BucketProyeccion[] = base.map((b) => ({
    ...b,
    totales: { CRC: 0, USD: 0 },
    cobros: [],
  }));

  const vencidos: ProyeccionIngresos["vencidos"] = { totales: { CRC: 0, USD: 0 }, cobros: [] };
  const porFacturar: ProyeccionIngresos["porFacturar"] = { totales: { CRC: 0, USD: 0 }, cobros: [] };
  let fueraDeHorizonte = 0;

  const ordenados = [...cobros].sort(
    (a, b) => a.fechaProgramadaISO.localeCompare(b.fechaProgramadaISO) || a.cobroId.localeCompare(b.cobroId),
  );
  for (const c of ordenados) {
    if (c.estado === "COBRADO") continue;
    const diasPasados = diffDays(c.fechaProgramadaISO, opts.todayISO);

    // Se le pasó la fecha y no tiene factura: no es vencido (el cliente no debe
    // nada) pero tampoco se puede proyectar — no se sabe cuándo se va a emitir.
    // Bloque propio, fuera del neto. Decisión de Finanzas 2026-07-24.
    if (diasPasados > 0 && !c.fechaEmisionISO) {
      porFacturar.cobros.push(c);
      porFacturar.totales[c.moneda] = round2(porFacturar.totales[c.moneda] + c.monto);
      continue;
    }

    // Vencido = MISMO criterio que el resto del módulo (semaforoCobro): factura
    // emitida y crédito del cliente consumido. Ya no "fechaProgramada + umbral".
    const sem = semaforoCobro(
      {
        estado: c.estado,
        fechaProgramadaISO: c.fechaProgramadaISO,
        fechaEmisionISO: c.fechaEmisionISO ?? null,
        contraEntrega: c.contraEntrega,
        entregadoEnISO: c.entregadoEnISO,
      },
      opts.todayISO,
      c.creditoDias ?? creditoDefault,
    );
    if (sem === "rojo") {
      vencidos.cobros.push(c);
      vencidos.totales[c.moneda] = round2(vencidos.totales[c.moneda] + c.monto);
      continue;
    }
    // Pasado pero todavía sin vencer cuenta como "entra ya": quincena actual.
    const fechaEfectiva = diasPasados > 0 ? hoyISO : toISODate(toUTCDate(c.fechaProgramadaISO));
    if (fechaEfectiva > finHorizonteISO) {
      fueraDeHorizonte++;
      continue;
    }
    const bucket = buckets.find((b) => fechaEfectiva >= b.desdeISO && fechaEfectiva <= b.hastaISO);
    if (!bucket) {
      fueraDeHorizonte++; // no debería pasar (esqueleto continuo), red de seguridad
      continue;
    }
    bucket.cobros.push(c);
    bucket.totales[c.moneda] = round2(bucket.totales[c.moneda] + c.monto);
  }

  return { vencidos, porFacturar, buckets, fueraDeHorizonte };
}

// ── 10. Métricas de cartera + riesgo de pago (fase 3 — analítica) ───────────────

/** Suma `days` días a una fecha ISO (UTC estricto). Exportado: el digest calcula el próximo corte. */
export function addDaysISO(iso: string, days: number): string {
  const d = toUTCDate(iso);
  d.setUTCDate(d.getUTCDate() + days);
  return toISODate(d);
}

const round1 = (n: number) => Math.round(n * 10) / 10;

export interface AgingBuckets {
  d0_30: number;
  d31_60: number;
  d61_90: number;
  d90mas: number;
}

/**
 * Cubo de antigüedad de una edad en días (desde la fecha programada). Bordes
 * CERRADOS arriba: 30 → d0_30, 31 → d31_60, 90 → d61_90, 91 → d90mas.
 *
 * Vive acá (y no en lib/cobranza/antiguedad.ts, que es quien lo reexporta para la
 * UI) solo para no crear un ciclo de imports: ese módulo ya depende de este. Lo
 * que importa es que haya UNA definición — el snapshot y la lista de cobros no
 * pueden discrepar sobre en qué cubo cae la plata.
 */
export function bucketAntiguedad(edadDias: number): keyof AgingBuckets {
  if (edadDias <= 30) return "d0_30";
  if (edadDias <= 60) return "d31_60";
  if (edadDias <= 90) return "d61_90";
  return "d90mas";
}

export interface MetricasMoneda {
  /** Montos por semáforo del cobro (mapeo 1:1 — cero definiciones nuevas de "vencido"). */
  totalVencido: number; // rojos
  totalPorCobrar: number; // amarillos
  totalProgramado: number; // grises
  /** Atrasado y SIN factura emitida. Transversal a los tres de arriba: no es vencido
   *  (el cliente no debe nada todavía) pero tampoco puede quedar invisible — es
   *  trabajo pendiente de Smarteam. Ver la decisión de Finanzas en DECISIONS.md. */
  totalSinFacturar: number;
  nSinFacturar: number;
  /** COBRADOs con fechaCobro dentro de la ventana (desde el corte anterior, exclusivo → hoy]. */
  totalCobradoDesdeUltimoCorte: number;
  /** SOLO vencidos, por días de atraso. Invariante: Σ buckets === totalVencido. */
  aging: AgingBuckets;
  /**
   * DSO proxy de control (sin ventas contables): promedio ponderado por monto de
   * la antigüedad en días de los cobros no-COBRADO EXIGIBLES (fecha ≤ hoy).
   * null = sin cobros elegibles (honestidad: no es 0).
   */
  dso: number | null;
  /** Comportamiento realizado: promedio de (fechaCobro − fechaProgramada) de los COBRADOs. Puede ser negativo. */
  diasPromedioCobro: number | null;
  /** Lo que la cartera dice que entra hasta el próximo corte (regla de gracia de proyectarIngresos). */
  proyectadoProximoCorte: number;
  /**
   * La promesa de pago es MARCA, no descuento (2026-09-12). Opcionales porque los cortes guardados
   * antes no los traen.
   *  - `vencidoConPromesa`: la parte de `totalVencido` con una promesa VIGENTE. Ya está dentro del
   *    vencido: no se suma aparte.
   *  - `promesaIncumplida`: facturas cuya fecha prometida pasó sin depósito, estén o no vencidas
   *    por crédito (`marcaPromesa`).
   */
  vencidoConPromesa?: number;
  nVencidoConPromesa?: number;
  promesaIncumplida?: number;
  nPromesaIncumplida?: number;
}

export interface MetricasCartera {
  /** 1 = vencido contado desde la fecha programada (criterio viejo, pre-2026-07-24).
   *  2 = vencido = factura emitida + crédito consumido (criterio único de Finanzas).
   *  3 = además la ventana arranca en el día de Costa Rica del corte anterior y lo proyectado llega
   *      hasta el próximo día de corte real (1 o 15), no a +7 días (2026-09-12). Quien llama pasa
   *      `inicioDeVentanaISO` y `proximoDiaDeCorteISO`. Los cortes guardados conservan su versión, y
   *      Reportes no compara versiones distintas (lib/cobranza/series-cortes.ts).
   *  4 = además una promesa de pago ya no saca la factura del vencido (decisión de Alex, 2026-09-12):
   *      con el mismo corte, el vencido de la versión 3 leía US$4.298 menos. */
  version: 1 | 2 | 3 | 4;
  /** Ventana del corte — desdeISO null = primer corte (sin historia, declarado). */
  ventana: { desdeISO: string | null; hastaISO: string; proximoCorteISO: string };
  moneda: { CRC: MetricasMoneda; USD: MetricasMoneda };
  cuentasRojas: number;
  cuentasAmarillas: number;
  /** Honestidad de datos: cuánto de la cartera está realmente medido. */
  cobertura: {
    cuentasTotales: number; // en el universo (excluidas de operación fuera de TODO)
    cuentasConfiguradas: number;
    cuentasPendienteDatos: number;
    cuentasSinCobros: number; // configuradas pero sin nada que medir — NO cuentan como sanas
  };
}

// NOTA (2026-07-24): acá vivían `semaforoLegacyPorFecha` y
// `semaforoCuentaLegacyPorFecha` — la réplica del modelo de UN reloj (fechaProgramada
// + umbral, sin mirar la factura) que usaba computeMetricasCartera. Finanzas definió
// un criterio ÚNICO de vencido (factura emitida + crédito consumido), así que las
// métricas pasaron a `semaforoCobro`/`semaforoCuenta` y estas se borraron a propósito:
// dejarlas sin lectores era una invitación a que el criterio viejo volviera a colarse.

/**
 * Computa las métricas agregadas de la cartera para el SnapshotCartera del corte.
 * Reglas de honestidad (constraint de la fase): cuentas excluidas de operación
 * fuera de TODO; sin configurar / sin cobros NO aportan a totales, DSO ni aging
 * (la cobertura lo declara); cobros sin `moneda` no entran (no se adivina).
 */
export function computeMetricasCartera(
  cartera: CarteraEngineInput,
  opts: {
    todayISO: string;
    desdeUltimoCorteISO: string | null;
    proximoCorteISO: string;
    /** Crédito por defecto cuando la cuenta no trae el suyo. Ausente = DEFAULT_CREDITO_DIAS. */
    creditoDiasDefault?: number;
  },
): MetricasCartera {
  const creditoDefault = opts.creditoDiasDefault ?? DEFAULT_CREDITO_DIAS;
  const mkMoneda = (): MetricasMoneda => ({
    totalVencido: 0,
    totalPorCobrar: 0,
    totalProgramado: 0,
    totalSinFacturar: 0,
    nSinFacturar: 0,
    totalCobradoDesdeUltimoCorte: 0,
    aging: { d0_30: 0, d31_60: 0, d61_90: 0, d90mas: 0 },
    dso: null,
    diasPromedioCobro: null,
    proyectadoProximoCorte: 0,
    vencidoConPromesa: 0,
    nVencidoConPromesa: 0,
    promesaIncumplida: 0,
    nPromesaIncumplida: 0,
  });
  const moneda = { CRC: mkMoneda(), USD: mkMoneda() };
  const dsoAcc = { CRC: { peso: 0, suma: 0 }, USD: { peso: 0, suma: 0 } };
  const cobroAcc = { CRC: { n: 0, suma: 0 }, USD: { n: 0, suma: 0 } };

  let cuentasRojas = 0;
  let cuentasAmarillas = 0;
  const cobertura = {
    cuentasTotales: 0,
    cuentasConfiguradas: 0,
    cuentasPendienteDatos: 0,
    cuentasSinCobros: 0,
  };

  for (const cuenta of cartera.cuentas) {
    if (cuenta.excluidaOperacion || cuenta.incobrable) continue;
    cobertura.cuentasTotales++;
    if (!cuenta.tieneCuenta) continue; // sin configurar: cuenta en el universo, nada que medir
    cobertura.cuentasConfiguradas++;
    if (cuenta.estadoCuenta === "PENDIENTE_DATOS") cobertura.cuentasPendienteDatos++;
    if (cuenta.cobros.length === 0) {
      cobertura.cuentasSinCobros++;
      continue; // vacía ≠ sana: no aporta ni al verde ni a los denominadores
    }

    const creditoDias = cuenta.creditoDias ?? creditoDefault;
    // ⚠ Sin la promesa, a mano: acá TypeScript no avisaría si viajara (objeto armado en un map).
    const cobrosSem = cuenta.cobros.map((c) => ({
      estado: c.estado,
      fechaProgramadaISO: c.fechaProgramadaISO,
      fechaEmisionISO: c.fechaEmisionISO ?? null,
      contraEntrega: c.contraEntrega,
      entregadoEnISO: c.entregadoEnISO,
    }));
    const sem = semaforoCuenta(cobrosSem, opts.todayISO, creditoDias);
    if (sem === "rojo") cuentasRojas++;
    else if (sem === "amarillo") cuentasAmarillas++;

    for (const c of cuenta.cobros) {
      if (!c.moneda) continue; // sin moneda no se adivina
      const m = moneda[c.moneda];

      if (c.estado === "COBRADO") {
        if (c.fechaCobroISO) {
          const acc = cobroAcc[c.moneda];
          acc.n++;
          acc.suma += diffDays(c.fechaProgramadaISO, c.fechaCobroISO);
          if (
            opts.desdeUltimoCorteISO &&
            c.fechaCobroISO > opts.desdeUltimoCorteISO &&
            c.fechaCobroISO <= opts.todayISO
          ) {
            m.totalCobradoDesdeUltimoCorte = round2(m.totalCobradoDesdeUltimoCorte + c.monto);
          }
        }
        continue;
      }

      // CRITERIO ÚNICO DE "VENCIDO" (decisión de Finanzas, 2026-07-24): vencido =
      // factura EMITIDA y crédito del cliente consumido. Lo que todavía no se
      // facturó NO está vencido — "siempre van a haber facturas sin hacer y eso no
      // significa que estén vencidas". Es el mismo `semaforoCobro` que usa la cola
      // de cobros y el mismo que ya usaba el motor de alertas: una sola definición
      // en todo el módulo. (Antes acá vivía `semaforoLegacyPorFecha`, que contaba
      // desde la fecha programada e inflaba el vencido en $19.962 sobre la cartera
      // real del 2026-07-24.)
      const s = semaforoCobro(
        {
          estado: c.estado,
          fechaProgramadaISO: c.fechaProgramadaISO,
          fechaEmisionISO: c.fechaEmisionISO ?? null,
          contraEntrega: c.contraEntrega,
          entregadoEnISO: c.entregadoEnISO,
        },
        opts.todayISO,
        creditoDias,
      );
      const edad = diffDays(c.fechaProgramadaISO, opts.todayISO); // >0 = pasado
      const sinFacturar = edad > 0 && !c.fechaEmisionISO && !esperaLaEntrega(c);

      // Los tres totales son EXHAUSTIVOS sobre lo no cobrado: cada colón cae en uno
      // y solo uno. `semaforoCobro` tiene un estado más que el semáforo viejo —AZUL
      // (facturado y todavía dentro del crédito)— y olvidarlo hacía desaparecer esa
      // plata de los totales. Azul y amarillo son ambos "por cobrar": uno espera al
      // cliente, el otro espera la factura; la distinción vive en totalSinFacturar.
      if (s === "rojo") {
        m.totalVencido = round2(m.totalVencido + c.monto);
        // Contra entrega entregado tarde: la antigüedad corre desde la entrega (igual que `clasificarCobro`).
        const bucket = bucketAntiguedad(diffDays(inicioDeLaFacturacion(c.fechaProgramadaISO, c), opts.todayISO));
        m.aging[bucket] = round2(m.aging[bucket] + c.monto);
      } else if (s === "amarillo" || s === "azul") {
        m.totalPorCobrar = round2(m.totalPorCobrar + c.monto);
      } else {
        m.totalProgramado = round2(m.totalProgramado + c.monto); // gris
      }

      // La promesa es MARCA: se cuenta al lado y nunca resta del vencido (misma regla que
      // `resumenAntiguedad`, para que el corte y la pantalla de hoy digan lo mismo).
      const marca = marcaPromesa(
        { estado: c.estado, fechaEmisionISO: c.fechaEmisionISO ?? null, promesaPagoISO: c.promesaPagoISO },
        opts.todayISO,
      );
      if (marca === "vigente" && s === "rojo") {
        m.vencidoConPromesa = round2((m.vencidoConPromesa ?? 0) + c.monto);
        m.nVencidoConPromesa = (m.nVencidoConPromesa ?? 0) + 1;
      }
      if (marca === "incumplida") {
        m.promesaIncumplida = round2((m.promesaIncumplida ?? 0) + c.monto);
        m.nPromesaIncumplida = (m.nPromesaIncumplida ?? 0) + 1;
      }

      // Se le pasó la fecha y nunca se facturó: sale del vencido pero NO desaparece
      // — es trabajo pendiente de Smarteam y tiene su propia línea. Se cuenta APARTE
      // de los totales por semáforo (un mismo cobro puede ser amarillo y estar acá).
      if (sinFacturar) {
        m.totalSinFacturar = round2(m.totalSinFacturar + c.monto);
        m.nSinFacturar++;
      }

      // DSO: días que la plata YA FACTURADA lleva sin entrar, ponderados por monto.
      // Solo lo facturado (decisión de Finanzas): mide cuánto tarda el CLIENTE en
      // pagar, no cuánto tardamos nosotros en emitir. Incluir lo no facturado
      // mezclaba dos problemas y bajaba el indicador (96,1 d en vez de 108,8 d).
      if (edad >= 0 && c.fechaEmisionISO) {
        dsoAcc[c.moneda].peso += c.monto;
        dsoAcc[c.moneda].suma += edad * c.monto;
      }

      // Proyectado al próximo corte: no-vencidos con fecha efectiva (gracia → hoy)
      // dentro de la ventana — el corte SIGUIENTE lo compara contra su cobrado real.
      if (s !== "rojo") {
        const fechaEfectiva = edad > 0 ? opts.todayISO : c.fechaProgramadaISO;
        if (fechaEfectiva <= opts.proximoCorteISO) {
          m.proyectadoProximoCorte = round2(m.proyectadoProximoCorte + c.monto);
        }
      }
    }
  }

  for (const mon of ["CRC", "USD"] as const) {
    if (dsoAcc[mon].peso > 0) moneda[mon].dso = round1(dsoAcc[mon].suma / dsoAcc[mon].peso);
    if (cobroAcc[mon].n > 0) moneda[mon].diasPromedioCobro = round1(cobroAcc[mon].suma / cobroAcc[mon].n);
  }

  return {
    version: 4,
    ventana: {
      desdeISO: opts.desdeUltimoCorteISO,
      hastaISO: opts.todayISO,
      proximoCorteISO: opts.proximoCorteISO,
    },
    moneda,
    cuentasRojas,
    cuentasAmarillas,
    cobertura,
  };
}

/** Umbral del riesgo de pago: días de atraso POR ENCIMA del comportamiento histórico. */
export const RIESGO_UMBRAL_DIAS = 15;

export interface RiesgoPagoItem {
  cobroId: string;
  cuentaId: string;
  servicioId: string;
  clienteNombre: string;
  moneda: "CRC" | "USD" | null;
  monto: number;
  fechaProgramadaISO: string;
  diasAtraso: number;
  /** Comportamiento histórico de la cuenta (promedio fechaCobro−fechaProgramada de sus COBRADOs). null = sin historia. */
  promedioHistoricoDias: number | null;
  umbralAplicado: number; // (promedio ?? 0) + umbral
  excedenteDias: number; // diasAtraso − umbralAplicado
}

/**
 * Riesgo de pago V1 — REGLA SIMPLE, sin ML (documentada en DECISIONS): una cuenta
 * que suele pagar a N días de la fecha y lleva N + umbral sin pagar está en riesgo.
 * Sin historia de COBRADOs → bandera si el atraso supera el umbral a secas. El
 * promedio NO se clampea: el buen pagador (promedio negativo) se bandera antes —
 * esa ES la señal. El patrón aprendido por cliente queda para cuando haya historia.
 */
export function computeRiesgoPago(
  cartera: CarteraEngineInput,
  opts: { todayISO: string; umbralDias?: number },
): RiesgoPagoItem[] {
  const umbral = opts.umbralDias ?? RIESGO_UMBRAL_DIAS;
  const out: RiesgoPagoItem[] = [];

  for (const cuenta of cartera.cuentas) {
    if (cuenta.excluidaOperacion || cuenta.incobrable || !cuenta.tieneCuenta) continue;

    const cobrados = cuenta.cobros.filter((c) => c.estado === "COBRADO" && c.fechaCobroISO);
    const promedio =
      cobrados.length > 0
        ? round1(
            cobrados.reduce((acc, c) => acc + diffDays(c.fechaProgramadaISO, c.fechaCobroISO!), 0) /
              cobrados.length,
          )
        : null;
    const umbralAplicado = round1((promedio ?? 0) + umbral);

    for (const c of cuenta.cobros) {
      if (c.estado === "COBRADO") continue;
      const diasAtraso = diffDays(c.fechaProgramadaISO, opts.todayISO);
      if (diasAtraso > umbralAplicado) {
        out.push({
          cobroId: c.cobroId,
          cuentaId: cuenta.cuentaId,
          servicioId: c.servicioId,
          clienteNombre: cuenta.clienteNombre,
          moneda: c.moneda ?? null,
          monto: c.monto,
          fechaProgramadaISO: c.fechaProgramadaISO,
          diasAtraso,
          promedioHistoricoDias: promedio,
          umbralAplicado,
          excedenteDias: round1(diasAtraso - umbralAplicado),
        });
      }
    }
  }

  return out.sort(
    (a, b) => b.excedenteDias - a.excedenteDias || a.cobroId.localeCompare(b.cobroId),
  );
}

// ── 11. Costos recurrentes + caja neta ("la plata que sale", fase 4 — solo dirección) ──
//
// REGISTRO DE REFERENCIA ESTIMADO: burn aproximado para la caja neta. NO es
// contabilidad/planilla — cero lógica fiscal CR (tasas, cargas, aguinaldo,
// renta), cero tracking de pago (un costo no vence: sin gracia, sin vencidos,
// sin semáforo). El lado SALE comparte el esqueleto de buckets con el lado
// ENTRA (esqueletoBuckets) — misma lista de keys por construcción, que es lo
// que hace trivial y seguro el matcheo de computeCajaNeta.

export interface CostoProyeccionInput {
  costoId: string;
  nombre: string;
  categoria: "SALARIO" | "HERRAMIENTA" | "FIJO_OPERACION";
  /** ALL-IN estimado canónico, en su frecuencia (el motor jamás ve base/factor). */
  monto: number;
  moneda: "CRC" | "USD";
  frecuencia: "MENSUAL" | "ANUAL"; // ANUAL → round2(monto/12)
  activo: boolean; // false se excluye adentro (pausado)
  /**
   * Baja DEFINITIVA (opcional): fecha ISO a partir de la cual el costo deja de
   * existir. El bucket que CONTIENE la baja entra ENTERO (referencia estimada, sin
   * prorrateo diario) y los buckets posteriores lo excluyen; el burn mensual lo
   * cuenta solo mientras siga quemando hoy (baja >= todayISO). Ausente/null =
   * costo vivo indefinido (output idéntico al histórico — regresión O26).
   */
  finalizadoEl?: string | null;
}

export interface CostoBucketItem {
  costoId: string;
  nombre: string;
  categoria: CostoProyeccionInput["categoria"];
  moneda: "CRC" | "USD";
  monto: number; // lo asignado a ESTE bucket (mes completo / mitad de quincena)
}

export interface BucketCosto {
  key: string; // MISMAS keys que BucketProyeccion (esqueleto compartido)
  etiqueta: string;
  granularidad: "quincena" | "mes";
  desdeISO: string;
  hastaISO: string;
  totales: TotalesMoneda;
  costos: CostoBucketItem[];
}

export interface ProyeccionCostos {
  buckets: BucketCosto[];
  /** Burn mensual estimado de los ACTIVOS (ANUAL /12), por moneda SEPARADA. */
  totalMensual: TotalesMoneda;
}

/**
 * DECISIÓN (usuario 2026-07-11): el costo mensual cae MITAD Y MITAD en las dos
 * quincenas del mes — burn parejo (en CR los salarios suelen pagarse
 * quincenal). Q2 absorbe el centavo de residuo: Q1 + Q2 === montoMensual
 * exacto (idioma "la última cuota absorbe el residuo"). Cambiar SOLO acá si
 * algún día se decide otra regla de reparto.
 *
 * EXPORTADA desde 2026-08-16 — hoist PURO, cero cambios de comportamiento
 * (mismo precedente que `bucketAntiguedad` y `STAGE_EXIT_STEPS`). La usa el
 * libro de planilla SOLO como SUGERENCIA de UI al crear una quincena: el monto
 * de un `PagoPlanilla` es propio y congelado, nunca derivado del costo. Si en
 * vez de sugerir se derivara, subir un salario a mitad de mes reescribiría la
 * Q2 pendiente y Q1+Q2 no daría ningún salario.
 */
export function montoQuincena(montoMensual: number, q: 1 | 2): number {
  const mitadQ1 = round2(montoMensual / 2);
  return q === 1 ? mitadQ1 : round2(montoMensual - mitadQ1);
}

/**
 * Proyección de costos ("sale") sobre el MISMO esqueleto de buckets que los
 * ingresos: cada costo activo mensualizado aparece en cada mes del horizonte
 * (expansión sintética — los costos NO materializan filas por período).
 * Determinista: orden estable por nombre + id.
 */
export function proyectarCostos(
  costos: CostoProyeccionInput[],
  opts: { todayISO: string; horizonteMeses?: number; mesesEnQuincenas?: number },
): ProyeccionCostos {
  const hoyISO = toISODate(toUTCDate(opts.todayISO));
  const { base } = esqueletoBuckets(
    opts.todayISO,
    opts.horizonteMeses ?? PROYECCION_HORIZONTE_MESES,
    opts.mesesEnQuincenas ?? PROYECCION_MESES_EN_QUINCENAS,
  );

  const activos = costos
    .filter((c) => c.activo)
    .sort((a, b) => a.nombre.localeCompare(b.nombre) || a.costoId.localeCompare(b.costoId));
  // Mensualizar UNA sola vez (round2 único — no re-redondear por bucket). La baja
  // `finalizadoEl` se normaliza a fecha de calendario para comparar lexicográfico.
  const mensualizados = activos.map((c) => ({
    c,
    m: c.frecuencia === "ANUAL" ? round2(c.monto / 12) : round2(c.monto),
    finalizadoEl: c.finalizadoEl ? toISODate(toUTCDate(c.finalizadoEl)) : null,
  }));

  // El burn cuenta el costo SOLO si sigue quemando hoy (sin baja, o baja >= hoy).
  const totalMensual: TotalesMoneda = { CRC: 0, USD: 0 };
  for (const { c, m, finalizadoEl } of mensualizados) {
    if (finalizadoEl !== null && finalizadoEl < hoyISO) continue;
    totalMensual[c.moneda] = round2(totalMensual[c.moneda] + m);
  }

  const buckets: BucketCosto[] = base.map((b) => ({
    ...b,
    totales: { CRC: 0, USD: 0 },
    costos: [],
  }));
  for (const b of buckets) {
    for (const { c, m, finalizadoEl } of mensualizados) {
      // El bucket que CONTIENE la baja entra ENTERO (sin prorrateo diario — referencia
      // estimada); los buckets que arrancan DESPUÉS de la baja la excluyen.
      if (finalizadoEl !== null && b.desdeISO > finalizadoEl) continue;
      const monto =
        b.granularidad === "mes" ? m : montoQuincena(m, b.key.endsWith("-Q1") ? 1 : 2);
      if (monto === 0) continue;
      b.costos.push({
        costoId: c.costoId,
        nombre: c.nombre,
        categoria: c.categoria,
        moneda: c.moneda,
        monto,
      });
      b.totales[c.moneda] = round2(b.totales[c.moneda] + monto);
    }
  }

  return { buckets, totalMensual };
}

// ── 11b. Gastos puntuales ("la plata que sale, one-off") ─────────────────────────
//
// Espejo chico de proyectarIngresos: un gasto NO recurre — cae el día que cae, sin
// mensualizar ni partir en quincenas. Comparte el MISMO esqueleto de buckets que
// ingresos y costos → keys idénticas por construcción (matcheo trivial en la caja
// neta). Sin gracia, sin vencidos, sin semáforo: un gasto no vence.

export interface GastoProyeccionInput {
  gastoId: string;
  nombre: string;
  monto: number; // en la moneda dada, YA en number (Decimal murió en queries)
  moneda: "CRC" | "USD";
  fechaISO: string; // "2026-08-15"
}

export interface GastoBucketItem {
  gastoId: string;
  nombre: string;
  moneda: "CRC" | "USD";
  monto: number;
}

export interface BucketGasto {
  key: string; // MISMAS keys que BucketProyeccion / BucketCosto (esqueleto compartido)
  etiqueta: string;
  granularidad: "quincena" | "mes";
  desdeISO: string;
  hastaISO: string;
  totales: TotalesMoneda;
  gastos: GastoBucketItem[];
}

export interface ProyeccionGastos {
  buckets: BucketGasto[];
  pasados: number; // count de gastos con fecha < hoy (NUNCA bucketizados)
  fueraDeHorizonte: number; // count de gastos con fecha > finHorizonteISO (o sin bucket)
  totalFuturo: TotalesMoneda; // Σ round2 de lo bucketizado, por moneda SEPARADA
}

/**
 * Proyección de gastos puntuales sobre el esqueleto compartido. Un gasto cae ENTERO
 * el día de su fecha (sin mensualizar ni split de quincena):
 *  - fecha < hoy → `pasados` (nunca a un bucket — la historia no se proyecta).
 *  - fecha > finHorizonteISO (o ningún bucket lo contiene) → `fueraDeHorizonte`.
 *  - hoy y futuro dentro del horizonte → al bucket que lo contiene, en su moneda.
 * Determinista: orden estable por fecha + id. CRC y USD JAMÁS se suman.
 */
export function proyectarGastos(
  gastos: GastoProyeccionInput[],
  opts: { todayISO: string; horizonteMeses?: number; mesesEnQuincenas?: number },
): ProyeccionGastos {
  const hoyISO = toISODate(toUTCDate(opts.todayISO));
  const { base, finHorizonteISO } = esqueletoBuckets(
    opts.todayISO,
    opts.horizonteMeses ?? PROYECCION_HORIZONTE_MESES,
    opts.mesesEnQuincenas ?? PROYECCION_MESES_EN_QUINCENAS,
  );
  const buckets: BucketGasto[] = base.map((b) => ({
    ...b,
    totales: { CRC: 0, USD: 0 },
    gastos: [],
  }));

  const totalFuturo: TotalesMoneda = { CRC: 0, USD: 0 };
  let pasados = 0;
  let fueraDeHorizonte = 0;

  const ordenados = [...gastos].sort(
    (a, b) => a.fechaISO.localeCompare(b.fechaISO) || a.gastoId.localeCompare(b.gastoId),
  );
  for (const g of ordenados) {
    const fechaISO = toISODate(toUTCDate(g.fechaISO));
    if (fechaISO < hoyISO) {
      pasados++; // estricto: el gasto de HOY no es pasado (el primer bucket lo contiene)
      continue;
    }
    if (fechaISO > finHorizonteISO) {
      fueraDeHorizonte++;
      continue;
    }
    const bucket = buckets.find((b) => fechaISO >= b.desdeISO && fechaISO <= b.hastaISO);
    if (!bucket) {
      fueraDeHorizonte++; // borde raro (esqueleto continuo): no se pierde en silencio
      continue;
    }
    bucket.gastos.push({ gastoId: g.gastoId, nombre: g.nombre, moneda: g.moneda, monto: g.monto });
    bucket.totales[g.moneda] = round2(bucket.totales[g.moneda] + g.monto);
    totalFuturo[g.moneda] = round2(totalFuturo[g.moneda] + g.monto);
  }

  return { buckets, pasados, fueraDeHorizonte, totalFuturo };
}

export interface BucketCajaNeta {
  key: string;
  etiqueta: string;
  granularidad: "quincena" | "mes";
  desdeISO: string;
  hastaISO: string;
  entra: TotalesMoneda;
  sale: TotalesMoneda;
  neto: TotalesMoneda; // entra − sale por moneda, round2 — puede ser NEGATIVO (sin clamp)
}

export interface CajaNeta {
  buckets: BucketCajaNeta[];
  /** Vencidos "en riesgo" del lado entra — APARTE, jamás dentro del neto. */
  vencidosAparte: { totales: TotalesMoneda; count: number };
  /** Atrasado y sin factura emitida — TAMBIÉN aparte: no es vencido, pero sin
   *  factura no hay fecha creíble de ingreso. Nunca dentro del neto. */
  porFacturarAparte: { totales: TotalesMoneda; count: number };
  totalesHorizonte: { entra: TotalesMoneda; sale: TotalesMoneda; neto: TotalesMoneda };
}

/**
 * Caja neta = entra − sale por bucket y por moneda (CRC y USD JAMÁS se suman
 * ni convierten — sin FX). Matchea por key: como todos los lados salen del mismo
 * esqueleto con los mismos opts, la lista es idéntica; un key ausente de un lado
 * cuenta 0 (red de seguridad, no camino esperado). El `sale` de cada bucket suma
 * los costos recurrentes + los gastos puntuales (`gastos`, opcional) de esa key;
 * el desglose costos-vs-gastos NO vive acá (viaja en el DTO de queries.ts). Omitir
 * `gastos` da output profundamente idéntico a pasar `proyectarGastos([])` (O21).
 * Los vencidos y lo pendiente de facturar viajan APARTE — el neto no los incluye.
 */
export function computeCajaNeta(
  entra: ProyeccionIngresos,
  sale: ProyeccionCostos,
  gastos?: ProyeccionGastos,
): CajaNeta {
  const salePorKey = new Map(sale.buckets.map((b) => [b.key, b]));
  const gastosPorKey = new Map((gastos?.buckets ?? []).map((b) => [b.key, b]));
  const cero = (): TotalesMoneda => ({ CRC: 0, USD: 0 });

  const totalesHorizonte = { entra: cero(), sale: cero(), neto: cero() };
  const buckets: BucketCajaNeta[] = entra.buckets.map((be) => {
    const bs = salePorKey.get(be.key);
    const bg = gastosPorKey.get(be.key);
    const costoTotales: TotalesMoneda = bs ? bs.totales : cero();
    const gastoTotales: TotalesMoneda = bg ? bg.totales : cero();
    const saleTotales: TotalesMoneda = {
      CRC: round2(costoTotales.CRC + gastoTotales.CRC),
      USD: round2(costoTotales.USD + gastoTotales.USD),
    };
    const neto: TotalesMoneda = {
      CRC: round2(be.totales.CRC - saleTotales.CRC),
      USD: round2(be.totales.USD - saleTotales.USD),
    };
    for (const mon of ["CRC", "USD"] as const) {
      totalesHorizonte.entra[mon] = round2(totalesHorizonte.entra[mon] + be.totales[mon]);
      totalesHorizonte.sale[mon] = round2(totalesHorizonte.sale[mon] + saleTotales[mon]);
      totalesHorizonte.neto[mon] = round2(totalesHorizonte.neto[mon] + neto[mon]);
    }
    return {
      key: be.key,
      etiqueta: be.etiqueta,
      granularidad: be.granularidad,
      desdeISO: be.desdeISO,
      hastaISO: be.hastaISO,
      entra: be.totales,
      sale: saleTotales,
      neto,
    };
  });

  return {
    buckets,
    vencidosAparte: { totales: entra.vencidos.totales, count: entra.vencidos.cobros.length },
    porFacturarAparte: {
      totales: entra.porFacturar.totales,
      count: entra.porFacturar.cobros.length,
    },
    totalesHorizonte,
  };
}
