/**
 * lib/canvas/operaciones-de-documento.ts — UN DOCUMENTO SE EDITA CON OPERACIONES, NO
 * REESCRIBIÉNDOLO.
 *
 * PURO. Sin Prisma, sin red, sin React.
 *
 * ── POR QUÉ EXISTE, Y ES LA MISMA RAZÓN QUE EN EL CRONOGRAMA ─────────────────────────────────
 * Hasta hoy el chat de documentos emitía una INSTRUCCIÓN en castellano que un SEGUNDO modelo
 * releía para reescribir las secciones. El campo por el que viajaba ya estaba tipado como legacy.
 * El equivalente en el cronograma se midió el 2026-08-20: devolver el documento entero tardaba
 * **217 segundos**; las operaciones se ejecutan en **1 ms**, porque no hay segunda llamada.
 *
 * ⛔ **Y LA RAZÓN DE FONDO NO ES LA VELOCIDAD: ES QUE EL CONTRATO ROMPE COSAS.** Si el modelo
 * tiene que re-emitir cada campo de una sección en cada edición, cada campo está en riesgo en cada
 * edición. En el cronograma eso soltó el arranque relativo de seis fases y corrió el cierre 70
 * días. En un documento el daño es peor de ver: lo que se pierde son campos que el agente nunca
 * escribe —la portada, los logos, el enlace del botón, las marcas «ya la pregunté»— y se pierden
 * en silencio, porque el merge que los repone solo alcanza el primer nivel.
 *
 * Una operación toca lo que nombra. Lo que no se nombra no se puede romper.
 *
 * ── ⭐ POR QUÉ LA OPERACIÓN NOMBRA UNA RUTA ─────────────────────────────────────────────────
 * El contenido de una sección son objetos con arrays de objetos (`items[]`, `filas[]`,
 * `procesos[]`). Nombrar solo el primer nivel no llegaría a una fila de una tabla, que es
 * exactamente lo que se pidió poder cambiar.
 *
 * La ruta se resuelve **contra el SCHEMA y contra la data a la vez**: un segmento que el schema no
 * declara se rechaza con motivo, y el final tiene que ser un campo de texto. ⭐ Eso hace que la
 * promesa «toca lo que nombra» la sostenga el TIPO, no la prolijidad de un merge. Y es lo que
 * vuelve imposible por construcción escribir sobre estado curado que vive fuera del schema.
 *
 * ── ⚠ EL ANCLA: EL RIESGO PROPIO DE ESTE VOCABULARIO ────────────────────────────────────────
 * Una fase del cronograma se nombra por id. Un ítem de una lista se nombra **por posición**. Entre
 * el turno que acuerda el cambio y el clic que lo aplica, el libro de pendientes lo arrastra y
 * alguien pudo reordenar a mano en el editor: la operación escribiría en la fila equivocada, de
 * forma **plausible y silenciosa** — el único modo de falla del diseño que produce datos creíbles
 * y equivocados en vez de un error.
 *
 * Por eso toda operación con índice lleva un `ancla`: los primeros caracteres del valor que tenía
 * ese ítem cuando se acordó. ⛔ **La calcula la app, nunca el modelo** — mismo movimiento que las
 * líneas en castellano, y por el mismo motivo: se deriva del objeto que se va a ejecutar, así que
 * no es otra oportunidad de que el modelo se equivoque.
 *
 * ── ⛔ ESTO NO ESCRIBE ──────────────────────────────────────────────────────────────────────
 * Produce un PLAN: la lista de llamadas a los verbos que el editor ya tiene (`upsertCardData`,
 * `setHidden`, `reorderSections`, `renameSection`, `addSection`, `removeSection`), con su
 * optimismo, su undo y su cola de escrituras. Abrir un segundo camino de escritura sería repetir
 * el error que este repo ya pagó: dos puertas, a las dos les faltaba el mismo guardia.
 */

/* ⚠ Puro: `section-schema` no importa nada. Es el MISMO merge que protege la portada de cada
   regeneración del agente — vaciar por chat tiene que respetar exactamente lo que él respeta, o
   el chat se convierte en la puerta de atrás por la que se pierde lo curado a mano. */
import { preserveNonSchemaKeys } from "@/lib/ai/section-schema";
/* El catálogo de tipos creables: puro, sin React. De ahí salen el esquema y el molde vacío de una
   sección que nace en este mismo lote. */
import { defDelTipo } from "@/lib/landing/catalogo-de-secciones";
/* ⭐ El mismo diccionario que traduce las claves en el PDF. Sin él la línea decía `label`, `title`,
   `detail` — nombres de programador en el renglón que una persona tiene que aprobar. Reusarlo (en
   vez de escribir un segundo) hace que el papel y la cajita del chat digan lo mismo. */
import { labelFor } from "@/lib/canvas/print-vocab";
import { cuerpoQuedaRecortado } from "@/lib/canvas/capacidades-de-documento";
/* ⛔ La resolución por contenido vive AFUERA y es pura: la importan el que prepara el acuerdo, el
   que ejecuta y el índice del navegador. Una segunda normalización sería una que puede divergir. */
import { hojasCitables, resolverCita } from "@/lib/canvas/citas-de-documento";
import { SEPARADOR_DE_BLOQUES, type FormatoDeSeccion } from "@/lib/landing/formato-de-seccion";

// ── El vocabulario ────────────────────────────────────────────────────────────────────────────

/** Los cinco valores de alineación no existen acá: el vocabulario no toca presentación. */
export type OperacionDeDocumento =
  // CONTENIDO
  | {
      op: "seccion.campo";
      key: string;
      /**
       * La RUTA del campo (`items.2.detail`). Opcional porque `cita` la reemplaza: la app la
       * resuelve al preparar el acuerdo y desde ahí viaja siempre presente.
       */
      campo?: string;
      /** ⭐ El texto que hoy está ahí, tal como el modelo lo lee. Ver `citas-de-documento.ts`. */
      cita?: string;
      valor: string;
      ancla?: string;
      /** ⭐ La persona pidió CAMBIAR DE FORMATO con esas palabras. Ver `SeccionActual.formato`. */
      convertir?: boolean;
    }
  | {
      op: "seccion.item.agregar";
      key: string;
      lista: string;
      /**
       * Los campos del ítem, cuando la lista es de OBJETOS (`items[{title, detail}]`).
       *
       * ⚠ Excluyente con `valor`: una lista es de textos o de objetos, nunca de las dos cosas.
       */
      valores?: Record<string, string>;
      /**
       * ⭐ El texto, cuando la lista es de TEXTOS SUELTOS (`tags`, `hoy`, `conSistema`, `canales`).
       *
       * ⛔ ESTE CAMPO FALTABA Y HACÍA IMPOSIBLE AGREGAR A ESAS LISTAS. Los campos permitidos salían
       * de `items.properties`, que en una lista de textos no existe: cualquier `valores` se
       * rechazaba con «X no es un campo de esa lista», y un `valores` vacío insertaba un OBJETO
       * VACÍO dentro del array de strings — que el normalizador del motor borra al pintar, así que
       * el chat decía «aplicado» sobre algo que desapareció. Visto en producción el 2026-08-22,
       * sobre la comparación del kickoff.
       */
      valor?: string;
      posicion?: number;
      /** ⭐ La persona pidió CAMBIAR DE FORMATO con esas palabras. Ver `SeccionActual.formato`. */
      convertir?: boolean;
      /** Cómo se llamaba el ítem que CONTIENE la lista, si es anidada. Ver `reubicarLista`. */
      anclaDelItem?: string;
    }
  /* ⚠ `lista` y `posicion` son opcionales SOLO porque `cita` las reemplaza. El ejecutor las
     exige: una operación que llegue sin coordenada se rechaza con su motivo, nunca se adivina. */
  | {
      op: "seccion.item.borrar";
      key: string;
      lista?: string;
      posicion?: number;
      cita?: string;
      ancla?: string;
      convertir?: boolean;
      anclaDelItem?: string;
    }
  | {
      op: "seccion.item.mover";
      key: string;
      lista?: string;
      posicion?: number;
      cita?: string;
      a: number;
      ancla?: string;
      convertir?: boolean;
      anclaDelItem?: string;
    }
  /**
   * ⭐ REESCRIBIR EL CUERPO DE UNA SECCIÓN EN PROSA — la operación que faltaba, y sin ella la
   * regla del formato dejaba esas secciones INEDITABLES.
   *
   * El 2026-08-23 el ejecutor empezó a rechazar `seccion.campo` sobre una sección en prosa, con
   * razón: escribir un campo crea el bloque CARD y el texto desaparece para siempre. Pero el
   * vocabulario no tenía NINGUNA operación que escribiera prosa, así que la única salida que
   * quedaba era `convertir` — o sea, exactamente la pérdida que el rechazo venía a impedir. El
   * prompt mandaba usar `seccion.campo` ahí y el ejecutor la rebotaba siempre: dos frases que se
   * contradecían en renglones consecutivos.
   *
   * Escribe el bloque TEXT, que es donde vive ese cuerpo. ⛔ Con más de un bloque de texto se
   * RECHAZA: unirlos para escribir uno solo perdería los demás, y eso es la pérdida por otra
   * puerta.
   */
  | { op: "seccion.texto"; key: string; valor: string }
  | { op: "seccion.vaciar"; key: string }
  // ESTRUCTURA
  | { op: "seccion.crear"; tipo: string; titulo: string; posicion?: number; ref?: string }
  | { op: "seccion.borrar"; key: string }
  | { op: "seccion.ocultar"; key: string }
  | { op: "seccion.mostrar"; key: string }
  | { op: "seccion.mover"; key: string; posicion: number }
  | { op: "seccion.renombrar"; key: string; titulo: string }
  /**
   * ⭐ El RÓTULO CHICO de arriba de la sección («LO QUE BUSCAMOS», «QUÉ CAMBIA»).
   *
   * Se ve en cada sección de cada documento y no tenía operación: el motor sabía escribirlo
   * (`setEyebrow`, con su deshacer) pero el chat no tenía cómo pedirlo. Cuando alguien decía
   * «que la línea de arriba diga otra cosa», el modelo apuntaba al texto introductorio —lo más
   * parecido que sí veía— y la persona aprobaba un cambio distinto del que pidió.
   *
   * ⚠ Un rótulo VACÍO es legítimo (saca la línea), así que no se valida «no vacío» como el título.
   */
  | { op: "seccion.rotular"; key: string; rotulo: string };

/**
 * ⛔ LISTA CERRADA a propósito: lo que no está acá no se puede pedir, y el chat tiene que DECIRLO
 * en vez de elegir la operación más parecida. Una operación que no coincide con la intención es
 * rápida, silenciosa y equivocada — el peor modo de falla posible.
 */
export const OPERACIONES_DE_DOCUMENTO_VALIDAS = [
  "seccion.campo",
  "seccion.texto",
  "seccion.item.agregar",
  "seccion.item.borrar",
  "seccion.item.mover",
  "seccion.vaciar",
  "seccion.crear",
  "seccion.borrar",
  "seccion.ocultar",
  "seccion.mostrar",
  "seccion.mover",
  "seccion.renombrar",
  "seccion.rotular",
] as const;

export type OpDeDocumento = (typeof OPERACIONES_DE_DOCUMENTO_VALIDAS)[number];

/**
 * ⛔ LA LISTA Y LA UNIÓN SON DOS DECLARACIONES DE LO MISMO, y las dos se mantienen a mano. Esta
 * comprobación hace que divergir sea un error de COMPILACIÓN y no un descubrimiento en
 * producción: una operación en la unión que falte en la lista se rechaza al llegar aunque el
 * ejecutor sepa hacerla; una en la lista que no esté en la unión pasa el vocabulario y revienta el
 * switch. Copiado del molde del cronograma, que ya pagó ese error.
 */
type OpDeLaUnion = OperacionDeDocumento["op"];
const _COBERTURA: Record<OpDeLaUnion, true> = Object.fromEntries(
  OPERACIONES_DE_DOCUMENTO_VALIDAS.map((o) => [o, true]),
) as Record<OpDeDocumento, true>;
void _COBERTURA;

export function esOperacionDeDocumento(v: unknown): v is OperacionDeDocumento {
  const op = (v as { op?: unknown })?.op;
  return typeof op === "string" && (OPERACIONES_DE_DOCUMENTO_VALIDAS as readonly string[]).includes(op);
}

/**
 * ⭐ ¿ESTA OPERACIÓN ESTÁ COMPLETA? — el chequeo que `esOperacionDeDocumento` no hace.
 *
 * Aquella función solo mira el NOMBRE (`op`), y así tiene que quedarse: es reconocimiento, y su
 * test lo congela. Pero la herramienta del modelo declara `required: ["op"]`, así que un
 * `{op:"seccion.item.borrar"}` pelado —sin sección, sin lista, sin posición— es una entrada
 * válida para Anthropic. Con solo el reconocimiento, ese objeto entraba al acuerdo, SE PERSISTÍA
 * en el hilo y se pintaba en la cajita como un cambio que la persona podía aprobar.
 *
 * ⛔ **NO exige `ancla`.** El ancla la calcula la app justo antes de acordar (ver
 * `prepararOperacionesDeDocumento`); exigirla acá rechazaría todo lo que el modelo emite bien.
 */
export function validarOperacionDeDocumento(
  v: unknown,
): { ok: true; operacion: OperacionDeDocumento } | { ok: false; motivo: string } {
  const o = v as Record<string, unknown> | null;
  const op = o?.op;
  if (typeof op !== "string") return { ok: false, motivo: "llegó un cambio sin nombre de operación" };
  if (!(OPERACIONES_DE_DOCUMENTO_VALIDAS as readonly string[]).includes(op)) {
    return { ok: false, motivo: `«${op}» no es una operación de documento` };
  }

  const texto = (k: string) => (typeof o?.[k] === "string" && (o[k] as string).trim() ? null : k);
  /** ⚠ El texto de un campo SÍ puede ir vacío a propósito (borrar una bajada); solo tiene que estar. */
  const presente = (k: string) => (typeof o?.[k] === "string" ? null : k);
  const entero = (k: string) => (Number.isInteger(o?.[k]) ? null : k);

  /**
   * ⭐ La coordenada o la cita, nunca ninguna de las dos.
   *
   * Una operación puede decir DÓNDE por índice (`campo`, `lista`+`posicion`) o por CONTENIDO
   * (`cita`). Exigir la coordenada rechazaría todo lo que el modelo emite bien desde que existe
   * la cita; no exigir nada dejaría entrar un `{op:"seccion.campo", valor:"…"}` pelado, que se
   * persistiría en el hilo y se pintaría en la cajita como algo aprobable.
   */
  const coordenada = (etiqueta: string, hayCoordenada: boolean) =>
    hayCoordenada || (typeof o?.cita === "string" && (o.cita as string).trim()) ? null : etiqueta;

  const falta: (string | null)[] =
    op === "seccion.texto"
      ? /* El cuerpo entero de la sección, y puede quedar vacío a propósito (borrar el texto). */
        [texto("key"), presente("valor")]
    : op === "seccion.campo"
      ? [texto("key"), coordenada("campo/cita", texto("campo") === null), presente("valor")]
    : op === "seccion.item.agregar"
      ? [
          texto("key"),
          texto("lista"),
          /* Una de las dos formas, nunca ninguna: el ítem sería un objeto vacío. */
          typeof o?.valor === "string" || (o?.valores && typeof o.valores === "object")
            ? null
            : "valor/valores",
        ]
    : op === "seccion.item.borrar"
      ? [texto("key"), coordenada("lista/posicion/cita", texto("lista") === null && entero("posicion") === null)]
    : op === "seccion.item.mover"
      ? [
          texto("key"),
          coordenada("lista/posicion/cita", texto("lista") === null && entero("posicion") === null),
          entero("a"),
        ]
    : op === "seccion.crear" ? [texto("tipo"), texto("titulo")]
    : op === "seccion.mover" ? [texto("key"), entero("posicion")]
    : op === "seccion.renombrar" ? [texto("key"), texto("titulo")]
    /* `rotulo` se pide PRESENTE, no con contenido: vaciarlo es la forma de sacar la línea. */
    : op === "seccion.rotular" ? [texto("key"), presente("rotulo")]
    : /* vaciar · borrar · ocultar · mostrar */ [texto("key")];

  const faltantes = falta.filter((f): f is string => f !== null);
  if (faltantes.length) {
    return { ok: false, motivo: `a «${op}» le falta ${faltantes.join(", ")}` };
  }
  return { ok: true, operacion: v as OperacionDeDocumento };
}

// ── Lo que el ejecutor necesita saber ─────────────────────────────────────────────────────────

/** Una sección del documento, como la ve el ejecutor. */
export interface SeccionActual {
  /** `CanvasSection.id` — lo que consumen los verbos del editor. */
  id: string;
  key: string;
  /** Lo que se lee en pantalla (`titleOverride` si lo hay, si no el rótulo de la def). */
  label: string;
  /** El `data` del bloque CARD. */
  data: unknown;
  /** El schema DEL CHAT (`schemaParaElChat`). Es contra esto que se resuelven las rutas. */
  schema: unknown;
  /**
   * ⭐ El schema DEL AGENTE — lo que él escribiría desde cero. Solo lo usa `seccion.vaciar`.
   *
   * ⛔ Y la distinción no es teórica: estuvo ROTA en producción. Vaciar usaba el schema del chat,
   * que desde el 2026-08-22 es MÁS grande en las secciones curadas (equipo, horarios, canales del
   * kickoff declaran `schemaDelChat` sobre un `schema: {}`). Con eso, la guarda que protegía a las
   * secciones sin campos dejó de disparar y **vaciar «El equipo del proyecto» borraba al equipo
   * que armó el CSE a mano**.
   *
   * Vaciar significa «devolvé la sección a lo que el agente escribiría desde cero». Todo lo que el
   * chat alcanza POR ENCIMA de eso es curaduría, y la curaduría se preserva. Con esta separación,
   * abrir `schemaDelChat` en cualquier sección deja de arrastrar un riesgo de borrado — que es lo
   * que lo vuelve seguro de crecer.
   */
  schemaDelAgente?: unknown;
  oculta: boolean;
  /** `true` si la creó una persona (`custom:*`): son las únicas que se pueden borrar. */
  esCreada: boolean;
  /** `false` en las secciones estructurales (portada, cierre): no se mueven. */
  movible: boolean;
  /**
   * Si el chat la puede ocultar. Ausente = lo mismo que `movible` (el comportamiento de siempre).
   * Existe desde el 2026-10-02: la Planificación deja ocultar su portada y su aprobación, que siguen
   * teniendo lugar fijo. Sale de la def igual que el ojo del editor (`noHide`), así el chat y la
   * pantalla no discuten.
   */
  ocultable?: boolean;
  /**
   * ⭐ El `ref` con el que esta sección se está creando EN ESTE MISMO LOTE — o sea, todavía no
   * tiene id en la base. Las escrituras que la nombren viajan con el `ref` y el navegador las
   * resuelve al id real después de crearla.
   */
  nacePorRef?: string;
  /**
   * Cómo se llama cada lista EN PANTALLA, por su key. Solo para las líneas que lee la persona.
   *
   * ⚠ Sin esto, las dos columnas del cuadro «Del hoy al nuevo sistema» se anuncian como `hoy` y
   * `conSistema` — nombres de programador para el cuadro que dice «HOY» y «CON EL SISTEMA».
   */
  rotulosDeListas?: Record<string, string>;
  /** Ídem para los CAMPOS: «el detalle» en vez de «detail». */
  rotulosDeCampos?: Record<string, string>;
  /**
   * `true` si el RÓTULO CHICO de arriba lo pinta el encabezado del motor — o sea, si escribir la
   * columna `eyebrowOverride` se va a ver.
   *
   * ⛔ Las secciones que traen su propio encabezado (portadas, cierres) lo ignoran: ahí la
   * operación se rechaza en vez de escribir donde nadie lee.
   */
  rotulable?: boolean;
  /** `false` donde el título de la sección NO se persiste (Roles: su lista es fija). */
  renombrable?: boolean;
  /**
   * ⭐ Listas que se pueden CORREGIR pero no AGRANDAR desde el chat.
   *
   * El caso que la trae son los indicadores CONFIRMADOS de la Entrega: son números que el cliente
   * dijo, y lo que los hace confiables es que alguien miró la cita antes de aceptarlos. Corregir un
   * nombre mal transcripto es transcripción; fabricar una atribución que nadie dijo es exactamente
   * lo que la doctrina «el agente propone, el CSE confirma» impide. Borrar y mover quedan abiertos:
   * no inventan nada.
   */
  listasSoloEdicion?: readonly string[];
  /**
   * ⭐ En qué FORMATO está escrita la sección hoy: `"estructurado"` (campos y listas) o `"prosa"`
   * (el texto corrido de los documentos anteriores al motor). Lo calcula `formatoDeSeccion`, la
   * MISMA función con la que el motor decide qué pintar.
   *
   * ⛔ Escribir un campo sobre una sección en prosa **crea el bloque CARD y el texto desaparece de
   * la pantalla para siempre**: el motor deja de armar el markdown viejo en cuanto hay CARD. Elías
   * lo vio el 2026-08-23 — pidió «títulos más grandes y resumí el texto» y el chat convirtió la
   * sección en tarjetas. Su regla: *el formato en el que está la sección MANDA, salvo que la
   * persona pida otro con esas palabras* — y esa excepción viaja en `convertir`.
   *
   * Ausente = `"estructurado"`: es el caso de las secciones sintéticas de los tests y el de Roles,
   * cuyo contenido no vive en bloques.
   */
  formato?: FormatoDeSeccion;
  /**
   * Los bloques de TEXTO de la sección — su cuerpo cuando está escrita en prosa. Solo lo usa
   * `seccion.texto`, que es la única operación que escribe ahí.
   *
   * ⚠ Vacío o ausente en toda sección estructurada: su cuerpo vive en el bloque CARD.
   */
  bloquesDeTexto?: readonly { id: string; contenido: string }[];
  /**
   * ⛔ HASTA CUÁNTOS CARACTERES DEL CUERPO VIO EL MODELO EN ESTE TURNO.
   *
   * Lo pone el SERVIDOR, que es el único que sabe con qué tope renderizó cada sección: el prefijo
   * recorta, y el bloque del 💬 la manda entera. `undefined` = sin límite conocido, y ahí no se
   * rechaza nada — es el caso del navegador, que aplica un acuerdo que el servidor ya validó y que
   * además tiene el texto completo en la mano.
   *
   * ⚠ La asimetría entre los dos armadores es deliberada, y es la única de esta clase: el resto de
   * los campos se calculan igual de los dos lados A PROPÓSITO. Éste no describe el documento —
   * describe lo que se le mostró a un modelo en un turno—, así que el navegador no puede saberlo
   * y no debe inventarlo.
   */
  topeDeLecturaChars?: number;
  /** El rótulo efectivo de hoy, para el ancla y para la línea que lee la persona. */
  rotulo?: string;
}

/**
 * ⭐ Termina un ítem que el chat no puede escribir entero, o explica por qué no se puede.
 *
 * Algunas listas llevan identificadores que el modelo no puede saber: el `teamMemberId` de una
 * persona del directorio, el `id` que el motor le exige a una franja. El esquema del chat no los
 * declara —declararlos sería invitar al modelo a inventarlos— así que los pone la app, acá, con la
 * operación ya validada. Un nombre que no resuelve se RECHAZA con la lista de opciones: elegir «el
 * más parecido» produce un documento con la persona equivocada.
 */
export type CompletadorDeItem = (
  lista: string,
  item: Record<string, unknown>,
  dataActual: unknown,
) => { ok: Record<string, unknown> } | { error: string };

/** Qué sabe hacer ESTE documento. Ver el porqué en `puedeOcultar`. */
export interface CapacidadesDelDocumento {
  /**
   * ⚠ Ocultar tiene TRES puertas en el motor y una de ellas —la del kickoff— vive en otra columna,
   * indexada por id de sección y en estado provisional hasta «Subir al cliente». Un ejecutor que
   * asumiera una sola puerta escribiría, en el kickoff, en la que nadie lee: el CSE oculta por
   * chat, el hilo dice «aplicado», y el cliente la sigue viendo.
   */
  puedeOcultar: boolean;
  /** Si el documento acepta secciones creadas por una persona. */
  puedeCrear: boolean;
}

/** Una escritura del plan. Cada una mapea 1:1 a un verbo que el editor YA tiene. */
export type EscrituraDeDocumento =
  /**
   * ⚠ `sectionId` O `ref`, exactamente uno. Una sección que nace en este mismo lote todavía no
   * tiene id: viaja por su `ref` y el navegador lo resuelve al id real después de crearla.
   */
  | { tipo: "data"; sectionId?: string; ref?: string; data: unknown }
  /** El cuerpo en PROSA de una sección: se escribe sobre su bloque TEXT, no sobre el CARD. */
  | { tipo: "texto"; sectionId: string; blockId: string; contenido: string }
  | { tipo: "oculta"; sectionId: string; oculta: boolean }
  | { tipo: "titulo"; sectionId: string; titulo: string }
  | { tipo: "rotulo"; sectionId: string; rotulo: string }
  | { tipo: "orden"; entradas: ({ sectionId: string } | { ref: string })[] }
  | { tipo: "crear"; tipoDeSeccion: string; titulo: string; ref?: string }
  | { tipo: "borrar"; sectionId: string };

export interface OperacionRechazada {
  operacion: OperacionDeDocumento;
  motivo: string;
}

export interface ResultadoDeDocumento {
  /** Las llamadas a hacer, en orden. */
  plan: EscrituraDeDocumento[];
  /** Lo que el sistema hizo además de lo pedido. */
  avisos: string[];
  /** ⛔ Lo que NO se pudo hacer, y por qué. Nunca se ignora en silencio. */
  rechazadas: OperacionRechazada[];
}

// ── La ruta ───────────────────────────────────────────────────────────────────────────────────

const MAX_SEGMENTOS = 6;

/** Largo del ancla. Suficiente para identificar un ítem, corto para que quepa en el acuerdo. */
export const LARGO_DEL_ANCLA = 24;

export const recortarAncla = (v: string): string => v.trim().slice(0, LARGO_DEL_ANCLA);

type NodoDeSchema = { type?: string; properties?: Record<string, unknown>; items?: unknown };

interface RutaResuelta {
  /** El objeto o array que CONTIENE el valor final. */
  contenedor: Record<string, unknown> | unknown[];
  /** La clave o el índice dentro del contenedor. */
  clave: string | number;
  /** El ítem indexado más profundo que atravesó la ruta, para el ancla. */
  itemMasProfundo: unknown;
  /** El schema de ESE ítem — sin él, la identidad sale del primer string crudo (un UUID). */
  schemaDelItemMasProfundo?: unknown;
}

/**
 * Camina la ruta contra el SCHEMA y la DATA a la vez, sobre una COPIA.
 *
 * ⚠ Sobre una copia y no sobre el original: el llamador acumula operaciones y necesita que cada
 * una vea el resultado de la anterior sin haber mutado nada que después se descarte.
 */
function resolverRuta(
  schema: unknown,
  raiz: Record<string, unknown>,
  ruta: string,
): { ok: true; r: RutaResuelta } | { ok: false; motivo: string } {
  const segmentos = ruta.split(".").map((s) => s.trim()).filter(Boolean);
  if (segmentos.length === 0) return { ok: false, motivo: "la ruta está vacía" };
  if (segmentos.length > MAX_SEGMENTOS) {
    return { ok: false, motivo: `«${ruta}» es demasiado profunda` };
  }

  let nodoSchema = schema as NodoDeSchema;
  let contenedor: Record<string, unknown> | unknown[] = raiz;
  let itemMasProfundo: unknown = undefined;
  let schemaDelItemMasProfundo: unknown = undefined;

  for (let i = 0; i < segmentos.length; i++) {
    const seg = segmentos[i];
    const ultimo = i === segmentos.length - 1;

    if (nodoSchema?.type === "object") {
      const sub = (nodoSchema.properties ?? {})[seg] as NodoDeSchema | undefined;
      if (!sub) return { ok: false, motivo: `«${seg}» no es un campo de esa sección` };
      if (ultimo) {
        if (sub.type !== "string") {
          return {
            ok: false,
            motivo:
              sub.type === "array"
                ? `«${seg}» es una lista: se toca con las operaciones de ítem, no como texto`
                : `«${seg}» no es un texto`,
          };
        }
        return { ok: true, r: { contenedor, clave: seg, itemMasProfundo, schemaDelItemMasProfundo } };
      }
      const actual = (contenedor as Record<string, unknown>)[seg];
      if (actual === undefined || actual === null) {
        return { ok: false, motivo: `«${seg}» todavía no tiene contenido` };
      }
      contenedor = actual as Record<string, unknown> | unknown[];
      nodoSchema = sub;
      continue;
    }

    if (nodoSchema?.type === "array") {
      const idx = Number(seg);
      if (!Number.isInteger(idx) || idx < 0) {
        return { ok: false, motivo: `«${seg}» no es una posición de la lista` };
      }
      const arr = contenedor as unknown[];
      if (!Array.isArray(arr) || idx >= arr.length) {
        return {
          ok: false,
          motivo: `esa lista tiene ${Array.isArray(arr) ? arr.length : 0} ítems y se pidió el ${idx + 1}`,
        };
      }
      const sub = nodoSchema.items as NodoDeSchema | undefined;
      if (!sub) return { ok: false, motivo: "esa lista no declara qué contiene" };
      itemMasProfundo = arr[idx];
      schemaDelItemMasProfundo = sub;
      if (ultimo) {
        if (sub.type !== "string") return { ok: false, motivo: `el ítem ${idx + 1} no es un texto` };
        return { ok: true, r: { contenedor: arr, clave: idx, itemMasProfundo, schemaDelItemMasProfundo } };
      }
      contenedor = arr[idx] as Record<string, unknown> | unknown[];
      nodoSchema = sub;
      continue;
    }

    return { ok: false, motivo: `«${seg}» no existe en esa sección` };
  }

  return { ok: false, motivo: `«${ruta}» no llega a ningún campo` };
}

/**
 * El ancla de una ruta: cómo se llamaba el ítem que nombra, cuando se acordó.
 *
 * Devuelve `null` si la ruta no atraviesa ninguna lista — ahí no hace falta, porque nombrar un
 * campo de primer nivel no depende de que nadie haya reordenado nada.
 */
export function anclaDeRuta(schema: unknown, data: unknown, ruta: string): string | null {
  const raiz = (data && typeof data === "object" ? data : {}) as Record<string, unknown>;
  const res = resolverRuta(schema, raiz, ruta);
  if (!res.ok) return null;
  return identidadDeItem(res.r.itemMasProfundo, false, res.r.schemaDelItemMasProfundo);
}

/**
 * Cómo se llama un ítem: el primer campo de texto CON CONTENIDO.
 *
 * ⚠ No «el primero del schema»: un ítem cuyo primer campo esté vacío daría un ancla vacía, o sea
 * ninguna protección justo donde parece haberla.
 */
function identidadDeItem(
  item: unknown,
  /**
   * `true` = devuelve el texto ENTERO, sin recortar al largo del ancla.
   *
   * ⚠ Existe para la LÍNEA que lee una persona. Recortar a 24 es lo correcto para el ancla —es
   * una llave de integridad— y es exactamente lo que no sirve para decidir: en pantalla se leyó
   * «Se quita «Aircall no sincroniza co»», cortado a mitad de palabra.
   */
  completo = false,
  /**
   * ⭐ El schema de los ÍTEMS de esa lista, cuando se lo puede resolver.
   *
   * ── POR QUÉ HACE FALTA ──────────────────────────────────────────────────────────────────────
   * Sin él se recorre `Object.values` de la data CRUDA, y en las secciones curadas del kickoff la
   * primera key es el IDENTIFICADOR: una franja es `{id, label}` y una persona del equipo es
   * `{teamMemberId, name, role, photoUrl}`. Resultado en pantalla, el 2026-08-23:
   *   «En «Sesiones y horarios», en «58dc6158-dfee-4ce8-a442-», label pasa a: «Martes 11:00 pm»»
   * — 24 caracteres de un UUID, que es justo el largo del ancla.
   *
   * ⛔ Y la ironía es que el `schemaDelChat` de esas secciones ESCONDE el `id` a propósito (el
   * modelo no puede inventarlo). O sea que una mitad decía «esta lista es `{label}`» y la otra
   * leía el objeto entero. Consultar el schema hace que las dos digan lo mismo.
   *
   * ⚠ Sin schema —secciones `custom:*`, `ctxDriven`— cae al recorrido de siempre: ahí no hay forma
   * declarada, y adivinar sería peor que el comportamiento conocido.
   */
  schemaDeItems?: unknown,
): string | null {
  const dar = (v: string) => (completo ? v.trim() : recortarAncla(v));
  if (item === undefined || item === null) return null;
  if (typeof item === "string") return item.trim() ? dar(item) : null;
  if (typeof item !== "object") return null;

  const obj = item as Record<string, unknown>;
  const props = (schemaDeItems as NodoDeSchema | undefined)?.properties;
  /* Con schema: SUS keys, en SU orden — el orden del schema es el orden en que una persona lee la
     tarjeta, y es donde `label`/`name` van adelante. */
  const claves = props ? Object.keys(props) : Object.keys(obj);
  for (const k of claves) {
    const v = obj[k];
    if (typeof v === "string" && v.trim()) return dar(v);
  }
  return null;
}

/**
 * El ancla de un ÍTEM de una lista, por su posición.
 *
 * ⚠ Va aparte de `anclaDeRuta` porque una ruta que termina en un ítem no termina en un texto, y
 * el resolver de rutas exige que el final sea un campo de texto — con razón: una ruta que
 * apuntara a un objeto entero permitiría escribirlo de una, que es el contrato que este módulo
 * vino a romper.
 */
export function anclaDeItem(
  data: unknown,
  lista: string,
  posicion: number,
  /** El schema de la SECCIÓN. De acá sale el de los ítems, que es lo que ordena la identidad. */
  schema?: unknown,
): string | null {
  const arr = listaEnLaData(data, lista);
  if (!Array.isArray(arr) || posicion < 0 || posicion >= arr.length) return null;
  return identidadDeItem(arr[posicion], false, schemaDeItemsDe(schema, lista));
}

/**
 * ⭐ UNA LISTA SE NOMBRA POR SU RUTA: `items` o, si vive adentro de un ítem, `items.0.hacemos`.
 *
 * Hasta el 2026-11-30 solo existían las de primer nivel (`data[lista]`). En la propuesta de Líneas
 * Hospitalarias, Elías le pidió al chat «rellena esta sección con la info» sobre «Casos de uso
 * incluidos», donde cada caso trae sus listas «Qué hacemos» y «Qué logras»: el chat emitió
 * `items.0.hacemos`, que es la ruta correcta, y los 18 cambios volvieron con «no es una lista de
 * esa sección». La firma ya le mostraba esas listas; el ejecutor no sabía llegar a ellas.
 *
 * El camino alterna campo de objeto y posición de lista, como `resolverRuta`, y termina en un
 * campo que el esquema declara como lista. Una posición intermedia tiene que existir HOY: no se
 * crean ítems de rebote.
 */
export function nodoDeLista(schema: unknown, lista: string | undefined): NodoDeSchema | undefined {
  if (!lista?.trim()) return undefined;
  const segmentos = lista.split(".").map((s) => s.trim());
  if (segmentos.some((s) => !s) || segmentos.length > MAX_SEGMENTOS) return undefined;
  let nodo = schema as NodoDeSchema | undefined;
  for (const seg of segmentos) {
    if (nodo?.type === "object") nodo = (nodo.properties ?? {})[seg] as NodoDeSchema | undefined;
    else if (nodo?.type === "array" && /^\d+$/.test(seg)) nodo = nodo.items as NodoDeSchema | undefined;
    else return undefined;
  }
  return nodo?.type === "array" ? nodo : undefined;
}

/** Lo que hay en la data en la ruta de una lista (`undefined` si el camino no existe). */
export function listaEnLaData(data: unknown, lista: string | undefined): unknown {
  if (!lista?.trim()) return undefined;
  let actual: unknown = data;
  for (const seg of lista.split(".").map((s) => s.trim())) {
    if (actual === null || typeof actual !== "object") return undefined;
    actual = (actual as Record<string, unknown>)[seg];
  }
  return actual;
}

/**
 * Escribe la lista en su ruta. `false` si el ítem que la contiene no existe: el llamador rechaza.
 * ⚠ Muta `data`: se llama sobre la copia de trabajo del ejecutor, nunca sobre el original.
 */
function ponerListaEnLaData(data: Record<string, unknown>, lista: string, valor: unknown[]): boolean {
  const segmentos = lista.split(".").map((s) => s.trim());
  const ultimo = segmentos.pop()!;
  const padre = segmentos.length ? listaEnLaData(data, segmentos.join(".")) : data;
  if (padre === null || typeof padre !== "object" || Array.isArray(padre)) return false;
  (padre as Record<string, unknown>)[ultimo] = valor;
  return true;
}

/** El schema de los ítems de una lista (de primer nivel o anidada), si la sección lo declara. */
export function schemaDeItemsDe(schema: unknown, lista: string | undefined): unknown {
  return nodoDeLista(schema, lista)?.items;
}

/**
 * ¿Una operación ANTERIOR del mismo lote agregó ítems a la lista madre o le cambió un campo al ítem que
 * contiene esta lista? Entonces el nombre del ítem en el documento de antes no sirve para ubicarlo:
 * «crea un caso arriba y llénale Qué hacemos» apunta al caso NUEVO, y «renombra el caso y llénale…»
 * al mismo caso con otro título. En esos dos se usa la posición tal cual (revisión del 2026-11-30).
 * Un borrado o un movimiento anterior sí corre las posiciones del documento de antes: ahí el ancla manda.
 */
function loteYaTocoElItem(previas: readonly OperacionDeDocumento[], key: string, lista: string): boolean {
  const p = padreDeLista(lista);
  if (!p) return false;
  const limpia = (x: string | undefined) => (x ?? "").split(".").map((y) => y.trim()).join(".");
  return previas.some(
    (o) =>
      "key" in o && o.key === key &&
      ((o.op === "seccion.item.agregar" && limpia(o.lista) === p.madre) ||
        (o.op === "seccion.campo" && limpia(o.campo).startsWith(`${p.madre}.${p.posicion}.`))),
  );
}

/** De `items.0.hacemos`: la lista madre (`items`), la posición del ítem (0) y el campo (`hacemos`). */
function padreDeLista(lista: string | undefined): { madre: string; posicion: number; campo: string } | null {
  const partes = (lista ?? "").split(".").map((x) => x.trim());
  if (partes.length < 3 || !/^\d+$/.test(partes[partes.length - 2])) return null;
  return { madre: partes.slice(0, -2).join("."), posicion: Number(partes[partes.length - 2]), campo: partes[partes.length - 1] };
}

/** Cómo se llama hoy el ítem que contiene una lista anidada (`null` si no es anidada o no está). */
export function anclaDelItemDeLista(schema: unknown, data: unknown, lista: string | undefined, completo = false): string | null {
  const p = padreDeLista(lista);
  if (!p) return null;
  const arr = listaEnLaData(data, p.madre);
  if (!Array.isArray(arr) || p.posicion >= arr.length) return null;
  return identidadDeItem(arr[p.posicion], completo, schemaDeItemsDe(schema, p.madre));
}

/**
 * ⛔ UNA LISTA ANIDADA SE NOMBRA POR LA POSICIÓN DE SU ÍTEM, y esa posición se puede correr.
 *
 * `items.1.hacemos` es «Qué hacemos» del segundo caso HOY. Si el mismo lote borra el primer caso, o
 * alguien reordena los casos entre acordar y aplicar, el `1` pasa a ser OTRO caso, y el texto caía
 * ahí en silencio con el chat diciendo «aplicado» (revisión del 2026-11-30). Por eso la operación
 * lleva `anclaDelItem` —cómo se llamaba el caso cuando se acordó— y acá se BUSCA: si está en la
 * misma posición, la ruta no cambia; si está en otra y es el único con ese nombre, la ruta se corrige;
 * si no está, o hay dos iguales, se rechaza. Mismo criterio que el ancla de los ítems.
 * Sin `anclaDelItem` (una lista de primer nivel, o una operación de antes) la ruta va tal cual.
 */
export function reubicarLista(
  schema: unknown,
  data: unknown,
  lista: string,
  anclaDelItem: string | undefined,
): { ok: true; lista: string } | { ok: false; motivo: string } {
  /* ⛔ La ruta sale NORMALIZADA: con « kpis» (un espacio de más) el candado de `listasSoloEdicion`
     no la reconocía y el resto del código sí, y entraba lo que solo se corrige. */
  lista = lista.split(".").map((x) => x.trim()).join(".");
  const p = padreDeLista(lista);
  if (!p || !anclaDelItem?.trim()) return { ok: true, lista };
  const arr = listaEnLaData(data, p.madre);
  if (!Array.isArray(arr)) return { ok: false, motivo: `«${lista}» está adentro de un ítem que no existe` };
  const esquema = schemaDeItemsDe(schema, p.madre);
  const es = (it: unknown) => identidadDeItem(it, false, esquema) === anclaDelItem;
  if (p.posicion < arr.length && es(arr[p.posicion])) return { ok: true, lista };
  const donde = arr.reduce<number[]>((acc, it, i) => (es(it) ? [...acc, i] : acc), []);
  if (donde.length === 1) return { ok: true, lista: `${p.madre}.${donde[0]}.${p.campo}` };
  return {
    ok: false,
    motivo: `«${anclaDelItem}» ya no está donde estaba: alguien movió o quitó ese ítem, y la lista era suya`,
  };
}

// ── El ejecutor ───────────────────────────────────────────────────────────────────────────────

const clonar = <T,>(v: T): T => structuredClone(v);

/** Lo que sale de preparar un lote de operaciones antes de acordarlo. */
export interface PreparacionDeOperaciones {
  /** Enriquecidas con su ancla y validadas contra el documento real. Son las que se acuerdan. */
  aceptadas: OperacionDeDocumento[];
  /** No pasaron. Van al reintento del modelo y, si insisten, se le dicen a la persona. */
  rechazadas: { operacion: unknown; motivo: string }[];
  /** Índices dentro de `aceptadas` que nombran una sección que este mismo lote va a crear. */
  diferidas: number[];
}

/**
 * Traduce la `cita` de una operación a la coordenada que el ejecutor entiende.
 *
 * Devuelve la operación con `campo` —o `lista`+`posicion`— puestos, la MISMA operación cuando no
 * trae cita, o `null` cuando la cita no resuelve; en ese caso ya dejó el motivo en `rechazadas`,
 * que es lo que vuelve al modelo como resultado de su herramienta para que corrija en la misma
 * llamada.
 *
 * ⚠ **La coordenada manda, la cita verifica.** Si el modelo mandó las dos y no coinciden, se
 * rechaza en vez de elegir una: que dos identificadores del mismo lugar se contradigan significa
 * que uno está mal, y no hay forma de saber cuál. Juntas son más fuertes que cualquiera sola.
 */
function resolverCitaDeOperacion(
  o: OperacionDeDocumento,
  s: SeccionActual,
  rechazadas: { operacion: unknown; motivo: string }[],
): OperacionDeDocumento | null {
  const cita = (o as { cita?: string }).cita?.trim();
  if (!cita) return o;
  if (o.op !== "seccion.campo" && o.op !== "seccion.item.borrar" && o.op !== "seccion.item.mover") {
    return o;
  }

  const r = resolverCita(hojasCitables(s.schema, s.data), cita);
  if (!r.ok) {
    rechazadas.push({ operacion: o, motivo: r.motivo });
    return null;
  }
  const h = r.hoja;

  if (o.op === "seccion.campo") {
    if (o.campo && o.campo !== h.ruta) {
      rechazadas.push({
        operacion: o,
        motivo: `«${cita}» no está en «${o.campo}»: está en «${h.ruta}»`,
      });
      return null;
    }
    return { ...o, campo: h.ruta };
  }

  /* Una hoja de una lista ANIDADA no tiene coordenada de ítem (ver `HojaCitable.lista`). Se dice
     dónde SÍ se toca, en vez de rechazar con «no existe» sobre un texto que sí está. */
  if (h.lista === null) {
    rechazadas.push({
      operacion: o,
      motivo: `«${cita}» no es un ítem de una lista de esa sección: se cambia con \`seccion.campo\``,
    });
    return null;
  }
  if (
    (o.lista && o.lista !== h.lista) ||
    (Number.isInteger(o.posicion) && o.posicion !== h.posicion)
  ) {
    rechazadas.push({
      operacion: o,
      motivo: `«${cita}» está en «${h.lista}», ítem ${(h.posicion ?? 0) + 1} — no donde dice la operación`,
    });
    return null;
  }
  return { ...o, lista: h.lista, posicion: h.posicion ?? 0 };
}

/**
 * ⭐⭐ LO QUE SE ACUERDA YA PASÓ POR EL EDITOR — la pieza que faltaba.
 *
 * ── LOS DOS AGUJEROS QUE ESTO CIERRA, los dos vistos en producción el 2026-08-22 ──────────────
 *
 * 1. ⛔ **EL ANCLA NO LA CALCULABA NADIE.** El encabezado de este archivo promete, desde que se
 *    escribió, que «la calcula la app, nunca el modelo». No era cierto: la herramienta del modelo
 *    ni siquiera declara el campo, y `anclaDeItem` solo se llamaba DENTRO del ejecutor, como
 *    validador. Resultado: `seccion.item.borrar` y `seccion.item.mover` se rechazaban SIEMPRE
 *    —«"undefined" ya no está en esa posición: alguien reordenó la lista», un mensaje que además
 *    mandaba a investigar un reordenamiento que nunca pasó— y la línea de la cajita decía
 *    literalmente «Se quita «undefined»». Borrar o mover un ítem por chat era imposible en los
 *    diez documentos. El test no lo cazaba porque pasaba las anclas a mano.
 *
 * 2. ⛔ **EL ACUERDO PROMETÍA COSAS QUE EL EDITOR IBA A RECHAZAR.** La persona leía cuatro
 *    renglones, marcaba las casillas, apretaba «Aplicar» y recién ahí aparecía «no se pudieron
 *    aplicar 4 de 4». El dry-run mueve ese descubrimiento ANTES del acuerdo: se corre el ejecutor
 *    —que es puro— sobre el documento real y se tira el plan. Lo que no pasa, no se ofrece.
 *
 * ⭐ Y eso es lo que habilita el reintento: los rechazos vuelven al modelo como resultado de su
 * propia herramienta, en la misma llamada, para que corrija los nombres que inventó. Es el loop
 * agéntico, sobre un vocabulario cerrado.
 */
export function prepararOperacionesDeDocumento(
  actuales: readonly SeccionActual[],
  crudas: readonly unknown[],
  capacidades: CapacidadesDelDocumento,
  /** ⚠ Los MISMOS que va a usar el editor: si el dry-run corriera sin ellos, aceptaría un ítem
     que después se rechaza al aplicar — y al revés, rechazaría uno que sí se puede completar. */
  completadores?: Record<string, CompletadorDeItem>,
): PreparacionDeOperaciones {
  const rechazadas: { operacion: unknown; motivo: string }[] = [];
  const validas: OperacionDeDocumento[] = [];

  for (const cruda of crudas) {
    const v = validarOperacionDeDocumento(cruda);
    if (v.ok) validas.push(v.operacion);
    else rechazadas.push({ operacion: cruda, motivo: v.motivo });
  }

  /* Las secciones que este mismo lote crea todavía no existen: sus operaciones de contenido no se
     pueden validar contra data que no está. Se dejan pasar sin dry-run —el ejecutor las resuelve
     en orden— en vez de rechazarlas por un estado que aún no ocurrió. */
  const refsCreadas = new Set(
    validas.flatMap((o) => (o.op === "seccion.crear" && o.ref?.trim() ? [o.ref.trim()] : [])),
  );
  const nombraUnaCreada = (o: OperacionDeDocumento) =>
    "key" in o && typeof o.key === "string" && refsCreadas.has(o.key);

  const porKey = new Map(actuales.map((s) => [s.key, s]));
  const aceptadas: OperacionDeDocumento[] = [];
  const diferidas: number[] = [];

  for (const o of validas) {
    if (nombraUnaCreada(o)) {
      diferidas.push(aceptadas.length);
      aceptadas.push(o);
      continue;
    }
    /* El enriquecimiento: la app pone el ancla leyendo el documento de AHORA. Si no puede
       calcularla —la lista no existe, el ítem no tiene texto— la operación sigue sin ancla y el
       dry-run de abajo la rechaza con el motivo REAL, en vez de con uno inventado. */
    const s = porKey.get((o as { key?: string }).key ?? "");

    /* ⭐ PRIMERO LA CITA, DESPUÉS EL ANCLA — y el orden ES el diseño. La cita resuelve CUÁL; el
       ancla se calcula sobre la coordenada YA resuelta, para proteger que siga siendo ése entre
       acordar y aplicar. Al revés, el ancla se calcularía sobre el índice que el modelo adivinó,
       o sea que confirmaría su propia equivocación. */
    const conCoordenada = s ? resolverCitaDeOperacion(o, s, rechazadas) : o;
    if (conCoordenada === null) continue;
    let c = conCoordenada;

    /* ⛔ EL ANCLA QUE YA VIENE NO SE PISA, y era lo que mataba la protección entera.
       Un pendiente arrastrado de un turno anterior trae el ancla de lo que la persona APROBÓ.
       Recalcularla contra el documento de ahora la reemplaza por «lo que hoy está en ese índice»,
       y entonces el chequeo del ejecutor compara el ancla contra sí misma: siempre pasa. Peor con
       la búsqueda por ancla, que seguiría al ítem equivocado con total convicción.
       La app la calcula cuando FALTA —el modelo no la emite—, no cuando ya está. */
    const yaTieneAncla = typeof (c as { ancla?: string }).ancla === "string" && !!(c as { ancla?: string }).ancla?.trim();
    /* La lista anidada lleva además el nombre del ítem que la contiene (ver `reubicarLista`); con el
       mismo criterio: el que ya viene no se pisa. */
    if (
      s &&
      (c.op === "seccion.item.agregar" || c.op === "seccion.item.borrar" || c.op === "seccion.item.mover") &&
      c.lista &&
      !c.anclaDelItem &&
      !loteYaTocoElItem(aceptadas, c.key, c.lista)
    ) {
      const delItem = anclaDelItemDeLista(s.schema, s.data, c.lista);
      if (delItem !== null) c = { ...c, anclaDelItem: delItem } as OperacionDeDocumento;
    }
    if (yaTieneAncla) {
      aceptadas.push(c);
    } else if (s && (c.op === "seccion.item.borrar" || c.op === "seccion.item.mover") && c.lista) {
      const ancla = anclaDeItem(s.data, c.lista, c.posicion ?? -1, s.schema);
      aceptadas.push(ancla === null ? c : { ...c, ancla });
    } else if (s && c.op === "seccion.campo" && c.campo) {
      const ancla = anclaDeRuta(s.schema, s.data, c.campo);
      aceptadas.push(ancla === null ? c : { ...c, ancla });
    } else {
      aceptadas.push(c);
    }
  }

  /* ⚠ El dry-run corre sobre TODO el lote y en orden, no operación por operación: una que depende
     de otra —crear y llenar, agregar y después mover— tiene que ver el resultado de la anterior,
     igual que al aplicar de verdad. El `plan` se descarta: acá no se escribe nada. */
  const seco = aplicarOperacionesDeDocumento(actuales, aceptadas, capacidades, completadores);
  if (seco.rechazadas.length === 0) return { aceptadas, rechazadas, diferidas };

  const caidas = new Set(seco.rechazadas.map((r) => r.operacion));
  const sobreviven: OperacionDeDocumento[] = [];
  const diferidasFinales: number[] = [];
  aceptadas.forEach((o, i) => {
    /* Una diferida no se juzga por el dry-run: su sección no existía cuando corrió. */
    if (diferidas.includes(i)) {
      diferidasFinales.push(sobreviven.length);
      sobreviven.push(o);
      return;
    }
    if (caidas.has(o)) rechazadas.push({ operacion: o, motivo: motivoDe(seco.rechazadas, o) });
    else sobreviven.push(o);
  });
  return { aceptadas: sobreviven, rechazadas, diferidas: diferidasFinales };
}

const motivoDe = (rs: readonly OperacionRechazada[], o: OperacionDeDocumento) =>
  rs.find((r) => r.operacion === o)?.motivo ?? "el editor la rechazó";

/**
 * Traduce las operaciones a un PLAN de escrituras. ⛔ No escribe: ver el encabezado.
 *
 * Las operaciones se aplican EN ORDEN sobre una copia de trabajo, así que una que dependa de otra
 * —crear una sección y después llenarla— ve el resultado de la anterior.
 */
export function aplicarOperacionesDeDocumento(
  actuales: readonly SeccionActual[],
  operaciones: readonly OperacionDeDocumento[],
  capacidades: CapacidadesDelDocumento,
  /** Por KEY de sección: quién termina el ítem nuevo. Ver `CompletadorDeItem`. */
  completadores?: Record<string, CompletadorDeItem>,
): ResultadoDeDocumento {
  const avisos: string[] = [];
  const rechazadas: OperacionRechazada[] = [];
  const plan: EscrituraDeDocumento[] = [];

  /* Copia de trabajo: el `data` se muta acá y se emite una sola escritura por sección al final, en
     vez de una por operación. Tres cambios sobre la misma sección son un solo guardado. */
  const trabajo = new Map(
    actuales.map((s) => [s.key, { ...s, data: clonar(s.data) as Record<string, unknown> }]),
  );
  const tocadas = new Set<string>();

  /**
   * ⭐ DE QUÉ ÍNDICE ORIGINAL VIENE CADA ÍTEM QUE HOY ESTÁ EN LA LISTA.
   *
   * ── EL FALLO QUE LO TRAE, Y ES EL DE LA CAPTURA DE ELÍAS ──────────────────────────────────
   * El ancla mide 24 caracteres. Con TRES ítems que empiezan igual —«Los tickets de Jira…»— la
   * búsqueda por ancla devuelve tres coincidencias, no sabe cuál es, y caía a `o.posicion`… que
   * está medida sobre la lista ANTES del lote. Si una operación anterior ya borró algo de esa
   * misma lista, ese número apunta a otro ítem — y el chequeo de integridad lo deja pasar,
   * porque el ítem equivocado tiene EL MISMO ancla.
   *
   * Medido: sobre `[A1, C, A2, A3]`, «quitá C y quitá A2» borraba C y **A3**. La línea que la
   * persona aprobó decía A2. Sin rechazo y sin aviso — el modo de falla que este vocabulario
   * existe para impedir, y el mismo síntoma que Elías reportó el 2026-08-23.
   *
   * ⛔ Y NO ALCANZA CON RECHAZAR CUANDO HAY AMBIGÜEDAD: «borrá estos dos» sobre dos ítems que
   * empiezan igual es un pedido legítimo que hoy funciona. Lo que falta no es prudencia: es
   * saber a qué ítem apuntaba el número. Eso se sabe exacto — el ejecutor es quien mueve la
   * lista— llevando la cuenta de los índices originales. `-1` = nació en este mismo lote.
   */
  const origenes = new Map<string, number[]>();
  const indicesDe = (key: string, lista: string, largo: number): number[] => {
    const clave = `${key}::${lista}`;
    let idx = origenes.get(clave);
    if (!idx) {
      idx = Array.from({ length: largo }, (_, i) => i);
      origenes.set(clave, idx);
    }
    return idx;
  };
  let orden = actuales.map((s) => s.key);
  let ordenTocado = false;

  const buscar = (key: string) => trabajo.get(key);
  const rechazar = (operacion: OperacionDeDocumento, motivo: string) =>
    rechazadas.push({ operacion, motivo });

  /**
   * ⭐ EL FORMATO DE LA SECCIÓN MANDA — la regla que Elías pidió el 2026-08-23, textual: *«cada
   * sección debe ser editada en el mismo formato en el que está inicialmente, a no ser que se
   * indique algún otro formato»*.
   *
   * ⛔ Y acá no es una preferencia de estilo: es la ÚNICA operación del vocabulario cuya pérdida
   * es irreversible desde la interfaz. Escribir un campo sobre una sección en prosa crea el bloque
   * CARD, y desde ese momento el motor no vuelve a armar el markdown viejo NUNCA — el texto queda
   * en la base, invisible, sin ningún botón que lo traiga de vuelta. El caso real: «resumí el
   * texto y ponele títulos más grandes» y la sección salió convertida en tarjetas.
   *
   * La excepción viaja en `convertir`, y es del modelo declararla: convertir es un cambio que la
   * persona pide con esas palabras, nunca un efecto secundario de otro pedido.
   */
  const formatoLoImpide = (
    o: OperacionDeDocumento & { convertir?: boolean },
    s: SeccionActual,
  ): boolean => {
    if (s.formato !== "prosa" || o.convertir) return false;
    rechazar(
      o,
      `«${s.label}» está escrita en el formato anterior: un texto corrido, sin campos. Escribir ` +
        `campos la convierte en tarjetas y el texto que hoy se ve deja de verse — y no hay forma ` +
        `de recuperarlo desde el editor. Usa \`seccion.texto\` con el cuerpo entero ya reescrito ` +
        `en \`valor\`; si la persona pidió cambiarle el formato con esas palabras, repite esta ` +
        `operación con \`convertir\`: true`,
    );
    return true;
  };

  for (const o of operaciones) {
    switch (o.op) {
      case "seccion.campo": {
        const s = buscar(o.key);
        if (!s) { rechazar(o, "esa sección ya no está en el documento"); break; }
        if (formatoLoImpide(o, s)) break;
        /* ⛔ Sin ruta no se escribe. La `cita` la resuelve `prepararOperacionesDeDocumento`; si
           una operación llega hasta acá sin `campo`, es que la cita no resolvió — y adivinar el
           campo «más parecido» es exactamente lo que este vocabulario existe para impedir. */
        if (!o.campo?.trim()) {
          rechazar(o, "no se pudo resolver qué campo cambiar: falta `campo` o una `cita` que exista");
          break;
        }
        const res = resolverRuta(s.schema, s.data, o.campo);
        if (!res.ok) { rechazar(o, res.motivo); break; }
        if (o.ancla) {
          const actual = anclaDeRuta(s.schema, s.data, o.campo);
          if (actual !== null && actual !== o.ancla) {
            rechazar(o, `«${o.ancla}» ya no está donde estaba: alguien lo movió o lo cambió`);
            break;
          }
        }
        (res.r.contenedor as Record<string | number, unknown>)[res.r.clave] = o.valor;
        tocadas.add(o.key);
        break;
      }

      case "seccion.item.agregar": {
        const s = buscar(o.key);
        if (!s) { rechazar(o, "esa sección ya no está en el documento"); break; }
        if (formatoLoImpide(o, s)) break;
        const reubicada = reubicarLista(s.schema, s.data, o.lista, o.anclaDelItem);
        if (!reubicada.ok) { rechazar(o, reubicada.motivo); break; }
        const lista = reubicada.lista;
        const nodo = nodoDeLista(s.schema, lista);
        if (!nodo) { rechazar(o, `«${lista}» no es una lista de esa sección`); break; }
        const vivaAntes = listaEnLaData(s.data, lista);
        if (vivaAntes !== undefined && vivaAntes !== null && !Array.isArray(vivaAntes)) {
          rechazar(o, `«${lista}» no es una lista de esa sección`);
          break;
        }
        /* ⛔ Corregir sí, agrandar no — y el motivo dice DÓNDE sí se hace, que es la diferencia
           entre un rechazo útil y uno que deja a la persona sin salida. */
        if (s.listasSoloEdicion?.includes(lista)) {
          rechazar(
            o,
            `«${lista}» se corrige desde acá, pero no se le agregan ítems: los nuevos entran ` +
              `aceptando una propuesta en la sección, con su cita delante`,
          );
          break;
        }
        const items = nodo.items as NodoDeSchema | undefined;
        const arr = (vivaAntes as unknown[] | undefined) ?? [];

        /* ⭐ DOS FORMAS DE LISTA, Y HAY QUE DISTINGUIRLAS.
           Una lista de TEXTOS sueltos (`tags`, `hoy`, `conSistema`, `canales`) no tiene campos con
           nombre: su ítem ES el texto. Mientras el ejecutor asumió que toda lista era de objetos,
           `items.properties` venía vacío y AGREGAR ERA IMPOSIBLE — con `valores` rechazaba
           siempre, y sin él insertaba un objeto vacío que el motor borra al pintar, en silencio.
           Es el fallo que Elías vio el 2026-08-22 sobre la comparación del kickoff. */
        let nuevo: unknown;
        if (items?.type === "string") {
          if (o.valores && Object.keys(o.valores).length) {
            rechazar(o, `«${lista}» es una lista de textos: el texto va en \`valor\``);
            break;
          }
          const texto = (o.valor ?? "").trim();
          if (!texto) { rechazar(o, `«${lista}» lleva un texto, y llegó vacío`); break; }
          nuevo = o.valor;
        } else {
          if (o.valor !== undefined && !o.valores) {
            rechazar(o, `los ítems de «${lista}» llevan campos con nombre: van en \`valores\``);
            break;
          }
          /* Solo entran las propiedades que el schema declara: una key de más se descartaría
             después en silencio, y el CSE habría aprobado una línea que prometía algo que no
             pasó. */
          const permitidas = new Set(Object.keys(items?.properties ?? {}));
          const dados = o.valores ?? {};
          const desconocidas = Object.keys(dados).filter((k) => !permitidas.has(k));
          if (desconocidas.length) {
            rechazar(o, `«${desconocidas[0]}» no es un campo de esa lista`);
            break;
          }
          const armado: Record<string, unknown> = {};
          /* ⛔ EL VACÍO DE CADA CAMPO SALE DE SU PROPIO TIPO, no de la string vacía.
             Un ítem puede tener adentro otra lista —una sesión de Exploración tiene `preguntas`—
             y con `?? ""` esa lista nacía como texto. El render la recorre con `.map` y el
             documento ENTERO deja de pintarse: «"".map is not a function», con la data ya guardada,
             así que recargar no salva y el PDF tampoco. Un ítem incompleto tiene que nacer con la
             FORMA que su renderer espera. */
          /* ⛔ Y UN TEXTO NO ENTRA EN UN CAMPO QUE ES LISTA. Sin este rechazo, «la fila dice A,
             B, C» se guardaba como la string «A · B · C» en un campo que el render recorre como
             lista: la fila salía VACÍA y el chat decía «aplicado». Se rechaza con el camino real,
             que es crear el ítem y después llenar cada casilla por su ruta. */
          for (const k of permitidas) {
            const tipo = (items?.properties ?? {})[k] as NodoDeSchema | undefined;
            if (tipo?.type === "array" && typeof dados[k] === "string") {
              rechazar(o, `«${k}» es una lista adentro del ítem: se llena después, casilla por casilla`);
              nuevo = null;
              break;
            }
            armado[k] = dados[k] ?? vacioDeSchema(tipo);
          }
          if (nuevo === null) break;
          nuevo = armado;
        }

        /* ⚠ El completador va DESPUÉS de validar contra el esquema y ANTES de insertar: recibe un
           ítem ya limpio y le agrega lo que el modelo no podía saber. Su rechazo es el que la
           persona lee («Ana puede ser Ana Pérez o Ana Gómez: dime cuál»), así que viaja por el
           mismo canal que los demás. */
        const completar = completadores?.[o.key];
        if (completar) {
          const r = completar(lista, nuevo as Record<string, unknown>, s.data);
          if ("error" in r) { rechazar(o, r.error); break; }
          nuevo = r.ok;
        }
        const pos = o.posicion === undefined ? arr.length : Math.max(0, Math.min(arr.length, o.posicion));
        const next = arr.slice();
        next.splice(pos, 0, nuevo);
        /* `-1`: nació en este lote, así que ningún `posicion` de una operación posterior lo puede
           nombrar por su índice original — y eso es correcto, porque no tenía. */
        if (!ponerListaEnLaData(s.data, lista, next)) {
          rechazar(o, `«${lista}» está adentro de un ítem que no existe`);
          break;
        }
        indicesDe(o.key, lista, arr.length).splice(pos, 0, -1);
        tocadas.add(o.key);
        break;
      }

      case "seccion.item.borrar":
      case "seccion.item.mover": {
        const s = buscar(o.key);
        if (!s) { rechazar(o, "esa sección ya no está en el documento"); break; }
        if (formatoLoImpide(o, s)) break;
        /* ⛔ Ídem que en `seccion.campo`: sin lista no se toca nada. Sin esta línea, `data[undefined]`
           es `undefined`, el `Array.isArray` de abajo lo caza — pero el motivo diría «"undefined" no
           es una lista», que manda a buscar una lista que nadie nombró. */
        if (!o.lista?.trim()) {
          rechazar(o, "no se pudo resolver qué ítem tocar: falta `lista`+`posicion` o una `cita` que exista");
          break;
        }
        const reubicada = reubicarLista(s.schema, s.data, o.lista, o.anclaDelItem);
        if (!reubicada.ok) { rechazar(o, reubicada.motivo); break; }
        const lista = reubicada.lista;
        const arr = listaEnLaData(s.data, lista) as unknown[] | undefined;
        /* Una lista anidada (`items.0.hacemos`) solo vale si el esquema la declara; la de primer nivel
           sigue como siempre (hay secciones sin esquema, como las personalizadas). */
        const anidadaSinEsquema = lista.includes(".") && !nodoDeLista(s.schema, lista);
        if (!Array.isArray(arr) || anidadaSinEsquema) {
          rechazar(o, `«${lista}» no es una lista de esa sección`);
          break;
        }
        /* ⚠ `Number.isInteger` primero: sin él, un `posicion` ausente atravesaba las dos
           comparaciones (`undefined < 0` y `undefined >= n` son ambas `false`) y llegaba al
           `splice`, que borra el ítem 0. Hoy lo frenaba el ancla; el día que el ancla se calcule
           bien, esto sería un borrado silencioso del primer ítem. */
        /**
         * ⭐⭐ EL LOTE SE CORRÍA EL PISO A SÍ MISMO, y es el fallo que Elías vio en pantalla.
         *
         * «Borra las últimas 2 opciones a cada card» sobre dos listas de seis: el modelo emite
         * cuatro borrados con las posiciones 4 y 5 de cada lista, calculadas contra el documento
         * ENTERO. Pero el dry-run corre el lote en orden sobre una copia que se va encogiendo: el
         * borrado de la 4 deja la lista en cinco, y el de la 5 choca contra un rango que dejó de
         * existir. Resultado: «No registré 2 de los cambios: esa lista tiene 5 ítems y se pidió el
         * 6» — un mensaje que describe un documento que nunca existió, sobre uno que en pantalla
         * tiene seis.
         *
         * ⚠ Y era INTERMITENTE por construcción: emitidas al revés (5 y después 4) las cuatro
         * entran. Nada en la herramienta ni en el prompt obliga a un orden.
         *
         * ⛔ Y el camino que el prompt RECOMIENDA cae en el mismo pozo: `resolverCitaDeOperacion`
         * traduce la cita a una posición absoluta ANTES del dry-run. No es que el modelo cuente
         * mal — es que la coordenada se congela antes del lote y se juzga después.
         *
         * El arreglo: cuando la operación trae ancla, la posición se BUSCA en el array vigente.
         * ⛔ Solo si el ancla aparece UNA vez. Con dos ítems que empiezan igual, elegir el primero
         * sería escribir en el equivocado en silencio — el mismo criterio que la cita, donde la
         * ambigüedad es rechazo y nunca «el más parecido».
         */
        const itemsDeLaLista = schemaDeItemsDe(s.schema, lista);
        /* ⛔ MIGRACIÓN, con fecha: el ancla viaja PERSISTIDA dentro de cada acuerdo del hilo.
           Un pendiente acordado antes del 2026-08-23 lleva la identidad vieja —«58dc6158-…», el
           primer string crudo— y la nueva devuelve «Martes 11:00». Sin aceptar las dos, todos los
           hilos abiertos se caerían con «alguien reordenó la lista» sobre listas que nadie tocó.
           Se puede quitar cuando no queden acuerdos vivos de antes de esa fecha. */
        const esteItemEs = (it: unknown) =>
          identidadDeItem(it, false, itemsDeLaLista) === o.ancla || identidadDeItem(it) === o.ancla;
        const coincidencias = o.ancla
          ? arr.reduce<number[]>((acc, it, i) => (esteItemEs(it) ? [...acc, i] : acc), [])
          : [];
        /* ⭐ La búsqueda manda cuando es INEQUÍVOCA; si no, el número se traduce por su índice de
           origen. Sobre una lista que este lote no tocó, la traducción es la identidad — o sea que
           el camino de siempre no cambia en nada. Ver `origenes`. */
        const idxOrigen = indicesDe(o.key, lista, arr.length);
        const pos =
          coincidencias.length === 1
            ? coincidencias[0]
            : typeof o.posicion === "number"
              ? idxOrigen.indexOf(o.posicion)
              : undefined;
        /* ⛔ El ítem que este número nombraba ya lo quitó otra operación del mismo lote. Decirlo es
           lo único honesto: aplicarlo sobre el que ocupó su lugar es borrar lo que nadie aprobó. */
        if (pos === -1) {
          rechazar(o, `ese ítem ya lo quitó otro cambio de este mismo pedido`);
          break;
        }
        if (typeof pos !== "number" || !Number.isInteger(pos) || pos < 0 || pos >= arr.length) {
          rechazar(o, `esa lista tiene ${arr.length} ítems y se pidió el ${(pos ?? 0) + 1}`);
          break;
        }
        /* ⛔ Acá el ancla es OBLIGATORIA y el chequeo NO es condicional: si no se puede
           determinar cómo se llama el ítem que está en esa posición, no se toca. Volverlo
           condicional —«si hay ancla y no coincide»— es la edición que parece natural y apaga la
           protección para toda operación que la app olvidó anclar. */
        const actual = anclaDeItem(s.data, lista, pos, s.schema);
        if (actual !== o.ancla && anclaDeItem(s.data, lista, pos) !== o.ancla) {
          rechazar(o, `«${o.ancla}» ya no está en esa posición: alguien reordenó la lista`);
          break;
        }
        const next = arr.slice();
        if (o.op === "seccion.item.borrar") {
          next.splice(pos, 1);
          idxOrigen.splice(pos, 1);
        } else {
          const destino = Math.max(0, Math.min(next.length - 1, o.a));
          const [item] = next.splice(pos, 1);
          next.splice(destino, 0, item);
          /* La misma tijera sobre los orígenes: mover reordena, no crea ni borra. */
          const [orig] = idxOrigen.splice(pos, 1);
          idxOrigen.splice(destino, 0, orig);
        }
        ponerListaEnLaData(s.data, lista, next);
        tocadas.add(o.key);
        break;
      }

      case "seccion.texto": {
        const s = buscar(o.key);
        if (!s) { rechazar(o, "esa sección ya no está en el documento"); break; }
        /* ⛔ Solo donde el cuerpo ES el texto. Sobre una sección de campos, escribir el bloque
           TEXT no se vería: el motor pinta la data tipada y el markdown queda debajo, invisible —
           el chat diría «aplicado» sobre algo que nadie va a leer. */
        if (s.formato !== "prosa") {
          rechazar(
            o,
            `«${s.label}» está escrita en CAMPOS, no en texto corrido: se edita con ` +
              `\`seccion.campo\` sobre los campos que declara su firma`,
          );
          break;
        }
        const bloques = (s.bloquesDeTexto ?? []).filter((b) => b.contenido.trim());
        if (bloques.length === 0) {
          rechazar(o, "esa sección no tiene un bloque de texto donde escribir");
          break;
        }
        /**
         * ⛔ NO SE REESCRIBE ENTERO UN TEXTO QUE EL MODELO NO PUDO LEER ENTERO.
         *
         * El cuerpo se le muestra recortado al tope del prefijo. Reescribir «todo el texto» desde
         * esa copia BORRA lo que venía después del corte, y falla de la peor manera: sin error,
         * sin aviso, y con la verificación al releer en VERDE —compara el texto nuevo contra sí
         * mismo—. El aviso del recorte se lo pide al modelo; esto lo hace cumplir.
         *
         * La salida no es un callejón: tocar el 💬 de la sección la manda entera, y ahí el tope
         * sube y esta puerta se abre sola. El motivo la nombra.
         */
        const cuerpoVivo = bloques.map((b) => b.contenido).join(SEPARADOR_DE_BLOQUES).trim();
        if (cuerpoQuedaRecortado(cuerpoVivo, s.topeDeLecturaChars ?? Infinity)) {
          rechazar(
            o,
            `el texto de «${s.label}» es más largo de lo que se te mostró: reescribirlo entero ` +
              `borraría lo que no viste. Pide esa sección completa tocando su 💬 y vuelve a intentarlo`,
          );
          break;
        }
        /**
         * ⭐ VARIOS BLOQUES SON UN SOLO CUERPO, y rechazarlos estuvo mal.
         *
         * La primera versión de esta operación rechazaba con más de un bloque, «porque escribir el
         * primero perdería los demás». Elías se topó con eso el 2026-08-23 sobre una sección de
         * texto puro —«debería ser lo más sencillo»— y tenía razón: el motor UNE todos los bloques
         * con una línea en blanco y los pinta como UN texto (`landingRowData`). En pantalla hay un
         * cuerpo, no dos. La persona lee uno y aprueba uno.
         *
         * ⛔ Y el razonamiento viejo confundía dos cosas distintas: perder contenido que NO se ve
         * (grave) con REEMPLAZAR contenido que sí se ve, que es exactamente lo que la operación
         * dice hacer y lo que la línea del acuerdo declara.
         *
         * El cuerpo nuevo va al primer bloque y los demás quedan en blanco — el motor descarta los
         * vacíos al pintar. Se vacían en vez de borrarse: una fila vacía es reversible con el
         * deshacer del editor, una fila borrada no.
         */
        plan.push({ tipo: "texto", sectionId: s.id, blockId: bloques[0].id, contenido: o.valor });
        for (const b of bloques.slice(1)) {
          plan.push({ tipo: "texto", sectionId: s.id, blockId: b.id, contenido: "" });
        }
        break;
      }

      case "seccion.vaciar": {
        const s = buscar(o.key);
        if (!s) { rechazar(o, "esa sección ya no está en el documento"); break; }
        /**
         * ⛔ VACIAR UNA SECCIÓN EN PROSA NO ES ESCRIBIR UN `empty`: ES BORRAR SU TEXTO.
         *
         * El camino de abajo escribe la data vacía, y eso CREA el bloque CARD — con lo cual el
         * motor deja de armar el markdown viejo y **el texto desaparece para siempre**. Es la misma
         * pérdida irreversible que `formatoLoImpide` cierra para `seccion.campo`, por la puerta que
         * quedaba abierta: «limpiá esta sección» la habría destruido en vez de vaciarla.
         *
         * Vaciar significa «dejala sin contenido», y en una sección de texto el contenido ES el
         * texto. Se blanquean sus bloques, que es lo que la línea del acuerdo promete.
         */
        if (s.formato === "prosa") {
          const bloques = (s.bloquesDeTexto ?? []).filter((b) => b.contenido.trim());
          if (bloques.length === 0) {
            rechazar(o, "esa sección ya está vacía");
            break;
          }
          for (const b of bloques) {
            plan.push({ tipo: "texto", sectionId: s.id, blockId: b.id, contenido: "" });
          }
          break;
        }
        /* El `empty` sale del schema y no de una constante: vaciar tiene que dejar la sección con
           la forma que su renderer espera, no con un objeto vacío. */
        /* ⚠ El del AGENTE, no el del chat. Ver `schemaDelAgente`: con el del chat, vaciar una
           sección curada se lleva puesto lo que curó una persona. El respaldo a `s.schema` cubre
           a los productores viejos y a los tests que arman la sección a mano. */
        const schemaParaVaciar = s.schemaDelAgente ?? s.schema;
        const molde = vacioDeSchema(schemaParaVaciar);
        /* ⛔ Una sección sin schema declarado (el cronograma del kickoff, los procesos: se dibujan
           desde el proyecto) caía al `return ""` del final y ESCRIBÍA LA STRING VACÍA como data de
           la sección. Los normalizadores del motor lo absorben al pintar, así que no se veía —
           pero quedaba data corrupta guardada en la base. */
        if (typeof molde !== "object" || molde === null) {
          rechazar(o, "esa sección no tiene contenido editable desde acá: se dibuja desde el proyecto");
          break;
        }
        /* ⛔ Y UN ESQUEMA SIN CAMPOS TAMPOCO. La tabla de inversión y la estimación declaran
           `properties: {}` A PROPÓSITO —ahí hay plata, y el agente no la escribe—. Vaciarlas es un
           NO-OP: el merge repone todo lo que el esquema no declara, o sea todo. La línea del
           acuerdo, mientras tanto, dice «⚠ Se borra TODO el contenido». Prometer un borrado que no
           ocurre es peor que negarlo: la persona cree que limpió la sección y los montos siguen. */
        if (Object.keys((schemaParaVaciar as NodoDeSchema)?.properties ?? {}).length === 0) {
          rechazar(o, "esa sección no se vacía desde acá: su contenido se edita en la propia sección");
          break;
        }
        /* ⛔ Y VACIAR NO ARRASA CON LO QUE NO ES TEXTO. La foto de portada, los logos de marca y
           el rótulo chico viven FUERA del schema a propósito: son de la persona, y
           `preserveNonSchemaKeys` los conserva en cada regeneración del agente. Pisar la data de
           raíz con el molde se los llevaba puestos — sin decirlo, porque el aviso habla de
           «textos». Vaciar limpia lo que el schema declara; lo demás se queda. */
        s.data = preserveNonSchemaKeys(
          schemaParaVaciar,
          s.data,
          molde as Record<string, unknown>,
        ) as Record<string, unknown>;
        tocadas.add(o.key);
        break;
      }

      case "seccion.ocultar":
      case "seccion.mostrar": {
        const s = buscar(o.key);
        if (!s) { rechazar(o, "esa sección ya no está en el documento"); break; }
        if (!capacidades.puedeOcultar) {
          rechazar(o, "en este documento las secciones todavía no se pueden ocultar desde acá");
          break;
        }
        if (!(s.ocultable ?? s.movible)) { rechazar(o, `«${s.label}» es estructural: sin ella el documento queda roto`); break; }
        const oculta = o.op === "seccion.ocultar";
        if (s.oculta === oculta) { avisos.push(`«${s.label}» ya estaba ${oculta ? "oculta" : "visible"}.`); break; }
        s.oculta = oculta;
        plan.push({ tipo: "oculta", sectionId: s.id, oculta });
        break;
      }

      case "seccion.renombrar": {
        const s = buscar(o.key);
        if (!s) { rechazar(o, "esa sección ya no está en el documento"); break; }
        const titulo = o.titulo.trim();
        if (!titulo) { rechazar(o, "un título vacío dejaría la sección sin nombre"); break; }
        /* ⛔ Y solo donde el rótulo se PERSISTE. En Roles la lista de secciones es fija y sus
           títulos salen de la plantilla del tipo: el ejecutor de ese documento solo escribe
           contenido, así que un renombrado se descartaba en silencio — el hilo decía «aplicado» y
           el título quedaba igual. Es el mismo criterio que `rotulable`: si no se va a ver, se
           rechaza con el motivo en vez de fingir. */
        if (s.renombrable === false) {
          rechazar(o, "en este documento los títulos de las secciones son fijos");
          break;
        }
        s.label = titulo;
        plan.push({ tipo: "titulo", sectionId: s.id, titulo });
        break;
      }

      case "seccion.rotular": {
        const s = buscar(o.key);
        if (!s) { rechazar(o, "esa sección ya no está en el documento"); break; }
        /* ⛔ Solo donde el rótulo lo pinta el ENCABEZADO del motor. Las portadas y los cierres
           traen su propio encabezado (`selfTitled`) y algunas leen su rótulo de la data: escribir
           la columna ahí sería mudo — el hilo diría «aplicado» y en pantalla no cambiaría nada,
           que es exactamente el modo de falla que este vocabulario existe para no tener. */
        if (!s.rotulable) {
          rechazar(o, "esa sección trae su propio encabezado: su rótulo se cambia en la sección");
          break;
        }
        s.rotulo = o.rotulo.trim();
        plan.push({ tipo: "rotulo", sectionId: s.id, rotulo: o.rotulo.trim() });
        break;
      }

      case "seccion.mover": {
        const s = buscar(o.key);
        if (!s) { rechazar(o, "esa sección ya no está en el documento"); break; }
        if (!s.movible) { rechazar(o, `«${s.label}» tiene un lugar fijo en el documento`); break; }
        const desde = orden.indexOf(o.key);
        if (desde < 0) { rechazar(o, "esa sección ya no está en el orden"); break; }
        const next = orden.slice();
        next.splice(desde, 1);
        next.splice(Math.max(0, Math.min(next.length, o.posicion)), 0, o.key);
        orden = next;
        ordenTocado = true;
        break;
      }

      case "seccion.crear": {
        if (!capacidades.puedeCrear) {
          rechazar(o, "en este documento todavía no se pueden agregar secciones");
          break;
        }
        const titulo = o.titulo.trim();
        if (!titulo) { rechazar(o, "una sección sin nombre no se puede encontrar después"); break; }
        plan.push({ tipo: "crear", tipoDeSeccion: o.tipo, titulo, ref: o.ref });
        /**
         * ⭐ Y LA SECCIÓN NUEVA ENTRA A `trabajo`, con su `ref` de clave.
         *
         * ⛔ Antes no entraba, y el comentario que lo explicaba prometía «otra pasada» que NUNCA
         * existió. El resultado, visto en pantalla el 2026-08-22: el prompt pide crear y llenar
         * en un solo acuerdo, la persona lo pide, y las operaciones de llenado se rechazaban una
         * por una con «esa sección ya no está en el documento» — sobre una sección que estaba a
         * punto de nacer. No fallaban al ejecutar: **ni siquiera llegaban al plan**.
         *
         * Es el molde del cronograma (`lib/timeline/operaciones.ts`): si el chat mandó un `ref`,
         * ESE es el identificador mientras dure el lote. Con la sección virtual en la mesa, toda
         * operación posterior la encuentra, el dry-run del servidor la valida DE VERDAD, y la
         * línea del acuerdo deja de decir «(una sección que ya no está)».
         *
         * ⚠ `id` queda vacío a propósito: lo genera el servidor al crear. El navegador lo resuelve
         * por el `ref` que ya viaja en el plan.
         */
        if (o.ref?.trim()) {
          const molde = defDelTipo(o.tipo);
          trabajo.set(o.ref.trim(), {
            id: "",
            key: o.ref.trim(),
            label: titulo,
            data: clonar(molde.empty) as Record<string, unknown>,
            schema: molde.schema,
            schemaDelAgente: molde.schema,
            oculta: false,
            esCreada: true,
            movible: true,
            nacePorRef: o.ref.trim(),
          });
          orden = [...orden, o.ref.trim()];
        }
        break;
      }

      case "seccion.borrar": {
        const s = buscar(o.key);
        if (!s) { rechazar(o, "esa sección ya no está en el documento"); break; }
        if (!s.esCreada) {
          rechazar(o, `«${s.label}» es del documento, no se creó a mano: se puede ocultar`);
          break;
        }
        trabajo.delete(o.key);
        orden = orden.filter((k) => k !== o.key);
        plan.push({ tipo: "borrar", sectionId: s.id });
        break;
      }
    }
  }

  // Una sola escritura de contenido por sección, con todo lo que le pasó.
  for (const key of tocadas) {
    const s = trabajo.get(key);
    if (!s) continue;
    /* Por `ref` si nace en este lote; por id si ya existía. Nunca los dos, nunca ninguno. */
    plan.push(
      s.nacePorRef
        ? { tipo: "data", ref: s.nacePorRef, data: s.data }
        : { tipo: "data", sectionId: s.id, data: s.data },
    );
  }
  if (ordenTocado) {
    /* ⚠ El `filter` de antes descartaba EN SILENCIO toda sección sin id — o sea, justo las que
       acaban de nacer: pedir «creá esta sección y ponela primera» la dejaba al final sin decir
       nada. Ahora cada entrada dice por qué la nombra. */
    plan.push({
      tipo: "orden",
      entradas: orden.flatMap((k) => {
        const s = trabajo.get(k);
        if (!s) return [];
        return [s.nacePorRef ? { ref: s.nacePorRef } : { sectionId: s.id }];
      }),
    });
  }

  return { plan, avisos, rechazadas };
}

/**
 * ⭐ CONFIRMAR RELEYENDO — la segunda decisión de Elías del 2026-08-23.
 *
 * ── POR QUÉ, Y NO ES PARANOIA ────────────────────────────────────────────────────────────────
 * Tres veces seguidas el chat dijo «aplicado» y la pantalla no cambió: los tres editores curados
 * del kickoff sembraban su borrador una vez y no volvían a mirar la prop, así que la escritura
 * entraba en la base y el editor abierto seguía mostrando lo viejo — y la siguiente tecla del CSE
 * la revertía. Se arregló en su raíz, pero el patrón «escribí y confié» sigue siendo el mismo en
 * los otros diez documentos, y su modo de falla es el peor que hay: silencioso y con acuse de
 * recibo.
 *
 * ⭐ Y NO CUESTA UN SOLO TOKEN: no hay modelo acá. Se relee la base y se compara contra lo que las
 * operaciones dijeron que iban a hacer. Es aritmética.
 *
 * ── LO QUE SE VERIFICA, Y LO QUE NO ──────────────────────────────────────────────────────────
 * Se verifica lo que la operación AFIRMA y se puede leer sin interpretar: el valor de un campo,
 * que un ítem esté o ya no esté, el ojo, el título, el rótulo, que una sección exista o no.
 * ⛔ Quedan afuera `seccion.item.mover` y `seccion.vaciar`, y se dice acá para que nadie crea que
 * están cubiertos: mover exige comparar posiciones contra una lista que el normalizador del motor
 * pudo compactar, y vaciar contra el `empty` del esquema, que `preserveNonSchemaKeys` re-puebla a
 * propósito. Los dos producirían falsos «no se aplicó» — y un aviso falso enseña a ignorar los
 * avisos justo donde importan.
 */
export function verificarOperacionesDeDocumento(
  frescas: readonly SeccionActual[],
  operaciones: readonly OperacionDeDocumento[],
  /**
   * ⛔ QUÉ SECCIONES TIENEN COMPLETADOR, y sin esto la verificación AVISA EN FALSO.
   *
   * Un completador termina el ítem que el chat no puede escribir: «agregá a Elías» entra como
   * `{name:"Elías"}` y sale como `{teamMemberId, name:"Elías González", role, photoUrl}` — el
   * nombre del directorio, no el que se escribió. La identidad viva NO coincide con lo que la
   * operación decía, así que buscarla produce «Elías no está en El equipo del proyecto» sobre un
   * cambio que entró perfecto. Y un aviso falso enseña a ignorar los avisos justo donde importan.
   */
  tieneCompletador?: (key: string) => boolean,
): string[] {
  const porKey = new Map(frescas.map((s) => [s.key, s]));
  const avisos: string[] = [];
  const noQuedo = (que: string) =>
    avisos.push(`Se escribió, pero al releer el documento ${que}. Revisa esa sección.`);

  for (const o of operaciones) {
    switch (o.op) {
      case "seccion.campo": {
        const s = porKey.get(o.key);
        if (!s || !o.campo?.trim()) break;
        const res = resolverRuta(s.schema, (s.data ?? {}) as Record<string, unknown>, o.campo);
        if (!res.ok) break;
        const vivo = (res.r.contenedor as Record<string | number, unknown>)[res.r.clave];
        if (typeof vivo === "string" && vivo !== o.valor) {
          noQuedo(`«${s.label}» no tiene ese texto`);
        }
        break;
      }
      case "seccion.item.agregar": {
        const s = porKey.get(o.key);
        if (!s || !o.lista) break;
        /* Si el mismo lote le cambió el título al ítem, su ancla ya no lo encuentra: se mira la
           posición, que es donde se escribió. */
        const ubicada = reubicarLista(s.schema, s.data, o.lista, o.anclaDelItem);
        const enLaLista = ubicada.ok ? ubicada.lista : o.lista;
        const arr = listaEnLaData(s.data, enLaLista);
        /* Una lista anidada que no aparece al releer es un cambio que no quedó (los casos generados
           antes del 2026-11-30 nacen sin «Qué hacemos»): decirlo, no callarlo. */
        if (!Array.isArray(arr)) {
          const pd = padreDeLista(o.lista);
          if (pd) noQuedo(`«${labelFor(pd.campo)}» no quedó en «${s.label}»`);
          break;
        }
        /* La app reescribe el ítem: no se puede afirmar nada sobre su identidad. Ver arriba. */
        if (tieneCompletador?.(o.key)) break;
        const esquemaDeItems = schemaDeItemsDe(s.schema, enLaLista);
        /* ⛔ La identidad se calcula con la MISMA función y el MISMO esquema que la del ítem vivo.
           Antes salía de `Object.values(o.valores)`, o sea del orden en que el modelo escribió las
           claves: con `{role:"CSE", name:"Elías"}` buscaba «CSE» mientras la identidad viva era
           «Elías», y avisaba de un fallo inventado. */
        const buscado = recortarAncla(
          o.valor ?? identidadDeItem(o.valores ?? {}, false, esquemaDeItems) ?? "",
        );
        if (!buscado) break;
        if (!arr.some((it) => identidadDeItem(it, false, esquemaDeItems) === buscado)) {
          noQuedo(`«${buscado}» no está en «${s.label}»`);
        }
        break;
      }
      case "seccion.texto": {
        /* ⭐ La operación que más se va a usar sobre una sección de texto, y era la única sin
           releer. Se compara el cuerpo VIVO —los bloques unidos, como los pinta el motor— contra
           lo que la operación dijo que iba a escribir. */
        const s = porKey.get(o.key);
        if (!s) break;
        const vivo = (s.bloquesDeTexto ?? [])
          .map((b) => b.contenido)
          .filter((t) => t.trim())
          .join(SEPARADOR_DE_BLOQUES)
          .trim();
        if (vivo !== o.valor.trim()) noQuedo(`el texto de «${s.label}» no es el que se acordó`);
        break;
      }
      case "seccion.item.borrar": {
        const s = porKey.get(o.key);
        if (!s || !o.lista || !o.ancla) break;
        const ubicada = reubicarLista(s.schema, s.data, o.lista, o.anclaDelItem);
        const lista = ubicada.ok ? ubicada.lista : o.lista;
        const arr = listaEnLaData(s.data, lista);
        if (!Array.isArray(arr)) break;
        const esquemaDeItems = schemaDeItemsDe(s.schema, lista);
        if (arr.some((it) => identidadDeItem(it, false, esquemaDeItems) === o.ancla)) {
          noQuedo(`«${o.ancla}» sigue en «${s.label}»`);
        }
        break;
      }
      case "seccion.ocultar":
      case "seccion.mostrar": {
        const s = porKey.get(o.key);
        if (!s) break;
        const esperada = o.op === "seccion.ocultar";
        if (s.oculta !== esperada) {
          noQuedo(`«${s.label}» ${esperada ? "se sigue viendo" : "sigue oculta"}`);
        }
        break;
      }
      case "seccion.renombrar": {
        const s = porKey.get(o.key);
        if (!s) break;
        if (s.label.trim() !== o.titulo.trim()) noQuedo(`«${s.label}» conserva su nombre anterior`);
        break;
      }
      case "seccion.rotular": {
        const s = porKey.get(o.key);
        if (!s) break;
        if ((s.rotulo ?? "").trim() !== o.rotulo.trim()) {
          noQuedo(`el rótulo de «${s.label}» quedó como estaba`);
        }
        break;
      }
      case "seccion.borrar": {
        if (porKey.has(o.key)) noQuedo(`«${porKey.get(o.key)?.label}» sigue en el documento`);
        break;
      }
      case "seccion.crear": {
        /* ⚠ Por TÍTULO y no por key: la key la genera el servidor y el acuerdo no la conoce. */
        if (!frescas.some((s) => s.label.trim() === o.titulo.trim())) {
          noQuedo(`no aparece la sección «${o.titulo}»`);
        }
        break;
      }
      default:
        break;
    }
  }
  /* Un mismo síntoma repetido en cinco operaciones es una sola cosa que revisar. */
  return [...new Set(avisos)];
}

/** El objeto vacío que corresponde a un schema: `""` en las hojas, `[]` en las listas. */
export function vacioDeSchema(schema: unknown): unknown {
  const s = schema as NodoDeSchema;
  if (s?.type === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, sub] of Object.entries(s.properties ?? {})) out[k] = vacioDeSchema(sub);
    return out;
  }
  if (s?.type === "array") return [];
  return "";
}

// ── La traducción a castellano ────────────────────────────────────────────────────────────────

/** Cuánto de un texto entra en una línea antes de que deje de poder leerse de un vistazo. */
const LARGO_DE_VALOR = 90;

const recortar = (v: string): string =>
  v.length > LARGO_DE_VALOR ? `${v.slice(0, LARGO_DE_VALOR - 1).trimEnd()}…` : v;

/**
 * ⭐ LO QUE SE LEE ES LO QUE SE EJECUTA.
 *
 * Las líneas salen del MISMO objeto que se va a ejecutar, no de un texto que el modelo escribió
 * aparte. Sin esto, la cajita y el efecto son dos textos que pueden divergir — y la persona
 * aprobaría una cosa mientras pasa otra.
 *
 * ⚠ Y acá exige más que en el cronograma: la línea de un cambio de contenido tiene que contener
 * **el texto que se va a escribir**. «Se reescribe la introducción» no alcanza para aprobar nada.
 */
export function describirOperacionesDeDocumento(
  actuales: readonly SeccionActual[],
  operaciones: readonly OperacionDeDocumento[],
): string[] {
  const porKey = new Map(actuales.map((s) => [s.key, s]));
  const nombre = (key: string) => porKey.get(key)?.label ?? "(una sección que ya no está)";
  /* ⭐ El rótulo HUMANO de la lista, no su key. Pedido de Elías el 2026-08-22: sobre la
     comparación del kickoff, «se agrega X a hoy» y «se agrega X a conSistema» son la misma frase
     para quien lee — y son las dos columnas del cuadro. Sin el rótulo, aprobar no es decidir. */
  const lista = (key: string, l: string | undefined, anclaDelItem?: string) => {
    const sec = porKey.get(key);
    const rotulos = sec?.rotulosDeListas;
    /* Una lista adentro de un ítem (`items.0.hacemos`) se dice con su campo y el NOMBRE del ítem:
       «Hacemos» de «Estandarizar el proceso comercial». Con «del ítem 1 de items», quien aprueba
       dieciocho líneas no sabe a qué caso va cada una (revisión del 2026-11-30). */
    const p = padreDeLista(l);
    if (p) {
      /* El caso al que VA el cambio: el que ubica su ancla, que es el que va a usar el ejecutor. Si ya
         no se ubica, el nombre con que se acordó. */
      const ubicada = l ? reubicarLista(sec?.schema, sec?.data, l, anclaDelItem) : null;
      const delItem = ubicada?.ok
        ? anclaDelItemDeLista(sec?.schema, sec?.data, ubicada.lista, true)
        : (anclaDelItem ?? null);
      const dondeVa = delItem ? `«${recortar(delItem)}»` : `el ítem ${p.posicion + 1} de «${rotulos?.[p.madre] ?? p.madre}»`;
      return `«${rotulos?.[l ?? ""] ?? labelFor(p.campo)}» de ${dondeVa}`;
    }
    return `«${rotulos?.[l ?? ""] ?? l ?? "(sin nombre)"}»`;
  };
  /* ⛔ El ancla puede faltar: el modelo NO la emite (no está en su herramienta) y la calcula la
     app. Si por lo que sea llega vacía, la línea nombra la posición en vez de interpolar
     `undefined` — que es lo que se leyó en pantalla el 2026-08-22: «Se quita «undefined»…». */
  /* El rótulo humano de un campo, si su def lo declara. Mismo criterio que el de las listas. */
  const campoDicho = (key: string, campo: string) =>
    porKey.get(key)?.rotulosDeCampos?.[campo] ?? labelFor(campo);
  /**
   * ⭐ CONVERTIR DE FORMATO SE DICE EN LA LÍNEA, o la persona aprueba un borrado sin saberlo.
   *
   * El ejecutor solo deja pasar esto con `convertir` puesto, así que la línea que la persona lee
   * es el ÚLTIMO lugar donde el cambio todavía se puede parar — y es irreversible desde el editor.
   */
  const avisoDeConversion = (o: OperacionDeDocumento & { convertir?: boolean }): string =>
    o.convertir && porKey.get((o as { key?: string }).key ?? "")?.formato === "prosa"
      ? " ⚠ el texto que hoy se ve en esa sección DEJA DE VERSE y no se puede recuperar"
      : "";
  /**
   * ⭐ EL TEXTO VIVO, NO EL ANCLA — y la diferencia se leyó en pantalla el 2026-08-23:
   * «Se quita «Aircall no sincroniza co» de la lista «Hoy»». Cortado a mitad de palabra y sin
   * puntos suspensivos, porque el ancla mide 24 caracteres.
   *
   * ⛔ El ancla es un mecanismo de PROTECCIÓN: 24 caracteres alcanzan de sobra para detectar que
   * alguien reordenó la lista. El renglón del acuerdo es para DECIDIR, y en un borrado múltiple
   * es lo ÚNICO que separa «quitá estos dos» de «quitá los otros dos». Son dos públicos con dos
   * necesidades distintas, y compartir el recorte le daba al segundo el tamaño del primero.
   *
   * Por eso la línea vuelve a leer el ítem del documento y lo recorta como todo lo demás —90 con
   * «…»—, y solo cae al ancla cuando la posición ya no resuelve.
   * ⚠ `LARGO_DEL_ANCLA` NO se toca: viaja persistido dentro de cada acuerdo del hilo, así que
   * cambiarlo invalidaría de golpe todo lo acordado y sin aplicar.
   */
  const itemDicho = (
    key: string,
    lista: string | undefined,
    ancla: string | undefined,
    posicion: number | undefined,
    anclaDelItem?: string,
  ) => {
    const sec = porKey.get(key);
    /* En una lista anidada, el renglón se lee en el caso al que va el cambio (ver `reubicarLista`). */
    const ubicada = lista ? reubicarLista(sec?.schema, sec?.data, lista, anclaDelItem) : null;
    const enLaLista = ubicada?.ok ? ubicada.lista : lista;
    const arr = listaEnLaData(sec?.data, enLaLista);
    const vivo =
      Array.isArray(arr) && typeof posicion === "number"
        ? identidadDeItem(arr[posicion], true, schemaDeItemsDe(sec?.schema, enLaLista))
        : null;
    if (vivo) return `«${recortar(vivo)}»`;
    return ancla?.trim() ? `«${ancla}»` : `el ítem ${(posicion ?? 0) + 1}`;
  };

  return operaciones.map((o) => {
    switch (o.op) {
      case "seccion.campo": {
        /* ⚠ EL BOTÓN NO SE PINTA SIN ENLACE. El motor exige etiqueta Y url para mostrarlo, y la
           url vacía es el default de los siete cierres — así que «cambiá el texto del botón» es
           el camino NORMAL hacia un botón que no aparece. El editor lo avisa al lado del campo;
           el chat no decía nada y la persona aprobaba un cambio invisible. */
        const sinEnlace =
          o.campo === "buttonLabel" &&
          !operaciones.some((x) => x.op === "seccion.campo" && x.key === o.key && x.campo === "buttonUrl" && x.valor?.trim()) &&
          !String((porKey.get(o.key)?.data as Record<string, unknown> | undefined)?.buttonUrl ?? "").trim();
        /* ⭐ EL CAMPO SE NOMBRA COMO SE VE, NO COMO SE PROGRAMA. «items.2.detail pasa a…» no es
           una frase que alguien pueda aprobar: hay que contar desde cero en una lista para saber
           de qué tarjeta habla. El ancla —el texto que HOY tiene ese ítem— ya se calcula para
           proteger la operación de un reordenamiento; usarla acá no cuesta nada y convierte la
           línea en algo legible: «en la tarjeta «Migración desde Excel», el detalle pasa a…». */
        /* ⚠ La ruta ya viene resuelta: `prepararOperacionesDeDocumento` traduce la `cita` ANTES
           de describir, así que citar y nombrar la ruta producen la MISMA línea. Si igual llega
           sin ruta —un acuerdo viejo del hilo—, la línea nombra el texto citado en vez de dejar
           un hueco. */
        const ruta = o.campo?.trim() ?? "";
        if (!ruta) {
          const q = o.cita?.trim();
          return `En «${nombre(o.key)}», ${q ? `«${recortar(q)}»` : "un campo sin identificar"} pasa a: «${recortar(o.valor ?? "")}»`;
        }
        const donde = anclaDeRuta(porKey.get(o.key)?.schema, porKey.get(o.key)?.data, ruta);
        const hoja = ruta.split(".").pop() ?? ruta;
        const ubicacion = donde
          ? `En «${nombre(o.key)}», en «${donde}», ${campoDicho(o.key, hoja)}`
          : `En «${nombre(o.key)}», ${campoDicho(o.key, ruta)}`;
        return `${ubicacion} pasa a: «${recortar(o.valor ?? "")}»${
          sinEnlace ? " ⚠ sin enlace, el botón no se va a ver" : ""
        }${avisoDeConversion(o)}`;
      }
      case "seccion.item.agregar": {
        const texto = o.valor ?? Object.values(o.valores ?? {}).find((v) => v?.trim()) ?? "";
        return `Se agrega «${recortar(texto)}» a la lista ${lista(o.key, o.lista, o.anclaDelItem)} de «${nombre(o.key)}»${avisoDeConversion(o)}`;
      }
      case "seccion.item.borrar":
        return `Se quita ${itemDicho(o.key, o.lista, o.ancla, o.posicion, o.anclaDelItem)} de la lista ${lista(o.key, o.lista, o.anclaDelItem)} de «${nombre(o.key)}»`;
      case "seccion.item.mover":
        return `${itemDicho(o.key, o.lista, o.ancla, o.posicion, o.anclaDelItem)} pasa al lugar ${(o.a ?? 0) + 1} de la lista ${lista(o.key, o.lista, o.anclaDelItem)} en «${nombre(o.key)}»`;
      case "seccion.texto": {
        /* ⭐ La línea lleva el TEXTO NUEVO, como todas las de contenido: «se reescribe el cuerpo»
           no alcanza para aprobar nada. Y dice que reemplaza TODO el texto, porque eso es lo que
           hace — el cuerpo de una sección en prosa es uno solo, aunque en la base viva en varios
           bloques. Sin ese «TODO», alguien puede leerlo como «se agrega». */
        const nuevo = o.valor.trim();
        return nuevo
          ? `En «${nombre(o.key)}», TODO el texto pasa a: «${recortar(nuevo)}»`
          : `⚠ Se borra el texto de «${nombre(o.key)}»`;
      }
      case "seccion.vaciar":
        return `⚠ Se borra TODO el contenido de «${nombre(o.key)}»`;
      case "seccion.crear":
        return `Se agrega la sección «${o.titulo}» (${o.tipo})`;
      case "seccion.borrar":
        return `⚠ Se elimina la sección «${nombre(o.key)}»`;
      case "seccion.ocultar":
        return `«${nombre(o.key)}» deja de verse en el documento`;
      case "seccion.mostrar":
        return `«${nombre(o.key)}» vuelve a verse en el documento`;
      case "seccion.mover":
        return `«${nombre(o.key)}» pasa al lugar ${o.posicion + 1}`;
      case "seccion.rotular":
        return o.rotulo.trim()
          ? `El rótulo de arriba de «${nombre(o.key)}» pasa a «${recortar(o.rotulo)}»`
          : `Se saca el rótulo de arriba de «${nombre(o.key)}»`;

      case "seccion.renombrar":
        return `«${nombre(o.key)}» pasa a llamarse «${o.titulo}»`;
      /* ⚠ Acá había un SEGUNDO `case "seccion.rotular"`, inalcanzable —el switch para en el
         primero— y además sin recortar el rótulo: un rótulo largo se habría pintado entero en la
         cajita. Código muerto que se leía como si hiciera algo. */

    }
  });
}

/**
 * Las dependencias entre operaciones del mismo acuerdo, por índice.
 *
 * ⛔ POR QUÉ HACE FALTA: un solo rechazo puede tumbar el lote entero. Si alguien desmarca la
 * sección que se crea y quedan vivas las operaciones que la llenan, esas nombran una sección que
 * no existe — y la persona desmarcó UNA cosa y no se aplicó ninguna. Es el mismo mecanismo que el
 * cronograma ya tiene para una fase y sus tareas.
 *
 * Devuelve, por cada operación, los índices de las que NECESITA para poder aplicarse.
 *
 * ⚠ Esa dirección —«qué requiere», no «quién depende de mí»— es la que ya consume el punto fijo
 * del panel. Invertirla haría que la cascada corra al revés y desmarcar una operación suelta
 * arrastre la creación de la que cuelga, que es exactamente lo contrario.
 */
export function dependenciasDeOperacionesDeDocumento(
  operaciones: readonly OperacionDeDocumento[],
): number[][] {
  const creaPorRef = new Map<string, number>();
  operaciones.forEach((o, i) => {
    if (o.op === "seccion.crear" && o.ref?.trim() && !creaPorRef.has(o.ref.trim())) {
      creaPorRef.set(o.ref.trim(), i);
    }
  });

  return operaciones.map((o, i) => {
    const key = "key" in o ? o.key.trim() : null;
    if (!key) return [];
    const origen = creaPorRef.get(key);
    return origen !== undefined && origen !== i ? [origen] : [];
  });
}
