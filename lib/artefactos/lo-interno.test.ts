/**
 * lib/artefactos/lo-interno.test.ts — lo que es solo para el equipo en un documento del motor (12 dic): una sola lista por
 * tipo, y ninguna de sus secciones llega al enlace del cliente, al PDF ni a la foto de un documento de la empresa.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { esSeccionInterna, SECCIONES_INTERNAS } from "./lo-interno";
import { seccionesQueSalenPorElEnlace } from "./secciones-del-enlace";
import { TIPO_DISENO_DE_INTEGRACION } from "./tipos";

const raiz = path.resolve(__dirname, "../..");
const leer = (rel: string) => fs.readFileSync(path.join(raiz, rel), "utf8");

describe("lo interno del motor", () => {
  it("los pendientes técnicos del diseño de la integración son del equipo, y sus copias también", () => {
    expect(SECCIONES_INTERNAS[TIPO_DISENO_DE_INTEGRACION]).toContain("pendientes_tecnicos");
    expect(esSeccionInterna(TIPO_DISENO_DE_INTEGRACION, "pendientes_tecnicos")).toBe(true);
    expect(esSeccionInterna(TIPO_DISENO_DE_INTEGRACION, "lo_que_tienen_que_entregarnos")).toBe(false);
    expect(esSeccionInterna(null, "pendientes_tecnicos")).toBe(false);
  });

  it("⛔ ninguna sección interna sale por el enlace del cliente, en ningún tipo", () => {
    for (const [tipo, keys] of Object.entries(SECCIONES_INTERNAS)) {
      const sale = seccionesQueSalenPorElEnlace(tipo);
      for (const k of keys) expect(sale(k), `${tipo} › ${k}`).toBe(false);
    }
  });

  it("⛔ el PDF, la foto de un documento de la empresa y su enlace la sacan del lado del servidor (escaneo estructural)", () => {
    const pdf = leer("lib/print/load-doc.ts");
    expect(pdf.match(/esSeccionInterna\(/g)?.length ?? 0).toBeGreaterThanOrEqual(2);
    expect(pdf).toContain("!esSeccionInterna(tipoDeLaCopia, s.key)");
    expect(pdf).toContain("!esSeccionInterna(tipo.slugDeLaEmpresa, s.key)");
    expect(leer("lib/clients/documentos-de-la-empresa-compartir.ts")).toContain("!esSeccionInterna(canvas.slug, s.key)");
    expect(leer("lib/external/documento-de-la-empresa-view.ts")).toContain("!esSeccionInterna(c.slug, s.key)");
    expect(leer("lib/artefactos/secciones-del-enlace.ts")).toContain("if (esSeccionInterna(tipo, key)) return false;");
  });

  it("en el editor, una sección interna lleva el rótulo «Solo para el equipo», y solo en el editor", () => {
    const vista = leer("components/landing/LandingView.tsx");
    expect(vista).toContain("{editable && def.soloParaElEquipo && <span className=\"stl-interno\">{ROTULO_INTERNO}</span>}");
    expect(leer("components/artefactos/ArtefactoWorkspace.tsx")).toContain("esSeccionInterna(tipo, d.key) ? { ...d, soloParaElEquipo: true } : d");
  });
});
