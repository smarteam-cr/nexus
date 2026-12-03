/**
 * components/landing/i18n.ts
 *
 * Rótulos FIJOS de los componentes de sección que ve el CLIENTE ("Retos actuales",
 * "Fuera de alcance", "Recurrente mensual"…): deben seguir el idioma de la
 * propuesta. El agente declara el idioma detectado en `__lang` (key no-schema del
 * data del hero) → las páginas lo pasan por ctx.lang → t() resuelve.
 *
 * Cobertura: español (default) e inglés; cualquier otro idioma cae a inglés
 * (mejor que quedar en español si la propuesta va en alemán). El CONTENIDO lo
 * escribe el agente directamente en el idioma pedido — esto es solo el chrome.
 */

export type LandingLang = "es" | "en";

/** "en", "en-US", "EN" → en · null/"es"/desconocido-vacío → es · otro → en. */
export function landingLang(raw?: string | null): LandingLang {
  const l = (raw ?? "").trim().toLowerCase();
  if (!l || l.startsWith("es")) return "es";
  return "en";
}

const STRINGS = {
  retosActuales: { es: "Retos actuales", en: "Current challenges" },
  porQue: { es: "Por qué", en: "Why" },
  objetivo: { es: "Objetivo", en: "Goal" },
  fueraDeAlcance: { es: "Fuera de alcance", en: "Out of scope" },
  opcionales: { es: "Opcionales / a futuro", en: "Optional / future" },
  queHacemos: { es: "Qué hacemos", en: "What we do" },
  queLogras: { es: "Qué logras", en: "What you get" },
  // Los casos de la preventa en la propuesta (2026-12-02, lib/business-cases/casos-a-la-propuesta.ts).
  porQueParaTi: { es: "Por qué para ti", en: "Why it matters to you" },
  porQueEnEstePaso: { es: "Por qué en este paso", en: "Why at this step" },
  // «Fase 2: siguiente etapa recomendada» (2026-12-02, lib/business-cases/fase-2.ts).
  fase2Badge: { es: "Recomendación · no incluida en esta inversión", en: "Recommendation · not included in this investment" },
  fase2Total: { es: "Referencia de la fase 2", en: "Phase 2 reference" },
  fase2Nota: {
    es: "Referencia para reservar en el presupuesto. El precio final de cada caso se confirma al cerrar el diagnóstico de la fase 1.",
    en: "A reference to reserve in the budget. The final price of each case is confirmed when the phase 1 diagnosis closes.",
  },
  queResuelve: { es: "Qué resuelve", en: "What it solves" },
  bonificado: { es: "Bonificado", en: "Included at no cost" },
  sinCosto: { es: "Sin costo", en: "No cost" },
  porUsuarioAlMes: { es: "al mes", en: "per month" },
  // Las condiciones de la propuesta, en «Forma de pago» (2026-12-02).
  condiciones: { es: "Condiciones", en: "Terms" },
  condPlazo: { es: "Plazo del contrato", en: "Contract term" },
  condFacturacion: { es: "Facturación", en: "Billing" },
  condPlazoDePago: { es: "Plazo de pago", en: "Payment terms" },
  condVigencia: { es: "Vigencia de la propuesta", en: "Proposal valid until" },
  condImpuestos: { es: "Impuestos", en: "Taxes" },
  condRenovacion: { es: "Renovación", en: "Renewal" },
  condEmitida: { es: "Fecha de la propuesta", en: "Proposal date" },
  condMasIva: { es: "Los montos no incluyen el IVA (13 %): se suma al facturar.", en: "Amounts exclude VAT (13%), added on the invoice." },
  condIvaIncluido: { es: "Los montos incluyen el IVA (13 %).", en: "Amounts include VAT (13%)." },
  tuContacto: { es: "Tu contacto en Smarteam", en: "Your contact at Smarteam" },
  resultado: { es: "Resultado", en: "Outcome" },
  hoy: { es: "Hoy", en: "Today" },
  conImplementacion: { es: "Con la implementación", en: "With the implementation" },
  /* Los mismos dos lados, en PASADO. Un documento de ENTREGA mira hacia atrás: el proyecto ya
     ocurrió, así que "Hoy" sería el después y "Con la implementación" una promesa cumplida
     escrita como futuro. Ver `SectionDef.compara`. */
  antes: { es: "Antes", en: "Before" },
  ahora: { es: "Ahora", en: "Now" },
  comoFuncionaHoy: { es: "Cómo funciona hoy…", en: "How it works today…" },
  comoQuedara: { es: "Cómo quedará…", en: "How it will work…" },
  comoFuncionabaAntes: { es: "Cómo funcionaba antes…", en: "How it used to work…" },
  comoFuncionaAhora: { es: "Cómo funciona ahora…", en: "How it works now…" },
  /* El DIAGNÓSTICO mira solo el hoy: «cómo va a operar» es enfoque y vive en Planificación
     (decisión de Elías, 2026-09-27). La columna derecha pasa a ser los puntos de fricción de ese
     hoy. Era «Dónde se traba»; Elías pidió algo más ejecutivo (2026-09-28). */
  puntosDeFriccion: { es: "Puntos de fricción", en: "Friction points" },
  puntosDeFriccionPh: { es: "Qué se pierde, se atrasa o depende de una persona…", en: "What gets lost, delayed or depends on one person…" },
  conHubspotSmarteam: { es: "Con HubSpot + Smarteam", en: "With HubSpot + Smarteam" },
  // Las 3 métricas de la portada del kickoff y del cronograma. Estaban escritas a mano en los
  // DOS renderers: el mismo rótulo en dos lugares es uno que puede divergir, y además dejaba
  // monolingüe una portada que el cliente puede recibir en inglés.
  duracionTotal: { es: "Duración total", en: "Total duration" },
  arranque: { es: "Arranque", en: "Start" },
  hojaDeRuta: { es: "Hoja de ruta", en: "Roadmap" },
  semanas: { es: "semanas", en: "weeks" },
  fase: { es: "fase", en: "phase" },
  fases: { es: "fases", en: "phases" },
  porDefinir: { es: "Por definir", en: "To be defined" },
  // Inversión
  montosEn: { es: "Montos en", en: "Amounts in" },
  /* La FORMA DE PAGO (2026-10-07): los rótulos fijos de la sección debajo de la Inversión. */
  fpInversionTotal: { es: "Inversión de la implementación", en: "Implementation investment" },
  fpFormaDePago: { es: "Forma de pago", en: "Payment terms" },
  fpPago: { es: "pago", en: "payment" },
  fpPagos: { es: "pagos", en: "payments" },
  fpIguales: { es: "Iguales y consecutivos.", en: "Equal and consecutive." },
  fpValorPorPago: { es: "Valor por pago", en: "Amount per payment" },
  fpPorCuota: { es: "por cada cuota.", en: "per installment." },
  fpDelTotal: { es: "del total.", en: "of the total." },
  fpBeneficio: { es: "Beneficio comercial", en: "Commercial benefit" },
  fpDescuentosAplicados: { es: "Descuentos aplicados a la implementación", en: "Discounts applied to the implementation" },
  fpPagoCol: { es: "Pago", en: "Payment" },
  fpMomentoCol: { es: "Momento", en: "When" },
  fpValorCol: { es: "Valor", en: "Amount" },
  fpTotalImplementacion: { es: "Total de la implementación", en: "Implementation total" },
  fpTotalNota: { es: "Los pagos completan el valor total del proyecto.", en: "The payments add up to the project total." },
  fpCalendario: { es: "Calendario de inversión", en: "Payment calendar" },
  fpDesde: { es: "Desde", en: "From" },
  fpMes: { es: "mes", en: "month" },
  fpAno: { es: "año", en: "year" },
  fpMensual: { es: "mensual", en: "monthly" },
  fpCuantosPagos: { es: "Pagos", en: "Payments" },
  fpEnElCalendario: { es: "En el calendario", en: "Calendar label" },
  nota: { es: "Nota", en: "Note" },
  // ⚠ `inversionFase`/`rangoFase` YA NO son el default de la sección: son lo que la
  // propuesta de sitio web DECLARA en su def (`invest`). Se quedan acá porque borrarlas
  // le movería el rótulo a las propuestas de Prodex que el cliente ya vio.
  inversionFase: { es: "Inversión única — Fase 1", en: "One-time investment — Phase 1" },
  rangoFase: { es: "Rango Fase 1", en: "Phase 1 range" },
  // Rótulos genéricos de la sección unificada (los usa HubSpot y cualquier template nuevo).
  inversionServicios: { es: "Servicios Smarteam", en: "Smarteam services" },
  totalServicios: { es: "Total servicios", en: "Services total" },
  inversionLicencias: { es: "Licencias y plataforma", en: "Licenses and platform" },
  totalLicencias: { es: "Total licencias", en: "Licenses total" },
  inversionTotal: { es: "Inversión total", en: "Total investment" },
  montoPorDefinir: { es: "a definir", en: "to be defined" },
  montoCol: { es: "Monto", en: "Amount" },
  noSuman: { es: "no entran en el total", en: "not included in the total" },
  extrasOpcionales: { es: "Extras opcionales", en: "Optional add-ons" },
  opcional: { es: "Opcional", en: "Optional" },
  // El cierre de la Inversión cuando hay líneas recurrentes: dos números que se firman.
  // Estaban como literales en español dentro del componente y se publican al cliente —
  // una propuesta en inglés los sacaba en español (`__lang`).
  pagoUnico: { es: "Pago único", en: "One-time payment" },
  porMes: { es: "Por mes", en: "Per month" },
  porAno: { es: "Por año", en: "Per year" },
  // El payback de la propuesta (2026-12-02, lib/business-cases/payback.ts). Lo lee el cliente.
  pbPierdes: { es: "Lo que pierdes hoy", en: "What you lose today" },
  pbInversion: { es: "Tu inversión", en: "Your investment" },
  pbSinIva: { es: "sin IVA", en: "before VAT" },
  pbRecuperas: { es: "Recuperas la inversión en", en: "You recover the investment in" },
  pbConLoQueDejas: { es: "con lo que dejas de perder", en: "with what you stop losing" },
  pbMes: { es: "mes", en: "month" },
  pbMeses: { es: "meses", en: "months" },
  pbMesCorto: { es: "Mes", en: "Month" },
  pbCuentaDeLaPerdida: { es: "La cifra que validaste", en: "The figure you validated" },
  pbLaCuenta: { es: "La cuenta del payback", en: "The payback math" },
  pbCurva: {
    es: "Lo que dejas de perder menos lo que inviertes, mes a mes. El punto marca cuándo se recupera.",
    en: "What you stop losing minus what you invest, month by month. The dot marks the payback.",
  },
  // El IVA de Costa Rica en el cierre de la Inversión (lib/landing/iva.ts). Los lee el cliente en
  // la propuesta publicada y en el PDF: un literal saldría en español en una propuesta en inglés.
  masIva: { es: "+ IVA", en: "+ VAT" },
  ivaIncluido: { es: "IVA incluido", en: "VAT included" },
  iva: { es: "IVA", en: "VAT" },
  montoSinIva: { es: "Monto sin IVA", en: "Amount before VAT" },
  totalConIva: { es: "Total con IVA", en: "Total incl. VAT" },
  montosMasIva: { es: "Montos sin IVA", en: "Amounts exclude VAT" },
  montosIvaIncluido: { es: "Montos con IVA incluido", en: "Amounts include VAT" },
  // La pista de recurrencia bajo el concepto de la línea.
  alMes: { es: "al mes", en: "per month" },
  alAno: { es: "al año", en: "per year" },
  // Cronograma: el toggle de vista y el aviso de la primera fase. Van acá y no como
  // literales porque los lee el CLIENTE en la propuesta publicada, que se traduce por
  // `__lang`: un literal en español saldría tal cual en una propuesta en inglés.
  verEnGantt: { es: "Ver en Gantt", en: "Gantt view" },
  verEnLista: { es: "Ver en lista", en: "List view" },
  vistaDelPlan: { es: "Vista del plan", en: "Plan view" },
  semanaAbrev: { es: "S", en: "W" },
  // Las palabras con las que se REESCRIBE `duration` al arrastrar una barra del Gantt, para
  // que la lista diga lo mismo en el idioma del documento.
  semanaSingular: { es: "Semana", en: "Week" },
  semanaPlural: { es: "Semanas", en: "Weeks" },
  sinSemanas: { es: "sin semanas", en: "no weeks set" },
  avisoPlanChip: { es: "Puede ajustar el plan", en: "May adjust the plan" },
  avisoPlanLinea: {
    es: "Las semanas siguientes se confirman al cerrar esta etapa.",
    en: "The following weeks are confirmed once this stage closes.",
  },
  // Cards del template hubspot
  hubsIncluidos: { es: "Hubs incluidos", en: "Hubs included" },
  integracionesClave: { es: "Integraciones clave", en: "Key integrations" },
  casosDeUsoPrincipales: { es: "Casos de uso principales", en: "Main use cases" },
  usuariosAfectados: { es: "Usuarios afectados", en: "Affected users" },
  licenciasHubspot: { es: "Licencias HubSpot / año", en: "HubSpot licenses / year" },
  implementacionSmarteam: { es: "Implementación Smarteam", en: "Smarteam implementation" },
  credencial: { es: "Credencial", en: "Credential" },
  experiencia: { es: "Experiencia", en: "Experience" },
  referenciaSectorial: { es: "Referencia sectorial", en: "Industry reference" },
  // Pie de la tarjeta de insignias. El DETALLE (los nombres de los programas de HubSpot) no
  // pasa por acá: son nombres propios y traducirlos inventaría credenciales que no existen.
  // Ver lib/landing/partner-band.ts.
  insigniasFirma: { es: "Top Partner + acreditaciones", en: "Top Partner + accreditations" },
  // ── Barra de aprobación (components/external/PropuestaAprobacion.tsx) ────────
  // El cliente aprueba desde la propia propuesta, así que estos rótulos son de las
  // pocas cadenas del documento con las que INTERACTÚA: si salen en el idioma
  // equivocado se lee como un formulario ajeno pegado al final.
  aprobarTitulo: { es: "¿Avanzamos con esta propuesta?", en: "Ready to move forward?" },
  aprobarBajada: {
    es: "Déjanos tu correo y queda registrada tu aprobación. No hace falta crear ninguna cuenta.",
    en: "Leave your email and your approval is recorded. No account needed.",
  },
  aprobarCorreo: { es: "Tu correo", en: "Your email" },
  aprobarNombre: { es: "Tu nombre (opcional)", en: "Your name (optional)" },
  aprobarBoton: { es: "Aprobar propuesta", en: "Approve proposal" },
  aprobarEnviando: { es: "Registrando…", en: "Recording…" },
  aprobarListoTitulo: { es: "Propuesta aprobada", en: "Proposal approved" },
  aprobarListoDetalle: { es: "Aprobada el", en: "Approved on" },
  aprobarListoPor: { es: "por", en: "by" },
  aprobarListoPie: {
    es: "Tu equipo de Smarteam ya lo ve. Se pondrán en contacto para los próximos pasos.",
    en: "Your Smarteam contact can already see it and will reach out with next steps.",
  },
  aprobarCorreoInvalido: { es: "Revisa el correo, no parece válido.", en: "That email doesn't look valid." },
  aprobarFallo: {
    es: "No se pudo registrar la aprobación. Prueba de nuevo en unos segundos.",
    en: "We couldn't record the approval. Please try again in a few seconds.",
  },
  // La posición en la Escala de Rendimiento (`sections-escala.tsx`). Los NOMBRES de los niveles no
  // van acá: son dato del documento y el agente los escribe en el idioma pedido.
  escalaBase: { es: "Base operativa", en: "Operating base" },
  escalaProduccion: { es: "Producción", en: "Output" },
  escalaBrecha: { es: "La brecha", en: "The gap" },
  escalaMeta: { es: "Meta con este proyecto", en: "Target with this project" },
  escalaRemedicion: { es: "Cuándo se vuelve a medir", en: "When we measure again" },
  // Los módulos que eran HTML a mano (2026-10-18, components/landing/sections-modulos.tsx).
  modProyectos: { es: "proyectos", en: "projects" },
  modProyecto: { es: "proyecto", en: "project" },
  modCasosDeUso: { es: "casos de uso", en: "use cases" },
  modCasoDeUso: { es: "caso de uso", en: "use case" },
  modConQue: { es: "Con", en: "With" },
  modRecomendacion: { es: "Recomendación", en: "Recommendation" },
  modRecomendado: { es: "Recomendado", en: "Recommended" },
  modRecomendada: { es: "Recomendada", en: "Recommended" },
  modNecesidad: { es: "Necesidad", en: "Need" },
  modImpacto: { es: "Por qué importa", en: "Why it matters" },
  modIncluido: { es: "Incluido", en: "Included" },
  modNoIncluido: { es: "No incluido", en: "Not included" },
  modParcial: { es: "Parcial", en: "Partial" },
  modIncluye: { es: "Incluye", en: "Includes" },
  modPlazo: { es: "Plazo", en: "Timeframe" },
  modOpcion: { es: "Opción", en: "Option" },
  modFase: { es: "Fase", en: "Phase" },
} as const;

export type LandingStringKey = keyof typeof STRINGS;

export function t(lang: LandingLang, key: LandingStringKey): string {
  return STRINGS[key][lang];
}
