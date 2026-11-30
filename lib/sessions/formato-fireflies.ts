/**
 * lib/sessions/formato-fireflies.ts — la transcripción exportada de Fireflies, a la forma de una de Meet. PURO y
 * client-safe (sin imports).
 *
 * Caso real (2026-11-30, Líneas Hospitalarias): la reunión del 27 nov fue por Zoom y su transcripción se pegó desde una
 * exportación de Fireflies. Su forma es otra:
 *
 *     Propuesta CRM HubSpot + Lineas Hospitalarias | HubSpot/Smarteam
 *     undefined undefined
 *     Recorded on Nov 27, 2026 via , 47m
 *     Participants
 *     HubSpot
 *     Nicolas Ferrero, Lead Account Executive
 *     …
 *     Transcript
 *     0:00 | Elías
 *     No había visto que ya estaba aquí...
 *
 * Todo lo que parte una transcripción en turnos (lib/sessions/conversacion.ts › `comprimirConversacion`) espera «Nombre:
 * lo que dijo» en una línea. Con «m:ss | Nombre» y el texto en la línea siguiente no salía NI UN turno: la reunión no
 * contaba para el Resumen de La escala, que descartó todas sus piezas «sin una cita que esté en la reunión».
 *
 * `normalizarFireflies` la pasa a «Nombre: texto», un turno por línea, y deja afuera la cabecera (el título, «undefined
 * undefined», «Recorded on…», los participantes). Fireflies escribe solo el nombre de pila en cada turno («Nicolas»): si en
 * su lista de participantes ese nombre es de UNA sola persona, el turno lleva su nombre completo («Nicolas Ferrero»), así
 * se reconoce a la gente del equipo y a la de otra empresa por su correo. Los grupos de empresa de esa lista NO se usan:
 * vienen mal (en la del 27 nov, David Acevedo, del cliente, sale bajo «CR Smarteam S.A»). Un texto que no es de Fireflies
 * sale igual.
 */

/** «0:00 | Elías», «1:02:15 | Nicolas Ferrero». */
const TURNO_DE_FIREFLIES = /^(?:\d{1,2}:)?\d{1,2}:\d{2}\s*\|\s*(\S[^|]{0,59})$/;
/** Cuántas cabeceras de turno hacen falta para decir que es de Fireflies (una sola puede ser casualidad). */
const MIN_TURNOS = 2;
/** Un participante de la lista: «Nicolas Ferrero, Lead Account Executive». */
const PARTICIPANTE = /^([\p{L}][\p{L}'’.-]*(?:\s+[\p{L}][\p{L}'’.-]*){1,4}),\s*\S/u;
/** Los grupos y avisos de la lista que no son personas. */
const NO_ES_PERSONA = /notetaker|fireflies|^other$|^otros?$/i;

const sinTildes = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();

/** ¿Es una exportación de Fireflies? Por sus cabeceras de turno «m:ss | Nombre». */
export function esDeFireflies(texto: string): boolean {
  let n = 0;
  for (const l of texto.split(/\r?\n/)) {
    if (TURNO_DE_FIREFLIES.test(l.trim()) && ++n >= MIN_TURNOS) return true;
  }
  return false;
}

/** El nombre completo de cada nombre de pila que tiene UNA sola persona en la lista de participantes. */
function nombresCompletos(cabecera: readonly string[]): Map<string, string> {
  const porPila = new Map<string, Set<string>>();
  for (const l of cabecera) {
    const m = PARTICIPANTE.exec(l);
    if (!m || NO_ES_PERSONA.test(l)) continue;
    const completo = m[1].trim();
    const pila = sinTildes(completo.split(/\s+/)[0] ?? "");
    if (!pila) continue;
    porPila.set(pila, (porPila.get(pila) ?? new Set()).add(completo));
  }
  const out = new Map<string, string>();
  for (const [pila, nombres] of porPila) if (nombres.size === 1) out.set(pila, [...nombres][0]!);
  return out;
}

/** PURA. Ver el encabezado. */
export function normalizarFireflies(texto: string): string {
  if (!esDeFireflies(texto)) return texto;
  const lineas = texto.replace(/^﻿/, "").split(/\r?\n/).map((l) => l.trim());
  const primero = lineas.findIndex((l) => TURNO_DE_FIREFLIES.test(l));
  const completos = nombresCompletos(lineas.slice(0, primero));
  const turnos: { quien: string; partes: string[] }[] = [];
  for (const l of lineas.slice(primero)) {
    if (!l) continue;
    const m = TURNO_DE_FIREFLIES.exec(l);
    if (m) {
      const dicho = m[1].trim();
      // «Elías» con un solo Elías en la lista → su nombre completo; si no, como lo escribió Fireflies.
      const quien = dicho.includes(" ") ? dicho : (completos.get(sinTildes(dicho)) ?? dicho);
      const ultimo = turnos[turnos.length - 1];
      if (ultimo && ultimo.quien === quien) continue; // la misma persona sigue: sus líneas se juntan
      turnos.push({ quien, partes: [] });
      continue;
    }
    turnos[turnos.length - 1]?.partes.push(l);
  }
  return turnos
    .map((t) => ({ quien: t.quien, dicho: t.partes.join(" ").replace(/\s+/g, " ").trim() }))
    .filter((t) => t.dicho)
    .map((t) => `${t.quien}: ${t.dicho}`)
    .join("\n");
}
