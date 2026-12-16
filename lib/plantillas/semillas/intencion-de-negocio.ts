/**
 * lib/plantillas/semillas/intencion-de-negocio.ts — la semilla de «Intención de negocio» (16 dic; DECISIONS «Nexus tiene
 * el método, Claude dibuja»). PURO.
 *
 * Lo que el cliente quiere lograr (un resultado del proyecto, como un Customer 360): quién la pide, para qué, cómo se mide,
 * de dónde sale cada dato, cómo se une en HubSpot, qué ve cada equipo y qué procesos la hacen posible. El diagrama de tres
 * columnas lo dibuja lib/diagramas/dibujo.ts con el método al pie de la letra. Mismo colegio inventado que «Proceso»: la
 * admisión es uno de los procesos detrás de esta intención.
 */
import type { DefDePlantilla } from "../armar";
import { arquitectura, avance, conexiones, decisiones, ficha, nota, objetivos, propia, subRotulo, tabla } from "../secciones";
import { dibujarIntencion, figura } from "@/lib/diagramas/dibujo";

const { svg, leyenda } = dibujarIntencion({
  titulo: "Ver a cada familia completa",
  sufijo: "r1",
  fuentes: [
    {
      nombre: "Sistema escolar · la familia",
      sistema: "Sistema escolar",
      datos: ["Encargados y sus datos", "Estudiantes y su grado", "Hermanos en el colegio"],
      flecha: { texto: "Va y vuelve, cada noche", idaYVuelta: true },
    },
    {
      nombre: "Sistema escolar · los cobros",
      sistema: "Sistema escolar",
      datos: ["Mensualidades pagadas", "Atrasos del mes"],
      flecha: { texto: "Solo llega, cada noche" },
    },
    {
      nombre: "Plataforma de clases",
      datos: ["Notas del periodo", "Ausencias"],
      flecha: { texto: "Solo llega, cada semana" },
    },
    {
      nombre: "WhatsApp",
      datos: ["Conversaciones con la familia"],
      fase2: true,
      flecha: { texto: "Fase 2" },
    },
  ],
  centro: {
    nombre: "HubSpot",
    llave: "La llave: la cédula del encargado",
    regla: "Si la cédula ya existe, actualiza a esa familia; si no, la crea. Cada estudiante cuelga de su encargado.",
    objetos: [
      { nombre: "Contactos", detalle: "Cada encargado, con sus datos" },
      {
        nombre: "Estudiantes",
        detalle: "Su propio objeto, uno por estudiante",
      },
      { nombre: "Negocios", detalle: "La admisión y la rematrícula" },
      {
        nombre: "Cobros",
        detalle: "Su propio objeto (por confirmar)",
        sinConfirmar: true,
      },
      { nombre: "Tickets", detalle: "Las consultas de las familias" },
    ],
  },
  equipos: [
    {
      equipo: "Admisiones",
      ve: "Qué familias tienen hermanos y cuáles llegaron referidas",
    },
    {
      equipo: "Cobro",
      ve: "Quién está atrasado, desde cuándo y con cuántos hijos",
    },
    {
      equipo: "Dirección",
      ve: "Cuántas familias se quedan para el año que sigue",
    },
    { equipo: "Comunicación", ve: "Segmentos por grado para cada aviso" },
  ],
});

const laFicha = ficha({
  clave: "ficha-de-la-intencion",
  nombre: "La ficha de la intención",
  palabras: ["ficha", "la piden", "para qué"],
  columna: "La intención",
  titulo: "La intención en seis datos",
  bajada: "Quién la pide, para qué, cómo sabremos que se logró y qué la frena.",
  filas: [
    {
      dato: "La piden",
      valor: "Laura Méndez (dirección general) y Andrés Solís (cobro)",
      obligatorio: { clave: "quien-la-pide", nombre: "quién la pide" },
    },
    {
      dato: "Para qué",
      valor: "Que cada equipo vea a la familia completa (sus hijos, sus pagos y sus consultas) sin pedirle datos a otro equipo.",
    },
    {
      dato: "Se mide con",
      valor: "Familias que se rematriculan para el año que sigue. Hoy: 81 de cada 100.",
      obligatorio: { clave: "medida", nombre: "cómo se mide" },
    },
    {
      dato: "Para cuándo",
      valor: "Antes de la rematrícula de 2027, en octubre.",
    },
    {
      dato: "Sistemas",
      valor: "El sistema escolar, la plataforma de clases y HubSpot. En la Fase 2, WhatsApp.",
    },
    {
      dato: "Lo que la frena",
      valor: "Encargados repetidos en el sistema escolar y la regla de quién manda en cada dato, todavía sin decidir.",
    },
  ],
});

/** Solo para el equipo: de dónde sale cada dato. Va dentro de «El mapa de la intención»: el cliente ve la sección. */
const DE_DONDE_SALE = `<div data-interno="De dónde sale cada dato de la intención">
${subRotulo("De dónde sale cada dato")}
${tabla(
  [{ texto: "Qué", ancho: "28%" }, "De dónde sale"],
  [
    ["La intención y su medida", "El resultado R1 del proyecto (memoria de la cuenta): la rematrícula, con su número de hoy y su meta."],
    ["Los objetos de HubSpot", "Diseño de la integración, 12 nov: contactos, estudiantes, negocios y tickets."],
    ["Los cobros", "Reunión con Cobro, 18 nov: su propio objeto, por confirmar con dirección."],
    ["Cuándo viaja cada dato", "Reunión con TI del colegio, [[fecha]]."],
  ],
)}
${nota("Si dos fuentes dicen cosas distintas de un mismo dato, no elijas una: llévalo a «Lo que falta decidir».")}
</div>`;

const elMapa = propia({
  clave: "mapa-de-la-intencion",
  nombre: "El mapa de la intención",
  palabras: ["mapa", "diagrama", "360"],
  cabeza: {
    rotulo: "El mapa",
    titulo: "De dónde sale cada dato, cómo se une y quién lo ve",
    bajada:
      "A la izquierda, lo que guardan los sistemas del colegio; al centro, HubSpot lo une por la cédula del encargado; a la derecha, lo que ve cada equipo.",
  },
  cuerpo: [figura("intencion", svg, leyenda, ` data-intencion="R1"`), DE_DONDE_SALE].join("\n"),
});

const queVe = propia({
  clave: "que-ve-cada-equipo",
  nombre: "Qué ve cada equipo",
  palabras: ["equipo", "ve", "decide"],
  cabeza: {
    rotulo: "Qué ve cada equipo",
    titulo: "Cuatro equipos, una sola ficha",
    bajada: "Lo que cada equipo encuentra en HubSpot y lo que decide con eso.",
  },
  cuerpo: tabla(
    [{ texto: "Equipo", ancho: "20%" }, { texto: "Qué ve", ancho: "32%" }, { texto: "Qué decide con eso", ancho: "32%" }, "Estado"],
    [
      [
        "Admisiones",
        "Qué familias tienen hermanos y cuáles llegaron referidas",
        "A quién ofrecerle el descuento de hermanos",
        avance("En curso", "En construcción"),
      ],
      [
        "Cobro",
        "Quién está atrasado, desde cuándo y con cuántos hijos",
        "A quién llamar primero y qué arreglo ofrecerle",
        avance("En curso", "En construcción"),
      ],
      ["Dirección", "Cuántas familias se quedan para el año que sigue", "Cuántos grupos abrir y dónde reforzar", avance("Pendiente", "Por confirmar")],
      ["Comunicación", "Segmentos por grado, por sede y por estado de pago", "A quién va cada aviso", avance("En curso", "En pruebas")],
    ],
  ),
});

const seMide = objetivos({
  cabeza: { titulo: "Cómo sabremos que se logró" },
  objetivos: [
    {
      objetivo: "Que se queden más familias",
      comoSeMide: "Familias que se rematriculan, de cada 100",
      hoy: "81",
      meta: "88",
      paraCuando: "Rematrícula de 2027",
      origen: "Acordado",
    },
    {
      objetivo: "Una familia, un registro",
      comoSeMide: "Encargados con más de un registro por cédula",
      hoy: "[[Falta el dato]]",
      meta: "Ninguno",
      paraCuando: "Antes de la carga",
      origen: "Supuesto",
    },
  ],
  nota: "El primero es el resultado R1 del proyecto. El número de hoy del segundo se pide a TI del colegio (decisión 2).",
});

const comoSeUne = conexiones({
  cabeza: {
    rotulo: "De dónde sale cada dato",
    titulo: "Cuatro datos que llegan a HubSpot",
    bajada: "Qué viaja, en qué dirección, cuándo y qué evita que llegue repetido.",
  },
  conexiones: [
    {
      nombre: "Familias",
      como: "API del sistema escolar",
      queViaja: "Encargados, estudiantes, grado y hermanos",
      direccion: "Sistema escolar ↔ HubSpot",
      cuando: "Cada noche, y al cambiar un encargado",
      comoNoSeDuplica: "La cédula del encargado",
      estado: avance("En curso", "En pruebas"),
    },
    {
      nombre: "Cobros",
      como: "API del sistema escolar",
      queViaja: "Mensualidades pagadas y atrasos",
      direccion: "Sistema escolar → HubSpot",
      cuando: "Cada noche",
      comoNoSeDuplica: "El número de la factura",
      estado: avance("En curso", "En construcción"),
    },
    {
      nombre: "Notas y ausencias",
      como: "Exportación semanal",
      queViaja: "La nota del periodo y las ausencias de cada estudiante",
      direccion: "Plataforma de clases → HubSpot",
      cuando: "Cada lunes",
      comoNoSeDuplica: "El código del estudiante",
      estado: avance("Pendiente", "Por confirmar"),
    },
    {
      nombre: "Conversaciones",
      como: "Bandeja de HubSpot",
      queViaja: "Los mensajes de WhatsApp con la familia",
      direccion: "WhatsApp → HubSpot",
      cuando: "Al llegar cada mensaje",
      comoNoSeDuplica: "El número de teléfono",
      estado: avance("Pendiente", "Por conectar"),
    },
  ],
});

const quienManda = arquitectura({
  quienManda: [
    {
      sistema: "Sistema escolar",
      queHaceAqui: "Matricula, factura y guarda el expediente de cada estudiante",
      mandaEn: "Estudiantes, grados y cobros",
      soloCopia: "Los datos del encargado que se corrigen en HubSpot",
      hoy: avance("En curso", "En pruebas"),
    },
    {
      sistema: "HubSpot",
      queHaceAqui: "Une a la familia, segmenta y da seguimiento",
      mandaEn: "La admisión, los avisos y las consultas",
      soloCopia: "Estudiantes, notas y cobros",
      hoy: avance("En curso", "En construcción"),
    },
  ],
  fuera: "Las conversaciones de WhatsApp: Fase 2.",
});

const procesosDetras = propia({
  clave: "procesos-que-la-hacen-posible",
  nombre: "Los procesos que la hacen posible",
  palabras: ["procesos", "cobertura"],
  cabeza: {
    rotulo: "Los procesos que la hacen posible",
    titulo: "Tres procesos detrás de la ficha de cada familia",
    bajada: "Cada uno aporta una parte. La cobertura de sus diagramas la da Nexus (procesos_e_intenciones).",
  },
  cuerpo: tabla(
    [{ texto: "Proceso", ancho: "30%" }, { texto: "Qué aporta a la intención", ancho: "34%" }, { texto: "Diagrama de hoy", ancho: "18%" }, "Diagrama futuro"],
    [
      ["Admisión de un estudiante nuevo", "La familia y sus hijos, desde la primera pregunta", avance("Listo"), avance("Listo")],
      ["Cobro de mensualidades", "Los pagos y los atrasos", avance("Pendiente"), avance("Pendiente")],
      ["Atención de consultas", "Lo que pregunta cada familia y cómo se respondió", avance("Pendiente"), avance("Pendiente")],
    ],
  ),
});

const faltaDecidir = decisiones({
  cabeza: { titulo: "Tres cosas que decide el colegio" },
  decisiones: [
    {
      pregunta: "1 · ¿Quién manda en cada dato del encargado?",
      queSePasa:
        "El encargado va y vuelve entre el sistema escolar y HubSpot. Si alguien corrige el mismo dato en los dos, gana el sistema que diga esta regla, campo por campo.",
      decide: "TI del colegio, con Smarteam",
      paraCuando: "antes de abrir la vuelta al sistema escolar",
      bloquea: true,
    },
    {
      pregunta: "2 · ¿Qué se hace con los encargados repetidos?",
      queSePasa: "La cédula evita los repetidos nuevos. Los que ya existen hay que unirlos antes de la carga.",
      decide: "TI del colegio",
      paraCuando: "antes de la carga completa",
      bloquea: true,
    },
    {
      pregunta: "3 · ¿Los cobros van en su propio objeto?",
      queSePasa: "Cambia cómo los ve Cobro junto a la familia y cuánto cuesta la licencia.",
      propuesta: "Su propio objeto, uno por mensualidad.",
      decide: "Dirección general",
      paraCuando: "la carga de cobros",
      bloquea: false,
    },
  ],
});

export const INTENCION_DE_NEGOCIO: DefDePlantilla = {
  slug: "intencion-de-negocio",
  nombre: "Intención de negocio",
  paraQue:
    "Lo que el cliente quiere lograr (un resultado del proyecto, como ver a cada cliente completo): quién la pide, cómo se mide, de dónde sale cada dato, cómo se une en HubSpot, qué ve cada equipo y qué procesos la hacen posible, con su diagrama.",
  tipoArtefacto: "claude-document",
  titulo: "Ver a cada familia completa · Colegio Los Robles",
  ejemplo: {
    cliente: "Colegio Los Robles",
    texto:
      "Colegio Los Robles es un colegio inventado: 900 estudiantes, un sistema escolar propio y una plataforma de clases. Las personas también son inventadas.",
  },
  pie: "Intención de negocio · Ver a cada familia completa · Colegio Los Robles",
  vistas: [
    {
      id: "intencion",
      pestana: "La intención",
      nota: "Borrador para validar",
      portada: {
        clave: "portada-de-la-intencion",
        nombre: "Portada",
        palabras: ["intención"],
        ceja: "Intención de negocio · Colegio Los Robles",
        titulo: "Ver a cada familia completa, en un solo lugar",
        bajada:
          "Que cada equipo del colegio vea en HubSpot a la familia entera (sus hijos, sus pagos y sus consultas) para que más familias se queden el año que sigue.",
        caja: {
          rotulo: "Para cuándo",
          valor: "Octubre",
          nota: "Antes de la rematrícula de 2027",
        },
        etiquetas: {
          items: ["Sistema escolar", "Plataforma de clases", "HubSpot", "WhatsApp · Fase 2"],
        },
        cifras: [
          { rotulo: "Datos que llegan", valor: "4" },
          { rotulo: "Equipos que la usan", valor: "4" },
          { rotulo: "Procesos detrás", valor: "3" },
          { rotulo: "Por decidir", valor: "3" },
        ],
      },
      secciones: [laFicha, elMapa, queVe, seMide],
    },
    {
      id: "como-se-une",
      pestana: "Cómo se une",
      portada: {
        clave: "portada-de-como-se-une",
        nombre: "Portada de cómo se une",
        ceja: "Cómo se une",
        titulo: "La cédula del encargado une a los sistemas",
        bajada: "Cada dato sale de un sistema del colegio, entra a HubSpot por la cédula del encargado y cae en su lugar de la ficha de la familia.",
        caja: { rotulo: "La llave", valor: "La cédula" },
      },
      secciones: [comoSeUne, quienManda, procesosDetras, faltaDecidir],
    },
  ],
  instrucciones: {
    queEs:
      "Una intención de negocio: lo que el cliente quiere lograr, más allá de un proceso (ver a cada cliente completo, saber qué vende cada canal…). Casi siempre es uno de los resultados que persigue el proyecto. Dice quién la pide, cómo se mide, de dónde sale cada dato, cómo se une en HubSpot, qué ve cada equipo y qué procesos la hacen posible, con un diagrama de tres columnas.",
    pedido: "arma la intención «Ver a cada familia completa» de Colegio Los Robles",
    proyecto: "Usa el proyecto que persigue ese resultado; si la cuenta tiene varios, pregunta cuál.",
    fuentes: [
      "**El método de diagramas** (`metodo_de_diagramas`, con caso intencion): pídelo SIEMPRE antes de dibujar y síguelo al pie de la letra.",
      "**Las intenciones y los procesos de la cuenta** (`procesos_e_intenciones`): el id del resultado (va en data-intencion: R1, R2…), si ya tiene un documento (entonces se le suma una versión) y qué procesos tienen diagrama, para «Los procesos que la hacen posible».",
      "**Los resultados del proyecto** (`memoria_de_la_cuenta`): la intención, su medida, su número de hoy, su meta y su plazo.",
      "**El diseño de la integración y las reuniones técnicas** (`documento`, `buscar_en_reuniones`): de dónde sale cada dato, cuándo viaja, la llave y los objetos de HubSpot.",
    ],
    deNexus: [
      "La intención y su medida: las del resultado del proyecto, tal cual. Si su número de hoy o su meta están por validar, dilo y llévalo a «Lo que falta decidir».",
      "Qué procesos tienen diagrama: de `procesos_e_intenciones`. No los marques «Listo» si Nexus no los tiene.",
    ],
    comoSeLlena: [
      "El diagrama se dibuja con el método de `metodo_de_diagramas`, con data-metodo igual a su versión y data-intencion igual al id del resultado. Antes de mostrarlo, pásale la lista de revisión del método.",
      "Una fuente por sistema y por forma de viajar: si un mismo sistema manda unos datos que van y vuelven y otros que solo llegan, son dos tarjetas del mismo color.",
      "Lo de la Fase 2 va en gris punteado con su pastilla; un objeto de HubSpot sin confirmar, en ámbar punteado y a «Lo que falta decidir».",
      "Si dos fuentes dicen cosas distintas de un mismo dato, no elijas: va como decisión.",
    ],
    resumen:
      "un resumen corto (la intención, quién la pide, cómo se mide, cuántos datos y equipos, lo que falta decidir y lo que no encontraste), y el documento. Después de subirlo, `procesos_e_intenciones` debe mostrar la intención con su diagrama.",
  },
};
