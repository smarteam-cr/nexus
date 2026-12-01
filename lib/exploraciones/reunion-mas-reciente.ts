/**
 * lib/exploraciones/reunion-mas-reciente.ts — cuál de las reuniones que lee una corrida es «la más reciente». PURO.
 *
 * Las reuniones (S, H) y los materiales que sumó el vendedor (M) se leen juntos. Un material sin fecha (las filas de
 * antes del 30 nov, cuando la fecha era opcional) no sabe de cuándo es: tomaba como fecha el día en que se sumó y le
 * ganaba a todas. Pasó en Líneas Hospitalarias: el resumen de una demo de agosto le ganó a la reunión de Meet del 27
 * nov y el Resumen dijo «La última reunión se puso técnica» hablando de la demo. Desde entonces un material sin fecha
 * nunca cuenta como el más reciente: ni para lo planeado y lo que quedó para la próxima, ni para la alerta técnica.
 */

/** Lo que hace falta de una reunión leída para decidir cuál es la más reciente. */
export interface ReunionConFecha {
  fuente: string;
  /** ISO o AAAA-MM-DD. */
  fecha: string;
  /** Un material sumado sin fecha: su `fecha` es el día en que se sumó, no el de la reunión. */
  sinFecha?: true;
}

/** La más reciente por fecha real; un material sin fecha no compite. null si no queda ninguna con fecha. */
export function reunionMasReciente<R extends ReunionConFecha>(reuniones: readonly R[]): R | null {
  return [...reuniones].filter((r) => !r.sinFecha).sort((a, b) => b.fecha.localeCompare(a.fecha))[0] ?? null;
}

/** Las fuentes (M1, M2…) que no pueden sostener «la reunión más reciente»: los materiales sin fecha. */
export function fuentesSinFecha(reuniones: readonly Pick<ReunionConFecha, "fuente" | "sinFecha">[] | undefined): Set<string> {
  return new Set((reuniones ?? []).filter((r) => r.sinFecha).map((r) => r.fuente));
}

/**
 * Las lecturas guardadas sin las de materiales sin fecha (`documento:<id>`): su `fecha` es el día en que se sumaron, así
 * que no pueden ser «la última reunión leída» de la guía (agente.ts › `contextoParaLaGuia` › `ultimaReunionLeida`).
 */
export function sinLosMaterialesSinFecha<L>(lecturas: Readonly<Record<string, L>>, documentosSinFecha: ReadonlySet<string>): Record<string, L> {
  if (!documentosSinFecha.size) return { ...lecturas };
  return Object.fromEntries(Object.entries(lecturas).filter(([clave]) => !(clave.startsWith("documento:") && documentosSinFecha.has(clave.slice("documento:".length)))));
}

/** Lo que el agente lee junto al rótulo de un material sin fecha (fuentes.ts y la lista de reuniones del pedido). */
export const SIN_FECHA_NO_ES_LA_MAS_RECIENTE = "sin fecha: no es la reunión más reciente";

/**
 * Un material sumado a mano como reunión que lee la corrida (fuentes.ts › `leerFuentes`): su rótulo y su lectura. Sin
 * fecha, el rótulo se lo dice al agente y la lectura lleva `sinFecha` (su `fecha` queda como el día en que se sumó).
 */
export function materialComoReunion(
  d: { id: string; titulo: string; fecha: string | null; createdAt: Date },
  fuente: string,
  dia: (f: string) => string,
): { fuente: string; clave: string; etiqueta: string; id: string; origen: "documento"; fecha: string; titulo: string; sinFecha?: true } {
  const etiqueta = `Lo que sumó el vendedor (${d.fecha ? `sesión del ${dia(d.fecha)}` : SIN_FECHA_NO_ES_LA_MAS_RECIENTE}): ${d.titulo}`;
  return {
    fuente,
    clave: `documento:${d.id}`,
    etiqueta,
    id: d.id,
    origen: "documento",
    fecha: d.fecha ?? d.createdAt.toISOString(),
    titulo: d.titulo,
    ...(d.fecha ? {} : { sinFecha: true as const }),
  };
}
