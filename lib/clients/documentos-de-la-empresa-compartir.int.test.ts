/**
 * lib/clients/documentos-de-la-empresa-compartir.int.test.ts — un diagnóstico de un PROSPECTO, sin proyecto, de punta a
 * punta contra una base REAL (R3 etapas 2 y 3, 2026-10-27): se crea con las secciones de su plantilla, se comparte, la
 * vista del enlace lo abre (con lo oculto afuera), dejar de compartir lo cierra, y un enlace cruzado no abre nada
 * (INV64). Correr con la base local: `npm run test:int`.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { prisma } from "@/lib/db/prisma";
import { compartirDocumentoDeLaEmpresa, crearDocumentoDeLaEmpresa, dejarDeCompartirDocumentoDeLaEmpresa, estadoDeLoCompartido } from "./documentos-de-la-empresa-compartir";
import { documentoDeLaEmpresaParaElToken } from "@/lib/external/documento-de-la-empresa-view";
import { SECCIONES_DEL_DIAGNOSTICO_ESENCIAL, plantillaDelDocumento } from "@/lib/entregables/registro";
import { INV64 } from "@/lib/invariantes/documentos-de-la-empresa";
import { CLAVE_DE_LA_PLANTILLA } from "@/lib/entregables/registro";
import { DISENO_INTEGRACION_SECTION_DEFS } from "@/components/landing/configs/diseno-integracion.defs";
import { HISTORIA_DE_EJEMPLO } from "@/lib/diseno-integracion/ejemplo";

const tokenDe = (enlace: string | null) => (enlace ?? "").split("/").pop() ?? "";

describe("el diagnóstico de un prospecto, sin proyecto", () => {
  it("nace con las secciones de la esencial, se comparte con un enlace y dejar de compartir lo cierra", async () => {
    const c = await prisma.client.create({ data: { name: "Prospecto R3 (test)", kind: "PROSPECTO" } });
    const { canvasId, creado } = await crearDocumentoDeLaEmpresa(c.id, "diagnosis", null, "ana@smarteam.test");
    expect(creado).toBe(true);
    // Uno por pieza y empresa: pedirlo otra vez devuelve el mismo.
    expect(await crearDocumentoDeLaEmpresa(c.id, "diagnosis", null, null)).toEqual({ canvasId, creado: false });

    const canvas = await prisma.projectCanvas.findUniqueOrThrow({
      where: { id: canvasId },
      select: { clientId: true, projectId: true, businessCaseId: true, sections: true, canvasSections: { orderBy: { order: "asc" }, select: { id: true, key: true } } },
    });
    expect(canvas).toMatchObject({ clientId: c.id, projectId: null, businessCaseId: null });
    expect(canvas.canvasSections.map((s) => s.key)).toEqual([...SECCIONES_DEL_DIAGNOSTICO_ESENCIAL]);
    expect(plantillaDelDocumento("diagnosis", canvas.sections)).toMatchObject({ guardada: true, plantilla: { id: "diagnostico-esencial" } });

    // Sin nada escrito no se comparte.
    const problema = canvas.canvasSections.find((s) => s.key === "problema")!;
    const desafio = canvas.canvasSections.find((s) => s.key === "desafio")!;
    const cierre = canvas.canvasSections.find((s) => s.key === "cierre")!;
    await prisma.canvasBlock.deleteMany({ where: { sectionId: cierre.id } });
    await expect(compartirDocumentoDeLaEmpresa(c.id, canvasId, null)).rejects.toMatchObject({ status: 409 });

    await prisma.canvasBlock.createMany({
      data: [
        { sectionId: problema.id, blockType: "CARD", data: { intro: "Las ventas dependen de dos personas." }, order: 0, source: "HUMAN", status: "CONFIRMED" },
        { sectionId: desafio.id, blockType: "CARD", data: { intro: "Un desafío interno." }, order: 0, source: "HUMAN", status: "CONFIRMED" },
      ],
    });
    const compartido = await compartirDocumentoDeLaEmpresa(c.id, canvasId, "ana@smarteam.test");
    expect(compartido.enlace).toMatch(/\/external\/documento\/[0-9a-f]{64}$/);
    const token = tokenDe(compartido.enlace);

    const vista = await documentoDeLaEmpresaParaElToken(token);
    expect(vista?.clientName).toBe("Prospecto R3 (test)");
    expect(vista?.rows.map((r) => r.key)).toEqual(["problema", "desafio"]);

    // Ocultar después de compartir: tiene efecto inmediato en el enlace, sin volver a compartir.
    await prisma.projectCanvas.update({ where: { id: canvasId }, data: { sections: [{ key: "desafio", label: "Desafío", hidden: true }] } });
    expect((await documentoDeLaEmpresaParaElToken(token))?.rows.map((r) => r.key)).toEqual(["problema"]);

    // Dejar de compartir cierra el enlace; volver a compartir crea uno nuevo.
    await dejarDeCompartirDocumentoDeLaEmpresa(canvasId);
    expect(await documentoDeLaEmpresaParaElToken(token)).toBeNull();
    expect((await estadoDeLoCompartido(canvasId)).enlace).toBeNull();
    const otraVez = await compartirDocumentoDeLaEmpresa(c.id, canvasId, null);
    expect(tokenDe(otraVez.enlace)).not.toBe(token);
    expect(await documentoDeLaEmpresaParaElToken(tokenDe(otraVez.enlace))).not.toBeNull();

    // Un token que no tiene la forma de uno no llega a la base.
    expect(await documentoDeLaEmpresaParaElToken("../../etc")).toBeNull();
    expect((await INV64.correr(prisma, new Date())).ok).toBe(true);
  });

  it("un enlace cruzado de empresa no abre nada y pone INV64 en rojo", async () => {
    const a = await prisma.client.create({ data: { name: "Empresa A (test)", kind: "PROSPECTO" } });
    const b = await prisma.client.create({ data: { name: "Empresa B (test)", kind: "PROSPECTO" } });
    const { canvasId } = await crearDocumentoDeLaEmpresa(b.id, "diagnosis", "diagnostico-estrategico", null);
    await prisma.projectCanvas.update({ where: { id: canvasId }, data: { publishedSnapshot: { sections: [{ key: "problema", titleOverride: null, eyebrowOverride: null, blocks: [{ blockType: "CARD", content: null, data: {} }] }] }, publishedSnapshotAt: new Date() } });
    const token = "a".repeat(64);
    // A mano y cruzado: el enlace dice A, el documento es de B.
    await prisma.accesoAlDocumento.create({ data: { canvasId, clientId: a.id, accessToken: token } });
    expect(await documentoDeLaEmpresaParaElToken(token)).toBeNull();
    const r = await INV64.correr(prisma, new Date());
    expect(r.ok).toBe(false);
  });
});

describe("el diseño de la integración, sin proyecto", () => {
  it("nace con las secciones de su catálogo en orden, con la plantilla anotada, y uno solo por empresa", async () => {
    const c = await prisma.client.create({ data: { name: "Prospecto del diseño (test)", kind: "PROSPECTO" } });
    const { canvasId, creado } = await crearDocumentoDeLaEmpresa(c.id, "integration-design", null, "ana@smarteam.test");
    expect(creado).toBe(true);
    expect(await crearDocumentoDeLaEmpresa(c.id, "integration-design", null, null)).toEqual({ canvasId, creado: false });
    expect(await prisma.projectCanvas.count({ where: { clientId: c.id, slug: "integration-design" } })).toBe(1);

    const canvas = await prisma.projectCanvas.findUniqueOrThrow({
      where: { id: canvasId },
      select: { clientId: true, projectId: true, businessCaseId: true, slug: true, sections: true, canvasSections: { orderBy: { order: "asc" }, select: { key: true } } },
    });
    expect(canvas).toMatchObject({ clientId: c.id, projectId: null, businessCaseId: null, slug: "integration-design" });
    expect(canvas.canvasSections.map((s) => s.key)).toEqual(DISENO_INTEGRACION_SECTION_DEFS.map((d) => d.key));
    const anotada = (canvas.sections as Array<Record<string, unknown>>).find((x) => x.key === CLAVE_DE_LA_PLANTILLA);
    expect(anotada).toMatchObject({ plantilla: "diseno-integracion", por: "ana@smarteam.test" });

    // El diagnóstico de la misma empresa sigue naciendo con la esencial: el diseño no le cambió la estructura.
    const diag = await crearDocumentoDeLaEmpresa(c.id, "diagnosis", null, null);
    const d = await prisma.projectCanvas.findUniqueOrThrow({ where: { id: diag.canvasId }, select: { sections: true, canvasSections: { orderBy: { order: "asc" }, select: { key: true } } } });
    expect(d.canvasSections.map((s) => s.key)).toEqual([...SECCIONES_DEL_DIAGNOSTICO_ESENCIAL]);
    expect(plantillaDelDocumento("diagnosis", d.sections)).toMatchObject({ guardada: true, plantilla: { id: "diagnostico-esencial" } });
  });

  it("se comparte y el enlace lo abre con su pieza; lo oculto sale y otra empresa no lo abre", async () => {
    const c = await prisma.client.create({ data: { name: "Empresa del diseño (test)", kind: "PROSPECTO" } });
    const { canvasId } = await crearDocumentoDeLaEmpresa(c.id, "integration-design", null, null);
    const secciones = await prisma.canvasSection.findMany({ where: { canvasId }, select: { id: true, key: true } });
    const id = (key: string) => secciones.find((s) => s.key === key)!.id;
    await prisma.canvasBlock.createMany({
      data: [
        { sectionId: id("la_historia"), blockType: "CARD", data: HISTORIA_DE_EJEMPLO as object, order: 0, source: "HUMAN", status: "CONFIRMED" },
        { sectionId: id("tramas"), blockType: "CARD", data: { intro: "", tramas: [{ id: "T1", nombre: "La venta crea el negocio" }] }, order: 0, source: "HUMAN", status: "CONFIRMED" },
      ],
    });
    const token = tokenDe((await compartirDocumentoDeLaEmpresa(c.id, canvasId, null)).enlace);
    const vista = await documentoDeLaEmpresaParaElToken(token);
    expect(vista?.pieza).toBe("integration-design");
    expect(vista?.rows.map((r) => r.key)).toEqual(expect.arrayContaining(["la_historia", "tramas"]));

    await prisma.projectCanvas.update({ where: { id: canvasId }, data: { sections: [{ key: "tramas", label: "Las tramas", hidden: true }] } });
    expect((await documentoDeLaEmpresaParaElToken(token))?.rows.map((r) => r.key)).not.toContain("tramas");

    // Un enlace de OTRA empresa hacia este diseño no abre nada.
    const otra = await prisma.client.create({ data: { name: "Otra empresa (test)", kind: "PROSPECTO" } });
    const otroDiseno = await crearDocumentoDeLaEmpresa(otra.id, "integration-design", null, null);
    const cruzado = "b".repeat(64);
    await prisma.accesoAlDocumento.create({ data: { canvasId: otroDiseno.canvasId, clientId: c.id, accessToken: cruzado } });
    await prisma.projectCanvas.update({ where: { id: otroDiseno.canvasId }, data: { publishedSnapshot: { sections: [{ key: "la_historia", titleOverride: null, eyebrowOverride: null, blocks: [{ blockType: "CARD", content: null, data: HISTORIA_DE_EJEMPLO }] }] } as object, publishedSnapshotAt: new Date() } });
    expect(await documentoDeLaEmpresaParaElToken(cruzado)).toBeNull();
  });

  it("⛔ el enlace solo abre las piezas de la empresa, y nunca un documento sin publicar", async () => {
    const c = await prisma.client.create({ data: { name: "Empresa con otra pieza (test)", kind: "PROSPECTO" } });
    const foto = { sections: [{ key: "hero", titleOverride: null, eyebrowOverride: null, blocks: [{ blockType: "CARD", content: null, data: { headline: "Algo" } }] }] };
    // Un documento de la empresa de OTRA pieza (una hoja de ruta, que también puede ser de la empresa), con foto y enlace.
    const otraPieza = await prisma.projectCanvas.create({
      data: { clientId: c.id, slug: "roadmap", name: "Hoja de ruta", sections: [], publishedSnapshot: foto, publishedSnapshotAt: new Date() },
    });
    const t1 = "c".repeat(64);
    await prisma.accesoAlDocumento.create({ data: { canvasId: otraPieza.id, clientId: c.id, accessToken: t1 } });
    expect(await documentoDeLaEmpresaParaElToken(t1)).toBeNull();

    // Un diseño con enlace pero sin foto publicada.
    const { canvasId } = await crearDocumentoDeLaEmpresa(c.id, "integration-design", null, null);
    const t2 = "d".repeat(64);
    await prisma.accesoAlDocumento.create({ data: { canvasId, clientId: c.id, accessToken: t2 } });
    expect(await documentoDeLaEmpresaParaElToken(t2)).toBeNull();
    // Con la foto, el mismo enlace abre: lo que lo cerraba era solo la foto.
    await prisma.projectCanvas.update({ where: { id: canvasId }, data: { publishedSnapshot: foto, publishedSnapshotAt: new Date() } });
    expect(await documentoDeLaEmpresaParaElToken(t2)).not.toBeNull();
  });
});
