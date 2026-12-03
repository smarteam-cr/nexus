/**
 * lib/business-cases/casos-a-la-propuesta-server.ts — «Enviar a la propuesta»: los casos aceptados en la preventa de la que
 * nace una propuesta, con sus horas, sus precios mínimos y sus textos para el cliente. SERVIDOR.
 *
 * La preventa se lee SOLO por `paraLaPropuesta` (la puerta de lo que ve el cliente; lib/exploraciones/lectores.test.ts).
 * Lo puro vive en casos-a-la-propuesta.ts; el agente del «Por qué», en porque-de-los-casos.ts.
 */
import "server-only";
import { getAnthropic } from "@/lib/anthropic";
import { humanizeAgentError } from "@/lib/agents/anthropic-error";
import { conContextoDeIA } from "@/lib/ai/contexto-de-corrida";
import { prisma } from "@/lib/db/prisma";
import { bibliotecaPorId } from "@/lib/casos-de-uso/armado-server";
import { tarifaDe, type TarifaDeLaEmpresa } from "@/lib/casos-de-uso/armado";
import { paraLaPropuesta } from "@/lib/exploraciones/servidor";
import { usaEscala } from "@/lib/tags/catalog";
import {
  huellaDelCaso,
  repartirLasHoras,
  type FuenteDelCaso,
  type RepartoDeHoras,
  type TextosParaElCliente,
} from "./casos-a-la-propuesta";
import { leerElPorQue, pedidoDelPorQue } from "./porque-de-los-casos";
import { responsableParaElCliente } from "./responsable-de-la-propuesta";
import type { PerdidaValidadaHoy } from "./payback";

export interface CasosDeLaPreventa {
  exploracionId: string;
  clientId: string;
  empresa: string;
  lang: "es" | "en";
  tarifa: TarifaDeLaEmpresa;
  fuentes: FuenteDelCaso[];
  reparto: RepartoDeHoras;
  /** La pérdida validada con el cliente, para la sección de payback (lib/business-cases/payback.ts). */
  perdida: PerdidaValidadaHoy | null;
}

/** Los casos aceptados de la preventa de esta propuesta. null = la propuesta no nació de una preventa (o no se puede leer). */
export async function casosDeLaPreventa(businessCaseId: string): Promise<CasosDeLaPreventa | null> {
  const bc = await prisma.businessCase.findUnique({
    where: { id: businessCaseId },
    select: { exploracionId: true, clientId: true, tags: true, language: true, client: { select: { name: true, segmento: true } } },
  });
  if (!bc?.exploracionId) return null;
  const datos = await paraLaPropuesta(bc.exploracionId, usaEscala(bc.tags)).catch(() => null);
  if (!datos) return null;
  return {
    exploracionId: bc.exploracionId,
    clientId: bc.clientId,
    empresa: bc.client.name,
    lang: (bc.language ?? "").toLowerCase().startsWith("en") ? "en" : "es",
    tarifa: tarifaDe(bc.client.segmento),
    fuentes: datos.fuentes,
    reparto: repartirLasHoras(datos.fuentes, bibliotecaPorId()),
    perdida: datos.perdidaValidada,
  };
}

/** Lo que el editor necesita para decir si hay novedades: id, título y huella de cada caso, en orden. */
export function huellasDeLaPreventa(c: CasosDeLaPreventa): { casoId: string; titulo: string; huella: string }[] {
  return c.fuentes.map((f) => ({ casoId: f.casoId, titulo: f.titulo, huella: huellaDelCaso(f, c.reparto.porCaso[f.casoId] ?? 0) }));
}

/**
 * El agente del «Por qué» (una llamada para todos los casos). Nunca lanza: sin respuesta, los casos llegan sin esas frases
 * y `error` dice por qué. Deja su `AgentRun` (ARCHITECTURE §6 regla 5).
 */
/** El paso de la corrida: lo usa el freno contra dos envíos a la vez. */
export const PASO_DEL_PORQUE = "Casos de uso para el cliente · Propuesta comercial";

/** ¿Hay un envío de casos corriendo para esta propuesta? (otra pestaña, o un clic de nuevo tras recargar). */
export async function hayUnEnvioEnCurso(businessCaseId: string): Promise<boolean> {
  const r = await prisma.agentRun.findFirst({
    where: { businessCaseId, stepLabel: PASO_DEL_PORQUE, status: "RUNNING", createdAt: { gt: new Date(Date.now() - 3 * 60_000) } },
    select: { id: true },
  });
  return !!r;
}

export async function textosParaElCliente(o: {
  casos: CasosDeLaPreventa;
  businessCaseId: string;
  email: string | null;
}): Promise<{ textos: Record<string, TextosParaElCliente>; error: string | null }> {
  if (!o.casos.fuentes.length) return { textos: {}, error: null };
  const ctx = {
    empresa: o.casos.empresa,
    lang: o.casos.lang,
    // Sin las actividades: solo cuentan horas, y sus nombres los escribió el agente que lee lo interno.
    casos: o.casos.fuentes.map((f) => ({
      casoId: f.casoId,
      titulo: f.titulo,
      detalle: f.detalle,
      hacemos: f.hacemos,
      logras: f.logras,
      razon: f.razon,
      despuesDe: f.despuesDe,
      conexiones: f.conexiones,
    })),
  };
  const run = await prisma.agentRun.create({
    data: {
      agentSlug: "business-case",
      businessCaseId: o.businessCaseId,
      clientId: o.casos.clientId,
      status: "RUNNING",
      stepLabel: PASO_DEL_PORQUE,
      triggeredByEmail: o.email,
    },
    select: { id: true },
  });
  try {
    const respuesta = await conContextoDeIA(
      { agentSlug: "business-case", agentRunId: run.id, clientId: o.casos.clientId, triggeredByEmail: o.email, origen: "propuesta › casos para el cliente" },
      () => getAnthropic().messages.create(pedidoDelPorQue(ctx)),
    );
    if (respuesta.stop_reason === "max_tokens") throw new Error("La respuesta salió cortada.");
    const textos = leerElPorQue(respuesta, ctx);
    await prisma.agentRun.update({
      where: { id: run.id },
      data: { status: "DONE", output: JSON.stringify({ casos: Object.keys(textos).length, de: ctx.casos.length }) },
    });
    return { textos, error: null };
  } catch (e) {
    const mensaje = humanizeAgentError(e);
    await prisma.agentRun.update({ where: { id: run.id }, data: { status: "ERROR", output: JSON.stringify({ error: mensaje }) } }).catch(() => {});
    console.error("[business-cases/casos-a-la-propuesta] el «Por qué» falló", e);
    return { textos: {}, error: mensaje };
  }
}

/**
 * El responsable comercial que cierra la propuesta (2026-12-02): quien lleva la preventa y, si no hay preventa o no tiene
 * a nadie, quien creó la propuesta. Su nombre y correo de `TeamMember`; null si no es del equipo.
 */
export async function responsableDeLaPropuesta(businessCaseId: string): Promise<{ nombre: string; correo: string | null } | null> {
  const bc = await prisma.businessCase.findUnique({
    where: { id: businessCaseId },
    select: { exploracionId: true, tags: true, createdByEmail: true },
  });
  if (!bc) return null;
  const dePreventa = bc.exploracionId ? ((await paraLaPropuesta(bc.exploracionId, usaEscala(bc.tags)).catch(() => null))?.responsableEmail ?? null) : null;
  const correo = (dePreventa ?? bc.createdByEmail ?? "").trim().toLowerCase();
  if (!correo) return null;
  const tm = await prisma.teamMember.findFirst({ where: { email: { equals: correo, mode: "insensitive" } }, select: { name: true, email: true } }).catch(() => null);
  return responsableParaElCliente(tm ? { nombre: tm.name, correo: tm.email } : null);
}
