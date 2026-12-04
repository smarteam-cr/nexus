/**
 * lib/conector-claude/oauth.ts — las reglas de la puerta OAuth propia de Nexus para el conector de Claude (fase 1,
 * docs/plan-conector-claude.md › 2.2). PURO: la prueba es ./oauth.test.ts.
 *
 * El protocolo es el de la autorización de MCP (spec 2025-11-25 y 2026-07-28, leídas el 3 dic): OAuth 2.1 con código
 * de autorización y PKCE (solo S256), el parámetro `resource` (RFC 8707: el token sale PARA Nexus y nada más),
 * metadatos del recurso protegido (RFC 9728) y del servidor de autorización (RFC 8414), `iss` en la vuelta (RFC 9207),
 * y clientes públicos (`token_endpoint_auth_method: none`). Lo que es de Nexus:
 *
 *  - **Clientes de una lista cerrada.** Solo Claude. Por su identidad publicada (un documento de metadatos en
 *    claude.ai o claude.com, que se baja y se verifica: ./cliente-oauth-server.ts) o por el registro automático (DCR),
 *    que acá NO guarda nada: si todas las direcciones de vuelta son las de Claude, devuelve uno de dos ids fijos
 *    («nexus-claude» para claude.ai, la app de escritorio y el teléfono; «nexus-claude-code» para la vuelta local de
 *    Claude Code). Cualquier otra dirección de vuelta se rechaza, también si el documento de Claude la nombrara.
 *  - **Dos alcances:** `nexus.leer` y, desde el 2026-12-04, `nexus.guardar` (las herramientas que escriben). Se dan
 *    siempre los dos: lo que la persona puede hacer lo decide su celda y cada herramienta, no el alcance.
 *  - **Vidas:** el código, 60 s; el acceso, 1 hora; el refresco, 30 días desde el último uso (se renueva cada vez).
 *  - **Tokens opacos**, al azar (32 bytes), guardados solo como huella sha256.
 */
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

export const ALCANCE_LEER = "nexus.leer";
/** Guardar en Nexus desde Claude (fase 3, 2026-12-04): notas, reuniones al contexto de un documento, generar un documento. */
export const ALCANCE_GUARDAR = "nexus.guardar";
export const ALCANCES_QUE_HAY = [ALCANCE_LEER, ALCANCE_GUARDAR] as const;

export const VIDA_DEL_CODIGO_S = 60;
export const VIDA_DEL_ACCESO_S = 3_600;
export const VIDA_DEL_REFRESCO_S = 30 * 86_400;

/** Las direcciones de vuelta de Claude en la nube (claude.ai, la app de escritorio, el teléfono). */
export const VUELTAS_DE_CLAUDE = ["https://claude.ai/api/mcp/auth_callback", "https://claude.com/api/mcp/auth_callback"] as const;
/**
 * Los dueños de la identidad publicada de Claude: el documento solo se baja de estos dominios (o de un subdominio suyo).
 * Anthropic publica la de Claude Code (https://claude.ai/oauth/claude-code-client-metadata) pero no la de claude.ai
 * (documentación leída el 4 dic): por eso los tres dominios de Anthropic y no una lista de direcciones.
 */
export const HOSTS_DE_LA_IDENTIDAD_DE_CLAUDE = ["claude.ai", "claude.com", "anthropic.com"] as const;

const esDeUnHostDeClaude = (host: string) => (HOSTS_DE_LA_IDENTIDAD_DE_CLAUDE as readonly string[]).some((h) => host === h || host.endsWith(`.${h}`));

/** Los ids que da el registro automático (sin guardar nada: lo que distingue a cada uno es su dirección de vuelta). */
export const CLIENTE_CLAUDE = "nexus-claude";
export const CLIENTE_CLAUDE_CODE = "nexus-claude-code";

export type TipoDeVuelta = "claude" | "local";

/** La vuelta local de Claude Code: `http://localhost:<puerto>/callback` o con 127.0.0.1. Cualquier puerto (RFC 8252 7.3). */
export function esVueltaLocal(uri: string): boolean {
  let u: URL;
  try {
    u = new URL(uri);
  } catch {
    return false;
  }
  return u.protocol === "http:" && (u.hostname === "localhost" || u.hostname === "127.0.0.1") && u.pathname === "/callback" && !u.search && !u.hash && !u.username && !u.password;
}

/** ¿Es una dirección de vuelta que Nexus acepta? Las de Claude, exactas, o la local de Claude Code. */
export function tipoDeVuelta(uri: string): TipoDeVuelta | null {
  if ((VUELTAS_DE_CLAUDE as readonly string[]).includes(uri)) return "claude";
  if (esVueltaLocal(uri)) return "local";
  return null;
}

/** ¿Esta vuelta está entre las del documento del cliente? Exacta, o la local con cualquier puerto (RFC 8252 7.3). */
export function vueltaDeclarada(uri: string, declaradas: readonly string[]): boolean {
  if (declaradas.includes(uri)) return true;
  if (!esVueltaLocal(uri)) return false;
  const pedida = new URL(uri);
  return declaradas.some((d) => {
    if (!esVueltaLocal(d)) return false;
    const x = new URL(d);
    return x.hostname === pedida.hostname && x.pathname === pedida.pathname;
  });
}

export const nombreDelCliente = (t: TipoDeVuelta) => (t === "local" ? "Claude Code" : "Claude");

/** ¿El `client_id` es una URL de la identidad publicada de Claude? (https, host de la lista, con ruta). */
export function esIdentidadPublicadaDeClaude(clientId: string): boolean {
  let u: URL;
  try {
    u = new URL(clientId);
  } catch {
    return false;
  }
  return (
    u.protocol === "https:" &&
    esDeUnHostDeClaude(u.hostname) &&
    !u.port &&
    u.pathname.length > 1 &&
    !u.search &&
    !u.hash &&
    !u.username &&
    !u.password
  );
}

/** Lo que dice el documento de la identidad publicada, ya validado (o lo que dice el registro de los ids fijos). */
export interface ClienteConocido {
  clientId: string;
  /** Las vueltas que declara. */
  vueltas: readonly string[];
  /** Su documento no se pudo bajar: vale solo con las vueltas de Claude en la nube (./cliente-oauth-server.ts). */
  sinDocumento?: boolean;
}

/** Los dos clientes del registro automático: no se guardan, se reconocen por el id. */
export function clienteDelRegistro(clientId: string): ClienteConocido | null {
  if (clientId === CLIENTE_CLAUDE) return { clientId, vueltas: VUELTAS_DE_CLAUDE };
  if (clientId === CLIENTE_CLAUDE_CODE) return { clientId, vueltas: ["http://localhost/callback", "http://127.0.0.1/callback"] };
  return null;
}

/** Valida el documento de la identidad publicada (CIMD): JSON con su propio `client_id` y sus `redirect_uris`. */
export function leerDocumentoDelCliente(clientId: string, json: unknown): ClienteConocido | null {
  if (!json || typeof json !== "object" || Array.isArray(json)) return null;
  const d = json as Record<string, unknown>;
  if (d.client_id !== clientId) return null;
  if (!Array.isArray(d.redirect_uris) || !d.redirect_uris.length || !d.redirect_uris.every((x) => typeof x === "string")) return null;
  // Un documento que pide un secreto no es de un cliente público: la puerta no maneja secretos.
  if (d.token_endpoint_auth_method !== undefined && d.token_endpoint_auth_method !== "none") return null;
  return { clientId, vueltas: d.redirect_uris as string[] };
}

/** El registro automático (DCR, RFC 7591): devuelve el id fijo que corresponde, o el error. Sin guardar nada. */
export function registrarCliente(cuerpo: unknown): { ok: true; clientId: string; vueltas: string[]; nombre: string } | { ok: false; error: string; descripcion: string } {
  const d = cuerpo && typeof cuerpo === "object" && !Array.isArray(cuerpo) ? (cuerpo as Record<string, unknown>) : null;
  if (!d) return { ok: false, error: "invalid_client_metadata", descripcion: "El cuerpo tiene que ser un objeto JSON." };
  const metodo = d.token_endpoint_auth_method;
  if (metodo !== undefined && metodo !== "none") return { ok: false, error: "invalid_client_metadata", descripcion: "Solo clientes públicos (token_endpoint_auth_method none)." };
  const vueltas = d.redirect_uris;
  if (!Array.isArray(vueltas) || !vueltas.length || !vueltas.every((x) => typeof x === "string")) {
    return { ok: false, error: "invalid_redirect_uri", descripcion: "Faltan las redirect_uris." };
  }
  const tipos = new Set(vueltas.map((v) => tipoDeVuelta(v as string)));
  if (tipos.has(null) || tipos.size !== 1) return { ok: false, error: "invalid_redirect_uri", descripcion: "Este servidor solo acepta las direcciones de vuelta de Claude." };
  const tipo = [...tipos][0] as TipoDeVuelta;
  return { ok: true, clientId: tipo === "local" ? CLIENTE_CLAUDE_CODE : CLIENTE_CLAUDE, vueltas: vueltas as string[], nombre: nombreDelCliente(tipo) };
}

/** Las direcciones públicas de Nexus que usa la puerta: el emisor y el recurso. */
export interface DireccionesDeNexus {
  /** El emisor (issuer): la raíz pública de Nexus, sin barra final. */
  emisor: string;
  /** El recurso protegido: la dirección del conector. */
  recurso: string;
}

export function direccionesDeNexus(raiz: string): DireccionesDeNexus {
  const emisor = raiz.trim().replace(/\/+$/, "");
  return { emisor, recurso: `${emisor}/api/mcp` };
}

/** ¿Este `resource` es Nexus? Exacto, o con una barra final de más. Ausente: un cliente viejo; el token igual sale para Nexus. */
export function recursoEsNexus(resource: string | null | undefined, d: DireccionesDeNexus): boolean {
  if (resource === null || resource === undefined || resource === "") return true;
  return resource.replace(/\/+$/, "") === d.recurso;
}

/** Los metadatos del servidor de autorización (RFC 8414). */
export function metadatosDelServidor(d: DireccionesDeNexus) {
  return {
    issuer: d.emisor,
    authorization_endpoint: `${d.emisor}/oauth/authorize`,
    token_endpoint: `${d.emisor}/oauth/token`,
    registration_endpoint: `${d.emisor}/oauth/register`,
    revocation_endpoint: `${d.emisor}/oauth/revoke`,
    scopes_supported: [...ALCANCES_QUE_HAY],
    response_types_supported: ["code"],
    response_modes_supported: ["query"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    token_endpoint_auth_methods_supported: ["none"],
    revocation_endpoint_auth_methods_supported: ["none"],
    code_challenge_methods_supported: ["S256"],
    client_id_metadata_document_supported: true,
    authorization_response_iss_parameter_supported: true,
  };
}

/** Los metadatos del recurso protegido (RFC 9728). */
export function metadatosDelRecurso(d: DireccionesDeNexus) {
  return {
    resource: d.recurso,
    authorization_servers: [d.emisor],
    scopes_supported: [...ALCANCES_QUE_HAY],
    bearer_methods_supported: ["header"],
    resource_name: "Nexus (Smarteam)",
  };
}

/** Un pedido de autorización ya validado: lo que se muestra en la pantalla de permiso y lo que se guarda al permitir. */
export interface PedidoDeAutorizacion {
  clientId: string;
  nombreDelCliente: string;
  redirectUri: string;
  tipoDeVuelta: TipoDeVuelta;
  /** El host de la vuelta: la pantalla de permiso lo muestra (la spec lo exige con la identidad publicada). */
  hostDeLaVuelta: string;
  codeChallenge: string;
  state: string | null;
  alcances: string[];
  recurso: string;
}

export type ResultadoDelPedido =
  | { ok: true; pedido: PedidoDeAutorizacion }
  /** No se puede volver a Claude (el cliente o la vuelta no sirven): se muestra en Nexus. */
  | { ok: false; mostrar: string }
  /** Se vuelve a Claude con el error de OAuth. */
  | { ok: false; volverA: string; error: string; descripcion: string; state: string | null };

/** Los parámetros del pedido, como llegan en la URL de /oauth/authorize. */
export type ParametrosDelPedido = Record<string, string | undefined>;

const CHALLENGE = /^[A-Za-z0-9\-._~]{43,128}$/;

/**
 * Valida un pedido de /oauth/authorize. `cliente` es lo que se supo del `client_id` (el registro o el documento ya
 * bajado), o null si no es de Claude. El orden importa: mientras el cliente o la vuelta no estén validados, el error se
 * MUESTRA en Nexus y nunca se manda a una dirección que no se verificó (RFC 6749 4.1.2.1).
 */
export function validarPedido(p: ParametrosDelPedido, cliente: ClienteConocido | null, d: DireccionesDeNexus): ResultadoDelPedido {
  const clientId = p.client_id?.trim() ?? "";
  if (!clientId) return { ok: false, mostrar: "Al pedido le falta decir quién se conecta (client_id)." };
  if (!cliente || cliente.clientId !== clientId) return { ok: false, mostrar: "Nexus no reconoce a quien pide conectarse: solo se conecta con Claude." };
  const redirectUri = p.redirect_uri ?? "";
  const tipo = tipoDeVuelta(redirectUri);
  // Claude Code sin su documento: la causa es que no se pudo verificar, no la vuelta (y en un minuto se reintenta).
  if (cliente.sinDocumento && tipo === "local") return { ok: false, mostrar: "Nexus no pudo verificar la identidad de Claude Code. Vuelve a intentarlo en un minuto." };
  if (!tipo || !vueltaDeclarada(redirectUri, cliente.vueltas)) return { ok: false, mostrar: "Nexus solo le devuelve la conexión a Claude, y este pedido quiere volver a otro lado." };
  // Las vueltas del registro son de un tipo cada una: «nexus-claude» no puede volver a una local, ni al revés.
  if (clientId === CLIENTE_CLAUDE && tipo !== "claude") return { ok: false, mostrar: "Nexus solo le devuelve la conexión a Claude, y este pedido quiere volver a otro lado." };
  if (clientId === CLIENTE_CLAUDE_CODE && tipo !== "local") return { ok: false, mostrar: "Nexus solo le devuelve la conexión a Claude, y este pedido quiere volver a otro lado." };

  const state = p.state ?? null;
  const volver = (error: string, descripcion: string): ResultadoDelPedido => ({ ok: false, volverA: redirectUri, error, descripcion, state });
  if (p.response_type !== "code") return volver("unsupported_response_type", "Solo response_type=code.");
  if (!p.code_challenge || !CHALLENGE.test(p.code_challenge)) return volver("invalid_request", "Falta el code_challenge (PKCE).");
  if (p.code_challenge_method !== "S256") return volver("invalid_request", "Solo code_challenge_method=S256.");
  if (!recursoEsNexus(p.resource, d)) return volver("invalid_target", "Este servidor solo emite tokens para Nexus.");
  // `offline_access` lo suman algunos clientes para pedir el refresco: el refresco sale igual, se ignora.
  const pedidos = (p.scope ?? "").split(/\s+/).filter((s) => s && s !== "offline_access");
  const desconocidos = pedidos.filter((s) => !(ALCANCES_QUE_HAY as readonly string[]).includes(s));
  if (desconocidos.length) return volver("invalid_scope", `Alcance desconocido: ${desconocidos.join(" ")}.`);
  return {
    ok: true,
    pedido: {
      clientId,
      nombreDelCliente: nombreDelCliente(tipo),
      redirectUri,
      tipoDeVuelta: tipo,
      hostDeLaVuelta: new URL(redirectUri).host,
      codeChallenge: p.code_challenge,
      state,
      // Siempre los dos (RFC 6749 3.3 deja dar otro alcance que el pedido; la respuesta del token lo dice): la ruta exige los
      // dos, y una conexión solo para leer quedaría aceptada e inútil. Lo que la persona puede hacer lo deciden su celda y
      // cada herramienta.
      alcances: [...ALCANCES_QUE_HAY],
      recurso: d.recurso,
    },
  };
}

/** La URL de vuelta a Claude con los parámetros (el código, o el error), y siempre `iss` (RFC 9207). */
export function urlDeVuelta(redirectUri: string, parametros: Record<string, string | null | undefined>, emisor: string): string {
  const u = new URL(redirectUri);
  for (const [k, v] of Object.entries(parametros)) if (v !== null && v !== undefined) u.searchParams.set(k, v);
  u.searchParams.set("iss", emisor);
  return u.toString();
}

/** Un token al azar: 32 bytes en base64url. */
export const tokenAlAzar = () => randomBytes(32).toString("base64url");

/** La huella con que se guarda y se busca un token o un código. */
export const huellaDe = (token: string) => createHash("sha256").update(token, "utf8").digest("hex");

/** PKCE S256: base64url(sha256(verifier)) === challenge. El verifier, de 43 a 128 caracteres válidos. */
export function verificadorPkceValido(verifier: string | null | undefined, challenge: string | null | undefined): boolean {
  if (!verifier || !challenge || !CHALLENGE.test(verifier)) return false;
  const calculado = Buffer.from(createHash("sha256").update(verifier, "ascii").digest("base64url"));
  const esperado = Buffer.from(challenge);
  return calculado.length === esperado.length && timingSafeEqual(calculado, esperado);
}

/** Un error del endpoint de tokens (RFC 6749 5.2). */
export interface ErrorDeToken {
  error: "invalid_request" | "invalid_grant" | "invalid_client" | "unsupported_grant_type" | "invalid_scope" | "invalid_target";
  error_description: string;
}
