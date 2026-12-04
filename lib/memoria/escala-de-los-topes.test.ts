/**
 * lib/memoria/escala-de-los-topes.test.ts — la memoria que lee el conector de Claude va al triple de los topes de un
 * prompt (`escalaDeLosTopes`, 2026-12-03, docs/plan-conector-claude.md › «Lo que mostró la fase 0»), y NINGÚN otro
 * lector cambia: sus pedidos a la IA no pueden crecer sin aviso.
 */
import { describe, expect, it } from "vitest";
import { TOPES_DE_LA_MEMORIA, topesDeLasPartes } from "./armar";
import { CONSUMIDORES_DE_LA_MEMORIA } from "./consumidores";

describe("la escala de los topes de la memoria", () => {
  it("sin escala, los topes de siempre (el mismo objeto)", () => {
    expect(topesDeLasPartes()).toBe(TOPES_DE_LA_MEMORIA.partes);
    expect(topesDeLasPartes(1)).toBe(TOPES_DE_LA_MEMORIA.partes);
  });

  it("al triple, cada parte al triple", () => {
    const t = topesDeLasPartes(3);
    for (const [k, v] of Object.entries(TOPES_DE_LA_MEMORIA.partes)) expect(t[k as keyof typeof t], k).toBe(v * 3);
  });

  it("⛔ solo el conector lee más: los demás lectores, con los topes de un prompt", () => {
    const conEscala = Object.entries(CONSUMIDORES_DE_LA_MEMORIA)
      .filter(([, c]) => c.escalaDeLosTopes !== undefined && c.escalaDeLosTopes !== 1)
      .map(([lector, c]) => [lector, c.escalaDeLosTopes]);
    expect(conEscala).toEqual([["conector", 3]]);
  });
});
