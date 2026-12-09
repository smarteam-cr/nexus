/**
 * lib/conector-claude/atajos-server.ts — qué atajos ofrece el conector y con qué cuentas se completa (2026-12-09; lo puro
 * en ./atajos.ts). SERVER-ONLY.
 *
 * ⛔ El completado de `cuenta` sale SOLO de `cuentasQueVe` (./herramientas-server.ts), la misma lista que `buscar_cuenta`:
 * las cuentas que esa persona ve, nunca otras.
 */
import "server-only";
import type { ContextoDeNexus } from "@/lib/operaciones/contexto-server";
import { listarPlantillasHtml } from "@/lib/plantillas/plantillas-server";
import { cuentasQueVe } from "./herramientas-server";
import { valoresAlCompletar, type PlantillaDelAtajo } from "./atajos";

/** El servidor MCP se arma en cada pedido: la lista de plantillas se guarda un minuto para no leerla cada vez. */
const UN_MINUTO = 60_000;
let guardada: { en: number; atajos: PlantillaDelAtajo[] } | null = null;

/** Las plantillas HTML activas con una versión vigente. [] si falta el SQL o la lectura falla: los atajos no tumban el conector. */
export async function atajosVigentes(ahora = Date.now()): Promise<PlantillaDelAtajo[]> {
  if (guardada && ahora - guardada.en < UN_MINUTO) return guardada.atajos;
  try {
    const lista = (await listarPlantillasHtml()) ?? [];
    const atajos = lista.filter((p) => p.vigente).map((p) => ({ slug: p.slug, nombre: p.nombre, paraQue: p.paraQue }));
    guardada = { en: ahora, atajos };
    return atajos;
  } catch (e) {
    console.error("[conector] no se pudieron leer las plantillas para los atajos:", e instanceof Error ? e.message : String(e));
    return guardada?.atajos ?? [];
  }
}

/** Los nombres de las cuentas que esta persona ve y que tienen lo escrito en el nombre (hasta 100). */
export async function completarCuenta(ctx: ContextoDeNexus, escrito: string) {
  return valoresAlCompletar((await cuentasQueVe(ctx, escrito.slice(0, 80))).map((c) => c.nombre));
}
