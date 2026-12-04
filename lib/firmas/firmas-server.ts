/**
 * lib/firmas/firmas-server.ts — escribir una firma en la entry `__firmas` de una copia (lib/firmas/firmas.ts). SERVIDOR.
 * Con la fila bloqueada, como los comentarios: dos que firman a la vez no se pisan. No toca `contentUpdatedAt`.
 */
import "server-only";
import { cambiarSectionsDeLaCopia } from "@/lib/artefactos/copia-bloqueada-server";
import { conFirma, firmasDe, type Firma } from "./firmas";

export async function guardarFirma(canvasId: string, firma: Firma): Promise<Firma[]> {
  return firmasDe(await cambiarSectionsDeLaCopia(canvasId, (sections) => conFirma(sections, firma)));
}
