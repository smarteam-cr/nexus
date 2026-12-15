/**
 * lib/conector-claude/finanzas-pestana-server.ts — qué herramientas de Finanzas ve una persona, para la pestaña
 * «Finanzas» de la página del conector (app/(shell)/claude-connector/finance) y para mostrar o no esa pestaña.
 * SERVER-ONLY.
 *
 * Es la MISMA regla que la ruta MCP (app/api/mcp/route.ts): las herramientas del registro con su guarda, filtradas con
 * `veLaHerramienta`. Así la pestaña nunca promete una herramienta que Claude no le muestra a esa persona, ni esconde una
 * que sí.
 */
import "server-only";
import type { TeamMember } from "@prisma/client";
import { veLaHerramienta } from "./finanzas-acceso-server";
import type { GuardaDeFinanzas } from "./finanzas-guardas";
import type { HerramientaQueVe } from "./finanzas-en-la-pagina";
import { HERRAMIENTAS_DEL_CONECTOR } from "./registro-server";

export type HerramientaDeFinanzasQueVe = HerramientaQueVe;

/** Las herramientas de Finanzas que esta persona ve en Claude, en el orden del registro. */
export async function herramientasDeFinanzasQueVe(tm: TeamMember): Promise<HerramientaDeFinanzasQueVe[]> {
  const deFinanzas = HERRAMIENTAS_DEL_CONECTOR.filter((h): h is typeof h & { guarda: GuardaDeFinanzas } => !!h.guarda);
  const ve = await Promise.all(deFinanzas.map((h) => veLaHerramienta(tm, h)));
  return deFinanzas.filter((_, i) => ve[i]).map((h) => ({ nombre: h.nombre, guarda: h.guarda, escribe: !!h.escribe }));
}

/** ¿Ve la pestaña «Finanzas»? Si ve al menos una herramienta de Finanzas. */
export async function veLaPestanaDeFinanzas(tm: TeamMember): Promise<boolean> {
  return (await herramientasDeFinanzasQueVe(tm)).length > 0;
}
