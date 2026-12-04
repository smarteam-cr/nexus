/**
 * lib/landing/lo-que-falta.test.ts — lo que le falta a una sección (4 dic): se guarda en `__falta`, no cuenta como
 * contenido, y el enlace, el PDF y el documento de la empresa lo sacan antes de mandar la data.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { isBlank } from "./is-blank";
import { CLAVE_DE_LO_QUE_FALTA, LARGO_DE_LO_QUE_FALTA, conLoQueFalta, loQueFalta, sinLoQueFalta } from "./lo-que-falta";

const raiz = path.resolve(__dirname, "../..");
const leer = (rel: string) => fs.readFileSync(path.join(raiz, rel), "utf8");

describe("lo que le falta a una sección", () => {
  it("se guarda y se lee en `__falta`, en una línea y con su tope; vacío lo quita", () => {
    const d = conLoQueFalta({ intro: "Hola" }, "  Falta saber qué sistema\nmanda en las facturas.  ");
    expect(d).toEqual({ intro: "Hola", [CLAVE_DE_LO_QUE_FALTA]: "Falta saber qué sistema manda en las facturas." });
    expect(loQueFalta(d)).toBe("Falta saber qué sistema manda en las facturas.");
    expect(conLoQueFalta(d, null)).toEqual({ intro: "Hola" });
    expect(conLoQueFalta({}, "x".repeat(LARGO_DE_LO_QUE_FALTA + 50))[CLAVE_DE_LO_QUE_FALTA as never]).toHaveLength(LARGO_DE_LO_QUE_FALTA);
    expect(loQueFalta(null)).toBeNull();
    expect(loQueFalta(["x"])).toBeNull();
  });

  it("no es contenido: una sección con solo lo que falta sigue vacía (el cliente no ve un título sin nada)", () => {
    expect(isBlank({ filas: [], [CLAVE_DE_LO_QUE_FALTA]: "Falta todo." })).toBe(true);
  });

  it("sacarlo no toca lo demás, y lo que no es un objeto pasa igual", () => {
    expect(sinLoQueFalta({ a: 1, [CLAVE_DE_LO_QUE_FALTA]: "x" })).toEqual({ a: 1 });
    const sin = { a: 1 };
    expect(sinLoQueFalta(sin)).toBe(sin);
    expect(sinLoQueFalta("md")).toBe("md");
    expect(sinLoQueFalta(null)).toBeNull();
  });

  it("⛔ el enlace de una copia, el de la empresa y el PDF lo sacan antes de mandar la data (escaneo estructural)", () => {
    for (const f of ["lib/external/artefacto-view.ts", "lib/external/documento-de-la-empresa-view.ts", "lib/print/load-doc.ts"]) {
      expect(leer(f), f).toContain("sinLoQueFalta(");
    }
    /* El PDF tiene DOS caminos (el documento de un proyecto, con sus copias, y el de la empresa): cada uno lo saca. Con una
       sola búsqueda, borrar la llamada de uno dejaba la prueba en verde por la otra (revisión del 4 dic). */
    expect(leer("lib/print/load-doc.ts").match(/sinLoQueFalta\(/g)?.length ?? 0).toBeGreaterThanOrEqual(2);
    expect(leer("lib/print/load-doc.ts")).toMatch(/data: sinLoQueFalta\(\s*assignments/);
    expect(leer("lib/print/load-doc.ts")).toContain("blocks: s.blocks.map((b) => ({ ...b, data: sinLoQueFalta(b.data) }))");
    // Y el editor lo pinta solo en edición: el motor no llama al aviso en lectura.
    expect(leer("components/landing/LandingView.tsx")).toContain("{editable && renderAntesDeLaSeccion?.(def.key, raw)}");
  });
});
