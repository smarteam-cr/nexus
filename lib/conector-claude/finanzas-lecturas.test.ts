import { describe, expect, it } from "vitest";
import {
  queHacerConElSaldo,
  calzaElMonto,
  cuentaDeCobroPorNombre,
  diasPromedioDePago,
  diarioDeLaCuenta,
  mensajeDeVariasDeCobro,
  monto,
  montosPorMoneda,
  nombraAUnaPropia,
  recurrentePorTipo,
  sumarPorMoneda,
  tipoDeLineaDeOdoo,
  tipoDeMovimientoDeMercury,
  vendidoPorCliente,
  ventasSinTipo,
  type CuentaDeCobro,
} from "./finanzas-lecturas";

describe("los montos llevan su moneda y nunca se suman entre monedas", () => {
  it("como los escribe Cobranza", () => {
    expect(monto(1000, "USD")).toBe("US$1.000");
    expect(monto(23126343, "CRC")).toBe("₡23.126.343");
    expect(monto(-1500.5, "USD")).toBe("−US$1.500,50");
  });

  it("por moneda, dólares primero, y «nada» si no hay nada", () => {
    expect(montosPorMoneda({ CRC: 500000, USD: 1000 })).toBe("US$1.000 y ₡500.000");
    expect(montosPorMoneda({ USD: 0.001 })).toBe("nada");
    expect(montosPorMoneda({})).toBe("nada");
  });

  it("suma cada moneda por su lado", () => {
    expect(sumarPorMoneda([{ monto: 0.1, moneda: "USD" }, { monto: 0.2, moneda: "USD" }, { monto: 100, moneda: "CRC" }])).toEqual({ USD: 0.3, CRC: 100 });
  });
});

describe("lo recurrente del mes por tipo (la regla de la meta de MRR)", () => {
  it("suma los cobros del mes por tipo; sin cobro este mes no suma; proyecto y licencia van aparte", () => {
    const r = recurrentePorTipo([
      { tipo: "HOSTING", confirmado: true, cobrosDelMes: [{ monto: 100, moneda: "USD" }] },
      { tipo: "HOSTING", confirmado: false, cobrosDelMes: [{ monto: 50, moneda: "USD" }, { monto: 1000, moneda: "CRC" }] },
      { tipo: "IMPLEMENTACION_RECURRENTE", confirmado: true, cobrosDelMes: [{ monto: 900, moneda: "USD" }] },
      { tipo: "SMARTFLOW", confirmado: true, cobrosDelMes: [] },
      { tipo: "LICENCIA", confirmado: true, cobrosDelMes: [{ monto: 300, moneda: "USD" }] },
    ]);
    expect(r.porTipo.map((g) => [g.tipo, g.servicios, g.sinConfirmar, g.porMoneda])).toEqual([
      ["IMPLEMENTACION_RECURRENTE", 1, 0, { USD: 900 }],
      ["HOSTING", 2, 1, { USD: 150, CRC: 1000 }],
    ]);
    expect(r.otros.map((g) => g.tipo)).toEqual(["LICENCIA"]);
    expect(r.sinCobroEsteMes).toBe(1);
  });
});

describe("lo vendido: a clientes nuevos o a los que ya lo eran (la regla de las comisiones)", () => {
  const primera = new Map([
    ["a", "2025-03-01"],
    ["b", "2026-05-10"],
  ]);
  it("HubSpot manda; si no lo dice, la primera venta de la empresa es cliente nuevo", () => {
    const r = vendidoPorCliente(
      [
        { clientId: "a", fecha: "2026-02-01", monto: 1000, moneda: "USD", tipoDeNegocio: null }, // ya era cliente desde 2025
        { clientId: "b", fecha: "2026-05-10", monto: 500, moneda: "USD", tipoDeNegocio: null }, // su primera venta
        { clientId: "b", fecha: "2026-08-01", monto: 200, moneda: "USD", tipoDeNegocio: "NUEVO" }, // HubSpot dice nuevo
        { clientId: "c", fecha: "2026-09-01", monto: 300, moneda: "USD", tipoDeNegocio: "expansion" },
        { clientId: null, fecha: "2026-09-02", monto: 70, moneda: "CRC", tipoDeNegocio: null },
      ],
      primera,
    );
    expect(r.nuevo).toEqual({ USD: 700 });
    expect(r.yaCliente).toEqual({ USD: 1300 });
    expect(r.sinEmpresa).toEqual({ CRC: 70 });
    expect(r.ventas).toEqual({ nuevo: 2, yaCliente: 2, sinEmpresa: 1 });
    expect(r.deducidas).toBe(2);
    // Sin tipo: las dos deducidas y la sin empresa, que tampoco lo tiene (decía «2 de 5»).
    expect(r.sinTipo).toBe(3);
  });

  it("las ventas sin tipo: cuáles son, qué cuenta Nexus mientras tanto y por qué, de la más grande a la más chica", () => {
    const venta = (trato: string, clientId: string | null, fecha: string, monto: number, tipoDeNegocio: string | null, sinMonto = false) => ({
      trato, clientId, fecha, monto, moneda: "USD", tipoDeNegocio, sinMonto, cliente: clientId, vendedor: "Marco Salas", enHubspot: null,
    });
    const r = ventasSinTipo(
      [
        venta("Renovación", "a", "2026-02-01", 1000, null),
        venta("Primera", "b", "2026-05-10", 5000, null),
        venta("Marcada", "b", "2026-08-01", 9000, "NUEVO"),
        venta("Sin monto", "a", "2026-09-01", 0, null, true),
        venta("Huérfana", null, "2026-09-02", 70, null),
      ],
      primera,
    );
    expect(r.map((v) => v.trato)).toEqual(["Primera", "Renovación", "Huérfana", "Sin monto"]);
    expect(r[0]).toMatchObject({ nexusCuenta: "cliente nuevo", porque: "Es la primera venta ganada de la empresa." });
    expect(r[1]).toMatchObject({ nexusCuenta: "ya era cliente", porque: "La primera venta ganada de la empresa fue el 2025-03-01." });
    expect(r[2].nexusCuenta).toBe("no se puede deducir");
  });
});

describe("qué es cada movimiento de un banco", () => {
  const propias = ["Smarteam", "Smart Team Consulting S.A."];
  const mov = (o: Partial<Parameters<typeof tipoDeMovimientoDeMercury>[0]>) => ({
    monto: -10,
    estado: "sent",
    tipo: "outgoingPayment",
    contraparteNombre: null,
    conTarjeta: false,
    esDeCliente: false,
    ...o,
  });

  it("Mercury: pago de cliente, traslado entre cuentas propias, lo del banco o pago nuestro (con los nombres reales)", () => {
    expect(tipoDeMovimientoDeMercury(mov({ monto: 500, esDeCliente: true }), propias)).toBe("COBRO");
    expect(tipoDeMovimientoDeMercury(mov({ tipo: "internalTransfer", contraparteNombre: "Mercury Savings ••8685" }), propias)).toBe("TRASLADO");
    expect(tipoDeMovimientoDeMercury(mov({ tipo: "other", monto: 3936.96, contraparteNombre: "Mercury Checking ••6736" }), propias)).toBe("TRASLADO");
    expect(tipoDeMovimientoDeMercury(mov({ tipo: "other", monto: -1000, contraparteNombre: "Mercury Credit" }), propias)).toBe("TRASLADO");
    expect(tipoDeMovimientoDeMercury(mov({ tipo: "other", monto: 3975, contraparteNombre: "1/CR SMARTEAM SOCIEDAD ANONIMA" }), propias)).toBe("TRASLADO");
    expect(tipoDeMovimientoDeMercury(mov({ tipo: "interestPayment", monto: 0.03, contraparteNombre: "Savings Interest" }), propias)).toBe("INTERES");
    expect(tipoDeMovimientoDeMercury(mov({ tipo: "billingEngineSubscriptionFee", monto: -35, contraparteNombre: "Mercury Technologies, Inc." }), propias)).toBe("INTERES");
    expect(tipoDeMovimientoDeMercury(mov({ tipo: "cardInternationalTransactionFee", monto: -1.2, contraparteNombre: "Intl. Transaction Fee" }), propias)).toBe("INTERES");
    expect(tipoDeMovimientoDeMercury(mov({ tipo: "other", monto: 15, contraparteNombre: "Mercury IO Cashback" }), propias)).toBe("INTERES");
    // Las compras con tarjeta son pagos nuestros, aunque el comercio se llame como una empresa de la casa.
    expect(tipoDeMovimientoDeMercury(mov({ tipo: "creditCardTransaction", conTarjeta: true, contraparteNombre: "Anthropic" }), propias)).toBe("GASTO");
    expect(tipoDeMovimientoDeMercury(mov({ tipo: "creditCardTransaction", conTarjeta: true, monto: 20, contraparteNombre: "Smarteam Store" }), propias)).toBe("OTRO");
    expect(tipoDeMovimientoDeMercury(mov({ contraparteNombre: "Deel, Inc." }), propias)).toBe("GASTO");
    expect(tipoDeMovimientoDeMercury(mov({ contraparteNombre: "Wells Fargo" }), propias)).toBe("GASTO");
    expect(tipoDeMovimientoDeMercury(mov({ monto: 20, tipo: "incomingDomesticWire", contraparteNombre: "Alguien" }), propias)).toBe("OTRO");
  });

  it("Odoo (BAC): traslado si nombra a una empresa de la casa", () => {
    expect(tipoDeLineaDeOdoo({ monto: -100, referencia: "TRASPASO A SMARTEAM DOLARES", partner: null }, propias)).toBe("TRASLADO");
    expect(tipoDeLineaDeOdoo({ monto: -100, referencia: "PAGO PROVEEDOR", partner: null }, propias)).toBe("GASTO");
    expect(tipoDeLineaDeOdoo({ monto: 100, referencia: null, partner: null }, propias)).toBe("OTRO");
  });

  it("un nombre de menos de cuatro letras no cuenta como empresa de la casa", () => {
    expect(nombraAUnaPropia("pago a ST", ["ST"])).toBe(false);
    expect(nombraAUnaPropia(null, propias)).toBe(false);
  });

  it("el diario de Odoo es solo para las del BAC, por moneda", () => {
    const diarios = [
      { diario: "BAC Colones", moneda: "CRC" },
      { diario: "BAC Dolares (USD)", moneda: "USD" },
    ];
    expect(diarioDeLaCuenta({ nombre: "BAC San José Dólares", moneda: "USD" }, diarios)?.diario).toBe("BAC Dolares (USD)");
    expect(diarioDeLaCuenta({ nombre: "BAC San Jose", moneda: "CRC" }, diarios)?.diario).toBe("BAC Colones");
    expect(diarioDeLaCuenta({ nombre: "Banco de Costa Rica (colones)", moneda: "CRC" }, diarios)).toBeNull();
  });
});

describe("la cuenta de Cobranza por su nombre", () => {
  const cuentas: CuentaDeCobro[] = [
    { id: "cf1", clientId: "c1", nombre: "RC Inmobiliaria", tipo: "INTERNACIONAL" },
    { id: "cf2", clientId: "c2", nombre: "Kaizen Kapital", tipo: "INTERNACIONAL" },
    { id: "cf3", clientId: "c3", nombre: "Cemaco Costa Rica", tipo: "NACIONAL" },
    { id: "cf4", clientId: "c4", nombre: "Cemaco Ecuador", tipo: "INTERNACIONAL" },
  ];

  it("por id, por el id del cliente o por el nombre exacto", () => {
    expect(cuentaDeCobroPorNombre("cf2", cuentas)).toEqual({ tipo: "una", cuenta: cuentas[1] });
    expect(cuentaDeCobroPorNombre("c1", cuentas)).toEqual({ tipo: "una", cuenta: cuentas[0] });
    expect(cuentaDeCobroPorNombre("  kaizen   KAPITAL ", cuentas)).toEqual({ tipo: "una", cuenta: cuentas[1] });
  });

  it("por el principio de sus palabras, salvo para guardar (exacto)", () => {
    expect(cuentaDeCobroPorNombre("rc inmo", cuentas)).toEqual({ tipo: "una", cuenta: cuentas[0] });
    expect(cuentaDeCobroPorNombre("rc inmo", cuentas, { exacto: true })).toEqual({ tipo: "varias", cuentas: [cuentas[0]] });
    expect(cuentaDeCobroPorNombre("cemaco", cuentas)).toEqual({ tipo: "varias", cuentas: [cuentas[2], cuentas[3]] });
    expect(cuentaDeCobroPorNombre("Wherex", cuentas)).toEqual({ tipo: "ninguna" });
  });

  it("si para guardar no es exacta, pide confirmar con el id", () => {
    expect(mensajeDeVariasDeCobro("rc inmo", [cuentas[0]], true)).toContain("necesita la cuenta exacta");
    expect(mensajeDeVariasDeCobro("cemaco", [cuentas[2], cuentas[3]], false)).toContain("calza con 2 cuentas");
  });
});

describe("los días que tarda un cliente en pagar", () => {
  it("de la factura al cobro, en las cobradas desde la fecha; un adelanto cuenta cero", () => {
    const r = diasPromedioDePago(
      [
        { fechaEmision: "2026-10-01", fechaCobro: "2026-10-31" }, // 30
        { fechaEmision: "2026-11-01", fechaCobro: "2026-11-11" }, // 10
        { fechaEmision: "2026-12-10", fechaCobro: "2026-12-01" }, // adelanto: 0
        { fechaEmision: "2025-01-01", fechaCobro: "2025-03-01" }, // antes del corte: no cuenta
        { fechaEmision: "2026-12-01", fechaCobro: null }, // sin cobrar: no cuenta
      ],
      "2025-12-15",
    );
    expect(r).toEqual({ dias: 13, cuotas: 3, laMasLarga: 30 });
  });

  it("sin cuotas cobradas con su factura: null", () => {
    expect(diasPromedioDePago([{ fechaEmision: null, fechaCobro: "2026-12-01" }], "2025-12-15")).toEqual({ dias: null, cuotas: 0, laMasLarga: null });
  });
});

describe("buscar una factura por su monto", () => {
  it("con o sin impuestos, con 0,1 % de holgura (o una unidad)", () => {
    expect(calzaElMonto(2800, 2477.88, 2800)).toBe(true);
    expect(calzaElMonto(2812.5, 2800)).toBe(false);
    expect(calzaElMonto(2812.5, 2812.5, 3178.13)).toBe(true);
    expect(calzaElMonto(20_796_460, 20_796_460.17)).toBe(true);
    expect(calzaElMonto(20_796_460, 20_700_000)).toBe(false);
    expect(calzaElMonto(45, 45.9)).toBe(true);
    expect(calzaElMonto(45, 47)).toBe(false);
    expect(calzaElMonto(500, -500)).toBe(true); // una nota de crédito, por su monto
  });
});

describe("finanzas_cargar_saldo: qué hace con el saldo pedido", () => {
  const base = { hoy: "2026-12-15", fecha: "2026-12-01", esDeMercury: false, anterior: null, monto: 1000 };
  it("un día que no llegó no se carga", () => {
    expect(queHacerConElSaldo({ ...base, fecha: "2026-12-16" })).toBe("futura");
    expect(queHacerConElSaldo({ ...base, fecha: "2026-12-15" })).toBe("guardar");
  });
  it("Mercury no se carga a mano (lo trae la copia diaria)", () => {
    expect(queHacerConElSaldo({ ...base, esDeMercury: true })).toBe("de-mercury");
  });
  it("con otro saldo ese día, no lo pisa sin reemplazar", () => {
    expect(queHacerConElSaldo({ ...base, anterior: 900 })).toBe("pide-reemplazar");
    expect(queHacerConElSaldo({ ...base, anterior: 900, reemplazar: true })).toBe("guardar");
  });
  it("con el mismo saldo no escribe: no pisa quién lo cargó ni su nota", () => {
    expect(queHacerConElSaldo({ ...base, anterior: 1000 })).toBe("igual");
    expect(queHacerConElSaldo({ ...base, anterior: 1000.004, reemplazar: true })).toBe("igual");
  });
});
