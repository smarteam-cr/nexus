/**
 * lib/conector-claude/registro-server.ts — las lecturas del conector de Claude, en el orden en que se ofrecen
 * (docs/plan-conector-claude.md › 2.4), y cómo se vuelve una respuesta de MCP. SERVER-ONLY.
 *
 * ⛔ Primero las que leen (ninguna escribe ni llama a la IA) y después las tres que escriben (fase 3, 2026-12-04,
 * ./escrituras-server.ts), marcadas `escribe`: piden el alcance `nexus.guardar` y van con `readOnlyHint: false`. Ninguna
 * publica al cliente ni toca la cobranza (2.6).
 */
import "server-only";
import type { z } from "zod";
import { BUSCAR_CUENTA, BUSCAR_EN_REUNIONES, LEER_REUNION, MEMORIA_DE_LA_CUENTA, REUNIONES, VERIFICAR_CITA } from "./herramientas-server";
import { DOCUMENTO } from "./documentos-server";
import { LEER_PLANTILLA, PLANTILLAS } from "./plantillas-server";
import { NEGOCIOS_Y_PERSONAS, PREVENTA, TAREAS } from "./cuenta-server";
import { ESCRITURAS_DEL_CONECTOR } from "./escrituras-server";
import type { Herramienta, Resultado } from "./base-server";

export const HERRAMIENTAS_DEL_CONECTOR: readonly Herramienta<z.ZodObject>[] = [
  BUSCAR_CUENTA,
  MEMORIA_DE_LA_CUENTA,
  REUNIONES,
  BUSCAR_EN_REUNIONES,
  LEER_REUNION,
  VERIFICAR_CITA,
  DOCUMENTO,
  PLANTILLAS,
  LEER_PLANTILLA,
  TAREAS,
  PREVENTA,
  NEGOCIOS_Y_PERSONAS,
  ...ESCRITURAS_DEL_CONECTOR,
] as unknown as readonly Herramienta<z.ZodObject>[];

/** El resultado como respuesta de una herramienta de MCP: JSON en texto, o el error. */
export function comoRespuestaDeMcp(r: Resultado): { content: { type: "text"; text: string }[]; isError?: boolean } {
  if (!r.ok) return { content: [{ type: "text", text: r.texto }], isError: true };
  return { content: [{ type: "text", text: JSON.stringify(r.datos) }] };
}
