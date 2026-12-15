/**
 * lib/ui/page-shell-coverage.ts — REGISTRO DE CONTENEDOR POR RUTA.
 *
 * Cada ruta con `page.tsx` bajo `app/(shell)/` declara acá QUÉ contenedor usa.
 * `lib/ui/page-shell-coverage.test.ts` falla si una ruta no está declarada, y
 * para las declaradas con `shell` verifica que el page.tsx realmente importe esa
 * constante — la deriva de padding (`px-8` donde todos usan `px-6`) no puede
 * volver a entrar en silencio. Mismo mecanismo que skeleton-coverage.
 *
 * Cómo declarar una ruta nueva:
 *   - `shell: "SHELL_DEFAULT" | "SHELL_NARROW" | "SHELL_WIDE" | "SHELL_FULL"` →
 *     el page.tsx importa esa constante de lib/ui/page-shell (el default deseable).
 *   - `custom: razón` → contenedor propio legítimo (workspace full-viewport, el
 *     layout del área lo pone, redirect puro…) — con la razón escrita.
 */

export type ShellDecl =
  | { shell: "SHELL_DEFAULT" | "SHELL_NARROW" | "SHELL_WIDE" | "SHELL_FULL" }
  | { custom: string };

/** Clave = directorio de la ruta relativo a `app/(shell)/`. */
export const PAGE_SHELL_COVERAGE: Record<string, ShellDecl> = {
  // ── Índices con constante (el estándar) ─────────────────────────────────────
  "para-ti": { shell: "SHELL_DEFAULT" },
  "para-ti/uso": { shell: "SHELL_DEFAULT" },
  "sessions/salud": { shell: "SHELL_DEFAULT" },
  "para-ti/correo": { shell: "SHELL_DEFAULT" },
  "para-ti/reunion/[eventoId]": { custom: "redirect al panel de la reunión en /para-ti (2026-10-20)" },
  tareas: { shell: "SHELL_DEFAULT" },
  "tareas/equipo": { shell: "SHELL_DEFAULT" },
  "tareas/delegadas": { shell: "SHELL_DEFAULT" },
  "tareas/planificar": { shell: "SHELL_DEFAULT" },
  "tareas/por-cliente": { shell: "SHELL_DEFAULT" },
  "tareas/proyectos/[id]": { shell: "SHELL_DEFAULT" },
  "tareas/espacios/[id]": { shell: "SHELL_DEFAULT" },
  audits: { shell: "SHELL_DEFAULT" },
  "business-cases": { shell: "SHELL_DEFAULT" },
  clients: { shell: "SHELL_DEFAULT" },
  cobranza: { shell: "SHELL_DEFAULT" },
  "customer-success": { shell: "SHELL_DEFAULT" },
  "customer-success/[clientId]": { shell: "SHELL_FULL" },
  "customer-success/carga": { shell: "SHELL_DEFAULT" },
  "customer-success/limpieza": { shell: "SHELL_DEFAULT" },
  "customer-success/academy": { shell: "SHELL_DEFAULT" },
  "customer-success/propuestas": { shell: "SHELL_DEFAULT" },
  "customer-success/seguimiento": { shell: "SHELL_DEFAULT" },
  "customer-success/carga/persona/[id]": { shell: "SHELL_DEFAULT" },
  "customer-success/carga/supuestos": { shell: "SHELL_DEFAULT" },
  "customer-success/carga/datos": { shell: "SHELL_DEFAULT" },
  "customer-success/rentabilidad": { shell: "SHELL_DEFAULT" },
  "customer-success/rentabilidad/cuenta/[clientId]": { shell: "SHELL_DEFAULT" },
  "tu-carga": { shell: "SHELL_DEFAULT" },
  "finanzas/pendientes": { shell: "SHELL_DEFAULT" },
  "finanzas/conciliacion": { shell: "SHELL_DEFAULT" },
  "finanzas/integraciones": { shell: "SHELL_DEFAULT" },
  "finanzas/reportes": { shell: "SHELL_DEFAULT" },
  "finanzas/gastos": { shell: "SHELL_DEFAULT" },
  "finanzas/supervision": { shell: "SHELL_DEFAULT" },
  "finanzas/cierre": { shell: "SHELL_DEFAULT" },
  "finanzas/recurrentes": { shell: "SHELL_DEFAULT" },
  "finanzas/tarjetas": { shell: "SHELL_DEFAULT" },
  "finanzas/caja-neta": { shell: "SHELL_DEFAULT" },
  "finanzas/goals": { shell: "SHELL_DEFAULT" },
  "finanzas/companies": { shell: "SHELL_DEFAULT" },
  "finanzas/caja": { shell: "SHELL_DEFAULT" },
  "finanzas/tipo-de-cambio": { shell: "SHELL_DEFAULT" },
  "finanzas/modelo-de-comisiones": { shell: "SHELL_DEFAULT" },
  "finanzas/equilibrio": { shell: "SHELL_DEFAULT" },
  "finanzas/costos": { custom: "redirect a /finanzas/recurrentes (hoja vieja de Costos, 2026-10-18)" },
  "finanzas/costos/herramientas": { custom: "redirect a /finanzas/recurrentes (hoja vieja de Costos, 2026-10-18)" },
  "finanzas/costos/planillas": { shell: "SHELL_DEFAULT" },
  "finanzas/costos/fijos": { custom: "redirect a /finanzas/recurrentes (hoja vieja de Costos, 2026-10-18)" },
  "finanzas/costos/tarjetas": { custom: "redirect a /finanzas/tarjetas (hoja vieja de Costos, 2026-10-18)" },
  "finanzas/costos/planillas/historial": { shell: "SHELL_DEFAULT" },
  "finanzas/costos/planillas/calendario": { shell: "SHELL_DEFAULT" },
  "finanzas/costos/aguinaldo": { shell: "SHELL_DEFAULT" },
  "finanzas/costos/comisiones-vendedor": { shell: "SHELL_DEFAULT" },
  "finanzas/ingresos-variables": { shell: "SHELL_DEFAULT" },
  "finanzas/comisiones-partner": { shell: "SHELL_DEFAULT" },
  integrations: { shell: "SHELL_DEFAULT" },
  "sales/sicop": { shell: "SHELL_DEFAULT" },
  "sales/exploraciones": { shell: "SHELL_DEFAULT" },
  "sales/analisis": { shell: "SHELL_DEFAULT" },
  "sales/pipeline": { shell: "SHELL_DEFAULT" },
  "sales/exploraciones/[id]": { custom: "ficha a todo el ancho con la cabecera de la ficha, como clients/[id] (CabeceraDeFicha)" },
  knowledge: { shell: "SHELL_DEFAULT" },
  roles: { shell: "SHELL_DEFAULT" },
  escala: { shell: "SHELL_DEFAULT" },
  "escala/[area]": { shell: "SHELL_DEFAULT" },
  "escala/borrador": { shell: "SHELL_DEFAULT" },
  "escala/borrador/[area]": { shell: "SHELL_DEFAULT" },
  "escala/tests": { shell: "SHELL_DEFAULT" },
  "escala/probar": { shell: "SHELL_DEFAULT" },
  "escala/comentarios": { custom: "redirect a /feedback: los comentarios de la escala se deciden ahí (2026-10-05)" },
  feedback: { shell: "SHELL_DEFAULT" },

  // ── Contenedor propio legítimo ──────────────────────────────────────────────
  "clients/[id]": { custom: "workspace full-viewport con scroll interno y tab bar sticky" },
  "clients/[id]/settings": { custom: "client component con contenedor angosto propio (candidato a SHELL_NARROW)" },
  "clients/[id]/documentos": { shell: "SHELL_DEFAULT" },
  "clients/[id]/documentos/[canvasId]": { custom: "editor de documento a todo el ancho, como el del proyecto (motor de documentos)" },
  "roles/[id]": { custom: "página web del rol renderizada por el motor de landing (.stl)" },
  "business-cases/[id]": { custom: "workspace del BC (header propio + canvas)" },
  "business-cases/new": { custom: "formulario de creación con contenedor propio (candidato a SHELL_NARROW)" },
  "sessions/[id]": { custom: "lectura larga con max-w-5xl propio (candidato a SHELL_WIDE)" },
  "agents/[id]": { custom: "formulario del agente con contenedor propio (candidato a SHELL_NARROW)" },
  "audits/[id]": { custom: "ficha a todo el ancho con la cabecera de la ficha, como sales/exploraciones/[id] (CabeceraDeFicha)" },

  // ── El layout del área pone el contenedor ───────────────────────────────────
  documentacion: { custom: "el layout de documentación pone el árbol + el contenedor" },
  "documentacion/[slug]": { custom: "el layout de documentación pone el árbol + el contenedor" },
  "marketing/contenido": { custom: "el layout de marketing pone el contenedor (cada página pone su PageHeader)" },
  "marketing/generacion": { custom: "el layout de marketing pone el contenedor" },
  "marketing/ideas-de-campana": { custom: "el layout de marketing pone el contenedor" },
  "marketing/temas": { custom: "el layout de marketing pone el contenedor" },
  "marketing/personas": { custom: "el layout de marketing pone el contenedor" },
  "marketing/fuentes": { custom: "el layout de marketing pone el contenedor" },
  "marketing/voz": { custom: "el layout de marketing pone el contenedor" },
  "marketing/icp": { custom: "el layout de marketing pone el contenedor" },
  "marketing/posicionamiento": { custom: "el layout de marketing pone el contenedor" },
  "marketing/leads-del-test": { custom: "el layout de marketing pone el contenedor" },
  "cobranza/importar": { custom: "wizard de importación con contenedor propio" },
  "cobranza/odoo": { custom: "px-6 py-8 propio, igual que el importador: es una pantalla de trabajo puntual" },
  "cobranza/mercury": { custom: "px-6 py-8 propio, el mismo molde que cobranza/odoo" },
  "cobranza/production": { shell: "SHELL_DEFAULT" },

  // ── Redirects puros / legacy ────────────────────────────────────────────────
  finanzas: { custom: "redirect a la pantalla de entrada de cada vista de Finanzas" },
  marketing: { custom: "redirect a /marketing/contenido" },
  "marketing/ideas": { custom: "redirect (nombre viejo)" },
  "marketing/campanas": { custom: "redirect (nombre viejo)" },
  "marketing/pilares": { custom: "redirect (nombre viejo)" },
  sales: { custom: "delega el shell entero a SalesClient (candidata a SHELL_DEFAULT)" },
  "sales/use-cases": { shell: "SHELL_DEFAULT" },
  "sales/use-cases/[id]": { shell: "SHELL_DEFAULT" },
  "sales/use-cases/activities": { shell: "SHELL_DEFAULT" },
  sessions: { custom: "layout propio de dos paneles (aside + detalle)" },
  "sessions/categories": { custom: "hereda el layout de sesiones" },
  settings: { shell: "SHELL_DEFAULT" },
  "integrations/odoo": { shell: "SHELL_DEFAULT" },
  "integrations/gasto-ia": { shell: "SHELL_DEFAULT" },
  "integrations/claude-connections": { custom: "redirect a /claude-connector/connections (Conector de Claude, 2026-12-11)" },
  team: { custom: "página de equipo con contenedor propio (candidata a SHELL_NARROW)" },
  agents: { custom: "catálogo con contenedor propio (candidata a SHELL_DEFAULT — ola B5)" },
  "[...ruta]": { custom: "solo llama a notFound(); el contenedor del 404 lo pone app/(shell)/not-found.tsx" },
  // Trivias (2026-11-19): el listado, el editor y la consola del anfitrión (que se proyecta con PantallaCompleta).
  trivia: { shell: "SHELL_DEFAULT" },
  "trivia/new": { shell: "SHELL_NARROW" },
  "trivia/[id]": { shell: "SHELL_NARROW" },
  "trivia/games/[gameId]": { shell: "SHELL_DEFAULT" },
  templates: { custom: "redirect a /claude-connector/templates (Conector de Claude, 2026-12-11)" },
  "templates/[slug]": { custom: "redirect a /claude-connector/templates/[slug] (Conector de Claude, 2026-12-11)" },
  // Conector de Claude (2026-12-11): cómo funciona, plantillas y conexiones, cada pestaña una ruta.
  "claude-connector": { custom: "redirect a su primera pestaña, /claude-connector/how-it-works" },
  "claude-connector/how-it-works": { shell: "SHELL_DEFAULT" },
  "claude-connector/templates": { shell: "SHELL_DEFAULT" },
  "claude-connector/templates/[slug]": { shell: "SHELL_DEFAULT" },
  "claude-connector/connections": { shell: "SHELL_DEFAULT" },
  "claude-connector/finance": { shell: "SHELL_DEFAULT" },
};
