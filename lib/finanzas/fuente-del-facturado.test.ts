/**
 * La fuente en FACTURAS (plan «Finanzas sin diferencias», paso 8): las filas que el reporte le pasa al motor salen de los
 * documentos con la misma regla que la columna «con facturas» del antes y después.
 */
import { describe, expect, it } from "vitest";
import type { DocumentoDelAnio, DocumentosDelAnio, MesDeDocumentos } from "./documentos";
import { calcularEquilibrio } from "./equilibrio";
import { parteQueCuenta } from "./antes-y-despues";
import {
  cobradoConDiaAproximadoQueCuenta,
  estaVencida,
  facturadoQueCuenta,
  ingresosDeLasFacturas,
  LICENCIAS_CON_FACTURAS,
  pagadoSinFechaQueCuenta,
  saldoQueCuenta,
  SERVICIO_CON_FACTURAS,
} from "./fuente-del-facturado";

const LINEAS = { servicio: 0, licencias: 0, comisiones: 0, noEsVenta: 0 };
function mes(periodo: string, extra: Partial<MesDeDocumentos> = {}): MesDeDocumentos {
  return {
    periodo,
    facturado: { ...LINEAS },
    porConfirmar: 0,
    cobrado: { servicio: 0, licencias: 0, comisiones: 0 },
    pagadoSinConciliar: 0,
    porCobrar: 0,
    pagadoSinFecha: 0,
    pagosQueNoSonCobrado: 0,
    cobradoConDiaAproximado: { servicio: 0, licencias: 0, comisiones: 0 },
    ...extra,
  };
}
function doc(id: string, extra: Partial<DocumentoDelAnio> = {}): DocumentoDelAnio {
  return {
    fuente: "ODOO",
    id,
    numero: `FAC/${id}`,
    cliente: "Cliente",
    cuentaId: "c1",
    esNota: false,
    fechaISO: "2026-03-10",
    moneda: "USD",
    neto: 0,
    clase: "SERVICIO",
    porque: "",
    confirmada: false,
    facturado: { ...LINEAS },
    cobradoEnElAnio: 0,
    porCobrar: 0,
    pagadoSinFecha: 0,
    conDiaAproximado: [],
    ...extra,
  };
}
const docs = (meses: MesDeDocumentos[], documentos: DocumentoDelAnio[] = []): DocumentosDelAnio => ({
  anio: 2026,
  moneda: "USD",
  meses,
  total: mes("total"),
  documentos,
  sinTasa: 0,
});

describe("ingresosDeLasFacturas", () => {
  const anio = docs(
    [
      mes("2026-03", { facturado: { servicio: 1000, licencias: 500, comisiones: 300, noEsVenta: 80 }, cobrado: { servicio: 200, licencias: 100, comisiones: 300 } }),
      mes("2026-04", { cobrado: { servicio: 700, licencias: 0, comisiones: 0 } }),
    ],
    [doc("a", { facturado: { servicio: 1000, licencias: 500, comisiones: 0, noEsVenta: 0 }, porCobrar: 600 })],
  );

  it("solo el servicio cuando el reporte cuenta solo el servicio; nunca las comisiones ni lo que no es venta", () => {
    const filas = ingresosDeLasFacturas({ documentos: anio, conLicencias: false, vencimientos: new Map(), hoyISO: "2026-12-13" });
    expect(filas).toEqual([
      { periodo: "2026-03", tipo: "FACTURADO", monto: 1000, moneda: "USD", tipoServicio: SERVICIO_CON_FACTURAS },
      { periodo: "2026-03", tipo: "PAGO", monto: 200, moneda: "USD", tipoServicio: SERVICIO_CON_FACTURAS },
      { periodo: "2026-04", tipo: "PAGO", monto: 700, moneda: "USD", tipoServicio: SERVICIO_CON_FACTURAS },
      { periodo: "2026-03", tipo: "SALDO", monto: 400, moneda: "USD", tipoServicio: SERVICIO_CON_FACTURAS, enPlazo: false },
    ]);
  });

  it("con el ingreso entero, también la licencia", () => {
    const filas = ingresosDeLasFacturas({ documentos: anio, conLicencias: true, vencimientos: new Map([["a", "2026-12-31"]]), hoyISO: "2026-12-13" });
    const de = (tipo: string, k: string) => filas.filter((f) => f.tipo === tipo && f.tipoServicio === k).reduce((s, f) => s + f.monto, 0);
    expect(de("FACTURADO", LICENCIAS_CON_FACTURAS)).toBe(500);
    expect(de("PAGO", LICENCIAS_CON_FACTURAS)).toBe(100);
    expect(de("SALDO", SERVICIO_CON_FACTURAS)).toBe(400);
    expect(de("SALDO", LICENCIAS_CON_FACTURAS)).toBe(200);
    expect(filas.filter((f) => f.tipo === "SALDO").every((f) => f.enPlazo === true)).toBe(true);
  });

  it("el motor da lo de la columna «con facturas»: lo facturado en su mes y lo cobrado en el día del pago", () => {
    const r = calcularEquilibrio([], ingresosDeLasFacturas({ documentos: anio, conLicencias: false, vencimientos: new Map(), hoyISO: "2026-12-13" }), {
      anio: 2026,
      hoyISO: "2026-12-13",
    });
    expect(r.meses[2]!.facturado).toBe(1000);
    expect(r.meses[2]!.cobrado).toBe(200);
    expect(r.meses[2]!.porCobrar).toBe(400);
    expect(r.meses[3]!.facturado).toBe(0);
    expect(r.meses[3]!.cobrado).toBe(700);
  });
});

describe("saldoQueCuenta y estaVencida", () => {
  it("una factura de otro año (sin facturado del año) o sin saldo no deja saldo", () => {
    expect(saldoQueCuenta(doc("x", { facturado: null, porCobrar: 100 }), true)).toEqual({ servicio: 0, licencias: 0 });
    expect(saldoQueCuenta(doc("x", { facturado: { ...LINEAS, servicio: 10 }, porCobrar: 0 }), true)).toEqual({ servicio: 0, licencias: 0 });
  });
  it("reparte el saldo con la misma parte que el antes y después", () => {
    const d = doc("x", { facturado: { servicio: 600, licencias: 300, comisiones: 100, noEsVenta: 0 }, porCobrar: 500 });
    const s = saldoQueCuenta(d, true);
    expect(s).toEqual({ servicio: 300, licencias: 150 });
    expect(s.servicio + s.licencias).toBeCloseTo(500 * parteQueCuenta(d, true), 6);
    expect(saldoQueCuenta(d, false).servicio).toBeCloseTo(500 * parteQueCuenta(d, false), 6);
  });
  it("lo pagado sin el día del pago se cuenta aparte, con la misma parte", () => {
    const documentos = [
      doc("a", { facturado: { servicio: 800, licencias: 200, comisiones: 0, noEsVenta: 0 }, pagadoSinFecha: 500 }),
      doc("b", { facturado: { ...LINEAS, servicio: 100 }, pagadoSinFecha: 0 }),
    ];
    expect(pagadoSinFechaQueCuenta({ documentos }, false)).toBe(400);
    expect(pagadoSinFechaQueCuenta({ documentos }, true)).toBe(500);
  });
  it("lo cobrado con el día aproximado se dice aparte, con la licencia solo si el reporte la cuenta (15 dic)", () => {
    const documentos = [
      doc("a", { conDiaAproximado: [{ periodo: "2026-01", servicio: 300, licencias: 100 }, { periodo: "2026-02", servicio: 50, licencias: 0 }] }),
      doc("b"),
    ];
    expect(cobradoConDiaAproximadoQueCuenta({ documentos }, false)).toBe(350);
    expect(cobradoConDiaAproximadoQueCuenta({ documentos }, true)).toBe(450);
  });
  it("sin fecha de vencimiento, vence el día de la factura", () => {
    expect(estaVencida({ fechaISO: "2026-12-01" }, null, "2026-12-13")).toBe(true);
    expect(estaVencida({ fechaISO: "2026-12-13" }, null, "2026-12-13")).toBe(false);
    expect(estaVencida({ fechaISO: "2026-12-01" }, "2026-12-20", "2026-12-13")).toBe(false);
  });
});

describe("facturadoQueCuenta: lo facturado de un documento que es venta (tanda F)", () => {
  const doc = (servicio: number, licencias: number, comisiones = 0, noEsVenta = 0) => ({ facturado: { servicio, licencias, comisiones, noEsVenta } });
  it("el servicio y, si cuentan, las licencias; nunca las comisiones ni lo que no es venta", () => {
    expect(facturadoQueCuenta(doc(600, 400), false)).toBe(600);
    expect(facturadoQueCuenta(doc(600, 400), true)).toBe(1000);
    expect(facturadoQueCuenta(doc(0, 0, 300), true)).toBe(0);
    expect(facturadoQueCuenta(doc(0, 0, 0, 500), true)).toBe(0);
  });
  it("de otro año o sin tasa, null", () => {
    expect(facturadoQueCuenta({ facturado: null }, true)).toBeNull();
  });
});
