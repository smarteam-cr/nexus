import "server-only";

/**
 * lib/handoff/lo-comprado-server.ts — leer LO COMPRADO de un proyecto (2026-12-03). SERVIDOR. Las reglas, el pedido a la
 * IA y el bloque de los generadores viven en `lo-comprado.ts` (puro). DECISIONS «Lo vendido manda: la reunión de handoff
 * es la fuente de lo comprado».
 *
 * ⛔ Invariante 1: las reuniones salen SOLO del chokepoint (`getProjectHandoffSessions`), con la política del handoff
 * (`linkFeedsHandoff`: la X del panel saca la reunión también de acá).
 *
 * Una lectura por HUELLA: mientras la reunión de handoff, el handoff escrito y las etiquetas no cambien, se devuelve la
 * guardada (una `AgentRun` con `agentSlug: "lo-comprado"`, sin agente: no hay fila en `Agent` que /analyze pueda
 * despachar). Sin reunión de handoff no se llama a la IA.
 */
import { createHash } from "node:crypto";
import type Anthropic from "@anthropic-ai/sdk";
import { prisma } from "@/lib/db/prisma";
import { getAnthropic } from "@/lib/anthropic";
import { conContextoDeIA, contextoDeIA } from "@/lib/ai/contexto-de-corrida";
import { getProjectHandoffSessions } from "@/lib/sessions/project-sources";
import { soloOcurridas } from "@/lib/sessions/ocurridas";
import { fetchTranscriptContent } from "@/lib/sessions/transcript";
import { loadHandoffContext } from "@/lib/canvas/load-canvas-context";
import { HUBSPOT_HUB_SLUGS, labelForTag } from "@/lib/tags/catalog";
import { linkFeedsHandoff } from "./session-relevance";
import {
  bloqueDeLoComprado,
  leerLoComprado,
  primerObjeto,
  MAX_REUNION_DE_HANDOFF,
  leerLoCompradoGuardado,
  pedidoDeLoComprado,
  reunionesDeHandoff,
  textoEnteroDeLaReunion,
  type EntradaDeLoComprado,
  type LectorDeLoComprado,
  type LoComprado,
  type ReunionLeida,
} from "./lo-comprado";

export const SLUG_DE_LO_COMPRADO = "lo-comprado";

/** Cambia cuando cambia el pedido: una lectura con otro pedido se vuelve a hacer. */
const VERSION_DEL_PEDIDO = "v5";

/** Las secciones del handoff que dicen qué se vendió (lo que se compara con la reunión). */
const SECCIONES_DE_ALCANCE = [
  "alcance_contratado",
  "acuerdos_promesas",
  "expectativas",
  "fuera_de_alcance",
  "desarrollo",
  "resultados_cliente",
  "estado_en_flight",
] as const;

/** La fecha de la reunión en Costa Rica (una de las 6 p. m. ya es «mañana» en UTC). */
const fechaYmd = (ms: number) => new Date(ms).toLocaleDateString("en-CA", { timeZone: "America/Costa_Rica" });

/**
 * ⭐ LA REUNIÓN DE HANDOFF ENTERA (sus notas y lo que se dijo, `textoEnteroDeLaReunion`). La leen esta lectura y el agente
 * del handoff. El id ya salió del chokepoint (quien llama lo trae de `getProjectHandoffSessions`). null sin texto.
 */
export async function textoDeLaReunionDeHandoff(sessionId: string, title: string): Promise<string | null> {
  const [notas, fila] = await Promise.all([
    fetchTranscriptContent(sessionId, title, { maxChars: 8_000 }),
    prisma.firefliesSession.findUnique({ where: { id: sessionId }, select: { transcript: true, summary: true } }),
  ]);
  /* El lector de siempre le pega el principio de la transcripción a las notas pobres («Transcript (extracto)») y, sin
     notas, entrega solo ese principio. Acá la transcripción va entera debajo: sin notas, solo el encabezado; con notas,
     sin el extracto. Así el principio no se lee dos veces. */
  const soloNotas = fila?.summary ? (notas ?? "").split("**Transcript (extracto):**")[0].trimEnd() : `### Sesión: ${title}`;
  const texto = textoEnteroDeLaReunion(soloNotas, fila?.transcript ?? null, MAX_REUNION_DE_HANDOFF);
  return texto.trim() ? texto : null;
}

/** Lo que lee la lectura, y su huella. `null` si el proyecto no existe. */
export async function entradaDeLoComprado(
  projectId: string,
): Promise<{ huella: string; huellaDeLasReuniones: string; clientId: string; entrada: EntradaDeLoComprado } | null> {
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: { name: true, tags: true, clientId: true, client: { select: { name: true } } },
  });
  if (!project) return null;
  const { sessions } = await getProjectHandoffSessions(projectId);
  // Una reunión de handoff alimenta el handoff por su título; la X del panel (handoffOverride=false) la saca.
  const candidatas = soloOcurridas(sessions).filter((s) => linkFeedsHandoff(s, true));
  const reuniones: Array<ReunionLeida & { texto: string }> = [];
  for (const s of reunionesDeHandoff(candidatas)) {
    const texto = await textoDeLaReunionDeHandoff(s.id, s.title).catch(() => null);
    if (texto?.trim()) reuniones.push({ id: s.id, titulo: s.title.trim(), fecha: fechaYmd(s.date), texto });
  }
  const hubs = (HUBSPOT_HUB_SLUGS as readonly string[]).filter((h) => project.tags.includes(h)).map((h) => ({ clave: h, nombre: labelForTag(h) }));
  const handoff = reuniones.length
    ? await loadHandoffContext(projectId, { onlyConfirmed: false, includeKeys: SECCIONES_DE_ALCANCE }).catch(() => "")
    : "";
  const entrada: EntradaDeLoComprado = { cliente: project.client.name, proyecto: project.name, reuniones, handoff, hubs };
  const deLasReuniones = reuniones.map((r) => [r.id, createHash("sha256").update(r.texto).digest("hex")]);
  const huella = createHash("sha256")
    .update(JSON.stringify({ v: VERSION_DEL_PEDIDO, reuniones: deLasReuniones, handoff, hubs: hubs.map((h) => h.clave) }))
    .digest("hex");
  const huellaDeLasReuniones = createHash("sha256").update(JSON.stringify({ v: VERSION_DEL_PEDIDO, reuniones: deLasReuniones })).digest("hex");
  return { huella, huellaDeLasReuniones, clientId: project.clientId, entrada };
}

/** La última lectura guardada del proyecto, sea cual sea su huella. */
async function ultimaGuardada(projectId: string): Promise<LoComprado | null> {
  const run = await prisma.agentRun.findFirst({
    where: { projectId, agentSlug: SLUG_DE_LO_COMPRADO, status: "DONE" },
    orderBy: { createdAt: "desc" },
    select: { output: true },
  });
  if (!run?.output) return null;
  try {
    return leerLoCompradoGuardado(JSON.parse(run.output));
  } catch {
    return null;
  }
}

/** Una lectura que falló con esta misma huella no se reintenta antes de una hora: si la IA falla, no se paga en cada vista. */
export const ESPERA_TRAS_UN_FALLO_MS = 60 * 60 * 1000;

async function fallóHacePoco(projectId: string, huella: string): Promise<boolean> {
  const run = await prisma.agentRun.findFirst({
    where: { projectId, agentSlug: SLUG_DE_LO_COMPRADO, status: "ERROR", createdAt: { gte: new Date(Date.now() - ESPERA_TRAS_UN_FALLO_MS) } },
    orderBy: { createdAt: "desc" },
    select: { output: true },
  });
  return !!run?.output?.includes(huella);
}

/**
 * LO GUARDADO, SIN LLAMAR A NADIE (la pantalla lo lee al abrir un documento: abrir no paga la IA). `alDia` dice si la
 * reunión, el handoff y las etiquetas siguen como cuando se leyó. Sin reunión de handoff, `sin-reunion` y al día.
 */
export async function loCompradoGuardado(projectId: string): Promise<{ loComprado: LoComprado | null; alDia: boolean }> {
  try {
    const e = await entradaDeLoComprado(projectId);
    if (!e) return { loComprado: null, alDia: true };
    if (e.entrada.reuniones.length === 0) return { loComprado: { estado: "sin-reunion", huella: e.huella }, alDia: true };
    const guardada = await ultimaGuardada(projectId);
    return { loComprado: guardada, alDia: !!guardada && guardada.huella === e.huella };
  } catch (err) {
    console.warn("[lo-comprado] no se pudo leer lo guardado:", err instanceof Error ? err.message : err);
    return { loComprado: null, alDia: true };
  }
}

/* Dos pantallas que piden la misma lectura a la vez no pagan dos veces (por proceso). */
const enCurso = new Map<string, Promise<LoComprado | null>>();

/**
 * ⭐ LO COMPRADO DEL PROYECTO. La guardada si la huella coincide; si no, la lee la IA y la guarda. Sin reunión de handoff,
 * `{ estado: "sin-reunion" }` sin llamar a nadie. null si el proyecto no existe o la IA falla. Nunca tira.
 */
export async function loCompradoDelProyecto(projectId: string, opts: { triggeredByEmail?: string | null } = {}): Promise<LoComprado | null> {
  try {
    const e = await entradaDeLoComprado(projectId);
    if (!e) return null;
    if (e.entrada.reuniones.length === 0) return { estado: "sin-reunion", huella: e.huella };
    const guardada = await ultimaGuardada(projectId);
    if (guardada && guardada.huella === e.huella) return guardada;
    /* Si la IA falla, lo comprado de la última lectura buena con las MISMAS reuniones sigue valiendo para los
       generadores: lo comprado sale de la reunión, no del handoff (revisión del 3 dic: sin esto, el CSE corregía el
       handoff, la IA estaba ocupada y el diagnóstico salía una hora sin límite). Lo que dice del handoff puede estar
       viejo: la pantalla no lo muestra si no está al día. */
    const respaldo = guardada?.estado === "leido" && guardada.huellaDeLasReuniones === e.huellaDeLasReuniones ? guardada : null;
    if (await fallóHacePoco(projectId, e.huella)) return respaldo;
    const clave = `${projectId}:${e.huella}`;
    const ya = enCurso.get(clave);
    if (ya) return ya;
    const p = leerYGuardar(projectId, e, opts.triggeredByEmail)
      .then((lc) => lc ?? respaldo)
      .finally(() => enCurso.delete(clave));
    enCurso.set(clave, p);
    return p;
  } catch (err) {
    console.warn("[lo-comprado] no se pudo leer:", err instanceof Error ? err.message : err);
    return null;
  }
}

async function leerYGuardar(
  projectId: string,
  e: { huella: string; huellaDeLasReuniones: string; clientId: string; entrada: EntradaDeLoComprado },
  /** Quién la pidió. Sin decirlo (los generadores), se hereda de la corrida que la llama: si la generó una persona, la
   * lectura es de esa persona (y se cobra como humana), no del sistema. */
  quien: string | null | undefined,
): Promise<LoComprado | null> {
  const triggeredByEmail = quien !== undefined ? quien : (contextoDeIA()?.triggeredByEmail ?? null);
  let respuesta: Anthropic.Messages.Message;
  try {
    respuesta = await conContextoDeIA(
      { agentSlug: SLUG_DE_LO_COMPRADO, clientId: e.clientId, projectId, triggeredByEmail, origen: "handoff/lo-comprado" },
      () => getAnthropic().messages.create(pedidoDeLoComprado(e.entrada)),
    );
  } catch (err) {
    console.warn("[lo-comprado] la IA falló:", err instanceof Error ? err.message : err);
    await guardarFallo(projectId, e, triggeredByEmail, err instanceof Error ? err.message : String(err));
    return null;
  }
  const texto = respuesta.content.map((b) => (b.type === "text" ? b.text : "")).join("");
  /* Una respuesta cortada por el tope, o sin un objeto que leer, NO es «no hay nada»: guardarla como lectura vacía callaba
     el aviso y dejaba a los generadores sin límite hasta que cambiara el handoff (revisión del 2026-12-03). */
  if (respuesta.stop_reason === "max_tokens" || primerObjeto(texto) === null) {
    console.warn(`[lo-comprado] respuesta ilegible (${respuesta.stop_reason}) para ${projectId}`);
    await guardarFallo(projectId, e, triggeredByEmail, respuesta.stop_reason === "max_tokens" ? "respuesta cortada por el tope" : "respuesta sin JSON");
    return null;
  }
  const lc = leerLoComprado(texto, {
    huella: e.huella,
    reuniones: e.entrada.reuniones,
    hubs: e.entrada.hubs.map((h) => h.clave),
    conHandoff: e.entrada.handoff.trim().length > 0,
  });
  if (lc.estado === "leido") lc.huellaDeLasReuniones = e.huellaDeLasReuniones;
  await prisma.agentRun
    .create({
      data: {
        agentId: null,
        agentSlug: SLUG_DE_LO_COMPRADO,
        clientId: e.clientId,
        projectId,
        status: "DONE",
        stepLabel: "Lo comprado, según la reunión de handoff",
        sourceSessionIds: e.entrada.reuniones.map((r) => r.id),
        output: JSON.stringify(lc),
        triggeredByEmail,
      },
    })
    .catch((err: unknown) => console.warn("[lo-comprado] no se pudo guardar:", err instanceof Error ? err.message : err));
  return lc;
}

async function guardarFallo(
  projectId: string,
  e: { huella: string; huellaDeLasReuniones: string; clientId: string; entrada: EntradaDeLoComprado },
  triggeredByEmail: string | null,
  motivo: string,
): Promise<void> {
  await prisma.agentRun
    .create({
      data: {
        agentId: null,
        agentSlug: SLUG_DE_LO_COMPRADO,
        clientId: e.clientId,
        projectId,
        status: "ERROR",
        stepLabel: "Lo comprado, según la reunión de handoff",
        sourceSessionIds: e.entrada.reuniones.map((r) => r.id),
        output: JSON.stringify({ huella: e.huella, error: motivo.slice(0, 300) }),
        triggeredByEmail,
      },
    })
    .catch(() => undefined);
}

/**
 * ⭐ EL BLOQUE DE LO COMPRADO para un generador (el diagnóstico, la Planificación o el cronograma). "" si no hay nada que
 * decir o si algo falla: la generación nunca se frena por esto.
 */
export async function bloqueDeLoCompradoDelProyecto(projectId: string, lector: LectorDeLoComprado): Promise<string> {
  return bloqueDeLoComprado(await loCompradoDelProyecto(projectId), lector);
}

