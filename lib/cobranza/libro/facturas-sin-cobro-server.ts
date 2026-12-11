/**
 * lib/cobranza/libro/facturas-sin-cobro-server.ts — carga de la base las facturas de Odoo y Mercury que no tienen su
 * cobro en Nexus, y las clasifica con la regla pura (`clasificarFacturasSinCobro`). Solo lee.
 *
 * La usan la conciliación de las facturas (scripts/conciliacion-facturas-2026.ts, 2026-12-11) y los reportes para
 * Finanzas (scripts/reportes-para-finanzas.ts), que muestran la misma clasificación factura por factura.
 *
 * El cliente de una factura sale de la factura, o del vínculo de su partner de Odoo (o de su cliente de Mercury). Si
 * no hay ninguno, se busca por el nombre, solo para preguntar: nunca une solo.
 */
import { prisma } from "@/lib/db/prisma";
import { claveSuelta } from "@/lib/cobranza/empresas-parecidas";
import { cargarEntradaDelLibro } from "@/lib/cobranza/libro/aplicar";
import { PAGADA_EN_ODOO } from "@/lib/cobranza/libro/hechos";
import { clasificarFacturasSinCobro, type Clasificada, type CuentaParaConciliar, type FacturaParaConciliar } from "@/lib/cobranza/libro/facturas-sin-cobro";
import { numeroDeMercury } from "@/lib/cobranza/mercury/espejo";
import { normalizarNumeroFactura } from "@/lib/cobranza/numero-factura";
import { esDocumentoVivo, estadoDePagoEnPalabras } from "@/lib/cobranza/odoo/diferencias";

type Entrada = Awaited<ReturnType<typeof cargarEntradaDelLibro>>;

export interface FacturasSinCobro {
  entrada: Entrada;
  /** Las facturas vivas de Odoo del período (out_invoice, publicadas, sin reversar). */
  odooDelPeriodo: Entrada["facturasOdoo"];
  /** Las facturas de Mercury del período que no están canceladas. */
  mercuryDelPeriodo: Entrada["facturasMercury"];
  /** De las de arriba, las que ninguna cuota anota. */
  facturas: FacturaParaConciliar[];
  clasificadas: Clasificada[];
  /** Las cuentas de cobro: id → nombre del cliente y sus servicios. */
  cuentas: Map<string, CuentaParaConciliar>;
}

/** `desde` y `hasta` son días (YYYY-MM-DD), los dos incluidos, por la fecha de la factura. */
export async function cargarFacturasSinCobro(opciones: { hoy: string; desde: string; hasta: string }): Promise<FacturasSinCobro> {
  const { hoy, desde, hasta } = opciones;
  const entrada = await cargarEntradaDelLibro(hoy);
  const [cuentasDb, clientesDb, vinculosDb, sociedadesDb] = await Promise.all([
    prisma.cuentaFinanciera.findMany({
      select: { id: true, razonSocial: true, client: { select: { name: true } }, servicios: { select: { descripcion: true, tipoServicio: true } } },
    }),
    prisma.client.findMany({ select: { name: true, cuentaFinanciera: { select: { id: true } } } }),
    prisma.odooPartnerVinculo.findMany({ where: { odooPartnerId: { not: null }, cuentaId: { not: null } }, select: { odooPartnerId: true, cuentaId: true } }),
    prisma.sociedadPropia.findMany({ select: { nombre: true, razonSocial: true, cedula: true, alias: true } }),
  ]);
  const cuentas = new Map<string, CuentaParaConciliar>(
    cuentasDb.map((c) => [c.id, { nombre: c.client.name, servicios: c.servicios.map((s) => s.descripcion ?? s.tipoServicio) }]),
  );
  const cuentaDelPartner = new Map(vinculosDb.map((v) => [v.odooPartnerId!, v.cuentaId!]));

  /* Por nombre (para preguntar, nunca para unir solo): la clave suelta del cliente de la factura contra la de cada
     empresa y la razón social de cada cuenta. Solo si hay UNA. */
  const porNombre = (cliente: string): { cuentaId: string | null; empresaSinCuenta: string | null } => {
    const k = claveSuelta(cliente);
    if (!k) return { cuentaId: null, empresaSinCuenta: null };
    const parece = (otro: string | null) => {
      const o = claveSuelta(otro);
      return !!o && o.length >= 5 && (k.startsWith(o) || o.startsWith(k));
    };
    const conCuenta = new Set(cuentasDb.filter((c) => parece(c.razonSocial) || parece(c.client.name)).map((c) => c.id));
    if (conCuenta.size === 1) return { cuentaId: [...conCuenta][0]!, empresaSinCuenta: null };
    const sinCuenta = clientesDb.filter((c) => !c.cuentaFinanciera && parece(c.name));
    return { cuentaId: null, empresaSinCuenta: sinCuenta.length === 1 ? sinCuenta[0]!.name : null };
  };

  const numerosDeCobros = new Set(entrada.cobros.map((c) => normalizarNumeroFactura(c.numeroFactura)).filter((x): x is string => !!x));
  const numerosMercuryDeCobros = new Set(entrada.cobros.map((c) => numeroDeMercury(c.numeroFactura)).filter((x): x is string => !!x));
  const vivosOdoo = new Set(entrada.facturasOdoo.filter(esDocumentoVivo).map((f) => normalizarNumeroFactura(f.numero)));
  const vivosMercury = new Set(entrada.facturasMercury.filter((f) => f.estado !== "Cancelled").map((f) => numeroDeMercury(f.numero)));
  const existeElNumero = (n: string) => vivosOdoo.has(normalizarNumeroFactura(n)) || vivosMercury.has(numeroDeMercury(n));

  const enElPeriodo = (fecha: string) => fecha >= desde && fecha <= hasta;
  const odooDelPeriodo = entrada.facturasOdoo.filter((f) => enElPeriodo(f.invoiceDate) && esDocumentoVivo(f) && f.state === "posted");
  const mercuryDelPeriodo = entrada.facturasMercury.filter((f) => enElPeriodo(f.invoiceDate) && f.estado !== "Cancelled");
  const facturas: FacturaParaConciliar[] = [
    ...odooDelPeriodo
      .filter((f) => !numerosDeCobros.has(normalizarNumeroFactura(f.numero)!))
      .map((f) => {
        const cuentaId = f.cuentaId ?? cuentaDelPartner.get(f.odooPartnerId) ?? null;
        const n = cuentaId ? { cuentaId: null, empresaSinCuenta: null } : porNombre(f.odooPartnerNombre);
        return {
          fuente: "ODOO" as const,
          id: f.id,
          numero: f.numero,
          fecha: f.invoiceDate,
          moneda: f.moneda,
          neto: f.montoNeto,
          total: f.montoTotal,
          pagada: PAGADA_EN_ODOO.includes(f.paymentState) && f.montoResidual <= 0.005,
          impaga: f.paymentState === "not_paid" || f.paymentState === "partial",
          estado: estadoDePagoEnPalabras(f),
          cliente: f.odooPartnerNombre,
          cuentaId,
          cuentaPorNombre: n.cuentaId,
          empresaSinCuenta: n.empresaSinCuenta,
        };
      }),
    ...mercuryDelPeriodo
      .filter((f) => !numerosMercuryDeCobros.has(numeroDeMercury(f.numero)!))
      .map((f) => {
        const cuentaId = entrada.cuentaDeClienteMercury.get(f.mercuryCustomerId) ?? null;
        const n = cuentaId ? { cuentaId: null, empresaSinCuenta: null } : porNombre(f.clienteNombre);
        return {
          fuente: "MERCURY" as const,
          id: f.id,
          numero: f.numero,
          fecha: f.invoiceDate,
          moneda: f.moneda,
          neto: f.monto,
          total: f.monto,
          pagada: f.estado === "Paid",
          impaga: f.estado === "Unpaid" || f.estado === "Processing",
          estado: ({ Paid: "pagada", Unpaid: "sin pagar", Processing: "en proceso de pago" } as Record<string, string>)[f.estado] ?? f.estado,
          cliente: f.clienteNombre,
          cuentaId,
          cuentaPorNombre: n.cuentaId,
          empresaSinCuenta: n.empresaSinCuenta,
        };
      }),
  ].sort((a, b) => a.fecha.localeCompare(b.fecha) || a.numero.localeCompare(b.numero));

  const clasificadas = clasificarFacturasSinCobro({
    facturas,
    cuotas: entrada.cobros.map((c) => ({
      id: c.id, cuentaId: c.cuentaId, servicio: c.servicio, periodo: c.periodo, fechaProgramada: c.fechaProgramada,
      fechaEmision: c.fechaEmision, monto: c.monto, moneda: c.moneda, estado: c.estado, numeroFactura: c.numeroFactura,
    })),
    cuentas,
    existeElNumero,
    noVenta: {
      sociedades: sociedadesDb.map((s) => ({
        nombre: s.nombre,
        cedula: s.cedula,
        claves: [s.nombre, s.razonSocial, ...s.alias].map((x) => claveSuelta(x)).filter((x) => !!x),
      })),
      aliados: ["hubspot"],
    },
  });

  return { entrada, odooDelPeriodo, mercuryDelPeriodo, facturas, clasificadas, cuentas };
}
