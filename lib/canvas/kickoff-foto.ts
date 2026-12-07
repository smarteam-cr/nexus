/**
 * lib/canvas/kickoff-foto.ts — ¿la foto que ve el cliente del kickoff es la de hoy? PURO.
 *
 * Mismo arreglo que el cronograma (lib/timeline/cambios-sin-publicar.ts, 7 dic 2026): la barra del kickoff decía
 * «cambios sin subir» comparando fechas (`contentUpdatedAt` contra `publishedSnapshotAt`), y esa fecha la estampan
 * solo los caminos que se acordaron de hacerlo (los procesos validados en Procesos, por ejemplo, cambian lo que ve el
 * cliente y no la estampan). Ahora compara lo que el cliente ve de la foto publicada contra lo que vería de la foto que
 * congelaría «Subir» ahora (`armarFotoDelKickoff`, la misma función que congela).
 *
 * «Lo que el cliente ve» sale de la MISMA regla que usa su página (`kickoffParaElCliente`,
 * lib/external/kickoff-para-el-cliente.ts): sin lo oculto, sin la comparación de la prosa cuando la sección propia tiene
 * contenido. La fila de la portada cuenta SOLO si el cronograma no se ve dentro del kickoff (no publicado u oculto): con
 * el cronograma a la vista, el hero lee el cronograma publicado. Y se compara como se ve: los números y el DÍA de
 * arranque (no la hora: el arranque se guarda a veces con la hora de la reunión y a veces a medianoche), y una fila
 * vacía igual que ninguna (las fotos de antes del 20 oct no la traen; contarla marcaba como desactualizados casi todos
 * los kickoffs sin que el cliente viera nada distinto: 13 de 22 en producción el 7 dic).
 */
import { normalizeKickoffSnapshot } from "@/lib/external/snapshot-normalize";
import { kickoffParaElCliente } from "@/lib/external/kickoff-para-el-cliente";
import { cronogramaVacio, normalizarPortadaCongelada } from "@/lib/kickoff/datos-de-la-portada";

/** JSON con las claves ordenadas, a cualquier profundidad. Las fechas pasan por su `toJSON`, como al guardarse. */
export function jsonCanonico(v: unknown): string {
  return JSON.stringify(ordenar(JSON.parse(JSON.stringify(v ?? null)) as unknown));
}

function ordenar(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(ordenar);
  if (v && typeof v === "object") {
    return Object.fromEntries(
      Object.entries(v as Record<string, unknown>)
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([k, x]) => [k, ordenar(x)]),
    );
  }
  return v;
}

export interface ComoLoVeElCliente {
  /** `Project.hiddenKickoffKeys`: lo que el cliente no ve. */
  ocultas: readonly string[];
  /** ¿El cronograma se ve dentro del kickoff? (publicado y no oculto). Si no, cuenta la fila de la portada. */
  cronogramaALaVista: boolean;
}

/** La portada como la lee el hero: los números y el día de arranque; una fila vacía es ninguna. */
function portadaComoSeVe(raw: unknown) {
  const p = normalizarPortadaCongelada(raw);
  if (!p || cronogramaVacio(p)) return null;
  return { semanas: p.semanas, fases: p.fases, arranque: p.arranqueISO ? p.arranqueISO.slice(0, 10) : null };
}

/** Lo que el cliente ve de una foto del kickoff, en forma comparable. */
export function formaDelKickoff(raw: unknown, c: ComoLoVeElCliente): string {
  const foto = normalizeKickoffSnapshot(raw) ?? { sections: [], procesos: [] };
  // Un bloque de una foto vieja puede no traer `id` (lo normalizado lo deja opcional): se compara igual a los dos lados.
  const secciones = foto.sections.map((s) => ({
    ...s,
    blocks: s.blocks.map((b) => ({ id: b.id ?? "", blockType: b.blockType, content: b.content ?? null, data: b.data })),
  }));
  const { sections, procesos } = kickoffParaElCliente({ sections: secciones, procesos: foto.procesos }, new Set(c.ocultas));
  return jsonCanonico({ sections, procesos, portada: c.cronogramaALaVista ? null : portadaComoSeVe(foto.portada) });
}

/** ¿Lo que congelaría «Subir» hoy se ve distinto de la foto publicada? */
export function kickoffDistintoDeLoPublicado(publicada: unknown, hoy: unknown, c: ComoLoVeElCliente): boolean {
  return formaDelKickoff(publicada, c) !== formaDelKickoff(hoy, c);
}

/**
 * ¿La barra del kickoff dice «cambios sin subir»? Con foto publicada, por el CONTENIDO (lo de arriba). Sin foto (nunca
 * se subió), por la fecha de siempre: el contenido se editó. `hoy` null = no se pudo armar la foto de hoy (falló una
 * lectura): se vuelve a la regla de fechas para no apagar la barra en silencio.
 */
export function kickoffSinSubir(i: {
  foto: unknown;
  hoy: unknown | null;
  publicadoEn: Date | null;
  editadoEn: Date | null;
  ocultas: readonly string[];
  cronogramaALaVista: boolean;
}): boolean {
  if (i.foto != null && i.hoy != null) {
    return kickoffDistintoDeLoPublicado(i.foto, i.hoy, { ocultas: i.ocultas, cronogramaALaVista: i.cronogramaALaVista });
  }
  return !!i.editadoEn && (!i.publicadoEn || i.editadoEn > i.publicadoEn);
}
