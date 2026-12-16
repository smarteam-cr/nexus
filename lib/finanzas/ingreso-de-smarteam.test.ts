import { describe, expect, it } from "vitest";
import type { CuentaConComision, DetalleDePartner } from "@/lib/cobranza/comision-hubspot";
import {
  DEFINICION_DEL_INGRESO,
  OTRAS_MEDIDAS,
  armarIngresoDelAnio,
  facturasYaCargadasEnElIngreso,
  ingresoDelCliente,
  pagoMasCercano,
  repartirComisionesDeHubspot,
} from "./ingreso-de-smarteam";

const cuenta = (id: string, clientId: string | null, comisionMensual: number, ventaDesde: string | null = null): CuentaConComision => ({
  id,
  nombre: clientId ?? id,
  clientId,
  comisionMensual,
  moneda: "USD",
  gestionada: true,
  ventaDesde,
});

describe("La definición del ingreso de Smarteam", () => {
  it("dice qué suma y qué no: servicio facturado más comisiones, sin licencias", () => {
    expect(DEFINICION_DEL_INGRESO).toMatch(/servicio/);
    expect(DEFINICION_DEL_INGRESO).toMatch(/comisiones de aliados/);
    expect(DEFINICION_DEL_INGRESO).toMatch(/sin las licencias/);
  });
  it("explica en qué se diferencia cada otra medida (servicio solo, con licencias, el punto de equilibrio y lo vendido)", () => {
    expect(OTRAS_MEDIDAS.map((m) => m.medida)).toEqual([
      "Solo el servicio facturado",
      "Lo facturado con licencias",
      "Lo facturado del Punto de equilibrio",
      "Lo vendido",
    ]);
    for (const m of OTRAS_MEDIDAS) expect(m.enQueSeDiferencia.length).toBeGreaterThan(30);
  });
});

describe("El pago de HubSpot de una fecha", () => {
  it("el 15 de un mes de pago es ese pago; uno movido unos días cae en el más cercano", () => {
    expect(pagoMasCercano("2026-11-15")?.trimestre).toBe("jul–sep 2026");
    expect(pagoMasCercano("2026-11-13")?.fecha).toBe("2026-11-15");
    expect(pagoMasCercano("2026-08-30")?.fecha).toBe("2026-08-15");
  });
  it("una fecha lejos de todo pago no tiene pago", () => {
    expect(pagoMasCercano("2026-06-30")).toBeNull();
  });
});

describe("El reparto de la comisión de HubSpot por cuenta", () => {
  it("reparte cada pago en proporción a lo que Partner proyecta de cada cuenta, y la suma es el pago", () => {
    const r = repartirComisionesDeHubspot([{ fecha: "2026-11-15", monto: 1000, detalle: null }], [cuenta("a", "kolbi", 300), cuenta("b", "otra", 100)]);
    expect(r.total).toBe(1000);
    expect(r.porCuenta.get("kolbi")!.monto).toBe(750);
    expect(r.porCuenta.get("otra")!.monto).toBe(250);
  });

  it("una venta que empezó en el último mes del trimestre pesa un solo mes", () => {
    // jul–sep: la de «nueva» empezó en septiembre, cuenta un mes de tres.
    const r = repartirComisionesDeHubspot([{ fecha: "2026-11-15", monto: 400, detalle: null }], [cuenta("a", "vieja", 100), cuenta("b", "nueva", 300, "2026-09-10")]);
    expect(r.porCuenta.get("vieja")!.monto).toBe(200);
    expect(r.porCuenta.get("nueva")!.monto).toBe(200);
  });

  it("con el estimado guardado con el pago, manda ese (no la copia de hoy)", () => {
    const detalle: DetalleDePartner = {
      calculadoEn: "2026-11-14T12:00:00Z",
      trimestre: "jul–sep 2026",
      meses: ["2026-07", "2026-08", "2026-09"],
      mensual: 100,
      cuentas: [{ id: "x", nombre: "Guardada", clientId: "guardada", meses: 3, mensual: 100, aporte: 300 }],
    };
    const r = repartirComisionesDeHubspot([{ fecha: "2026-11-15", monto: 500, detalle }], [cuenta("a", "de-hoy", 999)]);
    expect([...r.porCuenta.keys()]).toEqual(["guardada"]);
    expect(r.porCuenta.get("guardada")!.monto).toBe(500);
  });

  it("una cuenta guardada sin cliente que hoy sí lo tiene va con su cliente, no partida en otra fila", () => {
    const detalle: DetalleDePartner = {
      calculadoEn: "2026-11-14T12:00:00Z",
      trimestre: "jul–sep 2026",
      meses: ["2026-07", "2026-08", "2026-09"],
      mensual: 100,
      cuentas: [{ id: "a", nombre: "Plastimex SA", clientId: null, meses: 3, mensual: 100, aporte: 300 }],
    };
    const r = repartirComisionesDeHubspot([{ fecha: "2026-11-15", monto: 500, detalle }], [cuenta("a", "plastimex", 10)]);
    expect([...r.porCuenta.keys()]).toEqual(["plastimex"]);
  });

  it("una cuenta de Partner sin cliente en Nexus va por su nombre; sin cuentas con comisión, el pago queda sin repartir", () => {
    const r = repartirComisionesDeHubspot([{ fecha: "2026-11-15", monto: 100, detalle: null }], [cuenta("a", null, 50)]);
    expect(r.porCuenta.get("partner:a")!.monto).toBe(100);
    const vacio = repartirComisionesDeHubspot([{ fecha: "2026-11-15", monto: 100, detalle: null }], []);
    expect(vacio.total).toBe(0);
    expect(vacio.sinRepartir).toBe(100);
  });
});

describe("El ingreso del año, por cliente", () => {
  const hubspot = repartirComisionesDeHubspot([{ fecha: "2026-11-15", monto: 200, detalle: null }], [cuenta("a", "kolbi", 1)]);
  const ingreso = armarIngresoDelAnio({
    documentos: [
      { clientId: "kolbi", cliente: "kölbi", facturado: { servicio: 300, licencias: 700 } },
      { clientId: null, cliente: "Razón Social S.A.", facturado: { servicio: 60, licencias: 0 } },
      { clientId: null, cliente: "razon social s.a.", facturado: { servicio: 40, licencias: 0 } }, // la misma, por el nombre
      { clientId: "multi", cliente: "Multiquimica", facturado: { servicio: 500, licencias: 0 } },
      { clientId: "multi", cliente: "Multiquimica", facturado: { servicio: -100, licencias: 0 } }, // una nota de crédito resta
      { clientId: "multi", cliente: "Multiquimica", facturado: null }, // sin tasa de su mes o de otro año: no suma
    ],
    comisiones: 250,
    comisionesEstimadas: 60,
    hubspot,
    nombres: new Map([["kolbi", "kölbi"]]),
  });

  it("ingreso = servicio + todas las comisiones confirmadas; las licencias y las estimadas no entran", () => {
    expect(ingreso.servicio).toBe(800);
    expect(ingreso.licencias).toBe(700);
    expect(ingreso.comisiones).toBe(250);
    expect(ingreso.ingreso).toBe(1050);
    expect(ingreso.comisionesEstimadas).toBe(60);
    expect(ingreso.comisionesDeHubspot).toBe(200);
    expect(ingreso.comisionesSinCliente).toBe(50);
  });

  it("cada cliente suma su servicio y su comisión de HubSpot, y su parte es del ingreso (con las otras medidas al lado)", () => {
    const k = ingresoDelCliente(ingreso, "kolbi")!;
    expect(k).toMatchObject({ servicio: 300, comisionDeHubspot: 200, ingreso: 500, licencias: 700 });
    expect(k.parte).toBe(47.6); // 500 / 1050
    expect(k.parteSoloServicio).toBe(37.5); // 300 / 800
    expect(k.parteConLicencias).toBe(66.7); // 1000 / 1500
    expect(ingreso.clientes.map((c) => c.cliente)).toEqual(["kölbi", "Multiquimica", "Razón Social S.A."]);
  });

  it("los primeros se cuentan sobre el ingreso (con las comisiones que no son de nadie en el total)", () => {
    expect(ingreso.primeros["1"]).toBe(47.6);
    expect(ingreso.primeros["3"]).toBe(95.2); // 1000 / 1050: falta lo de otros aliados
  });

  it("lo de HubSpot nunca pasa del total de comisiones, ni en el total ni en cada cliente: las partes no pasan del 100 %", () => {
    const dos = repartirComisionesDeHubspot([{ fecha: "2026-11-15", monto: 400, detalle: null }], [cuenta("a", "kolbi", 3), cuenta("b", "biz", 1)]);
    const raro = armarIngresoDelAnio({ documentos: [], comisiones: 100, comisionesEstimadas: 0, hubspot: dos, nombres: new Map() });
    expect(raro.comisionesDeHubspot).toBe(100);
    expect(raro.comisionesSinCliente).toBe(0);
    expect(raro.clientes.map((c) => [c.clientId, c.comisionDeHubspot, c.parte])).toEqual([
      ["kolbi", 75, 75],
      ["biz", 25, 25],
    ]);
    expect(raro.clientes.reduce((n, c) => n + c.parte, 0)).toBeLessThanOrEqual(100);
  });

  it("sin las comisiones del año (quien no tiene la Caja), lo de HubSpot de cada cliente no se recorta", () => {
    const sinCaja = armarIngresoDelAnio({ documentos: [], comisiones: null, comisionesEstimadas: 0, hubspot, nombres: new Map() });
    expect(ingresoDelCliente(sinCaja, "kolbi")!.comisionDeHubspot).toBe(200);
  });

  it("una factura cuya plata ya está en una comisión o un ingreso variable no suma al servicio: va aparte (la regla de INV67)", () => {
    const r = armarIngresoDelAnio({
      documentos: [
        { clientId: "atom", cliente: "Atom Chat", numero: "FAC/2026/0300", facturado: { servicio: 1000, licencias: 0 }, yaCargadaEn: "la comisión de Atom Chat de nov 2026" },
        { clientId: "multi", cliente: "Multiquimica", numero: "FAC/2026/0301", periodo: "2026-11", facturado: { servicio: 500, licencias: 0 }, yaCargadaEn: null },
        { clientId: "multi", cliente: "Multiquimica", numero: "NC/2026/0002", periodo: "2026-11", facturado: { servicio: -100, licencias: 0 } },
      ],
      comisiones: 1000,
      comisionesEstimadas: 0,
      hubspot: repartirComisionesDeHubspot([], []),
      nombres: new Map(),
    });
    // Sin la regla daba 2.400: los 1.000 de la comisión, dos veces.
    expect(r.ingreso).toBe(1400);
    expect(r.servicio).toBe(400);
    // El mes, con la misma regla: sin la factura de la comisión y con la nota de crédito restando.
    expect(r.servicioPorMes).toEqual({ "2026-11": 400 });
    expect(r.yaCargadas).toEqual({ total: 1000, facturas: [{ numero: "FAC/2026/0300", cliente: "Atom Chat", monto: 1000, en: "la comisión de Atom Chat de nov 2026" }] });
    expect(r.clientes.map((c) => c.cliente)).toEqual(["Multiquimica"]);
  });
});

describe("las facturas que el ingreso no suma porque ya están en otro lado (la regla de INV67)", () => {
  const doc = (id: string, numero: string, clase: "SERVICIO" | "POR_CONFIRMAR" | "NO_ES_VENTA" | "COMISION", fuente = "ODOO") => ({ id, fuente, numero, clase });
  const numeros = {
    deComisiones: new Map([["FAC/2026/0300", "la comisión de Atom Chat de noviembre de 2026"], ["FAC/2026/0410", "la comisión de Cooby de octubre de 2026"]]),
    deIngresosVariables: new Map([["FAC/2026/0370", "el ingreso variable «MDF de HubSpot» de agosto de 2026"], ["FAC/2026/0300", "el ingreso variable «MDF de Atom» de noviembre de 2026"]]),
  };
  const docs = [
    doc("1", "FAC/2026/0300", "POR_CONFIRMAR"),
    doc("2", "FAC/2026/0370 ", "SERVICIO"),
    doc("3", "FAC/2026/0410", "SERVICIO"),
    doc("4", "FAC/2026/0500", "SERVICIO"),
    doc("5", "FAC/2026/0371", "NO_ES_VENTA"),
  ];

  it("cuenta las por confirmar y las de un ingreso variable, con dónde está cada una", () => {
    const r = facturasYaCargadasEnElIngreso(docs, numeros, new Set());
    expect([...r.keys()]).toEqual(["1", "2", "3"]);
    expect(r.get("1")).toBe("el ingreso variable «MDF de Atom» de noviembre de 2026 y en la comisión de Atom Chat de noviembre de 2026");
    expect(r.get("2")).toBe("el ingreso variable «MDF de HubSpot» de agosto de 2026");
  });

  it("no saca una anulada en Odoo: su nota de crédito ya la cancela", () => {
    const r = facturasYaCargadasEnElIngreso(docs, numeros, new Set(["FAC/2026/0410 "]));
    expect([...r.keys()]).toEqual(["1", "2"]);
    // Una de Mercury con el mismo número no es la anulada de Odoo.
    expect([...facturasYaCargadasEnElIngreso([doc("9", "FAC/2026/0410", "SERVICIO", "MERCURY")], numeros, new Set(["FAC/2026/0410"])).keys()]).toEqual(["9"]);
  });
});
