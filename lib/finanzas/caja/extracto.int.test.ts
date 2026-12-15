/**
 * lib/finanzas/caja/extracto.int.test.ts — el extracto del BCR contra una base REAL (2026-12-15, Finanzas en el
 * conector): si cuadra, guarda los movimientos y deja el saldo final como el saldo del último día del mes; si no cuadra,
 * no guarda nada; un mes ya registrado solo se reemplaza a pedido, y el anterior queda. `npm run test:int`.
 */
import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));

import { prisma } from "@/lib/db/prisma";
import { extractoSchema } from "./extracto";
import { leerExtracto, registrarExtracto } from "./extracto-server";

const ALEX = "aarrieta@test.local";

async function bcr() {
  return prisma.cuentaDeBanco.create({ data: { nombre: "Banco de Costa Rica (colones)", moneda: "CRC", origen: "MANUAL" } });
}

const noviembre = (cuentaId: string, o: Record<string, unknown> = {}) =>
  extractoSchema.parse({
    cuentaId,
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

describe("⛔ el extracto del BCR: cuadra o no se guarda nada", () => {
  it("cuadra: guarda los movimientos con su tipo y el saldo del 30 de noviembre", async () => {
    const cuenta = await bcr();
    const r = await registrarExtracto(noviembre(cuenta.id), ALEX, "claude");
    expect(r.movimientos).toBe(3);
    expect(r.reemplazo).toBe(false);
    const leido = await leerExtracto(cuenta.id, "2026-11");
    expect(leido?.movimientos.map((m) => m.tipo)).toEqual(["COBRO", "TRASLADO", "INTERES"]);
    const saldo = await prisma.saldoDeCuenta.findFirstOrThrow({ where: { cuentaId: cuenta.id } });
    expect(saldo.fecha.toISOString().slice(0, 10)).toBe("2026-11-30");
    expect(Number(saldo.monto)).toBe(1_250_000.5);
  });

  it("no cuadra: no guarda el extracto ni el saldo", async () => {
    const cuenta = await bcr();
    await expect(registrarExtracto(noviembre(cuenta.id, { saldoFinal: 1_250_001 }), ALEX, "claude")).rejects.toThrow(/No cuadra/);
    expect(await prisma.extractoDeBanco.count({ where: { cuentaId: cuenta.id } })).toBe(0);
    expect(await prisma.saldoDeCuenta.count({ where: { cuentaId: cuenta.id } })).toBe(0);
  });

  it("el mismo mes otra vez: sin pedirlo, no; reemplazándolo, el anterior queda guardado como reemplazado", async () => {
    const cuenta = await bcr();
    await registrarExtracto(noviembre(cuenta.id), ALEX, "claude");
    await expect(registrarExtracto(noviembre(cuenta.id), ALEX, "claude")).rejects.toThrow(/ya está registrado/);
    const r = await registrarExtracto(noviembre(cuenta.id, { reemplazar: true }), ALEX, "claude");
    expect(r.reemplazo).toBe(true);
    const todos = await prisma.extractoDeBanco.findMany({ where: { cuentaId: cuenta.id }, orderBy: { createdAt: "asc" } });
    expect(todos).toHaveLength(2);
    expect(todos[0]!.reemplazadoPor).toBe(ALEX);
    expect(todos[1]!.reemplazadoEn).toBeNull();
  });

  it("una cuenta de Mercury no se carga a mano", async () => {
    const mercury = await prisma.cuentaDeBanco.create({ data: { nombre: "Mercury Checking", moneda: "USD", origen: "MERCURY", mercuryAccountId: "m-1" } });
    await expect(registrarExtracto(noviembre(mercury.id), ALEX, "claude")).rejects.toThrow(/Mercury/);
  });
});
