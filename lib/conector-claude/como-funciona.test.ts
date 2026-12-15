/**
 * La pestaña «Cómo funciona» del conector explica TODAS sus herramientas y ninguna que no exista. Se leen las definiciones
 * del texto (`definir({ nombre: "…" })`, y las de Finanzas, `definirDeFinanzas({ nombre: "…" })`), no se importan: los
 * módulos que las definen son de servidor.
 */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { LO_QUE_PUEDE_HACER, herramientasExplicadas } from "./como-funciona";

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
