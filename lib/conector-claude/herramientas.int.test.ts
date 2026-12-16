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
import { BUSCAR_CUENTA, BUSCAR_EN_REUNIONES, LEER_REUNION, MEMORIA_DE_LA_CUENTA, NO_EXISTE, NOTAS_DE_REUNIONES, REUNIONES, VERIFICAR_CITA } from "./herramientas-server";
import { ESTADO_DEL_PROYECTO } from "./proyecto-server";
import { DOCUMENTO, TIPOS_DE_DOCUMENTO } from "./documentos-server";
import { NEGOCIOS_Y_PERSONAS, PREVENTA, TAREAS } from "./cuenta-server";
import { HERRAMIENTAS_DEL_CONECTOR } from "./registro-server";
import { personaDelConector } from "./persona-server";
import { completarCuenta } from "./atajos-server";
import { diaDeCostaRica } from "@/lib/notas/reglas";
import { quienEstuvoEn, quienEstuvoEnLasReunionesDe } from "@/lib/sessions/quien-estuvo-server";
import { asistentesParaClaude } from "./reuniones";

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
  estado_del_proyecto: (cuenta) => ({ cuenta }),
  reuniones: (cuenta) => ({ cuenta }),
  notas_de_reuniones: (cuenta) => ({ cuenta }),
  buscar_en_reuniones: (cuenta) => ({ cuenta, buscar: "presupuesto" }),
  leer_reunion: (cuenta) => ({ cuenta, reunion: "x" }),
  verificar_cita: (cuenta) => ({ cuenta, reunion: "x", cita: "el presupuesto es de cien mil" }),
  documento: (cuenta) => ({ cuenta, tipo: "kickoff" }),
  procesos_e_intenciones: (cuenta) => ({ cuenta }),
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
  it("las veinte: todas menos buscar_cuenta, plantillas, leer_plantilla y metodo_de_diagramas piden una cuenta, y la ajena no existe en ninguna", async () => {
    const { ctx, ajena } = await mundo();
    // buscar_cuenta da solo nombres, y plantillas, leer_plantilla y metodo_de_diagramas no leen ninguna cuenta: las demás piden una. Las de
    // Finanzas tampoco: leen la cartera de cobro con el permiso de su pantalla (./finanzas-guarda.test.ts).
    const conCuenta = HERRAMIENTAS_DEL_CONECTOR.filter(
      (h) =>
        h.nombre !== "buscar_cuenta" && h.nombre !== "plantillas" && h.nombre !== "leer_plantilla" && h.nombre !== "metodo_de_diagramas" && !h.nombre.startsWith("finanzas_"),
    );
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

/**
 * La cuenta «Propia» con dos proyectos y reuniones de cada clase, y vínculos y contactos cruzados con la «Ajena» que NO se
 * pueden colar: una reunión de la Ajena vinculada a un proyecto de la Propia, una de la Propia vinculada al proyecto de la
 * Ajena, y un contacto de HubSpot de la Ajena con el correo de alguien que estuvo en una reunión de la Propia.
 */
async function conReuniones() {
  const m = await mundo();
  const { cse, propia, ajena } = m;
  await prisma.sessionCategory.create({ data: { name: `Interna ${++serie}`, slug: `interna-${serie}`, kind: "internal", domains: ["smarteamcr.com"] } });
  await prisma.client.update({ where: { id: propia.id }, data: { emailDomains: ["propia.test"] } });
  const segundo = await prisma.project.create({
    data: { name: "Segundo de Propia ", clientId: propia.id, status: "active", hubspotPipelineId: CS, hubspotServiceId: `hs-${++serie}`, hubspotOwnerEmail: cse.email },
  });
  const base = { organizerEmail: cse.email, resolvedClientId: propia.id };
  const hace = (dias: number) => new Date(Date.now() - dias * DIA);
  const conMinuta = await prisma.firefliesSession.create({
    data: {
      ...base,
      id: `con-minuta-${++serie}`,
      title: "Propia | ",
      date: hace(3),
      participants: [cse.email, "ana@propia.test", "tomas@integrador.test"],
      minute: { create: { summary: "Se revisó la integración con el ERP. Quedó pendiente la llave de las facturas." } },
    },
  });
  const conNotas = await prisma.firefliesSession.create({
    data: {
      ...base,
      id: `con-notas-${++serie}`,
      title: "Propia | Data Hub",
      date: hace(10),
      participants: [cse.email, "ana@propia.test"],
      summary: { overview: "Propia | Data Hub\nInvitado    \nArchivos adjuntos \n\nResumen\nRevisión de la carga de facturas\u000b\u000bCarga\u000bSe cargaron las facturas." },
    },
  });
  const interna = await prisma.firefliesSession.create({
    data: { ...base, id: `interna-${++serie}`, title: "Propia | Preparación", date: hace(20), participants: [cse.email, `otra${serie}@smarteamcr.com`] },
  });
  const vinculadaAfuera = await prisma.firefliesSession.create({
    data: { ...base, id: `vinculada-afuera-${++serie}`, title: "Propia | Otra", date: hace(4), participants: [cse.email, "ana@propia.test"] },
  });
  await prisma.sessionProject.createMany({
    data: [
      { sessionId: conMinuta.id, projectId: propia.proyecto },
      { sessionId: conMinuta.id, projectId: segundo.id },
      { sessionId: conNotas.id, projectId: propia.proyecto },
      // ⛔ Cruzados: la reunión de la Ajena en un proyecto de la Propia, y una de la Propia en el proyecto de la Ajena.
      { sessionId: ajena.reunion, projectId: propia.proyecto },
      { sessionId: vinculadaAfuera.id, projectId: ajena.proyecto },
    ],
  });
  await prisma.contactoDeHubspot.createMany({
    data: [
      { clientId: propia.id, hubspotId: `c-${++serie}`, nombre: "Ana Propia", email: "ana@propia.test", cargo: "Gerente" },
      // ⛔ El mismo correo de alguien que estuvo en una reunión de la Propia, como contacto de la Ajena: su nombre no se usa.
      { clientId: ajena.id, hubspotId: `c-${++serie}`, nombre: "Nombre de la Ajena", email: "tomas@integrador.test" },
    ],
  });
  return { ...m, segundo: segundo.id, conMinuta: conMinuta.id, conNotas: conNotas.id, interna: interna.id, vinculadaAfuera: vinculadaAfuera.id, hace };
}

type ReunionParaClaude = { id: string; proyecto: string; deQueTrato?: string; sala: string; asistentes: Record<string, unknown> };
const idsDe = (r: Awaited<ReturnType<typeof REUNIONES.leer>>) => (r.ok ? (r.datos.reuniones as ReunionParaClaude[]).map((x) => x.id) : r.texto);

describe("reuniones: de qué proyecto es, de qué trató, quién es quién y los filtros (10 dic)", () => {
  it("⛔ cada reunión dice su proyecto (o «de la cuenta») sin traer nada de otra cuenta", async () => {
    const w = await conReuniones();
    const r = await REUNIONES.leer(w.ctx, { cuenta: w.propia.id });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.datos.proyectos).toEqual([
      { id: w.segundo, nombre: "Segundo de Propia" },
      { id: w.propia.proyecto, nombre: "Proyecto de Propia" },
    ]);
    expect(r.datos.total).toBe(5);
    const porId = new Map((r.datos.reuniones as ReunionParaClaude[]).map((x) => [x.id, x]));
    expect([...porId.keys()]).toEqual([w.propia.reunion, w.conMinuta, w.vinculadaAfuera, w.conNotas, w.interna]);
    expect(porId.get(w.conMinuta)?.proyecto).toBe("Segundo de Propia y Proyecto de Propia");
    expect(porId.get(w.conNotas)?.proyecto).toBe("Proyecto de Propia");
    expect(porId.get(w.interna)?.proyecto).toBe("de la cuenta");
    // ⛔ Vinculada al proyecto de la Ajena: para la Propia es «de la cuenta», nunca el nombre del proyecto ajeno.
    expect(porId.get(w.vinculadaAfuera)?.proyecto).toBe("de la cuenta");
    // ⛔ Nada de la Ajena: ni su reunión vinculada a un proyecto de la Propia, ni su proyecto, ni su contacto.
    expect(JSON.stringify(r.datos)).not.toContain("Ajena");
    expect(JSON.stringify(r.datos)).not.toContain(w.ajena.reunion);
  });

  it("de qué trató, de lo guardado; y quién es quién, con los dominios y los contactos de ESTA cuenta", async () => {
    const w = await conReuniones();
    const r = await REUNIONES.leer(w.ctx, { cuenta: w.propia.id });
    if (!r.ok) throw new Error(r.texto);
    const porId = new Map((r.datos.reuniones as ReunionParaClaude[]).map((x) => [x.id, x]));
    expect(porId.get(w.conMinuta)?.deQueTrato).toBe("Se revisó la integración con el ERP.");
    expect(porId.get(w.conNotas)?.deQueTrato).toBe("Revisión de la carga de facturas");
    // Sin minuta ni notas, no va (no se llama a la IA para inventarlo).
    expect(porId.get(w.interna)).not.toHaveProperty("deQueTrato");
    expect(porId.get(w.conMinuta)?.asistentes).toEqual({
      resumen: "3 invitados · 1 del cliente",
      smarteam: ["CSE de prueba"],
      cliente: ["Ana Propia (Gerente)"],
      otros: ["tomas@integrador.test"],
    });
    expect(porId.get(w.interna)).toMatchObject({ sala: "puertas adentro", asistentes: { smarteam: ["CSE de prueba", expect.stringContaining("@smarteamcr.com")] } });
    expect(porId.get(w.conMinuta)?.sala).toBe("con el cliente");
  });

  it("filtra por proyecto, por sala y por días; un proyecto de otra cuenta no existe", async () => {
    const w = await conReuniones();
    const leer = (filtros: Record<string, unknown>) => REUNIONES.leer(w.ctx, { cuenta: w.propia.id, ...filtros });
    // ⛔ La reunión de la Ajena vinculada a este proyecto no entra.
    expect(idsDe(await leer({ proyecto: w.propia.proyecto }))).toEqual([w.conMinuta, w.conNotas]);
    expect(idsDe(await leer({ proyecto: w.segundo }))).toEqual([w.conMinuta]);
    expect(await leer({ proyecto: w.ajena.proyecto })).toEqual(noExiste);
    expect(idsDe(await leer({ sala: "puertas adentro" }))).toEqual([w.interna]);
    expect(idsDe(await leer({ sala: "con el cliente" }))).toEqual([w.propia.reunion, w.conMinuta, w.vinculadaAfuera, w.conNotas]);
    const desde = diaDeCostaRica(w.hace(4));
    const hasta = diaDeCostaRica(w.hace(3));
    const enRango = await leer({ desde, hasta });
    expect(idsDe(enRango)).toEqual([w.conMinuta, w.vinculadaAfuera]);
    expect(enRango.ok && enRango.datos.total).toBe(2);
    expect(await leer({ desde: hasta, hasta: desde })).toMatchObject({ ok: false });
  });

  it("su descripción le pide a Claude preguntar qué reuniones usar antes de llenar una plantilla", () => {
    expect(REUNIONES.descripcion).toContain("¿Uso estas o eliges otras?");
  });

  it("una reunión de un proyecto que terminó dice su proyecto con «(cerrado)», y se puede filtrar por él (revisión del 10 dic)", async () => {
    const w = await conReuniones();
    const cerrado = await prisma.project.create({
      data: {
        name: "Venta vieja",
        clientId: w.propia.id,
        status: "inactive",
        hubspotPipelineId: CS,
        hubspotPipelineStageId: pipelineByKey("customer-success").closedStageIds[0],
        hubspotServiceId: `hs-${++serie}`,
        hubspotOwnerEmail: w.cse.email,
        createdAt: w.hace(400),
      },
    });
    const vieja = await prisma.firefliesSession.create({
      data: { id: `vieja-${++serie}`, title: "Propia | Kickoff viejo", date: w.hace(300), participants: [w.cse.email, "ana@propia.test"], organizerEmail: w.cse.email, resolvedClientId: w.propia.id },
    });
    await prisma.sessionProject.create({ data: { sessionId: vieja.id, projectId: cerrado.id } });
    const r = await REUNIONES.leer(w.ctx, { cuenta: w.propia.id });
    if (!r.ok) throw new Error(r.texto);
    expect((r.datos.proyectos as unknown[]).at(-1)).toEqual({ id: cerrado.id, nombre: "Venta vieja", cerrado: true });
    expect((r.datos.reuniones as ReunionParaClaude[]).find((x) => x.id === vieja.id)?.proyecto).toBe("Venta vieja (cerrado)");
    expect(idsDe(await REUNIONES.leer(w.ctx, { cuenta: w.propia.id, proyecto: cerrado.id }))).toEqual([vieja.id]);
  });

  it("⛔ los proyectos que la ficha no muestra no salen: el contenedor, uno apagado que no terminó y uno sin sincronizar", async () => {
    const w = await conReuniones();
    await prisma.client.update({ where: { id: w.propia.id }, data: { hubspotCompanyId: `co-${++serie}` } });
    const base = { clientId: w.propia.id, hubspotOwnerEmail: w.cse.email };
    const contenedor = await prisma.project.create({ data: { ...base, name: "Información del cliente", status: "active", serviceType: "__strategy__" } });
    const fantasma = await prisma.project.create({
      data: { ...base, name: "Fantasma", status: "inactive", hubspotPipelineId: CS, hubspotPipelineStageId: "etapa-abierta", hubspotServiceId: `hs-${++serie}` },
    });
    const sinSincronizar = await prisma.project.create({ data: { ...base, name: "Proyecto 123", status: "active", hubspotPipelineId: CS } });
    const reunionDe: Record<string, string> = {};
    for (const p of [contenedor, fantasma, sinSincronizar]) {
      const s = await prisma.firefliesSession.create({
        data: { id: `de-${p.id}`, title: `Propia | ${p.name}`, date: w.hace(7), participants: [w.cse.email, "ana@propia.test"], organizerEmail: w.cse.email, resolvedClientId: w.propia.id },
      });
      await prisma.sessionProject.create({ data: { sessionId: s.id, projectId: p.id } });
      reunionDe[p.id] = s.id;
    }
    const r = await REUNIONES.leer(w.ctx, { cuenta: w.propia.id });
    if (!r.ok) throw new Error(r.texto);
    expect((r.datos.proyectos as { id: string }[]).map((p) => p.id)).toEqual([w.segundo, w.propia.proyecto]);
    const porId = new Map((r.datos.reuniones as ReunionParaClaude[]).map((x) => [x.id, x]));
    for (const p of [contenedor, fantasma, sinSincronizar]) {
      expect(porId.get(reunionDe[p.id])?.proyecto).toBe("de la cuenta");
      expect(await REUNIONES.leer(w.ctx, { cuenta: w.propia.id, proyecto: p.id })).toEqual(noExiste);
    }
  });

  it("⛔ cada reunión dice SU asistencia de Meet, igual que la ficha de la reunión", async () => {
    const w = await conReuniones();
    const base = { organizerEmail: w.cse.email, resolvedClientId: w.propia.id, estadoDeConferencia: "OCURRIO" as const };
    const entro = await prisma.firefliesSession.create({ data: { ...base, id: `entro-${++serie}`, title: "Propia | Entró", date: w.hace(5), participants: [w.cse.email, "ana@propia.test"] } });
    const noEntro = await prisma.firefliesSession.create({ data: { ...base, id: `no-entro-${++serie}`, title: "Propia | No entró", date: w.hace(6), participants: [w.cse.email, "ana@propia.test"] } });
    const fila = (sessionId: string, correo: string, adentro: boolean) => ({
      sessionId,
      correo,
      esDelEquipo: correo === w.cse.email,
      respuesta: "ACEPTO" as const,
      entro: adentro ? w.hace(5) : null,
      minutos: adentro ? 30 : null,
    });
    await prisma.participanteDeReunion.createMany({
      data: [fila(entro.id, w.cse.email, true), fila(entro.id, "ana@propia.test", true), fila(noEntro.id, w.cse.email, true), fila(noEntro.id, "ana@propia.test", false)],
    });
    const r = await REUNIONES.leer(w.ctx, { cuenta: w.propia.id });
    if (!r.ok) throw new Error(r.texto);
    const porId = new Map((r.datos.reuniones as ReunionParaClaude[]).map((x) => [x.id, x]));
    expect(porId.get(entro.id)?.asistentes).toMatchObject({ cliente: ["Ana Propia (Gerente)"] });
    expect(porId.get(noEntro.id)?.asistentes).toMatchObject({ cliente: ["Ana Propia (Gerente), no entró"] });
    for (const id of [entro.id, noEntro.id, w.conMinuta, w.interna]) {
      const ficha = await quienEstuvoEn(id);
      expect(porId.get(id)?.asistentes).toEqual(asistentesParaClaude(ficha!));
    }
  });

  it("quien entró a Meet sin correo con el nombre de un invitado cuenta como él: no sale dos veces (Cemaco, 11 dic)", async () => {
    const w = await conReuniones();
    const s = await prisma.firefliesSession.create({
      data: { id: `data-hub-${++serie}`, title: "Propia | Data Hub", date: w.hace(5), participants: [w.cse.email, "ana@propia.test"], organizerEmail: w.cse.email, resolvedClientId: w.propia.id, estadoDeConferencia: "OCURRIO" },
    });
    await prisma.participanteDeReunion.createMany({
      data: [
        { sessionId: s.id, correo: w.cse.email, esDelEquipo: true, respuesta: "ACEPTO", entro: w.hace(5), minutos: 45 },
        { sessionId: s.id, correo: "ana@propia.test", respuesta: "ACEPTO" },
        { sessionId: s.id, correo: `meet:users/${++serie}`, entro: w.hace(5), minutos: 40, nombre: "ana propia" },
      ],
    });
    const r = await REUNIONES.leer(w.ctx, { cuenta: w.propia.id });
    if (!r.ok) throw new Error(r.texto);
    expect((r.datos.reuniones as ReunionParaClaude[]).find((x) => x.id === s.id)?.asistentes).toEqual({
      resumen: "Estuvieron 2 de 2 · 1 del cliente",
      smarteam: ["CSE de prueba"],
      cliente: ["Ana Propia (Gerente)"],
    });
  });

  it("⛔ sin dominio registrado, una reunión no toma los contactos de otra de la misma página", async () => {
    const { ctx, cse, propia } = await mundo();
    await prisma.contactoDeHubspot.create({ data: { clientId: propia.id, hubspotId: `c-${++serie}`, nombre: "Ana Propia", email: "ana@propia.test" } });
    const base = { organizerEmail: cse.email, resolvedClientId: propia.id };
    const conContacto = await prisma.firefliesSession.create({ data: { ...base, id: `con-contacto-${++serie}`, title: "Propia | A", date: new Date(Date.now() - 3 * DIA), participants: [cse.email, "ana@propia.test"] } });
    const sinContacto = await prisma.firefliesSession.create({ data: { ...base, id: `sin-contacto-${++serie}`, title: "Propia | B", date: new Date(Date.now() - 4 * DIA), participants: [cse.email, "pedro@propia.test"] } });
    const r = await REUNIONES.leer(ctx, { cuenta: propia.id });
    if (!r.ok) throw new Error(r.texto);
    const porId = new Map((r.datos.reuniones as ReunionParaClaude[]).map((x) => [x.id, x]));
    expect(String(porId.get(sinContacto.id)?.asistentes.resumen)).not.toContain("nadie del cliente");
    for (const id of [conContacto.id, sinContacto.id]) expect(porId.get(id)?.asistentes).toEqual(asistentesParaClaude((await quienEstuvoEn(id))!));
  });

  it("⛔ «Quién estuvo» por página no responde por una reunión de otra cuenta, aunque se la pidan", async () => {
    const { propia, ajena } = await mundo();
    const mapa = await quienEstuvoEnLasReunionesDe(propia.id, [propia.reunion, ajena.reunion]);
    expect([...mapa.keys()]).toEqual([propia.reunion]);
  });

  it("pagina de a 20 con la sala filtrada antes de cortar: ninguna se repite ni se pierde, y el total cuadra", async () => {
    const w = await conReuniones();
    const nuevas: { id: string; interna: boolean }[] = [];
    for (let i = 0; i < 25; i++) {
      const interna = i % 5 === 0;
      const s = await prisma.firefliesSession.create({
        data: {
          id: `serie-${++serie}`,
          title: `Propia | Semanal ${i}`,
          date: w.hace(30 + i),
          participants: [w.cse.email, interna ? `otra${serie}@smarteamcr.com` : "ana@propia.test"],
          organizerEmail: w.cse.email,
          resolvedClientId: w.propia.id,
        },
      });
      nuevas.push({ id: s.id, interna });
    }
    const leer = (filtros: Record<string, unknown>) => REUNIONES.leer(w.ctx, { cuenta: w.propia.id, ...filtros });
    // Con el cliente: las 4 de conReuniones y las 20 de la serie que no son internas.
    const conCliente = [w.propia.reunion, w.conMinuta, w.vinculadaAfuera, w.conNotas, ...nuevas.filter((n) => !n.interna).map((n) => n.id)];
    const p1 = await leer({ sala: "con el cliente" });
    const p2 = await leer({ sala: "con el cliente", saltar: 20 });
    expect(p1).toMatchObject({ ok: true, datos: { total: 24, hayMas: true, siguienteSaltar: 20 } });
    expect(p2).toMatchObject({ ok: true, datos: { total: 24, hayMas: false } });
    expect([...(idsDe(p1) as string[]), ...(idsDe(p2) as string[])]).toEqual(conCliente);
    // Sin sala, la base pagina: 30 en total.
    const t1 = await leer({});
    const t2 = await leer({ saltar: 20 });
    expect(t1).toMatchObject({ ok: true, datos: { total: 30, hayMas: true } });
    expect(new Set([...(idsDe(t1) as string[]), ...(idsDe(t2) as string[])]).size).toBe(30);
  });

  it("un día que no existe no se acepta (Claude lo puede corregir)", () => {
    expect(REUNIONES.entrada.safeParse({ cuenta: "x", desde: "2026-02-30" }).success).toBe(false);
    expect(REUNIONES.entrada.safeParse({ cuenta: "x", hasta: "2026-13-01" }).success).toBe(false);
    expect(REUNIONES.entrada.safeParse({ cuenta: "x", desde: "2026-02-28", hasta: "2026-12-31" }).success).toBe(true);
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

/* ── Lo nuevo del 11 dic: las notas de varias reuniones, el estado del proyecto, la cuenta por su nombre y el segundo
   intento de la búsqueda. Cada una, con la frontera entre cuentas. ───────────────────────────────────────────────── */

const herramienta = (nombre: string) => HERRAMIENTAS_DEL_CONECTOR.find((h) => h.nombre === nombre)!;
/** Como la llama la ruta: con el esquema (y la cuenta por su nombre, que se aplica en el registro). */
const llamar = (nombre: string, ctx: ReturnType<typeof contextoDeOperacion>, entrada: Record<string, unknown>) => herramienta(nombre).leer(ctx, herramienta(nombre).entrada.parse(entrada));

/** Una reunión con notas (el resumen de Gemini), de la cuenta y el proyecto que se diga. */
async function reunionConNotas(clientId: string, dueno: string, marca: string, diasAtras = 1) {
  return prisma.firefliesSession.create({
    data: {
      id: `notas-${++serie}`,
      title: `Reunión ${marca}`,
      date: new Date(Date.now() - diasAtras * DIA),
      participants: [dueno, `cliente@${marca.toLowerCase()}.test`],
      organizerEmail: dueno,
      summary: { overview: `Resumen\nSe acordó ${marca}: entregar el tablero el viernes.` },
      resolvedClientId: clientId,
    },
  });
}

describe("⛔ notas_de_reuniones: solo las notas de la propia", () => {
  it("por defecto, las de la propia con notas; ninguna palabra de la ajena", async () => {
    const { ctx, cse, propia, ajena } = await mundo();
    const mia = await reunionConNotas(propia.id, cse.email, "PROPIAX");
    await reunionConNotas(ajena.id, "otro@smarteamcr.com", "AJENAX");
    const r = await NOTAS_DE_REUNIONES.leer(ctx, { cuenta: propia.id });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect((r.datos.reuniones as { id: string; notas: string }[]).map((x) => x.id)).toEqual([mia.id]);
    expect(JSON.stringify(r.datos)).toContain("Se acordó PROPIAX");
    expect(JSON.stringify(r.datos)).not.toContain("AJENAX");
  });

  it("⛔ pedida por id, una reunión de la ajena no se lee: se nombra solo por su id, sin título ni notas", async () => {
    const { ctx, cse, propia, ajena } = await mundo();
    const mia = await reunionConNotas(propia.id, cse.email, "PROPIAY");
    const suya = await reunionConNotas(ajena.id, "otro@smarteamcr.com", "AJENAY");
    const r = await NOTAS_DE_REUNIONES.leer(ctx, { cuenta: propia.id, reuniones: [mia.id, suya.id, propia.reunion] });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect((r.datos.reuniones as { id: string }[]).map((x) => x.id)).toEqual([mia.id]);
    expect(r.datos.noSonDeEstaCuenta).toEqual([suya.id]);
    // La propia sin notas (solo transcripción) se dice como tal.
    expect((r.datos.sinNotas as { id: string }[]).map((x) => x.id)).toEqual([propia.reunion]);
    expect(JSON.stringify(r.datos)).not.toContain("AJENAY");
  });

  it("filtra por proyecto, por días y por cuántas; una pedida de la cuenta fuera del filtro no se dice ajena", async () => {
    const { ctx, cse, propia } = await mundo();
    const otro = await prisma.project.create({
      data: { name: "Otro proyecto", clientId: propia.id, status: "active", hubspotPipelineId: CS, hubspotServiceId: `hs-${++serie}`, hubspotOwnerEmail: cse.email },
    });
    const delPrimero = await reunionConNotas(propia.id, cse.email, "PRIMERO", 3);
    const delOtro = await reunionConNotas(propia.id, cse.email, "OTRO", 2);
    const vieja = await reunionConNotas(propia.id, cse.email, "VIEJA", 40);
    await prisma.sessionProject.createMany({ data: [{ sessionId: delPrimero.id, projectId: propia.proyecto }, { sessionId: delOtro.id, projectId: otro.id }, { sessionId: vieja.id, projectId: propia.proyecto }] });
    const ids = (r: Awaited<ReturnType<typeof NOTAS_DE_REUNIONES.leer>>) => (r.ok ? (r.datos.reuniones as { id: string }[]).map((x) => x.id) : null);
    const delProyecto = await NOTAS_DE_REUNIONES.leer(ctx, { cuenta: propia.id, proyecto: otro.id });
    expect(ids(delProyecto)).toEqual([delOtro.id]);
    const desde = diaDeCostaRica(new Date(Date.now() - 10 * DIA));
    expect(ids(await NOTAS_DE_REUNIONES.leer(ctx, { cuenta: propia.id, desde }))).toEqual([delOtro.id, delPrimero.id]);
    expect(ids(await NOTAS_DE_REUNIONES.leer(ctx, { cuenta: propia.id, hasta: desde }))).toEqual([vieja.id]);
    expect(ids(await NOTAS_DE_REUNIONES.leer(ctx, { cuenta: propia.id, cuantas: 1 }))).toEqual([delOtro.id]);
    const pedida = await NOTAS_DE_REUNIONES.leer(ctx, { cuenta: propia.id, proyecto: otro.id, reuniones: [delOtro.id, delPrimero.id] });
    expect(pedida).toMatchObject({ ok: true, datos: { fueraDelFiltro: [delPrimero.id] } });
    expect(pedida.ok && pedida.datos.noSonDeEstaCuenta).toBeFalsy();
  });

  it("⛔ la cuenta ajena, o un proyecto de la ajena dentro de la propia, no existen", async () => {
    const { ctx, propia, ajena } = await mundo();
    expect(await NOTAS_DE_REUNIONES.leer(ctx, { cuenta: ajena.id })).toEqual(noExiste);
    expect(await NOTAS_DE_REUNIONES.leer(ctx, { cuenta: propia.id, proyecto: ajena.proyecto })).toEqual(noExiste);
  });
});

describe("⛔ estado_del_proyecto: solo los proyectos de la propia", () => {
  it("la vista de la cuenta lista solo sus proyectos, con su última reunión", async () => {
    const { ctx, cse, propia, ajena } = await mundo();
    const ultima = await reunionConNotas(propia.id, cse.email, "PROPIAZ");
    await reunionConNotas(ajena.id, "otro@smarteamcr.com", "AJENAZ", 0);
    const r = await ESTADO_DEL_PROYECTO.leer(ctx, { cuenta: propia.id });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect((r.datos.proyectos as { id: string }[]).map((p) => p.id)).toEqual([propia.proyecto]);
    expect(String(r.datos.ultimaReunionDeLaCuenta)).toContain(ultima.id);
    expect(JSON.stringify(r.datos)).not.toMatch(/AJENAZ|Proyecto de Ajena/);
  });

  it("el detalle de un proyecto trae lo vendido y sus documentos", async () => {
    const { ctx, propia } = await mundo();
    await prisma.projectTimeline.create({ data: { projectId: propia.proyecto, duracionVendidaSemanas: 6, horasVendidas: 40 } });
    await prisma.projectCanvas.create({ data: { projectId: propia.proyecto, name: "Kickoff", slug: "kickoff", contentUpdatedAt: new Date() } });
    await prisma.project.update({ where: { id: propia.proyecto }, data: { kickoffPublishedAt: new Date(), hubspotStatus: "blocked", hubspotBlockReason: "Esperando al cliente" } });
    const r = await ESTADO_DEL_PROYECTO.leer(ctx, { cuenta: propia.id, proyecto: propia.proyecto });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const p = r.datos.proyecto as Record<string, unknown>;
    expect(p).toMatchObject({ id: propia.proyecto, estado: "bloqueado", bloqueo: "Esperando al cliente", loVendido: { semanas: expect.stringContaining("6"), horas: expect.stringContaining("40") } });
    expect(p.documentos).toEqual([expect.objectContaining({ documento: "Kickoff", publicadoAlCliente: expect.any(String) })]);
  });

  it("la última reunión de cada proyecto es la suya, y un proyecto cerrado (el mismo id que da reuniones) se lee", async () => {
    const { ctx, cse, propia } = await mundo();
    const cerrado = await prisma.project.create({
      data: {
        name: "Venta vieja",
        clientId: propia.id,
        status: "inactive",
        hubspotPipelineId: CS,
        hubspotPipelineStageId: pipelineByKey("customer-success").closedStageIds[0],
        hubspotServiceId: `hs-${++serie}`,
        hubspotOwnerEmail: cse.email,
      },
    });
    const delPropio = await reunionConNotas(propia.id, cse.email, "DELPROPIO", 5);
    const delCerrado = await reunionConNotas(propia.id, cse.email, "DELCERRADO", 1);
    await prisma.sessionProject.createMany({ data: [{ sessionId: delPropio.id, projectId: propia.proyecto }, { sessionId: delCerrado.id, projectId: cerrado.id }] });
    const enReuniones = await REUNIONES.leer(ctx, { cuenta: propia.id });
    const r = await ESTADO_DEL_PROYECTO.leer(ctx, { cuenta: propia.id });
    expect(r.ok).toBe(true);
    if (!r.ok || !enReuniones.ok) return;
    const proyectos = r.datos.proyectos as { id: string; ultimaReunion?: string; cerrado?: boolean }[];
    // Los mismos ids, en el mismo orden, que la lista de proyectos de `reuniones`.
    expect(proyectos.map((p) => p.id)).toEqual((enReuniones.datos.proyectos as { id: string }[]).map((p) => p.id));
    expect(proyectos.map((p) => p.id)).toEqual([propia.proyecto, cerrado.id]);
    expect(proyectos[0].ultimaReunion).toContain(delPropio.id);
    expect(proyectos[1]).toMatchObject({ cerrado: true, ultimaReunion: expect.stringContaining(delCerrado.id) });
    expect(await ESTADO_DEL_PROYECTO.leer(ctx, { cuenta: propia.id, proyecto: cerrado.id })).toMatchObject({ ok: true, datos: { proyecto: { id: cerrado.id, cerrado: true } } });
  });

  it("un proyecto con todas sus reuniones más viejas que las 300 últimas de la cuenta igual dice su última", async () => {
    const { ctx, cse, propia } = await mundo();
    const cerrado = await prisma.project.create({
      data: {
        name: "Venta muy vieja",
        // El piso del proyecto (la membresía no cuenta reuniones de antes de que naciera).
        createdAt: new Date(Date.now() - 500 * DIA),
        clientId: propia.id,
        status: "inactive",
        hubspotPipelineId: CS,
        hubspotPipelineStageId: pipelineByKey("customer-success").closedStageIds[0],
        hubspotServiceId: `hs-${++serie}`,
        hubspotOwnerEmail: cse.email,
      },
    });
    const vieja = await reunionConNotas(propia.id, cse.email, "MUYVIEJA", 400);
    await prisma.sessionProject.create({ data: { sessionId: vieja.id, projectId: cerrado.id } });
    const base = ++serie;
    await prisma.firefliesSession.createMany({
      data: Array.from({ length: 300 }, (_, i) => ({ id: `reciente-${base}-${i}`, title: `Reciente ${i}`, date: new Date(Date.now() - (i + 3) * 3_600_000), participants: [cse.email], organizerEmail: cse.email, resolvedClientId: propia.id })),
    });
    const r = await ESTADO_DEL_PROYECTO.leer(ctx, { cuenta: propia.id });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const elCerrado = (r.datos.proyectos as { id: string; ultimaReunion?: string }[]).find((p) => p.id === cerrado.id);
    expect(elCerrado?.ultimaReunion).toContain(vieja.id);
  });

  it("la próxima sesión, solo si no pasó", async () => {
    const { ctx, propia } = await mundo();
    await prisma.project.update({ where: { id: propia.proyecto }, data: { csNextSessionDate: new Date(Date.now() - 20 * DIA), csNextSessionNote: "Revisión vieja" } });
    const vieja = await ESTADO_DEL_PROYECTO.leer(ctx, { cuenta: propia.id, proyecto: propia.proyecto });
    expect(JSON.stringify(vieja)).not.toContain("Revisión vieja");
    await prisma.project.update({ where: { id: propia.proyecto }, data: { csNextSessionDate: new Date(Date.now() + 3 * DIA), csNextSessionNote: "Revisión nueva" } });
    expect(JSON.stringify(await ESTADO_DEL_PROYECTO.leer(ctx, { cuenta: propia.id, proyecto: propia.proyecto }))).toContain("Revisión nueva");
  });

  it("⛔ la cuenta ajena, o un proyecto de la ajena pedido dentro de la propia, no existen", async () => {
    const { ctx, propia, ajena } = await mundo();
    expect(await ESTADO_DEL_PROYECTO.leer(ctx, { cuenta: ajena.id })).toEqual(noExiste);
    expect(await ESTADO_DEL_PROYECTO.leer(ctx, { cuenta: propia.id, proyecto: ajena.proyecto })).toEqual(noExiste);
  });
});

describe("⛔ la cuenta por su nombre: solo entre las que ve", () => {
  it("el nombre de la propia funciona como su id", async () => {
    const { ctx, propia } = await mundo();
    const r = await llamar("reuniones", ctx, { cuenta: "propia" });
    expect(r).toMatchObject({ ok: true, datos: { cuenta: { id: propia.id, nombre: "Propia" } } });
  });

  it("⛔ el nombre de la ajena responde como una que no existe, en todas las herramientas", async () => {
    const { ctx } = await mundo();
    const conCuenta = HERRAMIENTAS_DEL_CONECTOR.filter((h) => "cuenta" in h.entrada.shape);
    for (const h of conCuenta) {
      const r = await h.leer(ctx, h.entrada.parse(ENTRADAS[h.nombre]("Ajena")));
      expect(r.ok, h.nombre).toBe(false);
      if (r.ok) continue;
      expect(r.texto.startsWith(NO_EXISTE), h.nombre).toBe(true);
      // Lo mismo que un nombre que no existe: no se distingue «no la ves» de «no está».
      const inventada = await h.leer(ctx, h.entrada.parse(ENTRADAS[h.nombre]("Zzz Inventada")));
      expect(!inventada.ok && inventada.texto.replace("Zzz Inventada", "X"), h.nombre).toBe(r.texto.replace("Ajena", "X"));
    }
  });

  it("⛔ con una visible y una ajena de nombre parecido, resuelve la visible y nunca nombra la otra", async () => {
    const { ctx, cse } = await mundo();
    const vista = await cuentaConProyecto("Grupo Norte", "CLIENTE", cse.email);
    await cuentaConProyecto("Grupo Sur", "CLIENTE", `otro${++serie}@smarteamcr.com`);
    const r = await llamar("estado_del_proyecto", ctx, { cuenta: "Grupo" });
    expect(r).toMatchObject({ ok: true, datos: { cuenta: { id: vista.id } } });
    expect(JSON.stringify(r)).not.toContain("Grupo Sur");
  });

  it("con varias visibles que calzan, no elige: dice cuáles (solo visibles) y que pregunte", async () => {
    const { ctx, cse } = await mundo();
    await cuentaConProyecto("Grupo Uno", "CLIENTE", cse.email);
    await cuentaConProyecto("Grupo Dos", "CLIENTE", cse.email);
    await cuentaConProyecto("Grupo Tres", "CLIENTE", `otro${++serie}@smarteamcr.com`);
    const r = await llamar("notas_de_reuniones", ctx, { cuenta: "grupo" });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.texto).toContain("calza con 2 cuentas");
    expect(r.texto).toContain("Grupo Uno");
    expect(r.texto).not.toContain("Grupo Tres");
  });

  it("⛔ una escritura con el nombre de la ajena no guarda nada", async () => {
    const { ctx, ajena } = await mundo();
    const r = await llamar("nota_en_la_cuenta", ctx, { cuenta: "Ajena", texto: "No debería quedar." });
    expect(r.ok).toBe(false);
    expect(await prisma.notaDeLaCuenta.count({ where: { clientId: ajena.id } })).toBe(0);
  });

  it("⛔ un pedazo de palabra no resuelve: «pali» no es «Municipalidad de Palmares»", async () => {
    const { ctx, cse } = await mundo();
    await cuentaConProyecto("Municipalidad de Palmares", "CLIENTE", cse.email);
    const r = await llamar("reuniones", ctx, { cuenta: "pali" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.texto.startsWith(NO_EXISTE)).toBe(true);
    // El comienzo de una palabra sí: «muni pal».
    expect((await llamar("reuniones", ctx, { cuenta: "muni pal" })).ok).toBe(true);
  });

  it("⛔ para escribir, un nombre que calza a medias no guarda: pide confirmar la cuenta; el completo sí guarda", async () => {
    const { ctx, cse } = await mundo();
    const muni = await cuentaConProyecto("Municipalidad de Palmares", "CLIENTE", cse.email);
    const r = await llamar("nota_en_la_cuenta", ctx, { cuenta: "Municipalidad", texto: "El gerente pidió el reporte." });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.texto).toContain("no es el nombre exacto");
    expect(await prisma.notaDeLaCuenta.count({ where: { clientId: muni.id } })).toBe(0);
    const bien = await llamar("nota_en_la_cuenta", ctx, { cuenta: "municipalidad de palmares", texto: "El gerente pidió el reporte." });
    expect(bien).toMatchObject({ ok: true, cuentaResuelta: muni.id, datos: { guardado: expect.stringContaining("Municipalidad de Palmares") } });
    expect(await prisma.notaDeLaCuenta.count({ where: { clientId: muni.id } })).toBe(1);
  });

  it("la respuesta por nombre lleva el id resuelto (para el registro de uso); por id, no hace falta", async () => {
    const { ctx, propia } = await mundo();
    expect(await llamar("tareas", ctx, { cuenta: "Propia" })).toMatchObject({ cuentaResuelta: propia.id });
    expect((await llamar("tareas", ctx, { cuenta: propia.id })).cuentaResuelta).toBeUndefined();
  });
});

describe("buscar_en_reuniones: el segundo intento, con cualquiera de las palabras", () => {
  it("sin un turno con todas, trae los que tienen alguna (de la propia) y lo dice", async () => {
    const { ctx, propia } = await mundo();
    const r = await BUSCAR_EN_REUNIONES.leer(ctx, { cuenta: propia.id, buscar: "presupuesto helicóptero" });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const turnos = r.datos.turnos as { reunion: string }[];
    expect(turnos.length).toBeGreaterThan(0);
    expect(turnos.every((t) => t.reunion === propia.reunion)).toBe(true);
    expect(String(r.datos.nota)).toContain("estos tienen alguna de ellas");
  });

  it("sin nada, dice que solo busca en las transcripciones y qué probar", async () => {
    const { ctx, propia } = await mundo();
    const r = await BUSCAR_EN_REUNIONES.leer(ctx, { cuenta: propia.id, buscar: "helicóptero submarino" });
    expect(r).toMatchObject({ ok: true, datos: { turnos: [], nota: expect.stringContaining("notas_de_reuniones") } });
  });
});
