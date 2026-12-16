/**
 * lib/finanzas/equilibrio.ts
 *
 * El reporte anual de equilibrio, PURO: cero Prisma, cero red, cero `new Date()`.
 * Entra data del año (egresos mes a mes, ingresos mes a mes, tipos de cambio) y sale
 * el reporte entero. Vive acá y no en `lib/cobranza/engine.ts` por la misma razón que
 * `aguinaldo.ts`: el motor está congelado por fixtures golden y esto es otra pregunta.
 *
 * ── LA PREGUNTA QUE CONTESTA ─────────────────────────────────────────────────
 * "¿Cuánto hay que facturar cada mes para que la operación no pierda plata?" El método
 * lo eligió Elías y NO es la fórmula de contabilidad (costos fijos ÷ margen de
 * contribución), porque esa pide un costo variable por unidad que un negocio de
 * servicios no tiene: se promedian los GASTOS MENSUALES TOTALES de los meses
 * confiables. Es más tosco y es honesto sobre lo que mide.
 *
 * ── LAS CUATRO REGLAS QUE ESTE ARCHIVO SOSTIENE ──────────────────────────────
 *
 *  1. **Acá y en ningún otro lado se convierte moneda.** `convertir()` es la ÚNICA
 *     función del sistema autorizada a mezclar CRC y USD, y solo porque este reporte
 *     es una capa de PRESENTACIÓN. La base guarda en moneda nativa y los motores
 *     (engine, tarjetas, comisiones, partners, planilla, aguinaldo) siguen sin
 *     convertir jamás — hay un test estructural que lo verifica. Ver DECISIONS §El
 *     reporte anual de equilibrio.
 *  2. **Sin tasa NO se aproxima.** Un monto que no se pudo convertir no entra al total
 *     y sale listado en `fx.montosNoConvertidos`. Descartarlo en silencio bajaría el
 *     egreso del mes y haría ver rentable un mes que no lo es.
 *  3. **Un mes sin dato no es un mes barato.** Los 12 meses SIEMPRE están en la salida;
 *     los que no tienen todo lo que el año tuvo salen rotulados PARCIAL, con la lista
 *     de qué falta. Y el promedio del equilibrio los excluye diciendo por qué.
 *  4. **La brecha se mide contra los EGRESOS DEL MES, no contra el piso.** Es lo que
 *     hace el reporte que se está replicando (verificado contra sus propios números:
 *     enero 55.096 − 24.409,63 = 30.686,37) y es lo correcto: el piso es un promedio
 *     del año y la brecha es la pregunta de ese mes. El piso viaja aparte, como línea
 *     de referencia.
 */
import { periodoDe } from "@/lib/cobranza/planilla";
import {
  claseDeCobranza,
  cobranzaPorMoneda,
  lecturaDeCobranza,
  type ClaseDeCobranza,
  type CobranzaDeMoneda,
  type LecturaDeCobranza,
} from "@/lib/cobranza/antiguedad";
import { DEFAULT_CREDITO_DIAS } from "@/lib/cobranza/engine";
import { mensualizado } from "@/lib/cobranza/tarjetas";
import { LICENCIAS_CON_FACTURAS, SERVICIO_CON_FACTURAS } from "./claves-con-facturas";
import { tasaDelDia } from "./tipo-cambio";

// ── La pregunta abierta de Dirección ────────────────────────────────────────────

/**
 * ¿El punto de equilibrio se cubre también con lo que pagan los aliados, o solo con venta a
 * clientes? NO: lo decidieron Marco y Alex, y Alex lo firmó en la página el 2026-10-16
 * (`DecisionFinanzas` «aliados-cubren-piso» = NO). Hasta el 2026-12-13 este valor por defecto
 * seguía en `true` (lo que el reporte hizo siempre, hallazgo H12): en producción mandaba la
 * decisión firmada, pero una base sin ella (la local, la de pruebas) mostraba otro número
 * (plan «Finanzas sin diferencias», regla 1).
 *
 * Con `true` la comisión CONFIRMADA suma a los ingresos, a la brecha y a «Igualar al equilibrio».
 * Con `false` se sigue mostrando, pero el piso se mide solo contra lo facturado. La caja no cambia
 * con la bandera: una comisión cobrada entró al banco igual.
 *
 * ⚠ Que una comisión ESTIMADA no cuente NO depende de esta bandera: eso era un error y se
 * corrigió. Moverla exige actualizar la línea de DECISIONS §El reporte anual de equilibrio; un
 * test compara las dos y se pone rojo si no coinciden.
 */
export const PARTNERSHIP_CUBRE_EL_PISO = false;

// ── Tipos de entrada ────────────────────────────────────────────────────────────

export type MonedaEq = "CRC" | "USD";

/**
 * Los rubros que componen el costo mensual. Desde el 2026-10-17 (plan «Un solo libro financiero») hay dos más, que no
 * aparecen todos los meses: LICENCIA (lo que se le paga al proveedor de una licencia revendida, solo si dirección eligió
 * contar el ingreso completo, lib/finanzas/licencias.ts) y FINANCIERO (las comisiones de Stripe, de las transferencias
 * internacionales y del banco, revisadas movimiento por movimiento, lib/finanzas/gastos-financieros.ts).
 */
export type RubroEgreso =
  | "PLANILLA"
  | "HERRAMIENTA"
  | "FIJO_OPERACION"
  | "TARJETA"
  | "RESERVA_AGUINALDO"
  | "LICENCIA"
  | "FINANCIERO";

/**
 * Los rubros que NO se esperan todos los meses: un mes sin gastos financieros no está incompleto, y un mes sin costo de
 * licencias tampoco. No entran a la calidad del mes (`calidadDelMes`).
 */
export const RUBROS_OCASIONALES: ReadonlySet<RubroEgreso> = new Set<RubroEgreso>(["LICENCIA", "FINANCIERO"]);

/**
 * Los rubros que son plata de personas (2026-11-13). Lo que nombran —un concepto del Excel como «Salario Marco Pérez»—
 * no viaja a quien no ve salarios (lib/finanzas/equilibrio-sin-salarios.ts).
 */
export const RUBROS_DE_SALARIO: ReadonlySet<RubroEgreso> = new Set<RubroEgreso>(["PLANILLA", "RESERVA_AGUINALDO"]);

/**
 * Qué tan firme es un número.
 *  - MEDIDO      alguien lo pagó y quedó registrado
 *  - PLANIFICADO el Excel lo trae para un mes que todavía no ocurrió
 *  - ESTIMADO    derivado, no plata que se movió (la reserva de aguinaldo)
 */
export type CalidadDato = "MEDIDO" | "PLANIFICADO" | "ESTIMADO";

/** Una línea de egreso de un mes, en su moneda nativa. */
export interface EgresoDeMes {
  periodo: string; // "YYYY-MM"
  rubro: RubroEgreso;
  concepto: string;
  conceptoClave: string;
  monto: number;
  moneda: MonedaEq;
  calidad: CalidadDato;
  /** La hoja no declaró la moneda y se dedujo del formato. Alimenta un aviso. */
  monedaInferida?: boolean;
  /**
   * El día en que se pagó, si es un pago con fecha (una quincena de planilla). Con `tasasDiarias`, se convierte con la
   * tasa de ese día; sin fecha (una fila del Excel, un recurrente), con la del mes.
   */
  fechaISO?: string;
  /**
   * Colones por dólar con que se convierte ESTE egreso, por encima de la tasa del día y la del mes. Hoy nadie la usa: el
   * ₡450 fijo del aguinaldo (14-oct) se dejó el 16-oct por la tasa del BCCR para todo.
   */
  tasaFija?: number;
}

/**
 * De qué naturaleza es una plata que entra.
 *  - COBRADO               entró (suma al facturado del mes en que entró)
 *  - POR_COBRAR            TIENE FACTURA y no entró (suma al facturado del mes de emisión)
 *  - PROGRAMADO            no tiene factura — NO es ingreso, es backlog
 *  - COMISION_PARTNER      lo que deja un aliado, cobrado o no
 *  - NO_VENTA              plata que entró y NO es venta (Ingresos variables: el fondo de marketing
 *                          de un aliado, un reembolso). Suma a la caja y a nada más: ni a lo
 *                          facturado, ni a los ingresos, ni a la brecha, ni al % de cobranza
 *
 * ⚠ POR_COBRAR acá NO es el estado del cobro: es «facturado y sin cobrar», y lo decide
 * `tipoIngresoDeCobro` mirando la fecha de emisión. El estado de la base mezcla las dos cosas —un
 * cobro en POR_COBRAR sin factura y uno en PROGRAMADO con factura existen los dos— y leerlo
 * directo inflaba lo facturado con lo que nunca se facturó (decisión de Alex, 2026-09-12: el % de
 * cobranza cuenta solo lo facturado).
 */
export type TipoIngreso = "COBRADO" | "POR_COBRAR" | "PROGRAMADO" | "COMISION_PARTNER" | "NO_VENTA" | "INCOBRABLE" | TipoIngresoDeFacturas;

/**
 * Los tres de las facturas (plan «Finanzas sin diferencias», paso 8, 2026-12-13): con la fuente en FACTURAS, lo facturado
 * va en el mes de la factura y lo cobrado en el día de cada pago, y ya no son la misma fila. FACTURADO suma solo a lo
 * facturado (y a su desglose), PAGO solo a lo cobrado y SALDO solo a lo por cobrar. Con las cuotas no aparecen, y lo
 * facturado sigue siendo lo cobrado más lo por cobrar, al centavo.
 */
export type TipoIngresoDeFacturas = "FACTURADO" | "PAGO" | "SALDO";

export interface IngresoDeMes {
  periodo: string;
  tipo: TipoIngreso;
  monto: number;
  moneda: MonedaEq;
  /** Para el desglose. null en las comisiones de partner y en lo que no es venta: no salen de un servicio. */
  tipoServicio: string | null;
  /** Solo para COMISION_PARTNER y NO_VENTA: si ya entró la plata. */
  cobrada?: boolean;
  /**
   * Solo para COMISION_PARTNER: nadie confirmó el monto (`ComisionPartner.montoEsProyeccion`).
   * Una estimación no suma a ingresos, margen ni cobertura: va aparte, a `partnershipProyectado`.
   */
  esProyeccion?: boolean;
  /**
   * Solo para POR_COBRAR: la factura todavía está dentro del crédito. Sin la marca se cuenta como
   * VENCIDA: no se puede afirmar que algo está en plazo sin haber mirado su reloj.
   */
  enPlazo?: boolean;
  /** El día del movimiento (cobrado: el de entrada; facturado: el de emisión). Ver `EgresoDeMes.fechaISO`. */
  fechaISO?: string;
  /**
   * Solo para INCOBRABLE (2026-12-15, la cuenta marcada incobrable en Cobranza): ya se facturó. Con las cuotas, lo
   * facturado lo sigue contando (se facturó: el mes no cambia) pero no suma a lo por cobrar; sin facturar, no suma a lo
   * por facturar. Con las facturas, lo facturado sale de FACTURADO y esta fila va sin la marca.
   */
  facturada?: boolean;
}

/** Lo que hace falta de un cobro para saber en qué mes y como qué entra al reporte. */
export interface CobroParaImputar {
  estado: string;
  periodo: string;
  fechaProgramadaISO: string;
  fechaEmisionISO: string | null;
  fechaCobroISO: string | null;
  /** El de la cuenta. null o ausente = el crédito estándar. */
  creditoDias?: number | null;
  /** Contra entrega (lib/cobranza/entrega.ts): mientras espera la entrega, no está vencido. Ausente = no. */
  contraEntrega?: boolean;
  entregadoEnISO?: string | null;
}

export interface ImputacionDeCobro {
  tipo: Exclude<TipoIngreso, "COMISION_PARTNER" | "NO_VENTA" | "INCOBRABLE">;
  periodo: string;
  /** Solo POR_COBRAR: facturado y dentro del crédito. */
  enPlazo: boolean;
  /** Solo COBRADO: no dice cuándo entró la plata y se imputó por su período. */
  sinFechaDeCobro: boolean;
  /**
   * Solo COBRADO con `anioDeLaFactura`: la factura se emitió en un año anterior al del pago, y por eso queda en el mes de
   * EMISIÓN (su año). En el año del pago no es facturado: el reporte lo declara aparte (`cobradoDeAniosAnteriores`).
   */
  deFacturaDeOtroAnio?: boolean;
}

/** Cómo imputa `tipoIngresoDeCobro`. */
export interface OpcionesDeImputacion {
  /**
   * Lo facturado del año son las facturas EMITIDAS en el año (2026-10-18, pedido de Elías del 16-oct: «que Nexus lea
   * solo las ventas de este año y los facturados de este año»). Sin esto, una factura de diciembre que se cobra en
   * enero pasa de «por cobrar de años anteriores» a facturado del año nuevo, y el año cerrado cambia después de
   * cerrarlo. Con esto, lo cobrado de una factura de otro año se queda en el mes de emisión. Lo pide el reporte de
   * equilibrio y su auditor; Rentabilidad no (mide lo que entró, mes a mes, por la caja).
   */
  anioDeLaFactura?: boolean;
}

/**
 * Como qué y en qué mes entra un cobro al reporte. UNA regla para el reporte y para el auditor de
 * ventas descubiertas: si cada uno imputara por su lado, la venta «respaldada» de un cliente y lo
 * facturado del año contarían cobros distintos.
 *
 *  1. Cobrado → COBRADO, en el mes en que entró la plata (sin fecha de cobro, en su período).
 *  2. Con factura y sin cobrar → POR_COBRAR, en el mes de EMISIÓN. Da igual si su estado es
 *     POR_COBRAR o PROGRAMADO: ALMOTEC tiene tres cuotas en PROGRAMADO emitidas el 19-ago, y hasta
 *     acá sus US$6.900 figuraban como «pendiente de facturar» en jun, jul y ago mientras Cobranza
 *     las mostraba vencidas.
 *  3. Sin factura → PROGRAMADO, en su período: backlog, no ingreso.
 *
 * `enPlazo` sale de `claseDeCobranza`, o sea de `semaforoCobro`: una promesa de pago no saca una
 * factura del vencido.
 */
export function tipoIngresoDeCobro(c: CobroParaImputar, hoyISO: string, opciones: OpcionesDeImputacion = {}): ImputacionDeCobro {
  const clase = claseDeCobranza(c, hoyISO, c.creditoDias ?? DEFAULT_CREDITO_DIAS);
  if (clase === "COBRADO") {
    const periodo = c.fechaCobroISO ? periodoDe(c.fechaCobroISO) : c.periodo;
    if (opciones.anioDeLaFactura && c.fechaEmisionISO && c.fechaEmisionISO.slice(0, 4) < periodo.slice(0, 4)) {
      return { tipo: "COBRADO", periodo: periodoDe(c.fechaEmisionISO), enPlazo: false, sinFechaDeCobro: !c.fechaCobroISO, deFacturaDeOtroAnio: true };
    }
    return {
      tipo: "COBRADO",
      periodo,
      enPlazo: false,
      sinFechaDeCobro: !c.fechaCobroISO,
    };
  }
  if (clase === "SIN_FACTURA" || !c.fechaEmisionISO) {
    return { tipo: "PROGRAMADO", periodo: c.periodo, enPlazo: false, sinFechaDeCobro: false };
  }
  return {
    tipo: "POR_COBRAR",
    periodo: periodoDe(c.fechaEmisionISO),
    enPlazo: clase === "EN_PLAZO",
    sinFechaDeCobro: false,
  };
}

export interface TasaDeMes {
  periodo: string;
  crcPorUsd: number;
  fuente: string;
}

/**
 * Qué meses entran al promedio del equilibrio.
 *  - SOLO_MEDIDOS          únicamente los meses COMPLETOS que ya ocurrieron
 *  - INCLUIR_PLANIFICADOS  también los meses de plan (es lo que hizo el reporte
 *                          original al promediar abr–dic con dic sin ocurrir)
 */
export type VentanaEquilibrio = "SOLO_MEDIDOS" | "INCLUIR_PLANIFICADOS";

export interface OpcionesEquilibrio {
  anio: number;
  hoyISO: string; // "YYYY-MM-DD" — la fecha ENTRA, nunca se lee el reloj acá
  monedaPresentacion?: MonedaEq; // default USD
  tasas?: TasaDeMes[];
  /**
   * La venta del BCCR de cada día (fecha → colones por dólar), 2026-10-05. Lo que trae `fechaISO` se convierte con la
   * tasa de su día (o la del día anterior más cercano, hasta una semana: lib/finanzas/tipo-cambio.ts); lo demás, y lo que
   * no encuentra tasa cerca, con la del mes.
   */
  tasasDiarias?: ReadonlyMap<string, number>;
  ventana?: VentanaEquilibrio; // default SOLO_MEDIDOS
  colchones?: number[]; // default [10, 15]
  /** Divisor de la reserva de aguinaldo. 12 = la regla de Nexus; el Excel usa 10. */
  divisorAguinaldo?: number;
  /**
   * Los costos que están vigentes HOY, ya mensualizados. Con esto se calcula el piso
   * vigente, que es el titular del reporte. Sin esto, solo queda el promedio histórico.
   */
  costosVigentes?: CostoVigente[];
  /**
   * Lo VENDIDO, por mes de cierre del trato. Es un eje distinto de los otros: no es plata
   * que se movió, es el compromiso que después se factura y más tarde se cobra. Va a dar
   * una serie con picos —un trato grande cierra en un mes y se factura en doce—, y eso es
   * exactamente lo que se quiere ver: el desfase entre vender, facturar y cobrar.
   *
   * Sin esto, la serie sale en cero y el gráfico simplemente no la dibuja.
   */
  ventas?: readonly VentaDeMes[];
  /** Default `PARTNERSHIP_CUBRE_EL_PISO`. Entra por acá para poder probar los dos valores. */
  partnershipCubreElPiso?: boolean;
  /**
   * Los meses cuya calidad (COMPLETO o PARCIAL, y qué falta) se decide afuera, con otra regla. Son los meses en que el
   * gasto sale de Nexus y no del Excel de egresos (desde octubre de 2026, lib/finanzas/egresos-nexus.ts): ahí el gasto
   * está completo cuando quien registra avisa que anotó todo, no cuando aparecen los conceptos de siempre. Esos meses
   * tampoco cuentan para decidir qué conceptos son recurrentes: sus conceptos son otros y ensuciarían a los del Excel.
   */
  calidadDada?: ReadonlyMap<string, { estado: EstadoMes; faltantes: string[] }>;
  /**
   * Cuántas ventas ganadas quedaron fuera de `ventas` por no traer monto en HubSpot.
   * Entra por separado porque el motor no las puede contar: nunca las recibe. Sin esto,
   * el vendido del año se leería como un total y es un piso.
   */
  ventasSinMonto?: number;
}

/** Una venta ganada, ubicada en el mes en que se cerró. */
export interface VentaDeMes {
  periodo: string;
  monto: number;
  moneda: MonedaEq;
  /**
   * Quién la vendió, por área («Ventas», «Customer Success», «Dirección», «Sin dueño en Nexus»). Solo para el desglose
   * del vendido (`indicadores.vendidoPorOrigen`): no cambia ningún total. Ausente = «Sin dueño en Nexus».
   */
  origen?: string;
}

// ── Tipos de salida ─────────────────────────────────────────────────────────────

export type EstadoMes = "COMPLETO" | "PARCIAL";

export interface FilaMes {
  periodo: string;
  mes: number; // 1-12
  egresos: number;
  egresosPorRubro: Record<RubroEgreso, number>;
  facturado: number;
  cobrado: number;
  porCobrar: number;
  /** La parte de `porCobrar` con el crédito ya consumido (`semaforoCobro` en rojo). */
  porCobrarVencido: number;
  /** Entregado o programado y todavía sin facturar. NO suma a los ingresos. */
  pendienteFacturar: number;
  /**
   * La parte de `pendienteFacturar` que es recurrencia del contrato todavía sin cargar como cuota (2026-12-11). La pone
   * solo `conRecurrenciaProyectada` (lib/finanzas/recurrencia-proyectada.ts); el reporte del servidor no la trae.
   */
  recurrenciaProyectada?: number;
  /** Comisión de aliado con monto CONFIRMADO, cobrada o no. */
  partnership: number;
  partnershipCobrado: number;
  /** Comisión de aliado que es estimación. NO suma a ingresos, brecha ni margen: se declara. */
  partnershipProyectado: number;
  /**
   * Lo que el partnership aporta a los ingresos: `partnership` si PARTNERSHIP_CUBRE_EL_PISO, cero
   * si no. Viaja en la fila para que el escenario del navegador sume lo mismo que el servidor sin
   * tener que conocer la bandera.
   */
  partnershipEnIngresos: number;
  /**
   * Plata que entró y NO es venta (Ingresos variables: el fondo de marketing de un aliado, un
   * reembolso). NO suma a lo facturado, a los ingresos, a la brecha ni al % de cobranza: sumarla
   * haría cubrir el piso con plata que no se vendió. Lo que ya entró suma a la caja.
   */
  noVenta: number;
  /** La parte de `noVenta` cuya fecha ya llegó. Es la única que suma a la caja. */
  noVentaCobrado: number;
  /**
   * Lo de las cuentas marcadas INCOBRABLES en Cobranza (2026-12-15): lo facturado sin cobrar y lo programado sin
   * facturar de esas cuentas. NO suma a lo por cobrar, a lo por facturar ni a la caja; lo ya facturado sigue en
   * `facturado` (se facturó). Su línea aparte del punto de equilibrio. Opcional: las filas armadas a mano no lo traen.
   */
  incobrable?: number;
  /** De `incobrable`, lo ya facturado: entra en los divisores de la cobranza (`lecturaDeCobranza`). Opcional, como arriba. */
  incobrableEnLaCobranza?: number;
  ingresosTotales: number; // facturado + partnershipEnIngresos
  /**
   * Lo vendido en el mes en que cerró el trato. NO suma a los ingresos ni entra en la
   * brecha: es el origen de la plata, no la plata. Mezclarlo con lo facturado contaría
   * dos veces el mismo negocio.
   */
  vendido: number;
  /** ingresosTotales − egresos del mes. Negativa se muestra tal cual. */
  brecha: number;
  /** null cuando el mes es PARCIAL: no se puede afirmar que cubre habiendo contado de menos. */
  cubreEgresos: boolean | null;
  facturadoPorServicio: Record<string, number>;
  estado: EstadoMes;
  /** El mes todavía no ocurrió (según hoyISO). */
  futuro: boolean;
  /** Qué le falta a un mes PARCIAL, por nombre. Vacío si está completo. */
  faltantes: string[];
}

export type CodigoAviso =
  | "SIN_TIPO_DE_CAMBIO"
  | "MONEDA_INFERIDA"
  | "TARJETA_SOLAPA_HERRAMIENTAS"
  | "AGUINALDO_DIVISOR"
  | "MESES_PARCIALES"
  | "SIN_MESES_ELEGIBLES"
  | "COMISIONES_ESTIMADAS"
  | "PARTNERSHIP_NO_CUBRE_EL_PISO"
  | "INGRESOS_NO_VENTA"
  | "COBRADO_DE_FACTURAS_ANTERIORES"
  | "AGUINALDO_PAGADO_FUERA";

export interface AvisoCalidad {
  codigo: CodigoAviso;
  severidad: "ALTA" | "MEDIA" | "BAJA";
  mensaje: string;
  periodos: string[];
  conceptos: string[];
}

export interface ReporteEquilibrio {
  anio: number;
  hoyISO: string;
  monedaPresentacion: MonedaEq;
  meses: FilaMes[]; // SIEMPRE 12
  indicadores: {
    egresosTotales: number;
    facturadoTotal: number;
    cobradoTotal: number;
    porCobrarTotal: number;
    porCobrarVencidoTotal: number;
    pendienteFacturarTotal: number;
    partnershipTotal: number;
    partnershipCobradoTotal: number;
    partnershipProyectadoTotal: number;
    /** Lo que entró sin ser venta. Se muestra; no suma a ingresos, margen, brecha ni cobranza. */
    noVentaTotal: number;
    /** La parte que ya entró: suma a la caja, igual que una comisión cobrada. */
    noVentaCobradoTotal: number;
    ingresosTotales: number;
    /** Los doce meses. Es una PROYECCIÓN, no el titular: mezcla lo ocurrido con lo que viene. */
    margenAnual: number;
    /**
     * Solo los meses que ya ocurrieron Y tienen el gasto completo (`margenDeMesesCompletos`). Este sí
     * compara peras con peras.
     */
    margenAlDia: number;
    /** Los meses que entran a `margenAlDia`. */
    mesesDelMargen: string[];
    /** Los meses que ya ocurrieron y quedan fuera del margen porque les falta gasto. */
    mesesFueraDelMargen: string[];
    /** Ingreso ya fechado en meses que todavía no llegaron. Se declara, no se suma al margen. */
    comprometidoPorVenir: number;
    /** Egreso que de verdad salió del banco en los meses del margen, sin la reserva de aguinaldo. */
    egresosDeCajaTotal: number;
    /** Lo que entró al banco en los meses del margen: cobrado, comisión cobrada y lo que no es venta. */
    cajaAlDia: number;
    /** La parte de `cajaAlDia` que no es venta (Ingresos variables). */
    noVentaEnCajaAlDia: number;
    /**
     * Lo vendido en el año: los tratos ganados, por su mes de cierre.
     *
     * ⚠ NO es plata que entró ni que se facturó — es el compromiso que después se
     * factura y más tarde se cobra. Vive al lado de los otros totales pero no suma a
     * ninguno: mezclarlo con lo facturado contaría dos veces el mismo negocio.
     */
    vendidoTotal: number;
    /** Cuántos tratos ganados lo componen. */
    ventasConMonto: number;
    /**
     * Lo vendido del año por área de quien lo vendió (2026-11-13: «también lo que vende Customer Success»), de mayor a
     * menor. Suma lo mismo que `vendidoTotal`: es su desglose, no otro número.
     */
    vendidoPorOrigen: Array<{ origen: string; monto: number; ventas: number }>;
    /**
     * Cuántos tratos ganados NO traen monto en HubSpot y por lo tanto cuentan como cero.
     * Sin este número, `vendidoTotal` se lee como un total cuando en realidad es un PISO.
     */
    ventasSinMonto: number;
    /**
     * El % de cobranza, SIEMPRE en par: sobre lo facturado y sobre lo exigible. Reemplaza a una
     * `tasaCobro` suelta que dividía por todo lo facturado del año y castigaba a la empresa por
     * haber facturado ayer. La apertura por moneda nativa viaja en `cobranzaPorMoneda`.
     */
    cobranza: LecturaDeCobranza;
    mesesQueCubren: number;
    mesesConDato: number;
    mesesEgresoCompleto: number;
  };
  /**
   * El piso de HOY, calculado sobre los costos vigentes. Es el titular del reporte.
   * null = no se le pasaron costos vigentes y solo hay lectura histórica.
   */
  pisoVigente: PisoVigente | null;
  equilibrio: {
    base: number;
    metodo: "PROMEDIO_MENSUAL_TOTAL";
    ventana: VentanaEquilibrio;
    mesesUsados: string[];
    mesesExcluidos: Array<{ periodo: string; motivo: string }>;
    /** La cifra de la otra ventana, para que las dos se puedan comparar. */
    baseOtraVentana: number;
    metas: Array<{ colchonPct: number; monto: number; etiqueta: string }>;
    reservaAguinaldoMensual: number;
  };
  estructura: Array<{
    rubro: RubroEgreso;
    montoMensualPromedio: number;
    montoAnual: number;
    pctDelTotal: number;
    calidad: CalidadDato | "MIXTO";
  }>;
  ingresosPorServicio: Array<{
    tipoServicio: string;
    facturado: number;
    cobrado: number;
    porCobrar: number;
    pctDelFacturado: number;
  }>;
  calidad: {
    mesesCompletos: number;
    mesesParciales: number;
    avisos: AvisoCalidad[];
  };
  fx: {
    tasas: TasaDeMes[];
    periodosSinTasa: string[];
    /** Lo que no se pudo convertir. `rubro` = de qué rubro de egreso es (ausente en un ingreso). */
    montosNoConvertidos: Array<{ periodo: string; moneda: MonedaEq; monto: number; concepto: string; rubro?: RubroEgreso }>;
    convertidos: number;
    /** De `convertidos`, cuántos con la tasa de su día (el resto, con la del mes). */
    convertidosConTasaDelDia: number;
  };
  /**
   * La cobranza del año por moneda NATIVA, sin convertir: lo que un % en dólares no deja ver.
   * Incluye lo que no se pudo convertir por falta de tasa, porque esa plata existe igual.
   */
  cobranzaPorMoneda: Record<string, CobranzaDeMoneda>;
  /**
   * Lo facturado en años ANTERIORES que sigue sin cobrar, por moneda nativa y sin convertir.
   *
   * ⚠ Existe porque lo por cobrar se ubica en el mes de emisión y el año solo tiene sus doce meses:
   * sin esto, una factura de diciembre sin pagar desaparecía de «Cuentas por cobrar» el 1 de enero,
   * sin que nadie la cobrara. No suma a lo facturado ni al % del año: es plata de otro año que
   * todavía está en la calle. Sin convertir porque la tasa de ese mes no es del año del reporte.
   */
  porCobrarDeAniosAnteriores: Record<string, { porCobrar: number; vencido: number; facturas: number }>;
  /**
   * Lo que entró en el año por facturas emitidas en años ANTERIORES, por moneda nativa y sin convertir (2026-10-18). Es
   * la otra mitad de `porCobrarDeAniosAnteriores`: esa factura ya contó como facturada en su año, así que acá no suma a
   * lo facturado, a los ingresos, a la brecha ni al % de cobranza. Es caja de este año por una venta de otro.
   */
  cobradoDeAniosAnteriores: Record<string, { cobrado: number; facturas: number }>;
  /**
   * Lo incobrable de facturas de años ANTERIORES, por moneda nativa y sin convertir (2026-12-15). Es la parte de
   * `porCobrarDeAniosAnteriores` de las cuentas marcadas: no está en la calle, pero tampoco puede desaparecer.
   * Opcional: los reportes armados a mano no lo traen.
   */
  incobrableDeAniosAnteriores?: Record<string, { monto: number; facturas: number }>;
  /** Con qué criterios se armó. Viaja para que la pantalla lo diga en vez de suponerlo. */
  criterios: { partnershipCubreElPiso: boolean };
  /**
   * De los `faltantes` de cada mes, los que salen de un rubro de salario (planilla o reserva de aguinaldo), tal cual se
   * escribieron en `faltantes`. Existe para poder taparlos a quien no ve salarios: un concepto del Excel que falta un
   * mes puede ser el nombre de una persona (alguien que entró o salió a mitad de año). Opcional: un reporte armado a mano
   * en una prueba no lo trae.
   */
  faltantesDeSalario?: Record<string, string[]>;
}

// ── Constantes ──────────────────────────────────────────────────────────────────

/** Los rubros, en el orden en que se leen en el reporte. */
export const RUBROS: readonly RubroEgreso[] = [
  "PLANILLA",
  "FIJO_OPERACION",
  "HERRAMIENTA",
  "RESERVA_AGUINALDO",
  "TARJETA",
  "LICENCIA",
  "FINANCIERO",
] as const;

export const COLCHONES_DEFECTO: readonly number[] = [10, 15] as const;

/** La regla de Nexus, igual que en aguinaldo.ts. El Excel divide entre 10. */
export const DIVISOR_AGUINALDO_NEXUS = 12;

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Una comisión de aliado es una ESTIMACIÓN (no suma a ingresos, margen ni cobertura: va a `partnershipProyectado`) si
 * nadie confirmó el monto y la plata no entró: cobrada manda sobre la marca. Una sola regla, que usan el motor y el
 * ingreso de Smarteam por cliente (lib/finanzas/ingreso-de-smarteam-server.ts).
 */
export function esComisionEstimada(c: { esProyeccion?: boolean; cobrada?: boolean }): boolean {
  return !!c.esProyeccion && !c.cobrada;
}

const rubrosEnCero = (): Record<RubroEgreso, number> => ({
  PLANILLA: 0,
  HERRAMIENTA: 0,
  FIJO_OPERACION: 0,
  TARJETA: 0,
  RESERVA_AGUINALDO: 0,
  LICENCIA: 0,
  FINANCIERO: 0,
});

// ── Piezas ──────────────────────────────────────────────────────────────────────

/**
 * Los 12 períodos del año. SIEMPRE 12, aunque no haya un solo dato: una fila
 * ausente se lee en pantalla como "ese mes no gastamos nada".
 * Un año fuera de rango devuelve [] en vez de fabricar fechas.
 */
export function periodosDelAnio(anio: number): string[] {
  if (!Number.isInteger(anio) || anio < 2000 || anio > 2100) return [];
  return Array.from({ length: 12 }, (_, i) => `${anio}-${String(i + 1).padStart(2, "0")}`);
}

/**
 * Convierte a la moneda de presentación con la tasa de ESE mes.
 *
 * null = no se pudo. El llamador lo reporta; no se cae a la tasa de otro mes ni se
 * asume paridad. Una tasa ≤ 0 se rechaza: dividir por ahí produce Infinity y el total
 * del año se vuelve ilegible sin que nada avise.
 */
export function convertir(
  monto: number,
  desde: MonedaEq,
  hasta: MonedaEq,
  tasa: TasaDeMes | null,
): { monto: number; convertido: boolean } | null {
  if (desde === hasta) return { monto: round2(monto), convertido: false };
  if (!tasa || !Number.isFinite(tasa.crcPorUsd) || tasa.crcPorUsd <= 0) return null;
  const convertidoMonto = desde === "CRC" ? monto / tasa.crcPorUsd : monto * tasa.crcPorUsd;
  return { monto: round2(convertidoMonto), convertido: true };
}

/** Un cobro ya imputado (`tipoIngresoDeCobro`), con la clave de a quién se le suma. */
export interface CobroDeCliente {
  clave: string;
  tipo: TipoIngreso;
  periodo: string;
  monto: number;
  moneda: MonedaEq;
  /** Cómo se nombra en la lista de lo que no se pudo convertir. */
  concepto: string;
}

/**
 * Lo facturado y lo cobrado de cada cliente, en la moneda de presentación, para medir el hueco
 * de ventas sin respaldo por MONTO.
 *
 * ⚠ Cada cobro con la tasa de SU mes. La versión anterior vivía en el loader, usaba la primera
 * tasa del año para todos y, sin tasa, dejaba el colón crudo dentro de una suma que se imprime con
 * «$» (`conv?.monto ?? crudo`, hallazgo H26): un cliente en colones parecía cubierto ~450 veces de
 * más y el hueco encogía solo. Sin tasa no se suma: se lista, igual que en el reporte.
 *
 * Solo COBRADO y POR_COBRAR (lo facturado). Lo PROGRAMADO sin factura no respalda ninguna venta;
 * uno CON factura ya llega como POR_COBRAR.
 */
export function sumarPorClienteEnPresentacion(
  cobros: readonly CobroDeCliente[],
  opciones: { monedaPresentacion: MonedaEq; tasas: readonly TasaDeMes[] },
): {
  facturado: Map<string, number>;
  cobrado: Map<string, number>;
  noConvertidos: Array<{ periodo: string; moneda: MonedaEq; monto: number; concepto: string }>;
} {
  const tasaPorPeriodo = new Map(opciones.tasas.map((t) => [t.periodo, t]));
  const facturado = new Map<string, number>();
  const cobrado = new Map<string, number>();
  const noConvertidos: Array<{ periodo: string; moneda: MonedaEq; monto: number; concepto: string }> = [];
  for (const c of cobros) {
    if (c.tipo !== "COBRADO" && c.tipo !== "POR_COBRAR") continue;
    const r = convertir(c.monto, c.moneda, opciones.monedaPresentacion, tasaPorPeriodo.get(c.periodo) ?? null);
    if (r === null) {
      noConvertidos.push({ periodo: c.periodo, moneda: c.moneda, monto: c.monto, concepto: c.concepto });
      continue;
    }
    facturado.set(c.clave, round2((facturado.get(c.clave) ?? 0) + r.monto));
    if (c.tipo === "COBRADO") cobrado.set(c.clave, round2((cobrado.get(c.clave) ?? 0) + r.monto));
  }
  return { facturado, cobrado, noConvertidos };
}

/**
 * base + colchón%. Los porcentajes son EDITABLES, no tasas del negocio: son cuánto
 * margen quiere tener alguien encima del piso.
 */
export function metasDe(
  base: number,
  colchones: readonly number[] = COLCHONES_DEFECTO,
): Array<{ colchonPct: number; monto: number; etiqueta: string }> {
  return colchones
    .filter((c) => Number.isFinite(c) && c >= 0)
    .map((colchonPct) => ({
      colchonPct,
      monto: round2(base * (1 + colchonPct / 100)),
      etiqueta: colchonPct === 0 ? "el piso" : `piso +${colchonPct}%`,
    }));
}

/**
 * La brecha del mes: lo que entró menos lo que salió.
 *
 * Negativa se devuelve NEGATIVA (nada de Math.abs): un déficit que se muestra como
 * número positivo con otro color se lee mal en una tabla y peor en una captura.
 */
export function brechaDe(
  ingresos: number,
  egresos: number,
): { brecha: number; cubre: boolean; pctCobertura: number | null } {
  return {
    brecha: round2(ingresos - egresos),
    cubre: ingresos >= egresos,
    pctCobertura: egresos === 0 ? null : Math.round((ingresos / egresos) * 1000) / 10,
  };
}

/**
 * La reserva mensual del aguinaldo: el total del año dividido entre los meses.
 *
 * Es un DATO OBSERVADO ÷ meses, no una tasa — misma doctrina que `aguinaldo.ts`, que
 * es de donde sale el total. El divisor entra por parámetro porque hay dos números
 * vivos: Nexus divide entre 12 y el Excel de Alex entre 10. Ninguno es "el bug", así
 * que el reporte muestra el de Nexus y declara el otro.
 */
export function reservaAguinaldoMensual(totalAnual: number, divisor = DIVISOR_AGUINALDO_NEXUS): number {
  if (!Number.isFinite(divisor) || divisor <= 0) return 0;
  return round2(totalAnual / divisor);
}

/**
 * ¿Este egreso es el PAGO del aguinaldo? (2026-11-13, pedido de Finanzas 3: la provisión es un gasto fijo mensual.)
 *
 * El aguinaldo ya entra al gasto de cada mes como provisión (`RESERVA_AGUINALDO`, lo del año ÷ 12). Si además entrara el
 * pago de diciembre —una línea del Excel, un gasto del mes, un recurrente que diga «aguinaldo»—, el año lo contaría dos
 * veces y el mes del pago saltaría de golpe en ~US$19.000. Por eso el motor lo deja fuera del gasto y lo declara
 * (`AGUINALDO_PAGADO_FUERA`): el pago se ve, pero el gasto es la provisión.
 */
export function esPagoDeAguinaldo(e: Pick<EgresoDeMes, "rubro" | "concepto" | "conceptoClave">): boolean {
  if (e.rubro === "RESERVA_AGUINALDO") return false;
  return /aguinald/i.test(e.concepto) || /aguinald/i.test(e.conceptoClave);
}

/** Un costo que está vigente HOY, ya mensualizado (un ANUAL entra dividido /12). */
export interface CostoVigente {
  rubro: RubroEgreso;
  concepto: string;
  monto: number;
  moneda: MonedaEq;
}

/** La categoría de un recurrente de Nexus → el rubro del piso. Un recurrente nunca es «tarjeta». */
const RUBRO_DEL_RECURRENTE = {
  SALARIO: "PLANILLA",
  HERRAMIENTA: "HERRAMIENTA",
  FIJO_OPERACION: "FIJO_OPERACION",
} as const satisfies Record<string, RubroEgreso>;

/**
 * LOS COSTOS DEL PISO DE HOY: los recurrentes vigentes de Nexus, mensualizados. Nada más.
 *
 * ⛔ La tarjeta del Excel de egresos ya NO entra (decisión de Elías, 2026-10-05). Hasta esa fecha el piso le sumaba a
 * los recurrentes el cargo de «Tarjeta de Credito Flywheel» del último mes del Excel: un monto desactualizado y, además,
 * contado dos veces, porque en Nexus lo que se paga con tarjeta ES un recurrente (la tarjeta solo dice con cuál se paga:
 * `TarjetaCreditoCosto`). Desde octubre el gasto sale de Nexus; los meses hasta septiembre siguen con el Excel como
 * fuente de ESOS meses, pero el piso es de hoy. Por eso el aviso TARJETA_SOLAPA_HERRAMIENTAS ya no habla del piso.
 */
export function costosDelPiso(
  recurrentes: ReadonlyArray<{ nombre: string; categoria: keyof typeof RUBRO_DEL_RECURRENTE; monto: number; moneda: MonedaEq; frecuencia: string }>,
): CostoVigente[] {
  return recurrentes.map((c) => ({
    rubro: RUBRO_DEL_RECURRENTE[c.categoria],
    concepto: c.nombre,
    // Un ANUAL entra dividido: el piso es un costo MENSUAL.
    monto: mensualizado(c.monto, c.frecuencia),
    moneda: c.moneda,
  }));
}

export interface PisoVigente {
  base: number;
  porRubro: Record<RubroEgreso, number>;
  /** Cuántos costos entraron a la cuenta. */
  cuantos: number;
  /** Lo que no se pudo convertir y por lo tanto NO está sumado. */
  noConvertidos: Array<{ concepto: string; moneda: MonedaEq; monto: number; rubro: RubroEgreso }>;
  metas: Array<{ colchonPct: number; monto: number; etiqueta: string }>;
}

/**
 * EL PISO DE HOY: cuánto cuesta sostener la operación este mes, con los costos que
 * están vigentes ahora. Sin promediar nada.
 *
 * ── POR QUÉ EXISTE, AL LADO DEL PROMEDIO ─────────────────────────────────────
 * `promedioMensual` contesta "cuánto costó en promedio" y sirve para leer el pasado.
 * Pero la pregunta que alguien se hace mirando este reporte es otra: "¿cuánto tengo
 * que facturar ESTE mes?", y para eso el pasado es la fuente equivocada — sobre todo
 * cuando el libro de pagos va atrasado. El cruce contra el Excel lo midió: el promedio
 * salía $11.000/mes por debajo del costo real porque la planilla registrada tenía
 * menos gente que la que efectivamente cobra.
 *
 * Acá la fuente es el CATÁLOGO de costos activos, que es el que una persona mantiene
 * al día. Decisión de Elías, 2026-08-18.
 *
 * La reserva de aguinaldo entra por parámetro y no como un costo más: no es un costo
 * vigente que alguien dio de alta, es un devengo que se deriva de la planilla.
 */
export function pisoVigente(
  costos: readonly CostoVigente[],
  opciones: {
    monedaPresentacion: MonedaEq;
    tasa: TasaDeMes | null;
    reservaAguinaldoMensual?: number;
    colchones?: readonly number[];
  },
): PisoVigente {
  const porRubro = rubrosEnCero();
  const noConvertidos: PisoVigente["noConvertidos"] = [];
  let cuantos = 0;

  for (const c of costos) {
    const r = convertir(c.monto, c.moneda, opciones.monedaPresentacion, opciones.tasa);
    if (r === null) {
      // Sin tasa no se aproxima. Queda listado y FUERA del piso: un piso inflado por
      // una conversión inventada es peor que uno que declara lo que le falta.
      noConvertidos.push({ concepto: c.concepto, moneda: c.moneda, monto: c.monto, rubro: c.rubro });
      continue;
    }
    porRubro[c.rubro] = round2(porRubro[c.rubro] + r.monto);
    cuantos++;
  }

  const reserva = opciones.reservaAguinaldoMensual ?? 0;
  if (reserva > 0) porRubro.RESERVA_AGUINALDO = round2(porRubro.RESERVA_AGUINALDO + reserva);

  const base = round2(RUBROS.reduce((n, r) => n + porRubro[r], 0));
  return {
    base,
    porRubro,
    cuantos,
    noConvertidos,
    metas: metasDe(base, opciones.colchones ?? COLCHONES_DEFECTO),
  };
}

/**
 * El promedio de los egresos mensuales — el punto de equilibrio.
 *
 * Devuelve, además del número, POR QUÉ cada mes entró o quedó afuera. Un promedio sin
 * su lista de meses es un número que nadie puede discutir: la mitad de las veces que
 * dos personas no coinciden en el equilibrio es porque promediaron meses distintos.
 */
export function promedioMensual(
  meses: readonly FilaMes[],
  ventana: VentanaEquilibrio,
): { promedio: number; mesesUsados: string[]; mesesExcluidos: Array<{ periodo: string; motivo: string }> } {
  const usados: FilaMes[] = [];
  const excluidos: Array<{ periodo: string; motivo: string }> = [];

  for (const m of meses) {
    if (m.egresos <= 0) {
      excluidos.push({ periodo: m.periodo, motivo: "sin egresos registrados" });
      continue;
    }
    if (m.estado === "PARCIAL") {
      excluidos.push({
        periodo: m.periodo,
        motivo: m.faltantes.length > 0 ? `falta ${m.faltantes.join(", ")}` : "mes incompleto",
      });
      continue;
    }
    if (m.futuro && ventana === "SOLO_MEDIDOS") {
      excluidos.push({ periodo: m.periodo, motivo: "todavía no ocurre (dato de plan)" });
      continue;
    }
    usados.push(m);
  }

  const promedio = usados.length === 0 ? 0 : round2(usados.reduce((n, m) => n + m.egresos, 0) / usados.length);
  return { promedio, mesesUsados: usados.map((m) => m.periodo), mesesExcluidos: excluidos };
}

/**
 * Qué conceptos de cada rubro son RECURRENTES, o sea los que deberían estar todos los
 * meses. Un concepto cuenta como recurrente si aparece en al menos la mitad de los
 * meses en que su rubro tuvo datos.
 *
 * ⚠ ESTE FILTRO ES LA DIFERENCIA ENTRE UN REPORTE QUE FUNCIONA Y UNO QUE NO, y lo
 * descubrieron los datos reales: la primera versión exigía TODOS los conceptos del año
 * en todos los meses, y con eso el hosting que se paga una vez en abril y el DIVI que
 * se paga una vez en julio dejaban a los otros once meses "incompletos". Los doce meses
 * salían PARCIAL, ninguno entraba al promedio y el punto de equilibrio daba CERO —
 * técnicamente coherente y completamente inútil. Un pago anual no FALTA en los meses en
 * que no toca: simplemente no toca.
 */
export function conceptosRecurrentes(
  egresos: readonly EgresoDeMes[],
  umbral = 0.5,
): Map<RubroEgreso, Map<string, string>> {
  const mesesPorRubro = new Map<RubroEgreso, Set<string>>();
  const mesesPorConcepto = new Map<string, Set<string>>();
  for (const e of egresos) {
    if (!mesesPorRubro.has(e.rubro)) mesesPorRubro.set(e.rubro, new Set());
    mesesPorRubro.get(e.rubro)!.add(e.periodo);
    const k = `${e.rubro}::${e.conceptoClave}`;
    if (!mesesPorConcepto.has(k)) mesesPorConcepto.set(k, new Set());
    mesesPorConcepto.get(k)!.add(e.periodo);
  }
  const out = new Map<RubroEgreso, Map<string, string>>();
  for (const [k, meses] of mesesPorConcepto) {
    const [rubro, clave] = k.split("::") as [RubroEgreso, string];
    // ⚠ EL DENOMINADOR ARRANCA EN EL PRIMER MES DEL CONCEPTO, no en enero. Supabase
    // empezó a cobrarse en junio: contra el año entero da 7/12 y "faltaría" en abril
    // y mayo, meses en que la herramienta todavía no existía. Contra su propia
    // ventana da 7/7 y solo se espera desde junio. La fecha de INICIO es un dato
    // firme; la de fin no —"ya no aparece" puede ser "terminó" o "falta el dato"—,
    // así que la ventana se abre pero no se cierra.
    const desde = [...meses].sort()[0]!;
    const delRubroDesde = [...(mesesPorRubro.get(rubro) ?? [])].filter((m) => m >= desde).length;
    if (delRubroDesde === 0 || meses.size / delRubroDesde < umbral) continue;
    if (!out.has(rubro)) out.set(rubro, new Map());
    out.get(rubro)!.set(clave, desde);
  }
  return out;
}

/**
 * COMPLETO o PARCIAL. Dos preguntas, no una:
 *   (a) ¿está presente cada RUBRO que el año tuvo? — ene-mar no tienen costos fijos
 *       porque ese bloque del Excel está oculto, y eso sí es un hueco real.
 *   (b) ¿están los conceptos RECURRENTES de cada rubro? — así una quincena de planilla
 *       que falta se ve, sin que un pago anual ensucie los otros once meses.
 *
 * No se guarda en la base a propósito: el mismo mes cambia de calidad cuando llega el
 * dato que le faltaba, y una etiqueta persistida se quedaría vieja sin que nadie mire.
 * `faltantes` NOMBRA lo que falta — "8 de 11 conceptos" no le sirve a nadie para actuar.
 */
export function calidadDelMes(
  periodo: string,
  presentesPorRubro: Map<RubroEgreso, Set<string>>,
  esperadosPorRubro: Map<RubroEgreso, Map<string, string>>,
  rubrosDelAnio: ReadonlySet<RubroEgreso>,
  hayEgresos: boolean,
): { estado: EstadoMes; faltantes: string[] } {
  if (!hayEgresos) return { estado: "PARCIAL", faltantes: ["todo el mes"] };
  const faltantes: string[] = [];
  for (const rubro of rubrosDelAnio) {
    const presentes = presentesPorRubro.get(rubro) ?? new Set<string>();
    if (presentes.size === 0) {
      faltantes.push(etiquetaRubro(rubro));
      continue;
    }
    const ausentes = [...(esperadosPorRubro.get(rubro) ?? new Map<string, string>())]
      // Solo se exige desde que el concepto existe: antes de su primer mes no falta.
      .filter(([clave, desde]) => periodo >= desde && !presentes.has(clave))
      .map(([clave]) => clave);
    if (ausentes.length > 0) {
      faltantes.push(
        ausentes.slice(0, 3).join(", ") + (ausentes.length > 3 ? ` y ${ausentes.length - 3} más` : ""),
      );
    }
  }
  return { estado: faltantes.length === 0 ? "COMPLETO" : "PARCIAL", faltantes };
}

/** Nombre legible de un rubro, para los faltantes y la estructura de costos. */
export function etiquetaRubro(r: RubroEgreso): string {
  switch (r) {
    case "PLANILLA":
      return "planilla";
    case "HERRAMIENTA":
      return "herramientas";
    case "FIJO_OPERACION":
      return "costos fijos";
    case "TARJETA":
      return "tarjetas";
    case "RESERVA_AGUINALDO":
      return "reserva de aguinaldo";
    case "LICENCIA":
      return "licencias revendidas";
    case "FINANCIERO":
      return "gastos financieros";
  }
}

/** Lo mínimo de un mes para medir el margen a la fecha. `MesEfectivo` del escenario también sirve. */
export type MesParaMargen = Pick<
  FilaMes,
  | "periodo"
  | "futuro"
  | "estado"
  | "ingresosTotales"
  | "egresos"
  | "egresosPorRubro"
  | "cobrado"
  | "partnershipCobrado"
  | "noVentaCobrado"
>;

/**
 * El margen a la fecha y su caja, sobre los meses que ya ocurrieron Y tienen el gasto completo.
 *
 * ⚠ UN MES CON EL GASTO A MEDIAS NO ENTRA. Hasta el 2026-09-14 entraban todos los que ya pasaron, y el
 * margen salía inflado entre ≈US$17.500 y ≈US$36.000: enero a marzo sin costos fijos ni tarjeta,
 * agosto sin la 2ª quincena de planilla, septiembre sin planilla. Es la misma regla que ya sostenía
 * «cubre egresos» (null en un mes PARCIAL) y el promedio del piso, que este número no respetaba. Los
 * meses que quedan fuera se devuelven por nombre para que la pantalla los diga.
 *
 * La caja usa los MISMOS meses: restar el egreso de cuatro meses a lo que entró en nueve daba un
 * «margen en caja» que no era de ningún período.
 *
 * Una sola función para el servidor y para el escenario del navegador: con dos copias, el tile
 * cambiaría de significado al simular y nadie lo notaría.
 */
export function margenDeMesesCompletos(meses: readonly MesParaMargen[]): {
  margenAlDia: number;
  egresosDeCajaTotal: number;
  cajaAlDia: number;
  noVentaEnCajaAlDia: number;
  mesesDelMargen: string[];
  mesesFueraDelMargen: string[];
} {
  const ocurridos = meses.filter((m) => !m.futuro);
  const delMargen = ocurridos.filter((m) => m.estado === "COMPLETO");
  const suma = (f: (m: MesParaMargen) => number) => round2(delMargen.reduce((n, m) => n + f(m), 0));
  return {
    margenAlDia: suma((m) => m.ingresosTotales - m.egresos),
    // Sin la reserva de aguinaldo: es un devengo, nadie apartó esa plata en una cuenta.
    egresosDeCajaTotal: suma((m) => m.egresos - m.egresosPorRubro.RESERVA_AGUINALDO),
    cajaAlDia: suma((m) => m.cobrado + m.partnershipCobrado + m.noVentaCobrado),
    noVentaEnCajaAlDia: suma((m) => m.noVentaCobrado),
    mesesDelMargen: delMargen.map((m) => m.periodo),
    mesesFueraDelMargen: ocurridos.filter((m) => m.estado !== "COMPLETO").map((m) => m.periodo),
  };
}

// ── La función ──────────────────────────────────────────────────────────────────

/**
 * El reporte completo. Todo lo de arriba, compuesto.
 *
 * Orden de las cuentas, que importa: primero se convierte (declarando lo que no se
 * pudo), después se arma cada mes, después se deriva la calidad contra el roster del
 * año, y recién ahí se promedia. Promediar antes de saber qué meses están completos es
 * el error que hace que el piso salga bajo y nadie lo note.
 */
export function calcularEquilibrio(
  egresos: readonly EgresoDeMes[],
  ingresos: readonly IngresoDeMes[],
  opciones: OpcionesEquilibrio,
): ReporteEquilibrio {
  const moneda = opciones.monedaPresentacion ?? "USD";
  const ventana = opciones.ventana ?? "SOLO_MEDIDOS";
  const cubreElPiso = opciones.partnershipCubreElPiso ?? PARTNERSHIP_CUBRE_EL_PISO;
  const tasas = opciones.tasas ?? [];
  const periodos = periodosDelAnio(opciones.anio);
  const tasaPorPeriodo = new Map(tasas.map((t) => [t.periodo, t]));
  const periodoHoy = periodoDe(opciones.hoyISO);

  const noConvertidos: ReporteEquilibrio["fx"]["montosNoConvertidos"] = [];
  const periodosSinTasa = new Set<string>();
  let convertidos = 0;
  let convertidosConTasaDelDia = 0;
  const tasasDiarias = opciones.tasasDiarias;

  /**
   * Convierte y, si no puede, lo anota y devuelve null (nunca un cero silencioso). Con fecha y tasas diarias, con la tasa
   * de ESE día; si no, con la del mes.
   */
  const aPresentacion = (
    monto: number,
    m: MonedaEq,
    periodo: string,
    concepto: string,
    fechaISO?: string,
    tasaFija?: number,
    rubro?: RubroEgreso,
  ): number | null => {
    const delDia = m !== moneda && !tasaFija && fechaISO && tasasDiarias ? tasaDelDia(tasasDiarias, fechaISO) : null;
    const tasa = tasaFija
      ? { periodo, crcPorUsd: tasaFija, fuente: `₡${tasaFija} fijo` }
      : delDia
        ? { periodo, crcPorUsd: delDia.venta, fuente: `BCCR del ${delDia.fecha}` }
        : (tasaPorPeriodo.get(periodo) ?? null);
    const r = convertir(monto, m, moneda, tasa);
    if (r === null) {
      noConvertidos.push({ periodo, moneda: m, monto, concepto, ...(rubro ? { rubro } : {}) });
      periodosSinTasa.add(periodo);
      return null;
    }
    if (r.convertido) {
      convertidos++;
      if (delDia) convertidosConTasaDelDia++;
    }
    return r.monto;
  };

  // ── Egresos por mes y rubro, más el roster del año ────────────────────────────
  const porMes = new Map<string, { rubros: Record<RubroEgreso, number>; presentes: Map<RubroEgreso, Set<string>>; calidades: Set<CalidadDato> }>();
  for (const p of periodos) {
    porMes.set(p, { rubros: rubrosEnCero(), presentes: new Map(), calidades: new Set() });
  }
  const rubrosDelAnio = new Set<RubroEgreso>();
  const calidadPorRubro = new Map<RubroEgreso, Set<CalidadDato>>();
  const conceptosInferidos = new Set<string>();
  // Qué se ESPERA cada mes: solo lo recurrente. Un pago anual no falta once veces.
  const calidadDada = opciones.calidadDada ?? new Map<string, { estado: EstadoMes; faltantes: string[] }>();
  const esperados = conceptosRecurrentes(
    egresos.filter((e) => porMes.has(e.periodo) && !calidadDada.has(e.periodo) && !RUBROS_OCASIONALES.has(e.rubro)),
  );

  /** Los pagos de aguinaldo que quedaron fuera del gasto (`esPagoDeAguinaldo`): se declaran, no se suman. */
  const pagosDeAguinaldo: Array<{ periodo: string; concepto: string; monto: number; moneda: MonedaEq }> = [];
  for (const e of egresos) {
    const mes = porMes.get(e.periodo);
    if (!mes) continue; // fuera del año pedido
    if (esPagoDeAguinaldo(e)) {
      pagosDeAguinaldo.push({ periodo: e.periodo, concepto: e.concepto, monto: e.monto, moneda: e.moneda });
      continue;
    }
    const monto = aPresentacion(e.monto, e.moneda, e.periodo, e.concepto, e.fechaISO, e.tasaFija, e.rubro);
    if (monto === null) continue;

    mes.rubros[e.rubro] = round2(mes.rubros[e.rubro] + monto);
    if (!mes.presentes.has(e.rubro)) mes.presentes.set(e.rubro, new Set());
    mes.presentes.get(e.rubro)!.add(e.conceptoClave);
    mes.calidades.add(e.calidad);

    // Un rubro ocasional no hace PARCIAL a los meses que no lo tienen.
    if (!RUBROS_OCASIONALES.has(e.rubro)) rubrosDelAnio.add(e.rubro);
    if (!calidadPorRubro.has(e.rubro)) calidadPorRubro.set(e.rubro, new Set());
    calidadPorRubro.get(e.rubro)!.add(e.calidad);
    if (e.monedaInferida) conceptosInferidos.add(e.concepto);
  }

  // ── Ingresos por mes ──────────────────────────────────────────────────────────
  type AccIngreso = {
    cobrado: number;
    porCobrar: number;
    /** Lo facturado de las facturas (FACTURADO): con las cuotas queda en cero. */
    facturadoAparte: number;
    porCobrarVencido: number;
    pendiente: number;
    partnership: number;
    partnershipCobrado: number;
    partnershipProyectado: number;
    noVenta: number;
    noVentaCobrado: number;
    /** INCOBRABLE: todo (facturado o no) y la parte ya facturada, que con las cuotas sigue en lo facturado. */
    incobrable: number;
    incobrableFacturado: number;
    /** Lo incobrable ya facturado, con las cuotas o con las facturas: el de la cobranza. */
    incobrableEnLaCobranza: number;
    porServicio: Record<string, number>;
  };
  const ingMes = new Map<string, AccIngreso>();
  for (const p of periodos) {
    ingMes.set(p, {
      cobrado: 0,
      porCobrar: 0,
      facturadoAparte: 0,
      porCobrarVencido: 0,
      pendiente: 0,
      partnership: 0,
      partnershipCobrado: 0,
      partnershipProyectado: 0,
      noVenta: 0,
      noVentaCobrado: 0,
      incobrable: 0,
      incobrableFacturado: 0,
      incobrableEnLaCobranza: 0,
      porServicio: {},
    });
  }
  const porServicioAnual = new Map<string, { facturado: number; cobrado: number; porCobrar: number }>();
  /** La cobranza en moneda nativa. Se anota ANTES de convertir: lo que no tiene tasa existe igual. */
  const cobranzaNativa: Array<{ moneda: string; clase: ClaseDeCobranza | "INCOBRABLE"; monto: number }> = [];
  const incobrableDeAniosAnteriores: NonNullable<ReporteEquilibrio["incobrableDeAniosAnteriores"]> = {};
  /** Lo incobrable que ya se facturó (con las cuotas, la marca `facturada`; con las facturas, el saldo de una). */
  let incobrableFacturadoTotal = 0;
  const esIncobrableFacturado = (i: IngresoDeMes) =>
    i.tipo === "INCOBRABLE" && (!!i.facturada || i.tipoServicio === SERVICIO_CON_FACTURAS || i.tipoServicio === LICENCIAS_CON_FACTURAS);
  const deAniosAnteriores: ReporteEquilibrio["porCobrarDeAniosAnteriores"] = {};
  /** La fuente de lo facturado son las facturas: llega al menos una fila de las suyas. */
  const conFacturas = ingresos.some((i) => i.tipo === "FACTURADO" || i.tipo === "PAGO" || i.tipo === "SALDO");
  const cobradoDeAniosAnteriores: ReporteEquilibrio["cobradoDeAniosAnteriores"] = {};

  for (const i of ingresos) {
    const acc = ingMes.get(i.periodo);
    if (!acc) {
      // Facturado antes de este año y sin cobrar: sigue en la calle aunque su mes no esté en el reporte.
      if (i.tipo === "POR_COBRAR" && periodos.length > 0 && i.periodo < periodos[0]!) {
        const a = (deAniosAnteriores[i.moneda] ??= { porCobrar: 0, vencido: 0, facturas: 0 });
        a.porCobrar = round2(a.porCobrar + i.monto);
        if (!i.enPlazo) a.vencido = round2(a.vencido + i.monto);
        a.facturas++;
      }
      // Lo incobrable de una factura de otro año: no está en la calle, pero se dice aparte (no se pierde de vista).
      if (i.tipo === "INCOBRABLE" && periodos.length > 0 && i.periodo < periodos[0]!) {
        const a = (incobrableDeAniosAnteriores[i.moneda] ??= { monto: 0, facturas: 0 });
        a.monto = round2(a.monto + i.monto);
        a.facturas++;
      }
      // Cobrado en el año por una factura de otro año: ya contó en su año. Se declara, no se suma (`anioDeLaFactura`).
      if (i.tipo === "COBRADO" && periodos.length > 0 && i.periodo < periodos[0]! && !!i.fechaISO && i.fechaISO.slice(0, 7) >= periodos[0]!) {
        const a = (cobradoDeAniosAnteriores[i.moneda] ??= { cobrado: 0, facturas: 0 });
        a.cobrado = round2(a.cobrado + i.monto);
        a.facturas++;
      }
      continue;
    }
    if (i.tipo === "COBRADO" || i.tipo === "POR_COBRAR" || i.tipo === "PAGO" || i.tipo === "SALDO") {
      cobranzaNativa.push({
        moneda: i.moneda,
        monto: i.monto,
        clase: i.tipo === "COBRADO" || i.tipo === "PAGO" ? "COBRADO" : i.enPlazo ? "EN_PLAZO" : "VENCIDO",
      });
    }
    // Lo incobrable facturado, también antes de convertir (la misma regla: sin tasa existe igual).
    if (esIncobrableFacturado(i)) cobranzaNativa.push({ moneda: i.moneda, monto: i.monto, clase: "INCOBRABLE" });
    const concepto =
      i.tipo === "NO_VENTA" ? "ingreso que no es venta" : (i.tipoServicio ?? "comisión de aliado");
    const monto = aPresentacion(i.monto, i.moneda, i.periodo, concepto, i.fechaISO);
    if (monto === null) continue;

    if (i.tipo === "NO_VENTA") {
      // ⚠ Antes que todo lo demás: el fondo de marketing de un aliado entró al banco, pero contarlo
      // como facturado cubría el piso con plata que nadie vendió. Va aparte y solo suma a la caja.
      acc.noVenta = round2(acc.noVenta + monto);
      if (i.cobrada) acc.noVentaCobrado = round2(acc.noVentaCobrado + monto);
      continue;
    }
    if (i.tipo === "COMISION_PARTNER") {
      // ⚠ Una estimación no es plata ganada: los «US$51.000 exactos, dos veces» de agosto y
      // noviembre sumaban al margen a la fecha con el mismo peso que los US$45.921,72 que sí
      // entraron (H12). No es una decisión de Dirección, es un error de fidelidad: se declara aparte.
      // Cobrada manda sobre la marca: si entró, alguien la confirmó.
      if (esComisionEstimada(i)) {
        acc.partnershipProyectado = round2(acc.partnershipProyectado + monto);
        continue;
      }
      acc.partnership = round2(acc.partnership + monto);
      if (i.cobrada) acc.partnershipCobrado = round2(acc.partnershipCobrado + monto);
      continue;
    }
    if (i.tipo === "PROGRAMADO") {
      acc.pendiente = round2(acc.pendiente + monto);
      continue;
    }
    // La cuenta incobrable: su línea aparte. Lo ya facturado sigue siendo facturado (con las cuotas, y en su desglose),
    // pero no es plata por cobrar ni por facturar. Antes que las facturas: con ellas llega sin `facturada`.
    if (i.tipo === "INCOBRABLE") {
      acc.incobrable = round2(acc.incobrable + monto);
      if (esIncobrableFacturado(i)) {
        incobrableFacturadoTotal = round2(incobrableFacturadoTotal + monto);
        acc.incobrableEnLaCobranza = round2(acc.incobrableEnLaCobranza + monto);
      }
      if (i.facturada) {
        acc.incobrableFacturado = round2(acc.incobrableFacturado + monto);
        const k = i.tipoServicio ?? "OTRO";
        acc.porServicio[k] = round2((acc.porServicio[k] ?? 0) + monto);
        const g = porServicioAnual.get(k) ?? { facturado: 0, cobrado: 0, porCobrar: 0 };
        g.facturado = round2(g.facturado + monto);
        porServicioAnual.set(k, g);
      }
      continue;
    }
    // Las facturas: cada fila suma a una sola cosa. El desglose por servicio es de lo facturado (FACTURADO); lo cobrado
    // y lo por cobrar de cada línea van al desglose del año.
    if (i.tipo === "FACTURADO" || i.tipo === "PAGO" || i.tipo === "SALDO") {
      const k = i.tipoServicio ?? "OTRO";
      const g = porServicioAnual.get(k) ?? { facturado: 0, cobrado: 0, porCobrar: 0 };
      if (i.tipo === "FACTURADO") {
        acc.facturadoAparte = round2(acc.facturadoAparte + monto);
        acc.porServicio[k] = round2((acc.porServicio[k] ?? 0) + monto);
        g.facturado = round2(g.facturado + monto);
      } else if (i.tipo === "PAGO") {
        acc.cobrado = round2(acc.cobrado + monto);
        g.cobrado = round2(g.cobrado + monto);
      } else {
        acc.porCobrar = round2(acc.porCobrar + monto);
        if (!i.enPlazo) acc.porCobrarVencido = round2(acc.porCobrarVencido + monto);
        g.porCobrar = round2(g.porCobrar + monto);
      }
      porServicioAnual.set(k, g);
      continue;
    }
    if (i.tipo === "COBRADO") acc.cobrado = round2(acc.cobrado + monto);
    else {
      acc.porCobrar = round2(acc.porCobrar + monto);
      if (!i.enPlazo) acc.porCobrarVencido = round2(acc.porCobrarVencido + monto);
    }

    // El desglose por servicio es del FACTURADO (cobrado + por cobrar).
    const k = i.tipoServicio ?? "OTRO";
    acc.porServicio[k] = round2((acc.porServicio[k] ?? 0) + monto);
    const g = porServicioAnual.get(k) ?? { facturado: 0, cobrado: 0, porCobrar: 0 };
    g.facturado = round2(g.facturado + monto);
    if (i.tipo === "COBRADO") g.cobrado = round2(g.cobrado + monto);
    else g.porCobrar = round2(g.porCobrar + monto);
    porServicioAnual.set(k, g);
  }

  // ── Lo vendido, por mes de cierre ─────────────────────────────────────────────
  // Un trato de otro año no entra: `periodos` es el año del reporte y lo de afuera se
  // ignora en silencio a propósito —el llamador ya filtra, y si algo se colara, meterlo
  // en un mes que no le toca sería peor que perderlo.
  const vendidoPorMes = new Map<string, number>(periodos.map((p) => [p, 0]));
  const porOrigen = new Map<string, { monto: number; ventas: number }>();
  for (const v of opciones.ventas ?? []) {
    if (!vendidoPorMes.has(v.periodo)) continue;
    const monto = aPresentacion(v.monto, v.moneda, v.periodo, "venta ganada");
    if (monto === null) continue;
    vendidoPorMes.set(v.periodo, round2(vendidoPorMes.get(v.periodo)! + monto));
    const o = porOrigen.get(v.origen ?? "Sin dueño en Nexus") ?? { monto: 0, ventas: 0 };
    o.monto = round2(o.monto + monto);
    o.ventas++;
    porOrigen.set(v.origen ?? "Sin dueño en Nexus", o);
  }

  // ── Las 12 filas ──────────────────────────────────────────────────────────────
  const rubrosDeSalarioDelAnio = new Set([...rubrosDelAnio].filter((r) => RUBROS_DE_SALARIO.has(r)));
  const faltantesDeSalario: Record<string, string[]> = {};
  const meses: FilaMes[] = periodos.map((periodo, idx) => {
    const eg = porMes.get(periodo)!;
    const ing = ingMes.get(periodo)!;
    const egresosMes = round2(RUBROS.reduce((n, r) => n + eg.rubros[r], 0));
    // Con las cuotas, lo facturado es lo cobrado más lo por cobrar. Con las facturas, es lo de FACTURADO: lo cobrado va en
    // el día del pago y lo por cobrar en el mes de su factura (`TipoIngresoDeFacturas`); el llamador no mezcla las dos.
    // Lo incobrable ya facturado sigue en lo facturado con las cuotas: se facturó, y marcar la cuenta no cambia el mes.
    const facturado = conFacturas ? ing.facturadoAparte : round2(ing.cobrado + ing.porCobrar + ing.incobrableFacturado);
    const partnershipEnIngresos = cubreElPiso ? ing.partnership : 0;
    const ingresosTotales = round2(facturado + partnershipEnIngresos);
    const futuro = periodo > periodoHoy;
    const { estado, faltantes } =
      calidadDada.get(periodo) ?? calidadDelMes(periodo, eg.presentes, esperados, rubrosDelAnio, egresosMes > 0);
    // La misma cuenta, solo con los rubros de salario: da exactamente los textos de `faltantes` que vienen de ellos.
    if (!calidadDada.has(periodo)) {
      const deSalario = calidadDelMes(periodo, eg.presentes, esperados, rubrosDeSalarioDelAnio, true).faltantes;
      if (deSalario.length > 0) faltantesDeSalario[periodo] = deSalario;
    }
    const { brecha, cubre } = brechaDe(ingresosTotales, egresosMes);

    return {
      periodo,
      mes: idx + 1,
      egresos: egresosMes,
      egresosPorRubro: eg.rubros,
      facturado,
      cobrado: ing.cobrado,
      porCobrar: ing.porCobrar,
      porCobrarVencido: ing.porCobrarVencido,
      pendienteFacturar: ing.pendiente,
      partnership: ing.partnership,
      partnershipCobrado: ing.partnershipCobrado,
      partnershipProyectado: ing.partnershipProyectado,
      partnershipEnIngresos,
      noVenta: ing.noVenta,
      noVentaCobrado: ing.noVentaCobrado,
      incobrable: ing.incobrable,
      ...(ing.incobrableEnLaCobranza ? { incobrableEnLaCobranza: ing.incobrableEnLaCobranza } : {}),
      ingresosTotales,
      vendido: vendidoPorMes.get(periodo) ?? 0,
      brecha,
      // Afirmar que un mes "cubre egresos" habiendo contado la mitad de los costos es
      // la mentira más fácil de este reporte. Con el mes parcial, no se afirma.
      cubreEgresos: estado === "PARCIAL" ? null : cubre,
      facturadoPorServicio: ing.porServicio,
      estado,
      futuro,
      faltantes,
    };
  });

  // ── El equilibrio, en sus dos ventanas ────────────────────────────────────────
  const principal = promedioMensual(meses, ventana);
  const otra = promedioMensual(meses, ventana === "SOLO_MEDIDOS" ? "INCLUIR_PLANIFICADOS" : "SOLO_MEDIDOS");

  const totalAguinaldoAnual = meses.reduce((n, m) => n + m.egresosPorRubro.RESERVA_AGUINALDO, 0);

  // ── Estructura de costos ──────────────────────────────────────────────────────
  const egresosTotales = round2(meses.reduce((n, m) => n + m.egresos, 0));
  const mesesConEgreso = meses.filter((m) => m.egresos > 0).length;
  const estructura = RUBROS.map((rubro) => {
    const montoAnual = round2(meses.reduce((n, m) => n + m.egresosPorRubro[rubro], 0));
    const cal = calidadPorRubro.get(rubro);
    return {
      rubro,
      montoAnual,
      montoMensualPromedio: mesesConEgreso === 0 ? 0 : round2(montoAnual / mesesConEgreso),
      pctDelTotal: egresosTotales === 0 ? 0 : Math.round((montoAnual / egresosTotales) * 1000) / 10,
      calidad: (!cal || cal.size === 0 ? "MEDIDO" : cal.size === 1 ? [...cal][0]! : "MIXTO") as CalidadDato | "MIXTO",
    };
  });

  // ── Indicadores del año ───────────────────────────────────────────────────────
  const suma = (f: (m: FilaMes) => number) => round2(meses.reduce((n, m) => n + f(m), 0));
  const facturadoTotal = suma((m) => m.facturado);
  const ingresosTotalesAnio = suma((m) => m.ingresosTotales);
  const cobradoTotal = suma((m) => m.cobrado);
  const porCobrarTotal = suma((m) => m.porCobrar);
  const porCobrarVencidoTotal = suma((m) => m.porCobrarVencido);
  const noVentaTotal = suma((m) => m.noVenta);

  /**
   * ⚠ El margen de los doce meses mezcla ocho meses de ingreso con doce de costo, y por
   * eso NO puede ser el titular. Concretamente: la comisión de aliado de noviembre entra
   * como ingreso —está fechada y registrada— pero la planilla de septiembre a diciembre
   * vale cero, porque el libro de pagos solo tiene lo que ya se pagó. Resultado: el año
   * "gana" ~$32.000 que salen de cobrar el futuro sin pagarlo.
   *
   * La partición honesta es por mes ocurrido: lo que ya pasó se compara consigo mismo, y
   * lo que viene se declara aparte en vez de sumarse de contrabando.
   *
   * (Desde 2026-09-13 esa comisión de noviembre es una estimación y ya no suma a ningún ingreso;
   * el corte por mes sigue valiendo para cualquier ingreso confirmado con fecha futura.)
   *
   * Y desde 2026-09-14 tampoco entran los meses ocurridos con el gasto incompleto: ver
   * `margenDeMesesCompletos`. Con `egresosTotales` a secas, además, el «margen en caja» restaba
   * $31.687 que nunca se pagaron (la reserva de aguinaldo y los meses futuros).
   */
  const margen = margenDeMesesCompletos(meses);
  const comprometidoPorVenir = round2(
    meses.filter((m) => m.futuro).reduce((n, m) => n + m.ingresosTotales, 0),
  );

  // ── Avisos de calidad ─────────────────────────────────────────────────────────
  const avisos: AvisoCalidad[] = [];
  const parciales = meses.filter((m) => m.estado === "PARCIAL");
  if (periodosSinTasa.size > 0) {
    avisos.push({
      codigo: "SIN_TIPO_DE_CAMBIO",
      severidad: "ALTA",
      mensaje: `Falta el tipo de cambio de ${periodosSinTasa.size} mes(es): esos montos NO entraron a los totales. Cárgalos para que el año cierre.`,
      periodos: [...periodosSinTasa].sort(),
      conceptos: [...new Set(noConvertidos.map((n) => n.concepto))].slice(0, 10),
    });
  }
  const mesesConTarjeta = meses.filter((m) => m.egresosPorRubro.TARJETA > 0 && m.egresosPorRubro.HERRAMIENTA > 0);
  if (mesesConTarjeta.length > 0) {
    avisos.push({
      codigo: "TARJETA_SOLAPA_HERRAMIENTAS",
      severidad: "ALTA",
      // Solo meses del Excel: desde octubre de 2026 la tarjeta no es un rubro, y el piso de hoy ya no la suma
      // (`costosDelPiso`, 2026-10-05). Lo que puede estar inflado es el gasto de ESOS meses, no el piso.
      mensaje:
        "En estos meses del Excel de egresos, el cargo de tarjeta y las herramientas se suman los dos. Si parte de las herramientas se paga CON esa tarjeta, el gasto de esos meses está inflado — el solape no se puede medir desde el Excel, así que se declara en vez de decidirlo en silencio. El piso de hoy no suma la tarjeta del Excel: sale de los recurrentes de Nexus.",
      periodos: mesesConTarjeta.map((m) => m.periodo),
      conceptos: [],
    });
  }
  if (conceptosInferidos.size > 0) {
    avisos.push({
      codigo: "MONEDA_INFERIDA",
      severidad: "MEDIA",
      mensaje: `${conceptosInferidos.size} concepto(s) traen la moneda deducida del formato de la celda, no declarada en la hoja.`,
      periodos: [],
      conceptos: [...conceptosInferidos].slice(0, 10),
    });
  }
  if (totalAguinaldoAnual > 0) {
    avisos.push({
      codigo: "AGUINALDO_DIVISOR",
      severidad: "BAJA",
      mensaje: `La reserva de aguinaldo se calcula dividiendo entre ${opciones.divisorAguinaldo ?? DIVISOR_AGUINALDO_NEXUS}. El Excel divide entre 10 y da otro número; ninguno de los dos es un error, son dos criterios.`,
      periodos: [],
      conceptos: [],
    });
  }
  if (parciales.length > 0) {
    avisos.push({
      codigo: "MESES_PARCIALES",
      severidad: "MEDIA",
      mensaje: `${parciales.length} de 12 meses no tienen todo el egreso del año cargado. Quedan fuera del promedio y su brecha es optimista.`,
      periodos: parciales.map((m) => m.periodo),
      conceptos: [],
    });
  }
  const proyectadoTotal = round2(meses.reduce((n, m) => n + m.partnershipProyectado, 0));
  if (proyectadoTotal > 0) {
    avisos.push({
      codigo: "COMISIONES_ESTIMADAS",
      severidad: "MEDIA",
      mensaje: `${moneda} ${proyectadoTotal.toLocaleString("es-CR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} de comisiones de aliado son una estimación: no suman a ingresos, margen ni cobertura hasta que alguien confirme que entraron.`,
      periodos: meses.filter((m) => m.partnershipProyectado > 0).map((m) => m.periodo),
      conceptos: [],
    });
  }
  const deOtrosAnios = Object.entries(cobradoDeAniosAnteriores).filter(([, a]) => a.cobrado > 0);
  if (deOtrosAnios.length > 0) {
    avisos.push({
      codigo: "COBRADO_DE_FACTURAS_ANTERIORES",
      severidad: "BAJA",
      mensaje: `${deOtrosAnios.map(([m, a]) => `${m} ${a.cobrado.toLocaleString("es-CR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} (${a.facturas} cuota${a.facturas === 1 ? "" : "s"})`).join(" y ")} entraron este año por facturas emitidas en años anteriores: cuentan como facturado en el año de la factura, no en este.`,
      periodos: [],
      conceptos: [],
    });
  }
  if (pagosDeAguinaldo.length > 0) {
    avisos.push({
      codigo: "AGUINALDO_PAGADO_FUERA",
      severidad: "BAJA",
      mensaje: `${pagosDeAguinaldo.length === 1 ? "Un pago" : `${pagosDeAguinaldo.length} pagos`} de aguinaldo no suman al gasto del mes en que se pagaron: el aguinaldo ya está en el gasto de cada mes como provisión (lo del año ÷ ${opciones.divisorAguinaldo ?? DIVISOR_AGUINALDO_NEXUS}). Sumarlos lo contaría dos veces.`,
      periodos: [...new Set(pagosDeAguinaldo.map((p) => p.periodo))].sort(),
      conceptos: [...new Set(pagosDeAguinaldo.map((p) => p.concepto))].slice(0, 10),
    });
  }
  if (noVentaTotal > 0) {
    avisos.push({
      codigo: "INGRESOS_NO_VENTA",
      severidad: "BAJA",
      mensaje: `${moneda} ${noVentaTotal.toLocaleString("es-CR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} entraron sin ser venta (Ingresos variables): suman a la caja, no a lo facturado, al % de cobranza, a los ingresos ni a la brecha.`,
      periodos: meses.filter((m) => m.noVenta > 0).map((m) => m.periodo),
      conceptos: [],
    });
  }
  if (!cubreElPiso && meses.some((m) => m.partnership > 0)) {
    avisos.push({
      codigo: "PARTNERSHIP_NO_CUBRE_EL_PISO",
      severidad: "BAJA",
      mensaje:
        "Las comisiones de aliado se muestran pero no suman a los ingresos: el piso se mide solo contra lo facturado a clientes.",
      periodos: [],
      conceptos: [],
    });
  }
  if (principal.mesesUsados.length === 0) {
    avisos.push({
      codigo: "SIN_MESES_ELEGIBLES",
      severidad: "ALTA",
      mensaje:
        "Ningún mes califica para el promedio, así que el piso queda en cero. Un promedio de cero meses no es un piso de cero pesos: el reporte no puede afirmar todavía cuánto hay que facturar.",
      periodos: [],
      conceptos: [],
    });
  }

  // El piso de hoy se calcula con la tasa del mes EN CURSO: es un costo de este mes,
  // no del promedio del año. Si ese mes no tiene tasa, se cae a la última cargada.
  const tasaHoy =
    tasaPorPeriodo.get(periodoHoy) ?? [...tasas].sort((a, b) => b.periodo.localeCompare(a.periodo))[0] ?? null;

  return {
    anio: opciones.anio,
    hoyISO: opciones.hoyISO,
    monedaPresentacion: moneda,
    meses,
    pisoVigente: opciones.costosVigentes
      ? pisoVigente(opciones.costosVigentes, {
          monedaPresentacion: moneda,
          tasa: tasaHoy,
          reservaAguinaldoMensual: reservaAguinaldoMensual(
            totalAguinaldoAnual,
            opciones.divisorAguinaldo ?? DIVISOR_AGUINALDO_NEXUS,
          ),
          colchones: opciones.colchones ?? COLCHONES_DEFECTO,
        })
      : null,
    indicadores: {
      egresosTotales,
      facturadoTotal,
      cobradoTotal,
      porCobrarTotal,
      porCobrarVencidoTotal,
      pendienteFacturarTotal: suma((m) => m.pendienteFacturar),
      partnershipTotal: suma((m) => m.partnership),
      partnershipCobradoTotal: suma((m) => m.partnershipCobrado),
      partnershipProyectadoTotal: proyectadoTotal,
      noVentaTotal,
      noVentaCobradoTotal: suma((m) => m.noVentaCobrado),
      ingresosTotales: ingresosTotalesAnio,
      /** Los doce meses. Proyección, NO titular: ver el comentario de `margenAlDia`. */
      margenAnual: round2(ingresosTotalesAnio - egresosTotales),
      ...margen,
      comprometidoPorVenir,
      vendidoTotal: round2([...vendidoPorMes.values()].reduce((n, v) => n + v, 0)),
      ventasConMonto: (opciones.ventas ?? []).length,
      vendidoPorOrigen: [...porOrigen].map(([origen, o]) => ({ origen, ...o })).sort((a, b) => b.monto - a.monto),
      ventasSinMonto: opciones.ventasSinMonto ?? 0,
      // El navegador lo recalcula con las mismas tres sumas (`indicadoresDe`): mismo número.
      cobranza: lecturaDeCobranza({ cobrado: cobradoTotal, porCobrar: porCobrarTotal, vencido: porCobrarVencidoTotal, incobrable: incobrableFacturadoTotal }),
      mesesQueCubren: meses.filter((m) => m.cubreEgresos === true).length,
      mesesConDato: meses.filter((m) => m.facturado > 0 || m.egresos > 0).length,
      mesesEgresoCompleto: meses.filter((m) => m.estado === "COMPLETO").length,
    },
    equilibrio: {
      base: principal.promedio,
      metodo: "PROMEDIO_MENSUAL_TOTAL",
      ventana,
      mesesUsados: principal.mesesUsados,
      mesesExcluidos: principal.mesesExcluidos,
      baseOtraVentana: otra.promedio,
      metas: metasDe(principal.promedio, opciones.colchones ?? COLCHONES_DEFECTO),
      reservaAguinaldoMensual: reservaAguinaldoMensual(
        totalAguinaldoAnual,
        opciones.divisorAguinaldo ?? DIVISOR_AGUINALDO_NEXUS,
      ),
    },
    estructura,
    ingresosPorServicio: [...porServicioAnual.entries()]
      .map(([tipoServicio, g]) => ({
        tipoServicio,
        facturado: g.facturado,
        cobrado: g.cobrado,
        porCobrar: g.porCobrar,
        pctDelFacturado: facturadoTotal === 0 ? 0 : Math.round((g.facturado / facturadoTotal) * 1000) / 10,
      }))
      .sort((a, b) => b.facturado - a.facturado),
    calidad: {
      mesesCompletos: meses.filter((m) => m.estado === "COMPLETO").length,
      mesesParciales: parciales.length,
      avisos,
    },
    fx: {
      tasas,
      periodosSinTasa: [...periodosSinTasa].sort(),
      convertidosConTasaDelDia,
      montosNoConvertidos: noConvertidos,
      convertidos,
    },
    cobranzaPorMoneda: cobranzaPorMoneda(cobranzaNativa),
    porCobrarDeAniosAnteriores: deAniosAnteriores,
    cobradoDeAniosAnteriores,
    ...(Object.keys(incobrableDeAniosAnteriores).length ? { incobrableDeAniosAnteriores } : {}),
    criterios: { partnershipCubreElPiso: cubreElPiso },
    faltantesDeSalario,
  };
}
