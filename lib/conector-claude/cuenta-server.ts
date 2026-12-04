/**
 * lib/conector-claude/cuenta-server.ts — las tareas, la preventa, los negocios y las personas de una cuenta, para el
 * Claude de una persona (fase 1 del conector, docs/plan-conector-claude.md › 2.4). SERVER-ONLY.
 *
 * Reusan las lecturas que ya existen para el chat «Nexus» y el registro de operaciones (reciben a la persona y la
 * cuenta), con la cuenta verificada antes por `laCuenta`:
 *  - `tareas`: `cuenta.tareas` (lib/operaciones/tareas-server.ts), por la puerta de Tareas.
 *  - `preventa`: la preventa de la empresa (las tarjetas, las sesiones de su guía, lo que sabe el equipo, los casos de
 *    uso elegidos y lo aprendido). ⛔ Solo con el permiso `preventa.read`, como en la pantalla.
 *  - `negocios_y_personas`: `cuenta.negocios` (⛔ el monto, solo con `ventas.read`), `cuenta.personas` y
 *    `comunicaciones.recientes` (lib/nexus-chat/lecturas-server.ts).
 * Nada de acá escribe ni llama a la IA.
 */
import "server-only";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { modeloDisponible } from "@/lib/db/esquema";
import { can } from "@/lib/auth/permissions/engine";
import { LEER_TAREAS_DE_LA_CUENTA } from "@/lib/operaciones/tareas-server";
import { LEER_COMUNICACIONES, LEER_NEGOCIOS, LEER_PERSONAS } from "@/lib/nexus-chat/lecturas-server";
import { unaComunicacion } from "@/lib/comunicaciones/lectura-server";
import { DE_LA_PREVENTA } from "@/lib/exploraciones/marco";
import { leerContenido } from "@/lib/exploraciones/esquemas";
import { destinosDeLaPreventa } from "@/lib/exploraciones/nexus-en-la-preventa";
import { loQueSabeElEquipo } from "@/lib/exploraciones/lo-que-sabes";
import { loAprendidoEnLaPreventa } from "@/lib/exploraciones/para-la-memoria";
import { diaDeCostaRica } from "@/lib/notas/reglas";
import { definir, idDeCuenta, laCuenta, noExiste } from "./base-server";

/** El día en Costa Rica (una preventa editada a las 7 p. m. es de ese día, no del siguiente). */
const iso = (d: Date | null | undefined) => (d ? diaDeCostaRica(d) : null);

export const TAREAS = definir({
  nombre: "tareas",
  titulo: "Las tareas abiertas de una cuenta",
  descripcion:
    "Las tareas abiertas de una cuenta en Tareas de Nexus: número (T-12), título, estado, semana, vencimiento, quién la lleva y de qué lado es (Smarteam o el cliente).",
  entrada: z.object({ cuenta: idDeCuenta }),
  async leer(ctx, e) {
    const c = await laCuenta(ctx, e.cuenta);
    if (!c) return noExiste();
    const tareas = await LEER_TAREAS_DE_LA_CUENTA.leer(ctx, { clientId: c.id });
    return { ok: true, datos: { cuenta: c, tareas, ...(Array.isArray(tareas) && !tareas.length ? { nota: "No hay tareas abiertas de esta cuenta." } : {}) } };
  },
});

export const PREVENTA = definir({
  nombre: "preventa",
  titulo: "La preventa de una cuenta",
  descripcion:
    "La preventa de una cuenta (la exploración de Ventas): lo que tiene cada tarjeta (dolores, negocio, embudo, quién decide…), las sesiones de su guía con su objetivo, lo que anotó el equipo, los casos de uso elegidos para la propuesta y lo aprendido. Solo para quien ve las preventas en Nexus.",
  entrada: z.object({ cuenta: idDeCuenta }),
  async leer(ctx, e) {
    const c = await laCuenta(ctx, e.cuenta);
    if (!c) return noExiste();
    if (!(await can(ctx.persona, "preventa", "read"))) return { ok: false, texto: "Tu usuario no ve las preventas en Nexus." };
    if (!modeloDisponible(prisma.exploracionDeVenta)) return { ok: true, datos: { cuenta: c, preventa: null, nota: "Esta cuenta no tiene preventa." } };
    // La preventa abierta primero; si no, la más reciente (archivada).
    const x = await prisma.exploracionDeVenta.findFirst({
      where: { clientId: c.id, ...DE_LA_PREVENTA },
      orderBy: [{ archivadaEn: { sort: "asc", nulls: "first" } }, { updatedAt: "desc" }],
      select: { id: true, updatedAt: true, archivadaEn: true, contenido: true },
    });
    if (!x) return { ok: true, datos: { cuenta: c, preventa: null, nota: "Esta cuenta no tiene preventa." } };
    const contenido = leerContenido(x.contenido);
    const tarjetas = destinosDeLaPreventa(contenido)
      .filter((d) => d.hoy.length)
      .map((d) => ({ tarjeta: d.rotulo, tiene: d.hoy }));
    const sesiones = contenido.sesiones.map((s) => ({
      titulo: s.titulo ?? null,
      fecha: s.fecha ?? null,
      hecha: !!s.hecha,
      objetivo: s.objetivo ?? null,
      explorar: s.explorar ?? [],
    }));
    const casos = Object.values(contenido.casosDeUso ?? {}).map((k) => {
      const caso = k as unknown as Record<string, unknown>;
      return { titulo: typeof caso.titulo === "string" ? caso.titulo : typeof caso.title === "string" ? caso.title : null, detalle: typeof caso.detalle === "string" ? caso.detalle : null };
    });
    const aprendido = await loAprendidoEnLaPreventa(c.id, { tope: 6_000 });
    return {
      ok: true,
      datos: {
        cuenta: c,
        preventa: { id: x.id, ultimaActividad: iso(x.updatedAt), archivada: !!x.archivadaEn },
        tarjetas,
        guia: sesiones,
        loQueSabeElEquipo: loQueSabeElEquipo(contenido.notas).map((n) => n.texto),
        casosDeUso: casos.filter((k) => k.titulo),
        loAprendido: aprendido?.texto ?? null,
      },
    };
  },
});

export const NEGOCIOS_Y_PERSONAS = definir({
  nombre: "negocios_y_personas",
  titulo: "Negocios, personas y comunicaciones de una cuenta",
  descripcion:
    "Lo de HubSpot de una cuenta: los negocios abiertos (etapa, cierre, siguiente paso; el monto, solo si ves Ventas), las personas (cargo, última reunión), los tickets y los últimos correos, notas y llamadas. Con `comunicacion` (su id), lee una entera.",
  entrada: z.object({
    cuenta: idDeCuenta,
    comunicacion: z.string().trim().min(1).max(60).optional().describe("El id de un correo, nota o llamada de la lista, para leerlo entero."),
  }),
  async leer(ctx, e) {
    const c = await laCuenta(ctx, e.cuenta);
    if (!c) return noExiste();
    if (e.comunicacion) {
      // Una de otra cuenta no existe para esta (la misma lectura que usa el chat, que filtra por la cuenta).
      if (!(await unaComunicacion(c.id, e.comunicacion))) return noExiste();
      const una = await LEER_COMUNICACIONES.leer(ctx, { clientId: c.id, id: e.comunicacion });
      return { ok: true, datos: { cuenta: c, comunicacion: una } };
    }
    const veMontos = await can(ctx.persona, "ventas", "read");
    const conMontos = { ...ctx, extras: { ...ctx.extras, veMontos } };
    const [negocios, personas, comunicaciones] = await Promise.all([
      LEER_NEGOCIOS.leer(conMontos, { clientId: c.id }),
      LEER_PERSONAS.leer(ctx, { clientId: c.id }),
      LEER_COMUNICACIONES.leer(ctx, { clientId: c.id }),
    ]);
    return { ok: true, datos: { cuenta: c, negocios, personasYTickets: personas, comunicaciones, ...(veMontos ? {} : { nota: "Los montos de los negocios solo los ve quien tiene Ventas." }) } };
  },
});
