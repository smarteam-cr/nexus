/**
 * lib/artefactos/lanzar-copia-server.ts — LANZAR la generación de una copia con IA: tomar la corrida y correrla aparte.
 * SERVIDOR.
 *
 * Lo usan el botón «Generar» de una copia (app/api/projects/[projectId]/artefactos/[canvasId]/generar) y el conector de
 * Claude (`generar_documento` con una plantilla de «+ Nuevo artefacto», 16 dic). Antes vivía dentro de la ruta; se sacó para
 * que las dos puertas tomen la corrida igual (una sola por copia a la vez) y la cierren igual (DONE o ERROR con el motivo
 * humanizado). Las puertas (el acceso, la celda del tipo, qué sección) las pone quien llama, ANTES de lanzar.
 *
 * La corrida va con `agentId: null` y el `agentSlug` del medidor («artefacto:<tipo>»): los tipos nuevos no tienen fila en
 * `Agent`, y con fila /analyze podría despacharlos sin esta puerta.
 */
import "server-only";
import { prisma } from "@/lib/db/prisma";
import { humanizeAgentError } from "@/lib/agents/anthropic-error";
import { conContextoDeIA } from "@/lib/ai/contexto-de-corrida";
import { generarCopia } from "./generar-server";

/** Una corrida de esta copia empezada hace menos de esto se da por en curso. */
export const EN_CURSO_MS = 15 * 60_000;

/**
 * Toma la corrida de la copia (atómica: dos clics, o dos pestañas, no pagan dos corridas) y la corre aparte. null = esa
 * copia ya se está generando. El que llama ya comprobó el acceso y la celda.
 */
export async function lanzarGeneracionDeCopia(o: {
  projectId: string;
  clientId: string;
  canvasId: string;
  tipo: string;
  /** El nombre de la copia: es lo que muestra el centro de corridas. */
  nombre: string;
  quien: string | null;
  instrucciones?: string | null;
  seccion?: string | null;
  conComentarios?: boolean;
  /** De dónde vino (el medidor de IA): «artefactos/generar» o «conector-claude». */
  origen: string;
  /** Lo que se guarda con la corrida ya tomada y antes de correrla (la ruta: lo que la persona contó de una sección). */
  antesDeCorrer?: () => Promise<unknown>;
}): Promise<{ runId: string } | null> {
  const agentSlug = `artefacto:${o.tipo}`;
  const toma = await prisma.$transaction(
    async (tx) => {
      await tx.$queryRaw`SELECT id FROM "ProjectCanvas" WHERE id = ${o.canvasId} FOR UPDATE`;
      const enCurso = await tx.agentRun.findFirst({
        where: { projectId: o.projectId, agentSlug, status: "RUNNING", sectionLabel: o.canvasId, createdAt: { gte: new Date(Date.now() - EN_CURSO_MS) } },
        select: { id: true },
      });
      if (enCurso) return null;
      return tx.agentRun.create({
        data: {
          agentId: null,
          agentSlug,
          clientId: o.clientId,
          projectId: o.projectId,
          status: "RUNNING",
          // El nombre es lo que muestra el centro de corridas. El id de la copia dice cuál se está generando: varias
          // copias del mismo tipo conviven y comparten `agentSlug`.
          stepLabel: o.nombre,
          sectionLabel: o.canvasId,
          output: "{}",
          triggeredByEmail: o.quien,
        },
        select: { id: true },
      });
    },
    { maxWait: 5000, timeout: 10000 },
  );
  if (!toma) return null;
  await o.antesDeCorrer?.();

  const setPhase = (fase: string) => {
    prisma.agentRun.update({ where: { id: toma.id }, data: { currentPhase: fase } }).catch(() => {});
  };
  // Aparte, como el botón de siempre: la corrida la siguen el editor y el centro de corridas.
  void (async () => {
    try {
      const r = await conContextoDeIA(
        { agentSlug, agentRunId: toma.id, clientId: o.clientId, projectId: o.projectId, triggeredByEmail: o.quien, origen: o.origen },
        () =>
          generarCopia({
            projectId: o.projectId,
            canvasId: o.canvasId,
            agentRunId: toma.id,
            instrucciones: o.instrucciones ?? null,
            seccion: o.seccion ?? null,
            conComentarios: !!o.conComentarios,
            alFase: setPhase,
            porEmail: o.quien,
          }),
      );
      await prisma.agentRun.update({ where: { id: toma.id }, data: { status: "DONE", output: JSON.stringify({ sectionCount: r.sectionCount, comentariosAplicados: r.comentariosAplicados }) } }).catch(() => {});
    } catch (err) {
      console.error("[artefactos] generar:", err);
      await prisma.agentRun
        .update({ where: { id: toma.id }, data: { status: "ERROR", output: JSON.stringify({ error: humanizeAgentError(err) }) } })
        .catch(() => {});
    }
  })();
  return { runId: toma.id };
}
