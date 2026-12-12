/**
 * lib/plantillas/semillas/diseno-de-integracion.ts — la semilla de «Diseño de la integración» (aprobada en Claude Design
 * el 4 dic, https://claude.ai/artifact/PLqKLmkd1MREJWjNkEGEHP; armada con las secciones comunes desde el 11 dic). PURO.
 *
 * Dos vistas: «Para el negocio» (sin jerga: Ventas, la dirección y el cliente) y «Para quien integra» (desarrollo). Lo que
 * antes era propio y hoy es un bloque común del catálogo: quién manda en cada dato (arquitectura, sin diagrama: la historia
 * ya dibuja los sistemas), lo que falta decidir, quién mueve cada etapa (pipelines, la variante en que la mueve un
 * sistema), las conexiones, «Los datos» de cada trama (propiedades por objeto, con «Viene de» y «Transformación»), lo que
 * tiene que entregar el cliente (lo que necesitamos de ti) y quién validó (la aprobación, con la escalera que antes estaba
 * en la portada).
 */
import type { DefDePlantilla } from "../armar";
import {
  aprobacion,
  arquitectura,
  avance,
  cargaDeDatos,
  conexiones,
  decisiones,
  despuesDe,
  fechaDespuesDe,
  mono,
  pipelines,
  propia,
  propiedades,
  rayas,
  sistema,
  tabla,
  tarjetas,
} from "../secciones";
import { DIAGRAMA_HISTORIA, DIAGRAMA_MODELO, DIAGRAMA_SECUENCIA_T1 } from "./integracion-diagramas";

const LEYENDA_DE_LA_HISTORIA = [
  ["#051849", "#ffffff", "Ana"],
  ["#127A6C", "#E3F3F0", "POS de las tiendas"],
  ["#2F5FD0", "#E7EDFB", "Tienda en línea"],
  ["#9A5B00", "#FDF1DC", "ERP"],
  ["#E0562F", "#FDEBE5", "HubSpot"],
]
  .map(([b, f, t]) => `<span><i style="border-color:${b};background:${f}"></i>${t}</span>`)
  .join("");

/** La frase que manda: la idea la lee el cliente; quién la dijo y en qué reunión es del equipo (12 dic). */
const cita = (texto: string, quien: string) =>
  `<p style="margin:0;border-left:4px solid #E8481C;padding:4px 0 4px 18px;font-size:20px;font-weight:600;line-height:1.45;max-width:60ch">${texto}</p>
<p class="nota" style="padding-left:22px" data-interno="De dónde salió la frase">${quien}</p>`;

const numeroGrande = (titulo: string, numero: string, texto: string, donde: string) =>
  `<div style="padding:20px;display:flex;flex-direction:column;gap:8px"><b style="font-size:17px">${titulo}</b><span style="font-family:'JetBrains Mono',ui-monospace,monospace;font-size:22px">${numero}</span><span style="font-size:14px;color:#3B4668">${texto}</span><span style="font-size:12px;font-weight:600;color:#0B58D3">${donde}</span></div>`;

const prueba = (n: number, haz: string, detalle: string, ves: string) =>
  `<li><span class="num">${n}</span><span class="que"><b>${haz}</b><span>${detalle}</span></span><span style="font-size:14px;color:#3B4668;background:#F3F6FB;border-radius:8px;padding:10px 12px;max-width:46ch">${ves}</span></li>`;

const casilla = (texto: string) =>
  `<li style="display:flex;gap:10px"><span style="flex:0 0 16px;height:16px;margin-top:4px;border:1.5px solid #5F6A88;border-radius:4px"></span><span>${texto}</span></li>`;

const dato = (rotulo: string, texto: string) =>
  `<div style="padding:12px 18px;border-right:1px solid #D9E0EC"><b style="display:block;font-size:11px;text-transform:uppercase;letter-spacing:.06em;color:#5F6A88">${rotulo}</b>${texto}</div>`;

const ejemploDelMensaje = (titulo: string, codigo: string) =>
  `<div style="flex:1 1 380px;min-width:0;padding:16px 18px;display:flex;flex-direction:column;gap:10px"><b style="font-size:12px;text-transform:uppercase;letter-spacing:.06em;color:#5F6A88">${titulo}</b><pre style="margin:0;font-family:'JetBrains Mono',ui-monospace,monospace;font-size:12px;line-height:1.55;background:#051849;color:#E4EBFF;padding:14px;border-radius:8px;overflow-x:auto;white-space:pre">${codigo}</pre></div>`;

const trama = (d: { id: string; titulo: string; estado: string; datos: string[]; secuencia?: string; notas: string[]; ejemplo: [string, string] }) =>
  `<article style="background:#ffffff;border:1px solid #D9E0EC;border-radius:12px;overflow:hidden;display:flex;flex-direction:column">
<div style="display:flex;flex-wrap:wrap;gap:10px 16px;align-items:center;padding:14px 18px;border-bottom:1px solid #D9E0EC"><span style="font-family:'JetBrains Mono',ui-monospace,monospace;font-size:13px;color:#0B58D3">${d.id}</span><h3 style="margin:0;font-size:18px">${d.titulo}</h3><span style="margin-left:auto">${d.estado}</span></div>
<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(220px,100%),1fr));border-bottom:1px solid #D9E0EC;font-size:14px;color:#3B4668">${d.datos.join("")}</div>
${d.secuencia ? `<div style="overflow-x:auto;border-bottom:1px solid #D9E0EC">${d.secuencia}</div>` : ""}
<div style="display:flex;flex-wrap:wrap">
<div style="flex:1 1 420px;min-width:0;padding:16px 18px;display:flex;flex-direction:column;gap:10px"><b style="font-size:12px;text-transform:uppercase;letter-spacing:.06em;color:#5F6A88">Lo que hay que saber</b><ul style="margin:0;padding-left:18px;font-size:14px;color:#3B4668;display:flex;flex-direction:column;gap:4px">${d.notas.map((n) => `<li>${n}</li>`).join("")}</ul></div>
${ejemploDelMensaje(d.ejemplo[0], d.ejemplo[1])}
</div>
</article>`;

const EJEMPLO_T1 = `POST …/ceiba/ventas
{
  "Id": "48213",
  "Store": "Z10",
  "ClosedAt": "2026-10-14T16:42:08-06:00",
  "Total": 1240.00,
  "Customer": {
    "Dpi": "2456 78901 0101",
    "Email": "ana.martinez@correo.com",
    "FirstName": "Ana",
    "LastName": "Martínez"
  },
  "Items": [
    { "Sku": "COC-SAR-28", "Qty": 1, "UnitPrice": 640.00 },
    { "Sku": "COC-OLL-24", "Qty": 1, "UnitPrice": 290.00 },
    { "Sku": "COC-PIN-01", "Qty": 1, "UnitPrice": 310.00 }
  ]
}`;

const EJEMPLO_T2 = `{
  "facturas": [{
    "U_FEL": "A-99812",
    "U_IdVentaPOS": "48213",
    "DocTotal": 1240.00,
    "VatSum": 132.86,
    "DocDate": "2026-10-14"
  }]
}`;

const FECHA_COMPROMETIDA = {
  clave: "fecha-comprometida",
  nombre: "la fecha comprometida",
  patron: fechaDespuesDe("fecha comprometida"),
};

export const DISENO_DE_INTEGRACION: DefDePlantilla = {
  slug: "diseno-de-integracion",
  nombre: "Diseño de la integración",
  paraQue: "El mapa de una integración entre HubSpot y los otros sistemas del cliente, contado para el negocio y para quien integra.",
  tipoArtefacto: "integration-design",
  titulo: "Diseño de la integración · Almacenes Ceiba",
  ejemplo: {
    cliente: "Almacenes Ceiba",
    texto: "Almacenes Ceiba es una empresa inventada, con un caso de retail como el que vende Smarteam. Los nombres de Smarteam son los del equipo.",
  },
  leyendaDeChips: true,
  pie: "Diseño de la integración · Almacenes Ceiba · versión 3 · En el PDF, las dos vistas salen una detrás de la otra.",
  vistas: [
    {
      id: "negocio",
      pestana: "Para el negocio",
      nota: "El mismo diseño, contado para Ventas, dirección y el cliente.",
      portada: {
        clave: "portada-negocio",
        nombre: "Portada · vista para el negocio",
        ceja: "Diseño de la integración · Almacenes Ceiba",
        titulo: "Un negocio por compra, con sus productos y su factura",
        bajada:
          "Las ventas de las 14 tiendas, la tienda en línea y las facturas del ERP llegan a HubSpot como negocios. Con eso ves a cada cliente entero y le hablas según lo que compró.",
        caja: { rotulo: "Fecha comprometida", valor: "15 nov", obligatorio: FECHA_COMPROMETIDA },
        etiquetas: {
          items: ["HubSpot · Sales y Marketing Hub", "POS de las tiendas", "Tienda en línea (VTEX)", "ERP (SAP Business One)", "API de Smarteam en medio"],
          obligatorio: { clave: "sistemas", nombre: "los sistemas que se conectan" },
        },
      },
      secciones: [
        propia({
          clave: "centro",
          nombre: "Lo que se compró",
          palabras: ["el centro"],
          cabeza: { rotulo: "Lo que se compró", titulo: "El negocio es el centro" },
          cuerpo: [
            cita(
              "«Cada compra en una tienda o en línea es un negocio en HubSpot, con sus productos, su factura, el contacto y la empresa si compra como empresa. Con eso armamos la vista 360 del cliente.»",
              "Laura Méndez (Ventas de Smarteam), en la reunión de handoff del 12 sep 2026. Es la línea que manda en este diseño: si algo de abajo la contradice, está en «Cambios frente a lo vendido».",
            ),
            rayas([
              { titulo: "Lo que entra", texto: "Ventas de tienda y en línea, facturas, devoluciones, clientes con DPI o correo." },
              { titulo: "Lo que no entra", texto: "Inventario, precios por tienda y el programa de lealtad (fase 2)." },
              { titulo: "Para qué", texto: "Ver a cada cliente entero y mandarle campañas según lo que compró, en qué tienda y cuándo." },
            ]),
          ].join("\n"),
        }),
        propia({
          clave: "hoy-y-despues",
          nombre: "Hoy y con la integración",
          palabras: ["hoy"],
          cabeza: { rotulo: "Qué cambia", titulo: "Hoy, y con la integración" },
          cuerpo: tabla(
            [{ texto: "Tema", ancho: "20%" }, "Hoy", "Con la integración"],
            [
              ["Compras en tienda", "Se quedan en el POS. HubSpot no sabe que Ana compró.", "Cada compra es un negocio en HubSpot en 15 minutos."],
              ["Facturas", "Se exportan a Excel cada semana.", "Cada factura se asocia a su negocio el mismo día."],
              ["Devoluciones", "Restan en el ERP, no en los reportes de ventas.", "El negocio guarda lo vendido y lo devuelto aparte."],
              ["Tienda en línea", "Solo manda el contacto, sin lo que compró.", "Manda la compra completa, como una tienda más."],
              ["Campañas", "Una lista para todos.", "Según lo que compró cada cliente, dónde y cuándo."],
            ],
          ),
        }),
        propia({
          clave: "historia",
          nombre: "La historia de una compra",
          palabras: ["pasa"],
          cabeza: {
            rotulo: "La historia de una compra",
            titulo: "Lo que pasa cuando Ana compra un sartén",
            bajada:
              "Ana Martínez es una clienta de ejemplo. El color de cada caja dice qué sistema lo hace; cada zona es una etapa. La flecha roja es lo que hoy no funciona.",
          },
          cuerpo: `<div class="leyenda-fila">${LEYENDA_DE_LA_HISTORIA}<span><i style="width:18px;height:0;border:0;border-top:2px dashed #B42318;border-radius:0"></i>Roto hoy</span></div>
<div class="caja-tabla">${DIAGRAMA_HISTORIA}</div>`,
        }),
        arquitectura({
          cabeza: { rotulo: "El papel de cada sistema" },
          quienMandaBajada:
            "Cuando dos sistemas tienen el mismo dato, uno manda y el otro copia. Así nadie corrige una factura en HubSpot ni una campaña en el ERP.",
          quienManda: [
            { sistema: "POS de las tiendas", queHaceAqui: "Registra cada venta en caja y pide el DPI o el correo.", mandaEn: "La venta y sus productos", soloCopia: "—", hoy: avance("Roto hoy", "No manda nada") },
            { sistema: "Tienda en línea", queHaceAqui: "Registra la venta en línea y el cliente que se registra.", mandaEn: "La venta en línea", soloCopia: "—", hoy: avance("Pendiente", "Solo el contacto") },
            { sistema: "ERP", queHaceAqui: "Emite la factura y la nota de crédito de una devolución.", mandaEn: "Facturas y notas de crédito", soloCopia: "La venta, que recibe del POS", hoy: avance("En curso", "En construcción") },
            { sistema: "HubSpot", queHaceAqui: "Junta todo en el negocio, arma la vista 360 y lanza las campañas.", mandaEn: "Etapa del cliente, campañas, consentimiento", soloCopia: "Ventas, productos y facturas", hoy: avance("Listo", "Listo para recibir") },
            { sistema: "API de Smarteam", queHaceAqui: "Recibe de cada sistema, busca o crea en HubSpot y asocia.", mandaEn: "Nada: no guarda datos", soloCopia: "—", hoy: avance("Pendiente", "Por construir") },
          ],
          fuera: "El inventario, los precios por tienda y el programa de lealtad.",
        }),
        propia({
          clave: "vendido-facturado",
          nombre: "Vendido, facturado y devuelto",
          palabras: ["facturad"],
          cabeza: {
            rotulo: "Tres palabras que se confunden",
            titulo: "Vendido, facturado y devuelto no son lo mismo",
            bajada: "En la compra de Ana los tres números existen a la vez. Cada uno vive en un lugar distinto de HubSpot, y cada reporte dice cuál usa.",
          },
          cuerpo: `<div class="caja-tabla" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(280px,100%),1fr))">
${numeroGrande("Vendido", "Q 1,240", "Lo que Ana pagó en caja. Es el monto del negocio y el que suman los reportes de ventas por tienda.", "Negocio › Monto")}
${numeroGrande("Facturado", "Q 1,107.14 + IVA", "Lo que dice la factura FEL. Puede llegar horas después de la venta y es el número de contabilidad, no el de ventas.", "Factura asociada al negocio")}
${numeroGrande("Devuelto", "− Q 310", "Si Ana devuelve las pinzas, el ERP emite una nota de crédito. La venta no se borra: el negocio guarda lo vendido y lo devuelto.", "Negocio › Monto devuelto")}
</div>`,
        }),
        propia({
          clave: "dia-a-dia",
          nombre: "Lo que cambia en el día a día",
          palabras: ["dia a dia"],
          cabeza: { rotulo: "Qué tiene que hacer cada quien", titulo: "Lo que cambia en el día a día de Ceiba" },
          cuerpo: tarjetas([
            { titulo: "Cajeros de las tiendas", texto: "Piden el DPI o el correo en cada compra, antes de cobrar. Sin eso, la compra no tiene a quién asociarse." },
            { titulo: "Gerentes de tienda", texto: "Revisan cada lunes en HubSpot las ventas de su tienda y cuántas tienen cliente identificado." },
            { titulo: "Marketing", texto: "Arma las campañas desde los negocios: qué compró cada quien, dónde y hace cuánto." },
          ]),
        }),
        decisiones({
          cabeza: { titulo: "Tres decisiones de Almacenes Ceiba", bajada: "No son técnicas: las decide el negocio. Mientras no se decidan, desarrollo construye lo demás." },
          decisiones: [
            {
              pregunta: "¿Una compra sin DPI ni correo crea un negocio?",
              queSePasa:
                "Es el 38 % de las ventas en caja. Si crea negocio, cuenta en las ventas por tienda pero no tiene cliente. Si no, esos montos no están en HubSpot.",
              decide: "Gerencia comercial",
              paraCuando: "el 20 oct",
              bloquea: true,
            },
            {
              pregunta: "¿Las tarjetas de regalo son una venta o un producto?",
              queSePasa: "Si son venta, cuentan dos veces: al comprarlas y al usarlas.",
              decide: "Finanzas",
              paraCuando: "el 20 oct",
              bloquea: false,
            },
            {
              pregunta: "¿A qué tienda pertenece un cliente que compra en varias?",
              queSePasa: "La campaña de cada tienda necesita saber a quién le habla.",
              propuesta: "la tienda de su última compra.",
              decide: "Marketing",
              paraCuando: "el 27 oct",
              bloquea: false,
            },
          ],
          fechas: [
            { fecha: "20 oct", quePasa: "Ceiba decide las tres preguntas de arriba" },
            { fecha: "24 oct", quePasa: "El proveedor del POS entrega la documentación de su API" },
            { fecha: "8 nov", quePasa: "Smarteam termina T1 y T2; pruebas con Ceiba en la tienda de Zona 10" },
            { fecha: "15 nov", quePasa: "Fecha comprometida" },
          ],
        }),
        propia({
          clave: "despues",
          nombre: "Lo que viene después (fase 2)",
          palabras: ["viene"],
          cabeza: {
            rotulo: "Fase 2 · el mundo ideal",
            titulo: "Lo que viene después, sobre la misma base",
            bajada: "Nada de esto entra ahora. Se anota para que el diseño de hoy no lo cierre.",
          },
          cuerpo: rayas([
            { titulo: "Lealtad", texto: "Los puntos de cada compra en la ficha de Ana, y campañas cuando está cerca de canjear." },
            { titulo: "Lista de espera", texto: "Ana se anota por un producto agotado y recibe el aviso cuando llega a su tienda." },
            { titulo: "Inventario por tienda", texto: "Las campañas solo ofrecen lo que hay en la tienda de cada cliente." },
            { titulo: "Recomendaciones", texto: "Qué suele comprar después quien compró un sartén, sacado de los negocios." },
          ]),
        }),
        propia({
          clave: "pruebas",
          nombre: "Las pruebas que el cliente hace solo",
          palabras: ["prueba"],
          cabeza: { rotulo: "Cómo lo compruebas tú", titulo: "Cuatro pruebas que puedes hacer sin nosotros" },
          cuerpo: `<ol class="pasos">
${prueba(1, "Compra en una tienda con tu DPI.", "Cualquier producto, en cualquier tienda.", "En 15 minutos, busca tu nombre en HubSpot: ves un negocio nuevo con el producto, la tienda y el monto.")}
${prueba(2, "Espera la factura.", "El ERP la emite como siempre.", "Ese mismo día, el negocio tiene la factura asociada, con el mismo número FEL del papel.")}
${prueba(3, "Devuelve uno de los productos.", "Con la nota de crédito normal de la tienda.", "El negocio sigue ahí con el monto vendido, y el monto devuelto aparece aparte.")}
${prueba(4, "Compra en línea con el mismo correo.", "En la tienda en línea, otro día.", "Tu ficha tiene las dos compras, una de tienda y otra en línea, sin un contacto repetido.")}
</ol>`,
        }),
        propia({
          clave: "cambios",
          nombre: "Cambios frente a lo vendido",
          palabras: ["cambio", "handoff"],
          interno: "Los cambios frente a lo vendido, y quién los decidió",
          cabeza: {
            rotulo: "Cambios frente a lo vendido",
            titulo: "Lo que cambió desde el handoff, y quién lo decidió",
            bajada:
              "Cada vez que el diseño se aparta de lo que se vendió, queda anotado aquí antes de construir. Lo decide quien vendió o la validación interna.",
          },
          cuerpo: tabla(
            ["Qué cambia", "Lo vendido decía", "Por qué", "Lo propuso", "Decisión"],
            [
              [
                "Las facturas como objeto central, sin negocios",
                "El negocio es el centro; la factura se asocia",
                "El cliente pidió «ver sus facturas» en HubSpot",
                "Nexus, al comparar · 2 oct",
                `<b style="color:#B42318">No se aprueba</b><br>Laura, 3 oct: la factura se asocia al negocio, y así igual las ve`,
              ],
              [
                "Lista de espera pasa a la fase 2",
                "Entraba en la fase 1",
                "El POS no la registra hoy; hace falta un cambio del proveedor",
                "Sofía · 6 oct",
                `<b style="color:#157347">Se aprueba</b><br>Laura, 6 oct · Ceiba lo sabe por correo`,
              ],
              [
                "Monto devuelto como propiedad del negocio",
                "No lo decía",
                "Sin esto, las devoluciones inflan las ventas",
                "Tomás · 6 oct",
                `${avance("Pendiente", "Por revisar")}<br>Lo decide la validación interna`,
              ],
            ],
          ),
        }),
      ],
    },
    {
      id: "integra",
      pestana: "Para quien integra",
      nota: "Desarrollo lee la versión validada: la 3, del 7 oct.",
      portada: {
        clave: "portada-tecnica",
        nombre: "Portada · vista para quien integra",
        ceja: "Diseño de la integración · Almacenes Ceiba · versión 3",
        titulo: "Seis objetos, cuatro tramas y un negocio al centro",
        bajada:
          "Qué objetos de HubSpot se usan, cómo se asocian y qué mensaje manda cada sistema. Si desarrollo tiene una pregunta, la respuesta debería estar aquí.",
        caja: { rotulo: "En producción", valor: "15 nov" },
      },
      secciones: [
        propia({
          clave: "reglas",
          nombre: "Reglas generales",
          palabras: ["regla"],
          cabeza: { rotulo: "Reglas generales", titulo: "Seis reglas que valen para todas las tramas" },
          cuerpo: `<ol style="margin:0;padding-left:22px;display:flex;flex-direction:column;gap:8px;color:#3B4668;max-width:80ch">
<li><b style="color:#051849">Una compra es un negocio.</b> Del POS o de la tienda en línea, siempre en el pipeline «Compras».</li>
<li><b style="color:#051849">El DPI es la llave del contacto; el correo, la de respaldo.</b> Primero se busca; solo si no existe, se crea.</li>
<li><b style="color:#051849">Todo cambio va sobre el mismo negocio,</b> encontrado por ${mono("id_venta")}. Una venta que llega dos veces queda una sola.</li>
<li><b style="color:#051849">Cada sistema manda en sus datos:</b> el POS en la venta, el ERP en la factura, HubSpot en las campañas. Nadie corrige en HubSpot una factura.</li>
<li><b style="color:#051849">Cada etapa del pipeline la mueve un solo sistema</b> («Quién mueve cada etapa», abajo).</li>
<li><b style="color:#051849">Lo que falla va a una cola</b> con su motivo, que se revisa cada mañana. Nada se pierde en silencio.</li>
</ol>`,
        }),
        propia({
          clave: "modelo",
          nombre: "El modelo de objetos",
          palabras: ["asociad"],
          cabeza: {
            rotulo: "El modelo de objetos",
            titulo: "El negocio al centro, todo lo demás asociado a él",
            bajada:
              "Cada caja es un objeto de HubSpot con su llave única. Las líneas dicen cuántos de cada lado (1, N, 0..1). El borde punteado es un objeto personalizado que hay que crear.",
          },
          cuerpo: `<div class="caja-tabla">${DIAGRAMA_MODELO}</div>`,
        }),
        pipelines({
          variante: "sistema",
          cabeza: { rotulo: "Etapas del pipeline «Compras»", titulo: "Quién mueve cada etapa", bajada: "Cada etapa la mueve un solo sistema, con su trama." },
          pipelines: [
            {
              objeto: "Negocios",
              nombre: "Compras",
              paraQue: "Negocio · una compra en tienda o en línea",
              etapas: [
                { nombre: "Pagada", entraCuando: "La compra se cobró en caja o en línea", quienLaMueve: sistema("POS o tienda en línea · T1 o T4"), origen: "Acordado" },
                { nombre: "Facturada", entraCuando: "Tiene su factura FEL asociada", quienLaMueve: sistema("ERP · trama T2"), origen: "Acordado" },
                { nombre: "Devolución parcial", entraCuando: "Se devolvió una parte; el monto devuelto es menor al vendido", quienLaMueve: sistema("ERP · trama T3"), origen: "Propuesta" },
                { nombre: "Devuelta", cierre: "perdido", entraCuando: "Se devolvió todo", quienLaMueve: sistema("ERP · trama T3"), origen: "Propuesta" },
              ],
            },
          ],
        }),
        conexiones({
          cabeza: { titulo: "Las conexiones: cuatro mensajes entre los sistemas" },
          conexiones: [
            { nombre: "T1 · Venta en tienda", como: "API de Smarteam", queViaja: "El negocio con sus líneas y asociaciones", direccion: "POS → API → HubSpot", cuando: "Al cerrar la venta en caja", comoNoSeDuplica: `Negocio por ${mono("id_venta")}`, estado: avance("Roto hoy", "Roto: no existe") },
            { nombre: "T2 · Factura", como: "API de Smarteam", queViaja: "La factura, asociada al negocio", direccion: "ERP → API → HubSpot", cuando: "En lotes cada 15 min", comoNoSeDuplica: `Factura por ${mono("numero_fel")}`, estado: avance("En curso", "En construcción") },
            { nombre: "T3 · Devolución", como: "API de Smarteam", queViaja: "La nota de crédito y el monto devuelto", direccion: "ERP → API → HubSpot", cuando: "Al emitirse la nota", comoNoSeDuplica: "Nota por su número", estado: avance("Pendiente", "Por confirmar") },
            { nombre: "T4 · Venta en línea", como: "webhook de VTEX", queViaja: "Lo mismo de T1, con canal «En línea»", direccion: "VTEX → API → HubSpot", cuando: "Pedido pagado", comoNoSeDuplica: `Negocio por ${mono("id_venta")}`, estado: avance("Pendiente", "Solo el contacto") },
          ],
        }),
        propia({
          clave: "tramas",
          nombre: "Cada trama, paso a paso",
          palabras: ["mensaje", "trama"],
          cabeza: {
            rotulo: "Las tramas",
            titulo: "Cada trama, paso a paso",
            bajada: "Qué la dispara, qué pasa si falla, la secuencia y un ejemplo del mensaje. Los datos que mueve cada una están en «Propiedades por objeto».",
          },
          cuerpo: [
            trama({
              id: "T1",
              titulo: "Venta en tienda → negocio con productos",
              estado: avance("Roto hoy", "Roto: no existe"),
              datos: [
                dato("Operación", `Upsert del negocio por ${mono("id_venta")}`),
                dato("Dirección", "POS → API de Smarteam → HubSpot"),
                dato("Disparador", "Venta cerrada en caja"),
                dato("Si falla", "3 reintentos y la cola de cada mañana"),
              ],
              secuencia: DIAGRAMA_SECUENCIA_T1,
              notas: [
                "Si no hay DPI ni correo, espera la decisión «¿Una compra sin DPI ni correo crea un negocio?».",
                "Un SKU que no existe en Productos va a la cola; el negocio se crea igual.",
              ],
              ejemplo: ["Ejemplo del mensaje que manda el POS", EJEMPLO_T1],
            }),
            trama({
              id: "T2",
              titulo: "Factura del ERP → factura asociada al negocio",
              estado: avance("En curso", "En construcción"),
              datos: [
                dato("Operación", `Crea la factura y la asocia al negocio por ${mono("id_venta")}`),
                dato("Dirección", "ERP → API de Smarteam → HubSpot"),
                dato("Disparador", "Lote cada 15 minutos"),
                dato("Si falla", "El lote se reintenta entero; la factura repetida no se duplica"),
              ],
              notas: ["Una factura sin venta del POS (una venta a empresa) crea su propio negocio en «Compras»."],
              ejemplo: ["Ejemplo del lote", EJEMPLO_T2],
            }),
            `<p class="nota">T3 y T4 tienen la misma forma: operación, dirección, disparador, qué pasa si falla, la secuencia y un ejemplo del mensaje.</p>`,
          ].join("\n"),
        }),
        propiedades({
          variante: "integracion",
          cabeza: {
            rotulo: "Los datos de cada objeto",
            bajada: "Cada propiedad con el campo del otro sistema del que viene y cómo se transforma. Una pestaña por objeto.",
          },
          objetos: [
            {
              objeto: "Negocio",
              grupos: [
                {
                  grupo: "La compra",
                  filas: [
                    { propiedad: "Id de la venta", interno: "id_venta", tipo: "Texto", obligatoria: true, estado: "Nueva", paraQue: "La llave: una venta, un negocio", origen: "Acordado", vieneDe: mono("Sale.Id"), transformacion: "Ninguna" },
                    { propiedad: "Nombre del negocio", interno: "dealname", tipo: "Texto", obligatoria: true, estado: "De HubSpot", paraQue: "Encontrar la compra a simple vista", origen: "Propuesta", vieneDe: `${mono("Sale.Id")} + tienda`, transformacion: "«Compra #48213 · Zona 10»" },
                    { propiedad: "Monto", interno: "amount", tipo: "Número", obligatoria: true, estado: "De HubSpot", paraQue: "Lo vendido: lo suman los reportes", origen: "Acordado", vieneDe: mono("Sale.Total"), transformacion: "Con IVA, en quetzales" },
                    { propiedad: "Fecha de cierre", interno: "closedate", tipo: "Fecha", obligatoria: true, estado: "De HubSpot", paraQue: "Cuándo compró", origen: "Acordado", vieneDe: mono("Sale.ClosedAt"), transformacion: "A UTC" },
                    { propiedad: "Canal", interno: "canal", tipo: "Lista", opciones: "Tienda · En línea", obligatoria: true, estado: "Nueva", paraQue: "Separar tienda y en línea en las campañas", origen: "Acordado", vieneDe: "Fijo", transformacion: "«Tienda» en T1, «En línea» en T4" },
                    { propiedad: "Monto devuelto", interno: "monto_devuelto", tipo: "Número", estado: "Nueva", paraQue: "Que las devoluciones no inflen las ventas", origen: "Propuesta", vieneDe: mono("ORIN.DocTotal"), transformacion: "Suma de las notas de crédito" },
                  ],
                },
              ],
            },
            {
              objeto: "Línea de pedido",
              grupos: [
                {
                  grupo: "El producto",
                  filas: [
                    { propiedad: "SKU", interno: "hs_sku", tipo: "Texto", obligatoria: true, estado: "De HubSpot", paraQue: "Encontrar el producto", origen: "Acordado", vieneDe: mono("Items[].Sku"), transformacion: "Busca el producto por SKU" },
                    { propiedad: "Cantidad y precio", interno: "quantity · price", tipo: "Número", obligatoria: true, estado: "De HubSpot", paraQue: "Qué y cuánto compró", origen: "Acordado", vieneDe: `${mono("Items[].Qty")}, ${mono(".UnitPrice")}`, transformacion: "Ninguna" },
                  ],
                },
              ],
            },
            {
              objeto: "Factura",
              grupos: [
                {
                  grupo: "La factura",
                  filas: [
                    { propiedad: "Número FEL", interno: "numero_fel", tipo: "Texto", obligatoria: true, estado: "Nueva", paraQue: "La llave de la factura", origen: "Acordado", vieneDe: mono("OINV.U_FEL"), transformacion: "Ninguna" },
                    { propiedad: "Total e IVA", interno: "total · iva", tipo: "Número", obligatoria: true, estado: "Nueva", paraQue: "El número de contabilidad", origen: "Acordado", vieneDe: `${mono("OINV.DocTotal")}, ${mono(".VatSum")}`, transformacion: "Ninguna" },
                  ],
                },
              ],
            },
          ],
        }),
        cargaDeDatos({
          cabeza: { rotulo: "Lo que tienen que entregarnos", bajada: "Sin esto no se puede construir. Cada fila dice quién lo entrega y para cuándo." },
          pedidos: [
            { queHaceFalta: "Documentación del webhook o la API del POS", quienLoEntrega: "Proveedor del POS", paraCuando: "24 oct", queFrena: "La trama T1", estado: avance("Pendiente") },
            { queHaceFalta: "Usuario de pruebas del ERP con permiso a facturas y notas de crédito", quienLoEntrega: "TI de Ceiba", paraCuando: "Antes de construir T2", queFrena: "La trama T2", estado: avance("Listo", "Entregado") },
            { queHaceFalta: `Campo ${mono("U_IdVentaPOS")} en la factura del ERP`, quienLoEntrega: "Socio de SAP de Ceiba", paraCuando: "Antes de construir T2", queFrena: "Asociar la factura a su negocio", estado: avance("En curso") },
            { queHaceFalta: "Licencia que permita el objeto Punto de venta", quienLoEntrega: "Ceiba con HubSpot", paraCuando: "Antes de empezar", queFrena: "El modelo de objetos", estado: avance("Pendiente", "Por confirmar") },
          ],
        }),
        propia({
          clave: "falta",
          nombre: "Pendientes técnicos",
          palabras: ["falta"],
          interno: "Los pendientes técnicos",
          cabeza: { rotulo: "Pendientes técnicos", titulo: "Lo que falta para el 15 nov" },
          cuerpo: `<ul style="margin:0;padding:0;list-style:none;display:flex;flex-direction:column;gap:8px;color:#3B4668;max-width:84ch">
${casilla(`Crear en HubSpot las propiedades ${mono("id_venta")}, ${mono("canal")} y ${mono("monto_devuelto")} del negocio.`)}
${casilla("Crear el pipeline «Compras» con sus cuatro etapas y pasar los IDs a desarrollo.")}
${casilla("Cargar los productos con su SKU, igual al del POS.")}
${casilla("Crear el objeto Punto de venta con las 14 tiendas y «En línea».")}
${casilla("Cambiar la tienda en línea para que mande el pedido completo, no solo el contacto.")}
${casilla("Limpiar los contactos repetidos que dejó la tienda en línea antes de la carga inicial.")}
</ul>`,
        }),
        aprobacion({
          cabeza: {
            rotulo: "Aprobación",
            titulo: "Listo para construir",
            bajada: "Con tu visto bueno a este diseño, empezamos a construir las tramas.",
          },
          notaInterna: "Desarrollo empieza cuando las dos validaciones están y no queda un cambio frente a lo vendido sin decidir.",
          pasos: [
            { quien: "Lo vendió", nombre: "Laura Méndez", estado: "hecho", cuando: "12 sep", nota: "Así lo vendió" },
            {
              quien: "Lo valida CS",
              nombre: "Sofía Arias",
              estado: "hecho",
              cuando: "7 oct",
              nota: "Versión 3",
              obligatorio: { clave: "quien-valida", nombre: "quién valida el diseño", patron: `${despuesDe("lo valida cs")}|${despuesDe("validad[oa] por")}` },
            },
            { quien: "Validación interna", nombre: "[[Nombre]]", estado: "pendiente", cuando: "[[Fecha]]", nota: "1 cambio por revisar" },
            { quien: "Construye", nombre: "Tomás y Gabriel", estado: "despues", cuando: "Cuando esté validado" },
            { quien: "Lo aprueba por Almacenes Ceiba", nombre: "Andrea Solís · Gerente de TI", estado: "pendiente", cuando: "Antes del 20 oct", delCliente: true },
          ],
        }),
      ],
    },
  ],
  instrucciones: {
    queEs:
      "Es el mapa de una integración entre HubSpot y los otros sistemas del cliente (ERP, punto de venta, tienda en línea…). Lo leen cuatro públicos: Ventas (¿es lo que se vendió?), la dirección de Smarteam, el cliente y desarrollo.",
    pedido: "arma el diseño de la integración de Almacenes Ceiba",
    proyecto: "Si la cuenta tiene varios proyectos, usa el de integración o desarrollo; si no hay uno claro, pregunta cuál.",
    fuentes: [
      "**La reunión de handoff** (búscala con `reuniones` o `buscar_en_reuniones` por «handoff»). Lo vendido manda: lo que ahí se prometió es la línea de «El negocio es el centro», con la cita y quién la dijo. Si el diseño se aparta de eso, va en «Cambios frente a lo vendido» con quién lo propuso y quién lo decidió; nunca lo cambies en silencio.",
      "**Las reuniones de la integración** del proyecto: las que hablan de integración, ERP, API, Data Hub, vista 360, facturas, negocios o mapeo. Incluye las internas del equipo sobre este cliente que estén en la cuenta.",
      "**La memoria del proyecto:** compromisos abiertos, decisiones, lo pendiente y lo fuera de alcance.",
    ],
    deNexus: [
      "La fecha comprometida: la del cronograma del proyecto (`documento` con tipo cronograma) o la que se dijo en el handoff. No la calcules tú.",
      "Quién vendió, quién es la CSE y quién construye: de la memoria de la cuenta y de `negocios_y_personas`.",
      "Lo vendido y lo fuera de alcance: del handoff (`documento` con tipo handoff, si lo hay, y la reunión).",
    ],
    comoSeLlena: [
      "La vista «Para el negocio» va sin jerga: nada de nombres internos ni de tramas en sus textos. La de «Para quien integra» sí los lleva.",
      "Los tres diagramas (la historia de una compra, el modelo de objetos y la secuencia de cada trama) se rehacen con el caso del cliente, con los mismos colores por sistema.",
      "En «Cada trama, paso a paso» va una tarjeta por trama; los datos que mueve cada una NO van ahí: van en «Propiedades por objeto», con «Viene de» y «Transformación».",
      "Nada de precios, montos del contrato ni horas: el cliente lo lee. Los montos de los ejemplos de una compra sí van.",
    ],
    resumen:
      "un resumen corto (el centro de la integración, los sistemas, lo roto, las decisiones pendientes y lo que no encontraste) y el documento.",
  },
};
