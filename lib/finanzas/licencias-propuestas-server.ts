/**
 * lib/finanzas/licencias-propuestas-server.ts — los contratos de licencias que propone Nexus (`proponerLicencias`,
 * lib/finanzas/licencias.ts; plan «Finanzas para 2027», tanda 1.3, 2026-12-14). SERVER-ONLY.
 *
 * Confirmar es guardar el contrato por la ruta de siempre (POST /api/cobranza/licencias, solo dirección). «No es
 * licencia» es una fila en RevisionDeFinanzas (tipo LICENCIA_PROPUESTA): Nexus no lo vuelve a proponer.
 */
import "server-only";
import { prisma } from "@/lib/db/prisma";
import { esquemaDesactualizado, modeloDisponible } from "@/lib/db/esquema";
import { CobranzaError } from "@/lib/cobranza/mutations";
import { cargarLicencias } from "./licencias-server";
import { proponerLicencias, type LicenciaPropuesta } from "./licencias";
import { combinarLicencias, contratosDeLasPropuestas } from "./lo-vendido";
import { cargarLoVendido } from "./lo-vendido-server";

const SIN_SQL = "Falta aplicar el SQL de la tanda 1 (2026-12-14-cuenta-dos-veces-y-pagos-a-hubspot.sql).";

async function leerDescartadas(): Promise<Set<string>> {
  if (!modeloDisponible(prisma.revisionDeFinanzas)) return new Set();
  try {
    const filas = await prisma.revisionDeFinanzas.findMany({ where: { tipo: "LICENCIA_PROPUESTA", decision: "NO_ES_LICENCIA" }, select: { clave: true } });
    return new Set(filas.map((f) => f.clave));
  } catch (e) {
    if (!esquemaDesactualizado(e)) throw e;
    return new Set();
  }
}

/** Los contratos que propone Nexus hoy. */
export async function cargarLicenciasPropuestas(): Promise<LicenciaPropuesta[]> {
  const candidatos = await prisma.servicioContratado.findMany({
    where: { estado: "ACTIVO", descripcion: { contains: "licenc", mode: "insensitive" } },
    select: { cuentaId: true },
  });
  if (!candidatos.length) return [];
  const cuentas = [...new Set(candidatos.map((c) => c.cuentaId))];
  const [servicios, aMano, loVendido, descartadas] = await Promise.all([
    // Todos los de esas cuentas, de cualquier estado: un servicio que ya terminó también se mezcla en sus meses.
    prisma.servicioContratado.findMany({
      where: { cuentaId: { in: cuentas } },
      select: {
        id: true,
        descripcion: true,
        estado: true,
        cuentaId: true,
        moneda: true,
        cuenta: { select: { client: { select: { name: true } } } },
        cobros: { select: { periodo: true, monto: true } },
      },
    }),
    cargarLicencias(),
    cargarLoVendido(),
    leerDescartadas(),
  ]);
  const contratos = combinarLicencias(aMano, contratosDeLasPropuestas(loVendido));
  const propuestas = proponerLicencias(
    servicios.map((s) => ({
      id: s.id,
      descripcion: s.descripcion ?? "",
      cuentaId: s.cuentaId,
      cuentaNombre: s.cuenta.client.name,
      moneda: s.moneda,
      cuotas: s.cobros.map((c) => ({ periodo: c.periodo, monto: Number(c.monto) })),
    })),
    contratos,
    descartadas,
  );
  // Solo los servicios vivos se proponen (los terminados solo cuentan para saber en qué meses se mezclan).
  const vivos = new Set(servicios.filter((s) => s.estado === "ACTIVO").map((s) => s.id));
  return propuestas.filter((p) => vivos.has(p.servicioId));
}

/** «No es licencia»: Nexus no vuelve a proponer el contrato de ese servicio. */
export async function descartarLicenciaPropuesta(servicioId: string, actor: string): Promise<void> {
  if (!modeloDisponible(prisma.revisionDeFinanzas)) throw new CobranzaError(SIN_SQL, 503);
  const s = await prisma.servicioContratado.findUnique({ where: { id: servicioId }, select: { id: true } });
  if (!s) throw new CobranzaError("Ese servicio no existe.", 404);
  try {
    await prisma.revisionDeFinanzas.create({
      data: { tipo: "LICENCIA_PROPUESTA", clave: `servicio:${servicioId}`, decision: "NO_ES_LICENCIA", decididoPor: actor },
    });
  } catch (e) {
    if (esquemaDesactualizado(e)) throw new CobranzaError(SIN_SQL, 503);
    throw e;
  }
}
