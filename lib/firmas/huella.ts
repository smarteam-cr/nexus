/**
 * lib/firmas/huella.ts — LA HUELLA DEL CONTENIDO de un documento, para que las firmas se caigan solas cuando cambia
 * (lib/firmas/firmas.ts). PURO: la calcula el servidor (lib/firmas/huella-server.ts) con lo que hay en la base.
 *
 * Entra lo que lee quien firma: cada sección con su título, su rótulo de arriba (el eyebrow, que también ve el cliente) y su
 * data, y cuáles están ocultas. NO entra lo que no es
 * contenido: las entries reservadas del Json (`__comentarios`, `__firmas`, las instrucciones…), el orden de las keys de un
 * objeto, ni lo que la IA dice que le falta a una sección (`__falta`, `__porQueVacia`: lo lee solo el equipo). Mover una
 * sección de lugar sí cambia el documento: el orden de las secciones entra.
 */
import { createHash } from "node:crypto";

export interface SeccionParaLaHuella {
  key: string;
  titleOverride: string | null;
  /** El rótulo chico sobre el título («La frase que manda»). Opcional: sin él, la huella de siempre. */
  eyebrowOverride?: string | null;
  hidden: boolean;
  data: unknown;
}

/** Las marcas internas de la data de una sección que no cuentan como contenido. */
const NO_CUENTA = new Set(["__falta", "__porQueVacia"]);

/** JSON con las keys ordenadas y sin las marcas internas: el mismo contenido da el mismo texto. */
function estable(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(estable);
  if (v && typeof v === "object") {
    return Object.fromEntries(
      Object.keys(v as Record<string, unknown>)
        .filter((k) => !NO_CUENTA.has(k))
        .sort()
        .map((k) => [k, estable((v as Record<string, unknown>)[k])]),
    );
  }
  return v ?? null;
}

export function huellaDelContenido(secciones: readonly SeccionParaLaHuella[]): string {
  const texto = JSON.stringify(
    secciones.map((s) => {
      const fila: unknown[] = [s.key, s.titleOverride?.trim() || null, s.hidden, estable(s.data)];
      // Solo si hay rótulo propio: una sección con el de siempre da la misma huella que antes de contarlo.
      const eyebrow = s.eyebrowOverride?.trim();
      return eyebrow ? [...fila, eyebrow] : fila;
    }),
  );
  return createHash("sha256").update(texto).digest("hex").slice(0, 32);
}
