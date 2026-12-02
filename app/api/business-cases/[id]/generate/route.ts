/**
 * POST /api/business-cases/[id]/generate
 *
 * Llena el canvas del business case con el agente (datos ESTRUCTURADOS por sección):
 *   1. Junta el contexto (transcripts pegados/subidos + transcripts de las
 *      sesiones incluidas).
 *   2. Crea SIEMPRE una propuesta nueva (v1, v2, …); el agente lee las guías de la
 *      Plantilla (v0), que nunca se llena.
 *   3. El agente produce `data` por sección → se escribe YA ACEPTADO (CONFIRMED) en el
 *      bloque de cada sección. El vendedor edita/borra (no hay paso de "confirmar").
 *
 * Exige ≥1 fuente de contexto. Gateado con guardSalesAccess.
 */
import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { guardSalesAccess } from "@/lib/auth/api-guards";
import { prisma } from "@/lib/db/prisma";
import { guardarVersionDeLaIA } from "@/lib/canvas/versiones";
import { createBusinessCaseCanvas } from "@/lib/canvas/default-canvases";
import { generateCanvasSections } from "@/lib/business-cases/canvas-agent";
import { loadBcFeeding } from "@/lib/business-cases/feeding";
import { briefsByKeyFrom, parseSectionEntries } from "@/lib/business-cases/section-briefs";
import { resolveCaseTypeFor } from "@/lib/business-cases/resolve-template";
import { templateById, templateDefsByKey } from "@/components/landing/configs/templates.defs";
import {
  loadSelectedUseCases,
  USE_CASES_SECTION_KEY,
} from "@/lib/business-cases/use-cases";
import { getSystemHubspotClient } from "@/lib/hubspot/client";
import { fetchCompanyTimelineItems, serializeTimeline } from "@/lib/hubspot/company-timeline";
import { triggeredByEmail } from "@/lib/agents/triggered-by";
import { loadKnowledgeByTags } from "@/lib/knowledge/load-by-tags";
import { escalaParaPosicionar, SECCION_DE_ESCALA, type BloqueDeEscala } from "@/lib/escala/contexto";
import { AVISO_DE_LA_ESCALA_DESDE_LA_EXPLORACION, TITULOS_DE_LA_SECCION_EN } from "@/lib/exploraciones/para-la-propuesta";
import { paraLaPropuesta } from "@/lib/exploraciones/servidor";
import { escalaParaLaPropuesta } from "@/lib/exploraciones/escala-de-la-empresa";
import { casosSugeridosParaLaPropuesta } from "@/lib/casos-de-uso/camino";
import { queHacemosDelCaso } from "@/lib/casos-de-uso/armado-server";
import { areasContratadas } from "@/lib/escala/areas-por-hub";
import { itemsDeLaSeccionDeCasos, preambuloDeCasos } from "@/lib/business-cases/casos-para-la-propuesta";
import { HUBSPOT_HUB_SLUGS, sanitizeTags, tagLabels, usaEscala, type HubspotHubSlug } from "@/lib/tags/catalog";
import { esCustomKey } from "@/lib/landing/custom-sections";
import { hubsVendidosDe, SOLUCION_SECTION_KEY } from "@/lib/landing/hubs-solucion";
import { MONEY_RULE_BRIEF } from "@/lib/business-cases/money-brief";
import { leerFicha } from "@/lib/clients/ficha";
import { memoriaDeLaCuenta } from "@/lib/memoria";
import { esTipoRecurrente } from "@/lib/business-cases/case-types";
import { servicioDelCatalogo, servicioParaLaPropuesta } from "@/lib/servicios/catalogo";
import { seccionesDelServicio } from "@/lib/servicios/propuesta";
import { KEYS_DEL_CATALOGO } from "@/components/landing/configs/recurrente.defs";
import { isBlank } from "@/lib/landing/is-blank";
import {
  esInversionLegacy,
  INVERSION_SECTION_KEY,
  sembrarLicenciasIniciales,
  type InversionData,
} from "@/lib/landing/inversion";
import {
  filasDeLosCasos,
  leerTipoDeCambio,
  lineasConLosCasos,
  monedaDeLaPropuesta,
  preciosDeLosCasos,
  repartirLasHoras,
  type FilaDeCaso,
} from "@/lib/business-cases/casos-a-la-propuesta";
import { bibliotecaPorId } from "@/lib/casos-de-uso/armado-server";
import { tarifaDe } from "@/lib/casos-de-uso/armado";

/** Tope del bloque de conocimiento por Hub. Los 6 documentos sembrados suman ~11k, así que
 *  entran todos incluso vendiendo la suite completa; el margen deja lugar a que el equipo
 *  los amplíe sin que el bloque se coma el presupuesto del transcript, que es el contexto
 *  que de verdad no se puede reemplazar. */
const HUBS_KNOWLEDGE_CAP = 12_000;

// Timeout envolvente del LLM: el SDK de Anthropic tiene su propio timeout (10min)
// + 2 reintentos — sin envoltura, un cuelgue de la API puede dejar esta request
// abierta ~30 min saturando un worker de Next. 3 min cubre con margen una
// generación real de 8-12 secciones; al vencer, el catch de abajo marca el
// AgentRun como ERROR y responde un mensaje humano.
const GEN_TIMEOUT_MS = 180_000;
async function withTimeout<T>(p: Promise<T>, ms: number, label: string): Promise<T> {
  let t: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    t = setTimeout(() => reject(new Error(label)), ms);
  });
  try {
    return await Promise.race([p, timeout]);
  } finally {
    clearTimeout(t);
  }
}

export async function POST(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const guard = await guardSalesAccess();
  if (guard instanceof NextResponse) return guard;

  const bc = await prisma.businessCase.findUnique({
    where: { id },
    select: {
      id: true,
      clientId: true,
      hubspotCompanyId: true,
      // Lo que Ventas sacó del contexto con la "X" del panel. Sin esto la exclusión sería
      // decorativa: se vería tachado en pantalla y viajaría igual al prompt.
      excludedEngagementIds: true,
      caseType: true,
      caseSubtype: true,
      // Los tags del caso dicen QUÉ HUBS se vendieron: con ellos se trae el conocimiento
      // por Hub y se le dice al agente cuáles cubrir. Hasta ahora no llegaban al prompt.
      tags: true,
      // `industry` es lo que convierte el material genérico de cada Hub en una propuesta
      // que habla del negocio del cliente y no de HubSpot en abstracto. Y `name` es PARA
      // QUIÉN es la propuesta: hasta el 2026-08-14 no entraba al prompt y el agente tenía
      // que deducirlo del transcript — medido, se equivoca (en REMPRO escribió "Smarteam
      // acompaña a O4Bi", que es el ERP que se nombra en la sesión, no el prospecto).
      client: { select: { name: true, notes: true, industry: true, kind: true, ficha: true, segmento: true } },
      // La exploración de venta de la que nació (lib/exploraciones): su fuente principal.
      exploracionId: true,
    },
  });
  if (!bc) {
    return NextResponse.json({ error: "Esa propuesta no existe" }, { status: 404 });
  }

  /* La exploración de venta de la que nació la propuesta es su FUENTE PRINCIPAL (solo lo que puede
     ver el cliente; ver lib/exploraciones/para-la-propuesta.ts). Con la Escala, la sección «Dónde
     está tu operación hoy» se escribe desde su chequeo y no la escribe la IA: esa sección alimenta
     el bloque de la Escala del kickoff, y un nivel que la IA estima distinto del que se confirmó con
     el prospecto se contradiría con la exploración. Si no se puede leer, la propuesta se genera igual. */
  const conEscala = usaEscala(bc.tags);
  const exploracion = bc.exploracionId ? await paraLaPropuesta(bc.exploracionId, conEscala).catch(() => null) : null;
  const posicionDeLaExploracion = exploracion && conEscala ? exploracion : null;
  const AVISO_DE_LA_EXPLORACION: BloqueDeEscala = { usa: true, texto: AVISO_DE_LA_ESCALA_DESDE_LA_EXPLORACION, documentos: 0 };

  // ── Contexto: transcripts manuales + transcripts de las sesiones que ALIMENTAN
  //    el caso (regla de Ventas + overrides; mismo criterio que el panel) ─────────
  // Hubs vendidos, según los tags del caso. `sanitizeTags` resuelve los nombres viejos
  // de HubSpot (operations_hub → data_hub) antes de filtrar — ver lib/tags/catalog.ts.
  const hubSlugs = sanitizeTags(bc.tags).filter((s): s is HubspotHubSlug =>
    (HUBSPOT_HUB_SLUGS as readonly string[]).includes(s),
  );

  const feeding = await loadBcFeeding(id);
  const feedingIds = feeding?.feedingIds ?? [];
  const [transcripts, sessions, conocimientoHubs, escalaPropuesta] = await Promise.all([
    prisma.businessCaseTranscript.findMany({
      where: { businessCaseId: id },
      select: { rawText: true, fileName: true },
    }),
    feedingIds.length
      ? prisma.firefliesSession.findMany({
          where: { id: { in: feedingIds } },
          select: { title: true, date: true, transcript: true },
        })
      : Promise.resolve([] as { title: string; date: Date; transcript: string | null }[]),
    // Se carga el conocimiento de los SEIS Hubs, no solo de los vendidos: la sección
    // escribe una columna por cada uno (lo vendido arranca encendido, el resto queda
    // para que el cliente explore), así que el agente los necesita todos. Los 6
    // documentos suman ~11,2k contra el cap de 12k — entran completos.
    // Va en el MISMO Promise.all: es una query independiente y en serie sumaba latencia
    // a un endpoint que ya espera minutos por el modelo. Solo lee documentos PUBLICADOS.
    loadKnowledgeByTags([...HUBSPOT_HUB_SLUGS], HUBS_KNOWLEDGE_CAP),
    /* La Escala de Rendimiento (2026-09-12): el RESUMEN para posicionar, no el reglamento — la
       propuesta estima el nivel, no lo asigna, y ya tarda un minuto. Con el trato marcado
       «Sin Escala» el bloque solo dice eso y la sección no se genera (ver `trabajo`). */
    posicionDeLaExploracion ? Promise.resolve(AVISO_DE_LA_EXPLORACION) : escalaParaPosicionar(bc.tags),
  ]);

  const parts: string[] = [];
  // Solo si aporta algo: un bloque vacío no puede contar como la fuente que la generación exige.
  if (exploracion?.bloque) parts.push(exploracion.bloque);
  for (const t of transcripts) {
    if (t.rawText.trim()) parts.push(`# Nota/transcript${t.fileName ? ` (${t.fileName})` : ""}\n${t.rawText.trim()}`);
  }
  let sessionsWithoutTranscript = 0;
  for (const s of sessions) {
    if (s.transcript?.trim()) parts.push(`# Sesión: ${s.title}\n${s.transcript.trim()}`);
    else sessionsWithoutTranscript++;
  }

  // Notas internas de la empresa (Nexus) + timeline de HubSpot (notas + llamadas/reuniones).
  // Clave para prospectos por HubSpot cuyas reuniones (Zoom) no están en el sync de Meet.
  if (bc.client.notes?.trim()) {
    parts.push(`# Notas internas de la empresa\n${bc.client.notes.trim()}`);
  }
  if (bc.hubspotCompanyId) {
    try {
      const hs = await getSystemHubspotClient();
      /* ⚠ `fetchCompanyTimelineItems` + `serializeTimeline` y NO `fetchCompanyTimeline`: ese
         último serializa la company ENTERA y no deja lugar donde filtrar. Éste es el único
         punto en el que la "X" del contexto tiene que morder — si el ítem llega igual al
         prompt, el vendedor sacó algo que igual se usó, que es peor que no poder sacarlo. */
      const items = await fetchCompanyTimelineItems(hs, bc.hubspotCompanyId);
      const excluidos = new Set(bc.excludedEngagementIds);
      const timeline = serializeTimeline(items.filter((i) => !excluidos.has(i.id)));
      if (timeline.trim()) parts.push(`# Timeline de HubSpot (notas + llamadas/reuniones)\n${timeline}`);
    } catch {
      /* sin cuenta HubSpot del sistema / sin scope concedido → seguimos sin el timeline */
    }
  }

  const context = parts.join("\n\n---\n\n");
  if (!context.trim()) {
    // Mensaje claro: distinguir "no hay fuentes" de "las sesiones no tienen transcripción aún".
    const error =
      sessionsWithoutTranscript > 0
        ? "Las sesiones del prospecto todavía no tienen transcripción. Pega un transcript a mano en «Fuentes manuales» (o espera a que se transcriba la reunión)."
        : "Agrega una sesión del prospecto con transcripción o pega un transcript a mano antes de generar.";
    return NextResponse.json({ error }, { status: 400 });
  }

  // ── Guías del agente: SIEMPRE desde la Plantilla (v0). Fallback al activo (BC legacy). ──
  const template =
    (await prisma.projectCanvas.findFirst({
      where: { businessCaseId: id, version: 0 },
      select: { sections: true },
    })) ??
    (await prisma.projectCanvas.findFirst({
      where: { businessCaseId: id, isActive: true },
      select: { sections: true },
    }));

  // Tipo/template del caso: columna → __meta del v0 → default hubspot (BCs legacy: no-op).
  const resolved = resolveCaseTypeFor(bc, template?.sections);

  // Casos de uso seleccionados en el checklist. NO cuentan como fuente (el guard de
  // arriba ya corrió — son input de materialización, no contexto del prospecto);
  // entran al prompt para que el hero/solución/inversión los referencien SIN
  // inventar otros ni alterar precios. Con cero seleccionados: contexto byte-idéntico.
  // Template con checklist APAGADO (website): se ignoran pivotes aunque existan —
  // no hay sección de materialización, y sin ella los precios se tejerían en texto libre.
  const checklistOn = templateById(resolved.templateId).features?.useCaseChecklist !== false;
  const selectedUseCases = checklistOn ? await loadSelectedUseCases(id) : [];
  /* La sección de casos de uso (ficha B, 2026-10-17): lo del checklist, lo elegido en la preventa y, si no hay nada,
     los SUGERIDOS de la biblioteca según la escala de la empresa o el área que se aterriza
     (lib/business-cases/casos-para-la-propuesta.ts). Solo en la plantilla que tiene la sección. */
  const casosDeLaPreventa = checklistOn ? (exploracion?.casos ?? []) : [];
  const hayQueSugerir = checklistOn && !selectedUseCases.length && !casosDeLaPreventa.length;
  const escalaDeLaEmpresa = hayQueSugerir ? await escalaParaLaPropuesta(bc.clientId).catch(() => null) : null;
  const areasEnJuego = exploracion?.areas.length ? exploracion.areas : areasContratadas(sanitizeTags(bc.tags));
  const seccionDeCasos = itemsDeLaSeccionDeCasos({
    checklist: selectedUseCases,
    preventa: casosDeLaPreventa,
    sugeridos: hayQueSugerir ? casosSugeridosParaLaPropuesta({ areas: areasEnJuego, escala: escalaDeLaEmpresa }) : [],
    hacemosDe: (catalogoId) => queHacemosDelCaso(catalogoId),
  });

  const preamble: string[] = [];
  // PARA QUIÉN es la propuesta. Va PRIMERO y como hecho, no como pista: en las fuentes se
  // nombran integradores, ERPs y empresas del grupo, y sin esta línea el agente elige mal
  // (verificado). Que sea el nombre de la ficha, además, evita que escriba una variante.
  preamble.push(
    `# El cliente de esta propuesta\n${bc.client.name}\nEs LA empresa a la que se le presenta. ` +
      `Los demás nombres que aparezcan en las fuentes (proveedores, ERPs, integradores, ` +
      `empresas del grupo) NO son el cliente.`,
  );
  if (resolved.caseType) {
    preamble.push(
      `# Tipo de caso: ${resolved.typeDef.label}${
        resolved.caseSubtype
          ? ` (${resolved.typeDef.subtypes?.find((s) => s.id === resolved.caseSubtype)?.label ?? resolved.caseSubtype})`
          : ""
      }`,
    );
  }
  if (bc.client.industry?.trim()) {
    preamble.push(`# Industria del cliente\n${bc.client.industry.trim()}`);
  }
  /* Un SERVICIO RECURRENTE (2026-10-18): el catálogo dice qué incluye, su cadencia y sus rutinas. Es la única forma en
     que el catálogo llega al agente: así la propuesta describe ESTE servicio y no otro que se le parezca. */
  const servicioRecurrente = esTipoRecurrente(resolved.typeDef) ? servicioDelCatalogo(resolved.caseSubtype) : null;
  if (servicioRecurrente) preamble.push(servicioParaLaPropuesta(servicioRecurrente));
  /* LO QUE NEXUS YA SABE DE LA EMPRESA (lib/memoria, etapa 3), con el alcance del CLIENTE: la ficha confirmada (sin lo
     interno ni la postura de las personas), los procesos validados y la historia de sus proyectos. Solo si la empresa
     ya es cliente (una expansión) o tiene la ficha confirmada: de un prospecto Nexus todavía no sabe nada propio. Va
     DESPUÉS del chequeo de fuentes: no cuenta como la fuente que la generación exige. "" si no hay nada que decir. */
  if (bc.client.kind !== "PROSPECTO" || leerFicha(bc.client.ficha).confirmadaAt) {
    const memoria = await memoriaDeLaCuenta(bc.clientId, { lector: "business-case" });
    if (memoria.texto) {
      preamble.push(
        `# Lo que ya se sabe de esta empresa\nPara no contradecir lo que ya se sabe ni repreguntarlo: nada de acá es una ` +
          `fuente de lo que dijo el cliente en esta venta, ni agranda lo que se propone.\n\n${memoria.texto}`,
      );
    }
  }
  // La sección "Qué se implementa" lleva una columna por CADA Hub, no solo por los
  // vendidos: lo vendido arranca encendido y el resto queda para que el cliente explore
  // qué más hay. Por eso el agente necesita saber las DOS cosas — cuáles son todos y
  // cuáles se vendieron — y escribirlos con voz distinta.
  preamble.push(
    `# Los Hubs de HubSpot\nTodos: ${tagLabels([...HUBSPOT_HUB_SLUGS]).join(" · ")}.\n` +
      (hubSlugs.length
        ? `VENDIDOS en esta propuesta: ${tagLabels(hubSlugs).join(" · ")}. Los demás NO se vendieron.\n` +
          `La sección "Qué se implementa" lleva una columna por CADA Hub de la lista completa, en ese ` +
          `orden pero con los VENDIDOS primero. Los vendidos se escriben como lo que se va a ` +
          `implementar; los NO vendidos, como lo que ese Hub sumaría — el cliente los ve marcados ` +
          `"No incluido", así que NUNCA los presentes como parte del alcance ni les pongas precio.`
        : `La propuesta no declara qué Hubs se vendieron. Escribe igual una columna por cada uno, ` +
          `todas en el mismo tono, y no afirmes que alguno está incluido.`),
  );
  {
    // El conocimiento por Hub es material GENÉRICO de Smarteam: el valor está en que el
    // agente lo aterrice, no en que lo copie. Y si no hay nada publicado se DICE, en vez
    // de dejar que el modelo llene el hueco con lo que le suene (mismo criterio que el
    // gate de Breeze en lib/canvas/implementacion-generate.ts).
    if (conocimientoHubs.count > 0) {
      preamble.push(
        `# Qué hace cada Hub (base de conocimiento de Smarteam)\n` +
          `Material de referencia INTERNO y genérico. NO lo copies: traducí cada capacidad al ` +
          `negocio de esta industria y a lo que el cliente dijo en las fuentes. Si una capacidad ` +
          `no se puede respaldar con el contexto, no la escribas — una propuesta con promesas que ` +
          `nadie pidió se cae en la primera reunión.\n\n${conocimientoHubs.text}`,
      );
    } else {
      preamble.push(
        `# Sin base de conocimiento de Hubs\nNo hay documentos publicados sobre los Hubs. ` +
          `Derivá lo que se implementa SOLO de las fuentes del prospecto; no enumeres capacidades ` +
          `de HubSpot de memoria.`,
      );
    }
  }
  if (selectedUseCases.length) {
    preamble.push(
      `# Casos de uso seleccionados por el vendedor (catálogo Smarteam)\nEl vendedor marcó estos casos de uso para incluir en la propuesta. Tenelos en cuenta al redactar (mencionalos donde aporten, NO inventes otros casos de uso del catálogo NI alteres sus precios — la sección de casos de uso se arma aparte con los datos exactos):\n${selectedUseCases
        .map((u) => `- ${u.title}${u.price ? ` — ${u.price}` : ""}\n  ${u.description}`)
        .join("\n")}`,
    );
  }
  const deLosCasos = preambuloDeCasos(seccionDeCasos.origen, seccionDeCasos.items);
  if (deLosCasos) preamble.push(deLosCasos);
  /* PRECIO (nuestro, prohibido) vs IMPACTO (del cliente, es el argumento). El texto y su
     historia viven en lib/business-cases/money-brief.ts — un route.ts no puede exportarlo
     y el arnés de validación necesita el MISMO string, no una copia. */
  /* UNA moneda en todo el documento (2026-12-02, DECISIONS «La propuesta toma los casos aceptados…»): la de la Inversión,
     que la elige Ventas. El impacto y el ROI van en ella; sin tipo de cambio, una cifra en otra moneda no se convierte. */
  {
    const invPrevia = await prisma.canvasBlock
      .findFirst({
        where: { section: { key: INVERSION_SECTION_KEY, canvas: { businessCaseId: id, isActive: true } } },
        orderBy: { order: "asc" },
        select: { data: true },
      })
      .catch(() => null);
    const datosPrevios = (invPrevia?.data ?? null) as InversionData | null;
    const moneda = monedaDeLaPropuesta(datosPrevios);
    const tdc = moneda === "USD" ? null : leerTipoDeCambio(datosPrevios?.tipoDeCambio);
    preamble.push(
      `# La moneda de esta propuesta: ${moneda}\nTodo monto de IMPACTO que escribas (dolores, antes y después, ROI) va en ${moneda}, ` +
        `con su código o su símbolo: el cliente lee una sola moneda en todo el documento.` +
        (moneda === "USD"
          ? ` Si una cifra de las fuentes está en otra moneda, no la conviertas: escríbela sin el monto (en porcentaje o en unidades).`
          : tdc
            ? ` Si una cifra de las fuentes está en dólares, conviértela con 1 USD = ${tdc.toLocaleString("en-US")} ${moneda} y di que es aproximada, sin escribir el tipo de cambio: es un dato interno.`
            : ` Si una cifra de las fuentes está en otra moneda, no la conviertas: escríbela sin el monto (en porcentaje o en unidades).`),
    );
  }
  preamble.push(escalaPropuesta.texto);
  preamble.push(MONEY_RULE_BRIEF);
  const contextForAgent = preamble.length ? `${preamble.join("\n\n")}\n\n---\n\n${context}` : context;

  // Guard anti-doble-generación: si ya hay una corrida en curso para este BC (otra
  // pestaña, retry de red), no arrancamos otra — evita dos casos con la misma versión.
  // Ventana acotada (para que una corrida colgada no bloquee para siempre) y DERIVADA
  // del template: website genera 12k tokens (~4-6 min) → 5 min quedaba corto y un
  // retry del vendedor durante una corrida lenta pasaba el guard. Nota: el SDK exige
  // streaming si estima >10 min de salida — cualquier bump futuro de maxTokens choca ahí.
  const guardMinutes = (templateById(resolved.templateId).maxTokens ?? 8000) > 8000 ? 10 : 5;
  const inFlight = await prisma.agentRun.findFirst({
    where: {
      businessCaseId: id,
      agentSlug: "business-case",
      status: "RUNNING",
      createdAt: { gt: new Date(Date.now() - guardMinutes * 60 * 1000) },
    },
    select: { id: true },
  });
  if (inFlight) {
    return NextResponse.json(
      { error: "Ya hay una generación en curso para este caso. Espera a que termine." },
      { status: 409 },
    );
  }

  const run = await prisma.agentRun.create({
    data: {
      clientId: bc.clientId,
      businessCaseId: id,
      status: "RUNNING",
      agentSlug: "business-case",
      stepLabel: "Generación",
      currentPhase: "Leyendo el contexto…",
      triggeredByEmail: await triggeredByEmail(),
    },
    select: { id: true },
  });
  // Fase visible para el polling del workspace (F5.2) — fire-and-forget: si el
  // update de fase falla, la generación sigue (es solo feedback).
  const setPhase = (phase: string) =>
    prisma.agentRun.update({ where: { id: run.id }, data: { currentPhase: phase } }).catch(() => {});

  /**
   * ── EL TRABAJO PESADO, FUERA DEL REQUEST (2026-08-21) ──────────────────────
   *
   * Esto tardaba 61 s en la mediana y 81 s en el p90 —24 de 40 corridas cruzaban el minuto—
   * colgado de un POST SÍNCRONO. Ninguna cadena navegador→proxy sostiene eso: 60 s es el
   * `proxy_read_timeout` por defecto de nginx y 100 s el tope de origen de Cloudflare. El
   * servidor terminaba siempre (cero corridas RUNNING colgadas en la base) pero la respuesta
   * se perdía en el camino, y Ventas veía el spinner eterno del "queda cargando y no la
   * genera" — con la propuesta YA generada del otro lado.
   *
   * Mismo patrón que `app/api/clients/[id]/analyze/route.ts`, donde este error ya se pagó una
   * vez: el `AgentRun` ES el estado, el POST solo lo arranca, y el cliente lo sigue por el GET
   * de status. El contenedor es un server largo (no serverless), así que el trabajo detached
   * sobrevive a que el navegador se vaya — que es justamente el punto.
   *
   * ⛔ No se arregla optimizando el prompt: 61 s es lo que tarda generar una propuesta.
   */
  const trabajo = async (): Promise<{ canvasId: string; version: number }> => {
    // Guía efectiva por sección: el override del CSE en la Plantilla gana; si no, el
    // agente cae al brief por defecto de la config (BC_DEF_BY_KEY.brief).
    const briefsByKey = briefsByKeyFrom(template?.sections);

    // Carry-forward desde el canvas ACTIVO previo — el v0 (Plantilla) INCLUIDO: en el
    // primer "Generar" el activo ES la Plantilla, y una portada subida ahí debe
    // heredarse al caso. Se lee ANTES de que la transacción lo desactive:
    //  (a) keys NO-schema por sección (brands, coverImageUrl, buttonUrl) —
    //      coerceToSchema las descarta → sin esto se pierden al (re)generar;
    //  (b) decisiones hidden EXPLÍCITAS — si el CSE mostró una sección defaultHidden,
    //      el caso nuevo no debe volver a esconderla.
    const prevCanvas = await prisma.projectCanvas.findFirst({
      where: { businessCaseId: id, isActive: true },
      select: { sections: true },
    });
    const prevHiddenByKey: Record<string, boolean> = {};
    for (const e of parseSectionEntries(prevCanvas?.sections)) {
      if (typeof e.hidden === "boolean") prevHiddenByKey[e.key] = e.hidden;
    }

    // Las secciones que quedarán OCULTAS en el caso nuevo NO se generan (tokens y
    // latencia por contenido que el cliente no ve). Al mostrarlas y regenerar, entran.
    const skipKeys = new Set(
      templateById(resolved.templateId)
        .sections.filter((d) => (prevHiddenByKey[d.key] ?? d.defaultHidden) === true)
        .map((d) => d.key),
    );

    /* «Sin Escala» también saltea la sección de la Escala, pero NO entra a `skipKeys`: ese set
       además ARRASTRA lo de la versión anterior (carry-forward b, más abajo), y un trato que se
       pasó a «Sin Escala» no puede heredar el estimado de cuando la tenía. Así nace vacía. */
    const skipDeLaGeneracion =
      escalaPropuesta.usa && !posicionDeLaExploracion ? skipKeys : new Set([...skipKeys, SECCION_DE_ESCALA.propuesta]);

    await setPhase("Generando las secciones con IA…");
    const gen = await withTimeout(
      generateCanvasSections(contextForAgent, briefsByKey, resolved.templateId, skipDeLaGeneracion), // LLM, FUERA de la tx
      GEN_TIMEOUT_MS,
      "La generación con IA superó los 3 minutos — reintentá.",
    );
    await setPhase("Guardando el caso…");
    const generated = gen.sections;

    // Carry-forward (a): keys NO-schema de CADA sección — coerceToSchema las descarta
    // al generar → sin esto se pierden al regenerar la portada del hero (coverImageUrl),
    // la brand-row (brands) y la URL del botón del CTA (buttonUrl), todas configuradas
    // por el CSE, no por el agente. Incluye el v0 (primer Generar: activo = Plantilla).
    const prevBlocks = await prisma.canvasSection.findMany({
      where: { canvas: { businessCaseId: id, isActive: true } },
      orderBy: { order: "asc" }, // el ORDEN previo (drag & drop) también se hereda
      select: {
        key: true,
        // Solo las personalizadas usan estos tres (ver `customSections` más abajo).
        label: true,
        titleOverride: true,
        eyebrowOverride: true,
        blocks: { orderBy: { order: "asc" }, take: 1, select: { data: true } },
      },
    });
    const prevDataByKey = new Map(prevBlocks.map((s) => [s.key, s.blocks[0]?.data]));
    const defsByKey = templateDefsByKey(resolved.templateId);
    // Shapes v1 de secciones migradas (ver components/landing/types.ts) — NUNCA se
    // cargan hacia adelante junto con el resto de keys no-schema: si el campo nuevo
    // viene vacío en esta corrida (el LLM no lo llenó; el schema no valida "required"),
    // el fallback legacy de los componentes "resucitaría" contenido viejo en vez de
    // mostrar la sección tal como el agente la generó esta vez.
    // Las 4 últimas son los campos de la versión v1 de `solucion`. Sin excluirlas, una
    // regeneración las arrastra como keys no-schema y `esSolucionLegacy` prendería la
    // rama vieja sobre una generación NUEVA — texto de hace meses tapando las columnas.
    // Las 2 últimas son el shape v1 de `partner`: las cifras pasaron a ser constantes
    // (lib/landing/partner-band.ts) y el equipo asignado se retiró de la sección, así que
    // arrastrarlas solo mantendría viva —y no-blank— una sección con datos que nadie pinta.
    const LEGACY_CARRY_EXCLUDE = new Set([
      "nodos", "flujos", "porQuePlataforma", "bloques",
      "hubs", "integraciones", "casosDeUso", "usuarios",
      "experiencia", "equipo",
    ]);
    for (const gs of generated) {
      const prev = prevDataByKey.get(gs.key);
      const def = defsByKey[gs.key];
      if (!def || !prev || typeof prev !== "object" || Array.isArray(prev)) continue;
      const schemaKeys = new Set(
        Object.keys((def.schema as { properties?: Record<string, unknown> }).properties ?? {}),
      );
      const merged = { ...(gs.data as Record<string, unknown>) };
      for (const k of Object.keys(prev as Record<string, unknown>)) {
        if (!schemaKeys.has(k) && !LEGACY_CARRY_EXCLUDE.has(k)) merged[k] = (prev as Record<string, unknown>)[k];
      }
      gs.data = merged;
    }
    /* Carry-forward (b): secciones que el canvas nuevo NO va a recibir de nadie.
       `createBusinessCaseCanvas` siembra el `empty` en cada sección, y abajo solo se
       escriben las keys de `generated` — así que toda sección que el agente no generó
       nace EN BLANCO salvo que se la arrastre acá. Son dos familias:

        · las OCULTAS (`skipKeys`): no se regeneran para ahorrar tokens y latencia, pero
          "ocultar" no es "borrar" — sin esto el CSE perdía el contenido al volver a
          mostrarlas.
        · las CURADAS (`agentGenerated:false`): las escribe una persona a mano, así que
          el agente NUNCA las va a devolver. `casos_de_uso` es la excepción porque el
          propio generate la reescribe determinísticamente desde el catálogo unas líneas
          más abajo. ⚠ Sin esta rama, marcar una sección como curada hace que cada
          "Generar" BORRE lo que se escribió a mano.

       Se cargan tal cual (mismo objeto, sin pasar por el merge de arriba — no hay campo
       "nuevo" que resucitar contra, es el mismo dato de siempre). */
    const curadas = Object.values(defsByKey)
      .filter((d) => d.agentGenerated === false && d.key !== USE_CASES_SECTION_KEY)
      .map((d) => d.key);
    for (const key of new Set([...skipKeys, ...curadas])) {
      if (generated.some((g) => g.key === key)) continue;
      const prev = prevDataByKey.get(key);
      if (prev != null) generated.push({ key, data: prev });
    }
    /* Lo que es COMPROMISO en la propuesta de un servicio recurrente (cómo opera, el ciclo y el nivel de servicio) lo
       escribe Nexus desde el catálogo, nunca el agente — y solo cuando la sección está vacía: lo que Ventas ajustó para
       este cliente viajó arriba por el carry-forward de las curadas y no se pisa. */
    if (servicioRecurrente) {
      const delCatalogo = seccionesDelServicio(servicioRecurrente);
      for (const key of KEYS_DEL_CATALOGO) {
        if (!defsByKey[key] || skipKeys.has(key)) continue;
        const ya = generated.find((g) => g.key === key);
        if (ya && !isBlank(ya.data)) continue;
        if (ya) ya.data = delCatalogo[key];
        else generated.push({ key, data: delCatalogo[key] });
      }
    }
    // Idioma de ESTA corrida (`__lang`, key no-schema del hero): SIEMPRE se re-escribe
    // — nunca por carry-forward, que arrastraría el idioma de la versión anterior.
    const heroGen = generated.find((g) => g.key === "hero");
    if (heroGen && heroGen.data && typeof heroGen.data === "object") {
      const heroData = heroGen.data as Record<string, unknown>;
      if (gen.lang) heroData.__lang = gen.lang;
      else delete heroData.__lang;
    }

    // Qué Hubs quedan ENCENDIDOS en "Qué se implementa" (`activos`, key no-schema). Sale
    // de los TAGS y se re-escribe en cada generación COMPLETA, igual que `__lang`: los
    // tags son la declaración del vendedor de qué se vendió, así que agregar uno y
    // regenerar tiene que encenderlo. El ajuste fino con las píldoras del editor sí
    // sobrevive a la regeneración POR SECCIÓN (ahí manda `preserveNonSchemaKeys`).
    // Sin tags no se siembra: ausente = todas encendidas, que es la degradación honesta
    // — no sabemos qué se vendió, así que no apagamos nada.
    if (hubSlugs.length) {
      const solucionGen = generated.find((g) => g.key === "solucion");
      if (solucionGen && solucionGen.data && typeof solucionGen.data === "object") {
        (solucionGen.data as Record<string, unknown>).activos = hubSlugs;
      }
    }

    /* Una LÍNEA DE LICENCIA por Hub vendido en la sección de Inversión: lo que la propuesta
       dice que implementa arriba es lo que tiene que cobrar abajo, una línea por Hub y con su
       ícono. Determinística como `casos_de_uso`, JAMÁS del agente (`agentGenerated:false` + el
       preámbulo le prohíbe escribir precios). Nace SIN MONTO: sembrar no puede inventar un
       precio, y una línea sin monto es inerte para la aritmética.

       LA FUENTE ES `activos`, NO LOS TAGS. Medido contra la base: ninguna propuesta de HubSpot
       tiene tags de Hub, y la única que declara los suyos los declara en `activos`, puestos con
       las píldoras del editor. Va DESPUÉS del bloque de arriba a propósito: cuando hay tags,
       `activos` acaba de re-sembrarse desde ellos ⇒ las dos secciones dicen lo mismo; cuando no
       hay, manda la curaduría del vendedor. El fallback a `hubSlugs` cubre el único borde que
       queda (primer Generar con `solucion` oculta y sin canvas previo).

       Gateado por la existencia de `solucion` en el TEMPLATE: `website_v1` no la declara, así
       que las propuestas de sitio web publicadas no estrenan un grupo de licencias que su
       cliente nunca vio. Y si la sección de Inversión está OCULTA tampoco se siembra: nadie
       pidió contenido para algo que esta propuesta no muestra. */
    if (defsByKey[SOLUCION_SECTION_KEY] && !skipKeys.has(INVERSION_SECTION_KEY)) {
      const solucionData =
        generated.find((g) => g.key === SOLUCION_SECTION_KEY)?.data ??
        prevDataByKey.get(SOLUCION_SECTION_KEY);
      const vendidos = hubsVendidosDe(solucionData);
      const fuente: readonly string[] = vendidos.length ? vendidos : hubSlugs;
      const invGen = generated.find((g) => g.key === INVERSION_SECTION_KEY);
      const base =
        invGen?.data ?? prevDataByKey.get(INVERSION_SECTION_KEY) ?? defsByKey[INVERSION_SECTION_KEY]?.empty;
      if (base && typeof base === "object" && !Array.isArray(base)) {
        const next = sembrarLicenciasIniciales(base as InversionData, fuente);
        if (next !== base) {
          if (invGen) invGen.data = next;
          else generated.push({ key: INVERSION_SECTION_KEY, data: next });
        }
      }
    }

    /* Los casos ACEPTADOS en la preventa (2026-12-02, lib/business-cases/casos-a-la-propuesta.ts): cada fila con su
       `casoId` y la huella de su fuente (así el editor sabe qué cambia después), y —solo si la Inversión no tiene líneas de
       servicios— una línea por caso con su precio mínimo, más la del arranque. Con líneas escritas no se toca nada: el
       editor ofrece «Enviar a la propuesta». El «Por qué» para el cliente lo escribe ese botón (corre un agente aparte);
       acá se conserva el de la versión anterior mientras la fuente del caso no haya cambiado. */
    let itemsDeCasos: unknown[] = seccionDeCasos.items;
    const fuentes = seccionDeCasos.origen === "preventa" ? (exploracion?.fuentes ?? []) : [];
    if (fuentes.length) {
      const reparto = repartirLasHoras(fuentes, bibliotecaPorId());
      const previos = prevDataByKey.get(USE_CASES_SECTION_KEY) as { items?: unknown } | null | undefined;
      const anteriores = (Array.isArray(previos?.items) ? previos.items : []) as FilaDeCaso[];
      itemsDeCasos = filasDeLosCasos(fuentes, reparto.porCaso, undefined, anteriores, gen.lang?.toLowerCase().startsWith("en") ? "en" : "es");
      if (defsByKey[INVERSION_SECTION_KEY] && !skipKeys.has(INVERSION_SECTION_KEY)) {
        const invGen = generated.find((g) => g.key === INVERSION_SECTION_KEY);
        const base = (invGen?.data ?? prevDataByKey.get(INVERSION_SECTION_KEY) ?? defsByKey[INVERSION_SECTION_KEY]?.empty) as InversionData | null;
        const conLineas = (base?.lineas ?? []).some(
          (l) => !!(l?.concepto ?? "").trim() || !!(l?.monto ?? "").trim() || !!(l?.precioUnitario ?? "").trim() || !!l?.caso,
        );
        if (base && typeof base === "object" && !esInversionLegacy(base) && !conLineas) {
          const moneda = monedaDeLaPropuesta(base);
          const precios = preciosDeLosCasos(fuentes, reparto, {
            usdPorHora: tarifaDe(bc.client.segmento).usdPorHora,
            moneda,
            tipoDeCambio: moneda === "USD" ? null : leerTipoDeCambio(base.tipoDeCambio),
            lang: gen.lang?.toLowerCase().startsWith("en") ? "en" : "es",
          });
          const next = lineasConLosCasos(base, precios).inversion;
          if (invGen) invGen.data = next;
          else generated.push({ key: INVERSION_SECTION_KEY, data: next });
        }
      }
    }

    /* La posición en la Escala de una propuesta que nació de una exploración: desde su chequeo, en
       el idioma de esta corrida. Si la sección está oculta, manda lo oculto (se arrastra lo anterior). */
    if (posicionDeLaExploracion && !skipKeys.has(SECCION_DE_ESCALA.propuesta)) {
      const i = generated.findIndex((g) => g.key === SECCION_DE_ESCALA.propuesta);
      if (i >= 0) generated.splice(i, 1);
      generated.push({ key: SECCION_DE_ESCALA.propuesta, data: posicionDeLaExploracion.posicion(gen.lang) });
      // La IA no la escribió, así que tampoco tradujo sus títulos: en inglés van acá.
      if (gen.lang?.toLowerCase().startsWith("en")) {
        gen.titleOverrides[SECCION_DE_ESCALA.propuesta] ??= TITULOS_DE_LA_SECCION_EN.titulo;
        gen.eyebrowOverrides[SECCION_DE_ESCALA.propuesta] ??= TITULOS_DE_LA_SECCION_EN.antetitulo;
      }
    }

    // Cada "Generar" crea un CASO NUEVO (v1, v2, …). La Plantilla (v0) nunca se llena.
    const last = await prisma.projectCanvas.aggregate({
      where: { businessCaseId: id },
      _max: { version: true },
    });
    const version = (last._max.version ?? 0) + 1;

    // Atómico: crear el caso (+ desactivar el previo) y llenar los bloques con el data
    // generado, YA ACEPTADO (CONFIRMED), TODO o NADA. Si algo falla, no queda un caso
    // vacío activo ni se desactiva el caso bueno anterior.
    const canvasId = await prisma.$transaction(async (tx) => {
      const cid = await createBusinessCaseCanvas(id, version, tx, resolved.templateId, {
        caseType: resolved.caseType,
        caseSubtype: resolved.caseSubtype,
        hiddenByKey: prevHiddenByKey,
        orderedKeys: prevBlocks.map((s) => s.key),
        // Las secciones personalizadas no están en el template: si no viajan acá, el
        // canvas nuevo nace sin ellas y el vendedor pierde su HTML al regenerar.
        customSections: prevBlocks
          .filter((s) => esCustomKey(s.key))
          .map((s) => ({
            key: s.key,
            label: s.label,
            titleOverride: s.titleOverride,
            eyebrowOverride: s.eyebrowOverride,
            data: s.blocks[0]?.data,
          })),
      });
      // Idioma de esta corrida: fuente de verdad persistente en el caso — no atada
      // al hero (que puede perder `__lang` en una edición manual o regeneración parcial).
      await tx.businessCase.update({ where: { id }, data: { language: gen.lang || "es" } });

      const sections = await tx.canvasSection.findMany({
        where: { canvasId: cid },
        select: { id: true, key: true, blocks: { select: { id: true }, orderBy: { order: "asc" }, take: 1 } },
      });
      const sectionByKey = new Map(sections.map((s) => [s.key, s]));
      const writeSection = async (key: string, data: Prisma.InputJsonValue) => {
        const section = sectionByKey.get(key);
        if (!section) return;
        const blockId = section.blocks[0]?.id;
        if (blockId) {
          await tx.canvasBlock.update({
            where: { id: blockId },
            data: { data, content: null, source: "AGENT", status: "CONFIRMED", agentRunId: run.id },
          });
        } else {
          await tx.canvasBlock.create({
            data: { sectionId: section.id, blockType: "CARD", content: null, data, order: 0, source: "AGENT", status: "CONFIRMED", agentRunId: run.id },
          });
        }
      };
      for (const gs of generated) {
        await writeSection(gs.key, gs.data as Prisma.InputJsonValue);
      }
      // Sección `casos_de_uso` (agentGenerated:false): SIEMPRE determinística — con
      // seleccionados escribe los datos EXACTOS del catálogo; sin seleccionados,
      // {items:[]} explícito (blank → invisible). Cinturón y tiradores contra
      // cualquier fuga del LLM: nunca queda contenido generado en esta sección.
      await writeSection(
        USE_CASES_SECTION_KEY,
        // Lo del checklist sale igual que antes (título, detalle y precio exactos); se le suma lo de la preventa o lo sugerido.
        { items: itemsDeCasos } as unknown as Prisma.InputJsonValue,
      );
      // Idioma ≠ español: el agente tradujo los títulos/eyebrows de sección →
      // se aplican como overrides de cara al cliente (editables después como siempre).
      const overrideKeys = new Set([
        ...Object.keys(gen.titleOverrides),
        ...Object.keys(gen.eyebrowOverrides),
      ]);
      for (const key of overrideKeys) {
        await tx.canvasSection.updateMany({
          where: { canvasId: cid, key },
          data: {
            ...(gen.titleOverrides[key] ? { titleOverride: gen.titleOverrides[key] } : {}),
            ...(gen.eyebrowOverrides[key] ? { eyebrowOverride: gen.eyebrowOverrides[key] } : {}),
          },
        });
      }
      return cid;
    });

    return { canvasId, version };
  };

  /* El resultado viaja por el `output` de la corrida y NO por la respuesta: el cliente ya no
     está esperando cuando esto termina. Es la única pieza nueva del cambio — sin ella el
     workspace no sabría qué caso de uso abrir. Lo lee el GET de status. */
  void (async () => {
    try {
      const hecho = await trabajo();
      // El historial de versiones (21 nov): la propuesta recién escrita por la IA. Nunca lanza.
      await guardarVersionDeLaIA(hecho.canvasId, guard.user.email ?? null);
      await prisma.agentRun.update({
        where: { id: run.id },
        data: { status: "DONE", output: JSON.stringify(hecho) },
      });
    } catch (e) {
      const message = e instanceof Error ? e.message : "error desconocido";
      /* `.catch(() => {})`: si hasta el marcado del error falla (base caída), no hay a quién
         tirarle la excepción — este bloque ya no cuelga de ningún request. Sin esto sería un
         unhandled rejection capaz de voltear el proceso entero. */
      await prisma.agentRun
        .update({ where: { id: run.id }, data: { status: "ERROR", output: message } })
        .catch(() => {});
    }
  })();

  // 202: aceptado y en curso. El cliente sigue la corrida por el GET de status.
  return NextResponse.json({ runId: run.id, status: "RUNNING" }, { status: 202 });
}
