/**
 * lib/canvas/diagnostico-contrato.ts — el ORDEN del diagnóstico es el de FUNDAUNA (2026-10-02).
 *
 * El contrato del diagnóstico es el informe que hizo Caroline Bersot para FUNDAUNA, y su orden es
 * parte del contrato: situación → objetivos → problema → desafío y política → cómo opera → … →
 * alcance. Un canvas nuevo nace en ese orden (`DIAGNOSTICO_CANVAS`), pero uno viejo conserva el suyo
 * —el reconcile respeta el orden vivo y solo inserta lo que falta—, así que al REGENERARLO se lo
 * lleva al contrato: las canónicas en su orden, después lo que no es del contrato (las secciones
 * retiradas, que quedan ocultas, y las que creó el equipo a mano) en el orden que traían, y el
 * cierre siempre último.
 *
 * Módulo PURO: lo usa el runner y se testea sin base.
 */

import { originalDeLaCopia } from "@/lib/landing/custom-sections";

const CIERRE = "cierre";

export function ordenDelContrato(existentes: readonly string[], canon: readonly string[]): string[] {
  const presentes = new Set(existentes);
  const enCanon = new Set(canon);
  /* La COPIA de una sección (2026-11-12, «Duplicar») va justo debajo de su original, como nació: el contrato ordena las
     canónicas y la copia las acompaña. Una copia cuya original ya no está queda con el resto. */
  const copiasDe = new Map<string, string[]>();
  for (const k of existentes) {
    const original = originalDeLaCopia(k);
    if (original && enCanon.has(original) && presentes.has(original) && original !== CIERRE) copiasDe.set(original, [...(copiasDe.get(original) ?? []), k]);
  }
  const acompanan = new Set([...copiasDe.values()].flat());
  const canonicas = canon.filter((k) => presentes.has(k) && k !== CIERRE).flatMap((k) => [k, ...(copiasDe.get(k) ?? [])]);
  const resto = existentes.filter((k) => !enCanon.has(k) && k !== CIERRE && !acompanan.has(k));
  // Una copia del desafío iría entre los dos: el enfoque queda pegado al desafío igual (2026-12-03).
  return conElEnfoqueDebajoDelDesafio([...canonicas, ...resto, ...(presentes.has(CIERRE) ? [CIERRE] : [])], "desafio", "politica_rectora");
}

/**
 * EL ENFOQUE VA PEGADO AL DESAFÍO (2026-12-03, Elías: «que siempre aparezca … después del desafío principal»). Medido ese
 * día en producción: en Cúprica, Cemaco, SmartAgro y Secure Title alguien subió el desafío arriba, junto a la portada, y
 * el enfoque quedó cuatro secciones más abajo. Con esta regla, mover el desafío arrastra al enfoque, y el enfoque no se
 * puede dejar lejos: queda siempre justo debajo. Sin una de las dos, el orden no cambia. Sirve para keys o para ids.
 */
export function conElEnfoqueDebajoDelDesafio<T>(orden: readonly T[], desafio: T | undefined, enfoque: T | undefined): T[] {
  if (desafio === undefined || enfoque === undefined || !orden.includes(desafio) || !orden.includes(enfoque)) return [...orden];
  const sin = orden.filter((x) => x !== enfoque);
  const i = sin.indexOf(desafio);
  return [...sin.slice(0, i + 1), enfoque, ...sin.slice(i + 1)];
}

/**
 * El texto de fábrica del cierre ANTES del contrato de FUNDAUNA: hablaba de pasar «del nivel actual al
 * que sigue» (la escala, que salió del diagnóstico). El cierre lo cura una persona y no se regenera,
 * así que los diagnósticos viejos lo seguían diciendo (visto en la prueba con FUNDAUNA, 2026-10-04).
 */
export const CIERRE_DE_FABRICA_VIEJO =
  "Con este diagnóstico sobre la mesa, el siguiente paso es la planificación: cómo pasamos del nivel actual al que sigue.";

/**
 * El cierre al día: si conserva el texto de fábrica VIEJO, tal cual, pasa al de hoy. Si alguien lo
 * cambió (aunque sea una coma), no se toca: es suyo. Devuelve la data nueva, o null si no hay nada que hacer.
 */
export function cierreAlDia(data: unknown, subheadDeHoy: string): Record<string, unknown> | null {
  if (!data || typeof data !== "object") return null;
  const d = data as Record<string, unknown>;
  if (typeof d.subhead !== "string" || d.subhead.trim() !== CIERRE_DE_FABRICA_VIEJO) return null;
  return { ...d, subhead: subheadDeHoy };
}
