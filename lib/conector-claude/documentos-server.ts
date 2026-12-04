/**
 * lib/conector-claude/documentos-server.ts — un documento de una cuenta como texto, para el Claude de una persona (fase 1
 * del conector, docs/plan-conector-claude.md › 2.4, herramienta `documento`). SERVER-ONLY.
 *
 * Dos versiones:
 *  - **borrador**: lo que hay hoy en Nexus, con los lectores de siempre de los agentes (`loadCanvasContext`,
 *    `loadTimelineContext`, `serializeProcesosForPrompt`). Esos no escriben.
 *  - **publicado**: la FOTO que ve el cliente. ⛔ NO se lee por las lecturas del portal (lib/external/*): esas piden el
 *    token del cliente, anotan el uso y algunas CREAN la foto si falta (kickoff-view.ts, timeline-view.ts). Acá se lee la
 *    columna de la foto y se pasa por los normalizadores puros (lib/external/snapshot-normalize.ts): si no hay foto, se
 *    dice que no se publicó y no se crea nada. Y solo si el cliente la ve HOY: con el campo de publicación del proyecto
 *    en null («Dejar de compartir» lo vacía y deja la foto), no está publicada.
 *
 * ⛔ La cuenta se verifica con `laCuenta` y el proyecto tiene que ser de ella (si no, «No existe.»). Lo que ve el cliente
 * de la escala y de la propuesta sale de su propia foto, de la cuenta. Nada de acá lee cobranza, facturas ni precios de
 * Partner. La propuesta trae su inversión: solo con `ventas.read`, como los montos de los negocios. La escala es de la
 * preventa: solo con `preventa.read`, como la herramienta «preventa».
 */
import "server-only";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { modeloDisponible } from "@/lib/db/esquema";
import { loadCanvasContext, loadTimelineContext, textoDeUnBloque } from "@/lib/canvas/load-canvas-context";
import { serializeProcesosForPrompt } from "@/lib/canvas/read-procesos";
import { canvasOf } from "@/lib/pieces/canvas-query";
import { normalizeKickoffSnapshot, normalizePublishedTimeline } from "@/lib/external/snapshot-normalize";
import { hiddenKeysFrom } from "@/lib/business-cases/section-briefs";
import { paginaDeLaFoto } from "@/lib/exploraciones/escala-publicada";
import { piezasDeLaPagina, textoDeLasPiezas } from "@/lib/exploraciones/impacto-en-la-escala";
import { estadoConElCliente } from "@/lib/exploraciones/hitos-de-la-escala-server";
import { DE_LA_PREVENTA } from "@/lib/exploraciones/marco";
import { proyectoNavegableWhere } from "@/lib/projects/scope";
import { pieceBySlug } from "@/lib/pieces/registry";
import { can } from "@/lib/auth/permissions/engine";
import { TAMANO_DE_PARTE, definir, idDeCuenta, idDeProyecto, laCuenta, noExiste, numeroDeParte, partesQueTiene, unaParte, type Cuenta, type Resultado } from "./base-server";

/** Los documentos de un proyecto: el nombre para Claude → el slug de la pieza (lib/pieces/registry.ts). */
const DEL_PROYECTO = {
  handoff: "handoff",
  kickoff: "kickoff",
  diagnostico: "diagnosis",
  planificacion: "planning",
  desarrollo: "tech-requirements",
  ejecucion: "implementation",
  entrega: "delivery",
  exploracion: "exploration",
  cronograma: "timeline",
} as const;
/** Los de la cuenta entera. */
const DE_LA_CUENTA = ["procesos", "la_escala", "propuesta"] as const;

const TIPOS = [...(Object.keys(DEL_PROYECTO) as (keyof typeof DEL_PROYECTO)[]), ...DE_LA_CUENTA] as const;
type TipoDeDocumento = (typeof TIPOS)[number];

/**
 * Cuándo se publicó cada pieza (los campos del proyecto). ⛔ Es lo que decide si el cliente la ve HOY: «Dejar de
 * compartir» pone el campo en null y deja la foto en su columna. Sin el campo, no está publicada, haya foto o no.
 */
const PUBLICADO_EN: Partial<Record<TipoDeDocumento, "kickoffPublishedAt" | "timelinePublishedAt" | "desarrolloPublishedAt" | "entregaPublishedAt" | "diagnosticoPublishedAt" | "planificacionPublishedAt">> = {
  kickoff: "kickoffPublishedAt",
  cronograma: "timelinePublishedAt",
  desarrollo: "desarrolloPublishedAt",
  entrega: "entregaPublishedAt",
  diagnostico: "diagnosticoPublishedAt",
  planificacion: "planificacionPublishedAt",
};
/** ¿La pieza la ve el cliente? De la lista única (lib/pieces/registry.ts): una que no está ahí se trata como interna. */
const esDelCliente = (slug: string) => pieceBySlug(slug)?.clientFacing === true;

const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);

/** Las secciones de una foto publicada, como texto. `ocultas`: las que el CSE escondió de la página del cliente. */
function textoDeLaFoto(sections: { key: string; label: string; titleOverride: string | null; blocks: { blockType: string; content?: string | null; data?: unknown }[] }[], ocultas: ReadonlySet<string>): string {
  return sections
    .filter((s) => !ocultas.has(s.key))
    .map((s) => {
      const cuerpo = s.blocks.map((b) => textoDeUnBloque({ blockType: b.blockType, content: b.content ?? null, data: b.data })).filter(Boolean).join("\n");
      return cuerpo ? `[Sección: ${s.titleOverride || s.label}]\n${cuerpo}` : "";
    })
    .filter(Boolean)
    .join("\n\n");
}

/** Las secciones de la foto de una propuesta (`{ sections: [{ key, label, blocks }] }`, sin ids): tolerante a lo viejo. */
function seccionesDeLaPropuesta(raw: unknown): Parameters<typeof textoDeLaFoto>[0] {
  const o = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : null;
  const secciones = Array.isArray(o?.sections) ? (o.sections as unknown[]) : [];
  return secciones.flatMap((x) => {
    if (!x || typeof x !== "object") return [];
    const s = x as Record<string, unknown>;
    if (typeof s.key !== "string") return [];
    const bloques = Array.isArray(s.blocks) ? (s.blocks as unknown[]) : [];
    return [
      {
        key: s.key,
        label: typeof s.label === "string" ? s.label : s.key,
        titleOverride: typeof s.titleOverride === "string" ? s.titleOverride : null,
        blocks: bloques.flatMap((b) =>
          b && typeof b === "object" && typeof (b as Record<string, unknown>).blockType === "string"
            ? [{ blockType: (b as Record<string, unknown>).blockType as string, content: ((b as Record<string, unknown>).content as string | null) ?? null, data: (b as Record<string, unknown>).data }]
            : [],
        ),
      },
    ];
  });
}

/** El cronograma publicado como texto. */
function textoDelCronogramaPublicado(raw: unknown): string {
  const t = normalizePublishedTimeline(raw);
  if (!t.exists || !t.phases.length) return "";
  const lineas = [t.anchorStartDate ? `Arranque: ${t.anchorStartDate.slice(0, 10)}` : "Arranque: sin fecha"];
  for (const f of t.phases) {
    const semanas = typeof f.durationWeeks === "number" ? `${f.durationWeeks} sem.` : "";
    const desde = typeof f.startWeek === "number" ? `desde la semana ${f.startWeek + 1}` : "";
    lineas.push(`\n## ${String(f.name ?? "Fase")} ${[semanas, desde].filter(Boolean).join(", ")}`.trimEnd());
    if (typeof f.notes === "string" && f.notes.trim()) lineas.push(f.notes.trim());
    const tareas = Array.isArray(f.tasks) ? (f.tasks as Record<string, unknown>[]) : [];
    for (const x of tareas) {
      const semana = typeof x.weekIndex === "number" ? ` (semana ${x.weekIndex + 1})` : "";
      const quien = x.party === "CLIENT" || x.party === "cliente" ? " · el cliente" : "";
      lineas.push(`- ${String(x.title ?? "")}${semana}${quien}${x.status ? ` · ${String(x.status)}` : ""}`);
    }
  }
  return lineas.join("\n");
}

/** El proyecto de la cuenta: el pedido, o el único que tiene. */
async function elProyecto(c: Cuenta, pedido: string | undefined): Promise<{ id: string; nombre: string } | Resultado> {
  if (pedido) {
    const p = await prisma.project.findFirst({ where: { id: pedido, clientId: c.id }, select: { id: true, name: true } });
    return p ? { id: p.id, nombre: p.name } : noExiste();
  }
  const todos = await prisma.project.findMany({ where: proyectoNavegableWhere({ clientId: c.id }), select: { id: true, name: true }, orderBy: { createdAt: "desc" }, take: 12 });
  if (todos.length === 1) return { id: todos[0].id, nombre: todos[0].name };
  if (!todos.length) return { ok: false, texto: "Esta cuenta no tiene proyectos." };
  return { ok: false, texto: `Esta cuenta tiene varios proyectos: di cuál. ${todos.map((p) => `${p.name} (id ${p.id})`).join("; ")}.` };
}

async function documentoDelProyecto(c: Cuenta, tipo: keyof typeof DEL_PROYECTO, proyectoPedido: string | undefined, version: "borrador" | "publicado") {
  const p = await elProyecto(c, proyectoPedido);
  if ("ok" in p) return p;
  const slug = DEL_PROYECTO[tipo];
  const proyecto = await prisma.project.findUnique({
    where: { id: p.id },
    select: { hiddenKickoffKeys: true, kickoffPublishedAt: true, timelinePublishedAt: true, desarrolloPublishedAt: true, entregaPublishedAt: true, diagnosticoPublishedAt: true, planificacionPublishedAt: true },
  });
  const campo = PUBLICADO_EN[tipo];
  const publicadoEl = campo && proyecto ? iso(proyecto[campo]) : null;
  const interno = { ok: false as const, texto: "Ese documento es interno: el cliente no lo ve y no tiene versión publicada. Pide el borrador." };
  /* Publicado = lo que el cliente ve HOY: la pieza es del cliente y su campo de publicación está puesto. Una foto que
     quedó después de «Dejar de compartir» no cuenta. */
  const seVeHoy = !!publicadoEl;

  if (tipo === "cronograma") {
    if (version === "borrador") return { proyecto: p, texto: await loadTimelineContext(p.id), estado: { publicadoEl } };
    if (!seVeHoy) return { proyecto: p, texto: "", estado: { publicadoEl } };
    const tl = await prisma.projectTimeline.findUnique({ where: { projectId: p.id }, select: { publishedSnapshot: true } });
    return { proyecto: p, texto: textoDelCronogramaPublicado(tl?.publishedSnapshot ?? null), estado: { publicadoEl } };
  }

  const canvas = await prisma.projectCanvas.findFirst({
    where: { projectId: p.id, ...canvasOf(slug) },
    select: { sections: true, publishedSnapshot: true, publishedSnapshotAt: true, estadoDocumento: true, versionDocumento: true, contentUpdatedAt: true },
  });
  const estado = {
    publicadoEl,
    ...(canvas?.estadoDocumento ? { conElCliente: canvas.estadoDocumento, version: canvas.versionDocumento } : {}),
    ...(canvas?.publishedSnapshotAt && canvas.contentUpdatedAt && canvas.contentUpdatedAt > canvas.publishedSnapshotAt ? { cambiosSinPublicar: true } : {}),
  };
  if (version === "borrador") return { proyecto: p, texto: await loadCanvasContext(p.id, slug), estado };
  if (!esDelCliente(slug)) return interno;
  if (!seVeHoy) return { proyecto: p, texto: "", estado };
  const foto = canvas ? normalizeKickoffSnapshot(canvas.publishedSnapshot) : null;
  const ocultas = tipo === "kickoff" ? new Set(proyecto?.hiddenKickoffKeys ?? []) : hiddenKeysFrom(canvas?.sections ?? null);
  return { proyecto: p, texto: foto ? textoDeLaFoto(foto.sections, ocultas) : "", estado };
}

/** La escala publicada de la cuenta (la de su preventa) y qué respondió el cliente. */
async function laEscala(c: Cuenta) {
  if (!modeloDisponible(prisma.exploracionDeVenta)) return { texto: "", estado: {} };
  const exploraciones = await prisma.exploracionDeVenta.findMany({
    where: { clientId: c.id, ...DE_LA_PREVENTA },
    orderBy: [{ archivadaEn: { sort: "asc", nulls: "first" } }, { updatedAt: "desc" }],
    take: 5,
    select: { id: true, accesoALaEscala: { select: { publicada: true, publicadaEn: true } } },
  });
  const con = exploraciones.find((x) => x.accesoALaEscala?.publicada) ?? exploraciones[0];
  if (!con) return { texto: "", estado: {} };
  const pagina = paginaDeLaFoto(con.accesoALaEscala?.publicada ?? null);
  const respuesta = await estadoConElCliente(con.id);
  const estado = {
    publicadoEl: iso(con.accesoALaEscala?.publicadaEn),
    presentadaEl: respuesta.presentadaEl,
    respuestaDelCliente: respuesta.respuesta,
    ...(respuesta.aceptado ? { aceptadaEl: respuesta.aceptado.en, conCambios: respuesta.aceptado.conCambios, notaDelCliente: respuesta.aceptado.nota } : {}),
  };
  if (!pagina) return { texto: "", estado };
  const areas = pagina.areas.map((a) => a.nombre).join(", ");
  return { texto: [`Empresa: ${pagina.empresa}${pagina.fecha ? ` · ${pagina.fecha}` : ""}`, areas ? `Áreas medidas: ${areas}` : "", textoDeLasPiezas(piezasDeLaPagina(pagina.resumen))].filter(Boolean).join("\n"), estado };
}

/** La propuesta comercial publicada (la más nueva de la cuenta, o la pedida) y si el cliente la aprobó. */
async function laPropuesta(c: Cuenta, pedida: string | undefined) {
  const filas = await prisma.businessCase.findMany({
    where: { clientId: c.id, ...(pedida ? { id: pedida } : {}) },
    orderBy: [{ publishedAt: { sort: "desc", nulls: "last" } }, { updatedAt: "desc" }],
    take: 10,
    select: { id: true, name: true, status: true, publishedAt: true, publishedSnapshot: true, approvedAt: true, approvedByName: true, approvedSnapshotAt: true },
  });
  if (pedida && !filas.length) return null;
  const bc = filas[0];
  const otras = filas.slice(1).map((f) => ({ id: f.id, nombre: f.name, publicadaEl: iso(f.publishedAt) }));
  if (!bc) return { texto: "", estado: {}, otras };
  const estado = {
    propuesta: { id: bc.id, nombre: bc.name, estado: String(bc.status) },
    publicadoEl: iso(bc.publishedAt),
    ...(bc.approvedAt
      ? { aprobadaEl: iso(bc.approvedAt), aprobadaPor: bc.approvedByName, ...(bc.publishedAt && bc.approvedSnapshotAt && bc.publishedAt > bc.approvedSnapshotAt ? { aproboOtraVersion: true } : {}) }
      : {}),
  };
  return { texto: textoDeLaFoto(seccionesDeLaPropuesta(bc.publishedSnapshot), new Set()), estado, otras };
}

export const DOCUMENTO = definir({
  nombre: "documento",
  titulo: "Un documento de la cuenta",
  descripcion:
    "Un documento de la cuenta como texto, por partes de unos 20.000 caracteres. De un proyecto: handoff, kickoff, diagnostico, planificacion, desarrollo, ejecucion, entrega, exploracion, cronograma (si la cuenta tiene varios proyectos, di cuál). De la cuenta: procesos, la_escala (lo publicado y qué respondió el cliente), propuesta (la propuesta comercial publicada). El borrador es lo que hay hoy en Nexus; lo publicado, lo que ve el cliente. Dice también su estado: cuándo se publicó, si se presentó, si el cliente lo aceptó.",
  entrada: z.object({
    cuenta: idDeCuenta,
    tipo: z.enum(TIPOS).describe("Qué documento."),
    version: z.enum(["borrador", "publicado"]).optional().describe("borrador (lo de hoy en Nexus, si no se dice) o publicado (lo que ve el cliente)."),
    proyecto: idDeProyecto.optional().describe("El id del proyecto, para los documentos de un proyecto (sale de memoria_de_la_cuenta)."),
    propuesta: z.string().trim().min(1).max(60).optional().describe("El id de una propuesta, si la cuenta tiene varias (sin él, la más nueva)."),
    parte: numeroDeParte,
  }),
  async leer(ctx, e) {
    const c = await laCuenta(ctx, e.cuenta);
    if (!c) return noExiste();
    const version = e.version ?? "borrador";
    let texto = "";
    let estado: Record<string, unknown> = {};
    let extra: Record<string, unknown> = {};
    if (e.tipo === "procesos") {
      texto = await serializeProcesosForPrompt(c.id, { onlyConfirmed: version === "publicado", version: "ambas" });
      extra = { nota: version === "publicado" ? "Los procesos no se publican aparte: van los confirmados." : "Los procesos de hoy y los de después." };
    } else if (e.tipo === "la_escala") {
      // Como la herramienta «preventa»: La escala es de la preventa.
      if (!(await can(ctx.persona, "preventa", "read"))) return { ok: false, texto: "Tu usuario no ve las preventas en Nexus." };
      const r = await laEscala(c);
      texto = r.texto;
      estado = r.estado;
      if (version === "borrador") extra = { nota: "De La escala se lee lo publicado: el borrador se ve en Nexus." };
    } else if (e.tipo === "propuesta") {
      // La propuesta trae su inversión: en Nexus solo la abre quien ve Ventas (como los montos de los negocios).
      if (!(await can(ctx.persona, "ventas", "read"))) return { ok: false, texto: "Tu usuario no ve las propuestas comerciales en Nexus." };
      const r = await laPropuesta(c, e.propuesta);
      if (!r) return noExiste();
      texto = r.texto;
      estado = r.estado;
      extra = { ...(r.otras.length ? { otrasPropuestas: r.otras } : {}), ...(version === "borrador" ? { nota: "De la propuesta se lee lo publicado: el borrador se ve en Nexus." } : {}) };
    } else {
      const r = await documentoDelProyecto(c, e.tipo, e.proyecto, version);
      if ("ok" in r) return r;
      texto = r.texto;
      estado = r.estado;
      extra = { proyecto: r.proyecto };
    }
    const base = { cuenta: c, documento: e.tipo, version, estado, ...extra };
    if (!texto.trim()) {
      return { ok: true, datos: { ...base, texto: null, nota: version === "publicado" ? "El cliente no ve este documento hoy: no se publicó o se dejó de compartir." : "Este documento está vacío o todavía no existe." } };
    }
    const parte = unaParte(texto, e.parte);
    if (!parte) return { ok: false, texto: `Ese documento no tiene esa parte. ${partesQueTiene(Math.max(1, Math.ceil(texto.length / TAMANO_DE_PARTE)))}` };
    return { ok: true, datos: { ...base, texto: parte.texto, parte: parte.parte, de: parte.de } };
  },
});

/** Para las pruebas: qué tipos hay. */
export const TIPOS_DE_DOCUMENTO = TIPOS;
