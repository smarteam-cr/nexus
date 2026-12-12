/**
 * Lo que CR Smarteam le pasa a Smart Agro (2026-12-11, cambio 6 de Finanzas: revisión con Marco y Alex Arrieta).
 *
 * Smart Agro es una sociedad hermana: lo que CR Smarteam paga por ella (traer mercadería de Corea, sus gastos de arranque)
 * NO es gasto de la operación de Smarteam, es una INVERSIÓN en otra empresa. Por eso no entra al punto de equilibrio ni a
 * los egresos: se muestra aparte, con su total y su mes a mes.
 *
 * De dónde sale: `MovimientoEntreSociedades` en los libros de CR Smarteam o de Smarteam LLC (lo que paga desde Mercury,
 * desde el 2026-12-11), con Smart Agro de contraparte (lib/sociedades):
 * lo que viene de Odoo («Cuenta por cobrar SmartAgro») y lo que se anota a mano en Finanzas › Sociedades. El signo es el
 * de ese módulo: positivo = Smart Agro le debe más (CR Smarteam puso plata por ella); negativo = le devolvió.
 *
 * PURO: sin Prisma ni reloj. La conversión de moneda entra por parámetro (la del reporte, `convertir`).
 */

export interface MovimientoConSmartAgro {
  fechaISO: string;
  monto: number;
  moneda: "CRC" | "USD";
}

export interface PaseDelMes {
  /** Lo que salió hacia Smart Agro (positivo). */
  salio: number;
  /** Lo que Smart Agro devolvió (positivo). */
  volvio: number;
}

export interface PaseASmartAgro {
  porMes: Record<string, PaseDelMes>;
  /** Cuántos movimientos entraron (para decir «de N movimientos»). */
  movimientos: number;
  /** Los que no se pudieron convertir a la moneda del reporte (sin tipo de cambio): se cuentan, no se suman. */
  sinConvertir: number;
}

const r2 = (n: number) => Math.round(n * 100) / 100;

export function paseASmartAgroPorMes(
  movs: readonly MovimientoConSmartAgro[],
  periodos: readonly string[],
  convertirAlReporte: (monto: number, moneda: "CRC" | "USD", periodo: string) => number | null,
): PaseASmartAgro {
  const enRango = new Set(periodos);
  const porMes: Record<string, PaseDelMes> = {};
  let movimientos = 0;
  let sinConvertir = 0;
  for (const m of movs) {
    const periodo = m.fechaISO.slice(0, 7);
    if (!enRango.has(periodo) || m.monto === 0) continue;
    const v = convertirAlReporte(Math.abs(m.monto), m.moneda, periodo);
    if (v === null) {
      sinConvertir++;
      continue;
    }
    movimientos++;
    const mes = (porMes[periodo] ??= { salio: 0, volvio: 0 });
    if (m.monto > 0) mes.salio = r2(mes.salio + v);
    else mes.volvio = r2(mes.volvio + v);
  }
  return { porMes, movimientos, sinConvertir };
}

/** El total de un rango de meses: lo que salió, lo que volvió y lo neto (salió − volvió). */
export function totalDelPase(porMes: Record<string, PaseDelMes>, periodos: readonly string[]) {
  let salio = 0;
  let volvio = 0;
  for (const p of periodos) {
    salio += porMes[p]?.salio ?? 0;
    volvio += porMes[p]?.volvio ?? 0;
  }
  return { salio: r2(salio), volvio: r2(volvio), neto: r2(salio - volvio) };
}
