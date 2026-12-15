/**
 * lib/ventas/amarre-de-ventas-server.ts — lee lo que hace falta para amarrar cada venta a su servicio (plan «Finanzas
 * para 2027», tanda 2.2, 2026-12-14). Solo lectura. Uno solo para los dos que miden las ventas sin plan (Cobranza ›
 * Seguimiento y la línea de Finanzas) y para la lista de Finanzas › Pendientes: si cada uno amarrara a su manera, podrían
 * dejar de dar lo mismo sin que nada avise. La regla, pura, vive en `amarre-de-ventas.ts`.
 *
 * Sin `server-only` a propósito, como grupo-de-empresa-server.ts: lo importa lib/cobranza/queries.ts, que cargan las
 * pruebas unitarias. Las escrituras viven aparte (amarre-de-ventas-escritura-server.ts).
 *
 * ⚠ Sin el SQL de la tanda 2 (las tablas de los clics y las respuestas), todo sale como lo propone Nexus, sin nada
 * decidido, y `conSql` lo dice: la lista no se cae.
 */
import { prisma } from "@/lib/db/prisma";
import { esquemaDesactualizado, modeloDisponible } from "@/lib/db/esquema";
import { convertir, type MonedaEq, type TasaDeMes } from "@/lib/finanzas/equilibrio";
import { cargarLicenciasDelReporte } from "@/lib/finanzas/lo-vendido-server";
import { parteDeServicio, type LicenciaDeContrato } from "@/lib/finanzas/licencias";
import {
  NOTA_DEL_PLAN,
  amarrarVentas,
  type AmarreDeUnaVenta,
  type ClicDeAmarre,
  type PreguntaSobreLaVenta,
  type RespuestaALaPregunta,
  type RespuestaDeDireccion,
  type ServicioParaAmarrar,
} from "./amarre-de-ventas";

export interface VentaParaElAmarre {
  id: string;
  nombre: string;
  /** AAAA-MM-DD. */
  fechaCierre: string;
  clientId: string | null;
  monto: number | null;
  moneda: string | null;
  montoConvertidoHubspot: number | null;
  noGeneraCobro: boolean;
}

export interface ServicioDelAmarre {
  id: string;
  descripcion: string | null;
  clientId: string;
  cuentaId: string;
  moneda: string;
  montoTotal: number;
  /** AAAA-MM-DD. */
  arranque: string;
}

export interface AmarresDelAnio {
  amarres: Map<string, AmarreDeUnaVenta>;
  servicios: Map<string, ServicioDelAmarre>;
  /** Los contratos con licencias, los del punto de equilibrio (para la parte de servicio y para estimar la cuota de un plan). */
  licencias: LicenciaDeContrato[];
  /** La cuenta de cobro de cada cliente. */
  cuentaDe: Map<string, string>;
  /** Los clientes con un contrato de licencias vivo (los que esperan a dirección): la licencia de sus ventas la revendemos. */
  clientesConLicencias: Set<string>;
  /** false = falta el SQL de la tanda 2: no se leyó ningún clic ni ninguna respuesta. */
  conSql: boolean;
}

const dia = (d: Date) => d.toISOString().slice(0, 10);

/** Los clics y las respuestas de esas ventas. Sin las tablas, ninguno (y `conSql` false). */
async function leerDecisiones(ventaIds: readonly string[]): Promise<{ clics: ClicDeAmarre[]; respuestas: RespuestaDeDireccion[]; conSql: boolean }> {
  if (!modeloDisponible(prisma.amarreDeVenta) || !modeloDisponible(prisma.respuestaSobreLaVenta)) return { clics: [], respuestas: [], conSql: false };
  if (!ventaIds.length) return { clics: [], respuestas: [], conSql: true };
  try {
    const [clics, respuestas] = await Promise.all([
      prisma.amarreDeVenta.findMany({
        where: { ventaId: { in: [...ventaIds] } },
        select: { ventaId: true, servicioId: true, decision: true, nota: true, decididoPor: true, decididoEn: true },
      }),
      prisma.respuestaSobreLaVenta.findMany({
        where: { ventaId: { in: [...ventaIds] } },
        select: { ventaId: true, pregunta: true, respuesta: true, cuotaMensual: true, moneda: true, nota: true, respondidoPor: true, respondidoEn: true },
      }),
    ]);
    return {
      clics: clics.map((c) => ({
        ventaId: c.ventaId,
        servicioId: c.servicioId,
        decision: c.decision === "AMARRA" ? "AMARRA" : "NO_ES",
        por: c.decididoPor,
        en: c.decididoEn.toISOString(),
        deNexus: c.nota === NOTA_DEL_PLAN,
      })),
      respuestas: respuestas.map((r) => ({
        ventaId: r.ventaId,
        pregunta: r.pregunta as PreguntaSobreLaVenta,
        respuesta: r.respuesta as RespuestaALaPregunta,
        cuotaMensual: r.cuotaMensual === null ? null : Number(r.cuotaMensual),
        moneda: r.moneda,
        nota: r.nota,
        por: r.respondidoPor,
        en: r.respondidoEn.toISOString(),
      })),
      conSql: true,
    };
  } catch (e) {
    if (!esquemaDesactualizado(e)) throw e;
    return { clics: [], respuestas: [], conSql: false };
  }
}

/**
 * El amarre de cada venta. Los servicios: todos los de las cuentas de cobro (vivos o no: una venta de marzo puede
 * cobrarla un servicio que ya terminó), con lo que suman sus cuotas.
 */
export async function cargarAmarres(p: {
  ventas: readonly VentaParaElAmarre[];
  monedaPresentacion: MonedaEq;
  tasas: readonly TasaDeMes[];
  grupos?: ReadonlyMap<string, string>;
}): Promise<AmarresDelAnio> {
  const [servicios, sumas, planes, licencias, decisiones] = await Promise.all([
    prisma.servicioContratado.findMany({
      select: { id: true, cuentaId: true, descripcion: true, moneda: true, montoTotal: true, fechaInicioFacturacion: true, createdAt: true, cuenta: { select: { clientId: true } } },
    }),
    prisma.cobro.groupBy({ by: ["servicioId"], _sum: { monto: true }, _min: { periodo: true }, _count: { _all: true } }),
    prisma.planDePago.findMany({ where: { activo: true }, select: { servicioId: true } }),
    cargarLicenciasDelReporte(),
    leerDecisiones(p.ventas.map((v) => v.id)),
  ]);
  const sumaDe = new Map(sumas.map((s) => [s.servicioId, { suma: Number(s._sum.monto ?? 0), primerMes: s._min.periodo, cuotas: s._count._all }]));
  const conPlan = new Set(planes.map((x) => x.servicioId));
  const tasaDe = new Map(p.tasas.map((t) => [t.periodo, t]));
  const ultima = p.tasas[p.tasas.length - 1] ?? null;
  const aPresentacion = (monto: number, moneda: string, periodo: string) =>
    convertir(monto, moneda as MonedaEq, p.monedaPresentacion, tasaDe.get(periodo) ?? ultima)?.monto ?? null;

  const cuentaDe = new Map<string, string>();
  const delAmarre = new Map<string, ServicioDelAmarre>();
  const paraAmarrar: ServicioParaAmarrar[] = servicios.map((s) => {
    const c = sumaDe.get(s.id);
    const arranque = s.fechaInicioFacturacion ? dia(s.fechaInicioFacturacion) : c?.primerMes ? `${c.primerMes}-01` : dia(s.createdAt);
    const montoTotal = Number(s.montoTotal);
    const sumaDeCuotas = c?.suma ?? 0;
    cuentaDe.set(s.cuenta.clientId, s.cuentaId);
    delAmarre.set(s.id, { id: s.id, descripcion: s.descripcion, clientId: s.cuenta.clientId, cuentaId: s.cuentaId, moneda: s.moneda, montoTotal, arranque });
    return {
      id: s.id,
      clientId: s.cuenta.clientId,
      cuentaId: s.cuentaId,
      descripcion: s.descripcion,
      moneda: s.moneda,
      montoTotal,
      sumaDeCuotas,
      totalPresentacion: aPresentacion(montoTotal, s.moneda, arranque.slice(0, 7)),
      cuotasPresentacion: aPresentacion(sumaDeCuotas, s.moneda, arranque.slice(0, 7)),
      arranque,
      parteDeServicio: parteDeServicio(licencias, s.cuentaId, s.moneda, arranque.slice(0, 7)),
      cuotas: c?.cuotas ?? 0,
      conPlan: conPlan.has(s.id),
    };
  });
  // Una cuenta con contrato aunque no tenga servicios (la cuenta sale de los contratos).
  const clienteDeCuenta = new Map([...cuentaDe].map(([cliente, cuenta]) => [cuenta, cliente]));
  const sinServicios = licencias.filter((l) => !clienteDeCuenta.has(l.cuentaId)).map((l) => l.cuentaId);
  if (sinServicios.length) {
    const cuentas = await prisma.cuentaFinanciera.findMany({ where: { id: { in: sinServicios } }, select: { id: true, clientId: true } });
    for (const c of cuentas) {
      cuentaDe.set(c.clientId, c.id);
      clienteDeCuenta.set(c.id, c.clientId);
    }
  }
  const clientesConLicencias = new Set(licencias.flatMap((l) => (clienteDeCuenta.has(l.cuentaId) ? [clienteDeCuenta.get(l.cuentaId)!] : [])));

  const amarres = amarrarVentas({
    ventas: p.ventas.map((v) => ({
      id: v.id,
      nombre: v.nombre,
      fechaCierre: v.fechaCierre,
      clientId: v.clientId,
      monto: v.monto,
      moneda: v.moneda,
      montoPresentacion:
        v.montoConvertidoHubspot ?? (v.monto !== null && v.moneda ? aPresentacion(v.monto, v.moneda, v.fechaCierre.slice(0, 7)) : null),
      noGeneraCobro: v.noGeneraCobro,
    })),
    servicios: paraAmarrar,
    clics: decisiones.clics,
    respuestas: decisiones.respuestas,
    clientesConLicencias,
    parteDeServicioDe: (clientId, moneda, periodo) => {
      const cuenta = cuentaDe.get(clientId);
      return cuenta ? parteDeServicio(licencias, cuenta, moneda, periodo) : 1;
    },
    grupos: p.grupos,
  });
  return { amarres, servicios: delAmarre, licencias, cuentaDe, clientesConLicencias, conSql: decisiones.conSql };
}
