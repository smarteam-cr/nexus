/**
 * lib/planificacion/pipelines.test.ts — los pipelines separan los leads de los negocios (2026-12-03) y el color de cada etapa.
 * Los casos salen de planificaciones reales leídas de producción el 3 dic (solo lectura): Secure Title (el ejemplo de Elías),
 * RC Inmobiliaria, Total Finco, Wherex y Cemaco.
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  ETAPAS_DE_LEADS,
  TONOS_DE_ETAPA,
  esDePrecalificacion,
  etapaDeLeads,
  puenteHaciaLosNegocios,
  separarLeadsDeNegocios,
  tonosDeEtapas,
  tipoDePipeline,
} from "./pipelines";
import type { EtapaDePipeline, Pipeline } from "./secciones";

const e = (etapa: string, extra: Partial<EtapaDePipeline> = {}): EtapaDePipeline => ({ etapa, entraCuando: "", ...extra });
const nombres = (p: Pipeline) => p.etapas.map((x) => x.etapa);
const LAS_5 = ETAPAS_DE_LEADS.map((x) => x.etapa);

describe("las etapas de precalificación", () => {
  it("reconoce a cuál de las 5 de HubSpot corresponde cada nombre", () => {
    expect(etapaDeLeads("Prospecto identificado")).toBe("nuevo");
    expect(etapaDeLeads("Lead registrado")).toBe("nuevo");
    expect(etapaDeLeads("Nuevo lead")).toBe("nuevo");
    expect(etapaDeLeads("En secuencia")).toBe("intentando");
    expect(etapaDeLeads("Contactación")).toBe("intentando");
    expect(etapaDeLeads("Primer contacto realizado")).toBe("conectado");
    expect(etapaDeLeads("Contactado")).toBe("conectado");
    expect(etapaDeLeads("En calificación")).toBe("conectado");
    expect(etapaDeLeads("Calificado")).toBe("calificado");
    expect(etapaDeLeads("Oportunidad identificada")).toBe("calificado");
    expect(etapaDeLeads("Convertido")).toBe("calificado");
    expect(etapaDeLeads("No calificado")).toBe("descalificado");
    expect(etapaDeLeads("Descalificado")).toBe("descalificado");
    expect(etapaDeLeads("No aplica", "perdido")).toBe("descalificado");
    expect(etapaDeLeads("Perdido", "perdido")).toBe("descalificado");
    // «Lead perdido» no es «Nuevo» por decir «lead»: la razón de pérdida no puede quedar como criterio de entrada.
    expect(etapaDeLeads("Lead perdido", "perdido")).toBe("descalificado");
    expect(etapaDeLeads("Prospecto perdido")).toBe("descalificado");
    expect(etapaDeLeads("Precalificación")).toBe("conectado");
    // Lo propio del cliente no es ninguna de las 5.
    expect(etapaDeLeads("Caliente")).toBeNull();
    expect(etapaDeLeads("Reciclado")).toBeNull();
    expect(etapaDeLeads("Reunión agendada")).toBeNull();
  });

  it("en un pipeline de negocios es más estricta: una oportunidad real no se muda", () => {
    expect(esDePrecalificacion("Prospecto identificado")).toBe(true);
    expect(esDePrecalificacion("Primer contacto realizado")).toBe(true);
    expect(esDePrecalificacion("Lead calificado")).toBe(true);
    expect(esDePrecalificacion("Cotización enviada")).toBe(false);
    expect(esDePrecalificacion("Reunión agendada")).toBe(false);
    expect(esDePrecalificacion("Oportunidad identificada")).toBe(false);
    expect(esDePrecalificacion("Calificado para comprar")).toBe(false);
    expect(esDePrecalificacion("Nuevo")).toBe(false);
    expect(esDePrecalificacion("Transacción recibida")).toBe(false);
    expect(esDePrecalificacion("Cierre perdido")).toBe(false);
    // Lo que encontró la revisión del 3 dic: «registrado» o «identificado» solos son del negocio.
    expect(esDePrecalificacion("Pedido registrado")).toBe(false);
    expect(esDePrecalificacion("Solicitud registrada")).toBe(false);
    expect(esDePrecalificacion("Necesidad identificada")).toBe(false);
    expect(esDePrecalificacion("En evaluación")).toBe(false);
    expect(esDePrecalificacion("Precalificación")).toBe(true);
    // Segunda vuelta: un paso del negocio que nombra al prospecto se queda; la precalificación con otra palabra, sale.
    for (const n of ["Reunión agendada con el prospecto", "Demo con el lead", "Propuesta enviada al prospecto", "Diagnóstico del prospecto", "Calificado para compra"]) {
      expect(esDePrecalificacion(n), n).toBe(false);
    }
    for (const n of ["Prospecto interesado", "Lead interesado", "Lead sin respuesta", "Lead en evaluación", "Lead aceptado"]) {
      expect(esDePrecalificacion(n), n).toBe(true);
      expect(etapaDeLeads(n), n).not.toBeNull();
    }
  });

  it("una sola lista: lo que sale del pipeline de negocios siempre cae en una de las 5", () => {
    const nombres = ["Prospecto identificado", "Primer contacto realizado", "Lead calificado", "Precalificación", "En calificación", "Calificado", "Contactado",
      "Cliente contactado", "Intentando contactar", "Por contactar", "Descalificado", "No calificado", "Lead", "Prospecto", "Conectado", "En secuencia"];
    for (const n of nombres) {
      expect(esDePrecalificacion(n), n).toBe(true);
      expect(etapaDeLeads(n), n).not.toBeNull();
    }
  });

  it("con «otro» solo el objeto cambia el tipo, nunca el nombre", () => {
    expect(tipoDePipeline({ tipo: "otro", nombre: "Prospección", objeto: "Lead" })).toBe("leads");
    expect(tipoDePipeline({ tipo: "otro", nombre: "Comercial regional", objeto: "Negocio · transacción" })).toBe("ventas");
    expect(tipoDePipeline({ tipo: "otro", nombre: "Postventa", objeto: "" })).toBe("otro");
    expect(tipoDePipeline({ tipo: "", nombre: "Pipeline de ventas", objeto: "" })).toBe("ventas");
    expect(tipoDePipeline({ tipo: "ventas", nombre: "x", objeto: "Lead" })).toBe("ventas");
  });
});

describe("separarLeadsDeNegocios", () => {
  it("Secure Title: la precalificación sale del pipeline comercial y el de negocios empieza en la cotización", () => {
    const r = separarLeadsDeNegocios({
      pipelines: [
        {
          tipo: "ventas",
          nombre: "Pipeline comercial regional",
          objeto: "Negocio · transacción inmobiliaria",
          etapas: [
            e("Prospecto identificado", { entraCuando: "Se registra el contacto de la oportunidad", origen: "acordado" }),
            e("Primer contacto realizado", { entraCuando: "El agente habló con el cliente", origen: "acordado" }),
            e("Cotización enviada", { origen: "acordado" }),
            e("Negociación / Ajuste"),
            e("Cerrado Ganado", { cierre: "ganado" }),
            e("Cerrado Perdido", { cierre: "perdido" }),
          ],
        },
      ],
    });
    expect(r.pipelines.map((p) => p.tipo)).toEqual(["leads", "ventas"]);
    const [leads, negocios] = r.pipelines;
    expect(nombres(leads)).toEqual(LAS_5);
    expect(nombres(negocios)).toEqual(["Cotización enviada", "Negociación / Ajuste", "Cerrado Ganado", "Cerrado Perdido"]);
    // Lo del cliente se conserva como criterio de la etapa de HubSpot que le corresponde.
    expect(leads.etapas[0].entraCuando).toBe("«Prospecto identificado»: Se registra el contacto de la oportunidad");
    expect(leads.etapas[0].origen).toBe("acordado");
    expect(leads.etapas[2].entraCuando).toContain("«Primer contacto realizado»");
    // La que nadie escribió es la definición de HubSpot, como propuesta.
    expect(leads.etapas[1].origen).toBe("propuesta");
    // Calificado cierra el lead; en qué pipeline se crea el negocio lo dice el puente, calculado al pintar.
    expect(leads.etapas[3]).toMatchObject({ etapa: "Calificado", cierre: "ganado" });
    expect(leads.etapas[3].automatizacion).toBeUndefined();
    expect(puenteHaciaLosNegocios(r.pipelines, 0)).toEqual({
      etapa: "Calificado",
      texto: "Al marcar un lead como «Calificado», se crea el negocio en «Pipeline comercial regional».",
    });
    expect(leads.etapas[4]).toMatchObject({ etapa: "Descalificado", cierre: "perdido" });
    expect(leads.origen).toBe("propuesta");
  });

  it("Secure Title con su pipeline de prospección: lo mudado va a ese, que queda con las 5", () => {
    const r = separarLeadsDeNegocios({
      pipelines: [
        { tipo: "ventas", nombre: "Comercial", objeto: "Negocio", etapas: [e("Prospecto identificado"), e("Cotización enviada"), e("Ganado", { cierre: "ganado" })] },
        { tipo: "leads", nombre: "Prospección", objeto: "Lead", etapas: [e("Lead registrado"), e("En calificación"), e("Oportunidad identificada")] },
      ],
    });
    expect(r.pipelines.map((p) => p.nombre)).toEqual(["Prospección", "Comercial"]);
    expect(nombres(r.pipelines[0])).toEqual(LAS_5);
    expect(r.pipelines[0].etapas[0].entraCuando).toContain("«Lead registrado»");
    expect(r.pipelines[0].etapas[0].entraCuando).toContain("«Prospecto identificado»");
    expect(r.pipelines[0].etapas[3].entraCuando).toContain("«Oportunidad identificada»");
  });

  it("RC: las etapas propias del cliente se quedan entre Conectado y Calificado", () => {
    const r = separarLeadsDeNegocios({
      pipelines: [
        {
          tipo: "leads",
          nombre: "Calificación de leads",
          objeto: "Lead",
          etapas: [e("Nuevo"), e("Contactación"), e("Indagación"), e("Caliente"), e("Interés a largo plazo"), e("No aplica", { cierre: "perdido" }), e("Reciclado")],
        },
        { tipo: "ventas", nombre: "Reserva a entrega", objeto: "Negocio", etapas: [e("Reserva firmada"), e("Entregado", { cierre: "ganado" })] },
      ],
    });
    expect(nombres(r.pipelines[0])).toEqual([
      "Nuevo",
      "Intentando contactar",
      "Conectado",
      "Indagación",
      "Caliente",
      "Interés a largo plazo",
      "Reciclado",
      "Calificado",
      "Descalificado",
    ]);
    expect(r.pipelines[0].etapas[8].entraCuando).toContain("«No aplica»");
    // Las propias no cierran: los cierres son Calificado y Descalificado.
    expect(r.pipelines[0].etapas.slice(3, 7).every((x) => !x.cierre)).toBe(true);
    expect(nombres(r.pipelines[1])).toEqual(["Reserva firmada", "Entregado"]);
  });

  it("Total Finco: un pipeline de leads ya bien armado queda igual en sustancia", () => {
    const r = separarLeadsDeNegocios({
      pipelines: [
        {
          tipo: "leads",
          nombre: "Pipeline de leads",
          objeto: "Lead",
          etapas: [e("Nuevo", { entraCuando: "Entra por el formulario" }), e("Intentando contactar"), e("Contactado"), e("Calificado", { cierre: "ganado" }), e("Descalificado", { cierre: "perdido" })],
        },
        { tipo: "ventas", nombre: "Pipeline de ventas", objeto: "Negocio", etapas: [e("Estructuración de propuesta"), e("Cierre ganado", { cierre: "ganado" })] },
      ],
    });
    expect(nombres(r.pipelines[0])).toEqual(LAS_5);
    expect(r.pipelines[0].etapas[0].entraCuando).toBe("Entra por el formulario");
    expect(r.pipelines[0].etapas[2].entraCuando).toContain("«Contactado»");
    expect(nombres(r.pipelines[1])).toEqual(["Estructuración de propuesta", "Cierre ganado"]);
  });

  it("con varios pipelines de negocios, Calificado crea el negocio en el que corresponda", () => {
    const r = separarLeadsDeNegocios({
      pipelines: [
        { tipo: "ventas", nombre: "Diagnóstico", etapas: [e("Contactado"), e("Sesión técnica")] },
        { tipo: "ventas", nombre: "Compra de pruebas", etapas: [e("Interés confirmado"), e("Cotización enviada")] },
      ],
    });
    expect(r.pipelines.map((p) => p.tipo)).toEqual(["leads", "ventas", "ventas"]);
    expect(puenteHaciaLosNegocios(r.pipelines, 0)?.texto).toBe("Al marcar un lead como «Calificado», se crea el negocio en el pipeline que corresponda: «Diagnóstico» o «Compra de pruebas».");
    expect(nombres(r.pipelines[1])).toEqual(["Sesión técnica"]);
  });

  it("un pipeline que era todo precalificación conserva su nombre, su nota y lo acordado", () => {
    const r = separarLeadsDeNegocios({
      pipelines: [{ tipo: "ventas", nombre: "Prospección de distribuidores", objeto: "Negocio", nota: "Para distribuidores", origen: "acordado", etapas: [e("Prospecto identificado"), e("Prospecto interesado")] }],
    });
    expect(r.pipelines).toHaveLength(1);
    expect(r.pipelines[0]).toMatchObject({ tipo: "leads", nombre: "Prospección de distribuidores", nota: "Para distribuidores", origen: "acordado", objeto: "Lead · precalificación antes del negocio" });
    expect(nombres(r.pipelines[0])).toEqual(LAS_5);
    expect(r.pipelines[0].etapas[2].entraCuando).toContain("«Prospecto interesado»");
  });

  it("guarda el tipo y el cierre como los lee el editor («deals» → ventas, «Ganado» → ganado)", () => {
    const r = separarLeadsDeNegocios({ pipelines: [{ tipo: "deals", nombre: "X", etapas: [e("Demo"), e("Cierre", { cierre: "Ganado" })] }] });
    expect(r.pipelines[0].tipo).toBe("ventas");
    expect(r.pipelines[0].etapas[1].cierre).toBe("ganado");
  });

  it("un pipeline de negocios que era TODO precalificación se vuelve el de leads", () => {
    const r = separarLeadsDeNegocios({
      pipelines: [{ tipo: "ventas", nombre: "Prospección", etapas: [e("Prospecto"), e("Contactado"), e("Cerrado ganado", { cierre: "ganado" })] }],
    });
    expect(r.pipelines).toHaveLength(1);
    expect(r.pipelines[0].tipo).toBe("leads");
    expect(nombres(r.pipelines[0])).toEqual(LAS_5);
    expect(puenteHaciaLosNegocios(r.pipelines, 0)).toBeNull();
  });

  it("no inventa un pipeline de leads si no hay precalificación (Cemaco, retail) ni toca el de servicio", () => {
    const entrada = {
      pipelines: [
        { tipo: "ventas", nombre: "CEMACO / Tienda Hogar", objeto: "Negocio", etapas: [e("Transacción recibida"), e("Factura cerrada", { cierre: "ganado" })] },
        { tipo: "servicio", nombre: "Postventa", objeto: "Ticket", etapas: [e("Nuevo"), e("Cerrado", { cierre: "ganado" })] },
      ],
    };
    const r = separarLeadsDeNegocios(entrada);
    expect(r.pipelines.map((p) => p.nombre)).toEqual(["CEMACO / Tienda Hogar", "Postventa"]);
    expect(nombres(r.pipelines[1])).toEqual(["Nuevo", "Cerrado"]);
  });

  it("solo se muda la precalificación del PRINCIPIO: un «Descalificado» del medio es como se pierde el negocio", () => {
    const entrada = { pipelines: [{ tipo: "ventas", nombre: "Comercial", etapas: [e("Reunión agendada"), e("Descalificado", { cierre: "perdido" })] }] };
    expect(separarLeadsDeNegocios(entrada).pipelines).toEqual(entrada.pipelines);
  });

  it("no le quita etapas a negocios reales ni inventa leads (e-commerce, admisiones, B2B)", () => {
    for (const etapas of [
      [e("Pedido registrado"), e("Pagado"), e("Enviado"), e("Entregado", { cierre: "ganado" })],
      [e("Solicitud registrada"), e("Documentos completos"), e("Admitido", { cierre: "ganado" })],
      [e("Necesidad identificada"), e("Propuesta enviada"), e("Ganado", { cierre: "ganado" })],
      [e("Nuevo"), e("En evaluación"), e("Ganado", { cierre: "ganado" })],
    ]) {
      const entrada = { pipelines: [{ tipo: "ventas", nombre: "X", objeto: "Negocio", etapas }] };
      expect(separarLeadsDeNegocios(entrada).pipelines).toEqual(entrada.pipelines);
    }
  });

  it("un pipeline «otro» no se vuelve de negocios por su nombre, y guarda su tipo", () => {
    const entrada = { pipelines: [{ tipo: "otro", nombre: "Postventa", objeto: "", etapas: [e("Cliente contactado"), e("Resuelto", { cierre: "ganado" })] }] };
    expect(separarLeadsDeNegocios(entrada).pipelines).toEqual(entrada.pipelines);
  });

  it("conserva las otras claves de la sección y tolera lo vacío o roto", () => {
    expect(separarLeadsDeNegocios({ intro: "Hola", __vacias: "x", pipelines: [] })).toEqual({ intro: "Hola", __vacias: "x", pipelines: [] });
    expect(separarLeadsDeNegocios(null)).toEqual({ intro: "", pipelines: [] });
    expect(separarLeadsDeNegocios({ pipelines: [null, { tipo: "ventas", nombre: "X" }] }).pipelines).toHaveLength(1);
  });

  it("es idempotente: aplicarla dos veces da lo mismo", () => {
    const una = separarLeadsDeNegocios({
      pipelines: [{ tipo: "ventas", nombre: "Comercial", etapas: [e("Prospecto identificado", { entraCuando: "Se registra" }), e("Cotización enviada")] }],
    });
    expect(separarLeadsDeNegocios(una)).toEqual(una);
  });
});

describe("el puente entre leads y negocios", () => {
  it("no aparece en un pipeline de leads de antes sin una etapa que cierre ganada (MQL → SQL → Oportunidad)", () => {
    const pipes: Pipeline[] = [
      { tipo: "leads", nombre: "Leads", etapas: [e("MQL"), e("SQL"), e("Oportunidad")] },
      { tipo: "ventas", nombre: "Ventas", etapas: [e("Demo")] },
    ];
    expect(puenteHaciaLosNegocios(pipes, 0)).toBeNull();
  });
  it("usa el nombre de la etapa que cierra ganada, y el nombre vivo del pipeline de negocios", () => {
    const pipes: Pipeline[] = [
      { tipo: "leads", nombre: "Leads", etapas: [e("Nuevo"), e("Convertido", { cierre: "ganado" })] },
      { tipo: "ventas", nombre: "Comercial (renombrado)", etapas: [] },
    ];
    expect(puenteHaciaLosNegocios(pipes, 0)?.texto).toBe("Al marcar un lead como «Convertido», se crea el negocio en «Comercial (renombrado)».");
    expect(puenteHaciaLosNegocios(pipes, 1)).toBeNull();
  });
  it("aparece aunque haya un pipeline de servicio en medio, y lee «Ganado» con mayúscula", () => {
    const pipes: Pipeline[] = [
      { tipo: "leads", nombre: "Leads", etapas: [e("Calificado", { cierre: "Ganado" })] },
      { tipo: "servicio", nombre: "Soporte", etapas: [] },
      { tipo: "ventas", nombre: "Comercial", etapas: [] },
    ];
    expect(puenteHaciaLosNegocios(pipes, 0)?.texto).toBe("Al marcar un lead como «Calificado», se crea el negocio en «Comercial».");
  });
});

describe("el color de cada etapa", () => {
  it("las abiertas van de claro a fuerte; ganada en verde y perdida en rosa", () => {
    expect(tonosDeEtapas([{}, {}, {}, { cierre: "ganado" }, { cierre: "perdido" }])).toEqual(["paso-1", "paso-3", "paso-5", "ganado", "perdido"]);
    expect(tonosDeEtapas([{}])).toEqual(["paso-3"]);
    expect(tonosDeEtapas([{}, {}, {}, {}, {}, {}, {}])).toEqual(["paso-1", "paso-2", "paso-2", "paso-3", "paso-4", "paso-4", "paso-5"]);
    expect(tonosDeEtapas([])).toEqual([]);
    expect(tonosDeEtapas([{}, { cierre: "Ganado" }, { cierre: "perdida" }])).toEqual(["paso-3", "ganado", "perdido"]);
  });

  /* Mismo cálculo que lib/ui/landing-brand-contrast.test.ts (WCAG, sRGB linealizado). */
  const lum = (hex: string) => {
    const h = hex.replace("#", "");
    const [r, g, b] = [0, 2, 4].map((i) => {
      const c = parseInt(h.slice(i, i + 2), 16) / 255;
      return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const ratio = (a: string, b: string) => {
    const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m);
    return (x + 0.05) / (y + 0.05);
  };

  it.each(Object.entries(TONOS_DE_ETAPA))("el nombre se lee sobre su bloque (%s, AA 4,5:1)", (_clave, t) => {
    expect(ratio(t.texto, t.fondo)).toBeGreaterThanOrEqual(4.5);
  });

  it("la sección pinta cada bloque con su tono y el generador guarda los pipelines separados", () => {
    const leer = (f: string) => fs.readFileSync(path.join(process.cwd(), f), "utf8");
    expect(leer("components/landing/sections-planificacion.tsx")).toMatch(/tonosDeEtapas\(/);
    for (const f of ["lib/canvas/planificacion-generate.ts", "lib/artefactos/generar-server.ts"]) {
      expect(leer(f), f).toMatch(/separarLeadsDeNegocios\(s\.data\)/);
    }
  });
});
