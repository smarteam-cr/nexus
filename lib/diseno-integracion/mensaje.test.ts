/**
 * lib/diseno-integracion/mensaje.test.ts — lo propio del mensaje del Diseño de la integración (4 dic): la reunión de
 * handoff manda y está marcada, es de puertas adentro, sin montos; lo que falta tiene su regla; y regenerar una sección dice
 * cuál, qué faltaba y lo que agregó la persona.
 */
import { describe, expect, it } from "vitest";
import { quitarMontos } from "@/lib/handoff/lo-comprado";
import { DISENO_INTEGRACION_TEMPLATE } from "@/components/landing/configs/diseno-integracion.defs";
import {
  MARCA_DE_LA_FUENTE_PRINCIPAL,
  REGLA_DE_LO_QUE_FALTA,
  TOPE_DEL_DOCUMENTO_ACTUAL,
  avisoSinLaReunionDeHandoff,
  bloqueDeLaFuentePrincipal,
  bloqueDelDocumentoComoEsta,
  pedidoDeLasSecciones,
  pedidoDeUnaSeccion,
} from "./mensaje";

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
    expect(b).toBe(avisoSinLaReunionDeHandoff());
  });

  it("la de la empresa (no ligada a este proyecto) lo dice; la del proyecto no", () => {
    const r = [{ titulo: "Sales & Service Handoff | CEMACO", fecha: "2026-10-01", texto: "El POS manda la venta." }];
    expect(bloqueDeLaFuentePrincipal(r, { deLaEmpresa: true })).toContain("NO está ligada a este proyecto");
    expect(bloqueDeLaFuentePrincipal(r)).not.toContain("NO está ligada a este proyecto");
  });

  it("⛔ un solo orden de fuentes: la reunión manda salvo lo que el equipo agregue o corrija para una sección (no se contradicen)", () => {
    const b = bloqueDeLaFuentePrincipal([{ titulo: "H", fecha: "2026-10-01", texto: "x" }]);
    expect(b).toContain("salvo lo que el equipo agregue o corrija para una sección");
    expect(pedidoDeUnaSeccion({ label: "L", falta: null, contexto: "C" })).toContain("gana lo del equipo");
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

describe("⛔ el documento como está, al regenerar una parte (revisión del 4 dic)", () => {
  const secciones = [
    { label: "La historia de un caso", data: { persona: "Ana", compra: "#48213", __falta: "Falta el ERP.", __porQueVacia: "x", diagram: { nodes: [1] } } },
    { label: "Palabras que se confunden", data: { items: [{ termino: "Factura", __interno: "y" }] } },
    { label: "Vacía", data: {} },
    { label: "Solo aviso", data: { __falta: "Falta todo." } },
  ];

  it("lleva lo que dicen hoy las demás (la persona de ejemplo, sus números), sin lo que es del equipo ni el dibujo", () => {
    const b = bloqueDelDocumentoComoEsta(secciones);
    expect(b).toContain("EL DOCUMENTO COMO ESTÁ");
    expect(b).toContain("MISMA persona de ejemplo");
    expect(b).toContain("«La historia de un caso»");
    expect(b).toContain("Ana");
    expect(b).toContain("#48213");
    expect(b).toContain("Factura");
    expect(b).not.toMatch(/"__|__porQueVacia|__interno|Falta el ERP|nodes/);
    expect(b).not.toContain("«Vacía»");
    expect(b).not.toContain("«Solo aviso»");
    expect(bloqueDelDocumentoComoEsta([{ label: "Vacía", data: {} }])).toBe("");
  });

  it("tiene tope: un documento enorme no se paga entero", () => {
    const grandes = Array.from({ length: 30 }, (_, i) => ({ label: `S${i}`, data: { texto: "x".repeat(10_000) } }));
    expect(bloqueDelDocumentoComoEsta(grandes).length).toBeLessThanOrEqual(TOPE_DEL_DOCUMENTO_ACTUAL + 1_000);
  });

  it("va en el pedido de una sección y en el de las comentadas", () => {
    const doc = bloqueDelDocumentoComoEsta(secciones);
    expect(pedidoDeUnaSeccion({ label: "Las tramas", falta: null, contexto: null, documento: doc })).toContain("Ana");
    expect(pedidoDeLasSecciones([{ label: "Las tramas", falta: null, comentarios: "Falta el ERP" }], doc)).toContain("Ana");
    expect(pedidoDeUnaSeccion({ label: "Las tramas", falta: null, contexto: null })).not.toContain("=== EL DOCUMENTO COMO ESTÁ");
  });
});
