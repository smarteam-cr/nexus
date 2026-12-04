/**
 * lib/artefactos/diseno-integracion.int.test.ts — EL DISEÑO DE LA INTEGRACIÓN COMO ARTEFACTO DEL PROYECTO (4 dic), contra
 * una base REAL: lo que lee de la empresa no cruza de cliente (invariante 1).
 *   · Una reunión interna SIN DUEÑO se suma a la copia y queda del cliente del proyecto; una de OTRO cliente se rechaza, y
 *     aunque su id llegue al Json de la copia, la generación no la lee (pasa por el chokepoint de la empresa).
 *   · La reunión de handoff: la de ESTE proyecto (la X del panel la saca); si no tiene, la de la empresa por su título (en
 *     Cemaco está ligada a otro proyecto), sin las que alguien sacó con la X; nunca la de otra empresa, y sin montos.
 *   · Tildar y destildar: una de la empresa que se destildó y se vuelve a tildar se guarda; una reasignada no ocupa lugar.
 * Correr con la base local: `npx vitest run --project integration lib/artefactos/diseno-integracion.int.test.ts`.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn, revalidateTag: () => {} }));

import { prisma } from "@/lib/db/prisma";
import { documentoConContexto } from "@/lib/contexto/documento";
import { cargarMaterialDelDocumento } from "@/lib/contexto/material-del-documento";
import { fuentePrincipalDelDiseno } from "@/lib/diseno-integracion/fuente-principal-server";
import { MARCA_DE_LA_FUENTE_PRINCIPAL } from "@/lib/diseno-integracion/mensaje";
import { crearCopia } from "./copias-server";
import { conReunionesDeLaEmpresaDeLaCopia, piezaDeLasNotas, reunionesDeLaCopia, reunionesDeLaEmpresaDeLaCopia } from "./contexto-de-la-copia";
import { guardarLasElegidas, reunionesParaElegir, sumarReunionDeLaEmpresa } from "./contexto-server";

const TEXTO = (de: string) => `${de}: el POS registra la venta y el ERP emite la factura. `.repeat(20);

async function empresaConProyecto(nombre: string) {
  await prisma.sessionCategory.upsert({
    where: { slug: "smarteam-test" },
    update: {},
    create: { name: "Smarteam (test)", slug: "smarteam-test", kind: "internal", domains: ["smarteamcr.com"] },
  });
  const c = await prisma.client.create({ data: { name: nombre, kind: "CLIENTE" } });
  const p = await prisma.project.create({ data: { clientId: c.id, name: "Desarrollo e integración", createdAt: new Date("2026-01-01T00:00:00Z") } });
  const copia = await crearCopia({ projectId: p.id, tipo: "integration-design", porEmail: null });
  return { c, p, canvasId: copia.canvasId };
}

const reunion = (id: string, title: string, o: { duenio?: string | null; participantes?: string[]; texto?: string } = {}) =>
  prisma.firefliesSession.create({
    data: {
      id,
      title,
      date: new Date("2026-10-01T15:00:00Z"),
      participants: o.participantes ?? ["ana@smarteamcr.com", "luis@smarteamcr.com"],
      resolvedClientId: o.duenio ?? null,
      transcript: o.texto ?? TEXTO(title),
    },
  });

describe("el diseño de la integración en un proyecto", () => {
  it("nace como copia del proyecto: sin slug, con su tipo y con las secciones de sus dos vistas", async () => {
    const { p, canvasId } = await empresaConProyecto("Alfa");
    const c = await prisma.projectCanvas.findUniqueOrThrow({ where: { id: canvasId }, select: { slug: true, tipoArtefacto: true, projectId: true, clientId: true } });
    expect(c).toEqual({ slug: null, tipoArtefacto: "integration-design", projectId: p.id, clientId: null });
    // Varias en el mismo proyecto: el índice único (clientId, slug) es solo del de la empresa.
    const otra = await crearCopia({ projectId: p.id, tipo: "integration-design", porEmail: null });
    expect(otra.canvasId).not.toBe(canvasId);
  });

  it("⭐ una reunión interna sin dueño se suma a la copia y queda del cliente; la generación la lee", async () => {
    const { c, p, canvasId } = await empresaConProyecto("Beta");
    await reunion("s-interna", "Arquitectura de la integración con Beta");
    expect(await sumarReunionDeLaEmpresa({ projectId: p.id, canvasId, clientId: c.id, sessionId: "s-interna", actorEmail: "ana@smarteamcr.com" })).toEqual({ ok: true });

    const s = await prisma.firefliesSession.findUniqueOrThrow({ where: { id: "s-interna" }, select: { manualClientId: true } });
    expect(s.manualClientId).toBe(c.id);
    const fila = await prisma.projectCanvas.findUniqueOrThrow({ where: { id: canvasId }, select: { sections: true } });
    expect(reunionesDeLaEmpresaDeLaCopia(fila.sections)).toEqual(["s-interna"]);
    expect((await reunionesParaElegir(p.id, canvasId))?.[0]).toMatchObject({ id: "s-interna", elegida: true, deLaEmpresa: true });

    const material = await cargarMaterialDelDocumento(p.id, documentoConContexto("tech-requirements")!, {
      deLaCopia: { reuniones: reunionesDeLaCopia(fila.sections), notasDe: piezaDeLasNotas(canvasId), deLaEmpresa: { clientId: c.id, reuniones: ["s-interna"] } },
    });
    expect(material.sesionesUsadas).toEqual(["s-interna"]);
  });

  it("⛔ una reunión de OTRO cliente no se suma, y si su id llega al Json, la generación no la lee", async () => {
    const { c, p, canvasId } = await empresaConProyecto("Gama");
    const otra = await prisma.client.create({ data: { name: "Delta", kind: "CLIENTE" } });
    await reunion("s-ajena", "Arquitectura con Delta", { duenio: otra.id, participantes: ["eva@delta.test", "ana@smarteamcr.com"] });

    const r = await sumarReunionDeLaEmpresa({ projectId: p.id, canvasId, clientId: c.id, sessionId: "s-ajena", actorEmail: null });
    expect(r).toMatchObject({ ok: false, status: 400 });
    expect(r.ok ? "" : r.error).toContain("no puede alimentar este documento");
    const fila = await prisma.projectCanvas.findUniqueOrThrow({ where: { id: canvasId }, select: { sections: true } });
    expect(reunionesDeLaEmpresaDeLaCopia(fila.sections)).toEqual([]);
    expect((await prisma.firefliesSession.findUniqueOrThrow({ where: { id: "s-ajena" }, select: { resolvedClientId: true, manualClientId: true } }))).toEqual({
      resolvedClientId: otra.id,
      manualClientId: null,
    });

    // Aunque alguien escriba el id en el Json de la copia: el chokepoint de la empresa no la devuelve.
    await prisma.projectCanvas.update({ where: { id: canvasId }, data: { sections: conReunionesDeLaEmpresaDeLaCopia(fila.sections, ["s-ajena"]) as never } });
    const material = await cargarMaterialDelDocumento(p.id, documentoConContexto("tech-requirements")!, {
      deLaCopia: { reuniones: [], notasDe: piezaDeLasNotas(canvasId), deLaEmpresa: { clientId: c.id, reuniones: ["s-ajena"] } },
    });
    expect(material.sesionesUsadas).toEqual([]);
    expect(material.reuniones).not.toContain("Delta");
    expect((await reunionesParaElegir(p.id, canvasId))?.some((x) => x.id === "s-ajena")).toBe(false);
  });

  it("⭐ sin reunión de handoff en el proyecto, se busca en toda la empresa (aunque esté ligada a OTRO proyecto), nunca en otra, y sin montos", async () => {
    const { c, p } = await empresaConProyecto("Épsilon");
    const otroProyecto = await prisma.project.create({ data: { clientId: c.id, name: "CRM" } });
    await reunion("s-handoff", "Sales & Service Handoff | ÉPSILON", { duenio: c.id, texto: "Vendimos la integración del POS por US$3,800 al mes. El POS manda la venta." });
    await prisma.sessionProject.create({ data: { sessionId: "s-handoff", projectId: otroProyecto.id } });
    const ajena = await prisma.client.create({ data: { name: "Zeta", kind: "CLIENTE" } });
    await reunion("s-handoff-ajeno", "Sales & Service Handoff | ZETA", { duenio: ajena.id, texto: "SECRETO DE ZETA" });

    const f = await fuentePrincipalDelDiseno({ clientId: c.id, projectId: p.id });
    expect(f.sesionesUsadas).toEqual(["s-handoff"]);
    expect(f.origen).toBe("empresa");
    expect(f.texto).toContain("NO está ligada a este proyecto");
    expect(f.texto).toContain(MARCA_DE_LA_FUENTE_PRINCIPAL);
    expect(f.texto).toContain("El POS manda la venta.");
    expect(f.texto).not.toContain("3,800");
    expect(f.texto).not.toContain("SECRETO DE ZETA");

    // Sin reunión de handoff lo dice como aviso (no manda nada), y el documento sale igual con lo demás.
    const pAjena = await prisma.project.create({ data: { clientId: ajena.id, name: "Zeta" } });
    expect((await fuentePrincipalDelDiseno({ clientId: ajena.id, projectId: pAjena.id })).sesionesUsadas).toEqual(["s-handoff-ajeno"]);
    const vacia = await prisma.client.create({ data: { name: "Eta", kind: "CLIENTE" } });
    const pVacia = await prisma.project.create({ data: { clientId: vacia.id, name: "Eta" } });
    const sin = await fuentePrincipalDelDiseno({ clientId: vacia.id, projectId: pVacia.id });
    expect(sin).toMatchObject({ texto: "", origen: null, sesionesUsadas: [] });
    expect(sin.aviso).toContain("No encontramos la reunión interna de handoff");
  });

  it("⭐ la de ESTE proyecto gana a una más nueva de otro proyecto de la cuenta, y la X del panel la saca (también en la búsqueda por la empresa)", async () => {
    const { c, p } = await empresaConProyecto("Theta");
    const marketing = await prisma.project.create({ data: { clientId: c.id, name: "Marketing" } });
    await reunion("t-propia", "Sales & Service Handoff | THETA integración", { duenio: c.id, texto: "Lo de la integración: el POS manda." });
    await prisma.sessionProject.create({ data: { sessionId: "t-propia", projectId: p.id, isPrimary: true } });
    await prisma.firefliesSession.create({
      data: { id: "t-otra", title: "Sales & Service Handoff | THETA marketing", date: new Date("2026-11-01T15:00:00Z"), participants: ["ana@smarteamcr.com"], resolvedClientId: c.id, transcript: "Lo de marketing: campañas." },
    });
    await prisma.sessionProject.create({ data: { sessionId: "t-otra", projectId: marketing.id, isPrimary: true } });

    const f = await fuentePrincipalDelDiseno({ clientId: c.id, projectId: p.id });
    expect(f).toMatchObject({ origen: "proyecto", sesionesUsadas: ["t-propia"] });
    expect(f.texto).not.toContain("campañas");
    expect(f.texto).not.toContain("NO está ligada a este proyecto");

    // La CSE la sacó con la X: no manda, ni por el proyecto ni por la búsqueda en la empresa.
    await prisma.sessionProject.updateMany({ where: { sessionId: "t-propia", projectId: p.id }, data: { handoffOverride: false } });
    const sinLaX = await fuentePrincipalDelDiseno({ clientId: c.id, projectId: p.id });
    expect(sinLaX.sesionesUsadas).toEqual(["t-otra"]);
    expect(sinLaX.origen).toBe("empresa");
  });

  it("⭐ tildar y destildar: una de la empresa se puede volver a tildar; una id de otro cliente no entra por acá", async () => {
    const { c, p, canvasId } = await empresaConProyecto("Iota");
    await reunion("i-interna", "Arquitectura con Iota");
    expect(await sumarReunionDeLaEmpresa({ projectId: p.id, canvasId, clientId: c.id, sessionId: "i-interna", actorEmail: null })).toEqual({ ok: true });
    const otra = await prisma.client.create({ data: { name: "Kappa", kind: "CLIENTE" } });
    await reunion("i-ajena", "De Kappa", { duenio: otra.id });

    expect(await guardarLasElegidas({ projectId: p.id, canvasId, clientId: c.id, pedidas: [] })).toEqual([]);
    expect(await guardarLasElegidas({ projectId: p.id, canvasId, clientId: c.id, pedidas: ["i-interna", "i-ajena"] })).toEqual(["i-interna"]);
    const fila = await prisma.projectCanvas.findUniqueOrThrow({ where: { id: canvasId }, select: { sections: true } });
    expect(reunionesDeLaEmpresaDeLaCopia(fila.sections)).toEqual(["i-interna"]);
    expect((await reunionesParaElegir(p.id, canvasId))?.find((x) => x.id === "i-interna")).toMatchObject({ elegida: true, deLaEmpresa: true });
  });

  it("⛔ una sumada que se reasignó a otro cliente no ocupa lugar en el tope y se poda al sumar otra", async () => {
    const { c, p, canvasId } = await empresaConProyecto("Lambda");
    const otra = await prisma.client.create({ data: { name: "Mu", kind: "CLIENTE" } });
    await reunion("l-reasignada", "Vieja", { duenio: otra.id });
    const fila = await prisma.projectCanvas.findUniqueOrThrow({ where: { id: canvasId }, select: { sections: true } });
    await prisma.projectCanvas.update({ where: { id: canvasId }, data: { sections: conReunionesDeLaEmpresaDeLaCopia(fila.sections, ["l-reasignada"]) as never } });
    await reunion("l-nueva", "Arquitectura con Lambda");
    expect(await sumarReunionDeLaEmpresa({ projectId: p.id, canvasId, clientId: c.id, sessionId: "l-nueva", actorEmail: null })).toEqual({ ok: true });
    const despues = await prisma.projectCanvas.findUniqueOrThrow({ where: { id: canvasId }, select: { sections: true } });
    expect(reunionesDeLaEmpresaDeLaCopia(despues.sections)).toEqual(["l-nueva"]);
  });
});
