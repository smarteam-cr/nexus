/**
 * lib/print/load-doc.int.test.ts — el PDF de un documento elegido por su id (artefactos, etapa V3) contra una base REAL: el
 * export pasa `yaAutorizado` y solo autoriza el PROYECTO, así que esta verificación es la barrera entre un proyecto y otro.
 * Correr con la base local: `npx vitest run --project integration lib/print/load-doc.int.test.ts`.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

/* El acceso a una EMPRESA, de mentira: el guard real lee la sesión. Se anota a qué empresa se pidió y se deja pasar solo a
   las permitidas, así se ve que el PDF de un documento de la empresa pide el acceso a ESA empresa. */
const acceso = vi.hoisted(() => ({ permitidas: new Set<string>(), pedidas: [] as string[] }));
vi.mock("@/lib/auth/api-guards", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/auth/api-guards")>();
  const { NextResponse } = await import("next/server");
  return {
    ...real,
    guardAccessToClient: vi.fn(async (clientId: string) => {
      acceso.pedidas.push(clientId);
      return acceso.permitidas.has(clientId) ? { user: { email: "cse@smarteam.test" } } : NextResponse.json({ error: "Sin acceso" }, { status: 403 });
    }),
  };
});

import { prisma } from "@/lib/db/prisma";
import { crearCopia } from "@/lib/artefactos/copias-server";
import { crearDocumentoDeLaEmpresa } from "@/lib/clients/documentos-de-la-empresa-compartir";
import { authorizePrintDoc, loadPrintDoc } from "./load-doc";
import { printDocType } from "./doc-types";

async function proyecto() {
  const c = await prisma.client.create({ data: { name: "Cliente PDF (test)", kind: "CLIENTE" } });
  return prisma.project.create({ data: { clientId: c.id, name: "Implementación PDF" } });
}

const opts = (canvasId?: string) => ({ yaAutorizado: true, canvasId: canvasId ?? null });

describe("el PDF de una copia", () => {
  it("⛔ no imprime un documento de otro proyecto, ni uno archivado, ni uno de otro tipo", async () => {
    const p = await proyecto();
    const otro = await proyecto();
    const mia = await crearCopia({ projectId: p.id, tipo: "planning", nombre: "Marketing", porEmail: null });
    const ajena = await crearCopia({ projectId: otro.id, tipo: "planning", porEmail: null });
    const planning = printDocType("planning")!;

    expect(await loadPrintDoc(planning, p.id, opts(ajena.canvasId))).toBeNull();
    expect(await loadPrintDoc(printDocType("diagnosis")!, p.id, opts(mia.canvasId))).toBeNull();
    expect((await loadPrintDoc(planning, p.id, opts(mia.canvasId)))?.docTitle).toBe("Marketing");

    await prisma.projectCanvas.update({ where: { id: mia.canvasId }, data: { disabledAt: new Date() } });
    expect(await loadPrintDoc(planning, p.id, opts(mia.canvasId))).toBeNull();
  });

  it("un tipo nuevo solo se imprime con su id, y una copia del kickoff no suma el cronograma del proyecto", async () => {
    const p = await proyecto();
    expect(await loadPrintDoc(printDocType("adoption-plan")!, p.id, opts())).toBeNull();
    const a = await crearCopia({ projectId: p.id, tipo: "adoption-plan", porEmail: null });
    expect(await loadPrintDoc(printDocType("adoption-plan")!, p.id, opts(a.canvasId))).not.toBeNull();

    const k = await crearCopia({ projectId: p.id, tipo: "kickoff", porEmail: null });
    const doc = await loadPrintDoc(printDocType("kickoff")!, p.id, opts(k.canvasId));
    expect(doc?.rows.map((r) => r.key)).not.toContain("cronograma");
    expect(doc?.rows.map((r) => r.key)).not.toContain("procesos");
  });

  it("sin id, el documento de siempre con el título de su tipo", async () => {
    const p = await proyecto();
    await prisma.projectCanvas.create({ data: { projectId: p.id, slug: "planning", name: "Planificación", titulo: "Plan general", sections: [] } });
    await crearCopia({ projectId: p.id, tipo: "planning", porEmail: null });
    const tipo = printDocType("planning")!;
    expect((await loadPrintDoc(tipo, p.id, opts()))?.docTitle).toBe(tipo.label);
  });
});

describe("el PDF de un documento de la empresa", () => {
  const diseno = () => printDocType("integration-design")!;
  const diagnostico = () => printDocType("company-diagnosis")!;

  async function empresaConDiseno(nombre: string) {
    const c = await prisma.client.create({ data: { name: nombre, kind: "PROSPECTO" } });
    const { canvasId } = await crearDocumentoDeLaEmpresa(c.id, "integration-design", null, null);
    return { clientId: c.id, canvasId };
  }

  it("imprime lo confirmado y visible del documento vivo, sin la línea de estado del diagnóstico de un proyecto", async () => {
    const { canvasId } = await empresaConDiseno("Empresa PDF diseño (test)");
    const secciones = await prisma.canvasSection.findMany({ where: { canvasId }, select: { id: true, key: true } });
    const id = (key: string) => secciones.find((s) => s.key === key)!.id;
    await prisma.canvasBlock.createMany({
      data: [
        { sectionId: id("la_historia"), blockType: "CARD", data: { persona: "Ana" }, order: 0, source: "HUMAN", status: "CONFIRMED" },
        { sectionId: id("tramas"), blockType: "CARD", data: { tramas: [{ id: "T1" }] }, order: 0, source: "AGENT", status: "DRAFT" },
      ],
    });
    await prisma.projectCanvas.update({ where: { id: canvasId }, data: { sections: [{ key: "fase_2", label: "Fase 2", hidden: true }] } });
    const doc = await loadPrintDoc(diseno(), canvasId, { yaAutorizado: true });
    expect(doc?.docType).toBe("integration-design");
    expect(doc?.rows.find((r) => r.key === "la_historia")?.blocks).toHaveLength(1);
    expect(doc?.rows.find((r) => r.key === "tramas")?.blocks).toEqual([]);
    expect(doc?.rows.map((r) => r.key)).not.toContain("fase_2");

    const c = await prisma.client.create({ data: { name: "Empresa PDF diagnóstico (test)", kind: "PROSPECTO" } });
    const diag = await crearDocumentoDeLaEmpresa(c.id, "diagnosis", null, null);
    const pdf = await loadPrintDoc(diagnostico(), diag.canvasId, { yaAutorizado: true });
    expect(pdf).not.toBeNull();
    expect(pdf?.ctx.diagnostico).toBeUndefined();
  });

  it("⛔ solo un documento de la EMPRESA y del tipo pedido: el de un proyecto o de otra pieza es 404", async () => {
    const { canvasId } = await empresaConDiseno("Empresa PDF tipos (test)");
    // El diseño pedido como diagnóstico: otra pieza.
    expect(await loadPrintDoc(diagnostico(), canvasId, { yaAutorizado: true })).toBeNull();
    expect(await authorizePrintDoc(diagnostico(), canvasId)).toEqual({ ok: false, status: 404 });
    // El diagnóstico de un PROYECTO pedido por el camino de la empresa.
    const p = await proyecto();
    const delProyecto = await prisma.projectCanvas.create({ data: { projectId: p.id, slug: "diagnosis", name: "Diagnóstico", sections: [] } });
    acceso.permitidas.add(p.clientId);
    expect(await loadPrintDoc(diagnostico(), delProyecto.id, { yaAutorizado: true })).toBeNull();
    expect(await authorizePrintDoc(diagnostico(), delProyecto.id)).toEqual({ ok: false, status: 404 });
    // Un id que no es de nada.
    expect(await authorizePrintDoc(diseno(), "no-existe")).toEqual({ ok: false, status: 404 });
  });

  it("⛔ pide el acceso a ESA empresa: sin él, 404; con él, el PDF", async () => {
    const a = await empresaConDiseno("Empresa A PDF (test)");
    const b = await empresaConDiseno("Empresa B PDF (test)");
    acceso.permitidas.clear();
    acceso.permitidas.add(b.clientId);
    acceso.pedidas.length = 0;
    expect(await authorizePrintDoc(diseno(), a.canvasId)).toEqual({ ok: false, status: 404 });
    expect(acceso.pedidas).toEqual([a.clientId]);
    expect(await authorizePrintDoc(diseno(), b.canvasId)).toEqual({ ok: true, email: "cse@smarteam.test" });
    expect(acceso.pedidas).toEqual([a.clientId, b.clientId]);
  });
});
