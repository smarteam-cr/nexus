/**
 * lib/exploraciones/luego-el-diagnostico.ts — si, después de leer, el servidor escribe el Diagnóstico de rendimiento (9 dic,
 * «Generar con Nexus» en un clic). Lo leen el servidor (agente.ts, que lo encadena), la ruta del agente (lo que ve la
 * pantalla de la corrida) y la pantalla (generar-el-diagnostico.ts, que espera el segundo paso).
 *
 * ⛔ Sin imports, a propósito: el servidor y la pantalla lo comparten, y un import de más entre los dos ya rompió el build de
 * producción con Turbopack (docs/KNOWN-ERRORS.md, 25 nov).
 */

/**
 * `true`: escribe el diagnóstico al terminar de leer. `"siPropone"` (revisión del 9 dic): solo si la lectura propuso algo;
 * es «Actualizar con Nexus» con todo al día, donde escribirlo otra vez sin nada nuevo pagaba un diagnóstico igual al que
 * ya estaba.
 */
export type LuegoElDiagnostico = true | "siPropone";

/** Lo guardado en los filtros de la corrida, si es un pedido válido. */
export function leerLuegoElDiagnostico(v: unknown): LuegoElDiagnostico | null {
  return v === true || v === "siPropone" ? v : null;
}

/**
 * Si el diagnóstico se escribe después de esta lectura. Mientras lee, sí (todavía no se sabe); al terminar con
 * `"siPropone"`, solo si propuso algo. Una lectura que falló no encadena nada (lo mira quien la encadena).
 */
export function seEscribeElDiagnostico(pedido: LuegoElDiagnostico | null, lectura: { estado: string; propuestos: number | null }): boolean {
  if (!pedido) return false;
  if (pedido === true || lectura.estado !== "DONE") return true;
  return (lectura.propuestos ?? 0) > 0;
}
