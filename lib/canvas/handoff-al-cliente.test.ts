import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { PIECES } from "@/lib/pieces/registry";

/**
 * lib/canvas/handoff-al-cliente.test.ts — EL HANDOFF ES INTERNO Y NO TODOS LOS LECTORES LO SON.
 *
 * ── QUÉ ES EL PROBLEMA ───────────────────────────────────────────────────────
 * El canvas Handoff está escrito para que Smarteam se entienda a sí misma: incluye los riesgos y
 * banderas rojas SOBRE el cliente, por qué nos eligieron, los acuerdos comerciales y el estado
 * interno al momento del traspaso. Algunos documentos que lo leen los abre el CLIENTE.
 *
 * La defensa NO es el prompt. `loadHandoffContext` acepta un `includeKeys` justamente porque la
 * regla del repo es **filtrar datos, no rogarle al modelo**: lo que no entra al contexto no puede
 * salir, ni por una instrucción ambigua ni por una regeneración con una instrucción del CSE.
 *
 * ── LAS DOS FUGAS QUE ESTE ARCHIVO CIERRA (2026-08-16) ───────────────────────
 *  1. **El regen por bloque del kickoff.** La generación COMPLETA filtraba; regenerar UN bloque
 *     leía el handoff entero. O sea que el mismo documento salía distinto según por dónde se
 *     hubiera generado, y el camino corto se saltaba el gate del camino largo.
 *  2. **La Entrega.** Misma clase, y ésta no estaba en el plan: se comparte al cliente con
 *     enlace y contraseña igual que el kickoff, y leía el handoff sin filtro.
 *
 * ── POR QUÉ UN CENSO Y NO UN TEST POR RUTA ──────────────────────────────────
 * El modo de falla es de OMISIÓN: nadie rompe esto: alguien escribe un lector NUEVO y no se
 * acuerda. Un test por ruta protege lo que ya existe y deja pasar justamente al próximo, que es
 * el que va a fallar. Acá el censo tiene que estar COMPLETO: un lector sin declarar pone el
 * archivo en rojo hasta que alguien escriba a qué documento alimenta y si ese documento se
 * entrega.
 */

const RAIZ = process.cwd();
const leer = (rel: string) => fs.readFileSync(path.join(RAIZ, rel), "utf8");

/**
 * Cuánto se acerca al cliente lo que ese lector produce.
 *
 *  · `directo`      — el texto del modelo se pinta en un documento que el cliente abre. EXIGE
 *                     allowlist: entre el modelo y el cliente no hay ningún humano.
 *  · `por_curacion` — el modelo produce algo ESTRUCTURADO (tareas, estados) que un humano
 *                     confirma antes de que se publique. No exige allowlist, pero se declara.
 *  · `interno`      — el resultado no sale de Smarteam.
 */
type Exposicion = "directo" | "por_curacion" | "interno";

interface Lector {
  archivo: string;
  /**
   * Literal que identifica ESTA llamada dentro del archivo. Solo hace falta cuando el archivo
   * tiene MÁS DE UN lector; con uno solo, el archivo ya la identifica.
   *
   * ⚠ El censo es por LLAMADA y no por archivo justamente por `analyze/route.ts`: ahí conviven
   * el kickoff (que el cliente abre) y una rama dormida de planificación (interna). Con un censo
   * por archivo, sumarle una segunda llamada a un archivo ya declarado entraba sin que nadie la
   * mirara — el mismo agujero de omisión que esto vino a tapar.
   *
   * ⛔ EL ANCLA NUNCA ES LO QUE SE VERIFICA. Anclar en `KICKOFF_HANDOFF_KEYS` parecía natural y
   * estaba mal: al sacar la allowlist, la llamada dejaba de emparejar y el rojo salía por «no
   * está en el censo» en vez de por «se llevó la allowlist». Sigue siendo rojo, pero manda a la
   * persona a agregar una línea al censo — que es exactamente lo contrario de lo que hay que
   * hacer. Lo cazó romper la guarda a propósito.
   */
  ancla?: string;
  /** Qué documento alimenta. `null` cuando no es una pieza del registro. */
  pieza: string | null;
  exposicion: Exposicion;
  porque: string;
}

/**
 * ⚠ EL CENSO. Toda llamada a `loadHandoffContext` de producción vive acá, con su decisión escrita.
 * Agregar un lector sin agregarlo a esta tabla pone el archivo en rojo — es el punto.
 */
const LECTORES: Lector[] = [
  {
    // Hasta el 2026-10-17 vivía adentro de analyze/route.ts; se mudó a su runner (lo llama `generarEntregable`).
    archivo: "lib/canvas/kickoff-generate.ts",
    pieza: "kickoff",
    exposicion: "directo",
    porque: "la generación completa del kickoff, que el cliente abre con enlace y contraseña",
  },
  {
    archivo: "app/api/clients/[id]/analyze/route.ts",
    ancla: "isPlanificacionGroupLegacy",
    pieza: "planning",
    exposicion: "directo",
    porque:
      "rama LEGACY del grupo planificación, para agentes dormidos: el agente vivo ya no pasa " +
      "por acá (short-circuit por id al runner del motor). Desde el 2026-10-02 la planificación " +
      "se comparte con el cliente por enlace, así que también esta rama pasa la allowlist",
  },
  {
    archivo: "app/api/projects/[projectId]/canvas-sections/[sectionId]/blocks/regenerate/route.ts",
    pieza: "kickoff",
    exposicion: "directo",
    porque:
      "regenerar UN bloque del kickoff con una instrucción: el mismo documento por otra puerta",
  },
  {
    archivo: "app/api/projects/[projectId]/canvas-assist/route.ts",
    pieza: "kickoff",
    exposicion: "directo",
    porque: "asistente de edición sobre el kickoff y el requerimiento técnico, los dos externos",
  },
  {
    archivo: "lib/guia-exploracion/agente.ts",
    pieza: "exploration",
    exposicion: "interno",
    porque:
      "el agente de la guía de exploración (reemplazó al informe el 2026-10-02): documento interno " +
      "del CSE, que nunca se publica — igual lleva la allowlist de Exploración por prolijidad",
  },
  {
    archivo: "lib/exploraciones/fuentes-del-proyecto.ts",
    pieza: "exploration",
    exposicion: "interno",
    porque:
      "el agente de la exploración del proyecto (el lienzo de la preventa con las preguntas de Customer " +
      "Success, 2026-10-07): lee el handoff para preguntar desde lo vendido. Herramienta interna del CSE, " +
      "nunca se publica; lo que confirma va a Información del cliente como sugerencia",
  },
  {
    archivo: "lib/cuestionario/prellenar.ts",
    pieza: "questionnaires", // los Cuestionarios son su propia pieza desde el 2026-10-11 (antes, dentro de Exploración)
    exposicion: "directo",
    porque:
      "prellena el cuestionario previo: el cliente ve cada respuesta como «esto es lo que " +
      "entendimos» en su enlace, sin que nadie la revise antes — usa la allowlist del kickoff",
  },
  {
    archivo: "lib/canvas/entrega-generate.ts",
    pieza: "delivery",
    exposicion: "directo",
    porque: "el documento de cierre: se comparte al cliente igual que el kickoff",
  },
  {
    archivo: "lib/handoff/resumen.ts",
    pieza: null, // no escribe una pieza: escribe `Project.handoffResumen`, un campo de cabecera
    exposicion: "interno",
    porque:
      "«¿qué se vendió?» en tres frases, para la cabecera de la sección de handoff. Lee el " +
      "documento ENTERO a propósito —incluida «Se conversó y no se vendió»—: es lo que le " +
      "permite no confundir lo vendido con lo que quedó afuera, que es justo el error que un " +
      "resumen de tres frases puede cometer. No lleva allowlist porque el resultado no sale de " +
      "Smarteam: vive en la ficha interna del proyecto y no entra a ningún documento del cliente. " +
      "⚠ SI ALGÚN DÍA ESTE TEXTO SE MUESTRA AFUERA —un portal, un correo automático— hay que " +
      "filtrar el contexto ANTES: el prompt no es la defensa",
  },
  {
    archivo: "scripts/backfill-resumen-handoff.ts",
    pieza: null,
    exposicion: "interno",
    porque:
      "solo MIDE el largo del documento para el simulacro (cuántos handoffs tienen algo que resumir " +
      "y cuánto costaría). El texto no sale del script: el resumen lo escribe `generarResumenDeHandoff`, " +
      "que ya está en este censo",
  },
  {
    archivo: "scripts/sondeo-de-hechos.ts",
    pieza: null,
    exposicion: "interno",
    porque:
      "el sondeo de hechos (memoria de la cuenta, etapa 5; no se despliega) le pasa a la lectura de hechos SOLO el " +
      "alcance vendido de cada proyecto vinculado, recortado, para que sepa de qué proyecto habla cada hecho. Lo que " +
      "sale va a un reporte local (backups/), nunca a un documento del cliente",
  },
  {
    archivo: "lib/seguimiento/hechos-server.ts",
    pieza: null,
    exposicion: "interno",
    porque:
      "la lectura de hechos de cada reunión (memoria de la cuenta, etapa 6) le pasa SOLO el alcance vendido de cada " +
      "proyecto vinculado, recortado, para que sepa de qué proyecto habla cada hecho. Los hechos son internos: nada " +
      "de lo que ve el cliente los lee (lib/seguimiento/hechos-internos.test.ts); una novedad la aplica una persona",
  },
  {
    archivo: "lib/sessions/post-process.ts",
    pieza: null,
    exposicion: "interno",
    porque:
      "el análisis de cada reunión lee SOLO el alcance vendido y lo que quedó afuera, para reconocer un " +
      "pedido fuera de alcance (2026-10-02). Lo que produce —la minuta, los compromisos y los pedidos— es " +
      "interno: ningún documento del cliente lo lee. Desde la etapa 2 de la memoria de la cuenta solo lo " +
      "pide en una reunión de un CLIENTE con proyecto principal, y los compromisos van a propuestas de Tarea",
  },
  {
    archivo: "lib/sessions/post-process-viejo.ts",
    pieza: null,
    exposicion: "interno",
    porque:
      "la copia congelada del post-proceso de antes de la etapa 2 (el retroceso de SEGUIMIENTO_REUNIONES_ENABLED=0). " +
      "Lee lo mismo que el post-proceso —solo el alcance vendido y lo que quedó afuera— y lo que produce es interno",
  },
  {
    archivo: "lib/handoff/lo-comprado-server.ts",
    pieza: "diagnosis",
    exposicion: "directo",
    porque:
      "lo comprado (2026-12-03, caso Cúprica): una lectura corta compara la reunión de handoff con el handoff escrito. " +
      "Lee las secciones de alcance —también las promesas y lo que está en curso, internas: ahí estaba la landing " +
      "de la feria que no se compró—. Lo que dice del handoff (`noCoincide`) solo lo ve el CSE en el aviso; a los " +
      "documentos del cliente (diagnóstico, Planificación, cronograma) llega solo lo comprado y lo ofrecido sin " +
      "comprar, en una línea, sin montos ni nombres, y solo si su frase está en la REUNIÓN (`bloqueDeLoComprado`)",
  },
  {
    archivo: "lib/handoff/proponer-resultados.ts",
    pieza: "diagnosis",
    exposicion: "directo",
    porque:
      "propone la lista de resultados del cliente cuando el handoff no la escribió (2026-10-02). Es la " +
      "MISMA lista que muestran los objetivos del diagnóstico, que se le presenta al cliente: por eso " +
      "lee el handoff con la allowlist del diagnóstico, aunque después la confirme el CSE",
  },
  {
    archivo: "lib/clients/ficha-propuesta.ts",
    ancla: 'origen: "Handoff"',
    pieza: "client-info",
    exposicion: "por_curacion",
    porque:
      "propone la FICHA del cliente al generarse un handoff. La ficha es interna y lleva a " +
      "propósito la motivación de compra; lo que la IA escribe queda como PROPUESTA que el CSE " +
      "confirma campo por campo. Hacia un documento del cliente solo sale lo confirmado y por " +
      "`fichaParaPrompt({ paraDocumentoDelCliente: true })`, que corta los campos internos",
  },
  {
    archivo: "lib/clients/ficha-propuesta.ts",
    ancla: "loadCuestionarioContext(p.id)",
    pieza: "client-info",
    exposicion: "por_curacion",
    porque: "«Actualizar con IA» de la ficha: los handoffs de todos los proyectos del cliente, misma curación",
  },
  {
    // Desde el 2026-09-28 lo arma una sola función que usan la generación Y «Mejorar con IA».
    archivo: "lib/canvas/diagnostico-fuentes.ts",
    pieza: "diagnosis",
    exposicion: "directo",
    porque: "el diagnóstico se le presenta al cliente",
  },
  {
    // 2026-10-02: lee SOLO «Resultados que el cliente necesita alcanzar» (allowlist de una sección,
    // la misma que ya leen el kickoff, el diagnóstico y la entrega) para dejarla como lista medible.
    archivo: "lib/handoff/resultados.ts",
    pieza: "diagnosis",
    exposicion: "directo",
    porque:
      "los objetivos cuantitativos del diagnóstico muestran la línea base y la meta de esta lista, y el diagnóstico se le presenta al cliente",
  },
  {
    archivo: "lib/canvas/desarrollo-generate.ts",
    pieza: "tech-requirements",
    exposicion: "directo",
    porque: "el requerimiento técnico tiene vista externa para el dev del cliente",
  },
  {
    /* Artefactos, etapa V3 (2026-10-29): genera las COPIAS de cada tipo (otra planificación, un plan de adopción, una
       integración técnica). La allowlist es la del tipo (`handoffKeysDelTipo`, lib/artefactos/catalogo.ts), que un test
       exige para todo tipo que admite copias. Se declara con la planificación: la más amplia de las que leen el cliente. */
    archivo: "lib/artefactos/generar-server.ts",
    pieza: "planning",
    exposicion: "directo",
    porque: "las copias de los tipos que lee el cliente se comparten con su enlace, sin un humano que filtre el handoff",
  },
  {
    archivo: "lib/canvas/exploracion-generate.ts",
    pieza: "exploration",
    exposicion: "interno",
    porque: "documento de descubrimiento, no se entrega — igual lleva allowlist por prolijidad",
  },
  {
    archivo: "lib/canvas/planificacion-generate.ts",
    pieza: "planning",
    exposicion: "directo",
    porque: "la planificación se le comparte al cliente por enlace desde el 2026-10-02",
  },
  {
    archivo: "lib/canvas/implementacion-generate.ts",
    pieza: "implementation",
    exposicion: "interno",
    porque: "es la guía de trabajo del CSE, no un entregable",
  },
  {
    archivo: "lib/contexto/cargar.ts",
    ancla: "cargarContextoDelDetalle",
    pieza: "timeline",
    exposicion: "por_curacion",
    porque:
      "el agente de detalle emite TÍTULOS DE TAREA, no prosa, y el CSE los cura antes de que " +
      "el cronograma se publique. Desde el 2026-08-16 también la PRIMERA generación pasa por " +
      "curación (`pedirPropuestaDeDetalle` pide una propuesta; el acordeón la cura antes de escribir)",
  },
  /* E4 (2026-09): salió la entrada de `cargarContextoDelAssist` (el MODIFICADOR del cronograma, «Pedir
     cambio con IA»): se retiró y su llamada al handoff se borró con él. */
  {
    archivo: "lib/contexto/cargar.ts",
    /* ⚠ El ancla va DESPUÉS de la llamada (el armado de sus fuentes, dentro de los 320 caracteres
       que el censo mira hacia adelante) y no en el nombre del cargador: este lee el handoff recién
       después de confirmar que hay material, así que la firma queda a más de 260 caracteres. */
    ancla: "fuentesDeEstructura",
    pieza: "timeline",
    exposicion: "por_curacion",
    porque:
      "el revisor de fases y tiempos de «Regenerar todo» (2026-09-23): propone nombres y semanas " +
      "de fase que el CSE acepta uno por uno en el Gantt; nunca escribe notas ni tareas. Un nombre " +
      "de fase aceptado lo lee el cliente: por eso el armador lo pasa por la frontera y descarta el " +
      "que trae una fecha, un plazo, un monto o la cita de la fuente",
  },
  {
    archivo: "lib/timeline/regenerate-progress.ts",
    pieza: "timeline",
    exposicion: "por_curacion",
    porque: "el agente de avance solo propone un borrador de estados que el CSE confirma",
  },
  {
    archivo: "lib/projects/project-brief.ts",
    pieza: null,
    exposicion: "interno",
    porque: "el resumen «cómo va este proyecto» es del equipo; nunca sale de Nexus",
  },
  {
    archivo: "lib/handoff/sugerencias-server.ts",
    pieza: "handoff",
    exposicion: "interno",
    porque:
      "«Buscar lo nuevo» sobre un handoff congelado (etapa 3b): lee lo que ya dice el handoff (sin las " +
      "sugerencias que nadie revisó) para no repetirlo, y deja sugerencias en borrador EN el handoff, que es " +
      "interno. Lo que alguien usa pasa a ser handoff y llega al cliente solo por las allowlists de kickoff y " +
      "Entrega que este archivo guarda",
  },
  {
    archivo: "app/api/clients/[id]/analyze/route.ts",
    ancla: "loadCiclosAnterioresContext",
    pieza: "handoff",
    exposicion: "interno",
    porque:
      "los CICLOS ANTERIORES de un servicio recurrente: la Entrega publicada de cada proyecto previo " +
      "y, si no la tiene, su handoff filtrado. Alimenta el handoff, que es interno; lo que de ahí " +
      "llegue al cliente pasa después por las allowlists de kickoff y Entrega que este archivo guarda",
  },
];

/**
 * Una llamada real al embudo.
 *
 * ⚠ Dos ventanas, y la diferencia importa:
 *  · `opciones` mira SOLO hacia adelante — ahí vive el objeto que puede traer `includeKeys`.
 *    Ensancharla haría que un `includeKeys` de la llamada de al lado apruebe a ésta.
 *  · `contexto` mira también hacia atrás, porque un ancla puede ser lo que gobierna la rama
 *    (`if (isPlanificacionGroupLegacy …)`) y eso está ARRIBA de la llamada, no adentro.
 */
interface Llamada {
  archivo: string;
  opciones: string;
  contexto: string;
}

/**
 * Recorre el código de producción juntando las LLAMADAS al embudo.
 *
 * ⚠ Llamadas, no menciones: partir por el nombre pelado contaba el import de cada archivo como
 * si fuera una llamada sin opciones, y seis rutas correctas salían rojas. Lo cazó correr la
 * guarda por primera vez.
 */
function llamadasQueLeenElHandoff(): Llamada[] {
  const out: Llamada[] = [];
  const rec = (dir: string) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) {
        if (e.name === "node_modules" || e.name === ".next") continue;
        rec(p);
        continue;
      }
      if (!e.name.endsWith(".ts") && !e.name.endsWith(".tsx")) continue;
      if (e.name.includes(".test.")) continue;
      const rel = path.relative(RAIZ, p).split(path.sep).join("/");
      // El módulo del embudo DEFINE la función; no es un lector.
      if (rel === "lib/canvas/load-canvas-context.ts") continue;
      const src = fs
        .readFileSync(p, "utf8")
        .replace(/\/\*[\s\S]*?\*\//g, " ")
        .replace(/^\s*\/\/.*$/gm, " ");
      /* `loadCiclosAnterioresContext` también lee handoffs —los de ciclos ANTERIORES— y sin esta
         segunda forma era invisible para el censo: ni huérfana ni declarada. */
      const re = /load(?:HandoffContext|CiclosAnterioresContext)\s*\(/g;
      let m: RegExpExecArray | null;
      while ((m = re.exec(src)) !== null) {
        out.push({
          archivo: rel,
          // ~320 chars cubren el objeto de opciones en cualquiera de las formas que existen.
          opciones: src.slice(m.index, m.index + 320),
          contexto: src.slice(Math.max(0, m.index - 260), m.index + 320),
        });
      }
    }
  };
  for (const d of ["lib", "app", "components", "scripts"]) rec(path.join(RAIZ, d));
  return out.sort((a, b) => a.archivo.localeCompare(b.archivo));
}

/** Empareja cada llamada real con su entrada del censo, por archivo + ancla. */
function emparejar() {
  const llamadas = llamadasQueLeenElHandoff();
  const usados = new Set<number>();
  const huerfanas: Llamada[] = [];
  const emparejadas: Array<{ lector: Lector; opciones: string }> = [];
  for (const ll of llamadas) {
    const i = LECTORES.findIndex(
      (l, idx) =>
        !usados.has(idx) &&
        l.archivo === ll.archivo &&
        (l.ancla === undefined || ll.contexto.includes(l.ancla)),
    );
    if (i === -1) huerfanas.push(ll);
    else {
      usados.add(i);
      emparejadas.push({ lector: LECTORES[i], opciones: ll.opciones });
    }
  }
  const sinLlamada = LECTORES.filter((_, i) => !usados.has(i));
  return { emparejadas, huerfanas, sinLlamada };
}

describe("⭐ el censo está completo", () => {
  it("toda llamada al handoff está declarada, y toda declaración tiene su llamada", () => {
    /* Las dos direcciones importan. Sin la primera, un lector nuevo entra sin que nadie decida si
       su documento se entrega. Sin la segunda, la tabla se pudre: queda declarando llamadas que
       ya no existen y da una sensación de cobertura que no hay. */
    const { huerfanas, sinLlamada } = emparejar();
    expect(
      huerfanas.map((h) => `${h.archivo} :: ${h.opciones.slice(0, 90)}`),
      "Estas llamadas leen el handoff y no están en el censo. Agregalas a LECTORES diciendo a " +
        "qué documento alimentan y si ese documento se entrega al cliente.",
    ).toEqual([]);
    expect(
      sinLlamada.map((l) => `${l.archivo}${l.ancla ? ` (ancla: ${l.ancla})` : ""}`),
      "El censo declara llamadas que ya no existen, o cuya ancla dejó de matchear.",
    ).toEqual([]);
  }, 30_000); // recorre el repo entero: con la máquina cargada pasa de los 5 s por defecto

  it("⛔ ningún ancla es lo que la guarda verifica", () => {
    /* Ver el docblock de `ancla`. Si un ancla vuelve a ser el nombre de una allowlist, sacar esa
       allowlist desemparejaría la llamada y el rojo saldría por el motivo equivocado. */
    const malas = LECTORES.filter((l) => l.ancla?.includes("HANDOFF_KEYS")).map((l) => l.archivo);
    expect(
      malas,
      "Estas entradas anclan en la propia allowlist: si alguien la saca, el fallo va a decir " +
        `«no está en el censo» en vez de «se llevó la allowlist»:\n${malas.join("\n")}`,
    ).toEqual([]);
  });

  it("la pieza declarada existe en el registro", () => {
    const slugs = new Set(PIECES.map((p) => p.slug));
    const raras = LECTORES.filter((l) => l.pieza !== null && !slugs.has(l.pieza)).map((l) => l.pieza);
    expect(raras, `Piezas inventadas en el censo: ${raras.join(", ")}`).toEqual([]);
  });

  it("⚠ y `directo` coincide con lo que dice el registro de piezas", () => {
    /* La trampa: declarar `interno` un documento que el registro marca de cara al cliente, y
       ahorrarse la allowlist con una línea de prosa. La verdad de si un documento se entrega no
       la decide este archivo — la decide `clientFacing` en el registro. */
    const facing = new Map(PIECES.map((p) => [p.slug, p.clientFacing]));
    const mentirosos = LECTORES.filter(
      (l) => l.pieza !== null && facing.get(l.pieza) === true && l.exposicion === "interno",
    ).map((l) => `${l.archivo} → ${l.pieza}`);
    expect(
      mentirosos,
      "El censo declara INTERNO un documento que el registro marca de cara al cliente:\n" +
        mentirosos.join("\n"),
    ).toEqual([]);
  });
});

describe("⛔ lo que llega al cliente sin humano en el medio va FILTRADO", () => {
  const directos = emparejar().emparejadas.filter((e) => e.lector.exposicion === "directo");

  it("hay al menos uno (si no, el test se aprueba solo)", () => {
    expect(directos.length).toBeGreaterThan(3);
  });

  it.each(directos.map((e) => [`${e.lector.archivo} -> ${e.lector.pieza}`, e.opciones] as const))(
    "%s pasa una allowlist",
    (etiqueta, opciones) => {
      /* `includeKeys` es el gate real: lo que no entra al contexto no puede salir del modelo. El
         prompt también se lo prohíbe, pero una instrucción del CSE puede empujarlo, y una
         regeneración parcial ni siquiera arrastra el prompt completo. */
      expect(
        opciones,
        `${etiqueta}: esta llamada lee el handoff ENTERO y su texto llega al cliente sin que ` +
          "ningún humano lo mire en el medio",
      ).toContain("includeKeys");
    },
  );
});

describe("⚠ lo que el kickoff y la Entrega NO pueden ver", () => {
  /* Las cuatro secciones internas, transcritas. Si alguien agrega una a cualquiera de las dos
     allowlists «porque hace falta», este test lo obliga a venir acá y borrarla de la lista —
     que es una decisión en castellano, no un diff de una línea que pasa desapercibido. */
  const PROHIBIDAS = [
    "riesgos_banderas",
    "motivacion_decision",
    "acuerdos_promesas",
    "estado_en_flight",
  ];

  it.each([
    ["kickoff", "components/landing/configs/kickoff.defs.ts", "KICKOFF_HANDOFF_KEYS"],
    ["Entrega", "components/landing/configs/entrega.defs.ts", "ENTREGA_HANDOFF_KEYS"],
    // 2026-10-02 — los dos ganaron enlace para el cliente (publish-diagnostico / -planificacion).
    ["Diagnóstico", "components/landing/configs/diagnostico.defs.ts", "DIAGNOSTICO_HANDOFF_KEYS"],
    ["Planificación", "components/landing/configs/planificacion.defs.ts", "PLANIFICACION_HANDOFF_KEYS"],
  ])("la allowlist de %s no contiene ninguna sección interna", (_doc, archivo, constante) => {
    const src = leer(archivo);
    const i = src.indexOf(`export const ${constante}`);
    expect(i, `no encontré ${constante}`).toBeGreaterThan(-1);
    const lista = src.slice(i, src.indexOf("as const", i));
    for (const k of PROHIBIDAS) {
      expect(lista, `${constante} dejó entrar «${k}», que es interna`).not.toContain(`"${k}"`);
    }
  });

  it("y las dos tienen algo adentro (una allowlist vacía apaga el documento)", () => {
    for (const [archivo, constante] of [
      ["components/landing/configs/kickoff.defs.ts", "KICKOFF_HANDOFF_KEYS"],
      ["components/landing/configs/entrega.defs.ts", "ENTREGA_HANDOFF_KEYS"],
    ] as const) {
      const src = leer(archivo);
      const i = src.indexOf(`export const ${constante}`);
      const lista = src.slice(i, src.indexOf("as const", i));
      expect((lista.match(/"/g) ?? []).length / 2, `${constante} quedó vacía`).toBeGreaterThan(2);
    }
  });
});

describe("⭐ los RESULTADOS del cliente cruzan al kickoff y a la Entrega (Elías, 2026-09-12)", () => {
  it.each([
    ["kickoff", "components/landing/configs/kickoff.defs.ts", "KICKOFF_HANDOFF_KEYS"],
    ["Entrega", "components/landing/configs/entrega.defs.ts", "ENTREGA_HANDOFF_KEYS"],
  ])("la allowlist de %s lleva «resultados_cliente»", (_doc, archivo, constante) => {
    /* La edición que la pone en rojo: sacarla de la Entrega «porque el cierre ya tiene logros». El
       kickoff promete contra los resultados y la Entrega deja de poder medir contra lo mismo. */
    const src = leer(archivo);
    const i = src.indexOf(`export const ${constante}`);
    expect(i, `no encontré ${constante}`).toBeGreaterThan(-1);
    const lista = src.slice(i, src.indexOf("as const", i));
    expect(lista, `${constante} perdió los resultados del cliente`).toContain('"resultados_cliente"');
  });
});
