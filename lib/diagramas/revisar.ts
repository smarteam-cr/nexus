/**
 * lib/diagramas/revisar.ts — LEE LOS DIAGRAMAS de un documento armado en Claude (16 dic; DECISIONS «Nexus tiene el método,
 * Claude dibuja»). PURO.
 *
 * Nexus no dibuja ni pinta estos diagramas: los lee del HTML guardado por sus marcas (./metodo.ts › «El HTML que Nexus
 * lee»). Con eso responde dos cosas:
 *  - al subir (`subir_documento`), qué no sigue el método, como aviso: el documento se guarda igual (las reglas de seguridad
 *    del HTML son otras, lib/plantillas/revisar-html.ts, y esas sí rechazan);
 *  - qué procesos e intenciones de una cuenta ya tienen su diagrama (`procesos_e_intenciones`): un diagrama cuenta si
 *    trae su SVG, dice a qué proceso o intención pertenece y no le quedan huecos [[ ]].
 */
import { CASOS_DE_DIAGRAMA, TOPES, VERSION_DEL_METODO, type CasoDeDiagrama } from "./metodo";

export interface DiagramaLeido {
  caso: string;
  /** La versión del método con que se hizo (`data-metodo`), o null si no lo dice. */
  metodo: number | null;
  proceso: string | null;
  intencion: string | null;
  /** Una copia (la de «Lado a lado»): no cuenta dos veces. */
  copia: boolean;
  /** La parte, si el proceso se partió en dos diagramas. */
  parte: string | null;
  conSvg: boolean;
  trabas: number;
  cambios: number;
  conHuecos: boolean;
}

const APERTURA = /<figure\b[^>]*\bdata-diagrama\s*=\s*["']([^"']*)["'][^>]*>/gi;

function atributo(etiqueta: string, nombre: string): string | null {
  const m = new RegExp(`\\b${nombre}\\s*=\\s*["']([^"']*)["']`, "i").exec(etiqueta);
  return m ? m[1].trim() : null;
}

const cuantas = (texto: string, marca: string) => (texto.match(new RegExp(`data-marca\\s*=\\s*["']${marca}["']`, "gi")) ?? []).length;

/** Los diagramas del HTML, en orden. Un figure sin cierre se lee hasta el final. */
export function leerDiagramas(html: string): DiagramaLeido[] {
  const out: DiagramaLeido[] = [];
  for (const m of html.matchAll(APERTURA)) {
    const etiqueta = m[0];
    const desde = (m.index ?? 0) + etiqueta.length;
    const cierre = html.toLowerCase().indexOf("</figure>", desde);
    const cuerpo = html.slice(desde, cierre === -1 ? html.length : cierre);
    const metodo = Number(atributo(etiqueta, "data-metodo"));
    out.push({
      caso: m[1].trim(),
      metodo: Number.isInteger(metodo) && metodo > 0 ? metodo : null,
      proceso: atributo(etiqueta, "data-proceso") || null,
      intencion: atributo(etiqueta, "data-intencion") || null,
      copia: !!atributo(etiqueta, "data-copia"),
      parte: atributo(etiqueta, "data-parte") || null,
      conSvg: /<svg\b[^>]*\bviewBox\s*=/i.test(cuerpo),
      trabas: cuantas(cuerpo, "traba"),
      cambios: cuantas(cuerpo, "cambio"),
      conHuecos: cuerpo.includes("[["),
    });
  }
  return out;
}

const esCaso = (c: string): c is CasoDeDiagrama => (CASOS_DE_DIAGRAMA as readonly string[]).includes(c);

/** ¿El diagrama cuenta como hecho? Con su SVG, ligado a su proceso o intención y sin huecos. */
export function diagramaHecho(d: DiagramaLeido): boolean {
  if (!esCaso(d.caso) || !d.conSvg || d.conHuecos || d.copia) return false;
  return d.caso === "intencion" ? !!d.intencion : !!d.proceso;
}

/** Lo que no sigue el método, en palabras para Claude. Vacío = sigue el método (o no trae diagramas). */
export function avisosDeLosDiagramas(html: string): string[] {
  const avisos: string[] = [];
  const todos = leerDiagramas(html);
  for (const d of todos) {
    const cual = `El diagrama «${d.caso}»${d.proceso ? ` de «${d.proceso}»` : d.intencion ? ` de «${d.intencion}»` : ""}`;
    if (!esCaso(d.caso)) {
      avisos.push(`«${d.caso}» no es un caso del método: data-diagrama va con ${CASOS_DE_DIAGRAMA.join(", ")}.`);
      continue;
    }
    if (d.metodo === null) avisos.push(`${cual} no dice con qué versión del método se hizo: suma data-metodo="${VERSION_DEL_METODO}".`);
    else if (d.metodo > VERSION_DEL_METODO) avisos.push(`${cual} dice data-metodo="${d.metodo}", y la versión vigente es la ${VERSION_DEL_METODO}.`);
    if (!d.conSvg) avisos.push(`${cual} no trae su SVG con viewBox: el diagrama va dibujado dentro del HTML.`);
    if (d.caso === "intencion" && !d.intencion)
      avisos.push(`${cual} no dice de qué intención es: suma data-intencion con el id del resultado (lo da procesos_e_intenciones).`);
    if (d.caso !== "intencion" && !d.proceso) avisos.push(`${cual} no dice de qué proceso es: suma data-proceso con el id que da procesos_e_intenciones.`);
    if (d.conHuecos) avisos.push(`${cual} tiene huecos [[ ]] sin llenar.`);
    if (d.trabas > TOPES.trabas) avisos.push(`${cual} marca ${d.trabas} trabas: el método dibuja 5 como máximo (las demás van en la tabla, con «—»).`);
    if (d.cambios > TOPES.cambios) avisos.push(`${cual} marca ${d.cambios} cambios: el método dibuja 8 como máximo.`);
    if (d.caso === "proceso-hoy" && d.cambios) avisos.push(`${cual} tiene marcas de cambio: en el de hoy solo van las trabas (en rojo).`);
    if (d.caso === "proceso-futuro" && d.trabas) avisos.push(`${cual} tiene marcas de traba: en el futuro solo van los cambios (en azul).`);
  }
  // Hoy y el futuro del mismo documento hablan del mismo proceso.
  const procesos = new Set(todos.filter((d) => d.caso.startsWith("proceso-") && d.proceso).map((d) => d.proceso));
  const hoy = todos.some((d) => d.caso === "proceso-hoy");
  const futuro = todos.some((d) => d.caso === "proceso-futuro");
  if (hoy && futuro && procesos.size > 1)
    avisos.push(`El diagrama de hoy y el futuro dicen procesos distintos (${[...procesos].join(", ")}): un documento de proceso es de un solo proceso.`);
  return avisos;
}

export interface DiagramasDeUnDocumento {
  /** Por proceso: qué diagramas tiene hechos. */
  procesos: Map<string, { hoy: boolean; futuro: boolean }>;
  /** Las intenciones con su diagrama hecho. */
  intenciones: Set<string>;
}

/** Lo que un documento aporta a la cobertura de su cuenta (solo los diagramas hechos). */
export function coberturaDelDocumento(html: string): DiagramasDeUnDocumento {
  const procesos = new Map<string, { hoy: boolean; futuro: boolean }>();
  const intenciones = new Set<string>();
  for (const d of leerDiagramas(html)) {
    if (!diagramaHecho(d)) continue;
    if (d.caso === "intencion") intenciones.add(d.intencion!);
    else {
      const p = procesos.get(d.proceso!) ?? { hoy: false, futuro: false };
      if (d.caso === "proceso-hoy") p.hoy = true;
      if (d.caso === "proceso-futuro") p.futuro = true;
      procesos.set(d.proceso!, p);
    }
  }
  return { procesos, intenciones };
}

/** El id de un proceso a partir de su nombre: minúsculas, sin tildes, con guiones. Lo usan Nexus y el método. */
export function idDeProceso(nombre: string): string {
  return nombre
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9ñ]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}
