/**
 * lib/ventas/ventas-sin-servicio-server.ts — carga «Ventas sin servicio que las cobre» para Finanzas › Pendientes (plan
 * «Finanzas para 2027», tanda 2.2, 2026-12-14). Solo lectura. La medida es la de Cobranza › Seguimiento
 * (`medirVentasSinCobro`); lo que se muestra lo arma `ventas-sin-servicio.ts`.
 */
import "server-only";
import { medirVentasSinCobro } from "@/lib/cobranza/seguimiento-server";
import { convertir, type MonedaEq } from "@/lib/finanzas/equilibrio";
import { parteDeServicio } from "@/lib/finanzas/licencias";
import { cuotaMensualEstimada, trimestreDeLaVenta } from "./amarre-de-ventas";
import { armarVentasSinServicio, type ListaDeVentasSinServicio } from "./ventas-sin-servicio";

export async function cargarVentasSinServicio(hoyISO: string): Promise<ListaDeVentasSinServicio> {
  const { lista, medida, tasas, ventas, licencias, conSqlDeLicencias } = await medirVentasSinCobro(hoyISO);
  const ultima = tasas[tasas.length - 1] ?? null;
  const porVenta = new Map(ventas.map((v) => [v.id, v]));
  return armarVentasSinServicio({
    lista,
    amarres: medida.amarres,
    servicios: medida.servicios,
    ventas,
    conSql: medida.conSql,
    licencias,
    conSqlDeLicencias,
    // La cuota que estima Nexus: la venta repartida en los meses del trimestre y dividida por la parte de servicio del
    // contrato de la cuenta (en colones si la cuenta tiene contrato en colones), con la última tasa conocida.
    cuotaSugeridaDe: (ventaId) => {
      const v = porVenta.get(ventaId);
      const cuenta = v?.clientId ? medida.cuentaDe.get(v.clientId) : undefined;
      const t = v ? trimestreDeLaVenta(v.nombre, v.fechaCierre) : null;
      if (!v || !cuenta || !t) return null;
      const moneda: MonedaEq = medida.licencias.some((l) => l.cuentaId === cuenta && l.moneda === "CRC") ? "CRC" : "USD";
      const parte = parteDeServicio(medida.licencias, cuenta, moneda, t.meses[0]!);
      const monto = cuotaMensualEstimada({ nombre: v.nombre, fechaCierre: v.fechaCierre, montoPresentacion: v.montoUsd }, parte, (usd) =>
        convertir(usd, "USD", moneda, ultima)?.monto ?? null,
      );
      return monto === null ? null : { monto, moneda };
    },
  });
}
