/**
 * Las plantillas del conector se arman con secciones comunes (11 dic; DECISIONS «Las plantillas del conector se arman con
 * secciones comunes»). Estas pruebas cuidan la regla: una sección que está en dos plantillas tiene una sola forma.
 */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { tipoDeArtefacto } from "@/lib/artefactos/tipos";
import { armarPlantilla, type DefDePlantilla } from "./armar";
import { conElKit, scriptsDelHtml } from "./aislado";
import { compararConLaPlantilla } from "./comparar";
import { estaElObligatorio, leerEstructura } from "./estructura";
import { KIT_DE_INTERACCIONES } from "./kit";
import { problemasDeLaPlantilla } from "./revisar-html";
import { BLOQUES, ESTILOS, propia } from "./secciones";
import { SEMILLAS, plantillasArmadas } from "./semillas";

const ARMADAS = plantillasArmadas();
const sinEtiquetas = (s: string) => s.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
const atributo = (attrs: string, nombre: string) => attrs.match(new RegExp(`\\b${nombre}="([^"]*)"`))?.[1] ?? null;

interface SeccionLeida {
  plantilla: string;
  clave: string;
  nombre: string;
  bloque: string | null;
  variante: string | null;
  /** Los encabezados de cada tabla, en orden. */
  tablas: string[][];
}

/** Las secciones de un HTML armado (las <section> no se anidan; las portadas son <header>). */
function secciones(slug: string, html: string): SeccionLeida[] {
  return [...html.matchAll(/<section\b([^>]*)>([\s\S]*?)<\/section>/g)].map(([, attrs, cuerpo]) => ({
    plantilla: slug,
    clave: atributo(attrs, "data-seccion") ?? "",
    nombre: atributo(attrs, "data-nombre") ?? "",
    bloque: atributo(attrs, "data-bloque"),
    variante: atributo(attrs, "data-variante"),
    tablas: [...cuerpo.matchAll(/<thead>([\s\S]*?)<\/thead>/g)].map(([, th]) => [...th.matchAll(/<th\b[^>]*>([\s\S]*?)<\/th>/g)].map(([, t]) => sinEtiquetas(t))),
  }));
}

/**
 * El documento con cada dato obligatorio SIN LLENAR: dentro de cada marca, los valores (lo que va en <b>, <li>, <p> y la
 * fecha de un paso) pasan a ser un hueco [[ ]]; los rótulos se quedan. Es lo que sube un Claude que no encontró el dato.
 */
function sinLlenarLosObligatorios(html: string): string {
  let out = html;
  for (const m of [...html.matchAll(/data-obligatorio="([^"]+)"/g)]) {
    const inicio = out.lastIndexOf("<div", out.indexOf(m[0]));
    const abre = out.indexOf(">", inicio) + 1;
    let fin = abre;
    for (let n = 1; n > 0; ) {
      const a = out.indexOf("<div", fin);
      const c = out.indexOf("</div>", fin);
      if (a !== -1 && a < c) {
        n++;
        fin = a + 4;
      } else {
        n--;
        fin = c + 6;
      }
    }
    const adentro = out
      .slice(abre, fin - 6)
      .replace(/<(b|li|p)\b([^>]*)>[\s\S]*?<\/\1>/g, "<$1$2>[[Hueco]]</$1>")
      .replace(/<span class="(hecho|pendiente|despues)">[^<]*<\/span>/g, '<span class="$1">[[Fecha]]</span>');
    out = out.slice(0, abre) + adentro + out.slice(fin - 6);
  }
  return out;
}

const TODAS = ARMADAS.flatMap((p) => secciones(p.slug, p.html));
const CLAVES_DE_BLOQUE = new Set<string>(Object.values(BLOQUES).map((b) => b.clave));

describe("las plantillas del conector, armadas con secciones comunes", () => {
  it("hay ocho, con slug único y un tipo de artefacto que existe", () => {
    expect(ARMADAS.map((p) => p.slug)).toEqual([
      "diseno-de-integracion",
      "diagnostico",
      "entrega-e-informe-de-avance",
      "kickoff",
      "planificacion",
      "diagnostico-de-rendimiento",
      "proceso",
      "intencion-de-negocio",
    ]);
    for (const p of ARMADAS) expect(tipoDeArtefacto(p.tipoArtefacto), p.slug).not.toBeNull();
  });

  it("una sección con la clave de un bloque común sale de ese bloque, y un bloque nunca cambia de clave", () => {
    for (const s of TODAS) {
      if (CLAVES_DE_BLOQUE.has(s.clave)) expect(s.bloque, `${s.plantilla} › ${s.clave}`).toBe(s.clave);
      if (s.bloque) expect(s.clave, `${s.plantilla} › ${s.bloque}`).toBe(s.bloque);
    }
  });

  it("una sección propia no está en otra plantilla (ni por su clave ni por su nombre) ni se llama como un bloque", () => {
    const propias = TODAS.filter((s) => !s.bloque);
    const nombresDeBloque = new Set(Object.values(BLOQUES).map((b) => b.nombre.toLowerCase()));
    const vistas = new Map<string, string>();
    for (const s of propias) {
      for (const marca of [`clave:${s.clave}`, `nombre:${s.nombre.toLowerCase()}`]) {
        const otra = vistas.get(marca);
        if (otra && otra !== s.plantilla) throw new Error(`«${marca}» está en ${otra} y en ${s.plantilla}: si se repite, es un bloque común.`);
        vistas.set(marca, s.plantilla);
      }
      expect(nombresDeBloque.has(s.nombre.toLowerCase()), `${s.plantilla} › ${s.nombre}`).toBe(false);
    }
  });

  it("un bloque común tiene una sola forma: el mismo bloque y variante pinta las mismas tablas en todas", () => {
    const formas = new Map<string, string>();
    for (const s of TODAS.filter((x) => x.bloque)) {
      for (const cols of s.tablas) {
        // La primera columna nombra la tabla (un bloque puede traer una tabla opcional, como las fechas de las decisiones).
        const llave = `${s.bloque}/${s.variante ?? ""}/${cols[0]}`;
        const forma = cols.join(" · ");
        const antes = formas.get(llave);
        if (antes !== undefined) expect(forma, `${s.plantilla} › ${llave}`).toBe(antes);
        formas.set(llave, forma);
      }
    }
    expect(formas.size).toBeGreaterThan(0);
  });

  it("una tabla propia no copia la tabla de un bloque ni la de otra plantilla", () => {
    const deBloque = new Set(TODAS.filter((s) => s.bloque).flatMap((s) => s.tablas.map((c) => c.join(" · "))));
    const propias = new Map<string, string>();
    for (const s of TODAS.filter((x) => !x.bloque)) {
      for (const cols of s.tablas) {
        const forma = cols.join(" · ");
        expect(deBloque.has(forma), `${s.plantilla} › ${s.clave}: «${forma}» es la de un bloque común`).toBe(false);
        const otra = propias.get(forma);
        if (otra && otra !== s.plantilla) throw new Error(`La tabla «${forma}» está en ${otra} y en ${s.plantilla}: hazla un bloque común.`);
        propias.set(forma, s.plantilla);
      }
    }
  });

  it("la misma palabra de chip lleva siempre el mismo color", () => {
    const clases = new Map<string, Set<string>>();
    for (const p of ARMADAS) {
      for (const [, clase, palabra] of p.html.matchAll(/<span class="c (c-[\w-]+)">([^<]+)<\/span>/g)) {
        const k = palabra.trim().toLowerCase();
        clases.set(k, (clases.get(k) ?? new Set()).add(clase));
      }
    }
    const conDos = [...clases].filter(([, c]) => c.size > 1).map(([p, c]) => `${p}: ${[...c].join(", ")}`);
    expect(conDos).toEqual([]);
    expect(clases.size).toBeGreaterThan(10);
  });

  it("todas llevan la misma hoja de estilos, una sola vez", () => {
    for (const p of ARMADAS) {
      const estilos = [...p.html.matchAll(/<style>([\s\S]*?)<\/style>/g)].map((m) => m[1].trim());
      expect(estilos, p.slug).toEqual([ESTILOS.trim()]);
    }
  });

  it("una semilla no escribe a mano un bloque, una sección ni un chip", () => {
    const dir = join(process.cwd(), "lib", "plantillas", "semillas");
    const archivos = readdirSync(dir).filter((f) => f.endsWith(".ts"));
    expect(archivos.length).toBeGreaterThanOrEqual(SEMILLAS.length);
    for (const f of archivos) {
      const t = readFileSync(join(dir, f), "utf8");
      expect(t, f).not.toMatch(/data-bloque|data-seccion|<section\b|class="c /);
    }
  });

  it("el armador rechaza una definición con dos secciones de la misma clave", () => {
    const base = SEMILLAS.find((s) => s.slug === "kickoff")!;
    const repetida = propia({ clave: "alcance", nombre: "Otra", palabras: [], cabeza: { rotulo: "x", titulo: "x" }, cuerpo: "<p>x</p>" });
    const mal: DefDePlantilla = { ...base, vistas: [{ ...base.vistas[0], secciones: [...base.vistas[0].secciones, repetida] }] };
    expect(() => armarPlantilla(mal)).toThrow(/alcance/);
  });
});

describe.each(ARMADAS.map((p) => [p.slug, p] as const))("la plantilla «%s»", (_slug, p) => {
  const e = leerEstructura(p.html);

  it("pasa la revisión de Nexus, con todas sus secciones marcadas y al menos un dato obligatorio", () => {
    expect(problemasDeLaPlantilla(p.html)).toEqual([]);
    expect(e.secciones.filter((s) => !s.clave)).toEqual([]);
    expect(e.obligatorios.length).toBeGreaterThan(0);
    expect(p.html).toContain("[[");
  });

  it("comparada consigo misma no tiene diferencias", () => {
    expect(compararConLaPlantilla(e, e).diferencias).toEqual([]);
  });

  it("un dato obligatorio sin llenar se avisa como faltante: el rótulo de la plantilla no cuenta como el dato", () => {
    const vacio = leerEstructura(sinLlenarLosObligatorios(p.html));
    expect(vacio.obligatorios.map((o) => o.lleno)).toEqual(e.obligatorios.map(() => false));
    expect(compararConLaPlantilla(e, vacio).faltan.map((f) => f.clave)).toEqual(e.obligatorios.map((o) => o.clave));
  });

  it("un dato obligatorio lleno se encuentra, también si el documento perdió la marca y el dato tiene patrón", () => {
    for (const o of e.obligatorios.filter((x) => x.lleno)) expect(estaElObligatorio(o, e), o.clave).toBe(true);
    const sinMarcas = leerEstructura(p.html.replace(/ data-obligatorio="[^"]+"/g, ""));
    for (const o of e.obligatorios.filter((x) => x.lleno && x.patron)) expect(estaElObligatorio(o, sinMarcas), o.clave).toBe(true);
  });

  it("sus instrucciones caben, nombran sus obligatorios y dicen cómo se llena cada bloque común que usa", () => {
    expect(p.instrucciones.length).toBeLessThanOrEqual(20_000);
    for (const o of e.obligatorios) expect(p.instrucciones, o.clave).toContain(o.nombre);
    for (const b of p.bloques) expect(p.instrucciones, b).toContain(BLOQUES[b].comoSeLlena);
    expect(p.instrucciones).toContain("subir_documento");
  });

  it("con el kit, su único script es el kit, y cada pestaña tiene su panel", () => {
    expect(scriptsDelHtml(p.html)).toEqual([]);
    expect(scriptsDelHtml(conElKit(p.html))).toEqual([KIT_DE_INTERACCIONES]);
    const tabs = new Set([...p.html.matchAll(/data-tab="([^"]+)"/g)].map((m) => m[1]));
    const paneles = new Set([...p.html.matchAll(/data-panel="([^"]+)"/g)].map((m) => m[1]));
    expect([...tabs].sort()).toEqual([...paneles].sort());
  });
});
