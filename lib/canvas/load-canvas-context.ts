/**
 * lib/canvas/load-canvas-context.ts
 *
 * Serializa un canvas de proyecto (CanvasSection + CanvasBlock) a texto markdown
 * para inyectarlo como CONTEXTO en el prompt de un agente. Mismo espíritu que el
 * `projectCanvasText` de analyze/route.ts (que serializa ClientContextCard), pero
 * sobre CanvasBlock — el primer consumidor es el agente de Kickoff, que lee los
 * bloques CONFIRMED del canvas "Handoff".
 *
 * También expone loadTimelineContext: serializa ProjectTimeline + TimelinePhase a
 * texto de solo-lectura (el agente NO regenera el cronograma; la plantilla lo pinta
 * directo desde ProjectTimeline).
 *
 * Y loadPriorRelationshipContext, que desde la Fase 10 (2026-08-17) también lee la
 * Entrega PUBLICADA del proyecto anterior del mismo cliente — «qué logramos antes».
 */
import { prisma } from "@/lib/db/prisma";
import { extractFingerprint } from "@/lib/timeline/particularidad-identity";
import { canvasOf } from "@/lib/pieces/canvas-query";
import { hiddenKeysFrom, SECCIONES_SOLO_INTERNAS } from "@/lib/business-cases/section-briefs";
import { textoDeLaGuia } from "@/lib/guia-exploracion/contexto";
import { SENTINEL_SERVICE_TYPE } from "@/lib/projects/kind";
import { resolverDuenioDelHandoff } from "@/lib/handoff/duenio";
import { esSugerenciaPendiente } from "@/lib/handoff/congelado";
import { esCerrada } from "@/lib/timeline/particularidad-state";
import { renderCronogramaParaAgentes } from "@/lib/contexto/cronograma-para-agentes";
import { admiteCopias } from "@/lib/artefactos/tipos";
import { artefactosDelTipo, copiasDelTipo, type ArtefactoLeido } from "@/lib/artefactos/lectores-server";
import { loadCanvasesConContenido } from "@/lib/pieces/piece-content";
import { ordenParaLosAgentes, textoDeVariasCopias } from "@/lib/artefactos/lectores";

/**
 * Las secciones de la Entrega que sirven de REFERENCIA para el próximo proyecto del mismo
 * cliente. Deliberadamente NO están: `portada` (logos, nada que decir), `cumplimiento` e
 * `impacto` (números — de otro proyecto, sin vetar para este contexto), `pendientes` (abierto
 * de ADENTRO, no historia para afuera) ni `cierre` (CTA). Quedan las cuatro que son prosa sobre
 * qué se hizo y qué sigue — la munición de cross-selling que el plan pidió, ya escrita.
 */
export const ENTREGA_PREVIA_KEYS = ["resumen", "alcance", "logros", "continuidad", "recomendaciones"] as const;

/** El bloque «qué se entregó antes», con la procedencia ADENTRO del texto — mismo criterio que
 *  `loadHandoffDelHermanoMayorContext` más abajo: un caller que interpolara solo el contenido y
 *  dejara caer el nombre del proyecto perdería la referencia sin que nada falle. */
export function formatEntregaPreviaBlock(nombreProyecto: string, texto: string): string {
  return (
    `=== QUÉ SE ENTREGÓ ANTES: «${nombreProyecto}» (Entrega publicada al cliente) ===\n` +
    `No lo repitas literal: usalo para no proponer de nuevo algo ya hecho ni contradecirlo.\n` +
    texto
  );
}

interface BlockLite {
  blockType: string;
  content: string | null;
  data: unknown;
  status: string;
}

/* OJO: acá NO va `status: "active"` — el contexto de los agentes incluye a propósito los
   proyectos ya terminados del cliente. Por eso se compone a mano con el átomo del sentinel en
   vez de usar `proyectoClasificableWhere`, que sí exige activo (deuda declarada y contada en
   scope-coverage.test.ts — tope 1: se define UNA vez, a nivel de módulo, y las queries de
   `loadPriorRelationshipContext` y `loadCiclosAnterioresContext` la REUSAN, nunca la vuelven a
   escribir). */
// `esPrueba: false`: un proyecto de prueba (2026-10-11) no es historia del cliente.
const noEsSentinel = { OR: [{ serviceType: null }, { serviceType: { not: SENTINEL_SERVICE_TYPE } }], esPrueba: false };

/**
 * Marco breve de la relación PREVIA del cliente con Smarteam (proyectos y handoffs
 * anteriores al actual), listo para inyectar como contexto en el prompt de un agente.
 * Devuelve "" si no hay historia.
 *
 * Vive acá —junto a los otros serializadores de contexto— porque lo consumen DOS
 * agentes: el de Handoff (que lo tenía inline en analyze/route.ts) y el de Exploración.
 * Budget chico (~2.5k chars) y aditivo: da conciencia de la historia sin diluir las
 * fuentes principales.
 *
 * ── ⭐ Fase 10, «qué logramos antes» ─────────────────────────────────────────
 * El canvas de Entrega se escribe, se publica, y hasta acá ningún otro documento lo volvía a
 * leer. Es cañería, sin dato nuevo: se suma acá el más reciente PUBLICADO del cliente (nunca un
 * borrador — un número o una promesa sin confirmar de OTRO proyecto es la misma clase de error
 * que el resto del repo ya evita con «el agente propone, el humano confirma»), filtrado a las
 * secciones de `ENTREGA_PREVIA_KEYS`. Presupuesto propio (~2k chars), separado del de arriba.
 */
export async function loadPriorRelationshipContext(
  clientId: string,
  excludeProjectId?: string | null,
): Promise<string> {
  const excluirActual = excludeProjectId ? { id: { not: excludeProjectId } } : {};
  const [priorProjects, priorHandoffs, entregaPrevia] = await Promise.all([
    prisma.project.findMany({
      where: { clientId, ...noEsSentinel, ...excluirActual },
      orderBy: { createdAt: "desc" },
      take: 10,
      select: { name: true, status: true, serviceType: true, createdAt: true },
    }),
    prisma.handoff.findMany({
      where: { clientId, ...(excludeProjectId ? { projectId: { not: excludeProjectId } } : {}) },
      orderBy: { createdAt: "desc" },
      take: 10,
      select: { createdAt: true, hubspotDealId: true, project: { select: { name: true } } },
    }),
    // La Entrega PUBLICADA más reciente del cliente. `publishedSnapshotAt: { not: null }` es el
    // gate: sin él, un borrador con números sin vetar de OTRO proyecto podría filtrarse acá.
    prisma.projectCanvas.findFirst({
      where: {
        ...canvasOf("delivery"),
        publishedSnapshotAt: { not: null },
        project: { clientId, ...noEsSentinel, ...excluirActual },
      },
      orderBy: { publishedSnapshotAt: "desc" },
      select: { projectId: true, project: { select: { name: true } } },
    }),
  ]);
  if (priorProjects.length === 0 && priorHandoffs.length === 0) return "";

  const projLines = priorProjects.map(
    (p) => `- ${p.name}${p.serviceType ? ` (${p.serviceType})` : ""} · ${p.status} · ${p.createdAt.toISOString().slice(0, 10)}`,
  );
  const hoLines = priorHandoffs.map(
    (h) => `- ${h.project.name} · ${h.createdAt.toISOString().slice(0, 10)}${h.hubspotDealId ? ` · deal ${h.hubspotDealId}` : ""}`,
  );
  const cabecera = [
    "=== RELACIÓN PREVIA DEL CLIENTE CON SMARTEAM (contexto — no lo repitas literal) ===",
    "Este puede NO ser el primer proyecto del cliente. Usalo solo para no contradecir la historia previa ni duplicar lo ya entregado; el foco de tu análisis sigue siendo el deal ancla y las sesiones de ventas.",
    priorProjects.length ? `Proyectos previos (${priorProjects.length}):\n${projLines.join("\n")}` : "",
    priorHandoffs.length ? `Handoffs previos (${priorHandoffs.length}):\n${hoLines.join("\n")}` : "",
  ]
    .filter(Boolean)
    .join("\n")
    .slice(0, 2500);

  // onlyConfirmed:true — igual criterio que TODO el resto de este archivo: un borrador sin
  // revisar no cruza a otro proyecto solo porque el snapshot que lo habilitó ya se publicó.
  const entregaTexto = entregaPrevia?.projectId
    ? await loadCanvasContext(entregaPrevia.projectId, "delivery", {
        onlyConfirmed: true,
        includeKeys: ENTREGA_PREVIA_KEYS,
      })
    : "";
  const bloqueEntrega =
    entregaTexto && entregaPrevia?.project
      ? formatEntregaPreviaBlock(entregaPrevia.project.name, entregaTexto.slice(0, 2000))
      : "";

  return [cabecera, bloqueEntrega].filter(Boolean).join("\n\n");
}

/**
 * Las secciones del HANDOFF de un ciclo anterior que se leen cuando ese ciclo no publicó su
 * Entrega. Deliberadamente cuatro: qué se propuso lograr, qué área cubrió, qué base técnica dejó y
 * qué quedó abierto. Quedan afuera las homónimas que el agente más tienta copiar (fechas,
 * stakeholders, dolor, motivación, expectativas, riesgos) y, sobre todo, `fuera_de_alcance`: es la
 * sección más interna del handoff y tiene un solo lector.
 */
export const CICLOS_ANTERIORES_HANDOFF_KEYS = [
  "resultados_cliente",
  "alcance_contratado",
  "desarrollo",
  "estado_en_flight",
] as const;

/** Topes del bloque de ciclos anteriores. El tope por documento se aplica ANTES que el total, así
 *  el ciclo más viejo no se lo come el más reciente. Mismo orden de magnitud que el hermano mayor. */
export const TOPES_CICLOS_ANTERIORES = { ciclos: 3, porEntrega: 2000, porHandoff: 1800, total: 6000 } as const;

/**
 * Los CICLOS ANTERIORES de un cliente con servicio RECURRENTE (2026-09-12, decisión de Elías).
 *
 * Un recurrente avanza por ciclos: se diagnostica, se planifica, se ejecuta y se aprende, y el ciclo
 * siguiente toma otra área con el mismo método. Para que los RESULTADOS del ciclo nuevo se apoyen en
 * lo ya hecho, se leen hasta 3 proyectos anteriores del cliente —del más reciente al más viejo— y de
 * cada uno UNA sola cosa:
 *   1. su ENTREGA PUBLICADA, si la tiene: la escribió y la publicó una persona;
 *   2. si no, su HANDOFF, filtrado a `CICLOS_ANTERIORES_HANDOFF_KEYS`. Un handoff no lo revisa
 *      nadie (sus bloques nacen confirmados), por eso es el respaldo y no la fuente.
 *
 * Vive en este archivo porque es el único sancionado por el candado del embudo para leer un
 * handoff ajeno —igual que `loadHandoffDelHermanoMayorContext`— y la procedencia (proyecto, qué
 * documento, de cuándo) viaja ADENTRO del texto.
 *
 * Devuelve "" si no hay ciclos con contenido: sin encabezado vacío, que gasta presupuesto y le
 * sugiere al modelo que le falta algo.
 */
export async function loadCiclosAnterioresContext(
  clientId: string,
  excludeProjectId?: string | null,
): Promise<string> {
  const candidatos = await prisma.project.findMany({
    where: { clientId, ...noEsSentinel, ...(excludeProjectId ? { id: { not: excludeProjectId } } : {}) },
    orderBy: { createdAt: "desc" },
    take: 6,
    select: { id: true, name: true, createdAt: true },
  });
  if (candidatos.length === 0) return "";

  const conEntregaPublicada = new Set(
    (
      await prisma.projectCanvas.findMany({
        where: {
          ...canvasOf("delivery"),
          publishedSnapshotAt: { not: null },
          projectId: { in: candidatos.map((c) => c.id) },
        },
        select: { projectId: true },
      })
    ).map((c) => c.projectId),
  );

  const bloques: string[] = [];
  let usado = 0;
  for (const p of candidatos) {
    if (bloques.length >= TOPES_CICLOS_ANTERIORES.ciclos) break;
    const esEntrega = conEntregaPublicada.has(p.id);
    const texto = esEntrega
      ? (await loadCanvasContext(p.id, "delivery", { onlyConfirmed: true, includeKeys: ENTREGA_PREVIA_KEYS })).slice(
          0,
          TOPES_CICLOS_ANTERIORES.porEntrega,
        )
      : (
          await loadCanvasContext(p.id, "handoff", {
            onlyConfirmed: false,
            includeKeys: CICLOS_ANTERIORES_HANDOFF_KEYS,
          })
        ).slice(0, TOPES_CICLOS_ANTERIORES.porHandoff);
    if (!texto) continue;
    const origen = esEntrega ? "Entrega publicada" : "handoff: ese proyecto no publicó su Entrega";
    const bloque = `--- Ciclo anterior: «${p.name}» (${origen}; proyecto del ${p.createdAt.toISOString().slice(0, 10)}) ---\n${texto}`;
    if (usado + bloque.length > TOPES_CICLOS_ANTERIORES.total) break;
    bloques.push(bloque);
    usado += bloque.length;
  }
  if (bloques.length === 0) return "";

  return (
    "=== CICLOS ANTERIORES DE ESTE CLIENTE (servicio recurrente) ===\n" +
    "Un servicio recurrente avanza por ciclos: se diagnostica, se planifica, se ejecuta y se aprende, y el " +
    "ciclo siguiente toma otra área con el mismo método. Lo que sigue es lo que dejaron los ciclos ANTERIORES " +
    "de este mismo cliente, del más reciente al más viejo. Usalo para UNA cosa: que los RESULTADOS de este " +
    "ciclo se apoyen en lo ya hecho y aprendido — qué área ya se cubrió, qué quedó abierto, sobre qué se " +
    "construye ahora. Si este ciclo repite los resultados del anterior, escribilo: es la señal de que el " +
    "servicio dejó de avanzar.\n" +
    "NO copies sus fechas, fases, stakeholders ni compromisos como propios: son de otro ciclo.\n" +
    bloques.join("\n\n") +
    "\n"
  );
}

/** El texto de un bloque de una FOTO publicada (no trae estado: lo publicado ya es lo confirmado). Lo usa el conector de
 *  Claude para leer lo publicado sin pasar por las lecturas del portal (lib/conector-claude/documentos-server.ts). */
export function textoDeUnBloque(b: { blockType: string; content: string | null; data: unknown }): string {
  return blockToText({ ...b, status: "CONFIRMED" });
}

function blockToText(b: BlockLite): string {
  const data = (b.data ?? {}) as Record<string, unknown>;
  switch (b.blockType) {
    case "HEADING":
      return `## ${(b.content ?? "").trim()}`.trim();
    case "TABLE": {
      const headers = Array.isArray(data.headers) ? (data.headers as string[]) : [];
      const rows = Array.isArray(data.rows) ? (data.rows as string[][]) : [];
      if (!headers.length && !rows.length) return (b.content ?? "").trim();
      const lines: string[] = [];
      if (headers.length) lines.push(headers.join(" | "));
      for (const r of rows) lines.push((r ?? []).join(" | "));
      return lines.join("\n");
    }
    case "METRIC": {
      const label = typeof data.label === "string" ? data.label : "";
      const value = typeof data.value === "string" ? data.value : "";
      const comparison = typeof data.comparison === "string" ? data.comparison : "";
      const main = label && value ? `${label}: ${value}` : (b.content ?? "");
      return [main, comparison].filter(Boolean).join(" ").trim();
    }
    case "CALLOUT": {
      const title = typeof data.title === "string" ? data.title : "";
      return [title, b.content ?? ""].filter(Boolean).join(": ").trim();
    }
    case "FLOWCHART":
      return "(diagrama de flujo)";
    case "CHART":
      return "(gráfico)";
    case "IMAGE":
      return "(imagen)";
    default: // TEXT, CARD
      // Los canvas TIPADOS (kickoff/exploración/diagnóstico/…) guardan su contenido en
      // `data` con `content: null`. Sin este fallback, un agente que lea uno de esos
      // canvas (Planificación leyendo el Diagnóstico) lo vería VACÍO — sin error, solo
      // silencio. Aditivo: los bloques con `content` poblado siguen saliendo igual.
      return (b.content ?? "").trim() || flattenCardData(data);
  }
}

/**
 * Claves técnicas que NO son contenido del documento. Espeja `SKIP_KEYS` de
 * `lib/canvas/print-vocab.ts` (el vocabulario del PDF): las dos listas persiguen lo mismo
 * —sacar del texto lo que no es contenido— y por eso conviene mirarlas juntas al agregar
 * una, aunque los destinos difieran (un prompt acá, papel allá).
 */
const SKIP = new Set([
  "diagram",
  "__lang",
  // La forma corta de las acciones de un diagnóstico nuevo (lib/canvas/acciones-del-enfoque.ts): dice cómo se pinta.
  "__forma",
  // El radar congelado de la escala de rendimiento del diagnóstico (lib/canvas/rendimiento-del-diagnostico.ts): sus
  // props de dibujo. Los niveles ya van en texto en `dimensiones`.
  "__radar",
  // El porqué de una sección vacía (lib/landing/por-que-vacia.ts): un aviso para el equipo, no contenido.
  "__porQueVacia",
  "buttonTarget",
  "coverImageUrl",
  "brands",
  // Estado VIVO del CSE, no contenido: la casilla "ya la pregunté" del plan de sesiones.
  // Sin esto, al bajar a las preguntas se colaría un "si" pelado al prompt del agente.
  "hecha",
  // El `orden` que escribió la IA queda VIEJO en cuanto el CSE reordena las sesiones — la
  // UI ya decidió ignorarlo y numerar por posición (ver ExploracionSections). Acá el orden
  // real es el del array, así que imprimir ese número solo puede contradecirlo.
  "orden",
]);

/** Claves que TITULAN a su objeto: encabezan la viñeta antes del "—". */
const TITULO = ["title", "nombre", "titulo", "q"];

/**
 * Aplana el `data` de un CARD tipado a texto legible por un agente: hojas string con su
 * clave, y arrays de objetos como viñetas "title — detail". Se saltan claves técnicas
 * (posiciones de diagramas, idioma) que no aportan contexto.
 *
 * Exportada SOLO para su test: es el embudo por el que un canvas se convierte en el
 * contexto de otro agente, y lo que se cae acá se cae en silencio — ni los tipos ni el
 * build lo ven, porque el resultado sigue siendo un string válido, solo que más pobre.
 */
export function flattenCardData(data: Record<string, unknown>, depth = 0): string {
  if (depth > 2) return "";
  const lines: string[] = [];
  for (const [key, value] of Object.entries(data)) {
    if (SKIP.has(key)) continue;
    if (typeof value === "string" && value.trim()) {
      lines.push(`${key}: ${value.trim()}`);
    } else if (Array.isArray(value)) {
      for (const item of value) {
        if (typeof item === "string" && item.trim()) lines.push(`- ${item.trim()}`);
        else if (item && typeof item === "object") {
          const o = item as Record<string, unknown>;
          const claveTitulo = TITULO.find((k) => typeof o[k] === "string" && (o[k] as string).trim());
          const title = claveTitulo ? (o[claveTitulo] as string).trim() : "";
          const rest = Object.entries(o)
            .filter(([k, v]) => k !== claveTitulo && !SKIP.has(k) && typeof v === "string" && (v as string).trim())
            .map(([, v]) => (v as string).trim())
            .join(" · ");
          const line = [title, rest].filter(Boolean).join(" — ");
          if (line) lines.push(`- ${line}`);
          // Un ítem de array puede traer SUS PROPIAS listas —el plan de sesiones tiene las
          // preguntas adentro de cada sesión— y hasta acá se perdían enteras: el filtro de
          // `rest` exige `typeof v === "string"`. Eran ~30 preguntas con su repregunta que
          // ningún agente llegaba a leer, en la sección donde vive lo que se fue a averiguar.
          const anidado = flattenCardData(
            Object.fromEntries(
              Object.entries(o).filter(([, v]) => Array.isArray(v) || (v && typeof v === "object")),
            ),
            depth + 1,
          );
          if (anidado) lines.push(anidado.replace(/^/gm, "  "));
        }
      }
    } else if (value && typeof value === "object") {
      const inner = flattenCardData(value as Record<string, unknown>, depth + 1);
      if (inner) lines.push(inner);
    }
  }
  return lines.join("\n");
}

/**
 * Lee un canvas por (projectId, name) y lo serializa a markdown agrupado por
 * sección. Si `onlyConfirmed`, solo incluye bloques con status CONFIRMED.
 * Devuelve "" si el canvas no existe o no tiene bloques que incluir.
 *
 * `includeKeys` (opcional): ALLOWLIST de keys de sección. Lo usa el agente del
 * KICKOFF para no ver las secciones INTERNAS del handoff (riesgos, "por qué
 * vendimos", acuerdos comerciales, estado interno) — el kickoff lo lee el CLIENTE.
 * Sin `includeKeys` el comportamiento es idéntico al de antes (todos los callers).
 */
export async function loadCanvasContext(
  projectId: string,
  /** SLUG de la pieza (lib/pieces/registry.ts), no su nombre visible. Era el
   *  nombre y eso ataba el contexto de 8 agentes al rótulo del canvas. */
  canvasSlug: string,
  opts: {
    onlyConfirmed?: boolean;
    includeKeys?: readonly string[];
    /** Solo las secciones que el CSE NO ocultó (2026-10-02). Lo usa Ejecución al leer la
     *  Planificación: un «Conversaciones» oculto porque el cliente no tiene mensajería no puede
     *  terminar en prompts para Breeze. Sin la opción, el comportamiento es el de siempre. */
    soloVisibles?: boolean;
  } = {},
): Promise<string> {
  // Exploración: desde el 2026-10-02 la fuente es la GUÍA DE EXPLORACIÓN (lib/guia-exploracion). El
  // informe viejo solo se lee si el proyecto todavía no tiene guía con contenido.
  if (canvasSlug === "exploration") {
    // La exploración nueva (el lienzo de la preventa, 2026-10-07) primero; la guía vieja, si no hay nada.
    // Import dinámico: el módulo es solo del servidor y este archivo lo cargan también las pruebas.
    const { textoDeLaExploracionDelProyecto } = await import("@/lib/exploraciones/del-proyecto");
    const nueva = await textoDeLaExploracionDelProyecto(projectId).catch(() => "");
    if (nueva) return nueva;
    /* La guía vieja era del documento de siempre: si el equipo lo archivó (12 nov), se fue con él. Sin esto, archivar la
       única exploración haría que los agentes volvieran a leer la guía de antes. */
    const { deSiempreArchivado } = await import("@/lib/artefactos/archivados-server");
    if (await deSiempreArchivado(projectId, "exploration").catch(() => false)) return "";
    const guia = await textoDeLaGuia(projectId);
    if (guia) return guia;
  }
  const canvas = await prisma.projectCanvas.findFirst({
    where: { projectId, ...canvasOf(canvasSlug) },
    select: { id: true, sections: true },
  });
  /* VARIAS COPIAS (artefactos, etapa V3 — docs/artefactos-plan.md): Elías, 29 oct, «los lectores leen todas, cada una con
     su nombre y su estado». Sin copias, el camino de siempre y el texto byte a byte como antes. Con copias, cada documento
     rotulado y los terminados primero (lib/artefactos/lectores.ts). */
  const copias = await copiasConContenido(projectId, canvasSlug);
  if (copias.length === 0) {
    if (!canvas) return "";
    return textoDelCanvas(canvas, canvasSlug, opts);
  }
  // El de siempre (si existe) y las copias, con su rótulo: lo terminado primero.
  const delTipo = await artefactosDelTipo(projectId, canvasSlug);
  const conTexto = new Set(copias.map((c) => c.id));
  return textoDeVariasCopias(await textosDe(ordenParaLosAgentes(delTipo.filter((d) => !d.esCopia || conTexto.has(d.id))), canvasSlug, opts));
}

/**
 * Las copias de un tipo con algo escrito: una copia recién creada solo tiene su semilla (el cierre) y no cuenta. Sin esto,
 * crear una copia en blanco cambiaría lo que leen los agentes.
 */
async function copiasConContenido(projectId: string, tipo: string): Promise<ArtefactoLeido[]> {
  if (!admiteCopias(tipo)) return [];
  const copias = await copiasDelTipo(projectId, tipo);
  if (!copias.length) return [];
  const con = await loadCanvasesConContenido(projectId, copias.map((c) => ({ id: c.id, slug: null, tipoArtefacto: tipo })));
  return copias.filter((c) => con.has(c.id));
}

/** El texto de cada documento, con su rótulo, en el orden dado. */
async function textosDe(
  documentos: readonly ArtefactoLeido[],
  canvasSlug: string,
  opts: { onlyConfirmed?: boolean; includeKeys?: readonly string[]; soloVisibles?: boolean },
): Promise<Array<{ rotulo: string; texto: string }>> {
  const filas = await prisma.projectCanvas.findMany({ where: { id: { in: documentos.map((d) => d.id) } }, select: { id: true, sections: true } });
  const porId = new Map(filas.map((f) => [f.id, f]));
  const textos: Array<{ rotulo: string; texto: string }> = [];
  for (const d of documentos) {
    const f = porId.get(d.id);
    if (f) textos.push({ rotulo: d.rotulo, texto: await textoDelCanvas(f, canvasSlug, opts) });
  }
  return textos;
}

/** El texto de UN canvas, sección por sección: lo que `loadCanvasContext` devolvía siempre. */
async function textoDelCanvas(
  canvas: { id: string; sections: unknown },
  canvasSlug: string,
  opts: { onlyConfirmed?: boolean; includeKeys?: readonly string[]; soloVisibles?: boolean },
): Promise<string> {
  // Lo SOLO INTERNO (el Brief traído de la hoja) no llega a ningún agente por acá, con `soloVisibles` o sin él.
  const ocultas = opts.soloVisibles ? hiddenKeysFrom(canvas.sections) : new Set<string>(SECCIONES_SOLO_INTERNAS);

  const sections = await prisma.canvasSection.findMany({
    where: { canvasId: canvas.id },
    orderBy: { order: "asc" },
    select: {
      key: true,
      label: true,
      blocks: {
        orderBy: { order: "asc" },
        select: { blockType: true, content: true, data: true, status: true },
      },
    },
  });

  const allow = opts.includeKeys ? new Set(opts.includeKeys) : null;
  const parts: string[] = [];
  for (const s of sections) {
    if (allow && !allow.has(s.key)) continue;
    if (ocultas.has(s.key)) continue;
    /* Las sugerencias que la IA dejó sobre un handoff CONGELADO y nadie revisó todavía no son lo vendido: no
       llegan a ningún agente (kickoff, diagnóstico, entrega…), ni con `onlyConfirmed: false` (etapa 3b,
       lib/handoff/congelado.ts). Usada, una sugerencia es contenido como cualquier otro. */
    const blocks = (opts.onlyConfirmed ? s.blocks.filter((b) => b.status === "CONFIRMED") : s.blocks).filter(
      (b) => canvasSlug !== "handoff" || !esSugerenciaPendiente(b),
    );
    const texts = blocks.map(blockToText).map((t) => t.trim()).filter(Boolean);
    if (texts.length === 0) continue;
    parts.push(`[Sección: ${s.label}]\n${texts.join("\n\n")}`);
  }
  return parts.join("\n\n");
}

/**
 * Cuánto hay confirmado y propuesto en la exploración del proyecto (2026-10-23): solo números, para «Antes de generar»
 * del diagnóstico. La misma puerta que el texto (`textoDeLaExploracionDelProyecto`): los documentos del cliente no leen
 * la exploración directo (lib/exploraciones/lectores.test.ts).
 */
export async function cuantoHayEnLaExploracion(projectId: string): Promise<{ existe: boolean; confirmados: number; propuestos: number }> {
  const { cuantoHayEnLaExploracionDelProyecto } = await import("@/lib/exploraciones/del-proyecto");
  return cuantoHayEnLaExploracionDelProyecto(projectId).catch(() => ({ existe: false, confirmados: 0, propuestos: 0 }));
}

/**
 * El HANDOFF que le corresponde a este proyecto — que no siempre es el suyo.
 *
 * Un desarrollo que cuelga de una implementación de Customer Success comparte con ella el
 * alcance vendido: su handoff ES el del hermano (ver lib/handoff/duenio.ts). Antes de esto,
 * los 11 lugares que arman contexto para un agente llamaban `loadCanvasContext(projectId,
 * "handoff", …)` y recibían VACÍO — y cada prompt caía a su rama degradada sin decirlo.
 *
 * ── LA PROCEDENCIA VIAJA ADENTRO DEL TEXTO ───────────────────────────────────
 * Devuelve `string` y no `{ texto, origen }` a propósito: con un objeto, los 11 call sites
 * pueden interpolar `texto` y dejar caer `origen` sin que nada falle, y el agente termina
 * leyendo el alcance de otro proyecto creyendo que es de éste. Metido adentro, la
 * procedencia no se puede perder por descuido.
 */
export async function loadHandoffContext(
  projectId: string,
  opts: { onlyConfirmed?: boolean; includeKeys?: readonly string[] } = {},
): Promise<string> {
  /* ⚠ Desde la Tanda F (2026-08-07) `redirigido` es SIEMPRE falso —las tres filas de
     PROJECT_PIPELINES dicen `handoffDelHermano: false`— así que esto lee el handoff PROPIO de
     cada proyecto y el prefijo de abajo no se agrega nunca. Se conserva entero: si esa celda
     vuelve a `true`, la procedencia tiene que seguir viajando adentro del texto. */
  const duenio = await resolverDuenioDelHandoff(projectId);
  const texto = await loadCanvasContext(duenio.ownerProjectId, "handoff", opts);
  if (!texto || !duenio.redirigido) return texto;
  return (
    `[Este handoff NO es de este proyecto: es el de "${duenio.hermano?.name ?? "el proyecto principal"}", ` +
    `la implementación de la que cuelga este desarrollo. El alcance vendido es el mismo — ` +
    `lo que sigue describe el trato completo, no solo la parte técnica.]\n\n${texto}`
  );
}

/**
 * Allowlist: las secciones del handoff del MAYOR que pueden hablar del hermano menor.
 *
 * NO el documento completo, a propósito. El orden del canvas pone `fecha_inicio_kickoff` y
 * compañía PRIMERO: un cap crudo gastaría el presupuesto en las fechas de kickoff del mayor y
 * podría truncar `desarrollo`, que es exactamente donde el mayor documentó el trabajo del menor.
 * Y las cinco secciones excluidas (fecha de inicio, stakeholders, dolor, motivación, en curso)
 * son las homónimas que el agente más tienta copiar al documento del menor — el mismo contagio
 * que la nota nombrada combate. «Filtrar datos, no rogarle al modelo.»
 */
export const HANDOFF_DEL_MAYOR_KEYS = [
  "acuerdos_promesas",
  "alcance_contratado",
  "desarrollo",
  "expectativas",
  "riesgos_banderas",
] as const;

/**
 * El handoff del HERMANO MAYOR como referencia para el ZOOM del menor (Tanda G, 2026-08-08 —
 * decisión de Elías: el hermano menor SÍ lee el documento de la implementación, además de todo
 * el material crudo, no en su lugar).
 *
 * Llama al loader genérico A PROPÓSITO (no a `loadHandoffContext`): acá se quiere explícitamente
 * el documento DEL MAYOR, sin resolución de dueño. Vive en ESTE archivo porque es el único
 * sancionado por el candado del embudo («nadie lee el handoff fuera del embudo») — y porque el
 * rótulo tiene que viajar ADENTRO del texto: un caller que lo interpolara aparte podría dejarlo
 * caer sin que nada falle.
 *
 * Devuelve "" si el mayor no existe, no tiene contenido, o —dato malo escrito por otra vía—
 * no es del mismo cliente. Equivocarse hacia "" es el lado seguro.
 */
export async function loadHandoffDelHermanoMayorContext(
  hermanoCsProjectId: string,
  opts: { clientId?: string } = {},
): Promise<string> {
  const mayor = await prisma.project.findUnique({
    where: { id: hermanoCsProjectId },
    select: { name: true, clientId: true },
  });
  if (!mayor) return "";
  // Cinturón cross-cliente: `resolverHermanos` arma el vínculo por-cliente por construcción,
  // pero este helper no puede depender de que TODA escritura futura lo respete.
  if (opts.clientId && mayor.clientId !== opts.clientId) return "";
  const texto = await loadCanvasContext(hermanoCsProjectId, "handoff", {
    onlyConfirmed: false,
    includeKeys: HANDOFF_DEL_MAYOR_KEYS,
  });
  if (!texto) return "";
  return (
    `=== HANDOFF DEL PROYECTO PRINCIPAL «${mayor.name}» (REFERENCIA para el zoom) ===\n` +
    `Su alcance de implementación cae bajo las EXCLUSIONES del CSE: usá SOLO lo que hable de ` +
    `ESTE proyecto (integración, desarrollo o sitio web). NO copies sus fechas, fases ni ` +
    `compromisos como propios.\n${texto.slice(0, 6000)}\n\n`
  );
}

/** La key de «Se conversó y no se vendió» en el canvas de handoff (lib/canvas/canvas-defs.ts). */
const FUERA_DE_ALCANCE_KEY = "fuera_de_alcance";

/** Una fila por proyecto con la sección «Se conversó y no se vendió» del handoff escrita. */
export interface FueraDeAlcanceDeProyecto {
  project: { id: string; name: string; clientId: string; clientName: string };
  texto: string;
  /** Cuándo se escribió la sección: el bloque más reciente (se recrean al regenerar). */
  escritoEn: Date | null;
}

/**
 * D-11 (2026-09-04) · «SE CONVERSÓ Y NO SE VENDIÓ», PARA VENTAS — de TODA la cartera.
 *
 * Lo que el cliente pidió en la venta y quedó fuera del alcance es la lista más directa de qué
 * ofrecerle después, y hasta hoy solo la leía quien abría el handoff de ese proyecto. /sales la
 * lista por cliente («Oportunidades detectadas»).
 *
 * Vive ACÁ y no en lib/ventas por el candado del embudo (lib/handoff/duenio.test.ts: «nadie lee
 * el handoff fuera del embudo»): este archivo es el único sancionado para leerlo. UNA consulta
 * para toda la cartera —una sección por proyecto, sin pasar por `loadHandoffContext` N veces—
 * y SOLO esa key: es la sección más interna del handoff, y por eso su lectura no alimenta ningún
 * agente ni documento — sale por una sola puerta, interna, gateada por `ventas.read`
 * (lib/canvas/fuera-de-alcance.test.ts censa a sus consumidores). Los proyectos internos de
 * Smarteam quedan afuera: no hay a quién venderles.
 */
export async function loadFueraDeAlcanceDeTodos(): Promise<FueraDeAlcanceDeProyecto[]> {
  const secciones = await prisma.canvasSection.findMany({
    where: { key: FUERA_DE_ALCANCE_KEY, canvas: { ...canvasOf("handoff"), project: { is: { proyectoInterno: false } } } },
    select: {
      canvas: {
        select: {
          project: { select: { id: true, name: true, clientId: true, client: { select: { name: true, company: true } } } },
        },
      },
      blocks: {
        orderBy: { order: "asc" },
        select: { blockType: true, content: true, data: true, status: true, createdAt: true },
      },
    },
  });
  const out: FueraDeAlcanceDeProyecto[] = [];
  for (const sec of secciones) {
    const p = sec.canvas.project;
    if (!p || !p.clientId) continue;
    const texto = sec.blocks.map(blockToText).map((t) => t.trim()).filter(Boolean).join("\n\n");
    if (!texto) continue;
    const escritoEn = sec.blocks.reduce<Date | null>((acc, b) => (!acc || b.createdAt > acc ? b.createdAt : acc), null);
    out.push({
      project: { id: p.id, name: p.name, clientId: p.clientId, clientName: p.client?.name ?? p.client?.company ?? "" },
      texto,
      escritoEn,
    });
  }
  return out;
}

/**
 * Serializa el cronograma (ProjectTimeline + fases) a texto de solo-lectura.
 * Devuelve "" si no hay timeline o no tiene fases.
 *
 * `includeIds` (D.1): expone el id de cada fase + su activityType — lo usa el
 * agente de detalle de cronograma, que debe referenciar fases EXISTENTES por id
 * (no puede crear ni renombrar). El kickoff sigue llamando sin ids.
 *
 * `includeProgress` (D.2): además expone el ESTADO actual de cada fase y sus
 * tareas (con id + status) — lo usa el agente de avance para ver lo YA confirmado
 * (no re-proponerlo) y referenciar tareas por id. Implica `includeIds`.
 */
/** Forma mínima de una desviación ya registrada, para mostrarle al agente lo que no debe repetir. */
interface RegisteredParticularidad {
  kind: string;
  party: string;
  title: string;
  weeksImpact: number | null;
  occurredAt: Date;
  dedupeKey: string | null;
  visibleExternal: boolean;
  estado: string;
  resueltaEn: Date | null;
}

export async function loadTimelineContext(
  projectId: string,
  opts: { includeIds?: boolean; includeProgress?: boolean } = {},
): Promise<string> {
  const withProgress = !!opts.includeProgress;
  const withIds = withProgress || !!opts.includeIds; // progress implica ids
  const tl = await prisma.projectTimeline.findUnique({
    where: { projectId },
    select: {
      phases: {
        orderBy: { order: "asc" },
        select: {
          id: true,
          name: true,
          durationWeeks: true,
          sessionCount: true,
          notes: true,
          activityType: true,
          status: true,
          tasks: {
            orderBy: [{ weekIndex: "asc" }, { order: "asc" }],
            select: { id: true, title: true, status: true, weekIndex: true },
          },
        },
      },
      // Desviaciones YA registradas — solo para el modo avance (el agente que las propone). Sin esto
      // el agente es CIEGO a lo que ya registró y re-deriva el mismo hecho en cada corrida con otra
      // redacción, duplicando la fila y contando el corrimiento dos veces. Espeja lo que hace el
      // watchdog, que le pasa al modelo las alertas existentes CON su huella para que la reuse.
      ...(withProgress
        ? {
            particularidades: {
              // Solo las CONFIRMADAS: una sugerencia pendiente todavía no es un hecho
              // registrado. Si el agente la viera como registrada, dejaría de proponer ese
              // mismo hecho — y si el CSE después descarta la sugerencia, el hecho se
              // perdería sin que nadie lo note. Que el agente lo re-proponga es el
              // comportamiento correcto: el CSE ve las dos y resuelve.
              /* ⛔ Y SIN filtro de estado: las CERRADAS tienen que seguir acá. Sacarlas (la
                 lectura intuitiva de «ya son historia») hace que el agente deje de verlas, las
                 re-derive del mismo transcript en la corrida siguiente y las proponga otra vez
                 — semana tras semana, para siempre. Se quedan, ROTULADAS, y abajo se le explica
                 al modelo qué hacer si el hecho volvió a pasar de verdad. */
              where: { needsValidation: false },
              orderBy: { occurredAt: "desc" as const },
              select: {
                kind: true, party: true, title: true, weeksImpact: true,
                occurredAt: true, dedupeKey: true, visibleExternal: true,
                estado: true, resueltaEn: true,
              },
            },
          }
        : {}),
    },
  });
  if (!tl || tl.phases.length === 0) return "";

  /* El encabezado y los renglones de fase (y de tarea, con avance) tienen UN dueño desde E2a: el
     renderizador puro, que también lee la estructura SUPUESTA del borrador en el paso 2 de
     «Regenerar todo». El golden de lib/contexto/cronograma-para-agentes.test.ts fija el texto. */
  const lines: string[] = renderCronogramaParaAgentes(tl.phases, { includeIds: withIds, includeProgress: withProgress });

  // Bloque de desviaciones ya registradas, con su HUELLA. Es lo que permite que la instrucción
  // "no repitas lo ya registrado" sea cumplible: el agente ve el hecho y la clave con que quedó.
  const yaRegistradas = withProgress ? (tl as { particularidades?: RegisteredParticularidad[] }).particularidades ?? [] : [];
  if (yaRegistradas.length > 0) {
    lines.push("");
    lines.push(
      "DESVIACIONES YA REGISTRADAS (NO las vuelvas a proponer). Si el MISMO hecho sigue vigente y querés" +
        " corregirlo, devolvelo con su MISMA huella y se actualiza en lugar de duplicarse.",
    );
    lines.push(
      "Las marcadas CERRADA ya se resolvieron: tampoco las repitas. Si ese hecho VOLVIÓ A PASAR," +
        " devolvelo con su MISMA huella y decilo en el detalle — se reabre, no se duplica:",
    );
    for (const pt of yaRegistradas) {
      const huella = extractFingerprint(pt.dedupeKey) ?? "(sin huella)";
      const sem = pt.weeksImpact ? ` +${pt.weeksImpact}sem` : "";
      const cerrada = esCerrada(pt)
        ? ` [CERRADA${pt.resueltaEn ? ` el ${pt.resueltaEn.toISOString().slice(0, 10)}` : ""}]`
        : "";
      lines.push(
        `- [huella: ${huella}]${cerrada} ${pt.kind}/${pt.party}${sem} (${pt.occurredAt.toISOString().slice(0, 10)}) ${pt.title}`,
      );
    }
  }
  return lines.join("\n");
}
