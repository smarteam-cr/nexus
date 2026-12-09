/**
 * POST /api/sales/exploraciones/[id]/agente   body: { modo: "preparar" | "leer" | "casos", sesionId?, hubspotId? }
 *   `posicionar` (con «leer», ficha B): ubicar la escala con todo lo que Nexus sabe aunque no haya una reunión nueva.
 *   `hubspotId` (con «leer»): vuelve a leer ENTERA una reunión de HubSpot que el agente ya leyó (su
 *   grabación, el resumen de IA de HubSpot, puede no haber estado cuando la leyó).
 *   Lanza el agente de la exploración en segundo plano (lib/exploraciones/agente.ts). 202 con la
 *   corrida. Si ya hay una viva, devuelve esa: dos corridas a la vez se pisarían lo leído.
 *   `instruccion` (con «guia», décima vuelta, «Editar con IA»): la instrucción libre con que se rehace la guía; `null`
 *   la rehace sin la de antes. Sin el campo, la guía conserva la que tenía.
 *   `sesionIds` (con «leer», 2026-11-17): varias sesiones de Meet en bloque; se leen una por corrida, en orden. Si el
 *   agente ya trabaja, las pedidas esperan en su cola (`encolada: true`) en vez de rebotar (cola-de-lectura.ts).
 *   `proyectoDeContexto` (con «posicionar», 24 nov): en la preventa de un cliente, un proyecto de la empresa cuyo
 *   handoff, cuestionarios, cronograma y memoria se leen como contexto («Ubicar con lo que ya sabemos»). El agente lo
 *   descarta si no es de esta empresa (`proyectoDeContextoDeLaEmpresa`). Como lee las reuniones y el proyecto de la cuenta,
 *   en la preventa de un cliente pide además acceso a la empresa (`guardAccessToClient`, la regla del chat del 21 nov: el
 *   permiso de preventa no da las reuniones del cliente).
 *   `luegoElDiagnostico` (con «posicionar», 9 dic, «Generar con Nexus»): si la ubicación termina bien, el servidor
 *   escribe el diagnóstico (el Resumen) con lo validado y lo propuesto, a nombre de quien la pidió.
 *   Pide `ventas.write` (gasta IA).
 *
 * GET /api/sales/exploraciones/[id]/agente
 *   La última corrida de la exploración, para seguir su fase, y la última PREPARACIÓN (`preparacion`):
 *   la pieza Preparación no relanza sola una que falló. Pide `ventas.read`.
 */
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { cuerpoInvalido } from "@/lib/api/cuerpo-invalido";
import { guardAccessToClient } from "@/lib/auth/api-guards";
import { guardDeLaExploracion } from "@/lib/exploraciones/guardia";
import { partirDeLoQueYaSabemos } from "@/lib/exploraciones/posicionar";
import { parseRunError } from "@/lib/agents/run-error";
import { estaColgada, MOTIVO_COLGADA } from "@/lib/agents/run-colgada";
import { lanzarCorrida, ultimaCorrida } from "@/lib/exploraciones/agente";
import { MODOS_DE_LA_CORRIDA, type ModoDeLaCorrida } from "@/lib/exploraciones/contenido";
import { MAX_INSTRUCCION_DE_LA_GUIA } from "@/lib/exploraciones/guia";
import { leerExploracion } from "@/lib/exploraciones/servidor";
import { colaDeLaCorrida, MAX_EN_LA_COLA, partirElPedido } from "@/lib/exploraciones/cola-de-lectura";
import type { CorridaEnCurso } from "@/lib/exploraciones/seguimiento-de-corrida";
import { leerLuegoElDiagnostico, seEscribeElDiagnostico } from "@/lib/exploraciones/luego-el-diagnostico";

type Ctx = { params: Promise<{ id: string }> };

const Cuerpo = z.object({
  modo: z.enum(MODOS_DE_LA_CORRIDA),
  // El id de la reunión: hasta 200 (los de una instancia de una serie de Meet llegan a ~190, etapa A).
  sesionId: z.string().min(1).max(200).optional(),
  /** Con «leer»: varias reuniones de Meet, en bloque (se leen una por corrida, en este orden). */
  sesionIds: z.array(z.string().min(1).max(200)).min(1).max(MAX_EN_LA_COLA).optional(),
  hubspotId: z.string().regex(/^\d{1,30}$/).optional(),
  /** Con «leer»: ubicar la escala con todo lo que Nexus sabe aunque no haya una reunión nueva (ficha B). */
  posicionar: z.boolean().optional(),
  /** Con «casos» (2026-11-08): «Regenerar», vuelve a armar los casos elegidos con la biblioteca de actividades. */
  regenerar: z.boolean().optional(),
  /** Con «casos» (2026-11-08): «Revisar», vuelve a mirar los casos con lo que se sabe hoy y dice qué cambió, sin tocar lo elegido. */
  revisar: z.boolean().optional(),
  /** Con «guia» (décima vuelta): la instrucción libre para rehacerla; `null`, sin la de antes. */
  instruccion: z.string().trim().min(1).max(MAX_INSTRUCCION_DE_LA_GUIA).nullable().optional(),
  /** Con «posicionar» (24 nov): el proyecto de la empresa que se lee como contexto. */
  proyectoDeContexto: z.string().min(1).max(64).nullable().optional(),
  /** Con «posicionar» (9 dic, «Generar con Nexus»): al terminar bien, escribe el diagnóstico (el Resumen). */
  // `siPropone` (revisión del 9 dic): «Actualizar» con todo al día; solo escribe si la lectura propone algo.
  luegoElDiagnostico: z.union([z.boolean(), z.literal("siPropone")]).optional(),
});

export async function POST(req: NextRequest, { params }: Ctx) {
  const { id } = await params;
  const guard = await guardDeLaExploracion(id, "write");
  if (guard instanceof NextResponse) return guard;

  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return NextResponse.json({ error: "JSON inválido" }, { status: 400 });
  }
  const cuerpo = Cuerpo.safeParse(raw);
  if (!cuerpo.success) return cuerpoInvalido(cuerpo.error);

  const { modo, sesionId, sesionIds, hubspotId, posicionar, regenerar, revisar, instruccion, proyectoDeContexto, luegoElDiagnostico } = cuerpo.data;
  if (modo === "posicionar") {
    const lectura = await leerExploracion(id);
    if (lectura.estado === "ok" && !lectura.fila.projectId && partirDeLoQueYaSabemos(lectura.fila.client.kind)) {
      const acceso = await guardAccessToClient(lectura.fila.clientId);
      if (acceso instanceof NextResponse)
        return NextResponse.json({ error: "«Ubicar con lo que ya sabemos» lee las reuniones y el proyecto de la cuenta: necesitas acceso a esta empresa." }, { status: 403 });
    }
  }
  const enBloque = modo === "leer" && sesionIds ? partirElPedido(sesionIds.map((s) => ({ id: s, por: guard.email }))) : null;
  const r = await lanzarCorrida(id, modo, {
    triggeredByEmail: guard.email,
    sesionId: enBloque?.primera.id ?? sesionId ?? null,
    ...(enBloque?.resto.length ? { cola: enBloque.resto } : {}),
    ...(modo === "leer" && posicionar ? { posicionar: true } : {}),
    ...(modo === "casos" && regenerar ? { regenerar: true } : {}),
    ...(modo === "casos" && revisar ? { revisar: true } : {}),
    ...(modo === "guia" && instruccion !== undefined ? { instruccion } : {}),
    ...(modo === "posicionar" && proyectoDeContexto ? { proyectoDeContexto } : {}),
    // El Resumen pide el mismo permiso que esta ruta (`guardDeLaExploracion(id, "write")`): encadenarlo no da nada más.
    ...(modo === "posicionar" && luegoElDiagnostico ? { luegoElDiagnostico } : {}),
    // Una reunión de HubSpot ya leída se vuelve a leer entera: propone y reemplaza lo que dijo de ella.
    ...(modo === "leer" && hubspotId ? { releer: { sesiones: [], hubspot: [hubspotId], documentos: [] }, completa: true } : {}),
  });
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json({ runId: r.runId, yaCorria: r.yaCorria, ...(r.encolada ? { encolada: true } : {}) }, { status: 202 });
}

type FilaDeLaCorrida = NonNullable<Awaited<ReturnType<typeof ultimaCorrida>>>;

/** Una corrida como la ve la pantalla (`CorridaEnCurso`, lib/exploraciones/seguimiento-de-corrida.ts). */
function comoLaVeLaPantalla(r: FilaDeLaCorrida): CorridaEnCurso {
  const filtros = r.filters as { modo?: unknown } | null;
  const modo = (MODOS_DE_LA_CORRIDA as readonly unknown[]).includes(filtros?.modo) ? (filtros?.modo as ModoDeLaCorrida) : null;
  /* Qué reunión lee y cuáles esperan: cada pestaña dice «Leyendo…» o «En cola» por la suya, no por todas. La cola de una
     corrida que ya terminó se muestra hasta que arranca la siguiente (que pasa a ser la última corrida): así la pantalla
     sabe que viene otra y sigue mirando, también en el instante entre que el servidor toma la cola y crea la siguiente.
     Si no queda nada que lanzar, o el arranque falló, el servidor la deja vacía (con `colaError` si falló). */
  const leida = colaDeLaCorrida(r.filters);
  const sesionId = leida.sesionId;
  const cola = leida.cola.map((x) => x.id);
  const colaError = typeof (r.filters as { colaError?: unknown } | null)?.colaError === "string" ? (r.filters as { colaError: string }).colaError : null;
  const pedido = leerLuegoElDiagnostico((r.filters as { luegoElDiagnostico?: unknown } | null)?.luegoElDiagnostico);

  // Murió con un reinicio y nadie escribió su final: se informa como lo que es, y los botones vuelven.
  if (r.status === "RUNNING" && estaColgada(r)) {
    return {
      id: r.id,
      modo,
      estado: "ERROR",
      etiqueta: r.stepLabel,
      fase: null,
      empezo: r.createdAt.toISOString(),
      termino: r.updatedAt.toISOString(),
      propuestos: null,
      nadaNuevo: false,
      error: MOTIVO_COLGADA,
      sesionId,
      cola,
      colaError,
      ...(pedido ? { luegoElDiagnostico: true } : {}),
    };
  }

  let salida: { propuestos?: number; nadaNuevo?: boolean; correosSinPermiso?: number } = {};
  if (r.status === "DONE") {
    try {
      salida = JSON.parse(r.output ?? "{}");
    } catch {
      /* sin resumen */
    }
  }
  const propuestos = typeof salida.propuestos === "number" ? salida.propuestos : null;
  // La pantalla espera el segundo paso solo si va a correr (con `siPropone`, si la lectura propuso algo).
  const luegoElDiagnostico = seEscribeElDiagnostico(pedido, { estado: r.status, propuestos });
  return {
    id: r.id,
    modo,
    estado: r.status as CorridaEnCurso["estado"],
    etiqueta: r.stepLabel,
    fase: r.currentPhase,
    empezo: r.createdAt.toISOString(),
    termino: r.status === "DONE" || r.status === "ERROR" ? r.updatedAt.toISOString() : null,
    propuestos,
    nadaNuevo: salida.nadaNuevo === true,
    error: r.status === "ERROR" ? parseRunError(r.output) : null,
    sesionId,
    cola,
    colaError,
    ...(luegoElDiagnostico ? { luegoElDiagnostico } : {}),
  };
}

export async function GET(_req: NextRequest, { params }: Ctx) {
  const { id } = await params;
  const guard = await guardDeLaExploracion(id, "read");
  if (guard instanceof NextResponse) return guard;

  const lectura = await leerExploracion(id);
  if (lectura.estado !== "ok") return NextResponse.json({ corrida: null, preparacion: null });
  /* La última corrida (la que se sigue) y la última PREPARACIÓN: si falló, la pieza Preparación no la
     relanza sola al abrir, espera el botón, y dice cuándo falló (Elías, 2026-10-05). */
  const r = await ultimaCorrida(id, lectura.fila.clientId);
  // Sin corridas no hay preparación; si la última ES una preparación, es esa (una consulta menos en cada vuelta del seguimiento).
  const prep = !r ? null : (r.filters as { modo?: unknown } | null)?.modo === "preparar" ? r : await ultimaCorrida(id, lectura.fila.clientId, undefined, "preparar");
  const corrida = r ? comoLaVeLaPantalla(r) : null;
  return NextResponse.json({ corrida, preparacion: prep === r ? corrida : prep ? comoLaVeLaPantalla(prep) : null });
}
