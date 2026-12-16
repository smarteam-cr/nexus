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
// Generar una copia nueva (16 dic) corre la IA aparte: se simula el lanzador (la toma y la corrida, lanzar-copia-server).
const lanzarCopia = vi.hoisted(() =>
  vi.fn<(o: { canvasId: string; tipo: string; origen: string; instrucciones?: string | null }) => Promise<{ runId: string }>>(async () => ({ runId: "corrida-copia" })),
);
vi.mock("@/lib/artefactos/lanzar-copia-server", () => ({ lanzarGeneracionDeCopia: lanzarCopia }));
// La dirección de Nexus sale de los encabezados del pedido: en la prueba, una fija.
vi.mock("./direcciones-server", () => ({ direccionesDeLaPantalla: async () => ({ emisor: "http://nexus.test", recurso: "http://nexus.test/api/mcp" }) }));

import { prisma } from "@/lib/db/prisma";
import { pipelineByKey } from "@/lib/projects/kind";
import { contextoDeOperacion } from "@/lib/operaciones/contexto-server";
import { GENERAR_DOCUMENTO_DESDE_CLAUDE, NOTA_EN_LA_CUENTA, REUNIONES_AL_CONTEXTO, SUBIR_DOCUMENTO } from "./escrituras-server";
import { subirVersionDePlantilla, versionVigente } from "@/lib/plantillas/plantillas-server";
import { compartirArtefacto } from "@/lib/artefactos/compartir-server";
import { artefactoParaElToken } from "@/lib/external/artefacto-view";
import { documentoDelProyecto, documentoParaVer, marcoParaElCliente, mostrarAlCliente, subirDocumentoHtml } from "@/lib/plantillas/documentos-server";
import { NO_EXISTE } from "./base-server";
import { DOCUMENTO as LEER_DOCUMENTO } from "./documentos-server";
import { LEER_PLANTILLA, PLANTILLAS } from "./plantillas-server";
import { conElKit, huellaDelScript } from "@/lib/plantillas/aislado";
import { KIT_DE_INTERACCIONES } from "@/lib/plantillas/kit";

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

describe("generar_documento con una plantilla de «+ Nuevo artefacto» (16 dic)", () => {
  const delTipo = (projectId: string, tipo: string) =>
    prisma.projectCanvas.findMany({ where: { projectId, tipoArtefacto: tipo }, select: { id: true, titulo: true, slug: true, sections: true } });

  it("crea el documento nuevo en el proyecto, con su plantilla, y lo genera aparte", async () => {
    const { ctx, cse, propia } = await mundo();
    lanzarCopia.mockClear();
    const r = await GENERAR_DOCUMENTO_DESDE_CLAUDE.leer(ctx, { cuenta: propia.id, plantilla: "Hoja de ruta esencial", nombre: "Hoja de ruta 2027", instrucciones: "Primero ventas." });
    expect(r).toMatchObject({ ok: true, datos: { corrida: "corrida-copia", nombre: "Hoja de ruta 2027", guardado: expect.stringContaining("no se publica al cliente") } });
    const creados = await delTipo(propia.proyecto, "roadmap");
    expect(creados).toHaveLength(1);
    expect(creados[0]).toMatchObject({ titulo: "Hoja de ruta 2027", slug: null });
    expect(JSON.stringify(creados[0].sections)).toContain("hoja-de-ruta-esencial");
    expect(lanzarCopia).toHaveBeenCalledWith(expect.objectContaining({ canvasId: creados[0].id, tipo: "roadmap", origen: "conector-claude", instrucciones: "Primero ventas." }));
    expect(await corridas(propia.id)).toEqual([{ sectionLabel: "generar_documento", triggeredByEmail: cse.email, projectId: propia.proyecto }]);
    // Otra vez: otro documento, nunca reescribe el que ya está.
    await GENERAR_DOCUMENTO_DESDE_CLAUDE.leer(ctx, { cuenta: propia.id, plantilla: "hoja-de-ruta-esencial" });
    expect(await delTipo(propia.proyecto, "roadmap")).toHaveLength(2);
  });

  it("lo generado se lee desde Claude con documento: los del tipo, cada uno con su nombre, de dónde sale y de cuándo es", async () => {
    const { ctx, propia, ajena } = await mundo();
    const r = await GENERAR_DOCUMENTO_DESDE_CLAUDE.leer(ctx, { cuenta: propia.id, plantilla: "Hoja de ruta esencial", nombre: "Hoja de ruta 2027" });
    expect(r.ok && String(r.datos.paraLeerlo)).toContain("hoja_de_ruta");
    // Recién creada (la IA todavía escribe): lo dice, con el documento en la lista.
    const antes = await LEER_DOCUMENTO.leer(ctx, { cuenta: propia.id, tipo: "hoja_de_ruta" });
    expect(antes).toMatchObject({ ok: true, datos: { texto: null, nota: expect.stringContaining("lo está escribiendo") } });
    expect(antes.ok && antes.datos.estado).toEqual({ documentos: [expect.objectContaining({ nombre: "Hoja de ruta 2027", vacio: true })] });
    // Ya escrita: su texto, la fuente y la fecha.
    const [copia] = await delTipo(propia.proyecto, "roadmap");
    const seccion = await prisma.canvasSection.findFirstOrThrow({ where: { canvasId: copia.id, key: "hoja_de_ruta" } });
    await prisma.canvasBlock.create({ data: { sectionId: seccion.id, blockType: "TEXT", content: "Primero ventas, después servicio.", order: 0 } });
    await prisma.projectCanvas.update({ where: { id: copia.id }, data: { contentUpdatedAt: new Date("2026-12-15T16:00:00.000Z") } });
    const despues = await LEER_DOCUMENTO.leer(ctx, { cuenta: propia.id, tipo: "hoja_de_ruta" });
    expect(despues.ok).toBe(true);
    if (!despues.ok) return;
    expect(String(despues.datos.texto)).toContain("Primero ventas, después servicio.");
    expect(despues.datos.datosAl).toBe("2026-12-15");
    expect(String(despues.datos.fuente)).toContain("Hoja de ruta");
    // Un tipo sin documentos lo dice; la cuenta ajena no existe.
    expect(await LEER_DOCUMENTO.leer(ctx, { cuenta: propia.id, tipo: "plan_de_adopcion" })).toMatchObject({ ok: true, datos: { texto: null, nota: expect.stringContaining("generar_documento") } });
    expect(await LEER_DOCUMENTO.leer(ctx, { cuenta: ajena.id, tipo: "hoja_de_ruta" })).toEqual(noExiste);
  });

  it("⛔ sin la celda de generar de su sección, no crea nada", async () => {
    const { cse, propia } = await mundo();
    const sinPermiso = await prisma.teamMember.update({ where: { id: cse.id }, data: { permissionOverrides: { v: 1, sections: { planificacion: { generate: false } } } } });
    lanzarCopia.mockClear();
    const r = await GENERAR_DOCUMENTO_DESDE_CLAUDE.leer(contextoDeOperacion(sinPermiso), { cuenta: propia.id, plantilla: "Hoja de ruta esencial" });
    expect(r).toMatchObject({ ok: false, texto: expect.stringContaining("No tienes permiso") });
    expect(await delTipo(propia.proyecto, "roadmap")).toHaveLength(0);
    expect(lanzarCopia).not.toHaveBeenCalled();
  });

  it("⛔ en la cuenta ajena no existe; con el documento de otro tipo lo dice; la de siempre sigue por su botón", async () => {
    const { ctx, propia, ajena } = await mundo();
    lanzarCopia.mockClear();
    expect(await GENERAR_DOCUMENTO_DESDE_CLAUDE.leer(ctx, { cuenta: ajena.id, plantilla: "Hoja de ruta esencial" })).toEqual(noExiste);
    expect(await GENERAR_DOCUMENTO_DESDE_CLAUDE.leer(ctx, { cuenta: propia.id, proyecto: ajena.proyecto, plantilla: "Hoja de ruta esencial" })).toEqual(noExiste);
    expect(await GENERAR_DOCUMENTO_DESDE_CLAUDE.leer(ctx, { cuenta: propia.id, documento: "kickoff", plantilla: "Hoja de ruta esencial" })).toMatchObject({
      ok: false,
      texto: expect.stringContaining("no de kickoff"),
    });
    expect(await GENERAR_DOCUMENTO_DESDE_CLAUDE.leer(ctx, { cuenta: propia.id })).toMatchObject({ ok: false, texto: expect.stringContaining("Di qué documento") });
    expect(await prisma.projectCanvas.count({ where: { tipoArtefacto: "roadmap" } })).toBe(0);
    expect(lanzarCopia).not.toHaveBeenCalled();
    // La plantilla del kickoff de siempre no crea otro: va por el botón de siempre.
    generar.aplicar.mockClear();
    generar.regenera = false;
    expect(await GENERAR_DOCUMENTO_DESDE_CLAUDE.leer(ctx, { cuenta: propia.id, documento: "kickoff", plantilla: "Kickoff" })).toMatchObject({ ok: true });
    expect(generar.aplicar).toHaveBeenCalledTimes(1);
    expect(lanzarCopia).not.toHaveBeenCalled();
  });
});

/* ── subir_documento (piloto de plantillas HTML, 5 dic) ─────────────────────────────────────────────────────────── */

const SCRIPT_DE_LA_PLANTILLA = "document.body.dataset.listo='1';";
const PLANTILLA = `<!doctype html><html><head><title>Diseño</title></head><body>
<section data-seccion="portada"><h1>[[Cliente]] · Diseño</h1></section>
<section data-seccion="decisiones" data-nombre="Decisiones" data-palabras="decisiones"><h2>Decisiones</h2>
<p data-obligatorio="fecha" data-nombre="la fecha comprometida">[[la fecha]]</p></section>
<section data-seccion="riesgos" data-nombre="Riesgos"><h2>Riesgos</h2></section>
<script>${SCRIPT_DE_LA_PLANTILLA}</script></body></html>`;

/** Lo que sube el Claude de la persona: cambió Riesgos por Glosario, dejó la fecha sin llenar y sumó un script suyo. */
const DOCUMENTO = `<!doctype html><html><head><title>CEMACO</title></head><body>
<section data-seccion="portada"><h1>CEMACO · Diseño</h1></section>
<section data-seccion="decisiones"><h2>Lo que decidimos</h2><p data-obligatorio="fecha">[[la fecha]]</p></section>
<section><h2>Glosario</h2></section>
<script>${SCRIPT_DE_LA_PLANTILLA}</script><script>alert(1)</script></body></html>`;

/** El mismo, con la fecha llenada: con un hueco a la vista del cliente no se le puede mostrar (12 dic). */
const LLENO = DOCUMENTO.replace("[[la fecha]]", "15 de enero");

async function conPlantilla() {
  const slug = `diseno-${++serie}`;
  await subirVersionDePlantilla({ slug, nombre: "Diseño de prueba", paraQue: "Probar.", tipoArtefacto: "integration-design", html: PLANTILLA, instrucciones: "Llénala.", porEmail: "csl@smarteamcr.com" });
  return slug;
}
const versiones = (canvasId: string) => prisma.documentoHtml.findMany({ where: { canvasId }, orderBy: { numero: "asc" }, select: { numero: true, subidoPor: true, comparacion: true } });

describe("plantillas: el documento del motor y la plantilla HTML del mismo nombre (North Star, 11 dic)", () => {
  it("pedir «kickoff» con la HTML «Kickoff» sembrada trae las dos formas y que pregunte cuál", async () => {
    const { ctx } = await mundo();
    await subirVersionDePlantilla({ slug: `kickoff-${++serie}`, nombre: "Kickoff", paraQue: "El kickoff.", tipoArtefacto: "kickoff", html: PLANTILLA, instrucciones: "Llénala.", porEmail: "csl@smarteamcr.com" });
    const r = await PLANTILLAS.leer(ctx, { nombre: "kickoff" });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.datos.plantillasHtml).toEqual([expect.objectContaining({ nombre: "Kickoff", idDelTipo: "kickoff" })]);
    // ⛔ El del motor no desaparece: es el que se publica al cliente.
    expect(r.datos.documentosDelMotor).toEqual([expect.objectContaining({ idDelTipo: "kickoff", seGeneraDesdeClaude: true })]);
    expect(String(r.datos.cualDeLasDos)).toContain("el que se publica al cliente");
    expect(String(r.datos.cualDeLasDos)).toContain("pregúntale");
    // Sin nombre, la lista dice qué tipos tienen las dos formas.
    const lista = await PLANTILLAS.leer(ctx, {});
    expect(lista.ok && String(lista.datos.nota)).toContain("«Kickoff»");
  });

  it("«entrega» trae la Entrega de siempre (la que genera Claude), no el Informe de avance que va primero en la lista", async () => {
    const { ctx } = await mundo();
    await subirVersionDePlantilla({ slug: `entrega-${++serie}`, nombre: "Entrega", paraQue: "La entrega.", tipoArtefacto: "delivery", html: PLANTILLA, instrucciones: "Llénala.", porEmail: "csl@smarteamcr.com" });
    const r = await PLANTILLAS.leer(ctx, { nombre: "entrega" });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const motor = r.datos.documentosDelMotor as { idDelTipo: string; plantilla: string; seGeneraDesdeClaude: boolean; comoSeCrea: string }[];
    expect(motor).toEqual([expect.objectContaining({ idDelTipo: "delivery", seGeneraDesdeClaude: true })]);
    expect(motor[0].plantilla).not.toMatch(/avance/i);
    expect(motor[0].comoSeCrea).toContain("generar_documento");
    expect(String(r.datos.cualDeLasDos)).toContain("el que se publica al cliente");
  });

  it("el Diagnóstico de rendimiento: dos formas, pero el del motor es interno y no se genera desde Claude", async () => {
    const { ctx } = await mundo();
    await subirVersionDePlantilla({ slug: `rendimiento-${++serie}`, nombre: "Diagnóstico de rendimiento", paraQue: "El diagnóstico.", tipoArtefacto: "exploration", html: PLANTILLA, instrucciones: "Llénala.", porEmail: "csl@smarteamcr.com" });
    const r = await PLANTILLAS.leer(ctx, { nombre: "Diagnóstico de rendimiento" });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const motor = r.datos.documentosDelMotor as { idDelTipo: string; comoSeCrea: string }[];
    expect(motor.map((m) => m.idDelTipo)).toContain("exploration");
    const texto = String(r.datos.cualDeLasDos);
    expect(texto).toContain("es interno: el cliente no lo ve");
    expect(texto).not.toContain("el que se publica al cliente");
  });
});

describe("subir_documento", () => {
  it("⛔ en una cuenta ajena, o con el proyecto de la ajena, responde «No existe.» y no guarda nada", async () => {
    const { ctx, propia, ajena } = await mundo();
    const plantilla = await conPlantilla();
    expect(await SUBIR_DOCUMENTO.leer(ctx, { cuenta: ajena.id, plantilla, html: DOCUMENTO })).toEqual(noExiste);
    expect(await SUBIR_DOCUMENTO.leer(ctx, { cuenta: propia.id, proyecto: ajena.proyecto, plantilla, html: DOCUMENTO })).toEqual(noExiste);
    // Con la plantilla mal nombrada, igual: la guía de la plantilla llega solo después de comprobar la cuenta y el proyecto.
    expect(await SUBIR_DOCUMENTO.leer(ctx, { cuenta: ajena.id, plantilla: "diseno-integracion", html: DOCUMENTO })).toEqual(noExiste);
    expect(await SUBIR_DOCUMENTO.leer(ctx, { cuenta: propia.id, proyecto: ajena.proyecto, plantilla: "no-hay-tal", html: DOCUMENTO })).toEqual(noExiste);
    expect(await prisma.documentoHtml.count()).toBe(0);
    expect(await corridas(ajena.id)).toEqual([]);
  });

  it("⛔ a un prospecto sin proyecto no sube, lo dice sin «No existe.» y no toca la cuenta ajena (North Star, 11 dic)", async () => {
    const { ctx, cse, ajena } = await mundo();
    const plantilla = await conPlantilla();
    const prospecto = await prisma.client.create({ data: { name: "Prospecto", kind: "PROSPECTO" } });
    await prisma.clientAssignment.create({ data: { clientId: prospecto.id, teamMemberId: cse.id, kind: "GRANT", grantedById: cse.id } });
    const r = await SUBIR_DOCUMENTO.leer(ctx, { cuenta: prospecto.id, plantilla, html: DOCUMENTO });
    expect(r).toMatchObject({ ok: false, texto: expect.stringContaining("todavía no se pueden subir a una cuenta o preventa sin proyecto") });
    // Con el proyecto de otra cuenta, sigue siendo «No existe.».
    expect(await SUBIR_DOCUMENTO.leer(ctx, { cuenta: prospecto.id, proyecto: ajena.proyecto, plantilla, html: DOCUMENTO })).toEqual(noExiste);
    expect(await prisma.documentoHtml.count()).toBe(0);
    expect(await prisma.projectCanvas.count({ where: { tipoArtefacto: "claude-document" } })).toBe(0);
  });

  it("con todos sus proyectos cerrados no dice que no tiene proyectos: pide nombrar el cerrado", async () => {
    const { ctx, propia } = await mundo();
    const plantilla = await conPlantilla();
    await prisma.project.update({ where: { id: propia.proyecto }, data: { status: "inactive", hubspotPipelineStageId: pipelineByKey("customer-success").closedStageIds[0] } });
    const r = await SUBIR_DOCUMENTO.leer(ctx, { cuenta: propia.id, plantilla, html: DOCUMENTO });
    expect(r).toMatchObject({ ok: false, texto: expect.stringContaining("no tiene proyectos activos") });
    expect(await prisma.documentoHtml.count()).toBe(0);
  });

  it("crea el documento con su versión 1, dice qué cambió y qué falta, y deja su AgentRun", async () => {
    const { ctx, cse, propia } = await mundo();
    const plantilla = await conPlantilla();
    const r = await SUBIR_DOCUMENTO.leer(ctx, { cuenta: propia.id, plantilla, html: DOCUMENTO, nombre: "Integración CEMACO" });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const id = r.datos.documento as string;
    expect(r.datos).toMatchObject({
      nombre: "Integración CEMACO",
      version: 1,
      enNexus: `http://nexus.test/clients/${propia.id}?tab=${propia.proyecto}&canvas=${id}`,
      // Glosario quedó en el lugar de Riesgos con otro título: no se afirma, se pregunta.
      diferencias: ["¿Renombró «Riesgos» como «Glosario»? (está en su lugar, pero el título no se parece)"],
      faltan: ["la fecha comprometida"],
      scriptsQueNoCorren: expect.stringContaining("Un script tuyo no corre"),
      comoArreglarlo: [expect.stringContaining("no lo cubre el kit"), expect.stringContaining("vuelve a subirlo con documento")],
    });
    const canvas = await prisma.projectCanvas.findUniqueOrThrow({ where: { id }, select: { projectId: true, slug: true, tipoArtefacto: true, titulo: true, terminadoEn: true } });
    expect(canvas).toEqual({ projectId: propia.proyecto, slug: null, tipoArtefacto: "claude-document", titulo: "Integración CEMACO", terminadoEn: null });
    expect((await versiones(id)).map((v) => [v.numero, v.subidoPor])).toEqual([[1, cse.email]]);
    expect(await corridas(propia.id)).toEqual([{ sectionLabel: "subir_documento", triggeredByEmail: cse.email, projectId: propia.proyecto }]);
  });

  it("con documento le suma una versión (nunca pisa la anterior); un documento de otro proyecto no existe", async () => {
    const { ctx, propia, ajena } = await mundo();
    const plantilla = await conPlantilla();
    const r = await SUBIR_DOCUMENTO.leer(ctx, { cuenta: propia.id, plantilla, html: DOCUMENTO });
    const id = r.ok ? (r.datos.documento as string) : "";
    const r2 = await SUBIR_DOCUMENTO.leer(ctx, { cuenta: propia.id, plantilla, html: DOCUMENTO.replace("Glosario", "Glosario y siglas"), documento: id });
    expect(r2).toMatchObject({ ok: true, datos: { documento: id, version: 2 } });
    expect((await versiones(id)).map((v) => v.numero)).toEqual([1, 2]);
    // El documento de otro proyecto (de otra cuenta) pedido desde la propia: no existe, y no gana versión.
    const ajenaCtx = contextoDeOperacion(await prisma.teamMember.create({ data: { name: "Otro", email: `otro-cse${++serie}@smarteamcr.com`, roleEnum: "SUPER_ADMIN" } }));
    const deLaAjena = await SUBIR_DOCUMENTO.leer(ajenaCtx, { cuenta: ajena.id, plantilla, html: DOCUMENTO });
    const idAjeno = deLaAjena.ok ? (deLaAjena.datos.documento as string) : "";
    expect(idAjeno).not.toBe("");
    expect(await SUBIR_DOCUMENTO.leer(ctx, { cuenta: propia.id, plantilla, html: DOCUMENTO, documento: idAjeno })).toEqual(noExiste);
    expect((await versiones(idAjeno)).length).toBe(1);
  });

  it("⛔ sin la celda de generar el documento de la plantilla (desarrollo), no sube", async () => {
    const { cse, propia } = await mundo();
    const plantilla = await conPlantilla();
    const sin = await prisma.teamMember.update({ where: { id: cse.id }, data: { permissionOverrides: { v: 1, sections: { desarrollo: { generate: false } } } } });
    const r = await SUBIR_DOCUMENTO.leer(contextoDeOperacion(sin), { cuenta: propia.id, plantilla, html: DOCUMENTO });
    expect(r).toMatchObject({ ok: false, texto: expect.stringContaining("No tienes permiso") });
    expect(await prisma.documentoHtml.count()).toBe(0);
  });

  it("⛔ un HTML con un iframe o una imagen externa no entra, y dice qué arreglar", async () => {
    const { ctx, propia } = await mundo();
    const plantilla = await conPlantilla();
    const r = await SUBIR_DOCUMENTO.leer(ctx, { cuenta: propia.id, plantilla, html: DOCUMENTO.replace("<h2>Glosario</h2>", '<h2>Glosario</h2><iframe src="https://x.test"></iframe><img src="https://x.test/a.png">') });
    expect(r).toMatchObject({ ok: false, texto: expect.stringContaining("<iframe>") });
    expect(r.ok ? "" : r.texto).toContain("https://x.test/a.png");
    expect(await prisma.documentoHtml.count()).toBe(0);
  });

  it("un script propio de pestañas: dice que no corre y cómo pasarlo al kit (data-tab y data-panel)", async () => {
    const { ctx, propia } = await mundo();
    const plantilla = await conPlantilla();
    const conPestanas = DOCUMENTO.replace("<script>alert(1)</script>", "<script>document.querySelectorAll('a[data-v]').forEach(function(a){a.onclick=function(){location.hash=a.dataset.v}})</script>");
    const r = await SUBIR_DOCUMENTO.leer(ctx, { cuenta: propia.id, plantilla, html: conPestanas });
    expect(r).toMatchObject({ ok: true, datos: { comoArreglarlo: [expect.stringContaining("data-tab"), expect.stringContaining("vuelve a subirlo")] } });
    // Sin scripts propios (la interacción por atributos del kit), no hay nada que arreglar.
    const limpio = await SUBIR_DOCUMENTO.leer(ctx, { cuenta: propia.id, plantilla, html: DOCUMENTO.replace("<script>alert(1)</script>", "") });
    expect(limpio.ok && limpio.datos.comoArreglarlo).toBeUndefined();
  });

  it("lo armado con lo que entrega leer_plantilla (el kit adentro) sube sin «script que no corre» y corre una vez en Nexus", async () => {
    const { ctx, propia } = await mundo();
    const plantilla = await conPlantilla();
    // Lo que entrega leer_plantilla trae el kit; Claude lo llena y lo sube tal cual.
    const leida = await LEER_PLANTILLA.leer(ctx, { plantilla });
    expect(leida.ok && String(leida.datos.html)).toContain(`<script data-kit-de-nexus>${KIT_DE_INTERACCIONES}</script>`);
    const armado = conElKit(LLENO.replace("<script>alert(1)</script>", ""));
    const r = await SUBIR_DOCUMENTO.leer(ctx, { cuenta: propia.id, plantilla, html: armado });
    expect(r.ok).toBe(true);
    expect(r.ok && r.datos.scriptsQueNoCorren).toBeUndefined();
    // En Nexus: el que inyecta Nexus va primero (justo después de la CSP, antes de todo el documento) y la copia del
    // documento queda donde Claude la dejó; el kit corre una vez (lib/plantillas/kit.ts).
    const visto = await documentoParaVer(r.ok ? (r.datos.documento as string) : "");
    expect(visto?.scriptsQueNoCorren).toBe(0);
    const srcDoc = visto?.srcDoc ?? "";
    expect(srcDoc.split(KIT_DE_INTERACCIONES).length - 1).toBe(2);
    const inyectado = srcDoc.indexOf(`<script>${KIT_DE_INTERACCIONES}</script>`);
    expect(inyectado).toBeGreaterThan(srcDoc.indexOf(huellaDelScript(KIT_DE_INTERACCIONES)));
    expect(inyectado).toBeLessThan(srcDoc.indexOf("<section"));
    expect(inyectado).toBeLessThan(srcDoc.indexOf(`<script data-kit-de-nexus>${KIT_DE_INTERACCIONES}</script>`));
    // El enlace del cliente arma el mismo marco: el de Nexus primero, la copia después.
    const id = r.ok ? (r.datos.documento as string) : "";
    expect(await mostrarAlCliente(id, 1, null)).toBe(true);
    const delCliente = (await marcoParaElCliente(id)) ?? "";
    expect(delCliente.indexOf(`<script>${KIT_DE_INTERACCIONES}</script>`)).toBeGreaterThan(-1);
    expect(delCliente.indexOf(`<script>${KIT_DE_INTERACCIONES}</script>`)).toBeLessThan(delCliente.indexOf(`<script data-kit-de-nexus>${KIT_DE_INTERACCIONES}</script>`));
  });

  it("si Claude le cambia algo al kit, no cuenta como script suyo y se le dice que la próxima vez lo deje exacto (sin otra subida ni quitarlo)", async () => {
    const { ctx, propia } = await mundo();
    const plantilla = await conPlantilla();
    const cambiado = conElKit(DOCUMENTO.replace("<script>alert(1)</script>", "")).replace("var d=document;", "var d = document;");
    const r = await SUBIR_DOCUMENTO.leer(ctx, { cuenta: propia.id, plantilla, html: cambiado });
    expect(r.ok).toBe(true);
    expect(r.ok && r.datos.scriptsQueNoCorren).toBeUndefined();
    // En Nexus anda igual (corre el de Nexus): no se pide otra subida, que solo sumaría una versión igual.
    expect(r.ok && String(r.datos.kitCambiado)).toContain("No hace falta volver a subirlo");
    expect(r.ok && String(r.datos.kitCambiado)).toContain("leer_plantilla");
  });

  it("con la cuenta propia, una plantilla mal nombrada no es «No existe.»: dice cuál va y no guarda nada", async () => {
    const { ctx, propia } = await mundo();
    const plantilla = await conPlantilla();
    const texto = async (pedida: string) => {
      const r = await SUBIR_DOCUMENTO.leer(ctx, { cuenta: propia.id, plantilla: pedida, html: DOCUMENTO });
      expect(r.ok).toBe(false);
      return r.ok ? "" : r.texto;
    };
    // 9 dic: el id del motor («diseno-integracion») en vez del slug de la HTML del mismo tipo.
    const delMotor = await texto("diseno-integracion");
    expect(delMotor).toContain("En plantilla va el slug");
    // Claude ya tiene el HTML: se le pide reenviarlo con el slug, no traer la plantilla ni generar otro con el motor.
    expect(delMotor).toContain(`subir_documento con el mismo HTML y plantilla: "${plantilla}"`);
    expect(delMotor).not.toContain("generar_documento");
    // Al subir ya se decidió para qué era: no se le recuerda preguntar.
    expect(delMotor).not.toContain("¿La quieres ver como ejemplo");
    const otra = await texto("no-hay-tal");
    expect(otra).not.toBe("No existe.");
    expect(otra).toContain(`"${plantilla}"`);
    expect(await prisma.documentoHtml.count()).toBe(0);
  });

  it("⛔ el enlace del cliente sirve la versión ELEGIDA en el marco aislado: la CSP primero, solo el script de la plantilla", async () => {
    const { ctx, cse, propia } = await mundo();
    const plantilla = await conPlantilla();
    // ⛔ Con un hueco a la vista del cliente no se comparte ni se elige: se dice cuál falta.
    const conHueco = await SUBIR_DOCUMENTO.leer(ctx, { cuenta: propia.id, plantilla, html: DOCUMENTO });
    const idConHueco = conHueco.ok ? (conHueco.datos.documento as string) : "";
    await expect(compartirArtefacto({ projectId: propia.proyecto, clientId: propia.id, canvasId: idConHueco, porEmail: cse.email })).rejects.toThrow(/sin llenar/);
    await expect(mostrarAlCliente(idConHueco, 1, cse.email)).rejects.toThrow(/sin llenar/);
    const r = await SUBIR_DOCUMENTO.leer(ctx, { cuenta: propia.id, plantilla, html: LLENO });
    const id = r.ok ? (r.datos.documento as string) : "";
    // Compartir es la decisión de la persona: al cliente le llega la versión de ese momento (la 1).
    const { enlace } = await compartirArtefacto({ projectId: propia.proyecto, clientId: propia.id, canvasId: id, porEmail: cse.email });
    const token = enlace!.split("/").pop()!;
    const vista = await artefactoParaElToken(token);
    expect(vista).toMatchObject({ tipo: "claude-document", rows: [] });
    const marco = vista!.marco!;
    expect(marco.indexOf("Content-Security-Policy")).toBeLessThan(marco.indexOf("<html"));
    expect(marco).toContain("CEMACO · Diseño");
    expect(marco).not.toContain("'unsafe-inline' 'sha");
    expect(marco).toMatch(/script-src 'sha256-[^']+' 'sha256-[^']+';/);
    // ⛔ Lo que sube Claude NO le llega solo: la versión 2 espera a que alguien la elija en Nexus.
    const r2 = await SUBIR_DOCUMENTO.leer(ctx, { cuenta: propia.id, plantilla, html: LLENO.replace("CEMACO · Diseño", "CEMACO · Diseño v2"), documento: id });
    expect(r2.ok && r2.datos.guardado).toContain("El cliente sigue viendo la versión 1");
    expect((await artefactoParaElToken(token))!.marco).not.toContain("Diseño v2");
    expect(await mostrarAlCliente(id, 2, cse.email)).toBe(true);
    expect((await artefactoParaElToken(token))!.marco).toContain("Diseño v2");
    expect(await mostrarAlCliente(id, 9, cse.email)).toBe(false);
    // Una versión guardada que hoy no pasa la revisión (un refresh escondido) no se sirve: el enlace da 404.
    await prisma.documentoHtml.updateMany({ where: { canvasId: id, numero: 2 }, data: { html: LLENO.replace("<h1>", '<meta http-equiv="&#114;efresh" content="0;url=https://afuera.test"><h1>') } });
    expect(await marcoParaElCliente(id)).toBeNull();
    expect(await artefactoParaElToken(token)).toBeNull();
    await mostrarAlCliente(id, 1, cse.email);
    expect((await artefactoParaElToken(token))!.marco).toContain("CEMACO · Diseño");
    // Una versión que el cliente ya tenía no se le quita por un hueco (de antes de esta regla): solo se frena elegirla de nuevo.
    await prisma.documentoHtml.updateMany({ where: { canvasId: id, numero: 1 }, data: { html: DOCUMENTO } });
    expect((await artefactoParaElToken(token))!.marco).toContain("[[la fecha]]");
    await expect(mostrarAlCliente(id, 1, cse.email)).rejects.toThrow(/sin llenar/);
    // Archivado, el enlace no abre.
    await prisma.projectCanvas.update({ where: { id }, data: { disabledAt: new Date() } });
    expect(await artefactoParaElToken(token)).toBeNull();
  });

  it("⛔ sumar una versión pide la celda de REGENERAR: con generar solo, crea pero no reescribe", async () => {
    const { cse, propia } = await mundo();
    const plantilla = await conPlantilla();
    const sin = contextoDeOperacion(await prisma.teamMember.update({ where: { id: cse.id }, data: { permissionOverrides: { v: 1, sections: { desarrollo: { regenerate: false } } } } }));
    const r = await SUBIR_DOCUMENTO.leer(sin, { cuenta: propia.id, plantilla, html: DOCUMENTO });
    expect(r.ok).toBe(true);
    const id = r.ok ? (r.datos.documento as string) : "";
    const r2 = await SUBIR_DOCUMENTO.leer(sin, { cuenta: propia.id, plantilla, html: DOCUMENTO, documento: id });
    expect(r2).toMatchObject({ ok: false, texto: expect.stringContaining("No tienes permiso") });
    expect((await versiones(id)).length).toBe(1);
  });

  it("⛔ el filtro único: un documento solo es de SU proyecto, y archivado solo se lee", async () => {
    const { ctx, propia, ajena } = await mundo();
    const plantilla = await conPlantilla();
    const r = await SUBIR_DOCUMENTO.leer(ctx, { cuenta: propia.id, plantilla, html: DOCUMENTO });
    const id = r.ok ? (r.datos.documento as string) : "";
    expect(await documentoDelProyecto(propia.proyecto, id)).not.toBeNull();
    expect(await documentoDelProyecto(ajena.proyecto, id)).toBeNull();
    await prisma.projectCanvas.update({ where: { id }, data: { disabledAt: new Date() } });
    expect(await documentoDelProyecto(propia.proyecto, id)).not.toBeNull();
    expect(await documentoDelProyecto(propia.proyecto, id, { vivo: true })).toBeNull();
    // Un canvas del proyecto que no es un documento armado en Claude tampoco.
    const otro = await prisma.projectCanvas.create({ data: { projectId: propia.proyecto, name: "Plan", titulo: "Plan", tipoArtefacto: "adoption-plan" } });
    expect(await documentoDelProyecto(propia.proyecto, otro.id)).toBeNull();
  });
});

/* ── «Armado con:»: las reuniones que usó Claude (2026-12-09) ───────────────────────────────────────────────────────── */

describe("subir_documento con reuniones", () => {
  const usadas = (canvasId: string) =>
    prisma.reunionDelDocumentoHtml.findMany({ where: { documentoHtml: { canvasId } }, orderBy: { sessionId: "asc" }, select: { sessionId: true, documentoHtml: { select: { numero: true } } } });

  it("⛔ guarda solo las de la cuenta; una de otra cuenta o que no existe queda fuera, lo dice, y el documento sí se sube", async () => {
    const { ctx, propia, ajena } = await mundo();
    const plantilla = await conPlantilla();
    const r = await SUBIR_DOCUMENTO.leer(ctx, { cuenta: propia.id, plantilla, html: DOCUMENTO, reuniones: [propia.reunion, ajena.reunion, "no-existe", propia.reunion] });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.datos.armadoCon).toEqual({
      reunionesGuardadas: 1,
      reunionesFuera: [ajena.reunion, "no-existe"],
      nota: "2 reuniones no quedaron en «Armado con:» porque no son de esta cuenta, no existen o todavía no ocurrieron. El documento sí se subió.",
    });
    // Nunca dice de quién es la ajena ni su título.
    expect(JSON.stringify(r.datos)).not.toContain("Ajena");
    const id = r.datos.documento as string;
    expect(await usadas(id)).toEqual([{ sessionId: propia.reunion, documentoHtml: { numero: 1 } }]);
    expect(await prisma.reunionDelDocumentoHtml.count({ where: { sessionId: ajena.reunion } })).toBe(0);
  });

  it("⛔ una reunión de la cuenta que todavía no ocurrió no queda (Claude no pudo haberla leído)", async () => {
    const { ctx, propia } = await mundo();
    const plantilla = await conPlantilla();
    const futura = await prisma.firefliesSession.create({ data: { id: `reunion-${++serie}`, title: "Propia | Próxima", date: new Date(Date.now() + 2 * DIA), participants: [], resolvedClientId: propia.id } });
    const r = await SUBIR_DOCUMENTO.leer(ctx, { cuenta: propia.id, plantilla, html: DOCUMENTO, reuniones: [futura.id] });
    expect(r).toMatchObject({ ok: true, datos: { armadoCon: { reunionesGuardadas: 0, reunionesFuera: [futura.id] } } });
    expect(r.ok && r.datos.armadoCon).toMatchObject({ nota: "Una reunión no quedó en «Armado con:» porque no es de esta cuenta, no existe o todavía no ocurrió. El documento sí se subió." });
  });

  it("⛔ el escritor filtra por su cuenta aunque no lo llame la herramienta: la reunión ajena no se guarda", async () => {
    const { cse, propia, ajena } = await mundo();
    const plantilla = (await versionVigente(await conPlantilla()))!;
    const subido = await subirDocumentoHtml({ projectId: propia.proyecto, plantilla, html: DOCUMENTO, reuniones: [ajena.reunion, propia.reunion, "no-existe"], porEmail: cse.email });
    expect(subido?.reuniones).toEqual([propia.reunion]);
    expect(await prisma.reunionDelDocumentoHtml.count({ where: { sessionId: ajena.reunion } })).toBe(0);
    expect(await prisma.reunionDelDocumentoHtml.count({ where: { sessionId: propia.reunion } })).toBe(1);
  });

  it("quedan por versión, y la vista las da con título y fecha; sin reuniones, nada", async () => {
    const { ctx, propia } = await mundo();
    const plantilla = await conPlantilla();
    const r = await SUBIR_DOCUMENTO.leer(ctx, { cuenta: propia.id, plantilla, html: DOCUMENTO, reuniones: [propia.reunion] });
    const id = r.ok ? (r.datos.documento as string) : "";
    const r2 = await SUBIR_DOCUMENTO.leer(ctx, { cuenta: propia.id, plantilla, html: DOCUMENTO.replace("Glosario", "Glosario y siglas"), documento: id });
    expect(r2.ok && r2.datos.armadoCon).toBeFalsy();
    const v1 = await documentoParaVer(id, 1);
    expect(v1?.reuniones).toEqual([{ id: propia.reunion, titulo: "Propia | Seguimiento", en: expect.any(Date) }]);
    expect((await documentoParaVer(id, 2))?.reuniones).toEqual([]);
  });

  it("⛔ al mostrar se vuelve a filtrar: una reunión que después pasó a otra cuenta deja de aparecer", async () => {
    const { ctx, propia, ajena } = await mundo();
    const plantilla = await conPlantilla();
    const r = await SUBIR_DOCUMENTO.leer(ctx, { cuenta: propia.id, plantilla, html: DOCUMENTO, reuniones: [propia.reunion] });
    const id = r.ok ? (r.datos.documento as string) : "";
    expect((await documentoParaVer(id))?.reuniones.map((x) => x.id)).toEqual([propia.reunion]);
    await prisma.firefliesSession.update({ where: { id: propia.reunion }, data: { resolvedClientId: ajena.id } });
    expect((await documentoParaVer(id))?.reuniones).toEqual([]);
  });
});
