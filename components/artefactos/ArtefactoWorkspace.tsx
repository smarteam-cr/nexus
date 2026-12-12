"use client";

/**
 * components/artefactos/ArtefactoWorkspace.tsx — el editor de una COPIA de un tipo (etapa V3 de docs/artefactos-plan.md):
 * una segunda planificación, otro kickoff, un plan de adopción, una integración técnica.
 *
 * No reusa el editor de siempre de cada tipo a propósito: esos traen sus botones (generar por /analyze, el selector de
 * plantilla, publicar el kickoff), que buscan el documento por su `slug` y le escribirían al de siempre. Este pinta el
 * MISMO motor con el MISMO adaptador del tipo (components/artefactos/adaptadores.ts, que comparten la vista del enlace y
 * el PDF: quien escribe ve lo que se comparte), edita por id, y genera por su propia puerta
 * (`/artefactos/[canvasId]/generar`). «Mejorar con IA» es el assist de siempre (`canvas-assist`, por id).
 *
 * Un tipo con vistas (el diseño de la integración, 4 dic) muestra arriba sus dos pestañas, pinta una a la vez y reordena
 * dentro de la abierta sin mover la otra (lib/diseno-integracion/vistas.ts). Y una sección con lo que le falta
 * (lib/landing/lo-que-falta.ts) lleva arriba su recuadro ámbar, con el botón que la regenera sola (`seccion`).
 *
 * El diseño de la integración se puede RECORRER (4 dic, components/recorridos/RecorridoDelDocumento.tsx): sección por
 * sección, en el orden de las pestañas, con una explicación y un comentario por sección; al final, «Regenerar con mis
 * comentarios» reescribe solo las comentadas (`comentarios: true` en la misma puerta de generar). La explicación la escribe
 * la IA al abrir el recorrido (`/artefactos/[canvasId]/recorrido`, con caché por la huella de cada sección); mientras llega,
 * o si no llega, se ve la de respaldo armada desde lo que dice la sección. Una explicación de la IA vale mientras la sección
 * siga como estaba cuando se pidió: si alguien la edita, vuelve el respaldo y se pide de nuevo.
 */
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import LandingView, { type LandingSectionData } from "@/components/landing/LandingView";
import type { LandingContext } from "@/components/landing/types";
import { useCanvasSections, type SectionWithBlocks } from "@/components/canvas/useCanvasSections";
import DocumentAssist from "@/components/ai/DocumentAssist";
import { Alert, Button, ConfirmDialog } from "@/components/ui";
import VeloDeGeneracion from "@/components/canvas/VeloDeGeneracion";
import { useToast } from "@/components/ui/Toast";
import { adaptadorDelTipo } from "./adaptadores";
import AgregarSeccion from "@/components/canvas/AgregarSeccion";
import { tipoDeArtefacto } from "@/lib/artefactos/tipos";
import { PestanasDeLaVista, idDeLaPestana } from "@/components/landing/diseno-integracion/PestanasDeLaVista";
import { configDeLaVista, ordenDespuesDeReordenarLaVista, tieneVistas, type Vista } from "@/lib/diseno-integracion/vistas";
import { conLoQueFalta, loQueFalta } from "@/lib/landing/lo-que-falta";
import FaltaDeLaSeccion from "./FaltaDeLaSeccion";
import RecorridoDelDocumento from "@/components/recorridos/RecorridoDelDocumento";
import ComentariosDelDocumento from "@/components/recorridos/ComentariosDelDocumento";
import { pasosDelDocumento, type PasoDelDocumento } from "@/lib/recorridos/del-documento";
import { pendientes, type ComentarioDeSeccion } from "@/lib/recorridos/comentarios";
import { huellaDeLaSeccion, seccionDeLaFila } from "@/lib/recorridos/explicaciones";
import { EXPLICADORES_DEL_DISENO } from "@/lib/diseno-integracion/recorrido";
import FirmasDelDocumento from "@/components/firmas/FirmasDelDocumento";
// Qué tipos se recorren, se comentan y se firman, y qué secciones reescribe la IA: una sola fuente, la de las rutas.
import { defsDelRecorrido, laIaReescribe, tieneRecorrido } from "@/lib/artefactos/recorrido-del-tipo";
import { esSeccionInterna } from "@/lib/artefactos/lo-interno";
import { armarPasosDeLaPortada, type DatosDeLaFranja } from "@/lib/diseno-integracion/pasos-de-la-portada";
import type { EstadoDeLaFirma } from "@/lib/firmas/firmas";

/**
 * La huella de cada sección como la ve la pantalla (su título y la data de su bloque CARD), sacada igual que en el servidor
 * (`seccionDeLaFila` + `huellaDeLaSeccion`): viaja en el pedido, y el servidor no explica una sección cuyo contenido en la
 * base es otro (`desfasadas`). Con ella se sabe también si una explicación de la IA sigue valiendo.
 */
function huellasDeLasSecciones(sections: readonly SectionWithBlocks[], defs: Readonly<Record<string, { label: string }>> | null): Record<string, string> {
  return Object.fromEntries(
    sections.map((s) => [s.key, huellaDeLaSeccion(seccionDeLaFila({ titleOverride: s.titleOverride, label: s.label, labelDeLaDefinicion: defs?.[s.key]?.label, blocks: s.blocks }))]),
  );
}

/** La sección marcada mientras se recorre: el borde de la marca, por dentro (el documento recorta lo de afuera). */
function marcarSeccion(raiz: HTMLElement | null, key: string | null, intentos = 12) {
  if (!raiz) return;
  for (const el of raiz.querySelectorAll<HTMLElement>("[data-recorrido-actual]")) {
    el.removeAttribute("data-recorrido-actual");
    el.style.outline = "";
    el.style.outlineOffset = "";
  }
  if (!key) return;
  const el = raiz.querySelector<HTMLElement>(`[data-seccion="${CSS.escape(key)}"]`);
  // Al cambiar de pestaña, la sección aparece unos cuadros después.
  if (!el) {
    if (intentos > 0) requestAnimationFrame(() => marcarSeccion(raiz, key, intentos - 1));
    return;
  }
  el.setAttribute("data-recorrido-actual", "");
  el.style.outline = "3px solid var(--color-brand)";
  el.style.outlineOffset = "-3px";
  el.style.scrollMarginTop = "88px";
  const quieto = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  el.scrollIntoView({ behavior: quieto ? "auto" : "smooth", block: "start" });
}

/** La píldora del chrome del motor: el mismo look que «Ocultar» (components/business-cases/SectionTools.tsx). */
const PILDORA_DE_BORRAR = {
  display: "inline-flex",
  alignItems: "center",
  padding: "4px 9px",
  borderRadius: 999,
  cursor: "pointer",
  fontSize: 11,
  fontWeight: 600,
  lineHeight: 1,
  border: "1px solid rgba(0,0,0,0.12)",
  background: "rgba(255,255,255,0.92)",
  color: "#b91c1c",
} as const;

interface Corrida {
  id: string;
  estado: "RUNNING" | "DONE" | "ERROR";
  fase: string | null;
  error: string | null;
}

export default function ArtefactoWorkspace({
  projectId,
  canvasId,
  tipo,
  clientName,
  conContenido,
  onGenerado,
}: {
  projectId: string;
  canvasId: string;
  tipo: string;
  clientName: string;
  /** ¿Tiene algo escrito de verdad? (el criterio del riel: la semilla no cuenta). Regenerar eso se confirma. */
  conContenido: boolean;
  /** Terminó una corrida: el panel vuelve a leer el listado (el punto del riel pasa a verde). */
  onGenerado?: () => void;
}) {
  const [nonce, setNonce] = useState(0);
  const cs = useCanvasSections(`/api/projects/${projectId}`, canvasId, undefined, { poll: false });
  const { flushPending } = cs;
  const t = tipoDeArtefacto(tipo);
  const adaptador = adaptadorDelTipo(tipo);
  const toast = useToast();
  const [corrida, setCorrida] = useState<Corrida | null>(null);
  const [porBorrar, setPorBorrar] = useState<{ id: string; nombre: string } | null>(null);
  const base = `/api/projects/${projectId}/artefactos/${canvasId}/generar`;
  const vigilando = useRef<ReturnType<typeof setInterval> | null>(null);
  /** Qué se pidió en la corrida en curso: el aviso del final lo dice (una sección no es «el documento quedó escrito»). */
  const pedido = useRef<string | null>(null);
  const [confirmando, setConfirmando] = useState(false);
  const [marca, setMarca] = useState<Partial<LandingContext> | null>(null);
  const [resultados, setResultados] = useState<NonNullable<LandingContext["diagnostico"]>["resultados"]>(undefined);
  const [vista, setVista] = useState<Vista>("negocio");
  // La franja de pasos de la portada (solo este editor): las firmas y lo que juntó el servidor, de la ruta de las firmas.
  const [firmasDelDoc, setFirmasDelDoc] = useState<EstadoDeLaFirma[]>([]);
  const [franja, setFranja] = useState<DatosDeLaFranja | null>(null);
  const idDelPanel = useId();
  // El recorrido y sus comentarios (solo los tipos recorribles).
  const defsParaRecorrer = defsDelRecorrido(tipo);
  const [recorriendo, setRecorriendo] = useState(false);
  const [comentarios, setComentarios] = useState<ComentarioDeSeccion[]>([]);
  const [puedeComentar, setPuedeComentar] = useState(false);
  const [verComentarios, setVerComentarios] = useState(false);
  const [aplicando, setAplicando] = useState(false);
  /* ¿Llegó al final del recorrido en esta visita? Lo usan las firmas: sin eso, quien firma lo acepta. */
  const [hizoElRecorrido, setHizoElRecorrido] = useState(false);
  const documento = useRef<HTMLDivElement>(null);
  const urlComentarios = `/api/projects/${projectId}/artefactos/${canvasId}/comentarios`;
  const urlRecorrido = `/api/projects/${projectId}/artefactos/${canvasId}/recorrido`;
  /* Las explicaciones de la IA y cómo estaba cada sección cuando se pidieron (`firmas`). */
  const [explicadas, setExplicadas] = useState<{ porKey: Record<string, string>; firmas: Record<string, string> } | null>(null);
  const [explicando, setExplicando] = useState(false);
  const pedidoDeExplicaciones = useRef(0);

  const leerComentarios = useCallback(
    () =>
      fetch(urlComentarios)
        .then((r) => (r.ok ? r.json() : null) as Promise<{ comentarios?: ComentarioDeSeccion[]; puedeComentar?: boolean } | null>)
        .then((j) => {
          if (!j) return;
          setComentarios(j.comentarios ?? []);
          setPuedeComentar(j.puedeComentar === true);
        })
        .catch(() => {}),
    [urlComentarios],
  );
  useEffect(() => {
    if (defsParaRecorrer) void leerComentarios();
  }, [defsParaRecorrer, leerComentarios]);

  // El nombre y el logo del cliente: los mismos que abre el enlace (quien escribe ve lo que se comparte).
  useEffect(() => {
    void fetch(`/api/projects/${projectId}/client-logo`)
      .then(
        (r) =>
          (r.ok ? r.json() : null) as Promise<{
            clientName?: string;
            logoUrl?: string | null;
            logoDarkUrl?: string | null;
            logoScale?: number | null;
            smarteamLogoUrl?: string | null;
            brandLogos?: Record<string, string>;
          } | null>,
      )
      .then((j) => {
        if (!j) return;
        setMarca({
          clientName: j.clientName ?? clientName,
          clientLogoUrl: j.logoUrl ?? null,
          clientLogoDarkUrl: j.logoDarkUrl ?? null,
          clientLogoScale: j.logoScale ?? null,
          smarteamLogoUrl: j.smarteamLogoUrl ?? null,
          brandLogos: j.brandLogos ?? {},
        });
      })
      .catch(() => {});
    // La línea base y la meta de los objetivos, las mismas del enlace.
    if (tipo !== "diagnosis") return;
    void fetch(`/api/projects/${projectId}/handoff-resultados`)
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { resultados?: NonNullable<LandingContext["diagnostico"]>["resultados"] } | null) => setResultados(j?.resultados))
      .catch(() => {});
  }, [projectId, clientName, tipo]);

  /* Lo que hay que hacer al terminar una corrida, en un ref: `cs` es un objeto nuevo en cada render, y con él en las
     dependencias el efecto de abajo corría en cada render, pedía sin parar y borraba el intervalo antes de ver el fin. */
  const alTerminar = useRef<() => void>(() => {});
  useEffect(() => {
    alTerminar.current = () => {
      void cs.refetch();
      if (defsParaRecorrer) void leerComentarios();
      // El documento cambió: lo recorrido antes ya no es lo que se firmaría.
      setHizoElRecorrido(false);
      setNonce((n) => n + 1);
      onGenerado?.();
      toast.success(pedido.current ?? `Listo: ${t?.conArticulo ?? "el documento"} quedó escrito. Revísalo antes de compartirlo.`);
      pedido.current = null;
    };
  });

  const leerCorrida = useCallback(async (): Promise<Corrida | null> => {
    const r = await fetch(base).catch(() => null);
    if (!r?.ok) return null;
    const j = (await r.json().catch(() => null)) as { corrida: Corrida | null } | null;
    return j?.corrida ?? null;
  }, [base]);

  const vigilar = useCallback(() => {
    if (vigilando.current) return;
    vigilando.current = setInterval(() => {
      void leerCorrida().then((c) => {
        setCorrida(c);
        if (c && c.estado !== "RUNNING") {
          if (vigilando.current) clearInterval(vigilando.current);
          vigilando.current = null;
          if (c.estado === "DONE") alTerminar.current();
        }
      });
    }, 3000);
  }, [leerCorrida]);

  // Al abrir, ¿ya se estaba generando? (otra pestaña, o se recargó a mitad).
  useEffect(() => {
    void leerCorrida().then((c) => {
      setCorrida(c);
      if (c?.estado === "RUNNING") vigilar();
    });
    return () => {
      if (vigilando.current) clearInterval(vigilando.current);
      vigilando.current = null;
    };
  }, [leerCorrida, vigilar]);

  /** Todo el documento, solo una sección (`seccion`, con lo que contó la persona en `instrucciones`) o solo las comentadas. */
  const generar = async (solo?: { seccion: string; instrucciones: string } | { comentarios: true }): Promise<boolean> => {
    const r = await fetch(base, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(!solo ? {} : "comentarios" in solo ? { comentarios: true } : { seccion: solo.seccion, instrucciones: solo.instrucciones || null }),
    }).catch(() => null);
    const j = (await r?.json().catch(() => null)) as { runId?: string; error?: string } | null;
    if (!r?.ok || !j?.runId) {
      toast.error(j?.error ?? "No se pudo empezar. Inténtalo de nuevo.");
      return false;
    }
    const nombre = solo && "seccion" in solo ? (cs.sections.find((s) => s.key === solo.seccion)?.titleOverride?.trim() || cs.sections.find((s) => s.key === solo.seccion)?.label) : null;
    pedido.current = !solo
      ? null
      : "comentarios" in solo
        ? "Listo: las secciones comentadas quedaron reescritas. Lo de antes queda en las versiones."
        : `Listo: «${nombre ?? "la sección"}» quedó reescrita.${solo.instrucciones ? " Lo que agregaste quedó en las notas de este documento." : ""} Lo de antes queda en las versiones.`;
    setCorrida({ id: j.runId, estado: "RUNNING", fase: "Empezando…", error: null });
    vigilar();
    return true;
  };

  const idPorKey = useMemo(() => new Map(cs.sections.map((s) => [s.key, s.id])), [cs.sections]);
  const completa = useMemo(() => {
    const c = adaptador?.config(cs.sections.map((s) => s.key)) ?? null;
    // Lo que es solo para el equipo lleva su rótulo en el editor (lib/artefactos/lo-interno.ts): el cliente no lo recibe.
    return c && { ...c, sections: c.sections.map((d) => (esSeccionInterna(tipo, d.key) ? { ...d, soloParaElEquipo: true } : d)) };
  }, [adaptador, cs.sections, tipo]);
  const conVistas = !!completa && tieneVistas(completa.sections);
  const config = useMemo(() => (completa && conVistas ? configDeLaVista(completa, vista) : completa), [completa, conVistas, vista]);
  const sections: LandingSectionData[] = useMemo(() => {
    if (!adaptador) return [];
    const built = adaptador.sections(cs.sections);
    return cs.sections.map((s, i) => ({
      key: s.key,
      data: built[i]?.data ?? null,
      titleOverride: s.titleOverride,
      eyebrowOverride: s.eyebrowOverride,
      hidden: s.hidden === true,
    }));
  }, [adaptador, cs.sections]);
  const ctx: LandingContext = useMemo(() => {
    const delTipo = adaptador?.ctx?.(sections) ?? {};
    return {
      clientName,
      ...(marca ?? {}),
      ...delTipo,
      ...(resultados && delTipo.diagnostico ? { diagnostico: { ...delTipo.diagnostico, resultados } } : {}),
      // El editor de una copia es del equipo: ve lo que el cliente no (el detalle técnico de las automatizaciones).
      planificacion: { ...delTipo.planificacion, delEquipo: true },
      // La pestaña abierta: la portada editorial va compacta en la de quien integra.
      vistaAbierta: vista,
      // La franja de los 5 pasos de la portada: solo en el editor de un documento que se firma, ya armada. Sin lo que junta
      // el servidor (falló o no llegó), no se pinta: mejor nada que pasos «Falta» que no son ciertos.
      ...(tieneRecorrido(tipo) && firmasDelDoc.length && franja ? { pasosDeLaPortada: armarPasosDeLaPortada(franja, firmasDelDoc) } : {}),
    };
  }, [adaptador, clientName, marca, resultados, sections, vista, tipo, firmasDelDoc, franja]);
  const conDeLaIa = cs.sections.some((s) => s.blocks.some((b) => b.source === "AGENT"));
  const conAlgo = cs.sections.some((s) => s.key !== "cierre" && s.blocks.length > 0);
  const generando = corrida?.estado === "RUNNING";
  const portada = completa?.sections[0]?.key;
  const estructurales: readonly string[] = t?.estructurales ?? [];
  /* Solo cuentan los comentarios que se pueden aplicar: los de una sección que la IA reescribe y que sigue en el documento.
     Los de una propia o del cierre no se ofrecen para regenerar (la IA no los aplicaría y el botón fallaría). */
  const seComenta = useCallback((key: string) => laIaReescribe(tipo, key) && idPorKey.has(key), [tipo, idPorKey]);
  const porAplicar = pendientes(comentarios).filter((c) => seComenta(c.seccion));
  const seccionesComentadas = new Set(porAplicar.map((c) => c.seccion)).size;

  /* Cómo está cada sección ahora: una explicación de la IA vale solo para la sección tal como estaba cuando se pidió. */
  const firmas = useMemo(() => huellasDeLasSecciones(cs.sections, defsParaRecorrer), [cs.sections, defsParaRecorrer]);
  const firmasVigentes = useRef(firmas);
  useEffect(() => {
    firmasVigentes.current = firmas;
  }, [firmas]);
  const pedirExplicaciones = useCallback(async () => {
    const n = ++pedidoDeExplicaciones.current;
    setExplicando(true);
    /* Primero los guardados que siguen en vuelo: así el servidor lee lo que la pantalla muestra. Y por las dudas viaja la
       huella de cada sección: la que no coincide con la base no se explica (se queda el respaldo hasta que coincida). */
    await flushPending();
    const pedidas = firmasVigentes.current;
    const r = await fetch(urlRecorrido, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ huellas: pedidas }) }).catch(() => null);
    const j = r?.ok ? ((await r.json().catch(() => null)) as { explicaciones?: Record<string, string> } | null) : null;
    if (n !== pedidoDeExplicaciones.current) return; // llegó una más nueva
    setExplicando(false);
    // Sin la IA (falló, tardó o el rol no tiene la celda): se queda el respaldo, sin aviso.
    if (j?.explicaciones) setExplicadas({ porKey: j.explicaciones, firmas: pedidas });
  }, [urlRecorrido, flushPending]);
  // Al abrir el recorrido, se piden (el botón); al cerrarlo, una respuesta que llegue tarde ya no se usa (`cerrarRecorrido`).
  const abrirRecorrido = () => {
    setRecorriendo(true);
    void pedirExplicaciones();
  };
  /* Si una sección cambia mientras se recorre (alguien la editó o la IA la regeneró), su explicación vuelve al respaldo y se
     piden de nuevo cuando el documento se queda quieto: el servidor rehace solo las que cambiaron. */
  const cambioAlgo = !!explicadas && Object.keys(firmas).some((k) => explicadas.firmas[k] !== undefined && explicadas.firmas[k] !== firmas[k]);
  useEffect(() => {
    if (!recorriendo || !cambioAlgo || generando) return;
    const t = setTimeout(() => void pedirExplicaciones(), 2500);
    return () => clearTimeout(t);
  }, [recorriendo, cambioAlgo, generando, firmas, pedirExplicaciones]);

  /* Los pasos se arman AL MOSTRAR, desde lo que dice cada sección ahora: si alguien la corrige durante el recorrido, la
     explicación de respaldo cambia con ella, y la de la IA se deja de usar hasta que llegue la nueva. */
  const pasos = useMemo(() => {
    if (!recorriendo || !completa || !defsParaRecorrer) return [];
    const base = pasosDelDocumento(
      completa.sections.map((d) => ({
        key: d.key,
        label: d.label,
        vista: d.vista,
        ctxDriven: d.ctxDriven,
        vacia: d.vacia ? (data: unknown) => d.vacia!(data) : undefined,
        sectionType: defsParaRecorrer[d.key]?.sectionType ?? "",
        tip: defsParaRecorrer[d.key]?.tip,
      })),
      sections,
      EXPLICADORES_DEL_DISENO,
    );
    return base.map((p) => {
      const texto = explicadas?.porKey[p.key];
      return texto && explicadas.firmas[p.key] === firmas[p.key] ? { ...p, explicacion: texto, deLaIa: true } : p;
    });
  }, [recorriendo, completa, defsParaRecorrer, sections, explicadas, firmas]);
  const irASeccion = useCallback((p: PasoDelDocumento) => {
    if (p.vista) setVista(p.vista);
    requestAnimationFrame(() => marcarSeccion(documento.current, p.key));
  }, []);
  const cerrarRecorrido = useCallback(() => {
    setRecorriendo(false);
    pedidoDeExplicaciones.current++;
    setExplicando(false);
    marcarSeccion(documento.current, null);
  }, []);

  const comentar = async (seccion: string, texto: string): Promise<boolean> => {
    const r = await fetch(urlComentarios, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ seccion, texto }) }).catch(() => null);
    const j = (await r?.json().catch(() => null)) as { comentarios?: ComentarioDeSeccion[]; error?: string } | null;
    if (!r?.ok || !j?.comentarios) {
      toast.error(j?.error ?? "No se pudo guardar el comentario. Inténtalo de nuevo.");
      return false;
    }
    setComentarios(j.comentarios);
    return true;
  };
  const borrarComentario = async (id: string) => {
    const r = await fetch(`${urlComentarios}?id=${encodeURIComponent(id)}`, { method: "DELETE" }).catch(() => null);
    const j = (await r?.json().catch(() => null)) as { comentarios?: ComentarioDeSeccion[]; error?: string } | null;
    if (!r?.ok || !j?.comentarios) {
      toast.error(j?.error ?? "No se pudo borrar el comentario.");
      return;
    }
    setComentarios(j.comentarios);
  };

  if (!adaptador || !config || !completa) {
    return <Alert variant="danger">Este documento es de un tipo que todavía no se puede abrir acá ({tipo}).</Alert>;
  }
  if (cs.loading) {
    return (
      <div className="space-y-4">
        {[1, 2, 3].map((i) => (
          <div key={i} className="min-h-[120px] rounded-lg border border-line bg-surface p-5">
            <div className="skeleton-shimmer h-3 w-1/3 rounded" />
            <div className="skeleton-shimmer mt-3 h-2.5 w-4/5 rounded" />
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="relative space-y-3">
      {generando && (
        <VeloDeGeneracion
          rotulo={`Escribiendo ${t?.conArticulo ?? "el documento"}`}
          detalle={`${corrida?.fase && corrida.fase !== "Empezando…" ? `${corrida.fase} ` : ""}Puedes seguir en otra parte de Nexus: te avisa al terminar.`}
        />
      )}
      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-line bg-surface-muted px-3 py-2 text-xs">
        <span className="min-w-0 flex-1 text-fg-secondary">
          {conDeLaIa
            ? "Regenerar reescribe las secciones que escribe la IA, también lo que corregiste a mano. Queda una foto de antes en las versiones."
            : `La IA escribe ${t?.conArticulo ?? "el documento"} con lo vendido, las reuniones del proyecto (o solo las que elijas en «Contexto adicional») y los demás documentos.`}
        </span>
        <Button size="xs" variant={conDeLaIa ? "secondary" : "primary"} disabled={generando} onClick={() => (conContenido || conDeLaIa ? setConfirmando(true) : void generar())}>
          {conDeLaIa ? "Regenerar con IA" : "Generar con IA"}
        </Button>
      </div>
      <ConfirmDialog
        open={confirmando}
        title="¿Regenerar este documento?"
        description="La IA reescribe sus secciones, también lo que corregiste a mano. Lo de antes queda en las versiones, de donde puedes traerlo."
        confirmLabel="Regenerar"
        onCancel={() => setConfirmando(false)}
        onConfirm={() => {
          setConfirmando(false);
          void generar();
        }}
      />
      {defsParaRecorrer && conAlgo && (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <Button size="xs" variant="secondary" disabled={generando || recorriendo} onClick={abrirRecorrido}>
            Recorrer el diseño
          </Button>
          {porAplicar.length > 0 ? (
            <>
              <Button size="xs" variant="link" onClick={() => setVerComentarios(true)}>
                {porAplicar.length === 1 ? "1 comentario por aplicar" : `${porAplicar.length} comentarios por aplicar`}
                {` en ${seccionesComentadas === 1 ? "1 sección" : `${seccionesComentadas} secciones`}`}
              </Button>
              <Button size="xs" variant="ghost" disabled={generando} onClick={() => setAplicando(true)}>
                Regenerar con mis comentarios
              </Button>
            </>
          ) : (
            comentarios.length > 0 && (
              <Button size="xs" variant="link" onClick={() => setVerComentarios(true)}>
                Ver los comentarios
              </Button>
            )
          )}
        </div>
      )}
      {/* Montado también mientras se genera: una corrida que arranca a mitad del recorrido (el recuadro de lo que falta)
          no se lleva lo escrito ni lo devuelve al paso 1. */}
      {recorriendo && (
        <RecorridoDelDocumento
          rotulo={`Recorrido · ${t?.nombre ?? "Documento"}`}
          pasos={pasos}
          comentarios={comentarios}
          puedeComentar={puedeComentar}
          seComenta={seComenta}
          onIr={irASeccion}
          onComentar={comentar}
          onBorrar={borrarComentario}
          onCerrar={cerrarRecorrido}
          onRegenerar={() => setAplicando(true)}
          ocupado={generando}
          onLlegoAlFinal={() => setHizoElRecorrido(true)}
          explicando={explicando}
        />
      )}
      {tieneRecorrido(tipo) && conAlgo && (
        <FirmasDelDocumento projectId={projectId} canvasId={canvasId} hizoElRecorrido={hizoElRecorrido} cambio={cs.sections} onFirmas={setFirmasDelDoc} onFranja={setFranja} />
      )}
      <ComentariosDelDocumento
        open={verComentarios}
        onClose={() => setVerComentarios(false)}
        comentarios={comentarios}
        nombreDe={(key) => {
          const s = cs.sections.find((x) => x.key === key);
          return s?.titleOverride?.trim() || s?.label || key;
        }}
        puedeBorrar={puedeComentar}
        seAplica={seComenta}
        onBorrar={(id) => void borrarComentario(id)}
        onRegenerar={() => setAplicando(true)}
        ocupado={generando}
      />
      <ConfirmDialog
        open={aplicando}
        title="¿Regenerar con los comentarios?"
        description={`La IA reescribe solo ${seccionesComentadas === 1 ? "la sección comentada" : `las ${seccionesComentadas} secciones comentadas`}, con cada comentario como instrucción, también lo que corregiste a mano en ellas. Las demás no cambian. Lo de antes queda en las versiones.`}
        confirmLabel="Regenerar"
        onCancel={() => setAplicando(false)}
        onConfirm={() => {
          setAplicando(false);
          setVerComentarios(false);
          void generar({ comentarios: true }).then((ok) => ok && cerrarRecorrido());
        }}
      />
      {corrida?.estado === "ERROR" && corrida.error && <Alert variant="danger">{corrida.error}</Alert>}
      {cs.error && (
        <Alert variant="danger" onDismiss={() => cs.clearError()}>
          {cs.error}
        </Alert>
      )}
      <ConfirmDialog
        open={!!porBorrar}
        title={`¿Borrar «${porBorrar?.nombre}»?`}
        description="Se va de este documento con todo lo que tenga escrito, regenerar no la devuelve y no se puede deshacer. Para esconderla del cliente sin perderla, usa «Ocultar»."
        confirmLabel="Borrar"
        onCancel={() => setPorBorrar(null)}
        onConfirm={() => {
          if (porBorrar) void cs.removeSection(porBorrar.id);
          setPorBorrar(null);
        }}
      />
      {conAlgo && !generando && (
        <DocumentAssist
          url={`/api/projects/${projectId}/canvas-assist`}
          extraBody={{ canvasId }}
          dialogTitle={`Mejorar «${t?.nombre ?? "el documento"}» con IA`}
          chips={["Hazlo más concreto", "Ordénalo por prioridad", "Sácale lo que no está respaldado"]}
          placeholder='Ej.: "agrega la sección de lo que debe entregar el cliente"'
          labelFor={(key) => cs.sections.find((s) => s.key === key)?.label ?? key}
          onApplySection={(key, data) => {
            const s = cs.sections.find((x) => x.key === key);
            if (!s) return;
            const card = s.blocks.find((b) => b.blockType === "CARD");
            return cs.upsertCardData(s.id, card?.id ?? null, data);
          }}
        />
      )}
      <div
        ref={documento}
        inert={generando}
        className={`stl ${adaptador.palette === "internal" ? "stl-internal" : ""} overflow-hidden rounded-xl border border-line`}
        {...(conVistas ? { id: idDelPanel, role: "tabpanel", "aria-labelledby": idDeLaPestana(idDelPanel, vista) } : {})}
      >
        <LandingView
          key={nonce}
          config={config}
          ctx={ctx}
          sections={sections}
          mode="edit"
          palette={adaptador.palette}
          showBriefs={false}
          // Las pestañas, debajo de la portada (el diseño aprobado del 4 dic).
          trasLaPortada={conVistas ? <PestanasDeLaVista vista={vista} onCambio={setVista} idDelPanel={idDelPanel} /> : undefined}
          // Borrar, en toda sección menos la portada y el cierre (Elías, 30 oct). Ocultar y mover los pinta el motor.
          renderOverlay={(key) => {
            const s = cs.sections.find((x) => x.key === key);
            if (!s || estructurales.includes(key)) return null;
            return (
              <button type="button" style={PILDORA_DE_BORRAR} onClick={() => setPorBorrar({ id: s.id, nombre: s.titleOverride?.trim() || s.label })} title="Borrar esta sección" aria-label="Borrar esta sección">
                ✕ Borrar
              </button>
            );
          }}
          onSectionChange={(key, data) => {
            const s = cs.sections.find((x) => x.key === key);
            if (!s) return;
            const card = s.blocks.find((b) => b.blockType === "CARD");
            if (!card && s.blocks.length > 0) return; // markdown viejo: solo lectura
            void cs.upsertCardData(s.id, card?.id ?? null, data);
          }}
          onTitleChange={(key, title) => {
            const id = idPorKey.get(key);
            if (id) void cs.renameSection(id, title);
          }}
          onEyebrowChange={(key, eyebrow) => {
            const id = idPorKey.get(key);
            if (id) void cs.setEyebrow(id, eyebrow);
          }}
          onToggleHidden={(key, hidden) => {
            const id = idPorKey.get(key);
            if (id) void cs.setHidden(id, hidden);
          }}
          onReorder={(keys) => {
            /* Con vistas, `keys` son solo las de la pestaña abierta: las de la otra se quedan en sus lugares. */
            const orden = conVistas ? ordenDespuesDeReordenarLaVista(completa.sections.filter((d) => !d.pinned).map((d) => d.key), keys) : keys;
            const ids = [portada ? idPorKey.get(portada) : undefined, ...orden.map((k) => idPorKey.get(k))].filter((x): x is string => !!x);
            if (ids.length) cs.reorderSections(ids);
          }}
          // Lo que le falta a la sección, con el botón que la regenera sola. Solo el editor: el cliente no lo ve.
          renderAntesDeLaSeccion={(key, data) => {
            const falta = loQueFalta(data);
            if (!falta) return null;
            const s = cs.sections.find((x) => x.key === key);
            const card = s?.blocks.find((b) => b.blockType === "CARD");
            return (
              <FaltaDeLaSeccion
                falta={falta}
                ocupado={generando}
                // Una sección que la IA no reescribe (una propia, el cierre) no se regenera sola: solo se puede quitar el aviso.
                onRegenerar={laIaReescribe(tipo, key) ? (contexto) => generar({ seccion: key, instrucciones: contexto }) : undefined}
                onQuitar={
                  s && card && card.data && typeof card.data === "object" ? () => void cs.upsertCardData(s.id, card.id, conLoQueFalta(card.data as object, null)) : undefined
                }
              />
            );
          }}
          onDuplicate={(key) => {
            const id = idPorKey.get(key);
            if (id) void cs.duplicateSection(id);
          }}
        />
      </div>
      {/* «+ Agregar sección» (2026-11-12): las del catálogo de su tipo (la IA las escribe al generar) o una propia. */}
      {!generando && (
        <AgregarSeccion
          projectId={projectId}
          canvasId={canvasId}
          cuantasSecciones={cs.sections.length}
          seMuestra={(k) => adaptador.config([k]).sections.some((d) => d.key === k)}
          onAgregarDelCatalogo={(k) => cs.addCatalogSection(k)}
          onAgregarPropia={(nombre, tipo) => cs.addSection(nombre, tipo)}
        />
      )}
    </div>
  );
}
