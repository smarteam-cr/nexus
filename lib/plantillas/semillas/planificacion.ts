/**
 * lib/plantillas/semillas/planificacion.ts — la semilla de «Planificación» (el plan de implementación que aprueba el
 * cliente; diseñada en Claude Design, https://claude.ai/artifact/KstwR3BqrCzKf2bnGCcKT1, y armada con las secciones
 * comunes el 11 dic). PURO.
 *
 * Es la plantilla que más bloques comunes usa: la configuración entera (propiedades, formularios, pipelines,
 * automatizaciones), los sistemas, lo que necesitamos de ti, lo que falta decidir y la aprobación. Las secciones propias
 * son las de la Planificación del motor (lib/artefactos, components/landing/configs/planificacion.defs.ts), con sus claves.
 */
import type { DefDePlantilla } from "../armar";
import {
  aprobacion,
  arquitectura,
  automatizaciones,
  avance,
  cargaDeDatos,
  conexiones,
  decisiones,
  despuesDe,
  formularios,
  mono,
  origen,
  pipelines,
  propia,
  propiedades,
  rayas,
  tabla,
  type Origen,
} from "../secciones";

const proceso = (rotulo: string, titulo: string, fuente: string, pasos: readonly [string, Origen][]) =>
  `<div class="tarjeta">
<div class="sub-rotulo" style="margin-top:0">${rotulo}</div>
<b>${titulo}</b>
<span class="nota" data-interno="De dónde salió el proceso">${fuente}</span>
<ol style="margin:4px 0 0;padding-left:20px;display:flex;flex-direction:column;gap:6px;font-size:14px;color:#3B4668">${pasos.map(([t, o]) => `<li>${t} ${origen(o)}</li>`).join("")}</ol>
</div>`;

const persona = (nombre: string, cargo: string, principal = false) => `<div><b>${nombre}</b> · ${cargo}${principal ? " · <i>principal</i>" : ""}</div>`;

const equipo = (quien: string, personas: string[]) =>
  `<div class="tarjeta"><div class="sub-rotulo" style="margin-top:0">${quien}</div><div style="display:flex;flex-direction:column;gap:4px;font-size:14px;color:#3B4668">${personas.join("")}</div></div>`;

export const PLANIFICACION: DefDePlantilla = {
  slug: "planificacion",
  nombre: "Planificación",
  paraQue: "El plan de implementación que aprueba el cliente: cómo van a funcionar sus procesos y todo lo que queda configurado en HubSpot.",
  tipoArtefacto: "planning",
  titulo: "Plan de implementación · Casa Brisa",
  ejemplo: {
    cliente: "Casa Brisa",
    texto: "Casa Brisa es una empresa inventada: hogar y decoración, 9 tiendas, tienda en línea y un equipo que vende proyectos a empresas. Las personas también son inventadas.",
  },
  leyendaDeChips: true,
  indice: true,
  pie: "Plan de implementación · Casa Brisa · versión 1 · 11 dic 2026",
  vistas: [
    {
      id: "plan",
      pestana: "El plan",
      portada: {
        clave: "planificacion",
        nombre: "Portada",
        palabras: ["configurado"],
        ceja: "Plan de implementación · Casa Brisa",
        titulo: "Un HubSpot para vender proyectos a empresas y hablarle a cada cliente según lo que compra",
        bajada:
          "Las solicitudes de proyectos llegan a un pipeline de leads y de ahí a un asesor; la tienda en línea se conecta para que Marketing escriba según lo que cada cliente compró. Aquí ves cómo van a funcionar tus procesos y todo lo que va a quedar configurado, para aprobarlo antes de empezar.",
        caja: { rotulo: "Estado del plan", valor: "Por aprobar", nota: "Versión 1 · 11 dic 2026" },
        etiquetas: {
          items: ["Sales Hub Professional", "Marketing Hub Professional", "Tienda en línea conectada", "Proyectos para empresas"],
          obligatorio: { clave: "hubs", nombre: "los hubs que se implementan" },
        },
        cifras: [
          { rotulo: "Procesos", valor: "3" },
          { rotulo: "Propiedades", valor: "22" },
          { rotulo: "Pipelines", valor: "2" },
          { rotulo: "Formularios", valor: "3" },
          { rotulo: "Automatizaciones", valor: "6" },
          { rotulo: "Usuarios", valor: "8" },
        ],
      },
      secciones: [
        propia({
          clave: "acciones_en_detalle",
          nombre: "Las acciones, en detalle",
          palabras: ["acciones"],
          cabeza: {
            rotulo: "Cómo lo vamos a hacer",
            titulo: "Las acciones, en detalle",
            bajada: "Son las acciones del diagnóstico, con sus mismos códigos. Para cada una, lo que vamos a configurar en HubSpot para cumplirla.",
          },
          cuerpo: tabla(
            [{ texto: "Código", ancho: "9%" }, { texto: "Acción y lo que se configura", ancho: "45%" }, { texto: "Grupo · hub", ancho: "16%" }, { texto: "Ataca · mueve", ancho: "13%" }, { texto: "Alcance", ancho: "17%" }],
            [
              [mono("AC-01"), `<b>Toda solicitud de proyecto entra a HubSpot y le llega a un asesor</b><span class="sub">El pipeline de leads de proyectos, el formulario «Cotiza tu proyecto», el chat del sitio y la automatización que reparte por zona.</span>`, `Configuración<span class="sub">Sales Hub</span>`, `F1<span class="sub">OBJ-01</span>`, "Dentro · primer resultado rápido"],
              [mono("AC-02"), `<b>Cotizar y dar seguimiento desde el negocio</b><span class="sub">El pipeline «Proyectos para empresas», la plantilla de cotización y la tarea de seguimiento a los 3 días.</span>`, `Configuración<span class="sub">Sales Hub</span>`, `F1, F3<span class="sub">OBJ-01</span>`, "Dentro"],
              [mono("AC-03"), `<b>Hablarle a cada cliente según lo que compró en línea</b><span class="sub">La tienda en línea conectada, listas por categoría de compra, la bienvenida del boletín y el recordatorio de recompra.</span>`, `Configuración<span class="sub">Marketing Hub</span>`, `F2<span class="sub">OBJ-02</span>`, "Dentro · primer resultado rápido"],
              [mono("AC-04"), `<b>Saber qué campaña trae ventas</b><span class="sub">Los anuncios de Meta y Google conectados, la campaña de origen en el negocio y el panel de campañas.</span>`, `Reportería<span class="sub">Marketing Hub</span>`, `F3<span class="sub">OBJ-03</span>`, "Dentro"],
              [mono("AC-05"), `<b>Ver en HubSpot las compras de las tiendas físicas</b><span class="sub">La integración del punto de venta de las 9 tiendas. Es la conversación de la siguiente etapa.</span>`, `Integración<span class="sub">Data Hub</span>`, `F4<span class="sub">OBJ-02</span>`, "Fuera de alcance"],
            ],
          ),
        }),
        propia({
          clave: "ficha_proyecto",
          nombre: "Ficha del proyecto",
          palabras: ["participan"],
          cabeza: { rotulo: "Hubs, sesiones y quiénes participan", titulo: "Ficha del proyecto" },
          cuerpo: [
            tabla(
              ["Hub", "Incluido", "Edición", "Sesiones de set up", "Capacitación"],
              [
                ["Sales Hub", "Sí", "Professional", "4", "2"],
                ["Marketing Hub", "Sí", "Professional", "4", "2"],
                ["Smart CRM (la base)", "Sí", "Incluido", "2", "1"],
                ["Service Hub", "No", "—", "—", "—"],
              ],
            ),
            `<div class="tarjetas">${[
              equipo("Casa Brisa", [persona("Laura Méndez", "Gerente comercial", true), persona("Andrés Solís", "Jefe de marketing"), persona("Mónica Araya", "Coordinadora de tienda en línea")]),
              equipo("Smarteam", [persona("Daniela Rojas", "Customer Success", true), persona("Tomás Vega", "Consultor de marketing")]),
              equipo("HubSpot", [persona("[[Nombre]]", "Gerente de cuenta")]),
            ].join("")}</div>`,
            rayas([
              {
                titulo: "Alcance",
                texto:
                  "Ventas de proyectos a empresas (hoteles, oficinas y constructoras) en Sales Hub, y marketing a los clientes de la tienda en línea en Marketing Hub. Las 9 tiendas físicas siguen fuera: su punto de venta no se conecta en esta etapa.",
              },
              {
                titulo: "Ten en cuenta",
                texto:
                  "El portal arranca sin datos de ventas a empresas: los proyectos abiertos se cargan desde la hoja de Laura antes de capacitar. La base del boletín (unos 18 000 contactos) se importa limpia, sin los rebotados.",
              },
            ]),
          ].join("\n"),
        }),
        propia({
          clave: "usuarios_permisos",
          nombre: "Usuarios y permisos",
          palabras: ["permisos"],
          cabeza: {
            rotulo: "Quién entra y qué puede hacer",
            titulo: "Usuarios y permisos",
            bajada:
              "Tres equipos, cada uno con lo que puede ver, editar y eliminar. Nadie edita más de lo que ve, ni elimina más de lo que edita. Exportar la base queda solo para Marketing y Dirección.",
          },
          cuerpo: [
            tabla(
              ["Equipo", "Contactos", "Empresas", "Negocios", "Exporta la base"],
              [
                [`Proyectos<span class="sub">4 asesores y la gerente</span>`, `Ver: todo<span class="sub">Editar: equipo · Eliminar: nada</span>`, `Ver: todo<span class="sub">Editar: equipo · Eliminar: nada</span>`, `Ver: equipo<span class="sub">Editar: propios · Eliminar: nada</span>`, "No"],
                [`Marketing<span class="sub">2 personas</span>`, `Ver: todo<span class="sub">Editar: todo · Eliminar: equipo</span>`, `Ver: todo<span class="sub">Editar: nada · Eliminar: nada</span>`, `Ver: todo<span class="sub">Editar: nada · Eliminar: nada</span>`, "Sí"],
                [`Dirección<span class="sub">Gerencia general</span>`, `Ver: todo<span class="sub">Editar: nada · Eliminar: nada</span>`, `Ver: todo<span class="sub">Editar: nada · Eliminar: nada</span>`, `Ver: todo<span class="sub">Editar: nada · Eliminar: nada</span>`, "Sí"],
              ],
            ),
            tabla(
              ["Usuario", "Cargo", "Equipo", "Licencia", "Rol especial"],
              [
                [`Laura Méndez<span class="sub">laura.mendez@casabrisa.example</span>`, "Gerente comercial", "Proyectos", "Sales Pro", "Superadmin · champion"],
                [`Andrés Solís<span class="sub">andres.solis@casabrisa.example</span>`, "Jefe de marketing", "Marketing", "Core", "Superadmin"],
                [`Mónica Araya<span class="sub">monica.araya@casabrisa.example</span>`, "Coordinadora de tienda en línea", "Marketing", "Core", "Champion"],
                [`Cuatro asesores de proyectos<span class="sub">Zona Central, Pacífico, Norte y Caribe</span>`, "Asesor de proyectos", "Proyectos", "Sales Pro", "—"],
              ],
            ),
          ].join("\n"),
        }),
        propia({
          clave: "definicion_procesos",
          nombre: "Cómo van a funcionar tus procesos",
          palabras: ["procesos"],
          cabeza: { rotulo: "Lo que se hará", titulo: "Cómo van a funcionar tus procesos", bajada: "Paso a paso, en HubSpot. Cómo trabajan hoy está en el diagnóstico." },
          cuerpo: `<div class="tarjetas">
${proceso("Captación de proyectos", "Toda solicitud entra a HubSpot y llega sola a su asesor", "Sesión de procesos comerciales, 21 nov", [
  ["La empresa pide cotización en el sitio, por WhatsApp o en una feria.", "Acordado"],
  ["Se crea un lead en «Leads de proyectos» con la provincia del proyecto.", "Propuesta"],
  ["Se asigna al asesor de esa zona y le llega un aviso.", "Acordado"],
  ["El asesor lo contacta en menos de 4 horas hábiles y lo califica.", "Acordado"],
])}
${proceso("Venta de proyectos", "Cada proyecto es un negocio, de la visita a la firma", "Sesión de procesos comerciales, 21 nov", [
  ["Al calificar el lead se crea el negocio con la empresa y el contacto.", "Propuesta"],
  ["El asesor visita, toma medidas y sube los planos al negocio.", "Acordado"],
  ["Cotiza desde HubSpot con los productos del catálogo.", "Acordado"],
  ["Si a los 3 días no hay respuesta, HubSpot le deja una tarea de seguimiento.", "Propuesta"],
  ["Ganado o perdido, siempre con su razón.", "Acordado"],
])}
${proceso("Marketing a la tienda en línea", "Del boletín a la primera compra, y de ahí a la siguiente", "Sesión de marketing, 26 nov", [
  ["Se suscribe al boletín y recibe tres correos de bienvenida.", "Acordado"],
  ["Su compra en línea llega a HubSpot con lo que compró.", "Acordado"],
  ["Entra a la lista de su categoría: cocina, dormitorio, exterior.", "Propuesta"],
  ["A los 60 días sin comprar, le llega una idea para su categoría.", "Supuesto"],
])}
</div>`,
        }),
        propia({
          clave: "ciclo_vida_crm",
          nombre: "Etapas del ciclo de vida",
          palabras: ["ciclo de vida"],
          cabeza: {
            rotulo: "Del lead al cliente",
            titulo: "Etapas del ciclo de vida",
            bajada: "Son las 7 etapas de HubSpot, siempre en este orden. Lo propio de Casa Brisa es cuándo entra alguien a cada una.",
          },
          cuerpo: tabla(
            ["Etapa", "Se usa", "Entra cuando", "La mueve", "Origen"],
            [
              ["Suscriptor", "Sí", "Se suscribe al boletín en el sitio o en caja", "El formulario del boletín", origen("Acordado")],
              ["Lead", "Sí", "Deja sus datos en un concurso, en una feria o en el chat", "Un formulario o una importación", origen("Propuesta")],
              [`MQL<span class="sub">Calificado por marketing</span>`, "Sí", "Pide cotización de un proyecto para su empresa", "El formulario «Cotiza tu proyecto»", origen("Acordado")],
              [`SQL<span class="sub">Calificado por ventas</span>`, "Sí", "El asesor acepta la solicitud después del primer contacto", "El asesor de la zona", origen("Acordado")],
              ["Oportunidad", "Sí", "Se crea su negocio en «Proyectos para empresas»", "HubSpot, al calificar el lead", origen("Propuesta")],
              ["Cliente", "Sí", "Gana un proyecto o hace su primera compra en línea", "El negocio ganado o la tienda en línea", origen("Acordado")],
              ["Promotor", "No, por ahora", "No hay un programa de referidos", "—", origen("Supuesto")],
            ],
          ),
        }),
        propia({
          clave: "canales_entrada",
          nombre: "Por dónde entran tus leads",
          palabras: ["canales"],
          cabeza: { rotulo: "Canales y quién los atiende", titulo: "Por dónde entran tus leads" },
          cuerpo: tabla(
            ["Canal", "Lo atiende", "Cómo se atiende", "Pasa a", "Origen"],
            [
              ["Formulario «Cotiza tu proyecto»", "Asesor de la zona", "Llega como lead asignado; lo llama ese mismo día", "Negocio, si califica", origen("Acordado")],
              ["WhatsApp de proyectos", "Asesor de turno", "Responde en la bandeja de HubSpot y crea el lead si es un proyecto", "Asesor de la zona", origen("Acordado")],
              ["Chat del sitio", "Chatbot", "Pregunta si es para su casa o para una empresa", "Asesor o tienda en línea", origen("Propuesta")],
              ["Ferias y eventos", "Marketing", "Importa la lista al día siguiente con la campaña del evento", "Asesor de la zona", origen("Supuesto")],
            ],
          ),
        }),
        arquitectura({
          hubspot: "Contactos, empresas, leads y negocios. Sales Hub para los proyectos, Marketing Hub para el boletín y las campañas.",
          sistemas: [
            { nombre: "Sitio y formularios", texto: "Formularios nativos de HubSpot", flecha: { texto: "solicitudes<br>al enviarse" } },
            { nombre: "Tienda en línea", texto: "Shopify · pedidos y clientes", flecha: { texto: "hoy solo el contacto<br>(falta el pedido)", roto: true } },
            { nombre: "Meta y Google Ads", texto: "Anuncios y sus leads", flecha: { texto: "leads y campaña<br>al momento" } },
            { nombre: "Sistema de facturación", texto: "Facturas a empresas", flecha: { texto: "facturas<br>cada noche" } },
            { nombre: "Punto de venta de tiendas", texto: "Fuera de esta etapa", fuera: true },
          ],
          quienManda: [
            { sistema: "Tienda en línea", queHaceAqui: "Registra el pedido y al cliente que se registra", mandaEn: "El pedido en línea", soloCopia: "—", hoy: avance("Pendiente", "Solo el contacto") },
            { sistema: "Sistema de facturación", queHaceAqui: "Emite la factura del proyecto ganado", mandaEn: "Facturas", soloCopia: "La empresa, que recibe de HubSpot", hoy: avance("En curso", "En construcción") },
            { sistema: "HubSpot", queHaceAqui: "Junta a la persona, sus pedidos, sus proyectos y las campañas", mandaEn: "Etapa del cliente, campañas, consentimiento", soloCopia: "Pedidos y facturas", hoy: avance("Listo", "Listo para recibir") },
          ],
          fuera: "El punto de venta de las 9 tiendas y el inventario.",
          aFuturo: "Conectar el punto de venta para ver las compras en tienda.",
        }),
        conexiones({
          conexiones: [
            { nombre: "Formularios", como: "nativa", queViaja: "Contacto, empresa y lead", direccion: "Sitio → HubSpot", cuando: "Al enviarse", comoNoSeDuplica: "Correo; empresa por dominio", estado: avance("Listo") },
            { nombre: "Pedido en línea", como: "conector de Shopify", queViaja: "Contacto, pedido y productos", direccion: "Shopify → HubSpot", cuando: "Al pagarse", comoNoSeDuplica: "Pedido por su número", estado: avance("Roto hoy") },
            { nombre: "Facturas", como: "API de Smarteam", queViaja: "Factura asociada al negocio", direccion: "Facturación → API → HubSpot", cuando: "Cada noche", comoNoSeDuplica: "Factura por su número", estado: avance("En curso", "En construcción") },
            { nombre: "Ferias", como: "importación", queViaja: "Lista de contactos del evento", direccion: "Manual → HubSpot", cuando: "Al día siguiente", comoNoSeDuplica: "Correo", estado: avance("Pendiente") },
          ],
        }),
        propiedades({
          objetos: [
            {
              objeto: "Contacto",
              grupos: [
                {
                  grupo: "Información del contacto",
                  filas: [
                    { propiedad: "Correo", interno: "email", tipo: "Texto", obligatoria: true, estado: "De HubSpot", paraQue: "Identifica a la persona", origen: "Acordado" },
                    { propiedad: "Teléfono", interno: "phone", tipo: "Teléfono", estado: "De HubSpot", paraQue: "Lo pide «Cotiza tu proyecto»", origen: "Acordado" },
                  ],
                },
                {
                  grupo: "Clasificación",
                  filas: [
                    { propiedad: "Tipo de cliente", interno: "tipo_de_cliente", tipo: "Desplegable", opciones: "Hogar · Empresa", obligatoria: true, estado: "Nueva", paraQue: "Separa a quien le habla Marketing de quien atiende Proyectos", origen: "Acordado" },
                    { propiedad: "Estado del lead", interno: "hs_lead_status", tipo: "Desplegable", opciones: "En contacto · Esperando planos · Re ingreso · Descartado", estado: "Ajustar", paraQue: "Cómo va el trabajo del asesor", origen: "Acordado" },
                  ],
                },
                {
                  grupo: "Preferencias de compra",
                  filas: [
                    { propiedad: "Categoría de interés", interno: "categoria_de_interes", tipo: "Casillas", opciones: "Cocina · Dormitorio · Sala · Exterior · Oficina", estado: "Nueva", paraQue: "Arma las listas del boletín", origen: "Propuesta" },
                    { propiedad: "Tienda favorita", interno: "tienda_favorita", tipo: "Desplegable", opciones: "Las 9 tiendas", estado: "Nueva", paraQue: "Invitar a eventos de su tienda", origen: "Supuesto" },
                  ],
                },
              ],
            },
            {
              objeto: "Lead",
              grupos: [
                {
                  grupo: "Datos del proyecto",
                  filas: [
                    { propiedad: "Provincia del proyecto", interno: "provincia_del_proyecto", tipo: "Desplegable", opciones: "Las 7 provincias", obligatoria: true, estado: "Nueva", paraQue: "Reparte el lead al asesor de su zona", origen: "Acordado" },
                    { propiedad: "Tipo de proyecto", interno: "tipo_de_proyecto", tipo: "Desplegable", opciones: "Amueblado completo · Remodelación · Reposición · Otro", obligatoria: true, estado: "Nueva", paraQue: "Calificar y preparar la visita", origen: "Acordado" },
                  ],
                },
              ],
            },
            {
              objeto: "Negocio",
              grupos: [
                {
                  grupo: "Información del negocio",
                  filas: [
                    { propiedad: "Monto", interno: "amount", tipo: "Moneda", obligatoria: true, estado: "De HubSpot", paraQue: "Cuánto vale el proyecto", origen: "Acordado" },
                    { propiedad: "Razón de pérdida", interno: "closed_lost_reason", tipo: "Desplegable", opciones: "Precio · Plazo de entrega · Otro proveedor · Se canceló", estado: "Ajustar", paraQue: "Aprender por qué se pierde", origen: "Acordado" },
                  ],
                },
                {
                  grupo: "Datos del proyecto",
                  filas: [
                    { propiedad: "Zona", interno: "zona", tipo: "Desplegable", opciones: "Central · Pacífico · Norte · Caribe", obligatoria: true, estado: "Nueva", paraQue: "Ver ventas por asesor y zona", origen: "Acordado" },
                    { propiedad: "Planos", interno: "planos", tipo: "Archivo", estado: "Nueva", paraQue: "Tener las medidas en el negocio", origen: "Acordado" },
                  ],
                },
              ],
            },
          ],
        }),
        formularios({
          formularios: [
            {
              nombre: "Cotiza tu proyecto",
              origen: "Acordado",
              objetoYDonde: "Lead · página «Proyectos» del sitio",
              campos: ["Nombre *", "Correo *", "Teléfono *", "Empresa *", "Provincia del proyecto *", "Tipo de proyecto *", "Cuéntanos del proyecto"],
              alEnviarlo: "crea el lead en «Leads de proyectos», deja al contacto en MQL y avisa al asesor de la zona.",
            },
            {
              nombre: "Boletín",
              origen: "Acordado",
              objetoYDonde: "Contacto · pie de página del sitio",
              campos: ["Correo *", "Nombre", "Categoría de interés"],
              alEnviarlo: "el contacto queda como Suscriptor y empieza la bienvenida.",
            },
          ],
        }),
        pipelines({
          cabeza: { rotulo: "Leads y negocios" },
          pipelines: [
            {
              objeto: "Leads",
              nombre: "Leads de proyectos",
              paraQue: "Lead · las 5 etapas de HubSpot",
              etapas: [
                { nombre: "Nuevo", entraCuando: "Llega una solicitud por el sitio, WhatsApp o una feria", quienLaMueve: "Sola, al crearse el lead", pasaSolo: "Se asigna al asesor de la zona", origen: "Acordado" },
                { nombre: "Intentando contactar", entraCuando: "Llamó o escribió y no le respondieron", quienLaMueve: "El asesor", pasaSolo: "A las 24 h, un recordatorio", origen: "Propuesta" },
                { nombre: "Conectado", entraCuando: "Habló con la persona y entendió el proyecto", sePide: "Tipo de proyecto, Provincia del proyecto", quienLaMueve: "El asesor", origen: "Acordado" },
                { nombre: "Calificado", cierre: "ganado", entraCuando: "Es un proyecto de empresa, con fecha y presupuesto", sePide: "Empresa asociada", quienLaMueve: "El asesor", pasaSolo: "Se crea el negocio", origen: "Acordado" },
                { nombre: "Descalificado", cierre: "perdido", entraCuando: "Era una compra de hogar o no hay proyecto", quienLaMueve: "El asesor", pasaSolo: "Queda para Marketing como Suscriptor", origen: "Propuesta" },
              ],
            },
            {
              objeto: "Negocios",
              nombre: "Proyectos para empresas",
              paraQue: "Negocio · un proyecto por empresa",
              origen: { de: "Acordado", detalle: "Sesión de procesos, 21 nov" },
              etapas: [
                { nombre: "Visita agendada", probabilidad: "20 % de cierre", entraCuando: "Se agendó la visita o la reunión", sePide: "Tipo de proyecto, Zona", quienLaMueve: "El asesor", origen: "Acordado" },
                { nombre: "Levantamiento hecho", probabilidad: "40 % de cierre", entraCuando: "El asesor tomó medidas", sePide: "Planos", quienLaMueve: "El asesor", origen: "Acordado" },
                { nombre: "Cotización enviada", probabilidad: "60 % de cierre", entraCuando: "Se mandó la cotización desde HubSpot", quienLaMueve: "Sola, al enviar la cotización", pasaSolo: "A los 3 días sin respuesta, una tarea", origen: "Propuesta" },
                { nombre: "Negociación", probabilidad: "80 % de cierre", entraCuando: "La empresa pidió ajustes o un descuento", quienLaMueve: "El asesor", origen: "Supuesto" },
                { nombre: "Ganado", probabilidad: "100 %", cierre: "ganado", entraCuando: "Firmó la orden de compra", sePide: "Monto", quienLaMueve: "El asesor", pasaSolo: "El contacto pasa a Cliente", origen: "Acordado" },
                { nombre: "Perdido", probabilidad: "0 %", cierre: "perdido", entraCuando: "Eligió otro proveedor o se canceló", sePide: "Razón de pérdida", quienLaMueve: "El asesor", origen: "Acordado" },
              ],
            },
          ],
        }),
        automatizaciones({
          filas: [
            { nombre: "Asignar el lead a su asesor", objetoYHub: "Lead · Sales Hub", cuandoPasa: "Se crea un lead", queHace: "Lo asigna al asesor de la provincia y le avisa", paraQue: "Que ninguna solicitud quede sin dueño", origen: "Acordado" },
            { nombre: "Recordar el primer contacto", objetoYHub: "Lead · Sales Hub", cuandoPasa: "24 h en «Nuevo» o «Intentando contactar»", queHace: "Deja una tarea y avisa a la gerente", paraQue: "Responder en menos de 4 horas hábiles", origen: "Propuesta" },
            { nombre: "Seguir la cotización", objetoYHub: "Negocio · Sales Hub", cuandoPasa: "3 días en «Cotización enviada» sin actividad", queHace: "Crea una tarea de seguimiento", paraQue: "Que ninguna cotización se enfríe", origen: "Propuesta" },
            { nombre: "Bienvenida del boletín", objetoYHub: "Contacto · Marketing Hub", cuandoPasa: "Se suscribe al boletín", queHace: "Tres correos en dos semanas", paraQue: "Presentar la marca y la tienda en línea", origen: "Acordado" },
            { nombre: "Recordatorio de recompra", objetoYHub: "Contacto · Marketing Hub", cuandoPasa: "60 días sin comprar en línea", queHace: "Le manda ideas para su categoría", paraQue: "Que vuelva a comprar", origen: "Supuesto" },
          ],
        }),
        propia({
          clave: "informes",
          nombre: "Informes y paneles",
          palabras: ["medir", "informe"],
          cabeza: { rotulo: "Lo que vas a poder medir", titulo: "Informes y paneles", bajada: "Cada indicador dice a qué objetivo del diagnóstico responde." },
          cuerpo: tabla(
            ["Indicador", "Qué mide", "Cada cuánto", "Área", "Objetivo", "Origen"],
            [
              ["Tiempo al primer contacto", "Horas hábiles entre la solicitud y el primer contacto del asesor", "Semanal", "Proyectos", mono("OBJ-01"), origen("Acordado")],
              ["Cotizaciones abiertas", "Cuántas hay en cada etapa y por cuánto", "Semanal", "Proyectos", mono("OBJ-01"), origen("Propuesta")],
              ["Recompra en línea", "Clientes con dos compras o más en seis meses", "Mensual", "Marketing", mono("OBJ-02"), origen("Acordado")],
              ["Ventas por campaña", "Proyectos ganados y compras en línea según su campaña de origen", "Mensual", "Marketing", mono("OBJ-03"), origen("Acordado")],
            ],
          ),
        }),
        decisiones({
          cabeza: { titulo: "Dos decisiones de Casa Brisa" },
          decisiones: [
            {
              pregunta: "¿Un cliente de hogar que pide un proyecto para su casa va a Proyectos o a la tienda?",
              queSePasa: "Si va a Proyectos, el asesor lo atiende y cuenta en sus ventas. Si va a la tienda, Proyectos se queda solo con empresas.",
              propuesta: "que vaya a Proyectos si el monto pasa de ₡3 millones.",
              decide: "Gerencia comercial",
              paraCuando: "el 10 ene",
              bloquea: true,
            },
            {
              pregunta: "¿La tienda favorita es la de la última compra o la que el cliente elige?",
              queSePasa: "Con la última compra se llena sola; si la elige el cliente, hay que preguntarla en el boletín.",
              decide: "Marketing",
              paraCuando: "el 17 ene",
              bloquea: false,
            },
          ],
        }),
        cargaDeDatos({
          pedidos: [
            {
              queHaceFalta: "Base de contactos en Excel",
              columnas: ["Correo *", "Nombre *", "Apellido", "Teléfono", "Tipo de cliente *", "Categoría de interés", "Tienda favorita", "Estado del lead"],
              quienLoEntrega: "[[Nombre]]",
              paraCuando: "[[Fecha]]",
              queFrena: "La importación y el boletín",
              estado: avance("Pendiente"),
            },
            {
              queHaceFalta: "Negocios abiertos en Excel",
              columnas: ["Nombre del negocio *", "Etapa *", "Monto", "Tipo de proyecto *", "Zona *", "Correo del contacto"],
              quienLoEntrega: "Laura Méndez",
              paraCuando: "15 ene",
              queFrena: "Que el pipeline arranque con lo que ya está en curso",
              estado: avance("En curso"),
            },
            { queHaceFalta: "Acceso al dominio para el correo de marketing", quienLoEntrega: "TI de Casa Brisa", paraCuando: "Antes de la sesión de Marketing", queFrena: "Mandar el boletín desde HubSpot", estado: avance("Listo", "Entregado") },
          ],
        }),
        aprobacion({
          cabeza: { bajada: "Esto es lo que va a quedar configurado en tu HubSpot. Con tu aprobación, arranca la configuración." },
          pasos: [
            { quien: "Lo preparó", nombre: "Daniela Rojas · CSE", estado: "hecho", cuando: "9 ene", nota: "Versión 1" },
            { quien: "Lo validó", nombre: "La CSL de Smarteam", estado: "hecho", cuando: "10 ene", nota: "Sin cambios pendientes" },
            {
              quien: "Lo aprueba",
              nombre: "[[Nombre y cargo]]",
              estado: "pendiente",
              cuando: "[[Fecha]]",
              nota: "Por Casa Brisa",
              obligatorio: { clave: "quien-aprueba", nombre: "quién aprueba el plan", patron: despuesDe("lo aprueba") },
              delCliente: true,
            },
            { quien: "Construye", nombre: "Equipo de Smarteam", estado: "despues", cuando: "Al aprobarse", nota: "Arranca la configuración" },
          ],
        }),
      ],
    },
  ],
  instrucciones: {
    queEs:
      "Es el plan de implementación que el cliente aprueba antes de configurar: cómo van a funcionar sus procesos en HubSpot y todo lo que va a quedar configurado (usuarios, propiedades, formularios, pipelines, automatizaciones, informes). Lo lee el cliente; el equipo de Smarteam lo usa para construir.",
    pedido: "arma la planificación de Casa Brisa",
    proyecto: "Usa el proyecto de implementación (Customer Success); si la cuenta tiene varios, pregunta cuál.",
    fuentes: [
      "**El diagnóstico del proyecto** (`documento` con tipo diagnostico, lo publicado si lo hay): sus acciones (AC-…) y objetivos (OBJ-…) son los de «Las acciones, en detalle» e «Informes y paneles», con sus mismos códigos.",
      "**Las reuniones de procesos y de configuración** del proyecto (búscalas con `reuniones` y `buscar_en_reuniones`): de ahí salen los pasos de cada proceso, las etapas, las propiedades y lo «Acordado».",
      "**El handoff** (`documento` con tipo handoff): lo vendido y lo fuera de alcance.",
      "**La planificación que ya está en Nexus** (`documento` con tipo planificacion), si la hay: parte de ella y no la contradigas sin decirlo.",
    ],
    deNexus: [
      "Los hubs y su edición, las sesiones de set up y de capacitación: de lo vendido (el handoff o la propuesta). No los deduzcas.",
      "Las personas de Smarteam y del cliente: de `negocios_y_personas` y de la memoria de la cuenta.",
      "Los códigos de las acciones y de los objetivos: los del diagnóstico, tal cual.",
    ],
    comoSeLlena: [
      "Cada fila, etapa y paso lleva su chip de origen. Lo que nadie dijo es «Supuesto», y si necesita un dueño pasa a «Lo que falta decidir».",
      "Las cifras de la portada cuentan lo que hay abajo (procesos, propiedades, pipelines…): si cambias una sección, cuadra la cifra.",
      "El ciclo de vida son siempre las 7 etapas de HubSpot en su orden; el pipeline de leads, sus 5 etapas por defecto, y marcarlo «Calificado» crea el negocio.",
      "Nada de precios ni montos del contrato.",
    ],
    resumen:
      "un resumen corto (los procesos, cuántas propiedades, pipelines y automatizaciones, los supuestos que quedaron y lo que no encontraste) y el documento.",
  },
};
