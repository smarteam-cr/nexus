/**
 * La reexpresión de un mes cerrado (plan «Finanzas sin diferencias», punto 8): la huella con documentos, lo que se ve en
 * el cierre, y que lo guardado sale de lo recalculado y nunca de los números del cierre.
 */
import { describe, expect, it } from "vitest";
import {
  cambioDelMesCerrado,
  cambioDespuesDeLaReexpresion,
  filaDeLaReexpresion,
  huellaConDocumentos,
  sigueIgual,
  vistaDeLaReexpresion,
  type ReexpresionGuardada,
} from "./reexpresion";
import type { MesAntesYDespues } from "./antes-y-despues";
import { numerosAlCerrar, type HuellaDelMes } from "./cierre";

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
  cobrado: { hoy: 700, conFacturas: cobrado, pagadoSinFecha: 50, diferencia: cobrado - 700, sinFecha: [], conDiaAproximado: 20, diaAproximado: [] },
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
    expect(fila.despues).toMatchObject({ facturado: 1000, cobrado: 600, pagadoSinFecha: 50, conDiaAproximado: 20 });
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

describe("cambioDelMesCerrado: contra qué se compara un mes cerrado (2026-12-13, paso 8)", () => {
  const cuotas: HuellaDelMes = { gastos: { USD: 10 }, facturas: { USD: 100 } };
  const documentos: HuellaDelMes = { gastos: { USD: 10 }, facturas: { "USD·SERVICIO": 100 } };
  const cerrado = (huella: HuellaDelMes, fuente?: "CUOTAS" | "FACTURAS") => ({ moneda: "USD" as const, egresos: 0, facturado: 0, cobrado: 0, ingresosTotales: 0, huella, ...(fuente ? { fuente } : {}) });

  it("sin reexpresión, un cierre con las cuotas se compara con las cuotas, aunque la fuente sea otra", () => {
    const e = { fuente: "FACTURAS" as const, cerradoEn: "2026-10-16T12:00:00Z", reexpresion: null, huellaDeCuotas: cuotas, huellaDeDocumentos: documentos };
    expect(cambioDelMesCerrado({ ...e, guardados: cerrado(cuotas) })).toBe(false);
    expect(cambioDelMesCerrado({ ...e, guardados: cerrado(cuotas), huellaDeCuotas: { gastos: { USD: 10 }, facturas: { USD: 120 } } })).toBe(true);
  });

  it("un cierre con las facturas se compara con los documentos, también después de volver a las cuotas", () => {
    for (const fuente of ["FACTURAS", "CUOTAS"] as const) {
      const e = { fuente, cerradoEn: "2026-10-16T12:00:00Z", reexpresion: null, huellaDeCuotas: { gastos: { USD: 10 }, facturas: { USD: 999 } } };
      expect(cambioDelMesCerrado({ ...e, guardados: cerrado(documentos, "FACTURAS"), huellaDeDocumentos: documentos })).toBe(false);
      expect(cambioDelMesCerrado({ ...e, guardados: cerrado(documentos, "FACTURAS"), huellaDeDocumentos: { ...documentos, facturas: { "USD·SERVICIO": 90 } } })).toBe(true);
    }
  });

  it("con las facturas y una reexpresión posterior al cierre, manda la reexpresión", () => {
    const reexpresion = { huella: documentos, en: "2026-12-13T15:00:00.000Z" };
    const e = {
      fuente: "FACTURAS" as const,
      guardados: cerrado(cuotas),
      cerradoEn: "2026-10-16T12:00:00Z",
      reexpresion,
      huellaDeCuotas: { gastos: { USD: 10 }, facturas: { USD: 999 } },
    };
    // Las cuotas cambiaron, pero la fuente de la reexpresión (los documentos) no: no cambió.
    expect(cambioDelMesCerrado({ ...e, huellaDeDocumentos: documentos })).toBe(false);
    expect(cambioDelMesCerrado({ ...e, huellaDeDocumentos: { ...documentos, facturas: { "USD·SERVICIO": 150 } } })).toBe(true);
  });

  it("con las cuotas, la reexpresión no manda: un cambio en una cuota del mes avisa", () => {
    const reexpresion = { huella: documentos, en: "2026-12-13T15:00:00.000Z" };
    const e = { fuente: "CUOTAS" as const, guardados: cerrado(cuotas), cerradoEn: "2026-10-16T12:00:00Z", reexpresion, huellaDeDocumentos: documentos };
    expect(cambioDelMesCerrado({ ...e, huellaDeCuotas: cuotas })).toBe(false);
    expect(cambioDelMesCerrado({ ...e, huellaDeCuotas: { gastos: { USD: 10 }, facturas: { USD: 999 } } })).toBe(true);
  });

  it("un cierre posterior a la reexpresión (se reabrió y se volvió a cerrar) manda sobre ella", () => {
    const reexpresion = { huella: { gastos: {}, facturas: { "USD·SERVICIO": 1 } }, en: "2026-11-01T00:00:00.000Z" };
    expect(
      cambioDelMesCerrado({ fuente: "FACTURAS", guardados: cerrado(cuotas), cerradoEn: "2026-12-01T00:00:00Z", reexpresion, huellaDeCuotas: cuotas, huellaDeDocumentos: documentos }),
    ).toBe(false);
  });

  it("sin huella y sin reexpresión no se sabe", () => {
    expect(cambioDelMesCerrado({ fuente: "FACTURAS", guardados: null, cerradoEn: null, reexpresion: null, huellaDeCuotas: cuotas, huellaDeDocumentos: undefined })).toBeNull();
  });
});

describe("huellaConDocumentos con las comisiones (2026-12-13)", () => {
  const docs = [{ fechaISO: "2026-07-10", moneda: "USD", clase: "SERVICIO" as const, neto: 100 }];
  it("con las comisiones, las dos monedas van siempre (la marca); confirmar una cambia la huella", () => {
    expect(huellaConDocumentos("2026-07", docs, {}).facturas).toEqual({ "USD·SERVICIO": 100 });
    const sinComision = huellaConDocumentos("2026-07", docs, {}, {});
    expect(sinComision.facturas).toEqual({ "CRC·ALIADOS": 0, "USD·ALIADOS": 0, "USD·SERVICIO": 100 });
    const conComision = huellaConDocumentos("2026-07", docs, {}, { USD: 51_000 });
    expect(conComision.facturas).toEqual({ "CRC·ALIADOS": 0, "USD·ALIADOS": 51_000, "USD·SERVICIO": 100 });
    expect(cambioDespuesDeLaReexpresion({ huella: sinComision }, conComision)).toBe(true);
  });
  it("una reexpresión guardada antes de contar las comisiones no salta por ellas", () => {
    const vieja = huellaConDocumentos("2026-07", docs, {});
    expect(cambioDespuesDeLaReexpresion({ huella: vieja }, huellaConDocumentos("2026-07", docs, {}, { USD: 51_000 }))).toBe(false);
    // Pero una factura nueva del mes sí.
    const otra = [...docs, { fechaISO: "2026-07-20", moneda: "USD", clase: "SERVICIO" as const, neto: 50 }];
    expect(cambioDespuesDeLaReexpresion({ huella: vieja }, huellaConDocumentos("2026-07", otra, {}, { USD: 51_000 }))).toBe(true);
  });
});

describe("numerosAlCerrar: el cierre guarda con qué fuente se cerró", () => {
  it("guarda la fuente y la huella", () => {
    const huella: HuellaDelMes = { gastos: { USD: 10 }, facturas: { "USD·SERVICIO": 100 } };
    const n = numerosAlCerrar({ egresos: 10, facturado: 100, cobrado: 50, ingresosTotales: 100 }, huella, "FACTURAS");
    expect(n).toEqual({ moneda: "USD", egresos: 10, facturado: 100, cobrado: 50, ingresosTotales: 100, huella, fuente: "FACTURAS" });
    expect(numerosAlCerrar({ egresos: 0, facturado: 0, cobrado: 0, ingresosTotales: 0 }, huella, "CUOTAS").fuente).toBe("CUOTAS");
  });
});

