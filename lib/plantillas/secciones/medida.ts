/**
 * lib/plantillas/secciones/medida.ts — los bloques de «4 · Lo que se mide y lo que sigue» del catálogo: los objetivos con
 * su número, los próximos pasos y el nivel en la Escala de Rendimiento (11 dic; se sumaron al catálogo de Claude Design
 * antes de usarse). PURO.
 */
import { NIVELES_ESCALA } from "@/lib/escala/fuente";
import { BLOQUES } from "./catalogo";
import { origen, type Origen } from "./chips";
import { nota, tabla } from "./html";
import type { Cabeza, Seccion } from "./seccion";

/* ── Lo que se mide ────────────────────────────────────────────────────────── */

export interface Objetivo {
  objetivo: string;
  comoSeMide: string;
  hoy: string;
  meta: string;
  paraCuando?: string;
  origen?: Origen;
  /** Solo en la variante «resultado»: el número al empezar y cómo va (un chip de avance). */
  alEmpezar?: string;
  comoVa?: string;
}

/** Lo que se mide. `variante: "resultado"` para un informe de avance o una entrega (al empezar, hoy, meta y cómo va). */
export function objetivos(d: { cabeza?: Partial<Cabeza>; objetivos: readonly Objetivo[]; variante?: "resultado"; nota?: string }): Seccion {
  const B = BLOQUES.objetivos;
  const resultado = d.variante === "resultado";
  const cuerpo = resultado
    ? tabla(
        [
          { texto: "Objetivo", ancho: "24%" },
          { texto: "Cómo se mide", ancho: "22%" },
          { texto: "Al empezar", ancho: "13%" },
          { texto: "Hoy", ancho: "13%" },
          { texto: "Meta", ancho: "13%" },
          { texto: "Cómo va", ancho: "15%" },
        ],
        d.objetivos.map((o) => [o.objetivo, o.comoSeMide, o.alEmpezar ?? "—", o.hoy, o.meta, o.comoVa ?? "—"]),
      )
    : tabla(
        [
          { texto: "Objetivo", ancho: "26%" },
          { texto: "Cómo se mide", ancho: "22%" },
          { texto: "Hoy", ancho: "12%" },
          { texto: "Meta", ancho: "12%" },
          { texto: "Para cuándo", ancho: "14%" },
          { texto: "Origen", ancho: "14%" },
        ],
        d.objetivos.map((o) => [o.objetivo, o.comoSeMide, o.hoy, o.meta, o.paraCuando ?? "—", o.origen ? origen(o.origen) : "—"]),
      );
  return {
    clave: B.clave,
    nombre: B.nombre,
    palabras: B.palabras,
    bloque: "objetivos",
    variante: resultado ? "resultado" : "base",
    cabeza: {
      rotulo: "Lo que se mide",
      titulo: resultado ? "Cómo van los objetivos" : "Los objetivos, con su número",
      bajada: resultado
        ? "Cada objetivo con el número de cuando empezamos, el de hoy y la meta."
        : "Cada objetivo con el número de hoy, la meta y para cuándo. Un número que nadie dijo queda como «Falta el dato».",
      ...d.cabeza,
    },
    cuerpo: d.nota ? `${cuerpo}\n${nota(d.nota)}` : cuerpo,
  };
}

/* ── Próximos pasos ────────────────────────────────────────────────────────── */

export interface Paso {
  que: string;
  detalle?: string;
  quien: string;
  cuando: string;
}

export function proximosPasos(d: { cabeza?: Partial<Cabeza>; pasos: readonly Paso[] }): Seccion {
  const B = BLOQUES.proximos_pasos;
  const items = d.pasos
    .map(
      (p, i) =>
        `<li><span class="num">${i + 1}</span><span class="que"><b>${p.que}</b>${p.detalle ? `<span>${p.detalle}</span>` : ""}</span><span class="cuando"><b style="color:#051849">${p.quien}</b><span>${p.cuando}</span></span></li>`,
    )
    .join("\n");
  return {
    clave: B.clave,
    nombre: B.nombre,
    palabras: B.palabras,
    bloque: "proximos_pasos",
    variante: "base",
    cabeza: { rotulo: "Lo que sigue", titulo: "Próximos pasos", ...d.cabeza },
    cuerpo: `<ol class="pasos">\n${items}\n</ol>`,
  };
}

/* ── El nivel en la Escala de Rendimiento ──────────────────────────────────── */

export type Nivel = (typeof NIVELES_ESCALA)[number];

/** El color de cada nivel: el mismo de la página del resultado del test (components/external/test/ResultadoDelTestVista.tsx). */
export const COLOR_DE_NIVEL: Readonly<Record<Nivel, string>> = {
  Deficiente: "#d23b2f",
  Inicial: "#e08e0b",
  Funcional: "#1f9d63",
  Eficiente: "#2448d8",
  Óptimo: "#0f1b4c",
};

export interface AreaEnLaEscala {
  area: string;
  nivel: Nivel;
  /** Una línea que explica el nivel. */
  porQue?: string;
  funciona: readonly string[];
  loFrena: readonly string[];
}

export function nivelEnLaEscala(d: { cabeza?: Partial<Cabeza>; areas: readonly AreaEnLaEscala[] }): Seccion {
  const B = BLOQUES.nivel_en_la_escala;
  const leyenda = `<div class="escala-niveles">${NIVELES_ESCALA.map((n) => `<span><i style="background:${COLOR_DE_NIVEL[n]}"></i>${n}</span>`).join("")}</div>`;
  const filas = d.areas
    .map(
      (a) => `<div class="nivel">
<div class="area"><b>${a.area}</b><span class="punto" style="color:${COLOR_DE_NIVEL[a.nivel]}"><i style="background:${COLOR_DE_NIVEL[a.nivel]}"></i>${a.nivel}</span>${a.porQue ? `<small>${a.porQue}</small>` : ""}</div>
<div><h3>Lo que funciona</h3><ul>${a.funciona.map((x) => `<li>${x}</li>`).join("")}</ul></div>
<div><h3>Lo que lo frena</h3><ul>${a.loFrena.map((x) => `<li>${x}</li>`).join("")}</ul></div>
</div>`,
    )
    .join("\n");
  return {
    clave: B.clave,
    nombre: B.nombre,
    palabras: B.palabras,
    bloque: "nivel_en_la_escala",
    variante: "base",
    cabeza: { rotulo: "Dónde está hoy", titulo: "El nivel de cada área", ...d.cabeza },
    cuerpo: `${leyenda}\n<div class="niveles">\n${filas}\n</div>\n${nota("Medido con la Escala de Rendimiento de Smarteam.")}`,
  };
}
