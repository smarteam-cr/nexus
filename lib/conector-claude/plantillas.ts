/**
 * lib/conector-claude/plantillas.ts — las plantillas de documentos para el conector de Claude (2026-12-05): qué se puede
 * crear en un proyecto, con qué plantillas y con qué secciones. PURO y sin datos de clientes (la prueba es
 * ./plantillas.test.ts).
 *
 * ⛔ Sale de lo mismo que «+ Nuevo artefacto» (lib/artefactos/tipos.ts › `tiposCreablesPorClase`, y el catálogo de cada
 * tipo, lib/artefactos/catalogo.ts): nunca se escribe una lista aparte, así que no se desalinea. Las secciones de una
 * plantilla, con su rótulo, su para qué (la ⓘ) y lo que se le pide al agente (el `brief`, o su `agentHint`), salen de las
 * defs del motor de documentos.
 *
 * El buscador entiende nombres aproximados («diagnóstico de integraciones», «template de kickoff»): sin tildes, sin las
 * palabras de relleno, y cada palabra pesa más cuanto menos documentos la usan. Un tema que el nombre no dice pero que
 * es de otro tipo (lo de «integración» es del Diseño de la integración y del Requerimiento técnico, aunque se diga
 * «diagnóstico de…») va en `TEMAS`.
 */
import { CLASES_AL_CREAR, admiteCopias, plantillasDelTipo, tipoDeArtefacto, tiposCreablesPorClase, type TipoDeArtefacto } from "@/lib/artefactos/tipos";
import { defsDelTipo, seccionesDeUnaCopia, templateDelTipo } from "@/lib/artefactos/catalogo";
import { entregableDe } from "@/lib/entregables/registro";
import { templateDeLaPlantilla } from "@/lib/entregables/plantillas";
import type { BCSectionDef } from "@/components/landing/configs/business-case.defs";

/** Hasta cuántos caracteres de lo que se le pide al agente por sección (el brief entero puede ser largo). */
export const TOPE_DE_LO_QUE_PIDE = 700;

export interface PlantillaResumida {
  id: string;
  nombre: string;
  paraQue: string;
  /** La que Nexus recomienda para ese tipo (la marca de «+ Nuevo artefacto»). */
  recomendada: boolean;
  /**
   * ¿La genera `generar_documento` desde Claude? Solo las del documento de siempre de un entregable
   * (lib/entregables/registro.ts): las demás (una campaña, un informe de avance, un diseño de la integración) se crean en
   * Nexus › «+ Nuevo artefacto».
   */
  seGeneraDesdeClaude: boolean;
}

export interface TipoResumido {
  /** El tipo de documento (su id estable). */
  tipo: string;
  nombre: string;
  paraQue: string;
  /** «Lo ve el cliente» o «Interna», como en «+ Nuevo artefacto». */
  quienLoVe: string;
  plantillas: PlantillaResumida[];
}

export interface SeccionDeLaPlantilla {
  clave: string;
  rotulo: string;
  /** Para qué sirve (la ⓘ de la sección). */
  paraQue: string | null;
  /** Lo que se le pide al agente al escribirla (recortado), o null si la escribe una persona. */
  loQuePide: string | null;
}

/** ¿Es la plantilla del documento de siempre de un entregable (lib/entregables/registro.ts)? Esas las genera el botón «Generar». */
const delDocumentoDeSiempre = (tipo: string, plantillaId: string) => !!entregableDe(tipo)?.plantillas.some((p) => p.id === plantillaId);

/**
 * ¿`generar_documento` CREA un documento nuevo con esa plantilla y lo genera? (16 dic: «todo artefacto sale de una plantilla y
 * Claude puede usarlas todas»). Es lo mismo que «+ Nuevo artefacto» y su botón «Generar» (una copia del tipo,
 * lib/artefactos/copias-server.ts y lib/artefactos/lanzar-copia-server.ts): las plantillas de un tipo que admite copias del
 * motor y que no son la del documento de siempre (esas van por su botón). Quedan fuera la exploración y los cuestionarios
 * (no son documentos del motor: tienen su herramienta) y un tipo con documento de siempre y sin entregable (la Ejecución: su
 * primera plantilla toma ese documento, que se genera con su runner).
 */
export function seCreaNuevaDesdeClaude(tipo: string, plantillaId: string): boolean {
  const t = tipoDeArtefacto(tipo);
  if (!t || !admiteCopias(tipo) || t.sinDuplicar || t.soloDesdeClaude) return false;
  if (!plantillasDelTipo(tipo).some((p) => p.id === plantillaId)) return false;
  if (entregableDe(tipo)) return !delDocumentoDeSiempre(tipo, plantillaId);
  return !t.pieza;
}

/** ¿`generar_documento` genera esa plantilla? La del documento de siempre, o una nueva (`seCreaNuevaDesdeClaude`). */
export const seGeneraDesdeClaude = (tipo: string, plantillaId: string) => delDocumentoDeSiempre(tipo, plantillaId) || seCreaNuevaDesdeClaude(tipo, plantillaId);

/**
 * Las plantillas de un tipo: las de «+ Nuevo artefacto», y después las del documento de siempre que esa lista no trae (la
 * «Entrega» del cierre: «+ Nuevo artefacto» crea copias, el informe de avance o el aprendizaje).
 */
function plantillasConLasDeSiempre(tipo: string): PlantillaResumida[] {
  const deLaPantalla = plantillasDelTipo(tipo);
  const deSiempre = (entregableDe(tipo)?.plantillas ?? []).filter((p) => !deLaPantalla.some((x) => x.id === p.id));
  return [...deLaPantalla, ...deSiempre].map((p) => ({ id: p.id, nombre: p.nombre, paraQue: p.paraQue, recomendada: !!p.recomendada, seGeneraDesdeClaude: seGeneraDesdeClaude(tipo, p.id) }));
}

const resumir = (t: TipoDeArtefacto, quienLoVe: string): TipoResumido => ({
  tipo: t.id,
  nombre: t.nombre,
  paraQue: t.paraQue,
  quienLoVe,
  plantillas: plantillasConLasDeSiempre(t.id),
});

/** Todos los tipos que se crean en un proyecto, en el orden de «+ Nuevo artefacto», con sus plantillas. */
export function tiposConPlantillas(): TipoResumido[] {
  return tiposCreablesPorClase().flatMap((c) => c.tipos.map((t) => resumir(t, CLASES_AL_CREAR.find((x) => x.clase === c.clase)?.etiqueta ?? "")));
}

const recortar = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

/** Las secciones de una plantilla, en orden: las del template con que se genera, o las de una copia si no tiene template. */
export function seccionesDeLaPlantilla(tipo: string, plantillaId: string): SeccionDeLaPlantilla[] {
  let defs: readonly BCSectionDef[];
  try {
    defs = templateDelTipo(tipo, plantillaId).sections;
  } catch {
    if (entregableDe(tipo)?.plantillas.some((p) => p.id === plantillaId)) {
      // Una del documento de siempre que «+ Nuevo artefacto» no ofrece (la «Entrega»): su template, el mismo que genera.
      defs = templateDeLaPlantilla(plantillaId).sections;
    } else {
      // Un tipo que no se genera con un template del motor (los cuestionarios): las secciones con que nace.
      try {
        defs = seccionesDeUnaCopia(tipo, plantillaId);
      } catch {
        defs = [];
      }
    }
  }
  if (!defs.length) defs = defsDelTipo(tipo) ?? [];
  return defs.map((d) => {
    const pide = d.agentGenerated === false ? null : (d.brief || d.agentHint || "").trim();
    return { clave: d.key, rotulo: d.label, paraQue: d.tip ?? null, loQuePide: pide ? recortar(pide, TOPE_DE_LO_QUE_PIDE) : null };
  });
}

// ── El buscador ────────────────────────────────────────────────────────────────────────────────

const RELLENO = new Set(["de", "del", "la", "el", "los", "las", "para", "un", "una", "y", "o", "en", "con", "al", "a", "por", "que", "template", "templates", "plantilla", "plantillas", "documento", "documentos", "formato", "modelo", "trae", "traeme", "dame"]);

const sinTildes = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
/** Raíz pobre del español: «integraciones» → «integracion», «planes» → «plan», «kickoffs» → «kickoff». */
const raiz = (w: string) => (w.length > 6 && w.endsWith("es") ? w.slice(0, -2) : w.length > 4 && w.endsWith("s") ? w.slice(0, -1) : w);
export const palabrasDe = (s: string) =>
  sinTildes(s)
    .split(/[^a-z0-9ñ]+/)
    .filter((w) => w.length > 1 && !RELLENO.has(w))
    .map(raiz);

/**
 * Temas que el nombre no dice: una palabra que lleva a ciertos tipos aunque la frase nombre otro. Ej.: «diagnóstico de
 * integraciones» es el Diseño de la integración (y el Requerimiento técnico), no un Diagnóstico.
 */
const TEMAS: readonly { palabras: readonly string[]; tipos: readonly string[] }[] = [{ palabras: ["integracion", "integrar", "sincronizacion", "api", "erp"], tipos: ["integration-design", "tech-requirements"] }];

export interface Encontrada {
  tipo: string;
  plantilla: string;
  puntos: number;
}

/** Las plantillas que se parecen a lo pedido, la más parecida primero. [] si nada se parece. */
export function buscarPlantillas(pedido: string): Encontrada[] {
  const buscadas = [...new Set(palabrasDe(pedido))];
  if (!buscadas.length) return [];
  const entradas = tiposCreablesPorClase().flatMap((c) =>
    c.tipos.flatMap((t) =>
      plantillasConLasDeSiempre(t.id).map((p) => ({
        tipo: t.id,
        plantilla: p.id,
        recomendada: !!p.recomendada,
        campos: [
          { peso: 3, palabras: new Set(palabrasDe(`${t.nombre} ${p.nombre}`)) },
          { peso: 2, palabras: new Set(palabrasDe(`${t.id} ${p.id}`.replace(/-/g, " "))) },
          { peso: 1, palabras: new Set(palabrasDe(`${t.paraQue} ${p.paraQue}`)) },
        ],
      })),
    ),
  );
  const contiene = (ws: Set<string>, b: string) => ws.has(b) || (b.length >= 5 && [...ws].some((w) => w.length >= 5 && (w.startsWith(b) || b.startsWith(w))));
  const df = new Map(buscadas.map((b) => [b, entradas.filter((e) => e.campos.some((c) => contiene(c.palabras, b))).length]));
  const idf = (b: string) => Math.log(1 + entradas.length / Math.max(1, df.get(b) ?? 0));
  const temas = TEMAS.filter((t) => t.palabras.some((p) => buscadas.includes(p))).flatMap((t) => t.tipos);

  return entradas
    .map((e) => {
      let puntos = 0;
      for (const b of buscadas) {
        const peso = Math.max(0, ...e.campos.filter((c) => contiene(c.palabras, b)).map((c) => c.peso));
        puntos += peso * idf(b);
      }
      // Un tema suma aunque el nombre del tipo no lo diga («la plantilla de API» es de integración).
      if (temas.includes(e.tipo)) puntos += 10;
      // Entre parecidas, la recomendada de su tipo primero.
      if (puntos > 0 && e.recomendada) puntos += 0.5;
      return { tipo: e.tipo, plantilla: e.plantilla, puntos };
    })
    .filter((e) => e.puntos > 0)
    .sort((a, b) => b.puntos - a.puntos);
}

const igual = (a: string, b: string) => sinTildes(a).replace(/\s+/g, " ").trim() === sinTildes(b).replace(/\s+/g, " ").trim();

/**
 * La plantilla del motor (o el tipo) con ese id o ese nombre, como los da `plantillas`: LA búsqueda de «qué plantilla es»
 * (la usan `generar_documento` y `leer_plantilla`, para que no respondan distinto a lo mismo). Primero las plantillas,
 * después los tipos. null si no es ninguna.
 */
export function plantillaDelMotor(pedida: string): { tipo: TipoResumido; plantilla: PlantillaResumida | null } | null {
  const tipos = tiposConPlantillas();
  const es = (id: string, nombre: string) => igual(id, pedida) || igual(nombre, pedida);
  for (const t of tipos) {
    const p = t.plantillas.find((x) => es(x.id, x.nombre));
    if (p) return { tipo: t, plantilla: p };
  }
  const t = tipos.find((x) => es(x.tipo, x.nombre));
  return t ? { tipo: t, plantilla: null } : null;
}

/**
 * Dónde se crea un documento de esa plantilla del motor (o de ese tipo, sin plantilla): con `generar_documento` si es la
 * del documento de siempre, y en «+ Nuevo artefacto» si esa pantalla la ofrece (la «Entrega» no está ahí).
 */
export function dondeSeCrea(tipo: string, plantillaId: string | null): string {
  const nueva = plantillaId ? seCreaNuevaDesdeClaude(tipo, plantillaId) : !entregableDe(tipo) && plantillasDelTipo(tipo).some((p) => seCreaNuevaDesdeClaude(tipo, p.id));
  const generar = nueva || (plantillaId ? seGeneraDesdeClaude(tipo, plantillaId) : !!entregableDe(tipo)?.plantillas.length);
  const enLaPantalla = plantillaId ? plantillasDelTipo(tipo).some((p) => p.id === plantillaId) : true;
  const formas = [
    ...(nueva ? ["se crea y se genera desde Claude con generar_documento (un documento nuevo del proyecto)"] : generar ? ["se genera desde Claude con generar_documento"] : []),
    ...(enLaPantalla || !generar ? ["se crea en Nexus, en el proyecto › «+ Nuevo artefacto»"] : []),
  ];
  return formas.join(", o ");
}

/**
 * Una plantilla con la que `generar_documento` crea un documento nuevo (`seCreaNuevaDesdeClaude`), por su id o su nombre como
 * los da `plantillas`. null si no es ninguna de esas (puede ser la de un documento de siempre: esa va por `plantillaParaGenerar`).
 */
export function plantillaNuevaParaGenerar(pedida: string): { tipo: TipoResumido; plantilla: PlantillaResumida } | null {
  const m = plantillaDelMotor(pedida);
  return m?.plantilla && seCreaNuevaDesdeClaude(m.tipo.tipo, m.plantilla.id) ? { tipo: m.tipo, plantilla: m.plantilla } : null;
}

/**
 * La plantilla del documento de siempre de un entregable (la que usa `generar_documento`), por su id o por su nombre tal
 * como lo devuelve `plantillas`. Si el nombre es de una plantilla que solo se usa al crear un documento nuevo en Nexus (otro
 * tipo, o una copia como el «Informe de avance»), lo dice.
 */
export function plantillaParaGenerar(pieza: string, pedida: string): { ok: true; id: string } | { ok: false; texto: string } {
  const propias = entregableDe(pieza)?.plantillas ?? [];
  // Por su id, o por su nombre en cualquiera de las dos listas (la del documento de siempre y la de «+ Nuevo artefacto»
  // pueden nombrar distinto la misma: «Requerimiento técnico» e «Integraciones»).
  const nombrada = [...propias, ...plantillasDelTipo(pieza)].find((x) => igual(x.id, pedida) || igual(x.nombre, pedida));
  const p = nombrada ? propias.find((x) => x.id === nombrada.id) : undefined;
  if (p) return { ok: true, id: p.id };
  const otra = plantillaDelMotor(pedida);
  if (otra?.plantilla) {
    // De este mismo tipo y fuera del documento de siempre: solo se crea en Nexus. De otro tipo: dónde se crea ESA (la misma
    // respuesta que da leer_plantilla), que puede ser también desde Claude, pidiendo ese otro documento.
    const texto =
      otra.tipo.tipo === pieza
        ? `«${otra.plantilla.nombre}» es una plantilla de ${otra.tipo.nombre} que se usa al crear un documento nuevo: desde Claude todavía no se crea. Se crea en Nexus, en el proyecto › «+ Nuevo artefacto».`
        : `«${otra.plantilla.nombre}» es una plantilla de ${otra.tipo.nombre}, no de este documento: ${dondeSeCrea(otra.tipo.tipo, otra.plantilla.id)}.`;
    return { ok: false, texto };
  }
  const nombres = propias.map((x) => `«${x.nombre}»`).join(", ");
  return { ok: false, texto: `No hay una plantilla «${pedida}» para este documento.${nombres ? ` Las que hay: ${nombres}.` : ""} Consulta la herramienta plantillas.` };
}
