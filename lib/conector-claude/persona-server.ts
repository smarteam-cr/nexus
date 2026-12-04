/**
 * lib/conector-claude/persona-server.ts — quién pregunta por el conector. SERVER-ONLY.
 *
 * Los mismos filtros que el login (app/auth/callback/route.ts): un correo de Smarteam, un `AppUser` INTERNO con su
 * miembro del equipo y sin desactivar. Más uno propio del conector: la celda `conectorClaude.usar` (apagada para todos
 * menos SUPER_ADMIN; Elías la enciende por persona en Equipo). «Ver como» nunca se aplica: el conector es siempre la
 * persona misma, y se busca por el id del `AppUser` guardado en la conexión, no por el correo.
 *
 * El token de prueba de la base local (./token-de-prueba.ts) busca a su persona por correo (`personaDelConector`).
 */
import "server-only";
import type { AppUser, TeamMember } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { can } from "@/lib/auth/permissions/engine";

/**
 * El final del correo, como el gate del login (app/auth/callback/route.ts › ALLOWED_DOMAIN). Copia propia a propósito,
 * como la del login: esto también es una puerta de entrada, y un cambio pensado para las reuniones o el alta
 * (`DOMINIO_PROPIO`, lib/sessions/dominio-propio.ts) no puede abrirla. No confundir con `DOMINIO_DEL_EQUIPO` del alta.
 */
const CORREO_DEL_EQUIPO = "@smarteamcr.com";

export type PersonaDelConector = { appUser: AppUser; teamMember: TeamMember };

type Fila = AppUser & { teamMember: TeamMember | null };

/** ¿Pasa los filtros del login? (sin la celda del conector). */
function esDelEquipo(u: Fila | null): u is Fila & { teamMember: TeamMember } {
  return !!u && u.kind === "INTERNAL" && u.email.toLowerCase().endsWith(CORREO_DEL_EQUIPO) && !!u.teamMember && !u.teamMember.deactivatedAt;
}

/** La persona, si puede usar el conector: del equipo, activa y con la celda. Si no, null. */
async function siPuede(u: Fila | null): Promise<PersonaDelConector | null> {
  if (!esDelEquipo(u)) return null;
  if (!(await can(u.teamMember, "conectorClaude", "usar"))) return null;
  const { teamMember, ...appUser } = u;
  return { appUser, teamMember };
}

/** Por el id del `AppUser` (lo que guarda la conexión). */
export async function personaPorAppUser(appUserId: string): Promise<PersonaDelConector | null> {
  return siPuede(await prisma.appUser.findUnique({ where: { id: appUserId }, include: { teamMember: true } }));
}

/** Por el correo de la sesión de Supabase (la pantalla de permiso: la sesión REAL, sin «ver como»). */
export async function personaPorCorreo(email: string): Promise<PersonaDelConector | null> {
  const e = email.trim().toLowerCase();
  if (!e) return null;
  return siPuede(await prisma.appUser.findUnique({ where: { email: e }, include: { teamMember: true } }));
}

/**
 * Para el token de prueba de la base local (fase 0): por correo, con los mismos filtros del login. Sin la celda: el
 * token de prueba solo vale con la base local.
 */
export async function personaDelConector(q: { email: string }): Promise<PersonaDelConector | null> {
  const email = q.email.trim().toLowerCase();
  if (!email) return null;
  const u = await prisma.appUser.findUnique({ where: { email }, include: { teamMember: true } });
  if (!esDelEquipo(u)) return null;
  const { teamMember, ...appUser } = u;
  return { appUser, teamMember };
}
