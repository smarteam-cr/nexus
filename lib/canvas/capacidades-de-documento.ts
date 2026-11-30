/**
 * lib/canvas/capacidades-de-documento.ts — QUÉ SE PUEDE Y QUÉ NO CON UN DOCUMENTO DEL MOTOR.
 *
 * PURO. Sin Prisma, sin fetch, sin React.
 *
 * ── POR QUÉ EXISTE, Y ES LITERALMENTE LO QUE PIDIÓ ELÍAS ─────────────────────────────────────
 * Dos veces. La primera, sobre el cronograma:
 *
 *   «puede que el modificador de canvas no sea capaz de generar ese tipo; pero el usuario no
 *    obtiene esa respuesta. La idea es hablar de los cambios, consensuarlo conforme las
 *    capacidades, y luego dar el ok.»
 *
 * Y la segunda, sobre los documentos: *«también se debe poder preguntar al chat de qué es capaz,
 * qué tipo de secciones puede crear y qué modificaciones puede hacer»*.
 *
 * Este archivo es el espejo de `lib/timeline/capacidades.ts`, que nació de la primera. El molde ya
 * probó que funciona; lo que faltaba era la mitad del documento.
 *
 * ── ⛔ COPIAR ESTO AL PROMPT SERÍA EL PEOR RESULTADO POSIBLE ─────────────────────────────────
 * Dos copias divergen calladas, y la divergencia se manifiesta como el chat prometiéndole al CSE
 * algo que el editor no puede hacer — o negándole algo que sí. Y no es hipotético: hasta hoy la
 * restricción vivía DUPLICADA en prosa, en el prompt del chat y en el contexto, y **una de las dos
 * ya estaba equivocada** (decía que no se pueden crear secciones nuevas, cuando la propuesta
 * comercial las creaba desde el 2026-08-12).
 *
 * Por eso el contexto INTERPOLA estas constantes y el prompt solo REMITE a ellas. Hay una guarda
 * que lo hace cumplir, y es la misma que ya existe del lado del cronograma.
 */
import { CATALOGO_DE_SECCIONES } from "@/lib/landing/catalogo-de-secciones";
import { SEPARADOR_DE_BLOQUES } from "@/lib/landing/formato-de-seccion";
import { reglaDeFronteraDelChat } from "@/lib/contexto/frontera-de-los-documentos";
import {
  OPERACIONES_DE_DOCUMENTO_VALIDAS,
  type CapacidadesDelDocumento,
} from "./operaciones-de-documento";

/**
 * Las reglas que el editor de documentos obedece. Van tal cual dentro del contexto del chat.
 *
 * ⚠ El texto está redactado PARA UN MODELO (segunda persona, imperativo). Si algún día una
 * pantalla necesita mostrárselo a una persona, la traducción va aparte — reescribir esto para que
 * «se lea mejor» le cambia las instrucciones al agente sin que nadie lo note.
 */
export const REGLAS_DURAS_DEL_DOCUMENTO = `- Cada operación toca UN campo, UN ítem o UNA sección: la que nombra. Lo que no nombras no cambia. No existe "reescribir la sección entera" — si hay que cambiar tres campos, son tres operaciones.
- Los campos se nombran por su RUTA dentro de la sección: \`intro\`, \`items.2.title\`, \`filas.0.celdas.1\`. Los índices arrancan en 0 y tienen que existir hoy.
- Solo se pueden escribir campos que el esquema de la sección declara, y solo si son de TEXTO. Lo que no está en el esquema es contenido que curó una persona: es inalcanzable a propósito, no por olvido.
- Una lista no se escribe como texto: se le agregan, quitan o mueven ÍTEMS. Una lista que vive adentro de un ítem se nombra por su ruta, con el índice del ítem: \`items.0.hacemos\`.
- Un campo marcado con \`?\` en la firma es OPCIONAL: omitirlo es seguro y la app lo completa sola. ⛔ No preguntes por un campo opcional: propón el cambio sin él y dilo en una línea.
- Las secciones se nombran por su KEY, la que va entre paréntesis en el contexto. Nunca por su título: dos documentos pueden tener secciones con el mismo nombre.
- Puedes moverla, renombrarla y vaciarla. BORRAR solo alcanza a las que creó una persona: las del documento se ocultan.
- Vaciar una sección BORRA todo su contenido, y borrar una sección la saca del documento. Las dos se dicen antes, no después.
- TODO el texto que escribas puede terminar frente al cliente: claro, profesional, sin jerga interna y sin nombres del equipo de Smarteam.
- ESTILO (OBLIGATORIO): español con TUTEO neutro (segunda persona con "tú"). PROHIBIDO el voseo: NUNCA "cambiá", "tenés", "podés" ni "vos".`;

/**
 * ⭐ LO QUE DEPENDE DEL DOCUMENTO SE DICE POR DOCUMENTO, no en el tronco.
 *
 * Las reglas de arriba valen para los diez. Crear y ocultar NO: el ojo del kickoff escribe en otra
 * columna (y solo se hace efectivo al subirlo al cliente), y Exploración no crea secciones porque
 * su plan de sesiones es el corazón de la pieza.
 *
 * Mientras esto vivía en el tronco, al chat de un kickoff se le decía «puedes ocultarla» y a
 * Exploración se le listaban los nueve tipos creables. El CSE lo pedía, el chat lo prometía, el
 * ejecutor lo rechazaba — y el reintento gastaba una llamada entera al modelo que no podía
 * corregir nada, porque el problema no era el nombre de un campo sino que la puerta no existe.
 *
 * ⛔ Y cuando la puerta no existe hay que decir DÓNDE SÍ: «no se puede desde acá» a secas manda a
 * la persona a buscar sola lo que la interfaz sí tiene al lado.
 */
export function reglaDeCrear(puede: boolean): string {
  return puede
    ? "- Puedes crear una sección de los tipos del catálogo. ⛔ No inventes tipos: si te piden una forma que no está, dilo — no uses el tipo más parecido."
    : "- ⛔ EN ESTE DOCUMENTO NO SE CREAN SECCIONES: su lista es fija. Si te piden una sección nueva, dilo en vez de intentarlo.";
}

export function reglaDeOcultar(puede: boolean): string {
  return puede
    ? "- Puedes ocultar y mostrar una sección: ocultarla la saca de lo que ve el cliente, sin borrar su contenido."
    : "- ⛔ EN ESTE DOCUMENTO NO SE OCULTAN SECCIONES DESDE ACÁ: se hace con el ojo que está junto a cada sección, y se aplica al subirlo al cliente. Si te lo piden, dilo así — no lo intentes.";
}

/**
 * Las reglas del editor para UNA pieza: el tronco más lo que depende de sus capacidades, y la
 * FRONTERA de los documentos que lee el cliente (etapa 4, 2026-10: kickoff, diagnóstico,
 * planificación, integraciones y entrega). El chat tiene que conocerla ANTES de escribir, no
 * enterarse por el «⚠ revisa» de la línea. La propuesta comercial y los perfiles de puesto no la
 * llevan: ahí los precios los escribe Ventas a mano.
 */
export function reglasDelDocumento(pieza: string): string {
  const cap = capacidadesDeLaPieza(pieza);
  const frontera = reglaDeFronteraDelChat(pieza);
  return [
    REGLAS_DURAS_DEL_DOCUMENTO,
    reglaDeCrear(cap.puedeCrear),
    reglaDeOcultar(cap.puedeOcultar),
    ...(frontera ? [frontera] : []),
  ].join("\n");
}

/** Una consecuencia que el CSE tiene que saber ANTES de pedir el cambio. */
export interface AdvertenciaDeDocumento {
  /** Palabra clave por la que se reconoce el pedido. Minúsculas, sin tildes. */
  gatillo: readonly string[];
  /** Qué le pasa a su documento si lo pide igual. Redactado para una persona, en tuteo neutro. */
  aviso: string;
}

/**
 * Lo que un pedido razonable produce y el CSE no espera.
 *
 * ⚠ Esto es lo único de este archivo redactado para una PERSONA. Es la materia prima de la
 * respuesta «eso se puede, pero mirá lo que te va a costar».
 */
export const ADVERTENCIAS_DEL_DOCUMENTO: readonly AdvertenciaDeDocumento[] = [
  {
    gatillo: ["borrar", "eliminar", "sacar", "quitar seccion"],
    aviso:
      "Borrar una sección solo se puede si la creó una persona. Las del documento se ocultan: dejan de verse pero no se pierden, y se pueden volver a prender.",
  },
  {
    gatillo: ["vaciar", "limpiar", "empezar de cero"],
    aviso:
      "Vaciar una sección borra TODO su contenido, incluido lo que se escribió a mano. No hay vuelta atrás desde el chat.",
  },
  {
    gatillo: ["precio", "monto", "inversion", "costo", "tarifa"],
    aviso:
      "Los montos de la sección de inversión los escribe Ventas y los totales los calcula la app. Un número cambiado acá va a un papel que el cliente archiva.",
  },
  {
    gatillo: ["cronograma", "fase", "semana", "fecha de entrega"],
    aviso:
      "El cronograma no es contenido de este documento: se dibuja desde el proyecto. Para cambiarlo, la conversación es la del cronograma.",
  },
  {
    gatillo: ["publicar", "subir al cliente", "compartir"],
    aviso:
      "Publicar no se hace desde el chat. Los cambios quedan en el documento y tú decides cuándo subirlos.",
  },
];

/**
 * El catálogo de tipos creables, en la forma COMPACTA que entra al contexto.
 *
 * ⚠ Una línea por tipo, con la frase que ya está escrita para una persona. No se le manda el
 * esquema de cada uno: el chat DECIDE qué crear, no ejecuta — el esquema lo necesita el ejecutor,
 * que lo saca del catálogo por su cuenta. Mandarlos multiplicaría el prefijo por diez para que el
 * modelo lea algo que no usa.
 */
export function catalogoParaElChat(): string {
  return CATALOGO_DE_SECCIONES.map((t) => `- ${t.nombre} (\`${t.tipo}\`): ${t.queEs}`).join("\n");
}

/** El vocabulario, en una línea. Sale de la constante, no de una lista escrita a mano. */
export function operacionesParaElChat(): string {
  return OPERACIONES_DE_DOCUMENTO_VALIDAS.join(" · ");
}

/**
 * Las advertencias que aplican a un pedido concreto.
 *
 * ⚠ Normaliza tildes y minúsculas para que «inversión» y «inversion» disparen igual. Determinista
 * a propósito: es un filtro por palabras, no una segunda llamada al modelo.
 */
export function advertenciasParaElPedido(pedido: string): readonly AdvertenciaDeDocumento[] {
  const limpio = pedido
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");
  return ADVERTENCIAS_DEL_DOCUMENTO.filter((a) => a.gatillo.some((g) => limpio.includes(g)));
}

/**
 * ⭐ QUÉ SE PUEDE HACER CON ESTA SECCIÓN — la única lectura de los flags, en un solo lugar.
 *
 * Hasta hoy la misma pregunta estaba deletreada en CINCO archivos (la píldora de la sección, las
 * dos rutas de assist, el regenerate y la generación completa), cada uno con su copia de
 * `agentGenerated === false || ctxDriven`. Que el chat, el editor y la píldora citen la misma
 * fuente ES la estandarización que se pidió: no que el botón se vea igual, sino que las tres
 * superficies contesten lo mismo.
 */
export type CapacidadDeSeccion = "editable" | "curada" | "manual" | "derivada" | "creada";

export function capacidadDeSeccion(
  def: { agentGenerated?: boolean; ctxDriven?: boolean; reescritaPorNexus?: boolean } | undefined,
  esCreada = false,
): CapacidadDeSeccion {
  /* `ctxDriven` primero: su contenido no sale del bloque sino del proyecto, así que ni siquiera
     hay dónde escribir. Es una categoría, no un permiso. */
  if (def?.ctxDriven) return "derivada";
  if (esCreada) return "creada";
  /* ⛔ «CURADA» Y «LA PISA NEXUS» NO SON LO MISMO, y confundirlas costaba el pedido entero.
     `agentGenerated:false` significa «el agente no la escribe» — pero quién la escribe cambia el
     consejo: en Entrega la reescribe el runner con los números del cronograma (tocarla dura hasta
     la próxima corrida), y en el kickoff la llenó el CSE a mano y nadie la va a pisar nunca.
     Hasta hoy las 19 recibían el aviso de las 2. */
  if (def?.reescritaPorNexus) return "curada";
  if (def?.agentGenerated === false) return "manual";
  return "editable";
}

/**
 * ⭐ LA FORMA DE UNA SECCIÓN, EN UNA LÍNEA — la pieza que faltaba y explica casi todos los fallos.
 *
 * ── EL AGUJERO QUE ESTO CIERRA ──────────────────────────────────────────────────────────────
 * El contexto le mandaba al modelo el CONTENIDO de cada sección aplanado con `Object.values`, o
 * sea **tirando las claves**. El modelo veía un chorizo de bullets separados por `·` y tenía que
 * ADIVINAR cómo se llamaba cada lista y cada campo para poder nombrarlos en una operación. El
 * ejecutor —que sí tiene el esquema— rechazaba. La persona se enteraba después de aprobar.
 *
 * Medido en producción el 2026-08-22: el modelo probó `items` sobre una sección cuya lista se
 * llama `metrics`, y `sistema` sobre una que se llama `conSistema`. No eran alucinaciones
 * caprichosas: `items` se lo sugería la propia descripción de la herramienta, y `sistema` es lo
 * que dice el título del cuadro en pantalla.
 *
 * ⚠ Sale del MISMO esquema que ejecuta, así que no puede divergir. Y no emite tipos crudos ni
 * `required`: solo los nombres, que es lo único que el modelo necesita para nombrar.
 */
export function firmaDeSeccion(
  schema: unknown,
  /**
   * ⭐ Las listas que se corrigen pero no se agrandan. Se MARCAN acá y no solo se rechazan al
   * aplicar: un rechazo que el modelo podía haber evitado le gasta el único reintento que tiene,
   * y la persona ve «no se pudo registrar» sobre algo que nadie le dijo que no se podía.
   */
  soloEdicion?: readonly string[],
): string {
  const s = schema as NodoDeSchema | undefined;
  const props = s?.type === "object" ? (s.properties ?? {}) : {};
  const campos: string[] = [];
  const listas: string[] = [];

  for (const [k, sub] of Object.entries(props)) {
    const n = sub as NodoDeSchema;
    if (n?.type === "array") {
      listas.push(`${k}${formaDeItems(n.items)}${soloEdicion?.includes(k) ? " ⚠solo corregir" : ""}`);
    } else campos.push(k);
  }
  const partes = [
    campos.length ? `campos: ${campos.join(", ")}` : "",
    listas.length ? `listas: ${listas.join(", ")}` : "",
  ].filter(Boolean);
  return partes.length ? `[${partes.join(" · ")}]` : "[sin campos editables]";
}

/**
 * Cómo es un ítem de una lista: `(texto)` si es un texto suelto, `[campo, campo]` si es un objeto.
 *
 * ⚠ La distinción no es cosmética: decide si el ítem nuevo va en `valor` o en `valores`, que es
 * exactamente lo que el modelo no podía saber.
 */
function formaDeItems(items: unknown, nivel = 0): string {
  const n = items as NodoDeSchema | undefined;
  if (n?.type === "object") {
    /* ⭐ Lo OPCIONAL se marca con `?`. Sin la marca, el modelo trata cada campo como obligatorio y
       PREGUNTA por los que no le dieron: visto en pantalla, «agregá a Elías al equipo» terminaba en
       «¿qué rol ocupa?» sobre un rol que la app saca sola del directorio. Un campo que se puede
       omitir hay que decir que se puede omitir. */
    const obligatorios = new Set((n as { required?: string[] }).required ?? []);
    const marca = (k: string) => (obligatorios.size && !obligatorios.has(k) ? `${k}?` : k);
    const claves = Object.entries(n.properties ?? {}).map(([k, sub]) => {
      const c = sub as NodoDeSchema;
      /* Un nivel de anidamiento alcanza para que se entienda; más abajo la ruta se nombra con
         índices y el detalle solo engorda el prefijo. */
      /* ⛔ UNA LISTA ADENTRO SE TIENE QUE VER COMO LISTA, aunque sea de textos. Con la forma
         vieja, las celdas de una tabla (`celdas: string[]`) salían como «celdas(texto)» —
         indistinguible de un campo de texto. El modelo mandaba el texto de la fila entera, la
         validación lo ACEPTABA, y la fila se pintaba VACÍA: el peor desenlace posible, porque el
         chat decía «aplicado». */
      if (c?.type === "array") {
        if (nivel > 0) return `${marca(k)}[…]`;
        const forma = formaDeItems(c.items, 1);
        return `${marca(k)}${forma === "(texto)" ? "[…textos]" : forma}`;
      }
      return marca(k);
    });
    return `[${claves.join(", ")}]`;
  }
  return "(texto)";
}

type NodoDeSchema = {
  type?: string;
  properties?: Record<string, unknown>;
  items?: unknown;
};

/**
 * Lo que hay que decirle al MODELO sobre una sección que no es simplemente editable.
 *
 * ⚠ Es otro texto que `ROTULO_DE_CAPACIDAD`, que se le muestra a una persona en una píldora. Acá
 * hace falta la CONSECUENCIA, no la etiqueta: el chat tiene que poder avisar antes de proponer.
 *
 * ⛔ Ninguno de estos avisos BLOQUEA. Decisión de Elías (2026-08-21) sobre las secciones curadas:
 * «las puede editar como cualquier otra». Lo que cambia es que ahora lo dice.
 */
export const AVISO_DE_CAPACIDAD_PARA_EL_CHAT: Record<CapacidadDeSeccion, string> = {
  editable: "",
  curada:
    "⚠ la escribe Nexus desde los datos del proyecto: se puede tocar como cualquier otra, pero la próxima corrida la pisa — dilo antes de proponer",
  /* ⭐ La clase que faltaba, y su ausencia desalentaba justo lo que se pidió. De 19 secciones que
     el agente no escribe, solo DOS las reescribe Nexus: las otras 17 —el equipo, los horarios, los
     canales— las llenó una persona y NADA las pisa. Decirles «la próxima corrida la pisa» hacía
     que el chat recomendara no tocar lo que Elías pidió poder tocar. */
  manual: "la escribió una persona y nada la reescribe: se cambia como cualquier otra",
  derivada: "⚠ se dibuja desde el proyecto: solo se pueden tocar los campos que declara arriba",
  creada: "la creó una persona en este documento: es la única clase que se puede borrar",
};

/**
 * ⭐ QUÉ SABE HACER CADA DOCUMENTO — la misma tabla para el servidor y para los workspaces.
 *
 * Vivía repartida en nueve literales, uno por workspace. Servía mientras solo el navegador
 * ejecutaba; desde que el servidor corre el ejecutor EN SECO antes de acordar
 * (`prepararOperacionesDeDocumento`), las dos mitades tienen que contestar lo mismo — si no, el
 * chat acuerda ocultar una sección del kickoff y el editor la rechaza al aplicar.
 *
 * ⚠ El fallback de una pieza sin declarar es CONSERVADOR (no oculta, no crea): que un documento
 * nuevo llegue sin poder hacer algo se ve enseguida; que pueda hacer algo que su editor no
 * soporta, no.
 */
export const CAPACIDADES_POR_PIEZA: Record<string, CapacidadesDelDocumento> = {
  /* ⛔ El ojo del kickoff NO escribe en el Json del canvas: escribe en `Project.hiddenKickoffKeys`,
     por id de sección, y queda provisional hasta «Subir al cliente». Un `seccion.ocultar` que
     llamara al Json sería mudo: el hilo diría «aplicado» y el cliente la seguiría viendo. */
  kickoff: { puedeOcultar: false, puedeCrear: true },
  /* ⛔ El plan de sesiones es el corazón de Exploración: una sección creada al lado compite con él. */
  exploration: { puedeOcultar: true, puedeCrear: false },
  /* ⛔ La lista de secciones de un rol es FIJA: el motor la arma siempre completa desde la
     plantilla del tipo. Crear u ocultar acá escribiría donde nadie lee. */
  role: { puedeOcultar: false, puedeCrear: false },
  "business-case": { puedeOcultar: true, puedeCrear: true },
  diagnosis: { puedeOcultar: true, puedeCrear: true },
  planning: { puedeOcultar: true, puedeCrear: true },
  implementation: { puedeOcultar: true, puedeCrear: true },
  delivery: { puedeOcultar: true, puedeCrear: true },
  "tech-requirements": { puedeOcultar: true, puedeCrear: true },
};

export function capacidadesDeLaPieza(pieza: string): CapacidadesDelDocumento {
  return CAPACIDADES_POR_PIEZA[pieza] ?? { puedeOcultar: false, puedeCrear: false };
}

/**
 * ⭐ EL ESQUEMA CONTRA EL QUE SE RESUELVEN LAS OPERACIONES DEL CHAT.
 *
 * Casi siempre es el mismo que el del agente. Las secciones CURADAS son la excepción: su `schema`
 * está vacío a propósito —significa «el agente no escribe acá»— y eso las volvía inalcanzables
 * también para el chat, que resuelve las rutas contra ese mismo objeto.
 *
 * ⛔ Los dos resolutores (el contexto en el servidor y el ejecutor en el navegador) tienen que
 * llamar a ESTA función. Si uno leyera `def.schema` y el otro `schemaDelChat`, el chat acordaría
 * un cambio que el editor rechaza — con una guarda al lado que lo hace cumplir.
 */
export function schemaParaElChat(
  def:
    | { schema?: unknown; schemaDelChat?: unknown; chips?: { retos?: string; panel?: string } }
    | undefined,
): unknown {
  const base = def?.schemaDelChat ?? def?.schema ?? { type: "object", properties: {} };
  const mudos = camposMudosDe(def);
  if (mudos.length === 0) return base;
  const b = base as { properties?: Record<string, unknown> };
  if (!b?.properties) return base;
  const properties = Object.fromEntries(
    Object.entries(b.properties).filter(([k]) => !mudos.includes(k)),
  );
  return { ...b, properties };
}

/**
 * ⭐ CAMPOS QUE ESTÁN EN EL ESQUEMA Y QUE ESTE DOCUMENTO NO PINTA.
 *
 * ── EL FALLO QUE LO TRAE ─────────────────────────────────────────────────────────────────────
 * Elías le pidió al chat cambiar el título del panel oscuro del diagnóstico —«QUÉ TE CUESTA
 * HOY»— y el chat contestó «Aplicado». En pantalla no cambió nada, y no iba a cambiar nunca: ese
 * rótulo vive en la DEF (`chips.panel`) y ninguna operación del vocabulario lo alcanza.
 *
 * ⛔ Lo que el chat SÍ escribió es un campo FANTASMA. `WEB_DIAGNOSIS_SCHEMA` declara `plataforma`
 * —el texto que ese rótulo REEMPLAZÓ— y el componente lo pinta solo en la rama SIN `chips.panel`.
 * O sea: en los tres documentos que declaran chips, `plataforma` está en la firma que el modelo
 * lee, `seccion.campo` lo escribe sin un solo rechazo, y nadie lo muestra jamás.
 *
 * ⭐ Y la asimetría es la parte interesante: `seccion.rotular` y `seccion.renombrar` YA tienen su
 * guarda de «si no se va a ver, se rechaza» (`rotulable`, `renombrable`). `seccion.campo` era la
 * única sin ella. Acá se cierra por la fuente, que es más barato que rechazar: **un campo que el
 * modelo no ve es un campo que no propone** — y como el ejecutor resuelve las rutas contra este
 * mismo esquema, escribirlo pasa a rechazarse solo.
 *
 * ⛔ Se llavea por `chips.panel` PRESENTE, nunca por `sectionType`: en la propuesta de sitio web
 * —el único documento de éstos que se publica al cliente— `plataforma` es real y se pinta.
 * ⛔ Y NO toca `def.schema`: de ahí sale `seccion.vaciar`, y el `empty` compartido lo incluye.
 */
export function camposMudosDe(
  def: { chips?: { retos?: string; panel?: string }; [k: string]: unknown } | undefined,
): readonly string[] {
  /* El rótulo del panel reemplaza al campo `plataforma` en el propio renderer. */
  return def?.chips?.panel ? ["plataforma"] : [];
}

/**
 * ⭐ CÓMO SE LLAMA ESTA SECCIÓN CUANDO SE HABLA DE ELLA.
 *
 * ── EL PROBLEMA ─────────────────────────────────────────────────────────────────────────────
 * Una sección tiene TRES nombres, y ninguno es el mismo: el rótulo de su def, el `titleOverride`
 * que alguien le puso, y el título que se lee en el documento (que en una portada sale del propio
 * contenido). El chip del chat usaba el override, así que sobre el kickoff de un cliente decía
 * literalmente **«kickoff Wherex»** — mientras el contexto que lee el modelo la llamaba
 * «Bienvenida y contexto». Dos nombres para la misma sección, en el mismo prompt.
 *
 * `chatLabel` es el nombre estable con el que la nombran las dos superficies. Para las portadas es
 * «Portada»: es lo que una persona dice, y no cambia porque alguien renombre el documento.
 */
export function nombreParaElChat(
  def: { chatLabel?: string; label?: string } | undefined,
  respaldo: string,
): string {
  return def?.chatLabel?.trim() || def?.label?.trim() || respaldo;
}

/** Cuánto de UNA sección se le manda al modelo cuando la pide entera. */
export const TOPE_DE_SECCION_COMPLETA_CHARS = 20_000;

/**
 * ⭐ EL CONTENIDO DE UNA SECCIÓN, CON LOS NOMBRES PUESTOS Y LAS POSICIONES A LA VISTA.
 *
 * Nació porque el contexto mandaba el contenido APLANADO y recortado a 1.000 caracteres: servía
 * para saber de qué habla el documento, no para operar sobre él. Cuando el pedido era de una
 * sección concreta («quita el último card»), el modelo contestaba «me llega recortado, no puedo
 * confirmar cuál es el último» — y no tenía ninguna forma de averiguarlo.
 *
 * ⚠ Desde el 2026-08-23 el contexto usa ESTA MISMA función para el preview de cada sección (hay un
 * solo renderer) y su tope subió a 6.000, así que la frase de arriba describe cómo era, no cómo
 * es. Se conserva porque explica de dónde salió la función; lo que cambia es que ya no hay dos
 * formas de rendir contenido, y ésa era la mitad del problema.
 *
 * ⛔ Recorre SOLO lo que el esquema declara. Es la misma regla de privacidad del contexto: ids,
 * banderas y el contenido que curó una persona fuera del esquema no cruzan al prompt.
 *
 * ⚠ Los ítems se numeran desde 0, que es el número que va en `posicion`. Numerarlos desde 1 —lo
 * natural al leer— fabricaría un error de una posición en cada borrado.
 */
/** El aviso que encabeza una sección en PROSA. Uno solo: lo leen el prefijo y el chip. */
/**
 * ⭐ LA FIRMA DE UNA SECCIÓN EN PROSA — y no puede ser la de sus campos.
 *
 * Una sección en texto corrido TIENE un esquema (el de prosa: `intro`, `items`…), pero escribir
 * cualquiera de esos campos crea el bloque CARD y el texto desaparece. O sea que anunciárselos al
 * modelo es ofrecerle exactamente lo que el ejecutor rechaza — dos señales opuestas en el mismo
 * renglón, y la que gana se decide por suerte.
 *
 * La firma tiene que describir lo que se PUEDE hacer, no la forma que la sección tendría si
 * estuviera escrita de otra manera.
 */
export const FIRMA_DE_TEXTO_CORRIDO = "[texto corrido — se reescribe ENTERO con `seccion.texto`]";

/**
 * ⛔ EL RECORTE QUE BORRABA TEXTO EN SILENCIO.
 *
 * El cuerpo se cortaba con un `slice` mudo. Sobre una sección de CAMPOS eso solo deja al modelo sin
 * ver una parte; sobre una sección en PROSA es otra cosa, porque la firma le dice «se reescribe
 * ENTERO con `seccion.texto`»: el modelo reescribía desde una copia cortada y todo lo que venía
 * después del corte **desaparecía sin que nada avisara** — ni un rechazo, ni un aviso, y la
 * verificación al releer daba VERDE, porque comparaba el texto nuevo contra sí mismo.
 *
 * ⭐ El predicado es UNO SOLO a propósito: lo lee quien RENDERIZA (para marcar el corte) y quien
 * EJECUTA (para negarse a reescribir lo que el modelo no pudo leer). Si fueran dos reglas, la
 * primera divergencia sería exactamente el silencio que esto viene a matar.
 */
export function cuerpoQuedaRecortado(cuerpo: string, tope: number): boolean {
  return cuerpo.length > tope;
}

export const MARCA_DE_RECORTE = "[⚠ TEXTO RECORTADO";

export const AVISO_DE_TEXTO_CORRIDO =
  "⚠ FORMATO: TEXTO CORRIDO (esta sección no tiene campos escritos: se edita reescribiendo el " +
  "texto con `seccion.texto`, no con campos ni listas)";

/**
 * ⭐ EL CUERPO DE UNA SECCIÓN, EN EL FORMATO EN EL QUE DE VERDAD ESTÁ — y es UN solo renderer.
 *
 * ── EL FALLO QUE LO TRAE ─────────────────────────────────────────────────────────────────────
 * Elías puso el chip sobre «Impacto del gap» —una sección en prosa que la pantalla estaba
 * pintando entera— y pidió «resumí más el texto». El chat contestó que la sección **estaba
 * vacía**. El prefijo del contexto la traía bien; el bloque del CHIP la rendía SOLO por esquema,
 * y ese bloque va pegado al mensaje del CSE, o sea que es lo último que el modelo lee: le ganaba
 * al prefijo y lo contradecía.
 *
 * ⛔ Y el modo de falla es peor que «no dice nada»: `renderSeccionParaElChat` sobre `data = {}` no
 * devuelve vacío — devuelve un renglón por campo, «intro: (vacío) · items: (lista vacía)». O sea
 * que el modelo no dudaba: AFIRMABA que estaba vacía, con toda la seguridad del mundo.
 *
 * ⚠ Era el CUARTO consumidor del formato de sección, y la guarda que se escribió para esto se
 * llama «las TRES mitades leen el mismo predicado». Contar mal los consumidores es cómo una
 * guarda queda verde mientras el defecto sigue vivo.
 */
export function cuerpoDeSeccionParaElChat(
  s: {
    formato?: "estructurado" | "prosa";
    schema?: unknown;
    data?: unknown;
    bloquesDeTexto?: readonly { contenido: string }[];
  },
  tope = TOPE_DE_SECCION_COMPLETA_CHARS,
): string {
  if (s.formato === "prosa") {
    const entero = (s.bloquesDeTexto ?? [])
      .map((b) => b.contenido)
      .filter((t) => t.trim())
      .join(SEPARADOR_DE_BLOQUES)
      .trim();
    if (!cuerpoQuedaRecortado(entero, tope)) {
      return `${AVISO_DE_TEXTO_CORRIDO}:\n${entero}`;
    }
    /* El corte SE DICE, y se dice con el número: «recortado» a secas invita a reescribir igual. */
    const faltan = entero.length - tope;
    return (
      `${AVISO_DE_TEXTO_CORRIDO}:\n${entero.slice(0, tope)}\n` +
      `${MARCA_DE_RECORTE}: faltan ${faltan} caracteres que NO estás viendo. NO reescribas esta ` +
      `sección entera desde aquí — pídela completa tocando el 💬 de esa sección.]`
    );
  }
  return renderSeccionParaElChat(s.schema, s.data, tope);
}

export function renderSeccionParaElChat(
  schema: unknown,
  data: unknown,
  /** Tope propio. El prefijo cacheado usa uno más chico que el bloque bajo demanda. */
  tope = TOPE_DE_SECCION_COMPLETA_CHARS,
): string {
  const s = schema as NodoDeSchema | undefined;
  const props = s?.type === "object" ? (s.properties ?? {}) : {};
  const d = (data ?? {}) as Record<string, unknown>;
  const lineas: string[] = [];

  for (const [k, sub] of Object.entries(props)) {
    const n = sub as NodoDeSchema;
    const v = d[k];
    if (n?.type === "array") {
      const arr = Array.isArray(v) ? v : [];
      if (!arr.length) {
        lineas.push(`${k}: (lista vacía)`);
        continue;
      }
      lineas.push(`${k}:`);
      arr.forEach((item, i) => lineas.push(`  ${i}. ${unItem(item, n.items)}`));
    } else if (typeof v === "string" && v.trim()) {
      lineas.push(`${k}: «${v.trim()}»`);
    } else {
      lineas.push(`${k}: (vacío)`);
    }
  }

  const texto = lineas.join("\n");
  return texto.length > tope
    ? `${texto.slice(0, tope)}… (recortado: la sección es muy larga)`
    : texto || "(esta sección no tiene contenido editable)";
}

function unItem(item: unknown, itemsSchema: unknown): string {
  const n = itemsSchema as NodoDeSchema | undefined;
  if (n?.type === "object" && item && typeof item === "object") {
    const o = item as Record<string, unknown>;
    return (
      Object.keys(n.properties ?? {})
        .map((k) => `${k}: «${typeof o[k] === "string" ? (o[k] as string) : ""}»`)
        .join(" · ") || "(vacío)"
    );
  }
  return typeof item === "string" ? `«${item}»` : "(vacío)";
}

/**
 * Lo que se le devuelve al modelo cuando sus operaciones no pasaron el ejecutor en seco.
 *
 * ⚠ Dice que NINGUNA entró y le pide re-emitir TODAS. Es lo que hace imposible duplicar: si le
 * pidiéramos «mandá solo las corregidas» tendríamos que fusionar dos intentos, y estas operaciones
 * no son idempotentes — un `seccion.item.agregar` que entra dos veces agrega dos ítems.
 */
export function reclamoDeOperaciones(
  rechazadas: readonly { operacion: unknown; motivo: string }[],
): string {
  const detalle = rechazadas
    .map((r, i) => `${i + 1}. ${JSON.stringify(r.operacion)} → ${r.motivo}`)
    .join("\n");
  return [
    `OPERACIONES RECHAZADAS (${rechazadas.length}). Este intento NO quedó registrado: no entró ninguna.`,
    detalle,
    "",
    "Vuelve a llamar registrar_cambio_acordado UNA sola vez, con TODAS las operaciones del acuerdo:",
    "las que ya estaban bien Y las corregidas. Los nombres válidos de campos y de listas son los que",
    "el contexto declara entre corchetes para cada sección — no los inventes. Si algo no se puede",
    "expresar con el vocabulario, no lo emitas: dilo en tu texto.",
  ].join("\n");
}

/** Cómo se le dice a una persona —y al chat— qué puede hacer con cada sección. */
export const ROTULO_DE_CAPACIDAD: Record<CapacidadDeSeccion, string> = {
  editable: "se puede cambiar",
  curada: "la reescribe Nexus con los datos del proyecto",
  manual: "la escribe una persona a mano",
  derivada: "la calcula la app desde el proyecto",
  creada: "la creó una persona en este documento",
};
