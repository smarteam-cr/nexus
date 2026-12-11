import { describe, expect, it } from "vitest";
import { paseASmartAgroPorMes, totalDelPase } from "./pase-a-smartagro";

const aUsd = (monto: number, moneda: "CRC" | "USD") => (moneda === "USD" ? monto : Math.round((monto / 500) * 100) / 100);

describe("lo que se le pasa a Smart Agro", () => {
  const movs = [
    { fechaISO: "2026-11-03", monto: 3500, moneda: "USD" as const }, // la mercadería de Corea
    { fechaISO: "2026-11-20", monto: 250000, moneda: "CRC" as const },
    { fechaISO: "2026-12-01", monto: -1000, moneda: "USD" as const }, // devolvió
    { fechaISO: "2025-12-01", monto: 999, moneda: "USD" as const }, // fuera del rango
  ];
  const periodos = ["2026-11", "2026-12"];

  it("separa lo que salió de lo que volvió, por mes y en la moneda del reporte", () => {
    const r = paseASmartAgroPorMes(movs, periodos, aUsd);
    expect(r.porMes).toEqual({ "2026-11": { salio: 4000, volvio: 0 }, "2026-12": { salio: 0, volvio: 1000 } });
    expect(r.movimientos).toBe(3);
    expect(totalDelPase(r.porMes, periodos)).toEqual({ salio: 4000, volvio: 1000, neto: 3000 });
  });

  it("sin tipo de cambio no suma: lo cuenta aparte", () => {
    const r = paseASmartAgroPorMes(movs, periodos, (m, moneda) => (moneda === "USD" ? m : null));
    expect(r.porMes["2026-11"]).toEqual({ salio: 3500, volvio: 0 });
    expect(r.sinConvertir).toBe(1);
  });
});
