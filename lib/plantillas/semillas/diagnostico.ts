/**
 * lib/plantillas/semillas/diagnostico.ts — la semilla de «Diagnóstico del proyecto» (11 dic). PURO.
 *
 * Por qué esta plantilla primero: en producción la gente corrige a mano el 27 % de lo que la IA escribe en el diagnóstico
 * (medido para el pedido del 11 dic). Por eso cada hallazgo trae su evidencia (la cita y la reunión) y su chip de origen,
 * «Qué miramos y con qué fuentes» abre el documento, y lo que nadie dijo queda como «Supuesto» o como una decisión. Las
 * claves de las secciones propias son las del Diagnóstico del motor (components/landing/configs/diagnostico.defs.ts).
 */
import type { DefDePlantilla } from "../armar";
import {
  aprobacion,
  avance,
  conObligatorio,
  decisiones,
  despuesDe,
  fechaDespuesDe,
  mono,
  nivelEnLaEscala,
  objetivos,
  origen,
  propia,
  proximosPasos,
  rayas,
  tabla,
  type Origen,
} from "../secciones";

const hallazgo = (codigo: string, titulo: string, que: string, evidencia: string, fuente: string, o: Origen) =>
  `<div class="tarjeta">
<div style="display:flex;justify-content:space-between;gap:8px;align-items:flex-start"><b>${mono(codigo)} ${titulo}</b>${origen(o)}</div>
<div class="texto">${que}</div>
<div class="texto" style="border-left:3px solid #D9E0EC;padding-left:12px;font-style:italic">${evidencia}</div>
<div class="pie"><span>${fuente}</span></div>
</div>`;

export const DIAGNOSTICO: DefDePlantilla = {
  slug: "diagnostico",
  nombre: "Diagnóstico del proyecto",
  paraQue: "Qué encontramos en la operación del cliente, por qué pasa, dónde está en la escala y qué hacemos con esto.",
  tipoArtefacto: "diagnosis",
  titulo: "Diagnóstico · Distribuidora Altamira",
  ejemplo: {
    cliente: "Distribuidora Altamira",
    texto: "Distribuidora Altamira es una empresa inventada: vende materiales de construcción a ferreterías, con 6 vendedores en la calle. Las personas también son inventadas.",
  },
  leyendaDeChips: true,
  indice: true,
  pie: "Diagnóstico · Distribuidora Altamira · versión 1",
  vistas: [
    {
      id: "diagnostico-vista",
      pestana: "El diagnóstico",
      portada: {
        clave: "diagnostico",
        nombre: "Portada",
        palabras: ["diagnostico"],
        ceja: "Diagnóstico · Distribuidora Altamira",
        titulo: "Los pedidos llegan por WhatsApp y nadie sabe cuánto se va a vender este mes",
        bajada:
          "Seis vendedores llevan sus clientes en el celular. Cuando uno se va, se lleva la cartera; cuando gerencia pregunta por el mes, la respuesta llega el día 5 del siguiente. Esto es lo que vimos, por qué pasa y por dónde empezar.",
        caja: {
          rotulo: "Fecha del diagnóstico",
          valor: "18 nov",
          nota: "Con 4 reuniones",
          obligatorio: { clave: "fecha-del-diagnostico", nombre: "la fecha del diagnóstico", patron: fechaDespuesDe("fecha del diagnostico") },
        },
        etiquetas: { items: ["Ventas en la calle", "Pedidos por WhatsApp", "ERP Odoo", "Sales Hub Professional"] },
      },
      secciones: [
        propia({
          clave: "contexto_alcance",
          nombre: "Qué miramos y con qué fuentes",
          palabras: ["fuentes"],
          cabeza: {
            rotulo: "Cómo hicimos este diagnóstico",
            titulo: "Qué miramos y con qué fuentes",
            bajada: "Todo lo que sigue sale de estas reuniones. Lo que nadie dijo está marcado como «Supuesto».",
          },
          cuerpo: [
            tabla(
              [{ texto: "Reunión", ancho: "34%" }, { texto: "Fecha", ancho: "14%" }, "Quiénes estuvieron", { texto: "De qué sirvió", ancho: "30%" }],
              [
                ["Diagnóstico comercial", "4 nov", "Rosa Quesada (gerente comercial), 2 vendedores", "Cómo se vende y se cotiza hoy"],
                ["Recorrido con un vendedor", "6 nov", "Mario Fallas (vendedor de la zona norte)", "El día a día en la calle, con el celular en la mano"],
                ["Finanzas y ERP", "11 nov", "Julia Mora (contadora), TI externo", "Qué vive en Odoo y qué no"],
                ["Cierre con gerencia", "18 nov", "Esteban Altamira (gerente general), Rosa Quesada", "Lo que más le duele a la dirección"],
              ],
            ),
            rayas([
              { titulo: "Lo que miramos", texto: "Ventas a ferreterías: de la visita del vendedor al pedido facturado." },
              { titulo: "Lo que no miramos", texto: "La bodega, las compras a proveedores y el mostrador de la tienda." },
            ]),
          ].join("\n"),
        }),
        propia({
          clave: "situacion_actual",
          nombre: "Cómo opera hoy",
          palabras: ["opera hoy", "situacion"],
          cabeza: { rotulo: "La situación actual", titulo: "Cómo vende hoy Altamira" },
          cuerpo: tabla(
            [{ texto: "Paso", ancho: "18%" }, "Cómo se hace hoy", "Lo que se pierde", { texto: "Cómo va", ancho: "14%" }],
            [
              ["Visitar al cliente", "Cada vendedor decide su ruta; la lista de clientes vive en su celular.", "Nadie sabe a quién no se visitó en un mes.", avance("Roto hoy")],
              ["Tomar el pedido", "Por WhatsApp o en una libreta; el vendedor lo pasa a Odoo en la noche.", "Pedidos que llegan tarde o con errores de código.", avance("Pendiente", "Por revisar")],
              ["Cotizar", "En Excel, con una lista de precios que cambia cada mes.", "Cotizaciones con precios viejos.", avance("Roto hoy")],
              ["Ver el mes", "La contadora arma el reporte desde Odoo el día 5.", "Gerencia decide con un mes de atraso.", avance("Roto hoy")],
            ],
          ),
        }),
        propia({
          clave: "desafio",
          nombre: "Desafío principal",
          palabras: ["desafio"],
          cabeza: { rotulo: "El desafío principal", titulo: "Que la cartera sea de la empresa, no del vendedor" },
          cuerpo: `${conObligatorio(
            { clave: "desafio", nombre: "el desafío principal" },
            `<p style="margin:0;border-left:4px solid #0B58D3;padding:4px 0 4px 18px;font-size:20px;font-weight:600;line-height:1.45;max-width:62ch">Hoy la relación con cada ferretería vive en el celular de un vendedor. Mientras sea así, no se puede planear el mes ni cuidar a un cliente cuando el vendedor falta.</p>`,
          )}
<p class="nota" style="padding-left:22px">Esteban Altamira, en el cierre con gerencia del 18 nov: «Cuando se fue Pablo perdimos 40 clientes y nos enteramos tres meses después».</p>`,
        }),
        propia({
          clave: "causa_raiz",
          nombre: "Qué explica estos resultados",
          palabras: ["causa", "hallazgo"],
          cabeza: {
            rotulo: "Lo que encontramos",
            titulo: "Qué explica estos resultados",
            bajada: "Cada hallazgo con la evidencia que lo respalda. Los códigos (F1, F2…) son los que usan la Planificación y los informes.",
          },
          cuerpo: `<div class="tarjetas">
${hallazgo("F1", "La lista de clientes no está en ningún sistema", "Odoo tiene a quién se le factura, pero no quién atiende a cada ferretería ni cuándo se la visitó.", "«Mi lista de clientes es mi WhatsApp; si cambio de teléfono, empiezo de cero.»", "Mario Fallas · Recorrido con un vendedor, 6 nov", "Acordado")}
${hallazgo("F2", "El pedido se escribe dos veces", "Se toma por WhatsApp y se vuelve a escribir en Odoo en la noche: un 1 de cada 10 llega con un código equivocado.", "«Corrijo pedidos todas las mañanas antes de facturar.»", "Julia Mora · Finanzas y ERP, 11 nov", "Acordado")}
${hallazgo("F3", "No hay seguimiento de las cotizaciones", "Una cotización enviada no tiene dueño ni fecha: si el cliente no responde, se olvida.", "Nadie lo midió; lo deducimos de que no existe un registro de cotizaciones.", "Sin cita: se valida con Rosa Quesada", "Supuesto")}
</div>`,
        }),
        nivelEnLaEscala({
          cabeza: { titulo: "Dónde está Altamira en la escala", bajada: "La Escala de Rendimiento de Smarteam mide cada área de 1 (Deficiente) a 5 (Óptimo)." },
          areas: [
            {
              area: "Ventas en la calle",
              nivel: "Inicial",
              porQue: "Hay método en cada vendedor, no en la empresa.",
              funciona: ["Los vendedores conocen a fondo a sus clientes", "Visitan cada semana a los 50 más grandes"],
              loFrena: ["La cartera vive en el celular de cada vendedor", "No hay ruta ni frecuencia de visita acordada"],
            },
            {
              area: "Pedidos y cotización",
              nivel: "Deficiente",
              porQue: "Cada pedido se escribe dos veces y las cotizaciones no tienen seguimiento.",
              funciona: ["La facturación en Odoo es ordenada"],
              loFrena: ["El pedido se pasa a mano de WhatsApp a Odoo", "La lista de precios vive en un Excel"],
            },
          ],
        }),
        objetivos({
          objetivos: [
            { objetivo: "Que cada ferretería tenga dueño y fecha de visita", comoSeMide: "Clientes con vendedor y visita en los últimos 30 días", hoy: "Sin medir todavía", meta: "90 %", paraCuando: "Marzo", origen: "Acordado" },
            { objetivo: "Saber a mitad de mes cuánto se va a vender", comoSeMide: "Pronóstico del mes contra lo facturado", hoy: "No existe", meta: "±10 %", paraCuando: "Abril", origen: "Propuesta" },
            { objetivo: "Que ninguna cotización se quede sin respuesta", comoSeMide: "Cotizaciones con seguimiento en 3 días", hoy: "Sin medir todavía", meta: "80 %", paraCuando: "Marzo", origen: "Supuesto" },
          ],
        }),
        propia({
          clave: "gap_analysis",
          nombre: "La brecha y lo que cuesta hoy",
          palabras: ["brecha", "cuesta"],
          cabeza: { rotulo: "De hoy a donde quieres llegar", titulo: "La brecha y lo que cuesta hoy" },
          cuerpo: tabla(
            [{ texto: "Hoy", ancho: "30%" }, { texto: "Lo que falta", ancho: "34%" }, "Lo que cuesta hoy"],
            [
              ["La cartera vive en el celular del vendedor", "Cada ferretería en HubSpot, con su vendedor y sus visitas", "40 clientes perdidos cuando se fue un vendedor (dato de gerencia)"],
              ["El pedido se escribe dos veces", "El pedido se toma una vez y llega a Odoo", "Una mañana a la semana de la contadora corrigiendo pedidos"],
              ["El mes se conoce el día 5 del siguiente", "Un panel con lo cotizado, lo ganado y lo que falta", "[[Falta el dato: cuánto se vende de menos por decidir tarde]]"],
            ],
          ),
        }),
        propia({
          clave: "acciones",
          nombre: "Acciones coherentes",
          palabras: ["acciones"],
          cabeza: {
            rotulo: "Qué hacemos con esto",
            titulo: "Las acciones, en orden",
            bajada: "Cada acción ataca un hallazgo y mueve un objetivo. La Planificación las detalla con sus mismos códigos.",
          },
          cuerpo: tabla(
            [{ texto: "Código", ancho: "10%" }, "Acción", { texto: "Ataca", ancho: "10%" }, { texto: "Mueve", ancho: "12%" }, { texto: "Origen", ancho: "14%" }],
            [
              [mono("AC-01"), "Cada ferretería en HubSpot con su vendedor, su ruta y sus visitas", "F1", "OBJ-01", origen("Acordado")],
              [mono("AC-02"), "Cotizar desde HubSpot con la lista de precios vigente y seguimiento a los 3 días", "F3", "OBJ-03", origen("Propuesta")],
              [mono("AC-03"), "El pedido se toma una vez y viaja a Odoo", "F2", "OBJ-02", origen("Propuesta")],
            ],
          ),
        }),
        decisiones({
          cabeza: { titulo: "Lo que tiene que decidir Altamira" },
          decisiones: [
            {
              pregunta: "¿Las ferreterías se reparten por zona o por tamaño?",
              queSePasa: "Por zona, cada vendedor hace menos kilómetros. Por tamaño, los clientes grandes tienen a los vendedores con más experiencia.",
              propuesta: "por zona, con los 20 clientes más grandes asignados a Rosa.",
              decide: "Gerencia comercial",
              paraCuando: "el 2 dic",
              bloquea: true,
            },
          ],
        }),
        proximosPasos({
          pasos: [
            { que: "Revisar este diagnóstico con gerencia", detalle: "Ajustar lo que no cuadre y decidir el reparto de la cartera.", quien: "Altamira y Smarteam", cuando: "2 dic" },
            { que: "Juntar la lista de clientes de cada vendedor", detalle: "Un Excel por vendedor, con la columna de la última visita.", quien: "Rosa Quesada", cuando: "6 dic" },
            { que: "Armar la planificación", detalle: "Las acciones AC-01 a AC-03, con lo que se configura en HubSpot.", quien: "Smarteam", cuando: "10 dic" },
          ],
        }),
        aprobacion({
          cabeza: { titulo: "Revisado y aprobado", bajada: "Con tu visto bueno, armamos la planificación sobre este diagnóstico." },
          pasos: [
            { quien: "Lo preparó", nombre: "[[Nombre]] · CSE", estado: "hecho", cuando: "[[Fecha]]" },
            { quien: "Lo validó", nombre: "La CSL de Smarteam", estado: "hecho", cuando: "[[Fecha]]" },
            {
              quien: "Lo aprueba",
              nombre: "[[Nombre y cargo]]",
              estado: "pendiente",
              cuando: "[[Fecha]]",
              nota: "Por Distribuidora Altamira",
              obligatorio: { clave: "quien-aprueba", nombre: "quién aprueba el diagnóstico", patron: despuesDe("lo aprueba") },
              delCliente: true,
            },
            { quien: "Sigue", nombre: "La planificación", estado: "despues", cuando: "Al aprobarse" },
          ],
        }),
      ],
    },
  ],
  instrucciones: {
    queEs:
      "Es el diagnóstico del proyecto: qué encontramos en la operación del cliente, por qué pasa, dónde está en la Escala de Rendimiento, qué objetivos con número nos ponemos y qué acciones siguen. Lo lee el cliente (su gerencia la primera) y de él sale la Planificación, con los mismos códigos (F1, OBJ-01, AC-01).",
    pedido: "arma el diagnóstico de Distribuidora Altamira",
    proyecto: "Usa el proyecto de implementación (Customer Success); si la cuenta tiene varios, pregunta cuál.",
    fuentes: [
      "**Las reuniones de diagnóstico y de descubrimiento** del proyecto (búscalas con `reuniones` y `buscar_en_reuniones` por «diagnóstico», «procesos», «cómo venden»). Cada hallazgo sale de ahí, con su cita textual y la reunión.",
      "**El handoff** (`documento` con tipo handoff): lo vendido manda en el alcance y en lo que queda fuera.",
      "**La escala publicada** (`documento` con tipo la_escala), si la cuenta la tiene: el nivel de cada área sale de ahí, tal cual.",
      "**El diagnóstico que ya está en Nexus** (`documento` con tipo diagnostico), si lo hay: lo corregido a mano por el equipo manda sobre lo que escribió la IA.",
    ],
    deNexus: [
      "El nivel de cada área: de lo publicado de La escala. Si no está publicado, no lo pongas: «Falta medirlo».",
      "Quiénes estuvieron en cada reunión y su fecha: de la herramienta `reuniones`.",
      "Las personas del cliente y de Smarteam: de `negocios_y_personas` y de la memoria de la cuenta.",
    ],
    comoSeLlena: [
      "Cada hallazgo lleva la cita textual (compruébala con `verificar_cita`) y quién la dijo en qué reunión. Si no hay cita, es «Supuesto» y dice con quién se valida.",
      "Un número que nadie dijo no se inventa: «Sin medir todavía», o el hueco [[Falta el dato: …]] si hay que pedirlo (con un hueco, Nexus no deja mostrárselo al cliente). Nada de porcentajes inventados para que la tabla se vea llena.",
      "Las palabras del cliente, no las nuestras: si dicen «pedido», no escribas «orden de venta».",
      "Nada de precios ni montos del contrato.",
    ],
    resumen:
      "un resumen corto (el desafío en una línea, los hallazgos con su fuente, los supuestos que quedaron sin cita y lo que no encontraste) y el documento.",
  },
};
