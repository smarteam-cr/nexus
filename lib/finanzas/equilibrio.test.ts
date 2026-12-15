/**
 * lib/finanzas/equilibrio.test.ts
 *
 * Los casos que importan no son "sumar doce números": son los bordes donde un cálculo
 * ingenuo produce un número creíble y falso — un piso bajo porque promedió meses a
 * medias, un mes que "cubre egresos" porque la mitad de los costos no estaba cargada,
 * o plata que desaparece del total porque faltaba el tipo de cambio.
 *
 * ÍNDICE
 *   A. periodosDelAnio — el año siempre tiene 12 filas
 *   B. convertir — el FX vive acá y en ningún otro lado
 *   C. armado — sumar sin mentir
 *   D. calidadDelMes — la etiqueta que sostiene todo el reporte
 *   E. promedioMensual — el número que va a leer dirección
 *   F. metasDe — el colchón es editable, no una tasa
 *   G. brechaDe — el signo importa
 *   H. reservaAguinaldoMensual — dos criterios que conviven
 *   H2. pisoVigente — lo que cuesta la operación HOY (el titular del reporte)
 *   I. calcularEquilibrio — composición e invariantes
 *   J. estructura y desglose por servicio
 *   K. el FX no se escapa del módulo (candado estructural)
 *   L. facturado = tiene factura (tipoIngresoDeCobro)
 *   M. el % de cobranza en par, y por moneda nativa
 *   N. una comisión estimada no es una comisión cobrada
 *   O. PARTNERSHIP_CUBRE_EL_PISO: la pregunta abierta, en sus dos valores
 *   P. el hueco de ventas con la tasa de cada mes
 *   Q. la plata que no es venta: a la caja y a nada más
 *   R. el margen a la fecha no cuenta meses con el gasto a medias
 *   S. lo facturado en años anteriores y sin cobrar sigue en la calle; lo cobrado de esas facturas, en su año
 *   T. el piso de hoy son los recurrentes de Nexus, sin la tarjeta del Excel (D8, 2026-10-05)
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  brechaDe,
  calcularEquilibrio,
  calidadDelMes,
  conceptosRecurrentes,
  convertir,
  esPagoDeAguinaldo,
  margenDeMesesCompletos,
  metasDe,
  costosDelPiso,
  PARTNERSHIP_CUBRE_EL_PISO,
  periodosDelAnio,
  pisoVigente,
  promedioMensual,
  reservaAguinaldoMensual,
  sumarPorClienteEnPresentacion,
  tipoIngresoDeCobro,
  type CobroParaImputar,
  type EgresoDeMes,
  type FilaMes,
  type IngresoDeMes,
  type RubroEgreso,
} from "./equilibrio";
import { aplicarEscenario, indicadoresDe } from "@/lib/cobranza/equilibrio-escenario";

const HOY = "2026-08-17";

/** Egreso mínimo, con lo que casi nunca cambia ya puesto. */
const eg = (p: string, rubro: RubroEgreso, concepto: string, monto: number, extra: Partial<EgresoDeMes> = {}): EgresoDeMes => ({
  periodo: p,
  rubro,
  concepto,
  conceptoClave: concepto.toLowerCase(),
  monto,
  moneda: "USD",
  calidad: "MEDIDO",
  ...extra,
});

const ing = (p: string, tipo: IngresoDeMes["tipo"], monto: number, extra: Partial<IngresoDeMes> = {}): IngresoDeMes => ({
  periodo: p,
  tipo,
  monto,
  moneda: "USD",
  tipoServicio: "IMPLEMENTACION",
  ...extra,
});

/** Un año entero con el mismo costo todos los meses: el caso base para comparar. */
function anioParejo(monto: number): EgresoDeMes[] {
  return periodosDelAnio(2026).map((p) => eg(p, "FIJO_OPERACION", "Alquiler", monto));
}

// ── A ───────────────────────────────────────────────────────────────────────────

describe("A · periodosDelAnio", () => {
  it("A1 devuelve los 12 períodos en orden", () => {
    const p = periodosDelAnio(2026);
    expect(p).toHaveLength(12);
    expect(p[0]).toBe("2026-01");
    expect(p[11]).toBe("2026-12");
  });

  it("A2 un año basura devuelve vacío en vez de fabricar fechas", () => {
    expect(periodosDelAnio(0)).toEqual([]);
    expect(periodosDelAnio(99999)).toEqual([]);
    expect(periodosDelAnio(2026.5)).toEqual([]);
  });

  it("A3 un mes sin ningún dato SALE igual, en cero: una fila ausente se lee como «no gastamos»", () => {
    const r = calcularEquilibrio([eg("2026-03", "FIJO_OPERACION", "Alquiler", 100)], [], { anio: 2026, hoyISO: HOY });
    expect(r.meses).toHaveLength(12);
    expect(r.meses[0]!.egresos).toBe(0);
    expect(r.meses[0]!.estado).toBe("PARCIAL");
  });
});

// ── B ───────────────────────────────────────────────────────────────────────────

describe("B · convertir", () => {
  const tasa = { periodo: "2026-01", crcPorUsd: 500, fuente: "BCCR" };

  it("B1 la misma moneda no toca el número y declara que no convirtió", () => {
    expect(convertir(1234.56, "USD", "USD", null)).toEqual({ monto: 1234.56, convertido: false });
  });

  it("B2 CRC→USD divide por la tasa y redondea a centavos", () => {
    expect(convertir(100_000, "CRC", "USD", tasa)).toEqual({ monto: 200, convertido: true });
  });

  it("B3 USD→CRC multiplica", () => {
    expect(convertir(200, "USD", "CRC", tasa)).toEqual({ monto: 100_000, convertido: true });
  });

  it("B4 SIN tasa devuelve null: no se aproxima ni se asume paridad", () => {
    expect(convertir(100_000, "CRC", "USD", null)).toBeNull();
  });

  it("B5 una tasa 0 o negativa se rechaza — dividir por ahí da Infinity y nadie lo ve", () => {
    expect(convertir(100, "CRC", "USD", { ...tasa, crcPorUsd: 0 })).toBeNull();
    expect(convertir(100, "CRC", "USD", { ...tasa, crcPorUsd: -500 })).toBeNull();
    expect(convertir(100, "CRC", "USD", { ...tasa, crcPorUsd: NaN })).toBeNull();
  });
});

// ── C ───────────────────────────────────────────────────────────────────────────

describe("C · armado — sumar sin mentir", () => {
  it("C1 dos conceptos del mismo mes y rubro suman", () => {
    const r = calcularEquilibrio(
      [eg("2026-01", "FIJO_OPERACION", "Alquiler", 200), eg("2026-01", "FIJO_OPERACION", "CCSS", 300)],
      [],
      { anio: 2026, hoyISO: HOY },
    );
    expect(r.meses[0]!.egresosPorRubro.FIJO_OPERACION).toBe(500);
  });

  it("C2 un monto SIN tasa no entra al total y queda listado — no desaparece", () => {
    const r = calcularEquilibrio(
      [eg("2026-01", "FIJO_OPERACION", "Alquiler", 100_000, { moneda: "CRC" }), eg("2026-01", "FIJO_OPERACION", "CCSS", 300)],
      [],
      { anio: 2026, hoyISO: HOY }, // sin tasas
    );
    expect(r.meses[0]!.egresos).toBe(300);
    expect(r.fx.montosNoConvertidos).toHaveLength(1);
    expect(r.fx.periodosSinTasa).toEqual(["2026-01"]);
    expect(r.calidad.avisos.find((a) => a.codigo === "SIN_TIPO_DE_CAMBIO")?.severidad).toBe("ALTA");
  });

  it("C3 con la tasa del mes, el mismo monto SÍ entra convertido", () => {
    const r = calcularEquilibrio([eg("2026-01", "FIJO_OPERACION", "Alquiler", 100_000, { moneda: "CRC" })], [], {
      anio: 2026,
      hoyISO: HOY,
      tasas: [{ periodo: "2026-01", crcPorUsd: 500, fuente: "BCCR" }],
    });
    expect(r.meses[0]!.egresos).toBe(200);
    expect(r.fx.convertidos).toBe(1);
    expect(r.fx.montosNoConvertidos).toEqual([]);
  });

  it("C4 la tasa de enero NO se usa para febrero: cada mes con la suya o ninguna", () => {
    const r = calcularEquilibrio(
      [
        eg("2026-01", "FIJO_OPERACION", "Alquiler", 100_000, { moneda: "CRC" }),
        eg("2026-02", "FIJO_OPERACION", "Alquiler", 100_000, { moneda: "CRC" }),
      ],
      [],
      { anio: 2026, hoyISO: HOY, tasas: [{ periodo: "2026-01", crcPorUsd: 500, fuente: "BCCR" }] },
    );
    expect(r.meses[0]!.egresos).toBe(200);
    expect(r.meses[1]!.egresos).toBe(0);
    expect(r.fx.periodosSinTasa).toEqual(["2026-02"]);
  });

  it("C4b un egreso con tasa fija se convierte con ella, aunque el mes diga ₡500", () => {
    const r = calcularEquilibrio(
      [
        eg("2026-01", "RESERVA_AGUINALDO", "Reserva de aguinaldo", 450_000, { moneda: "CRC", calidad: "ESTIMADO", tasaFija: 450 }),
        eg("2026-01", "FIJO_OPERACION", "Alquiler", 100_000, { moneda: "CRC" }),
      ],
      [],
      { anio: 2026, hoyISO: HOY, tasas: [{ periodo: "2026-01", crcPorUsd: 500, fuente: "BCCR" }] },
    );
    expect(r.meses[0]!.egresosPorRubro.RESERVA_AGUINALDO).toBe(1000);
    // El resto sigue con la tasa del mes.
    expect(r.meses[0]!.egresosPorRubro.FIJO_OPERACION).toBe(200);
  });

  it("C5 un egreso de otro año se ignora en vez de contaminar el reporte", () => {
    const r = calcularEquilibrio([eg("2025-12", "FIJO_OPERACION", "Alquiler", 9999)], [], { anio: 2026, hoyISO: HOY });
    expect(r.indicadores.egresosTotales).toBe(0);
  });
});

// ── D ───────────────────────────────────────────────────────────────────────────

describe("D · calidadDelMes", () => {
  // clave → primer mes en que se espera (la ventana se abre, no se cierra).
  const esperados = new Map<RubroEgreso, Map<string, string>>([
    ["FIJO_OPERACION", new Map([["alquiler", "2026-01"], ["ccss", "2026-01"]])],
    ["PLANILLA", new Map([["planilla", "2026-01"]])],
  ]);
  const RUBROS_ANIO = new Set<RubroEgreso>(["FIJO_OPERACION", "PLANILLA"]);

  it("D1 con todos los conceptos recurrentes presentes, el mes está COMPLETO", () => {
    const presentes = new Map<RubroEgreso, Set<string>>([
      ["FIJO_OPERACION", new Set(["alquiler", "ccss"])],
      ["PLANILLA", new Set(["planilla"])],
    ]);
    expect(calidadDelMes("2026-06", presentes, esperados, RUBROS_ANIO, true)).toEqual({ estado: "COMPLETO", faltantes: [] });
  });

  it("D1b un concepto EXTRA que no se esperaba no rompe nada: el pago anual cae donde cae", () => {
    const presentes = new Map<RubroEgreso, Set<string>>([
      ["FIJO_OPERACION", new Set(["alquiler", "ccss", "hosting-anual"])],
      ["PLANILLA", new Set(["planilla"])],
    ]);
    expect(calidadDelMes("2026-06", presentes, esperados, RUBROS_ANIO, true).estado).toBe("COMPLETO");
  });

  it("D2 si falta un concepto recurrente, es PARCIAL y lo NOMBRA (un conteo no sirve para actuar)", () => {
    const presentes = new Map<RubroEgreso, Set<string>>([
      ["FIJO_OPERACION", new Set(["alquiler"])],
      ["PLANILLA", new Set(["planilla"])],
    ]);
    const r = calidadDelMes("2026-06", presentes, esperados, RUBROS_ANIO, true);
    expect(r.estado).toBe("PARCIAL");
    expect(r.faltantes).toEqual(["ccss"]);
  });

  it("D3 un rubro entero ausente se nombra por el rubro", () => {
    const presentes = new Map<RubroEgreso, Set<string>>([["FIJO_OPERACION", new Set(["alquiler", "ccss"])]]);
    expect(calidadDelMes("2026-06", presentes, esperados, RUBROS_ANIO, true).faltantes).toEqual(["planilla"]);
  });

  it("D4 un mes SIN egresos es PARCIAL, jamás COMPLETO por omisión: no es un mes barato", () => {
    expect(calidadDelMes("2026-06", new Map(), esperados, RUBROS_ANIO, false)).toEqual({
      estado: "PARCIAL",
      faltantes: ["todo el mes"],
    });
  });

  it("D5 enero-marzo sin costos fijos (el bloque oculto del Excel) quedan PARCIALES", () => {
    const egresos = [
      ...periodosDelAnio(2026).map((p) => eg(p, "PLANILLA", "Planilla", 21_004)),
      ...periodosDelAnio(2026).slice(3).map((p) => eg(p, "FIJO_OPERACION", "Alquiler", 2_147)),
    ];
    const r = calcularEquilibrio(egresos, [], { anio: 2026, hoyISO: HOY });
    expect(r.meses.slice(0, 3).every((m) => m.estado === "PARCIAL")).toBe(true);
    expect(r.meses[0]!.faltantes).toEqual(["costos fijos"]);
    expect(r.meses[3]!.estado).toBe("COMPLETO");
  });

  it("D6 un mes posterior a hoy queda marcado futuro aunque traiga datos de plan", () => {
    const r = calcularEquilibrio(anioParejo(1000), [], { anio: 2026, hoyISO: HOY });
    expect(r.meses[7]!.futuro).toBe(false); // agosto: hoy es 2026-08-17
    expect(r.meses[8]!.futuro).toBe(true); // septiembre
  });

  it("D7 EL BUG QUE ENCONTRARON LOS DATOS REALES: un pago anual no vuelve parciales a los otros once", () => {
    // Hostinger se paga una vez, en abril. La primera versión exigía todos los
    // conceptos del año en todos los meses: los doce salían PARCIAL, ninguno entraba
    // al promedio y el punto de equilibrio daba CERO. Coherente e inútil.
    const egresos = [
      ...periodosDelAnio(2026).map((p) => eg(p, "HERRAMIENTA", "HubSpot", 535)),
      eg("2026-04", "HERRAMIENTA", "Hostinger", 371.88),
    ];
    const r = calcularEquilibrio(egresos, [], { anio: 2026, hoyISO: HOY });
    expect(r.meses.every((m) => m.estado === "COMPLETO")).toBe(true);
    expect(r.equilibrio.base).toBeGreaterThan(0);
  });

  it("D8 pero una QUINCENA de planilla que falta sí se ve: aparece en casi todos los meses", () => {
    const egresos = periodosDelAnio(2026).flatMap((p) => [
      eg(p, "PLANILLA", "Planilla 1ª quincena", 5000, { conceptoClave: "planilla-q1" }),
      // Agosto se quedó sin segunda quincena — es el caso real del libro.
      ...(p === "2026-08" ? [] : [eg(p, "PLANILLA", "Planilla 2ª quincena", 5000, { conceptoClave: "planilla-q2" })]),
    ]);
    const r = calcularEquilibrio(egresos, [], { anio: 2026, hoyISO: HOY });
    expect(r.meses[7]!.estado).toBe("PARCIAL");
    expect(r.meses[7]!.faltantes).toEqual(["planilla-q2"]);
    expect(r.meses[0]!.estado).toBe("COMPLETO");
  });
});

describe("D · conceptosRecurrentes", () => {
  it("un concepto de un solo mes NO es recurrente; uno de todos los meses sí", () => {
    const egresos = [
      ...periodosDelAnio(2026).map((p) => eg(p, "HERRAMIENTA", "HubSpot", 535)),
      eg("2026-04", "HERRAMIENTA", "Hostinger", 371.88),
    ];
    const r = conceptosRecurrentes(egresos);
    expect([...r.get("HERRAMIENTA")!.keys()]).toEqual(["hubspot"]);
  });

  it("EL SEGUNDO CASO REAL: una herramienta que arranca en junio se espera DESDE junio", () => {
    // Supabase empezó a cobrarse en junio. Medido contra el año entero da 7/12 y
    // "faltaría" en abril y mayo — meses en que la herramienta no existía, y por eso
    // abril y mayo quedaban fuera del promedio del equilibrio. Medido contra su propia
    // ventana da 7/7 y solo se exige desde junio.
    const egresos = [
      ...periodosDelAnio(2026).map((p) => eg(p, "HERRAMIENTA", "HubSpot", 535)),
      ...periodosDelAnio(2026).slice(5).map((p) => eg(p, "HERRAMIENTA", "Supabase", 25)),
    ];
    const r = conceptosRecurrentes(egresos).get("HERRAMIENTA")!;
    expect(r.get("hubspot")).toBe("2026-01");
    expect(r.get("supabase")).toBe("2026-06");

    // Y el efecto que importa: los doce meses quedan COMPLETOS.
    const rep = calcularEquilibrio(egresos, [], { anio: 2026, hoyISO: HOY });
    expect(rep.meses.every((m) => m.estado === "COMPLETO")).toBe(true);
  });

  it("cada rubro se mide contra SUS propios meses, no contra el año", () => {
    // Los costos fijos solo existen abr-dic (el bloque oculto del Excel). El alquiler
    // está en los 9 y es recurrente, aunque sean 9 de 12 meses del año.
    const egresos = [
      ...periodosDelAnio(2026).map((p) => eg(p, "HERRAMIENTA", "HubSpot", 535)),
      ...periodosDelAnio(2026).slice(3).map((p) => eg(p, "FIJO_OPERACION", "Alquiler", 200)),
    ];
    expect([...conceptosRecurrentes(egresos).get("FIJO_OPERACION")!.keys()]).toEqual(["alquiler"]);
  });

  it("un concepto esporádico dentro de su ventana tampoco se exige", () => {
    // Aparece 2 de 9 meses desde su primer cargo: no hay ninguna regularidad que
    // permita afirmar que "falta" en los otros siete.
    const egresos = [
      ...periodosDelAnio(2026).map((p) => eg(p, "HERRAMIENTA", "HubSpot", 535)),
      eg("2026-04", "HERRAMIENTA", "Extra", 50),
      eg("2026-09", "HERRAMIENTA", "Extra", 50),
    ];
    expect([...conceptosRecurrentes(egresos).get("HERRAMIENTA")!.keys()]).toEqual(["hubspot"]);
  });
});

// ── E ───────────────────────────────────────────────────────────────────────────

describe("E · promedioMensual", () => {
  // Solo los cuatro campos que `promedioMensual` mira. El resto de FilaMes no
  // interviene en la decisión y llenarlo escondería de qué depende el promedio.
  const fila = (periodo: string, egresos: number, estado: "COMPLETO" | "PARCIAL", futuro = false): FilaMes =>
    ({ periodo, egresos, estado, futuro, faltantes: [] }) as unknown as FilaMes;

  it("E1 SOLO_MEDIDOS promedia únicamente los meses completos que ya ocurrieron", () => {
    const r = promedioMensual(
      [fila("2026-01", 100, "COMPLETO"), fila("2026-02", 200, "COMPLETO"), fila("2026-12", 900, "COMPLETO", true)],
      "SOLO_MEDIDOS",
    );
    expect(r.promedio).toBe(150);
    expect(r.mesesUsados).toEqual(["2026-01", "2026-02"]);
  });

  it("E2 INCLUIR_PLANIFICADOS da OTRO número, y por eso las dos ventanas existen", () => {
    const meses = [fila("2026-01", 100, "COMPLETO"), fila("2026-12", 900, "COMPLETO", true)];
    expect(promedioMensual(meses, "SOLO_MEDIDOS").promedio).toBe(100);
    expect(promedioMensual(meses, "INCLUIR_PLANIFICADOS").promedio).toBe(500);
  });

  it("E3 cada mes excluido trae su motivo: cero exclusiones mudas", () => {
    const r = promedioMensual([fila("2026-01", 100, "PARCIAL"), fila("2026-02", 0, "COMPLETO")], "SOLO_MEDIDOS");
    expect(r.mesesExcluidos).toEqual([
      { periodo: "2026-01", motivo: "mes incompleto" },
      { periodo: "2026-02", motivo: "sin egresos registrados" },
    ]);
  });

  it("E4 sin meses elegibles el promedio es 0 pero mesesUsados queda VACÍO — no es un piso de cero", () => {
    const r = promedioMensual([fila("2026-01", 100, "PARCIAL")], "SOLO_MEDIDOS");
    expect(r.promedio).toBe(0);
    expect(r.mesesUsados).toEqual([]);
  });

  it("E5 con un solo mes elegible promedia ese mes y lo declara (n=1 no se disimula)", () => {
    const r = promedioMensual([fila("2026-04", 27_529.94, "COMPLETO")], "SOLO_MEDIDOS");
    expect(r.promedio).toBe(27_529.94);
    expect(r.mesesUsados).toHaveLength(1);
  });
});

// ── F, G, H ─────────────────────────────────────────────────────────────────────

describe("F · metasDe", () => {
  it("F1 +10% y +15% sobre el piso, redondeados a centavos", () => {
    expect(metasDe(26_968.71)).toEqual([
      { colchonPct: 10, monto: 29_665.58, etiqueta: "piso +10%" },
      { colchonPct: 15, monto: 31_014.02, etiqueta: "piso +15%" },
    ]);
  });

  it("F2 un colchón 0 devuelve el piso tal cual", () => {
    expect(metasDe(1000, [0])).toEqual([{ colchonPct: 0, monto: 1000, etiqueta: "el piso" }]);
  });

  it("F3 un colchón negativo se descarta en vez de producir una meta BAJO el piso", () => {
    expect(metasDe(1000, [-10, 20])).toEqual([{ colchonPct: 20, monto: 1200, etiqueta: "piso +20%" }]);
  });
});

describe("G · brechaDe", () => {
  it("G1 ingresos por encima: brecha positiva y cubre", () => {
    expect(brechaDe(55_096, 24_409.63)).toEqual({ brecha: 30_686.37, cubre: true, pctCobertura: 225.7 });
  });

  it("G2 ingresos por debajo: la brecha se muestra NEGATIVA, sin Math.abs", () => {
    const r = brechaDe(18_928.66, 27_529.94);
    expect(r.brecha).toBe(-8601.28);
    expect(r.cubre).toBe(false);
  });

  it("G3 egresos en cero: pctCobertura null, nunca Infinity", () => {
    expect(brechaDe(100, 0).pctCobertura).toBeNull();
  });
});

describe("H · reservaAguinaldoMensual", () => {
  it("H1 total/12 es la regla de Nexus", () => {
    expect(reservaAguinaldoMensual(16_027.67)).toBe(1335.64);
  });

  it("H2 el divisor 10 del Excel da OTRO número, y los dos son defendibles", () => {
    expect(reservaAguinaldoMensual(16_027.67, 10)).toBe(1602.77);
  });

  it("H3 un divisor inválido devuelve 0 en vez de Infinity", () => {
    expect(reservaAguinaldoMensual(1000, 0)).toBe(0);
  });
});

// ── H2 · pisoVigente ────────────────────────────────────────────────────────────

describe("H2 · pisoVigente — lo que cuesta la operación HOY", () => {
  const cv = (rubro: RubroEgreso, concepto: string, monto: number, moneda: "CRC" | "USD" = "USD") => ({
    rubro,
    concepto,
    monto,
    moneda,
  });
  const TASA = { periodo: "2026-08", crcPorUsd: 500, fuente: "Excel" };

  it("suma los costos vigentes por rubro, sin promediar nada", () => {
    const r = pisoVigente(
      [cv("PLANILLA", "Marco", 2400), cv("PLANILLA", "Elías", 3000), cv("HERRAMIENTA", "HubSpot", 535)],
      { monedaPresentacion: "USD", tasa: TASA },
    );
    expect(r.porRubro.PLANILLA).toBe(5400);
    expect(r.porRubro.HERRAMIENTA).toBe(535);
    expect(r.base).toBe(5935);
    expect(r.cuantos).toBe(3);
  });

  it("convierte los colones con la tasa del mes en curso", () => {
    const r = pisoVigente([cv("PLANILLA", "Marco", 1_200_000, "CRC")], {
      monedaPresentacion: "USD",
      tasa: TASA,
    });
    expect(r.base).toBe(2400);
  });

  it("SIN tasa, lo que está en colones queda fuera del piso y se lista", () => {
    // Un piso inflado por una conversión inventada es peor que uno que declara lo que
    // le falta: con el primero alguien decide, con el segundo alguien pregunta.
    const r = pisoVigente([cv("PLANILLA", "Marco", 1_200_000, "CRC"), cv("PLANILLA", "Andrés", 2500)], {
      monedaPresentacion: "USD",
      tasa: null,
    });
    expect(r.base).toBe(2500);
    expect(r.noConvertidos).toEqual([{ concepto: "Marco", moneda: "CRC", monto: 1_200_000, rubro: "PLANILLA" }]);
    expect(r.cuantos).toBe(1);
  });

  it("la reserva de aguinaldo entra aparte: es un devengo, no un costo dado de alta", () => {
    const r = pisoVigente([cv("PLANILLA", "Marco", 2400)], {
      monedaPresentacion: "USD",
      tasa: TASA,
      reservaAguinaldoMensual: 1261.85,
    });
    expect(r.porRubro.RESERVA_AGUINALDO).toBe(1261.85);
    expect(r.base).toBe(3661.85);
    // No cuenta como "costo vigente": nadie la dio de alta.
    expect(r.cuantos).toBe(1);
  });

  it("sin costos el piso es 0 y lo dice, en vez de fingir un número", () => {
    const r = pisoVigente([], { monedaPresentacion: "USD", tasa: TASA });
    expect(r.base).toBe(0);
    expect(r.cuantos).toBe(0);
  });

  it("EL CASO REAL de agosto 2026: 13 salarios dan un piso distinto al promedio histórico", () => {
    // El promedio de los meses medidos daba $22.967 porque el libro de pagos tenía 12
    // personas; la nómina real son 13 y cuesta $22.668 solo de planilla. Medir el piso
    // sobre el pasado dejaba $11.000/mes afuera antes de corregir la nómina.
    const r = pisoVigente(
      [
        cv("PLANILLA", "planilla completa", 12_500),
        cv("PLANILLA", "planilla en colones", 5_084_000, "CRC"),
        cv("FIJO_OPERACION", "fijos", 2111.33),
        cv("HERRAMIENTA", "herramientas", 1708.6),
        cv("TARJETA", "tarjeta", 130.6),
      ],
      { monedaPresentacion: "USD", tasa: TASA, reservaAguinaldoMensual: 1261.85 },
    );
    expect(r.porRubro.PLANILLA).toBe(22_668);
    expect(r.base).toBe(27_880.38);
    expect(r.metas.map((m) => m.monto)).toEqual([30_668.42, 32_062.44]);
  });
});

// ── I ───────────────────────────────────────────────────────────────────────────

describe("I · calcularEquilibrio — composición e invariantes", () => {
  it("I1 la suma de los rubros de un mes es igual al egreso del mes", () => {
    const r = calcularEquilibrio(
      [eg("2026-01", "PLANILLA", "Planilla", 21_004), eg("2026-01", "HERRAMIENTA", "HubSpot", 535)],
      [],
      { anio: 2026, hoyISO: HOY },
    );
    const m = r.meses[0]!;
    const suma = Object.values(m.egresosPorRubro).reduce((a, b) => a + b, 0);
    expect(suma).toBe(m.egresos);
  });

  it("I2 la suma de los 12 meses es igual al total del año", () => {
    const r = calcularEquilibrio(anioParejo(1000), [], { anio: 2026, hoyISO: HOY });
    expect(r.indicadores.egresosTotales).toBe(12_000);
  });

  it("I3 EL CASO DEL REPORTE ORIGINAL: enero cierra exactamente como el prototipo", () => {
    // Del reporte que se está replicando: cobrado 31.595 + facturado sin cobrar 23.501
    // = 55.096 de ingresos; egresos 24.409,63; brecha 30.686,37.
    const r = calcularEquilibrio(
      [eg("2026-01", "PLANILLA", "Planilla", 21_004), eg("2026-01", "HERRAMIENTA", "Tools", 1802.86), eg("2026-01", "RESERVA_AGUINALDO", "Reserva", 1602.77)],
      [ing("2026-01", "COBRADO", 31_595), ing("2026-01", "POR_COBRAR", 23_501)],
      { anio: 2026, hoyISO: HOY },
    );
    const m = r.meses[0]!;
    expect(m.egresos).toBe(24_409.63);
    expect(m.facturado).toBe(55_096);
    expect(m.ingresosTotales).toBe(55_096);
    expect(m.brecha).toBe(30_686.37);
  });

  it("I4 la brecha se mide contra los EGRESOS del mes, no contra el piso", () => {
    // Abril del prototipo: ingresos 18.928,66 · egresos 27.529,94 · brecha −8.601,28.
    // Contra un piso de 26.968,71 daría −8.040,05, que es otro número y otra historia.
    const r = calcularEquilibrio(
      [eg("2026-04", "PLANILLA", "Planilla", 27_529.94)],
      [ing("2026-04", "COBRADO", 16_098.66), ing("2026-04", "POR_COBRAR", 2830)],
      { anio: 2026, hoyISO: HOY },
    );
    expect(r.meses[3]!.brecha).toBe(-8601.28);
  });

  it("I5 el partnership CONFIRMADO suma a los ingresos aunque todavía no se haya cobrado", () => {
    // Con la bandera en true (los aliados cubren el piso): lo que mide es que lo CONFIRMADO cuente, no el criterio.
    const r = calcularEquilibrio([], [ing("2026-11", "COMISION_PARTNER", 53_849.25, { tipoServicio: null, cobrada: false })], {
      anio: 2026,
      hoyISO: HOY,
      partnershipCubreElPiso: true,
    });
    const m = r.meses[10]!;
    expect(m.partnership).toBe(53_849.25);
    expect(m.partnershipCobrado).toBe(0);
    expect(m.ingresosTotales).toBe(53_849.25);
  });

  it("I6 lo PROGRAMADO (sin facturar) NO es ingreso: es backlog y va aparte", () => {
    const r = calcularEquilibrio([], [ing("2026-09", "PROGRAMADO", 17_847)], { anio: 2026, hoyISO: HOY });
    expect(r.meses[8]!.ingresosTotales).toBe(0);
    expect(r.meses[8]!.pendienteFacturar).toBe(17_847);
    expect(r.indicadores.pendienteFacturarTotal).toBe(17_847);
  });

  it("I7 un mes PARCIAL no afirma que cubre egresos: la respuesta es null", () => {
    const egresos = [
      ...periodosDelAnio(2026).map((p) => eg(p, "PLANILLA", "Planilla", 1000)),
      eg("2026-02", "FIJO_OPERACION", "Alquiler", 500),
    ];
    const r = calcularEquilibrio(egresos, [ing("2026-01", "COBRADO", 99_999)], { anio: 2026, hoyISO: HOY });
    expect(r.meses[0]!.estado).toBe("PARCIAL");
    expect(r.meses[0]!.cubreEgresos).toBeNull();
    expect(r.meses[1]!.cubreEgresos).toBe(false);
  });

  it("I8 sin ningún dato devuelve un reporte válido, no NaN ni una excepción", () => {
    const r = calcularEquilibrio([], [], { anio: 2026, hoyISO: HOY });
    expect(r.meses).toHaveLength(12);
    expect(r.indicadores.egresosTotales).toBe(0);
    expect(r.indicadores.cobranza).toEqual({ sobreFacturado: null, sobreExigible: null, enPlazo: 0 });
    expect(r.equilibrio.base).toBe(0);
    expect(r.calidad.avisos.some((a) => a.codigo === "SIN_MESES_ELEGIBLES")).toBe(true);
  });

  it("I9 avisa del solape tarjeta/herramientas cuando conviven en un mes", () => {
    const r = calcularEquilibrio(
      [eg("2026-05", "TARJETA", "Visa", 130.6), eg("2026-05", "HERRAMIENTA", "HubSpot", 535)],
      [],
      { anio: 2026, hoyISO: HOY },
    );
    const aviso = r.calidad.avisos.find((a) => a.codigo === "TARJETA_SOLAPA_HERRAMIENTAS");
    expect(aviso?.severidad).toBe("ALTA");
    expect(aviso?.periodos).toEqual(["2026-05"]);
  });

  it("I10 hoyISO entra por parámetro: mismo input y distinto hoy da resultados distintos y deterministas", () => {
    const egresos = anioParejo(1000);
    const enMayo = calcularEquilibrio(egresos, [], { anio: 2026, hoyISO: "2026-05-15" });
    const enDiciembre = calcularEquilibrio(egresos, [], { anio: 2026, hoyISO: "2026-12-31" });
    expect(enMayo.equilibrio.mesesUsados).toHaveLength(5);
    expect(enDiciembre.equilibrio.mesesUsados).toHaveLength(12);
    // Determinismo: dos corridas idénticas dan exactamente lo mismo.
    expect(calcularEquilibrio(egresos, [], { anio: 2026, hoyISO: "2026-05-15" })).toEqual(enMayo);
  });

  it("I11 las dos ventanas viajan juntas para poder compararlas", () => {
    const r = calcularEquilibrio(anioParejo(1000), [], { anio: 2026, hoyISO: HOY });
    expect(r.equilibrio.ventana).toBe("SOLO_MEDIDOS");
    expect(r.equilibrio.base).toBe(1000);
    expect(r.equilibrio.baseOtraVentana).toBe(1000);
    expect(r.equilibrio.mesesUsados).toHaveLength(8); // ene..ago
    expect(r.equilibrio.mesesExcluidos).toHaveLength(4); // sep..dic, futuros
    expect(r.equilibrio.mesesExcluidos[0]!.motivo).toContain("todavía no ocurre");
  });

  it("I12 el margen del año es ingresos totales menos egresos", () => {
    const r = calcularEquilibrio(anioParejo(1000), [ing("2026-01", "COBRADO", 20_000)], { anio: 2026, hoyISO: HOY });
    expect(r.indicadores.ingresosTotales).toBe(20_000);
    expect(r.indicadores.margenAnual).toBe(8000);
  });
});

// ── J ───────────────────────────────────────────────────────────────────────────

describe("J · estructura y desglose", () => {
  it("J1 los porcentajes de la estructura suman 100", () => {
    const r = calcularEquilibrio(
      [
        eg("2026-01", "PLANILLA", "Planilla", 21_004),
        eg("2026-01", "FIJO_OPERACION", "Fijos", 2353),
        eg("2026-01", "HERRAMIENTA", "Tools", 1878),
        eg("2026-01", "RESERVA_AGUINALDO", "Reserva", 1603),
        eg("2026-01", "TARJETA", "Visa", 131),
      ],
      [],
      { anio: 2026, hoyISO: HOY },
    );
    const suma = r.estructura.reduce((n, e) => n + e.pctDelTotal, 0);
    expect(suma).toBeCloseTo(100, 1);
    expect(r.estructura.find((e) => e.rubro === "PLANILLA")!.pctDelTotal).toBeCloseTo(77.9, 1);
  });

  it("J2 un rubro sin datos aparece en cero, no desaparece de la estructura", () => {
    const r = calcularEquilibrio([eg("2026-01", "PLANILLA", "Planilla", 1000)], [], { anio: 2026, hoyISO: HOY });
    // Siete desde el 2026-10-17: se sumaron LICENCIA y FINANCIERO (lib/finanzas/licencias.ts, gastos-financieros.ts).
    expect(r.estructura).toHaveLength(7);
    expect(r.estructura.find((e) => e.rubro === "TARJETA")).toMatchObject({ montoAnual: 0, pctDelTotal: 0 });
  });

  it("J3 un rubro con calidades mezcladas se declara MIXTO en vez de elegir una", () => {
    const r = calcularEquilibrio(
      [
        eg("2026-01", "FIJO_OPERACION", "Alquiler", 200),
        eg("2026-11", "FIJO_OPERACION", "Alquiler", 200, { calidad: "PLANIFICADO" }),
      ],
      [],
      { anio: 2026, hoyISO: HOY },
    );
    expect(r.estructura.find((e) => e.rubro === "FIJO_OPERACION")!.calidad).toBe("MIXTO");
  });

  it("J4 el desglose agrupa por tipo de servicio y ordena por facturado", () => {
    const r = calcularEquilibrio(
      [],
      [
        ing("2026-01", "COBRADO", 100, { tipoServicio: "WEB" }),
        ing("2026-01", "COBRADO", 900, { tipoServicio: "IMPLEMENTACION" }),
        ing("2026-02", "POR_COBRAR", 500, { tipoServicio: "WEB" }),
      ],
      { anio: 2026, hoyISO: HOY },
    );
    expect(r.ingresosPorServicio.map((s) => s.tipoServicio)).toEqual(["IMPLEMENTACION", "WEB"]);
    expect(r.ingresosPorServicio[1]).toMatchObject({ facturado: 600, cobrado: 100, porCobrar: 500 });
  });

  it("J5 un ingreso sin servicio cae en OTRO, no se reparte entre los servicios reales", () => {
    const r = calcularEquilibrio([], [ing("2026-01", "COBRADO", 300, { tipoServicio: null })], { anio: 2026, hoyISO: HOY });
    expect(r.ingresosPorServicio).toEqual([
      { tipoServicio: "OTRO", facturado: 300, cobrado: 300, porCobrar: 0, pctDelFacturado: 100 },
    ]);
  });

  it("J6 la comisión de partner NO entra al desglose por servicio: no sale de un servicio", () => {
    const r = calcularEquilibrio([], [ing("2026-02", "COMISION_PARTNER", 41_553.36, { tipoServicio: null, cobrada: true })], {
      anio: 2026,
      hoyISO: HOY,
    });
    expect(r.ingresosPorServicio).toEqual([]);
    expect(r.indicadores.partnershipTotal).toBe(41_553.36);
    expect(r.indicadores.partnershipCobradoTotal).toBe(41_553.36);
  });
});

// ── K ───────────────────────────────────────────────────────────────────────────

/**
 * El candado de la doctrina.
 *
 * La licencia para convertir monedas es de ESTE archivo y de nadie más: la base guarda
 * en moneda nativa y los motores nunca convierten (DECISIONS §El reporte anual de
 * equilibrio). Un comentario que lo diga envejece; este test no. El día que alguien
 * necesite el tipo de cambio dentro de un motor, este caso se pone rojo y obliga a
 * pasar por la decisión en vez de deslizarla en un PR.
 */
describe("K · el FX no se escapa de acá", () => {
  const MOTORES = [
    "lib/cobranza/engine.ts",
    "lib/cobranza/tarjetas.ts",
    "lib/cobranza/comisiones.ts",
    "lib/cobranza/partners.ts",
    "lib/cobranza/planilla.ts",
    "lib/cobranza/antiguedad.ts",
    "lib/finanzas/aguinaldo.ts",
  ];

  /** Sin comentarios ni strings: mencionar la regla no puede contar como violarla. */
  const soloCodigo = (src: string) =>
    src
      .replace(/\/\*[\s\S]*?\*\//g, " ")
      .replace(/\/\/[^\n]*/g, " ")
      .replace(/"(?:[^"\\]|\\.)*"/g, '""')
      .replace(/'(?:[^'\\]|\\.)*'/g, "''")
      .replace(/`(?:[^`\\]|\\.)*`/g, "``");

  for (const ruta of MOTORES) {
    it(`K · ${ruta} no convierte moneda ni importa el reporte`, () => {
      const codigo = soloCodigo(readFileSync(ruta, "utf8"));
      expect(codigo).not.toMatch(/crcPorUsd/);
      expect(codigo).not.toMatch(/tipoCambio|TipoCambioMes/);
      expect(codigo).not.toMatch(/from\s+["'][^"']*finanzas\/equilibrio["']/);
    });
  }
});

// ── L ───────────────────────────────────────────────────────────────────────────

describe("L · facturado = tiene factura (tipoIngresoDeCobro)", () => {
  const cobro = (extra: Partial<CobroParaImputar>): CobroParaImputar => ({
    estado: "PROGRAMADO",
    periodo: "2026-06",
    fechaProgramadaISO: "2026-06-15",
    fechaEmisionISO: null,
    fechaCobroISO: null,
    ...extra,
  });

  it("L1 ALMOTEC: tres cuotas en PROGRAMADO emitidas el 19-ago dan 6.900 facturados en AGOSTO", () => {
    // Antes figuraban como «pendiente de facturar» en jun, jul y ago mientras Cobranza las
    // mostraba vencidas: dos pantallas contradiciéndose sobre el mismo cliente.
    const imputadas = ["2026-06", "2026-07", "2026-08"].map((p) =>
      tipoIngresoDeCobro(cobro({ periodo: p, fechaProgramadaISO: `${p}-15`, fechaEmisionISO: "2026-08-19" }), "2026-09-13"),
    );
    expect(imputadas.map((t) => `${t.tipo} ${t.periodo}`)).toEqual([
      "POR_COBRAR 2026-08",
      "POR_COBRAR 2026-08",
      "POR_COBRAR 2026-08",
    ]);
    const r = calcularEquilibrio(
      [],
      imputadas.map((t) => ing(t.periodo, t.tipo, 2300, { enPlazo: t.enPlazo })),
      { anio: 2026, hoyISO: "2026-09-13" },
    );
    expect(r.meses[7]!.facturado).toBe(6900);
    // 19-ago + 15 días de crédito = 3-sep: al 13-sep ya está vencida.
    expect(r.meses[7]!.porCobrarVencido).toBe(6900);
    expect(r.indicadores.pendienteFacturarTotal).toBe(0);
  });

  it("L2 un POR_COBRAR sin factura NO es facturado: es backlog en su período (I6 sigue en pie)", () => {
    expect(tipoIngresoDeCobro(cobro({ estado: "POR_COBRAR", periodo: "2026-09" }), "2026-09-13")).toEqual({
      tipo: "PROGRAMADO",
      periodo: "2026-09",
      enPlazo: false,
      sinFechaDeCobro: false,
    });
  });

  it("L3 lo cobrado va al mes en que entró la plata; sin fecha de cobro, a su período y queda marcado", () => {
    expect(tipoIngresoDeCobro(cobro({ estado: "COBRADO", fechaCobroISO: "2026-07-02" }), HOY)).toMatchObject({
      tipo: "COBRADO",
      periodo: "2026-07",
      sinFechaDeCobro: false,
    });
    expect(tipoIngresoDeCobro(cobro({ estado: "COBRADO" }), HOY)).toMatchObject({
      tipo: "COBRADO",
      periodo: "2026-06",
      sinFechaDeCobro: true,
    });
  });

  it("L4 una factura con el crédito consumido y promesa de pago vigente cuenta como VENCIDA", () => {
    // Emitida el 20-ago, prometió pagar el 15-sep. La promesa es una marca, no un descuento.
    const conPromesa = {
      ...cobro({ estado: "POR_COBRAR", periodo: "2026-08", fechaEmisionISO: "2026-08-20" }),
      promesaPagoISO: "2026-09-15",
    };
    expect(tipoIngresoDeCobro(conPromesa, "2026-09-12").enPlazo).toBe(false);
    // La misma factura, antes de que corra el crédito, sí está en plazo.
    expect(tipoIngresoDeCobro(conPromesa, "2026-09-01").enPlazo).toBe(true);
  });

  it("L5 el plazo es el crédito de la CUENTA, no el estándar", () => {
    const c = cobro({ estado: "POR_COBRAR", fechaEmisionISO: "2026-08-20", creditoDias: 30 });
    expect(tipoIngresoDeCobro(c, "2026-09-12").enPlazo).toBe(true);
  });
});

// ── M ───────────────────────────────────────────────────────────────────────────

describe("M · el % de cobranza en par", () => {
  it("M1 lo que está en plazo cuenta en lo facturado y NO en lo exigible", () => {
    const r = calcularEquilibrio(
      [],
      [
        ing("2026-08", "COBRADO", 8000),
        ing("2026-08", "POR_COBRAR", 1000, { enPlazo: false }),
        ing("2026-09", "POR_COBRAR", 1000, { enPlazo: true }),
      ],
      { anio: 2026, hoyISO: "2026-09-13" },
    );
    expect(r.indicadores.cobranza).toEqual({ sobreFacturado: 0.8, sobreExigible: 0.889, enPlazo: 1000 });
    expect(r.indicadores.porCobrarVencidoTotal).toBe(1000);
  });

  it("M2 una factura sin la marca de plazo se trata como exigible: no se afirma lo que no se midió", () => {
    const r = calcularEquilibrio([], [ing("2026-08", "COBRADO", 900), ing("2026-08", "POR_COBRAR", 100)], {
      anio: 2026,
      hoyISO: "2026-09-13",
    });
    expect(r.indicadores.cobranza.sobreExigible).toBe(0.9);
  });

  it("M3 la apertura es por moneda NATIVA: los colones no se convierten y se ven aunque falte la tasa", () => {
    // Los colones del libro de Alex: 49,50 % sobre lo facturado, y casi todo lo pendiente eran
    // tres facturas emitidas dos días antes.
    const r = calcularEquilibrio(
      [],
      [
        ing("2026-08", "COBRADO", 100),
        ing("2026-08", "COBRADO", 39_130_000, { moneda: "CRC" }),
        ing("2026-09", "POR_COBRAR", 39_124_837, { moneda: "CRC", enPlazo: true }),
        ing("2026-08", "POR_COBRAR", 796_156, { moneda: "CRC" }),
      ],
      { anio: 2026, hoyISO: "2026-09-13" },
    );
    expect(r.cobranzaPorMoneda.CRC).toMatchObject({ sobreFacturado: 0.495, sobreExigible: 0.98 });
    expect(r.cobranzaPorMoneda.USD).toMatchObject({ cobrado: 100, sobreFacturado: 1, sobreExigible: 1 });
    // Sin tasa, en el total en dólares solo están los dólares.
    expect(r.indicadores.cobradoTotal).toBe(100);
  });
});

// ── N ───────────────────────────────────────────────────────────────────────────

describe("N · una comisión estimada no es una comisión cobrada", () => {
  const comision = (p: string, monto: number, extra: Partial<IngresoDeMes>) =>
    ing(p, "COMISION_PARTNER", monto, { tipoServicio: null, ...extra });

  it("N1 EL CASO REAL: los US$51.000 estimados de agosto no suman a ingresos, brecha ni margen", () => {
    const r = calcularEquilibrio(
      anioParejo(1000),
      [
        comision("2026-05", 45_921.72, { cobrada: true }),
        comision("2026-08", 51_000, { cobrada: false, esProyeccion: true }),
      ],
      // Con la bandera en true: lo que mide es que la ESTIMADA no cuente con ningún criterio (O prueba los dos).
      { anio: 2026, hoyISO: "2026-09-13", partnershipCubreElPiso: true },
    );
    const ago = r.meses[7]!;
    expect(ago.partnership).toBe(0);
    expect(ago.partnershipProyectado).toBe(51_000);
    expect(ago.ingresosTotales).toBe(0);
    expect(ago.brecha).toBe(-1000);
    expect(ago.cubreEgresos).toBe(false);
    expect(r.indicadores.partnershipTotal).toBe(45_921.72);
    expect(r.indicadores.partnershipProyectadoTotal).toBe(51_000);
    // Nueve meses ocurridos a 1.000 de egreso contra la única comisión que entró.
    expect(r.indicadores.margenAlDia).toBe(36_921.72);
    expect(r.calidad.avisos.find((a) => a.codigo === "COMISIONES_ESTIMADAS")?.periodos).toEqual(["2026-08"]);
  });

  it("N2 si ya se cobró, la marca de estimación no la saca: alguien la confirmó", () => {
    const r = calcularEquilibrio([], [comision("2026-05", 500, { cobrada: true, esProyeccion: true })], {
      anio: 2026,
      hoyISO: HOY,
    });
    expect(r.meses[4]!.partnership).toBe(500);
    expect(r.meses[4]!.partnershipProyectado).toBe(0);
  });
});

// ── O ───────────────────────────────────────────────────────────────────────────

describe("O · PARTNERSHIP_CUBRE_EL_PISO", () => {
  it("O1 CENTINELA: la bandera del código dice lo mismo que DECISIONS", () => {
    // La pregunta es de Marco y Claudia. Mover la bandera sin escribir la decisión es contestarla
    // en silencio, que es exactamente cómo nació (H12).
    const decisiones = readFileSync("docs/DECISIONS.md", "utf8");
    const declarada = decisiones.match(/`PARTNERSHIP_CUBRE_EL_PISO = (true|false)`/);
    expect(declarada, "DECISIONS §El reporte anual de equilibrio tiene que declarar la bandera").not.toBeNull();
    expect(declarada?.[1] === "true").toBe(PARTNERSHIP_CUBRE_EL_PISO);
  });

  describe.each([true, false])("con la bandera en %s", (cubre) => {
    const reporte = () =>
      calcularEquilibrio(
        anioParejo(30_000),
        [
          ing("2026-05", "COBRADO", 15_290.33),
          ing("2026-05", "COMISION_PARTNER", 48_770.97, { tipoServicio: null, cobrada: true }),
          ing("2026-08", "COMISION_PARTNER", 51_000, { tipoServicio: null, cobrada: false, esProyeccion: true }),
        ],
        { anio: 2026, hoyISO: "2026-09-13", partnershipCubreElPiso: cubre },
      );

    it("la comisión confirmada suma a los ingresos solo si la bandera lo dice, y se muestra igual", () => {
      const r = reporte();
      const mayo = r.meses[4]!;
      expect(mayo.partnership).toBe(48_770.97);
      expect(mayo.partnershipEnIngresos).toBe(cubre ? 48_770.97 : 0);
      expect(mayo.ingresosTotales).toBe(cubre ? 64_061.3 : 15_290.33);
      expect(mayo.cubreEgresos).toBe(cubre);
      expect(r.criterios.partnershipCubreElPiso).toBe(cubre);
      expect(r.calidad.avisos.some((a) => a.codigo === "PARTNERSHIP_NO_CUBRE_EL_PISO")).toBe(!cubre);
    });

    it("la estimación no suma con ningún valor", () => {
      expect(reporte().meses[7]!.ingresosTotales).toBe(0);
    });

    it("la caja no depende de la bandera: la comisión cobrada entró igual", () => {
      expect(reporte().indicadores.partnershipCobradoTotal).toBe(48_770.97);
    });
  });
});

// ── P ───────────────────────────────────────────────────────────────────────────

describe("P · sumarPorClienteEnPresentacion — el hueco de ventas con la tasa de cada mes", () => {
  const tasas = [
    { periodo: "2026-03", crcPorUsd: 490, fuente: "prueba" },
    { periodo: "2026-08", crcPorUsd: 455, fuente: "prueba" },
  ];

  it("P1 cada mes con SU tasa: 490 en marzo y 455 en agosto", () => {
    const r = sumarPorClienteEnPresentacion(
      [
        { clave: "c1", tipo: "COBRADO", periodo: "2026-03", monto: 490_000, moneda: "CRC", concepto: "Cliente" },
        { clave: "c1", tipo: "POR_COBRAR", periodo: "2026-08", monto: 455_000, moneda: "CRC", concepto: "Cliente" },
      ],
      { monedaPresentacion: "USD", tasas },
    );
    expect(r.facturado.get("c1")).toBe(2000);
    expect(r.cobrado.get("c1")).toBe(1000);
  });

  it("P2 colones SIN tasa no suman: se listan (antes entraban crudos a una suma con «$»)", () => {
    const r = sumarPorClienteEnPresentacion(
      [{ clave: "c1", tipo: "POR_COBRAR", periodo: "2026-10", monto: 704_563, moneda: "CRC", concepto: "Judesur" }],
      { monedaPresentacion: "USD", tasas },
    );
    expect(r.facturado.has("c1")).toBe(false);
    expect(r.noConvertidos).toEqual([{ periodo: "2026-10", moneda: "CRC", monto: 704_563, concepto: "Judesur" }]);
  });

  it("P3 un PROGRAMADO con factura respalda la venta; uno sin factura, no", () => {
    const base: CobroParaImputar = {
      estado: "PROGRAMADO",
      periodo: "2026-06",
      fechaProgramadaISO: "2026-06-15",
      fechaEmisionISO: "2026-08-19",
      fechaCobroISO: null,
    };
    const conFactura = tipoIngresoDeCobro(base, "2026-09-13");
    const sinFactura = tipoIngresoDeCobro({ ...base, fechaEmisionISO: null }, "2026-09-13");
    const r = sumarPorClienteEnPresentacion(
      [
        { clave: "almotec", tipo: conFactura.tipo, periodo: conFactura.periodo, monto: 2300, moneda: "USD", concepto: "ALMOTEC" },
        { clave: "bluesat", tipo: sinFactura.tipo, periodo: sinFactura.periodo, monto: 475, moneda: "USD", concepto: "BLUESAT" },
      ],
      { monedaPresentacion: "USD", tasas: [] },
    );
    expect(r.facturado.get("almotec")).toBe(2300);
    expect(r.facturado.has("bluesat")).toBe(false);
  });
});

// ── Q ───────────────────────────────────────────────────────────────────────────

describe("Q · la plata que no es venta: a la caja y a nada más", () => {
  const noVenta = (p: string, monto: number, extra: Partial<IngresoDeMes> = {}) =>
    ing(p, "NO_VENTA", monto, { tipoServicio: null, cobrada: true, ...extra });

  it("Q1 no entra a lo facturado, a los ingresos, a la brecha ni a «cubre egresos»", () => {
    // Un mes que no cubre con lo que se vendió no pasa a cubrir por un fondo de marketing.
    const r = calcularEquilibrio(anioParejo(3000), [ing("2026-07", "COBRADO", 2000), noVenta("2026-07", 5_346.91)], {
      anio: 2026,
      hoyISO: "2026-09-13",
    });
    const jul = r.meses[6]!;
    expect(jul.facturado).toBe(2000);
    expect(jul.ingresosTotales).toBe(2000);
    expect(jul.brecha).toBe(-1000);
    expect(jul.cubreEgresos).toBe(false);
    expect(jul.noVenta).toBe(5_346.91);
    expect(r.indicadores.facturadoTotal).toBe(2000);
    expect(r.indicadores.margenAlDia).toBe(2000 - 9 * 3000);
  });

  it("Q2 no toca el % de cobranza, ni el total ni por moneda", () => {
    const r = calcularEquilibrio([], [ing("2026-07", "POR_COBRAR", 1000), noVenta("2026-07", 700)], {
      anio: 2026,
      hoyISO: HOY,
    });
    expect(r.indicadores.cobranza.sobreFacturado).toBe(0);
    expect(Object.keys(r.cobranzaPorMoneda)).toEqual(["USD"]);
    expect(r.cobranzaPorMoneda.USD).toEqual(
      calcularEquilibrio([], [ing("2026-07", "POR_COBRAR", 1000)], { anio: 2026, hoyISO: HOY }).cobranzaPorMoneda.USD,
    );
  });

  it("Q3 la caja cuenta solo lo que ya entró", () => {
    const r = calcularEquilibrio([], [noVenta("2026-07", 500), noVenta("2026-11", 300, { cobrada: false })], {
      anio: 2026,
      hoyISO: HOY,
    });
    expect(r.indicadores.noVentaTotal).toBe(800);
    expect(r.indicadores.noVentaCobradoTotal).toBe(500);
    // Tampoco se cuela en lo «comprometido por venir», que es ingreso fechado.
    expect(r.indicadores.comprometidoPorVenir).toBe(0);
  });

  it("Q4 colones sin tasa no se suman: se listan con su nombre", () => {
    const r = calcularEquilibrio([], [noVenta("2026-07", 1_000_000, { moneda: "CRC" })], { anio: 2026, hoyISO: HOY });
    expect(r.indicadores.noVentaTotal).toBe(0);
    expect(r.fx.montosNoConvertidos).toEqual([
      { periodo: "2026-07", moneda: "CRC", monto: 1_000_000, concepto: "ingreso que no es venta" },
    ]);
  });

  it("Q5 simular en el navegador tampoco la suma: la fila la trae fuera de `ingresosTotales`", () => {
    const r = calcularEquilibrio(anioParejo(1000), [noVenta("2026-03", 9_999)], { anio: 2026, hoyISO: HOY });
    const efectivos = aplicarEscenario(r.meses, { "2026-03": 1000 });
    expect(efectivos[2]!.ingresosTotales).toBe(1000);
    expect(indicadoresDe(aplicarEscenario(r.meses, {})).ingresosTotales).toBe(r.indicadores.ingresosTotales);
  });
});

// ── R ───────────────────────────────────────────────────────────────────────────

describe("R · el margen a la fecha no cuenta meses con el gasto a medias", () => {
  /**
   * La forma del libro al 2026-09-14: enero a marzo sin costos fijos, abril a julio completos, agosto
   * sin la 2ª quincena y septiembre sin planilla. Diez mil de cobro todos los meses.
   */
  const reporte = () => {
    const egresos: EgresoDeMes[] = [];
    for (const p of periodosDelAnio(2026).slice(0, 9)) {
      const mes = Number(p.slice(5, 7));
      if (mes <= 8) egresos.push(eg(p, "PLANILLA", "planilla-q1", 2000));
      if (mes <= 7) egresos.push(eg(p, "PLANILLA", "planilla-q2", 2000));
      if (mes >= 4) egresos.push(eg(p, "FIJO_OPERACION", "Alquiler", 3000));
    }
    const ingresos = periodosDelAnio(2026)
      .slice(0, 9)
      .map((p) => ing(p, "COBRADO", 10_000));
    return calcularEquilibrio(egresos, ingresos, { anio: 2026, hoyISO: "2026-09-14" });
  };

  it("R1 EL CASO REAL: solo abril a julio entran, y los meses que quedan fuera se nombran", () => {
    const r = reporte();
    expect(r.meses.filter((m) => m.estado === "PARCIAL" && !m.futuro).map((m) => m.periodo)).toEqual([
      "2026-01",
      "2026-02",
      "2026-03",
      "2026-08",
      "2026-09",
    ]);
    expect(r.indicadores.mesesDelMargen).toEqual(["2026-04", "2026-05", "2026-06", "2026-07"]);
    expect(r.indicadores.mesesFueraDelMargen).toEqual(["2026-01", "2026-02", "2026-03", "2026-08", "2026-09"]);
    // Cuatro meses a 10.000 − 7.000. Contando todos los ocurridos daba 42.000: 30.000 de gasto que faltaba.
    expect(r.indicadores.margenAlDia).toBe(12_000);
  });

  it("R2 la caja se mide sobre los mismos meses que el margen", () => {
    const r = reporte();
    expect(r.indicadores.cajaAlDia).toBe(40_000);
    expect(r.indicadores.egresosDeCajaTotal).toBe(28_000);
  });

  it("R3 el navegador da lo mismo, y simular un mes a medias no lo mete al margen", () => {
    const r = reporte();
    const ind = indicadoresDe(aplicarEscenario(r.meses, {}));
    expect(ind.margenAlDia).toBe(r.indicadores.margenAlDia);
    expect(ind.mesesFueraDelMargen).toEqual(r.indicadores.mesesFueraDelMargen);
    expect(ind.cajaAlDia).toBe(r.indicadores.cajaAlDia);
    expect(ind.egresosDeCajaTotal).toBe(r.indicadores.egresosDeCajaTotal);
    expect(indicadoresDe(aplicarEscenario(r.meses, { "2026-08": 99_999 })).margenAlDia).toBe(12_000);
    expect(indicadoresDe(aplicarEscenario(r.meses, { "2026-05": 12_000 })).margenAlDia).toBe(14_000);
  });

  it("R4 sin ningún mes completo no hay margen: la lista vacía lo dice", () => {
    const r = calcularEquilibrio([], [ing("2026-02", "COBRADO", 5000)], { anio: 2026, hoyISO: "2026-03-10" });
    expect(margenDeMesesCompletos(r.meses)).toMatchObject({ margenAlDia: 0, mesesDelMargen: [], cajaAlDia: 0 });
    expect(r.indicadores.mesesFueraDelMargen).toEqual(["2026-01", "2026-02", "2026-03"]);
  });
});

// ── S ───────────────────────────────────────────────────────────────────────────

describe("S · lo facturado en años anteriores y sin cobrar sigue en la calle", () => {
  it("S1 una factura de diciembre sin pagar no desaparece el 1 de enero, y no suma al año", () => {
    const imputada = tipoIngresoDeCobro(
      { estado: "PROGRAMADO", periodo: "2025-12", fechaProgramadaISO: "2025-12-15", fechaEmisionISO: "2025-12-10", fechaCobroISO: null },
      "2026-01-05",
    );
    expect(imputada).toMatchObject({ tipo: "POR_COBRAR", periodo: "2025-12", enPlazo: false });
    const r = calcularEquilibrio(
      [],
      [
        ing(imputada.periodo, imputada.tipo, 2975, { enPlazo: imputada.enPlazo }),
        ing("2025-11", "POR_COBRAR", 150, { enPlazo: true }),
        ing("2026-01", "POR_COBRAR", 1000),
      ],
      { anio: 2026, hoyISO: "2026-01-05" },
    );
    expect(r.porCobrarDeAniosAnteriores).toEqual({ USD: { porCobrar: 3125, vencido: 2975, facturas: 2 } });
    expect(r.indicadores.porCobrarTotal).toBe(1000);
    expect(r.indicadores.facturadoTotal).toBe(1000);
    expect(r.cobranzaPorMoneda.USD?.porCobrar).toBe(1000);
  });

  it("S2 en colones y sin tasa: queda en su moneda, sin convertir y sin ir a lo no convertido", () => {
    const r = calcularEquilibrio([], [ing("2025-12", "POR_COBRAR", 704_563, { moneda: "CRC" })], {
      anio: 2026,
      hoyISO: "2026-01-05",
    });
    expect(r.porCobrarDeAniosAnteriores.CRC).toEqual({ porCobrar: 704_563, vencido: 704_563, facturas: 1 });
    expect(r.fx.montosNoConvertidos).toEqual([]);
  });

  it("S3 lo de un año POSTERIOR, lo cobrado y lo sin factura de otro año no cuentan", () => {
    const r = calcularEquilibrio(
      [],
      [ing("2027-01", "POR_COBRAR", 500), ing("2024-12", "COBRADO", 800), ing("2024-12", "PROGRAMADO", 900)],
      { anio: 2026, hoyISO: "2026-12-31" },
    );
    expect(r.porCobrarDeAniosAnteriores).toEqual({});
    expect(r.cobradoDeAniosAnteriores).toEqual({});
  });

  it("S4 una factura de diciembre cobrada en enero cuenta como facturado de DICIEMBRE, no del año nuevo", () => {
    // Pedido de Elías (16-oct): «que Nexus lea solo las ventas de este año y los facturados de este año».
    const c = { estado: "COBRADO", periodo: "2025-12", fechaProgramadaISO: "2025-12-15", fechaEmisionISO: "2025-12-10", fechaCobroISO: "2026-01-08" };
    // Sin la opción, la regla de siempre (Rentabilidad la usa así): al mes en que entró la plata.
    expect(tipoIngresoDeCobro(c, "2026-01-20")).toMatchObject({ tipo: "COBRADO", periodo: "2026-01" });
    const t = tipoIngresoDeCobro(c, "2026-01-20", { anioDeLaFactura: true });
    expect(t).toMatchObject({ tipo: "COBRADO", periodo: "2025-12", deFacturaDeOtroAnio: true });

    const del2026 = calcularEquilibrio([], [ing(t.periodo, t.tipo, 2975, { fechaISO: "2026-01-08" }), ing("2026-01", "COBRADO", 1000, { fechaISO: "2026-01-09" })], {
      anio: 2026,
      hoyISO: "2026-01-20",
    });
    expect(del2026.indicadores.facturadoTotal).toBe(1000);
    expect(del2026.indicadores.cobradoTotal).toBe(1000);
    expect(del2026.cobradoDeAniosAnteriores).toEqual({ USD: { cobrado: 2975, facturas: 1 } });
    expect(del2026.calidad.avisos.map((a) => a.codigo)).toContain("COBRADO_DE_FACTURAS_ANTERIORES");

    // Y en el año de la factura sigue siendo facturado (y cobrado): el año cerrado no cambia al cobrarse.
    const del2025 = calcularEquilibrio([], [ing(t.periodo, t.tipo, 2975, { fechaISO: "2026-01-08" })], { anio: 2025, hoyISO: "2026-01-20" });
    expect(del2025.indicadores.facturadoTotal).toBe(2975);
  });

  it("S5 dentro del mismo año, lo cobrado sigue yendo al mes en que entró la plata", () => {
    const t = tipoIngresoDeCobro(
      { estado: "COBRADO", periodo: "2026-03", fechaProgramadaISO: "2026-03-15", fechaEmisionISO: "2026-03-10", fechaCobroISO: "2026-04-02" },
      "2026-05-01",
      { anioDeLaFactura: true },
    );
    expect(t).toMatchObject({ tipo: "COBRADO", periodo: "2026-04" });
    expect(t.deFacturaDeOtroAnio).toBeUndefined();
  });
});

// ── T · D8 (decisión de Elías, 2026-10-05): el piso sale de Nexus, sin la tarjeta del Excel ─────────────────────────

describe("T · el piso de hoy son los recurrentes de Nexus, sin la tarjeta del Excel de egresos", () => {
  const TASA = { periodo: "2026-10", crcPorUsd: 500, fuente: "BCCR" };

  it("T1 los recurrentes vigentes, mensualizados y en su rubro; ninguno es «tarjeta»", () => {
    const costos = costosDelPiso([
      { nombre: "Marco", categoria: "SALARIO", monto: 2400, moneda: "USD", frecuencia: "MENSUAL" },
      { nombre: "HubSpot", categoria: "HERRAMIENTA", monto: 6000, moneda: "USD", frecuencia: "ANUAL" },
      { nombre: "Oficina", categoria: "FIJO_OPERACION", monto: 250_000, moneda: "CRC", frecuencia: "MENSUAL" },
    ]);
    expect(costos).toEqual([
      { rubro: "PLANILLA", concepto: "Marco", monto: 2400, moneda: "USD" },
      { rubro: "HERRAMIENTA", concepto: "HubSpot", monto: 500, moneda: "USD" },
      { rubro: "FIJO_OPERACION", concepto: "Oficina", monto: 250_000, moneda: "CRC" },
    ]);
    const piso = pisoVigente(costos, { monedaPresentacion: "USD", tasa: TASA });
    expect(piso.porRubro.TARJETA).toBe(0);
    expect(piso.base).toBe(2400 + 500 + 500);
  });

  it("T2 ⛔ el reporte arma el piso con costosDelPiso y no le suma la tarjeta del Excel", () => {
    /* La edición que la pone en rojo: volver a empujar a `costosVigentes` las filas TARJETA del último mes del Excel
       (`filasEgreso`), como hasta el 2026-10-05. Esa tarjeta estaba desactualizada y además contaba dos veces lo que
       en Nexus ya es un recurrente. Se mide dentro del cuerpo de `loadReporteAnual`, sin comentarios. */
    const src = readFileSync("lib/cobranza/queries.ts", "utf8");
    const desde = src.indexOf("export async function loadReporteAnual(");
    expect(desde, "se movió loadReporteAnual: la guarda no mira nada").toBeGreaterThan(-1);
    const hasta = src.indexOf("\nfunction ", desde);
    const cuerpo = src
      .slice(desde, hasta > desde ? hasta : undefined)
      .replace(/\/\*[\s\S]*?\*\//g, " ")
      .replace(/^\s*\/\/.*$/gm, " ");
    expect(cuerpo).toMatch(/const costosVigentes: CostoVigente\[\] = costosDelPiso\(/);
    expect(cuerpo, "el piso volvió a leer la tarjeta del Excel de egresos").not.toMatch(/"TARJETA"/);
    expect(cuerpo, "el piso volvió a leer el Excel de egresos").not.toMatch(/filasEgreso/);
    expect(cuerpo, "a costosVigentes se le agrega algo aparte de los recurrentes").not.toMatch(/costosVigentes\.push\(/);
  });

  it("T3 el aviso del solape ya no dice que el piso está inflado: habla de los meses del Excel", () => {
    const r = calcularEquilibrio([eg("2026-05", "TARJETA", "Visa", 130.6), eg("2026-05", "HERRAMIENTA", "HubSpot", 535)], [], {
      anio: 2026,
      hoyISO: HOY,
    });
    const aviso = r.calidad.avisos.find((a) => a.codigo === "TARJETA_SOLAPA_HERRAMIENTAS");
    expect(aviso?.mensaje).not.toMatch(/el piso está inflado/);
    expect(aviso?.mensaje).toMatch(/El piso de hoy no suma la tarjeta del Excel/);
  });
});

// ── U ───────────────────────────────────────────────────────────────────────────

describe("U · la provisión del aguinaldo es el gasto; el pago no se cuenta otra vez (2026-11-13)", () => {
  it("U1 un pago de aguinaldo cargado como gasto queda fuera del mes y se declara", () => {
    const egresos = [
      ...anioParejo(1000),
      eg("2026-11", "RESERVA_AGUINALDO", "Reserva de aguinaldo", 1500),
      eg("2026-11", "FIJO_OPERACION", "Pago de aguinaldos", 18_765),
    ];
    const r = calcularEquilibrio(egresos, [], { anio: 2026, hoyISO: HOY });
    const nov = r.meses.find((m) => m.periodo === "2026-11")!;
    expect(nov.egresos, "los 18.765 del pago saltaban de golpe en el mes").toBe(2500);
    const aviso = r.calidad.avisos.find((a) => a.codigo === "AGUINALDO_PAGADO_FUERA");
    expect(aviso?.periodos).toEqual(["2026-11"]);
    expect(aviso?.conceptos).toEqual(["Pago de aguinaldos"]);
  });

  it("U2 la reserva misma nunca es un pago", () => {
    expect(esPagoDeAguinaldo({ rubro: "RESERVA_AGUINALDO", concepto: "Reserva de aguinaldo", conceptoClave: "reserva-aguinaldo" })).toBe(false);
    expect(esPagoDeAguinaldo({ rubro: "PLANILLA", concepto: "Aguinaldo 2026", conceptoClave: "x" })).toBe(true);
    expect(esPagoDeAguinaldo({ rubro: "FIJO_OPERACION", concepto: "Alquiler", conceptoClave: "alquiler" })).toBe(false);
  });
});

// ── V ───────────────────────────────────────────────────────────────────────────

describe("V · lo vendido por área suma lo mismo que lo vendido (2026-11-13)", () => {
  it("V1 el desglose es del mismo total, ordenado de mayor a menor, y sin dueño se dice así", () => {
    const r = calcularEquilibrio([], [], {
      anio: 2026,
      hoyISO: HOY,
      ventas: [
        { periodo: "2026-03", monto: 1000, moneda: "USD", origen: "Ventas" },
        { periodo: "2026-04", monto: 300, moneda: "USD", origen: "Customer Success" },
        { periodo: "2026-05", monto: 200, moneda: "USD", origen: "Customer Success" },
        { periodo: "2026-05", monto: 50, moneda: "USD" },
      ],
    });
    expect(r.indicadores.vendidoTotal).toBe(1550);
    expect(r.indicadores.vendidoPorOrigen).toEqual([
      { origen: "Ventas", monto: 1000, ventas: 1 },
      { origen: "Customer Success", monto: 500, ventas: 2 },
      { origen: "Sin dueño en Nexus", monto: 50, ventas: 1 },
    ]);
  });
});

describe("la fuente en FACTURAS: lo facturado y lo cobrado por separado (2026-12-13, paso 8)", () => {
  it("con las cuotas, lo facturado sigue siendo lo cobrado más lo por cobrar", () => {
    const r = calcularEquilibrio([], [ing("2026-03", "COBRADO", 100.1), ing("2026-03", "POR_COBRAR", 50.2, { enPlazo: false })], { anio: 2026, hoyISO: HOY });
    const m = r.meses[2]!;
    expect(m.facturado).toBe(150.3);
    expect(m.cobrado).toBe(100.1);
    expect(m.porCobrar).toBe(50.2);
    expect(m.porCobrarVencido).toBe(50.2);
  });

  it("FACTURADO suma solo a lo facturado, PAGO solo a lo cobrado y SALDO solo a lo por cobrar", () => {
    const r = calcularEquilibrio(
      [],
      [
        ing("2026-03", "FACTURADO", 1000, { tipoServicio: "FACTURAS_SERVICIO" }),
        ing("2026-03", "SALDO", 400, { tipoServicio: "FACTURAS_SERVICIO", enPlazo: false }),
        // Pagado en abril lo facturado en marzo: lo cobrado va en el mes del pago.
        ing("2026-04", "PAGO", 600, { tipoServicio: "FACTURAS_SERVICIO" }),
      ],
      { anio: 2026, hoyISO: HOY },
    );
    const [mar, abr] = [r.meses[2]!, r.meses[3]!];
    expect(mar.facturado).toBe(1000);
    expect(mar.cobrado).toBe(0);
    expect(mar.porCobrar).toBe(400);
    expect(mar.porCobrarVencido).toBe(400);
    expect(mar.facturadoPorServicio).toEqual({ FACTURAS_SERVICIO: 1000 });
    expect(mar.ingresosTotales).toBe(1000);
    // Un mes con pagos y sin facturas no inventa lo facturado.
    expect(abr.facturado).toBe(0);
    expect(abr.cobrado).toBe(600);
    expect(abr.ingresosTotales).toBe(0);
  });

  it("lo programado, las comisiones y lo que no es venta no cambian con las facturas", () => {
    const r = calcularEquilibrio(
      [],
      [
        ing("2026-05", "FACTURADO", 300),
        ing("2026-05", "PROGRAMADO", 200),
        ing("2026-05", "NO_VENTA", 50, { tipoServicio: null, cobrada: true }),
      ],
      { anio: 2026, hoyISO: HOY },
    );
    const m = r.meses[4]!;
    expect(m.facturado).toBe(300);
    expect(m.pendienteFacturar).toBe(200);
    expect(m.noVenta).toBe(50);
  });
});


// ── INCOBRABLE (2026-12-15) ─────────────────────────────────────────────────────

describe("INCOBRABLE · la cuenta marcada incobrable va en su línea, fuera de lo por cobrar", () => {
  it("lo facturado sigue en lo facturado (se facturó); no suma a lo por cobrar ni a lo por facturar", () => {
    const r = calcularEquilibrio(
      [],
      [
        ing("2026-05", "COBRADO", 1000),
        ing("2026-05", "POR_COBRAR", 400),
        ing("2026-05", "INCOBRABLE", 2300, { facturada: true }),
        ing("2026-05", "INCOBRABLE", 700),
        ing("2026-05", "PROGRAMADO", 200),
      ],
      { anio: 2026, hoyISO: "2026-09-13" },
    );
    const m = r.meses[4]!;
    expect(m.incobrable).toBe(3000);
    expect(m.facturado).toBe(1000 + 400 + 2300);
    expect(m.porCobrar).toBe(400);
    expect(m.cobrado).toBe(1000);
    expect(m.pendienteFacturar).toBe(200);
  });

  it("marcar una cuenta deja igual los dos % de cobranza: lo incobrable va en los dos divisores", () => {
    const antes = calcularEquilibrio([], [ing("2026-05", "COBRADO", 600), ing("2026-05", "POR_COBRAR", 200), ing("2026-05", "POR_COBRAR", 200)], {
      anio: 2026,
      hoyISO: "2026-09-13",
    });
    const despues = calcularEquilibrio(
      [],
      [ing("2026-05", "COBRADO", 600), ing("2026-05", "POR_COBRAR", 200), ing("2026-05", "INCOBRABLE", 200, { facturada: true })],
      { anio: 2026, hoyISO: "2026-09-13" },
    );
    expect(despues.indicadores.cobranza).toEqual(antes.indicadores.cobranza);
    // La pantalla, al simular, recalcula los indicadores de los meses: con escenario vacío dan lo mismo que el servidor.
    expect(indicadoresDe(aplicarEscenario(despues.meses, {})).cobranza).toEqual(despues.indicadores.cobranza);
    expect(despues.cobranzaPorMoneda.USD).toMatchObject({ facturado: 1000, cobrado: 600, porCobrar: 200, incobrable: 200, sobreFacturado: 0.6, sobreExigible: 0.6 });
    expect(antes.cobranzaPorMoneda.USD).toMatchObject({ sobreFacturado: 0.6, sobreExigible: 0.6 });
    // Lo que no se facturó no es cobranza: no entra.
    const sinFacturar = calcularEquilibrio([], [ing("2026-05", "COBRADO", 600), ing("2026-05", "INCOBRABLE", 700)], { anio: 2026, hoyISO: "2026-09-13" });
    expect(sinFacturar.cobranzaPorMoneda.USD?.incobrable).toBeUndefined();
  });

  it("lo incobrable en colones de un mes sin tasa llega igual a la cobranza en su moneda, como lo cobrado", () => {
    const r = calcularEquilibrio(
      [],
      [ing("2026-08", "COBRADO", 1_000_000, { moneda: "CRC" }), ing("2026-08", "INCOBRABLE", 500_000, { moneda: "CRC", facturada: true })],
      { anio: 2026, hoyISO: "2026-09-13" },
    );
    expect(r.cobranzaPorMoneda.CRC).toMatchObject({ facturado: 1_500_000, incobrable: 500_000, sobreFacturado: 0.667 });
  });

  it("con las facturas, el saldo incobrable entra a la cobranza aunque no traiga la marca facturada", () => {
    const r = calcularEquilibrio(
      [],
      [ing("2026-05", "PAGO", 600, { tipoServicio: "FACTURAS_SERVICIO" }), ing("2026-05", "INCOBRABLE", 400, { tipoServicio: "FACTURAS_SERVICIO" })],
      { anio: 2026, hoyISO: "2026-09-13" },
    );
    expect(r.cobranzaPorMoneda.USD).toMatchObject({ cobrado: 600, incobrable: 400, sobreFacturado: 0.6 });
  });

  it("con las facturas, lo facturado sale de FACTURADO: la fila incobrable no lo duplica", () => {
    const r = calcularEquilibrio([], [ing("2026-05", "FACTURADO", 2300), ing("2026-05", "INCOBRABLE", 2300)], { anio: 2026, hoyISO: "2026-09-13" });
    const m = r.meses[4]!;
    expect(m.facturado).toBe(2300);
    expect(m.incobrable).toBe(2300);
    expect(m.porCobrar).toBe(0);
  });
});
