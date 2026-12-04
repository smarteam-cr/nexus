/**
 * lib/conector-claude/escrituras.int.test.ts — lo que el conector de Claude GUARDA, con filas reales (fase 3,
 * 2026-12-04). Correr con la base local: `npx vitest run --project integration <este archivo>`.
 *
 * La frontera de siempre (una cuenta ajena, o una reunión o un proyecto de otra, responden «No existe.») y lo propio de
 * escribir: la nota nunca va a HubSpot, el contexto usa la misma regla que la pantalla, generar pide confirmar antes de
 * reescribir, y cada escritura deja su AgentRun «conector-claude».
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
// Generar llama a la IA de Nexus: se simulan las puertas y el lanzador (la operación de siempre, lib/operaciones).
const generar = vi.hoisted(() => ({ aplicar: vi.fn(async () => ({ runId: "corrida-1" })), regenera: false, piezas: [] as string[] }));
vi.mock("@/lib/operaciones/documentos-server", () => ({
  GENERAR_DOCUMENTO: {
    preparar: async (_ctx: unknown, e: { pieza: string; projectId: string; clientId: string }) => {
      generar.piezas.push(e.pieza);
      return { ok: true, datos: e, linea: "Generar el documento" };
    },
    aplicar: generar.aplicar,
  },
}));
vi.mock("@/lib/entregables/lanzar-server", () => ({
  permisoParaGenerar: async (_p: unknown, o: { slug: string }) => {
    generar.piezas.push(`permiso:${o.slug}`);
    return { ok: true, gate: { section: "kickoff", action: generar.regenera ? "regenerate" : "generate" } };
  },
}));

import { prisma } from "@/lib/db/prisma";
import { pipelineByKey } from "@/lib/projects/kind";
import { contextoDeOperacion } from "@/lib/operaciones/contexto-server";
import { GENERAR_DOCUMENTO_DESDE_CLAUDE, NOTA_EN_LA_CUENTA, REUNIONES_AL_CONTEXTO } from "./escrituras-server";
import { NO_EXISTE } from "./base-server";

const CS = pipelineByKey("customer-success").hubspotPipelineId;
const DIA = 86_400_000;
let serie = 0;
const noExiste = { ok: false, texto: NO_EXISTE };

async function cuentaConProyecto(nombre: string, dueno: string, hubspotCompanyId: string | null = null) {
  const c = await prisma.client.create({ data: { name: nombre, kind: "CLIENTE", hubspotCompanyId } });
  const p = await prisma.project.create({
    data: { name: `Proyecto de ${nombre}`, clientId: c.id, status: "active", hubspotPipelineId: CS, hubspotServiceId: `hs-${++serie}`, hubspotOwnerEmail: dueno },
  });
  const s = await prisma.firefliesSession.create({
    data: { id: `reunion-${++serie}`, title: `${nombre} | Seguimiento`, date: new Date(Date.now() - 2 * DIA), participants: [dueno], organizerEmail: dueno, transcript: "Hola.", resolvedClientId: c.id },
  });
  return { id: c.id, proyecto: p.id, reunion: s.id };
}

async function mundo() {
  const cse = await prisma.teamMember.create({ data: { name: "CSE", email: `cse${++serie}@smarteamcr.com`, roleEnum: "CSE" } });
  const propia = await cuentaConProyecto("Propia", cse.email, `hs-empresa-${++serie}`);
  const ajena = await cuentaConProyecto("Ajena", `otro${++serie}@smarteamcr.com`);
  return { cse, ctx: contextoDeOperacion(cse), propia, ajena };
}

const corridas = (clientId: string) => prisma.agentRun.findMany({ where: { clientId, agentSlug: "conector-claude" }, select: { sectionLabel: true, triggeredByEmail: true, projectId: true } });

describe("⛔ nada se guarda en una cuenta ajena", () => {
  it("las tres responden «No existe.» y no escriben nada", async () => {
    const { ctx, ajena } = await mundo();
    expect(await REUNIONES_AL_CONTEXTO.leer(ctx, { cuenta: ajena.id, documento: "kickoff", reuniones: [ajena.reunion] })).toEqual(noExiste);
    expect(await NOTA_EN_LA_CUENTA.leer(ctx, { cuenta: ajena.id, texto: "Algo." })).toEqual(noExiste);
    expect(await GENERAR_DOCUMENTO_DESDE_CLAUDE.leer(ctx, { cuenta: ajena.id, documento: "kickoff" })).toEqual(noExiste);
    expect(await prisma.notaDeLaCuenta.count({ where: { clientId: ajena.id } })).toBe(0);
    expect(await prisma.sessionProject.count({ where: { projectId: ajena.proyecto } })).toBe(0);
    expect(await corridas(ajena.id)).toEqual([]);
    expect(generar.aplicar).not.toHaveBeenCalled();
  });

  it("dentro de la propia, una reunión o un proyecto de la ajena tampoco existen", async () => {
    const { ctx, propia, ajena } = await mundo();
    expect(await REUNIONES_AL_CONTEXTO.leer(ctx, { cuenta: propia.id, documento: "kickoff", reuniones: [ajena.reunion] })).toEqual(noExiste);
    expect(await REUNIONES_AL_CONTEXTO.leer(ctx, { cuenta: propia.id, proyecto: ajena.proyecto, documento: "kickoff", reuniones: [propia.reunion] })).toEqual(noExiste);
    expect(await NOTA_EN_LA_CUENTA.leer(ctx, { cuenta: propia.id, texto: "Algo.", proyecto: ajena.proyecto })).toEqual(noExiste);
    expect(await GENERAR_DOCUMENTO_DESDE_CLAUDE.leer(ctx, { cuenta: propia.id, proyecto: ajena.proyecto, documento: "kickoff" })).toEqual(noExiste);
    expect(await prisma.sessionProject.count({ where: { sessionId: ajena.reunion } })).toBe(0);
  });
});

describe("reuniones_al_contexto", () => {
  it("elige la reunión para el documento (la columna de ese documento) y la saca; deja su AgentRun", async () => {
    const { ctx, cse, propia } = await mundo();
    const r = await REUNIONES_AL_CONTEXTO.leer(ctx, { cuenta: propia.id, documento: "kickoff", reuniones: [propia.reunion] });
    expect(r).toMatchObject({ ok: true, datos: { guardado: expect.stringContaining("Agregadas al contexto") } });
    const sp = await prisma.sessionProject.findUniqueOrThrow({ where: { sessionId_projectId: { sessionId: propia.reunion, projectId: propia.proyecto } } });
    expect(sp).toMatchObject({ kickoffOverride: true, diagnosisOverride: null, source: "manual", included: true });
    await REUNIONES_AL_CONTEXTO.leer(ctx, { cuenta: propia.id, documento: "kickoff", reuniones: [propia.reunion], quitar: true });
    expect((await prisma.sessionProject.findUniqueOrThrow({ where: { sessionId_projectId: { sessionId: propia.reunion, projectId: propia.proyecto } } })).kickoffOverride).toBeNull();
    expect(await corridas(propia.id)).toEqual([
      { sectionLabel: "reuniones_al_contexto", triggeredByEmail: cse.email, projectId: propia.proyecto },
      { sectionLabel: "reuniones_al_contexto", triggeredByEmail: cse.email, projectId: propia.proyecto },
    ]);
  });

  it("⛔ sin la celda de generar ese documento, no", async () => {
    const { cse, propia } = await mundo();
    const sin = await prisma.teamMember.update({ where: { id: cse.id }, data: { permissionOverrides: { v: 1, sections: { kickoff: { generate: false } } } } });
    const r = await REUNIONES_AL_CONTEXTO.leer(contextoDeOperacion(sin), { cuenta: propia.id, documento: "kickoff", reuniones: [propia.reunion] });
    expect(r).toMatchObject({ ok: false, texto: expect.stringContaining("no puede elegir el contexto") });
    expect(await prisma.sessionProject.count({ where: { sessionId: propia.reunion } })).toBe(0);
  });
});

describe("nota_en_la_cuenta", () => {
  it("⛔ queda en Nexus, vía Claude, y NUNCA va a HubSpot (aunque la empresa esté en HubSpot)", async () => {
    const { ctx, cse, propia } = await mundo();
    const r = await NOTA_EN_LA_CUENTA.leer(ctx, { cuenta: propia.id, texto: "El gerente nuevo es Andrés.", canal: "llamada" });
    expect(r).toMatchObject({ ok: true, datos: { guardado: expect.stringContaining("no va a HubSpot") } });
    const nota = await prisma.notaDeLaCuenta.findFirstOrThrow({ where: { clientId: propia.id } });
    expect(nota).toMatchObject({ origen: "claude", hubspotEstado: "no_va", hubspotNotaId: null, autorEmail: cse.email, canal: "llamada", texto: "El gerente nuevo es Andrés." });
    expect(await corridas(propia.id)).toEqual([{ sectionLabel: "nota_en_la_cuenta", triggeredByEmail: cse.email, projectId: null }]);
  });

  it("una fecha de más adelante no se guarda", async () => {
    const { ctx, propia } = await mundo();
    const r = await NOTA_EN_LA_CUENTA.leer(ctx, { cuenta: propia.id, texto: "Algo.", fecha: "2099-01-01" });
    expect(r.ok).toBe(false);
    expect(await prisma.notaDeLaCuenta.count({ where: { clientId: propia.id } })).toBe(0);
  });
});

describe("generar_documento", () => {
  it("⛔ si ya existe, pide confirmar antes de reescribir; con reescribir: true, lanza y deja su AgentRun", async () => {
    const { ctx, cse, propia } = await mundo();
    generar.aplicar.mockClear();
    generar.regenera = true;
    const primero = await GENERAR_DOCUMENTO_DESDE_CLAUDE.leer(ctx, { cuenta: propia.id, documento: "kickoff" });
    expect(primero).toMatchObject({ ok: false, texto: expect.stringContaining("reescribir: true") });
    expect(generar.aplicar).not.toHaveBeenCalled();
    const r = await GENERAR_DOCUMENTO_DESDE_CLAUDE.leer(ctx, { cuenta: propia.id, documento: "kickoff", reescribir: true });
    expect(r).toMatchObject({ ok: true, datos: { corrida: "corrida-1", guardado: expect.stringContaining("no se publica al cliente") } });
    expect(generar.aplicar).toHaveBeenCalledTimes(1);
    expect(await corridas(propia.id)).toEqual([{ sectionLabel: "generar_documento", triggeredByEmail: cse.email, projectId: propia.proyecto }]);
  });

  it("⛔ cada nombre genera SU documento (desarrollo es tech-requirements, no otro), en el proyecto de la cuenta", async () => {
    const { ctx, propia } = await mundo();
    generar.regenera = false;
    const esperado = { kickoff: "kickoff", diagnostico: "diagnosis", planificacion: "planning", desarrollo: "tech-requirements", entrega: "delivery" } as const;
    for (const [nombre, slug] of Object.entries(esperado)) {
      generar.piezas.length = 0;
      generar.aplicar.mockClear();
      await GENERAR_DOCUMENTO_DESDE_CLAUDE.leer(ctx, { cuenta: propia.id, documento: nombre as keyof typeof esperado });
      expect(generar.piezas, nombre).toEqual([slug, `permiso:${slug}`]);
      expect(generar.aplicar).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ pieza: slug, projectId: propia.proyecto, clientId: propia.id }));
    }
  });

  it("si no existe, lo genera sin preguntar", async () => {
    const { ctx, propia } = await mundo();
    generar.aplicar.mockClear();
    generar.regenera = false;
    expect(await GENERAR_DOCUMENTO_DESDE_CLAUDE.leer(ctx, { cuenta: propia.id, documento: "kickoff" })).toMatchObject({ ok: true });
    expect(generar.aplicar).toHaveBeenCalledTimes(1);
  });
});
