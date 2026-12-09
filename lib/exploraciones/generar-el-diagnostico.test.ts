/**
 * «Generar con Nexus» en un clic (9 dic): sus dos pasos como una sola cosa para la persona, y la espera entre los dos.
 */
import { describe, expect, it } from "vitest";
import type { CorridaDelResumen } from "./corrida-del-resumen";
import { avisoAlTerminarElDiagnostico, crearEsperaDelResumen, enQueVaGenerar, esLaDeLaUbicacion } from "./generar-el-diagnostico";
import type { CorridaEnCurso } from "./seguimiento-de-corrida";

const ubicar = (parcial: Partial<CorridaEnCurso> = {}): CorridaEnCurso => ({
  id: "u1",
  modo: "posicionar",
  estado: "RUNNING",
  etiqueta: null,
  fase: "Leyendo las reuniones",
  empezo: "2026-12-09T10:00:00.000Z",
  termino: null,
  propuestos: null,
  nadaNuevo: false,
  error: null,
  luegoElDiagnostico: true,
  ...parcial,
});
const resumen = (parcial: Partial<CorridaDelResumen> = {}): CorridaDelResumen => ({
  id: "r1",
  estado: "RUNNING",
  fase: "Escribiendo el problema principal",
  empezo: "2026-12-09T10:01:10.000Z",
  termino: null,
  error: null,
  descartados: [],
  segundos: null,
  ...parcial,
});
const NADA = { leer: false, escribir: false };

describe("en qué va", () => {
  it("leyendo: paso 1 de 2, con la fase real y desde que empezó", () => {
    expect(enQueVaGenerar({ ubicar: ubicar(), resumen: null, esperando: null, lanzando: NADA })).toEqual({
      pasos: ["leer", "escribir"],
      actual: "leer",
      fase: "Leyendo las reuniones",
      desde: "2026-12-09T10:00:00.000Z",
    });
  });

  it("entre los dos pasos (la ubicación terminó y el Resumen no aparece todavía): paso 2, empezando", () => {
    const u = ubicar({ estado: "DONE", termino: "2026-12-09T10:01:00.000Z" });
    expect(enQueVaGenerar({ ubicar: u, resumen: null, esperando: "u1", lanzando: NADA })).toMatchObject({ actual: "escribir", fase: "Empezando…", desde: u.empezo });
    // Sin esperarlo (la pantalla abrió después), no inventa un paso.
    expect(enQueVaGenerar({ ubicar: u, resumen: null, esperando: null, lanzando: NADA })).toBeNull();
  });

  it("escribiendo el Resumen de esa ubicación: paso 2 de 2, contando desde el primer paso", () => {
    const u = ubicar({ estado: "DONE", termino: "2026-12-09T10:01:00.000Z" });
    expect(enQueVaGenerar({ ubicar: u, resumen: resumen(), esperando: null, lanzando: NADA })).toEqual({
      pasos: ["leer", "escribir"],
      actual: "escribir",
      fase: "Escribiendo el problema principal",
      desde: u.empezo,
    });
  });

  it("un Resumen pedido solo (sin nada nuevo que leer), o mucho después de la última lectura: un solo paso, desde que empezó", () => {
    const vieja = ubicar({ estado: "DONE", termino: "2026-12-09T08:01:00.000Z", empezo: "2026-12-09T08:00:00.000Z" });
    expect(enQueVaGenerar({ ubicar: vieja, resumen: resumen(), esperando: null, lanzando: NADA })).toMatchObject({ pasos: ["escribir"], desde: "2026-12-09T10:01:10.000Z" });
    expect(enQueVaGenerar({ ubicar: null, resumen: resumen(), esperando: null, lanzando: NADA })).toMatchObject({ pasos: ["escribir"] });
  });

  it("una lectura sin el diagnóstico (otra pieza del agente, una reunión suelta) no es «Generar»: un solo paso; otro modo, nada", () => {
    expect(enQueVaGenerar({ ubicar: ubicar({ luegoElDiagnostico: undefined }), resumen: null, esperando: null, lanzando: NADA })).toMatchObject({ pasos: ["leer"] });
    expect(enQueVaGenerar({ ubicar: ubicar({ modo: "leer" }), resumen: null, esperando: null, lanzando: NADA })).toBeNull();
  });

  it("un Resumen detenido no está corriendo; mientras se pide, «Empezando…»", () => {
    expect(enQueVaGenerar({ ubicar: null, resumen: resumen({ detenida: true }), esperando: null, lanzando: NADA })).toBeNull();
    expect(enQueVaGenerar({ ubicar: null, resumen: null, esperando: null, lanzando: { leer: true, escribir: false } })).toMatchObject({ pasos: ["leer", "escribir"], desde: null });
    expect(enQueVaGenerar({ ubicar: null, resumen: null, esperando: null, lanzando: { leer: false, escribir: true } })).toMatchObject({ pasos: ["escribir"] });
  });
});

describe("¿es el Resumen de esta ubicación?", () => {
  const u = ubicar({ estado: "DONE", termino: "2026-12-09T10:01:00.000Z" });
  it("el que empezó después de ella y enseguida de que terminó", () => {
    expect(esLaDeLaUbicacion(resumen(), u)).toBe(true);
    expect(esLaDeLaUbicacion(resumen({ empezo: "2026-12-09T09:59:00.000Z" }), u)).toBe(false);
    expect(esLaDeLaUbicacion(resumen({ empezo: "2026-12-09T10:30:00.000Z" }), u)).toBe(false);
    expect(esLaDeLaUbicacion(null, u)).toBe(false);
    // Mientras la ubicación corre, cualquiera posterior.
    expect(esLaDeLaUbicacion(resumen(), ubicar())).toBe(true);
  });
});

describe("la espera entre los dos pasos", () => {
  function red(respuestas: (CorridaDelResumen | null)[]) {
    let ultima: CorridaDelResumen | null = null;
    let i = 0;
    const esperas: number[] = [];
    return {
      esperas,
      mirar: async () => {
        ultima = respuestas[Math.min(i, respuestas.length - 1)];
        i++;
      },
      ultima: () => ultima,
      esperar: async (ms: number) => {
        esperas.push(ms);
      },
      vueltas: () => i,
    };
  }

  it("una ubicación que se vio correr y terminó bien: espera su Resumen hasta que termina, y avisa una sola vez", async () => {
    const r = red([resumen({ empezo: "2026-12-09T09:00:00.000Z", estado: "DONE" }), null, resumen({ estado: "DONE", termino: "2026-12-09T10:04:00.000Z" })]);
    const espera = crearEsperaDelResumen(r);
    expect(await espera.notar(ubicar())).toBeNull();
    const vistas: (string | null)[] = [];
    espera.suscribir(() => vistas.push(espera.esperando()));
    const fin = ubicar({ estado: "DONE", termino: "2026-12-09T10:01:00.000Z" });
    const terminado = await espera.notar(fin);
    expect(terminado).toMatchObject({ id: "r1", estado: "DONE" });
    expect(vistas).toEqual(["u1", null]);
    expect(r.esperas).toEqual([3000, 3000]);
    // La misma ubicación otra vez (otra pieza que la ve): nada.
    expect(await espera.notar(fin)).toBeNull();
  });

  it("una que ya había terminado al abrir, una que falló o una que no pidió el diagnóstico: no se espera nada", async () => {
    const r = red([resumen()]);
    const espera = crearEsperaDelResumen(r);
    expect(await espera.notar(ubicar({ estado: "DONE" }))).toBeNull();
    expect(await espera.notar(ubicar({ id: "u2" }))).toBeNull();
    expect(await espera.notar(ubicar({ id: "u2", estado: "ERROR" }))).toBeNull();
    expect(await espera.notar(ubicar({ id: "u3", luegoElDiagnostico: undefined }))).toBeNull();
    expect(await espera.notar(ubicar({ id: "u3", luegoElDiagnostico: undefined, estado: "DONE" }))).toBeNull();
    expect(r.vueltas()).toBe(0);
  });

  it("si el Resumen no aparece en dos minutos, deja de esperar sin romper nada", async () => {
    const r = red([null]);
    const espera = crearEsperaDelResumen(r);
    await espera.notar(ubicar());
    expect(await espera.notar(ubicar({ estado: "DONE", termino: "2026-12-09T10:01:00.000Z" }))).toBeNull();
    expect(espera.esperando()).toBeNull();
    expect(r.vueltas()).toBe(40);
  });

  it("el aviso al terminar: listo para revisar y publicar, o por qué no se escribió", () => {
    expect(avisoAlTerminarElDiagnostico(resumen({ estado: "DONE" }), "3 min 40 s")).toEqual({
      tipo: "ok",
      texto: "El diagnóstico está listo (3 min 40 s): revísalo y publícalo cuando esté bien.",
    });
    expect(avisoAlTerminarElDiagnostico(resumen({ estado: "ERROR", error: "Nexus no reconoce a nadie de la empresa." }), "1 min")).toEqual({
      tipo: "error",
      texto: "No se escribió el diagnóstico: Nexus no reconoce a nadie de la empresa.",
    });
  });
});
