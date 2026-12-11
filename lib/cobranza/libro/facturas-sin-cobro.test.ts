/**
 * La conciliación de las facturas sin cobro (2026-12-11). Los casos son las formas reales que salieron del simulacro
 * contra producción: Corrugando 0221, Ecoquintas 0216, Juanva 0197, Librería 0346, Larce 0383, IIA 0380, RC 0384, kölbi
 * 0375, Smarteam Consultora LLC 0385.
 */
import { describe, expect, it } from "vitest";
import { claveSuelta } from "@/lib/cobranza/empresas-parecidas";
import {
  clasificarFacturasSinCobro,
  loSeguro,
  porQueNoEsVenta,
  type CuentaParaConciliar,
  type CuotaParaConciliar,
  type EntradaDeConciliacion,
  type FacturaParaConciliar,
  type NoVenta,
} from "./facturas-sin-cobro";

const NO_VENTA: NoVenta = {
  sociedades: [
    { nombre: "CR Smarteam", cedula: "3101813655", claves: ["CR Smarteam", "CR SMARTEAM SOCIEDAD ANONIMA", "smarteam s.a"].map(claveSuelta) },
    { nombre: "Smarteam Consultora LLC", cedula: "38-4365364", claves: ["Smarteam Consultora LLC", "smarteam consultora"].map(claveSuelta) },
  ],
  aliados: ["hubspot"],
};

const factura = (x: Partial<FacturaParaConciliar> & Pick<FacturaParaConciliar, "numero" | "fecha" | "neto">): FacturaParaConciliar => ({
  fuente: "ODOO",
  id: x.numero,
  moneda: "USD",
  total: x.neto,
  pagada: true,
  impaga: false,
  estado: "pagada",
  cliente: "CLIENTE SOCIEDAD ANONIMA",
  cuentaId: "c1",
  cuentaPorNombre: null,
  empresaSinCuenta: null,
  ...x,
});

let n = 0;
const cuota = (x: Partial<CuotaParaConciliar> & Pick<CuotaParaConciliar, "periodo" | "monto">): CuotaParaConciliar => ({
  id: `q${++n}`,
  cuentaId: "c1",
  servicio: "Sitio web",
  fechaProgramada: `${x.periodo}-15`,
  fechaEmision: null,
  moneda: "USD",
  estado: "PROGRAMADO",
  numeroFactura: null,
  ...x,
});

const entrada = (
  facturas: FacturaParaConciliar[],
  cuotas: CuotaParaConciliar[],
  opts: { cuentas?: Record<string, CuentaParaConciliar>; vivos?: string[] } = {},
): EntradaDeConciliacion => ({
  facturas,
  cuotas,
  cuentas: new Map(Object.entries(opts.cuentas ?? { c1: { nombre: "Cliente", servicios: ["Sitio web"] } })),
  existeElNumero: (num) => (opts.vivos ?? []).includes(num),
  noVenta: NO_VENTA,
});

describe("la conciliación de las facturas sin cobro", () => {
  it("A: la cuota cobrada del mismo mes y monto, sin número, es la suya (Corrugando 0221)", () => {
    const q = cuota({ periodo: "2026-03", monto: 2100, estado: "COBRADO", fechaEmision: "2026-03-15" });
    const [k] = clasificarFacturasSinCobro(entrada([factura({ numero: "FAC/2026/0221", fecha: "2026-03-04", neto: 2100 })], [q]));
    expect(k.grupo).toBe("A");
    expect(k.cuotas.map((c) => c.id)).toEqual([q.id]);
    /* Ya estaba facturada: solo recibe el número, no se le cambia la fecha. */
    expect(loSeguro([k])).toEqual([{ cobroId: q.id, numeroFactura: "FAC/2026/0221" }]);
  });

  it("A: una factura que suma exacto dos cuotas (Ecoquintas 0216: 1.300 + 1.880)", () => {
    const qs = [cuota({ periodo: "2026-02", monto: 1300, estado: "COBRADO" }), cuota({ periodo: "2026-03", monto: 1880, estado: "COBRADO" })];
    const [k] = clasificarFacturasSinCobro(entrada([factura({ numero: "FAC/2026/0216", fecha: "2026-02-16", neto: 3180 })], [cuota({ periodo: "2026-01", monto: 150 }), ...qs]));
    expect(k.grupo).toBe("A");
    expect(k.cuotas.map((c) => c.monto).sort()).toEqual([1300, 1880]);
  });

  it("una cuota sin facturar recibe también la fecha de la factura", () => {
    const q = cuota({ periodo: "2026-12", monto: 289 });
    const ks = clasificarFacturasSinCobro(entrada([factura({ fuente: "MERCURY", numero: "INV-98", fecha: "2026-12-01", neto: 289, pagada: false, impaga: true })], [q]));
    expect(loSeguro(ks)).toEqual([{ cobroId: q.id, numeroFactura: "INV-98", fechaEmision: "2026-12-01" }]);
  });

  it("con duda: cobrada en Nexus e impaga allá es un choque (Juanva)", () => {
    const [k] = clasificarFacturasSinCobro(
      entrada([factura({ numero: "FAC/2026/0197", fecha: "2026-01-16", neto: 500, pagada: false, impaga: true, estado: "sin pagar" })], [cuota({ periodo: "2026-01", monto: 500, estado: "COBRADO" })]),
    );
    expect(k.grupo).toBe("A_DUDA");
    expect(k.porque).toContain("choque");
    expect(loSeguro([k])).toEqual([]);
  });

  it("con duda: una cuota que calza con dos facturas no es de ninguna", () => {
    const ks = clasificarFacturasSinCobro(
      entrada(
        [factura({ numero: "FAC/2026/0001", fecha: "2026-03-01", neto: 500 }), factura({ numero: "FAC/2026/0002", fecha: "2026-03-20", neto: 500 })],
        [cuota({ periodo: "2026-03", monto: 500 })],
      ),
    );
    expect(ks.map((k) => k.grupo)).toEqual(["A_DUDA", "A_DUDA"]);
    expect(ks[0].porque).toContain("también con otra factura");
  });

  it("con duda: la cuota cargada con el IVA (Librería Internacional 0346)", () => {
    const [k] = clasificarFacturasSinCobro(
      entrada([factura({ numero: "FAC/2026/0346", fecha: "2026-09-10", neto: 2350, total: 2655.5 })], [cuota({ periodo: "2026-09", monto: 2655.5, estado: "COBRADO" })]),
    );
    expect(k.grupo).toBe("A_DUDA");
    expect(k.porque).toContain("IVA");
  });

  it("con duda: la cuota anota un número que no existe y la factura no está emparejada (Larce 0383)", () => {
    const [k] = clasificarFacturasSinCobro(
      entrada(
        [factura({ numero: "FAC/2026/0383", fecha: "2026-10-30", neto: 1750, cuentaId: null, cuentaPorNombre: "c1" })],
        [cuota({ periodo: "2026-10", monto: 1750, estado: "COBRADO", numeroFactura: "00100001010000000357" })],
      ),
    );
    expect(k.grupo).toBe("A_DUDA");
    expect(k.porque).toContain("00100001010000000357");
    expect(k.porque).toContain("emparejar");
  });

  it("una cuota que ya anota una factura que existe no se toma", () => {
    const [k] = clasificarFacturasSinCobro(
      entrada([factura({ numero: "FAC/2026/0380", fecha: "2026-10-28", neto: 60 })], [cuota({ periodo: "2026-10", monto: 60, numeroFactura: "FAC/2026/0381", fechaEmision: "2026-10-28" })], {
        vivos: ["FAC/2026/0381"],
      }),
    );
    /* IIA: dos facturas de US$60 el mismo día y una sola cuota. */
    expect(k.grupo).toBe("B");
    expect(k.deMas).toBe(true);
    expect(k.porque).toContain("FAC/2026/0381");
  });

  it("B: la serie de cuotas se cortó antes del mes de la factura (RC Inmobiliaria 0384)", () => {
    const [k] = clasificarFacturasSinCobro(
      entrada([factura({ numero: "FAC/2026/0384", fecha: "2026-10-30", neto: 580 })], [cuota({ periodo: "2026-09", monto: 580, numeroFactura: "FAC/2026/0342", fechaEmision: "2026-09-08" })], {
        vivos: ["FAC/2026/0342"],
      }),
    );
    expect(k.grupo).toBe("B");
    expect(k.deMas).toBeUndefined();
    expect(k.porque).toContain("llegan hasta 2026-09");
  });

  it("B: la cuenta solo tiene la facturación importada (kölbi 0375)", () => {
    const [k] = clasificarFacturasSinCobro(
      entrada([factura({ numero: "FAC/2026/0375", fecha: "2026-10-21", neto: 11541249.95, moneda: "CRC" })], [], {
        cuentas: { c1: { nombre: "kölbi", servicios: ["Facturación importada de Odoo (USD)", "Facturación importada de Odoo (CRC)"] } },
      }),
    );
    expect(k.grupo).toBe("B");
    expect(k.porque).toContain("Facturación importada");
  });

  it("C: sin cuenta, con la empresa o sin ella, y la cuenta sin servicios", () => {
    const ks = clasificarFacturasSinCobro(
      entrada(
        [
          factura({ numero: "FAC/2026/0371", fecha: "2026-10-14", neto: 153000, moneda: "CRC", cuentaId: null }),
          factura({ numero: "FAC/2026/0372", fecha: "2026-10-14", neto: 100, cuentaId: null, empresaSinCuenta: "Agrikova" }),
          factura({ numero: "FAC/2026/0373", fecha: "2026-10-14", neto: 100, cuentaId: "c2" }),
        ],
        [],
        { cuentas: { c2: { nombre: "Sin servicios", servicios: [] } } },
      ),
    );
    expect(ks.map((k) => k.grupo)).toEqual(["C", "C", "C"]);
    expect(ks[0].porque).toContain("no existe en Nexus");
    expect(ks[1].porque).toContain("Agrikova existe");
    expect(ks[2].porque).toContain("ningún servicio");
  });

  it("D: en cero, a un aliado y entre empresas (la sociedad que mejor calza)", () => {
    expect(porQueNoEsVenta({ neto: 0, cliente: "CEMACO INTERNACIONAL" }, NO_VENTA)).toContain("en cero");
    expect(porQueNoEsVenta({ neto: 6000, cliente: "HubSpot, Inc" }, NO_VENTA)).toContain("aliado");
    expect(porQueNoEsVenta({ neto: 8387, cliente: "Smarteam Consultora LLC" }, NO_VENTA)).toContain("a Smarteam Consultora LLC");
    expect(porQueNoEsVenta({ neto: 15000, cliente: "CR Smarteam S.A - 3101813655" }, NO_VENTA)).toContain("a CR Smarteam");
    /* «3-101-721431» es la cédula de un cliente (RC Inmobiliaria), no de una sociedad nuestra. */
    expect(porQueNoEsVenta({ neto: 580, cliente: "3-101-721431 SOCIEDAD ANONIMA" }, NO_VENTA)).toBeNull();
  });

  it("una cuota lejos de la factura (más de 62 días) no calza", () => {
    const [k] = clasificarFacturasSinCobro(entrada([factura({ numero: "FAC/2026/0298", fecha: "2026-06-15", neto: 1620 })], [cuota({ periodo: "2026-03", monto: 1620 })]));
    expect(k.grupo).toBe("B");
  });
});
