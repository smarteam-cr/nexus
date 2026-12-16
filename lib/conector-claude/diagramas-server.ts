/**
 * lib/conector-claude/diagramas-server.ts — los procesos, las intenciones y sus diagramas, para el Claude de cada persona
 * (16 dic; DECISIONS «Nexus tiene el método, Claude dibuja»). SERVER-ONLY. Las dos solo leen.
 *
 *  - `metodo_de_diagramas`: el método (lib/diagramas/metodo.ts). Claude lo pide antes de dibujar y lo sigue: así dos
 *    personas sacan el mismo diagrama. No lee ninguna cuenta.
 *  - `procesos_e_intenciones`: qué procesos e intenciones tiene una cuenta y cuáles ya tienen su diagrama (el de hoy, el
 *    futuro o los dos). Los procesos salen del mapa de Procesos de la cuenta (Información del cliente › Procesos) y de los
 *    documentos armados en Claude que traen un proceso que el mapa no tiene (un proceso interno de Smarteam, uno mapeado
 *    primero en Claude); las intenciones, de los resultados que persigue cada proyecto (lo que dejó el handoff). Un diagrama
 *    cuenta si está en la última versión de un documento de la cuenta, con su SVG, ligado por data-proceso o
 *    data-intencion y sin huecos (lib/diagramas/revisar.ts). Sin SQL: todo se lee de lo que ya se guarda.
 *
 * ⛔ Una cuenta por llamada, verificada con `laCuenta`. Lo que no ve la persona no aparece: los documentos son de los
 * proyectos de esa cuenta, y los procesos se leen como los lee `documento` (tipo procesos).
 */
import "server-only";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { TIPO_DOCUMENTO_DE_CLAUDE } from "@/lib/artefactos/tipos";
import { listarProcesosDelCliente } from "@/lib/canvas/read-procesos";
import { resultadosDelCliente } from "@/lib/handoff/resultados";
import { CASOS_QUE_SE_PIDEN, VERSION_DEL_METODO, metodoPara } from "@/lib/diagramas/metodo";
import { coberturaDelDocumento, idDeProceso } from "@/lib/diagramas/revisar";
import { definir, dia, idDeCuenta, laCuenta, noExiste } from "./base-server";

export const METODO_DE_DIAGRAMAS = definir({
  nombre: "metodo_de_diagramas",
  titulo: "El método de diagramas de Nexus",
  descripcion:
    "El método con que se dibujan los diagramas de procesos e intenciones de negocio: qué diagrama va en cada caso, las medidas exactas, las formas y los colores, cómo se marcan las trabas (rojo) y los cambios (azul), el HTML que Nexus lee y la lista para revisarlo antes de entregarlo. Pídelo SIEMPRE antes de dibujar uno y síguelo al pie de la letra: así dos personas sacan el mismo diagrama. Con caso, solo lo que aplica: proceso-hoy (cómo funciona hoy, con las trabas), proceso-futuro (cómo va a funcionar, con lo que cambia), lado-a-lado (los dos, comparados) o intencion (lo que el cliente quiere lograr, como un Customer 360). No lee datos de ninguna cuenta.",
  entrada: z.object({
    caso: z.enum(CASOS_QUE_SE_PIDEN).optional().describe("El caso. Sin él, el método entero."),
  }),
  async leer(_ctx, e) {
    const m = metodoPara(e.caso ?? null);
    return {
      ok: true,
      datos: {
        metodo: m.texto,
        version: m.version,
        partes: m.partes,
        fuente: `El método de diagramas de Nexus, versión ${m.version}, del ${m.fecha}.`,
        comoSeUsa:
          "Dibuja el SVG a mano con estas medidas, dentro del HTML de la plantilla «Proceso» o «Intención de negocio» (leer_plantilla), con data-metodo igual a la versión. Antes de mostrarlo, pásale la lista de revisión de la parte 7 y corrige lo que falle. Al subirlo, Nexus te dice lo que no siga el método.",
      },
    };
  },
});

/** La última versión de cada documento armado en Claude de la cuenta, con su HTML (vivos: sin los archivados). */
async function documentosDeLaCuenta(clientId: string) {
  const filas = await prisma.documentoHtml.findMany({
    where: {
      canvas: {
        disabledAt: null,
        tipoArtefacto: TIPO_DOCUMENTO_DE_CLAUDE,
        project: { clientId },
      },
    },
    orderBy: [{ canvasId: "asc" }, { numero: "desc" }],
    distinct: ["canvasId"],
    select: {
      canvasId: true,
      numero: true,
      html: true,
      createdAt: true,
      canvas: {
        select: {
          name: true,
          titulo: true,
          projectId: true,
          project: { select: { name: true } },
        },
      },
      plantillaVersion: { select: { plantilla: { select: { slug: true } } } },
    },
  });
  return filas.map((f) => ({
    id: f.canvasId,
    nombre: (f.canvas.titulo || f.canvas.name || "Documento").trim(),
    projectId: f.canvas.projectId,
    proyecto: f.canvas.project?.name ?? "",
    version: f.numero,
    del: dia(f.createdAt),
    plantilla: f.plantillaVersion?.plantilla.slug ?? null,
    cobertura: coberturaDelDocumento(f.html),
  }));
}

type DocumentoConDiagramas = Awaited<ReturnType<typeof documentosDeLaCuenta>>[number];
const enUnDocumento = (d: DocumentoConDiagramas) => ({
  documento: d.id,
  nombre: d.nombre,
  proyecto: d.proyecto,
  version: d.version,
  del: d.del,
});

/** Qué le falta a un proceso, en palabras. */
function queFalta(hoy: boolean, futuro: boolean): string | null {
  if (hoy && futuro) return null;
  if (hoy) return "el futuro";
  if (futuro) return "el de hoy";
  return "los dos";
}

export const PROCESOS_E_INTENCIONES = definir({
  nombre: "procesos_e_intenciones",
  titulo: "Los procesos y las intenciones de una cuenta, con sus diagramas",
  descripcion:
    "Qué procesos de negocio y qué intenciones (lo que el cliente quiere lograr: los resultados que persigue cada proyecto, como un Customer 360) tiene una cuenta, y cuáles ya tienen su diagrama: de un proceso, el de hoy, el futuro o los dos; de una intención, el suyo. Dice en qué documento y versión está cada diagrama, para actualizarlo (subir_documento con ese documento) en vez de rehacerlo, y el id que va en data-proceso o data-intencion al dibujar uno nuevo. Úsala para «¿qué procesos de X no tienen diagrama?» y antes de mapear un proceso. Sirve igual para una cuenta de cliente que para los procesos internos de Smarteam.",
  entrada: z.object({ cuenta: idDeCuenta }),
  async leer(ctx, e) {
    const c = await laCuenta(ctx, e.cuenta);
    if (!c) return noExiste();
    const [lista, resultados, documentos] = await Promise.all([listarProcesosDelCliente(c.id), resultadosDelCliente(c.id), documentosDeLaCuenta(c.id)]);

    // Procesos: los del mapa de Nexus y, después, los que solo están en un documento.
    const porId = new Map<
      string,
      {
        hoy: DocumentoConDiagramas | null;
        futuro: DocumentoConDiagramas | null;
      }
    >();
    for (const d of documentos) {
      for (const [id, p] of d.cobertura.procesos) {
        const actual = porId.get(id) ?? { hoy: null, futuro: null };
        // Si dos documentos lo traen, vale el más nuevo de cada uno.
        if (p.hoy && (!actual.hoy || (d.del ?? "") > (actual.hoy.del ?? ""))) actual.hoy = d;
        if (p.futuro && (!actual.futuro || (d.del ?? "") > (actual.futuro.del ?? ""))) actual.futuro = d;
        porId.set(id, actual);
      }
    }
    const usados = new Set<string>();
    const deUnProceso = (id: string, nombre: string) => {
      // El id del mapa de Nexus o el que sale del nombre: los dos ligan.
      const llaves = [id, idDeProceso(nombre)];
      const hoy = llaves.map((k) => porId.get(k)?.hoy).find(Boolean) ?? null;
      const futuro = llaves.map((k) => porId.get(k)?.futuro).find(Boolean) ?? null;
      for (const k of llaves) if (porId.has(k)) usados.add(k);
      return {
        diagramaDeHoy: hoy ? enUnDocumento(hoy) : null,
        diagramaFuturo: futuro ? enUnDocumento(futuro) : null,
        falta: queFalta(!!hoy, !!futuro),
      };
    };
    const procesos = [
      ...lista.mapas.map((m) => ({
        id: m.id,
        nombre: m.nombre,
        enElMapaDeNexus: `${m.estado === "validado" ? "Validado con el cliente" : m.estado === "revisado" ? "Revisado por el equipo" : "Borrador del agente"}; ${m.pasosHoy} pasos hoy${m.pasosDespues ? ` y ${m.pasosDespues} después` : ""}${m.al ? `; último cambio del ${dia(new Date(m.al))}` : ""}`,
        ...deUnProceso(m.id, m.nombre),
      })),
      ...lista.porLevantar.map((p) => ({
        id: idDeProceso(p.nombre),
        nombre: p.nombre,
        enElMapaDeNexus: `Por levantar: ${p.falta}`,
        ...deUnProceso(idDeProceso(p.nombre), p.nombre),
      })),
    ];
    for (const [id, p] of porId) {
      if (usados.has(id)) continue;
      procesos.push({
        id,
        nombre: id.replace(/-/g, " "),
        enElMapaDeNexus: "No está en el mapa de Procesos: solo en un documento armado en Claude",
        diagramaDeHoy: p.hoy ? enUnDocumento(p.hoy) : null,
        diagramaFuturo: p.futuro ? enUnDocumento(p.futuro) : null,
        falta: queFalta(!!p.hoy, !!p.futuro),
      });
    }

    // Intenciones: los resultados de cada proyecto. Una intención se liga por el proyecto del documento y su id (R1);
    // si el documento es de otro proyecto, vale cuando ese id es de un solo proyecto de la cuenta.
    const intenciones = resultados.flatMap((r) =>
      r.resultados.map((x) => {
        const delProyecto = documentos.find((d) => d.projectId === r.projectId && d.cobertura.intenciones.has(x.id));
        const unico = resultados.filter((o) => o.resultados.some((y) => y.id === x.id)).length === 1;
        const doc = delProyecto ?? (unico ? documentos.find((d) => d.cobertura.intenciones.has(x.id)) : undefined);
        return {
          id: x.id,
          proyecto: r.proyecto,
          intencion: x.resultado,
          comoSeMide: x.metrica || null,
          hoy: x.lineaBase || "Por validar",
          meta: x.meta || "Por validar",
          plazo: x.plazo || null,
          diagrama: doc ? enUnDocumento(doc) : null,
        };
      }),
    );

    const conLosDos = procesos.filter((p) => !p.falta).length;
    const sinNinguno = procesos.filter((p) => p.falta === "los dos").length;
    const intencionesConDiagrama = intenciones.filter((i) => i.diagrama).length;
    const resumen =
      `${procesos.length} ${procesos.length === 1 ? "proceso" : "procesos"}: ${conLosDos} con los dos diagramas, ${procesos.length - conLosDos - sinNinguno} con uno y ${sinNinguno} sin ninguno. ` +
      `${intenciones.length} ${intenciones.length === 1 ? "intención" : "intenciones"}: ${intencionesConDiagrama} con diagrama.`;
    return {
      ok: true,
      datos: {
        cuenta: c,
        resumen,
        procesos,
        intenciones,
        fuente:
          "Los procesos, del mapa de Procesos de la cuenta (Información del cliente › Procesos) y de los documentos armados en Claude; las intenciones, de los resultados que persigue cada proyecto (los del handoff, editables en Información del cliente); los diagramas, de la última versión de cada documento armado en Claude de la cuenta.",
        datosAl: dia(ctx.ahora),
        definicion: `Un diagrama cuenta si está en la última versión de un documento de la cuenta, dibujado con el método (data-diagrama con su SVG, sin huecos [[ ]]) y ligado por data-proceso o data-intencion. Las copias de «Lado a lado» no cuentan aparte. Método vigente: versión ${VERSION_DEL_METODO}.`,
        comoSeHace:
          "Para dibujar uno que falta: metodo_de_diagramas, después leer_plantilla («proceso» o «intencion-de-negocio») y subir_documento con data-proceso o data-intencion igual al id de esta lista. Para actualizar uno que ya está: súbelo con el id de su documento (documento), que le suma una versión.",
      },
    };
  },
});

export const LECTURAS_DE_DIAGRAMAS = [METODO_DE_DIAGRAMAS, PROCESOS_E_INTENCIONES] as const;
