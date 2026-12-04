/**
 * lib/diseno-integracion/__fixtures__/cemaco.ts — EL CASO DE CEMACO (4 dic): la historia, el modelo de objetos y las tramas
 * de su Diseño de la integración, leídos de producción sin escribir, con los datos de ejemplo cambiados por valores neutros
 * (ver `_origen` en el JSON). Lo usan las pruebas de los diagramas, del recorrido y de sus explicaciones.
 *
 * ⚠ Los tests LEEN el JSON (`leerCasoDeCemaco`), nunca lo importan: con `resolveJsonModule`, un `import` haría que el
 * «Running TypeScript» de `next build` infiera el tipo literal de todo el archivo (la etapa que murió por memoria el
 * 26-sep). Guarda: lib/timeline/propuesta-grande.test.ts (ningún .ts importa `__fixtures__/*.json`).
 */
import fs from "node:fs";
import path from "node:path";

export const RUTA_DEL_CASO_DE_CEMACO = "lib/diseno-integracion/__fixtures__/cemaco.json";

/** Una sección del caso: su data tal como la guarda la generación (la forma la sanean los lectores de secciones.ts). */
export type SeccionDelCaso = { intro: string } & Record<string, unknown>;

export interface CasoDeCemaco {
  la_historia: SeccionDelCaso;
  modelo_de_objetos: SeccionDelCaso;
  tramas: SeccionDelCaso;
}

/** Lee el caso del disco (nunca con `import`: ver arriba). */
export function leerCasoDeCemaco(): CasoDeCemaco {
  return JSON.parse(fs.readFileSync(path.join(process.cwd(), RUTA_DEL_CASO_DE_CEMACO), "utf8")) as CasoDeCemaco;
}
