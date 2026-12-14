/**
 * «Cobros sin factura» (plan «Finanzas sin diferencias», paso 7): la factura probable de cada cuota y las marcas.
 */
import { describe, expect, it } from "vitest";
import { armarCuotasSinFactura, type CuotaQueRevisar, type FacturaDeLaCopia, type MarcaSinFactura } from "./cuotas-sin-factura";

const cuota = (cobroId: string, extra: Partial<CuotaQueRevisar> = {}): CuotaQueRevisar => ({
  cobroId,
  cuentaId: "wherex",
  cuenta: "Wherex",
  periodo: "2026-05",
  cobrada: true,
  montoEnSuMoneda: 1130,
  moneda: "USD",
  fechaEmisionISO: "2026-05-12",
  fechaCobroISO: "2026-05-28",
  numeroFactura: null,
  ...extra,
});

const factura = (numero: string, fechaISO: string, neto: number, extra: Partial<FacturaDeLaCopia> = {}): FacturaDeLaCopia => ({
  fuente: "ODOO",
  id: `id-${numero}`,
  numero,
  cliente: "WHEREX",
  cuentaId: "wherex",
  esNota: false,
  fechaISO,
  moneda: "USD",
  neto,
  total: Math.round(neto * 113) / 100,
  ...extra,
});

const armar = (cuotas: CuotaQueRevisar[], facturas: FacturaDeLaCopia[], extra: { anotados?: string[]; marcas?: Record<string, MarcaSinFactura[]> } = {}) =>
  armarCuotasSinFactura({
    cuotas,
    facturas,
    anotados: new Set(extra.anotados ?? []),
    marcas: new Map(Object.entries(extra.marcas ?? {})),
  });

describe("armarCuotasSinFactura · la factura probable", () => {
  it("propone la de la misma cuenta y monto (neto o con IVA), la más cercana en fecha", () => {
    const r = armar([cuota("a")], [factura("FAC/1", "2026-01-02", 1000), factura("FAC/2", "2026-05-10", 1000), factura("FAC/3", "2026-04-01", 1000)]);
    expect(r.pendientes[0]!.propuesta).toMatchObject({ numero: "FAC/2" });
    expect(r.pendientes[0]!.propuesta!.porque).toContain("2 días antes");
    expect(r.pendientes[0]!.otras.map((f) => f.numero)).toEqual(["FAC/3", "FAC/1"]);
  });

  it("no propone fuera de la ventana: más de seis meses antes o más de un mes después", () => {
    expect(armar([cuota("a")], [factura("FAC/1", "2025-10-01", 1000)]).pendientes[0]!.propuesta).toBeNull();
    expect(armar([cuota("a")], [factura("FAC/1", "2026-06-20", 1000)]).pendientes[0]!.propuesta).toBeNull();
    expect(armar([cuota("a")], [factura("FAC/1", "2025-11-15", 1000)]).pendientes[0]!.propuesta).toMatchObject({ numero: "FAC/1" });
  });

  it("no propone de otra cuenta, de otra moneda, notas de crédito ni facturas que ya anota otra cuota (esas se pueden elegir)", () => {
    const r = armar(
      [cuota("a")],
      [
        factura("FAC/1", "2026-05-10", 1000, { cuentaId: "otra" }),
        factura("FAC/2", "2026-05-10", 1000, { moneda: "CRC" }),
        factura("NC/1", "2026-05-10", 1000, { esNota: true }),
        factura("FAC/3", "2026-05-10", 1000),
        factura("FAC/4", "2026-05-10", 1000, { cuentaId: null }),
      ],
      { anotados: ["FAC/3"] },
    );
    expect(r.pendientes[0]!.propuesta).toBeNull();
    expect(r.pendientes[0]!.otras.map((f) => [f.numero, f.porque])).toEqual([
      ["FAC/2", ""],
      ["FAC/3", "ya la anota otra cuota"],
    ]);
  });

  it("una factura que cubre varias cuotas se sigue pudiendo elegir después de amarrar la primera", () => {
    const r = armar([cuota("b"), cuota("c")], [factura("FAC/100", "2026-05-10", 3000)], { anotados: ["FAC/100"] });
    expect(r.pendientes.map((c) => c.propuesta)).toEqual([null, null]);
    expect(r.pendientes.map((c) => c.otras.map((f) => f.numero))).toEqual([["FAC/100"], ["FAC/100"]]);
  });

  it("si dos facturas empatan en distancia, no adivina", () => {
    const r = armar([cuota("a", { fechaEmisionISO: "2026-05-15" })], [factura("FAC/1", "2026-05-10", 1000), factura("FAC/2", "2026-05-20", 1000)]);
    expect(r.pendientes[0]!.propuesta).toBeNull();
    expect(r.pendientes[0]!.otras).toHaveLength(2);
  });

  it("una factura se propone a una sola cuota: a la que va antes", () => {
    const r = armar([cuota("b", { fechaEmisionISO: "2026-05-20" }), cuota("a", { fechaEmisionISO: "2026-05-11" })], [factura("FAC/1", "2026-05-10", 1000)]);
    expect(r.pendientes.find((c) => c.cobroId === "a")!.propuesta).toMatchObject({ numero: "FAC/1" });
    expect(r.pendientes.find((c) => c.cobroId === "b")!.propuesta).toBeNull();
  });

  it("un número anotado que contiene el de una factura de su cuenta la propone, aunque el monto no calce", () => {
    const r = armar(
      [cuota("a", { numeroFactura: "INVOICE NO.INV-48", montoEnSuMoneda: 5 }), cuota("b", { numeroFactura: "IINV-78", montoEnSuMoneda: 5 })],
      [factura("INV-48", "2026-05-10", 900, { fuente: "MERCURY" }), factura("INV-78", "2026-05-10", 900, { fuente: "MERCURY" })],
    );
    expect(r.pendientes.find((c) => c.cobroId === "a")).toMatchObject({ motivo: "NUMERO_QUE_NO_ESTA", numeroQueTiene: "INVOICE NO.INV-48", propuesta: { numero: "INV-48" } });
    expect(r.pendientes.find((c) => c.cobroId === "b")!.propuesta).toMatchObject({ numero: "INV-78" });
    expect(r.pendientes.find((c) => c.cobroId === "b")!.propuesta!.porque).toContain("IINV-78");
  });

  it("el número anotado gana sobre el monto: una cuota sin número no le quita a otra la factura que nombra", () => {
    const r = armar(
      [cuota("julio", { fechaEmisionISO: "2026-07-12", montoEnSuMoneda: 900 }), cuota("agosto", { fechaEmisionISO: "2026-08-12", numeroFactura: "IINV-78", montoEnSuMoneda: 900 })],
      [factura("INV-78", "2026-08-02", 900, { fuente: "MERCURY", total: 900 })],
    );
    expect(r.pendientes.find((c) => c.cobroId === "agosto")!.propuesta).toMatchObject({ numero: "INV-78" });
    expect(r.pendientes.find((c) => c.cobroId === "julio")!.propuesta).toBeNull();
  });

  it("una cobrada sin emisión busca desde el día del cobro", () => {
    const r = armar([cuota("a", { fechaEmisionISO: null, fechaCobroISO: "2026-07-20" })], [factura("FAC/1", "2026-07-01", 1000)]);
    expect(r.pendientes[0]).toMatchObject({ fechaISO: "2026-07-20", propuesta: { numero: "FAC/1" } });
  });
});

describe("armarCuotasSinFactura · la marca «no tiene factura»", () => {
  const marca = (decision: MarcaSinFactura["decision"], en: string): MarcaSinFactura => ({ decision, por: "alex@smarteam.test", en, nota: null });

  it("una marcada va aparte, y vale la marca más nueva", () => {
    const r = armar([cuota("a"), cuota("b"), cuota("c")], [], {
      marcas: { a: [marca("NO_TIENE_FACTURA", "2026-12-01T10:00:00Z")], b: [marca("NO_TIENE_FACTURA", "2026-12-01T10:00:00Z"), marca("QUITADA", "2026-12-02T10:00:00Z")] },
    });
    expect(r.marcadas.map((c) => c.cobroId)).toEqual(["a"]);
    expect(r.marcadas[0]!.marca).toMatchObject({ por: "alex@smarteam.test" });
    expect(r.pendientes.map((c) => c.cobroId).sort()).toEqual(["b", "c"]);
  });

  it("una marcada no le quita la propuesta a otra cuota", () => {
    const r = armar([cuota("a", { fechaEmisionISO: "2026-05-11" }), cuota("b", { fechaEmisionISO: "2026-05-13" })], [factura("FAC/1", "2026-05-10", 1000)], {
      marcas: { a: [marca("NO_TIENE_FACTURA", "2026-12-01T10:00:00Z")] },
    });
    expect(r.pendientes[0]).toMatchObject({ cobroId: "b", propuesta: { numero: "FAC/1" } });
  });
});

// ── Las programadas cuya factura ya existe (plan «Finanzas para 2027», tanda 1.2, 2026-12-14) ─────────────────────────
import { claveDeCuotaYFactura } from "./cuotas-sin-factura";

describe("las programadas con su factura ya emitida", () => {
  // Ferretería Noelito: la cuota de diciembre de US$289, programada y sin número, y INV-98 del 1 de diciembre.
  const noelito = (cobroId: string, extra: Partial<CuotaQueRevisar> = {}) =>
    cuota(cobroId, {
      cuentaId: "noelito",
      cuenta: "Ferreteria Noelito",
      periodo: "2026-12",
      cobrada: false,
      montoEnSuMoneda: 289,
      fechaEmisionISO: null,
      fechaCobroISO: null,
      programada: true,
      ...extra,
    });
  const inv98 = factura("INV-98", "2026-12-01", 289, { fuente: "MERCURY", cuentaId: "noelito", cliente: "Ferreteria Noelito" });

  it("entra con la factura propuesta y el rótulo de programada", () => {
    const { pendientes } = armar([noelito("dic")], [inv98]);
    expect(pendientes).toHaveLength(1);
    expect(pendientes[0]).toMatchObject({ programada: true, propuesta: { numero: "INV-98" }, marca: null });
  });
  it("sin factura propuesta no entra: todavía no se factura", () => {
    expect(armar([noelito("dic")], []).pendientes).toEqual([]);
    expect(armar([noelito("dic", { montoEnSuMoneda: 300 })], [inv98]).pendientes).toEqual([]);
  });
  it("una cobrada o emitida se queda con la factura antes que una programada", () => {
    const emitida = cuota("nov", { cuentaId: "noelito", cuenta: "Ferreteria Noelito", periodo: "2026-12", cobrada: false, montoEnSuMoneda: 289, fechaEmisionISO: "2026-12-20", fechaCobroISO: null });
    const { pendientes } = armar([noelito("dic"), emitida], [inv98]);
    expect(pendientes.map((c) => [c.cobroId, c.propuesta?.numero ?? null])).toEqual([["nov", "INV-98"]]);
  });
  it("«No es esta factura» no se le vuelve a proponer", () => {
    const lista = armarCuotasSinFactura({
      cuotas: [noelito("dic")],
      facturas: [inv98],
      anotados: new Set(),
      marcas: new Map(),
      descartadas: new Set([claveDeCuotaYFactura("dic", "inv-98")]),
    });
    expect(lista.pendientes).toEqual([]);
  });
  it("una factura que ya anota otra cuota no se le propone", () => {
    expect(armar([noelito("dic")], [inv98], { anotados: ["INV-98"] }).pendientes).toEqual([]);
  });
  it("a una programada no se le propone una factura de meses antes (a una cobrada sí)", () => {
    const deJulio = factura("INV-60", "2026-07-01", 289, { fuente: "MERCURY", cuentaId: "noelito", cliente: "Ferreteria Noelito" });
    expect(armar([noelito("dic")], [deJulio]).pendientes).toEqual([]);
    const cobrada = cuota("dic-c", { cuentaId: "noelito", cuenta: "Ferreteria Noelito", periodo: "2026-12", montoEnSuMoneda: 289, fechaEmisionISO: null, fechaCobroISO: "2026-12-20" });
    expect(armar([cobrada], [deJulio]).pendientes[0]!.propuesta?.numero).toBe("INV-60");
  });
});
