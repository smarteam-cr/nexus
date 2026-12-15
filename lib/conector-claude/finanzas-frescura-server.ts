/**
 * lib/conector-claude/finanzas-frescura-server.ts — de qué fecha son los datos de una respuesta de Finanzas (2026-12-15).
 * SERVER-ONLY. `definirDeFinanzas` lo suma a toda lectura (`datosAl`): Claude siempre puede decir «según la copia de
 * Odoo de hoy a las 6», y nadie confunde un número viejo con uno de hoy.
 *
 * Las copias son las mismas que muestran las pantallas: la última corrida BUENA de Odoo y de Mercury, y la última
 * copia de las ventas ganadas de HubSpot. Las cuotas de Cobranza y los costos son de Nexus: están al día siempre.
 */
import "server-only";
import { prisma } from "@/lib/db/prisma";
import { crDateParts } from "@/lib/jobs/time";

const cuando = (d: Date | null | undefined): string => {
  if (!d) return "nunca";
  const p = crDateParts(d);
  return `${p.dateKey} a las ${p.hour} h`;
};

/** Una línea: hoy, y de cuándo es la última copia de Odoo, de Mercury y de las ventas de HubSpot (hora de Costa Rica). */
export async function frescuraDeFinanzas(ahora: Date): Promise<string> {
  const hoy = crDateParts(ahora).dateKey;
  try {
    const [odoo, mercury, ventas] = await Promise.all([
      prisma.syncOdooCorrida.findFirst({ where: { ok: true }, orderBy: { iniciadaEn: "desc" }, select: { iniciadaEn: true } }),
      prisma.syncMercuryCorrida.findFirst({ where: { ok: true }, orderBy: { iniciadaEn: "desc" }, select: { iniciadaEn: true } }),
      prisma.ventaGanada.aggregate({ _max: { sincronizadoEn: true } }),
    ]);
    return `Hoy es ${hoy} (Costa Rica). Cuotas, costos y saldos cargados: los de Nexus a esta hora. Última copia buena de Odoo: ${cuando(odoo?.iniciadaEn)}; de Mercury: ${cuando(mercury?.iniciadaEn)}; de las ventas ganadas de HubSpot: ${cuando(ventas._max.sincronizadoEn)}.`;
  } catch {
    return `Hoy es ${hoy} (Costa Rica). No se pudo leer de cuándo son las copias de Odoo, Mercury y HubSpot.`;
  }
}
