import "server-only";

/**
 * lib/diseno-integracion/fuente-principal-server.ts — LA FUENTE PRINCIPAL del Diseño de la integración (Elías, 4 dic): la
 * reunión interna de handoff. SERVIDOR. El bloque lo arma `./mensaje.ts` (puro) y lo pega lib/artefactos/generar-server.ts
 * delante de lo demás que lee una copia.
 *
 * Cuál reunión (revisión del 4 dic, DECISIONS «Lo vendido manda»):
 *   1. La de handoff de ESTE proyecto: la misma que lee «lo comprado» (`getProjectHandoffSessions` + `linkFeedsHandoff`,
 *      así que la X del panel la saca).
 *   2. Solo si este proyecto no tiene ninguna, la de la EMPRESA por su título (`getClientSessions(clientId)`): en Cemaco la
 *      reunión «Sales & Service Handoff | CEMACO» está ligada a OTRO proyecto de la cuenta. Las que alguien sacó con la X en
 *      cualquier proyecto de la empresa no entran (`sacadasDelHandoffEnLaEmpresa`). El bloque le dice a la IA que no está
 *      ligada a este proyecto.
 * Qué reunión es de handoff lo decide la regla de título de siempre (`reunionesDeHandoff`): las dos más nuevas.
 *
 * ⛔ Invariante 1: las reuniones salen SOLO de los chokepoints, del cliente del PROYECTO de la copia.
 *
 * Los montos salen del texto antes de llegar al modelo (`quitarMontos`): la reunión es interna y nombra precios, y el
 * documento lo lee el cliente. Si algún proyecto del cliente ya tiene una lectura de «lo comprado» de ESA misma reunión, se
 * suma (sin pagar una nueva).
 */
import { prisma } from "@/lib/db/prisma";
import { getClientSessions, getProjectHandoffSessions, sacadasDelHandoffEnLaEmpresa } from "@/lib/sessions/project-sources";
import { soloOcurridas } from "@/lib/sessions/ocurridas";
import { linkFeedsHandoff } from "@/lib/handoff/session-relevance";
import { bloqueDeLoComprado, leerLoCompradoGuardado, quitarMontos, reunionesDeHandoff, type LoComprado } from "@/lib/handoff/lo-comprado";
import { SLUG_DE_LO_COMPRADO, textoDeLaReunionDeHandoff } from "@/lib/handoff/lo-comprado-server";
import { avisoSinLaReunionDeHandoff, bloqueDeLaFuentePrincipal, type ReunionDeHandoffLeida } from "./mensaje";

/** Cuántas reuniones del cliente se miran para encontrar la de handoff (solo título y fecha: es liviano). */
const REUNIONES_QUE_SE_MIRAN = 1000;

/** La fecha de la reunión en Costa Rica. */
const fechaYmd = (ms: number) => new Date(ms).toLocaleDateString("en-CA", { timeZone: "America/Costa_Rica" });

export interface FuentePrincipal {
  /** El bloque de la reunión que manda (con la lectura de lo comprado, si la hay). "" sin reunión. */
  texto: string;
  /** Sin reunión de handoff: el aviso para la IA (no manda nada; las elegidas siguen siendo lo principal). "" con reunión. */
  aviso: string;
  /** De dónde salió: de este proyecto, de la empresa por título, o de ninguna parte. */
  origen: "proyecto" | "empresa" | null;
  /** Las reuniones que leyó: van a `sourceSessionIds` de la corrida, y no se vuelven a leer como material. */
  sesionesUsadas: string[];
}

/**
 * La lectura de «lo comprado» más reciente de un proyecto del cliente que salió de una de ESTAS reuniones. Sin llamar a la
 * IA: si no hay ninguna, no se suma nada.
 */
async function loCompradoDeEstasReuniones(clientId: string, ids: readonly string[]): Promise<LoComprado | null> {
  if (!ids.length) return null;
  const runs = await prisma.agentRun.findMany({
    where: { agentSlug: SLUG_DE_LO_COMPRADO, status: "DONE", project: { clientId } },
    orderBy: { createdAt: "desc" },
    take: 20,
    select: { output: true },
  });
  const buscadas = new Set(ids);
  for (const r of runs) {
    let lc: LoComprado | null = null;
    try {
      lc = r.output ? leerLoCompradoGuardado(JSON.parse(r.output)) : null;
    } catch {
      lc = null;
    }
    if (lc?.estado === "leido" && lc.reuniones.some((x) => buscadas.has(x.id))) return lc;
  }
  return null;
}

async function leer(sesiones: ReadonlyArray<{ id: string; title: string; date: number }>) {
  const leidas: Array<ReunionDeHandoffLeida & { id: string }> = [];
  for (const s of reunionesDeHandoff(sesiones)) {
    const texto = await textoDeLaReunionDeHandoff(s.id, s.title).catch(() => null);
    if (texto?.trim()) leidas.push({ id: s.id, titulo: s.title.trim(), fecha: fechaYmd(s.date), texto: quitarMontos(texto) });
  }
  return leidas;
}

export async function fuentePrincipalDelDiseno(o: { clientId: string; projectId: string }): Promise<FuentePrincipal> {
  // 1. La de ESTE proyecto, con la política del handoff (la X la saca).
  const { sessions } = await getProjectHandoffSessions(o.projectId);
  let leidas = await leer(soloOcurridas(sessions).filter((s) => linkFeedsHandoff(s, true)));
  let origen: FuentePrincipal["origen"] = leidas.length ? "proyecto" : null;
  // 2. Si no tiene, la de la empresa por su título, sin las que alguien sacó con la X en cualquier proyecto.
  if (!leidas.length) {
    const [todas, sacadas] = await Promise.all([getClientSessions(o.clientId, { take: REUNIONES_QUE_SE_MIRAN }), sacadasDelHandoffEnLaEmpresa(o.clientId)]);
    leidas = await leer(soloOcurridas(todas).filter((s) => !sacadas.has(s.id)));
    origen = leidas.length ? "empresa" : null;
  }
  if (!origen) return { texto: "", aviso: avisoSinLaReunionDeHandoff(), origen: null, sesionesUsadas: [] };
  const ids = leidas.map((r) => r.id);
  const lc = await loCompradoDeEstasReuniones(o.clientId, ids).catch(() => null);
  const texto = [bloqueDeLaFuentePrincipal(leidas, { deLaEmpresa: origen === "empresa" }), bloqueDeLoComprado(lc, "integration-design")]
    .filter((t) => t.trim())
    .join("\n\n");
  return { texto, aviso: "", origen, sesionesUsadas: ids };
}
