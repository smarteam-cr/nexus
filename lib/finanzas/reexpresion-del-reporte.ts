/**
 * lib/finanzas/reexpresion-del-reporte.ts — la última reexpresión de cada mes, para el punto de equilibrio (plan «Finanzas
 * sin diferencias», punto 8.5, 2026-12-13): desde que un mes se reexpresa, «cambió después del cierre» se mide contra la
 * reexpresión y no contra el cierre viejo (la regla, pura, es `cambioDelMesCerrado` en lib/finanzas/reexpresion.ts).
 *
 * Aparte de reexpresion-server.ts a propósito: ese importa el reporte (lib/cobranza/queries.ts), y el reporte importa
 * esto. Sin la marca de server-only por lo mismo que decisiones-server.ts.
 */
import { prisma } from "@/lib/db/prisma";
import { esquemaDesactualizado, modeloDisponible } from "@/lib/db/esquema";
import type { HuellaDelMes } from "./cierre";

/** Lo que el reporte necesita de una reexpresión: su huella y cuándo se confirmó (ISO). */
export interface ReexpresionDelReporte {
  huella: HuellaDelMes;
  en: string;
}

/** La más nueva de cada mes pedido. Sin la tabla (el SQL de 2026-12-13 sin aplicar), ninguna. */
export async function leerUltimasReexpresiones(periodos: readonly string[]): Promise<Map<string, ReexpresionDelReporte>> {
  if (!modeloDisponible(prisma.reexpresionDelMes)) return new Map();
  try {
    const filas = await prisma.reexpresionDelMes.findMany({
      where: { periodo: { in: [...periodos] } },
      orderBy: [{ reexpresadaEn: "desc" }, { id: "desc" }],
      select: { periodo: true, huella: true, reexpresadaEn: true },
    });
    const ultimas = new Map<string, ReexpresionDelReporte>();
    for (const f of filas) {
      if (!ultimas.has(f.periodo)) ultimas.set(f.periodo, { huella: f.huella as unknown as HuellaDelMes, en: f.reexpresadaEn.toISOString() });
    }
    return ultimas;
  } catch (e) {
    if (!esquemaDesactualizado(e)) throw e;
    return new Map();
  }
}
