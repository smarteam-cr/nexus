/**
 * Integración: `procesos_e_intenciones` y `metodo_de_diagramas` (./diagramas-server.ts) contra la base local de pruebas.
 *
 * Lo que se prueba: qué procesos de una cuenta tienen diagrama (el de hoy, el futuro, los dos o ninguno), que una intención
 * se liga por el resultado del proyecto, que lo de otra cuenta no aparece, y que al subir un documento con un diagrama fuera
 * del método, `subir_documento` lo dice.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
// La dirección de Nexus sale de los encabezados del pedido: en la prueba, una fija (subir_documento la usa).
vi.mock("./direcciones-server", () => ({ direccionesDeLaPantalla: async () => ({ emisor: "http://nexus.test", recurso: "http://nexus.test/api/mcp" }) }));
import { prisma } from "@/lib/db/prisma";
import { pipelineByKey, SENTINEL_SERVICE_TYPE } from "@/lib/projects/kind";
import { contextoDeOperacion } from "@/lib/operaciones/contexto-server";
import { subirVersionDePlantilla } from "@/lib/plantillas/plantillas-server";
import { plantillaArmada } from "@/lib/plantillas/semillas";
import { FORMATO_INDICE, FORMATO_MAPA } from "@/lib/procesos/mapa";
import { METODO_DE_DIAGRAMAS, PROCESOS_E_INTENCIONES } from "./diagramas-server";
import { SUBIR_DOCUMENTO } from "./escrituras-server";
import { DOCUMENTO } from "./documentos-server";
import { PLANTILLAS } from "./plantillas-server";
import { NO_EXISTE } from "./base-server";

const CS = pipelineByKey("customer-success").hubspotPipelineId;
let serie = 0;

async function cuenta(nombre: string, dueno: string) {
  const c = await prisma.client.create({ data: { name: nombre, kind: "CLIENTE" } });
  const p = await prisma.project.create({
    data: { name: `Proyecto de ${nombre}`, clientId: c.id, status: "active", hubspotPipelineId: CS, hubspotServiceId: `hs-${++serie}`, hubspotOwnerEmail: dueno },
  });
  return { id: c.id, proyecto: p.id };
}

/** El mapa de Procesos de la cuenta (Información del cliente › Procesos), con los mapas dados. */
async function conProcesos(clientId: string, mapas: { id: string; nombre: string; estado: string; generadoEn?: string; validadoEn?: string }[], sesiones: { id: string; titulo: string; fecha: string; hechos: number }[] = []) {
  const strategy = await prisma.project.create({ data: { name: "__strategy__", clientId, serviceType: SENTINEL_SERVICE_TYPE } });
  const canvas = await prisma.projectCanvas.create({ data: { projectId: strategy.id, name: "Información del cliente", slug: "client-info" } });
  const seccion = await prisma.canvasSection.create({ data: { canvasId: canvas.id, key: "procesos", label: "Procesos" } });
  for (const [i, m] of mapas.entries()) {
    const vacia = { carriles: [], pasos: [], flechas: [] };
    await prisma.canvasBlock.create({
      data: {
        sectionId: seccion.id,
        blockType: "FLOWCHART",
        content: m.nombre,
        order: i,
        data: {
          formato: FORMATO_MAPA,
          id: m.id,
          nombre: m.nombre,
          area: "ventas",
          queResuelve: "",
          hoy: vacia,
          despues: { ...vacia, seVa: [] },
          cambios: [],
          preguntas: [],
          estado: m.estado,
          generadoEn: m.generadoEn ?? new Date().toISOString(),
          ...(m.validadoEn ? { validadoEn: m.validadoEn, validadoPor: "Alex" } : {}),
        },
      },
    });
  }
  if (sesiones.length) {
    await prisma.canvasBlock.create({
      data: { sectionId: seccion.id, blockType: "CARD", content: "Índice", order: mapas.length, data: { formato: FORMATO_INDICE, resumen: "", porLevantar: [], sesiones, generadoEn: new Date().toISOString() } },
    });
  }
}

async function mundo() {
  const cse = await prisma.teamMember.create({ data: { name: "CSE de prueba", email: `cse${++serie}@smarteamcr.com`, roleEnum: "CSE" } });
  const propia = await cuenta("Colegio Propio", cse.email);
  const ajena = await cuenta("Colegio Ajeno", `otro${++serie}@smarteamcr.com`);
  const p = plantillaArmada("proceso")!;
  await subirVersionDePlantilla({ slug: p.slug, nombre: p.nombre, paraQue: p.paraQue, tipoArtefacto: p.tipoArtefacto, html: p.html, instrucciones: p.instrucciones, porEmail: "csl@smarteamcr.com" });
  return { ctx: contextoDeOperacion(cse), propia, ajena, plantilla: p };
}

describe("procesos_e_intenciones", () => {
  it("dice qué procesos tienen diagrama, ligados por su id, y suma el que solo está en un documento", async () => {
    const { ctx, propia, plantilla } = await mundo();
    await conProcesos(propia.id, [
      { id: "admision-de-un-estudiante-nuevo", nombre: "Admisión de un estudiante nuevo", estado: "validado" },
      { id: "cobro-de-mensualidades", nombre: "Cobro de mensualidades", estado: "borrador" },
    ]);
    // Antes de subir: ninguno tiene diagrama.
    const antes = await PROCESOS_E_INTENCIONES.leer(ctx, { cuenta: propia.id });
    expect(antes.ok).toBe(true);
    if (!antes.ok) return;
    expect((antes.datos.procesos as { falta: string }[]).map((p) => p.falta)).toEqual(["los dos", "los dos"]);
    expect(antes.datos.fuente).toBeTruthy();
    expect(antes.datos.datosAl).toBeTruthy();
    expect(antes.datos.definicion).toContain("data-proceso");

    // El documento de la plantilla, tal cual: trae los dos diagramas de la admisión. Y otro, con solo el de hoy de un
    // proceso que el mapa no tiene (como uno interno).
    const subido = await SUBIR_DOCUMENTO.leer(ctx, { cuenta: propia.id, plantilla: plantilla.slug, html: plantilla.html });
    expect(subido.ok).toBe(true);
    const soloHoy = plantilla.html
      .replace(/data-proceso="admision-de-un-estudiante-nuevo"/g, 'data-proceso="atencion-de-consultas"')
      .replace(/<figure data-diagrama="proceso-futuro"[\s\S]*?<\/figure>/g, "");
    expect((await SUBIR_DOCUMENTO.leer(ctx, { cuenta: propia.id, plantilla: plantilla.slug, html: soloHoy })).ok).toBe(true);

    const despues = await PROCESOS_E_INTENCIONES.leer(ctx, { cuenta: propia.id });
    if (!despues.ok) throw new Error("no leyó");
    const procesos = despues.datos.procesos as { id: string; falta: string | null; diagramaDeHoy: unknown; enElMapaDeNexus: string }[];
    expect(procesos.map((p) => [p.id, p.falta])).toEqual([
      ["admision-de-un-estudiante-nuevo", null],
      ["cobro-de-mensualidades", "los dos"],
      ["atencion-de-consultas", "el futuro"],
    ]);
    expect(procesos[2].enElMapaDeNexus).toContain("solo en un documento");
    expect(despues.datos.resumen).toContain("3 procesos: 1 con los dos diagramas, 1 con uno y 1 sin ninguno");
  });

  it("⛔ la cuenta ajena no existe, y sus documentos no cuentan en la propia", async () => {
    const { ctx, propia, ajena, plantilla } = await mundo();
    expect(await PROCESOS_E_INTENCIONES.leer(ctx, { cuenta: ajena.id })).toEqual({ ok: false, texto: NO_EXISTE });
    // Un documento con diagrama en el proyecto de la ajena, puesto por otro camino: no aparece en la propia.
    const canvas = await prisma.projectCanvas.create({ data: { projectId: ajena.proyecto, name: "Documento ajeno", tipoArtefacto: "claude-document" } });
    await prisma.documentoHtml.create({ data: { canvasId: canvas.id, numero: 1, html: plantilla.html, bytes: plantilla.html.length, subidoPor: "otro@smarteamcr.com" } });
    const r = await PROCESOS_E_INTENCIONES.leer(ctx, { cuenta: propia.id });
    expect(r.ok && r.datos.procesos).toEqual([]);
  });
});

describe("metodo_de_diagramas", () => {
  it("da el método con su versión, su fecha y de dónde sale, sin leer ninguna cuenta", async () => {
    const { ctx } = await mundo();
    const r = await METODO_DE_DIAGRAMAS.leer(ctx, { caso: "proceso-hoy" });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.datos.metodo).toContain("Las marcas de «hoy»");
    expect(r.datos.fuente).toContain("versión");
  });
});

describe("subir_documento con un diagrama fuera del método", () => {
  it("lo sube igual y dice qué no sigue el método", async () => {
    const { ctx, propia, plantilla } = await mundo();
    const sinLigar = plantilla.html.replace(/ data-proceso="admision-de-un-estudiante-nuevo"/g, "");
    const r = await SUBIR_DOCUMENTO.leer(ctx, { cuenta: propia.id, plantilla: plantilla.slug, html: sinLigar });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect((r.datos.metodo as string[]).join(" ")).toContain("no dice de qué proceso es");
  });
});

describe("documento (procesos): de dónde sale y de cuándo es (regla de contexto, 16 dic)", () => {
  it("dice la fuente, la fecha del último cambio de un mapa, qué significa cada estado y qué reuniones se leyeron", async () => {
    const { ctx, propia } = await mundo();
    await conProcesos(
      propia.id,
      [
        { id: "admision", nombre: "Admisión de un estudiante nuevo", estado: "validado", generadoEn: "2026-11-02T15:00:00.000Z", validadoEn: "2026-12-10T15:00:00.000Z" },
        { id: "cobro", nombre: "Cobro de mensualidades", estado: "borrador", generadoEn: "2026-11-02T15:00:00.000Z" },
      ],
      [{ id: "s1", titulo: "Levantamiento de admisiones", fecha: "2026-10-28", hechos: 6 }],
    );
    const r = await DOCUMENTO.leer(ctx, { cuenta: propia.id, tipo: "procesos" });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(String(r.datos.fuente)).toContain("Procesos");
    expect(r.datos.datosAl).toBe("2026-12-10");
    expect(String(r.datos.definicion)).toContain("validado");
    expect(r.datos.reunionesLeidas).toEqual([{ titulo: "Levantamiento de admisiones", fecha: "2026-10-28" }]);

    // Y procesos_e_intenciones dice el último cambio de cada uno.
    const cobertura = await PROCESOS_E_INTENCIONES.leer(ctx, { cuenta: propia.id });
    expect(cobertura.ok && JSON.stringify(cobertura.datos.procesos)).toContain("último cambio del 2026-12-10");
  });
});

describe("plantillas: pedir un proceso trae la plantilla de proceso", () => {
  it("«documentar un proceso» y «mapear el proceso de cobro» traen «Proceso», no la Planificación", async () => {
    const { ctx, plantilla } = await mundo();
    for (const nombre of ["documentar un proceso", "mapear el proceso de cobro"]) {
      const r = await PLANTILLAS.leer(ctx, { nombre });
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      expect(r.datos.plantillasHtml).toEqual([expect.objectContaining({ plantilla: plantilla.slug, versionDel: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) })]);
    }
  });

  it("«arma el Customer 360» y «la vista única del cliente» traen la intención de negocio, sola", async () => {
    const { ctx } = await mundo();
    const i = plantillaArmada("intencion-de-negocio")!;
    await subirVersionDePlantilla({ slug: i.slug, nombre: i.nombre, paraQue: i.paraQue, tipoArtefacto: i.tipoArtefacto, html: i.html, instrucciones: i.instrucciones, porEmail: "csl@smarteamcr.com" });
    for (const nombre of ["arma el Customer 360 de CEMACO", "la vista única del cliente", "una intención de negocio"]) {
      const r = await PLANTILLAS.leer(ctx, { nombre });
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      expect(r.datos.plantillasHtml, nombre).toEqual([expect.objectContaining({ plantilla: "intencion-de-negocio" })]);
      expect(r.datos.plantillas, nombre).toBeUndefined();
    }
  });
});
