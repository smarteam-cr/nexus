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
import { armarIngresoDelAnio, facturasYaCargadasEnElIngreso, repartirComisionesDeHubspot, type IngresoDelAnio } from "./ingreso-de-smarteam";
import { esComisionEstimada } from "./equilibrio";
import { numerosYaCargados } from "./numeros-ya-cargados";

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
  /** Los pagos de HubSpot del año que se repartieron con la copia de hoy (no guardaron su detalle por cuenta). */
  repartidosConLaCopiaDeHoy: { pagos: number; monto: number; deLosPagos: number };
}

const dia = (d: Date) => d.toISOString().slice(0, 10);

/**
 * De estos números de Odoo, los anulados (revertidos con su nota de crédito, o cancelados): no son plata de nadie. Busca el
 * número tal cual y sin espacios (la copia de Odoo puede guardarlo con espacios al final).
 */
export async function anuladasEnOdoo(numeros: readonly string[]): Promise<Set<string>> {
  const tal = [...new Set(numeros.filter((n) => n.trim()))];
  if (!tal.length) return new Set();
  const filas = await prisma.facturaOdoo.findMany({
    where: { estadoEspejo: "VIGENTE", numero: { in: [...new Set([...tal, ...tal.map((n) => n.trim())])] }, OR: [{ paymentState: "reversed" }, { state: "cancel" }] },
    select: { numero: true },
  });
  return new Set(filas.map((f) => f.numero.trim()));
}

/**
 * El ingreso de Smarteam de `anio`. `reporte` es el del punto de equilibrio de ese año (sus comisiones), o null si quien
 * pregunta no lo ve (sin la Caja: el total y la parte de cada cliente no salen); `documentos`, si quien llama ya los cargó
 * (los del año en dólares).
 */
export async function cargarIngresoDelAnio(
  anio: number,
  hoyISO: string,
  reporte: MesesConComisiones | null,
  documentos?: DocumentosDelAnio,
): Promise<IngresoDelAnioCargado> {
  const desde = new Date(`${anio}-01-01T00:00:00Z`);
  const hasta = new Date(`${anio + 1}-01-01T00:00:00Z`);
  const aliado = await prisma.partnerComercial.findUnique({ where: { clave: CLAVE_ALIADO_HUBSPOT }, select: { id: true } });
  const [docs, cuentas, partner, pagos, yaCargados] = await Promise.all([
    documentos ?? cargarDocumentosDelAnio(anio, hoyISO, "USD"),
    prisma.cuentaFinanciera.findMany({ select: { id: true, clientId: true, client: { select: { name: true } } } }),
    cuentasDePartner(prisma),
    comisionesDeHubspot(prisma, aliado?.id ?? null, { fecha: { gte: desde, lt: hasta } }, {
      partnerId: true, partner: true, fecha: true, monto: true, moneda: true, estado: true, montoEsProyeccion: true, detalleDePartner: true,
    }),
    numerosYaCargados(prisma),
  ]);
  const cuenta = new Map(cuentas.map((c) => [c.id, c]));
  const nombres = new Map(cuentas.map((c) => [c.clientId, c.client.name] as const));
  // Las mismas que cuenta el punto de equilibrio (su regla, `esComisionEstimada`, con el mismo «cobrada» de
  // lib/cobranza/queries.ts), en dólares.
  const confirmadas = pagos.filter((p) => !esComisionEstimada({ esProyeccion: p.montoEsProyeccion, cobrada: p.estado === "COBRADO" }) && p.moneda === MONEDA_HUBSPOT);
  const hubspot = repartirComisionesDeHubspot(
    confirmadas.map((p) => ({ fecha: dia(p.fecha), monto: Number(p.monto), detalle: (p.detalleDePartner as DetalleDePartner | null) ?? null })),
    partner.cuentas,
  );
  const delAnio = (reporte?.meses ?? []).filter((m) => m.periodo.startsWith(`${anio}-`));
  // La regla de INV67: una factura que cuenta como venta (confirmada o por confirmar) y que una comisión de aliado o un
  // ingreso variable ya nombra es la misma plata. Con las comisiones del punto de equilibrio sumadas, contaría dos veces.
  // Sin las anuladas en Odoo: su nota de crédito ya la cancela.
  const candidatas = facturasYaCargadasEnElIngreso(docs.documentos, yaCargados, new Set());
  const numeroDe = new Map(docs.documentos.map((d) => [d.id, d.numero] as const));
  const anuladas = await anuladasEnOdoo([...candidatas.keys()].map((id) => numeroDe.get(id) ?? ""));
  const dobles = anuladas.size ? facturasYaCargadasEnElIngreso(docs.documentos, yaCargados, anuladas) : candidatas;
  const ingreso = armarIngresoDelAnio({
    documentos: docs.documentos.map((d) => {
      const c = d.cuentaId ? cuenta.get(d.cuentaId) : undefined;
      return {
        clientId: c?.clientId ?? null,
        cliente: c?.client.name ?? d.cliente,
        facturado: d.facturado,
        numero: d.numero,
        periodo: d.fechaISO.slice(0, 7),
        yaCargadaEn: dobles.get(d.id) ?? null,
      };
    }),
    comisiones: reporte ? delAnio.reduce((n, m) => n + m.partnership, 0) : null,
    comisionesEstimadas: delAnio.reduce((n, m) => n + m.partnershipProyectado, 0),
    hubspot,
    nombres,
  });
  const comisionMensualDeHoy = new Map<string, number>();
  for (const c of partner.cuentas) {
    if (!c.clientId || !(c.comisionMensual && c.comisionMensual > 0) || (c.moneda ?? MONEDA_HUBSPOT).toUpperCase() !== MONEDA_HUBSPOT) continue;
    comisionMensualDeHoy.set(c.clientId, Math.round(((comisionMensualDeHoy.get(c.clientId) ?? 0) + c.comisionMensual) * 100) / 100);
  }
  const conLaCopiaDeHoy = confirmadas.filter((p) => !((p.detalleDePartner as DetalleDePartner | null)?.cuentas ?? []).some((c) => c.aporte > 0));
  return {
    ...ingreso,
    anio,
    comisionMensualDeHoy,
    repartidosConLaCopiaDeHoy: {
      pagos: conLaCopiaDeHoy.length,
      monto: Math.round(conLaCopiaDeHoy.reduce((n, p) => n + Number(p.monto), 0) * 100) / 100,
      deLosPagos: confirmadas.length,
    },
    copiaDePartner: partner.ultimaCopia ? dia(partner.ultimaCopia) : null,
    hubspotSinRepartir: hubspot.sinRepartir,
    sinTasa: docs.sinTasa,
  };
}
