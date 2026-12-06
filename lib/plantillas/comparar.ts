/**
 * lib/plantillas/comparar.ts — QUÉ CAMBIÓ un documento frente a su plantilla, y lo que se aprende juntando todos (el piloto
 * de plantillas HTML, 5 dic; DECISIONS «Plantillas HTML del conector»). PURO y SIN IA: cada diferencia se explica con los
 * títulos tal cual y por qué se emparejó.
 *
 * Las secciones de la plantilla son las que traen `data-seccion` (./estructura.ts). Cada sección del documento se empareja,
 * en este orden:
 *   1. por la MARCA: trae la misma `data-seccion` (el documento partió de la plantilla y la conservó);
 *   2. por las PALABRAS de la sección (`data-palabras`): el título del documento las trae todas («decisiones»);
 *   3. por el TÍTULO: comparte al menos la mitad de las palabras con el título o el nombre de la sección;
 *   4. por la POSICIÓN, y eso es DUDOSO: entre dos secciones ya emparejadas queda una del documento y una de la plantilla
 *      sin pareja, del mismo nivel → «¿renombrada?» (no se afirma).
 * Lo que queda: del documento, «agregada»; de la plantilla, «quitada». Un h1 es una vista: se empareja con la vista de la
 * plantilla en el mismo orden (el título de la portada se escribe para cada cliente).
 * Los títulos de las secciones emparejadas por marca, palabras o título cambian de cliente a cliente a propósito: no son
 * diferencias.
 */
import { estaElObligatorio, sinTildes, type EstructuraDelHtml, type SeccionDelHtml } from "./estructura";

export type ComoSeEmparejo = "marca" | "palabras" | "titulo" | "vista";

export type DiferenciaDeSeccion =
  | { tipo: "agregada"; tituloEnElDocumento: string }
  | { tipo: "quitada"; clave: string; tituloEnLaPlantilla: string }
  | { tipo: "renombrada?"; clave: string; tituloEnLaPlantilla: string; tituloEnElDocumento: string };

export interface Comparacion {
  /** Cambia si cambia la forma de comparar: una comparación vieja se rehace al leerla. */
  version: 1;
  emparejadas: Array<{ clave: string; tituloEnElDocumento: string; como: ComoSeEmparejo }>;
  diferencias: DiferenciaDeSeccion[];
  /** Los datos obligatorios que no están. */
  faltan: Array<{ clave: string; nombre: string }>;
}

export const VERSION_DE_LA_COMPARACION = 1 as const;

const VACIAS = new Set(
  (
    "a al algo ante antes con de del desde el en entre es esta este esto hay la las le lo los mas no o para pero por que se " +
    "sin sobre su sus un una uno unos unas y ya cada todo toda todos todas tu te mi como cuando donde quien cual " +
    "dos tres cuatro cinco seis siete ocho nueve diez once doce"
  ).split(" "),
);

/** Las palabras que cuentan de un título: sin tildes, sin vacías ni números, en singular aproximado. */
export function palabrasDe(titulo: string): Set<string> {
  return new Set(
    sinTildes(titulo)
      .split(/[^a-z0-9ñ]+/)
      .filter((p) => p.length > 2 && !VACIAS.has(p) && !/^\d+$/.test(p))
      .map((p) => (p.length > 4 && p.endsWith("es") ? p.slice(0, -2) : p.length > 3 && p.endsWith("s") ? p.slice(0, -1) : p)),
  );
}

function parecido(a: Set<string>, b: Set<string>): number {
  if (!a.size || !b.size) return 0;
  let comunes = 0;
  for (const p of a) if (b.has(p)) comunes++;
  return comunes / Math.min(a.size, b.size);
}

const nombreDe = (s: SeccionDelHtml) => s.nombre || s.titulo;

export function compararConLaPlantilla(plantilla: EstructuraDelHtml, doc: EstructuraDelHtml): Comparacion {
  const T = plantilla.secciones.filter((s): s is SeccionDelHtml & { clave: string } => !!s.clave);
  const D = doc.secciones;
  /** pareja[i del documento] = índice en T. */
  const pareja = new Map<number, { t: number; como: ComoSeEmparejo }>();
  const usadas = new Set<number>();
  const unir = (d: number, t: number, como: ComoSeEmparejo) => {
    pareja.set(d, { t, como });
    usadas.add(t);
  };

  // 1. Por la marca.
  D.forEach((s, d) => {
    if (!s.clave) return;
    const t = T.findIndex((x, i) => !usadas.has(i) && x.clave === s.clave);
    if (t >= 0) unir(d, t, "marca");
  });
  // Las vistas (h1), en orden.
  const vistasT = T.map((x, i) => ({ x, i })).filter(({ x, i }) => x.nivel === 1 && !usadas.has(i));
  D.forEach((s, d) => {
    if (pareja.has(d) || s.nivel !== 1) return;
    const v = vistasT.shift();
    if (v) unir(d, v.i, "vista");
  });
  // 2. Por las palabras de la sección.
  D.forEach((s, d) => {
    if (pareja.has(d) || s.nivel !== 2) return;
    const titulo = sinTildes(s.titulo);
    const t = T.findIndex((x, i) => !usadas.has(i) && x.nivel === 2 && !!x.palabras?.length && x.palabras.every((p) => titulo.includes(p)));
    if (t >= 0) unir(d, t, "palabras");
  });
  // 3. Por el título (el mejor parecido, si llega a la mitad).
  D.forEach((s, d) => {
    if (pareja.has(d) || s.nivel !== 2) return;
    const pd = palabrasDe(s.titulo);
    let mejor = -1;
    let puntos = 0;
    T.forEach((x, i) => {
      if (usadas.has(i) || x.nivel !== 2) return;
      const p = Math.max(parecido(pd, palabrasDe(x.titulo)), parecido(pd, palabrasDe(nombreDe(x))));
      if (p > puntos) {
        puntos = p;
        mejor = i;
      }
    });
    if (mejor >= 0 && puntos >= 0.5) unir(d, mejor, "titulo");
  });

  // 4. Por la posición, dudoso: entre dos emparejadas, una sin pareja de cada lado, del mismo nivel.
  const dudosas = new Map<number, number>();
  const anclas = [-1, ...[...pareja.keys()].sort((a, b) => a - b), D.length];
  for (let k = 0; k < anclas.length - 1; k++) {
    const desde = anclas[k];
    const hasta = anclas[k + 1];
    const tDesde = desde < 0 ? -1 : pareja.get(desde)!.t;
    const tHasta = hasta >= D.length ? T.length : pareja.get(hasta)!.t;
    if (tHasta <= tDesde) continue;
    const libresD = D.map((s, d) => ({ s, d })).filter(({ d }) => d > desde && d < hasta && !pareja.has(d));
    const libresT = T.map((x, i) => ({ x, i })).filter(({ i }) => i > tDesde && i < tHasta && !usadas.has(i));
    if (libresD.length === 1 && libresT.length === 1 && libresD[0].s.nivel === libresT[0].x.nivel) {
      dudosas.set(libresD[0].d, libresT[0].i);
      usadas.add(libresT[0].i);
    }
  }

  const diferencias: DiferenciaDeSeccion[] = [];
  D.forEach((s, d) => {
    const dud = dudosas.get(d);
    if (dud !== undefined) {
      diferencias.push({ tipo: "renombrada?", clave: T[dud].clave, tituloEnLaPlantilla: nombreDe(T[dud]), tituloEnElDocumento: s.titulo });
    } else if (!pareja.has(d)) {
      diferencias.push({ tipo: "agregada", tituloEnElDocumento: s.titulo });
    }
  });
  T.forEach((x, i) => {
    if (!usadas.has(i)) diferencias.push({ tipo: "quitada", clave: x.clave, tituloEnLaPlantilla: nombreDe(x) });
  });

  const emparejadas = [...pareja.entries()]
    .sort(([a], [b]) => a - b)
    .map(([d, { t, como }]) => ({ clave: T[t].clave, tituloEnElDocumento: D[d].titulo, como }));
  const faltan = plantilla.obligatorios.filter((o) => !estaElObligatorio(o, doc)).map((o) => ({ clave: o.clave, nombre: o.nombre }));
  return { version: VERSION_DE_LA_COMPARACION, emparejadas, diferencias, faltan };
}

/** Una diferencia en una línea, para el conector y para la vista. */
export function diferenciaEnPalabras(d: DiferenciaDeSeccion): string {
  if (d.tipo === "agregada") return `Agregó «${d.tituloEnElDocumento}».`;
  if (d.tipo === "quitada") return `Quitó «${d.tituloEnLaPlantilla}».`;
  return `¿Renombró «${d.tituloEnLaPlantilla}» como «${d.tituloEnElDocumento}»? (está en su lugar, pero el título no se parece)`;
}

export interface LineaDelAprendizaje {
  tipo: DiferenciaDeSeccion["tipo"] | "falta";
  /** Lo que se cuenta: la clave de la sección o del obligatorio, o el título normalizado de lo agregado. */
  clave: string;
  /** Cómo se lee, con los títulos tal cual. */
  texto: string;
  /** En cuántos documentos, de cuántos. */
  enCuantos: number;
  deCuantos: number;
  /** Los títulos tal cual en cada documento (lo agregado o lo renombrado). */
  titulos: string[];
}

/**
 * LO QUE SE APRENDE de los documentos de una plantilla: «en 3 de 4 agregaron X», «en 2 falta la fecha». Cuenta la última
 * versión de cada documento. Lo agregado se junta por título igual (sin tildes ni mayúsculas): dos títulos distintos son dos
 * líneas, aunque hablen de lo mismo; eso lo junta una persona.
 */
export function aprendizajeDeLaPlantilla(
  plantilla: EstructuraDelHtml,
  comparaciones: readonly Comparacion[],
): LineaDelAprendizaje[] {
  const M = comparaciones.length;
  const nombres = new Map(plantilla.secciones.filter((s) => s.clave).map((s) => [s.clave!, nombreDe(s)]));
  const nombresObl = new Map(plantilla.obligatorios.map((o) => [o.clave, o.nombre]));
  const lineas = new Map<string, LineaDelAprendizaje>();
  const sumar = (tipo: LineaDelAprendizaje["tipo"], clave: string, texto: (n: number) => string, titulo?: string) => {
    const k = `${tipo}:${clave}`;
    const l = lineas.get(k) ?? { tipo, clave, texto: "", enCuantos: 0, deCuantos: M, titulos: [] };
    l.enCuantos++;
    if (titulo && !l.titulos.includes(titulo)) l.titulos.push(titulo);
    l.texto = texto(l.enCuantos);
    lineas.set(k, l);
  };
  for (const c of comparaciones) {
    const vistas = new Set<string>();
    const una = (k: string) => (vistas.has(k) ? false : (vistas.add(k), true));
    for (const d of c.diferencias) {
      if (d.tipo === "agregada") {
        const clave = [...palabrasDe(d.tituloEnElDocumento)].sort().join(" ") || sinTildes(d.tituloEnElDocumento);
        if (una(`a:${clave}`)) sumar("agregada", clave, (n) => `En ${n} de ${M} agregaron «${d.tituloEnElDocumento}».`, d.tituloEnElDocumento);
      } else if (d.tipo === "quitada") {
        if (una(`q:${d.clave}`)) sumar("quitada", d.clave, (n) => `En ${n} de ${M} quitaron «${nombres.get(d.clave) ?? d.tituloEnLaPlantilla}».`);
      } else if (una(`r:${d.clave}`)) {
        sumar("renombrada?", d.clave, (n) => `En ${n} de ${M}, ¿renombraron «${nombres.get(d.clave) ?? d.tituloEnLaPlantilla}»?`, d.tituloEnElDocumento);
      }
    }
    for (const f of c.faltan) if (una(`f:${f.clave}`)) sumar("falta", f.clave, (n) => `En ${n} de ${M} falta un dato: ${nombresObl.get(f.clave) ?? f.nombre}.`);
  }
  const orden: Record<LineaDelAprendizaje["tipo"], number> = { falta: 0, quitada: 1, "renombrada?": 2, agregada: 3 };
  return [...lineas.values()].sort((a, b) => b.enCuantos - a.enCuantos || orden[a.tipo] - orden[b.tipo]);
}
