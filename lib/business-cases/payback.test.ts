/**
 * lib/business-cases/payback.test.ts — el payback de la propuesta (2026-12-02).
 *
 * Correr: `npx vitest run lib/business-cases/payback.test.ts --project unit`.
 */
import { describe, expect, it } from "vitest";
import type { PerdidaDeLaEscala } from "@/lib/exploraciones/perdida-de-la-escala";
import type { InversionData } from "@/lib/landing/inversion";
import {
  calcularPayback,
  codigoDeLaPerdida,
  curvaDelPayback,
  estadoDeLaFoto,
  fotoDeLaPerdida,
  loQueSePaga,
  paybackVacio,
  textoDeMeses,
} from "./payback";

const VALIDADA: PerdidaDeLaEscala = {
  cifra: "US$ 15.000",
  rotulo: "al mes por no llegar a «subir la conversión»",
  cuenta: "200 leads al mes × (7 % − 4 %) × US$ 2.500 = US$ 15.000 al mes",
  meta: "subir la conversión",
  huella: "abc123",
  validadaEn: "2026-11-20T15:00:00.000Z",
  montoAlMes: 15_000,
  moneda: "US$",
};
const conFoto = (extra: Record<string, unknown> = {}) => ({ perdida: fotoDeLaPerdida(VALIDADA), ...extra });
const fijo = (n: number) => ({ min: n, max: n });

describe("la foto de la pérdida validada", () => {
  it("con la Inversión a mano, una foto que no da meses también es vacía (el cliente no ve un título sin payback)", () => {
    const ok: InversionData = { moneda: "USD", lineas: [{ concepto: "Implementación", monto: "$30,000" }] };
    const colones: InversionData = { moneda: "CRC", lineas: [{ concepto: "Implementación", monto: "₡10.000.000" }] };
    expect(paybackVacio(conFoto(), { propuesta: { inversion: ok } })).toBe(false);
    expect(paybackVacio(conFoto(), { propuesta: { inversion: colones } })).toBe(true);
    expect(paybackVacio(conFoto(), { propuesta: { inversion: null } })).toBe(true);
  });

  it("sin foto la sección está vacía (no se ve); con foto, no", () => {
    expect(paybackVacio({})).toBe(true);
    expect(paybackVacio({ intro: "Texto suelto" })).toBe(true);
    expect(paybackVacio(conFoto())).toBe(false);
  });

  it("una foto rota (sin validación, sin huella o sin monto) cuenta como vacía", () => {
    expect(paybackVacio({ perdida: { ...fotoDeLaPerdida(VALIDADA), validadaEn: "" } })).toBe(true);
    expect(paybackVacio({ perdida: { ...fotoDeLaPerdida(VALIDADA), huella: "" } })).toBe(true);
    expect(paybackVacio({ perdida: { ...fotoDeLaPerdida(VALIDADA), monto: "abc" } })).toBe(true);
    expect(paybackVacio({ perdida: "US$ 15.000" })).toBe(true);
  });

  it("el editor sabe si traerla, si está al día, si cambió o si ya no está validada", () => {
    expect(estadoDeLaFoto({}, null)).toBe("sin-foto-sin-perdida");
    expect(estadoDeLaFoto({}, VALIDADA)).toBe("para-traer");
    expect(estadoDeLaFoto(conFoto(), VALIDADA)).toBe("al-dia");
    expect(estadoDeLaFoto(conFoto(), { ...VALIDADA, huella: "otra", montoAlMes: 20_000 })).toBe("cambio");
    expect(estadoDeLaFoto(conFoto(), null)).toBe("ya-no-validada");
  });
});

describe("la moneda: nunca se convierte", () => {
  it("los símbolos de la preventa y su código", () => {
    expect(codigoDeLaPerdida("US$")).toBe("USD");
    expect(codigoDeLaPerdida("₡")).toBe("CRC");
    expect(codigoDeLaPerdida("$")).toBeNull();
    expect(codigoDeLaPerdida(null)).toBeNull();
  });

  it("pérdida en dólares e inversión en colones: avisa y no calcula", () => {
    const inv: InversionData = { moneda: "CRC", lineas: [{ concepto: "Implementación", monto: "₡10.000.000" }] };
    expect(calcularPayback(conFoto(), inv)).toEqual({ tipo: "moneda-distinta", dePerdida: "USD", deInversion: "CRC" });
  });

  it("pérdida con «$»: no calcula hasta que Ventas confirma que es la de la Inversión", () => {
    const foto = { perdida: { ...fotoDeLaPerdida(VALIDADA), moneda: "$" } };
    const inv: InversionData = { moneda: "MXN", lineas: [{ concepto: "Implementación", monto: "$300,000" }] };
    expect(calcularPayback(foto, inv)).toEqual({ tipo: "moneda-sin-confirmar", deInversion: "MXN" });
    expect(calcularPayback({ ...foto, monedaConfirmada: "USD" }, inv).tipo).toBe("moneda-sin-confirmar");
    expect(calcularPayback({ ...foto, monedaConfirmada: "MXN" }, inv).tipo).toBe("ok");
  });

  it("una Inversión sin moneda declarada ni deducible no calcula", () => {
    expect(calcularPayback(conFoto(), { lineas: [{ concepto: "A", monto: "30000" }] }).tipo).toBe("inversion-sin-moneda");
  });
});

describe("la cuenta", () => {
  it("sin nada que se repita: el total ÷ la pérdida al mes", () => {
    const inv: InversionData = { moneda: "USD", lineas: [{ concepto: "Implementación", monto: "$30,000" }] };
    const r = calcularPayback(conFoto(), inv);
    expect(r).toMatchObject({ tipo: "ok", meses: fijo(2), inicial: fijo(30_000), alMes: null });
  });

  it("con licencias mensuales: lo inicial ÷ (la pérdida − lo que se paga cada mes)", () => {
    const inv: InversionData = {
      moneda: "USD",
      lineas: [{ concepto: "Implementación", monto: "$30,000" }],
      licencias: [{ concepto: "Sales Hub", monto: "$3,000" }], // mensual por defecto
    };
    expect(calcularPayback(conFoto(), inv)).toMatchObject({ tipo: "ok", meses: fijo(2.5), alMes: fijo(3_000) });
  });

  it("con contrato anual, lo recurrente se lleva a mes; una línea anual con contrato mensual también", () => {
    const anual: InversionData = {
      moneda: "USD",
      contrato: "anual",
      lineas: [{ concepto: "Implementación", monto: "$30,000" }],
      licencias: [{ concepto: "Sales Hub", monto: "$3,000" }], // ×12 al año → 3.000 al mes
    };
    expect(loQueSePaga(anual).alMes).toEqual(fijo(3_000));
    const porAno: InversionData = {
      moneda: "USD",
      lineas: [{ concepto: "Implementación", monto: "$30,000" }],
      licencias: [{ concepto: "Créditos", monto: "$36,000", recurrencia: "anual" }],
    };
    expect(loQueSePaga(porAno).alMes).toEqual(fijo(3_000));
  });

  it("los montos van sin IVA: con «IVA incluido» se saca", () => {
    const inv: InversionData = { moneda: "USD", iva: "incluido", lineas: [{ concepto: "Implementación", monto: "$33,900" }] };
    expect(loQueSePaga(inv).inicial).toEqual(fijo(30_000));
    const mas: InversionData = { ...inv, iva: "mas", lineas: [{ concepto: "Implementación", monto: "$30,000" }] };
    expect(loQueSePaga(mas).inicial).toEqual(fijo(30_000));
  });

  it("si lo que se paga cada mes alcanza la pérdida, no se recupera (y se dice)", () => {
    const inv: InversionData = {
      moneda: "USD",
      lineas: [{ concepto: "Implementación", monto: "$30,000" }],
      licencias: [{ concepto: "Enterprise", monto: "$15,000" }],
    };
    expect(calcularPayback(conFoto(), inv).tipo).toBe("no-se-recupera");
  });

  it("un rango de inversión da un rango de meses", () => {
    const inv: InversionData = { moneda: "USD", lineas: [{ concepto: "Implementación", monto: "$30,000–45,000" }] };
    expect(calcularPayback(conFoto(), inv)).toMatchObject({ tipo: "ok", meses: { min: 2, max: 3 } });
  });

  it("con montos por definir en la Inversión no calcula: el plazo saldría más corto de lo real", () => {
    const inv: InversionData = {
      moneda: "USD",
      lineas: [{ concepto: "Implementación", monto: "$30,000" }, { concepto: "Migración", monto: "A definir" }],
    };
    expect(calcularPayback(conFoto(), inv)).toEqual({ tipo: "montos-por-definir", pendientes: 1 });
  });

  it("solo pagos que se repiten: no hay inversión inicial que recuperar (no «pon los montos»)", () => {
    const inv: InversionData = { moneda: "USD", licencias: [{ concepto: "Sales Hub", monto: "$3,000" }] };
    expect(calcularPayback(conFoto(), inv).tipo).toBe("sin-pago-inicial");
  });

  it("la cuenta usa la pérdida de la foto, que ya viene redondeada como la tarjeta «Lo que pierdes hoy»", () => {
    const foto = { perdida: { ...fotoDeLaPerdida({ ...VALIDADA, montoAlMes: 15_300, cifra: "US$ 15.300" }) } };
    const inv: InversionData = { moneda: "USD", lineas: [{ concepto: "Implementación", monto: "$30,600" }] };
    expect(calcularPayback(foto, inv)).toMatchObject({ tipo: "ok", perdidaAlMes: 15_300, meses: fijo(2) });
  });

  it("sin total en la Inversión, ni sin pérdida, no hay cifra", () => {
    expect(calcularPayback(conFoto(), { moneda: "USD", lineas: [{ concepto: "A", monto: "" }] }).tipo).toBe("sin-inversion");
    expect(calcularPayback({}, { moneda: "USD", lineas: [{ concepto: "A", monto: "$1" }] }).tipo).toBe("sin-perdida");
  });
});

describe("cómo se escribe y se dibuja", () => {
  it("meses con coma decimal y rango", () => {
    expect(textoDeMeses(fijo(2))).toBe("2");
    expect(textoDeMeses(fijo(2.5))).toBe("2,5");
    expect(textoDeMeses({ min: 2, max: 3.4 })).toBe("2 a 3,4");
    expect(textoDeMeses({ min: 2, max: 3.4 }, "en")).toBe("2–3.4");
  });

  it("la curva arranca en menos la inversión y cruza el cero en el mes del payback", () => {
    const inv: InversionData = { moneda: "USD", lineas: [{ concepto: "Implementación", monto: "$30,000" }] };
    const r = calcularPayback(conFoto(), inv);
    if (r.tipo !== "ok") throw new Error(r.tipo);
    const c = curvaDelPayback(r)!;
    expect(c.puntos[0].saldo).toBe(-30_000);
    expect(c.puntos[2].saldo).toBe(0);
    expect(c.horizonte).toBeGreaterThanOrEqual(6);
  });

  it("un payback más allá del horizonte no se dibuja (el punto no va donde no está)", () => {
    const inv: InversionData = { moneda: "USD", lineas: [{ concepto: "Implementación", monto: "$3,000,000" }] };
    const r = calcularPayback(conFoto(), inv);
    if (r.tipo !== "ok") throw new Error(r.tipo);
    expect(r.meses.max).toBe(200);
    expect(curvaDelPayback(r)).toBeNull();
  });
});
