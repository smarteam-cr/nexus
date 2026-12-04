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
  conLasElegidas,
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

/** Las `sections` de la copia, releídas con la fila bloqueada: quien escribe después de leer no pisa lo de otro. */
async function conLaCopiaBloqueada<T>(canvasId: string, fn: (tx: Prisma.TransactionClient, sections: unknown) => Promise<T>): Promise<T> {
  return prisma.$transaction(
    async (tx) => {
      await tx.$queryRaw`SELECT id FROM "ProjectCanvas" WHERE id = ${canvasId} FOR UPDATE`;
      const fila = await tx.projectCanvas.findUnique({ where: { id: canvasId }, select: { sections: true } });
      return fn(tx, fila?.sections ?? []);
    },
    { maxWait: 5000, timeout: 10000 },
  );
}

/**
 * SUMAR UNA REUNIÓN DE LA EMPRESA a una copia (4 dic): la del cliente entra; una interna SIN DUEÑO se adopta para el
 * cliente del proyecto (la misma puerta que la preventa, `prepararReunionParaElCliente`: solo si nadie de afuera estuvo y
 * no cuelga de otro cliente); una de otro cliente se rechaza (INV1). Después se relee por el chokepoint de la empresa y se
 * guarda en la copia. Sin texto que leer no se suma.
 *
 * El tope cuenta solo las de la empresa que HOY son del cliente (una reasignada a otro cliente no ocupa lugar, y se poda al
 * guardar), y el Json se relee con la fila bloqueada justo antes de escribir: una casilla tildada mientras se sumaba no se
 * pierde.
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
  const guardadas = reunionesDeLaEmpresaDeLaCopia(copia.sections);
  const leibles = (await getClientSessions(o.clientId, { ids: guardadas })).map((s) => s.id);
  if (leibles.includes(o.sessionId)) return { ok: true };
  if (leibles.length + reunionesDeLaCopia(copia.sections).length >= TOPE_DE_REUNIONES_DE_LA_COPIA) {
    return { ok: false, status: 400, error: `Hasta ${TOPE_DE_REUNIONES_DE_LA_COPIA} reuniones por documento: quita una antes de sumar otra.` };
  }
  const r = await prepararReunionParaElCliente({ sessionId: o.sessionId, clientId: o.clientId, actorEmail: o.actorEmail, exigir: "algo", destino: "este documento" });
  if (!r.ok) return r;
  // Por el chokepoint: si no quedó del cliente (otra persona la asignó entretanto), no entra.
  const [leida] = await getClientSessions(o.clientId, { ids: [o.sessionId] });
  if (!leida) return { ok: false, status: 409, error: "Esa reunión no quedó de este cliente: revísala en Sesiones." };
  return conLaCopiaBloqueada(o.canvasId, async (tx, sections) => {
    const ahora = reunionesDeLaEmpresaDeLaCopia(sections);
    const siguen = new Set((await getClientSessions(o.clientId, { ids: ahora })).map((s) => s.id));
    const deLaEmpresa = [...ahora.filter((id) => siguen.has(id) && id !== o.sessionId), o.sessionId];
    if (deLaEmpresa.length + reunionesDeLaCopia(sections).length > TOPE_DE_REUNIONES_DE_LA_COPIA) {
      return { ok: false as const, status: 400, error: `Hasta ${TOPE_DE_REUNIONES_DE_LA_COPIA} reuniones por documento: quita una antes de sumar otra.` };
    }
    await tx.projectCanvas.update({
      where: { id: o.canvasId },
      data: { sections: conReunionesDeLaEmpresaDeLaCopia(sections, deLaEmpresa) as unknown as Prisma.InputJsonValue },
    });
    return { ok: true as const };
  });
}

/**
 * GUARDAR LAS ELEGIDAS de una copia (el PUT de «Reuniones», al tildar y destildar). La regla es `conLasElegidas` (pura):
 * las del proyecto salen de la membresía y las de la empresa del chokepoint de la empresa, así que una id de otro cliente o
 * una sin dueño no entra por acá. Escribe con la fila bloqueada. Devuelve las que quedaron elegidas.
 */
export async function guardarLasElegidas(o: { projectId: string; canvasId: string; clientId: string; pedidas: readonly string[] }): Promise<string[]> {
  const { sessions } = await getProjectMemberSessions(o.projectId);
  const delProyecto = new Set(sessions.map((s) => s.id));
  const afuera = o.pedidas.filter((id) => !delProyecto.has(id));
  const delCliente = new Set(afuera.length ? (await getClientSessions(o.clientId, { ids: afuera })).map((s) => s.id) : []);
  return conLaCopiaBloqueada(o.canvasId, async (tx, sections) => {
    const r = conLasElegidas(sections, { pedidas: o.pedidas, delProyecto, delCliente });
    await tx.projectCanvas.update({ where: { id: o.canvasId }, data: { sections: r.sections as unknown as Prisma.InputJsonValue } });
    return r.reuniones;
  });
}

/** De las ids pedidas, las que de verdad son del proyecto. */
export async function reunionesDelProyecto(projectId: string, ids: readonly string[]): Promise<string[]> {
  const { sessions } = await getProjectMemberSessions(projectId);
  const delProyecto = new Set(sessions.map((s) => s.id));
  return ids.filter((id) => delProyecto.has(id));
}

/**
 * LO QUE EL EQUIPO CONTÓ EN EL RECUADRO DE LO QUE FALTA (revisión del 4 dic): queda como nota de la copia, rotulada con la
 * sección, así la próxima regeneración entera también lo lee (va en las notas del equipo) y se ve y se borra en «Contexto
 * adicional». Nunca frena la corrida.
 */
export async function guardarContextoDeLaSeccion(o: { projectId: string; canvasId: string; seccion: string; texto: string; porEmail: string | null }) {
  await prisma.notaDeContexto
    .create({
      data: {
        projectId: o.projectId,
        pieza: piezaDeLasNotas(o.canvasId),
        title: `Para «${o.seccion}» (lo que faltaba)`.slice(0, 200),
        content: o.texto,
        createdByEmail: o.porEmail,
      },
    })
    .catch((e: unknown) => console.warn("[artefactos] no se pudo guardar el contexto de la sección:", e instanceof Error ? e.message : e));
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
