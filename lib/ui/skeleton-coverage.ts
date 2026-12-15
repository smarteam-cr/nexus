/**
 * lib/ui/skeleton-coverage.ts — REGISTRO DE COBERTURA DE SKELETONS.
 *
 * Cada ruta con `page.tsx` bajo `app/(shell)/` declara acá cómo resuelve su estado de
 * carga. `lib/ui/skeleton-coverage.test.ts` falla si una ruta NO está declarada, así que
 * agregar una página obliga a decidir su skeleton — la omisión no puede pasar en
 * silencio (mismo mecanismo que el registry de permisos).
 *
 * Cómo declarar una ruta nueva:
 *   - `own`      → tiene su propio loading.tsx. Es el default deseable.
 *   - `inherits` → usa el loading.tsx de un ancestro. SOLO es legítimo si la forma de
 *                  la pantalla es la misma; si no, el skeleton promete otra cosa.
 *   - `exempt`   → no necesita (redirect puro, o server trivial sin espera perceptible),
 *                  con la razón escrita.
 */

export type Cobertura =
  | { modo: "own" }
  | { modo: "inherits"; de: string }
  | { modo: "exempt"; razon: string };

/** Clave = directorio de la ruta relativo a `app/(shell)/` ("" = la raíz del grupo). */
export const SKELETON_COVERAGE: Record<string, Cobertura> = {
  // ── Para ti (2026-10-04) ────────────────────────────────────────────────────
  "para-ti": { modo: "own" },
  "para-ti/uso": { modo: "own" },
  "para-ti/correo": { modo: "own" },
  "para-ti/reunion/[eventoId]": { modo: "exempt", razon: "redirect al panel de la reunión en /para-ti (2026-10-20)" },
  tareas: { modo: "own" },
  "tareas/equipo": { modo: "own" },
  "tareas/delegadas": { modo: "own" },
  "tareas/planificar": { modo: "own" },
  "tareas/por-cliente": { modo: "own" },
  "tareas/proyectos/[id]": { modo: "own" },
  "tareas/espacios/[id]": { modo: "own" },

  // ── Clientes ────────────────────────────────────────────────────────────────
  clients: { modo: "own" },
  "clients/[id]": { modo: "own" },
  "clients/[id]/settings": { modo: "inherits", de: "clients/[id]" },
  // R3 (2026-10-27): los documentos de la empresa, dentro de la ficha.
  "clients/[id]/documentos": { modo: "inherits", de: "clients/[id]" },
  "clients/[id]/documentos/[canvasId]": { modo: "inherits", de: "clients/[id]" },

  // ── Sesiones ────────────────────────────────────────────────────────────────
  sessions: { modo: "own" },
  "sessions/[id]": { modo: "own" },
  "sessions/salud": { modo: "own" },
  "sessions/categories": { modo: "inherits", de: "sessions" },

  // ── Cobranza y Finanzas ─────────────────────────────────────────────────────
  cobranza: { modo: "own" },
  "cobranza/importar": { modo: "inherits", de: "cobranza" },
  "cobranza/odoo": { modo: "inherits", de: "cobranza" },
  "cobranza/mercury": { modo: "inherits", de: "cobranza" },
  "cobranza/production": { modo: "inherits", de: "cobranza" },
  // Rediseño de Finanzas (2026-10-03): la puerta redirige según la vista; las pantallas nuevas tienen el suyo.
  finanzas: { modo: "exempt", razon: "redirect puro a la pantalla de entrada de cada vista (lib/finanzas/vista.ts)" },
  "finanzas/pendientes": { modo: "own" },
  "finanzas/conciliacion": { modo: "own" },
  "finanzas/integraciones": { modo: "own" },
  "finanzas/reportes": { modo: "own" },
  "finanzas/gastos": { modo: "own" },
  "finanzas/supervision": { modo: "own" },
  "finanzas/cierre": { modo: "own" },
  "finanzas/recurrentes": { modo: "own" },
  "finanzas/tarjetas": { modo: "own" },
  // Las hojas viejas de Costos (Resumen, Fijos, Herramientas, Tarjetas) son redirects desde el 2026-10-18.
  "finanzas/costos": { modo: "exempt", razon: "redirect a /finanzas/recurrentes (hoja vieja de Costos, 2026-10-18)" },
  "finanzas/costos/herramientas": { modo: "exempt", razon: "redirect a /finanzas/recurrentes (hoja vieja de Costos, 2026-10-18)" },
  "finanzas/costos/planillas": { modo: "own" },
  "finanzas/costos/fijos": { modo: "exempt", razon: "redirect a /finanzas/recurrentes (hoja vieja de Costos, 2026-10-18)" },
  "finanzas/costos/tarjetas": { modo: "exempt", razon: "redirect a /finanzas/tarjetas (hoja vieja de Costos, 2026-10-18)" },
  // El historial se agrupa por mes con dos bloques de quincena: su forma no es la
  // de ninguna de las hojas de categoría, ni la de su propia madre (Planillas).
  "finanzas/costos/planillas/historial": { modo: "own" },
  // El calendario es una grilla de 12 meses × 2 quincenas por persona: no se parece a
  // ninguna lista del módulo, así que heredar cualquier otro skeleton prometería una
  // pantalla que no llega.
  "finanzas/costos/planillas/calendario": { modo: "own" },
  "finanzas/costos/aguinaldo": { modo: "own" },
  // Tres bloques (devengado + liquidado + reglas): no es la forma de ninguna
  // hoja de categoría ni la del libro.
  "finanzas/costos/comisiones-vendedor": { modo: "own" },
  "finanzas/caja-neta": { modo: "own" },
  // Una tarjeta por meta (avance, barra, corte, cómo se mide): no se parece a ninguna otra hoja.
  "finanzas/goals": { modo: "own" },
  // Las sociedades de Smarteam (2026-11-13): tarjetas de saldos entre sociedades y listas de movimientos.
  "finanzas/companies": { modo: "own" },
  // Cuatro cifras + cuentas + pagos de la semana + tabla de quincenas: la forma de la caja (2026-11-13).
  "finanzas/caja": { modo: "own" },
  "finanzas/tipo-de-cambio": { modo: "own" },
  "finanzas/modelo-de-comisiones": { modo: "own" },
  "finanzas/ingresos-variables": { modo: "own" },
  "finanzas/comisiones-partner": { modo: "own" },
  // Siete indicadores + dos charts + una tabla de 12×10: no se parece a ninguna
  // otra hoja de finanzas.
  "finanzas/equilibrio": { modo: "own" },

  // ── Customer Success ────────────────────────────────────────────────────────
  "customer-success": { modo: "own" },
  "customer-success/[clientId]": { modo: "own" },
  "customer-success/carga": { modo: "own" },
  "customer-success/limpieza": { modo: "own" },
  "customer-success/academy": { modo: "own" },
  "customer-success/propuestas": { modo: "own" },
  "customer-success/seguimiento": { modo: "own" },
  "customer-success/carga/persona/[id]": { modo: "own" },
  "customer-success/carga/supuestos": { modo: "own" },
  "customer-success/carga/datos": { modo: "own" },
  "customer-success/rentabilidad": { modo: "own" },
  "customer-success/rentabilidad/cuenta/[clientId]": { modo: "own" },
  "tu-carga": { modo: "own" },

  // ── Marketing (el layout mantiene header + tabs; el loading cubre el slot) ───
  marketing: { modo: "exempt", razon: "redirect a /marketing/contenido" },
  "marketing/contenido": { modo: "inherits", de: "marketing" },
  "marketing/generacion": { modo: "inherits", de: "marketing" },
  "marketing/ideas-de-campana": { modo: "inherits", de: "marketing" },
  "marketing/ideas": { modo: "exempt", razon: "redirect a /marketing/contenido" },
  "marketing/campanas": { modo: "exempt", razon: "redirect a /marketing/ideas-de-campana (nombre viejo)" },
  "marketing/pilares": { modo: "exempt", razon: "redirect a /marketing/temas (nombre viejo)" },
  "marketing/temas": { modo: "inherits", de: "marketing" },
  "marketing/personas": { modo: "inherits", de: "marketing" },
  "marketing/fuentes": { modo: "inherits", de: "marketing" },
  "marketing/voz": { modo: "inherits", de: "marketing" },
  "marketing/icp": { modo: "inherits", de: "marketing" },
  "marketing/posicionamiento": { modo: "inherits", de: "marketing" },
  "marketing/leads-del-test": { modo: "inherits", de: "marketing" },

  // ── Ventas ──────────────────────────────────────────────────────────────────
  sales: { modo: "own" },
  // El catálogo de casos de uso: tarjetas en grilla; la ficha, dos columnas. No se parecen a /sales.
  "sales/use-cases": { modo: "own" },
  "sales/use-cases/[id]": { modo: "own" },
  // La biblioteca de actividades: una lista por etapa, de una columna. No se parece a la grilla ni a la ficha.
  "sales/use-cases/activities": { modo: "own" },
  // Forma PROPIA: secciones plegables por etapa del pipeline, no las tarjetas de
  // prospecto de /sales. Heredar prometería otra pantalla.
  "sales/sicop": { modo: "own" },
  // La lista es una tabla; el lienzo, un cartel + la barra de pasos + tarjetas: formas propias.
  "sales/exploraciones": { modo: "own" },
  // El análisis de la venta (S7, 2026-10-27): una tarjeta por vendedor con su tabla mes a mes. No se parece a la Preventa.
  "sales/analisis": { modo: "own" },
  "sales/pipeline": { modo: "own" },
  "sales/exploraciones/[id]": { modo: "own" },
  "business-cases": { modo: "own" },
  "business-cases/[id]": { modo: "inherits", de: "business-cases" },
  "business-cases/new": { modo: "inherits", de: "business-cases" },

  // ── Documentación y administración ──────────────────────────────────────────
  documentacion: { modo: "own" },
  // Forma PROPIA: una página de lectura (ícono + título + cuerpo), no el índice del módulo.
  "documentacion/[slug]": { modo: "own" },
  // La escala: cada área tiene la forma de su matriz; la entrada redirige a un área (reusa su
  // skeleton) y la bandeja es una lista con su detalle.
  escala: { modo: "own" },
  "escala/[area]": { modo: "own" },
  "escala/borrador": { modo: "own" },
  "escala/borrador/[area]": { modo: "own" },
  "escala/tests": { modo: "own" },
  "escala/probar": { modo: "own" },
  "escala/comentarios": { modo: "exempt", razon: "redirect puro a /feedback: los comentarios de la escala se deciden ahí (2026-10-05)" },
  // Feedback (2026-10-04): la bandeja abre por defecto; su skeleton tiene sus tres columnas.
  feedback: { modo: "own" },
  roles: { modo: "own" },
  "roles/[id]": { modo: "inherits", de: "roles" },
  team: { modo: "own" },
  settings: { modo: "own" },
  // Odoo es una pantalla de estado (tarjetas + una tabla de corridas). Hereda el de
  // /integrations, que es la grilla de tarjetas donde ahora vive.
  // ⚠ Antes heredaba el de /settings, que dibujaba tres paneles apilados; al quedar /settings
  // con un solo panel, esa herencia habría prometido un tercio de la pantalla.
  "integrations/odoo": { modo: "inherits", de: "integrations" },
  "integrations/gasto-ia": { modo: "own" },
  "integrations/claude-connections": { modo: "exempt", razon: "redirect a /claude-connector/connections (Conector de Claude, 2026-12-11)" },
  integrations: { modo: "own" },
  knowledge: { modo: "own" },
  agents: { modo: "own" },
  "agents/[id]": { modo: "inherits", de: "agents" },
  audits: { modo: "own" },
  "audits/[id]": { modo: "own" },

  // ── Página 404 (2026-10-06) ─────────────────────────────────────────────────
  "[...ruta]": { modo: "exempt", razon: "solo llama a notFound(): el 404 (app/(shell)/not-found.tsx) se pinta sin espera" },

  // ── Implementación ──────────────────────────────────────────────────────────

  // ── Trivias (2026-11-19) ────────────────────────────────────────────────────
  trivia: { modo: "own" },
  "trivia/new": { modo: "own" },
  "trivia/[id]": { modo: "own" },
  "trivia/games/[gameId]": { modo: "own" },
  templates: { modo: "exempt", razon: "redirect a /claude-connector/templates (Conector de Claude, 2026-12-11)" },
  "templates/[slug]": { modo: "exempt", razon: "redirect a /claude-connector/templates/[slug] (Conector de Claude, 2026-12-11)" },
  // Conector de Claude (2026-12-11): cada pestaña es una ruta con su esqueleto.
  "claude-connector": { modo: "exempt", razon: "redirect a su primera pestaña, /claude-connector/how-it-works" },
  "claude-connector/how-it-works": { modo: "own" },
  "claude-connector/templates": { modo: "own" },
  "claude-connector/templates/[slug]": { modo: "own" },
  "claude-connector/connections": { modo: "own" },
  "claude-connector/finance": { modo: "own" },
};
