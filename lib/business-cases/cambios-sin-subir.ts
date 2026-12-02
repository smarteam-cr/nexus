/**
 * lib/business-cases/cambios-sin-subir.ts — ¿el cliente ve la versión de la propuesta que se mira? PURO (lo usa el editor).
 */
import type { VersionMeta } from "@/components/business-cases/bc-workspace-shared";

/** Lo subido al cliente, según el servidor: cuándo (la hora del servidor, no la del navegador) y qué versión (null = no se sabe). */
export type SubidaAlCliente = { en: string; canvasId: string | null };

/**
 * ¿La versión que se mira tiene algo que el cliente no ve? (2026-12-02, Líneas Hospitalarias: «Volver a subir» quedaba
 * apagado aunque el borrador se había editado por otro camino). Sí cuando es OTRA versión que la subida, o cuando se editó
 * después de subir (por el editor, el chat, otra pestaña o un script). Sin subida, lo dice el «Sin subir» de siempre.
 */
export function cambiosSinSubirEnElServidor(
  canvasId: string,
  versiones: readonly Pick<VersionMeta, "canvasId" | "contentUpdatedAt">[],
  subida: SubidaAlCliente | null,
): boolean {
  if (!subida || !canvasId) return false;
  if (subida.canvasId && subida.canvasId !== canvasId) return true;
  const editada = versiones.find((v) => v.canvasId === canvasId)?.contentUpdatedAt;
  return !!editada && Date.parse(editada) > Date.parse(subida.en);
}
