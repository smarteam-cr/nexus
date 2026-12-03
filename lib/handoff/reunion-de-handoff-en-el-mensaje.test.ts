/**
 * lib/handoff/reunion-de-handoff-en-el-mensaje.test.ts — EL MENSAJE DEL AGENTE DEL HANDOFF (2026-12-03, caso Cúprica).
 *
 * Escaneo estructural de app/api/clients/[id]/analyze/route.ts (la ruta es un monolito: no hay una función que armar
 * aparte). Congela las cuatro piezas que hacen que lo vendido salga de la reunión de handoff:
 *   1. solo las reuniones de handoff CON TEXTO van como fuente principal (una sin transcripción vaciaba el alcance);
 *   2. salen del presupuesto de las demás (no se leen dos veces);
 *   3. van PRIMERO en el mensaje, antes de la memoria, los tratos y las demás reuniones;
 *   4. el recordatorio va ÚLTIMO, después de los límites y del bloque de los loops.
 * Si se rompe, la suite queda en verde y el handoff vuelve a tomar la propuesta como lo vendido: por eso este archivo.
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const src = fs.readFileSync(path.join(process.cwd(), "app/api/clients/[id]/analyze/route.ts"), "utf8").replace(/\r\n/g, "\n");

describe("la reunión de handoff en el mensaje del agente", () => {
  it("1 · solo las que tienen texto son la fuente principal", () => {
    expect(src).toContain("const conTexto = leidasDeHandoff.filter(");
    expect(src).toContain("const deHandoff = conTexto.map((x) => x.ses);");
    expect(src).toMatch(/bloqueDeLaReunionDeHandoffParaElHandoff\(\s*conTexto\.map\(/);
  });

  it("2 · salen del presupuesto de las demás reuniones", () => {
    expect(src).toMatch(/planHandoffSessionBudget\(\s*salesSessions\.filter\(\(s\) => !idsDeHandoff\.has\(s\.id\)\)/);
  });

  it("3 · van primero: antes de la memoria, los tratos y las demás reuniones", () => {
    const base = src.slice(src.indexOf("const baseUserMessage = `"), src.indexOf("Analiza toda la información anterior"));
    const reunion = base.indexOf("${reunionDeHandoffContent ?");
    expect(reunion).toBeGreaterThan(0);
    for (const despues of ["${memoriaDelHandoff ?", "${dealContent ?", "${salesSessionsBlock}"]) {
      expect(base.indexOf(despues), `${despues} tiene que ir después de la reunión de handoff`).toBeGreaterThan(reunion);
    }
  });

  it("4 · el recordatorio va último, después de los límites y de los loops", () => {
    const loops = src.indexOf("await bloqueDeLoopsDelProyecto(bodyProjectId)");
    const limites = src.indexOf("bloqueDeLimitesParaElHandoff(ctxLimites)");
    const recordatorio = src.indexOf("${RECORDATORIO_DE_LO_VENDIDO}");
    expect(loops).toBeGreaterThan(0);
    expect(recordatorio).toBeGreaterThan(loops);
    expect(recordatorio).toBeGreaterThan(limites);
    // Y solo con reunión de handoff: sin ella, el mensaje queda como antes.
    expect(src).toContain("if (isHandoffAgent && reunionDeHandoffContent) userMessage = `${userMessage}\\n\\n${RECORDATORIO_DE_LO_VENDIDO}`;");
  });
});
