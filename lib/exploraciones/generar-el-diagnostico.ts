/**
 * lib/exploraciones/generar-el-diagnostico.ts — «Generar con Nexus» en un clic, como lo sigue la pantalla (9 dic, Elías con
 * TEC · TAE). PURO y client-safe: sin base de datos ni React; la espera recibe la red y el reloj.
 *
 * Un clic hace dos pasos en el servidor (agente.ts › `luegoElDiagnostico`): 1) lee lo nuevo y propone los niveles (la
 * corrida «posicionar» del agente de la exploración); 2) al terminar bien, escribe el diagnóstico (la corrida del Resumen,
 * resumen-de-la-escala-server.ts). Son dos corridas, con dos seguimientos que ya existían (seguimiento-de-corrida.ts y
 * corrida-del-resumen.ts). Acá se juntan en UNA cosa para la persona: en qué paso va, desde cuándo, y la espera del
 * instante entre los dos (la ubicación terminó y el Resumen todavía no aparece): sin ella, el botón se habilitaba unos
 * segundos y la pantalla parecía haber terminado.
 */
import type { CorridaDelResumen } from "./corrida-del-resumen";
import type { CorridaEnCurso } from "./seguimiento-de-corrida";

/** Los dos pasos, en palabras de la pantalla. */
export const PASOS_DE_GENERAR = {
  leer: "Lee lo nuevo y propone los niveles",
  escribir: "Escribe el diagnóstico",
} as const;

/**
 * Lo que tarda todo, más o menos: lo dice el progreso. Medido el 9 dic en producción (30 días): leer y proponer los niveles
 * tarda de 2 a 3,3 min (la mitad, menos de 2,5) y el Resumen sin cortarse, de 1,5 a 4,3 min (la mitad, menos de 2,5): unos 5
 * en total. Con 4, una corrida normal ya pasaba lo que decía la pantalla.
 */
export const MINUTOS_DE_GENERAR = 5;

type Ubicacion = Pick<CorridaEnCurso, "id" | "modo" | "estado" | "fase" | "empezo" | "termino" | "luegoElDiagnostico">;
type Escritura = Pick<CorridaDelResumen, "id" | "estado" | "fase" | "empezo"> & { detenida?: true };

/** Cuánto puede tardar el servidor en arrancar el Resumen después de que la ubicación terminó (lo arranca en segundos). */
const HUECO_MS = 2 * 60_000;

/**
 * ¿Esta corrida del Resumen es la de esta ubicación? La que empezó después de que la ubicación empezó y, si ya terminó,
 * enseguida (un Resumen pedido a mano una hora después no es su segundo paso).
 */
export function esLaDeLaUbicacion(resumen: Pick<CorridaDelResumen, "empezo"> | null | undefined, ubicar: Pick<CorridaEnCurso, "empezo" | "termino">): boolean {
  if (!resumen) return false;
  const empezo = Date.parse(resumen.empezo);
  if (!(empezo > Date.parse(ubicar.empezo))) return false;
  return !ubicar.termino || empezo - Date.parse(ubicar.termino) <= HUECO_MS;
}

export type PasoDeGenerar = keyof typeof PASOS_DE_GENERAR;

/** En qué va «Generar con Nexus»: sus pasos (los dos, o solo escribir si no había nada nuevo que leer), el que va, la fase real y desde cuándo corre todo. */
export interface EnQueVa {
  pasos: PasoDeGenerar[];
  actual: PasoDeGenerar;
  fase: string;
  /** Desde cuándo corre todo el pedido (el primer paso), o null mientras arranca. */
  desde: string | null;
}

/**
 * En qué va, o null si Nexus no está generando. `esperando`: la ubicación (su id) cuyo Resumen todavía no aparece
 * (`crearEsperaDelResumen`). `lanzando`: qué se está pidiendo (todavía no hay corrida que seguir).
 */
export function enQueVaGenerar(o: {
  ubicar: Ubicacion | null;
  resumen: Escritura | null;
  esperando: string | null;
  lanzando: { leer: boolean; escribir: boolean };
}): EnQueVa | null {
  const u = o.ubicar?.modo === "posicionar" ? o.ubicar : null;
  const conDiagnostico = !!u?.luegoElDiagnostico;
  const ambos: PasoDeGenerar[] = ["leer", "escribir"];
  if (u?.estado === "RUNNING") return { pasos: conDiagnostico ? ambos : ["leer"], actual: "leer", fase: u.fase ?? "Empezando…", desde: u.empezo };
  const r = o.resumen;
  if (r?.estado === "RUNNING" && !r.detenida) {
    const delGenerar = !!u && conDiagnostico && esLaDeLaUbicacion(r, u);
    return { pasos: delGenerar ? ambos : ["escribir"], actual: "escribir", fase: r.fase ?? "Empezando…", desde: delGenerar ? u!.empezo : r.empezo };
  }
  if (u && conDiagnostico && o.esperando === u.id && u.estado === "DONE") return { pasos: ambos, actual: "escribir", fase: "Empezando…", desde: u.empezo };
  if (o.lanzando.leer) return { pasos: ambos, actual: "leer", fase: "Empezando…", desde: null };
  if (o.lanzando.escribir) return { pasos: ["escribir"], actual: "escribir", fase: "Empezando…", desde: null };
  return null;
}

/** Lo que se le dice a la persona cuando terminó todo (un toast). */
export function avisoAlTerminarElDiagnostico(r: Pick<CorridaDelResumen, "estado" | "error">, cuanto: string): { tipo: "ok" | "error"; texto: string } {
  if (r.estado === "DONE") return { tipo: "ok", texto: `El diagnóstico está listo (${cuanto}): revísalo y publícalo cuando esté bien.` };
  return { tipo: "error", texto: `No se escribió el diagnóstico: ${r.error ?? "algo falló."}` };
}

// ── La espera entre los dos pasos ──────────────────────────────────────────────

export interface RedDeLaEspera {
  /** Consulta el Resumen (y, si corre, lo sigue hasta que termina). Es `mirar` del seguimiento del Resumen. */
  mirar: () => Promise<void>;
  /** La última corrida del Resumen que conoce el seguimiento. */
  ultima: () => CorridaDelResumen | null;
  esperar: (ms: number) => Promise<void>;
}

/** Cada cuánto se mira y cuántas veces, como mucho (40 × 3 s = 2 minutos: el servidor lo crea en segundos). */
const CADA_MS = 3000;
const VUELTAS = 40;

export interface EsperaDelResumen {
  /** La ubicación cuyo Resumen se espera (null: ninguna). */
  esperando: () => string | null;
  suscribir: (oyente: () => void) => () => void;
  /**
   * Lo que se ve de la ubicación en cada vuelta: si corre, se anota; cuando termina BIEN una que se vio correr (en esta
   * pestaña) y pidió el diagnóstico, se espera su Resumen y se lo sigue hasta que termina. Una que ya había terminado al
   * abrir no se espera: su Resumen ya está, o ya falló. Devuelve la corrida del Resumen al terminar (una sola vez por
   * ubicación), o null si no hay nada que esperar.
   */
  notar: (u: Ubicacion | null) => Promise<CorridaDelResumen | null>;
}

export function crearEsperaDelResumen(red: RedDeLaEspera): EsperaDelResumen {
  let esperando: string | null = null;
  const oyentes = new Set<() => void>();
  const poner = (v: string | null) => {
    esperando = v;
    for (const o of oyentes) o();
  };
  const vistasCorriendo = new Set<string>();
  const atendidas = new Set<string>();

  const esperarA = async (u: Ubicacion): Promise<CorridaDelResumen | null> => {
    poner(u.id);
    try {
      for (let i = 0; i < VUELTAS; i++) {
        await red.mirar();
        const r = red.ultima();
        // `mirar` sigue la corrida viva hasta que termina: si la que trae es la de esta ubicación, ya terminó (o se detuvo).
        if (esLaDeLaUbicacion(r, u) && r!.estado !== "RUNNING") return r;
        if (esLaDeLaUbicacion(r, u)) continue;
        await red.esperar(CADA_MS);
      }
      return null;
    } catch {
      return null;
    } finally {
      if (esperando === u.id) poner(null);
    }
  };

  return {
    esperando: () => esperando,
    suscribir: (o) => {
      oyentes.add(o);
      return () => oyentes.delete(o);
    },
    notar: async (u) => {
      if (!u || u.modo !== "posicionar" || !u.luegoElDiagnostico) return null;
      if (u.estado === "RUNNING") {
        vistasCorriendo.add(u.id);
        return null;
      }
      if (u.estado !== "DONE" || !vistasCorriendo.has(u.id) || atendidas.has(u.id)) return null;
      atendidas.add(u.id);
      return esperarA(u);
    },
  };
}
