/**
 * lib/finanzas/caja/saldos-de-bancos.test.ts — lo que hay en los bancos, sumado (plan «Finanzas sin diferencias»,
 * tanda A). Con las cuentas del 8 de diciembre: US$147.082 a ₡445,79.
 */
import { describe, expect, it } from "vitest";
import { resumirSaldosDeBancos, type SaldoDeUnaCuenta } from "./saldos-de-bancos";
import { enDolares, proyectarCaja } from "./proyeccion";

const cuenta = (nombre: string, moneda: "CRC" | "USD", saldo: number | null, fechaISO: string | null = "2026-12-08", origen: "MANUAL" | "MERCURY" = "MANUAL"): SaldoDeUnaCuenta => ({
  id: nombre,
  nombre,
  moneda,
  origen,
  saldo,
  fechaISO: saldo === null ? null : fechaISO,
  viejo: false,
});

const DEL_8_DE_DICIEMBRE = [
  cuenta("BCR colones", "CRC", 23_126_343),
  cuenta("Cuenta en dólares", "USD", 73_065),
  cuenta("BAC colones", "CRC", 1_811_853),
  cuenta("BAC dólares", "USD", 15_962),
  cuenta("Mercury ••6736", "USD", 2_112, "2026-12-08", "MERCURY"),
  cuenta("Mercury Savings", "USD", 1, "2026-12-08", "MERCURY"),
  cuenta("Mercury ••0982", "USD", 0, "2026-12-08", "MERCURY"),
];
const TASA = { fechaISO: "2026-12-08", crcPorUsd: 445.79 };

describe("lo que hay en los bancos", () => {
  it("suma cada moneda y pasa los colones a dólares con la tasa: el caso del 8 de diciembre", () => {
    const r = resumirSaldosDeBancos(DEL_8_DE_DICIEMBRE, TASA);
    expect(r.porMoneda).toEqual({ CRC: 24_938_196, USD: 91_140 });
    expect(Math.round(r.enDolares!)).toBe(147_082);
    expect(r.sinSaldo).toEqual([]);
    expect(r.viejos).toEqual([]);
    expect(r.fechas).toEqual({ desdeISO: "2026-12-08", hastaISO: "2026-12-08" });
  });

  it("una cuenta sin saldo no suma cero: se nombra", () => {
    const r = resumirSaldosDeBancos([cuenta("BAC dólares", "USD", null), cuenta("Mercury ••6736", "USD", 12_294, "2026-12-12")], TASA);
    expect(r.sinSaldo).toEqual(["BAC dólares"]);
    expect(r.enDolares).toBe(12_294);
    expect(r.fechas).toEqual({ desdeISO: "2026-12-12", hastaISO: "2026-12-12" });
  });

  it("si ninguna cuenta tiene saldo no hay total: nunca un cero", () => {
    const r = resumirSaldosDeBancos([cuenta("BCR colones", "CRC", null), cuenta("BAC dólares", "USD", null)], TASA);
    expect(r.enDolares).toBeNull();
    expect(r.sinSaldo).toHaveLength(2);
    expect(r.fechas).toBeNull();
  });

  it("sin tipo de cambio no hay total en dólares, como en Caja y pagos: quedan las dos monedas", () => {
    const r = resumirSaldosDeBancos(DEL_8_DE_DICIEMBRE, null);
    expect(r.enDolares).toBeNull();
    expect(r.porMoneda.CRC).toBe(24_938_196);
    expect(r.tasa).toBeNull();
    expect(resumirSaldosDeBancos([cuenta("BAC dólares", "USD", 15_962)], null).enDolares).toBeNull();
  });

  it("dice el mismo número que «En el banco» de Caja y pagos, con las mismas cuentas", () => {
    const conUnaSinSaldo = [...DEL_8_DE_DICIEMBRE, cuenta("BCR dólares", "USD", null)];
    const caja = proyectarCaja({
      hoyISO: "2026-12-13",
      cierreISO: "2026-12-31",
      crcPorUsd: TASA.crcPorUsd,
      saldos: conUnaSinSaldo.map((c) => ({ cuentaId: c.id, nombre: c.nombre, moneda: c.moneda, monto: c.saldo, fechaISO: c.fechaISO })),
      cortes: [],
      fechados: [],
      reservas: [],
    });
    const r = resumirSaldosDeBancos(conUnaSinSaldo, TASA);
    expect(r.porMoneda).toEqual(caja.saldoHoy);
    expect(r.enDolares).toBe(enDolares(caja.saldoHoy, TASA.crcPorUsd));
    expect(r.sinSaldo).toEqual(caja.cuentasSinSaldo);
  });

  it("nombra las cuentas con el saldo viejo, y una sin saldo no cuenta como vieja", () => {
    const vieja = { ...cuenta("BCR colones", "CRC", 100, "2026-12-01"), viejo: true };
    const r = resumirSaldosDeBancos([vieja, { ...cuenta("BAC dólares", "USD", null), viejo: true }], TASA);
    expect(r.viejos).toEqual(["BCR colones"]);
  });

  it("las fechas van del saldo más viejo al más nuevo (Mercury trae el de su último día)", () => {
    const r = resumirSaldosDeBancos(
      [cuenta("BCR colones", "CRC", 100, "2026-12-08"), cuenta("Mercury ••6736", "USD", 12_294, "2026-12-12", "MERCURY")],
      TASA,
    );
    expect(r.fechas).toEqual({ desdeISO: "2026-12-08", hastaISO: "2026-12-12" });
  });
});
