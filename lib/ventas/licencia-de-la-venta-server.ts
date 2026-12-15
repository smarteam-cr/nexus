/**
 * lib/ventas/licencia-de-la-venta-server.ts — carga lo que hace falta para separar la licencia de cada venta (2026-12-14):
 * sus líneas de HubSpot, las correcciones de una persona y quién le compra licencias a Smarteam. Solo lectura. La regla,
 * pura, vive en `licencia-de-la-venta.ts`; la usan los dos lectores de lo «sin plan» (Cobranza › Seguimiento con
 * Pendientes, y la línea de Finanzas), así no pueden dar distinto.
 *
 * Quién revende: los clientes con un contrato de licencias vivo (los mismos del amarre, `clientesConLicencias`, con las
 * otras fichas de su empresa) y los que tienen en Cobranza un servicio activo de licencias (su descripción dice
 * «licencia», o Finanzas le confirmó el tipo «Licencia»: Fundauna factura su «Licenciamiento Mensual» sin contrato de
 * licencias cargado, medido el 14 dic).
 *
 * Sin las líneas (tanda 3) o sin la tabla de correcciones, sigue con lo que tenga: el nombre y el pipeline.
 *
 * Sin `server-only` a propósito, como amarre-de-ventas-server.ts: lo importa lib/cobranza/queries.ts, que cargan las
 * pruebas unitarias.
 */
import { prisma } from "@/lib/db/prisma";
import { esquemaDesactualizado, modeloDisponible } from "@/lib/db/esquema";
import { revendeLicencias, type AmarreDeUnaVenta } from "./amarre-de-ventas";
import {
  clasificarLicencias,
  DECISIONES_DE_LICENCIA,
  type DecisionDeLicencia,
  type DecisionSobreLaLicencia,
  type LicenciaDeLaVenta,
  type LineaParaLicencia,
} from "./licencia-de-la-venta";

const num = (d: unknown) => (d === null || d === undefined ? null : Number(d));

async function lineasDe(ventaIds: readonly string[]): Promise<Map<string, LineaParaLicencia[]>> {
  const out = new Map<string, LineaParaLicencia[]>();
  if (!ventaIds.length || !modeloDisponible(prisma.lineaDeVenta)) return out;
  try {
    const filas = await prisma.lineaDeVenta.findMany({
      where: { ventaId: { in: [...ventaIds] } },
      select: { ventaId: true, nombre: true, descripcion: true, monto: true, cantidad: true, precio: true, moneda: true },
    });
    for (const l of filas) {
      out.set(l.ventaId, [
        ...(out.get(l.ventaId) ?? []),
        { nombre: l.nombre, descripcion: l.descripcion, monto: num(l.monto), cantidad: num(l.cantidad), precio: num(l.precio), moneda: l.moneda },
      ]);
    }
    return out;
  } catch (e) {
    if (esquemaDesactualizado(e)) return out;
    throw e;
  }
}

async function decisionesDe(ventaIds: readonly string[]): Promise<{ decisiones: DecisionSobreLaLicencia[]; conSql: boolean }> {
  if (!modeloDisponible(prisma.decisionDeLicenciaDeVenta)) return { decisiones: [], conSql: false };
  if (!ventaIds.length) return { decisiones: [], conSql: true };
  try {
    const filas = await prisma.decisionDeLicenciaDeVenta.findMany({
      where: { ventaId: { in: [...ventaIds] } },
      select: { ventaId: true, decision: true, nota: true, decididoPor: true, decididoEn: true },
    });
    const validas = new Set<string>(DECISIONES_DE_LICENCIA);
    return {
      decisiones: filas
        .filter((d) => validas.has(d.decision))
        .map((d) => ({ ventaId: d.ventaId, decision: d.decision as DecisionDeLicencia, nota: d.nota, por: d.decididoPor, en: d.decididoEn.toISOString() })),
      conSql: true,
    };
  } catch (e) {
    if (esquemaDesactualizado(e)) return { decisiones: [], conSql: false };
    throw e;
  }
}

/** Los clientes con un servicio activo de licencias en Cobranza. */
async function clientesConServicioDeLicencias(): Promise<Set<string>> {
  const deLicencias = { OR: [{ descripcion: { contains: "licenci", mode: "insensitive" as const } }, { tipoFinanzas: "LICENCIA" }] };
  const leer = (where: object) =>
    prisma.servicioContratado.findMany({ where: { estado: "ACTIVO", ...where }, select: { cuenta: { select: { clientId: true } } } });
  let filas: Awaited<ReturnType<typeof leer>>;
  try {
    filas = await leer(deLicencias);
  } catch (e) {
    // Sin el SQL de la tanda 3 no existe el tipo de Finanzas: alcanza con la descripción.
    if (!esquemaDesactualizado(e)) throw e;
    filas = await leer({ descripcion: { contains: "licenci", mode: "insensitive" } });
  }
  return new Set(filas.flatMap((s) => (s.cuenta.clientId ? [s.cuenta.clientId] : [])));
}

/**
 * Quién le compra licencias a Smarteam: los clientes con un contrato de licencias (`clientesConContrato`), los que tienen
 * un servicio activo de licencias en Cobranza, y las otras fichas de su empresa. La ÚNICA regla: la usan la lista y la
 * escritura que exige a dirección (revisión del 15 dic: estaba escrita dos veces).
 */
export async function quienRevendeLicencias(
  clientesConContrato: Iterable<string>,
  grupos?: ReadonlyMap<string, string>,
): Promise<(clientId: string) => boolean> {
  const conServicio = await clientesConServicioDeLicencias();
  return revendeLicencias(new Set([...clientesConContrato, ...conServicio]), grupos);
}

export async function cargarLicenciasDeLasVentas(p: {
  ventas: ReadonlyArray<{ id: string; nombre: string; pipelineId: string; clientId: string | null }>;
  /** Los del amarre (`AmarresDelAnio.clientesConLicencias`). */
  clientesConLicencias: ReadonlySet<string>;
  grupos?: ReadonlyMap<string, string>;
  /** El amarre de cada venta y sus servicios (`cargarAmarres`): una venta amarrada la cobra Smarteam. */
  amarres?: ReadonlyMap<string, AmarreDeUnaVenta>;
  descripcionDe?: (servicioId: string) => string | null;
}): Promise<{ licencias: Map<string, LicenciaDeLaVenta>; conSql: boolean }> {
  const ids = p.ventas.map((v) => v.id);
  const [lineas, { decisiones, conSql }, revende] = await Promise.all([lineasDe(ids), decisionesDe(ids), quienRevendeLicencias(p.clientesConLicencias, p.grupos)]);
  const cobradaPor = (ventaId: string): string | null => {
    const a = p.amarres?.get(ventaId);
    if (!a || (a.estado !== "AMARRADA" && a.estado !== "AMARRADA_POR_NEXUS") || !a.servicioIds.length) return null;
    return p.descripcionDe?.(a.servicioIds[0]!)?.trim() || "un servicio sin descripción";
  };
  const licencias = clasificarLicencias(
    p.ventas.map((v) => ({
      id: v.id,
      nombre: v.nombre,
      pipelineId: v.pipelineId,
      revende: v.clientId ? revende(v.clientId) : false,
      lineas: lineas.get(v.id) ?? [],
      cobradaPor: cobradaPor(v.id),
      sinCliente: !v.clientId,
    })),
    decisiones,
  );
  return { licencias, conSql };
}
