/**
 * lib/plantillas/secciones/catalogo.ts — EL REGISTRO de los bloques comunes de las plantillas del conector (11 dic). PURO.
 *
 * Es el espejo en código del catálogo de Claude Design «Secciones comunes de las plantillas»
 * (https://claude.ai/artifact/95fWCsz6aLa6umZYe9LD42): cada bloque con su clave de `data-seccion` (la misma en todas las
 * plantillas que lo usan), su nombre de siempre, las palabras que lo reconocen y cómo se llena (eso último va tal cual a
 * las instrucciones de Claude de cada plantilla que lo usa). Un bloque nuevo se suma primero al catálogo de Claude Design y
 * después aquí (DECISIONS «Las plantillas del conector se arman con secciones comunes»).
 */

export interface DefDeBloque {
  /** La clave de `data-seccion`. */
  clave: string;
  nombre: string;
  palabras: readonly string[];
  /** Cómo se llena, en palabras para Claude (va a las instrucciones). */
  comoSeLlena: string;
}

export const BLOQUES = {
  propiedades: {
    clave: "propiedades",
    nombre: "Propiedades por objeto",
    palabras: ["propiedades"],
    comoSeLlena:
      "Una pestaña por objeto (data-tabs del kit) y, dentro, las filas agrupadas por el grupo de la ficha de HubSpot. Las columnas van fijas y en este orden: Propiedad · Nombre interno · Tipo · Opciones · Oblig. · Estado · Para qué · Origen. Una integración suma al final «Viene de» (el campo del otro sistema) y «Transformación»; nunca cambia las demás. Una propiedad de HubSpot que ya existe lleva «De HubSpot»; una que se crea, «Nueva»; una que se cambia, «Ajustar».",
  },
  pipelines: {
    clave: "pipelines",
    nombre: "Tus pipelines",
    palabras: ["pipeline"],
    comoSeLlena:
      "Un recuadro por pipeline: el objeto (chip gris), el nombre y para qué es. Las etapas, una por bloque de color con flecha, en orden; las abiertas van de azul claro a fuerte, la ganada en verde y la perdida en rosa (los colores ya están: no los cambies, solo el texto). Debajo de cada etapa, siempre en este orden: Entra cuando · Se pide · Quién la mueve · Pasa solo · chip de origen. La probabilidad de cierre va bajo el nombre, solo en negocios. Si la etapa la mueve un sistema, «Quién la mueve» es el chip gris del sistema y su trama.",
  },
  automatizaciones: {
    clave: "automatizaciones",
    nombre: "Automatizaciones",
    palabras: ["automatiza"],
    comoSeLlena:
      "Una tabla: Automatización (y debajo, objeto · hub) · Cuándo pasa · Qué hace · Para qué sirve · Origen. En palabras del negocio: sin desencadenantes, ramas ni listas técnicas (esa ficha es solo del equipo y no va en un documento que ve el cliente).",
  },
  formularios: {
    clave: "formularios",
    nombre: "Formularios",
    palabras: ["formulario"],
    comoSeLlena:
      "Una tarjeta por formulario: el nombre y su origen, el objeto que crea · dónde vive, los campos en pastillas (* obligatorio; cada campo es una propiedad de «Propiedades por objeto») y «Al enviarlo»: qué crea y a quién avisa.",
  },
  arquitectura_solucion: {
    clave: "arquitectura_solucion",
    nombre: "Arquitectura de la solución",
    palabras: ["sistemas", "manda"],
    comoSeLlena:
      "HubSpot al centro y cada sistema con su color (la leyenda arriba; el borde punteado es «Fuera de esta etapa»; la flecha roja punteada, lo que hoy no funciona). Debajo, «Quién manda en cada dato»: Sistema · Qué hace aquí · Manda en · Solo copia · Hoy (cómo va). Al final, lo que queda fuera de esta etapa y lo que viene a futuro. Si otra sección ya dibuja los sistemas, el bloque va sin el diagrama.",
  },
  conexiones: {
    clave: "conexiones",
    nombre: "Las conexiones",
    palabras: ["conexion", "trama"],
    comoSeLlena:
      "Una fila por conexión entre sistemas (con su trama si es de la integración, «T1 · Pedido en línea», y debajo cómo se conecta): Conexión · Qué viaja · Dirección (con flechas: «ERP → API → HubSpot») · Cuándo · Cómo no se duplica (la llave) · Estado.",
  },
  carga_de_datos: {
    clave: "carga_de_datos",
    nombre: "Lo que necesitamos de ti",
    palabras: ["necesitamos", "sin esto"],
    comoSeLlena:
      "Una tabla de lo que el cliente tiene que entregar para avanzar: Qué hace falta · Quién lo entrega (con nombre si se sabe) · Para cuándo · Qué frena si no llega · Estado. Una base para importar es una fila más, con sus columnas en «Ver las columnas» (* obligatoria; las columnas son propiedades del bloque de propiedades). Sin nombre o sin fecha, deja el hueco [[ ]]: no lo inventes.",
  },
  decisiones: {
    clave: "decisiones",
    nombre: "Lo que falta decidir",
    palabras: ["decision"],
    comoSeLlena:
      "Una tarjeta por decisión que NO es técnica: la pregunta, qué pasa con cada opción, la propuesta de Smarteam si la hay, quién decide, para cuándo y si bloquea. Todo «Supuesto» que necesite un dueño termina aquí. Debajo, si ayuda, la línea de fechas (Fecha · Qué pasa).",
  },
  cierre: {
    clave: "cierre",
    nombre: "Aprobación",
    palabras: ["aprueba", "valida"],
    comoSeLlena:
      "La franja navy del final, en dos partes. Arriba, la escalera del equipo: quién preparó, quién validó por dentro y quién construye, con su fecha y su estado (✓ hecho, ● pendiente, ○ después); va marcada con data-interno y el cliente no la ve. Abajo, «Para avanzar necesitamos tu visto bueno»: lo único que ve el cliente, con quién aprueba por su lado y para cuándo. Los pasos los trae la plantilla; cambia solo los nombres, las fechas y las notas. El paso de quien aprueba o valida es un dato obligatorio: con su nombre y su fecha, o con los huecos [[ ]] si todavía no se sabe (con un hueco en el visto bueno, Nexus no deja mostrárselo al cliente).",
  },
  objetivos: {
    clave: "objetivos",
    nombre: "Lo que se mide",
    palabras: ["objetivo", "metrica"],
    comoSeLlena:
      "Una fila por objetivo, con su número: Objetivo · Cómo se mide · Hoy · Meta · Para cuándo · Origen. En un informe de avance o una entrega, las columnas cambian a: Objetivo · Cómo se mide · Al empezar · Hoy · Meta · Cómo va. Un número que nadie dijo no se inventa: «Sin medir todavía» si hoy no se mide, o el hueco [[Falta el dato]] si existe y hay que pedirlo (con un hueco, Nexus no deja mostrárselo al cliente); si hace falta, una decisión o un pedido en «Lo que necesitamos de ti».",
  },
  proximos_pasos: {
    clave: "proximos_pasos",
    nombre: "Próximos pasos",
    palabras: ["proximos pasos", "siguiente"],
    comoSeLlena:
      "Una lista numerada, en el orden en que pasan: qué se hace (en negrita) y una línea de detalle, y al lado quién lo hace y para cuándo. Pocos pasos (de 3 a 6) y concretos: nada de «seguir avanzando».",
  },
  nivel_en_la_escala: {
    clave: "nivel_en_la_escala",
    nombre: "El nivel en la Escala de Rendimiento",
    palabras: ["escala", "nivel"],
    comoSeLlena:
      "Una fila por área o subequipo: su nivel en la Escala de Rendimiento de Smarteam (Deficiente, Inicial, Funcional, Eficiente u Óptimo, con su color: no inventes otro nivel ni otro color), una línea que lo explica, lo que funciona y lo que lo frena. El nivel sale de lo publicado de La escala (la herramienta `documento` con tipo la_escala); si no está publicado, no lo pongas: escribe «Falta medirlo».",
  },
} as const satisfies Record<string, DefDeBloque>;

export type ClaveDeBloque = keyof typeof BLOQUES;
