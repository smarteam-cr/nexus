/**
 * lib/ui/verbo-publicar.test.ts — ⛔ mostrarle un documento al cliente se dice «Publicar», nunca «Subir al cliente».
 *
 * Correr: `npx vitest run lib/ui/verbo-publicar.test.ts --project unit`.
 *
 * Pedido de Elías (2026-12-02): la propuesta, el kickoff, el cronograma y la ruta del servicio decían «Subir al cliente»
 * / «Volver a subir», y La escala y el plan general decían «Publicar». Una misma acción con dos nombres. Quedó
 * «Publicar» (y «Publicando…») en todas. Subir un ARCHIVO (un logo, un CSV, un audio) sigue siendo «subir»: esta guarda
 * solo mira las dos frases del verbo viejo.
 *
 * Mira los TEXTOS —cadenas, plantillas y JSX, con el AST de lib/ui/voseo.ts—: un comentario que cita el nombre viejo no
 * cuenta. La edición que la pone en rojo: volver a escribir «Subir al cliente» o «Volver a subir» en un botón, un aviso
 * o un prompt.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { textosDelFuente } from "@/lib/ui/voseo";

const RAIZ = join(__dirname, "..", "..");
const VIEJO = /subir al cliente|volver a subir\b/i; // «volver a subirlo» (un audio) es otra cosa

/** Lo que se deja a propósito: el gatillo del chat reconoce la frase vieja si alguien la escribe. */
const PERMITIDOS = new Set(["lib/canvas/capacidades-de-documento.ts::subir al cliente"]);

function archivos(dir: string, out: string[] = []): string[] {
  for (const n of readdirSync(dir)) {
    if (n === "node_modules" || n.startsWith(".")) continue;
    const p = join(dir, n);
    if (statSync(p).isDirectory()) archivos(p, out);
    else if (/\.(ts|tsx)$/.test(n) && !/\.test\.tsx?$/.test(n)) out.push(p);
  }
  return out;
}

describe("⛔ el verbo para mostrarle un documento al cliente es «Publicar»", () => {
  it("ningún texto dice «Subir al cliente» ni «Volver a subir»", () => {
    const hallados: string[] = [];
    for (const carpeta of ["app", "components", "lib"]) {
      for (const p of archivos(join(RAIZ, carpeta))) {
        const fuente = readFileSync(p, "utf8");
        if (!VIEJO.test(fuente)) continue; // la mayoría no lo nombra ni en comentarios: no se parsea
        const rel = relative(RAIZ, p).replace(/\\/g, "/");
        for (const t of textosDelFuente(fuente, p)) {
          if (VIEJO.test(t.texto) && !PERMITIDOS.has(`${rel}::${t.texto}`)) hallados.push(`${rel}:${t.linea} «${t.texto.trim().slice(0, 80)}»`);
        }
      }
    }
    expect(hallados, "Usa «Publicar» (o «publicarla», «publícala»…)").toEqual([]);
  });
});
