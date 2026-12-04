/**
 * lib/artefactos/comentarios.int.test.ts — LOS COMENTARIOS DEL RECORRIDO contra una base REAL (4 dic, «Recorrer el diseño»):
 *   · la ruta guarda, lista y borra en la entry `__comentarios` de la copia, sin tocar `contentUpdatedAt`;
 *   · la copia de OTRO cliente no se alcanza: por el proyecto propio responde 404, por el ajeno 403, y no escribe nada;
 *   · «Regenerar con mis comentarios» reescribe SOLO las secciones comentadas, cada una con sus comentarios, y los marca
 *     aplicados (la IA, simulada).
 * Correr con la base local: `npx vitest run --project integration lib/artefactos/comentarios.int.test.ts`.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn, revalidateTag: () => {} }));

const generacion = vi.hoisted(() => ({ fn: vi.fn(), vuelta: 0 }));
vi.mock("@/lib/business-cases/canvas-agent", async (original) => ({
  ...(await original<typeof import("@/lib/business-cases/canvas-agent")>()),
  generateSectionsForTemplate: generacion.fn,
}));

/* Quién pide: qué clientes NO abre y si tiene la celda de generar. */
const acceso = vi.hoisted(() => ({ noAbre: new Set<string>(), sinCelda: false }));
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
    guardPermission: async () =>
      acceso.sinCelda
        ? NextResponse.json({ error: "sin permiso" }, { status: 403 })
        : { user: { email: "alejandro@smarteamcr.com" }, teamMember: { name: "Alejandro" }, role: "DEV" },
  };
});

import { prisma } from "@/lib/db/prisma";
import type { BcTemplateDef } from "@/components/landing/configs/templates.defs";
import { DELETE, GET, POST } from "@/app/api/projects/[projectId]/artefactos/[canvasId]/comentarios/route";
import { comentariosDe } from "@/lib/recorridos/comentarios";
import { crearCopia } from "./copias-server";
import { generarCopia } from "./generar-server";

const params = (projectId: string, canvasId: string) => ({ params: Promise.resolve({ projectId, canvasId }) });
const pedir = async (
  h: typeof GET | typeof POST | typeof DELETE,
  projectId: string,
  canvasId: string,
  o: { body?: unknown; query?: string; method?: string } = {},
) => {
  const req = new Request(`http://localhost/x${o.query ?? ""}`, {
    method: o.method ?? "GET",
    headers: { "Content-Type": "application/json" },
    ...(o.body !== undefined ? { body: JSON.stringify(o.body) } : {}),
  });
  // La ruta lee `nextUrl`: un NextRequest de verdad.
  const { NextRequest } = await import("next/server");
  const r = await h(new NextRequest(req) as never, params(projectId, canvasId));
  return { status: r.status, d: (await r.json()) as Record<string, unknown> };
};

async function empresa(nombre: string) {
  const c = await prisma.client.create({ data: { name: nombre, kind: "CLIENTE" } });
  const p = await prisma.project.create({ data: { clientId: c.id, name: "Desarrollo e integración" } });
  const copia = await crearCopia({ projectId: p.id, tipo: "integration-design", porEmail: null });
  return { c, p, canvasId: copia.canvasId };
}

const dataDe = async (canvasId: string, key: string) =>
  (await prisma.canvasBlock.findFirst({ where: { section: { canvasId, key }, blockType: "CARD" }, select: { data: true } }))?.data;

beforeEach(() => {
  acceso.noAbre = new Set();
  acceso.sinCelda = false;
  generacion.vuelta = 0;
  generacion.fn.mockReset();
  // Una vuelta por llamada: cada sección pedida sale marcada con la vuelta, así se ve cuáles reescribió cada corrida.
  generacion.fn.mockImplementation(async (tpl: BcTemplateDef) => {
    generacion.vuelta += 1;
    return {
      sections: tpl.sections.filter((s) => s.agentGenerated !== false && !s.ctxDriven).map((s) => ({ key: s.key, data: { intro: `vuelta ${generacion.vuelta}: ${s.key}` } })),
      porQueVacias: {},
    };
  });
});

describe("la ruta de los comentarios", () => {
  it("guarda, lista y borra en la copia, con quién lo dejó, sin tocar contentUpdatedAt", async () => {
    const { p, canvasId } = await empresa("Cemaco (test)");
    const antes = await prisma.projectCanvas.findUniqueOrThrow({ where: { id: canvasId }, select: { contentUpdatedAt: true } });

    const r = await pedir(POST, p.id, canvasId, { method: "POST", body: { seccion: "tramas", texto: "Falta la trama de devoluciones" } });
    expect(r.status).toBe(201);
    const lista = await pedir(GET, p.id, canvasId);
    expect(lista.d).toMatchObject({ puedeComentar: true, comentarios: [{ seccion: "tramas", texto: "Falta la trama de devoluciones", por: "Alejandro", aplicadoEn: null }] });

    const despues = await prisma.projectCanvas.findUniqueOrThrow({ where: { id: canvasId }, select: { contentUpdatedAt: true } });
    expect(despues.contentUpdatedAt).toEqual(antes.contentUpdatedAt);

    const id = (lista.d.comentarios as { id: string }[])[0].id;
    expect((await pedir(DELETE, p.id, canvasId, { method: "DELETE", query: `?id=${id}` })).d).toEqual({ comentarios: [] });
    // Una sección que el documento no tiene, o un texto vacío: 400.
    expect((await pedir(POST, p.id, canvasId, { method: "POST", body: { seccion: "no_existe", texto: "algo" } })).status).toBe(400);
    expect((await pedir(POST, p.id, canvasId, { method: "POST", body: { seccion: "tramas", texto: " " } })).status).toBe(400);
  });

  it("⛔ la copia de otro cliente no se alcanza: por el proyecto propio 404, por el ajeno 403, y no se escribe nada", async () => {
    const propia = await empresa("Alfa (test)");
    const ajena = await empresa("Beta (test)");
    acceso.noAbre.add(ajena.c.id);

    const porElPropio = await pedir(POST, propia.p.id, ajena.canvasId, { method: "POST", body: { seccion: "tramas", texto: "Cruzado" } });
    expect(porElPropio.status).toBe(404);
    expect((await pedir(GET, propia.p.id, ajena.canvasId)).status).toBe(404);
    const porElAjeno = await pedir(POST, ajena.p.id, ajena.canvasId, { method: "POST", body: { seccion: "tramas", texto: "Cruzado" } });
    expect(porElAjeno.status).toBe(403);
    expect((await pedir(GET, ajena.p.id, ajena.canvasId)).status).toBe(403);

    const fila = await prisma.projectCanvas.findUniqueOrThrow({ where: { id: ajena.canvasId }, select: { sections: true } });
    expect(comentariosDe(fila.sections)).toEqual([]);
  });

  it("⛔ sin la celda de generar del tipo, se lee pero no se comenta", async () => {
    const { p, canvasId } = await empresa("Gama (test)");
    acceso.sinCelda = true;
    expect((await pedir(POST, p.id, canvasId, { method: "POST", body: { seccion: "tramas", texto: "Algo" } })).status).toBe(403);
    expect((await pedir(GET, p.id, canvasId)).d).toMatchObject({ puedeComentar: false, comentarios: [] });
  });
});

describe("«Regenerar con mis comentarios»", () => {
  it("⭐ reescribe SOLO las secciones comentadas, cada una con lo suyo, en una corrida, y marca los comentarios aplicados", async () => {
    const { p, canvasId } = await empresa("Delta (test)");
    await generarCopia({ projectId: p.id, canvasId, agentRunId: null }); // vuelta 1: todo el documento
    expect(await dataDe(canvasId, "que_cambia")).toEqual({ intro: "vuelta 1: que_cambia" });

    await pedir(POST, p.id, canvasId, { method: "POST", body: { seccion: "tramas", texto: "Falta la trama de devoluciones" } });
    await pedir(POST, p.id, canvasId, { method: "POST", body: { seccion: "papel_de_cada_sistema", texto: "El ERP no manda en las facturas, manda el POS" } });
    await pedir(POST, p.id, canvasId, { method: "POST", body: { seccion: "tramas", texto: "La T1 es un upsert" } });

    const r = await generarCopia({ projectId: p.id, canvasId, agentRunId: null, conComentarios: true }); // vuelta 2
    expect(r).toEqual({ sectionCount: 2, comentariosAplicados: 3 });
    expect(generacion.fn).toHaveBeenCalledTimes(2);
    const [tpl, mensaje] = generacion.fn.mock.calls[1] as [BcTemplateDef, string];
    expect(tpl.sections.map((s) => s.key).sort()).toEqual(["papel_de_cada_sistema", "tramas"]);
    expect(mensaje).toContain("REGENERAS SOLO ESTAS SECCIONES");
    expect(mensaje).toMatch(/--- «Las tramas» ---[\s\S]*Falta la trama de devoluciones \(Alejandro\)\n- La T1 es un upsert/);
    expect(mensaje).toContain("El ERP no manda en las facturas, manda el POS (Alejandro)");

    expect(await dataDe(canvasId, "tramas")).toEqual({ intro: "vuelta 2: tramas" });
    expect(await dataDe(canvasId, "papel_de_cada_sistema")).toEqual({ intro: "vuelta 2: papel_de_cada_sistema" });
    expect(await dataDe(canvasId, "que_cambia")).toEqual({ intro: "vuelta 1: que_cambia" });
    expect(await dataDe(canvasId, "modelo_de_objetos")).toEqual({ intro: "vuelta 1: modelo_de_objetos" });

    const fila = await prisma.projectCanvas.findUniqueOrThrow({ where: { id: canvasId }, select: { sections: true } });
    const comentarios = comentariosDe(fila.sections);
    expect(comentarios).toHaveLength(3);
    expect(comentarios.every((c) => !!c.aplicadoEn)).toBe(true);

    // Ya no hay nada por aplicar: no corre la IA.
    await expect(generarCopia({ projectId: p.id, canvasId, agentRunId: null, conComentarios: true })).rejects.toMatchObject({ status: 400 });
    expect(generacion.fn).toHaveBeenCalledTimes(2);
  });

  it("un comentario de una sección que no escribe la IA (el cierre) no dispara nada y sigue pendiente", async () => {
    const { p, canvasId } = await empresa("Épsilon (test)");
    await pedir(POST, p.id, canvasId, { method: "POST", body: { seccion: "cierre", texto: "Cambiar el botón" } });
    await expect(generarCopia({ projectId: p.id, canvasId, agentRunId: null, conComentarios: true })).rejects.toMatchObject({ status: 400 });
    expect(generacion.fn).not.toHaveBeenCalled();
    const fila = await prisma.projectCanvas.findUniqueOrThrow({ where: { id: canvasId }, select: { sections: true } });
    expect(comentariosDe(fila.sections)[0].aplicadoEn).toBeNull();
  });
});
