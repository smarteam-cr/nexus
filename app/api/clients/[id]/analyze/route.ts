import { SIN_ORIGEN_DE_CONTEXTO } from "@/lib/documents/origen-del-adjunto";
import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { proyectoDelCliente } from "@/lib/projects/proyecto-del-cliente";
import { withClientAccess, apiError } from "@/lib/api";
import { guardPermission } from "@/lib/auth/api-guards";
import { resolveArtifactGate, artifactGateMessage, gateDelPedidoDelHandoff } from "@/lib/auth/permissions/artifact-gate";
import { triggeredByEmail } from "@/lib/agents/triggered-by";
import { esAgenteRetirado } from "@/lib/agents/retirados";
import { classifyHandoffSession, HANDOFF_MIN_SECONDARY_CONFIDENCE, linkFeedsHandoff } from "@/lib/handoff/session-relevance";
import { esTratoDeOtroCiclo, planHandoffSessionBudget, type HandoffSessionBlock } from "@/lib/handoff/session-budget";
import { guardarPropuestaDelHandoff, timelineSyncErrorDelHandoff } from "@/lib/timeline/borrador-del-handoff";
import { fasesDelHandoff, tiposDelHandoff, type FaseDelHandoff } from "@/lib/timeline/referencias-de-la-propuesta";
import { bloquesDeLoopsQueSeGuardan, fasesDeLosLoops, loopsDeLaSalida, SECCION_DE_LOOPS } from "@/lib/plan-general/loops-del-handoff";
import { bloqueDeLoopsDelProyecto, marcarLoopsPorNombre, proyectoTrabajaPorLoops } from "@/lib/plan-general/loops-del-handoff-server";
import { acomodarEnParalelo, leerTipoDeFase } from "@/lib/timeline/acomodar-en-paralelo";
import { limitesDeLaSalidaDelHandoff } from "@/lib/timeline/limites";
import { bloqueDeLimitesParaElHandoff } from "@/lib/timeline/limites-handoff";
import { conSemanaCeroDelPipeline, contextoDeLimitesParaElHandoff, guardarLimitesPropuestos } from "@/lib/timeline/limites-servidor";
import { anthropic } from "@/lib/anthropic";
import { conContextoDeIA } from "@/lib/ai/contexto-de-corrida";
import { extractTitleTerms } from "@/lib/utils/matching";
// La memoria de la cuenta y del proyecto (lib/memoria): reemplaza al canvas de empresa en el handoff y suma lo que se
// sabe en el kickoff (DECISIONS «La memoria de la cuenta y del proyecto: un solo cargador»).
import { memoriaDeLaCuenta } from "@/lib/memoria";
import { SENTINEL_SERVICE_TYPE } from "@/lib/projects/kind";
import { proyectoClasificableWhere } from "@/lib/projects/scope";
import { getOutputFormatInstructions, getBlockOutputFormatInstructions } from "@/lib/canvas/agent-output-schema";
import { geometriaDeBloque } from "@/lib/canvas/agent-output-doc";
import { postProcessCards } from "@/lib/canvas/post-process";
import { mergePendingItemsToProject } from "@/lib/canvas/merge-pending-items";
import { AGENT_GROUP_TO_CANVAS, reconcileKickoffCanvasSections } from "@/lib/canvas/default-canvases";
import { runDesarrolloGeneration, ensureDesarrolloCanvas } from "@/lib/canvas/desarrollo-generate";
import { generarEntregable } from "@/lib/entregables/generar-server";
import { entregablePorAgente, plantillaDe } from "@/lib/entregables/registro";
import { loConfirmadoDelProyecto } from "@/lib/canvas/diagnostico-confirmado-server";
import { ERROR_SUPUESTOS_SIN_VALIDAR, mensajeDeSupuestos } from "@/lib/canvas/diagnostico-confirmado";
import { generarResumenDeHandoff } from "@/lib/handoff/resumen";
import { leerOProponerResultados } from "@/lib/handoff/proponer-resultados";
import { proponerFichaDesdeHandoff } from "@/lib/clients/ficha-propuesta";
import { bloqueDeLoVendidoParaElDetalle } from "@/lib/timeline/lo-vendido";
import { cargarLoVendido } from "@/lib/timeline/lo-vendido-server";
import { bloqueDeLaReunionDeHandoffParaElHandoff, conLoComprado, RECORDATORIO_DE_LO_VENDIDO, reunionesDeHandoff } from "@/lib/handoff/lo-comprado";
import { bloqueDeLoCompradoDelProyecto, textoDeLaReunionDeHandoff } from "@/lib/handoff/lo-comprado-server";
import { textoDeLaPropuestaParaElHandoff } from "@/lib/business-cases/texto-para-agentes";
import { guardarVersionDelDocumento, guardarVersionDeLaIA } from "@/lib/canvas/versiones";
import { loadCanvasesConContenido } from "@/lib/pieces/piece-content";
import { DESARROLLO_CANVAS } from "@/lib/canvas/canvas-defs";
import { runExploracionGeneration } from "@/lib/canvas/exploracion-generate";
import { runImplementacionGeneration } from "@/lib/canvas/implementacion-generate";
import { loadCanvasContext, loadHandoffContext, loadHandoffDelHermanoMayorContext, loadPriorRelationshipContext, loadCiclosAnterioresContext } from "@/lib/canvas/load-canvas-context";
import { cargarContextoDelDetalle } from "@/lib/contexto/cargar";
import { renderDetalleDeCronograma, renderLoQueYaHay, clasificacionDeTags } from "@/lib/contexto/detalle-cronograma";
import { huellasDeFrontera, type HuellasDeFrontera } from "@/lib/contexto/frontera-del-cronograma";
import { vetoSiElHandoffEsDeOtro, componerExclusiones, exclusionDelSistema } from "@/lib/handoff/duenio";
import { leerPedidoDelHandoff, modoDeGeneracion, respuestaDelModo } from "@/lib/handoff/congelado";
import { congelarHandoff, leerCongelado, materialDesdeElCongelado } from "@/lib/handoff/congelado-server";
import { runSugerenciasDelHandoff } from "@/lib/handoff/sugerencias-server";
import { PASO_DE_LAS_SUGERENCIAS } from "@/lib/agents/historial-corridas";
import { exploracionParaElHandoff } from "@/lib/exploraciones/handoff";
import { DETALLE_CRONOGRAMA_ID, idDeVarianteDetalle, esAgenteDeDetalle, pipelineKeyDeProyecto, tipoExigidoPorAgente, elegirAgente, GRUPOS_RESUELTOS_POR_TIPO } from "@/lib/agents/resolver";
import { debeAnteponerSemanaCero } from "@/lib/timeline/semana-cero";
import { bloqueDeOperativa } from "@/lib/cs/hubspot-ops-block";
import { etiquetaDeSala, prefijoDeSala } from "@/lib/sessions/etiqueta-de-sala";
import { buildInternalDomainsSet } from "@/lib/sessions/categorize";
import { getSessionCategories } from "@/lib/cache/session-categories";
import {
  cierreDeLaCorridaVetada,
  estructuraParaElDetalle,
  fusionarDetalleEnElBorrador,
  leerPedidoDeTareas,
  marcarTareasEnCurso,
  prevalidarPedidoDeTareas,
  type PedidoDeTareas,
} from "@/lib/timeline/borrador-del-detalle";
import { fuentesDeLaGeneracion, type FuentesDeLaGeneracion } from "@/lib/timeline/explicacion-de-la-propuesta";
import { explicarConLasFuentesNuevas } from "@/lib/timeline/fuentes-de-la-explicacion";
import { ubicarHechas } from "@/lib/timeline/hechas-fuera-de-lugar";
import { MENSAJE_PROPUESTA_CAMBIO } from "@/lib/timeline/escribir-estructura";
import type { EstructuraSupuesta } from "@/lib/contexto/cronograma-para-agentes";
import { PLANIFICACION_HANDOFF_KEYS } from "@/components/landing/configs/planificacion.defs";
import { syncFlowchartsToProcesos } from "@/lib/canvas/sync-procesos-blocks";
import { fetchTranscriptContent } from "@/lib/sessions/transcript";
import { getKickoffSessionDate } from "@/lib/sessions/project-sessions";
import { esPresupuestoAgotado, humanizeAgentError } from "@/lib/agents/anthropic-error";
import { motivoDeLaRespuesta } from "@/lib/agents/run-error";
import { autoClassifyOrphanSessions } from "@/lib/projects/analyze-participants";
import { computeHandoffReadiness, projectHasEraEngagements } from "@/lib/handoff/feeding";
import { isSalesPresence } from "@/lib/handoff/sales-presence";
import { getProjectHandoffSessions, getClientSessions } from "@/lib/sessions/project-sources";
import { fetchCompanyTimeline, fetchCompanyTimelineSplit, serializeTimeline, projectEraSince } from "@/lib/hubspot/company-timeline";
import {
  sanitizeTags,
  tagLabels,
  labelForTag,
  normalizeTag,
  ejeExcluyenteDe,
  tipoDeImplementacion,
  EJE_TIPO_IMPLEMENTACION,
  SERVICE_TO_PRODUCT,
  RECURRENTE_TAG,
  hasTechnicalScope,
} from "@/lib/tags/catalog";
import { canvasOf, canvasOfNested } from "@/lib/pieces/canvas-query";
import { instruccionesDelDocumento } from "@/lib/contexto/material-del-documento";
import { pieceByAgentGroup } from "@/lib/pieces/registry";
import { piezaAplica, pieceReadiness } from "@/lib/flow/piece-readiness";
import { deSiempreArchivado } from "@/lib/artefactos/archivados-server";

// ── Reparación de JSON truncado por límite de tokens ──────────────────────────
// Cuenta brackets/braces abiertos y cierra los que faltan.
function repairTruncatedJson(s: string): string | null {
  let inStr = false, esc = false, depth = 0, arrDepth = 0;
  for (const ch of s) {
    if (esc)              { esc = false; continue; }
    if (ch === "\\" && inStr) { esc = true;  continue; }
    if (ch === '"')       { inStr = !inStr;  continue; }
    if (inStr)            continue;
    if      (ch === "{")  depth++;
    else if (ch === "}")  depth--;
    else if (ch === "[")  arrDepth++;
    else if (ch === "]")  arrDepth--;
  }
  // Si ya está balanceado no hay nada que reparar
  if (depth <= 0 && arrDepth <= 0 && !inStr) return null;
  const suffix =
    (inStr ? '"' : "") +
    "]".repeat(Math.max(0, arrDepth)) +
    "}".repeat(Math.max(0, depth));
  return s + suffix;
}

// ── Sesiones: lectura desde la caché local (FirefliesSession = Fireflies + Meet) ──

type RawSession = { id: string; title: string; date: number; participants: string[] };
type RawTranscript = RawSession;

type Params = { params: Promise<{ id: string }> };

/* ⛔ ACÁ VIVÍA EL GET `?stage=&step=` (retirado el 2026-08-19).
   Listaba los agentes de una subetapa y su historial de corridas, y su único consumidor era la
   pantalla de etapas del proyecto, que se borró con el subsistema.

   ⚠ NO CONFUNDIR CON EL POST DE ABAJO. El POST también resuelve el agente por `associatedStages`
   y `associatedStep`, y de ahí salen el handoff, el kickoff, el mapeo de procesos y el detalle
   del cronograma: 30 agentes activos, medidos. Ese carril NO se retira — el censo del 2026-08-18
   lo descartó de la tanda justamente por eso. Lo que se fue es esta lectura, no la resolución. */

// ── POST: ejecutar análisis ───────────────────────────────────────────────────
export const POST = withClientAccess(async (_req: NextRequest, { params }: Params) => {
  const { id: clientId } = await params;

  // ── 0. Leer parámetros del body ───────────────────────────────────────────────
  const body = await _req.json().catch(() => ({})) as {
    stage?: number;
    step?: number;
    stepLabel?: string;
    sectionLabel?: string;
    agentId?: string;
    sessionKeywords?: string[];
    projectId?: string;
    async?: boolean; // A2: si true → run en background + polling (agentes pesados)
    regeneratePhaseId?: string; // D.1 regen por fase: rehace SOLO esta fase del cronograma (agente de detalle)
    /** Vestigial: la mandaba la vista previa de «Regenerar» de una fase, que se fue en E2b. Nadie la
     *  lee: un pedido del agente de detalle sin `borrador` responde 409 «Nexus se actualizó». */
    preview?: boolean;
    /** El CSE ya vio el aviso de "esta pieza no le corresponde al proyecto" y sigue igual. */
    forzar?: boolean;
    /** La plantilla de un ENTREGABLE (lib/entregables/registro.ts). Sin ella, la que el documento ya tiene anotada (o la
     *  de siempre); una que no es de ese entregable responde 400 antes de crear la corrida. */
    plantilla?: string;
    /** El diagnóstico (2026-10-23): quien genera ya vio que casi nada de lo que lee está confirmado y sigue igual. Sin esto
     *  y con casi nada confirmado, responde 409 `SUPUESTOS_SIN_VALIDAR` antes de crear la corrida. */
    aSabiendas?: boolean;
    /** E2a: el paso 2 de «Regenerar todo» / «Generar cronograma» completa el BORRADOR del cronograma
     *  (lib/timeline/borrador-del-detalle.ts): el que el CSE tiene enfrente (`token` + `version`), o
     *  uno nuevo si no había propuesta de fases (`token` null). Desde E2b también «Regenerar» de una
     *  fase (`token` null). El agente de detalle sin esto responde 409: es una pestaña de antes.
     *  E2c: con `recalcular` (solo con token), recalcula las tareas de las fases desfasadas. */
    borrador?: { token: string | null; version: number | null; recalcular?: { sin: string[] } };
    /** 3b (DECISIONS «El handoff se congela»): con el handoff congelado, `{ modo: "sugerir" }` («Buscar lo
     *  nuevo») o `{ modo: "rehacer", motivo }` («Rehacer desde cero»). Sin esto y congelado: 409. */
    handoff?: unknown;
  };
  const bodyStage: number        = typeof body?.stage === "number" ? body.stage : 1;
  const bodyStep: number         = typeof body?.step  === "number" ? body.step  : 0;
  const bodyStepLabel: string | null    = body?.stepLabel    ?? null;
  const bodySectionLabel: string | null = body?.sectionLabel ?? null;
  const bodyAgentId: string | null      = body?.agentId      ?? null;
  let bodyProjectId: string | null = body?.projectId ?? null;
  const regeneratePhaseId: string | null =
    typeof body?.regeneratePhaseId === "string" && body.regeneratePhaseId ? body.regeneratePhaseId : null;
  /* E2a: el paso 2 que completa el borrador. `pedidoDeTareas` se valida con el agente ya resuelto;
     `timelineDelBorrador` lo fija la prevalidación y `sobreDelDetalle` es la estructura SUPUESTA
     que lee el agente (y que la fusión usa tal cual, en memoria). Todas las escrituras del borrador
     viven en lib/timeline/borrador-del-detalle.ts: esta ruta no escribe el borrador. */
  let pedidoDeTareas: PedidoDeTareas | null = null;
  let timelineDelBorrador: string | null = null;
  let sobreDelDetalle: EstructuraSupuesta | null = null;
  /* 3b: qué se hace con el handoff (lib/handoff/congelado.ts › modoDeGeneracion). Lo fija la puerta del
     congelado, en la rama del handoff de abajo: «generar» es lo de siempre; «sugerir» corre «Buscar lo nuevo»
     (lib/handoff/sugerencias-server.ts) en vez de la generación; «rehacer» corre la generación de siempre y
     vuelve a congelar al terminar. */
  let modoDelHandoff: "generar" | "sugerir" | "rehacer" = "generar";
  let congeladoDesde: string | null = null;
  let motivoDelRehacer: string | null = null;
  let quienRehace: string | null = null;
  // El pop-up de Agentes (y el tab "Información del cliente") manda projectId con el
  // SENTINEL "__strategy__", que NO es un id de Project real → FK violation en
  // agentRun.create (AgentRun_projectId_fkey). Lo resolvemos al proyecto __strategy__
  // real del cliente, o null si no existe (projectId es nullable).
  if (bodyProjectId === SENTINEL_SERVICE_TYPE) {
    const strat = await prisma.project.findFirst({
      where: { clientId, serviceType: SENTINEL_SERVICE_TYPE },
      select: { id: true },
    });
    bodyProjectId = strat?.id ?? null;
  }
  /* ⛔ UN PROYECTO DEL BODY NO ES DE NADIE HASTA QUE SE CRUZA CON EL CLIENTE DE LA URL.
     `withClientAccess` validó el cliente de la URL, no el proyecto del body: con el id crudo, un CSE
     con acceso a un solo cliente podía generar o regenerar los documentos de IA del proyecto de OTRO
     (auditoría 2026-09-03). Un proyecto ajeno es 404, indistinguible de uno inexistente, a propósito.
     Va ANTES de cargar nada: ningún runner ni escritura ve un id que no pasó por acá. */
  if (bodyProjectId) {
    const propio = await proyectoDelCliente(prisma, { projectId: bodyProjectId, clientId });
    if (!propio) return apiError("not_found", 404);
  }
  // Señal para confirmar en dev que corre el código nuevo y si llegó async (A2).
  console.log(`[analyze] POST agentId=${bodyAgentId ?? "—"} async=${body?.async === true} stage=${bodyStage} step=${bodyStep} project=${bodyProjectId ?? "—"}`);

  // ── 1. Cargar datos del cliente ──────────────────────────────────────────────
  const client = await prisma.client.findUnique({
    where: { id: clientId },
    select: { name: true, company: true, industry: true, notes: true, hubspotCompanyId: true },
  });
  if (!client) return apiError("not_found", 404);

  const companyName = client.company ?? client.name ?? "la empresa";

  // ── 2. Extraer titleTerms y domainFilter ─────────────────────────────────────
  const titleTerms: string[] = [];
  if (client.name) {
    for (const t of extractTitleTerms(client.name)) {
      if (!titleTerms.includes(t)) titleTerms.push(t);
    }
  }
  if (client.company) {
    const raw = client.company.trim();
    if (/^https?:\/\//i.test(raw)) {
      try {
        const stem = new URL(raw).hostname.replace(/^www\./i, "").toLowerCase().split(".")[0];
        if (stem.length >= 3 && !titleTerms.includes(stem)) titleTerms.push(stem);
      } catch { /* URL inválida */ }
    } else {
      for (const t of extractTitleTerms(raw)) {
        if (!titleTerms.includes(t)) titleTerms.push(t);
      }
    }
  }

  // ── Lookup agente por stage+step+section ─────────────────────────────────
  /* E4 (2026-09): un agente retirado (lib/agents/retirados.ts) no es candidato aunque su fila siga
     ACTIVE: ni por id ni por el respaldo `associatedStep === null`. Cae en el 409 de abajo. */
  const agentCandidates = (
    await prisma.agent.findMany({
      where: {
        status: "ACTIVE",
        OR: [
          { associatedStages: { isEmpty: true } },
          { associatedStages: { has: bodyStage } },
        ],
      },
    })
  ).filter((a) => !esAgenteRetirado(a.id));

  let agent = null;
  if (bodyAgentId) {
    // Lookup directo por ID (más seguro cuando hay múltiples secciones en un mismo step)
    agent = agentCandidates.find((a) => a.id === bodyAgentId) ?? null;
  } else {
    // Lookup por step + sectionLabel (fallback legacy)
    const byStep = agentCandidates.filter((a) => a.associatedStep === bodyStep);
    agent =
      (bodySectionLabel
        ? byStep.find((a) => a.sectionLabel === bodySectionLabel)
        : null) ??
      byStep[0] ??
      agentCandidates.find((a) => a.associatedStep === null) ??
      null;
  }

  if (!agent) {
    /* ⚠ 409, no 200. Hasta el 2026-08-13 esto devolvía 200 con `cards: []`, y el resultado era
       una MENTIRA en pantalla: `CanvasAgentButton` ve `res.ok`, no encuentra `runId`, y cae a
       su rama de éxito → el CSE apretaba «Generar» y leía «Listo — sin resultados». El agente
       nunca corrió. Pasó de verdad con el canvas de Entrega, y el modo de falla es de TODOS los
       agentes: alcanza con que su fila no exista o quede en DRAFT (el default del API), que es
       justo lo que produce un deploy sin correr el seed.
       Los cuatro callers ya leen `data.message ?? data.error` en la rama de error, así que el
       mensaje llega a todos sin tocar ninguno. */
    const pedido = bodyAgentId ? ` («${bodyAgentId}»)` : "";
    return NextResponse.json(
      {
        agent: null,
        cards: [],
        run: null,
        error: "NO_AGENT_CONFIGURED",
        message:
          `Este agente${pedido} no está configurado en la base: no existe o no está activo, ` +
          `así que no corrió nada. Si es un agente nuevo, falta correr su seed.`,
      },
      { status: 409 },
    );
  }

  /* ── EL CINTURÓN DEL TIPO (auditoría 2026-08-08; ampliado ciclo 2) ──────────
     Un agente tipado es DE un tipo de proyecto. El despacho por id no pasaba por ningún
     resolver, así que un click (o un curl) podía correr el prompt de Desarrollo sobre una
     Implementación — sin error y sin log, el accidente exacto que el resolver mata en el GET.
     Espejo de esa regla acá, en la única puerta de ejecución.
     ⚠ El tipo NO vive solo en la columna: las variantes X2 lo llevan en el ID (van sin
     `pipelineKey` por convención). Gatear solo por la columna dejaba pasar el despacho
     directo de una variante — por eso `tipoExigidoPorAgente` es la única fuente. */
  const tipoExigido = tipoExigidoPorAgente(agent);
  const necesitaTipoDelProyecto =
    !!tipoExigido || (!!agent.agentGroup && GRUPOS_RESUELTOS_POR_TIPO.includes(agent.agentGroup));
  let tipoDelProyecto: ReturnType<typeof pipelineKeyDeProyecto> = null;
  if (necesitaTipoDelProyecto && bodyProjectId) {
    const proyectoDelAgente = await prisma.project.findUnique({
      where: { id: bodyProjectId },
      select: { hubspotPipelineId: true },
    });
    tipoDelProyecto = pipelineKeyDeProyecto(proyectoDelAgente?.hubspotPipelineId ?? null);
  }
  if (tipoExigido && tipoDelProyecto !== tipoExigido) {
    return apiError(
      `Este agente es de proyectos de tipo "${tipoExigido}" y este proyecto no lo es.`,
      400,
    );
  }

  /* ── LA DIRECCIÓN CONTRARIA DEL MISMO CINTURÓN (auditoría 2026-08-11) ───────
     Lo de arriba tapa "agente tipado sobre el proyecto equivocado". Faltaba el reverso, y es
     el que estaba VIVO: el agente GENÉRICO de handoff sobre un proyecto de Desarrollo o Sitio
     web. `tipoExigidoPorAgente` devuelve null para el genérico, así que no había veto.

     El inventario de secciones de la pantalla de etapa (el GET de arriba) no recibe projectId
     —no puede saber de qué tipo es el proyecto— y filtra `pipelineKey: null`, así que en la
     etapa 1 / paso 0 de un Desarrollo el ÚNICO handoff que lista es el genérico «Sales→CS».
     Un clic en «Analizar» corría el prompt de Customer Success sobre ese proyecto:
     `persistTimelineFromAgentOutput` PISA `tags` (la clasificación entera, incluido el
     bidireccional `recurrente`), sella `handoffGeneratedAt` y re-propone las fases — encima del
     handoff tipado. Sin error, sin log.

     La regla, y es la MISMA que ya aplica el GET /handoff: el handoff de un proyecto lo corre
     el agente que su tipo RESUELVE, y ningún otro. Se compara contra `elegirAgente` sobre los
     candidatos ACTIVE, no contra una tabla aparte — con los 2 agentes tipados en DRAFT (el
     estado de hoy en producción) el resolver devuelve el genérico y esto no cambia nada. */
  if (agent.agentGroup && GRUPOS_RESUELTOS_POR_TIPO.includes(agent.agentGroup) && bodyProjectId) {
    const delGrupo = agentCandidates.filter((a) => a.agentGroup === agent!.agentGroup);
    const elQueCorresponde = elegirAgente(delGrupo, tipoDelProyecto);
    if (elQueCorresponde && elQueCorresponde.id !== agent.id) {
      return apiError(
        "Este proyecto tiene su propio agente de handoff según su tipo: generalo desde la pestaña Handoff del proyecto, no desde la pantalla de etapa.",
        400,
      );
    }
  }

  /* ── X2: la VARIANTE POR TIPO del detalle del cronograma ────────────────────
     Si existe `agent-timeline-detail--<tipo>` ACTIVE para el pipeline de este proyecto, corre
     ELLA; si no, el genérico de siempre — cero cambio hasta sembrar una variante. Por
     convención de id y no por agentGroup, a propósito: ver lib/agents/resolver.ts. */
  if (agent.id === DETALLE_CRONOGRAMA_ID && bodyProjectId) {
    const proyectoDelDetalle = await prisma.project.findUnique({
      where: { id: bodyProjectId },
      select: { hubspotPipelineId: true },
    });
    const varianteId = idDeVarianteDetalle(
      pipelineKeyDeProyecto(proyectoDelDetalle?.hubspotPipelineId ?? null),
    );
    if (varianteId) {
      const variante = await prisma.agent.findFirst({ where: { id: varianteId, status: "ACTIVE" } });
      if (variante) {
        console.log(`[analyze] detalle del cronograma: corre la variante ${variante.id}`);
        agent = variante;
      }
    }
  }

  // RBAC por SECCIÓN de artefacto (PERM-F5): los agentes que ESCRIBEN un artefacto
  // (handoff / kickoff / procesos / cronograma) exigen el permiso `generate` (si el
  // artefacto no existe) o `regenerate` (si ya existe) de su sección — matriz
  // editable en /team. Los agentes de análisis interno y el de AVANCE del cronograma
  // (solo propone, el CSE confirma) mantienen el acceso normal (withClientAccess).
  // «Buscar lo nuevo» sobre un handoff congelado pide `handoff.congelar` y no `regenerate` (etapa 3b): no
  // reescribe el handoff. «Rehacer desde cero» sigue con la celda de siempre. Un «sugerir» sobre un handoff sin
  // congelar lo corta la puerta del congelado, más abajo, antes de cualquier trabajo.
  const artifactGate = gateDelPedidoDelHandoff(
    await resolveArtifactGate(agent, clientId, bodyProjectId ?? null),
    agent.agentGroup === "handoff" ? leerPedidoDelHandoff(body?.handoff) : null,
    bodyProjectId ?? null,
  );
  if (artifactGate) {
    const gateGuard = await guardPermission(artifactGate.section, artifactGate.action);
    if (gateGuard instanceof NextResponse) {
      return NextResponse.json(
        { error: "GENERATION_FORBIDDEN", message: artifactGateMessage(artifactGate) },
        { status: 403 },
      );
    }
  }

  /* Los ENTREGABLES (lib/entregables/registro.ts) no consumen las fuentes crudas ni el flujo de cards/block-format de
     este handler: delegan en `generarEntregable` (lib/entregables/generar-server.ts), que corre el runner self-contained
     de cada uno —desde el 2026-10-17 también el del kickoff (lib/canvas/kickoff-generate.ts)—. Se resuelve por id para
     no tocar a ningún otro agente: los agentes dormidos de esos grupos siguen por el camino genérico. */
  const entregableDelAgente = entregablePorAgente(agent.id);

  // Ídem el agente de Exploración (guía interna de descubrimiento, una HERRAMIENTA del proyecto: sin plantilla): delega
  // en `runExploracionGeneration`, que arma su propio input (handoff ancla + historial del cliente + tags + canvases del
  // proyecto) y persiste. Resuelto por id.
  const isExploracionAgent = agent.id === "agent-exploracion-canvas";

  // La planificación principal es un entregable (arriba); este id sigue para separar los agentes LEGACY del grupo.
  const isPlanificacionAgent = agent.id === "agent-planificacion-canvas";

  // Ídem Implementación (guía de construcción + prompts de Breeze).
  const isImplementacionAgent = agent.id === "agent-implementacion-canvas";


  // ── D.1: fail-fast del agente de detalle de cronograma ──────────────────────
  // Este agente DETALLA un esqueleto existente (fases con ids). Sin proyecto o
  // sin timeline con fases no hay nada que detallar — se corta acá, antes de
  // recolectar fuentes o llamar a Claude.
  // Por convención de id: el base O una variante por tipo (agent-timeline-detail--<tipo>).
  const isTimelineDetailAgent = esAgenteDeDetalle(agent.id);
  /* El Kickoff y la planificación LEGACY (los agentes dormidos del grupo; el principal hace
     short-circuit a su runner) reemplazan el mensaje base entero más abajo (10b y 10b''). */
  const isKickoffAgent = agent.id === "agent-kickoff-canvas";
  const isPlanificacionGroupLegacy = agent.agentGroup === "planificacion" && !isPlanificacionAgent;
  /* ¿Este agente usa el mensaje base? El kickoff, el detalle y la planificación legacy (con
     proyecto) lo reemplazan entero, así que armarlo era pagar de más: llamadas a HubSpot
     (asociaciones de deals, line items, timeline de la empresa), lecturas de reuniones, la base de
     conocimiento y los documentos del cliente, para tirarlos (Memoria de la cuenta · Etapa 0: 18
     corridas del kickoff y 23 del detalle en 60 días). */
  const armaElMensajeBase = !(
    bodyProjectId &&
    (isKickoffAgent || isTimelineDetailAgent || isPlanificacionGroupLegacy)
  );
  /* E2a: el `borrador` lo usa el paso 2 de «Regenerar todo» (el detalle, todas las fases) y, desde
     E2b, «Regenerar» de una fase, solo con token null (nace su borrador, con `soloFase`). Mal formado,
     con otro agente, o una fase dentro de un borrador abierto (token; llega con E3): 400, antes de
     crear nada. */
  const pedidoLeido = leerPedidoDeTareas(body?.borrador);
  if (
    pedidoLeido === "invalido" ||
    (pedidoLeido !== null && (!isTimelineDetailAgent || (regeneratePhaseId !== null && pedidoLeido.token !== null)))
  ) {
    return NextResponse.json(
      { error: "PEDIDO_INVALIDO", message: "El pedido de tareas del borrador no es válido: recarga la página y vuelve a intentar." },
      { status: 400 },
    );
  }
  /* ⛔ LA REGLA (E2b, 2026-09-25): el agente de detalle solo arma tareas dentro de un borrador. Un
     pedido sin `borrador` se corta ANTES de crear la corrida, así no paga una salida que no se puede
     aplicar (y no revienta más abajo, donde `timelineDelBorrador` y `sobreDelDetalle` se dan por
     hechos). No es una lápida: E4 borró las lápidas y esto se queda. `{ error, message }`: los
     lectores muestran `message` primero. */
  if (isTimelineDetailAgent && pedidoLeido === null) {
    return NextResponse.json(
      { error: "NEXUS_ACTUALIZADO", message: "Nexus se actualizó: recarga la página y vuelve a pedirlo." },
      { status: 409 },
    );
  }
  pedidoDeTareas = pedidoLeido;
  if (isTimelineDetailAgent) {
    if (!bodyProjectId) {
      return NextResponse.json(
        { error: "NO_TIMELINE", message: "El agente de detalle necesita un proyecto." },
        { status: 400 },
      );
    }
    const tl = await prisma.projectTimeline.findUnique({
      where: { projectId: bodyProjectId },
      select: { id: true, _count: { select: { phases: true } } },
    });
    if (!tl || tl._count.phases === 0) {
      return NextResponse.json(
        {
          error: "NO_TIMELINE",
          message: "No hay cronograma con fases para detallar. Genera primero el esqueleto (handoff) o créalo a mano en el canvas Cronograma.",
        },
        { status: 400 },
      );
    }
    /* E2a: el borrador que se va a completar, comprobado ANTES de crear la corrida (no se paga una
       que no se va a guardar): el que el CSE tiene enfrente, o ninguno si no había propuesta. */
    if (pedidoDeTareas) {
      const vetoDelBorrador = await prevalidarPedidoDeTareas(tl.id, pedidoDeTareas);
      if (vetoDelBorrador) return NextResponse.json(vetoDelBorrador, { status: 409 });
      timelineDelBorrador = tl.id;
    }
    // «Regenerar» de una fase: la fase tiene que ser de este cronograma. La protección no está acá: la
    // propuesta nace con `soloFase`, y aplicarla (/timeline/borrador/aplicar) no toca lo que tiene
    // avance ni lo escrito a mano. E2b: ya no se parchea la foto publicada.
    if (regeneratePhaseId) {
      const phase = await prisma.timelinePhase.findFirst({
        where: { id: regeneratePhaseId, timelineId: tl.id },
        select: { id: true },
      });
      if (!phase) {
        return NextResponse.json(
          { error: "PHASE_NOT_FOUND", message: "La fase a regenerar no existe en este cronograma." },
          { status: 404 },
        );
      }
    }
  }

  // ── Handoff scopeado al proyecto: sin sesiones clasificadas a ESTE proyecto no
  //    hay nada que investigar → cortar antes de crear el run (sin fallback client-wide).
  if (agent.agentGroup === "handoff" && bodyProjectId) {
    /* La QUINTA puerta, y la única que de verdad impide el documento duplicado: el botón
       de la pantalla se puede saltear, pero la generación siempre pasa por acá. Si el
       handoff de este proyecto es el del hermano, generarlo acá crearía un segundo
       documento del mismo trato vendido. */
    const vetoDuenio = await vetoSiElHandoffEsDeOtro(bodyProjectId);
    if (vetoDuenio) return vetoDuenio;

    /* ── LA PUERTA DEL CONGELADO (etapa 3b, DECISIONS «El handoff se congela») ──────────────────
       Un handoff congelado ya no lo regenera la IA. Va DESPUÉS del veto (de quién es el handoff) y
       ANTES de cualquier trabajo de la generación (lo vigila lib/handoff/congelado.test.ts): una pestaña
       de antes, que manda el pedido sin modo, recibe 409 sin pagar nada. «Buscar lo nuevo» sin nada
       posterior al congelado también se corta acá, antes de crear la corrida. */
    const pedidoDelHandoff = leerPedidoDelHandoff(body?.handoff);
    if (pedidoDelHandoff === "invalido") {
      return NextResponse.json(
        { error: "PEDIDO_INVALIDO", message: "El pedido del handoff no es válido: recarga la página y vuelve a intentarlo." },
        { status: 400 },
      );
    }
    const congelado = await leerCongelado(bodyProjectId);
    const modo = modoDeGeneracion({ congelado: congelado.congelado, pedido: pedidoDelHandoff });
    if (typeof modo !== "string") {
      const r = respuestaDelModo(modo.error);
      return NextResponse.json(r.body, { status: r.status });
    }
    if (modo === "sugerir" && congelado.at) {
      const nuevo = await materialDesdeElCongelado(bodyProjectId, new Date(congelado.at));
      if (nuevo.reuniones.length === 0 && nuevo.fuentesManuales.length === 0) {
        const r = respuestaDelModo("SIN_NOVEDADES", congelado.at);
        return NextResponse.json(r.body, { status: r.status });
      }
    }
    modoDelHandoff = modo;
    congeladoDesde = congelado.at;
    if (modo === "rehacer" && pedidoDelHandoff?.modo === "rehacer") {
      motivoDelRehacer = pedidoDelHandoff.motivo;
      quienRehace = await triggeredByEmail();
    }

    // Auto-sanar: adoptar las sesiones HUÉRFANAS del cliente (matcheadas a nivel
    // cliente pero sin SessionProject) y reclasificarlas. Cubre el caso del proyecto
    // creado DESPUÉS de que ya existían sesiones (sync de HubSpot) → el handoff
    // funciona sin que el CSE tenga que clasificar a mano. El clasificador decide el
    // proyecto correcto, así que en multi-proyecto no asigna a ciegas a este.
    const projSessionCount = await prisma.sessionProject.count({
      where: { projectId: bodyProjectId, included: true },
    });
    if (projSessionCount === 0) {
      await autoClassifyOrphanSessions(clientId).catch(() => {});
    }

    // ── Gate de MATERIAL con PISO ──────────────────────────────────────────────
    // El handoff debe poder generarse SIEMPRE que exista CUALQUIER fuente real de
    // contexto — es lo que pidió el usuario ("todo lo que entra al contexto alimenta;
    // se debe poder generar y regenerar"). Cuenta como material: (a) una sesión que
    // alimenta el handoff (aunque su transcript aún no llegó — la confianza/transcript
    // son un HINT de orden/aviso, no un veto), (b) una fuente manual pegada, o (c) un
    // engagement de HubSpot de la ERA del proyecto (reuniones/llamadas de venta que no
    // vinieron por Meet). Solo se BLOQUEA cuando el contexto está TOTALMENTE vacío —
    // nunca un handoff de la nada. HubSpot se consulta SOLO si no hay ni feeding ni
    // manual, para no pagar el round-trip en el caso común.
    const readiness = await computeHandoffReadiness(bodyProjectId);
    let hasMaterial = readiness.feedingCount > 0 || readiness.manualSources > 0;
    if (!hasMaterial) {
      hasMaterial = await projectHasEraEngagements(bodyProjectId);
    }
    if (!hasMaterial) {
      return NextResponse.json(
        {
          error: "NO_HANDOFF_SOURCES",
          message:
            "Este proyecto todavía no tiene ninguna fuente de contexto: ni una sesión que alimente el handoff, ni actividad de HubSpot en su rango, ni una fuente manual. Incluí una sesión desde la columna Google Meet del Contexto, promoví una reunión de HubSpot, o pegá una fuente manual.",
        },
        { status: 400 },
      );
    }
  }

  // ── Kickoff: el handoff es su única fuente. Sin handoff GENERADO (≥1 bloque en el
  //    canvas Handoff) no hay nada de qué partir → cortar antes de correr, en vez de
  //    generar bloques placeholder "Falta el handoff". No se exige que esté aceptado:
  //    el kickoff es interno y usa el handoff aunque esté en borrador.
  if (agent.id === "agent-kickoff-canvas" && bodyProjectId) {
    const handoffBlockCount = await prisma.canvasBlock.count({
      where: { section: { canvas: canvasOfNested("handoff", { projectId: bodyProjectId }) } },
    });
    if (handoffBlockCount === 0) {
      return NextResponse.json(
        { error: "NO_HANDOFF", message: "Este proyecto no tiene handoff generado. Generá el handoff antes de correr el kickoff." },
        { status: 400 },
      );
    }
  }

  // ── La pieza no le corresponde a este proyecto ──────────────────────────────
  // AVISA, no bloquea: los tags se equivocan y los proyectos son raros; una pieza que se
  // niega a existir por un tag mal puesto obliga a pelear con la herramienta en el peor
  // momento. Pero generar en silencio era peor — hasta acá, el requerimiento técnico
  // corría en CUALQUIER proyecto, y el único lugar que miraba sus tags era el encadenado
  // automático del handoff. El CSE se enteraba leyendo un documento que no venía al caso.
  if (bodyProjectId) {
    const destino = agent.agentGroup ? pieceByAgentGroup(agent.agentGroup) : null;
    if (destino && !body.forzar) {
      const proj = await prisma.project.findUnique({
        where: { id: bodyProjectId },
        select: { tags: true, hubspotPipelineId: true },
      });
      const hechos = { tags: proj?.tags ?? [], hubspotPipelineId: proj?.hubspotPipelineId ?? null };
      if (!piezaAplica(destino.slug, hechos)) {
        const r = pieceReadiness(destino.slug, { ...hechos, piezasConContenido: [] });
        return NextResponse.json(
          { error: "PIECE_NOT_APPLICABLE", message: r.reason, slug: destino.slug },
          { status: 400 },
        );
      }
    }
  }

  // ── La plantilla de un entregable (2026-10-17): se valida ANTES de crear la corrida ─────────────────────────────────
  const plantillaPedida = typeof body?.plantilla === "string" && body.plantilla ? body.plantilla : null;
  if (plantillaPedida && (!entregableDelAgente || !plantillaDe(entregableDelAgente.slug, plantillaPedida))) {
    return apiError(`La plantilla «${plantillaPedida}» no es de este documento.`, 400);
  }
  // Quién pide la generación de un entregable: queda con la plantilla anotada en el documento.
  const quienPideElEntregable = entregableDelAgente ? await triggeredByEmail() : null;

  // ── El diagnóstico sobre supuestos (2026-10-23): con casi nada confirmado, se pide confirmación ANTES de la corrida ──
  // (lib/canvas/diagnostico-confirmado.ts). El botón la pide con un diálogo y vuelve con `aSabiendas`. Si el cálculo
  // falla, no frena: el aviso es una ayuda, no una puerta.
  if (entregableDelAgente?.slug === "diagnosis" && bodyProjectId && !body.aSabiendas) {
    const confirmado = await loConfirmadoDelProyecto(bodyProjectId).catch(() => null);
    // `pideConfirmacion`: casi nada confirmado, o (desde el 2026-10-24, M2) un ciclo de SmartLoop sin exploración leída.
    if (confirmado?.pideConfirmacion) {
      return NextResponse.json(
        { error: ERROR_SUPUESTOS_SIN_VALIDAR, message: mensajeDeSupuestos(confirmado), piezas: confirmado.piezas },
        { status: 409 },
      );
    }
  }

  // ── A2: el trabajo real (contexto → LLM → persistencia) va en un closure para
  // poder ejecutarlo síncrono (modo normal) o detached (modo async). Captura todo
  // el scope de arriba (body, agent, client, etc.) — sin threading de variables.
  // existingRunId != null → modo async: el AgentRun ya existe (RUNNING); en vez de
  // crear uno nuevo al final, se actualiza ese.
  const runAnalysisWork = async (existingRunId: string | null): Promise<NextResponse> => {

  // Fase visible del run (best-effort, fire-and-forget): el GET [runId] la expone y
  // useAgentRun la pinta en el disparador ("Analizando sesiones…" en vez de un label
  // estático por minutos). Solo aplica en modo async — el modo síncrono no pollea.
  // Mismo patrón que el generate de business cases (el único que ya escribía fases).
  const setPhase = (phase: string) => {
    if (!existingRunId) return;
    prisma.agentRun.update({ where: { id: existingRunId }, data: { currentPhase: phase } }).catch(() => {});
  };

  // Cierre común de los runners self-contained. Ninguno pasa por el bloque que graba
  // `AgentRun.output` (paso 12) porque cortan antes: el run quedaba con output "{}" y sin
  // ClientContextCard, así que el GET [runId] respondía cards:[] y el toast del polling
  // decía "Listo — sin resultados" con el canvas COMPLETO en pantalla. Dejamos en el
  // output cuántas secciones se escribieron —única señal contable de estos runners, que
  // persisten CanvasBlocks, no cards— para que el resumen del toast diga la verdad.
  const finishRunnerShortCircuit = async (r: { canvasId: string; sectionCount: number; salidaEnLaCorrida?: unknown }) => {
    // El historial de versiones (21 nov): lo que acaba de escribir la IA. Nunca lanza.
    await guardarVersionDeLaIA(r.canvasId, await triggeredByEmail().catch(() => null));
    // El kickoff deja en la corrida su salida entera (la lee el visor del historial): esa no se pisa con el conteo.
    if (existingRunId && r.salidaEnLaCorrida === undefined) {
      await prisma.agentRun
        .update({ where: { id: existingRunId }, data: { output: JSON.stringify({ sectionCount: r.sectionCount }) } })
        .catch(() => {}); // el output es señal, no dato: si falla no se tumba la generación
    }
    return NextResponse.json({ ok: true, canvasId: r.canvasId, sections: r.sectionCount, runId: existingRunId });
  };

  // ── «Buscar lo nuevo» sobre un handoff congelado (etapa 3b) ──────────────────
  // No es la generación: lee solo lo posterior al congelado y deja sugerencias en borrador, con su cita. No
  // pasa por la persistencia de abajo (ni `persistTimelineFromAgentOutput`, ni etiquetas, ni el sello, ni el
  // resumen, ni los resultados, ni la ficha, ni el auto-desarrollo). La salida la escribe el runner.
  if (modoDelHandoff === "sugerir" && bodyProjectId && congeladoDesde) {
    setPhase("Buscando lo nuevo en las reuniones…");
    const r = await runSugerenciasDelHandoff({
      projectId: bodyProjectId,
      agentRunId: existingRunId,
      desde: new Date(congeladoDesde),
    });
    return NextResponse.json({
      ok: true,
      canvasId: r.canvasId,
      sugerencias: r.sugerencias,
      sections: r.secciones,
      runId: existingRunId,
    });
  }

  // ── Los ENTREGABLES (kickoff, diagnóstico, planificación, integraciones, entrega): la función única ───────────────
  // (lib/entregables/generar-server.ts, 2026-10-17). La misma que usa el chat de Nexus: asegura el canvas, arma el input,
  // genera con la plantilla, persiste y anota la plantilla en el documento. El gating (artifact-gate) ya corrió arriba;
  // acá solo se ejecuta el trabajo, atribuido a esta corrida.
  if (entregableDelAgente && bodyProjectId) {
    return finishRunnerShortCircuit(
      await generarEntregable({
        projectId: bodyProjectId,
        slug: entregableDelAgente.slug,
        plantillaId: plantillaPedida,
        agentRunId: existingRunId,
        porEmail: quienPideElEntregable,
        alFase: setPhase,
      }),
    );
  }

  // ── Exploración: short-circuit al runner self-contained ───────────────────────
  // Mismo trato que Desarrollo: el runner asegura el canvas, arma su input desde el
  // handoff + el historial del cliente + tags + canvases, y persiste. El gating
  // (artifact-gate, celda `exploracion`) ya corrió arriba.
  if (isExploracionAgent && bodyProjectId) {
    return finishRunnerShortCircuit(
      await runExploracionGeneration({ projectId: bodyProjectId, agentRunId: existingRunId }),
    );
  }

  // ── Implementación: short-circuit al runner self-contained ────────────────────
  if (isImplementacionAgent && bodyProjectId) {
    setPhase("Derivando la construcción…");
    return finishRunnerShortCircuit(
      await runImplementacionGeneration({ projectId: bodyProjectId, agentRunId: existingRunId }),
    );
  }

  // ── 3. Cargar notas, documentos, cards y deal en paralelo ────────────────────
  setPhase("Leyendo el contexto del cliente…");

  /**
   * ── EL ZOOM, DEL LADO DE LOS DATOS (2026-08-08) ──────────────────────────────
   * Los documentos del cliente, las notas del workspace y las tarjetas de contexto YA guardan de
   * qué proyecto son (`projectId` en las tres tablas) y las tres queries lo ignoraban: traían
   * TODO lo del cliente. Para un hermano menor eso significaba que la propuesta comercial de la
   * implementación —el bloque más pesado del prompt, 12.000 caracteres— entraba sin marca justo
   * cuando el agente tiene que escribir «¿qué vendimos?».
   *
   * ⚠ `projectId: null` SE INCLUYE a propósito: es material del cliente que nadie asignó a ningún
   * proyecto (el caso mayoritario hoy), y excluirlo dejaría al handoff sin contexto en vez de
   * enfocado. Lo que se saca es lo que pertenece EXPLÍCITAMENTE a otro proyecto.
   *
   * Solo aplica al handoff por-proyecto: los demás agentes siguen viendo al cliente entero.
   */
  const soloDeEsteProyecto =
    agent.agentGroup === "handoff" && bodyProjectId
      ? { OR: [{ projectId: bodyProjectId }, { projectId: null }] }
      : {};

  /* ClientContextCard y StageNote SALIERON del prompt (Memoria de la cuenta · Etapa 0): medido en
     producción, 0 StageNote y 0 cards en canvas — el handoff recibía plantillas vacías presentadas
     como «conocimiento validado». La memoria de la cuenta ocupa ese lugar (ver `memoriaDelHandoff`,
     abajo). Los documentos solo se leen si este agente usa el mensaje base. */
  const [clientDocumentsResult, dealProjectResult] =
    await Promise.allSettled([
      !armaElMensajeBase ? Promise.resolve([]) : prisma.clientDocument.findMany({
        /* ⚠ AND EXPLÍCITO, NO SPREAD (auditoría 2026-08-08): esta query ya tiene su propio
           OR (contenido|FILE), y en JS la key posterior PISA a la del spread — el filtro por
           proyecto se descartaba en silencio al construir el objeto, sin error de tsc y con
           la guarda en verde. El bloque de 12.000 chars de la propuesta comercial de la
           implementación —EL caso que la Tanda H vino a arreglar— seguía entrando entero.
           `AND: [{}]` es un no-op válido de Prisma para los agentes no-handoff. */
        where: {
          clientId,
          AND: [
            soloDeEsteProyecto,
            // Los documentos que el cliente subió en el cuestionario previo ya entran por su propio
            // bloque (lib/cuestionario/contexto.ts), CON su «qué es». Acá entrarían otra vez, sin él.
            { cuestionarioPestanaId: null },
            // Lo subido en el «Contexto adicional» de una pieza ya entra por esa pieza (y una minuta de la
            // preventa puede traer precios): acá solo lo subido en Documentos (lib/documents/origen-del-adjunto.ts).
            SIN_ORIGEN_DE_CONTEXTO,
            {
              OR: [
                { content: { not: null } }, // Docs with text content
                { type: "FILE" },            // All FILE docs (even without extracted text)
              ],
            },
          ],
        },
        select: { stage: true, step: true, title: true, content: true, type: true, fileName: true, fileSize: true, mimeType: true },
        orderBy: { createdAt: "desc" },
        take: 20,
      }),
      // Buscar el deal asociado al proyecto (si hay projectId)
      bodyProjectId
        ? prisma.project.findUnique({ where: { id: bodyProjectId }, select: { hubspotDealId: true, serviceType: true, tags: true, createdAt: true, hubspotCreatedAt: true, hermanoCsProjectId: true, hubspotStatus: true, hubspotPriority: true, hubspotBlockReason: true, hubspotBlockDetail: true, hubspotAdoptionState: true } })
        : Promise.resolve(null),
    ]);

  if (clientDocumentsResult.status === "rejected") console.error("[analyze] clientDocuments error:", clientDocumentsResult.reason);
  if (dealProjectResult.status === "rejected") console.error("[analyze] dealProject error:", dealProjectResult.reason);

  const clientDocuments = clientDocumentsResult.status === "fulfilled" ? clientDocumentsResult.value : [];
  const dealProject = dealProjectResult.status === "fulfilled" ? dealProjectResult.value : null;

  /**
   * ── EL HERMANO MAYOR, LEÍDO UNA SOLA VEZ ────────────────────────────────────
   * De él salen las TRES etiquetas de procedencia que hacen posible el zoom: el caveat del
   * historial de HubSpot, la marca del deal de la implementación, y el rótulo de su documento.
   * Una sola lectura para que las tres digan exactamente el mismo nombre — si cada una
   * resolviera por su cuenta, podrían divergir sin que nada avise.
   * `null` para una Implementación o para un proyecto que va solo: ahí no hay nada que etiquetar
   * y el prompt queda byte-idéntico al de siempre.
   */
  const hermanoMayor =
    agent.agentGroup === "handoff" && bodyProjectId && dealProject?.hermanoCsProjectId
      ? await prisma.project.findUnique({
          where: { id: dealProject.hermanoCsProjectId },
          select: { id: true, name: true, hubspotDealId: true, clientId: true },
        })
      : null;

  // ── 3b. Obtener line items del deal y datos de adquisición desde HubSpot ──────
  let dealContent = "";
  let acquisitionContent = "";
  let companyTimelineContent = "";
  // Historial de engagements ANTERIOR a la era del proyecto (solo handoff por-proyecto):
  // trasfondo comprimido de implementaciones pasadas — se inyecta en un bloque aparte.
  let companyTimelinePrevContent = "";
  // Tanda L — fecha de cierre (epoch ms) del deal DE ESTE PROYECTO, si resuelve y está
  // Ganado. null = sin ancla (deal sin cerrar, sin hubspotDealId, o el try de abajo falló) →
  // el helper de presupuesto de sesiones cae a un solo bloque por recencia.
  let dealProjectCloseDate: number | null = null;
  // Sin mensaje base (kickoff, detalle, planificación legacy) no se llama a HubSpot: lo que trae
  // solo vive en ese mensaje (ver `armaElMensajeBase`). El `try` queda pegado al `if` para no
  // re-indentar el bloque (tiene plantillas de texto multilínea que cambiarían el prompt).
  if (armaElMensajeBase) try {
    const { getSystemHubspotClient, getHubspotClient } = await import("@/lib/hubspot/client");
    // Buscar la cuenta HubSpot del cliente (o la del sistema)
    const hsAccount = await prisma.hubspotAccount.findFirst({
      where: { clientId },
      select: { id: true },
    });
    const hsClient = hsAccount
      ? await getHubspotClient(hsAccount.id)
      : await getSystemHubspotClient();

    // Recolectar todos los deal IDs: el del proyecto + todos los de la empresa
    const allDealIds = new Set<string>();
    if (dealProject?.hubspotDealId) allDealIds.add(dealProject.hubspotDealId);

    if (client.hubspotCompanyId) {
      const assocRes = await hsClient.apiRequest({
        method: "GET",
        path: `/crm/v3/objects/companies/${client.hubspotCompanyId}/associations/deals?limit=50`,
      });
      if (assocRes.status === 200) {
        const assocData = (await assocRes.json()) as { results?: { id: string }[] };
        (assocData.results ?? []).forEach((r) => allDealIds.add(r.id));
      }
    }

    const dealId = allDealIds.size > 0 ? [...allDealIds][0] : null; // para compatibilidad hacia abajo

    // ── Fetch datos de adquisición de la empresa (en paralelo con deal) ──────────
    if (client.hubspotCompanyId) {
      const acqProps = [
        "hs_analytics_source",
        "hs_analytics_source_data_1",
        "hs_analytics_source_data_2",
        "hs_latest_source",
        "hs_latest_source_data_1",
        "hs_latest_source_data_2",
        "hs_analytics_first_touch_converting_campaign",
        "hs_analytics_last_touch_converting_campaign",
        "first_conversion_event_name",
        "recent_conversion_event_name",
        "num_conversion_events",
        "hs_analytics_last_visit_timestamp",
      ].join(",");

      const acqRes = await hsClient.apiRequest({
        method: "GET",
        path: `/crm/v3/objects/companies/${client.hubspotCompanyId}?properties=${acqProps}`,
      });

      if (acqRes.status === 200) {
        const acqData = (await acqRes.json()) as {
          properties?: {
            hs_analytics_source?: string;
            hs_analytics_source_data_1?: string;
            hs_analytics_source_data_2?: string;
            hs_latest_source?: string;
            hs_latest_source_data_1?: string;
            hs_latest_source_data_2?: string;
            hs_analytics_first_touch_converting_campaign?: string;
            hs_analytics_last_touch_converting_campaign?: string;
            first_conversion_event_name?: string;
            recent_conversion_event_name?: string;
            num_conversion_events?: string;
            hs_analytics_last_visit_timestamp?: string;
          };
        };
        const p = acqData.properties ?? {};
        const acqLines: string[] = [];
        if (p.hs_analytics_source) acqLines.push(`Fuente del registro: ${p.hs_analytics_source}`);
        if (p.hs_analytics_source_data_1) acqLines.push(`Detalle fuente original 1: ${p.hs_analytics_source_data_1}`);
        if (p.hs_analytics_source_data_2) acqLines.push(`Detalle fuente original 2: ${p.hs_analytics_source_data_2}`);
        if (p.hs_latest_source) acqLines.push(`Fuente de tráfico más reciente: ${p.hs_latest_source}`);
        if (p.hs_latest_source_data_1) acqLines.push(`Detalle fuente reciente 1: ${p.hs_latest_source_data_1}`);
        if (p.hs_latest_source_data_2) acqLines.push(`Detalle fuente reciente 2: ${p.hs_latest_source_data_2}`);
        if (p.hs_analytics_first_touch_converting_campaign) acqLines.push(`Campaña primera conversión: ${p.hs_analytics_first_touch_converting_campaign}`);
        if (p.hs_analytics_last_touch_converting_campaign) acqLines.push(`Campaña última conversión: ${p.hs_analytics_last_touch_converting_campaign}`);
        if (p.first_conversion_event_name) acqLines.push(`Primera conversión: ${p.first_conversion_event_name}`);
        if (p.recent_conversion_event_name) acqLines.push(`Conversión más reciente: ${p.recent_conversion_event_name}`);
        if (p.num_conversion_events) acqLines.push(`Total de conversiones: ${p.num_conversion_events}`);
        if (p.hs_analytics_last_visit_timestamp) {
          const lastVisit = new Date(p.hs_analytics_last_visit_timestamp);
          if (!isNaN(lastVisit.getTime())) {
            acqLines.push(`Última interacción web: ${lastVisit.toLocaleDateString("es-ES", { day: "numeric", month: "long", year: "numeric" })}`);
          }
        }
        if (acqLines.length > 0) acquisitionContent = acqLines.join("\n");
      }
    }

    // ── Fetch todos los deals en paralelo ────────────────────────────────────────
    if (allDealIds.size > 0) {
      const dealIds = [...allDealIds];

      // Función helper para obtener notas de un objeto HubSpot (deal o company)
      const fetchHubspotNotes = async (objectType: string, objectId: string): Promise<string[]> => {
        try {
          const notesAssocRes = await hsClient.apiRequest({
            method: "GET",
            path: `/crm/v3/objects/${objectType}/${objectId}/associations/notes?limit=50`,
          });
          if (notesAssocRes.status !== 200) return [];
          const notesAssoc = (await notesAssocRes.json()) as { results?: { id: string }[] };
          const noteIds = (notesAssoc.results ?? []).map((r) => r.id);
          if (noteIds.length === 0) return [];

          const notesBatch = await hsClient.apiRequest({
            method: "POST",
            path: "/crm/v3/objects/notes/batch/read",
            body: {
              inputs: noteIds.map((id) => ({ id })),
              properties: ["hs_note_body", "hs_timestamp", "hs_attachment_ids"],
            },
          });
          if (notesBatch.status !== 200) return [];
          const notesData = (await notesBatch.json()) as {
            results?: { properties: { hs_note_body?: string; hs_timestamp?: string } }[]
          };
          return (notesData.results ?? [])
            .filter((n) => n.properties.hs_note_body?.trim())
            .sort((a, b) => {
              const ta = new Date(a.properties.hs_timestamp ?? 0).getTime();
              const tb = new Date(b.properties.hs_timestamp ?? 0).getTime();
              return tb - ta; // más recientes primero
            })
            .map((n) => {
              const date = n.properties.hs_timestamp
                ? new Date(n.properties.hs_timestamp).toLocaleDateString("es-ES", { day: "numeric", month: "short", year: "numeric" })
                : null;
              return date ? `[${date}] ${n.properties.hs_note_body!.trim()}` : n.properties.hs_note_body!.trim();
            });
        } catch {
          return [];
        }
      };

      // Fetch todos los deals + sus notas en paralelo
      const dealsData = await Promise.all(
        dealIds.map(async (dId) => {
          const [dealRes, liRes, dealNotes] = await Promise.all([
            hsClient.apiRequest({
              method: "GET",
              path: `/crm/v3/objects/deals/${dId}?properties=dealname,amount,closedate,dealstage,description,hs_is_closed_won,pipeline`,
            }),
            hsClient.apiRequest({
              method: "GET",
              path: `/crm/v3/objects/deals/${dId}/associations/line_items?limit=50`,
            }),
            fetchHubspotNotes("deals", dId),
          ]);

          const deal = dealRes.status === 200
            ? (await dealRes.json()) as { properties?: { dealname?: string; amount?: string; closedate?: string; dealstage?: string; description?: string; hs_is_closed_won?: string } }
            : null;

          const liAssoc = liRes.status === 200
            ? (await liRes.json()) as { results?: { id: string }[] }
            : null;
          const liIds = (liAssoc?.results ?? []).map((r) => r.id);

          let lineItemsText = "";
          if (liIds.length > 0) {
            const liDetail = await hsClient.apiRequest({
              method: "POST",
              path: "/crm/v3/objects/line_items/batch/read",
              body: {
                inputs: liIds.map((id) => ({ id })),
                properties: ["name", "quantity", "price", "amount", "hs_sku", "description"],
              },
            });
            if (liDetail.status === 200) {
              const liData = (await liDetail.json()) as {
                results?: { properties: { name?: string; quantity?: string; price?: string; amount?: string; hs_sku?: string; description?: string } }[]
              };
              lineItemsText = (liData.results ?? [])
                .map((li) => {
                  const p = li.properties;
                  const parts = [`- **${p.name ?? "Sin nombre"}**`];
                  if (p.hs_sku) parts.push(`SKU: ${p.hs_sku}`);
                  if (p.quantity && p.quantity !== "1") parts.push(`Cantidad: ${p.quantity}`);
                  if (p.amount ?? p.price) parts.push(`Precio: $${parseFloat(p.amount ?? p.price ?? "0").toLocaleString()}`);
                  if (p.description?.trim()) parts.push(`Descripción: ${p.description.trim()}`);
                  return parts.join(" | ");
                })
                .join("\n");
            }
          }

          return { deal, lineItemsText, dealNotes, id: dId };
        })
      );

      // Tanda L — la fecha de cierre DEL DEAL DE ESTE PROYECTO (por id exacto, mismo patrón
      // que esDealDelMayor más abajo), para partir las sesiones de venta del handoff en
      // "antes"/"después" del cierre (lib/handoff/session-budget.ts). Solo confía en
      // `hs_is_closed_won === "true"`: `closedate` puede existir en un deal todavía ABIERTO
      // (fecha estimada de la cuenta de HubSpot), y ahí no es un cierre real.
      if (agent.agentGroup === "handoff" && bodyProjectId && dealProject?.hubspotDealId) {
        const dpDeal = dealsData.find((d) => d.id === dealProject.hubspotDealId);
        const p = dpDeal?.deal?.properties;
        if (p?.hs_is_closed_won === "true" && p.closedate) {
          const t = new Date(p.closedate).getTime();
          const inicio = (dealProject.hubspotCreatedAt ?? dealProject.createdAt).getTime();
          // Un trato de OTRO ciclo del cliente no ancla nada (caso «CAV - SHP», ver esTratoDeOtroCiclo).
          if (!isNaN(t) && esTratoDeOtroCiclo(t, inicio)) {
            console.warn(`[analyze handoff] el trato del proyecto ${bodyProjectId} cerró el ${p.closedate}, más de 6 meses antes de que el proyecto existiera: no se usa como ancla.`);
          } else if (!isNaN(t)) dealProjectCloseDate = t;
        }
      }

      // Fetch notas de la empresa (en paralelo con todo lo anterior)
      const companyNotes = client.hubspotCompanyId
        ? await fetchHubspotNotes("companies", client.hubspotCompanyId)
        : [];

      // ── Handoff por-proyecto: excluir deals que pertenecen a OTRO proyecto activo del
      // cliente. La tabla de deals es client-wide (associations de la company) y metía el
      // deal del proyecto vecino con monto/entregable/notas — dato tan fuerte que ninguna
      // instrucción de exclusión del CSE podía contra él (visto en RC: el handoff de CRM
      // documentaba el conector DocuSign). Matching determinista por NOMBRE normalizado
      // (los Services de HubSpot nacen con el mismo nombre que su deal), mismo espíritu
      // que la ventana temporal del timeline: filtrar datos, no rogarle al modelo.
      /* El deal del hermano MAYOR se resuelve por ID EXACTO (hermanoCsProjectId →
         Project.hubspotDealId), no por nombre. Decisión de negocio del zoom (2026-08-08):
         NO se filtra — el hermano menor ve todo el material — pero entra ETIQUETADO, porque
         el repo ya midió que «el deal del vecino era un dato tan fuerte que ninguna
         instrucción de exclusión podía contra él». findUnique directo y NO la lista de
         activos: el mayor puede estar Finalizado y proyectoClasificableWhere lo dejaría
         afuera. */
      const hermanoMayorDelDeal = hermanoMayor;
      let isForeignProjectDeal: (dealName: string) => boolean = () => false;
      if (agent.agentGroup === "handoff" && bodyProjectId) {
        const activeProjects = await prisma.project.findMany({
          where: proyectoClasificableWhere({ clientId }),
          select: { id: true, name: true },
        });
        const norm = (s: string) =>
          s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim();
        // Solapa si son iguales o uno contiene al otro COMPLETO (mín. 10 chars el contenido,
        // para que un nombre genérico corto tipo "CRM" no dispare falsos positivos).
        const overlaps = (a: string, b: string) =>
          a === b || (b.length >= 10 && a.includes(b)) || (a.length >= 10 && b.includes(a));
        const currentName = norm(activeProjects.find((p) => p.id === bodyProjectId)?.name ?? "");
        const otherNames = activeProjects
          .filter((p) => p.id !== bodyProjectId)
          .map((p) => norm(p.name))
          .filter(Boolean);
        isForeignProjectDeal = (dealName: string) => {
          const dn = norm(dealName);
          if (!dn) return false;
          // Si matchea el proyecto ACTUAL, se queda (aunque se parezca a otro).
          if (currentName && overlaps(dn, currentName)) return false;
          return otherNames.some((on) => overlaps(dn, on));
        };
      }

      const esDealDelMayor = (id: string) =>
        !!hermanoMayorDelDeal?.hubspotDealId && id === hermanoMayorDelDeal.hubspotDealId;

      // Construir el bloque de deals
      const foreignDeals: string[] = [];
      const dealBlocks = dealsData
        .filter((d) => d.deal?.properties?.dealname)
        .filter((d) => {
          const name = d.deal!.properties!.dealname!;
          // El id exacto gana al nombre: el deal del mayor entra SIEMPRE (etiquetado abajo).
          if (esDealDelMayor(d.id)) return true;
          if (isForeignProjectDeal(name)) {
            foreignDeals.push(name);
            return false;
          }
          return true;
        })
        .map((d, i) => {
          const p = d.deal!.properties!;
          const name = p.dealname ?? `Deal ${d.id}`;
          const amount = p.amount ? `$${parseFloat(p.amount).toLocaleString()}` : null;
          const closeDate = p.closedate
            ? new Date(p.closedate).toLocaleDateString("es-ES", { day: "numeric", month: "long", year: "numeric" })
            : null;
          const stage = p.dealstage ?? null;
          const isWon = p.hs_is_closed_won === "true";

          const lines = [`**Deal ${i + 1}: ${name}**${amount ? ` (${amount})` : ""}${stage ? ` — Etapa: ${stage}` : ""}${closeDate ? ` — Cierre: ${closeDate}` : ""}${isWon ? " ✓ Ganado" : ""}`];
          if (p.description?.trim()) lines.push(`Descripción: ${p.description.trim()}`);
          if (d.lineItemsText) lines.push(`Productos:\n${d.lineItemsText}`);
          if (d.dealNotes.length > 0) {
            lines.push(`Notas del deal (${d.dealNotes.length}):\n${d.dealNotes.slice(0, 10).map((n) => `  • ${n}`).join("\n")}`);
          }
          /* Un trato ganado que cerró más de 6 meses antes de que este proyecto existiera es de un
             ciclo ANTERIOR: entra (es historia del cliente), pero rotulado, para que el agente no
             lo lea como «lo que se vendió» (caso «CAV - SHP»: el trato de 2025 trajo una integración
             SAP que nadie vendió en 2026). */
          const cierreMs = p.closedate ? new Date(p.closedate).getTime() : NaN;
          if (
            agent.agentGroup === "handoff" &&
            dealProject &&
            isWon &&
            !isNaN(cierreMs) &&
            esTratoDeOtroCiclo(cierreMs, (dealProject.hubspotCreatedAt ?? dealProject.createdAt).getTime())
          ) {
            lines.unshift(
              `⚠ ESTE NEGOCIO ES DE UN CICLO ANTERIOR DEL CLIENTE (cerró ${closeDate}, más de 6 meses antes de que existiera este proyecto): ` +
                `es historia, NO lo que se vendió ahora. No copies su alcance, sus integraciones ni sus fechas como de ESTE proyecto.`,
            );
          }
          if (esDealDelMayor(d.id)) {
            lines.unshift(
              `⚠ ESTE NEGOCIO ES DEL PROYECTO PRINCIPAL «${hermanoMayorDelDeal!.name}» (la implementación de HubSpot): ` +
                `usalo SOLO como contexto de fondo. El alcance de ESTE proyecto NO sale de acá, ` +
                `salvo lo que hable de integración, desarrollo o sitio web.`,
            );
          }
          return lines.join("\n");
        });

      if (foreignDeals.length > 0) {
        console.log(
          `[analyze handoff] deals de OTROS proyectos excluidos del contexto: ${foreignDeals.join(" · ")}`,
        );
      }
      if (hermanoMayorDelDeal?.hubspotDealId && dealsData.some((d) => esDealDelMayor(d.id))) {
        console.log(
          `[analyze handoff] deal del hermano mayor «${hermanoMayorDelDeal.name}» etiquetado (no filtrado).`,
        );
      }
      if (dealBlocks.length > 0) {
        dealContent = `## Deals en HubSpot (${dealBlocks.length} total)\n\n` + dealBlocks.join("\n\n---\n\n");
      }

      /* ⭐ LA PROPUESTA COMERCIAL DE ESTOS TRATOS (2026-11-18, caso RC · DocuSign). El desglose de lo vendido («≈ 40 horas
         de DocuSign dentro de las 20 horas mensuales del Acuerdo Macro») estaba SOLO en el caso de negocio publicado, y el
         handoff no lo leía: tomó como alcance un trato de junio que el acuerdo de octubre había absorbido. Entran los casos
         de negocio PUBLICADOS de los mismos tratos que ya entraron arriba (no los de otro proyecto activo, ni el del
         hermano mayor: ese es del proyecto principal), del MISMO cliente (invariante 1). El del trato del proyecto va
         primero; como mucho dos. */
      if (agent.agentGroup === "handoff") {
        const tratosQueEntraron = dealsData.filter((d) => {
          const nombre = d.deal?.properties?.dealname;
          if (!nombre || esDealDelMayor(d.id) || isForeignProjectDeal(nombre)) return false;
          /* Un trato de un CICLO ANTERIOR (cerró más de 6 meses antes de que existiera el proyecto) entra arriba como
             historia, rotulado; su propuesta NO: diría «lo vendido» de otro ciclo (revisión del 2026-11-18). */
          const cierre = d.deal?.properties?.closedate ? new Date(d.deal.properties.closedate).getTime() : NaN;
          return !(dealProject && !isNaN(cierre) && esTratoDeOtroCiclo(cierre, (dealProject.hubspotCreatedAt ?? dealProject.createdAt).getTime()));
        });
        const nombreDelTrato = new Map(tratosQueEntraron.map((d) => [d.id, d.deal!.properties!.dealname!]));
        if (nombreDelTrato.size > 0) {
          try {
            const propuestas = await prisma.businessCase.findMany({
              where: { clientId, hubspotDealId: { in: [...nombreDelTrato.keys()] }, status: "PUBLISHED", publishedSnapshot: { not: Prisma.DbNull } },
              select: { name: true, hubspotDealId: true, publishedSnapshot: true, publishedAt: true },
              orderBy: { publishedAt: "desc" },
              take: 6,
            });
            const delProyecto = dealProject?.hubspotDealId ?? null;
            const enOrden = [
              ...propuestas.filter((p) => p.hubspotDealId === delProyecto),
              ...propuestas.filter((p) => p.hubspotDealId !== delProyecto),
            ].slice(0, 2);
            const textos = enOrden
              .map((p) =>
                textoDeLaPropuestaParaElHandoff({
                  nombre: p.name,
                  trato: p.hubspotDealId ? (nombreDelTrato.get(p.hubspotDealId) ?? null) : null,
                  publishedSnapshot: p.publishedSnapshot,
                }),
              )
              .filter(Boolean);
            if (textos.length > 0) {
              dealContent +=
                `\n\n## Propuestas comerciales publicadas de estos tratos (lo que se le presentó al cliente)\n` +
                `Si una propuesta reparte un contrato de horas entre varios trabajos y le asigna horas a ESTE proyecto, eso es lo vendido de este proyecto (va en "limites.horasVendidas" con su cita).\n\n` +
                textos.join("\n\n---\n\n");
            }
          } catch (e) {
            console.warn("[analyze handoff] no se pudieron leer las propuestas comerciales:", e instanceof Error ? e.message : e);
          }
        }
      }

      // Agregar notas de la empresa al dealContent
      if (companyNotes.length > 0) {
        dealContent += `\n\n## Notas de la empresa en HubSpot (${companyNotes.length})\n` +
          companyNotes.slice(0, 15).map((n) => `• ${n}`).join("\n");
      }
    }

    // ── Timeline de HubSpot (notas + llamadas/reuniones con transcript/resumen de Zoom) ──
    // Vía la API v1 de engagements (funciona con los scopes actuales). Alimenta la
    // generación de los canvases que consumen fuentes crudas (handoff, diagnóstico) y, por
    // ende, el cronograma inicial que propone el agente de handoff. Reusa el hsClient ya
    // construido arriba. El kickoff usa el handoff curado (no fuentes crudas), así que no lo ve.
    if (client.hubspotCompanyId) {
      try {
        // Handoff por-proyecto: los engagements se PARTEN por la ERA del proyecto — los
        // de la era entran completos como material; los ANTERIORES entran comprimidos y
        // etiquetados como trasfondo (clave en re-implementaciones: describen lo que YA
        // existe construido, sin volver a mezclar el historial completo idéntico en
        // todos los proyectos del cliente). Legacy sin proyecto y demás agentes:
        // historial completo (comportamiento previo).
        if (agent.agentGroup === "handoff" && dealProject) {
          const { current, previous } = await fetchCompanyTimelineSplit(
            hsClient,
            client.hubspotCompanyId,
            projectEraSince(dealProject),
          );
          // Exclusiones por-ítem (la "X" de la columna HubSpot) — sacar los engagements
          // que el humano marcó como de otro proyecto, tanto de la era como del trasfondo.
          const excludedEng = bodyProjectId
            ? new Set(
                (
                  await prisma.handoff.findUnique({
                    where: { projectId: bodyProjectId },
                    select: { excludedEngagementIds: true },
                  })
                )?.excludedEngagementIds ?? [],
              )
            : new Set<string>();
          const keptCurrent = current.filter((i) => !excludedEng.has(i.id));
          const keptPrevious = previous.filter((i) => !excludedEng.has(i.id));
          companyTimelineContent = serializeTimeline(keptCurrent);
          companyTimelinePrevContent =
            keptPrevious.length > 0 ? serializeTimeline(keptPrevious, { perItemChars: 400 }) : "";
          if (keptPrevious.length > 0) {
            console.log(
              `[analyze handoff] historial previo a la era del proyecto: ${keptPrevious.length} engagements (comprimidos como trasfondo)`,
            );
          }
          if (excludedEng.size > 0) {
            console.log(`[analyze handoff] ${excludedEng.size} engagement(s) de HubSpot excluidos a mano`);
          }
        } else {
          companyTimelineContent = await fetchCompanyTimeline(hsClient, client.hubspotCompanyId);
        }
      } catch (e) {
        console.error("[analyze] HubSpot company timeline error:", e);
      }
    }
  } catch (e) {
    console.error("[analyze] HubSpot deal error:", e);
    // No es bloqueante — continúa sin los datos del deal
  }

  // ── 4. Buscar y traer transcripciones (Fireflies + Google Meet) ──────────────
  if (armaElMensajeBase) setPhase("Analizando sesiones…");
  // Cargar TODOS los emails internos del equipo Smarteam — necesarios para:
  //  - Etiquetar sesiones como "puras de ventas" vs "mixtas" (handoff/kickoff).
  //  - Distinguir participantes internos vs externos (cliente, HubSpot reps).
  // Sales = subset con role in ("Sales", "Ventas").
  // OJO: en seed el role es "Sales" (no "Ventas") — antes esta query devolvía
  // vacío y TODAS las sesiones caían en "CS" por defecto.
  const allTeam = await prisma.teamMember.findMany({
    select: { email: true, name: true, area: true },
  });
  const internalEmails = new Set(allTeam.map((m) => m.email.toLowerCase()));
  // Ventas = área de ventas ∪ preventa técnica (fuente única: lib/handoff/sales-presence).
  const salesEmails = new Set(
    allTeam.filter(isSalesPresence).map((m) => m.email.toLowerCase()),
  );

  // ── Filtro especial para el agente Handoff Sales→CS ─────────────────────────
  // Fuente ÚNICA de la política: lib/handoff/session-relevance.ts. Dos capas:
  //
  //   1. RELEVANCIA de la sesión (classifyHandoffSession, con las listas importadas):
  //      EXCLUDE por título gana ("implementación", "adopción", "review", weekly…);
  //      luego INCLUDE por título ("hand off", "traspaso", "kickoff" — el kickoff SÍ
  //      alimenta el handoff); título neutro → "Ventas en la sala".
  //
  //   2. POLÍTICA del LINK (linkFeedsHandoff, solo camino con proyecto): la sesión
  //      alimenta el handoff de ESTE proyecto solo si su link es PRIMARIO, secundario
  //      con confianza alta, o forzado a mano (handoffOverride). Evita que dos
  //      handoffs del mismo cliente repitan las mismas sesiones.
  //
  // El camino legacy sin proyecto además filtra: solo últimos 90 días.
  const isHandoffAgent = agent.agentGroup === "handoff";
  const HANDOFF_LOOKBACK_MS = 90 * 24 * 60 * 60 * 1000;
  const handoffCutoffMs = Date.now() - HANDOFF_LOOKBACK_MS;

  // ── Perfil de contexto por agente ─────────────────────────────────────────
  // El MAPEO DE PROCESOS necesita ver MUCHO más transcript que el resto (detectar
  // todos los procesos hablados: ventas, servicio, cobranza…): más sesiones, caps
  // de bloque amplios, timeline extendido y fuentes manuales. Los defaults del
  // "resto" son idénticos a los literales históricos → cero cambio para
  // handoff/diagnóstico/kickoff/planificación.
  const isMapeoAgent = agent.id === "agent-mapeo-inicial";
  const CTX = isMapeoAgent
    ? { maxSales: 7, maxCS: 8, perSessionChars: 9000, salesBlockCap: 60000, csBlockCap: 60000, timelineCap: 12000, manualCap: 20000 }
    : { maxSales: 6, maxCS: 6, perSessionChars: Infinity, salesBlockCap: 4000, csBlockCap: 5000, timelineCap: 8000, manualCap: 12000 };

  // El clasificador de relevancia para handoff vive en lib/handoff/session-relevance.ts
  // (importado arriba, compartido con la revisión A2 — Tanda L saca la copia inline que
  // tenía esta ruta, era una duplicación confirmada de classifyHandoffSession).
  const classifyForHandoff = (s: RawTranscript) =>
    classifyHandoffSession(s.title, s.participants, null, salesEmails);

  // Helper: si una sesión NO tiene transcript, devolver al menos su metadata
  // (título, fecha, participantes) para que el agente sepa que la reunión
  // existió aunque no haya contenido narrativo todavía.
  const buildFallbackMetadata = async (s: RawTranscript): Promise<string> => {
    const dateStr = new Date(s.date).toLocaleDateString("es-ES", {
      day: "2-digit", month: "long", year: "numeric",
    });
    const participants = s.participants.length > 0
      ? s.participants.slice(0, 10).join(", ")
      : "(sin participantes registrados)";
    return [
      `[Reunión sin transcript disponible — solo metadata]`,
      `Título: ${s.title}`,
      `Fecha: ${dateStr}`,
      `Participantes: ${participants}`,
      `Nota: el transcript de esta reunión aún no fue sincronizado o no se generó. Úsalo solo como señal de que el cliente tuvo actividad en esa fecha, sin asumir contenido narrativo.`,
    ].join("\n");
  };

  // Wrapper: intenta transcript real, si es null devuelve fallback con metadata.
  // `opts.maxChars` (Tanda L) — cota del presupuesto de sesiones; no aplica al fallback
  // (ya es corto por construcción).
  const fetchOrFallback = async (s: RawTranscript, opts?: { maxChars?: number }): Promise<string> => {
    const content = await fetchTranscriptContent(s.id, s.title, opts);
    if (content?.trim()) return content;
    return buildFallbackMetadata(s);
  };

  let firefliesContent = "";
  let salesFirefliesContent = "";
  let salesBeforeCloseContent = ""; // Tanda L — solo con dealProjectCloseDate resuelto
  let salesAfterCloseContent = ""; // Tanda L — solo con dealProjectCloseDate resuelto
  let manualSourcesContent = ""; // #handoff-manual — bloque de fuentes manuales (solo handoff)
  let reunionDeHandoffContent = ""; // 2026-12-03 — la reunión de handoff Sales→Service, aparte y primero (solo handoff por proyecto)
  let handoffSourceSessionIds: string[] = []; // ids de sesiones de ventas usadas (handoff)

  // Ídem §3b: sin mensaje base no se leen reuniones (el kickoff y el detalle leen las suyas en su
  // propio mensaje). El AgentRun del kickoff queda con `sourceSessionIds` vacío en vez de las
  // reuniones de venta del handoff, que nunca leyó.
  if (armaElMensajeBase) try {
    let matchingSessions: RawTranscript[] = [];
    // Link sesión↔proyecto para la política de feeding del handoff (isPrimary +
    // confidence + override). Solo aplica al camino con proyecto.
    const linkById = new Map<
      string,
      { isPrimary: boolean; confidence: number | null; handoffOverride: boolean | null }
    >();

    // ── 4a. Fuente de sesiones ────────────────────────────────────────────────
    // Handoff scopeado al proyecto: la fuente son EXACTAMENTE las sesiones
    // vinculadas a ESTE proyecto (SessionProject), traídas directo por id. NO se
    // usa el keyword/domain-search ni el clasificador heurístico de handoff: esos
    // existían para *adivinar* el scope cuando no había vínculo explícito. Ahora
    // que el proyecto declara sus sesiones, ESAS son el material a investigar
    // (aunque haya varias de ventas). Intersectar con el keyword-search perdía
    // sesiones reales del proyecto que no matcheaban dominio/título, y el
    // clasificador llegaba a excluir la única con transcript (p.ej. un título con
    // "revisión") dejando 0 sesiones → el agente corría vacío y fallaba.
    if (isHandoffAgent && bodyProjectId) {
      // Fuente = sesiones del proyecto que PERTENECEN a su cliente (chokepoint único;
      // descarta links cross-client stale/legacy). El override por sesión viene incluido.
      const { sessions } = await getProjectHandoffSessions(bodyProjectId);
      for (const s of sessions) {
        linkById.set(s.id, { isPrimary: s.isPrimary, confidence: s.confidence, handoffOverride: s.handoffOverride });
      }
      matchingSessions = sessions.map(({ id, title, date, participants }) => ({ id, title, date, participants }));
    } else {
      // Resto de agentes (y handoff legacy sin proyecto): TODAS las sesiones del
      // CLIENTE vía el chokepoint (client-scoped por resolvedClientId; sin cross-client).
      const clientSessions = await getClientSessions(clientId, { take: 200 });
      matchingSessions = clientSessions.map(({ id, title, date, participants }) => ({ id, title, date, participants }));
    }

    // Separar sesiones según el tipo de agente.
    let salesSessions: RawTranscript[];
    let csSessions: RawTranscript[];

    if (isHandoffAgent && bodyProjectId) {
      // Handoff scopeado al proyecto — política de LINK (linkFeedsHandoff): solo el link
      // PRIMARIO de la sesión, secundarios con confianza alta o forzados a mano; y de
      // esos, los que la regla de relevancia incluye (HANDOFF/KICKOFF por título, o
      // Ventas en la sala). Evita que dos handoffs del mismo cliente repitan las mismas
      // sesiones vía links secundarios. organizerEmail ya viene en participants (arriba).
      salesSessions = matchingSessions.filter((s) => {
        const link = linkById.get(s.id);
        if (!link) return false; // no debería pasar: matchingSessions salió del mismo fetch
        return linkFeedsHandoff(link, classifyForHandoff(s).include);
      });
      csSessions = [];
    } else if (isHandoffAgent) {
      // Handoff legacy sin proyecto: clasificación híbrida (title-based + Sales),
      // últimos 90 días. NO se le pasan CS-only sessions — sin Sales en la sala
      // y sin título de venta, esa sesión es post-handoff y confunde al agente
      // sobre "qué prometió Ventas".
      salesSessions = matchingSessions.filter(
        (s) => s.date >= handoffCutoffMs && classifyForHandoff(s).include,
      );
      csSessions = []; // intencionalmente vacío
    } else {
      // Resto de agentes: lógica clásica.
      // Sales = al menos UN participante es del equipo de Sales.
      // CS = todos los participantes son no-sales (típicamente handoffs, kickoffs,
      // sesiones de implementación, etc).
      salesSessions = matchingSessions.filter((s) =>
        s.participants.some((p) => salesEmails.has(p.toLowerCase())),
      );
      csSessions = matchingSessions.filter(
        (s) => !s.participants.some((p) => salesEmails.has(p.toLowerCase())),
      );
    }

    // Cap por sesión (perfil): evita que una sesión monstruosa se coma el presupuesto
    // de las demás. Infinity para el resto de agentes (comportamiento histórico).
    const capSession = (c: string) =>
      Number.isFinite(CTX.perSessionChars) ? c.slice(0, CTX.perSessionChars) : c;

    // Transcripciones de CS / Kickoff / Handoff (cap por perfil) — vacío para handoff agent.
    const topCS = csSessions.sort((a, b) => b.date - a.date).slice(0, CTX.maxCS);
    if (topCS.length > 0) {
      const contents = await Promise.all(topCS.map((s) => fetchOrFallback(s)));
      firefliesContent = contents.filter(Boolean).map(capSession).join("\n\n---\n\n");
    }

    // Transcripciones de ventas.
    // Si no hay transcript, se inyecta metadata (título, fecha, participantes)
    // para que el agente sepa al menos que la reunión existió.
    //
    // Tanda L (2026-08-09) — HANDOFF: ya no es un cupo fijo de 10 por fecha (en Wherex dejaba
    // afuera el 64% de las sesiones calificadas). `planHandoffSessionBudget` arma un
    // presupuesto de caracteres; con `dealProjectCloseDate` resuelto, separa "antes"/"después"
    // del cierre del deal — cada bloque con su propio presupuesto, así ninguno le gana espacio
    // al otro por pura cantidad de reuniones. Sin fecha de cierre, un solo bloque por recencia
    // (mismo criterio de hoy, ventana mucho más ancha). El resto de agentes conserva el cap
    // fijo por perfil de siempre.
    let topSales: RawTranscript[];
    if (isHandoffAgent) {
      const byId = new Map(salesSessions.map((s) => [s.id, s]));
      /* CON QUIEN fue cada reunion. El organizador YA viene plegado dentro de `participants` por
         los dos cargadores (foldOrganizer, project-sources.ts), asi que alcanza con esa lista.
         Sin el rotulo, el handoff no distingue una promesa hecha al cliente en su cara de un
         comentario nuestro de pasillo, y las escribe con el mismo peso. */
      const dominiosPropios = buildInternalDomainsSet(await getSessionCategories());
      /* ⭐ LA REUNIÓN DE HANDOFF SALES → SERVICE (2026-12-03, caso Cúprica; DECISIONS «Lo vendido manda»): va aparte,
         entera y primero, como la fuente PRINCIPAL de lo vendido. Sale del presupuesto de las demás para no repetirse.
         Solo las que ya ocurrieron y solo en el camino con proyecto (ya pasaron la política del link).
         ⛔ Solo las que TIENEN TEXTO (revisión del 3 dic): una recién hecha (la transcripción tarda hasta 48 h) o grabada
         sin Gemini llegaba como «fuente principal» con solo su título, y con la orden de mandar todo lo que no dice a
         «Fuera de alcance» el agente podía vaciar el alcance. Sin texto, va como una reunión más (en el presupuesto). */
      const candidatasDeHandoff = bodyProjectId ? reunionesDeHandoff(salesSessions.filter((s) => s.date <= Date.now())) : [];
      // ENTERA: sus notas y lo que se dijo (el lector de siempre entrega solo las notas cuando son largas).
      const leidasDeHandoff = await Promise.all(
        candidatasDeHandoff.map(async (ses) => ({ ses, txt: await textoDeLaReunionDeHandoff(ses.id, ses.title).catch(() => null) })),
      );
      const conTexto = leidasDeHandoff.filter((x): x is { ses: RawTranscript; txt: string } => !!x.txt);
      const deHandoff = conTexto.map((x) => x.ses);
      const idsDeHandoff = new Set(deHandoff.map((s) => s.id));
      reunionDeHandoffContent = bloqueDeLaReunionDeHandoffParaElHandoff(
        conTexto.map(({ ses, txt }) => `${prefijoDeSala(etiquetaDeSala({ participants: ses.participants }, dominiosPropios))}${txt}`),
      );
      const plan = planHandoffSessionBudget(
        salesSessions.filter((s) => !idsDeHandoff.has(s.id)).map((s) => ({ id: s.id, title: s.title, date: s.date })),
        dealProjectCloseDate,
        Date.now(),
      );
      topSales = [...deHandoff, ...plan.flatMap((p) => (byId.has(p.id) ? [byId.get(p.id)!] : []))];
      const renderBlock = async (block: HandoffSessionBlock) => {
        const items = plan.filter((p) => p.block === block);
        const contents = await Promise.all(
          items.map(async (p) => {
            const ses = byId.get(p.id)!;
            const txt = await fetchOrFallback(ses, { maxChars: p.maxChars });
            if (!txt) return txt;
            const etq = etiquetaDeSala({ participants: ses.participants }, dominiosPropios);
            return `${prefijoDeSala(etq)}${txt}`;
          }),
        );
        return contents.filter(Boolean).join("\n\n---\n\n");
      };
      if (dealProjectCloseDate !== null) {
        salesBeforeCloseContent = await renderBlock("antes_cierre");
        salesAfterCloseContent = await renderBlock("despues_cierre");
      } else {
        salesFirefliesContent = await renderBlock("sin_ancla");
      }
      handoffSourceSessionIds = topSales.map((s) => s.id);
    } else {
      topSales = salesSessions.sort((a, b) => b.date - a.date).slice(0, CTX.maxSales);
      if (topSales.length > 0) {
        const contents = await Promise.all(topSales.map((s) => fetchOrFallback(s)));
        salesFirefliesContent = contents.filter(Boolean).map(capSession).join("\n\n---\n\n");
      }
    }

    // #handoff-manual — fuentes MANUALES pegadas (reuniones que NO entraron por el sync).
    // Persistidas en HandoffSource → re-leídas en CADA corrida (sobreviven regeneración).
    // Solo para handoff; etiquetadas como manuales para distinguirlas del sync verificado.
    if (isHandoffAgent && bodyProjectId) {
      const manualSources = await prisma.handoffSource.findMany({
        where: { projectId: bodyProjectId, deletedAt: null },
        orderBy: { createdAt: "asc" },
        select: { title: true, content: true },
      });
      if (manualSources.length > 0) {
        const joined = manualSources
          .map((s, i) => `### Fuente manual: ${s.title?.trim() || `(sin título ${i + 1})`}\n${s.content.trim()}`)
          .join("\n\n---\n\n")
          .slice(0, CTX.manualCap);
        manualSourcesContent = `=== FUENTES MANUALES (transcripts/resúmenes pegados a mano — NO vinieron por el sync verificado de Google Workspace; usalos como fuente complementaria y atribuí explícitamente lo que salga de acá) ===\n${joined}\n\n`;
      }
    } else if (isMapeoAgent) {
      // El mapeo corre a nivel CLIENTE: una fuente manual pegada en cualquier proyecto
      // del cliente es evidencia de procesos → entran TODAS, etiquetadas por proyecto.
      const manualSources = await prisma.handoffSource.findMany({
        where: { deletedAt: null, project: { clientId } },
        orderBy: { createdAt: "asc" },
        select: { title: true, content: true, project: { select: { name: true } } },
        take: 30, // el bloque igual se recorta a manualCap; sin take, un cliente con muchas fuentes @db.Text cargaría MB para tirar casi todo
      });
      if (manualSources.length > 0) {
        const joined = manualSources
          .map((s, i) => `### Fuente manual [proyecto: ${s.project?.name ?? "?"}]: ${s.title?.trim() || `(sin título ${i + 1})`}\n${s.content.trim()}`)
          .join("\n\n---\n\n")
          .slice(0, CTX.manualCap);
        manualSourcesContent = `=== FUENTES MANUALES (transcripts/resúmenes pegados a mano por el equipo — fuente complementaria; atribuí explícitamente lo que salga de acá) ===\n${joined}\n\n`;
      }
    }

    if (isHandoffAgent) {
      const scopeLabel = bodyProjectId ? "sesiones del proyecto" : "clasificación 90d";
      console.log(
        `[analyze handoff] ${scopeLabel} (${matchingSessions.length} candidatas → ${salesSessions.length} incluidas → ${topSales.length} usadas):`,
      );
      for (const s of topSales) {
        const dateStr = new Date(s.date).toISOString().slice(0, 10);
        const reason = bodyProjectId ? "vinculada al proyecto" : classifyForHandoff(s).reason;
        console.log(`  ✓ [${dateStr}] "${s.title}" — ${reason}`);
      }
      // Excluidas = candidatas que NO terminaron usadas (por clasificador/90d o por el cap).
      const excluded = matchingSessions.filter(
        (s) => !topSales.some((t) => t.id === s.id),
      );
      for (const s of excluded.slice(0, 8)) {
        const dateStr = new Date(s.date).toISOString().slice(0, 10);
        const inSales = salesSessions.some((sl) => sl.id === s.id);
        const link = bodyProjectId ? linkById.get(s.id) : undefined;
        const reason = inSales
          ? isHandoffAgent
            ? "no usada (fuera del presupuesto de sesiones)"
            : `no usada (cap de ${CTX.maxSales})`
          : bodyProjectId
          ? link?.handoffOverride === false
            ? "excluida a mano (la X del panel)"
            : link && !link.isPrimary && (link.confidence ?? 0) < HANDOFF_MIN_SECONDARY_CONFIDENCE
            ? `secundaria de baja confianza (${link.confidence ?? "sin confidence"})`
            : `regla: ${classifyForHandoff(s).reason}`
          : s.date < handoffCutoffMs
          ? "fuera de 90d"
          : classifyForHandoff(s).reason;
        console.log(`  ✗ [${dateStr}] "${s.title}" — ${reason}`);
      }
    }
  } catch (e) {
    console.error("[analyze] Sessions error:", e);
  }

  // ── Knowledge base (PUBLISHED + pineados al agente) ──────────────────────
  let knowledgeBaseContent = "";
  if (armaElMensajeBase) try {
    // 1. Pineados al agente: completos, al inicio, marcados como REFERENCIA PRINCIPAL
    const pinnedIds = agent.pinnedKnowledgeIds ?? [];
    const pinnedDocs = pinnedIds.length > 0
      ? await prisma.knowledgeDocument.findMany({
          where: { id: { in: pinnedIds }, status: "PUBLISHED" },
          select: { id: true, type: true, title: true, summary: true, content: true },
        })
      : [];

    // 2. Top 15 PUBLISHED por updatedAt, excluyendo los ya pineados, truncados como antes
    const topDocs = await prisma.knowledgeDocument.findMany({
      where: { status: "PUBLISHED", id: { notIn: pinnedIds } },
      select: { type: true, title: true, summary: true, content: true },
      orderBy: { updatedAt: "desc" },
      take: 15,
    });

    const pinnedBlock = pinnedDocs.map(doc => {
      const parts = [`### [REFERENCIA PRINCIPAL — ${doc.type}] ${doc.title}`];
      if (doc.summary?.trim()) parts.push(`**Resumen:** ${doc.summary.trim()}`);
      parts.push(doc.content.trim()); // sin truncar
      return parts.join("\n");
    });

    const topBlock = topDocs.map(doc => {
      const parts = [`### [${doc.type}] ${doc.title}`];
      if (doc.summary?.trim()) parts.push(`**Resumen:** ${doc.summary.trim()}`);
      parts.push(doc.content.trim().slice(0, 1500));
      return parts.join("\n");
    });

    knowledgeBaseContent = [...pinnedBlock, ...topBlock].join("\n\n---\n\n");
  } catch (e) {
    console.error("[analyze] Knowledge base error:", e);
  }

  // ── 7. Construir contexto de documentos adjuntos ──────────────────────────────
  const docsContent = clientDocuments
    .map((d) => {
      if (d.content?.trim()) {
        return `[Doc: ${d.title}]\n${d.content}`;
      }
      // FILE documents without extracted content — mention their existence
      if (d.type === "FILE") {
        const meta = [d.fileName, d.mimeType, d.fileSize ? `${(d.fileSize / 1024).toFixed(0)}KB` : null].filter(Boolean).join(" · ");
        return `[Archivo adjunto: ${d.title}] (${meta}) — sin texto extraído`;
      }
      return null;
    })
    .filter(Boolean)
    .join("\n\n");

  // ── 9. Tipo de output del agente ──────────────────────────────────────────────
  const isFlowchart         = agent.outputType === "FLOWCHART";
  const isCardsAndFlowcharts = agent.outputType === "CARDS_AND_FLOWCHARTS";

  // ── 9a2. Resolver canvas destino para agentes no-default ────────────────────
  // AGENT_GROUP_TO_CANVAS se importa de lib/canvas/default-canvases.ts (fuente única).
  let targetCanvasId: string | null = null;
  if (bodyProjectId && agent.agentGroup && AGENT_GROUP_TO_CANVAS[agent.agentGroup]) {
    const targetCanvas = await prisma.projectCanvas.findFirst({
      where: { projectId: bodyProjectId, ...canvasOf(AGENT_GROUP_TO_CANVAS[agent.agentGroup]) },
      select: { id: true },
    });
    if (targetCanvas) targetCanvasId = targetCanvas.id;
  }

  // ── 9a3. Auto-sanar el canvas Kickoff antes de generar ────────────────────────
  // Los kickoffs creados con un canon viejo no tienen las secciones nuevas
  // (`hoy_vs_sistema`, `cierre`), y `buildKickoffConfig` filtra por las keys que
  // EXISTEN → se perderían en silencio. Las crea (idempotente) y siembra el bloque
  // de las curadas. Mismo patrón que el "ensure" del handoff (POST /handoff).
  if (targetCanvasId && agent.agentGroup === "kickoff") {
    await reconcileKickoffCanvasSections(targetCanvasId);
  }

  // ── 9b. System prompt efectivo ────────────────────────────────────────────────
  let effectiveSystemPrompt = agent.additionalInstructions
    ? `${agent.systemPrompt}\n\n${agent.additionalInstructions}`
    : agent.systemPrompt;

  // ESTILO obligatorio para TODOS los agentes (la salida es de cara al cliente). Se
  // appendea acá para que pise cualquier voseo que tenga el prompt del agente en la DB.
  effectiveSystemPrompt +=
    "\n\n---\nESTILO (OBLIGATORIO): Usa español con TUTEO neutro (segunda persona con \"tú\"). Conjuga SIEMPRE en forma de tú: \"Transforma\", \"centraliza\", \"optimiza\", \"conecta\", \"tienes\", \"puedes\", \"necesitas\", \"tu equipo\". PROHIBIDO el voseo: NUNCA escribas \"Transformá\", \"centralizá\", \"optimizá\", \"tenés\", \"querés\", \"podés\", \"necesitás\" ni \"vos\".";

  // Para CARDS_AND_FLOWCHARTS: instrucción sobre CUÁNTOS flowcharts generar. El agente de MAPEO
  // (agent-mapeo-inicial, prompt v4) mapea TODOS los procesos con sustancia — la legibilidad es
  // POR diagrama (10-18 nodos), no un límite de cantidad. ⚠ Mantener alineado con el prompt en DB
  // (scripts/update-mapeo-agent.ts): si uno dice "todos" y el otro "1-3", el agente recibe
  // órdenes contradictorias. Los demás CAF (p.ej. diagnóstico) conservan su exhaustividad propia.
  if (isCardsAndFlowcharts) {
    if (isMapeoAgent) {
      effectiveSystemPrompt +=
        "\n\n---\nINSTRUCCIÓN: PRIMERO enumera los procesos operativos DISTINTOS que el cliente describió CON SUSTANCIA en las fuentes (ventas, servicio/tickets, cobranza, onboarding, integración…). Genera UN flowchart por CADA UNO (típico 2-5). La legibilidad se logra POR diagrama (pipeline: 10-18 nodos; mapa de sistemas: 3-8 sistemas — consolida micro-pasos), NO recortando procesos. No dupliques un proceso ya cubierto como etapa de otro salvo zoom con detalle nuevo. Si un proceso se menciona al pasar sin detalle operativo, no inventes el diagrama: va a 'Puntos ciegos' de la card.";
    } else {
      effectiveSystemPrompt +=
        "\n\n---\nINSTRUCCIÓN CRÍTICA: Analiza los datos del cliente como si fuera la PRIMERA VEZ que los ves, sin asumir ningún resultado previo. Identifica TODOS los procesos operacionales distintos mencionados en las transcripciones, notas y documentos. Cada proceso que tenga un flujo de trabajo propio (con pasos, responsables o herramientas diferentes) debe tener SU PROPIO flowchart independiente. Reglas estrictas: (1) Sé exhaustivo — NO omitas ningún proceso identificable. (2) NO combines procesos distintos en un solo flowchart. (3) El número final de flowcharts debe reflejar exactamente cuántos procesos operacionales distintos encontraste. (4) Si identificas N procesos → genera N flowcharts. Nunca menos.";
    }
  }

  // Agente de subetapa no-primero: tiene step específico asignado y no es el paso 1.
  // Los agentes globales/wildcard (associatedStep === null) no participan en la cadena.
  // Encadenar si el agente tiene step específico y no es el primero (step 0)
  const isStepChained = agent.associatedStep !== null && bodyStep > 0;

  // Para todos los agentes encadenados: priorizar enriquecimiento humano del CSE.
  // El user message incluirá cards del step anterior etiquetadas con su fuente.
  if (isStepChained) {
    effectiveSystemPrompt +=
      "\n\n---\nREGLA DE ENRIQUECIMIENTO HUMANO: En el contexto que recibirás aparecerán cards del análisis anterior etiquetadas con su origen. Debes tratarlas así:\n" +
      "- [AGENTE]: generada por IA en la subetapa anterior. Úsala como base.\n" +
      "- [MODIFICADO POR CSE ⚠️]: el consultor humano corrigió o enriqueció esta card. Su contenido es verdad validada — NUNCA lo contradigas, ignores ni reemplaces. Incorpóralo íntegramente en tu análisis.\n" +
      "- [CREADO POR CSE ⚠️]: el consultor humano creó esta card desde cero. Representa conocimiento experto directo — dale MÁXIMA PRIORIDAD y asegúrate de que esté reflejado en tu output.\n" +
      "En caso de conflicto entre lo que dicen las transcripciones/documentos y una card marcada con ⚠️, prevalece siempre la card del CSE.";
  }

  // La orden de priorizar el canvas del proyecto se RETIRÓ (Memoria de la cuenta · Etapa 0): no hay
  // canvas que priorizar (0 de 168 clientes con canvas de empresa, 0 cards en el canvas del
  // proyecto). Colgada, le restaba peso a las reuniones y a la ficha confirmada.

  // Inyectar reglas de formato para agentes que apuntan a canvases no-default.
  // Los GRUPOS que usan el formato sections+blocks (en lugar de cards): handoff,
  // kickoff, diagnostico y planificacion. El render de esos canvases
  // (CanvasLinearView / SectionBlockList / KickoffLanding) lee CanvasBlock, no
  // ClientContextCard — por eso estos agentes deben persistir como blocks.
  // Se chequea por agentGroup (no por id) para no hardcodear el cuid del handoff
  // y para que cualquier agente futuro del grupo herede el formato. Los agentes
  // dormidos del grupo "diagnostico" (funnel/marketing) no tienen disparador en
  // la UI, así que esto no cambia su comportamiento en la práctica.
  const BLOCK_FORMAT_GROUPS = new Set(["handoff", "kickoff", "diagnostico", "planificacion"]);
  const useBlockFormat =
    !!targetCanvasId && !!agent.agentGroup && BLOCK_FORMAT_GROUPS.has(agent.agentGroup);
  if (targetCanvasId) {
    const tcSections = await prisma.canvasSection.findMany({
      where: { canvasId: targetCanvasId },
      orderBy: { order: "asc" },
      select: { key: true, label: true },
    });
    if (tcSections.length > 0) {
      if (useBlockFormat) {
        effectiveSystemPrompt += getBlockOutputFormatInstructions({ targetSections: tcSections });
      } else {
        effectiveSystemPrompt += getOutputFormatInstructions({ targetSections: tcSections });
      }
    }
  } else if (bodyProjectId && agent.outputType === "CARDS") {
    // Para agentes CARDS apuntando al canvas por defecto: inyectar secciones del canvas
    // para que el agente distribuya sus cards correctamente con canvasSection.
    const defaultCanvasSections = [
      { key: "objetivo_alcance", label: "Objetivo y alcance" },
      { key: "hipotesis_recomendaciones", label: "Hipótesis y recomendaciones" },
      { key: "procesos", label: "Procesos" },
      { key: "plan_implementacion", label: "Plan de implementación" },
    ];
    effectiveSystemPrompt += getOutputFormatInstructions({ targetSections: defaultCanvasSections });
  }

  // ── 9c. La memoria de la cuenta (lib/memoria, etapa 3) ───────────────────────
  // Reemplaza al canvas de empresa y al «canvas del proyecto», que estaban vacíos en producción, y a
  // la ficha recortada de la etapa 0. Solo el handoff, con el alcance `sin-lo-interno`: ese agente
  // escribe en una sola llamada secciones que terminan en el kickoff, el diagnóstico, la entrega y el
  // cuestionario previo, que ve el cliente (precedente del 2026-10-01). Lee lo confirmado y lo
  // propuesto de la ficha con su fuente, sin los campos internos, sin la postura de las personas y sin
  // lo que él mismo propuso (lib/memoria/consumidores.ts › handoff). La historia de la cuenta no va
  // acá: le llega por `loadPriorRelationshipContext` (10c). Sin nada que decir es "".
  const memoriaDelHandoff = isHandoffAgent
    ? (await memoriaDeLaCuenta(clientId, { lector: "handoff", projectId: bodyProjectId ?? null })).texto
    : "";

  // Set de IDs de cards que ya están en el canvas (para excluir del step chaining)
  const canvasCardIds = new Set<string>();
  if (bodyProjectId) {
    const idsInCanvas = await prisma.clientContextCard.findMany({
      where: { projectId: bodyProjectId, canvasSection: { not: null } },
      select: { id: true, parentCardId: true },
    });
    idsInCanvas.forEach((c) => {
      canvasCardIds.add(c.id);
      if (c.parentCardId) canvasCardIds.add(c.parentCardId); // Excluir también el original
    });
  }

  // ── 10. Construir user message unificado ──────────────────────────────────────
  // Siempre incluir serviceType si está disponible (aunque no haya deal en HubSpot)
  const serviceTypeLabel = dealProject?.serviceType ?? null;

  /* Clasificación del proyecto (tira de tags): tipo de implementación + productos/alcance.
     Alimenta a TODOS los agentes que leen este bloque (handoff, kickoff, detalle del cronograma)
     para que razonen el #6 (tarea de BD) y el #7 (fase técnica).

     ⚠ La FORMA se conserva byte a byte aunque el dato haya cambiado de lugar (2026-08-12: la
     modalidad dejó de ser una columna y pasó a ser un tag). Se particiona la lista en vez de
     dejar que el tag caiga entre los demás: "Implementación" enterrado en
     `Productos/alcance: Sales Hub, Implementación, …` se lee como un producto, y sería un cambio
     invisible en el prompt de 8 agentes que no tienen golden que lo note.

     Sin definir ⇒ la línea NO se emite, igual que hacía el enum en null. A un agente al que se le
     dice "Modalidad: sin definir" tiende a inventarla — y encima el de handoff es justamente el
     que la DETERMINA, así que decírselo antes sería circular. El hueco se avisa en la pantalla. */
  const classificationLabel = (() => {
    const slugs = sanitizeTags(dealProject?.tags ?? []);
    const parts: string[] = [];
    const tipo = tipoDeImplementacion(slugs);
    if (tipo) parts.push(`Modalidad: ${labelForTag(tipo)}`);
    /* `recurrente` es una MODALIDAD de servicio, no un producto: enterrado en «Productos/alcance»
       se leía como uno más (el mismo modo de falla que el comentario de arriba describe para la
       implementación). Sale con nombre propio, y solo cuando está: sin tag, la línea no cambia. */
    if (slugs.includes(RECURRENTE_TAG)) parts.push("Modalidad de servicio: recurrente (continuidad, sin fecha de fin)");
    const resto = tagLabels(
      slugs.filter((s) => ejeExcluyenteDe(s) !== EJE_TIPO_IMPLEMENTACION && s !== RECURRENTE_TAG),
    );
    if (resto.length) parts.push(`Productos/alcance: ${resto.join(", ")}`);
    return parts.length ? parts.join(" · ") : null;
  })();

  // ── 3c. Output del agente de la subetapa anterior (step - 1) ─────────────────
  // Cada agente se alimenta del output estructurado del agente anterior en la cadena.
  let prevStepCards: { title: string; content: string; source: string }[] = [];
  let prevStepLabel: string | null = null;
  // También incluir cards manuales (HUMAN) y modificadas (MODIFIED) que el CSE añadió
  // al pool del cliente aunque no estén vinculadas a un run específico.
  let prevStepHumanCards: { title: string; content: string; source: string }[] = [];
  if (isStepChained) {
    // Encadenamiento por grupo temático: traer runs de agentes con groupOrder menor
    // Fallback a stage/step si el agente no tiene groupOrder
    const currentGroupOrder = agent?.groupOrder ?? 0;
    const prevRuns = await prisma.agentRun.findMany({
      where: {
        clientId,
        ...(bodyProjectId ? { projectId: bodyProjectId } : {}),
        status: "DONE",
        agent: currentGroupOrder > 0
          ? { groupOrder: { lt: currentGroupOrder } }
          : { associatedStep: { lt: bodyStep } },
      },
      orderBy: [{ createdAt: "desc" }],
      distinct: ["agentId"],
      select: { id: true, step: true, stepLabel: true, agent: { select: { name: true } } },
    });

    if (prevRuns.length > 0) {
      prevStepLabel = prevRuns.map((r) => r.agent?.name ?? r.stepLabel ?? `Step ${r.step}`).join(" → ");
      const runIds = prevRuns.map((r) => r.id);
      const allPrevCards = await prisma.clientContextCard.findMany({
        where: { agentRunId: { in: runIds } },
        orderBy: { order: "asc" },
        select: { id: true, title: true, content: true, source: true },
      });
      // Excluir cards que ya están en el canvas (se reciben por la vía del canvas)
      prevStepCards = allPrevCards
        .filter((c) => !canvasCardIds.has(c.id))
        .map(({ title, content, source }) => ({ title, content, source }));
    }
    // Cards creadas manualmente por el CSE (sin agentRunId), excluyendo las del canvas
    const allHumanCards = await prisma.clientContextCard.findMany({
      where: { clientId, agentRunId: null, source: "HUMAN" },
      orderBy: { createdAt: "asc" },
      select: { id: true, title: true, content: true, source: true },
    });
    prevStepHumanCards = allHumanCards
      .filter((c) => !canvasCardIds.has(c.id))
      .map(({ title, content, source }) => ({ title, content, source }));
  }

  /* Bloque del timeline de HubSpot (notas + Zoom), inyectado junto a las fuentes crudas.
     ⚠ ES EL BLOQUE MÁS PESADO DEL PROMPT Y ES POR EMPRESA, NO POR PROYECTO. Para un hermano
     menor eso significa que las reuniones de la implementación —su kickoff, sus sesiones
     semanales de Marketing y Sales— entran acá enteras. Medido sobre el «Conector SAAS posventa»
     de Spectrum: 22 de 22 registros son de la implementación y ninguno menciona el conector.
     No se filtran (decisión de negocio: el hermano menor ve todo el material) pero desde la
     Tanda G se ETIQUETAN nombrando al hermano mayor, que es el mismo tratamiento que ya tenían
     el HISTORIAL PREVIO de abajo, el deal del mayor y su documento. Sin la etiqueta, el modelo
     no tiene NINGUNA forma de saber que esas reuniones no son de este proyecto. */
  const caveatDelMayor = hermanoMayor?.name
    ? `⚠ Este historial es de la EMPRESA, no de este proyecto: contiene las reuniones y notas de «${hermanoMayor!.name}» (la implementación de HubSpot de la que este proyecto cuelga). Usalo como contexto de fondo. NO tomes de acá el alcance, las promesas ni los pendientes de ESTE proyecto: solo lo que hable de integración, desarrollo o sitio web.\n`
    : "";
  const hubspotTimelineBlock = companyTimelineContent.trim()
    ? `=== TIMELINE DE HUBSPOT (notas + llamadas/reuniones Zoom) ===
${caveatDelMayor}${companyTimelineContent.slice(0, CTX.timelineCap)}

`
    : "";

  // Trasfondo previo a la era del proyecto (comprimido) — solo handoff por-proyecto.
  const hubspotPrevTimelineBlock = companyTimelinePrevContent.trim()
    ? `=== HISTORIAL PREVIO EN HUBSPOT (interacciones ANTERIORES a este proyecto) ===
Trasfondo de implementaciones y gestiones pasadas del cliente: describe lo que YA existe construido o configurado. Usalo SOLO como referencia de punto de partida — NO es alcance, promesa ni pendiente de este handoff.
${companyTimelinePrevContent.slice(0, 3000)}

`
    : "";

  /* Tanda L — el bloque de sesiones de VENTAS. Con dealProjectCloseDate resuelto, dos
     narrativas separadas (antes/después del cierre del deal), cada una con su propia
     instrucción — igual que hubspotTimelineBlock/hubspotPrevTimelineBlock ya hacen con la
     era del proyecto. Sin fecha de cierre (o para el resto de agentes, que no usan el split),
     un solo bloque — mismo copy de siempre. */
  const salesSessionsBlock =
    salesBeforeCloseContent.trim() || salesAfterCloseContent.trim()
      ? `${salesBeforeCloseContent.trim() ? `=== TRANSCRIPCIONES DE VENTAS — ANTES DEL CIERRE DEL TRATO (lo que se prometió/vendió) ===\nLlamadas comerciales previas a que el cliente firmara. Contienen qué se prometió, por qué compró, dolores, objeciones y acuerdos verbales.\n${salesBeforeCloseContent}\n\n` : ""}${salesAfterCloseContent.trim() ? `=== TRANSCRIPCIONES DE VENTAS — DESPUÉS DEL CIERRE DEL TRATO (la evolución real) ===\nReuniones donde participó Ventas YA con el trato cerrado — contexto de la transición a CS, no promesas de venta.\n${salesAfterCloseContent}\n\n` : ""}`
      : salesFirefliesContent
      ? `=== TRANSCRIPCIONES DE VENTAS (llamadas comerciales pre-venta) ===\nEstas son llamadas donde participó el equipo de ventas. Contienen información valiosa sobre: qué se prometió, por qué el cliente compró, dolores mencionados, objeciones, expectativas, y acuerdos verbales.\n${isHandoffAgent ? salesFirefliesContent : salesFirefliesContent.slice(0, CTX.salesBlockCap)}\n\n`
      : "";

  // Exclusiones del CSE (reglas duras) — solo handoff por-proyecto; persistidas en
  // Handoff.contextExclusions vía PATCH /api/projects/[projectId]/handoff. El kickoff
  // NO las re-inyecta: consume el canvas Handoff ya curado (si cambian, regenerar el
  // handoff antes del kickoff).
  let cseExclusionsBlock = "";
  if (isHandoffAgent && bodyProjectId) {
    const h = await prisma.handoff.findUnique({
      where: { projectId: bodyProjectId },
      select: { contextExclusions: true },
    });
    /* ⚠ LA EXCLUSIÓN DEL SISTEMA SE RECALCULA ACÁ, NO SE LEE DE LA FILA (decisión de Elías,
       2026-08-08: «que la mantenga la app»). Antes se escribía una sola vez al nacer el handoff
       y se podía perder de tres maneras: «Regenerar» la borraba (el textarea se sembraba vacío
       una única vez y la pantalla interpretaba el vacío como «el CSE la borró»), tres de las
       cinco puertas que crean un `Handoff` nunca la escribían, y un handoff viejo se quedaba sin
       ella para siempre. Recalculada, no se puede perder por ninguna de las tres vías. */
    const excl = componerExclusiones(
      await exclusionDelSistema(bodyProjectId),
      h?.contextExclusions,
    )?.trim();
    if (excl) {
      cseExclusionsBlock = `=== EXCLUSIONES DEL CSE (reglas duras — cumplilas SIEMPRE, ganan sobre cualquier fuente) ===
${excl}

`;
      console.log(`[analyze handoff] exclusiones del CSE aplicadas (${excl.length} chars)`);
    }
  }

  /* Las «Instrucciones adicionales» del handoff (2026-10-07, «el contexto adicional es de cada
     artefacto»): la entry `__doc` de SU canvas, rotulada como reglas duras. Van primero, antes de las
     exclusiones. Sin instrucciones es "" y el mensaje queda igual que antes. */
  const instruccionesDelHandoff =
    isHandoffAgent && bodyProjectId ? await instruccionesDelDocumento(bodyProjectId, "handoff") : "";

  /* El DOCUMENTO de handoff del hermano MAYOR, como referencia para el zoom (Tanda G,
     2026-08-08 — decisión de Elías: el hermano menor lo lee ADEMÁS de todo el material crudo).
     El rótulo y la allowlist de secciones viven adentro del helper — es el único archivo
     sancionado por el candado del embudo. Solo hermanos menores: para todo lo demás, "". */
  let handoffDelMayorBlock = "";
  if (isHandoffAgent && hermanoMayor) {
    handoffDelMayorBlock = await loadHandoffDelHermanoMayorContext(hermanoMayor.id, { clientId });
    if (handoffDelMayorBlock) {
      console.log(
        `[analyze handoff] handoff del hermano mayor inyectado como referencia (${handoffDelMayorBlock.length} chars)`,
      );
    }
  }

  /* El ESTADO del proyecto en HubSpot: retrasado, bloqueado, en pausa, en riesgo — con su motivo,
     su detalle escrito a mano y el estado de adopción. Las cinco señales están espejadas desde
     hace meses y hasta el 2026-08-16 NO las veía ningún redactor de documentos: el handoff
     describía un proyecto trabado sin decir que estaba trabado.
     `""` cuando no hay nada cargado (24 de los 67 proyectos espejados), así el prompt de esos
     queda byte-idéntico al de siempre. */
  /* La MODALIDAD REGISTRADA, solo cuando el proyecto ya está marcado recurrente (2026-09-12).
     No reincide en la circularidad que se documenta arriba: no toca la línea «Modalidad», trae
     la procedencia del dato y le ORDENA al agente volver a decidir — y el bucle es rompible de
     verdad, porque si devuelve false el tag se quita al persistir. Solo el positivo: decirle
     «fin definido» sería anclar la única decisión que vale la pena que tome. Sin tag ⇒ "" y el
     prompt queda byte-idéntico al de siempre. */
  const modalidadRegistradaBlock =
    isHandoffAgent && sanitizeTags(dealProject?.tags ?? []).includes(RECURRENTE_TAG)
      ? "=== MODALIDAD REGISTRADA EN NEXUS: SERVICIO RECURRENTE ===\n" +
        "Este proyecto ya está marcado como servicio recurrente en Nexus. El dato lo escribió una persona " +
        "o una corrida anterior de este mismo agente: NO es la respuesta y no te libera de decidir. Volvé a " +
        "determinar isRecurrent desde el deal, los line items y las sesiones; si concluís que tiene fin " +
        "definido, devolvé false y escribí el documento así — la etiqueta se corrige con lo que devuelvas.\n" +
        "Si tu conclusión coincide, los RESULTADOS se escriben como metas sostenidas (nivel de servicio, " +
        "adopción, renovación) en vez de hitos con fecha de fin. El resto del documento no cambia.\n\n"
      : "";

  const operativaBlock = dealProject ? bloqueDeOperativa(dealProject) : "";

  const baseUserMessage = `${instruccionesDelHandoff}${cseExclusionsBlock}Empresa: ${companyName}
Industria: ${client.industry ?? "No especificada"}
Notas base: ${client.notes ?? "Sin notas"}
${serviceTypeLabel ? `Tipo de servicio contratado: ${serviceTypeLabel}` : ""}
${classificationLabel ? `Clasificación del proyecto: ${classificationLabel}` : ""}

${reunionDeHandoffContent ? `${reunionDeHandoffContent}
` : ""}${memoriaDelHandoff ? `${memoriaDelHandoff}

` : ""}${prevStepCards.length > 0 || prevStepHumanCards.length > 0 ? `=== ANÁLISIS DE LA SUBETAPA ANTERIOR${prevStepLabel ? ` (${prevStepLabel})` : ""} ===
Cards del paso anterior para referencia:

${[
  ...prevStepCards.map((c) => {
    const tag = c.source === "MODIFIED" ? "[MODIFICADO POR CSE ⚠️]" : c.source === "HUMAN" ? "[CREADO POR CSE ⚠️]" : "[AGENTE]";
    return `${tag} **${c.title}:**\n${c.content}`;
  }),
  ...prevStepHumanCards.map((c) => `[CREADO POR CSE ⚠️] **${c.title}:**\n${c.content}`),
].join("\n\n")}\n\n` : ""}${acquisitionContent ? `=== DATOS DE ADQUISICIÓN (HubSpot empresa) ===\n${acquisitionContent}\n\n` : ""}${dealContent ? `=== DEAL CERRADO Y PRODUCTOS (HubSpot) ===\n${dealContent}\n\n` : serviceTypeLabel ? `=== SERVICIO CONTRATADO ===\nTipo de servicio: ${serviceTypeLabel}\n(No se encontró deal en HubSpot, pero el tipo de servicio contratado es ${serviceTypeLabel})\n\n` : ""}${operativaBlock ? `${operativaBlock}

` : ""}${hubspotTimelineBlock}${hubspotPrevTimelineBlock}${handoffDelMayorBlock}${modalidadRegistradaBlock}${docsContent ? `=== DOCUMENTOS ADJUNTOS (propuestas, archivos del cliente, páginas web) ===\n${docsContent.slice(0, isHandoffAgent ? 12000 : 3000)}\n\n` : ""}${salesSessionsBlock}${manualSourcesContent}${firefliesContent ? `=== TRANSCRIPCIONES DE CS/KICKOFF (sesiones de implementación) ===\n${firefliesContent.slice(0, CTX.csBlockCap)}\n\n` : ""}${knowledgeBaseContent ? `=== BASE DE CONOCIMIENTO ===\n${knowledgeBaseContent.slice(0, 4000)}\n\n` : ""}${cseExclusionsBlock ? `RECORDATORIO FINAL (regla dura): antes de escribir cada sección, verifica que NO incluya los temas de las EXCLUSIONES DEL CSE declaradas al inicio de este mensaje. Si una fuente los menciona, omítelos.\n` : ""}
Analiza toda la información anterior y completa las secciones de contexto del cliente.`;

  // ── 10b. El input del agente Kickoff se mudó a su runner (lib/canvas/kickoff-generate.ts, 2026-10-17): el kickoff
  // es un entregable y lo genera `generarEntregable`, arriba. Acá no llega.
  let userMessage = baseUserMessage;

  // ── 10b''. Input LEGACY del grupo planificacion ──────────────────────────────
  // agent-planificacion-canvas ya NO pasa por acá (short-circuit por id al runner del
  // motor de landings). Esta rama queda para los agentes DORMIDOS del grupo, si los
  // hubiera — por eso gatea por grupo y excluye al principal (`isPlanificacionGroupLegacy` se
  // define arriba, con `armaElMensajeBase`).
  if (isPlanificacionGroupLegacy && bodyProjectId) {
    // Allowlist: la planificación se comparte con el cliente por enlace desde el 2026-10-02.
    const handoffCtx = await loadHandoffContext(bodyProjectId, {
      onlyConfirmed: false,
      includeKeys: PLANIFICACION_HANDOFF_KEYS,
    });
    const diagnosticoCtx = await loadCanvasContext(bodyProjectId, "diagnosis", { onlyConfirmed: false });
    userMessage = `Empresa: ${companyName}
Industria: ${client.industry ?? "No especificada"}
${serviceTypeLabel ? `Tipo de servicio contratado: ${serviceTypeLabel}\n` : ""}
=== HANDOFF DEL PROYECTO (alcance contratado, expectativas, acuerdos) ===
${handoffCtx || "(Sin handoff todavía.)"}

=== DIAGNÓSTICO DEL PROYECTO (estado actual, gaps, recomendaciones) ===
${diagnosticoCtx || "(Sin diagnóstico todavía. Si falta, indicá en cada sección qué necesitás del diagnóstico; no inventes contenido.)"}

Generá el plan de implementación siguiendo tus instrucciones: arquitectura de la solución, roadmap, definición de procesos y métricas de éxito. Cíñete a lo respaldado por el handoff y el diagnóstico; no inventes alcance ni fechas.`;
  }

  // ── 10b'. Input del agente de Detalle de Cronograma (D.1) ────────────────────
  // Su input es el cronograma EXISTENTE (fases con ids — debe referenciarlas, no
  // crearlas) + el handoff curado para que las tareas sean del proyecto real + (desde
  // el 2026-09-23) las reuniones que el CSE eligió y sus notas del «Contexto del
  // cronograma», rotuladas. Esas SÍ traen fechas: cada reunión la suya y, con ancla, el
  // lugar del plan donde cayó («semana N del proyecto: «X», su semana k de d (weekIndex
  // k-1)»); cada nota, la de su carga. Son para UBICAR lo que dicen, nunca para
  // escribirlas: el agente no pone fechas en títulos ni notas, el sistema las calcula.
  //
  // CTX (2026-08-08): primera pieza migrada al contexto NOMBRADO (lib/contexto). Las
  // fuentes (cronograma-actual / handoff-curado / requerimiento-tecnico), el brief `__doc`
  // (X1) y el template viven allá; esta rama solo carga y renderiza. La migración es
  // byte-idéntica — el golden de lib/contexto/detalle-cronograma.test.ts lo afirma.
  //
  // Lo que el detalle leyó, para después: qué reuniones (la trazabilidad de la corrida, 12) y las
  // huellas del material interno (el aviso de frontera de cada tarea propuesta, en los previews).
  let sesionesDelDetalle: string[] = [];
  let huellasDelDetalle: HuellasDeFrontera | null = null;
  // E2a: si el modelo se cortó por `max_tokens`, la última fase del JSON reparado no genera cambios.
  let detalleCortado = false;
  // L6: lo que LEYÓ el paso 2 del borrador (instrucciones y reuniones), al armar su mensaje: va en su `output` y dice
  // qué es nuevo para el porqué de la propuesta (y para la generación siguiente). null fuera del paso 2.
  let fuentesDelPaso2: FuentesDeLaGeneracion | null = null;
  if (isTimelineDetailAgent && bodyProjectId) {
    // El pipelineKey del contexto sale del PROYECTO, no del agente: la columna del agente
    // es NULL por convención en las variantes X2 (el tipo viaja en su id), así que leerla
    // acá mentiría exactamente en las corridas tipadas (ciclo 2 de revisión, 2026-08-08).
    const proyectoDelContexto = await prisma.project.findUnique({
      where: { id: bodyProjectId },
      select: { hubspotPipelineId: true },
    });
    // E2a: el paso 2 del borrador lee la estructura SUPUESTA (la de la propuesta), no la de hoy. Si el
    // borrador ya no es el que marcó esta corrida (se aplicó, se descartó o se volvió a pedir): 409,
    // antes de pagar el modelo.
    if (pedidoDeTareas) {
      sobreDelDetalle = await estructuraParaElDetalle(timelineDelBorrador!, existingRunId);
      if (!sobreDelDetalle) {
        return NextResponse.json({ error: "PROPUESTA_CAMBIO", message: MENSAJE_PROPUESTA_CAMBIO }, { status: 409 });
      }
    }
    const contexto = await cargarContextoDelDetalle(bodyProjectId, {
      pipelineKey: pipelineKeyDeProyecto(proyectoDelContexto?.hubspotPipelineId ?? null),
      sobre: sobreDelDetalle,
    });
    userMessage = renderDetalleDeCronograma({
      instrucciones: contexto.instrucciones,
      fuentes: contexto.fuentes,
      encabezado: {
        companyName,
        industry: client.industry ?? null,
        serviceTypeLabel: serviceTypeLabel || null,
        classificationLabel: classificationLabel || null,
      },
      clasificacion: clasificacionDeTags(sanitizeTags(dealProject?.tags ?? [])),
      regenerarFaseIds: sobreDelDetalle?.soloFases ?? null,
      // L5: lo que ya hay en cada fase (estado, hecho, pendiente y lo que notó el paso 1), solo en el paso 2.
      loQueYaHay: sobreDelDetalle?.loQueYaHay ? renderLoQueYaHay(sobreDelDetalle.loQueYaHay) : undefined,
      /* 2026-11-18 (caso RC · DocuSign): lo vendido y las actividades de sus casos de uso. Las tareas salen de ahí, con
         sus horas, en vez de la regla genérica del prompt. Sin nada vendido, el mensaje queda como antes. */
      /* 2026-12-03 (caso Cúprica): y lo COMPRADO según la reunión de handoff: las tareas no salen de lo ofrecido sin comprar. */
      loVendido: conLoComprado(
        bloqueDeLoVendidoParaElDetalle(await cargarLoVendido(bodyProjectId)),
        await bloqueDeLoCompradoDelProyecto(bodyProjectId, "timeline"),
        "\n\n",
      ),
    });
    sesionesDelDetalle = contexto.sesionesUsadas ?? [];
    huellasDelDetalle = huellasDeFrontera(contexto.materialInterno ?? []);
    if (pedidoDeTareas) {
      fuentesDelPaso2 = fuentesDeLaGeneracion({ bloqueDeInstrucciones: contexto.instrucciones, sesiones: sesionesDelDetalle, en: new Date() });
    }
  }

  // ── 10c. Marco breve de relación previa (solo agente Handoff) ────────────────
  // Le da al agente conciencia de la relación previa del cliente con Smarteam
  // (proyectos/handoffs anteriores) ADEMÁS del deal ancla en profundidad. Budget
  // chico (~2.5k chars) y aditivo — no diluye las fuentes principales.
  if (isHandoffAgent) {
    try {
      // El armado vive en lib/canvas/load-canvas-context.ts (lo comparte el agente de
      // Exploración) — mismo query, mismo budget y mismo texto que tenía acá inline.
      const frame = await loadPriorRelationshipContext(clientId, bodyProjectId);
      if (frame) userMessage = `${userMessage}\n\n${frame}`;
    } catch (e) {
      console.error("[analyze handoff] marco relación previa error:", e);
    }
  }

  /* Los CICLOS ANTERIORES de un servicio RECURRENTE (2026-09-12, decisión de Elías): un recurrente
     diagnostica, planifica, ejecuta y aprende, y repite en otra área. Los resultados del ciclo nuevo
     se apoyan en lo que dejaron los anteriores — la Entrega publicada de cada uno y, solo si ese
     proyecto no la publicó, su handoff filtrado. Solo con el tag: para el resto, nada cambia. */
  if (isHandoffAgent && sanitizeTags(dealProject?.tags ?? []).includes(RECURRENTE_TAG)) {
    try {
      const ciclos = await loadCiclosAnterioresContext(clientId, bodyProjectId);
      if (ciclos) {
        userMessage = `${userMessage}\n\n${ciclos}`;
        console.log(`[analyze handoff] ciclos anteriores inyectados (${ciclos.length} chars)`);
      }
    } catch (e) {
      console.error("[analyze handoff] ciclos anteriores error:", e);
    }
  }

  /* La EXPLORACIÓN DE VENTA (Ventas → Exploraciones, 2026-10-01): lo que el vendedor confirmó con el
     prospecto antes del cierre, rotulado ESTIMADO —sirve para saber dónde mirar, no es evidencia—.
     SIN lo interno: este agente escribe también las secciones que leen los documentos del cliente, así
     que lo interno no se le manda (lo ve el CSE en el contexto del proyecto). Solo handoffs de
     Customer Success: lib/exploraciones/handoff.ts decide a qué proyecto le corresponde. Entra
     DESPUÉS del recordatorio de las exclusiones del CSE, así que el recordatorio se repite. */
  if (isHandoffAgent && bodyProjectId) {
    try {
      const deLaVenta = await exploracionParaElHandoff(bodyProjectId);
      if (deLaVenta) {
        userMessage = `${userMessage}\n\n${deLaVenta.bloque}`;
        if (cseExclusionsBlock) {
          userMessage = `${userMessage}\n\nRECORDATORIO (regla dura): las EXCLUSIONES DEL CSE del inicio de este mensaje también valen para la exploración de venta. Si la exploración menciona esos temas, omítelos.`;
        }
        console.log(`[analyze handoff] exploración de venta inyectada (${deLaVenta.bloque.length} chars)`);
      }
    } catch (e) {
      console.error("[analyze handoff] exploración de venta error:", e);
    }
  }

  /* LOS LÍMITES DEL CRONOGRAMA (2026-10-02, lib/timeline/limites-handoff.ts): la IA propone la fecha
     límite y la duración vendida con su cita, arma un plan que quepa (si no cabe, lo dice en vez de
     estirarlo) y, en Customer Success, declara el tipo de cada fase para que el código ponga los
     inicios. Las fuentes para verificar las citas son el mensaje SIN este bloque: con él adentro, la
     IA podría «citar» la propia instrucción. */
  let fuentesParaLasCitas: string | null = null;
  if (isHandoffAgent) {
    try {
      fuentesParaLasCitas = userMessage;
      const ctxLimites = await contextoDeLimitesParaElHandoff(bodyProjectId);
      userMessage = `${userMessage}\n\n${bloqueDeLimitesParaElHandoff(ctxLimites)}`;
    } catch (e) {
      console.error("[analyze handoff] bloque de límites error:", e);
    }
  }

  /* LOS LOOPS (2026-11-19, lib/plan-general/loops-del-handoff.ts): un SmartLoop, o un proyecto de una cuenta que ya
     trabaja por loops, declara en su handoff qué loops cubre, y esos loops son las fases de su cronograma. Es una
     instrucción, no una fuente: va después de `fuentesParaLasCitas`, como el bloque de los límites. */
  if (isHandoffAgent && bodyProjectId) {
    try {
      const bloque = await bloqueDeLoopsDelProyecto(bodyProjectId);
      if (bloque) userMessage = `${userMessage}\n\n${bloque}`;
    } catch (e) {
      console.error("[analyze handoff] bloque de loops error:", e);
    }
  }

  /* Lo vendido es lo de la reunión de handoff (2026-12-03): el recordatorio va ÚLTIMO, después de los límites y de los
     loops (la propuesta y la exploración nombran loops que no se compraron; el bloque de los loops no puede reponerlos). */
  if (isHandoffAgent && reunionDeHandoffContent) userMessage = `${userMessage}\n\n${RECORDATORIO_DE_LO_VENDIDO}`;

  // ── 11. Llamar a Claude ───────────────────────────────────────────────────────
  // CARDS_AND_FLOWCHARTS genera varios diagramas grandes (8-15 nodos c/u) + cards;
  // con 16k la salida se trunca (stop_reason=max_tokens) → JSON irrecuperable →
  // invalid_response → run fallido. Más techo evita la truncación.
  // El mapeo puede emitir 4-6 diagramas (~4-6k tokens c/u) + card → 32k es riesgo
  // cierto de max_tokens; 64k da margen (Sonnet lo soporta con streaming, que este
  // path ya usa; el techo no cuesta — se factura lo generado).
  const maxTokens = isCardsAndFlowcharts
    ? (isMapeoAgent ? 64000 : 32000)
    : isTimelineDetailAgent ? 24000 : 16000;
  let analysisJson: {
    cards?: { title: string; content: string }[];
    suggestions?: Array<{ title?: string; content?: string; type?: string; suggestedSection?: string }>;
    nodes?: unknown[]; edges?: unknown[]; title?: string;
    flowcharts?: Array<{ title?: string; description?: string; nodes: unknown[]; edges: unknown[] }>;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    sections?: any[];
    pendingItems?: Array<{ text?: string; source?: string }>;
    // D.1 — output del agente de detalle de cronograma
    timelineDetail?: { phases?: unknown[] };
  } | null = null;

  try {
    // La generación TIPADA del kickoff se mudó a su runner (lib/canvas/kickoff-generate.ts, 2026-10-17).
    // CARDS_AND_FLOWCHARTS usa max_tokens alto (32k) → el SDK de Anthropic EXIGE
    // streaming para requests que podrían tardar >10 min en no-streaming ("Streaming
    // is required for operations that may take longer than 10 minutes"). .stream()
    // .finalMessage() acumula y devuelve el mismo Message. temperature 0 = salidas
    // deterministas entre ejecuciones.
    setPhase("Generando con IA…");
    // El agente de detalle usa max_tokens 24000 (>21.333) → el SDK EXIGE streaming en no-streaming
    // (calcula timeout = 3600·maxTokens/128000 > 600s → lanza "Streaming is required"). Por eso el
    // detalle también va por .stream().finalMessage() (mismo Message de vuelta → parseo idéntico).
    const msg = isCardsAndFlowcharts || isTimelineDetailAgent
      ? await anthropic.messages
          .stream({
            model: "claude-sonnet-4-6",
            max_tokens: maxTokens,
            temperature: 0,
            system: effectiveSystemPrompt,
            messages: [{ role: "user", content: userMessage }],
          })
          .finalMessage()
      : await anthropic.messages.create({
          model: "claude-sonnet-4-6",
          max_tokens: maxTokens,
          system: effectiveSystemPrompt,
          messages: [{ role: "user", content: userMessage }],
        });

    const stopReason = msg.stop_reason;
    detalleCortado = isTimelineDetailAgent && stopReason === "max_tokens";
    const raw = (msg.content[0] as { type: string; text: string }).text.trim();

    // ── Logging diagnóstico para CARDS_AND_FLOWCHARTS ─────────────────────────
    if (isCardsAndFlowcharts) {
      console.log(`[analyze CAF] stop_reason=${stopReason} | chars=${raw.length} | maxTokens=${maxTokens}`);
    }

    const jsonMatch = raw.match(/\{[\s\S]*\}/);

    if (jsonMatch) {
      try {
        analysisJson = JSON.parse(jsonMatch[0]);
        if (isCardsAndFlowcharts) {
          console.log(`[analyze CAF] JSON OK – cards=${analysisJson?.cards?.length ?? 0} flowcharts=${analysisJson?.flowcharts?.length ?? 0}`);
          if (stopReason === "max_tokens") {
            console.warn("[analyze CAF] stop_reason=max_tokens con JSON válido — posible truncación de flowcharts");
          }
        }
      } catch {
        if (isCardsAndFlowcharts) {
          // Intentar reparar JSON truncado (ocurre cuando stop_reason=max_tokens)
          console.warn(`[analyze CAF] JSON.parse falló (stop_reason=${stopReason}), intentando reparación...`);
          const repaired = repairTruncatedJson(jsonMatch[0]);
          if (repaired) {
            try {
              analysisJson = JSON.parse(repaired);
              // Filtrar flowcharts incompletos (sin nodos) que quedaron al cortar
              if (analysisJson?.flowcharts) {
                const before = analysisJson.flowcharts.length;
                analysisJson.flowcharts = analysisJson.flowcharts.filter(
                  (fc) => Array.isArray((fc as { nodes?: unknown[] }).nodes) && (fc as { nodes: unknown[] }).nodes.length > 0
                );
                console.log(`[analyze CAF] Reparado: ${before} → ${analysisJson.flowcharts.length} flowcharts válidos`);
              }
            } catch {
              console.error("[analyze CAF] Reparación fallida — JSON irrecuperable");
            }
          }
        } else if (useBlockFormat) {
          // Recuperación para block format (sections + blocks)
          console.warn(`[analyze blocks] JSON.parse falló (stop_reason=${stopReason}), intentando reparación...`);
          const repaired = repairTruncatedJson(jsonMatch[0]);
          if (repaired) {
            try {
              analysisJson = JSON.parse(repaired);
              if (analysisJson?.sections) {
                // Filter sections with at least one block that has content
                analysisJson.sections = analysisJson.sections.filter(
                  (s: { blocks?: Array<{ type?: string }> }) => (s.blocks?.length ?? 0) > 0
                );
                console.log(`[analyze blocks] Reparado: ${analysisJson.sections.length} secciones válidas`);
              }
            } catch {
              console.error("[analyze blocks] Reparación fallida");
            }
          }
        } else if (isTimelineDetailAgent) {
          // Recuperación para el detalle de cronograma: el agente emite timelineDetail.phases.
          // Sin esta rama, un output truncado (24k) caía en el recovery de CARDS (regex que no
          // matchea timelineDetail) → analysisJson quedaba inválido → 500. Reparamos y filtramos
          // las fases sin tareas (las que quedaron cortadas al truncar) → degrada a lo recuperable.
          console.warn(`[analyze detail] JSON.parse falló (stop_reason=${stopReason}), intentando reparación...`);
          const repaired = repairTruncatedJson(jsonMatch[0]);
          if (repaired) {
            try {
              analysisJson = JSON.parse(repaired);
              const phs = analysisJson?.timelineDetail?.phases;
              if (Array.isArray(phs)) {
                analysisJson!.timelineDetail!.phases = phs.filter(
                  (p) => Array.isArray((p as { tasks?: unknown[] })?.tasks) && (p as { tasks: unknown[] }).tasks.length > 0,
                );
                console.log(`[analyze detail] Reparado: ${(analysisJson!.timelineDetail!.phases as unknown[]).length} fases con tareas`);
              }
            } catch {
              console.error("[analyze detail] Reparación fallida — JSON irrecuperable");
            }
          }
        } else if (!isFlowchart) {
          // Recuperación parcial para CARDS
          const partialCards: { title: string; content: string }[] = [];
          const cardRegex = /\{\s*"title"\s*:\s*"([^"]+)"\s*,\s*"content"\s*:\s*"((?:[^"\\]|\\.)*)"\s*\}/g;
          let m;
          while ((m = cardRegex.exec(jsonMatch[0])) !== null) {
            partialCards.push({
              title: m[1],
              content: m[2].replace(/\\n/g, "\n").replace(/\\"/g, '"'),
            });
          }
          if (partialCards.length > 0) {
            console.warn(`[analyze] JSON truncado — recuperadas ${partialCards.length} cards`);
            analysisJson = { cards: partialCards };
          } else {
            console.error("[analyze] JSON truncado sin cards recuperables");
          }
        }
      }
    }
  } catch (e: unknown) {
    console.error("[analyze] Claude error:", e);
    const msg = e instanceof Error ? e.message : String(e);
    const isCredits = msg.includes("credit balance") || msg.includes("too low");
    /* Cierre de la revisión de E2a: el tope diario de IA (`PresupuestoDeIaAgotado`, que tira dentro de
       `messages.stream`) caía en el genérico y el CSE leía «la IA no respondió bien». Dice su causa. */
    const esTope = esPresupuestoAgotado(e);
    return NextResponse.json(
      {
        error: isCredits ? "NO_CREDITS" : esTope ? "PRESUPUESTO_IA" : "CLAUDE_ERROR",
        message: isCredits
          ? "Sin créditos en la API de Anthropic. Recarga en console.anthropic.com → Billing."
          : esTope
            ? humanizeAgentError(e)
            : "Error al ejecutar el agente. Intenta de nuevo.",
      },
      { status: 500 }
    );
  }

  // Validar según outputType. Mensajes legibles: el agente a veces devuelve un
  // output vacío/malformado (típico cuando se cortó por tokens) → el CSE necesita
  // saber que es reintentable, no un código seco.
  if (isFlowchart) {
    if (!analysisJson?.nodes || !Array.isArray(analysisJson.nodes) || analysisJson.nodes.length === 0) {
      return NextResponse.json({ error: "El agente devolvió un diagrama vacío o inválido. Prueba de nuevo." }, { status: 500 });
    }
  } else if (isCardsAndFlowcharts) {
    // Cards son opcionales (el agente puede generar solo flowcharts)
    if (!analysisJson?.flowcharts?.length && !analysisJson?.cards?.length) {
      return NextResponse.json({ error: "El agente no devolvió contenido. Prueba de nuevo." }, { status: 500 });
    }
  } else if (isTimelineDetailAgent) {
    // D.1: el agente de detalle emite timelineDetail, no cards/sections.
    if (!analysisJson?.timelineDetail?.phases?.length) {
      return NextResponse.json({ error: "El agente devolvió un detalle de cronograma inválido. Prueba de nuevo." }, { status: 500 });
    }
  } else if (useBlockFormat) {
    if (!analysisJson?.sections?.length) {
      return NextResponse.json({ error: "El agente devolvió bloques inválidos. Prueba de nuevo." }, { status: 500 });
    }
  } else {
    if (!analysisJson?.cards?.length) {
      return NextResponse.json({ error: "El agente devolvió una respuesta inválida. Prueba de nuevo." }, { status: 500 });
    }
  }

  // ── 12. Guardar AgentRun ─────────────────────────────────────────────────────
  setPhase("Guardando el resultado…");
  // Modo async (existingRunId): el run ya existe RUNNING → se actualiza con el
  // output SIN tocar status (lo pasa a DONE el wrapper detached al final, para que
  // el polling no vea DONE antes de que se persistan las cards/blocks).
  // Modo síncrono: se crea ya en DONE (comportamiento de siempre).
  // L6: la salida del paso 2 lleva lo que LEYÓ (`fuentesDeLaGeneracion`). La MISMA salida va al `output` y a la
  // fusión: si la fusión se pierde, `avisarEnLaCorrida` pisa el `output` con esto y lo leído no se pierde.
  const salidaDeLaCorrida = fuentesDelPaso2 ? { ...analysisJson, fuentesDeLaGeneracion: fuentesDelPaso2 } : analysisJson;
  const run = existingRunId
    ? await prisma.agentRun.update({
        where: { id: existingRunId },
        data: {
          output:           JSON.stringify(salidaDeLaCorrida),
          sourceSessionIds: isTimelineDetailAgent ? sesionesDelDetalle : handoffSourceSessionIds,
          serviceType:      dealProject?.serviceType ?? null,
        },
      })
    : await prisma.agentRun.create({
        data: {
          agentId:      agent.id,
          clientId,
          projectId:    bodyProjectId,
          stage:        bodyStage,
          step:         bodyStep,
          stepLabel:    bodyStepLabel,
          sectionLabel: bodySectionLabel ?? agent.sectionLabel ?? null,
          serviceType:  dealProject?.serviceType ?? null,
          status:       "DONE",
          output:       JSON.stringify(salidaDeLaCorrida),
          // Trazabilidad: para el handoff, qué sesiones de ventas se usaron (item de validación);
          // para el detalle del cronograma, qué reuniones elegidas le llegaron.
          sourceSessionIds: isTimelineDetailAgent ? sesionesDelDetalle : handoffSourceSessionIds,
          triggeredByEmail: await triggeredByEmail(),
        },
      });

  // ── 12a. Anclar las sesiones que alimentaron este handoff ────────────────────
  // Estampar handoffOverride:true sobre los links usados evita la regresión: cuando
  // nace un proyecto HERMANO, el reclasificador movía el PRIMARIO de la sesión que
  // alimentaba a ese hermano y la degradaba a secundaria baja-confianza en ESTE
  // proyecto → feedingCount=0, el handoff se rompía (caso Grupo Inve). Con
  // handoffOverride!==null el link queda lockeado (isLockedLink) → el reclasificador
  // saca la sesión de su lote (reclassify: candidatos = .every(!isLocked)) y ya no la
  // toca. Es REVERSIBLE desde el mismo panel: la "X" del Contexto pone
  // handoffOverride:false (excluir). Solo ancla links VÍRGENES (handoffOverride:null)
  // para no repisar una decisión manual del CSE; las sesiones acá ya pasaron
  // linkFeedsHandoff, así que ninguna estaba excluida.
  if (isHandoffAgent && bodyProjectId && handoffSourceSessionIds.length > 0) {
    await prisma.sessionProject
      .updateMany({
        where: {
          projectId: bodyProjectId,
          sessionId: { in: handoffSourceSessionIds },
          handoffOverride: null,
        },
        data: { handoffOverride: true },
      })
      .catch((e) => {
        // El anclaje es best-effort: si falla, el handoff ya se generó igual.
        console.error("[handoff-anchor] no se pudo anclar las sesiones del handoff", e);
      });
  }

  // ── 12a'. D.1: el detalle del cronograma entra al borrador y se corta ────────
  // El output del agente de detalle no es cards/blocks: se fusiona en la propuesta
  // guardada y se responde acá — no debe pasar por updateCanvasAsync ni por el
  // path de cards.
  if (isTimelineDetailAgent) {
    /* ⛔ EL AGENTE DE DETALLE NUNCA ESCRIBE TAREAS. Lo que armó se FUSIONA en el borrador del
       cronograma: cambios de tareas que el CSE revisa arriba del Gantt y aplica con
       /timeline/borrador/aplicar, que preserva lo que tiene avance y lo escrito a mano. Hasta el
       2026-08-16 la PRIMERA generación escribía directo con createMany, sin que nadie la mirara.
       Va DESPUÉS de guardar la salida de la corrida: si la fusión falla, lo armado queda en la corrida.
       E2b (2026-09-25): es la única salida. Las dos vistas previas en memoria (la de una fase y la de
       todas) se fueron, y un pedido sin `borrador` ni llega acá (el 409 de arriba: la regla). El alcance
       de «Regenerar» de una fase lo lee la fusión del borrador GUARDADO (`soloFase`), no del body. */
    const leidas = fuentesDelPaso2;
    const tareas = await fusionarDetalleEnElBorrador({
      timelineId: timelineDelBorrador!,
      corrida: run.id,
      estructura: sobreDelDetalle!.estructura,
      analysisJson: salidaDeLaCorrida,
      huellas: huellasDelDetalle,
      cortado: detalleCortado,
      /* ⭐ L6: EL PORQUÉ con fuentes NUEVAS. La fusión lo pide antes de escribir la propuesta (tope 15 s) y lo guarda en
         la misma escritura. Una llamada a Haiku, atribuida en el medidor a su propio agente (bajo el tope diario: con el
         tope agotado no hay frase y la propuesta se escribe igual). Sin fuentes nuevas no se llama. */
      extras: leidas
        ? {
            explicar: ({ vivo, cambios }) =>
              explicarConLasFuentesNuevas({
                projectId: bodyProjectId!,
                timelineId: timelineDelBorrador!,
                corrida: run.id,
                leidas,
                vivo,
                cambios,
                llamar: async (system, mensaje) => {
                  const respuesta = await conContextoDeIA(
                    {
                      agentSlug: "explicacion-de-la-propuesta",
                      agentRunId: run.id,
                      clientId,
                      projectId: bodyProjectId,
                      origen: "timeline/explicacion",
                    },
                    () =>
                      anthropic.messages.create(
                        {
                          model: "claude-haiku-4-5",
                          max_tokens: 1500,
                          temperature: 0,
                          system,
                          messages: [{ role: "user", content: mensaje }],
                        },
                        { timeout: 15_000, maxRetries: 0 },
                      ),
                  );
                  return respuesta.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
                },
              }),
            /* ⭐ L7: las HECHAS que parecen de otra fase. La fusión la pide solo en «Regenerar todo», en paralelo con el
               porqué (tope 15 s cada una) y suma lo que devuelve DESMARCADO. Otra llamada a Haiku, con su propio agente
               en el medidor y bajo el tope diario; la IA ve ids cortos y devuelve ids (hechas-fuera-de-lugar.ts). Va
               junto a `explicar`: `leidas` existe siempre que hay un pedido de tareas, el único camino a esta fusión. */
            ubicarHechas: ({ vivo, tocadas }) =>
              ubicarHechas({
                vivo,
                tocadas,
                llamar: async (system, mensaje) => {
                  const respuesta = await conContextoDeIA(
                    {
                      agentSlug: "hechas-fuera-de-lugar",
                      agentRunId: run.id,
                      clientId,
                      projectId: bodyProjectId,
                      origen: "timeline/hechas",
                    },
                    () =>
                      anthropic.messages.create(
                        {
                          model: "claude-haiku-4-5",
                          max_tokens: 600,
                          temperature: 0,
                          system,
                          messages: [{ role: "user", content: mensaje }],
                        },
                        { timeout: 15_000, maxRetries: 0 },
                      ),
                  );
                  return respuesta.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
                },
              }),
          }
        : undefined,
    });
    return NextResponse.json({
      tareas,
      run: { id: run.id, createdAt: run.createdAt, status: run.status, step: run.step, stepLabel: run.stepLabel, agent: { name: agent.name } },
    });
  }

  // (12b. El agente de canvas post-ejecución —`updateCanvasAsync`, que escribía CanvasSuggestion—
  // se retiró en la Etapa 0 de la memoria: nadie leía esas sugerencias.)

  // ── 13. Si es FLOWCHART, crear ClientContextCard tipo FLOWCHART ──────────────
  if (isFlowchart) {
    // analysisJson puede tener un solo flowchart o un array de flowcharts.
    // (cast: analysisJson viene tipado con el shape de "sections" del otro modo
    // de análisis — acá isFlowchart garantiza el shape de flowcharts.)
    const flowcharts = (analysisJson?.flowcharts ?? (analysisJson?.nodes ? [analysisJson] : [])) as Array<{
      title?: string;
      description?: string;
      nodes: unknown[];
      edges: unknown[];
    }>;

    if (flowcharts.length > 0) {
      await prisma.clientContextCard.createMany({
        data: flowcharts.map((fc, i) => ({
          clientId,
          projectId:   bodyProjectId,
          agentRunId:  run.id,
          title:       fc.title?.trim() || "Diagrama de proceso",
          content:     fc.description ?? "",
          order:       i,
          source:      "AGENT" as const,
          cardType:    "FLOWCHART" as const,
          diagramData: { nodes: fc.nodes, edges: fc.edges } as Prisma.InputJsonValue,
        })),
        skipDuplicates: true,
      });
    }

    const runCards = await prisma.clientContextCard.findMany({
      where: { agentRunId: run.id },
      orderBy: { order: "asc" },
    });
    return NextResponse.json({
      cards: runCards,
      flowchart: analysisJson,
      run: { id: run.id, createdAt: run.createdAt, status: run.status, step: run.step, stepLabel: run.stepLabel, agent: { name: agent.name } },
    });
  }

  // Mapeo de grupo del agente → sección por defecto del canvas de resumen
  const GROUP_TO_SECTION: Record<string, string> = {
    preparacion:   "procesos",
    diagnostico:   "hipotesis_recomendaciones",
    planificacion: "plan_implementacion",
    ejecucion:     "plan_implementacion",
    adopcion:      "plan_implementacion",
  };
  const defaultSection = bodyProjectId
    ? (GROUP_TO_SECTION[agent.agentGroup ?? ""] ?? "procesos")
    : null;

  // Build section labels map for post-processing (non-default canvases only)
  let targetSectionLabels: Record<string, string> = {};
  if (targetCanvasId) {
    const tc = await prisma.projectCanvas.findUnique({
      where: { id: targetCanvasId },
      select: { sections: true },
    });
    const secs = (tc?.sections ?? []) as Array<{ key: string; label: string }>;
    targetSectionLabels = Object.fromEntries(secs.map((s) => [s.key, s.label]));
  }

  // Post-process cards if targeting a non-default canvas
  if (targetCanvasId && analysisJson?.cards) {
    analysisJson.cards = postProcessCards(
      analysisJson.cards as Array<{ title: string; content: string; canvasSection?: string }>,
      { sectionLabels: targetSectionLabels }
    );
  }

  // ── 13a2. Si es block format, guardar CanvasBlock records ─────────────────────
  const isBlockFormat = useBlockFormat && analysisJson?.sections && Array.isArray(analysisJson.sections);
  if (isBlockFormat && targetCanvasId) {
    // La foto ANTES de reescribir (el handoff y cualquier otro grupo de bloques). El kickoff principal la toma en su
    // runner (lib/canvas/kickoff-generate.ts), antes de sus propios cambios.
    await guardarVersionDelDocumento(targetCanvasId, { origen: "Antes de regenerar" });
    // Resolve CanvasSection IDs
    const dbSections = await prisma.canvasSection.findMany({
      where: { canvasId: targetCanvasId },
      select: { id: true, key: true },
    });
    const sectionMap = new Map(dbSections.map((s) => [s.key, s.id]));

    let totalBlocks = 0;
    // #1 — Handoff/Kickoff: los bloques nacen CONFIRMED (sin paso de "Aceptar"; borrar = rechazar).
    // El staging (snapshot al "Subir al cliente") sigue siendo el ÚNICO gate de exposición externa —
    // generar NO expone nada. Diagnóstico/planificación siguen DRAFT (conservan su revisión).
    const bornConfirmed = agent.agentGroup === "handoff" || agent.agentGroup === "kickoff";
    const outputSections = analysisJson.sections as Array<{
      key: string;
      blocks: Array<{ type: string; content?: string; data?: unknown }>;
    }>;
    /* LOS LOOPS (2026-11-19): la sección está en todos los handoffs, pero solo la guarda un proyecto que trabaja por
       loops, y solo sus tablas con algún loop. En el resto, lo que el modelo haya puesto ahí (un «⚠️ Por validar…», una
       fila de relleno) se descarta, y por eso tampoco llega a las fases (persistTimelineFromAgentOutput lee esto mismo). */
    if (agent.agentGroup === "handoff" && bodyProjectId) {
      const seccion = outputSections.find((x) => x.key === SECCION_DE_LOOPS);
      if (seccion) {
        const trabaja = await proyectoTrabajaPorLoops(bodyProjectId).catch(() => ({ si: false }));
        seccion.blocks = bloquesDeLoopsQueSeGuardan(seccion.blocks ?? [], trabaja.si);
      }
    }

    for (const section of outputSections) {
      const sectionId = sectionMap.get(section.key);
      if (!sectionId || !section.blocks?.length) continue;

      // Atómico: borrar la salida anterior del AGENTE + crear la nueva en UNA transacción. Con
      // born-CONFIRMED el delete borra TODOS los bloques del agente (no solo DRAFT), sino se
      // duplicarían al regenerar; lo editado a mano (MODIFIED, incl. IA por el PUT) y lo manual
      // (HUMAN) sobreviven. La tx evita dejar la sección vacía si el createMany falla entre medio.
      /* La geometría (tipo + tamaño) vive en lib/canvas/agent-output-doc.ts desde la Tanda J:
         el visor del historial la necesita para pintar una corrida vieja EXACTAMENTE como se vio
         cuando se generó. Una segunda copia divergiría en silencio — mismos datos, otra pinta. */
      const blockData: Prisma.CanvasBlockCreateManyInput[] = section.blocks.map((block, i) => {
        const g = geometriaDeBloque(block);
        return {
          sectionId,
          blockType: g.blockType as "TEXT" | "HEADING" | "TABLE" | "METRIC" | "CALLOUT" | "CARD" | "FLOWCHART" | "CHART" | "IMAGE",
          content: g.content,
          data: g.data as Prisma.InputJsonValue | undefined,
          order: i,
          colSpan: g.colSpan,
          rowSpan: g.rowSpan,
          source: "AGENT" as const,
          status: bornConfirmed ? "CONFIRMED" : "DRAFT",
          agentRunId: run.id,
        };
      });
      // KICKOFF (tipado): regenerar = prosa FRESCA → reemplazo LIMPIO de la sección
      // (borra TODOS sus bloques y deja 1 CARD) → garantiza 1 bloque/sección, sin el
      // doble-bloque no determinista (AGENT + MODIFIED viejo). Solo corre sobre las
      // secciones de prosa que el agente generó; las curadas (equipo/horarios/canales/
      // cierre) NO están en `outputSections` → intactas. HANDOFF conserva MODIFIED/HUMAN
      // (el CSE lo cura a mano) → sigue borrando solo AGENT.
      const deleteWhere = bornConfirmed
        ? agent.agentGroup === "kickoff"
          ? { sectionId }
          : { sectionId, source: "AGENT" as const }
        : { sectionId, status: "DRAFT" as const, source: "AGENT" as const };
      await prisma.$transaction([
        prisma.canvasBlock.deleteMany({ where: deleteWhere }),
        prisma.canvasBlock.createMany({ data: blockData }),
      ]);
      totalBlocks += section.blocks.length;
    }

    console.log(`[analyze blocks] Saved ${totalBlocks} blocks across ${outputSections.length} sections`);

    // Persistir el cronograma si el agente lo devolvió (mismo helper que el path de cards)
    const timelineSync = await persistTimelineFromAgentOutput(bodyProjectId, analysisJson, run.id, isHandoffAgent, fuentesParaLasCitas);
    /* «Rehacer desde cero» (etapa 3b): la generación de siempre ya escribió el documento; ahora vuelve a
       congelarse, con foto nueva y el hito «rehecho» con el motivo (lib/handoff/congelado-server.ts). Si la
       corrida falló antes de llegar acá, el handoff sigue congelado como estaba. Nunca tumba la corrida. */
    if (isHandoffAgent && modoDelHandoff === "rehacer" && bodyProjectId && totalBlocks > 0) {
      const c = await congelarHandoff(bodyProjectId, { via: "rehacer", porEmail: quienRehace, motivo: motivoDelRehacer });
      if (!c.ok) console.warn(`[analyze handoff] rehecho, pero no se volvió a congelar: ${c.motivo}`);
    }
    // Tanda M — el handoff SIEMPRE corre detached (runDetached): esta respuesta se descarta y
    // solo `markDone` persiste `AgentRun.output`, que en éxito NO se toca (línea ~2130/2146 ya
    // guardó el analysisJson real — no pisarlo). Si hubo error de timeline, se MERGEA acá (no se
    // reemplaza) para que el poller (GET [runId]) pueda leerlo sin perder el contenido real.
    if (timelineSync.timelineSyncError) {
      const base = typeof analysisJson === "object" && analysisJson !== null ? analysisJson : {};
      await prisma.agentRun
        .update({ where: { id: run.id }, data: { output: JSON.stringify({ ...base, timelineSyncError: timelineSync.timelineSyncError }) } })
        .catch(() => {});
    }

    const savedBlocks = await prisma.canvasBlock.findMany({
      where: { agentRunId: run.id },
      orderBy: { order: "asc" },
    });
    // El historial de versiones (21 nov): lo que acaba de escribir la IA. Nunca lanza.
    await guardarVersionDeLaIA(targetCanvasId, await triggeredByEmail().catch(() => null));

    return NextResponse.json({
      blocks: savedBlocks,
      format: "blocks",
      run: { id: run.id, createdAt: run.createdAt, status: run.status, step: run.step, stepLabel: run.stepLabel, agent: { name: agent.name } },
      timelineSyncError: timelineSync.timelineSyncError,
    });
  }

  // ── 13b. Si es CARDS_AND_FLOWCHARTS, guardar cards de texto + cards FLOWCHART ─
  if (isCardsAndFlowcharts) {
    try {
    const validCards = (analysisJson!.cards ?? []).filter(
      (card: { title?: string; content?: string }) => card.title?.trim()
    );

    // Crear cards de texto (con canvasSection si la tienen). El MAPEO no crea
    // ClientContextCards: su card "Procesos Clave" va como bloque TEXT CONFIRMED a la
    // sección Procesos vía syncFlowchartsToProcesos (abajo) — nada que aceptar. Los demás
    // CAF (diagnóstico-marketing…) conservan su flujo de revisión (draft + banner).
    if (validCards.length > 0 && !isMapeoAgent) {
      await prisma.clientContextCard.createMany({
        data: validCards.map((card: { title: string; content: string; canvasSection?: string }, i: number) => ({
          clientId,
          projectId:   bodyProjectId,
          agentRunId:  run.id,
          title:       card.title.trim(),
          content:     card.content ?? "",
          order:       i,
          source:      "AGENT" as const,
          cardType:    "TEXT" as const,
          canvasId:    targetCanvasId,
          canvasSection: card.canvasSection ?? defaultSection,
          canvasStatus:  "draft",
          canvasOrder:   i,
        })),
        skipDuplicates: true,
      });
    }

    // Flowcharts → bloques FLOWCHART en la sección "Procesos" del canvas "Información del
    // cliente" (lo que lee la pestaña vía read-procesos). ÚNICA vía: nacen CONFIRMED y
    // REEMPLAZAN los del MISMO agente (no duplican al regenerar) — mismo patrón que el handoff.
    // La antigua copia en ClientContextCard (cardType FLOWCHART) se eliminó: era redundante
    // (la pestaña nunca la leía, solo el CanvasBlock).
    const flowcharts = analysisJson!.flowcharts ?? [];
    console.log(`[analyze CAF] Saving ${flowcharts.length} flowcharts, projectId=${bodyProjectId}, clientId=${clientId}`);
    try {
      const nBlocks = await syncFlowchartsToProcesos(clientId, flowcharts, {
        agentId: agent.id,
        agentRunId: run.id,
        summaryCards: isMapeoAgent ? validCards : undefined,
      });
      console.log(`[analyze CAF] syncFlowchartsToProcesos → ${nBlocks} bloque(s) en Procesos`);
    } catch (e) {
      console.error("[analyze CAF] syncFlowchartsToProcesos error:", e);
    }

    // Guardar suggestions off-canvas (si las hay)
    const cafSuggestions = (analysisJson as { suggestions?: Array<{ title?: string; content?: string; type?: string; suggestedSection?: string; relatedCard?: string }> })?.suggestions ?? [];
    if (cafSuggestions.length > 0) {
      const validCafSuggestions = cafSuggestions.filter((s) => s.title?.trim());
      if (validCafSuggestions.length > 0) {
        await prisma.clientContextCard.createMany({
          data: validCafSuggestions.map((s, i) => ({
            clientId,
            projectId:     bodyProjectId,
            agentRunId:    run.id,
            title:         s.title!.trim(),
            content:       s.content ?? "",
            order:         validCards.length + flowcharts.length + i,
            source:        "AGENT" as const,
            cardType:      "TEXT" as const,
            canvasSection: null,
            canvasStatus:  "confirmed",
            canvasOrder:   null,
            diagramData:   {
              suggestionType:   s.type ?? "hypothesis",
              relatedCard:      s.relatedCard ?? null,
              suggestedSection: s.suggestedSection ?? "procesos",
            },
          })),
          skipDuplicates: true,
        });
      }
    }

    // Backup en AgentRun.output: cards + flowcharts. Las cards del mapeo NO viven en
    // ClientContextCard (van a CanvasBlock vía el sync) → sin esto, si el sync falla o el
    // guard corta (0 flowcharts válidos), el texto de la card no quedaría en ningún lado.
    await prisma.agentRun.update({
      where: { id: run.id },
      data: { output: JSON.stringify({ cards: validCards, flowcharts }) },
    });

    const runCards = await prisma.clientContextCard.findMany({
      where: { agentRunId: run.id },
      orderBy: { order: "asc" },
    });

    // Mergear pendingItems del agente (CARDS_AND_FLOWCHARTS path)
    let pendingMergedCAF = { added: 0, skipped: 0, total: 0 };
    try {
      pendingMergedCAF = await mergePendingItemsToProject(
        bodyProjectId,
        (analysisJson?.pendingItems ?? []).map((it) => ({
          text: it?.text ?? "",
          source: it?.source || agent.name,
        })),
      );
    } catch (e) {
      console.error("[analyze CAF] mergePendingItems error:", e);
    }

    return NextResponse.json({
      cards: runCards,
      flowcharts,
      pendingMerged: pendingMergedCAF,
      run: { id: run.id, createdAt: run.createdAt, status: run.status, step: run.step, stepLabel: run.stepLabel, agent: { name: agent.name } },
    });
    } catch (cafErr) {
      console.error("[analyze CAF] Error saving cards/flowcharts:", cafErr);
      return NextResponse.json({ error: "Error guardando flowcharts", detail: String(cafErr) }, { status: 500 });
    }
  }

  // ── 13c. Si es CARDS, guardar ClientContextCard vinculadas al run ─────────────
  // Leer secciones y cards existentes del canvas para auto-matching y detección de updates
  let canvasSections: string[] = [];
  let existingCanvasCards: Array<{ id: string; title: string; canvasSection: string }> = [];
  if (bodyProjectId) {
    const existingCards = await prisma.clientContextCard.findMany({
      where: { projectId: bodyProjectId, canvasSection: { not: null } },
      select: { id: true, title: true, canvasSection: true },
    });
    canvasSections = [...new Set(existingCards.map((c) => c.canvasSection!))];
    existingCanvasCards = existingCards as Array<{ id: string; title: string; canvasSection: string }>;
  }

  // Secciones estándar del canvas de proyecto (resumen)
  const STANDARD_SECTIONS: Record<string, string> = {
    objetivo_alcance: "objetivo_alcance",
    hipotesis_recomendaciones: "hipotesis_recomendaciones",
    procesos: "procesos",
    plan_implementacion: "plan_implementacion",
  };
  // Si hay un canvas target, incluir sus secciones como válidas
  let targetCanvasSections: string[] = [];
  if (targetCanvasId) {
    const tc = await prisma.projectCanvas.findUnique({
      where: { id: targetCanvasId },
      select: { sections: true },
    });
    const secs = (tc?.sections ?? []) as Array<{ key: string }>;
    // Las entradas reservadas del Json (`__doc`: las instrucciones del documento) no son secciones.
    targetCanvasSections = secs.map((s) => s.key).filter((k) => !k.startsWith("__"));
  }
  const allKnownSections = [...Object.keys(STANDARD_SECTIONS), ...canvasSections, ...targetCanvasSections];

  const validCards = (analysisJson!.cards ?? []).filter(
    (card: { title?: string; content?: string }) => card.title?.trim()
  );

  // Para cada card, determinar si va al canvas como draft y si es un update
  const cardDataList = validCards.map((card: { title: string; content: string; canvasSection?: string }, i: number) => {
    let section: string | null = null;

    // 1. Si el agente sugirió una sección explícita
    if (card.canvasSection && (allKnownSections.includes(card.canvasSection) || STANDARD_SECTIONS[card.canvasSection])) {
      section = card.canvasSection;
    }

    // 2. Fallback: asignar sección por defecto según grupo del agente
    if (!section && defaultSection) {
      section = defaultSection;
    }

    // 3. Detectar si es un update de una card existente (mismo título en misma sección)
    let parentCardId: string | null = null;
    if (section) {
      const existing = existingCanvasCards.find(
        (c) => c.canvasSection === section &&
               c.title.toLowerCase().trim() === card.title.trim().toLowerCase()
      );
      if (existing) {
        parentCardId = existing.id; // Link como update de la card existente
      }
    }

    return {
      clientId,
      projectId:     bodyProjectId,
      agentRunId:    run.id,
      title:         card.title.trim(),
      content:       card.content ?? "",
      parentCardId,
      order:         i,
      source:        "AGENT" as const,
      canvasId:      targetCanvasId,
      canvasSection: section,
      canvasStatus:  section ? "draft" : "confirmed",
      canvasOrder:   section ? i : null,
    };
  });

  const savedCards = await prisma.clientContextCard.createMany({
    data: cardDataList,
    skipDuplicates: true,
  });
  void savedCards;

  // ── 13d. Guardar suggestions (cards exploratorias off-canvas) ──────────────
  const suggestions = (analysisJson as { suggestions?: Array<{ title?: string; content?: string; type?: string; suggestedSection?: string; relatedCard?: string }> })?.suggestions ?? [];
  if (suggestions.length > 0) {
    const validSuggestions = suggestions.filter((s) => s.title?.trim());
    if (validSuggestions.length > 0) {
      await prisma.clientContextCard.createMany({
        data: validSuggestions.map((s, i) => ({
          clientId,
          projectId:     bodyProjectId,
          agentRunId:    run.id,
          title:         s.title!.trim(),
          content:       s.content ?? "",
          order:         cardDataList.length + i,
          source:        "AGENT" as const,
          cardType:      "TEXT" as const,
          canvasSection: null,       // OFF-CANVAS: no va al canvas automáticamente
          canvasStatus:  "confirmed",
          canvasOrder:   null,
          // Metadata: tipo de suggestion, card relacionada, sección sugerida
          diagramData:   {
            suggestionType:    s.type ?? "hypothesis",
            relatedCard:       s.relatedCard ?? null,
            suggestedSection:  s.suggestedSection ?? null,
          },
        })),
        skipDuplicates: true,
      });
    }
  }

  // ── 14. Project tags (clasificación) ─────────────────────────────────────────
  // Se persiste dentro de `persistTimelineFromAgentOutput` (junto a la modalidad) para que
  // valga TAMBIÉN en el branch block-format del handoff, que retorna antes de llegar acá.

  // ── 14b. Mergear pendingItems del agente al Project.pendingItems[] ─────────
  // El agente puede devolver además de "cards" un campo "pendingItems" con
  // acciones concretas detectadas en el análisis. Se mergean idempotentemente.
  let pendingMerged = { added: 0, skipped: 0, total: 0 };
  try {
    pendingMerged = await mergePendingItemsToProject(
      bodyProjectId,
      (analysisJson?.pendingItems ?? []).map((it) => ({
        text: it?.text ?? "",
        source: it?.source || agent.name,
      })),
    );
  } catch (e) {
    console.error("[analyze] mergePendingItems error:", e);
  }

  // ── 14c. Persistir cronograma sugerido por el agente (Fase 2 módulo externo) ─
  // Se llama desde ambos paths (cards y block format) — ver función helper abajo.
  const timelineSync = await persistTimelineFromAgentOutput(bodyProjectId, analysisJson, run.id, isHandoffAgent, fuentesParaLasCitas);
  // Tanda M — mismo motivo que el otro path (block format): mergear, no pisar, y solo cuando
  // hubo error (el éxito ya está guardado en AgentRun.output desde antes).
  if (timelineSync.timelineSyncError) {
    const base = typeof analysisJson === "object" && analysisJson !== null ? analysisJson : {};
    await prisma.agentRun
      .update({ where: { id: run.id }, data: { output: JSON.stringify({ ...base, timelineSyncError: timelineSync.timelineSyncError }) } })
      .catch(() => {});
  }

  // ── 15. Retornar las cards recién creadas + metadata del run ─────────────────
  const runCards = await prisma.clientContextCard.findMany({
    where: { agentRunId: run.id },
    orderBy: { order: "asc" },
  });

  return NextResponse.json({
    cards: runCards,
    pendingMerged,
    run: {
      id:        run.id,
      createdAt: run.createdAt,
      status:    run.status,
      step:      run.step,
      stepLabel: run.stepLabel,
      agent:     { name: agent.name },
    },
    timelineSyncError: timelineSync.timelineSyncError,
  });
  }; // ← fin de runAnalysisWork

  // ── A2: el AgentRun se crea SIEMPRE upfront (RUNNING), ANTES del LLM, para que un
  // fallo nunca quede sin rastro (antes el run se creaba después del LLM → cualquier
  // error previo dejaba 0 registros e invisible). El status pasa a DONE/ERROR recién
  // acá al final, tras persistir cards/blocks → el polling nunca ve DONE antes de tiempo.
  const pre = await prisma.agentRun.create({
    data: {
      agentId:      agent.id,
      clientId,
      projectId:    bodyProjectId,
      stage:        bodyStage,
      step:         bodyStep,
      // «Buscar lo nuevo» (3b) no es una corrida del documento: con este paso queda fuera del historial y del
      // «último handoff» que lee el cronograma (lib/agents/historial-corridas.ts).
      stepLabel:    modoDelHandoff === "sugerir" ? PASO_DE_LAS_SUGERENCIAS : bodyStepLabel,
      sectionLabel: bodySectionLabel ?? agent.sectionLabel ?? null,
      status:       "RUNNING",
      output:       "{}",
      // Este es EL camino que importa para el aviso: corrida detached que el usuario
      // deja corriendo mientras se va a otra parte de Nexus.
      triggeredByEmail: await triggeredByEmail(),
    },
  });

  /**
   * ⚠ Un fallo que RETORNA (4xx/5xx) también deja su motivo escrito (auditoría de la Tanda J).
   * Antes solo lo hacía `markError`, o sea cuando el handler TIRABA una excepción; los fallos
   * normales —«el agente devolvió bloques inválidos», sin créditos, gate de permiso— pasaban
   * por acá y dejaban la corrida en ERROR con el `output: "{}"` con el que nació. Resultado: el
   * motivo moría al recargar la pestaña y el historial abría una corrida fallida sin poder
   * decir qué había pasado. El body del error ya trae el mensaje humanizado; se guarda con el
   * mismo contrato que lee `parseRunError`.
   */
  const markDone = async (res: NextResponse) => {
    let output: string | undefined;
    if (res.status >= 400) {
      try {
        // El TEXTO antes que el código (revisión de E2a): el CSE leía «CLAUDE_ERROR» en el toast.
        const motivo = motivoDeLaRespuesta(await res.clone().json());
        if (motivo) output = JSON.stringify({ error: motivo });
      } catch {
        /* respuesta sin JSON legible: queda el genérico de parseRunError */
      }
    }
    await prisma.agentRun
      .update({
        where: { id: pre.id },
        data: { status: res.status >= 400 ? "ERROR" : "DONE", ...(output ? { output } : {}) },
      })
      .catch(() => {});
    return res;
  };
  const markError = (e: unknown) =>
    prisma.agentRun
      // Guardamos el mensaje YA humanizado en output → el GET [runId] lo expone y el
      // frontend (polling) muestra la razón real (créditos, key, rate limit, …).
      .update({ where: { id: pre.id }, data: { status: "ERROR", output: JSON.stringify({ error: humanizeAgentError(e) }) } })
      .catch(() => {});

  // Background para agentes pesados (CARDS_AND_FLOWCHARTS) o cuando el cliente lo pide:
  // el trabajo corre detached (en dev el proceso sigue vivo y lo completa aunque el
  // cliente no sostenga la conexión → adiós "Error de conexión" a los 3 min). El cliente
  // trackea por polling al GET [runId]. Funciona desde CUALQUIER disparador (pop-up de
  // agentes, tarjeta, sub-paso) — NO depende del flag async del cliente.
  // E2a: el paso 2 del borrador siempre va detached (1-4 min): el borrador sigue la corrida, no la conexión.
  const runDetached = body?.async === true || agent.outputType === "CARDS_AND_FLOWCHARTS" || pedidoDeTareas !== null;

  /**
   * A quién cargarle el gasto de IA de esta corrida. Se envuelve acá —en los llamadores de
   * `runAnalysisWork`, no en cada `messages.create`— para que quede atribuido TODO lo que se
   * gaste adentro, incluidos los helpers anidados (`generateSectionsForTemplate` y compañía),
   * sin tener que acordarse en cada uno. Ver `lib/ai/contexto-de-corrida.ts`.
   */
  const ctxDeGasto = {
    agentSlug: agent.id,
    agentRunId: pre.id,
    clientId,
    projectId: bodyProjectId,
    triggeredByEmail: pre.triggeredByEmail,
    origen: "clients/analyze",
  };

  /* E2a: con la corrida ya creada, el borrador queda «armando» (su estado se deduce de ESTA corrida:
     si el proceso muere, pasa solo a «fallo»). Si en el medio entró otra propuesta o cambió la que el
     CSE tenía enfrente, no se pisa nada y la corrida queda en ERROR con el motivo. */
  if (pedidoDeTareas) {
    const vetoDeLaMarca = await marcarTareasEnCurso({
      timelineId: timelineDelBorrador!,
      pedido: pedidoDeTareas,
      corrida: pre.id,
      soloFase: regeneratePhaseId,
    });
    if (vetoDeLaMarca) {
      /* Cierre de la revisión de E2a: perder la carrera de la marca no es un fallo (no se llamó a la IA
         ni se pagó nada, y la pantalla ya lo dice con el 409). En ERROR, el centro de corridas lo
         anunciaba en rojo además del aviso del cronograma: se cierra sin ruido, con el motivo escrito. */
      await prisma.agentRun.update({ where: { id: pre.id }, data: cierreDeLaCorridaVetada(vetoDeLaMarca) }).catch(() => {});
      return NextResponse.json(vetoDeLaMarca, { status: 409 });
    }
  }

  if (runDetached) {
    void (async () => {
      try { await markDone(await conContextoDeIA(ctxDeGasto, () => runAnalysisWork(pre.id))); }
      catch (e) { await markError(e); }
    })();
    return NextResponse.json({ runId: pre.id, status: "RUNNING", async: true });
  }

  // Síncrono (agentes livianos): se espera el resultado y se devuelve tal cual.
  try {
    const res = await conContextoDeIA(ctxDeGasto, () => runAnalysisWork(pre.id));
    await markDone(res);
    return res;
  } catch (e) {
    await markError(e);
    return NextResponse.json({ error: "AGENT_ERROR", message: humanizeAgentError(e), runId: pre.id }, { status: 500 });
  }
});

// ── Helpers a nivel módulo ────────────────────────────────────────────────────

/**
 * Persiste el cronograma estructurado (ProjectTimeline + TimelinePhase) si el
 * agente lo devolvió en su output JSON. Conservador: si ya existe un timeline
 * para el proyecto (aunque tenga 0 fases), NO pisa — reconcilia la propuesta
 * contra las fases actuales (por nombre normalizado o posición) y la guarda
 * en `ProjectTimeline.pendingProposal`, que el canvas muestra como vista
 * previa aplicable ("Revisar N cambios"). Solo si NUNCA existió un
 * ProjectTimeline para el proyecto se crean fases DIRECTO, sin propuesta.
 *
 * Se llama desde DOS paths del POST handler:
 *   - branch de block format (canvases custom como Handoff Sales→CS)
 *   - branch de cards (canvas Resumen y similares)
 *
 * El cronograma vive a nivel proyecto, independiente del tipo de output del
 * agente — por eso se factoriza acá.
 *
 * Tanda M (2026-08-10) — el catch YA NO se traga la excepción en silencio:
 * el handoff principal (cards/blocks) sigue sin fallar por esto, pero el
 * motivo de un fallo de persistencia viaja en `timelineSyncError` para que
 * el caller lo sume a la respuesta del run — sin eso, "el handoff se
 * regeneró bien" y "el cronograma no se enteró" podían coexistir sin que el
 * CSE se enterara de lo segundo.
 */
async function persistTimelineFromAgentOutput(
  bodyProjectId: string | null,
  analysisJson: unknown,
  agentRunId: string,
  isHandoff: boolean,
  /** Lo que leyó el agente de handoff (sin el bloque de límites): contra eso se verifican sus citas. */
  fuentesParaLasCitas: string | null = null,
): Promise<{ timelineSyncError: string | null }> {
  try {
    /* Toda la clasificación en UN solo lugar y UN solo array (2026-08-12). Antes eran dos
       escrituras a dos columnas distintas: `implementationType` (enum) acá arriba y `tags` abajo.
       Corre en AMBOS paths (block format y cards) — el branch block-format del handoff retorna
       ANTES de la auto-derivación de la sección 14.

       ADITIVO por defecto: deriva del serviceType, une lo que el agente emita, normaliza legacy.
       El aditivo no puede BORRAR, así que los tags que el handoff maneja en los dos sentidos son
       la excepción y están escritos abajo uno por uno. */
    if (bodyProjectId) {
      try {
        const proj = await prisma.project.findUnique({
          where: { id: bodyProjectId },
          select: { tags: true, serviceType: true },
        });
        const current = sanitizeTags(proj?.tags ?? []);
        const next = [...current];
        const push = (slug: string | undefined) => { if (slug && !next.includes(slug)) next.push(slug); };
        if (proj?.serviceType) push(SERVICE_TO_PRODUCT[proj.serviceType]);
        sanitizeTags((analysisJson as { tags?: unknown } | null)?.tags).forEach(push);

        /* 🌉 PUENTE: el agente todavía devuelve `implementationType` como campo top-level (así lo
           piden los tres prompts vivos) y acá se traduce al tag. Es deliberado: cambiar los
           prompts obligaría a re-sembrarlos en producción con ALLOW_PROD_WRITE —el paso manual
           más riesgoso del repo, que pisa `systemPrompt` incondicionalmente— y meterlo en la misma
           tanda que una migración de datos es acumular dos riesgos sin necesidad.

           `TAG_ALIASES` ya mapea "IMPLEMENTATION"/"REIMPLEMENTATION" al slug, así que el día que
           los prompts se unifiquen y lo emitan dentro de `tags`, entra por el `push` de arriba sin
           tocar una línea de código y este bloque se puede borrar.

           Va por `push` y no por `conTag`: es ADITIVO a propósito. El valor que el CSE ya curó le
           gana al del agente (`sanitizeTags` resuelve primero-gana). Antes el agente PISABA la
           modalidad en cada regeneración, contradiciendo su propio comentario de "el CSE puede
           corregir luego"; ahora llena si falta, que es lo que ese comentario siempre prometió. */
        const implType = (analysisJson as { implementationType?: unknown } | null)?.implementationType;
        if (typeof implType === "string") push(normalizeTag(implType) ?? undefined);

        // Tag manejado `recurrente`: SOLO el handoff, y solo si trajo un booleano `isRecurrent`.
        const isRecurrentCrudo = (analysisJson as { isRecurrent?: unknown } | null)?.isRecurrent;
        /* Booleano, o el mismo valor entre comillas: hasta el 2026-09-12 los tres prompts lo pedían
           como string, y un "true" pasaba de largo sin escribir el tag ni dejar rastro. */
        let isRecurrent: boolean | null = null;
        if (typeof isRecurrentCrudo === "boolean") isRecurrent = isRecurrentCrudo;
        else if (isRecurrentCrudo === "true") isRecurrent = true;
        else if (isRecurrentCrudo === "false") isRecurrent = false;
        if (isHandoff && isRecurrentCrudo !== undefined && isRecurrent === null) {
          console.warn(
            `[analyze handoff] isRecurrent ilegible (${JSON.stringify(isRecurrentCrudo).slice(0, 60)}): el tag recurrente no se tocó`,
          );
        }
        if (isHandoff && isRecurrent !== null) {
          const i = next.indexOf(RECURRENTE_TAG);
          if (isRecurrent && i === -1) next.push(RECURRENTE_TAG);
          if (!isRecurrent && i !== -1) next.splice(i, 1);
        }

        /* Un último saneo ANTES de escribir, no solo al leer: el `push` es aditivo y no sabe de
           ejes excluyentes, así que un agente que propone "re-implementación" sobre un proyecto
           que el CSE marcó "implementación" dejaría las DOS en la fila. Leerla saldría bien
           igual (primero-gana), pero la fila quedaría contradictoria en la base y cualquier
           consumidor futuro que no pase por `sanitizeTags` vería las dos. Se resuelve donde se
           escribe, que es donde se puede. */
        const saneado = sanitizeTags(next);
        if (JSON.stringify(saneado) !== JSON.stringify(proj?.tags ?? [])) {
          await prisma.project.update({ where: { id: bodyProjectId }, data: { tags: saneado } });
        }
      } catch (e) {
        console.warn("[analyze] tags no guardados:", e instanceof Error ? e.message : e);
      }
    }

    // Sello "handoff generado": el handoff corrió y clasificó este proyecto. Compuerta del ciclo
    // de vida (lib/lifecycle) — sin esto el portal CS muestra un aviso en vez de etapas. Idempotente
    // (una vez sellado no cambia); solo el agente de handoff lo pone.
    if (bodyProjectId && isHandoff) {
      await prisma.project
        .update({ where: { id: bodyProjectId }, data: { handoffGeneratedAt: new Date() } })
        .catch((e) => console.warn("[analyze] handoffGeneratedAt no guardado:", e instanceof Error ? e.message : e));

      /* «¿Qué se vendió?» en tres frases, para la cabecera de la sección — el documento son 12
         secciones y esa pregunta solo se contestaba abriéndolo entero (lib/handoff/resumen.ts).
         Se reescribe en CADA corrida a propósito: el documento cambió, así que un resumen viejo
         describiría una versión anterior con la misma cara que uno de hoy.

         FIRE-AND-FORGET, igual que el auto-desarrollo de abajo y por la misma razón: el handoff
         —que es el trabajo— ya está escrito y guardado. Que el resumen no salga no puede tumbar
         la corrida ni dejar al CSE sin su documento. El botón manual de la sección queda de
         respaldo, y `generarResumenDeHandoff` no tira nunca: devuelve su estado. */
      void generarResumenDeHandoff(bodyProjectId).then((r) => {
        if (r.status === "error") console.warn(`[analyze] resumen del handoff no escrito: ${r.error}`);
      });

      /* «Resultados que el cliente necesita alcanzar», como lista medible (R1…: línea base, meta,
         plazo). Los objetivos cuantitativos del diagnóstico apuntan acá en vez de copiarlos
         (lib/handoff/resultados-medibles.ts). Lo editado a mano no se pisa. Fire-and-forget, por la
         misma razón que el resumen: el handoff ya está guardado. */
      /* Si el handoff no escribió la sección (prompt viejo), la lista la propone la IA desde las
         reuniones del proyecto; en los dos casos la confirma el CSE (lib/handoff/proponer-resultados.ts). */
      void leerOProponerResultados(bodyProjectId, { origen: "handoff" }).then((r) => {
        if (r.status === "error") console.warn(`[analyze] resultados medibles del handoff no leídos: ${r.error}`);
      });

      /* La venta ya dice mucho del cliente (dolor, stakeholders, motivación, resultados): la ficha
         del cliente arranca de acá como PROPUESTA — el CSE la confirma (lib/clients/ficha-propuesta).
         Fire-and-forget por la misma razón que el resumen: el handoff ya está guardado. */
      void proponerFichaDesdeHandoff(bodyProjectId).then((r) => {
        if (r.status === "error") console.warn(`[analyze] ficha del cliente no propuesta: ${r.error}`);
      });

      // AUTO-CHAIN: si el handoff detectó trabajo técnico (tag custom_dev/insider_one),
      // crear el canvas "Desarrollo" y escribir el requerimiento técnico con IA —
      // FIRE-AND-FORGET (no bloquea ni rompe el handoff si falla; el botón manual queda
      // de respaldo). Se leen los tags recién resueltos (el update de arriba ya commiteó).
      //
      // ⛔ SOLO LA PRIMERA VEZ. Antes esto corría en CADA regeneración del handoff, y el
      // runner borra todos los bloques de cada sección que genera — sin mirar quién los
      // escribió. O sea: regenerar un handoff destruía en silencio, por atrás y sin pedir
      // confirmación, lo que el equipo técnico hubiera editado a mano en el requerimiento.
      // Verificado en Wherex, que tenía "Propiedades y campos" editado a mano.
      // Agravantes: no pasa por la celda de permiso `desarrollo.regenerate` (regenerar el
      // handoff se volvía una vía indirecta para regenerar un documento que quizá no te
      // corresponde), y si el desarrollador externo tiene el link ve el reemplazo al
      // instante, porque ese documento se lee en vivo y no tiene foto congelada.
      //
      // Con el documento ya escrito, la puerta correcta es el botón "Regenerar" del propio
      // canvas: es una acción explícita, con su permiso y su corrida visible.
      try {
        /* `piezaAplica` y no `hasTechnicalScope`: es literalmente la misma pregunta —"¿este
           proyecto lleva requerimiento técnico?"— y ahora tiene DOS respuestas válidas, el
           tag o el pipeline de Desarrollo. Sin esto, un desarrollo nace con la pieza vacía.
           `hasTechnicalScope` se queda como está: además rutea la fase técnica del
           cronograma, y un proyecto del pipeline Development no necesita eso. */
        const proj = await prisma.project.findUnique({
          where: { id: bodyProjectId },
          select: { tags: true, hubspotPipelineId: true },
        });
        if (
          piezaAplica("tech-requirements", {
            tags: proj?.tags ?? [],
            hubspotPipelineId: proj?.hubspotPipelineId ?? null,
          }) &&
          // Archivado por el equipo (12 nov): el encadenado no crea ni genera otro.
          !(await deSiempreArchivado(bodyProjectId, "tech-requirements").catch(() => false))
        ) {
          const pid = bodyProjectId;
          // Crear el canvas SINCRÓNICAMENTE (rápido: find-or-create + reconcile) antes de que
          // el run marque DONE → cuando el front refetchea la lista de canvases, "Desarrollo"
          // ya existe y aparece sin recargar. La GENERACIÓN de contenido sigue fire-and-forget.
          const desarrolloCanvasId = await ensureDesarrolloCanvas(pid);
          // Mismo criterio de "tiene contenido" que usa el desplegable para pintar el punto
          // verde: la semilla de las secciones curadas no cuenta como contenido.
          const conContenido = await loadCanvasesConContenido(pid, [
            { id: desarrolloCanvasId, slug: DESARROLLO_CANVAS.slug },
          ]);
          if (conContenido.has(desarrolloCanvasId)) {
            /* El salteo NO es silencioso: el desplegable marca la pieza con "El handoff
               cambió después" comparando este sello nuevo de `handoffGeneratedAt` contra
               el `contentUpdatedAt` del documento (lib/pieces/piece-staleness.ts). Este
               log queda para el servidor; el aviso al CSE vive en la pantalla. */
            console.log(
              `[analyze] auto-desarrollo OMITIDO en ${pid}: el requerimiento técnico ya está escrito. ` +
                `Regenerarlo es decisión del CSE desde su propio botón (que sí pide permiso).`,
            );
          } else {
            void runDesarrolloGeneration({
              projectId: pid,
              canvasId: desarrolloCanvasId,
              // Trazabilidad: sin esto los bloques quedaban sin decir qué corrida los escribió.
              agentRunId,
            })
              // El historial de versiones (21 nov): lo que escribió la IA sola, sin una persona detrás.
              .then((r) => guardarVersionDeLaIA(r.canvasId, null))
              .catch((e) => console.warn("[analyze] auto-desarrollo falló:", e instanceof Error ? e.message : e));
          }
        }
      } catch (e) {
        console.warn("[analyze] auto-desarrollo (check) falló:", e instanceof Error ? e.message : e);
      }
    }

    if (!bodyProjectId) return { timelineSyncError: null };

    /* Validador sin Zod (consistente con el resto del codebase). L4 (2026-09-26): se extrajo tal cual a
       `fasesDelHandoff` (lib/timeline/referencias-de-la-propuesta.ts): el mensaje de la propuesta compara contra
       las fases del último handoff, y tiene que leerlas con ESTA misma regla. Sin `timeline.phases`, vacío o sin
       ninguna válida: [] (antes, dos salidas tempranas con el mismo resultado). */
    /* LOS LOOPS (2026-11-19): si el handoff declaró loops, ESOS son las fases (una por loop, en paralelo desde la
       semana 0, con la duración del ciclo: la más larga de las fases que armó el agente, o 12). Sin loops, lo de siempre. */
    const validPhases = fasesDelHandoff(analysisJson);
    const loopsDeLaCorrida = isHandoff ? loopsDeLaSalida(analysisJson) : [];
    // Solo cuentan si el proyecto trabaja por loops (la sección ya se filtró al guardar los bloques; esto cubre el camino
    // de cards). Los números que usan otros proyectos de la cuenta no se repiten.
    const sinLoops = { si: false, numerosDeOtros: [] as number[], propios: new Map<string, number>() };
    const trabaja = loopsDeLaCorrida.length > 0 ? await proyectoTrabajaPorLoops(bodyProjectId).catch(() => sinLoops) : sinLoops;
    const loopsDeclarados = trabaja.si ? loopsDeLaCorrida : [];
    const fasesDeLaCorrida: Array<FaseDelHandoff & { loopNumero?: number }> =
      loopsDeclarados.length > 0
        ? fasesDeLosLoops(loopsDeclarados, Math.max(0, ...validPhases.map((f) => f.durationWeeks)) || 12, trabaja.numerosDeOtros, trabaja.propios)
        : validPhases;
    const proyectoDeLaCorrida = await prisma.project.findUnique({
      where: { id: bodyProjectId },
      select: { hubspotPipelineId: true },
    });

    /* LOS LÍMITES (2026-10-02, lib/timeline/limites.ts): la fecha límite y la duración vendida que
       propuso la IA, con su cita. Se guardan como PROPUESTA; los confirma una persona. */
    const limitesDelHandoff = isHandoff
      ? limitesDeLaSalidaDelHandoff(analysisJson, fuentesParaLasCitas, agentRunId, new Date())
      : null;

    if (fasesDeLaCorrida.length === 0) {
      if (isHandoff) await guardarLimitesPropuestos(bodyProjectId, limitesDelHandoff);
      return { timelineSyncError: null };
    }

    /* LOS INICIOS LOS PONE EL CÓDIGO (2026-10-02, lib/timeline/acomodar-en-paralelo.ts): en Customer
       Success, con el tipo de cada fase, la configuración, la migración y el desarrollo van juntos, la
       capacitación arranca en la segunda mitad de la configuración, las pruebas al terminarla y el
       cierre al final. Sin tipo reconocible en alguna fase, queda como la armó la IA. Desarrollo y Web
       tienen su propia secuencia: no se tocan. */
    const conSemanaCero = conSemanaCeroDelPipeline(proyectoDeLaCorrida?.hubspotPipelineId ?? null);
    const tipos = tiposDelHandoff(analysisJson).map(leerTipoDeFase);
    const acomodo =
      isHandoff && conSemanaCero && loopsDeclarados.length === 0
        ? acomodarEnParalelo(fasesDeLaCorrida.map((p, i) => ({ ...p, tipo: tipos[i] ?? null })))
        : null;
    if (acomodo && !acomodo.aplicado) console.log(`[analyze] inicios del handoff sin acomodar: ${acomodo.motivo}`);
    const fasesDelPlan = acomodo?.aplicado
      ? acomodo.fases.map((p, i) => ({
          name: p.name,
          order: i,
          durationWeeks: p.durationWeeks,
          startWeek: p.startWeek,
          sessionCount: p.sessionCount,
          notes: p.notes,
          needsValidation: p.needsValidation,
          source: p.source,
        }))
      : fasesDeLaCorrida;

    /* Si YA existe un cronograma NO se pisa (protege ediciones + progreso de tareas): lo que propone
       el agente queda como PROPUESTA (`borrador-v1`, E2b), que el CSE revisa en la barra arriba del
       Gantt. Todo eso —emparejar con las fases de hoy, no pisar una abierta con algo por decidir
       (respuesta 1 de Elías) y la escritura condicionada— vive en lib/timeline/borrador-del-handoff.ts,
       probado llamándolo. «sin-cronograma» = el proyecto nunca lo tuvo: sigue abajo, que lo crea. */
    const delHandoff = await guardarPropuestaDelHandoff({
      projectId: bodyProjectId,
      corrida: agentRunId,
      fases: fasesDelPlan.map((p) => ({
        name: p.name, durationWeeks: p.durationWeeks, startWeek: p.startWeek,
        sessionCount: p.sessionCount, notes: p.notes,
      })),
    });
    // Los límites van aparte de las fases: se proponen aunque las fases no cambien (sin cronograma no hace
    // nada: el create de abajo los lleva adentro).
    if (isHandoff) await guardarLimitesPropuestos(bodyProjectId, limitesDelHandoff);
    // El reparto (crear las fases, o el aviso para el CSE) es puro y tiene su tabla en borrador-del-handoff.test.ts.
    const reparto = timelineSyncErrorDelHandoff(delHandoff);
    // Con un cronograma que ya existe, los loops solo marcan con su número las fases que se llaman como ellos.
    if (loopsDeclarados.length > 0 && !reparto.crear) {
      await marcarLoopsPorNombre(
        bodyProjectId,
        fasesDeLaCorrida.flatMap((f) => (f.loopNumero != null ? [{ ...loopsDeclarados[f.order], numero: f.loopNumero }] : [])),
      ).catch((e) => console.warn("[analyze] marcar loops por nombre falló:", e instanceof Error ? e.message : e));
    }
    if (!reparto.crear) return { timelineSyncError: reparto.timelineSyncError };

    /* KICKOFF para quien corresponde: en Customer Success (y pipeline legacy) la 1ra fase debe
       ser un Kick-off y si el agente no lo puso se antepone (estimado → needsValidation). Los
       pipelines con agente de handoff PROPIO (development, web) quedan AFUERA: sus prompts
       prohíben la Semana 0 explícitamente, y anteponerla acá deshacía en la persistencia lo que
       el prompt pidió en la generación — sin error y sin log. La decisión es una función PURA
       (lib/timeline/semana-cero.ts) para que la tabla entera viva en un test. */
    // Un cronograma de loops no lleva Semana 0: todos los loops arrancan juntos en la semana del arranque.
    const anteponerSemanaCero =
      loopsDeclarados.length === 0 &&
      debeAnteponerSemanaCero(proyectoDeLaCorrida?.hubspotPipelineId ?? null, fasesDelPlan[0]?.name);
    const phasesToCreate = !anteponerSemanaCero
      ? fasesDelPlan
      : [
          {
            name: "Semana 0",
            order: 0,
            durationWeeks: 1,
            startWeek: 0 as number | null,
            sessionCount: 1 as number | null,
            notes: "Kickoff y levantamiento inicial con el cliente",
            needsValidation: true,
            source: "AGENT" as const,
          },
          // Al anteponer Semana 0 (durationWeeks 1 en week 0), el origen del agente se corre +1 semana.
          // Las contiguas (startWeek null) las recoloca solo computePhaseRanges (el cursor arranca tras
          // Semana 0). Las que traen startWeek EXPLÍCITO (paralelo) hay que correrlas +1 a mano, o
          // quedarían una semana antes de lo que el agente quiso.
          ...fasesDelPlan.map((p) => ({
            ...p,
            order: p.order + 1,
            startWeek: p.startWeek != null ? p.startWeek + 1 : p.startWeek,
          })),
        ];

    // Fecha de arranque por defecto = sesión de kickoff del proyecto (null si no hay).
    // Editable después por el CSE vía PUT /timeline.
    const kickoffDate = await getKickoffSessionDate(bodyProjectId);
    await prisma.projectTimeline.create({
      data: {
        projectId: bodyProjectId,
        generatedByAgentRunId: agentRunId,
        anchorStartDate: kickoffDate,
        phases: { create: phasesToCreate },
        // Un cronograma nuevo no tiene nada confirmado: lo que propuso la IA queda tal cual.
        ...(limitesDelHandoff ? { limitesPropuestos: limitesDelHandoff as unknown as Prisma.InputJsonValue } : {}),
      },
    });
    console.log(
      `[analyze] ✓ ProjectTimeline creado con ${phasesToCreate.length} fases (AgentRun ${agentRunId})` +
        (kickoffDate ? ` · anchor=${kickoffDate.toISOString().slice(0, 10)} (kickoff)` : " · sin anchor (sin kickoff)"),
    );
    return { timelineSyncError: null };
  } catch (e) {
    // Tanda M — ya NO se traga del todo: el handoff principal (cards/blocks) sigue sin fallar
    // por esto, pero el motivo viaja de vuelta para que el caller lo sume a la respuesta del
    // run y el CSE se entere (toast), aunque nunca abra la pestaña Cronograma.
    const message = `No se pudo actualizar el cronograma: ${e instanceof Error ? e.message : "error desconocido"}`;
    console.error("[analyze] Timeline persist error:", e);
    return { timelineSyncError: message };
  }
}

// ── D.1: el DETALLE del cronograma ─────────────────────────────────────────────
// E2b (2026-09-25): se fueron las dos vistas previas en memoria (`computeTimelineDetailPreview`, de
// una fase, y `computeTimelineDetailPreviewAllPhases`, de todas) con `fijasDeSemanaCeroParaPreview`.
// Lo que armó el agente entra al borrador (lib/timeline/borrador-del-detalle.ts). Ahí viven las fugas,
// las fijas de la Semana 0 (R7), el tipo de actividad (R6) y su vocabulario
// (lib/timeline/tareas-del-detalle.ts).

