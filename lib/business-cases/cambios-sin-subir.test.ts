import { describe, expect, it } from "vitest";
import { cambiosSinSubirEnElServidor } from "./cambios-sin-subir";

const subida = { en: "2026-11-30T21:12:56.000Z", canvasId: "p1" };
const versiones = [
  { canvasId: "p1", contentUpdatedAt: "2026-11-30T20:00:00.000Z" },
  { canvasId: "p2", contentUpdatedAt: null },
];

describe("cambiosSinSubirEnElServidor (Líneas Hospitalarias, 2 dic)", () => {
  it("la versión subida, sin editar después: al día", () => {
    expect(cambiosSinSubirEnElServidor("p1", versiones, subida)).toBe(false);
  });

  it("la versión subida, editada después por otro camino: hay cambios", () => {
    expect(cambiosSinSubirEnElServidor("p1", [{ canvasId: "p1", contentUpdatedAt: "2026-12-02T21:33:58.000Z" }], subida)).toBe(true);
  });

  it("otra versión que la subida (una nueva de «Generar», o una vieja del desplegable): hay cambios", () => {
    expect(cambiosSinSubirEnElServidor("p2", versiones, subida)).toBe(true);
  });

  it("sin saber qué versión se subió, solo cuenta la fecha; sin subida, nada", () => {
    expect(cambiosSinSubirEnElServidor("p2", versiones, { ...subida, canvasId: null })).toBe(false);
    expect(cambiosSinSubirEnElServidor("p1", versiones, null)).toBe(false);
  });
});
