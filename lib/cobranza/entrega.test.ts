import { describe, expect, it } from "vitest";
import { decidirEntrega, lineaDeEntrega } from "./entrega";

const HOY = "2026-12-11";
const base = { estado: "PROGRAMADO", contraEntrega: true, entregadoEnISO: null };

describe("decidirEntrega", () => {
  it("confirma la entrega de un contra entrega", () => {
    expect(decidirEntrega(base, { entregadoEn: "2026-12-10" }, HOY)).toEqual({
      ok: true,
      data: { contraEntrega: true, entregadoEnISO: "2026-12-10" },
    });
  });
  it("no acepta una entrega futura", () => {
    expect(decidirEntrega(base, { entregadoEn: "2026-12-12" }, HOY).ok).toBe(false);
  });
  it("un cobro cobrado no cambia", () => {
    expect(decidirEntrega({ ...base, estado: "COBRADO" }, { entregadoEn: HOY }, HOY).ok).toBe(false);
  });
  it("quitar contra entrega borra la entrega", () => {
    expect(decidirEntrega({ ...base, entregadoEnISO: "2026-12-01" }, { contraEntrega: false }, HOY)).toEqual({
      ok: true,
      data: { contraEntrega: false, entregadoEnISO: null },
    });
  });
  it("confirmar una entrega en un cobro normal lo vuelve contra entrega", () => {
    const r = decidirEntrega({ ...base, contraEntrega: false }, { entregadoEn: HOY }, HOY);
    expect(r).toEqual({ ok: true, data: { contraEntrega: true, entregadoEnISO: HOY } });
  });
  it("sin cambios no escribe", () => {
    expect(decidirEntrega(base, { contraEntrega: true }, HOY)).toEqual({ ok: false, error: "Nada que guardar." });
    expect(decidirEntrega(base, {}, HOY).ok).toBe(false);
  });
});

describe("lineaDeEntrega", () => {
  it("dice qué pasó", () => {
    expect(lineaDeEntrega(base, { contraEntrega: true, entregadoEnISO: HOY }, "alex", "la cuota 3")).toContain("confirmó la entrega");
    expect(lineaDeEntrega({ ...base, entregadoEnISO: HOY }, { contraEntrega: true, entregadoEnISO: null }, "alex", "x")).toContain("deshizo");
    expect(lineaDeEntrega({ ...base, contraEntrega: false }, { contraEntrega: true, entregadoEnISO: null }, "alex", "x")).toContain("contra entrega");
  });
});
