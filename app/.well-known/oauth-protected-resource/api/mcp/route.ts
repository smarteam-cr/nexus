/**
 * /.well-known/oauth-protected-resource/api/mcp — lo mismo que /.well-known/oauth-protected-resource, en la dirección
 * con la ruta del recurso (RFC 9728 §3.1): los clientes prueban esta primero.
 */
import { direccionesDeLaPuerta } from "@/lib/conector-claude/direcciones-server";
import { metadatosDelRecurso } from "@/lib/conector-claude/oauth";
import { metadatos, preflight } from "@/lib/conector-claude/respuestas";

export const dynamic = "force-dynamic";

export function GET(req: Request) {
  return metadatos(metadatosDelRecurso(direccionesDeLaPuerta(req)));
}

export const OPTIONS = preflight;
