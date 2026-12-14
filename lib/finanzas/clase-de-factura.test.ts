/**
 * lib/finanzas/clase-de-factura.test.ts — la clase de cada factura (plan «Finanzas sin diferencias», punto 11 ›
 * «Clasificar»): cada clase, la factura de un aliado con su comisión, la que no tiene cuenta y que lo confirmado por una
 * persona gana sobre la propuesta. Los casos son las facturas reales de 2026 del punto 5 del plan. Desde el 13 dic, «toda
 * factura cuenta una vez»: la factura cuyo número está en una comisión (en `facturaAliado` o escrito en el concepto) o en
 * un ingreso variable queda por confirmar con «Comisión» o «No es venta» primero y el porqué (Nexus propone, una persona
 * confirma), y lo dudoso de un cliente con comisiones propone «Comisión».
 */
import { describe, expect, it } from "vitest";
import {
  aliadoQueNombra,
  claveDelCliente,
  clasificarFactura,
  desdeQueAnioLaLista,
  facturasQueCuentanDosVeces,
  normalizarNumero,
  numerosEnElTexto,
  repartirEnLineas,
  type ContextoDeLasClases,
  type FacturaParaClasificar,
} from "./clase-de-factura";
import { numerosYaCargados } from "./numeros-ya-cargados";

const CTX: ContextoDeLasClases = {
  sociedades: [
    { id: "cr", alias: ["cr smarteam", "smarteam sociedad anonima", "smarteam s.a"] },
    { id: "llc", alias: ["smarteam consult", "smarteam consultora", "smarteam consultoria"] },
    { id: "fly", alias: ["flywheel", "flywheel centroamerica"] },
  ],
  facturasDeComisiones: new Map([
    ["FAC/2026/0222", "la comisión de Fruitpoint de marzo de 2026"],
    ["INV-88", "la comisión de Duorentan de octubre de 2026"],
    ["FAC/2026/0411", "la comisión de Alpiña de noviembre de 2026"],
  ]),
  facturasDeIngresosVariables: new Map(),
  clientesConComisiones: new Set(),
  clientesConIngresosVariables: new Set(),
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
  clienteClave: null,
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

  it("la factura de una comisión cargada queda por confirmar, con «Comisión» primero y dónde está (Fruitpoint, Duorentan, Alpiña)", () => {
    for (const numero of ["FAC/2026/0222", "inv-88 ", "FAC/2026/0411"]) {
      const c = clasificarFactura(f({ numero, cuentaId: null, nombreDelCliente: "FRUITPOINT DE COSTA RICA" }), CTX);
      expect(c).toMatchObject({ clase: "POR_CONFIRMAR", motivoPorConfirmar: "EN_UNA_COMISION", propuesta: "COMISION", parteDeServicio: 1 });
    }
    expect(clasificarFactura(f({ numero: "FAC/2026/0222", cuentaId: null }), CTX).porque).toBe(
      "Está en la comisión de Fruitpoint de marzo de 2026: si es la misma plata, es una comisión.",
    );
    // Confirmada como Nexus propone, cuenta una vez, como comisión.
    const alex = { clase: "COMISION" as const, por: "alex@smarteam.test", en: "2026-12-13T10:00:00Z" };
    expect(clasificarFactura(f({ numero: "FAC/2026/0222", cuentaId: null }), CTX, alex)).toMatchObject({ clase: "COMISION", parteDeServicio: 0 });
  });

  it("el número en una comisión gana sobre el nombre del aliado y sobre la cuenta: el porqué dice cuál comisión", () => {
    // Si se invierte el orden, la factura de la comisión sale «¿es una comisión?» sin decir cuál, o como servicio.
    const c = clasificarFactura(f({ numero: "FAC/2026/0411", cuentaId: "hubspot", nombreDelCliente: "HubSpot, Inc" }), CTX);
    expect(c).toMatchObject({ clase: "POR_CONFIRMAR", motivoPorConfirmar: "EN_UNA_COMISION", propuesta: "COMISION" });
    expect(c.porque).toContain("la comisión de Alpiña de noviembre de 2026");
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

  it("la factura que nombra un ingreso variable queda por confirmar con «No es venta» primero, sobre la comisión y el aliado (MDF)", () => {
    const ctx: ContextoDeLasClases = {
      ...CTX,
      facturasDeComisiones: new Map([...CTX.facturasDeComisiones, ["INV-26", "la comisión de Insider de junio de 2026"]]),
      facturasDeIngresosVariables: new Map([
        ["FAC/2026/0370", "el ingreso variable «Fondo de mercadeo (MDF) de HubSpot» de noviembre de 2026"],
        ["INV-26", "el ingreso variable «Fondo de mercadeo (MDF) de Insider» de junio de 2026"],
      ]),
    };
    const hubspot = clasificarFactura(f({ numero: "fac/2026/0370", monto: 6000, cuentaId: null, nombreDelCliente: "HubSpot, Inc" }), ctx);
    expect(hubspot).toMatchObject({ clase: "POR_CONFIRMAR", motivoPorConfirmar: "EN_INGRESO_VARIABLE", propuesta: "NO_ES_VENTA", parteDeServicio: 1 });
    expect(hubspot.porque).toBe("Está en el ingreso variable «Fondo de mercadeo (MDF) de HubSpot» de noviembre de 2026: si es la misma plata, no es venta.");
    // Mientras nadie la confirme cuenta como servicio (lo vigila INV67); confirmada, no es venta.
    expect(repartirEnLineas(hubspot, 6000)).toEqual({ servicio: 6000, licencias: 0, comisiones: 0, noEsVenta: 0 });
    const alex = { clase: "NO_ES_VENTA" as const, por: "alex@smarteam.test", en: "2026-12-13T10:00:00Z" };
    expect(repartirEnLineas(clasificarFactura(f({ numero: "FAC/2026/0370", cuentaId: null }), ctx, alex), 6000)).toEqual({ servicio: 0, licencias: 0, comisiones: 0, noEsVenta: 6000 });
    // Insider está en una comisión Y en un ingreso variable (el doble es de los datos, para Alex): se dicen los dos.
    const insider = clasificarFactura(f({ fuente: "MERCURY", numero: "INV-26", monto: 5226, cuentaId: null, nombreDelCliente: "INSIDER DIGITAL" }), ctx);
    expect(insider).toMatchObject({ clase: "POR_CONFIRMAR", motivoPorConfirmar: "EN_INGRESO_VARIABLE", propuesta: "NO_ES_VENTA" });
    expect(insider.porque).toContain("de junio de 2026 y en la comisión de Insider de junio de 2026: si es la misma plata, está cargada dos veces y sobra una");
  });

  it("lo dudoso sigue por confirmar, con la propuesta de las otras facturas del cliente: comisión, no es venta o servicio", () => {
    const ctx: ContextoDeLasClases = {
      ...CTX,
      clientesConComisiones: new Set([claveDelCliente("ODOO", 56)!]),
      clientesConIngresosVariables: new Set([claveDelCliente("MERCURY", "cus-insider")!]),
    };
    // Fruitpoint: la nota FAC/2026/0239 no nombra su factura, pero otras facturas de Fruitpoint son de comisiones.
    const nota = clasificarFactura(f({ numero: "FAC/2026/0239", monto: -1110, cuentaId: null, nombreDelCliente: "FRUITPOINT DE COSTA RICA", clienteClave: "ODOO:56" }), ctx);
    expect(nota).toMatchObject({ clase: "POR_CONFIRMAR", motivoPorConfirmar: "SIN_CUENTA", propuesta: "COMISION", parteDeServicio: 1 });
    expect(nota.porque).toContain("comisión");
    const insider = clasificarFactura(f({ fuente: "MERCURY", numero: "INV-99", cuentaId: null, nombreDelCliente: "INSIDER DIGITAL", clienteClave: "MERCURY:cus-insider" }), ctx);
    expect(insider).toMatchObject({ clase: "POR_CONFIRMAR", propuesta: "NO_ES_VENTA" });
    // Larce: sin cuenta y sin comisiones, sigue proponiendo servicio. El mismo id en la otra fuente es otro cliente.
    expect(clasificarFactura(f({ numero: "FAC/2026/0383", cuentaId: null, nombreDelCliente: "DISTRIBUIDORA LARCE", clienteClave: "ODOO:77" }), ctx).propuesta).toBe("SERVICIO");
    expect(clasificarFactura(f({ fuente: "MERCURY", numero: "INV-91", cuentaId: null, nombreDelCliente: "CIPS", clienteClave: "MERCURY:56" }), ctx).propuesta).toBe("SERVICIO");
    // Con cuenta en Nexus no es dudosa: es servicio aunque el cliente tenga comisiones.
    expect(clasificarFactura(f({ clienteClave: "ODOO:56" }), ctx).clase).toBe("SERVICIO");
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

describe("toda factura cuenta una vez (2026-12-13)", () => {
  it("numerosEnElTexto lee los números de Odoo y de Mercury enteros, como los escribió Alex en el concepto", () => {
    expect(numerosEnElTexto("Comisión · factura FAC/2026/0202")).toEqual(["FAC/2026/0202"]);
    expect(numerosEnElTexto("facturas fac / 2026 / 0296 y FAC/2026/0297.")).toEqual(["FAC/2026/0296", "FAC/2026/0297"]);
    expect(numerosEnElTexto("Comisión · factura INV-82; antes INV - 44 e INV-4-1")).toEqual(["INV-82", "INV-44", "INV-4-1"]);
    expect(numerosEnElTexto("NC/2026/0008")).toEqual(["NC/2026/0008"]);
    // El guion con espacios separa otra cosa (una fecha, un año): no continúa el número.
    expect(numerosEnElTexto("Comisión · factura INV-82 - 15 nov")).toEqual(["INV-82"]);
    expect(numerosEnElTexto("INV-44 - 2026 · INV-4-1")).toEqual(["INV-44", "INV-4-1"]);
  });

  it("numerosEnElTexto no toma pedazos ni lo que no tiene forma de número", () => {
    // Un número más largo es otro número: FAC/2026/02021 no nombra FAC/2026/0202, ni INV-266 a INV-26.
    expect(numerosEnElTexto("factura FAC/2026/02021")).toEqual(["FAC/2026/02021"]);
    expect(numerosEnElTexto("INV-266")).toEqual(["INV-266"]);
    // XFAC es otro prefijo: es otro número, no FAC/2026/0202. Con una letra pegada al final no es número.
    expect(numerosEnElTexto("XFAC/2026/0202 · INV-26b · FAC/2026/0202x")).toEqual(["XFAC/2026/0202"]);
    for (const t of ["Comisión quincena 15-feb", "Comisión quincena 15-08", "Comisión de oct–dic 2026", "", null]) expect(numerosEnElTexto(t)).toEqual([]);
  });

  it("facturasQueCuentanDosVeces: la confirmada como venta siempre; la por confirmar, solo si lo facturado sale de las facturas", () => {
    const yaCargadas = new Map([
      ["FAC/2026/0202", "la comisión de B B Consultores de enero de 2026"],
      ["INV-26", "el ingreso variable «MDF de Insider» de junio de 2026"],
    ]);
    const doc = (numero: string, clase: Parameters<typeof repartirEnLineas>[0]["clase"]) => ({ numero, clasificacion: { clase } });
    const docs = [doc("FAC/2026/0202", "SERVICIO"), doc("inv-26", "POR_CONFIRMAR"), doc("FAC/2026/0202", "COMISION"), doc("INV-26", "NO_ES_VENTA"), doc("FAC/2026/0333", "SERVICIO")];
    // Con las cuotas, la por confirmar todavía no cuenta en ningún número: es lo que hay que confirmar antes del clic.
    expect(facturasQueCuentanDosVeces(docs, yaCargadas, { contarLasPorConfirmar: false }).map((d) => [d.numero, d.clasificacion.clase, d.tambienEn, d.porConfirmar])).toEqual([
      ["FAC/2026/0202", "SERVICIO", "la comisión de B B Consultores de enero de 2026", false],
    ]);
    // Con las facturas, cuenta como servicio y ya está en el ingreso variable: cuenta dos veces.
    expect(facturasQueCuentanDosVeces(docs, yaCargadas, { contarLasPorConfirmar: true }).map((d) => [d.numero, d.porConfirmar])).toEqual([
      ["FAC/2026/0202", false],
      ["inv-26", true],
    ]);
    expect(facturasQueCuentanDosVeces([doc("FAC/2026/0202", "LICENCIA"), doc("FAC/2026/0202", "SERVICIO_Y_LICENCIA")], yaCargadas, { contarLasPorConfirmar: false })).toHaveLength(2);
  });

  it("numerosYaCargados: dónde está cada número, también escrito dentro de facturaAliado o de la referencia", async () => {
    const d = (iso: string) => new Date(`${iso}T00:00:00Z`);
    const db = {
      comisionPartner: {
        findMany: async () => [
          { partner: "B B Consultores", fecha: d("2026-01-20"), facturaAliado: null, concepto: "Comisión · factura FAC/2026/0202" },
          { partner: "Fruitpoint", fecha: d("2026-03-05"), facturaAliado: "FAC/2026/0222", concepto: null },
          { partner: "Alpiña", fecha: d("2026-11-02"), facturaAliado: "Factura FAC/2026/0411 y FAC/2026/0412", concepto: "Comisión de noviembre" },
          { partner: "Fruitpoint", fecha: d("2026-04-05"), facturaAliado: "fac/2026/0222 ", concepto: null },
          { partner: "HubSpot", fecha: d("2026-05-05"), facturaAliado: "12345", concepto: null },
        ],
      },
      ingresoVariable: {
        findMany: async () => [{ concepto: "MDF de Insider", fecha: d("2026-06-05"), referenciaExterna: "Mercury INV-26" }],
      },
    } as unknown as Parameters<typeof numerosYaCargados>[0];
    const r = await numerosYaCargados(db);
    expect(Object.fromEntries(r.deComisiones)).toEqual({
      "FAC/2026/0202": "la comisión de B B Consultores de enero de 2026",
      "FAC/2026/0222": "la comisión de Fruitpoint de marzo de 2026 (y en 1 más)",
      "FAC/2026/0411": "la comisión de Alpiña de noviembre de 2026",
      "FAC/2026/0412": "la comisión de Alpiña de noviembre de 2026",
      "12345": "la comisión de HubSpot de mayo de 2026", // sin forma de número: el campo entero
    });
    expect(r.deIngresosVariables.get("INV-26")).toBe("el ingreso variable «MDF de Insider» de junio de 2026");
  });

  it("claveDelCliente junta las facturas de un cliente en su fuente; sin id, ninguna", () => {
    expect(claveDelCliente("ODOO", 56)).toBe("ODOO:56");
    expect(claveDelCliente("MERCURY", "cus-1")).toBe("MERCURY:cus-1");
    expect([claveDelCliente("ODOO", null), claveDelCliente("MERCURY", "")]).toEqual([null, null]);
  });
});

// ── Plan «Finanzas para 2027», tanda 1 (2026-12-14) ─────────────────────────────────────────────────────────────────
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { otroNombre, porqueFrenaLaFuente, propuestasQueFrenan } from "./clase-de-factura";
import {
  armarCuentaDosVeces,
  claseQueConfirma,
  conservadosDe,
  idsDeLaClave,
  opcionDelPar,
  type ComisionParaRevisar,
  type DocumentoParaRevisar,
} from "./cuenta-dos-veces";

describe("el interruptor de la fuente frena con propuestas sin confirmar (decisión 1)", () => {
  it("cuenta solo las de «Comisión» y «No es venta»: las de «Servicio» ya cuentan como lo que son", () => {
    const f = propuestasQueFrenan([{ propuesta: "COMISION" }, { propuesta: "COMISION" }, { propuesta: "NO_ES_VENTA" }, { propuesta: "SERVICIO" }, { propuesta: null }]);
    expect(f).toEqual({ comision: 2, noEsVenta: 1, total: 3 });
    expect(porqueFrenaLaFuente(f)).toBe(
      "Faltan 3 facturas por confirmar en Finanzas › Pendientes (2 con propuesta «Comisión» y 1 con propuesta «No es venta»). Mientras nadie las confirme, con las facturas contarían como venta.",
    );
  });
  it("sin ninguna, no frena", () => {
    expect(porqueFrenaLaFuente(propuestasQueFrenan([{ propuesta: "SERVICIO" }]))).toBeNull();
    expect(porqueFrenaLaFuente({ comision: 1, noEsVenta: 0, total: 1 })).toMatch(/^Falta 1 factura por confirmar en Finanzas › Pendientes \(1 con propuesta «Comisión»\)/);
  });
  it("el interruptor lo frena la ruta y el cuadro, y volver a las cuotas no", () => {
    const ruta = readFileSync(join(process.cwd(), "app/api/finanzas/decisiones/route.ts"), "utf8");
    expect(ruta).toMatch(
      /data\.valor === "FACTURAS"\) \{\s*const porque = porqueFrenaLaFuente\(await cuantasFrenanLaFuente\([^;]*\);\s*if \(porque\) throw new CobranzaError\(porque, 409\);\s*\}\s*await guardarDecisionFuente/,
    );
    const cuadro = readFileSync(join(process.cwd(), "components/finanzas/equilibrio/FuenteDelFacturado.tsx"), "utf8");
    expect(cuadro).toContain('disabled={guardando || (otra === "FACTURAS" && !!frena)}');
  });
});

describe("la factura a otro nombre que la comisión (INV-82)", () => {
  it("avisa si ninguna palabra coincide", () => {
    expect(otroNombre("Navis One Lab LLC I EIN: 33-4173770", ["Cooby"])).toBe(
      " Ojo: la factura es a Navis One Lab LLC I EIN: 33-4173770 y la comisión es de Cooby; confirma que es la misma plata.",
    );
  });
  it("calla si el aliado está en el nombre, o si no hay con qué comparar", () => {
    expect(otroNombre("Insider Digital LLC", ["Insider Digital"])).toBe("");
    expect(otroNombre("FRUITPOINT S.A.", ["Fruitpoint"])).toBe("");
    expect(otroNombre("Navis One Lab", undefined)).toBe("");
  });
  it("el porqué de la factura lo dice", () => {
    const ctx = { ...CTX, facturasDeComisiones: new Map([["INV-82", "la comisión de Cooby de octubre de 2026"]]), aliadosDeLasComisiones: new Map([["INV-82", ["Cooby"]]]) };
    const c = clasificarFactura(f({ fuente: "MERCURY", numero: "INV-82", monto: 570, nombreDelCliente: "Navis One Lab LLC" }), ctx);
    expect(c.propuesta).toBe("COMISION");
    expect(c.porque).toContain("Ojo: la factura es a Navis One Lab LLC y la comisión es de Cooby");
  });
});

describe("«Cuenta dos veces»", () => {
  const comision = (id: string, extra: Partial<ComisionParaRevisar>): ComisionParaRevisar => ({
    id,
    partner: "Fruitpoint",
    partnerId: "p-fruit",
    monto: 1110,
    moneda: "USD",
    fechaISO: "2026-03-02",
    estado: "COBRADO",
    numeros: [],
    ...extra,
  });
  const doc = (numero: string, fechaISO: string, neto: number, cliente = "FRUITPOINT S.A."): DocumentoParaRevisar => ({ fuente: "ODOO", id: `id-${numero}`, numero, cliente, fechaISO, moneda: "USD", neto });
  const insider = comision("c-insider", { partner: "Insider Digital", partnerId: "p-ins", monto: 5226, fechaISO: "2026-06-05", numeros: ["INV-26"] });
  const mdf = { id: "v-mdf", concepto: "MDF Insider", monto: 5226, moneda: "USD", fechaISO: "2026-06-05", numeros: ["INV-26"] };
  const cobrada = comision("c-0220", { numeros: ["FAC/2026/0220"] });
  const porCobrar = comision("c-0222", { fechaISO: "2026-03-04", estado: "POR_COBRAR", numeros: ["FAC/2026/0222"] });
  const docs = [
    { ...doc("INV-26", "2026-06-01", 5226, "Insider Digital"), fuente: "MERCURY" as const },
    doc("FAC/2026/0220", "2026-03-02", 1110),
    doc("FAC/2026/0222", "2026-03-04", 1110),
    doc("FAC/2026/0239", "2026-03-04", -1110),
  ];
  const armar = (sonDistintas: string[] = []) =>
    armarCuentaDosVeces({ comisiones: [insider, cobrada, porCobrar], ingresos: [mdf], documentos: docs, sonDistintas: new Set(sonDistintas) });

  it("Fruitpoint: dos comisiones de US$1.110 en marzo; propone anular la por cobrar y nombra la nota de crédito", () => {
    const par = armar().find((p) => p.tipo === "DOS_COMISIONES")!;
    expect(par.propuesta).toEqual({ decision: "SE_ANULA", borrar: "c-0222", texto: "Anular la de FAC/2026/0222 (por cobrar)" });
    expect(par.porque).toContain("La nota de crédito FAC/2026/0239 (4 mar 2026, −US$1.110)");
    expect(par.opciones.map((o) => o.texto)).toEqual(["Anular la de FAC/2026/0222 (por cobrar)", "Anular la de FAC/2026/0220 (cobrada)", "Son distintas"]);
  });
  it("Insider: la comisión y el MDF nombran INV-26; propone quedarse con el ingreso, y el clic confirma la factura", () => {
    const par = armar().find((p) => p.tipo === "COMISION_E_INGRESO")!;
    expect(par.propuesta).toMatchObject({ decision: "QUEDA_EL_INGRESO", borrar: "c-insider" });
    expect(par.facturas).toEqual([{ fuente: "MERCURY", id: "id-INV-26", numero: "INV-26" }]);
    expect(claseQueConfirma("QUEDA_EL_INGRESO")).toBe("NO_ES_VENTA");
    expect(claseQueConfirma("QUEDA_LA_COMISION")).toBe("COMISION");
    expect(claseQueConfirma("SE_ANULA")).toBeNull();
  });
  it("«Son distintas» saca el par de la lista", () => {
    const claves = armar().map((p) => p.clave);
    expect(armar(claves)).toEqual([]);
  });
  it("dos comisiones en el mismo estado: no propone cuál", () => {
    const par = armarCuentaDosVeces({ comisiones: [cobrada, { ...porCobrar, estado: "COBRADO" }], ingresos: [], documentos: [], sonDistintas: new Set() })[0]!;
    expect(par.propuesta).toBeNull();
    expect(par.porque).toContain("Nexus no sabe cuál sobra");
  });
  it("una cobrada y otra por cobrar sin factura en común ni nota de crédito: pueden ser dos de verdad, no propone", () => {
    const par = armarCuentaDosVeces({ comisiones: [cobrada, porCobrar], ingresos: [], documentos: docs.filter((d) => d.neto > 0), sonDistintas: new Set() })[0]!;
    expect(par.propuesta).toBeNull();
    expect(par.porque).toContain("pueden ser dos comisiones de verdad");
    // Con la misma factura en las dos, sí.
    const conLaMisma = armarCuentaDosVeces({ comisiones: [cobrada, { ...porCobrar, numeros: ["FAC/2026/0220"] }], ingresos: [], documentos: [], sonDistintas: new Set() })[0]!;
    expect(conLaMisma.propuesta?.borrar).toBe("c-0222");
  });
  it("iguales en todo: un solo botón de anular", () => {
    const igual = { ...cobrada, id: "c-otra" };
    const sinNumeros = [{ ...cobrada, numeros: [] }, { ...igual, numeros: [] }];
    const par = armarCuentaDosVeces({ comisiones: sinNumeros, ingresos: [], documentos: [], sonDistintas: new Set() })[0]!;
    expect(par.opciones.map((o) => o.texto)).toEqual(["Anular una de las dos (son iguales)", "Son distintas"]);
  });
  it("comisión e ingreso con otro monto, u otras facturas: no propone cuál queda y lo dice", () => {
    const grande = { ...insider, monto: 8000, numeros: ["INV-26", "INV-27", "INV-30"] };
    const chico = { ...mdf, monto: 2600 };
    const par = armarCuentaDosVeces({ comisiones: [grande], ingresos: [chico], documentos: docs, sonDistintas: new Set() })[0]!;
    expect(par.propuesta).toBeNull();
    expect(par.porque).toContain("Ojo: no son el mismo monto (US$8.000 y US$2.600); la comisión nombra además INV-27 y INV-30");
    expect(par.opciones.map((o) => o.decision)).toEqual(["QUEDA_EL_INGRESO", "QUEDA_LA_COMISION", "SON_DISTINTAS"]);
  });
  it("lo que otra decisión eligió conservar no se ofrece borrar", () => {
    const [par] = armarCuentaDosVeces({ comisiones: [insider], ingresos: [mdf], documentos: docs, sonDistintas: new Set(), conservados: new Set(["c-insider"]) });
    expect(par!.propuesta).toBeNull();
    expect(par!.opciones.map((o) => o.decision)).toEqual(["QUEDA_LA_COMISION", "SON_DISTINTAS"]);
    expect(par!.porque).toContain("Ojo: la comisión de Insider Digital ya se eligió como la que queda en otra revisión");
  });
  it("lo conservado sale de las decisiones: el par menos lo borrado, y «Son distintas» no conserva", () => {
    expect(idsDeLaClave("comision:c1|ingreso:v1")).toEqual(["c1", "v1"]);
    expect(idsDeLaClave("comisiones:c1|c2")).toEqual(["c1", "c2"]);
    const c = conservadosDe([
      { clave: "comision:c1|ingreso:v1", decision: "QUEDA_LA_COMISION", borradoId: "v1" },
      { clave: "comisiones:c2|c3", decision: "SE_ANULA", borradoId: "c3" },
      { clave: "comision:c4|ingreso:v4", decision: "SON_DISTINTAS", borradoId: null },
    ]);
    expect([...c].sort()).toEqual(["c1", "c2"]);
  });
  it("otro monto, otro mes u otro aliado no es un par", () => {
    const otras = [comision("x1", { monto: 900 }), comision("x2", { fechaISO: "2026-04-02" }), comision("x3", { partnerId: "p-otro", partner: "Otro" })];
    expect(armarCuentaDosVeces({ comisiones: [cobrada, ...otras], ingresos: [], documentos: [], sonDistintas: new Set() })).toEqual([]);
  });
  it("una opción que ya no es del par no se aplica (el par cambió)", () => {
    const par = armar().find((p) => p.tipo === "DOS_COMISIONES")!;
    expect(opcionDelPar(par, "SE_ANULA", "c-0222")).not.toBeNull();
    expect(opcionDelPar(par, "SE_ANULA", "c-insider")).toBeNull();
    expect(opcionDelPar(par, "QUEDA_EL_INGRESO", "c-0222")).toBeNull();
  });
});
