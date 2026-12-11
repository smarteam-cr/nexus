/**
 * lib/cs/watchdog.ts
 *
 * RUNNER del watchdog de Éxito del cliente (agente "agent-cs-watchdog"):
 * tria los cambios del cronograma + sesiones + señales HubSpot de UN proyecto y
 * persiste alertas (CsAlert) para la líder de CS. NUNCA muta datos del proyecto:
 * una sola llamada a Claude sin tools; el runner solo escribe CsAlert, marca
 * eventos procesados y cierra el AgentRun. Best-effort en todos los disparos
 * automáticos (patrón regenerate-progress: un fallo queda en el run, no tumba nada).
 *
 * 4 vías de disparo (convergen en runWatchdogForProject):
 *  1. Debounce por eventos: proyectos con TimelineEvent sin procesar cuyo evento
 *     más nuevo tiene >15 min (batch "quiesced"). Claim atómico por updateMany.
 *  2. Sweep diario: pre-filtro determinístico (solo proyectos con algo nuevo).
 *  3. Manual: POST /api/cs/watchdog/run (funciona en dev, sin cron). Por cliente o
 *     proyecto lo pide cualquier interno con acceso al cliente (D14, 2026-10-05).
 *  4. Al entrar: abrir la ficha de un cliente o su cuenta en Éxito del cliente lo
 *     corre si hace más de 48 h que no corre para ese cliente (D14). Las vías 3 y 4
 *     por cliente pasan por lib/cs/vigia-por-cliente.ts (una corrida a la vez por
 *     cliente, 10 min entre pedidos a mano).
 *
 * ⛔ El interruptor de la base (CsSettings.watchdogEnabled) frena LAS CUATRO: se mira
 * acá adentro, en el punto donde convergen, así ninguna vía nueva nace sin él.
 */
import { prisma } from "@/lib/db/prisma";
import { Prisma } from "@prisma/client";
import type { CsAlertCategory, CsAlertSeverity } from "@prisma/client";
import type Anthropic from "@anthropic-ai/sdk";
import { anthropic } from "@/lib/anthropic";
import type { ManejadorDeLote } from "@/lib/ai/lotes-manejadores";
import { DIAS_PARA_VOLVER_A_TRIAR, entradaPorLote, VIGIA_AL_ENTRAR_POR_LOTE, VIGIA_BARRIDO_POR_LOTE, VIGIA_CACHEA_EL_PROMPT, VIGIA_NO_REPITE_SIN_CAMBIOS } from "@/lib/ai/ahorro";
import { debeVolverATriar, huellaDeLaCorrida, huellaDelBarrido, type MotivosDelBarrido } from "./vigia-barrido";
import { conContextoDeIA } from "@/lib/ai/contexto-de-corrida";
import { quedaPresupuestoAutomatico } from "@/lib/ai/guardia-de-presupuesto";
import { MS_SIN_LATIDO_PARA_COLGADA } from "@/lib/agents/run-colgada";
import { buildWatchdogContext, type WatchdogContext } from "./watchdog-context";
import { claimDateKey, SIN_TURNO } from "@/lib/jobs/registry";
import { crDateParts, WEEKDAYS_MON_FRI } from "@/lib/jobs/time";
import { CS_CLIENT_WHERE } from "@/lib/clients/kind";
import { PROYECTO_DE_CARTERA_WHERE, proyectoDeCarteraWhere } from "@/lib/projects/scope";
import { leerPartner } from "./lectura-partner";
import {
  esAvisoDeRenovacion,
  evidenciaJuntoALaRegla,
  PREFIJO_DE_RENOVACION,
  juntarEvidencia,
  esPorCita,
  llaveDelVigia,
  mismaCitaVerificada,
  queHacerConLaRedeteccion,
  razonJuntoALaRegla,
} from "./alertas-reglas";
import { PREFIJO_DE_LA_LECTURA } from "./alertas-de-la-lectura";
import { hayDeudaDelCliente, resumirFacturacion } from "./facturacion-de-la-cuenta";
import { CATEGORIAS_QUE_PINTAN, citaEnElTexto, citaPedida, hablanteDeLaCita } from "./cita-de-alerta";
import type { CorreoLeido } from "./watchdog-cuenta";
import { whereBelongsToClient } from "@/lib/sessions/project-sources";
import { buildInternalDomainsSet } from "@/lib/sessions/categorize";
import { esReunionDePuertasAdentro } from "@/lib/sessions/candidatas-internas";
import { riesgosRecientes } from "@/lib/seguimiento/hechos-server";
import { hablanteDelEquipo } from "@/lib/seguimiento/hechos/salida";
import { alertaConLaCita } from "./aviso-del-equipo";
import { ALERTAS_DE_LA_CUENTA } from "./proyecto-en-marcha";
import { alertasApagadasPorMarcha, cerrarAlertasApagadas, marchaDeLosProyectos } from "./proyecto-en-marcha-server";
import { CLIENTE_NO_EXCLIENTE_WHERE } from "./exclientes";
import { esCuentaExcliente } from "./exclientes-server";
import { razonDelRiesgo } from "./propuestas-del-vigia";


const AGENT_ID = "agent-cs-watchdog";
const AGENT_SLUG = "cs-watchdog";
const DEBOUNCE_MS = 15 * 60 * 1000; // el batch debe estar "quieto" 15 min
const MAX_PROJECTS_PER_DEBOUNCE_TICK = 5;
const MAX_PROJECTS_PER_SWEEP = 10;
const COLD_DAYS_THRESHOLD = 21;
const DAY_MS = 24 * 60 * 60 * 1000;

/* "Run muerto" se define UNA vez, en lib/agents/run-colgada.ts, y este reaper la reusa. El
   número era el mismo (30 min) escrito acá por su cuenta; el problema no era el valor sino que
   cada familia tuviera el suyo — así el agente de cronograma quedó 23 días colgado porque
   nadie lo había anotado en ninguna lista. Si el umbral se mueve, se mueve para todos. */
const STALE_CLAIM_MS = MS_SIN_LATIDO_PARA_COLGADA; // claim sin cerrar = run muerto → liberar
const MAX_ERROR_RUNS_PER_HOUR = 3; // backoff: proyecto con 3 runs ERROR/hora se saltea

// Mutex por proyecto EN PROCESO (server Node persistente): evita que manual +
// debounce/sweep solapados dupliquen alertas (el dedup findFirst→create no es
// atómico a propósito — dedupeKey no-unique para permitir reaparición post-RESOLVED).
// ⚠ NO coordina entre las 2 máquinas que comparten la DB: la convención operativa
// es que CS_WATCHDOG_ENABLED=1 esté prendido en UNA sola instancia (prod). Un
// disparo manual desde la otra PC en la misma ventana puede duplicar una alerta
// (se mergea al siguiente run por dedupeKey — daño acotado).
const projectLocks = new Map<string, Promise<unknown>>();

const CATEGORIES = new Set<string>([
  "TIMELINE_OVERDUE", "TASK_MODIFICATION", "SESSION_MISSED", "PIPELINE_MISMATCH",
  "ENGAGEMENT_COLD", "SUPPORT_TICKETS", "RENEWAL_RISK", "CHURN_RISK",
  "EXPANSION_OPPORTUNITY", "PROACTIVE_ACTION", "OTHER",
  // CS360:
  "ADOPTION_RISK", "LICENSE_UNUSED", "PROJECT_BLOCKED",
  // Ciclo de vida:
  "STAGE_STALLED",
  // Éxito del cliente, 2026-10-09: con la frase verificada pinta el color de la cuenta.
  "QUEJA",
]);
const LOW_UUS_THRESHOLD = 35; // score de uso bajo (0-100) — candidato si además renueva pronto

// Categorías de CUENTA (no de proyecto): el hecho es del cliente (uso, licencias,
// renovación, frialdad) — dedupean por clientId para que un cliente con 3 proyectos
// no genere 3 alertas idénticas.
const ACCOUNT_CATEGORIES = ALERTAS_DE_LA_CUENTA;
const SEVERITIES = ["LOW", "MEDIUM", "HIGH"] as const;
const sevRank = (s: string) => SEVERITIES.indexOf(s as (typeof SEVERITIES)[number]);

export interface WatchdogRunResult {
  status: "ok" | "skipped" | "error";
  reason?: string;
  projectId: string;
  runId?: string;
  created?: number;
  merged?: number;
  suppressed?: number;
}

interface ParsedAlert {
  category: CsAlertCategory;
  severity: CsAlertSeverity;
  title: string;
  reason: string;
  suggestedAction: string | null;
  fingerprint: string;
  evidence: Record<string, unknown>;
}

/** Parsea la salida del agente. LANZA si el output es malformado (sin JSON, JSON
 *  inválido o sin array `alerts`) — distinto de un `alerts: []` genuino — para que
 *  el catch libere el claim y el batch se reintente en vez de consumirse sin triage. */
function parseAlerts(rawText: string): ParsedAlert[] {
  const jsonMatch = rawText.match(/\{[\s\S]*\}/);
  if (!jsonMatch) throw new Error("output del agente sin JSON");
  let parsed: { alerts?: unknown };
  try {
    parsed = JSON.parse(jsonMatch[0]) as { alerts?: unknown };
  } catch {
    throw new Error("output del agente con JSON inválido");
  }
  if (!Array.isArray(parsed.alerts)) throw new Error("output del agente sin array `alerts`");
  const out: ParsedAlert[] = [];
  for (const raw of parsed.alerts) {
    const a = raw as Record<string, unknown>;
    const category = typeof a.category === "string" && CATEGORIES.has(a.category) ? a.category : null;
    const severity = typeof a.severity === "string" && sevRank(a.severity) >= 0 ? a.severity : null;
    const title = typeof a.title === "string" ? a.title.trim().slice(0, 140) : "";
    const reason = typeof a.reason === "string" ? a.reason.trim() : "";
    if (!category || !severity || !title || !reason) continue; // alerta malformada → se descarta
    const fingerprint =
      typeof a.fingerprint === "string" && a.fingerprint.trim()
        ? a.fingerprint.trim().slice(0, 120)
        : title.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 60);
    out.push({
      category: category as CsAlertCategory,
      severity: severity as CsAlertSeverity,
      title,
      reason,
      suggestedAction: typeof a.suggestedAction === "string" && a.suggestedAction.trim() ? a.suggestedAction.trim() : null,
      fingerprint,
      evidence: a.evidence && typeof a.evidence === "object" && !Array.isArray(a.evidence) ? (a.evidence as Record<string, unknown>) : {},
    });
  }
  return out.slice(0, 6); // techo duro por si el agente desobedece el máx del prompt
}

/**
 * La frase del cliente de una queja o un retraso, buscada tal cual en la reunión o el correo que cita el agente
 * (2026-10-09, lib/cs/cita-de-alerta.ts). Verificada, queda en `evidence.cita` con `verificada: true` y pinta el
 * color de la cuenta; si no aparece, o la reunión es de puertas adentro (no es el cliente quien habla), queda en
 * `evidence.citaSinVerificar` y la alerta se ve igual, sin pintar.
 *
 * La reunión se busca por el chokepoint de pertenencia (`whereBelongsToClient`): una reunión de otro cliente no
 * verifica nada, aunque el agente la cite. Una QUEJA cuya frase está en el turno de alguien de Smarteam
 * (`hablanteDelEquipo`) pasa a AVISO DEL EQUIPO (2026-10-29): lo que dice el equipo no es una queja del cliente, aunque
 * le llegue al vigía como riesgo de la lectura (memoria de la cuenta, etapa 6).
 */
async function verificarCitas(
  alerts: ParsedAlert[],
  i: { clientId: string; correos: ReadonlyMap<string, CorreoLeido> },
): Promise<ParsedAlert[]> {
  const conCita = alerts.filter((a) => CATEGORIAS_QUE_PINTAN.has(a.category) && citaPedida(a.evidence));
  if (conCita.length === 0) return alerts;
  const ids = [...new Set(conCita.map((a) => citaPedida(a.evidence)!.sessionId).filter((x): x is string => !!x))];
  const conQuejaDeReunion = conCita.some((a) => a.category === "QUEJA" && !!citaPedida(a.evidence)?.sessionId);
  const [sesiones, categorias, equipo] = await Promise.all([
    ids.length
      ? prisma.firefliesSession.findMany({
          where: { AND: [whereBelongsToClient(i.clientId), { id: { in: ids } }] },
          select: { id: true, title: true, date: true, transcript: true, participants: true, organizerEmail: true, minute: { select: { summary: true } } },
        })
      : Promise.resolve([]),
    prisma.sessionCategory.findMany({ select: { domains: true, kind: true } }),
    conQuejaDeReunion ? prisma.teamMember.findMany({ select: { name: true } }).then((t) => t.map((x) => x.name).filter((n): n is string => !!n?.trim())) : Promise.resolve([] as string[]),
  ]);
  const propios = buildInternalDomainsSet(categorias);
  const porId = new Map(sesiones.map((s) => [s.id, s]));
  return alerts.map((a) => {
    const pedida = CATEGORIAS_QUE_PINTAN.has(a.category) ? citaPedida(a.evidence) : null;
    if (!pedida) return a;
    const { cita: _pedida, ...resto } = a.evidence as Record<string, unknown> & { cita?: unknown };
    void _pedida;
    let verificada: Record<string, unknown> | null = null;
    let avisoDe: string | null = null;
    if (pedida.correoId) {
      const c = i.correos.get(pedida.correoId);
      if (c && citaEnElTexto(pedida.texto, `${c.asunto}
${c.texto}`)) {
        verificada = { texto: pedida.texto, fuente: "correo", id: pedida.correoId, fecha: c.fecha, titulo: c.asunto || null };
      }
    } else if (pedida.sessionId) {
      const s = porId.get(pedida.sessionId);
      const interna = s ? esReunionDePuertasAdentro({ participants: s.participants, organizerEmail: s.organizerEmail }, propios) : true;
      if (s && !interna) {
        const fuente = citaEnElTexto(pedida.texto, s.transcript) ? "reunion" : citaEnElTexto(pedida.texto, s.minute?.summary) ? "minuta" : null;
        const hablante = fuente === "reunion" && a.category === "QUEJA" ? hablanteDeLaCita(pedida.texto, s.transcript) : null;
        const laDijoSmarteam = !!hablante && hablanteDelEquipo(hablante, equipo) === true;
        if (fuente) verificada = { texto: pedida.texto, fuente, id: s.id, fecha: s.date.toISOString().slice(0, 10), titulo: s.title };
        if (fuente && laDijoSmarteam) avisoDe = hablante;
      }
    }
    return alertaConLaCita(a, { evidencia: resto, textoPedido: pedida.texto, verificada, avisoDe });
  });
}

/** Por qué vía se disparó una corrida (informativo: va en el stepLabel). */
export type DisparoDelVigia = "debounce" | "sweep" | "manual" | "entrada";

/** Corre el watchdog para UN proyecto. `trigger` es informativo (stepLabel).
 *  Serializado por proyecto vía mutex en-proceso: un manual + debounce/sweep
 *  solapados corren uno tras otro, así el segundo VE las alertas del primero
 *  y el dedup mergea en vez de duplicar.
 *  `quien` = el correo de la persona que la pidió a mano: su gasto va al presupuesto
 *  HUMANO (lib/ai/presupuesto.ts). Sin él (automática), al automático.
 *  `huellaDelBarrido` = la de los motivos con que entró al barrido (lib/cs/vigia-barrido.ts): queda en el output para
 *  no volver a triarlo mañana si nada cambió. */
export async function runWatchdogForProject(
  projectId: string,
  trigger: DisparoDelVigia,
  opciones: { quien?: string | null; huellaDelBarrido?: string | null } = {},
): Promise<WatchdogRunResult> {
  const prev = projectLocks.get(projectId) ?? Promise.resolve();
  const next = prev.catch(() => {}).then(() => runForProjectInner(projectId, trigger, opciones.quien ?? null, opciones.huellaDelBarrido ?? null));
  projectLocks.set(projectId, next);
  try {
    return await next;
  } finally {
    if (projectLocks.get(projectId) === next) projectLocks.delete(projectId);
  }
}

/** Lo que tiene que estar para triar un proyecto: el vigía prendido, el proyecto de cartera y el agente sembrado. */
async function prepararElTriaje(projectId: string): Promise<
  | { ok: true; project: { id: string; clientId: string; healthStatusOverride: unknown; healthProposed: unknown }; systemPrompt: string }
  | { ok: false; reason: string }
> {
  /* El interruptor de la base, ANTES de leer nada (D14, Elías 2026-10-05: «sigue frenando TODO»).
     Hasta entonces lo miraban el debounce, el sweep y la ruta del sweep, y la corrida manual por
     proyecto lo salteaba a propósito. Acá, donde convergen las cuatro vías, ninguna lo puede
     olvidar; y una corrida que esperaba turno en el mutex lo vuelve a mirar al arrancar. */
  if (!(await watchdogEnabled())) return { ok: false, reason: "vigia_apagado" };

  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: { id: true, clientId: true, healthStatusOverride: true, healthProposed: true },
  });
  if (!project) return { ok: false, reason: "no_project" };

  /* ¿Este proyecto es cartera de Customer Success?
     El gate va ACÁ y no en cada disparador porque las tres vías (debounce, sweep, manual)
     convergen en esta función: filtrando en una sola no se puede olvidar en otra. El sweep
     ya venía filtrado —sale de loadPortfolio—, pero el debounce agrupa TimelineEvent sin
     mirar nada y el manual recibe un projectId de la URL. Un desarrollo con cronograma le
     generaría alertas de éxito del cliente a un CSE que no lo lleva. */
  const esCartera = await prisma.project.findFirst({
    where: proyectoDeCarteraWhere({ id: projectId }),
    select: { id: true },
  });
  if (!esCartera) return { ok: false, reason: "no_es_cartera_cs" };
  // Un excliente confirmado no recibe alertas (lib/cs/exclientes.ts), venga de donde venga la corrida.
  if (await esCuentaExcliente(project.clientId)) return { ok: false, reason: "excliente" };
  /* Las alertas de riesgo solo miran proyectos EN MARCHA (2026-10-29, lib/cs/proyecto-en-marcha.ts): uno que no arrancó
     (Kaizen: creado y sin kickoff ni fecha) o bloqueado sin que el freno sea nuestro no se tría. Acá y no solo en el barrido, por la
     misma razón que el gate de cartera: las cuatro vías pasan por esta función. */
  const marcha = (await marchaDeLosProyectos([projectId], crDateParts(new Date()).dateKey)).get(projectId);
  if (marcha && marcha.estado !== "en-marcha") return { ok: false, reason: `proyecto_${marcha.estado.replace("-", "_")}` };

  const agent = await prisma.agent.findUnique({ where: { id: AGENT_ID }, select: { systemPrompt: true } });
  if (!agent) return { ok: false, reason: "agent_not_seeded" };
  return { ok: true, project, systemPrompt: agent.systemPrompt };
}

/**
 * El pedido al agente. El prompt (~2.000 tokens, el mismo para todos los proyectos) va con `cache_control`
 * (`VIGIA_CACHEA_EL_PROMPT`, lib/ai/ahorro.ts): en el barrido, el primer proyecto lo escribe y los demás lo leen a 0,1.
 */
export function pedidoDelVigia(systemPrompt: string, serialized: string): Anthropic.Messages.MessageCreateParamsNonStreaming {
  return {
    model: "claude-sonnet-4-6",
    max_tokens: 2500,
    system: VIGIA_CACHEA_EL_PROMPT ? [{ type: "text", text: systemPrompt, cache_control: { type: "ephemeral" } }] : systemPrompt,
    messages: [
      {
        role: "user",
        content: `${serialized}\n\nTría este proyecto según tus instrucciones. Devuelve SOLO el JSON.`,
      },
    ],
  };
}

/** El texto de la respuesta del agente. LANZA si se cortó: una alerta a medias no se guarda. */
function textoDeLaRespuesta(msg: Anthropic.Messages.Message): string {
  if (msg.stop_reason === "max_tokens") throw new Error("output del agente truncado (max_tokens)");
  return msg.content
    .map((b) => (b.type === "text" ? (b as { text: string }).text : ""))
    .join("")
    .trim();
}

/**
 * EN_RIESGO propuesto→confirmado (determinista, NO lo decide el LLM).
 * riskCandidate = las señales duras que antes derivaban EN_RIESGO directo
 * (fases vencidas / estancado, con las alarmas de cronograma APLICANDO).
 * El sistema PROPONE (Project.healthProposed) y el CSE confirma/descarta en
 * /health-proposal. Si la señal desaparece, la propuesta caduca sola acá.
 */
async function ponerAlDiaElRiesgoPropuesto(
  project: { id: string; healthStatusOverride: unknown; healthProposed: unknown },
  s: WatchdogContext["summary"],
  runId: string,
): Promise<void> {
  if (!s) return;
  if (s.riskCandidate && !project.healthStatusOverride && !project.healthProposed) {
    await prisma.project.update({
      where: { id: project.id },
      data: {
        healthProposed: "EN_RIESGO",
        // La misma frase que muestra la lista de «Propuestas del vigía» (que la vuelve a armar con las señales de hoy).
        healthProposedReason: razonDelRiesgo(s),
        healthProposedAt: new Date(),
        healthProposedByRunId: runId,
      },
    });
  } else if (!s.riskCandidate && project.healthProposed) {
    await prisma.project.update({
      where: { id: project.id },
      data: { healthProposed: null, healthProposedReason: null, healthProposedAt: null, healthProposedByRunId: null },
    });
  }
}

async function runForProjectInner(
  projectId: string,
  trigger: DisparoDelVigia,
  quien: string | null,
  huellaDelBarrido: string | null,
): Promise<WatchdogRunResult> {
  const prep = await prepararElTriaje(projectId);
  if (!prep.ok) return { status: "skipped", reason: prep.reason, projectId };
  const { project, systemPrompt } = prep;

  // AgentRun primero: su id es el token del claim de eventos.
  const run = await prisma.agentRun.create({
    data: {
      agentId: AGENT_ID,
      agentSlug: AGENT_SLUG,
      clientId: project.clientId,
      projectId,
      status: "RUNNING",
      stepLabel: `Watchdog CS (${trigger})`,
    },
    select: { id: true },
  });

  // Claim atómico del batch de eventos sin procesar (puede ser 0 — el sweep y el
  // manual corren igual: hay señales que no dependen de eventos). En debounce el
  // claim respeta el cutoff de quiescencia: eventos creados DESPUÉS del check
  // (sesión de edición aún en curso) quedan para el próximo tick.
  const claimCutoff = trigger === "debounce" ? new Date(Date.now() - DEBOUNCE_MS) : null;
  await prisma.timelineEvent.updateMany({
    where: {
      projectId,
      processedAt: null,
      processedByRunId: null,
      ...(claimCutoff ? { createdAt: { lt: claimCutoff } } : {}),
    },
    data: { processedByRunId: run.id },
  });
  const events = await prisma.timelineEvent.findMany({
    where: { projectId, processedByRunId: run.id, processedAt: null },
    orderBy: { createdAt: "asc" },
  });
  if (trigger === "debounce" && events.length === 0) {
    // Otro proceso ganó el claim — abortar sin ruido.
    await prisma.agentRun.update({ where: { id: run.id }, data: { status: "ARCHIVED", output: "claim perdido" } });
    return { status: "skipped", reason: "claim_lost", projectId, runId: run.id };
  }

  try {
    const ctx = await buildWatchdogContext(projectId, events);
    if (!ctx) throw new Error("no se pudo armar el contexto");
    await ponerAlDiaElRiesgoPropuesto(project, ctx.summary, run.id);

    // Atribuida (C-01): el vigilante que corre solo → presupuesto automático; el que pidió una
    // persona a mano → el humano, con su correo (D14). No se realimenta con el tope (ver
    // lib/ai/presupuesto.ts): si se agota, esta llamada falla y la corrida queda en ERROR.
    const ctxDeGasto = {
      agentSlug: AGENT_ID,
      agentRunId: run.id,
      clientId: project.clientId,
      projectId,
      triggeredByEmail: quien,
      origen: "cs/watchdog",
    };
    const msg = await conContextoDeIA(ctxDeGasto, () => anthropic.messages.create(pedidoDelVigia(systemPrompt, ctx.serialized)));
    const r = await guardarLasAlertas({
      projectId,
      clientId: project.clientId,
      runId: run.id,
      rawText: textoDeLaRespuesta(msg),
      correos: ctx.correos,
      correosConPermiso: ctx.correosConPermiso,
      huellaDelBarrido,
    });
    console.log(
      `[cs-watchdog] ✓ project ${projectId} (${trigger}): ${events.length} eventos → ${r.created} alertas nuevas, ${r.merged} actualizadas, ${r.suppressed} suprimidas (run ${run.id})`,
    );
    return { status: "ok", projectId, runId: run.id, ...r };
  } catch (e) {
    // Liberar el claim (los eventos vuelven a la cola) y dejar el error trazado.
    await prisma.timelineEvent
      .updateMany({ where: { processedByRunId: run.id, processedAt: null }, data: { processedByRunId: null } })
      .catch(() => {});
    await prisma.agentRun
      .update({ where: { id: run.id }, data: { status: "ERROR", output: e instanceof Error ? e.message : "error" } })
      .catch(() => {});
    console.error(`[cs-watchdog] ✗ project ${projectId}:`, e instanceof Error ? e.message : e);
    return { status: "error", reason: e instanceof Error ? e.message : "error", projectId, runId: run.id };
  }
}

/**
 * Lo que el vigía hace con su respuesta: verifica las citas, junta con lo que ya está abierto (el runner es el único
 * escritor de CsAlert), marca los eventos procesados y cierra la corrida en DONE. Lo usan la corrida en el momento y la
 * respuesta que llega por lote (`manejadorDelVigiaEnLote`). LANZA si la respuesta no se puede leer.
 */
async function guardarLasAlertas(p: {
  projectId: string;
  clientId: string;
  runId: string;
  rawText: string;
  correos: Map<string, CorreoLeido>;
  correosConPermiso: boolean | null;
  huellaDelBarrido: string | null;
}): Promise<{ created: number; merged: number; suppressed: number }> {
  const { projectId, runId: runIdDeLaCorrida } = p;
  const project = { clientId: p.clientId };
  const run = { id: runIdDeLaCorrida };
  const alerts = await verificarCitas(parseAlerts(p.rawText), { clientId: project.clientId, correos: p.correos });

  // ── Dedup + persistencia (el runner es el único escritor de CsAlert) ──────
  const now = new Date();
  let created = 0;
  let merged = 0;
  let suppressed = 0;
  for (const a of alerts) {
    // Hechos de CUENTA dedupean por cliente (multi-proyecto no duplica);
    // hechos de PROYECTO (cronograma/tareas/pipeline) por proyecto.
    const deLaCuenta = ACCOUNT_CATEGORIES.has(a.category);
    const scopeId = deLaCuenta ? project.clientId : projectId;
    // Una por cuenta (o proyecto) y categoría (2026-10-16, fase 1.2): la huella del agente ya no va en la llave.
    const dedupeKey = llaveDelVigia(scopeId, a.category, a.fingerprint);

    // La que ya está abierta sobre lo mismo se actualiza con lo último que vio el agente, tenga la llave que tenga:
    // también las de antes del 2026-10-16, que llevaban la huella. La renovación se junta con el aviso de la regla.
    // La queja y el aviso del equipo no: siguen uno por cita (abajo, con su gemela).
    if (!esPorCita(a.category)) {
      const sobreLoMismo: Prisma.CsAlertWhereInput = {
        clientId: project.clientId,
        category: a.category,
        status: { in: ["OPEN", "SEEN"] },
        ...(deLaCuenta ? {} : { projectId }),
        NOT: { dedupeKey: { startsWith: PREFIJO_DE_LA_LECTURA } },
      };
      // Con un aviso de renovación de la regla abierto, la renovación del vigía va ahí (el más cercano primero).
      const abierta =
        (a.category === "RENEWAL_RISK"
          ? await prisma.csAlert.findFirst({
              where: { AND: [sobreLoMismo, { dedupeKey: { startsWith: PREFIJO_DE_RENOVACION } }] },
              orderBy: [{ severity: "desc" }, { lastDetectedAt: "desc" }],
            })
          : null) ?? (await prisma.csAlert.findFirst({ where: sobreLoMismo, orderBy: { lastDetectedAt: "desc" } }));
      if (abierta) {
        const severity = sevRank(a.severity) > sevRank(abierta.severity) ? a.severity : abierta.severity;
        if (esAvisoDeRenovacion(abierta)) {
          // El aviso de la regla conserva su llave y su título (la regla lo cierra sola cuando deja de corresponder);
          // suma lo que vio el agente.
          const linea = ((abierta.evidence as { lineaDeLaRegla?: unknown } | null)?.lineaDeLaRegla as string | undefined) ?? abierta.reason;
          await prisma.csAlert.update({
            where: { id: abierta.id },
            data: {
              occurrences: { increment: 1 },
              lastDetectedAt: now,
              reason: razonJuntoALaRegla(linea, a.reason),
              suggestedAction: a.suggestedAction ?? abierta.suggestedAction,
              severity,
              evidence: evidenciaJuntoALaRegla(abierta.evidence, a.evidence, linea) as Prisma.InputJsonValue,
              agentRunId: run.id,
            },
          });
        } else {
          await prisma.csAlert.update({
            where: { id: abierta.id },
            data: {
              dedupeKey,
              occurrences: { increment: 1 },
              lastDetectedAt: now,
              title: a.title,
              reason: a.reason,
              suggestedAction: a.suggestedAction,
              severity,
              evidence: juntarEvidencia(abierta.evidence, a.evidence) as Prisma.InputJsonValue,
              agentRunId: run.id,
            },
          });
        }
        merged++;
        continue;
      }
    }

    const existing = await prisma.csAlert.findFirst({
      where: { dedupeKey },
      orderBy: { lastDetectedAt: "desc" },
    });
    const queHacer = queHacerConLaRedeteccion(existing, { severity: a.severity, evidence: a.evidence });
    if (existing && queHacer === "actualizar") {
      // Re-detección del mismo hecho → actualizar, no duplicar. La severidad
      // solo ESCALA (nunca baja sola); razón/acción se refrescan a lo último.
      await prisma.csAlert.update({
        where: { id: existing.id },
        data: {
          occurrences: { increment: 1 },
          lastDetectedAt: now,
          reason: a.reason,
          suggestedAction: a.suggestedAction,
          severity: sevRank(a.severity) > sevRank(existing.severity) ? a.severity : existing.severity,
          evidence: juntarEvidencia(existing.evidence, a.evidence) as Prisma.InputJsonValue,
          agentRunId: run.id,
        },
      });
      merged++;
      continue;
    }
    if (queHacer === "suprimir") {
      // Cerrada por la líder y sin señal nueva (ni más grave ni evidencia nueva) → no vuelve.
      // Antes volvía sola a los 7 días aunque nada hubiera cambiado (lib/cs/alertas-reglas.ts).
      suppressed++;
      continue;
    }
    // Una alerta por cita (memoria de la cuenta, etapa 6): si la lectura de la reunión ya levantó la MISMA queja (la
    // misma frase de la misma reunión, `mismaCitaVerificada`) y sigue abierta, se actualiza esa en vez de duplicarla
    // con otra llave. SOLO la queja: es la única que levantan los dos detectores, y es de la cuenta. Un retraso es de
    // su proyecto: el de otro proyecto que cita la misma reunión es otra alerta.
    if (esPorCita(a.category)) {
      const gemelas = await prisma.csAlert.findMany({
        where: { clientId: project.clientId, category: a.category, status: { in: ["OPEN", "SEEN"] } },
        orderBy: { lastDetectedAt: "desc" },
        take: 50,
        select: { id: true, clientId: true, category: true, evidence: true, severity: true },
      });
      const gemela = gemelas.find((g) => mismaCitaVerificada(g, { clientId: project.clientId, category: a.category, evidence: a.evidence }));
      if (gemela) {
        await prisma.csAlert.update({
          where: { id: gemela.id },
          data: {
            occurrences: { increment: 1 },
            lastDetectedAt: now,
            reason: a.reason,
            suggestedAction: a.suggestedAction,
            severity: sevRank(a.severity) > sevRank(gemela.severity) ? a.severity : gemela.severity,
            evidence: juntarEvidencia(gemela.evidence, a.evidence) as Prisma.InputJsonValue,
            agentRunId: run.id,
          },
        });
        merged++;
        continue;
      }
    }
    await prisma.csAlert.create({
      data: {
        clientId: project.clientId,
        projectId,
        severity: a.severity,
        category: a.category,
        title: a.title,
        reason: a.reason,
        suggestedAction: a.suggestedAction,
        evidence: a.evidence as Prisma.InputJsonValue,
        dedupeKey,
        agentRunId: run.id,
      },
    });
    created++;
  }

  // Cerrar: eventos procesados + run DONE.
  await prisma.timelineEvent.updateMany({
    where: { processedByRunId: run.id, processedAt: null },
    data: { processedAt: now },
  });
  await prisma.agentRun.update({
    where: { id: run.id },
    data: {
      status: "DONE",
      output: JSON.stringify({ alerts, created, merged, suppressed, correosConPermiso: p.correosConPermiso, ...(p.huellaDelBarrido ? { huellaDelBarrido: p.huellaDelBarrido } : {}) }),
    },
  });
  return { created, merged, suppressed };
}

/* ── El barrido por lote (VIGIA_BARRIDO_POR_LOTE, lib/ai/ahorro.ts) ─────────────────────────── */

/** Lo que el manejador del lote necesita para guardar la respuesta: el proyecto, los correos que leyó y la huella. */
interface ContextoDelVigiaEnLote {
  projectId: string;
  clientId: string;
  correos: [string, CorreoLeido][];
  correosConPermiso: boolean | null;
  huellaDelBarrido: string | null;
  /** Por qué vía entró (U22): el barrido o la entrada a la ficha. Sin el campo (los encolados de antes), el barrido. */
  disparo?: "sweep" | "entrada";
}

/**
 * Encola el triaje de un proyecto del barrido que no tiene eventos del cronograma sin procesar (U22, 2026-10-25: también
 * el que entra por un riesgo nuevo de una reunión), o el de la entrada a la ficha: nadie espera esa respuesta, y por lote
 * cuesta la mitad. No reclama eventos (no los hay: los que hay los tría el debounce) y no crea la corrida: la crea la
 * respuesta, así ningún reaper la mata mientras espera. «en_el_momento» = no se pudo encolar (sin el SQL): el llamador
 * lo tría como siempre. Un proyecto se encola una vez por día (la clave es la misma para las dos vías).
 */
async function encolarElTriaje(
  projectId: string,
  huellaDelBarrido: string | null,
  now: Date,
  disparo: "sweep" | "entrada" = "sweep",
): Promise<"encolado" | "ya_estaba" | "salteado" | "en_el_momento"> {
  const { encolarEnLote, lotesDisponible } = await import("@/lib/ai/lotes-server");
  if (!(await lotesDisponible())) return "en_el_momento";
  const prep = await prepararElTriaje(projectId);
  if (!prep.ok) return "salteado";
  const ctx = await buildWatchdogContext(projectId, []);
  if (!ctx) return "salteado";
  const contexto: ContextoDelVigiaEnLote = {
    projectId,
    clientId: prep.project.clientId,
    correos: [...ctx.correos.entries()],
    correosConPermiso: ctx.correosConPermiso,
    huellaDelBarrido,
    disparo,
  };
  const r = await encolarEnLote({
    tipo: "vigia-barrido",
    claveUnica: `vigia:${projectId}:${crDateParts(now).dateKey}`,
    pedido: pedidoDelVigia(prep.systemPrompt, ctx.serialized),
    contexto,
    agentSlug: AGENT_ID,
    clientId: prep.project.clientId,
    projectId,
  });
  return r === "sin_tabla" ? "en_el_momento" : r;
}

/** Lo que hace el job «ia-lotes» con la respuesta del vigía (lib/ai/lotes-manejadores.ts). */
export const manejadorDelVigiaEnLote: ManejadorDeLote = {
  async aplicar({ contexto, mensaje }) {
    const c = contexto as ContextoDelVigiaEnLote;
    const prep = await prepararElTriaje(c.projectId);
    if (!prep.ok) return { agentRunId: null };
    const run = await prisma.agentRun.create({
      data: { agentId: AGENT_ID, agentSlug: AGENT_SLUG, clientId: c.clientId, projectId: c.projectId, status: "RUNNING", stepLabel: `Watchdog CS (${c.disparo ?? "sweep"})`, currentPhase: "Llegó por lote" },
      select: { id: true },
    });
    try {
      // El riesgo propuesto se mira con el cronograma de AHORA, no con el de cuando se encoló.
      const ctx = await buildWatchdogContext(c.projectId, []);
      if (ctx) await ponerAlDiaElRiesgoPropuesto(prep.project, ctx.summary, run.id);
      const r = await guardarLasAlertas({
        projectId: c.projectId,
        clientId: c.clientId,
        runId: run.id,
        rawText: textoDeLaRespuesta(mensaje),
        correos: new Map(c.correos),
        correosConPermiso: c.correosConPermiso,
        huellaDelBarrido: c.huellaDelBarrido,
      });
      console.log(`[cs-watchdog] ✓ project ${c.projectId} (${c.disparo ?? "sweep"} · lote): ${r.created} alertas nuevas, ${r.merged} actualizadas, ${r.suppressed} suprimidas (run ${run.id})`);
      return { agentRunId: run.id };
    } catch (e) {
      await prisma.agentRun.update({ where: { id: run.id }, data: { status: "ERROR", output: e instanceof Error ? e.message : "error", currentPhase: null } }).catch(() => {});
      throw e;
    }
  },
};

/** Kill-switch en DB (CsSettings.watchdogEnabled) — frena TODAS las vías (D14): automáticas, al
 *  entrar y a mano. Es la palanca para cortar el gasto sin deploy. El barrido por cron además
 *  depende de CS_WATCHDOG_ENABLED (lib/jobs/requisitos.ts). */
export async function watchdogEnabled(): Promise<boolean> {
  const settings = await prisma.csSettings.findUnique({ where: { id: "cs" }, select: { watchdogEnabled: true } });
  return settings?.watchdogEnabled ?? true; // sin fila = habilitado (el env ya gatea)
}

/** REAPER de claims huérfanos: un run que murió a mitad de vuelo (crash del proceso,
 *  restart de deploy) deja eventos con processedByRunId seteado y processedAt null —
 *  sin esto quedan fuera de la cola PARA SIEMPRE (debounce y sweep filtran
 *  processedByRunId: null). Libera claims cuyo run ya no está RUNNING o lleva
 *  >30 min corriendo (y marca ese run como ERROR). */
export async function reclaimStaleClaims(now: Date): Promise<void> {
  const claimed = await prisma.timelineEvent.groupBy({
    by: ["processedByRunId"],
    where: { processedAt: null, processedByRunId: { not: null } },
  });
  if (claimed.length === 0) return;
  const runIds = claimed.map((g) => g.processedByRunId as string);
  const runs = await prisma.agentRun.findMany({
    where: { id: { in: runIds } },
    select: { id: true, status: true, createdAt: true },
  });
  const byId = new Map(runs.map((r) => [r.id, r]));
  for (const runId of runIds) {
    const run = byId.get(runId);
    const aliveAndFresh =
      run?.status === "RUNNING" && run.createdAt.getTime() > now.getTime() - STALE_CLAIM_MS;
    if (aliveAndFresh) continue; // run legítimo en vuelo — no tocar
    await prisma.timelineEvent.updateMany({
      where: { processedByRunId: runId, processedAt: null },
      data: { processedByRunId: null },
    });
    if (run?.status === "RUNNING") {
      await prisma.agentRun
        .update({ where: { id: runId }, data: { status: "ERROR", output: "claim vencido (>30 min): liberado por el reaper" } })
        .catch(() => {});
    }
    console.warn(
      `[cs-watchdog] reaper: claim del run ${runId} liberado (${run ? `status ${run.status}` : "run inexistente"})`,
    );
  }
}

/** Runs colgados de OTROS agentes CS sin claim de eventos (hoy: el brief de cuenta)
 *  — si el proceso murió a mitad de la generación quedan RUNNING para siempre. */
async function reapStaleCsRuns(now: Date): Promise<void> {
  const marked = await prisma.agentRun.updateMany({
    where: {
      agentSlug: "cs-account-brief",
      status: "RUNNING",
      createdAt: { lt: new Date(now.getTime() - STALE_CLAIM_MS) },
    },
    data: { status: "ERROR", output: "run colgado (>30 min): marcado por el reaper" },
  });
  if (marked.count > 0) console.warn(`[cs-watchdog] reaper: ${marked.count} run(s) de brief colgados marcados ERROR`);
}

/** ¿El proyecto viene fallando seguido? → saltearlo este tick (backoff barato:
 *  sin esto un fallo persistente reintenta cada 60s = gasto de tokens sin freno). */
async function inErrorBackoff(projectId: string, now: Date): Promise<boolean> {
  const recentErrors = await prisma.agentRun.count({
    where: {
      agentSlug: AGENT_SLUG,
      projectId,
      status: "ERROR",
      createdAt: { gt: new Date(now.getTime() - 60 * 60 * 1000) },
    },
  });
  return recentErrors >= MAX_ERROR_RUNS_PER_HOUR;
}

/** Tick de DEBOUNCE: proyectos con eventos sin procesar cuyo evento MÁS NUEVO
 *  tiene >15 min (el CSE terminó de editar) → triage del batch completo. */
export async function runWatchdogDebounceTick(now: Date): Promise<void> {
  if (!(await watchdogEnabled())) return;
  await reclaimStaleClaims(now).catch((e) => {
    console.error("[cs-watchdog] reaper falló:", e instanceof Error ? e.message : e);
  });
  await reapStaleCsRuns(now).catch(() => {});
  /* El filtro de alcance va ACÁ además de en `runForProjectInner`, y no es redundante.
     El gate de allá devuelve ANTES del claim de eventos, así que un proyecto que no es
     cartera —un desarrollo con cronograma— entraba a esta cola, ocupaba uno de los
     MAX_PROJECTS_PER_DEBOUNCE_TICK slots, se salteaba, y sus eventos quedaban sin marcar
     procesados. O sea: volvía en CADA tick, para siempre. Con 5 desarrollos editándose,
     los proyectos de CS reales se quedaban sin debounce, y en silencio (el skip no loguea).
     Filtrando en el origen, esos proyectos no compiten por un slot; sus eventos quedan sin
     procesar, que es correcto — nunca fueron para el watchdog de Éxito del cliente. */
  const groups = await prisma.timelineEvent.groupBy({
    by: ["projectId"],
    where: {
      processedAt: null,
      processedByRunId: null,
      // Sin los exclientes (lib/cs/exclientes.ts): saltearlos adentro dejaría sus eventos sin procesar y volverían en
      // cada tick, ocupando un lugar, como los proyectos que no son cartera.
      project: { AND: [PROYECTO_DE_CARTERA_WHERE, { client: CLIENTE_NO_EXCLIENTE_WHERE }] },
    },
    _max: { createdAt: true },
  });
  // Por lo mismo, sin los que no están en marcha (2026-10-29): `prepararElTriaje` los saltea. Sus eventos esperan a que arranquen.
  const marcha = await marchaDeLosProyectos(groups.map((g) => g.projectId), crDateParts(now).dateKey);
  const quiesced = groups
    .filter((g) => (marcha.get(g.projectId)?.estado ?? "en-marcha") === "en-marcha")
    .filter((g) => g._max.createdAt && g._max.createdAt.getTime() < now.getTime() - DEBOUNCE_MS)
    .slice(0, MAX_PROJECTS_PER_DEBOUNCE_TICK);
  for (const g of quiesced) {
    if (await inErrorBackoff(g.projectId, now)) {
      console.warn(`[cs-watchdog] project ${g.projectId} en backoff (≥${MAX_ERROR_RUNS_PER_HOUR} errores/hora) — se saltea este tick`);
      continue;
    }
    await runWatchdogForProject(g.projectId, "debounce");
  }
}

/** SWEEP diario (L–V 7:00 CR): pre-filtro DETERMINÍSTICO para no quemar tokens —
 *  solo van al agente los proyectos con algo nuevo que triar. */
export async function runWatchdogSweep(now: Date): Promise<{ candidates: number; ran: number; enLote: number; sinCambios: number }> {
  // Lo que la regla de «en marcha» apaga se cierra solo: si no, un proyecto que se bloquea hoy dejaría su alerta abierta
  // en Para ti, sin poder cerrarla desde la ficha, que ya no la muestra (2026-10-29).
  await alertasApagadasPorMarcha(crDateParts(now).dateKey)
    .then(cerrarAlertasApagadas)
    .catch((e) => console.error("[cs-watchdog] no se pudieron cerrar las alertas apagadas:", e instanceof Error ? e.message : e));
  const { loadPortfolio } = await import("@/lib/portfolio/load");
  // Mismo criterio que el panel (accessibleClientWhere de roles see-all): los
  // prospectos de Ventas no son clientes reales — sin esto el sweep les crearía
  // alertas que la cartera nunca muestra.
  // Sin los exclientes confirmados (lib/cs/exclientes.ts): no reciben alertas aunque les quede un proyecto activo.
  const rows = await loadPortfolio({ AND: [CS_CLIENT_WHERE, CLIENTE_NO_EXCLIENTE_WHERE] });


  // Señales por cliente (para candidatos por frialdad/renovación/tickets).
  const signals = await prisma.clientCsSignals.findMany({
    select: { clientId: true, lastEngagementAt: true, openTicketCount: true, nextRenewalCloseAt: true },
  });
  const signalsByClient = new Map(signals.map((s) => [s.clientId, s]));

  // CS360 — operativa HubSpot por proyecto (status/bloqueo) + partner por cliente
  // (uso/licencias/renovación): candidatos nuevos del pre-filtro determinístico.
  const opsRows = await prisma.project.findMany({
    where: { id: { in: rows.map((r) => r.projectId) } },
    select: { id: true, hubspotStatus: true, hubspotBlockReason: true },
  });
  const opsByProject = new Map(opsRows.map((o) => [o.id, o]));
  const partnerRows = await prisma.clientPartnerSnapshot.findMany({
    where: { clientId: { not: null } },
    select: { clientId: true, uusScore: true, uusTrend: true, seats: true, nextRenewalAt: true, cancellationHubs: true, revenueSignal: true, properties: true },
  });
  const partnerByClient = new Map(partnerRows.map((p) => [p.clientId as string, p]));

  // Facturación (2026-10-04): una cuenta con facturas vencidas o una promesa incumplida es
  // candidata aunque su cronograma no tenga novedades. Mismas reglas que Cobranza.
  const hoyISO = now.toISOString().slice(0, 10);
  const cuentasFin = await prisma.cuentaFinanciera.findMany({
    where: { clientId: { in: [...new Set(rows.map((r) => r.clientId))] } },
    select: {
      clientId: true,
      creditoDias: true,
      cobros: { select: { estado: true, fechaProgramada: true, fechaEmision: true, fechaCobro: true, promesaPago: true, monto: true, moneda: true, contraEntrega: true, entregadoEn: true } },
    },
  });
  const ymdDe = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);
  const conDeuda = new Set(
    cuentasFin
      .filter((c) =>
        hayDeudaDelCliente(
          resumirFacturacion(
            c.cobros.map((x) => ({
              estado: x.estado,
              fechaProgramada: x.fechaProgramada.toISOString().slice(0, 10),
              fechaEmision: ymdDe(x.fechaEmision),
              fechaCobro: ymdDe(x.fechaCobro),
              promesaPago: ymdDe(x.promesaPago),
              monto: Number(x.monto),
              moneda: x.moneda,
              contraEntrega: x.contraEntrega,
              entregadoEn: ymdDe(x.entregadoEn),
            })),
            hoyISO,
            c.creditoDias,
          ),
        ),
      )
      .map((c) => c.clientId),
  );

  // Proyectos con eventos pendientes (cualquier antigüedad — el sweep los barre).
  const pendingEvents = await prisma.timelineEvent.groupBy({
    by: ["projectId"],
    where: { processedAt: null, processedByRunId: null },
  });
  const withEvents = new Set(pendingEvents.map((g) => g.projectId));

  // Alertas OPEN por proyecto (un proyecto ya alertado y sin cambios no se re-tría).
  const openAlerts = await prisma.csAlert.findMany({
    where: { status: { in: ["OPEN", "SEEN"] }, projectId: { not: null } },
    select: { projectId: true },
  });
  const alerted = new Set(openAlerts.map((a) => a.projectId as string));

  // ROTACIÓN del cap: un candidato "por riesgo" que ya fue triado hoy (run DONE
  // <20h) cede su slot — sin esto, riesgos persistentes que no producen alerta
  // OPEN ocupan los 10 slots todos los días y el resto se muere de inanición.
  const ranToday = await prisma.agentRun.findMany({
    where: {
      agentSlug: AGENT_SLUG,
      status: "DONE",
      projectId: { not: null },
      createdAt: { gt: new Date(now.getTime() - 20 * 60 * 60 * 1000) },
    },
    select: { projectId: true },
  });
  const triagedToday = new Set(ranToday.map((r) => r.projectId as string));

  /* Los riesgos que dejó la lectura de las reuniones (memoria de la cuenta, etapa 6) DESPUÉS de la última corrida del
     vigía para ese proyecto: la lectura no levanta una alerta por un riesgo, se lo pasa al vigía. Uno de la cuenta
     (sin proyecto) cuenta para todos los proyectos del cliente. Sin la tabla de los hechos, la lista viene vacía. */
  const riesgos = await riesgosRecientes(new Date(now.getTime() - 7 * DAY_MS)).catch(() => []);
  const ultimaCorrida = new Map<string, number>();
  if (riesgos.length) {
    const corridas = await prisma.agentRun.groupBy({
      by: ["projectId"],
      where: { agentSlug: AGENT_SLUG, status: "DONE", projectId: { in: rows.map((r) => r.projectId) } },
      _max: { createdAt: true },
    });
    for (const c of corridas) if (c.projectId && c._max.createdAt) ultimaCorrida.set(c.projectId, c._max.createdAt.getTime());
  }
  const riesgoDeReunion = (projectId: string, clientId: string) =>
    riesgos.some(
      (r) => r.clientId === clientId && (r.projectId === null || r.projectId === projectId) && r.createdAt.getTime() > (ultimaCorrida.get(projectId) ?? 0),
    );

  // Solo los proyectos en marcha son candidatos (2026-10-29): uno sin arrancar o detenido no ocupa un
  // lugar del tope. `prepararElTriaje` lo vuelve a mirar para las otras vías.
  const marcha = await marchaDeLosProyectos(rows.map((r) => r.projectId), crDateParts(now).dateKey);

  const candidates: string[] = [];
  const conNovedad = new Set<string>();
  const huellas = new Map<string, string>();
  for (const row of rows) {
    if (row.status !== "active") continue;
    const estadoDeMarcha = marcha.get(row.projectId)?.estado;
    if (estadoDeMarcha && estadoDeMarcha !== "en-marcha") continue;
    const s = row.summary;
    const sig = signalsByClient.get(row.clientId);
    const ops = opsByProject.get(row.projectId);
    const partner = partnerByClient.get(row.clientId);
    const coldDays = sig?.lastEngagementAt
      ? (now.getTime() - sig.lastEngagementAt.getTime()) / DAY_MS
      : null;
    // Ventana con piso: un nextRenewalAt en el PASADO (snapshot stale) no cuenta
    // como "renovación próxima" para siempre.
    const partnerRenewalSoon =
      !!partner?.nextRenewalAt &&
      partner.nextRenewalAt.getTime() < now.getTime() + 90 * DAY_MS &&
      partner.nextRenewalAt.getTime() > now.getTime() - 7 * DAY_MS;
    const renewalSoon =
      (!!sig?.nextRenewalCloseAt && sig.nextRenewalCloseAt.getTime() < now.getTime() + 90 * DAY_MS) ||
      partnerRenewalSoon;
    // CS360 — riesgo según HubSpot: bloqueado/atrasado explícito; uso bajo o cayendo
    // con renovación cerca; licencias pagadas sin asignar con renovación cerca;
    // cancelación registrada.
    const hsBlocked =
      ["blocked", "delayed", "at_risk", "on_hold"].includes(ops?.hubspotStatus ?? "") ||
      !!ops?.hubspotBlockReason;
    const seatsJson = partner?.seats as Record<string, { available: number | null }> | null | undefined;
    const hasUnusedSeats = !!seatsJson && Object.values(seatsJson).some((v) => (v?.available ?? 0) > 0);
    const uusLowOrFalling =
      (partner?.uusScore !== null && partner?.uusScore !== undefined && partner.uusScore < LOW_UUS_THRESHOLD) ||
      (typeof partner?.uusTrend === "number" && partner.uusTrend < -0.05);
    // La relación gestionada por vencer (≤30 días): si nadie de Smarteam trabaja en el portal,
    // HubSpot deja de dar los datos de uso. Sale del crudo (`leerPartner`), sin columna nueva.
    const lectura = partner ? leerPartner(partner.properties) : null;
    const relacionPorVencer =
      !!lectura?.gestionada &&
      !!lectura.relacionGestionadaVence &&
      new Date(`${lectura.relacionGestionadaVence}T00:00:00Z`).getTime() < now.getTime() + 30 * DAY_MS &&
      new Date(`${lectura.relacionGestionadaVence}T00:00:00Z`).getTime() >= now.getTime() - DAY_MS;
    const partnerRisk =
      relacionPorVencer ||
      conDeuda.has(row.clientId) ||
      hsBlocked ||
      !!partner?.cancellationHubs ||
      // Señal de ingresos de HubSpot (upsell/cross-sell/renovación de competidor…):
      // antes vivía solo en el CONTEXTO del agente — un cliente cuya única novedad
      // fuera la señal nunca se volvía candidato. El dedup (alerted/triagedToday +
      // categorías de cuenta por cliente) evita que dispare todos los días.
      !!partner?.revenueSignal ||
      (uusLowOrFalling && renewalSoon) ||
      (hasUnusedSeats && partnerRenewalSoon);
    // Ciclo de vida: los atrasos/estancamiento del cronograma solo son riesgo cuando
    // las alarmas de cronograma APLICAN (etapa >= configuración técnica). En etapas
    // tempranas el candidato viene de las alarmas de etapa (kickoff sin publicar, etc.).
    const scheduleRisk =
      s.scheduleAlarmsActive && (s.overduePhases > 0 || s.overdueTasks > 0 || s.stalled);
    const earlyStageRisk = s.stageAlarms.length > 0;
    const hasRisk =
      scheduleRisk || earlyStageRisk || s.scope.exceeded ||
      (coldDays !== null && coldDays > COLD_DAYS_THRESHOLD) ||
      (sig?.openTicketCount ?? 0) > 0 || renewalSoon || partnerRisk;
    // Un riesgo nuevo de la lectura de una reunión ya es novedad (posterior a la última corrida del vigía para ese
    // proyecto): entra como los eventos pendientes, aunque el proyecto tenga una alerta abierta.
    const novedad = withEvents.has(row.projectId) || riesgoDeReunion(row.projectId, row.clientId);
    const porRiesgo = hasRisk && !alerted.has(row.projectId) && !triagedToday.has(row.projectId);
    if (!novedad && !porRiesgo) continue;
    candidates.push(row.projectId);
    if (novedad) conNovedad.add(row.projectId);
    const motivos: MotivosDelBarrido = {
      cronograma: !!scheduleRisk,
      fasesVencidas: s.overduePhases,
      tareasVencidas: s.overdueTasks,
      estancado: !!s.stalled,
      alarmasDeEtapa: s.stageAlarms.map((x) => x.key),
      alcanceExcedido: !!s.scope.exceeded,
      frio: coldDays !== null && coldDays > COLD_DAYS_THRESHOLD,
      ticketsAbiertos: sig?.openTicketCount ?? 0,
      renovacionCerca: renewalSoon,
      relacionPorVencer,
      deuda: conDeuda.has(row.clientId),
      bloqueadoEnHubspot: hsBlocked,
      estadoEnHubspot: ops?.hubspotStatus ?? null,
      cancelacion: !!partner?.cancellationHubs,
      senalDeIngresos: !!partner?.revenueSignal,
      usoBajoConRenovacion: uusLowOrFalling && renewalSoon,
      licenciasSinUsarConRenovacion: hasUnusedSeats && partnerRenewalSoon,
    };
    huellas.set(row.projectId, huellaDelBarrido(motivos));
  }

  /* Lo que entra SOLO por un riesgo que sigue igual (VIGIA_NO_REPITE_SIN_CAMBIOS, lib/ai/ahorro.ts): si la última vez
     que se trió en el barrido tenía la misma huella y fue hace menos de DIAS_PARA_VOLVER_A_TRIAR, no se repite. */
  let sinCambios = 0;
  let porTriar = candidates;
  const soloPorRiesgo = candidates.filter((id) => !conNovedad.has(id));
  if (VIGIA_NO_REPITE_SIN_CAMBIOS && soloPorRiesgo.length) {
    const anteriores = await prisma.agentRun.findMany({
      where: {
        agentSlug: AGENT_SLUG,
        status: "DONE",
        stepLabel: "Watchdog CS (sweep)",
        projectId: { in: soloPorRiesgo },
        createdAt: { gt: new Date(now.getTime() - DIAS_PARA_VOLVER_A_TRIAR * DAY_MS) },
      },
      orderBy: { createdAt: "desc" },
      select: { projectId: true, output: true, createdAt: true },
    });
    const ultima = new Map<string, { huella: string | null; at: Date }>();
    for (const a of anteriores) if (a.projectId && !ultima.has(a.projectId)) ultima.set(a.projectId, { huella: huellaDeLaCorrida(a.output), at: a.createdAt });
    porTriar = candidates.filter((id) => {
      if (conNovedad.has(id)) return true;
      const sigue = debeVolverATriar({ huella: huellas.get(id) ?? "", anterior: ultima.get(id) ?? null, ahora: now, dias: DIAS_PARA_VOLVER_A_TRIAR });
      if (!sigue) sinCambios++;
      return sigue;
    });
  }

  // Con eventos primero (lo más fresco), después los de riesgo.
  const toRun = porTriar
    .sort((a, b) => Number(withEvents.has(b)) - Number(withEvents.has(a)))
    .slice(0, MAX_PROJECTS_PER_SWEEP);
  let enLote = 0;
  for (const projectId of toRun) {
    const huella = huellas.get(projectId) ?? null;
    // Lo que no trae eventos sin procesar no apura: va por lote, a mitad de precio (VIGIA_BARRIDO_POR_LOTE). Hasta U22 solo
    // iba lo que entraba por un riesgo persistente; el riesgo nuevo de una reunión tampoco tiene eventos que reclamar. Lo
    // que sí los tiene se tría en el momento (los reclama esta corrida, y si no, los reclamaría el debounce).
    if (VIGIA_BARRIDO_POR_LOTE && !withEvents.has(projectId) && huella) {
      const r = await encolarElTriaje(projectId, huella, now).catch((e) => {
        console.error(`[cs-watchdog] no se pudo encolar ${projectId} (se tría en el momento):`, e instanceof Error ? e.message : e);
        return "en_el_momento" as const;
      });
      if (r !== "en_el_momento") {
        if (r === "encolado") enLote++;
        continue;
      }
    }
    await runWatchdogForProject(projectId, "sweep", { huellaDelBarrido: huella });
  }
  if (porTriar.length > toRun.length) {
    console.log(`[cs-watchdog] sweep: ${porTriar.length - toRun.length} candidatos quedaron fuera del cap (${MAX_PROJECTS_PER_SWEEP}) — entran en el próximo sweep`);
  }
  if (sinCambios) console.log(`[cs-watchdog] sweep: ${sinCambios} proyecto(s) sin cambios desde su último triaje — no se repiten`);
  return { candidates: candidates.length, ran: toRun.length - enLote, enLote, sinCambios };
}

/**
 * La corrida de la ENTRADA a la ficha (lib/cs/vigia-por-cliente.ts), por lote (U22, `VIGIA_AL_ENTRAR_POR_LOTE`): encola
 * el triaje y devuelve «ok» (la respuesta llega sola, y la ventana de 48 h cuenta desde acá). Si no se pudo encolar (sin
 * el SQL de los lotes), la corre en el momento como siempre.
 *
 * ⚠ Con eventos del cronograma sin procesar, EN EL MOMENTO: el lote no los reclama, y en producción la entrada a la ficha
 * es lo único que los tría (el debounce y el barrido necesitan `CS_WATCHDOG_ENABLED`, que el servidor no tiene). Mandarla
 * por lote dejaba esos cambios sin revisar para siempre (lo encontró la revisión del 2026-10-25).
 */
export async function vigiaDeLaEntrada(projectId: string, quien: string | null): Promise<WatchdogRunResult> {
  const conEventos = await prisma.timelineEvent.count({ where: { projectId, processedAt: null, processedByRunId: null } });
  if (entradaPorLote({ prendido: VIGIA_AL_ENTRAR_POR_LOTE, eventosSinProcesar: conEventos })) {
    const r = await encolarElTriaje(projectId, null, new Date(), "entrada").catch((e) => {
      console.error(`[cs-watchdog] no se pudo encolar la entrada de ${projectId} (se tría en el momento):`, e instanceof Error ? e.message : e);
      return "en_el_momento" as const;
    });
    if (r === "encolado" || r === "ya_estaba") return { status: "ok", reason: r === "encolado" ? "en_lote" : "ya_en_lote", projectId };
    if (r === "salteado") return { status: "skipped", reason: "salteado", projectId };
  }
  return runWatchdogForProject(projectId, "entrada", { quien });
}

/** Jobs del scheduler (se registran en lib/jobs/defs.ts). */
export const watchdogJobs = {
  daily: {
    key: "cs-watchdog-daily",
    shouldRun: (_now: Date, parts: { weekday: string; hour: number }) =>
      WEEKDAYS_MON_FRI.has(parts.weekday) && parts.hour >= 7,
    run: async (now: Date) => {
      // SIN_TURNO: ni apagado desde CsSettings ni sin el claim del día corrió; el scheduler no anota «ok».
      if (!(await watchdogEnabled())) return SIN_TURNO;
      // Sin presupuesto automático hoy, el barrido no arranca (antes salía y cada llamada fallaba una por una): el turno
      // queda libre y lo toma el tick de mañana, o el de hoy si alguien sube el tope.
      if (!(await quedaPresupuestoAutomatico(now))) return SIN_TURNO;
      const { dateKey } = crDateParts(now);
      if (!(await claimDateKey("cs-watchdog-daily", dateKey, now))) return SIN_TURNO;
      const r = await runWatchdogSweep(now);
      console.log(
        `[jobs/cs-watchdog] sweep ${dateKey}: ${r.ran}/${r.candidates} proyectos triados` +
          (r.enLote ? `, ${r.enLote} por lote` : "") +
          (r.sinCambios ? `, ${r.sinCambios} sin cambios` : ""),
      );
    },
  },
  debounce: {
    key: "cs-watchdog-debounce",
    shouldRun: () => true, // el claim real es por-eventos (updateMany) dentro del tick
    run: async (now: Date) => {
      // Los eventos esperan sin perderse: el tick siguiente con presupuesto los tría.
      if (!(await quedaPresupuestoAutomatico(now))) return SIN_TURNO;
      await runWatchdogDebounceTick(now);
    },
  },
};
