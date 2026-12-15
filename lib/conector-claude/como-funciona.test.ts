/**
 * La pestaña «Cómo funciona» del conector explica TODAS sus herramientas y ninguna que no exista. Se leen las definiciones
 * del texto (`definir({ nombre: "…" })`, y las de Finanzas, `definirDeFinanzas({ nombre: "…" })`), no se importan: los
 * módulos que las definen son de servidor.
 *
 * La pestaña «Finanzas» (2026-12-15) explica TODAS las de Finanzas, con las preguntas de
 * docs/conector-finanzas-preguntas.md. Qué ve cada persona lo prueba ./ruta.test.ts contra la lista de la ruta.
 */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { LO_QUE_PUEDE_HACER, herramientasExplicadas } from "./como-funciona";
import { AREAS_DE_FINANZAS, FINANZAS_EN_LA_PAGINA } from "./finanzas-en-la-pagina";
import { PREFIJO_DE_FINANZAS } from "./finanzas-guardas";

const CARPETA = join(process.cwd(), "lib", "conector-claude");

/** Cada herramienta definida, y si va marcada `escribe: true` (lo que hace que Claude pida aprobación). */
function definiciones(): { nombre: string; escribe: boolean }[] {
  const out: { nombre: string; escribe: boolean }[] = [];
  for (const f of readdirSync(CARPETA)) {
    if (!f.endsWith(".ts") || f.endsWith(".test.ts")) continue;
    const texto = readFileSync(join(CARPETA, f), "utf8");
    // El bloque de cada definición: desde su `definir({` hasta la próxima (o el final del archivo).
    const bloques = texto.split(/(?=definir(?:DeFinanzas)?\(\{)/).filter((b) => /^definir(?:DeFinanzas)?\(\{/.test(b));
    for (const b of bloques) {
      const m = /^definir(?:DeFinanzas)?\(\{\s*nombre:\s*"([a-z_]+)"/.exec(b);
      if (m) out.push({ nombre: m[1], escribe: /^\s*escribe:\s*true,/m.test(b.split(/\n\s*(?:entrada|descripcion):/)[0]) });
    }
  }
  return out;
}

const herramientasDefinidas = () => definiciones().map((d) => d.nombre);

describe("Cómo funciona: lo que puede hacer el conector", () => {
  it("lee las definiciones (si esto da cero, cambió la forma de definirlas y la guarda no ve nada)", () => {
    expect(herramientasDefinidas().length).toBeGreaterThanOrEqual(15);
  });

  it("cada herramienta del conector está explicada en algún grupo", () => {
    const explicadas = new Set(herramientasExplicadas());
    const sinExplicar = herramientasDefinidas().filter((h) => !explicadas.has(h));
    expect(sinExplicar, "herramientas sin explicar en la página del conector (lib/conector-claude/como-funciona.ts)").toEqual([]);
  });

  it("ningún grupo nombra una herramienta que no existe, ni la repite", () => {
    const definidas = new Set(herramientasDefinidas());
    const explicadas = herramientasExplicadas();
    expect(explicadas.filter((h) => !definidas.has(h))).toEqual([]);
    expect(new Set(explicadas).size).toBe(explicadas.length);
  });

  it("cada herramienta que escribe está en un grupo marcado «Guarda en Nexus», y ninguna que solo lee", () => {
    const escriben = new Set(definiciones().filter((d) => d.escribe).map((d) => d.nombre));
    expect(escriben.size, "no se encontró ninguna herramienta con escribe: true").toBeGreaterThanOrEqual(4);
    for (const g of LO_QUE_PUEDE_HACER) {
      const deEscritura = g.herramientas.filter((h) => escriben.has(h));
      if (g.guarda) expect(deEscritura, `${g.titulo}: marcado como que guarda sin herramienta que escriba`).not.toEqual([]);
      else expect(deEscritura, `${g.titulo}: tiene herramientas que guardan y no lo dice`).toEqual([]);
    }
  });
});

describe("La pestaña «Finanzas»: toda herramienta de Finanzas, con sus preguntas", () => {
  const deFinanzas = () => definiciones().filter((d) => d.nombre.startsWith(PREFIJO_DE_FINANZAS));
  const enLaPagina = FINANZAS_EN_LA_PAGINA.map((h) => h.nombre);

  it("lee las de Finanzas (si esto da cero, la guarda no ve nada)", () => {
    expect(deFinanzas().length).toBeGreaterThanOrEqual(15);
  });

  it("cada herramienta de Finanzas está en la pestaña, y la pestaña no nombra una que no existe ni la repite", () => {
    const definidas = deFinanzas().map((d) => d.nombre);
    expect(definidas.filter((n) => !enLaPagina.includes(n)), "faltan en lib/conector-claude/finanzas-en-la-pagina.ts").toEqual([]);
    expect(enLaPagina.filter((n) => !definidas.includes(n))).toEqual([]);
    expect(new Set(enLaPagina).size).toBe(enLaPagina.length);
  });

  it("las que guardan van marcadas como que escriben (aparte), y las que leen, en un bloque", () => {
    const escribe = new Map(deFinanzas().map((d) => [d.nombre, d.escribe]));
    expect([...escribe.values()].filter(Boolean).length, "no se encontró ninguna de Finanzas con escribe: true").toBeGreaterThanOrEqual(3);
    const areas = new Set<string>(AREAS_DE_FINANZAS.map((a) => a.clave));
    for (const h of FINANZAS_EN_LA_PAGINA) {
      expect(!!h.escribe, `${h.nombre}: la pestaña y su definición no dicen lo mismo de si guarda`).toBe(escribe.get(h.nombre));
      if (h.escribe) expect(h.area, `${h.nombre} guarda: va aparte, sin bloque de lectura`).toBeUndefined();
      else expect(areas.has(h.area ?? ""), `${h.nombre}: sin bloque`).toBe(true);
    }
  });

  it("cada una trae dos o tres preguntas, y todas están en docs/conector-finanzas-preguntas.md", () => {
    const doc = readFileSync(join(process.cwd(), "docs", "conector-finanzas-preguntas.md"), "utf8").replace(/\r\n/g, "\n");
    for (const h of FINANZAS_EN_LA_PAGINA) {
      expect(h.preguntas.length, h.nombre).toBeGreaterThanOrEqual(2);
      expect(h.preguntas.length, h.nombre).toBeLessThanOrEqual(3);
      for (const p of h.preguntas) expect(doc.includes(`| ${p} |`), `${h.nombre}: «${p}» no está en el documento de las preguntas`).toBe(true);
    }
  });
});
