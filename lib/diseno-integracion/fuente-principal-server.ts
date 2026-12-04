import "server-only";

/**
 * lib/diseno-integracion/fuente-principal-server.ts — LA FUENTE PRINCIPAL del Diseño de la integración (Elías, 4 dic): la
 * reunión interna de handoff del CLIENTE, buscada en toda la empresa. SERVIDOR. El bloque lo arma `./mensaje.ts` (puro) y
 * lo pega lib/artefactos/generar-server.ts delante de lo demás que lee una copia.
 *
 * ⛔ Invariante 1: las reuniones salen SOLO del chokepoint de la empresa (`getClientSessions(clientId)`, que ya corta las
 * que no ocurrieron), del cliente del PROYECTO de la copia. Se busca en la empresa y no en el proyecto a propósito: en
 * Cemaco la reunión «Sales & Service Handoff | CEMACO» está ligada a OTRO proyecto de la cuenta. Qué reunión es la de
 * handoff lo decide la regla de título de siempre (`reunionesDeHandoff`, lib/handoff/lo-comprado.ts): las dos más nuevas.
 *
 * Los montos salen del texto antes de llegar al modelo (`quitarMontos`): la reunión es interna y nombra precios, y el
 * documento lo lee el cliente. Si alguno de los proyectos del cliente ya tiene una lectura de «lo comprado» de ESA misma
 * reunión, se suma (sin pagar una nueva).
 */
import { prisma } from "@/lib/db/prisma";
import { getClientSessions } from "@/lib/sessions/project-sources";
import { soloOcurridas } from "@/lib/sessions/ocurridas";
import { bloqueDeLoComprado, leerLoCompradoGuardado, quitarMontos, reunionesDeHandoff, type LoComprado } from "@/lib/handoff/lo-comprado";
import { SLUG_DE_LO_COMPRADO, textoDeLaReunionDeHandoff } from "@/lib/handoff/lo-comprado-server";
import { bloqueDeLaFuentePrincipal, type ReunionDeHandoffLeida } from "./mensaje";

/** Cuántas reuniones del cliente se miran para encontrar la de handoff (solo título y fecha: es liviano). */
const REUNIONES_QUE_SE_MIRAN = 1000;

/** La fecha de la reunión en Costa Rica. */
const fechaYmd = (ms: number) => new Date(ms).toLocaleDateString("en-CA", { timeZone: "America/Costa_Rica" });

export interface FuentePrincipal {
  /** El bloque para el mensaje (con la lectura de lo comprado, si la hay). Nunca vacío: sin reunión, lo dice. */
  texto: string;
  /** Las reuniones que leyó: van a `sourceSessionIds` de la corrida. */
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

export async function fuentePrincipalDelDiseno(clientId: string): Promise<FuentePrincipal> {
  const sesiones = soloOcurridas(await getClientSessions(clientId, { take: REUNIONES_QUE_SE_MIRAN }));
  const leidas: Array<ReunionDeHandoffLeida & { id: string }> = [];
  for (const s of reunionesDeHandoff(sesiones)) {
    const texto = await textoDeLaReunionDeHandoff(s.id, s.title).catch(() => null);
    if (texto?.trim()) leidas.push({ id: s.id, titulo: s.title.trim(), fecha: fechaYmd(s.date), texto: quitarMontos(texto) });
  }
  const ids = leidas.map((r) => r.id);
  const lc = await loCompradoDeEstasReuniones(clientId, ids).catch(() => null);
  const texto = [bloqueDeLaFuentePrincipal(leidas), bloqueDeLoComprado(lc, "integration-design")].filter((t) => t.trim()).join("\n\n");
  return { texto, sesionesUsadas: ids };
}
