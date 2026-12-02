/**
 * lib/business-cases/responsable-de-la-propuesta.ts — el contacto en Smarteam que cierra la propuesta, tal como lo ve el
 * cliente (link, PDF y lo subido). Puro: lo usan el chokepoint externo (lib/external/business-case-view.ts) y el servidor
 * que lo arma desde `TeamMember` (casos-a-la-propuesta-server.ts).
 *
 * Decisión de Elías del 2 dic (DECISIONS «La propuesta toma los casos aceptados…»): el contacto es quien lleva la
 * preventa y su CORREO SÍ se muestra al cliente. Solo salen nombre y correo: nada más del `TeamMember` cruza la frontera.
 */

export type ResponsableDeLaPropuesta = { nombre: string; correo: string | null };

/** Lee el responsable de un snapshot (o de una fila) sin confiar en su forma; null si no hay nombre. */
export function responsableParaElCliente(crudo: unknown): ResponsableDeLaPropuesta | null {
  if (!crudo || typeof crudo !== "object") return null;
  const r = crudo as { nombre?: unknown; correo?: unknown };
  const nombre = typeof r.nombre === "string" ? r.nombre.trim() : "";
  if (!nombre) return null;
  const correo = typeof r.correo === "string" ? r.correo.trim().toLowerCase() : "";
  return { nombre, correo: /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(correo) ? correo : null };
}
