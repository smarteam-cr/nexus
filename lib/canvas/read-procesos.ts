/**
 * lib/canvas/read-procesos.ts
 *
 * Lectura de los diagramas de proceso (FLOWCHART) de un CLIENTE — viven en la sección
 * "procesos" del canvas "Información del cliente" (proyecto __strategy__), donde los
 * deja `sync-procesos-blocks.ts`. Lo consume el kickoff (interno: todos; externo: solo
 * CONFIRMED) para renderizarlos como sección "Procesos".
 */
import { prisma } from "@/lib/db/prisma";
import { canvasOfNested } from "@/lib/pieces/canvas-query";
import { SENTINEL_SERVICE_TYPE as SENTINEL } from "@/lib/projects/kind";
import { mapaALegado } from "@/lib/procesos/legado";
import { esIndiceDeProcesos, esMapaAnterior, esMapaDeCarriles } from "@/lib/procesos/mapa";
import { serializarMapa } from "@/lib/procesos/serializar";

export interface ProcesoFlowchart {
  id: string;
  title: string | null;
  /** { nodes, edges, description? } — shape de FlowchartViewer. */
  data: unknown;
  /** DRAFT | CONFIRMED. Lo usa el editor del kickoff para el botón "Confirmar para el cliente". */
  status?: string;
}

/** Los bloques FLOWCHART de la sección «procesos» del cliente, de los dos formatos. */
async function leerBloquesDeProcesos(clientId: string, opts: { onlyConfirmed?: boolean }) {
  const strategy = await prisma.project.findFirst({
    where: { clientId, serviceType: SENTINEL },
    select: { id: true },
  });
  if (!strategy) return [];
  return prisma.canvasBlock.findMany({
    where: {
      blockType: "FLOWCHART",
      ...(opts.onlyConfirmed ? { status: "CONFIRMED" } : {}),
      section: { key: "procesos", canvas: canvasOfNested("client-info", { projectId: strategy.id }) },
    },
    // El id desempata (7 dic 2026): con el mismo `order` el orden lo decidía la base, y la foto del kickoff que se
    // compara para «cambios sin subir» podía salir distinta sin que nadie tocara nada.
    orderBy: [{ order: "asc" }, { id: "asc" }],
    select: { id: true, content: true, data: true, status: true },
  });
}

/**
 * Cuántos procesos tiene el cliente y cuántos validó con él (2026-10-23, «Antes de generar» del diagnóstico). Un mapa
 * nuevo cuenta validado solo con `estado: "validado"`; un flowchart del formato anterior, si está CONFIRMED.
 */
export async function contarProcesosDelCliente(clientId: string): Promise<{ total: number; validados: number }> {
  const blocks = await leerBloquesDeProcesos(clientId, {});
  let total = 0;
  let validados = 0;
  for (const b of blocks) {
    const data: unknown = b.data;
    if (esMapaDeCarriles(data)) {
      total++;
      if (data.estado === "validado") validados++;
      continue;
    }
    const d = data as { nodes?: unknown[] } | null;
    if (!Array.isArray(d?.nodes) || d.nodes.length === 0) continue;
    total++;
    if (b.status === "CONFIRMED") validados++;
  }
  return { total, validados };
}

/**
 * Los procesos que dibuja el kickoff (editor, vista del cliente y PDF), en la forma del visor viejo.
 * Un mapa NUEVO (lib/procesos) entra solo cuando está validado con el cliente, y entra su versión de
 * HOY traducida (lib/procesos/legado.ts): el kickoff es lo que el cliente ve, y un borrador del agente
 * no se le muestra.
 */
export async function readClientProcesos(
  clientId: string,
  opts: { onlyConfirmed?: boolean } = {},
): Promise<ProcesoFlowchart[]> {
  const blocks = await leerBloquesDeProcesos(clientId, opts);
  return blocks.flatMap<ProcesoFlowchart>((b) => {
    const data: unknown = b.data;
    if (esMapaDeCarriles(data)) {
      return data.estado === "validado" ? [{ id: b.id, title: b.content, data: mapaALegado(data), status: b.status }] : [];
    }
    // Formato anterior: solo flowcharts con nodos (descarta vacíos).
    const d = b.data as { nodes?: unknown[] } | null;
    return Array.isArray(d?.nodes) && d.nodes.length > 0 ? [{ id: b.id, title: b.content, data: b.data, status: b.status }] : [];
  });
}

/**
 * Los procesos de la cuenta como LISTA (16 dic, `procesos_e_intenciones` del conector): cada mapa del formato nuevo con su
 * id estable, su nombre, su estado y cuántos pasos tiene hoy y después; los del formato anterior con su título; y los
 * «por levantar» del índice. No trae el mapa: para eso está `serializeProcesosForPrompt`.
 */
export async function listarProcesosDelCliente(clientId: string): Promise<{
  mapas: {
    id: string;
    nombre: string;
    estado: string;
    pasosHoy: number;
    pasosDespues: number;
    formato: "carriles" | "anterior";
    /** La última vez que alguien lo tocó: validado, revisado o generado (ISO). null si no se sabe (formato anterior). */
    al: string | null;
  }[];
  porLevantar: { nombre: string; falta: string }[];
  /** Las reuniones que leyó el agente al armar el mapa (del índice). */
  reunionesLeidas: { titulo: string; fecha: string }[];
}> {
  const strategy = await prisma.project.findFirst({ where: { clientId, serviceType: SENTINEL }, select: { id: true } });
  if (!strategy) return { mapas: [], porLevantar: [], reunionesLeidas: [] };
  const blocks = await prisma.canvasBlock.findMany({
    where: { section: { key: "procesos", canvas: canvasOfNested("client-info", { projectId: strategy.id }) } },
    orderBy: [{ order: "asc" }, { id: "asc" }],
    select: { id: true, content: true, data: true, status: true },
  });
  const mapas: Awaited<ReturnType<typeof listarProcesosDelCliente>>["mapas"] = [];
  const porLevantar: { nombre: string; falta: string }[] = [];
  const reunionesLeidas: { titulo: string; fecha: string }[] = [];
  for (const b of blocks) {
    const data: unknown = b.data;
    if (esMapaDeCarriles(data)) {
      const al = [data.validadoEn, data.revisadoEn, data.generadoEn].filter((x): x is string => !!x).sort().at(-1) ?? null;
      mapas.push({ id: data.id, nombre: data.nombre, estado: data.estado, pasosHoy: data.hoy?.pasos?.length ?? 0, pasosDespues: data.despues?.pasos?.length ?? 0, formato: "carriles", al });
    } else if (esIndiceDeProcesos(data)) {
      porLevantar.push(...(data.porLevantar ?? []));
      reunionesLeidas.push(...(data.sesiones ?? []).map((s) => ({ titulo: s.titulo, fecha: s.fecha })));
    } else if (esMapaAnterior(data)) {
      const nombre = (b.content ?? "").trim() || "Proceso sin nombre";
      mapas.push({ id: b.id, nombre, estado: b.status === "CONFIRMED" ? "validado" : "borrador", pasosHoy: ((data as { nodes: unknown[] }).nodes ?? []).length, pasosDespues: 0, formato: "anterior", al: null });
    }
  }
  return { mapas, porLevantar, reunionesLeidas };
}

// ── Serialización para agentes ──────────────────────────────────────────────────

/** La parte de un nodo de flowchart que interesa para serializar. */
interface NodoLite {
  id?: string;
  type?: string;
  data?: { label?: string; sublabel?: string; detail?: string };
  // Shape alternativo (nodos viejos): label/detail al tope.
  label?: string;
  sublabel?: string;
  detail?: string;
}

interface EdgeLite {
  source?: string;
  target?: string;
  label?: string;
}

function textoDe(n: NodoLite): { label: string; sublabel: string; detail: string } {
  return {
    label: (n.data?.label ?? n.label ?? "").trim(),
    sublabel: (n.data?.sublabel ?? n.sublabel ?? "").trim(),
    detail: (n.data?.detail ?? n.detail ?? "").trim(),
  };
}

/**
 * Serializa los procesos REALES del cliente a texto legible por un agente. Los mapas nuevos
 * (lib/procesos) los escribe `serializarMapa`; lo que sigue describe los del formato anterior.
 *
 * Existe porque el serializador genérico de canvas convierte un FLOWCHART en el
 * placeholder "(diagrama de flujo)" — correcto para no inflar prompts que no lo
 * necesitan, e inservible para el Diagnóstico y la Planificación, cuyo insumo central
 * es justamente lo que esos diagramas ya traen marcado:
 *
 *   · los nodos `pain` (⚠ dolor) — la fricción real detectada por proceso, y
 *   · el nodo `info` — fuente, responsables, herramientas y qué funciona/qué no.
 *
 * El resto se narra como recorrido (nodo → nodo), suficiente para que el agente
 * entienda el flujo sin reconstruir la geometría.
 */
export async function serializeProcesosForPrompt(
  clientId: string,
  opts: { onlyConfirmed?: boolean; version?: "hoy" | "despues" | "ambas" } = {},
): Promise<string> {
  const todos = await leerBloquesDeProcesos(clientId, opts);
  const bloques: string[] = [];
  // Los mapas nuevos van primero y enteros (hoy y después, con de dónde sale cada paso): un borrador
  // también, marcado como borrador, porque el Diagnóstico lo necesita antes de validarlo.
  for (const b of todos) if (esMapaDeCarriles(b.data)) bloques.push(serializarMapa(b.data, { version: opts.version }));
  const procesos = todos
    .filter((b) => !esMapaDeCarriles(b.data))
    .filter((b) => Array.isArray((b.data as { nodes?: unknown[] } | null)?.nodes) && ((b.data as { nodes: unknown[] }).nodes.length > 0))
    .map((b) => ({ id: b.id, title: b.content, data: b.data, status: b.status }));
  if (!procesos.length && !bloques.length) return "";

  for (const p of procesos) {
    const d = p.data as { nodes?: NodoLite[]; edges?: EdgeLite[]; description?: string } | null;
    const nodes = d?.nodes ?? [];
    const edges = d?.edges ?? [];
    const porId = new Map(nodes.map((n) => [n.id ?? "", n]));

    const lineas: string[] = [`### Proceso: ${p.title ?? "(sin título)"}`];
    if (d?.description?.trim()) lineas.push(d.description.trim());

    // Dolores y notas primero: son lo que el diagnóstico necesita.
    for (const n of nodes) {
      const t = textoDe(n);
      if (n.type === "pain" && t.label) {
        lineas.push(`⚠ DOLOR: ${[t.label, t.sublabel].filter(Boolean).join(" — ")}`);
      } else if ((n.type === "info" || n.type === "annotation") && (t.label || t.detail)) {
        lineas.push(`NOTA: ${[t.label, t.detail].filter(Boolean).join(" — ")}`);
      }
    }

    // El flujo, como recorrido de edges (legible sin geometría).
    const pasos: string[] = [];
    for (const e of edges) {
      const a = textoDe(porId.get(e.source ?? "") ?? {});
      const b = textoDe(porId.get(e.target ?? "") ?? {});
      if (!a.label || !b.label) continue;
      const etiqueta = e.label ? ` [${e.label}]` : "";
      pasos.push(`${a.label}${etiqueta} → ${b.label}`);
    }
    if (pasos.length) lineas.push("Flujo: " + pasos.join(" · "));
    bloques.push(lineas.join("\n"));
  }
  return bloques.join("\n\n");
}
