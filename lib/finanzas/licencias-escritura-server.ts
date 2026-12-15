/**
 * lib/finanzas/licencias-escritura-server.ts — crear, editar y archivar los contratos con licencias revendidas
 * (2026-10-17). Server-only. Las reglas de lo que se puede guardar viven en lib/finanzas/licencias.ts
 * (`problemasDeLicencia`); la base las repite con sus CHECK.
 *
 * Aparte de licencias-server.ts a propósito: ese lo importa lib/cobranza/queries.ts, y esto usa `CobranzaError` de
 * mutations.ts, que importa queries.ts.
 *
 * Los costos (tanda 2.1, 2026-12-14) van en `CostoDeLicencia`: guardar el contrato reemplaza los suyos y vacía las tres
 * columnas de antes, en la misma transacción. Sin el SQL de la tanda 2, un contrato con un solo costo se sigue guardando
 * en esas columnas (como antes); con más de uno responde 503 con el nombre del SQL.
 */
import "server-only";
import { prisma } from "@/lib/db/prisma";
import { esquemaDesactualizado } from "@/lib/db/esquema";
import { CobranzaError } from "@/lib/cobranza/mutations";
import { fechasDelCostoCuentan, problemasDeLicencia, type DatosDeLicencia } from "./licencias";

const SIN_SQL = "Para guardar más de un costo, o un costo con sus meses, falta aplicar el SQL de la tanda 2 (2026-12-14-costos-de-licencia-y-amarre-de-ventas.sql).";

const dia = (s: string | null) => (s ? new Date(`${s}T00:00:00.000Z`) : null);

/** Las columnas del contrato. Los costos van aparte: `conTabla` = en `CostoDeLicencia` (las tres de antes, vacías). */
function aFila(d: DatosDeLicencia, conTabla: boolean) {
  const primero = d.costos[0] ?? null;
  return {
    moneda: d.moneda,
    montoContrato: d.montoContrato,
    montoServicio: d.montoServicio,
    proveedor: d.proveedor.trim() || "HubSpot",
    costoMonto: conTabla || !primero ? null : primero.monto,
    costoMoneda: conTabla || !primero ? null : primero.moneda,
    costoCadaMeses: conTabla || !primero ? null : primero.cadaMeses,
    desde: dia(d.desde),
    hasta: dia(d.hasta),
    fuente: d.fuente.trim(),
    notas: d.notas?.trim() || null,
  };
}

function validar(d: DatosDeLicencia) {
  const problemas = problemasDeLicencia(d);
  if (problemas.length) throw new CobranzaError(problemas.join(" "), 400);
}

/** El índice único (una viva por cuenta y moneda) se dice en palabras. */
function traducirChoque(e: unknown): never {
  if (e && typeof e === "object" && (e as { code?: string }).code === "P2002") {
    throw new CobranzaError("Esa cuenta ya tiene un contrato con licencias en esa moneda: edítalo o archívalo primero.", 409);
  }
  throw e;
}

type Tx = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];

/** Reemplaza los costos del contrato por los de `d`, en el orden en que vienen. */
async function guardarCostos(tx: Tx, licenciaId: string, d: DatosDeLicencia, actor: string): Promise<void> {
  await tx.costoDeLicencia.deleteMany({ where: { licenciaId } });
  if (!d.costos.length) return;
  await tx.costoDeLicencia.createMany({
    data: d.costos.map((c, orden) => ({
      licenciaId,
      proveedor: c.proveedor.trim(),
      monto: c.monto,
      moneda: c.moneda,
      cadaMeses: c.cadaMeses,
      mesesDeCredito: c.mesesDeCredito ?? null,
      desdeMes: c.desdeMes || null,
      hastaMes: c.hastaMes || null,
      orden,
      creadoPor: actor,
    })),
  });
}

/**
 * Escribe con la tabla de costos y, si la tabla no existe todavía, como antes: un solo costo en las columnas del contrato.
 * `escribir(conTabla)` hace la escritura entera; con `conTabla` corre dentro de una transacción con los costos.
 */
async function conLaTablaOSinElla<T>(d: DatosDeLicencia, escribir: (tx: Tx, conTabla: boolean) => Promise<T>): Promise<T> {
  try {
    return await prisma.$transaction((tx) => escribir(tx, true));
  } catch (e) {
    if (!esquemaDesactualizado(e)) throw e;
    /* Sin la tabla cabe un solo costo y sin fechas. Unas fechas que no cambian nada (el costo empieza cuando el contrato,
       lo que propone el formulario) se pueden perder; unas que sí cambian la ganancia, no. */
    if (d.costos.length > 1 || d.costos.some((c) => fechasDelCostoCuentan(c, d))) throw new CobranzaError(SIN_SQL, 503);
    return prisma.$transaction((tx) => escribir(tx, false));
  }
}

export async function crearLicencia(d: DatosDeLicencia, actor: string): Promise<string> {
  validar(d);
  const cuenta = await prisma.cuentaFinanciera.findUnique({ where: { id: d.cuentaId }, select: { id: true } });
  if (!cuenta) throw new CobranzaError("Esa cuenta no existe.", 404);
  try {
    return await conLaTablaOSinElla(d, async (tx, conTabla) => {
      const l = await tx.licenciaRevendida.create({ data: { cuentaId: d.cuentaId, ...aFila(d, conTabla), creadoPor: actor, actualizadoPor: actor }, select: { id: true } });
      if (conTabla) await guardarCostos(tx, l.id, d, actor);
      return l.id;
    });
  } catch (e) {
    traducirChoque(e);
  }
}

export async function actualizarLicencia(
  id: string,
  d: Omit<DatosDeLicencia, "cuentaId"> & { /** Llegó con la forma de antes, sin la lista de costos. */ sinListaDeCostos?: boolean },
  actor: string,
): Promise<void> {
  const actual = await prisma.licenciaRevendida.findUnique({ where: { id }, select: { cuentaId: true, archivadaEn: true } });
  if (!actual || actual.archivadaEn) throw new CobranzaError("Ese contrato no existe o ya está archivado.", 404);
  const datos: DatosDeLicencia = { ...d, cuentaId: actual.cuentaId };
  validar(datos);
  try {
    await conLaTablaOSinElla(datos, async (tx, conTabla) => {
      // Solo si sigue vivo: archivado entre la lectura y la escritura, no se edita.
      const r = await tx.licenciaRevendida.updateMany({ where: { id, archivadaEn: null }, data: { ...aFila(datos, conTabla), actualizadoPor: actor } });
      if (r.count === 0) throw new CobranzaError("Ese contrato no existe o ya está archivado.", 404);
      // Una pestaña de antes del deploy manda un solo costo sin la lista: guardar borraría los demás de la tabla.
      if (conTabla && d.sinListaDeCostos && (await tx.costoDeLicencia.count({ where: { licenciaId: id } })) > 0) {
        throw new CobranzaError("Esta pantalla quedó vieja y no ve todos los costos del contrato: recarga la página y vuelve a guardar.", 409);
      }
      if (conTabla) await guardarCostos(tx, id, datos, actor);
    });
  } catch (e) {
    traducirChoque(e);
  }
}

/** Archivar y no borrar: lo que ya se leyó con este contrato se puede explicar después. */
export async function archivarLicencia(id: string, actor: string): Promise<void> {
  const r = await prisma.licenciaRevendida.updateMany({ where: { id, archivadaEn: null }, data: { archivadaEn: new Date(), archivadaPor: actor, actualizadoPor: actor } });
  if (r.count === 0) throw new CobranzaError("Ese contrato no existe o ya está archivado.", 404);
}

/** Las cuentas de cobro, para elegir a cuál le corresponde un contrato. */
export async function cuentasParaLicencias(): Promise<Array<{ cuentaId: string; nombre: string }>> {
  const cuentas = await prisma.cuentaFinanciera.findMany({ select: { id: true, client: { select: { name: true } } } });
  return cuentas.map((c) => ({ cuentaId: c.id, nombre: c.client.name })).sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
}
