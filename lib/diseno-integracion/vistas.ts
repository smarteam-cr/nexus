/**
 * lib/diseno-integracion/vistas.ts — LAS DOS VISTAS del diseño de la integración: «Para el negocio» y «Para quien integra»
 * (2026-12-04, docs/diseno-de-integracion-plan.md › «El formato»). PURO: lo usan el editor, el enlace del cliente, el PDF
 * y las pruebas.
 *
 * La vista de cada sección entra por su DEFINICIÓN (`SectionDef.vista`), nunca por su `data`. Una sección creada en
 * runtime (`custom:*`) no tiene definición: toma la vista de la sección que la precede en el orden vivo (la creó ahí,
 * mirando esa pestaña), y si no hay ninguna antes, la del negocio. La portada es de las dos.
 *
 * Reordenar dentro de una pestaña solo mueve las secciones de esa pestaña: las de la otra quedan en sus lugares (si no,
 * arrastrar en «Para quien integra» desordenaría «Para el negocio» sin que nadie lo vea).
 */
import type { VistaDeLaSeccion } from "@/components/landing/types";

export type Vista = Exclude<VistaDeLaSeccion, "ambas">;

export const VISTAS: readonly { id: Vista; nombre: string; paraQuien: string }[] = [
  { id: "negocio", nombre: "Para el negocio", paraQuien: "Ventas, dirección y el cliente" },
  { id: "tecnica", nombre: "Para quien integra", paraQuien: "Desarrollo" },
];

/** La vista de cada sección, en el orden dado. Ver el encabezado: las creadas heredan la de la anterior. */
export function vistasDeLasSecciones(secciones: readonly { key: string; vista?: VistaDeLaSeccion }[]): Map<string, VistaDeLaSeccion> {
  const out = new Map<string, VistaDeLaSeccion>();
  let anterior: Vista = "negocio";
  for (const s of secciones) {
    const v: VistaDeLaSeccion = s.vista ?? anterior;
    out.set(s.key, v);
    if (v !== "ambas") anterior = v;
  }
  return out;
}

/** Las secciones de UNA vista (las de las dos, también), en su orden. */
export function seccionesDeLaVista<T extends { key: string; vista?: VistaDeLaSeccion }>(secciones: readonly T[], vista: Vista): T[] {
  const vistas = vistasDeLasSecciones(secciones);
  return secciones.filter((s) => {
    const v = vistas.get(s.key);
    return v === "ambas" || v === vista;
  });
}

/** ¿El documento tiene vistas? Alguna de sus secciones declara la suya. */
export function tieneVistas(secciones: readonly { vista?: VistaDeLaSeccion }[]): boolean {
  return secciones.some((s) => !!s.vista);
}

/** La config de UNA vista (sus secciones y las de las dos, en el mismo orden). Sirve a cualquier `LandingConfig`. */
export function configDeLaVista<S extends { key: string; vista?: VistaDeLaSeccion }, C extends { sections: S[] }>(config: C, vista: Vista): C {
  return { ...config, sections: seccionesDeLaVista(config.sections, vista) };
}

/**
 * El orden completo después de reordenar UNA vista: los lugares que ocupaban sus secciones se llenan con el orden nuevo,
 * y las demás no se mueven. Una key del orden nuevo que no estaba se ignora; una de la vista que no vino queda donde estaba.
 */
export function ordenDespuesDeReordenarLaVista(todas: readonly string[], deLaVista: readonly string[]): string[] {
  const enLaVista = new Set(deLaVista.filter((k) => todas.includes(k)));
  const cola = deLaVista.filter((k) => enLaVista.has(k));
  let i = 0;
  return todas.map((k) => (enLaVista.has(k) ? (cola[i++] ?? k) : k));
}
