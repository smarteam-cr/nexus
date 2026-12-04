/**
 * POST /oauth/register — el registro automático de clientes (RFC 7591) de la puerta del conector de Claude. Público
 * (middleware.ts), pero CERRADO: solo acepta las direcciones de vuelta de Claude y no guarda nada; devuelve uno de dos
 * ids fijos (lib/conector-claude/oauth.ts › `registrarCliente`). Claude prefiere su identidad publicada; esto es para
 * cuando no la usa.
 */
import { registrarCliente } from "@/lib/conector-claude/oauth";
import { json } from "@/lib/conector-claude/respuestas";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  let cuerpo: unknown = null;
  try {
    cuerpo = JSON.parse((await req.text()).slice(0, 16_384));
  } catch {
    return json({ error: "invalid_client_metadata", error_description: "El cuerpo tiene que ser JSON." }, 400);
  }
  const r = registrarCliente(cuerpo);
  if (!r.ok) {
    // Para diagnosticar desde el servidor qué manda el cliente (las direcciones de vuelta son públicas).
    const vueltas = cuerpo && typeof cuerpo === "object" ? (cuerpo as { redirect_uris?: unknown }).redirect_uris : null;
    console.warn(`[conector] registro rechazado (${r.error}): redirect_uris=${JSON.stringify(vueltas)?.slice(0, 300)}`);
    return json({ error: r.error, error_description: r.descripcion }, 400);
  }
  return json(
    {
      client_id: r.clientId,
      client_id_issued_at: Math.floor(Date.now() / 1000),
      client_name: r.nombre,
      redirect_uris: r.vueltas,
      token_endpoint_auth_method: "none",
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
    },
    201,
  );
}
