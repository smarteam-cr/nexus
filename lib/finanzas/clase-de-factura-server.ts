/**
 * lib/finanzas/clase-de-factura-server.ts — las facturas de venta de las copias de Odoo y Mercury, con su clase, y el
 * clic que la confirma (plan «Finanzas sin diferencias», paso 4, 2026-12-13). SERVER-ONLY.
 *
 * La regla vive en lib/finanzas/clase-de-factura.ts (`clasificarFactura`, pura). Acá se lee la base: las facturas, lo
 * que Nexus sabe de cada cuenta (sociedades, comisiones de aliado, aliados, contratos de licencia) y lo que confirmó
 * una persona (`ClaseConfirmada`, append-only: vale la fila más nueva de cada factura).
 *
 * ⛔ Nada de esto escribe en Odoo ni en Mercury, ni toca una factura de la copia: el clic solo agrega una fila.
 */
import "server-only";
import { prisma } from "@/lib/db/prisma";
import { esquemaDesactualizado, modeloDisponible } from "@/lib/db/esquema";
import { CobranzaError } from "@/lib/cobranza/mutations";
import { estaPorCobrar, netoPorCobrar } from "@/lib/cobranza/odoo/diferencias";
import { cargarSociedades } from "@/lib/sociedades/server";
import { cargarLicencias } from "./licencias-server";
import { combinarLicencias, contratosDeLasPropuestas } from "./lo-vendido";
import { cargarLoVendido } from "./lo-vendido-server";
import { numerosYaCargados } from "./numeros-ya-cargados";
import {
  claveDelCliente,
  clasificarFactura,
  desdeQueAnioLaLista,
  propuestasQueFrenan,
  frenaLaFuente,
  PRIMER_ANIO_DE_LAS_FACTURAS,
  type ClaseConfirmable,
  type ClaseQueConfirmoUnaPersona,
  type Clasificacion,
  type ContextoDeLasClases,
  type FacturaPorConfirmar,
  type FuenteDeFactura,
} from "./clase-de-factura";
import type { DocumentoDeVenta } from "./documentos";

const dia = (d: Date) => d.toISOString().slice(0, 10);
const round2 = (n: number) => Math.round(n * 100) / 100;
const SIN_SQL = "Falta aplicar el SQL de la clase de las facturas (2026-12-13-clase-de-las-facturas.sql).";

/**
 * Un documento de venta con su clasificación entera (también la propuesta y el motivo de una por confirmar), y la que
 * decidía Nexus sin lo que confirmó una persona (`deNexus`: el porqué que se muestra en las ya confirmadas).
 */
export type DocumentoClasificado = DocumentoDeVenta & { clasificacion: Clasificacion; deNexus: Clasificacion };

/**
 * Lo que Nexus sabe para clasificar: sociedades, facturas de comisiones y de ingresos variables (y sus clientes),
 * aliados y contratos de licencia vivos. Los contratos son los mismos que usa el punto de equilibrio
 * (lib/cobranza/queries.ts): los de las propuestas ganadas primero y después la carga a mano (`combinarLicencias`), y
 * manda el primero que rige en el mes.
 */
export async function cargarContextoDeLasClases(): Promise<ContextoDeLasClases> {
  const [sociedades, numeros, aliados, aMano, loVendido] = await Promise.all([
    cargarSociedades(),
    numerosYaCargados(prisma),
    prisma.partnerComercial.findMany({ select: { nombre: true } }),
    cargarLicencias(),
    cargarLoVendido(),
  ]);
  // Los clientes de esas facturas, en su fuente: la propuesta de sus otras facturas por confirmar.
  const clientesDe = async (deNumeros: Iterable<string>): Promise<Set<string>> => {
    const numero = { in: [...deNumeros] };
    if (!numero.in.length) return new Set();
    const [odoo, mercury] = await Promise.all([
      prisma.facturaOdoo.findMany({ where: { numero }, select: { odooPartnerId: true } }),
      prisma.facturaMercury.findMany({ where: { numero }, select: { mercuryCustomerId: true } }),
    ]);
    return new Set(
      [...odoo.map((f) => claveDelCliente("ODOO", f.odooPartnerId)), ...mercury.map((f) => claveDelCliente("MERCURY", f.mercuryCustomerId))].filter(
        (c): c is string => !!c,
      ),
    );
  };
  const [clientesConComisiones, clientesConIngresosVariables] = await Promise.all([
    clientesDe(numeros.deComisiones.keys()),
    clientesDe(numeros.deIngresosVariables.keys()),
  ]);
  return {
    sociedades,
    facturasDeComisiones: numeros.deComisiones,
    aliadosDeLasComisiones: numeros.aliadosDeComisiones,
    facturasDeIngresosVariables: numeros.deIngresosVariables,
    clientesConComisiones,
    clientesConIngresosVariables,
    aliados,
    licencias: combinarLicencias(aMano, contratosDeLasPropuestas(loVendido)),
  };
}

/** La clase confirmada más nueva de cada factura, por `${fuente}:${id}`. Sin la tabla (el SQL sin aplicar), ninguna. */
async function leerConfirmadas(odooIds: string[], mercuryIds: string[]): Promise<Map<string, ClaseQueConfirmoUnaPersona>> {
  const out = new Map<string, ClaseQueConfirmoUnaPersona>();
  if (!modeloDisponible(prisma.claseConfirmada) || (!odooIds.length && !mercuryIds.length)) return out;
  try {
    const filas = await prisma.claseConfirmada.findMany({
      where: { OR: [{ facturaOdooId: { in: odooIds } }, { facturaMercuryId: { in: mercuryIds } }] },
      orderBy: [{ confirmadaEn: "asc" }, { id: "asc" }],
      select: { fuente: true, facturaOdooId: true, facturaMercuryId: true, clase: true, confirmadaPor: true, confirmadaEn: true },
    });
    // En orden: la última de cada factura pisa a las anteriores.
    for (const f of filas) {
      out.set(`${f.fuente}:${f.facturaOdooId ?? f.facturaMercuryId}`, {
        clase: f.clase as ClaseConfirmable,
        por: f.confirmadaPor,
        en: f.confirmadaEn.toISOString(),
      });
    }
  } catch (e) {
    if (!esquemaDesactualizado(e)) throw e;
  }
  return out;
}

/**
 * Las facturas y notas de crédito de venta vigentes con fecha en [desde, hasta), más las que se piden por id (las de
 * otro año que tienen pagos en este), cada una con su clase.
 *  - Odoo: publicadas (`posted`), facturas, recibos de venta (`out_receipt`, cuentan como factura) y notas de crédito.
 *    Una anulada en borrador (`cancel`) no cuenta; una revertida sí, y su nota resta en su mes.
 *  - Mercury: todas menos las anuladas (`Cancelled`). Su cuenta sale del emparejado (`ClienteMercury`).
 */
export async function leerDocumentosDeVenta(
  desde: Date,
  hasta: Date,
  ademas: { odoo?: string[]; mercury?: string[] } = {},
  ctxDado?: ContextoDeLasClases,
): Promise<DocumentoClasificado[]> {
  const rango = { gte: desde, lt: hasta };
  const [odoo, mercury, clientes, ctx] = await Promise.all([
    prisma.facturaOdoo.findMany({
      where: {
        state: "posted",
        estadoEspejo: "VIGENTE",
        moveType: { in: ["out_invoice", "out_receipt", "out_refund"] },
        OR: [{ invoiceDate: rango }, { id: { in: ademas.odoo ?? [] } }],
      },
      select: {
        id: true,
        numero: true,
        moveType: true,
        state: true,
        paymentState: true,
        invoiceDate: true,
        montoNeto: true,
        montoTotal: true,
        montoResidual: true,
        moneda: true,
        cuentaId: true,
        odooPartnerId: true,
        odooPartnerNombre: true,
      },
    }),
    prisma.facturaMercury.findMany({
      where: { estadoEspejo: "VIGENTE", estado: { not: "Cancelled" }, OR: [{ invoiceDate: rango }, { id: { in: ademas.mercury ?? [] } }] },
      select: { id: true, numero: true, invoiceDate: true, monto: true, moneda: true, estado: true, mercuryCustomerId: true, clienteNombre: true },
    }),
    prisma.clienteMercury.findMany({ where: { cuentaId: { not: null } }, select: { mercuryCustomerId: true, cuentaId: true } }),
    ctxDado ?? cargarContextoDeLasClases(),
  ]);
  const confirmadas = await leerConfirmadas(
    odoo.map((f) => f.id),
    mercury.map((f) => f.id),
  );
  const cuentaDeCliente = new Map(clientes.map((c) => [c.mercuryCustomerId, c.cuentaId]));
  const out: DocumentoClasificado[] = [];

  for (const f of odoo) {
    const esNota = f.moveType === "out_refund";
    const signo = esNota ? -1 : 1;
    const montos = { paymentState: f.paymentState, montoTotal: Number(f.montoTotal), montoNeto: Number(f.montoNeto), montoResidual: Number(f.montoResidual) };
    const porCobrar = estaPorCobrar(f) ? netoPorCobrar(montos) : 0;
    const pagado = esNota ? 0 : f.paymentState === "paid" || f.paymentState === "in_payment" ? montos.montoNeto : f.paymentState === "partial" ? round2(montos.montoNeto - porCobrar) : 0;
    const fechaISO = dia(f.invoiceDate);
    const neto = signo * montos.montoNeto;
    const datos = {
      fuente: "ODOO",
      numero: f.numero,
      periodo: fechaISO.slice(0, 7),
      moneda: f.moneda,
      monto: neto,
      cuentaId: f.cuentaId,
      nombreDelCliente: f.odooPartnerNombre,
      clienteClave: claveDelCliente("ODOO", f.odooPartnerId),
    } as const;
    out.push({
      fuente: "ODOO",
      id: f.id,
      numero: f.numero,
      cliente: f.odooPartnerNombre,
      cuentaId: f.cuentaId,
      esNota,
      fechaISO,
      moneda: f.moneda,
      neto,
      total: signo * montos.montoTotal,
      porCobrar,
      pagado,
      sinConciliar: f.paymentState === "in_payment",
      clasificacion: clasificarFactura(datos, ctx, confirmadas.get(`ODOO:${f.id}`) ?? null),
      deNexus: clasificarFactura(datos, ctx),
    });
  }

  for (const f of mercury) {
    const monto = Number(f.monto);
    const fechaISO = dia(f.invoiceDate);
    const cuentaId = cuentaDeCliente.get(f.mercuryCustomerId) ?? null;
    const datos = {
      fuente: "MERCURY",
      numero: f.numero,
      periodo: fechaISO.slice(0, 7),
      moneda: f.moneda,
      monto,
      cuentaId,
      nombreDelCliente: f.clienteNombre,
      clienteClave: claveDelCliente("MERCURY", f.mercuryCustomerId),
    } as const;
    out.push({
      fuente: "MERCURY",
      id: f.id,
      numero: f.numero,
      cliente: f.clienteNombre,
      cuentaId,
      esNota: false,
      fechaISO,
      moneda: f.moneda,
      neto: monto,
      total: monto,
      porCobrar: f.estado === "Unpaid" || f.estado === "Processing" ? monto : 0,
      pagado: f.estado === "Paid" ? monto : 0,
      sinConciliar: false,
      clasificacion: clasificarFactura(datos, ctx, confirmadas.get(`MERCURY:${f.id}`) ?? null),
      deNexus: clasificarFactura(datos, ctx),
    });
  }
  return out;
}

export interface FacturasPorConfirmar {
  pendientes: FacturaPorConfirmar[];
  /** Las que confirmó una persona en los últimos 30 días: para corregir un clic equivocado. */
  confirmadas: FacturaPorConfirmar[];
}

const DIAS_DE_LAS_CONFIRMADAS = 30;

/**
 * Las facturas que Nexus no pudo clasificar solo, y las que una persona confirmó hace poco: las del año, y de enero a
 * marzo también las del año que se cierra (`desdeQueAnioLaLista`).
 */
export async function cargarFacturasPorConfirmar(hoyISO: string, ahora: Date): Promise<FacturasPorConfirmar> {
  const desde = desdeQueAnioLaLista(hoyISO);
  // Desde el primer año de las facturas: de los años de antes del que mira la lista, solo entran las que frenan el
  // interruptor (y las confirmadas que cuentan dos veces), así el aviso del interruptor nunca nombra una que no se ve.
  const desdeLeer = Math.min(desde, PRIMER_ANIO_DE_LAS_FACTURAS);
  const docs = await leerDocumentosDeVenta(new Date(`${desdeLeer}-01-01T00:00:00Z`), new Date(`${Number(hoyISO.slice(0, 4)) + 1}-01-01T00:00:00Z`));
  const delAnioDeLaLista = (d: DocumentoClasificado) => Number(d.fechaISO.slice(0, 4)) >= desde;
  const desdeConfirmadas = +ahora - DIAS_DE_LAS_CONFIRMADAS * 86_400_000;
  const fila = (d: DocumentoClasificado): FacturaPorConfirmar => ({
    fuente: d.fuente,
    id: d.id,
    numero: d.numero,
    cliente: d.cliente,
    esNota: d.esNota,
    fechaISO: d.fechaISO,
    moneda: d.moneda,
    neto: d.neto,
    // Lo que decidía Nexus: en una ya confirmada, el porqué original (quién la confirmó lo dice `confirmada`).
    porque: d.deNexus.porque,
    motivo: d.deNexus.motivoPorConfirmar,
    propuesta: d.deNexus.propuesta,
    confirmada: d.clasificacion.confirmada,
  });
  const orden = (a: FacturaPorConfirmar, b: FacturaPorConfirmar) => a.fechaISO.localeCompare(b.fechaISO) || a.numero.localeCompare(b.numero);
  // Una persona la confirmó como venta y Nexus decía que está en una comisión o un ingreso variable: cuenta dos veces
  // (INV67 la tiene en rojo). Se lista siempre, sin importar cuándo se confirmó, para que un clic la corrija.
  const cuentaDosVeces = (d: DocumentoClasificado) =>
    (d.deNexus.motivoPorConfirmar === "EN_UNA_COMISION" || d.deNexus.motivoPorConfirmar === "EN_INGRESO_VARIABLE") &&
    (d.clasificacion.clase === "SERVICIO" || d.clasificacion.clase === "LICENCIA");
  return {
    pendientes: docs
      .filter((d) => d.clasificacion.clase === "POR_CONFIRMAR" && (delAnioDeLaLista(d) || frenaLaFuente(d.deNexus.propuesta)))
      .map(fila)
      .sort(orden),
    confirmadas: docs
      .filter(
        (d) =>
          d.clasificacion.confirmada &&
          ((delAnioDeLaLista(d) && +new Date(d.clasificacion.confirmada.en) >= desdeConfirmadas) || cuentaDosVeces(d)),
      )
      .map(fila)
      .sort(orden),
  };
}

/** Cuántas facturas por confirmar frenan el interruptor de la fuente (`propuestasQueFrenan`). */
export async function cuantasFrenanLaFuente(hoyISO: string, ahora: Date) {
  return propuestasQueFrenan((await cargarFacturasPorConfirmar(hoyISO, ahora)).pendientes);
}

/** El clic: guarda la clase de una factura, con quién. Una fila nueva; nunca cambia ni borra las anteriores. */
export async function confirmarClaseDeFactura(
  p: { fuente: FuenteDeFactura; facturaId: string; clase: ClaseConfirmable },
  por: string,
): Promise<void> {
  if (!modeloDisponible(prisma.claseConfirmada)) throw new CobranzaError(SIN_SQL, 503);
  const existe =
    p.fuente === "ODOO"
      ? await prisma.facturaOdoo.findFirst({ where: { id: p.facturaId, estadoEspejo: "VIGENTE" }, select: { id: true } })
      : await prisma.facturaMercury.findFirst({ where: { id: p.facturaId, estadoEspejo: "VIGENTE" }, select: { id: true } });
  if (!existe) throw new CobranzaError("Esa factura ya no está en la copia.", 404);
  try {
    await prisma.claseConfirmada.create({
      data: {
        fuente: p.fuente,
        facturaOdooId: p.fuente === "ODOO" ? p.facturaId : null,
        facturaMercuryId: p.fuente === "MERCURY" ? p.facturaId : null,
        clase: p.clase,
        confirmadaPor: por,
      },
    });
  } catch (e) {
    if (esquemaDesactualizado(e)) throw new CobranzaError(SIN_SQL, 503);
    throw e;
  }
}
