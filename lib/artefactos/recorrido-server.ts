/**
 * lib/artefactos/recorrido-server.ts — LAS EXPLICACIONES DE «RECORRER EL DISEÑO», del lado del servidor (Elías, 4 dic: «el
 * recorrido no explica: repite»). Las reglas, el pedido y la caché viven en lib/recorridos/explicaciones.ts.
 *
 * Al abrir el recorrido, la pantalla pide las explicaciones (POST /api/projects/[projectId]/artefactos/[canvasId]/recorrido)
 * y mientras tanto muestra las de respaldo, armadas sin IA (lib/recorridos/del-documento.ts). Acá:
 *   1. se leen las secciones de la copia como están HOY (las ocultas no se recorren) y se saca la huella de cada una;
 *   2. las que tienen una explicación guardada con la misma huella salen de la caché, sin gastar;
 *   3. las demás van a Haiku en UNA sola llamada, con su propósito (tip y guía de la definición) y su contenido;
 *   4. lo que volvió se guarda en la entry `__recorrido` con la fila bloqueada, sin tocar `contentUpdatedAt`.
 *
 * Medido como todas las llamadas (`conContextoDeIA`, lib/anthropic.ts): el `agentSlug` del tipo («artefacto:<tipo>», el
 * mismo de su generación) con su propio `origen`. Sin `AgentRun` a propósito: la generación sigue su corrida por el último
 * `AgentRun` «artefacto:*» de la copia (GET /generar), y una explicación se confundiría con una generación. Si la IA falla o
 * tarda más de `ESPERA_MS`, se devuelve lo que hay en la caché y `parcial: true`: la pantalla se queda con el respaldo.
 *
 * Dos aperturas a la vez de la misma copia con lo mismo por explicar comparten la llamada (`enCurso`).
 */
import "server-only";
import { getAnthropic } from "@/lib/anthropic";
import { conContextoDeIA } from "@/lib/ai/contexto-de-corrida";
import { parseObject } from "@/lib/ai/section-schema";
import { prisma } from "@/lib/db/prisma";
import { parseSectionEntries } from "@/lib/business-cases/section-briefs";
import { esCustomKey } from "@/lib/landing/custom-sections";
import {
  conExplicaciones,
  explicacionesGuardadas,
  huellaDeLaSeccion,
  leerExplicaciones,
  MODELO_DEL_RECORRIDO,
  ORIGEN_DEL_RECORRIDO,
  pedidoDelRecorrido,
  porExplicar,
  REGLAS_DEL_RECORRIDO,
  vigentes,
  type ExplicacionGuardada,
  type SeccionParaExplicar,
} from "@/lib/recorridos/explicaciones";
import { copiaDelProyecto } from "./contexto-server";
import { cambiarSectionsDeLaCopia } from "./copia-bloqueada-server";
import { defsDelRecorrido } from "./recorrido-del-tipo";

/** Lo que se espera a la IA: pasado esto, la pantalla sigue con el respaldo. */
export const ESPERA_MS = 45_000;

export interface ExplicacionesDelRecorrido {
  /** key de la sección → explicación. Las que faltan, la pantalla las cubre con el respaldo. */
  explicaciones: Record<string, string>;
  /** La IA no respondió (o no todo): lo que falta queda con el respaldo. */
  parcial: boolean;
}

const enCurso = new Map<string, Promise<ExplicacionesDelRecorrido>>();

/** Las secciones de la copia que se recorren, como están hoy, con su huella. */
async function seccionesParaExplicar(canvasId: string, tipo: string, sectionsJson: unknown): Promise<(SeccionParaExplicar & { huella: string })[]> {
  const defs = defsDelRecorrido(tipo) ?? {};
  const ocultas = new Set(parseSectionEntries(sectionsJson).filter((e) => e.hidden === true).map((e) => e.key));
  const filas = await prisma.canvasSection.findMany({
    where: { canvasId },
    orderBy: { order: "asc" },
    select: { key: true, label: true, titleOverride: true, blocks: { where: { blockType: "CARD" }, select: { data: true }, take: 1 } },
  });
  return filas.flatMap((f) => {
    const def = defs[f.key];
    if (ocultas.has(f.key) || def?.ctxDriven || (!def && !esCustomKey(f.key))) return [];
    const s: SeccionParaExplicar = {
      key: f.key,
      titulo: f.titleOverride?.trim() || def?.label || f.label,
      proposito: def?.tip ?? (esCustomKey(f.key) ? "Una sección que el equipo agregó a mano al documento." : ""),
      guia: def?.brief ?? "",
      data: f.blocks[0]?.data ?? null,
    };
    return [{ ...s, huella: huellaDeLaSeccion(s) }];
  });
}

/**
 * Las explicaciones del recorrido de una copia. null si la copia no es de este proyecto o su tipo no se recorre (la ruta
 * responde 404). Nunca lanza por la IA: si falla, `parcial`.
 */
export async function explicacionesDelRecorrido(o: {
  projectId: string;
  canvasId: string;
  clientId: string;
  email: string | null;
}): Promise<ExplicacionesDelRecorrido | null> {
  const copia = await copiaDelProyecto(o.projectId, o.canvasId);
  if (!copia || !defsDelRecorrido(copia.tipo.id)) return null;
  const secciones = await seccionesParaExplicar(o.canvasId, copia.tipo.id, copia.sections);
  const guardadas = explicacionesGuardadas(copia.sections);
  const faltan = porExplicar(secciones, guardadas);
  const yaEstan = vigentes(secciones, guardadas);
  if (!faltan.length) return { explicaciones: yaEstan, parcial: false };

  const clave = `${o.canvasId}:${faltan.map((k) => `${k}=${secciones.find((s) => s.key === k)?.huella}`).join(",")}`;
  const previa = enCurso.get(clave);
  if (previa) return previa;
  const trabajo = (async (): Promise<ExplicacionesDelRecorrido> => {
    const pedidas = secciones.filter((s) => faltan.includes(s.key));
    const cliente = await prisma.project.findUnique({ where: { id: o.projectId }, select: { client: { select: { name: true } } } });
    let nuevas: Record<string, string> = {};
    try {
      const r = await conContextoDeIA(
        { agentSlug: `artefacto:${copia.tipo.id}`, clientId: o.clientId, projectId: o.projectId, triggeredByEmail: o.email, origen: ORIGEN_DEL_RECORRIDO },
        () =>
          getAnthropic().messages.create(
            {
              model: MODELO_DEL_RECORRIDO,
              max_tokens: Math.min(8000, 400 + pedidas.length * 220),
              system: REGLAS_DEL_RECORRIDO,
              messages: [{ role: "user", content: pedidoDelRecorrido({ documento: copia.tipo.nombre, cliente: cliente?.client.name ?? "", secciones: pedidas }) }],
            },
            { timeout: ESPERA_MS, maxRetries: 0 },
          ),
      );
      const texto = r.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("\n");
      nuevas = leerExplicaciones(parseObject(texto), faltan);
    } catch (e) {
      console.error("[artefactos/recorrido] la IA no explicó:", e);
      return { explicaciones: yaEstan, parcial: true };
    }
    if (Object.keys(nuevas).length) {
      const en = new Date().toISOString();
      const aGuardar: Record<string, ExplicacionGuardada> = Object.fromEntries(
        Object.entries(nuevas).map(([k, texto]) => [k, { huella: secciones.find((s) => s.key === k)!.huella, texto, en }]),
      );
      await cambiarSectionsDeLaCopia(o.canvasId, (sections) => conExplicaciones(sections, aGuardar, secciones.map((s) => s.key))).catch((e) =>
        console.error("[artefactos/recorrido] no se guardó la caché:", e),
      );
    }
    return { explicaciones: { ...yaEstan, ...nuevas }, parcial: faltan.some((k) => !nuevas[k]) };
  })();
  enCurso.set(clave, trabajo);
  try {
    return await trabajo;
  } finally {
    enCurso.delete(clave);
  }
}
