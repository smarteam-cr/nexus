/**
 * lib/exploraciones/resumen-de-la-cuenta.int.test.ts — qué reuniones lee el Resumen del Diagnóstico de rendimiento de la
 * CUENTA (4 dic, etapa A del diseño de la integración), contra una base REAL y sin IA.
 *
 * Correr (con la base local levantada: `npm run db:local -- up`):
 *   npx vitest run lib/exploraciones/resumen-de-la-cuenta.int.test.ts --project integration
 *
 * Lo que solo una base prueba: que el chokepoint (invariante #1) deja afuera la reunión de otra empresa aunque alguien la
 * haya «elegido», y que las de puertas adentro, las sacadas y las que no ocurrieron no entran.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { prisma } from "@/lib/db/prisma";
import { transcripcionesDeLaEmpresa } from "./fuentes";

const DIA = 24 * 60 * 60 * 1000;
// Más de 400 caracteres dichos: una más corta es «una reunión casi sin conversación» y no se lee.
const CONVERSACION = [
  "Laura Pérez: Las ventas de las tiendas no llegan a HubSpot, y marketing manda la misma campaña a todos los clientes.",
  "Ana Smarteam: ¿Cuántas compras de tienda tienen hoy el DPI del cliente, más o menos, de cada diez?",
  "Laura Pérez: Seis de cada diez, porque el cajero lo pide solo si el cliente quiere factura a su nombre.",
  "Ana Smarteam: ¿Y las devoluciones, cómo las ven hoy en los reportes de ventas de cada tienda?",
  "Laura Pérez: No las vemos. Restan en el ERP y el reporte de ventas de la tienda sigue diciendo lo vendido.",
].join("\n");

async function sembrar() {
  await prisma.sessionCategory.create({ data: { name: "Smarteam (test)", slug: "smarteam-test", kind: "internal", domains: ["smarteamcr.com"] } });
  const ceiba = await prisma.client.create({ data: { name: "Ceiba (test)", kind: "CLIENTE", emailDomains: ["ceiba.test"] }, select: { id: true } });
  const otra = await prisma.client.create({ data: { name: "Otra (test)", kind: "CLIENTE", emailDomains: ["otra.test"] }, select: { id: true } });
  const ahora = Date.now();
  const base = (id: string, dias: number, clientId: string, participants: string[], transcript: string | null = CONVERSACION) => ({
    id,
    title: id,
    date: new Date(ahora - dias * DIA),
    participants,
    transcript,
    resolvedClientId: clientId,
  });
  await prisma.firefliesSession.createMany({
    data: [
      base("ceiba-reciente", 2, ceiba.id, ["cse@smarteamcr.com", "laura@ceiba.test"]),
      base("ceiba-elegida-vieja", 90, ceiba.id, ["cse@smarteamcr.com", "laura@ceiba.test"]),
      base("ceiba-interna", 1, ceiba.id, ["cse@smarteamcr.com", "dev@smarteamcr.com"]),
      base("ceiba-sacada", 3, ceiba.id, ["cse@smarteamcr.com", "laura@ceiba.test"]),
      base("ceiba-sin-texto", 4, ceiba.id, ["cse@smarteamcr.com", "laura@ceiba.test"], null),
      { ...base("ceiba-solo-notas", 0.5, ceiba.id, ["cse@smarteamcr.com", "laura@ceiba.test"], null), summary: { overview: "Notas de Gemini sin transcripción." } },
      base("ceiba-elegida-2", 60, ceiba.id, ["cse@smarteamcr.com", "laura@ceiba.test"]),
      base("ceiba-futura", -3, ceiba.id, ["cse@smarteamcr.com", "laura@ceiba.test"]),
      base("otra-elegida", 1, otra.id, ["cse@smarteamcr.com", "jefe@otra.test"]),
    ],
  });
  return { ceibaId: ceiba.id };
}

describe("el Resumen de la cuenta lee las reuniones de la empresa (etapa A)", () => {
  it("lee las de la empresa, las elegidas primero, y nunca las de otra empresa, las internas, las sacadas ni las futuras", async () => {
    const { ceibaId } = await sembrar();
    const r = await transcripcionesDeLaEmpresa(ceibaId, {
      cuantas: 8,
      caracteres: 10_000,
      // «otra-elegida» es de otra empresa: aunque esté en la lista, el chokepoint no la deja pasar.
      elegidas: ["ceiba-elegida-vieja", "otra-elegida"],
      fuera: ["meet:ceiba-sacada"],
    });
    expect(r.sesiones).toEqual(["ceiba-elegida-vieja", "ceiba-reciente", "ceiba-elegida-2"]);
    expect(r.fuentes.map((f) => f.id)).toEqual(["S1", "S2", "S3"]);
    expect(r.fuentes[0].texto).toContain("Seis de cada diez");
    expect(r.todas.map((t) => t.id)).toEqual(r.sesiones);
    expect(r.todas.every((t) => t.origen === "meet" && t.texto === "transcripcion")).toBe(true);
    expect(r.reuniones.every((x) => x.deTrabajo === true)).toBe(true);
  });

  it("respeta el tope de reuniones; una con solo notas no ocupa lugar (el Resumen cita solo transcripciones)", async () => {
    const { ceibaId } = await sembrar();
    const r = await transcripcionesDeLaEmpresa(ceibaId, { cuantas: 1, caracteres: 10_000 });
    expect(r.sesiones).toEqual(["ceiba-reciente"]);
  });

  it("las elegidas ocupan como mucho la mitad de los lugares: la otra mitad es lo reciente", async () => {
    const { ceibaId } = await sembrar();
    const r = await transcripcionesDeLaEmpresa(ceibaId, { cuantas: 2, caracteres: 10_000, elegidas: ["ceiba-elegida-vieja", "ceiba-elegida-2"] });
    expect(r.sesiones).toEqual(["ceiba-elegida-2", "ceiba-reciente"]);
  });

  it("sin reuniones con texto de la empresa, no devuelve nada", async () => {
    await prisma.sessionCategory.create({ data: { name: "Smarteam (test)", slug: "smarteam-test", kind: "internal", domains: ["smarteamcr.com"] } });
    const sola = await prisma.client.create({ data: { name: "Sola (test)", kind: "CLIENTE" }, select: { id: true } });
    const r = await transcripcionesDeLaEmpresa(sola.id, { cuantas: 8, caracteres: 10_000 });
    expect(r).toEqual({ fuentes: [], reuniones: [], sesiones: [], todas: [] });
  });
});
