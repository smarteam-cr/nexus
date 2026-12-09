/**
 * lib/exploraciones/contenido.ts — lo que guarda una exploración y cómo cambia. PURO.
 *
 * Una exploración tiene dos mitades que no se mezclan:
 *   - `contenido`: lo CONFIRMADO. Lo escribe el vendedor —a mano, o usando lo que propuso el
 *     agente—, y es lo único que leen la propuesta, el handoff y la métrica.
 *   - `propuesta`: lo que propone el agente, ítem por ítem, con sus fuentes y la frase que lo
 *     respalda. ⛔ El agente NUNCA escribe en `contenido`: solo suma ítems con `fusionarPropuestas`,
 *     y lo único que los pasa a lo confirmado es la operación «usar», que manda el vendedor.
 *
 * Lo descartado deja una LÁPIDA (`contenido.descartadas`, el id del ítem): como el id sale del
 * destino y del valor, el agente puede volver a proponer lo mismo en la próxima corrida y no
 * vuelve a aparecer. Es la regla de la ficha del cliente (lib/clients/ficha.ts), llevada a ítems.
 *
 * ⚠ SIN zod a propósito: la pantalla aplica las operaciones en el acto con esta misma función, y
 * zod pesa 266 KB en el navegador (lib/auth/client-safe.test.ts). Quién valida la FORMA de cada
 * valor se pasa como parámetro: el servidor pasa el estricto (`esquemas.ts`); la pantalla, el libre
 * —el servidor vuelve a validar todo, y su respuesta es la que queda—.
 */
import { CIERRES, DESPUES, type Cierre, type Despues, type Letra } from "@/lib/escala/documento/tipos";
import { aFecha, hoyEnCostaRica } from "./fechas";
import { MAX_SESIONES, type GuiaDeLaSesion, type SesionPlaneada } from "./guia";
import { aplicarCambioDeLaGuia, hayAjustes, type CambioDeLaGuia } from "./ajustes-de-la-guia";
import type { ComoLlego } from "./como-llego";
import { calcularLaPerdida, type PerdidaValidada } from "./perdida";
import { esClaveDeLoQueSabes } from "./lo-que-sabes";
import type { ContactoPrevio, ContextoDeLaExploracion, ContextoPropuesto, TarjetasDeLoQueSabemos } from "./contexto-de-la-exploracion";
import type { Cumplimiento } from "./despues-de-la-sesion";
import {
  MAX_AJUSTES_DESCARTADOS,
  MAX_RESPUESTA_PARA_LA_GUIA,
  mismoTexto,
  sumarRespuestas,
  type AjusteDelObjetivo,
  type HallazgosDeLaExploracion,
  type PreguntaConOpciones,
  type PreguntasParaLaGuia,
  type RespuestaParaLaGuia,
} from "./objetivo-y-hallazgos";
import type { PosicionamientoDelProspecto } from "./posicionamiento";
import type { TarjetasDeLaEscala } from "./tarjetas-de-la-escala";
import { firmaDelArea, TOPE_DE_LA_DESCRIPCION_A_MANO, type DescripcionGuardada } from "./descripcion-de-la-escala";
import type { ClaveDeEquipo } from "./equipos";
import { editarElResumen, type CamposDelItemNuevo, type ResumenGuardado } from "./resumen-de-la-escala";
import type { ResumenAnterior } from "./resumen-anterior";
import type { ActividadDelCaso, CasosAnteriores, LugarEnElPlan, ParaVentas, ValorDeVenta } from "@/lib/casos-de-uso/armado";
import { vuelveASugeridos, type Personalizacion, type RevisionDeLosCasos } from "@/lib/casos-de-uso/personalizar";
import type { OrdenDeLosCasos } from "@/lib/casos-de-uso/orden";
import type { CapaDelCaso, ConexionDelCaso } from "@/lib/casos-de-uso/capas";
import type { LecturaDelConsultor } from "@/lib/casos-de-uso/lectura-del-consultor";
import { conElNombreDelVendedor, type CasoRenombrado } from "@/lib/casos-de-uso/reglas-de-la-sugerencia";
import { CLAVE_DE_LA_PAGINA, MAX_TEXTO_DE_LA_PAGINA, MAX_TEXTOS_DE_LA_PAGINA } from "@/lib/external/textos-de-la-pagina";
import {
  definicionDe,
  esDeLista,
  TIPO_DE_CASILLA,
  TOPE_DE_LA_LISTA,
  type Cifras,
  type ClaveDeCasilla,
  type Meta,
  type Objecion,
  type Persona,
  type Reto,
  type ValoresDeCasillas,
} from "./casillas";

// ── Las piezas ────────────────────────────────────────────────────────────────

export const NIVELES = ["D", "I", "F", "E", "O"] as const satisfies readonly Letra[];

/**
 * De dónde salió el nivel estimado de una dimensión. Dos clases, y el mapa de la escala las pinta
 * distinto:
 *   - HIPÓTESIS (`test`, `hipotesis`): lo que se cree antes de hablar con el cliente —lo que marcó
 *     en el test, con la escala anterior, o lo que el agente deduce de HubSpot—. Se explora en la
 *     reunión para saber si está ahí o no.
 *   - EVIDENCIA (`reunion`, `portal`, `vendedor`): lo dijo el cliente, se vio en su portal o lo
 *     marcó el vendedor.
 */
export const FUENTES_DEL_NIVEL = ["test", "hipotesis", "reunion", "portal", "vendedor"] as const;
export type FuenteDelNivel = (typeof FUENTES_DEL_NIVEL)[number];
export const ETIQUETA_DE_LA_FUENTE: Record<FuenteDelNivel, string> = {
  test: "El test",
  hipotesis: "Hipótesis del agente",
  reunion: "Reunión",
  portal: "Portal",
  vendedor: "Lo marcó el vendedor",
};

/** ¿El nivel es una hipótesis (para explorar) y no algo que dijo el cliente o se vio? */
export function esFuenteDeHipotesis(f: FuenteDelNivel): boolean {
  return f === "test" || f === "hipotesis";
}

export interface EstimadoGuardado {
  nivel: Letra;
  fuente: FuenteDelNivel;
  /** La frase que lo respalda, en palabras del cliente. */
  evidencia?: string;
  /** Por qué ese nivel, en una o dos frases que el vendedor pueda decir (lo escribe el agente). */
  porQue?: string;
  /** «No sé»: cuenta como el nivel más bajo, como dice la escala. */
  noSabe?: boolean;
  /** Una respuesta dejó ver un riesgo de la dimensión: no se estima por encima de Funcional. */
  riesgo?: boolean;
  /**
   * Quién lo validó y cuándo (26 nov, «Validado por Marco · 26 nov»): lo pone el servidor cuando una persona usa lo que
   * propuso Nexus o marca el nivel (`conQuienLaValido`). Solo en lo confirmado; lo de antes no lo tiene.
   */
  validada?: { por: string | null; en: string };
}

/** Lo que pide Funcional, criterio por criterio: guía de lo que falta. No cambia el nivel estimado. */
export const ESTADOS_DEL_CRITERIO = ["tiene", "no_tiene", "no_se"] as const;
export type EstadoDelCriterio = (typeof ESTADOS_DEL_CRITERIO)[number];
export interface EstadoDeCriterio {
  estado: EstadoDelCriterio;
  cita?: string;
}

/** Por qué se profundiza en una dimensión. */
export const MOTIVOS_PARA_EXPLORAR = ["indicio", "meta", "riesgo", "otro"] as const;
export type MotivoParaExplorar = (typeof MOTIVOS_PARA_EXPLORAR)[number];
export const ETIQUETA_DEL_MOTIVO: Record<MotivoParaExplorar, string> = {
  indicio: "Quedó debajo de Funcional",
  meta: "Toca una meta del cliente",
  riesgo: "Dejó ver un riesgo",
  otro: "Otro motivo",
};
export interface AExplorar {
  motivo: MotivoParaExplorar;
  razon?: string;
}

/** Lo que la escala pide registrar en toda medición y no sale de otro lado («Datos que guarda cada medición»). */
export interface Medicion {
  pais?: string;
  personasEmpresa?: string;
  personasEquipo?: string;
}

/**
 * Un caso de uso elegido para la propuesta, con el área que lleva a Funcional y por qué. Puede ser
 * del catálogo de Smarteam (`cat-<id>`, lib/casos-de-uso), una fila de la tabla `UseCase` (su id) o uno que propuso el agente sin el catálogo
 * (id `ia-…`, ver `idDeCasoLibre`): ese no tiene precio ni fila en el catálogo, y entra a la
 * propuesta solo como contexto. El título se guarda con el elegido: la propuesta y el traspaso lo
 * nombran sin depender de que el catálogo siga igual.
 */
export interface CasoDeUsoElegido {
  titulo: string;
  areaId: string | null;
  razon?: string;
  /** Qué se implementa y cómo se usa, en dos o tres frases (los que propone el agente). */
  descripcion?: string;
  /** Las dimensiones de la escala que mueve (ids). */
  dimensiones?: string[];
  /**
   * 2026-11-08 (lib/casos-de-uso/armado.ts): sus actividades de la biblioteca, cuando son suyas (las armó el agente o
   * las cambió el vendedor). Sin ellas, un caso del catálogo usa las marcadas en su ficha. De ahí salen las horas y el
   * precio mínimo.
   */
  actividades?: ActividadDelCaso[];
  /** Lo que el caso necesita y ninguna actividad de la biblioteca cubre (lo dice el agente). */
  sinActividad?: string;
  /** Cómo subir el ticket vendiendo por valor. Interno: nunca llega a la propuesta del cliente. */
  valorDeVenta?: ValorDeVenta;
  /** Cuándo lo armó el agente con la biblioteca (ISO). Sin esto, el caso es de antes y «Regenerar» lo actualiza. */
  armado?: string;
  /** El vendedor cambió sus actividades: regenerar no lo pisa, deja la versión nueva al lado. */
  aMano?: boolean;
  /**
   * 2026-11-08: el título del catálogo cuando el agente lo personalizó para esta empresa (`titulo` es el personalizado).
   * Sin esto, el título es el del catálogo (o uno propio).
   */
  tituloDelCatalogo?: string;
  /** Para quien vende: por qué tiene sentido para esta empresa y cómo se armó. Nunca llega a la propuesta del cliente. */
  paraVentas?: ParaVentas;
  /** Su lugar en el plan que propuso el agente (uno detrás de otro). */
  plan?: LugarEnElPlan;
  /**
   * 2026-11-08 (lib/casos-de-uso/personalizar.ts): lo personalizó el agente al aceptarlo, con el contexto de la empresa:
   * cuándo y qué cambió frente a la ficha del catálogo. Interno: nunca llega a la propuesta del cliente.
   */
  personalizado?: Personalizacion;
  /**
   * 2026-11-09 (Marco; lib/casos-de-uso/capas.ts): su capa en el plan, la que dijo el agente en un caso propio (uno del
   * catálogo usa la de su ficha): «casa» (la base), «proceso» (lo que se monta encima), «ia» o «sostener».
   */
  capa?: CapaDelCaso;
  /** 2026-11-09: los casos de esta preventa en los que se apoya o a los que alimenta (los propone el agente). Va después de ellos. */
  conexiones?: ConexionDelCaso[];
  /**
   * 2026-12-02 (lib/casos-de-uso/reglas-de-la-sugerencia.ts): el vendedor lo renombró (el título de antes y cuándo). Ningún
   * agente pisa ese título: al usar una versión nueva del caso se queda el suyo (`conElNombreDelVendedor`).
   */
  renombrado?: CasoRenombrado;
}

/** El id de un caso de uso que propuso el agente sin el catálogo: sale del título. */
export function idDeCasoLibre(titulo: string): string {
  return `ia-${fnv1a(normalizarTexto(titulo))}`;
}

/** ¿Es un caso de uso que propuso el agente, sin el catálogo? */
export const esCasoLibre = (useCaseId: string) => useCaseId.startsWith("ia-");

/**
 * Quién eligió la edición de la escala (la industria). Se elige SOLA —por la industria de HubSpot o
 * por el agente, que lee todo lo que hay de la empresa— hasta que el vendedor la cambia: desde ahí,
 * el agente ya no la toca.
 */
/** La escala que se sugiere sola (por la industria de HubSpot o por el agente), para poder volver a ella. */
export interface EscalaSugerida {
  edicion: string | null;
  cierre: Cierre | null;
  despues: Despues | null;
  por: "industria" | "agente";
  razon?: string;
}

export interface EdicionElegida {
  por: "industria" | "agente" | "vendedor";
  /** Por qué esa, en una línea (la industria de HubSpot, lo que hace la empresa). */
  razon?: string;
  /**
   * La última sugerida, aunque el vendedor haya elegido otra: «Restablecer la sugerida» vuelve a ella
   * (pedido de Elías, 2026-10-03).
   */
  sugerida?: EscalaSugerida;
}

/** La foto de «lista para proponer» en el momento de armar una propuesta (la lee la métrica). */
export interface FotoAlProponer {
  en: string;
  businessCaseId: string;
  puntos: Record<string, boolean>;
}

/** Los campos de una sesión que cambia `editarSesion`: todos menos su id y su unión (reunión, evento, «la unió Nexus»). */
export type CampoDeSesionEditable = Exclude<keyof SesionPlaneada, "id" | "reunion" | "evento" | "asociadaSola">;
export type CambioDeSesion = Partial<Pick<SesionPlaneada, CampoDeSesionEditable>>;

export interface ContenidoDeExploracion {
  version: 1;
  casillas: Partial<ValoresDeCasillas>;
  /** El nivel estimado de cada dimensión (por id: `1.7`). */
  chequeo: Record<string, EstimadoGuardado>;
  /** La versión de la escala con que se estimó el último nivel. */
  escalaVersion: string | null;
  /** Lo que pide Funcional, por criterio (`1.7.F1`). */
  falta: Record<string, EstadoDeCriterio>;
  /** Las dimensiones en las que se profundiza, con el motivo. */
  aExplorar: Record<string, AExplorar>;
  /** Por qué está cada área en juego. */
  razonesDeAreas: Record<string, string>;
  /**
   * La nota rápida de cada paso del guion de las dos reuniones fijas (hasta el 2026-10-01). Ya no se
   * escriben: se siguen leyendo como fuente del agente.
   */
  notas: Record<string, string>;
  /**
   * Las sesiones de la exploración (lib/exploraciones/guia.ts). En un prospecto, además, las reuniones
   * que entraron solas se calculan al leer, sin escribirse: se vuelven `SesionPlaneada` cuando alguien
   * les escribe algo (título, objetivo, una nota).
   */
  sesiones: SesionPlaneada[];
  medicion: Medicion;
  /** El prospecto no usa HubSpot: no hay portal que mirar (cuenta como revisado). */
  sinPortal: boolean;
  /**
   * @deprecated (etapa A, 2026-10-09): se lee y no se escribe más (desde el 2026-10-10 no existe la operación
   * que la escribía, y el POST de /api/sales/exploraciones/[id]/reuniones responde 410). Las reuniones de Meet
   * que el vendedor eligió en el buscador de «Contexto adicional». En un prospecto cuentan como unidas (son
   * sesiones); en un cliente o un proyecto van a «Fuera de la exploración». Una reunión se agrega ahora como
   * sesión (`agregarSesion`). Se leen por el chokepoint: un id de otro cliente no sale.
   */
  reunionesElegidas: string[];
  /**
   * «Fuera de la exploración» en un prospecto: las reuniones que alguien sacó (claves `origen:id`,
   * `meet:<id>` o `hubspot:<id>`). No entran solas como sesión ni el agente las lee solo. No se borra
   * nada: vuelven con un clic.
   */
  fuera: string[];
  /** Los casos de uso que van a la propuesta: del catálogo (por su id) o los que propuso el agente (`ia-…`). */
  casosDeUso: Record<string, CasoDeUsoElegido>;
  /** Los títulos de los casos de uso que el vendedor descartó: la próxima tanda no los repite. */
  casosDescartados: string[];
  /** Quién eligió la edición. null = nadie todavía (la exploración arrancó con la escala general). */
  edicionElegida: EdicionElegida | null;
  /** Lápidas: ids de lo propuesto que el vendedor descartó. */
  descartadas: string[];
  alProponer: FotoAlProponer[];
  /**
   * K2 (2026-10-27, como-llego.ts): cómo llegó el prospecto (el test, en frío, referido, un evento o la web), confirmado
   * por quien lleva la preventa. Nexus lo propone desde HubSpot; sin confirmar no se guarda. Opcional: las exploraciones
   * de antes no lo tienen.
   */
  comoLlego?: ComoLlego;
  /**
   * Punto 2 (2026-11-06): el contexto de toda la exploración, confirmado por una persona. Desde el 2026-11-08 el objetivo
   * de toda exploración es el de Smarteam (objetivo-y-hallazgos.ts) y `contexto.objetivo` es su AJUSTE para esta empresa.
   */
  contexto?: ContextoDeLaExploracion;
  /**
   * 2026-11-08 (objetivo-y-hallazgos.ts): lo que respondió el vendedor cuando Nexus le preguntó algo para armar la guía.
   * Es contexto de la exploración entera y entra a cada guía como lo más confiable. Las últimas 12.
   */
  respuestasParaLaGuia?: RespuestaParaLaGuia[];
  /** Punto 3, solo la preventa: si hubo contacto antes de la primera sesión y el mensaje que se redactó si no. */
  contactoPrevio?: ContactoPrevio;
  /**
   * 2026-11-20 (perdida.ts): cuánto pierde el cliente por no llegar a su meta, validado con él, con la cuenta que lo
   * explica. NO es una casilla a propósito: la propuesta no la lee (Elías: se usa cuando se rediseñe la propuesta); la escala
   * que ve el cliente, sí, solo por perdida-de-la-escala.ts (20 nov). Opcional: las exploraciones de antes no lo tienen.
   */
  perdida?: PerdidaValidada;
  /**
   * 21 nov (Elías: «lo que dice el usuario de Nexus debe ser lo que manda»): quién escribió cada nota de «Lo que sabes del
   * cliente» (`sabido:<id>`) y cuándo la guardó por última vez. Con eso la nota entra al Resumen de La escala como fuente
   * del equipo, de más peso que una reunión, rotulada «lo dijo <persona>» (notas-del-equipo.ts). Opcional: una nota de
   * antes no lo tiene (cuenta como del equipo, sin nombre).
   */
  autoresDeLasNotas?: Record<string, AutorDeLaNota>;
  /**
   * K5 (2026-10-27, asociar.ts): las reuniones (`meet:<id>`) que alguien dijo que NO son una sesión de la exploración
   * cuando Nexus lo preguntó. No se vuelven a sugerir ni se asocian solas. Es una lápida: no sube la versión.
   */
  asociacionesDescartadas?: string[];
  /**
   * K12 (2026-10-28): las sugerencias usadas en los últimos días, con lo que había en su lugar antes y lo que quedó. Es
   * lo que muestra «Usadas hoy» y lo que lee `deshacerUso`. Como las lápidas, no sube la versión. Opcional: las
   * exploraciones de antes no lo tienen.
   */
  usadas?: UsoDeSugerencia[];
  /**
   * Las áreas que salen en la página que ve el cliente (2026-11-08, «Acceso» de La escala): las elige el vendedor entre
   * las que Nexus detectó (equipos-de-la-escala.ts). undefined: no eligió todavía, y salen las que tienen algo confirmado.
   */
  areasAlCliente?: string[];
  /**
   * La descripción de cada equipo bajo «Resultado general» de la escala que ve el cliente (2026-11-08,
   * ./descripcion-de-la-escala.ts), por área: la del agente o la escrita a mano. Sale solo mientras los niveles del área
   * sean los de cuando se escribió. No sube la versión (como las lápidas): es un texto por área, gana el último.
   */
  descripcionesDeLaEscala?: Record<string, DescripcionGuardada>;
  /**
   * La escala interna editable (2026-11-08): lo que dice la tarjeta de una dimensión en la página del cliente, escrito por
   * una persona, con el nivel para el que se escribió. Si la dimensión cambia de nivel, deja de mostrarse (el texto habla
   * de cómo opera el área en ESE nivel) y vuelve el de la escala. Sin entrada: el de la escala.
   */
  textosDelRadar?: Record<string, TextoDelRadar>;
  /** El contexto que escribe una persona por área para el agente de la descripción (./descripcion-de-la-escala.ts). NO lo ve el cliente. */
  contextoDeLaEscala?: Record<string, string>;
  /**
   * Los textos fijos de la página que ve el cliente, cambiados para esta empresa (2026-11-16, ./textos-de-la-pagina.ts):
   * títulos, «Por dónde empezar», casos, riesgos, «Ver detalles», la bajada y lo que hicimos del Resumen. Vacío: esa
   * pieza no sale. Sin entrada: el de siempre.
   */
  textosDeLaPagina?: Record<string, string>;
  /**
   * El Resumen de la escala que ve el cliente (2026-11-09, ./resumen-de-la-escala.ts): lo que hicimos, los datos rojos con
   * su cita, los hallazgos, por qué cada equipo está donde está y la validación. Lo arma el agente y se edita en su lugar.
   * No sube la versión (como la descripción): un texto a la vez, gana el último.
   */
  resumenDeLaEscala?: ResumenGuardado;
  /**
   * DEPRECATED (21 nov, la misma tarde): ya no se escribe; lo reemplazó el historial de versiones, que la toma al abrirse.
   * El Resumen que se reemplazó al rehacerlo o al volver (21 nov, ./resumen-anterior.ts): tal como estaba, con lo escrito
   * a mano. Una sola versión atrás. No sube la versión y no lo ve el cliente.
   */
  resumenAnterior?: ResumenAnterior;
  /**
   * El día (AAAA-MM-DD, Costa Rica) en que entró cada particularidad, por su texto normalizado (`claveDeItemDeLista`). Lo
   * pone `aplicarOperaciones` a la que es nueva respecto de lo de antes (22 nov). Las de antes no lo tienen: se muestran
   * sin fecha, en el orden en que entraron.
   */
  fechasDeLasParticularidades?: Record<string, string>;
}

/** El texto de la tarjeta de una dimensión que escribió una persona, y el nivel para el que lo escribió. */
export interface TextoDelRadar {
  texto: string;
  nivel: Letra;
}

/** Los topes de lo que se escribe en la página del cliente. */
export const MAX_TEXTO_DEL_RADAR = 600;
export const MAX_CONTEXTO_DE_LA_ESCALA = 1200;

/**
 * Una sugerencia usada. `antes` y `despues` son su LUGAR (`lugarDe`): la casilla, el nivel de la dimensión, el área
 * con su razón, o la industria con el perfil. Deshacer escribe `antes` solo si el lugar sigue como lo dejó (`despues`):
 * así no pisa lo que alguien cambió después.
 */
export interface UsoDeSugerencia {
  /** El id del ítem usado: al deshacer, el ítem vuelve a la lista de pendientes. */
  id: string;
  item: ItemPropuesto;
  antes: unknown;
  despues: unknown;
  en: string;
  /** El correo de quien la usó (null: un script). */
  por: string | null;
  /** Se usó junto con otras («Pasar las N al mapa»): las del mismo lote comparten `en`. */
  lote?: boolean;
  /**
   * Entre qué sugerencias estaba (sus ids; null = era la primera o la última), contando las que se usaron antes que ella:
   * deshacer la devuelve a ese lugar. Al final de la lista quedaba escondida detrás de «Ver las N restantes» (Camosa,
   * 28 oct). `posicion`: su índice, por si ya no queda ninguna de las dos al lado. Opcionales: los usos de antes no lo tienen.
   */
  previo?: string | null;
  siguiente?: string | null;
  posicion?: number;
}

/**
 * Cuántas usadas se recuerdan, y por cuánto tiempo: «Usadas hoy» solo mira las de hoy. El tope es el de un lote
 * («usarVarias» acepta hasta 250): con uno menor, lo primero de un lote grande se aplicaba sin poder deshacerse. Cada
 * una guarda su sugerencia ENTERA, con todas sus fuentes: el panel de una reunión elige las suyas por las fuentes, y con
 * menos la sugerencia devuelta ya no aparecía ahí (Camosa, 28 oct).
 */
export const MAX_USADAS = 250;
const HORAS_DE_LAS_USADAS = 36;

/** Cuántas reuniones se pueden elegir a mano en el buscador de la preventa. */
export const MAX_REUNIONES_ELEGIDAS = 20;
/** Cuántas reuniones recuerda «Fuera de la exploración» (las más viejas se caen primero). */
export const MAX_FUERA = 200;
/** Hasta cuántos caracteres tiene el id de una reunión (los de una serie de Meet llegan a ~190). */
export const MAX_ID_DE_REUNION = 200;

export function contenidoVacio(): ContenidoDeExploracion {
  return {
    version: 1,
    casillas: {},
    chequeo: {},
    escalaVersion: null,
    falta: {},
    aExplorar: {},
    razonesDeAreas: {},
    notas: {},
    sesiones: [],
    medicion: {},
    sinPortal: false,
    reunionesElegidas: [],
    fuera: [],
    casosDeUso: {},
    casosDescartados: [],
    edicionElegida: null,
    descartadas: [],
    alProponer: [],
  };
}

/** Cuántos títulos de casos descartados se recuerdan. */
export const MAX_CASOS_DESCARTADOS = 100;

/**
 * ¿La industria (y el perfil) los eligió el vendedor? Entonces el agente ya no los cambia. Una
 * exploración de antes del 2026-10-01 no anotaba quién: ahí nada se elegía solo, así que una
 * industria o un perfil ya puestos los puso el vendedor.
 */
export function industriaDelVendedor(e: Pick<EstadoDeExploracion, "contenido" | "edicion" | "perfilCierre" | "perfilDespues">): boolean {
  const elegida = e.contenido.edicionElegida;
  if (elegida) return elegida.por === "vendedor";
  return e.edicion !== null || (e.perfilCierre !== null && e.perfilDespues !== null);
}

// ── Lo que propone el agente ──────────────────────────────────────────────────

/** El vendedor eligió la escala: desde ahora el agente no la cambia, pero la sugerida se guarda para poder volver. */
function elegidaPorElVendedor(c: ContenidoDeExploracion): EdicionElegida {
  const sugerida = c.edicionElegida?.sugerida;
  return { por: "vendedor", ...(sugerida ? { sugerida } : {}) };
}

/** A dónde va lo propuesto. */
export type DestinoDePropuesta =
  | { tipo: "casilla"; clave: ClaveDeCasilla }
  | { tipo: "nivel"; dimensionId: string }
  | { tipo: "falta"; criterioId: string }
  | { tipo: "aExplorar"; dimensionId: string }
  | { tipo: "area"; areaId: string }
  | { tipo: "edicion" }
  | { tipo: "perfil" }
  | { tipo: "casoDeUso"; useCaseId: string };

/** Una fuente citada: su id en la corrida (H3, S1…), cómo se llama y la frase exacta que lo respalda. */
export interface FuenteCitada {
  id: string;
  etiqueta: string;
  cita?: string;
}

export interface ItemPropuesto {
  /** Estable: sale del destino y del valor. Es lo que guarda la lápida. */
  id: string;
  destino: DestinoDePropuesta;
  valor: unknown;
  /** Por qué lo propone, en una línea (para las dimensiones a explorar, las áreas, los niveles). */
  razon?: string;
  fuentes: FuenteCitada[];
  corridaId: string | null;
  en: string;
}

/**
 * Los momentos del agente: preparar la primera reunión, leer las reuniones, proponer los casos de uso, armar la guía y
 * «posicionar» (2026-10-18): ubicar la escala con todo lo que Nexus sabe, desde La cuenta › La escala.
 */
export const MODOS_DE_LA_CORRIDA = ["preparar", "leer", "casos", "guia", "posicionar"] as const;
export type ModoDeLaCorrida = (typeof MODOS_DE_LA_CORRIDA)[number];

/** Una corrida del agente sobre esta exploración: qué hizo y cuándo (para la historia del lienzo). */
export interface CorridaDelAgente {
  id: string;
  modo: ModoDeLaCorrida;
  en: string;
  propuestos: number;
  /** Lo que leyó, como lo ve el vendedor («Reunión del 1 oct: Revisión del diagnóstico»). */
  leyo: string[];
  /** A dónde fue lo que propuso (claveDelDestino): la historia dice qué casillas alimentó. */
  alimento: string[];
  /** La lanzó una reunión nueva, sin que nadie apretara el botón. */
  automatica: boolean;
  /**
   * «Ubicar» (25 nov): las claves de las notas de «Lo que sabes del cliente» que leyó (`sabido:<id>`). Una nota que no está
   * acá, o que se editó después, es nueva para «Ubicar» (completar-el-diagnostico.ts › `notasSinUbicar`). Sin el campo (una
   * corrida de antes del 25 nov, o de otro modo), no leyó ninguna.
   */
  notas?: string[];
  /**
   * Cuándo leyó esas notas (ISO, al empezar): una nota editada mientras «Ubicar» corría se leyó con el texto de antes, y
   * cuenta como nueva (revisión del 25 nov). Sin el campo, cuenta desde `en`.
   */
  notasEn?: string;
}

/**
 * Lo que escribe el AGENTE, y nada más: lo propuesto, lo que ya leyó (para saber qué es nuevo) y
 * sus corridas. Vive aparte de lo confirmado a propósito: así ninguna escritura del agente puede
 * tocar lo que el vendedor confirmó, ni subirle la versión.
 */
export interface PropuestaDeExploracion {
  version: 1;
  items: ItemPropuesto[];
  /**
   * Ids de las sesiones de Meet, las actividades de HubSpot y los documentos sumados a mano que el agente
   * ya leyó. `soloNotas` (etapa A): las reuniones de Meet que leyó solo con las notas de Gemini, sin
   * transcripción. No van en `sesiones`: cuando llega la transcripción se vuelven a leer.
   */
  leidas: { sesiones: string[]; hubspot: string[]; documentos: string[]; soloNotas?: string[] };
  corridas: CorridaDelAgente[];
  /**
   * La guía de la próxima reunión (lib/exploraciones/guia.ts). Material de preparación, no un dato
   * del cliente: se muestra directo, sin «usar», y nunca llega a la propuesta ni al handoff.
   */
  guia: GuiaDeLaSesion | null;
  /**
   * La guía de cada sesión, por su id: la que se armó para ella. Así el «antes» de una sesión que ya
   * pasó muestra lo que se preparó (pedido de Elías, 2026-10-03: una pestaña por sesión).
   */
  guias: Record<string, GuiaDeLaSesion>;
  /**
   * La guía con el formato de antes que reemplazó una agenda nueva, por sesión (2026-11-06): queda plegada como «Guía
   * anterior», sin borrarse.
   */
  guiasAnteriores?: Record<string, GuiaDeLaSesion>;
  /** Lo que Nexus propuso para «Lo que ya sabemos» y nadie confirmó todavía (contexto-server.ts). */
  contextoPropuesto?: ContextoPropuesto | null;
  /**
   * Los tres objetivos sugeridos para la PRIMERA sesión (2026-11-08, objetivos-de-la-primera.ts): la primera no tiene una
   * lectura anterior que los sugiera, así que salen de lo que hay (la ficha, la industria, cómo llegó, el traspaso, las
   * notas de HubSpot). Se piden una vez por preventa, al abrir la Preparación de su primera sesión.
   */
  objetivosDeLaPrimera?: { en: string; objetivos: string[] } | null;
  /**
   * 2026-11-08 (objetivo-y-hallazgos.ts), los tres los escribe la llamada que arma la guía: el ajuste al objetivo de
   * Smarteam que sugiere para esta empresa (null = ninguno o ya se usó o descartó), lo más importante que se sabe hasta
   * ahora, y lo que le falta saber para armar la próxima guía (null = nada).
   */
  ajusteDelObjetivo?: AjusteDelObjetivo | null;
  hallazgos?: HallazgosDeLaExploracion | null;
  preguntasParaLaGuia?: PreguntasParaLaGuia | null;
  /**
   * La tarjeta de cada dimensión de La escala (2026-11-08, tarjetas-de-la-escala.ts): cómo está en simple y qué preguntar.
   * La escribe «Ubicar con las reuniones»; la corrida siguiente la reemplaza entera.
   */
  tarjetasDeLaEscala?: TarjetasDeLaEscala | null;
  /** Los ajustes que el vendedor descartó: la guía no los vuelve a sugerir (los últimos 20). Es una lápida. */
  ajustesDescartados?: string[];
  /**
   * La última reunión que leyó el agente se puso técnica (Elías, 2026-10-06): el Resumen lo avisa.
   * La reemplaza cada lectura que dice algo de la reunión más reciente; null = no se puso técnica.
   */
  alertaTecnica: AlertaTecnica | null;
  /**
   * Lo que el agente leyó de cada reunión (rediseño de las sesiones, 2026-10-07): su resumen y qué
   * se respondió de lo que se planeó preguntar. Por reunión: `meet:<id>`, `hubspot:<id>`,
   * `documento:<id>` (`claveDeLaReunion`). Las últimas 24.
   */
  lecturas: Record<string, LecturaDeReunion>;
  /**
   * El correo de seguimiento de cada reunión (2026-10-07, lib/exploraciones/correo-de-seguimiento.ts):
   * lo arma el agente a pedido y lo revisa y lo manda una persona. Por reunión, con la misma clave de
   * `lecturas`. Los últimos 24.
   */
  correos: Record<string, CorreoDeSeguimiento>;
  /**
   * El position statement del prospecto (K3, 2026-10-28; lib/exploraciones/posicionamiento.ts): la frase de Smarteam con
   * dos o tres hechos de la empresa y el frente que calza, validado contra la base. Lo arma la preparación; la última
   * reemplaza a la anterior. Material de preparación: se muestra directo, sin «usar». null = todavía no se armó.
   */
  posicionamiento?: PosicionamientoDelProspecto | null;
  /**
   * 2026-11-08 (lib/casos-de-uso/armado.ts): las sugerencias de casos que reemplazó el último «Regenerar» (las que no
   * se armaron con la biblioteca). «Deshacer» las devuelve a la lista (`devolverCasosAnteriores`).
   */
  casosAnteriores?: CasosAnteriores<ItemPropuesto> | null;
  /**
   * 2026-11-08 (lib/casos-de-uso/personalizar.ts): la última vez que el agente miró los casos (sugerir o «Revisar»), con
   * la huella de lo que leyó (para avisar si cambió algo desde entonces) y, si fue «Revisar», qué cambió.
   */
  revisionDeLosCasos?: RevisionDeLosCasos | null;
  /**
   * Décima vuelta (2026-11-08, lib/casos-de-uso/orden.ts): el orden de TODA la lista del paso «Casos de uso» (elegidos,
   * sugeridos y los de la escala) que propuso el agente en su última vuelta, con el porqué de cada lugar y el título
   * claro de los de la biblioteca.
   */
  ordenDeLosCasos?: OrdenDeLosCasos | null;
  /**
   * 2026-11-09 (Marco; lib/casos-de-uso/lectura-del-consultor.ts): la última lectura del consultor que miró el agente al
   * generar: lo que dijo, por departamento, y lo que se le pasó con su cita de la reunión. Interno, para el vendedor.
   */
  lecturaDelConsultor?: LecturaDelConsultor | null;
}

/** El correo de seguimiento de una reunión: qué entendimos, lo acordado, lo que quedó abierto y la próxima reunión. */
export interface CorreoDeSeguimiento {
  asunto: string;
  /** El correo entero, listo para copiar: lo arma el código con lo que escribió el agente. */
  cuerpo: string;
  /** Los correos del cliente que estuvieron en la reunión (sin Smarteam). Vacío si no se sabe. */
  para: string[];
  /** Cuándo lo armó el agente (ISO) y en qué corrida. */
  en: string;
  corridaId: string;
  /** Una persona lo cambió después: volver a armarlo pide confirmación. */
  editado?: boolean;
}

export const MAX_CORREOS = 24;

/** La clave de una reunión en `lecturas`: su origen y su id. */
export function claveDeLaReunion(r: { origen: string; id: string }): string {
  return `${r.origen}:${r.id}`;
}

export const MAX_LECTURAS = 24;

/** Una pregunta de lo planeado para una reunión, y si se respondió en ella. */
export interface CoberturaDeLaPregunta {
  /** A qué apunta: una tarjeta del resumen o una dimensión (`1.3`). */
  para: string;
  pregunta: string;
  respondida: boolean;
  /** Lo que respondió, en pocas palabras (solo si se respondió). */
  detalle?: string;
}

/** Lo que el agente leyó de una reunión. */
export interface LecturaDeReunion {
  /** Cómo la nombró la corrida («Reunión del 28 sep: …»): así se encuentra lo que sugirió de ella. */
  etiqueta: string;
  /** Dos o tres frases: qué se habló y qué quedó. */
  resumen: string;
  /** El objetivo con que se planeó, si había uno. */
  objetivo?: string;
  cobertura: CoberturaDeLaPregunta[];
  /**
   * Lo que estaba listo para proponer antes de leerla (los ids de `listaParaProponer`). Sin el dato en
   * el resumen que se armó después de leerla (scripts/leer-reuniones-de-preventas.ts): no se sabe qué
   * faltaba ese día, y «Cuánto avanzó» muestra solo lo de hoy.
   */
  listosAntes?: string[];
  /** Cuándo fue (ISO) y cómo se llama: con eso una reunión de HubSpot que no estaba en la agenda aparece en Exploración. */
  fecha?: string;
  titulo?: string;
  /**
   * K11 (2026-10-28): con qué equipo del cliente era la sesión cuando se leyó (la lectura lo recibe). Sin él, se leyó
   * como sesión con la empresa entera, o antes de que la lectura recibiera el equipo: si la sesión ahora tiene uno,
   * Nexus sugiere volver a leerla (al-cambiar-el-equipo.ts).
   */
  equipo?: ClaveDeEquipo;
  /**
   * 2026-11-07 (la sesión en tres bloques, despues-de-la-sesion.ts): solo en la reunión más reciente, lo que la lectura
   * dijo además del resumen: si se cumplió el objetivo con que se planeó (solo con objetivo), lo que quedó para la próxima
   * (de 1 a 5 cosas) y el objetivo que sugiere para la siguiente sesión. Las lecturas de antes no lo tienen.
   */
  cumplido?: Cumplimiento;
  paraLaProxima?: string[];
  objetivoSiguiente?: string;
  /**
   * Séptima vuelta (2026-11-08): los objetivos que sugiere para la siguiente sesión, hasta tres, cada uno con un enfoque
   * distinto (el primero es `objetivoSiguiente`). La Preparación los muestra como tarjetas; sin esta lista, una sola.
   */
  objetivosSiguientes?: string[];
  /**
   * Sexta vuelta (2026-11-08): solo en la más reciente, lo que Nexus necesita saber para armar la guía de la siguiente
   * sesión, cada pregunta con sus respuestas probables. Se muestra en esa sesión mientras no tenga guía propia.
   */
  preguntasParaLaSiguiente?: PreguntaConOpciones[];
  en: string;
  corridaId: string;
}

/** Cuándo una conversación de venta se puso técnica, con la frase que lo muestra. */
export interface AlertaTecnica {
  /** La reunión, como la ve el vendedor: «Reunión del 1 oct: Revisión del diagnóstico». */
  reunion: string;
  /** De qué se habló: integraciones, migración de datos, una API… (hasta 4). */
  temas: string[];
  /** En qué parte de la reunión, si se sabe («al hablar del ERP»). */
  momento?: string;
  /** La frase literal que lo muestra (verificada contra la reunión). */
  cita?: string;
  en: string;
  corridaId: string;
  /** Alguien ya la vio y la cerró. */
  vista?: boolean;
}

export function propuestaVacia(): PropuestaDeExploracion {
  return {
    version: 1,
    items: [],
    leidas: { sesiones: [], hubspot: [], documentos: [], soloNotas: [] },
    corridas: [],
    guia: null,
    guias: {},
    alertaTecnica: null,
    lecturas: {},
    correos: {},
    posicionamiento: null,
  };
}

/** Tope de lo pendiente: lo más viejo se cae primero. */
const MAX_ITEMS = 250;

/**
 * Tope de las lápidas. Holgado a propósito: si una lápida se cae, lo descartado VUELVE a
 * proponerse (y los niveles del test se re-proponen en cada corrida).
 */
export const MAX_DESCARTADAS = 2000;

const esObjeto = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);

/** Texto comparable: sin mayúsculas, sin tildes y con los espacios colapsados. */
export function normalizarTexto(s: string): string {
  return s
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/** JSON con las claves ordenadas y los textos normalizados: dos valores iguales dan el mismo texto. */
/** JSON con las claves ordenadas y SIN normalizar: lo que decide si cambió lo confirmado (una tilde cuenta). */
function exacto(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(exacto).join(",")}]`;
  if (esObjeto(v)) {
    return `{${Object.keys(v)
      .filter((k) => v[k] !== undefined)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${exacto(v[k])}`)
      .join(",")}}`;
  }
  return JSON.stringify(v ?? null);
}

function canonico(v: unknown): string {
  if (typeof v === "string") return JSON.stringify(normalizarTexto(v));
  if (Array.isArray(v)) return `[${v.map(canonico).join(",")}]`;
  if (esObjeto(v)) {
    return `{${Object.keys(v)
      .filter((k) => v[k] !== undefined)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canonico(v[k])}`)
      .join(",")}}`;
  }
  return JSON.stringify(v ?? null);
}

/** FNV-1a de 32 bits, en hexa: corto, estable y sin depender de `crypto` (corre en el navegador). */
function fnv1a(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}

/** La clave del destino: dos propuestas al mismo destino escalar se reemplazan. */
export function claveDelDestino(d: DestinoDePropuesta): string {
  switch (d.tipo) {
    case "casilla":
      return `casilla:${d.clave}`;
    case "nivel":
      return `nivel:${d.dimensionId}`;
    case "falta":
      return `falta:${d.criterioId}`;
    case "aExplorar":
      return `aExplorar:${d.dimensionId}`;
    case "area":
      return `area:${d.areaId}`;
    case "edicion":
      return "edicion";
    case "perfil":
      return "perfil";
    case "casoDeUso":
      return `casoDeUso:${d.useCaseId}`;
  }
}

/**
 * El id de lo propuesto. Para el NIVEL cuenta el nivel y si es hipótesis (no la frase que lo
 * respalda): si el vendedor descartó «Datos en Inicial», otra corrida que diga lo mismo con otra
 * cita no vuelve; pero descartar la HIPÓTESIS «Datos en Inicial» no tapa lo que el cliente diga
 * después en una reunión.
 */
export function idDelItem(destino: DestinoDePropuesta, valor: unknown): string {
  const valorQueCuenta =
    destino.tipo === "nivel" && esObjeto(valor)
      ? esFuenteDeHipotesis(valor.fuente as FuenteDelNivel)
        ? { nivel: valor.nivel, hipotesis: true }
        : { nivel: valor.nivel }
      : destino.tipo === "falta" && esObjeto(valor)
        ? { estado: valor.estado }
        : destino.tipo === "casoDeUso" && esObjeto(valor) && typeof valor.armado === "string"
          ? // Armado con la biblioteca (2026-11-08): otro id que el de antes, para que una lápida vieja no tape el rearmado.
            { armado: true }
          : destino.tipo === "aExplorar" || destino.tipo === "area" || destino.tipo === "casoDeUso"
            ? null
            : valor;
  return `${claveDelDestino(destino)}:${fnv1a(canonico(valorQueCuenta))}`;
}

/** ¿El destino recibe un ítem más (lista) o se reemplaza entero (escalar)? */
export function destinoDeLista(d: DestinoDePropuesta): boolean {
  return d.tipo === "casilla" && esDeLista(TIPO_DE_CASILLA[d.clave]);
}

// ── El estado editable ────────────────────────────────────────────────────────

/** Lo que una operación puede cambiar de una exploración. */
export interface EstadoDeExploracion {
  contenido: ContenidoDeExploracion;
  propuesta: PropuestaDeExploracion;
  areas: string[];
  edicion: string | null;
  perfilCierre: Cierre | null;
  perfilDespues: Despues | null;
  responsableEmail: string | null;
  archivada: boolean;
}

/** El texto con que se compara un ítem de lista contra los que ya están confirmados (lo usa también «Hablar con Nexus»). */
export function claveDeItemDeLista(clave: ClaveDeCasilla, item: unknown): string {
  switch (TIPO_DE_CASILLA[clave]) {
    case "metas":
      return normalizarTexto((item as Meta).que ?? "");
    case "retos":
      return normalizarTexto((item as Reto).texto ?? "");
    case "objeciones":
      return normalizarTexto((item as Objecion).texto ?? "");
    case "autoridad": {
      const p = item as Persona;
      return `${normalizarTexto(p.nombre ?? "")}|${p.rol ?? ""}`;
    }
    default:
      return normalizarTexto(typeof item === "string" ? item : "");
  }
}

/** ¿Lo propuesto ya está confirmado tal cual? Entonces no hace falta proponerlo. */
export function yaEstaConfirmado(estado: EstadoDeExploracion, destino: DestinoDePropuesta, valor: unknown): boolean {
  const c = estado.contenido;
  switch (destino.tipo) {
    case "casilla": {
      const actual = c.casillas[destino.clave];
      if (actual === undefined) return false;
      if (destinoDeLista(destino)) {
        const k = claveDeItemDeLista(destino.clave, valor);
        return (actual as unknown[]).some((x) => claveDeItemDeLista(destino.clave, x) === k);
      }
      // Cifras: ya está si cada campo propuesto dice lo mismo que el confirmado.
      if (TIPO_DE_CASILLA[destino.clave] === "cifras" && valor && typeof valor === "object") {
        const a = actual as Record<string, unknown>;
        return Object.entries(valor as Record<string, unknown>).every(([k, x]) => normalizarTexto(String(a[k] ?? "")) === normalizarTexto(String(x ?? "")));
      }
      return canonico(actual) === canonico(valor);
    }
    case "nivel": {
      /* El mismo nivel ya confirmado. Pero si lo confirmado es una hipótesis y lo propuesto trae
         evidencia (lo dijo el cliente), NO está confirmado: es la evidencia que faltaba. */
      const actual = c.chequeo[destino.dimensionId];
      const v = valor as EstimadoGuardado;
      return !!actual && actual.nivel === v.nivel && (!esFuenteDeHipotesis(actual.fuente) || esFuenteDeHipotesis(v.fuente));
    }
    case "falta":
      return c.falta[destino.criterioId]?.estado === (valor as EstadoDeCriterio).estado;
    case "aExplorar":
      return destino.dimensionId in c.aExplorar;
    case "area":
      return estado.areas.includes(destino.areaId);
    case "edicion":
      return estado.edicion === (valor as { slug: string | null }).slug;
    case "perfil": {
      const p = valor as { cierre: Cierre; despues: Despues };
      return estado.perfilCierre === p.cierre && estado.perfilDespues === p.despues;
    }
    case "casoDeUso": {
      /* Un caso ya elegido. Desde el 2026-11-08 el agente rearma los elegidos con la biblioteca (`armado`): esa versión
         nueva se muestra mientras sea distinta de la elegida. La de antes, sin armar, no vuelve. */
      const elegido = c.casosDeUso[destino.useCaseId];
      if (!elegido) return false;
      return !(esObjeto(valor) && typeof valor.armado === "string") || canonico(elegido) === canonico(valor);
    }
  }
}

function unirFuentes(a: FuenteCitada[], b: FuenteCitada[]): FuenteCitada[] {
  const out = [...a];
  for (const f of b) if (!out.some((x) => x.id === f.id && x.cita === f.cita)) out.push(f);
  return out.slice(0, 12);
}

/**
 * Qué tanto pesa un nivel propuesto: lo que marcó en el test (escala anterior) < la hipótesis del
 * agente (que ya leyó el test y lo demás) < lo que dijo el cliente o se vio. 0 = no es un nivel.
 */
function pesoDelNivel(it: ItemPropuesto): number {
  if (it.destino.tipo !== "nivel" || !esObjeto(it.valor)) return 0;
  const f = it.valor.fuente as FuenteDelNivel;
  return f === "test" ? 1 : f === "hipotesis" ? 2 : 3;
}

/**
 * ¿La fuente es algo que dijo o hizo el cliente? El test (T), su actividad en HubSpot (H: correos,
 * notas, reuniones), una reunión de Meet (S), algo sumado a mano (M) y las notas del vendedor (N). La
 * ficha de la empresa (E0), sus contactos y negocios (C0, D0), su sitio (W0), lo que se encontró en
 * internet (W1, W2) y lo que Nexus ya sabe de la cuenta (A0 en la preventa, F0 en un proyecto: la memoria
 * de la cuenta) no lo son.
 */
export function esFuenteDelCliente(id: string): boolean {
  /* V0 y Q0 son de la exploración de un proyecto (fuentes-del-proyecto.ts): el handoff se escribió con
     las reuniones de venta y los cuestionarios los contestó el cliente. */
  return /^[THSMNVQ]\d/.test(id);
}

/**
 * Las casillas del marco que solo pueden salir de lo que dijo o hizo el cliente (Elías, 2026-10-07).
 * «Quién decide» no está: los contactos de HubSpot son un hecho, y el papel ya exige que la fuente lo diga.
 */
export const CASILLAS_QUE_DICE_EL_CLIENTE = ["metas", "planes", "retos", "tiempos", "presupuesto", "consecuencias", "implicaciones", "obstaculos", "negocio", "embudo"] as const satisfies readonly ClaveDeCasilla[];

/**
 * ¿A esta propuesta le falta fundamento del cliente? Un nivel o una casilla del marco que solo cita la
 * ficha de la empresa, su sitio o lo que se encontró en internet. No se propone ni se muestra: en
 * Automóvil Club (2026-10-07), sin una sola reunión, el agente había armado un diagnóstico entero (24
 * niveles desde la ficha y el sitio, y tres retos copiados de la investigación de su industria). Sin
 * una pista del cliente, la dimensión queda sin nivel y se pregunta en la reunión.
 */
export function sinFundamentoDelCliente(it: Pick<ItemPropuesto, "destino" | "fuentes">): boolean {
  const pide =
    it.destino.tipo === "nivel" || (it.destino.tipo === "casilla" && (CASILLAS_QUE_DICE_EL_CLIENTE as readonly string[]).includes(it.destino.clave));
  return pide && !(it.fuentes ?? []).some((f) => esFuenteDelCliente(f.id));
}

/**
 * ¿La escala tiene alguna base? Un nivel confirmado, o uno propuesto con fundamento del cliente. Sin
 * eso, los casos de uso no tienen sobre qué apoyarse (Elías, 2026-10-07: «debería sugerirlo cuando la
 * escala se empiece a rellenar, si no, ¿sobre qué base va a sugerir?»): ni se proponen ni se muestran.
 */
export function laEscalaTieneBase(estado: EstadoDeExploracion): boolean {
  if (Object.keys(estado.contenido.chequeo).length > 0) return true;
  const lapidas = new Set(estado.contenido.descartadas);
  return estado.propuesta.items.some((it) => it.destino.tipo === "nivel" && !lapidas.has(it.id) && !sinFundamentoDelCliente(it));
}

/** ¿Es la hipótesis de un nivel (del test o del agente)? Es la capa del mapa: no hay que «usarla». */
export function esHipotesisDeNivel(it: ItemPropuesto): boolean {
  const p = pesoDelNivel(it);
  return p === 1 || p === 2;
}

/**
 * Suma lo que propuso una corrida a lo pendiente. No entra lo descartado (lápida), ni lo que ya está
 * confirmado igual. Un destino escalar queda con UNA sola propuesta: la más nueva reemplaza a la
 * anterior, salvo que pese menos (una hipótesis no pisa lo que dijo el cliente). Lo repetido junta
 * sus fuentes.
 */
/**
 * ¿Lo tapa una lápida? La versión nueva de un caso que YA está elegido no (2026-11-08): no es volver a sugerirlo, es
 * actualizarlo, y una lápida vieja del mismo caso (lo descartó antes de elegirlo desde la lista) lo dejaba sin armar.
 */
function tapadoPorLapida(estado: EstadoDeExploracion, it: Pick<ItemPropuesto, "id" | "destino">, lapidas: ReadonlySet<string>): boolean {
  if (!lapidas.has(it.id)) return false;
  return !(it.destino.tipo === "casoDeUso" && it.destino.useCaseId in estado.contenido.casosDeUso);
}

export function fusionarPropuestas(estado: EstadoDeExploracion, nuevos: ItemPropuesto[]): PropuestaDeExploracion {
  const base = estado.propuesta;
  const lapidas = new Set(estado.contenido.descartadas);
  let items = [...estado.propuesta.items];
  for (const nuevo of nuevos) {
    let n = nuevo;
    if (tapadoPorLapida(estado, n, lapidas) || yaEstaConfirmado(estado, n.destino, n.valor)) continue;
    const peso = pesoDelNivel(n);
    /* Una hipótesis no compite con lo que ya dijo el cliente: si el nivel confirmado tiene evidencia,
       la hipótesis sobra. */
    if (peso === 1 || peso === 2) {
      const confirmado = estado.contenido.chequeo[(n.destino as { dimensionId: string }).dimensionId];
      if (confirmado && !esFuenteDeHipotesis(confirmado.fuente)) continue;
    }
    const i = items.findIndex((x) => x.id === n.id);
    if (i >= 0) {
      /* El mismo nivel y la misma clase: queda el que más pesa (la hipótesis del agente sobre lo que
         marcó en el test), con las fuentes de los dos. */
      items[i] =
        peso < pesoDelNivel(items[i])
          ? { ...items[i], fuentes: unirFuentes(items[i].fuentes, n.fuentes) }
          : { ...n, fuentes: unirFuentes(items[i].fuentes, n.fuentes) };
      continue;
    }
    // Al volver a preparar, una hipótesis no pisa un nivel pendiente que pesa más (el que salió de una reunión).
    if (peso > 0) {
      const clave = claveDelDestino(n.destino);
      if (items.some((x) => claveDelDestino(x.destino) === clave && !lapidas.has(x.id) && pesoDelNivel(x) > peso)) continue;
    }
    if (!destinoDeLista(n.destino)) {
      const clave = claveDelDestino(n.destino);
      /* Negocio y Embudo (2026-11-20): lo pendiente sin usar se SUMA a lo nuevo, campo por campo (gana lo nuevo). La
         sesión 1 trae el ticket y la 2 el volumen: la propuesta del ticket no puede desaparecer sin que nadie la vea. */
      if (n.destino.tipo === "casilla" && TIPO_DE_CASILLA[n.destino.clave] === "cifras") {
        const previas = items.filter((x) => claveDelDestino(x.destino) === clave && !lapidas.has(x.id));
        if (previas.length) {
          const valor = Object.assign({}, ...previas.map((p) => p.valor as Cifras), n.valor as Cifras) as Cifras;
          n = { ...n, valor, id: idDelItem(n.destino, valor), fuentes: previas.reduce((f, p) => unirFuentes(f, p.fuentes), n.fuentes) };
        }
      }
      items = items.filter((x) => claveDelDestino(x.destino) !== clave);
    }
    items.push(n);
  }
  return { ...base, items: items.slice(-MAX_ITEMS) };
}

/**
 * ¿Lo propuesto sigue teniendo dónde ir con la escala de ahora? Al cambiar la edición o el perfil,
 * una dimensión o un criterio pueden dejar de estar: esa propuesta ya no se puede usar ni se cuenta.
 */
export function destinoValido(d: DestinoDePropuesta, v: Validez): boolean {
  switch (d.tipo) {
    case "nivel":
    case "aExplorar":
      return v.dimensiones.has(d.dimensionId);
    case "falta":
      return v.criterios.has(d.criterioId);
    case "area":
      return v.areas.has(d.areaId);
    default:
      return true;
  }
}

/** Lo pendiente, quitando lo que ya quedó confirmado por otro camino (el vendedor lo escribió a mano). */
export function propuestaVigente(estado: EstadoDeExploracion): ItemPropuesto[] {
  const lapidas = new Set(estado.contenido.descartadas);
  // Lo que el agente propuso antes del 2026-10-07 sin fundamento del cliente tampoco se muestra; ni los casos de uso sin base en la escala.
  const conBase = laEscalaTieneBase(estado);
  return estado.propuesta.items.filter(
    (it) =>
      !tapadoPorLapida(estado, it, lapidas) &&
      !sinFundamentoDelCliente(it) &&
      (conBase || it.destino.tipo !== "casoDeUso") &&
      !yaEstaConfirmado(estado, it.destino, it.valor),
  );
}

// ── Las operaciones ───────────────────────────────────────────────────────────

/** Lo que el servidor sabe de la escala para validar ids (de la edición y las áreas de la exploración). */
export interface Validez {
  dimensiones: ReadonlySet<string>;
  criterios: ReadonlySet<string>;
  areas: ReadonlySet<string>;
  ediciones: ReadonlySet<string>;
  /**
   * El perfil habitual de cada edición, como lo dice la escala: al elegir la industria, el perfil
   * (cómo se cierra la venta y qué pasa después) se elige con ella. Sin esto, la edición cambia sola.
   */
  perfilesHabituales?: Readonly<Record<string, { cierre: Cierre; despues: Despues } | null>>;
  /** La versión de la escala publicada: queda anotada con cada nivel. */
  escalaVersion: string | null;
}

/**
 * Quién valida la FORMA de un valor. Devuelve el valor limpio, o null si no tiene la forma. El
 * servidor usa el estricto (esquemas.ts); la pantalla, el libre (el servidor vuelve a validar).
 */
export interface Validador {
  valorDeCasilla(clave: ClaveDeCasilla, v: unknown): unknown | null;
  valorDelDestino(destino: DestinoDePropuesta, v: unknown): unknown | null;
}

/** El validador de la pantalla: confía en lo que arma ella misma; el servidor decide. */
export const VALIDADOR_LIBRE: Validador = {
  valorDeCasilla: (_c, v) => (v === undefined ? null : v),
  valorDelDestino: (_d, v) => (v === undefined ? null : v),
};

/** Las operaciones que manda la pantalla. Su esquema estricto vive en esquemas.ts. */
export type Operacion =
  | { op: "casilla"; clave: ClaveDeCasilla; valor?: unknown }
  /**
   * «Aplicar» de «Hablar con Nexus» (21 nov, lib/exploraciones/nexus-en-la-preventa.ts): lo propuesto para una casilla,
   * con la regla del «Usar» de una sugerencia (`aplicarAlDestino`): una lista suma un ítem (sin repetirlo ni pasar su
   * tope), unas cifras suman sus campos y un texto se reemplaza.
   */
  | { op: "sumarACasilla"; clave: ClaveDeCasilla; valor: unknown }
  | {
      op: "nivel";
      dimensionId: string;
      estimado: EstimadoGuardado | null;
      /**
       * Solo del servidor (el esquema de la pantalla no lo deja pasar): lo medido que se copia de otra exploración
       * (punto-de-partida.ts) entra TAL CUAL, con quién lo validó allá, o sin nadie. No lo validó quien abre la cuenta.
       */
      copia?: true;
    }
  | { op: "falta"; criterioId: string; estado: EstadoDeCriterio | null }
  | { op: "aExplorar"; dimensionId: string; valor: AExplorar | null }
  | { op: "areas"; areas: string[]; razones?: Record<string, string> }
  | { op: "perfil"; cierre: Cierre | null; despues: Despues | null }
  | { op: "edicion"; edicion: string | null }
  /** Volver a la escala sugerida: el agente vuelve a poder cambiarla. */
  | { op: "restablecerEscala"; sugerida: EscalaSugerida }
  | { op: "nota"; paso: string; texto: string }
  /** La lista entera de sesiones planeadas (agregar, fechar, marcar hecha o quitar). */
  | { op: "sesiones"; sesiones: SesionPlaneada[] }
  /**
   * Agregar UNA sesión (etapa A): no reemplaza la lista, así se puede reintentar después de un 409 sin
   * pisar a otra persona. La repetida (mismo id, misma reunión o mismo evento) no se agrega dos veces.
   * Si su reunión estaba en «Fuera de la exploración», sale de ahí.
   */
  | { op: "agregarSesion"; sesion: SesionPlaneada }
  /**
   * Cambiar CAMPOS de una sesión sobre lo último guardado (2026-11-06, punto 18 de la exploración guiada): pone los de
   * `poner` y quita los de `quitar`; lo demás de la sesión queda como está ahora. Antes la pantalla mandaba la lista
   * entera armada con lo que veía, y un cambio armado con una sesión vieja (el objetivo, una casilla) borraba lo que se
   * eligió entretanto: así el «Equipo del cliente» elegido volvía a otro valor.
   */
  | { op: "editarSesion"; sesionId: string; poner: CambioDeSesion; quitar: CampoDeSesionEditable[] }
  /** Confirmar (o borrar) el contexto de la exploración. Quién y cuándo los pone quien aplica (el servidor). */
  | { op: "contexto"; valor: { objetivo: string; sabemos?: string; tarjetas?: TarjetasDeLoQueSabemos } | null }
  | { op: "contactoPrevio"; valor: ContactoPrevio | null }
  /**
   * Validar con el cliente la pérdida que calculó Nexus (perdida.ts): llega la huella de la cuenta que se vio; quien aplica
   * la vuelve a hacer con lo guardado y, si es la misma, la guarda con quién y cuándo. null: se quita la validada.
   */
  | { op: "perdida"; huella: string | null }
  /**
   * Cambiar la guía de una sesión (2026-10-18, ajustes-de-la-guia.ts): sumar, cambiar, quitar o devolver una pregunta.
   * Si la sesión todavía no existe (la próxima sin planear), se crea con ese id, como al escribir su objetivo.
   */
  | { op: "ajustarGuia"; sesionId: string; cambio: CambioDeLaGuia }
  /** Quitar sesiones por su id. En un prospecto, la pantalla suma `fuera` con su reunión en el mismo pedido. */
  | { op: "quitarSesiones"; ids: string[] }
  /** Sacar (o devolver) reuniones de la exploración de un prospecto, por su clave `origen:id`. */
  | { op: "fuera"; claves: string[]; fuera: boolean }
  /**
   * El evento del calendario de una sesión se movió o se canceló (lib/exploraciones/calendario.ts): toma
   * la fecha nueva (`fecha` es el día de `inicio` en Costa Rica) sin tocar lo demás de la sesión.
   */
  | { op: "evento"; sesionId: string; inicio?: string; fin?: string; titulo?: string; cancelada?: boolean; revisadoEn?: string }
  | { op: "medicion"; medicion: Medicion }
  | { op: "sinPortal"; valor: boolean }
  /** Qué áreas ve el cliente en su página. null: vuelve a lo que propone Nexus. */
  | { op: "areasAlCliente"; areas: string[] | null }
  /**
   * La descripción de un equipo en la escala que ve el cliente, escrita a mano (2026-11-08). null o vacía: se borra la
   * guardada (también la del agente) y sale la de respaldo.
   */
  | { op: "descripcionDeLaEscala"; areaId: string; texto: string | null }
  /** El texto de la tarjeta de una dimensión en la página del cliente (null: vuelve el de la escala). */
  | { op: "textoDelRadar"; dimensionId: string; valor: TextoDelRadar | null }
  /** El contexto de un área para el agente de la descripción; no lo ve el cliente (null o vacío: se quita). */
  | { op: "contextoDeLaEscala"; areaId: string; texto: string | null }
  /**
   * Un texto del Resumen de la escala, editado en su lugar (`editarElResumen`, ./resumen-de-la-escala.ts). null: se quita o
   * vuelve al de los datos. `campos` (25 nov): las demás partes de un ítem NUEVO de varias partes (un punto clave, un paso),
   * para que nazca entero de una vez (lo usa Nexus; la edición a mano agrega solo el título y completa después).
   * `citasDe` (25 nov): la cifra grande toma la cita de esa cifra de un equipo (`op:<área>:cifra:<id>`), si la sostiene.
   */
  | { op: "resumenDeLaEscala"; clave: string; texto: string | null; campos?: CamposDelItemNuevo; citasDe?: string }
  /** Un texto fijo de la página del cliente (lib/external/textos-de-la-pagina.ts). null: vuelve el de siempre; "": no sale. */
  | { op: "textoDeLaPagina"; clave: string; texto: string | null }
  | { op: "casoDeUso"; useCaseId: string; valor: CasoDeUsoElegido | null }
  /**
   * 2026-11-08 (pedido 4 de Elías): quitar un caso elegido. El que propuso el agente vuelve a los sugeridos con su porqué
   * (y sus actividades, si ya se personalizó); con `descartar`, se descarta: no vuelve ni lo repite el agente.
   */
  | { op: "quitarCaso"; useCaseId: string; descartar?: boolean }
  | { op: "usar"; itemId: string; valor?: unknown }
  /** «Usar todas»: cada una por su cuenta; la que ya no está o ya no corresponde se salta. */
  | { op: "usarVarias"; items: { itemId: string; valor?: unknown }[] }
  /**
   * K12: deshacer sugerencias usadas, por el id de su uso (`contenido.usadas`). Lo que había antes sale de lo guardado,
   * no de la pantalla. Se deshacen de la última a la primera; la que cambió después de usarla se queda como está.
   */
  | { op: "deshacerUso"; ids: string[] }
  | { op: "descartar"; itemIds: string[] }
  /**
   * 2026-11-08: «Deshacer» de «Regenerar» en Casos de uso: devuelve a la lista las sugerencias de casos que reemplazó
   * esa corrida (`propuesta.casosAnteriores`, si es la suya) y quita las que dejó ella sin usar.
   */
  | { op: "devolverCasosAnteriores"; corridaId: string }
  | { op: "responsable"; email: string | null }
  /** «Entendido» en el aviso de que la última reunión se puso técnica. */
  | { op: "alertaTecnicaVista" }
  /** K2: cómo llegó el prospecto, confirmado por una persona (null = volver a «sin confirmar»). */
  | { op: "comoLlego"; valor: ComoLlego | null }
  /**
   * 2026-11-08: el ajuste al objetivo de Smarteam para esta empresa, usado o escrito por una persona (null = quitarlo).
   * `vista`: la sugerencia que tenía delante; solo ESA sale de lo propuesto (una más nueva que no vio se queda).
   */
  | { op: "ajusteDelObjetivo"; valor: string | null; vista?: string | null }
  /** 2026-11-08: «Descartar» el ajuste que sugería Nexus (`texto`, el que se veía). Queda como lápida: no vuelve. */
  | { op: "descartarAjusteDelObjetivo"; texto: string }
  /** 2026-11-08: las respuestas a lo que preguntó Nexus para armar la guía. Las respondidas salen de lo propuesto. */
  | { op: "responderParaLaGuia"; respuestas: { pregunta: string; respuesta: string }[] }
  /** K5: «No» a la pregunta «¿Es la sesión 2 con Marketing?»: esa reunión no se vuelve a sugerir. */
  | { op: "descartarAsociacion"; claves: string[] }
  /**
   * K5, SOLO del servidor (el job `exploraciones-asociar`): une la sesión a su reunión de Meet sobre la fila de AHORA. No
   * hace nada si entretanto la sesión ya tiene reunión o resultado, si la reunión ya es de otra sesión, o si alguien la
   * descartó o la sacó: un «No» que llegó mientras el job calculaba manda. `fecha`: el día de la reunión en Costa Rica.
   */
  | { op: "asociarSola"; sesionId: string; reunionId: string; fecha: string; en: string }
  /** El correo de seguimiento de una reunión, cambiado a mano (el asunto, el cuerpo o los dos). */
  | { op: "correo"; clave: string; asunto?: string; cuerpo?: string }
  | { op: "archivar" };

export type ResultadoDeOperaciones = { ok: true; estado: EstadoDeExploracion } | { ok: false; error: string };

function conCasilla<K extends ClaveDeCasilla>(
  c: ContenidoDeExploracion,
  clave: K,
  valor: ValoresDeCasillas[K] | undefined,
): ContenidoDeExploracion {
  const casillas = { ...c.casillas };
  if (valor === undefined || (Array.isArray(valor) && valor.length === 0) || valor === "") delete casillas[clave];
  else casillas[clave] = valor;
  return { ...c, casillas };
}

/** Aplica un valor (de una operación o de lo propuesto) a su destino. Devuelve un error legible si no corresponde. */
function aplicarAlDestino(
  estado: EstadoDeExploracion,
  destino: DestinoDePropuesta,
  valor: unknown,
  validez: Validez,
  validador: Validador,
): ResultadoDeOperaciones {
  const v = validador.valorDelDestino(destino, valor);
  if (v === null) return { ok: false, error: "El valor no tiene la forma de esa casilla." };
  const c = estado.contenido;

  switch (destino.tipo) {
    case "casilla": {
      if (destinoDeLista(destino)) {
        const actual = (c.casillas[destino.clave] as unknown[] | undefined) ?? [];
        const k = claveDeItemDeLista(destino.clave, v);
        if (actual.some((x) => claveDeItemDeLista(destino.clave, x) === k)) return { ok: true, estado };
        const tope = TOPE_DE_LA_LISTA[TIPO_DE_CASILLA[destino.clave] as keyof typeof TOPE_DE_LA_LISTA];
        if (actual.length >= tope) {
          return { ok: false, error: `«${definicionDe(destino.clave).etiqueta}» ya tiene ${tope}: quita uno antes de agregar otro.` };
        }
        return {
          ok: true,
          estado: { ...estado, contenido: conCasilla(c, destino.clave, [...actual, v] as ValoresDeCasillas[ClaveDeCasilla]) },
        };
      }
      /* Negocio y Embudo (2026-11-20): lo propuesto SUMA sus campos a los que ya hay. Una sesión trae el ticket, otra los
         leads: usar la segunda no puede borrar lo de la primera. */
      if (TIPO_DE_CASILLA[destino.clave] === "cifras") {
        const actual = (c.casillas[destino.clave] as Cifras | undefined) ?? {};
        return { ok: true, estado: { ...estado, contenido: conCasilla(c, destino.clave, { ...actual, ...(v as Cifras) } as ValoresDeCasillas[ClaveDeCasilla]) } };
      }
      return { ok: true, estado: { ...estado, contenido: conCasilla(c, destino.clave, v as ValoresDeCasillas[ClaveDeCasilla]) } };
    }
    case "nivel": {
      if (!validez.dimensiones.has(destino.dimensionId)) return { ok: false, error: `La dimensión ${destino.dimensionId} no está en juego.` };
      return {
        ok: true,
        estado: {
          ...estado,
          contenido: {
            ...c,
            chequeo: { ...c.chequeo, [destino.dimensionId]: v as EstimadoGuardado },
            escalaVersion: validez.escalaVersion ?? c.escalaVersion,
          },
        },
      };
    }
    case "falta": {
      if (!validez.criterios.has(destino.criterioId)) return { ok: false, error: `El criterio ${destino.criterioId} no está en juego.` };
      return { ok: true, estado: { ...estado, contenido: { ...c, falta: { ...c.falta, [destino.criterioId]: v as EstadoDeCriterio } } } };
    }
    case "aExplorar": {
      if (!validez.dimensiones.has(destino.dimensionId)) return { ok: false, error: `La dimensión ${destino.dimensionId} no está en juego.` };
      return { ok: true, estado: { ...estado, contenido: { ...c, aExplorar: { ...c.aExplorar, [destino.dimensionId]: v as AExplorar } } } };
    }
    case "area": {
      if (!validez.areas.has(destino.areaId)) return { ok: false, error: `El área ${destino.areaId} no existe.` };
      const razon = (v as { razon?: string }).razon;
      return {
        ok: true,
        estado: {
          ...estado,
          areas: estado.areas.includes(destino.areaId) ? estado.areas : [...estado.areas, destino.areaId],
          contenido: razon ? { ...c, razonesDeAreas: { ...c.razonesDeAreas, [destino.areaId]: razon } } : c,
        },
      };
    }
    case "edicion": {
      /* La elige el vendedor (a mano o usando lo propuesto): desde ahora el agente no la cambia. Con
         ella va su perfil habitual, como lo dice la escala; el vendedor lo ajusta después si hace falta. */
      const slug = (v as { slug: string | null }).slug;
      if (slug !== null && !validez.ediciones.has(slug)) return { ok: false, error: "Esa industria no tiene edición en la escala." };
      const habitual = slug ? validez.perfilesHabituales?.[slug] : null;
      return {
        ok: true,
        estado: {
          ...estado,
          edicion: slug,
          ...(habitual ? { perfilCierre: habitual.cierre, perfilDespues: habitual.despues } : {}),
          contenido: { ...c, edicionElegida: elegidaPorElVendedor(c) },
        },
      };
    }
    case "perfil": {
      const p = v as { cierre: Cierre; despues: Despues };
      return { ok: true, estado: { ...estado, perfilCierre: p.cierre, perfilDespues: p.despues } };
    }
    case "casoDeUso": {
      const caso = v as CasoDeUsoElegido;
      if (caso.areaId !== null && !validez.areas.has(caso.areaId)) return { ok: false, error: `El área ${caso.areaId} no existe.` };
      return { ok: true, estado: { ...estado, contenido: { ...c, casosDeUso: { ...c.casosDeUso, [destino.useCaseId]: caso } } } };
    }
  }
}

// ── Usar y deshacer (K12) ─────────────────────────────────────────────────────

/** Quién cambia y cuándo: queda en cada sugerencia usada. */
/** Quién escribió una nota del equipo y cuándo (ISO). `por`: su correo (null: un script). */
export interface AutorDeLaNota {
  por: string | null;
  en: string;
}

export interface QuienCambia {
  por: string | null;
  en: string;
}

/**
 * Con qué niveles se firma lo escrito a mano (la descripción de un área, una pieza del Resumen). Desde el 9 dic el
 * diagnóstico que se ve y se publica lleva lo que propuso Nexus (lo-propuesto-en-el-diagnostico.ts): firmar con lo validado
 * solo dejaba «viejo» un texto recién escrito en un área con algo propuesto. Lo da el servidor (`aplicarCambios`); sin él,
 * lo confirmado.
 */
export interface ComoFirmar {
  firmarCon?: (estado: EstadoDeExploracion) => Readonly<Record<string, EstimadoGuardado>>;
}

interface LugarDeLaEscala {
  edicion: string | null;
  perfilCierre: Cierre | null;
  perfilDespues: Despues | null;
  edicionElegida: EdicionElegida | null;
}

/**
 * Lo que hay hoy en el lugar al que va una sugerencia: lo que «usar» reemplaza y lo que «deshacer» devuelve. En una
 * lista, el ítem igual al sugerido (o null). La industria va con el perfil y con quién la eligió: usarla cambia los tres.
 */
export function lugarDe(estado: EstadoDeExploracion, item: Pick<ItemPropuesto, "destino" | "valor">): unknown {
  const c = estado.contenido;
  const d = item.destino;
  switch (d.tipo) {
    case "casilla": {
      const actual = c.casillas[d.clave];
      if (!destinoDeLista(d)) return actual ?? null;
      const k = claveDeItemDeLista(d.clave, item.valor);
      return ((actual as unknown[] | undefined) ?? []).find((x) => claveDeItemDeLista(d.clave, x) === k) ?? null;
    }
    case "nivel":
      return c.chequeo[d.dimensionId] ?? null;
    case "falta":
      return c.falta[d.criterioId] ?? null;
    case "aExplorar":
      return c.aExplorar[d.dimensionId] ?? null;
    case "area":
      return { enJuego: estado.areas.includes(d.areaId), razon: c.razonesDeAreas[d.areaId] ?? null };
    case "edicion":
      return { edicion: estado.edicion, perfilCierre: estado.perfilCierre, perfilDespues: estado.perfilDespues, edicionElegida: c.edicionElegida } satisfies LugarDeLaEscala;
    case "perfil":
      return { perfilCierre: estado.perfilCierre, perfilDespues: estado.perfilDespues };
    case "casoDeUso":
      return c.casosDeUso[d.useCaseId] ?? null;
  }
}

const sinEntrada = <T>(r: Record<string, T>, k: string, v: T | null): Record<string, T> => {
  const out = { ...r };
  if (v === null || v === undefined) delete out[k];
  else out[k] = v;
  return out;
};

const perfilValido = (p: { perfilCierre?: unknown; perfilDespues?: unknown }) =>
  (p.perfilCierre === null || CIERRES.includes(p.perfilCierre as Cierre)) && (p.perfilDespues === null || DESPUES.includes(p.perfilDespues as Despues));

/** Vuelve a poner en su lugar lo que había (`valor` sale de `lugarDe`, guardado al usar). */
function conLugar(estado: EstadoDeExploracion, item: ItemPropuesto, valor: unknown, validez: Validez): ResultadoDeOperaciones {
  const c = estado.contenido;
  const d = item.destino;
  switch (d.tipo) {
    case "casilla": {
      if (!destinoDeLista(d)) return { ok: true, estado: { ...estado, contenido: conCasilla(c, d.clave, (valor ?? undefined) as ValoresDeCasillas[ClaveDeCasilla]) } };
      const k = claveDeItemDeLista(d.clave, item.valor);
      const actual = (c.casillas[d.clave] as unknown[] | undefined) ?? [];
      const sin = actual.filter((x) => claveDeItemDeLista(d.clave, x) !== k);
      const lista = valor === null || valor === undefined ? sin : actual.length === sin.length ? [...actual, valor] : actual.map((x) => (claveDeItemDeLista(d.clave, x) === k ? valor : x));
      return { ok: true, estado: { ...estado, contenido: conCasilla(c, d.clave, lista as ValoresDeCasillas[ClaveDeCasilla]) } };
    }
    case "nivel":
      return { ok: true, estado: { ...estado, contenido: { ...c, chequeo: sinEntrada(c.chequeo, d.dimensionId, valor as EstimadoGuardado | null) } } };
    case "falta":
      return { ok: true, estado: { ...estado, contenido: { ...c, falta: sinEntrada(c.falta, d.criterioId, valor as EstadoDeCriterio | null) } } };
    case "aExplorar":
      return { ok: true, estado: { ...estado, contenido: { ...c, aExplorar: sinEntrada(c.aExplorar, d.dimensionId, valor as AExplorar | null) } } };
    case "area": {
      const v = (esObjeto(valor) ? valor : {}) as { enJuego?: boolean; razon?: string | null };
      const areas = v.enJuego ? (estado.areas.includes(d.areaId) ? estado.areas : [...estado.areas, d.areaId]) : estado.areas.filter((a) => a !== d.areaId);
      return { ok: true, estado: { ...estado, areas, contenido: { ...c, razonesDeAreas: sinEntrada(c.razonesDeAreas, d.areaId, v.razon ?? null) } } };
    }
    case "edicion": {
      if (!esObjeto(valor)) return { ok: false, error: "No se sabe qué industria había antes." };
      const v = valor as unknown as LugarDeLaEscala;
      if (v.edicion !== null && !validez.ediciones.has(v.edicion)) return { ok: false, error: "La industria de antes ya no tiene edición en la escala." };
      if (!perfilValido(v)) return { ok: false, error: "No se sabe qué perfil había antes." };
      return {
        ok: true,
        estado: { ...estado, edicion: v.edicion, perfilCierre: v.perfilCierre, perfilDespues: v.perfilDespues, contenido: { ...c, edicionElegida: v.edicionElegida ?? null } },
      };
    }
    case "perfil": {
      if (!esObjeto(valor) || !perfilValido(valor)) return { ok: false, error: "No se sabe qué perfil había antes." };
      const v = valor as { perfilCierre: Cierre | null; perfilDespues: Despues | null };
      return { ok: true, estado: { ...estado, perfilCierre: v.perfilCierre, perfilDespues: v.perfilDespues } };
    }
    case "casoDeUso":
      return { ok: true, estado: { ...estado, contenido: { ...c, casosDeUso: sinEntrada(c.casosDeUso, d.useCaseId, valor as CasoDeUsoElegido | null) } } };
  }
}

/** ¿Se puede deshacer? Su lugar sigue como lo dejó: si alguien lo cambió después, deshacer pisaría ese cambio. */
export function sePuedeDeshacer(estado: EstadoDeExploracion, uso: UsoDeSugerencia): boolean {
  return exacto(lugarDe(estado, uso.item)) === exacto(uso.despues);
}

/**
 * Sugerencias que salen de la lista SIN quedar anotadas (descartadas, o usadas cuando ya estaban igual): las usadas que
 * las tenían de vecina pasan a tener de vecina a la que seguía. Sin esto la cadena se cortaba y deshacer las dejaba en
 * otro orden (revisión del 28 oct: usar A, descartar B, usar C y deshacer las dos dejaba C arriba de A).
 */
function soltarDeLaCadena(usadas: readonly UsoDeSugerencia[] | undefined, items: readonly ItemPropuesto[], ids: readonly string[]): UsoDeSugerencia[] | undefined {
  if (!usadas?.length) return usadas ? [...usadas] : undefined;
  let lista = [...items];
  let out = [...usadas];
  for (const id of ids) {
    const i = lista.findIndex((it) => it.id === id);
    if (i < 0) continue;
    const previo = out.find((u) => u.siguiente === id)?.id ?? lista[i - 1]?.id ?? null;
    const siguiente = out.find((u) => u.previo === id)?.id ?? lista[i + 1]?.id ?? null;
    out = out.map((u) => (u.siguiente === id ? { ...u, siguiente } : u.previo === id ? { ...u, previo } : u));
    lista = lista.filter((it) => it.id !== id);
  }
  return out;
}

/**
 * Lo confirmado de una parte, con quién lo validó y cuándo (26 nov): lo pone el servidor, nunca quien manda el cambio.
 * Un script (`por` null) también deja la fecha.
 */
export function conQuienLaValido(estado: EstadoDeExploracion, dimensionId: string, quien: QuienCambia): EstadoDeExploracion {
  const actual = estado.contenido.chequeo[dimensionId];
  if (!actual) return estado;
  return {
    ...estado,
    contenido: { ...estado.contenido, chequeo: { ...estado.contenido.chequeo, [dimensionId]: { ...actual, validada: { por: quien.por, en: quien.en } } } },
  };
}

function usarUna(
  estado: EstadoDeExploracion,
  x: { itemId: string; valor?: unknown },
  validez: Validez,
  validador: Validador,
  quien: QuienCambia,
  lote: boolean,
): ResultadoDeOperaciones {
  const lista = estado.propuesta.items;
  const posicion = lista.findIndex((it) => it.id === x.itemId);
  const item = lista[posicion];
  if (!item) return { ok: false, error: "Esa propuesta ya no está: la usó o la descartó alguien más." };
  /* Sus vecinas en la lista como era antes de usar NADA: una usada antes que ella que estaba pegada le gana a la de la
     lista de ahora (así deshacer en cualquier orden deja la lista como era). */
  const usadasAntes = estado.contenido.usadas ?? [];
  const previo = usadasAntes.find((u) => u.siguiente === item.id)?.id ?? lista[posicion - 1]?.id ?? null;
  const siguiente = usadasAntes.find((u) => u.previo === item.id)?.id ?? lista[posicion + 1]?.id ?? null;
  const antes = lugarDe(estado, item);
  const entrante = x.valor === undefined ? item.valor : x.valor;
  /* 2026-12-02 (reglas-de-la-sugerencia.ts): la versión nueva de un caso que el vendedor renombró trae el título de
     cuando se pidió; se queda el nombre del vendedor. */
  const valor =
    item.destino.tipo === "casoDeUso" && esObjeto(entrante) && typeof entrante.titulo === "string"
      ? conElNombreDelVendedor(estado.contenido.casosDeUso[item.destino.useCaseId], entrante as unknown as CasoDeUsoElegido)
      : entrante;
  const r0 = aplicarAlDestino(estado, item.destino, valor, validez, validador);
  if (!r0.ok) return r0;
  // El nivel de una parte guarda quién lo validó (26 nov), ANTES de tomar `despues`: deshacer compara con lo que quedó.
  const r = item.destino.tipo === "nivel" ? { ...r0, estado: conQuienLaValido(r0.estado, item.destino.dimensionId, quien) } : r0;
  const quedo: EstadoDeExploracion = { ...r.estado, propuesta: { ...r.estado.propuesta, items: r.estado.propuesta.items.filter((it) => it.id !== x.itemId) } };
  const despues = lugarDe(quedo, item);
  // Ya estaba igual (un ítem repetido de una lista): no hay nada que deshacer.
  if (exacto(antes) === exacto(despues)) {
    const usadas = soltarDeLaCadena(quedo.contenido.usadas, lista, [item.id]);
    return { ok: true, estado: usadas ? { ...quedo, contenido: { ...quedo.contenido, usadas } } : quedo };
  }
  const desde = Date.parse(quien.en) - HORAS_DE_LAS_USADAS * 3600_000;
  const viejas = (quedo.contenido.usadas ?? []).filter((u) => u.id !== item.id && !(Date.parse(u.en) < desde));
  const uso: UsoDeSugerencia = { id: item.id, item, antes, despues, en: quien.en, por: quien.por, ...(lote ? { lote: true } : {}), previo, siguiente, posicion };
  return { ok: true, estado: { ...quedo, contenido: { ...quedo.contenido, usadas: [...viejas, uso].slice(-MAX_USADAS) } } };
}

/**
 * La lista con la sugerencia devuelta donde estaba. Si su vecina de antes también está usada, se mira la vecina de esa,
 * y así hasta dar con una que está en la lista (o con el principio): va después de ella. Si la cadena se corta (una
 * vecina descartada o que ya se olvidó), se prueba igual con la de después, y si no, con su índice. Un uso de antes de
 * que se anotara el lugar vuelve al final, como antes.
 */
function enSuLugar(items: readonly ItemPropuesto[], uso: UsoDeSugerencia, usadas: readonly UsoDeSugerencia[]): ItemPropuesto[] {
  const en = (i: number) => [...items.slice(0, i), uso.item, ...items.slice(i)];
  if (uso.previo === undefined && uso.siguiente === undefined && uso.posicion === undefined) return [...items, uso.item];
  const porId = new Map(usadas.map((u) => [u.id, u]));
  /** La vecina que está en la lista, siguiendo la cadena: su índice, -1 si es el borde, o null si la cadena se corta. */
  const vecina = (desde: string | null | undefined, lado: "previo" | "siguiente"): number | null => {
    const vistas = new Set<string>();
    let id = desde;
    while (id) {
      const i = items.findIndex((it) => it.id === id);
      if (i >= 0) return i;
      const u = porId.get(id);
      if (!u || vistas.has(id)) return null;
      vistas.add(id);
      id = u[lado];
    }
    return id === null ? -1 : null;
  };
  const antes = vecina(uso.previo, "previo");
  if (antes !== null) return en(antes + 1);
  const despues = vecina(uso.siguiente, "siguiente");
  if (despues !== null) return en(despues < 0 ? items.length : despues);
  return en(Math.min(Math.max(uso.posicion ?? items.length, 0), items.length));
}

/** El tope de lo pendiente, sin tocar la recién devuelta: con la lista llena, se cae la más vieja de las demás. */
function recortarSinElla(items: ItemPropuesto[], id: string): ItemPropuesto[] {
  let sobran = items.length - MAX_ITEMS;
  if (sobran <= 0) return items;
  return items.filter((it) => it.id === id || sobran-- <= 0);
}

/** Deshace las usadas pedidas, de la última a la primera, y devuelve cada una a la lista de pendientes. */
function deshacerUsos(estado: EstadoDeExploracion, ids: readonly string[], validez: Validez): ResultadoDeOperaciones {
  const pedidos = new Set(ids);
  let actual = estado;
  let deshechas = 0;
  let cambiaron = 0;
  // Lo de antes no se puede volver a poner (una industria que ya no está en la escala): se dice eso, no «cambió».
  let noSePuede: string | null = null;
  for (const uso of [...(estado.contenido.usadas ?? [])].reverse()) {
    if (!pedidos.has(uso.id)) continue;
    if (!sePuedeDeshacer(actual, uso)) {
      cambiaron++;
      continue;
    }
    const r = conLugar(actual, uso.item, uso.antes, validez);
    if (!r.ok) {
      noSePuede = r.error;
      continue;
    }
    const c = r.estado.contenido;
    const items = r.estado.propuesta.items;
    /* Vuelve a la lista, salvo que ya esté, que alguien la haya descartado o que el agente haya propuesto otra para el
       mismo lugar entretanto (un lugar con un solo valor tiene una sola propuesta). */
    const clave = claveDelDestino(uso.item.destino);
    const yaEsta =
      items.some((it) => it.id === uso.id) || c.descartadas.includes(uso.id) || (!destinoDeLista(uso.item.destino) && items.some((it) => claveDelDestino(it.destino) === clave));
    actual = {
      ...r.estado,
      contenido: { ...c, usadas: (c.usadas ?? []).filter((u) => u.id !== uso.id) },
      propuesta: yaEsta ? r.estado.propuesta : { ...r.estado.propuesta, items: recortarSinElla(enSuLugar(items, uso, c.usadas ?? []), uso.id) },
    };
    deshechas++;
  }
  if (deshechas > 0) return { ok: true, estado: actual };
  return {
    ok: false,
    error: noSePuede ?? (cambiaron > 0 ? "Eso cambió después de usar la sugerencia: no se deshace para no pisar ese cambio." : "Eso ya se deshizo."),
  };
}

/**
 * Quitar un caso elegido (2026-11-08, pedido 4 de Elías: «quité los casos que ya estaban seleccionados y no volvieron a
 * los sugeridos; deberían»). El que propuso el agente vuelve a la lista de sugeridos tal como estaba (su porqué, su lugar
 * en el plan y, si ya se personalizó, sus actividades: aceptarlo de nuevo no vuelve a gastar). Uno elegido a mano del
 * catálogo vuelve solo a la lista del catálogo. Con `descartar`, sale del todo: queda su lápida y su título descartado,
 * para que el agente no lo vuelva a sugerir.
 */
function quitarCaso(estado: EstadoDeExploracion, useCaseId: string, descartar: boolean, en: string): ResultadoDeOperaciones {
  const c = estado.contenido;
  const caso = c.casosDeUso[useCaseId];
  if (!caso) return { ok: true, estado };
  const casosDeUso = { ...c.casosDeUso };
  delete casosDeUso[useCaseId];
  const destino: DestinoDePropuesta = { tipo: "casoDeUso", useCaseId };
  const id = idDelItem(destino, caso);
  // La versión nueva que hubiera al lado (una personalización sin usar) sale con él: queda la que vuelve, o ninguna.
  const sinLasDelCaso = estado.propuesta.items.filter((it) => !(it.destino.tipo === "casoDeUso" && it.destino.useCaseId === useCaseId));
  if (descartar) {
    const titulos = caso.tituloDelCatalogo && caso.tituloDelCatalogo !== caso.titulo ? [caso.titulo, caso.tituloDelCatalogo] : [caso.titulo];
    return {
      ok: true,
      estado: {
        ...estado,
        propuesta: { ...estado.propuesta, items: sinLasDelCaso },
        contenido: {
          ...c,
          casosDeUso,
          descartadas: [...c.descartadas.filter((d) => d !== id), id].slice(-MAX_DESCARTADAS),
          casosDescartados: [...c.casosDescartados.filter((t) => !titulos.includes(t)), ...titulos].slice(-MAX_CASOS_DESCARTADOS),
        },
      },
    };
  }
  if (!vuelveASugeridos(useCaseId, caso)) return { ok: true, estado: { ...estado, contenido: { ...c, casosDeUso } } };
  const item: ItemPropuesto = { id, destino, valor: caso, ...(caso.razon ? { razon: caso.razon.slice(0, 300) } : {}), fuentes: [], corridaId: null, en };
  return {
    ok: true,
    estado: {
      ...estado,
      propuesta: { ...estado.propuesta, items: [...sinLasDelCaso, item] },
      // Si una lápida vieja tenía el mismo id (una versión que alguien descartó), no lo taparía: quitarlo no es descartarlo.
      contenido: { ...c, casosDeUso, descartadas: c.descartadas.filter((d) => d !== id) },
    },
  };
}

function aplicarUna(estado: EstadoDeExploracion, op: Operacion, validez: Validez, validador: Validador, quien: QuienCambia, o: ComoFirmar): ResultadoDeOperaciones {
  const c = estado.contenido;
  switch (op.op) {
    case "casilla": {
      // null = vaciar la casilla (un siguiente paso o una apertura no tienen «valor vacío» propio).
      if (op.valor === null || op.valor === undefined) {
        return { ok: true, estado: { ...estado, contenido: conCasilla(c, op.clave, undefined) } };
      }
      const v = validador.valorDeCasilla(op.clave, op.valor);
      if (v === null) return { ok: false, error: "El valor no tiene la forma de esa casilla." };
      return { ok: true, estado: { ...estado, contenido: conCasilla(c, op.clave, v as ValoresDeCasillas[ClaveDeCasilla]) } };
    }
    case "sumarACasilla":
      return aplicarAlDestino(estado, { tipo: "casilla", clave: op.clave }, op.valor, validez, validador);
    case "nivel": {
      if (op.estimado) {
        const r = aplicarAlDestino(estado, { tipo: "nivel", dimensionId: op.dimensionId }, op.estimado, validez, validador);
        return r.ok && !op.copia ? { ...r, estado: conQuienLaValido(r.estado, op.dimensionId, quien) } : r;
      }
      const chequeo = { ...c.chequeo };
      delete chequeo[op.dimensionId];
      return { ok: true, estado: { ...estado, contenido: { ...c, chequeo } } };
    }
    case "falta": {
      if (op.estado) return aplicarAlDestino(estado, { tipo: "falta", criterioId: op.criterioId }, op.estado, validez, validador);
      const falta = { ...c.falta };
      delete falta[op.criterioId];
      return { ok: true, estado: { ...estado, contenido: { ...c, falta } } };
    }
    case "aExplorar": {
      if (op.valor) return aplicarAlDestino(estado, { tipo: "aExplorar", dimensionId: op.dimensionId }, op.valor, validez, validador);
      const aExplorar = { ...c.aExplorar };
      delete aExplorar[op.dimensionId];
      return { ok: true, estado: { ...estado, contenido: { ...c, aExplorar } } };
    }
    case "areas": {
      const areas = [...new Set(op.areas)];
      const desconocida = areas.find((a) => !validez.areas.has(a));
      if (desconocida) return { ok: false, error: `El área ${desconocida} no existe.` };
      const razonesDeAreas = Object.fromEntries(
        Object.entries({ ...c.razonesDeAreas, ...(op.razones ?? {}) }).filter(([a, r]) => areas.includes(a) && r),
      );
      return { ok: true, estado: { ...estado, areas, contenido: { ...c, razonesDeAreas } } };
    }
    case "perfil":
      // El vendedor tocó el perfil: desde ahora el agente ya no cambia ni la industria ni el perfil.
      return {
        ok: true,
        estado: { ...estado, perfilCierre: op.cierre, perfilDespues: op.despues, contenido: { ...c, edicionElegida: elegidaPorElVendedor(c) } },
      };
    case "edicion":
      return aplicarAlDestino(estado, { tipo: "edicion" }, { slug: op.edicion }, validez, validador);
    case "restablecerEscala": {
      const s = op.sugerida;
      if (s.edicion !== null && !validez.ediciones.has(s.edicion)) return { ok: false, error: "Esa industria no tiene edición en la escala." };
      return {
        ok: true,
        estado: {
          ...estado,
          edicion: s.edicion,
          perfilCierre: s.cierre,
          perfilDespues: s.despues,
          contenido: { ...c, edicionElegida: { por: s.por, ...(s.razon ? { razon: s.razon } : {}), sugerida: s } },
        },
      };
    }
    case "nota": {
      const notas = { ...c.notas };
      if (op.texto.trim()) notas[op.paso] = op.texto;
      else delete notas[op.paso];
      // Lo que sabe el equipo queda con quién y cuándo (21 nov): pesa más que una reunión en el Resumen de La escala.
      if (!esClaveDeLoQueSabes(op.paso)) return { ok: true, estado: { ...estado, contenido: { ...c, notas } } };
      const autoresDeLasNotas = { ...(c.autoresDeLasNotas ?? {}) };
      if (!op.texto.trim()) delete autoresDeLasNotas[op.paso];
      else if ((c.notas[op.paso] ?? "").trim() !== op.texto.trim()) autoresDeLasNotas[op.paso] = { por: quien.por, en: quien.en };
      return { ok: true, estado: { ...estado, contenido: { ...c, notas, autoresDeLasNotas } } };
    }
    case "sesiones":
      return { ok: true, estado: { ...estado, contenido: { ...c, sesiones: op.sesiones.slice(0, MAX_SESIONES) } } };
    case "editarSesion": {
      const i = c.sesiones.findIndex((s) => s.id === op.sesionId);
      if (i < 0) return { ok: false, error: "Esa sesión ya no está." };
      const nueva: Record<string, unknown> = { ...c.sesiones[i], ...op.poner };
      for (const k of op.quitar) delete nueva[k];
      for (const [k, v] of Object.entries(nueva)) if (v === undefined) delete nueva[k];
      const sesiones = c.sesiones.map((s, k) => (k === i ? (nueva as unknown as SesionPlaneada) : s));
      return { ok: true, estado: { ...estado, contenido: { ...c, sesiones } } };
    }
    case "agregarSesion": {
      // Con evento, la fecha es el día de su inicio en Costa Rica (así no cambian sesionHecha ni proximaReunion).
      const s = op.sesion.evento && !op.sesion.fecha ? { ...op.sesion, fecha: hoyEnCostaRica(aFecha(op.sesion.evento.inicio)) } : op.sesion;
      const repetida = c.sesiones.some(
        (x) =>
          x.id === s.id ||
          (!!s.reunion && x.reunion?.id === s.reunion.id && x.reunion.origen === s.reunion.origen) ||
          (!!s.evento && x.evento?.id === s.evento.id),
      );
      if (repetida) return { ok: true, estado };
      if (c.sesiones.length >= MAX_SESIONES) return { ok: false, error: `Ya hay ${MAX_SESIONES} sesiones: quita una antes de agregar otra.` };
      // Su reunión deja de estar «Fuera de la exploración»: ahora es una sesión.
      const sale = new Set([s.reunion ? `${s.reunion.origen}:${s.reunion.id}` : "", s.evento ? `meet:gmeet_${s.evento.id}` : ""].filter(Boolean));
      return { ok: true, estado: { ...estado, contenido: { ...c, sesiones: [...c.sesiones, s], fuera: c.fuera.filter((k) => !sale.has(k)) } } };
    }
    case "ajustarGuia": {
      const i = c.sesiones.findIndex((s) => s.id === op.sesionId);
      if (i < 0 && c.sesiones.length >= MAX_SESIONES) return { ok: false, error: `Ya hay ${MAX_SESIONES} sesiones: quita una antes de agregar otra.` };
      const sesion: SesionPlaneada = i < 0 ? { id: op.sesionId } : c.sesiones[i];
      const r = aplicarCambioDeLaGuia(sesion.ajustesDeLaGuia, op.cambio);
      if (!r.ok) return { ok: false, error: r.error };
      const { ajustesDeLaGuia: _antes, ...sinAjustes } = sesion;
      void _antes;
      const nueva: SesionPlaneada = hayAjustes(r.ajustes) ? { ...sinAjustes, ajustesDeLaGuia: r.ajustes } : sinAjustes;
      const sesiones = i < 0 ? [...c.sesiones, nueva] : c.sesiones.map((s, k) => (k === i ? nueva : s));
      return { ok: true, estado: { ...estado, contenido: { ...c, sesiones } } };
    }
    case "quitarSesiones": {
      const ids = new Set(op.ids);
      return { ok: true, estado: { ...estado, contenido: { ...c, sesiones: c.sesiones.filter((s) => !ids.has(s.id)) } } };
    }
    case "fuera": {
      const claves = new Set(op.claves);
      const resto = c.fuera.filter((k) => !claves.has(k));
      return { ok: true, estado: { ...estado, contenido: { ...c, fuera: op.fuera ? [...resto, ...claves].slice(-MAX_FUERA) : resto } } };
    }
    case "evento": {
      const i = c.sesiones.findIndex((s) => s.id === op.sesionId);
      if (i < 0) return { ok: false, error: "Esa sesión ya no está." };
      const s = c.sesiones[i];
      if (!s.evento) return { ok: false, error: "Esa sesión no está unida a una reunión del calendario." };
      const inicio = op.inicio ?? s.evento.inicio;
      if (Number.isNaN(Date.parse(inicio))) return { ok: false, error: "La fecha de la reunión no se entiende." };
      const { cancelada: _cancelada, ...resto } = s.evento;
      void _cancelada;
      const cancelada = op.cancelada === undefined ? s.evento.cancelada : op.cancelada || undefined;
      const evento = {
        ...resto,
        inicio,
        ...(op.fin !== undefined ? { fin: op.fin } : {}),
        ...(op.titulo ? { titulo: op.titulo } : {}),
        ...(cancelada ? { cancelada: true as const } : {}),
        ...(op.revisadoEn ? { revisadoEn: op.revisadoEn } : {}),
      };
      const sesiones = [...c.sesiones];
      sesiones[i] = { ...s, evento, fecha: hoyEnCostaRica(aFecha(inicio)) };
      return { ok: true, estado: { ...estado, contenido: { ...c, sesiones } } };
    }
    case "medicion":
      return { ok: true, estado: { ...estado, contenido: { ...c, medicion: { ...c.medicion, ...op.medicion } } } };
    case "sinPortal":
      return { ok: true, estado: { ...estado, contenido: { ...c, sinPortal: op.valor } } };
    case "areasAlCliente": {
      if (op.areas === null) {
        const { areasAlCliente: _fuera, ...sin } = c;
        void _fuera;
        return { ok: true, estado: { ...estado, contenido: sin } };
      }
      const areas = [...new Set(op.areas)];
      const desconocida = areas.find((a) => !validez.areas.has(a));
      if (desconocida) return { ok: false, error: `El área ${desconocida} no existe.` };
      return { ok: true, estado: { ...estado, contenido: { ...c, areasAlCliente: areas } } };
    }
    case "descripcionDeLaEscala": {
      if (!validez.areas.has(op.areaId)) return { ok: false, error: `El área ${op.areaId} no existe.` };
      const texto = op.texto?.replace(/\s+/g, " ").trim() ?? "";
      if (texto.length > TOPE_DE_LA_DESCRIPCION_A_MANO) return { ok: false, error: `La descripción pasa de ${TOPE_DE_LA_DESCRIPCION_A_MANO} caracteres.` };
      const { [op.areaId]: _antes, ...otras } = c.descripcionesDeLaEscala ?? {};
      void _antes;
      const descripciones: Record<string, DescripcionGuardada> = texto
        ? { ...otras, [op.areaId]: { texto, origen: "mano", firma: firmaDelArea(o.firmarCon?.(estado) ?? c.chequeo, op.areaId, { ...estado, escalaVersion: validez.escalaVersion }), at: quien.en, por: quien.por } }
        : otras;
      const { descripcionesDeLaEscala: _fuera, ...sin } = c;
      void _fuera;
      return { ok: true, estado: { ...estado, contenido: Object.keys(descripciones).length ? { ...sin, descripcionesDeLaEscala: descripciones } : sin } };
    }
    case "textoDelRadar": {
      if (!validez.dimensiones.has(op.dimensionId)) return { ok: false, error: `La dimensión ${op.dimensionId} no existe.` };
      const { [op.dimensionId]: _antes, ...resto } = c.textosDelRadar ?? {};
      void _antes;
      const texto = op.valor?.texto.trim().slice(0, MAX_TEXTO_DEL_RADAR);
      const textosDelRadar = op.valor && texto ? { ...resto, [op.dimensionId]: { texto, nivel: op.valor.nivel } } : resto;
      return { ok: true, estado: { ...estado, contenido: { ...c, textosDelRadar } } };
    }
    case "textoDeLaPagina": {
      if (!CLAVE_DE_LA_PAGINA.test(op.clave)) return { ok: false, error: "Ese texto no es de la página." };
      const { [op.clave]: _antes, ...resto } = c.textosDeLaPagina ?? {};
      void _antes;
      // El texto, sin espacios de más; vacío (no null) quiere decir que esa pieza no sale.
      const texto = op.texto === null ? null : op.texto.trim().slice(0, MAX_TEXTO_DE_LA_PAGINA);
      if (texto !== null && Object.keys(resto).length >= MAX_TEXTOS_DE_LA_PAGINA) return { ok: false, error: "Esta página ya tiene demasiados textos cambiados." };
      const textosDeLaPagina = texto === null ? resto : { ...resto, [op.clave]: texto };
      const { textosDeLaPagina: _fuera, ...sin } = c;
      void _fuera;
      return { ok: true, estado: { ...estado, contenido: Object.keys(textosDeLaPagina).length ? { ...sin, textosDeLaPagina } : sin } };
    }
    case "resumenDeLaEscala": {
      if (!c.resumenDeLaEscala) return { ok: false, error: "Esta escala todavía no tiene Resumen: ármalo primero." };
      const paraFirmar = o.firmarCon?.(estado) ?? c.chequeo;
      const r = editarElResumen(c.resumenDeLaEscala, op.clave, op.texto, {
        firmaDe: (a) => firmaDelArea(paraFirmar, a, { ...estado, escalaVersion: validez.escalaVersion }),
        areas: validez.areas,
        en: quien.en,
        campos: op.campos,
        citasDe: op.citasDe,
      });
      if (!r.ok) return r;
      return { ok: true, estado: { ...estado, contenido: { ...c, resumenDeLaEscala: r.resumen } } };
    }
    case "contextoDeLaEscala": {
      if (!validez.areas.has(op.areaId)) return { ok: false, error: `El área ${op.areaId} no existe.` };
      const { [op.areaId]: _antes, ...resto } = c.contextoDeLaEscala ?? {};
      void _antes;
      const texto = op.texto?.trim().slice(0, MAX_CONTEXTO_DE_LA_ESCALA);
      return { ok: true, estado: { ...estado, contenido: { ...c, contextoDeLaEscala: texto ? { ...resto, [op.areaId]: texto } : resto } } };
    }
    case "casoDeUso": {
      if (op.valor) {
        const r = aplicarAlDestino(estado, { tipo: "casoDeUso", useCaseId: op.useCaseId }, op.valor, validez, validador);
        if (!r.ok) return r;
        /* Una sugerencia de ese caso igual a lo que quedó elegido sobra (revisión del 2026-11-08): «Deshacer» de «Quitar»
           devuelve el caso, y su copia en sugeridos quedaba escondida; al editarlo a mano aparecía como «versión nueva». */
        const elegido = r.estado.contenido.casosDeUso[op.useCaseId];
        const items = r.estado.propuesta.items.filter(
          (it) => !(it.destino.tipo === "casoDeUso" && it.destino.useCaseId === op.useCaseId && canonico(it.valor) === canonico(elegido)),
        );
        return items.length === r.estado.propuesta.items.length ? r : { ok: true, estado: { ...r.estado, propuesta: { ...r.estado.propuesta, items } } };
      }
      const casosDeUso = { ...c.casosDeUso };
      delete casosDeUso[op.useCaseId];
      return { ok: true, estado: { ...estado, contenido: { ...c, casosDeUso } } };
    }
    case "quitarCaso":
      return quitarCaso(estado, op.useCaseId, !!op.descartar, quien.en);
    case "usar":
      return usarUna(estado, op, validez, validador, quien, false);
    case "usarVarias": {
      let actual = estado;
      for (const x of op.items) {
        const r = usarUna(actual, x, validez, validador, quien, op.items.length > 1);
        if (r.ok) actual = r.estado;
      }
      return { ok: true, estado: actual };
    }
    case "deshacerUso":
      return deshacerUsos(estado, op.ids, validez);
    case "descartar": {
      const ids = new Set(op.itemIds);
      /* La versión nueva de un caso que ya está elegido (la deja «Regenerar», 2026-11-08) sale sin lápida ni título
         descartado: no se descarta el caso, se queda el que ya estaba. */
      const actualizaciones = new Set(
        estado.propuesta.items.filter((x) => ids.has(x.id) && x.destino.tipo === "casoDeUso" && x.destino.useCaseId in c.casosDeUso).map((x) => x.id),
      );
      const conLapida = [...ids].filter((id) => !actualizaciones.has(id));
      // El título de un caso de uso descartado queda anotado: la próxima tanda del agente no lo repite.
      const titulos = estado.propuesta.items
        .filter((x) => conLapida.includes(x.id) && x.destino.tipo === "casoDeUso" && esObjeto(x.valor) && typeof x.valor.titulo === "string")
        // Personalizado, también el del catálogo: el agente compara por nombre y lo volvería a proponer con otro.
        .flatMap((x) => {
          const v = x.valor as CasoDeUsoElegido;
          return v.tituloDelCatalogo && v.tituloDelCatalogo !== v.titulo ? [v.titulo, v.tituloDelCatalogo] : [v.titulo];
        });
      return {
        ok: true,
        estado: {
          ...estado,
          propuesta: { ...estado.propuesta, items: estado.propuesta.items.filter((x) => !ids.has(x.id)) },
          contenido: {
            ...c,
            ...(c.usadas ? { usadas: soltarDeLaCadena(c.usadas, estado.propuesta.items, [...ids]) } : {}),
            descartadas: [...c.descartadas.filter((d) => !ids.has(d)), ...conLapida].slice(-MAX_DESCARTADAS),
            ...(titulos.length ? { casosDescartados: [...c.casosDescartados.filter((t) => !titulos.includes(t)), ...titulos].slice(-MAX_CASOS_DESCARTADOS) } : {}),
          },
        },
      };
    }
    case "devolverCasosAnteriores": {
      const p = estado.propuesta;
      if (!p.casosAnteriores || p.casosAnteriores.corridaId !== op.corridaId) return { ok: false, error: "Eso ya se deshizo, o hubo otro «Regenerar» después." };
      const lapidas = new Set(c.descartadas);
      const devueltas = p.casosAnteriores.items.filter((it) => !lapidas.has(it.id));
      const ids = new Set(devueltas.map((it) => it.id));
      // Las sugerencias de casos que dejó esa corrida y nadie usó se van; las de antes vuelven a la lista.
      const quedan = p.items.filter((it) => !(it.destino.tipo === "casoDeUso" && it.corridaId === op.corridaId) && !ids.has(it.id));
      return { ok: true, estado: { ...estado, propuesta: { ...p, items: [...quedan, ...devueltas], casosAnteriores: null } } };
    }
    case "responsable":
      return { ok: true, estado: { ...estado, responsableEmail: op.email } };
    case "correo": {
      const c = estado.propuesta.correos[op.clave];
      if (!c) return { ok: false, error: "Ese correo ya no está: vuelve a armarlo." };
      const nuevo = { ...c, ...(op.asunto !== undefined ? { asunto: op.asunto } : {}), ...(op.cuerpo !== undefined ? { cuerpo: op.cuerpo } : {}), editado: true };
      return { ok: true, estado: { ...estado, propuesta: { ...estado.propuesta, correos: { ...estado.propuesta.correos, [op.clave]: nuevo } } } };
    }
    case "alertaTecnicaVista": {
      const a = estado.propuesta.alertaTecnica;
      if (!a) return { ok: true, estado };
      return { ok: true, estado: { ...estado, propuesta: { ...estado.propuesta, alertaTecnica: { ...a, vista: true } } } };
    }
    case "archivar":
      return { ok: true, estado: { ...estado, archivada: true } };
    case "contexto": {
      const { contexto: _antes, ...resto } = estado.contenido;
      void _antes;
      if (!op.valor) return { ok: true, estado: { ...estado, contenido: resto } };
      const objetivo = op.valor.objetivo.trim();
      if (!objetivo) return { ok: false, error: "Falta el objetivo de la exploración." };
      const sabemos = op.valor.sabemos?.trim();
      const tarjetas = Object.fromEntries(
        Object.entries(op.valor.tarjetas ?? {})
          .filter(([, t]) => t && t.texto.trim())
          .map(([k, t]) => [k, { texto: t!.texto.trim(), fuente: t!.fuente.trim() || "Lo escribió el equipo" }]),
      );
      return {
        ok: true,
        estado: {
          ...estado,
          contenido: { ...resto, contexto: { objetivo, ...(sabemos ? { sabemos } : {}), ...(Object.keys(tarjetas).length ? { tarjetas } : {}), por: quien.por, en: quien.en } },
        },
      };
    }
    case "contactoPrevio": {
      const { contactoPrevio: _antes, ...resto } = estado.contenido;
      void _antes;
      return { ok: true, estado: { ...estado, contenido: op.valor ? { ...resto, contactoPrevio: op.valor } : resto } };
    }
    case "perdida": {
      const { perdida: _antes, ...resto } = estado.contenido;
      void _antes;
      if (op.huella === null) return { ok: true, estado: { ...estado, contenido: resto } };
      const calculo = calcularLaPerdida(estado.contenido.casillas);
      if (!calculo || calculo.huella !== op.huella) return { ok: false, error: "Las cifras cambiaron desde que viste la cuenta: recarga y vuelve a validarla." };
      return { ok: true, estado: { ...estado, contenido: { ...resto, perdida: { ...calculo, validadaEn: quien.en, por: quien.por } } } };
    }
    case "comoLlego": {
      const { comoLlego: _antes, ...resto } = estado.contenido;
      void _antes;
      return { ok: true, estado: { ...estado, contenido: op.valor ? { ...resto, comoLlego: op.valor } : resto } };
    }
    case "ajusteDelObjetivo":
    case "descartarAjusteDelObjetivo": {
      /* Sale de lo propuesto SOLO la sugerencia que se veía (la de la guía o la de la primera lectura): una más nueva que
         llegó con la pantalla abierta se queda (revisión del 2026-11-08). */
      const vista = op.op === "descartarAjusteDelObjetivo" ? op.texto : (op.vista ?? null);
      const p = estado.propuesta;
      const propuesta = {
        ...p,
        ...(p.ajusteDelObjetivo && mismoTexto(p.ajusteDelObjetivo.texto, vista) ? { ajusteDelObjetivo: null } : {}),
        ...(p.contextoPropuesto && mismoTexto(p.contextoPropuesto.objetivo, vista) ? { contextoPropuesto: { ...p.contextoPropuesto, objetivo: null } } : {}),
        ...(op.op === "descartarAjusteDelObjetivo" ? { ajustesDescartados: [...(p.ajustesDescartados ?? []), op.texto.trim()].slice(-MAX_AJUSTES_DESCARTADOS) } : {}),
      };
      if (op.op === "descartarAjusteDelObjetivo") return { ok: true, estado: { ...estado, propuesta } };
      const { contexto: antes, ...resto } = estado.contenido;
      const texto = op.valor?.trim().replace(/\s+/g, " ") ?? "";
      /* Sin ajuste, el objetivo es el de Smarteam. Lo demás del contexto de una exploración de antes (lo que ya sabemos, sus
         tarjetas) se conserva: quitar el ajuste no lo borra (revisión del 2026-11-08). */
      const contexto = texto
        ? { ...(antes ?? {}), objetivo: texto, por: quien.por, en: quien.en }
        : antes && (antes.sabemos || antes.tarjetas)
          ? { ...antes, objetivo: "", por: quien.por, en: quien.en }
          : undefined;
      return { ok: true, estado: { ...estado, propuesta, contenido: contexto ? { ...resto, contexto } : resto } };
    }
    case "responderParaLaGuia": {
      const nuevas = op.respuestas
        .map((r) => ({ pregunta: r.pregunta.trim(), respuesta: r.respuesta.trim().slice(0, MAX_RESPUESTA_PARA_LA_GUIA) }))
        .filter((r) => r.pregunta && r.respuesta)
        .map((r) => ({ ...r, por: quien.por, en: quien.en }));
      if (!nuevas.length) return { ok: false, error: "Escribe al menos una respuesta." };
      // Salen las respondidas; una pregunta que llegó con la pantalla abierta se queda.
      const antes = estado.propuesta.preguntasParaLaGuia;
      const siguen = antes ? antes.preguntas.map((q, i) => ({ q, i })).filter(({ q }) => !nuevas.some((n) => mismoTexto(n.pregunta, q))) : [];
      const quedan = siguen.map(({ q }) => q);
      const opciones = antes?.opciones ? siguen.map(({ i }) => antes.opciones![i] ?? []) : undefined;
      const descripciones = antes?.descripciones ? siguen.map(({ i }) => antes.descripciones![i] ?? []) : undefined;
      return {
        ok: true,
        estado: {
          ...estado,
          contenido: { ...estado.contenido, respuestasParaLaGuia: sumarRespuestas(estado.contenido.respuestasParaLaGuia ?? [], nuevas) },
          propuesta: {
            ...estado.propuesta,
            preguntasParaLaGuia: antes && quedan.length ? { ...antes, preguntas: quedan, ...(opciones ? { opciones } : {}), ...(descripciones ? { descripciones } : {}) } : null,
          },
        },
      };
    }
    case "asociarSola": {
      const c = estado.contenido;
      const clave = `meet:${op.reunionId}`;
      const i = c.sesiones.findIndex((s) => s.id === op.sesionId);
      const s = c.sesiones[i];
      const yaEsDeOtra = c.sesiones.some((x) => x.reunion?.origen === "meet" && x.reunion.id === op.reunionId);
      if (!s || s.reunion || s.resultado || s.hecha || yaEsDeOtra || (c.asociacionesDescartadas ?? []).includes(clave) || c.fuera.includes(clave)) {
        return { ok: true, estado };
      }
      // El evento (cancelado: uno vivo no deja la sesión libre) se queda: la reunión elegida manda, y si se desune vuelve a estar.
      const unida: SesionPlaneada = { ...s, reunion: { origen: "meet", id: op.reunionId }, fecha: op.fecha, asociadaSola: op.en };
      return { ok: true, estado: { ...estado, contenido: { ...c, sesiones: c.sesiones.map((x, k) => (k === i ? unida : x)) } } };
    }
    case "descartarAsociacion": {
      const c = estado.contenido;
      const antes = c.asociacionesDescartadas ?? [];
      const nuevas = op.claves.filter((k) => !antes.includes(k));
      if (!nuevas.length) return { ok: true, estado };
      return { ok: true, estado: { ...estado, contenido: { ...c, asociacionesDescartadas: [...antes, ...nuevas].slice(-MAX_ASOCIACIONES_DESCARTADAS) } } };
    }
  }
}

/** Cuántas reuniones descartadas como sesión se recuerdan (las más viejas se caen primero). */
export const MAX_ASOCIACIONES_DESCARTADAS = 200;

/**
 * Lo que manda la PANTALLA (el PATCH de la exploración) no fija el evento del calendario de una sesión:
 * eso lo fija el servidor (POST …/sesiones, que relee el evento en
 * Google, en el calendario de quien busca o de quien lleva la exploración; y `mirarCalendario`). Sin esto,
 * una sesión con el evento de OTRO calendario hacía que `mirarCalendario` leyera ese calendario con la
 * delegación y escribiera su título en la exploración. En la lista entera (`sesiones`) cada sesión conserva
 * el evento guardado (por su id) y la pantalla no lo cambia. En una sesión nueva (el «Deshacer» de sacar
 * sesiones devuelve la sesión con su evento), el evento entra solo si es del calendario de quien pide o del
 * de quien lleva la exploración, los mismos que acepta POST …/sesiones; si no, la sesión entra sin evento.
 * Además `mirarCalendario` vuelve a mirar que tenga a alguien de la empresa invitado. La operación
 * `evento` es solo del servidor.
 */
export function operacionesDeLaPantalla(
  antes: EstadoDeExploracion,
  ops: readonly Operacion[],
  o: { quienPide?: string | null } = {},
): { ok: true; ops: Operacion[] } | { ok: false; error: string } {
  const guardadas = new Map(antes.contenido.sesiones.map((s) => [s.id, s]));
  const permitidos = new Set([o.quienPide, antes.responsableEmail].filter((x): x is string => !!x).map((x) => x.trim().toLowerCase()));
  const conLoDelServidor = (s: SesionPlaneada, g: SesionPlaneada | undefined, nueva: boolean): SesionPlaneada => {
    const { evento, reunion, ...resto } = s;
    const laGuardada = !!reunion && !!g?.reunion && g.reunion.id === reunion.id && g.reunion.origen === reunion.origen;
    const r = reunion ? (laGuardada ? g!.reunion! : reunion) : undefined;
    const e = nueva ? (evento && permitidos.has(evento.calendario.trim().toLowerCase()) ? evento : undefined) : g?.evento;
    return { ...resto, ...(r ? { reunion: r } : {}), ...(e ? { evento: e } : {}) };
  };
  const salida: Operacion[] = [];
  for (const op of ops) {
    if (op.op === "evento") return { ok: false, error: "El evento del calendario de una sesión lo cambia solo Nexus, al mirar el calendario." };
    if (op.op === "asociarSola") return { ok: false, error: "Unir sola una sesión a su reunión lo hace solo Nexus." };
    if (op.op === "sesiones") salida.push({ op: "sesiones", sesiones: op.sesiones.map((s) => conLoDelServidor(s, guardadas.get(s.id), !guardadas.has(s.id))) });
    else if (op.op === "agregarSesion") salida.push({ op: "agregarSesion", sesion: conLoDelServidor(op.sesion, guardadas.get(op.sesion.id), !guardadas.has(op.sesion.id)) });
    else salida.push(op);
  }
  return { ok: true, ops: salida };
}

const CAMPOS_DE_LA_UNION = new Set<string>(["id", "reunion", "evento", "asociadaSola"]);

/**
 * Lo que cambió de una sesión, como `editarSesion` (punto 18, 2026-11-06): solo los campos que cambian, para que el
 * cambio se aplique sobre lo último guardado y no se lleve lo que otra pantalla (u otra persona) cambió entretanto.
 * null si el cambio toca su unión (la reunión, el evento): eso va con la lista entera, como siempre.
 */
export function cambioDeLaSesion(antes: SesionPlaneada, despues: SesionPlaneada): Extract<Operacion, { op: "editarSesion" }> | null {
  const a = antes as unknown as Record<string, unknown>;
  const d = despues as unknown as Record<string, unknown>;
  const poner: Record<string, unknown> = {};
  const quitar: string[] = [];
  for (const k of new Set([...Object.keys(a), ...Object.keys(d)])) {
    if (JSON.stringify(a[k]) === JSON.stringify(d[k])) continue;
    if (CAMPOS_DE_LA_UNION.has(k)) return null;
    if (d[k] === undefined) quitar.push(k);
    else poner[k] = d[k];
  }
  return { op: "editarSesion", sesionId: antes.id, poner: poner as CambioDeSesion, quitar: quitar as CampoDeSesionEditable[] };
}

/** Aplica las operaciones en orden. Si una no corresponde, no se aplica NINGUNA. */
export function aplicarOperaciones(
  estado: EstadoDeExploracion,
  ops: readonly Operacion[],
  validez: Validez,
  validador: Validador,
  /** Queda en cada sugerencia usada (K12). Sin él: nadie, ahora. */
  quien: QuienCambia = { por: null, en: new Date().toISOString() },
  o: ComoFirmar = {},
): ResultadoDeOperaciones {
  let actual = estado;
  for (const op of ops) {
    const r = aplicarUna(actual, op, validez, validador, quien, o);
    if (!r.ok) return r;
    actual = r.estado;
  }
  return { ok: true, estado: conFechasDeLasParticularidades(estado, actual, quien.en) };
}

/**
 * Le pone el día a cada particularidad NUEVA respecto de `antes` (22 nov) y olvida el de las que ya no están. Las que ya
 * estaban sin fecha siguen sin fecha: no se sabe cuándo entraron, y ponerles la de hoy sería mentir.
 */
export function conFechasDeLasParticularidades(antes: EstadoDeExploracion, despues: EstadoDeExploracion, en: string): EstadoDeExploracion {
  const previas = antes.contenido.casillas.particularidades ?? [];
  const ahora = despues.contenido.casillas.particularidades ?? [];
  const fechas = despues.contenido.fechasDeLasParticularidades ?? {};
  if (previas === ahora && !Object.keys(fechas).length) return despues;
  const k = (t: string) => claveDeItemDeLista("particularidades", t);
  const yaEstaban = new Set(previas.map(k));
  const dia = hoyEnCostaRica(aFecha(en));
  const nuevas: Record<string, string> = {};
  for (const t of ahora) {
    const clave = k(t);
    if (fechas[clave]) nuevas[clave] = fechas[clave];
    else if (!yaEstaban.has(clave)) nuevas[clave] = dia;
  }
  const igual = Object.keys(nuevas).length === Object.keys(fechas).length && Object.entries(nuevas).every(([x, v]) => fechas[x] === v);
  if (igual) return despues;
  const contenido = { ...despues.contenido };
  if (Object.keys(nuevas).length) contenido.fechasDeLasParticularidades = nuevas;
  else delete contenido.fechasDeLasParticularidades;
  return { ...despues, contenido };
}

/** ¿Lo que cambió es lo confirmado (sube la versión) o solo lo pendiente? */
export function cambioLoConfirmado(antes: EstadoDeExploracion, despues: EstadoDeExploracion): boolean {
  // Las lápidas (y los títulos de los casos descartados) son de lo propuesto: no suben la versión. Tampoco el registro de las usadas.
  // Ni la descripción de la escala que ve el cliente: un texto por área, gana el último (2026-11-08). Ni su Resumen (9 nov), ni el anterior (21 nov).
  const sinLapidas = (c: ContenidoDeExploracion) =>
    exacto({ ...c, descartadas: [], casosDescartados: [], asociacionesDescartadas: undefined, usadas: undefined, descripcionesDeLaEscala: undefined, resumenDeLaEscala: undefined, resumenAnterior: undefined });
  return (
    sinLapidas(antes.contenido) !== sinLapidas(despues.contenido) ||
    exacto(antes.areas) !== exacto(despues.areas) ||
    antes.edicion !== despues.edicion ||
    antes.perfilCierre !== despues.perfilCierre ||
    antes.perfilDespues !== despues.perfilDespues ||
    antes.responsableEmail !== despues.responsableEmail ||
    antes.archivada !== despues.archivada
  );
}
