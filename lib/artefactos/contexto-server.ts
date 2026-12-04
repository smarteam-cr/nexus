/**
 * lib/artefactos/contexto-server.ts — el contexto adicional de una COPIA, del lado del servidor (etapa V3b de
 * docs/artefactos-plan.md): qué reuniones se pueden elegir y a quién le toca curarlo. Las reuniones salen SIEMPRE del
 * chokepoint (`getProjectMemberSessions`, invariante 1): una id de otra empresa no entra aunque alguien la mande. Las de
 * la EMPRESA que se sumaron a mano (`__deLaEmpresa`, 4 dic) salen del chokepoint de la empresa (`getClientSessions`).
 */
import "server-only";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { documentoConContexto, type SeccionConContexto } from "@/lib/contexto/documento";
import { getClientSessions, getProjectMemberSessions } from "@/lib/sessions/project-sources";
import { prepararReunionParaElCliente, type ResultadoDeAgregar } from "@/lib/sessions/agregar-sesion";
import {
  canvasDeLaPieza,
  conReunionesDeLaEmpresaDeLaCopia,
  piezaDeLasNotas,
  reunionesDeLaCopia,
  reunionesDeLaEmpresaDeLaCopia,
  TOPE_DE_REUNIONES_DE_LA_COPIA,
} from "./contexto-de-la-copia";
import { esCopia } from "./copias";
import { tipoDeArtefacto } from "./tipos";

export interface ReunionParaElegir {
  id: string;
  titulo: string;
  fecha: string;
  elegida: boolean;
  /** Una reunión de la empresa sumada a mano (no es del proyecto): se quita destildándola, y no vuelve a la lista. */
  deLaEmpresa?: boolean;
}

/** Una copia viva del proyecto, con su tipo. null si no lo es. */
export async function copiaDelProyecto(projectId: string, canvasId: string) {
  const c = await prisma.projectCanvas.findFirst({
    where: { id: canvasId, projectId, disabledAt: null },
    select: { id: true, slug: true, tipoArtefacto: true, sections: true },
  });
  if (!c || !esCopia(c)) return null;
  const tipo = tipoDeArtefacto(c.tipoArtefacto);
  return tipo ? { ...c, tipo } : null;
}

/**
 * Las reuniones para elegir en una copia: primero las de la empresa que se sumaron a mano (elegidas), y después las del
 * proyecto, de la más nueva a la más vieja, con las elegidas marcadas.
 */
export async function reunionesParaElegir(projectId: string, canvasId: string): Promise<ReunionParaElegir[] | null> {
  const copia = await copiaDelProyecto(projectId, canvasId);
  if (!copia) return null;
  const elegidas = new Set(reunionesDeLaCopia(copia.sections));
  const [{ sessions }, deLaEmpresa] = await Promise.all([getProjectMemberSessions(projectId), reunionesDeLaEmpresaLeibles(projectId, reunionesDeLaEmpresaDeLaCopia(copia.sections))]);
  const yaEstan = new Set(deLaEmpresa.map((s) => s.id));
  return [
    ...deLaEmpresa.map((s) => ({ id: s.id, titulo: s.title, fecha: new Date(s.date).toISOString(), elegida: true, deLaEmpresa: true })),
    ...[...sessions]
      .filter((s) => !yaEstan.has(s.id))
      .sort((a, b) => b.date - a.date)
      .map((s) => ({ id: s.id, titulo: s.title, fecha: new Date(s.date).toISOString(), elegida: elegidas.has(s.id) })),
  ];
}

/**
 * De las ids de la empresa guardadas en una copia, las que HOY son del cliente del proyecto, por el chokepoint de la
 * empresa: una que se reasignó a otro cliente se cae sola.
 */
export async function reunionesDeLaEmpresaLeibles(projectId: string, ids: readonly string[]) {
  if (!ids.length) return [];
  const p = await prisma.project.findUnique({ where: { id: projectId }, select: { clientId: true } });
  return p ? getClientSessions(p.clientId, { ids }) : [];
}

/**
 * SUMAR UNA REUNIÓN DE LA EMPRESA a una copia (4 dic): la del cliente entra; una interna SIN DUEÑO se adopta para el
 * cliente del proyecto (la misma puerta que la preventa, `prepararReunionParaElCliente`: solo si nadie de afuera estuvo y
 * no cuelga de otro cliente); una de otro cliente se rechaza (INV1). Después se relee por el chokepoint de la empresa y se
 * guarda en la copia. Sin texto que leer no se suma.
 */
export async function sumarReunionDeLaEmpresa(o: {
  projectId: string;
  canvasId: string;
  clientId: string;
  sessionId: string;
  actorEmail: string | null;
}): Promise<ResultadoDeAgregar> {
  const copia = await copiaDelProyecto(o.projectId, o.canvasId);
  if (!copia) return { ok: false, status: 404, error: "Ese documento no es una copia de este proyecto." };
  const yaEstan = reunionesDeLaEmpresaDeLaCopia(copia.sections);
  if (yaEstan.includes(o.sessionId)) return { ok: true };
  if (yaEstan.length + reunionesDeLaCopia(copia.sections).length >= TOPE_DE_REUNIONES_DE_LA_COPIA) {
    return { ok: false, status: 400, error: `Hasta ${TOPE_DE_REUNIONES_DE_LA_COPIA} reuniones por documento: quita una antes de sumar otra.` };
  }
  const r = await prepararReunionParaElCliente({ sessionId: o.sessionId, clientId: o.clientId, actorEmail: o.actorEmail, exigir: "algo", destino: "este documento" });
  if (!r.ok) return r;
  // Por el chokepoint: si no quedó del cliente (otra persona la asignó entretanto), no entra.
  const [leida] = await getClientSessions(o.clientId, { ids: [o.sessionId] });
  if (!leida) return { ok: false, status: 409, error: "Esa reunión no quedó de este cliente: revísala en Sesiones." };
  await prisma.projectCanvas.update({
    where: { id: o.canvasId },
    data: { sections: conReunionesDeLaEmpresaDeLaCopia(copia.sections, [...yaEstan, o.sessionId]) as unknown as Prisma.InputJsonValue },
  });
  return { ok: true };
}

/** De las ids pedidas, las que de verdad son del proyecto. */
export async function reunionesDelProyecto(projectId: string, ids: readonly string[]): Promise<string[]> {
  const { sessions } = await getProjectMemberSessions(projectId);
  const delProyecto = new Set(sessions.map((s) => s.id));
  return ids.filter((id) => delProyecto.has(id));
}

/**
 * El documento de una ruta de notas: uno de siempre (`diagnosis`, `kickoff`…) o una copia (`copia-<canvasId>`). null = no
 * tiene contexto propio. `seccion` es la celda que habilita curarlo.
 */
export async function documentoDeLasNotas(projectId: string, pieza: string): Promise<{ pieza: string; seccion: SeccionConContexto } | null> {
  const canvasId = canvasDeLaPieza(pieza);
  if (!canvasId) return documentoConContexto(pieza);
  const copia = await copiaDelProyecto(projectId, canvasId);
  if (!copia) return null;
  return { pieza: piezaDeLasNotas(canvasId), seccion: copia.tipo.permiso as SeccionConContexto };
}
