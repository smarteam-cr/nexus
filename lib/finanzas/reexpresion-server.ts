/**
 * lib/finanzas/reexpresion-server.ts — carga y guarda la reexpresión de un mes cerrado (lib/finanzas/reexpresion.ts, plan
 * «Finanzas sin diferencias», punto 8 y paso 7, 2026-12-13). SERVER-ONLY.
 *
 * Lo de hoy sale del mismo reporte que el punto de equilibrio y lo de la fuente nueva del antes y después, para el mes
 * pedido. El clic vuelve a calcular todo en el servidor y guarda eso, no lo que mandó la pantalla; si lo calculado ya no
 * es lo que la persona vio, responde 409.
 * ⛔ `CierreMes.numeros` no se toca nunca: la reexpresión es una fila nueva en `ReexpresionDelMes` (append-only).
 * ⛔ Lee el punto de equilibrio (la planilla sumada): solo quien supervisa (`guardSupervisionFinanzas`, `isCostosRole`).
 */
import "server-only";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { esquemaDesactualizado, modeloDisponible } from "@/lib/db/esquema";
import { CobranzaError } from "@/lib/cobranza/mutations";
import { loadReporteAnual } from "@/lib/cobranza/queries";
import { CLAVE_PAGOS_DE_MERCURY, CLAVE_PAGOS_DE_ODOO, ultimaCopiaBuenaDePagos } from "@/lib/cobranza/pagos-de-facturas";
import { cargarAntesYDespuesConDocumentos } from "./antes-y-despues-server";
import type { HuellaDelMes } from "./cierre";
import {
  MOTIVO_DE_LA_REEXPRESION,
  filaDeLaReexpresion,
  huellaConDocumentos,
  sigueIgual,
  vistaDeLaReexpresion,
  type DespuesDeLaReexpresion,
  type NumerosReexpresados,
  type ReexpresionGuardada,
  type VistaDeLaReexpresion,
} from "./reexpresion";

const MES_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
const SIN_SQL = "Falta aplicar el SQL de las listas del cambio (2026-12-13-listas-del-cambio.sql).";

/** La reexpresión más nueva del mes. Sin la tabla (el SQL sin aplicar), ninguna. */
async function leerUltima(periodo: string): Promise<ReexpresionGuardada | null> {
  if (!modeloDisponible(prisma.reexpresionDelMes)) return null;
  try {
    const f = await prisma.reexpresionDelMes.findFirst({ where: { periodo }, orderBy: [{ reexpresadaEn: "desc" }, { id: "desc" }] });
    if (!f) return null;
    return {
      antes: f.antes as unknown as NumerosReexpresados,
      despues: f.despues as unknown as DespuesDeLaReexpresion,
      huella: f.huella as unknown as HuellaDelMes,
      por: f.reexpresadaPor,
      en: f.reexpresadaEn.toISOString(),
    };
  } catch (e) {
    if (!esquemaDesactualizado(e)) throw e;
    return null;
  }
}

/** Lo facturado y lo cobrado que se guardaron al cerrar, o null si el mes no está cerrado o no los tiene. */
async function numerosDelCierre(periodo: string): Promise<NumerosReexpresados | null> {
  const cierre = await prisma.cierreMes.findUnique({ where: { periodo }, select: { estado: true, numeros: true } });
  if (cierre?.estado !== "CERRADO" || !cierre.numeros || typeof cierre.numeros !== "object") return null;
  const n = cierre.numeros as { facturado?: unknown; cobrado?: unknown; fuente?: unknown };
  // Un mes cerrado con las facturas ya tiene los números de la fuente nueva: no hay nada que reexpresar (2026-12-13).
  if (n.fuente === "FACTURAS") return null;
  return typeof n.facturado === "number" && typeof n.cobrado === "number" ? { facturado: n.facturado, cobrado: n.cobrado } : null;
}

/** La reexpresión de un mes cerrado: lo de hoy, lo de la fuente nueva y lo confirmado. null si el mes no está cerrado. */
export async function cargarReexpresion(periodo: string, hoyISO: string): Promise<VistaDeLaReexpresion | null> {
  if (!MES_RE.test(periodo)) throw new CobranzaError("El mes no es válido.", 400);
  const numeros = await numerosDelCierre(periodo);
  if (!numeros) return null;
  const anio = Number(periodo.slice(0, 4));
  const reporte = await loadReporteAnual(anio, hoyISO, { monedaPresentacion: "USD" });
  const [{ antesYDespues, documentos }, ultima] = await Promise.all([cargarAntesYDespuesConDocumentos(anio, hoyISO, reporte), leerUltima(periodo)]);
  const mes = antesYDespues.meses.find((m) => m.periodo === periodo);
  if (!mes) return null;
  return vistaDeLaReexpresion({
    periodo,
    numeros,
    mes,
    huella: huellaConDocumentos(periodo, documentos.documentos, reporte.huellas[periodo]?.gastos ?? {}, reporte.comisionesDelMes?.[periodo] ?? {}),
    ultima,
    pagosCopiados: await pagosCopiados(),
  });
}

/**
 * Las dos copias de los pagos (Odoo y Mercury) terminaron bien al menos una vez: lo cobrado con facturas ya es real. La
 * pide también el clic de la fuente de lo facturado (app/api/finanzas/decisiones).
 */
export async function pagosCopiados(): Promise<boolean> {
  const estados = await prisma.cronJobState.findMany({
    where: { id: { in: [CLAVE_PAGOS_DE_ODOO, CLAVE_PAGOS_DE_MERCURY] } },
    select: { id: true, lastResult: true },
  });
  return [CLAVE_PAGOS_DE_ODOO, CLAVE_PAGOS_DE_MERCURY].every((clave) => ultimaCopiaBuenaDePagos(estados.find((e) => e.id === clave)?.lastResult) !== null);
}

/** El clic de «Reexpresar con la fuente nueva». `visto`: los números que la persona tenía enfrente. */
export async function reexpresarMes(periodo: string, visto: NumerosReexpresados, actor: string, hoyISO: string): Promise<void> {
  if (!modeloDisponible(prisma.reexpresionDelMes)) throw new CobranzaError(SIN_SQL, 503);
  const v = await cargarReexpresion(periodo, hoyISO);
  if (!v) throw new CobranzaError("Solo se reexpresa un mes cerrado.", 409);
  if (v.noSePuede) throw new CobranzaError(v.noSePuede, 409);
  if (!sigueIgual(visto, v)) throw new CobranzaError("Los números del mes cambiaron desde que abriste la página: vuelve a abrirla y míralos otra vez.", 409);
  const fila = filaDeLaReexpresion(v);
  try {
    await prisma.reexpresionDelMes.create({
      data: {
        periodo,
        motivo: MOTIVO_DE_LA_REEXPRESION,
        antes: fila.antes as unknown as Prisma.InputJsonValue,
        despues: fila.despues as unknown as Prisma.InputJsonValue,
        huella: fila.huella as unknown as Prisma.InputJsonValue,
        reexpresadaPor: actor,
      },
    });
  } catch (e) {
    if (esquemaDesactualizado(e)) throw new CobranzaError(SIN_SQL, 503);
    throw e;
  }
}
