/**
 * lib/conector-claude/topes-server.ts — los topes del conector de Claude y el registro de cada llamada (fase 1,
 * docs/plan-conector-claude.md › 2.8). SERVER-ONLY.
 *
 * Por qué: el conector vive dentro de la app y comparte su pool de la base (10 conexiones en producción). La fase 0 midió
 * que UNA lectura de la memoria abre las 10 (el cargador lanza todo en paralelo). Entonces:
 *  - **Turnos:** como mucho 3 llamadas del conector a la vez, y de ellas UNA sola lectura de la memoria. La que no
 *    consigue turno en 8 segundos responde «Nexus está ocupado» en vez de esperar sin fin (Claude corta a los ~60 s).
 *    Los turnos son de este proceso: con un solo contenedor en producción, es el tope de toda la app.
 *  - **Por persona:** 30 lecturas por minuto y 300 por día (para ajustar en el piloto), contadas del registro. Solo
 *    cuentan las que llegaron a leer (`ok`, `no_existe`, `error`): las frenadas por el tope o por «ocupado» no, o un
 *    Claude que reintenta no saldría nunca del bloqueo, y la carga de otros le gastaría el cupo del día.
 *  - **Registro:** una fila por llamada en `LlamadaDelConector` (quién, qué herramienta, qué cuenta pidió, cuándo,
 *    cuántos caracteres devolvió y cuánto tardó). Nunca el contenido. Si la base no la puede guardar, la llamada sigue.
 */
import "server-only";
import { prisma } from "@/lib/db/prisma";

export const LLAMADAS_A_LA_VEZ = 3;
export const MEMORIAS_A_LA_VEZ = 1;
export const ESPERA_MAXIMA_MS = 8_000;
export const POR_MINUTO = 30;
export const POR_DIA = 300;

/** Un semáforo de este proceso, con espera máxima. */
export class Turnos {
  private ocupados = 0;
  private cola: Array<() => void> = [];
  constructor(private readonly maximo: number) {}

  /** Toma un turno; devuelve con qué soltarlo, o null si no hubo turno a tiempo. */
  async tomar(esperaMs = ESPERA_MAXIMA_MS): Promise<(() => void) | null> {
    if (this.ocupados < this.maximo) {
      this.ocupados++;
      return this.soltador();
    }
    return new Promise((resolver) => {
      let listo = false;
      const avisar = () => {
        if (listo) return;
        listo = true;
        clearTimeout(reloj);
        this.ocupados++;
        resolver(this.soltador());
      };
      const reloj = setTimeout(() => {
        if (listo) return;
        listo = true;
        this.cola = this.cola.filter((f) => f !== avisar);
        resolver(null);
      }, esperaMs);
      this.cola.push(avisar);
    });
  }

  private soltador() {
    let suelto = false;
    return () => {
      if (suelto) return;
      suelto = true;
      this.ocupados--;
      this.cola.shift()?.();
    };
  }
}

export const TURNOS_DEL_CONECTOR = new Turnos(LLAMADAS_A_LA_VEZ);
export const TURNOS_DE_LA_MEMORIA = new Turnos(MEMORIAS_A_LA_VEZ);

/** Corre `f` con un turno, o devuelve null si no lo consiguió a tiempo. */
export async function conTurno<T>(turnos: Turnos, f: () => Promise<T>, esperaMs = ESPERA_MAXIMA_MS): Promise<{ hecho: T } | null> {
  const soltar = await turnos.tomar(esperaMs);
  if (!soltar) return null;
  try {
    return { hecho: await f() };
  } finally {
    soltar();
  }
}

/** ¿La persona pasó su tope? Devuelve el motivo, o null. Si el registro no se puede leer, no frena (lo frenan los turnos). */
export async function motivoDelTope(appUserId: string, ahora = new Date()): Promise<string | null> {
  try {
    const leyo = { appUserId, resultado: { in: [...LAS_QUE_CUENTAN] } };
    const [minuto, dia] = await Promise.all([
      prisma.llamadaDelConector.count({ where: { ...leyo, createdAt: { gte: new Date(ahora.getTime() - 60_000) } } }),
      prisma.llamadaDelConector.count({ where: { ...leyo, createdAt: { gte: new Date(ahora.getTime() - 86_400_000) } } }),
    ]);
    if (minuto >= POR_MINUTO) return `Llegaste a ${POR_MINUTO} lecturas en un minuto. Espera un minuto y vuelve a intentarlo.`;
    if (dia >= POR_DIA) return `Llegaste a ${POR_DIA} lecturas en 24 horas, el tope del conector por persona. Vuelve a intentarlo mañana.`;
    return null;
  } catch (e) {
    console.error("[conector] no se pudo leer el registro para el tope:", e instanceof Error ? e.message : String(e));
    return null;
  }
}

export type ResultadoDeLaLlamada = "ok" | "no_existe" | "error" | "tope" | "ocupado";
/** Las que cuentan para el tope: las que llegaron a leer. */
const LAS_QUE_CUENTAN: readonly ResultadoDeLaLlamada[] = ["ok", "no_existe", "error"];

export interface LlamadaParaRegistrar {
  conexionId: string | null;
  appUserId: string;
  herramienta: string;
  cuentaPedida: string | null;
  resultado: ResultadoDeLaLlamada;
  caracteres: number;
  ms: number;
}

/** Deja la fila de la llamada. Nunca lanza: el registro no puede tumbar la respuesta. */
export async function registrarLlamada(l: LlamadaParaRegistrar): Promise<void> {
  try {
    await prisma.llamadaDelConector.create({ data: { ...l, cuentaPedida: l.cuentaPedida?.slice(0, 120) ?? null } });
  } catch (e) {
    console.error(`[conector] no se pudo registrar la llamada ${l.herramienta}:`, e instanceof Error ? e.message : String(e));
  }
}
