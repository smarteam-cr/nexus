/**
 * La franja de los 5 pasos de la portada del diseño de la integración (solo el editor, 4 dic): el armado puro
 * (lib/diseno-integracion/pasos-de-la-portada.ts) con y sin firmas y con una firma caída, sin inventar datos, y la regla de
 * la portada que la esconde en el enlace del cliente y en el PDF (components/landing/portada-editorial.tsx).
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { armarPasosDeLaPortada, construccionDe, elegirLaVenta, esFaseDeConstruccion, type DatosDeLaFranja } from "./pasos-de-la-portada";
import type { EstadoDeLaFirma, Firma, PapelDeLaFirma } from "@/lib/firmas/firmas";
import { FranjaDePasos, PortadaEditorial, franjaVisible } from "@/components/landing/portada-editorial";
import type { LandingContext, PasoDeLaPortada } from "@/components/landing/types";

const firma = (papel: PapelDeLaFirma, por: string, en: string, sinCumplir: string[] = []): Firma => ({ papel, por, porEmail: `${por}@x.com`, en, huella: "h", sinCumplir });
const estado = (f: Partial<Record<PapelDeLaFirma, { firma: Firma; vigente: boolean }>>): EstadoDeLaFirma[] =>
  (["cse", "tecnica", "validado"] as const).map((p) => ({ papel: p, firma: f[p]?.firma ?? null, vigente: f[p]?.vigente ?? false }));

const SIN_FIRMAS = estado({});
const DATOS: DatosDeLaFranja = {
  venta: { vendedor: "Marco Salas", handoffEn: "2026-09-12T18:00:00.000Z", cerradaEn: "2026-09-01" },
  version: { en: "2026-10-06T18:00:00.000Z" },
  construccion: null,
};

const resumen = (pasos: PasoDeLaPortada[]) => pasos.map((p) => `${p.n}${p.estado[0]}`).join(" ");

describe("armar los 5 pasos", () => {
  it("sin nada: cada paso dice que falta o queda pendiente, y el actual es el primero", () => {
    const pasos = armarPasosDeLaPortada(null, SIN_FIRMAS);
    expect(pasos.map((p) => p.rotulo)).toEqual(["Lo vendido", "El diseño", "Lo valida CS", "Validación interna", "Se construye"]);
    expect(resumen(pasos)).toBe("1a 2p 3p 4p 5p");
    expect(pasos[0]).toMatchObject({ quien: "Falta", detalle: "Falta quién lo vendió y el handoff", aviso: true });
    expect(pasos[1].detalle).toBe("Sin versiones guardadas todavía");
    expect(pasos[2]).toMatchObject({ quien: "El CSE", detalle: "Falta su firma" });
    expect(pasos[3]).toMatchObject({ quien: "Alex, Marco o Elías", detalle: "Falta su firma · Sin la firma técnica" });
    expect(pasos[4]).toMatchObject({ quien: "Desarrollo", detalle: "Pendiente" });
  });

  it("con la venta y una versión, sin firmas: el actual es «Lo valida CS»", () => {
    const pasos = armarPasosDeLaPortada(DATOS, SIN_FIRMAS);
    expect(resumen(pasos)).toBe("1h 2h 3a 4p 5p");
    expect(pasos[0]).toMatchObject({ quien: "Marco Salas", detalle: "Handoff del 12 sep" });
    expect(pasos[1].detalle).toBe("Última versión · 6 oct");
  });

  it("vendedor sin handoff: el paso 1 no se da por hecho y lo dice", () => {
    const pasos = armarPasosDeLaPortada({ ...DATOS, venta: { vendedor: "Marco Salas", handoffEn: null, cerradaEn: "2026-09-01" } }, SIN_FIRMAS);
    expect(pasos[0]).toMatchObject({ estado: "actual", quien: "Marco Salas", detalle: "Venta cerrada el 1 sep · sin handoff", aviso: true });
  });

  it("con las tres firmas vigentes: CS, la técnica como detalle y la validación hechas", () => {
    const f = estado({
      cse: { firma: firma("cse", "Valentina", "2026-10-07T18:00:00.000Z"), vigente: true },
      tecnica: { firma: firma("tecnica", "Alejandro", "2026-10-08T18:00:00.000Z"), vigente: true },
      validado: { firma: firma("validado", "Alex Vanegas", "2026-10-09T18:00:00.000Z"), vigente: true },
    });
    const pasos = armarPasosDeLaPortada(DATOS, f);
    expect(resumen(pasos)).toBe("1h 2h 3h 4h 5a");
    expect(pasos[2]).toMatchObject({ quien: "Valentina", detalle: "Firmó el 7 oct" });
    expect(pasos[3]).toMatchObject({ quien: "Alex Vanegas", detalle: "Firmó el 9 oct · Técnica: Alejandro" });
  });

  it("una firma que se cayó por cambios se dice y deja el paso sin hacer", () => {
    const f = estado({
      cse: { firma: firma("cse", "Valentina", "2026-10-07T18:00:00.000Z"), vigente: false },
      tecnica: { firma: firma("tecnica", "Alejandro", "2026-10-08T18:00:00.000Z"), vigente: false },
    });
    const pasos = armarPasosDeLaPortada(DATOS, f);
    expect(pasos[2]).toMatchObject({ estado: "actual", quien: "Valentina", aviso: true, detalle: "Se cayó: el documento cambió después del 7 oct" });
    expect(pasos[3].detalle).toBe("Falta su firma · La técnica se cayó");
  });

  it("«Se construye» solo con la fase técnica del cronograma; sin ella, pendiente", () => {
    expect(armarPasosDeLaPortada({ ...DATOS, construccion: { fase: "Desarrollo / Integración", estado: "IN_PROGRESS" } }, SIN_FIRMAS)[4].detalle).toBe(
      "Desarrollo / Integración: en curso",
    );
    const hecha = armarPasosDeLaPortada({ ...DATOS, construccion: { fase: "Integraciones", estado: "DONE" } }, SIN_FIRMAS)[4];
    expect(hecha).toMatchObject({ estado: "hecho", detalle: "Integraciones: terminada" });
    expect(armarPasosDeLaPortada({ ...DATOS, construccion: { fase: "Integraciones", estado: "PENDING" } }, SIN_FIRMAS)[4].detalle).toBe("Pendiente");
    expect(esFaseDeConstruccion("Desarrollo / Integración")).toBe(true);
    // Varias fases técnicas: terminada solo si TODAS terminaron.
    expect(construccionDe([{ name: "Desarrollo", status: "DONE" }, { name: "Integraciones", status: "PENDING" }])).toEqual({ fase: "Integraciones", estado: "IN_PROGRESS" });
    expect(construccionDe([{ name: "Desarrollo", status: "DONE" }, { name: "Integraciones", status: "DONE" }])).toEqual({ fase: "Desarrollo y Integraciones", estado: "DONE" });
    expect(construccionDe([{ name: "Desarrollo", status: "PENDING" }, { name: "Kickoff", status: "DONE" }])).toEqual({ fase: "Desarrollo", estado: "PENDING" });
    expect(construccionDe([{ name: "Kickoff", status: "DONE" }])).toBeNull();
    expect(esFaseDeConstruccion("Integraciones")).toBe(true);
    expect(esFaseDeConstruccion("Configuración de Sales Hub")).toBe(false);
  });
});

describe("la franja en la portada", () => {
  const pasos = armarPasosDeLaPortada(DATOS, SIN_FIRMAS);
  const pintar = (ctx: LandingContext, editable: boolean) =>
    renderToStaticMarkup(
      createElement(PortadaEditorial, {
        d: { headline: "Un negocio por compra", tags: ["HubSpot"] },
        set: () => {},
        portada: { forma: "navy", compactaEn: ["tecnica"] },
        ctx,
        editable,
        pasos,
      }),
    );

  it("la regla: solo editando, fuera del PDF y en la portada entera", () => {
    expect(franjaVisible({ editable: true, pasos })).toBe(true);
    expect(franjaVisible({ editable: false, pasos })).toBe(false);
    expect(franjaVisible({ editable: true, pdfMode: true, pasos })).toBe(false);
    expect(franjaVisible({ editable: true, compacta: true, pasos })).toBe(false);
    expect(franjaVisible({ editable: true, pasos: [] })).toBe(false);
  });

  it("en el editor se pinta, con el paso actual marcado", () => {
    const html = pintar({ clientName: "Ceiba" }, true);
    expect(html).toContain("stl-portada-pasos");
    expect(html).toContain("Lo valida CS");
    expect(html).toMatch(/stl-portada-paso--actual[^>]*aria-current="step"/);
  });

  it("en el enlace del cliente y en el PDF no aparece, aunque le lleguen los pasos", () => {
    expect(pintar({ clientName: "Ceiba" }, false)).not.toContain("stl-portada-pasos");
    expect(pintar({ clientName: "Ceiba", pdfMode: true }, false)).not.toContain("stl-portada-pasos");
  });

  it("la franja sola pinta las 5 columnas con su marca", () => {
    const html = renderToStaticMarkup(createElement(FranjaDePasos, { pasos }));
    expect(html.match(/<li/g)).toHaveLength(5);
    expect(html).toContain("✓ Handoff del 12 sep");
    expect(html).toContain("● Falta su firma");
  });
});

describe("elegirLaVenta (el paso 1, la coordinadora, 4 dic: Cemaco)", () => {
  const ROSTER = [
    { email: "marco@smarteamcr.com", name: "Marco Salas", area: "Ventas", roleEnum: "SUPER_ADMIN" },
    { email: "breiner@smarteamcr.com", name: "Breiner", area: "CSE", roleEnum: "CSE" },
  ];
  const REUNION = { fecha: "2026-10-01", participants: ["breiner@smarteamcr.com", "Marco@SmarteamCR.com", "ana@cemaco.com"] };
  const base = { dealDelProyecto: null, dealsDeOtrosProyectos: [] as string[], tratos: [], reunion: null, roster: ROSTER, handoffGeneradoEn: null };

  it("sin trato ni handoff propios: la fecha de la reunión de handoff y el vendedor del trato de otro proyecto de la ficha", () => {
    const venta = elegirLaVenta({
      ...base,
      dealsDeOtrosProyectos: ["d-crm"],
      tratos: [
        { hubspotDealId: "d-otro", vendedor: "Otra Persona", cerradaEn: "2026-11-01" },
        { hubspotDealId: "d-crm", vendedor: "Marco Salas", cerradaEn: "2026-09-01" },
      ],
      reunion: REUNION,
    });
    expect(venta).toEqual({ vendedor: "Marco Salas", handoffEn: "2026-10-01", cerradaEn: "2026-09-01" });
    const paso = armarPasosDeLaPortada({ venta, version: null, construccion: null }, [])[0];
    expect(paso).toMatchObject({ quien: "Marco Salas", detalle: "Handoff del 1 oct", estado: "hecho" });
  });

  it("el trato del proyecto manda; sin vendedor en él, el de la empresa", () => {
    const tratos = [
      { hubspotDealId: "d-emp", vendedor: "De la Empresa", cerradaEn: "2026-08-01" },
      { hubspotDealId: "d-propio", vendedor: "Del Proyecto", cerradaEn: "2026-07-01" },
    ];
    expect(elegirLaVenta({ ...base, dealDelProyecto: "d-propio", tratos })?.vendedor).toBe("Del Proyecto");
    const sinVendedor = elegirLaVenta({ ...base, dealDelProyecto: "d-propio", tratos: [tratos[0], { ...tratos[1], vendedor: null }] });
    expect(sinVendedor).toMatchObject({ vendedor: "De la Empresa", cerradaEn: "2026-07-01" });
  });

  it("sin ningún trato: la persona de Ventas que estuvo en la reunión, por el equipo (nunca un CSE ni alguien del cliente)", () => {
    expect(elegirLaVenta({ ...base, reunion: REUNION })).toEqual({ vendedor: "Marco Salas", handoffEn: "2026-10-01", cerradaEn: null });
    const sinVentas = elegirLaVenta({ ...base, reunion: { ...REUNION, participants: ["breiner@smarteamcr.com", "ana@cemaco.com"] } });
    expect(sinVentas).toEqual({ vendedor: null, handoffEn: "2026-10-01", cerradaEn: null });
  });

  it("sin reunión, la fecha de cuando se generó el handoff; sin nada, «Falta»", () => {
    expect(elegirLaVenta({ ...base, handoffGeneradoEn: "2026-09-12T18:00:00.000Z" })?.handoffEn).toBe("2026-09-12T18:00:00.000Z");
    const nada = elegirLaVenta(base);
    expect(nada).toBeNull();
    expect(armarPasosDeLaPortada({ venta: nada, version: null, construccion: null }, [])[0].detalle).toBe("Falta quién lo vendió y el handoff");
  });
});
