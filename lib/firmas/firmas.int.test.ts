/**
 * lib/firmas/firmas.int.test.ts — LAS FIRMAS de una copia del diseño de la integración contra una base REAL (4 dic): se
 * firma sin candados aceptando lo que falta, cada papel pide su celda, y la firma se cae sola cuando cambia el documento.
 * Correr con la base local: `npx vitest run --project integration lib/firmas/firmas.int.test.ts`.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn, revalidateTag: () => {} }));

/* Las celdas que tiene quien pide («seccion.accion») y los clientes que no abre. */
const acceso = vi.hoisted(() => ({ celdas: new Set<string>(), noAbre: new Set<string>() }));
vi.mock("@/lib/auth/api-guards", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/auth/api-guards")>();
  const { NextResponse } = await import("next/server");
  const { prisma } = await import("@/lib/db/prisma");
  return {
    ...real,
    guardAccessToProject: async (projectId: string) => {
      const p = await prisma.project.findUnique({ where: { id: projectId }, select: { clientId: true } });
      if (!p) return NextResponse.json({ error: "Proyecto no existe" }, { status: 404 });
      return acceso.noAbre.has(p.clientId) ? NextResponse.json({ error: "sin acceso" }, { status: 403 }) : { clientId: p.clientId };
    },
    guardPermission: async (seccion: string, accion: string) =>
      acceso.celdas.has(`${seccion}.${accion}`)
        ? { user: { email: "alex@smarteamcr.com" }, teamMember: { name: "Alex Vanegas" }, role: "CSL" }
        : NextResponse.json({ error: "sin permiso" }, { status: 403 }),
  };
});

import { NextRequest } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { GET, POST } from "@/app/api/projects/[projectId]/artefactos/[canvasId]/firmas/route";
import { POST as COMENTAR } from "@/app/api/projects/[projectId]/artefactos/[canvasId]/comentarios/route";
import { crearCopia } from "@/lib/artefactos/copias-server";
import type { EstadoDeLaFirma } from "./firmas";

const params = (projectId: string, canvasId: string) => ({ params: Promise.resolve({ projectId, canvasId }) });
const leer = async (projectId: string, canvasId: string) => {
  const r = await GET(new NextRequest("http://localhost/x") as never, params(projectId, canvasId));
  return { status: r.status, d: (await r.json()) as { firmas: EstadoDeLaFirma[]; puede: Record<string, boolean> } };
};
const firmar = async (projectId: string, canvasId: string, body: unknown) => {
  const r = await POST(new NextRequest("http://localhost/x", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }) as never, params(projectId, canvasId));
  return { status: r.status, d: (await r.json()) as { firmas?: EstadoDeLaFirma[]; falta?: string[] } };
};

async function copia(nombre: string) {
  const c = await prisma.client.create({ data: { name: nombre, kind: "CLIENTE" } });
  const p = await prisma.project.create({ data: { clientId: c.id, name: "Desarrollo e integración" } });
  const { canvasId } = await crearCopia({ projectId: p.id, tipo: "integration-design", porEmail: null });
  return { c, p, canvasId };
}

beforeEach(() => {
  acceso.celdas = new Set(["desarrollo.validate"]);
  acceso.noAbre = new Set();
});

describe("las firmas del diseño de la integración", () => {
  it("⭐ Validado firma sin las demás aceptando lo que falta, queda escrito, y se cae sola si el documento cambia", async () => {
    const { p, canvasId } = await copia("Cemaco (test)");
    const antes = await leer(p.id, canvasId);
    expect(antes.d.puede).toEqual({ cse: false, tecnica: false, validado: true });

    const falta = ["Valido sin la firma del CSE", "Valido sin la firma técnica de Alejandro", "Valido sin haber hecho el recorrido"];
    // Aceptar menos de lo que falta: 409 con lo que falta, y no firma.
    const corto = await firmar(p.id, canvasId, { papel: "validado", aceptado: falta.slice(0, 1), recorrido: false });
    expect(corto).toMatchObject({ status: 409, d: { falta } });

    const fechaAntes = await prisma.projectCanvas.findUniqueOrThrow({ where: { id: canvasId }, select: { contentUpdatedAt: true } });
    const ok = await firmar(p.id, canvasId, { papel: "validado", aceptado: falta, recorrido: false });
    expect(ok.status).toBe(201);
    const v = (await leer(p.id, canvasId)).d.firmas.find((f) => f.papel === "validado")!;
    expect(v).toMatchObject({ vigente: true, firma: { por: "Alex Vanegas", sinCumplir: falta } });
    // Firmar no es contenido: no marca «cambios sin publicar».
    expect((await prisma.projectCanvas.findUniqueOrThrow({ where: { id: canvasId }, select: { contentUpdatedAt: true } })).contentUpdatedAt).toEqual(fechaAntes.contentUpdatedAt);

    // Comentar no cambia el documento: la firma sigue valiendo.
    acceso.celdas.add("desarrollo.generate");
    const comentario = await COMENTAR(
      new NextRequest("http://localhost/x", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ seccion: "tramas", texto: "Falta la T2" }) }) as never,
      params(p.id, canvasId),
    );
    expect(comentario.status).toBe(201);
    expect((await leer(p.id, canvasId)).d.firmas.find((f) => f.papel === "validado")).toMatchObject({ vigente: true });

    // Editar una sección, sí: la firma se cae sola.
    const seccion = await prisma.canvasSection.findFirstOrThrow({ where: { canvasId, key: "que_cambia" }, select: { id: true } });
    await prisma.canvasBlock.create({ data: { sectionId: seccion.id, blockType: "CARD", data: { filas: [{ celdas: ["Las ventas"] }] }, source: "HUMAN", status: "CONFIRMED" } });
    const despues = (await leer(p.id, canvasId)).d.firmas.find((f) => f.papel === "validado")!;
    expect(despues).toMatchObject({ vigente: false, firma: { por: "Alex Vanegas" } });
  });

  it("⛔ cada papel pide su celda, y la copia de otro cliente no se alcanza", async () => {
    const { p, canvasId } = await copia("Alfa (test)");
    expect((await firmar(p.id, canvasId, { papel: "tecnica", aceptado: ["Firmo sin la firma del CSE", "Firmo sin haber hecho el recorrido"], recorrido: false })).status).toBe(403);
    acceso.celdas.add("desarrollo.estimate");
    expect((await firmar(p.id, canvasId, { papel: "tecnica", aceptado: ["Firmo sin la firma del CSE", "Firmo sin haber hecho el recorrido"], recorrido: false })).status).toBe(201);

    const ajena = await copia("Beta (test)");
    acceso.noAbre.add(ajena.c.id);
    expect((await firmar(p.id, ajena.canvasId, { papel: "validado", aceptado: [], recorrido: true })).status).toBe(404);
    expect((await firmar(ajena.p.id, ajena.canvasId, { papel: "validado", aceptado: [], recorrido: true })).status).toBe(403);
    expect((await leer(ajena.p.id, ajena.canvasId)).status).toBe(403);
  });
});
