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
import { listarProcesosDelCliente, serializeProcesosForPrompt } from "@/lib/canvas/read-procesos";
import { canvasOf } from "@/lib/pieces/canvas-query";
import { armarFotoDelKickoff } from "@/lib/canvas/kickoff-snapshot";
import { kickoffSinSubir } from "@/lib/canvas/kickoff-foto";
import { publicacionDelCronograma } from "@/lib/timeline/publicacion-server";
import { normalizeKickoffSnapshot, normalizePublishedTimeline } from "@/lib/external/snapshot-normalize";
import { hiddenKeysFrom } from "@/lib/business-cases/section-briefs";
import { paginaDeLaFoto } from "@/lib/exploraciones/escala-publicada";
import { piezasDeLaPagina, textoDeLasPiezas } from "@/lib/exploraciones/impacto-en-la-escala";
import { estadoConElCliente } from "@/lib/exploraciones/hitos-de-la-escala-server";
import { seMuestraAlCliente } from "@/lib/exploraciones/escala-para-el-cliente-server";
import { ultimaVersionPresentada } from "@/lib/external/diagnostico-view";
import { DE_LA_PREVENTA } from "@/lib/exploraciones/marco";
import { proyectoNavegableWhere } from "@/lib/projects/scope";
import { pieceBySlug } from "@/lib/pieces/registry";
import { TIPO_DISENO_DE_INTEGRACION, TIPO_HOJA_DE_RUTA, TIPO_PLAN_DE_ADOPCION, tipoDeArtefacto } from "@/lib/artefactos/tipos";
import { artefactosDelTipo } from "@/lib/artefactos/lectores-server";
import { can } from "@/lib/auth/permissions/engine";
import { TAMANO_DE_PARTE, definir, dia, idDeCuenta, idDeProyecto, laCuenta, noExiste, numeroDeParte, partesQueTiene, unaParte, type Cuenta, type Resultado } from "./base-server";

/** Los documentos de un proyecto: el nombre para Claude → el slug de la pieza (lib/pieces/registry.ts). */
export const DEL_PROYECTO = {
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
/**
 * Los documentos de «+ Nuevo artefacto» que no tienen documento de siempre (solo copias): se leen todos los del tipo en el
 * proyecto, cada uno con su nombre. Sin esto, lo que generar_documento crea desde Claude no se podía leer desde Claude
 * (16 dic).
 */
export const DE_NUEVO_ARTEFACTO = {
  hoja_de_ruta: TIPO_HOJA_DE_RUTA,
  plan_de_adopcion: TIPO_PLAN_DE_ADOPCION,
  diseno_de_integracion: TIPO_DISENO_DE_INTEGRACION,
} as const;
/** Los de la cuenta entera. */
const DE_LA_CUENTA = ["procesos", "la_escala", "propuesta"] as const;

const TIPOS = [
  ...(Object.keys(DEL_PROYECTO) as (keyof typeof DEL_PROYECTO)[]),
  ...(Object.keys(DE_NUEVO_ARTEFACTO) as (keyof typeof DE_NUEVO_ARTEFACTO)[]),
  ...DE_LA_CUENTA,
] as const;

/** Con qué `tipo` de `documento` se lee un tipo de artefacto (para decírselo a Claude al generarlo). null si no se lee. */
export function tipoParaLeer(tipoArtefacto: string): string | null {
  const todos = { ...DEL_PROYECTO, ...DE_NUEVO_ARTEFACTO } as Record<string, string>;
  return Object.keys(todos).find((k) => todos[k] === tipoArtefacto) ?? null;
}

/** Los documentos de un tipo de «+ Nuevo artefacto» en el proyecto: el texto de los que tienen algo escrito y cuándo se tocó cada uno. */
async function documentosNuevosDelProyecto(c: Cuenta, tipo: keyof typeof DE_NUEVO_ARTEFACTO, proyectoPedido: string | undefined) {
  const p = await elProyecto(c, proyectoPedido);
  if ("ok" in p) return p;
  const t = tipoDeArtefacto(DE_NUEVO_ARTEFACTO[tipo]);
  const docs = await artefactosDelTipo(p.id, DE_NUEVO_ARTEFACTO[tipo]);
  const tocados = docs.length
    ? await prisma.projectCanvas.findMany({ where: { id: { in: docs.map((d) => d.id) } }, select: { id: true, contentUpdatedAt: true } })
    : [];
  const editado = new Map(tocados.map((x) => [x.id, x.contentUpdatedAt]));
  const ultimo = tocados.map((x) => x.contentUpdatedAt).filter((x): x is Date => !!x).sort((a, b) => b.getTime() - a.getTime())[0];
  return {
    proyecto: p,
    texto: docs.length ? await loadCanvasContext(p.id, DE_NUEVO_ARTEFACTO[tipo]) : "",
    estado: {
      documentos: docs.map((d) => ({
        documento: d.id,
        nombre: d.nombre,
        ...(editado.get(d.id) ? { editado: dia(editado.get(d.id)) } : { vacio: true }),
        ...(d.terminadoEn ? { terminado: dia(d.terminadoEn) } : {}),
      })),
    },
    fuente: `Nexus › el proyecto › ${t?.nombre ?? tipo} (los documentos de «+ Nuevo artefacto»)`,
    datosAl: ultimo ? dia(ultimo) : null,
    siVacio: docs.length
      ? "Todavía no tiene nada escrito: si se acaba de generar, la IA de Nexus lo está escribiendo (unos minutos)."
      : `Este proyecto no tiene ${t?.conArticulo ?? "ese documento"}: se crea y se genera con generar_documento.`,
  };
}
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

/**
 * Las secciones de una foto con la forma `{ sections: [{ key, label?, titleOverride?, blocks }] }` (sin ids: la de la
 * planificación, la entrega, el diagnóstico presentado y la propuesta). El rótulo, del propio dato o de `rotulos`.
 */
function seccionesDeLaFoto(raw: unknown, rotulos: ReadonlyMap<string, string> = new Map()): Parameters<typeof textoDeLaFoto>[0] {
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
        label: typeof s.label === "string" ? s.label : (rotulos.get(s.key) ?? s.key),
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

export const SIN_PROYECTOS = "Esta cuenta no tiene proyectos.";

/** El proyecto de la cuenta: el pedido, o el único que tiene. */
export async function elProyecto(c: Cuenta, pedido: string | undefined): Promise<{ id: string; nombre: string } | Resultado> {
  if (pedido) {
    const p = await prisma.project.findFirst({ where: { id: pedido, clientId: c.id }, select: { id: true, name: true } });
    return p ? { id: p.id, nombre: p.name } : noExiste();
  }
  const todos = await prisma.project.findMany({ where: proyectoNavegableWhere({ clientId: c.id }), select: { id: true, name: true }, orderBy: { createdAt: "desc" }, take: 12 });
  if (todos.length === 1) return { id: todos[0].id, nombre: todos[0].name };
  if (!todos.length) return { ok: false, texto: SIN_PROYECTOS };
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
    /* ¿El cliente ve la versión al día? Por el CONTENIDO, con la misma regla que la línea de arriba del cronograma
       (lib/timeline/cambios-sin-publicar.ts, 7 dic 2026): así Claude y la pantalla dicen lo mismo. */
    const pub = seVeHoy ? await publicacionDelCronograma(p.id).catch(() => null) : null;
    const estadoCrono = { publicadoEl, ...(pub?.estado === "desactualizado" ? { cambiosSinPublicar: true } : {}) };
    if (version === "borrador") return { proyecto: p, texto: await loadTimelineContext(p.id), estado: estadoCrono };
    if (!seVeHoy) return { proyecto: p, texto: "", estado: estadoCrono };
    const tl = await prisma.projectTimeline.findUnique({ where: { projectId: p.id }, select: { publishedSnapshot: true } });
    return { proyecto: p, texto: textoDelCronogramaPublicado(tl?.publishedSnapshot ?? null), estado: estadoCrono };
  }

  const canvas = await prisma.projectCanvas.findFirst({
    where: { projectId: p.id, ...canvasOf(slug) },
    select: { id: true, sections: true, publishedSnapshot: true, publishedSnapshotAt: true, estadoDocumento: true, versionDocumento: true, contentUpdatedAt: true },
  });
  let cambiosSinPublicar = !!(canvas?.publishedSnapshotAt && canvas.contentUpdatedAt && canvas.contentUpdatedAt > canvas.publishedSnapshotAt);
  /* El kickoff, por el CONTENIDO, con la regla de su barra (lib/canvas/kickoff-foto.ts, 7 dic 2026): un proceso
     validado en Procesos cambia lo que ve el cliente sin tocar `contentUpdatedAt`. Los demás documentos, por fecha. */
  if (tipo === "kickoff" && canvas?.publishedSnapshot != null) {
    const hoy = await armarFotoDelKickoff(p.id).catch(() => null);
    const ocultas = proyecto?.hiddenKickoffKeys ?? [];
    cambiosSinPublicar = kickoffSinSubir({
      foto: canvas.publishedSnapshot,
      hoy: hoy?.foto ?? null,
      publicadoEn: canvas.publishedSnapshotAt,
      editadoEn: canvas.contentUpdatedAt,
      ocultas,
      cronogramaALaVista: !!proyecto?.timelinePublishedAt && !ocultas.includes("cronograma"),
    });
  }
  const estado = {
    publicadoEl,
    ...(canvas?.estadoDocumento ? { conElCliente: canvas.estadoDocumento, version: canvas.versionDocumento } : {}),
    ...(cambiosSinPublicar ? { cambiosSinPublicar: true } : {}),
  };
  if (version === "borrador") return { proyecto: p, texto: await loadCanvasContext(p.id, slug), estado };
  if (!esDelCliente(slug)) return interno;
  if (!seVeHoy || !canvas) return { proyecto: p, texto: "", estado };
  return { proyecto: p, texto: await loPublicado(tipo, p.id, slug, canvas, proyecto?.hiddenKickoffKeys ?? []), estado };
}

/**
 * Lo que ve el cliente de un documento del proyecto, armado como lo arma CADA vista del portal (sin su token, sin anotar
 * el uso y sin crear nada):
 *  - kickoff: la foto, sin lo oculto en `hiddenKickoffKeys` (por id de sección o por su clave), como kickoff-view.ts;
 *  - planificación y entrega: la foto, sin las secciones ocultas en el Json vivo del canvas, como snapshot-de-documento.ts;
 *  - diagnóstico: la última versión PRESENTADA o aprobada (no la foto del canvas), como diagnostico-view.ts;
 *  - desarrollo: en vivo, lo confirmado de las secciones visibles, como desarrollo-view.ts.
 */
async function loPublicado(tipo: TipoDeDocumento, projectId: string, slug: string, canvas: { id: string; sections: unknown; publishedSnapshot: unknown }, ocultasDelKickoff: readonly string[]): Promise<string> {
  const ocultasDelCanvas = hiddenKeysFrom(canvas.sections);
  const rotulos = rotulosDelCanvas(canvas.sections);
  if (tipo === "kickoff") {
    const foto = normalizeKickoffSnapshot(canvas.publishedSnapshot);
    const ocultas = new Set(ocultasDelKickoff);
    return foto ? textoDeLaFoto(foto.sections.filter((x) => !ocultas.has(x.id)), ocultas) : "";
  }
  if (tipo === "planificacion" || tipo === "entrega") return textoDeLaFoto(seccionesDeLaFoto(canvas.publishedSnapshot, rotulos), ocultasDelCanvas);
  if (tipo === "diagnostico") {
    const presentada = await ultimaVersionPresentada(canvas.id);
    return presentada?.foto ? textoDeLaFoto(seccionesDeLaFoto({ sections: presentada.foto.secciones }, rotulos), ocultasDelCanvas) : "";
  }
  if (tipo === "desarrollo") return loadCanvasContext(projectId, slug, { onlyConfirmed: true, soloVisibles: true });
  return "";
}

/** El rótulo de cada sección, del Json vivo del canvas (`[{ key, label }]`). */
function rotulosDelCanvas(sections: unknown): Map<string, string> {
  const out = new Map<string, string>();
  for (const e of Array.isArray(sections) ? sections : []) {
    if (e && typeof e === "object" && typeof (e as { key?: unknown }).key === "string" && typeof (e as { label?: unknown }).label === "string") {
      out.set((e as { key: string }).key, (e as { label: string }).label);
    }
  }
  return out;
}

/** La escala publicada de la cuenta (la de su preventa) y qué respondió el cliente. */
async function laEscala(c: Cuenta) {
  if (!modeloDisponible(prisma.exploracionDeVenta)) return { texto: "", estado: {} };
  const exploraciones = await prisma.exploracionDeVenta.findMany({
    where: { clientId: c.id, ...DE_LA_PREVENTA },
    orderBy: [{ archivadaEn: { sort: "asc", nulls: "first" } }, { updatedAt: "desc" }],
    take: 5,
    select: { id: true, accesoALaEscala: { select: { publicada: true, publicadaEn: true, revokedAt: true } } },
  });
  const con = exploraciones.find((x) => x.accesoALaEscala?.publicada) ?? exploraciones[0];
  if (!con) return { texto: "", estado: {} };
  /* Lo que ve el cliente HOY, como escala-view.ts: el enlace sin revocar y la página que se le muestra (seMuestraAlCliente).
     Si no, la foto queda guardada pero el cliente no la ve. */
  const laVeHoy = !!con.accesoALaEscala && !con.accesoALaEscala.revokedAt && (await seMuestraAlCliente(con.id));
  const pagina = laVeHoy ? paginaDeLaFoto(con.accesoALaEscala?.publicada ?? null) : null;
  const respuesta = await estadoConElCliente(con.id);
  const estado = {
    publicadoEl: iso(con.accesoALaEscala?.publicadaEn),
    enlaceVigente: laVeHoy,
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
    select: {
      id: true,
      name: true,
      status: true,
      publishedAt: true,
      publishedSnapshot: true,
      approvedAt: true,
      approvedByName: true,
      approvedSnapshotAt: true,
      access: { select: { revokedAt: true, expiresAt: true } },
    },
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
  // Lo que ve el cliente HOY: publicada y con su enlace vigente (Ventas lo puede revocar y la foto queda guardada).
  const a = bc.access;
  const laVeHoy = !!bc.publishedAt && !!a && !a.revokedAt && (!a.expiresAt || a.expiresAt > new Date());
  return { texto: laVeHoy ? textoDeLaFoto(seccionesDeLaFoto(bc.publishedSnapshot), new Set()) : "", estado: { ...estado, enlaceVigente: laVeHoy }, otras };
}

export const DOCUMENTO = definir({
  nombre: "documento",
  titulo: "Un documento de la cuenta",
  descripcion:
    "Un documento de la cuenta como texto, por partes de unos 20.000 caracteres. De un proyecto: handoff, kickoff, diagnostico, planificacion, desarrollo, ejecucion, entrega, exploracion, cronograma, y los de «+ Nuevo artefacto» hoja_de_ruta, plan_de_adopcion y diseno_de_integracion (todos los del proyecto, cada uno con su nombre; si la cuenta tiene varios proyectos, di cuál). De la cuenta: procesos, la_escala (lo publicado y qué respondió el cliente), propuesta (la propuesta comercial publicada). El borrador es lo que hay hoy en Nexus; lo publicado, lo que ve el cliente. Dice también su estado: cuándo se publicó, si se presentó, si el cliente lo aceptó.",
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
    let siVacio: string | null = null;
    if (e.tipo in DE_NUEVO_ARTEFACTO) {
      const r = await documentosNuevosDelProyecto(c, e.tipo as keyof typeof DE_NUEVO_ARTEFACTO, e.proyecto);
      if ("ok" in r) return r;
      texto = r.texto;
      estado = r.estado;
      siVacio = r.siVacio;
      extra = {
        proyecto: r.proyecto,
        fuente: r.fuente,
        datosAl: r.datosAl,
        ...(version === "publicado" ? { nota: "De este documento se lee lo que hay hoy en Nexus: al cliente le llega solo si una persona lo comparte desde Nexus." } : {}),
      };
    } else if (e.tipo === "procesos") {
      const [serializado, lista] = await Promise.all([serializeProcesosForPrompt(c.id, { onlyConfirmed: version === "publicado", version: "ambas" }), listarProcesosDelCliente(c.id)]);
      texto = serializado;
      // De dónde sale y de cuándo es (la regla de contexto del conector, 16 dic): el último cambio de un mapa y las reuniones
      // que leyó el agente al armarlos.
      const ultimo = lista.mapas.map((m) => m.al).filter((x): x is string => !!x).sort().at(-1);
      extra = {
        nota: version === "publicado" ? "Los procesos no se publican aparte: van los confirmados." : "Los procesos de hoy y los de después.",
        fuente: "Nexus › la cuenta › Información del cliente › Procesos: un mapa por proceso, que arma la IA de Nexus con las reuniones de la cuenta y revisa el equipo.",
        datosAl: ultimo ? dia(new Date(ultimo)) : null,
        definicion:
          "Cada proceso dice su estado: validado (el cliente lo confirmó), revisado (lo revisó el equipo) o borrador (lo escribió la IA y nadie lo revisó). Un paso «supuesto, sin confirmar» o «propuesto por Smarteam» no salió de una reunión. Qué procesos tienen su diagrama lo dice procesos_e_intenciones.",
        ...(lista.reunionesLeidas.length ? { reunionesLeidas: lista.reunionesLeidas.slice(0, 20) } : {}),
      };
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
      const r = await documentoDelProyecto(c, e.tipo as keyof typeof DEL_PROYECTO, e.proyecto, version);
      if ("ok" in r) return r;
      texto = r.texto;
      estado = r.estado;
      extra = { proyecto: r.proyecto };
    }
    const base = { cuenta: c, documento: e.tipo, version, estado, ...extra };
    if (!texto.trim()) {
      const nota = siVacio ?? (version === "publicado" ? "El cliente no ve este documento hoy: no se publicó o se dejó de compartir." : "Este documento está vacío o todavía no existe.");
      return { ok: true, datos: { ...base, texto: null, nota } };
    }
    const parte = unaParte(texto, e.parte);
    if (!parte) return { ok: false, texto: `Ese documento no tiene esa parte. ${partesQueTiene(Math.max(1, Math.ceil(texto.length / TAMANO_DE_PARTE)))}` };
    return { ok: true, datos: { ...base, texto: parte.texto, parte: parte.parte, de: parte.de } };
  },
});

/** Para las pruebas: qué tipos hay. */
export const TIPOS_DE_DOCUMENTO = TIPOS;
