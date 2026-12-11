/**
 * lib/conector-claude/herramientas-server.ts — lo que el Claude de una persona puede LEER de Nexus: las cuentas, su
 * memoria y sus reuniones (fase 0 y fase 1 del conector, docs/plan-conector-claude.md › 2.4). SERVER-ONLY.
 *
 * Siete lecturas: buscar una cuenta, lo que Nexus sabe de ella, sus reuniones, las notas de varias reuniones de una vez
 * (2026-12-11), buscar en lo que se dijo, una reunión por partes y verificar una cita. Los documentos están en ./documentos-server.ts; las tareas, la preventa, los negocios y
 * las personas en ./cuenta-server.ts; el orden en que se ofrecen, en ./registro-server.ts. Cada una recibe la persona
 * (su contexto de operación) y nada más: la ruta (app/api/mcp/route.ts) solo traduce.
 *
 * ⛔ Invariante 1, y las reglas del plan (2.7):
 *  - Una cuenta por llamada, verificada en cada una con `exigirCliente` (la misma regla que `requireAccessToClient`). Las
 *    empresas de Smarteam no se leen por acá: son el trabajo interno de todos.
 *  - Las reuniones salen SOLO por la regla única de pertenencia (`whereBelongsToClient`, lib/sessions/project-sources.ts),
 *    con los mismos cortes que el chokepoint: solo las que ya ocurrieron y nunca la cancelada sin texto
 *    (`NO_ES_CANCELADA_SIN_TEXTO`, lib/sessions/canceladas.ts). Qué texto dejó, con la regla única (lib/sessions/tiene-texto.ts).
 *  - Una cuenta que la persona no ve, o una reunión o un proyecto de otra cuenta, responden lo mismo: «No existe.». No se
 *    distingue «no la ves» de «no está».
 *  - La memoria entra por el cargador único con el lector «conector» (lib/memoria/consumidores.ts): interna, nunca la
 *    lee el cliente. Nada de acá lee facturación, Partner, rentabilidad, comisiones ni salarios.
 *  - Ninguna lectura llama a la IA ni escribe.
 */
import "server-only";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { memoriaDeLaCuenta, memoriaDelProyecto } from "@/lib/memoria";
import { proyectosDeLasReunionesDe, whereBelongsToClient } from "@/lib/sessions/project-sources";
import { quienEstuvoEnLasReunionesDe } from "@/lib/sessions/quien-estuvo-server";
import { NO_ES_CANCELADA_SIN_TEXTO } from "@/lib/sessions/canceladas";
import { clasesDeTextoDeLasReuniones } from "@/lib/sessions/clase-de-texto-server";
import type { ClaseDeTexto } from "@/lib/sessions/tiene-texto";
import { esReunionDePuertasAdentro } from "@/lib/sessions/candidatas-internas";
import { dominiosDeLaCasa } from "@/lib/sessions/reuniones-para-seguimiento";
import { comprimirConversacion } from "@/lib/sessions/conversacion";
import { resumenDeReunion } from "@/lib/contexto/material-cronograma";
import { buscarEnReunionesDe } from "@/lib/busqueda/buscar-server";
import { ubicarLaCita } from "@/lib/chat-de-nexus/respuesta";
import { proyectoNavegableWhere } from "@/lib/projects/scope";
import { can } from "@/lib/auth/permissions/engine";
import type { ContextoDeNexus } from "@/lib/operaciones/contexto-server";
import { TAMANO_DE_PARTE, TIPO, definir, dia, idDeCuenta, laCuenta, noExiste, sinTildes } from "./base-server";
import { calzaParaBuscar } from "./cuenta-por-nombre";
import {
  ANTES_DE_LLENARLA,
  asistentesParaClaude,
  conCualquieraDeLasPalabras,
  consultaParaBuscar,
  deQueTrato,
  finDelDia,
  inicioDelDia,
  nombresDeProyectos,
  notasConTope,
} from "./reuniones";

export { NO_EXISTE, TAMANO_DE_PARTE, type Herramienta, type Resultado } from "./base-server";

export const TOPE_DE_CUENTAS = 20;
export const TOPE_DE_REUNIONES = 20;
export const TOPE_DE_LA_BUSQUEDA = 20;

const TEXTO: Record<ClaseDeTexto, string> = { transcripcion: "transcripción", solo_notas: "solo notas", nada: "nada" };

/**
 * ⛔ El filtro de una reunión de ESTA cuenta, por la regla única de pertenencia (`whereBelongsToClient`), con los mismos
 * cortes que el chokepoint: que ya ocurrió y que no es una cancelada sin texto. Una reunión que no lo pasa no existe.
 */
export const deLaCuenta = (clientId: string, ahora: Date) => ({ ...whereBelongsToClient(clientId), date: { lte: ahora }, AND: [NO_ES_CANCELADA_SIN_TEXTO] });

/**
 * ⛔ Las cuentas que esta persona ve (la misma regla que `requireAccessToClient`, sin las empresas de Smarteam), ordenadas
 * por nombre y, con texto, solo las que lo tienen en el nombre. La usan `buscar_cuenta` y el completado de `cuenta` en
 * los atajos (app/api/mcp/route.ts): nunca otra lista.
 */
export async function cuentasQueVe(ctx: ContextoDeNexus, texto?: string | null) {
  const todas = [...(await ctx.extras.clientes()).porId.values()]
    .filter((c) => c.kind !== "INTERNO")
    .sort((a, b) => sinTildes(a.nombre).localeCompare(sinTildes(b.nombre), "es"));
  // Sin tildes ni signos y por palabras (./cuenta-por-nombre.ts): «Cemaco Ecuador» encuentra «Cemaco · Ecuador», igual
  // que cuando las herramientas reciben el nombre.
  const q = (texto ?? "").trim();
  return q ? todas.filter((c) => calzaParaBuscar(q, c.nombre)) : todas;
}

export const BUSCAR_CUENTA = definir({
  nombre: "buscar_cuenta",
  titulo: "Buscar una cuenta",
  descripcion:
    "Busca entre las cuentas (clientes, prospectos y aliados) que esta persona ve en Nexus, por parte del nombre. Devuelve hasta 20, ordenadas por nombre: su id, el nombre, el tipo (cartera, prospecto o aliado) y sus proyectos. Las demás herramientas piden ese id.",
  entrada: z.object({
    texto: z.string().trim().max(80).optional().describe("Parte del nombre, por ejemplo «cemaco». Sin texto, todas, de a 20."),
    saltar: z.number().int().min(0).max(5000).optional().describe("Cuántas saltar, para ver las siguientes (0, 20, 40…)."),
  }),
  async leer(ctx, e) {
    const halladas = await cuentasQueVe(ctx, e.texto);
    const saltar = e.saltar ?? 0;
    const primeras = halladas.slice(saltar, saltar + TOPE_DE_CUENTAS);
    const proyectos = primeras.length
      ? await prisma.project.findMany({
          where: proyectoNavegableWhere({ clientId: { in: primeras.map((c) => c.id) } }),
          select: { clientId: true, name: true },
          orderBy: { createdAt: "desc" },
        })
      : [];
    return {
      ok: true,
      datos: {
        cuentas: primeras.map((c) => ({
          id: c.id,
          nombre: c.nombre,
          tipo: TIPO[c.kind] ?? c.kind.toLowerCase(),
          proyectos: proyectos.filter((p) => p.clientId === c.id).map((p) => p.name),
        })),
        total: halladas.length,
        ...(halladas.length > saltar + TOPE_DE_CUENTAS ? { hayMas: true, siguienteSaltar: saltar + TOPE_DE_CUENTAS } : { hayMas: false }),
      },
    };
  },
});

export const MEMORIA_DE_LA_CUENTA = definir({
  nombre: "memoria_de_la_cuenta",
  leeLaMemoria: true,
  titulo: "Lo que Nexus sabe de una cuenta",
  descripcion:
    "Lo que Nexus ya sabe de una cuenta, con más detalle que un resumen: la ficha (lo confirmado y lo propuesto), las personas, los procesos, la historia de sus proyectos, lo fuera de alcance, lo aprendido en la preventa y lo que dejaron las reuniones. Con un proyecto, lo de ese proyecto: lo que dejó cada reunión, los compromisos abiertos, las desviaciones del cronograma y los resultados. También lista los proyectos con su id.",
  entrada: z.object({
    cuenta: idDeCuenta,
    proyecto: z.string().trim().min(1).max(60).optional().describe("El id de un proyecto de esa cuenta (sale de la lista de proyectos de esta misma herramienta)."),
  }),
  async leer(ctx, e) {
    const c = await laCuenta(ctx, e.cuenta);
    if (!c) return noExiste();
    const proyectos = await prisma.project.findMany({
      where: proyectoNavegableWhere({ clientId: c.id }),
      select: { id: true, name: true, status: true },
      orderBy: { createdAt: "desc" },
      take: 12,
    });
    let proyecto: { id: string; nombre: string } | null = null;
    let texto: string;
    if (e.proyecto) {
      // Un proyecto de otra cuenta no existe para esta.
      const p = await prisma.project.findFirst({ where: { id: e.proyecto, clientId: c.id }, select: { id: true, name: true } });
      if (!p) return noExiste();
      proyecto = { id: p.id, nombre: p.name };
      texto = (await memoriaDelProyecto(p.id, { lector: "conector" })).texto;
    } else {
      // Lo de la preventa (lo aprendido y lo que anotó el equipo en ella), solo con su permiso: como la herramienta «preventa».
      const sinPreventa = !(await can(ctx.persona, "preventa", "read"));
      texto = (await memoriaDeLaCuenta(c.id, { lector: "conector", ...(sinPreventa ? { sinPartes: ["preventa", "equipo"] } : {}) })).texto;
    }
    return {
      ok: true,
      datos: {
        cuenta: c,
        ...(proyecto ? { proyecto } : {}),
        proyectos: proyectos.map((p) => ({ id: p.id, nombre: p.name, estado: p.status ? String(p.status) : null })),
        memoria: texto || "Nexus todavía no sabe nada de esto más allá del nombre.",
      },
    };
  },
});

/** Un día como lo dice Claude (en Costa Rica), que exista: «2026-02-30» no corta en silencio el 2 de marzo. */
const diaIso = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Un día como 2026-11-30.")
  .refine((d) => !Number.isNaN(Date.parse(`${d}T00:00:00Z`)) && new Date(`${d}T00:00:00Z`).toISOString().slice(0, 10) === d, "Ese día no existe. Un día como 2026-11-30.");

const SALAS = ["con el cliente", "puertas adentro"] as const;

export const REUNIONES = definir({
  nombre: "reuniones",
  titulo: "Las reuniones de una cuenta",
  descripcion:
    "Las reuniones con una cuenta que ya ocurrieron, de la más nueva a la más vieja, de a 20: su id, título, día (en Costa Rica), de qué proyecto son («de la cuenta» si de ninguno; «(cerrado)» si el proyecto ya terminó), de qué trató en una línea (de sus notas o su minuta, si las tiene), si fue con el cliente o puertas adentro, quiénes estaban (de Smarteam, del cliente y otros), qué texto dejó (transcripción, solo notas o nada) y si tiene minuta. También lista los proyectos de la cuenta con su id. Se filtra por proyecto, por sala y por días (desde y hasta); sin filtros, todas. Con el id se lee una con leer_reunion. " +
    ANTES_DE_LLENARLA,
  entrada: z.object({
    cuenta: idDeCuenta,
    proyecto: z.string().trim().min(1).max(60).optional().describe("Solo las de ese proyecto: su id, de «proyectos» en esta misma respuesta."),
    sala: z.enum(SALAS).optional().describe("Solo las que fueron con el cliente, o solo las de puertas adentro (sin nadie de afuera)."),
    desde: diaIso.optional().describe("Desde ese día, incluido (en Costa Rica), por ejemplo 2026-11-01."),
    hasta: diaIso.optional().describe("Hasta ese día, incluido (en Costa Rica)."),
    saltar: z.number().int().min(0).max(1000).optional().describe("Cuántas reuniones saltar desde la más nueva, para ver las anteriores (0, 20, 40…)."),
  }),
  async leer(ctx, e) {
    const c = await laCuenta(ctx, e.cuenta);
    if (!c) return noExiste();
    if (e.desde && e.hasta && e.desde > e.hasta) return { ok: false, texto: "El día de «desde» va antes que el de «hasta»." };
    const saltar = e.saltar ?? 0;
    const ahora = ctx.ahora;
    // ⛔ De qué proyecto es cada reunión, por el chokepoint (la membresía de cada proyecto de ESTA cuenta). Un proyecto de
    // otra cuenta no existe para esta.
    const { proyectos, porReunion } = await proyectosDeLasReunionesDe(c.id);
    if (e.proyecto && !proyectos.some((p) => p.id === e.proyecto)) return noExiste();
    const nombreDe = new Map(proyectos.map((p) => [p.id, p.cerrado ? `${p.nombre} (cerrado)` : p.nombre]));
    const delProyecto = e.proyecto ? [...porReunion].filter(([, ids]) => ids.includes(e.proyecto!)).map(([id]) => id) : null;
    // ⛔ Por la regla única de pertenencia: solo las reuniones de esta cuenta, que ya ocurrieron y no son una cancelada sin
    // texto (los mismos cortes que el chokepoint, getClientSessions). Los filtros solo achican ese conjunto.
    const where = {
      AND: [
        deLaCuenta(c.id, ahora),
        ...(e.desde ? [{ date: { gte: inicioDelDia(e.desde) } }] : []),
        ...(e.hasta ? [{ date: { lt: finDelDia(e.hasta) } }] : []),
        ...(delProyecto ? [{ id: { in: delProyecto } }] : []),
      ],
    };
    // El id desempata: dos reuniones a la misma hora no se repiten ni se pierden al pasar de página.
    const orden = [{ date: "desc" as const }, { id: "desc" as const }];
    const ligera = { id: true, participants: true, organizerEmail: true } as const;
    // La sala, con la misma regla que la tarjeta y «Para ti»; por eso se filtra aquí y no en la consulta.
    const dominios = await dominiosDeLaCasa();
    const salaDe = (f: { participants: string[]; organizerEmail: string | null }) =>
      esReunionDePuertasAdentro({ participants: f.participants, organizerEmail: f.organizerEmail }, dominios) ? SALAS[1] : SALAS[0];
    // Sin sala, la base pagina (y cuenta); con sala, se leen todas (ligeras: id y correos) y se filtra antes de cortar.
    let total: number;
    let pagina: { id: string; participants: string[]; organizerEmail: string | null }[];
    if (e.sala) {
      const filtradas = (await prisma.firefliesSession.findMany({ where, orderBy: orden, select: ligera })).filter((f) => salaDe(f) === e.sala);
      total = filtradas.length;
      pagina = filtradas.slice(saltar, saltar + TOPE_DE_REUNIONES);
    } else {
      [total, pagina] = await Promise.all([
        prisma.firefliesSession.count({ where }),
        prisma.firefliesSession.findMany({ where, orderBy: orden, select: ligera, skip: saltar, take: TOPE_DE_REUNIONES }),
      ]);
    }
    const ids = pagina.map((f) => f.id);
    const [detalles, clases, quien] = await Promise.all([
      ids.length
        ? prisma.firefliesSession.findMany({
            where: { id: { in: ids } },
            select: { id: true, title: true, date: true, summary: true, minute: { select: { status: true, summary: true } } },
          })
        : Promise.resolve([]),
      // Qué texto dejó cada una, con la regla única y sin traer los textos (los ids ya salieron de la pertenencia).
      clasesDeTextoDeLasReuniones(ids),
      quienEstuvoEnLasReunionesDe(c.id, ids),
    ]);
    const detalle = new Map(detalles.map((d) => [d.id, d]));
    return {
      ok: true,
      datos: {
        cuenta: c,
        proyectos,
        total,
        reuniones: pagina.flatMap((f) => {
          const d = detalle.get(f.id);
          if (!d) return [];
          const trato = deQueTrato({ titulo: d.title, summary: d.summary, minuta: d.minute?.summary });
          const q = quien.get(f.id);
          return [
            {
              id: f.id,
              titulo: d.title,
              dia: dia(d.date),
              proyecto: nombresDeProyectos((porReunion.get(f.id) ?? []).map((id) => nombreDe.get(id) ?? "")) ?? "de la cuenta",
              ...(trato ? { deQueTrato: trato } : {}),
              sala: salaDe(f),
              asistentes: q ? asistentesParaClaude(q) : { resumen: `${f.participants.length} invitados`, otros: f.participants.slice(0, 12) },
              texto: TEXTO[clases.get(f.id) ?? "nada"],
              minuta: d.minute ? (d.minute.status === "DRAFT" ? "en borrador" : "revisada") : "sin minuta",
            },
          ];
        }),
        ...(total > saltar + TOPE_DE_REUNIONES ? { hayMas: true, siguienteSaltar: saltar + TOPE_DE_REUNIONES } : { hayMas: false }),
      },
    };
  },
});

export const LEER_REUNION = definir({
  nombre: "leer_reunion",
  titulo: "Leer una reunión",
  descripcion:
    "Lee una reunión de una cuenta por su id: en la parte 1, sus notas o su minuta, quiénes estaban y el comienzo de la transcripción; en las siguientes, el resto de la transcripción, de a unos 20.000 caracteres. Dice cuántas partes tiene. Cada parte pesa mucho: para saber qué se acordó o de qué se habló, usa antes notas_de_reuniones (varias reuniones en una llamada), y para encontrar algo dicho, buscar_en_reuniones. Lee la transcripción cuando necesites lo dicho tal cual.",
  entrada: z.object({
    cuenta: idDeCuenta,
    reunion: z.string().trim().min(1).max(200).describe("El id de la reunión, tal como lo da la herramienta reuniones."),
    parte: z.number().int().min(1).max(100).optional().describe("Qué parte de la transcripción leer (1 si no se dice)."),
  }),
  async leer(ctx, e) {
    const c = await laCuenta(ctx, e.cuenta);
    if (!c) return noExiste();
    const ahora = ctx.ahora;
    // ⛔ Por la regla única: una reunión de otra cuenta, futura o cancelada sin texto no existe para esta.
    const f = await prisma.firefliesSession.findFirst({
      where: { id: e.reunion, ...deLaCuenta(c.id, ahora) },
      select: {
        id: true,
        title: true,
        date: true,
        participants: true,
        organizerEmail: true,
        summary: true,
        transcript: true,
        minute: { select: { summary: true, decisions: true, agreements: true, risks: true, status: true } },
      },
    });
    if (!f) return noExiste();
    const texto = (f.transcript ?? "").trim();
    const partes = Math.max(1, Math.ceil(texto.length / TAMANO_DE_PARTE));
    const parte = e.parte ?? 1;
    if (parte > partes) return { ok: false, texto: `Esa reunión tiene ${partes} ${partes === 1 ? "parte" : "partes"}.` };
    // Quién es quién, con la misma regla que `reuniones` (en la parte 1; las siguientes solo traen transcripción).
    const [dominios, quien] = await Promise.all([dominiosDeLaCasa(), parte === 1 ? quienEstuvoEnLasReunionesDe(c.id, [f.id]) : Promise.resolve(null)]);
    const q = quien?.get(f.id);
    return {
      ok: true,
      datos: {
        cuenta: c,
        reunion: {
          id: f.id,
          titulo: f.title,
          dia: dia(f.date),
          sala: esReunionDePuertasAdentro({ participants: f.participants, organizerEmail: f.organizerEmail }, dominios) ? "puertas adentro" : "con el cliente",
          ...(parte === 1 ? { asistentes: q ? asistentesParaClaude(q) : { resumen: `${f.participants.length} invitados`, otros: f.participants.slice(0, 12) } } : {}),
        },
        ...(parte === 1 ? { notas: resumenDeReunion({ title: f.title, summary: f.summary, minuta: f.minute }).texto || null } : {}),
        transcripcion: texto.slice((parte - 1) * TAMANO_DE_PARTE, parte * TAMANO_DE_PARTE) || null,
        parte,
        de: partes,
      },
    };
  },
});

export const BUSCAR_EN_REUNIONES = definir({
  nombre: "buscar_en_reuniones",
  titulo: "Buscar en lo que se dijo en las reuniones",
  descripcion:
    "Busca en lo que se dijo en las reuniones de una cuenta (solo en las transcripciones, no en las notas): palabras sueltas (cada turno tiene que tenerlas todas; si ninguno las tiene, Nexus vuelve a buscar con cualquiera de ellas y lo dice) o \"una frase entre comillas\". Devuelve los turnos que más se parecen: lo que se dijo tal cual, quién lo dijo, en qué reunión (su id) y qué día. Úsala antes de leer transcripciones enteras. Busca con pocas palabras clave (2 o 3), no con una pregunta.",
  entrada: z.object({
    cuenta: idDeCuenta,
    buscar: z.string().trim().min(3, "Busca algo de al menos 3 letras.").max(200).describe("Las palabras o la frase entre comillas."),
    cuantos: z.number().int().min(1).max(TOPE_DE_LA_BUSQUEDA).optional().describe("Cuántos turnos devolver (12 si no se dice, 20 como mucho)."),
  }),
  async leer(ctx, e) {
    const c = await laCuenta(ctx, e.cuenta);
    if (!c) return noExiste();
    // La búsqueda (lib/busqueda) filtra por la misma pertenencia; encima, solo las reuniones que el resto del conector
    // reconoce (una que movieron al futuro y guarda el texto de antes no sale acá si no sale en `reuniones`).
    const deEsta = async (hallados: Awaited<ReturnType<typeof buscarEnReunionesDe>> & object) => {
      if (!hallados.length) return [];
      const ids = [...new Set(hallados.map((h) => h.sessionId))];
      const validas = new Set((await prisma.firefliesSession.findMany({ where: { id: { in: ids }, ...deLaCuenta(c.id, ctx.ahora) }, select: { id: true } })).map((f) => f.id));
      return hallados.filter((h) => validas.has(h.sessionId));
    };
    const cuantos = e.cuantos ?? 12;
    const hallados = await buscarEnReunionesDe(c.id, consultaParaBuscar(e.buscar), cuantos);
    if (hallados === null) return { ok: false, texto: "La búsqueda en las reuniones todavía no está disponible." };
    let turnos = await deEsta(hallados);
    // Ningún turno con todas las palabras: un segundo intento con cualquiera de ellas, dicho como tal.
    let conAlguna = false;
    const alternativa = turnos.length ? null : conCualquieraDeLasPalabras(e.buscar);
    if (alternativa) {
      turnos = await deEsta((await buscarEnReunionesDe(c.id, alternativa, cuantos)) ?? []);
      conAlguna = turnos.length > 0;
    }
    return {
      ok: true,
      datos: {
        cuenta: c,
        buscado: e.buscar,
        turnos: turnos.map((h) => ({ reunion: h.sessionId, titulo: h.titulo, dia: dia(new Date(h.fecha)), quien: h.hablante, dijo: h.texto })),
        ...(conAlguna ? { nota: "Ningún turno tenía todas las palabras: estos tienen alguna de ellas. Revisa que de verdad hablen de lo buscado." } : {}),
        ...(turnos.length
          ? {}
          : {
              nota: "No hay nada con eso en lo que se dijo en las reuniones de esta cuenta. Solo se busca en las transcripciones: prueba con otra palabra o un sinónimo, o lee lo que dejaron las reuniones con notas_de_reuniones.",
            }),
      },
    };
  },
});

/** Una reunión de la cuenta, por la regla única; null si no es de ella, no ocurrió o se canceló sin texto. */
async function laReunion(clientId: string, reunionId: string, ahora: Date) {
  return prisma.firefliesSession.findFirst({
    where: { id: reunionId, ...deLaCuenta(clientId, ahora) },
    select: {
      id: true,
      title: true,
      date: true,
      participants: true,
      organizerEmail: true,
      summary: true,
      transcript: true,
      minute: { select: { summary: true, decisions: true, agreements: true, risks: true, status: true } },
    },
  });
}

export const VERIFICAR_CITA = definir({
  nombre: "verificar_cita",
  titulo: "Verificar una cita",
  descripcion:
    "Dice si una frase está en lo que se dijo en una reunión de la cuenta, palabra por palabra (tolera los «eh» y una frase que la transcripción partió en dos turnos), con la misma vara que usa Nexus. Si está, devuelve quién la dijo y el texto tal como quedó en la transcripción. Úsala antes de citar a alguien.",
  entrada: z.object({
    cuenta: idDeCuenta,
    reunion: z.string().trim().min(1).max(200).describe("El id de la reunión."),
    cita: z.string().trim().min(8, "La cita es muy corta para verificarla.").max(2_000).describe("La frase, como la vas a citar."),
  }),
  async leer(ctx, e) {
    const c = await laCuenta(ctx, e.cuenta);
    if (!c) return noExiste();
    const f = await laReunion(c.id, e.reunion, ctx.ahora);
    if (!f) return noExiste();
    const turnos = f.transcript?.trim() ? comprimirConversacion(f.transcript, Number.MAX_SAFE_INTEGER).turnos : [];
    const notas = resumenDeReunion({ title: f.title, summary: f.summary, minuta: f.minute }).texto;
    const ubicada = turnos.length
      ? ubicarLaCita(e.cita, { clave: "R", tipo: "reunion", titulo: f.title, fecha: dia(f.date), turnos: turnos.map((t) => ({ hablante: t.hablante, deQuien: null, texto: t.texto })) })
      : null;
    // Sin transcripción (o sin la cita en ella), en las notas de la reunión: ahí no hay quién la dijo.
    const enLasNotas = !ubicada && notas ? ubicarLaCita(e.cita, { clave: "N", tipo: "tarjetas", titulo: f.title, fecha: dia(f.date), texto: notas }) : null;
    return {
      ok: true,
      datos: {
        cuenta: c,
        reunion: { id: f.id, titulo: f.title, dia: dia(f.date) },
        esta: !!(ubicada || enLasNotas),
        ...(ubicada ? { donde: "transcripción", quien: ubicada.hablante, textoEnLaReunion: ubicada.texto } : {}),
        ...(enLasNotas ? { donde: "notas de la reunión", textoEnLaReunion: enLasNotas.texto } : {}),
        ...(!turnos.length ? { nota: "Esta reunión no tiene transcripción: se buscó solo en sus notas." } : {}),
      },
    };
  },
});


/** Cuántas reuniones lee `notas_de_reuniones` por llamada. */
export const TOPE_DE_NOTAS = 10;
/** Cuántas recientes mira para encontrar las que tienen notas (las sin notas se saltan). */
const RECIENTES_PARA_NOTAS = 40;

export const NOTAS_DE_REUNIONES = definir({
  nombre: "notas_de_reuniones",
  titulo: "Lo que dejaron varias reuniones",
  descripcion:
    "Las notas de varias reuniones de una cuenta en UNA llamada, sin la transcripción: la minuta (decisiones, acuerdos, riesgos), los compromisos y el resumen de cada una, hasta unos 4.000 caracteres por reunión, con su id, título, día, proyecto y si fue con el cliente. Por defecto, las 5 más recientes que tienen notas; o las que pidas por id (hasta 10), o filtradas por proyecto y días. Es lo primero para preparar una reunión, hacer el seguimiento de lo acordado o resumir cómo va una cuenta: pesa mucho menos que leer transcripciones. Para lo dicho tal cual, leer_reunion o buscar_en_reuniones.",
  entrada: z.object({
    cuenta: idDeCuenta,
    reuniones: z.array(z.string().trim().min(1).max(200)).min(1).max(TOPE_DE_NOTAS).optional().describe("Los ids de las reuniones (de la herramienta reuniones). Sin ellos, las más recientes que tienen notas."),
    proyecto: z.string().trim().min(1).max(60).optional().describe("Solo las de ese proyecto: su id (de reuniones o de estado_del_proyecto)."),
    desde: diaIso.optional().describe("Desde ese día, incluido (en Costa Rica), por ejemplo 2026-11-01."),
    hasta: diaIso.optional().describe("Hasta ese día, incluido (en Costa Rica)."),
    cuantas: z.number().int().min(1).max(TOPE_DE_NOTAS).optional().describe("Cuántas, sin ids (5 si no se dice, 10 como mucho)."),
  }),
  async leer(ctx, e) {
    const c = await laCuenta(ctx, e.cuenta);
    if (!c) return noExiste();
    if (e.desde && e.hasta && e.desde > e.hasta) return { ok: false, texto: "El día de «desde» va antes que el de «hasta»." };
    // ⛔ De qué proyecto es cada reunión, por el chokepoint; un proyecto de otra cuenta no existe para esta.
    const { proyectos, porReunion } = await proyectosDeLasReunionesDe(c.id);
    if (e.proyecto && !proyectos.some((p) => p.id === e.proyecto)) return noExiste();
    const nombreDe = new Map(proyectos.map((p) => [p.id, p.cerrado ? `${p.nombre} (cerrado)` : p.nombre]));
    const pedidas = e.reuniones ? [...new Set(e.reuniones)] : null;
    const delProyecto = e.proyecto ? [...porReunion].filter(([, ids]) => ids.includes(e.proyecto!)).map(([id]) => id) : null;
    // ⛔ Por la regla única: solo las de esta cuenta, que ya ocurrieron y no son una cancelada sin texto.
    const filas = await prisma.firefliesSession.findMany({
      where: {
        AND: [
          deLaCuenta(c.id, ctx.ahora),
          ...(pedidas ? [{ id: { in: pedidas } }] : []),
          ...(e.desde ? [{ date: { gte: inicioDelDia(e.desde) } }] : []),
          ...(e.hasta ? [{ date: { lt: finDelDia(e.hasta) } }] : []),
          ...(delProyecto ? [{ id: { in: delProyecto } }] : []),
        ],
      },
      orderBy: [{ date: "desc" }, { id: "desc" }],
      take: pedidas ? TOPE_DE_NOTAS : RECIENTES_PARA_NOTAS,
      select: {
        id: true,
        title: true,
        date: true,
        participants: true,
        organizerEmail: true,
        summary: true,
        minute: { select: { summary: true, decisions: true, agreements: true, risks: true, status: true } },
      },
    });
    const dominios = await dominiosDeLaCasa();
    const conNotas: Record<string, unknown>[] = [];
    const sinNotas: { id: string; titulo: string; dia: string | null }[] = [];
    const cuantas = pedidas ? TOPE_DE_NOTAS : (e.cuantas ?? 5);
    for (const f of filas) {
      if (conNotas.length >= cuantas) break;
      const contenido = resumenDeReunion({ title: f.title, summary: f.summary, minuta: f.minute });
      const base = { id: f.id, titulo: f.title, dia: dia(f.date) };
      if (!contenido.texto.trim()) {
        // Sin ids, las que no tienen notas se saltan; pedidas, se dicen.
        if (pedidas) sinNotas.push(base);
        continue;
      }
      const { notas, recortada } = notasConTope(contenido);
      conNotas.push({
        ...base,
        proyecto: nombresDeProyectos((porReunion.get(f.id) ?? []).map((id) => nombreDe.get(id) ?? "")) ?? "de la cuenta",
        sala: esReunionDePuertasAdentro({ participants: f.participants, organizerEmail: f.organizerEmail }, dominios) ? SALAS[1] : SALAS[0],
        notas,
        ...(recortada ? { recortada: "El resto de sus notas, con leer_reunion." } : {}),
      });
    }
    // ⛔ Una pedida que no es de esta cuenta (o no existe, o no ocurrió) se nombra solo por el id que mandó Claude. Una
    // que SÍ es de la cuenta pero quedó fuera del proyecto o de los días pedidos se dice aparte: no es ajena.
    const halladas = new Set(filas.map((f) => f.id));
    const noHalladas = pedidas ? pedidas.filter((id) => !halladas.has(id)) : [];
    const conFiltro = !!(e.proyecto || e.desde || e.hasta);
    const deEstaCuenta = noHalladas.length && conFiltro
      ? new Set((await prisma.firefliesSession.findMany({ where: { AND: [deLaCuenta(c.id, ctx.ahora), { id: { in: noHalladas } }] }, select: { id: true } })).map((f) => f.id))
      : new Set<string>();
    const fueraDelFiltro = noHalladas.filter((id) => deEstaCuenta.has(id));
    const fuera = noHalladas.filter((id) => !deEstaCuenta.has(id));
    return {
      ok: true,
      datos: {
        cuenta: c,
        reuniones: conNotas,
        ...(sinNotas.length ? { sinNotas, notaSinNotas: "Estas no tienen notas ni minuta: si tienen transcripción, léela con leer_reunion." } : {}),
        ...(fueraDelFiltro.length ? { fueraDelFiltro, notaFueraDelFiltro: "Esas son de esta cuenta, pero no del proyecto o de los días que pediste." } : {}),
        ...(fuera.length ? { noSonDeEstaCuenta: fuera, notaFuera: "Esos ids no son reuniones de esta cuenta que ya ocurrieron." } : {}),
        ...(!conNotas.length && !sinNotas.length && !fuera.length && !fueraDelFiltro.length ? { nota: "No hay reuniones con notas que calcen con eso." } : {}),
      },
    };
  },
});

/** Una reunión, en pocas palabras. */
export interface ReunionBreve {
  id: string;
  titulo: string;
  dia: string | null;
}

/**
 * La última reunión de la cuenta y la de cada proyecto (los de `proyectosDeLasReunionesDe`, el chokepoint), de las que ya
 * ocurrieron y por la regla única de pertenencia. La usa `estado_del_proyecto` (./proyecto-server.ts): las lecturas de
 * reuniones del conector viven en este archivo (el censo de lib/sessions/ocurridas.test.ts).
 */
export async function ultimasReuniones(clientId: string, ahora: Date): Promise<{
  deLaCuenta: ReunionBreve | null;
  porProyecto: Map<string, ReunionBreve>;
  /** Los proyectos del riel de la cuenta (activos y cerrados), los mismos ids que muestran `reuniones` y las notas. */
  proyectos: { id: string; nombre: string; cerrado?: true }[];
}> {
  const [{ proyectos, porReunion }, filas] = await Promise.all([
    proyectosDeLasReunionesDe(clientId),
    prisma.firefliesSession.findMany({ where: deLaCuenta(clientId, ahora), orderBy: [{ date: "desc" }, { id: "desc" }], take: 300, select: { id: true, title: true, date: true } }),
  ]);
  const porProyecto = new Map<string, ReunionBreve>();
  const anotar = (lista: readonly { id: string; title: string; date: Date }[]) => {
    for (const f of lista) for (const p of porReunion.get(f.id) ?? []) if (!porProyecto.has(p)) porProyecto.set(p, { id: f.id, titulo: f.title, dia: dia(f.date) });
  };
  anotar(filas);
  // Un proyecto cuyas reuniones son todas más viejas que esas 300 (uno cerrado de una cuenta con muchas): su última se
  // busca entre las suyas, con la misma regla de pertenencia. Sin esto, Claude decía que no tenía reuniones.
  const faltan = new Set(proyectos.filter((p) => !porProyecto.has(p.id)).map((p) => p.id));
  if (faltan.size) {
    const leidas = new Set(filas.map((f) => f.id));
    const suyas = [...porReunion].filter(([id, ps]) => !leidas.has(id) && ps.some((p) => faltan.has(p))).map(([id]) => id);
    if (suyas.length) {
      anotar(await prisma.firefliesSession.findMany({ where: { AND: [deLaCuenta(clientId, ahora), { id: { in: suyas } }] }, orderBy: [{ date: "desc" }, { id: "desc" }], select: { id: true, title: true, date: true } }));
    }
  }
  const u = filas[0];
  return { deLaCuenta: u ? { id: u.id, titulo: u.title, dia: dia(u.date) } : null, porProyecto, proyectos };
}
