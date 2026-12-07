"use client";

import { ChatDeSeccionProvider, ChatDeSeccionDisponible } from "@/components/asistente/chat-de-seccion";
import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { useMe } from "@/hooks/useMe";
import { createPortal } from "react-dom";
import { useParams, useSearchParams, useRouter } from "next/navigation";
import ProjectGPS from "./ProjectGPS";
import SectionBlockList from "@/components/canvas/SectionBlockList";
import CanvasLinearView from "@/components/canvas/CanvasLinearView";
import { HANDOFF_SECCION_PRINCIPAL } from "@/lib/canvas/canvas-defs";
import KickoffWorkspace from "@/components/canvas/KickoffWorkspace";
import ElegirPlantilla from "@/components/canvas/ElegirPlantilla";
import { AvisoDeLoComprado } from "@/components/handoffs/AvisoDeLoComprado";
import DesarrolloWorkspace from "@/components/canvas/DesarrolloWorkspace";
import ExploracionWorkspace from "@/components/canvas/ExploracionWorkspace";
import ExploracionDelProyecto from "@/components/exploraciones/ExploracionDelProyecto";
import { sinLaSesion } from "@/lib/exploraciones/enlace-de-la-sesion";
import DiagnosticoWorkspace from "@/components/canvas/DiagnosticoWorkspace";
import PlanificacionWorkspace from "@/components/canvas/PlanificacionWorkspace";
import ImplementacionWorkspace from "@/components/canvas/ImplementacionWorkspace";
import EntregaWorkspace from "@/components/canvas/EntregaWorkspace";
import CuestionarioPanel from "@/components/cuestionario/CuestionarioPanel";
import type { CicloParaElRiel } from "@/lib/servicios/ciclos-server";
import { AVISO_KICKOFF_ANTERIOR } from "@/lib/servicios/arranque-del-ciclo";
import { resolvePipeline } from "@/lib/projects/kind";
import { PIEZA_CUESTIONARIOS, type EstadoDeCuestionarios } from "@/lib/pieces/estado-de-cuestionarios";
import { UnreviewedSessionsChip } from "./ProjectSessionsReview";
import CronogramaCanvas from "@/components/canvas/CronogramaCanvas";
import CanvasBoundary from "./CanvasBoundary";
import PrintDocButton, { PrintDownloadButton } from "@/components/print/PrintDocButton";
import { impresionDeLaCopia, printDocType } from "@/lib/print/doc-types";
import { PrintStagingProvider } from "@/components/print/PrintStaging";
import CanvasAgentButton from "@/components/clients/CanvasAgentButton";
import { PiezasDelRiel, type FilaDelRielDePiezas } from "./RielDelCliente";
import PanelDelDocumento from "./PanelDelDocumento";
import { MarcoDelDocumento } from "./MarcoDelDocumento";
import DocumentoContextSection from "@/components/canvas/DocumentoContextSection";
import PresentacionDelDocumento from "@/components/presentaciones/PresentacionDelDocumento";
import { documentoDeLaPieza } from "@/lib/presentaciones/reglas";
import { documentoConContexto } from "@/lib/contexto/documento";
import { ProveedorDelResumen, type AvisoDePieza, type ContextoDelResumen } from "./contexto-del-resumen";
import type { PiezaParaQueSigue, QueSigueDelProyecto } from "@/lib/clients/que-sigue-del-proyecto";
import { BOTON_DE_HERRAMIENTA, BOTON_DE_HERRAMIENTA_ACTIVO, BotonAzul, BotonBlanco, BotonEnlace, QueSigue } from "@/components/ui/sistema";
import HistorialDelDocumento from "@/components/canvas/HistorialDelDocumento";
import HistorialDelCronograma from "@/components/canvas/HistorialDelCronograma";
import { CANVAS_PRIMARY_AGENT } from "@/lib/agents/canvas-agents";
import { rotuloVigente } from "@/lib/canvas/canvas-defs";
import { plantillaDelDocumento } from "@/lib/entregables/registro";
import { estadoEnElRiel } from "@/lib/flow/reparto-del-riel";
import { slugForCanvas, pieceBySlug, pieceLabel, PIECES } from "@/lib/pieces/registry";
import { buscarDocumento, vistaDeLaUrl } from "@/lib/flow/vista-de-la-url";
// La dirección de la ficha del documento dentro del manual — un solo lugar que sabe dónde vive.
import { urlDeDocumentoEnManual } from "@/lib/manual/anclas";
import ChatDelDocumento from "@/components/asistente/ChatDelDocumento";
import { puedeConversar, PIEZA_CRONOGRAMA } from "@/lib/asistente/piezas";
import { buildPieceRows } from "@/lib/flow/dropdown-rows";
import { conOrdenDelGrupo, GRUPO_HERRAMIENTAS, grupoDelRiel, ordenarPorGrupo } from "@/lib/flow/grupos-del-riel";
import { AVISO_DESACTUALIZADA_LARGO } from "@/lib/pieces/piece-staleness";
import { pieceReadiness } from "@/lib/flow/piece-readiness";
import { ExternalAccessButton } from "./ExternalAccessPanel";
import ProjectHandoffSection from "./ProjectHandoffSection";
import PropuestaComercialDelProyecto from "./PropuestaComercialDelProyecto";
import { WorkspaceSkeleton } from "./skeletons";
import { useWorkspace } from "./WorkspaceContext";
import { useToast } from "@/components/ui/Toast";
import { readCanvasCache } from "@/lib/clients/canvas-cache";
import { AplicadorDeDocumentoProvider } from "@/components/asistente/aplicador-de-documento";
import NovedadesDelDocumento from "./NovedadesDelDocumento";
import type { NovedadesDeLaPieza } from "@/lib/seguimiento/novedades";
import type { NovedadEnElTurno } from "@/lib/asistente/alcance";
import { usePantallaDelRecorrido } from "@/components/recorridos/contexto";
import ArtefactoWorkspace from "@/components/artefactos/ArtefactoWorkspace";
import BarraDelArtefacto from "@/components/artefactos/BarraDelArtefacto";
import { MenuDeArchivar, useArchivarArtefacto } from "@/components/artefactos/ArchivarArtefacto";
import NuevoArtefactoModal from "@/components/artefactos/NuevoArtefactoModal";
import { esCopia, nombreDelArtefacto, tipoDelDocumento } from "@/lib/artefactos/copias";
import { admiteCopias, seRenombra, TIPO_CUESTIONARIOS, TIPO_DOCUMENTO_DE_CLAUDE, tipoDeArtefacto } from "@/lib/artefactos/tipos";
import DocumentoDeClaude from "@/components/plantillas/DocumentoDeClaude";
import NombreEditable from "@/components/artefactos/NombreEditable";
import AlertaDeAccesoAlPortal, { useAccesoAlPortal } from "./AlertaDeAccesoAlPortal";

/**
 * Canvases que tienen su PROPIO renderer más abajo (motor de landing, Gantt o vista lineal).
 * La grilla genérica `SectionBlockList` los excluye: si un canvas con renderer propio no cae
 * en este set, se pinta DOS VECES — el suyo arriba y la grilla vieja debajo.
 *
 * ── POR QUÉ SE DERIVA Y YA NO SE ESCRIBE A MANO (2026-08-12) ─────────────────
 * Era una lista transcrita, con un comentario que decía «sumar un canvas nuevo obliga a mirar
 * acá». Un comentario no obliga a nada: le pasó a Exploración, y le volvió a pasar a Entrega
 * el día que nació. Y al ir a arreglarlo aparecieron TRES listas de lo mismo que ya no
 * coincidían — ésta, el campo `ownRenderer` del registro (mal en cuatro piezas, porque nadie
 * lo leía) y los `activeSlug === "…"` de este archivo.
 *
 * Ahora hay UNA: el registro. `ownRenderer` pasó de campo decorativo a la fuente, y una guarda
 * (`lib/pieces/registry.test.ts`) cruza los `activeSlug === "…"` de este archivo contra él en
 * los dos sentidos. Agregar un canvas con renderer propio y olvidarse ya no compila verde.
 */
const CANVAS_CON_RENDERER_PROPIO = new Set(
  PIECES.filter((p) => p.scope === "project" && p.ownRenderer).map((p) => p.slug),
);

// ── Canvas types ────────────────────────────────────────────────────────────

interface CanvasMeta {
  id: string;
  /** Identidad de la pieza (lib/pieces/registry). null en canvases custom del CSE. */
  slug: string | null;
  name: string;
  isDefault: boolean;
  sections: Array<{ key: string; label: string }>;
  /**
   * ¿Alguien escribió acá de verdad? Ojo: NO es "tiene algún bloque" — crear una pieza
   * ya siembra los bloques curados (el cierre), así que ese criterio daba "generada"
   * sobre documentos vacíos. El criterio único vive en lib/pieces/piece-content.ts y lo
   * informan tanto el listado como el seed server-side, para que el primer pintado no
   * mienta. Sigue opcional porque los canvases del Business Case no lo traen.
   */
  hasContent?: boolean;
  /** El handoff corrió después de escribirse este documento (lib/pieces/piece-staleness.ts). */
  stale?: boolean;
  /** Las novedades de las reuniones para este documento (etapa 6; 0 con los hechos apagados). */
  novedades?: number;
  /**
   * ARTEFACTOS (etapa V3, docs/artefactos-plan.md): el tipo de una COPIA (null en el documento de siempre), su estado y su
   * orden. Una copia no tiene `slug`, así que `slugForCanvas` la ve como suelta y ningún editor de un tipo la toma: la
   * abre `ArtefactoWorkspace`, por id.
   */
  tipoArtefacto?: string | null;
  titulo?: string | null;
  terminadoEn?: string | null;
  order?: number;
  createdAt?: string;
}

// ── Component ────────────────────────────────────────────────────────────────

export default function ProjectCanvasPanel({
  projectId,
  nombreDelProyecto,
  tags,
  hubspotPipelineId,
  initialCanvases,
  visible = true,
  slotDePiezas = null,
  slotDelPanel = null,
  propuestaPendiente = false,
  queSigueOcupado = false,
  esPrueba = false,
  onAbrirDesdeOculto,
}: {
  projectId: string;
  /** El nombre del proyecto, para el título del Resumen y el subtítulo de cada documento. */
  nombreDelProyecto?: string | null;
  tags?: string[];
  /** De qué pipeline viene (lib/projects/kind.ts). Decide qué piezas le corresponden. */
  hubspotPipelineId?: string | null;
  /** Canvases sembrados server-side (page.tsx) para el proyecto inicial. */
  initialCanvases?: CanvasMeta[] | null;
  /** ¿Se está mirando este proyecto? Mientras se mira algo de la cuenta (Información del
   *  cliente, Procesos) el panel queda montado y oculto: sus piezas siguen en el riel. Oculto
   *  no monta ningún documento (sus entradas de deshacer quedarían vivas debajo de otro editor). */
  visible?: boolean;
  /** Dónde se pintan las piezas, colgadas de la fila del proyecto en el riel de la ficha. */
  slotDePiezas?: HTMLElement | null;
  /** El panel de la derecha (null con el panel oculto o mientras no se mira el proyecto). */
  slotDelPanel?: HTMLElement | null;
  /** El cronograma tiene una propuesta sin decidir: la pieza lo dice en el riel. */
  propuestaPendiente?: boolean;
  /** El alta a medio hacer o la propuesta ya ocupan el «Qué sigue» del panel. */
  queSigueOcupado?: boolean;
  /** Un proyecto de prueba (2026-10-11): no se comparte con el cliente, así que no lleva «Acceso». */
  esPrueba?: boolean;
  /** Abrir una pieza (o el Resumen, con null) mientras el panel está oculto. */
  onAbrirDesdeOculto?: (canvasId: string | null) => void;
}) {
  const params = useParams();
  const clientId = params?.id as string;
  const searchParams = useSearchParams();
  const router = useRouter();
  const canvasFromUrl = searchParams.get("canvas");
  /* ¿La URL es de OTRO proyecto? Pasa al cambiar de pestaña (este panel se monta antes de que la URL
     cambie) y con el «Ver» de una corrida de otro proyecto del mismo cliente: ese `?canvas=` no es de
     este proyecto y no se aplica acá (la pestaña correcta se monta con su propio panel). */
  const urlDeOtroProyecto = (() => {
    const tab = searchParams.get("tab");
    return !!tab && tab !== projectId;
  })();

  // Siembra del primer paint: props del server (carga inicial) o cache de módulo
  // (revisitas al cambiar de tab). Con siembra, el panel NO pinta el WorkspaceSkeleton
  // — antes re-fetcheaba /canvases al montar y el usuario veía el skeleton DOS veces
  // (el del loading.tsx del route y este). useState perezoso: se resuelve UNA vez por
  // montaje y nunca se re-setea (el refetch de fondo escribe `canvases` directo).
  /**
   * Qué canvas pide la URL. Acepta el ID **o el SLUG de la pieza** (`?canvas=timeline`).
   *
   * El slug existe porque hay enlaces que apuntan a un documento desde fuera de esta pantalla
   * —el «Revisar» del aviso de propuesta de cronograma es el caso— y ahí NADIE conoce el id
   * del canvas: es una fila distinta por proyecto. Con solo ids, ese botón tenía que mandar a
   * `?tab=<proyecto>` a secas… que desde esta tanda abre el RESUMEN, o sea que el enlace
   * dejaba de llegar al Gantt sin que nada fallara. Un slug es estable, legible y el mismo
   * para los 111 cronogramas.
   */
  const buscarCanvasDeLaUrl = useCallback(
    (lista: CanvasMeta[], pedido: string | null): CanvasMeta | null => buscarDocumento(lista, pedido),
    [],
  );

  const [seeded] = useState<CanvasMeta[] | null>(() =>
    initialCanvases && initialCanvases.length > 0
      ? initialCanvases
      : (readCanvasCache<CanvasMeta[]>(projectId)?.data ?? null),
  );

  const [loading, setLoading] = useState(!seeded);
  /** ¿Ya volvió la consulta de la lista de canvases? (con éxito o con error). Es lo que
   *  destraba el esqueleto — no que la lista traiga algo. */
  const [listLoaded, setListLoaded] = useState(!!seeded);

  // Multi-canvas state (sembrado si hay seed; el refetch de fondo revalida igual)
  const [canvases, setCanvases] = useState<CanvasMeta[]>(seeded ?? []);
  const [activeCanvasId, setActiveCanvasId] = useState<string | null>(() => {
    if (!seeded) return null;
    const fromUrl = buscarCanvasDeLaUrl(seeded, urlDeOtroProyecto ? null : canvasFromUrl);
    return (fromUrl ?? seeded[0])?.id ?? null;
  });
  // Se incrementa al terminar una corrida de agente desde el CTA → remonta el canvas
  // activo (key) para que muestre los bloques nuevos sin recargar la página.
  const [agentNonce, setAgentNonce] = useState(0);
  // «Más › Publicar ahora» del cronograma: el cronograma publica cada vez que sube (7 dic 2026). Solo para quien
  // puede editarlo (la misma vara que la barra de publicar del cronograma).
  const [pedidoDePublicar, setPedidoDePublicar] = useState(0);
  const puedePublicarElCronograma = useMe()?.capabilities.includes("editTimeline") ?? false;
  // Para refrescar el widget del proyecto (ProjectGPS + pills de setup) al generar un canvas.
  const { bumpGpsRefresh, canvasRefreshSignal } = useWorkspace();
  /* ⛔ ACÁ SE CONSUMÍA EL APLICADOR, y era el bug: este componente MONTA el proveedor, así que
     leía el contexto de afuera de su propio proveedor — `null`, siempre. El botón «Aplicar» del
     chat de documentos nunca funcionó. Ahora lo consume `ChatDelDocumento`, que vive adentro. */
  const toast = useToast();
  /** «+ N piezas por activar» del riel, abierto o plegado. */
  const [porActivarAbiertas, setPorActivarAbiertas] = useState(false);
  /**
   * ¿Se está mirando el RESUMEN del proyecto o un documento?
   *
   * Sale de la URL y no de un estado suelto: **`?canvas=` vacío ES el resumen**. Con eso, un
   * enlace pegado abre lo mismo que veía quien lo pegó, y entrar a un proyecto abre por la
   * respuesta a «¿cómo va esto?» en vez de por el primer documento de la lista.
   *
   * ⚠ Hasta el 2026-09-27 el resumen del proyecto, el widget y el handoff se pintaban ARRIBA
   * de todos los documentos, siempre. O sea que los tres se repetían en las nueve piezas: para
   * leer el cronograma había que pasar por medio metro de contexto que ya se había leído, y el
   * desplegable —que es el control principal de la pantalla— quedaba empujado fuera de vista.
   * Ahora son una parada más del mismo desplegable, y la primera.
   */
  /* Un `?canvas=` que no RESUELVE a un documento de este proyecto abre el Resumen: el del handoff
     (que no está en la lista: vive en el Resumen), uno borrado o el de OTRO proyecto que quedó en
     la URL al cambiar de pestaña. Antes bastaba con que el parámetro existiera para caer en el
     primer documento, con la URL diciendo otra cosa. */
  const [enResumen, setEnResumen] = useState(
    () => vistaDeLaUrl(seeded ?? [], urlDeOtroProyecto ? null : canvasFromUrl, seeded !== null).tipo === "resumen",
  );
  /* ── LA PIEZA SIN CANVAS QUE SE MIRA (2026-10-11) ─────────────────────────────────
     Los Cuestionarios son una pieza del riel que no vive en un ProjectCanvas (`hasCanvas: false` en el
     registro): no hay `activeCanvasId` que la represente. Mientras se mira, esto tiene su slug, la URL dice
     `?canvas=questionnaires` y `activeSlug` es ese slug — así el título, el «¿Qué es esto?» y el gate de
     cada cosa del documento salen solos. Sale de la URL igual que el Resumen. */
  const [piezaSinCanvas, setPiezaSinCanvas] = useState<string | null>(() => {
    const v = vistaDeLaUrl(seeded ?? [], urlDeOtroProyecto ? null : canvasFromUrl, seeded !== null);
    return v.tipo === "pieza" ? v.slug : null;
  });
  /** El estado de los Cuestionarios (llega con el listado de canvases; null hasta entonces o si falló). */
  const [estadoCuestionarios, setEstadoCuestionarios] = useState<EstadoDeCuestionarios | null>(null);
  /** Ya volvió un listado con el estado de los Cuestionarios: recién ahí se sabe si la pieza corresponde. */
  const [cuestionariosLeidos, setCuestionariosLeidos] = useState(false);
  /** El ciclo de un servicio recurrente (llega con el listado; null si el proyecto no es recurrente). */
  const [estadoCiclo, setEstadoCiclo] = useState<CicloParaElRiel | null>(null);
  /** Las piezas que el equipo ocultó del riel (2026-10-12): quedan en «Ver N piezas más». */
  const [piezasOcultas, setPiezasOcultas] = useState<string[]>([]);
  /** El orden que el equipo dejó arrastrando en la lista (Elías, 12 nov): claves de fila, cada grupo en su orden. */
  const [ordenDelRiel, setOrdenDelRiel] = useState<string[]>([]);
  /** Los tipos con su documento de siempre archivado (12 nov): su fila no vuelve como «por crear» ni el «Qué sigue» la pide. */
  const [archivados, setArchivados] = useState<string[]>([]);
  /** Alguien ya abrió la exploración de siempre: se escribe en su lienzo, así que el canvas vacío no dice que nadie la creó. */
  const [exploracionAbierta, setExploracionAbierta] = useState(false);
  /** Si el kickoff sigue como nació y qué plantilla le toca (lib/entregables/generar-server.ts). null = todavía no se sabe: el documento. */
  const [selectorKickoff, setSelectorKickoff] = useState<{ sinTocar: boolean; plantillaDelServicio: string | null } | null>(null);
  /* Slot en el header para los CTAs de un canvas que necesita ESTADO PROPIO para decidir
     qué botón mostrar. El canvas los renderiza acá por portal y quedan junto al nombre, en
     el mismo lugar que el `CanvasAgentButton` que este panel monta para los demás.
     Existe porque `CANVAS_PRIMARY_AGENT` solo alcanza para un botón fijo: el Cronograma
     alterna entre "Generar cronograma" y "Chequear avance" según tenga tareas, y Desarrollo
     necesita saber si la auto-generación posterior al handoff sigue en curso para no
     disparar dos veces. Era exclusivo del Cronograma; dejarlo así obligó a Desarrollo a
     armarse una segunda barra debajo del nombre, que es el defecto que esto corrige. */
  const [canvasHeaderSlot, setCanvasHeaderSlot] = useState<HTMLDivElement | null>(null);
  // Debajo de la fila «Exploración» del riel: ahí cuelgan las sesiones de la exploración del proyecto.
  const [slotDeSesiones, setSlotDeSesiones] = useState<HTMLDivElement | null>(null);

  /* El asistente que conversa, para los DOCUMENTOS. ⚠ El cronograma monta el suyo adentro de
     CronogramaCanvas, porque su «Aplicar» tiene que entrar por `submitAssist` — el mismo camino
     que «Pedir cambio con IA», con su vista previa. Acá todavía no hay `onAplicar`: el panel
     muestra la instrucción para copiarla, y enchufarla es la etapa 3 del roadmap. */
  const [chatAbierto, setChatAbierto] = useState(false);
  /* ⚠ Estable: `ChatDeSeccionProvider` lo mete en su `useMemo`, así que una flecha inline recrearía
     el contexto en CADA render del panel y re-renderizaría el chrome de todas las secciones. */
  const abrirChat = useCallback(() => setChatAbierto(true), []);

  const activeCanvas = canvases.find((c) => c.id === activeCanvasId) ?? canvases.find((c) => c.isDefault) ?? canvases[0] ?? null;
  /**
   * Identidad de la PIEZA que se está mirando. `slugForCanvas` cae al nombre visible solo si
   * el canvas todavía no tiene slug (canvas viejo sin backfillear): así el renderer no
   * depende del rótulo, que es justo lo que se renombra.
   *
   * ⚠ `null` mientras se mira el RESUMEN, y eso hace el trabajo pesado: todo lo que cuelga de
   * un documento —su CTA, su chat, su «¿Qué es esto?», su renderer— se apaga solo, en vez de
   * pedir un `&& !enResumen` en once lugares, que son once oportunidades de olvidarse uno.
   * Los dos que NO se apagan con un slug vacío —la grilla genérica y el botón de PDF— llevan
   * el gate escrito a mano, porque para ellos "sin slug" significa otra cosa.
   */
  const activeSlug = visible && !enResumen ? (piezaSinCanvas ?? (activeCanvas ? slugForCanvas(activeCanvas) : null)) : null;
  /* ── ARTEFACTOS (etapa V3) ──────────────────────────────────────────────────────────────────
     La COPIA que se mira, si es una (null en el documento de siempre y en todo lo demás), y el TIPO del documento abierto
     cuando admite copias: con él va la barra del nombre, el estado y el enlace, también sobre el documento de siempre. */
  const copiaActiva = visible && !enResumen && !piezaSinCanvas && activeCanvas && esCopia(activeCanvas) ? activeCanvas : null;
  const tipoActivo = visible && !enResumen && !piezaSinCanvas && activeCanvas ? tipoDelDocumento(activeCanvas) : null;
  const conBarraDeArtefacto = !!tipoActivo && admiteCopias(tipoActivo) && !!activeCanvas;
  /* Una copia de Exploración o de Cuestionarios abre su herramienta: no es un documento del motor. */
  const copiaDelMotor = copiaActiva && !tipoDeArtefacto(tipoActivo)?.sinDuplicar ? copiaActiva : null;
  const esExploracionAbierta = activeSlug === "exploration" || tipoActivo === "exploration";
  /** «Nuevo artefacto» / «Crear otra…»: abierto, y con qué tipo (y plantilla) ya elegido. Sin tipo, todos los tipos. */
  const [nuevoArtefacto, setNuevoArtefacto] = useState<{ tipo: string | null; plantilla?: string } | null>(null);
  /** El acceso al portal del cliente, si el kickoff lo pide y sigue pendiente: alerta en el Resumen e ícono en su fila. */
  const { acceso: accesoAlPortal, setAcceso: setAccesoAlPortal } = useAccesoAlPortal(projectId, enResumen);
  /* Los Cuestionarios están en el riel con las mismas condiciones en que se veían cuando colgaban de la
     fila «Exploración»: con la Exploración en el proyecto (o con algún cuestionario ya armado). No se
     activan: si no corresponden, no se listan. */
  const conCuestionarios = canvases.some((c) => slugForCanvas(c) === "exploration") || (estadoCuestionarios?.total ?? 0) > 0;
  const estadoDeLaFilaDeCuestionarios = conCuestionarios ? (estadoCuestionarios?.enviado ? "generada" : "vacia") : undefined;
  // Las filas del riel salen del FLUJO (lib/flow), no de la lista de canvases.
  /* Un SERVICIO RECURRENTE se lleva como cualquier proyecto (Elías, 31 oct): la misma barra, y lo que cambia es que sus
     etapas son un ciclo. Lo dice su fila de pipelines. */
  const esRecurrente = !!resolvePipeline(hubspotPipelineId ?? null)?.servicioRecurrente;
  const pieceRows = useMemo(
    () =>
      buildPieceRows(canvases, {
        sinCanvas: { [PIEZA_CUESTIONARIOS]: estadoDeLaFilaDeCuestionarios },
      }),
    [canvases, estadoDeLaFilaDeCuestionarios],
  );
  /** ¿Es una pieza que no vive en un canvas (Cuestionarios)? Se abre por su slug. */
  const esSinCanvas = useCallback((slug: string) => pieceBySlug(slug)?.hasCanvas === false, []);
  /* El kickoff generado antes de que el proyecto fuera recurrente (M1, 2026-10-24): no cuenta el método por ciclos. */
  const kickoffAnterior = esRecurrente && !!estadoCiclo?.arranque?.kickoffAnteriorAlServicio;
  /** Ocultar o mostrar una pieza del riel: se ve al instante y vuelve atrás si no se pudo guardar. */
  const alternarOculta = useCallback(
    async (slug: string, oculta: boolean) => {
      const antes = piezasOcultas;
      setPiezasOcultas((l) => (oculta ? [...l.filter((x) => x !== slug), slug] : l.filter((x) => x !== slug)));
      try {
        const r = await fetch(`/api/projects/${projectId}/piezas-ocultas`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ slug, oculta }),
        });
        const j = await r.json().catch(() => null);
        if (!r.ok) throw new Error(j?.error ?? "No se pudo guardar.");
        if (Array.isArray(j?.piezasOcultas)) setPiezasOcultas(j.piezasOcultas as string[]);
      } catch (e) {
        setPiezasOcultas(antes);
        toast.error(e instanceof Error ? e.message : "No se pudo guardar.");
      }
    },
    [piezasOcultas, projectId, toast],
  );
  // Qué piezas ya tienen algo escrito — lo mira `pieceReadiness` para avisar cuando a una
  // pieza le faltan sus pasos previos.
  const piezasConContenido = pieceRows.filter((r) => r.state === "generada").map((r) => r.slug);
  /* ⛔ MIENTRAS EL CRONOGRAMA ESPERA A LA IA, NO SE CAMBIA DE PIEZA (2026-09-24). Las esperas de
     «Regenerar todo» y de «Regenerar» una fase eran una ventana que tapaba toda la página; Elías
     pidió el aviso en el cronograma y no encima, así que el resto de la pantalla quedó libre.
     Cambiar de pieza desmonta el cronograma, y la propuesta que se estaba armando —ya pagada— se
     pierde: la vista previa no se guarda en ningún lado. El cronograma avisa con `onOcupado`. */
  const [cronogramaOcupado, setCronogramaOcupado] = useState(false);
  // Update URL when canvas changes (no page reload)
  const switchCanvas = useCallback((canvasId: string) => {
    if (cronogramaOcupado) return;
    /* ⛔ Cambiar de documento NO prende el esqueleto del panel. `loading` significa una sola cosa:
       «la lista de documentos todavía no volvió», y lo apaga un efecto que depende SOLO de
       `listLoaded`, que después de la primera carga ya no cambia. Un `setLoading(true)` acá dejaba
       la pantalla en el esqueleto para siempre (visto en producción el 2026-09-28, tras 14b8c920:
       antes lo apagaba el fetch de las tarjetas del Resumen viejo, que se retiró). Cada documento
       pinta su propio esqueleto mientras carga. Guarda: lib/flow/resumen-del-proyecto.test.ts. */
    /* ⚠ El bail-out temprano mira TAMBIÉN de dónde se viene: volver al mismo documento
       desde el resumen es un cambio de vista aunque el id no cambie, y con el `return`
       viejo el click no hacía nada. */
    if (canvasId === activeCanvasId && !enResumen && !piezaSinCanvas) return;
    setEnResumen(false);
    setPiezaSinCanvas(null);
    setActiveCanvasId(canvasId);
    // La sesión abierta de la Exploración (`?sesion=`) es de esa pieza: al cambiar de pieza deja de nombrarse.
    const url = sinLaSesion(new URL(window.location.href));
    /* SIEMPRE se escribe el `?canvas=`, incluso para el canvas por defecto: la URL sin el
       parámetro ya significa otra cosa —el resumen—, así que omitirlo mandaría al kickoff
       a una dirección que abre el resumen. */
    url.searchParams.set("canvas", canvasId);
    router.replace(url.pathname + url.search, { scroll: false });
  }, [router, activeCanvasId, cronogramaOcupado, enResumen, piezaSinCanvas]);

  /** Abrir una pieza que no vive en un canvas (los Cuestionarios): la URL la nombra por su slug. */
  const abrirPiezaSinCanvas = useCallback((slug: string) => {
    if (cronogramaOcupado) return;
    setEnResumen(false);
    setPiezaSinCanvas(slug);
    const url = sinLaSesion(new URL(window.location.href));
    url.searchParams.set("canvas", slug);
    router.replace(url.pathname + url.search, { scroll: false });
  }, [router, cronogramaOcupado]);

  /** Volver al resumen: la URL pierde el `?canvas=`, que es exactamente lo que lo define. */
  const irAlResumen = useCallback(() => {
    if (cronogramaOcupado) return;
    setEnResumen(true);
    setPiezaSinCanvas(null);
    const url = sinLaSesion(new URL(window.location.href));
    url.searchParams.delete("canvas");
    router.replace(url.pathname + url.search, { scroll: false });
  }, [router, cronogramaOcupado]);

  /* Ir al Resumen Y bajar a un ancla que vive ahí (el bloque «Etapa» del widget). El scroll espera a
     que el Resumen se vea: con el widget oculto, `scrollIntoView` no mueve nada. */
  const [anclaPendiente, setAnclaPendiente] = useState<string | null>(null);
  const irAlResumenEn = useCallback((ancla: string) => {
    if (cronogramaOcupado) return;
    setAnclaPendiente(ancla);
    irAlResumen();
  }, [irAlResumen, cronogramaOcupado]);
  useEffect(() => {
    if (!enResumen || !anclaPendiente) return;
    document.getElementById(anclaPendiente)?.scrollIntoView({ behavior: "smooth", block: "start" });
    setAnclaPendiente(null);
  }, [enResumen, anclaPendiente]);

  // `canvasFromUrl` en un ref (no en las deps de `refetchCanvases`): `switchCanvas`
  // reescribe el `?canvas=` en cada click de tab, así que si el callback dependiera
  // de ese valor cambiaría de identidad en cada click → el effect de abajo dispararía
  // un refetch innecesario por cada cambio de tab. El ref deja leer el valor vigente
  // sin atarle la identidad del callback.
  const canvasFromUrlRef = useRef(canvasFromUrl);
  useEffect(() => { canvasFromUrlRef.current = canvasFromUrl; }, [canvasFromUrl]);

  // Fetch (o REFETCH) la lista de canvases. PRESERVA la selección activa: al
  // refrescar (ej: el handoff auto-creó "Desarrollo") no queremos saltar de canvas.
  // Solo elige uno si aún no hay activo (primer load), respetando el ?canvas de la URL.
  const refetchCanvases = useCallback(() => {
    return fetch(`/api/projects/${projectId}/canvases`)
      .then((r) => r.json())
      .then((d) => {
        const list: CanvasMeta[] = d.canvases ?? [];
        setCanvases(list);
        setEstadoCuestionarios((d.cuestionarios as EstadoDeCuestionarios | null | undefined) ?? null);
        setCuestionariosLeidos(true);
        setEstadoCiclo((d.ciclo as CicloParaElRiel | null | undefined) ?? null);
        if (Array.isArray(d.piezasOcultas)) setPiezasOcultas(d.piezasOcultas as string[]);
        if (Array.isArray(d.ordenDelRiel)) setOrdenDelRiel(d.ordenDelRiel as string[]);
        if (Array.isArray(d.archivados)) setArchivados(d.archivados as string[]);
        setSelectorKickoff((d.selectorKickoff as { sinTocar: boolean; plantillaDelServicio: string | null } | null | undefined) ?? null);
        setExploracionAbierta(d.exploracionAbierta === true);
        setActiveCanvasId((prev) => {
          // Selección vigente que sigue existiendo → se mantiene.
          if (prev && list.some((c) => c.id === prev)) return prev;
          if (list.length === 0) return prev;
          const fromUrl = buscarCanvasDeLaUrl(list, canvasFromUrlRef.current);
          return fromUrl ? fromUrl.id : list[0].id;
        });
      })
      .catch(() => {})
      // Pase lo que pase, la consulta terminó. Antes el loading colgaba de
      // `canvases.length > 0`: con la lista vacía —o con este `.catch` comiéndose un
      // error de red— la pantalla quedaba en esqueleto PARA SIEMPRE, sin timeout y sin
      // forma de recuperarse. Y a partir de F2 la lista puede quedar vacía a propósito.
      .finally(() => setListLoaded(true));
  }, [projectId, buscarCanvasDeLaUrl]);

  /* ── LAS NOVEDADES DE LAS REUNIONES (memoria de la cuenta, etapa 6) ─────────────────
     Lo que un hecho pendiente de una reunión le propone a un documento con contenido (lib/seguimiento/novedades.ts).
     El listado de canvases ya trae cuántas tiene cada pieza (0 con SEGUIMIENTO_HECHOS apagada o sin el SQL): el detalle
     se pide SOLO si alguna tiene, así con los hechos apagados no hay ni un pedido de más. */
  const [novedades, setNovedades] = useState<Record<string, NovedadesDeLaPieza> | null>(null);
  const [novedadesAbiertas, setNovedadesAbiertas] = useState(false);
  /** Remonta el «Contexto adicional» del documento cuando una novedad le suma su reunión. */
  const [contextoNonce, setContextoNonce] = useState(0);
  const hayNovedadesEnElListado = canvases.some((c) => (c.novedades ?? 0) > 0);
  const cargarNovedades = useCallback(() => {
    fetch(`/api/projects/${projectId}/novedades`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { activas?: boolean; porPieza?: Record<string, NovedadesDeLaPieza> } | null) => {
        if (d) setNovedades(d.activas ? (d.porPieza ?? {}) : {});
      })
      .catch(() => {});
  }, [projectId]);
  useEffect(() => {
    if (hayNovedadesEnElListado) cargarNovedades();
    // Sin novedades en el listado, el detalle viejo se va.
    else setNovedades(null);
  }, [hayNovedadesEnElListado, cargarNovedades, canvasRefreshSignal]);
  const novedadesCambiaron = useCallback(() => {
    cargarNovedades();
    void refetchCanvases();
    bumpGpsRefresh();
  }, [cargarNovedades, refetchCanvases, bumpGpsRefresh]);
  /** Cuántas novedades tiene una pieza: el detalle si ya llegó; si no, el número del listado. */
  const nNovedades = useCallback(
    (slug: string): number => (novedades ? (novedades[slug]?.items.length ?? 0) : (canvases.find((c) => c.slug === slug)?.novedades ?? 0)),
    [novedades, canvases],
  );
  /** El acuerdo del chat que llevaba novedades se aplicó: quedan usadas (la misma ruta que «Listo»). */
  const usarNovedadesDelChat = useCallback(
    async (lista: NovedadEnElTurno[]) => {
      let alguna = false;
      for (const n of lista) {
        for (const id of n.hechoIds) {
          const r = await fetch(`/api/projects/${projectId}/novedades/${encodeURIComponent(id)}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ accion: "usar", pieza: n.pieza }),
          }).catch(() => null);
          if (r?.ok) alguna = true;
        }
      }
      if (alguna) {
        toast.success("La novedad de la reunión quedó usada.");
        novedadesCambiaron();
      }
    },
    [projectId, toast, novedadesCambiaron],
  );

  const [activando, setActivando] = useState<string | null>(null);

  /**
   * Activar una pieza desde el `+`. Crea el documento VACÍO y lleva ahí: generar es un
   * segundo clic a propósito — disparar un agente sin que nadie lo pida gasta tokens y,
   * sobre una pieza que ya tuviera contenido, lo pisaría.
   */
  const activarPieza = useCallback(async (slug: string) => {
    setActivando(slug);
    try {
      const res = await fetch(`/api/projects/${projectId}/pieces/${slug}`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.message ?? "No se pudo activar la pieza.");
        return;
      }
      await refetchCanvases();
      if (visible) switchCanvas(data.canvasId);
      else onAbrirDesdeOculto?.(data.canvasId);
      if (data.outcome === "reactivada") {
        toast.info(`${data.label} vuelve a estar activa — su contenido sigue ahí.`);
      }
    } catch {
      toast.error("No se pudo activar la pieza.");
    } finally {
      setActivando(null);
    }
  }, [projectId, refetchCanvases, switchCanvas, toast, visible, onAbrirDesdeOculto]);

  /** Cambia el nombre de un documento. Sin canvas son los Cuestionarios de siempre: toman uno, con sus cuestionarios adentro. */
  /** Ordenar arrastrando en la lista: se ve al instante y vuelve atrás si no se pudo guardar. */
  const ordenarElGrupo = useCallback(
    async (filasDelGrupo: { slug: string; canvasId?: string | null }[]) => {
      const claves = filasDelGrupo.map((f) => f.slug);
      setOrdenDelRiel((o) => conOrdenDelGrupo(o, claves));
      try {
        const documentos = filasDelGrupo.map((f) => pieceRows.find((r) => r.slug === f.slug)?.canvasId).filter((id): id is string => !!id);
        const r = await fetch(`/api/projects/${projectId}/orden-del-riel`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ claves, documentos }),
        });
        const j = await r.json().catch(() => null);
        if (!r.ok) throw new Error(j?.error ?? "No se pudo guardar el orden.");
        if (Array.isArray(j?.ordenDelRiel)) setOrdenDelRiel(j.ordenDelRiel as string[]);
      } catch (e) {
        // Vuelve a lo guardado (no a una foto de antes: otro arrastre pudo guardarse mientras tanto).
        void refetchCanvases();
        toast.error(e instanceof Error ? e.message : "No se pudo guardar el orden.");
      }
    },
    [pieceRows, projectId, refetchCanvases, toast],
  );
  const renombrar = useCallback(
    async (canvasId: string | null, nombre: string): Promise<boolean> => {
      const r = await fetch(`/api/projects/${projectId}/artefactos${canvasId ? `/${canvasId}` : ""}`, {
        method: canvasId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(canvasId ? { nombre } : { tipo: TIPO_CUESTIONARIOS, nombre, conLosSueltos: true }),
      }).catch(() => null);
      if (!r?.ok) {
        toast.error("No se pudo cambiar el nombre.");
        return false;
      }
      const j = canvasId ? null : ((await r.json().catch(() => null)) as { canvasId?: string } | null);
      await refetchCanvases();
      if (j?.canvasId && visible && piezaSinCanvas === PIEZA_CUESTIONARIOS) switchCanvas(j.canvasId);
      return true;
    },
    [piezaSinCanvas, projectId, refetchCanvases, switchCanvas, toast, visible],
  );

  /* Archivar lo que no tiene barra (12 nov): el cronograma y los Cuestionarios de siempre. Los Cuestionarios no tienen
     documento: primero toman uno con sus cuestionarios adentro, como al cambiarles el nombre, y ese se archiva. */
  const archivo = useArchivarArtefacto({
    projectId,
    onArchivada: () => {
      void refetchCanvases();
      irAlResumen();
    },
    onRecuperada: () => refetchCanvases(),
  });
  const crearLaTandaDeCuestionarios = useCallback(async (): Promise<string | null> => {
    const r = await fetch(`/api/projects/${projectId}/artefactos`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tipo: TIPO_CUESTIONARIOS, nombre: pieceLabel(PIEZA_CUESTIONARIOS), conLosSueltos: true }),
    }).catch(() => null);
    const j = r?.ok ? ((await r.json().catch(() => null)) as { canvasId?: string } | null) : null;
    return j?.canvasId ?? null;
  }, [projectId]);

  // Primer load + refetch cuando la señal genérica de canvases bumpea (canvas
  // auto-creado por un agente). La señal es el punto de escalabilidad: cualquier
  // flujo que cree/borre un canvas la bumpea y el panel se re-sincroniza sin recargar.
  useEffect(() => {
    void refetchCanvases();
  }, [refetchCanvases, canvasRefreshSignal]);

  /* Al entrar o salir de los Cuestionarios se relee el listado: es lo que trae su estado («enviado»,
     «respondido 1 de 2»). Publicar, ocultar o cerrar uno pasa adentro de CuestionarioPanel, que avisa con
     `onCambio` (abajo): la fila del riel y el «Qué sigue» se ponen al día sin salir de la pieza. */
  const piezaSinCanvasPrevia = useRef(piezaSinCanvas);
  useEffect(() => {
    if (piezaSinCanvasPrevia.current === piezaSinCanvas) return;
    piezaSinCanvasPrevia.current = piezaSinCanvas;
    void refetchCanvases();
  }, [piezaSinCanvas, refetchCanvases]);
  const cuestionariosCambiaron = useCallback(() => {
    void refetchCanvases();
  }, [refetchCanvases]);
  /* «Pasar a recurrente» mueve también la tarjeta de la etapa del Resumen, que lee el GPS: sin esto quedaba diciendo lo
     de antes hasta recargar. */
  const cicloCambio = useCallback(() => {
    bumpGpsRefresh();
    void refetchCanvases();
  }, [refetchCanvases, bumpGpsRefresh]);

  /* Una dirección con `?canvas=questionnaires` en un proyecto donde la pieza no corresponde (sin Exploración y sin
     ningún cuestionario: Desarrollo, Web) vuelve al Resumen, como un documento que no existe. Se decide recién con el
     estado de los Cuestionarios en la mano: antes, un proyecto con cuestionarios pero sin Exploración se iría solo. */
  useEffect(() => {
    if (piezaSinCanvas !== PIEZA_CUESTIONARIOS || !listLoaded || !cuestionariosLeidos || conCuestionarios) return;
    irAlResumen();
  }, [piezaSinCanvas, listLoaded, cuestionariosLeidos, conCuestionarios, irAlResumen]);

  /* El esqueleto se apaga cuando VOLVIÓ la consulta de la lista, no cuando la lista trae
     algo: un proyecto sin piezas es un estado válido y antes se quedaba cargando para
     siempre. Acá colgaba también el fetch de los «cards» del Resumen viejo, retirado el
     2026-09-27 con el resto de ese subsistema. */
  useEffect(() => {
    if (listLoaded) setLoading(false);
  }, [listLoaded]);

  /* LA PANTALLA SIGUE A LA URL (2026-09-28). `enResumen` y el documento activo se calculaban una
     sola vez al montar, así que un cambio de URL que no pasaba por el desplegable (la pestaña de
     otro proyecto, que monta este panel con el `?canvas=` del anterior todavía puesto, o un enlace
     del centro de corridas) dejaba la pantalla en un documento con la URL diciendo «Resumen».
     Corre cuando cambia el parámetro y cuando llega la lista; la lista se lee por ref para que un
     refetch de fondo no vuelva a aplicar la URL encima de un clic que todavía no la escribió.
     Mientras el cronograma espera a la IA no se mueve, igual que el desplegable. */
  const canvasesRef = useRef(canvases);
  useEffect(() => { canvasesRef.current = canvases; }, [canvases]);
  useEffect(() => {
    if (cronogramaOcupado || urlDeOtroProyecto) return;
    const vista = vistaDeLaUrl(canvasesRef.current, canvasFromUrl, listLoaded);
    if (vista.tipo === "esperar") return;
    setPiezaSinCanvas(vista.tipo === "pieza" ? vista.slug : null);
    if (vista.tipo === "resumen") {
      setEnResumen(true);
      return;
    }
    setEnResumen(false);
    if (vista.tipo === "documento") setActiveCanvasId(vista.canvasId);
  }, [canvasFromUrl, listLoaded, cronogramaOcupado, urlDeOtroProyecto]);

  /* ── LO QUE EL RESUMEN Y EL PANEL SE CUENTAN (rediseño del 2026-10-04) ─────────────
     El widget del Resumen calcula la etapa, el «Qué sigue» del proyecto y la anotación de cada
     pieza; los devuelve por el contexto para el riel y para el panel de un documento al día. Los
     setters comparan antes de escribir: el widget los llama en cada cambio de sus datos, y un
     objeto nuevo con el mismo contenido re-renderizaría el panel en bucle. */
  const [etapaMeta, setEtapaMeta] = useState<string | null>(null);
  const [queSigueProyecto, setQueSigueProyecto] = useState<QueSigueDelProyecto | null>(null);
  const [avisosDePiezas, setAvisosDePiezas] = useState<Record<string, AvisoDePieza>>({});
  const onQueSigue = useCallback((q: QueSigueDelProyecto | null) => {
    setQueSigueProyecto((prev) => (JSON.stringify(prev) === JSON.stringify(q) ? prev : q));
  }, []);
  const onAvisosDePiezas = useCallback((a: Record<string, AvisoDePieza>) => {
    setAvisosDePiezas((prev) => (JSON.stringify(prev) === JSON.stringify(a) ? prev : a));
  }, []);
  const piezasParaQueSigue = useMemo<PiezaParaQueSigue[]>(
    () =>
      pieceRows.map((r) => ({
        slug: r.slug,
        etiqueta: r.label,
        estado: r.state,
        stale: !!r.stale,
        novedades: nNovedades(r.slug),
        tipo: r.tipo,
        // Lo que el equipo archivó no se vuelve a pedir: sin documento en su lugar, la fila no cuenta.
        archivada: !r.canvasId && archivados.includes(r.slug),
      })),
    [pieceRows, nNovedades, archivados],
  );
  const abrirPieza = useCallback(
    (slug: string) => {
      // Las piezas sin canvas (Cuestionarios) se abren por su slug y nunca se «activan».
      if (esSinCanvas(slug)) {
        if (visible) abrirPiezaSinCanvas(slug);
        else onAbrirDesdeOculto?.(slug);
        return;
      }
      const row = pieceRows.find((r) => r.slug === slug);
      if (!row) return;
      if (row.canvasId) switchCanvas(row.canvasId);
      else void activarPieza(slug);
    },
    [pieceRows, switchCanvas, activarPieza, visible, abrirPiezaSinCanvas, onAbrirDesdeOculto, esSinCanvas],
  );
  /** Para el «Qué sigue» recomendado de los Cuestionarios. null = la pieza no está o su estado no llegó. */
  const cuestionariosParaQueSigue = useMemo(
    () =>
      conCuestionarios && estadoCuestionarios
        ? { publicados: estadoCuestionarios.publicados, descartada: estadoCuestionarios.sugerenciaDescartada }
        : null,
    [conCuestionarios, estadoCuestionarios],
  );
  /** «Ahora no» solo a quien puede escribir los cuestionarios: a los demás el PATCH les respondería 403. */
  const puedeDescartarCuestionarios = estadoCuestionarios?.puedeEditar === true;
  /** «Ahora no» de «Manda los cuestionarios al cliente»: se guarda en el canvas del Kickoff, sin SQL. */
  const descartarCuestionarios = useCallback(async () => {
    try {
      const res = await fetch(`/api/projects/${projectId}/cuestionarios-sugerencia`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ descartada: true }),
      });
      if (!res.ok) throw new Error();
      setEstadoCuestionarios((e) => (e ? { ...e, sugerenciaDescartada: true } : e));
      toast.info("Listo: no te lo vuelvo a sugerir. Los cuestionarios siguen en la lista.");
    } catch {
      toast.error("No se pudo guardar. Prueba de nuevo.");
    }
  }, [projectId, toast]);
  /** Abre la pieza con su franja de novedades desplegada (el «Qué sigue» de las novedades). */
  const abrirNovedades = useCallback(
    (slug: string) => {
      setNovedadesAbiertas(true);
      abrirPieza(slug);
    },
    [abrirPieza],
  );
  const contextoDelResumen = useMemo<ContextoDelResumen>(
    () => ({
      slotDelPanel: enResumen ? slotDelPanel : null,
      queSigueOcupado,
      piezas: piezasParaQueSigue,
      abrirPieza,
      abrirNovedades,
      abrirNuevoArtefacto: (tipo: string, plantilla?: string) => setNuevoArtefacto({ tipo, plantilla }),
      cuestionarios: cuestionariosParaQueSigue,
      ciclo: esRecurrente ? estadoCiclo : null,
      onCicloCambio: cicloCambio,
      descartarCuestionarios: puedeDescartarCuestionarios ? () => void descartarCuestionarios() : undefined,
      aLaVista: visible && enResumen,
      proyectoVisible: visible,
      onEtapa: setEtapaMeta,
      onQueSigue,
      onAvisosDePiezas,
    }),
    [enResumen, slotDelPanel, queSigueOcupado, piezasParaQueSigue, abrirPieza, abrirNovedades, cuestionariosParaQueSigue, esRecurrente, estadoCiclo, cicloCambio, descartarCuestionarios, puedeDescartarCuestionarios, visible, onQueSigue, onAvisosDePiezas],
  );

  // El recorrido de la pieza abierta (el cronograma o la exploración): el botón «Recorrido» de la
  // cabecera ofrece ese en vez del de la ficha. Va antes del retorno temprano: es un hook.
  usePantallaDelRecorrido(
    activeSlug === "timeline"
      ? "ficha-cronograma"
      : activeSlug === "exploration"
        ? "ficha-exploracion"
        : activeSlug === PIEZA_CUESTIONARIOS
          ? "ficha-cuestionarios"
          : null,
  );

  // La MISMA pieza que pinta app/(shell)/clients/[id]/loading.tsx: el RSC y este gate
  // client-side se ven uno tras otro, así que tienen que hablar el mismo vocabulario.
  if (loading) return visible ? <WorkspaceSkeleton /> : null;

  /* El documento que se mira, con su estado en el flujo: decide el aviso del título y si el botón
     del agente va en la fila del título o en el «Qué sigue» del panel. */
  const filaActiva = !enResumen && !piezaSinCanvas && activeCanvasId ? (pieceRows.find((r) => r.canvasId === activeCanvasId) ?? null) : null;
  const readinessActiva = filaActiva
    ? pieceReadiness(filaActiva.slug, { tags: tags ?? [], piezasConContenido, hubspotPipelineId: hubspotPipelineId ?? null })
    : null;
  /* El diagnóstico sin generar y sin plantilla elegida se genera desde su selector (2026-10-23,
     components/canvas/ElegirPlantilla.tsx): el botón de arriba generaría con la plantilla de siempre sin que nadie la
     eligiera. Con la plantilla anotada («Escribirlo yo», o ya generado), el botón vuelve y genera con la suya. */
  // La planificación también, desde el 2026-10-27 (I2: la completa y la esencial), y el kickoff desde el 2026-10-30.
  const diagnosticoSinGenerar =
    (activeSlug === "kickoff"
      ? selectorKickoff?.sinTocar === true
      : activeSlug === "diagnosis" || activeSlug === "planning") &&
    !!filaActiva &&
    filaActiva.state !== "generada" &&
    !plantillaDelDocumento(activeSlug ?? "", activeCanvas?.sections)?.guardada;
  /* El kickoff sin generar: el de siempre o el del servicio recurrente (Elías, 2026-10-30). */
  const selectorDelKickoff =
    diagnosticoSinGenerar && activeSlug === "kickoff" && activeCanvasId ? (
      <ElegirPlantilla
        slug="kickoff"
        clientId={clientId}
        projectId={projectId}
        canvasId={activeCanvasId}
        agentId={CANVAS_PRIMARY_AGENT.kickoff.agentId}
        soloPlantilla={selectorKickoff?.plantillaDelServicio ?? null}
        onGenerado={() => {
          setAgentNonce((n) => n + 1);
          bumpGpsRefresh();
          void refetchCanvases();
        }}
      />
    ) : null;
  const botonDelAgente =
    activeCanvas && CANVAS_PRIMARY_AGENT[activeSlug ?? ""] && activeSlug !== "exploration" && !diagnosticoSinGenerar ? (
      <CanvasAgentButton
        clientId={clientId}
        projectId={projectId}
        agentId={CANVAS_PRIMARY_AGENT[activeSlug ?? ""].agentId}
        canvasId={activeCanvasId}
        label={CANVAS_PRIMARY_AGENT[activeSlug ?? ""].label}
        async={CANVAS_PRIMARY_AGENT[activeSlug ?? ""].async}
        appearance={filaActiva?.state === "generada" && !filaActiva.stale ? "ghost" : "primary"}
        /* Mismo cierre que el CTA de la fila del riel, incluido el refetch: sin él, generar desde
           acá dejaba la pieza en «Generar» y las siguientes avisando "Antes: …" sobre algo que ya
           estaba hecho. El documento se veía bien y el mapa del flujo mentía hasta recargar. */
        onDone={() => {
          setAgentNonce((n) => n + 1);
          bumpGpsRefresh();
          void refetchCanvases();
        }}
      />
    ) : null;
  /* Las secciones con el rótulo de hoy: un diagnóstico de antes trae guardada la «Política rectora» (2026-10-23). */
  const seccionesConRotuloVigente = (activeCanvas?.sections ?? []).map((s) => ({ ...s, label: rotuloVigente(activeSlug, s.key, s.label) }));
  /** La franja del marco dice si el documento abierto se publica al cliente (registro de piezas). */
  const loVeElCliente = !!(activeSlug && pieceBySlug(activeSlug)?.clientFacing);
  /** Los documentos con «Contexto adicional» propio (lib/contexto/documento.ts). */
  const docConContexto = !enResumen ? documentoConContexto(activeSlug) : null;
  const ctaEnElPanel =
    !!slotDelPanel && !queSigueOcupado && !!botonDelAgente && !!filaActiva && (filaActiva.state !== "generada" || !!filaActiva.stale);
  const queSigueParaElDocumento = queSigueProyecto
    ? {
        texto: queSigueProyecto.texto,
        accion:
          queSigueProyecto.accion?.tipo === "pieza" ? (
            <BotonAzul onClick={() => abrirPieza((queSigueProyecto.accion as { slug: string }).slug)}>
              Abrir «{queSigueProyecto.accion.etiqueta}» →
            </BotonAzul>
          ) : queSigueProyecto.accion?.tipo === "cuestionarios" ? (
            <div className="flex flex-wrap items-center gap-3">
              {activeSlug !== PIEZA_CUESTIONARIOS && (
                <BotonAzul onClick={() => abrirPieza(PIEZA_CUESTIONARIOS)}>Abrir «{queSigueProyecto.accion.etiqueta}» →</BotonAzul>
              )}
              {puedeDescartarCuestionarios && <BotonEnlace onClick={() => void descartarCuestionarios()}>Ahora no</BotonEnlace>}
            </div>
          ) : queSigueProyecto.accion?.tipo === "novedades" ? (
            <BotonAzul onClick={() => abrirNovedades((queSigueProyecto.accion as { slug: string }).slug)}>
              Revisar las novedades de «{queSigueProyecto.accion.etiqueta}»
            </BotonAzul>
          ) : queSigueProyecto.accion ? (
            <BotonBlanco onClick={irAlResumen}>Ir al Resumen</BotonBlanco>
          ) : null,
      }
    : null;

  return (
    /* El editor de un canvas puede tener cambios EN PANTALLA que aún no guardó y que cambian
       lo que sale impreso (el ojo de "no visible" del kickoff es staged). Este proveedor es
       el canal por el que se lo cuenta al botón de exportar — ver PrintStaging.tsx. */
    <PrintStagingProvider>
    {/* Envuelve los workspaces Y el cajón: el chat necesita alcanzar el aplicador de la pieza
        activa, que se monta más adentro. */}
    <AplicadorDeDocumentoProvider>
    {/* El botón «Cambiar» de cada sección vive adentro del motor y pide el chat por acá. Los
        ocho documentos lo heredan sin tocar ninguno — y la vista del cliente y el PDF, que montan
        el mismo motor, no lo pintan porque no tienen proveedor. */}
    <ChatDeSeccionProvider onAbrir={abrirChat}>
    {/* ⚠ La disponibilidad se DECLARA desde adentro, nunca por prop del proveedor: mientras era
        una prop, el proveedor tenía que bajar hasta donde vive ese estado y el cajón quedaba
        afuera. Ver `chat-de-seccion.tsx`. Acá el panel ya tiene el dato, así que la línea va
        pegada al proveedor — pero por el mismo canal que usan los otros dos documentos. */}
    <ChatDeSeccionDisponible
      cuando={!!activeSlug && puedeConversar(activeSlug, piezasConContenido.includes(activeSlug ?? ""))}
    />
    <div hidden={!visible} className="space-y-5 px-8 pb-10 pt-6">
      {/* La sección "Ciclo de vida" se PLEGÓ dentro del widget (2026-07-30): la etapa vive en el
          bloque "Etapa" del Resumen, con el ancla `#proyecto-etapa`. `ProjectLifecyclePanel` NO se
          borró: queda parqueado junto al motor, para evaluarlo con las alarmas nuevas. */}

      {/* ── LAS PIEZAS, EN EL RIEL ─────────────────────────────────────────────────
          El desplegable de piezas se mudó al riel de la ficha (rediseño del 2026-10-04): cuelgan
          de la fila del proyecto, con su estado a la vista. El desplegable es el MAPA DEL FLUJO, no
          la lista de lo que existe: las piezas del recorrido, tenga el proyecto las que tenga. El
          rótulo sale del REGISTRO, no del nombre guardado en la base. */}
      {slotDePiezas &&
        createPortal(
          <PiezasDelRiel
            resumen={{
              activa: visible && enResumen,
              meta: etapaMeta,
              onClick: () => (visible ? irAlResumen() : onAbrirDesdeOculto?.(null)),
              alerta: accesoAlPortal?.falta ? "Falta el acceso al portal de HubSpot del cliente" : null,
            }}
            grupoDelResumen={GRUPO_HERRAMIENTAS}
            filas={ordenarPorGrupo(pieceRows, ordenDelRiel).map((row): FilaDelRielDePiezas => {
              // ¿Esta pieza le corresponde a este proyecto, y están sus pasos previos?
              // Nunca bloquea: informa (lib/flow/piece-readiness).
              const readiness = pieceReadiness(row.slug, {
                tags: tags ?? [],
                piezasConContenido,
                hubspotPipelineId: hubspotPipelineId ?? null,
              });
              const avisoDelResumen = avisosDePiezas[row.slug];
              // Una copia va en el grupo de su tipo (etapa V3): su slug de fila es `copia:<id>`.
              const grupo = grupoDelRiel(row.tipo ?? row.slug);
              const oculta = piezasOcultas.includes(row.slug);
              const activaLaFila = visible && !enResumen && !piezaSinCanvas && row.canvasId !== null && row.canvasId === activeCanvasId;
              // Los Cuestionarios no tienen canvas: su fila dice cómo van, siempre escrito.
              if (row.slug === PIEZA_CUESTIONARIOS) {
                const activa = visible && !enResumen && piezaSinCanvas === row.slug;
                return {
                  slug: row.slug,
                  etiqueta: row.label,
                  grupo,
                  oculta,
                  renombrable: true,
                  // Sin cuestionarios propios no sale en la lista: se crean en «Nuevo artefacto».
                  estado: !activa && !estadoCuestionarios?.sueltos ? "sin_crear" : row.state === "generada" ? "generada" : "pendiente",
                  activa,
                  aviso: {
                    corto: estadoCuestionarios?.corto ?? "",
                    largo: estadoCuestionarios?.largo ?? "Lo que contesta el cliente: el táctico, el de la escala y el de estrategia.",
                    tono: "neutro",
                  },
                };
              }
              return {
                slug: row.slug,
                etiqueta: row.label,
                grupo,
                oculta,
                tipo: row.tipo,
                // Archivado a propósito (12 nov): el cronograma y el kickoff no vuelven a la lista como «por crear».
                estado:
                  !row.canvasId && archivados.includes(row.slug)
                    ? "sin_crear"
                    : estadoEnElRiel(row.slug === "exploration" && exploracionAbierta ? { ...row, conNombre: true } : row, { activa: activaLaFila }),
                activa: activaLaFila,
                /* El aviso COMPRIMIDO ("Sin tag X" / "Antes: Y"); la frase completa va en el title.
                   Si no, el de «el handoff corrió después»: el encadenado ya NO reescribe solo
                   (borraba ediciones a mano) y sin este renglón el CSE creía que estaba al día.
                   Si no, lo que el Resumen sabe de la pieza («sin subir»). */
                aviso: activando === row.slug
                  ? { corto: "Abriendo…", tono: "neutro" }
                  : row.slug === "kickoff" && kickoffAnterior
                  ? { ...AVISO_KICKOFF_ANTERIOR, tono: "atencion" }
                  : row.esCopia
                  ? row.terminado
                    ? { corto: "terminado", largo: "Terminado: quien lo lee lo toma como acordado", tono: "neutro" }
                    : null
                  : readiness.shortReason
                  ? { corto: readiness.shortReason, largo: readiness.reason ?? undefined, tono: "neutro" }
                  : row.stale
                    ? { corto: "desactualizado", largo: AVISO_DESACTUALIZADA_LARGO, tono: "atencion" }
                    : avisoDelResumen
                      ? avisoDelResumen
                      : null,
                esCopia: row.esCopia,
                canvasId: seRenombra(row.tipo ?? row.slug) ? row.canvasId : null,
                propuesta: row.slug === PIEZA_CRONOGRAMA && propuestaPendiente,
                novedades: nNovedades(row.slug),
                ocupada: activando === row.slug,
              };
            })}
            onRenombrar={renombrar}
            onOrdenar={(filasDelGrupo) => void ordenarElGrupo(filasDelGrupo)}
            porActivarAbiertas={porActivarAbiertas}
            onAlternarPorActivar={() => setPorActivarAbiertas((v) => !v)}
            onElegir={(slug) => {
              if (cronogramaOcupado) {
                toast.info("Espera a que la IA termine en el cronograma para cambiar de pieza.");
                return;
              }
              if (esSinCanvas(slug)) {
                if (visible) abrirPiezaSinCanvas(slug);
                else onAbrirDesdeOculto?.(slug);
                return;
              }
              const row = pieceRows.find((r) => r.slug === slug);
              if (!row) return;
              if (!row.canvasId) {
                if (activando === null) void activarPieza(slug);
                return;
              }
              if (visible) switchCanvas(row.canvasId);
              else onAbrirDesdeOculto?.(row.canvasId);
            }}
            onOcultar={(slug, oculta) => {
              void alternarOculta(slug, oculta);
              // La que se está mirando se va de la lista: la pantalla no se queda en algo que ya no está ahí.
              const abierta = piezaSinCanvas === slug || (!!activeCanvasId && pieceRows.find((r) => r.slug === slug)?.canvasId === activeCanvasId);
              if (oculta && visible && !enResumen && abierta) irAlResumen();
            }}
            slotDeSesiones={setSlotDeSesiones}
            onNuevoArtefacto={() => setNuevoArtefacto({ tipo: null })}
          />,
          slotDePiezas,
        )}

      {/* ── LA FILA DEL TÍTULO ──────────────────────────────────────────────────────
          A la izquierda qué se está mirando; a la derecha lo que se hace con eso. Con el panel de
          la derecha visible, el botón del agente de un documento vacío o desactualizado se muda a
          su «Qué sigue» (un solo botón azul por pantalla). */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          {enResumen ? (
            <>
              <h2 className="text-[22px] font-bold leading-tight text-fg">{nombreDelProyecto ?? "Resumen del proyecto"}</h2>
              <p className="mt-1 text-[13px] text-fg-muted">Cómo va el proyecto y qué se vendió.</p>
            </>
          ) : activeCanvas || piezaSinCanvas ? (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-[22px] font-bold leading-tight text-fg">
                  {/* Un documento renombrado se ve con su nombre (etapa V3); sin renombrar, el de su pieza, como siempre. El
                      nombre va una sola vez y se edita acá mismo (Elías, 30 oct). */}
                  {piezaSinCanvas === PIEZA_CUESTIONARIOS ? (
                    <NombreEditable key="cuestionarios" nombre={pieceLabel(PIEZA_CUESTIONARIOS)} onGuardar={(n) => renombrar(null, n)} />
                  ) : piezaSinCanvas && activeSlug ? (
                    pieceLabel(activeSlug)
                  ) : activeCanvas && seRenombra(tipoActivo) && activeCanvasId ? (
                    <NombreEditable key={activeCanvasId} nombre={nombreDelArtefacto(activeCanvas)} onGuardar={(n) => renombrar(activeCanvasId, n)} />
                  ) : activeCanvas ? (
                    nombreDelArtefacto(activeCanvas)
                  ) : activeSlug ? (
                    pieceLabel(activeSlug)
                  ) : null}
                </h2>
                {/* La exploración es una herramienta de trabajo del equipo, no un documento (2026-10-05). */}
                {esExploracionAbierta && (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-2.5 py-px text-[11px] font-semibold text-fg-secondary">
                    <svg className="h-3 w-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true">
                      <path d="M3 3l18 18M10.6 10.6a2 2 0 002.8 2.8M9.9 5.1A9.7 9.7 0 0112 5c5 0 9 4.5 10 7a13 13 0 01-3.2 4.3M6.6 6.6C4.3 8 2.7 10.2 2 12c1 2.5 5 7 10 7a9.6 9.6 0 004.4-1" />
                    </svg>
                    Interno · el cliente no lo ve
                  </span>
                )}
                {filaActiva?.stale && (
                  <span
                    className="rounded-full border border-warn-line bg-warn-surface px-2 py-0.5 text-[11px] font-medium text-warn-ink"
                    title={AVISO_DESACTUALIZADA_LARGO}
                  >
                    desactualizado
                  </span>
                )}
              </div>
              <p className="mt-1 text-[13px] text-fg-muted">
                {nombreDelProyecto}
                {/* Puerta al manual, en el momento de la duda: va acá porque es donde alguien se
                    pregunta "¿y esto para qué era?", con el slug ya resuelto. */}
                {activeSlug && pieceBySlug(activeSlug) && (
                  <>
                    {nombreDelProyecto ? " · " : ""}
                    <a
                      href={urlDeDocumentoEnManual(activeSlug)}
                      className="text-fg-muted underline-offset-2 transition-colors hover:text-fg hover:underline"
                      title={`Qué es el canvas ${pieceLabel(activeSlug)} y cuándo se usa`}
                    >
                      ¿Qué es esto?
                    </a>
                  </>
                )}
              </p>
            </>
          ) : (
            <h2 className="text-[22px] font-bold leading-tight text-fg">Sin piezas</h2>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {/* CTA por-canvas: ejecuta el agente primario del canvas, anclado junto al
              nombre (reemplaza el pop-up). Handoff/Cronograma tienen su propio CTA. */}
          {!ctaEnElPanel && botonDelAgente}
          {/* El historial de versiones (21 nov, lib/canvas/historial-del-documento-server.ts): en todo
              documento que la IA reescribe, incluido Desarrollo (su CTA viene por portal). */}
          {activeCanvas && activeCanvasId && activeSlug !== "exploration" && (CANVAS_PRIMARY_AGENT[activeSlug ?? ""] || activeSlug === "tech-requirements" || activeSlug === "handoff" || copiaDelMotor) && (
            <HistorialDelDocumento
              base={`/api/projects/${projectId}`}
              projectId={projectId}
              canvasId={activeCanvasId}
              documento={nombreDelArtefacto(activeCanvas)}
              onCambio={() => {
                setAgentNonce((n) => n + 1);
                bumpGpsRefresh();
                void refetchCanvases();
              }}
            />
          )}
          {/* El historial del cronograma (21 nov): sus fotos de siempre, por ahora solo para mirar. */}
          {activeSlug === "timeline" && <HistorialDelCronograma projectId={projectId} />}
          {/* CTAs de los canvas que se los inyectan por portal (Cronograma y Desarrollo) —
              A LA PAR DEL NOMBRE, en el mismo lugar que el CanvasAgentButton de los demás. */}
          {(activeSlug === "timeline" || activeSlug === "tech-requirements") && (
            <div ref={setCanvasHeaderSlot} className="flex items-center gap-2" />
          )}
          {/* Archivar lo que no tiene barra (12 nov): el cronograma y los Cuestionarios de siempre. */}
          {!enResumen && activeSlug === PIEZA_CRONOGRAMA && activeCanvas && activeCanvasId && !copiaActiva && (
            <MenuDeArchivar
              antes={puedePublicarElCronograma ? [{ key: "publicar", label: "Publicar ahora", onSelect: () => setPedidoDePublicar((n) => n + 1) }] : []}
              onArchivar={() => archivo.pedir({ nombre: nombreDelArtefacto(activeCanvas), canvasId: activeCanvasId, esCronograma: true })}
            />
          )}
          {!enResumen && piezaSinCanvas === PIEZA_CUESTIONARIOS && (estadoCuestionarios?.sueltos ?? 0) > 0 && (
            <MenuDeArchivar onArchivar={() => archivo.pedir({ nombre: pieceLabel(PIEZA_CUESTIONARIOS), crear: crearLaTandaDeCuestionarios })} />
          )}
          {archivo.dialogo}
          {/* Aviso (nunca bloqueo): en clientes multi-proyecto, links de IA sin revisar
              pueden mezclar contexto de otro proyecto en el handoff/kickoff. */}
          {(activeSlug === "handoff" || activeSlug === "kickoff") && (
              <UnreviewedSessionsChip projectId={projectId} />
            )}
          {/* Conversar el cambio antes de generarlo. El cronograma tiene el suyo propio (con
              «Aplicar» cableado), así que acá se ofrece para el resto de los documentos. */}
          {activeSlug !== PIEZA_CRONOGRAMA &&
            puedeConversar(activeSlug, piezasConContenido.includes(activeSlug ?? "")) && (
              <button
                onClick={() => setChatAbierto((v) => !v)}
                aria-pressed={chatAbierto}
                className={
                  chatAbierto
                    ? `${BOTON_DE_HERRAMIENTA_ACTIVO} shrink-0`
                    : `${BOTON_DE_HERRAMIENTA} shrink-0`
                }
                title="Conversa el cambio con Nexus antes de generarlo"
              >
                <svg className="h-[15px] w-[15px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true">
                  <path d="M21 12a8 8 0 01-11.6 7.1L4 20l1-4.6A8 8 0 1121 12z" />
                </svg>
                Nexus
              </button>
            )}
          {/* Export PDF. Qué camino toma lo decide el REGISTRO de impresión leyendo la pieza del
              canvas activo. El resumen no se imprime: no es un documento, es la foto de cómo va el
              proyecto — y sus dos piezas (el brief y el handoff) tienen su propio PDF. */}
          {/* Una copia exporta por su id (etapa V3); la exploración, interna, no se imprime. */}
          {copiaDelMotor && activeCanvasId && printDocType(impresionDeLaCopia(tipoActivo)) && (
            <PrintDownloadButton tipo={printDocType(impresionDeLaCopia(tipoActivo))!} docId={projectId} canvasId={activeCanvasId} />
          )}
          {!enResumen && !piezaSinCanvas && activeSlug !== "exploration" && !copiaActiva && (
            <PrintDocButton
              projectId={projectId}
              activeSlug={activeSlug ?? null}
              canvasHref={`/print/canvas/${clientId}/${activeCanvasId ?? "default"}?print=1&projectId=${projectId}`}
            />
          )}
          {/* Acceso del cliente externo (token + contraseña) — PROJECT-LEVEL: las mismas
              credenciales destraban todas las superficies externas (kickoff, cronograma), por eso
              vive acá y no en un canvas. */}
          {/* Los cuestionarios tienen su propio enlace por persona: el acceso del proyecto no va ahí. */}
          {/* Un proyecto de prueba nunca se comparte: sin «Acceso». */}
          {/* Elías, 30 oct: el acceso general va solo en el Resumen; cada documento trae el suyo en su barra. */}
          {/* La Entrega de siempre es la excepción (9 nov, Juan Carlos en Construtecho: «ya no me dan la opción de presentar»):
              no tiene enlace propio (`sinEnlaceElDeSiempre`, lib/artefactos/tipos.ts) y se le muestra al cliente publicándola
              en este acceso; sin el botón en su barra, desde el 30 oct no había cómo hacerlo desde el documento. */}
          {/* El cronograma de siempre, igual (25 nov, Elías con RC Inmobiliaria: «la parte de cronograma debe tener el CTA de
              acceso»): el cliente lo ve en /external/cronograma con este mismo acceso, no con un enlace propio. */}
          {/* Desde el documento, el pop-up se enfoca en ESA parte (25 nov, Elías): su link directo, la contraseña y su
              Publicar u Ocultar; lo demás, plegado. En el Resumen, completo. El requerimiento técnico no lo lleva: ya tiene
              su enlace propio en la barra del documento, como el kickoff, el diagnóstico y la planificación. */}
          {(enResumen || ((activeSlug === "delivery" || activeSlug === PIEZA_CRONOGRAMA) && !copiaActiva)) && !esPrueba && (
            <ExternalAccessButton
              projectId={projectId}
              foco={enResumen ? undefined : activeSlug === "delivery" ? "entrega" : "cronograma"}
            />
          )}
        </div>
      </div>

      {/* El panel de la derecha mientras se mira un documento: su «Qué sigue», de dónde salió y el
          índice de secciones. */}
      {slotDelPanel && !enResumen && !piezaSinCanvas && activeCanvas && activeCanvasId && activeSlug !== "exploration" && (!copiaActiva || copiaDelMotor) &&
        createPortal(
          <PanelDelDocumento
            key={activeCanvasId}
            projectId={projectId}
            canvasId={activeCanvasId}
            etiqueta={nombreDelArtefacto(activeCanvas)}
            grupoDelAgente={activeSlug ? (pieceBySlug(activeSlug)?.agentGroup ?? null) : null}
            generada={filaActiva ? filaActiva.state === "generada" : !!activeCanvas.hasContent}
            desactualizada={!!filaActiva?.stale}
            motivoPrevio={readinessActiva?.reason ?? null}
            accion={ctaEnElPanel ? botonDelAgente : null}
            queSigueDelProyecto={queSigueParaElDocumento}
            queSigueOcupado={queSigueOcupado}
            secciones={seccionesConRotuloVigente}
          />,
          slotDelPanel,
        )}

      {/* ── RESUMEN ────────────────────────────────────────────────────────────────
          Cómo va el proyecto (la etapa, el resumen con fuentes) y el handoff del que sale todo lo
          demás, en dos columnas; el panel de la derecha lo llenan el widget (qué sigue, reuniones,
          pendientes) por el contexto. Vivía ARRIBA de los nueve documentos y por eso se repetía en
          los nueve; acá es una parada del riel. */}
      {/* ⛔ OCULTO, NO DESMONTADO (2026-09-28). Con `{enResumen && …}`, ir a un documento
          desmontaba el widget y el handoff: se perdía el «Generando…» del handoff (y un segundo
          clic lanzaba otra corrida pagada), el widget se quedaba con datos viejos porque los
          avisos de refrescar llegaban cuando no estaba montado, «Generar resumen» se rehabilitaba
          a mitad de la corrida y las exclusiones sin guardar desaparecían. Con `hidden` siguen
          vivos y vuelven como quedaron; se pintan UNA vez, solo en el Resumen. Guarda:
          lib/flow/resumen-del-proyecto.test.ts. */}
      <ProveedorDelResumen value={contextoDelResumen}>
      {enResumen && accesoAlPortal && <AlertaDeAccesoAlPortal projectId={projectId} acceso={accesoAlPortal} onCambio={setAccesoAlPortal} />}
      <div hidden={!enResumen} className="grid items-start gap-4 lg:grid-cols-2">
        <ProjectGPS projectId={projectId} clientId={clientId} />
        {/* La propuesta que se vendió, a un clic, encima del handoff (2 dic 2026). */}
        <div className="flex flex-col gap-4">
          <PropuestaComercialDelProyecto projectId={projectId} visible={enResumen} />
          <ProjectHandoffSection
            projectId={projectId}
            clientId={clientId}
            visible={enResumen}
            servicio={esRecurrente ? (resolvePipeline(hubspotPipelineId ?? null)?.label ?? null) : null}
          />
        </div>
      </div>
      </ProveedorDelResumen>

      {/* Handoff: vista lineal (lectura/curación del CSE, sin grilla) */}
      {activeSlug === "handoff" && activeCanvasId && (
        <CanvasBoundary label="el Handoff">
          <CanvasLinearView destacarKey={HANDOFF_SECCION_PRINCIPAL} projectId={projectId} canvasId={activeCanvasId} />
        </CanvasBoundary>
      )}

      {/* Lo comprado (3 dic, caso Cúprica): arriba del diagnóstico, la Planificación y el cronograma —también de sus
          copias—, el aviso de que el handoff habla de algo que el cliente no compró. Nunca frena. */}
      {!enResumen && (() => {
        const doc = activeSlug ?? tipoActivo;
        return doc === "diagnosis" || doc === "planning" || doc === PIEZA_CRONOGRAMA ? (
          <AvisoDeLoComprado key={`lo-comprado-${projectId}`} projectId={projectId} clientId={clientId} documento={doc} />
        ) : null;
      })()}

      {/* ARTEFACTOS (etapa V3 y V4, docs/artefactos-plan.md): el nombre, el estado, el enlace y el orden de cada documento
          de un tipo que admite copias —el de siempre incluido: son todas iguales—, y el editor de una COPIA. */}
      {conBarraDeArtefacto && activeCanvas && activeCanvasId && tipoActivo && (
        <BarraDelArtefacto
          key={`barra-${activeCanvasId}`}
          projectId={projectId}
          canvasId={activeCanvasId}
          tipo={tipoActivo}
          nombre={nombreDelArtefacto(activeCanvas)}
          esCopia={!!copiaActiva}
          terminado={!!activeCanvas.terminadoEn}
          compartible={!esPrueba}
          contextoDeSiempre={
            docConContexto && activeSlug !== "exploration" ? (
              <DocumentoContextSection
                key={`contexto-${activeCanvasId}-${contextoNonce}`}
                projectId={projectId}
                doc={docConContexto}
                enVentana
                generado={filaActiva ? filaActiva.state === "generada" : !!activeCanvas?.hasContent}
              />
            ) : undefined
          }
          onCambio={() => refetchCanvases()}
          onCrearOtra={() => setNuevoArtefacto({ tipo: tipoActivo })}
          onArchivada={() => {
            void refetchCanvases();
            irAlResumen();
          }}
        />
      )}
      {copiaDelMotor && activeCanvasId && tipoActivo && (
        <CanvasBoundary label="este artefacto">
          <ArtefactoWorkspace
            key={`artefacto-${activeCanvasId}-${agentNonce}`}
            projectId={projectId}
            canvasId={activeCanvasId}
            tipo={tipoActivo}
            clientName=""
            conContenido={!!activeCanvas?.hasContent}
            onGenerado={() => {
              bumpGpsRefresh();
              void refetchCanvases();
            }}
          />
        </CanvasBoundary>
      )}
      <NuevoArtefactoModal
        projectId={projectId}
        open={nuevoArtefacto !== null}
        onClose={() => setNuevoArtefacto(null)}
        tipoInicial={nuevoArtefacto?.tipo ?? null}
        plantillaInicial={nuevoArtefacto?.plantilla ?? null}
        libres={pieceRows.filter((r) => !r.esCopia && r.state !== "generada" && !r.conNombre).map((r) => r.slug)}
        documentos={canvases.flatMap((c) => {
          const t = tipoDelDocumento(c);
          // La entrega de siempre no se duplica: guarda en su Json lo que el cliente no ve.
          return t && admiteCopias(t) && !(c.slug && tipoDeArtefacto(t)?.sinEnlaceElDeSiempre) ? [{ id: c.id, nombre: nombreDelArtefacto(c), tipo: t }] : [];
        })}
        onCreado={(id) => {
          // Creado mirando algo de la cuenta (el botón del riel está a la vista igual): se abre el proyecto en el nuevo.
          void refetchCanvases().then(() => (visible ? switchCanvas(id) : onAbrirDesdeOculto?.(id)));
        }}
      />

      {/* El «Contexto adicional» del documento (sus reuniones, notas e instrucciones) va ARRIBA del
          marco, no adentro: es del equipo, no de lo que ve el cliente, y adentro quedaba cerrado y no
          se veía (2026-10-05). Va antes de TODOS los documentos en el orden de la página: desde el
          2026-10-07 también lo tienen el kickoff, integraciones, la exploración y la entrega. */}
      {/* La exploración trae el suyo, el de la preventa (ContextoDeLaPreventa, adentro de su lienzo). */}
      {docConContexto && activeCanvasId && activeSlug !== "exploration" && !conBarraDeArtefacto && (
        <DocumentoContextSection
          key={`contexto-${activeCanvasId}-${contextoNonce}`}
          projectId={projectId}
          doc={docConContexto}
          generado={filaActiva ? filaActiva.state === "generada" : !!activeCanvas?.hasContent}
        />
      )}

      {/* Las NOVEDADES de las reuniones para el documento abierto (etapa 6): la franja azul arriba del marco, con una
          fila por novedad («Cambiar con el chat», «Listo», «No aplica»). Va adentro del proveedor del chat: el que
          provee no consume, así que es un componente aparte. Sin novedades (o con los hechos apagados), no se pinta. */}
      {visible && !enResumen && activeSlug && activeCanvas && (novedades?.[activeSlug]?.items.length ?? 0) > 0 && (
        <NovedadesDelDocumento
          key={`novedades-${activeCanvasId}`}
          projectId={projectId}
          pieza={activeSlug}
          secciones={seccionesConRotuloVigente}
          novedades={novedades![activeSlug]}
          abierta={novedadesAbiertas}
          onAlternar={() => setNovedadesAbiertas((v) => !v)}
          onCambio={novedadesCambiaron}
          onReunionSumada={() => setContextoNonce((n) => n + 1)}
        />
      )}

      {/* Cuándo se le presenta al cliente (2026-10-14): el kickoff, el diagnóstico, la planificación y la entrega.
          La línea la ve todo el que abre el documento; la pregunta la responde solo Customer Success. Se remonta con
          `agentNonce`: recién generado, el documento ya tiene qué presentar. */}
      {activeCanvasId && documentoDeLaPieza(activeSlug) && (
        <PresentacionDelDocumento
          key={`presentacion-${activeCanvasId}-${agentNonce}`}
          projectId={projectId}
          documento={documentoDeLaPieza(activeSlug)!}
        />
      )}

      {/* Kickoff: landing (Camino C) editable in-situ por el CSE, dentro del marco del documento
          (MarcoDelDocumento: sin padding, así las bandas del motor llegan a los bordes). */}
      {activeSlug === "kickoff" && activeCanvasId && (
        // Publicar/ocultar el kickoff vive en el pop-up "Acceso del cliente"
        // (toolbar del proyecto), junto al resto de la visibilidad por superficie.
        <MarcoDelDocumento loVeElCliente={loVeElCliente}>
          {/* agentNonce remonta el landing al terminar una corrida del CTA → refetch.
              Editor sobre el motor LandingView (drag&drop + edición tipada); el fallback
              tolerante del motor pinta la prosa markdown heredada. El renderer viejo
              (KickoffLanding) y su escape `?kve=old` se borraron en la Ola 4 del plan
              de puestos — rollback de esa ola = git revert. */}
          <CanvasBoundary label="el Kickoff">
            {selectorDelKickoff ?? <KickoffWorkspace key={`${activeCanvasId}-${agentNonce}`} projectId={projectId} canvasId={activeCanvasId} />}
          </CanvasBoundary>
        </MarcoDelDocumento>
      )}

      {/* Integraciones («Desarrollo» hasta el 2026-09-27): requerimiento técnico editable
          in-situ (mismo motor que el Kickoff,
          sin staging: la vista externa lee el canvas vivo). El canvas es on-demand — solo
          aparece si el handoff detectó trabajo técnico (o se regenera con el botón). */}
      {activeSlug === "tech-requirements" && activeCanvasId && (
        <MarcoDelDocumento loVeElCliente={loVeElCliente}>
          <CanvasBoundary label="el canvas de Integraciones">
            <DesarrolloWorkspace key={`${activeCanvasId}-${agentNonce}`} projectId={projectId} clientId={clientId} canvasId={activeCanvasId} headerSlot={canvasHeaderSlot} />
          </CanvasBoundary>
        </MarcoDelDocumento>
      )}

      {/* Exploración: guía INTERNA de descubrimiento del negocio (mismo motor, paleta gris).
          Canvas de primera clase como Kickoff: vive en el dropdown y su agente se dispara
          desde el header (CANVAS_PRIMARY_AGENT). NO tiene vista externa ni publicación. */}
      {/* Implementación: la guía de construcción del CSE (motor de landings, interna).
          El marco es OBLIGATORIO en todo canvas del motor: va sin padding para que las bandas de
          sección lleguen a los bordes. Con padding, el hero y el cierre —que llevan fondo propio—
          quedan recortados con calles a los lados. */}
      {activeSlug === "implementation" && activeCanvasId && (
        <MarcoDelDocumento loVeElCliente={loVeElCliente}>
          <CanvasBoundary label="la ejecución">
            <ImplementacionWorkspace key={`implementacion-${activeCanvasId}-${agentNonce}`} projectId={projectId} canvasId={activeCanvasId} />
          </CanvasBoundary>
        </MarcoDelDocumento>
      )}

      {/* Entrega: el documento de cierre (motor de landings, paleta de MARCA — lo ve el cliente). */}
      {activeSlug === "delivery" && activeCanvasId && (
        <MarcoDelDocumento loVeElCliente={loVeElCliente}>
          <CanvasBoundary label="la entrega">
            <EntregaWorkspace key={`entrega-${activeCanvasId}-${agentNonce}`} projectId={projectId} clientId={clientId} canvasId={activeCanvasId} />
          </CanvasBoundary>
        </MarcoDelDocumento>
      )}

      {/* Planificación: el plan que aprueba el cliente (motor de landings, interno). */}
      {activeSlug === "planning" && activeCanvasId && (
        <MarcoDelDocumento loVeElCliente={loVeElCliente}>
          <CanvasBoundary label="la planificación">
            <PlanificacionWorkspace
              key={`planificacion-${activeCanvasId}-${agentNonce}`}
              projectId={projectId}
              canvasId={activeCanvasId}
              clientId={clientId}
              etiquetas={tags}
              onGenerado={() => {
                setAgentNonce((n) => n + 1);
                bumpGpsRefresh();
                void refetchCanvases();
              }}
            />
          </CanvasBoundary>
        </MarcoDelDocumento>
      )}

      {/* Diagnóstico: informe de rendimiento para el cliente (motor de landings). Es el
          que más lo necesita: se proyecta en la sesión con el cliente. */}
      {activeSlug === "diagnosis" && activeCanvasId && (
        <MarcoDelDocumento loVeElCliente={loVeElCliente}>
          <CanvasBoundary label="el diagnóstico">
            <DiagnosticoWorkspace
              key={`diagnostico-${activeCanvasId}-${agentNonce}`}
              projectId={projectId}
              canvasId={activeCanvasId}
              clientId={clientId}
              /* El selector de plantillas genera desde adentro del documento: el mismo cierre que el botón de arriba. */
              onGenerado={() => {
                setAgentNonce((n) => n + 1);
                bumpGpsRefresh();
                void refetchCanvases();
              }}
            />
          </CanvasBoundary>
        </MarcoDelDocumento>
      )}

      {/* Exploración: el lienzo de la preventa con las preguntas de Customer Success (2026-10-07). Es
          una herramienta de trabajo, no un documento: va FUERA del marco, cuelga sus sesiones del riel
          y pinta su propia columna derecha. Solo el informe viejo —del motor de landings— lleva su marco. */}
      {esExploracionAbierta && activeCanvasId && (
        <CanvasBoundary label="la Exploración">
          <ExploracionDelProyecto
            key={activeCanvasId}
            projectId={projectId}
            canvasId={copiaActiva ? activeCanvasId : null}
            slotDelPanel={!enResumen ? slotDelPanel : null}
            slotDeSesiones={visible ? slotDeSesiones : null}
            informeAnterior={
              !copiaActiva && piezasConContenido.includes("exploration") ? (
                <MarcoDelDocumento loVeElCliente={false}>
                  <ExploracionWorkspace key={`${activeCanvasId}-${agentNonce}`} projectId={projectId} canvasId={activeCanvasId} soloLectura />
                </MarcoDelDocumento>
              ) : null
            }
          />
        </CanvasBoundary>
      )}

      {/* Cuestionarios (2026-10-11): lo que contesta el cliente —el táctico, el de la escala y el de
          estrategia—, entre el Kickoff y la Exploración. No vive en un canvas ni en el motor de landings:
          es una herramienta de trabajo, va fuera del marco. A la derecha, el «Qué sigue» del proyecto. */}
      {activeSlug === "questionnaires" && conCuestionarios && (
        <CanvasBoundary label="los cuestionarios">
          <div data-recorrido="cuestionarios.panel">
            <CuestionarioPanel projectId={projectId} onCambio={cuestionariosCambiaron} />
          </div>
        </CanvasBoundary>
      )}
      {/* Una tanda propia de cuestionarios (Elías, 30 oct): la misma pantalla, con los suyos. */}
      {copiaActiva && tipoActivo === TIPO_CUESTIONARIOS && activeCanvasId && (
        <CanvasBoundary label="los cuestionarios">
          <CuestionarioPanel key={activeCanvasId} projectId={projectId} canvasId={activeCanvasId} onCambio={cuestionariosCambiaron} />
        </CanvasBoundary>
      )}
      {/* Un documento armado en Claude (piloto de plantillas HTML, 5 dic): se lee en su marco aislado; lo cambia otra subida. */}
      {copiaActiva && tipoActivo === TIPO_DOCUMENTO_DE_CLAUDE && activeCanvasId && (
        <CanvasBoundary label="el documento armado en Claude">
          <DocumentoDeClaude key={activeCanvasId} projectId={projectId} canvasId={activeCanvasId} />
        </CanvasBoundary>
      )}
      {activeSlug === "questionnaires" && conCuestionarios && slotDelPanel && !queSigueOcupado && queSigueParaElDocumento &&
        createPortal(<QueSigue accion={queSigueParaElDocumento.accion}>{queSigueParaElDocumento.texto}</QueSigue>, slotDelPanel)}
      {/* Cronograma: Gantt + editor del ProjectTimeline (fases/tareas/semanas).
          Fuente única — el Kickoff lo refleja read-only. clientId habilita el
          disparo del agente de detalle (POST /api/clients/[clientId]/analyze). */}
      {activeSlug === "timeline" && (
        // agentNonce remonta el canvas al terminar el CTA de avance → muestra el banner
        <CanvasBoundary label="el Cronograma">
          <CronogramaCanvas
            key={`cronograma-${agentNonce}`}
            projectId={projectId}
            clientId={clientId}
            headerSlot={canvasHeaderSlot}
            onOcupado={setCronogramaOcupado}
            onIrAlResumen={irAlResumenEn}
            pedidoDePublicar={pedidoDePublicar}
          />
        </CanvasBoundary>
      )}

      {/* Resto de canvases custom: grilla de bloques (Diagnóstico, Planificación, …).
          Los que tienen renderer PROPIO se excluyen por `CANVAS_CON_RENDERER_PROPIO`:
          si uno falta ahí, su canvas se pinta DOS veces (el motor arriba y esta grilla
          abajo). Pasó con Exploración — por eso es un set con nombre y no otra `&&`. */}
      {visible && !enResumen && !CANVAS_CON_RENDERER_PROPIO.has(activeSlug ?? "") && activeCanvasId && !copiaActiva && (
        // agentNonce remonta la grilla al terminar una corrida del CTA → refetch
        <CanvasBoundary label="este canvas">
          <SectionBlockList key={`${activeCanvasId}-${agentNonce}`} projectId={projectId} canvasId={activeCanvasId} />
        </CanvasBoundary>
      )}

      {/* Sin ninguna pieza activa. Antes este caso no existía en la UI: la pantalla se
          quedaba en esqueleto para siempre (el loading colgaba de que la lista trajera
          algo). Ahora es un estado con nombre — y a partir del interruptor de piezas
          puede darse a propósito, no solo por un error. */}
      {!enResumen && !piezaSinCanvas && canvases.length === 0 && (
        <div className="rounded-xl border border-dashed border-line px-6 py-10 text-center">
          <p className="text-sm font-medium text-fg">Este proyecto no tiene piezas activas.</p>
          <p className="mt-1 text-sm text-fg-muted">
            El handoff está en el Resumen. Para trabajar el contenido del proyecto, activa una
            pieza desde «+ piezas por activar», en el riel.
          </p>
        </div>
      )}


      {/* El asistente de los DOCUMENTOS. Sin `onAplicar` todavía: muestra la instrucción
          acordada para copiarla al «Pedir cambio con IA» del documento. Cablearla es la
          etapa 3 — y va a entrar por el editor de la pieza, nunca por una escritura propia. */}
      {/* Mismo gate que el botón: si el canvas activo no tiene chat, el cajón se va con él.
         Si no, quedaría abierto sobre una pieza que no puede conversar. */}
      {activeSlug &&
        activeSlug !== PIEZA_CRONOGRAMA &&
        puedeConversar(activeSlug, piezasConContenido.includes(activeSlug ?? "")) && (
        /* ⚠ `key` POR PIEZA, igual que los workspaces de arriba. Cambiar de canvas es puro
           estado —`switchCanvas` hace `router.replace` sobre la misma ruta— así que sin esto el
           panel NO se remonta: se queda con el hilo del documento ANTERIOR mientras el
           encabezado ya dice el nombre nuevo, y «Nueva» y el envío postean contra la pieza
           NUEVA. La conversación que se lee y la que se toca dejan de ser la misma. */
        /* ⚠ `key` POR PIEZA, igual que los workspaces de arriba. Cambiar de canvas es puro
           estado —`switchCanvas` hace `router.replace` sobre la misma ruta— así que sin esto el
           panel NO se remonta: se queda con el hilo del documento ANTERIOR mientras el
           encabezado ya dice el nombre nuevo, y «Nueva» y el envío postean contra la pieza
           NUEVA. La conversación que se lee y la que se toca dejan de ser la misma. */
        <ChatDelDocumento
          key={activeSlug}
          base={`/api/projects/${projectId}`}
          pieza={activeSlug}
          piezaLabel={pieceLabel(activeSlug)}
          abierto={chatAbierto}
          onClose={() => setChatAbierto(false)}
          onNovedadesAplicadas={(n) => void usarNovedadesDelChat(n)}
        />
      )}
    </div>
    </ChatDeSeccionProvider>
    </AplicadorDeDocumentoProvider>
    </PrintStagingProvider>
  );

}
