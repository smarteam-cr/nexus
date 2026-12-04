/**
 * lib/diseno-integracion/secciones.ts — LOS DATOS de las tres secciones nuevas del diseño de la integración (la historia,
 * el modelo de objetos y las tramas), saneados para pintar (2026-12-04). PURO.
 *
 * El `data` de una sección viene de la base, de una foto publicada o del agente: los tipos no existen en tiempo de
 * ejecución. Cada lector devuelve la forma completa con hojas de texto (lo que no es texto pasa a ""), así el dibujo y las
 * filas nunca leen un `undefined` ni pintan «[object Object]». El agente escribe solo texto (`coerceToSchema` coacciona
 * lo demás), por eso las casillas son «sí»/«no» y la lista de participantes y las reglas son un texto.
 */
import { esAMedias, esLoBuenoNegado } from "@/lib/landing/chip-de-estado";
import type {
  AsociacionDelModelo,
  CaminoDeLaHistoria,
  EspecificacionDeLaHistoria,
  EspecificacionDelModelo,
  MensajeDeLaSecuencia,
  ObjetoDelModelo,
  PasoDeLaHistoria,
} from "./diagramas";

export interface DatosDeLaHistoria extends EspecificacionDeLaHistoria {
  intro: string;
}

export interface DatosDelModelo extends EspecificacionDelModelo {
  intro: string;
}

/** Una fila del mapeo de una trama: el formato del TAE (propiedad en HubSpot · origen del dato · transformación). */
export interface DatoDeLaTrama {
  propiedad: string;
  origen: string;
  transformacion: string;
}

export interface Trama {
  id: string;
  nombre: string;
  /** «listo», «en construcción», «roto» o «por validar». */
  estado: string;
  /** Crear, actualizar, upsert… */
  operacion: string;
  /** «POS → HubSpot». */
  direccion: string;
  /** Cuándo se dispara. */
  disparador: string;
  /** Qué pasa si falla. */
  si_falla: string;
  /** Los sistemas de la secuencia, separados por comas, en el orden de las columnas. */
  participantes: string;
  mensajes: MensajeDeLaSecuencia[];
  datos: DatoDeLaTrama[];
  /** Una regla por línea. */
  reglas: string;
  /** El mensaje de ejemplo (un JSON, por lo general). */
  ejemplo: string;
}

export interface DatosDeLasTramas {
  intro: string;
  tramas: Trama[];
}

const texto = (v: unknown): string => (typeof v === "string" ? v : typeof v === "number" ? String(v) : "");
const objetos = (v: unknown): Record<string, unknown>[] =>
  Array.isArray(v) ? v.filter((x): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x)) : [];
const raiz = (data: unknown): Record<string, unknown> => (data && typeof data === "object" && !Array.isArray(data) ? (data as Record<string, unknown>) : {});

/** Copia de un objeto con esas keys, cada una como texto. */
function conTextos<K extends string>(o: Record<string, unknown>, keys: readonly K[]): Record<K, string> {
  return Object.fromEntries(keys.map((k) => [k, texto(o[k])])) as Record<K, string>;
}

const KEYS_DEL_PASO = ["n", "zona", "sistema", "titulo", "detalle"] as const satisfies readonly (keyof PasoDeLaHistoria)[];
const KEYS_DEL_CAMINO = ["de", "a", "estado", "rotulo"] as const satisfies readonly (keyof CaminoDeLaHistoria)[];
const KEYS_DEL_OBJETO = ["nombre", "tipo", "llave", "campos", "ejemplo", "centro"] as const satisfies readonly (keyof ObjetoDelModelo)[];
const KEYS_DE_LA_ASOCIACION = ["de", "a", "cardinalidad_de", "cardinalidad_a", "verbo"] as const satisfies readonly (keyof AsociacionDelModelo)[];
const KEYS_DEL_MENSAJE = ["de", "a", "texto", "respuesta"] as const satisfies readonly (keyof MensajeDeLaSecuencia)[];
const KEYS_DEL_DATO = ["propiedad", "origen", "transformacion"] as const satisfies readonly (keyof DatoDeLaTrama)[];
const KEYS_DE_LA_TRAMA = ["id", "nombre", "estado", "operacion", "direccion", "disparador", "si_falla", "participantes", "reglas", "ejemplo"] as const;

export function historiaDe(data: unknown): DatosDeLaHistoria {
  const d = raiz(data);
  return {
    intro: texto(d.intro),
    persona: texto(d.persona),
    pasos: objetos(d.pasos).map((p) => conTextos(p, KEYS_DEL_PASO)),
    caminos: objetos(d.caminos).map((c) => conTextos(c, KEYS_DEL_CAMINO)),
  };
}

export function modeloDe(data: unknown): DatosDelModelo {
  const d = raiz(data);
  return {
    intro: texto(d.intro),
    objetos: objetos(d.objetos).map((o) => conTextos(o, KEYS_DEL_OBJETO)),
    asociaciones: objetos(d.asociaciones).map((a) => conTextos(a, KEYS_DE_LA_ASOCIACION)),
  };
}

export function tramaDe(o: Record<string, unknown>): Trama {
  return {
    ...conTextos(o, KEYS_DE_LA_TRAMA),
    mensajes: objetos(o.mensajes).map((m) => conTextos(m, KEYS_DEL_MENSAJE)),
    datos: objetos(o.datos).map((x) => conTextos(x, KEYS_DEL_DATO)),
  };
}

export function tramasDe(data: unknown): DatosDeLasTramas {
  const d = raiz(data);
  return { intro: texto(d.intro), tramas: objetos(d.tramas).map(tramaDe) };
}

// ── ¿Hay algo que mostrarle a la empresa? ─────────────────────────────────────────────────────────────────────────────
/* La MISMA condición en el componente (que en lectura no pinta nada) y en la `vacia` de su definición (que hace que el
   motor no pinte el título): sin esto, el enlace y el PDF mostraban «La historia de un caso» con un hueco abajo cuando
   había una persona escrita, o un paso o un objeto agregados y sin nombre. */

/** La historia no tiene ningún paso con título (lo único que se dibuja). */
export const historiaVacia = (data: unknown): boolean => !historiaDe(data).pasos.some((p) => p.titulo.trim());

/** El modelo no tiene ningún objeto con nombre. */
export const modeloVacio = (data: unknown): boolean => !modeloDe(data).objetos.some((o) => o.nombre.trim());

const algunTexto = (o: Record<string, string>) => Object.values(o).some((v) => v.trim());

/** Una trama con algo escrito, aparte del id y el estado con que nace («Agregar trama» deja T1 «por validar» y nada más). */
export function tramaConContenido(t: Trama): boolean {
  return (
    [t.nombre, t.operacion, t.direccion, t.disparador, t.si_falla, t.participantes, t.reglas, t.ejemplo].some((v) => v.trim()) ||
    t.mensajes.some((m) => algunTexto({ ...m })) ||
    t.datos.some((x) => algunTexto({ ...x }))
  );
}

/** Ninguna trama tiene algo escrito. */
export const tramasVacias = (data: unknown): boolean => !tramasDe(data).tramas.some(tramaConContenido);

/** Los participantes de la secuencia: los escritos (separados por comas), sin repetir. Los que solo aparecen en un mensaje los suma el dibujo. */
export function participantesDeLaTrama(t: Pick<Trama, "participantes">): string[] {
  const out: string[] = [];
  for (const p of t.participantes.split(",")) {
    const limpio = p.replace(/\s+/g, " ").trim();
    if (limpio && !out.some((x) => x.toLowerCase() === limpio.toLowerCase())) out.push(limpio);
  }
  return out;
}

/** Las reglas de una trama, una por línea, sin viñetas. */
export function reglasDeLaTrama(t: Pick<Trama, "reglas">): string[] {
  return t.reglas
    .split(/\r?\n/)
    .map((l) => l.replace(/^\s*(?:[-•*·]|\d+[.)])\s+/, "").trim())
    .filter(Boolean);
}

/** Los cuatro estados de una trama, en el orden en que se ofrecen. Se guardan como texto (el agente escribe texto). */
export const ESTADOS_DE_LA_TRAMA = [
  { value: "listo", label: "Listo" },
  { value: "en construcción", label: "En construcción" },
  { value: "roto", label: "Roto" },
  { value: "por validar", label: "Por validar" },
] as const;

export type TonoDelEstado = "listo" | "construccion" | "roto" | "por-validar";

/**
 * El tono del chip de un estado. Lo que no se reconoce (un «⚠️ Por validar» del agente, o nada) es «por validar». Lo bueno
 * negado («Aún no está listo») es «roto» y lo que va a medias («Funciona a medias») es «en construcción»: la misma regla
 * que los chips de las tablas (lib/landing/chip-de-estado.ts, revisión del 4 dic).
 */
export function tonoDelEstado(estado: string): TonoDelEstado {
  const k = estado
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();
  if (esLoBuenoNegado(k)) return "roto";
  if (esAMedias(k)) return /por validar|por confirmar/.test(k) ? "por-validar" : "construccion";
  if (/^(listo|lista|funciona|ok|hecho)\b/.test(k)) return "listo";
  if (/construccion|en curso|en progreso/.test(k)) return "construccion";
  if (/^roto|^no funciona|^falla/.test(k)) return "roto";
  return "por-validar";
}

/** El rótulo de un estado para el chip: el del vocabulario, o lo escrito tal cual. */
export function rotuloDelEstado(estado: string): string {
  const e = estado.trim();
  return ESTADOS_DE_LA_TRAMA.find((x) => x.value === e.toLowerCase())?.label ?? (e || "Por validar");
}

/** Un id de trama que no está usado: T1, T2… */
export function idDeUnaTramaNueva(tramas: readonly Pick<Trama, "id">[]): string {
  const usados = new Set(tramas.map((t) => t.id.trim().toUpperCase()));
  let n = tramas.length + 1;
  while (usados.has(`T${n}`)) n++;
  return `T${n}`;
}

export function tramaNueva(tramas: readonly Pick<Trama, "id">[]): Trama {
  return {
    id: idDeUnaTramaNueva(tramas),
    nombre: "",
    estado: "por validar",
    operacion: "",
    direccion: "",
    disparador: "",
    si_falla: "",
    participantes: "",
    mensajes: [],
    datos: [],
    reglas: "",
    ejemplo: "",
  };
}

/**
 * Las tramas como texto para pegar (el botón «Copiar las tramas», como en el TAE): lo que desarrollo necesita de cada una
 * —los cuatro datos, la secuencia, el mapeo, las reglas y el ejemplo— en el orden del documento.
 */
export function textoDeLasTramas(d: DatosDeLasTramas): string {
  const bloques = d.tramas.map((t) => {
    const lineas: string[] = [`${[t.id, t.nombre].filter((x) => x.trim()).join(" · ")} (${rotuloDelEstado(t.estado)})`];
    const dato = (r: string, v: string) => {
      if (v.trim()) lineas.push(`${r}: ${v.trim()}`);
    };
    dato("Operación", t.operacion);
    dato("Dirección", t.direccion);
    dato("Cuándo se dispara", t.disparador);
    dato("Si falla", t.si_falla);
    if (t.mensajes.length) {
      lineas.push("Secuencia:");
      t.mensajes.forEach((m, i) => lineas.push(`  ${i + 1}. ${m.de} → ${m.a}: ${m.texto}`));
    }
    if (t.datos.length) {
      lineas.push("Datos (propiedad en HubSpot | origen | transformación):");
      for (const x of t.datos) lineas.push(`  ${x.propiedad} | ${x.origen} | ${x.transformacion}`);
    }
    const reglas = reglasDeLaTrama(t);
    if (reglas.length) {
      lineas.push("Reglas:");
      for (const r of reglas) lineas.push(`  - ${r}`);
    }
    if (t.ejemplo.trim()) lineas.push("Ejemplo:", t.ejemplo.trim());
    return lineas.join("\n");
  });
  return bloques.join("\n\n");
}
