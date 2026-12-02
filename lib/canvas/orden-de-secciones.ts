/**
 * lib/canvas/orden-de-secciones.ts — el orden de las secciones de una versión nueva de un documento (la usa
 * `createBusinessCaseCanvas`). PURO.
 */
/**
 * El orden de las secciones de una versión nueva: el de la versión anterior (`orderedKeys`, con el arrastre del CSE), y
 * cada sección que la anterior no tenía (nueva en el template) justo detrás de la que la precede en el template; sin
 * ninguna antes, al principio. Sin orden previo, el del template.
 */
export function ordenConLoPrevio<T extends { key: string }>(secciones: readonly T[], orderedKeys?: readonly string[]): T[] {
  const prevIdx = new Map((orderedKeys ?? []).map((k, i) => [k, i]));
  if (!prevIdx.size) return [...secciones];
  const posicion = new Map<string, number>();
  let anterior = -1;
  for (const s of secciones) {
    const previa = prevIdx.get(s.key);
    anterior = previa !== undefined ? previa : anterior + 0.001;
    posicion.set(s.key, anterior);
  }
  return [...secciones].sort((a, b) => (posicion.get(a.key) ?? 0) - (posicion.get(b.key) ?? 0));
}
