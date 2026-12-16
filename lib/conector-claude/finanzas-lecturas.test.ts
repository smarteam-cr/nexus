import { describe, expect, it } from "vitest";
import { detectarDiferenciasMercury, type EstadoMercury, type FacturaMercuryParaCruzar } from "@/lib/cobranza/mercury/diferencias";
import { DE_LA_LINEA } from "@/lib/finanzas/conciliacion-por-documento";
import {
  queHacerConElSaldo,
  calzaElMonto,
  cuentaDeCobroPorNombre,
  aniosDeLaDeuda,
  avisoDeNoCuadra,
  deudaSinCuotaPorCliente,
  dondeEstaEnConciliacion,
  loPendientePorDocumento,
  diasPromedioDePago,
  diarioDeLaCuenta,
  facturasSinCuota,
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
  aQuienCuentaLaVenta,
  comparacionesDeLaMeta,
  faltariaSinEllas,
  listasDeMargen,
  recurrenciaQueSeCorto,
  vendidoDeLaCuenta,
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
    // Empresas, no ventas: «b» compró dos veces como nueva y cuenta una.
    expect(r.empresas).toEqual({ nuevas: 1, yaClientes: 2, enLasDos: 0, ventasNuevasSinEmpresa: 0 });
    // Una empresa con su primera venta y una expansión el mismo año está en los dos grupos (con su monto en cada uno) y
    // se dice; una venta «nuevo» sin empresa suma a las ventas nuevas, no a las empresas.
    const dos = vendidoPorCliente(
      [
        { clientId: "b", fecha: "2026-05-10", monto: 500, moneda: "USD", tipoDeNegocio: null },
        { clientId: "b", fecha: "2026-09-10", monto: 100, moneda: "USD", tipoDeNegocio: "EXPANSION" },
        { clientId: null, fecha: "2026-09-12", monto: 80, moneda: "USD", tipoDeNegocio: "NUEVO" },
      ],
      primera,
    );
    expect(dos.ventas).toEqual({ nuevo: 2, yaCliente: 1, sinEmpresa: 0 });
    expect(dos.empresas).toEqual({ nuevas: 1, yaClientes: 1, enLasDos: 1, ventasNuevasSinEmpresa: 1 });
    expect(dos.yaCliente).toEqual({ USD: 100 });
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

  it("una venta en colones va después de las en dólares, aunque su número sea más grande; las sin monto, al final", () => {
    const venta = (trato: string, monto: number, moneda: string, sinMonto = false) => ({
      trato, clientId: "b", fecha: "2026-05-10", monto, moneda, tipoDeNegocio: null, sinMonto, cliente: "b", vendedor: null, enHubspot: null,
    });
    const r = ventasSinTipo([venta("Colones", 2_500_000, "CRC"), venta("Sin monto", 0, "USD", true), venta("Chica", 800, "USD"), venta("Grande", 9000, "USD")], primera);
    expect(r.map((v) => v.trato)).toEqual(["Grande", "Chica", "Colones", "Sin monto"]);
  });

  it("la lista de ventas sin tipo y lo vendido cuentan cada venta con la misma regla", () => {
    const ventas = [
      { clientId: "a", fecha: "2026-02-01", monto: 1000, moneda: "USD", tipoDeNegocio: null },
      { clientId: "b", fecha: "2026-05-10", monto: 5000, moneda: "USD", tipoDeNegocio: null },
      { clientId: "c", fecha: "2026-06-10", monto: 300, moneda: "USD", tipoDeNegocio: null },
    ];
    const lista = ventasSinTipo(ventas.map((v) => ({ ...v, trato: v.clientId, sinMonto: false, cliente: v.clientId, vendedor: null, enHubspot: null })), primera);
    const vendido = vendidoPorCliente(ventas, primera);
    const nuevas = lista.filter((v) => v.nexusCuenta === "cliente nuevo").reduce((n, v) => n + v.monto, 0);
    const yaClientes = lista.filter((v) => v.nexusCuenta === "ya era cliente").reduce((n, v) => n + v.monto, 0);
    expect(vendido.nuevo.USD ?? 0).toBe(nuevas);
    expect(vendido.yaCliente.USD ?? 0).toBe(yaClientes);
    expect(aQuienCuentaLaVenta({ clientId: "a", fecha: "2026-02-01", tipoDeNegocio: "nuevo" }, primera)).toEqual({ cuenta: "nuevo", deducida: false, primera: null });
  });
});

describe("la recurrencia del camino a la meta: las cuentas que dejaron de tener cuota recurrente", () => {
  it("dice lo que cada una aporta al promedio (lo que la meta contó: sin licencia y en dólares), al mes; no la que sigue", () => {
    // kölbi: cuotas de US$13.475 y ₡34,6 millones, con la licencia adentro; la meta contó de ellas solo el servicio, en
    // dólares de su mes (US$9.000 en tres meses). El aviso nunca usa las cuotas enteras.
    const r = recurrenciaQueSeCorto(
      [
        { cuentaId: "kölbi", usd: 9000 },
        { cuentaId: "Honda", usd: 12000 },
        { cuentaId: "Vino", usd: 1880 },
        { cuentaId: "Centavos", usd: 1 },
      ],
      3,
      new Set(["Honda"]),
    );
    expect(r).toEqual([
      { cuentaId: "kölbi", alMes: 3000 },
      { cuentaId: "Vino", alMes: 626.67 },
    ]);
    // Lo que se corta nunca pasa del promedio: es parte de él.
    const promedio = (9000 + 12000 + 1880 + 1) / 3;
    expect(r.reduce((n, x) => n + x.alMes, 0)).toBeLessThan(promedio);
    expect(recurrenciaQueSeCorto([{ cuentaId: "x", usd: 10 }], 0, new Set())).toEqual([]);
  });
});

describe("el aviso «No cuadra» de una cuenta", () => {
  const base = { segunLasCuotas: "no debe nada", cuotasEnCero: true, sinCuotaSinPagar: 0, porCobrarSinCuota: 0, porCobrarEnOtroLado: 0 };
  it("una factura que ya está en un ingreso variable no se le achaca a una cuota", () => {
    const a = avisoDeNoCuadra({ ...base, porCobrarFacturas: 1250, porCobrarEnOtroLado: 1250 });
    expect(a).toMatch(/US\$1\.250 son facturas que ya están en la comisión de un aliado o en un ingreso variable/);
    expect(a).not.toMatch(/alguna cuota explica|ninguna cuota explica/);
  });
  it("separa las tres partes y el resto no incluye lo de aliados", () => {
    const a = avisoDeNoCuadra({ ...base, porCobrarFacturas: 2000, sinCuotaSinPagar: 1, porCobrarSinCuota: 500, porCobrarEnOtroLado: 300 });
    expect(a).toMatch(/De eso, US\$500 son una factura sin pagar que ninguna cuota explica/);
    expect(a).toMatch(/US\$300 son facturas que ya están/);
    expect(a).toMatch(/El resto, US\$1\.200, son facturas sin pagar que alguna cuota explica/);
  });
  it("con todo explicado por cuotas, lo dice sin hablar de facturas sin cuota", () => {
    const a = avisoDeNoCuadra({ ...base, porCobrarFacturas: 1000 });
    expect(a).toMatch(/Todo eso, US\$1\.000, son facturas sin pagar que alguna cuota explica/);
    expect(a).not.toMatch(/ninguna cuota explica/);
  });
});

describe("«si se fueron»: lo que faltaría para la meta, con la regla del camino", () => {
  const usd = (n: number) => `US$${Math.round(n)}`;
  it("con la meta lejos, lo que falta sube en lo que esas cuentas aportaban al año", () => {
    expect(faltariaSinEllas({ meta: 2300000, recurrenciaAnual: 188853, expansiones: 20000, nuevos: 35550, falta: 2055597 }, 11957, usd)).toBe("a la meta le faltarían US$143484 más");
  });
  it("con la meta cubierta por el pipeline, no dice que falta: sigue cubierta", () => {
    expect(faltariaSinEllas({ meta: 100000, recurrenciaAnual: 60000, expansiones: 50000, nuevos: 40000, falta: 0 }, 1000, usd)).toBe("la meta seguiría cubierta con el pipeline");
  });
  it("con la meta casi cubierta, solo lo que de verdad faltaría", () => {
    expect(faltariaSinEllas({ meta: 100000, recurrenciaAnual: 60000, expansiones: 30000, nuevos: 5000, falta: 5000 }, 1000, usd)).toBe("a la meta le faltarían US$12000 más");
  });
});

describe("las dos listas del margen", () => {
  const f = (clienteId: string, margen: number) => ({ clienteId, margen });
  it("las que menos dejan incluyen las que tienen horas y no ingreso (o uno negativo), y ninguna sale en las dos", () => {
    const con = [f("kolbi", 240000), f("fundauna", 32000), f("cemaco", -1242), f("vino", -263)];
    const sin = [f("smartagro", -2070), f("nota", -500)];
    const { lasQueMas, lasQueMenos } = listasDeMargen(con, sin, 3);
    expect(lasQueMas.map((x) => x.clienteId)).toEqual(["kolbi", "fundauna", "vino"]);
    expect(lasQueMenos.map((x) => x.clienteId)).toEqual(["smartagro", "cemaco", "nota"]);
  });
  it("con pocas cuentas con ingreso, las de abajo no repiten las de arriba", () => {
    const { lasQueMas, lasQueMenos } = listasDeMargen([f("a", 10), f("b", 5)], [f("c", -1)]);
    expect(lasQueMas.map((x) => x.clienteId)).toEqual(["a", "b"]);
    expect(lasQueMenos.map((x) => x.clienteId)).toEqual(["c"]);
  });
});

describe("contra qué se compara la meta", () => {
  const usd = (n: number) => `US$${Math.round(n)}`;
  const base = { primerAnio: 2026, usd };

  it("en diciembre, con la meta del año que viene: contra el cierre del año en curso, y la base incompleta no sirve", () => {
    const c = comparacionesDeLaMeta({
      ...base,
      meta: { anio: 2027, montoUsd: 2300000 },
      enCurso: { anio: 2026, facturado: 1000000, porFacturar: 150000 },
      base: { anio: 2025, usd: 400000 },
      crecimiento: 4.75,
      mesesDeLaBase: "facturas en 9 de 12 meses",
      lleva: { barra: 1000000, ingreso: 700000 },
    });
    expect(c.contraEsteAnio).toMatch(/^La meta es 100 % más que los US\$1150000 con que cerraría 2026/);
    expect(c.contraElUltimoAnio).toMatch(/no sirve de base\. Usa contraEsteAnio y dilo\.$/);
    expect(c.siLaMetaSeMidieraConElIngreso).toMatch(/2,3 veces lo que lleva 2026 hasta hoy; con el ingreso de Smarteam serían 3,3 veces/);
    expect(c.avance).toBeUndefined();
  });

  it("desde el 1 de enero, con la meta del año en curso: cuánto lleva de ella, sin «veces» contra unos días de facturas", () => {
    const c = comparacionesDeLaMeta({
      ...base,
      meta: { anio: 2027, montoUsd: 2300000 },
      enCurso: { anio: 2027, facturado: 20000, porFacturar: 230000 },
      base: { anio: 2026, usd: 1150000 },
      crecimiento: 1,
      mesesDeLaBase: "facturas en 12 de 12 meses",
      lleva: { barra: 20000, ingreso: 15000 },
    });
    expect(c.contraEsteAnio).toBeUndefined();
    expect(c.siLaMetaSeMidieraConElIngreso).toBeUndefined();
    expect(c.avance).toBe("Lleva US$20000 de los US$2300000 (1 %) con la medida de la barra; con el ingreso de Smarteam, US$15000 (1 %). Con lo programado por facturar llegaría a US$250000 (11 %), con la medida de la barra.");
    expect(c.contraElUltimoAnio).toBe("100 % más que los US$1150000 de 2026 (el último año completo, con esta misma medida).");
  });

  it("con la meta del año en curso y la base incompleta, no manda a leer una comparación que no viene", () => {
    const c = comparacionesDeLaMeta({
      ...base,
      meta: { anio: 2026, montoUsd: 1200000 },
      enCurso: { anio: 2026, facturado: 1000000, porFacturar: 150000 },
      base: { anio: 2025, usd: 400000 },
      crecimiento: 2,
      mesesDeLaBase: "facturas en 9 de 12 meses",
      lleva: { barra: 1000000, ingreso: null },
    });
    expect(c.contraEsteAnio).toBeUndefined();
    expect(c.contraElUltimoAnio).toMatch(/No hay otro año completo para comparar: dilo\.$/);
    expect(c.avance).toMatch(/^Lleva US\$1000000 de los US\$1200000 \(83 %\) con la medida de la barra\. Con lo programado/);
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

describe("las facturas que ninguna cuota nombra y lo que se debe por ellas", () => {
  const f = (numero: string, porCobrar: number, extra: Partial<{ fuente: string; esNota: boolean; cuentaId: string | null; cliente: string; fechaISO: string }> = {}) => ({
    fuente: "ODOO",
    id: `id-${numero.trim()}`,
    numero,
    esNota: false,
    porCobrar,
    cuentaId: "c-kolbi",
    cliente: "MCCANN ERICKSON CENTROAMERICANA",
    fechaISO: "2026-10-01",
    ...extra,
  });
  const docs = [
    f("FAC/2026/0415", 63000, { fechaISO: "2026-11-20" }),
    f("FAC/2026/0398 ", 38000, { fechaISO: "2026-11-02" }), // el número con espacio también calza
    f("FAC/2026/0400", 500), // una cuota la nombra
    f("FAC/2026/0232", 11541250), // anulada en Odoo
    f("NC/2026/0010", -200, { esNota: true }),
    f("INV-90", 1200, { fuente: "MERCURY", cuentaId: null, cliente: "Navis One Lab LLC", fechaISO: "2026-09-15" }),
    f("FAC/2026/0300", 0), // sin cuota pero pagada
  ];
  // Lo que Conciliación tiene pendiente (sus claves y sus líneas): la 0400 no, porque una cuota la explica; la 0232 tampoco,
  // porque Odoo la anuló y Conciliación solo lista lo vivo.
  const SIN_COBRO = ["ODOO-FACTURA-SIN-COBRO"];
  const pendiente = new Map<string, string[]>([
    ["f:id-FAC/2026/0415", SIN_COBRO],
    ["f:id-FAC/2026/0398", SIN_COBRO],
    ["f:id-NC/2026/0010", SIN_COBRO],
    ["fm:id-INV-90", ["MERCURY-SIN-CUENTA"]],
    ["f:id-FAC/2026/0300", SIN_COBRO],
    ["f:id-FAC/2026/0400", ["ODOO-COBRADO-SIN-PAGAR"]],
  ]);
  const sinCuota = facturasSinCuota(docs, pendiente);

  it("solo las que Conciliación tiene pendientes sin cobro o sin cuenta, sin las notas de crédito", () => {
    expect(sinCuota.map((x) => x.numero.trim())).toEqual(["FAC/2026/0415", "FAC/2026/0398", "INV-90", "FAC/2026/0300"]);
  });

  it("una que Conciliación no lista (la emparejó, la desestimaron o es de un cliente ignorado) no está sin cuota, tampoco si no tiene cuenta", () => {
    // La de un cliente sin cuenta que Conciliación no lista (desestimada, o «No es cliente nuestro») ya no entra sola.
    expect(facturasSinCuota([f("FAC/2026/0500", 900, { cuentaId: null, cliente: "Insider" })], new Map())).toEqual([]);
    // La clave de Mercury no se confunde con la de Odoo del mismo id.
    const deMercury = [f("INV-91", 50, { fuente: "MERCURY" })];
    expect(facturasSinCuota(deMercury, new Map([["f:id-INV-91", SIN_COBRO]]))).toEqual([]);
    expect(facturasSinCuota(deMercury, new Map([["fm:id-INV-91", ["MERCURY-FACTURA-SIN-COBRO"]]])).map((x) => x.numero)).toEqual(["INV-91"]);
    // En otra línea (cobrada en Nexus, sin pagar en Odoo) tiene su cuota: no está sin cuota, y se dice en qué línea está,
    // con la razón y el qué hacer de la pantalla.
    expect(facturasSinCuota([f("FAC/2026/0400", 500)], pendiente)).toEqual([]);
    const linea = DE_LA_LINEA["ODOO-COBRADO-SIN-PAGAR"];
    expect(linea).toBeDefined();
    expect(dondeEstaEnConciliacion(pendiente.get("f:id-FAC/2026/0400"))).toBe(`${linea!.razon} → ${linea!.queHacer}`);
    expect(dondeEstaEnConciliacion(undefined)).toMatch(/^Conciliación no tiene nada pendiente de ella: alguna cuota la explica/);
  });

  it("con las filas que arma Conciliación de verdad (el detector de Mercury): sin cobro y sin cuenta entran; la nombrada, la ignorada y la desestimada no", () => {
    const fm = (id: string, numero: string, cliente: string): FacturaMercuryParaCruzar => ({
      id,
      numero,
      invoiceDate: "2026-11-02",
      dueDate: null,
      monto: 1000,
      moneda: "USD",
      estado: "Unpaid",
      mercuryCustomerId: cliente,
      clienteNombre: cliente,
      actualizadaEn: "2026-11-02",
    });
    const estado = (marcas: EstadoMercury["marcas"] = []): EstadoMercury => ({
      facturas: [fm("m1", "INV-201", "cli-a"), fm("m2", "INV-202", "cli-a"), fm("m3", "INV-203", "cli-b"), fm("m4", "INV-204", "cli-c"), fm("m5", "INV-205", "cli-a")],
      clientes: [
        { mercuryCustomerId: "cli-a", nombre: "Visual Branding", cuentaId: "cta-a", ignorado: false },
        { mercuryCustomerId: "cli-b", nombre: "Sin cuenta", cuentaId: null, ignorado: false },
        { mercuryCustomerId: "cli-c", nombre: "No es cliente", cuentaId: null, ignorado: true },
      ],
      cuentas: [{ id: "cta-a", nombre: "Visual Branding", via: "MERCURY" }],
      // La INV-202 la nombra una cuota.
      cobros: [{ id: "c1", cuentaId: "cta-a", periodo: "2026-11", fechaProgramada: "2026-11-01", fechaEmision: "2026-11-02", monto: 1000, moneda: "USD", estado: "POR_COBRAR", numeroFactura: "INV-202" }],
      entradas: [],
      marcas,
      copiaAl: "2026-12-15",
    });
    const doc = (id: string, numero: string, cuentaId: string | null) => ({ ...f(numero, 1000, { fuente: "MERCURY", cuentaId, cliente: "x" }), id });
    const docsM = [doc("m1", "INV-201", "cta-a"), doc("m2", "INV-202", "cta-a"), doc("m3", "INV-203", null), doc("m4", "INV-204", null), doc("m5", "INV-205", "cta-a")];
    const primera = detectarDiferenciasMercury(estado());
    expect(facturasSinCuota(docsM, loPendientePorDocumento(primera)).map((x) => x.numero)).toEqual(["INV-201", "INV-203", "INV-205"]);
    // Alguien desestima la fila de la INV-205 en Conciliación: sale de la lista.
    const linea = primera.find((l) => l.codigo === "MERCURY-FACTURA-SIN-COBRO")!;
    const i = linea.items.findIndex((x) => x.fila.documentos.some((d) => d.clave === "fm:m5"));
    const marcas = linea.items[i]!.fila.documentos.map((d, k) => ({ id: `m${k}`, linea: linea.codigo, fila: linea.items[i]!.fila.clave, documento: d.clave, huella: d.huella, motivo: "No es venta", marcadaPor: "x", marcadaEn: "2026-12-15T00:00:00.000Z" }));
    expect(facturasSinCuota(docsM, loPendientePorDocumento(detectarDiferenciasMercury(estado(marcas)))).map((x) => x.numero)).toEqual(["INV-201", "INV-203"]);
  });

  it("los años de lo que nos deben: desde 2025 y al menos el anterior, para que el 1 de enero no desaparezca nada", () => {
    expect(aniosDeLaDeuda(2026, 2025)).toEqual([2025, 2026]);
    expect(aniosDeLaDeuda(2027, 2025)).toEqual([2025, 2026, 2027]);
  });

  it("las que ya están en la comisión de un aliado o en un ingreso variable van aparte: no les falta una cuota", () => {
    const d = deudaSinCuotaPorCliente(sinCuota, new Map([["c-kolbi", "kölbi"]]), new Map([["INV-90", "el ingreso variable «MDF Navis» de octubre de 2026"]]));
    expect(d.facturas).toBe(2);
    expect(d.total).toBe(101000);
    expect(d.enOtroLado).toEqual([{ numero: "INV-90", cliente: "Navis One Lab LLC", porCobrar: 1200, en: "el ingreso variable «MDF Navis» de octubre de 2026" }]);
  });

  it("lo que se debe va por cliente, solo con las sin pagar, de la que más debe a la que menos; sin cuenta, por la razón social", () => {
    const d = deudaSinCuotaPorCliente(sinCuota, new Map([["c-kolbi", "kölbi"]]));
    expect(d.facturas).toBe(3);
    expect(d.total).toBe(102200);
    expect(d.porCliente).toEqual([
      { cliente: "kölbi", cuentaId: "c-kolbi", facturas: 2, porCobrar: 101000, desde: "2026-11-02" },
      { cliente: "Navis One Lab LLC", cuentaId: null, facturas: 1, porCobrar: 1200, desde: "2026-09-15" },
    ]);
    expect(d.enOtroLado).toEqual([]);
  });
});

describe("lo vendido a una cuenta: lo firmado en HubSpot, por año de cierre", () => {
  const v = vendidoDeLaCuenta(
    [
      { trato: "KOLBI ICE | SALES HUB", fecha: "2026-03-10", monto: 108000, moneda: "USD", tipoDeNegocio: null },
      { trato: "kölbi · horas", fecha: "2026-09-01", monto: 5000, moneda: "USD", tipoDeNegocio: "EXPANSION" },
      { trato: "kölbi · sin monto", fecha: "2026-10-01", monto: null, moneda: "USD", tipoDeNegocio: "RENOVACION" },
      { trato: "kölbi 2025", fecha: "2025-06-01", monto: 1000000, moneda: "CRC", tipoDeNegocio: "NUEVO" },
    ],
    2026,
  );

  it("suma por año y por moneda, sin mezclar monedas, y cuenta las sin monto aparte", () => {
    expect(v.esteAnio).toEqual({ anio: 2026, ventas: 3, monto: "US$113.000", sinMontoEnHubspot: 1 });
    expect(v.elAnterior).toEqual({ anio: 2025, ventas: 1, monto: "₡1.000.000" });
  });

  it("las últimas, de la más nueva a la más vieja, con el tipo que dice HubSpot", () => {
    expect(v.ultimas[0]).toBe("2026-10-01 · kölbi · sin monto · sin monto en HubSpot · renovación");
    expect(v.ultimas[2]).toBe("2026-03-10 · KOLBI ICE | SALES HUB · US$108.000 · sin tipo en HubSpot");
  });
});
