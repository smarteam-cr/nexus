/**
 * lib/artefactos/contexto-de-la-copia.ts — LO QUE ES DE CADA COPIA y no de su tipo (etapa V3b de docs/artefactos-plan.md;
 * Elías, 30 oct: «el contexto adicional es por artefacto»). PURO: lo usan el servidor y la pantalla.
 *
 *   · Las reuniones elegidas viven en la entry `__contexto` del Json `ProjectCanvas.sections`, como las instrucciones
 *     (`__doc`) y la plantilla (`__plantilla`): sin DDL, y al duplicar pasan solas.
 *   · Las notas, los archivos y las transcripciones pegadas son `NotaDeContexto` con la pieza `copia-<canvasId>`.
 *   · Las secciones de la plantilla que alguien borró viven en la entry `__quitadas`: regenerar no las devuelve.
 *   · Las reuniones de la EMPRESA que una persona sumó desde el buscador de las internas sin dueño (4 dic, el diseño de la
 *     integración) viven en la entry `__deLaEmpresa`: no son del proyecto (no tienen vínculo), así que se leen por el
 *     chokepoint de la empresa (`getClientSessions(clientId, { ids })`) y no por el del proyecto. Al sumarlas se adoptan
 *     para el cliente del proyecto (`prepararReunionParaElCliente`); una de otro cliente nunca entra.
 *
 * El documento de siempre de cada tipo sigue con sus columnas de `SessionProject` y su pieza: nada de esto lo toca.
 */

import { MAX_ELEGIDAS_A_LEER } from "@/lib/contexto/documento";

export const CLAVE_DEL_CONTEXTO = "__contexto";
export const CLAVE_DE_LAS_QUITADAS = "__quitadas";
export const CLAVE_DE_LAS_DE_LA_EMPRESA = "__deLaEmpresa";
/** Las reuniones que se pueden elegir: más no entran al documento. */
export const TOPE_DE_REUNIONES_DE_LA_COPIA = MAX_ELEGIDAS_A_LEER;
const PREFIJO_DE_LA_NOTA = "copia-";

type Entry = Record<string, unknown>;

const entradas = (sections: unknown): Entry[] => (Array.isArray(sections) ? sections.filter((x): x is Entry => !!x && typeof x === "object") : []);

/** La pieza con que se guardan las notas de una copia. */
export function piezaDeLasNotas(canvasId: string): string {
  return `${PREFIJO_DE_LA_NOTA}${canvasId}`;
}

/** El canvas de una pieza de notas. null = es la pieza de un documento de siempre. */
export function canvasDeLaPieza(pieza: string): string | null {
  return pieza.startsWith(PREFIJO_DE_LA_NOTA) ? pieza.slice(PREFIJO_DE_LA_NOTA.length) || null : null;
}

function idsDe(sections: unknown, clave: string, campo: string): string[] {
  const v = entradas(sections).find((e) => e.key === clave)?.[campo];
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
}

/** El Json con la entry reemplazada. Toca SOLO esa entry. `label` como toda entry: lo exige `parseSectionEntries`. */
function conEntry(sections: unknown, clave: string, campo: string, valor: string[]): Entry[] {
  return [...entradas(sections).filter((e) => e.key !== clave), { key: clave, label: clave, [campo]: valor }];
}

export function reunionesDeLaCopia(sections: unknown): string[] {
  return idsDe(sections, CLAVE_DEL_CONTEXTO, "reuniones");
}

export function conReunionesDeLaCopia(sections: unknown, reuniones: readonly string[]): Entry[] {
  return conEntry(sections, CLAVE_DEL_CONTEXTO, "reuniones", [...new Set(reuniones)].slice(0, TOPE_DE_REUNIONES_DE_LA_COPIA));
}

/** Las reuniones de la empresa sumadas a esta copia (ver el encabezado). */
export function reunionesDeLaEmpresaDeLaCopia(sections: unknown): string[] {
  return idsDe(sections, CLAVE_DE_LAS_DE_LA_EMPRESA, "reuniones");
}

/** Entre las del proyecto y las de la empresa, una copia lee hasta `TOPE_DE_REUNIONES_DE_LA_COPIA`: las de la empresa van primero. */
export function conReunionesDeLaEmpresaDeLaCopia(sections: unknown, reuniones: readonly string[]): Entry[] {
  return conEntry(sections, CLAVE_DE_LAS_DE_LA_EMPRESA, "reuniones", [...new Set(reuniones)].slice(0, TOPE_DE_REUNIONES_DE_LA_COPIA));
}

/**
 * LO QUE GUARDA «Reuniones» al tildar y destildar (el PUT del contexto de una copia; revisión del 4 dic). Puro.
 *   · Las pedidas que son del PROYECTO van a `__contexto`.
 *   · Las pedidas que no son del proyecto pero HOY son del cliente (`delCliente`, que sale del chokepoint de la empresa) van
 *     a `__deLaEmpresa`: volver a tildar una sumada que se acababa de destildar no se pierde. Por acá nunca se ADOPTA una sin
 *     dueño (eso es «Sumar», con su revisión): una id que no es del cliente no entra, aunque alguien la mande.
 *   · Una que es de los dos lados va una sola vez, como del proyecto.
 *   · Una de la empresa que ya no es del cliente (se reasignó) se cae al guardar.
 * Devuelve el Json nuevo y las elegidas que quedaron (primero las de la empresa).
 */
export function conLasElegidas(
  sections: unknown,
  o: { pedidas: readonly string[]; delProyecto: ReadonlySet<string>; delCliente: ReadonlySet<string> },
): { sections: Entry[]; reuniones: string[] } {
  const pedidas = [...new Set(o.pedidas)];
  const delProyecto = pedidas.filter((id) => o.delProyecto.has(id));
  const deLaEmpresa = pedidas.filter((id) => !o.delProyecto.has(id) && o.delCliente.has(id));
  const conLasDelProyecto = conReunionesDeLaCopia(sections, delProyecto);
  const out = conReunionesDeLaEmpresaDeLaCopia(conLasDelProyecto, deLaEmpresa);
  return { sections: out, reuniones: [...reunionesDeLaEmpresaDeLaCopia(out), ...reunionesDeLaCopia(out)] };
}

export function seccionesQuitadas(sections: unknown): Set<string> {
  return new Set(idsDe(sections, CLAVE_DE_LAS_QUITADAS, "keys"));
}

export function conSeccionQuitada(sections: unknown, key: string): Entry[] {
  return conEntry(sections, CLAVE_DE_LAS_QUITADAS, "keys", [...seccionesQuitadas(sections), key]);
}
