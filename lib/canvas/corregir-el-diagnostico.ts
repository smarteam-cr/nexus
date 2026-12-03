/**
 * lib/canvas/corregir-el-diagnostico.ts — UNA VUELTA DE CORRECCIÓN después de generar el diagnóstico (2026-12-03).
 *
 * Las reglas de ./reglas-del-diagnostico.ts miran lo que escribió el modelo. Lo que no cumple se le devuelve UNA vez,
 * sección por sección, con lo que falló y el hilo del documento (`pedidoDeCorreccion`): una llamada corta por sección
 * (la sección y el hilo, no las reuniones), no otra generación entera. Se queda con la corrección solo si falla MENOS
 * que lo que había y no la vacía; si no, queda lo de antes. Lo que siga sin cumplir vuelve en `quedan`, para el aviso.
 *
 * Quien reescribe se inyecta (`reescribir`): en el runner es `regenerateSectionDataForDef` (Sonnet, 2.000 tokens de
 * salida); en las pruebas, una función.
 */
import { hiloParaCorregir, pedidoDeCorreccion, revisarElTextoDelDiagnostico, type FallaDelTexto } from "./reglas-del-diagnostico";

export interface SeccionGenerada {
  key: string;
  data: unknown;
}

export type Reescribir = (key: string, data: unknown, instruccion: string) => Promise<unknown>;

/** ¿La sección quedó sin nada que leer? Una corrección que vacía no se acepta. */
function vacia(data: unknown): boolean {
  if (!data || typeof data !== "object") return true;
  return Object.entries(data as Record<string, unknown>).every(([k, v]) => k.startsWith("__") || (Array.isArray(v) ? v.length === 0 : typeof v === "string" ? !v.trim() : v == null));
}

/** Lo que hay que mirar de una sección: sus datos y los de las secciones que cita (las acciones, para la escala). */
function mapa(secciones: readonly SeccionGenerada[], fijas: Readonly<Record<string, unknown>>): Record<string, unknown> {
  return { ...fijas, ...Object.fromEntries(secciones.map((s) => [s.key, s.data])) };
}

export async function corregirLoQueNoCumple(
  secciones: readonly SeccionGenerada[],
  o: {
    reescribir: Reescribir;
    /** Secciones que no se generaron pero cuentan para el hilo (las revisadas por una persona): se miran, no se tocan. */
    fijas?: Readonly<Record<string, unknown>>;
    /**
     * Lo que el runner le hace a lo corregido ANTES de juzgarlo, para juzgar lo que de verdad se va a guardar (la escala:
     * los niveles medidos y lo que ya decía la sección). Sin esto, una corrección vacía pasaba las reglas y se aceptaba.
     */
    normalizar?: (key: string, nueva: unknown, antes: unknown) => unknown;
  },
): Promise<{ secciones: SeccionGenerada[]; corregidas: string[]; quedan: FallaDelTexto[] }> {
  const fijas = o.fijas ?? {};
  let actuales = [...secciones];
  const generadas = new Set(actuales.map((s) => s.key));
  const fallas = revisarElTextoDelDiagnostico(mapa(actuales, fijas)).filter((f) => generadas.has(f.seccion));
  const corregidas: string[] = [];
  for (const key of [...new Set(fallas.map((f) => f.seccion))]) {
    const deEsta = fallas.filter((f) => f.seccion === key);
    const antes = actuales.find((s) => s.key === key);
    if (!antes) continue;
    let nueva: unknown;
    try {
      const cruda = await o.reescribir(key, antes.data, pedidoDeCorreccion(deEsta, hiloParaCorregir(mapa(actuales, fijas))));
      nueva = o.normalizar ? o.normalizar(key, cruda, antes.data) : cruda;
    } catch (e) {
      // La corrección es una mejora: si falla, queda lo generado y el aviso dice qué no cumple.
      console.warn(`[diagnostico] no se pudo corregir «${key}»:`, e instanceof Error ? e.message : e);
      continue;
    }
    const conLaNueva = actuales.map((s) => (s.key === key ? { key, data: nueva } : s));
    const despues = revisarElTextoDelDiagnostico(mapa(conLaNueva, fijas)).filter((f) => f.seccion === key);
    if (vacia(nueva) || despues.length >= deEsta.length) continue;
    actuales = conLaNueva;
    corregidas.push(key);
  }
  const quedan = revisarElTextoDelDiagnostico(mapa(actuales, fijas)).filter((f) => generadas.has(f.seccion));
  return { secciones: actuales, corregidas, quedan };
}
