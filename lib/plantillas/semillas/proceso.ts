/**
 * lib/plantillas/semillas/proceso.ts — la semilla de «Proceso» (16 dic; DECISIONS «Nexus tiene el método, Claude dibuja»).
 * PURO.
 *
 * La estructura estándar de un proceso, igual para el de un cliente y para uno interno de Smarteam: nombre, dueño,
 * objetivo, cuándo empieza y termina, quiénes participan, los pasos, las decisiones, los sistemas, lo que pasa de un paso a
 * otro, dónde se traba y cómo se mide. En dos versiones, hoy y cómo va a funcionar, y las dos lado a lado. Los diagramas del
 * ejemplo los dibuja lib/diagramas/dibujo.ts con el método al pie de la letra: lo que Claude copia es lo que el método dice.
 */
import type { DefDePlantilla } from "../armar";
import { decisiones, ficha, nota, objetivos, origen, propia, subRotulo, tabla } from "../secciones";
import { dibujarProceso, figura, type Carril, type Flecha, type PasoDibujado } from "@/lib/diagramas/dibujo";
import { idDeProceso } from "@/lib/diagramas/revisar";

const PROCESO = "Admisión de un estudiante nuevo";
const ID = idDeProceso(PROCESO);

const CARRILES: Carril[] = [
  { id: "familia", nombre: "Familia" },
  { id: "admisiones", nombre: "Admisiones" },
  { id: "direccion", nombre: "Dirección académica" },
  { id: "escolar", nombre: "Sistema escolar", sistema: "Sistema escolar" },
  { id: "hubspot", nombre: "HubSpot", sistema: "HubSpot" },
];

const PASOS_HOY: PasoDibujado[] = [
  {
    id: "h1",
    tipo: "inicio",
    texto: "Pide información del colegio",
    carril: "familia",
    col: 0,
  },
  {
    id: "h2",
    tipo: "paso",
    texto: "Anota a la familia en Excel",
    carril: "admisiones",
    col: 1,
    traba: { n: 1, texto: "Un Excel por persona" },
  },
  {
    id: "h3",
    tipo: "paso",
    texto: "Responde y agenda la visita",
    carril: "admisiones",
    col: 2,
    traba: { n: 2, texto: "Tarda 3 días" },
  },
  {
    id: "h4",
    tipo: "paso",
    texto: "Visita y hace la prueba",
    carril: "familia",
    col: 3,
    traba: { n: 3, texto: "4 de 10 no llegan" },
  },
  {
    id: "h5",
    tipo: "decision",
    texto: "¿Aprueba la prueba?",
    carril: "direccion",
    col: 4,
  },
  {
    id: "h6",
    tipo: "paso",
    texto: "Avisa a la familia",
    carril: "admisiones",
    col: 5,
  },
  {
    id: "h7",
    tipo: "fin",
    texto: "Estudiante matriculado",
    carril: "admisiones",
    col: 5,
    fila: 1,
  },
];
const FLECHAS_HOY: Flecha[] = [
  { de: "h1", a: "h2" },
  { de: "h2", a: "h3" },
  { de: "h3", a: "h4" },
  { de: "h4", a: "h5" },
  { de: "h5", a: "h7", rotulo: "Sí" },
  { de: "h5", a: "h6", rotulo: "No", salida: "arriba" },
];

const PASOS_FUTURO: PasoDibujado[] = [
  {
    id: "f1",
    tipo: "inicio",
    texto: "Pide información del colegio",
    carril: "familia",
    col: 0,
  },
  {
    id: "f2",
    tipo: "paso",
    texto: "Responde con la agenda de visitas",
    carril: "hubspot",
    col: 1,
    cambio: { n: 1, tipo: "Nuevo" },
  },
  {
    id: "f3",
    tipo: "paso",
    texto: "Llama a quien no agenda",
    carril: "admisiones",
    col: 2,
    cambio: { n: 2, tipo: "Nuevo" },
  },
  {
    id: "f4",
    tipo: "paso",
    texto: "Recuerda la visita un día antes",
    carril: "hubspot",
    col: 2,
    cambio: { n: 3, tipo: "Nuevo" },
  },
  {
    id: "f5",
    tipo: "paso",
    texto: "Visita y hace la prueba",
    carril: "familia",
    col: 3,
  },
  {
    id: "f6",
    tipo: "decision",
    texto: "¿Aprueba la prueba?",
    carril: "direccion",
    col: 4,
    cambio: { n: 4, tipo: "Cambia" },
  },
  {
    id: "f7",
    tipo: "fin",
    texto: "Queda matriculado, con su cobro",
    carril: "escolar",
    col: 5,
    cambio: { n: 5, tipo: "Cambia" },
  },
  {
    id: "f8",
    tipo: "paso",
    texto: "Le escribe de nuevo en mayo",
    carril: "hubspot",
    col: 5,
    cambio: { n: 6, tipo: "Nuevo" },
  },
];
const FLECHAS_FUTURO: Flecha[] = [
  { de: "f1", a: "f2" },
  { de: "f2", a: "f4" },
  { de: "f2", a: "f3", rotulo: "Aparte", salida: "arriba", punteada: true },
  { de: "f3", a: "f5" },
  { de: "f4", a: "f5" },
  { de: "f5", a: "f6" },
  { de: "f6", a: "f7", rotulo: "Sí" },
  { de: "f6", a: "f8", rotulo: "No", salida: "abajo" },
];

function mapa(caso: "proceso-hoy" | "proceso-futuro", sufijo: string, copia = false): string {
  const { svg, leyenda } =
    caso === "proceso-hoy"
      ? dibujarProceso({
          caso,
          titulo: "Cómo funciona hoy la admisión",
          carriles: CARRILES,
          pasos: PASOS_HOY,
          flechas: FLECHAS_HOY,
          sufijo,
        })
      : dibujarProceso({
          caso,
          titulo: "Cómo va a funcionar la admisión",
          carriles: CARRILES,
          pasos: PASOS_FUTURO,
          flechas: FLECHAS_FUTURO,
          sufijo,
        });
  return figura(caso, svg, leyenda, ` data-proceso="${ID}"${copia ? ` data-copia="lado-a-lado"` : ""}`);
}

/* ── Pestaña 1 · El proceso ─────────────────────────────────────────────── */

const laFicha = ficha({
  clave: "ficha-del-proceso",
  nombre: "La ficha del proceso",
  palabras: ["ficha", "dueño", "empieza", "termina"],
  columna: "El proceso",
  titulo: "El proceso en siete datos",
  bajada: "Quién responde por él, dónde empieza y termina, y cómo sabemos si funciona.",
  filas: [
    {
      dato: "Dueño",
      valor: "Mariela Rojas, directora de admisiones",
      obligatorio: { clave: "dueno", nombre: "el dueño del proceso" },
    },
    {
      dato: "Objetivo",
      valor: "Que cada familia que pide información reciba respuesta el mismo día y llegue a su visita, para que se matriculen más.",
    },
    {
      dato: "Empieza cuando",
      valor: "Una familia pide información del colegio, por WhatsApp o por el formulario de la web.",
      obligatorio: { clave: "inicio", nombre: "cuándo empieza" },
    },
    {
      dato: "Termina cuando",
      valor: "El estudiante queda matriculado, o la familia recibe la respuesta de la prueba.",
      obligatorio: { clave: "fin", nombre: "cuándo termina" },
    },
    {
      dato: "Quiénes participan",
      valor: "La familia · Admisiones · Dirección académica",
    },
    {
      dato: "Sistemas que usa",
      valor: "Excel y WhatsApp · el sistema escolar · HubSpot (al implementar)",
    },
    {
      dato: "Se mide con",
      valor: "Familias que se matriculan de cada 100 que piden información. Hoy: 22.",
      obligatorio: { clave: "medida", nombre: "cómo se mide" },
    },
  ],
});

const comoSeMide = objetivos({
  cabeza: { titulo: "Cómo sabremos que funciona" },
  objetivos: [
    {
      objetivo: "Que se matriculen más familias",
      comoSeMide: "Matriculadas de cada 100 que piden información",
      hoy: "22",
      meta: "30",
      paraCuando: "Admisiones de 2027",
      origen: "Acordado",
    },
    {
      objetivo: "Responder el mismo día",
      comoSeMide: "Horas entre la pregunta y la respuesta",
      hoy: "3 días",
      meta: "Menos de 1 hora",
      paraCuando: "Al encender HubSpot",
      origen: "Acordado",
    },
    {
      objetivo: "Que lleguen a su visita",
      comoSeMide: "Familias que llegan, de cada 10 que agendan",
      hoy: "6",
      meta: "8",
      paraCuando: "Admisiones de 2027",
      origen: "Supuesto",
    },
  ],
  nota: "La meta del tercer objetivo es un supuesto: se confirma con la decisión 2.",
});

const faltaConfirmar = decisiones({
  cabeza: {
    rotulo: "Lo que falta confirmar",
    titulo: "Tres cosas que decide el colegio",
    bajada: "Mientras no se decidan, el mapa de cómo va a funcionar queda como borrador.",
  },
  decisiones: [
    {
      pregunta: "1 · ¿Quién llama a la familia que no agenda?",
      queSePasa: "HubSpot le crea la tarea a alguien de Admisiones a los dos días. Falta decidir a quién: a la persona que la atendió o a una sola encargada.",
      propuesta: "A una sola encargada, para que nadie se quede sin llamar.",
      decide: "Mariela Rojas",
      paraCuando: "la validación del mapa",
      bloquea: false,
    },
    {
      pregunta: "2 · ¿Cuántas visitas se agendan por día?",
      queSePasa: "La agenda en línea muestra solo los espacios que Admisiones puede atender. Define cuántas familias llegan por semana.",
      decide: "Admisiones",
      paraCuando: "antes de encender la agenda",
      bloquea: true,
    },
    {
      pregunta: "3 · ¿Qué datos pasan de HubSpot al sistema escolar al matricular?",
      queSePasa: "Al aprobar la prueba, HubSpot manda la matrícula al sistema escolar. Falta la lista de datos y quién manda en cada uno.",
      decide: "Dirección y TI del colegio",
      paraCuando: "[[Fecha]]",
      bloquea: true,
    },
  ],
});

/** Solo para el equipo: de dónde sale cada traba y cada cambio. Va dentro de «Dónde se traba»: el cliente ve la sección. */
const DE_DONDE_SALE = `<div data-interno="De dónde sale cada traba y cada cambio">
${subRotulo("De dónde sale cada traba y cada cambio")}
${tabla(
  [{ texto: "Qué", ancho: "22%" }, { texto: "Lo que se dijo, tal cual", ancho: "50%" }, "Quién y dónde"],
  [
    ["Traba 1 · Un Excel por persona", "«cada una tiene su hoja y si se enferma nadie sabe a quién llamar»", "Mariela Rojas · Reunión de procesos, 3 nov"],
    ["Traba 2 · Tarda 3 días", "«a veces contestamos al tercer día, cuando ya fueron a otro colegio»", "Mariela Rojas · Reunión de procesos, 3 nov"],
    ["Traba 3 · 4 de 10 no llegan", "«de cada diez que agendan, cuatro no se presentan»", "Dirección académica · Diagnóstico, 10 nov"],
    ["Cambio 5 · La matrícula llega sola", "«lo ideal es que no tengamos que volver a digitar la matrícula»", "TI del colegio · Diagnóstico, 10 nov"],
  ],
)}
${nota(
  "Cada cita se comprueba con verificar_cita y va como la escribió la transcripción. Para que quepa en seis columnas, en el mapa de hoy «Matricula al estudiante» va como el final, y «Avisa a la familia» y el final comparten la columna: son los dos caminos de la decisión.",
)}
</div>`;

/* ── Pestaña 2 · Hoy ───────────────────────────────────────────────────── */

const COLUMNAS_DE_PASOS = [
  { texto: "#", ancho: "5%" },
  { texto: "Paso", ancho: "27%" },
  { texto: "Quién", ancho: "17%" },
  { texto: "Con qué", ancho: "17%" },
  "Lo que pasa al siguiente",
] as const;
const COLUMNAS_DE_DECISIONES = [
  { texto: "Pregunta", ancho: "26%" },
  { texto: "Quién decide", ancho: "18%" },
  { texto: "Con qué criterio", ancho: "22%" },
  { texto: "Si sí", ancho: "17%" },
  "Si no",
] as const;

const mapaHoy = propia({
  clave: "mapa-de-hoy",
  nombre: "El mapa de hoy",
  palabras: ["mapa", "hoy", "diagrama"],
  cabeza: {
    rotulo: "El mapa de hoy",
    titulo: "Cómo funciona hoy la admisión",
    bajada: "De izquierda a derecha, quién hace cada paso. Los números rojos son dónde se traba.",
  },
  cuerpo: mapa("proceso-hoy", "hoy"),
});

const dondeSeTraba = propia({
  clave: "donde-se-traba",
  nombre: "Dónde se traba",
  palabras: ["traba", "dolor", "problema"],
  cabeza: {
    rotulo: "Dónde se traba",
    titulo: "Tres puntos donde se traba",
    bajada: "Cada número es el del mapa.",
  },
  cuerpo: [
    tabla(
      [
        { texto: "#", ancho: "5%" },
        { texto: "Dónde", ancho: "21%" },
        { texto: "Qué pasa", ancho: "40%" },
        { texto: "A quién le cuesta", ancho: "16%" },
        { texto: "Origen", ancho: "18%" },
      ],
      [
        [
          "1",
          "Anota a la familia en Excel",
          "Cada persona de Admisiones lleva su propia hoja: si falta, nadie sabe a quién llamar.",
          "Admisiones",
          origen("Acordado", "Reunión de procesos, 3 nov"),
        ],
        [
          "2",
          "Responde y agenda la visita",
          "La respuesta tarda hasta tres días, y para entonces la familia ya visitó otro colegio.",
          "Las familias y Admisiones",
          origen("Acordado", "Reunión de procesos, 3 nov"),
        ],
        [
          "3",
          "Visita y hace la prueba",
          "4 de cada 10 familias que agendan no llegan, y nadie les vuelve a escribir.",
          "Admisiones",
          origen("Acordado", "Diagnóstico, 10 nov"),
        ],
        [
          "—",
          "Estudiante matriculado",
          "Admisiones vuelve a digitar la matrícula en el sistema escolar. Se resuelve en la intención «Ver a cada familia completa».",
          "Admisiones y Cobro",
          origen("Acordado", "Diagnóstico, 10 nov"),
        ],
      ],
    ),
    DE_DONDE_SALE,
  ].join("\n"),
});

const pasosDeHoy = propia({
  clave: "pasos-de-hoy",
  nombre: "Los pasos de hoy",
  palabras: ["pasos", "información"],
  cabeza: {
    rotulo: "Los pasos y lo que pasa entre ellos",
    titulo: "Siete pasos, todos a mano",
    bajada: "Qué hace cada quien, con qué sistema y qué le pasa al siguiente paso.",
  },
  cuerpo: tabla(COLUMNAS_DE_PASOS, [
    ["1", "Pide información del colegio", "Familia", "WhatsApp o la web", "El grado que busca y cómo contactarla"],
    ["2", "Anota a la familia en Excel", "Admisiones", "Excel", "La familia, en la hoja de quien la atendió"],
    ["3", "Responde y agenda la visita", "Admisiones", "WhatsApp y correo", "La fecha de la visita"],
    ["4", "Visita y hace la prueba", "Familia", "—", "El resultado de la prueba, en papel"],
    ["5", "¿Aprueba la prueba?", "Dirección académica", "—", "Sí: la carta de aceptación · No: el aviso"],
    ["6", "Avisa a la familia", "Admisiones", "Correo", "—"],
    ["7", "Matricula al estudiante", "Admisiones", "Sistema escolar", "La matrícula y el primer cobro"],
  ]),
});

const decisionesDeHoy = propia({
  clave: "decisiones-de-hoy",
  nombre: "Las decisiones de hoy",
  palabras: ["decisión", "criterio"],
  cabeza: {
    rotulo: "Las decisiones",
    titulo: "Una decisión, en papel",
    bajada: "Quién la toma y con qué criterio.",
  },
  cuerpo: tabla(COLUMNAS_DE_DECISIONES, [
    ["¿Aprueba la prueba?", "Dirección académica", "La nota de la prueba y la entrevista", "Admisiones matricula", "Admisiones avisa a la familia"],
  ]),
});

/* ── Pestaña 3 · Cómo va a funcionar ────────────────────────────────────── */

const mapaFuturo = propia({
  clave: "mapa-de-como-va-a-funcionar",
  nombre: "El mapa de cómo va a funcionar",
  palabras: ["mapa", "futuro", "después", "diagrama"],
  cabeza: {
    rotulo: "El mapa de cómo va a funcionar",
    titulo: "Cómo va a funcionar la admisión",
    bajada: "Los mismos carriles que hoy. Los números azules son lo que cambia; un paso sin marca queda igual.",
  },
  cuerpo: mapa("proceso-futuro", "futuro"),
});

const queCambia = propia({
  clave: "que-cambia",
  nombre: "Qué cambia",
  palabras: ["cambia", "cambio", "antes", "ahora"],
  cabeza: {
    rotulo: "Qué cambia",
    titulo: "Seis cambios frente a hoy",
    bajada: "Cada número es el del mapa, con lo que reemplaza, dónde vive en HubSpot y quién lo hace.",
  },
  cuerpo: tabla(
    [
      { texto: "#", ancho: "4%" },
      { texto: "Cambio", ancho: "17%" },
      { texto: "Antes", ancho: "15%" },
      { texto: "Ahora", ancho: "20%" },
      { texto: "Dónde vive en HubSpot", ancho: "16%" },
      { texto: "Lo hace", ancho: "12%" },
      { texto: "Origen", ancho: "16%" },
    ],
    [
      [
        "1",
        "HubSpot responde con la agenda",
        "Admisiones contestaba en tres días",
        "La familia recibe al instante los horarios para agendar",
        "Formulario, correo y agenda de visitas",
        "Smarteam",
        origen("Acordado", "Diagnóstico, 10 nov"),
      ],
      [
        "2",
        "Admisiones llama a quien no agenda",
        "Nadie volvía a escribir",
        "A los dos días sin agendar, HubSpot le crea la tarea",
        "Tareas · Negocios de admisión",
        "Admisiones",
        origen("Supuesto"),
      ],
      [
        "3",
        "HubSpot recuerda la visita",
        "La familia no recibía recordatorio",
        "Un correo y un WhatsApp un día antes",
        "Workflow de la visita",
        "Smarteam",
        origen("Acordado", "Diagnóstico, 10 nov"),
      ],
      [
        "4",
        "La decisión queda en HubSpot",
        "En papel",
        "Dirección marca el resultado en el negocio",
        "Negocios · Pipeline de admisión",
        "Dirección académica",
        origen("Acordado", "Diagnóstico, 10 nov"),
      ],
      [
        "5",
        "La matrícula llega sola",
        "Admisiones la digitaba",
        "Al aprobar, la matrícula y el cobro pasan al sistema escolar",
        "La integración con el sistema escolar",
        "TI del colegio y Smarteam",
        origen("Acordado", "Diagnóstico, 10 nov"),
      ],
      [
        "6",
        "HubSpot vuelve a escribir en mayo",
        "Solo se avisaba que no",
        "La familia entra a la campaña del próximo año",
        "Listas · Workflow de reingreso",
        "Smarteam",
        origen("Supuesto"),
      ],
    ],
  ),
});

const pasosDelFuturo = propia({
  clave: "pasos-de-como-va-a-funcionar",
  nombre: "Los pasos de cómo va a funcionar",
  palabras: ["pasos", "información"],
  cabeza: {
    rotulo: "Los pasos y lo que pasa entre ellos",
    titulo: "Ocho pasos, la mitad los hace HubSpot",
    bajada: "Qué hace cada quien, con qué sistema y qué le pasa al siguiente paso.",
  },
  cuerpo: tabla(COLUMNAS_DE_PASOS, [
    ["1", "Pide información del colegio", "Familia", "La web o WhatsApp", "El grado que busca y cómo contactarla"],
    ["2", "Responde con la agenda de visitas", "HubSpot", "HubSpot", "Los horarios libres"],
    ["3", "Llama a quien no agenda", "Admisiones", "HubSpot", "La visita agendada"],
    ["4", "Recuerda la visita un día antes", "HubSpot", "HubSpot", "La familia, avisada"],
    ["5", "Visita y hace la prueba", "Familia", "—", "El resultado de la prueba"],
    ["6", "¿Aprueba la prueba?", "Dirección académica", "HubSpot", "Sí: la matrícula · No: la campaña del próximo año"],
    ["7", "Queda matriculado, con su cobro", "Sistema escolar", "La integración", "—"],
    ["8", "Le escribe de nuevo en mayo", "HubSpot", "HubSpot", "—"],
  ]),
});

const decisionesDelFuturo = propia({
  clave: "decisiones-de-como-va-a-funcionar",
  nombre: "Las decisiones de cómo va a funcionar",
  palabras: ["decisión", "criterio"],
  cabeza: {
    rotulo: "Las decisiones",
    titulo: "La misma decisión, en HubSpot",
    bajada: "Quién la toma y con qué criterio.",
  },
  cuerpo: tabla(COLUMNAS_DE_DECISIONES, [
    [
      "¿Aprueba la prueba?",
      "Dirección académica",
      "La nota de la prueba y la entrevista",
      "La matrícula pasa sola al sistema escolar",
      "Entra a la campaña del próximo año",
    ],
  ]),
});

const dejaDeHacerse = propia({
  clave: "lo-que-deja-de-hacerse",
  nombre: "Lo que deja de hacerse",
  palabras: ["se va", "deja de"],
  cabeza: {
    rotulo: "Lo que deja de hacerse",
    titulo: "Tres pasos que se van",
    bajada: "Ya no hacen falta con HubSpot.",
  },
  cuerpo: tabla(
    [{ texto: "Lo que se hacía", ancho: "34%" }, "Por qué ya no"],
    [
      ["Anota a la familia en Excel", "El formulario la crea en HubSpot, con su grado y su origen."],
      ["Responde y agenda la visita", "HubSpot responde al instante con la agenda."],
      ["Matricula al estudiante", "La matrícula pasa sola al sistema escolar al aprobar la prueba."],
    ],
  ),
});

/* ── Pestaña 4 · Lado a lado ───────────────────────────────────────────── */

const tachado = (s: string) => `<s style="color:#5F6A88">${s}</s>`;
const n = (x: number, color: "rojo" | "azul") =>
  `<b style="display:inline-flex;align-items:center;justify-content:center;width:20px;height:20px;border-radius:50%;font-size:11px;color:#ffffff;background:${color === "rojo" ? "#B42318" : "#0B58D3"};margin-left:4px">${x}</b>`;

const carrilPorCarril = propia({
  clave: "carril-por-carril",
  nombre: "Carril por carril",
  palabras: ["comparar", "lado a lado", "carril"],
  cabeza: {
    rotulo: "Lado a lado",
    titulo: "Carril por carril, hoy y cómo va a funcionar",
    bajada: "Los números rojos son dónde se traba hoy; los azules, lo que cambia.",
  },
  cuerpo: [
    tabla(
      [{ texto: "Carril", ancho: "18%" }, { texto: "Hoy", ancho: "41%" }, "Cómo va a funcionar"],
      [
        ["Familia", `Pide información y espera; 4 de 10 no llegan a la visita ${n(3, "rojo")}`, "Pide información y agenda sola su visita"],
        [
          "Admisiones",
          `Anota en su Excel ${n(1, "rojo")}, responde en tres días ${n(2, "rojo")} y digita la matrícula`,
          `Solo llama a quien no agenda ${n(2, "azul")}`,
        ],
        ["Dirección académica", "Decide en papel", `Decide en HubSpot ${n(4, "azul")}`],
        ["Sistema escolar", "No participa: Admisiones digita la matrícula", `Recibe la matrícula y el cobro ${n(5, "azul")}`],
        ["HubSpot", "No participa", `Responde ${n(1, "azul")}, recuerda ${n(3, "azul")} y vuelve a escribir en mayo ${n(6, "azul")}`],
      ],
    ),
    subRotulo("En números"),
    tabla(
      [{ texto: "Qué", ancho: "18%" }, { texto: "Hoy", ancho: "41%" }, "Cómo va a funcionar"],
      [
        ["Pasos", "7", "8 (la mitad los hace HubSpot)"],
        ["Decisiones a mano", "1", "0 (la misma, en HubSpot)"],
        ["Dónde se traba", "3 puntos", "Ninguno previsto; se mide en las admisiones de 2027"],
        ["Sistemas", "Excel, WhatsApp y el sistema escolar", "HubSpot y el sistema escolar"],
        ["Matriculadas de cada 100", "22", "Meta: 30"],
        ["Lo que se va", `${tachado("Anota a la familia en Excel")} · ${tachado("Responde y agenda la visita")} · ${tachado("Matricula al estudiante")}`, "—"],
      ],
    ),
  ].join("\n"),
});

const losDosMapas = propia({
  clave: "los-dos-mapas",
  nombre: "Los dos mapas",
  palabras: ["mapas", "comparar"],
  cabeza: {
    rotulo: "Los dos mapas",
    titulo: "Los mismos carriles, a la misma escala",
    bajada: "Arriba, hoy; abajo, cómo va a funcionar.",
  },
  cuerpo: [subRotulo("Hoy"), mapa("proceso-hoy", "hoy-b", true), subRotulo("Cómo va a funcionar"), mapa("proceso-futuro", "futuro-b", true)].join("\n"),
});

export const PROCESO_DE_NEGOCIO: DefDePlantilla = {
  slug: "proceso",
  nombre: "Proceso",
  paraQue:
    "Mapear un proceso de un cliente o de Smarteam con la misma estructura: dueño, inicio y fin, pasos, decisiones, sistemas, dónde se traba y cómo se mide, en su versión de hoy y la de cómo va a funcionar, con sus diagramas y lado a lado.",
  tipoArtefacto: "claude-document",
  titulo: `${PROCESO} · Colegio Los Robles`,
  ejemplo: {
    cliente: "Colegio Los Robles",
    texto:
      "Colegio Los Robles es un colegio inventado: 900 estudiantes, admisiones todo el año y un sistema escolar propio. Las personas también son inventadas.",
  },
  pie: `Proceso · ${PROCESO} · Colegio Los Robles`,
  vistas: [
    {
      id: "proceso",
      pestana: "El proceso",
      nota: "Borrador para validar",
      portada: {
        clave: "portada-del-proceso",
        nombre: "Portada",
        palabras: ["proceso"],
        ceja: "Proceso · Colegio Los Robles",
        titulo: PROCESO,
        bajada: "Que cada familia que pide información reciba respuesta el mismo día y llegue a su visita, para que se matriculen más.",
        caja: {
          rotulo: "Cómo se mide",
          valor: "22 de 100",
          nota: "Familias que se matriculan de cada 100 que preguntan",
        },
        etiquetas: {
          items: ["Excel", "WhatsApp", "Sistema escolar", "HubSpot"],
        },
        cifras: [
          { rotulo: "Pasos hoy", valor: "7" },
          { rotulo: "Dónde se traba", valor: "3" },
          { rotulo: "Cambios", valor: "6" },
          { rotulo: "Por confirmar", valor: "3" },
        ],
      },
      secciones: [laFicha, comoSeMide, faltaConfirmar],
    },
    {
      id: "hoy",
      pestana: "Hoy",
      portada: {
        clave: "portada-de-hoy",
        nombre: "Portada de hoy",
        ceja: "Cómo funciona hoy",
        titulo: "Hoy, la respuesta tarda tres días",
        bajada: "Cada persona de Admisiones anota a las familias en su propio Excel, y 4 de cada 10 que agendan no llegan a su visita.",
        caja: { rotulo: "Dónde se traba", valor: "3 puntos" },
        cifras: [
          { rotulo: "Pasos", valor: "7" },
          { rotulo: "Decisiones a mano", valor: "1" },
          { rotulo: "Sistemas", valor: "3" },
          { rotulo: "Se matriculan", valor: "22 de 100" },
        ],
      },
      secciones: [mapaHoy, dondeSeTraba, pasosDeHoy, decisionesDeHoy],
    },
    {
      id: "como-va-a-funcionar",
      pestana: "Cómo va a funcionar",
      portada: {
        clave: "portada-de-como-va-a-funcionar",
        nombre: "Portada de cómo va a funcionar",
        ceja: "Cómo va a funcionar",
        titulo: "HubSpot responde al instante y recuerda la visita",
        bajada: "La familia agenda sola, Admisiones solo llama a quien no agenda y la matrícula pasa sola al sistema escolar.",
        caja: { rotulo: "Lo que cambia", valor: "6 cambios" },
        cifras: [
          { rotulo: "Pasos", valor: "8" },
          { rotulo: "Decisiones a mano", valor: "0" },
          { rotulo: "Sistemas", valor: "2" },
          { rotulo: "Dejan de hacerse", valor: "3" },
        ],
      },
      secciones: [mapaFuturo, queCambia, pasosDelFuturo, decisionesDelFuturo, dejaDeHacerse],
    },
    {
      id: "lado-a-lado",
      pestana: "Lado a lado",
      portada: {
        clave: "portada-de-lado-a-lado",
        nombre: "Portada de lado a lado",
        ceja: "Hoy y cómo va a funcionar",
        titulo: "El mismo proceso, antes y después",
        bajada: "Qué hace cada quien hoy y qué va a hacer, carril por carril, con los dos mapas a la misma escala.",
        caja: { rotulo: "Responder", valor: "3 días → 1 hora" },
        cifras: [
          { rotulo: "Pasos", valor: "7 → 8" },
          { rotulo: "Dónde se traba", valor: "3 → 0" },
          { rotulo: "Sistemas", valor: "3 → 2" },
          { rotulo: "Se matriculan", valor: "22 → 30" },
        ],
      },
      secciones: [carrilPorCarril, losDosMapas],
    },
  ],
  instrucciones: {
    queEs:
      "El mapa de un proceso, siempre con la misma estructura: la ficha (dueño, objetivo, cuándo empieza y termina, quiénes participan, sistemas y cómo se mide), cómo funciona hoy (con dónde se traba), cómo va a funcionar (con lo que cambia) y los dos lado a lado. Sirve igual para un proceso de un cliente que para uno interno de Smarteam (en ese caso, el «cliente» del primer carril es quien pide el proceso).",
    pedido: "mapea el proceso de admisión de Colegio Los Robles",
    proyecto: "Usa el proyecto donde se trabaja ese proceso; si la cuenta tiene varios, pregunta cuál.",
    fuentes: [
      "**El método de diagramas** (`metodo_de_diagramas`, con caso proceso-hoy, proceso-futuro y lado-a-lado): pídelo SIEMPRE antes de dibujar y síguelo al pie de la letra.",
      "**Los procesos de la cuenta** (`procesos_e_intenciones`): si el proceso ya está, su id (va en data-proceso, en cada diagrama) y si ya tiene un documento: entonces se le suma una versión a ese, no se hace otro.",
      "**El mapa de Procesos de Nexus** (`documento` con tipo procesos): los pasos, los carriles y las trabas que Nexus ya tiene. Partes de ahí y lo completas con las reuniones.",
      "**Las reuniones donde se habló del proceso** (`buscar_en_reuniones`, `leer_reunion`): cómo funciona hoy, dónde se traba (con la frase de quién lo dijo) y lo que se acordó para después.",
      "**Los resultados del proyecto** (`memoria_de_la_cuenta`): la medida del proceso sale de ahí cuando el proceso la mueve.",
    ],
    deNexus: [
      "El id del proceso (data-proceso): el de `procesos_e_intenciones`. Si el proceso no está, el nombre en minúsculas, sin tildes y con guiones («admision-de-un-estudiante-nuevo»).",
      "Los pasos y las trabas que ya están en el mapa de Procesos de la cuenta, con su estado (borrador, revisado o validado): no los cambies sin decirlo en el resumen.",
      "La medida y su número de hoy: solo si se dijo en una reunión o está en los resultados del proyecto. Si no, el hueco [[Falta el dato]].",
    ],
    comoSeLlena: [
      "Las tablas primero: los pasos (quién, con qué y lo que pasa al siguiente), las decisiones, dónde se traba y qué cambia. El diagrama sale de las tablas, no al revés.",
      "Los diagramas se dibujan con el método de `metodo_de_diagramas`, con data-metodo igual a su versión: mismas medidas, mismas formas, mismos colores y la leyenda con sus palabras. Antes de mostrarlos, pásales la lista de revisión del método.",
      'Hoy y cómo va a funcionar llevan los mismos carriles, en el mismo orden. En «Lado a lado» van las copias de los dos mapas, con data-copia="lado-a-lado".',
      "Cada traba dibujada tiene su fila en «Dónde se traba» con su origen; cada cambio, su fila en «Qué cambia» con lo que reemplaza, dónde vive en HubSpot y quién lo hace.",
      "Lo que nadie confirmó va como «Supuesto» y a «Lo que falta confirmar». El dueño y la medida no se inventan: si no se dijeron, son la primera decisión.",
      "Si el proceso solo se va a mapear como funciona hoy, quita la pestaña «Cómo va a funcionar» y «Lado a lado», y dilo en el resumen.",
    ],
    resumen:
      "un resumen corto (el proceso, su dueño, cuántos pasos, trabas y cambios, lo que falta confirmar y lo que no encontraste), y el documento. Después de subirlo, `procesos_e_intenciones` debe mostrar el proceso con sus dos diagramas.",
  },
};
