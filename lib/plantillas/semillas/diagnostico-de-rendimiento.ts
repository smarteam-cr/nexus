/**
 * lib/plantillas/semillas/diagnostico-de-rendimiento.ts — la semilla del «Diagnóstico de rendimiento» (11 dic). PURO.
 *
 * Es el documento de La escala de rendimiento de la preventa (DECISIONS «El Diagnóstico de rendimiento es el artefacto; la
 * escala es la regla de los niveles»: se llama Diagnóstico de rendimiento, nunca «Diagnóstico» a secas). Sigue el Resumen de
 * «La escala de una empresa en forma editorial» (15 nov): la tesis, lo que hicimos, la operación con dónde se traba hoy, una
 * fila por área con su nivel, lo que falta validar y por dónde empezar. Los niveles son los de la escala, con sus colores.
 */
import type { DefDePlantilla } from "../armar";
import { avance, nivelEnLaEscala, propia, proximosPasos, rayas, tabla } from "../secciones";

const paso = (n: number, texto: string, detalle: string, traba?: string) =>
  `<li><span class="num">${n}</span><span class="que"><b>${texto}</b><span>${detalle}</span></span><span class="cuando">${traba ? `${avance("Roto hoy")}<span style="max-width:30ch">${traba}</span>` : ""}</span></li>`;

export const DIAGNOSTICO_DE_RENDIMIENTO: DefDePlantilla = {
  slug: "diagnostico-de-rendimiento",
  nombre: "Diagnóstico de rendimiento",
  paraQue: "El resultado de La escala de rendimiento de una empresa: cómo opera hoy, dónde se traba y el nivel de cada área, para la preventa.",
  tipoArtefacto: "exploration",
  titulo: "Diagnóstico de rendimiento · Seguros Cordillera",
  ejemplo: {
    cliente: "Seguros Cordillera",
    texto: "Seguros Cordillera es una empresa inventada: corredora de seguros con 3 equipos (ventas, renovaciones y servicio). Las personas también son inventadas.",
  },
  pie: "Diagnóstico de rendimiento · Seguros Cordillera · Medido con la Escala de Rendimiento de Smarteam",
  vistas: [
    {
      id: "rendimiento",
      pestana: "El diagnóstico de rendimiento",
      portada: {
        clave: "diagnostico-de-rendimiento",
        nombre: "La tesis",
        palabras: ["rendimiento"],
        ceja: "Diagnóstico de rendimiento · Seguros Cordillera",
        titulo: "Venden bien; lo que se les escapa son las renovaciones",
        bajada:
          "El equipo de ventas tiene método y lo cumple. Las pólizas que vencen se avisan desde un Excel, y una de cada cinco se renueva con otra corredora sin que nadie la llame.",
        caja: {
          rotulo: "Nivel de hoy",
          valor: "Inicial",
          nota: "En la Escala de Rendimiento",
          obligatorio: { clave: "nivel", nombre: "el nivel en la escala", patron: "nivel de hoy (deficiente|inicial|funcional|eficiente|optimo)" },
        },
        etiquetas: { items: ["Ventas", "Renovaciones", "Servicio"] },
      },
      secciones: [
        propia({
          clave: "lo_que_hicimos",
          nombre: "Lo que hicimos",
          palabras: ["hicimos"],
          cabeza: { rotulo: "01 · Lo que hicimos", titulo: "Cómo lo medimos" },
          cuerpo: rayas([
            { titulo: "Las reuniones", texto: "Tres conversaciones de una hora: con la gerencia, con renovaciones y con servicio (12, 14 y 19 nov)." },
            { titulo: "Las personas", texto: "Andrea Solano (gerente general), Pablo Ruiz (renovaciones) y Karla Méndez (servicio)." },
            { titulo: "La regla", texto: "Cada área se mide con la Escala de Rendimiento de Smarteam: de Deficiente a Óptimo, con lo que funciona y lo que la frena." },
          ]),
        }),
        propia({
          clave: "la_operacion",
          nombre: "La operación",
          palabras: ["operacion", "se traba"],
          cabeza: { rotulo: "02 · La operación", titulo: "Cómo se renueva una póliza hoy, y dónde se traba", bajada: "Los pasos tal como nos los contaron. En rojo, dónde se traba hoy." },
          cuerpo: `<ol class="pasos">
${paso(1, "Un Excel avisa qué pólizas vencen", "Pablo lo actualiza cada lunes desde el sistema de la aseguradora.", "Si Pablo falta, nadie lo actualiza.")}
${paso(2, "Se llama al cliente 15 días antes", "Cada ejecutivo llama a los suyos.", "Una de cada cinco no se llama a tiempo.")}
${paso(3, "Se cotiza la renovación", "Con la aseguradora de siempre, y a veces con otra.")}
${paso(4, "El cliente firma", "Por correo; se archiva en la carpeta del cliente.")}
</ol>`,
        }),
        nivelEnLaEscala({
          cabeza: { rotulo: "03 · Cada área", titulo: "El nivel de cada área" },
          areas: [
            {
              area: "Ventas",
              nivel: "Funcional",
              porQue: "Tienen método y lo cumplen; falta medirlo.",
              funciona: ["Cada prospecto tiene un ejecutivo", "La cotización sale en 24 horas"],
              loFrena: ["No saben cuánto venden por canal"],
            },
            {
              area: "Renovaciones",
              nivel: "Deficiente",
              porQue: "Depende de un Excel y de una persona.",
              funciona: ["Pablo conoce a cada cliente grande"],
              loFrena: ["El aviso de vencimiento es manual", "Una de cada cinco pólizas se va sin una llamada"],
            },
            {
              area: "Servicio",
              nivel: "Inicial",
              porQue: "Responden, pero cada uno a su manera.",
              funciona: ["Responden el mismo día"],
              loFrena: ["Los reclamos viven en el correo de cada uno", "No saben cuántos reclamos tienen abiertos"],
            },
          ],
        }),
        propia({
          clave: "falta_validar",
          nombre: "Lo que falta validar",
          palabras: ["validar"],
          cabeza: { rotulo: "Lo que falta validar", titulo: "Lo que todavía no sabemos", bajada: "Nadie lo dijo con un número. Lo confirmamos antes de proponer." },
          cuerpo: tabla(
            [{ texto: "Qué", ancho: "34%" }, "Por qué importa", { texto: "Con quién", ancho: "22%" }],
            [
              ["Cuántas pólizas vencen al mes", "Dimensiona cuánto se pierde por no llamar a tiempo", "Pablo Ruiz"],
              ["Si la aseguradora entrega el vencimiento por un archivo", "Decide si el aviso puede ser automático", "[[Nombre]]"],
            ],
          ),
        }),
        proximosPasos({
          cabeza: { rotulo: "Por dónde empezar", titulo: "Por dónde empezar" },
          pasos: [
            { que: "Que el vencimiento avise solo", detalle: "Cada póliza con su fecha y una tarea 30 días antes, para su ejecutivo.", quien: "Smarteam", cuando: "Primer mes" },
            { que: "Los reclamos en un solo lugar", detalle: "Una bandeja para servicio, con cuántos hay abiertos.", quien: "Smarteam", cuando: "Segundo mes" },
            { que: "Confirmar los dos datos que faltan", quien: "Seguros Cordillera", cuando: "Antes de la propuesta" },
          ],
        }),
      ],
    },
  ],
  instrucciones: {
    queEs:
      "Es el resultado de La escala de rendimiento de una empresa, en la preventa: la tesis en una línea, lo que hicimos para medir, cómo opera hoy y dónde se traba, el nivel de cada área en la Escala de Rendimiento de Smarteam, lo que falta validar y por dónde empezar. Lo lee la gerencia del prospecto antes de la propuesta. Se llama «Diagnóstico de rendimiento», nunca «Diagnóstico» a secas.",
    pedido: "arma el diagnóstico de rendimiento de Seguros Cordillera",
    proyecto:
      "Es de la cuenta, no de un proyecto: si la cuenta no tiene proyecto, Nexus no te deja subirlo todavía (dilo y entrega el HTML para que la persona lo guarde).",
    fuentes: [
      "**Lo publicado de La escala** (`documento` con tipo la_escala): los niveles de cada área y lo que respondió el cliente. Manda sobre todo lo demás.",
      "**La preventa de la cuenta** (`preventa`): el contexto de la venta y la exploración.",
      "**Las reuniones de la exploración** (`reuniones` y `buscar_en_reuniones`): cómo opera hoy, en sus palabras, y dónde se traba.",
    ],
    deNexus: [
      "El nivel de cada área: de lo publicado de La escala, tal cual. Nunca lo subas ni lo bajes tú. Si un área no se midió, no va.",
      "Las personas y las fechas de las reuniones: de la herramienta `reuniones`.",
    ],
    comoSeLlena: [
      "Los niveles son solo cinco (Deficiente, Inicial, Funcional, Eficiente y Óptimo) con sus colores, en ese orden. El de la portada es el del área más débil, o el general si La escala lo da.",
      "«Dónde se traba hoy» va en el paso donde pasa, con el chip «Roto hoy» y la consecuencia en una línea.",
      "Lo que nadie dijo con un número va a «Lo que falta validar», con quién se confirma. Nada de cifras inventadas.",
      "Nada de precios: la propuesta comercial es otro documento.",
    ],
    resumen: "un resumen corto (la tesis, el nivel de cada área y de dónde salió, lo que falta validar y lo que no encontraste) y el documento.",
  },
};
