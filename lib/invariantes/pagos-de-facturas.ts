/**
 * lib/invariantes/pagos-de-facturas.ts — el invariante de las copias de los pagos de las facturas (2026-12-13, plan
 * «Finanzas sin diferencias», paso 2).
 */
import { cumple, viola, type Invariante } from "./contrato";
import { CLAVE_PAGOS_DE_MERCURY, CLAVE_PAGOS_DE_ODOO } from "@/lib/cobranza/pagos-de-facturas-copia";
import { ultimaCopiaBuenaDePagos } from "@/lib/cobranza/pagos-de-facturas";

/** Cuánto puede quedarse atrás la copia de los pagos de la última copia buena de sus facturas. Las dos corren juntas. */
export const HORAS_DE_ATRASO_DE_LOS_PAGOS = 3;

const cuando = (d: Date) => `${d.toISOString().slice(0, 16).replace("T", " ")} UTC`;

/**
 * INV66 · Las copias de los pagos de las facturas (Odoo y Mercury) no se quedan atrás de las copias de sus facturas.
 *
 * Los pagos se copian al final de cada copia buena de las facturas (lib/cobranza/pagos-de-facturas-copia.ts) y nunca
 * la tumban, a propósito: el cobro de lo pagado depende de las facturas. El costo es que pueden fallar callados, y el
 * freno de los deshechos en masa los deja fallando hasta que alguien mire. Este invariante es lo que los hace hablar.
 * Sin ninguna corrida de los pagos en esta base (antes del deploy, la local) cumple; sin copia buena de las facturas,
 * también (a la de Odoo la vigila INV31).
 */
export const INV66: Invariante = {
  id: "66",
  nombre: "las copias de los pagos de las facturas no se quedan atrás de las copias de las facturas",
  async correr(db) {
    const [odoo, mercury, pagosOdoo, pagosMercury] = await Promise.all([
      db.syncOdooCorrida.findFirst({ where: { ok: true }, orderBy: { iniciadaEn: "desc" }, select: { iniciadaEn: true } }),
      db.syncMercuryCorrida.findFirst({ where: { ok: true }, orderBy: { iniciadaEn: "desc" }, select: { iniciadaEn: true } }),
      db.cronJobState.findUnique({ where: { id: CLAVE_PAGOS_DE_ODOO }, select: { lastResult: true } }),
      db.cronJobState.findUnique({ where: { id: CLAVE_PAGOS_DE_MERCURY }, select: { lastResult: true } }),
    ]);
    const malos: string[] = [];
    const buenos: string[] = [];
    for (const [nombre, clave, facturas, pagos] of [
      ["Odoo", CLAVE_PAGOS_DE_ODOO, odoo, pagosOdoo],
      ["Mercury", CLAVE_PAGOS_DE_MERCURY, mercury, pagosMercury],
    ] as const) {
      if (!pagos || !facturas) continue;
      const ultimaBuena = ultimaCopiaBuenaDePagos(pagos.lastResult);
      const remedio = `el error está en CronJobState «${clave}» (lastResult.error)`;
      if (!ultimaBuena) {
        malos.push(`la copia de los pagos de ${nombre} corrió y nunca terminó bien (${remedio})`);
      } else if (facturas.iniciadaEn.getTime() - ultimaBuena.getTime() > HORAS_DE_ATRASO_DE_LOS_PAGOS * 3_600_000) {
        malos.push(
          `la última copia buena de los pagos de ${nombre} es del ${cuando(ultimaBuena)} y la de sus facturas, del ` +
            `${cuando(facturas.iniciadaEn)} (${remedio})`,
        );
      } else {
        buenos.push(nombre);
      }
    }
    if (malos.length) {
      return viola(
        `✗ INV66 VIOLADO: ${malos.join("; ")}.\n    Remedio: si el error empieza con «Freno:», los pagos retenidos están en ` +
          "Finanzas › Pendientes › «Pagos retenidos»: mirar en Odoo o Mercury si de verdad se desconciliaron y elegir ahí " +
          "«Deshacer estos pagos» o «Dejarlos vigentes» (mientras tanto siguen vigentes y lo demás se copia). Si no, el " +
          "error de la corrida dice qué falló.",
      );
    }
    return cumple(
      buenos.length
        ? `✓ INV66: la copia de los pagos de ${buenos.join(" y ")} está al día con la de sus facturas.`
        : "✓ INV66: las copias de los pagos no corrieron nunca en esta base: no hay de qué avisar.",
    );
  },
};
