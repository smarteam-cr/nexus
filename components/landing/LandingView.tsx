"use client";

/**
 * components/landing/LandingView.tsx
 *
 * MOTOR de render de una landing por secciones estructuradas. Recorre
 * `config.sections` (en orden) y, por cada una, busca su `data` (desde el hook en
 * modo edición, o desde el snapshot publicado en modo lectura), la mergea con el
 * `empty` de la sección y renderiza su `Component`.
 *
 * - `mode="read"`  → render público (cliente): sin handlers, theme-safe (hex literal).
 * - `mode="edit"`  → workspace interno: pasa `editable` + `onChange` por sección.
 *   · `onToggleHidden` → chrome ESTANDARIZADO de ocultar (badge + toggle de ojo,
 *     mismo look que el kickoff — fuente única de estilo entre landings).
 *   · `onReorder` → drag & drop de secciones (dnd-kit, handle ⠿ en el chrome).
 *
 * Reusa los motion hooks del kickoff (useReveal / useHeroParallax) buscando
 * `.reveal` / `.hero-backdrop` dentro del contenedor.
 */
import { ROTULO_INTERNO } from "@/lib/artefactos/lo-interno";
import { useChatDeSeccion, SeccionEnPantallaProvider } from "@/components/asistente/chat-de-seccion";
import { IconoDeSugerencia } from "@/components/ui/sistema";
import { nombreParaElChat, schemaParaElChat } from "@/lib/canvas/capacidades-de-documento";
import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import { isBlank } from "@/lib/landing/is-blank";
import { alEditar, avisoDeLaSeccion, sinPorQueVacia } from "@/lib/landing/por-que-vacia";
import { formatoDeSeccion } from "@/lib/landing/formato-de-seccion";
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  verticalListSortingStrategy,
  sortableKeyboardCoordinates,
  useSortable,
  arrayMove,
} from "@dnd-kit/sortable";
import { CSS as DndCss } from "@dnd-kit/utilities";
import { useReveal, useHeroParallax } from "../canvas/useLandingMotion";
import { Editable } from "./inline";
import { Prose } from "./prose";
import type { LandingConfig, LandingContext, SectionDef } from "./types";

export interface LandingSectionData {
  key: string;
  data: unknown;
  /** Override del brief del agente (Fase B). null/undefined → usa el brief de la config. */
  brief?: string | null;
  /** Título/eyebrow de cara al cliente editados por el CSE. null → default de la config. */
  titleOverride?: string | null;
  eyebrowOverride?: string | null;
  /** El CSE ocultó la sección: marcada en el editor, no se publica al cliente. */
  hidden?: boolean;
}


/**
 * Aviso de que lo que se ve abajo es contenido del FORMATO ANTERIOR (markdown de bloques
 * TEXT, sin data tipada). Solo en EDICIÓN: al cliente el texto le llega igual y la
 * aclaración es interna.
 *
 * Dice explícitamente que regenerar lo reemplaza porque el reflejo frente a una sección
 * que no se puede editar por campos es apretar "Regenerar" — y eso es justo lo que pisa
 * el trabajo que se está conservando.
 */
function LegacyNotice() {
  return (
    <div
      style={{
        fontSize: 12,
        color: "var(--text-muted)",
        background: "var(--bg-soft)",
        border: "1px dashed var(--border-strong)",
        borderRadius: 8,
        padding: "6px 10px",
      }}
    >
      Contenido del formato anterior — se muestra tal cual se escribió y no se edita por
      campos. Si regeneras el documento con IA, esta sección se reemplaza.
    </div>
  );
}

/**
 * EL PORQUÉ DE UNA SECCIÓN VACÍA (2026-10-29, lib/landing/por-que-vacia.ts): la línea con que el agente explica que no
 * encontró con qué llenarla. Solo en modo edición, con cara de aviso del equipo (no de contenido) y con «Quitar». El cliente
 * y el PDF no la ven: la sección vacía se omite igual.
 */
function AvisoDeSeccionVacia({ texto, onQuitar }: { texto: string; onQuitar?: () => void }) {
  return (
    <div
      role="note"
      style={{
        display: "flex",
        alignItems: "flex-start",
        gap: 10,
        fontSize: 12,
        color: "var(--text-muted)",
        background: "var(--bg-soft)",
        border: "1px dashed var(--border-strong)",
        borderRadius: 8,
        padding: "8px 12px",
      }}
    >
      <span style={{ flex: 1, lineHeight: 1.45 }}>
        <strong style={{ fontWeight: 600 }}>Sección vacía · solo lo ve el equipo.</strong> {texto}
      </span>
      {onQuitar && (
        <button
          type="button"
          onClick={onQuitar}
          title="Quitar este aviso (la sección sigue vacía y el cliente no la ve)"
          style={{ fontSize: 12, fontWeight: 600, color: "var(--text-muted)", background: "transparent", border: 0, cursor: "pointer", padding: 0, whiteSpace: "nowrap" }}
        >
          Quitar
        </button>
      )}
    </div>
  );
}

/** Toggle de ojo (mostrar/ocultar al cliente). Heredó el look del HideToggle del
 *  renderer legacy del kickoff (KickoffLanding, borrado en la Ola 4) — hoy esta
 *  es LA fuente de estilo del toggle entre landings. */
function HideToggle({ hidden, label, onToggle }: { hidden: boolean; label: string; onToggle: () => void }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      title={hidden ? `Mostrar ${label} al cliente` : `Ocultar ${label} del cliente`}
      style={{
        display: "inline-flex", alignItems: "center", gap: 5, padding: "4px 9px",
        borderRadius: 999, cursor: "pointer", fontSize: 11, fontWeight: 600, lineHeight: 1,
        border: `1px solid ${hidden ? "rgba(245,158,11,0.6)" : "rgba(0,0,0,0.12)"}`,
        background: hidden ? "rgba(245,158,11,0.14)" : "rgba(255,255,255,0.92)",
        color: hidden ? "#b45309" : "#6b7280", backdropFilter: "blur(4px)",
        boxShadow: "0 1px 3px rgba(0,0,0,0.08)",
      }}
    >
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
        {hidden ? (
          <path strokeLinecap="round" strokeLinejoin="round" d="M17.94 17.94A10.07 10.07 0 0112 20C5 20 1 12 1 12a18.45 18.45 0 015.06-5.94M9.9 4.24A9.12 9.12 0 0112 4c7 0 11 8 11 8a18.5 18.5 0 01-2.16 3.19m-6.72-1.07a3 3 0 11-4.24-4.24M1 1l22 22" />
        ) : (
          <>
            <path strokeLinecap="round" strokeLinejoin="round" d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
            <circle cx="12" cy="12" r="3" />
          </>
        )}
      </svg>
      {hidden ? "Mostrar al cliente" : "Ocultar"}
    </button>
  );
}

/** «Duplicar» (2026-11-12): una copia de la sección justo debajo, con su contenido, para cambiarle la información. Mismo
 *  look que «Colapsar». La regla de qué se duplica vive en el servidor (lib/canvas/secciones-del-documento-server.ts);
 *  acá solo no se ofrece en la portada, el cierre ni lo que lee el proyecto. */
function DuplicateBtn({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={`Duplicar ${label}: una copia justo debajo, con su contenido, para editarla`}
      aria-label={`Duplicar la sección ${label}`}
      style={{
        display: "inline-flex", alignItems: "center", gap: 5, padding: "4px 9px",
        borderRadius: 999, cursor: "pointer", fontSize: 11, fontWeight: 600, lineHeight: 1,
        border: "1px solid rgba(0,0,0,0.12)", background: "rgba(255,255,255,0.92)", color: "#6b7280",
        backdropFilter: "blur(4px)", boxShadow: "0 1px 3px rgba(0,0,0,0.08)",
      }}
    >
      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden>
        <rect x="9" y="9" width="12" height="12" rx="2" />
        <path strokeLinecap="round" strokeLinejoin="round" d="M5 15H4a1 1 0 01-1-1V4a1 1 0 011-1h10a1 1 0 011 1v1" />
      </svg>
      Duplicar
    </button>
  );
}

/** Caret ▸/▾ de una sección OCULTA: la colapsa a solo el título, o la vuelve a abrir. */
function CollapseToggle({ collapsed, label, onToggle }: { collapsed: boolean; label: string; onToggle: () => void }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={!collapsed}
      title={collapsed ? `Mostrar ${label}` : `Colapsar ${label}`}
      style={{
        display: "inline-flex", alignItems: "center", gap: 5, padding: "4px 9px",
        borderRadius: 999, cursor: "pointer", fontSize: 11, fontWeight: 600, lineHeight: 1,
        border: "1px solid rgba(0,0,0,0.12)", background: "rgba(255,255,255,0.92)", color: "#6b7280",
        backdropFilter: "blur(4px)", boxShadow: "0 1px 3px rgba(0,0,0,0.08)",
      }}
    >
      {collapsed ? "Mostrar" : "Colapsar"}
    </button>
  );
}

/** ⓘ junto al título de una sección: hover muestra `def.tip` (tooltip CSS-only,
 *  `[data-tip]` en landing-engine.css). Enfocable por teclado (tabIndex) → el tooltip
 *  también aparece con foco. Additivo: solo se pinta si la def trae `tip` (roles). */
function TipIcon({ text }: { text: string }) {
  return (
    <span className="stl-tip" data-tip={text} tabIndex={0} role="note" aria-label={text}>
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
        <circle cx="12" cy="12" r="9.25" />
        <path strokeLinecap="round" d="M12 11.5v4.5" />
        <circle cx="12" cy="8" r="0.9" fill="currentColor" stroke="none" />
      </svg>
    </span>
  );
}

type DragHandleProps = Record<string, unknown> | null;

/** Wrapper sortable de una sección (drag & drop). Hook incondicional adentro →
 *  solo se monta cuando el D&D está activo (modo edición con onReorder). */
/**
 * Píldora «✨ Mejorar con IA» del chrome de una sección (se llamaba «Cambiar»; Elías, 23 nov: el
 * botón para pedirle un cambio a la IA se llama igual en toda la app). Abre el chat del documento con
 * la sección puesta; pasar estos documentos al chat «Nexus» viene después (plan maestro de «Hablar
 * con Nexus»).
 *
 * Reemplaza al cuadrito que reescribía al instante: ese pedía una instrucción y la escribía sin
 * vista previa, con otro motor y sin conversación. Ahora todo pedido de cambio pasa por la misma
 * lista numerada con casillas, en los ocho documentos.
 */
function ChatDeSeccionBtn({ seccionKey, label }: { seccionKey: string; label: string }) {
  const { disponible, abrirCon } = useChatDeSeccion();
  if (!disponible) return null;
  return (
    <button
      type="button"
      className="stl-chat-seccion"
      title={`Mejorar «${label}» con IA`}
      aria-label={`Mejorar con IA la sección ${label}`}
      onClick={() => abrirCon({ key: seccionKey, label })}
    >
      {/* La chispa de «Mejorar con IA», la misma que en el resto de Nexus (23 nov; antes, la burbuja del chat). */}
      <IconoDeSugerencia />
      Mejorar con IA
    </button>
  );
}

function SortableSection({
  id,
  children,
}: {
  id: string;
  children: (handleProps: DragHandleProps, isDragging: boolean) => React.ReactNode;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id });
  return (
    <div
      ref={setNodeRef}
      style={{
        // Translate SOLO (sin scale): las secciones tienen alturas muy distintas y
        // un strategy que escale (hoy no; el vertical trae un to-do) las deformaría.
        transform: DndCss.Translate.toString(transform),
        transition,
        position: "relative",
        zIndex: isDragging ? 50 : undefined,
        opacity: isDragging ? 0.85 : undefined,
      }}
    >
      {children({ ...attributes, ...listeners }, isDragging)}
    </div>
  );
}

export default function LandingView({
  config,
  ctx,
  sections,
  mode = "read",
  palette = "brand",
  showBriefs = true,
  onSectionChange,
  onBriefChange,
  onTitleChange,
  onEyebrowChange,
  onToggleHidden,
  onReorder,
  onDuplicate,
  renderOverlay,
  renderAntesDeLaSeccion,
  trasLaPortada,
}: {
  config: LandingConfig;
  ctx: LandingContext;
  sections: LandingSectionData[];
  mode?: "edit" | "read";
  // Mostrar/editar la guía del agente por sección. Solo la Plantilla (v0) del business
  // case la activa; los casos generados la ocultan. Default true → kickoff sin cambios.
  showBriefs?: boolean;
  onSectionChange?: (key: string, data: unknown) => void;
  // Modo edición: el CSE edita la GUÍA del agente por sección (override persistido).
  onBriefChange?: (key: string, brief: string) => void;
  // Modo edición: el CSE edita el TÍTULO y el EYEBROW de cara al cliente por sección.
  onTitleChange?: (key: string, title: string) => void;
  onEyebrowChange?: (key: string, eyebrow: string) => void;
  // Modo edición: ocultar/mostrar sección (chrome estandarizado estilo kickoff).
  onToggleHidden?: (key: string, hidden: boolean) => void;
  // Modo edición: drag & drop de secciones — recibe las KEYS en el orden nuevo.
  onReorder?: (orderedKeys: string[]) => void;
  // Modo edición: «Duplicar» en el chrome de cada sección de contenido (no en la portada, el cierre ni las ctx).
  onDuplicate?: (key: string) => void;
  // Modo edición: controles por sección (IA / limpiar) que el workspace inyecta en
  // la esquina de cada sección. No se usa en el render externo (read).
  renderOverlay?: (key: string) => React.ReactNode;
  /**
   * Modo edición: un aviso del equipo ARRIBA del cuerpo de cada sección, con su data (el recuadro de lo que le falta, en el
   * diseño de la integración: lib/landing/lo-que-falta.ts). En lectura no se llama: el cliente y el PDF no lo ven.
   */
  renderAntesDeLaSeccion?: (key: string, data: unknown) => React.ReactNode;
  /**
   * Lo que va justo DEBAJO de la portada (la primera sección), a todo el ancho: las pestañas de un documento con vistas
   * (2026-12-04, el diseño de la integración: la portada arriba, las pestañas debajo y las secciones de la vista abierta).
   * No entra en el arrastre. El PDF no lo pasa.
   */
  trasLaPortada?: React.ReactNode;
  /**
   * Paleta del documento. "internal" = grises + un solo ámbar (los documentos que el
   * CLIENTE NO ve: exploración, implementación, planificación).
   *
   * ⚠ TIENE que entrar POR ACÁ, no envolviendo a `LandingView` en un div externo con
   * `className="stl stl-internal"`. Ese div exterior matchea `.stl.stl-internal` y sus
   * tokens se HEREDAN, pero el `.stl` que este componente pinta abajo vuelve a
   * declararlos con los valores de MARCA sobre sí mismo, y gana para todo su subárbol.
   * Los tres workspaces internos lo hacían así y se estaban viendo naranjas.
   */
  palette?: "brand" | "internal";
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const heroRef = useRef<HTMLElement>(null);
  // `mode === "edit"` → revelar al instante (sin animación de entrada) y captar el
  // contenido async (cronograma/procesos/cierre del editor) vía MutationObserver.
  useReveal(rootRef, [sections.length, mode], mode === "edit");
  useHeroParallax(heroRef);

  // Red de seguridad: si el IntersectionObserver no dispara (pestaña en segundo
  // plano, observer con hipo), revelamos todo a los 1.5s para NUNCA dejar la
  // página del cliente en blanco. En una pestaña visible el observer revela antes.
  useEffect(() => {
    const t = setTimeout(() => {
      rootRef.current
        ?.querySelectorAll(".reveal:not(.is-visible)")
        .forEach((el) => el.classList.add("is-visible"));
    }, 1500);
    return () => clearTimeout(t);
  }, [sections.length, mode]);

  const byKey = new Map(sections.map((s) => [s.key, s]));
  const editable = mode === "edit";
  const sortEnabled = editable && !!onReorder;

  // Secciones que quien edita colapsó a mano. Efímero (no se persiste): arrancan abiertas en cada visita.
  const [colapsadas, setColapsadas] = useState<Set<string>>(new Set());
  const toggleExpanded = useCallback((key: string) => {
    setColapsadas((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }, []);
  /* Elías, 30 oct: ocultar y colapsar son dos controles. Ocultar decide si la ve el cliente y NO encoge la sección;
     colapsar la encoge en el editor, solo para quien edita, y vale para toda sección. */
  const setHidden = useCallback((key: string, hide: boolean) => onToggleHidden?.(key, hide), [onToggleHidden]);

  // Sensor con umbral: un clic normal (editar texto inline) no inicia drag.
  // + teclado en el handle (Enter/Space levanta, flechas mueven) — accesibilidad.
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  // Solo las secciones NO-pinneadas se reordenan (el kickoff pinnea hero/cronograma/
  // procesos/cierre; el BC no pinnea nada → sortableKeys === todas las keys).
  const sortableKeys = config.sections.filter((d) => !d.pinned).map((d) => d.key);
  const onDragEnd = (e: DragEndEvent) => {
    const { active, over } = e;
    if (!over || active.id === over.id) return;
    const from = sortableKeys.indexOf(String(active.id));
    const to = sortableKeys.indexOf(String(over.id));
    if (from === -1 || to === -1) return;
    onReorder?.(arrayMove(sortableKeys, from, to));
  };

  const renderSection = (def: SectionDef, dragHandle: DragHandleProps = null) => {
    const sec = byKey.get(def.key);
    const raw = sec?.data;
    const briefOverride = sec?.brief;
    const effectiveBrief = briefOverride != null ? briefOverride : (def.brief ?? "");
    // Título/eyebrow efectivos: override del CSE gana; si no, el default de la config.
    const effTitle = (sec?.titleOverride ?? "").trim() || def.label;
    const effEyebrow = sec?.eyebrowOverride != null ? sec.eyebrowOverride : (def.eyebrow ?? "");
    // Una sección solo interna está oculta para el cliente siempre, diga lo que diga su ojo.
    const hidden = sec?.hidden === true || def.soloInterna === true;
    const data = {
      ...(def.empty as Record<string, unknown>),
      ...((raw as Record<string, unknown>) ?? {}),
    };
    // En lectura, omitir secciones sin contenido o que el CSE ocultó. Las `pinned`
    // (hero/cierre) y `ctxDriven` (cronograma/procesos: se alimentan de ctx, no de
    // data) NUNCA se omiten por isBlank — su Component decide si devuelve null.
    const alwaysRender = def.pinned || def.ctxDriven;
    const vaciaDe = (d: unknown) => {
      const conVacios = { ...(def.empty as Record<string, unknown>), ...((d as Record<string, unknown>) ?? {}) };
      return def.vacia ? def.vacia(conVacios, ctx) : isBlank(conVacios);
    };
    const estaVacia = vaciaDe(raw);
    if (!editable && ((!alwaysRender && estaVacia) || hidden)) return null;
    /* El porqué de la sección vacía (lib/landing/por-que-vacia.ts): solo en edición, solo mientras siga vacía. La primera
       edición con contenido lo saca de la data (`alEditar`), así no vuelve si después se vacía. */
    const avisoDeVacia = editable ? avisoDeLaSeccion(raw, estaVacia) : null;
    const alCambiar = editable ? (d: unknown) => onSectionChange?.(def.key, alEditar(d, vaciaDe)) : undefined;
    const isHero = !!def.backdrop;
    // Colapsada solo si alguien la colapsó: arrancan abiertas, también las ocultas y las solo internas.
    const collapsed = editable && colapsadas.has(def.key);
    // Portada con imagen (hero): capa de fondo + degradado a nivel SECCIÓN
    // (hermana de .stl-wrap — dentro del wrap no cubriría el full-bleed).
    const coverUrl =
      isHero && typeof data.coverImageUrl === "string" && data.coverImageUrl.trim()
        ? (data.coverImageUrl as string)
        : null;
    const Comp = def.Component;

    /* Contenido del FORMATO ANTERIOR (documentos escritos antes de que la pieza pasara al
       motor): el cuerpo vivía como markdown en bloques TEXT y `landingRowData` lo entrega
       como `__legacyMd`. Solo tres componentes lo leen — los demás (process_mapping, pain,
       web_diagnosis, roi, diagram…) buscan sus arrays tipados, no encuentran nada y pintan
       la sección VACÍA. Una sección en blanco empuja a apretar "Regenerar", que borra
       exactamente el trabajo que se quería conservar.
       Por eso el fallback vive acá, en el motor, y no componente por componente: si la data
       TIPADA no tiene nada que mostrar, se rinde el markdown viejo. El HERO queda afuera a
       propósito — su componente ya sabe rendir `__legacyMd` y además compone marca, portada
       y stats que este fallback perdería. */
    const legacyMd = typeof data.__legacyMd === "string" ? data.__legacyMd.trim() : "";
    const typedData = { ...data };
    delete typedData.__legacyMd;
    /* ⭐ El predicado sale a `lib/landing/formato-de-seccion.ts` porque tiene un SEGUNDO
       consumidor: el chat, que necesita saber en qué formato está una sección ANTES de acordar un
       cambio. Acá no cambia nada —es la misma condición de siempre— y ese es el punto: una sola
       definición para el que pinta y el que edita. */
    /* ⚠ El `!isHero` es de ACÁ, no del predicado: lo que la portada tiene distinto es que su
       componente rinde el markdown él mismo —y además compone marca, imagen y métricas, que este
       fallback perdería—. Meter esa excepción adentro de `formatoDeSeccion` le decía al chat que
       una portada nunca está en prosa, y con eso le abría la puerta a borrar su cuerpo legacy. */
    /* ⚠ Acá los datos NO salen de `datosDeSeccion`: el motor ya recibió la data resuelta por
       `landingRowData` —de la que esa función es el espejo— así que volver a leer bloques sería la
       segunda lectura. Lo que importa es que las tres coincidan, y la guarda lo prueba. */
    const showLegacy =
      !isHero && formatoDeSeccion({ markdown: legacyMd, dataTipada: typedData }) === "prosa";
    /* ⭐ Lo que el 💬 de cada ítem necesita y no puede deducir desde adentro: de qué sección es, y
       qué listas alcanza el chat. La lista se resuelve por IDENTIDAD DE REFERENCIA contra ESTE
       `data`, así que tiene que ser el MISMO objeto que recibe el componente — no una copia.
       ⛔ Sin proveedor de chat el botón no se pinta: la vista del cliente y el PDF montan esto. */
    const enPantalla = {
      key: def.key,
      label: nombreParaElChat(def, effTitle),
      data,
      schema: schemaParaElChat(def),
    };
    const aviso = avisoDeVacia ? (
      <AvisoDeSeccionVacia texto={avisoDeVacia} onQuitar={onSectionChange ? () => onSectionChange(def.key, sinPorQueVacia(data)) : undefined} />
    ) : null;
    const cuerpo = showLegacy ? (
      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        {editable && <LegacyNotice />}
        <Prose content={legacyMd} />
      </div>
    ) : (
      <>
      {editable && renderAntesDeLaSeccion?.(def.key, raw)}
      {aviso}
      <Comp
        data={data}
        ctx={ctx}
        /* Las portadas (`selfTitled`) no reciben el encabezado del motor, así que el
           rótulo del documento viaja por props: es el respaldo del título cuando la
           portada todavía no tiene uno escrito. Sin esto, cada portada lo resolvía con
           un texto propio y las compartidas se prestaban la identidad entre documentos. */
        sectionTitle={effTitle}
        sectionEyebrow={effEyebrow}
        sectionChips={def.chips}
        sectionInvest={def.invest}
        sectionCompara={def.compara}
        sectionRotulosDeListas={def.rotulosDeListas}
        sectionDiseno={def.diseno}
        sectionRevision={def.revision}
        sectionTabla={def.tabla}
        sectionPortada={def.portada}
        editable={editable}
        onChange={alCambiar}
      />
      </>
    );
    const sectionBody = <SeccionEnPantallaProvider valor={enPantalla}>{cuerpo}</SeccionEnPantallaProvider>;

    /* Chrome ESTANDARIZADO: badge de oculto + controles del workspace + caret de
       colapsar + toggle de ojo + handle de drag. Va arriba a la IZQUIERDA desde el 2026-08-23.
       ⚠ El `display:flex` y el `gap` viven en `.stl-overlay` (landing-engine.css), NO acá: un
       estilo inline le gana a la hoja, y ahí el `flex-direction: row-reverse` que pone los
       controles a la izquierda se quedaría sin con qué componerse. Un solo dueño del layout. */
    // Ni la portada, ni el cierre, ni lo que lee el proyecto, ni lo solo interno (su key es lo que lo deja fuera del cliente).
    const sePuedeDuplicar = !!onDuplicate && !def.pinned && !def.backdrop && !def.ctxDriven && !def.soloInterna;
    const chrome = editable && (renderOverlay || onToggleHidden || dragHandle || sePuedeDuplicar) && (
      <div className="stl-overlay">
        {hidden && <span className="stl-hidden-badge">{def.soloInterna ? "Solo lo ve el equipo" : "No visible para el cliente"}</span>}
        {/* ⭐ El botón de conversar sobre ESTA sección. Va FUERA del `!collapsed` a propósito: una
        sección oculta se colapsa, y «está apagada, ¿la reescribo y la muestro?» es una
        conversación legítima — la única del chrome para la que eso tiene sentido.
        ⛔ Sin proveedor no se pinta: la vista del cliente y el PDF montan este mismo motor. */}
    {/* ⚠ El nombre del CHIP no es `effTitle`: una portada se rotula con su titular, así que el
        chip decía «kickoff Wherex» mientras el contexto que lee el modelo la llamaba «Bienvenida y
        contexto» — dos nombres para la misma sección en el mismo prompt. */}
    <ChatDeSeccionBtn seccionKey={def.key} label={nombreParaElChat(def, effTitle)} />
    {!collapsed && renderOverlay?.(def.key)}
        {!collapsed && sePuedeDuplicar && <DuplicateBtn label={effTitle} onClick={() => onDuplicate?.(def.key)} />}
        {!isHero && <CollapseToggle collapsed={collapsed} label={effTitle} onToggle={() => toggleExpanded(def.key)} />}
        {onToggleHidden && !def.noHide && !def.soloInterna && (
          <HideToggle hidden={hidden} label={effTitle} onToggle={() => setHidden(def.key, !hidden)} />
        )}
        {dragHandle && (
          <button
            type="button"
            className="stl-drag-handle"
            title="Arrastra para reordenar la sección"
            aria-label={`Reordenar la sección ${effTitle}`}
            {...dragHandle}
          >
            ⠿
          </button>
        )}
      </div>
    );

    /* Una sección colapsada conserva su fondo y su encabezado: solo se esconde el cuerpo (Elías, 30 oct: «cambia mucho el
       diseño»). Se vuelve a abrir con el mismo control, que dice «Mostrar».
       El cuerpo NO se desmonta (se esconde con display:none) — desmontarlo perdería lo
       que el CSE está tipeando (los campos comitean en `blur`, y un input que se desmonta
       no lo dispara) y re-dispararía los fetch de las secciones curadas al reabrirlas. */
    const collapsedBar = collapsed && (
      <div className="stl-sec-head stl-collapsed-head">
        {effEyebrow && <span className="stl-eyebrow">{effEyebrow}</span>}
        <h2 className="stl-title">{effTitle}</h2>
      </div>
    );
    const hideWhenCollapsed = collapsed ? ({ display: "none" } as const) : undefined;

    // Secciones `ctxDriven` (kickoff: cronograma/procesos/cierre): se alimentan de ctx, no de
    // data, y rinden su PROPIA sección full-bleed (o `null` si están vacías) — SIN el wrapper
    // `.stl-sec` del motor. En LECTURA se pintan peladas (DOM del cliente idéntico al de antes).
    // En EDICIÓN, las que se pueden ocultar o arrastrar reciben el chrome del motor dentro de un
    // contenedor relativo; `ctxEmpty` evita dejar ese chrome flotando sobre la nada.
    if (def.ctxDriven) {
      /* También acá el proveedor: estas secciones se alimentan de `ctx`, así que el 💬 casi nunca va a
         resolver una lista — pero el CTA del cierre SÍ lee `data`, y dejar la rama afuera sería que
         señalar funcione en nueve documentos y en el décimo no, sin motivo. */
      const body = (
        <SeccionEnPantallaProvider valor={enPantalla}>
        <Comp
          data={data}
          ctx={ctx}
          /* También acá. Estas secciones rinden su PROPIO encabezado, así que son
             precisamente las que necesitan el rótulo del documento — y era la rama que
             no se lo pasaba. La estimación quedaba con un `h2` vacío y sin categoría,
             visible en el editor y en el requerimiento técnico que el dev externo lee
             EN VIVO. Las dos ramas pasan lo mismo: si una sección no los usa, los ignora. */
          sectionTitle={effTitle}
          sectionEyebrow={effEyebrow}
          sectionChips={def.chips}
          sectionInvest={def.invest}
          sectionCompara={def.compara}
          sectionRotulosDeListas={def.rotulosDeListas}
          sectionDiseno={def.diseno}
          sectionRevision={def.revision}
          sectionTabla={def.tabla}
          sectionPortada={def.portada}
          editable={editable}
          onChange={alCambiar}
        />
        </SeccionEnPantallaProvider>
      );
      /* `ctxEmpty` PRIMERO. Estaba después del early-return de abajo, y ese return exige
         `editable`: en LECTURA se salía antes y `ctxEmpty` no se evaluaba nunca. O sea que
         la promesa "esta sección se apaga sola cuando no tiene de qué alimentarse" no se
         cumplía justamente donde más importa — la vista del cliente y el PDF. */
      if (def.ctxEmpty?.(ctx)) return null; // sin cronograma / sin procesos: nada que mostrar
      const needsChrome = editable && (!def.pinned || !def.noHide);
      if (!needsChrome) return <Fragment key={def.key}>{body}</Fragment>;
      return (
        <div key={def.key} data-seccion={def.key} className={`stl-ctx-sec${hidden ? " stl-hidden" : ""}${collapsed ? " stl-collapsed" : ""}`}>
          {chrome}
          {collapsedBar && <div className="stl-wrap">{collapsedBar}</div>}
          <div style={hideWhenCollapsed}>{body}</div>
        </div>
      );
    }

    return (
      <section
        key={def.key}
        /* El índice de secciones del panel de la ficha salta acá (PanelDelDocumento). */
        data-seccion={def.key}
        ref={isHero ? heroRef : undefined}
        className={`stl-sec stl-${def.theme}${isHero ? " hero-backdrop" : ""}${editable && hidden ? " stl-hidden" : ""}${def.soloInterna ? " stl-solo-interna" : ""}${def.fondo ? ` stl-${def.fondo}` : ""}${collapsed ? " stl-collapsed" : ""}`}
      >
        {coverUrl && !collapsed && (
          <div className="stl-sec-cover" style={{ backgroundImage: `url(${coverUrl})` }} aria-hidden />
        )}
        {chrome}
        {collapsed && <div className="stl-wrap">{collapsedBar}</div>}
        <div className={`stl-wrap${editable ? "" : " reveal"}`} style={hideWhenCollapsed}>
          {!def.selfTitled && (
            <header className="stl-sec-head">
              {editable ? (
                <Editable as="span" className="stl-eyebrow" editable value={effEyebrow}
                  placeholder="Categoría de la sección…" onCommit={(v) => onEyebrowChange?.(def.key, v)} />
              ) : (
                effEyebrow && <span className="stl-eyebrow">{effEyebrow}</span>
              )}
              <div className="stl-title-line">
                {editable ? (
                  <Editable as="h2" className="stl-title" editable value={effTitle}
                    placeholder={def.label} onCommit={(v) => onTitleChange?.(def.key, v)} />
                ) : (
                  <h2 className="stl-title">{effTitle}</h2>
                )}
                {/* ⛔ SOLO EN EL EDITOR. El ⓘ era lo ÚNICO del encabezado sin gatear —el rótulo,
                    el título y la guía sí lo estaban— así que cruzaba al cliente: un prospecto que
                    pasaba el mouse sobre «Inversión» de su propia propuesta leía «La escribe
                    Ventas: el agente no toca los montos». Y `TipIcon` lo pone también en el
                    `aria-label`, o sea que estaba en el DOM sin necesidad de hover.
                    Es una nota para quien EDITA sobre cómo funciona Nexus por dentro. */}
                {editable && def.tip && <TipIcon text={def.tip} />}
                {/* Solo en el editor: el cliente nunca recibe esta sección (lib/artefactos/lo-interno.ts). */}
                {editable && def.soloParaElEquipo && <span className="stl-interno">{ROTULO_INTERNO}</span>}
              </div>
            </header>
          )}
          {/* Guía del agente — ayuda EDITABLE solo en la Plantilla del editor (el
              cliente no la ve). El agente la lee al generar. Vacío → brief de la config. */}
          {editable && showBriefs && (def.brief || briefOverride != null) && (
            <Editable
              as="p"
              className="stl-brief"
              editable
              value={effectiveBrief}
              placeholder="Guía para el agente en esta sección…"
              onCommit={(v) => onBriefChange?.(def.key, v)}
            />
          )}
          {sectionBody}
        </div>
      </section>
    );
  };

  const body = sortEnabled ? (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
      <SortableContext items={sortableKeys} strategy={verticalListSortingStrategy}>
        {config.sections.map((def, i) =>
          def.pinned ? (
            // Pinneada: posición fija, sin handle ni wrapper sortable.
            <Fragment key={def.key}>
              {renderSection(def)}
              {i === 0 && trasLaPortada}
            </Fragment>
          ) : (
            <Fragment key={def.key}>
              <SortableSection id={def.key}>{(handleProps) => renderSection(def, handleProps)}</SortableSection>
              {i === 0 && trasLaPortada}
            </Fragment>
          ),
        )}
      </SortableContext>
    </DndContext>
  ) : (
    config.sections.map((def, i) => (
      <Fragment key={def.key}>
        {renderSection(def)}
        {i === 0 && trasLaPortada}
      </Fragment>
    ))
  );

  const raiz = (
    <div className={palette === "internal" ? "stl stl-internal" : "stl"} ref={rootRef}>
      {body}
    </div>
  );
  /* El aspecto del documento entero entra por su config (`apariencia`, 2026-12-04): una envoltura con su clase
     (`.stl-editorial .stl …` en landing-engine.css). Sin aspecto, el DOM de siempre. */
  return config.apariencia ? <div className={`stl-${config.apariencia}`}>{raiz}</div> : raiz;
}
