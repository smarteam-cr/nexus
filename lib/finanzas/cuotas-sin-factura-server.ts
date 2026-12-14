/**
 * lib/finanzas/cuotas-sin-factura-server.ts — carga y escribe «Cobros sin factura» (lib/finanzas/cuotas-sin-factura.ts,
 * plan «Finanzas sin diferencias», paso 7, 2026-12-13). SERVER-ONLY.
 *
 * Las cuotas son las que cuentan hoy en lo facturado del año (`leerCuotasQueCuentan`, la misma lectura que el antes y
 * después), y de enero a marzo también las del año que se cierra (`desdeQueAnioLaLista`, como «Facturas por confirmar»).
 *
 * Más las PROGRAMADAS cuya factura ya existe (plan «Finanzas para 2027», tanda 1.2): programadas o por cobrar, sin número
 * ni emisión, de los meses que se miran hasta el que viene. Entran solo si `armarCuotasSinFactura` les encuentra factura.
 *
 * Las escrituras:
 *  · `amarrarCuota`: escribe el número por el chokepoint de siempre (`cambiarEstadoCobroTx`, con la cuota bloqueada),
 *    con su bitácora y el 409 si el número está en otra cuenta o si la cuota cambió de número desde que se abrió la lista. Una cuota cobrada sin fecha de emisión recibe la de la factura, como al ordenar «Lo
 *    que no cuadra» (lib/cobranza/libro/ordenar-server.ts). Solo facturas de la copia y de la misma cuenta.
 *  · `marcarSinFactura` / `quitarMarcaSinFactura`: una fila en `CuotaSinFactura` (append-only) y una línea en la
 *    bitácora de la cuota, en la misma transacción.
 *  · `descartarPropuesta`: «No es esta factura» de una programada, una fila en `RevisionDeFinanzas` (tipo CUOTA_Y_FACTURA).
 * ⛔ No escribe en Odoo ni en Mercury. ⛔ No cambia el estado, el monto ni las fechas de cobro de ninguna cuota.
 */
import "server-only";
import { prisma } from "@/lib/db/prisma";
import { esquemaDesactualizado, modeloDisponible } from "@/lib/db/esquema";
import { CobranzaError, cambiarEstadoCobroTx } from "@/lib/cobranza/mutations";
import { normalizarNumeroFactura } from "@/lib/cobranza/numero-factura";
import { desdeQueAnioLaLista, normalizarNumero } from "./clase-de-factura";
import { leerDocumentosDeVenta } from "./clase-de-factura-server";
import { leerCuotasQueCuentan, numerosEnLasCopias, type CuotaQueCuenta } from "./antes-y-despues-server";
import {
  armarCuotasSinFactura,
  claveDeCuotaYFactura,
  type CuotaQueRevisar,
  type FacturaDeLaCopia,
  type ListaDeCuotasSinFactura,
  type MarcaSinFactura,
} from "./cuotas-sin-factura";

const SIN_SQL = "Falta aplicar el SQL de las listas del cambio (2026-12-13-listas-del-cambio.sql).";
const SIN_SQL_DOBLES = "Falta aplicar el SQL de «Cuenta dos veces» (2026-12-14-cuenta-dos-veces-y-pagos-a-hubspot.sql).";

/** Las facturas que una persona dijo que no son de esa cuota. Sin la tabla, ninguna. */
async function leerDescartadas(): Promise<Set<string>> {
  if (!modeloDisponible(prisma.revisionDeFinanzas)) return new Set();
  try {
    const filas = await prisma.revisionDeFinanzas.findMany({ where: { tipo: "CUOTA_Y_FACTURA", decision: "SON_DISTINTAS" }, select: { clave: true } });
    return new Set(filas.map((f) => f.clave));
  } catch (e) {
    if (!esquemaDesactualizado(e)) throw e;
    return new Set();
  }
}

/** El mes siguiente a `hoyISO`, `YYYY-MM`. */
const mesQueViene = (hoyISO: string) => {
  const [a, m] = [Number(hoyISO.slice(0, 4)), Number(hoyISO.slice(5, 7))];
  return m === 12 ? `${a + 1}-01` : `${a}-${String(m + 1).padStart(2, "0")}`;
};

/** Las marcas de cada cuota, en orden. Sin la tabla (el SQL sin aplicar), ninguna. */
async function leerMarcas(cobroIds: string[]): Promise<Map<string, MarcaSinFactura[]>> {
  const out = new Map<string, MarcaSinFactura[]>();
  if (!cobroIds.length || !modeloDisponible(prisma.cuotaSinFactura)) return out;
  try {
    const filas = await prisma.cuotaSinFactura.findMany({
      where: { cobroId: { in: cobroIds } },
      orderBy: [{ decididaEn: "asc" }, { id: "asc" }],
      select: { cobroId: true, decision: true, decididaPor: true, decididaEn: true, nota: true },
    });
    for (const f of filas) {
      const m: MarcaSinFactura = { decision: f.decision as MarcaSinFactura["decision"], por: f.decididaPor, en: f.decididaEn.toISOString(), nota: f.nota };
      out.set(f.cobroId, [...(out.get(f.cobroId) ?? []), m]);
    }
  } catch (e) {
    if (!esquemaDesactualizado(e)) throw e;
    console.warn("[cuotas-sin-factura] falta la tabla CuotaSinFactura: la lista sale sin marcas");
  }
  return out;
}

/** La lista de hoy. */
export async function cargarCuotasSinFactura(hoyISO: string): Promise<ListaDeCuotasSinFactura> {
  const anio = Number(hoyISO.slice(0, 4));
  const desde = desdeQueAnioLaLista(hoyISO);
  const anios = Array.from({ length: anio - desde + 1 }, (_, i) => desde + i);
  const [porAnio, enLasCopias, documentos, anotadas, programadas, descartadas] = await Promise.all([
    Promise.all(anios.map((a) => leerCuotasQueCuentan(a, hoyISO, false))),
    numerosEnLasCopias(),
    // Las facturas que se pueden proponer: desde el año antes del primero que se mira (una cuota de enero puede ser de
    // una factura de diciembre).
    leerDocumentosDeVenta(new Date(`${desde - 1}-01-01T00:00:00Z`), new Date(`${anio + 1}-01-01T00:00:00Z`)),
    prisma.cobro.findMany({ where: { numeroFactura: { not: null } }, select: { numeroFactura: true } }),
    // Las programadas o por cobrar sin número ni emisión, hasta el mes que viene: las que todavía no cuentan.
    prisma.cobro.findMany({
      where: {
        estado: { in: ["PROGRAMADO", "POR_COBRAR"] },
        fechaEmision: null,
        OR: [{ numeroFactura: null }, { numeroFactura: "" }],
        periodo: { gte: `${desde}-01`, lte: mesQueViene(hoyISO) },
      },
      select: {
        id: true,
        cuentaId: true,
        periodo: true,
        monto: true,
        moneda: true,
        cuenta: { select: { client: { select: { name: true } } } },
      },
    }),
    leerDescartadas(),
  ]);
  const vistas = new Set<string>();
  const sinFactura: CuotaQueCuenta[] = [];
  for (const c of porAnio.flat()) {
    if (vistas.has(c.cobroId)) continue;
    vistas.add(c.cobroId);
    if (c.numeroFactura && enLasCopias.has(normalizarNumero(c.numeroFactura))) continue;
    sinFactura.push(c);
  }
  const deLasProgramadas: CuotaQueRevisar[] = programadas
    .filter((c) => !vistas.has(c.id))
    .map((c) => ({
      cobroId: c.id,
      cuentaId: c.cuentaId,
      cuenta: c.cuenta.client.name,
      periodo: c.periodo,
      cobrada: false,
      montoEnSuMoneda: Number(c.monto),
      moneda: c.moneda,
      // Sin fechas: la factura probable se busca alrededor del 15 de su mes (`fechaDeReferencia`).
      fechaEmisionISO: null,
      fechaCobroISO: null,
      numeroFactura: null,
      programada: true,
    }));
  const facturas: FacturaDeLaCopia[] = documentos.map((d) => ({
    fuente: d.fuente,
    id: d.id,
    numero: d.numero,
    cliente: d.cliente,
    cuentaId: d.cuentaId,
    esNota: d.esNota,
    fechaISO: d.fechaISO,
    moneda: d.moneda,
    neto: d.neto,
    total: d.total,
  }));
  return armarCuotasSinFactura({
    cuotas: [...sinFactura, ...deLasProgramadas],
    facturas,
    anotados: new Set(anotadas.map((c) => normalizarNumero(c.numeroFactura))),
    marcas: await leerMarcas(sinFactura.map((c) => c.cobroId)),
    descartadas,
  });
}

/** La factura de la copia con ese número (sin importar cómo se escribió), o null. */
async function facturaDeLaCopia(numero: string): Promise<{ numero: string; fechaISO: string; cuentaId: string | null; esNota: boolean } | null> {
  const n = normalizarNumero(numero);
  const anio = /\/(\d{4})\//.exec(n)?.[1];
  // Un número de Odoo dice su año: se busca en ese y el siguiente. Uno de Mercury, en los dos últimos años.
  const desde = new Date(`${anio ? Number(anio) - 1 : new Date().getUTCFullYear() - 2}-01-01T00:00:00Z`);
  const hasta = new Date(`${anio ? Number(anio) + 2 : new Date().getUTCFullYear() + 1}-01-01T00:00:00Z`);
  const documentos = await leerDocumentosDeVenta(desde, hasta);
  const d = documentos.find((x) => normalizarNumero(x.numero) === n);
  return d ? { numero: d.numero, fechaISO: d.fechaISO, cuentaId: d.cuentaId, esNota: d.esNota } : null;
}

/**
 * Amarra una cuota a una factura de la copia: le escribe el número (y, si es una cobrada sin emisión, la fecha de la
 * factura) por el chokepoint, con su bitácora.
 */
export async function amarrarCuota(cobroId: string, numero: string, numeroVisto: string | null, actor: string): Promise<{ numero: string }> {
  const factura = await facturaDeLaCopia(numero);
  if (!factura) throw new CobranzaError(`La factura ${numero} no está en la copia de Odoo ni en la de Mercury.`, 404);
  if (factura.esNota) throw new CobranzaError("Una nota de crédito no es la factura de una cuota.", 400);
  if (!factura.cuentaId) {
    throw new CobranzaError(`La factura ${factura.numero} no tiene cuenta en Nexus: empareja primero su cliente en Cobranza.`, 409);
  }
  // Leer, comparar y escribir con la cuota bloqueada: dos clics a la vez no se pisan sin 409.
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Cobro" WHERE id = ${cobroId} FOR UPDATE`;
    const cobro = await tx.cobro.findUnique({ where: { id: cobroId }, select: { id: true, cuentaId: true, fechaEmision: true, numeroFactura: true } });
    if (!cobro) throw new CobranzaError("La cuota no existe.", 404);
    if (factura.cuentaId !== cobro.cuentaId) {
      throw new CobranzaError(`La factura ${factura.numero} es de otra cuenta en Nexus: una cuota se amarra a una factura de su cuenta.`, 409);
    }
    const yaLaTiene = normalizarNumeroFactura(cobro.numeroFactura) === normalizarNumeroFactura(factura.numero);
    // Lo visto: si alguien le anotó o le cambió el número a la cuota después de abrir la lista, no se pisa.
    if (!yaLaTiene && normalizarNumeroFactura(cobro.numeroFactura) !== normalizarNumeroFactura(numeroVisto)) {
      throw new CobranzaError("La cuota cambió desde que abriste la lista (ya tiene otro número): vuelve a abrir la página.", 409);
    }
    if (!yaLaTiene) {
      await cambiarEstadoCobroTx(
        tx,
        cobroId,
        { numeroFactura: factura.numero, ...(cobro.fechaEmision ? {} : { fechaEmision: factura.fechaISO }) },
        actor,
      );
    }
    return { numero: factura.numero };
  });
}

/**
 * «No es esta factura» (una programada): la factura que propuso Nexus no es la de esa cuota y no se le vuelve a proponer.
 * Una fila en `RevisionDeFinanzas`; la cuota no cambia.
 */
export async function descartarPropuesta(cobroId: string, numero: string, actor: string): Promise<void> {
  if (!modeloDisponible(prisma.revisionDeFinanzas)) throw new CobranzaError(SIN_SQL_DOBLES, 503);
  const cobro = await prisma.cobro.findUnique({ where: { id: cobroId }, select: { id: true } });
  if (!cobro) throw new CobranzaError("La cuota no existe.", 404);
  try {
    await prisma.revisionDeFinanzas.create({
      data: { tipo: "CUOTA_Y_FACTURA", clave: claveDeCuotaYFactura(cobroId, numero), decision: "SON_DISTINTAS", decididoPor: actor },
    });
  } catch (e) {
    if (esquemaDesactualizado(e)) throw new CobranzaError(SIN_SQL_DOBLES, 503);
    throw e;
  }
}

/** «No tiene factura»: la marca, firmada, con su línea en la bitácora de la cuota. */
export async function marcarSinFactura(cobroId: string, nota: string | null, actor: string): Promise<void> {
  await escribirMarca(cobroId, "NO_TIENE_FACTURA", nota, actor);
}

/** Quitar «no tiene factura» (una persona se equivocó): otra fila, la anterior queda. */
export async function quitarMarcaSinFactura(cobroId: string, actor: string): Promise<void> {
  await escribirMarca(cobroId, "QUITADA", null, actor);
}

async function escribirMarca(cobroId: string, decision: MarcaSinFactura["decision"], nota: string | null, actor: string): Promise<void> {
  if (!modeloDisponible(prisma.cuotaSinFactura)) throw new CobranzaError(SIN_SQL, 503);
  const cobro = await prisma.cobro.findUnique({
    where: { id: cobroId },
    select: { id: true, cuentaId: true, estado: true, fechaEmision: true, numeroFactura: true },
  });
  if (!cobro) throw new CobranzaError("La cuota no existe.", 404);
  // Solo se marca una cuota que cuenta como facturada (cobrada, emitida o con número). Además, esas son las que frenan
  // la papelera: la marca nunca se pierde con un servicio que se va a la papelera mientras vale.
  if (decision === "NO_TIENE_FACTURA" && cobro.estado !== "COBRADO" && !cobro.fechaEmision && !cobro.numeroFactura) {
    throw new CobranzaError("Esa cuota todavía no cuenta como facturada: no hace falta marcarla.", 409);
  }
  const ultima = (await leerMarcas([cobroId])).get(cobroId)?.at(-1);
  const marcada = ultima?.decision === "NO_TIENE_FACTURA";
  if (decision === "NO_TIENE_FACTURA" && marcada) throw new CobranzaError("Esa cuota ya está marcada «no tiene factura».", 409);
  if (decision === "QUITADA" && !marcada) throw new CobranzaError("Esa cuota no está marcada «no tiene factura».", 409);
  const contenido =
    decision === "NO_TIENE_FACTURA"
      ? `${actor} marcó que esta cuota no tiene factura (Finanzas › Pendientes › Cobros sin factura).${nota ? `\nNota: ${nota}` : ""}`
      : `${actor} quitó la marca «no tiene factura»${ultima ? ` (la había puesto ${ultima.por})` : ""}.`;
  try {
    await prisma.$transaction([
      prisma.cuotaSinFactura.create({ data: { cobroId, decision, nota, decididaPor: actor } }),
      prisma.bitacoraCobro.create({ data: { cuentaId: cobro.cuentaId, cobroId, tipo: "NOTA", contenido, usuarioEmail: actor } }),
    ]);
  } catch (e) {
    if (esquemaDesactualizado(e)) throw new CobranzaError(SIN_SQL, 503);
    throw e;
  }
}
