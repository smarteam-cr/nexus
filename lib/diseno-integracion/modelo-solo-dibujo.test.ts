/**
 * El modelo de objetos (`di_modelo`) lleva sus dos tablas (los objetos y las asociaciones) SOLO en el editor: sirven para
 * editar el dibujo (la coordinadora, 4 dic). En el enlace del cliente y en el PDF se ve solo el dibujo.
 * components/landing/diseno-integracion/SeccionesDelDiseno.tsx › `modeloConTablas` + `ModeloSection`.
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ModeloSection, modeloConTablas } from "@/components/landing/diseno-integracion/SeccionesDelDiseno";
import type { LandingContext } from "@/components/landing/types";
import { MODELO_DE_EJEMPLO } from "./ejemplo";

const pintar = (ctx: LandingContext, editable: boolean) =>
  renderToStaticMarkup(
    createElement(ModeloSection, {
      data: MODELO_DE_EJEMPLO,
      ctx,
      editable,
      onChange: editable ? () => {} : undefined,
    } as Parameters<typeof ModeloSection>[0]),
  );

describe("las tablas del modelo de objetos", () => {
  it("la regla: editor sí; enlace y PDF no", () => {
    expect(modeloConTablas({ editable: true })).toBe(true);
    expect(modeloConTablas({ editable: false })).toBe(false);
    expect(modeloConTablas({ editable: false, pdfMode: true })).toBe(false);
    // El PDF nunca lleva controles, aunque llegara `editable`.
    expect(modeloConTablas({ editable: true, pdfMode: true })).toBe(false);
  });

  it("en el editor: el dibujo y las dos tablas", () => {
    const html = pintar({ clientName: "Ceiba" }, true);
    expect(html).toContain("<svg");
    expect(html).toContain("Los objetos");
    expect(html).toContain("Las asociaciones");
    expect(html).toContain("Llave única");
    expect(html).toContain("<table");
  });

  it("en el enlace del cliente: solo el dibujo", () => {
    const html = pintar({ clientName: "Ceiba" }, false);
    expect(html).toContain("<svg");
    expect(html).not.toContain("Los objetos");
    expect(html).not.toContain("Las asociaciones");
    expect(html).not.toContain("<table");
    // Lo del ejemplo sigue en el dibujo.
    expect(html).toContain("Negocio");
  });

  it("en el PDF: solo el dibujo", () => {
    const html = pintar({ clientName: "Ceiba", pdfMode: true }, false);
    expect(html).toContain("<svg");
    expect(html).not.toContain("<table");
    expect(html).not.toContain("Llave única");
  });
});
