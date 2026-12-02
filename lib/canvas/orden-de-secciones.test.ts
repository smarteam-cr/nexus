import { describe, expect, it } from "vitest";
import { ordenConLoPrevio } from "./orden-de-secciones";

const k = (...keys: string[]) => keys.map((key) => ({ key }));
const keys = (xs: { key: string }[]) => xs.map((x) => x.key);

describe("ordenConLoPrevio", () => {
  it("sin orden previo, el del template", () => {
    expect(keys(ordenConLoPrevio(k("a", "b", "c")))).toEqual(["a", "b", "c"]);
  });

  it("una sección nueva del template va detrás de la que la precede, no al final (la Fase 2)", () => {
    const plantilla = k("hero", "casos_de_uso", "casos_fase_2", "roi", "inversion", "cta", "arquitectura");
    const previo = ["hero", "casos_de_uso", "roi", "inversion", "cta", "arquitectura"];
    expect(keys(ordenConLoPrevio(plantilla, previo))).toEqual(["hero", "casos_de_uso", "casos_fase_2", "roi", "inversion", "cta", "arquitectura"]);
  });

  it("respeta el arrastre del CSE y pone la nueva detrás de su antecesora donde quedó", () => {
    const plantilla = k("a", "b", "nueva", "c");
    expect(keys(ordenConLoPrevio(plantilla, ["c", "b", "a"]))).toEqual(["c", "b", "nueva", "a"]);
  });

  it("varias nuevas seguidas conservan su orden; sin antecesora, al principio", () => {
    expect(keys(ordenConLoPrevio(k("n0", "a", "n1", "n2", "b"), ["a", "b"]))).toEqual(["n0", "a", "n1", "n2", "b"]);
  });
});
