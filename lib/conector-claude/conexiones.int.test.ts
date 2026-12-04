/**
 * lib/conector-claude/conexiones.int.test.ts — la puerta OAuth del conector de Claude con filas reales (fase 1,
 * docs/plan-conector-claude.md › 2.2). Correr con la base local: `npx vitest run --project integration <este archivo>`.
 *
 * Lo que tiene que valer siempre: el código sirve una vez, 60 s y con su PKCE; el token vencido o de una conexión cortada
 * no entra (401 en la ruta misma); el refresco se renueva y el viejo deja de servir; sin la celda del conector, o dada de
 * baja, la persona no entra; nada se guarda en claro; y cada llamada deja su registro.
 */
import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { prisma } from "@/lib/db/prisma";
import { pipelineByKey } from "@/lib/projects/kind";
import { POST } from "@/app/api/mcp/route";
import { canjearCodigo, crearCodigo, cortarConexion, refrescar, revocarPorToken, verificarAcceso } from "./conexiones-server";
import { CLIENTE_CLAUDE, direccionesDeNexus, huellaDe, type PedidoDeAutorizacion } from "./oauth";

const RAIZ = "https://nexus.test";
const D = direccionesDeNexus(RAIZ);
const VERIFIER = "v".repeat(50);
const CHALLENGE = createHash("sha256").update(VERIFIER).digest("base64url");
const VUELTA = "https://claude.ai/api/mcp/auth_callback";
const CS = pipelineByKey("customer-success").hubspotPipelineId;
const CON_LA_CELDA = { v: 1, sections: { conectorClaude: { usar: true } } };
let serie = 0;

const PEDIDO: PedidoDeAutorizacion = {
  clientId: CLIENTE_CLAUDE,
  nombreDelCliente: "Claude",
  redirectUri: VUELTA,
  tipoDeVuelta: "claude",
  hostDeLaVuelta: "claude.ai",
  codeChallenge: CHALLENGE,
  state: "s",
  alcances: ["nexus.leer", "nexus.guardar"],
  recurso: D.recurso,
};

beforeEach(() => {
  vi.stubEnv("APP_URL", RAIZ);
});
afterEach(() => {
  vi.unstubAllEnvs();
});

/** Una persona del equipo con su AppUser; con la celda del conector salvo que se diga. */
async function persona(opts: { celda?: boolean; rol?: "CSE" | "SUPER_ADMIN"; email?: string } = {}) {
  const email = opts.email ?? `cse${++serie}@smarteamcr.com`;
  const tm = await prisma.teamMember.create({
    data: { name: `Persona ${serie}`, email, roleEnum: opts.rol ?? "CSE", ...(opts.celda === false ? {} : { permissionOverrides: CON_LA_CELDA }) },
  });
  const u = await prisma.appUser.create({ data: { authUserId: `auth-${++serie}`, email, kind: "INTERNAL", teamMemberId: tm.id } });
  return { tm, u };
}

const canje = (code: string, extra: Partial<Parameters<typeof canjearCodigo>[0]> = {}) =>
  canjearCodigo({ code, clientId: CLIENTE_CLAUDE, redirectUri: VUELTA, codeVerifier: VERIFIER, resource: D.recurso, ...extra }, D.recurso);

async function conectado(opts: Parameters<typeof persona>[0] = {}) {
  const p = await persona(opts);
  const code = await crearCodigo(p.u.id, PEDIDO);
  const r = await canje(code);
  if (!r.ok) throw new Error(r.error.error_description);
  return { ...p, tokens: r.tokens };
}

function pedirHerramientas(token: string) {
  return POST(
    new Request(`${RAIZ}/api/mcp`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", "MCP-Protocol-Version": "2025-06-18", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
    }),
  );
}

function llamar(token: string, name: string, args: Record<string, unknown>) {
  return POST(
    new Request(`${RAIZ}/api/mcp`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", "MCP-Protocol-Version": "2025-06-18", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name, arguments: args } }),
    }),
  );
}

describe("el código: una vez, 60 segundos y con su PKCE", () => {
  it("se canjea por un token de acceso y uno de refresco, y nunca se guardan en claro", async () => {
    const { tokens } = await conectado();
    expect(tokens).toMatchObject({ token_type: "Bearer", expires_in: 3600, scope: "nexus.leer nexus.guardar" });
    const fila = await prisma.conexionDeClaude.findFirstOrThrow({ where: { accesoHuella: huellaDe(tokens.access_token) } });
    expect(fila.refrescoHuella).toBe(huellaDe(tokens.refresh_token));
    expect(JSON.stringify(fila)).not.toContain(tokens.access_token);
    expect(JSON.stringify(fila)).not.toContain(tokens.refresh_token);
    expect(fila.codigoHuella).toBeNull();
  });

  it("⛔ un segundo canje del mismo código no sale", async () => {
    const p = await persona();
    const code = await crearCodigo(p.u.id, PEDIDO);
    expect((await canje(code)).ok).toBe(true);
    expect(await canje(code)).toMatchObject({ ok: false, error: { error: "invalid_grant" } });
  });

  it("⛔ dos canjes a la vez: sale uno solo", async () => {
    const p = await persona();
    const code = await crearCodigo(p.u.id, PEDIDO);
    const r = await Promise.all([canje(code), canje(code)]);
    expect(r.filter((x) => x.ok)).toHaveLength(1);
  });

  it("⛔ con otro verificador, otra vuelta, otro cliente u otro recurso, no sale", async () => {
    const p = await persona();
    const code = await crearCodigo(p.u.id, PEDIDO);
    expect(await canje(code, { codeVerifier: "w".repeat(50) })).toMatchObject({ ok: false, error: { error: "invalid_grant" } });
    expect(await canje(code, { redirectUri: "https://claude.com/api/mcp/auth_callback" })).toMatchObject({ ok: false, error: { error: "invalid_grant" } });
    expect(await canje(code, { clientId: "nexus-claude-code" })).toMatchObject({ ok: false, error: { error: "invalid_grant" } });
    expect(await canje(code, { resource: "https://otro.test/api/mcp" })).toMatchObject({ ok: false, error: { error: "invalid_target" } });
    // Y sigue sirviendo con lo correcto: los intentos fallidos no lo gastan.
    expect((await canje(code)).ok).toBe(true);
  });

  it("⛔ vencido no sale", async () => {
    const p = await persona();
    const hace2Min = new Date(Date.now() - 120_000);
    const code = await crearCodigo(p.u.id, PEDIDO, hace2Min);
    expect(await canje(code)).toMatchObject({ ok: false, error: { error: "invalid_grant" } });
  });

  it("⛔ sin la celda del conector no sale, aunque haya llegado a tener el código", async () => {
    const p = await persona({ celda: false });
    const code = await crearCodigo(p.u.id, PEDIDO);
    expect(await canje(code)).toMatchObject({ ok: false, error: { error: "invalid_grant" } });
  });
});

describe("⛔ en cada llamada: vigente, sin cortar, para Nexus y de alguien que puede (401 en la ruta)", () => {
  it("el token bueno entra; vencido, de otro recurso o cortado, no", async () => {
    const { tokens, u } = await conectado();
    expect((await verificarAcceso(tokens.access_token, D.recurso))?.persona.appUser.id).toBe(u.id);
    expect((await pedirHerramientas(tokens.access_token)).status).toBe(200);

    expect(await verificarAcceso(tokens.access_token, D.recurso, new Date(Date.now() + 3_601_000))).toBeNull();
    expect(await verificarAcceso(tokens.access_token, "https://otro.test/api/mcp")).toBeNull();

    const c = await prisma.conexionDeClaude.findFirstOrThrow({ where: { appUserId: u.id } });
    expect(await cortarConexion({ conexionId: c.id, quien: { appUserId: u.id, email: "x@smarteamcr.com" }, veTodas: false })).toBe(true);
    expect(await verificarAcceso(tokens.access_token, D.recurso)).toBeNull();
    const r = await pedirHerramientas(tokens.access_token);
    expect(r.status).toBe(401);
    expect(r.headers.get("www-authenticate")).toContain(`resource_metadata="${RAIZ}/.well-known/oauth-protected-resource/api/mcp"`);
  });

  it("⛔ una conexión de antes, solo para leer, recibe 403 insufficient_scope (Claude vuelve a pedir permiso con los dos)", async () => {
    const p = await persona();
    const code = await crearCodigo(p.u.id, { ...PEDIDO, alcances: ["nexus.leer"] });
    const t = await canje(code);
    if (!t.ok) throw new Error("no canjeó");
    const r = await pedirHerramientas(t.tokens.access_token);
    expect(r.status).toBe(403);
    expect(r.headers.get("www-authenticate")).toContain('error="insufficient_scope"');
    expect(r.headers.get("www-authenticate")).toContain("nexus.guardar");
  });

  it("el token vencido responde 401 en la ruta", async () => {
    const { tokens } = await conectado();
    await prisma.conexionDeClaude.updateMany({ where: { accesoHuella: huellaDe(tokens.access_token) }, data: { accesoVence: new Date(Date.now() - 1000) } });
    expect((await pedirHerramientas(tokens.access_token)).status).toBe(401);
  });

  it("sacarle la celda, o darla de baja, corta desde la próxima llamada", async () => {
    const a = await conectado();
    await prisma.teamMember.update({ where: { id: a.tm.id }, data: { permissionOverrides: { v: 1, sections: { conectorClaude: { usar: false } } } } });
    expect((await pedirHerramientas(a.tokens.access_token)).status).toBe(401);

    const b = await conectado();
    await prisma.teamMember.update({ where: { id: b.tm.id }, data: { deactivatedAt: new Date() } });
    expect((await pedirHerramientas(b.tokens.access_token)).status).toBe(401);
  });

  it("⛔ una persona solo corta las suyas; quien ve todas, cualquiera", async () => {
    const a = await conectado();
    const b = await persona();
    const c = await prisma.conexionDeClaude.findFirstOrThrow({ where: { appUserId: a.u.id } });
    expect(await cortarConexion({ conexionId: c.id, quien: { appUserId: b.u.id, email: b.u.email }, veTodas: false })).toBe(false);
    expect((await pedirHerramientas(a.tokens.access_token)).status).toBe(200);
    expect(await cortarConexion({ conexionId: c.id, quien: { appUserId: b.u.id, email: b.u.email }, veTodas: true })).toBe(true);
  });

  it("⛔ otra aplicación no corta tu conexión", async () => {
    const { tokens } = await conectado();
    await revocarPorToken(tokens.refresh_token, "nexus-claude-code");
    expect((await pedirHerramientas(tokens.access_token)).status).toBe(200);
  });

  it("la revocación desde Claude corta la conexión", async () => {
    const { tokens } = await conectado();
    await revocarPorToken(tokens.refresh_token, CLIENTE_CLAUDE);
    expect((await pedirHerramientas(tokens.access_token)).status).toBe(401);
  });
});

describe("el refresco", () => {
  it("da tokens nuevos y el viejo deja de servir", async () => {
    const { tokens } = await conectado();
    const r = await refrescar({ refreshToken: tokens.refresh_token, clientId: CLIENTE_CLAUDE, resource: D.recurso }, D.recurso);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.tokens.refresh_token).not.toBe(tokens.refresh_token);
    expect(await verificarAcceso(tokens.access_token, D.recurso)).toBeNull();
    expect(await verificarAcceso(r.tokens.access_token, D.recurso)).not.toBeNull();
    // El viejo, dentro del minuto de gracia: se rechaza sin cortar.
    expect(await refrescar({ refreshToken: tokens.refresh_token }, D.recurso)).toMatchObject({ ok: false, error: { error: "invalid_grant" } });
    expect(await verificarAcceso(r.tokens.access_token, D.recurso)).not.toBeNull();
  });

  it("⛔ si el ladrón refresca dos veces antes que la persona, el refresco de ella igual se reconoce y corta todo", async () => {
    const { tokens } = await conectado();
    const robado1 = await refrescar({ refreshToken: tokens.refresh_token }, D.recurso);
    if (!robado1.ok) throw new Error("no refrescó");
    const robado2 = await refrescar({ refreshToken: robado1.tokens.refresh_token }, D.recurso);
    if (!robado2.ok) throw new Error("no refrescó");
    // La persona usa el suyo (el original, dos rotaciones atrás): es un reuso, aunque esté dentro del minuto.
    expect(await refrescar({ refreshToken: tokens.refresh_token }, D.recurso)).toMatchObject({ ok: false, error: { error: "invalid_grant" } });
    expect(await verificarAcceso(robado2.tokens.access_token, D.recurso)).toBeNull();
    expect(await refrescar({ refreshToken: robado2.tokens.refresh_token }, D.recurso)).toMatchObject({ ok: false });
  });

  it("⛔ el viejo pasado el minuto es un token robado: corta la conexión entera", async () => {
    const { tokens } = await conectado();
    const r = await refrescar({ refreshToken: tokens.refresh_token }, D.recurso);
    if (!r.ok) throw new Error("no refrescó");
    expect(await refrescar({ refreshToken: tokens.refresh_token }, D.recurso, new Date(Date.now() + 120_000))).toMatchObject({ ok: false, error: { error: "invalid_grant" } });
    expect(await verificarAcceso(r.tokens.access_token, D.recurso)).toBeNull();
  });

  it("⛔ vencido, de otro cliente o de una conexión cortada: invalid_grant", async () => {
    const a = await conectado();
    expect(await refrescar({ refreshToken: a.tokens.refresh_token, clientId: "nexus-claude-code" }, D.recurso)).toMatchObject({ ok: false, error: { error: "invalid_grant" } });
    expect(await refrescar({ refreshToken: a.tokens.refresh_token, resource: "https://otro.test/api/mcp" }, D.recurso)).toMatchObject({ ok: false, error: { error: "invalid_target" } });
    expect(await refrescar({ refreshToken: a.tokens.refresh_token }, D.recurso, new Date(Date.now() + 31 * 86_400_000))).toMatchObject({ ok: false, error: { error: "invalid_grant" } });
    await revocarPorToken(a.tokens.access_token, undefined);
    expect(await refrescar({ refreshToken: a.tokens.refresh_token }, D.recurso)).toMatchObject({ ok: false, error: { error: "invalid_grant" } });
  });
});

describe("el registro de cada llamada", () => {
  it("quién, qué herramienta, qué cuenta y cuánto; sin el contenido", async () => {
    const { tokens, u, tm } = await conectado();
    const c = await prisma.client.create({ data: { name: "Registrada", kind: "CLIENTE" } });
    await prisma.project.create({ data: { name: "P", clientId: c.id, status: "active", hubspotPipelineId: CS, hubspotServiceId: `hs-r-${++serie}`, hubspotOwnerEmail: tm.email } });
    const r = await llamar(tokens.access_token, "reuniones", { cuenta: c.id });
    expect(r.status).toBe(200);
    // La respuesta es un stream: la herramienta termina (y registra) mientras se lee.
    await r.text();
    await (await llamar(tokens.access_token, "reuniones", { cuenta: "no-la-ve" })).text();
    const filas = await prisma.llamadaDelConector.findMany({ where: { appUserId: u.id }, orderBy: { createdAt: "asc" } });
    expect(filas.map((f) => [f.herramienta, f.cuentaPedida, f.resultado])).toEqual([
      ["reuniones", c.id, "ok"],
      ["reuniones", "no-la-ve", "no_existe"],
    ]);
    expect(filas[0].caracteres).toBeGreaterThan(0);
    expect(filas[0].conexionId).not.toBeNull();
  });

  it("⛔ pasado el tope por minuto, la llamada no se lee", async () => {
    const { tokens, u } = await conectado();
    const conexion = await prisma.conexionDeClaude.findFirstOrThrow({ where: { appUserId: u.id } });
    await prisma.llamadaDelConector.createMany({
      data: Array.from({ length: 30 }, () => ({ conexionId: conexion.id, appUserId: u.id, herramienta: "buscar_cuenta", resultado: "ok", caracteres: 1, ms: 1 })),
    });
    const r = await llamar(tokens.access_token, "buscar_cuenta", {});
    const texto = await r.text();
    expect(texto).toContain("Llegaste a 30 lecturas en un minuto");
    expect(await prisma.llamadaDelConector.count({ where: { appUserId: u.id, resultado: "tope" } })).toBe(1);
  });

  it("⛔ las frenadas no cuentan para el tope (un Claude que reintenta sale del bloqueo), y hay tope por día", async () => {
    const { tokens, u } = await conectado();
    const conexion = await prisma.conexionDeClaude.findFirstOrThrow({ where: { appUserId: u.id } });
    const fila = (resultado: string, haceMs: number) => ({ conexionId: conexion.id, appUserId: u.id, herramienta: "buscar_cuenta", resultado, caracteres: 0, ms: 1, createdAt: new Date(Date.now() - haceMs) });
    await prisma.llamadaDelConector.createMany({ data: [...Array.from({ length: 40 }, () => fila("tope", 1_000)), ...Array.from({ length: 10 }, () => fila("ocupado", 1_000))] });
    expect(await (await llamar(tokens.access_token, "buscar_cuenta", {})).text()).not.toContain("Llegaste");
    await prisma.llamadaDelConector.createMany({ data: Array.from({ length: 300 }, () => fila("ok", 3_600_000)) });
    expect(await (await llamar(tokens.access_token, "buscar_cuenta", {})).text()).toContain("Llegaste a 300 lecturas en 24 horas");
  });
});
