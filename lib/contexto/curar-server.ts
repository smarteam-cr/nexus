/**
 * lib/contexto/curar-server.ts — elegir o sacar reuniones del «Contexto adicional» de UN documento de un proyecto.
 * SERVER-ONLY. Sin IA.
 *
 * Era el cuerpo de POST /api/projects/[projectId]/contexto/[pieza]/sessions (2026-09-28); se mudó acá el 2026-12-04 para
 * que el conector de Claude (lib/conector-claude) use la MISMA regla, con la persona explícita. Quien llama ya verificó
 * el acceso al proyecto y la celda de generar del documento (`guardContextoDelDocumento` en la ruta; el conector, con la
 * persona). La regla de qué se escribe en la columna del documento es `valorDelAfinado` (lib/sessions/destinos-de-contexto.ts).
 *
 * ⛔ Invariante 1: toda reunión pasa por `prepararVinculosManuales` (lib/sessions/agregar-sesion.ts), que rechaza una de
 * otra empresa y adopta la que todavía no es del proyecto. Con varias, se validan TODAS antes de escribir.
 */
import "server-only";
import { prisma } from "@/lib/db/prisma";
import { prepararVinculosManuales } from "@/lib/sessions/agregar-sesion";
import { COLUMNA_DEL_DESTINO, valorDelAfinado } from "@/lib/sessions/destinos-de-contexto";
import type { DocumentoConContexto } from "@/lib/contexto/documento";

export type ResultadoDelContexto = { ok: true } | { ok: false; error: string; status: number };

export async function curarElContexto(q: {
  doc: DocumentoConContexto;
  projectId: string;
  clientId: string;
  ids: readonly string[];
  feeds: boolean;
  sugeridas: ReadonlySet<string>;
  desestimar: boolean;
  actorEmail: string | null;
}): Promise<ResultadoDelContexto> {
  const { doc, projectId, ids, feeds, sugeridas, desestimar } = q;
  const prep = await prepararVinculosManuales({ sessionIds: [...ids], projectId, clientId: q.clientId, quiereIncluir: feeds, actorEmail: q.actorEmail });
  if (!prep.ok) return { ok: false, error: prep.error, status: prep.status };

  // La columna de ESTE documento (COLUMNA_DEL_DESTINO): cada uno guarda su afinado por separado.
  const columna = COLUMNA_DEL_DESTINO[doc.destino];
  const valor = (sessionId: string) => valorDelAfinado(doc.destino, { feeds, desestimar, sugerida: sugeridas.has(sessionId) });

  if (!feeds) {
    /* La X (`null` en los seis, `false` en la exploración) o «Descartar» (`false`). `updateMany` por si
       el clasificador borró el vínculo entre medio: sacar lo que ya no está no es error. */
    await prisma.$transaction(ids.map((sessionId) => prisma.sessionProject.updateMany({ where: { sessionId, projectId }, data: { [columna]: valor(sessionId) } })));
    return { ok: true };
  }

  await prisma.$transaction(
    ids.map((sessionId) =>
      /* Solo en la exploración: deshacer la X de una sugerida (reunión con el cliente que nadie tocó)
         vuelve el afinado vacío, como estaba, y no «agregada a mano». */
      valor(sessionId) === null
        ? prisma.sessionProject.updateMany({ where: { sessionId, projectId }, data: { [columna]: null, included: true } })
        : prisma.sessionProject.upsert({
            where: { sessionId_projectId: { sessionId, projectId } },
            create: { sessionId, projectId, source: "manual", [columna]: true },
            /* Solo el afinado de ESTE documento: los demás no se tocan (tampoco `source`: la X después tiene que
               poder soltar el candado). Elegirla resucita un tombstone (`included=false`) — sin eso quedaría
               elegida y sin alimentar nada. Una elegida de antes del piso del proyecto se lee igual: el lector
               la exime del piso en ESTE documento (`getProjectDocumentSessions`). */
            update: { [columna]: true, included: true },
          }),
    ),
  );
  return { ok: true };
}
