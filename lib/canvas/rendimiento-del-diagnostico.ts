/**
 * lib/canvas/rendimiento-del-diagnostico.ts — LA ESCALA DE RENDIMIENTO en el diagnóstico de Customer Success (2026-12-03,
 * Elías: «que el artefacto de diagnóstico incluya la sección de escala de rendimiento, más parecida al gráfico de radar
 * de la página de diagnóstico de una preventa»). PURO.
 *
 * Los NIVELES no los decide el agente del diagnóstico: salen de la escala MEDIDA de la empresa (la de La cuenta o, si no
 * midió nada, la de la preventa o la exploración de un proyecto: la puerta es `escalaDeLaEmpresaParaElDiagnostico`, en
 * lib/exploraciones/escala-de-la-empresa.ts). El runner:
 *   1. le pasa al agente el bloque `bloqueDeLaEscalaParaElPrompt` (niveles, porqué y cita de cada dimensión), para que
 *      escriba el porqué en palabras del cliente y saque de ahí las acciones que llevan cada dimensión a Funcional;
 *   2. con lo que escribió, arma la sección con `rendimientoConLaEscala`: una fila por dimensión medida, con el nivel de
 *      la escala (lo que el agente haya escrito como nivel se descarta) y el radar CONGELADO en `__radar` — lo que el
 *      cliente ve no cambia si mañana alguien mueve un nivel en la escala: se actualiza al regenerar.
 *
 * El radar es el de la preventa y la página del cliente (`RadarDeUnaEmpresa`): `__radar` guarda exactamente sus props.
 * Sin escala medida, la sección queda vacía y el documento no la muestra.
 */
import type { ClaveDeCapa, Letra } from "@/lib/escala/documento/tipos";

/** Una dimensión medida de la empresa, como la entrega la puerta. `porQue` y `cita` solo van al prompt, nunca al radar. */
export interface DimensionMedida {
  clave: string;
  nombre: string;
  capa: ClaveDeCapa;
  /** null = sin medir (no aplica o nadie la ubicó): eje punteado en el radar y fuera de la lista. */
  nivel: Letra | null;
  /** Hipótesis que el equipo usó: «por explorar» en el radar. */
  porExplorar: boolean;
  porQue: string | null;
  cita: string | null;
}

export interface AreaMedida {
  id: string;
  nombre: string;
  nivel: Letra | null;
  puntaje: number | null;
  capas: { clave: ClaveDeCapa; nombre: string; nivel: Letra | null }[];
  /** Lo que más frena: la dimensión y el nivel al que se empuja. */
  frena: { clave: string; objetivo: Letra } | null;
  dimensiones: DimensionMedida[];
}

export interface EscalaMedida {
  /** Los cinco niveles con su nombre, de la escala publicada. */
  niveles: { letra: Letra; nombre: string }[];
  areas: AreaMedida[];
  /** De dónde sale («La cuenta», «la preventa», «la Exploración de «X»») y cuándo se midió (ISO). */
  desde: string;
  fecha: string;
}

/** Las props de `RadarDeUnaEmpresa` de un área, congeladas en la sección. */
export interface RadarDelArea {
  area: string;
  dimensiones: {
    clave: string;
    nombre: string;
    capa: ClaveDeCapa;
    preguntada: boolean;
    sinMedir: true;
    nivel: Letra | null;
    porExplorar: boolean;
    puntaje: null;
  }[];
  capas: { clave: ClaveDeCapa; nombre: string; descripcion: string | null; nivel: Letra | null; puntaje: null }[];
  niveles: { letra: Letra; nombre: string }[];
  resultado: { nivel: Letra | null; puntaje: number | null };
  frena: { clave: string; objetivo: Letra } | null;
}

/** Fuera del esquema del agente: lo escribe solo el runner (y `preserveNonSchemaKeys` lo acarrea en las ediciones). */
export const CLAVE_DEL_RADAR = "__radar";

/** Lo mismo que dice la página del resultado bajo cada mitad (components/external/test/ResultadoDelTestVista.tsx). */
const DESCRIPCION_DE_LA_CAPA: Record<ClaveDeCapa, string> = {
  base: "cómo está montado el departamento por dentro",
  produccion: "qué entrega el departamento hacia afuera",
};

const LETRAS: readonly Letra[] = ["D", "I", "F", "E", "O"];
const NOMBRE_DE_RESPALDO: Record<Letra, string> = { D: "Deficiente", I: "Inicial", F: "Funcional", E: "Eficiente", O: "Óptimo" };

function nombreDelNivel(e: Pick<EscalaMedida, "niveles">, l: Letra): string {
  return e.niveles.find((n) => n.letra === l)?.nombre ?? NOMBRE_DE_RESPALDO[l];
}

/** ¿El área tiene algo medido? Un área sin ningún nivel no se muestra. */
const conAlgo = (a: AreaMedida) => a.dimensiones.some((d) => d.nivel);

/** El radar de cada área con algo medido. */
export function radaresDeLaEscala(e: EscalaMedida): RadarDelArea[] {
  return e.areas.filter(conAlgo).map((a) => ({
    area: a.nombre,
    dimensiones: a.dimensiones.map((d) => ({
      clave: d.clave,
      nombre: d.nombre,
      capa: d.capa,
      preguntada: d.nivel !== null,
      sinMedir: true as const,
      nivel: d.nivel,
      porExplorar: d.porExplorar,
      puntaje: null,
    })),
    capas: a.capas.map((c) => ({ clave: c.clave, nombre: c.nombre, descripcion: DESCRIPCION_DE_LA_CAPA[c.clave] ?? null, nivel: c.nivel, puntaje: null })),
    niveles: LETRAS.map((l) => ({ letra: l, nombre: nombreDelNivel(e, l) })),
    resultado: { nivel: a.nivel, puntaje: a.puntaje },
    frena: a.frena,
  }));
}

const recorte = (s: string | null, n: number) => {
  const t = (s ?? "").replace(/\s+/g, " ").trim();
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
};

/**
 * El bloque del mensaje del agente. Vacío sin escala medida: el brief le dice que entonces deja la sección vacía. El
 * porqué y la cita son del equipo (internos): el agente los usa como fuente y escribe su propio porqué para el cliente.
 */
export function bloqueDeLaEscalaParaElPrompt(e: EscalaMedida | null): string {
  const areas = e?.areas.filter(conAlgo) ?? [];
  if (!e || !areas.length) return "";
  const niveles = LETRAS.map((l) => `${nombreDelNivel(e, l)}${l === "F" ? " (la base)" : ""}`).join(" · ");
  const lineas = [
    `=== LA ESCALA DE RENDIMIENTO DE LA EMPRESA (medida por Smarteam en ${e.desde}; los niveles YA están decididos: NO los cambies) ===`,
    `Niveles, de menor a mayor: ${niveles}. Debajo de Funcional = Deficiente o Inicial.`,
    "Usa esto para la sección `rendimiento` (una fila por dimensión, con la misma `clave`) y para que las Acciones coherentes lleven cada dimensión débil a Funcional. El porqué y la frase son notas del equipo: escribe tu propio porqué, en palabras del cliente. «Por explorar» = lo creemos por lo conversado; dilo con cuidado ('Por lo conversado, …').",
  ];
  for (const a of areas) {
    const frena = a.frena ? a.dimensiones.find((d) => d.clave === a.frena?.clave) : null;
    lineas.push(
      "",
      `Área: ${a.nombre} — nivel del área: ${a.nivel ? nombreDelNivel(e, a.nivel) : "sin nivel todavía (faltan dimensiones)"}${frena && a.frena ? ` — lo que más frena: ${frena.nombre} (a ${nombreDelNivel(e, a.frena.objetivo)})` : ""}`,
    );
    for (const d of a.dimensiones) {
      if (!d.nivel) continue;
      const capa = a.capas.find((c) => c.clave === d.capa)?.nombre ?? d.capa;
      const extra = [d.porQue ? `Por qué (nota del equipo): ${recorte(d.porQue, 400)}` : "", d.cita ? `Lo que se dijo: «${recorte(d.cita, 300)}»` : ""]
        .filter(Boolean)
        .join(" · ");
      lineas.push(`- ${d.clave} ${d.nombre} (${capa}): ${nombreDelNivel(e, d.nivel)}${d.porExplorar ? " — por explorar" : ""}${extra ? `. ${extra}` : ""}`);
    }
  }
  return lineas.join("\n");
}

type Datos = Record<string, unknown>;
const obj = (v: unknown): Datos => (v && typeof v === "object" && !Array.isArray(v) ? (v as Datos) : {});
const txt = (v: unknown): string => (typeof v === "string" ? v.trim() : "");
const sinTildes = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

/**
 * La sección con la escala: UNA fila por dimensión medida, en el orden de la escala, con su nivel de la escala (el que
 * escriba el agente no cuenta) y lo que escribió el agente para esa clave (o, si cambió la clave, para ese nombre).
 * Una fila del agente que no es una dimensión medida se descarta: no se inventan dimensiones. Sin escala, vacía.
 */
export function rendimientoConLaEscala(delAgente: unknown, e: EscalaMedida | null): Datos {
  const base = obj(delAgente);
  const areas = e?.areas.filter(conAlgo) ?? [];
  const resto = Object.fromEntries(Object.entries(base).filter(([k]) => k !== "intro" && k !== "dimensiones" && k !== CLAVE_DEL_RADAR));
  if (!e || !areas.length) return { ...resto, intro: "", dimensiones: [] };
  const escritas = (Array.isArray(base.dimensiones) ? base.dimensiones : []).map(obj);
  const porClave = new Map(escritas.map((d) => [txt(d.clave), d]));
  const porNombre = new Map(escritas.map((d) => [sinTildes(txt(d.nombre)), d]));
  const dimensiones = areas.flatMap((a) =>
    a.dimensiones
      .filter((d) => d.nivel)
      .map((d) => {
        const escrita = porClave.get(d.clave) ?? porNombre.get(sinTildes(d.nombre)) ?? {};
        return {
          clave: d.clave,
          area: a.nombre,
          nombre: d.nombre,
          nivel: nombreDelNivel(e, d.nivel as Letra),
          porque: txt(escrita.porque),
          acciones: txt(escrita.acciones),
        };
      }),
  );
  return { ...resto, intro: txt(base.intro), dimensiones, [CLAVE_DEL_RADAR]: radaresDeLaEscala(e) };
}

// ── Qué escala usa el diagnóstico (lo llama la puerta de lib/exploraciones; puro para poder probarlo) ────────────────

/** La forma de una posición de la empresa (`PosicionDeLaEmpresa` y su `AreaDeLaFoto`), sin importar de lib/exploraciones. */
export interface PosicionMedida {
  exploracionId: string;
  fecha: string;
  proyecto: { nombre: string } | null;
  areas: {
    id: string;
    nombre: string;
    nivel: Letra | null;
    puntaje: number | null;
    capas: Record<ClaveDeCapa, { nombre: string; nivel: Letra | null }>;
    frena: { dimensiones: string[] } | null;
    objetivo: Letra | null;
    dimensiones: {
      id: string;
      nombre: string;
      capa: ClaveDeCapa;
      aplica: boolean;
      nivel: Letra | null;
      clase: "evidencia" | "hipotesis" | null;
      porQue: string | null;
      cita: string | null;
    }[];
  }[];
}

/**
 * La escala del diagnóstico: la de La cuenta si midió algo; si no, la exploración VIVA medida más recientemente (las
 * posiciones vienen de la más reciente a la más vieja). Una archivada no dice dónde está hoy. Solo las dimensiones que
 * aplican. null = la empresa no está medida.
 */
export function escalaMedidaDesde(r: {
  niveles: { letra: Letra; nombre: string }[];
  posiciones: readonly PosicionMedida[];
  exploraciones: readonly { id: string; esLaCuenta: boolean }[];
}): EscalaMedida | null {
  const vivas = new Map(r.exploraciones.map((e) => [e.id, e]));
  const conNiveles = r.posiciones.filter((p) => vivas.has(p.exploracionId) && p.areas.some((a) => a.dimensiones.some((d) => d.aplica && d.nivel)));
  const p = conNiveles.find((x) => vivas.get(x.exploracionId)?.esLaCuenta) ?? conNiveles[0];
  if (!p) return null;
  return {
    niveles: r.niveles,
    desde: vivas.get(p.exploracionId)?.esLaCuenta ? "La cuenta" : p.proyecto ? `la Exploración de «${p.proyecto.nombre}»` : "la preventa",
    fecha: p.fecha,
    areas: p.areas.map((a) => ({
      id: a.id,
      nombre: a.nombre,
      nivel: a.nivel,
      puntaje: a.puntaje,
      capas: (["base", "produccion"] as const).map((c) => ({ clave: c, nombre: a.capas[c].nombre, nivel: a.capas[c].nivel })),
      frena: a.frena?.dimensiones[0] && a.objetivo ? { clave: a.frena.dimensiones[0], objetivo: a.objetivo } : null,
      dimensiones: a.dimensiones
        .filter((d) => d.aplica)
        .map((d) => ({ clave: d.id, nombre: d.nombre, capa: d.capa, nivel: d.nivel, porExplorar: d.clase === "hipotesis", porQue: d.porQue, cita: d.cita })),
    })),
  };
}

/**
 * Lo que ya decía la sección, para una corrección que vuelve con huecos: una fila corregida sin porqué o sin acciones
 * conserva los de antes (por clave). La corrección completa, nunca borra (la revisión del 3 dic lo encontró: devolvía la
 * sección vacía porque su pedido no traía la escala, y al reponer los niveles quedaban las filas en blanco).
 */
export function conLoQueYaDecia(nueva: unknown, antes: unknown): Datos {
  const n = obj(nueva);
  const previas = new Map((Array.isArray(obj(antes).dimensiones) ? (obj(antes).dimensiones as unknown[]) : []).map(obj).map((d) => [txt(d.clave), d]));
  // Las filas que devolvió y, de las que no devolvió, las de antes: una respuesta con 1 de 8 filas no borra las otras 7.
  const devueltas = Array.isArray(n.dimensiones) ? (n.dimensiones as unknown[]).map(obj) : [];
  const claves = new Set(devueltas.map((d) => txt(d.clave)));
  const filas = [...devueltas, ...[...previas.values()].filter((p) => !claves.has(txt(p.clave)))];
  return {
    ...n,
    intro: txt(n.intro) || txt(obj(antes).intro),
    dimensiones: filas.map((d) => {
      const p = previas.get(txt(d.clave)) ?? {};
      return { ...d, porque: txt(d.porque) || txt(p.porque), acciones: txt(d.acciones) || txt(p.acciones) };
    }),
  };
}

/**
 * La letra de cada dimensión según el RADAR guardado (el nivel medido), por clave. Con ella se decide qué está debajo de
 * Funcional: no por el nombre que se muestra, que una edición de la escala puede cambiar («Inicial» → «Básico»).
 */
export function letrasDelRadar(data: unknown): Map<string, { letra: Letra | null; porExplorar: boolean }> {
  return new Map(radaresGuardados(data).flatMap((r) => r.dimensiones.map((d) => [d.clave, { letra: d.nivel, porExplorar: !!d.porExplorar }] as const)));
}

/** ¿Debajo de Funcional? Por la letra del radar; sin radar, por el nombre (los cinco de siempre). */
export function estaDebajoDeFuncional(letra: Letra | null | undefined, nombre: string): boolean {
  if (letra) return letra === "D" || letra === "I";
  return /^(d|i|deficiente|inicial)$/.test(sinTildes(nombre));
}

/** Los radares guardados en la sección, leídos con tolerancia (un dato que no tiene la forma no se dibuja). */
export function radaresGuardados(data: unknown): RadarDelArea[] {
  const crudo = obj(data)[CLAVE_DEL_RADAR];
  if (!Array.isArray(crudo)) return [];
  return crudo.filter((r): r is RadarDelArea => {
    const x = obj(r);
    return typeof x.area === "string" && Array.isArray(x.dimensiones) && Array.isArray(x.capas) && Array.isArray(x.niveles) && !!x.resultado;
  });
}
