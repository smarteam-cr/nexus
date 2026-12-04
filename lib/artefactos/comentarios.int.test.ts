/**
 * lib/artefactos/comentarios.int.test.ts — LOS COMENTARIOS DEL RECORRIDO contra una base REAL (4 dic, «Recorrer el diseño»):
 *   · la ruta guarda, lista y borra en la entry `__comentarios` de la copia, sin tocar `contentUpdatedAt`;
 *   · la copia de OTRO cliente no se alcanza: por el proyecto propio responde 404, por el ajeno 403, y no escribe nada;
 *   · «Regenerar con mis comentarios» reescribe SOLO las secciones comentadas, cada una con sus comentarios, y los marca
 *     aplicados (la IA, simulada); lo que la IA no devolvió sigue pendiente;
 *   · solo se comenta una sección que la IA reescribe, en un tipo que se recorre, y hasta el tope de pendientes;
 *   · la ruta de generar: lo que la persona escribe en el recuadro de lo que falta queda como nota, y un pedido rechazado
 *     (sección propia o curada, sección y comentarios a la vez) no toma corrida ni deja nota.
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

/* Quién pide: qué clientes NO abre y qué celdas tiene («seccion.accion»): la ruta tiene que pedir la correcta. */
const acceso = vi.hoisted(() => ({ noAbre: new Set<string>(), celdas: new Set<string>() }));
vi.mock("@/lib/agents/triggered-by", () => ({ triggeredByEmail: async () => "alejandro@smarteamcr.com" }));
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
        ? { user: { email: "alejandro@smarteamcr.com" }, teamMember: { name: "Alejandro" }, role: "DEV" }
        : NextResponse.json({ error: "sin permiso" }, { status: 403 }),
  };
});

import { prisma } from "@/lib/db/prisma";
import type { BcTemplateDef } from "@/components/landing/configs/templates.defs";
import { DELETE, GET, POST } from "@/app/api/projects/[projectId]/artefactos/[canvasId]/comentarios/route";
import { POST as GENERAR } from "@/app/api/projects/[projectId]/artefactos/[canvasId]/generar/route";
import { comentariosDe, conComentario, MENSAJE_DEL_TOPE, TOPE_DE_PENDIENTES } from "@/lib/recorridos/comentarios";
import { piezaDeLasNotas } from "./contexto-de-la-copia";
import { crearCopia } from "./copias-server";
import { generarCopia } from "./generar-server";

const params = (projectId: string, canvasId: string) => ({ params: Promise.resolve({ projectId, canvasId }) });
const pedir = async (
  h: typeof GET | typeof POST | typeof DELETE | typeof GENERAR,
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
  acceso.celdas = new Set(["desarrollo.generate", "desarrollo.regenerate"]);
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

  it("⛔ comentar pide la celda de GENERAR del tipo (desarrollo.generate): con otra se lee pero no se comenta", async () => {
    const { p, canvasId } = await empresa("Gama (test)");
    for (const otra of [[], ["desarrollo.regenerate", "desarrollo.read", "desarrollo.validate"], ["kickoff.generate"]]) {
      acceso.celdas = new Set(otra);
      expect((await pedir(POST, p.id, canvasId, { method: "POST", body: { seccion: "tramas", texto: "Algo" } })).status).toBe(403);
      expect((await pedir(GET, p.id, canvasId)).d).toMatchObject({ puedeComentar: false, comentarios: [] });
    }
    acceso.celdas = new Set(["desarrollo.generate"]);
    const ok = await pedir(POST, p.id, canvasId, { method: "POST", body: { seccion: "tramas", texto: "Algo" } });
    expect(ok.status).toBe(201);
    const id = (ok.d.comentarios as { id: string }[])[0].id;
    acceso.celdas = new Set(["desarrollo.regenerate"]);
    expect((await pedir(DELETE, p.id, canvasId, { method: "DELETE", query: `?id=${id}` })).status).toBe(403);
  });

  it("⛔ solo se comenta una sección que la IA reescribe, y solo en un tipo que se recorre", async () => {
    const { p, canvasId } = await empresa("Zeta (test)");
    await prisma.canvasSection.create({ data: { canvasId, key: "custom:mia", label: "Mía", order: 90 } });
    const propia = await pedir(POST, p.id, canvasId, { method: "POST", body: { seccion: "custom:mia", texto: "Cambiar esto" } });
    expect(propia).toMatchObject({ status: 400, d: { error: expect.stringContaining("la escribiste tú") } });
    expect((await pedir(POST, p.id, canvasId, { method: "POST", body: { seccion: "cierre", texto: "Cambiar el botón" } })).status).toBe(400);
    // Una planificación no se recorre: ni se comenta ni se leen comentarios (antes guardaba y después no se podía aplicar).
    const plan = await crearCopia({ projectId: p.id, tipo: "planning", porEmail: null });
    const s = await prisma.canvasSection.findFirstOrThrow({ where: { canvasId: plan.canvasId }, select: { key: true } });
    expect((await pedir(POST, p.id, plan.canvasId, { method: "POST", body: { seccion: s.key, texto: "Algo" } })).status).toBe(404);
    expect((await pedir(GET, p.id, plan.canvasId)).status).toBe(404);
    const fila = await prisma.projectCanvas.findUniqueOrThrow({ where: { id: canvasId }, select: { sections: true } });
    expect(comentariosDe(fila.sections)).toEqual([]);
  });

  it(`⛔ hasta ${TOPE_DE_PENDIENTES} comentarios por aplicar: el siguiente no se guarda y dice por qué`, async () => {
    const { p, canvasId } = await empresa("Eta (test)");
    const fila = await prisma.projectCanvas.findUniqueOrThrow({ where: { id: canvasId }, select: { sections: true } });
    let sections: unknown = fila.sections;
    for (let i = 0; i < TOPE_DE_PENDIENTES; i++) sections = conComentario(sections, { id: `c${i}`, seccion: "tramas", texto: `Comentario ${i}`, por: "Ana", en: "2026-12-04T10:00:00.000Z" });
    await prisma.projectCanvas.update({ where: { id: canvasId }, data: { sections: sections as object[] } });

    const r = await pedir(POST, p.id, canvasId, { method: "POST", body: { seccion: "tramas", texto: "Uno más" } });
    expect(r).toMatchObject({ status: 409, d: { error: MENSAJE_DEL_TOPE } });
    const despues = await prisma.projectCanvas.findUniqueOrThrow({ where: { id: canvasId }, select: { sections: true } });
    expect(comentariosDe(despues.sections)).toHaveLength(TOPE_DE_PENDIENTES);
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
    // La ruta ya no lo acepta (arriba); uno que quedó escrito de antes no se aplica ni se pierde.
    const fila0 = await prisma.projectCanvas.findUniqueOrThrow({ where: { id: canvasId }, select: { sections: true } });
    const conElDelCierre = conComentario(fila0.sections, { id: "c-cierre", seccion: "cierre", texto: "Cambiar el botón", por: "Ana", en: "2026-12-04T10:00:00.000Z" });
    await prisma.projectCanvas.update({ where: { id: canvasId }, data: { sections: conElDelCierre as object[] } });
    await expect(generarCopia({ projectId: p.id, canvasId, agentRunId: null, conComentarios: true })).rejects.toMatchObject({ status: 400 });
    expect(generacion.fn).not.toHaveBeenCalled();
    const fila = await prisma.projectCanvas.findUniqueOrThrow({ where: { id: canvasId }, select: { sections: true } });
    expect(comentariosDe(fila.sections)[0].aplicadoEn).toBeNull();
  });
});

describe("«Regenerar con mis comentarios»: lo que la IA no devuelve", () => {
  it("⛔ una sección comentada que la IA no devolvió sigue con sus comentarios pendientes; la que devolvió, aplicados", async () => {
    const { p, canvasId } = await empresa("Theta (test)");
    await pedir(POST, p.id, canvasId, { method: "POST", body: { seccion: "tramas", texto: "Falta la T2" } });
    await pedir(POST, p.id, canvasId, { method: "POST", body: { seccion: "papel_de_cada_sistema", texto: "Manda el POS" } });
    // La IA devuelve solo las tramas.
    generacion.fn.mockImplementation(async () => ({ sections: [{ key: "tramas", data: { intro: "nuevas" } }], porQueVacias: {} }));

    const r = await generarCopia({ projectId: p.id, canvasId, agentRunId: null, conComentarios: true });

    expect(r).toEqual({ sectionCount: 1, comentariosAplicados: 1 });
    const fila = await prisma.projectCanvas.findUniqueOrThrow({ where: { id: canvasId }, select: { sections: true } });
    const porSeccion = Object.fromEntries(comentariosDe(fila.sections).map((c) => [c.seccion, c.aplicadoEn]));
    expect(porSeccion.tramas).toEqual(expect.any(String));
    expect(porSeccion.papel_de_cada_sistema).toBeNull();
  });
});

describe("la ruta de generar, por partes", () => {
  const corridas = (canvasId: string) => prisma.agentRun.count({ where: { sectionLabel: canvasId } });
  const notas = (canvasId: string) => prisma.notaDeContexto.findMany({ where: { pieza: piezaDeLasNotas(canvasId) }, select: { title: true, content: true } });

  it("⭐ lo escrito en el recuadro de lo que falta queda como nota de la copia, rotulada con la sección", async () => {
    const { p, canvasId } = await empresa("Iota (test)");
    const r = await pedir(GENERAR, p.id, canvasId, { method: "POST", body: { seccion: "tramas", instrucciones: "Las facturas las emite SAP B1" } });
    expect(r.status).toBe(202);
    expect(await notas(canvasId)).toEqual([{ title: "Para «Las tramas» (lo que faltaba)", content: "Las facturas las emite SAP B1" }]);
    // La corrida corre aparte: se espera a que termine para no dejarla viva entre pruebas.
    for (let i = 0; i < 50; i++) {
      const run = await prisma.agentRun.findUnique({ where: { id: r.d.runId as string }, select: { status: true } });
      if (run?.status !== "RUNNING") break;
      await new Promise((ok) => setTimeout(ok, 100));
    }
    expect((await prisma.agentRun.findUniqueOrThrow({ where: { id: r.d.runId as string }, select: { status: true } })).status).toBe("DONE");
  });

  it("⛔ un pedido rechazado no toma corrida ni deja nota: sección propia, curada, o sección y comentarios a la vez", async () => {
    const { p, canvasId } = await empresa("Kappa (test)");
    await prisma.canvasSection.create({ data: { canvasId, key: "custom:mia", label: "Mía", order: 90 } });
    const propia = await pedir(GENERAR, p.id, canvasId, { method: "POST", body: { seccion: "custom:mia", instrucciones: "Algo" } });
    expect(propia).toMatchObject({ status: 400, d: { error: expect.stringContaining("la escribiste tú") } });
    expect((await pedir(GENERAR, p.id, canvasId, { method: "POST", body: { seccion: "cierre", instrucciones: "Algo" } })).status).toBe(400);
    expect((await pedir(GENERAR, p.id, canvasId, { method: "POST", body: { seccion: "tramas", comentarios: true } })).status).toBe(400);
    expect(await corridas(canvasId)).toBe(0);
    expect(await notas(canvasId)).toEqual([]);
    expect(generacion.fn).not.toHaveBeenCalled();
  });

  it("⛔ con comentarios solo en secciones que la IA no reescribe, 400 sin correr nada", async () => {
    const { p, canvasId } = await empresa("Lambda (test)");
    const fila = await prisma.projectCanvas.findUniqueOrThrow({ where: { id: canvasId }, select: { sections: true } });
    await prisma.projectCanvas.update({
      where: { id: canvasId },
      data: { sections: conComentario(fila.sections, { id: "c1", seccion: "cierre", texto: "El botón", por: "Ana", en: "2026-12-04T10:00:00.000Z" }) as object[] },
    });
    const r = await pedir(GENERAR, p.id, canvasId, { method: "POST", body: { comentarios: true } });
    expect(r).toMatchObject({ status: 400, d: { error: expect.stringContaining("no escribe la IA") } });
    expect(await corridas(canvasId)).toBe(0);
  });
});
