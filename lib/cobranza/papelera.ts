/**
 * lib/cobranza/papelera.ts — la papelera de servicios de Finanzas (2026-12-11, cambio 4 de Finanzas).
 *
 * Un SUPER_ADMIN manda a la papelera un proyecto de cobro que no debía estar (duplicado, venta caída, mal cargado). Al
 * mandarlo, el servicio, sus planes, sus cuotas y sus cobros SALEN de la base —así ningún cálculo (equilibrio, cola,
 * alertas, proyección, comisiones) lo puede contar por olvido de un filtro— y su foto completa queda en
 * `ServicioEnPapelera.foto`. Restaurar lo vuelve a crear con los MISMOS ids. Las dos cosas dejan línea en la bitácora.
 *
 * A diferencia de «Eliminar servicio» (`porQueNoSeBorraElServicio`), no exige que esté Finalizado: es la puerta de
 * dirección para lo que está mal cargado. Lo que sigue sin poder irse es lo que dejaría algo suelto en otro lado:
 *   · un cobro COBRADO es plata que entró: para eso está corregir el cobro, no borrarlo.
 *   · una factura emitida, emparejada con Odoo u ordenada por el sistema vive en otro sistema.
 *   · un pago comprometido (Mercury) espera ese cobro.
 *   · la venta con comisión o atribución: se llevaría lo que Finanzas le debe a alguien.
 *
 * PURO: sin Prisma ni red. La escritura vive en `papelera-server.ts`.
 */

export interface CobroParaLaPapelera {
  estado: string;
  fechaEmision: Date | string | null;
  numeroFactura: string | null;
  /** Emparejado con Odoo u ordenado por el sistema. */
  ligadoAlErp?: boolean;
  /** Un pago comprometido lo espera. */
  conPagoComprometido?: boolean;
}

export interface ServicioParaLaPapelera {
  cobros: ReadonlyArray<CobroParaLaPapelera>;
  conComision?: boolean;
}

/** Por qué NO puede ir a la papelera, o null si puede. */
export function porQueNoVaALaPapelera(s: ServicioParaLaPapelera): string | null {
  const cobrados = s.cobros.filter((c) => c.estado === "COBRADO").length;
  if (cobrados > 0) {
    return `No va a la papelera: tiene ${cobrados} ${cobrados === 1 ? "cobro ya cobrado" : "cobros ya cobrados"}. Corrige esos cobros desde el cronograma.`;
  }
  const facturados = s.cobros.filter((c) => c.fechaEmision !== null || c.numeroFactura !== null || c.ligadoAlErp).length;
  if (facturados > 0) {
    return `No va a la papelera: ${facturados === 1 ? "un cobro tiene" : `${facturados} cobros tienen`} factura en Odoo o Mercury y quedaría suelta.`;
  }
  if (s.cobros.some((c) => c.conPagoComprometido)) return "No va a la papelera: un pago comprometido espera uno de sus cobros.";
  if (s.conComision) return "No va a la papelera: la venta está ligada a Comisiones.";
  return null;
}

export const MOTIVO_PAPELERA_MIN = 10;

// ── La foto ──────────────────────────────────────────────────────────────────────
// Todo como texto plano (fechas ISO, decimales como string): sobrevive a JSON sin perder centavos ni zona horaria.

export interface FotoCuota {
  id: string;
  orden: number;
  base: string;
  valor: string;
  offsetMeses: number;
  descripcion: string | null;
  fecha: string | null;
  contraEntrega: boolean;
}

export interface FotoPlan {
  id: string;
  template: string;
  origen: string;
  numCuotas: number | null;
  activo: boolean;
  notas: string | null;
  /** Desde qué mes genera cuotas una suscripción (tanda 3.2). Ausente en las fotos de antes del 14 dic. */
  desdePeriodo?: string | null;
  createdAt: string;
  cuotas: FotoCuota[];
}

export interface FotoCobro {
  id: string;
  planId: string | null;
  numCuota: number | null;
  periodo: string;
  fechaProgramada: string;
  monto: string;
  moneda: string;
  estado: string;
  origen: string;
  fechaEmision: string | null;
  facturadoPor: string | null;
  facturadoEn: string | null;
  fechaCobro: string | null;
  confirmadoPor: string | null;
  confirmadoEn: string | null;
  referenciaExterna: string | null;
  numeroFactura: string | null;
  numeroFacturaPor: string | null;
  numeroFacturaEn: string | null;
  sinNumeroFacturaMotivo: string | null;
  promesaPago: string | null;
  notas: string | null;
  contraEntrega: boolean;
  entregadoEn: string | null;
  entregaConfirmadaPor: string | null;
  plataformaFactura: string | null;
  sociedadFacturadaId: string | null;
  createdAt: string;
}

export interface FotoServicio {
  version: 1;
  servicio: {
    id: string;
    cuentaId: string;
    tipoServicio: string;
    modalidad: string;
    montoTotal: string;
    moneda: string;
    fechaInicioFacturacion: string | null;
    duracionMeses: number | null;
    projectId: string | null;
    estado: string;
    descripcion: string | null;
    contratoFin: string | null;
    contratoRenovacion: string | null;
    desactivacionConfirmadaPor: string | null;
    desactivacionConfirmadaEn: string | null;
    /** El tipo para Finanzas y quién lo confirmó (tanda 3.1). Ausentes en las fotos de antes del 14 dic. */
    tipoFinanzas?: string | null;
    tipoFinanzasPor?: string | null;
    tipoFinanzasEn?: string | null;
    createdAt: string;
  };
  planes: FotoPlan[];
  cobros: FotoCobro[];
}

/** Qué impide restaurar, o null si se puede. Puro: el servidor le pasa lo que encontró en la base. */
export function porQueNoSeRestaura(p: {
  yaRestaurado: boolean;
  cuentaExiste: boolean;
  servicioYaExiste: boolean;
}): string | null {
  if (p.yaRestaurado) return "Ya se restauró.";
  if (!p.cuentaExiste) return "La cuenta de este servicio ya no existe.";
  if (p.servicioYaExiste) return "Ese servicio ya está en la cuenta.";
  return null;
}
