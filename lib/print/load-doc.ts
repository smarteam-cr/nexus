import "server-only";

/**
 * lib/print/load-doc.ts — carga y AUTORIZA un documento para imprimir. Un solo chokepoint.
 *
 * Que sea uno solo es el argumento central de tener una ruta genérica en vez de una por
 * tipo: así habría un lugar por tipo donde olvidarse del anti-IDOR o de filtrar borradores.
 *
 * ── LAS TRES REGLAS, APLICADAS ACÁ Y NO EN CADA TIPO ─────────────────────────
 *   · contenido VIVO, no el snapshot publicado (igual que el business case: el CSE
 *     descarga el PDF para revisar ANTES de subirlo);
 *   · lo que el CSE ocultó al cliente NO se imprime;
 *   · un bloque en DRAFT —propuesta del agente que nadie aceptó— tampoco.
 *
 * La tercera se aplica en la query (`where: { status: "CONFIRMED" }`) y la segunda al armar
 * las filas. La primera es simplemente no leer `publishedSnapshot` en ningún lado.
 */
import { notFound, redirect } from "next/navigation";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { requireInternalUser } from "@/lib/auth/supabase";
import { guardAccessToClient, guardAccessToProject } from "@/lib/auth/api-guards";
import { can } from "@/lib/auth/permissions/engine";
import { canvasOf } from "@/lib/pieces/canvas-query";
import { esCopia, nombreDelArtefacto, tipoDelDocumento } from "@/lib/artefactos/copias";
import { getBrandLogos, brandLogoMap } from "@/lib/external/smarteam-logo";
import { hiddenKeysFrom } from "@/lib/business-cases/section-briefs";
import { sinLoInterno } from "@/lib/landing/inversion-costo";
import { responsableDeLaPropuesta } from "@/lib/business-cases/casos-a-la-propuesta-server";
import {
  kickoffHiddenKey,
  comparaSectionHasContent,
  stripProseCompara,
  COMPARA_KEY,
} from "@/components/canvas/kickoff-landing-adapter";
import { applyAssignments, normalizeAssignments, HORARIOS_KEY } from "@/lib/kickoff/horario-assignments";
import { readClientTimeline } from "@/lib/external/timeline-view";
import { readClientProcesos } from "@/lib/canvas/read-procesos";
import type { KickoffTimelineData, KickoffProceso, KickoffPortadaCongelada } from "@/lib/external/kickoff-view-types";
import { cronogramaParaLaFila } from "@/lib/kickoff/datos-de-la-portada";
import { ocultasDelBorrador, ocultasEnElEditor } from "@/lib/kickoff/ocultas-del-editor";
import type { CtxDelDiagnostico } from "@/components/landing/types";
import { resultadosDelProyecto } from "@/lib/handoff/resultados";
import { estadoDelDocumento } from "@/lib/canvas/estado-del-documento-servidor";
import { lineaDelDocumento } from "@/lib/canvas/estado-del-documento";
import { resolveCaseTypeFor } from "@/lib/business-cases/resolve-template";
import { getRole } from "@/lib/roles/queries";
import { SYSTEM_SUBJECT, esAdminDeRoles } from "@/lib/roles/access";
import { ROLE_CONTENT_KEYS } from "@/components/landing/configs/roles.defs";
import { filasCtxFaltantes, type CanalesConContenido } from "./ctx-rows";
import { isBlank } from "@/lib/landing/is-blank";
import { printDocType, tipoQueImprimeLaCopia } from "./doc-types";
import { sinLoQueFalta } from "@/lib/landing/lo-que-falta";
import { esSeccionInterna } from "@/lib/artefactos/lo-interno";
import { CRONOGRAMA_PORTADA } from "@/components/landing/configs/cronograma.defs";
import type { PrintDocType } from "./doc-types";

/**
 * Una fila de sección, ya serializable: cruza la frontera server→client tal cual.
 *
 * Es la MISMA forma que consumen los adaptadores (`LandingSectionRow`) — bloques crudos, no
 * `data` ya resuelta — a propósito: el adaptador es quien sabe leer una CARD, juntar los
 * bloques legacy de markdown y volcar los overrides del hero. Resolverlo acá sería una
 * segunda implementación de esa regla, que es justo lo que este archivo viene a evitar.
 */
export interface PrintRow {
  key: string;
  titleOverride: string | null;
  eyebrowOverride: string | null;
  blocks: Array<{ blockType: string; content: string | null; data: unknown }>;
}

/** Todo lo que la vista de impresión necesita. Sin funciones ni componentes: se serializa. */
export interface PrintDocPayload {
  docType: string;
  /** Para el nombre del archivo. */
  clientName: string;
  /** Para el nombre del archivo y el `<title>`. */
  docTitle: string;
  /** Nombre del proyecto, para desambiguar en el `<title>` cuando el cliente tiene varios. */
  projectName: string;
  palette: "brand" | "internal";
  /** SOLO caso de negocio: qué plantilla del motor usar. `null` en los demás tipos, que
   *  tienen una config por tipo y no una por documento. */
  templateId: string | null;
  rows: PrintRow[];
  /**
   * Las secciones que el CSE ocultó (2026-10-02). `rows` ya no las trae, pero la PORTADA y el CIERRE
   * los arma el motor aunque no tengan fila (`buildLandingConfigFromOrder` siempre los agrega), y sin
   * fila salían con el texto por defecto. La vista los marca ocultos con esto. Hasta esa fecha
   * ninguna portada ni cierre se podía ocultar; desde que la Planificación lo permite, hace falta.
   */
  ocultas?: string[];
  ctx: {
    clientName: string;
    lang: string | null;
    clientLogoUrl: string | null;
    clientLogoDarkUrl: string | null;
    clientLogoScale: number | null;
    smarteamLogoUrl: string | null;
    brandLogos: Record<string, string>;
    /** Solo KICKOFF: lo que NO vive en CanvasBlock (cronograma de ProjectTimeline y
     *  flowcharts de procesos). Ausente en los demás tipos. */
    kickoff?: {
      timeline: KickoffTimelineData | null;
      /** La fila de datos de la portada, del cronograma vivo aunque la sección esté oculta. */
      portada?: KickoffPortadaCongelada | null;
      procesos: KickoffProceso[];
    };
    /** Solo CRONOGRAMA: el ProjectTimeline vivo. Ausente en los demás tipos. */
    cronograma?: { timeline: KickoffTimelineData };
    /**
     * Solo DIAGNÓSTICO: lo que no vive en sus CanvasBlock — los resultados medibles del handoff (la
     * línea base y la meta de sus objetivos cuantitativos). Lo que sale de sus propias secciones (la
     * cuarta columna del problema) lo arma la vista con `ctxDelDiagnostico`, como el editor.
     */
    diagnostico?: Pick<CtxDelDiagnostico, "resultados" | "lineaDelDocumento">;
    /** Solo PROPUESTA (2026-12-02): la fecha de la última subida y el responsable comercial, para las condiciones y el cierre. */
    propuesta?: { emitidaEl: string | null; responsable: { nombre: string; correo: string | null } | null };
  };
}

/** Resultado del gate. Sin excepciones: el caller decide si es una página o un endpoint. */
export type PrintAuth =
  | { ok: true; email: string | null }
  | { ok: false; status: 401 | 403 | 404 };

/**
 * EL gate, por scope — el único. Reusa los MISMOS guards que el resto de la app (no inventa
 * reglas) y devuelve un resultado en vez de una respuesta, porque tiene dos consumidores con
 * formas incompatibles: la página, que solo puede `notFound()`/`redirect()`, y el endpoint,
 * que necesita un status y un mensaje.
 */
export async function authorizePrintDoc(tipo: PrintDocType, docId: string): Promise<PrintAuth> {
  if (tipo.scope === "project-piece") {
    // El acceso es al CLIENTE del proyecto: la misma regla y el mismo código que gatean
    // todos los endpoints de canvas. No se replica el criterio, se llama al guard.
    const guard = await guardAccessToProject(docId);
    if (guard instanceof NextResponse) {
      // 404 y no 403: que un proyecto ajeno no se distinga de uno inexistente.
      return { ok: false, status: guard.status === 401 ? 401 : 404 };
    }
    return { ok: true, email: guard.user.teamMember?.email ?? null };
  }

  if (tipo.scope === "company-document") {
    /* Un documento de la EMPRESA (2026-12-04): el id es el del canvas. Se busca SOLO entre los de una empresa (sin
       proyecto ni propuesta) y de la pieza de este tipo, y se pide el acceso a ESA empresa: el mismo guard de la ficha y
       de sus rutas (lib/clients/documento-de-la-empresa-guard.ts). Ajeno, de otra pieza o inexistente: 404 igual. */
    const doc = await documentoDeLaEmpresaParaImprimir(tipo, docId);
    if (!doc) return { ok: false, status: 404 };
    const guard = await guardAccessToClient(doc.clientId);
    if (guard instanceof NextResponse) return { ok: false, status: guard.status === 401 ? 401 : 404 };
    return { ok: true, email: guard.user.email ?? null };
  }

  const ctx = await requireInternalUser().catch(() => null);
  if (!ctx) return { ok: false, status: 401 };
  const ok =
    tipo.scope === "business-case"
      ? await can(ctx.teamMember, "ventas", "read") // el mismo guard que el resto de ventas
      : esAdminDeRoles({ role: ctx.role }); // perfiles de puesto, igual que /roles/[id]
  return ok ? { ok: true, email: ctx.teamMember.email ?? null } : { ok: false, status: 403 };
}

/** La traducción para una PAGE, que no puede devolver una respuesta: corta el render. */
async function autorizar(tipo: PrintDocType, docId: string): Promise<void> {
  const r = await authorizePrintDoc(tipo, docId);
  if (r.ok) return;
  if (r.status === 404) notFound();
  redirect("/");
}

/**
 * Carga el documento. Devuelve `null` cuando no hay nada que imprimir (canvas inexistente),
 * para que la página responda 404 en vez de una hoja en blanco.
 *
 * ⚠ AUTORIZA ANTES DE LEER: el orden importa: un `docId` de otro cliente no debe llegar
 * siquiera a la consulta de contenido.
 */
export async function loadPrintDoc(
  tipo: PrintDocType,
  docId: string,
  opts?: { yaAutorizado?: boolean; canvasId?: string | null; ocultasEnPantalla?: string[] },
): Promise<PrintDocPayload | null> {
  /* `yaAutorizado` es SOLO para el camino del token efímero: Puppeteer navega sin
     cookies, así que no hay sesión que gatear, y el token —emitido tras autorizar y atado a
     este par (docType, docId)— es la prueba. Cualquier otro caller lo omite. */
  if (!opts?.yaAutorizado) await autorizar(tipo, docId);

  if (tipo.scope === "role") return await cargarPerfilDePuesto(tipo, docId);
  if (tipo.scope === "company-document") return await cargarDocumentoDeLaEmpresa(tipo, docId, opts?.ocultasEnPantalla);
  if (tipo.scope === "business-case")
    return await cargarCasoDeNegocio(tipo, docId, opts?.canvasId, opts?.ocultasEnPantalla);

  const esCronograma = tipo.id === "timeline";

  const proyecto = await prisma.project.findUnique({
    where: { id: docId },
    select: {
      name: true,
      clientId: true,
      hiddenKickoffKeys: true,
      // Overlay VIVO de la asignación franja→sesión: lo que el cliente arrastró vive fuera
      // del bloque, así que sin esto el papel imprime la franja semilla y no la elegida.
      kickoffHorarioAssignments: true,
      client: { select: { name: true, logoUrl: true, logoDarkUrl: true, logoScale: true } },
    },
  });
  if (!proyecto) return null;

  /* UNA COPIA (docs/artefactos-plan.md, etapa V4): con `canvasId`, ESE documento, y solo si es de este proyecto y de este
     tipo (anti-IDOR: el id del proyecto ya pasó el gate, el del canvas no). Sin `canvasId`, el documento de siempre del
     tipo por su slug, como siempre: su PDF no cambia. Un tipo sin pieza (los nuevos: todas sus filas son copias) sin
     `canvasId` no tiene documento. */
  const pedido = opts?.canvasId ?? null;
  const elegido = pedido
    ? await prisma.projectCanvas.findFirst({
        where: { id: pedido, projectId: docId, businessCaseId: null },
        select: { id: true, sections: true, slug: true, tipoArtefacto: true, name: true, titulo: true, disabledAt: true },
      })
    : null;
  // El requerimiento técnico (`integration`) y el diseño de la integración imprimen sus copias con un tipo de impresión propio.
  const tipoDelPedido = tipoQueImprimeLaCopia(tipo.id);
  if (pedido && (!elegido || elegido.disabledAt || tipoDelDocumento(elegido) !== tipoDelPedido)) return null;
  const canvas = elegido
    ? { id: elegido.id, sections: elegido.sections }
    : tipo.pieceSlug
      ? await prisma.projectCanvas.findFirst({
          where: { projectId: docId, ...canvasOf(tipo.pieceSlug) },
          select: { id: true, sections: true },
        })
      : null;
  /* Una copia no lleva las secciones que leen el proyecto (el cronograma y los procesos del kickoff): su PDF tampoco. */
  const deUnaCopia = !!elegido && esCopia(elegido);
  /* Sin canvas no hay documento… salvo cuando el canvas no es la fuente del contenido. El
     Cronograma sale entero de `ProjectTimeline`: su canvas existe solo para ocupar un lugar
     en el desplegable, con cero secciones. Exigirlo sería 404 en un proyecto con cronograma
     perfectamente cargado, nada más que porque le falta una fila decorativa. */
  const canvasEsLaFuente = !esCronograma;
  if (!canvas && canvasEsLaFuente) return null;

  const secciones = !canvas ? [] : await prisma.canvasSection.findMany({
    where: { canvasId: canvas.id },
    orderBy: { order: "asc" },
    select: {
      id: true,
      key: true,
      titleOverride: true,
      eyebrowOverride: true,
      blocks: {
        // Solo lo CONFIRMADO llega al papel (ver cabecera). Y SIN `take: 1`: una sección
        // legacy guarda su texto en varios bloques de markdown que el adaptador concatena.
        where: { status: "CONFIRMED" },
        orderBy: { order: "asc" },
        select: { blockType: true, content: true, data: true },
      },
    },
  });

  /* Las dos fuentes de "oculta", que no son la misma forma porque nacieron en módulos
     distintos: el Json del canvas (business case) y una columna del PROYECTO (kickoff),
     cuya clave es el id de la sección salvo cronograma y procesos. Se leen las dos, así el
     día que un tipo estrene visibilidad no hay que acordarse de este archivo. */
  const ocultasPorKey = hiddenKeysFrom(canvas?.sections);
  /* Lo que el EDITOR tiene oculto: su borrador guardado en el canvas (`__ocultas`, desde el
     2026-10-20 se guarda en cada clic del ojo) o, sin borrador, lo publicado. El PDF es lo que el CSE
     ve, no lo que el cliente ve (ARCHITECTURE §1-WEB punto 6). A eso se le SUMA lo que la pantalla
     manda (`ocultasEnPantalla`) para el clic que todavía viaja; eso solo suma, nunca revela.
     Ver components/print/PrintStaging.tsx. */
  const ocultasKickoff = new Set([
    ...ocultasEnElEditor(proyecto.hiddenKickoffKeys ?? [], ocultasDelBorrador(canvas?.sections)),
    ...(opts?.ocultasEnPantalla ?? []),
  ]);

  const esKickoff = tipo.id === "kickoff";

  /* Las dos transformaciones propias del kickoff se aplican ACÁ, sobre el bloque, y no del
     lado cliente — igual que en el chokepoint externo (lib/external/kickoff-view.ts), y por
     la misma razón: el de-dup de la comparación depende del set COMPLETO de secciones. Si se
     calculara después de filtrar, ocultar «Hoy / Con el sistema» haría que la comparación
     reapareciera desde la prosa, o sea exactamente lo contrario de lo que el CSE pidió. */
  const dropProseCompara = esKickoff && comparaSectionHasContent(secciones);
  // Los horarios elegidos son del kickoff de siempre: una copia imprime los suyos.
  const assignments = esKickoff && !deUnaCopia ? normalizeAssignments(proyecto.kickoffHorarioAssignments) : null;

  /* Lo que es solo para el equipo (lib/artefactos/lo-interno.ts) no va al papel de una copia: el PDF es lo que se le
     entrega al cliente. El documento de siempre de cada tipo no cambia. */
  const tipoDeLaCopia = elegido ? tipoDelDocumento(elegido) : null;
  const rows: PrintRow[] = secciones
    .filter((s) => !esSeccionInterna(tipoDeLaCopia, s.key))
    .filter((s) => !ocultasPorKey.has(s.key) && !ocultasKickoff.has(kickoffHiddenKey(s.key, s.id)))
    .map((s) => ({
      key: s.key,
      titleOverride: s.titleOverride,
      eyebrowOverride: s.eyebrowOverride,
      blocks: s.blocks.map((b) => ({
        blockType: b.blockType,
        content: b.content,
        // Lo que le falta a la sección es del equipo (lib/landing/lo-que-falta.ts): el papel no lo lleva.
        data: sinLoQueFalta(
          assignments && s.key === HORARIOS_KEY
            ? applyAssignments(b.data, assignments)
            : dropProseCompara && s.key !== COMPARA_KEY
              ? stripProseCompara(b.data)
              : b.data,
        ),
      })),
    }));

  /* Cronograma y procesos, VIVOS. Se lee `readClientTimeline` y no la variante publicada a
     propósito, por dos razones: la regla del PDF es contenido vivo, y la publicada ESCRIBE un
     backfill en la base cuando falta el snapshot — una descarga de PDF no puede mutar nada.
     Los procesos van `onlyConfirmed`: en el editor se ven en borrador, en el papel no.

     ⚠ El instinto para el DOCUMENTO del cronograma es usar la publicada, porque es lo que ve
     el cliente en su link. No: acá también manda el contenido vivo — el CSE descarga el PDF
     para revisarlo ANTES de subirlo, igual que con los demás documentos del motor. */
  /* El cronograma vivo se lee UNA vez: la sección (que se apaga si está oculta) y la fila de datos de la
     portada (que no: ocultar el cronograma del kickoff no le borra los números a la portada, igual que
     en el editor — ARCHITECTURE §1-WEB punto 6). */
  const cronogramaVivo = esKickoff && !deUnaCopia ? await readClientTimeline(docId) : null;
  const kickoff = esKickoff && !deUnaCopia
    ? {
        timeline: ocultasKickoff.has("cronograma") ? null : cronogramaVivo,
        portada: cronogramaParaLaFila(cronogramaVivo),
        procesos: ocultasKickoff.has("procesos")
          ? []
          : (await readClientProcesos(proyecto.clientId, { onlyConfirmed: true })).filter(
              // «procesos» oculta la sección entera; una key suelta oculta UN proceso.
              (p) => !ocultasKickoff.has(p.id),
            ),
      }
    : undefined;

  const cronograma = esCronograma ? { timeline: await readClientTimeline(docId) } : undefined;

  /* El diagnóstico muestra la línea base y la meta de sus objetivos desde el handoff (se capturan
     una sola vez). Sin la columna todavía (SQL sin aplicar), el PDF sale igual, «por validar». */
  const diagnostico =
    tipo.id === "diagnosis"
      ? {
          resultados: (await resultadosDelProyecto(docId).catch(() => null))?.resultados ?? [],
          // La línea de la portada (Cliente · Fecha · Versión · Estado), la misma que en pantalla.
          lineaDelDocumento: canvas
            ? await estadoDelDocumento(canvas.id)
                .then((e) =>
                  e
                    ? lineaDelDocumento({ cliente: e.cliente, fecha: e.fecha ? new Date(e.fecha) : null, version: e.version, estado: e.estado })
                    : undefined,
                )
                .catch(() => undefined)
            : undefined,
        }
      : undefined;

  /* Qué canales ctx tienen contenido, POR TIPO. Que se arme por rama no es cosmético: es lo
     que hace estructuralmente imposible que `hiddenKickoffKeys` apague el documento del
     cronograma. Que el CSE haya escondido el cronograma DENTRO del landing del kickoff no
     puede impedir exportar el cronograma como documento propio. */
  const canales: CanalesConContenido = esKickoff
    ? {
        cronograma: (kickoff?.timeline?.phases.length ?? 0) > 0,
        procesos: (kickoff?.procesos.length ?? 0) > 0,
      }
    : esCronograma
      ? { cronograma: (cronograma?.timeline.phases.length ?? 0) > 0 }
      : {};

  for (const k of deUnaCopia ? [] : filasCtxFaltantes(tipo.ctxSections, rows.map((r) => r.key), canales)) {
    if (esKickoff && ocultasKickoff.has(k)) continue;
    rows.push({ key: k, titleOverride: null, eyebrowOverride: null, blocks: [] });
  }

  /* La PORTADA del cronograma no tiene CanvasBlock del que salir: se sintetiza acá desde el
     proyecto, igual que el hero de un perfil de puesto. Va DESPUÉS de resolver el contenido y
     solo si quedó algo: sin cronograma no hay documento, y `rows: []` es lo que hace hablar
     al 409 en vez de exportar una portada sola. */
  if (esCronograma && rows.length > 0) {
    rows.unshift({
      key: CRONOGRAMA_PORTADA,
      titleOverride: null,
      eyebrowOverride: null,
      blocks: [{ blockType: "CARD", content: null, data: { subhead: proyecto.name } }],
    });
  }

  const logos = await getBrandLogos();
  /* Idioma: el motor lo guarda en una clave no-schema (`__lang`) de la portada, el mismo
     dual-read que hace el workspace. Se BUSCA en todas las filas en vez de asumir que la
     portada es la primera: no siempre lo es —una portada oculta se filtró recién— y la key
     del hero es privada de cada adaptador, que corre del lado cliente. Ninguna otra sección
     escribe `__lang`, así que la primera que aparezca es la buena. */
  /* Se busca en TODAS las secciones, también las ocultas: una portada oculta no cambia el idioma
     del documento (2026-10-02, la Planificación permite ocultar la portada). */
  const lang = idiomaDeLasSecciones(secciones);

  return {
    docType: tipo.id,
    clientName: proyecto.client.name,
    projectName: proyecto.name,
    // El nombre del archivo NO sale del titular escrito: ese cambia con cada edición y el
    // CSE termina con cinco PDFs que no distingue. Cliente + tipo es estable y ordena solo.
    /* Una copia (o un documento renombrado, abierto por su id) lleva su nombre: tres planificaciones no bajan con el mismo
       archivo. */
    docTitle: elegido ? nombreDelArtefacto(elegido) : tipo.label,
    palette: tipo.palette,
    templateId: null,
    rows,
    ocultas: secciones.map((s) => s.key).filter((k) => ocultasPorKey.has(k)),
    ctx: {
      clientName: proyecto.client.name,
      lang,
      ...logosDelDocumento(proyecto.client, logos),
      kickoff,
      cronograma,
      diagnostico,
    },
  };
}

/**
 * El idioma del documento: el motor lo guarda en una clave fuera del esquema (`__lang`) de la portada. Se busca en TODAS las
 * secciones, también las ocultas (una portada oculta no cambia el idioma), y la primera que lo trae manda: ninguna otra
 * sección lo escribe. Lo comparten el PDF de un proyecto y el de la empresa.
 */
function idiomaDeLasSecciones(secciones: readonly { blocks: readonly { data: unknown }[] }[]): string | null {
  const v = secciones
    .flatMap((r) => r.blocks)
    .map((b) => (b.data as { __lang?: unknown } | null)?.__lang)
    .find((x) => typeof x === "string" && x);
  return typeof v === "string" ? v : null;
}

/** Los logos de la portada: los del cliente y los de Smarteam. Lo comparten el PDF de un proyecto y el de la empresa. */
function logosDelDocumento(
  cliente: { logoUrl: string | null; logoDarkUrl: string | null; logoScale: number | null },
  logos: Awaited<ReturnType<typeof getBrandLogos>>,
) {
  return {
    clientLogoUrl: cliente.logoUrl,
    clientLogoDarkUrl: cliente.logoDarkUrl,
    clientLogoScale: cliente.logoScale,
    smarteamLogoUrl: logos.smarteam ?? null,
    brandLogos: brandLogoMap(logos),
  };
}

/**
 * Perfiles de puesto — el único tipo que NO cuelga de un canvas.
 *
 * `RoleProfile.content` es un Json plano con una entrada por sección, y la portada son
 * COLUMNAS de la tabla. No hay bloques, ni estado DRAFT, ni secciones ocultas: nada que
 * filtrar. Es literalmente lo que arma `RoleWorkspace`, con la data viniendo de la base en
 * vez del estado local — y por eso el papel sale igual que la pantalla.
 *
 * Un perfil desactivado SÍ se imprime: ni `getRole` ni la página `/roles/[id]` filtran por
 * `active`, y hasta acá solo llega quien administra Roles. Inventar el filtro solo en el camino del
 * PDF sería una regla que no existe en ningún otro lado.
 */
async function cargarPerfilDePuesto(
  tipo: PrintDocType,
  docId: string,
): Promise<PrintDocPayload | null> {
  /* Sin filtro de visibilidad, y a propósito: el gate de este scope es SUPER_ADMIN
     (`authorizePrintDoc`), que ve todo igual — y en el camino del token efímero no hay
     sesión de la que sacar un subject. `SYSTEM_SUBJECT` lo declara en vez de omitirlo:
     omitir era lo que hacía indistinguible "ya gateé" de "me olvidé del filtro". */
  const role = await getRole(docId, SYSTEM_SUBJECT);
  if (!role) return null;

  /* ⚠ SOLO perfiles: el adaptador de abajo arma el documento con la plantilla de ROLES
     (`ADAPTADOR_ROLES` → `landingConfigForRoles`). Una propuesta pasaba el chequeo de
     "hay contenido imprimible" —comparten 7 secciones— y salía un PDF sin la oferta y sin
     "Cómo es Smarteam", sin un solo aviso. Fail-closed acá; el botón también se esconde. */
  if (role.docType !== "PERFIL") return null;

  /* Se empaqueta en un bloque CARD sintético para viajar por la MISMA tubería que el resto:
     así el adaptador de impresión es uno solo y no hay una segunda forma de `PrintRow`. */
  const fila = (key: string, data: unknown): PrintRow => ({
    key,
    titleOverride: null,
    eyebrowOverride: null,
    blocks: [{ blockType: "CARD", content: null, data }],
  });

  return {
    docType: tipo.id,
    // Sin cliente: un perfil de puesto es de la casa. El archivo se llama por el puesto.
    clientName: "",
    projectName: "",
    docTitle: role.title,
    palette: tipo.palette,
    templateId: null,
    rows: [
      fila("hero", { title: role.title, area: role.area, summary: role.summary }),
      // Las vacías no hace falta filtrarlas: no son `pinned`, así que el motor las omite solo
      // en modo lectura (ver `isBlank` en lib/landing/is-blank.ts).
      ...ROLE_CONTENT_KEYS.map((k) => fila(k, role.content[k] ?? null)),
    ],
    ctx: {
      clientName: "",
      lang: null,
      clientLogoUrl: null,
      clientLogoDarkUrl: null,
      clientLogoScale: null,
      smarteamLogoUrl: null,
      brandLogos: {},
    },
  };
}

/**
 * Caso de negocio — el único que NO cuelga de un proyecto: cuelga de `BusinessCase`, tiene
 * VERSIONES (cada una un `ProjectCanvas`) y elige plantilla por documento en vez de por tipo.
 *
 * `canvasId` permite exportar una versión que no es la activa; sin él sale la activa, que es
 * lo que el vendedor ve en pantalla.
 */
async function cargarCasoDeNegocio(
  tipo: PrintDocType,
  docId: string,
  canvasId?: string | null,
  ocultasEnPantalla?: string[],
): Promise<PrintDocPayload | null> {
  const bc = await prisma.businessCase.findUnique({
    where: { id: docId },
    select: {
      id: true,
      name: true,
      caseType: true,
      caseSubtype: true,
      language: true,
      publishedAt: true,
      client: { select: { name: true, logoUrl: true, logoDarkUrl: true, logoScale: true } },
    },
  });
  if (!bc) return null;

  // La plantilla vive en el `__meta` de la v0 (mismo patrón que la pantalla del caso).
  const v0 = await prisma.projectCanvas.findFirst({
    where: { businessCaseId: docId, version: 0 },
    select: { sections: true },
  });
  const resuelto = resolveCaseTypeFor(bc, v0?.sections);

  const canvas = canvasId
    ? await prisma.projectCanvas.findUnique({
        where: { id: canvasId },
        select: { id: true, businessCaseId: true, sections: true },
      })
    : await prisma.projectCanvas.findFirst({
        where: { businessCaseId: docId, isActive: true },
        select: { id: true, businessCaseId: true, sections: true },
      });
  // Anti-IDOR: un canvasId de OTRO caso no debe filtrar contenido ajeno.
  if (!canvas || canvas.businessCaseId !== docId) return null;

  const ocultas = new Set([...hiddenKeysFrom(canvas.sections), ...(ocultasEnPantalla ?? [])]);
  const secciones = await prisma.canvasSection.findMany({
    where: { canvasId: canvas.id },
    orderBy: { order: "asc" },
    select: {
      key: true,
      titleOverride: true,
      eyebrowOverride: true,
      blocks: {
        where: { status: "CONFIRMED" },
        orderBy: { order: "asc" },
        select: { blockType: true, content: true, data: true },
      },
    },
  });

  const rows: PrintRow[] = secciones
    .filter((s) => !ocultas.has(s.key))
    .map((s) => ({
      key: s.key,
      titleOverride: s.titleOverride,
      eyebrowOverride: s.eyebrowOverride,
      // ⛔ Sin lo interno de las líneas: el PDF lo recibe el cliente (lib/landing/inversion-costo.ts).
      blocks: s.blocks.map((b) => ({ blockType: b.blockType, content: b.content, data: sinLoInterno(b.data) })),
    }));

  // Idioma: la columna persistente primero; si no, el `__lang` fuera de schema del hero
  // (mismo dual-read que BusinessCaseWorkspace).
  const langHero = rows
    .flatMap((r) => r.blocks)
    .map((b) => (b.data as { __lang?: unknown } | null)?.__lang)
    .find((v) => typeof v === "string" && v);
  const logos = await getBrandLogos();

  return {
    docType: tipo.id,
    clientName: bc.client.name,
    projectName: "",
    docTitle: bc.name,
    palette: tipo.palette,
    templateId: resuelto.templateId,
    rows,
    ctx: {
      clientName: bc.client.name,
      lang: bc.language ?? (typeof langHero === "string" ? langHero : null),
      ...logosDelDocumento(bc.client, logos),
      propuesta: {
        emitidaEl: bc.publishedAt?.toISOString() ?? null,
        responsable: await responsableDeLaPropuesta(bc.id).catch(() => null),
      },
    },
  };
}

const ID_DE_CANVAS = /^[\w-]{1,64}$/;

/** El documento de la empresa de ese tipo, o null. Mismo filtro en el gate y en el cargador. */
async function documentoDeLaEmpresaParaImprimir(tipo: PrintDocType, canvasId: string) {
  if (!tipo.slugDeLaEmpresa || !ID_DE_CANVAS.test(canvasId)) return null;
  const c = await prisma.projectCanvas.findFirst({
    where: { id: canvasId, slug: tipo.slugDeLaEmpresa, projectId: null, businessCaseId: null, clientId: { not: null } },
    select: { id: true, name: true, clientId: true, sections: true },
  });
  return c?.clientId ? { ...c, clientId: c.clientId } : null;
}

/**
 * Un documento de la EMPRESA (2026-12-04): el diseño de la integración y el diagnóstico de una empresa sin proyecto. Las
 * mismas tres reglas que los documentos de un proyecto: contenido VIVO (no la foto que ve la empresa), lo oculto no sale
 * (el Json del canvas, más lo que la pantalla manda) y un bloque en DRAFT tampoco. Sin proyecto no hay resultados del
 * handoff ni secciones que lean el proyecto. El diseño sale con sus dos vistas, en el orden del documento: la del negocio
 * primero y la de quien integra después.
 */
async function cargarDocumentoDeLaEmpresa(tipo: PrintDocType, canvasId: string, ocultasEnPantalla?: string[]): Promise<PrintDocPayload | null> {
  const doc = await documentoDeLaEmpresaParaImprimir(tipo, canvasId);
  if (!doc) return null;
  const cliente = await prisma.client.findUnique({ where: { id: doc.clientId }, select: { name: true, logoUrl: true, logoDarkUrl: true, logoScale: true } });
  if (!cliente) return null;
  const ocultas = new Set([...hiddenKeysFrom(doc.sections), ...(ocultasEnPantalla ?? [])]);
  const secciones = await prisma.canvasSection.findMany({
    where: { canvasId: doc.id },
    orderBy: { order: "asc" },
    select: {
      key: true,
      titleOverride: true,
      eyebrowOverride: true,
      blocks: { where: { status: "CONFIRMED" }, orderBy: { order: "asc" }, select: { blockType: true, content: true, data: true } },
    },
  });
  const rows: PrintRow[] = secciones
    // Lo que es solo para el equipo no va al papel (lib/artefactos/lo-interno.ts).
    .filter((s) => !esSeccionInterna(tipo.slugDeLaEmpresa, s.key) && !ocultas.has(s.key))
    .map((s) => ({
      key: s.key,
      titleOverride: s.titleOverride,
      eyebrowOverride: s.eyebrowOverride,
      blocks: s.blocks.map((b) => ({ ...b, data: sinLoQueFalta(b.data) })),
    }));
  /* Sin `ctx.diagnostico`: la línea de la portada del diagnóstico de un proyecto («Cliente · Fecha · Versión · Estado») no
     va en el de la empresa, porque ni su editor ni su enlace la muestran (y un documento de la empresa no se aprueba: el
     PDF diría «Borrador» para siempre). El PDF es lo que el CSE ve, que es lo que ve la empresa (ARCHITECTURE §1-WEB 6). */
  const logos = await getBrandLogos();
  return {
    docType: tipo.id,
    clientName: cliente.name,
    projectName: "",
    docTitle: doc.name,
    palette: tipo.palette,
    templateId: null,
    rows,
    ocultas: secciones.map((s) => s.key).filter((k) => ocultas.has(k)),
    ctx: {
      clientName: cliente.name,
      lang: idiomaDeLasSecciones(secciones),
      ...logosDelDocumento(cliente, logos),
    },
  };
}

/**
 * ¿Hay algo que valga la pena imprimir? Lo consulta el endpoint ANTES de gastar un Chromium.
 *
 * ── POR QUÉ NO ALCANZA CON `rows.length` ─────────────────────────────────────
 * Era lo que hacía, y nunca disparaba: todo canvas nace con sus secciones SEMBRADAS, así que
 * siempre hay filas. Una sección sin un solo bloque confirmado igual produce una fila con
 * `blocks: []`. Resultado: un canvas recién creado —o uno donde el agente propuso todo y el
 * CSE no confirmó nada— pasaba el chequeo, se gastaban veinte segundos de Chromium, y salía
 * un PDF con la portada y nada más. El aviso "no tiene contenido visible" existía y no se
 * mostraba nunca.
 *
 * Las filas ctx-driven (cronograma, procesos) cuentan como contenido SIN bloques: no salen de
 * un CanvasBlock por diseño, y el cargador solo las inyecta cuando su canal trae algo.
 */
export function hayContenidoImprimible(doc: PrintDocPayload): boolean {
  const ctxSections = new Set(printDocType(doc.docType)?.ctxSections ?? []);
  return doc.rows.some((r) => {
    if (ctxSections.has(r.key)) return true;
    return r.blocks.some((b) => !isBlank(b.data) || (b.content ?? "").trim() !== "");
  });
}
