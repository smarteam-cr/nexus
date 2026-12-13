/**
 * lib/finanzas/caja/saldos-de-bancos.ts — lo que hay en los bancos, sumado en dólares (2026-12-13, plan «Finanzas sin
 * diferencias», tanda A). Puro: lo usan la tarjeta del margen del punto de equilibrio y sus pruebas.
 *
 * Por qué: «lo que quedó en caja» era lo que entró menos lo que salió en los meses del margen (US$319.334 al 13 dic),
 * y los bancos decían US$147.082. Mientras los movimientos del banco no estén completos, el número es la suma de los
 * saldos de Caja y pagos: el último de cada cuenta activa (Mercury, el de su último día), con su fecha.
 *
 * ⚠ Una cuenta sin saldo NO suma cero: queda en `sinSaldo` y la pantalla la nombra. Si ninguna tiene saldo, no hay total.
 * ⚠ Sin tipo de cambio no hay total en dólares (`enDolares` null): se muestran las dos monedas, como en Caja y pagos.
 * La suma y la conversión son las de Caja y pagos (`sumarSaldos` y `enDolares` de proyeccion.ts, con la venta del BCCR
 * del último día que haya): las dos pantallas dicen el mismo número, y una prueba lo vigila.
 */
import { enDolares, sumarSaldos } from "./proyeccion";

export interface SaldoDeUnaCuenta {
  id: string;
  nombre: string;
  moneda: "CRC" | "USD";
  origen: "MANUAL" | "MERCURY";
  /** null = la cuenta no tiene ningún saldo cargado. */
  saldo: number | null;
  fechaISO: string | null;
  /** El saldo tiene más días que los que Caja y pagos da por buenos. */
  viejo: boolean;
}

export interface SaldosDeBancos {
  cuentas: SaldoDeUnaCuenta[];
  porMoneda: { CRC: number; USD: number };
  /** null si ninguna cuenta tiene saldo, o si no hay tipo de cambio. */
  enDolares: number | null;
  tasa: { fechaISO: string; crcPorUsd: number } | null;
  /** Los nombres de las cuentas sin ningún saldo cargado. */
  sinSaldo: string[];
  /** Los nombres de las cuentas con un saldo de hace más días que los que Caja y pagos da por buenos. */
  viejos: string[];
  /** La fecha del saldo más viejo y la del más nuevo que suman. null si ninguna cuenta tiene saldo. */
  fechas: { desdeISO: string; hastaISO: string } | null;
}

export function resumirSaldosDeBancos(
  cuentas: SaldoDeUnaCuenta[],
  tasa: { fechaISO: string; crcPorUsd: number } | null,
): SaldosDeBancos {
  const { saldoHoy, cuentasSinSaldo } = sumarSaldos(
    cuentas.map((c) => ({ cuentaId: c.id, nombre: c.nombre, moneda: c.moneda, monto: c.saldo, fechaISO: c.fechaISO })),
  );
  const conSaldo = cuentas.filter((c) => c.saldo !== null);
  const fechas = conSaldo.flatMap((c) => (c.fechaISO ? [c.fechaISO] : [])).sort();
  const tasaValida = tasa && tasa.crcPorUsd > 0 ? tasa : null;
  return {
    cuentas,
    porMoneda: saldoHoy,
    enDolares: conSaldo.length === 0 ? null : enDolares(saldoHoy, tasaValida?.crcPorUsd ?? null),
    tasa: tasaValida,
    sinSaldo: cuentasSinSaldo,
    viejos: conSaldo.filter((c) => c.viejo).map((c) => c.nombre),
    fechas: fechas.length ? { desdeISO: fechas[0]!, hastaISO: fechas[fechas.length - 1]! } : null,
  };
}
