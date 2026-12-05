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
import { DEL_PROYECTO, elProyecto } from "./documentos-server";
import { deLaCuenta } from "./herramientas-server";
import { plantillaParaGenerar } from "./plantillas";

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

export const GENERAR_DOCUMENTO_DESDE_CLAUDE = definir({
  nombre: "generar_documento",
  titulo: "Generar un documento",
  escribe: true,
  reescribe: true,
  descripcion:
    "Genera un documento de un proyecto con su plantilla, igual que el botón «Generar» de Nexus: kickoff, diagnostico, planificacion, desarrollo (el requerimiento técnico) o entrega. Antes, consulta la herramienta plantillas para elegir la plantilla y pásala con su nombre tal como lo devuelve (o su id). Lo escribe la IA de Nexus en segundo plano (tarda unos minutos) con las reuniones elegidas y lo que Nexus sabe; queda como borrador para revisar en Nexus y NO se publica al cliente. En instrucciones va lo que pidió la persona, con sus palabras. Si el documento ya existe, la primera llamada avisa y hay que volver a llamar con reescribir: true: reescribe lo que escribió la IA.",
  entrada: z.object({
    cuenta: idDeCuenta,
    proyecto: idDeProyecto.optional().describe("El id del proyecto (si la cuenta tiene varios)."),
    documento: z.enum(Object.keys(GENERABLES) as [keyof typeof DEL_PROYECTO, ...(keyof typeof DEL_PROYECTO)[]]).describe("Qué documento."),
    plantilla: z.string().trim().min(1).max(120).optional().describe("La plantilla, con el nombre o el id que devuelve la herramienta plantillas (solo las marcadas seGeneraDesdeClaude). Sin ella, la misma que elige el botón «Generar» para ese proyecto."),
    instrucciones: z.string().trim().max(TOPE_INSTRUCCIONES_DEL_PEDIDO).optional().describe("Lo que pidió la persona para esta generación."),
    reescribir: z.boolean().optional().describe("true para confirmar que reescribe un documento que ya existe."),
  }),
  async leer(ctx, e) {
    const c = await laCuenta(ctx, e.cuenta);
    if (!c) return noExiste();
    const p = await elProyecto(c, e.proyecto);
    if ("ok" in p) return p;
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

/** Las que escriben, en el orden en que se ofrecen (después de las que leen). */
export const ESCRITURAS_DEL_CONECTOR = [REUNIONES_AL_CONTEXTO, NOTA_EN_LA_CUENTA, GENERAR_DOCUMENTO_DESDE_CLAUDE] as const;
