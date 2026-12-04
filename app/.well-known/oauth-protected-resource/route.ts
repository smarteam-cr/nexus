/**
 * /.well-known/oauth-protected-resource — los metadatos del recurso protegido (RFC 9728) del conector de Claude: qué
 * recurso es (/api/mcp), quién emite sus tokens (Nexus) y con qué alcance. Público (middleware.ts). Ver
 * lib/conector-claude/oauth.ts.
 */
import { direccionesDeLaPuerta } from "@/lib/conector-claude/direcciones-server";
import { metadatosDelRecurso } from "@/lib/conector-claude/oauth";
import { metadatos, preflight } from "@/lib/conector-claude/respuestas";

export const dynamic = "force-dynamic";

export function GET(req: Request) {
  return metadatos(metadatosDelRecurso(direccionesDeLaPuerta(req)));
}

export const OPTIONS = preflight;
