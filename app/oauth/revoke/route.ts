/**
 * POST /oauth/revoke — la revocación de un token (RFC 7009) desde Claude: corta la conexión entera. Público
 * (middleware.ts); responde 200 aunque el token no exista (así lo pide el RFC).
 */
import { revocarPorToken } from "@/lib/conector-claude/conexiones-server";
import { formulario, json } from "@/lib/conector-claude/respuestas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const f = await formulario(req);
  try {
    await revocarPorToken(f.token, f.client_id);
  } catch (e) {
    console.error("[conector] /oauth/revoke falló:", e instanceof Error ? `${e.name}: ${e.message}` : String(e));
  }
  return json({});
}
