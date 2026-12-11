/**
 * lib/sessions/quien-estuvo-server.ts — lee «Quién estuvo» de una reunión (la ficha, 2026-11-27) o de una página de
 * reuniones de una cuenta (el conector de Claude, 2026-12-10), con la misma recolección. SERVIDOR.
 *
 * La regla vive pura en lib/sessions/quien-estuvo.ts. Esto solo junta los datos: los invitados de
 * `ParticipanteDeReunion`, los nombres del equipo, los contactos de HubSpot y los dominios del DUEÑO de la reunión
 * (`duenoDeLaSesion`, el chokepoint: nunca los de otro cliente). Quien llama ya comprobó que quien mira puede ver la
 * reunión. Sin el SQL de la columna `plataforma` o de los invitados, sigue con lo que haya (los participantes).
 */
import "server-only";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { esquemaDesactualizado, modeloDisponible } from "@/lib/db/esquema";
import { DOMINIO_PROPIO } from "./dominio-propio";
import { buildInternalDomainsSet } from "./categorize";
import { duenoDeLaSesion, whereBelongsToClient } from "./project-sources";
import { armarQuienEstuvo, type FilaDeQuienEstuvo, type QuienEstuvo } from "./quien-estuvo";
import type { Plataforma } from "@/lib/google/plataforma-del-evento";
import { resumenDeLaReunionDeHubspot } from "@/lib/comunicaciones/lectura-server";

/**
 * El resumen del notetaker de HubSpot de una reunión de Zoom o Teams (U7: `ComunicacionDeHubspot` de tipo «reunion»),
 * ligado por el evento del calendario (el de la instancia o el de su serie) y SOLO si es del mismo dueño: una
 * comunicación de otro cliente nunca llega a esta reunión (invariante 1). Medido el 27 nov: 9 de 47 reuniones nuevas
 * en 30 días lo tienen. null = no hay.
 */
export async function resumenDeHubspotDe(o: { googleEventId: string | null; duenoId: string | null; fecha: Date }): Promise<{ texto: string; ocurrioAt: string } | null> {
  if (!o.googleEventId || !o.duenoId) return null;
  const c = await resumenDeLaReunionDeHubspot({ clientId: o.duenoId, googleEventId: o.googleEventId, fecha: o.fecha });
  return c ? { texto: c.texto, ocurrioAt: c.ocurrioAt.toISOString() } : null;
}

/** Lo que hace falta de una reunión para decir quién estuvo, con la cuenta cuyos contactos y dominios se usan. */
interface ReunionParaQuienEstuvo {
  id: string;
  participants: string[];
  organizerEmail: string | null;
  plataforma: string | null;
  estadoDeConferencia: Parameters<typeof armarQuienEstuvo>[0]["estadoDeConferencia"];
  /** La cuenta de la reunión: sus contactos de HubSpot y sus dominios dicen quién es del cliente. null = sin dueño. */
  cuenta: string | null;
}

const correosDe = (lista: readonly (string | null | undefined)[]) =>
  [...new Set(lista.map((c) => (c ?? "").trim().toLowerCase()).filter((c) => c.includes("@")))];

/**
 * La recolección de UNA sola vez para varias reuniones: los invitados, los nombres del equipo, los contactos de HubSpot y
 * los dominios de la cuenta de CADA reunión. Es la única: la ficha (una reunión) y el conector (una página) pasan por aquí,
 * así que no pueden decir distinto quién es del cliente en la misma reunión. A cada reunión le llegan solo los contactos
 * de SU cuenta y de SUS correos: con los de toda la página, una reunión sin dominio registrado diría «nadie del cliente»
 * por contactos que no son suyos (revisión del 10 dic).
 */
async function armarParaLasReuniones(sesiones: readonly ReunionParaQuienEstuvo[]): Promise<Map<string, QuienEstuvo>> {
  const out = new Map<string, QuienEstuvo>();
  if (!sesiones.length) return out;
  const ids = sesiones.map((s) => s.id);
  const filas = modeloDisponible(prisma.participanteDeReunion)
    ? await prisma.participanteDeReunion
        .findMany({ where: { sessionId: { in: ids } }, select: { sessionId: true, correo: true, esDelEquipo: true, respuesta: true, entro: true, minutos: true, nombre: true } })
        .catch((e) => {
          if (esquemaDesactualizado(e)) return [];
          throw e;
        })
    : [];
  const filasDe = new Map<string, FilaDeQuienEstuvo[]>();
  for (const { sessionId, ...f } of filas) filasDe.set(sessionId, [...(filasDe.get(sessionId) ?? []), f]);
  const correosDeLaReunion = new Map(
    sesiones.map((s) => [s.id, correosDe([...(filasDe.get(s.id) ?? []).map((f) => f.correo), ...s.participants, s.organizerEmail])]),
  );
  const correos = [...new Set([...correosDeLaReunion.values()].flat())];
  const cuentas = [...new Set(sesiones.map((s) => s.cuenta).filter((c): c is string => !!c))];

  const [miembros, contactos, categorias, clientes] = await Promise.all([
    correos.length ? prisma.teamMember.findMany({ where: { email: { in: correos, mode: "insensitive" } }, select: { email: true, name: true } }) : Promise.resolve([]),
    cuentas.length && correos.length && modeloDisponible(prisma.contactoDeHubspot)
      ? prisma.contactoDeHubspot
          .findMany({ where: { clientId: { in: cuentas }, email: { in: correos } }, orderBy: { vigente: "desc" }, select: { clientId: true, email: true, nombre: true, cargo: true } })
          .catch((e) => {
            // Sin la tabla de contactos (SQL atrasado), la gente del cliente sale por su dominio. Otro error, se ve.
            if (esquemaDesactualizado(e)) return [];
            throw e;
          })
      : Promise.resolve([]),
    prisma.sessionCategory.findMany({ select: { domains: true, kind: true } }),
    cuentas.length ? prisma.client.findMany({ where: { id: { in: cuentas } }, select: { id: true, emailDomains: true } }) : Promise.resolve([]),
  ]);
  const dominiosDelEquipo = buildInternalDomainsSet(categorias);
  if (dominiosDelEquipo.size === 0) dominiosDelEquipo.add(DOMINIO_PROPIO);
  const equipo = new Map(miembros.map((m) => [m.email.toLowerCase(), m.name]));
  // Contactos por cuenta: el primero de cada correo (los vigentes van primero).
  const contactosDe = new Map<string, Map<string, { nombre: string; cargo: string | null }>>();
  for (const c of contactos) {
    if (!c.email) continue;
    const deLaCuenta = contactosDe.get(c.clientId) ?? new Map<string, { nombre: string; cargo: string | null }>();
    if (!deLaCuenta.has(c.email.toLowerCase())) deLaCuenta.set(c.email.toLowerCase(), { nombre: c.nombre, cargo: c.cargo });
    contactosDe.set(c.clientId, deLaCuenta);
  }
  const dominiosDe = new Map(clientes.map((c) => [c.id, new Set(c.emailDomains.map((d) => d.trim().toLowerCase()).filter(Boolean))]));

  for (const s of sesiones) {
    const propios = new Set(correosDeLaReunion.get(s.id) ?? []);
    const deSuCuenta = s.cuenta ? contactosDe.get(s.cuenta) : undefined;
    out.set(
      s.id,
      armarQuienEstuvo({
        filas: filasDe.get(s.id) ?? [],
        participantes: s.participants,
        organizador: s.organizerEmail,
        plataforma: (s.plataforma as Plataforma | null) ?? null,
        estadoDeConferencia: s.estadoDeConferencia,
        equipo,
        contactos: new Map([...(deSuCuenta ?? new Map())].filter(([correo]) => propios.has(correo))),
        dominiosDelEquipo,
        dominiosDelCliente: (s.cuenta && dominiosDe.get(s.cuenta)) || new Set<string>(),
      }),
    );
  }
  return out;
}

/** Las reuniones con lo que pide «Quién estuvo»; sin el SQL de la columna `plataforma` (2026-11-27), son de Meet. */
async function leerLasReuniones(where: Prisma.FirefliesSessionWhereInput) {
  return prisma.firefliesSession
    .findMany({ where, select: { id: true, participants: true, organizerEmail: true, resolvedClientId: true, manualClientId: true, plataforma: true, estadoDeConferencia: true } })
    .catch(async (e) => {
      if (!esquemaDesactualizado(e)) throw e;
      const s = await prisma.firefliesSession.findMany({
        where,
        select: { id: true, participants: true, organizerEmail: true, resolvedClientId: true, manualClientId: true, estadoDeConferencia: true },
      });
      return s.map((x) => ({ ...x, plataforma: null }));
    });
}

export async function quienEstuvoEn(sessionId: string): Promise<QuienEstuvo | null> {
  const [sesion] = await leerLasReuniones({ id: sessionId });
  if (!sesion) return null;
  // Los contactos y los dominios del DUEÑO de la reunión (el chokepoint), nunca los de otro cliente.
  const lote = await armarParaLasReuniones([{ ...sesion, cuenta: duenoDeLaSesion(sesion) }]);
  return lote.get(sessionId) ?? null;
}

/**
 * «Quién estuvo» en VARIAS reuniones de UNA cuenta a la vez (el conector de Claude, herramienta «reuniones», 2026-12-10).
 * La misma recolección y la misma regla que `quienEstuvoEn`, con los dominios y los contactos de HubSpot de ESA cuenta,
 * nunca los de otra (invariante 1). ⛔ Una reunión que no es de esa cuenta (por la regla única de pertenencia) no sale en
 * el mapa, aunque quien llama la pida: así nadie la clasifica con los contactos de una cuenta que no es la suya. Una
 * reunión asignada a mano a esta cuenta y resuelta a otra se lee con los de ESTA (la que pregunta).
 */
export async function quienEstuvoEnLasReunionesDe(clientId: string, sessionIds: readonly string[]): Promise<Map<string, QuienEstuvo>> {
  const ids = [...new Set(sessionIds)];
  if (!ids.length) return new Map();
  const sesiones = await leerLasReuniones({ AND: [{ id: { in: ids } }, whereBelongsToClient(clientId)] });
  return armarParaLasReuniones(sesiones.map((s) => ({ ...s, cuenta: clientId })));
}
