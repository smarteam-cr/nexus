/**
 * lib/conector-claude/flujos.ts — LOS FLUJOS del conector en Claude (2026-12-11): un prompt de MCP por cada trabajo que un
 * consultor hace seguido con una cuenta (preparar una reunión, el seguimiento de lo acordado, cómo va, el riesgo, el
 * resumen para la dirección, lo vendido contra lo hecho, qué dijo el cliente). PURO (la prueba es ./flujos.test.ts); el
 * registro y el completado de la cuenta están en app/api/mcp/route.ts, como los atajos de las plantillas (./atajos.ts).
 *
 * Como los atajos: no leen nada de Nexus, ponen el pedido en Claude como si lo hubiera escrito la persona (en tuteo), con
 * el orden de herramientas que pesa menos (las notas antes que las transcripciones, buscar antes que leer) y la regla de
 * citar solo lo verificado. Ninguno guarda nada en Nexus sin que la persona lo pida.
 *
 * Se llaman «nexus-…» y su título empieza por «Nexus:», para verlos juntos en Claude.
 */

import { limpio } from "./atajos";

export const PREFIJO_DEL_FLUJO = "nexus-";

export interface Flujo {
  /** Lo que va después de «nexus-» en el nombre del prompt. */
  clave: string;
  titulo: string;
  descripcion: string;
  /** Qué pide el segundo argumento (lo que quiere además la persona), si el flujo lo usa con otro sentido. */
  instrucciones?: string;
  pasos: string[];
}

/** La regla que va al final de todos: de dónde sale cada cosa y qué no se hace sin permiso. */
const AL_RESPONDER =
  "Di de qué reunión o documento sale cada cosa (con su fecha). Si citas a alguien, verifica la cita con verificar_cita. Separa lo que dijo el cliente de lo que propuso Smarteam, y lo que Nexus no sabe dilo como tal. No guardes nada en Nexus sin que te lo pida.";

export const FLUJOS: readonly Flujo[] = [
  {
    clave: "preparar-reunion",
    titulo: "Preparar la próxima reunión",
    descripcion: "Un brief para la próxima reunión con la cuenta: dónde quedamos, lo pendiente de cada lado, riesgos y preguntas para llevar.",
    instrucciones: "De qué es la reunión o con quién (opcional).",
    pasos: [
      "Mira cómo van sus proyectos con estado_del_proyecto.",
      "Lee lo que dejaron las últimas reuniones con notas_de_reuniones (las 5 más recientes; si la reunión es de un proyecto, solo las de ese proyecto).",
      "Mira las tareas abiertas con tareas.",
      "Arma un brief de una página: dónde quedamos, lo que quedó pendiente de cada lado (Smarteam y el cliente), riesgos o temas sensibles, quién va a estar (de las últimas reuniones) y 5 preguntas concretas para llevar.",
    ],
  },
  {
    clave: "seguimiento",
    titulo: "Seguimiento de lo acordado",
    descripcion: "Lo que se acordó en las últimas reuniones, qué está hecho, qué no y quién lo debe; con un correo de seguimiento opcional.",
    instrucciones: "Desde cuándo o de qué proyecto (opcional).",
    pasos: [
      "Lee lo que dejaron las últimas reuniones con notas_de_reuniones (decisiones, acuerdos y compromisos).",
      "Cruza cada compromiso con las tareas abiertas (tareas) y con el cronograma (estado_del_proyecto con el proyecto).",
      "Haz una tabla: compromiso · quién lo debe (Smarteam o el cliente) · de qué reunión sale · si se ve hecho, pendiente o sin rastro en Nexus.",
      "Si te lo pido, redacta un correo corto de seguimiento para el cliente con lo pendiente de su lado (sin enviarlo).",
    ],
  },
  {
    clave: "estado-del-proyecto",
    titulo: "Cómo va el proyecto",
    descripcion: "El estado de un proyecto: avance, atraso, salud, la etapa en HubSpot, lo último que pasó y lo que sigue.",
    instrucciones: "Qué proyecto, si la cuenta tiene varios (opcional).",
    pasos: [
      "Trae estado_del_proyecto sin proyecto; si hay varios y no te dije cuál, elige el activo más reciente y dime cuál elegiste.",
      "Pide el detalle de ese proyecto con estado_del_proyecto (con su id).",
      "Lee lo que dejaron sus últimas 3 reuniones con notas_de_reuniones (con el proyecto).",
      "Resume en 6 líneas: dónde está, avance contra lo planeado, qué lo frena, lo último que pasó, lo que sigue y qué decisión hace falta.",
    ],
  },
  {
    clave: "riesgo-de-la-cuenta",
    titulo: "Riesgo de la cuenta",
    descripcion: "Las señales de riesgo de la cuenta (atrasos, bloqueos, salud, silencio, temas sensibles en las reuniones) y qué hacer.",
    pasos: [
      "Trae estado_del_proyecto de la cuenta (todos sus proyectos).",
      "Lee lo que dejaron las últimas 5 reuniones con el cliente con notas_de_reuniones.",
      "Busca con buscar_en_reuniones señales de molestia o de riesgo (por ejemplo: «molestos», «retraso», «cancelar», «presupuesto», «no funciona»), de a una o dos palabras.",
      "Di el nivel de riesgo (bajo, medio o alto) y por qué, con cada señal y de dónde sale, y propone 3 acciones concretas con quién las haría.",
    ],
  },
  {
    clave: "resumen-para-la-direccion",
    titulo: "Resumen para la dirección",
    descripcion: "Un resumen ejecutivo de la cuenta para la dirección de Smarteam o la del cliente: estado, logros, riesgos y decisiones que se piden.",
    instrucciones: "Para quién es (la dirección de Smarteam o la del cliente) y el periodo (opcional).",
    pasos: [
      "Trae estado_del_proyecto de la cuenta y el detalle de sus proyectos activos.",
      "Lee lo que Nexus sabe de la cuenta con memoria_de_la_cuenta.",
      "Lee lo que dejaron las reuniones del periodo con notas_de_reuniones (con desde y hasta si te lo dije; si no, las últimas 5).",
      "Escribe un resumen ejecutivo de una página: estado general con un semáforo por proyecto, logros, riesgos, próximos hitos y las decisiones que se piden. Si es para el cliente, nada interno (ni salud calculada por Nexus, ni notas del equipo, ni lo que se dijo puertas adentro).",
    ],
  },
  {
    clave: "vendido-contra-hecho",
    titulo: "Lo vendido contra lo hecho",
    descripcion: "Compara lo que se vendió (semanas, horas, casos de uso y actividades) con lo que se hizo y lo que queda, y si el alcance creció.",
    instrucciones: "Qué proyecto, si la cuenta tiene varios (opcional).",
    pasos: [
      "Trae estado_del_proyecto sin proyecto y después el detalle del proyecto (ahí está lo vendido y el cronograma).",
      "Lee el cronograma con documento (tipo cronograma) para ver las tareas hechas y las que faltan.",
      "Si hace falta, busca con buscar_en_reuniones lo que se pidió fuera de lo vendido («adicional», «fuera de alcance», «también necesitamos»).",
      "Haz una tabla por caso de uso: lo vendido · lo hecho · lo que falta · lo que se agregó. Cierra con si estamos dentro de las semanas y horas vendidas y qué conversar con el cliente.",
    ],
  },
  {
    clave: "que-dijo-el-cliente",
    titulo: "Qué dijo el cliente sobre un tema",
    descripcion: "Todo lo que el cliente dijo sobre un tema en las reuniones, con citas verificadas, quién lo dijo y cuándo.",
    instrucciones: "El tema (por ejemplo: integración con el ERP, presupuesto, reportes).",
    pasos: [
      "Busca el tema con buscar_en_reuniones, con 2 o 3 palabras clave, y prueba con sinónimos si no sale nada.",
      "Si un turno necesita contexto, lee esa parte de la reunión con leer_reunion.",
      "Ordena lo encontrado por fecha: qué dijo, quién y en qué reunión, y verifica cada cita textual con verificar_cita.",
      "Cierra con lo que cambió en el tiempo y lo que sigue sin respuesta.",
    ],
  },
];

export const nombreDelFlujo = (clave: string) => `${PREFIJO_DEL_FLUJO}${clave}`;
export const tituloDelFlujo = (titulo: string) => `Nexus: ${titulo}`;


/** El pedido que el flujo pone en Claude, en tuteo y como si lo escribiera la persona. */
export function mensajeDelFlujo(f: Flujo, a: { cuenta: string; instrucciones?: string | null }): string {
  const cuenta = limpio(a.cuenta);
  const extra = a.instrucciones?.trim();
  return [
    `${f.titulo} — cuenta «${cuenta}» (en Nexus).`,
    ...(extra ? [`Lo que pido además: ${extra}`] : []),
    "",
    `En cada herramienta de Nexus, en cuenta va «${cuenta}» (Nexus la ubica por el nombre; si calza con varias, pregúntame cuál).`,
    ...f.pasos.map((p, i) => `${i + 1}. ${p}`),
    "",
    AL_RESPONDER,
  ].join("\n");
}
