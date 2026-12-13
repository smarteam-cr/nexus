/**
 * La reexpresión de un mes cerrado (plan «Finanzas sin diferencias», punto 8): la huella con documentos, lo que se ve en
 * el cierre, y que lo guardado sale de lo recalculado y nunca de los números del cierre.
 */
import { describe, expect, it } from "vitest";
import {
  cambioDespuesDeLaReexpresion,
  filaDeLaReexpresion,
  huellaConDocumentos,
  sigueIgual,
  vistaDeLaReexpresion,
  type ReexpresionGuardada,
} from "./reexpresion";
import type { MesAntesYDespues } from "./antes-y-despues";

const doc = (fechaISO: string, neto: number, extra: { moneda?: string; clase?: "SERVICIO" | "LICENCIA" | "NO_ES_VENTA" } = {}) => ({
  fechaISO,
  neto,
  moneda: extra.moneda ?? "USD",
  clase: extra.clase ?? ("SERVICIO" as const),
});

const mes = (conFacturas: number, cobrado = 0): MesAntesYDespues => ({
  periodo: "2026-05",
  facturado: {
    hoy: 900,
    conFacturas,
    diferencia: conFacturas - 900,
    piezas: { A: -100, B: conFacturas - 800, C: 0, D: 0, E: 0 },
    detalle: { A: [{ texto: "Cuota de Wherex", monto: -100 }], B: [], C: [], D: [], E: [] },
  },
  cobrado: { hoy: 700, conFacturas: cobrado, pagadoSinFecha: 50, diferencia: cobrado - 700, sinFecha: [] },
});

describe("huellaConDocumentos", () => {
  it("suma por moneda y clase solo los documentos del mes, y copia los gastos", () => {
    const h = huellaConDocumentos("2026-05", [doc("2026-05-02", 1000), doc("2026-05-20", -100), doc("2026-05-03", 500, { moneda: "CRC", clase: "LICENCIA" }), doc("2026-06-01", 999)], { USD: 12 });
    expect(h).toEqual({ gastos: { USD: 12 }, facturas: { "CRC·LICENCIA": 500, "USD·SERVICIO": 900 } });
  });

  it("una clase confirmada distinta marca el mes aunque el monto sea el mismo", () => {
    const antes = huellaConDocumentos("2026-05", [doc("2026-05-02", 1000)], {});
    const despues = huellaConDocumentos("2026-05", [doc("2026-05-02", 1000, { clase: "NO_ES_VENTA" })], {});
    expect(cambioDespuesDeLaReexpresion({ huella: antes }, despues)).toBe(true);
    expect(cambioDespuesDeLaReexpresion({ huella: antes }, antes)).toBe(false);
  });
});

describe("vistaDeLaReexpresion", () => {
  const huella = huellaConDocumentos("2026-05", [doc("2026-05-02", 1000)], {});
  const numeros = { facturado: 999, cobrado: 888 };

  it("sin confirmar: el número nuevo contra el cierre, con las piezas", () => {
    const v = vistaDeLaReexpresion({ periodo: "2026-05", numeros, mes: mes(1000, 600), huella, ultima: null, pagosCopiados: true });
    expect(v).toMatchObject({
      alCerrar: { facturado: 999, cobrado: 888 },
      hoy: { facturado: 900, cobrado: 700 },
      conFacturas: { facturado: 1000, cobrado: 600, pagadoSinFecha: 50 },
      contraElCierre: { facturado: 1, cobrado: -288 },
      confirmada: null,
      alDia: false,
    });
    expect(v.detalle.A).toHaveLength(1);
  });

  it("lo que se guarda: antes = el cierre, después = lo recalculado, y la huella con documentos", () => {
    const v = vistaDeLaReexpresion({ periodo: "2026-05", numeros, mes: mes(1000, 600), huella, ultima: null, pagosCopiados: true });
    const fila = filaDeLaReexpresion(v);
    expect(fila.antes).toEqual({ facturado: 999, cobrado: 888 });
    expect(fila.despues).toMatchObject({ facturado: 1000, cobrado: 600, pagadoSinFecha: 50 });
    expect(fila.huella).toBe(huella);
  });

  it("confirmada y sin cambios: al día; si el mes cambió después, ya no", () => {
    const v0 = vistaDeLaReexpresion({ periodo: "2026-05", numeros, mes: mes(1000, 600), huella, ultima: null, pagosCopiados: true });
    const ultima: ReexpresionGuardada = { ...filaDeLaReexpresion(v0), por: "alex@smarteam.test", en: "2026-12-13T15:00:00Z" };
    expect(vistaDeLaReexpresion({ periodo: "2026-05", numeros, mes: mes(1000, 600), huella, ultima, pagosCopiados: true })).toMatchObject({ alDia: true, confirmada: { cambioDesde: false } });
    const otraHuella = huellaConDocumentos("2026-05", [doc("2026-05-02", 1000), doc("2026-05-21", 50)], {});
    expect(vistaDeLaReexpresion({ periodo: "2026-05", numeros, mes: mes(1050, 600), huella: otraHuella, ultima, pagosCopiados: true })).toMatchObject({ alDia: false, confirmada: { cambioDesde: true } });
    // Los mismos números con otra huella (un gasto nuevo del mes): cambió después de la reexpresión.
    const conGasto = huellaConDocumentos("2026-05", [doc("2026-05-02", 1000)], { USD: 300 });
    expect(vistaDeLaReexpresion({ periodo: "2026-05", numeros, mes: mes(1000, 600), huella: conGasto, ultima, pagosCopiados: true })).toMatchObject({ alDia: false, confirmada: { cambioDesde: true } });
    // Lo cobrado con facturas cambió (entró un pago) aunque la huella no lo mire: tampoco está al día.
    expect(vistaDeLaReexpresion({ periodo: "2026-05", numeros, mes: mes(1000, 900), huella, ultima, pagosCopiados: true }).alDia).toBe(false);
  });

  it("sin la primera carga de la copia de los pagos no se puede confirmar: lo cobrado saldría en cero", () => {
    const v = vistaDeLaReexpresion({ periodo: "2026-05", numeros, mes: mes(1000, 0), huella, ultima: null, pagosCopiados: false });
    expect(v.noSePuede).toContain("copia de los pagos");
    expect(vistaDeLaReexpresion({ periodo: "2026-05", numeros, mes: mes(1000, 600), huella, ultima: null, pagosCopiados: true }).noSePuede).toBeNull();
  });

  it("el clic solo vale si lo que se vio sigue siendo lo de ahora (medio dólar de margen)", () => {
    const v = vistaDeLaReexpresion({ periodo: "2026-05", numeros, mes: mes(1000, 600), huella, ultima: null, pagosCopiados: true });
    expect(sigueIgual({ facturado: 1000.4, cobrado: 600 }, v)).toBe(true);
    expect(sigueIgual({ facturado: 1001, cobrado: 600 }, v)).toBe(false);
    expect(sigueIgual({ facturado: 1000, cobrado: 0 }, v)).toBe(false);
  });
});
