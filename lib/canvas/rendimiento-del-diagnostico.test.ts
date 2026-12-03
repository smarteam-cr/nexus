/**
 * lib/canvas/rendimiento-del-diagnostico.test.ts — la escala de rendimiento del diagnóstico (2026-12-03): los niveles
 * salen de la escala medida, no del modelo, y el radar se congela con las props de `RadarDeUnaEmpresa`.
 * Correr: `npx vitest run lib/canvas/rendimiento-del-diagnostico.test.ts --project unit`.
 */
import { describe, expect, it } from "vitest";
import {
  CLAVE_DEL_RADAR,
  bloqueDeLaEscalaParaElPrompt,
  conLoQueYaDecia,
  escalaMedidaDesde,
  estaDebajoDeFuncional,
  letrasDelRadar,
  radaresDeLaEscala,
  radaresGuardados,
  rendimientoConLaEscala,
  type EscalaMedida,
} from "./rendimiento-del-diagnostico";

/** Cúprica, como la contó Elías el 3 dic: procesos inicial, tecnología deficiente, datos inicial, equipo inicial. */
const CUPRICA: EscalaMedida = {
  niveles: [
    { letra: "D", nombre: "Deficiente" },
    { letra: "I", nombre: "Inicial" },
    { letra: "F", nombre: "Funcional" },
    { letra: "E", nombre: "Eficiente" },
    { letra: "O", nombre: "Óptimo" },
  ],
  desde: "la preventa",
  fecha: "2026-11-26T00:00:00.000Z",
  areas: [
    {
      id: "ventas",
      nombre: "Ventas",
      nivel: "I",
      puntaje: 28,
      capas: [
        { clave: "base", nombre: "Base operativa", nivel: "D" },
        { clave: "produccion", nombre: "Producción", nivel: null },
      ],
      frena: { clave: "1.2", objetivo: "F" },
      dimensiones: [
        { clave: "1.1", nombre: "Procesos y rutinas", capa: "base", nivel: "I", porExplorar: false, porQue: "Cada vendedor sigue su propio proceso en un SharePoint", cita: "cada uno lo lleva a su manera" },
        { clave: "1.2", nombre: "Tecnología", capa: "base", nivel: "D", porExplorar: false, porQue: "No tiene CRM", cita: null },
        { clave: "1.3", nombre: "Datos", capa: "base", nivel: "I", porExplorar: true, porQue: null, cita: null },
        { clave: "1.4", nombre: "Equipo y gobierno", capa: "base", nivel: "I", porExplorar: false, porQue: null, cita: null },
        { clave: "1.5", nombre: "Pipeline", capa: "produccion", nivel: null, porExplorar: false, porQue: null, cita: null },
      ],
    },
  ],
};

describe("el bloque del mensaje del agente", () => {
  it("lleva cada dimensión medida con su nivel, su porqué y su frase; sin escala, nada", () => {
    const b = bloqueDeLaEscalaParaElPrompt(CUPRICA);
    expect(b).toContain("LA ESCALA DE RENDIMIENTO DE LA EMPRESA");
    expect(b).toContain("en la preventa");
    expect(b).toContain("- 1.1 Procesos y rutinas (Base operativa): Inicial. Por qué (nota del equipo): Cada vendedor sigue su propio proceso en un SharePoint");
    expect(b).toContain("- 1.2 Tecnología (Base operativa): Deficiente");
    expect(b).toContain("1.3 Datos (Base operativa): Inicial — por explorar");
    expect(b).toContain("lo que más frena: Tecnología (a Funcional)");
    expect(b).not.toContain("1.5 Pipeline");
    expect(bloqueDeLaEscalaParaElPrompt(null)).toBe("");
    expect(bloqueDeLaEscalaParaElPrompt({ ...CUPRICA, areas: [{ ...CUPRICA.areas[0], dimensiones: CUPRICA.areas[0].dimensiones.map((d) => ({ ...d, nivel: null })) }] })).toBe("");
  });
});

describe("la sección con la escala", () => {
  it("una fila por dimensión medida, con el nivel de la escala aunque el modelo escriba otro", () => {
    const delAgente = {
      intro: "Ventas opera en Inicial.",
      dimensiones: [
        { clave: "1.1", nivel: "Óptimo", porque: "Cada vendedor sigue su propio proceso en un SharePoint", acciones: "AC-02" },
        { clave: "9.9", nombre: "Inventada", nivel: "Funcional", porque: "no existe", acciones: "AC-01" },
        // Sin clave pero con el nombre: se reconoce.
        { nombre: "tecnologia", porque: "Las negociaciones viven en Excel y en el correo", acciones: "AC-01" },
      ],
    };
    const d = rendimientoConLaEscala(delAgente, CUPRICA) as { intro: string; dimensiones: Array<Record<string, string>> };
    expect(d.intro).toBe("Ventas opera en Inicial.");
    expect(d.dimensiones.map((x) => `${x.clave}:${x.nivel}`)).toEqual(["1.1:Inicial", "1.2:Deficiente", "1.3:Inicial", "1.4:Inicial"]);
    expect(d.dimensiones[0]).toMatchObject({ area: "Ventas", nombre: "Procesos y rutinas", acciones: "AC-02" });
    expect(d.dimensiones[1].porque).toBe("Las negociaciones viven en Excel y en el correo");
    expect(d.dimensiones[3].porque).toBe("");
    expect(radaresGuardados(d)).toHaveLength(1);
  });

  it("sin escala medida, la sección queda vacía (y no se ve), sin radar", () => {
    const d = rendimientoConLaEscala({ intro: "algo", dimensiones: [{ clave: "1.1", porque: "x" }], [CLAVE_DEL_RADAR]: [{}] }, null);
    expect(d).toEqual({ intro: "", dimensiones: [] });
  });

  it("conserva lo que vive fuera del esquema (las piezas de la sección)", () => {
    const d = rendimientoConLaEscala({ __partes: ["intro"], dimensiones: [] }, CUPRICA);
    expect(d.__partes).toEqual(["intro"]);
  });
});

describe("el radar congelado", () => {
  it("son las props de RadarDeUnaEmpresa: lo sin medir va sin vértice, lo por explorar marcado y lo que más frena", () => {
    const [r] = radaresDeLaEscala(CUPRICA);
    expect(r.area).toBe("Ventas");
    expect(r.resultado).toEqual({ nivel: "I", puntaje: 28 });
    expect(r.frena).toEqual({ clave: "1.2", objetivo: "F" });
    expect(r.niveles.map((n) => n.nombre)).toEqual(["Deficiente", "Inicial", "Funcional", "Eficiente", "Óptimo"]);
    const pipeline = r.dimensiones.find((x) => x.clave === "1.5")!;
    expect(pipeline).toMatchObject({ preguntada: false, nivel: null, sinMedir: true });
    expect(r.dimensiones.find((x) => x.clave === "1.3")!.porExplorar).toBe(true);
    // El porqué y la frase del equipo no viajan al radar (llega al cliente).
    expect(JSON.stringify(r)).not.toContain("SharePoint");
    expect(r.capas[0]).toMatchObject({ clave: "base", descripcion: "cómo está montado el departamento por dentro" });
  });

  it("lee con tolerancia lo guardado", () => {
    expect(radaresGuardados({})).toEqual([]);
    expect(radaresGuardados({ [CLAVE_DEL_RADAR]: [{ area: "x" }] })).toEqual([]);
  });
});

describe("qué escala usa el diagnóstico (escalaMedidaDesde)", () => {
  const area = (nivel: "I" | "F" | null, aplica = true) => ({
    id: "ventas",
    nombre: "Ventas",
    nivel,
    puntaje: 30,
    capas: { base: { nombre: "Base operativa", nivel }, produccion: { nombre: "Producción", nivel: null } },
    frena: { dimensiones: ["1.1"] },
    objetivo: "F" as const,
    dimensiones: [
      { id: "1.1", nombre: "Procesos", capa: "base" as const, aplica, nivel, clase: "hipotesis" as const, porQue: "x", cita: null },
      { id: "1.2", nombre: "No aplica", capa: "base" as const, aplica: false, nivel: "D" as const, clase: "evidencia" as const, porQue: null, cita: null },
    ],
  });
  const niveles = CUPRICA.niveles;

  it("La cuenta primero aunque la preventa sea más reciente; solo exploraciones vivas; solo lo que aplica", () => {
    const e = escalaMedidaDesde({
      niveles,
      posiciones: [
        { exploracionId: "archivada", fecha: "2026-12-02", proyecto: null, areas: [area("F")] },
        { exploracionId: "preventa", fecha: "2026-12-01", proyecto: null, areas: [area("F")] },
        { exploracionId: "cuenta", fecha: "2026-11-01", proyecto: { nombre: "Información del cliente" }, areas: [area("I")] },
      ],
      exploraciones: [
        { id: "preventa", esLaCuenta: false },
        { id: "cuenta", esLaCuenta: true },
      ],
    })!;
    expect(e.desde).toBe("La cuenta");
    expect(e.areas[0].dimensiones.map((d) => d.clave)).toEqual(["1.1"]);
    expect(e.areas[0].dimensiones[0].porExplorar).toBe(true);
    expect(e.areas[0].frena).toEqual({ clave: "1.1", objetivo: "F" });
  });

  it("sin La cuenta, la viva más reciente; una archivada no cuenta; sin niveles, null", () => {
    const sinCuenta = escalaMedidaDesde({
      niveles,
      posiciones: [
        { exploracionId: "archivada", fecha: "2026-12-02", proyecto: null, areas: [area("F")] },
        { exploracionId: "proy", fecha: "2026-12-01", proyecto: { nombre: "Cuprica | SALES HUB" }, areas: [area("I")] },
      ],
      exploraciones: [{ id: "proy", esLaCuenta: false }],
    })!;
    expect(sinCuenta.desde).toBe("la Exploración de «Cuprica | SALES HUB»");
    expect(escalaMedidaDesde({ niveles, posiciones: [{ exploracionId: "a", fecha: "", proyecto: null, areas: [area(null)] }], exploraciones: [{ id: "a", esLaCuenta: false }] })).toBeNull();
    expect(escalaMedidaDesde({ niveles, posiciones: [{ exploracionId: "a", fecha: "", proyecto: null, areas: [area("I")] }], exploraciones: [] })).toBeNull();
  });
});

describe("lo que ya decía la sección y la letra del radar", () => {
  it("una corrección que vuelve vacía o con huecos conserva el porqué y las acciones de antes", () => {
    const antes = { intro: "Ventas en Inicial.", dimensiones: [{ clave: "1.1", porque: "Cada vendedor a su manera", acciones: "" }] };
    expect(conLoQueYaDecia({ intro: "", dimensiones: [] }, antes)).toMatchObject({ intro: "Ventas en Inicial.", dimensiones: [{ clave: "1.1", porque: "Cada vendedor a su manera" }] });
    expect(conLoQueYaDecia({ dimensiones: [{ clave: "1.1", porque: "", acciones: "AC-02" }] }, antes).dimensiones).toEqual([
      { clave: "1.1", porque: "Cada vendedor a su manera", acciones: "AC-02" },
    ]);
    // Devolvió solo una de dos filas: la otra se queda con lo que decía.
    const dos = { dimensiones: [{ clave: "1.1", porque: "A", acciones: "" }, { clave: "1.2", porque: "B", acciones: "AC-01" }] };
    expect(conLoQueYaDecia({ dimensiones: [{ clave: "1.1", porque: "A2", acciones: "AC-03" }] }, dos).dimensiones).toEqual([
      { clave: "1.1", porque: "A2", acciones: "AC-03" },
      { clave: "1.2", porque: "B", acciones: "AC-01" },
    ]);
  });

  it("débil se decide por la letra del radar, no por el nombre que se muestra", () => {
    const data = rendimientoConLaEscala({}, CUPRICA);
    const letras = letrasDelRadar(data);
    expect(letras.get("1.2")).toEqual({ letra: "D", porExplorar: false });
    expect(letras.get("1.3")?.porExplorar).toBe(true);
    // Una edición de la escala que renombra Inicial a «Básico» no lo vuelve fuerte.
    expect(estaDebajoDeFuncional("I", "Básico")).toBe(true);
    expect(estaDebajoDeFuncional("F", "Inicial")).toBe(false);
    expect(estaDebajoDeFuncional(null, "Inicial")).toBe(true);
  });
});
