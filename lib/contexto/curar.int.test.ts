/**
 * lib/contexto/curar.int.test.ts — la escritura del «Contexto adicional» de un documento (./curar-server.ts), con filas
 * reales, en los caminos que usa la PANTALLA (la ruta contexto/[pieza]/sessions) además del de agregar del conector:
 * volver a elegir una que se había sacado, deshacer la X de una sugerida en la exploración y «Descartar» una sugerida.
 * Correr con la base local: `npx vitest run --project integration <este archivo>`.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { prisma } from "@/lib/db/prisma";
import { pipelineByKey } from "@/lib/projects/kind";
import { documentoConContexto } from "./documento";
import { curarElContexto } from "./curar-server";

const CS = pipelineByKey("customer-success").hubspotPipelineId;
let serie = 0;

async function mundo() {
  const c = await prisma.client.create({ data: { name: `Cuenta ${++serie}`, kind: "CLIENTE" } });
  const p = await prisma.project.create({ data: { name: "Proyecto", clientId: c.id, status: "active", hubspotPipelineId: CS, hubspotServiceId: `hs-${++serie}` } });
  const s = await prisma.firefliesSession.create({
    data: { id: `r-${++serie}`, title: "Seguimiento", date: new Date(Date.now() - 86_400_000), participants: ["a@cliente.test"], transcript: "Hola.", resolvedClientId: c.id },
  });
  return { clientId: c.id, projectId: p.id, sessionId: s.id };
}

const base = (m: Awaited<ReturnType<typeof mundo>>, pieza: string) => ({
  doc: documentoConContexto(pieza)!,
  projectId: m.projectId,
  clientId: m.clientId,
  ids: [m.sessionId],
  sugeridas: new Set<string>(),
  desestimar: false,
  actorEmail: "cse@smarteamcr.com",
});
const vinculo = (m: Awaited<ReturnType<typeof mundo>>) =>
  prisma.sessionProject.findUniqueOrThrow({ where: { sessionId_projectId: { sessionId: m.sessionId, projectId: m.projectId } } });

describe("curarElContexto, los caminos de la pantalla", () => {
  it("volver a elegir una que se había sacado del proyecto (tombstone) la elige y la resucita", async () => {
    const m = await mundo();
    await prisma.sessionProject.create({ data: { sessionId: m.sessionId, projectId: m.projectId, included: false, source: "auto" } });
    expect(await curarElContexto({ ...base(m, "kickoff"), feeds: true })).toEqual({ ok: true });
    expect(await vinculo(m)).toMatchObject({ kickoffOverride: true, included: true, source: "auto" });
  });

  it("la X sobre una elegida la deja sin elegir (null), sin desvincularla", async () => {
    const m = await mundo();
    await prisma.sessionProject.create({ data: { sessionId: m.sessionId, projectId: m.projectId, kickoffOverride: true, diagnosisOverride: true } });
    expect(await curarElContexto({ ...base(m, "kickoff"), feeds: false })).toEqual({ ok: true });
    expect(await vinculo(m)).toMatchObject({ kickoffOverride: null, diagnosisOverride: true, included: true });
  });

  it("en la exploración, deshacer la X de una sugerida la vuelve a sugerida (null), no «agregada a mano»", async () => {
    const m = await mundo();
    await prisma.sessionProject.create({ data: { sessionId: m.sessionId, projectId: m.projectId, explorationOverride: false } });
    expect(await curarElContexto({ ...base(m, "exploration"), feeds: true, sugeridas: new Set([m.sessionId]) })).toEqual({ ok: true });
    expect(await vinculo(m)).toMatchObject({ explorationOverride: null, included: true });
  });

  it("«Descartar» una sugerida la desestima (false)", async () => {
    const m = await mundo();
    await prisma.sessionProject.create({ data: { sessionId: m.sessionId, projectId: m.projectId } });
    expect(await curarElContexto({ ...base(m, "diagnosis"), feeds: false, desestimar: true })).toEqual({ ok: true });
    expect((await vinculo(m)).diagnosisOverride).toBe(false);
  });

  it("⛔ una reunión de otra cuenta no se vincula", async () => {
    const m = await mundo();
    const otra = await mundo();
    const r = await curarElContexto({ ...base(m, "kickoff"), ids: [otra.sessionId], feeds: true });
    expect(r.ok).toBe(false);
    expect(await prisma.sessionProject.count({ where: { sessionId: otra.sessionId, projectId: m.projectId } })).toBe(0);
  });
});
