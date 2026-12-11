/**
 * lib/plantillas/secciones/configuracion.ts — los bloques de «1 · La configuración» del catálogo: propiedades por objeto,
 * pipelines, automatizaciones y formularios (11 dic). PURO.
 */
import { tonosDeEtapas, TONOS_DE_ETAPA } from "@/lib/planificacion/pipelines";
import { BLOQUES } from "./catalogo";
import { estadoDePropiedad, leyendaDe, origen, sistema, type EstadoDePropiedad, type Origen } from "./chips";
import { idDe, mono, nota, tabla } from "./html";
import type { Cabeza, Seccion } from "./seccion";

const cabezaDe = (base: Cabeza, c?: Partial<Cabeza>): Cabeza => ({ ...base, ...c });

/* ── Propiedades por objeto ─────────────────────────────────────────────────── */

export interface FilaDePropiedad {
  propiedad: string;
  interno: string;
  tipo: string;
  opciones?: string;
  obligatoria?: boolean;
  estado: EstadoDePropiedad;
  paraQue: string;
  origen: Origen;
  /** Solo en una integración: el campo del otro sistema y cómo se transforma. */
  vieneDe?: string;
  transformacion?: string;
}

export interface ObjetoConPropiedades {
  objeto: string;
  grupos: readonly { grupo: string; filas: readonly FilaDePropiedad[] }[];
}

const COLUMNAS_DE_PROPIEDADES = [
  { texto: "Propiedad", ancho: "16%" },
  { texto: "Nombre interno", ancho: "15%" },
  { texto: "Tipo", ancho: "9%" },
  { texto: "Opciones", ancho: "17%" },
  { texto: "Oblig.", ancho: "7%" },
  { texto: "Estado", ancho: "9%" },
  { texto: "Para qué", ancho: "17%" },
  { texto: "Origen", ancho: "10%" },
] as const;
const COLUMNAS_DE_LA_INTEGRACION = [
  { texto: "Propiedad", ancho: "14%" },
  { texto: "Nombre interno", ancho: "13%" },
  { texto: "Tipo", ancho: "8%" },
  { texto: "Opciones", ancho: "9%" },
  { texto: "Oblig.", ancho: "6%" },
  { texto: "Estado", ancho: "9%" },
  { texto: "Para qué", ancho: "13%" },
  { texto: "Origen", ancho: "9%" },
  { texto: "Viene de", ancho: "9%" },
  { texto: "Transformación", ancho: "10%" },
] as const;

/**
 * Propiedades por objeto. `variante: "integracion"` suma «Viene de» y «Transformación» al final (y exige que cada fila los
 * traiga). El id de cada pestaña es `prop-<objeto>`.
 */
export function propiedades(d: { cabeza?: Partial<Cabeza>; objetos: readonly ObjetoConPropiedades[]; variante?: "integracion" }): Seccion {
  const B = BLOQUES.propiedades;
  const integra = d.variante === "integracion";
  const columnas = integra ? COLUMNAS_DE_LA_INTEGRACION : COLUMNAS_DE_PROPIEDADES;
  const cuantas = (o: ObjetoConPropiedades) => o.grupos.reduce((n, g) => n + g.filas.length, 0);
  const botones = d.objetos
    .map((o, i) => `<button class="tab" role="tab" data-tab="prop-${idDe(o.objeto)}" aria-selected="${i === 0}">${o.objeto} · ${cuantas(o)}</button>`)
    .join("\n");
  const paneles = d.objetos
    .map((o, i) => {
      const filas = o.grupos.flatMap((g) => [
        { grupo: g.grupo, n: g.filas.length },
        ...g.filas.map((f) => {
          const celdas = [
            f.propiedad,
            mono(f.interno),
            f.tipo,
            f.opciones ?? "—",
            f.obligatoria ? "Sí" : "No",
            estadoDePropiedad(f.estado),
            f.paraQue,
            origen(f.origen),
          ];
          return integra ? [...celdas, f.vieneDe ?? "—", f.transformacion ?? "—"] : celdas;
        }),
      ]);
      return `<div data-panel="prop-${idDe(o.objeto)}"${i === 0 ? "" : " hidden"}>${tabla(columnas, filas, { densa: true })}</div>`;
    })
    .join("\n");
  return {
    clave: B.clave,
    nombre: B.nombre,
    palabras: B.palabras,
    bloque: "propiedades",
    variante: integra ? "integracion" : "base",
    cabeza: cabezaDe(
      {
        rotulo: "Lo que guarda cada objeto",
        titulo: "Propiedades por objeto",
        bajada: "Los datos que HubSpot va a guardar y para qué sirve cada uno, agrupados como vas a verlos en la ficha de cada registro.",
      },
      d.cabeza,
    ),
    cuerpo: `<div class="tabs" data-tabs="">
<div class="leyenda-fila">${leyendaDe("propiedad")}</div>
<div class="tablist noprint" role="tablist" aria-label="Objetos">
${botones}
</div>
${paneles}
</div>`,
  };
}

/* ── Pipelines ─────────────────────────────────────────────────────────────── */

export interface EtapaDelPipeline {
  nombre: string;
  /** Solo en negocios: «20 % de cierre». */
  probabilidad?: string;
  cierre?: "ganado" | "perdido";
  entraCuando: string;
  sePide?: string;
  /** Una persona («El asesor») o, si la mueve un sistema, su chip con `sistema()`. */
  quienLaMueve: string;
  pasaSolo?: string;
  origen: Origen;
}

export interface PipelineDelBloque {
  /** El objeto de HubSpot: «Negocios», «Leads», «Tickets». */
  objeto: string;
  nombre: string;
  paraQue: string;
  origen?: { de: Origen; detalle?: string };
  etapas: readonly EtapaDelPipeline[];
}

/** Tus pipelines. `variante: "sistema"` cuando las etapas las mueve un sistema (la integración). */
export function pipelines(d: { cabeza?: Partial<Cabeza>; pipelines: readonly PipelineDelBloque[]; variante?: "sistema" }): Seccion {
  const B = BLOQUES.pipelines;
  const recuadros = d.pipelines.map((p) => {
    const tonos = tonosDeEtapas(p.etapas.map((e) => ({ cierre: e.cierre ?? "" })));
    const etapas = p.etapas
      .map((e, i) => {
        const t = TONOS_DE_ETAPA[tonos[i]];
        const prob = e.probabilidad ? `<span class="prob">${e.probabilidad}</span>` : "";
        const lineas = [
          `<span><b>Entra cuando</b>${e.entraCuando}</span>`,
          e.sePide ? `<span><b>Se pide</b>${e.sePide}</span>` : "",
          `<span><b>Quién la mueve</b>${e.quienLaMueve}</span>`,
          e.pasaSolo ? `<span><b>Pasa solo</b>${e.pasaSolo}</span>` : "",
          `<span>${origen(e.origen)}</span>`,
        ].join("");
        return `<div><div class="blk${i === 0 ? " uno" : ""}" style="background:${t.fondo};color:${t.texto}">${e.nombre}${prob}</div><div class="etc">${lineas}</div></div>`;
      })
      .join("\n");
    const minimo = Math.max(560, p.etapas.length * 165);
    return `<div class="pipeline">
<div class="cabeza"><div>${sistema(p.objeto)} <b>${p.nombre}</b> <small>${p.paraQue}</small></div>${p.origen ? origen(p.origen.de, p.origen.detalle) : ""}</div>
<div style="overflow-x:auto"><div class="etapas" style="grid-template-columns:repeat(${p.etapas.length},minmax(0,1fr));min-width:${minimo}px">
${etapas}
</div></div>
</div>`;
  });
  return {
    clave: B.clave,
    nombre: B.nombre,
    palabras: B.palabras,
    bloque: "pipelines",
    variante: d.variante ?? "base",
    cabeza: cabezaDe(
      {
        rotulo: "Las etapas",
        titulo: "Tus pipelines",
        bajada: "Cada bloque es una etapa. Debajo, qué tiene que pasar para entrar, qué se pide, quién la mueve y qué pasa solo.",
      },
      d.cabeza,
    ),
    cuerpo: recuadros.join("\n"),
  };
}

/* ── Automatizaciones ──────────────────────────────────────────────────────── */

export interface FilaDeAutomatizacion {
  nombre: string;
  /** «Lead · Sales Hub». */
  objetoYHub: string;
  cuandoPasa: string;
  queHace: string;
  paraQue: string;
  origen: Origen;
}

export function automatizaciones(d: { cabeza?: Partial<Cabeza>; filas: readonly FilaDeAutomatizacion[] }): Seccion {
  const B = BLOQUES.automatizaciones;
  return {
    clave: B.clave,
    nombre: B.nombre,
    palabras: B.palabras,
    bloque: "automatizaciones",
    variante: "base",
    cabeza: cabezaDe(
      { rotulo: "Lo que pasa solo", titulo: "Automatizaciones", bajada: "Lo que HubSpot hace sin que nadie lo pida, cuándo pasa y para qué sirve." },
      d.cabeza,
    ),
    cuerpo: tabla(
      [
        { texto: "Automatización", ancho: "24%" },
        { texto: "Cuándo pasa", ancho: "20%" },
        { texto: "Qué hace", ancho: "22%" },
        { texto: "Para qué sirve", ancho: "22%" },
        { texto: "Origen", ancho: "12%" },
      ],
      d.filas.map((f) => [`${f.nombre}<span class="sub">${f.objetoYHub}</span>`, f.cuandoPasa, f.queHace, f.paraQue, origen(f.origen)]),
    ),
  };
}

/* ── Formularios ───────────────────────────────────────────────────────────── */

export interface Formulario {
  nombre: string;
  origen: Origen;
  /** «Lead · página «Proyectos» del sitio». */
  objetoYDonde: string;
  /** Los campos; con * al final, obligatorio. */
  campos: readonly string[];
  alEnviarlo: string;
}

export function formularios(d: { cabeza?: Partial<Cabeza>; formularios: readonly Formulario[] }): Seccion {
  const B = BLOQUES.formularios;
  const tarjetas = d.formularios
    .map(
      (f) => `<div class="tarjeta">
<div style="display:flex;justify-content:space-between;gap:8px;align-items:flex-start"><b>${f.nombre}</b>${origen(f.origen)}</div>
<span class="nota">${f.objetoYDonde}</span>
<ul class="pastillas">${f.campos.map((c) => `<li class="col">${c}</li>`).join("")}</ul>
<div class="pie"><span><b>Al enviarlo:</b> ${f.alEnviarlo}</span></div>
</div>`,
    )
    .join("\n");
  return {
    clave: B.clave,
    nombre: B.nombre,
    palabras: B.palabras,
    bloque: "formularios",
    variante: "base",
    cabeza: cabezaDe({ rotulo: "Lo que pide cada uno", titulo: "Formularios" }, d.cabeza),
    cuerpo: `<div class="tarjetas">\n${tarjetas}\n</div>\n${nota("* obligatorio.")}`,
  };
}
