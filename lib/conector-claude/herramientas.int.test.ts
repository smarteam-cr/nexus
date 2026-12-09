/**
 * lib/conector-claude/herramientas.int.test.ts — el conector no cruza de cuenta, con filas reales (fase 0 y fase 1,
 * docs/plan-conector-claude.md › 2.7 y 2.8). Correr con la base local: `npx vitest run --project integration <este archivo>`.
 *
 * La frontera: una CSE sin acceso a una cuenta recibe «No existe.» en CADA una de las diez herramientas, y una reunión,
 * un proyecto, una propuesta o una comunicación de otra cuenta tampoco existen dentro de la suya. Leer lo publicado no
 * crea la foto.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { prisma } from "@/lib/db/prisma";
import { pipelineByKey } from "@/lib/projects/kind";
import { contextoDeOperacion } from "@/lib/operaciones/contexto-server";
import { BUSCAR_CUENTA, BUSCAR_EN_REUNIONES, LEER_REUNION, MEMORIA_DE_LA_CUENTA, NO_EXISTE, REUNIONES, VERIFICAR_CITA } from "./herramientas-server";
import { DOCUMENTO, TIPOS_DE_DOCUMENTO } from "./documentos-server";
import { NEGOCIOS_Y_PERSONAS, PREVENTA, TAREAS } from "./cuenta-server";
import { HERRAMIENTAS_DEL_CONECTOR } from "./registro-server";
import { personaDelConector } from "./persona-server";
import { completarCuenta } from "./atajos-server";

const CS = pipelineByKey("customer-success").hubspotPipelineId;
const DIA = 86_400_000;
let serie = 0;

async function cuentaConProyecto(nombre: string, kind: "CLIENTE" | "INTERNO", dueno: string) {
  const c = await prisma.client.create({ data: { name: nombre, kind } });
  const p = await prisma.project.create({
    data: { name: `Proyecto de ${nombre}`, clientId: c.id, status: "active", hubspotPipelineId: CS, hubspotServiceId: `hs-${++serie}`, hubspotOwnerEmail: dueno },
  });
  const s = await prisma.firefliesSession.create({
    data: {
      id: `reunion-${++serie}`,
      title: `${nombre} | Seguimiento`,
      date: new Date(Date.now() - 2 * DIA),
      participants: [dueno, `alguien@${nombre.toLowerCase().replace(/\W/g, "")}.test`],
      organizerEmail: dueno,
      transcript: `Ana de ${nombre}: El presupuesto de ${nombre} es de cien mil dólares para el embudo.\nPedro de Smarteam: ${"Y siguió la conversación. ".repeat(12)}`,
      resolvedClientId: c.id,
    },
  });
  // Los turnos que lee la búsqueda (lib/busqueda): los mismos que dejaría el indexador.
  await prisma.turnoDeReunion.createMany({
    data: [
      { sessionId: s.id, orden: 1, hablante: `Ana de ${nombre}`, texto: `El presupuesto de ${nombre} es de cien mil dólares para el embudo.` },
      { sessionId: s.id, orden: 2, hablante: "Pedro de Smarteam", texto: "Y siguió la conversación." },
    ],
  });
  return { id: c.id, proyecto: p.id, reunion: s.id };
}

/** Una CSE dueña de la cuenta «Propia», y otra cuenta («Ajena») de otro CSE. */
async function mundo() {
  const cse = await prisma.teamMember.create({ data: { name: "CSE de prueba", email: `cse${++serie}@smarteamcr.com`, roleEnum: "CSE" } });
  const propia = await cuentaConProyecto("Propia", "CLIENTE", cse.email);
  const ajena = await cuentaConProyecto("Ajena", "CLIENTE", `otro${++serie}@smarteamcr.com`);
  return { cse, ctx: contextoDeOperacion(cse), propia, ajena };
}

const noExiste = { ok: false, texto: NO_EXISTE };

/** Lo mínimo que pide cada herramienta para leer una cuenta. */
const ENTRADAS: Record<string, (cuenta: string) => Record<string, unknown>> = {
  memoria_de_la_cuenta: (cuenta) => ({ cuenta }),
  reuniones: (cuenta) => ({ cuenta }),
  buscar_en_reuniones: (cuenta) => ({ cuenta, buscar: "presupuesto" }),
  leer_reunion: (cuenta) => ({ cuenta, reunion: "x" }),
  verificar_cita: (cuenta) => ({ cuenta, reunion: "x", cita: "el presupuesto es de cien mil" }),
  documento: (cuenta) => ({ cuenta, tipo: "kickoff" }),
  tareas: (cuenta) => ({ cuenta }),
  preventa: (cuenta) => ({ cuenta }),
  negocios_y_personas: (cuenta) => ({ cuenta }),
  // Las que escriben (fase 3): tampoco guardan nada en la ajena (lib/conector-claude/escrituras.int.test.ts lo mira entero).
  reuniones_al_contexto: (cuenta) => ({ cuenta, documento: "kickoff", reuniones: ["x"] }),
  nota_en_la_cuenta: (cuenta) => ({ cuenta, texto: "Algo." }),
  generar_documento: (cuenta) => ({ cuenta, documento: "kickoff" }),
  subir_documento: (cuenta) => ({ cuenta, plantilla: "diseno-de-integracion", html: "<section data-seccion=\"x\"><h2>X</h2></section>" }),
};

describe("⛔ una CSE sin acceso a una cuenta recibe «No existe.» en cada herramienta", () => {
  it("las dieciséis: todas menos buscar_cuenta, plantillas y leer_plantilla piden una cuenta, y la ajena no existe en ninguna", async () => {
    const { ctx, ajena } = await mundo();
    // buscar_cuenta da solo nombres, y plantillas y leer_plantilla no leen ninguna cuenta: las demás piden una.
    const conCuenta = HERRAMIENTAS_DEL_CONECTOR.filter((h) => h.nombre !== "buscar_cuenta" && h.nombre !== "plantillas" && h.nombre !== "leer_plantilla");
    expect(conCuenta.map((h) => h.nombre).sort()).toEqual(Object.keys(ENTRADAS).sort());
    for (const h of conCuenta) {
      const entrada = h.entrada.parse(ENTRADAS[h.nombre](ajena.id));
      expect(await h.leer(ctx, entrada), h.nombre).toEqual(noExiste);
    }
    for (const tipo of TIPOS_DE_DOCUMENTO) {
      for (const version of ["borrador", "publicado"] as const) {
        expect(await DOCUMENTO.leer(ctx, { cuenta: ajena.id, tipo, version }), `${tipo} ${version}`).toEqual(noExiste);
      }
    }
  });

  it("memoria, reuniones y leer una reunión de la cuenta ajena", async () => {
    const { ctx, ajena } = await mundo();
    expect(await MEMORIA_DE_LA_CUENTA.leer(ctx, { cuenta: ajena.id })).toEqual(noExiste);
    expect(await MEMORIA_DE_LA_CUENTA.leer(ctx, { cuenta: ajena.id, proyecto: ajena.proyecto })).toEqual(noExiste);
    expect(await REUNIONES.leer(ctx, { cuenta: ajena.id })).toEqual(noExiste);
    expect(await LEER_REUNION.leer(ctx, { cuenta: ajena.id, reunion: ajena.reunion })).toEqual(noExiste);
  });

  it("buscar_cuenta no la nombra, ni buscándola por su nombre", async () => {
    const { ctx, propia } = await mundo();
    const todas = await BUSCAR_CUENTA.leer(ctx, {});
    expect(todas.ok && (todas.datos.cuentas as { id: string }[]).map((c) => c.id)).toEqual([propia.id]);
    expect(await BUSCAR_CUENTA.leer(ctx, { texto: "ajena" })).toEqual({ ok: true, datos: { cuentas: [], total: 0, hayMas: false } });
  });

  it("una cuenta que no existe responde lo mismo que una que no ve", async () => {
    const { ctx } = await mundo();
    expect(await REUNIONES.leer(ctx, { cuenta: "no-hay-tal-cuenta" })).toEqual(noExiste);
  });
});

describe("⛔ dentro de su cuenta, lo de otra cuenta tampoco existe", () => {
  it("una reunión o un proyecto de la cuenta ajena, pedidos con el id de la propia", async () => {
    const { ctx, propia, ajena } = await mundo();
    expect(await LEER_REUNION.leer(ctx, { cuenta: propia.id, reunion: ajena.reunion })).toEqual(noExiste);
    expect(await MEMORIA_DE_LA_CUENTA.leer(ctx, { cuenta: propia.id, proyecto: ajena.proyecto })).toEqual(noExiste);
    expect(await VERIFICAR_CITA.leer(ctx, { cuenta: propia.id, reunion: ajena.reunion, cita: "El presupuesto de Ajena es de cien mil dólares" })).toEqual(noExiste);
    expect(await DOCUMENTO.leer(ctx, { cuenta: propia.id, tipo: "kickoff", proyecto: ajena.proyecto })).toEqual(noExiste);
    const bc = await prisma.businessCase.create({ data: { clientId: ajena.id, name: "Propuesta de Ajena", slug: `bc-${++serie}` } });
    // Con Ventas (sin él, la propuesta ni se mira).
    const conVentas = await prisma.teamMember.update({ where: { id: ctx.persona.id }, data: { permissionOverrides: { v: 1, sections: { ventas: { read: true } } } } });
    expect(await DOCUMENTO.leer(contextoDeOperacion(conVentas), { cuenta: propia.id, tipo: "propuesta", propuesta: bc.id })).toEqual(noExiste);
  });

  it("la búsqueda en las reuniones solo trae lo dicho en la propia", async () => {
    const { ctx, propia, ajena } = await mundo();
    const r = await BUSCAR_EN_REUNIONES.leer(ctx, { cuenta: propia.id, buscar: "presupuesto" });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const turnos = r.datos.turnos as { reunion: string; quien: string; dijo: string }[];
    expect(turnos.length).toBeGreaterThan(0);
    expect(turnos.every((t) => t.reunion === propia.reunion)).toBe(true);
    expect(turnos.some((t) => t.reunion === ajena.reunion)).toBe(false);
    expect(turnos[0]).toMatchObject({ quien: "Ana de Propia" });
  });

  it("⛔ la búsqueda no trae una reunión que el resto del conector no reconoce (movida al futuro con su texto viejo)", async () => {
    const { ctx, cse, propia } = await mundo();
    const movida = await prisma.firefliesSession.create({
      data: { id: `movida-${++serie}`, title: "Propia | Movida", date: new Date(Date.now() + 3 * DIA), participants: [cse.email], organizerEmail: cse.email, resolvedClientId: propia.id, transcript: "Beto: hablamos del cronómetro." },
    });
    await prisma.turnoDeReunion.create({ data: { sessionId: movida.id, orden: 1, hablante: "Beto", texto: "Hablamos del cronómetro del proyecto." } });
    const r = await BUSCAR_EN_REUNIONES.leer(ctx, { cuenta: propia.id, buscar: "cronómetro" });
    expect(r.ok && (r.datos.turnos as unknown[]).length).toBe(0);
  });

  it("las reuniones de la propia son solo las suyas", async () => {
    const { ctx, propia } = await mundo();
    const r = await REUNIONES.leer(ctx, { cuenta: propia.id });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect((r.datos.reuniones as { id: string; texto: string }[]).map((x) => [x.id, x.texto])).toEqual([[propia.reunion, "transcripción"]]);
    expect(r.datos.cuenta).toMatchObject({ id: propia.id, nombre: "Propia", tipo: "cartera" });
  });
});

describe("lo suyo sí lo lee", () => {
  it("una reunión por partes, y la memoria con el lector del conector", async () => {
    const { ctx, propia } = await mundo();
    const r = await LEER_REUNION.leer(ctx, { cuenta: propia.id, reunion: propia.reunion });
    expect(r).toMatchObject({ ok: true, datos: { parte: 1, de: 1 } });
    expect(r.ok && String(r.datos.transcripcion).startsWith("Ana de Propia: El presupuesto de Propia")).toBe(true);
    expect(await LEER_REUNION.leer(ctx, { cuenta: propia.id, reunion: propia.reunion, parte: 2 })).toEqual({ ok: false, texto: "Esa reunión tiene 1 parte." });
    const m = await MEMORIA_DE_LA_CUENTA.leer(ctx, { cuenta: propia.id });
    expect(m).toMatchObject({ ok: true, datos: { cuenta: { id: propia.id }, proyectos: [{ id: propia.proyecto }] } });
  });
});

describe("las lecturas nuevas de la fase 1, dentro de la cuenta propia", () => {
  it("verificar_cita: la frase está (sin los «eh»), con quién la dijo; una inventada no", async () => {
    const { ctx, propia } = await mundo();
    const si = await VERIFICAR_CITA.leer(ctx, { cuenta: propia.id, reunion: propia.reunion, cita: "el presupuesto de Propia es de cien mil dólares" });
    expect(si).toMatchObject({ ok: true, datos: { esta: true, quien: "Ana de Propia", donde: "transcripción" } });
    const no = await VERIFICAR_CITA.leer(ctx, { cuenta: propia.id, reunion: propia.reunion, cita: "el presupuesto es de dos millones de euros" });
    expect(no).toMatchObject({ ok: true, datos: { esta: false } });
  });

  it("⛔ documento publicado: sin foto dice que no hay nada publicado, y NO crea la foto", async () => {
    const { ctx, propia } = await mundo();
    const canvas = await prisma.projectCanvas.create({ data: { projectId: propia.proyecto, name: "Kickoff", slug: "kickoff" } });
    const r = await DOCUMENTO.leer(ctx, { cuenta: propia.id, tipo: "kickoff", version: "publicado" });
    expect(r).toMatchObject({ ok: true, datos: { texto: null, nota: "El cliente no ve este documento hoy: no se publicó o se dejó de compartir." } });
    const despues = await prisma.projectCanvas.findUniqueOrThrow({ where: { id: canvas.id }, select: { publishedSnapshot: true, publishedSnapshotAt: true } });
    expect(despues).toEqual({ publishedSnapshot: null, publishedSnapshotAt: null });
  });

  it("documento publicado: lee la foto, sin las secciones que el CSE ocultó", async () => {
    const { ctx, propia } = await mundo();
    const foto = {
      sections: [
        { id: "s1", key: "bienvenida", label: "Bienvenida", order: 0, blocks: [{ id: "b1", blockType: "TEXT", content: "Hola, Propia." }] },
        { id: "s2", key: "equipo", label: "Equipo", order: 1, blocks: [{ id: "b2", blockType: "TEXT", content: "Lo oculto." }] },
      ],
      procesos: [],
    };
    await prisma.projectCanvas.create({ data: { projectId: propia.proyecto, name: "Kickoff", slug: "kickoff", publishedSnapshot: foto, publishedSnapshotAt: new Date() } });
    await prisma.project.update({ where: { id: propia.proyecto }, data: { hiddenKickoffKeys: ["equipo"], kickoffPublishedAt: new Date() } });
    const r = await DOCUMENTO.leer(ctx, { cuenta: propia.id, tipo: "kickoff", version: "publicado" });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(String(r.datos.texto)).toContain("Hola, Propia.");
    expect(String(r.datos.texto)).not.toContain("Lo oculto.");

    // ⛔ «Dejar de compartir» vacía el campo y deja la foto: el cliente ya no lo ve, y Claude tampoco lo da por publicado.
    await prisma.project.update({ where: { id: propia.proyecto }, data: { kickoffPublishedAt: null } });
    const despues = await DOCUMENTO.leer(ctx, { cuenta: propia.id, tipo: "kickoff", version: "publicado" });
    expect(despues).toMatchObject({ ok: true, datos: { texto: null, estado: { publicadoEl: null } } });
  });

  it("⛔ el cronograma publicado: sin publicar no se lee ni se crea la foto; publicado, sí", async () => {
    const { ctx, propia } = await mundo();
    const foto = { exists: true, anchorStartDate: "2026-11-02", phases: [{ id: "f1", name: "Configuración", order: 0, durationWeeks: 2, startWeek: 0, tasks: [{ title: "Crear pipelines", weekIndex: 0, status: "PENDING", party: "SMARTEAM" }] }] };
    const tl = await prisma.projectTimeline.create({ data: { projectId: propia.proyecto, publishedSnapshot: foto } });
    expect(await DOCUMENTO.leer(ctx, { cuenta: propia.id, tipo: "cronograma", version: "publicado" })).toMatchObject({ ok: true, datos: { texto: null } });
    await prisma.project.update({ where: { id: propia.proyecto }, data: { timelinePublishedAt: new Date() } });
    const r = await DOCUMENTO.leer(ctx, { cuenta: propia.id, tipo: "cronograma", version: "publicado" });
    expect(r.ok && String(r.datos.texto)).toContain("Crear pipelines");
    const sinFoto = await prisma.project.create({ data: { name: "Sin foto", clientId: propia.id, status: "active", hubspotPipelineId: CS, hubspotServiceId: `hs-${++serie}`, timelinePublishedAt: new Date() } });
    await DOCUMENTO.leer(ctx, { cuenta: propia.id, tipo: "cronograma", version: "publicado", proyecto: sinFoto.id });
    expect(await prisma.projectTimeline.count({ where: { projectId: sinFoto.id } })).toBe(0);
    expect((await prisma.projectTimeline.findUniqueOrThrow({ where: { id: tl.id } })).publishedSnapshot).toEqual(foto);
  });

  it("⛔ el kickoff publicado no trae una sección oculta por su id (como la oculta el editor)", async () => {
    const { ctx, propia } = await mundo();
    const foto = {
      sections: [
        { id: "sec-a", key: "bienvenida", label: "Bienvenida", order: 0, blocks: [{ id: "b1", blockType: "TEXT", content: "Lo visible." }] },
        { id: "sec-b", key: "notas", label: "Notas", order: 1, blocks: [{ id: "b2", blockType: "TEXT", content: "Lo oculto por id." }] },
      ],
      procesos: [],
    };
    await prisma.projectCanvas.create({ data: { projectId: propia.proyecto, name: "Kickoff", slug: "kickoff", publishedSnapshot: foto, publishedSnapshotAt: new Date() } });
    await prisma.project.update({ where: { id: propia.proyecto }, data: { hiddenKickoffKeys: ["sec-b"], kickoffPublishedAt: new Date() } });
    const r = await DOCUMENTO.leer(ctx, { cuenta: propia.id, tipo: "kickoff", version: "publicado" });
    expect(r.ok && String(r.datos.texto)).toContain("Lo visible.");
    expect(r.ok && String(r.datos.texto)).not.toContain("Lo oculto por id.");
  });

  it("⛔ la planificación publicada: la foto (sin ids), sin las secciones ocultas en el canvas", async () => {
    const { ctx, propia } = await mundo();
    const foto = {
      sections: [
        { key: "objetivos", titleOverride: null, eyebrowOverride: null, blocks: [{ blockType: "TEXT", content: "Los objetivos del plan.", data: null }] },
        { key: "interno", titleOverride: null, eyebrowOverride: null, blocks: [{ blockType: "TEXT", content: "Lo que se ocultó.", data: null }] },
      ],
    };
    await prisma.projectCanvas.create({
      data: { projectId: propia.proyecto, name: "Planificación", slug: "planning", sections: [{ key: "objetivos", label: "Objetivos" }, { key: "interno", label: "Interno", hidden: true }], publishedSnapshot: foto, publishedSnapshotAt: new Date() },
    });
    await prisma.project.update({ where: { id: propia.proyecto }, data: { planificacionPublishedAt: new Date() } });
    const r = await DOCUMENTO.leer(ctx, { cuenta: propia.id, tipo: "planificacion", version: "publicado" });
    expect(r.ok && String(r.datos.texto)).toContain("[Sección: Objetivos]");
    expect(r.ok && String(r.datos.texto)).toContain("Los objetivos del plan.");
    expect(r.ok && String(r.datos.texto)).not.toContain("Lo que se ocultó.");
  });

  it("⛔ una propuesta con el enlace revocado no se da por publicada", async () => {
    const { ctx, cse, propia } = await mundo();
    const conVentas = await prisma.teamMember.update({ where: { id: cse.id }, data: { permissionOverrides: { v: 1, sections: { ventas: { read: true } } } } });
    const bc = await prisma.businessCase.create({ data: { clientId: propia.id, name: "Propuesta", slug: `bc-${++serie}`, publishedAt: new Date(), publishedSnapshot: { sections: [{ key: "inversion", label: "Inversión", blocks: [{ blockType: "TEXT", content: "USD 9.900" }] }] } } });
    const acceso = await prisma.businessCaseExternalAccess.create({ data: { businessCaseId: bc.id, accessToken: "a".repeat(63) + String(serie % 10), passwordHash: "x" } });
    const vigente = await DOCUMENTO.leer(contextoDeOperacion(conVentas), { cuenta: propia.id, tipo: "propuesta", version: "publicado" });
    expect(vigente.ok && String(vigente.datos.texto)).toContain("USD 9.900");
    await prisma.businessCaseExternalAccess.update({ where: { id: acceso.id }, data: { revokedAt: new Date() } });
    expect(await DOCUMENTO.leer(contextoDeOperacion(conVentas), { cuenta: propia.id, tipo: "propuesta", version: "publicado" })).toMatchObject({ ok: true, datos: { texto: null } });
    void ctx;
  });

  it("⛔ un documento interno no tiene versión publicada", async () => {
    const { ctx, propia } = await mundo();
    expect(await DOCUMENTO.leer(ctx, { cuenta: propia.id, tipo: "handoff", version: "publicado" })).toMatchObject({ ok: false, texto: expect.stringContaining("interno") });
  });

  it("⛔ la propuesta solo con Ventas, La escala solo con la preventa", async () => {
    const { ctx, cse, propia } = await mundo();
    const bc = await prisma.businessCase.create({ data: { clientId: propia.id, name: "Propuesta", slug: `bc-${++serie}`, publishedAt: new Date(), publishedSnapshot: { sections: [{ key: "inversion", label: "Inversión", blocks: [{ blockType: "TEXT", content: "USD 9.900" }] }] } } });
    await prisma.businessCaseExternalAccess.create({ data: { businessCaseId: bc.id, accessToken: "b".repeat(63) + String(serie % 10), passwordHash: "x" } });
    expect(await DOCUMENTO.leer(ctx, { cuenta: propia.id, tipo: "propuesta", version: "publicado" })).toEqual({ ok: false, texto: "Tu usuario no ve las propuestas comerciales en Nexus." });
    const conVentas = await prisma.teamMember.update({ where: { id: cse.id }, data: { permissionOverrides: { v: 1, sections: { ventas: { read: true }, preventa: { read: false } } } } });
    const r = await DOCUMENTO.leer(contextoDeOperacion(conVentas), { cuenta: propia.id, tipo: "propuesta", version: "publicado" });
    expect(r.ok && String(r.datos.texto)).toContain("USD 9.900");
    expect(await DOCUMENTO.leer(contextoDeOperacion(conVentas), { cuenta: propia.id, tipo: "la_escala", version: "publicado" })).toEqual({ ok: false, texto: "Tu usuario no ve las preventas en Nexus." });
  });

  it("⛔ los montos de los negocios, solo con Ventas", async () => {
    const { ctx, cse, propia } = await mundo();
    await prisma.negocioAbierto.create({
      data: { hubspotDealId: `deal-${++serie}`, nombre: "Ampliación", pipelineId: "p", etapaId: "e", monto: 12345, moneda: "USD", sincronizadoEn: new Date(), clientId: propia.id },
    });
    const r = await NEGOCIOS_Y_PERSONAS.leer(ctx, { cuenta: propia.id });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const negocios = r.datos.negocios as Record<string, unknown>[];
    expect(negocios.map((n) => n.nombre)).toEqual(["Ampliación"]);
    expect(negocios.every((n) => !("monto" in n))).toBe(true);
    const ventas = await prisma.teamMember.update({ where: { id: cse.id }, data: { permissionOverrides: { v: 1, sections: { ventas: { read: true } } } } });
    const conVentas = await NEGOCIOS_Y_PERSONAS.leer(contextoDeOperacion(ventas), { cuenta: propia.id });
    expect(conVentas.ok && JSON.stringify(conVentas.datos.negocios)).toContain("USD 12");
  });

  it("⛔ la preventa, solo con su permiso; las tareas, de la cuenta", async () => {
    const { ctx, cse, propia } = await mundo();
    const sinPermiso = await prisma.teamMember.update({ where: { id: cse.id }, data: { permissionOverrides: { v: 1, sections: { preventa: { read: false } } } } });
    expect(await PREVENTA.leer(contextoDeOperacion(sinPermiso), { cuenta: propia.id })).toEqual({ ok: false, texto: "Tu usuario no ve las preventas en Nexus." });
    expect(await TAREAS.leer(ctx, { cuenta: propia.id })).toMatchObject({ ok: true, datos: { cuenta: { id: propia.id } } });
  });
});

describe("⛔ lo que no ocurrió no existe, y cada reunión dice su día y su texto como el resto de Nexus", () => {
  it("ni la reunión agendada ni la cancelada sin texto; la cancelada con texto sí, el día es el de Costa Rica", async () => {
    const { ctx, cse, propia } = await mundo();
    const base = { participants: [cse.email, "alguien@propia.test"], organizerEmail: cse.email, resolvedClientId: propia.id };
    const futura = await prisma.firefliesSession.create({ data: { ...base, id: `futura-${++serie}`, title: "Propia | La que viene", date: new Date(Date.now() + 2 * DIA) } });
    const cancelada = await prisma.firefliesSession.create({
      data: { ...base, id: `cancelada-${++serie}`, title: "Propia | Cancelada", date: new Date(Date.now() - 3 * DIA), canceladaEn: new Date(Date.now() - 4 * DIA) },
    });
    const canceladaConTexto = await prisma.firefliesSession.create({
      data: { ...base, id: `cancelada-con-texto-${++serie}`, title: "Propia | Movida", date: new Date(Date.now() - 5 * DIA), canceladaEn: new Date(), transcript: "Sí ocurrió. ".repeat(30) },
    });
    const soloNotas = await prisma.firefliesSession.create({
      data: { ...base, id: `notas-${++serie}`, title: "Propia | Con notas", date: new Date(Date.now() - 6 * DIA), summary: { overview: "Las notas de Gemini de la reunión. ".repeat(20) } },
    });
    // Las 18:30 del lunes 16 nov en Costa Rica son las 00:30 del martes 17 en hora universal.
    const deNoche = await prisma.firefliesSession.create({ data: { ...base, id: `noche-${++serie}`, title: "Propia | De noche", date: new Date("2026-11-17T00:30:00.000Z") } });

    const r = await REUNIONES.leer(ctx, { cuenta: propia.id });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const porId = new Map((r.datos.reuniones as { id: string; dia: string; texto: string }[]).map((x) => [x.id, x]));
    expect(porId.has(futura.id)).toBe(false);
    expect(porId.has(cancelada.id)).toBe(false);
    expect(porId.get(canceladaConTexto.id)?.texto).toBe("transcripción");
    expect(porId.get(soloNotas.id)?.texto).toBe("solo notas");
    expect(porId.get(deNoche.id)).toMatchObject({ dia: "2026-11-16", texto: "nada" });

    expect(await LEER_REUNION.leer(ctx, { cuenta: propia.id, reunion: futura.id })).toEqual(noExiste);
    expect(await LEER_REUNION.leer(ctx, { cuenta: propia.id, reunion: cancelada.id })).toEqual(noExiste);
  });
});

describe("⛔ las empresas de Smarteam no se leen por el conector", () => {
  it("aunque todos las vean en Tareas", async () => {
    const { ctx, cse } = await mundo();
    const casa = await cuentaConProyecto("Smarteam", "INTERNO", cse.email);
    expect(await REUNIONES.leer(ctx, { cuenta: casa.id })).toEqual(noExiste);
    expect(await BUSCAR_CUENTA.leer(ctx, { texto: "smarteam" })).toEqual({ ok: true, datos: { cuentas: [], total: 0, hayMas: false } });
  });
});

describe("⛔ quién puede usar el conector", () => {
  it("un interno activo sí; uno desactivado, uno externo o un correo sin usuario no", async () => {
    const { cse } = await mundo();
    await prisma.appUser.create({ data: { authUserId: `auth-${++serie}`, email: cse.email, kind: "INTERNAL", teamMemberId: cse.id } });
    expect((await personaDelConector({ email: cse.email.toUpperCase() }))?.teamMember.id).toBe(cse.id);

    const ido = await prisma.teamMember.create({ data: { name: "Ya no está", email: `ido${++serie}@smarteamcr.com`, roleEnum: "CSE", deactivatedAt: new Date() } });
    await prisma.appUser.create({ data: { authUserId: `auth-${++serie}`, email: ido.email, kind: "INTERNAL", teamMemberId: ido.id } });
    expect(await personaDelConector({ email: ido.email })).toBeNull();

    const cliente = await prisma.client.create({ data: { name: "Un cliente", kind: "CLIENTE" } });
    await prisma.appUser.create({ data: { authUserId: `auth-${++serie}`, email: "persona@cliente.test", kind: "EXTERNAL", clientId: cliente.id } });
    expect(await personaDelConector({ email: "persona@cliente.test" })).toBeNull();
    expect(await personaDelConector({ email: "nadie@smarteamcr.com" })).toBeNull();
  });
});

/* ── El completado de la cuenta en los atajos (2026-12-09) ──────────────────────────────────────────────────────────── */

describe("⛔ el completado de la cuenta en los atajos", () => {
  it("da solo las cuentas que ve quien llama: la propia sí; la ajena y las de Smarteam, no", async () => {
    const { ctx, cse } = await mundo();
    await cuentaConProyecto("Propia de Smarteam", "INTERNO", cse.email);
    const r = await completarCuenta(ctx, "propia");
    expect(r.values).toEqual(["Propia"]);
    // Con algo que también está en el nombre de la ajena, la ajena tampoco aparece.
    const todas = await completarCuenta(ctx, "a");
    expect(todas.values).toContain("Propia");
    expect(todas.values).not.toContain("Ajena");
    expect(todas.values).not.toContain("Propia de Smarteam");
  });

  it("es la misma lista que buscar_cuenta", async () => {
    const { ctx } = await mundo();
    const busca = await BUSCAR_CUENTA.leer(ctx, { texto: "a" });
    const nombres = busca.ok ? (busca.datos.cuentas as { nombre: string }[]).map((c) => c.nombre) : [];
    expect((await completarCuenta(ctx, "a")).values).toEqual(nombres);
  });
});
