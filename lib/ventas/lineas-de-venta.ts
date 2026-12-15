/**
 * lib/ventas/lineas-de-venta.ts — copia las líneas de cada venta ganada de HubSpot a `LineaDeVenta` (plan «Finanzas para
 * 2027», tanda 3.3, 2026-12-14). La llama la sincronización de ventas ganadas (`syncVentasGanadas`), con las ventas que
 * acaba de espejar. Solo LEE de HubSpot.
 *
 * Espejo: re-sincronizar actualiza la línea por su id de HubSpot, y una línea que ya no está en su trato se borra. Solo
 * se borra en los tratos cuyas asociaciones y líneas se leyeron enteras: un lote que falla no deja a nadie sin líneas.
 * Sin la tabla (falta el SQL de la tanda 3), no hace nada.
 */
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { esquemaDesactualizado, modeloDisponible } from "@/lib/db/esquema";
import { plazoEnMeses } from "@/lib/finanzas/recurrente-vendido";

/** Lo único que usa del cliente de HubSpot: una respuesta con `ok`, `status` y `json()` (la de node-fetch o la de fetch). */
interface ClienteDeHubspot {
  apiRequest(opts: { method: string; path: string; body?: unknown }): Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;
}

const PROPIEDADES = [
  "name",
  "description",
  "hs_sku",
  "quantity",
  "price",
  "amount",
  "hs_line_item_currency_code",
  "recurringbillingfrequency",
  "hs_recurring_billing_period",
  "hs_term_in_months",
];

export interface ResultadoDeLineas {
  copiadas: number;
  borradas: number;
  errores: string[];
}

const numero = (s: string | null | undefined) => {
  if (s === null || s === undefined || s.trim() === "") return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
};
const texto = (s: string | null | undefined) => (s ?? "").trim() || null;

/** La huella de lo que se guarda: si no cambió, la línea no se reescribe. */
const huella = (l: { nombre: string; descripcion: string | null; sku: string | null; cantidad: unknown; precio: unknown; monto: unknown; moneda: string | null; frecuencia: string | null; plazoMeses: number | null; ventaId: string }) =>
  JSON.stringify([l.ventaId, l.nombre, l.descripcion, l.sku, l.cantidad === null ? null : Number(l.cantidad), l.precio === null ? null : Number(l.precio), l.monto === null ? null : Number(l.monto), l.moneda, l.frecuencia, l.plazoMeses]);

/** `ventas`: id del trato en HubSpot → id de la venta en Nexus. */
export async function copiarLineasDeVentas(hs: ClienteDeHubspot, ventas: ReadonlyMap<string, string>, ahora: Date): Promise<ResultadoDeLineas> {
  const res: ResultadoDeLineas = { copiadas: 0, borradas: 0, errores: [] };
  if (!modeloDisponible(prisma.lineaDeVenta) || ventas.size === 0) return res;
  const tratos = [...ventas.keys()];

  // ── 1. Qué líneas tiene cada trato ──────────────────────────────────────────
  const lineasDe = new Map<string, string[]>();
  const leidos = new Set<string>();
  for (let i = 0; i < tratos.length; i += 100) {
    const lote = tratos.slice(i, i + 100);
    const r = await hs.apiRequest({ method: "POST", path: "/crm/v4/associations/deals/line_items/batch/read", body: { inputs: lote.map((id) => ({ id })) } });
    // 207 = algunos tratos sin líneas: igual trae las que hay.
    if (!r.ok) {
      res.errores.push(`líneas de venta, asociaciones lote ${i / 100 + 1}: HTTP ${r.status}`);
      continue;
    }
    const data = (await r.json()) as { results?: Array<{ from: { id: string }; to?: Array<{ toObjectId: string | number }> }> };
    for (const id of lote) leidos.add(id);
    for (const x of data.results ?? []) lineasDe.set(String(x.from.id), (x.to ?? []).map((t) => String(t.toObjectId)));
  }

  // ── 2. Las líneas ───────────────────────────────────────────────────────────
  const tratoDeLaLinea = new Map<string, string>();
  for (const [trato, ids] of lineasDe) for (const id of ids) tratoDeLaLinea.set(id, trato);
  const ids = [...tratoDeLaLinea.keys()];
  const leidas = new Map<string, Record<string, string | null>>();
  for (let i = 0; i < ids.length; i += 100) {
    const lote = ids.slice(i, i + 100);
    const r = await hs.apiRequest({ method: "POST", path: "/crm/v3/objects/line_items/batch/read", body: { properties: PROPIEDADES, inputs: lote.map((id) => ({ id })) } });
    if (!r.ok) {
      res.errores.push(`líneas de venta, lote ${i / 100 + 1}: HTTP ${r.status} — esas ventas quedan con las líneas de antes`);
      // Sin leer sus líneas, esos tratos no se tocan al borrar.
      for (const id of lote) leidos.delete(tratoDeLaLinea.get(id)!);
      continue;
    }
    const data = (await r.json()) as { results?: Array<{ id: string; properties: Record<string, string | null> }> };
    for (const x of data.results ?? []) leidas.set(String(x.id), x.properties);
  }

  // ── 3. Guardar lo que cambió y borrar lo que ya no está ─────────────────────
  try {
    const previas = await prisma.lineaDeVenta.findMany({
      where: { ventaId: { in: [...ventas.values()] } },
      select: { hubspotLineItemId: true, ventaId: true, nombre: true, descripcion: true, sku: true, cantidad: true, precio: true, monto: true, moneda: true, frecuencia: true, plazoMeses: true },
    });
    const porId = new Map(previas.map((p) => [p.hubspotLineItemId, p]));
    for (const [id, p] of leidas) {
      const ventaId = ventas.get(tratoDeLaLinea.get(id)!);
      if (!ventaId) continue;
      const datos = {
        ventaId,
        nombre: texto(p.name) ?? "Línea sin nombre",
        descripcion: texto(p.description),
        sku: texto(p.hs_sku),
        cantidad: numero(p.quantity),
        precio: numero(p.price),
        monto: numero(p.amount),
        moneda: texto(p.hs_line_item_currency_code),
        frecuencia: texto(p.recurringbillingfrequency),
        plazoMeses: plazoEnMeses(p.hs_recurring_billing_period, p.hs_term_in_months),
      };
      const antes = porId.get(id);
      if (antes && huella(antes) === huella(datos)) continue;
      const fila = {
        ...datos,
        cantidad: datos.cantidad === null ? null : new Prisma.Decimal(datos.cantidad),
        precio: datos.precio === null ? null : new Prisma.Decimal(datos.precio),
        monto: datos.monto === null ? null : new Prisma.Decimal(datos.monto),
        sincronizadoEn: ahora,
      };
      await prisma.lineaDeVenta.upsert({ where: { hubspotLineItemId: id }, create: { hubspotLineItemId: id, ...fila }, update: fila });
      res.copiadas++;
    }
    const ventasLeidas = [...leidos].map((t) => ventas.get(t)).filter((v): v is string => !!v);
    if (ventasLeidas.length) {
      const { count } = await prisma.lineaDeVenta.deleteMany({ where: { ventaId: { in: ventasLeidas }, hubspotLineItemId: { notIn: [...leidas.keys()] } } });
      res.borradas = count;
    }
  } catch (e) {
    if (esquemaDesactualizado(e)) return res;
    throw e;
  }
  return res;
}
