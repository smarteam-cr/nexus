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

  it("un documento que dice otro id, un error o algo que no es JSON: null", async () => {
    vi.stubGlobal("fetch", responder(JSON.stringify({ ...DOC, client_id: "https://claude.ai/otro" })));
    expect(await clienteConocido(CIMD)).toBeNull();
    olvidarLosClientes();
    vi.stubGlobal("fetch", responder("no es json"));
    expect(await clienteConocido(CIMD)).toBeNull();
    olvidarLosClientes();
    vi.stubGlobal("fetch", responder("{}", 404));
    expect(await clienteConocido(CIMD)).toBeNull();
    olvidarLosClientes();
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("redirect"))));
    expect(await clienteConocido(CIMD)).toBeNull();
  });

  it("los dos ids del registro no bajan nada", async () => {
    const f = responder("{}");
    vi.stubGlobal("fetch", f);
    expect(await clienteConocido("nexus-claude")).toMatchObject({ clientId: "nexus-claude" });
    expect(f).not.toHaveBeenCalled();
  });
});
