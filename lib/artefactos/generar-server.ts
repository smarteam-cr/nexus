/**
 * lib/artefactos/generar-server.ts — GENERAR UNA COPIA con IA, por id (etapa V3 de docs/artefactos-plan.md). SERVIDOR.
 *
 * El documento de siempre de cada tipo sigue con su runner (lib/canvas/*-generate.ts, por /analyze), que lo busca por
 * `slug`: no sabe escribir en otro. Una copia (y los tipos nuevos, que solo tienen copias) se genera acá, con lo mismo
 * que lee un documento de su tipo:
 *   · el handoff, con la allowlist del tipo (lo que el cliente puede leer);
 *   · su «Contexto adicional»: las reuniones elegidas y las notas de ESTA copia, por el chokepoint. Sin elegidas, las del
 *     «Contexto adicional» de su tipo y las del proyecto con texto que nadie sacó de ahí: una copia recién creada no puede
 *     salir en blanco teniendo reuniones (validación del deploy, 2026-10-31). Con elegidas, solo esas: elegirlas es decidir
 *     el foco de esa copia. Y las instrucciones de ESTA copia (su `__doc.brief`);
 *   · el cronograma y los cuestionarios, solo donde los lee su documento de siempre (`LEE_EL_CRONOGRAMA`, `LEE_LOS_CUESTIONARIOS`);
 *   · la memoria de la cuenta y del proyecto;
 *   · los documentos de los tipos que lo alimentan (el diagnóstico para la planificación…), con todas sus copias
 *     (`loadCanvasContext`);
 *   · el template de su plantilla, recortado a las secciones que la copia tiene.
 * Escribe un bloque CARD por sección en el lugar (como el requerimiento técnico), con la foto de antes
 * (`guardarVersionDelDocumento`). Lo curado (el cierre) no se toca: el agente no lo escribe.
 *
 * Respeta las reglas de su tipo que viven en los runners de siempre: en el diagnóstico, lo que el ejecutivo marcó revisado
 * no se reescribe y las acciones quedan en el enfoque corto; en el kickoff, el trato «Sin Escala» no lleva escala.
 *
 * El DISEÑO DE LA INTEGRACIÓN (4 dic) lee además, primero y por encima de todo, la reunión interna de handoff del cliente
 * (lib/diseno-integracion/fuente-principal-server.ts), y cada sección dice lo que le falta (`__falta`,
 * lib/landing/lo-que-falta.ts). Con `seccion`, cualquier copia regenera SOLO esa sección, con las mismas fuentes: es el
 * botón del recuadro ámbar de lo que falta. Con `conComentarios` (el recorrido, 4 dic), regenera SOLO las secciones con
 * comentarios pendientes (lib/recorridos/comentarios.ts), en una sola corrida, cada una con sus comentarios como
 * instrucción; al terminar, los de las secciones escritas quedan con su fecha de aplicado.
 */
import { anotarPorQueDeLaCurada, modalidadDeAdopcion } from "@/lib/canvas/planificacion-generate";
import { TIPO_CUESTIONARIOS, TIPO_DISENO_DE_INTEGRACION, TIPO_PLAN_DE_ADOPCION } from "./tipos";
import { laIaReescribe, tieneRecorrido } from "./recorrido-del-tipo";
import { conLoQueFalta, loQueFalta } from "@/lib/landing/lo-que-falta";
import { fuentePrincipalDelDiseno } from "@/lib/diseno-integracion/fuente-principal-server";
import { bloqueDelDocumentoComoEsta, pedidoDeLasSecciones, pedidoDeUnaSeccion } from "@/lib/diseno-integracion/mensaje";
import { quitarMontos } from "@/lib/handoff/lo-comprado";
import { reunionesDeLaEmpresaLeibles } from "./contexto-server";
import { comentariosDe, conAplicados, instruccionDeLosComentarios, pendientesPorSeccion } from "@/lib/recorridos/comentarios";
import { cambiarComentarios } from "./comentarios-server";
import "server-only";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { generateSectionsForTemplate } from "@/lib/business-cases/canvas-agent";
import { bloqueDeInstruccionesDeDoc, docBriefFrom } from "@/lib/business-cases/section-briefs";
import { guardarVersionDelDocumento, guardarVersionDeLaIA } from "@/lib/canvas/versiones";
import { loadCanvasContext, loadHandoffContext, loadTimelineContext } from "@/lib/canvas/load-canvas-context";
import { loadCuestionarioContext } from "@/lib/cuestionario/contexto";
import { reunionesDeUnaCopiaSinElegidas } from "@/lib/contexto/sugerencias-del-documento-server";
import { POR_QUE_DE_LAS_CURADAS } from "@/lib/planificacion/por-que-vacia";
import { conPorQueVacia } from "@/lib/landing/por-que-vacia";
import { cargarMaterialDelDocumento } from "@/lib/contexto/material-del-documento";
import { documentoConContexto } from "@/lib/contexto/documento";
import { bloqueDeInstruccionesDelPedido } from "@/lib/entregables/registro";
import { memoriaDelDocumento, type LectorDeMemoria } from "@/lib/memoria";
import type { ClaveDeParte } from "@/lib/memoria/tipos";
import { relacionToDiagram, specToDiagram } from "@/lib/flowchart/spec-to-diagram";
import { fronteraDeLaPieza } from "@/lib/contexto/frontera-de-los-documentos";
import { estaRevisada } from "@/lib/canvas/diagnostico-generate";
import { ordenarObjetivosDelDiagnostico } from "@/lib/canvas/diagnostico-hilo";
import { dejarElEnfoqueCorto } from "@/lib/canvas/acciones-del-enfoque";
import { DESAFIO_KEY } from "@/lib/canvas/estado-del-documento";
import { POLITICA_RECTORA_KEY, SECCIONES_RETIRADAS_DEL_DIAGNOSTICO } from "@/components/landing/configs/diagnostico.defs";
import { SECCIONES_RETIRADAS_DE_PLANIFICACION } from "@/components/landing/configs/planificacion.defs";
import { ocultarSeccionesRetiradas } from "@/lib/canvas/retirar-secciones";
import { fusionarFilas, type FilaPropiedad } from "@/lib/planificacion/propiedades";
import { cicloDeVidaGenerado } from "@/lib/planificacion/secciones";
import { separarLeadsDeNegocios } from "@/lib/planificacion/pipelines";
import { escalaParaPosicionar, posicionDeLaPropuesta, SECCION_DE_ESCALA } from "@/lib/escala/contexto";
import { tagLabels } from "@/lib/tags/catalog";
import { resultadosDelProyecto } from "@/lib/handoff/resultados";
import { resultadosParaPrompt } from "@/lib/handoff/resultados-medibles";
import { resolvePipeline } from "@/lib/projects/kind";
import { servicioDelProyecto, servicioParaElKickoff } from "@/lib/servicios/catalogo";
import { piezaDeLasNotas, reunionesDeLaCopia, reunionesDeLaEmpresaDeLaCopia, seccionesQuitadas } from "./contexto-de-la-copia";
import { plantillaGuardadaDelTipo, tipoDeArtefacto, type TipoDeArtefacto } from "./tipos";
import { nombreDelArtefacto, tipoDelDocumento } from "./copias";
import { defsDelTipo, handoffKeysDelTipo, seccionesDeUnaCopia, templateDelTipo } from "./catalogo";
import { seccionesAgregadas, templateConLasAgregadas } from "@/lib/canvas/secciones-agregadas";
import { ErrorDelArtefacto } from "./copias-server";
import { bloqueDeResultados, fuenteConTope, mensajeDeLaCopia, tieneFoco, TIPOS_QUE_LO_ALIMENTAN } from "./mensaje";

/**
 * El lector de la memoria de cada tipo (lib/memoria/consumidores.ts): el mismo que el documento de siempre de ese tipo,
 * así una copia de un documento que lee el cliente recibe la memoria recortada como él. Escrito como `{ lector: "…" }` a
 * propósito: lib/memoria/consumidores.test.ts busca esa forma en cada archivo declarado. `tambienLeer`: lo que ese lector
 * excluye porque su documento de siempre lo lee por otro lado (una copia no tiene esa vía).
 */
const LECTOR: Record<NonNullable<TipoDeArtefacto["contextoDe"]>, { lector: LectorDeMemoria; tambienLeer?: readonly ClaveDeParte[] }> = {
  diagnosis: { lector: "diagnosis", tambienLeer: ["ficha", "procesos"] },
  planning: { lector: "planning", tambienLeer: ["ficha", "procesos"] },
  kickoff: { lector: "kickoff" },
  exploration: { lector: "exploracion-del-proyecto" },
  "tech-requirements": { lector: "tech-requirements" },
  delivery: { lector: "delivery" },
};

/**
 * Con qué reglas lee cada tipo el cronograma y los cuestionarios: las de su documento de siempre. La Entrega y su informe no
 * lo leen a propósito (sus desviaciones internas no pueden llegar a lo que lee el cliente), y los cuestionarios traen los
 * niveles de la escala: solo el diagnóstico y la planificación saben qué hacer con ellos.
 */
const LEE_EL_CRONOGRAMA: ReadonlySet<TipoDeArtefacto["contextoDe"]> = new Set(["diagnosis", "planning", "kickoff"]);
const LEE_LOS_CUESTIONARIOS: ReadonlySet<TipoDeArtefacto["contextoDe"]> = new Set(["diagnosis", "planning"]);

/** La copia que se va a generar, o el motivo por el que no se puede. */
export async function copiaParaGenerar(projectId: string, canvasId: string) {
  const c = await prisma.projectCanvas.findFirst({
    where: { id: canvasId, projectId, disabledAt: null },
    select: {
      id: true,
      slug: true,
      tipoArtefacto: true,
      name: true,
      titulo: true,
      sections: true,
      canvasSections: {
        orderBy: { order: "asc" },
        select: { id: true, key: true, label: true, titleOverride: true, blocks: { where: { blockType: "CARD" }, select: { data: true, source: true }, take: 1 } },
      },
    },
  });
  if (!c) throw new ErrorDelArtefacto(404, "Ese documento no es de este proyecto.");
  // El documento de siempre se genera con su runner (por /analyze): acá solo las copias.
  if (c.slug || !c.tipoArtefacto) throw new ErrorDelArtefacto(400, "Ese documento se genera con su botón de siempre.");
  const tipo = tipoDeArtefacto(tipoDelDocumento(c));
  if (!tipo) throw new ErrorDelArtefacto(400, "Ese documento no es de un tipo que se genere.");
  const yaTieneDeLaIa = c.canvasSections.some((s) => s.blocks[0]?.source === "AGENT");
  return { canvas: c, tipo, yaTieneDeLaIa };
}

export async function generarCopia(o: {
  projectId: string;
  canvasId: string;
  agentRunId: string | null;
  /** Lo que pidió quien genera, para esta corrida. */
  instrucciones?: string | null;
  alFase?: (fase: string) => void;
  /** Quién la pidió: va en el historial de versiones. */
  porEmail?: string | null;
  /** Regenerar SOLO esta sección (el botón de lo que le falta). `instrucciones` es entonces lo que agregó la persona. */
  seccion?: string | null;
  /** Regenerar SOLO las secciones con comentarios pendientes, cada una con los suyos («Regenerar con mis comentarios»). */
  conComentarios?: boolean;
}): Promise<{ sectionCount: number; comentariosAplicados: number }> {
  const { canvas, tipo } = await copiaParaGenerar(o.projectId, o.canvasId);
  const { plantilla } = plantillaGuardadaDelTipo(tipo.id, canvas.sections);
  /* Las secciones del catálogo que una persona agregó a la copia («+ Agregar sección», 2026-11-12) entran al template:
     la de una plantilla liviana no las trae, y sin esto la IA las dejaba vacías. */
  const base = templateConLasAgregadas(templateDelTipo(tipo.id, plantilla?.id ?? null), defsDelTipo(tipo.id) ?? [], seccionesAgregadas(canvas.sections));
  /* Las secciones de su plantilla que la copia no tiene (una duplicada de un documento viejo): se crean, como reconcilia el
     documento de siempre. Las nuevas van al final; el motor mantiene el cierre abajo. */
  const yaTiene = new Set(canvas.canvasSections.map((s) => s.key));
  const quitadas = seccionesQuitadas(canvas.sections);
  const faltan = seccionesDeUnaCopia(tipo.id, plantilla?.id ?? null).filter((s) => !yaTiene.has(s.key) && !quitadas.has(s.key));
  if (faltan.length) {
    await prisma.canvasSection.createMany({
      skipDuplicates: true,
      data: faltan.map((s, i) => ({ canvasId: o.canvasId, key: s.key, label: s.label, order: canvas.canvasSections.length + i })),
    });
  }
  const filas = await prisma.canvasSection.findMany({ where: { canvasId: o.canvasId }, select: { id: true, key: true } });
  const keysDeLaCopia = new Set(filas.map((s) => s.key));
  // El template, recortado a lo que la copia tiene: no se paga por escribir secciones que no se van a guardar.
  /* Los comentarios pendientes, por sección, leídos al empezar: los que lleguen durante la corrida quedan pendientes. */
  const comentados = o.conComentarios ? pendientesPorSeccion(comentariosDe(canvas.sections)) : null;
  const template = {
    ...base,
    sections: base.sections.filter(
      (s) =>
        keysDeLaCopia.has(s.key) &&
        (!o.seccion || s.key === o.seccion) &&
        (!comentados || (comentados.has(s.key) && laIaReescribe(tipo.id, s.key))),
    ),
  };
  /* Regenerar una parte (una sección, o las comentadas) es de los tipos que se recorren (el diseño de la integración: su
     pedido habla de la persona de ejemplo y de la reunión de handoff). La ruta ya lo rechaza; esto es la segunda barrera. */
  if ((o.seccion || o.conComentarios) && !tieneRecorrido(tipo.id)) {
    throw new ErrorDelArtefacto(400, "En este documento solo se regenera entero.");
  }
  const laSeccion = o.seccion ? template.sections.find((s) => s.key === o.seccion) : null;
  if (o.seccion && (!laSeccion || !laIaReescribe(tipo.id, laSeccion.key))) throw new ErrorDelArtefacto(400, "Esa sección no la escribe la IA en este documento.");
  if (comentados && !template.sections.length) {
    throw new ErrorDelArtefacto(400, comentados.size ? "Los comentarios son de secciones que no escribe la IA." : "No hay comentarios por aplicar.");
  }

  o.alFase?.(`Leyendo el contexto de ${tipo.conArticulo}…`);
  const doc = tipo.contextoDe ? documentoConContexto(tipo.contextoDe) : null;
  const proyecto = await prisma.project.findUnique({
    where: { id: o.projectId },
    select: {
      clientId: true,
      tags: true,
      servicioRecurrente: true,
      hubspotPipelineId: true,
      client: { select: { name: true, company: true, industry: true } },
    },
  });
  const servicio = proyecto
    ? servicioDelProyecto({
        servicioRecurrente: proyecto.servicioRecurrente,
        servicioDelPipeline: resolvePipeline(proyecto.hubspotPipelineId)?.servicioRecurrente ?? null,
      })
    : null;
  const escala =
    tipo.id === "kickoff"
      ? await escalaParaPosicionar(proyecto?.tags ?? [], {
          titulo: "EL ESTIMADO QUE DEJÓ LA PROPUESTA (un antecedente de la venta, no una medición)",
          posicion: await posicionDeLaPropuesta(o.projectId),
        })
      : null;
  /* El diseño de la integración: la reunión interna de handoff (la de este proyecto o, si no tiene, la de la empresa) manda.
     Va PRIMERO porque las demás fuentes no la vuelven a leer: entraría dos veces, la segunda con sus montos. Si no se puede
     leer, el documento sale igual con lo demás (y la IA dice lo que falta). */
  const esElDiseno = tipo.id === TIPO_DISENO_DE_INTEGRACION;
  const principal =
    esElDiseno && proyecto
      ? await fuentePrincipalDelDiseno({ clientId: proyecto.clientId, projectId: o.projectId }).catch((e: unknown) => {
          console.warn("[artefactos] la reunión de handoff no se pudo leer:", e instanceof Error ? e.message : e);
          return null;
        })
      : null;
  const yaPrincipal = new Set(principal?.sesionesUsadas ?? []);
  const elegidasGuardadas = reunionesDeLaCopia(canvas.sections);
  /* Las de la empresa sumadas a mano que HOY son del cliente (por el chokepoint): una que se reasignó a otro cliente deja un
     id guardado que no se lee, y no puede apagar las que entran solas. */
  const deLaEmpresaLeibles = proyecto
    ? (await reunionesDeLaEmpresaLeibles(o.projectId, reunionesDeLaEmpresaDeLaCopia(canvas.sections)).catch(() => [])).map((s) => s.id)
    : [];
  // Lo que se lee como material: sin la que ya es la fuente principal (elegirla igual decide el foco, abajo).
  const elegidas = elegidasGuardadas.filter((id) => !yaPrincipal.has(id));
  const deLaEmpresa = deLaEmpresaLeibles.filter((id) => !yaPrincipal.has(id));
  /* Si las que entran solas no se pueden leer, la copia sale igual: nunca la frena (como los documentos de siempre). */
  const ninguna = { todas: [] as string[], primero: [] as string[] };
  const solas =
    !doc || elegidasGuardadas.length || deLaEmpresaLeibles.length
      ? ninguna
      : await reunionesDeUnaCopiaSinElegidas(o.projectId, doc.destino).catch((e: unknown) => {
          console.warn("[artefactos] las reuniones del proyecto no se pudieron leer:", e instanceof Error ? e.message : e);
          return ninguna;
        });
  const [handoff, material, alimentan, cronograma, cuestionarios] = await Promise.all([
    // Sin allowlist solo un tipo interno (la Ejecución): `[]` dejaría al modelo con «Sin handoff».
    loadHandoffContext(o.projectId, { onlyConfirmed: false, ...(handoffKeysDelTipo(tipo.id).length || tipo.clientFacing ? { includeKeys: handoffKeysDelTipo(tipo.id) } : {}) }),
    doc
      ? cargarMaterialDelDocumento(o.projectId, doc, {
          deLaCopia: {
            reuniones: elegidas,
            notasDe: piezaDeLasNotas(o.canvasId),
            ...(proyecto && deLaEmpresa.length ? { deLaEmpresa: { clientId: proyecto.clientId, reuniones: deLaEmpresa } } : {}),
          },
          sumarReuniones: solas.todas.filter((id) => !yaPrincipal.has(id)),
          primero: solas.primero.filter((id) => !yaPrincipal.has(id)),
        })
      : Promise.resolve(null),
    Promise.all(
      (TIPOS_QUE_LO_ALIMENTAN[tipo.id] ?? []).map(async (t) => ({
        tipo: t,
        texto: fuenteConTope(await loadCanvasContext(o.projectId, t, { onlyConfirmed: false, soloVisibles: true }).catch(() => "")),
      })),
    ),
    LEE_EL_CRONOGRAMA.has(tipo.contextoDe) ? loadTimelineContext(o.projectId).catch(() => "") : Promise.resolve(""),
    LEE_LOS_CUESTIONARIOS.has(tipo.contextoDe) ? loadCuestionarioContext(o.projectId).catch(() => "") : Promise.resolve(""),
  ]);
  const memoria = tipo.contextoDe
    ? await memoriaDelDocumento(o.projectId, {
        ...LECTOR[tipo.contextoDe],
        clientId: proyecto?.clientId ?? null,
        yaLeidas: [...(material?.sesionesUsadas ?? []), ...(principal?.sesionesUsadas ?? [])],
      })
    : null;

  // Las rutinas y el despliegue por olas dependen de la modalidad: desde el 2026-10-30 los escribe el plan de adopción.
  // La plantilla por niveles ES el despliegue por olas: elegirla ya decide la modalidad, que es solo una sugerencia por tamaño.
  const modalidad =
    tipo.id === TIPO_PLAN_DE_ADOPCION
      ? `=== MODALIDAD DE ADOPCIÓN ===\n${(await modalidadDeAdopcion(o.projectId, proyecto?.clientId ?? null)).texto}${
          plantilla?.id === "adopcion-por-niveles" ? "\nEsta plantilla es la de una organización por niveles: escribe el plan de despliegue por olas aunque la sugerencia diga otra cosa, con quién entra primero según las fuentes." : ""
        }\n\n`
      : "";

  const reunionesSolas = solas.todas.length > 0;
  // Carry-forward, como los runners de siempre: sin la data previa, `coerceToSchema` borraría lo que está fuera del schema.
  const prevDataByKey: Record<string, unknown> = {};
  for (const s of canvas.canvasSections) {
    const d = s.blocks[0]?.data;
    if (d && typeof d === "object") prevDataByKey[s.key] = d;
  }
  /* Regenerar una parte: lo que dicen HOY las demás secciones va con el pedido, para que lo nuevo cuadre (la persona de
     ejemplo, sus números, los sistemas). Sin lo interno: `bloqueDelDocumentoComoEsta` saca `__falta` y compañía. */
  const queSeReescribe = new Set(template.sections.map((s) => s.key));
  const documentoComoEsta =
    comentados || laSeccion
      ? bloqueDelDocumentoComoEsta(
          canvas.canvasSections
            .filter((s) => !queSeReescribe.has(s.key) && prevDataByKey[s.key] !== undefined)
            .map((s) => ({ label: s.titleOverride?.trim() || s.label, data: prevDataByKey[s.key] })),
        )
      : "";
  // Una sola sección: qué es, lo que decía que le faltaba y lo que agregó la persona (cuenta como fuente).
  const pedidoDelBoton = comentados
    ? pedidoDeLasSecciones(
        template.sections.map((d) => ({
          label: d.label,
          falta: loQueFalta(prevDataByKey[d.key]),
          comentarios: instruccionDeLosComentarios(comentados.get(d.key) ?? []),
        })),
        documentoComoEsta,
      )
    : laSeccion
    ? pedidoDeUnaSeccion({ label: laSeccion.label, falta: loQueFalta(prevDataByKey[laSeccion.key]), contexto: o.instrucciones ?? null, documento: documentoComoEsta })
    : bloqueDeInstruccionesDelPedido(o.instrucciones);
  const mensaje = mensajeDeLaCopia({
    pedido: `${modalidad}${pedidoDelBoton}`,
    // Las instrucciones de ESTA copia: las del documento de siempre son de otro documento.
    instruccionesDeLaCopia: bloqueDeInstruccionesDeDoc(docBriefFrom(canvas.sections)),
    tipo,
    nombreDeLaCopia: nombreDelArtefacto(canvas),
    empresa: proyecto?.client?.name ?? proyecto?.client?.company ?? "el cliente",
    industria: proyecto?.client?.industry ?? null,
    alcanceEtiquetado: tagLabels(proyecto?.tags ?? []).join(", "),
    servicio: servicio?.nombre ?? "",
    delTipo:
      tipo.id === "kickoff"
        ? [servicio ? servicioParaElKickoff(servicio, null) : "", escala?.texto ?? ""].filter(Boolean).join("\n\n")
        : tipo.id === "diagnosis"
          ? /* Los resultados con sus códigos, también los sin confirmar: los objetivos los citan (como el diagnóstico de
               siempre). Con reuniones elegidas, solo los que tocan el foco de la copia (12 nov). */
            bloqueDeResultados(
              resultadosParaPrompt((await resultadosDelProyecto(o.projectId).catch(() => null))?.resultados ?? []),
              // Con la MISMA regla que el mensaje (`conFoco`): elegidas con texto. Elegidas sin texto = sin foco.
              tieneFoco({ reuniones: material?.reuniones ?? "", reunionesSolas }) ? nombreDelArtefacto(canvas) : null,
            )
          : "",
    frontera: fronteraDeLaPieza(tipo.id),
    handoff,
    /* Un documento que lee el cliente con una reunión interna que nombra precios: los montos salen de TODO el material de
       reuniones y notas (las internas sumadas a mano, la de handoff si además la eligieron), no solo de la principal. */
    reuniones: esElDiseno ? quitarMontos(material?.reuniones ?? "") : (material?.reuniones ?? ""),
    avisoSinReuniones: material?.avisoSinReuniones ?? "",
    notas: esElDiseno ? quitarMontos(material?.notas ?? "") : (material?.notas ?? ""),
    memoria: memoria?.texto ?? "",
    alimentan: [...alimentan, { tipo: "timeline", texto: fuenteConTope(cronograma) }, { tipo: TIPO_CUESTIONARIOS, texto: fuenteConTope(cuestionarios) }],
    reunionesSolas,
    cierreDeFrontera: material?.cierreDeFrontera ?? "",
    fuentePrincipal: principal?.texto ?? "",
    avisoSinFuentePrincipal: principal?.aviso ?? "",
  });

  /* Lo que su tipo no reescribe. Diagnóstico: lo revisado por el ejecutivo (regenerar no lo devuelve a la sugerencia).
     Kickoff «Sin Escala»: la sección de la escala, que además se vacía abajo. */
  const saltar = new Set<string>();
  if (tipo.id === "diagnosis") for (const k of [POLITICA_RECTORA_KEY, DESAFIO_KEY]) if (estaRevisada(prevDataByKey[k])) saltar.add(k);
  const sinEscala = tipo.id === "kickoff" && !escala?.usa;
  if (sinEscala) saltar.add(SECCION_DE_ESCALA.kickoff);

  o.alFase?.(`Escribiendo ${tipo.conArticulo}…`);
  const generado = await generateSectionsForTemplate(template, mensaje, undefined, saltar.size ? saltar : undefined, prevDataByKey);
  const gen = tipo.id === "diagnosis" ? { ...generado, sections: dejarElEnfoqueCorto(ordenarObjetivosDelDiagnostico(generado.sections)) } : generado;
  /* Las propiedades de una persona o de una plantilla no se pisan: el agente reemplaza solo las suyas (como en la
     planificación de siempre, y por eso con el mismo `fusionarFilas`). */
  for (const s of gen.sections) {
    if (s.key !== "propiedades" || tipo.id !== "planning" || !s.data || typeof s.data !== "object") continue;
    const nuevas = (s.data as { filas?: FilaPropiedad[] }).filas ?? [];
    const previas = ((prevDataByKey.propiedades as { filas?: FilaPropiedad[] } | undefined)?.filas ?? []).filter((f) => f && typeof f === "object");
    s.data = { ...(s.data as object), filas: fusionarFilas(previas, Array.isArray(nuevas) ? nuevas : []) };
  }
  // El ciclo de vida son siempre las 7 etapas de HubSpot (2026-11-12), como en la planificación de siempre.
  for (const s of gen.sections) {
    if (s.key === "ciclo_vida_crm" && tipo.id === "planning") s.data = cicloDeVidaGenerado(s.data, prevDataByKey.ciclo_vida_crm);
    // Los leads van separados de los negocios (2026-12-03, lib/planificacion/pipelines.ts).
    if (s.key === "pipelines" && tipo.id === "planning") s.data = separarLeadsDeNegocios(s.data);
  }

  await guardarVersionDelDocumento(o.canvasId, {
    origen: comentados ? "Antes de regenerar con los comentarios" : laSeccion ? `Antes de regenerar «${laSeccion.label}»` : "Antes de regenerar",
  });
  if (sinEscala) await prisma.canvasBlock.deleteMany({ where: { section: { canvasId: o.canvasId, key: SECCION_DE_ESCALA.kickoff } } });

  const idPorKey = new Map(filas.map((s) => [s.key, s.id]));
  let sectionCount = 0;
  const escritas: string[] = [];
  for (const s of gen.sections) {
    const sectionId = idPorKey.get(s.key);
    if (!sectionId) continue;
    // Los diagramas no los dibuja la IA: salen de la spec, como en el requerimiento técnico.
    if (s.key === "arquitectura" || s.key === "relacion_objetos") {
      const { diagram } = s.key === "arquitectura" ? specToDiagram(s.data) : relacionToDiagram(s.data);
      (s.data as Record<string, unknown>).diagram = diagram;
    }
    /* Lo que el agente dejó vacío dice por qué, y lo que le falta, qué y a quién preguntárselo: los lee solo el equipo
       (lib/landing/por-que-vacia.ts, lib/landing/lo-que-falta.ts). Con lo que falta, el porqué sobra (dirían lo mismo). */
    const falta = gen.faltas?.[s.key] ?? null;
    const razon = falta ? null : (gen.porQueVacias[s.key] ?? null);
    await prisma.$transaction([
      prisma.canvasBlock.deleteMany({ where: { sectionId } }),
      prisma.canvasBlock.create({
        data: {
          sectionId,
          blockType: "CARD",
          content: null,
          data: conLoQueFalta(conPorQueVacia((s.data ?? {}) as object, razon), falta) as Prisma.InputJsonValue,
          order: 0,
          source: "AGENT",
          status: "CONFIRMED",
          ...(o.agentRunId ? { agentRunId: o.agentRunId } : {}),
        },
      }),
    ]);
    sectionCount++;
    escritas.push(s.key);
  }
  /* Los comentarios de las secciones que se escribieron quedan aplicados, con su fecha (no se borran). Los de una sección
     que la IA no devolvió siguen pendientes. */
  const aplicados = comentados ? escritas.flatMap((k) => (comentados.get(k) ?? []).map((c) => c.id)) : [];
  if (aplicados.length) await cambiarComentarios(o.canvasId, (sections) => conAplicados(sections, aplicados, new Date().toISOString()));
  if (sectionCount > 0) {
    // Lo retirado de una copia duplicada de un documento viejo se oculta al regenerar, como en el de siempre: se contradice.
    const retiradas = tipo.id === "diagnosis" ? SECCIONES_RETIRADAS_DEL_DIAGNOSTICO : tipo.id === "planning" ? SECCIONES_RETIRADAS_DE_PLANIFICACION : [];
    await ocultarSeccionesRetiradas(o.canvasId, [...keysDeLaCopia], retiradas);
    await prisma.projectCanvas.update({ where: { id: o.canvasId }, data: { contentUpdatedAt: new Date() } }).catch(() => {});
    // Las curadas de la planificación dicen quién las llena, como en el documento de siempre. Best-effort: ya está escrito.
    if (tipo.id === "planning") {
      for (const def of template.sections) {
        const sectionId = idPorKey.get(def.key);
        if (!sectionId || def.agentGenerated !== false || !(def.key in POR_QUE_DE_LAS_CURADAS)) continue;
        await anotarPorQueDeLaCurada(sectionId, def, { porQueDelAgente: {}, hayDiagnostico: true, leyoReuniones: true }, o.agentRunId).catch(() => {});
      }
    }
    // Qué reuniones leyó esta corrida: entran solas y nadie las eligió. Best-effort: el documento ya está escrito.
    if (o.agentRunId) {
      const leidas = [...new Set([...(principal?.sesionesUsadas ?? []), ...(material?.sesionesUsadas ?? [])])];
      await prisma.agentRun.update({ where: { id: o.agentRunId }, data: { sourceSessionIds: leidas } }).catch(() => {});
    }
  }
  // El historial de versiones (21 nov): lo que acaba de escribir la IA. Nunca lanza.
  await guardarVersionDeLaIA(o.canvasId, o.porEmail ?? null);
  return { sectionCount, comentariosAplicados: aplicados.length };
}
