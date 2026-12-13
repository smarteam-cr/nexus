/**
 * lib/cobranza/pagos-retenidos-server.ts — «Pagos retenidos» en Finanzas › Pendientes (plan «Finanzas sin diferencias»,
 * paso 7, decidido el 13 dic con el principio de Elías). SERVER-ONLY.
 *
 * Cuando el freno de la copia de los pagos retiene un lote (muchos pagos dejaron de venir de golpe), esos pagos quedan
 * vigentes, marcados con `retenidoEn`, e INV66 avisa. Dirección (Alex, Super Admin) los ve acá agrupados por lote
 * (la fuente y la hora en que se retuvieron) y decide cada lote con un clic:
 *  · «Deshacer estos pagos»: el contador los desconcilió de verdad. Quedan DESHECHO.
 *  · «Dejarlos vigentes»: fue una lectura mala. Quedan vigentes con `mantenerVigente`, y la copia no los deshace mientras
 *    su factura no traiga ningún pago; cuando la fuente los vuelve a dar, la marca se apaga sola. Si fue un error, el lote
 *    se deshace después desde lo decidido («Deshacerlos»).
 * Cada decisión es una fila de `DecisionDePagoRetenido` (append-only): deshacer después un «dejarlos vigentes» no borra
 * quién los había dejado vigentes. Un lote que todavía tiene pagos mantenidos se sigue listando pasados los 30 días.
 * ⚠ El clic manda los ids que se vieron: si la lista cambió entre que se abrió y el clic (la copia corrió, otra persona
 * decidió), responde 409 y no toca nada.
 * ⛔ No escribe en Odoo ni en Mercury.
 */
import "server-only";
import { prisma } from "@/lib/db/prisma";
import { esquemaDesactualizado, modeloDisponible } from "@/lib/db/esquema";
import { CobranzaError } from "@/lib/cobranza/mutations";
import type { DecisionDelFreno, DecisionReciente, PagoRetenido, PagosRetenidos } from "./pagos-retenidos";

export type { DecisionDelFreno, PagoRetenido, PagosRetenidos } from "./pagos-retenidos";

const SIN_SQL = "Falta aplicar el SQL de las listas del cambio (2026-12-13-listas-del-cambio.sql).";
const DONDE_ESTA_RETENIDO = { retenidoEn: { not: null }, estadoEspejo: "VIGENTE", mantenerVigente: false } as const;
const DONDE_SIGUE_MANTENIDO = { estadoEspejo: "VIGENTE", mantenerVigente: true } as const;
const DIAS_DE_LO_DECIDIDO = 30;
const FACTURA = {
  facturaOdoo: { select: { numero: true, odooPartnerNombre: true } },
  facturaMercury: { select: { numero: true, clienteNombre: true } },
} as const;

/**
 * Los pagos retenidos hoy, y lo decidido: los lotes de los últimos 30 días, y los más viejos dejados vigentes que todavía
 * tienen pagos mantenidos por esa decisión (enteros, con todos sus pagos). Sin el SQL, nada.
 */
export async function cargarPagosRetenidos(ahora: Date = new Date()): Promise<PagosRetenidos> {
  if (!modeloDisponible(prisma.pagoDeFactura) || !modeloDisponible(prisma.decisionDePagoRetenido)) return { pagos: [], decididos: [] };
  const desde = new Date(ahora.getTime() - DIAS_DE_LO_DECIDIDO * 86_400_000);
  try {
    const [retenidos, viejos] = await Promise.all([
      prisma.pagoDeFactura.findMany({
        where: DONDE_ESTA_RETENIDO,
        select: { id: true, fuente: true, fecha: true, monto: true, moneda: true, retenidoEn: true, ...FACTURA },
        orderBy: [{ retenidoEn: "asc" }, { fecha: "asc" }, { id: "asc" }],
      }),
      // Los lotes viejos dejados vigentes con algún pago todavía mantenido: se traen enteros en la consulta de abajo.
      prisma.decisionDePagoRetenido.findMany({
        where: { decision: "DEJAR_VIGENTE", decididaEn: { lt: desde }, pago: DONDE_SIGUE_MANTENIDO },
        select: { decididaEn: true, decididaPor: true },
        distinct: ["decididaEn", "decididaPor"],
      }),
    ]);
    const decisiones = await prisma.decisionDePagoRetenido.findMany({
      where: {
        OR: [
          { decididaEn: { gte: desde } },
          ...viejos.map((v) => ({ decision: "DEJAR_VIGENTE", decididaEn: v.decididaEn, decididaPor: v.decididaPor })),
        ],
      },
      select: {
        pagoId: true,
        decision: true,
        decididaPor: true,
        decididaEn: true,
        pago: { select: { estadoEspejo: true, mantenerVigente: true, ...FACTURA } },
      },
      orderBy: [{ decididaEn: "desc" }, { id: "asc" }],
    });
    // La última decisión de cada pago: solo esa puede ofrecer «Deshacerlos».
    const ultimaDe = new Map<string, number>();
    for (const d of decisiones) ultimaDe.set(d.pagoId, Math.max(ultimaDe.get(d.pagoId) ?? 0, d.decididaEn.getTime()));
    const lotes = new Map<string, DecisionReciente>();
    for (const d of decisiones) {
      const clave = `${d.decididaEn.toISOString()}|${d.decididaPor}|${d.decision}`;
      const lote = lotes.get(clave) ?? {
        decision: d.decision as DecisionDelFreno,
        por: d.decididaPor,
        en: d.decididaEn.toISOString(),
        pagos: 0,
        facturas: [],
        siguenVigentes: [],
      };
      lote.pagos++;
      const numero = d.pago.facturaOdoo?.numero ?? d.pago.facturaMercury?.numero ?? "";
      if (numero && !lote.facturas.includes(numero)) lote.facturas.push(numero);
      const sigue = d.pago.mantenerVigente && d.pago.estadoEspejo === "VIGENTE";
      if (d.decision === "DEJAR_VIGENTE" && sigue && ultimaDe.get(d.pagoId) === d.decididaEn.getTime()) lote.siguenVigentes.push(d.pagoId);
      lotes.set(clave, lote);
    }
    // Un lote viejo cuyos pagos ya no mantiene esa decisión (los volvió a decidir otro lote) no se lista.
    const decididos = [...lotes.values()].filter((l) => l.siguenVigentes.length > 0 || new Date(l.en) >= desde);
    return {
      pagos: retenidos.map((p) => ({
        id: p.id,
        fuente: p.fuente as PagoRetenido["fuente"],
        numero: p.facturaOdoo?.numero ?? p.facturaMercury?.numero ?? "",
        cliente: p.facturaOdoo?.odooPartnerNombre ?? p.facturaMercury?.clienteNombre ?? "",
        fecha: p.fecha.toISOString().slice(0, 10),
        monto: Number(p.monto),
        moneda: p.moneda,
        retenidoEn: p.retenidoEn!.toISOString(),
      })),
      decididos,
    };
  } catch (e) {
    if (!esquemaDesactualizado(e)) throw e;
    console.warn("[pagos-retenidos] falta el SQL del freno (columnas de PagoDeFactura o DecisionDePagoRetenido): la lista sale vacía");
    return { pagos: [], decididos: [] };
  }
}

/**
 * El clic de una persona, para el lote que vio. Todos los ids tienen que seguir retenidos; si no, 409 y nada cambia. Una
 * sola transacción: el pago y su fila de decisión.
 */
export async function decidirPagosRetenidos(ids: readonly string[], decision: DecisionDelFreno, actor: string, ahora: Date = new Date()): Promise<{ pagos: number }> {
  const unicos = [...new Set(ids)];
  if (!unicos.length) throw new CobranzaError("No llegó ningún pago.", 400);
  if (!modeloDisponible(prisma.decisionDePagoRetenido)) throw new CobranzaError(SIN_SQL, 503);
  try {
    return await prisma.$transaction(async (tx) => {
      const siguen = await tx.pagoDeFactura.count({ where: { id: { in: unicos }, ...DONDE_ESTA_RETENIDO } });
      if (siguen !== unicos.length) {
        throw new CobranzaError("La lista de pagos retenidos cambió desde que la abriste: vuelve a abrir la página.", 409);
      }
      const data =
        decision === "DESHACER"
          ? { retenidoEn: null, estadoEspejo: "DESHECHO", deshechoEn: ahora }
          : { retenidoEn: null, mantenerVigente: true };
      const { count } = await tx.pagoDeFactura.updateMany({ where: { id: { in: unicos }, ...DONDE_ESTA_RETENIDO }, data });
      if (count !== unicos.length) throw new CobranzaError("La lista de pagos retenidos cambió mientras se guardaba: vuelve a abrir la página.", 409);
      await tx.decisionDePagoRetenido.createMany({ data: unicos.map((pagoId) => ({ pagoId, decision, decididaPor: actor, decididaEn: ahora })) });
      return { pagos: count };
    });
  } catch (e) {
    if (esquemaDesactualizado(e)) throw new CobranzaError(SIN_SQL, 503);
    throw e;
  }
}

/**
 * La salida de «Dejarlos vigentes» (2026-12-13, lo encontró la revisión): si dirección se equivocó y esos pagos de verdad
 * ya no están, quedan DESHECHO, con su fila de decisión (la de quien los dejó vigentes queda). Todos los ids tienen que
 * seguir mantenidos vigentes; si no, 409 y nada cambia.
 */
export async function deshacerLosQueSeDejaronVigentes(ids: readonly string[], actor: string, ahora: Date = new Date()): Promise<{ pagos: number }> {
  const unicos = [...new Set(ids)];
  if (!unicos.length) throw new CobranzaError("No llegó ningún pago.", 400);
  if (!modeloDisponible(prisma.decisionDePagoRetenido)) throw new CobranzaError(SIN_SQL, 503);
  try {
    return await prisma.$transaction(async (tx) => {
      const { count } = await tx.pagoDeFactura.updateMany({
        where: { id: { in: unicos }, ...DONDE_SIGUE_MANTENIDO },
        data: { estadoEspejo: "DESHECHO", deshechoEn: ahora, mantenerVigente: false, retenidoEn: null },
      });
      if (count !== unicos.length) throw new CobranzaError("Esos pagos cambiaron desde que abriste la página: vuelve a abrirla.", 409);
      await tx.decisionDePagoRetenido.createMany({ data: unicos.map((pagoId) => ({ pagoId, decision: "DESHACER", decididaPor: actor, decididaEn: ahora })) });
      return { pagos: count };
    });
  } catch (e) {
    if (esquemaDesactualizado(e)) throw new CobranzaError(SIN_SQL, 503);
    throw e;
  }
}
