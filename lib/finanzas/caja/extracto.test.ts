import { describe, expect, it } from "vitest";
import { extractoSchema, finDelMesAnterior, movimientoDeExtractoSchema, revisarExtracto, ultimoDiaDelMes, type ExtractoInput } from "./extracto";

const formato = (n: number) => `₡${n.toFixed(2)}`;

const extracto = (o: Partial<ExtractoInput> = {}): ExtractoInput =>
  extractoSchema.parse({
    cuentaId: "cuenta-bcr-colones",
    periodo: "2026-11",
    saldoInicial: 1_000_000,
    saldoFinal: 1_250_000.5,
    movimientos: [
      { fecha: "2026-11-03", descripcion: "Pago de cliente", monto: 500_000.5, tipo: "COBRO" },
      { fecha: "2026-11-10", descripcion: "Traslado al BAC", monto: -200_000, tipo: "TRASLADO" },
      { fecha: "2026-11-28", descripcion: "Comisión", monto: -50_000, tipo: "INTERES" },
    ],
    ...o,
  });

describe("el extracto del BCR: si no cuadra al centavo, no se guarda nada", () => {
  it("cuadra: suma entradas, salidas y cada tipo, con el traslado aparte", () => {
    const r = revisarExtracto(extracto(), "2026-12-15", formato);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.entradas).toBe(500_000.5);
    expect(r.salidas).toBe(250_000);
    expect(r.porTipo).toEqual([
      { tipo: "TRASLADO", movimientos: 1, entradas: 0, salidas: 200_000 },
      { tipo: "COBRO", movimientos: 1, entradas: 500_000.5, salidas: 0 },
      { tipo: "INTERES", movimientos: 1, entradas: 0, salidas: 50_000 },
    ]);
    expect(r.avisos).toEqual([]);
  });

  it("no cuadra por un centavo: dice la diferencia y que no se guardó nada", () => {
    const r = revisarExtracto(extracto({ saldoFinal: 1_250_000.51 }), "2026-12-15", formato);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.diferencia).toBe(0.01);
    expect(r.motivo).toContain("No cuadra");
    expect(r.motivo).toContain("No se guardó nada");
  });

  it("los decimales de coma flotante no lo hacen fallar", () => {
    const r = revisarExtracto(
      extracto({ saldoInicial: 0.1, saldoFinal: 0.3, movimientos: [{ fecha: "2026-11-01", descripcion: "x", referencia: null, monto: 0.2, tipo: "OTRO" }] }),
      "2026-12-15",
      formato,
    );
    expect(r.ok).toBe(true);
  });

  it("un movimiento de otro mes, o un mes que no empezó, no se guarda", () => {
    const otroMes = revisarExtracto(
      extracto({ movimientos: [{ fecha: "2026-10-31", descripcion: "Del mes pasado", referencia: null, monto: 250_000.5, tipo: "COBRO" }] }),
      "2026-12-15",
      formato,
    );
    expect(otroMes.ok).toBe(false);
    expect(!otroMes.ok && otroMes.motivo).toContain("Un extracto es de un solo mes");
    // Sin movimientos y con el mismo saldo: cuadraría; lo que lo frena es el mes.
    const sinMovimientos = { movimientos: [], saldoFinal: 1_000_000 };
    expect(revisarExtracto(extracto({ ...sinMovimientos, periodo: "2026-11" }), "2026-12-15", formato).ok).toBe(true);
    const futuro = revisarExtracto(extracto({ ...sinMovimientos, periodo: "2027-01" }), "2026-12-15", formato);
    expect(!futuro.ok && futuro.motivo).toContain("todavía no terminó");
    // El mes en curso tampoco: su saldo final quedaría con fecha futura (el 31) y taparía los saldos de la Caja.
    const enCurso = revisarExtracto(extracto({ ...sinMovimientos, periodo: "2026-12" }), "2026-12-15", formato);
    expect(!enCurso.ok && enCurso.motivo).toContain("todavía no terminó");
  });

  it("una fecha que no existe y un monto con más de dos decimales no pasan", () => {
    const mov = { descripcion: "x", referencia: null, tipo: "OTRO" as const };
    expect(movimientoDeExtractoSchema.safeParse({ ...mov, fecha: "2026-11-31", monto: 10 }).success).toBe(false);
    expect(movimientoDeExtractoSchema.safeParse({ ...mov, fecha: "2026-02-30", monto: 10 }).success).toBe(false);
    expect(movimientoDeExtractoSchema.safeParse({ ...mov, fecha: "2026-11-30", monto: 1.005 }).success).toBe(false);
    expect(movimientoDeExtractoSchema.safeParse({ ...mov, fecha: "2026-11-30", monto: 1234.56 }).success).toBe(true);
    expect(movimientoDeExtractoSchema.safeParse({ ...mov, fecha: "2024-02-29", monto: -0.1 }).success).toBe(true);
    // Montos grandes en colones: con `n * 100` la coma flotante rechazaba estos.
    for (const monto of [134_218_019.67, 665_606_467.42, -987_654_321.99, 99_999_999_999.99])
      expect(movimientoDeExtractoSchema.safeParse({ ...mov, fecha: "2026-11-30", monto }).success).toBe(true);
    expect(movimientoDeExtractoSchema.safeParse({ ...mov, fecha: "2026-11-30", monto: 134_218_019.675 }).success).toBe(false);
  });

  it("avisa sin frenar: un cobro que sale o un gasto que entra", () => {
    const r = revisarExtracto(
      extracto({
        saldoFinal: 1_000_000,
        movimientos: [
          { fecha: "2026-11-03", descripcion: "Devolución", referencia: null, monto: -10, tipo: "COBRO" },
          { fecha: "2026-11-04", descripcion: "Reintegro", referencia: null, monto: 10, tipo: "GASTO" },
        ],
      }),
      "2026-12-15",
      formato,
    );
    expect(r.ok && r.avisos.length).toBe(2);
  });

  it("un movimiento en cero o sin descripción no pasa la entrada", () => {
    expect(() => extracto({ movimientos: [{ fecha: "2026-11-03", descripcion: "x", referencia: null, monto: 0.001, tipo: "OTRO" }] })).toThrow();
    expect(() => extracto({ movimientos: [{ fecha: "2026-11-03", descripcion: " ", referencia: null, monto: 5, tipo: "OTRO" }] })).toThrow();
  });

  it("los días del mes", () => {
    expect(ultimoDiaDelMes("2026-02")).toBe("2026-02-28");
    expect(ultimoDiaDelMes("2026-12")).toBe("2026-12-31");
    expect(finDelMesAnterior("2027-01")).toBe("2026-12-31");
    expect(finDelMesAnterior("2026-03")).toBe("2026-02-28");
  });
});
