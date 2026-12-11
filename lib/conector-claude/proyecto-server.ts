/**
 * lib/conector-claude/proyecto-server.ts — la herramienta `estado_del_proyecto` del conector de Claude (2026-12-11).
 * SERVER-ONLY. Lo que se dice está en ./estado-del-proyecto.ts (puro).
 *
 * Por qué: «¿cómo va el proyecto?», «¿estamos dentro de lo vendido?», «¿qué cuentas están en riesgo?» se contestaban
 * leyendo la memoria, el cronograma y cada documento por separado (miles de caracteres cada uno), y aun así Claude no
 * tenía el avance, el atraso ni la salud que Nexus ya calcula para la cartera. Esta lectura los junta.
 *
 * ⛔ Las reglas:
 *  - La cuenta, por `laCuenta` (la regla de `requireAccessToClient`); los proyectos, los del riel de la ficha que da el
 *    chokepoint (`proyectosDeLasReunionesDe` › `proyectosDelRiel`: los activos y los cerrados en HubSpot), los mismos ids
 *    que muestran `reuniones` y `notas_de_reuniones`. Uno que no está ahí (de otra cuenta o el contenedor) no existe.
 *  - Los días, en Costa Rica (`dia` de ./base-server.ts), como en el resto del conector.
 *  - Las reuniones (la última de cada proyecto) salen por ./herramientas-server.ts › `ultimasReuniones`: por el
 *    chokepoint y la regla única de pertenencia.
 *  - Nada de dinero: lo vendido son semanas, horas y actividades (`cargarLoVendido` no lee montos). Nada de cobranza.
 *  - Solo lee: ni la IA ni ninguna escritura. Los proyectos se leen de a uno (como `proyectosDeLasReunionesDe`): en
 *    paralelo, una cuenta con muchos ocuparía el pool de la app.
 */
import "server-only";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { loadProjectSummary } from "@/lib/portfolio/load";
import { cargarLoVendido } from "@/lib/timeline/lo-vendido-server";
import { pieceLabel, slugForCanvas } from "@/lib/pieces/registry";
import { definir, dia, idDeCuenta, idDeProyecto, laCuenta, noExiste } from "./base-server";
import { ultimasReuniones, type ReunionBreve } from "./herramientas-server";
import { avanceDelCronograma, deHubspot, loVendidoParaClaude, saludDelProyecto } from "./estado-del-proyecto";

/** Cuántos proyectos de la cuenta se resumen (los mismos 12 que lista memoria_de_la_cuenta). */
export const TOPE_DE_PROYECTOS = 12;

const DEL_PROYECTO = {
  id: true,
  name: true,
  status: true,
  createdAt: true,
  hubspotPipelineName: true,
  hubspotPipelineStageLabel: true,
  hubspotEtapaDesde: true,
  hubspotStatus: true,
  hubspotPriority: true,
  hubspotBlockReason: true,
  hubspotBlockDetail: true,
  hubspotAdoptionState: true,
  hubspotOwnerName: true,
  estadoPropuesto: true,
  estadoPropuestoMotivo: true,
  healthProposed: true,
  healthProposedReason: true,
  csNextSessionDate: true,
  csNextSessionNote: true,
  kickoffPublishedAt: true,
  timelinePublishedAt: true,
  desarrolloPublishedAt: true,
  entregaPublishedAt: true,
  diagnosticoPublishedAt: true,
  planificacionPublishedAt: true,
} as const;

/** Cuándo se publicó cada pieza (los campos del proyecto, los mismos que lee la herramienta documento). */
const PUBLICADO: Record<string, keyof typeof DEL_PROYECTO> = {
  kickoff: "kickoffPublishedAt",
  timeline: "timelinePublishedAt",
  "tech-requirements": "desarrolloPublishedAt",
  delivery: "entregaPublishedAt",
  diagnosis: "diagnosticoPublishedAt",
  planning: "planificacionPublishedAt",
};

// ⛔ Solo ids que ya salieron del riel de ESA cuenta, y con su `clientId` por si acaso.
const leerProyectos = (ids: string[], clientId: string) => prisma.project.findMany({ where: { id: { in: ids }, clientId }, select: DEL_PROYECTO });
type FilaDelProyecto = Awaited<ReturnType<typeof leerProyectos>>[number];

/** Lo que se dice de cada proyecto en la vista de la cuenta (corto) y en la de uno (con lo vendido y los documentos). */
async function resumenDelProyecto(p: FilaDelProyecto, cerrado: boolean, ultima: ReunionBreve | undefined, detalle: boolean, hoy: string) {
  const resumen = await loadProjectSummary(p.id);
  const base: Record<string, unknown> = {
    id: p.id,
    nombre: p.name,
    ...(cerrado ? { cerrado: true } : {}),
    ...deHubspot(p),
    ...(resumen ? saludDelProyecto(resumen, { salud: p.healthProposed, motivo: p.healthProposedReason }) : {}),
    ...(resumen ? (() => {
      const a = avanceDelCronograma(resumen);
      return a ? { cronograma: { ...a, ...(p.timelinePublishedAt ? { publicadoAlCliente: dia(p.timelinePublishedAt) } : {}) } } : { cronograma: "sin cronograma todavía" };
    })() : {}),
    ...(ultima ? { ultimaReunion: `${ultima.dia} · ${ultima.titulo} (id ${ultima.id})` } : {}),
    // La próxima sesión, solo si no pasó (como en la ficha): una vieja que nadie actualizó no es «lo que sigue».
    ...(p.csNextSessionDate && (dia(p.csNextSessionDate) ?? "") >= hoy ? { proximaSesion: `${dia(p.csNextSessionDate)}${p.csNextSessionNote ? ` · ${p.csNextSessionNote.slice(0, 200)}` : ""}` } : {}),
  };
  if (!detalle) return base;
  const [loVendido, canvases] = await Promise.all([
    cargarLoVendido(p.id),
    prisma.projectCanvas.findMany({
      where: { projectId: p.id, isActive: true, disabledAt: null },
      orderBy: { order: "asc" },
      select: { name: true, titulo: true, slug: true, businessCaseId: true, tipoArtefacto: true, contentUpdatedAt: true, terminadoEn: true, estadoDocumento: true },
    }),
  ]);
  const documentos = canvases.map((c) => {
    const slug = c.slug ?? slugForCanvas(c);
    const campo = slug ? PUBLICADO[slug] : undefined;
    const publicado = campo ? (p[campo] as Date | null) : null;
    return {
      documento: c.titulo || (slug ? pieceLabel(slug) : c.name),
      ...(c.contentUpdatedAt ? { editado: dia(c.contentUpdatedAt) } : { vacio: true }),
      ...(publicado ? { publicadoAlCliente: dia(publicado) } : {}),
      ...(c.estadoDocumento ? { conElCliente: c.estadoDocumento } : {}),
      ...(c.terminadoEn ? { terminado: dia(c.terminadoEn) } : {}),
    };
  });
  const vendido = loVendidoParaClaude(loVendido);
  return { ...base, loVendido: vendido ?? "Nexus no tiene lo vendido de este proyecto (ni semanas, ni horas, ni una propuesta publicada con sus casos).", documentos };
}

export const ESTADO_DEL_PROYECTO = definir({
  nombre: "estado_del_proyecto",
  titulo: "Cómo va un proyecto",
  descripcion:
    "Cómo van los proyectos de una cuenta, con lo que Nexus ya calcula: la etapa y el estado en HubSpot (con el motivo de bloqueo y la adopción), la salud (y la que propone el vigía), el avance y el atraso del cronograma, el cierre proyectado contra el prometido al cliente, la última reunión y la próxima sesión. Sin proyecto, todos los de la cuenta (para ver riesgos o armar un resumen para la dirección). Con proyecto, además lo vendido (semanas, horas, fecha límite, casos de uso con sus actividades y horas) y sus documentos (cuáles tienen contenido y cuáles se publicaron al cliente): úsalo para comparar lo vendido con lo hecho. No trae montos.",
  entrada: z.object({
    cuenta: idDeCuenta,
    proyecto: idDeProyecto.optional().describe("El id de un proyecto de esa cuenta, para el detalle (sale de esta misma herramienta sin proyecto)."),
  }),
  async leer(ctx, e) {
    const c = await laCuenta(ctx, e.cuenta);
    if (!c) return noExiste();
    const ultimas = await ultimasReuniones(c.id, ctx.ahora);
    const hoy = dia(ctx.ahora) ?? "";
    const cerrados = new Set(ultimas.proyectos.filter((p) => p.cerrado).map((p) => p.id));
    if (e.proyecto) {
      // Un proyecto que no está en el riel de esta cuenta (de otra, o el contenedor) no existe para esta.
      if (!ultimas.proyectos.some((p) => p.id === e.proyecto)) return noExiste();
      const [p] = await leerProyectos([e.proyecto], c.id);
      if (!p) return noExiste();
      return { ok: true, datos: { cuenta: c, proyecto: await resumenDelProyecto(p, cerrados.has(p.id), ultimas.porProyecto.get(p.id), true, hoy) } };
    }
    // Los activos primero y después los cerrados (el orden del riel), hasta el tope.
    const ids = ultimas.proyectos.slice(0, TOPE_DE_PROYECTOS).map((p) => p.id);
    const porId = new Map((await leerProyectos(ids, c.id)).map((p) => [p.id, p]));
    const proyectos: Record<string, unknown>[] = [];
    for (const id of ids) {
      const p = porId.get(id);
      if (p) proyectos.push(await resumenDelProyecto(p, cerrados.has(id), ultimas.porProyecto.get(id), false, hoy));
    }
    return {
      ok: true,
      datos: {
        cuenta: c,
        ...(ultimas.deLaCuenta ? { ultimaReunionDeLaCuenta: `${ultimas.deLaCuenta.dia} · ${ultimas.deLaCuenta.titulo} (id ${ultimas.deLaCuenta.id})` } : {}),
        proyectos,
        ...(proyectos.length ? { nota: "Pide uno con su id para ver lo vendido y sus documentos." } : { nota: "Esta cuenta no tiene proyectos." }),
      },
    };
  },
});
