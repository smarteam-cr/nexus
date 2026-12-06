/**
 * lib/auth/permissions/registry.ts — REGISTRY de secciones × acciones. CLIENT-SAFE.
 *
 * Fuente ÚNICA de qué secciones y acciones existen en el sistema de permisos
 * (patrón TAG_CATALOG). Agregar un módulo nuevo (finanzas, pagos, …) = 1 entrada
 * acá → aparece solo en el modal de permisos de /team y el engine lo respeta.
 *
 * `enforced: false` = la acción está declarada pero ningún guard la consulta
 * TODAVÍA → el modal la oculta (nunca un switch mentiroso). Se flipea cuando el
 * enforcement real queda cableado (F5: generate/regenerate de IA; F6: sidebar,
 * áreas de lectura, deudas).
 *
 * Fuera a propósito:
 *   - Sesiones (universal para todo interno — no hay nada que gatear).
 *   - Customer Success: SEPARADO el 2026-08-16 (era `clientes.viewAll` vía compat). Ver la
 *     sección `customerSuccess` abajo, y su motivo.
 *   - El row-level (QUÉ clientes ve alguien) vive en lib/auth/access.ts.
 */
import type { ActionDef, PermissionMap, SectionDef } from "./types";

// Labels de acciones repetidas (generación de artefactos con IA). enforced:true
// desde PERM-F5: las gatean resolveArtifactGate (analyze) y, en el cronograma,
// guardIaDelCronograma (lib/auth/api-guards.ts: la estructura y aplicar las tareas
// de la IA). timeline/assist, que las gateaba antes, se retiró en E4.
// OJO: `as const satisfies` (no anotación directa) para que `key` quede como
// literal — la anotación ensancharía a string y rompería ActionKeyOf/PermissionCell.
const GENERATE = { key: "generate", label: "Generar con IA (primera vez)", enforced: true } as const satisfies ActionDef;
const REGENERATE = { key: "regenerate", label: "Regenerar con IA", enforced: true } as const satisfies ActionDef;

export const PERMISSION_SECTIONS = [
  {
    key: "clientes",
    label: "Clientes",
    actions: [
      { key: "viewAll", label: "Ver todos los clientes", enforced: true },
      { key: "share", label: "Compartir clientes", enforced: true },
      { key: "delete", label: "Eliminar clientes", enforced: true },
      // Decir QUÉ ES una empresa (cliente / prospecto / aliado / interno). Solo lo
      // necesita quien ve la cartera completa: es ahí donde se nota que una fila no
      // es un cliente. Ver lib/clients/kind.ts.
      { key: "classify", label: "Clasificar empresas (cliente/prospecto/aliado/interno)", enforced: true },
      // Decidir los datos de la empresa (R1, 2026-10-24, decisión de Elías): usar, editar o descartar lo que proponen la
      // IA y el equipo, y editar un dato a mano (también el TAM). Sin la celda, la persona propone y decide otro. La
      // traen CSE, CSL, Ventas y los super admin. Ver lib/clients/datos-de-la-empresa.ts.
      { key: "decidirDatos", label: "Decidir los datos de la empresa (usar, editar o descartar propuestas)", enforced: true },
    ],
  },
  {
    key: "handoff",
    label: "Handoff",
    actions: [
      { key: "create", label: "Crear handoff", enforced: true },
      { key: "write", label: "Editar handoff", enforced: true },
      GENERATE,
      REGENERATE,
      {
        /* Confirmar los RESULTADOS que persigue el cliente (2026-10-02): la IA los propone (o los lee
           del handoff) y una persona los confirma; sin confirmar, el diagnóstico los muestra «Por
           validar» (lib/handoff/resultados-medibles.ts). Celda
           propia y no `write` porque va al CSE (decisión de Elías), que NO edita el handoff: es
           quien conoce al cliente y el resultado es el criterio de éxito de SU implementación.
           Solo abre esa sección; el resto del documento sigue siendo de `write`. */
        key: "confirmarResultados",
        label: "Confirmar los resultados que persigue el cliente",
        enforced: true,
      },
      {
        /* Congelar el handoff y pedirle sugerencias («Buscar lo nuevo») una vez congelado (etapa 3b, DECISIONS
           «El handoff se congela», 2026-10-10). Celda propia y no `regenerate` porque va al CSE, que NO regenera
           el handoff: congelar deja lo vendido como foto fija y las sugerencias solo suman borradores que una
           persona usa o descarta; ninguna de las dos reescribe el documento. «Rehacer desde cero» sí lo reescribe
           y sigue pidiendo `regenerate`. Aplicar el cronograma que propone el handoff congela solo, por la regla,
           sin mirar esta celda. */
        key: "congelar",
        label: "Congelar el handoff y buscar lo nuevo en las reuniones",
        enforced: true,
      },
    ],
  },
  {
    key: "kickoff",
    label: "Kickoff",
    actions: [GENERATE, REGENERATE],
  },
  {
    key: "desarrollo",
    label: "Desarrollo (requerimiento técnico)",
    actions: [
      GENERATE,
      REGENERATE,
      // La estimación de esfuerzo la escribe el EQUIPO TÉCNICO tras leer el requerimiento,
      // no cualquiera que pueda ver el documento. Es una celda de la matriz (no un whitelist
      // de roles en código) justamente para que sumar un perfil técnico nuevo sea prender un
      // switch en /team, sin deploy.
      { key: "estimate", label: "Estimar esfuerzo (horas/fecha)", enforced: true },
      // La firma «Validado» del diseño de la integración (2026-12-04, lib/firmas/firmas.ts): después de la mesa de
      // alineación, quien lo puede defender con el cliente. La firma técnica pide `estimate` (el equipo técnico).
      { key: "validate", label: "Validar el diseño de la integración", enforced: true },
    ],
  },
  {
    key: "exploracion",
    label: "Exploración (descubrimiento del negocio)",
    actions: [GENERATE, REGENERATE],
  },
  {
    key: "implementacion",
    label: "Implementación (guía de construcción)",
    actions: [GENERATE, { key: "regenerate", label: "Regenerar con IA", enforced: true }],
  },
  {
    key: "entrega",
    label: "Entrega (documento de cierre)",
    actions: [GENERATE, { key: "regenerate", label: "Regenerar con IA", enforced: true }],
  },
  {
    key: "planificacion",
    label: "Planificación",
    actions: [GENERATE, { key: "regenerate", label: "Regenerar con IA", enforced: true }],
  },
  {
    key: "diagnostico",
    label: "Diagnóstico",
    actions: [GENERATE, { key: "regenerate", label: "Regenerar con IA", enforced: true }],
  },
  {
    key: "procesos",
    label: "Procesos",
    actions: [
      GENERATE,
      REGENERATE,
      { key: "manage", label: "Administrar implementaciones", enforced: true },
    ],
  },
  {
    key: "cronograma",
    label: "Cronograma",
    actions: [
      { key: "write", label: "Editar (tareas, fases, fechas)", enforced: true },
      { key: "delete", label: "Borrar tareas y fases", enforced: true },
      GENERATE,
      { key: "regenerate", label: "Regenerar con IA", enforced: true },
      // SUGERIR ≠ ESCRIBIR: quien tiene esta celda propone una particularidad que el CSE
      // revisa y recién entonces se vuelve real. Existe para que el equipo técnico (que ve
      // los atrasos y las pruebas de conectividad) tenga canal SIN poder tocar el cronograma.
      { key: "suggest", label: "Sugerir particularidades (sin aplicarlas)", enforced: true },
    ],
  },
  {
    // EL ASISTENTE QUE CONVERSA (2026-08-19). Es una superficie NUEVA: el CSE le pide un
    // cambio hablando y el asistente responde qué se puede, qué cuesta y qué fecha mueve.
    //
    // ⛔ `aplicar` nace declarada y NO enforced a propósito, para no hacer DOS migraciones de
    // permisos: hoy el chat no aplica nada (emite una instrucción que el editor de siempre
    // ejecuta con su propia celda). Cuando el botón de aplicar exista, esta celda se flipea y
    // ⛔ se chequea JUNTO con la del documento (`cronograma.write` / la de la pieza): el chat
    // nunca puede otorgar más de lo que la persona ya tenía parada en el canvas.
    key: "asistente",
    label: "Asistente (chat sobre un documento)",
    actions: [
      { key: "read", label: "Conversar con el asistente", enforced: true },
      { key: "aplicar", label: "Aplicar lo acordado en el chat", enforced: false },
    ],
  },
  {
    // El PROYECTO como contenedor, no su contenido. Las celdas por pieza (kickoff,
    // desarrollo, exploración…) gobiernan generar y regenerar con IA; ninguna cubría
    // borrar el canvas entero, que hasta 2026-07-24 solo pedía acceso al cliente.
    // O sea: borrar UNA tarea del cronograma exigía capacidad, y borrar el canvas que
    // la contiene no exigía nada. Esta sección cierra esa asimetría.
    key: "proyectos",
    label: "Proyectos (estructura)",
    actions: [
      {
        // Dar de alta un proyecto (Tanda C). Es celda PROPIA y no reusa `handoff.create`
        // a propósito: arrancar un proyecto y redactar su documento de handoff son dos
        // cosas distintas. Hoy los líderes de CS pueden editar, generar y regenerar un
        // handoff pero no pueden arrancar un proyecto — una asimetría que existía solo
        // porque el único botón de alta vivía adentro del asistente de handoff.
        key: "create",
        label: "Dar de alta un proyecto",
        enforced: true,
      },
      {
        key: "deleteCanvas",
        label: "Eliminar un canvas del proyecto",
        enforced: true,
      },
      {
        /* Marcar o desmarcar "interno" DESPUÉS del alta. Celda propia y no `create` porque son
           dos momentos distintos: dar de alta es una decisión de arranque; esto cambia si un
           proyecto que ya está andando FACTURA o no. Quien puede crear no necesariamente debería
           poder sacar de cobranza algo que ya está en marcha. */
        key: "marcarInterno",
        label: "Marcar un proyecto como interno",
        enforced: true,
      },
      {
        /* Aceptar una sugerencia de Nexus sobre el ESTADO o la ETAPA del proyecto y mandarla a
           HubSpot. Celda propia y no `marcarInterno` porque el peso es otro: interno saca de
           cobranza (plata), esto mueve la tarjeta de columna y el semáforo que mira todo el
           equipo. Y va al CSE —que `marcarInterno` no tiene— porque es quien sabe cómo va el
           proyecto: si mantener el tablero al día exigiera al liderazgo, el tablero seguiría
           viejo, que es exactamente el problema que esto viene a resolver. */
        key: "cambiarEstadoHubspot",
        label: "Cambiar el estado y la etapa del proyecto en HubSpot",
        enforced: true,
      },
      {
        /* Reasignar el CSE encargado de una CUENTA desde el listado de clientes: escribe
           `csl_encargado` en TODOS los proyectos del cliente que están en el pipeline de
           Implementación de HubSpot.

           Celda propia, y del lado del LIDERAZGO (decisión de Elías, 2026-08-21) — no del CSE
           como `cambiarEstadoHubspot`. El peso es otro: aquello mantiene al día un tablero;
           esto mueve CARTERA. Y `csl_encargado` es lo que decide QUIÉN VE EL CLIENTE
           (`lib/auth/access.ts`), así que un CSE que pudiera reasignar podría sacarse de encima
           —o quitarle a otro— el acceso a una cuenta entera sin que nadie lo apruebe. */
        key: "reasignarEncargado",
        label: "Reasignar el CSE encargado de un cliente",
        enforced: true,
      },
    ],
  },
  {
    /* ── ÉXITO DEL CLIENTE ─────────────────────────────────────────────────
       Hasta 2026-08-16 esta área no tenía celda propia: cabalgaba sobre
       `clientes.viewAll` vía el compat de `seeAllClients`, y la cabecera de este
       archivo ya anticipaba que separarlas sería «1 entrada nueva acá».

       POR QUÉ SE SEPARA AHORA. Ver todos los clientes y hacer éxito del cliente
       son dos cosas distintas, y atarlas dejaba al CSE —que ES quien hace éxito
       del cliente— fuera de su propia pantalla, mientras Ventas, Desarrollo y
       Marketing entraban por ser roles «que ven todo». Al revés de lo que hace
       falta.

       ⚠ ESTO NO ES «VER TODOS LOS CLIENTES». El row-level sigue viviendo aparte
       (`lib/auth/access.ts`): un CSE con esta celda ve el área acotada a SUS
       clientes, porque `accessibleClientWhere` se aplica igual. Y los datos de
       partner (uso, UUS, MRR) siguen siendo de CSL y SUPER_ADMIN por su propio
       chequeo de rol en la página — esta celda no los destraba.

       ⛔ APAGADA DESDE EL 2026-10-04 (`enforced: false`). Decisión de Elías: el área es de la
       CSL y de dirección, por ROL y fuera de la matriz (`lib/cs/acceso.ts`, como Roles). El
       índice pasó a mostrar la cartera entera en dinero. Ningún guard consulta ya esta celda,
       así que el modal de /team la oculta: un switch que no hace nada miente. Se deja declarada
       para que las filas viejas de `RolePermission` sigan leyéndose sin error. */
    key: "customerSuccess",
    label: "Éxito del cliente",
    actions: [
      { key: "read", label: "Acceder al área de Éxito del cliente", enforced: false },
      /* `marcarPrioridad` (2026-10-29, pedido de Elías): marcar una cuenta como prioritaria (más seguimiento) con un
         motivo, desde la Cartera y desde la cuenta. Enforced: la pide POST /api/cs/prioridad/[clientId]. Por defecto la
         tiene la CSL (y SUPER_ADMIN, que es all-true). Va en esta sección aunque `read` esté apagada: el área sigue
         siendo de la CSL y dirección por rol; esta celda dice quién de los que entran puede marcar. */
      { key: "marcarPrioridad", label: "Marcar cuentas prioritarias (más seguimiento)", enforced: true },
    ],
  },
  {
    key: "ventas",
    label: "Ventas / Propuestas",
    actions: [
      { key: "read", label: "Acceder al área", enforced: true },
      // enforced desde 2026-07-24: su primer guard real es el TAM del cliente
      // (PATCH /api/clients/[id]/classification). El área de Ventas es quien
      // estima cuánto vale una cuenta; el resto la ve pero no la escribe.
      { key: "write", label: "Editar (incluye el TAM de un cliente)", enforced: true },
    ],
  },
  {
    /* Preventa (2026-10-06): su propia sección para que TODO Customer Success la use sin entrar al
       resto de Ventas (propuestas, TAM, SICOP). Decisión de Elías: la exploración de una empresa en
       venta la hace también quien después la implementa. Armar la propuesta comercial desde el
       lienzo sigue pidiendo `ventas.write`. */
    key: "preventa",
    label: "Preventa",
    actions: [
      { key: "read", label: "Ver las preventas", enforced: true },
      { key: "write", label: "Trabajar una preventa (crearla, editarla, correr el agente)", enforced: true },
    ],
  },
  {
    key: "marketing",
    label: "Marketing y Contenido",
    actions: [
      { key: "read", label: "Acceder al área", enforced: false },
      { key: "write", label: "Editar (insumos, ingesta, aprobar)", enforced: true },
    ],
  },
  {
    key: "cobranza",
    label: "Cobranza",
    actions: [
      { key: "read", label: "Acceder al módulo", enforced: true },
      /* ⚠ `write` estuvo declarada y APAGADA: ningún guard la consultaba, así que el switch
         ni aparecía en /team y quien podía MIRAR la cartera podía revertir una factura o
         deshacer un cobro confirmado. Se encendió al agregar «liberar facturas», que es una
         operación con plata adentro. Medido antes de encenderla: ningún rol ni persona se
         queda afuera — ADMIN y SUPER_ADMIN son los únicos con la sección y los dos ya la
         tenían concedida (scripts/inspect-liberar-facturas.ts, bloque A). */
      { key: "write", label: "Editar (incluye liberar facturas)", enforced: true },
    ],
  },
  /* Gastos SIN salarios (rediseño de Finanzas, 2026-10-03, docs/finanzas-rediseno-plan.md): los gastos del mes, los costos
     recurrentes que no son salarios y las tarjetas. Es lo que registra Dinia. ⛔ Los salarios —planilla, aguinaldo,
     comisiones de vendedor y los costos de categoría Salario— NO entran acá: siguen solo para Super Admin, con su guarda
     propia (`guardCostosAccess`) y sus pruebas de privacidad. Las rutas de este permiso viven bajo /api/finanzas/gastos,
     /recurrentes y /tarjetas, y nunca leen un salario. */
  {
    key: "gastos",
    label: "Gastos (sin salarios)",
    actions: [
      { key: "read", label: "Ver los gastos del mes, los recurrentes y las tarjetas", enforced: true },
      { key: "write", label: "Anotar y editar gastos, recurrentes y tarjetas", enforced: true },
    ],
  },
  /* Comisiones de vendedor y aguinaldo para UNA persona (2026-10-06, pedido de Elías: Dinia las ve y las edita, y ve
     salarios). Son remuneración: se dan solo con el override de cada persona, nunca con la plantilla de un rol
     (`soloPorPersona`), y el chequeo vive en lib/auth/salarios-por-persona.ts, no en `can()`. Planilla, salarios y caja
     neta siguen solo para Super Admin. */
  // La planilla por persona (2026-10-07): el calendario, el historial y los salarios. Misma regla: solo override.
  {
    key: "planilla",
    label: "Planilla (salarios de cada persona)",
    soloPorPersona: true,
    actions: [
      { key: "read", label: "Ver el calendario, el historial y los salarios", enforced: true },
      { key: "write", label: "Anotar, pagar y corregir quincenas, y editar salarios", enforced: true },
    ],
  },
  {
    key: "comisionesVendedor",
    label: "Comisiones de vendedor (remuneración)",
    soloPorPersona: true,
    actions: [
      { key: "read", label: "Ver las comisiones de los vendedores y su historial", enforced: true },
      { key: "write", label: "Liquidar, confirmar si se pagó una cuota y editar las reglas", enforced: true },
    ],
  },
  {
    key: "aguinaldo",
    label: "Aguinaldo (muestra lo que ganó cada persona)",
    soloPorPersona: true,
    actions: [{ key: "read", label: "Ver el aguinaldo de cada persona", enforced: true }],
  },
  /* La caja y los pagos (2026-11-13, María José asume cobros, pagos y facturación desde el 15 de noviembre): el punto de
     equilibrio, la caja neta y «Dónde está la plata» (saldos de banco, proyección al cierre y pagos de la semana). Ve
     la planilla SUMADA, nunca persona por persona: eso sigue en la celda `planilla`. Solo por persona, como los
     salarios: es toda la plata de la empresa. El chequeo vive en lib/auth/salarios-por-persona.ts. */
  {
    key: "tesoreria",
    label: "Caja y pagos (planilla sumada, sin salarios de cada persona)",
    soloPorPersona: true,
    actions: [
      { key: "read", label: "Ver el punto de equilibrio, la caja neta y dónde está la plata", enforced: true },
      { key: "write", label: "Cargar saldos, anotar pagos y reservas, y marcar la revisión del día", enforced: true },
    ],
  },
  /* Tareas internas (docs/tareas-plan.md §11). Lo propio no lleva celda: anotar, sugerir, decidir lo tuyo, revisar tu
     semana y leer una reunión son de todo interno. ⚠ RETIRADA el 2026-10-16 (fase 0.1 de
     docs/nexus-sistema-de-trabajo-plan.md): el líder de un sprint ya no es un permiso sino un dato,
     `TeamMember.lideraEquipos`, que se elige en Equipo y puede ser de más de un sprint. Nadie tenía la celda. Queda
     declarada y oculta (`enforced: false`) para que un override viejo se siga leyendo sin error. */
  {
    key: "tareas",
    label: "Tareas internas (líder del sprint de su equipo)",
    soloPorPersona: true,
    actions: [{ key: "manage", label: "Liderar el sprint de su equipo (retirada: se elige en «Lidera los sprints de»)", enforced: false }],
  },
  {
    key: "conocimientos",
    label: "Conocimientos",
    actions: [{ key: "write", label: "Editar documentos", enforced: true }],
  },
  /* Documentación: la base de conocimiento del EQUIPO (`/documentacion`). Leer es de todo
     interno —el menú no tiene gate—, así que no hay acción `read`. `manage` es lo que ordena la
     base entera: archivar y restaurar páginas ajenas, bloquear y desbloquear, y editar las
     bloqueadas. ⚠ No confundir con `conocimientos`: ésa es la biblioteca que leen los AGENTES. */
  {
    key: "documentacion",
    label: "Documentación",
    actions: [
      { key: "write", label: "Crear y editar páginas", enforced: true },
      { key: "manage", label: "Archivar, restaurar y bloquear páginas", enforced: true },
    ],
  },
  /* Trivias (2026-11-19): juegos de preguntas en vivo para el coaching del equipo. Por defecto solo SUPER_ADMIN
     (all-true): ningún rol la trae en DEFAULT_MATRIX y se abre desde /team. JUGAR no pide esta sección: basta ser
     del equipo (app/api/trivia/play/** pide guardInternalUser). */
  {
    key: "trivias",
    label: "Trivias",
    actions: [
      { key: "read", label: "Ver el módulo: las trivias propias y las partidas que condujo", enforced: true },
      { key: "write", label: "Crear, editar y lanzar trivias", enforced: true },
    ],
  },
  /* El conector de Claude (fase 1, 2026-12-03, docs/plan-conector-claude.md › 2.3): conectar el Claude de la persona a
     Nexus para que LEA lo que ella ve y, desde la fase 3 (2026-12-04), guarde con su aprobación lo mismo que ella puede
     guardar en la pantalla (cada herramienta pide además la celda de lo que hace). Ningún rol la trae en DEFAULT_MATRIX: solo SUPER_ADMIN (all-true),
     y Elías la enciende por persona en Equipo. Sin ella no se puede «Permitir» y una conexión ya hecha responde 401
     desde la próxima llamada (lib/conector-claude/persona-server.ts). */
  {
    key: "conectorClaude",
    label: "Conector de Claude",
    actions: [{ key: "usar", label: "Conectar su Claude a Nexus (leer y, con su aprobación, guardar notas, elegir reuniones y generar documentos)", enforced: true }],
  },
  /* Plantillas HTML del conector (piloto del 5 dic, DECISIONS «Plantillas HTML del conector»): Nexus es el dueño de las
     plantillas que el Claude de cada persona llena y sube. Verlas y su aprendizaje es de todo interno (sin celda);
     SUBIR una versión nueva (lo que todos usan desde ese momento) es esta celda: CSL y SUPER_ADMIN por defecto (Alex y
     Elías), y a alguien más (Marco) se le prende en Equipo. */
  {
    key: "plantillas",
    label: "Plantillas",
    actions: [{ key: "edit", label: "Subir una versión nueva de una plantilla (la que usan todos desde ese momento)", enforced: true }],
  },
  {
    key: "equipo",
    label: "Equipo",
    actions: [{ key: "manage", label: "Gestionar equipo y permisos", enforced: true }],
  },
  {
    key: "agentes",
    label: "Agentes",
    actions: [
      { key: "read", label: "Ver catálogo", enforced: true },
      { key: "manage", label: "Administrar agentes", enforced: true },
    ],
  },
  {
    key: "auditoria",
    label: "Auditoría",
    actions: [
      { key: "read", label: "Ver auditorías", enforced: true },
      { key: "delete", label: "Eliminar registros", enforced: true },
    ],
  },
  {
    key: "configuracion",
    label: "Configuración",
    actions: [
      { key: "read", label: "Acceder", enforced: true },
      { key: "manage", label: "Administrar configuración", enforced: true },
    ],
  },
] as const satisfies readonly SectionDef[];

/** Claves de sección válidas (derivadas del registry — compile-time). */
export type SectionKey = (typeof PERMISSION_SECTIONS)[number]["key"];

/** Claves de acción válidas PARA una sección dada (compile-time). */
export type ActionKeyOf<S extends SectionKey> = Extract<
  (typeof PERMISSION_SECTIONS)[number],
  { key: S }
>["actions"][number]["key"];

/** Una celda válida de la matriz — par sección/acción correlacionado. */
export type PermissionCell = {
  [S in SectionKey]: { section: S; action: ActionKeyOf<S> };
}[SectionKey];

const SECTION_BY_KEY = new Map(PERMISSION_SECTIONS.map((s) => [s.key as string, s]));

/** Def de la sección, o undefined si la clave no existe en el registry. */
export function sectionByKey(key: string): SectionDef | undefined {
  return SECTION_BY_KEY.get(key);
}

/** ¿La celda sección/acción existe en el registry? (para validación runtime) */
export function isKnownCell(section: string, action: string): boolean {
  return !!SECTION_BY_KEY.get(section)?.actions.some((a) => a.key === action);
}

/** Mapa COMPLETO con toda celda del registry en el valor dado. */
export function uniformMap(value: boolean): PermissionMap {
  const sections: PermissionMap["sections"] = {};
  for (const s of PERMISSION_SECTIONS) {
    sections[s.key] = {};
    for (const a of s.actions) sections[s.key][a.key] = value;
  }
  return { v: 1, sections };
}

/** Mapa all-true — lo que ve un SUPER_ADMIN (hardcodeado, anti-lockout). */
export function allTrueMap(): PermissionMap {
  return uniformMap(true);
}
