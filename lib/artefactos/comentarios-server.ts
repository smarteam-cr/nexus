/**
 * lib/artefactos/comentarios-server.ts — escribir los COMENTARIOS POR SECCIÓN de una copia (lib/recorridos/comentarios.ts:
 * la entry `__comentarios` del Json `ProjectCanvas.sections`). SERVIDOR.
 *
 * Con la fila bloqueada mientras se lee y se escribe (lib/artefactos/copia-bloqueada-server.ts): en una mesa comentan varios
 * a la vez, y la regeneración marca los aplicados al terminar; sin el bloqueo, el último en escribir borraba lo del otro.
 * Solo toca esa entry y NO toca `contentUpdatedAt`: un comentario no es contenido del documento.
 */
import "server-only";
import { comentariosDe, type ComentarioDeSeccion } from "@/lib/recorridos/comentarios";
import { cambiarSectionsDeLaCopia } from "./copia-bloqueada-server";

/** Cambia la entry de comentarios con `cambiar` (que recibe el Json vigente y devuelve el nuevo). Devuelve los comentarios que quedaron. */
export async function cambiarComentarios(canvasId: string, cambiar: (sections: unknown) => unknown): Promise<ComentarioDeSeccion[]> {
  return comentariosDe(await cambiarSectionsDeLaCopia(canvasId, cambiar));
}
