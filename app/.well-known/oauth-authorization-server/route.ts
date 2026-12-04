/**
 * /.well-known/oauth-authorization-server — los metadatos del servidor de autorización (RFC 8414) de la puerta propia de
 * Nexus para el conector de Claude. Público (middleware.ts). Ver lib/conector-claude/oauth.ts.
 */
import { direccionesDeLaPuerta } from "@/lib/conector-claude/direcciones-server";
import { metadatosDelServidor } from "@/lib/conector-claude/oauth";
import { metadatos, preflight } from "@/lib/conector-claude/respuestas";

export const dynamic = "force-dynamic";

export function GET(req: Request) {
  return metadatos(metadatosDelServidor(direccionesDeLaPuerta(req)));
}

export const OPTIONS = preflight;
