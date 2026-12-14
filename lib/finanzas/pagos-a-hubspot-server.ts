/**
 * lib/finanzas/pagos-a-hubspot-server.ts — carga y escribe los pagos a HubSpot de la tarjeta de licencias
 * (lib/finanzas/pagos-a-hubspot.ts; plan «Finanzas para 2027», tanda 1.4, 2026-12-14). SERVER-ONLY.
 *
 * Los pagos del año: de Mercury, los de US$1.000 o más a una contraparte «HubSpot» que no fallaron, se cancelaron ni se
 * revirtieron (la misma regla que el total de antes, `pagosGrandesAHubspot`); de la copia del banco de Odoo, las salidas
 * de 1.000 o más que dicen «HubSpot» en la referencia o el contacto, que no desaparecieron de Odoo. El clic de una
 * persona (`asignarPagoAHubspot`) es una fila en PagoAHubspotAsignado: vale la más nueva.
 * ⛔ No escribe en Mercury, Odoo ni HubSpot.
 */
import "server-only";
import { prisma } from "@/lib/db/prisma";
import { esquemaDesactualizado, modeloDisponible } from "@/lib/db/esquema";
import { CobranzaError } from "@/lib/cobranza/mutations";
import { cargarLicencias } from "./licencias-server";
import {
  armarPagosAHubspot,
  DIAS_DE_LA_SALIDA,
  type AsignacionDelPago,
  type FuenteDelPago,
  type PagoVisto,
  type PagosAHubspotDelAnio,
  type SalidaDeOtraCuenta,
} from "./pagos-a-hubspot";

const SIN_SQL = "Falta aplicar el SQL de la tanda 1 (2026-12-14-cuenta-dos-veces-y-pagos-a-hubspot.sql).";
const MINIMO = 1000;
const ESTADOS_QUE_NO = ["failed", "cancelled", "reversed", "blocked"];
const dia = (d: Date) => d.toISOString().slice(0, 10);

async function leerAsignaciones(ids: string[]): Promise<Map<string, AsignacionDelPago>> {
  const out = new Map<string, AsignacionDelPago>();
  if (!ids.length || !modeloDisponible(prisma.pagoAHubspotAsignado)) return out;
  try {
    const filas = await prisma.pagoAHubspotAsignado.findMany({
      where: { movimientoId: { in: ids } },
      orderBy: [{ asignadoEn: "asc" }, { id: "asc" }],
      select: { movimientoId: true, cuentaId: true, asignadoPor: true, asignadoEn: true },
    });
    for (const f of filas) out.set(f.movimientoId, { cuentaId: f.cuentaId, por: f.asignadoPor, en: f.asignadoEn.toISOString() });
  } catch (e) {
    if (!esquemaDesactualizado(e)) throw e;
  }
  return out;
}

/** Los pagos de Mercury y de Odoo del año que son a HubSpot, sin propuesta ni asignación. */
async function leerPagos(anio: number): Promise<{ mercury: PagoVisto[]; odoo: PagoVisto[]; nombresDeCuentas: Map<string, string> }> {
  const desde = new Date(`${anio}-01-01T00:00:00Z`);
  const hasta = new Date(`${anio + 1}-01-01T00:00:00Z`);
  const [mercury, odoo, cuentas] = await Promise.all([
    prisma.movimientoMercury.findMany({
      where: {
        estadoEspejo: "VIGENTE",
        monto: { lte: -MINIMO },
        contraparteNombre: { contains: "hubspot", mode: "insensitive" },
        estado: { notIn: ESTADOS_QUE_NO },
        creadoEnMercury: { gte: desde, lt: hasta },
      },
      select: { id: true, mercuryAccountId: true, monto: true, contraparteNombre: true, creadoEnMercury: true },
    }),
    prisma.movimientoBancoOdoo.findMany({
      where: {
        estadoEspejo: { not: "DESAPARECIDA" },
        // Solo en dólares: HubSpot cobra en dólares, y en colones el mínimo de 1.000 serían unos US$2.
        moneda: "USD",
        monto: { lte: -MINIMO },
        fecha: { gte: desde, lt: hasta },
        OR: [{ referencia: { contains: "hubspot", mode: "insensitive" } }, { odooPartnerNombre: { contains: "hubspot", mode: "insensitive" } }],
      },
      select: { id: true, fecha: true, monto: true, moneda: true, referencia: true, odooPartnerNombre: true, diario: true },
    }),
    prisma.cuentaDeBanco.findMany({ where: { mercuryAccountId: { not: null } }, select: { nombre: true, mercuryAccountId: true } }),
  ]);
  const nombresDeCuentas = new Map(cuentas.map((c) => [c.mercuryAccountId!, c.nombre]));
  return {
    nombresDeCuentas,
    mercury: mercury.map((m) => ({
      fuente: "MERCURY" as const,
      id: m.id,
      fechaISO: dia(m.creadoEnMercury),
      monto: -Number(m.monto),
      moneda: "USD",
      cuenta: nombresDeCuentas.get(m.mercuryAccountId) ?? "Cuenta de Mercury",
      cuentaMercuryId: m.mercuryAccountId,
      detalle: m.contraparteNombre ?? "",
    })),
    odoo: odoo.map((o) => ({
      fuente: "BANCO_ODOO" as const,
      id: o.id,
      fechaISO: dia(o.fecha),
      monto: -Number(o.monto),
      moneda: o.moneda,
      cuenta: o.diario,
      cuentaMercuryId: null,
      detalle: [o.referencia, o.odooPartnerNombre].filter(Boolean).join(" · "),
    })),
  };
}

/** Los pagos a HubSpot del año, con la propuesta de Nexus y lo que decidió una persona. */
export async function cargarPagosAHubspot(anio: number): Promise<PagosAHubspotDelAnio> {
  const { mercury, odoo, nombresDeCuentas } = await leerPagos(anio);
  const todos = [...mercury, ...odoo];
  if (!todos.length) return { pagos: [], total: 0, porCliente: [], sinAsignar: 0, clientes: [] };
  const desde = new Date(Date.parse(`${anio}-01-01T00:00:00Z`) - DIAS_DE_LA_SALIDA * 86_400_000);
  const hasta = new Date(`${anio + 1}-01-01T00:00:00Z`);
  const [salidasMercury, cuentasFinancieras, contratos, asignaciones] = await Promise.all([
    // La regla 2: lo que salió de otras cuentas de Mercury por el mismo monto (de 1.000 o más) en esos días.
    prisma.movimientoMercury.findMany({
      where: {
        estadoEspejo: "VIGENTE",
        monto: { lte: -MINIMO },
        estado: { notIn: ESTADOS_QUE_NO },
        creadoEnMercury: { gte: desde, lt: hasta },
        NOT: { contraparteNombre: { contains: "hubspot", mode: "insensitive" } },
      },
      select: { id: true, mercuryAccountId: true, monto: true, creadoEnMercury: true },
    }),
    prisma.cuentaFinanciera.findMany({ select: { id: true, client: { select: { name: true } } } }),
    cargarLicencias(),
    leerAsignaciones(todos.map((p) => p.id)),
  ]);
  const salidas: SalidaDeOtraCuenta[] = salidasMercury.map((s) => ({
    id: s.id,
    fechaISO: dia(s.creadoEnMercury),
    monto: -Number(s.monto),
    cuenta: nombresDeCuentas.get(s.mercuryAccountId) ?? "",
    cuentaMercuryId: s.mercuryAccountId,
  }));
  return armarPagosAHubspot({
    mercury,
    odoo,
    salidas,
    clientes: cuentasFinancieras.map((c) => ({ cuentaId: c.id, nombre: c.client.name })),
    // Un renglón por costo del contrato (tanda 2.1): un pago calza con cualquiera de ellos.
    contratos: contratos.flatMap((k) => k.costos.map((c) => ({ cuentaId: k.cuentaId, costoMonto: c.monto, costoMoneda: c.moneda }))),
    asignaciones,
  });
}

/** El clic: a qué cliente corresponde un pago (null = «Sin asignar»). Una fila nueva; las anteriores quedan. */
export async function asignarPagoAHubspot(p: { fuente: FuenteDelPago; movimientoId: string; cuentaId: string | null }, actor: string): Promise<void> {
  if (!modeloDisponible(prisma.pagoAHubspotAsignado)) throw new CobranzaError(SIN_SQL, 503);
  const existe =
    p.fuente === "MERCURY"
      ? await prisma.movimientoMercury.findFirst({ where: { id: p.movimientoId, contraparteNombre: { contains: "hubspot", mode: "insensitive" } }, select: { id: true } })
      : await prisma.movimientoBancoOdoo.findFirst({
          where: {
            id: p.movimientoId,
            OR: [{ referencia: { contains: "hubspot", mode: "insensitive" } }, { odooPartnerNombre: { contains: "hubspot", mode: "insensitive" } }],
          },
          select: { id: true },
        });
  if (!existe) throw new CobranzaError("Ese pago a HubSpot ya no está en la copia del banco.", 404);
  if (p.cuentaId && !(await prisma.cuentaFinanciera.findUnique({ where: { id: p.cuentaId }, select: { id: true } }))) {
    throw new CobranzaError("Ese cliente no existe.", 404);
  }
  try {
    await prisma.pagoAHubspotAsignado.create({ data: { fuente: p.fuente, movimientoId: p.movimientoId, cuentaId: p.cuentaId, asignadoPor: actor } });
  } catch (e) {
    if (esquemaDesactualizado(e)) throw new CobranzaError(SIN_SQL, 503);
    throw e;
  }
}
