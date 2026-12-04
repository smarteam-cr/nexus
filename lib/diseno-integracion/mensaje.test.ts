/**
 * lib/diseno-integracion/mensaje.test.ts — lo propio del mensaje del Diseño de la integración (4 dic): la reunión de
 * handoff manda y está marcada, es de puertas adentro, sin montos; lo que falta tiene su regla; y regenerar una sección dice
 * cuál, qué faltaba y lo que agregó la persona.
 */
import { describe, expect, it } from "vitest";
import { quitarMontos } from "@/lib/handoff/lo-comprado";
import { DISENO_INTEGRACION_TEMPLATE } from "@/components/landing/configs/diseno-integracion.defs";
import { MARCA_DE_LA_FUENTE_PRINCIPAL, REGLA_DE_LO_QUE_FALTA, bloqueDeLaFuentePrincipal, pedidoDeUnaSeccion } from "./mensaje";

describe("la fuente principal del diseño", () => {
  it("⭐ con la reunión de handoff: marcada, manda, de puertas adentro y con la regla de lo que la contradice", () => {
    const b = bloqueDeLaFuentePrincipal([{ titulo: "Sales & Service Handoff | CEMACO", fecha: "2026-10-01", texto: "El POS manda la venta." }]);
    expect(b).toContain(MARCA_DE_LA_FUENTE_PRINCIPAL);
    expect(b).toContain("manda sobre todo lo demás");
    expect(b).toContain("### [PUERTAS ADENTRO] Sales & Service Handoff | CEMACO — 2026-10-01");
    expect(b).toContain("El POS manda la venta.");
    expect(b).toContain("⚠️ Por validar");
  });

  it("sin la reunión lo dice, sin la marca, y manda lo que falta a `__faltas`", () => {
    const b = bloqueDeLaFuentePrincipal([]);
    expect(b).not.toContain(MARCA_DE_LA_FUENTE_PRINCIPAL);
    expect(b).toContain("No encontramos la reunión interna de handoff");
    expect(b).toContain("__faltas");
  });

  it("⛔ los montos salen del texto de la reunión sin cortar lo demás", () => {
    const t = quitarMontos("Lo cerramos por US$3,800 al mes y el POS manda el DPI.\nSegunda línea: ₡150.000 de setup.");
    expect(t).not.toMatch(/3,800|150\.000/);
    expect(t).toContain("el POS manda el DPI");
    expect(t).toContain("Segunda línea");
  });
});

describe("lo que falta y regenerar una sección", () => {
  it("el template del diseño le pide a la IA `__faltas` (qué falta y a quién preguntárselo), solo para el equipo", () => {
    expect(DISENO_INTEGRACION_TEMPLATE.agentIntro).toContain(REGLA_DE_LO_QUE_FALTA);
    expect(REGLA_DE_LO_QUE_FALTA).toContain('"__faltas"');
    expect(REGLA_DE_LO_QUE_FALTA).toContain("A QUIÉN preguntárselo");
    expect(REGLA_DE_LO_QUE_FALTA).toContain("nunca el cliente");
  });

  it("el pedido de una sección dice cuál, lo que faltaba y lo que agregó el equipo como fuente", () => {
    const p = pedidoDeUnaSeccion({ label: "Las tramas", falta: "Falta el formato de la factura.", contexto: "La factura sale del ERP en XML." });
    expect(p).toContain("REGENERAS SOLO LA SECCIÓN «Las tramas»");
    expect(p).toContain("Lo que la versión anterior dijo que faltaba: Falta el formato de la factura.");
    expect(p).toContain("LO QUE AGREGÓ EL EQUIPO PARA ESTA SECCIÓN");
    expect(p).toContain("La factura sale del ERP en XML.");
    const solo = pedidoDeUnaSeccion({ label: "Las tramas", falta: null, contexto: "  " });
    expect(solo).not.toContain("LO QUE AGREGÓ EL EQUIPO");
    expect(solo).not.toContain("dijo que faltaba");
  });
});
