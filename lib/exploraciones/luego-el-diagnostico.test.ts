/**
 * Si, después de leer, el servidor escribe el Diagnóstico de rendimiento (9 dic, «Generar con Nexus»). Con todo al día
 * («siPropone», revisión del 9 dic), solo si la lectura propuso algo: si no, el diagnóstico de antes sigue siendo el mismo.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { leerLuegoElDiagnostico, seEscribeElDiagnostico } from "./luego-el-diagnostico";

describe("luego el diagnóstico", () => {
  it("lee de los filtros solo un pedido válido", () => {
    expect(leerLuegoElDiagnostico(true)).toBe(true);
    expect(leerLuegoElDiagnostico("siPropone")).toBe("siPropone");
    for (const otro of [false, undefined, null, "si", 1]) expect(leerLuegoElDiagnostico(otro)).toBeNull();
  });

  it("con `true` siempre; con `siPropone`, mientras lee sí y al terminar solo si propuso algo", () => {
    expect(seEscribeElDiagnostico(true, { estado: "DONE", propuestos: 0 })).toBe(true);
    expect(seEscribeElDiagnostico("siPropone", { estado: "RUNNING", propuestos: null })).toBe(true);
    expect(seEscribeElDiagnostico("siPropone", { estado: "DONE", propuestos: 2 })).toBe(true);
    expect(seEscribeElDiagnostico("siPropone", { estado: "DONE", propuestos: 0 })).toBe(false);
    expect(seEscribeElDiagnostico("siPropone", { estado: "DONE", propuestos: null })).toBe(false);
    expect(seEscribeElDiagnostico(null, { estado: "DONE", propuestos: 5 })).toBe(false);
  });
});

describe("⛔ el paso 2 en el servidor (agente.ts, revisión del 9 dic)", () => {
  const agente = fs.readFileSync(path.resolve(__dirname, "agente.ts"), "utf8");
  const paso2 = agente.slice(agente.indexOf("async function escribirElDiagnosticoDespues("), agente.indexOf("async function escribirElDiagnosticoDespues(") + 1200);

  it("se encadena solo desde una ubicación que pidió el diagnóstico, bien o mal (lo mira adentro)", () => {
    expect(agente).toMatch(/if \(modo === "posicionar" && opts\.luegoElDiagnostico\)\s*void escribirElDiagnosticoDespues\(r\.runId, exploracionId, opts\.triggeredByEmail, opts\.luegoElDiagnostico\)/);
  });

  it("con la lectura que falló no escribe nada; con «siPropone» y nada propuesto, tampoco; si no arranca, lo anota", () => {
    expect(paso2).toMatch(/if \(run\?\.status !== "DONE"\) return;/);
    expect(paso2).toContain("if (!seEscribeElDiagnostico(pedido, { estado: run.status, propuestos: propuestosDe(run.output) })) return;");
    expect(paso2).toContain("if (!r.corrida) await anotarQueNoSeEscribio(");
    // El orden importa: primero lo que impide escribir, después lanzar.
    expect(paso2.indexOf('run?.status !== "DONE"')).toBeLessThan(paso2.indexOf("lanzarElResumenDeLaEscala({"));
    expect(paso2.indexOf("seEscribeElDiagnostico(")).toBeLessThan(paso2.indexOf("lanzarElResumenDeLaEscala({"));
  });
});
