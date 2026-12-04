/**
 * lib/memoria/consumidores.ts — QUIÉN LEE LA MEMORIA Y CON QUÉ ALCANCE. PURO.
 *
 * Una sola fuente de qué ve cada lector. Un agente nuevo se declara acá antes de llamar al cargador, y
 * lib/memoria/consumidores.test.ts lo hace cumplir: todo archivo que importa `@/lib/memoria` tiene que estar en este
 * registro, y el alcance de cada pieza sale de `pieceBySlug().clientFacing`, no de una lista aparte. La excepción es el
 * handoff, `sin-lo-interno` a propósito (DECISIONS «La memoria de la cuenta y del proyecto: un solo cargador»).
 */
import { pieceBySlug } from "@/lib/pieces/registry";
import type { DestinoDeDocumento } from "@/lib/sessions/destinos-de-contexto";
import type { AlcanceDeMemoria, ClaveDeParte, QueCargar } from "./tipos";

export type LectorDeMemoria =
  | "handoff"
  | "kickoff"
  | "diagnosis"
  | "planning"
  | "tech-requirements"
  | "implementation"
  | "delivery"
  | "business-case"
  | "avance"
  | "resumen-del-proyecto"
  | "exploracion-del-proyecto"
  | "preventa"
  | "correo"
  | "cuestionario"
  | "pase-de-cuenta"
  | "lo-que-sabe-la-ia"
  | "vigia"
  | "nexus-chat"
  | "conector"
  | "escala"
  | "cronograma-chat"
  | "guia-de-la-exploracion";

export interface ConsumidorDeLaMemoria {
  /** El slug de la pieza (lib/pieces/registry.ts) que escribe, o null si no escribe una pieza. */
  pieza: string | null;
  alcance: AlcanceDeMemoria;
  /**
   * Los orígenes de la ficha que este lector NO lee como propuesta: los suyos. Un agente no lee lo que él mismo
   * propuso, ni lo derivado de eso (lib/clients/ficha.ts › `propuestaExcluida`).
   */
  excluirOrigenes: readonly string[];
  /** Partes que este lector no recibe porque ya las tiene por otro lado. */
  sinPartes?: readonly ClaveDeParte[];
  /**
   * El «Contexto adicional» del documento (lib/sessions/destinos-de-contexto.ts): la memoria del proyecto respeta su
   * descarte. Una reunión que el CSE desestimó o sacó de ESE documento (`override` false en su columna) no vuelve por
   * la memoria; las que nadie eligió (null, desde la etapa 7 la X sobre una elegida vuelve ahí) y las que no entraron a
   * su material por espacio, sí: en resumen, nunca como transcripción. Sin destino, la memoria lee todas las del proyecto.
   */
  destino?: DestinoDeDocumento;
  /**
   * Cuántas veces los topes de siempre lee este lector (lib/memoria/armar.ts › `topesDeLasPartes`). Sin decirlo, 1: los
   * topes están hechos para un prompt. El conector de Claude lee más: la ficha recortada a 2.000 caracteres fue lo que
   * Claude echó de menos en la fase 0 (docs/plan-conector-claude.md › «Lo que mostró la fase 0»).
   */
  escalaDeLosTopes?: number;
  /** Los archivos que llaman al cargador con este lector. */
  archivos: readonly string[];
  motivo: string;
}

/**
 * El alcance de una pieza: la que ve el cliente lee lo recortado, la interna lo interno. Una pieza que no está en el
 * registro lee lo recortado: equivocarse por el lado estricto no le muestra nada a nadie.
 */
export function alcanceDeLaPieza(slug: string): AlcanceDeMemoria {
  return pieceBySlug(slug)?.clientFacing === false ? "interno" : "cliente";
}

export const CONSUMIDORES_DE_LA_MEMORIA: Readonly<Record<LectorDeMemoria, ConsumidorDeLaMemoria>> = {
  handoff: {
    pieza: "handoff",
    // ⛔ La excepción: es interno, pero escribe en una sola llamada lo que leen el kickoff y el cuestionario del cliente.
    alcance: "sin-lo-interno",
    excluirOrigenes: ["Handoff"],
    // La historia de la cuenta ya le llega por `loadPriorRelationshipContext` (y los ciclos anteriores de un recurrente).
    sinPartes: ["historia"],
    archivos: ["app/api/clients/[id]/analyze/route.ts"],
    motivo: "Lee la cuenta sin lo interno y sin lo que él mismo propuso a la ficha.",
  },
  kickoff: {
    pieza: "kickoff",
    alcance: alcanceDeLaPieza("kickoff"),
    excluirOrigenes: [],
    destino: "kickoff",
    // Desde el 2026-10-17 el kickoff se genera en su runner (lib/entregables/generar-server.ts lo llama).
    // + las copias de su tipo (etapa V3, docs/artefactos-plan.md), con el mismo lector.
    archivos: ["lib/canvas/kickoff-generate.ts", "lib/artefactos/generar-server.ts"],
    motivo: "Las personas de la ficha y los acuerdos posteriores a la venta, recortados para el cliente.",
  },
  diagnosis: {
    pieza: "diagnosis",
    alcance: alcanceDeLaPieza("diagnosis"),
    excluirOrigenes: [],
    destino: "diagnostico",
    // Ya lee la ficha confirmada (`fichaParaPrompt`, sin lo interno), los mapas de procesos enteros y los resultados medibles.
    sinPartes: ["ficha", "procesos", "resultados"],
    // + las copias de su tipo (etapa V3, docs/artefactos-plan.md), con el mismo lector.
    archivos: ["lib/canvas/diagnostico-fuentes.ts", "lib/artefactos/generar-server.ts"],
    motivo:
      "Lo que se sabe de la cuenta y del proyecto, recortado para el cliente. Desde la etapa 7 lleva el peso cuando nadie eligió reuniones.",
  },
  planning: {
    pieza: "planning",
    alcance: alcanceDeLaPieza("planning"),
    excluirOrigenes: [],
    destino: "planificacion",
    // Ya lee la ficha confirmada (`fichaParaPrompt`, sin lo interno) y los mapas de procesos enteros.
    sinPartes: ["ficha", "procesos"],
    // + las copias de su tipo (etapa V3, docs/artefactos-plan.md), con el mismo lector.
    archivos: ["lib/canvas/planificacion-generate.ts", "lib/artefactos/generar-server.ts"],
    motivo:
      "Lo que se sabe de la cuenta y del proyecto, recortado para el cliente. Desde la etapa 7 lleva el peso cuando nadie eligió reuniones.",
  },
  "tech-requirements": {
    pieza: "tech-requirements",
    alcance: alcanceDeLaPieza("tech-requirements"),
    excluirOrigenes: [],
    destino: "integraciones",
    // Un requerimiento técnico no escribe desviaciones del plan ni resultados del negocio.
    sinPartes: ["desviaciones", "resultados"],
    // + las copias de su tipo (etapa V3, docs/artefactos-plan.md), con el mismo lector.
    archivos: ["lib/canvas/desarrollo-generate.ts", "lib/artefactos/generar-server.ts"],
    motivo: "Integraciones se ve en vivo desde afuera: recortado para el cliente.",
  },
  implementation: {
    pieza: "implementation",
    alcance: alcanceDeLaPieza("implementation"),
    excluirOrigenes: [],
    destino: "ejecucion",
    // Ya lee los mapas de procesos enteros (`serializeProcesosForPrompt`).
    sinPartes: ["procesos"],
    archivos: ["lib/canvas/implementacion-generate.ts"],
    motivo: "La guía de trabajo del CSE: lee lo interno.",
  },
  delivery: {
    pieza: "delivery",
    alcance: alcanceDeLaPieza("delivery"),
    excluirOrigenes: [],
    destino: "entrega",
    /* Ya lee los procesos y los resultados medibles, y las cifras del proyecto (semanas, fechas) las escribe Nexus, no
       el agente: la historia (fechas de otros proyectos) y las desviaciones (semanas) lo invitarían a escribirlas. */
    sinPartes: ["procesos", "historia", "resultados", "desviaciones"],
    // + las copias de su tipo (etapa V3, docs/artefactos-plan.md), con el mismo lector.
    archivos: ["lib/canvas/entrega-generate.ts", "lib/artefactos/generar-server.ts"],
    motivo: "La entrega se comparte al cliente: recortado. Lo que suma es la ficha confirmada y los acuerdos de las reuniones que su material no lee.",
  },
  "business-case": {
    pieza: "business-case",
    alcance: alcanceDeLaPieza("business-case"),
    excluirOrigenes: [],
    // Su historia y su ficha confirmada; los procesos validados quedan para cuando Elías lo decida (pregunta abierta).
    sinPartes: ["procesos"],
    archivos: ["app/api/business-cases/[id]/generate/route.ts"],
    motivo: "Una propuesta para un cliente que ya existe (una expansión) conoce su historia y su ficha confirmada.",
  },
  avance: {
    pieza: null,
    alcance: "interno",
    excluirOrigenes: [],
    archivos: ["lib/timeline/regenerate-progress.ts"],
    motivo: "El agente de avance: las minutas de las reuniones anteriores en vez de releerlas.",
  },
  "resumen-del-proyecto": {
    pieza: null,
    alcance: "interno",
    excluirOrigenes: [],
    // Ya lee la historia del cliente (`loadPriorRelationshipContext`) y los pedidos fuera de alcance de ESTE proyecto.
    sinPartes: ["historia", "fueraDeAlcance"],
    archivos: ["lib/projects/project-brief.ts"],
    motivo: "El resumen que ve el CSE en la ficha del proyecto: la ficha (con lo propuesto), los procesos, la auditoría y la preventa, como una fuente citable.",
  },
  "exploracion-del-proyecto": {
    pieza: "exploration",
    alcance: alcanceDeLaPieza("exploration"),
    excluirOrigenes: ["Exploración"],
    // + las copias de su tipo (etapa V3, docs/artefactos-plan.md), con el mismo lector.
    archivos: ["lib/exploraciones/fuentes-del-proyecto.ts", "lib/artefactos/generar-server.ts"],
    motivo: "La exploración del proyecto (interna), sin lo que ella misma propuso a la ficha.",
  },
  preventa: {
    pieza: null,
    alcance: "interno",
    excluirOrigenes: ["Exploración", "Preventa"],
    // La preventa ya tiene su lienzo: no se lee a sí misma por la memoria.
    sinPartes: ["preventa"],
    archivos: ["lib/exploraciones/fuentes.ts"],
    motivo: "La preventa de una empresa que ya es cliente, como la fuente A0 (no cuenta como lo que dijo el cliente).",
  },
  correo: {
    pieza: null,
    // Lo lee el cliente: lo revisa y lo manda una persona.
    alcance: "cliente",
    excluirOrigenes: [],
    // Solo la ficha recortada (DECISIONS «El correo de seguimiento…»): ni los procesos ni la historia de otros proyectos.
    // Tampoco lo que confirmó el equipo (23 nov): sus hechos los escribe la IA, y el correo es «solo la ficha».
    sinPartes: ["procesos", "historia", "equipo"],
    archivos: ["lib/exploraciones/correo-de-seguimiento-server.ts", "lib/seguimiento/reunion/correo-server.ts"],
    motivo: "El correo de seguimiento de una reunión (de una exploración o, desde la ficha G, de cualquier reunión con un cliente), para no repreguntar lo que ya se sabe.",
  },
  cuestionario: {
    pieza: null,
    // Lo lee la persona del cliente en su enlace, sin que nadie lo revise: recortado.
    alcance: "cliente",
    excluirOrigenes: ["Cuestionario"],
    // Solo la ficha confirmada: la estrategia del negocio. Ni los procesos ni la historia de otros proyectos.
    // Tampoco lo que confirmó el equipo: el cuestionario lo abre el cliente sin que nadie lo revise antes.
    sinPartes: ["procesos", "historia", "fueraDeAlcance", "auditoria", "preventa", "hechos", "equipo"],
    archivos: ["lib/cuestionario/prellenar.ts"],
    motivo:
      "El prellenado del cuestionario de estrategia (2026-10-11): lo que ya se sabe de la estrategia de la cuenta, para no preguntárselo otra vez al cliente.",
  },
  "pase-de-cuenta": {
    pieza: null,
    alcance: "interno",
    excluirOrigenes: [],
    // La ruta que hace el pase arma el aviso (lib/cs/pase-de-cuenta.ts es puro): llama a `loEsencialDeLaCuenta`.
    archivos: ["app/api/clients/[id]/cse-encargado/route.ts"],
    motivo: "El resumen que recibe el CSE nuevo: la ficha confirmada, las personas, los compromisos abiertos y lo fuera de alcance abierto.",
  },
  "lo-que-sabe-la-ia": {
    pieza: null,
    alcance: "interno",
    excluirOrigenes: [],
    archivos: ["lib/exploraciones/pantalla.ts"],
    motivo: "«Lo que la IA ya sabe» en la página de inicio de la exploración: solo conteos (queSabeLaIA), nunca el texto.",
  },
  vigia: {
    pieza: null,
    alcance: "interno",
    excluirOrigenes: [],
    /* Ya los lee por su lado (lib/cs/watchdog-context.ts y watchdog-cuenta.ts): las reuniones recientes con su minuta,
       los compromisos VENCIDOS de Tareas (por lib/tareas/para-agentes.ts) y los resultados del handoff. La facturación
       y Partner también los lee aparte: nunca entran a la memoria. */
    sinPartes: ["minutas", "compromisos", "resultados"],
    archivos: ["lib/cs/watchdog-cuenta.ts"],
    motivo:
      "El vigía de Éxito del cliente: lo que Nexus ya sabe de la cuenta y del proyecto (la ficha, los procesos, la historia, lo fuera de alcance, la preventa, la auditoría, las desviaciones y los hechos), interno.",
  },
  "nexus-chat": {
    pieza: null,
    // Lo lee una persona del equipo en el chat de Nexus (lib/nexus-chat), sobre UNA cuenta: interno. Nunca el cliente.
    alcance: "interno",
    excluirOrigenes: [],
    archivos: ["lib/nexus-chat/lecturas-server.ts"],
    motivo:
      "El chat de Nexus (2026-10-17, ficha H): lo que Nexus ya sabe de la cuenta (en el contexto de cada turno y con la herramienta «cuenta.memoria») y de un proyecto («proyecto.memoria»), para contestar y proponer cambios.",
  },
  conector: {
    pieza: null,
    // Lo lee una persona del equipo desde su Claude (Nexus como conector, lib/conector-claude), sobre UNA cuenta que ve:
    // interno, como el chat de Nexus. Nunca el cliente.
    alcance: "interno",
    excluirOrigenes: [],
    // El triple que un prompt (fase 1): unos 38.000 caracteres de la cuenta y 27.000 de un proyecto, que caben de sobra
    // en lo que recibe Claude (unos 150.000 en claude.ai, 25.000 tokens en Claude Code).
    escalaDeLosTopes: 3,
    archivos: ["lib/conector-claude/herramientas-server.ts"],
    motivo:
      "Nexus como conector de Claude (fase 0, 2026-11-23; fase 1, 2026-12-03, docs/plan-conector-claude.md): lo que Nexus sabe de la cuenta («memoria_de_la_cuenta») y de un proyecto, para que el Claude de la persona converse con lo que ya se sabe. Con los topes al triple.",
  },
  escala: {
    pieza: null,
    // La lee el equipo en La cuenta › La escala: interno. El cliente no ve la escala de la empresa.
    alcance: "interno",
    // Lo que propuso la exploración a la ficha sale de las mismas reuniones que ya lee: no se cuenta dos veces.
    excluirOrigenes: ["Exploración"],
    archivos: ["lib/exploraciones/posicionar-fuentes.ts"],
    motivo:
      "«Actualizar escala» (2026-10-18): lo que Nexus ya sabe de la cuenta y del proyecto, para entender a la empresa al ubicarla. No respalda un nivel (A0 y A1 no son lo que dijo el cliente).",
  },
  "cronograma-chat": {
    pieza: "timeline",
    // Lo que escribe el chat (nombres de fase, títulos de tarea) lo lee el cliente en el cronograma publicado: recortado.
    alcance: alcanceDeLaPieza("timeline"),
    excluirOrigenes: [],
    // Los mapas de procesos no cambian una fase ni una tarea, y pesan en cada turno.
    sinPartes: ["procesos"],
    archivos: ["lib/contexto/cargar.ts"],
    motivo:
      "El chat del cronograma (2026-10-20): sin reuniones elegidas no sabía nada de las reuniones con el cliente. Lee los acuerdos y las decisiones de cada reunión del proyecto, las desviaciones y lo que se sabe de la cuenta, en resumen; la conversación entera sigue siendo solo la de las elegidas.",
  },
  "guia-de-la-exploracion": {
    pieza: "exploration",
    // La guía la lee el CSE antes de su sesión: interna, como la exploración del proyecto.
    alcance: alcanceDeLaPieza("exploration"),
    // Lo que la exploración propuso a la ficha sale de las mismas sesiones que ya lee: no se cuenta dos veces.
    excluirOrigenes: ["Exploración"],
    // Los resultados medibles del handoff ya le llegan en «LO VENDIDO» (`loVendidoDelProyecto`).
    sinPartes: ["resultados"],
    archivos: ["lib/exploraciones/agente.ts"],
    motivo:
      "La guía de la próxima sesión de un proyecto (2026-10-20, caso CEMACO): lo que dejaron las demás reuniones del proyecto (el kickoff, las técnicas) y los compromisos abiertos. Las sesiones de la exploración van aparte, con lo cubierto y lo acordado (`yaLeidas`). Lo leen el agente que arma la guía, «Regenerar» una pregunta y el asistente de la guía (lib/operaciones/guia-server.ts), del mismo `contextoParaLaGuia`.",
  },
};

export function consumidorDeLaMemoria(lector: LectorDeMemoria): ConsumidorDeLaMemoria {
  return CONSUMIDORES_DE_LA_MEMORIA[lector];
}

/** Qué se carga según el alcance. Lo de `false` ni se pide a la base. */
export function queCargar(alcance: AlcanceDeMemoria): QueCargar {
  const interno = alcance === "interno";
  const sinLoInterno = alcance === "sin-lo-interno";
  return {
    fichaPropuesta: interno || sinLoInterno,
    camposInternos: interno,
    posturaDeLasPersonas: interno,
    procesosSinValidar: interno || sinLoInterno,
    idsDeTrato: interno,
    fueraDeAlcance: interno,
    preventa: interno,
    // Lo que confirmó el equipo llega a todos: el corte para el cliente lo hace el código (lo-que-confirmo-el-equipo.ts).
    equipo: true,
    auditoria: interno,
    compromisos: interno,
    minutaCompleta: interno,
    // La IA como borrador (2026-10-15, decisión de Elías): las minutas que nadie revisó llegan a todos, marcadas como
    // borrador; fuera del alcance interno, solo sus acuerdos y decisiones sin montos ni negociación. Lo confirmado manda.
    minutasSinRevisar: true,
    reunionesPuertasAdentro: interno,
    desviacionesNoVisibles: interno,
    atribucionDeDesviaciones: interno,
    resultadosSinConfirmar: interno || sinLoInterno,
    hechos: interno,
    personasYTickets: interno,
    notasDelEquipo: interno,
    comunicaciones: interno,
    compromisosDeLaCuenta: interno,
  };
}
