/**
 * lib/finanzas/antes-y-despues-server.ts — carga el antes y después de lo facturado y lo cobrado (lib/finanzas/antes-y-
 * despues.ts, plan «Finanzas sin diferencias», paso 6, 2026-12-13). SERVER-ONLY. Solo lee.
 *
 * «Hoy» son los números del reporte que ya se muestra (`loadReporteAnual`): se reciben, no se recalculan, para que la
 * tabla diga lo mismo que la página. Las cuotas se leen acá con la MISMA regla que el reporte (`tipoIngresoDeCobro`
 * con el año de la factura, la parte de servicio de `parteDeServicio` con los mismos contratos, y la tasa del día o la
 * del mes): son las que explican cada pieza por su nombre. Lo que no calce al centavo con el reporte (redondeo y tasa)
 * queda en E, a la vista.
 */
import "server-only";
import { prisma } from "@/lib/db/prisma";
import { convertir, tipoIngresoDeCobro, type MonedaEq } from "./equilibrio";
import { parteDeServicio } from "./licencias";
import { cargarLicencias } from "./licencias-server";
import { combinarLicencias, contratosDeLasPropuestas } from "./lo-vendido";
import { cargarLoVendido } from "./lo-vendido-server";
import { tasaDelDia } from "./tipo-cambio";
import { cargarTasasDelAnio } from "./tipo-cambio-server";
import { cargarDocumentosDelAnio } from "./documentos-server";
import type { DocumentosDelAnio } from "./documentos";
import { normalizarNumero } from "./clase-de-factura";
import { armarAntesYDespues, type AntesYDespues, type CuotaDeHoy } from "./antes-y-despues";

const dia = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);

/** Una cuota que cuenta hoy en lo facturado del año, con lo que hace falta para buscarle su factura. */
export interface CuotaQueCuenta extends CuotaDeHoy {
  cuentaId: string;
  estado: string;
  /** En la moneda de la cuota, entera. */
  montoEnSuMoneda: number;
  moneda: string;
  fechaEmisionISO: string | null;
  fechaCobroISO: string | null;
  sinNumeroMotivo: string | null;
}

/**
 * Las cuotas que cuentan hoy como facturadas en el año (cobradas o por cobrar), con su monto como lo cuenta el reporte.
 * `conLicencias`: el reporte cuenta el ingreso entero (modo INGRESO_Y_COSTO) y no solo la parte de servicio.
 */
export async function leerCuotasQueCuentan(anio: number, hoyISO: string, conLicencias: boolean): Promise<CuotaQueCuenta[]> {
  const periodos = Array.from({ length: 12 }, (_, i) => `${anio}-${String(i + 1).padStart(2, "0")}`);
  const desde = new Date(`${anio}-01-01T00:00:00Z`);
  const hasta = new Date(`${anio + 1}-01-01T00:00:00Z`);
  const [filas, tasas, aMano, loVendido] = await Promise.all([
    prisma.cobro.findMany({
      where: { OR: [{ periodo: { in: periodos } }, { fechaEmision: { gte: desde, lt: hasta } }, { fechaCobro: { gte: desde, lt: hasta } }] },
      select: {
        id: true,
        periodo: true,
        monto: true,
        moneda: true,
        estado: true,
        fechaProgramada: true,
        fechaEmision: true,
        fechaCobro: true,
        contraEntrega: true,
        entregadoEn: true,
        cuentaId: true,
        numeroFactura: true,
        sinNumeroFacturaMotivo: true,
        cuenta: { select: { creditoDias: true, client: { select: { name: true } } } },
      },
    }),
    cargarTasasDelAnio(anio, hoyISO),
    cargarLicencias(),
    cargarLoVendido(),
  ]);
  const licencias = combinarLicencias(aMano, contratosDeLasPropuestas(loVendido));
  const tasaDelMes = new Map(tasas.tasas.map((t) => [t.periodo, t]));
  const out: CuotaQueCuenta[] = [];
  for (const c of filas) {
    const t = tipoIngresoDeCobro(
      {
        estado: c.estado,
        periodo: c.periodo,
        fechaProgramadaISO: dia(c.fechaProgramada)!,
        fechaEmisionISO: dia(c.fechaEmision),
        fechaCobroISO: dia(c.fechaCobro),
        creditoDias: c.cuenta.creditoDias,
        contraEntrega: c.contraEntrega,
        entregadoEnISO: dia(c.entregadoEn),
      },
      hoyISO,
      { anioDeLaFactura: true },
    );
    if ((t.tipo !== "COBRADO" && t.tipo !== "POR_COBRAR") || !periodos.includes(t.periodo)) continue;
    const entera = Number(c.monto);
    const cuenta = conLicencias ? entera : Math.round(entera * parteDeServicio(licencias, c.cuentaId, c.moneda, c.periodo) * 100) / 100;
    // Como el reporte: con la tasa del día en que entró la plata o en que se facturó; si no hay, la del mes.
    const fechaISO = t.tipo === "COBRADO" ? dia(c.fechaCobro) : dia(c.fechaEmision);
    const delDia = c.moneda !== "USD" && fechaISO ? tasaDelDia(tasas.tasasDiarias, fechaISO) : null;
    const tasa = delDia ? { periodo: t.periodo, crcPorUsd: delDia.venta, fuente: "" } : (tasaDelMes.get(t.periodo) ?? null);
    out.push({
      cobroId: c.id,
      cuenta: c.cuenta.client.name,
      cuentaId: c.cuentaId,
      numeroFactura: c.numeroFactura,
      periodo: t.periodo,
      cobrada: t.tipo === "COBRADO",
      monto: convertir(cuenta, c.moneda as MonedaEq, "USD", tasa)?.monto ?? null,
      estado: c.estado,
      montoEnSuMoneda: entera,
      moneda: c.moneda,
      fechaEmisionISO: dia(c.fechaEmision),
      fechaCobroISO: dia(c.fechaCobro),
      sinNumeroMotivo: c.sinNumeroFacturaMotivo,
    });
  }
  return out;
}

/**
 * Los números de todas las facturas y notas vigentes de las copias (con `normalizarNumero`), con su mes. Una cuota que
 * anota uno de estos está amarrada.
 */
export async function numerosEnLasCopias(): Promise<Map<string, string>> {
  const [odoo, mercury] = await Promise.all([
    prisma.facturaOdoo.findMany({
      where: { state: "posted", estadoEspejo: "VIGENTE", moveType: { in: ["out_invoice", "out_receipt", "out_refund"] } },
      select: { numero: true, invoiceDate: true },
    }),
    prisma.facturaMercury.findMany({ where: { estadoEspejo: "VIGENTE", estado: { not: "Cancelled" } }, select: { numero: true, invoiceDate: true } }),
  ]);
  return new Map([...odoo, ...mercury].map((f) => [normalizarNumero(f.numero), f.invoiceDate.toISOString().slice(0, 7)]));
}

/** Lo que hace falta del reporte de hoy: lo facturado y lo cobrado de cada mes, y cómo cuenta las licencias. */
export interface HoyDelReporte {
  meses: ReadonlyArray<{ facturado: number; cobrado: number }>;
  licencias: { modo: string };
  /** Con la fuente en FACTURAS, lo de las cuotas (el «hoy» del antes y después sigue siendo ese, no el de `meses`). */
  conCuotas?: ReadonlyArray<{ facturado: number; cobrado: number }>;
}

/** El antes y después del año, con los números de hoy del reporte que ya se cargó (en dólares). */
export async function cargarAntesYDespues(anio: number, hoyISO: string, reporte: HoyDelReporte): Promise<AntesYDespues> {
  return (await cargarAntesYDespuesConDocumentos(anio, hoyISO, reporte)).antesYDespues;
}

/** Lo mismo, con los documentos del año que lo armaron (la reexpresión hace su huella con ellos). */
export async function cargarAntesYDespuesConDocumentos(
  anio: number,
  hoyISO: string,
  reporte: HoyDelReporte,
): Promise<{ antesYDespues: AntesYDespues; documentos: DocumentosDelAnio }> {
  const conLicencias = reporte.licencias.modo === "INGRESO_Y_COSTO";
  const [cuotas, documentos, enLasCopias] = await Promise.all([leerCuotasQueCuentan(anio, hoyISO, conLicencias), cargarDocumentosDelAnio(anio, hoyISO), numerosEnLasCopias()]);
  const numerosDeOtroAnio = new Map([...enLasCopias].filter(([, periodo]) => !periodo.startsWith(`${anio}-`)));
  const antesYDespues = armarAntesYDespues({
    anio,
    conLicencias,
    hoy: { facturado: (reporte.conCuotas ?? reporte.meses).map((m) => m.facturado), cobrado: (reporte.conCuotas ?? reporte.meses).map((m) => m.cobrado) },
    cuotas,
    documentos,
    numerosDeOtroAnio,
  });
  return { antesYDespues, documentos };
}
