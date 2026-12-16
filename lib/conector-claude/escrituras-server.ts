/**
 * lib/conector-claude/escrituras-server.ts — lo que el Claude de una persona puede GUARDAR en Nexus (fase 3 del
 * conector, 2026-12-04, docs/plan-conector-claude.md › 2.5). SERVER-ONLY.
 *
 * Tres herramientas, cada una por el MISMO escritor que usa la pantalla:
 *  - `reuniones_al_contexto`: elegir o sacar reuniones del «Contexto adicional» de un documento
 *    (lib/contexto/curar-server.ts, el de POST /api/projects/[projectId]/contexto/[pieza]/sessions). Sin IA.
 *  - `nota_en_la_cuenta`: una nota en La cuenta › Notas (`crearNota`, lib/notas/escritura-server.ts) con origen «claude».
 *    ⛔ SOLO en Nexus, NUNCA en HubSpot (decisión del 22 nov).
 *  - `generar_documento`: lo mismo que el botón «Generar» (`documento.generar`, lib/operaciones/documentos-server.ts →
 *    `lanzarEntregable`): corre la IA de Nexus, con su medidor y su tope diario. Si el documento ya existe, pide
 *    `reescribir: true` antes de pisarlo.
 *  - `subir_documento` (piloto de plantillas HTML, 5 dic): el HTML que armó Claude con una plantilla de Nexus, como
 *    versión de un «Documento armado en Claude» del proyecto (lib/plantillas/documentos-server.ts). Sin IA de Nexus; no
 *    pisa nada (cada subida es una versión nueva) y no comparte con el cliente. Con `reuniones` (9 dic), las reuniones con
 *    que lo armó («Armado con:»): quedan solo las de la cuenta; las demás no se guardan y la respuesta lo dice, sin
 *    rechazar la subida.
 *
 * ⛔ Las reglas, iguales para las tres:
 *  - Una cuenta por llamada, verificada con `laCuenta`; el proyecto, de esa cuenta (si no, «No existe.»).
 *  - La misma celda que pide la pantalla (generar el documento para el contexto y para generar; tener la cuenta para la
 *    nota, como la ruta de notas).
 *  - Cada una deja un `AgentRun` con `agentSlug` «conector-claude» (quién, qué herramienta, dónde) y la fila del registro.
 *  - Ninguna publica al cliente, escribe en HubSpot, toca la cobranza ni borra nada.
 */
import "server-only";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { can } from "@/lib/auth/permissions/engine";
import { documentoConContexto } from "@/lib/contexto/documento";
import { curarElContexto } from "@/lib/contexto/curar-server";
import { crearNota, ErrorDeLaNota } from "@/lib/notas/escritura-server";
import { CANALES_A_MANO, MAX_TEXTO_DE_LA_NOTA, diaDeCostaRica } from "@/lib/notas/reglas";
import { GENERAR_DOCUMENTO } from "@/lib/operaciones/documentos-server";
import { permisoParaGenerar } from "@/lib/entregables/lanzar-server";
import { ENTREGABLES, TOPE_INSTRUCCIONES_DEL_PEDIDO } from "@/lib/entregables/registro";
import type { ContextoDeNexus } from "@/lib/operaciones/contexto-server";
import { definir, idDeCuenta, idDeProyecto, laCuenta, noExiste, type Cuenta } from "./base-server";
import { DEL_PROYECTO, SIN_PROYECTOS, elProyecto, tipoParaLeer } from "./documentos-server";
import { deLaCuenta } from "./herramientas-server";
import { plantillaNuevaParaGenerar, plantillaParaGenerar } from "./plantillas";
import { crearCopia, ErrorDelArtefacto } from "@/lib/artefactos/copias-server";
import { lanzarGeneracionDeCopia } from "@/lib/artefactos/lanzar-copia-server";
import { guiaSinPlantilla } from "./plantillas-server";
import { versionVigente } from "@/lib/plantillas/plantillas-server";
import { DocumentoRechazado, subirDocumentoHtml } from "@/lib/plantillas/documentos-server";
import { diferenciaEnPalabras } from "@/lib/plantillas/comparar";
import { TOPE_DEL_HTML } from "@/lib/plantillas/revisar-html";
import { TIPO_DOCUMENTO_DE_CLAUDE, tipoDeArtefacto } from "@/lib/artefactos/tipos";
import { direccionesDeLaPantalla } from "./direcciones-server";
import { TOPE_DE_REUNIONES_USADAS, armadoCon } from "./armado-con";
import { avisosDeLosDiagramas } from "@/lib/diagramas/revisar";

export const AGENTE_DEL_CONECTOR = "conector-claude";

/**
 * El rastro de cada escritura: un AgentRun del conector, como cualquier otra corrida (quién, dónde, qué). Nunca lanza:
 * se anota DESPUÉS de guardar, y si fallara, Claude reintentaría y la nota quedaría dos veces.
 */
async function anotarEscritura(ctx: ContextoDeNexus, q: { herramienta: string; cuenta: Cuenta; projectId?: string | null; detalle: Record<string, unknown> }) {
  await prisma.agentRun.create({
    data: {
      agentSlug: AGENTE_DEL_CONECTOR,
      status: "DONE",
      clientId: q.cuenta.id,
      projectId: q.projectId ?? null,
      triggeredByEmail: ctx.persona.email,
      stepLabel: "Conector de Claude",
      sectionLabel: q.herramienta,
      output: JSON.stringify({ herramienta: q.herramienta, ...q.detalle }),
    },
  }).catch((e) => console.error(`[conector] no se pudo anotar la escritura ${q.herramienta}:`, e instanceof Error ? e.message : String(e)));
}

/** Los documentos con «Contexto adicional» (lib/contexto/documento.ts), con el nombre que usa Claude. */
const CON_CONTEXTO = (Object.keys(DEL_PROYECTO) as (keyof typeof DEL_PROYECTO)[]).filter((t) => documentoConContexto(DEL_PROYECTO[t])) as [
  keyof typeof DEL_PROYECTO,
  ...(keyof typeof DEL_PROYECTO)[],
];

export const REUNIONES_AL_CONTEXTO = definir({
  nombre: "reuniones_al_contexto",
  titulo: "Elegir reuniones para un documento",
  escribe: true,
  descripcion:
    "Agrega (o con quitar: true, saca) reuniones de la cuenta al «Contexto adicional» de un documento de un proyecto: son las reuniones que lee la IA de Nexus al generarlo. Los ids salen de la herramienta reuniones. No genera nada ni llama a la IA; se deshace igual, con quitar. Antes de llamarla, dile a la persona qué reuniones y a qué documento.",
  entrada: z.object({
    cuenta: idDeCuenta,
    proyecto: idDeProyecto.optional().describe("El id del proyecto (si la cuenta tiene varios)."),
    documento: z.enum(CON_CONTEXTO).describe("A qué documento."),
    reuniones: z.array(z.string().trim().min(1).max(200)).min(1).max(20).describe("Los ids de las reuniones, como los da la herramienta reuniones."),
    quitar: z.boolean().optional().describe("true para sacarlas en vez de agregarlas."),
  }),
  async leer(ctx, e) {
    const c = await laCuenta(ctx, e.cuenta);
    if (!c) return noExiste();
    const p = await elProyecto(c, e.proyecto);
    if ("ok" in p) return p;
    const doc = documentoConContexto(DEL_PROYECTO[e.documento]);
    if (!doc) return noExiste();
    // La misma celda que la pantalla (`guardContextoDelDocumento`): la de generar ese documento.
    if (!(await can(ctx.persona, doc.seccion, "generate"))) return { ok: false, texto: `Tu usuario no puede elegir el contexto de ${doc.elDocumento}.` };
    const ids = [...new Set(e.reuniones)];
    /* ⛔ Cada reunión, ya de ESTA cuenta, por la regla única (y que ocurrió): la pantalla puede adoptar una sin dueño,
       el conector no. Una de otra cuenta responde «No existe.» antes de que el escritor diga de quién es o su título. */
    const deEsta = await prisma.firefliesSession.count({ where: { id: { in: ids }, ...deLaCuenta(c.id, ctx.ahora) } });
    if (deEsta !== ids.length) return noExiste();
    const r = await curarElContexto({ doc, projectId: p.id, clientId: c.id, ids, feeds: !e.quitar, sugeridas: new Set(), desestimar: false, actorEmail: ctx.persona.email });
    // Una reunión de otra cuenta, o que no existe: lo mismo que cualquier otra cosa ajena.
    if (!r.ok) return r.status === 403 || r.status === 404 ? noExiste() : { ok: false, texto: r.error };
    await anotarEscritura(ctx, { herramienta: "reuniones_al_contexto", cuenta: c, projectId: p.id, detalle: { documento: e.documento, reuniones: ids, quitar: !!e.quitar } });
    return {
      ok: true,
      datos: {
        cuenta: c,
        proyecto: p,
        guardado: `${e.quitar ? "Sacadas del" : "Agregadas al"} contexto de ${doc.elDocumento} de «${p.nombre}», en ${c.nombre}: ${ids.length} ${ids.length === 1 ? "reunión" : "reuniones"}.`,
      },
    };
  },
});

export const NOTA_EN_LA_CUENTA = definir({
  nombre: "nota_en_la_cuenta",
  titulo: "Guardar una nota en la cuenta",
  escribe: true,
  descripcion:
    "Guarda una nota en La cuenta › Notas de Nexus, a nombre de esta persona y marcada «vía Claude»: algo que contó y que no quedó en una reunión grabada (una llamada, un correo, un dato nuevo). Solo en Nexus: no va a HubSpot. Escribe el texto con las palabras de la persona y di de qué cuenta es antes de guardarla.",
  entrada: z.object({
    cuenta: idDeCuenta,
    texto: z.string().trim().min(1, "Escribe qué pasó.").max(MAX_TEXTO_DE_LA_NOTA).describe("La nota, con las palabras de la persona."),
    canal: z.enum(CANALES_A_MANO).optional().describe("Por dónde fue: whatsapp, llamada, correo, en_persona u otro (otro si no se dice)."),
    fecha: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().describe("El día en que pasó, AAAA-MM-DD (hoy si no se dice)."),
    proyecto: idDeProyecto.optional().describe("El id de un proyecto de la cuenta, si la nota es de uno."),
  }),
  async leer(ctx, e) {
    const c = await laCuenta(ctx, e.cuenta);
    if (!c) return noExiste();
    if (e.proyecto && !(await prisma.project.findFirst({ where: { id: e.proyecto, clientId: c.id }, select: { id: true } }))) return noExiste();
    let fila;
    try {
      fila = await crearNota(
        c.id,
        { email: ctx.persona.email, rol: ctx.persona.roleEnum },
        { canal: e.canal ?? "otro", fecha: e.fecha ?? diaDeCostaRica(ctx.ahora), texto: e.texto, projectId: e.proyecto ?? null, negocioId: null },
        { desdeClaude: true },
      );
    } catch (err) {
      if (err instanceof ErrorDeLaNota) return { ok: false, texto: err.message };
      throw err;
    }
    await anotarEscritura(ctx, { herramienta: "nota_en_la_cuenta", cuenta: c, projectId: e.proyecto ?? null, detalle: { notaId: fila.id } });
    return { ok: true, datos: { cuenta: c, nota: { id: fila.id }, guardado: `Guardada en ${c.nombre} › Notas, vía Claude. Solo en Nexus: no va a HubSpot.` } };
  },
});

/** Los documentos que se generan con plantilla: los de la lista única (lib/entregables/registro.ts), con el nombre que usa Claude. */
const GENERABLES = Object.fromEntries(
  (Object.entries(DEL_PROYECTO) as [keyof typeof DEL_PROYECTO, string][]).filter(([, slug]) => ENTREGABLES.some((x) => x.slug === slug)),
) as Partial<Record<keyof typeof DEL_PROYECTO, string>>;

/**
 * Un documento NUEVO con una plantilla de «+ Nuevo artefacto» (16 dic): lo mismo que crear el artefacto en Nexus y apretar
 * «Generar» (`crearCopia` y `lanzarGeneracionDeCopia`, las mismas funciones que esas dos rutas). La celda es la del tipo
 * (`generate`: el documento nace vacío). Nunca toca un documento que ya existe: crea otro.
 */
async function crearYGenerar(
  ctx: ContextoDeNexus,
  c: Cuenta,
  p: { id: string; nombre: string },
  o: { tipo: string; plantillaId: string; plantilla: string; nombre: string | null; instrucciones: string | null },
) {
  const t = tipoDeArtefacto(o.tipo)!;
  if (!(await can(ctx.persona, t.permiso, "generate"))) {
    return { ok: false as const, texto: `No tienes permiso para generar ${t.conArticulo} en Nexus (lo da la celda de generar de su sección).` };
  }
  let creado: { canvasId: string; nombre: string };
  try {
    const datos = { projectId: p.id, tipo: o.tipo, plantillaId: o.plantillaId, nombre: o.nombre, porEmail: ctx.persona.email };
    // Nunca la de un documento de siempre (`seCreaNuevaDesdeClaude` las deja afuera): siempre una copia, como «Crear otro».
    creado = await crearCopia(datos);
  } catch (err) {
    if (err instanceof ErrorDelArtefacto) return { ok: false as const, texto: err.message };
    throw err;
  }
  const lanzado = await lanzarGeneracionDeCopia({
    projectId: p.id,
    clientId: c.id,
    canvasId: creado.canvasId,
    tipo: o.tipo,
    nombre: creado.nombre,
    quien: ctx.persona.email,
    instrucciones: o.instrucciones,
    origen: "conector-claude",
  });
  await anotarEscritura(ctx, { herramienta: "generar_documento", cuenta: c, projectId: p.id, detalle: { plantilla: o.plantillaId, documento: creado.canvasId, runId: lanzado?.runId ?? null, nuevo: true } });
  const { emisor } = await direccionesDeLaPantalla();
  // Cómo leerlo desde aquí cuando la IA termine (sin esto, lo generado desde Claude no se podía leer desde Claude, 16 dic).
  const leerCon = tipoParaLeer(o.tipo);
  return {
    ok: true as const,
    datos: {
      cuenta: c,
      proyecto: p,
      documento: creado.canvasId,
      nombre: creado.nombre,
      corrida: lanzado?.runId ?? null,
      enNexus: `${emisor}/clients/${c.id}?tab=${p.id}&canvas=${creado.canvasId}`,
      guardado: `Creé «${creado.nombre}» en «${p.nombre}» con la plantilla «${o.plantilla}», y la IA de Nexus lo está escribiendo (unos minutos). Queda como borrador en Nexus; no se publica al cliente.`,
      ...(leerCon ? { paraLeerlo: `Cuando termine, con documento (tipo «${leerCon}», proyecto ${p.id}): trae todos los de ese tipo en el proyecto, cada uno con su nombre.` } : {}),
    },
  };
}

export const GENERAR_DOCUMENTO_DESDE_CLAUDE = definir({
  nombre: "generar_documento",
  titulo: "Generar un documento",
  escribe: true,
  reescribe: true,
  descripcion:
    "Genera un documento de un proyecto con su plantilla, igual que el botón «Generar» de Nexus. Dos formas: (1) el documento de siempre del proyecto (documento: kickoff, diagnostico, planificacion, desarrollo o entrega), y (2) un documento NUEVO con cualquier otra plantilla de «+ Nuevo artefacto» (plan de adopción, hoja de ruta, diseño de la integración, informe de avance, campaña…): pasa solo plantilla (y nombre si la persona le dio uno); Nexus lo crea en el proyecto y lo genera, sin tocar los que ya hay. Antes, consulta la herramienta plantillas: las que se pueden generar dicen seGeneraDesdeClaude, y pásala con su nombre tal como lo devuelve (o su id). Lo escribe la IA de Nexus en segundo plano (tarda unos minutos) con las reuniones elegidas y lo que Nexus sabe; queda como borrador para revisar en Nexus y NO se publica al cliente. En instrucciones va lo que pidió la persona, con sus palabras. Si el documento de siempre ya existe, la primera llamada avisa y hay que volver a llamar con reescribir: true: reescribe lo que escribió la IA.",
  entrada: z.object({
    cuenta: idDeCuenta,
    proyecto: idDeProyecto.optional().describe("El id del proyecto (si la cuenta tiene varios)."),
    documento: z
      .enum(Object.keys(GENERABLES) as [keyof typeof DEL_PROYECTO, ...(keyof typeof DEL_PROYECTO)[]])
      .optional()
      .describe("El documento de siempre del proyecto. Sin él, va plantilla: un documento nuevo con esa plantilla."),
    plantilla: z.string().trim().min(1).max(120).optional().describe("La plantilla, con el nombre o el id que devuelve la herramienta plantillas (solo las marcadas seGeneraDesdeClaude). Con documento y sin plantilla, la misma que elige el botón «Generar» para ese proyecto."),
    nombre: z.string().trim().max(120).optional().describe("El nombre del documento nuevo (solo con una plantilla de «+ Nuevo artefacto»). Sin él, el que le pone Nexus."),
    instrucciones: z.string().trim().max(TOPE_INSTRUCCIONES_DEL_PEDIDO).optional().describe("Lo que pidió la persona para esta generación."),
    reescribir: z.boolean().optional().describe("true para confirmar que reescribe un documento que ya existe."),
  }),
  async leer(ctx, e) {
    const c = await laCuenta(ctx, e.cuenta);
    if (!c) return noExiste();
    const p = await elProyecto(c, e.proyecto);
    if ("ok" in p) return p;
    // Una plantilla de «+ Nuevo artefacto» que no es la del documento de siempre: un documento nuevo (16 dic).
    const nueva = e.plantilla ? plantillaNuevaParaGenerar(e.plantilla) : null;
    if (nueva) {
      if (e.documento && GENERABLES[e.documento] !== nueva.tipo.tipo) {
        return { ok: false, texto: `«${nueva.plantilla.nombre}» es una plantilla de ${nueva.tipo.nombre}, no de ${e.documento}: llama sin documento y Nexus crea uno nuevo de ${nueva.tipo.nombre}.` };
      }
      return crearYGenerar(ctx, c, p, { tipo: nueva.tipo.tipo, plantillaId: nueva.plantilla.id, plantilla: nueva.plantilla.nombre, nombre: e.nombre ?? null, instrucciones: e.instrucciones ?? null });
    }
    if (!e.documento) {
      return { ok: false, texto: "Di qué documento generar: documento (el de siempre del proyecto) o plantilla (un documento nuevo). Las plantillas que se pueden generar las da la herramienta plantillas." };
    }
    const pieza = GENERABLES[e.documento];
    if (!pieza) return { ok: false, texto: "Ese documento no se genera con plantilla." };
    // La plantilla por su nombre (como la devuelve `plantillas`) o su id.
    const plantilla = e.plantilla ? plantillaParaGenerar(pieza, e.plantilla) : null;
    if (plantilla && !plantilla.ok) return { ok: false, texto: plantilla.texto };
    const entrada = { clientId: c.id, projectId: p.id, pieza, ...(plantilla?.ok ? { plantilla: plantilla.id } : {}), ...(e.instrucciones ? { instrucciones: e.instrucciones } : {}) };
    // Las mismas puertas que el botón, por la operación de siempre (permiso, si se puede, si ya corre).
    const prep = await GENERAR_DOCUMENTO.preparar(ctx, entrada);
    if (!prep.ok) return { ok: false, texto: prep.motivo };
    const permiso = await permisoParaGenerar(ctx.persona, { clientId: c.id, projectId: p.id, slug: pieza });
    const yaExiste = permiso.ok && permiso.gate?.action === "regenerate";
    if (yaExiste && !e.reescribir) {
      return { ok: false, texto: `Ese documento ya existe en «${p.nombre}»: generarlo de nuevo reescribe lo que escribió la IA. Pregúntale a la persona y, si dice que sí, vuelve a llamar con reescribir: true.` };
    }
    let lanzado: { runId: string };
    try {
      lanzado = await GENERAR_DOCUMENTO.aplicar(ctx, prep.datos);
    } catch (err) {
      if (ctx.esErrorPropio?.(err)) return { ok: false, texto: err.message };
      throw err;
    }
    await anotarEscritura(ctx, { herramienta: "generar_documento", cuenta: c, projectId: p.id, detalle: { documento: e.documento, runId: lanzado.runId, reescribe: yaExiste } });
    return { ok: true, datos: { cuenta: c, proyecto: p, corrida: lanzado.runId, guardado: `${prep.linea}. Queda como borrador en Nexus; no se publica al cliente.` } };
  },
});

/**
 * Un prospecto sin proyecto (el Diagnóstico de rendimiento de una preventa, pedido de North Star del 11 dic): Nexus todavía
 * no guarda un documento armado en Claude en la cuenta sin proyecto (no hay dónde verlo ni compartirlo). Se dice, para que
 * Claude no invente un proyecto ni lo suba a otra cuenta. La propuesta: docs/conector-claude-analisis.md (P9).
 */
const SIN_PROYECTO_PARA_SUBIR =
  "Esta cuenta no tiene proyectos, y por ahora Nexus guarda los documentos armados en Claude dentro de un proyecto: todavía no se pueden subir a una cuenta o preventa sin proyecto. No lo subas a otra cuenta. Déjalo aquí, en Claude, y dile a la persona que lo podrá subir cuando la cuenta tenga su proyecto.";

const SIN_PROYECTO_ACTIVO_PARA_SUBIR =
  "Esta cuenta no tiene proyectos activos. Si va en uno cerrado, pásalo en proyecto (los ids salen de estado_del_proyecto) y confírmale a la persona en cuál lo subes.";

export const SUBIR_DOCUMENTO = definir({
  nombre: "subir_documento",
  titulo: "Subir un documento armado aquí",
  escribe: true,
  descripcion:
    "Sube a un proyecto el HTML que armaste con una plantilla de Nexus (la de leer_plantilla), completo y en una sola llamada. Nexus lo guarda como una versión de un documento del proyecto, lo compara con la plantilla y te dice qué cambió y qué dato falta. Sin documento crea uno nuevo; con documento (el id que devolvió la primera subida) le suma una versión: nunca borra ni pisa la anterior. En reuniones pasa los ids de las reuniones que usaste para armarlo: Nexus las muestra con el documento («Armado con:»). No le llega al cliente: la versión que ve el cliente la elige una persona en Nexus. Nexus no acepta recursos externos (imágenes van dentro del HTML como data:, solo las letras de Google), iframes ni scripts externos. Tus scripts propios no corren: la interacción va con los atributos del kit de Nexus (pestañas con data-tab y data-panel, data-alternar, data-copiar; ver leer_plantilla), y si trae scripts la respuesta dice cómo pasarlos al kit. Antes de llamarla, dile a la persona a qué proyecto lo subes.",
  entrada: z.object({
    cuenta: idDeCuenta,
    proyecto: idDeProyecto.optional().describe("El id del proyecto (si la cuenta tiene varios)."),
    plantilla: z.string().trim().min(2).max(80).describe("La plantilla de la que partiste, como la da `plantillas` (por ejemplo «diseno-de-integracion»)."),
    html: z.string().min(1).max(TOPE_DEL_HTML).describe("El documento entero, en HTML."),
    nombre: z.string().trim().max(120).optional().describe("El nombre del documento en Nexus (solo al crearlo). Sin él, el de la plantilla."),
    documento: z.string().trim().min(1).max(60).optional().describe("El id del documento al que le sumas una versión, como lo devolvió la primera subida."),
    reuniones: z
      .array(z.string().trim().min(1).max(200))
      .max(TOPE_DE_REUNIONES_USADAS)
      .optional()
      .describe("Los ids de las reuniones que usaste para armarlo, como los da la herramienta reuniones."),
  }),
  async leer(ctx, e) {
    const c = await laCuenta(ctx, e.cuenta);
    if (!c) return noExiste();
    const p = await elProyecto(c, e.proyecto);
    if ("ok" in p) {
      if (e.proyecto || p.ok || p.texto !== SIN_PROYECTOS) return p;
      // Sin proyectos a la vista: o no tiene ninguno (un prospecto), o todos están cerrados (se sube a uno nombrándolo).
      const cerrados = await prisma.project.count({ where: { clientId: c.id } });
      return { ok: false, texto: cerrados ? SIN_PROYECTO_ACTIVO_PARA_SUBIR : SIN_PROYECTO_PARA_SUBIR };
    }
    const plantilla = await versionVigente(e.plantilla);
    // Con la cuenta y el proyecto ya comprobados, una plantilla mal nombrada no es «No existe.» (eso dice de una cuenta).
    if (!plantilla) return { ok: false, texto: `En plantilla va el slug de la plantilla HTML de la que partiste. ${await guiaSinPlantilla(e.plantilla, "subir")}` };
    // La misma celda que generar ese documento en Nexus: la del tipo de la plantilla (el mapeo de integración: desarrollo).
    const seccion = (tipoDeArtefacto(plantilla.plantilla.tipoArtefacto) ?? tipoDeArtefacto(TIPO_DOCUMENTO_DE_CLAUDE))!.permiso;
    const accion = e.documento ? "regenerate" : "generate";
    if (!(await can(ctx.persona, seccion, accion))) {
      return { ok: false, texto: `No tienes permiso para ${e.documento ? "sumar versiones a" : "crear"} este documento en Nexus (lo da la celda de generar «${tipoDeArtefacto(plantilla.plantilla.tipoArtefacto)?.nombre ?? plantilla.plantilla.nombre}»).` };
    }
    /* ⛔ Las reuniones, de ESTA cuenta por la regla única (y que ocurrieron), como en reuniones_al_contexto; el escritor
       vuelve a filtrar por la cuenta del proyecto. Las que no pasan no se guardan, pero la subida sigue. */
    const pedidas = [...new Set(e.reuniones ?? [])];
    const deEsta = pedidas.length
      ? new Set((await prisma.firefliesSession.findMany({ where: { id: { in: pedidas }, ...deLaCuenta(c.id, ctx.ahora) }, select: { id: true } })).map((f) => f.id))
      : new Set<string>();
    let subido;
    try {
      subido = await subirDocumentoHtml({
        projectId: p.id,
        plantilla,
        html: e.html,
        nombre: e.nombre,
        canvasId: e.documento,
        reuniones: pedidas.filter((id) => deEsta.has(id)),
        porEmail: ctx.persona.email,
      });
    } catch (err) {
      if (err instanceof DocumentoRechazado) return { ok: false, texto: `Nexus no lo aceptó. ${err.problemas.join(" ")}` };
      throw err;
    }
    if (!subido) return noExiste();
    await anotarEscritura(ctx, {
      herramienta: "subir_documento",
      cuenta: c,
      projectId: p.id,
      detalle: { canvasId: subido.canvasId, version: subido.numero, plantilla: plantilla.plantilla.slug, plantillaVersion: plantilla.version.numero, nuevo: subido.nuevo, reuniones: subido.reuniones.length },
    });
    const guardadas = new Set(subido.reuniones);
    const fuera = pedidas.filter((id) => !guardadas.has(id));
    const { emisor } = await direccionesDeLaPantalla();
    const diferencias = subido.comparacion.diferencias.map(diferenciaEnPalabras);
    // Los diagramas que no siguen el método (16 dic, lib/diagramas): se sube igual, y Claude sabe qué corregir.
    const metodo = avisosDeLosDiagramas(e.html);
    return {
      ok: true,
      datos: {
        cuenta: c,
        proyecto: p,
        documento: subido.canvasId,
        nombre: subido.nombre,
        version: subido.numero,
        enNexus: `${emisor}/clients/${c.id}?tab=${p.id}&canvas=${subido.canvasId}`,
        plantilla: { plantilla: plantilla.plantilla.slug, version: plantilla.version.numero },
        diferencias: diferencias.length ? diferencias : ["Tiene las mismas secciones que la plantilla."],
        faltan: subido.comparacion.faltan.map((f) => f.nombre),
        ...(metodo.length ? { metodo, comoArreglarElDiagrama: "Pide metodo_de_diagramas, corrige lo que dice «metodo» y vuélvelo a subir con este «documento»: queda como una versión nueva." } : {}),
        ...(pedidas.length ? { armadoCon: armadoCon(subido.reuniones.length, fuera) } : {}),
        ...(subido.scriptsQueNoCorren
          ? {
              scriptsQueNoCorren: `${subido.scriptsQueNoCorren === 1 ? "Un script tuyo no corre" : `${subido.scriptsQueNoCorren} scripts tuyos no corren`} en Nexus: ahí solo corre el kit de interacciones de Nexus, que funciona por atributos.`,
              comoArreglarlo: subido.comoPasarAlKit,
            }
          : {}),
        // El kit copiado con algún cambio: en Nexus no corre, pero el documento anda igual (corre el que pone Nexus), así que
        // no se pide otra subida, que solo sumaría una versión igual. Tampoco quitarlo: sin él, la vista previa de Claude
        // vuelve a quedar sin pestañas.
        ...(subido.kitCambiado
          ? {
              kitCambiado:
                "El script del kit de Nexus (<script data-kit-de-nexus>) no es el de Nexus tal cual. En Nexus ese no corre, pero el documento anda igual: Nexus pone el suyo. No hace falta volver a subirlo por esto. La próxima vez, vuelve a llamar a leer_plantilla y deja el kit exacto como viene (va al final del HTML, y puede venir partido entre dos partes).",
            }
          : {}),
        guardado: `${subido.nuevo ? "Quedó como un documento nuevo" : `Quedó como la versión ${subido.numero}`} en «${p.nombre}», ${subido.terminado ? "marcado como terminado" : "en construcción"}. ${
          subido.compartido && subido.alCliente
            ? `El cliente sigue viendo la versión ${subido.alCliente} por su enlace: esta le llega solo cuando alguien la elige en Nexus («Mostrar esta versión al cliente»).`
            : "No le llega al cliente: lo comparte la persona en Nexus, cuando lo decida."
        }`,
      },
    };
  },
});

/** Las que escriben, en el orden en que se ofrecen (después de las que leen). */
export const ESCRITURAS_DEL_CONECTOR = [REUNIONES_AL_CONTEXTO, NOTA_EN_LA_CUENTA, GENERAR_DOCUMENTO_DESDE_CLAUDE, SUBIR_DOCUMENTO] as const;
