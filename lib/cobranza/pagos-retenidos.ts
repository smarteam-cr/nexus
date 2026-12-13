/**
 * lib/cobranza/pagos-retenidos.ts — los tipos de «Pagos retenidos» (plan «Finanzas sin diferencias», paso 7,
 * 2026-12-13), sin servidor: los usa la pantalla. La carga y el clic viven en pagos-retenidos-server.ts.
 */
export type DecisionDelFreno = "DESHACER" | "DEJAR_VIGENTE";

export interface PagoRetenido {
  id: string;
  fuente: "ODOO" | "MERCURY";
  numero: string;
  cliente: string;
  /** `YYYY-MM-DD`. */
  fecha: string;
  monto: number;
  moneda: string;
  /** ISO: cuándo lo retuvo el freno. */
  retenidoEn: string;
}

export interface DecisionReciente {
  decision: DecisionDelFreno;
  por: string;
  /** ISO. */
  en: string;
  pagos: number;
  facturas: string[];
  /** Los pagos de un lote «dejarlos vigentes» que siguen así: la salida si fue un error («Deshacerlos»). */
  siguenVigentes: string[];
}

export interface PagosRetenidos {
  pagos: PagoRetenido[];
  /** Lo decidido en los últimos 30 días, por lote (quién y cuándo). */
  decididos: DecisionReciente[];
}

