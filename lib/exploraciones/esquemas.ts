/**
 * lib/exploraciones/esquemas.ts — la validación ESTRICTA de lo que entra a una exploración. PURO.
 *
 * Vive aparte de `casillas.ts` y `contenido.ts` porque importa zod, y zod pesa 266 KB en el
 * navegador: las pantallas importan aquellos, nunca este (lib/auth/client-safe.test.ts). Acá están:
 *   - los esquemas de cada forma (metas, personas, el nivel estimado…), atados a sus tipos;
 *   - el de las operaciones que manda la pantalla (la API valida con él);
 *   - la lectura TOLERANTE de lo guardado: lo que no tiene la forma se deja afuera, nunca rompe;
 *   - el validador estricto que el servidor le pasa a `aplicarOperaciones`.
 */
import { z } from "zod";
import { MOTIVOS_DE_LA_ANTERIOR, type ResumenAnterior } from "./resumen-anterior";
import { CLAVE_DEL_RESUMEN, TIPOS_DE_PENDIENTE, TOPE_A_MANO, TOPE_DE_LA_CIFRA, TOPE_DE_UN_NOMBRE, type AreaOperativa, type ResumenGuardado } from "./resumen-de-la-escala";
import { ESTADOS_DE_LA_CIFRA, ICONOS_DEL_PASO, TIPOS_DEL_NEGOCIO, type TipoDelNegocio } from "@/lib/external/pagina-del-resumen";
import { CIERRES, DESPUES, type Cierre, type Despues } from "@/lib/escala/documento/tipos";
import {
  CAMPOS_DEL_EMBUDO,
  CAMPOS_DEL_NEGOCIO,
  CANALES_DE_CONEXION,
  CLASES_DE_OBJECION,
  CLAVES_DE_CASILLA,
  MODELOS_DE_NEGOCIO,
  esDeLista,
  ROLES_EN_LA_DECISION,
  TIPO_DE_CASILLA,
  TOPE_DE_LA_LISTA,
  VALORES_DE_APERTURA,
  type Apertura,
  type Cifras,
  type ClaveDeCasilla,
  type EstrategiaDeConexion,
  type Radiografia,
  type Meta,
  type Objecion,
  type Persona,
  type Reto,
  type SiguientePaso,
  type TipoDeCasilla,
} from "./casillas";
import { MAX_FRASE } from "@/lib/smarteam/posicionamiento";
import { MAX_LO_QUE_SABES } from "./lo-que-sabes";
import { MAX_ACTIVIDADES_POR_CASO, MAX_VECES } from "@/lib/casos-de-uso/armado";
import { LARGO_DE_UNA_LINEA_DE_CAMBIOS, MAX_LINEAS_DE_CAMBIOS, VEREDICTOS_DE_LA_REVISION } from "@/lib/casos-de-uso/personalizar";
import { MAX_CASOS_EN_EL_ORDEN, MAX_LARGO_DEL_PORQUE_DEL_ORDEN, MAX_LARGO_DEL_TITULO } from "@/lib/casos-de-uso/orden";
import { CAPAS_DEL_CASO, MAX_CONEXIONES_POR_CASO, MAX_LARGO_DEL_PORQUE_DE_LA_CONEXION, TIPOS_DE_CONEXION } from "@/lib/casos-de-uso/capas";
import {
  MAX_CASOS_POR_AREA_EN_LA_LECTURA,
  MAX_LARGO_DE_LA_CITA,
  MAX_LARGO_DE_UN_CASO_EN_LA_LECTURA,
  MAX_SE_LE_PASO,
} from "@/lib/casos-de-uso/lectura-del-consultor";
import { ESTADOS_DE_LA_CONDICION, MAX_HECHOS, MAX_LOGROS, TOPES, type PosicionamientoDelProspecto } from "./posicionamiento";
import { CLAVE_DE_LA_PAGINA, MAX_TEXTO_DE_LA_PAGINA } from "@/lib/external/textos-de-la-pagina";
import {
  contenidoVacio,
  ESTADOS_DEL_CRITERIO,
  FUENTES_DEL_NIVEL,
  MAX_CASOS_DESCARTADOS,
  MAX_CONTEXTO_DE_LA_ESCALA,
  MAX_TEXTO_DEL_RADAR,
  MAX_CORREOS,
  MAX_ASOCIACIONES_DESCARTADAS,
  MAX_DESCARTADAS,
  MAX_USADAS,
  MAX_FUERA,
  MAX_ID_DE_REUNION,
  MAX_LECTURAS,
  MAX_REUNIONES_ELEGIDAS,
  MODOS_DE_LA_CORRIDA,
  MOTIVOS_PARA_EXPLORAR,
  NIVELES,
  propuestaVacia,
  type AExplorar,
  type CasoDeUsoElegido,
  type ContenidoDeExploracion,
  type CorreoDeSeguimiento,
  type CorridaDelAgente,
  type DestinoDePropuesta,
  type EdicionElegida,
  type EstadoDeCriterio,
  type EstimadoGuardado,
  type FotoAlProponer,
  type ItemPropuesto,
  type UsoDeSugerencia,
  type LecturaDeReunion,
  type Medicion,
  type CambioDeSesion,
  type CampoDeSesionEditable,
  type Operacion,
  type PropuestaDeExploracion,
  type Validador,
} from "./contenido";
import {
  MAX_AVERIGUAR_GUARDADAS,
  MAX_BLOQUES,
  MAX_CLAVES,
  MAX_LARGO_DE_LA_GUIA_DEL_BLOQUE,
  MAX_LARGO_DE_PROFUNDIZAR,
  MAX_PREGUNTAS_SUGERIDAS,
  MAX_PROFUNDIZAR,
} from "./agenda";
import {
  MAX_LO_QUE_ESPERA,
  MAX_LO_QUE_SABEMOS,
  MAX_MENSAJE_PREVIO,
  MAX_OBJETIVO_DE_LA_EXPLORACION,
  MAX_DESAFIO_PROPUESTO,
  MAX_PERSONAS_DE_LA_SESION,
  MAX_TEXTO_DE_LA_TARJETA,
  CLAVES_DE_LO_QUE_SABEMOS,
  TIPOS_DE_MENSAJE_PREVIO,
  type TarjetasDeLoQueSabemos,
  type ContactoPrevio,
  type ContextoDeLaExploracion,
} from "./contexto-de-la-exploracion";
import { CUMPLIMIENTOS, MAX_FALTA_DEL_DESAFIO, MAX_NO_LLEVAR, MAX_PARA_LA_PROXIMA, MAX_RETOMAR, MAX_TEXTO_DEL_DESAFIO } from "./despues-de-la-sesion";
import {
  MAX_INSTRUCCION_DE_LA_GUIA,
  MAX_PREGUNTAS_EN_LA_GUIA,
  MAX_PARA_EXPLORAR,
  MAX_PREGUNTAS_DE_LO_VENDIDO,
  MAX_RETOS_DE_LA_INDUSTRIA,
  MAX_SESIONES,
  REPREGUNTAS_POR_PREGUNTA,
  RESULTADOS_DE_LA_SESION,
  TIPOS_DE_OBJECION,
  type EventoDeLaSesion,
  type GuiaDeLaSesion,
  type SesionPlaneada,
} from "./guia";
import { PASOS_DE_LA_PREGUNTA } from "./plan-de-la-guia";
import { EQUIPOS_DEL_CLIENTE } from "./equipos";
import {
  LARGO_DE_UN_OBJETIVO,
  LARGO_DE_UNA_CLAVE,
  LARGO_DE_UNA_PREGUNTA,
  LARGO_DE_UNA_REPREGUNTA,
  MAX_CAMBIOS_DE_LA_GUIA,
  MAX_DESCARTADAS_DEL_OBJETIVO,
  MAX_ORDEN_DE_LA_GUIA,
  MAX_PREGUNTAS_PROPIAS,
  MAX_REPREGUNTAS,
  MAX_SUGERIDAS_DEL_OBJETIVO,
  ORIGENES_DEL_AJUSTE,
  type AjustesDeLaGuia,
  type CambioDeLaGuia,
} from "./ajustes-de-la-guia";
import { MAX_CLAVE_DE_NOTA } from "./notas-de-sesion";
import { MAX_REFERIDO_POR, VIAS_DE_LLEGADA, type ComoLlego } from "./como-llego";
import {
  MAX_AJUSTES_DESCARTADOS,
  MAX_HALLAZGOS,
  MAX_LARGO_DE_LA_OPCION,
  MAX_LARGO_DE_LA_DESCRIPCION_DE_LA_OPCION,
  MAX_OPCIONES_DE_LA_PREGUNTA,
  MAX_LARGO_DE_LA_PREGUNTA_PARA_LA_GUIA,
  MAX_LARGO_DEL_HALLAZGO,
  MAX_OBJETIVOS_SUGERIDOS,
  MAX_PORQUE_DEL_AJUSTE,
  MAX_PREGUNTAS_PARA_LA_GUIA,
  MAX_RESPUESTA_PARA_LA_GUIA,
  MAX_RESPUESTAS_PARA_LA_GUIA,
  type AjusteDelObjetivo,
  type HallazgosDeLaExploracion,
  type PreguntasParaLaGuia,
  type RespuestaParaLaGuia,
} from "./objetivo-y-hallazgos";
import { MAX_COMO_ESTA, MAX_PREGUNTA_DE_LA_TARJETA, MAX_PREGUNTAS_DE_LA_TARJETA, MAX_TARJETAS, type TarjetasDeLaEscala } from "./tarjetas-de-la-escala";
import { MAX_ASUNTO_DEL_CORREO, MAX_CUERPO_DEL_CORREO, MAX_DESTINATARIOS } from "./correo-de-seguimiento";
import { TOPE_DE_LA_DESCRIPCION_A_MANO, type DescripcionGuardada } from "./descripcion-de-la-escala";
import { MAX_TEXTO_DE_LA_PERDIDA, type PerdidaValidada } from "./perdida";
import { MAX_TEXTO_DEL_ARCHIVO, MAX_TEXTO_PEGADO, MENSAJE_DE_ARCHIVO_LARGO, MENSAJE_DE_PEGADO_LARGO } from "./minuta-de-la-sesion";

const texto = (max: number) => z.string().trim().max(max);
const textoLleno = (max: number) => z.string().trim().min(1).max(max);

// ── Las formas de las casillas ────────────────────────────────────────────────

export const MetaSchema: z.ZodType<Meta> = z.object({
  que: textoLleno(400),
  actual: texto(160).optional(),
  objetivo: texto(160).optional(),
  para: texto(160).optional(),
  equipo: z.enum(EQUIPOS_DEL_CLIENTE).optional(),
});

export const PersonaSchema: z.ZodType<Persona> = z.object({
  nombre: textoLleno(120),
  cargo: texto(120).optional(),
  rol: z.enum(ROLES_EN_LA_DECISION),
  nota: texto(400).optional(),
});

export const RetoSchema: z.ZodType<Reto> = z.object({
  texto: textoLleno(400),
  dimensionId: z.string().trim().max(12).optional(),
  equipo: z.enum(EQUIPOS_DEL_CLIENTE).optional(),
});

/** Una objeción que dijo el cliente (la casilla); la de la guía, con su respuesta LAER, es otra. */
export const ObjecionRegistradaSchema: z.ZodType<Objecion> = z.object({
  texto: textoLleno(400),
  clase: z.enum(CLASES_DE_OBJECION),
  respuesta: texto(400).optional(),
});

/** Un enlace web: solo http(s). */
const URL_WEB = z.string().trim().max(600).regex(/^https?:\/\/\S+$/);

export const RadiografiaSchema: z.ZodType<Radiografia> = z.object({
  resumen: texto(800).optional(),
  sector: texto(160).optional(),
  modelos: z.array(z.enum(MODELOS_DE_NEGOCIO)).max(6).optional(),
  stack: z.array(textoLleno(80)).max(20).optional(),
  hitos: z
    .array(
      z.object({
        texto: textoLleno(300),
        fecha: z.string().regex(/^\d{4}-\d{2}(-\d{2})?$/).optional(),
        url: URL_WEB,
      }),
    )
    .max(8)
    .optional(),
});

export const EstrategiaDeConexionSchema: z.ZodType<EstrategiaDeConexion> = z.object({
  canal: z.enum(CANALES_DE_CONEXION),
  pitch: textoLleno(500),
  mensaje: textoLleno(2000),
  cta: texto(300).optional(),
});

export const SiguientePasoSchema: z.ZodType<SiguientePaso> = z.object({
  que: textoLleno(300),
  fecha: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  conQuien: texto(200).optional(),
});

export const AperturaSchema: z.ZodType<Apertura> = z.object({
  valor: z.enum(VALORES_DE_APERTURA),
  porQue: texto(400).optional(),
});

const ItemDeLista = textoLleno(600);

/** Negocio y Embudo (2026-11-20): un texto por campo, solo los que se saben; al menos uno. Un campo de más no entra. */
export const CifrasSchema: z.ZodType<Cifras> = z
  .partialRecord(z.enum([...CAMPOS_DEL_NEGOCIO, ...CAMPOS_DEL_EMBUDO]), textoLleno(200))
  .refine((v) => Object.keys(v).length > 0);

/** La pérdida validada con el cliente (perdida.ts): nunca llega al cliente. */
export const PerdidaValidadaSchema: z.ZodType<PerdidaValidada> = z.object({
  montoAlMes: z.number().finite().nonnegative(),
  moneda: z.string().max(8).nullable(),
  base: z.enum(["conversion", "negocios", "leads", "clientes"]),
  cuenta: textoLleno(MAX_TEXTO_DE_LA_PERDIDA),
  texto: textoLleno(MAX_TEXTO_DE_LA_PERDIDA),
  meta: z.string().trim().max(400),
  huella: z.string().min(1).max(40),
  validadaEn: z.string().max(40),
  por: z.string().max(320).nullable(),
});

/** El esquema del valor ENTERO de una casilla (lo que se guarda). */
export function esquemaDelValor(tipo: TipoDeCasilla): z.ZodType<unknown> {
  switch (tipo) {
    case "texto":
      return texto(4000);
    case "lista":
      return z.array(ItemDeLista).max(TOPE_DE_LA_LISTA.lista);
    case "metas":
      return z.array(MetaSchema).max(TOPE_DE_LA_LISTA.metas);
    case "retos":
      return z.array(RetoSchema).max(TOPE_DE_LA_LISTA.retos);
    case "autoridad":
      return z.array(PersonaSchema).max(TOPE_DE_LA_LISTA.autoridad);
    case "objeciones":
      return z.array(ObjecionRegistradaSchema).max(TOPE_DE_LA_LISTA.objeciones);
    case "siguientePaso":
      return SiguientePasoSchema;
    case "apertura":
      return AperturaSchema;
    case "radiografia":
      return RadiografiaSchema;
    case "conexion":
      return EstrategiaDeConexionSchema;
    case "cifras":
      return CifrasSchema;
  }
}

/** El esquema de lo que propone el agente para una casilla: un ítem (las de lista), o el valor entero. */
export function esquemaDeLoPropuesto(tipo: TipoDeCasilla): z.ZodType<unknown> {
  switch (tipo) {
    case "lista":
      return ItemDeLista;
    case "metas":
      return MetaSchema;
    case "retos":
      return RetoSchema;
    case "autoridad":
      return PersonaSchema;
    case "objeciones":
      return ObjecionRegistradaSchema;
    default:
      return esquemaDelValor(tipo);
  }
}

// ── Las formas del resto ──────────────────────────────────────────────────────

const ID_DIMENSION = z.string().regex(/^\d+\.\d+$/);
const ID_CRITERIO = z.string().regex(/^\d+\.\d+\.[DIFEO]\d+$/);
const ID_AREA = z.string().regex(/^\d+$/);

/** La descripción de un equipo en la escala que ve el cliente (./descripcion-de-la-escala.ts). */
const DescripcionGuardadaSchema: z.ZodType<DescripcionGuardada> = z.object({
  texto: z.string().min(1).max(TOPE_DE_LA_DESCRIPCION_A_MANO),
  origen: z.enum(["agente", "mano"]),
  firma: z.string().max(2000),
  at: z.string().max(40),
  por: z.string().max(320).nullable().optional(),
});

const ENUM_CIERRE = z.enum(CIERRES as unknown as [Cierre, ...Cierre[]]);
const ENUM_DESPUES = z.enum(DESPUES as unknown as [Despues, ...Despues[]]);

export const EstimadoSchema: z.ZodType<EstimadoGuardado> = z.object({
  nivel: z.enum(NIVELES),
  fuente: z.enum(FUENTES_DEL_NIVEL),
  evidencia: texto(600).optional(),
  porQue: texto(600).optional(),
  noSabe: z.boolean().optional(),
  riesgo: z.boolean().optional(),
  validada: z.object({ por: z.string().max(320).nullable(), en: z.string().max(40) }).optional(),
});

export const EstadoDeCriterioSchema: z.ZodType<EstadoDeCriterio> = z.object({
  estado: z.enum(ESTADOS_DEL_CRITERIO),
  cita: texto(400).optional(),
});

export const AExplorarSchema: z.ZodType<AExplorar> = z.object({
  motivo: z.enum(MOTIVOS_PARA_EXPLORAR),
  razon: texto(300).optional(),
});

export const MedicionSchema: z.ZodType<Medicion> = z.object({
  pais: texto(80).optional(),
  personasEmpresa: texto(40).optional(),
  personasEquipo: texto(40).optional(),
});

/** El id de un caso de uso del catálogo. ⛔ Nunca `.cuid()`: en esta base conviven cuid y UUID. */
const ID_CASO_DE_USO = z.string().min(1).max(60);

/** Una actividad de la biblioteca en un caso elegido (lib/casos-de-uso/armado.ts). El servidor no mira si el id existe: lo hace la pantalla y el agente. */
const ActividadDelCasoSchema = z.object({
  actividadId: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(80),
  nombre: textoLleno(200),
  veces: z.number().int().min(1).max(MAX_VECES),
  sobreQue: texto(120).optional(),
  partes: z.record(z.string().max(40), z.number().int().min(0).max(MAX_VECES)).optional(),
});

const ValorDeVentaSchema = z.object({
  palanca: texto(80),
  argumento: textoLleno(900),
  numeros: z.array(z.object({ dato: textoLleno(300), fuente: texto(120) })).max(6),
  falta: z.array(textoLleno(300)).max(6),
});

export const CasoDeUsoElegidoSchema: z.ZodType<CasoDeUsoElegido> = z.object({
  titulo: textoLleno(200),
  areaId: ID_AREA.nullable(),
  razon: texto(400).optional(),
  descripcion: texto(800).optional(),
  dimensiones: z.array(ID_DIMENSION).max(8).optional(),
  actividades: z.array(ActividadDelCasoSchema).max(MAX_ACTIVIDADES_POR_CASO).optional(),
  sinActividad: texto(400).optional(),
  valorDeVenta: ValorDeVentaSchema.optional(),
  // (No FECHA_ISO: se declara más abajo y aquí todavía no existe.)
  armado: z.string().min(10).max(40).optional(),
  aMano: z.boolean().optional(),
  tituloDelCatalogo: texto(200).optional(),
  paraVentas: z.object({ porQue: texto(400), comoSeArma: texto(500) }).optional(),
  plan: z.object({ paso: z.number().int().min(1).max(40), despuesDe: texto(300).optional() }).optional(),
  // 2026-11-08 (lib/casos-de-uso/personalizar.ts): lo que dejó la personalización al aceptarlo.
  personalizado: z.object({ en: z.string().min(10).max(40), cambios: z.array(textoLleno(LARGO_DE_UNA_LINEA_DE_CAMBIOS + 80)).max(MAX_LINEAS_DE_CAMBIOS) }).optional(),
  // 2026-11-09 (lib/casos-de-uso/capas.ts): su capa en el plan y los casos en los que se apoya o a los que alimenta.
  capa: z.enum(CAPAS_DEL_CASO).optional(),
  conexiones: z
    .array(z.object({ con: ID_CASO_DE_USO, tipo: z.enum(TIPOS_DE_CONEXION), porQue: texto(MAX_LARGO_DEL_PORQUE_DE_LA_CONEXION + 20).optional() }))
    .max(MAX_CONEXIONES_POR_CASO)
    .optional(),
  // 2026-12-02 (lib/casos-de-uso/reglas-de-la-sugerencia.ts): el vendedor lo renombró; ningún agente pisa ese título.
  renombrado: z.object({ antes: textoLleno(200), en: z.string().min(10).max(40) }).optional(),
});

/** La lectura del consultor que miró el agente al generar (lib/casos-de-uso/lectura-del-consultor.ts). */
const LecturaDelConsultorSchema = z.object({
  en: z.string().min(10).max(40),
  corridaId: z.string().min(1).max(60),
  huella: z.string().max(40),
  porArea: z
    .array(z.object({ areaId: ID_AREA.nullable(), casos: z.array(textoLleno(MAX_LARGO_DE_UN_CASO_EN_LA_LECTURA + 20)).max(MAX_CASOS_POR_AREA_EN_LA_LECTURA) }))
    .max(12),
  seLePaso: z
    .array(
      z.object({
        que: textoLleno(MAX_LARGO_DE_UN_CASO_EN_LA_LECTURA + 20),
        areaId: ID_AREA.nullable(),
        cita: textoLleno(MAX_LARGO_DE_LA_CITA + 20),
        reunion: textoLleno(220),
      }),
    )
    .max(MAX_SE_LE_PASO),
});

/** La última mirada del agente a los casos (lib/casos-de-uso/personalizar.ts › RevisionDeLosCasos). */
const RevisionDeLosCasosSchema = z.object({
  en: z.string().min(10).max(40),
  corridaId: z.string().min(1).max(60),
  huella: z.string().max(40),
  revisada: z.boolean(),
  nuevos: z.array(texto(200)).max(40),
  cambios: z
    .array(
      z.object({
        useCaseId: ID_CASO_DE_USO,
        titulo: texto(200),
        elegido: z.boolean(),
        veredicto: z.enum(VEREDICTOS_DE_LA_REVISION),
        motivo: textoLleno(400),
      }),
    )
    .max(60),
});

/** El orden de la lista entera de casos (lib/casos-de-uso/orden.ts › OrdenDeLosCasos). */
const OrdenDeLosCasosSchema = z.object({
  en: z.string().min(10).max(40),
  corridaId: z.string().min(1).max(60),
  casos: z
    .array(z.object({ id: ID_CASO_DE_USO, porQue: texto(MAX_LARGO_DEL_PORQUE_DEL_ORDEN + 20), titulo: texto(MAX_LARGO_DEL_TITULO + 20).optional() }))
    .max(MAX_CASOS_EN_EL_ORDEN),
});

const EscalaSugeridaSchema = z.object({
  edicion: z.string().max(60).nullable(),
  cierre: ENUM_CIERRE.nullable(),
  despues: ENUM_DESPUES.nullable(),
  por: z.enum(["industria", "agente"]),
  razon: texto(300).optional(),
});

const EdicionElegidaSchema: z.ZodType<EdicionElegida> = z.object({
  por: z.enum(["industria", "agente", "vendedor"]),
  razon: texto(300).optional(),
  sugerida: EscalaSugeridaSchema.optional(),
});

const AreaPropuestaSchema = z.object({ razon: texto(300).optional() });
const EdicionPropuestaSchema = z.object({ slug: z.string().max(60).nullable() });
const PerfilPropuestoSchema = z.object({ cierre: ENUM_CIERRE, despues: ENUM_DESPUES });

export const DestinoSchema: z.ZodType<DestinoDePropuesta> = z.discriminatedUnion("tipo", [
  z.object({ tipo: z.literal("casilla"), clave: z.enum(CLAVES_DE_CASILLA) }),
  z.object({ tipo: z.literal("nivel"), dimensionId: ID_DIMENSION }),
  z.object({ tipo: z.literal("falta"), criterioId: ID_CRITERIO }),
  z.object({ tipo: z.literal("aExplorar"), dimensionId: ID_DIMENSION }),
  z.object({ tipo: z.literal("area"), areaId: ID_AREA }),
  z.object({ tipo: z.literal("edicion") }),
  z.object({ tipo: z.literal("perfil") }),
  z.object({ tipo: z.literal("casoDeUso"), useCaseId: ID_CASO_DE_USO }),
]);

/** El esquema del valor que se propone para un destino. */
export function esquemaDelDestino(d: DestinoDePropuesta): z.ZodType<unknown> {
  switch (d.tipo) {
    case "casilla":
      return esquemaDeLoPropuesto(TIPO_DE_CASILLA[d.clave]);
    case "nivel":
      return EstimadoSchema;
    case "falta":
      return EstadoDeCriterioSchema;
    case "aExplorar":
      return AExplorarSchema;
    case "area":
      return AreaPropuestaSchema;
    case "edicion":
      return EdicionPropuestaSchema;
    case "perfil":
      return PerfilPropuestoSchema;
    case "casoDeUso":
      return CasoDeUsoElegidoSchema;
  }
}

/** ¿Lo propuesto para este destino es un ítem de una lista? (las de lista se proponen de a uno) */
export function seProponeDeAUno(d: DestinoDePropuesta): boolean {
  return d.tipo === "casilla" && esDeLista(TIPO_DE_CASILLA[d.clave]);
}

// ── Las operaciones (lo que manda la pantalla) ────────────────────────────────

/** El id de una reunión: hasta 200 (los de una instancia de una serie de Meet llegan a ~190). */
export const ID_DE_REUNION = z.string().min(1).max(MAX_ID_DE_REUNION);

/** La clave de una reunión (`meet:<id>`, `hubspot:<id>`, `documento:<id>`): la de `lecturas`, `correos` y `fuera`. */
export const CLAVE_DE_REUNION = z.string().regex(new RegExp(`^(meet|hubspot|documento):.{1,${MAX_ID_DE_REUNION}}$`));

/** Una fecha ISO que se entiende (Google la da con su zona; se guarda en UTC). */
const FECHA_ISO = z
  .string()
  .max(40)
  .refine((s) => !Number.isNaN(Date.parse(s)), "Fecha inválida");

/** El evento del calendario al que se unió una sesión (lib/exploraciones/guia.ts › `EventoDeLaSesion`). */
export const EventoDeLaSesionSchema: z.ZodType<EventoDeLaSesion> = z.object({
  id: z.string().regex(/^[A-Za-z0-9_]{1,200}$/),
  calendario: z.string().email().max(200),
  inicio: FECHA_ISO,
  fin: FECHA_ISO.optional(),
  titulo: texto(300).optional(),
  serie: z.literal(true).optional(),
  cancelada: z.literal(true).optional(),
  revisadoEn: FECHA_ISO.optional(),
});

// ── Los ajustes de la guía de una sesión (ajustes-de-la-guia.ts) ──────────────

const PREGUNTA_DEL_AJUSTE = z.string().trim().min(1).max(LARGO_DE_UNA_PREGUNTA);
const REPREGUNTAS_DEL_AJUSTE = z.array(z.string().trim().min(1).max(LARGO_DE_UNA_REPREGUNTA)).max(MAX_REPREGUNTAS);
const CLAVE_DE_PREGUNTA = z.string().min(1).max(LARGO_DE_UNA_CLAVE);
const TEMA_DE_PREGUNTA = z.string().min(1).max(40);
const ID_DE_PROPIA = z.string().regex(/^p[a-z0-9]{1,24}$/);
const PreguntaPropiaSchema = z.object({
  id: ID_DE_PROPIA,
  pregunta: PREGUNTA_DEL_AJUSTE,
  repreguntas: REPREGUNTAS_DEL_AJUSTE,
  para: TEMA_DE_PREGUNTA.optional(),
  origen: z.enum(["tuya", "asistente", "objetivo"]),
  cambio: z.enum(ORIGENES_DEL_AJUSTE).optional(),
});
const PreguntaSugeridaSchema = z.object({ id: ID_DE_PROPIA, pregunta: PREGUNTA_DEL_AJUSTE, repreguntas: REPREGUNTAS_DEL_AJUSTE, para: TEMA_DE_PREGUNTA.optional() });
const OBJETIVO_DEL_AJUSTE = z.string().trim().min(1).max(LARGO_DE_UN_OBJETIVO);
export const AjustesDeLaGuiaSchema: z.ZodType<AjustesDeLaGuia> = z.object({
  propias: z.array(PreguntaPropiaSchema).max(MAX_PREGUNTAS_PROPIAS).optional(),
  cambios: z
    .record(
      CLAVE_DE_PREGUNTA,
      z.object({ pregunta: PREGUNTA_DEL_AJUSTE.optional(), repreguntas: REPREGUNTAS_DEL_AJUSTE.optional(), origen: z.enum(ORIGENES_DEL_AJUSTE) }),
    )
    .refine((r) => Object.keys(r).length <= MAX_CAMBIOS_DE_LA_GUIA)
    .optional(),
  quitadas: z.array(CLAVE_DE_PREGUNTA).max(MAX_CAMBIOS_DE_LA_GUIA).optional(),
  orden: z.array(CLAVE_DE_PREGUNTA).max(MAX_ORDEN_DE_LA_GUIA).optional(),
  sugeridas: z
    .object({
      objetivo: OBJETIVO_DEL_AJUSTE,
      preguntas: z.array(PreguntaSugeridaSchema).max(MAX_SUGERIDAS_DEL_OBJETIVO),
      descartadas: z.array(PREGUNTA_DEL_AJUSTE).max(MAX_DESCARTADAS_DEL_OBJETIVO).optional(),
    })
    .optional(),
});
export const CambioDeLaGuiaSchema: z.ZodType<CambioDeLaGuia> = z.discriminatedUnion("tipo", [
  z.object({ tipo: z.literal("agregar"), pregunta: PreguntaPropiaSchema }),
  z.object({
    tipo: z.literal("cambiar"),
    clave: CLAVE_DE_PREGUNTA,
    pregunta: PREGUNTA_DEL_AJUSTE.optional(),
    repreguntas: REPREGUNTAS_DEL_AJUSTE.optional(),
    origen: z.enum(ORIGENES_DEL_AJUSTE),
    para: TEMA_DE_PREGUNTA.nullable().optional(),
  }),
  z.object({ tipo: z.literal("quitar"), clave: CLAVE_DE_PREGUNTA }),
  z.object({ tipo: z.literal("restaurar"), clave: CLAVE_DE_PREGUNTA }),
  z.object({ tipo: z.literal("ordenar"), claves: z.array(CLAVE_DE_PREGUNTA).max(MAX_ORDEN_DE_LA_GUIA) }),
  z.object({ tipo: z.literal("sugerir"), objetivo: OBJETIVO_DEL_AJUSTE, preguntas: z.array(PreguntaSugeridaSchema).max(MAX_SUGERIDAS_DEL_OBJETIVO) }),
  z.object({ tipo: z.literal("usarSugerida"), id: ID_DE_PROPIA }),
  z.object({ tipo: z.literal("descartarSugerida"), id: ID_DE_PROPIA }),
]);

/** Una sesión planeada por el vendedor (lib/exploraciones/guia.ts). */
const SesionPlaneadaObjeto = z.object({
  id: z.string().regex(/^s-[a-z0-9]{1,24}$/),
  titulo: texto(120).optional(),
  fecha: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  hecha: z.boolean().optional(),
  reunion: z.object({ id: ID_DE_REUNION, origen: z.enum(["meet", "hubspot", "documento"]), inicio: FECHA_ISO.optional() }).optional(),
  evento: EventoDeLaSesionSchema.optional(),
  explorar: z.array(textoLleno(600)).max(MAX_PARA_EXPLORAR).optional(),
  explorarDe: z
    .record(z.string().max(600), z.string().regex(/^s-[a-z0-9]{1,24}$/))
    .refine((r) => Object.keys(r).length <= MAX_PARA_EXPLORAR)
    .optional(),
  explorarPara: z
    .record(z.string().max(600), z.string().min(1).max(40))
    .refine((r) => Object.keys(r).length <= MAX_PARA_EXPLORAR)
    .optional(),
  objetivo: textoLleno(400).optional(),
  objetivoPropio: z.boolean().optional(),
  objetivoDescartado: textoLleno(400).optional(),
  resultado: z.enum(RESULTADOS_DE_LA_SESION).optional(),
  pasaron: z.array(z.string().min(1).max(40)).max(20).optional(),
  hechas: z.array(z.string().min(1).max(40)).max(30).optional(),
  ajustesDeLaGuia: AjustesDeLaGuiaSchema.optional(),
  equipo: z.enum(EQUIPOS_DEL_CLIENTE).optional(),
  deLoQueYaSabemos: z.boolean().optional(),
  asociadaSola: FECHA_ISO.optional(),
  conQuien: z
    .array(z.object({ nombre: textoLleno(120), puesto: textoLleno(120).optional(), area: textoLleno(80).optional() }))
    .max(MAX_PERSONAS_DE_LA_SESION)
    .optional(),
  espera: textoLleno(MAX_LO_QUE_ESPERA).optional(),
  duracion: z.number().int().min(10).max(240).optional(),
  desafio: z
    .object({
      texto: textoLleno(MAX_TEXTO_DEL_DESAFIO),
      falta: z.array(textoLleno(200)).max(MAX_FALTA_DEL_DESAFIO),
      propuesto: z.literal(true).optional(),
      resultado: textoLleno(300).optional(),
      sinConfirmar: z.literal(true).optional(),
    })
    .optional(),
  retomar: z
    .array(z.object({ tema: textoLleno(200), donde: textoLleno(160) }))
    .max(MAX_RETOMAR)
    .optional(),
  cumplido: z.enum(CUMPLIMIENTOS).optional(),
  noLlevar: z.array(z.string().min(1).max(40)).max(MAX_NO_LLEVAR).optional(),
});
export const SesionPlaneadaSchema: z.ZodType<SesionPlaneada> = SesionPlaneadaObjeto;

/**
 * Lo que cambia `editarSesion` (contenido.ts): los campos de una sesión menos su id y su unión (la reunión, el evento y
 * «la unió Nexus»: esas las fija el servidor o la lista entera).
 */
const SesionEditable = SesionPlaneadaObjeto.omit({ id: true, reunion: true, evento: true, asociadaSola: true });
export const CambioDeSesionSchema = SesionEditable.partial().strict() as unknown as z.ZodType<CambioDeSesion>;
const CAMPOS_EDITABLES = Object.keys(SesionEditable.shape) as [CampoDeSesionEditable, ...CampoDeSesionEditable[]];

/** El contexto de la exploración y el contacto previo (contexto-de-la-exploracion.ts, 2026-11-06). */
const TarjetasSchema = z
  .object(Object.fromEntries(CLAVES_DE_LO_QUE_SABEMOS.map((k) => [k, z.object({ texto: textoLleno(MAX_TEXTO_DE_LA_TARJETA), fuente: textoLleno(120) }).optional()])))
  .strict() as unknown as z.ZodType<TarjetasDeLoQueSabemos>;
const ContextoDeLaExploracionSchema: z.ZodType<ContextoDeLaExploracion> = z.object({
  // Vacío desde el 2026-11-08: se quitó el ajuste y quedó lo de antes del contexto (lo que ya sabemos, sus tarjetas).
  objetivo: z.string().trim().max(MAX_OBJETIVO_DE_LA_EXPLORACION),
  sabemos: textoLleno(MAX_LO_QUE_SABEMOS).optional(),
  tarjetas: TarjetasSchema.optional(),
  por: z.string().max(200).nullable(),
  en: FECHA_ISO,
});
/* 2026-11-08 (objetivo-y-hallazgos.ts): el ajuste al objetivo, los hallazgos, lo que pregunta Nexus y lo que respondió el vendedor. */
const AjusteDelObjetivoSchema: z.ZodType<AjusteDelObjetivo> = z.object({
  texto: textoLleno(MAX_OBJETIVO_DE_LA_EXPLORACION),
  porque: z.string().max(MAX_PORQUE_DEL_AJUSTE).nullable(),
  en: FECHA_ISO,
  corridaId: z.string().max(60).nullable(),
});
const HallazgosSchema: z.ZodType<HallazgosDeLaExploracion> = z.object({
  lista: z.array(textoLleno(MAX_LARGO_DEL_HALLAZGO)).min(1).max(MAX_HALLAZGOS),
  en: FECHA_ISO,
  corridaId: z.string().max(60).nullable(),
});
const PreguntasParaLaGuiaSchema: z.ZodType<PreguntasParaLaGuia> = z.object({
  preguntas: z.array(textoLleno(MAX_LARGO_DE_LA_PREGUNTA_PARA_LA_GUIA)).min(1).max(MAX_PREGUNTAS_PARA_LA_GUIA),
  opciones: z.array(z.array(textoLleno(MAX_LARGO_DE_LA_OPCION)).max(MAX_OPCIONES_DE_LA_PREGUNTA)).max(MAX_PREGUNTAS_PARA_LA_GUIA).optional(),
  // Décima vuelta: la descripción de cada opción, en su mismo orden ("" si no trae). Una lista que no calza se pierde sola.
  descripciones: z
    .array(z.array(z.string().max(MAX_LARGO_DE_LA_DESCRIPCION_DE_LA_OPCION)).max(MAX_OPCIONES_DE_LA_PREGUNTA))
    .max(MAX_PREGUNTAS_PARA_LA_GUIA)
    .optional()
    .catch(undefined),
  // Sexta vuelta: la sesión cuya guía las dejó. Las de antes no lo tienen: se leen igual y no se muestran.
  sesionId: z.string().max(60).optional(),
  en: FECHA_ISO,
  corridaId: z.string().max(60).nullable(),
});
/** La tarjeta de cada dimensión de La escala (tarjetas-de-la-escala.ts). */
const TarjetasDeLaEscalaSchema: z.ZodType<TarjetasDeLaEscala> = z.object({
  porDimension: z
    .record(
      ID_DIMENSION,
      z.object({ comoEsta: z.string().max(MAX_COMO_ESTA), preguntas: z.array(textoLleno(MAX_PREGUNTA_DE_LA_TARJETA)).max(MAX_PREGUNTAS_DE_LA_TARJETA) }),
    )
    .refine((r) => Object.keys(r).length <= MAX_TARJETAS),
  en: FECHA_ISO,
  corridaId: z.string().max(60).nullable(),
});
const RespuestaParaLaGuiaSchema: z.ZodType<RespuestaParaLaGuia> = z.object({
  pregunta: textoLleno(MAX_LARGO_DE_LA_PREGUNTA_PARA_LA_GUIA),
  respuesta: textoLleno(MAX_RESPUESTA_PARA_LA_GUIA),
  por: z.string().max(200).nullable(),
  en: FECHA_ISO,
});
const ContactoPrevioSchema: z.ZodType<ContactoPrevio> = z.object({
  hubo: z.boolean(),
  mensaje: z.object({ tipo: z.enum(TIPOS_DE_MENSAJE_PREVIO), texto: textoLleno(MAX_MENSAJE_PREVIO), en: FECHA_ISO }).optional(),
});

/** K2: cómo llegó el prospecto (como-llego.ts). «referidoPor» solo con «referido». */
export const ComoLlegoSchema: z.ZodType<ComoLlego> = z
  .object({
    via: z.enum(VIAS_DE_LLEGADA),
    referidoPor: texto(MAX_REFERIDO_POR).optional(),
    en: FECHA_ISO,
  })
  .transform(({ referidoPor, ...resto }) => (resto.via === "referido" && referidoPor ? { ...resto, referidoPor } : resto));

export const OperacionSchema = z.discriminatedUnion("op", [
  z.object({ op: z.literal("casilla"), clave: z.enum(CLAVES_DE_CASILLA), valor: z.unknown() }),
  z.object({ op: z.literal("sumarACasilla"), clave: z.enum(CLAVES_DE_CASILLA), valor: z.unknown() }),
  z.object({ op: z.literal("nivel"), dimensionId: ID_DIMENSION, estimado: EstimadoSchema.nullable() }),
  z.object({ op: z.literal("falta"), criterioId: ID_CRITERIO, estado: EstadoDeCriterioSchema.nullable() }),
  z.object({ op: z.literal("aExplorar"), dimensionId: ID_DIMENSION, valor: AExplorarSchema.nullable() }),
  z.object({ op: z.literal("areas"), areas: z.array(ID_AREA).max(3), razones: z.record(z.string(), texto(300)).optional() }),
  z.object({ op: z.literal("perfil"), cierre: ENUM_CIERRE.nullable(), despues: ENUM_DESPUES.nullable() }),
  z.object({ op: z.literal("edicion"), edicion: z.string().max(60).nullable() }),
  z.object({ op: z.literal("restablecerEscala"), sugerida: EscalaSugeridaSchema }),
  z.object({ op: z.literal("nota"), paso: z.string().min(1).max(MAX_CLAVE_DE_NOTA), texto: z.string().max(4000) }),
  z.object({ op: z.literal("sesiones"), sesiones: z.array(SesionPlaneadaSchema).max(MAX_SESIONES) }),
  z.object({ op: z.literal("agregarSesion"), sesion: SesionPlaneadaSchema }),
  z.object({
    op: z.literal("editarSesion"),
    sesionId: z.string().regex(/^s-[a-z0-9]{1,24}$/),
    poner: CambioDeSesionSchema,
    quitar: z.array(z.enum(CAMPOS_EDITABLES)).max(30),
  }),
  z.object({ op: z.literal("ajustarGuia"), sesionId: z.string().regex(/^s-[a-z0-9]{1,24}$/), cambio: CambioDeLaGuiaSchema }),
  z.object({ op: z.literal("quitarSesiones"), ids: z.array(z.string().regex(/^s-[a-z0-9]{1,24}$/)).min(1).max(MAX_SESIONES) }),
  z.object({ op: z.literal("fuera"), claves: z.array(CLAVE_DE_REUNION).min(1).max(50), fuera: z.boolean() }),
  z.object({
    op: z.literal("evento"),
    sesionId: z.string().regex(/^s-[a-z0-9]{1,24}$/),
    inicio: FECHA_ISO.optional(),
    fin: FECHA_ISO.optional(),
    titulo: texto(300).optional(),
    cancelada: z.boolean().optional(),
    revisadoEn: FECHA_ISO.optional(),
  }),
  z.object({ op: z.literal("medicion"), medicion: MedicionSchema }),
  z.object({ op: z.literal("sinPortal"), valor: z.boolean() }),
  z.object({ op: z.literal("areasAlCliente"), areas: z.array(ID_AREA).max(3).nullable() }),
  z.object({ op: z.literal("descripcionDeLaEscala"), areaId: ID_AREA, texto: z.string().max(TOPE_DE_LA_DESCRIPCION_A_MANO + 200).nullable() }),
  z.object({
    op: z.literal("textoDelRadar"),
    dimensionId: ID_DIMENSION,
    valor: z.object({ texto: z.string().max(MAX_TEXTO_DEL_RADAR), nivel: z.enum(NIVELES) }).nullable(),
  }),
  z.object({ op: z.literal("contextoDeLaEscala"), areaId: ID_AREA, texto: z.string().max(MAX_CONTEXTO_DE_LA_ESCALA).nullable() }),
  z.object({
    op: z.literal("resumenDeLaEscala"),
    clave: z.string().regex(CLAVE_DEL_RESUMEN).max(60),
    texto: z.string().max(TOPE_A_MANO + 200).nullable(),
    // Las demás partes de un ítem nuevo de varias partes (25 nov): nace entero.
    campos: z
      .object({ texto: z.string().max(TOPE_A_MANO).optional(), areaId: z.string().max(20).nullable().optional(), friccion: z.string().max(TOPE_A_MANO).nullable().optional() })
      .strict()
      .optional(),
    // La cifra grande toma la cita de una cifra de un equipo (25 nov).
    citasDe: z.string().regex(/^op:[\w-]{1,20}:cifra:[\w-]{1,20}$/).optional(),
  }),
  z.object({ op: z.literal("textoDeLaPagina"), clave: z.string().regex(CLAVE_DE_LA_PAGINA), texto: z.string().max(MAX_TEXTO_DE_LA_PAGINA + 200).nullable() }),
  z.object({ op: z.literal("casoDeUso"), useCaseId: ID_CASO_DE_USO, valor: CasoDeUsoElegidoSchema.nullable() }),
  z.object({ op: z.literal("quitarCaso"), useCaseId: ID_CASO_DE_USO, descartar: z.boolean().optional() }),
  z.object({ op: z.literal("usar"), itemId: z.string().min(1).max(120), valor: z.unknown().optional() }),
  z.object({
    op: z.literal("usarVarias"),
    items: z.array(z.object({ itemId: z.string().min(1).max(120), valor: z.unknown().optional() })).min(1).max(250),
  }),
  z.object({ op: z.literal("deshacerUso"), ids: z.array(z.string().min(1).max(120)).min(1).max(250) }),
  z.object({ op: z.literal("descartar"), itemIds: z.array(z.string().min(1).max(120)).min(1).max(250) }),
  z.object({ op: z.literal("devolverCasosAnteriores"), corridaId: z.string().min(1).max(60) }),
  z.object({ op: z.literal("responsable"), email: z.string().email().max(200).nullable() }),
  z.object({ op: z.literal("alertaTecnicaVista") }),
  z.object({ op: z.literal("comoLlego"), valor: ComoLlegoSchema.nullable() }),
  z.object({
    op: z.literal("ajusteDelObjetivo"),
    valor: z.string().trim().max(MAX_OBJETIVO_DE_LA_EXPLORACION).nullable(),
    vista: z.string().max(MAX_OBJETIVO_DE_LA_EXPLORACION).nullable().optional(),
  }),
  z.object({ op: z.literal("descartarAjusteDelObjetivo"), texto: textoLleno(MAX_OBJETIVO_DE_LA_EXPLORACION) }),
  z.object({
    op: z.literal("responderParaLaGuia"),
    respuestas: z
      .array(z.object({ pregunta: textoLleno(MAX_LARGO_DE_LA_PREGUNTA_PARA_LA_GUIA), respuesta: z.string().trim().max(MAX_RESPUESTA_PARA_LA_GUIA) }))
      .min(1)
      .max(MAX_PREGUNTAS_PARA_LA_GUIA),
  }),
  z.object({
    op: z.literal("contexto"),
    valor: z
      .object({
        objetivo: textoLleno(MAX_OBJETIVO_DE_LA_EXPLORACION),
        sabemos: z.string().trim().max(MAX_LO_QUE_SABEMOS).optional(),
        /* `partialRecord`: en Zod 4 un `record` con claves de un enum exige TODAS las claves, y una tarjeta «por averiguar»
           no viaja. Con `record` cualquier contexto con una tarjeta vacía daba «Cuerpo inválido» (Centauro, 2026-11-07). */
        tarjetas: z
          .partialRecord(z.enum(CLAVES_DE_LO_QUE_SABEMOS), z.object({ texto: z.string().trim().max(MAX_TEXTO_DE_LA_TARJETA), fuente: z.string().trim().max(120) }))
          .optional(),
      })
      .nullable(),
  }),
  z.object({ op: z.literal("contactoPrevio"), valor: ContactoPrevioSchema.nullable() }),
  // La pérdida calculada, validada con el cliente: la huella de la cuenta que se vio (el servidor la vuelve a hacer). null: se quita.
  z.object({ op: z.literal("perdida"), huella: z.string().min(1).max(40).nullable() }),
  z.object({ op: z.literal("descartarAsociacion"), claves: z.array(CLAVE_DE_REUNION).min(1).max(20) }),
  z.object({
    op: z.literal("correo"),
    clave: CLAVE_DE_REUNION,
    asunto: z.string().max(MAX_ASUNTO_DEL_CORREO).optional(),
    cuerpo: z.string().max(MAX_CUERPO_DEL_CORREO).optional(),
  }),
  z.object({ op: z.literal("archivar") }),
]);

export const CambiosSchema = z.object({
  /** La versión que vio el navegador: si otro cambió lo confirmado entretanto, 409. */
  version: z.number().int().min(0),
  operaciones: z.array(OperacionSchema).min(1).max(50),
  /**
   * El cambio viene de una propuesta de Nexus que la persona aplicó (23 nov, «Mejorar con IA» de las actividades de un
   * caso): la ruta, después de guardar por el camino de siempre, deja «Cambiado con Nexus» en el historial con el pedido.
   */
  deNexus: z.object({ instruccion: z.string().trim().min(1).max(2000) }).optional(),
});

/* Lo que valida zod tiene que poder pasarse como `Operacion`: si el esquema y el tipo se separan,
   esta línea deja de compilar. */
const _lasOperacionesCalzan = (o: z.infer<typeof OperacionSchema>): Operacion => o;
void _lasOperacionesCalzan;

/** El validador del servidor: cada valor con su esquema. */
export const VALIDADOR_ESTRICTO: Validador = {
  valorDeCasilla(clave: ClaveDeCasilla, v: unknown) {
    const r = esquemaDelValor(TIPO_DE_CASILLA[clave]).safeParse(v);
    return r.success ? r.data : null;
  },
  valorDelDestino(destino: DestinoDePropuesta, v: unknown) {
    const r = esquemaDelDestino(destino).safeParse(v);
    return r.success ? r.data : null;
  },
};

// ── Las sesiones y la guía ────────────────────────────────────────────────────

const textoDeGuia = (max: number) => z.string().trim().min(1).max(max);
const ObjecionSchema = z.object({
  tipo: z.enum(TIPOS_DE_OBJECION),
  escuchar: textoDeGuia(400),
  reconocer: textoDeGuia(400),
  explorar: textoDeGuia(500),
  responder: textoDeGuia(500),
});
const PreguntaDeLaGuiaSchema = z.object({
  para: z.string().min(1).max(40),
  pregunta: textoDeGuia(400),
  repreguntas: z.array(textoDeGuia(300)).max(REPREGUNTAS_POR_PREGUNTA),
  abierto: z.string().min(1).max(600).optional(),
  paso: z.enum(PASOS_DE_LA_PREGUNTA).optional(),
  investiga: textoDeGuia(200).optional(),
  pideVer: textoDeGuia(200).optional(),
});
const CosaPorAveriguarSchema = z.object({
  id: z.string().regex(/^av:[a-z0-9]{1,12}$/),
  que: textoDeGuia(200),
  preguntas: z.array(textoDeGuia(300)).min(1).max(MAX_PREGUNTAS_SUGERIDAS),
  para: z.string().min(1).max(40).optional(),
  sabido: textoDeGuia(120).optional(),
});
const AgendaSchema = z.object({
  claves: z.array(textoDeGuia(300)).min(1).max(MAX_CLAVES),
  bloques: z
    .array(
      z.object({
        desde: z.number().int().min(0).max(240),
        hasta: z.number().int().min(1).max(240),
        titulo: textoDeGuia(120),
        tipo: z.enum(["apertura", "cuerpo", "cierre"]),
        abre: textoDeGuia(600),
        central: z.literal(true).optional(),
        resultado: z.literal(true).optional(),
        averiguar: z.array(CosaPorAveriguarSchema).max(MAX_AVERIGUAR_GUARDADAS),
        impacto: textoDeGuia(400).optional(),
        // La guía en bloques (2026-11-07): opcionales, las agendas de antes no los traen.
        guia: textoDeGuia(MAX_LARGO_DE_LA_GUIA_DEL_BLOQUE).optional(),
        profundizar: z.array(textoDeGuia(MAX_LARGO_DE_PROFUNDIZAR)).max(MAX_PROFUNDIZAR).optional(),
      }),
    )
    .min(2)
    .max(MAX_BLOQUES),
  fraseDeDemo: textoDeGuia(500).optional(),
});
const GuiaSchema: z.ZodType<GuiaDeLaSesion> = z.object({
  en: z.string().max(40),
  corridaId: z.string().max(60).nullable(),
  huecos: z.array(z.string().max(40)).max(20),
  enfoque: z.array(z.string().max(20)).max(20),
  equipo: z.enum(EQUIPOS_DEL_CLIENTE).optional(),
  lentes: z.array(z.string().max(40)).max(20).optional(),
  objetivo: textoDeGuia(400).nullable().optional(),
  objetivoAceptado: textoDeGuia(400).optional(),
  ubicaciones: z
    .record(z.string().max(600), z.string().min(1).max(40))
    .refine((r) => Object.keys(r).length <= MAX_PARA_EXPLORAR)
    .optional(),
  retosDeLaIndustria: z
    .array(z.object({ reto: textoDeGuia(300), pregunta: textoDeGuia(300) }))
    .max(MAX_RETOS_DE_LA_INDUSTRIA)
    .optional(),
  loVendido: z
    .array(
      z.object({
        id: z.string().regex(/^vendido:[a-z0-9]{1,12}$/),
        tema: textoDeGuia(120),
        pregunta: textoDeGuia(400),
        repreguntas: z.array(textoDeGuia(300)).max(REPREGUNTAS_POR_PREGUNTA),
      }),
    )
    .max(MAX_PREGUNTAS_DE_LO_VENDIDO)
    .optional(),
  sesionesSugeridas: z
    .array(z.object({ equipo: z.enum(EQUIPOS_DEL_CLIENTE), porque: textoDeGuia(200) }))
    .max(4)
    .optional(),
  agenda: AgendaSchema.optional(),
  instruccion: textoDeGuia(MAX_INSTRUCCION_DE_LA_GUIA).optional(),
  apertura: z.array(textoDeGuia(400)).max(4),
  escalaEnSimple: textoDeGuia(800).nullable(),
  preguntas: z.array(PreguntaDeLaGuiaSchema).max(MAX_PREGUNTAS_EN_LA_GUIA),
  objeciones: z.array(ObjecionSchema).max(TIPOS_DE_OBJECION.length),
  pocaApertura: textoDeGuia(600).nullable(),
  cierre: textoDeGuia(400).nullable(),
});

/** Qué dice la ruta cuando un material llega sin su fecha (o con una que no existe). */
export const MENSAJE_SIN_FECHA = "Falta la fecha: ¿de cuándo es? Con ella lo ordeno con las demás reuniones.";

/**
 * La fecha de un material sumado a mano, OBLIGATORIA desde el 30 nov (Elías: «cuando uno agrega información, debes pedir
 * la fecha para acomodarlo bien siempre»). Sin ella, el resumen de una demo de agosto pasó por la reunión más reciente
 * (reunion-mas-reciente.ts). La columna sigue nullable: las filas de antes no la tienen.
 */
export const FechaDelMaterialSchema = z
  .string({ error: MENSAJE_SIN_FECHA })
  .regex(/^\d{4}-\d{2}-\d{2}$/, MENSAJE_SIN_FECHA)
  // Que exista (no un 31 de febrero). Con un texto que no es fecha, Date.parse da NaN y no se llega a toISOString.
  .refine((f) => {
    const ms = Date.parse(`${f}T12:00:00Z`);
    return !Number.isNaN(ms) && new Date(ms).toISOString().startsWith(f);
  }, MENSAJE_SIN_FECHA);

/** Una sesión o un documento que el vendedor pega a mano (lib/exploraciones/documentos.ts). */
export const DocumentoPegadoSchema = z.object({
  titulo: textoLleno(120),
  // Hasta lo que el agente lee entero de una reunión (minuta-de-la-sesion.ts): más largo se rechaza diciéndolo, no se corta.
  texto: z
    .string()
    .trim()
    .min(40, "Pega al menos unas líneas: con tan poco el agente no tiene qué leer.")
    .max(MAX_TEXTO_PEGADO, MENSAJE_DE_PEGADO_LARGO),
  fecha: FechaDelMaterialSchema,
});

/** El texto de un archivo subido: va directo al almacenamiento, sin el corte de 1 MB, así que admite lo que el agente lee de una reunión. */
export const DocumentoSubidoSchema = DocumentoPegadoSchema.extend({
  texto: z.string().trim().min(40, "Ese archivo casi no tiene texto: el agente no tiene qué leer.").max(MAX_TEXTO_DEL_ARCHIVO, MENSAJE_DE_ARCHIVO_LARGO),
});

/** La guía guardada, o null si no tiene la forma (se vuelve a armar). */
export function leerGuia(raw: unknown): GuiaDeLaSesion | null {
  const r = GuiaSchema.safeParse(raw);
  return r.success ? r.data : null;
}

// ── Leer lo guardado, con tolerancia ──────────────────────────────────────────

const esObjeto = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);

/**
 * El Resumen de la escala (./resumen-de-la-escala.ts), leído tolerante PIEZA POR PIEZA (revisión del 9 nov): un dato, un
 * hallazgo, una pregunta, una sesión o una clave de lo quitado que no cuadra se descarta solo; el Resumen entero solo se
 * ignora si le falta lo de base (v, at, lo que hicimos). Antes, una clave larga de lo quitado tumbaba todo, y la edición
 * siguiente lo borraba para siempre.
 */
const CitaDelResumenSchema = z.object({
  reunion: z.string().max(120),
  fecha: z.string().max(40),
  turno: z.number().int(),
  hablante: z.string().max(200),
  texto: z.string().max(2000),
  confirmo: z.object({ hablante: z.string().max(200), texto: z.string().max(2000) }).optional(),
  // 18 nov: la dijo Smarteam y la empresa no la corrigió (solo en las cifras). Un valor raro se cae solo, no la cita.
  sinCorregir: z.literal(true).optional().catch(undefined),
  // 21 nov: la cita es de una nota del equipo (quién y cuándo). Un valor raro se cae solo, no la cita.
  delEquipo: z.object({ nombre: z.string().max(200), en: z.string().max(40) }).optional().catch(undefined),
});
const IdDelResumen = z.string().regex(/^[\w-]{1,20}$/);
const OrigenDelResumen = z.string().max(200).optional();
const SesionHechaSchema = z.object({
  fecha: z.string().max(40),
  equipo: z.string().max(60).nullable(),
  minutos: z.number().nonnegative().nullable(),
  areaId: ID_AREA.nullable().optional(),
  quienes: z.array(z.string().max(200)).max(60).optional(),
  deTrabajo: z.literal(true).optional(),
});
const DatoRojoSchema = z.object({
  id: IdDelResumen,
  cifra: z.string().max(TOPE_DE_LA_CIFRA),
  texto: z.string().max(TOPE_A_MANO),
  areaId: ID_AREA,
  dimensionId: ID_DIMENSION.nullable(),
  citas: z.array(CitaDelResumenSchema).max(3),
  mano: z.boolean().optional(),
  origen: OrigenDelResumen,
});
const HallazgoSchema = z.object({
  id: IdDelResumen,
  texto: z.string().max(TOPE_A_MANO),
  dimensionId: ID_DIMENSION.nullable(),
  citas: z.array(CitaDelResumenSchema).max(3),
  mano: z.boolean().optional(),
  origen: OrigenDelResumen,
});
const PreguntaSchema = z.object({ id: IdDelResumen, texto: z.string().max(TOPE_A_MANO), mano: z.boolean().optional() });
/** Formato 2 (10 nov): una afirmación con su cita, una cifra con su estado, una etapa, un área operativa, un pendiente. */
const PiezaSchema = z.object({
  id: IdDelResumen,
  texto: z.string().max(TOPE_A_MANO),
  citas: z.array(CitaDelResumenSchema).max(3),
  mano: z.boolean().optional(),
  origen: OrigenDelResumen,
});
// El traspaso (24 nov): lo que un equipo dijo de otro va en los dos; `traspaso` es el otro equipo. Un valor raro se cae solo.
const RetoDelResumenSchema = PiezaSchema.extend({ dimensionId: ID_DIMENSION.nullable(), traspaso: ID_AREA.optional().catch(undefined) });
/** La cuenta de una cifra «calculado» (24 nov): sus factores, cada uno con la cita que lo sostiene, y la cuenta a la vista. */
const CuentaSchema = z.object({
  factores: z.array(z.object({ valor: z.string().max(40), rotulo: z.string().max(120), cita: CitaDelResumenSchema })).min(2).max(3),
  texto: z.string().max(TOPE_A_MANO),
});
const CifraSchema = PiezaSchema.extend({
  cifra: z.string().max(TOPE_DE_LA_CIFRA),
  estado: z.enum(ESTADOS_DE_LA_CIFRA as unknown as [string, ...string[]]),
  nota: z.string().max(TOPE_A_MANO).nullable(),
  dimensionId: ID_DIMENSION.nullable(),
  confirmada: z.boolean().optional().catch(undefined),
  cuenta: CuentaSchema.optional().catch(undefined),
});
/** El traspaso de un paso del recorrido al siguiente (24 nov). */
const TraspasoSchema = z.object({
  de: z.string().max(TOPE_DE_UN_NOMBRE),
  a: z.string().max(TOPE_DE_UN_NOMBRE),
  texto: z.string().max(TOPE_A_MANO),
  cifra: z.string().max(TOPE_DE_LA_CIFRA).nullable(),
  rotulo: z.string().max(TOPE_A_MANO).nullable(),
  citas: z.array(CitaDelResumenSchema).max(3),
});
/** Un punto clave (18 nov): su título, lo que explica, su equipo de la escala y sus citas. */
const PuntoSchema = PiezaSchema.extend({
  titulo: z.string().max(TOPE_A_MANO),
  areaId: ID_AREA.nullable(),
});
/** Una reunión que el Resumen no pudo leer bien (18 nov). */
const MalLeidaSchema = z.object({
  reunion: z.string().max(120),
  fecha: z.string().max(40),
  titulo: z.string().max(400).nullable(),
  motivos: z.array(z.enum(["recortada", "poco-del-cliente"])).min(1).max(2),
  leido: z.number().min(0).max(100),
  delCliente: z.number().min(0).max(100),
});
const EtapaSchema = PiezaSchema.extend({
  texto: z.string().max(TOPE_A_MANO),
  nombre: z.string().max(TOPE_DE_UN_NOMBRE),
  quien: z.string().max(TOPE_DE_UN_NOMBRE).nullable(),
  friccion: z.string().max(TOPE_A_MANO).nullable(),
  // La forma editorial (15 nov): su ícono y si acompaña mientras el cliente opera. Un valor raro se cae solo, no la etapa.
  icono: z.enum(ICONOS_DEL_PASO).nullable().optional().catch(undefined),
  continuo: z.boolean().optional().catch(undefined),
  traspaso: TraspasoSchema.optional().catch(undefined),
});
const PendienteSchema = z.object({
  id: IdDelResumen,
  tipo: z.enum(TIPOS_DE_PENDIENTE as unknown as [string, ...string[]]),
  texto: z.string().max(TOPE_A_MANO),
  areaId: ID_AREA.nullable(),
  citas: z.array(CitaDelResumenSchema).max(3),
  mano: z.boolean().optional(),
});
const BaseDeLaOperativa = z.object({
  id: IdDelResumen,
  nombre: z.string().max(TOPE_DE_UN_NOMBRE),
  areaId: ID_AREA,
  nombreMano: z.boolean().optional(),
  nombreDelAgente: z.string().max(TOPE_DE_UN_NOMBRE).optional(),
  falta: z.string().max(TOPE_A_MANO).nullable(),
  faltaMano: z.boolean().optional(),
});

/** Un área operativa, pieza por pieza: un reto o una cifra rota se cae sola, no el área. */
function leerOperativa(raw: unknown): AreaOperativa | null {
  const base = BaseDeLaOperativa.safeParse(raw);
  if (!base.success) return null;
  const r = raw as Record<string, unknown>;
  return {
    ...base.data,
    organizacion: cadaUno(r.organizacion, PiezaSchema, 40),
    bien: cadaUno(r.bien, PiezaSchema, 40),
    frena: cadaUno(r.frena, PiezaSchema, 40),
    retos: cadaUno(r.retos, RetoDelResumenSchema, 40),
    cifras: cadaUno(r.cifras, CifraSchema, 40) as AreaOperativa["cifras"],
  };
}

const BaseDelResumen = z.object({
  v: z.union([z.literal(1), z.literal(2)]),
  at: z.string().max(40),
  por: z.string().max(200).nullable(),
  modelo: z.string().max(80),
  agentRunId: z.string().max(60).nullable(),
  hicimos: z.object({ personas: z.number().int().nonnegative(), texto: z.string().max(TOPE_A_MANO).nullable() }),
});

/** Los elementos de una lista que tienen la forma, hasta `max`. */
function cadaUno<T>(raw: unknown, s: z.ZodType<T>, max: number): T[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((x) => {
    const r = s.safeParse(x);
    return r.success ? [r.data] : [];
  }).slice(0, max);
}

/** La versión anterior del Resumen (./resumen-anterior.ts): sin un Resumen que se lea, no hay anterior. */
export function leerResumenAnterior(raw: unknown): ResumenAnterior | undefined {
  if (!esObjeto(raw)) return undefined;
  const datos = z.object({ en: FECHA_ISO, por: z.string().max(320).nullable(), motivo: z.enum(MOTIVOS_DE_LA_ANTERIOR) }).safeParse(raw);
  const resumen = leerResumenGuardado(raw.resumen);
  return datos.success && resumen ? { resumen, ...datos.data } : undefined;
}

/**
 * «Usar esta versión» del historial del Resumen (POST …/escala/resumen/versiones/[versionId], 21 nov): `firma`, la huella
 * del Resumen que ve la pantalla; si en el servidor ya es otra, 409. null: la pantalla no tenía Resumen.
 */
export const UsarVersionDelResumenSchema = z.object({ firma: z.string().regex(/^[0-9a-z]{1,16}$/).nullable() }).strict();

/** El Resumen guardado, pieza por pieza. undefined: no hay, o le falta lo de base. */
export function leerResumenGuardado(raw: unknown): ResumenGuardado | undefined {
  const base = BaseDelResumen.safeParse(raw);
  if (!base.success || !esObjeto(raw)) return undefined;
  const r = raw as Record<string, unknown>;
  const hicimos = esObjeto(r.hicimos) ? (r.hicimos as Record<string, unknown>) : {};
  const areas: ResumenGuardado["areas"] = {};
  if (esObjeto(r.areas)) {
    for (const [id, a] of Object.entries(r.areas as Record<string, unknown>)) {
      if (!ID_AREA.safeParse(id).success || !esObjeto(a)) continue;
      const x = a as Record<string, unknown>;
      const porque = z.object({ texto: z.string().max(TOPE_A_MANO), firma: z.string().max(4000), mano: z.boolean().optional() }).safeParse(x.porque);
      areas[id] = { hallazgos: cadaUno(x.hallazgos, HallazgoSchema, 40), porque: porque.success ? porque.data : null };
    }
  }
  const quitados = cadaUno(r.quitados, z.string().max(400), 200);
  // El formato 2 (10 nov) es opcional en la lectura: un Resumen del 9 nov no lo trae y se sigue leyendo entero.
  const negocio: Partial<Record<TipoDelNegocio, z.infer<typeof PiezaSchema>[]>> = {};
  if (esObjeto(r.negocio)) {
    for (const tipo of TIPOS_DEL_NEGOCIO) {
      const ps = cadaUno((r.negocio as Record<string, unknown>)[tipo], PiezaSchema, 40);
      if (ps.length) negocio[tipo] = ps;
    }
  }
  const v2 =
    base.data.v === 2
      ? {
          negocio,
          recorrido: cadaUno(r.recorrido, EtapaSchema, 40),
          ...(esObjeto(r.tituloDelRecorrido) && z.object({ texto: z.string().max(TOPE_A_MANO), mano: z.boolean().optional() }).safeParse(r.tituloDelRecorrido).success
            ? { tituloDelRecorrido: r.tituloDelRecorrido as { texto: string; mano?: boolean } }
            : {}),
          operativas: (Array.isArray(r.operativas) ? r.operativas : []).flatMap((x) => leerOperativa(x) ?? []).slice(0, 20),
          pendientes: cadaUno(r.pendientes, PendienteSchema, 40) as NonNullable<ResumenGuardado["pendientes"]>,
          // Del 11 nov: la firma de los niveles al armarlo, lo que falta confirmar por parte y los avisos internos.
          ...(esObjeto(r.firmas) ? { firmas: registroValido(r.firmas, ID_AREA, z.string().max(4000)) } : {}),
          ...(esObjeto(r.confirmar) ? { confirmar: registroValido(r.confirmar, ID_DIMENSION, z.string().max(TOPE_A_MANO)) } : {}),
          ...(Array.isArray(r.avisos) ? { avisos: cadaUno(r.avisos, z.string().max(600), 20) } : {}),
          ...(Array.isArray(r.confirmarMano) ? { confirmarMano: cadaUno(r.confirmarMano, ID_DIMENSION, 40) } : {}),
          // Del 18 nov: los puntos clave y las reuniones que no se pudieron leer bien.
          ...(Array.isArray(r.puntos) ? { puntos: cadaUno(r.puntos, PuntoSchema, 40) } : {}),
          ...(Array.isArray(r.malLeidas) ? { malLeidas: cadaUno(r.malLeidas, MalLeidaSchema, 40) } : {}),
          // Del 24 nov: se armó leyendo las reuniones enteras (una cortada de antes se arregla rehaciéndolo).
          ...(r.leidasEnteras === true ? { leidasEnteras: true as const } : {}),
        }
      : {};
  return {
    ...v2,
    ...base.data,
    hicimos: { ...base.data.hicimos, sesiones: cadaUno(hicimos.sesiones, SesionHechaSchema, 200) },
    datosRojos: cadaUno(r.datosRojos, DatoRojoSchema, 12),
    areas,
    entendimos: cadaUno(r.entendimos, PreguntaSchema, 40),
    falta: cadaUno(r.falta, PreguntaSchema, 40),
    ...(quitados.length ? { quitados } : {}),
  };
}

function registroValido<T>(raw: unknown, clave: z.ZodType<string>, valor: z.ZodType<T>): Record<string, T> {
  const out: Record<string, T> = {};
  if (!esObjeto(raw)) return out;
  for (const [k, v] of Object.entries(raw)) {
    if (!clave.safeParse(k).success) continue;
    const r = valor.safeParse(v);
    if (r.success) out[k] = r.data;
  }
  return out;
}

const listaDeTextos = (raw: unknown, max: number): string[] =>
  Array.isArray(raw) ? raw.filter((x): x is string => typeof x === "string" && x.length <= 200).slice(-max) : [];

/**
 * Una sesión guardada. Si lo que no tiene la forma es su evento del calendario o los ajustes de su guía, se pierde solo
 * eso (antes la sesión desaparecía entera, con su objetivo y lo que se llevó).
 */
function leerSesion(raw: unknown): SesionPlaneada | null {
  const r = SesionPlaneadaSchema.safeParse(raw);
  if (r.success) return r.data;
  if (!esObjeto(raw)) return null;
  for (const sacar of [["evento"], ["ajustesDeLaGuia"], ["equipo"], ["evento", "ajustesDeLaGuia"], ["evento", "ajustesDeLaGuia", "equipo"]] as const) {
    if (!sacar.every((k) => raw[k] !== undefined)) continue;
    const sin = SesionPlaneadaSchema.safeParse(Object.fromEntries(Object.entries(raw).filter(([k]) => !(sacar as readonly string[]).includes(k))));
    if (sin.success) return sin.data;
  }
  return null;
}

/** Lee el JSON guardado. Lo que no tiene la forma queda afuera; nunca tira. */
export function leerContenido(raw: unknown): ContenidoDeExploracion {
  const c = contenidoVacio();
  if (!esObjeto(raw)) return c;

  if (esObjeto(raw.casillas)) {
    const casillas = raw.casillas;
    for (const clave of CLAVES_DE_CASILLA) {
      if (casillas[clave] === undefined) continue;
      const tipo = TIPO_DE_CASILLA[clave];
      /* Una lista se lee ítem por ítem, hasta su tope: un ítem malo (o uno de más) no se lleva la
         lista entera, que la próxima escritura borraría para siempre. */
      if (esDeLista(tipo)) {
        if (!Array.isArray(casillas[clave])) continue;
        const items = (casillas[clave] as unknown[])
          .map((it) => esquemaDeLoPropuesto(tipo).safeParse(it))
          .filter((r) => r.success)
          .map((r) => r.data)
          .slice(0, TOPE_DE_LA_LISTA[tipo]);
        if (items.length) (c.casillas as Record<string, unknown>)[clave] = items;
        continue;
      }
      const r = esquemaDelValor(tipo).safeParse(casillas[clave]);
      if (r.success) (c.casillas as Record<string, unknown>)[clave] = r.data;
    }
  }
  c.chequeo = registroValido(raw.chequeo, ID_DIMENSION, EstimadoSchema);
  c.escalaVersion = typeof raw.escalaVersion === "string" ? raw.escalaVersion : null;
  c.falta = registroValido(raw.falta, ID_CRITERIO, EstadoDeCriterioSchema);
  c.aExplorar = registroValido(raw.aExplorar, ID_DIMENSION, AExplorarSchema);
  c.razonesDeAreas = registroValido(raw.razonesDeAreas, ID_AREA, z.string().max(300));
  c.notas = registroValido(raw.notas, z.string().max(MAX_CLAVE_DE_NOTA), z.string().max(4000));
  if (Array.isArray(raw.sesiones)) {
    c.sesiones = raw.sesiones
      .map(leerSesion)
      .filter((s): s is SesionPlaneada => s !== null)
      .slice(0, MAX_SESIONES);
  }
  const med = MedicionSchema.safeParse(raw.medicion);
  if (med.success) c.medicion = med.data;
  c.sinPortal = raw.sinPortal === true;
  const descripciones = registroValido(raw.descripcionesDeLaEscala, ID_AREA, DescripcionGuardadaSchema);
  if (Object.keys(descripciones).length) c.descripcionesDeLaEscala = descripciones;
  if (Array.isArray(raw.areasAlCliente)) c.areasAlCliente = raw.areasAlCliente.filter((a): a is string => typeof a === "string" && ID_AREA.safeParse(a).success).slice(0, 3);
  const textos = registroValido(raw.textosDelRadar, ID_DIMENSION, z.object({ texto: z.string().trim().min(1).max(MAX_TEXTO_DEL_RADAR), nivel: z.enum(NIVELES) }));
  if (Object.keys(textos).length) c.textosDelRadar = textos;
  const contextoDeLaEscala = registroValido(raw.contextoDeLaEscala, ID_AREA, z.string().trim().min(1).max(MAX_CONTEXTO_DE_LA_ESCALA));
  if (Object.keys(contextoDeLaEscala).length) c.contextoDeLaEscala = contextoDeLaEscala;
  const textosDeLaPagina = registroValido(raw.textosDeLaPagina, z.string().regex(CLAVE_DE_LA_PAGINA), z.string().max(MAX_TEXTO_DE_LA_PAGINA));
  if (Object.keys(textosDeLaPagina).length) c.textosDeLaPagina = textosDeLaPagina;
  const resumen = leerResumenGuardado(raw.resumenDeLaEscala);
  if (resumen) c.resumenDeLaEscala = resumen;
  const anterior = leerResumenAnterior(raw.resumenAnterior);
  if (anterior) c.resumenAnterior = anterior;
  /* 22 nov: el día de cada particularidad. (`tarjetasCompactas`, la versión del Resumen que reescribía la IA, se retiró
     la misma noche: ya no se lee, así que se cae sola en la próxima escritura. Ver docs/resumen-liviano-plan.md.) */
  const fechas = registroValido(raw.fechasDeLasParticularidades, z.string().max(2000), z.string().regex(/^\d{4}-\d{2}-\d{2}$/));
  if (Object.keys(fechas).length) c.fechasDeLasParticularidades = fechas;
  c.reunionesElegidas = listaDeTextos(raw.reunionesElegidas, MAX_REUNIONES_ELEGIDAS).filter((id) => id.length <= MAX_ID_DE_REUNION);
  c.fuera = Array.isArray(raw.fuera)
    ? raw.fuera.filter((k): k is string => typeof k === "string" && CLAVE_DE_REUNION.safeParse(k).success).slice(-MAX_FUERA)
    : [];
  c.casosDeUso = registroValido(raw.casosDeUso, ID_CASO_DE_USO, CasoDeUsoElegidoSchema);
  c.casosDescartados = listaDeTextos(raw.casosDescartados, MAX_CASOS_DESCARTADOS);
  const elegida = EdicionElegidaSchema.safeParse(raw.edicionElegida);
  c.edicionElegida = elegida.success ? elegida.data : null;
  c.descartadas = listaDeTextos(raw.descartadas, MAX_DESCARTADAS);
  const llego = ComoLlegoSchema.safeParse(raw.comoLlego);
  if (llego.success) c.comoLlego = llego.data;
  const contexto = ContextoDeLaExploracionSchema.safeParse(raw.contexto);
  if (contexto.success) c.contexto = contexto.data;
  if (Array.isArray(raw.respuestasParaLaGuia)) {
    const respuestas = raw.respuestasParaLaGuia.flatMap((r) => {
      const x = RespuestaParaLaGuiaSchema.safeParse(r);
      return x.success ? [x.data] : [];
    });
    if (respuestas.length) c.respuestasParaLaGuia = respuestas.slice(-MAX_RESPUESTAS_PARA_LA_GUIA);
  }
  const previo = ContactoPrevioSchema.safeParse(raw.contactoPrevio);
  if (previo.success) c.contactoPrevio = previo.data;
  const perdida = PerdidaValidadaSchema.safeParse(raw.perdida);
  if (perdida.success) c.perdida = perdida.data;
  // 21 nov: quién escribió cada nota del equipo. Solo de las notas que siguen (una quitada no deja su autor).
  const autores = registroValido(raw.autoresDeLasNotas, z.string().max(MAX_CLAVE_DE_NOTA), z.object({ por: z.string().max(320).nullable(), en: z.string().max(40) }));
  const deNotasVivas = Object.fromEntries(Object.entries(autores).filter(([k]) => k in c.notas));
  if (Object.keys(deNotasVivas).length) c.autoresDeLasNotas = deNotasVivas;
  if (Array.isArray(raw.asociacionesDescartadas)) {
    c.asociacionesDescartadas = raw.asociacionesDescartadas
      .filter((k): k is string => typeof k === "string" && CLAVE_DE_REUNION.safeParse(k).success)
      .slice(-MAX_ASOCIACIONES_DESCARTADAS);
  }
  const usadas = leerUsadas(raw.usadas);
  if (usadas?.length) c.usadas = usadas;
  if (Array.isArray(raw.alProponer)) {
    c.alProponer = raw.alProponer.filter(
      (f): f is FotoAlProponer =>
        esObjeto(f) && typeof f.en === "string" && typeof f.businessCaseId === "string" && esObjeto(f.puntos),
    );
  }
  return c;
}

const FuenteSchema = z.object({
  id: z.string().max(20),
  etiqueta: z.string().max(200),
  cita: z.string().max(600).optional(),
});

const AlertaTecnicaSchema = z.object({
  reunion: z.string().max(300),
  temas: z.array(z.string().max(120)).max(4),
  momento: z.string().max(300).optional(),
  cita: z.string().max(600).optional(),
  en: z.string().max(40),
  corridaId: z.string().max(60),
  vista: z.boolean().optional(),
});

const LecturaDeReunionSchema: z.ZodType<LecturaDeReunion> = z.object({
  etiqueta: z.string().max(300),
  resumen: z.string().max(1200),
  objetivo: z.string().max(400).optional(),
  cobertura: z
    .array(z.object({ para: z.string().max(40), pregunta: z.string().max(400), respondida: z.boolean(), detalle: z.string().max(300).optional() }))
    .max(16),
  listosAntes: z.array(z.string().max(40)).max(12).optional(),
  fecha: z.string().max(40).optional(),
  titulo: z.string().max(300).optional(),
  equipo: z.enum(EQUIPOS_DEL_CLIENTE).optional(),
  cumplido: z.enum(CUMPLIMIENTOS).optional(),
  paraLaProxima: z.array(z.string().max(300)).max(MAX_PARA_LA_PROXIMA).optional(),
  objetivoSiguiente: z.string().max(400).optional(),
  // Séptima vuelta: una lista que no calza se pierde sola (queda `objetivoSiguiente`).
  objetivosSiguientes: z.array(z.string().max(400)).max(MAX_OBJETIVOS_SUGERIDOS).optional().catch(undefined),
  preguntasParaLaSiguiente: z
    .array(
      z.object({
        pregunta: textoLleno(MAX_LARGO_DE_LA_PREGUNTA_PARA_LA_GUIA),
        opciones: z.array(textoLleno(MAX_LARGO_DE_LA_OPCION)).max(MAX_OPCIONES_DE_LA_PREGUNTA),
        descripciones: z.array(z.string().max(MAX_LARGO_DE_LA_DESCRIPCION_DE_LA_OPCION)).max(MAX_OPCIONES_DE_LA_PREGUNTA).optional(),
      }),
    )
    .max(MAX_PREGUNTAS_PARA_LA_GUIA)
    .optional()
    // Una lista que no calza se pierde sola: no se lleva la lectura entera (sexta vuelta).
    .catch(undefined),
  en: z.string().max(40),
  corridaId: z.string().max(60),
});

/** La clave de una reunión en `lecturas` (contenido.ts › `claveDeLaReunion`). Hasta 200 después del prefijo (antes 80: la lectura de una reunión de una serie se perdía al volver a abrir). */
const CLAVE_DE_LECTURA = CLAVE_DE_REUNION;

const HechoCitadoSchema = z.object({
  texto: z.string().max(TOPES.hecho),
  fuente: z.string().max(120),
  url: z.string().max(2000).optional(),
  fecha: z.string().max(20).optional(),
});

/** El position statement del prospecto (K3, lib/exploraciones/posicionamiento.ts). Uno que no tiene la forma se lee null. */
const PosicionamientoDelProspectoSchema: z.ZodType<PosicionamientoDelProspecto> = z.object({
  version: z.literal(1),
  en: z.string().max(40),
  corridaId: z.string().max(60),
  frase: z.string().max(MAX_FRASE),
  hechos: z.array(HechoCitadoSchema).max(MAX_HECHOS),
  frente: z
    .object({
      clave: z.string().max(40),
      nombre: z.string().max(130),
      promesa: z.string().max(200),
      calce: z.enum(["calza", "a_medias"]),
      razon: z.string().max(TOPES.razon),
      logros: z.array(z.object({ titulo: z.string().max(80), detalle: z.string().max(200).nullable() })).max(MAX_LOGROS),
      condiciones: z
        .array(z.object({ texto: z.string().max(160), estado: z.enum(ESTADOS_DE_LA_CONDICION), razon: z.string().max(TOPES.razonDeCondicion).nullable(), hechos: z.array(HechoCitadoSchema).max(24) }))
        .max(8),
      nota: z.string().max(240).nullable(),
    })
    .nullable(),
  sinFrente: z.string().max(TOPES.sinFrente).nullable(),
  descartes: z.array(z.string().max(TOPES.descarte)).max(TOPES.descartes),
  huella: z.string().max(40).optional(),
});

const CorreoDeSeguimientoSchema: z.ZodType<CorreoDeSeguimiento> = z.object({
  asunto: z.string().max(MAX_ASUNTO_DEL_CORREO),
  cuerpo: z.string().max(MAX_CUERPO_DEL_CORREO),
  para: z.array(z.string().max(200)).max(MAX_DESTINATARIOS),
  en: z.string().max(40),
  corridaId: z.string().max(60),
  editado: z.boolean().optional(),
});

export function leerPropuesta(raw: unknown): PropuestaDeExploracion {
  const p = propuestaVacia();
  if (!esObjeto(raw)) return p;
  if (esObjeto(raw.leidas)) {
    p.leidas = {
      sesiones: listaDeTextos(raw.leidas.sesiones, 300),
      hubspot: listaDeTextos(raw.leidas.hubspot, 500),
      documentos: listaDeTextos(raw.leidas.documentos, 300),
      soloNotas: listaDeTextos(raw.leidas.soloNotas, 300),
    };
  }
  if (Array.isArray(raw.corridas)) {
    p.corridas = raw.corridas
      .filter(
        (c): c is CorridaDelAgente =>
          esObjeto(c) && typeof c.id === "string" && (MODOS_DE_LA_CORRIDA as readonly unknown[]).includes(c.modo) && typeof c.en === "string",
      )
      .map((c) => ({
        id: c.id,
        modo: c.modo,
        en: c.en,
        propuestos: typeof c.propuestos === "number" ? c.propuestos : 0,
        leyo: listaDeTextos(c.leyo, 40),
        alimento: listaDeTextos(c.alimento, 120),
        automatica: c.automatica === true,
        // Las notas que leyó «Ubicar» (25 nov). Sin el campo, ninguna: se distingue de una lista vacía.
        ...(Array.isArray(c.notas) ? { notas: listaDeTextos(c.notas, MAX_LO_QUE_SABES) } : {}),
        ...(typeof c.notasEn === "string" && Number.isFinite(Date.parse(c.notasEn)) ? { notasEn: c.notasEn } : {}),
      }))
      .slice(-50);
  }
  p.guia = leerGuia(raw.guia);
  p.guias = registroValido(raw.guias, z.string().regex(/^s-[a-z0-9]{1,24}$/), GuiaSchema);
  const anteriores = registroValido(raw.guiasAnteriores, z.string().regex(/^s-[a-z0-9]{1,24}$/), GuiaSchema);
  if (Object.keys(anteriores).length) p.guiasAnteriores = anteriores;
  const propuesto = z
    .object({
      tarjetas: TarjetasSchema,
      objetivo: z.string().max(MAX_OBJETIVO_DE_LA_EXPLORACION).nullable().optional(),
      desafio: z.string().max(MAX_DESAFIO_PROPUESTO).nullable().optional(),
      // 2026-11-07: sin esta clave la propuesta se leía como vieja y se volvía a pedir en cada visita.
      resultado: z.string().max(MAX_DESAFIO_PROPUESTO).nullable().optional(),
      en: FECHA_ISO,
    })
    .safeParse(raw.contextoPropuesto);
  if (propuesto.success) p.contextoPropuesto = propuesto.data;
  const deLaPrimera = z.object({ en: FECHA_ISO, objetivos: z.array(z.string().min(1).max(400)).max(MAX_OBJETIVOS_SUGERIDOS) }).safeParse(raw.objetivosDeLaPrimera);
  if (deLaPrimera.success) p.objetivosDeLaPrimera = deLaPrimera.data;
  const tecnica = AlertaTecnicaSchema.safeParse(raw.alertaTecnica);
  p.alertaTecnica = tecnica.success ? tecnica.data : null;
  const ajuste = AjusteDelObjetivoSchema.safeParse(raw.ajusteDelObjetivo);
  if (ajuste.success) p.ajusteDelObjetivo = ajuste.data;
  const hallazgos = HallazgosSchema.safeParse(raw.hallazgos);
  if (hallazgos.success) p.hallazgos = hallazgos.data;
  const preguntas = PreguntasParaLaGuiaSchema.safeParse(raw.preguntasParaLaGuia);
  if (preguntas.success) p.preguntasParaLaGuia = preguntas.data;
  const tarjetas = TarjetasDeLaEscalaSchema.safeParse(raw.tarjetasDeLaEscala);
  if (tarjetas.success) p.tarjetasDeLaEscala = tarjetas.data;
  const descartados = listaDeTextos(raw.ajustesDescartados, MAX_AJUSTES_DESCARTADOS).filter((t) => t.length <= MAX_OBJETIVO_DE_LA_EXPLORACION);
  if (descartados.length) p.ajustesDescartados = descartados;
  p.lecturas = Object.fromEntries(Object.entries(registroValido(raw.lecturas, CLAVE_DE_LECTURA, LecturaDeReunionSchema)).slice(-MAX_LECTURAS));
  p.correos = Object.fromEntries(Object.entries(registroValido(raw.correos, CLAVE_DE_LECTURA, CorreoDeSeguimientoSchema)).slice(-MAX_CORREOS));
  const posicionamiento = PosicionamientoDelProspectoSchema.safeParse(raw.posicionamiento);
  // El armado respeta estos topes (posicionamiento.ts › TOPES): si igual no se puede leer, que quede dicho.
  if (!posicionamiento.success && raw.posicionamiento != null) console.warn("[exploraciones] el position statement guardado no se pudo leer", posicionamiento.error.issues[0]);
  p.posicionamiento = posicionamiento.success ? posicionamiento.data : null;
  // 2026-11-08: las sugerencias de casos que reemplazó el último «Regenerar» (Deshacer las devuelve).
  if (esObjeto(raw.casosAnteriores) && typeof raw.casosAnteriores.corridaId === "string" && typeof raw.casosAnteriores.en === "string" && Array.isArray(raw.casosAnteriores.items)) {
    p.casosAnteriores = {
      corridaId: raw.casosAnteriores.corridaId.slice(0, 60),
      en: raw.casosAnteriores.en.slice(0, 40),
      items: raw.casosAnteriores.items.map(leerItem).filter((it): it is ItemPropuesto => it !== null).slice(0, 120),
    };
  }
  // 2026-11-08: la última vez que el agente miró los casos (sugerir o «Revisar»).
  const revision = RevisionDeLosCasosSchema.safeParse(raw.revisionDeLosCasos);
  if (revision.success) p.revisionDeLosCasos = revision.data;
  // Décima vuelta (2026-11-08): el orden de la lista entera de casos.
  const orden = OrdenDeLosCasosSchema.safeParse(raw.ordenDeLosCasos);
  if (orden.success) p.ordenDeLosCasos = orden.data;
  // 2026-11-09: la lectura del consultor que miró el agente al generar los casos.
  const lectura = LecturaDelConsultorSchema.safeParse(raw.lecturaDelConsultor);
  if (lectura.success) p.lecturaDelConsultor = lectura.data;
  if (!Array.isArray(raw.items)) return p;
  const items = raw.items.map(leerItem).filter((it): it is ItemPropuesto => it !== null);
  return { ...p, items };
}

/** Un ítem de lo propuesto (también el que guarda cada sugerencia usada). Sin la forma, null. */
function leerItem(it: unknown): ItemPropuesto | null {
  if (!esObjeto(it) || typeof it.id !== "string") return null;
  const destino = DestinoSchema.safeParse(it.destino);
  if (!destino.success) return null;
  const valor = esquemaDelDestino(destino.data).safeParse(it.valor);
  if (!valor.success) return null;
  const fuentes = Array.isArray(it.fuentes)
    ? it.fuentes.map((f) => FuenteSchema.safeParse(f)).filter((r) => r.success).map((r) => r.data)
    : [];
  return {
    id: it.id,
    destino: destino.data,
    valor: valor.data,
    razon: typeof it.razon === "string" ? it.razon.slice(0, 300) : undefined,
    fuentes,
    corridaId: typeof it.corridaId === "string" ? it.corridaId : null,
    en: typeof it.en === "string" ? it.en : new Date(0).toISOString(),
  };
}

/**
 * K12: las sugerencias usadas. `antes` y `despues` los escribió el servidor con lo que había en la fila (contenido.ts ›
 * `lugarDe`): se guardan como vinieron, y deshacer vuelve a mirar la forma de la industria y el perfil antes de escribirlos.
 */
function leerUsadas(raw: unknown): UsoDeSugerencia[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const usadas: UsoDeSugerencia[] = [];
  for (const u of raw) {
    if (!esObjeto(u) || typeof u.id !== "string" || u.id.length > 120 || typeof u.en !== "string") continue;
    const item = leerItem(u.item);
    if (!item || item.id !== u.id) continue;
    usadas.push({
      id: u.id,
      item,
      antes: u.antes ?? null,
      despues: u.despues ?? null,
      en: u.en.slice(0, 40),
      por: typeof u.por === "string" ? u.por.slice(0, 200) : null,
      ...(u.lote === true ? { lote: true } : {}),
      ...(u.previo === null || (typeof u.previo === "string" && u.previo.length <= 120) ? { previo: u.previo } : {}),
      ...(u.siguiente === null || (typeof u.siguiente === "string" && u.siguiente.length <= 120) ? { siguiente: u.siguiente } : {}),
      ...(Number.isInteger(u.posicion) && (u.posicion as number) >= 0 ? { posicion: u.posicion as number } : {}),
    });
  }
  return usadas.slice(-MAX_USADAS);
}
