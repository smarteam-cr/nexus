/**
 * lib/conector-claude/reuniones.ts — lo que la herramienta `reuniones` le dice a Claude de cada reunión (2026-12-10).
 * PURO (la prueba es ./reuniones.test.ts); la herramienta está en ./herramientas-server.ts.
 *
 * Pedido de Elías antes del ejercicio de Customer Success con el Diseño de la integración: que desde Claude sea fácil
 * decidir qué contexto de Nexus usar. Claude muestra las reuniones candidatas, propone cuáles y pregunta. Para eso cada
 * reunión dice de qué proyecto es, de qué trató en una línea y quién es quién entre los asistentes.
 *
 *  - De qué trató: SOLO de lo que ya está guardado (la línea «Resumen» de las notas de Gemini o la primera oración de la
 *    minuta). Nunca se llama a la IA para esto; sin nada guardado, no va.
 *  - Quién es quién: la regla de «Quién estuvo» (lib/sessions/quien-estuvo.ts), sin una regla nueva de quién es de la
 *    empresa. Aquí solo se dice en pocas palabras.
 */
import type { PersonaDeLaReunion, QuienEstuvo } from "@/lib/sessions/quien-estuvo";
import { titularDeLasNotasDeGemini } from "@/lib/contexto/material-cronograma";

/**
 * Lo que Claude hace antes de llenar una plantilla para un cliente (Elías, 10 dic): no elige las reuniones solo. Lo lee en
 * `plantillas`, en `leer_plantilla` y en la descripción de `reuniones`; nunca en `reuniones_al_contexto`, que es otra cosa
 * (las reuniones que lee la IA de Nexus al generar un documento).
 */
export const ANTES_DE_LLENARLA =
  "Antes de llenarla para un cliente, trae sus reuniones con la herramienta reuniones y muéstrale a la persona las candidatas: agrupadas por proyecto o por serie (las que se repiten con el mismo título), las del cliente aparte de las de puertas adentro, cada una con su fecha y de qué trató, y marca cuáles propones usar. Pregúntale: «¿Uso estas o eliges otras?». Si ya dijo qué reuniones usar, no preguntes.";

/** Cuántos caracteres tiene, como mucho, la línea de qué trató. */
export const TOPE_DE_LA_LINEA = 160;
/** Cuántas personas de cada lado se nombran; las demás van como «y N más». */
export const TOPE_POR_LADO = 8;

/** Una línea, sin markdown ni espacios de más, cortada en una palabra si se pasa del tope. */
export function enUnaLinea(texto: string, tope = TOPE_DE_LA_LINEA): string {
  const limpio = texto.replace(/[*_#`]+/g, "").replace(/\s+/g, " ").trim();
  if (limpio.length <= tope) return limpio;
  const corte = limpio.slice(0, tope - 1);
  const espacio = corte.lastIndexOf(" ");
  return `${(espacio > tope / 2 ? corte.slice(0, espacio) : corte).replace(/[\s,;:.]+$/, "")}…`;
}

/** La primera oración de un texto. */
const primeraOracion = (texto: string) => texto.trim().split(/(?<=[.!?])\s+/)[0] ?? "";

/**
 * De qué trató una reunión, en una línea, de lo que ya está guardado: el titular del resumen de Gemini y, sin él, la
 * primera oración de la minuta. null sin nada guardado (no se inventa ni se llama a la IA).
 */
export function deQueTrato(r: { titulo: string; summary: unknown; minuta: string | null | undefined }): string | null {
  const s = r.summary && typeof r.summary === "object" ? (r.summary as { overview?: unknown }) : null;
  const overview = typeof s?.overview === "string" ? s.overview : "";
  const deGemini = overview.trim() ? titularDeLasNotasDeGemini(overview, r.titulo) : null;
  if (deGemini) return enUnaLinea(deGemini);
  const deLaMinuta = r.minuta?.trim() ? primeraOracion(r.minuta) : "";
  return deLaMinuta ? enUnaLinea(deLaMinuta) : null;
}

export interface AsistentesParaClaude {
  /** «Estuvieron 4 de 6 · 2 del cliente», o «6 invitados · 1 del cliente» sin la asistencia de Meet. */
  resumen: string;
  smarteam?: string[];
  cliente?: string[];
  otros?: string[];
}

/** Cómo se nombra a una persona de cada lado: el equipo por su nombre, el cliente con su cargo, los demás con su correo. */
function nombrar(p: PersonaDeLaReunion, conAsistencia: boolean): string {
  let base: string;
  if (p.lado === "smarteam") base = p.nombre ?? p.correo ?? "alguien sin correo";
  else if (p.lado === "cliente") base = p.nombre ? (p.cargo ? `${p.nombre} (${p.cargo})` : `${p.nombre} (${p.correo ?? "sin correo"})`) : (p.correo ?? "alguien sin correo");
  else base = p.nombre && p.correo ? `${p.nombre} (${p.correo})` : (p.correo ?? p.nombre ?? "alguien sin correo");
  return conAsistencia && p.entro === false ? `${base}, no entró` : base;
}

/** Quién es quién entre los asistentes, por lado (Smarteam, el cliente y otros), en pocas palabras. */
export function asistentesParaClaude(q: QuienEstuvo): AsistentesParaClaude {
  const lado = (l: PersonaDeLaReunion["lado"]) => {
    const nombres = q.personas.filter((p) => p.lado === l).map((p) => nombrar(p, q.conAsistencia));
    if (!nombres.length) return undefined;
    return nombres.length > TOPE_POR_LADO ? [...nombres.slice(0, TOPE_POR_LADO), `y ${nombres.length - TOPE_POR_LADO} más`] : nombres;
  };
  const smarteam = lado("smarteam");
  const cliente = lado("cliente");
  const otros = lado("otro");
  return { resumen: q.resumen, ...(smarteam ? { smarteam } : {}), ...(cliente ? { cliente } : {}), ...(otros ? { otros } : {}) };
}

/** Los nombres de los proyectos de una reunión, en una frase («CEMACO y Cemaco Internacional - CRM»). */
export function nombresDeProyectos(nombres: readonly string[]): string | null {
  const n = nombres.map((s) => s.trim()).filter(Boolean);
  if (!n.length) return null;
  return n.length === 1 ? n[0] : `${n.slice(0, -1).join(", ")} y ${n[n.length - 1]}`;
}

/** Costa Rica es UTC-6 todo el año: el día empieza a las 06:00 UTC. */
export const inicioDelDia = (diaIso: string) => new Date(`${diaIso}T06:00:00.000Z`);
/** El final de un día de Costa Rica: el inicio del siguiente (sin incluirlo). */
export const finDelDia = (diaIso: string) => new Date(inicioDelDia(diaIso).getTime() + 86_400_000);

/**
 * Lo que se busca, como lo entiende la búsqueda de Postgres (`websearch_to_tsquery`): una frase va entre comillas rectas,
 * y Claude suele escribir «…» o “…” (2026-12-11).
 */
export function consultaParaBuscar(q: string): string {
  return q.replace(/[«»“”„]/g, '"').replace(/\s+/g, " ").trim();
}

/**
 * La misma búsqueda con CUALQUIERA de las palabras (« or »), para el segundo intento: varias palabras sueltas se buscan
 * todas juntas en un mismo turno, y medido en producción (9 al 10 dic) 4 de 9 búsquedas volvieron vacías. null si no
 * aplica: una frase entre comillas, un « or » ya escrito o menos de dos palabras que sirvan.
 */
export function conCualquieraDeLasPalabras(q: string): string | null {
  const c = consultaParaBuscar(q);
  if (c.includes('"') || /\sor\s/i.test(` ${c} `) || /(^|\s)-\S/.test(c)) return null;
  const palabras = [...new Set(c.split(" ").filter((p) => p.replace(/[^\p{L}\p{N}]/gu, "").length >= 3))];
  return palabras.length >= 2 ? palabras.join(" or ") : null;
}

/** Cuántos caracteres de notas se devuelven por reunión en `notas_de_reuniones` (lo principal va primero). */
export const TOPE_DE_NOTAS_POR_REUNION = 4_000;

/**
 * Las notas de una reunión con su tope: lo principal (la minuta, los compromisos, el resumen) va entero hasta el tope;
 * la cola (el detalle) se recorta primero. `recortada` si quedó algo afuera.
 */
export function notasConTope(contenido: { texto: string; esencial: number }, tope = TOPE_DE_NOTAS_POR_REUNION): { notas: string; recortada: boolean } {
  const texto = contenido.texto.trim();
  if (texto.length <= tope) return { notas: texto, recortada: false };
  const corte = texto.slice(0, tope);
  const salto = corte.lastIndexOf("\n");
  return { notas: `${(salto > tope / 2 ? corte.slice(0, salto) : corte).trimEnd()}\n[…]`, recortada: true };
}
