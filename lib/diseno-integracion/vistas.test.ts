/**
 * Las dos vistas del diseño de la integración (lib/diseno-integracion/vistas.ts): qué sección sale en qué pestaña y que
 * reordenar una pestaña no desordene la otra.
 */
import { describe, expect, it } from "vitest";
import { configDeLaVista, ordenDespuesDeReordenarLaVista, seccionesDeLaVista, tieneVistas, vistasDeLasSecciones } from "./vistas";
import type { VistaDeLaSeccion } from "@/components/landing/types";

const s = (key: string, vista?: VistaDeLaSeccion) => ({ key, vista });

describe("la vista de cada sección", () => {
  it("la de su definición; la portada en las dos", () => {
    const v = vistasDeLasSecciones([s("portada", "ambas"), s("que_cambia", "negocio"), s("tramas", "tecnica")]);
    expect([...v.entries()]).toEqual([
      ["portada", "ambas"],
      ["que_cambia", "negocio"],
      ["tramas", "tecnica"],
    ]);
  });

  it("una sección creada (sin definición) toma la vista de la que la precede, y sin ninguna antes, la del negocio", () => {
    const v = vistasDeLasSecciones([s("portada", "ambas"), s("custom:tabla:a"), s("tramas", "tecnica"), s("custom:tabla:b"), s("cierre", "tecnica")]);
    expect(v.get("custom:tabla:a")).toBe("negocio");
    expect(v.get("custom:tabla:b")).toBe("tecnica");
  });

  it("la portada no le pasa su «ambas» a la creada que la sigue", () => {
    const v = vistasDeLasSecciones([s("reglas", "tecnica"), s("portada", "ambas"), s("custom:x")]);
    expect(v.get("custom:x")).toBe("tecnica");
  });
});

describe("las secciones de una pestaña", () => {
  const todas = [s("portada", "ambas"), s("que_cambia", "negocio"), s("custom:n"), s("tramas", "tecnica"), s("custom:t"), s("cierre", "tecnica")];

  it("cada pestaña lleva las suyas y la portada, en el orden del documento", () => {
    expect(seccionesDeLaVista(todas, "negocio").map((x) => x.key)).toEqual(["portada", "que_cambia", "custom:n"]);
    expect(seccionesDeLaVista(todas, "tecnica").map((x) => x.key)).toEqual(["portada", "tramas", "custom:t", "cierre"]);
  });

  it("entre las dos pestañas no se pierde ni se repite nada (salvo la portada, que va en las dos)", () => {
    const juntas = [...seccionesDeLaVista(todas, "negocio"), ...seccionesDeLaVista(todas, "tecnica")].map((x) => x.key);
    expect(juntas.filter((k) => k !== "portada").sort()).toEqual(todas.map((x) => x.key).filter((k) => k !== "portada").sort());
  });

  it("configDeLaVista conserva el resto de la config", () => {
    const c = configDeLaVista({ type: "diseno-integracion", sections: todas }, "tecnica");
    expect(c.type).toBe("diseno-integracion");
    expect(c.sections.map((x) => x.key)).toEqual(["portada", "tramas", "custom:t", "cierre"]);
  });

  it("un documento sin vistas no tiene pestañas", () => {
    expect(tieneVistas([s("a"), s("b")])).toBe(false);
    expect(tieneVistas(todas)).toBe(true);
  });
});

describe("reordenar una pestaña", () => {
  it("las secciones de la otra pestaña se quedan en sus lugares", () => {
    const todas = ["n1", "n2", "n3", "t1", "t2", "t3"];
    expect(ordenDespuesDeReordenarLaVista(todas, ["t3", "t1", "t2"])).toEqual(["n1", "n2", "n3", "t3", "t1", "t2"]);
    expect(ordenDespuesDeReordenarLaVista(todas, ["n2", "n1", "n3"])).toEqual(["n2", "n1", "n3", "t1", "t2", "t3"]);
  });

  it("una key ajena se ignora y no se pierde ninguna del documento", () => {
    const todas = ["n1", "n2", "t1"];
    const r = ordenDespuesDeReordenarLaVista(todas, ["n2", "inventada", "n1"]);
    expect(r).toEqual(["n2", "n1", "t1"]);
    expect([...r].sort()).toEqual([...todas].sort());
  });
});
