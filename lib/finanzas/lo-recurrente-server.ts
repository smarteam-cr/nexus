/**
 * lib/finanzas/lo-recurrente-server.ts — carga las tres listas de «Lo recurrente que sigue solo» para Finanzas ›
 * Pendientes (plan «Finanzas para 2027», tanda 3, 2026-12-14). Solo lectura. Lo que se muestra lo arman los módulos puros:
 *  · El tipo de cada servicio (3.1) → `tipo-de-servicio.ts`.
 *  · Lo mensual que sigue solo (3.2) → `suscripciones-propuestas.ts`.
 *  · Recurrente vendido sin facturar (3.3) → `recurrente-vendido.ts`.
 * Sin el SQL de la tanda 3, cada lista sale vacía con `conSql: false` (la página lo dice); las escrituras responden 503.
 */
import "server-only";
import { prisma } from "@/lib/db/prisma";
import { esquemaDesactualizado, modeloDisponible } from "@/lib/db/esquema";
import { VENTA_QUE_CUENTA } from "@/lib/ventas/regla-de-lo-vendido";
import { cargarLicenciasDelReporte } from "./lo-vendido-server";
import { armarListaDeTipos, esTipoFinanzas, proponerTipo, type LineaParaTipo, type ListaDeTipos } from "./tipo-de-servicio";
import { armarSuscripciones, montoMensualDe, sumarMeses, type DecisionDeSuscripcionTipo, type FacturaParaSuscripcion, type ListaDeSuscripciones } from "./suscripciones-propuestas";
import { armarRecurrentesVendidos, type ListaDeRecurrentesVendidos } from "./recurrente-vendido";

const num = (d: { toString(): string } | null) => (d === null ? null : Number(d.toString()));
const dia = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);

export const conSqlDeLaTanda3 = () =>
  modeloDisponible(prisma.decisionDeSuscripcion) && modeloDisponible(prisma.lineaDeVenta) && modeloDisponible(prisma.decisionDeRecurrenteVendido);

async function sinSql<T>(vacia: T, f: () => Promise<T>): Promise<T> {
  if (!conSqlDeLaTanda3()) return vacia;
  try {
    return await f();
  } catch (e) {
    if (esquemaDesactualizado(e)) return vacia;
    throw e;
  }
}

/**
 * Las líneas de venta de cada servicio: las de las ventas que una persona amarró a él («Amarrar», tanda 2.2; vale el clic
 * más nuevo de cada par). Las amarradas solas por Nexus no entran: se calculan en la lista de ventas, no se guardan.
 */
export async function lineasDeLosServicios(): Promise<Map<string, LineaParaTipo[]>> {
  const out = new Map<string, LineaParaTipo[]>();
  if (!modeloDisponible(prisma.amarreDeVenta)) return out;
  const clics = await prisma.amarreDeVenta.findMany({ orderBy: { decididoEn: "asc" }, select: { ventaId: true, servicioId: true, decision: true } });
  const ultimo = new Map<string, { ventaId: string; servicioId: string; decision: string }>();
  for (const c of clics) ultimo.set(`${c.ventaId}|${c.servicioId}`, c);
  const amarrados = [...ultimo.values()].filter((c) => c.decision === "AMARRA");
  if (!amarrados.length) return out;
  const lineas = await prisma.lineaDeVenta.findMany({
    where: { ventaId: { in: [...new Set(amarrados.map((a) => a.ventaId))] } },
    select: { ventaId: true, nombre: true, descripcion: true, frecuencia: true },
  });
  for (const a of amarrados) out.set(a.servicioId, [...(out.get(a.servicioId) ?? []), ...lineas.filter((l) => l.ventaId === a.ventaId)]);
  return out;
}

/** 3.1 · Los servicios vivos (activos o en pausa) y el tipo que propone Nexus para los que nadie confirmó. */
export async function cargarListaDeTipos(): Promise<ListaDeTipos> {
  return sinSql<ListaDeTipos>({ pendientes: [], confirmados: 0, conSql: false }, async () => {
    const [servicios, lineas] = await Promise.all([
      prisma.servicioContratado.findMany({
        where: { estado: { in: ["ACTIVO", "PAUSADO"] } },
        select: {
          id: true, tipoServicio: true, modalidad: true, descripcion: true, montoTotal: true, moneda: true, tipoFinanzas: true,
          cuenta: { select: { client: { select: { name: true } } } },
        },
      }),
      lineasDeLosServicios(),
    ]);
    return armarListaDeTipos(
      servicios.map((s) => ({
        id: s.id,
        clienteNombre: s.cuenta.client.name,
        tipoServicio: s.tipoServicio,
        modalidad: s.modalidad,
        descripcion: s.descripcion,
        monto: Number(s.montoTotal),
        moneda: s.moneda,
        tipoFinanzas: s.tipoFinanzas,
        lineas: lineas.get(s.id) ?? [],
      })),
      true,
    );
  });
}

/** Las facturas de clientes de estas cuentas desde `desde` (Odoo y Mercury, vigentes; las notas de crédito restan). */
async function facturasDeLasCuentas(cuentaIds: readonly string[], desde: Date): Promise<Map<string, FacturaParaSuscripcion[]>> {
  const out = new Map<string, FacturaParaSuscripcion[]>();
  if (!cuentaIds.length) return out;
  const poner = (cuentaId: string, f: FacturaParaSuscripcion) => out.set(cuentaId, [...(out.get(cuentaId) ?? []), f]);
  const [odoo, clientesMercury] = await Promise.all([
    prisma.facturaOdoo.findMany({
      where: { cuentaId: { in: [...cuentaIds] }, invoiceDate: { gte: desde }, state: "posted", estadoEspejo: "VIGENTE", moveType: { in: ["out_invoice", "out_refund"] } },
      select: { cuentaId: true, invoiceDate: true, montoNeto: true, moneda: true, moveType: true },
    }),
    prisma.clienteMercury.findMany({ where: { cuentaId: { in: [...cuentaIds] } }, select: { mercuryCustomerId: true, cuentaId: true } }),
  ]);
  for (const f of odoo) {
    if (!f.cuentaId) continue;
    poner(f.cuentaId, { fecha: dia(f.invoiceDate)!, monto: Math.abs(Number(f.montoNeto)), moneda: f.moneda, notaDeCredito: f.moveType === "out_refund" });
  }
  const cuentaDe = new Map(clientesMercury.filter((c) => c.cuentaId).map((c) => [c.mercuryCustomerId, c.cuentaId!]));
  if (cuentaDe.size) {
    const mercury = await prisma.facturaMercury.findMany({
      where: { mercuryCustomerId: { in: [...cuentaDe.keys()] }, invoiceDate: { gte: desde }, canceladaEn: null, estadoEspejo: "VIGENTE", NOT: { estado: "Cancelled" } },
      select: { mercuryCustomerId: true, invoiceDate: true, monto: true, moneda: true },
    });
    for (const f of mercury) poner(cuentaDe.get(f.mercuryCustomerId)!, { fecha: dia(f.invoiceDate)!, monto: Number(f.monto), moneda: f.moneda, notaDeCredito: false });
  }
  return out;
}

/** 3.2 · Los servicios mensuales que Nexus propone dejar como suscripción, con lo ya decidido. */
export async function cargarSuscripcionesPropuestas(hoyISO: string): Promise<ListaDeSuscripciones> {
  return sinSql<ListaDeSuscripciones>({ propuestas: [], decididas: [], fuera: [], conSql: false }, async () => {
    const desdeCobros = sumarMeses(hoyISO.slice(0, 7), -24);
    const [servicios, decisiones, licencias, lineas] = await Promise.all([
      prisma.servicioContratado.findMany({
        where: { estado: "ACTIVO", modalidad: "RECURRENTE" },
        select: {
          id: true, cuentaId: true, descripcion: true, estado: true, modalidad: true, montoTotal: true, moneda: true, tipoServicio: true,
          fechaInicioFacturacion: true, duracionMeses: true, tipoFinanzas: true,
          cuenta: { select: { client: { select: { name: true } } } },
          planes: { where: { activo: true }, orderBy: { createdAt: "desc" }, take: 1, select: { template: true } },
          cobros: { where: { periodo: { gte: desdeCobros } }, select: { numCuota: true, periodo: true, monto: true } },
        },
      }),
      prisma.decisionDeSuscripcion.findMany({ orderBy: { decididoEn: "asc" } }),
      cargarLicenciasDelReporte(),
      lineasDeLosServicios(),
    ]);
    const conLicencias = new Set(licencias.map((l) => l.cuentaId));
    /* Las facturas desde el mes en que empezó el servicio más antiguo (y por lo menos el año pasado): los meses facturados se
       cuentan desde el inicio de cada servicio, y en enero la de diciembre tiene que seguir a la vista. */
    const inicios = servicios.map((s) => s.fechaInicioFacturacion).filter((d): d is Date => !!d);
    const desdeFacturas = new Date(`${Number(hoyISO.slice(0, 4)) - 1}-01-01T00:00:00Z`);
    for (const d of inicios) if (d < desdeFacturas) desdeFacturas.setTime(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));
    const facturas = await facturasDeLasCuentas([...new Set(servicios.map((s) => s.cuentaId))], desdeFacturas);
    return armarSuscripciones({
      servicios: servicios.map((s) => ({
        id: s.id,
        cuentaId: s.cuentaId,
        clienteNombre: s.cuenta.client.name,
        descripcion: s.descripcion,
        estado: s.estado,
        modalidad: s.modalidad,
        montoTotal: Number(s.montoTotal),
        moneda: s.moneda,
        fechaInicioFacturacion: dia(s.fechaInicioFacturacion),
        duracionMeses: s.duracionMeses,
        // El mismo tipo que propone «El tipo de cada servicio» (con las líneas de su venta).
        tipo: esTipoFinanzas(s.tipoFinanzas) ? s.tipoFinanzas : proponerTipo({ ...s, lineas: lineas.get(s.id) ?? [] }).tipo,
        planActivo: s.planes[0]?.template ?? null,
        cobros: s.cobros.map((c) => ({ numCuota: c.numCuota, periodo: c.periodo, monto: Number(c.monto) })),
      })),
      facturas,
      decisiones: decisiones.map((d) => ({
        servicioId: d.servicioId,
        decision: d.decision as DecisionDeSuscripcionTipo,
        desdePeriodo: d.desdePeriodo,
        nuevoServicioId: d.nuevoServicioId,
        nota: d.nota,
        por: d.decididoPor,
        en: d.decididoEn.toISOString(),
      })),
      revendeLicencias: (cuentaId) => conLicencias.has(cuentaId),
      hoyISO,
      conSql: true,
    });
  });
}

/** 3.3 · Las líneas recurrentes de las ventas de los últimos dos años que ningún servicio del cliente factura. */
export async function cargarRecurrentesVendidos(hoyISO: string): Promise<ListaDeRecurrentesVendidos> {
  return sinSql<ListaDeRecurrentesVendidos>({ pendientes: [], decididos: [], yaFacturadas: 0, conSql: false, lineasCopiadas: 0 }, async () => {
    const desde = new Date(`${sumarMeses(hoyISO.slice(0, 7), -24)}-01T00:00:00Z`);
    const [ventas, decisiones] = await Promise.all([
      prisma.ventaGanada.findMany({
        where: { ...VENTA_QUE_CUENTA, noGeneraCobroEn: null, fechaCierre: { gte: desde }, lineas: { some: {} } },
        select: {
          id: true, nombre: true, fechaCierre: true, moneda: true, clientId: true,
          client: { select: { name: true, cuentaFinanciera: { select: { id: true } } } },
          lineas: { orderBy: { nombre: "asc" }, select: { hubspotLineItemId: true, nombre: true, descripcion: true, cantidad: true, precio: true, monto: true, moneda: true, frecuencia: true, plazoMeses: true } },
        },
      }),
      prisma.decisionDeRecurrenteVendido.findMany({ orderBy: { decididoEn: "asc" } }),
    ]);
    const cuentas = [...new Set(ventas.map((v) => v.client?.cuentaFinanciera?.id).filter((c): c is string => !!c))];
    const servicios = cuentas.length
      ? await prisma.servicioContratado.findMany({
          where: { cuentaId: { in: cuentas }, estado: { not: "FINALIZADO" } },
          select: {
            id: true, cuentaId: true, moneda: true, montoTotal: true, duracionMeses: true, descripcion: true,
            cobros: { orderBy: { periodo: "desc" }, take: 3, select: { numCuota: true, periodo: true, monto: true } },
          },
        })
      : [];
    return armarRecurrentesVendidos({
      ventas: ventas.map((v) => ({
        id: v.id,
        nombre: v.nombre,
        fechaCierre: dia(v.fechaCierre)!,
        moneda: v.moneda,
        clientId: v.clientId,
        clienteNombre: v.client?.name ?? null,
        cuentaId: v.client?.cuentaFinanciera?.id ?? null,
        lineas: v.lineas.map((l) => ({
          hubspotLineItemId: l.hubspotLineItemId,
          nombre: l.nombre,
          descripcion: l.descripcion,
          cantidad: num(l.cantidad),
          precio: num(l.precio),
          monto: num(l.monto),
          moneda: l.moneda,
          frecuencia: l.frecuencia,
          plazoMeses: l.plazoMeses,
        })),
      })),
      servicios: servicios.map((s) => ({
        id: s.id,
        cuentaId: s.cuentaId,
        moneda: s.moneda,
        descripcion: s.descripcion,
        montoMensual: montoMensualDe({ cobros: s.cobros.map((c) => ({ numCuota: c.numCuota, periodo: c.periodo, monto: Number(c.monto) })), montoTotal: Number(s.montoTotal), duracionMeses: s.duracionMeses }),
      })),
      decisiones: decisiones.map((d) => ({
        hubspotLineItemId: d.hubspotLineItemId,
        decision: d.decision as "FACTURAR" | "NO_SE_FACTURA",
        desdePeriodo: d.desdePeriodo,
        servicioId: d.servicioId,
        razon: d.razon,
        por: d.decididoPor,
        en: d.decididoEn.toISOString(),
      })),
      hoyISO,
      conSql: true,
    });
  });
}
