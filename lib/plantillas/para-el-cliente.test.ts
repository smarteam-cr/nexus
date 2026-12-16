/**
 * lib/plantillas/para-el-cliente.test.ts — lo que le llega al cliente de un documento armado en Claude (12 dic): sin lo
 * marcado `data-interno`, nunca con huecos, y falla cerrado cuando la marca no se puede leer. Y, por cada plantilla, qué
 * queda oculto (la lista que revisa quien junta la rama: cambiarla es una decisión, no un ajuste).
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { MARCA_INTERNA } from "@/lib/artefactos/lo-interno";
import { conElRotuloInterno, loInternoDelHtml, paraElCliente, recortesInternos } from "./para-el-cliente";
import { leerEstructura } from "./estructura";
import { plantillasArmadas } from "./semillas";

const raiz = path.resolve(__dirname, "../..");
const leer = (rel: string) => fs.readFileSync(path.join(raiz, rel), "utf8");

/** El texto visible de un pedazo de HTML, en una línea. */
const textoDe = (html: string) =>
  html
    .replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&[a-z#0-9]+;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();

/** La plantilla con cada hueco llenado: lo que sube un Claude que encontró todo. */
const llena = (html: string) => html.replace(/\[\[[^\]]*\]\]/g, "Dato");

describe("lo interno de un documento armado en Claude", () => {
  it("se saca entero, con su texto, y lo demás queda igual", () => {
    const r = paraElCliente(`<p>a</p><div data-interno="La escalera"><b>Laura</b><p>validó</p></div><p>b</p>`);
    expect(r).toEqual({ ok: true, html: "<p>a</p><p>b</p>", piezas: ["La escalera"] });
  });

  it("uno marcado dentro de otro se va con el de afuera; las etiquetas vacías y las de un SVG también se sacan", () => {
    expect(paraElCliente(`<section data-interno><div data-interno>z</div>t</section>fin`)).toMatchObject({ ok: true, html: "fin" });
    expect(paraElCliente(`<p>a<br data-interno>b</p><img data-interno src="data:x">c`)).toMatchObject({ ok: true, html: "<p>ab</p>c" });
    expect(paraElCliente(`<svg><path data-interno d="M0"/><g>k</g></svg>ok`)).toMatchObject({ ok: true, html: "<svg><g>k</g></svg>ok" });
  });

  it("la marca se lee como la lee el navegador: en mayúsculas, con espacio antes del «>» y sin reconocer «<div/>»", () => {
    expect(paraElCliente(`<DIV DATA-INTERNO>s</DIV>v`)).toMatchObject({ ok: true, html: "v" });
    expect(paraElCliente(`<span data-interno>s</span >v`)).toMatchObject({ ok: true, html: "v" });
    // El navegador no cierra un <div/>: lo de después es parte de lo interno.
    expect(paraElCliente(`<div data-interno/>secreto</div>v`)).toMatchObject({ ok: true, html: "v" });
  });

  it("⛔ falla cerrado: una pieza que no se cierra con su etiqueta no se sirve", () => {
    for (const html of [`<p data-interno>secreto<div>visible</div>`, `<div data-interno>secreto`]) {
      const r = paraElCliente(html);
      expect(r.ok, html).toBe(false);
      expect(JSON.stringify(r)).not.toContain("visible</div>");
    }
  });

  it("⛔ la plantilla manda: una sección interna de la plantilla se saca sin la marca, y sin NINGUNA marca no se sirve", () => {
    const plantilla = `<section data-seccion="pend" data-interno>p</section><section data-seccion="ok">o</section>`;
    expect(paraElCliente(`<section data-seccion="pend">p</section><b data-interno>x</b><section data-seccion="ok">o</section>`, { plantillaHtml: plantilla })).toMatchObject({
      ok: true,
      html: `<section data-seccion="ok">o</section>`,
    });
    expect(paraElCliente(`<section data-seccion="pend">p</section><section data-seccion="ok">o</section>`, { plantillaHtml: plantilla }).ok).toBe(false);
  });

  it("⛔ con etiquetas que el navegador lee distinto, o con una marca que el lector no vio como elemento, no se sirve", () => {
    for (const html of [
      `<noembed><p data-interno>SECRETO</p></noembed><p>v</p>`,
      `<noscript><b data-interno>SECRETO</b></noscript>`,
      `<command data-interno>SECRETO</command>`,
      `<xmp><i data-interno>SECRETO</i></xmp>`,
      `<svg><style><p data-interno>SECRETO</p></style></svg><p>v</p>`,
      `<svg><title><b data-interno>SECRETO</b></title></svg>`,
    ]) {
      const r = paraElCliente(html);
      expect(r.ok, html).toBe(false);
      expect(r.ok || r.html === undefined, html).toBe(true);
    }
  });

  it("la franja «Ejemplo del formato» no cuenta: quitarla no es perder las marcas", () => {
    const plantilla = `<div class="ejemplo" data-interno="El aviso de que es un ejemplo">Ejemplo</div><p>a</p>`;
    expect(paraElCliente(`<p>a</p>`, { plantillaHtml: plantilla })).toMatchObject({ ok: true, html: "<p>a</p>" });
  });

  it("con solo huecos, lo interno se separa igual (para una versión que el cliente ya tenía); con marcas rotas, nada", () => {
    const r = paraElCliente(`<p>[[Fecha]]</p><b data-interno>x</b>`);
    expect(r).toMatchObject({ ok: false, html: "<p>[[Fecha]]</p>", huecos: ["[[Fecha]]"] });
    expect(paraElCliente(`<p>[[Fecha]]</p><b data-interno>x`)).not.toHaveProperty("html");
  });

  it("con un hueco o un «Falta el dato» en lo que ve el cliente no se presenta, y dice cuáles; los de lo interno no cuentan", () => {
    const r = paraElCliente(`<p>Hola [[Nombre del cliente]]</p><div data-interno>[[Fecha]]</div><p>Hoy: Falta el dato</p>`);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.huecos).toEqual(["[[Nombre del cliente]]", "«Falta el dato»"]);
    expect(paraElCliente(`<p>[[ sin cerrar</p>`).ok).toBe(false);
    expect(loInternoDelHtml(`<div data-interno>[[Fecha]]</div><p>listo</p>`)).toEqual({ piezas: ["[[Fecha]]"], huecos: [], problema: null });
  });

  it("la vista del equipo lleva el rótulo después del doctype; la del cliente, no", () => {
    const html = "<!DOCTYPE html><html><body><p data-interno>x</p></body></html>";
    expect(conElRotuloInterno(html)).toMatch(/^<!DOCTYPE html><style data-rotulo-interno>/);
    expect(conElRotuloInterno(html)).toContain("Solo para el equipo");
  });
});

/** Lo que cada plantilla oculta al cliente. ⚠ Cambiar esta lista es decidir qué ve el cliente. */
const OCULTO: Record<string, string[]> = {
  "diseno-de-integracion": [
    "El aviso de que es un ejemplo",
    "De dónde salió la frase",
    "Los cambios frente a lo vendido, y quién los decidió",
    "Los pendientes técnicos",
    "Quién preparó y quién validó por dentro",
  ],
  diagnostico: ["El aviso de que es un ejemplo", "Quién preparó y quién validó por dentro"],
  "entrega-e-informe-de-avance": ["El aviso de que es un ejemplo", "Quién preparó y quién validó por dentro"],
  kickoff: ["El aviso de que es un ejemplo"],
  planificacion: [
    "El aviso de que es un ejemplo",
    "De dónde salió el proceso",
    "De dónde salió el proceso",
    "De dónde salió el proceso",
    "Quién preparó y quién validó por dentro",
  ],
  "diagnostico-de-rendimiento": ["El aviso de que es un ejemplo"],
  proceso: ["El aviso de que es un ejemplo", "De dónde sale cada traba y cada cambio"],
  "intencion-de-negocio": ["El aviso de que es un ejemplo", "De dónde sale cada dato de la intención"],
};

describe.each(plantillasArmadas().map((p) => [p.slug, p] as const))("lo que el cliente ve de «%s»", (slug, p) => {
  const lleno = llena(p.html);
  const cliente = paraElCliente(lleno, { plantillaHtml: p.html });

  it("oculta exactamente lo que dice la lista", () => {
    expect(loInternoDelHtml(p.html, { plantillaHtml: p.html }).piezas).toEqual(OCULTO[slug]);
  });

  it("⛔ llena, se le puede presentar, y no le llega ni una marca ni el texto de una pieza interna", () => {
    expect(cliente.ok).toBe(true);
    if (!cliente.ok) return;
    // Ningún ELEMENTO con la marca (la hoja de estilos la nombra en sus selectores, y eso no es contenido).
    const sinEstilos = cliente.html.replace(/<style\b[\s\S]*?<\/style>/gi, "").replace(/<!--[\s\S]*?-->/g, "");
    expect(sinEstilos).not.toMatch(new RegExp(`<[^>]*\\s${MARCA_INTERNA}\\b`, "i"));
    expect(recortesInternos(cliente.html)).toEqual([]);
    const visto = textoDe(cliente.html);
    for (const recorte of recortesInternos(lleno, { plantillaHtml: p.html })) {
      const t = textoDe(recorte);
      if (t.length >= 20) expect(visto, t).not.toContain(t);
    }
  });

  it("al cliente le queda cada sección que no es interna, y la aprobación solo con su visto bueno", () => {
    if (!cliente.ok) return;
    const delCliente = new Set(leerEstructura(cliente.html).secciones.map((s) => s.clave));
    const internas = new Set(OCULTO[slug]);
    for (const s of leerEstructura(p.html).secciones) {
      if (!s.clave) continue;
      if (s.clave === "cambios" || s.clave === "falta") expect(delCliente.has(s.clave), s.clave).toBe(false);
      else expect(delCliente.has(s.clave), s.clave).toBe(true);
    }
    if (internas.has("Quién preparó y quién validó por dentro")) {
      expect(cliente.html).toMatch(/Para (avanzar|cerrar), necesitamos|Para avanzar necesitamos/);
      expect(textoDe(cliente.html)).not.toMatch(/Lo preparó|Lo validó|Lo revisó|Lo valida CS|Validación interna/);
    }
  });

  it("⛔ llena y SIN la franja de ejemplo (como pide armarla), también se le puede presentar", () => {
    const sinFranja = lleno.replace(/<div class="ejemplo[^"]*"[^>]*>[\s\S]*?<\/div>/, "");
    expect(sinFranja).not.toContain('class="ejemplo');
    const r = paraElCliente(sinFranja, { plantillaHtml: p.html });
    expect(r.ok, r.ok ? "" : r.motivo).toBe(true);
  });

  it("sin llenar, no se presenta si le quedan huecos a la vista del cliente, y dice cuáles", () => {
    const r = paraElCliente(p.html, { plantillaHtml: p.html });
    if (r.ok) expect(textoDe(r.html)).not.toMatch(/\[\[/);
    else expect(r.huecos.length).toBeGreaterThan(0);
  });
});

describe("⛔ el chokepoint del servidor (escaneo estructural)", () => {
  it("el enlace del cliente sirve solo lo que devuelve `paraElCliente`, y elegir o compartir una versión lo exigen", () => {
    const f = leer("lib/plantillas/documentos-server.ts");
    const marco = f.slice(f.indexOf("export async function marcoParaElCliente"), f.indexOf("async function sePuedePresentar"));
    expect(marco).toContain("paraElCliente(");
    expect(marco).toContain("const html = cliente.html;");
    expect(marco).toContain("htmlParaElMarco(html,");
    expect(f.slice(f.indexOf("export async function mostrarAlCliente"))).toMatch(/sePuedePresentar\(/);
    expect(leer("lib/external/artefacto-view.ts")).toContain("marcoParaElCliente(");
  });
});
