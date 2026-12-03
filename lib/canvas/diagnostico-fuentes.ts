/**
 * lib/canvas/diagnostico-fuentes.ts — TODO lo que lee el agente del diagnóstico, armado en un solo
 * lugar (2026-09-28).
 *
 * Lo usan la GENERACIÓN (lib/canvas/diagnostico-generate.ts) y «Mejorar el diagnóstico con IA»
 * (canvas-assist). Antes el assist leía solo una parte del handoff: proponía cambios contra un
 * contexto mucho más pobre del que había escrito el documento, y no podía anclar nada a una reunión
 * que nunca vio. Una sola función = los dos leen lo mismo. Una diferencia, desde la etapa 7: el assist
 * lee las reuniones elegidas EN RESUMEN (`paraElAssist`), no enteras, y sin búsqueda web.
 *
 * Las fuentes y sus reglas:
 *   · las reuniones ELEGIDAS por el equipo en su «Contexto adicional», leídas enteras (etapa 7: sin
 *     elegidas no entra ninguna, y la línea lo dice), y las notas del CSE (material-del-documento),
 *   · desde el 2026-10-23, también las reuniones de las SESIONES DE LA EXPLORACIÓN, enteras y sin que nadie las
 *     elija en el Contexto: una persona ya las unió a una sesión (`reunionesQueEntranSolasAlDiagnostico`). Antes
 *     eran solo una sugerencia, y CEMACO llegaba al diagnóstico sin una sola transcripción de sus cinco sesiones.
 *     Desde el 2026-10-24 (L1 etapa 2) entran igual todas las reuniones del proyecto con texto (transcripción o notas de
 *     Gemini): quedaban fuera la Alineación, el Handoff y «Caso CEMACO». «Sacar» en el Contexto las deja afuera,
 *   · lo que Nexus PROPUSO y nadie confirmó (la ficha y la exploración), rotulado como supuesto (2026-10-23),
 *   · la memoria de la cuenta y del proyecto (lib/memoria, alcance del cliente): lo que dejaron las
 *     demás reuniones (acuerdos y decisiones de las minutas revisadas), la historia con Smarteam y las
 *     desviaciones que el cliente ve. Sin la ficha, los procesos ni los resultados: ya los lee abajo,
 *   · la encuesta previa,
 *   · la ficha del cliente CONFIRMADA, sin sus campos internos (el informe lo lee el cliente),
 *   · el handoff con allowlist cliente-safe (DIAGNOSTICO_HANDOFF_KEYS),
 *   · la exploración (con la regla de «sin verificar»), los procesos y el cronograma de solo lectura.
 */
import { prisma } from "@/lib/db/prisma";
import { artefactosDelTipo } from "@/lib/artefactos/lectores-server";
import { prioridadParaUnValor } from "@/lib/artefactos/lectores";
import { loadCanvasContext, loadHandoffContext, loadTimelineContext } from "@/lib/canvas/load-canvas-context";
import { serializeProcesosForPrompt } from "@/lib/canvas/read-procesos";
import { DIAGNOSTICO_HANDOFF_KEYS } from "@/components/landing/configs/diagnostico.defs";
import { tagLabels } from "@/lib/tags/catalog";
import { loadCuestionarioContext } from "@/lib/cuestionario/contexto";
import { fichaParaPrompt, leerFicha, propuestaDeLaFichaParaElDocumento } from "@/lib/clients/ficha";
import { cargarMaterialDelDocumento, encuadreDeLasElegidas } from "@/lib/contexto/material-del-documento";
import { documentoConContexto } from "@/lib/contexto/documento";
import { fronteraDeLaPieza } from "@/lib/contexto/frontera-de-los-documentos";
import { resultadosDelProyecto } from "@/lib/handoff/resultados";
import { bloqueDeInstruccionesDeDoc } from "@/lib/business-cases/section-briefs";
import { resultadosParaPrompt } from "@/lib/handoff/resultados-medibles";
import { memoriaDelDocumento } from "@/lib/memoria";
import {
  EQUIPOS_PARA_EL_DIAGNOSTICO,
  equiposDeLasReunionesDelDiagnostico,
  reunionesQueEntranSolasPorFuente,
} from "@/lib/contexto/sugerencias-del-documento-server";
import { bloqueDelDiagnosticoPorEquipo, rotuloDelEquipo } from "@/lib/canvas/diagnostico-por-equipo";
import { bloqueDeLoComprado, etiquetasQueCuentan } from "@/lib/handoff/lo-comprado";
import { loCompradoDelProyecto } from "@/lib/handoff/lo-comprado-server";

/**
 * El equipo de Smarteam del proyecto, para la fila «Smarteam» de «Equipos involucrados y licencias»
 * (2026-10-02). Sale de la sección «El equipo del proyecto» del Kickoff, que CURA el CSE con el
 * directorio: es la única lista de quién de Smarteam está en el proyecto que alguien ya revisó.
 * Sin kickoff curado, el agente lo dice («Por validar») en vez de adivinar nombres.
 */
async function equipoDeSmarteam(projectId: string): Promise<string[]> {
  /* VARIAS COPIAS (artefactos, etapa V3): el equipo del kickoff terminado más reciente; sin terminados, del primero en
     el orden de la persona que lo tenga curado. Con un solo kickoff, el de siempre (lib/artefactos/lectores.ts). */
  const candidatos = prioridadParaUnValor(await artefactosDelTipo(projectId, "kickoff"));
  if (candidatos.length === 0) return [];
  const bloques = await prisma.canvasBlock.findMany({
    where: { blockType: "CARD", section: { key: "equipo", canvasId: { in: candidatos.map((c) => c.id) } } },
    select: { data: true, section: { select: { canvasId: true } } },
  });
  const deCadaUno = candidatos.map(
    (c) => (bloques.find((b) => b.section.canvasId === c.id)?.data as { members?: Array<{ name?: unknown; role?: unknown }> } | null)?.members,
  );
  const members = deCadaUno.find((m) => Array.isArray(m) && m.length > 0) ?? deCadaUno.find((m) => Array.isArray(m));
  if (!Array.isArray(members)) return [];
  return members
    .map((m) => {
      const nombre = typeof m?.name === "string" ? m.name.trim() : "";
      const rol = typeof m?.role === "string" ? m.role.trim() : "";
      return nombre ? (rol ? `${nombre} (${rol})` : nombre) : "";
    })
    .filter(Boolean);
}

/**
 * El cuerpo del mensaje con todas las fuentes (sin la instrucción final, que pone cada llamador).
 *
 * `paraElAssist`: «Mejorar con IA» (canvas-assist) lee las elegidas EN RESUMEN, no enteras: manda el contexto entero en
 * cada pedido, y 160.000 caracteres de transcripción por pedido no se justifican para mejorar una sección.
 */
export async function fuentesDelDiagnostico(
  projectId: string,
  /* `instruccionesDeLaCopia`: «Mejorar con IA» de una copia (etapa V3) obedece las suyas, no las del documento de siempre. */
  opts: { paraElAssist?: boolean; instruccionesDeLaCopia?: string } = {},
): Promise<string> {
  const doc = documentoConContexto("diagnosis")!;
  /* Las reuniones que entran solas, como elegidas: las de las sesiones de la exploración (2026-10-23) y las del proyecto
     con texto (2026-10-24). Si falla, el diagnóstico sale con las elegidas de siempre: nunca lo frena. */
  const solas = await reunionesQueEntranSolasPorFuente(projectId).catch((e: unknown) => {
    console.warn("[diagnostico-fuentes] las reuniones que entran solas no se pudieron leer:", e instanceof Error ? e.message : e);
    return { todas: [] as string[], deLaExploracion: [] as string[] };
  });
  const deLaExploracion = solas.todas;
  /* El equipo del cliente de cada reunión (L5, 2026-10-25): va en su encabezado y en el bloque «por equipo». Si falla,
     sin equipos: el mensaje queda como antes. */
  const equipos = await equiposDeLasReunionesDelDiagnostico(projectId).catch(() => new Map<string, never>());
  const rotuloPorReunion = new Map([...equipos].map(([id, e]) => [id, rotuloDelEquipo(e)] as const));
  const [handoffCtx, exploracionCtx, timelineCtx, encuestaCtx, material, smarteam, resultados, project, loComprado] = await Promise.all([
    loadHandoffContext(projectId, { onlyConfirmed: false, includeKeys: DIAGNOSTICO_HANDOFF_KEYS }),
    loadCanvasContext(projectId, "exploration", { onlyConfirmed: false }),
    loadTimelineContext(projectId),
    loadCuestionarioContext(projectId).catch(() => ""),
    cargarMaterialDelDocumento(projectId, doc, { elegidasEnResumen: opts.paraElAssist === true, sumarReuniones: deLaExploracion, rotuloPorReunion, primero: solas.deLaExploracion }),
    equipoDeSmarteam(projectId).catch(() => [] as string[]),
    resultadosDelProyecto(projectId).catch(() => null),
    prisma.project.findUnique({
      where: { id: projectId },
      select: {
        name: true,
        tags: true,
        clientId: true,
        client: { select: { name: true, company: true, industry: true, ficha: true } },
      },
    }),
    // Lo comprado según la reunión de handoff (2026-12-03, caso Cúprica): el límite del informe. null si falla.
    loCompradoDelProyecto(projectId),
  ]);

  const procesosCtx = project?.clientId
    ? await serializeProcesosForPrompt(project.clientId, { onlyConfirmed: false })
    : "";
  // ⛔ Sin los campos internos: este informe lo lee el cliente (lib/clients/ficha.ts).
  const ficha = leerFicha(project?.client?.ficha);
  const fichaCtx = fichaParaPrompt(ficha, { paraDocumentoDelCliente: true });
  /* Lo que Nexus propuso de la ficha y nadie confirmó (2026-10-23): entra como SUPUESTO. Sin esto, con la ficha sin
     confirmar —CEMACO el 23 oct: 9 campos propuestos— al diagnóstico no le llegaba nada de la ficha. */
  const fichaPropuesta = propuestaDeLaFichaParaElDocumento(ficha);
  /* La memoria de la cuenta y del proyecto (lib/memoria), con el alcance del CLIENTE: el informe lo lee el cliente.
     Suma lo que dejaron las reuniones que su material NO lee (`yaLeidas`: solo los acuerdos y las decisiones de las
     minutas revisadas), la historia y las desviaciones que el cliente ve. Desde la etapa 7 es lo que lleva el peso
     cuando nadie eligió reuniones: sin ella, el diagnóstico saldría solo con el handoff y la exploración. */
  const memoria = await memoriaDelDocumento(projectId, {
    lector: "diagnosis",
    clientId: project?.clientId ?? null,
    yaLeidas: material.sesionesUsadas,
  });

  const companyName = project?.client?.name ?? project?.client?.company ?? "el cliente";
  /* Los hubs que la reunión de handoff NO da por comprados no son frentes del informe (Cúprica tenía Marketing Hub y
     Content Hub en las etiquetas porque el handoff copió la propuesta de tres loops). */
  const hubs = tagLabels(etiquetasQueCuentan(project?.tags ?? [], loComprado));
  const limiteDeLoComprado = bloqueDeLoComprado(loComprado, "diagnosis");
  const encuadreDeReuniones = encuadreDeLasElegidas(material.resumen);
  const porEquipo = bloqueDelDiagnosticoPorEquipo(material.reunionesLeidas ?? [], equipos, EQUIPOS_PARA_EL_DIAGNOSTICO);

  return [
    // Las «Instrucciones adicionales» del diagnóstico (2026-10-07): primero, porque mandan sobre todo.
    opts.instruccionesDeLaCopia !== undefined ? bloqueDeInstruccionesDeDoc(opts.instruccionesDeLaCopia) : material.instrucciones,
    `Empresa: ${companyName}`,
    `Industria: ${project?.client?.industry ?? "No especificada"}`,
    `Proyecto: ${project?.name ?? "(sin nombre)"}`,
    hubs.length ? `Hubs/áreas del proyecto (dirigen QUÉ frentes cubre el informe): ${hubs.join(", ")}` : "",
    limiteDeLoComprado ? `\n${limiteDeLoComprado}` : "",
    "",
    material.reuniones
      ? `${porEquipo ? `${porEquipo}\n\n` : ""}=== ${deLaExploracion.length ? "LAS REUNIONES DEL PROYECTO (LAS DE LA EXPLORACIÓN, LAS DEL PROYECTO CON TEXTO) Y LAS ELEGIDAS POR EL EQUIPO" : "LAS REUNIONES ELEGIDAS POR EL EQUIPO"} ===\n${encuadreDeReuniones}\nCada reunión trae su sala: lo dicho [PUERTAS ADENTRO] es de Smarteam y NUNCA se le atribuye al cliente.\n${material.reuniones}`
      : material.avisoSinReuniones,
    material.notas ? `\n=== NOTAS DEL EQUIPO PARA ESTE DIAGNÓSTICO (pesan como una fuente más; si contradicen una reunión, gana la más reciente) ===\n${material.notas}` : "",
    memoria.texto ? `\n${memoria.texto}` : "",
    encuestaCtx ? `\n=== RESPUESTAS DEL CLIENTE A LA ENCUESTA PREVIA ===\n${encuestaCtx}` : "",
    fichaCtx ? `\n${fichaCtx}` : "",
    fichaPropuesta
      ? `\n=== LO QUE NEXUS PROPUSO DE LA FICHA DEL CLIENTE Y NADIE CONFIRMÓ (SUPUESTOS: orientan, nunca se afirman como hechos; si contradicen algo confirmado, vale lo confirmado) ===\n${fichaPropuesta}`
      : "",
    "\n=== LO QUE SE CONVERSÓ AL VENDER EL PROYECTO (solo lo apto para el cliente) ===",
    handoffCtx || "(Sin handoff generado.)",
    resultados?.resultados.length
      ? `\n=== RESULTADOS MEDIBLES DEL HANDOFF (los objetivos cuantitativos son ESTOS: uno por R, con su código en \`resultado\`; la línea base y la meta las muestra Nexus, no las escribas) ===\n${resultadosParaPrompt(resultados.resultados)}`
      : "",
    // La frontera también acá: la exploración trae lo que salió de cada sesión y citas de lo que se dijo.
    exploracionCtx
      ? `\n=== EXPLORACIÓN (interna — lo confirmado y lo supuesto) ===\n${fronteraDeLaPieza("diagnosis")}\nREGLA DURA: lo que esta fuente marque como supuesto o "sin verificar" NUNCA se afirma como hecho en el informe.\n${exploracionCtx}`
      : "",
    procesosCtx ? `\n=== PROCESOS REALES DEL CLIENTE (⚠ = fricción detectada) ===\n${procesosCtx}` : "",
    timelineCtx ? `\n=== EL PROYECTO CONTRATADO (solo para el punto de partida: qué dura y qué entrega) ===\n${timelineCtx}` : "",
    smarteam.length
      ? `\n=== EL EQUIPO DE SMARTEAM EN EL PROYECTO (para la fila «Smarteam» de equipos y licencias) ===\n${smarteam.join(", ")}`
      : "\n=== EL EQUIPO DE SMARTEAM EN EL PROYECTO ===\n(No está cargado: en la fila «Smarteam», `personas` = 'Por validar'. No inventes nombres.)",
    limiteDeLoComprado ? "\nRECORDATORIO: el informe trabaja SOLO sobre LO QUE EL CLIENTE COMPRÓ (el bloque del inicio). Lo ofrecido sin comprar no entra como reto, objetivo ni acción." : "",
    // La regla otra vez, al final (justo antes de la instrucción de cada llamador): el bloque de reuniones puede ser largo.
    material.cierreDeFrontera ? `\n${material.cierreDeFrontera}` : "",
  ]
    .filter((x) => x !== "")
    .join("\n");
}
