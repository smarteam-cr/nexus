/**
 * POST /oauth/token — el canje del código y el refresco de la puerta del conector de Claude (OAuth 2.1, clientes
 * públicos con PKCE). Público (middleware.ts): se autentica con el código y su verificador, o con el refresh_token. La
 * lógica, en lib/conector-claude/conexiones-server.ts.
 */
import { canjearCodigo, refrescar } from "@/lib/conector-claude/conexiones-server";
import { direccionesDeLaPuerta } from "@/lib/conector-claude/direcciones-server";
import { formulario, json } from "@/lib/conector-claude/respuestas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const f = await formulario(req);
  const { recurso } = direccionesDeLaPuerta(req);
  try {
    const r =
      f.grant_type === "authorization_code"
        ? await canjearCodigo({ code: f.code, clientId: f.client_id, redirectUri: f.redirect_uri, codeVerifier: f.code_verifier, resource: f.resource }, recurso)
        : f.grant_type === "refresh_token"
          ? await refrescar({ refreshToken: f.refresh_token, clientId: f.client_id, resource: f.resource }, recurso)
          : null;
    if (!r) return json({ error: "unsupported_grant_type", error_description: "Solo authorization_code y refresh_token." }, 400);
    if (!r.ok) return json(r.error, 400);
    return json(r.tokens);
  } catch (e) {
    console.error("[conector] /oauth/token falló:", e instanceof Error ? `${e.name}: ${e.message}` : String(e));
    return json({ error: "server_error", error_description: "No se pudo emitir el token." }, 500);
  }
}
