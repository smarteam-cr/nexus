/**
 * lib/artefactos/recorrido-server.ts — LAS EXPLICACIONES DE «RECORRER EL DISEÑO», del lado del servidor (Elías, 4 dic: «el
 * recorrido no explica: repite»). Las reglas, el pedido y la caché viven en lib/recorridos/explicaciones.ts.
 *
 * Al abrir el recorrido, la pantalla pide las explicaciones (POST /api/projects/[projectId]/artefactos/[canvasId]/recorrido)
 * y mientras tanto muestra las de respaldo, armadas sin IA (lib/recorridos/del-documento.ts). Acá:
 *   1. se leen las secciones de la copia como están HOY (las ocultas no se recorren) y se saca la huella de cada una;
 *   2. si la pantalla mandó la huella de lo que ELLA ve y no es la de la base (una edición que todavía no llegó, o la de otra
 *      persona que la pantalla no ve), esa sección no se explica: va en `desfasadas` y la pantalla se queda con el respaldo;
 *   3. las que tienen una explicación guardada con la misma huella salen de la caché, sin gastar;
 *   4. las demás van a Haiku en UNA sola llamada, con su propósito (tip y guía de la definición) y su contenido resumido;
 *      si la respuesta vuelve cortada, se guardan las explicaciones que llegaron enteras (`leerRespuestaDelRecorrido`);
 *   5. lo que volvió se FUSIONA en la entry `__recorrido` con la fila bloqueada, sin tocar `contentUpdatedAt`: se releen
 *      ahí las guardadas y las secciones que existen (también las ocultas), así dos pedidos cruzados no se borran lo suyo.
 *
 * El freno: si la última corrida de esta copia falló o dejó secciones sin explicar hace menos de `ENFRIAMIENTO_MS`, no se
 * vuelve a llamar (sale lo que hay en la caché, `parcial`): abrir y cerrar seguido no paga en bucle la misma falla. Vive en
 * la memoria del proceso (producción corre uno): un reinicio lo suelta, y eso está bien.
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
import { prisma } from "@/lib/db/prisma";
import type { Prisma } from "@prisma/client";
import { parseSectionEntries } from "@/lib/business-cases/section-briefs";
import { esCustomKey } from "@/lib/landing/custom-sections";
import {
  conExplicaciones,
  explicacionesGuardadas,
  huellaDeLaSeccion,
  leerExplicaciones,
  leerRespuestaDelRecorrido,
  MODELO_DEL_RECORRIDO,
  ORIGEN_DEL_RECORRIDO,
  pedidoDelRecorrido,
  porExplicar,
  REGLAS_DEL_RECORRIDO,
  seccionDeLaFila,
  vigentes,
  type ExplicacionGuardada,
  type SeccionParaExplicar,
} from "@/lib/recorridos/explicaciones";
import { copiaDelProyecto } from "./contexto-server";
import { conLaCopiaBloqueada } from "./copia-bloqueada-server";
import { defsDelRecorrido } from "./recorrido-del-tipo";

/** Lo que se espera a la IA: pasado esto, la pantalla sigue con el respaldo. */
export const ESPERA_MS = 45_000;
/** Después de una corrida que falló (o dejó secciones sin explicar), cuánto se espera antes de volver a llamar. */
export const ENFRIAMIENTO_MS = 3 * 60_000;

export interface ExplicacionesDelRecorrido {
  /** key de la sección → explicación. Las que faltan, la pantalla las cubre con el respaldo. */
  explicaciones: Record<string, string>;
  /** La IA no respondió (o no todo): lo que falta queda con el respaldo. */
  parcial: boolean;
  /** Las secciones cuya huella en la pantalla no es la de la base: no se explicaron (la pantalla deja el respaldo). */
  desfasadas: string[];
}

const enCurso = new Map<string, Promise<ExplicacionesDelRecorrido>>();
/** canvasId → cuándo falló (o quedó a medias) su última corrida. */
const ultimaFalla = new Map<string, number>();

/** Las secciones de la copia que se recorren, como están hoy, con su huella. */
async function seccionesParaExplicar(canvasId: string, tipo: string, sectionsJson: unknown): Promise<(SeccionParaExplicar & { huella: string })[]> {
  const defs = defsDelRecorrido(tipo) ?? {};
  const ocultas = new Set(parseSectionEntries(sectionsJson).filter((e) => e.hidden === true).map((e) => e.key));
  const filas = await prisma.canvasSection.findMany({
    where: { canvasId },
    orderBy: { order: "asc" },
    select: { key: true, label: true, titleOverride: true, blocks: { where: { blockType: "CARD" }, orderBy: { order: "asc" }, select: { data: true, order: true }, take: 1 } },
  });
  return filas.flatMap((f) => {
    const def = defs[f.key];
    if (ocultas.has(f.key) || def?.ctxDriven || (!def && !esCustomKey(f.key))) return [];
    const s: SeccionParaExplicar = {
      key: f.key,
      ...seccionDeLaFila({ titleOverride: f.titleOverride, label: f.label, labelDeLaDefinicion: def?.label, blocks: f.blocks }),
      proposito: def?.tip ?? (esCustomKey(f.key) ? "Una sección que el equipo agregó a mano al documento." : ""),
      guia: def?.brief ?? "",
    };
    return [{ ...s, huella: huellaDeLaSeccion(s) }];
  });
}

/** Fusiona las explicaciones nuevas en la caché de la copia, releyendo todo con la fila bloqueada. */
async function guardarExplicaciones(canvasId: string, nuevas: Readonly<Record<string, ExplicacionGuardada>>): Promise<void> {
  await conLaCopiaBloqueada(canvasId, async (tx, sections) => {
    const existen = (await tx.canvasSection.findMany({ where: { canvasId }, select: { key: true } })).map((s) => s.key);
    await tx.projectCanvas.update({ where: { id: canvasId }, data: { sections: conExplicaciones(sections, nuevas, existen) as Prisma.InputJsonValue } });
  });
}

/**
 * Las explicaciones del recorrido de una copia. null si la copia no es de este proyecto o su tipo no se recorre (la ruta
 * responde 404). Nunca lanza por la IA: si falla, `parcial`. `huellas`: key → la huella de lo que la pantalla ve (opcional).
 */
export async function explicacionesDelRecorrido(o: {
  projectId: string;
  canvasId: string;
  clientId: string;
  email: string | null;
  huellas?: Readonly<Record<string, string>>;
}): Promise<ExplicacionesDelRecorrido | null> {
  const copia = await copiaDelProyecto(o.projectId, o.canvasId);
  if (!copia || !defsDelRecorrido(copia.tipo.id)) return null;
  const todas = await seccionesParaExplicar(o.canvasId, copia.tipo.id, copia.sections);
  const desfasadas = o.huellas ? todas.filter((s) => o.huellas![s.key] !== undefined && o.huellas![s.key] !== s.huella).map((s) => s.key) : [];
  const secciones = todas.filter((s) => !desfasadas.includes(s.key));
  const guardadas = explicacionesGuardadas(copia.sections);
  const faltan = porExplicar(secciones, guardadas);
  const yaEstan = vigentes(secciones, guardadas);
  if (!faltan.length) return { explicaciones: yaEstan, parcial: false, desfasadas };
  const fallo = ultimaFalla.get(o.canvasId);
  if (fallo !== undefined && Date.now() - fallo < ENFRIAMIENTO_MS) return { explicaciones: yaEstan, parcial: true, desfasadas };

  const clave = `${o.canvasId}:${faltan.map((k) => `${k}=${secciones.find((s) => s.key === k)?.huella}`).join(",")}`;
  const previa = enCurso.get(clave);
  if (previa) return { ...(await previa), desfasadas };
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
      const { respuesta, cortada } = leerRespuestaDelRecorrido(texto);
      nuevas = leerExplicaciones(respuesta, faltan);
      if (cortada || r.stop_reason === "max_tokens") {
        console.warn(`[artefactos/recorrido] la respuesta llegó cortada (${r.stop_reason}): ${Object.keys(nuevas).length} de ${faltan.length} explicaciones enteras.`);
      }
    } catch (e) {
      console.error("[artefactos/recorrido] la IA no explicó:", e);
      ultimaFalla.set(o.canvasId, Date.now());
      return { explicaciones: yaEstan, parcial: true, desfasadas };
    }
    const parcial = faltan.some((k) => !nuevas[k]);
    if (parcial) ultimaFalla.set(o.canvasId, Date.now());
    else ultimaFalla.delete(o.canvasId);
    if (Object.keys(nuevas).length) {
      const en = new Date().toISOString();
      const aGuardar: Record<string, ExplicacionGuardada> = Object.fromEntries(
        Object.entries(nuevas).map(([k, texto]) => [k, { huella: secciones.find((s) => s.key === k)!.huella, texto, en }]),
      );
      await guardarExplicaciones(o.canvasId, aGuardar).catch((e) => console.error("[artefactos/recorrido] no se guardó la caché:", e));
    }
    return { explicaciones: { ...yaEstan, ...nuevas }, parcial, desfasadas };
  })();
  enCurso.set(clave, trabajo);
  try {
    return await trabajo;
  } finally {
    enCurso.delete(clave);
  }
}
