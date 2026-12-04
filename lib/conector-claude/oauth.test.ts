/**
 * lib/conector-claude/oauth.test.ts — las reglas de la puerta OAuth del conector de Claude (./oauth.ts) y del pedido
 * guardado durante el login (./pedido-guardado.ts). Puras: sin base.
 */
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  CLIENTE_CLAUDE,
  CLIENTE_CLAUDE_CODE,
  clienteDelRegistro,
  direccionesDeNexus,
  esIdentidadPublicadaDeClaude,
  huellaDe,
  leerDocumentoDelCliente,
  metadatosDelRecurso,
  metadatosDelServidor,
  recursoEsNexus,
  registrarCliente,
  tipoDeVuelta,
  urlDeVuelta,
  validarPedido,
  verificadorPkceValido,
  vueltaDeclarada,
  type ParametrosDelPedido,
} from "./oauth";
import { pedidoGuardado } from "./pedido-guardado";

const D = direccionesDeNexus("https://nexus.smarteamcr.com/");
const VERIFIER = "a".repeat(20) + "-._~" + "B".repeat(30);
const CHALLENGE = createHash("sha256").update(VERIFIER).digest("base64url");
const CIMD = "https://claude.ai/oauth/claude-code-client-metadata";

const pedido = (extra: ParametrosDelPedido = {}): ParametrosDelPedido => ({
  client_id: CLIENTE_CLAUDE,
  redirect_uri: "https://claude.ai/api/mcp/auth_callback",
  response_type: "code",
  code_challenge: CHALLENGE,
  code_challenge_method: "S256",
  state: "estado-123",
  scope: "nexus.leer",
  resource: "https://nexus.smarteamcr.com/api/mcp",
  ...extra,
});

describe("las direcciones y los metadatos", () => {
  it("el emisor es la raíz sin barra y el recurso es /api/mcp", () => {
    expect(D).toEqual({ emisor: "https://nexus.smarteamcr.com", recurso: "https://nexus.smarteamcr.com/api/mcp" });
  });

  it("el servidor anuncia lo que Claude exige: S256, clientes públicos, la identidad publicada, iss", () => {
    const m = metadatosDelServidor(D);
    expect(m.issuer).toBe(D.emisor);
    expect(m.code_challenge_methods_supported).toEqual(["S256"]);
    expect(m.token_endpoint_auth_methods_supported).toEqual(["none"]);
    expect(m.client_id_metadata_document_supported).toBe(true);
    expect(m.authorization_response_iss_parameter_supported).toBe(true);
    expect(m.scopes_supported).toEqual(["nexus.leer", "nexus.guardar"]);
  });

  it("el recurso nombra a Nexus y a su único emisor", () => {
    expect(metadatosDelRecurso(D)).toMatchObject({ resource: D.recurso, authorization_servers: [D.emisor], scopes_supported: ["nexus.leer", "nexus.guardar"] });
  });

  it("⛔ un resource que no es Nexus no sirve; ausente o con barra final, sí", () => {
    expect(recursoEsNexus("https://otro.com/api/mcp", D)).toBe(false);
    expect(recursoEsNexus("https://nexus.smarteamcr.com", D)).toBe(false);
    expect(recursoEsNexus("https://nexus.smarteamcr.com/api/mcp/", D)).toBe(true);
    expect(recursoEsNexus(undefined, D)).toBe(true);
  });
});

describe("⛔ las direcciones de vuelta: solo las de Claude", () => {
  it("las de la nube, exactas; la local de Claude Code con cualquier puerto", () => {
    expect(tipoDeVuelta("https://claude.ai/api/mcp/auth_callback")).toBe("claude");
    expect(tipoDeVuelta("https://claude.com/api/mcp/auth_callback")).toBe("claude");
    expect(tipoDeVuelta("http://localhost:53122/callback")).toBe("local");
    expect(tipoDeVuelta("http://127.0.0.1:9/callback")).toBe("local");
  });

  it("nada más", () => {
    for (const u of [
      "https://claude.ai/api/mcp/auth_callback?x=1",
      "https://claude.ai.evil.com/api/mcp/auth_callback",
      "http://claude.ai/api/mcp/auth_callback",
      "https://evil.com/api/mcp/auth_callback",
      "http://localhost:3000/otra",
      "http://localhost.evil.com/callback",
      "https://localhost/callback",
      "http://user:pw@localhost/callback",
      "no es una url",
    ]) {
      expect(tipoDeVuelta(u), u).toBeNull();
    }
  });

  it("la vuelta tiene que estar declarada por el cliente (la local, sin mirar el puerto)", () => {
    expect(vueltaDeclarada("http://localhost:4000/callback", ["http://localhost/callback"])).toBe(true);
    expect(vueltaDeclarada("http://127.0.0.1:4000/callback", ["http://localhost/callback"])).toBe(false);
    expect(vueltaDeclarada("https://claude.ai/api/mcp/auth_callback", ["https://claude.com/api/mcp/auth_callback"])).toBe(false);
  });
});

describe("⛔ los clientes: una lista cerrada", () => {
  it("la identidad publicada solo de claude.ai o claude.com, por https y con ruta", () => {
    expect(esIdentidadPublicadaDeClaude(CIMD)).toBe(true);
    expect(esIdentidadPublicadaDeClaude("https://claude.com/x.json")).toBe(true);
    expect(esIdentidadPublicadaDeClaude("https://claude.ai/")).toBe(false);
    expect(esIdentidadPublicadaDeClaude("http://claude.ai/x")).toBe(false);
    expect(esIdentidadPublicadaDeClaude("https://claude.ai:8443/x")).toBe(false);
    expect(esIdentidadPublicadaDeClaude("https://evil.com/claude.ai/x")).toBe(false);
    expect(esIdentidadPublicadaDeClaude("https://claude.ai.evil.com/x")).toBe(false);
    expect(esIdentidadPublicadaDeClaude("https://127.0.0.1/x")).toBe(false);
  });

  it("el documento tiene que decir su propio id y sus vueltas, y ser de un cliente público", () => {
    expect(leerDocumentoDelCliente(CIMD, { client_id: CIMD, redirect_uris: ["http://localhost/callback"] })).toEqual({ clientId: CIMD, vueltas: ["http://localhost/callback"] });
    expect(leerDocumentoDelCliente(CIMD, { client_id: "https://claude.ai/otro", redirect_uris: ["http://localhost/callback"] })).toBeNull();
    expect(leerDocumentoDelCliente(CIMD, { client_id: CIMD, redirect_uris: [] })).toBeNull();
    expect(leerDocumentoDelCliente(CIMD, { client_id: CIMD, redirect_uris: ["x"], token_endpoint_auth_method: "client_secret_basic" })).toBeNull();
    expect(leerDocumentoDelCliente(CIMD, "no")).toBeNull();
  });

  it("el registro automático da uno de dos ids fijos, y nada a otra vuelta", () => {
    expect(registrarCliente({ redirect_uris: ["https://claude.ai/api/mcp/auth_callback"], token_endpoint_auth_method: "none" })).toMatchObject({ ok: true, clientId: CLIENTE_CLAUDE, nombre: "Claude" });
    expect(registrarCliente({ redirect_uris: ["http://localhost:1234/callback"] })).toMatchObject({ ok: true, clientId: CLIENTE_CLAUDE_CODE, nombre: "Claude Code" });
    expect(registrarCliente({ redirect_uris: ["https://evil.com/cb"] })).toMatchObject({ ok: false, error: "invalid_redirect_uri" });
    expect(registrarCliente({ redirect_uris: ["https://claude.ai/api/mcp/auth_callback", "https://evil.com/cb"] })).toMatchObject({ ok: false });
    expect(registrarCliente({ redirect_uris: ["https://claude.ai/api/mcp/auth_callback", "http://localhost/callback"] })).toMatchObject({ ok: false });
    expect(registrarCliente({ redirect_uris: ["https://claude.ai/api/mcp/auth_callback"], token_endpoint_auth_method: "client_secret_post" })).toMatchObject({ ok: false });
    expect(registrarCliente(null)).toMatchObject({ ok: false });
  });
});

describe("validarPedido", () => {
  const conocido = clienteDelRegistro(CLIENTE_CLAUDE);

  it("un pedido bien armado pasa, con su alcance, su state y el host que muestra la pantalla", () => {
    const v = validarPedido(pedido(), conocido, D);
    expect(v).toMatchObject({ ok: true, pedido: { clientId: CLIENTE_CLAUDE, nombreDelCliente: "Claude", alcances: ["nexus.leer", "nexus.guardar"], state: "estado-123", hostDeLaVuelta: "claude.ai", recurso: D.recurso } });
  });

  it("⛔ un cliente que no es de Claude, o una vuelta que no es la suya, se MUESTRA y no se manda a ningún lado", () => {
    expect(validarPedido(pedido({ client_id: "otro" }), null, D)).toMatchObject({ ok: false, mostrar: expect.any(String) });
    expect(validarPedido(pedido({ redirect_uri: "https://evil.com/cb" }), conocido, D)).toMatchObject({ ok: false, mostrar: expect.any(String) });
    expect(validarPedido(pedido({ redirect_uri: "http://localhost:3000/callback" }), conocido, D)).toMatchObject({ ok: false, mostrar: expect.any(String) });
    expect(validarPedido(pedido({ client_id: CLIENTE_CLAUDE_CODE }), clienteDelRegistro(CLIENTE_CLAUDE_CODE), D)).toMatchObject({ ok: false, mostrar: expect.any(String) });
  });

  it("⛔ sin PKCE S256, otro response_type, otro recurso u otro alcance: vuelve a Claude con el error", () => {
    expect(validarPedido(pedido({ code_challenge: undefined }), conocido, D)).toMatchObject({ ok: false, error: "invalid_request" });
    expect(validarPedido(pedido({ code_challenge_method: "plain" }), conocido, D)).toMatchObject({ ok: false, error: "invalid_request" });
    expect(validarPedido(pedido({ response_type: "token" }), conocido, D)).toMatchObject({ ok: false, error: "unsupported_response_type" });
    expect(validarPedido(pedido({ resource: "https://otro.com/mcp" }), conocido, D)).toMatchObject({ ok: false, error: "invalid_target", state: "estado-123" });
    expect(validarPedido(pedido({ scope: "nexus.leer nexus.borrar" }), conocido, D)).toMatchObject({ ok: false, error: "invalid_scope" });
    expect(validarPedido(pedido({ scope: "nexus.leer nexus.guardar" }), conocido, D)).toMatchObject({ ok: true, pedido: { alcances: ["nexus.leer", "nexus.guardar"] } });
  });

  it("sin alcance, los dos; offline_access se ignora", () => {
    expect(validarPedido(pedido({ scope: undefined }), conocido, D)).toMatchObject({ ok: true, pedido: { alcances: ["nexus.leer", "nexus.guardar"] } });
    expect(validarPedido(pedido({ scope: "nexus.leer offline_access" }), conocido, D)).toMatchObject({ ok: true, pedido: { alcances: ["nexus.leer", "nexus.guardar"] } });
  });

  it("⛔ con la identidad publicada, la vuelta tiene que estar en SU documento (y ser de Claude)", () => {
    const soloLocal = { clientId: CIMD, vueltas: ["http://localhost/callback"] };
    expect(validarPedido(pedido({ client_id: CIMD }), soloLocal, D)).toMatchObject({ ok: false, mostrar: expect.any(String) });
    const conOtra = { clientId: CIMD, vueltas: ["https://evil.com/cb"] };
    expect(validarPedido(pedido({ client_id: CIMD, redirect_uri: "https://evil.com/cb" }), conOtra, D)).toMatchObject({ ok: false, mostrar: expect.any(String) });
  });

  it("Claude Code sin su documento: dice que no se pudo verificar, no que la vuelta está mal", () => {
    const sinDoc = { clientId: CIMD, vueltas: ["https://claude.ai/api/mcp/auth_callback"], sinDocumento: true };
    expect(validarPedido(pedido({ client_id: CIMD, redirect_uri: "http://localhost:5000/callback" }), sinDoc, D)).toEqual({
      ok: false,
      mostrar: "Nexus no pudo verificar la identidad de Claude Code. Vuelve a intentarlo en un minuto.",
    });
    expect(validarPedido(pedido({ client_id: CIMD }), sinDoc, D)).toMatchObject({ ok: true, pedido: { nombreDelCliente: "Claude" } });
  });

  it("Claude Code por su identidad publicada vuelve a su puerto local", () => {
    const v = validarPedido(pedido({ client_id: CIMD, redirect_uri: "http://localhost:51515/callback" }), { clientId: CIMD, vueltas: ["http://localhost/callback"] }, D);
    expect(v).toMatchObject({ ok: true, pedido: { nombreDelCliente: "Claude Code", tipoDeVuelta: "local", hostDeLaVuelta: "localhost:51515" } });
  });
});

describe("PKCE, huellas y la vuelta", () => {
  it("el verificador corresponde al challenge S256; otro no", () => {
    expect(verificadorPkceValido(VERIFIER, CHALLENGE)).toBe(true);
    expect(verificadorPkceValido(`${VERIFIER}x`, CHALLENGE)).toBe(false);
    expect(verificadorPkceValido("corto", CHALLENGE)).toBe(false);
    expect(verificadorPkceValido(VERIFIER, null)).toBe(false);
  });

  it("la huella no es el token", () => {
    expect(huellaDe("abc")).toMatch(/^[0-9a-f]{64}$/);
    expect(huellaDe("abc")).not.toContain("abc");
  });

  it("la vuelta lleva el código, el state y el iss", () => {
    const u = new URL(urlDeVuelta("https://claude.ai/api/mcp/auth_callback", { code: "c1", state: "s1", nada: null }, D.emisor));
    expect(Object.fromEntries(u.searchParams)).toEqual({ code: "c1", state: "s1", iss: D.emisor });
  });
});

describe("el pedido guardado durante el login", () => {
  it("se queda solo con las claves de OAuth", () => {
    expect(pedidoGuardado("?client_id=a&redirect_uri=https%3A%2F%2Fclaude.ai%2Fx&next=//evil.com&otra=1")).toBe("client_id=a&redirect_uri=https%3A%2F%2Fclaude.ai%2Fx");
  });

  it("nada, o algo demasiado largo, no se guarda", () => {
    expect(pedidoGuardado("")).toBeNull();
    expect(pedidoGuardado("?x=1")).toBeNull();
    expect(pedidoGuardado(`?state=${"a".repeat(5000)}`)).toBeNull();
  });
});
