/**
 * lib/artefactos/recorrido.int.test.ts — LAS EXPLICACIONES DE «RECORRER EL DISEÑO» contra una base REAL, con la IA simulada
 * (Elías, 4 dic: «el recorrido no explica: repite»):
 *   · al abrir, UNA llamada a Haiku para todas las secciones, con el contenido vigente de cada una; lo que vuelve se guarda
 *     en la entry `__recorrido` de la copia sin tocar `contentUpdatedAt`, medido con el `agentSlug` del tipo;
 *   · la segunda apertura no gasta; si una sección cambia, se pide SOLO esa y las demás salen de la caché;
 *   · si la IA falla, responde lo que hay en la caché y `parcial` (la pantalla se queda con el respaldo);
 *   · ocultar y volver a mostrar una sección no vuelve a gastar; una respuesta cortada guarda lo que llegó entero, y tras
 *     una corrida a medias la siguiente apertura no vuelve a pagar (el freno);
 *   · con la huella de la pantalla, la sección que en la base dice otra cosa no se explica (`desfasadas`);
 *   · la copia de otro cliente no se alcanza (404 por el proyecto propio, 403 por el ajeno) y sin `asistente.read`, 403.
 * Correr con la base local: `npx vitest run --project integration lib/artefactos/recorrido.int.test.ts`.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn, revalidateTag: () => {} }));

/* La IA simulada: guarda cada pedido (y con qué contexto del medidor llegó) y responde una explicación por key pedida. */
const ia = vi.hoisted(() => ({
  pedidos: [] as { model: string; user: string; ctx: unknown }[],
  falla: false,
  /** Responde solo las primeras N keys pedidas (null: todas). */
  soloKeys: null as number | null,
  /** La respuesta llega cortada por los tokens, a media última entrada. */
  cortada: false,
}));
vi.mock("@/lib/anthropic", async (original) => {
  const { contextoDeIA } = await import("@/lib/ai/contexto-de-corrida");
  return {
    ...(await original<typeof import("@/lib/anthropic")>()),
    getAnthropic: () => ({
      messages: {
        create: async (pedido: { model: string; messages: { content: string }[] }) => {
          const user = pedido.messages[0].content;
          ia.pedidos.push({ model: pedido.model, user, ctx: contextoDeIA() });
          if (ia.falla) throw new Error("La IA no respondió");
          const keys = [...user.matchAll(/### key: (\S+)/g)].map((m) => m[1]);
          const explicaciones = keys.slice(0, ia.soloKeys ?? keys.length).map((key) => ({ key, texto: `Explicación de ${key} para este cliente, en palabras simples (vuelta ${ia.pedidos.length}).` }));
          const text = JSON.stringify({ explicaciones });
          if (ia.cortada) return { content: [{ type: "text", text: text.slice(0, text.length - 30) }], stop_reason: "max_tokens" };
          return { content: [{ type: "text", text }], stop_reason: "end_turn" };
        },
      },
    }),
  };
});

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
        ? { user: { email: "alejandro@smarteamcr.com" }, teamMember: { name: "Alejandro" }, role: "CSE" }
        : NextResponse.json({ error: "sin permiso" }, { status: 403 }),
  };
});

import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { POST } from "@/app/api/projects/[projectId]/artefactos/[canvasId]/recorrido/route";
import { CLAVE_DEL_RECORRIDO, explicacionesGuardadas, huellaDeLaSeccion, MODELO_DEL_RECORRIDO, ORIGEN_DEL_RECORRIDO, seccionDeLaFila } from "@/lib/recorridos/explicaciones";
import { DISENO_INTEGRACION_DEF_BY_KEY } from "@/components/landing/configs/diseno-integracion.defs";
import { leerCasoDeCemaco } from "@/lib/diseno-integracion/__fixtures__/cemaco";
import { crearCopia } from "./copias-server";

const caso = leerCasoDeCemaco();

const pedir = async (projectId: string, canvasId: string, body: unknown = {}) => {
  const { NextRequest } = await import("next/server");
  const req = new NextRequest(new Request("http://localhost/x", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }));
  const r = await POST(req as never, { params: Promise.resolve({ projectId, canvasId }) });
  return { status: r.status, d: (await r.json()) as { explicaciones?: Record<string, string>; parcial?: boolean; desfasadas?: string[]; error?: string } };
};

/** Lo que dice una sección hoy: su bloque CARD (como lo deja la generación), reemplazado. */
async function escribir(canvasId: string, key: string, data: unknown) {
  const { id: sectionId } = await prisma.canvasSection.findUniqueOrThrow({ where: { canvasId_key: { canvasId, key } }, select: { id: true } });
  await prisma.canvasBlock.deleteMany({ where: { sectionId } });
  await prisma.canvasBlock.create({ data: { sectionId, blockType: "CARD", data: data as Prisma.InputJsonValue, order: 0, source: "AGENT", status: "CONFIRMED" } });
}

async function empresa(nombre: string) {
  const c = await prisma.client.create({ data: { name: nombre, kind: "CLIENTE" } });
  const p = await prisma.project.create({ data: { clientId: c.id, name: "CEMACO" } });
  const { canvasId } = await crearCopia({ projectId: p.id, tipo: "integration-design", porEmail: null });
  // El contenido real de Cemaco en las tres secciones de diagrama.
  await escribir(canvasId, "la_historia", caso.la_historia);
  await escribir(canvasId, "modelo_de_objetos", caso.modelo_de_objetos);
  await escribir(canvasId, "tramas", caso.tramas);
  return { c, p, canvasId };
}

const keysPedidas = (user: string) => [...user.matchAll(/### key: (\S+)/g)].map((m) => m[1]);

/** Oculta (o vuelve a mostrar) una sección con el ojo: el `hidden` de su entry en el Json de la copia. */
async function ocultar(canvasId: string, key: string, hidden: boolean) {
  const { sections } = await prisma.projectCanvas.findUniqueOrThrow({ where: { id: canvasId }, select: { sections: true } });
  const nuevas = (sections as { key: string }[]).map((e) => (e.key === key ? { ...e, hidden } : e));
  await prisma.projectCanvas.update({ where: { id: canvasId }, data: { sections: nuevas as Prisma.InputJsonValue } });
}

/** Las huellas como las saca la pantalla: de la fila (título, label de la definición y bloques), con la misma función. */
async function huellasDeLaPantalla(canvasId: string): Promise<Record<string, string>> {
  const filas = await prisma.canvasSection.findMany({
    where: { canvasId },
    select: { key: true, label: true, titleOverride: true, blocks: { select: { blockType: true, order: true, data: true } } },
  });
  return Object.fromEntries(
    filas.map((f) => [f.key, huellaDeLaSeccion(seccionDeLaFila({ titleOverride: f.titleOverride, label: f.label, labelDeLaDefinicion: DISENO_INTEGRACION_DEF_BY_KEY[f.key]?.label, blocks: f.blocks }))]),
  );
}

beforeEach(() => {
  ia.pedidos = [];
  ia.falla = false;
  ia.soloKeys = null;
  ia.cortada = false;
  acceso.noAbre = new Set();
  acceso.celdas = new Set(["asistente.read"]);
});

describe("las explicaciones del recorrido", () => {
  it("al abrir: una sola llamada a Haiku con todas las secciones, guardada en la copia sin tocar contentUpdatedAt y medida", async () => {
    const { c, p, canvasId } = await empresa("Cemaco (test)");
    const antes = await prisma.projectCanvas.findUniqueOrThrow({ where: { id: canvasId }, select: { contentUpdatedAt: true } });

    const r = await pedir(p.id, canvasId);
    expect(r.status).toBe(200);
    expect(ia.pedidos).toHaveLength(1);
    const [pedido] = ia.pedidos;
    expect(pedido.model).toBe(MODELO_DEL_RECORRIDO);
    expect(pedido.ctx).toMatchObject({ agentSlug: "artefacto:integration-design", origen: ORIGEN_DEL_RECORRIDO, clientId: c.id, projectId: p.id, triggeredByEmail: "alejandro@smarteamcr.com" });
    // El contenido vigente de cada sección, con su propósito; sin el cierre (lo pinta el contexto).
    const keys = keysPedidas(pedido.user);
    expect(keys).toEqual(expect.arrayContaining(["portada", "lo_que_se_compro", "la_historia", "modelo_de_objetos", "tramas", "pendientes_tecnicos"]));
    expect(keys).not.toContain("cierre");
    expect(pedido.user).toContain("Cliente: Cemaco (test)");
    expect(pedido.user).toContain("Ana compra en Bebemundo Escazú");
    expect(pedido.user).toContain("Lo que le falta: Nadie definió qué pasa cuando falla");

    expect(r.d.parcial).toBe(false);
    expect(r.d.explicaciones?.tramas).toBe("Explicación de tramas para este cliente, en palabras simples (vuelta 1).");
    expect(Object.keys(r.d.explicaciones ?? {}).sort()).toEqual([...keys].sort());

    const fila = await prisma.projectCanvas.findUniqueOrThrow({ where: { id: canvasId }, select: { sections: true, contentUpdatedAt: true } });
    expect(Object.keys(explicacionesGuardadas(fila.sections)).sort()).toEqual([...keys].sort());
    expect(fila.contentUpdatedAt).toEqual(antes.contentUpdatedAt);
  });

  it("la segunda apertura no gasta; si una sección cambia, se pide SOLO esa y las demás salen de la caché", async () => {
    const { p, canvasId } = await empresa("Cemaco (test)");
    const primera = await pedir(p.id, canvasId);
    expect(ia.pedidos).toHaveLength(1);

    const segunda = await pedir(p.id, canvasId);
    expect(ia.pedidos).toHaveLength(1);
    expect(segunda.d).toEqual(primera.d);

    // El equipo edita el modelo (y otra persona oculta las fechas): solo el modelo se vuelve a explicar.
    await escribir(canvasId, "modelo_de_objetos", { ...caso.modelo_de_objetos, intro: "Cinco objetos, con la Factura nueva." });
    const tercera = await pedir(p.id, canvasId);
    expect(ia.pedidos).toHaveLength(2);
    expect(keysPedidas(ia.pedidos[1].user)).toEqual(["modelo_de_objetos"]);
    expect(ia.pedidos[1].user).toContain("Cinco objetos, con la Factura nueva.");
    expect(tercera.d.explicaciones?.modelo_de_objetos).toContain("(vuelta 2)");
    expect(tercera.d.explicaciones?.tramas).toBe(primera.d.explicaciones?.tramas);
  });

  it("si la IA falla, responde lo que hay en la caché y `parcial`, sin guardar nada nuevo", async () => {
    const { p, canvasId } = await empresa("Cemaco (test)");
    await pedir(p.id, canvasId);
    await escribir(canvasId, "tramas", { ...caso.tramas, intro: "Ahora con la trama de devoluciones." });
    ia.falla = true;
    const r = await pedir(p.id, canvasId);
    expect(r.status).toBe(200);
    expect(r.d.parcial).toBe(true);
    expect(r.d.explicaciones?.tramas).toBeUndefined();
    expect(r.d.explicaciones?.modelo_de_objetos).toContain("(vuelta 1)");
    const fila = await prisma.projectCanvas.findUniqueOrThrow({ where: { id: canvasId }, select: { sections: true } });
    expect(explicacionesGuardadas(fila.sections).tramas.texto).toContain("(vuelta 1)");
  });

  it("ocultar una sección y volver a mostrarla no vuelve a gastar: su explicación queda guardada mientras la sección exista", async () => {
    /* La edición que la pone en rojo: al guardar, quitar de la caché las explicaciones de las secciones que no se recorren
       (las ocultas) en vez de solo las que ya no existen. */
    const { p, canvasId } = await empresa("Cemaco (test)");
    await pedir(p.id, canvasId);
    await ocultar(canvasId, "tramas", true);
    await escribir(canvasId, "modelo_de_objetos", { ...caso.modelo_de_objetos, intro: "Con la Factura nueva." });
    const conOculta = await pedir(p.id, canvasId);
    expect(ia.pedidos).toHaveLength(2);
    expect(keysPedidas(ia.pedidos[1].user)).toEqual(["modelo_de_objetos"]);
    expect(conOculta.d.explicaciones?.tramas).toBeUndefined();

    await ocultar(canvasId, "tramas", false);
    const otraVez = await pedir(p.id, canvasId);
    expect(ia.pedidos).toHaveLength(2);
    expect(otraVez.d.explicaciones?.tramas).toContain("(vuelta 1)");
  });

  it("⛔ una respuesta cortada guarda las explicaciones que llegaron enteras; y con secciones sin explicar, la siguiente apertura no vuelve a pagar (freno)", async () => {
    const { p, canvasId } = await empresa("Cemaco (test)");
    ia.cortada = true;
    const primera = await pedir(p.id, canvasId);
    expect(ia.pedidos).toHaveLength(1);
    const pedidas = keysPedidas(ia.pedidos[0].user);
    const llegaron = Object.keys(primera.d.explicaciones ?? {});
    expect(primera.d.parcial).toBe(true);
    // Todas menos la última, la que se cortó a medias (que no se guarda a medias).
    expect(llegaron.sort()).toEqual(pedidas.slice(0, -1).sort());
    const fila = await prisma.projectCanvas.findUniqueOrThrow({ where: { id: canvasId }, select: { sections: true } });
    expect(Object.keys(explicacionesGuardadas(fila.sections)).sort()).toEqual(llegaron.sort());

    // Reabrir enseguida: la que falta no se vuelve a pedir (se queda el respaldo), lo guardado sale igual.
    ia.cortada = false;
    const segunda = await pedir(p.id, canvasId);
    expect(ia.pedidos).toHaveLength(1);
    expect(segunda.d.parcial).toBe(true);
    expect(Object.keys(segunda.d.explicaciones ?? {}).sort()).toEqual(llegaron.sort());
  });

  it("⛔ con la huella de la pantalla: la sección que en la base dice otra cosa no se explica (ni se paga); las que coinciden, sí", async () => {
    /* La edición que la pone en rojo: ignorar `huellas` (se explicaría el texto viejo mientras la edición no llegó). */
    const { p, canvasId } = await empresa("Cemaco (test)");
    const huellas = await huellasDeLaPantalla(canvasId);
    const r = await pedir(p.id, canvasId, { huellas: { ...huellas, tramas: "otra-huella" } });
    expect(r.status).toBe(200);
    expect(r.d.desfasadas).toEqual(["tramas"]);
    expect(r.d.explicaciones?.tramas).toBeUndefined();
    expect(keysPedidas(ia.pedidos[0].user)).not.toContain("tramas");
    expect(r.d.explicaciones?.modelo_de_objetos).toContain("(vuelta 1)");

    // La pantalla y el servidor sacan la misma huella de las mismas filas: ninguna desfasada.
    const bien = await pedir(p.id, canvasId, { huellas });
    expect(bien.d.desfasadas).toEqual([]);
    expect(bien.d.explicaciones?.tramas).toContain("(vuelta 2)");
    expect(ia.pedidos).toHaveLength(2);
    // Un cuerpo con huellas mal formadas: 400.
    expect((await pedir(p.id, canvasId, { huellas: { tramas: 3 } })).status).toBe(400);
  });

  it("⛔ la copia de otro cliente no se alcanza (404 por el propio, 403 por el ajeno), sin la celda 403, y no se gasta", async () => {
    const propia = await empresa("Alfa (test)");
    const ajena = await empresa("Beta (test)");
    acceso.noAbre.add(ajena.c.id);
    expect((await pedir(propia.p.id, ajena.canvasId)).status).toBe(404);
    expect((await pedir(ajena.p.id, ajena.canvasId)).status).toBe(403);
    acceso.celdas = new Set(["desarrollo.generate"]);
    expect((await pedir(propia.p.id, propia.canvasId)).status).toBe(403);
    // Un cuerpo con algo de más: 400.
    acceso.celdas = new Set(["asistente.read"]);
    expect((await pedir(propia.p.id, propia.canvasId, { seccion: "tramas" })).status).toBe(400);
    expect(ia.pedidos).toHaveLength(0);
    const fila = await prisma.projectCanvas.findUniqueOrThrow({ where: { id: ajena.canvasId }, select: { sections: true } });
    expect((fila.sections as { key: string }[]).some((e) => e.key === CLAVE_DEL_RECORRIDO)).toBe(false);
  });
});
