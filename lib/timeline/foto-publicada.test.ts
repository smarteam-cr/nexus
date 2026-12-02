import { describe, it, expect } from "vitest";
import { fotoPublicadaSinTareas, publicadoConTareas } from "./foto-publicada";

describe("publicadoConTareas (Total Finco, 2 dic 2026)", () => {
  const fase = (tasks?: unknown) => ({ id: "f", name: "Fase", tasks });

  it("sin publicar: nada que cuidar", () => {
    expect(publicadoConTareas(null)).toBe(false);
    expect(publicadoConTareas(undefined)).toBe(false);
  });

  it("publicado solo con fases (Total Finco): nada que cuidar, «Generar» vuelve", () => {
    expect(publicadoConTareas({ phases: [fase([]), fase([])] })).toBe(false);
    expect(publicadoConTareas({ phases: [fase(undefined)] })).toBe(false);
    expect(fotoPublicadaSinTareas({ phases: [fase([])] })).toBe(true);
  });

  it("publicado con tareas: se cuida, aunque después se borren de la pantalla", () => {
    expect(publicadoConTareas({ phases: [fase([]), fase([{ id: "t" }])] })).toBe(true);
  });

  it("una foto que no se sabe leer cuenta como con tareas", () => {
    expect(publicadoConTareas({})).toBe(true);
    expect(publicadoConTareas("x")).toBe(true);
    expect(publicadoConTareas({ phases: [fase("raro")] })).toBe(true);
    expect(publicadoConTareas({ phases: [null] })).toBe(true);
  });
});
