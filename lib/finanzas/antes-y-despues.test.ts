/**
 * El antes y después de lo facturado y lo cobrado (plan «Finanzas sin diferencias», paso 6). Las cinco piezas tienen
 * que sumar exacto la diferencia de cada mes, y cada cuota o factura queda en su pieza con su nombre.
 */
import { describe, expect, it } from "vitest";
import { armarAntesYDespues, montoConFacturas, parteQueCuenta, PIEZAS, type CuotaDeHoy, type EntradaAntesYDespues } from "./antes-y-despues";
import type { DocumentoDelAnio, DocumentosDelAnio, MesDeDocumentos } from "./documentos";

const P = (m: number) => `2026-${String(m).padStart(2, "0")}`;

function mesVacio(periodo: string): MesDeDocumentos {
  return {
    periodo,
    facturado: { servicio: 0, licencias: 0, comisiones: 0, noEsVenta: 0 },
    porConfirmar: 0,
    cobrado: { servicio: 0, licencias: 0, comisiones: 0 },
    pagadoSinConciliar: 0,
    porCobrar: 0,
    pagadoSinFecha: 0,
    pagosQueNoSonCobrado: 0,
    cobradoConDiaAproximado: { servicio: 0, licencias: 0, comisiones: 0 },
  };
}

function doc(numero: string, fechaISO: string, servicio: number, extra: Partial<DocumentoDelAnio> = {}): DocumentoDelAnio {
  return {
    fuente: "ODOO",
    id: `id-${numero}`,
    numero,
    cliente: `Cliente de ${numero}`,
    cuentaId: "c1",
    esNota: servicio < 0,
    fechaISO,
    moneda: "USD",
    neto: servicio,
    clase: "SERVICIO",
    porque: "",
    confirmada: false,
    facturado: { servicio, licencias: 0, comisiones: 0, noEsVenta: 0 },
    cobradoEnElAnio: 0,
    porCobrar: 0,
    pagadoSinFecha: 0,
    conDiaAproximado: [],
    ...extra,
  };
}

/** Los documentos del año con los meses armados desde los documentos (como lo hace documentos.ts). */
function documentosDe(documentos: DocumentoDelAnio[], cobradoPorMes: Record<string, number> = {}): DocumentosDelAnio {
  const meses = Array.from({ length: 12 }, (_, i) => mesVacio(P(i + 1)));
  for (const d of documentos) {
    if (!d.facturado) continue;
    const m = meses[Number(d.fechaISO.slice(5, 7)) - 1]!;
    m.facturado.servicio += d.facturado.servicio;
    m.facturado.licencias += d.facturado.licencias;
    m.pagadoSinFecha += d.pagadoSinFecha;
  }
  for (const [p, v] of Object.entries(cobradoPorMes)) meses[Number(p.slice(5, 7)) - 1]!.cobrado.servicio = v;
  return { anio: 2026, moneda: "USD", meses, total: { ...mesVacio("") }, documentos, sinTasa: 0 };
}

const cuota = (cobroId: string, periodo: string, monto: number, numeroFactura: string | null, cobrada = true): CuotaDeHoy => ({
  cobroId,
  cuenta: `Cuenta ${cobroId}`,
  numeroFactura,
  periodo,
  cobrada,
  monto,
});

/** «Hoy» como lo da el reporte: la suma de las cuotas por mes. */
function hoyDe(cuotas: CuotaDeHoy[]) {
  const facturado = Array(12).fill(0) as number[];
  for (const c of cuotas) facturado[Number(c.periodo.slice(5, 7)) - 1] += c.monto ?? 0;
  return { facturado, cobrado: Array(12).fill(0) as number[] };
}

function armar(cuotas: CuotaDeHoy[], documentos: DocumentoDelAnio[], extra: Partial<EntradaAntesYDespues> = {}) {
  return armarAntesYDespues({
    anio: 2026,
    conLicencias: false,
    hoy: hoyDe(cuotas),
    cuotas,
    documentos: documentosDe(documentos),
    numerosDeOtroAnio: new Map(),
    ...extra,
  });
}

const sumaDePiezas = (p: Record<string, number>) => Math.round(PIEZAS.reduce((s, k) => s + p[k]!, 0) * 100) / 100;

describe("armarAntesYDespues · las cinco piezas", () => {
  it("una cuota sin factura resta en A, en el mes en que cuenta hoy", () => {
    const r = armar([cuota("a", P(3), 1000, null)], []);
    const marzo = r.meses[2]!.facturado;
    expect(marzo.piezas.A).toBe(-1000);
    expect(marzo.detalle.A[0]!.texto).toContain("sin número de factura");
    expect(marzo.diferencia).toBe(-1000);
  });

  it("una cuota con un número que no está en las copias también es A, y lo dice", () => {
    const r = armar([cuota("a", P(3), 500, "IINV-78")], []);
    expect(r.meses[2]!.facturado.piezas.A).toBe(-500);
    expect(r.meses[2]!.facturado.detalle.A[0]!.texto).toContain("IINV-78");
  });

  it("una factura sin cuota suma en B, y una nota de crédito sin cuota resta", () => {
    const r = armar([], [doc("FAC/1", "2026-05-10", 800), doc("NC/1", "2026-05-20", -300)]);
    const mayo = r.meses[4]!.facturado;
    expect(mayo.piezas.B).toBe(500);
    expect(mayo.detalle.B.map((l) => l.monto).sort()).toEqual([-300, 800]);
    expect(mayo.detalle.B.find((l) => l.monto < 0)!.texto).toContain("Nota de crédito");
  });

  it("una cuota cobrada en otro mes que su factura: C resta en el mes de hoy, D suma en el de la factura", () => {
    const r = armar([cuota("a", P(4), 1200, "FAC/2")], [doc("FAC/2", "2026-02-15", 1200)]);
    expect(r.meses[3]!.facturado.piezas.C).toBe(-1200);
    expect(r.meses[1]!.facturado.piezas.D).toBe(1200);
    expect(r.meses[3]!.facturado.diferencia).toBe(-1200);
    expect(r.meses[1]!.facturado.diferencia).toBe(1200);
    expect(r.total.facturado.diferencia).toBe(0);
  });

  it("montos distintos van a E, en el mes de la factura", () => {
    const r = armar([cuota("a", P(6), 1000, "FAC/3")], [doc("FAC/3", "2026-06-01", 1130)]);
    expect(r.meses[5]!.facturado.piezas.E).toBe(130);
    expect(r.meses[5]!.facturado.detalle.E[0]!.texto).toContain("FAC/3");
  });

  it("una factura que cubre varias cuotas de meses distintos: C y D por cada una, E por lo que no calza", () => {
    const cuotas = [cuota("a", P(7), 500, "fac/4"), cuota("b", P(8), 500, "FAC/4"), cuota("c", P(9), 400, "FAC/4")];
    const r = armar(cuotas, [doc("FAC/4", "2026-07-01", 1500)]);
    expect(r.meses[7]!.facturado.piezas.C).toBe(-500);
    expect(r.meses[8]!.facturado.piezas.C).toBe(-400);
    expect(r.meses[6]!.facturado.piezas.D).toBe(900);
    expect(r.meses[6]!.facturado.piezas.E).toBe(100);
  });

  it("una cuota amarrada a una factura de otro año sale de este año (C), sin D", () => {
    const r = armar([cuota("a", P(1), 900, "FAC/2025/0100")], [], { numerosDeOtroAnio: new Map([["FAC/2025/0100", "2025-12"]]) });
    expect(r.meses[0]!.facturado.piezas.C).toBe(-900);
    expect(r.meses[0]!.facturado.piezas.A).toBe(0);
    expect(r.meses[0]!.facturado.detalle.C[0]!.texto).toContain("diciembre de 2025");
  });

  it("las piezas suman exacto la diferencia de cada mes y del año", () => {
    const cuotas = [
      cuota("a", P(1), 1000, null),
      cuota("b", P(2), 700, "FAC/10"),
      cuota("c", P(3), 333.33, "FAC/11"),
      cuota("d", P(3), 0, "FAC/12"),
      cuota("e", P(5), 250, "INV-9"),
    ];
    const docs = [doc("FAC/10", "2026-01-31", 700), doc("FAC/11", "2026-03-02", 333.34), doc("FAC/12", "2026-03-05", 50), doc("FAC/13", "2026-11-11", 2000)];
    const r = armar(cuotas, docs);
    for (const m of r.meses) expect(sumaDePiezas(m.facturado.piezas)).toBe(m.facturado.diferencia);
    expect(sumaDePiezas(r.total.facturado.piezas)).toBe(r.total.facturado.diferencia);
  });

  it("si el reporte de hoy no calza al centavo con las cuotas, el resto va a E, a la vista", () => {
    const cuotas = [cuota("a", P(2), 1000, "FAC/20")];
    const hoy = hoyDe(cuotas);
    hoy.facturado[1] = 1000.42;
    const r = armar(cuotas, [doc("FAC/20", "2026-02-01", 1000)], { hoy });
    const feb = r.meses[1]!.facturado;
    expect(feb.piezas.E).toBe(-0.42);
    expect(feb.detalle.E.at(-1)!.texto).toContain("Redondeo");
    expect(sumaDePiezas(feb.piezas)).toBe(feb.diferencia);
  });

  it("una cuota sin tasa (monto null) no se cuenta en ninguna pieza", () => {
    const r = armar([{ ...cuota("a", P(2), 0, null), monto: null }], []);
    expect(r.meses[1]!.facturado.piezas.A).toBe(0);
  });
});

describe("armarAntesYDespues · licencias y lo cobrado", () => {
  it("sin licencias, con facturas cuenta solo el servicio; con licencias, el ingreso entero", () => {
    const d = doc("FAC/30", "2026-04-01", 600, { facturado: { servicio: 600, licencias: 400, comisiones: 0, noEsVenta: 0 } });
    expect(montoConFacturas(d, false)).toBe(600);
    expect(montoConFacturas(d, true)).toBe(1000);
    expect(armar([], [d]).meses[3]!.facturado.conFacturas).toBe(600);
    expect(armar([], [d], { conLicencias: true }).meses[3]!.facturado.conFacturas).toBe(1000);
  });

  it("lo pagado sin fecha va en el mes de su factura y solo con la parte que cuenta", () => {
    const d = doc("FAC/31", "2026-09-10", 600, { facturado: { servicio: 600, licencias: 400, comisiones: 0, noEsVenta: 0 }, pagadoSinFecha: 1000 });
    expect(parteQueCuenta(d, false)).toBeCloseTo(0.6);
    const r = armarAntesYDespues({
      anio: 2026,
      conLicencias: false,
      hoy: { facturado: Array(12).fill(0), cobrado: Array(12).fill(0) },
      cuotas: [],
      documentos: documentosDe([d]),
      numerosDeOtroAnio: new Map(),
    });
    expect(r.meses[8]!.cobrado.pagadoSinFecha).toBe(600);
    expect(r.meses[8]!.cobrado.sinFecha[0]!.texto).toContain("FAC/31");
  });

  it("la diferencia de lo cobrado no cuenta lo pagado sin fecha", () => {
    const r = armarAntesYDespues({
      anio: 2026,
      conLicencias: false,
      hoy: { facturado: Array(12).fill(0), cobrado: [0, 0, 5000, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
      cuotas: [],
      documentos: documentosDe([doc("FAC/40", "2026-03-01", 4000, { pagadoSinFecha: 4000 })], { [P(3)]: 1000 }),
      numerosDeOtroAnio: new Map(),
    });
    const marzo = r.meses[2]!.cobrado;
    expect(marzo.conFacturas).toBe(1000);
    expect(marzo.pagadoSinFecha).toBe(4000);
    expect(marzo.diferencia).toBe(-4000);
  });
});

describe("lo cobrado con el día aproximado (15 dic)", () => {
  it("va en lo cobrado del mes del vencimiento, se nombra factura por factura y suma en su columna", () => {
    const minec = doc("INV-10", "2026-01-26", 23_687.25, { fuente: "MERCURY", cliente: "Ministerio de Economía", conDiaAproximado: [{ periodo: P(1), servicio: 23_687.25, licencias: 0 }] });
    const r = armarAntesYDespues({
      anio: 2026,
      conLicencias: false,
      hoy: { facturado: Array(12).fill(0), cobrado: Array(12).fill(0) },
      cuotas: [],
      documentos: documentosDe([minec], { [P(1)]: 23_687.25 }),
      numerosDeOtroAnio: new Map(),
    });
    expect(r.meses[0]!.cobrado).toMatchObject({ conFacturas: 23_687.25, conDiaAproximado: 23_687.25, pagadoSinFecha: 0 });
    expect(r.meses[0]!.cobrado.diaAproximado).toEqual([{ texto: "INV-10 · Ministerio de Economía: el día es su vencimiento", monto: 23_687.25 }]);
    expect(r.total.cobrado.conDiaAproximado).toBe(23_687.25);
    expect(r.meses[1]!.cobrado.diaAproximado).toEqual([]);
  });
});
