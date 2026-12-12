/**
 * lib/projects/scope-coverage.ts — QUIÉN PREGUNTA "¿este proyecto cuenta?" y CON QUÉ CRITERIO.
 *
 * Todo archivo que haga una consulta de VARIOS proyectos (`findMany`, `count`, `groupBy`,
 * `findFirst`, `updateMany`, `aggregate`) tiene que aparecer acá. El test que acompaña a
 * este registro escanea el repo y falla si alguno no está declarado.
 *
 * ── POR QUÉ ES OBLIGATORIO Y NO UNA CONVENCIÓN ───────────────────────────────
 * Así nacieron las cuatro copias del filtro que esta tanda vino a borrar: alguien escribió
 * una pantalla nueva, necesitó "los proyectos reales", y lo resolvió escribiendo el criterio
 * a mano. No fue negligencia — no había dónde importarlo y nadie se enteró. Un comentario
 * pidiendo disciplina no lo hubiera evitado; una lista que hay que actualizar para que el
 * build pase, sí.
 *
 * La séptima pantalla, dentro de seis meses, va a chocar contra este archivo. Ése es el
 * único mecanismo que hace que el diseño escale más allá de esta semana.
 */

/** Los cuatro criterios de `lib/projects/scope.ts`. */
export type Criterio = "navegable" | "cartera" | "facturable" | "clasificable";

export type Cobertura =
  /** Usa un fragmento del scope. El test verifica que el archivo LO IMPORTE de verdad. */
  | { modo: "criterio"; criterio: Criterio }
  /**
   * Va a buscar EL contenedor de "Información del cliente" (el centinela). No es una
   * pregunta de alcance: es un destino con nombre propio. El test verifica que use la
   * constante del registro y no el literal.
   */
  | { modo: "sentinel" }
  /** Ni lista ni filtra: escribe. Es el espejo de HubSpot. */
  | { modo: "escritor"; razon: string }
  /** No necesita criterio, y por qué. */
  | { modo: "exento"; razon: string };

export const SCOPE_COVERAGE: Record<string, Cobertura> = {
  // La franja de pasos del Diseño de la integración (2026-12-05): busca el trato de venta en los OTROS proyectos de la
  // misma ficha para saber quién vendió. No lista ni cuenta proyectos para nadie: solo lee sus `hubspotDealId`.
  "lib/diseno-integracion/franja-server.ts": {
    modo: "exento",
    razon:
      "Lee el hubspotDealId de los otros proyectos de la misma ficha para encontrar al vendedor del paso «Lo vendido»; no decide qué proyectos cuentan.",
  },
  // La empresa arriba de sus unidades (2026-11-26): deshacerla devuelve sus proyectos a la vieja principal.
  "lib/clients/crear-empresa-server.ts": {
    modo: "exento",
    razon:
      "al deshacer una empresa arriba de sus unidades mueve TODOS los proyectos de la ficha de la empresa (los que esperan " +
      "unidad) a la vieja principal, o los cuenta para frenar; no decide cartera, cobro ni navegación.",
  },
  // «Unidades de negocio» (2026-11-26): los proyectos de cada ficha de UNA empresa.
  "lib/clients/unidades-server.ts": {
    modo: "exento",
    razon:
      "lista los proyectos de las fichas de UNA empresa (todos menos el contenedor y los de prueba) para la tarjeta de cada " +
      "unidad y para elegir los que pasan a una unidad nueva; no decide cartera, cobro ni navegación.",
  },
  // El plan general de la cuenta (2026-11-19): junta las fases con loop de los cronogramas de la cuenta.
  "lib/plan-general/leer.ts": {
    modo: "exento",
    razon:
      "el plan general (2026-11-19) lee los cronogramas de una cuenta: activos y no de prueba, y solo cuentan las fases " +
      "con loop, que existen solo en proyectos que alguien cargó. No lista proyectos ni decide cartera o cobro. Desde el " +
      "26 nov, con plan guardado, los de SU lista (PROYECTO_DEL_PLAN: activos, de la cuenta, sin el escondido).",
  },
  // El plan general como objeto de la cuenta (2026-11-26): valida la lista de proyectos del plan contra la cuenta.
  "lib/plan-general/plan.ts": {
    modo: "exento",
    razon:
      "la lista explícita del plan general: valida que cada proyecto sea activo, de la cuenta y no de prueba " +
      "(PROYECTO_DEL_PLAN) y siembra el plan nuevo con los que tienen loops. No decide cartera, cobro ni navegación.",
  },
  // ── Los que usan un criterio ───────────────────────────────────────────────
  "app/(shell)/clients/[id]/layout.tsx": { modo: "criterio", criterio: "navegable" },
  // U8 (2026-10-25): una cuenta con un proyecto activo es una cuenta cuyos correos lee la IA.
  "lib/comunicaciones/copia-server.ts": { modo: "criterio", criterio: "clasificable" },
  "app/(shell)/clients/[id]/page.tsx": { modo: "criterio", criterio: "navegable" },
  // «Agregar una reunión» (etapa 4f): los proyectos que se pueden elegir son los que se ven en la ficha.
  "lib/sessions/reunion-a-mano-server.ts": { modo: "criterio", criterio: "navegable" },
  // El resumen antes de una reunión (etapa 4c): lo pendiente de los proyectos del cliente que cuentan.
  "lib/mi-dia/resumen-server.ts": { modo: "criterio", criterio: "clasificable" },
  "lib/mi-dia/cartera-cs-server.ts": { modo: "criterio", criterio: "navegable" },
  // El chat de Nexus (ficha H): los proyectos de la cuenta que se le nombran al modelo son los que se ven en la ficha.
  "lib/nexus-chat/lecturas-server.ts": { modo: "criterio", criterio: "navegable" },
  // El conector de Claude (fase 0): los proyectos de la cuenta que ve el Claude de la persona son los de la ficha.
  "lib/conector-claude/herramientas-server.ts": { modo: "criterio", criterio: "navegable" },
  "lib/conector-claude/documentos-server.ts": { modo: "criterio", criterio: "navegable" },
  "lib/conector-claude/proyecto-server.ts": {
    modo: "exento",
    razon: "los proyectos salen de `proyectosDeLasReunionesDe` (el riel de la ficha, `proyectosDelRiel`, los mismos ids que `reuniones`); acá solo `findMany({ id: { in }, clientId })` de esos ids",
  },
  "lib/conector-claude/escrituras-server.ts": {
    modo: "exento",
    razon: "solo `findFirst({ id, clientId })`: comprueba que el proyecto que nombra Claude sea de esa cuenta; la lista de proyectos sale de documentos-server. Y un `count({ clientId })` para decir si una cuenta sin proyectos activos tiene cerrados (no lista ni elige ninguno)",
  },
  "lib/portfolio/load.ts": { modo: "criterio", criterio: "cartera" },
  "lib/cs/watchdog.ts": { modo: "criterio", criterio: "cartera" },
  // La lectura de una reunión (T2): en la recuperación confirma que el proyecto principal ya vinculado es del dueño.
  "lib/sessions/post-process.ts": {
    modo: "exento",
    razon: "Busca UN proyecto por id (el principal de la reunión) y exige que sea del cliente dueño; no lista proyectos.",
  },
  // La recuperación de las lecturas (T2): una empresa es activa si tiene un proyecto de cartera (o una preventa viva).
  "lib/lecturas/recuperacion.ts": { modo: "criterio", criterio: "cartera" },
  "lib/ai/proyeccion-server.ts": { modo: "criterio", criterio: "cartera" },
  // El vigía de UN cliente (al entrar y a mano, D14): corre para sus proyectos de cartera.
  "lib/cs/vigia-por-cliente.ts": { modo: "criterio", criterio: "cartera" },
  // ¿Le queda a la cuenta un proyecto en marcha? (2026-10-29): mira sus proyectos de cartera, como el vigía.
  "lib/cs/proyecto-en-marcha-server.ts": { modo: "criterio", criterio: "cartera" },
  // La carga de CS (2026-10-06): los cronogramas y las cuentas de la cartera, como Éxito del cliente.
  "lib/carga/queries.ts": { modo: "criterio", criterio: "cartera" },
  // La lectura de seguimiento (memoria de la cuenta, etapa 2): el CSE de la cuenta, para lo que prometió el cliente.
  // La lista de limpieza de HubSpot (2026-10-16, fase 0.5): los proyectos abiertos de HubSpot, de cualquier pipeline.
  "lib/limpieza/lista-server.ts": { modo: "criterio", criterio: "clasificable" },
  // Las propuestas de salud del vigía (2026-10-19): solo busca QUÉ CLIENTES tienen una propuesta guardada; la cartera
  // la aplica `loadPortfolio` (lib/portfolio/load.ts) sobre esos clientes.
  "lib/cs/propuestas-del-vigia-server.ts": {
    modo: "exento",
    razon: "Solo junta los clientes con una propuesta guardada; el criterio de cartera lo aplica loadPortfolio sobre ellos.",
  },
  // «Para ti» (2026-10-04): las implementaciones abiertas, con el criterio de la línea del índice de clientes.
  "lib/para-ti/fuentes/cs.ts": { modo: "criterio", criterio: "clasificable" },
  // El siguiente paso de cada equipo (2026-10-15, etapa 2 de docs/mi-dia-plan.md): los proyectos abiertos de la cuenta.
  "lib/siguiente-paso/lectura-server.ts": { modo: "criterio", criterio: "clasificable" },
  "lib/siguiente-paso/escritura-server.ts": { modo: "criterio", criterio: "clasificable" },
  // Las tareas de HubSpot (2026-10-15, etapa 3 de docs/mi-dia-plan.md): el proyecto asociado a la tarea en HubSpot, si está
  // abierto (mutaciones.ts exige lo mismo al elegir el proyecto de una tarea a mano).
  "lib/tareas-hubspot/sync-server.ts": { modo: "criterio", criterio: "clasificable" },
  // «Lo que dejó esta reunión» (2026-10-09, memoria de la cuenta, etapa 1): los proyectos del cliente dueño de la
  // reunión, con el mismo criterio que el selector de proyectos de la página de la reunión.
  "lib/seguimiento/tarjeta-server.ts": { modo: "criterio", criterio: "clasificable" },
  "lib/sessions/reuniones-para-seguimiento.ts": { modo: "criterio", criterio: "clasificable" },
  // Los hechos de una reunión (memoria de la cuenta, etapas 5 y 6): los proyectos vinculados del cliente dueño, con el
  // mismo criterio que la tarjeta de la reunión.
  "lib/sessions/reunion-para-hechos.ts": { modo: "criterio", criterio: "clasificable" },
  // Cuándo se presenta cada documento (2026-10-14): lo que le toca responder a cada persona de Customer Success, en los
  // proyectos abiertos de implementación (la misma línea que el índice de clientes y «Para ti»).
  "lib/presentaciones/servidor.ts": { modo: "criterio", criterio: "clasificable" },
  "lib/servicios/recurrencia-server.ts": {
    modo: "exento",
    razon:
      "no pregunta «¿qué proyectos cuentan?»: busca las implementaciones de Customer Success en su ENTREGA o recién " +
      "cerradas en Finalizado (por su etapa de HubSpot, que incluye a las cerradas a propósito), y para saber si la cuenta " +
      "ya tiene un servicio recurrente vivo usa `proyectosAbiertos` (el criterio clasificable, en memoria). Filtrar con " +
      "`clasificable` en la consulta dejaría afuera justo a los proyectos que cerraron, que también se recomiendan.",
  },
  "lib/servicios/servicio-server.ts": {
    modo: "exento",
    razon:
      "no pregunta «¿qué proyectos cuentan?»: lee UN proyecto por su id (la guía del servicio, «Pasar a recurrente», sus " +
      "rutinas) y, en el alta, la propuesta recurrente del mismo cliente por su id o por el trato. Nunca lista proyectos.",
  },
  "lib/lo-propuesto/registro-server.ts": {
    modo: "exento",
    razon:
      "no pregunta «¿qué proyectos cuentan?»: cuenta, para «Uso de Nexus», las sugerencias de etapa y las fechas del " +
      "diagnóstico que Nexus dejó guardadas en CUALQUIER proyecto. Filtrar por un criterio escondería propuestas que " +
      "existieron (de un proyecto cerrado después) y el uso saldría más bajo de lo que fue.",
  },
  "lib/para-ti/fuentes/acceso-al-portal.ts": {
    modo: "exento",
    razon:
      "no pregunta «¿qué proyectos cuentan?»: mira el acceso al portal de los proyectos del ALCANCE de la persona " +
      "(`a.proyectos`, los que lleva como encargada), que ya salieron de `proyectosAbiertos` en alcance-server.ts.",
  },
  "lib/para-ti/fuentes/etapa.ts": {
    modo: "exento",
    razon:
      "no pregunta «¿qué proyectos cuentan?»: lee la etapa sugerida de los proyectos del ALCANCE de la " +
      "persona (`a.proyectos`), que ya salieron de `proyectosAbiertos` en alcance-server.ts. Volver a " +
      "filtrar con otro criterio podría dejar una pregunta sin responder fuera de «Para ti».",
  },
  // Generar un entregable desde el chat de Nexus (fase 5, 2026-10-17).
  "lib/operaciones/documentos-server.ts": {
    modo: "exento",
    razon:
      "no pregunta «¿qué proyectos cuentan?»: lee el nombre de UN proyecto por su id, verificado contra la empresa del " +
      "hilo (`clientId`), para la línea que se lee antes de aplicar. El id lo da la lista de proyectos del contexto del " +
      "chat, que ya sale con el criterio navegable (lib/nexus-chat/lecturas-server.ts).",
  },
  "lib/projects/etapa-desde-reunion-server.ts": {
    modo: "exento",
    razon:
      "no pregunta «¿qué proyectos cuentan?»: lee y escribe la sugerencia de etapa de UN proyecto por " +
      "su id (el primario de la reunión, que ya pasó por el clasificador). El cierre de proyecto lo " +
      "mira solo (`status === \"completed\"`) y la etapa de cierre la descarta `sugerenciaVigente`.",
  },
  "lib/cobranza/queries.ts": { modo: "criterio", criterio: "facturable" },
  // El paso a producción (2026-11-13): los de Desarrollo en marcha o en «Recurrente» y los que tienen un servicio de cobro
  // recurrente o su fila de responsables, entregados o no. Ninguno de los cuatro criterios sirve: un desarrollo ya
  // entregado no es navegable ni de cartera, y es justo el que pide confirmar la producción.
  "lib/cobranza/seguimiento-server.ts": {
    modo: "exento",
    razon: "Lista un conjunto con nombre propio (pipeline de Desarrollo, servicio de cobro recurrente o fila de CobroDelProyecto), sin el contenedor ni los de prueba; ninguno de los cuatro criterios lo describe.",
  },
  // C-20: las consultas de /sessions viven en el cargador compartido con /api/sessions/grupo.
  "lib/sessions/cargar-sesiones-categorizadas.ts": { modo: "criterio", criterio: "clasificable" },
  "lib/sessions/resolve-client.ts": {
    modo: "exento",
    razon:
      "`cargarPrimerProyecto` pregunta por EXISTENCIA y antigüedad (¿desde cuándo tiene la ficha un proyecto?) para la regla del grupo " +
      "(Elías, 26 nov): no el contenedor ni de prueba (NO_ES_CONTENEDOR_WHERE + esPrueba), en cualquier estado a propósito, " +
      "para que cerrar un proyecto no le cambie la dueña a sus reuniones viejas. No lista proyectos.",
  },
  // «Actualizar con IA» de la ficha del cliente: los handoffs y encuestas de sus proyectos vivos.
  "lib/clients/ficha-propuesta.ts": { modo: "criterio", criterio: "clasificable" },
  "lib/handoff/resultados.ts": { modo: "criterio", criterio: "clasificable" },
  "app/(shell)/sessions/[id]/page.tsx": { modo: "criterio", criterio: "clasificable" },
  "app/api/projects/[projectId]/project-sessions/route.ts": { modo: "criterio", criterio: "clasificable" },
  "app/api/clients/[id]/analyze/route.ts": { modo: "criterio", criterio: "clasificable" },
  // La lectura automática de la exploración de venta se detiene cuando la venta ya tiene un proyecto.
  "lib/exploraciones/agente.ts": { modo: "criterio", criterio: "clasificable" },
  // La auditoría del portal lee el Diagnóstico y la Planificación de los proyectos del cliente auditado.
  "lib/auditoria-portal/contexto-del-cliente.ts": { modo: "criterio", criterio: "clasificable" },
  // El agente de procesos lee qué se vendió y la planificación de los proyectos del cliente.
  "lib/procesos/agente.ts": { modo: "criterio", criterio: "clasificable" },
  "lib/projects/proyecto-del-cliente.ts": {
    modo: "exento",
    razon:
      "no pregunta «¿qué proyectos cuentan?»: es el helper puro que cruza UN id que vino del body " +
      "con el cliente de la URL (auditoría 2026-09-03: analyze usaba el id crudo y un CSE podía " +
      "regenerar los documentos del proyecto de OTRO cliente). Un criterio de alcance acá sería el " +
      "bug: regenerar un documento de un proyecto inactivo del MISMO cliente es legítimo; otro " +
      "cliente no lo es, y eso es lo único que cruza.",
  },
  "app/api/clients/[id]/deal-line-items/route.ts": {
    modo: "exento",
    razon:
      "no pregunta «¿qué proyectos cuentan?»: cruza UN projectId que vino del query con el cliente " +
      "de la URL (auditoría 2026-09-03: sin el cruce, un proyecto de OTRO cliente hacía que la ruta " +
      "leyera y GUARDARA el deal ajeno). Un criterio de alcance acá sería el bug: pedir los line " +
      "items de un proyecto inactivo del MISMO cliente es legítimo.",
  },
  "lib/sessions/classify-session-project.ts": { modo: "criterio", criterio: "clasificable" },
  /**
   * No hace ninguna consulta: recibe el array que el `select` anidado de `ClientsTable` ya
   * trajo y lo resume para la barra de filtros del índice. Entra igual —y el detector nuevo
   * lo obliga— porque decide el alcance de los contadores que la pantalla afirma en voz alta.
   * ⚠ Usa `clasificable` A PROPÓSITO: `cartera` excluye el trabajo interno, y con ese criterio
   * el contador `internos` —y con él la pestaña «Proyectos internos»— darían 0 por construcción.
   */
  "lib/clients/resumen-proyectos.ts": { modo: "criterio", criterio: "clasificable" },

  // ── Los que buscan el centinela ────────────────────────────────────────────
  "lib/canvas/strategy-project.ts": { modo: "sentinel" },
  "lib/canvas/read-procesos.ts": { modo: "sentinel" },
  "lib/canvas/sync-procesos-blocks.ts": { modo: "sentinel" },
  "app/api/projects/[projectId]/procesos/route.ts": { modo: "sentinel" },
  "app/print/canvas/[clientId]/[canvasId]/page.tsx": { modo: "sentinel" },
  // Escala única (2026-10-28): la escala de la cuenta vive en la exploración del contenedor de la empresa.
  "lib/exploraciones/escala-de-la-cuenta.ts": { modo: "sentinel" },

  // ── El espejo ──────────────────────────────────────────────────────────────
  "lib/hubspot/sync-projects.ts": {
    modo: "escritor",
    razon:
      "es el espejo de HubSpot: recorre lo que devuelve la API, no una selección de Nexus. " +
      "Filtrar acá con un criterio de alcance sería no sincronizar lo que sí existe.",
  },

  // Tareas internas (2026-10-09): el proyecto de HubSpot de una tarea solo puede ser uno activo (clasificable).
  "lib/tareas/consultas.ts": { modo: "criterio", criterio: "clasificable" },
  "lib/tareas/mutaciones.ts": { modo: "criterio", criterio: "clasificable" },
  // El ámbito (interno / cliente): una empresa es interna si TODOS sus proyectos clasificables lo son.
  "lib/tareas/ambito-server.ts": { modo: "criterio", criterio: "clasificable" },
  // El chat de tareas (1B): las H# del chip de un cliente son sus proyectos activos (clasificables); los que nombra lo
  // pendiente se leen por id solo para su nombre.
  "lib/tareas/chat/contexto.ts": { modo: "criterio", criterio: "clasificable" },
  // ── Los exentos, cada uno con su motivo ────────────────────────────────────
  "lib/exploraciones/posicionar-fuentes.ts": {
    modo: "exento",
    razon:
      "no decide qué proyectos cuentan para una cifra: lista los proyectos de la empresa (sin el contenedor ni los de " +
      "prueba), activos primero, solo para elegir de cuál se lee el handoff como contexto al ubicar la escala (24 nov).",
  },
  "lib/exploraciones/escala-de-la-empresa.ts": {
    modo: "exento",
    razon:
      "no decide qué proyectos cuentan para una cifra: lista los proyectos abiertos de la empresa (status distinto de " +
      "completed) solo para ofrecer dónde posicionarla en la escala.",
  },
  "lib/tareas/clientes.ts": {
    modo: "exento",
    razon:
      "no pregunta «¿qué proyectos cuentan?»: busca de qué cuentas es DUEÑA una persona, con el mismo filtro de " +
      "pipeline que requireAccessToClient (PROYECTO_DE_PIPELINE_CS_WHERE). Es acceso, no alcance.",
  },
  "lib/cuentas/encargado-server.ts": {
    modo: "exento",
    razon:
      "quién lleva la cuenta (2026-10-19): trae los proyectos ACTIVOS con dueño y la regla pura (lib/cuentas/encargado.ts) " +
      "filtra por pipeline con `esProyectoDePipelineCS`, en memoria. Es la pregunta «¿de quién es la cuenta?», no de pantalla.",
  },
  "lib/cuentas/pase-server.ts": {
    modo: "exento",
    razon:
      "la foto de los proyectos activos con dueño, antes y después de sincronizar, para saber si cambió el encargado. " +
      "Mira TODOS los pipelines a propósito: una tarea de un proyecto que su responsable sigue llevando no se mueve.",
  },
  "lib/sessions/solicitudes-server.ts": {
    modo: "exento",
    razon:
      "no pregunta «¿qué proyectos cuentan?»: verifica que el proyecto al que se asigna una solicitud " +
      "fuera de alcance sea de ESE cliente (`findFirst` por id y clientId). Cualquier proyecto del " +
      "cliente vale, activo o cerrado: una solicitud de un proyecto que ya cerró sigue siendo suya.",
  },
  "lib/exploraciones/handoff.ts": {
    modo: "exento",
    razon:
      "no pregunta «¿qué proyectos cuentan?»: pregunta si hubo OTRO proyecto de Customer Success " +
      "antes de éste, dentro de la ventana de la exploración de venta, para que un ciclo posterior " +
      "no reciba lo que se habló para la primera venta. Cualquiera que haya existido cuenta, activo " +
      "o cerrado (un ciclo cerrado igual fue el primero): un criterio de alcance que esconda los " +
      "cerrados sería el bug. Solo deja afuera el contenedor de «Información del cliente», con la " +
      "constante de kind.ts. La otra consulta del archivo (qué proyectos reciben la exploración, " +
      "para el lienzo) sí usa el criterio `clasificable`.",
  },
  "app/api/clients/[id]/projects/[projectId]/route.ts": {
    modo: "exento",
    razon:
      "no pregunta «¿qué proyectos cuentan?»: busca a los que apuntan al que se está borrando " +
      "para soltarles el vínculo de hermano antes de que quede colgando. Acotarlo con un " +
      "criterio de alcance sería el bug: un hermano INACTIVO —o uno que el criterio esconda por " +
      "cualquier motivo— quedaría igual apuntando a una fila muerta, que es exactamente lo que " +
      "este barrido viene a impedir. La búsqueda es por referencia, no por alcance.",
  },
  "lib/hubspot/fusiones-server.ts": {
    modo: "exento",
    razon:
      "no pregunta «¿qué proyectos cuentan?»: busca qué proyecto ACTIVO de Nexus guarda un id de HubSpot que se fusionó " +
      "(U9), para decir cuál hay que reapuntar. La búsqueda es por referencia (el id viejo), no por alcance: un criterio " +
      "escondería justo el proyecto que hay que arreglar.",
  },
  "lib/hubspot/empresas-con-proyecto.ts": {
    modo: "exento",
    razon:
      "no pregunta «¿qué proyectos cuentan?»: pregunta qué `hubspotServiceId` YA existe en " +
      "Nexus —el que sea, activo o no, de cualquier cliente— para no volver a ofrecer traer un " +
      "proyecto que ya está. Acotarlo con un criterio de alcance es el bug: un proyecto " +
      "inactivo, o de un cliente que el criterio esconda, se vería como faltante y el botón " +
      "ofrecería traerlo otra vez creando una ficha de empresa duplicada. La búsqueda es por " +
      "existencia, no por alcance — mismo caso que `alta-runner`.",
  },
  "app/api/clients/traer-de-hubspot/route.ts": {
    modo: "exento",
    razon:
      "no pregunta «¿qué proyectos cuentan?»: cuando dos clics simultáneos chocan contra el " +
      "único de `hubspotServiceId`, busca QUIÉN ganó la carrera para adoptarlo en vez de " +
      "devolver un error crudo. Acotarlo con un criterio de alcance es el bug: el proyecto que " +
      "ganó puede estar en cuarentena —de hecho SIEMPRE lo está, porque el alta acaba de " +
      "empezar— y ningún criterio lo deja pasar, así que el segundo clic crearía el duplicado " +
      "que este rescate viene a evitar. La búsqueda es por existencia, no por alcance.",
  },
  "lib/projects/alta-runner.ts": {
    modo: "exento",
    razon:
      "no pregunta «¿qué proyectos cuentan?»: pregunta si ALGÚN proyecto —el que sea, activo o " +
      "no, del cliente que sea— ya reclamó un id de HubSpot que el alta está por adoptar. " +
      "`hubspotServiceId` es único en toda la tabla, así que acotar la búsqueda con un criterio " +
      "de alcance dejaría afuera justo al que hay que encontrar (un proyecto inactivo lo " +
      "reclama igual) y el alta se apropiaría de un record ajeno.",
  },
  "lib/sessions/project-sources.ts": {
    modo: "exento",
    razon:
      "no pregunta «¿qué proyectos cuentan?»: pregunta si el cliente tuvo ALGÚN otro proyecto antes " +
      "que éste —activo, finalizado o en cuarentena, da igual— para decidir si su historia vieja es " +
      "de ese otro (lib/sessions/piso-del-proyecto.ts, caso «CAV - SHP»). El proyecto anterior que " +
      "importa es justamente el que ya terminó, así que acotar por un criterio de alcance lo " +
      "escondería y el piso no se aplicaría nunca.",
  },
  "lib/handoff/duenio.ts": {
    modo: "exento",
    razon:
      "no pregunta «¿qué proyectos cuentan?»: pregunta si la empresa tiene —o tuvo alguna vez, " +
      "sin filtrar por activo— un proyecto en el pipeline de Implementación de HubSpot, para " +
      "decidir el TEXTO por defecto de un Desarrollo/Sitio nuevo. Una implementación cerrada " +
      "dejó reuniones en la misma línea de tiempo de la company igual que una activa, así que " +
      "acotar por criterio de alcance escondería justo el caso que la nota tiene que cubrir.",
  },
  "lib/canvas/load-canvas-context.ts": {
    modo: "exento",
    razon:
      "el contexto del agente incluye A PROPÓSITO los proyectos ya terminados del cliente, " +
      "así que no puede usar `clasificable` (que exige activo). Compone el átomo del " +
      "centinela a mano, con el comentario que lo explica al lado.",
  },
  "app/api/clients/[id]/projects/route.ts": {
    modo: "exento",
    razon:
      "devuelve TODOS los proyectos del cliente con su serviceType para que el consumidor " +
      "decida (la pantalla de ajustes filtra el centinela en el navegador). Angostarlo acá " +
      "le sacaría opciones a la zona de peligro sin avisar.",
  },
  "app/api/handoffs/import-project/route.ts": {
    modo: "exento",
    razon: "busca UN proyecto por su id de HubSpot para vincularlo. No es una lista.",
  },
  "app/api/handoffs/projects-of-company/route.ts": {
    modo: "exento",
    razon:
      "cruza los proyectos de HubSpot con los de Nexus para el alta única y para el asistente " +
      "de handoff: necesita ver TODOS, incluidos los que el rail esconde, o se ofrecería crear " +
      "uno que ya existe.",
  },
  /**
   * ⚠ ESTA RAZÓN SE REESCRIBIÓ EL 2026-08-21, y la vieja decía lo contrario.
   *
   * Decía: «angostarlo le quitaría acceso a un CSE por una razón de negocio (que su proyecto no
   * es cartera), que es exactamente lo que la tabla de decisiones promete NO hacer». Sigue
   * siendo cierto para los criterios de PANTALLA (cartera/facturable/navegable) — un CSE no
   * pierde su cliente porque el proyecto sea interno o esté pausado.
   *
   * Pero había un angostamiento que sí correspondía y que esa frase tapaba: el de PIPELINE. El
   * encargado de la cuenta es quien tiene `csl_encargado` en el pipeline de Implementación de
   * HubSpot; un proyecto "development"/"sitios-web" cuelga como hijo y su owner es, a veces, un
   * desarrollador. Sin ese filtro, ese desarrollador tenía acceso de owner al CLIENTE ENTERO.
   */
  "lib/auth/access.ts": {
    modo: "exento",
    razon:
      "cuenta proyectos por `hubspotOwnerEmail` para decidir ACCESO, y por eso NO usa los " +
      "criterios de pantalla: un CSE no pierde su cliente porque el proyecto sea interno o esté " +
      "pausado. Sí acota por PIPELINE (`PROYECTO_DE_PIPELINE_CS_WHERE`), que es otra pregunta: " +
      "quién es el dueño de la CUENTA. Ver lib/auth/access.test.ts.",
  },
  "app/api/clients/[id]/cse-encargado/route.ts": {
    modo: "exento",
    razon:
      "reasigna el CSE de una cuenta: escribe `csl_encargado` en los proyectos del pipeline de " +
      "CS. No usa un criterio de PANTALLA a propósito —un proyecto pausado o interno sigue " +
      "necesitando encargado— pero sí `PROYECTO_DE_PIPELINE_CS_WHERE`, por el mismo motivo que " +
      "access.ts. Ver lib/clients/cse-encargado.test.ts.",
  },
  "lib/clients/last-interaction.ts": {
    modo: "exento",
    razon:
      "junta fechas de próxima sesión por cliente. Es una señal temporal agregada, no un " +
      "listado de proyectos, y esconder una fecha real haría mentir a la columna.",
  },
  "lib/cs/load-account.ts": {
    modo: "exento",
    razon: "lee propiedades por `id IN` de una lista que loadPortfolio YA filtró por cartera.",
  },
  "lib/cs/cartera.ts": {
    modo: "exento",
    razon:
      "lee propiedades por `id IN` de una lista que loadPortfolio YA filtró por cartera, y los proyectos " +
      "de CS cerrados hace poco (`PROYECTO_DE_PIPELINE_CS_WHERE` + estado) solo para el cruce «el uso cae " +
      "desde que se cerró la implementación».",
  },
  "lib/lifecycle/load.ts": {
    modo: "exento",
    razon: "carga el ciclo de vida por `id IN` de una lista que el caller ya filtró.",
  },
  // B-07 (2026-09-04): los invariantes solo-base leen proyectos para VIGILAR, no para elegir un alcance.
  "lib/invariantes/proyectos.ts": {
    modo: "exento",
    razon:
      "INV8/8c/10/11/14 miran hermanos, clase, etapa y alta de TODOS los proyectos a propósito: un " +
      "invariante que aplicara un criterio de alcance dejaría de ver justamente lo que está mal clasificado.",
  },
  "lib/invariantes/sesiones.ts": {
    modo: "exento",
    razon:
      "INV21 recorre los proyectos activos con sello de reclasificación para encontrar los que quedaron sin " +
      "reuniones: es una vigilancia sobre el conjunto entero, no una pantalla con alcance.",
  },
  // M1 (2026-10-25): INV55 vigila el tipo de servicio de los proyectos de SmartLoop.
  "lib/invariantes/smartloop.ts": {
    modo: "exento",
    razon:
      "INV55 recorre los proyectos activos del pipeline de SmartLoop para encontrar los que dicen «proyecto_temporal»: " +
      "es una vigilancia sobre el conjunto entero, no una pantalla con alcance.",
  },
};
