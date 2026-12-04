/**
 * lib/conector-claude/alcance.ts — ¿esta conexión puede usar esta herramienta? PURO (la prueba es ./alcance.test.ts).
 *
 * Hoy la ruta (/api/mcp) ya exige los dos alcances a toda llamada. Esto es la segunda barrera: si algún día se afloja la
 * ruta (para no obligar a reconectar), una conexión con solo `nexus.leer` sigue sin poder usar una herramienta que escribe.
 */
import { ALCANCE_GUARDAR, ALCANCE_LEER } from "./oauth";

export function faltaElAlcance(h: { escribe?: boolean }, alcances: readonly string[]): string | null {
  if (!alcances.includes(ALCANCE_LEER)) return "Esta conexión no tiene permiso para leer Nexus. Vuelve a conectar Nexus en Claude.";
  if (h.escribe && !alcances.includes(ALCANCE_GUARDAR)) return "Esta conexión solo puede leer. Para guardar en Nexus, desconecta y vuelve a conectar Nexus en Claude.";
  return null;
}
