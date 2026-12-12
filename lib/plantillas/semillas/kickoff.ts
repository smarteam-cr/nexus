/**
 * lib/plantillas/semillas/kickoff.ts — la semilla del «Kickoff» (11 dic). PURO.
 *
 * El documento más usado, y la mitad de él son datos de Nexus que Claude no debe inventar: la fecha de arranque, las fases
 * con sus semanas, el equipo y lo vendido. Por eso las instrucciones nombran de dónde sale cada uno, y lo que no está queda
 * como hueco [[ ]]. Las claves de las secciones propias son las del Kickoff del motor
 * (components/landing/configs/kickoff.defs.ts). No lleva aprobación: un kickoff se presenta, no se aprueba.
 */
import type { DefDePlantilla } from "../armar";
import { avance, cargaDeDatos, fechaDespuesDe, objetivos, propia, proximosPasos, rayas, tabla, tarjetas } from "../secciones";

const persona = (nombre: string, rol: string, haceQue: string) => `<div><b>${nombre}</b> · ${rol}<span class="sub" style="display:block;font-size:13px;color:#5F6A88">${haceQue}</span></div>`;

export const KICKOFF: DefDePlantilla = {
  slug: "kickoff",
  nombre: "Kickoff",
  paraQue: "La presentación del arranque del proyecto: objetivos, alcance, fases, equipo, cómo trabajamos y lo que necesitamos del cliente.",
  tipoArtefacto: "kickoff",
  titulo: "Kickoff · Transportes Del Valle",
  ejemplo: {
    cliente: "Transportes Del Valle",
    texto: "Transportes Del Valle es una empresa inventada: carga refrigerada entre Costa Rica y Panamá, con un equipo de ventas de 5 personas. Las personas también son inventadas.",
  },
  indice: true,
  pie: "Kickoff · Transportes Del Valle",
  vistas: [
    {
      id: "kickoff-vista",
      pestana: "El kickoff",
      portada: {
        clave: "bienvenida",
        nombre: "¡Arranquemos juntos!",
        palabras: ["arranquemos", "bienvenid"],
        ceja: "Kickoff · Transportes Del Valle",
        titulo: "¡Arranquemos juntos! Doce semanas para que cada cotización tenga dueño",
        bajada:
          "Hoy las cotizaciones de carga viven en el correo de cada vendedor. Al terminar, cada una estará en HubSpot con su seguimiento, y vas a ver cada lunes cuánto se cotizó y cuánto se cerró.",
        caja: {
          rotulo: "Arrancamos",
          valor: "8 dic",
          nota: "Terminamos el 6 mar",
          obligatorio: { clave: "fecha-de-arranque", nombre: "la fecha de arranque", patron: fechaDespuesDe("arrancamos( el)?") },
        },
        etiquetas: { items: ["Sales Hub Professional", "Smart CRM", "Integración con el correo"] },
        cifras: [
          { rotulo: "Semanas", valor: "12" },
          { rotulo: "Fases", valor: "4" },
          { rotulo: "Sesiones con tu equipo", valor: "10" },
        ],
      },
      secciones: [
        objetivos({
          cabeza: { rotulo: "Para qué hacemos esto", titulo: "Objetivos del proyecto" },
          objetivos: [
            { objetivo: "Que cada cotización tenga dueño y seguimiento", comoSeMide: "Cotizaciones con próxima tarea", hoy: "Sin medir todavía", meta: "90 %", paraCuando: "Marzo", origen: "Acordado" },
            { objetivo: "Responder más rápido una solicitud de carga", comoSeMide: "Horas hasta la primera cotización", hoy: "24 h", meta: "4 h", paraCuando: "Marzo", origen: "Acordado" },
          ],
        }),
        propia({
          clave: "alcance",
          nombre: "Alcance: qué incluye",
          palabras: ["alcance", "incluye"],
          cabeza: { rotulo: "Lo que vamos a hacer", titulo: "Alcance: qué incluye y qué no" },
          cuerpo: rayas([
            { titulo: "Qué incluye", texto: "Sales Hub con el pipeline de cotizaciones de carga, la conexión con el correo de los 5 vendedores, los informes de ventas y la capacitación." },
            { titulo: "Qué no incluye", texto: "La integración con el sistema de tracking de los camiones y el marketing por correo." },
            { titulo: "Lo que vas a tener al final", texto: "Un HubSpot donde cada solicitud de carga entra, se cotiza y se sigue, con un panel de ventas para la gerencia." },
          ]),
        }),
        propia({
          clave: "cronograma",
          nombre: "Cronograma del proyecto",
          palabras: ["cronograma", "fases"],
          cabeza: { rotulo: "Las fases", titulo: "Cronograma del proyecto", bajada: "Las fechas son las del cronograma del proyecto en Nexus." },
          cuerpo: tabla(
            [{ texto: "Fase", ancho: "22%" }, { texto: "Semanas", ancho: "16%" }, "Qué pasa", { texto: "Al terminar", ancho: "24%" }],
            [
              ["Diagnóstico", "8 dic – 19 dic", "Entendemos cómo cotizan hoy y qué quieren medir.", "El diagnóstico, para tu visto bueno"],
              ["Planificación", "5 ene – 16 ene", "Diseñamos el pipeline, las propiedades y los informes.", "La planificación aprobada"],
              ["Configuración", "19 ene – 13 feb", "Configuramos HubSpot y conectamos el correo.", "HubSpot listo para probar"],
              ["Capacitación y salida", "16 feb – 6 mar", "Capacitamos a tu equipo y acompañamos las primeras semanas.", "Tu equipo cotizando en HubSpot"],
            ],
          ),
        }),
        propia({
          clave: "como_trabajamos",
          nombre: "Cómo trabajamos",
          palabras: ["como trabajamos", "sesion"],
          cabeza: { rotulo: "Cómo trabajamos", titulo: "Cada semana, una sesión y un avance que puedes ver" },
          cuerpo: tarjetas([
            { titulo: "Una sesión por semana", texto: "Una hora con tu equipo para decidir y revisar. Te llega el resumen ese mismo día." },
            { titulo: "Lo que decides, por escrito", texto: "Cada decisión queda en el documento de la fase, con quién la tomó." },
            { titulo: "Un informe al cerrar cada fase", texto: "Cómo van los objetivos, qué se hizo y qué necesitamos de ti." },
          ]),
        }),
        propia({
          clave: "equipo",
          nombre: "El equipo del proyecto",
          palabras: ["equipo"],
          cabeza: { rotulo: "Quiénes somos", titulo: "El equipo del proyecto" },
          cuerpo: `<div class="tarjetas">
<div class="tarjeta"><div class="sub-rotulo" style="margin-top:0">Transportes Del Valle</div><div style="display:flex;flex-direction:column;gap:8px;font-size:14px;color:#3B4668">${persona("Carolina Vargas", "Gerente comercial", "Decide y aprueba cada fase")}${persona("Luis Herrera", "Vendedor sénior", "Prueba lo que configuramos")}</div></div>
<div class="tarjeta"><div class="sub-rotulo" style="margin-top:0">Smarteam</div><div style="display:flex;flex-direction:column;gap:8px;font-size:14px;color:#3B4668">${persona("[[Nombre]]", "Customer Success", "Lleva el proyecto y las sesiones")}${persona("[[Nombre]]", "Consultor", "Configura HubSpot")}</div></div>
</div>`,
        }),
        cargaDeDatos({
          cabeza: { rotulo: "Lo que necesitamos de tu equipo", bajada: "Para arrancar sin esperas. Cada fila dice quién lo entrega y para cuándo." },
          pedidos: [
            { queHaceFalta: "Acceso de superadministrador a HubSpot", quienLoEntrega: "Carolina Vargas", paraCuando: "8 dic", queFrena: "Toda la configuración", estado: avance("Pendiente") },
            { queHaceFalta: "Una hora a la semana del equipo de ventas", quienLoEntrega: "Carolina Vargas", paraCuando: "Desde el 8 dic", queFrena: "Las sesiones de diagnóstico", estado: avance("Pendiente", "Por confirmar") },
            { queHaceFalta: "Las cotizaciones abiertas en Excel", columnas: ["Cliente *", "Ruta *", "Monto", "Fecha de envío *", "Vendedor *"], quienLoEntrega: "Luis Herrera", paraCuando: "19 dic", queFrena: "Arrancar el pipeline con lo que ya está en curso", estado: avance("Pendiente") },
          ],
        }),
        propia({
          clave: "canales",
          nombre: "Canales de atención",
          palabras: ["canales", "pides"],
          cabeza: { rotulo: "Cómo nos pides cosas", titulo: "Canales de atención" },
          cuerpo: tabla(
            [{ texto: "Para qué", ancho: "28%" }, "Por dónde", { texto: "Quién responde", ancho: "20%" }, { texto: "En cuánto", ancho: "16%" }],
            [
              ["Una duda del proyecto", "El grupo de WhatsApp del proyecto", "Tu CSE", "El mismo día hábil"],
              ["Algo que no funciona en HubSpot", "soporte@ (escrito como texto, sin enlace)", "Soporte de Smarteam", "4 horas hábiles"],
              ["Mover una sesión", "Correo a tu CSE", "Tu CSE", "Un día hábil"],
            ],
          ),
        }),
        proximosPasos({
          pasos: [
            { que: "Darnos acceso a HubSpot", quien: "Carolina Vargas", cuando: "8 dic" },
            { que: "Primera sesión de diagnóstico", detalle: "Cómo cotizan hoy, con dos vendedores.", quien: "Smarteam y tu equipo", cuando: "10 dic" },
            { que: "Mandar las cotizaciones abiertas", quien: "Luis Herrera", cuando: "19 dic" },
          ],
        }),
      ],
    },
  ],
  instrucciones: {
    queEs:
      "Es la presentación del arranque del proyecto, la que el CSE muestra en la reunión de kickoff y le queda al cliente: para qué hacemos esto, qué incluye, las fases con sus fechas, quiénes somos, cómo trabajamos y lo que necesitamos de su equipo para arrancar.",
    pedido: "arma el kickoff de Transportes Del Valle",
    proyecto: "Usa el proyecto que arranca; si la cuenta tiene varios, pregunta cuál.",
    fuentes: [
      "**El handoff** (`documento` con tipo handoff y la reunión de handoff): lo vendido, el alcance, lo que queda fuera y los objetivos que se prometieron.",
      "**El cronograma del proyecto** (`documento` con tipo cronograma): las fases y sus fechas.",
      "**El kickoff que ya está en Nexus** (`documento` con tipo kickoff), si lo hay: parte de él.",
      "**Las reuniones de preventa** de la cuenta (`preventa` y `reuniones`): lo que le duele al cliente, en sus palabras.",
    ],
    deNexus: [
      "La fecha de arranque y la de cierre, las fases y sus semanas: SOLO del cronograma. Si el cronograma no existe, deja los huecos [[ ]] y dilo: nunca las calcules ni las deduzcas.",
      "El equipo de Smarteam y del cliente: de `negocios_y_personas` y de la memoria de la cuenta. Un nombre que no está queda como [[Nombre]].",
      "Lo que incluye y lo que no: de lo vendido (el handoff). No agregues nada que no se vendió.",
      "Los hubs y las sesiones: de lo vendido.",
    ],
    comoSeLlena: [
      "El tono es de bienvenida: claro, cálido y sin jerga. Es lo primero que el cliente lee de Smarteam después de firmar.",
      "Los objetivos llevan su número solo si se dijo; si no, «Sin medir todavía» (se mide en el diagnóstico).",
      "Los canales de atención son los de Smarteam: no inventes un correo ni un teléfono que no te hayan dado.",
      "Nada de precios ni montos del contrato.",
    ],
    resumen:
      "un resumen corto (los objetivos, las fases con sus fechas y de dónde las sacaste, el equipo, y los datos de Nexus que faltaron) y el documento.",
  },
};
