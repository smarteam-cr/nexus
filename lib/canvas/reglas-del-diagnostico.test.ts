/**
 * lib/canvas/reglas-del-diagnostico.test.ts — las reglas del texto del diagnóstico (2026-12-03, Elías con Cúprica) y la
 * vuelta de corrección. Correr: `npx vitest run lib/canvas/reglas-del-diagnostico.test.ts --project unit`.
 */
import { describe, expect, it } from "vitest";
import {
  accionesQueExisten,
  codigosDeAccion,
  esPregunta,
  objetivoEsAccion,
  pedidoDeCorreccion,
  revisarElTextoDelDiagnostico,
  solucionMetida,
} from "./reglas-del-diagnostico";
import { corregirLoQueNoCumple } from "./corregir-el-diagnostico";
import { conLoQueYaDecia, rendimientoConLaEscala } from "./rendimiento-del-diagnostico";

const ACCIONES = { acciones: [{ id: "AC-01", accion: "Ordenar la cartera" }, { id: "AC-02", accion: "Pedir la razón de pérdida" }] };

describe("el desafío principal (puntos 2 y 3)", () => {
  it("la frase de Cúprica que salió como pregunta no sirve; la afirmación de Elías sí", () => {
    expect(esPregunta("¿Cómo puede el equipo centralizar su seguimiento comercial?")).toBe(true);
    expect(esPregunta("El equipo gestiona las negociaciones en Excel, usa canales que no están integrados y da seguimiento según lo que recuerda cada ejecutivo")).toBe(false);
  });

  it("caza la solución metida y deja pasar lo que solo describe", () => {
    expect(solucionMetida("Falta un CRM que centralice la información comercial")).not.toBeNull();
    expect(solucionMetida("Sin segmentación")).not.toBeNull();
    expect(solucionMetida("No tiene un sistema de seguimiento")).not.toBeNull();
    expect(solucionMetida("Necesitan automatizar los recordatorios")).not.toBeNull();
    expect(solucionMetida("Todo debería vivir en HubSpot")).not.toBeNull();
    // La primera corrida de Cúprica en local: la lista de lo que no tiene es la solución al revés.
    expect(solucionMetida("El equipo gestiona proyectos desde un SharePoint, sin etapas formales, sin alertas automáticas y sin una vista compartida del pipeline")).not.toBeNull();
    expect(solucionMetida("El seguimiento queda sin registro único")).not.toBeNull();
    // En el detalle de una situación, empezar con «Sin…» cuenta lo que cuesta (la segunda corrida de Cúprica).
    expect(solucionMetida("Sin un lugar común, la gerencia no puede ver el estado real", { detalle: true })).toBeNull();
    expect(solucionMetida("Sin un lugar común, la gerencia no puede ver el estado real")).not.toBeNull();
    // Los ejemplos buenos de Elías: «integrados» describe lo que pasa, no es la solución.
    expect(solucionMetida("El equipo gestiona las negociaciones en Excel, usa canales que no están integrados y da seguimiento según lo que recuerda cada ejecutivo")).toBeNull();
    expect(solucionMetida("La información comercial está repartida y nadie sabe en qué estado está cada negocio")).toBeNull();
    expect(solucionMetida("Cada lead depende de quién lo atiende")).toBeNull();
  });

  it("revisa la frase y las situaciones", () => {
    const f = revisarElTextoDelDiagnostico({
      desafio: { intro: "¿Cómo puede el equipo centralizar su seguimiento comercial?", items: [{ title: "Falta un CRM", detail: "Se pierden negocios" }] },
    });
    expect(f.map((x) => x.regla)).toEqual(["desafio-pregunta", "desafio-solucion", "desafio-solucion"]);
    expect(revisarElTextoDelDiagnostico({ desafio: { intro: "La información está repartida y nadie sabe en qué estado está cada negocio", items: [{ title: "Cada vendedor anota a su manera", detail: "La gerencia se entera tarde" }] } })).toEqual([]);
  });
});

describe("el enfoque de la solución (punto 4)", () => {
  it("vacío o como pregunta no cumple; la frase de Cúprica sí", () => {
    expect(revisarElTextoDelDiagnostico({ politica_rectora: { intro: "", items: [] } }).map((x) => x.regla)).toEqual(["enfoque-vacio"]);
    expect(revisarElTextoDelDiagnostico({ politica_rectora: {} }).map((x) => x.regla)).toEqual(["enfoque-vacio"]);
    expect(revisarElTextoDelDiagnostico({ politica_rectora: { intro: "¿En qué nos enfocamos primero?" } }).map((x) => x.regla)).toEqual(["enfoque-pregunta"]);
    // El enfoque SÍ nombra la solución: no se le aplica la regla del desafío.
    expect(revisarElTextoDelDiagnostico({ politica_rectora: { intro: "Centralizar la gestión comercial en HubSpot con datos reales de cartera y oportunidades, medir el avance y automatizar el seguimiento sobre esa base" } })).toEqual([]);
  });

  it("una sección que no vino (revisada por una persona o fuera de la plantilla) no se juzga", () => {
    expect(revisarElTextoDelDiagnostico({ desafio: { intro: "Pasa algo" } })).toEqual([]);
  });
});

describe("los objetivos (punto 5)", () => {
  it("una acción no es un objetivo; un indicador sí", () => {
    expect(objetivoEsAccion("Generar un pipeline de negocios con etapas claras")).toBe(true);
    expect(objetivoEsAccion("Implementar alertas de inactividad")).toBe(true);
    expect(objetivoEsAccion("Indicador propuesto · Configurar el tablero de ventas")).toBe(true);
    expect(objetivoEsAccion("Reducir los días sin contacto en negocios activos")).toBe(false);
    expect(objetivoEsAccion("Que el 100% de los negocios perdidos tengan registrada la razón de pérdida")).toBe(false);
    expect(objetivoEsAccion("Aumentar la conversión de lead a matrícula")).toBe(false);
  });

  it("marca solo los objetivos que son acciones, con su código", () => {
    const f = revisarElTextoDelDiagnostico({
      objetivos: { objetivos: [{ id: "OBJ-01", titulo: "Reducir los días sin contacto" }, { id: "OBJ-02", titulo: "Generar un pipeline" }] },
    });
    expect(f).toHaveLength(1);
    expect(f[0]).toMatchObject({ regla: "objetivo-accion", texto: "OBJ-02 Generar un pipeline" });
  });
});

describe("la escala de rendimiento (punto 6)", () => {
  it("los códigos de acción se normalizan («AC-1» = «AC-01»)", () => {
    expect(codigosDeAccion("AC-1, AC-02 y ac 3")).toEqual(["AC-01", "AC-02", "AC-03"]);
    expect([...accionesQueExisten(ACCIONES)]).toEqual(["AC-01", "AC-02"]);
  });

  it("toda dimensión debajo de Funcional cita una acción que existe", () => {
    const f = revisarElTextoDelDiagnostico({
      acciones: ACCIONES,
      rendimiento: {
        dimensiones: [
          { clave: "1.1", nombre: "Procesos y rutinas", nivel: "Inicial", acciones: "AC-01" },
          { clave: "1.2", nombre: "Tecnología", nivel: "Deficiente", acciones: "" },
          { clave: "1.3", nombre: "Datos", nivel: "Inicial", acciones: "AC-07" },
          { clave: "1.4", nombre: "Equipo", nivel: "Funcional", acciones: "" },
        ],
      },
    });
    expect(f.map((x) => `${x.texto}:${x.regla}`)).toEqual([
      "1.2 Tecnología:rendimiento-sin-accion",
      "1.3 Datos:rendimiento-accion-inexistente",
      "1.3 Datos:rendimiento-sin-accion",
    ]);
  });
});

describe("la vuelta de corrección", () => {
  it("devuelve al modelo solo la sección que falla, y se queda con lo corregido", async () => {
    const pedidos: string[] = [];
    const r = await corregirLoQueNoCumple(
      [
        { key: "desafio", data: { intro: "¿Cómo centralizamos el seguimiento?", items: [] } },
        { key: "objetivos", data: { objetivos: [{ id: "OBJ-01", titulo: "Reducir los días sin contacto" }] } },
      ],
      {
        reescribir: async (key, data, instruccion) => {
          pedidos.push(`${key}: ${instruccion}`);
          return { ...(data as object), intro: "El seguimiento depende de lo que recuerda cada ejecutivo" };
        },
      },
    );
    expect(pedidos).toHaveLength(1);
    expect(pedidos[0]).toMatch(/^desafio: /);
    expect(pedidos[0]).toContain("es una pregunta");
    expect(r.corregidas).toEqual(["desafio"]);
    expect(r.quedan).toEqual([]);
    expect((r.secciones[0].data as { intro: string }).intro).toBe("El seguimiento depende de lo que recuerda cada ejecutivo");
  });

  it("si la corrección no mejora, o vacía la sección, o falla, queda lo generado y se avisa", async () => {
    const generadas = [{ key: "desafio", data: { intro: "¿Por qué pasa?", items: [] } }];
    const igual = await corregirLoQueNoCumple(generadas, { reescribir: async (_k, d) => d });
    expect(igual.corregidas).toEqual([]);
    expect(igual.quedan.map((f) => f.regla)).toEqual(["desafio-pregunta"]);
    const vacia = await corregirLoQueNoCumple(generadas, { reescribir: async () => ({ intro: "", items: [] }) });
    expect(vacia.secciones[0].data).toEqual(generadas[0].data);
    const falla = await corregirLoQueNoCumple(generadas, {
      reescribir: async () => {
        throw new Error("sin red");
      },
    });
    expect(falla.secciones[0].data).toEqual(generadas[0].data);
  });

  it("escribe el enfoque que faltaba, con el hilo del documento en el pedido", async () => {
    let pedido = "";
    const r = await corregirLoQueNoCumple(
      [
        { key: "problema", data: { causas: [{ id: "F1", titulo: "Cada vendedor anota a su manera" }] } },
        { key: "politica_rectora", data: { intro: "", items: [] } },
      ],
      {
        reescribir: async (_k, _d, i) => {
          pedido = i;
          return { intro: "Ordenar la gestión comercial en un solo lugar y medir el avance sobre esa base.", items: [] };
        },
      },
    );
    expect(pedido).toContain("Causa F1: Cada vendedor anota a su manera");
    expect(r.corregidas).toEqual(["politica_rectora"]);
  });

  it("lo revisado por una persona cuenta para el hilo pero no se reescribe", async () => {
    const tocadas: string[] = [];
    const r = await corregirLoQueNoCumple([{ key: "objetivos", data: { objetivos: [] } }], {
      fijas: { desafio: { intro: "¿Una pregunta que la persona dejó?" } },
      reescribir: async (k, d) => {
        tocadas.push(k);
        return d;
      },
    });
    expect(tocadas).toEqual([]);
    expect(r.quedan).toEqual([]);
  });

  it("el pedido lista lo que falla y cómo se corrige", () => {
    const p = pedidoDeCorreccion(
      [{ seccion: "objetivos", regla: "objetivo-accion", texto: "OBJ-02 Generar un pipeline", detalle: "Es una acción" }],
      "Causa F1: x",
    );
    expect(p).toContain("«OBJ-02 Generar un pipeline»: Es una acción");
    expect(p).toContain("INDICADORES");
    expect(p).toContain("Causa F1: x");
  });
});

describe("lo que encontró la revisión del 3 dic", () => {
  it("la escala corregida se juzga como se va a guardar: una corrección vacía no pasa", async () => {
    const escala = {
      niveles: [{ letra: "I" as const, nombre: "Inicial" }],
      desde: "La cuenta",
      fecha: "",
      areas: [{ id: "v", nombre: "Ventas", nivel: "I" as const, puntaje: 20, capas: [], frena: null, dimensiones: [
        { clave: "1.1", nombre: "Procesos", capa: "base" as const, nivel: "I" as const, porExplorar: false, porQue: null, cita: null },
      ] }],
    };
    const generada = rendimientoConLaEscala({ dimensiones: [{ clave: "1.1", porque: "Cada vendedor a su manera", acciones: "" }] }, escala);
    const r = await corregirLoQueNoCumple(
      [{ key: "acciones", data: ACCIONES }, { key: "rendimiento", data: generada }],
      {
        // Lo que hacía el modelo sin la escala en el pedido: la sección vacía.
        reescribir: async () => ({ intro: "", dimensiones: [] }),
        normalizar: (k, nueva, antes) => (k === "rendimiento" ? rendimientoConLaEscala(conLoQueYaDecia(nueva, antes), escala) : nueva),
      },
    );
    expect(r.corregidas).toEqual([]);
    expect(r.quedan.map((f) => f.regla)).toEqual(["rendimiento-sin-accion"]);
    expect((r.secciones[1].data as { dimensiones: Array<{ porque: string }> }).dimensiones[0].porque).toBe("Cada vendedor a su manera");
    // Y una corrección que sí pone la acción, sin repetir el porqué, se acepta con el porqué de antes.
    const bien = await corregirLoQueNoCumple([{ key: "acciones", data: ACCIONES }, { key: "rendimiento", data: generada }], {
      reescribir: async () => ({ dimensiones: [{ clave: "1.1", acciones: "AC-01", nivel: "Óptimo" }] }),
      normalizar: (k, nueva, antes) => (k === "rendimiento" ? rendimientoConLaEscala(conLoQueYaDecia(nueva, antes), escala) : nueva),
    });
    expect(bien.corregidas).toEqual(["rendimiento"]);
    expect((bien.secciones[1].data as { dimensiones: Array<Record<string, string>> }).dimensiones[0]).toMatchObject({ nivel: "Inicial", porque: "Cada vendedor a su manera", acciones: "AC-01" });
  });

  it("las descripciones del problema no se marcan como solución", () => {
    expect(solucionMetida("Se pierden negocios por falta de seguimiento")).toBeNull();
    expect(solucionMetida("La gerencia necesita dos días para armar el reporte")).toBeNull();
    expect(solucionMetida("El equipo usa cinco herramientas para cotizar")).toBeNull();
    expect(solucionMetida("Necesitan un sistema que avise")).not.toBeNull();
  });
});
