/**
 * lib/recorridos/del-documento.ts — EL RECORRIDO DE UN DOCUMENTO del motor (Elías, 4 dic: «Recorrer el diseño» del Diseño
 * de la integración). PURO y client-safe: lo arma la pantalla AL MOSTRARLO y lo prueban los tests.
 *
 * A diferencia de los recorridos del registro (lib/recorridos/registro.ts, texto fijo que explica una PANTALLA), éste
 * explica un DOCUMENTO: un paso por sección, con su título y una explicación. La buena la escribe la IA (qué significa la
 * sección para este cliente, por qué importa y qué revisar: lib/recorridos/explicaciones.ts, con caché por la huella del
 * contenido). La de ACÁ es el respaldo, armado en el momento desde lo que la sección dice HOY y sin IA: para qué sirve (su
 * `tip`), qué trae en palabras normales (cuántas filas y de qué, cuántos pasos y qué camino está roto…) y lo que le falta.
 * Nunca pega el texto de la sección: eso ya se ve en el documento.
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
  /** Para qué sirve la sección (el `tip` de su definición): abre la explicación de respaldo. */
  tip?: string;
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
  /** La explicación es la de la IA (lib/recorridos/explicaciones.ts) y no la de respaldo armada acá. */
  deLaIa?: boolean;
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
/* Son el RESPALDO de la explicación de la IA (lib/recorridos/explicaciones.ts): lo que se ve mientras llega, o si no
   llega. Cuentan en palabras normales qué trae la sección, sin pegar su texto: cuántas filas y de qué, qué nombra. */

const palabras = (t: string): number => limpio(t).split(" ").filter(Boolean).length;
const minuscula = (t: string): string => (t ? t.charAt(0).toLowerCase() + t.slice(1) : t);

/** La portada: si ya tiene la frase que resume el diseño, y qué sistemas nombra. */
export const explicarPortada: Explicador = (data) => {
  const d = raiz(data);
  const frase = !!limpio(str(d.headline));
  const bajada = !!limpio(str(d.subhead));
  const tags = (Array.isArray(d.tags) ? d.tags : []).map(str).map(limpio).filter(Boolean);
  if (!frase && !bajada && !tags.length) return null;
  const abre = frase
    ? `Abre con la frase que resume el diseño${bajada ? " y una línea de qué se conecta y para qué" : ""}`
    : "Todavía no tiene la frase que resume el diseño";
  return `${abre}${tags.length ? `, y nombra ${enumerarSinComillas(tags.slice(0, 6))}` : ""}. Revisa que esa frase sea la que el cliente reconocería como lo que compró.`;
};

/** La prosa del motor (`intro` + tarjetas `items`): cuántos puntos y de qué, sin pegar el texto. */
export const explicarProsa: Explicador = (data) => {
  const d = raiz(data);
  const intro = limpio(str(d.intro));
  const items = objetos(d.items).filter((i) => limpio(str(i.title)) || limpio(str(i.detail)));
  const partes: string[] = [];
  if (intro) partes.push(/«[^»]{8,}»/.test(intro) ? "Abre con una cita, con quién la dijo." : "Abre con un párrafo de contexto.");
  if (items.length) {
    const titulos = items.map((i) => corto(str(i.title) || str(i.detail), 40));
    const veces = new Map<string, number>();
    for (const t of titulos) veces.set(t, (veces.get(t) ?? 0) + 1);
    const repetidos = [...veces.values()].some((n) => n > 1);
    partes.push(
      repetidos
        ? `Reúne ${plural(items.length, "punto", "puntos")}: ${enumerarSinComillas([...veces.entries()].map(([t, n]) => `${n} de «${t}»`))}.`
        : `Reúne ${plural(items.length, "punto", "puntos")}, empezando por ${enumerarConMas(titulos.slice(0, 2), items.length)}.`,
    );
  }
  return partes.length ? partes.join(" ") : null;
};

/** La tabla del motor: cuántas filas, de qué es cada una (la primera columna) y qué dice de cada una. */
export const explicarTabla: Explicador = (data) => {
  const d = raiz(data);
  const columnas = objetos(d.columnas).map((c) => limpio(str(c.titulo))).filter(Boolean);
  const filas = objetos(d.filas)
    .map((f) => (Array.isArray(f.celdas) ? f.celdas.map(str).map(limpio) : []))
    .filter((celdas) => celdas.some(Boolean));
  if (!filas.length) return null;
  const primeras = filas.slice(0, 3).map((c) => corto(c.find(Boolean) ?? "", 40));
  // «una por tema», pero no «una por qué» (una columna que es una pregunta no nombra qué es cada fila).
  const dePor = columnas[0] && !/^(qu[eé]|qui[eé]n|c[oó]mo|cu[aá]ndo|d[oó]nde|cu[aá]l)(?=\s|$)/i.test(columnas[0]) ? `, una por ${minuscula(columnas[0])}` : "";
  return [
    `Tiene ${plural(filas.length, "fila", "filas")}${dePor}: ${enumerarConMas(primeras, filas.length)}.`,
    columnas.length > 1 ? `Para cada una dice ${enumerar(columnas.slice(1))}.` : "",
  ]
    .filter(Boolean)
    .join(" ");
};

/** Cualquier otra: cuánto texto tiene, sin pegarlo (sin las marcas internas `__*` ni los diagramas). */
export const explicarTexto: Explicador = (data) => {
  const d = raiz(data);
  const textos: string[] = [];
  if (typeof d.__legacyMd === "string") textos.push(d.__legacyMd);
  const juntar = (v: unknown, clave = ""): void => {
    if (clave.startsWith("__") || clave === "diagram") return;
    if (typeof v === "string") {
      if (limpio(v)) textos.push(v);
    } else if (Array.isArray(v)) v.forEach((x) => juntar(x));
    else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) juntar(x, k);
  };
  juntar(data);
  const n = textos.reduce((a, t) => a + palabras(t), 0);
  return n ? `Tiene texto escrito (unas ${n} ${n === 1 ? "palabra" : "palabras"}): léelo en el documento y revisa que diga lo que se acordó.` : null;
};

const GENERICOS: Record<string, Explicador> = {
  tabla: explicarTabla,
  kickoff_prose: explicarProsa,
};

function explicadorDe(sectionType: string, propios: Readonly<Record<string, Explicador>>): Explicador {
  return propios[sectionType] ?? GENERICOS[sectionType] ?? (/hero$/.test(sectionType) ? explicarPortada : explicarTexto);
}

/** La primera frase del propósito de una sección (su `tip`), con tope. */
export function primeraFrase(t: string, tope = 200): string {
  const l = limpio(t);
  return l ? corto(l.split(/(?<=[.!?])\s+/)[0], tope) : "";
}

/**
 * La explicación de respaldo de UNA sección: para qué sirve (su `tip`), qué trae hoy y, al final, lo que le falta. Es lo
 * que se ve mientras llega la de la IA (o si no llega).
 */
export function explicarSeccion(
  def: Pick<DefDelPaso, "sectionType" | "vacia" | "tip">,
  data: unknown,
  propios: Readonly<Record<string, Explicador>> = {},
): { explicacion: string; vacia: boolean } {
  const dicho = def.vacia?.(data) ? null : explicadorDe(def.sectionType, propios)(data);
  const falta = loQueFalta(data);
  const vacia = !dicho;
  const proposito = def.tip ? conPunto(primeraFrase(def.tip)) : "";
  const partes = [
    proposito,
    dicho ?? "Todavía está vacía.",
    falta ? `Antes de mostrarla, conviene resolver esto: ${conPunto(falta)}` : vacia ? "Averigua qué va aquí antes de mostrar el documento." : "",
  ];
  return { explicacion: partes.filter(Boolean).join(" "), vacia };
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
