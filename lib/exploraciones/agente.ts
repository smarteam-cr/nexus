/**
 * lib/exploraciones/agente.ts — correr el agente de la exploración. SERVIDOR.
 *
 * Cuatro momentos: «preparar» (antes de la primera reunión), «leer» (después de cada una), «casos»
 * (los casos de uso, en modo experimental) y «guia» (la guía de la próxima reunión: la arma la persona, con el objetivo
 * de la sesión aceptado; ni la preparación ni la lectura la rearman, 2026-11-08). La corrida queda en `AgentRun` (creada ANTES de llamar
 * a nada: cualquier falla deja su causa) y corre en segundo plano; la pantalla sigue su fase.
 *
 * ⛔ El agente PROPONE: lo que guarda es `propuesta` (lo propuesto, lo que ya leyó y sus corridas) y
 * la foto de lo leído en `test` (que conserva de la anterior las reuniones de HubSpot que ya pasaron:
 * lectura.ts › `agendaRenovada`), con la fila BLOQUEADA y releída, como el vendedor: así una corrida
 * que leyó antes de un «Descartar» no lo resucita, y la lápida de lo descartado se respeta.
 *
 * La ÚNICA excepción es lo que la preparación deja hecho sola (pedido de Elías, 2026-10-01: «debería
 * leerse la información de HubSpot para automáticamente seleccionar…»): la industria y su perfil
 * —mientras el vendedor no los haya tocado—, el área del test si no había ninguna y el país y el
 * tamaño de la empresa si estaban vacíos. Son datos de arranque, no conclusiones: se ven con quién
 * los eligió y por qué, y el vendedor los cambia con un clic (`escribirLoQueVaSolo`).
 */
import "server-only";
import type Anthropic from "@anthropic-ai/sdk";
import type { Prisma } from "@prisma/client";
import { getAnthropic } from "@/lib/anthropic";
import { tituloVigente } from "@/lib/casos-de-uso/catalogo";
import { casoDeLaPreventa, casosParaLasAreas, titulosDelCaso } from "@/lib/casos-de-uso/en-la-preventa";
import { actividadesDelCaso, bibliotecaDeActividades } from "@/lib/casos-de-uso/actividades-server";
import { actividadesDelElegido, actividadesPorDefecto, apartarCasosSinArmar, bibliotecaLigera, ultimoPasoDelPlan, type ActividadDelCaso } from "@/lib/casos-de-uso/armado";
import { huellaDeLoQueLee, type RevisionDeLosCasos } from "@/lib/casos-de-uso/personalizar";
import type { OrdenDeLosCasos } from "@/lib/casos-de-uso/orden";
import { casaParaElAgente, casosQueNoCalzanConSuCrm } from "@/lib/casos-de-uso/capas";
import type { LecturaDelConsultor } from "@/lib/casos-de-uso/lectura-del-consultor";
import { cupoDeCasos, MAX_CASOS_DE_LA_PREVENTA } from "@/lib/casos-de-uso/reglas-de-la-sugerencia";
import { CARACTERES_DE_LA_LECTURA, leerLaLectura, pedidoDeLaLectura, SESIONES_DE_LA_LECTURA, type ContextoDeLaLectura } from "./lectura-del-consultor-pedido";
import { minutasRecientes, type FilaParaLasReuniones } from "./minutas-de-la-preventa";
import { ordenarLosCasos } from "./orden-de-los-casos";
import { leerLaRevision, porQueDelCaso } from "./personalizar-pedido";
import { humanizeAgentError } from "@/lib/agents/anthropic-error";
import { estaColgada, MOTIVO_COLGADA } from "@/lib/agents/run-colgada";
import { conContextoDeIA } from "@/lib/ai/contexto-de-corrida";
import { modeloDisponible } from "@/lib/db/esquema";
import { prisma } from "@/lib/db/prisma";
import { proyectoClasificableWhere } from "@/lib/projects/scope";
import type { Escala } from "@/lib/escala/documento/tipos";
import {
  leerLaIndustria,
  leerLaRespuesta,
  leerLosCasos,
  conElValor,
  leerElValor,
  pedidoDelValor,
  type ContextoDelValor,
  juntarCobertura,
  leerLosResumenes,
  pedidoDeCasos,
  pedidoDeLaExploracion,
  pedidoDePosicionar,
  pedidoDeLaIndustria,
  pedidoDeLosResumenes,
  propuestasDelTest,
  type ContextoDeCasos,
  type ContextoDeLosResumenes,
  type ContextoDelPedido,
  type Lectura,
} from "./agente-pedido";
import { proponerALaFichaSinIA } from "@/lib/clients/ficha-propuesta";
import { aportesDeLaPreparacion, ORIGEN_DE_LA_PREVENTA, propuestaParaLaFicha } from "./a-la-ficha";
import { candidatosAlOrden, casaConLoPendiente, exploracionParaLosCasos, loQueSeSabeParaElValor, negocioParaLosCasos, suHubspotDe } from "./casos-de-uso";
import { listaParaProponer } from "./calidad";
import {
  cambioLoConfirmado,
  claveDelDestino,
  esFuenteDelCliente,
  destinoValido,
  fusionarPropuestas,
  industriaDelVendedor,
  laEscalaTieneBase,
  MAX_LECTURAS,
  propuestaVigente,
  type CasoDeUsoElegido,
  type EstadoDeExploracion,
  type ItemPropuesto,
  type LecturaDeReunion,
  type ModoDeLaCorrida,
} from "./contenido";
import type { EscalaDelLienzo } from "./escala-del-lienzo";
import { leerContenido, leerPropuesta } from "./esquemas";
import { aNombreDe, colaDeLaCorrida, heredarDeLaColgada, siguienteDeLaCola, sumarALaCola, type EnCola } from "./cola-de-lectura";
import { leerFuentes, reunionesDeLaExploracion, reunionesSinLeer, transcripcionesDeLaExploracion, type LoQueSeLeyo, type LoQueSeRelee } from "./fuentes";
import { agendaRenovada, exploracionesQueLeenLaReunion, hayQueLeerAlPreparar, mismaReunion } from "./lectura";
import { buildInternalDomainsSet } from "@/lib/sessions/categorize";
import { hoyEnCostaRica } from "./fechas";
import { bloqueDeLaLectura, textoDeLaLectura } from "./notas-de-sesion";
import { preguntasQueNoCumplen } from "./agenda";
import { aplicarElArreglo, leerElArreglo, pedidoDelArreglo, textosAArreglar } from "./arreglo-de-la-guia";
import { duracionDeLaSesion, tarjetasParaLaGuia, textoDeConQuien } from "./contexto-de-la-exploracion";
import { conLoDeLaExploracion, FALTA_EL_OBJETIVO_DE_LA_SESION, objetivoAceptado, objetivoDeSmarteam } from "./objetivo-y-hallazgos";
import { textoDeComoLlego } from "./como-llego";
import { retomarParaLaGuia, ultimaReunionLeida } from "./despues-de-la-sesion";
import { reunionMasReciente, sinLosMaterialesSinFecha } from "./reunion-mas-reciente";
import { listarDocumentos } from "./documentos";
import { insumosDelAnalisisParaLaGuia } from "@/lib/analizador-venta/para-la-guia-server";
import {
  contextoDeLaGuia,
  conLaInstruccion,
  faseDeLaGuiaParcial,
  leerLaGuiaDelAgente,
  leerLoDeLaExploracion,
  notasParaLaGuia,
  pedidoDeLaGuia,
  pedidoDeLoDeLaExploracion,
  voseoEnLaGuia,
  type LoDeLaExploracionEnLaGuia,
} from "./guia-pedido";
import {
  focoDeLaGuia,
  guiaDeAntesDeLaReunion,
  lecturasDeLaExploracion,
  MAX_SESIONES,
  opcionesDeLasPestanas,
  ordenDeLaConversacion,
  pestanasDeSesiones,
  preguntasParaMostrar,
  reunionDeLaSesion,
  type GuiaDeLaSesion,
  type ReunionDeLaExploracion,
  type PreguntaParaMostrar,
} from "./guia";
import type { SaberDelCliente } from "./lo-que-ya-sabemos";
import { aplicarAjustes, apuntaDelTema } from "./ajustes-de-la-guia";
import { contextoDelPlan, type PreguntaPlaneada } from "./plan-de-la-guia";
import { leerEmpresa } from "./hubspot";
import { leerLoLeido, type LoLeidoDeHubspot } from "./lo-leido";
import { investigacionDesdeLaRadiografia, leerLaRadiografia, pedidoDeLaRadiografia, radiografiaDesdeLaInvestigacion } from "./radiografia-pedido";
import type { Radiografia } from "./casillas";
import { guardarInvestigacionDeLaPreventa, ultimaInvestigacion } from "@/lib/clients/investigacion/servidor";
import { comunicacionesDeLaCuenta } from "@/lib/comunicaciones/lectura-server";
import { contextoDeSmarteam, empresaQueUsaNexus, perfilDe } from "@/lib/smarteam/contexto";
import { textoParaLaPreventa } from "@/lib/smarteam/perfil";
import {
  entradaDeLaRespuesta,
  hayQuePedirlo,
  hechosDisponibles,
  pedidoDelPosicionamiento,
  posicionamientoVigente,
  textoDelPosicionamientoDelProspecto,
  validarElPosicionamiento,
  type ContratacionEncontrada,
  type PosicionamientoDelProspecto,
  type ValoresParaElPosicionamiento,
} from "./posicionamiento";
import type { TarjetasDeLaEscala } from "./tarjetas-de-la-escala";
import { posicionesDelMapa } from "./mapa";
import { DE_LA_PREVENTA, marcoDe, type Marco } from "./marco";
import { avanceDeLaEstrategia } from "./avance-del-proyecto";
import { fuentesDelProyecto, loVendidoDelProyecto } from "./fuentes-del-proyecto";
import { acuerdosDeLasReuniones } from "./historia-de-las-sesiones-server";
import { memoriaDelProyecto } from "@/lib/memoria";
import { proyectoDeContextoDeLaEmpresa } from "./escala-de-la-cuenta";
import { partirDeLoQueYaSabemos, reunionesDeTrabajoDeLaPreventa } from "./posicionar";
import { fuentesParaPosicionar, type LoQueLeePosicionar } from "./posicionar-fuentes";
import { MAX_LO_QUE_SABES } from "./lo-que-sabes";
import { SENTINEL_SERVICE_TYPE } from "@/lib/projects/kind";
import { loConfirmadoParaLosCasos } from "./lo-que-confirmo-el-equipo-server";
import { seEscribeElDiagnostico, type LuegoElDiagnostico } from "./luego-el-diagnostico";
import {
  bloquearFila,
  chequeoDe,
  datosParaGuardar,
  escalaDeLaExploracion,
  escalaParaExplorar,
  estadoDesdeFila,
  leerExploracion,
  validezPara,
} from "./servidor";

export const AGENTE_DE_LA_EXPLORACION = "exploracion-de-venta";

/** Hasta cuántos días después del alta el agente lee solo las reuniones nuevas. */
export const DIAS_DE_LECTURA_AUTOMATICA = 180;

export type ModoDelAgente = ModoDeLaCorrida;

const ETIQUETA: Record<ModoDelAgente, string> = {
  preparar: "Preventa: preparar",
  leer: "Preventa: leer la reunión",
  casos: "Preventa: proponer casos de uso",
  guia: "Preventa: armar la guía de la próxima reunión",
  posicionar: "Escala: ubicar la empresa",
};

/** En la exploración de un proyecto (lib/exploraciones/marco.ts) solo se lee, se arma la guía y se ubica la escala. */
const ETIQUETA_DEL_PROYECTO: Partial<Record<ModoDelAgente, string>> = {
  leer: "Exploración: leer la sesión",
  guia: "Exploración: armar la guía de la próxima sesión",
  posicionar: "Escala: ubicar la empresa",
};

/** Lo que una corrida leyó, para guardarlo con lo propuesto. */
interface LoQueLeyoLaCorrida {
  /** Cómo lo ve el vendedor, para la historia. */
  leyo: string[];
  leidas: { sesiones: string[]; hubspot: string[]; documentos: string[]; soloNotas?: string[] };
  /**
   * La foto de HubSpot (el test, la agenda, los correos). null = no leyó HubSpot: queda la anterior.
   * Su agenda trae solo lo que viene: las que ya pasaron se conservan de la foto anterior al guardar.
   */
  foto: Omit<LoLeidoDeHubspot, "leidoEn"> | null;
  /** Las reuniones que ya pasaron y HubSpot dice que no ocurrieron: dejan de avisarse. */
  noOcurrieron?: readonly string[];
  /** Al leer: si la reunión más reciente se puso técnica. undefined = no se toca la alerta guardada. */
  tecnica?: Lectura["tecnica"];
  /** Al leer: lo que el agente dijo de cada reunión, por su clave (contenido.ts › `claveDeLaReunion`). */
  lecturas?: Record<string, LecturaDeReunion>;
  /**
   * Al preparar la preventa: el position statement del prospecto (K3). null = la base ya no permite armarlo (sin frase o
   * sin hechos): se borra el anterior, que quedaría mostrándose como válido. undefined = falló o no se pidió: queda el anterior.
   */
  posicionamiento?: PosicionamientoDelProspecto | null;
  /** «Ubicar»: las claves de las notas del equipo que leyó (25 nov). Va a la corrida (`CorridaDelAgente.notas`). */
  notas?: string[];
  /** «Ubicar»: cuándo las leyó (al empezar). Va a la corrida (`CorridaDelAgente.notasEn`). */
  notasEn?: string;
  /** «Ubicar con las reuniones»: la tarjeta de cada dimensión. undefined = no trajo ninguna: queda la anterior. */
  tarjetasDeLaEscala?: TarjetasDeLaEscala;
}

/** Un fallo con un mensaje que ya está escrito para el vendedor (no hace falta traducirlo). */
class FalloDeLaExploracion extends Error {}

/** `encolada`: el agente ya trabajaba y la lectura pedida quedó en su cola (cola-de-lectura.ts). */
export type ResultadoDeLanzar = { ok: true; runId: string; yaCorria: boolean; encolada?: boolean } | { ok: false; status: number; error: string };

interface OpcionesDeLaCorrida {
  triggeredByEmail: string | null;
  /** Para «leer»: la reunión que hay que leer (la que acaba de llegar). */
  sesionId?: string | null;
  /** Para «leer» con `sesionId`: las que se leen después, una por corrida, en orden, con quién pidió cada una (cola-de-lectura.ts). */
  cola?: EnCola[];
  /** Para «leer»: el documento que el vendedor acaba de sumar. */
  documentoId?: string | null;
  /** La lanzó una reunión nueva, no una persona. */
  automatica?: boolean;
  /**
   * Para «leer»: solo el RESUMEN de estas reuniones, que el agente ya leyó antes de que resumiera cada
   * una (`resumirLoYaLeido`). No propone nada ni marca nada como leído. Lo pide el script
   * scripts/leer-reuniones-de-preventas.ts.
   */
  releer?: LoQueSeRelee;
  /**
   * Con `releer`: la lectura ENTERA de eso (propone y reemplaza lo que el agente dijo de la reunión), no solo
   * el resumen. La pide «Volver a leer» de una reunión de HubSpot: cuando su grabación no se leía, el agente
   * la había resumido como una invitación (CreditForce, 28 sep), y el resumen solo no la corregía.
   */
  completa?: boolean;
  /**
   * Para «posicionar» (2026-10-18, «Actualizar escala» en La cuenta › La escala): la venta sobre la que se ubica y cómo
   * se llama lo que se ubica («Implementación de Sales Hub», «La cuenta entera»). Lo pide siempre una persona.
   */
  ventaId?: string | null;
  objetivo?: string | null;
  /**
   * Para «posicionar» sobre la escala de la cuenta (escala única, 2026-10-28): un proyecto de la empresa cuyo handoff,
   * cuestionarios, cronograma y memoria se leen como contexto. Lo propuesto queda igual en la escala de la cuenta.
   */
  proyectoDeContexto?: string | null;
  /**
   * Para «posicionar» (9 dic, «Generar con Nexus» en un clic): al terminar bien, escribe el Diagnóstico de rendimiento
   * con lo validado y lo que acaba de proponer (resumen-de-la-escala-server.ts). Queda en los filtros de la corrida: la
   * pantalla sabe que viene el segundo paso y lo espera.
   */
  luegoElDiagnostico?: boolean | "siPropone";
  /**
   * Para «casos» (2026-11-08): «Regenerar». El agente vuelve a armar los casos ya elegidos con la biblioteca de
   * actividades, y las sugerencias de casos de antes (sin armar) quedan aparte para «Deshacer».
   */
  regenerar?: boolean;
  /**
   * Para «casos» (2026-11-08, lib/casos-de-uso/personalizar.ts): «Revisar». El agente vuelve a mirar lo que ya está con lo
   * que se sabe hoy, sugiere lo nuevo y DICE qué cambia de lo de antes, sin tocar lo elegido.
   */
  revisar?: boolean;
  /**
   * Para «guia» (décima vuelta, 2026-11-08: «Editar con IA»): la instrucción libre con que quien lleva la sesión rehace la
   * guía. Un texto: la nueva (reemplaza a la de antes). `null`: rehacerla sin la de antes. Sin el campo: se conserva la
   * que tenía la guía de la sesión.
   */
  instruccion?: string | null;
}

/**
 * La última corrida de esta exploración (la pantalla la sigue). Con `modo`, la última de ese modo: la
 * pieza Preparación mira si la última preparación falló para no relanzarla sola (Elías, 2026-10-05).
 */
export async function ultimaCorrida(exploracionId: string, clientId: string, db: Prisma.TransactionClient | typeof prisma = prisma, modo?: ModoDelAgente) {
  return db.agentRun.findFirst({
    where: {
      clientId,
      agentSlug: AGENTE_DE_LA_EXPLORACION,
      filters: { path: ["exploracionId"], equals: exploracionId },
      ...(modo ? { AND: [{ filters: { path: ["modo"], equals: modo } }] } : {}),
    },
    orderBy: { createdAt: "desc" },
    select: { id: true, status: true, currentPhase: true, createdAt: true, updatedAt: true, output: true, stepLabel: true, filters: true, triggeredByEmail: true },
  });
}

export async function lanzarCorrida(exploracionId: string, modo: ModoDelAgente, opts: OpcionesDeLaCorrida): Promise<ResultadoDeLanzar> {
  const lectura = await leerExploracion(exploracionId);
  if (lectura.estado !== "ok") return { ok: false, status: lectura.estado === "no-existe" ? 404 : 503, error: "Esa exploración no existe." };
  if (lectura.fila.archivadaEn) return { ok: false, status: 409, error: "La preventa está archivada: el agente ya no trabaja en ella." };
  const delProyecto = !!lectura.fila.projectId;
  // La exploración de un proyecto no se prepara ni propone casos de uso: lee las sesiones y arma la guía.
  if (delProyecto && !ETIQUETA_DEL_PROYECTO[modo]) return { ok: false, status: 409, error: "En la exploración de un proyecto el agente solo lee las sesiones y arma la guía." };
  /* Una reunión de trabajo (24 nov, la preventa de un cliente) no se lee como sesión: el lector la tomaría como de
     diagnóstico y propondría niveles con lo que Smarteam explicó. La lee «Ubicar con lo que ya sabemos», entera. Vale para
     el botón, la cola y la lectura automática cuando llega su transcripción: todos pasan por acá. */
  if (modo === "leer" && !delProyecto && partirDeLoQueYaSabemos(lectura.fila.client.kind)) {
    const deTrabajo = reunionesDeTrabajoDeLaPreventa(estadoDesdeFila(lectura.fila).contenido.sesiones);
    if (opts.sesionId && deTrabajo.has(opts.sesionId))
      return { ok: false, status: 409, error: "Es una reunión de trabajo: no se lee como sesión. «Ubicar con lo que ya sabemos» la lee entera." };
    if (opts.cola?.length) opts = { ...opts, cola: opts.cola.filter((x) => !deTrabajo.has(x.id)) };
  }
  const clientId = lectura.fila.clientId;

  /* Una corrida a la vez, y la revisión con el alta en la MISMA transacción, con la fila bloqueada:
     dos pedidos juntos (un clic durante la lectura automática, dos reuniones que llegan a la vez) no
     arrancan dos corridas. Una que dice RUNNING pero hace rato que no da señales murió con un
     reinicio (lib/agents/run-colgada.ts): se cierra con su motivo y se lanza otra. */
  const r = await prisma.$transaction(async (tx) => {
    await bloquearFila(tx, exploracionId);
    const ultima = await ultimaCorrida(exploracionId, clientId, tx);
    /* Una guía en curso no frena lo demás (2026-11-08): tarda, y una reunión que llega en ese rato o un clic en «Leer» o
       «Preparar» no pueden quedar sin hacer. La guía que queda vieja no se guarda (`armarGuia`). */
    const modoVivo = (ultima?.filters as { modo?: string } | null)?.modo;
    const cede = !!ultima && modoVivo === "guia" && modo !== "guia";
    // La cola de una corrida que murió con un reinicio no se pierde, ni la reunión que estaba leyendo: pasan a la nueva.
    let heredada: EnCola[] = [];
    // Quién pide esta lectura (null: el sistema): la cola recuerda a quién cobrársela.
    const pedidaPor = opts.automatica ? null : opts.triggeredByEmail;
    if (ultima?.status === "RUNNING" && !cede) {
      if (!estaColgada(ultima)) {
        /* Otra lectura pedida mientras el agente trabaja (2026-11-17): en vez de rebotar, espera en la cola de la corrida
           viva y se lee cuando termine. Solo una reunión de Meet puntual; un documento o un «releer» siguen rebotando. */
        const pedidas: EnCola[] = modo === "leer" && opts.sesionId && !opts.releer && !opts.documentoId ? [{ id: opts.sesionId, por: pedidaPor }, ...(opts.cola ?? [])] : [];
        if (!pedidas.length) return { runId: ultima.id, yaCorria: true };
        const actual = colaDeLaCorrida(ultima.filters);
        const cola = sumarALaCola(actual, pedidas);
        if (cola.length > actual.cola.length) {
          const filtros = (ultima.filters && typeof ultima.filters === "object" ? ultima.filters : {}) as Record<string, unknown>;
          await tx.agentRun.update({ where: { id: ultima.id }, data: { filters: { ...filtros, cola } as Prisma.InputJsonValue } });
        }
        return { runId: ultima.id, yaCorria: true, encolada: cola.length > actual.cola.length || actual.cola.some((x) => x.id === opts.sesionId) };
      }
      heredada = heredarDeLaColgada(ultima.filters, ultima.triggeredByEmail ?? null);
      await tx.agentRun.update({
        where: { id: ultima.id },
        data: { status: "ERROR", currentPhase: null, output: JSON.stringify({ error: MOTIVO_COLGADA }) },
      });
    }
    const sesionDeLaCorrida = modo === "leer" && opts.sesionId && !opts.releer && !opts.documentoId ? opts.sesionId : null;
    const cola = sumarALaCola({ sesionId: sesionDeLaCorrida, cola: sesionDeLaCorrida ? (opts.cola ?? []) : [] }, heredada.filter((x) => x.id !== sesionDeLaCorrida));
    const run = await tx.agentRun.create({
      data: {
        agentSlug: AGENTE_DE_LA_EXPLORACION,
        clientId,
        status: "RUNNING",
        stepLabel:
          opts.releer && !opts.completa ? "Preventa: resumir las reuniones ya leídas" : ((delProyecto ? ETIQUETA_DEL_PROYECTO[modo] : null) ?? ETIQUETA[modo]),
        currentPhase: "Empezando…",
        triggeredByEmail: opts.triggeredByEmail,
        filters: { exploracionId, modo, ...(sesionDeLaCorrida ? { sesionId: sesionDeLaCorrida } : {}), ...(cola.length ? { cola } : {}), ...(opts.automatica ? { automatica: true } : {}), ...(opts.releer && !opts.completa ? { soloResumen: true } : {}), ...(modo === "guia" && opts.instruccion !== undefined ? { instruccion: opts.instruccion } : {}), ...(modo === "posicionar" ? { ventaId: opts.ventaId ?? null, ...(opts.proyectoDeContexto ? { proyectoDeContexto: opts.proyectoDeContexto } : {}), ...(opts.luegoElDiagnostico ? { luegoElDiagnostico: opts.luegoElDiagnostico } : {}) } : {}) } as Prisma.InputJsonValue,
      },
      select: { id: true },
    });
    return { runId: run.id, yaCorria: false };
  });
  // En segundo plano: la pantalla sigue la fase. Cualquier falla queda en la corrida.
  if (!r.yaCorria) {
    void correr(r.runId, exploracionId, modo, opts)
      .catch((e) => console.error("[exploraciones/agente] la corrida falló fuera de su try", e))
      // Bien o mal, la que espera en la cola arranca: una lectura que falla no deja trabadas a las demás.
      .finally(() => {
        void seguirLaCola(r.runId, exploracionId).catch((e) => console.error("[exploraciones/agente] la cola de lectura no siguió", e));
        if (modo === "posicionar" && opts.luegoElDiagnostico)
          void escribirElDiagnosticoDespues(r.runId, exploracionId, opts.triggeredByEmail, opts.luegoElDiagnostico).catch((e) =>
            console.error("[exploraciones/agente] el diagnóstico no se escribió después de ubicar", e),
          );
      });
  }
  return { ok: true, ...r };
}

/**
 * El segundo paso de «Generar con Nexus» (9 dic): con la ubicación terminada BIEN, escribe el Diagnóstico de rendimiento
 * (el Resumen) con lo validado y lo que acaba de proponer. Si ubicar falló, no se escribe con lo de antes: la pantalla dice
 * por qué no se ubicó. Si el Resumen no puede arrancar (sin reuniones con texto, sin nadie de la empresa…), queda una
 * corrida del Resumen con el motivo, que la pantalla muestra como cualquier otra que falló. Si ya hay uno escribiéndose (la
 * cuenta regresiva de una nota), se deja ese. Import dinámico: el Resumen importa este módulo.
 */
/** Cuántos niveles propuso una corrida que terminó, según su salida (`{ propuestos }`); null si no se sabe. */
function propuestosDe(output: string | null): number | null {
  try {
    const p = (JSON.parse(output ?? "{}") as { propuestos?: unknown }).propuestos;
    return typeof p === "number" ? p : null;
  } catch {
    return null;
  }
}

async function escribirElDiagnosticoDespues(runId: string, exploracionId: string, email: string | null, pedido: LuegoElDiagnostico) {
  const run = await prisma.agentRun.findUnique({ where: { id: runId }, select: { status: true, output: true } });
  if (run?.status !== "DONE") return;
  // «Actualizar» con todo al día (`siPropone`): sin nada nuevo propuesto, el diagnóstico de antes sigue siendo el mismo.
  if (!seEscribeElDiagnostico(pedido, { estado: run.status, propuestos: propuestosDe(run.output) })) return;
  const { lanzarElResumenDeLaEscala, anotarQueNoSeEscribio } = await import("./resumen-de-la-escala-server");
  const r = await lanzarElResumenDeLaEscala({ exploracionId, email });
  if (r.ok) return r.seguir();
  if (!r.corrida) await anotarQueNoSeEscribio({ exploracionId, email, error: r.error, despuesDe: runId });
}

/**
 * Al terminar una corrida, la siguiente de su cola (cola-de-lectura.ts). Las que el agente ya leyó entretanto se saltan.
 * La cola se TOMA con la fila bloqueada, el mismo candado con que `lanzarCorrida` encola: un pedido que llega justo al
 * terminar o quedó escrito antes y se ve acá, o encuentra la corrida terminada y arranca solo. Si una persona lanzó otra
 * corrida en el medio, `lanzarCorrida` le pasa esta cola a esa: no se pierde ninguna. Cada una se lanza a nombre de quien
 * la pidió (null: el sistema, con el presupuesto automático).
 */
async function seguirLaCola(runId: string, exploracionId: string) {
  const tomada = await prisma.$transaction(async (tx) => {
    await bloquearFila(tx, exploracionId);
    const run = await tx.agentRun.findUnique({ where: { id: runId }, select: { filters: true } });
    const c = colaDeLaCorrida(run?.filters);
    if (!c.cola.length || c.tomada) return [];
    const filtros = (run?.filters && typeof run.filters === "object" ? run.filters : {}) as Record<string, unknown>;
    await tx.agentRun.update({ where: { id: runId }, data: { filters: { ...filtros, colaTomada: true } as Prisma.InputJsonValue } });
    return c.cola;
  });
  if (!tomada.length) return;
  /* Lo que queda escrito en la corrida que terminó: sin nada que lanzar, la cola vacía (la pantalla deja de esperar); si el
     arranque falla, la cola con su motivo (la pantalla lo dice y las sesiones vuelven a poder pedirse a mano). */
  const cerrar = async (extra: Record<string, unknown>) => {
    const run = await prisma.agentRun.findUnique({ where: { id: runId }, select: { filters: true } });
    const filtros = (run?.filters && typeof run.filters === "object" ? run.filters : {}) as Record<string, unknown>;
    await prisma.agentRun.update({ where: { id: runId }, data: { filters: { ...filtros, ...extra } as Prisma.InputJsonValue } });
  };
  const lectura = await leerExploracion(exploracionId);
  if (lectura.estado !== "ok" || lectura.fila.archivadaEn) return cerrar({ cola: [] });
  const leidas = leerPropuesta(lectura.fila.propuesta).leidas;
  const pedido = siguienteDeLaCola(tomada, new Set([...leidas.sesiones, ...(leidas.soloNotas ?? [])]));
  if (!pedido) return cerrar({ cola: [] });
  const r = await lanzarCorrida(exploracionId, "leer", { ...aNombreDe(pedido.primera), sesionId: pedido.primera.id, cola: pedido.resto }).catch(
    (e: unknown) => ({ ok: false as const, status: 500, error: e instanceof Error ? e.message : "No arrancó." }),
  );
  if (!r.ok) {
    console.error(`[exploraciones/agente] la cola de lectura no siguió ${exploracionId}: ${r.error}`);
    await cerrar({ cola: [], colaError: `No se pudo seguir con las lecturas en cola: ${r.error} Pide de nuevo las que faltan.` });
  }
}

async function fase(runId: string, texto: string) {
  await prisma.agentRun.update({ where: { id: runId }, data: { currentPhase: texto } }).catch(() => {});
}

async function correr(runId: string, exploracionId: string, modo: ModoDelAgente, opts: OpcionesDeLaCorrida) {
  try {
    const escalaVig = await escalaParaExplorar();
    if (escalaVig.estado !== "ok") throw new FalloDeLaExploracion("La escala no está publicada en Nexus: sin ella el agente no puede proponer niveles.");
    const lectura = await leerExploracion(exploracionId);
    if (lectura.estado !== "ok") throw new FalloDeLaExploracion("La preventa ya no existe.");
    const fila = lectura.fila;
    let estado = estadoDesdeFila(fila);
    let escala = escalaDeLaExploracion(escalaVig.general, estado);

    if (modo === "casos") {
      await proponerCasos(runId, exploracionId, { fila, estado, escala, general: escalaVig.general }, opts);
      return;
    }
    if (modo === "posicionar") {
      await posicionarLaEscala(runId, exploracionId, { fila, estado, escala }, opts);
      return;
    }
    if (modo === "guia") {
      await fase(runId, "Armando la guía de la próxima reunión…");
      const preguntas = await armarGuia(runId, exploracionId, opts, true);
      // Sin guía (2026-11-08): Nexus dejó lo que necesita saber en el espacio de la guía; el aviso lo dice.
      await prisma.agentRun.update({
        where: { id: runId },
        data: { status: "DONE", currentPhase: null, output: JSON.stringify({ propuestos: 0, guia: preguntas, nadaNuevo: preguntas === 0 }) },
      });
      return;
    }

    await fase(runId, "Leyendo HubSpot y las reuniones…");
    const leido = await leerFuentes({
      exploracionId,
      clientId: fila.clientId,
      projectId: fila.projectId,
      elegidas: estado.contenido.reunionesElegidas,
      fuera: estado.contenido.fuera,
      leido: leerLoLeido(fila.test),
      companyId: fila.client.hubspotCompanyId,
      creadaEn: fila.createdAt,
      escala,
      propuesta: estado.propuesta,
      notas: estado.contenido.notas,
      sesiones: estado.contenido.sesiones,
      modo,
      sesionId: opts.sesionId,
      documentoId: opts.documentoId,
      ...(modo === "leer" && opts.releer ? { releer: opts.releer } : {}),
    });

    if (modo === "leer" && opts.releer && !opts.completa) {
      await resumirLoYaLeido(runId, exploracionId, { fila, estado, escala, leido }, opts);
      return;
    }

    // Lo que la preparación deja hecho sola; desde ahí, la escala con la industria y el perfil nuevos.
    if (modo === "preparar") {
      const armado = await armarLoQueVaSolo(runId, exploracionId, { fila, estado, escala, general: escalaVig.general, leido }, opts);
      if (armado) {
        estado = armado;
        escala = escalaDeLaExploracion(escalaVig.general, armado);
      }
    }

    const ctx: ContextoDelPedido = {
      modo,
      marco: marcoDe(fila.marco).clave,
      empresa: fila.client.name,
      industria: fila.client.industry,
      escala,
      areas: estado.areas,
      perfil: estado.perfilCierre && estado.perfilDespues ? `venta ${estado.perfilCierre} · relación ${estado.perfilDespues}` : null,
      contenido: estado.contenido,
      fuentes: leido.fuentes,
      hoy: new Date().toISOString(),
      proxima: leido.agenda[0] ?? null,
      /* Una reunión que ya pasó: la de HubSpot que se hizo, una de Meet con su texto (S) o algo que el
         vendedor sumó a mano (M). Con eso no se propone cómo conectar. */
      ...(modo === "preparar" ? { yaHablaron: (leido.reunionesDeHubspot ?? 0) > 0 || leido.fuentes.some((f) => /^[SM]\d/.test(f.id)) } : {}),
      equipo: await nombresDelEquipo(),
      ...(modo === "leer" ? planDeLaLectura(estado, escala, leido, marcoDe(fila.marco)) : {}),
    };

    /* Al preparar, primero la radiografía. R5, segunda parte (2026-10-26): la investigación es de la EMPRESA. Si tiene una
       vigente (lib/clients/investigacion), la preventa la lee de ahí como su radiografía (W1) y no busca en internet,
       aunque la empresa no esté en HubSpot. Si no, el agente investiga como siempre (W1, y W2 la industria) y lo que
       encuentra queda también en la empresa. Lo que encuentra se propone en su casilla y entra como fuente para la
       hipótesis de valor y el pitch. Si falla, la preparación sigue sin ella. */
    let deLaWeb: ItemPropuesto[] = [];
    // Lo que la investigación sabe de la empresa, para su position statement (K3): de la de la empresa o de la radiografía.
    const investigado: { radiografia: Radiografia | null; contrataciones: ContratacionEncontrada[]; industria: string | null } = {
      radiografia: null,
      contrataciones: [],
      industria: null,
    };
    let posicionamiento: PosicionamientoDelProspecto | null | undefined;
    if (modo === "preparar") {
      const vigente = await ultimaInvestigacion(fila.clientId).catch(() => null);
      const deLaEmpresa = vigente && !vigente.vencida ? radiografiaDesdeLaInvestigacion(vigente, runId) : null;
      if (deLaEmpresa) {
        await fase(runId, "Leyendo la investigación de la empresa…");
        deLaWeb = [deLaEmpresa.item];
        leido.fuentes.push(deLaEmpresa.fuente);
        investigado.radiografia = deLaEmpresa.item.valor as Radiografia;
        investigado.contrataciones = vigente!.contrataciones;
      } else if (fila.client.hubspotCompanyId) {
        await fase(runId, "Investigando la empresa en internet…");
        const r = await investigar(runId, fila, opts).catch((e) => {
          console.error(`[exploraciones/agente] radiografía ${exploracionId}`, e);
          return null;
        });
        if (r?.item) deLaWeb = [r.item];
        if (r?.industria) deLaWeb.push(r.industria.item);
        if (r?.fuente) leido.fuentes.push(r.fuente);
        if (r?.industria) leido.fuentes.push(r.industria.fuente);
        if (r?.item) investigado.radiografia = r.item.valor as Radiografia;
        investigado.contrataciones = r?.contrataciones ?? [];
        investigado.industria = r?.industria?.fuente.texto ?? null;
        const paraLaEmpresa = r?.item ? investigacionDesdeLaRadiografia(r.item.valor as Radiografia, r.contrataciones) : null;
        if (paraLaEmpresa) {
          await guardarInvestigacionDeLaPreventa({ clientId: fila.clientId, exploracionId, agentRunId: runId, ...paraLaEmpresa }).catch((e) =>
            console.error(`[exploraciones/agente] la radiografía no quedó en la empresa ${exploracionId}`, e),
          );
        }
      }
      ctx.fuentes = leido.fuentes;
      /* K3 (2026-10-28): el position statement del prospecto, desde la base de Smarteam y validado contra ella. Solo la
         preventa. Sin investigación de esta corrida, la radiografía que el vendedor ya usó. Si falla, la preparación sigue. */
      if (!fila.projectId) {
        investigado.radiografia ??= estado.contenido.casillas.radiografia ?? null;
        const datos = {
          aQuienVende: fila.client.aQuienVende,
          perfilCierre: estado.perfilCierre,
          perfilDespues: fila.client.perfilDespues ?? estado.perfilDespues,
          trafico: fila.client.trafico,
          baseConsentimiento: fila.client.baseConsentimiento,
        };
        posicionamiento = await armarElPosicionamiento(runId, fila, { ...investigado, datos }, opts).catch((e) => {
          console.error(`[exploraciones/agente] position statement ${exploracionId}`, e);
          return undefined;
        });
      }
    }

    const delTest = propuestasDelTest(leido.tests, ctx, runId);
    let deLaIA: ItemPropuesto[] = [];
    let descartadas = 0;
    let tecnica: Lectura["tecnica"];
    let lecturas: Record<string, LecturaDeReunion> | undefined;
    // «leer» llama al modelo con algo nuevo de una reunión (S/H/M). Ubicar la escala con todo lo demás es «posicionar».
    const hayQueLeer = modo === "preparar" ? leido.fuentes.length > 0 : leido.fuentes.some((f) => /^[SHM]\d/.test(f.id));
    if (hayQueLeer) {
      await fase(runId, "Pensando qué proponer…");
      const respuesta = await conContextoDeIA(
        {
          agentSlug: AGENTE_DE_LA_EXPLORACION,
          agentRunId: runId,
          clientId: fila.clientId,
          triggeredByEmail: opts.triggeredByEmail,
          origen: `exploraciones/agente:${modo}`,
        },
        () => getAnthropic().messages.create(pedidoDeLaExploracion(ctx)),
      );
      const r = leerLaRespuesta(respuesta, ctx, runId);
      deLaIA = r.items;
      descartadas = r.descartadas;
      tecnica = r.tecnica;
      if (modo === "leer") lecturas = lecturasDeLaCorrida(r.reuniones ?? [], { estado, escala, leido, ctx, runId });
    }

    await fase(runId, "Guardando lo propuesto…");
    const propuestos = await guardar(
      exploracionId,
      [...deLaWeb, ...delTest, ...deLaIA],
      {
        leyo: leido.fuentes.map((f) => f.etiqueta),
        leidas: leido.leidas,
        // Lo que viene y lo que ya se hizo en HubSpot: las dos son reuniones de la empresa (lectura.ts).
        foto: { tests: leido.tests, agenda: [...leido.agenda, ...(leido.hechasEnHubspot ?? [])], correosSinPermiso: leido.correosSinPermiso },
        noOcurrieron: leido.noOcurrieron ?? [],
        tecnica,
        lecturas,
        ...(posicionamiento !== undefined ? { posicionamiento } : {}),
      },
      { runId, modo, automatica: opts.automatica === true },
    );
    /* Lo que la preparación propuso para las casillas que tienen campo en la ficha (la radiografía, su CRM, el porqué
       ahora, quién decide…) va a la propuesta de «Información del cliente» desde el primer día, sin IA y con lo interno
       marcado (lib/exploraciones/a-la-ficha.ts; DECISIONS «La memoria de la cuenta y del proyecto»). Solo la preventa:
       la exploración de un proyecto no prepara. Si falla, la preparación sigue igual. */
    if (modo === "preparar" && !fila.projectId) {
      const aportes = aportesDeLaPreparacion([...deLaWeb, ...delTest, ...deLaIA], estado.contenido.descartadas);
      if (aportes.length) {
        const r = await proponerALaFichaSinIA({ clientId: fila.clientId, origen: ORIGEN_DE_LA_PREVENTA, armar: (f) => propuestaParaLaFicha(f, aportes) });
        if (r.status === "error") console.error(`[exploraciones/agente] la preparación no llegó a la ficha ${exploracionId}: ${r.error}`);
      }
    }
    /* Ni la preparación ni la lectura arman la guía (2026-11-06; otra vez desde el 2026-11-08, cuarta vuelta): la lectura
       deja SUGERIDO el objetivo de la siguiente sesión (`LecturaDeReunion.objetivoSiguiente`) y la guía se arma cuando el
       vendedor lo acepta o lo edita y toca «Armar la guía» (`pedirLaGuia` lo exige). */

    await prisma.agentRun.update({
      where: { id: runId },
      data: {
        status: "DONE",
        currentPhase: null,
        sourceSessionIds: leido.sesionesUsadas,
        output: JSON.stringify({
          propuestos,
          descartadas,
          fuentes: leido.fuentes.length,
          correosSinPermiso: leido.correosSinPermiso,
          nadaNuevo: modo === "leer" && !hayQueLeer,
        }),
      },
    });
    if (modo === "preparar") await leerLoQueYaHabia(exploracionId, (leido.reunionesDeHubspot ?? 0) > 0, opts).catch((e) => console.error(`[exploraciones/agente] leer lo que ya había ${exploracionId}`, e));
  } catch (e) {
    console.error(`[exploraciones/agente] ${modo} ${exploracionId}`, e);
    await prisma.agentRun
      .update({
        where: { id: runId },
        data: {
          status: "ERROR",
          currentPhase: null,
          output: JSON.stringify({
            error: e instanceof FalloDeLaExploracion ? e.message : humanizeAgentError(e),
            raw: e instanceof Error ? e.message : String(e),
          }),
        },
      })
      .catch(() => {});
  }
}

/**
 * «Actualizar escala» (2026-10-18): el agente lee TODO lo que Nexus sabe de la cuenta (posicionar-fuentes.ts) y propone
 * SOLO niveles, cada uno con la frase del cliente que lo respalda. No marca nada como leído, no toca la guía y no lee
 * una reunión: lo propuesto queda para usar en La cuenta › La escala (o en La escala de la exploración). Sin nada que el
 * cliente haya dicho o hecho, no llama al modelo: sin una pista del cliente no hay nivel.
 *
 * En la PREVENTA («Ubicar en la escala», 2026-11-08, Centauro Solutions) es el mismo agente con tres diferencias: lee
 * las TRANSCRIPCIONES de las sesiones de la exploración (hasta 4, 40.000 caracteres cada una) en vez de las reuniones de
 * la empresa en resumen; ubica las TRES áreas, no solo las en juego (si se habló de Marketing, Marketing se llena); y
 * propone hipótesis «por explorar» para lo que no tiene una frase que lo respalde pero sí pistas. Lo lanza una persona
 * desde La escala: nunca corre solo ni en cada visita.
 *
 * La preventa de una ficha que NO es prospecto (24 nov, el TEC: «Ubicar con lo que ya sabemos», `conLoQueYaSabemos`) parte
 * de lo que ya sabemos de la empresa: sin sesiones con texto no falla, lee como la cuenta (las reuniones de la empresa en
 * resumen, la memoria y, si se eligió, el proyecto de contexto con su handoff, cuestionarios y cronograma); con sesiones,
 * lee las dos cosas, primero sus transcripciones (pesan más) y después la base en resumen. Hipótesis y tarjetas siguen.
 */
async function posicionarLaEscala(
  runId: string,
  exploracionId: string,
  d: { fila: FilaDeLaExploracion; estado: EstadoDeExploracion; escala: EscalaDelLienzo },
  opts: OpcionesDeLaCorrida,
) {
  const { fila } = d;
  await fase(runId, "Leyendo todo lo que Nexus sabe de la cuenta…");
  const { ctx, leido, hayDelCliente } = await loQueLeeUbicar(exploracionId, d, opts);
  let items: ItemPropuesto[] = [];
  let descartadas = 0;
  let tarjetas: TarjetasDeLaEscala | undefined;
  if (hayDelCliente) {
    await fase(runId, "Ubicando cada dimensión…");
    const respuesta = await conContextoDeIA(
      {
        agentSlug: AGENTE_DE_LA_EXPLORACION,
        agentRunId: runId,
        clientId: fila.clientId,
        triggeredByEmail: opts.triggeredByEmail,
        origen: "exploraciones/agente:posicionar",
      },
      () => getAnthropic().messages.create(pedidoDePosicionar(ctx)),
    );
    // Una respuesta cortada por el largo no se lee entera: mejor un error claro que una corrida «sin nada nuevo».
    if (respuesta.stop_reason === "max_tokens") throw new FalloDeLaExploracion("La respuesta del agente salió cortada. Vuelve a intentarlo.");
    const r = leerLaRespuestaDeUbicar(respuesta, ctx, runId);
    items = r.items;
    descartadas = r.descartadas;
    if (r.tarjetas) tarjetas = r.tarjetas;
  }
  await fase(runId, "Guardando lo propuesto…");
  /* `notas` (25 nov): qué notas del equipo leyó y cuándo (la fila que leyó: lo guardado hasta ahí entró). Una nota nueva, o
     editada después, avisa que hay que volver a ubicar. */
  const propuestos = await guardar(
    exploracionId,
    items,
    { leyo: leido.fuentes.map((f) => f.etiqueta), leidas: { sesiones: [], hubspot: [], documentos: [] }, foto: null, notas: leido.notasLeidas, notasEn: fila.updatedAt.toISOString(), ...(tarjetas ? { tarjetasDeLaEscala: tarjetas } : {}) },
    { runId, modo: "posicionar", automatica: false },
  );
  await prisma.agentRun.update({
    where: { id: runId },
    data: {
      status: "DONE",
      currentPhase: null,
      sourceSessionIds: leido.sesionesUsadas,
      output: JSON.stringify({ propuestos, descartadas, tarjetas: tarjetas ? Object.keys(tarjetas.porDimension).length : 0, fuentes: leido.fuentes.length, sinPistaDelCliente: !hayDelCliente, nadaNuevo: !hayDelCliente }),
    },
  });
}

/** La fila de una exploración como la lee el agente (`leerExploracion`). */
export type FilaDeLaExploracion = Extract<Awaited<ReturnType<typeof leerExploracion>>, { estado: "ok" }>["fila"];

/**
 * Lo que lee «Ubicar» y el pedido que arma, SIN llamar a la IA ni escribir nada: lo usan la corrida (`posicionarLaEscala`)
 * y el simulacro (scripts/simular-ubicar-la-escala.ts). `conLoQueYaSabemos`: la preventa de una ficha que no es prospecto,
 * que suma lo que ya sabemos de la empresa (24 nov). `hayDelCliente`: alguna fuente es palabra o hecho del cliente; sin
 * eso no se llama al modelo (sin una pista del cliente no hay nivel).
 */
export async function loQueLeeUbicar(
  exploracionId: string,
  d: { fila: FilaDeLaExploracion; estado: EstadoDeExploracion; escala: EscalaDelLienzo },
  opts: Pick<OpcionesDeLaCorrida, "ventaId" | "objetivo" | "proyectoDeContexto">,
): Promise<{ ctx: ContextoDelPedido & { objetivo: string }; leido: LoQueLeePosicionar; hayDelCliente: boolean; conLoQueYaSabemos: boolean }> {
  const { fila, estado, escala } = d;
  const esContenedor = fila.projectId
    ? (await prisma.project.findUnique({ where: { id: fila.projectId }, select: { serviceType: true } }))?.serviceType === SENTINEL_SERVICE_TYPE
    : false;
  const esPreventa = !fila.projectId;
  const conLoQueYaSabemos = esPreventa && partirDeLoQueYaSabemos(fila.client.kind);
  /* En la cuenta y en la preventa de un cliente, el proyecto de contexto (si se eligió uno) se lee como si fuera el suyo.
     Solo uno de esta empresa (invariante #1). */
  const contexto = esContenedor || conLoQueYaSabemos ? await proyectoDeContextoDeLaEmpresa(fila.clientId, opts.proyectoDeContexto) : null;
  const transcripciones = esPreventa
    ? await transcripcionesDeLaExploracion({
        exploracionId,
        clientId: fila.clientId,
        projectId: null,
        creadaEn: fila.createdAt,
        propuesta: estado.propuesta,
        leido: leerLoLeido(fila.test),
        sesiones: estado.contenido.sesiones,
        fuera: estado.contenido.fuera,
        elegidas: estado.contenido.reunionesElegidas,
      }).catch((e) => {
        console.error(`[exploraciones/agente] posicionar: no se pudieron leer las sesiones de ${exploracionId}`, e);
        throw new FalloDeLaExploracion("No se pudieron leer las reuniones de las sesiones. Vuelve a intentarlo en un rato.");
      })
    : null;
  /* Lo que promete el botón de un prospecto son las reuniones: sin ninguna con texto, no se gasta IA ni se cae a otras
     fuentes. En la de un cliente el botón promete lo que ya sabemos: sin sesiones, lee la base. */
  if (transcripciones && !transcripciones.fuentes.length && !conLoQueYaSabemos) {
    throw new FalloDeLaExploracion("Ninguna sesión de esta preventa tiene transcripción o notas todavía: cuando la tenga, vuelve a ubicar la escala.");
  }
  const conSesiones = !!transcripciones?.fuentes.length;
  // Con alguna sesión de diagnóstico, las sesiones pesan más que la base; con solo reuniones de trabajo, todo es base.
  const deDiagnostico = (transcripciones?.reuniones ?? []).some((r) => !r.deTrabajo);
  const leido = await fuentesParaPosicionar({
    clientId: fila.clientId,
    projectId: contexto ?? fila.projectId,
    esContenedor: esContenedor && !contexto,
    companyId: fila.client.hubspotCompanyId,
    ventaId: opts.ventaId ?? null,
    escala,
    // Un prospecto: solo sus sesiones. Un cliente: sus sesiones primero (si hay) y la base de la empresa en resumen.
    ...(transcripciones && (conSesiones || !conLoQueYaSabemos) ? { reuniones: transcripciones } : {}),
    ...(conLoQueYaSabemos ? { conLaBase: true, fuera: estado.contenido.fuera } : {}),
    // Lo que sabe el equipo (25 nov, Elías: «Puede fijar el nivel»): las notas de «Lo que sabes del cliente», N1, N2…
    notas: { notas: estado.contenido.notas, autores: estado.contenido.autoresDeLasNotas, exploracionId },
  });
  const objetivo =
    opts.objetivo ??
    (esContenedor
      ? "la cuenta entera (sin un proyecto en particular)"
      : fila.projectId
        ? "el proyecto"
        : conLoQueYaSabemos
          ? "la preventa de un cliente, con lo que ya sabemos de la empresa"
          : "la preventa");
  const ctx: ContextoDelPedido & { objetivo: string } = {
    modo: "leer",
    marco: marcoDe(fila.marco).clave,
    empresa: fila.client.name,
    industria: fila.client.industry,
    escala,
    // La preventa ubica las tres áreas: lo que se habló de Marketing llena Marketing aunque no esté en juego.
    areas: esPreventa ? [] : estado.areas,
    ...(esPreventa ? { conHipotesis: true, reuniones: transcripciones?.reuniones ?? [] } : {}),
    ...(conLoQueYaSabemos ? { loQueYaSabemos: deDiagnostico ? ("ademas" as const) : ("solo" as const) } : {}),
    perfil: estado.perfilCierre && estado.perfilDespues ? `venta ${estado.perfilCierre} · relación ${estado.perfilDespues}` : null,
    contenido: estado.contenido,
    fuentes: leido.fuentes,
    hoy: new Date().toISOString(),
    equipo: await nombresDelEquipo(),
    objetivo,
  };
  return { ctx, leido, hayDelCliente: leido.fuentes.some((f) => esFuenteDelCliente(f.id)), conLoQueYaSabemos };
}

/**
 * La respuesta de «Ubicar», leída: solo niveles (el pedido no pide otra cosa y, si llega, no se guarda) y la tarjeta de cada
 * dimensión, que sale de esta misma llamada (2026-11-08: la nueva reemplaza entera a la anterior).
 */
export function leerLaRespuestaDeUbicar(
  respuesta: Anthropic.Messages.Message,
  ctx: ContextoDelPedido,
  runId: string,
): { items: ItemPropuesto[]; descartadas: number; tarjetas: TarjetasDeLaEscala | null } {
  const r = leerLaRespuesta(respuesta, ctx, runId);
  const items = r.items.filter((it) => it.destino.tipo === "nivel");
  return {
    items,
    descartadas: r.descartadas + (r.items.length - items.length),
    tarjetas: r.tarjetas && Object.keys(r.tarjetas).length ? { porDimension: r.tarjetas, en: new Date().toISOString(), corridaId: runId } : null,
  };
}

/** Los nombres del equipo de Smarteam, de alta o de baja: el agente no los pone como gente del cliente. */
export async function nombresDelEquipo(): Promise<string[]> {
  const filas = await prisma.teamMember.findMany({ select: { name: true } }).catch(() => [] as { name: string }[]);
  return [...new Set(filas.map((f) => f.name.trim()).filter(Boolean))].slice(0, 80);
}

/**
 * Mientras se vende: a un prospecto o a una empresa que ya es cliente (Elías, 2026-10-08: Cicadex y
 * Grupo Servica), dentro de los seis meses del alta y antes de que la venta tenga un proyecto. Solo ahí
 * el agente lee solo: después, cada reunión de implementación dispararía una corrida (HubSpot y Claude)
 * contra el presupuesto automático, para siempre. El botón sigue a mano. En la de un cliente, además,
 * solo la reunión unida a una sesión (etapa A, 2026-10-09; reemplaza al filtro de Ventas:
 * `leerReunionNueva`, reuniones-de-hubspot.ts): las de sus proyectos en curso no la disparan. No se
 * aplica a la exploración de un proyecto: ahí lee sola la reunión que alguien unió a una sesión.
 */
export async function seVendeTodavia(exp: { clientId: string; createdAt: Date; client: { kind: string } }, ahora = new Date()): Promise<boolean> {
  if (exp.client.kind !== "PROSPECTO" && exp.client.kind !== "CLIENTE") return false;
  if (ahora.getTime() - exp.createdAt.getTime() > DIAS_DE_LECTURA_AUTOMATICA * 24 * 60 * 60 * 1000) return false;
  const yaHayProyecto = await prisma.project.count({ where: proyectoClasificableWhere({ clientId: exp.clientId, createdAt: { gte: exp.createdAt } }) });
  return yaHayProyecto === 0;
}

/**
 * La primera preparación lee sola las reuniones que ya estaban grabadas (Elías, 2026-10-07): una
 * preventa que se abría con reuniones ya hechas quedaba con las hipótesis de la preparación y las
 * reuniones «sin leer» hasta que alguien apretara el botón. Solo si el agente nunca leyó, mientras se
 * vende y si quedó algo con conversación sin leer (`hayQueLeerAlPreparar`) o una reunión de HubSpot que
 * ya ocurrió (la preparación la miró, pero solo la lectura la resume). Una sola lectura (las dos
 * reuniones de Meet más recientes): lo demás queda avisado «sin leer».
 */
async function leerLoQueYaHabia(exploracionId: string, huboReunionesEnHubspot: boolean, opts: OpcionesDeLaCorrida) {
  const lectura = await leerExploracion(exploracionId);
  if (lectura.estado !== "ok" || lectura.fila.archivadaEn) return;
  const fila = lectura.fila;
  const propuesta = leerPropuesta(fila.propuesta);
  if (propuesta.corridas.some((c) => c.modo === "leer")) return;
  if (!(await seVendeTodavia(fila))) return;
  if (!huboReunionesEnHubspot) {
    /* Solo lo de la exploración (etapa A): lo que sus sesiones (en un prospecto, también las que entraron
       solas) dejaron sin leer. Las de HubSpot no cuentan (las miró la preparación). */
    const contenido = estadoDesdeFila(fila).contenido;
    const sinLeer = await reunionesSinLeer({
      exploracionId,
      clientId: fila.clientId,
      creadaEn: fila.createdAt,
      propuesta,
      leido: leerLoLeido(fila.test),
      sesiones: contenido.sesiones,
      fuera: contenido.fuera,
      elegidas: contenido.reunionesElegidas,
    });
    if (!hayQueLeerAlPreparar(sinLeer.map((r) => ({ origen: r.origen, leida: false })))) return;
  }
  await lanzarCorrida(exploracionId, "leer", { triggeredByEmail: opts.triggeredByEmail, automatica: true });
}

/** Cuántas veces se continúa una respuesta que la búsqueda web dejó en pausa. */
const CONTINUACIONES_DE_LA_BUSQUEDA = 3;

/**
 * La radiografía de la empresa: una llamada con la búsqueda web de Anthropic y nuestra herramienta.
 * Si la búsqueda deja la respuesta en pausa, se continúa con lo que trajo (patrón del SDK).
 */
async function investigar(runId: string, fila: { clientId: string; client: { name: string; industry: string | null; hubspotCompanyId: string | null } }, opts: OpcionesDeLaCorrida) {
  const empresa = fila.client.hubspotCompanyId ? await leerEmpresa(fila.client.hubspotCompanyId) : null;
  const pedido = pedidoDeLaRadiografia({
    empresa: empresa?.nombre ?? fila.client.name,
    dominio: empresa?.dominio ?? null,
    industria: empresa?.industria ?? fila.client.industry,
    pais: empresa?.pais ?? null,
    hoy: hoyEnCostaRica(),
  });
  const contenido: Anthropic.Messages.ContentBlock[] = [];
  const mensajes = [...pedido.messages];
  for (let vuelta = 0; vuelta <= CONTINUACIONES_DE_LA_BUSQUEDA; vuelta++) {
    const respuesta = await conContextoDeIA(
      {
        agentSlug: AGENTE_DE_LA_EXPLORACION,
        agentRunId: runId,
        clientId: fila.clientId,
        triggeredByEmail: opts.triggeredByEmail,
        origen: "exploraciones/agente:radiografia",
      },
      () => getAnthropic().messages.create({ ...pedido, messages: mensajes }),
    );
    contenido.push(...respuesta.content);
    if (respuesta.stop_reason !== "pause_turn") break;
    // El servidor de Anthropic pausó las búsquedas: se reenvía lo que trajo y sigue donde quedó.
    mensajes.push({ role: "assistant", content: respuesta.content as unknown as Anthropic.Messages.ContentBlockParam[] });
  }
  return leerLaRadiografia(contenido, runId);
}

/**
 * El position statement del prospecto (K3, 2026-10-28; lib/exploraciones/posicionamiento.ts): la frase de la base, dos o
 * tres hechos de la investigación con su fuente y el frente que calza, validado contra la base. Sin frase en la base o
 * sin hechos, no llama al modelo y devuelve null: el anterior se borra (se armó con una base que ya no es la de hoy).
 */
async function armarElPosicionamiento(
  runId: string,
  fila: { clientId: string; client: { name: string } },
  investigado: { radiografia: Radiografia | null; contrataciones: ContratacionEncontrada[]; industria: string | null; datos: ValoresParaElPosicionamiento },
  opts: OpcionesDeLaCorrida,
): Promise<PosicionamientoDelProspecto | null> {
  const empresa = await empresaQueUsaNexus();
  if (!empresa) return null;
  const perfil = await perfilDe(empresa.id);
  const ctx = { empresa: fila.client.name, base: { frase: perfil.positionStatement, frentes: perfil.frentes }, hechos: hechosDisponibles(investigado) };
  if (!hayQuePedirlo(ctx)) return null;
  await fase(runId, "Armando su position statement…");
  const respuesta = await conContextoDeIA(
    {
      agentSlug: AGENTE_DE_LA_EXPLORACION,
      agentRunId: runId,
      clientId: fila.clientId,
      triggeredByEmail: opts.triggeredByEmail,
      origen: "exploraciones/agente:posicionamiento",
    },
    () => getAnthropic().messages.create(pedidoDelPosicionamiento(ctx)),
  );
  return validarElPosicionamiento(entradaDeLaRespuesta(respuesta.content), ctx, { corridaId: runId });
}

/**
 * Los casos de uso: el agente parte del catálogo de Smarteam (lib/casos-de-uso, los que tocan las áreas en juego)
 * y propone uno propio solo si ninguno calza, a partir de dónde parece estar cada equipo, lo que le falta y sus
 * metas. Cada tanda no repite lo que ya está ni lo que el vendedor descartó. No lee HubSpot. Desde el 2026-12-02 lee las
 * minutas de la preventa, con el demo de HubSpot primero, y trae como mucho los casos que faltan para el tope de 6.
 * Desde el 2026-11-08 arma cada caso con actividades de la biblioteca y propone el argumento de valor, con lo que ya se
 * leyó de las reuniones (sus resúmenes), los hallazgos y «Lo que ya sabemos». Con `regenerar`, vuelve a armar los elegidos.
 */
async function proponerCasos(
  runId: string,
  exploracionId: string,
  ex: {
    fila: FilaParaLasReuniones & { client: { name: string } };
    estado: EstadoDeExploracion;
    escala: EscalaDelLienzo;
    general: Escala;
  },
  opts: OpcionesDeLaCorrida,
) {
  if (ex.estado.areas.length === 0) throw new FalloDeLaExploracion("Elige primero las áreas en juego: los casos de uso se proponen por área.");
  if (!laEscalaTieneBase(ex.estado)) {
    throw new FalloDeLaExploracion("Todavía no hay sobre qué basarlos: los casos de uso se proponen cuando la escala tenga sus primeros niveles (el diagnóstico o la primera reunión).");
  }
  await fase(runId, "Mirando dónde está cada equipo…");
  const regenerar = opts.regenerar === true;
  const revisar = !regenerar && opts.revisar === true;
  /* Lo que confirmó el equipo y lo que aceptó el cliente (23 nov): pesa más que lo estimado. Y desde el 2026-12-02 las
     minutas de la preventa, con el demo de HubSpot primero (minutasRecientes, del chokepoint de sesiones: invariante 1). */
  const [confirmado, reuniones] = await Promise.all([loConfirmadoParaLosCasos(exploracionId, ex.fila.clientId), minutasRecientes(ex.fila, ex.estado)]);
  const ctx = { ...contextoDeLosCasos(ex, { regenerar, revisar }), confirmado, reuniones };
  if (!regenerar && !revisar && cupoDeCasos(ctx.ocupados ?? 0) === 0) {
    throw new FalloDeLaExploracion(
      `La lista ya tiene ${MAX_CASOS_DE_LA_PREVENTA} casos, el tope. Quita o descarta uno para pedir otra sugerencia, o usa «Revisar» para ver si alguno cambió.`,
    );
  }
  await fase(
    runId,
    regenerar ? "Volviendo a armar los casos con la biblioteca de actividades…" : revisar ? "Revisando los casos con lo que se sabe hoy…" : "Pensando qué casos de uso sugerir y por qué…",
  );
  /* 2026-11-09 (lib/casos-de-uso/lectura-del-consultor.ts): con la lectura del consultor escrita, en paralelo, otra
     llamada la ordena por departamento y busca en las transcripciones lo que se le pasó. Si falla, queda la de antes. */
  const [respuesta, lectura] = await Promise.all([
    conContextoDeIA(
      {
        agentSlug: AGENTE_DE_LA_EXPLORACION,
        agentRunId: runId,
        clientId: ex.fila.clientId,
        triggeredByEmail: opts.triggeredByEmail,
        origen: "exploraciones/agente:casos",
      },
      () => getAnthropic().messages.create(pedidoDeCasos(ctx)),
    ),
    regenerar
      ? Promise.resolve(undefined)
      : leerLaLecturaDelConsultor(runId, ex, opts).catch((e) => {
          console.error("[exploraciones/agente] la lectura del consultor falló; queda la de antes", e);
          return undefined;
        }),
  ]);
  /* Cortada por el tope, la lista llega a medias: al regenerar se apartarían las sugerencias de antes y volverían pocas
     (revisión del 2026-11-08). Se avisa y no se guarda nada. */
  if (respuesta.stop_reason === "max_tokens") {
    throw new FalloDeLaExploracion("La respuesta del agente salió cortada (demasiados casos para una vez). No se cambió nada: vuelve a intentarlo, o quita algún caso elegido antes de regenerar.");
  }
  const r = leerLosCasos(respuesta, ctx, runId);
  // «Revisar»: lo que dijo de los que ya estaban. Solo se cuenta: lo elegido no se toca.
  const cambios = leerLaRevision(respuesta, ctx);
  /* El argumento de valor, en una llamada APARTE con lo interno de la preventa (pedidoDelValor): la de los casos no lo
     ve, porque escribe lo que llega al cliente. Si falla, los casos se guardan igual, sin argumento. Desde el 2026-11-08
     solo en «Regenerar» (que arma actividades): al sugerir, el valor llega al aceptar el caso, con su personalización. */
  let items = r.items;
  if (items.length && regenerar) {
    await fase(runId, "Pensando cómo subir el ticket de cada caso…");
    const cv = contextoDelValor(ex.estado, ctx.exploracion, ex.fila.client.name, items);
    try {
      const rv = await conContextoDeIA(
        { agentSlug: AGENTE_DE_LA_EXPLORACION, agentRunId: runId, clientId: ex.fila.clientId, triggeredByEmail: opts.triggeredByEmail, origen: "exploraciones/agente:casos-valor" },
        () => getAnthropic().messages.create(pedidoDelValor(cv)),
      );
      items = conElValor(items, leerElValor(rv, cv));
    } catch (e) {
      console.error("[exploraciones/agente] el argumento de valor falló; los casos se guardan sin él", e);
    }
  }
  /* Décima vuelta (2026-11-08, lib/casos-de-uso/orden.ts): el orden de TODA la lista del paso (los elegidos, los
     sugeridos y los de la escala), en una llamada aparte que sí lee lo interno y las minutas. Si falla, se guarda lo
     demás y queda el orden de antes. */
  let orden: OrdenDeLosCasos | null = null;
  if (!regenerar) {
    await fase(runId, "Ordenando la lista con todo lo que se sabe de la empresa…");
    try {
      orden = await ordenarLosCasos({
        runId,
        fila: ex.fila,
        estado: ex.estado,
        escala: ex.escala,
        pendientes: pendientesVigentes(ex.estado, ex.general, ex.escala),
        nuevos: items,
        email: opts.triggeredByEmail,
        agentSlug: AGENTE_DE_LA_EXPLORACION,
      });
    } catch (e) {
      console.error("[exploraciones/agente] el orden de los casos falló; se guarda lo demás con el orden de antes", e);
    }
  }
  await fase(runId, "Guardando lo propuesto…");
  const propuestos = await guardar(
    exploracionId,
    items,
    {
      leyo: regenerar
        ? ["Dónde está cada equipo en la escala", "Lo que el cliente contó en las reuniones", "La biblioteca de casos y de actividades"]
        : ["Dónde está cada equipo en la escala", "Lo que el cliente contó en las reuniones", "El catálogo de casos de uso"],
      leidas: { sesiones: [], hubspot: [], documentos: [] },
      foto: null,
    },
    {
      runId,
      modo: "casos",
      automatica: false,
      regenerar,
      revision: { en: new Date().toISOString(), corridaId: runId, huella: huellaDeLoQueLee(ctx.exploracion, ex.estado.areas), revisada: revisar, cambios },
      orden,
      lectura,
    },
  );
  await prisma.agentRun.update({
    where: { id: runId },
    data: { status: "DONE", currentPhase: null, output: JSON.stringify({ propuestos, descartadas: r.descartadas, nadaNuevo: false, regenerar, revisar, cambios: cambios.length }) },
  });
}

/**
 * «La lectura del consultor» (2026-11-09, lib/casos-de-uso/lectura-del-consultor.ts): lo que dijo, por departamento, y lo
 * que se le pasó con su cita. null si no escribió nada (borra la de antes: ya no hay lectura que mostrar).
 * ⛔ Invariante 1: las transcripciones salen de `transcripcionesDeLaExploracion` (chokepoint de sesiones de su empresa).
 */
async function leerLaLecturaDelConsultor(
  runId: string,
  ex: { fila: FilaParaLasReuniones & { client: { name: string } }; estado: EstadoDeExploracion; escala: EscalaDelLienzo },
  opts: OpcionesDeLaCorrida,
): Promise<LecturaDelConsultor | null> {
  const texto = textoDeLaLectura(ex.estado.contenido.notas);
  if (!texto) return null;
  const c = ex.estado.contenido;
  const { fuentes } = await transcripcionesDeLaExploracion(
    {
      exploracionId: ex.fila.id,
      clientId: ex.fila.clientId,
      projectId: ex.fila.projectId,
      creadaEn: ex.fila.createdAt,
      propuesta: ex.estado.propuesta,
      leido: leerLoLeido(ex.fila.test),
      sesiones: c.sesiones,
      fuera: c.fuera,
      elegidas: c.reunionesElegidas,
    },
    { cuantas: SESIONES_DE_LA_LECTURA, caracteres: CARACTERES_DE_LA_LECTURA },
  );
  const ctx: ContextoDeLaLectura = {
    empresa: ex.fila.client.name,
    texto,
    areas: ex.escala.areas.filter((a) => ex.estado.areas.includes(a.id)).map((a) => ({ id: a.id, nombre: a.nombre })),
    fuentes,
  };
  const respuesta = await conContextoDeIA(
    { agentSlug: AGENTE_DE_LA_EXPLORACION, agentRunId: runId, clientId: ex.fila.clientId, triggeredByEmail: opts.triggeredByEmail, origen: "exploraciones/agente:casos-lectura" },
    () => getAnthropic().messages.create(pedidoDeLaLectura(ctx)),
  );
  return leerLaLectura(respuesta, ctx, runId);
}

/**
 * La huella de lo que leería hoy el agente de casos (lib/casos-de-uso/personalizar.ts): si es otra que la de su última
 * mirada, cambió la escala o lo que se sabe del cliente, y el paso lo avisa arriba.
 */
export function huellaDeLosCasosHoy(ex: { estado: EstadoDeExploracion; escala: EscalaDelLienzo; general: Escala }): string {
  return huellaDeLoQueLee(exploracionParaLosCasos(ex.estado, ex.escala, pendientesVigentes(ex.estado, ex.general, ex.escala)), ex.estado.areas);
}

/** Lo que lee la llamada del argumento de valor: lo de los casos, más lo interno de la preventa. */
export function contextoDelValor(estado: EstadoDeExploracion, exploracion: string, empresa: string, items: readonly ItemPropuesto[]): ContextoDelValor {
  return {
    empresa,
    exploracion,
    interno: loQueSeSabeParaElValor(estado),
    casos: items.flatMap((it) => {
      if (it.destino.tipo !== "casoDeUso") return [];
      const v = it.valor as CasoDeUsoElegido;
      return [{ id: it.destino.useCaseId, titulo: v.titulo, actividades: (v.actividades ?? []).map((a) => (a.veces > 1 ? `${a.nombre} ×${a.veces}` : a.nombre)) }];
    }),
  };
}

/**
 * Lo que lee el agente de casos (exportado para el simulacro de scripts/simular-casos-de-uso.ts).
 *   - Sugerir (sin opciones, desde el 2026-11-08): qué casos y por qué. SIN la biblioteca de actividades: las arma la
 *     personalización al aceptar cada caso (lib/casos-de-uso/personalizar.ts). Pide la mitad y tarda menos.
 *   - `revisar`: lo mismo, más los casos que ya están con su id, para que diga cuáles cambian o ya no hacen falta.
 *   - `regenerar` (el de antes, ya sin botón en la pantalla): vuelve a armar los elegidos con la biblioteca, y las
 *     sugerencias sin armar no cuentan como «ya están» (se van a reemplazar).
 */
export function contextoDeLosCasos(
  ex: { fila: { client: { name: string } }; estado: EstadoDeExploracion; escala: EscalaDelLienzo; general: Escala },
  o: { regenerar?: boolean; revisar?: boolean } = {},
): ContextoDeCasos {
  const regenerar = o.regenerar === true;
  const pendientes = pendientesVigentes(ex.estado, ex.general, ex.escala);
  /* 2026-11-09 (capas.ts): sin lo que no calza con su CRM de hoy (reactivar un HubSpot que no tiene, migrar al que ya
     usa), salvo lo que ya está elegido: «Regenerar» lo rearmaría sin su ficha (revisión del 2026-11-09). */
  const noCalzan = casosQueNoCalzanConSuCrm(suHubspotDe(ex.estado));
  const catalogo = casosParaLasAreas(ex.estado.areas).filter((c) => !noCalzan.has(c.id) || `cat-${c.id}` in ex.estado.contenido.casosDeUso);
  const porDefecto: Record<string, ActividadDelCaso[]> = {};
  if (regenerar)
    for (const c of catalogo) {
      const a = actividadesDelCaso(c.id);
      if (a) porDefecto[c.id] = actividadesPorDefecto(a);
    }
  const elegidos = Object.entries(ex.estado.contenido.casosDeUso);
  const sugeridos = pendientes.filter((it) => it.destino.tipo === "casoDeUso" && !((it.destino as { useCaseId: string }).useCaseId in ex.estado.contenido.casosDeUso));
  const revisar = o.revisar
    ? [
        ...elegidos.map(([useCaseId, c]) => ({ useCaseId, titulo: c.titulo, elegido: true, porQue: porQueDelCaso(c) })),
        ...sugeridos.map((it) => {
          const c = it.valor as CasoDeUsoElegido;
          return { useCaseId: (it.destino as { useCaseId: string }).useCaseId, titulo: c.titulo, elegido: false, porQue: porQueDelCaso(c) };
        }),
      ]
    : [];
  const pendientesQueSiguen = pendientes.filter((it) => it.destino.tipo === "casoDeUso" && (!regenerar || !!(it.valor as { armado?: string }).armado));
  return {
    empresa: ex.fila.client.name,
    edicion: ex.escala.edicion?.nombre ?? "escala general",
    areas: ex.escala.areas
      .filter((a) => ex.estado.areas.includes(a.id))
      .map((a) => ({ id: a.id, nombre: a.nombre, dimensiones: a.dimensiones.filter((d) => d.aplica).map((d) => ({ id: d.id, nombre: d.nombre })) })),
    exploracion: exploracionParaLosCasos(ex.estado, ex.escala, pendientes),
    // Con el nombre de hoy: lo guardado antes del 2026-11-06 puede traer el nombre viejo de un caso renombrado, y el
    // agente lo vería libre y lo volvería a proponer (comparar es por nombre).
    // Un caso del catálogo con el título adaptado a la empresa (2026-11-08) va con los dos: el agente compara por nombre.
    yaEstan: [
      ...Object.entries(ex.estado.contenido.casosDeUso).flatMap(([id, c]) => titulosDelCaso(id, c)),
      ...pendientesQueSiguen.flatMap((it) => titulosDelCaso((it.destino as { useCaseId: string }).useCaseId, it.valor as CasoDeUsoElegido)),
    ],
    // Una tanda más sigue el plan que ya está; «Regenerar» lo vuelve a armar entero, desde el paso 1.
    ultimoPaso: ultimoPasoDelPlan([...Object.values(ex.estado.contenido.casosDeUso), ...pendientesQueSiguen.map((it) => it.valor as CasoDeUsoElegido)], regenerar),
    descartados: ex.estado.contenido.casosDescartados.map(tituloVigente),
    instrucciones: bloqueDeLaLectura(ex.estado.contenido.notas),
    // 2026-11-09 (lib/casos-de-uso/capas.ts): la casa de cada área, su negocio y lo que ya está en la lista (con su id).
    casa: (() => {
      const { hubspot, casa } = casaConLoPendiente(ex.estado, ex.escala, pendientes);
      return casaParaElAgente(casa, hubspot, (l) => ex.escala.niveles.find((n) => n.letra === l)?.nombre ?? l);
    })(),
    negocio: negocioParaLosCasos(ex.estado),
    // 2026-12-02 (reglas-de-la-sugerencia.ts): el tope de 6 cuenta los elegidos y los sugeridos que siguen (al regenerar,
    // `pendientesQueSiguen` ya deja afuera las sugerencias sin armar, que quedan aparte).
    ocupados: new Set([...Object.keys(ex.estado.contenido.casosDeUso), ...pendientesQueSiguen.map((it) => (it.destino as { useCaseId: string }).useCaseId)]).size,
    enLaLista: candidatosAlOrden(ex.estado, ex.escala, pendientes, []).map((c) => ({ id: c.id, titulo: c.titulo })),
    catalogo,
    ...(regenerar ? { biblioteca: bibliotecaLigera(bibliotecaDeActividades()), porDefecto } : {}),
    ...(revisar.length ? { revisar } : {}),
    ...(regenerar
      ? {
          rearmar: Object.entries(ex.estado.contenido.casosDeUso).map(([id, c]) => ({
            id,
            // Renombrado por el vendedor (2026-12-02), su nombre se queda.
            titulo: c.tituloDelCatalogo || c.renombrado ? c.titulo : (casoDeLaPreventa(id)?.titulo ?? tituloVigente(c.titulo)),
            ...(c.tituloDelCatalogo ? { tituloDelCatalogo: c.tituloDelCatalogo } : {}),
            areaId: c.areaId,
            actividades: actividadesDelElegido(c, porDefecto[casoDeLaPreventa(id)?.id ?? ""]),
          })),
        }
      : {}),
  };
}

/** Las fuentes que bastan para saber qué hace la empresa: la ficha, los contactos, los negocios, el test y la actividad reciente, recortadas. */
function fuentesParaLaIndustria(leido: LoQueSeLeyo) {
  const deLaEmpresa = leido.fuentes.filter((f) => /^(E0|W0|C0|D0|T\d+)$/.test(f.id));
  const actividad = leido.fuentes.filter((f) => /^H\d+$/.test(f.id)).slice(0, 6);
  return [...deLaEmpresa, ...actividad].map((f) => ({ ...f, texto: f.texto.slice(0, 1500) }));
}

/**
 * Lo que la preparación deja hecho SOLA, antes de pensar las hipótesis: la industria (la edición de
 * la escala) y su perfil, mientras el vendedor no los haya tocado; el área del test, si no había
 * ninguna; el país y el tamaño de la empresa, si estaban vacíos. Devuelve el estado nuevo, o null si
 * no cambió nada. Una falla al elegir la industria no frena la preparación: sigue con la que había.
 */
async function armarLoQueVaSolo(
  runId: string,
  exploracionId: string,
  ex: { fila: { clientId: string; client: { name: string } }; estado: EstadoDeExploracion; escala: EscalaDelLienzo; general: Escala; leido: LoQueSeLeyo },
  opts: OpcionesDeLaCorrida,
): Promise<EstadoDeExploracion | null> {
  let industria: Awaited<ReturnType<typeof leerLaIndustria>> = null;
  /* Se pregunta mientras el vendedor no la haya elegido, o si la eligió pero todavía no hay una
     sugerida a la que pueda volver con «Restablecer». */
  const sinSugerida = !ex.estado.contenido.edicionElegida?.sugerida;
  if ((!industriaDelVendedor(ex.estado) || sinSugerida) && ex.general.ediciones.length > 0) {
    await fase(runId, "Eligiendo la industria…");
    const pregunta = (p: EscalaDelLienzo["perfil"]["cierre"]) => (p ? `${p.pregunta}: ${p.opciones.map((o) => `${o.nombre} (${o.definicion})`).join("; ")}` : null);
    const ctx = {
      empresa: ex.fila.client.name,
      ediciones: ex.escala.ediciones,
      perfil: { cierre: pregunta(ex.escala.perfil.cierre), despues: pregunta(ex.escala.perfil.despues) },
      fuentes: fuentesParaLaIndustria(ex.leido),
    };
    if (ctx.fuentes.length > 0) {
      try {
        const respuesta = await conContextoDeIA(
          {
            agentSlug: AGENTE_DE_LA_EXPLORACION,
            agentRunId: runId,
            clientId: ex.fila.clientId,
            triggeredByEmail: opts.triggeredByEmail,
            origen: "exploraciones/agente:industria",
          },
          () => getAnthropic().messages.create(pedidoDeLaIndustria(ctx)),
        );
        industria = leerLaIndustria(respuesta, ctx);
      } catch (e) {
        console.error(`[exploraciones/agente] no se pudo elegir la industria de ${exploracionId}`, e);
      }
    }
  }

  const habituales = Object.fromEntries(ex.general.ediciones.map((e) => [e.slug, e.perfilHabitual]));
  const areasDelTest = [...new Set(ex.leido.tests.map((t) => t.resultado.areaId))].filter((id) => ex.general.areas.some((a) => a.id === id));
  const nombreDeArea = (id: string) => ex.escala.areas.find((a) => a.id === id)?.nombre ?? id;

  return escribirLoQueVaSolo(exploracionId, (actual) => {
    let e = actual;
    // Se vuelve a mirar con la fila bloqueada: si el vendedor eligió mientras tanto, manda lo suyo.
    if (industria) {
      const perfil = industria.edicion ? habituales[industria.edicion] : industria.perfil;
      const sugerida = {
        edicion: industria.edicion,
        cierre: perfil?.cierre ?? null,
        despues: perfil?.despues ?? null,
        por: "agente" as const,
        ...(industria.razon ? { razon: industria.razon } : {}),
      };
      e = industriaDelVendedor(e)
        ? // La eligió el vendedor: no se toca, pero queda la sugerida para poder volver a ella.
          { ...e, contenido: { ...e.contenido, edicionElegida: { por: "vendedor", sugerida } } }
        : {
            ...e,
            edicion: industria.edicion,
            ...(perfil ? { perfilCierre: perfil.cierre, perfilDespues: perfil.despues } : {}),
            contenido: { ...e.contenido, edicionElegida: { por: "agente", razon: industria.razon, sugerida } },
          };
    }
    if (e.areas.length === 0 && areasDelTest.length > 0) {
      e = {
        ...e,
        areas: areasDelTest,
        contenido: {
          ...e.contenido,
          razonesDeAreas: { ...Object.fromEntries(areasDelTest.map((id) => [id, `Hizo el test de ${nombreDeArea(id)}`])), ...e.contenido.razonesDeAreas },
        },
      };
    }
    const m = e.contenido.medicion;
    const pais = !m.pais && ex.leido.empresa?.pais ? ex.leido.empresa.pais.slice(0, 80) : null;
    const personas = !m.personasEmpresa && ex.leido.empresa?.empleados ? ex.leido.empresa.empleados.slice(0, 40) : null;
    if (pais || personas) {
      e = { ...e, contenido: { ...e.contenido, medicion: { ...m, ...(pais ? { pais } : {}), ...(personas ? { personasEmpresa: personas } : {}) } } };
    }
    return e;
  }, ex.general);
}

/**
 * Escribe lo que va solo con la fila BLOQUEADA y releída, y sube la versión (es un cambio de lo
 * confirmado: si el vendedor tenía la pantalla abierta, su próximo cambio recarga en vez de pisar).
 * Lo pendiente que quedó sin dónde ir con la industria nueva se cuenta como inválido en la pantalla,
 * como siempre (`destinoValido`).
 */
async function escribirLoQueVaSolo(
  exploracionId: string,
  cambio: (e: EstadoDeExploracion) => EstadoDeExploracion,
  general: Escala,
): Promise<EstadoDeExploracion | null> {
  return prisma.$transaction(async (tx) => {
    await bloquearFila(tx, exploracionId);
    const fila = await tx.exploracionDeVenta.findUnique({
      where: { id: exploracionId },
      select: {
        contenido: true,
        propuesta: true,
        areas: true,
        edicion: true,
        perfilCierre: true,
        perfilDespues: true,
        responsableEmail: true,
        archivadaEn: true,
      },
    });
    if (!fila || fila.archivadaEn) return null;
    const antes = estadoDesdeFila(fila);
    const despues = cambio(antes);
    if (!cambioLoConfirmado(antes, despues)) return null;
    // Una edición que la escala publicada ya no trae no se escribe (la lista cerrada del pedido lo evita; esto lo asegura).
    if (despues.edicion !== null && !general.ediciones.some((e) => e.slug === despues.edicion)) return null;
    await tx.exploracionDeVenta.update({ where: { id: exploracionId }, data: { ...datosParaGuardar(despues), version: { increment: 1 } } });
    return despues;
  });
}

/**
 * La guía de la PRÓXIMA reunión (lib/exploraciones/guia.ts): el código elige qué cubre (las tarjetas
 * vacías del resumen y hasta 4 dimensiones sin evidencia) y el agente escribe las preguntas, las
 * repreguntas y las objeciones. Lee la exploración de nuevo: corre después de guardar lo propuesto.
 * Devuelve cuántas preguntas armó (0 si el agente no devolvió nada que sirva: queda la de base).
 */
async function armarGuia(runId: string, exploracionId: string, opts: OpcionesDeLaCorrida, registrar: boolean): Promise<number> {
  const { armada, extras, extrasFallaron, ctx, clientId } = await pedirLaGuia(runId, exploracionId, opts);
  /* Otra guía arrancó después que esta (una lectura terminó mientras esta corría): esta quedó vieja y no se guarda, para
     no pisar la más nueva (revisión del 2026-11-08). */
  const ultimaGuia = await ultimaCorrida(exploracionId, clientId, prisma, "guia");
  if (ultimaGuia && ultimaGuia.id !== runId) return armada?.guia.preguntas.length ?? 0;
  // Sin guía que sirva igual quedan los hallazgos y lo que Nexus necesita saber (2026-11-08).
  // Se guarda como la de su sesión, si la próxima está planeada: así su «antes» queda aunque pase.
  await guardarGuia(exploracionId, armada?.guia ?? null, registrar ? { runId, automatica: opts.automatica === true } : null, ctx.proxima.sesionId ?? null, extrasFallaron ? undefined : { ...extras, runId });
  // Ni guía ni preguntas: es una falla, y así lo dice el aviso (no «dice qué necesita saber», que no hay nada).
  if (!armada && !extras.preguntas.length) throw new FalloDeLaExploracion("Nexus no pudo armar una guía que sirva. Vuelve a intentarlo.");
  return armada?.guia.preguntas.length ?? 0;
}

/**
 * Arma la guía de la próxima sesión SIN guardarla: el contexto (con lo que ya sabemos y el plan en la preventa), el
 * pedido al agente y la lectura, con el reintento en tuteo. Lo usan `armarGuia` y el script que mide la guía nueva
 * contra la vieja (scripts/medir-guia-de-preventa.ts). Solo lee la base; la llamada queda en el medidor.
 */
export async function armarLaGuiaSinGuardar(
  runId: string | null,
  exploracionId: string,
  opts: Pick<OpcionesDeLaCorrida, "triggeredByEmail" | "instruccion">,
): Promise<{ guia: GuiaDeLaSesion; ctx: ReturnType<typeof contextoDeLaGuia>; preguntas: PreguntaParaMostrar[]; extras: LoDeLaExploracionEnLaGuia } | null> {
  const { armada, extras } = await pedirLaGuia(runId, exploracionId, opts);
  return armada ? { ...armada, extras } : null;
}

/**
 * El pedido de la guía y su lectura: la guía (null si no vino nada que sirva) y lo que la misma llamada dice de la
 * exploración entera (los hallazgos, el ajuste al objetivo y lo que le falta saber, 2026-11-08). Espera UNA cosa: el
 * objetivo de la sesión aceptado por el vendedor (cuarta vuelta, 2026-11-08); el de la exploración es el de Smarteam.
 */
async function pedirLaGuia(
  runId: string | null,
  exploracionId: string,
  opts: Pick<OpcionesDeLaCorrida, "triggeredByEmail" | "instruccion">,
): Promise<{
  armada: { guia: GuiaDeLaSesion; ctx: ReturnType<typeof contextoDeLaGuia>; preguntas: PreguntaParaMostrar[] } | null;
  extras: LoDeLaExploracionEnLaGuia;
  /** La llamada de lo de la exploración falló: `extras` viene vacío y no se guarda. */
  extrasFallaron: boolean;
  ctx: ReturnType<typeof contextoDeLaGuia>;
  clientId: string;
}> {
  const { fila, estado, escala, posiciones, loLeido, marco, ctx: ctxBase, ahora, automaticas } = await contextoParaLaGuia(exploracionId);
  /* «Editar con IA» (décima vuelta): la instrucción de quien lleva la sesión, con la guía de ahora como base. Sin una nueva,
     la que ya tenía la guía de la sesión se conserva (`instruccionDeLaGuia`). */
  // La que la pantalla muestra para la sesión (`useGuiaDeLaSesion`): la suya o, si todavía no tiene, la general.
  const actualDeLaSesion = (ctxBase.proxima.sesionId ? estado.propuesta.guias[ctxBase.proxima.sesionId] : undefined) ?? estado.propuesta.guia;
  const { ctx, instruccion } = conLaInstruccion(ctxBase, opts.instruccion, actualDeLaSesion);
  /* El objetivo de la sesión lo decide el vendedor (Elías, 2026-11-08, cuarta vuelta): sin uno aceptado o escrito no se
     arma la guía. Es su instrucción para estructurar la sesión, y la de más peso del pedido. */
  if (!objetivoAceptado(ctx.contextoDeLaSesion?.objetivo)) throw new FalloDeLaExploracion(FALTA_EL_OBJETIVO_DE_LA_SESION);
  const ia = { agentSlug: AGENTE_DE_LA_EXPLORACION, agentRunId: runId, clientId: fila.clientId, triggeredByEmail: opts.triggeredByEmail };
  /* Más rápida (2026-11-08, Elías: «tarda mucho haciendo la guía»; medido: unos 95 s): la guía llega por streaming y la fase
     dice en qué bloque va; los hallazgos y lo que le falta saber a Nexus van en su propia llamada, en paralelo, y si esa
     falla la guía queda igual. «Para profundizar» se pide al abrir cada bloque (profundizar-server.ts). */
  const deLaExploracion = conContextoDeIA({ ...ia, origen: "exploraciones/agente:guia-hallazgos" }, () =>
    // Con tope propio (revisión del 8 nov): la guía ya escrita no puede quedar esperando a esta llamada.
    // Sin la instrucción de «Editar con IA» (revisión de la décima vuelta): es sobre la guía, no sobre los hallazgos.
    getAnthropic().messages.create(pedidoDeLoDeLaExploracion(ctxBase), { timeout: 60_000, maxRetries: 1 }),
  ).catch(
    (e: unknown) => {
      console.error("[exploraciones/agente] los hallazgos de la guía fallaron; la guía sigue", e);
      return null;
    },
  );
  let ultimaFase: string | null = null;
  const pedir = () =>
    conContextoDeIA({ ...ia, origen: "exploraciones/agente:guia" }, () => {
      const stream = getAnthropic().messages.stream(pedidoDeLaGuia(ctx));
      if (runId)
        stream.on("inputJson", (_parcial, foto) => {
          const texto = faseDeLaGuiaParcial(foto);
          // Solo cuando cambia (un bloque nuevo o su título): una escritura cada tanto, no una por token.
          if (texto && texto !== ultimaFase) {
            ultimaFase = texto;
            void fase(runId, texto);
          }
        });
      return stream.finalMessage();
    });
  // Si la guía falla, no se espera a la otra llamada: el aviso del error sale ya (la otra termina sola).
  let respuesta: Anthropic.Messages.Message = await pedir();
  /* Cortada por el tope de largo (revisión del 8 nov): leerla guardaría los bloques completos con el último como cierre,
     aunque no lo sea. Mejor decirlo. */
  if (respuesta.stop_reason === "max_tokens") throw new FalloDeLaExploracion("La guía salió cortada: vuelve a intentarlo.");
  let guia = leerLaGuiaDelAgente(respuesta, ctx, runId, ahora);
  if (runId && guia) await fase(runId, "Juntando la guía con lo que se sabe de la exploración…");
  const respuestaDeLaExploracion = await deLaExploracion;
  /* Si esa llamada falló, `extrasFallaron`: no se guarda nada de lo de la exploración (ni se borran las preguntas que le
     quedaban a Nexus), en vez de guardar una lista vacía. */
  const extrasFallaron = !respuestaDeLaExploracion;
  const extras = leerLoDeLaExploracion(respuestaDeLaExploracion ?? respuesta, ctx);
  if (!guia) return { armada: null, extras, extrasFallaron, ctx, clientId: fila.clientId };
  /* El vendedor lee la guía en voz alta: tiene que estar en tuteo. La de CreditForce (2026-10-01) salió
     en voseo («vivís», «podés») porque las fuentes lo estaban: si pasa, se pide una vez más avisándolo. */
  /* La agenda (2026-11-06) además pide preguntas abiertas y de una sola cosa: si salen cerradas o dobles, va en el mismo
     reintento. Una sola vez, y se queda la que tenga menos problemas. */
  const problemas = (g: GuiaDeLaSesion) => ({ voseo: voseoEnLaGuia(g), cerradas: g.agenda ? preguntasQueNoCumplen(g.agenda) : [] });
  const antes = problemas(guia);
  /* Desde el 2026-11-08 no se pide la guía entera otra vez (tardaba unos 100 segundos más, y saltaba casi siempre): se
     reescriben solo los textos con problema (lib/exploraciones/arreglo-de-la-guia.ts). Si el arreglo falla, queda la
     primera, como cuando el reintento no mejoraba nada. */
  const textos = antes.voseo.length || antes.cerradas.length ? textosAArreglar(respuesta, antes.cerradas, antes.voseo) : [];
  if (textos.length) {
    if (runId) await fase(runId, "Revisando que las preguntas queden abiertas y en tuteo…");
    try {
      const respuestaDelArreglo = await conContextoDeIA(
        { agentSlug: AGENTE_DE_LA_EXPLORACION, agentRunId: runId, clientId: fila.clientId, triggeredByEmail: opts.triggeredByEmail, origen: "exploraciones/agente:guia-arreglo" },
        // Con tope propio: un arreglo colgado no puede devolver la espera que se ganó.
        () => getAnthropic().messages.create(pedidoDelArreglo(textos), { timeout: 45_000, maxRetries: 1 }),
      );
      const respuestaOtra = aplicarElArreglo(respuesta, leerElArreglo(respuestaDelArreglo, textos));
      const otra = respuestaOtra === respuesta ? null : leerLaGuiaDelAgente(respuestaOtra, ctx, runId, ahora);
      const despues = otra ? problemas(otra) : null;
      if (otra && despues && despues.voseo.length <= antes.voseo.length && despues.voseo.length + despues.cerradas.length < antes.voseo.length + antes.cerradas.length) {
        guia = otra;
        respuesta = respuestaOtra;
      }
    } catch (e) {
      console.error("[exploraciones/agente] el arreglo de la guía falló; queda la primera", e);
    }
  }
  // Lo que va a ver el vendedor: las preguntas del plan, con la de respaldo donde el agente repitió lo sabido.
  // La guía recién armada: cuenta todo lo leído (sin `hasta`).
  const plan = ctx.saber ? planDeLaGuiaDeLaSesion(estado, loLeido.tests, escala, posiciones, ctx.proxima.sesionId ?? null, marco, { automaticas }) : null;
  // Con qué objetivo se armó: si el vendedor lo cambia después, la Preparación avisa que la guía es para el anterior.
  const aceptado = ctx.contextoDeLaSesion?.objetivo?.trim();
  if (aceptado) guia = { ...guia, objetivoAceptado: aceptado.slice(0, 400) };
  if (instruccion) guia = { ...guia, instruccion };
  const preguntas = preguntasParaMostrar(guia, guia.huecos, guia.enfoque, escala, undefined, marco, plan ?? undefined);
  return { armada: { guia, ctx, preguntas }, extras, extrasFallaron, ctx, clientId: fila.clientId };
}

/**
 * Todo lo que necesita la guía de la PRÓXIMA sesión, leído de la base: la fila, su estado, la escala con su edición, dónde
 * parece estar cada dimensión y el contexto del pedido (con lo que ya sabemos y el plan, en la preventa). Lo usan armar la
 * guía, «Regenerar» una pregunta y el asistente (lib/exploraciones/guia-ajustes-server.ts): tienen que decir lo mismo.
 */
export async function contextoParaLaGuia(exploracionId: string) {
  const escalaVig = await escalaParaExplorar();
  if (escalaVig.estado !== "ok") throw new FalloDeLaExploracion("La escala no está publicada en Nexus.");
  const lectura = await leerExploracion(exploracionId);
  if (lectura.estado !== "ok") throw new FalloDeLaExploracion("La preventa ya no existe.");
  const fila = lectura.fila;
  const estado = estadoDesdeFila(fila);
  const escala = escalaDeLaExploracion(escalaVig.general, estado);
  const pendientes = pendientesVigentes(estado, escalaVig.general, escala);
  const loLeido = leerLoLeido(fila.test);
  const ahora = new Date();
  const marco = marcoDe(fila.marco);
  /* En un prospecto, las reuniones que entraron solas como sesión y ya pasaron cuentan para el número de
     la próxima (no son `SesionPlaneada`). En un cliente o un proyecto nada entra solo. */
  const automaticas = !fila.projectId && fila.client.kind === "PROSPECTO";
  // Los materiales sin fecha (filas de antes del 30 nov): no compiten por «la última reunión leída» (reunion-mas-reciente.ts).
  const documentosSinFecha = Object.keys(estado.propuesta.lecturas).some((k) => k.startsWith("documento:"))
    ? new Set((await listarDocumentos(exploracionId).catch(() => [])).filter((d) => !d.fecha).map((d) => d.id))
    : new Set<string>();
  const clavesDeLasSesiones = Object.keys(lecturasDeLaExploracion(estado.propuesta.lecturas, estado.contenido.sesiones, { automaticas, fuera: estado.contenido.fuera }));
  /* En un proyecto, la guía pregunta desde lo que ya se sabe: el handoff, los cuestionarios, el kickoff, lo que Nexus sabe
     de la cuenta (la ficha, lo aprendido en la preventa, las notas y los correos de HubSpot) y lo que estimó la preventa.
     El kickoff y la cuenta entraron el 2026-10-20 (caso CEMACO): antes la guía no los leía. */
  const TOPE_DE_LA_FUENTE: Readonly<Record<string, number>> = { V0: 8_000, F0: 6_000 };
  const [delProyecto, loVendido, acuerdos, memoriaProyecto] = await Promise.all([
    fila.projectId
      ? fuentesDelProyecto(fila.projectId, fila.clientId)
          .catch(() => [])
          .then((fs) => fs.filter((f) => ["V0", "Q0", "K0", "F0", "P0"].includes(f.id)).map((f) => ({ ...f, texto: f.texto.slice(0, TOPE_DE_LA_FUENTE[f.id] ?? 4_000) })))
      : Promise.resolve([]),
    fila.projectId ? loVendidoDelProyecto(fila.projectId).catch(() => "") : Promise.resolve(undefined),
    // Lo acordado en la minuta de cada sesión: ahí suele estar lo que alguien pidió explorar en la siguiente.
    acuerdosDeLasReuniones(fila.clientId, clavesDeLasSesiones).catch(() => ({})),
    // Lo del proyecto que no es de las sesiones (las demás reuniones, los compromisos): las sesiones van aparte, con más detalle.
    fila.projectId
      ? memoriaDelProyecto(fila.projectId, {
          lector: "guia-de-la-exploracion",
          yaLeidas: clavesDeLasSesiones.filter((k) => k.startsWith("meet:")).map((k) => k.slice("meet:".length)),
        })
          .then((m) => m.texto)
          .catch(() => "")
      : Promise.resolve(undefined),
  ]);
  const proyecto = fila.projectId ? delProyecto.map((f) => `--- ${f.etiqueta} ---\n${f.texto}`).join("\n\n") : undefined;
  const pasadasSinSesion = automaticas
    ? await reunionesDeLaExploracion({
        exploracionId,
        clientId: fila.clientId,
        projectId: fila.projectId,
        creadaEn: fila.createdAt,
        propuesta: estado.propuesta,
        leido: loLeido,
        sesiones: estado.contenido.sesiones,
        fuera: estado.contenido.fuera,
        elegidas: estado.contenido.reunionesElegidas,
      })
        .then(
          (rs) =>
            pestanasDeSesiones(estado.contenido.sesiones, rs, hoyEnCostaRica(ahora), opcionesDeLasPestanas(true, estado.contenido.fuera)).filter((p) => !p.sesion && p.hecha)
              .length,
        )
        .catch(() => 0)
    : 0;
  const posiciones = posicionesDelMapa(estado, pendientes);
  /* La preventa (K7 y R13, 2026-10-26): las notas recientes de HubSpot con su texto (la del test primero) y lo que
     Smarteam dice de sí mismo, corto. Si no se pueden leer, la guía se arma igual. */
  const [notasDeHubspot, smarteam] =
    marco.clave === "venta"
      ? await Promise.all([
          // 30 (el tope de la puerta): con muchas notas recientes, la del test igual tiene que entrar y va primero.
          comunicacionesDeLaCuenta(fila.clientId, { tope: 30, tipo: "nota" })
            .then((ns) => notasParaLaGuia(ns))
            .catch(() => []),
          /* K3 (2026-10-28): con el position statement del prospecto armado, la apertura lo usa: la frase de Smarteam con
             los hechos de la empresa y el frente que calza (o a medias, dicho). */
          contextoDeSmarteam()
            .then((c) => {
              const ps = estado.propuesta.posicionamiento;
              // Armado con un position statement que ya cambió en Audiencia: no está validado contra el de hoy.
              const vigente = posicionamientoVigente(ps, { frase: c.perfil.positionStatement, frentes: c.perfil.frentes });
              return [textoParaLaPreventa(c), vigente ? textoDelPosicionamientoDelProspecto(vigente, fila.client.name) : null].filter(Boolean).join("\n\n") || null;
            })
            .catch(() => null),
        ])
      : [[], null];
  /* Los clientes de referencia de Smarteam por industria (Audiencia, 2026-11-06): los únicos que la apertura de la preventa
     puede nombrar. Nunca otra cuenta: solo el nombre y la industria que el equipo cargó para esto. */
  const referencias =
    marco.clave === "venta"
      ? await contextoDeSmarteam()
          .then((c) => c.perfil.clientesDeReferencia.map((r) => `${r.industria}: ${r.nombre ?? "(sin nombre)"}${r.porque ? ` (${r.porque})` : ""}`).slice(0, 12))
          .catch(() => [] as string[])
      : [];
  const ctxBase = contextoDeLaGuia({
    notasDeHubspot,
    smarteam,
    marco,
    proyecto,
    loVendido,
    acuerdos,
    memoriaDelProyecto: memoriaProyecto,
    automaticas,
    pasadasSinSesion,
    empresa: fila.client.name,
    industria: fila.client.industry,
    estado,
    escala,
    posiciones,
    pendientes,
    agenda: loLeido.agenda.filter((a) => Date.parse(a.inicio) > ahora.getTime()),
    conTest: loLeido.tests.length > 0,
    hoy: hoyEnCostaRica(ahora),
    // La preventa parte de lo que el cliente ya respondió y cierra con lo que falta para proponer (iniciativa A).
    tests: loLeido.tests,
    ...(marco.clave === "venta" ? { faltanParaProponer: listaParaProponer(estado, chequeoDe(escala, estado), hoyEnCostaRica(ahora)) } : {}),
  });
  /* El contexto de la exploración (contexto-de-la-exploracion.ts) y el de la próxima sesión: con quién es y cuánto dura
     salen de su reunión del calendario (2026-11-07); sin reunión, 60 minutos. La guía solo espera el objetivo de la sesión
     aceptado (2026-11-08, cuarta vuelta); el de la exploración es el de
     Smarteam, con su ajuste si hay uno (2026-11-08). Las tarjetas (2026-11-06) se retiraron: las de una exploración vieja
     se siguen leyendo. */
  const proximaSesion = estado.contenido.sesiones.find((s) => s.id === ctxBase.proxima.sesionId) ?? null;
  const cx = estado.contenido.contexto;
  const ctx = {
    ...ctxBase,
    ...(referencias.length ? { referencias } : {}),
    /* 2026-11-08: el objetivo de toda exploración es el de Smarteam; `cx.objetivo` es su ajuste para esta empresa. Cómo
       llegó da forma al ajuste; lo que respondió el vendedor manda (objetivo-y-hallazgos.ts). */
    contextoDeLaExploracion: {
      base: objetivoDeSmarteam(marco.clave),
      objetivo: cx?.objetivo.trim() || null,
      sabemos: cx?.sabemos ?? null,
      ...(cx?.tarjetas ? { tarjetas: tarjetasParaLaGuia(cx.tarjetas) } : {}),
    },
    ...(estado.contenido.comoLlego && marco.clave !== "cs" ? { comoLlego: textoDeComoLlego(estado.contenido.comoLlego) } : {}),
    ...(estado.contenido.respuestasParaLaGuia?.length ? { respuestas: estado.contenido.respuestasParaLaGuia.map((r) => ({ pregunta: r.pregunta, respuesta: r.respuesta })) } : {}),
    ...(estado.propuesta.hallazgos?.lista.length ? { hallazgosAntes: estado.propuesta.hallazgos.lista } : {}),
    ...(estado.propuesta.ajustesDescartados?.length ? { ajustesDescartados: estado.propuesta.ajustesDescartados } : {}),
    ...(proximaSesion
      ? {
          contextoDeLaSesion: { conQuien: textoDeConQuien(proximaSesion.conQuien), espera: proximaSesion.espera ?? null, objetivo: proximaSesion.objetivo ?? null },
          duracion: duracionDeLaSesion(proximaSesion),
        }
      : {}),
    // 2026-11-08: lo que el análisis de la última sesión dejó abierto (números, decisión, demo). Solo la preventa.
    ...(marco.clave === "venta" ? { delAnalisisDeLaVenta: await insumosDelAnalisisParaLaGuia(fila.clientId, estado.contenido.casillas as Record<string, unknown>) } : {}),
    // Punto 15: lo que las sesiones anteriores dejaron por retomar y su desafío principal.
    ...retomarParaLaGuia(
      estado.contenido.sesiones,
      proximaSesion?.id ?? null,
      /* La última reunión leída de la exploración (sesión o reunión que entró sola) y su sesión, como las une la pantalla.
         Sin los materiales sin fecha (30 nov): su fecha es el día en que se sumaron (reunion-mas-reciente.ts). */
      ultimaReunionLeida(sinLosMaterialesSinFecha(lecturasDeLaExploracion(estado.propuesta.lecturas, estado.contenido.sesiones, { automaticas, fuera: estado.contenido.fuera }), documentosSinFecha), (r) => {
        const como = { id: r.id, origen: r.origen as ReunionDeLaExploracion["origen"], titulo: r.lectura.titulo ?? r.lectura.etiqueta, fecha: r.fecha, leida: true };
        return estado.contenido.sesiones.find((s) => reunionDeLaSesion(s, [como]) !== null) ?? null;
      }),
    ),
  };
  /* `delProyecto` (cada fuente con su id) y `memoriaDelProyecto` también los lee el asistente
     (lib/operaciones/guia-server.ts › `loEstableDeLaGuia`): sin F0, que el chat ya tiene en su contexto. */
  return { fila, estado, escala, general: escalaVig.general, posiciones, pendientes, loLeido, marco, ctx, ahora, delProyecto, memoriaDelProyecto: memoriaProyecto ?? "", automaticas };
}

/**
 * El plan de la guía y lo que ya se sabe, como lo arma la pantalla (piezas-de-la-sesion.tsx): el de la preventa, o el de
 * la estrategia en un proyecto (sin el test, 2026-10-19).
 */
export function planDeLaGuiaDeLaSesion(
  estado: EstadoDeExploracion,
  tests: LoLeidoDeHubspot["tests"],
  escala: EscalaDelLienzo,
  posiciones: ReturnType<typeof posicionesDelMapa>,
  sesionId: string | null,
  marco: Marco = marcoDe("venta"),
  /** `hasta`: la fecha de la guía que se muestra (lo leído después no mueve su plan); `automaticas`: un prospecto. */
  o: { hasta?: string | null; automaticas?: boolean } = {},
): { plan: PreguntaPlaneada[]; saber: SaberDelCliente } | null {
  const delPlan = contextoDelPlan({ estado, tests, escala, posiciones, sesionId, marco: marco.clave, ...o });
  const foco = focoDeLaGuia(estado.contenido.casillas, escala, estado.areas, posiciones, estado.contenido.aExplorar, marco, delPlan);
  return foco.plan ? { plan: foco.plan, saber: delPlan.saber } : null;
}

/**
 * Lo que se planeó preguntar en la reunión más reciente que se lee: la guía de su sesión o la viva,
 * solo si se armó ANTES de la reunión (`guiaDeAntesDeLaReunion`). Con eso el agente dice qué se
 * respondió (rediseño de las sesiones, 2026-10-07). Sin una guía de antes no hay con qué comparar: la
 * lectura trae solo el resumen. Antes se comparaba contra lo que faltaba el día de la lectura, y una
 * reunión leída tarde salía con «no se preguntó» en preguntas que nadie llevó.
 */
function planDeLaLectura(
  estado: EstadoDeExploracion,
  escala: EscalaDelLienzo,
  leido: Pick<LoQueSeLeyo, "reunionesLeidas">,
  marco: Marco,
): Pick<ContextoDelPedido, "reuniones" | "planeado"> {
  const reuniones = leido.reunionesLeidas ?? [];
  if (!reuniones.length) return {};
  // K11: con qué equipo fue cada reunión (el de su sesión, como la liga la pantalla: fuentes.ts › `leerFuentes`).
  const lasReuniones = reuniones.map((r) => ({ fuente: r.fuente, etiqueta: r.etiqueta, ...(r.equipo ? { equipo: r.equipo } : {}), ...(r.sinFecha ? { sinFecha: r.sinFecha } : {}) }));
  // Por fecha real: un material sin fecha nunca es la más reciente (reunion-mas-reciente.ts). Sin ninguna con fecha, no hay plan.
  const ultima = reunionMasReciente(reuniones);
  if (!ultima) return { reuniones: lasReuniones };
  const comoReunion = { id: ultima.id, titulo: ultima.titulo, fecha: ultima.fecha, origen: ultima.origen, leida: true };
  const sesion = estado.contenido.sesiones.find((s) => reunionDeLaSesion(s, [comoReunion]) !== null) ?? null;
  const guia = guiaDeAntesDeLaReunion(estado.propuesta, sesion?.id ?? null, ultima.fecha);
  /* Con lo que decidió el vendedor sobre esa guía (sus preguntas, las cambiadas, las quitadas): lo que se llevó a la reunión.
     En el orden en que pensaba hacerlas («En orden», con el que eligió arrastrando: 2026-10-20). */
  const preguntas = ordenDeLaConversacion(
    aplicarAjustes(guia ? preguntasParaMostrar(guia, guia.huecos, guia.enfoque, escala, undefined, marco) : [], sesion?.ajustesDeLaGuia, apuntaDelTema(escala)),
  )
    .filter((p) => p.tipo !== "abierto")
    .slice(0, 16)
    .map((p) => ({ para: p.para, pregunta: (p.tema ? `${p.tema}: ${p.pregunta}` : p.pregunta).slice(0, 400) }));
  return {
    reuniones: lasReuniones,
    planeado: { objetivo: sesion?.objetivo ?? guia?.objetivo ?? null, preguntas },
  };
}

/** Lo que dijo el agente de cada reunión, por su clave. La cobertura es de la más reciente: lo planeado es de ella. */
function lecturasDeLaCorrida(
  dichas: NonNullable<Lectura["reuniones"]>,
  o: {
    estado: EstadoDeExploracion;
    escala: EscalaDelLienzo;
    leido: LoQueSeLeyo;
    ctx: Pick<ContextoDelPedido, "planeado" | "marco" | "reuniones">;
    runId: string;
    /** El resumen de una reunión leída hace tiempo: lo listo de hoy no es lo que había antes de ella. */
    sinListosAntes?: boolean;
  },
): Record<string, LecturaDeReunion> {
  const reuniones = o.leido.reunionesLeidas ?? [];
  const ultima = reunionMasReciente(reuniones);
  // En un proyecto, lo listo es la estrategia (avance-del-proyecto.ts), no «lista para proponer».
  const listosAntes = o.sinListosAntes
    ? null
    : (o.ctx.marco === "cs" ? avanceDeLaEstrategia(o.estado) : listaParaProponer(o.estado, chequeoDe(o.escala, o.estado)))
        .filter((p) => p.cumplido)
        .map((p) => p.id);
  const en = new Date().toISOString();
  /* La misma reunión puede llegar por Meet y por HubSpot (empiezan a menos de dos horas): la pestaña
     muestra una sola, así que las dos llevan lo respondido de cualquiera de ellas. */
  const deLaUltima = new Set(reuniones.filter((r) => !!ultima && !r.sinFecha && mismaReunion(r.fecha, ultima.fecha)).map((r) => r.fuente));
  const cobertura = juntarCobertura(dichas.filter((d) => deLaUltima.has(d.fuente)).map((d) => d.cobertura));
  const out: Record<string, LecturaDeReunion> = {};
  for (const d of dichas) {
    const r = reuniones.find((x) => x.fuente === d.fuente);
    if (!r) continue;
    const esLaUltima = deLaUltima.has(r.fuente);
    // K11: con qué equipo se leyó; si la sesión cambia de equipo, la pantalla sugiere volver a leerla.
    const equipo = o.ctx.reuniones?.find((x) => x.fuente === r.fuente)?.equipo;
    out[r.clave] = {
      etiqueta: r.etiqueta.slice(0, 300),
      resumen: d.resumen,
      ...(esLaUltima && o.ctx.planeado?.objetivo ? { objetivo: o.ctx.planeado.objetivo } : {}),
      cobertura: esLaUltima ? cobertura : [],
      // 2026-11-07: si se cumplió el objetivo y lo que quedó para la próxima, solo de la más reciente (despues-de-la-sesion.ts).
      ...(esLaUltima && d.cumplido && o.ctx.planeado?.objetivo ? { cumplido: d.cumplido } : {}),
      ...(esLaUltima && d.paraLaProxima?.length ? { paraLaProxima: d.paraLaProxima } : {}),
      ...(esLaUltima && d.objetivoSiguiente ? { objetivoSiguiente: d.objetivoSiguiente } : {}),
      // Séptima vuelta: los tres objetivos posibles, para elegir uno en la Preparación de la siguiente.
      ...(esLaUltima && d.objetivosSiguientes?.length ? { objetivosSiguientes: d.objetivosSiguientes } : {}),
      // Sexta vuelta: lo que Nexus necesita saber para armar la guía de la siguiente sesión (preguntasDeLaSesion).
      ...(esLaUltima && d.preguntasParaLaSiguiente?.length ? { preguntasParaLaSiguiente: d.preguntasParaLaSiguiente } : {}),
      ...(listosAntes ? { listosAntes } : {}),
      fecha: r.fecha,
      titulo: r.titulo.slice(0, 300),
      ...(equipo ? { equipo } : {}),
      en,
      corridaId: o.runId,
    };
  }
  return out;
}

/**
 * Solo el resumen de reuniones que el agente leyó antes de que resumiera cada una (rediseño del
 * 2026-10-07): sin él, el «Después» de esas sesiones no decía qué se habló. No propone nada, no marca
 * nada como leído y no toca la guía: lo que el vendedor ya usó o descartó no reaparece. De lo que se
 * relee, solo las reuniones van al modelo (una nota de HubSpot no es una reunión).
 */
async function resumirLoYaLeido(
  runId: string,
  exploracionId: string,
  ex: { fila: { clientId: string; marco?: string | null; client: { name: string } }; estado: EstadoDeExploracion; escala: EscalaDelLienzo; leido: LoQueSeLeyo },
  opts: OpcionesDeLaCorrida,
) {
  const reuniones = ex.leido.reunionesLeidas ?? [];
  let lecturas: Record<string, LecturaDeReunion> = {};
  if (reuniones.length) {
    const deReunion = new Set(reuniones.map((r) => r.fuente));
    const ctx: ContextoDeLosResumenes = {
      empresa: ex.fila.client.name,
      fuentes: ex.leido.fuentes.filter((f) => deReunion.has(f.id)),
      hoy: new Date().toISOString(),
      proxima: ex.leido.agenda[0] ?? null,
      equipo: await nombresDelEquipo(),
      ...planDeLaLectura(ex.estado, ex.escala, ex.leido, marcoDe(ex.fila.marco)),
    };
    await fase(runId, "Resumiendo las reuniones…");
    const respuesta = await conContextoDeIA(
      {
        agentSlug: AGENTE_DE_LA_EXPLORACION,
        agentRunId: runId,
        clientId: ex.fila.clientId,
        triggeredByEmail: opts.triggeredByEmail,
        origen: "exploraciones/agente:resumen",
      },
      () => getAnthropic().messages.create(pedidoDeLosResumenes(ctx)),
    );
    lecturas = lecturasDeLaCorrida(leerLosResumenes(respuesta, ctx), { ...ex, ctx, runId, sinListosAntes: true });
    await fase(runId, "Guardando los resúmenes…");
    await guardarLecturas(exploracionId, lecturas, { runId, leyo: reuniones.map((r) => r.etiqueta) });
  }
  await prisma.agentRun.update({
    where: { id: runId },
    data: {
      status: "DONE",
      currentPhase: null,
      sourceSessionIds: ex.leido.sesionesUsadas,
      output: JSON.stringify({ propuestos: 0, resumidas: Object.keys(lecturas).length, nadaNuevo: Object.keys(lecturas).length === 0 }),
    },
  });
}

/**
 * Suma lecturas con la fila bloqueada. Lo que ya estaba gana (una lectura completa dice más que un
 * resumen), y lo nuevo va primero: son reuniones viejas, las primeras en salir al pasar el tope.
 */
async function guardarLecturas(exploracionId: string, lecturas: Record<string, LecturaDeReunion>, corrida: { runId: string; leyo: string[] }) {
  if (!Object.keys(lecturas).length) return;
  await prisma.$transaction(async (tx) => {
    await bloquearFila(tx, exploracionId);
    const fila = await tx.exploracionDeVenta.findUnique({ where: { id: exploracionId }, select: { propuesta: true } });
    if (!fila) return;
    const actual = leerPropuesta(fila.propuesta);
    const propuesta = {
      ...actual,
      lecturas: Object.fromEntries(Object.entries({ ...lecturas, ...actual.lecturas }).slice(-MAX_LECTURAS)),
      corridas: [
        ...actual.corridas,
        {
          id: corrida.runId,
          modo: "leer" as const,
          en: new Date().toISOString(),
          propuestos: 0,
          leyo: corrida.leyo.map((f) => f.slice(0, 200)).slice(0, 40),
          alimento: [],
          automatica: false,
        },
      ].slice(-50),
    };
    await tx.exploracionDeVenta.update({ where: { id: exploracionId }, data: { propuesta: propuesta as unknown as Prisma.InputJsonValue } });
  });
}

/**
 * Guarda la guía con la fila bloqueada (solo la mitad del agente: lo confirmado no se toca), y lo que la misma llamada dijo
 * de la exploración (2026-11-08): los hallazgos nuevos reemplazan a los de antes (sin ninguno, quedan los de antes); el
 * ajuste al objetivo, si sugirió uno distinto del confirmado; y lo que le falta saber (sin nada, se borra lo de antes).
 * Sin guía que sirva (`guia` null) solo se guarda eso.
 */
async function guardarGuia(
  exploracionId: string,
  guiaNueva: GuiaDeLaSesion | null,
  corrida: { runId: string; automatica: boolean } | null,
  sesionId: string | null,
  extras?: LoDeLaExploracionEnLaGuia & { runId: string | null },
) {
  await prisma.$transaction(async (tx) => {
    await bloquearFila(tx, exploracionId);
    const fila = await tx.exploracionDeVenta.findUnique({ where: { id: exploracionId }, select: { propuesta: true, contenido: true } });
    if (!fila) return;
    const leida = leerPropuesta(fila.propuesta);
    const contenidoActual = extras ? leerContenido(fila.contenido) : null;
    // Las preguntas quedan con su sesión, sin las que el equipo respondió mientras la guía se armaba (sexta vuelta).
    const actual =
      extras && contenidoActual
        ? conLoDeLaExploracion(leida, extras, {
            confirmado: contenidoActual.contexto?.objetivo,
            en: new Date().toISOString(),
            corridaId: extras.runId,
            sesionId,
            respondidas: contenidoActual.respuestasParaLaGuia ?? [],
          })
        : leida;
    if (!guiaNueva) {
      await tx.exploracionDeVenta.update({ where: { id: exploracionId }, data: { propuesta: actual as unknown as Prisma.InputJsonValue } });
      return;
    }
    const guia = guiaNueva;
    // Las de las últimas sesiones (hasta MAX_SESIONES): una por sesión, la nueva reemplaza a la vieja de la misma.
    const guias = sesionId ? Object.fromEntries(Object.entries({ ...actual.guias, [sesionId]: guia }).slice(-MAX_SESIONES)) : actual.guias;
    /* La guía con el formato de antes que reemplaza una agenda (2026-11-06) queda como «Guía anterior», sin borrarse. */
    // La de la sesión o, si la próxima todavía no tenía la suya, la general (la que se mostraba).
    const vieja = sesionId ? (actual.guias[sesionId] ?? (actual.guia && !actual.guia.agenda ? actual.guia : undefined)) : undefined;
    const guiasAnteriores =
      sesionId && vieja && !vieja.agenda && guia.agenda
        ? Object.fromEntries(Object.entries({ ...(actual.guiasAnteriores ?? {}), [sesionId]: vieja }).slice(-MAX_SESIONES))
        : actual.guiasAnteriores;
    const propuesta = {
      ...actual,
      guia,
      guias,
      ...(guiasAnteriores ? { guiasAnteriores } : {}),
      corridas: corrida
        ? [
            ...actual.corridas,
            { id: corrida.runId, modo: "guia" as const, en: new Date().toISOString(), propuestos: 0, leyo: ["Lo que falta del resumen", "Dónde parece estar cada equipo"], alimento: [], automatica: corrida.automatica },
          ].slice(-50)
        : actual.corridas,
    };
    await tx.exploracionDeVenta.update({ where: { id: exploracionId }, data: { propuesta: propuesta as unknown as Prisma.InputJsonValue } });
  });
}

/** Lo pendiente que sigue teniendo dónde ir con la escala de la exploración. */
export function pendientesVigentes(estado: EstadoDeExploracion, general: Escala, escala: EscalaDelLienzo): ItemPropuesto[] {
  const validez = validezPara(general, escala);
  return propuestaVigente(estado).filter((it) => destinoValido(it.destino, validez));
}

/** Suma lo propuesto con la fila bloqueada y releída. Devuelve cuántas propuestas nuevas quedaron. */
async function guardar(
  exploracionId: string,
  items: ItemPropuesto[],
  leido: LoQueLeyoLaCorrida,
  corrida: {
    runId: string;
    modo: ModoDelAgente;
    automatica: boolean;
    regenerar?: boolean;
    revision?: Omit<RevisionDeLosCasos, "nuevos">;
    /** Casos de uso (décima vuelta): el orden de la lista entera. null o ausente: queda el de antes. */
    orden?: OrdenDeLosCasos | null;
    /** Casos de uso (2026-11-09): la lectura del consultor. null la borra; ausente (undefined), queda la de antes. */
    lectura?: LecturaDelConsultor | null;
  },
): Promise<number> {
  return prisma.$transaction(async (tx) => {
    await bloquearFila(tx, exploracionId);
    const fila = await tx.exploracionDeVenta.findUnique({
      where: { id: exploracionId },
      select: {
        contenido: true,
        propuesta: true,
        areas: true,
        edicion: true,
        perfilCierre: true,
        perfilDespues: true,
        responsableEmail: true,
        archivadaEn: true,
        test: true,
      },
    });
    if (!fila) return 0;
    const ahora = new Date();
    const leido0 = estadoDesdeFila(fila);
    /* «Regenerar» en Casos de uso (2026-11-08): las sugerencias de casos sin armar salen y quedan aparte, para que
       «Deshacer» las devuelva (op `devolverCasosAnteriores`). */
    const apartado = corrida.regenerar ? apartarCasosSinArmar(leido0.propuesta.items, corrida.runId, ahora.toISOString()) : null;
    const estado = apartado ? { ...leido0, propuesta: { ...leido0.propuesta, items: apartado.items } } : leido0;
    const antes = new Set(propuestaVigente(estado).map((it) => it.id));
    const fusion = fusionarPropuestas(estado, items);
    const union = (a: string[], b: string[]) => [...new Set([...a, ...b])].slice(-500);
    const leidas = {
      sesiones: union(fusion.leidas.sesiones, leido.leidas.sesiones),
      hubspot: union(fusion.leidas.hubspot, leido.leidas.hubspot),
      documentos: union(fusion.leidas.documentos, leido.leidas.documentos ?? []),
      // Las que se leyeron solo con las notas de Gemini; una que ya se leyó con su transcripción sale de acá.
      soloNotas: union(fusion.leidas.soloNotas ?? [], leido.leidas.soloNotas ?? []).filter((id) => !leido.leidas.sesiones.includes(id)),
    };
    // Lo que esta corrida dejó pendiente y antes no estaba: es lo que la historia cuenta.
    const nuevas = propuestaVigente({ ...estado, propuesta: { ...fusion, leidas } }).filter((it) => !antes.has(it.id));
    const propuesta = {
      ...fusion,
      leidas,
      // Lo dijo esta lectura de la reunión más reciente: reemplaza la alerta anterior (null = no se puso técnica).
      ...(leido.tecnica !== undefined
        ? { alertaTecnica: leido.tecnica ? { ...leido.tecnica, en: ahora.toISOString(), corridaId: corrida.runId } : null }
        : {}),
      // Lo que dijo de cada reunión: la nueva lectura de una reunión reemplaza a la anterior.
      ...(leido.lecturas ? { lecturas: Object.fromEntries(Object.entries({ ...fusion.lecturas, ...leido.lecturas }).slice(-MAX_LECTURAS)) } : {}),
      // El position statement del prospecto (K3): el de esta preparación reemplaza al anterior (null lo borra).
      ...(leido.posicionamiento !== undefined ? { posicionamiento: leido.posicionamiento } : {}),
      // La tarjeta de cada dimensión de La escala: la de esta corrida reemplaza a la anterior.
      ...(leido.tarjetasDeLaEscala ? { tarjetasDeLaEscala: leido.tarjetasDeLaEscala } : {}),
      ...(apartado ? { casosAnteriores: apartado.casosAnteriores } : {}),
      // Casos de uso (2026-11-08): la última mirada del agente, con los casos nuevos que de verdad quedaron sugeridos.
      ...(corrida.revision
        ? {
            revisionDeLosCasos: {
              ...corrida.revision,
              nuevos: nuevas.flatMap((it) => (it.destino.tipo === "casoDeUso" ? [(it.valor as CasoDeUsoElegido).titulo] : [])).slice(0, 40),
            },
          }
        : {}),
      ...(corrida.orden ? { ordenDeLosCasos: corrida.orden } : {}),
      ...(corrida.lectura !== undefined ? { lecturaDelConsultor: corrida.lectura } : {}),
      corridas: [
        ...fusion.corridas,
        {
          id: corrida.runId,
          modo: corrida.modo,
          en: new Date().toISOString(),
          propuestos: nuevas.length,
          leyo: leido.leyo.map((f) => f.slice(0, 200)).slice(0, 40),
          alimento: [...new Set(nuevas.map((it) => claveDelDestino(it.destino)))].slice(0, 120),
          automatica: corrida.automatica,
          ...(leido.notas ? { notas: leido.notas.slice(0, MAX_LO_QUE_SABES), ...(leido.notasEn ? { notasEn: leido.notasEn } : {}) } : {}),
        },
      ].slice(-50),
    };
    /* La foto nueva conserva de la anterior las reuniones que ya pasaron, leídas o no (Elías, 2026-10-05):
       la que pasó sin resumen del notetaker se sigue avisando «sin leer» aunque se vuelva a preparar. */
    const foto = leido.foto
      ? {
          ...leido.foto,
          agenda: agendaRenovada({ anterior: leerLoLeido(fila.test).agenda, nueva: leido.foto.agenda, noOcurrieron: leido.noOcurrieron, ahora }),
          leidoEn: ahora.toISOString(),
          reunionesEn: ahora.toISOString(),
          // La última mirada al calendario no es de esta corrida: se conserva (lib/exploraciones/calendario.ts).
          calendarioEn: leerLoLeido(fila.test).calendarioEn ?? null,
        }
      : null;
    await tx.exploracionDeVenta.update({
      where: { id: exploracionId },
      data: {
        propuesta: propuesta as unknown as Prisma.InputJsonValue,
        ...(foto ? { test: foto as unknown as Prisma.InputJsonValue } : {}),
      },
    });
    return nuevas.length;
  });
}

/**
 * Llegó la transcripción de una reunión (lib/sessions/post-process.ts): el agente la lee SOLO en las
 * exploraciones vivas del cliente donde corresponde (lectura.ts › `exploracionesQueLeenLaReunion`):
 *   · la de un PROYECTO, o la preventa de un CLIENTE, solo si la reunión está unida a una de sus sesiones
 *     de forma explícita (elegida, o por su evento del calendario). La ligadura por fecha no cuenta: no se
 *     gasta en una adivinanza. Reemplaza al filtro de Ventas de la preventa de un cliente (etapa A).
 *   · la preventa de un PROSPECTO: la regla de siempre (de después del alta, de hace a lo sumo dos
 *     semanas, sin leer, mientras se vende), sin las que se sacaron, las de puertas adentro ni las de una
 *     serie.
 * Solo DISPARA: cada corrida va en segundo plano y cobra contra el presupuesto automático (sin persona).
 * Si ya hay una corrida en curso, no lanza otra: la reunión queda avisada como «sin leer». Devuelve el
 * resultado de la primera exploración que la lee. En la etapa 2 este llamado se muda a la cola de
 * `LecturaDeReunion`, como un destino del registro.
 */
export async function leerReunionNueva(o: { sesionId: string; fecha: Date; clientId: string }): Promise<"lanzada" | "ya-corre" | "no-corresponde"> {
  const ids = (await exploracionesQueLaLeen(o)).ids;
  let primera: "lanzada" | "ya-corre" | "no-corresponde" | null = null;
  for (const id of ids) {
    const r = await lanzarCorrida(id, "leer", { triggeredByEmail: null, sesionId: o.sesionId, automatica: true });
    const resultado = !r.ok ? "no-corresponde" : r.yaCorria ? "ya-corre" : "lanzada";
    primera ??= resultado;
  }
  return primera ?? "no-corresponde";
}

/**
 * Las preventas de la empresa que leen esta reunión (o ya la leyeron): el destino «preventa» de los hechos
 * (lib/seguimiento/destinos.ts). La misma regla que `leerReunionNueva`, sin lanzar nada y contando como suya una reunión
 * que ya leyó (los hechos se pueden releer con la transcripción). Solo las de la preventa, no las de un proyecto. La
 * fecha es la de la reunión, con su hora (la regla mira si es de después del alta de la preventa).
 */
export async function preventasQueLeenLaReunion(o: { sesionId: string; clientId: string }): Promise<string[]> {
  return (await exploracionesQueLaLeen(o, { yaLeidaCuenta: true })).preventas;
}

/** `fecha`: la que manda el post-proceso; sin ella, la de la fila de la reunión. */
async function exploracionesQueLaLeen(o: { sesionId: string; fecha?: Date; clientId: string }, opts: { yaLeidaCuenta?: boolean } = {}): Promise<{ ids: string[]; preventas: string[] }> {
  if (!modeloDisponible(prisma.exploracionDeVenta)) return { ids: [], preventas: [] };
  // A propósito las dos clases de fila: la preventa (DE_LA_PREVENTA) y la exploración de cada proyecto del cliente.
  const filas = await prisma.exploracionDeVenta.findMany({
    where: { clientId: o.clientId, archivadaEn: null, OR: [DE_LA_PREVENTA, { projectId: { not: null } }] },
    select: { id: true, projectId: true, createdAt: true, contenido: true, propuesta: true, client: { select: { kind: true } } },
  });
  if (!filas.length) return { ids: [], preventas: [] };
  const ahora = new Date();
  const [sesion, categorias] = await Promise.all([
    prisma.firefliesSession.findUnique({ where: { id: o.sesionId }, select: { googleEventId: true, participants: true, organizerEmail: true, date: true } }),
    prisma.sessionCategory.findMany({ select: { domains: true, kind: true } }).catch(() => []),
  ]);
  const exps = await Promise.all(
    filas.map(async (f) => {
      const contenido = leerContenido(f.contenido);
      return {
        id: f.id,
        delProyecto: !!f.projectId,
        esProspecto: f.client.kind === "PROSPECTO",
        creadaEn: f.createdAt,
        sesiones: contenido.sesiones,
        fuera: contenido.fuera,
        leidas: leerPropuesta(f.propuesta).leidas.sesiones.filter((id) => !opts.yaLeidaCuenta || id !== o.sesionId),
        // seVendeTodavia solo importa en la preventa (cuesta una consulta): en un proyecto no se mira.
        seVende: f.projectId ? true : await seVendeTodavia({ clientId: o.clientId, createdAt: f.createdAt, client: f.client }, ahora),
      };
    }),
  );
  const ids = exploracionesQueLeenLaReunion(
    exps,
    {
      id: o.sesionId,
      // Sin la fila (no debería pasar: la manda el post-proceso), sin evento ni sala conocidos.
      eventoId: sesion?.googleEventId ?? null,
      fecha: o.fecha ?? sesion?.date ?? ahora,
      participants: sesion ? [...sesion.participants, ...(sesion.organizerEmail ? [sesion.organizerEmail] : [])] : [],
    },
    { ahora, internos: buildInternalDomainsSet(categorias) },
  );
  return { ids, preventas: ids.filter((id) => exps.some((e) => e.id === id && !e.delProyecto)) };
}
