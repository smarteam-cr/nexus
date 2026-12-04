/**
 * lib/recorridos/del-documento.ts — EL RECORRIDO DE UN DOCUMENTO del motor (Elías, 4 dic: «Recorrer el diseño» del Diseño
 * de la integración). PURO y client-safe: lo arma la pantalla AL MOSTRARLO y lo prueban los tests.
 *
 * A diferencia de los recorridos del registro (lib/recorridos/registro.ts, texto fijo que explica una PANTALLA), éste
 * explica un DOCUMENTO: un paso por sección, con su título y una explicación armada en el momento desde lo que la sección
 * dice HOY (sin IA: cuántas filas y las primeras, las primeras frases, cuántos pasos y qué camino está roto…). Nada del
 * recorrido se guarda, así nunca contradice lo que el equipo corrigió después.
 *
 * El orden es el de las pestañas: con vistas, primero «Para el negocio» y después «Para quien integra» (la portada, que es
 * de las dos, va en la primera). Se saltan las ocultas y las que pinta el contexto (`ctxDriven`); las vacías se dicen vacías,
 * porque ahí es donde más sirve un comentario («falta el ERP»). Lo que le falta a una sección (`__falta`) se dice al final.
 *
 * Un tipo con secciones propias suma sus `explicadores` por `sectionType` (los del diseño de la integración viven en
 * lib/diseno-integracion/recorrido.ts); lo demás lo explican los de acá: la portada, la prosa, la tabla y, para cualquier
 * otra, sus primeras frases.
 */
import type { VistaDeLaSeccion } from "@/components/landing/types";
import { seccionesDeLaVista, tieneVistas, type Vista } from "@/lib/diseno-integracion/vistas";
import { loQueFalta } from "@/lib/landing/lo-que-falta";

export interface DefDelPaso {
  key: string;
  label: string;
  sectionType: string;
  vista?: VistaDeLaSeccion;
  /** La condición de vacía de la definición, si la tiene (las secciones de diagrama). */
  vacia?: (data: unknown) => boolean;
  ctxDriven?: boolean;
}

export interface DatoDelPaso {
  key: string;
  data: unknown;
  titleOverride?: string | null;
  hidden?: boolean;
}

/** Explica una sección desde su data. `null` = no tiene nada que contar (vacía). */
export type Explicador = (data: unknown) => string | null;

export interface PasoDelDocumento {
  key: string;
  titulo: string;
  /** La pestaña donde se ve. null = el documento no tiene pestañas. */
  vista: Vista | null;
  explicacion: string;
  vacia: boolean;
}

// ── Utilidades de texto ──────────────────────────────────────────────────────────────────────────────────────────────

const str = (v: unknown): string => (typeof v === "string" ? v : typeof v === "number" ? String(v) : "");
const objetos = (v: unknown): Record<string, unknown>[] =>
  Array.isArray(v) ? v.filter((x): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x)) : [];
const raiz = (data: unknown): Record<string, unknown> => (data && typeof data === "object" && !Array.isArray(data) ? (data as Record<string, unknown>) : {});

/** El texto sin las marcas de markdown ni espacios de más. */
export function limpio(t: string): string {
  return t
    .replace(/\*\*|__|`/g, "")
    .replace(/^\s*(#+|[-*>]|\d+\.)\s+/gm, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Corta un texto a `tope` caracteres, por palabra. */
export function corto(t: string, tope = 70): string {
  const l = limpio(t);
  if (l.length <= tope) return l;
  const cortado = l.slice(0, tope - 1);
  const espacio = cortado.lastIndexOf(" ");
  return `${(espacio > tope * 0.6 ? cortado.slice(0, espacio) : cortado).replace(/[\s,;:.]+$/, "")}…`;
}

/** Las primeras `n` frases, sin pasarse de `tope` caracteres. */
export function primerasFrases(t: string, n = 2, tope = 260): string {
  const l = limpio(t);
  if (!l) return "";
  const frases = l.split(/(?<=[.!?…])\s+/);
  let out = "";
  for (const f of frases.slice(0, n)) {
    const siguiente = out ? `${out} ${f}` : f;
    if (siguiente.length > tope) break;
    out = siguiente;
  }
  return out || corto(l, tope);
}

/** «a», «b» y «c». */
export function enumerar(xs: readonly string[]): string {
  const q = xs.map((x) => `«${x}»`);
  if (q.length <= 1) return q.join("");
  return `${q.slice(0, -1).join(", ")} y ${q[q.length - 1]}`;
}

/** Los primeros `muestra` de `total`: «a», «b» y «c»; o «a», «b», «c» y 4 más. */
export function enumerarConMas(muestra: readonly string[], total: number, comillas = true): string {
  const q = comillas ? muestra.map((x) => `«${x}»`) : [...muestra];
  return total > muestra.length ? `${q.join(", ")} y ${total - muestra.length} más` : comillas ? enumerar(muestra) : enumerarSinComillas(muestra);
}

/** «a, b y c», sin comillas. */
export function enumerarSinComillas(xs: readonly string[]): string {
  if (xs.length <= 1) return xs.join("");
  return `${xs.slice(0, -1).join(", ")} y ${xs[xs.length - 1]}`;
}

export const plural = (n: number, uno: string, varios: string): string => `${n} ${n === 1 ? uno : varios}`;

const conPunto = (t: string): string => (!t || /[.!?…]$/.test(t) ? t : `${t}.`);

// ── Los explicadores genéricos ───────────────────────────────────────────────────────────────────────────────────────

/** La portada: el titular, la bajada y los chips. */
export const explicarPortada: Explicador = (data) => {
  const d = raiz(data);
  const headline = limpio(str(d.headline)).replace(/[.]+$/, "");
  const subhead = primerasFrases(str(d.subhead), 1);
  const tags = (Array.isArray(d.tags) ? d.tags : []).map(str).map(limpio).filter(Boolean);
  const partes = [headline ? `Dice: «${headline}».` : "", conPunto(subhead), tags.length ? `Chips: ${enumerarSinComillas(tags)}.` : ""].filter(Boolean);
  return partes.length ? partes.join(" ") : null;
};

/** La prosa del motor (`intro` + tarjetas `items`). */
export const explicarProsa: Explicador = (data) => {
  const d = raiz(data);
  const intro = primerasFrases(str(d.intro));
  const items = objetos(d.items).filter((i) => limpio(str(i.title)) || limpio(str(i.detail)));
  const partes = [conPunto(intro)];
  if (items.length) {
    const muestra = items.slice(0, 3).map((i) => {
      const t = limpio(str(i.title));
      const det = limpio(str(i.detail));
      return t && det ? `${corto(t, 40)}: ${corto(det, 70)}` : corto(t || det, 80);
    });
    partes.push(`${plural(items.length, "punto", "puntos")}: ${enumerarConMas(muestra, items.length)}.`);
  }
  const out = partes.filter(Boolean).join(" ");
  return out || null;
};

/** La tabla del motor: cuántas filas, sus columnas y las primeras. */
export const explicarTabla: Explicador = (data) => {
  const d = raiz(data);
  const columnas = objetos(d.columnas).map((c) => limpio(str(c.titulo))).filter(Boolean);
  const filas = objetos(d.filas)
    .map((f) => (Array.isArray(f.celdas) ? f.celdas.map(str).map(limpio) : []))
    .filter((celdas) => celdas.some(Boolean));
  const intro = primerasFrases(str(d.intro), 1);
  if (!filas.length) return intro ? conPunto(intro) : null;
  const primeras = filas.slice(0, 3).map((c) => corto(c.find(Boolean) ?? "", 60));
  return [
    conPunto(intro),
    `${plural(filas.length, "fila", "filas")}${columnas.length ? ` (${columnas.join(" · ")})` : ""}. ${filas.length > 3 ? "Empieza por" : filas.length === 1 ? "Es" : "Son"} ${enumerarConMas(primeras, filas.length)}.`,
  ]
    .filter(Boolean)
    .join(" ");
};

/** Cualquier otra: las primeras frases de todo lo que tenga escrito (sin las marcas internas `__*` ni los diagramas). */
export const explicarTexto: Explicador = (data) => {
  const d = raiz(data);
  if (typeof d.__legacyMd === "string") return primerasFrases(d.__legacyMd) || null;
  const textos: string[] = [];
  const juntar = (v: unknown, clave = ""): void => {
    if (clave.startsWith("__") || clave === "diagram") return;
    if (typeof v === "string") {
      const l = limpio(v);
      if (l) textos.push(l);
    } else if (Array.isArray(v)) v.forEach((x) => juntar(x));
    else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) juntar(x, k);
  };
  juntar(data);
  return textos.length ? primerasFrases(textos.map(conPunto).join(" ")) : null;
};

const GENERICOS: Record<string, Explicador> = {
  tabla: explicarTabla,
  kickoff_prose: explicarProsa,
};

function explicadorDe(sectionType: string, propios: Readonly<Record<string, Explicador>>): Explicador {
  return propios[sectionType] ?? GENERICOS[sectionType] ?? (/hero$/.test(sectionType) ? explicarPortada : explicarTexto);
}

/** La explicación de UNA sección, con lo que le falta al final. */
export function explicarSeccion(
  def: Pick<DefDelPaso, "sectionType" | "vacia">,
  data: unknown,
  propios: Readonly<Record<string, Explicador>> = {},
): { explicacion: string; vacia: boolean } {
  const dicho = def.vacia?.(data) ? null : explicadorDe(def.sectionType, propios)(data);
  const falta = loQueFalta(data);
  const vacia = !dicho;
  const base = dicho ?? "Está vacía.";
  return { explicacion: falta ? `${base} Le falta: ${conPunto(falta)}` : base, vacia };
}

/**
 * Los pasos del recorrido, en el orden de las pestañas (ver el encabezado). `defs` en el orden vivo del documento (la
 * config completa, no la de una pestaña); `datos` con lo que dice cada sección hoy.
 */
export function pasosDelDocumento(
  defs: readonly DefDelPaso[],
  datos: readonly DatoDelPaso[],
  propios: Readonly<Record<string, Explicador>> = {},
): PasoDelDocumento[] {
  const porKey = new Map(datos.map((d) => [d.key, d]));
  const conVistas = tieneVistas(defs);
  const enOrden: { def: DefDelPaso; vista: Vista | null }[] = conVistas
    ? (() => {
        const vistos = new Set<string>();
        const out: { def: DefDelPaso; vista: Vista }[] = [];
        for (const v of ["negocio", "tecnica"] as const) {
          for (const def of seccionesDeLaVista(defs, v)) {
            if (vistos.has(def.key)) continue;
            vistos.add(def.key);
            out.push({ def, vista: v });
          }
        }
        return out;
      })()
    : defs.map((def) => ({ def, vista: null }));

  return enOrden.flatMap(({ def, vista }): PasoDelDocumento[] => {
    const dato = porKey.get(def.key);
    if (def.ctxDriven || !dato || dato.hidden) return [];
    const { explicacion, vacia } = explicarSeccion(def, dato.data, propios);
    return [{ key: def.key, titulo: dato.titleOverride?.trim() || def.label, vista, explicacion, vacia }];
  });
}
