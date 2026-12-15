/**
 * lib/cobranza/incobrable.int.test.ts — marcar una cuenta INCOBRABLE contra una base REAL (2026-12-15, Finanzas en el
 * conector): firma quién y cuándo, deja la bitácora, se deshace, no se marca dos veces, y la cuenta sale de la cola de
 * cobros. La regla suelta la cubre la del esquema; esto prueba el escritor y `CUENTA_QUE_SE_COBRA`. `npm run test:int`.
 */
import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));

import { prisma } from "@/lib/db/prisma";
import { incobrableSchema, marcarIncobrable } from "./incobrable-server";
import { loadColaCobros } from "./queries";

const ALEX = "aarrieta@test.local";

async function armar() {
  const client = await prisma.client.create({ data: { name: "Kaizen Kapital" } });
  const cuenta = await prisma.cuentaFinanciera.create({ data: { clientId: client.id, viaCobro: "ODOO" } });
  const servicio = await prisma.servicioContratado.create({
    data: { cuentaId: cuenta.id, tipoServicio: "SUSCRIPCION", modalidad: "RECURRENTE", montoTotal: 10200, moneda: "USD" },
  });
  await prisma.cobro.create({
    data: { servicioId: servicio.id, cuentaId: cuenta.id, periodo: "2027-01", fechaProgramada: new Date("2027-01-15T00:00:00Z"), monto: 850, moneda: "USD" },
  });
  return { cuenta };
}

describe("⛔ una cuenta incobrable: firmada, en la bitácora, reversible y fuera de lo por cobrar", () => {
  it("marca con el motivo y la firma, y la cuenta sale de la cola de cobros", async () => {
    const { cuenta } = await armar();
    expect((await loadColaCobros("2026-12-15")).filter((c) => c.cuentaId === cuenta.id)).toHaveLength(1);

    const r = await marcarIncobrable(cuenta.id, { incobrable: true, motivo: "No paga desde octubre" }, ALEX);
    expect(r.cambio).toBe(true);
    expect(r.incobrable).toMatchObject({ por: ALEX, motivo: "No paga desde octubre" });

    const fila = await prisma.cuentaFinanciera.findUniqueOrThrow({ where: { id: cuenta.id } });
    expect(fila.incobrablePor).toBe(ALEX);
    expect(fila.incobrableEn).not.toBeNull();
    expect(fila.estadoCuenta).toBe(cuenta.estadoCuenta); // no toca el estado de la cuenta
    const bitacora = await prisma.bitacoraCobro.findMany({ where: { cuentaId: cuenta.id } });
    expect(bitacora.map((b) => b.contenido)).toEqual([`Marcada incobrable por ${ALEX}. Motivo: No paga desde octubre`]);
    expect((await loadColaCobros("2026-12-15")).filter((c) => c.cuentaId === cuenta.id)).toEqual([]);
    // Los cobros siguen ahí: marcarla no borra nada.
    expect(await prisma.cobro.count({ where: { cuentaId: cuenta.id } })).toBe(1);
  });

  it("marcarla otra vez no pisa la firma ni el motivo, y deshacer la devuelve a la cola", async () => {
    const { cuenta } = await armar();
    await marcarIncobrable(cuenta.id, { incobrable: true, motivo: "Primero" }, ALEX);
    const otra = await marcarIncobrable(cuenta.id, { incobrable: true, motivo: "Segundo" }, "marco@test.local");
    expect(otra.cambio).toBe(false);
    expect(otra.incobrable).toMatchObject({ por: ALEX, motivo: "Primero" });

    const deshecha = await marcarIncobrable(cuenta.id, { incobrable: false }, "marco@test.local");
    expect(deshecha).toMatchObject({ cambio: true, incobrable: null });
    const fila = await prisma.cuentaFinanciera.findUniqueOrThrow({ where: { id: cuenta.id } });
    expect([fila.incobrableEn, fila.incobrablePor, fila.incobrableMotivo]).toEqual([null, null, null]);
    expect(await prisma.bitacoraCobro.count({ where: { cuentaId: cuenta.id } })).toBe(2);
    expect((await loadColaCobros("2026-12-15")).filter((c) => c.cuentaId === cuenta.id)).toHaveLength(1);
    expect((await marcarIncobrable(cuenta.id, { incobrable: false }, ALEX)).cambio).toBe(false);
  });

  it("sin motivo no se marca, y la base tampoco acepta la marca a medias", async () => {
    const { cuenta } = await armar();
    expect(incobrableSchema.safeParse({ incobrable: true }).success).toBe(false);
    expect(incobrableSchema.safeParse({ incobrable: true, motivo: "ab" }).success).toBe(false);
    expect(incobrableSchema.safeParse({ incobrable: false }).success).toBe(true);
    await expect(prisma.cuentaFinanciera.update({ where: { id: cuenta.id }, data: { incobrableEn: new Date() } })).rejects.toThrow();
  });

  it("una cuenta que no existe da 404", async () => {
    await expect(marcarIncobrable("no-existe", { incobrable: true, motivo: "x".repeat(5) }, ALEX)).rejects.toMatchObject({ status: 404 });
  });
});
