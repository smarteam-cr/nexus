/**
 * lib/cobranza/papelera.int.test.ts — mandar a la papelera y restaurar, de punta a punta, contra una base REAL
 * (2026-12-11, cambio 4 de Finanzas). La regla suelta la cubre papelera.test.ts; esto prueba el viaje: se va de las
 * tablas vivas, vuelve igual con los mismos ids, cierra las alertas, no se restaura dos veces y no se lleva lo cobrado.
 * Correr con la base local: `npm run test:int`.
 */
import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));

import { prisma } from "@/lib/db/prisma";
import { CobranzaError } from "./mutations";
import { mandarALaPapelera, restaurarDeLaPapelera } from "./papelera-server";

const QUIEN = "elias@test.local";
const MOTIVO = "Venta duplicada: el mismo proyecto ya estaba cargado.";

async function armar() {
  const client = await prisma.client.create({ data: { name: "CEMACO" } });
  const cuenta = await prisma.cuentaFinanciera.create({ data: { clientId: client.id, viaCobro: "ODOO" } });
  const servicio = await prisma.servicioContratado.create({
    data: {
      cuentaId: cuenta.id,
      tipoServicio: "IMPLEMENTACION",
      modalidad: "PROYECTO",
      montoTotal: 6000,
      moneda: "USD",
      estado: "ACTIVO",
      descripcion: "Fase 2",
      fechaInicioFacturacion: new Date("2027-01-04T00:00:00Z"),
    },
  });
  const plan = await prisma.planDePago.create({ data: { servicioId: servicio.id, template: "PERSONALIZADO", activo: true } });
  await prisma.cuotaPlan.createMany({
    data: [1, 2, 3, 4].map((orden) => ({
      planId: plan.id,
      orden,
      base: "PORCENTAJE" as const,
      valor: 25,
      offsetMeses: 0,
      fecha: new Date(`2027-01-${String(4 + (orden - 1) * 7).padStart(2, "0")}T00:00:00Z`),
      contraEntrega: orden === 4,
    })),
  });
  for (const orden of [1, 2, 3, 4]) {
    const dia = String(4 + (orden - 1) * 7).padStart(2, "0");
    await prisma.cobro.create({
      data: {
        servicioId: servicio.id,
        cuentaId: cuenta.id,
        planId: plan.id,
        numCuota: orden,
        periodo: "2027-01",
        fechaProgramada: new Date(`2027-01-${dia}T00:00:00Z`),
        monto: 1500,
        moneda: "USD",
        contraEntrega: orden === 4,
        notas: orden === 2 ? "La segunda la paga otra unidad" : null,
      },
    });
  }
  return { cuenta, servicio, plan };
}

/** Lo que tiene que volver igual: todo menos `updatedAt`, que lo pone la base. */
async function foto(servicioId: string) {
  const sin = <T extends { updatedAt?: Date }>(x: T) => {
    const { updatedAt: _, ...resto } = x;
    void _;
    return resto;
  };
  const servicio = await prisma.servicioContratado.findUnique({ where: { id: servicioId } });
  const planes = await prisma.planDePago.findMany({ where: { servicioId }, include: { cuotas: { orderBy: { orden: "asc" } } } });
  const cobros = await prisma.cobro.findMany({ where: { servicioId }, orderBy: { numCuota: "asc" } });
  return {
    servicio: servicio && sin(servicio),
    planes: planes.map((p) => ({ ...sin(p), cuotas: p.cuotas })),
    cobros: cobros.map(sin),
  };
}

describe("papelera de servicios", () => {
  it("se va de las tablas vivas y vuelve igual, con los mismos ids", async () => {
    const a = await armar();
    const antes = await foto(a.servicio.id);
    const alerta = await prisma.alertaCobro.create({
      data: {
        cuentaId: a.cuenta.id,
        cobroId: antes.cobros[0]!.id,
        tipo: "FACTURACION_ATRASADA",
        urgencia: "MEDIA",
        dedupeKey: `prueba-${a.servicio.id}`,
        mensaje: "Prueba",
      },
    });

    const { papeleraId } = await mandarALaPapelera(a.servicio.id, MOTIVO, QUIEN);
    expect(await prisma.servicioContratado.count({ where: { id: a.servicio.id } })).toBe(0);
    expect(await prisma.cobro.count({ where: { servicioId: a.servicio.id } })).toBe(0);
    expect(await prisma.planDePago.count({ where: { servicioId: a.servicio.id } })).toBe(0);
    const fila = await prisma.servicioEnPapelera.findUniqueOrThrow({ where: { id: papeleraId } });
    expect(fila).toMatchObject({ cuentaId: a.cuenta.id, servicioId: a.servicio.id, cobros: 4, motivo: MOTIVO, borradoPor: QUIEN, restauradoEn: null });
    const cerrada = await prisma.alertaCobro.findUnique({ where: { id: alerta.id } });
    expect(cerrada === null || cerrada.estado !== "ABIERTA", "la alerta del cobro no queda abierta").toBe(true);

    await restaurarDeLaPapelera(papeleraId, QUIEN);
    expect(await foto(a.servicio.id)).toEqual(antes);
    const restaurada = await prisma.servicioEnPapelera.findUniqueOrThrow({ where: { id: papeleraId } });
    expect(restaurada.restauradoPor).toBe(QUIEN);
    const lineas = await prisma.bitacoraCobro.findMany({ where: { cuentaId: a.cuenta.id }, orderBy: { createdAt: "asc" } });
    expect(lineas.map((l) => l.contenido).join("\n")).toMatch(/mandó a la papelera[\s\S]*restauró de la papelera/);
  });

  it("no se restaura dos veces", async () => {
    const a = await armar();
    const { papeleraId } = await mandarALaPapelera(a.servicio.id, MOTIVO, QUIEN);
    await restaurarDeLaPapelera(papeleraId, QUIEN);
    const e = await restaurarDeLaPapelera(papeleraId, QUIEN).catch((err: unknown) => err);
    expect(e).toBeInstanceOf(CobranzaError);
    expect((e as CobranzaError).status).toBe(409);
    expect(await prisma.cobro.count({ where: { servicioId: a.servicio.id } })).toBe(4);
  });

  it("no se lleva la plata cobrada", async () => {
    const a = await armar();
    await prisma.cobro.updateMany({
      where: { servicioId: a.servicio.id, numCuota: 1 },
      data: { estado: "COBRADO", fechaEmision: new Date("2027-01-04T00:00:00Z"), fechaCobro: new Date("2027-01-10T00:00:00Z") },
    });
    const e = await mandarALaPapelera(a.servicio.id, MOTIVO, QUIEN).catch((err: unknown) => err);
    expect(e).toBeInstanceOf(CobranzaError);
    expect((e as CobranzaError).status).toBe(409);
    expect(await prisma.servicioContratado.count({ where: { id: a.servicio.id } })).toBe(1);
    expect(await prisma.servicioEnPapelera.count()).toBe(0);
  });

  it("si el proyecto ya no existe, vuelve sin proyecto", async () => {
    const a = await armar();
    const proyecto = await prisma.project.create({ data: { name: "Fase 2", clientId: (await prisma.cuentaFinanciera.findUniqueOrThrow({ where: { id: a.cuenta.id } })).clientId } });
    await prisma.servicioContratado.update({ where: { id: a.servicio.id }, data: { projectId: proyecto.id } });
    const { papeleraId } = await mandarALaPapelera(a.servicio.id, MOTIVO, QUIEN);
    await prisma.project.delete({ where: { id: proyecto.id } });
    await restaurarDeLaPapelera(papeleraId, QUIEN);
    expect((await prisma.servicioContratado.findUniqueOrThrow({ where: { id: a.servicio.id } })).projectId).toBeNull();
  });
});
