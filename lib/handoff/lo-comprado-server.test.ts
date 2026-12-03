/**
 * lib/handoff/lo-comprado-server.test.ts — QUE LO COMPRADO SE PAGUE UNA VEZ (2026-12-03, revisión del caso Cúprica).
 *
 * Con la base y la IA simuladas: abrir un documento (lo guardado) no llama a la IA; con la misma huella se devuelve lo
 * guardado; dos pedidos a la vez pagan uno; una respuesta cortada no se guarda como «no hay nada» y no se reintenta en
 * cada vista; sin reunión de handoff no se llama a nadie; la X del panel saca la reunión.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const db = vi.hoisted(() => ({
  runs: [] as Array<{ projectId: string; agentSlug: string; status: string; output: string; createdAt: Date }>,
  sesiones: [] as Array<{ id: string; title: string; date: number; handoffOverride: boolean | null; isPrimary: boolean; confidence: number | null }>,
  transcript: "Marco: contrataron el primero, que son 8 semanas. Ellos no no lo contrataron, el loop de ferias.",
  handoff: "Alcance: los 3 loops",
  conNotas: true,
}));
const ia = vi.hoisted(() => ({ create: vi.fn() }));

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    project: {
      findUnique: vi.fn(async () => ({ name: "Cuprica | SALES HUB", tags: ["sales_hub", "content_hub"], clientId: "c1", client: { name: "cuprica" } })),
    },
    firefliesSession: { findUnique: vi.fn(async () => ({ transcript: db.transcript, summary: db.conNotas ? { overview: "Notas cortas" } : null })) },
    agentRun: {
      findFirst: vi.fn(async ({ where }: { where: { projectId: string; agentSlug: string; status: string; createdAt?: { gte: Date } } }) => {
        const r = db.runs
          .filter((x) => x.projectId === where.projectId && x.agentSlug === where.agentSlug && x.status === where.status)
          .filter((x) => !where.createdAt || x.createdAt >= where.createdAt.gte)
          .at(-1);
        return r ? { output: r.output } : null;
      }),
      create: vi.fn(async ({ data }: { data: { projectId: string; agentSlug: string; status: string; output: string } }) => {
        db.runs.push({ ...data, createdAt: new Date() });
        return { id: `r${db.runs.length}` };
      }),
    },
  },
}));
vi.mock("@/lib/sessions/project-sources", () => ({
  getProjectHandoffSessions: vi.fn(async () => ({ sessions: db.sesiones.map((s) => ({ ...s, participants: [] })), dropped: [] })),
}));
/* El lector de siempre: con notas, las notas; sin notas, el principio de la transcripción (como el real). */
vi.mock("@/lib/sessions/transcript", () => ({
  fetchTranscriptContent: vi.fn(async () => (db.conNotas ? "### Sesión: Handoff\nNotas cortas" : `### Sesión: Handoff\n\n${db.transcript.slice(0, 5000)}`)),
}));
vi.mock("@/lib/canvas/load-canvas-context", () => ({ loadHandoffContext: vi.fn(async () => db.handoff) }));
vi.mock("@/lib/anthropic", () => ({ getAnthropic: () => ({ messages: { create: ia.create } }) }));

import { loCompradoDelProyecto, loCompradoGuardado, bloqueDeLoCompradoDelProyecto } from "./lo-comprado-server";
import { conContextoDeIA } from "@/lib/ai/contexto-de-corrida";

const RESPUESTA = JSON.stringify({
  comprado: [{ texto: "Smart Loop 1 (8 semanas)", cita: "contrataron el primero, que son 8 semanas" }],
  ofrecidoSinComprar: [{ texto: "Loop 2 · ferias", cita: "Ellos no no lo contrataron, el loop de ferias" }],
  noCoincide: [{ enElHandoff: "3 loops", enLaReunion: "1 loop", cita: "contrataron el primero, que son 8 semanas" }],
  hubsSinComprar: [{ clave: "content_hub", cita: "contrataron el primero, que son 8 semanas" }],
});
const mensaje = (text: string, stop_reason = "end_turn") => ({ content: [{ type: "text", text }], stop_reason });
const HACE_UN_DIA = Date.now() - 24 * 60 * 60 * 1000;

beforeEach(() => {
  db.runs = [];
  db.transcript = "Marco: contrataron el primero, que son 8 semanas. Ellos no no lo contrataron, el loop de ferias.";
  db.sesiones = [{ id: "s1", title: "Cuprica | Sales & Service Handoff", date: HACE_UN_DIA, handoffOverride: true, isPrimary: true, confidence: 0.7 }];
  db.handoff = "Alcance: los 3 loops";
  db.conNotas = true;
  ia.create.mockReset();
  ia.create.mockResolvedValue(mensaje(RESPUESTA));
});

describe("lo comprado se paga una vez", () => {
  it("abrir un documento (lo guardado) nunca llama a la IA", async () => {
    const g = await loCompradoGuardado("p1");
    expect(ia.create).not.toHaveBeenCalled();
    expect(g).toEqual({ loComprado: null, alDia: false });
  });

  it("con la misma huella devuelve lo guardado; si cambia el handoff, vuelve a leer", async () => {
    const a = await loCompradoDelProyecto("p1");
    const b = await loCompradoDelProyecto("p1");
    expect(ia.create).toHaveBeenCalledTimes(1);
    expect(b).toEqual(a);
    expect((await loCompradoGuardado("p1")).alDia).toBe(true);
    db.handoff = "Alcance: un loop";
    expect((await loCompradoGuardado("p1")).alDia).toBe(false);
    await loCompradoDelProyecto("p1");
    expect(ia.create).toHaveBeenCalledTimes(2);
  });

  it("dos pedidos a la vez pagan una sola lectura", async () => {
    await Promise.all([loCompradoDelProyecto("p1"), loCompradoDelProyecto("p1"), loCompradoDelProyecto("p1")]);
    expect(ia.create).toHaveBeenCalledTimes(1);
  });

  it("una respuesta cortada no se guarda como «no hay nada» y no se reintenta en cada vista", async () => {
    ia.create.mockResolvedValue(mensaje('{"comprado":[{"texto":"Smart', "max_tokens"));
    expect(await loCompradoDelProyecto("p1")).toBeNull();
    expect(db.runs.map((r) => r.status)).toEqual(["ERROR"]);
    expect(await loCompradoDelProyecto("p1")).toBeNull();
    expect(ia.create).toHaveBeenCalledTimes(1);
    expect((await loCompradoGuardado("p1")).alDia).toBe(false);
  });

  it("si la IA falla con las MISMAS reuniones, los generadores siguen con la última lectura buena", async () => {
    const buena = await loCompradoDelProyecto("p1");
    db.handoff = "Alcance: un loop (corregido por el CSE)";
    ia.create.mockRejectedValue(new Error("529 sobrecargado"));
    expect(await loCompradoDelProyecto("p1")).toEqual(buena);
    expect(await bloqueDeLoCompradoDelProyecto("p1", "diagnosis")).toContain("Smart Loop 1");
    // Pero la pantalla no la da por al día: lo que dice del handoff es de antes de la corrección.
    expect((await loCompradoGuardado("p1")).alDia).toBe(false);
    // Con otra reunión, la lectura vieja ya no vale.
    db.transcript = "Marco: al final compraron los tres loops completos, con todo incluido desde el inicio.";
    expect(await loCompradoDelProyecto("p1")).toBeNull();
  });

  it("desde un generador, la lectura es de la persona que generó (no del sistema)", async () => {
    await conContextoDeIA({ triggeredByEmail: "cse@smarteamcr.com" }, () => bloqueDeLoCompradoDelProyecto("p1", "diagnosis"));
    expect((db.runs[0] as unknown as { triggeredByEmail: string | null }).triggeredByEmail).toBe("cse@smarteamcr.com");
  });

  it("si la IA falla, tampoco se reintenta en cada vista", async () => {
    ia.create.mockRejectedValue(new Error("529 sobrecargado"));
    expect(await loCompradoDelProyecto("p1")).toBeNull();
    expect(await loCompradoDelProyecto("p1")).toBeNull();
    expect(ia.create).toHaveBeenCalledTimes(1);
  });

  it("sin reunión de handoff (o sacada con la X) no llama a nadie y no hay bloque", async () => {
    db.sesiones = [{ id: "k1", title: "[Cuprica] Kickoff", date: HACE_UN_DIA, handoffOverride: null, isPrimary: true, confidence: 0.7 }];
    expect(await loCompradoDelProyecto("p1")).toMatchObject({ estado: "sin-reunion" });
    db.sesiones = [{ id: "s1", title: "Cuprica | Sales & Service Handoff", date: HACE_UN_DIA, handoffOverride: false, isPrimary: true, confidence: 0.7 }];
    expect(await bloqueDeLoCompradoDelProyecto("p1", "diagnosis")).toBe("");
    expect(ia.create).not.toHaveBeenCalled();
  });

  it("la reunión va entera (notas y transcripción) y el bloque sale de lo verificado", async () => {
    const bloque = await bloqueDeLoCompradoDelProyecto("p1", "diagnosis");
    const pedido = ia.create.mock.calls[0][0] as { messages: Array<{ content: string }> };
    expect(pedido.messages[0].content).toContain("Notas cortas");
    expect(pedido.messages[0].content).toContain("Ellos no no lo contrataron");
    expect(bloque).toContain("- Smart Loop 1 (8 semanas)");
    expect(bloque).toContain("- Loop 2 · ferias");
  });

  it("sin notas de la reunión, el principio de la transcripción no va dos veces", async () => {
    db.conNotas = false;
    await loCompradoDelProyecto("p1");
    const pedido = ia.create.mock.calls[0][0] as { messages: Array<{ content: string }> };
    expect(pedido.messages[0].content.split("contrataron el primero").length - 1).toBe(1);
  });
});
