/**
 * lib/plantillas/semillas/entrega-e-informe-de-avance.ts — la semilla de «Entrega e informe de avance» (11 dic). PURO.
 *
 * Una sola plantilla para los dos momentos: el informe de avance (a mitad del proyecto, cada mes o al cerrar una fase) y la
 * entrega (al terminar). Las 8 que se hicieron en producción llegaron al cliente: es un documento que se lee. Lo que cambia
 * entre los dos momentos lo dice la portada (el corte) y las instrucciones (qué secciones sobran en un informe de avance).
 * «Riesgos y pendientes del cliente» es el bloque común «Lo que necesitamos de ti».
 */
import type { DefDePlantilla } from "../armar";
import { aprobacion, avance, cargaDeDatos, decisiones, despuesDe, fechaDespuesDe, nivelEnLaEscala, objetivos, propia, proximosPasos, rayas, tabla, tarjetas } from "../secciones";

export const ENTREGA_E_INFORME_DE_AVANCE: DefDePlantilla = {
  slug: "entrega-e-informe-de-avance",
  nombre: "Entrega e informe de avance",
  paraQue: "Cómo va el proyecto (a mitad de camino) o qué quedó (al terminar): objetivos con su número, avance por frente, lo que necesitamos del cliente y lo que sigue.",
  tipoArtefacto: "delivery",
  titulo: "Informe de avance · Óptica Visión Clara",
  ejemplo: {
    cliente: "Óptica Visión Clara",
    texto: "Óptica Visión Clara es una empresa inventada: 12 ópticas, citas para examen de la vista y venta de lentes. Las personas también son inventadas.",
  },
  pie: "Informe de avance · Óptica Visión Clara",
  vistas: [
    {
      id: "informe",
      pestana: "El informe",
      portada: {
        clave: "portada",
        nombre: "Portada",
        palabras: ["avance", "entrega"],
        ceja: "Informe de avance · Óptica Visión Clara",
        titulo: "Las citas ya se agendan solas; falta que las ópticas confirmen en HubSpot",
        bajada:
          "Vamos en la semana 7 de 12. El agendamiento en línea y los recordatorios están andando; el seguimiento a quien no compró lentes arranca cuando las ópticas marquen la visita.",
        caja: {
          rotulo: "Corte al",
          valor: "30 nov",
          nota: "Semana 7 de 12",
          obligatorio: { clave: "corte", nombre: "la fecha de corte del informe", patron: fechaDespuesDe("corte al|entregado el|fecha de entrega") },
        },
        cifras: [
          { rotulo: "Objetivos en camino", valor: "2 de 3" },
          { rotulo: "Frentes listos", valor: "2 de 4" },
          { rotulo: "Pendientes del cliente", valor: "2" },
        ],
      },
      secciones: [
        propia({
          clave: "resumen",
          nombre: "En pocas palabras",
          palabras: ["resumen", "pocas palabras"],
          cabeza: { rotulo: "En pocas palabras", titulo: "Lo que pasó este mes" },
          cuerpo: rayas([
            { titulo: "Lo que se logró", texto: "El 64 % de las citas ya se agenda en línea, y los recordatorios por WhatsApp bajaron las ausencias." },
            { titulo: "Lo que preocupa", texto: "Solo 5 de las 12 ópticas marcan en HubSpot si la persona llegó: sin eso no hay seguimiento." },
            { titulo: "Lo que sigue", texto: "Capacitar a las 7 ópticas que faltan y prender el seguimiento a quien no compró lentes." },
          ]),
        }),
        objetivos({
          variante: "resultado",
          objetivos: [
            { objetivo: "Que las citas se agenden en línea", comoSeMide: "Citas agendadas en el sitio sobre el total", alEmpezar: "0 %", hoy: "64 %", meta: "60 %", comoVa: avance("Listo", "Cumplido") },
            { objetivo: "Bajar las ausencias", comoSeMide: "Citas sin llegar sobre las agendadas", alEmpezar: "22 %", hoy: "15 %", meta: "10 %", comoVa: avance("En curso") },
            { objetivo: "Venderle lentes a quien se examinó", comoSeMide: "Exámenes que terminan en compra", alEmpezar: "Sin medir todavía", hoy: "Sin medir todavía", meta: "45 %", comoVa: avance("Pendiente", "Atrasado") },
          ],
          nota: "«Sin medir todavía»: las ópticas todavía no marcan la compra en HubSpot (ver «Lo que necesitamos de ti»).",
        }),
        propia({
          clave: "avance_por_frente",
          nombre: "Avance por frente",
          palabras: ["frente"],
          cabeza: { rotulo: "Cómo va cada frente", titulo: "Avance por frente" },
          cuerpo: tabla(
            [{ texto: "Frente", ancho: "20%" }, "Qué se hizo", "Qué falta", { texto: "Cómo va", ancho: "14%" }],
            [
              ["Agendamiento en línea", "El calendario de las 12 ópticas en el sitio, con su formulario.", "—", avance("Listo")],
              ["Recordatorios", "WhatsApp un día antes y dos horas antes de la cita.", "—", avance("Listo")],
              ["Registro de la visita", "La propiedad «Llegó a la cita» y la vista para cada óptica.", "Que las 7 ópticas restantes la usen.", avance("En curso")],
              ["Seguimiento a quien no compró", "El correo y la tarea para el asesor, listos.", "Se prende cuando las ópticas marquen la visita.", avance("Pendiente")],
            ],
          ),
        }),
        propia({
          clave: "logros",
          nombre: "Lo que ya funciona",
          palabras: ["logro", "funciona"],
          cabeza: { rotulo: "Lo que ya funciona", titulo: "Lo que ya puedes ver en HubSpot" },
          cuerpo: tarjetas([
            { titulo: "Cada cita es un registro", texto: "Con la óptica, el tipo de examen y si la persona llegó.", pie: "<b>Dónde:</b> Contactos › Citas" },
            { titulo: "Las ausencias, por óptica", texto: "Un panel con las citas de la semana y cuántas no llegaron.", pie: "<b>Dónde:</b> Informes › Citas por óptica" },
          ]),
        }),
        cargaDeDatos({
          cabeza: { rotulo: "Riesgos y pendientes", bajada: "Lo que depende de tu equipo para seguir avanzando." },
          pedidos: [
            { queHaceFalta: "Que las 7 ópticas restantes marquen la visita en HubSpot", quienLoEntrega: "Gerentes de óptica", paraCuando: "15 dic", queFrena: "El seguimiento a quien no compró lentes", estado: avance("Pendiente", "Atrasado") },
            { queHaceFalta: "La lista de precios de lentes de 2027", quienLoEntrega: "[[Nombre]]", paraCuando: "[[Fecha]]", queFrena: "Las cotizaciones desde HubSpot", estado: avance("Pendiente") },
          ],
        }),
        decisiones({
          decisiones: [
            {
              pregunta: "¿El seguimiento lo hace la óptica o un equipo central?",
              queSePasa: "En la óptica conocen a la persona; un equipo central llama más y mide mejor.",
              propuesta: "un equipo central de dos personas, con la óptica en copia.",
              decide: "Gerencia de operaciones",
              paraCuando: "el 10 dic",
              bloquea: true,
            },
          ],
        }),
        nivelEnLaEscala({
          cabeza: { titulo: "Cómo se movió en la escala", bajada: "Se mide al empezar y al entregar. En un informe de avance, va solo si se volvió a medir." },
          areas: [
            {
              area: "Atención de citas",
              nivel: "Funcional",
              porQue: "Subió de Inicial: las citas tienen un proceso y un registro.",
              funciona: ["Agendamiento en línea en las 12 ópticas", "Recordatorios automáticos"],
              loFrena: ["La visita no se marca en todas las ópticas"],
            },
          ],
        }),
        propia({
          clave: "recomendaciones",
          nombre: "Recomendaciones",
          palabras: ["recomend", "provecho"],
          cabeza: { rotulo: "Cómo sacarle más provecho", titulo: "Recomendaciones" },
          cuerpo: rayas([
            { titulo: "Una persona dueña de las citas", texto: "Alguien que revise cada lunes el panel de ausencias con cada óptica." },
            { titulo: "Medir la venta de lentes", texto: "Marcar la compra en la cita: es el número que más le importa a la gerencia." },
          ]),
        }),
        proximosPasos({
          pasos: [
            { que: "Capacitar a las 7 ópticas que faltan", detalle: "Una sesión de 45 minutos por grupo de óptica.", quien: "Smarteam", cuando: "Semana del 8 dic" },
            { que: "Decidir quién hace el seguimiento", quien: "Gerencia de operaciones", cuando: "10 dic" },
            { que: "Prender el seguimiento a quien no compró", detalle: "El correo y la tarea del asesor.", quien: "Smarteam", cuando: "15 dic" },
          ],
        }),
        aprobacion({
          cabeza: { rotulo: "Recibido", titulo: "A quién se entrega", bajada: "En una entrega, este paso cierra el proyecto." },
          pide: "Para cerrar, necesitamos que lo recibas",
          pasos: [
            { quien: "Lo preparó", nombre: "[[Nombre]] · CSE", estado: "hecho", cuando: "[[Fecha]]" },
            { quien: "Lo revisó", nombre: "La CSL de Smarteam", estado: "hecho", cuando: "[[Fecha]]" },
            {
              quien: "Lo recibe",
              nombre: "[[Nombre y cargo]]",
              estado: "pendiente",
              cuando: "[[Fecha]]",
              nota: "Por Óptica Visión Clara",
              obligatorio: { clave: "quien-recibe", nombre: "quién recibe el informe", patron: despuesDe("lo recibe") },
              delCliente: true,
            },
          ],
        }),
      ],
    },
  ],
  instrucciones: {
    queEs:
      "Sirve para dos momentos: el informe de avance (a mitad del proyecto: cada mes o al cerrar una fase) y la entrega (al terminar). Dice cómo van los objetivos con su número, qué se hizo en cada frente, qué necesitamos del cliente y qué sigue. Lo lee la gerencia del cliente: es lo que más llega al cliente de todo lo que hace Nexus.",
    pedido: "arma el informe de avance de Óptica Visión Clara",
    proyecto: "Usa el proyecto en curso (o el que se entrega); si la cuenta tiene varios, pregunta cuál.",
    fuentes: [
      "**El cronograma** (`documento` con tipo cronograma): en qué semana va el proyecto, qué fases están listas y cuáles atrasadas.",
      "**Los objetivos del diagnóstico o del kickoff** (`documento` con tipo diagnostico o kickoff): son los mismos, con su número al empezar.",
      "**Las reuniones del periodo** (desde el último informe o desde el kickoff, con `reuniones`): lo que se hizo, lo que se acordó y lo que preocupa.",
      "**Las tareas abiertas del proyecto** (`tareas`) y la memoria de la cuenta: lo pendiente del cliente y de Smarteam.",
    ],
    deNexus: [
      "La semana en que va el proyecto y el estado de cada fase: del cronograma. No los calcules.",
      "Los números de los objetivos: solo los que se dijeron en una reunión o están en el diagnóstico. Si no hay: «Sin medir todavía» si de verdad no se mide, o el hueco [[Falta el dato]] si hay que pedirlo (con un hueco, Nexus no deja mostrárselo al cliente).",
      "El nivel en la escala: de lo publicado de La escala.",
    ],
    comoSeLlena: [
      "En un informe de avance la portada dice «Corte al» y la semana; en una entrega, «Entregado el» y la fecha. Lo demás es igual.",
      "En un informe de avance, quita «Cómo se movió en la escala» si no se volvió a medir, y «Recomendaciones» si todavía no hay qué recomendar.",
      "El título de la portada es la noticia del periodo, en una línea: lo que el gerente tiene que saber aunque no lea lo demás.",
      "Un atraso se dice con su causa y con lo que hace falta para destrabarlo (casi siempre, una fila de «Lo que necesitamos de ti»). Sin culpas.",
      "Nada de precios, montos del contrato ni horas consumidas.",
    ],
    resumen: "un resumen corto (la noticia del periodo, cómo va cada objetivo, los atrasos con su causa y lo que no encontraste) y el documento.",
  },
};
