/**
 * lib/conector-claude/topes.test.ts — los turnos del conector (./topes-server.ts): como mucho N a la vez, el que no
 * consigue turno a tiempo recibe null, y soltar dos veces no regala un turno. Sin base.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/db/prisma", () => ({ prisma: {} }));

import { LLAMADAS_A_LA_VEZ, MEMORIAS_A_LA_VEZ, Turnos, conTurno } from "./topes-server";

const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe("⛔ los turnos que cuidan el pool de la base", () => {
  it("los topes son 3 llamadas y una sola lectura de la memoria", () => {
    expect(LLAMADAS_A_LA_VEZ).toBe(3);
    expect(MEMORIAS_A_LA_VEZ).toBe(1);
  });

  it("nunca corren más de N a la vez", async () => {
    const t = new Turnos(2);
    let corriendo = 0;
    let maximo = 0;
    const tarea = () =>
      conTurno(t, async () => {
        corriendo++;
        maximo = Math.max(maximo, corriendo);
        await esperar(15);
        corriendo--;
        return true;
      });
    const r = await Promise.all(Array.from({ length: 7 }, tarea));
    expect(maximo).toBe(2);
    expect(r.every((x) => x?.hecho === true)).toBe(true);
  });

  it("el que no consigue turno a tiempo recibe null y no se queda en la cola", async () => {
    const t = new Turnos(1);
    const soltar = await t.tomar();
    expect(await t.tomar(20)).toBeNull();
    soltar!();
    // El que llegó tarde ya no ocupa nada: el próximo entra enseguida.
    const otro = await t.tomar(20);
    expect(otro).not.toBeNull();
  });

  it("soltar dos veces no regala un turno", async () => {
    const t = new Turnos(1);
    const soltar = await t.tomar();
    soltar!();
    soltar!();
    const a = await t.tomar(10);
    expect(a).not.toBeNull();
    expect(await t.tomar(10)).toBeNull();
  });

  it("si la lectura falla, el turno se suelta igual", async () => {
    const t = new Turnos(1);
    await expect(conTurno(t, async () => Promise.reject(new Error("falló")))).rejects.toThrow("falló");
    expect(await t.tomar(10)).not.toBeNull();
  });
});
