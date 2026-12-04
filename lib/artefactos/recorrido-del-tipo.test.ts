/**
 * Qué documentos se recorren (y se comentan, se regeneran por partes y se firman) y qué secciones reescribe la IA en ellos:
 * una sola fuente para la pantalla y las rutas (lib/artefactos/recorrido-del-tipo.ts, revisión del 4 dic).
 */
import { describe, expect, it } from "vitest";
import { DISENO_INTEGRACION_SECTION_DEFS } from "@/components/landing/configs/diseno-integracion.defs";
import { TIPO_DISENO_DE_INTEGRACION, TIPOS } from "./tipos";
import { defsDelRecorrido, laIaReescribe, tieneRecorrido } from "./recorrido-del-tipo";

describe("el recorrido de cada tipo", () => {
  it("⛔ por ahora solo el diseño de la integración se recorre: sumar otro es decisión de producto", () => {
    expect(TIPOS.filter((t) => tieneRecorrido(t.id)).map((t) => t.id)).toEqual([TIPO_DISENO_DE_INTEGRACION]);
    expect(defsDelRecorrido("planning")).toBeNull();
    expect(tieneRecorrido("toString")).toBe(false);
  });

  it("⛔ la IA no reescribe una sección propia, el cierre ni una de otro tipo; sí las que escribe", () => {
    expect(laIaReescribe(TIPO_DISENO_DE_INTEGRACION, "tramas")).toBe(true);
    expect(laIaReescribe(TIPO_DISENO_DE_INTEGRACION, "la_historia")).toBe(true);
    expect(laIaReescribe(TIPO_DISENO_DE_INTEGRACION, "cierre")).toBe(false);
    expect(laIaReescribe(TIPO_DISENO_DE_INTEGRACION, "custom:tramas-copia")).toBe(false);
    expect(laIaReescribe(TIPO_DISENO_DE_INTEGRACION, "no_existe")).toBe(false);
    expect(laIaReescribe("planning", "pipelines")).toBe(false);
  });

  it("cuadra con las definiciones: reescribe exactamente las que la IA genera", () => {
    const generadas = DISENO_INTEGRACION_SECTION_DEFS.filter((d) => d.agentGenerated !== false && !d.ctxDriven).map((d) => d.key);
    expect(DISENO_INTEGRACION_SECTION_DEFS.map((d) => d.key).filter((k) => laIaReescribe(TIPO_DISENO_DE_INTEGRACION, k))).toEqual(generadas);
    expect(generadas.length).toBeGreaterThan(5);
  });
});
