/**
 * lib/conector-claude/cliente-oauth.test.ts — la descarga de la identidad publicada de Claude (./cliente-oauth-server.ts),
 * con `fetch` simulado: solo de los hosts de Claude, sin seguir redirecciones y con el tope de tamaño medido al bajar.
 */
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { clienteConocido, olvidarLosClientes } from "./cliente-oauth-server";

const CIMD = "https://claude.ai/oauth/claude-code-client-metadata";
const DOC = { client_id: CIMD, client_name: "Claude Code", redirect_uris: ["http://localhost/callback"], token_endpoint_auth_method: "none" };

function responder(cuerpo: string, status = 200) {
  return vi.fn(async () => new Response(cuerpo, { status, headers: { "Content-Type": "application/json" } }));
}

afterEach(() => {
  vi.unstubAllGlobals();
  olvidarLosClientes();
});

describe("⛔ la identidad publicada de Claude", () => {
  it("se baja de claude.ai sin seguir redirecciones, y se valida", async () => {
    const f = responder(JSON.stringify(DOC));
    vi.stubGlobal("fetch", f);
    expect(await clienteConocido(CIMD)).toEqual({ clientId: CIMD, vueltas: ["http://localhost/callback"] });
    expect(f).toHaveBeenCalledTimes(1);
    expect((f.mock.calls[0] as unknown as [string, RequestInit])[1]).toMatchObject({ redirect: "error" });
  });

  it("de otro host no se baja nada", async () => {
    const f = responder(JSON.stringify(DOC));
    vi.stubGlobal("fetch", f);
    expect(await clienteConocido("https://evil.example/claude.json")).toBeNull();
    expect(await clienteConocido("https://169.254.169.254/latest/meta-data")).toBeNull();
    expect(f).not.toHaveBeenCalled();
  });

  it("un documento de más de 64 kB no se lee, aunque sea válido", async () => {
    vi.stubGlobal("fetch", responder(JSON.stringify({ ...DOC, relleno: "x".repeat(70 * 1024) })));
    expect(await clienteConocido(CIMD)).toBeNull();
  });

  it("un documento que se bajó y no cuadra (otro id, JSON roto): null", async () => {
    vi.stubGlobal("fetch", responder(JSON.stringify({ ...DOC, client_id: "https://claude.ai/otro" })));
    expect(await clienteConocido(CIMD)).toBeNull();
    olvidarLosClientes();
    vi.stubGlobal("fetch", responder("{ esto no es json"));
    expect(await clienteConocido(CIMD)).toBeNull();
  });

  it("si el cuerpo se corta a la mitad, no revienta: no se pudo", async () => {
    const roto = new ReadableStream({ start: (c) => c.error(new Error("se cortó")) });
    vi.stubGlobal("fetch", vi.fn(async () => new Response(roto, { status: 200, headers: { "Content-Type": "application/json" } })));
    expect(await clienteConocido(CIMD)).toMatchObject({ sinDocumento: true });
  });

  it("⛔ si no se pudo bajar (desafío de Cloudflare, error, caído), solo con la vuelta de claude.ai, nunca una local", async () => {
    const soloLaNube = { clientId: CIMD, vueltas: ["https://claude.ai/api/mcp/auth_callback", "https://claude.com/api/mcp/auth_callback"], sinDocumento: true };
    vi.stubGlobal("fetch", vi.fn(async () => new Response("<!DOCTYPE html><title>Just a moment...</title>", { status: 403, headers: { "Content-Type": "text/html" } })));
    expect(await clienteConocido(CIMD)).toEqual(soloLaNube);
    olvidarLosClientes();
    vi.stubGlobal("fetch", vi.fn(async () => new Response("<html></html>", { status: 200, headers: { "Content-Type": "text/html" } })));
    expect(await clienteConocido(CIMD)).toEqual(soloLaNube);
    olvidarLosClientes();
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("redirect"))));
    const c = await clienteConocido(CIMD);
    expect(c).toEqual(soloLaNube);
    // Con eso, una vuelta local no pasa (validarPedido mira que esté entre las declaradas).
    expect(c?.vueltas.some((v) => v.startsWith("http://localhost"))).toBe(false);
  });

  it("anthropic.com también es de Claude; un parecido no", async () => {
    const f = responder("{}", 404);
    vi.stubGlobal("fetch", f);
    expect(await clienteConocido("https://api.anthropic.com/oauth/client.json")).toMatchObject({ clientId: "https://api.anthropic.com/oauth/client.json" });
    expect(await clienteConocido("https://evilclaude.ai/x.json")).toBeNull();
    expect(await clienteConocido("https://claude.ai.evil.example/x.json")).toBeNull();
  });

  it("los dos ids del registro no bajan nada", async () => {
    const f = responder("{}");
    vi.stubGlobal("fetch", f);
    expect(await clienteConocido("nexus-claude")).toMatchObject({ clientId: "nexus-claude" });
    expect(f).not.toHaveBeenCalled();
  });
});
