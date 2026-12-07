"use client";

/**
 * components/canvas/KickoffWorkspace.tsx
 *
 * Editor interno (CSE) del Kickoff sobre el motor `LandingView` (mismo que Business
 * Cases): drag&drop de secciones, edición tipada por campos, ocultar/mostrar, y
 * "Subir al cliente". Reusa la capa de datos (useKickoffData) del renderer viejo.
 *
 * Adaptador motor↔kickoff:
 *  - config: secciones de CONTENIDO en el orden vivo de CanvasSection; hero pinneado
 *    primero; cronograma/procesos/cierre pinneados al final (ctxDriven, de ctx.kickoff).
 *  - sections: `blocks[CARD].data` (tipado) o `__legacyMd` (markdown viejo, fallback).
 *  - visibilidad: `hidden` ↔ `hiddenKickoffKeys` (por id de sección real; por key para
 *    las sintéticas cronograma/procesos).
 *  - onReorder → reorderSections (keys→ids, bienvenida siempre primero).
 *
 * El renderer viejo (KickoffLanding) y su escape `?kve=old` se borraron (Ola 4 del
 * plan de puestos) — rollback de esa ola = git revert.
 */
import { useEjecutarOperacionesDelChat } from "@/components/asistente/ejecutar-operaciones";
/* ⚠ La MISMA tabla que usa el servidor para correr el ejecutor en seco antes de acordar. Con
   dos literales, el chat podía acordar algo que este editor rechaza al aplicar. */
import { CAPACIDADES_POR_PIEZA } from "@/lib/canvas/capacidades-de-documento";
import { useCallback, useMemo, useState } from "react";
import LandingView, { type LandingSectionData } from "@/components/landing/LandingView";
import type { LandingContext } from "@/components/landing/types";
import SectionTools from "@/components/business-cases/SectionTools";
import { KICKOFF_DEF_BY_KEY } from "@/components/landing/configs/kickoff.defs";
import PublishBar from "./PublishBar";
import AgregarSeccion from "./AgregarSeccion";
import DocumentAssist from "@/components/ai/DocumentAssist";
import { useKickoffData } from "./useKickoffData";
import { usePublicarOcultasEnPantalla } from "@/components/print/PrintStaging";
import {
  buildKickoffConfig,
  buildKickoffSections,
  missingCtxSections,
  kickoffHiddenKey,
  KICKOFF_CTX_SECTIONS,
} from "./kickoff-landing-adapter";
import { applyAssignments, HORARIOS_KEY } from "@/lib/kickoff/horario-assignments";
import { completadorDeEquipo, completadorDeHorarios } from "@/lib/kickoff/completadores";
import { useDirectorioDelEquipo } from "@/components/canvas/kickoff-sections/useDirectorioDelEquipo";
import { newId } from "./kickoff-sections/types";
import { AvisoDeContinuidad } from "./kickoff-sections/AvisoDeContinuidad";
import { useAccesoYAcademy } from "./kickoff-sections/useAccesoYAcademy";
import { AddBtn } from "@/components/landing/inline";

const MAXW = 760;

export default function KickoffWorkspace({ projectId, canvasId }: { projectId: string; canvasId: string }) {
  const k = useKickoffData(projectId, canvasId);
  // Q (2026-10-27): el acceso al portal (vivo) y el catálogo de HubSpot Academy, para las dos secciones nuevas.
  const { acceso, academia } = useAccesoYAcademy(projectId);
  /* Un kickoff de antes de la ruta de Academy no tiene la sección: se suma solo si el CSE la pide (no al abrir, para no
     cambiarle el documento a un kickoff publicado sin que nadie lo decida). `POST /pieces/kickoff` crea las que faltan y
     nunca borra. */
  const [sumandoAcademy, setSumandoAcademy] = useState(false);
  const sinRutaDeAcademy = !k.loading && k.sections.length > 0 && !k.sections.some((s) => s.key === "ruta_academy");
  const sumarRutaDeAcademy = useCallback(async () => {
    setSumandoAcademy(true);
    try {
      const r = await fetch(`/api/projects/${projectId}/pieces/kickoff`, { method: "POST" });
      if (r.ok) await k.refetch();
    } finally {
      setSumandoAcademy(false);
    }
  }, [projectId, k]);

  /**
   * El chat de este documento ejecuta acá.
   *
   * ⛔ `puedeOcultar: false`, y NO es una limitación provisional mal puesta: el ojo del kickoff
   * escribe en `Project.hiddenKickoffKeys` —otra columna, indexada por id de sección y en estado
   * provisional hasta «Subir al cliente»— mientras el verbo genérico escribe en el Json del canvas.
   * Dejarlo en `true` haría que el chat escriba donde nadie lee: el hilo diría «aplicado» y el
   * cliente seguiría viendo la sección. La operación se rechaza con su motivo hasta que los dos
   * mecanismos se unifiquen, que es tanda propia.
   */
  /**
   * ⭐ Y las secciones CURADAS también se pueden tocar por chat, desde el 2026-08-22.
   *
   * Equipo y horarios llevan identificadores que el modelo no puede saber —el id de la persona en
   * el directorio, el id que el motor le exige a cada franja— así que su esquema de chat no los
   * declara y los pone la app. Un nombre que no resuelve se rechaza con la lista de quiénes hay,
   * nunca con «el más parecido».
   */
  const directorio = useDirectorioDelEquipo();
  const completadores = useMemo(
    () => ({
      equipo: completadorDeEquipo(directorio),
      horarios: completadorDeHorarios(newId),
    }),
    [directorio],
  );
  useEjecutarOperacionesDelChat(
    k,
    KICKOFF_DEF_BY_KEY,
    CAPACIDADES_POR_PIEZA["kickoff"],
    completadores,
  );

  const idByKey = useMemo(() => new Map(k.sections.map((s) => [s.key, s.id])), [k.sections]);

  // Config + data por sección vía el adaptador COMPARTIDO (idéntico a la vista externa).
  // k.sections ya viene ordenado por CanvasSection.order (GET orderBy order).
  const config = useMemo(() => buildKickoffConfig(k.sections.map((s) => s.key)), [k.sections]);

  const sections: LandingSectionData[] = useMemo(() => {
    const built = buildKickoffSections(k.sections);
    const real = k.sections.map((s, i) => ({
      key: s.key,
      // La asignación de horarios vive en un overlay vivo (no en el bloque): se superpone
      // acá para que el CSE vea al instante la franja que eligió el cliente.
      data: s.key === HORARIOS_KEY
        ? applyAssignments(built[i].data, k.horarioAssignments)
        : built[i].data,
      titleOverride: s.titleOverride,
      eyebrowOverride: s.eyebrowOverride,
      hidden: k.hiddenKeys.has(kickoffHiddenKey(s.key, s.id)),
    }));
    // Cronograma/procesos que este canvas todavía NO tiene como CanvasSection (pre-backfill):
    // se inyectan como fila sintética para que igual se rindan (al final, como antes).
    // `cierre` NO va acá — es una CanvasSection real (llega en `real`, con su CTA).
    const synthetic: LandingSectionData[] = missingCtxSections(k.sections.map((s) => s.key)).map((key) => ({
      key,
      data: {},
      hidden: k.hiddenKeys.has(key),
    }));
    // Defensa: `cierre` es `pinned` → el motor SIEMPRE lo rinde editable. Si el kickoff
    // aún no tiene su CanvasSection (pre-backfill), no hay bloque donde persistir →
    // marcamos `__noSection` para mostrarlo en solo-lectura + aviso (nunca edición
    // perdida en silencio). Con seed/backfill, `cierre` está en `real` y esto no aplica.
    const hasCierre = k.sections.some((s) => s.key === "cierre");
    const cierreFallback: LandingSectionData[] = hasCierre
      ? []
      : [{ key: "cierre", data: { __noSection: true } }];
    return [...real, ...synthetic, ...cierreFallback];
  }, [k.sections, k.hiddenKeys, k.horarioAssignments]);

  /* El ojo de "no visible" se guarda en el canvas en cada clic (lib/kickoff/ocultas-del-editor.ts) y el
     PDF ya lo lee de ahí; se sigue publicando el set en pantalla para cubrir el clic que todavía viaja
     cuando se aprieta exportar. */
  usePublicarOcultasEnPantalla(useMemo(() => [...k.hiddenKeys].sort(), [k.hiddenKeys]));

  // Al subir un logo nuevo el hero debe repintarlo sin recargar.
  const onClientLogoChange = useCallback((url: string | null) => k.setClientLogoUrl(url), [k]);

  const ctx: LandingContext = useMemo(
    () => ({
      clientName: k.clientName,
      clientLogoUrl: k.clientLogoUrl,
      clientLogoDarkUrl: k.clientLogoDarkUrl,
      clientLogoScale: k.clientLogoScale,
      // Piezas del hero, idénticas a las que consume el hero del Business Case.
      smarteamLogoUrl: k.smarteamLogoUrl,
      brandLogos: k.brandLogos,
      imageUploadUrl: `/api/projects/${projectId}/images`,
      clientLogoUploadUrl: k.clientId ? `/api/clients/${k.clientId}/logo` : null,
      onClientLogoChange,
      kickoff: {
        timeline: k.timeline,
        procesos: k.procesos,
        platformLogos: k.platformLogos,
        onProcesoStatusChange: k.confirmProceso,
        // Ocultar cronograma/procesos: la key sintética va directo a hiddenKickoffKeys.
        hiddenKeys: k.hiddenKeys,
        onToggleHidden: k.toggleHidden,
        // Coordinación (no contenido): se guarda al instante, sin "Subir al cliente".
        onAssignSession: k.assignSession,
        // La fecha de arranque desde la portada: mueve el ancla del cronograma.
        onSetArranque: k.cambiarArranque,
        // Sin arranque, el calendario de la portada propone la reunión de kickoff (no la escribe).
        arranqueDeLaReunion: k.arranqueDeLaReunion,
        accesoAlPortal: acceso ? { dadoEn: acceso.dadoEn } : null,
        academia,
      },
    }),
    [
      projectId, k.clientName, k.clientLogoUrl, k.clientLogoDarkUrl, k.clientLogoScale,
      k.smarteamLogoUrl, k.brandLogos, k.clientId,
      onClientLogoChange, k.timeline, k.procesos, k.platformLogos, k.confirmProceso,
      k.hiddenKeys, k.toggleHidden, k.assignSession, k.cambiarArranque, k.arranqueDeLaReunion,
      acceso, academia,
    ],
  );

  if (k.loading) {
    // `.stl` da el lienzo blanco/tipografía del documento mientras carga (el
    // wrapper legacy `.kickoff-landing` ya no envuelve al motor — Ola 6).
    return (
      <div className="stl">
        <div style={{ maxWidth: MAXW, margin: "0 auto", padding: "48px 24px", display: "flex", flexDirection: "column", gap: 16 }}>
          {[1, 2, 3].map((i) => (
            <div key={i} className="skeleton-shimmer" style={{ height: 120, borderRadius: 16 }} />
          ))}
        </div>
      </div>
    );
  }

  const draftProcesos = k.procesos.filter((p) => p.status === "DRAFT").length;

  return (
    <div>
      {k.error && (
        <div style={{ position: "sticky", top: 0, zIndex: 50, display: "flex", alignItems: "center", gap: 10, padding: "10px 16px", background: "#fef2f2", borderBottom: "1px solid #fecaca", color: "#b91c1c", fontSize: 13 }}>
          <span style={{ flex: 1 }}>{k.error}</span>
          <button onClick={() => k.clearError()} title="Cerrar" style={{ color: "#b91c1c", background: "transparent", border: "none", cursor: "pointer", fontSize: 18, lineHeight: 1 }}>×</button>
        </div>
      )}
      <PublishBar
        sticky
        hideWhenClean
        unpublished={k.dirty || draftProcesos > 0}
        onPublish={k.publishChanges}
        publishing={k.publishing}
        savedMessage={
          `Cambios guardados${draftProcesos > 0 ? ` (${draftProcesos} ${draftProcesos === 1 ? "proceso sin confirmar" : "procesos sin confirmar"})` : ""} — el cliente todavía no los ve.` +
          (k.cronogramaSinSubir ? " El cronograma que ve el cliente quedó atrás y se publica junto con el kickoff." : "") +
          (k.cronogramaSinPublicar ? " El cronograma todavía no está publicado: el cliente verá la portada con su fecha de arranque, pero no el cronograma." : "")
        }
      />
      {/* Assist de documento: instrucción → propuesta → revisar → aplicar por
          upsertCardData. El apply marca dirty solo (onContentChange del hook) —
          el cliente no ve nada hasta "Subir al cliente". */}
      {/* El estilo va a DocumentAssist y no a un div de afuera: con chat no pinta nada (2026-10-04). */}
      <DocumentAssist
          style={{ maxWidth: MAXW, margin: "0 auto", padding: "14px 24px 0" }}
          url={`/api/projects/${projectId}/canvas-assist`}
          extraBody={{ canvasId }}
          dialogTitle="Mejorar el kickoff con IA"
          chips={["Dale más energía de arranque al texto", "Aclara los objetivos con lo del handoff", "Resume las secciones largas"]}
          placeholder='Ej: "haz la bienvenida más cercana y concreta"'
          labelFor={(key) => k.sections.find((s) => s.key === key)?.label ?? key}
          onApplySection={(key, data) => {
            const s = k.sections.find((x) => x.key === key);
            if (!s) return;
            const card = s.blocks.find((b) => b.blockType === "CARD");
            return k.upsertCardData(s.id, card?.id ?? null, data);
          }}
        />
      {sinRutaDeAcademy && (
        <div style={{ maxWidth: MAXW, margin: "0 auto", padding: "8px 24px 0" }}>
          <AddBtn onClick={() => void (sumandoAcademy ? null : sumarRutaDeAcademy())} label={sumandoAcademy ? "Sumando…" : "Sumar la sección «Tu ruta en HubSpot Academy»"} />
        </div>
      )}
      {/* La misma píldora que ve el cliente (servicio recurrente): el CSE ve lo que se publica. */}
      <div style={{ position: "relative" }}>
      {k.recurrent && <AvisoDeContinuidad />}
      <LandingView
        config={config}
        ctx={ctx}
        sections={sections}
        mode="edit"
        showBriefs={false}
        // Mismo overlay que el editor de Business Cases: ✨IA + 🗑Limpiar por sección.
        // El ojo 👁 (ocultar) y el handle ⠿ (mover) los pinta el propio motor.
        // Sin bloque (cronograma/procesos, que se alimentan de ctx) devuelve null.
        renderOverlay={(key) => (
          <SectionTools
            section={k.sections.find((s) => s.key === key)}
            hook={k}
            isTemplate={false}
            defsByKey={KICKOFF_DEF_BY_KEY}
          />
        )}
        onSectionChange={(key, data) => {
          const s = k.sections.find((x) => x.key === key);
          if (!s) return; // sección inexistente (sintética o `cierre` pre-backfill)
          // Cronograma/procesos NO tienen bloque: su contenido vive en ProjectTimeline y en
          // los flowcharts. Su CanvasSection existe solo por el `order` — nunca sembrarle un CARD.
          if (KICKOFF_CTX_SECTIONS.includes(key as (typeof KICKOFF_CTX_SECTIONS)[number])) return;
          const cardBlock = s.blocks.find((b) => b.blockType === "CARD");
          // Legacy con bloques TEXT y sin CARD: read-only (manda el fallback markdown).
          if (!cardBlock && s.blocks.length > 0) return;
          // Sin CARD y sin bloques (sección creada por un reconcile pero nunca generada):
          // `upsertCardData` lo crea. Antes la edición se descartaba EN SILENCIO.
          void k.upsertCardData(s.id, cardBlock?.id ?? null, data);
        }}
        onTitleChange={(key, title) => {
          const id = idByKey.get(key);
          if (id) k.renameSection(id, title);
        }}
        onEyebrowChange={(key, eyebrow) => {
          const id = idByKey.get(key);
          if (id) k.setEyebrow(id, eyebrow);
        }}
        onToggleHidden={(key, hidden) => {
          // La mayoría se oculta por id de CanvasSection; cronograma/procesos por su KEY
          // (compatibilidad con los 133 y con el gate del chokepoint). Ver kickoffHiddenKey.
          k.toggleHidden(kickoffHiddenKey(key, idByKey.get(key)), hidden);
        }}
        onReorder={(keys) => {
          // keys = las de CONTENIDO en el orden nuevo (el motor excluye hero y cierre, pinneados).
          // Incluye cronograma/procesos: son CanvasSections reales, con `order` propio.
          // Un kickoff pre-backfill no las tiene → `idByKey` no las resuelve y se filtran solas.
          // Las no enviadas (cierre) las deja al final el propio endpoint PATCH.
          const bienvenidaId = idByKey.get("bienvenida");
          const contentIds = keys.map((kk) => idByKey.get(kk)).filter((x): x is string => !!x);
          const ordered = [bienvenidaId, ...contentIds].filter((x): x is string => !!x);
          if (ordered.length) k.reorderSections(ordered);
        }}
        onDuplicate={(key) => {
          const id = idByKey.get(key);
          if (!id) return;
          /* La copia de una sección oculta nace oculta: el ojo del kickoff vive en `hiddenKickoffKeys` (por id), así que lo
             pone el editor apenas el servidor la crea. */
          const oculta = k.hiddenKeys.has(kickoffHiddenKey(key, id));
          void k.duplicateSection(id).then((copia) => {
            if (copia && oculta) k.toggleHidden(kickoffHiddenKey(copia.key, copia.id), true);
          });
        }}
      />
      </div>
      {/* «+ Agregar sección» (2026-11-12): las del catálogo del kickoff (la IA las escribe al generar) o una propia. Lo
          nuevo queda en «cambios sin subir» hasta «Subir al cliente», como cualquier edición. */}
      <AgregarSeccion
        projectId={projectId}
        canvasId={canvasId}
        cuantasSecciones={k.sections.length}
        seMuestra={(key) => buildKickoffConfig([key]).sections.some((d) => d.key === key)}
        onAgregarDelCatalogo={(key) => k.addCatalogSection(key)}
        onAgregarPropia={(nombre, tipo) => k.addSection(nombre, tipo)}
      />
    </div>
  );
}
