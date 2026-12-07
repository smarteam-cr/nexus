/**
 * lib/timeline/cambios-sin-publicar.ts — ¿el cliente ve la versión al día del cronograma? PURO y client-safe.
 *
 * Se decide por el CONTENIDO: la foto publicada (`ProjectTimeline.publishedSnapshot`) contra lo que «Publicar»
 * congelaría ahora (`proyectarCronogramaParaElCliente`, la misma función que arma la foto). No por fechas.
 *
 * Por qué (7 dic 2026, Elías: «el cliente recibió un cronograma desactualizado y no aparecía el botón»): hasta hoy el
 * botón salía si `lastEditedByHuman` era posterior a la publicación, y esa fecha la estampan solo algunos caminos.
 * Aplicar la propuesta, el avance de «Re-chequear avance», las tareas tocadas desde Tareas o el portal… cambiaban lo
 * que vería el cliente sin estamparla, y el botón no aparecía. Comparando lo que el cliente ve contra lo que vería,
 * ningún escritor (de hoy o futuro) puede esconderlo. Las fechas quedan solo para decir «hace cuánto».
 *
 * La comparación ignora lo que no cambia lo que se ve: el orden de las claves (la foto vuelve de un JSONB), la hora de
 * la fecha de arranque (se muestra el día), el tipo de tarea salvo «Sesión» (lo único que pinta), el orden de las
 * particularidades (se listan por fecha), una fase «sin tareas» contra una con la lista vacía (se pintan igual) y el
 * orden de las tareas DENTRO de una misma semana: con el mismo `order` (3 fases publicadas en producción, 7 dic) el
 * orden lo decidía la base al congelar, así que las fotos de antes lo traen al azar; contarlo hacía aparecer cambios que
 * nadie hizo (Multiquímica). Desde hoy la proyección desempata por id, pero esas fotos siguen ahí: reordenar dentro de
 * una semana, solo, no enciende «Publicar» (viaja con el próximo cambio). Mover una tarea de semana sí cuenta.
 * Tampoco cuenta la identificación interna de una fase (no se ve): una fase borrada y recuperada con «Deshacer» vuelve
 * con otro id; las particularidades se atan a su fase por la POSICIÓN de la fase, no por su id.
 */
import type { ExternalTimelineData } from "@/lib/external/timeline-view-types";
import { normalizePublishedTimeline } from "@/lib/external/snapshot-normalize";
import { compactarPagina, type PaginaDelCliente } from "@/lib/external/pagina-del-cliente";
import {
  proyectarCronogramaParaElCliente,
  type FaseParaElCliente,
  type ParticularidadParaElCliente,
  type TareaParaElCliente,
} from "@/lib/external/cronograma-para-el-cliente";
import { semanasDeLaTarea } from "./weeks";
import { suggestPublishReason } from "./publish-diff";

export type EstadoDeLaPublicacion =
  /** El cronograma existe y nunca se publicó (o se dejó de publicar): el cliente no lo ve. */
  | "sin-publicar"
  /** Publicado y la foto es igual a lo que se publicaría hoy. */
  | "al-dia"
  /** Publicado y hay cambios que el cliente todavía no ve. */
  | "desactualizado";

export interface PublicacionDelCronograma {
  estado: EstadoDeLaPublicacion;
  /** Cuándo se publicó lo que ve el cliente (ISO), o null. */
  publicadoEn: string | null;
  /** En una línea, qué cambió desde lo publicado («Se agregaron 2 tareas y 3 tareas cambiaron de estado.»). Vacío si
   *  no está desactualizado o no se pudo describir. */
  queCambio: string;
  /** Hay una foto de antes: «sin-publicar» con foto es uno que se dejó de publicar (el cliente ya no lo ve). */
  conFotoAnterior: boolean;
}

const esObjeto = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const texto = (v: unknown): string | null => (typeof v === "string" ? v : null);
const numero = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const dia = (iso: string | null): string | null => (iso ? iso.slice(0, 10) : null);

function tareaComparable(raw: unknown) {
  const t = esObjeto(raw) ? raw : {};
  return {
    title: texto(t.title) ?? "",
    weekIndex: numero(t.weekIndex) ?? 0,
    semanas: semanasDeLaTarea(numero(t.semanas)),
    status: texto(t.status),
    party: texto(t.party),
    // El cliente solo ve la marca «Sesión»; una tarea con tipo TASK y una sin tipo se ven igual.
    sesion: t.type === "SESSION",
  };
}

function faseComparable(raw: Record<string, unknown>) {
  return {
    id: texto(raw.id) ?? "", // solo para atar las particularidades a su posición; no se compara
    name: texto(raw.name) ?? "",
    order: numero(raw.order) ?? 0,
    durationWeeks: numero(raw.durationWeeks) ?? 0,
    startWeek: numero(raw.startWeek),
    sessionCount: numero(raw.sessionCount),
    notes: texto(raw.notes),
    activityType: texto(raw.activityType),
    // Sin la clave (detalle sin confirmar) y con [] se pintan igual: ninguna tarea. Dentro de una semana, sin orden.
    tasks: (Array.isArray(raw.tasks) ? raw.tasks.map(tareaComparable) : [])
      .map((t) => ({ semana: t.weekIndex, clave: JSON.stringify(t) }))
      .sort((a, b) => a.semana - b.semana || (a.clave < b.clave ? -1 : a.clave > b.clave ? 1 : 0))
      .map((t) => t.clave),
  };
}

function particularidadComparable(raw: Record<string, unknown>, posicionDeLaFase: ReadonlyMap<string, number>) {
  const phaseId = texto(raw.phaseId);
  return {
    kind: texto(raw.kind),
    party: texto(raw.party),
    title: texto(raw.title),
    detail: texto(raw.detail),
    weeksImpact: numero(raw.weeksImpact),
    // La fase por su lugar en el cronograma (lo que el cliente ve), no por su id.
    fase: phaseId === null ? null : (posicionDeLaFase.get(phaseId) ?? -1),
    occurredAt: texto(raw.occurredAt),
    // Las fotos de antes del 2026-08-16 no lo traen: ausente = abierta.
    estado: texto(raw.estado) ?? "ABIERTA",
  };
}

/** Lo que el cliente ve, en una forma comparable. Acepta la foto cruda (de la base) o la proyección de hoy. */
export function formaParaComparar(raw: unknown): string {
  const d = normalizePublishedTimeline(raw);
  const fasesConId = d.phases
    .map(faseComparable)
    .sort((a, b) => a.order - b.order || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  const posicionDeLaFase = new Map(fasesConId.map((f, i) => [f.id, i]));
  const fases = fasesConId.map(({ id: _id, ...f }) => {
    void _id;
    return f;
  });
  const particularidades = (d.particularidades ?? [])
    .map((p) => particularidadComparable(p, posicionDeLaFase))
    .map((p) => JSON.stringify(p))
    .sort();
  const pagina = d.pagina ? compactarPagina(d.pagina as PaginaDelCliente) : null;
  const paginaOrdenada = pagina ? Object.fromEntries(Object.entries(pagina).sort(([a], [b]) => (a < b ? -1 : 1))) : null;
  return JSON.stringify({ a: dia(d.anchorStartDate), f: fases, p: particularidades, g: paginaOrdenada });
}

/** ¿La foto publicada es distinta de lo que se publicaría hoy? Sin foto, sí (si hay fases). */
export function hayCambiosSinPublicar(publicada: unknown, hoy: ExternalTimelineData): boolean {
  if (publicada == null) return hoy.phases.length > 0;
  return formaParaComparar(publicada) !== formaParaComparar(hoy);
}

/**
 * El estado de la publicación del cronograma, para la línea de arriba. `publicadoEn` es `Project.timelinePublishedAt`
 * (null = no publicado: el cliente no lo ve, aunque quede una foto de antes); `foto` es la foto congelada; `hoy`, lo
 * que congelaría «Publicar» ahora.
 */
export function estadoDeLaPublicacion(i: {
  publicadoEn: Date | string | null;
  foto: unknown;
  hoy: ExternalTimelineData;
}): PublicacionDelCronograma {
  const publicadoEn = i.publicadoEn ? new Date(i.publicadoEn).toISOString() : null;
  if (!publicadoEn) return { estado: "sin-publicar", publicadoEn: null, queCambio: "", conFotoAnterior: i.foto != null };
  /* Publicado y sin foto: la página del cliente congela lo vivo en su primera lectura (backfill perezoso de
     readPublishedClientTimeline), así que lo que verá es lo de hoy. */
  if (i.foto == null || !hayCambiosSinPublicar(i.foto, i.hoy)) {
    return { estado: "al-dia", publicadoEn, queCambio: "", conFotoAnterior: true };
  }
  let queCambio = "";
  try {
    queCambio = suggestPublishReason(normalizePublishedTimeline(i.foto) as unknown as ExternalTimelineData, i.hoy);
  } catch {
    /* la línea es ayuda; el estado no depende de ella */
  }
  return { estado: "desactualizado", publicadoEn, queCambio, conFotoAnterior: true };
}

/** Las filas de un cronograma como las trae el GET (fases con sus tareas, particularidades, la foto). */
export interface ArbolDelCronograma {
  anchorStartDate: Date | null;
  detailConfirmedAt: Date | null;
  paginaDelCliente: unknown;
  publishedSnapshot: unknown;
  phases: Array<FaseParaElCliente & { tasks: Array<Omit<TareaParaElCliente, "phaseId">> }>;
  particularidades: ParticularidadParaElCliente[];
}

/**
 * El estado de la publicación desde el árbol ya leído (el GET del cronograma y `publicacionDelCronograma` lo usan: una
 * sola cuenta). Proyecta como «Publicar», que confirma el detalle antes de congelar (`conDetalle`).
 */
export function publicacionDelArbol(tl: ArbolDelCronograma, publicadoEn: Date | string | null): PublicacionDelCronograma {
  const hoy = proyectarCronogramaParaElCliente(
    {
      anchorStartDate: tl.anchorStartDate,
      detailConfirmedAt: tl.detailConfirmedAt,
      paginaDelCliente: tl.paginaDelCliente,
      phases: tl.phases,
      tareas: tl.phases.flatMap((f) => f.tasks.map((t) => ({ ...t, phaseId: f.id }))),
      particularidades: tl.particularidades,
    },
    { conDetalle: true },
  );
  return estadoDeLaPublicacion({ publicadoEn, foto: tl.publishedSnapshot, hoy });
}

/** «de hoy», «de ayer», «de hace N días»: días de calendario (en la hora local de quien mira), no horas. */
export function deHaceCuanto(publicadoEn: string, ahora: Date): string {
  const p = new Date(publicadoEn);
  const inicio = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const dias = Math.max(0, Math.round((inicio(ahora) - inicio(p)) / 86_400_000));
  if (dias === 0) return "de hoy";
  if (dias === 1) return "de ayer";
  return `de hace ${dias} días`;
}

/**
 * La línea de arriba del cronograma, en palabras simples: qué ve el cliente y, si hace falta, qué cambió. `ahora` null
 * (antes de hidratar) deja la frase sin el «hace cuánto».
 */
export function lineaDeLaPublicacion(
  p: PublicacionDelCronograma,
  ahora: Date | null,
): { mensaje: string; detalle: string | null; publicar: boolean } {
  if (p.estado === "al-dia") return { mensaje: "El cliente ve la versión al día.", detalle: null, publicar: false };
  if (p.estado === "sin-publicar") {
    return {
      mensaje: p.conFotoAnterior
        ? "No está publicado: el cliente no ve este cronograma."
        : "Todavía no se publicó: el cliente no ve este cronograma.",
      detalle: null,
      publicar: true,
    };
  }
  const cuando = p.publicadoEn && ahora ? ` ${deHaceCuanto(p.publicadoEn, ahora)}` : "";
  return {
    mensaje: `El cliente ve una versión${cuando}: hay cambios sin publicar.`,
    detalle: p.queCambio.trim() || null,
    publicar: true,
  };
}
