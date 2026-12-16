/**
 * lib/conector-claude/registro-server.ts — las lecturas del conector de Claude, en el orden en que se ofrecen
 * (docs/plan-conector-claude.md › 2.4), y cómo se vuelve una respuesta de MCP. SERVER-ONLY.
 *
 * ⛔ Primero las que leen (ninguna escribe ni llama a la IA) y después las tres que escriben (fase 3, 2026-12-04,
 * ./escrituras-server.ts), marcadas `escribe`: piden el alcance `nexus.guardar` y van con `readOnlyHint: false`. Ninguna
 * publica al cliente ni toca la cobranza (2.6).
 *
 * La cuenta por su nombre (2026-12-11, ./cuenta-por-nombre.ts): a toda herramienta que pide `cuenta` se le acepta el
 * nombre, resuelto SOLO entre las cuentas que la persona ve; con varias que calzan, responde cuáles. Lo demás (el id) va
 * tal cual a la herramienta, que lo verifica con `laCuenta`. Las que escriben solo aceptan el nombre completo. La
 * respuesta resuelta lleva `cuentaResuelta` (el id), para que el registro de uso guarde la cuenta y no el texto.
 */
import "server-only";
import type { z } from "zod";
import { BUSCAR_CUENTA, BUSCAR_EN_REUNIONES, LEER_REUNION, MEMORIA_DE_LA_CUENTA, NOTAS_DE_REUNIONES, REUNIONES, VERIFICAR_CITA, cuentasQueVe } from "./herramientas-server";
import { DOCUMENTO } from "./documentos-server";
import { LEER_PLANTILLA, PLANTILLAS } from "./plantillas-server";
import { METODO_DE_DIAGRAMAS, PROCESOS_E_INTENCIONES } from "./diagramas-server";
import { NEGOCIOS_Y_PERSONAS, PREVENTA, TAREAS } from "./cuenta-server";
import { ESCRITURAS_DEL_CONECTOR } from "./escrituras-server";
import { ESTADO_DEL_PROYECTO } from "./proyecto-server";
import { LECTURAS_DE_FINANZAS } from "./finanzas-server";
import { ESCRITURAS_DE_FINANZAS } from "./finanzas-escrituras-server";
import { NO_EXISTE, type Herramienta, type Resultado } from "./base-server";
import { cuentaPorNombre, mensajeDeNinguna, mensajeDeVarias } from "./cuenta-por-nombre";
import type { ContextoDeNexus } from "@/lib/operaciones/contexto-server";

/**
 * La herramienta, aceptando la cuenta por su nombre. ⛔ Un texto que ya es el id de una cuenta que ve, o que tiene forma
 * de id, pasa tal cual (y `laCuenta` responde «No existe.» a uno ajeno); un nombre se busca solo entre las que ve.
 */
export function conCuentaPorNombre<S extends z.ZodObject>(h: Herramienta<S>): Herramienta<S> {
  if (!("cuenta" in h.entrada.shape)) return h;
  return {
    ...h,
    async leer(ctx: ContextoDeNexus, e) {
      const pedida = (e as { cuenta?: unknown }).cuenta;
      if (typeof pedida !== "string" || (await ctx.extras.clientes()).porId.has(pedida)) return h.leer(ctx, e);
      // ⛔ Las que escriben, solo con el nombre completo: lo que la persona aprobó es el texto, no la cuenta elegida.
      const r = cuentaPorNombre(pedida, await cuentasQueVe(ctx), { exacto: !!h.escribe });
      if (r.tipo === "id") return h.leer(ctx, e);
      if (r.tipo === "varias") return { ok: false, texto: mensajeDeVarias(pedida, r.cuentas) };
      if (r.tipo === "ninguna") return { ok: false, texto: mensajeDeNinguna(pedida, NO_EXISTE) };
      return { ...(await h.leer(ctx, { ...e, cuenta: r.cuenta.id })), cuentaResuelta: r.cuenta.id };
    },
  };
}

export const HERRAMIENTAS_DEL_CONECTOR: readonly Herramienta<z.ZodObject>[] = ([
  BUSCAR_CUENTA,
  MEMORIA_DE_LA_CUENTA,
  ESTADO_DEL_PROYECTO,
  REUNIONES,
  NOTAS_DE_REUNIONES,
  BUSCAR_EN_REUNIONES,
  LEER_REUNION,
  VERIFICAR_CITA,
  DOCUMENTO,
  PLANTILLAS,
  LEER_PLANTILLA,
  // Procesos, intenciones y el método de sus diagramas (16 dic, ./diagramas-server.ts).
  METODO_DE_DIAGRAMAS,
  PROCESOS_E_INTENCIONES,
  TAREAS,
  PREVENTA,
  NEGOCIOS_Y_PERSONAS,
  // Finanzas (2026-12-15): con la guarda de su pantalla; la ruta las esconde a quien no la tiene.
  ...LECTURAS_DE_FINANZAS,
  ...ESCRITURAS_DEL_CONECTOR,
  ...ESCRITURAS_DE_FINANZAS,
] as unknown as readonly Herramienta<z.ZodObject>[]).map(conCuentaPorNombre);

/** El resultado como respuesta de una herramienta de MCP: JSON en texto, o el error. */
export function comoRespuestaDeMcp(r: Resultado): { content: { type: "text"; text: string }[]; isError?: boolean } {
  if (!r.ok) return { content: [{ type: "text", text: r.texto }], isError: true };
  return { content: [{ type: "text", text: JSON.stringify(r.datos) }] };
}
