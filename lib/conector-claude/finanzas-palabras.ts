/**
 * lib/conector-claude/finanzas-palabras.ts — qué significa cada palabra de plata que usa una respuesta de Finanzas
 * (2026-12-16, pedido de Elías: «Lo vendido en HubSpot y lo facturado se confunden. Nexus debe decir siempre cuál de los
 * dos está dando»). PURO.
 *
 * Toda lectura de una herramienta `finanzas_*` sale con `queSignificaCadaPalabra`: solo las palabras que aparecen en esa
 * respuesta (vendido, facturado, cobrado, por cobrar, comprometido, recurrente, ingreso de Smarteam), cada una con su
 * definición. Lo pone `definirDeFinanzas` (./finanzas-acceso-server.ts), así que una herramienta nueva no se lo puede
 * olvidar. El detalle de dónde sale cada número (las cuotas o las facturas, con o sin licencias) lo sigue diciendo la
 * `nota` o la `fuente` de cada respuesta: esto dice QUÉ mide la palabra, no de qué tabla sale.
 */
import { DEFINICION_DEL_INGRESO } from "@/lib/finanzas/ingreso-de-smarteam";

interface Palabra {
  palabra: string;
  /** Sobre el JSON de la respuesta: claves y textos. */
  aparece: RegExp;
  significa: string;
}

/** En el orden en que se leen: de lo que se vende a lo que entra. */
export const PALABRAS_DE_FINANZAS: readonly Palabra[] = [
  {
    palabra: "vendido",
    aparece: /vendid|ventas_por_mes/i,
    significa:
      "Lo ganado en HubSpot: los tratos ganados que cuentan como venta, por la fecha de cierre y con su monto en HubSpot. NO es lo facturado: una venta se factura después, en cuotas, o no se factura entera.",
  },
  {
    palabra: "facturado",
    aparece: /facturad/i,
    significa:
      "Lo que ya se le emitió al cliente (la factura hecha), sea que lo haya pagado o no. NO es lo vendido. Cada respuesta dice si sale de las cuotas de Cobranza o de las facturas de Odoo y Mercury, y si lleva las licencias.",
  },
  {
    palabra: "cobrado",
    aparece: /cobrad/i,
    significa: "Lo que el cliente ya pagó: la cuota marcada cobrada en Cobranza, o el pago que registran Odoo o Mercury.",
  },
  {
    palabra: "por cobrar",
    aparece: /porCobrar|por cobrar/i,
    significa: "Lo facturado que el cliente todavía no paga. «Vencido» es la parte que ya pasó su plazo de crédito.",
  },
  {
    palabra: "comprometido",
    aparece: /comprometid/i,
    significa:
      "Lo de un período que ya está facturado o programado en cuotas de Cobranza. Lo vendido que todavía no tiene plan de pago no entra.",
  },
  {
    palabra: "recurrente",
    aparece: /recurrente/i,
    significa:
      "Lo que se factura cada mes por servicios mensuales activos de Cobranza (implementación recurrente, hosting y smartflows): la meta «MRR de servicios recurrentes». Las licencias no son recurrente de servicio.",
  },
  {
    palabra: "ingreso de Smarteam",
    aparece: /ingresoDeSmarteam|ingreso de Smarteam|enElIngresoDeSmarteam/i,
    significa: DEFINICION_DEL_INGRESO,
  },
];

/** Las palabras de plata que usa una respuesta, con lo que significan. Vacío si no usa ninguna. */
export function palabrasQueUsa(datos: unknown): Record<string, string> {
  const texto = JSON.stringify(datos) ?? "";
  return Object.fromEntries(PALABRAS_DE_FINANZAS.filter((p) => p.aparece.test(texto)).map((p) => [p.palabra, p.significa]));
}
