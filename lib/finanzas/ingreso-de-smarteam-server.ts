/**
 * lib/finanzas/ingreso-de-smarteam-server.ts — carga el ingreso de Smarteam de un año (lib/finanzas/ingreso-de-smarteam.ts,
 * 2026-12-16). SERVER-ONLY. Solo lee.
 *
 * Las comisiones confirmadas y las estimadas del año entran desde afuera: son las del punto de equilibrio (`partnership`
 * y `partnershipProyectado` de cada mes), que quien llama ya tiene cargado. Así el ingreso usa las mismas comisiones que la
 * pantalla, sin otra conversión de monedas.
 */
import "server-only";
import { prisma } from "@/lib/db/prisma";
import { cargarDocumentosDelAnio } from "./documentos-server";
import type { DocumentosDelAnio } from "./documentos";
import { comisionesDeHubspot, cuentasDePartner } from "@/lib/cobranza/comision-hubspot-server";
import { CLAVE_ALIADO_HUBSPOT, MONEDA_HUBSPOT, type DetalleDePartner } from "@/lib/cobranza/comision-hubspot";
import { armarIngresoDelAnio, repartirComisionesDeHubspot, type IngresoDelAnio } from "./ingreso-de-smarteam";

/** Lo que hace falta del punto de equilibrio: las comisiones de cada mes, en dólares. */
export interface MesesConComisiones {
  meses: ReadonlyArray<{ periodo: string; partnership: number; partnershipProyectado: number }>;
}

export interface IngresoDelAnioCargado extends IngresoDelAnio {
  anio: number;
  /** De cuándo es la copia de HubSpot Partner con que se repartió la comisión (AAAA-MM-DD), o null si no hay. */
  copiaDePartner: string | null;
  /** Pagos de HubSpot que no se pudieron repartir (sin cuentas con comisión en la copia). */
  hubspotSinRepartir: number;
  /** Montos que no se sumaron por falta de tipo de cambio de su mes. */
  sinTasa: number;
  /** La comisión que HubSpot Partner proyecta HOY al mes para cada cliente de Nexus (en dólares). */
  comisionMensualDeHoy: ReadonlyMap<string, number>;
}

const dia = (d: Date) => d.toISOString().slice(0, 10);

/**
 * El ingreso de Smarteam de `anio`. `reporte` es el del punto de equilibrio de ese año (sus comisiones); `documentos`, si
 * quien llama ya los cargó (los del año en dólares).
 */
export async function cargarIngresoDelAnio(
  anio: number,
  hoyISO: string,
  reporte: MesesConComisiones,
  documentos?: DocumentosDelAnio,
): Promise<IngresoDelAnioCargado> {
  const desde = new Date(`${anio}-01-01T00:00:00Z`);
  const hasta = new Date(`${anio + 1}-01-01T00:00:00Z`);
  const aliado = await prisma.partnerComercial.findUnique({ where: { clave: CLAVE_ALIADO_HUBSPOT }, select: { id: true } });
  const [docs, cuentas, partner, pagos] = await Promise.all([
    documentos ?? cargarDocumentosDelAnio(anio, hoyISO, "USD"),
    prisma.cuentaFinanciera.findMany({ select: { id: true, clientId: true, client: { select: { name: true } } } }),
    cuentasDePartner(prisma),
    comisionesDeHubspot(prisma, aliado?.id ?? null, { fecha: { gte: desde, lt: hasta } }, {
      partnerId: true, partner: true, fecha: true, monto: true, moneda: true, estado: true, montoEsProyeccion: true, detalleDePartner: true,
    }),
  ]);
  const cuenta = new Map(cuentas.map((c) => [c.id, c]));
  const nombres = new Map(cuentas.map((c) => [c.clientId, c.client.name] as const));
  // Las mismas que cuenta el punto de equilibrio: monto confirmado (una estimada sin cobrar no es plata ganada), en dólares.
  const confirmadas = pagos.filter((p) => !(p.montoEsProyeccion && p.estado !== "COBRADO") && p.moneda === MONEDA_HUBSPOT);
  const hubspot = repartirComisionesDeHubspot(
    confirmadas.map((p) => ({ fecha: dia(p.fecha), monto: Number(p.monto), detalle: (p.detalleDePartner as DetalleDePartner | null) ?? null })),
    partner.cuentas,
  );
  const delAnio = reporte.meses.filter((m) => m.periodo.startsWith(`${anio}-`));
  const ingreso = armarIngresoDelAnio({
    documentos: docs.documentos.map((d) => {
      const c = d.cuentaId ? cuenta.get(d.cuentaId) : undefined;
      return { clientId: c?.clientId ?? null, cliente: c?.client.name ?? d.cliente, facturado: d.facturado };
    }),
    comisiones: delAnio.reduce((n, m) => n + m.partnership, 0),
    comisionesEstimadas: delAnio.reduce((n, m) => n + m.partnershipProyectado, 0),
    hubspot,
    nombres,
  });
  const comisionMensualDeHoy = new Map<string, number>();
  for (const c of partner.cuentas) {
    if (!c.clientId || !(c.comisionMensual && c.comisionMensual > 0) || (c.moneda ?? MONEDA_HUBSPOT).toUpperCase() !== MONEDA_HUBSPOT) continue;
    comisionMensualDeHoy.set(c.clientId, Math.round(((comisionMensualDeHoy.get(c.clientId) ?? 0) + c.comisionMensual) * 100) / 100);
  }
  return {
    ...ingreso,
    anio,
    comisionMensualDeHoy,
    copiaDePartner: partner.ultimaCopia ? dia(partner.ultimaCopia) : null,
    hubspotSinRepartir: hubspot.sinRepartir,
    sinTasa: docs.sinTasa,
  };
}
