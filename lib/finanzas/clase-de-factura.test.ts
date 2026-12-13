/**
 * lib/finanzas/clase-de-factura.test.ts — la clase de cada factura (plan «Finanzas sin diferencias», punto 11 ›
 * «Clasificar»): cada clase, la factura de un aliado con su comisión, la que no tiene cuenta y que lo confirmado por una
 * persona gana sobre la propuesta. Los casos son las facturas reales de 2026 del punto 5 del plan.
 */
import { describe, expect, it } from "vitest";
import {
  aliadoQueNombra,
  clasificarFactura,
  desdeQueAnioLaLista,
  normalizarNumero,
  repartirEnLineas,
  type ContextoDeLasClases,
  type FacturaParaClasificar,
} from "./clase-de-factura";

const CTX: ContextoDeLasClases = {
  sociedades: [
    { id: "cr", alias: ["cr smarteam", "smarteam sociedad anonima", "smarteam s.a"] },
    { id: "llc", alias: ["smarteam consult", "smarteam consultora", "smarteam consultoria"] },
    { id: "fly", alias: ["flywheel", "flywheel centroamerica"] },
  ],
  facturasDeComisiones: new Set(["FAC/2026/0222", "INV-88", "FAC/2026/0411"]),
  aliados: [{ nombre: "HubSpot" }, { nombre: "Atom Chat" }, { nombre: "ICE" }],
  licencias: [
    // kölbi por Publimark: 34,7 % de servicio en colones, desde enero de 2026.
    { cuentaId: "publimark", moneda: "CRC", desde: "2026-01-01", hasta: null, montoContrato: 1000, montoServicio: 347 },
    { cuentaId: "mccann", moneda: "USD", desde: "2026-03-01", hasta: "2026-12-31", montoContrato: 1000, montoServicio: 165 },
  ],
};

const f = (extra: Partial<FacturaParaClasificar> = {}): FacturaParaClasificar => ({
  fuente: "ODOO",
  numero: "FAC/2026/0333",
  periodo: "2026-09",
  moneda: "USD",
  monto: 45,
  cuentaId: "electrocaribe",
  nombreDelCliente: "ELECTROCARIBE S.A.",
  ...extra,
});

describe("clasificarFactura", () => {
  it("una factura con cuenta y sin contrato de licencia es servicio (Electrocaribe FAC/2026/0333)", () => {
    expect(clasificarFactura(f(), CTX)).toMatchObject({ clase: "SERVICIO", parteDeServicio: 1, propuesta: null, confirmada: null });
  });

  it("en cero no es venta (FAC/2026/0393 de Cemaco)", () => {
    expect(clasificarFactura(f({ numero: "FAC/2026/0393", monto: 0 }), CTX)).toMatchObject({ clase: "NO_ES_VENTA", motivoNoEsVenta: "EN_CERO", parteDeServicio: 0 });
  });

  it("a una empresa de Smarteam no es venta: entre sociedades (FAC/2026/0385 a la LLC, INV-81 a CR)", () => {
    expect(clasificarFactura(f({ numero: "FAC/2026/0385", monto: 8387, nombreDelCliente: "Smarteam Consultora LLC", cuentaId: null }), CTX)).toMatchObject({
      clase: "NO_ES_VENTA",
      motivoNoEsVenta: "ENTRE_SOCIEDADES",
    });
    expect(clasificarFactura(f({ fuente: "MERCURY", numero: "INV-81", monto: 15000, nombreDelCliente: "CR Smarteam S.A - 3101813655" }), CTX).clase).toBe("NO_ES_VENTA");
  });

  it("la factura de un aliado con su comisión cargada es comisión: cuenta una vez (Fruitpoint, Duorentan, Alpiña)", () => {
    for (const numero of ["FAC/2026/0222", "inv-88 ", "FAC/2026/0411"]) {
      expect(clasificarFactura(f({ numero, cuentaId: null, nombreDelCliente: "FRUITPOINT DE COSTA RICA" }), CTX)).toMatchObject({ clase: "COMISION", parteDeServicio: 0 });
    }
  });

  it("el número en las comisiones gana sobre el nombre del aliado: la factura de su comisión no queda por confirmar", () => {
    // Si se invierte el orden, la factura de la comisión queda por confirmar y cuenta como servicio además de la comisión.
    const c = clasificarFactura(f({ numero: "FAC/2026/0411", cuentaId: "hubspot", nombreDelCliente: "HubSpot, Inc" }), CTX);
    expect(c).toMatchObject({ clase: "COMISION", propuesta: null, motivoPorConfirmar: null });
  });

  it("una factura a un aliado sin comisión queda por confirmar, con la propuesta «comisión» (HubSpot FAC/2026/0370)", () => {
    const c = clasificarFactura(f({ numero: "FAC/2026/0370", monto: 6000, cuentaId: "hubspot", nombreDelCliente: "HubSpot, Inc" }), CTX);
    expect(c).toMatchObject({ clase: "POR_CONFIRMAR", motivoPorConfirmar: "A_UN_ALIADO", propuesta: "COMISION", parteDeServicio: 1 });
    expect(c.porque).toContain("HubSpot");
  });

  it("sin cuenta en Nexus queda por confirmar y cuenta como servicio mientras tanto (Agrikova)", () => {
    const c = clasificarFactura(f({ numero: "FAC/2026/0358", moneda: "CRC", monto: 28500, cuentaId: null, nombreDelCliente: "AGRIKOVA SOCIEDAD ANONIMA" }), CTX);
    expect(c).toMatchObject({ clase: "POR_CONFIRMAR", motivoPorConfirmar: "SIN_CUENTA", propuesta: "SERVICIO", parteDeServicio: 1 });
    expect(repartirEnLineas(c, 100)).toEqual({ servicio: 100, licencias: 0, comisiones: 0, noEsVenta: 0 });
  });

  it("con contrato de licencia vigente en el mes y la moneda de la factura, se parte con la proporción del contrato", () => {
    const c = clasificarFactura(f({ numero: "FAC/2026/0375", moneda: "CRC", monto: 11541250, cuentaId: "publimark", periodo: "2026-10" }), CTX);
    expect(c).toMatchObject({ clase: "SERVICIO_Y_LICENCIA", parteDeServicio: 0.347 });
    expect(repartirEnLineas(c, 1000)).toEqual({ servicio: 347, licencias: 653, comisiones: 0, noEsVenta: 0 });
  });

  it("el contrato rige según el mes de la FACTURA y en su moneda: fuera de eso es servicio", () => {
    expect(clasificarFactura(f({ cuentaId: "mccann", periodo: "2026-02" }), CTX).clase).toBe("SERVICIO"); // antes de marzo
    expect(clasificarFactura(f({ cuentaId: "mccann", periodo: "2026-03" }), CTX).clase).toBe("SERVICIO_Y_LICENCIA");
    expect(clasificarFactura(f({ cuentaId: "publimark", moneda: "USD" }), CTX).clase).toBe("SERVICIO"); // el contrato es en colones
  });

  it("con dos contratos que rigen, manda el primero de la lista: el de la propuesta ganada va antes que la carga a mano", () => {
    const ctx: ContextoDeLasClases = {
      ...CTX,
      licencias: [
        { cuentaId: "publimark", moneda: "CRC", desde: "2026-06-01", hasta: null, montoContrato: 1000, montoServicio: 500 },
        ...CTX.licencias,
      ],
    };
    expect(clasificarFactura(f({ cuentaId: "publimark", moneda: "CRC", periodo: "2026-07" }), ctx).parteDeServicio).toBe(0.5);
    expect(clasificarFactura(f({ cuentaId: "publimark", moneda: "CRC", periodo: "2026-05" }), ctx).parteDeServicio).toBe(0.347);
  });

  it("lo confirmado por una persona gana sobre la propuesta, sobre la licencia y sobre lo que decide Nexus", () => {
    const persona = { clase: "LICENCIA" as const, por: "alex@smarteam.test", en: "2026-12-13T10:00:00Z" };
    const sinCuenta = clasificarFactura(f({ cuentaId: null }), CTX, persona);
    expect(sinCuenta).toMatchObject({ clase: "LICENCIA", parteDeServicio: 0, confirmada: persona, propuesta: null });
    expect(repartirEnLineas(sinCuenta, 100)).toEqual({ servicio: 0, licencias: 100, comisiones: 0, noEsVenta: 0 });
    expect(clasificarFactura(f({ monto: 0 }), CTX, { ...persona, clase: "SERVICIO" })).toMatchObject({ clase: "SERVICIO", parteDeServicio: 1 });
    expect(clasificarFactura(f(), CTX, { ...persona, clase: "NO_ES_VENTA" })).toMatchObject({ clase: "NO_ES_VENTA", motivoNoEsVenta: "CONFIRMADO" });
  });

  it("una nota de crédito se clasifica con las mismas reglas y resta en su línea", () => {
    const c = clasificarFactura(f({ numero: "NC/2026/0004", monto: -2100, cuentaId: "publimark", moneda: "CRC" }), CTX);
    expect(c.clase).toBe("SERVICIO_Y_LICENCIA");
    expect(repartirEnLineas(c, -1000)).toEqual({ servicio: -347, licencias: -653, comisiones: 0, noEsVenta: 0 });
  });
});

describe("aliadoQueNombra y normalizarNumero", () => {
  it("reconoce al aliado por palabra entera y no por pedazos; un nombre de tres letras no alcanza", () => {
    expect(aliadoQueNombra("HubSpot, Inc", CTX.aliados)).toBe("HubSpot");
    expect(aliadoQueNombra("Atom Chat INC", CTX.aliados)).toBe("Atom Chat");
    expect(aliadoQueNombra("HubSpotters S.A.", CTX.aliados)).toBeNull();
    expect(aliadoQueNombra("INSTITUTO COSTARRICENSE DE ELECTRICIDAD (ICE)", CTX.aliados)).toBeNull();
  });

  it("la lista de por confirmar sigue con el año que se cierra de enero a marzo", () => {
    expect(desdeQueAnioLaLista("2026-12-13")).toBe(2026);
    expect(desdeQueAnioLaLista("2027-01-04")).toBe(2026);
    expect(desdeQueAnioLaLista("2027-03-31")).toBe(2026);
    expect(desdeQueAnioLaLista("2027-04-01")).toBe(2027);
  });

  it("compara números sin espacios y sin importar mayúsculas", () => {
    expect(normalizarNumero(" fac/2026/0222 ")).toBe("FAC/2026/0222");
    expect(normalizarNumero(null)).toBe("");
  });
});
