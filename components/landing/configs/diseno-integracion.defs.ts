/**
 * components/landing/configs/diseno-integracion.defs.ts
 *
 * Defs SERVER-SAFE (sin React) del DISEÑO DE LA INTEGRACIÓN (etapa B de docs/diseno-de-integracion-plan.md, aprobada por
 * Elías el 4 dic): un documento de la EMPRESA con dos vistas, «Para el negocio» (Ventas, dirección y el cliente) y «Para
 * quien integra» (desarrollo), que son las dos pestañas de «Integración TAE» llevadas a Nexus. El ejemplo de Almacenes
 * Ceiba (docs/diseno-de-integracion-ejemplo.html) es el estándar.
 *
 * La vista de cada sección entra por la DEFINICIÓN (`vista`), nunca por `data`. La portada es de las dos.
 *
 * Renderers: la portada y el cierre son los del requerimiento técnico (prestados); la prosa es `kickoff_prose`; las tablas,
 * la tabla genérica del motor con sus columnas sembradas en `empty`; y tres secciones nuevas pintan los tres diagramas en
 * SVG desde una especificación de texto (`di_historia`, `di_modelo`, `di_tramas`, components/landing/diseno-integracion/).
 * El agente nunca dibuja: escribe la especificación y lib/diseno-integracion/diagramas.ts la vuelve geometría.
 *
 * Lo escribe la IA en las copias de un proyecto (lib/artefactos/generar-server.ts, 4 dic), con la reunión interna de
 * handoff del cliente primero. Cuando la fuente no alcanza, cada sección dice lo que le falta en `__faltas`
 * (`REGLA_DE_LO_QUE_FALTA`, lib/landing/lo-que-falta.ts), que el editor muestra en ámbar y el cliente nunca ve. El de la
 * empresa (Documentos de la empresa) se sigue llenando a mano.
 */
import type { BCSectionDef } from "./business-case.defs";
import type { BcTemplateDef } from "./templates.defs";
import type { FormaDeTabla, VistaDeLaSeccion } from "../types";
import { DESARROLLO_DEF_BY_KEY, DESARROLLO_HANDOFF_KEYS } from "./desarrollo.defs";
import { PROSA_DE_LA_PLANIFICACION, reglaDeLasColumnas, tablaConColumnas } from "./adopcion.defs";
import { COLUMNAS_DE_LOS_ENTREGABLES_DE_TERCEROS } from "./integracion.defs";
import { TABLA_SCHEMA, TABLA_TYPE } from "@/lib/landing/catalogo-de-secciones";
import { heroTitleBrief } from "@/lib/landing/hero-title";
import { historiaVacia, modeloVacio, tramasVacias } from "@/lib/diseno-integracion/secciones";
import { REGLA_DE_LO_QUE_FALTA } from "@/lib/diseno-integracion/mensaje";

const asSchema = (s: unknown) => s as unknown as Record<string, unknown>;
const str = { type: "string" } as const;
const arrayOf = (props: Record<string, unknown>, required: string[]) => ({ type: "array", items: { type: "object", properties: props, required } }) as const;

const prestada = (key: string): BCSectionDef => {
  const d = DESARROLLO_DEF_BY_KEY[key];
  if (!d) throw new Error(`diseno-integracion.defs: el requerimiento técnico no tiene la sección «${key}».`);
  return d;
};

/** Los `sectionType` de las tres secciones nuevas. */
export const DI_HISTORIA_TYPE = "di_historia";
export const DI_MODELO_TYPE = "di_modelo";
export const DI_TRAMAS_TYPE = "di_tramas";

const NO_INVENTES =
  "NUNCA inventes campos, propiedades, objetos, volúmenes, fechas ni nombres de personas o sistemas. Lo que se dijo pero no está confirmado se escribe con `⚠️ Por validar`; lo que nadie dijo NO se escribe: va en `__faltas` de esta sección (qué falta y a quién preguntárselo). Los ejemplos entre comillas de esta guía son de OTROS clientes: muestran la forma, nunca el contenido; no copies uno que las fuentes no digan (un reintento, cuántas veces, un plazo, un nombre de campo). Sin precios ni horas de Smarteam.";

/** Una tabla del diseño, con sus columnas sembradas y su vista. */
function tabla(o: {
  key: string;
  label: string;
  eyebrow: string;
  vista: VistaDeLaSeccion;
  columnas: readonly string[];
  tip: string;
  agentHint: string;
  brief: string;
  theme?: "light" | "soft";
  /** Cómo se pintan sus filas (el diseño aprobado del 4 dic). Ausente = la tabla editorial. */
  forma?: FormaDeTabla;
  fondo?: "crema";
}): BCSectionDef {
  return {
    key: o.key,
    label: o.label,
    eyebrow: o.eyebrow,
    theme: o.theme ?? "light",
    sectionType: TABLA_TYPE,
    agentGenerated: true,
    vista: o.vista,
    tabla: o.forma ?? { forma: "tabla" },
    ...(o.fondo ? { fondo: o.fondo } : {}),
    empty: tablaConColumnas(o.columnas),
    tip: o.tip,
    agentHint: o.agentHint,
    brief: `${reglaDeLasColumnas(o.columnas)}${o.brief} ${NO_INVENTES}`,
    schema: asSchema(TABLA_SCHEMA),
  };
}

// ── Los esquemas de las tres secciones nuevas (hojas de texto: `coerceToSchema` coacciona lo demás a "") ─────────────

export const HISTORIA_SCHEMA = {
  type: "object",
  properties: {
    intro: str,
    persona: str,
    pasos: arrayOf({ n: str, zona: str, sistema: str, titulo: str, detalle: str }, ["n", "titulo"]),
    caminos: arrayOf({ de: str, a: str, estado: str, rotulo: str }, ["de", "a"]),
  },
  required: ["pasos"],
} as const;
export const HISTORIA_EMPTY = { intro: "", persona: "", pasos: [], caminos: [] };

export const MODELO_SCHEMA = {
  type: "object",
  properties: {
    intro: str,
    objetos: arrayOf({ nombre: str, tipo: str, llave: str, campos: str, ejemplo: str, centro: str }, ["nombre"]),
    asociaciones: arrayOf({ de: str, a: str, cardinalidad_de: str, cardinalidad_a: str, verbo: str }, ["de", "a"]),
  },
  required: ["objetos"],
} as const;
export const MODELO_EMPTY = { intro: "", objetos: [], asociaciones: [] };

export const TRAMAS_SCHEMA = {
  type: "object",
  properties: {
    intro: str,
    tramas: arrayOf(
      {
        id: str,
        nombre: str,
        estado: str,
        operacion: str,
        direccion: str,
        disparador: str,
        si_falla: str,
        participantes: str,
        mensajes: arrayOf({ de: str, a: str, texto: str, respuesta: str }, ["de", "a", "texto"]),
        datos: arrayOf({ propiedad: str, origen: str, transformacion: str }, ["propiedad"]),
        reglas: str,
        ejemplo: str,
      },
      ["id", "nombre"],
    ),
  },
  required: ["tramas"],
} as const;
export const TRAMAS_EMPTY = { intro: "", tramas: [] };

// ── Las columnas de cada tabla ────────────────────────────────────────────────────────────────────────────────────

export const COLUMNAS_DE_QUE_CAMBIA = ["Tema", "Hoy", "Con la integración"] as const;
export const COLUMNAS_DEL_PAPEL_DE_CADA_SISTEMA = ["Sistema", "Qué hace", "Manda en", "Solo copia", "Hoy"] as const;
export const COLUMNAS_DE_LAS_PALABRAS = ["Palabra", "Qué es", "Ejemplo", "Dónde vive en HubSpot"] as const;
export const COLUMNAS_DE_CADA_QUIEN = ["Equipo", "Qué cambia en su día"] as const;
export const COLUMNAS_DE_LO_QUE_FALTA_DECIDIR = ["Decisión", "Por qué importa", "Quién decide", "Para cuándo", "Bloquea"] as const;
export const COLUMNAS_DE_LAS_FECHAS = ["Fecha", "Qué pasa"] as const;
export const COLUMNAS_DE_LA_FASE_2 = ["Qué", "Para qué"] as const;
export const COLUMNAS_DE_LAS_PRUEBAS = ["Prueba", "Qué haces", "Qué deberías ver"] as const;
export const COLUMNAS_DE_LAS_ETAPAS = ["Etapa", "Qué significa", "Quién la mueve", "Cómo"] as const;
export const COLUMNAS_DE_LOS_PENDIENTES = ["Pendiente", "Quién", "Estado"] as const;

export const DISENO_INTEGRACION_SECTION_DEFS: BCSectionDef[] = [
  // ── Las dos vistas ────────────────────────────────────────────────────────────────────────────────────────────────
  {
    ...prestada("requerimiento"),
    key: "portada",
    label: "Diseño de la integración",
    eyebrow: "Diseño de la integración",
    vista: "ambas",
    // La portada navy del diseño aprobado: el hallazgo, los chips por sistema y la fecha en su recuadro amarillo.
    portada: { forma: "navy", chipDeLaFecha: "comprometid|fecha comprometida", rotuloDeLaFecha: "Fecha comprometida", compactaEn: ["tecnica"] },
    agentHint: "El hallazgo en una frase de negocio + qué conecta con qué + los sistemas y la fecha comprometida como chips.",
    brief:
      heroTitleBrief("Diseño de la integración") +
      "Portada del diseño. `headline`: EL HALLAZGO en una frase de negocio, no técnica: cómo queda el dato principal en HubSpot ('Un negocio por compra, con sus productos y su factura'; 'Un negocio por inscripción, y su monto pagado sube con cada pago'). `subhead`: UNA frase en lenguaje llano de qué sistemas se conectan y para qué. `tags`: 2-6 chips con los sistemas ('HubSpot', 'POS de las tiendas', 'ERP') y, si la fuente la da, la fecha comprometida ('Comprometido: 15 de enero'), sola: si depende de algo del cliente, esa condición va en «Lo que tienen que entregarnos», no en la portada (la lee el cliente). " +
      NO_INVENTES,
  },
  // ── Para el negocio (Ventas, dirección y el cliente) ──────────────────────────────────────────────────────────────
  {
    ...PROSA_DE_LA_PLANIFICACION,
    key: "lo_que_se_compro",
    label: "Lo que se compró",
    eyebrow: "La frase que manda",
    theme: "light",
    vista: "negocio",
    diseno: "cita",
    tip: "La frase de quien vendió que manda sobre todo el diseño, sin decir quién la dijo (el cliente lo lee), y qué entra, qué no y para qué. Lo confirma quien vendió.",
    agentHint: "La frase que manda, entre comillas y sin decir quién la dijo; después qué entra, qué no y para qué.",
    brief:
      "LO QUE SE COMPRÓ. `intro`: LA FRASE QUE MANDA: lo que el cliente quiere ver funcionando, tal como lo contó quien vendió en la reunión interna de handoff (es la fuente principal; si ahí no hay una frase así, la del cliente en sus reuniones). Citada tal cual entre comillas, SIN decir quién la dijo ni de qué reunión salió: el cliente lee la idea, no a Ventas ni la reunión interna ('«Quiero ver cada compra como un negocio, con sus productos»'). Si no hay una frase literal, resúmela y márcala `⚠️ Por validar`. `items` (3-5): `title` = 'Entra', 'No entra' o 'Para qué'; `detail` = UNA línea concreta ('Las ventas de las 14 tiendas y la tienda en línea'; 'El inventario en tiempo real'; 'Que mercadeo le escriba a cada cliente según lo que compró'). Lo que nadie dijo que entra, no entra. " +
      NO_INVENTES,
  },
  tabla({
    key: "que_cambia",
    label: "Qué cambia",
    eyebrow: "Hoy y con la integración",
    vista: "negocio",
    theme: "soft",
    columnas: COLUMNAS_DE_QUE_CAMBIA,
    tip: "Tema por tema, cómo es hoy y cómo queda con la integración. Es lo que lee primero la dirección del cliente.",
    agentHint: "Una fila por tema: cómo es hoy y cómo queda con la integración.",
    brief:
      "QUÉ CAMBIA, tema por tema (las ventas, la factura, la vista del cliente, los reportes, las devoluciones…). «Hoy»: cómo se hace o qué falta hoy, en palabras del cliente. «Con la integración»: qué cambia, observable. 3 a 7 filas.",
  }),
  {
    key: "la_historia",
    label: "La historia de un caso",
    eyebrow: "El flujo, contado con una persona",
    theme: "light",
    sectionType: DI_HISTORIA_TYPE,
    agentGenerated: true,
    vista: "negocio",
    empty: HISTORIA_EMPTY,
    // Sin nada que dibujar, en lectura no sale ni el título (la misma condición que su componente).
    vacia: historiaVacia,
    tip: "El flujo contado como la historia de una persona de ejemplo: cada etapa es una franja, cada paso tiene el color de su sistema y lo roto va en rojo. Debajo, los pasos en palabras.",
    agentHint: "Una persona de ejemplo y sus pasos por etapa, con el sistema que hace cada uno y las flechas entre pasos.",
    brief:
      "LA HISTORIA DE UN CASO: el flujo contado con UNA persona de ejemplo (un nombre de pila inventado y neutro, como 'Ana'; el ejemplo es lo único que se inventa, y sus números tienen que ser verosímiles y cuadrar con el resto del documento). `persona`: su nombre. `pasos` (5-9), en orden: `n` = '1', '2'…; `zona` = la etapa, que es la franja del dibujo ('La compra', 'El negocio, en HubSpot', 'La siguiente compra'; 2 a 4 etapas); `sistema` = quién hace el paso (el nombre de un sistema, o el de la persona si lo hace ella); `titulo` = qué pasa, corto ('El POS registra la venta'); `detalle` = el dato del ejemplo ('#48213 · Q 1,240'). `caminos`: las flechas, por número de paso (`de`, `a`); `estado` = 'roto' (hoy no funciona), 'a medias' o vacío; `rotulo` = qué viaja, corto ('la factura', 'Roto: hoy no llega'). La vuelta al inicio es un camino del último paso al primero. `intro`: una frase de qué cuenta la historia (opcional). " +
      NO_INVENTES,
    schema: asSchema(HISTORIA_SCHEMA),
  },
  tabla({
    key: "papel_de_cada_sistema",
    label: "El papel de cada sistema",
    eyebrow: "Quién manda en cada dato",
    vista: "negocio",
    theme: "soft",
    columnas: COLUMNAS_DEL_PAPEL_DE_CADA_SISTEMA,
    forma: { forma: "tabla", chips: ["Hoy"] },
    tip: "Qué hace cada sistema, en qué dato manda (es la fuente de verdad), qué solo copia y cómo está hoy.",
    agentHint: "Una fila por sistema: qué hace, en qué manda, qué solo copia y cómo está hoy.",
    brief:
      "EL PAPEL DE CADA SISTEMA: una fila por sistema que toca el flujo (HubSpot incluido). «Manda en»: los datos de los que es la fuente de verdad ('las ventas y su monto'). «Solo copia»: lo que recibe y no edita. «Hoy»: si ya funciona, está a medias o no existe.",
  }),
  tabla({
    key: "palabras_que_se_confunden",
    label: "Palabras que se confunden",
    eyebrow: "Para hablar de lo mismo",
    vista: "negocio",
    columnas: COLUMNAS_DE_LAS_PALABRAS,
    forma: { forma: "columnas", cifra: 2, pie: 3 },
    tip: "Los conceptos que se mezclan (vendido, facturado, devuelto; el valor del contrato frente al monto pagado), con el número de la persona de ejemplo y dónde vive cada uno en HubSpot.",
    agentHint: "Una fila por concepto que se confunde: qué es, el número de la persona de ejemplo y dónde vive en HubSpot.",
    brief:
      "PALABRAS QUE SE CONFUNDEN: los conceptos que el cliente usa como si fueran lo mismo ('Vendido', 'Facturado', 'Devuelto'; 'Valor del contrato', 'Monto pagado'). «Qué es»: una línea. «Ejemplo»: el número de la persona de ejemplo de la historia ('Q 1,240'). «Dónde vive en HubSpot»: el objeto y la propiedad visible ('Negocio · Monto'); si la propiedad no existe todavía, 'Nueva: ' y su nombre visible, con `⚠️ Por validar`. 2 a 5 filas.",
  }),
  tabla({
    key: "que_hace_cada_quien",
    label: "Qué tiene que hacer cada quien",
    eyebrow: "El día a día",
    vista: "negocio",
    theme: "soft",
    columnas: COLUMNAS_DE_CADA_QUIEN,
    forma: { forma: "tarjetas" },
    tip: "Lo que cambia en el día a día de cada equipo del cliente cuando la integración funciona.",
    agentHint: "Una fila por equipo del cliente: qué cambia en su día.",
    brief:
      "QUÉ TIENE QUE HACER CADA QUIEN: una fila por equipo del cliente que la integración toca (ventas, jefatura, mercadeo, servicio, finanzas). «Qué cambia en su día»: lo que hace distinto, observable ('Ya no pide la factura por correo: la ve en el negocio'). Solo equipos que la fuente nombra.",
  }),
  tabla({
    key: "lo_que_falta_decidir",
    label: "Lo que falta decidir",
    eyebrow: "Decisiones del negocio",
    vista: "negocio",
    columnas: COLUMNAS_DE_LO_QUE_FALTA_DECIDIR,
    forma: { forma: "decisiones", lado: [2, 3, 4], prefijos: { 2: "Decide: ", 4: "Bloquea: " } },
    tip: "Las decisiones del negocio del cliente que faltan (aparte de lo técnico): quién decide, para cuándo y qué trama bloquea.",
    agentHint: "Una fila por decisión del negocio pendiente: por qué importa, quién decide, para cuándo y qué bloquea.",
    brief:
      "LO QUE FALTA DECIDIR, del lado del NEGOCIO del cliente (lo técnico va en «Pendientes técnicos»): una fila por decisión ('¿Una compra con NIT crea una empresa?'). «Por qué importa»: qué cambia según la respuesta. «Quién decide»: el rol o el equipo del cliente. «Para cuándo»: relativo ('Antes de construir la trama T2') salvo que la fuente dé una fecha. «Bloquea»: la trama o la etapa que espera ('T2', 'Nada'). Las decisiones que ya se tomaron no van.",
  }),
  tabla({
    key: "fechas",
    label: "Las fechas",
    eyebrow: "Hasta la fecha comprometida",
    vista: "negocio",
    columnas: COLUMNAS_DE_LAS_FECHAS,
    tip: "Las fechas hasta la comprometida: qué pasa en cada una.",
    agentHint: "Una fila por fecha hasta la comprometida.",
    brief:
      "LAS FECHAS hasta la fecha comprometida, en orden: «Fecha» = la que dice la fuente ('15 de diciembre') o relativa ('Semana 3'); «Qué pasa» = el hito ('Pruebas con datos reales', 'Sale en vivo'). La última es la comprometida. Sin fechas en la fuente, deja `filas` vacío.",
  }),
  tabla({
    key: "fase_2",
    label: "Fase 2, el mundo ideal",
    eyebrow: "Lo que viene después",
    vista: "negocio",
    columnas: COLUMNAS_DE_LA_FASE_2,
    forma: { forma: "rejilla" },
    fondo: "crema",
    tip: "Lo que viene después sobre la misma base, para que el diseño de hoy no lo cierre.",
    agentHint: "Una fila por lo que vendría después, sobre la misma base.",
    brief:
      "FASE 2, EL MUNDO IDEAL: lo que se conversó para después y se construye sobre la misma base ('Inventario en tiempo real', 'Cotizaciones desde HubSpot'). «Para qué»: el beneficio en una línea. Solo lo que la fuente menciona.",
  }),
  tabla({
    key: "como_lo_compruebas",
    label: "Cómo lo compruebas tú",
    eyebrow: "Pruebas sin nosotros",
    vista: "negocio",
    columnas: COLUMNAS_DE_LAS_PRUEBAS,
    forma: { forma: "pruebas" },
    tip: "Pruebas que el cliente hace solo, sin Smarteam: qué hace y qué debería ver.",
    agentHint: "Una fila por prueba que el cliente hace solo: qué hace y qué debería ver.",
    brief:
      "CÓMO LO COMPRUEBAS TÚ: pruebas que el cliente hace SOLO, en sus pantallas ('Haz una compra de prueba en la tienda'). «Qué haces»: los pasos en una línea. «Qué deberías ver»: el resultado observable en HubSpot ('Un negocio «Compra #…» con sus productos y su factura'). 3 a 6 filas, en el orden del flujo.",
  }),
  // ── Para quien integra (desarrollo) ───────────────────────────────────────────────────────────────────────────────
  {
    ...PROSA_DE_LA_PLANIFICACION,
    key: "reglas_generales",
    label: "Reglas generales",
    eyebrow: "Valen para todas las tramas",
    theme: "light",
    vista: "tecnica",
    diseno: "reglas",
    tip: "Las reglas que valen para todas las tramas: la llave del contacto, un negocio por qué, quién manda en cada dato, qué pasa con lo que falla.",
    agentHint: "Las reglas que valen para todas las tramas, una por tarjeta.",
    brief:
      "LAS REGLAS GENERALES de la integración, las que valen para TODAS las tramas. `intro`: una frase (opcional). `items` (3-7), SOLO las reglas que las fuentes dicen o que se siguen directo de lo que dicen: `title` = la regla corta (de forma: 'La llave del contacto es el DPI', 'Un negocio por compra', 'HubSpot no edita lo que manda el ERP'); `detail` = UNA línea con el cómo o el porqué. Qué pasa cuando algo falla va solo si alguien lo definió; si no, a `__faltas`. " +
      NO_INVENTES,
  },
  {
    key: "modelo_de_objetos",
    label: "El modelo de objetos",
    eyebrow: "Qué se guarda y cómo se une",
    theme: "soft",
    sectionType: DI_MODELO_TYPE,
    agentGenerated: true,
    vista: "tecnica",
    empty: MODELO_EMPTY,
    // Sin nada que dibujar, en lectura no sale ni el título (la misma condición que su componente).
    vacia: modeloVacio,
    tip: "El objeto central al medio, sus asociaciones con su cardinalidad, y en cada objeto si es estándar o personalizado y su llave única.",
    agentHint: "Los objetos de HubSpot que entran (el central marcado) con su llave, y sus asociaciones con cardinalidad.",
    brief:
      "EL MODELO DE OBJETOS en HubSpot (4 a 8 objetos). `objetos`: `nombre` ('Negocio', 'Contacto', 'Punto de venta'); `tipo` = 'estándar' o 'personalizado'; `llave` = la propiedad única con que se reconoce ('id_venta (única)'; si no se definió, `⚠️ Por validar`); `campos` = los 2-4 campos que importan, separados por ' · '; `ejemplo` = el registro de ESE objeto en el caso de la persona de ejemplo, nunca el de otro objeto: un contacto es una persona ('Ana Pérez · documento 000-000'), una empresa es su nombre ('Distribuidora El Sol'), un negocio es una compra ('Compra #48213 · Q 1,240'), un producto es el artículo ('Silla plegable'); si el caso no tiene uno de ese objeto (una compra de una persona no tiene empresa), déjalo vacío; `centro` = 'sí' en UN solo objeto (el central: lo que la integración crea por cada evento), vacío en los demás. `asociaciones`: `de`, `a` (nombres de objetos de la lista), `cardinalidad_de` y `cardinalidad_a` ('1', 'N', '0..1', '1..N') y `verbo` corto ('compra', 'se vendió en'). `intro`: una frase (opcional). " +
      NO_INVENTES,
    schema: asSchema(MODELO_SCHEMA),
  },
  tabla({
    key: "etapas_del_pipeline",
    label: "Las etapas del pipeline",
    eyebrow: "Quién mueve cada una",
    vista: "tecnica",
    columnas: COLUMNAS_DE_LAS_ETAPAS,
    tip: "Cada etapa la mueve un solo sistema, para que nadie pise el trabajo del otro.",
    agentHint: "Una fila por etapa del pipeline: qué significa, quién la mueve y cómo.",
    brief:
      "LAS ETAPAS DEL PIPELINE y quién las mueve, en orden: «Etapa» = el nombre visible; «Qué significa» = una línea; «Quién la mueve» = UN solo sistema o equipo (si dos la mueven, es un problema: márcalo con `⚠️ Por validar`); «Cómo» = la trama o la acción ('T1 al llegar la venta', 'A mano, la ejecutiva'). Sin pipeline en la fuente, deja `filas` vacío.",
  }),
  {
    key: "tramas",
    label: "Las tramas",
    eyebrow: "Mensaje por mensaje",
    theme: "soft",
    sectionType: DI_TRAMAS_TYPE,
    agentGenerated: true,
    vista: "tecnica",
    empty: TRAMAS_EMPTY,
    // Sin nada que dibujar, en lectura no sale ni el título (la misma condición que su componente).
    vacia: tramasVacias,
    tip: "Cada trama con su operación, dirección, disparador, qué pasa si falla, su diagrama de secuencia, la tabla de datos, sus reglas y un mensaje de ejemplo. Cada una con su estado.",
    agentHint: "Una trama por mensaje entre sistemas: los cuatro datos, la secuencia, el mapeo de datos, las reglas y un ejemplo.",
    brief:
      "LAS TRAMAS: una por intercambio entre sistemas (2 a 6). `id` = 'T1', 'T2'…; `nombre` = qué hace ('La venta cerrada crea el negocio'); `estado` = 'listo', 'en construcción', 'roto' o 'por validar'; `operacion` = 'crear', 'actualizar' o 'upsert' (y por qué llave); `direccion` = 'POS → HubSpot'; `disparador` = cuándo se dispara; `si_falla` = qué pasa si falla, SOLO si alguien lo definió (reintento, aviso, a quién); si nadie lo dijo, '⚠️ Por definir' y va a `__faltas`. `participantes` = los sistemas de la secuencia separados por comas, en orden de izquierda a derecha. `mensajes` (2-8), en orden: `de`, `a` (participantes), `texto` = qué se manda, corto ('busca el contacto por DPI'), `respuesta` = 'sí' si es una respuesta, vacío si no. `datos`: el mapeo, una fila por campo del mensaje: `propiedad` = la propiedad de HubSpot (objeto · propiedad; si no existe, 'Nueva: ' y su nombre visible con `⚠️ Por validar`), `origen` = de dónde sale (sistema · campo), `transformacion` = qué se le hace ('Ninguna', 'Moneda a GTQ'). `reglas`: una por línea. `ejemplo`: el mensaje de ejemplo con los datos de la persona de ejemplo (un JSON corto). " +
      NO_INVENTES,
    schema: asSchema(TRAMAS_SCHEMA),
  },
  tabla({
    key: "lo_que_tienen_que_entregarnos",
    label: "Lo que tienen que entregarnos",
    eyebrow: "Del cliente o de un tercero",
    vista: "tecnica",
    columnas: COLUMNAS_DE_LOS_ENTREGABLES_DE_TERCEROS,
    forma: { forma: "tabla", chips: ["Estado"] },
    tip: "La API, las credenciales, los campos que el cliente debe crear y las licencias: quién lo entrega, para cuándo y en qué está.",
    agentHint: "Una fila por cosa que falta del cliente o de un tercero: quién, para cuándo y estado.",
    brief:
      "LO QUE TIENEN QUE ENTREGARNOS para poder construir: la documentación de la API, el usuario y las credenciales de pruebas, los campos que el cliente debe crear, las licencias. «Quién lo entrega»: el equipo o la empresa, nunca una persona que la fuente no nombre. «Para cuándo»: relativo ('Antes de construir la T1') salvo que la fuente dé una fecha. «Estado»: 'Pendiente', 'En curso' o 'Entregado'.",
  }),
  tabla({
    key: "pendientes_tecnicos",
    label: "Pendientes técnicos",
    eyebrow: "Para llegar a la fecha",
    vista: "tecnica",
    theme: "soft",
    columnas: COLUMNAS_DE_LOS_PENDIENTES,
    forma: { forma: "casillas", chips: ["Estado"] },
    tip: "La lista de lo técnico que falta para llegar a la fecha comprometida.",
    agentHint: "Una fila por pendiente técnico: quién lo tiene y en qué estado está.",
    brief:
      "LOS PENDIENTES TÉCNICOS para llegar a la fecha comprometida ('Crear la propiedad id_venta como única', 'Probar la T2 con una devolución'). «Quién»: el equipo (Smarteam, TI del cliente, el proveedor del ERP). «Estado»: 'Pendiente', 'En curso' o 'Hecho'.",
  }),
  { ...prestada("cierre"), vista: "tecnica" },
];

export const DISENO_INTEGRACION_TEMPLATE: BcTemplateDef = {
  id: "diseno_integracion_v1",
  caseLabel: "Diseño de la integración",
  maxTokens: 20000, // tres especificaciones de diagrama y las tramas con su mapeo: es el documento más largo del motor
  brandVoice: false, // documento de diseño: sin la voz comercial
  features: { useCaseChecklist: false },
  agentIntro:
    "Eres el consultor de Smarteam que escribe el DISEÑO DE UNA INTEGRACIÓN con HubSpot: un documento con dos lecturas. «Para el negocio» lo leen Ventas, la dirección y el cliente: qué se compró, qué cambia, la historia de un caso con una persona de ejemplo, el papel de cada sistema, las palabras que se confunden, qué hace cada quien, lo que falta decidir, las fechas, la fase 2 y cómo lo comprueba el cliente. «Para quien integra» lo lee desarrollo: las reglas generales, el modelo de objetos, las etapas del pipeline, las tramas una por una y lo que falta.\n\n" +
    "EL NEGOCIO ES EL CENTRO: antes de escribir, entiende cómo vende y opera ESTE cliente (su industria, sus canales, sus sistemas: el ERP, el punto de venta, la tienda en línea, el sistema de facturación o el que sea) y qué evento del negocio tiene que aparecer en HubSpot. Todo el documento cuenta ESA integración con SUS nombres, no una integración genérica.\n\n" +
    "TU FUENTE: la reunión interna de handoff (marcada como fuente principal) manda: lo que se dice ahí es lo que se vendió. Después, el handoff escrito, las reuniones y las notas que te llegan, que precisan y dan el detalle técnico.\n\n" +
    "LOS DIAGRAMAS NO SE DIBUJAN: escribes su especificación en texto (pasos, objetos, asociaciones, mensajes) y Nexus los dibuja. Tienen que salir con los datos de verdad del cliente: sus sistemas por su nombre, sus objetos, sus eventos.\n\n" +
    "DISCIPLINA: nunca inventes campos, propiedades, volúmenes, fechas ni nombres. Lo único inventado es la persona de ejemplo y sus números, que tienen que cuadrar en todo el documento. Lo que se dijo y no está confirmado va con `⚠️ Por validar`. Los ejemplos de las guías de cada sección son de otros clientes: dan la forma, nunca el contenido.\n\n" +
    `${REGLA_DE_LO_QUE_FALTA}\n\n` +
    "FORMATO: cada sección tiene su propio shape. En las tablas, conserva las columnas que trae la sección, en su orden, y escribe solo las filas. Líneas cortas. Español, tuteo: el cliente lo lee.",
  sections: DISENO_INTEGRACION_SECTION_DEFS,
};

/** Lookup key → def. */
export const DISENO_INTEGRACION_DEF_BY_KEY: Record<string, BCSectionDef> = Object.fromEntries(DISENO_INTEGRACION_SECTION_DEFS.map((d) => [d.key, d]));

/** El handoff que lee (la segunda mitad): el mismo allowlist del requerimiento técnico. */
export const DISENO_INTEGRACION_HANDOFF_KEYS = DESARROLLO_HANDOFF_KEYS;
