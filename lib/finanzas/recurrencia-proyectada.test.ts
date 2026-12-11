import { describe, expect, it } from "vitest";
import { conRecurrenciaProyectada, recurrenciaProyectada, reporteConRecurrenciaProyectada, type SuscripcionParaProyectar } from "./recurrencia-proyectada";

const base: SuscripcionParaProyectar = {
  montoMensual: 2000,
  moneda: "USD",
  fechaInicioFacturacion: "2026-09-15",
  duracionMeses: 12,
  contratoFin: null,
  diaCobroAncla: null,
  ultimaCuotaCargada: 7, // cargada hasta marzo de 2027 (hoy + 3)
};

describe("recurrenciaProyectada", () => {
  it("proyecta desde la cuota que sigue a la última cargada hasta el fin del contrato", () => {
    const out = recurrenciaProyectada([base], { hoyISO: "2026-12-11", hastaPeriodo: "2027-12" });
    // Cuotas 8..12 = abr–ago de 2027; la 13 (15-sep) cae el día del fin y no se cobra.
    expect(out.map((c) => c.periodo)).toEqual(["2027-04", "2027-05", "2027-06", "2027-07", "2027-08"]);
    expect(out.every((c) => c.monto === 2000 && c.moneda === "USD")).toBe(true);
  });

  it("sin fin de contrato llega hasta el último mes pedido", () => {
    const out = recurrenciaProyectada([{ ...base, duracionMeses: null }], { hoyISO: "2026-12-11", hastaPeriodo: "2027-12" });
    expect(out.at(-1)?.periodo).toBe("2027-12");
    expect(out).toHaveLength(9);
  });

  it("el fin escrito en el contrato manda sobre la duración", () => {
    const out = recurrenciaProyectada([{ ...base, contratoFin: "2027-06-01" }], { hoyISO: "2026-12-11", hastaPeriodo: "2027-12" });
    expect(out.map((c) => c.periodo)).toEqual(["2027-04", "2027-05"]);
  });

  it("no proyecta meses que ya pasaron ni lo ya cargado", () => {
    const out = recurrenciaProyectada([{ ...base, ultimaCuotaCargada: null, duracionMeses: null }], { hoyISO: "2026-12-11", hastaPeriodo: "2027-01" });
    expect(out.map((c) => c.periodo)).toEqual(["2026-12", "2027-01"]);
  });

  it("sin inicio o sin monto no inventa nada", () => {
    expect(recurrenciaProyectada([{ ...base, fechaInicioFacturacion: null }], { hoyISO: "2026-12-11", hastaPeriodo: "2027-12" })).toEqual([]);
    expect(recurrenciaProyectada([{ ...base, montoMensual: 0 }], { hoyISO: "2026-12-11", hastaPeriodo: "2027-12" })).toEqual([]);
  });
});

describe("conRecurrenciaProyectada: un solo «Por facturar»", () => {
  it("suma lo proyectado del mes, y sin nada que sumar devuelve el mismo mes", () => {
    const m = { periodo: "2027-03", pendienteFacturar: 5000, facturado: 0 };
    expect(conRecurrenciaProyectada(m, { "2027-03": 2000 }).pendienteFacturar).toBe(7000);
    expect(conRecurrenciaProyectada(m, { "2027-04": 2000 })).toBe(m);
    expect(conRecurrenciaProyectada(m, undefined)).toBe(m);
  });
  it("el reporte entero: la meta lee lo mismo que el gráfico", () => {
    const r = { meses: [{ periodo: "2027-01", pendienteFacturar: 100 }, { periodo: "2027-02", pendienteFacturar: 0 }], recurrenciaProyectada: { "2027-02": 50 } };
    expect(reporteConRecurrenciaProyectada(r).meses.map((m) => m.pendienteFacturar)).toEqual([100, 50]);
    const sin = { meses: r.meses };
    expect(reporteConRecurrenciaProyectada(sin)).toBe(sin);
    // Una sola vez: aplicarlo de nuevo no suma dos veces, y el total del año lo lleva.
    const conTotal = { ...r, indicadores: { pendienteFacturarTotal: 100 } };
    const una = reporteConRecurrenciaProyectada(conTotal);
    expect(una.indicadores.pendienteFacturarTotal).toBe(150);
    expect(una.meses[1]).toMatchObject({ pendienteFacturar: 50, recurrenciaProyectada: 50 });
    const dos = reporteConRecurrenciaProyectada(una);
    expect(dos.meses.map((m) => m.pendienteFacturar)).toEqual([100, 50]);
    expect(dos.indicadores.pendienteFacturarTotal).toBe(150);
  });
});
