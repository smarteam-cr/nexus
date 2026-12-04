/**
 * lib/conector-claude/conexiones-server.ts — las conexiones del Claude de cada persona con Nexus: nacer, canjear el
 * código, refrescar, verificar en cada llamada y cortar (fase 1 del conector, docs/plan-conector-claude.md › 2.2).
 * SERVER-ONLY.
 *
 * ⛔ Lo que esto garantiza:
 *  - Ningún token ni código se guarda en claro: solo su huella sha256 (./oauth.ts › `huellaDe`).
 *  - El código vale 60 s y una vez: el canje lo borra en la MISMA escritura que lo busca (`updateMany` con la huella y el
 *    vencimiento en el `where`), así dos canjes a la vez no salen los dos.
 *  - El refresco se renueva en cada uso, igual de atómico. CUALQUIER refresco ya usado que vuelve es señal de un token
 *    robado (OAuth 2.1, rotación con detección de reuso): se corta la conexión entera. Se guardan las huellas de todos
 *    los usados, no solo del último: si el ladrón refresca dos veces antes que la persona, el de ella se reconoce igual.
 *    La única excepción es el último usado dentro del minuto: Claude puede refrescar dos veces casi a la vez.
 *  - En cada llamada (`verificarAcceso`) y en cada refresco se vuelve a mirar a la persona: del equipo, activa y con la
 *    celda del conector (./persona-server.ts). Sacarle la celda corta todas sus conexiones desde la próxima llamada.
 *  - Un token emitido para otro recurso no entra (`recurso`).
 */
import "server-only";
import { prisma } from "@/lib/db/prisma";
import { personaPorAppUser, type PersonaDelConector } from "./persona-server";
import {
  huellaDe,
  tokenAlAzar,
  verificadorPkceValido,
  VIDA_DEL_ACCESO_S,
  VIDA_DEL_CODIGO_S,
  VIDA_DEL_REFRESCO_S,
  type ErrorDeToken,
  type PedidoDeAutorizacion,
} from "./oauth";

const s = (n: number) => n * 1_000;
/** Cada cuánto se anota el último uso (no una escritura por llamada). */
const ANOTAR_USO_CADA_MS = 60_000;
/** El último refresco usado que vuelve dentro de este tiempo es un reintento de Claude, no un robo. */
const GRACIA_DEL_REFRESCO_MS = 60_000;
/** Al cortar, las huellas no sirven más: se borran (y el historial de refrescos no crece para siempre). */
const SIN_TOKENS = { accesoHuella: null, refrescoHuella: null, codigoHuella: null, refrescosUsados: [] as string[] };
/** Cuántas huellas de refrescos usados se guardan (uno por hora durante 30 días son 720). */
const REFRESCOS_RECORDADOS = 1_000;

export interface TokensEmitidos {
  access_token: string;
  token_type: "Bearer";
  expires_in: number;
  refresh_token: string;
  scope: string;
}

/** Al «Permitir»: nace la conexión con su código de un solo uso. Devuelve el código (en claro, solo para la vuelta). */
export async function crearCodigo(appUserId: string, p: PedidoDeAutorizacion, ahora = new Date()): Promise<string> {
  const codigo = tokenAlAzar();
  // Los «Permitir» que nunca se canjearon (Claude se cerró a mitad) no se acumulan.
  await prisma.conexionDeClaude.deleteMany({
    where: { appUserId, accesoHuella: null, refrescoHuella: null, cortadaEn: null, codigoVence: { lt: ahora } },
  });
  await prisma.conexionDeClaude.create({
    data: {
      appUserId,
      clienteOAuth: p.clientId,
      aplicacion: p.nombreDelCliente,
      redirectUri: p.redirectUri,
      alcances: p.alcances,
      recurso: p.recurso,
      codigoHuella: huellaDe(codigo),
      codigoVence: new Date(ahora.getTime() + s(VIDA_DEL_CODIGO_S)),
      codeChallenge: p.codeChallenge,
    },
  });
  return codigo;
}

function emitir(ahora: Date) {
  const acceso = tokenAlAzar();
  const refresco = tokenAlAzar();
  return {
    acceso,
    refresco,
    datos: {
      accesoHuella: huellaDe(acceso),
      accesoVence: new Date(ahora.getTime() + s(VIDA_DEL_ACCESO_S)),
      refrescoHuella: huellaDe(refresco),
      refrescoVence: new Date(ahora.getTime() + s(VIDA_DEL_REFRESCO_S)),
    },
  };
}

const respuesta = (acceso: string, refresco: string, alcances: string[]): TokensEmitidos => ({
  access_token: acceso,
  token_type: "Bearer",
  expires_in: VIDA_DEL_ACCESO_S,
  refresh_token: refresco,
  scope: alcances.join(" "),
});

const fallo = (error: ErrorDeToken["error"], error_description: string): { ok: false; error: ErrorDeToken } => ({ ok: false, error: { error, error_description } });

export type ResultadoDeToken = { ok: true; tokens: TokensEmitidos } | { ok: false; error: ErrorDeToken };

/** El canje del código (grant_type=authorization_code). */
export async function canjearCodigo(
  q: { code?: string; clientId?: string; redirectUri?: string; codeVerifier?: string; resource?: string },
  recursoDeNexus: string,
  ahora = new Date(),
): Promise<ResultadoDeToken> {
  if (!q.code || !q.clientId || !q.codeVerifier) return fallo("invalid_request", "Faltan code, client_id o code_verifier.");
  const huella = huellaDe(q.code);
  const c = await prisma.conexionDeClaude.findUnique({ where: { codigoHuella: huella } });
  if (!c || !c.codigoVence || c.codigoVence <= ahora || c.cortadaEn) return fallo("invalid_grant", "El código no sirve o ya venció.");
  if (c.clienteOAuth !== q.clientId) return fallo("invalid_grant", "El código es de otro cliente.");
  if (q.redirectUri !== c.redirectUri) return fallo("invalid_grant", "La redirect_uri no es la del pedido.");
  if (!verificadorPkceValido(q.codeVerifier, c.codeChallenge)) return fallo("invalid_grant", "El code_verifier no corresponde.");
  if (q.resource && q.resource.replace(/\/+$/, "") !== c.recurso) return fallo("invalid_target", "El código es para otro recurso.");
  if (c.recurso !== recursoDeNexus) return fallo("invalid_target", "El código es para otro recurso.");
  if (!(await personaPorAppUser(c.appUserId))) return fallo("invalid_grant", "Tu usuario ya no puede usar el conector.");
  const t = emitir(ahora);
  // El código se borra en la MISMA escritura que lo busca: un segundo canje (o dos a la vez) no encuentra nada.
  const r = await prisma.conexionDeClaude.updateMany({
    where: { id: c.id, codigoHuella: huella, codigoVence: { gt: ahora }, cortadaEn: null },
    data: { ...t.datos, codigoHuella: null, codigoVence: null, codeChallenge: null, ultimoUsoEn: ahora },
  });
  if (r.count !== 1) return fallo("invalid_grant", "El código no sirve o ya venció.");
  return { ok: true, tokens: respuesta(t.acceso, t.refresco, c.alcances) };
}

/** El refresco (grant_type=refresh_token): uno nuevo de cada uno, y el viejo deja de servir. */
export async function refrescar(q: { refreshToken?: string; clientId?: string; resource?: string }, recursoDeNexus: string, ahora = new Date()): Promise<ResultadoDeToken> {
  if (!q.refreshToken) return fallo("invalid_request", "Falta el refresh_token.");
  const huella = huellaDe(q.refreshToken);
  const c = await prisma.conexionDeClaude.findUnique({ where: { refrescoHuella: huella } });
  if (!c) {
    // ¿Uno ya usado? Alguien más lo tiene: se corta la conexión entera. Salvo el último, dentro del minuto de gracia.
    const vieja = await prisma.conexionDeClaude.findFirst({ where: { refrescosUsados: { has: huella } }, select: { id: true, cortadaEn: true, refrescadaEn: true, refrescosUsados: true } });
    const reintento = vieja?.refrescosUsados[0] === huella && !!vieja.refrescadaEn && ahora.getTime() - vieja.refrescadaEn.getTime() <= GRACIA_DEL_REFRESCO_MS;
    if (vieja && !vieja.cortadaEn && !reintento) {
      await prisma.conexionDeClaude.update({ where: { id: vieja.id }, data: { cortadaEn: ahora, cortadaPorEmail: "reuso-del-refresco", ...SIN_TOKENS } });
      console.warn(`[conector] refresco ya usado en la conexión ${vieja.id}: se cortó`);
    }
    return fallo("invalid_grant", "El refresh_token no sirve.");
  }
  if (c.cortadaEn || !c.refrescoVence || c.refrescoVence <= ahora) return fallo("invalid_grant", "El refresh_token venció o la conexión se cortó.");
  if (q.clientId && q.clientId !== c.clienteOAuth) return fallo("invalid_grant", "El refresh_token es de otro cliente.");
  if ((q.resource && q.resource.replace(/\/+$/, "") !== c.recurso) || c.recurso !== recursoDeNexus) return fallo("invalid_target", "El token es para otro recurso.");
  if (!(await personaPorAppUser(c.appUserId))) return fallo("invalid_grant", "Tu usuario ya no puede usar el conector.");
  const t = emitir(ahora);
  const r = await prisma.conexionDeClaude.updateMany({
    where: { id: c.id, refrescoHuella: huella, cortadaEn: null },
    data: { ...t.datos, refrescosUsados: [huella, ...c.refrescosUsados].slice(0, REFRESCOS_RECORDADOS), refrescadaEn: ahora, ultimoUsoEn: ahora },
  });
  if (r.count !== 1) return fallo("invalid_grant", "El refresh_token no sirve.");
  return { ok: true, tokens: respuesta(t.acceso, t.refresco, c.alcances) };
}

export interface AccesoVerificado {
  conexionId: string;
  alcances: string[];
  /** En segundos desde 1970, como lo pide el SDK. */
  venceEn: number;
  clienteOAuth: string;
  persona: PersonaDelConector;
}

/** En cada llamada a /api/mcp: el token de acceso vigente, de una conexión sin cortar, para Nexus y de una persona que puede. */
export async function verificarAcceso(token: string | undefined, recursoDeNexus: string, ahora = new Date()): Promise<AccesoVerificado | null> {
  if (!token) return null;
  const c = await prisma.conexionDeClaude.findUnique({ where: { accesoHuella: huellaDe(token) } });
  if (!c || c.cortadaEn || !c.accesoVence || c.accesoVence <= ahora || c.recurso !== recursoDeNexus) return null;
  const persona = await personaPorAppUser(c.appUserId);
  if (!persona) return null;
  if (!c.ultimoUsoEn || ahora.getTime() - c.ultimoUsoEn.getTime() > ANOTAR_USO_CADA_MS) {
    await prisma.conexionDeClaude.update({ where: { id: c.id }, data: { ultimoUsoEn: ahora } }).catch(() => undefined);
  }
  return { conexionId: c.id, alcances: c.alcances, venceEn: Math.floor(c.accesoVence.getTime() / 1000), clienteOAuth: c.clienteOAuth, persona };
}

/** La revocación desde Claude (RFC 7009): cualquiera de los dos tokens corta la conexión. Siempre responde bien. */
export async function revocarPorToken(token: string | undefined, clientId: string | undefined, ahora = new Date()): Promise<void> {
  if (!token) return;
  const h = huellaDe(token);
  const c = await prisma.conexionDeClaude.findFirst({ where: { OR: [{ accesoHuella: h }, { refrescoHuella: h }] }, select: { id: true, clienteOAuth: true } });
  if (!c || (clientId && clientId !== c.clienteOAuth)) return;
  await prisma.conexionDeClaude.updateMany({ where: { id: c.id, cortadaEn: null }, data: { cortadaEn: ahora, cortadaPorEmail: "desde-claude", ...SIN_TOKENS } });
}

/** «Cortar» desde Nexus. Solo la conexión propia, o cualquiera para quien ve todas. Devuelve si cortó algo. */
export async function cortarConexion(q: { conexionId: string; quien: { appUserId: string; email: string }; veTodas: boolean }, ahora = new Date()): Promise<boolean> {
  const r = await prisma.conexionDeClaude.updateMany({
    where: { id: q.conexionId, cortadaEn: null, ...(q.veTodas ? {} : { appUserId: q.quien.appUserId }) },
    data: { cortadaEn: ahora, cortadaPorEmail: q.quien.email, ...SIN_TOKENS },
  });
  return r.count === 1;
}

export interface ConexionVista {
  id: string;
  persona: string;
  correo: string;
  cliente: string;
  creada: Date;
  ultimoUso: Date | null;
  cortada: Date | null;
  cortadaPor: string | null;
  /** Vigente: sin cortar y con el refresco al día (si vence, Claude pide entrar de nuevo). */
  vigente: boolean;
  llamadas30Dias: number;
}

/** Las conexiones para la página «Conexiones con Claude»: las de la persona, o todas. Sin las que nunca canjearon su código. */
export async function conexionesVisibles(q: { appUserId: string; veTodas: boolean }, ahora = new Date()): Promise<ConexionVista[]> {
  const filas = await prisma.conexionDeClaude.findMany({
    where: { ...(q.veTodas ? {} : { appUserId: q.appUserId }), OR: [{ ultimoUsoEn: { not: null } }, { cortadaEn: { not: null } }] },
    // Las vigentes primero; después las cortadas, la más reciente primero (si no, una recién cortada se iría al fondo).
    orderBy: [{ cortadaEn: { sort: "desc", nulls: "first" } }, { ultimoUsoEn: { sort: "desc", nulls: "last" } }],
    take: 200,
    select: {
      id: true,
      aplicacion: true,
      createdAt: true,
      ultimoUsoEn: true,
      cortadaEn: true,
      cortadaPorEmail: true,
      refrescoVence: true,
      appUser: { select: { email: true, teamMember: { select: { name: true } } } },
      _count: { select: { llamadas: { where: { createdAt: { gte: new Date(ahora.getTime() - 30 * 86_400_000) } } } } },
    },
  });
  return filas.map((f) => ({
    id: f.id,
    persona: f.appUser.teamMember?.name ?? f.appUser.email,
    correo: f.appUser.email,
    cliente: f.aplicacion,
    creada: f.createdAt,
    ultimoUso: f.ultimoUsoEn,
    cortada: f.cortadaEn,
    cortadaPor: f.cortadaPorEmail,
    vigente: !f.cortadaEn && !!f.refrescoVence && f.refrescoVence > ahora,
    llamadas30Dias: f._count.llamadas,
  }));
}
