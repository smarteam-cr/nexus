/** lib/conector-claude/alcance.test.ts — una conexión solo para leer no usa una herramienta que escribe (./alcance.ts). */
import { describe, expect, it } from "vitest";
import { faltaElAlcance } from "./alcance";

describe("⛔ el alcance de cada herramienta", () => {
  it("con los dos, todo", () => {
    expect(faltaElAlcance({ escribe: true }, ["nexus.leer", "nexus.guardar"])).toBeNull();
    expect(faltaElAlcance({}, ["nexus.leer", "nexus.guardar"])).toBeNull();
  });

  it("solo leer: lee, pero no escribe", () => {
    expect(faltaElAlcance({}, ["nexus.leer"])).toBeNull();
    expect(faltaElAlcance({ escribe: true }, ["nexus.leer"])).toContain("solo puede leer");
  });

  it("sin leer, nada", () => {
    expect(faltaElAlcance({}, [])).not.toBeNull();
    expect(faltaElAlcance({ escribe: true }, ["nexus.guardar"])).not.toBeNull();
  });
});
