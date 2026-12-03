/**
 * components/landing/configs/planificacion.defs.ts
 *
 * Defs SERVER-SAFE del canvas "Planificación" — lo que va a quedar CONFIGURADO en HubSpot, armado
 * por fuera para que el cliente lo vea y lo apruebe antes de configurar (2026-10-02). Caroline la
 * presenta como la arquitectura de HubSpot; se llama «Planificación» para que el equipo piense en
 * estrategia y no solo en HubSpot.
 *
 * Secciones: portada · las acciones del diagnóstico en detalle · cómo van a funcionar los procesos (solo lo que se hará) · etapas del ciclo de
 * vida · arquitectura · propiedades por objeto · pipelines (leads, ventas, servicio) ·
 * automatizaciones · conversaciones (mensajería instantánea y agentes de IA) · rutinas de adopción y
 * despliegue por olas (hasta que exista el documento de Puesta en marcha) · aprobación. TODAS se
 * pueden ocultar, también la portada y la aprobación.
 *
 * 2026-10-25 — lo que pide el Brief de implementación (docs/planificacion-brief-plan.md): ficha del
 * proyecto, usuarios y permisos, por dónde entran los leads, formularios, cotizaciones e informes.
 * CURADAS: el agente no las escribe al generar (la corrida ya está en su tope de tokens).
 *
 * 2026-10-28 — «Las acciones, en detalle» (decisión 16 del roadmap, L4 etapa 2): el diagnóstico nuevo deja el enfoque
 * con tres o cuatro acciones de una línea, y acá se desarrolla cada una: qué se configura para cumplirla, su grupo, su
 * hub, si es quick win y si está dentro del alcance. Monta la MISMA tabla y el MISMO esquema que las acciones del
 * diagnóstico (`ejecucion_acciones`, ACCIONES_SCHEMA).
 *
 * Lo que salió: la política rectora (al Diagnóstico), la hoja de ruta (el orden vive en el Cronograma
 * y en las acciones del Diagnóstico) y las métricas de éxito (los OBJ del Diagnóstico). Quedan al
 * final como defs SOLO-LECTURA hasta que la planificación se regenera.
 *
 * Propiedades, pipelines y automatizaciones vinieron de Ejecución
 * (scripts/migrar-planificacion-practica.ts pasa el contenido que ya existía).
 *
 * Las rutinas y el despliegue por olas se mudaron al plan de adopción el 2026-10-30
 * (SECCIONES_MUDADAS_A_LA_ADOPCION); `plan_despliegue` sigue siendo condicional allá.
 */
import type { BCSectionDef } from "./business-case.defs";
import type { BcTemplateDef } from "./templates.defs";
import {
  ROI_SCHEMA,
  ROI_EMPTY,
  makeDiagramArchitectureDef,
  PROSA_SCHEMA,
  PROSA_EMPTY,
  PROSA_SCHEMA_DEL_CHAT,
} from "./shared-sections.defs";
import { PLANIFICACION_CIERRE_DEFAULT } from "@/lib/canvas/canvas-defs";
import { ACCIONES_SCHEMA } from "./diagnostico.defs";
import { heroTitleBrief } from "@/lib/landing/hero-title";
import { SECCIONES_DE_LA_PLANIFICACION_ESENCIAL } from "@/lib/entregables/registro";
import {
  fichaVacia,
  usuariosVacia,
  canalesVacia,
  formulariosVacia,
  cotizacionesVacia,
  informesVacia,
} from "@/lib/planificacion/brief";
import { BRIEF_IMPORTADO_KEY, BRIEF_IMPORTADO_VACIO, briefImportadoVacio } from "@/lib/planificacion/brief-importado";
import { ETAPAS_DE_HUBSPOT } from "@/lib/planificacion/secciones";

const str = { type: "string" } as const;
const strArray = { type: "array", items: { type: "string" } } as const;
const asSchema = (s: unknown) => s as unknown as Record<string, unknown>;
function arrayOf(props: Record<string, unknown>, required: string[]) {
  return { type: "array", items: { type: "object", properties: props, required } } as const;
}

/* ⭐ Las CINCO copias de este esquema se consolidaron en `shared-sections.defs.ts` el
   2026-08-23. El trinquete «un renderer, un contrato de datos» probó que eran idénticas; una sola
   constante hace que no puedan volver a divergir. `schemaDelChat` le suma `subhead`, que el chat
   escribe y el agente no: ver `PROSA_SCHEMA_DEL_CHAT`. */
const proseSchema = PROSA_SCHEMA;
const proseEmpty = PROSA_EMPTY;

/* El ORIGEN de cada cosa que se configura (lib/planificacion/origen.ts). Va en la guía de cada sección
   con la misma letra: si cambia, cambia acá. */
const ORIGEN_BRIEF =
  "`origen` = 'acordado' SOLO si una reunión con el cliente lo respalda (nómbrala en `fuente`: 'Sesión Ventas 3'); 'propuesta' si es diseño de Smarteam; 'supuesto' si das por hecho algo del cliente que nadie dijo. " +
  "Lo que solo dice una nota interna o el handoff NO es 'acordado': es 'propuesta' o 'supuesto'.";

/* ── Lo que vino del Brief de implementación (2026-10-25, docs/planificacion-brief-plan.md) ───────────────
   Curadas: el agente NO las escribe en la corrida principal (ya está en el tope de tokens), así que
   regenerar no las toca. Las llenan el CSE, el cliente o una plantilla. Su esquema existe para el chat
   y lleva los `id`, así una edición del chat no le cambia la identidad a nadie. */
/* ⚠ En cada lista, el `id` va AL FINAL del esquema: el chat nombra un ítem por su primer campo de texto con contenido, y
   con el `id` primero la línea que se aprueba decía «en «pmvo8d3b01», Correo pasa a…» (2026-10-25, la revisión; la misma
   trampa del kickoff el 2026-08-23). */
const MANUAL_BRIEF = "Sección curada: la llenan el equipo o el cliente; el agente no la escribe al generar.";

const PERMISOS_DE_OBJETO = { type: "object", properties: { ver: str, editar: str, eliminar: str } } as const;

/* 2026-10-29 (pregunta 32 del roadmap) — el Brief de implementación que el equipo YA llenó, traído de la hoja de Google
   tal cual, pestaña por pestaña (lib/planificacion/brief-importado.ts). SOLO INTERNA: nunca va al cliente ni al PDF, no
   lleva ojo y arranca abierta. La IA no la escribe: la lee como fuente al generar. */
const BRIEF_IMPORTADO_DEF: BCSectionDef = {
  key: BRIEF_IMPORTADO_KEY,
  label: "El Brief de implementación (la hoja)",
  eyebrow: "Lo que el equipo llenó en el Brief · solo lo ve el equipo",
  theme: "soft",
  sectionType: "brief_importado",
  agentGenerated: false,
  soloInterna: true,
  vacia: briefImportadoVacio,
  empty: { ...BRIEF_IMPORTADO_VACIO },
  agentHint: "",
  brief: "Sección curada y solo interna: la hoja del Brief de implementación de este cliente, traída de Google Sheets. La IA no la escribe.",
  schema: { type: "object", properties: {} },
};

const FICHA_PROYECTO_DEF: BCSectionDef = {
  key: "ficha_proyecto",
  label: "Ficha del proyecto",
  eyebrow: "Hubs, sesiones y quiénes participan",
  theme: "soft",
  sectionType: "ficha_proyecto",
  agentGenerated: false,
  vacia: fichaVacia,
  empty: { intro: "", hubs: [], participantes: [], alcance: "", consideraciones: "" },
  agentHint: "",
  brief: MANUAL_BRIEF + " Los hubs con su edición y cuántas sesiones de set up y de capacitación lleva cada uno; quiénes participan de Smarteam, de HubSpot y del cliente; el alcance y lo que hay que tener en cuenta.",
  schema: {
    type: "object",
    properties: {
      intro: str,
      hubs: arrayOf({ hub: str, incluido: str, edicion: str, sesionesSetup: str, sesionesCapacitacion: str }, ["hub"]),
      participantes: arrayOf({ nombre: str, cargo: str, correo: str, telefono: str, lado: str, principal: str, id: str }, ["nombre"]),
      alcance: str,
      consideraciones: str,
    },
  },
};

const USUARIOS_PERMISOS_DEF: BCSectionDef = {
  key: "usuarios_permisos",
  label: "Usuarios y permisos",
  eyebrow: "Quién entra y qué puede hacer",
  theme: "light",
  sectionType: "usuarios_permisos",
  agentGenerated: false,
  vacia: usuariosVacia,
  empty: { intro: "", equipos: [], usuarios: [] },
  agentHint: "",
  brief:
    MANUAL_BRIEF +
    " Los equipos con su conjunto de permisos (contactos, empresas, negocios y tickets × ver, editar y eliminar; cada uno nada | propios | equipo | todo, y editar nunca más amplio que ver ni eliminar más que editar) y los usuarios que trabajarán en HubSpot con su equipo (por `equipoId`), su licencia, y si son superadministradores o champions. Nunca inventes personas.",
  schema: {
    type: "object",
    properties: {
      intro: str,
      equipos: arrayOf(
        {
          nombre: str, tipo: str, tablaDeUsuarios: str, exportar: str,
          permisos: { type: "object", properties: { contactos: PERMISOS_DE_OBJETO, empresas: PERMISOS_DE_OBJETO, negocios: PERMISOS_DE_OBJETO, tickets: PERMISOS_DE_OBJETO } },
          id: str,
        },
        ["nombre"],
      ),
      usuarios: arrayOf(
        { nombre: str, apellido: str, correo: str, cargo: str, equipoId: str, licencia: str, superAdmin: str, champion: str, id: str },
        ["nombre"],
      ),
    },
  },
};

const CANALES_ENTRADA_DEF: BCSectionDef = {
  key: "canales_entrada",
  label: "Por dónde entran tus leads",
  eyebrow: "Canales y quién los atiende",
  theme: "light",
  sectionType: "canales_entrada",
  agentGenerated: false,
  vacia: canalesVacia,
  empty: { intro: "", canales: [] },
  agentHint: "",
  brief: MANUAL_BRIEF + " Un canal por fila (llamada, formulario del sitio, WhatsApp…): quién lo atiende, cómo se atiende paso a paso y cómo pasa a otra área.",
  schema: {
    type: "object",
    properties: { intro: str, canales: arrayOf({ canal: str, responsable: str, atencion: str, pasaA: str, origen: str, id: str }, ["canal"]) },
  },
};

const FORMULARIOS_DEF: BCSectionDef = {
  key: "formularios",
  label: "Formularios",
  eyebrow: "Lo que pide cada uno",
  theme: "light",
  sectionType: "formularios",
  agentGenerated: false,
  vacia: formulariosVacia,
  empty: { intro: "", items: [] },
  agentHint: "",
  brief: MANUAL_BRIEF + " Un formulario por tarjeta: dónde vive, sus campos (cada uno apunta a una fila de la tabla de propiedades por `propiedadId`) y qué pasa al enviarlo.",
  schema: {
    type: "object",
    properties: {
      intro: str,
      items: arrayOf(
        { nombre: str, objeto: str, donde: str, alEnviar: str, origen: str, campos: arrayOf({ etiqueta: str, obligatorio: str, propiedadId: str }, ["etiqueta"]), id: str },
        ["nombre"],
      ),
    },
  },
};

const COTIZACIONES_DEF: BCSectionDef = {
  key: "cotizaciones",
  label: "Cotizaciones",
  eyebrow: "Cómo se arma cada una",
  theme: "soft",
  sectionType: "cotizaciones",
  agentGenerated: false,
  vacia: cotizacionesVacia,
  empty: { intro: "", propiedades: "", formato: "", ajustes: "", origen: "" },
  agentHint: "",
  brief: MANUAL_BRIEF + " Solo si el alcance trae cotizaciones: qué propiedades lleva, el formato y los ajustes.",
  schema: { type: "object", properties: { intro: str, propiedades: str, formato: str, ajustes: str, origen: str } },
};

const INFORMES_DEF: BCSectionDef = {
  key: "informes",
  label: "Informes y paneles",
  eyebrow: "Lo que se va a medir",
  theme: "light",
  sectionType: "informes",
  agentGenerated: false,
  vacia: informesVacia,
  empty: { intro: "", items: [] },
  agentHint: "",
  brief: MANUAL_BRIEF + " Un indicador por fila: qué mide, cada cuánto, de qué área, y el objetivo del diagnóstico que mide (OBJ-01…).",
  schema: {
    type: "object",
    properties: { intro: str, items: arrayOf({ nombre: str, mide: str, frecuencia: str, area: str, objetivo: str, origen: str, id: str }, ["nombre"]) },
  },
};

/** La sección que desarrolla las acciones del diagnóstico (2026-10-28, decisión 16). */
export const ACCIONES_EN_DETALLE_KEY = "acciones_en_detalle";

/** Las rutinas que hacen que el CRM se use. Viven en el plan de adopción desde el 2026-10-30. */
export const RUTINAS_ADOPCION_DEF: BCSectionDef = {
  key: "rutinas_adopcion",
  label: "Rutinas de adopción",
  eyebrow: "Quién, con qué cadencia",
  theme: "soft",
  sectionType: "kickoff_prose",
  agentGenerated: true,
  empty: proseEmpty,
  agentHint: "Una rutina por item: quién + cadencia + qué mira. La modalidad (directa/pilotos) se declara en la intro.",
  brief:
    "Las rutinas que hacen que el CRM se USE — sin esto, la configuración es un mueble. `intro`: 1 frase que declara la modalidad de adopción del plan (directa o por pilotos) y por qué. " +
    "`items` (3-6): `title` = la rutina ('Revisión semanal de pipeline'); `detail` = UNA línea con QUIÉN la hace + CADENCIA + QUÉ mira ('Gerente comercial, lunes: negocios sin actividad hace 7 días y etapas estancadas'). " +
    "Rutinas para los roles que el proyecto involucra — no inventes cargos que la fuente no menciona.",
  schema: asSchema(proseSchema),
  schemaDelChat: asSchema(PROSA_SCHEMA_DEL_CHAT),
};

/** Las olas del despliegue, si la adopción es por pilotos. Viven en el plan de adopción desde el 2026-10-30. */
export const PLAN_DESPLIEGUE_DEF: BCSectionDef = {
  key: "plan_despliegue",
  label: "Plan de despliegue por olas",
  eyebrow: "Piloto escalonado",
  theme: "light",
  sectionType: "kickoff_prose",
  agentGenerated: true,
  empty: proseEmpty,
  agentHint: "SOLO si la adopción es por pilotos. Adopción directa → déjala VACÍA (vacía = no se muestra).",
  brief:
    "SOLO para adopción POR PILOTOS (equipos grandes). Si la modalidad es DIRECTA, deja `items` VACÍO — una sección vacía no se muestra, y eso es lo correcto. " +
    "`intro`: el criterio de la ola inicial. `items`: una OLA por item — `title` = 'Ola 1 — Equipo comercial de CR'; `detail` = UNA línea con quiénes entran + qué módulos usan + el indicador de éxito para pasar a la siguiente ola ('5 vendedores, pipeline + tareas; pasan cuando el 80% registra su actividad sin recordatorios').",
  schema: asSchema(proseSchema),
  schemaDelChat: asSchema(PROSA_SCHEMA_DEL_CHAT),
};

export const PLANIFICACION_SECTION_DEFS: BCSectionDef[] = [
  {
    key: "planificacion",
    label: "Plan de implementación",
    eyebrow: "Planificación",
    theme: "dark",
    backdrop: true,
    selfTitled: true,
    pinned: true,
    // Se puede OCULTAR (2026-10-02): todas las secciones de la Planificación tienen el ojo.
    sectionType: "planificacion_hero",
    agentGenerated: true,
    empty: { titulo: "", headline: "", subhead: "", tags: [] },
    agentHint: "Qué va a quedar configurado en HubSpot + la decisión de arquitectura clave.",
    brief:
      heroTitleBrief("Plan de implementación") +
      "Portada del plan. `headline`: QUÉ va a quedar configurado en HubSpot, en una línea de negocio ('Un portal que centraliza leads, admisión y tickets para los cinco proyectos'). " +
      "`subhead`: 1-2 frases con la decisión de arquitectura más importante y qué muestra el documento (procesos, etapas, propiedades, pipelines, automatizaciones, conversaciones). " +
      "`tags`: 2-5 chips con los hubs o frentes ('Sales Hub', 'Service Hub', 'Multi-proyecto').",
    schema: { type: "object", properties: { titulo: str, headline: str, subhead: str, tags: strArray }, required: ["headline"] },
    /* ⭐ `eyebrow` SOLO acá y no en el esquema del agente: es el rótulo chico de arriba, lo
       cura una persona y `preserveNonSchemaKeys` lo acarrea entre regeneraciones. Hasta el
       2026-08-23 esta portada no tenía NINGUNA forma de cambiarlo: es `selfTitled`, así que
       `seccion.rotular` se rechaza —escribiría en una columna que nadie lee— y el renderer lo
       pintaba como texto pelado. Las dos puertas cerradas a la vez. */
    schemaDelChat: { type: "object", properties: { titulo: str, headline: str, subhead: str, tags: strArray, eyebrow: str } },
  },
  {
    /* 2026-10-28 (decisión 16, L4 etapa 2): el detalle que el diagnóstico dejó de escribir. Una fila por acción del
       diagnóstico, con su mismo código: el hilo AC → F → OBJ sigue siendo uno solo. Medido ese día en producción, la
       corrida completa usa a lo sumo ~13.700 de sus 21.000 tokens de salida: tres o cuatro filas entran. */
    key: ACCIONES_EN_DETALLE_KEY,
    label: "Las acciones, en detalle",
    eyebrow: "Cómo lo vamos a hacer",
    theme: "light",
    sectionType: "ejecucion_acciones",
    agentGenerated: true,
    avisoDelChat:
      "cada fila desarrolla una acción (AC) del diagnóstico: los códigos AC, F y OBJ son los del diagnóstico — no inventes ni renumeres; " +
      "`detalle` dice qué se configura en este plan para cumplirla.",
    empty: { intro: "", acciones: [] },
    agentHint: "Una fila por cada acción AC del diagnóstico: qué se configura para cumplirla, su grupo, hub, quick win y alcance.",
    brief:
      "Las acciones del diagnóstico (AC-01…), desarrolladas: UNA fila por cada acción del diagnóstico, en su orden y con su MISMO código. " +
      "`id`, `accion`, `ataca` y `mueve` = los del diagnóstico, tal cual; `detalle` = 1-2 líneas con lo que se configura en este plan para cumplirla, nombrando las piezas de las secciones de abajo ('Pipeline de leads por proyecto, formularios nativos con la campaña y la automatización que asigna al asesor'); " +
      "`grupo` = UNO de: Planeación · Configuración · Integración · Reportería · Adopción; `hub` = el hub o herramienta ('Sales Hub', 'Smart CRM', 'Breeze'); " +
      "`quickWin` = 'si' si da resultado en semanas, si no 'no'; `alcance` = 'dentro' si lo contratado la cubre, 'fuera' si no (una acción fuera de alcance se lista igual: es la conversación de la siguiente etapa). " +
      "Sin diagnóstico, o sin acciones en él, deja `acciones` VACÍO: no inventes acciones ni códigos. `intro`: vacío.",
    schema: ACCIONES_SCHEMA,
  },
  BRIEF_IMPORTADO_DEF,
  FICHA_PROYECTO_DEF,
  USUARIOS_PERMISOS_DEF,
  {
    /* 2026-10-02 — SOLO lo que se hará. El «hoy / cómo será» se partió: cómo operan hoy vive en el
       Diagnóstico («Cómo operas hoy»), y acá queda cómo van a funcionar, paso a paso. Misma key:
       lo ya generado se lee con `adoptarProcesos` (el párrafo «cómo será» se muestra hasta regenerar). */
    key: "definicion_procesos",
    label: "Cómo van a funcionar tus procesos",
    eyebrow: "Lo que se hará",
    theme: "light",
    sectionType: "procesos_futuro",
    agentGenerated: true,
    empty: { intro: "", procesos: [] },
    agentHint: "Por proceso: titular de cómo va a funcionar + 3-6 pasos en orden, cada uno con su origen.",
    brief:
      "Cómo van a funcionar en HubSpot los procesos que el proyecto toca — SOLO lo que se hará: NO describas cómo operan hoy (eso está en el Diagnóstico). " +
      "`procesos`: uno por proceso — `nombre` en lenguaje del cliente ('Captación y calificación de leads'); `resumen` = titular de media línea con cómo va a funcionar ('Todo lead entra a HubSpot y llega solo al proyecto correcto'); `fuente` = las reuniones que lo respaldan; " +
      "`pasos` (3-6, en orden): `paso` = qué pasa, en una línea ('El nombre del formulario lo asigna al proyecto'); `detalle` = opcional, una línea; " + ORIGEN_BRIEF + " " +
      "Parte de los procesos que el cliente describió (sus mapas y las reuniones): si un proceso no se habló, no lo inventes.",
    schema: {
      type: "object",
      properties: {
        intro: str,
        procesos: arrayOf(
          { nombre: str, resumen: str, fuente: str, pasos: arrayOf({ paso: str, detalle: str, origen: str }, ["paso"]) },
          ["nombre"],
        ),
      },
      required: ["procesos"],
    },
  },
  {
    /* 2026-11-12 (Elías, la planificación de marketing de Cemaco): SIEMPRE las 7 etapas de HubSpot, en su orden. El
       agente no crea, renombra ni quita etapas: lo propio del cliente es la condición para entrar a una, o un estado del
       lead. Lo hace cumplir `normalizarCicloDeVida` (lib/planificacion/secciones.ts) al guardar lo generado. */
    key: "ciclo_vida_crm",
    label: "Etapas del ciclo de vida",
    eyebrow: "Del lead al cliente",
    theme: "soft",
    sectionType: "ciclo_vida_tabla",
    agentGenerated: true,
    empty: { intro: "", etapas: [] },
    agentHint: "Las 7 etapas de HubSpot, siempre: cuáles se usan según cómo vende el cliente, cuándo entra un contacto a cada una y quién la mueve.",
    brief:
      "Las etapas del ciclo de vida del CRM del cliente. Son SIEMPRE las 7 etapas por defecto de HubSpot, exactamente estas, en este orden y con este nombre: " +
      ETAPAS_DE_HUBSPOT.map((e) => `'${e.etapa}'`).join(" → ") + ". " +
      "NUNCA crees, renombres ni quites etapas, aunque el portal o las reuniones usen otros nombres. Lo propio del cliente ('contacto base', 'depurado', 'cliente activo') NO es una etapa: " +
      "si dice cuándo alguien llega a una etapa, va en el `entraCuando` de esa etapa ('Compró en los últimos 12 meses (lo que llaman «cliente activo»)'); si es un estado de trabajo del lead (en contacto, depurado, descartado), va en `estadosLead`. " +
      "`intro`: una frase con de dónde parte ('Tu portal arranca desde cero' o 'Hoy tu portal usa otras etapas: las acomodamos en las de HubSpot'). " +
      "`etapas`: las 7, SIEMPRE las 7 — `etapa` = el nombre de arriba, tal cual; `seUsa` = 'si' o 'no' (abajo); `entraCuando` = UNA línea con el criterio de entrada para ESTE cliente; `laMueve` = quién o qué la mueve. " +
      "PRIMERO DECIDE CÓMO VENDE EL CLIENTE, con las fuentes: " +
      "(a) CON VENDEDORES QUE TRABAJAN EN EL CRM Y NEGOCIOS (vende a empresas, cotiza, tiene un ciclo de venta): se usan las 7. Los equipos: si Marketing genera el contacto (un formulario, una campaña, un evento), entra como MQL; pasa a SQL cuando una persona de Ventas lo acepta — es una validación humana: quien recibe el MQL lo cambia a SQL para decir que lo acepta; si Ventas lo genera o lo valida directamente, entra como SQL. " +
      "(b) VENTA DIRECTA SIN VENDEDORES NI NEGOCIOS EN EL CRM (retail, e-commerce, tiendas: el asesor no trabaja en el CRM y la compra llega como factura u orden): MQL, SQL y Oportunidad llevan `seUsa` = 'no', con `entraCuando` = por qué no se usa en una línea ('Los asesores de tienda no trabajan en el CRM y no hay negocios') y `laMueve` vacío; Cliente entra con la primera compra o factura ('Se sincroniza su primera factura del ERP'). Suscriptor, Lead y Promotor se usan si las fuentes los respaldan. " +
      "Si las fuentes no dejan claro cuál es, usa (a) y marca la duda con ⚠️ Por validar en la `intro`. Una etapa con `seUsa` = 'no' igual va en la lista: HubSpot la tiene y el cliente debe ver que se decidió no usarla. " +
      "Los segmentos del cliente ('cliente de alto valor', 'cliente segmentado') no son etapas: van al `entraCuando` de la etapa donde ocurren o se dejan para las listas. " +
      ORIGEN_BRIEF + " " +
      "`estadosLead`: los estados de trabajo del lead que el cliente usa (`estado`, `significa` en una línea, `origen`), solo si se hablaron; si no, vacío.",
    schema: {
      type: "object",
      properties: {
        intro: str,
        etapas: arrayOf({ etapa: str, seUsa: str, entraCuando: str, laMueve: str, origen: str }, ["etapa"]),
        estadosLead: arrayOf({ estado: str, significa: str, origen: str }, ["estado"]),
      },
      required: ["etapas"],
    },
  },
  CANALES_ENTRADA_DEF,
  makeDiagramArchitectureDef({
    key: "arquitectura_solucion",
    label: "Arquitectura de la solución",
    eyebrow: "Sistemas y conexiones",
    agentGenerated: true,
  }),
  {
    /* 2026-10-02 — vino de Ejecución («Arquitectura de propiedades»). Forma nueva pensada para las
       plantillas de Excel de Caroline: lib/planificacion/propiedades.ts. `id`, `autor` y `extra` van
       FUERA del esquema: el agente no los escribe, y el runner conserva las filas de una persona. */
    key: "propiedades",
    label: "Propiedades por objeto",
    eyebrow: "Lo que guarda cada objeto",
    theme: "soft",
    sectionType: "propiedades_objeto",
    agentGenerated: true,
    empty: { intro: "", filas: [] },
    agentHint: "Una fila por propiedad a crear o ajustar, agrupadas por objeto. Nombre interno con `⚠️ Por validar` si no está decidido.",
    brief:
      "Las PROPIEDADES que se crean o se ajustan en HubSpot, por objeto. `intro`: 1 frase opcional. `filas`: una por propiedad, agrupadas por objeto (todas las de Contacto juntas, después Empresa, Lead, Negocio, Ticket, objetos personalizados). Por fila: " +
      "`objeto` = Contacto | Empresa | Lead | Negocio | Ticket | el objeto personalizado; `grupo` = el grupo de propiedades en HubSpot si se habló, si no vacío; `etiqueta` = el nombre que ve el usuario ('Tipo de programa'); " +
      "`campo` = el nombre interno propuesto entre backticks si está decidido; si no, `⚠️ Por validar` — NUNCA inventes nombres internos del portal del cliente; " +
      "`tipo` = UNO de: texto | texto_largo | numero | moneda | fecha | fecha_hora | desplegable | opcion_unica | casillas | casilla | telefono | archivo | usuario | calculo; " +
      "`opciones` = las opciones de un desplegable o de casillas separadas por ' · ' (si no se definieron, `⚠️ Por definir`); `obligatoria` = 'si' si sin ella el proceso no camina, si no 'no'; " +
      "`estado` = nueva | existente | ajustar | hubspot (las que ya trae HubSpot, como el correo o la etapa del ciclo de vida, cuando un formulario o un pipeline las pide); `uso` = para qué existe, en 1 línea sin jerga; " + ORIGEN_BRIEF + " " +
      "Las propiedades de una INTEGRACIÓN ya están en el requerimiento técnico: no las repitas acá.",
    schema: {
      type: "object",
      properties: {
        intro: str,
        filas: arrayOf(
          {
            objeto: str, grupo: str, etiqueta: str, campo: str, tipo: str, opciones: str,
            obligatoria: str, estado: str, uso: str, origen: str, fuente: str,
          },
          ["objeto", "etiqueta"],
        ),
      },
      required: ["filas"],
    },
  },
  FORMULARIOS_DEF,
  {
    /* 2026-10-02 — vino de Ejecución («Pipelines y objetos», que era texto). Ahora con etapas de verdad,
       que se ven de izquierda a derecha. Lo que vino de Ejecución se lee con `adoptarPipelines`. */
    key: "pipelines",
    label: "Tus pipelines",
    eyebrow: "Leads, negocios y servicio",
    theme: "light",
    sectionType: "pipelines_horizontal",
    agentGenerated: true,
    empty: { intro: "", pipelines: [] },
    agentHint: "Un pipeline por proceso: el de leads (la precalificación, con las 5 etapas de HubSpot) separado del de negocios (desde la primera oportunidad real), y servicio si aplica.",
    brief:
      "Los PIPELINES que van a quedar en HubSpot, en este orden: leads, ventas, servicio (y otros si el alcance los trae). `pipelines`: uno por pipeline — " +
      "`tipo` = UNO de: leads | ventas | servicio | otro; `nombre` = el pipeline ('Admisión de posgrados'); `objeto` = el objeto de HubSpot y una aclaración corta ('Negocio · requisitos de admisión'); `nota` = opcional, una línea (si hay pipelines hermanos, nómbralos acá: 'También: Educación continua y Laboratorio'); " + ORIGEN_BRIEF + " " +
      "`etapas` (en orden, de izquierda a derecha): `etapa` = su nombre; `entraCuando` = UNA línea; `requisitos` = las propiedades que tienen que estar completas para avanzar, separadas por comas (vacío si no hay); `cierre` = 'ganado' o 'perdido' si la etapa cierra el pipeline, si no vacío; `automatizacion` = opcional, una línea con lo que pasa solo al entrar a la etapa ('Pide la razón de pérdida'); `origen` como arriba. " +
      "Las etapas salen de los procesos y de las reuniones: no inventes etapas que nadie justificó. Solo los pipelines que el alcance incluye. " +
      "LEADS Y NEGOCIOS VAN SEPARADOS, SIEMPRE (2026-12-03): la precalificación (prospecto identificado, primer contacto, intentar contactar, calificar) NO va en un pipeline de negocios. " +
      "Si el cliente precalifica antes de abrir una oportunidad, escribe un pipeline `tipo: 'leads'` (objeto Lead) con las 5 etapas que HubSpot trae por defecto, en este orden y con estos nombres: Nuevo · Intentando contactar · Conectado · Calificado (`cierre: 'ganado'`: al marcarlo se crea el negocio; eso lo muestra el documento, no lo escribas en su `automatizacion`) · Descalificado (`cierre: 'perdido'`); lo propio del cliente va en el `entraCuando` de la etapa que corresponde, no como etapa nueva. " +
      "El pipeline de negocios (`tipo: 'ventas'`, objeto Negocio) EMPIEZA cuando ya hay una oportunidad real (una reunión agendada, un diagnóstico, una cotización), nunca en «Prospecto» o «Primer contacto». " +
      "Una venta directa sin vendedores en el CRM (retail, e-commerce) no lleva pipeline de leads.",
    schema: {
      type: "object",
      properties: {
        intro: str,
        pipelines: arrayOf(
          {
            tipo: str, nombre: str, objeto: str, nota: str, origen: str,
            etapas: arrayOf({ etapa: str, entraCuando: str, requisitos: str, cierre: str, automatizacion: str, origen: str }, ["etapa"]),
          },
          ["tipo", "nombre"],
        ),
      },
      required: ["pipelines"],
    },
  },
  {
    /* 2026-10-02 — «Automatizaciones» (no «Workflows», decisión de Elías). Absorbe los «Procesos de
       marketing» de Ejecución: un nurturing o un scoring también son automatizaciones. */
    key: "automatizaciones",
    label: "Automatizaciones",
    eyebrow: "Lo que pasa solo",
    theme: "soft",
    sectionType: "automatizaciones",
    agentGenerated: true,
    empty: { intro: "", items: [] },
    agentHint: "Una por automatización: dónde (objeto · hub), cuándo se dispara, qué hace, qué resuelve, qué falta definir.",
    brief:
      "Las AUTOMATIZACIONES que se van a construir (workflows, secuencias, asignaciones, scoring, nurturing). `items`: una por automatización — " +
      "`nombre` = qué hace en 3-6 palabras ('Asignar el lead a su proyecto'); `donde` = objeto · hub ('Contacto · Marketing Hub'); `cuando` = qué la dispara; `hace` = qué hace, en una línea; `resuelve` = qué problema del cliente resuelve; " +
      "`falta` = lo que todavía no está definido ('Cada cuánto y cuántas veces'), vacío si nada; " +
      "SOLO si se bifurca: `condicion` = la condición ('Contacto con propietario asignado'), `siCumple` y `noCumple` = qué pasa en cada rama; `vista` = la vista o el filtro que deja armado, si se habló; si no, vacíos; " + ORIGEN_BRIEF + " " +
      "Solo las que el alcance incluye y las reuniones o los procesos justifican.",
    schema: {
      type: "object",
      properties: {
        intro: str,
        items: arrayOf(
          { nombre: str, donde: str, cuando: str, hace: str, resuelve: str, falta: str, condicion: str, siCumple: str, noCumple: str, considerar: str, vista: str, origen: str, fuente: str },
          ["nombre"],
        ),
      },
      required: ["items"],
    },
  },
  {
    /* 2026-10-02 — «Conversaciones» (no «Chatbots», decisión de Elías): la mensajería instantánea que
       entra a la bandeja de HubSpot y quién responde en cada canal, incluidos los agentes de IA para
       WhatsApp. */
    key: "conversaciones",
    label: "Conversaciones",
    eyebrow: "Mensajería instantánea y agentes de IA",
    theme: "light",
    sectionType: "conversaciones",
    agentGenerated: true,
    empty: { intro: "", items: [] },
    agentHint: "Un canal o agente por item: canal, quién responde (persona, chatbot, agente de IA), a quién pasa, qué registra.",
    brief:
      "Los canales de MENSAJERÍA INSTANTÁNEA que entran a la bandeja de conversaciones de HubSpot (WhatsApp, chat del sitio, Messenger, Instagram) y quién responde en cada uno. `intro`: 1 frase opcional. `items`: uno por canal o por agente — " +
      "`nombre` = 'WhatsApp en la bandeja de HubSpot' o 'Agente de IA en WhatsApp'; `canal` = canal · hub ('WhatsApp Business · Service Hub'); `responde` = UNO de: persona | chatbot | agente_ia; " +
      "`paraQue` = para qué sirve; `pasaA` = a quién pasa la conversación y cuándo; `registra` = qué crea o actualiza en HubSpot; `falta` = lo que no está definido (paquete, horario, preguntas frecuentes), vacío si nada; `atienden` = quiénes responden cuando pasa a una persona, si se habló; `guion` = SOLO para un chatbot o un agente con guion acordado: el saludo y los pasos, en orden; " + ORIGEN_BRIEF + " " +
      "Si el alcance no incluye mensajería, deja `items` vacío: la sección no se muestra.",
    schema: {
      type: "object",
      properties: {
        intro: str,
        items: arrayOf(
          { nombre: str, canal: str, responde: str, paraQue: str, pasaA: str, registra: str, falta: str, atienden: str, guion: strArray, origen: str, fuente: str },
          ["nombre"],
        ),
      },
      required: ["items"],
    },
  },
  COTIZACIONES_DEF,
  INFORMES_DEF,
  // Se mudaron al plan de adopción (ver SECCIONES_MUDADAS_A_LA_ADOPCION): acá las sigue leyendo la planificación vieja.
  { ...RUTINAS_ADOPCION_DEF, agentGenerated: false },
  { ...PLAN_DESPLIEGUE_DEF, agentGenerated: false },
  {
    key: "cierre",
    label: "Aprobación",
    eyebrow: "Aprobación",
    theme: "dark",
    selfTitled: true,
    pinned: true,
    // Se puede OCULTAR (2026-10-02), como todas las de la Planificación.
    ctxDriven: true,
    sectionType: "planificacion_cta",
    agentGenerated: false, // CURADA: la escribe el equipo
    empty: PLANIFICACION_CIERRE_DEFAULT,
    agentHint: "",
    brief:
      "Cierre curado: el plan se aprueba con el cliente antes de configurar HubSpot. Botón opcional a la sesión de aprobación o al documento firmado.",
    schema: {
      type: "object",
      properties: { eyebrow: str, headline: str, subhead: str, buttonLabel: str, buttonUrl: str, buttonTarget: str },
    },
  },

  /* ── SOLO-LECTURA: lo que salió de la Planificación ──────────────────────────────────────────────
     Una planificación vieja las sigue mostrando igual hasta regenerarse; al regenerar, el runner las
     OCULTA (sin borrar). No están en el canon del canvas: uno nuevo no las crea. */
  {
    /* La política rectora vivió acá del 28-sep al 2-oct y volvió al DIAGNÓSTICO (la parte teórica). */
    key: "politica_rectora",
    // «Enfoque de la solución» desde el 2026-10-23, como en el diagnóstico (la key no cambia).
    label: "Enfoque de la solución",
    eyebrow: "En qué nos enfocamos y para qué",
    theme: "dark",
    sectionType: "kickoff_prose",
    agentGenerated: false,
    empty: proseEmpty,
    agentHint: "",
    brief: "Sección legacy. El enfoque de la solución vive ahora en el diagnóstico, al lado del desafío principal.",
    schema: asSchema(proseSchema),
    schemaDelChat: asSchema(PROSA_SCHEMA_DEL_CHAT),
  },
  {
    /* 2026-10-02 — se retira: el orden del trabajo ya está en el Cronograma y en las acciones del
       Diagnóstico. La Planificación quedó en lo que se configura. */
    key: "roadmap",
    label: "Hoja de ruta",
    eyebrow: "En qué orden",
    theme: "light",
    sectionType: "kickoff_prose",
    agentGenerated: false,
    empty: proseEmpty,
    agentHint: "",
    brief: "Sección legacy. El orden del trabajo vive en el Cronograma y en las acciones del Diagnóstico.",
    schema: asSchema(proseSchema),
    schemaDelChat: asSchema(PROSA_SCHEMA_DEL_CHAT),
  },
  {
    /* 2026-10-02 — se retira: los objetivos medibles son los OBJ del Diagnóstico. */
    key: "metricas_exito",
    label: "Métricas de éxito",
    eyebrow: "Cómo sabremos que funcionó",
    theme: "dark",
    sectionType: "roi",
    agentGenerated: false,
    empty: ROI_EMPTY,
    agentHint: "",
    brief: "Sección legacy. Los objetivos medibles viven en el Diagnóstico (OBJ).",
    schema: asSchema(ROI_SCHEMA),
  },
];

/**
 * Lo que salió de Planificación y sigue como def SOLO-LECTURA (las planificaciones viejas se ven igual
 * hasta regenerarse; ahí el runner las oculta). No está en el canon del canvas: uno nuevo no la crea.
 */
export const SECCIONES_RETIRADAS_DE_PLANIFICACION = ["politica_rectora", "roadmap", "metricas_exito"] as const;

/**
 * Lo que se mudó al plan de adopción (Elías, 2026-10-30). Ya no está en el canon: una planificación nueva no lo trae y la IA
 * no lo escribe. A diferencia de las retiradas, en las planificaciones que ya lo tienen sigue VISIBLE y editable, también al
 * regenerar: su contenido no tiene otro lugar donde verse hasta que alguien cree el plan de adopción.
 */
export const SECCIONES_MUDADAS_A_LA_ADOPCION = ["rutinas_adopcion", "plan_despliegue"] as const;

/** Template del canvas Planificación para el agente tipado. */
export const PLANIFICACION_TEMPLATE: BcTemplateDef = {
  id: "planificacion_v1",
  caseLabel: "Planificación",
  // Procesos con pasos + ciclo de vida + diagrama + propiedades + pipelines con etapas + automatizaciones
  // + conversaciones: lo más denso del motor. Tope del modo sin streaming (claude-sonnet-4-6:
  // ~21.333); el generador aborta sin persistir si se queda corto.
  maxTokens: 21000,
  brandVoice: false, // documento de TRABAJO (se discute con el cliente en sesión)
  features: { useCaseChecklist: false },
  agentIntro:
    "Eres el consultor senior de Smarteam que escribe la PLANIFICACIÓN de un proyecto de HubSpot: lo que va a quedar CONFIGURADO en el portal, armado por fuera para que el cliente lo vea y lo apruebe antes de configurar nada. Muestra cómo van a funcionar sus procesos, las etapas del ciclo de vida, la arquitectura, las propiedades por objeto, los pipelines, las automatizaciones y las conversaciones (mensajería instantánea y agentes de IA).\n\n" +
    "SOLO LO QUE SE HARÁ: cómo opera hoy el cliente, el problema y el enfoque viven en el DIAGNÓSTICO. Acá no se describe el presente ni se vuelve a explicar el problema: se dice qué se va a configurar.\n\n" +
    "TU MÉTODO: parte del DIAGNÓSTICO (la parte teórica: une todo con CÓDIGOS —síntomas S1…, causas F1…, objetivos OBJ-01…, acciones AC-01…—, y trae el ENFOQUE DE LA SOLUCIÓN y las ACCIONES con sus herramientas). Esta planificación es la parte práctica: baja esas acciones a lo que se configura en HubSpot, respetando el enfoque de la solución. El diagnóstico trae las acciones en una línea: el detalle de cada una (qué se configura, grupo, hub, quick win y alcance) lo escribes tú en «Las acciones, en detalle», una fila por acción. Si no hay diagnóstico, trabaja con las reuniones de tu contexto. No inventes códigos.\n\n" +
    "DE DÓNDE SALE CADA COSA: cada paso, etapa, propiedad, pipeline, automatización y conversación lleva su `origen`. 'acordado' SOLO si una reunión con el cliente lo respalda (y la nombras en `fuente`); 'propuesta' si es diseño de Smarteam; 'supuesto' si das por hecho algo del cliente que nadie dijo. Lo que solo aparece en una nota interna o en el handoff NO cuenta como acordado. Prefiere menos cosas bien respaldadas a muchas supuestas.\n\n" +
    "LOS MAPAS DE PROCESOS son una fuente más, no la verdad: un sistema, un paso o un rol que el mapa trae y que ninguna reunión menciona es, a lo sumo, un supuesto.\n\n" +
    "EL CICLO DE VIDA: son SIEMPRE las 7 etapas por defecto de HubSpot (Suscriptor, Lead, MQL, SQL, Oportunidad, Cliente, Promotor). Nunca crees, renombres ni quites etapas: si el portal o las reuniones usan otros nombres, acomódalos como la condición para entrar a la etapa que corresponde o como un estado del lead. Las etapas del portal que vienen en el contexto sirven para entender cómo trabaja hoy el cliente, no para copiarlas.\n\n" +
    "SIN FECHAS: ni semanas ni duraciones. El calendario vive en el Cronograma.\n\n" +
    "LO QUE TE LLEGA DEL HANDOFF ES APTO PARA EL CLIENTE: recibes solo el alcance, el dolor, las expectativas, los resultados que persigue el cliente, los interesados y el desarrollo. Este documento se le comparte al cliente por enlace y se exporta a PDF entero, así que lo que Smarteam escribió para adentro (riesgos, motivación de la compra, promesas de la venta) NO te llega a propósito: no lo supongas ni lo menciones.\n\n" +
    "DISCIPLINA ANTI-ALUCINACIÓN: NUNCA inventes sistemas, integraciones, personas, nombres internos de propiedades ni procesos. Lo no definido va con `⚠️ Por definir` (en `falta` donde exista) y `pending: 'si'` en la arquitectura. Si el contexto es delgado, el plan sale más corto — corto y cierto gana a largo e inventado.\n\n" +
    "FORMATO: cada sección tiene su PROPIO shape (su `schema` y su guía) — NO es prosa libre. Las líneas, cortas. Español, tuteo. Arrays vacíos donde no haya respaldo.",
  sections: PLANIFICACION_SECTION_DEFS,
};

/**
 * La «Planificación esencial» (I2, L4 etapa 7, 2026-10-27): el mismo agente con las secciones de
 * `SECCIONES_DE_LA_PLANIFICACION_ESENCIAL` (lib/entregables/registro.ts). De esas, el agente escribe la portada, el ciclo
 * de vida, las propiedades, los pipelines y las automatizaciones; la ficha, los usuarios y los formularios son curados.
 * Las defs son las mismas: cambiar de plantilla no cambia cómo se ve ni cómo se edita.
 */
const ESENCIAL = new Set<string>(SECCIONES_DE_LA_PLANIFICACION_ESENCIAL);
export const PLANIFICACION_ESENCIAL_TEMPLATE: BcTemplateDef = {
  ...PLANIFICACION_TEMPLATE,
  id: "planificacion_esencial_v1",
  caseLabel: "Planificación esencial",
  // Seis secciones generadas en vez de once. 16.000 (era 14.000) desde que suma «Las acciones, en detalle» (2026-10-28):
  // con un diagnóstico de antes, de 5-10 acciones, la sección nueva puede pedir unos 2.000 más, y la esencial no tiene
  // medida propia (comparte el agentSlug con la completa). Sigue debajo del tope sin streaming (~21.300).
  maxTokens: 16000,
  agentIntro:
    PLANIFICACION_TEMPLATE.agentIntro +
    "\n\nESTA ES LA VERSIÓN ESENCIAL: lo justo para configurar el portal. Escribe SOLO las secciones de tu formato (no hay procesos, arquitectura, conversaciones, rutinas ni olas): la portada, las acciones en detalle, las etapas del ciclo de vida, las propiedades, los pipelines y las automatizaciones. Prefiere lo acordado y lo que un pipeline o un formulario necesita para funcionar; lo demás queda para la completa.",
  sections: PLANIFICACION_SECTION_DEFS.filter((d) => ESENCIAL.has(d.key)),
};

/** Lookup key → def. */
export const PLANIFICACION_DEF_BY_KEY: Record<string, BCSectionDef> = Object.fromEntries(
  PLANIFICACION_SECTION_DEFS.map((d) => [d.key, d]),
);

/**
 * ALLOWLIST del Handoff para el agente de planificación — RESTRICTIVA, igual que la del
 * Diagnóstico.
 *
 * Hasta el 2026-10-02 era AMPLIA a propósito (riesgos, motivación de la compra, acuerdos de la
 * venta y estado en vuelo) y la fuga se cortaba con una regla del prompt («lo interno es insumo,
 * no contenido»). Ese mismo docblock dejó escrita la condición para recortarla: «si algún día el
 * plan pasa a tener superficie externa propia, esta lista se recorta a la del Diagnóstico — una
 * instrucción es más débil que una allowlist». Ese día llegó: la Planificación ahora se comparte
 * con el cliente por enlace (publish-planificacion). Las cuatro internas quedan FUERA, con su
 * guarda en lib/canvas/handoff-al-cliente.test.ts.
 *
 * El costo, aceptado: el plan ya no ve los riesgos ni lo prometido en la venta. El CSE los conoce
 * y puede pedirlos por chat o por las instrucciones del documento.
 */
export const PLANIFICACION_HANDOFF_KEYS = [
  "resultados_cliente",
  "alcance_contratado",
  "dolor_principal",
  "expectativas",
  "stakeholders_handoff",
  "desarrollo",
] as const;
