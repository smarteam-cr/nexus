/**
 * lib/conector-claude/finanzas-guardas.ts — qué permiso pide cada herramienta de Finanzas del conector (2026-12-15).
 * PURO: lo leen la prueba de la guarda (./finanzas-guarda.test.ts) y la página «Cómo funciona».
 *
 * La regla: una herramienta de Finanzas pide LA MISMA celda que la pantalla de donde salen sus números (la página, no el
 * menú):
 *  - `cobranza`: Cobranza, Pendientes y Conciliación (`cobranza.read`).
 *  - `cobranzaEditar`: lo que cambia una cuenta en Cobranza (`cobranza.write`, como el PATCH de la cuenta).
 *  - `caja`: el punto de equilibrio y «Dónde está la plata» (Super Admin o «Caja y pagos» por persona, `tesoreria.read`).
 *  - `cajaEditar`: cargar saldos (`tesoreria.write`).
 *  - `planilla`: la planilla (Super Admin o «Planilla» por persona, `planilla.read`): por plataforma, con una sola
 *    persona en una, el total es su salario.
 *  - `gastos`: Finanzas › Gastos del mes y Recurrentes (`gastos.read`): sin salarios, la planilla solo sumada.
 * Super Admin siempre (Alex, Marco y Elías lo son). Quien no la tiene no ve la herramienta en Claude, y si la llama
 * igual recibe `negativaDeFinanzas`.
 */

export type GuardaDeFinanzas = "cobranza" | "cobranzaEditar" | "caja" | "cajaEditar" | "planilla" | "gastos";

/** Todas, para la prueba de la guarda. */
export const GUARDAS_DE_FINANZAS: readonly GuardaDeFinanzas[] = ["cobranza", "cobranzaEditar", "caja", "cajaEditar", "planilla", "gastos"];

/** El prefijo de toda herramienta de Finanzas: la prueba de la guarda lo usa para encontrarlas. */
export const PREFIJO_DE_FINANZAS = "finanzas_";

const PANTALLA: Record<GuardaDeFinanzas, string> = {
  cobranza: "Finanzas (la misma que pide Cobranza)",
  cobranzaEditar: "editar Cobranza",
  caja: "el punto de equilibrio y «Dónde está la plata» («Caja y pagos»)",
  cajaEditar: "cargar los saldos de los bancos («Caja y pagos», editar)",
  planilla: "la planilla",
  gastos: "Finanzas › Gastos",
};

/** La negativa: clara, sin decir nada de los datos. Empieza igual en todas para que el registro la reconozca. */
export const INICIO_DE_LA_NEGATIVA = "No tienes acceso a esto en Nexus.";

export function negativaDeFinanzas(g: GuardaDeFinanzas): string {
  return `${INICIO_DE_LA_NEGATIVA} Esta herramienta pide el permiso de ${PANTALLA[g]}, el mismo que la pantalla de Nexus. Si lo necesitas, pídeselo a un Super Admin en Equipo.`;
}
