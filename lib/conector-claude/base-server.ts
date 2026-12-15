/**
 * lib/conector-claude/base-server.ts — lo que comparten las lecturas del conector de Claude: la forma de una herramienta,
 * la respuesta «No existe.» y la cuenta verificada (docs/plan-conector-claude.md › 2.4 y 2.7). SERVER-ONLY.
 *
 * ⛔ Toda herramienta que recibe una cuenta empieza por `laCuenta`: `exigirCliente` (la misma regla que
 * `requireAccessToClient`, con la persona en vez de la cookie) y, encima, nunca las empresas de Smarteam. Una cuenta que
 * la persona no ve responde lo mismo que una que no existe: «No existe.».
 */
import "server-only";
import { z } from "zod";
import { diaDeCostaRica } from "@/lib/notas/reglas";
import { ErrorDeOperacion, exigirCliente, type ContextoDeNexus } from "@/lib/operaciones/contexto-server";
import type { GuardaDeFinanzas } from "./finanzas-guardas";

/** Lo que responde una cuenta que no ve, o una reunión, un proyecto o un documento que no es de esa cuenta. */
export const NO_EXISTE = "No existe.";

/** Una parte de un texto largo (una transcripción, un documento): unos 5.000 tokens. */
export const TAMANO_DE_PARTE = 20_000;

/** `cuentaResuelta`: el id de la cuenta cuando Claude la pidió por su nombre (./registro-server.ts), para el registro de uso. */
export type Resultado = ({ ok: true; datos: Record<string, unknown> } | { ok: false; texto: string }) & { cuentaResuelta?: string };

export interface Herramienta<S extends z.ZodType> {
  nombre: string;
  titulo: string;
  descripcion: string;
  entrada: S;
  /** Lee la memoria de la cuenta: espera su turno (lib/conector-claude/topes-server.ts › TURNOS_DE_LA_MEMORIA). */
  leeLaMemoria?: boolean;
  /**
   * ESCRIBE en Nexus (fase 3, ./escrituras-server.ts): pide el alcance `nexus.guardar` y va con `readOnlyHint: false`,
   * así Claude pide aprobación. `reescribe`: puede pisar lo que ya había (`destructiveHint: true`).
   */
  escribe?: boolean;
  reescribe?: boolean;
  /**
   * Herramienta de FINANZAS (./finanzas-server.ts): el permiso de la pantalla de Nexus que pide
   * (./finanzas-acceso-server.ts › puedeEnFinanzas). Quien no lo tiene no la ve en la lista y, si la llama, recibe la
   * negativa. Solo la pone `definirDeFinanzas`; la ruta la vuelve a mirar antes de leer.
   */
  guarda?: GuardaDeFinanzas;
  leer(ctx: ContextoDeNexus, e: z.output<S>): Promise<Resultado>;
}

export const definir = <S extends z.ZodType>(h: Herramienta<S>) => h;
export const noExiste = (): Resultado => ({ ok: false, texto: NO_EXISTE });
/** El día en Costa Rica: una reunión de las 18:30 del lunes es del lunes, no del martes. */
export const dia = (d: Date | null | undefined) => (d ? diaDeCostaRica(d) : null);
export const sinTildes = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export const TIPO: Record<string, string> = { CLIENTE: "cartera", PROSPECTO: "prospecto", ALIADO: "aliado" };
export const idDeCuenta = z
  .string()
  .trim()
  .min(1)
  .max(120)
  .describe("La cuenta: su id (de buscar_cuenta) o su nombre, como lo dijo la persona («Cemaco Ecuador»). Si el nombre calza con varias, Nexus responde cuáles.");
export const idDeProyecto = z.string().trim().min(1).max(60);
export const numeroDeParte = z.number().int().min(1).max(100).optional().describe("Qué parte leer (1 si no se dice).");

export interface Cuenta {
  id: string;
  nombre: string;
  tipo: string;
}

/** La cuenta, si la persona la ve y no es de Smarteam; si no, null (y la herramienta responde «No existe.»). */
export async function laCuenta(ctx: ContextoDeNexus, clientId: string): Promise<Cuenta | null> {
  try {
    await exigirCliente(ctx, clientId);
  } catch (e) {
    if (e instanceof ErrorDeOperacion && e.status === 403) return null;
    throw e;
  }
  const e = (await ctx.extras.clientes()).porId.get(clientId);
  if (!e || e.kind === "INTERNO") return null;
  return { id: e.id, nombre: e.nombre, tipo: TIPO[e.kind] ?? e.kind.toLowerCase() };
}

/** Una parte de un texto largo, con cuántas tiene. null si la parte pedida no existe. */
export function unaParte(texto: string, parte: number | undefined): { texto: string; parte: number; de: number } | null {
  const de = Math.max(1, Math.ceil(texto.length / TAMANO_DE_PARTE));
  const n = parte ?? 1;
  if (n > de) return null;
  return { texto: texto.slice((n - 1) * TAMANO_DE_PARTE, n * TAMANO_DE_PARTE), parte: n, de };
}

export const partesQueTiene = (de: number) => `Tiene ${de} ${de === 1 ? "parte" : "partes"}.`;
