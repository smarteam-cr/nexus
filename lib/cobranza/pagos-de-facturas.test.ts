/**
 * lib/cobranza/pagos-de-facturas.test.ts — qué escribe la copia de los pagos y qué pago es cobrado (2026-12-13, plan
 * «Finanzas sin diferencias», paso 2; las pruebas del punto 11 del plan que tocan los pagos).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  cambiosDePagos,
  deshechosSinReemplazo,
  PAGOS_DESDE,
  porQueNoEsCobrado,
  textoDeLaCopiaDePagos,
  ultimaCopiaBuenaDePagos,
  type PagoGuardado,
  type PagoLeido,
} from "./pagos-de-facturas";
import { pagosDeLasConciliaciones, type ConciliacionDeOdoo } from "./odoo/pagos";
import { pagosDeMercury, type EntradaDelPago, type FacturaMercuryDelPago } from "./mercury/pagos";

const pago = (idExterno: string, extra: Partial<PagoLeido> = {}): PagoLeido => ({
  idExterno,
  facturaId: "f1",
  pagoExterno: "900",
  fecha: "2026-03-10",
  monto: 500,
  moneda: "USD",
  tipo: "PAGO",
  origen: "CONCILIACION",
  diario: "BAC Dolares (USD)",
  ...extra,
});
const guardado = (idExterno: string, extra: Partial<PagoGuardado> = {}): PagoGuardado => ({
  ...pago(idExterno),
  id: `n-${idExterno}`,
  estadoEspejo: "VIGENTE",
  ...extra,
});

const conc = (extra: Partial<ConciliacionDeOdoo>): ConciliacionDeOdoo => ({
  odooPartialId: 1,
  odooMoveId: 10,
  montoFactura: 500,
  odooPagoLineId: 70,
  odooPagoMoveId: 7,
  fecha: "2026-03-10",
  tipo: "PAGO",
  diario: "BAC Dolares (USD)",
  ...extra,
});
const FACTURAS = new Map([
  [10, { id: "f10", moneda: "USD" }],
  [11, { id: "f11", moneda: "USD" }],
]);

/** Los alias reales de las cuatro sociedades (SociedadPropia, 2026-12-13). */
const SOCIEDADES = [
  { id: "cr", alias: ["cr smarteam", "smarteam sociedad anonima", "smarteam s.a"] },
  { id: "llc", alias: ["smarteam consult", "smarteam consultora", "smarteam consultoria"] },
  { id: "agro", alias: ["smartagro", "smart agro", "smarteam agropecuario"] },
  { id: "fly", alias: ["flywheel", "flywheel centroamerica"] },
];

describe("cambiosDePagos", () => {
  it("crea lo nuevo y no reescribe lo que no cambió", () => {
    const c = cambiosDePagos([guardado("1")], [pago("1"), pago("2", { fecha: "2026-04-01" })], new Set(["f1"]));
    expect(c.crear.map((p) => p.idExterno)).toEqual(["2"]);
    expect(c.actualizar).toEqual([]);
    expect(c.deshacer).toEqual([]);
  });

  it("reescribe el que cambió de día o de monto, y vuelve a vigente uno que la fuente vuelve a dar", () => {
    const c = cambiosDePagos(
      [guardado("1"), guardado("2", { estadoEspejo: "DESHECHO" }), guardado("3")],
      [pago("1", { fecha: "2026-03-11" }), pago("2"), pago("3", { monto: 499.99 })],
      new Set(["f1"]),
    );
    expect(c.actualizar.map((a) => a.id)).toEqual(["n-1", "n-2", "n-3"]);
  });

  it("deshace el vigente que no vino, solo si la lectura de su factura fue completa", () => {
    const previos = [guardado("1"), guardado("2", { facturaId: "f2" }), guardado("3", { estadoEspejo: "DESHECHO" })];
    // f2 no vino de la fuente: su pago no se toca. El 3 ya estaba deshecho.
    expect(cambiosDePagos(previos, [], new Set(["f1"])).deshacer).toEqual(["n-1"]);
  });

  it("leer otra vez la misma conciliación no escribe nada (una «in_payment» que pasa a «paid» conserva su pago y su día)", () => {
    // Lo que prueba es la otra mitad: que una relectura sin cambios no reescribe ni deshace. Que el día sea el del pago y
    // no el del banco lo prueban las de abajo: el día sale del asiento del pago (la contrapartida), y la conciliación del
    // pago con el banco no está en la línea por cobrar de la factura, que es lo único que se lee.
    const antes = pagosDeLasConciliaciones([conc({ odooPartialId: 810, fecha: "2026-10-21" })], FACTURAS, PAGOS_DESDE);
    const previos = antes.map((p, i) => ({ ...p, id: `n${i}`, estadoEspejo: "VIGENTE" }));
    const despues = pagosDeLasConciliaciones([conc({ odooPartialId: 810, fecha: "2026-10-21" })], FACTURAS, PAGOS_DESDE);
    expect(cambiosDePagos(previos, despues, new Set(["f10"]))).toEqual({ crear: [], actualizar: [], deshacer: [] });
  });
});

describe("el freno de los deshechos en masa", () => {
  it("cuenta solo los que se deshacen sin que su factura traiga otro pago", () => {
    // El contador desconcilió y volvió a conciliar una transferencia que paga seis facturas: seis partes nuevas, seis
    // deshechas, y ninguna sin reemplazo. Si contaran, la copia se trabaría y quedarían doce pagos para seis facturas.
    const facturas = ["a", "b", "c", "d", "e", "f"];
    const previos = facturas.map((f) => guardado(`viejo-${f}`, { facturaId: f }));
    const rehechos = facturas.map((f) => pago(`nuevo-${f}`, { facturaId: f }));
    const rehacer = cambiosDePagos(previos, rehechos, new Set(facturas));
    expect(rehacer.deshacer).toHaveLength(6);
    expect(deshechosSinReemplazo(rehacer, previos, rehechos)).toEqual([]);
    // La misma lectura sin ningún pago: los seis cuentan.
    const vacia = cambiosDePagos(previos, [], new Set(facturas));
    expect(deshechosSinReemplazo(vacia, previos, [])).toHaveLength(6);
  });
});

describe("lo que la copia deja para vigilarla", () => {
  it("la última copia buena sale de `ultimaBuena`, o de `at` si la última salió bien", () => {
    expect(ultimaCopiaBuenaDePagos({ ok: false, at: "2026-12-13T15:00:00Z", ultimaBuena: "2026-12-13T12:00:00Z" })?.toISOString()).toBe(
      "2026-12-13T12:00:00.000Z",
    );
    expect(ultimaCopiaBuenaDePagos({ ok: true, at: "2026-12-13T15:00:00Z" })?.toISOString()).toBe("2026-12-13T15:00:00.000Z");
    expect(ultimaCopiaBuenaDePagos({ ok: false, at: "2026-12-13T15:00:00Z", ultimaBuena: null })).toBeNull();
    expect(ultimaCopiaBuenaDePagos("basura")).toBeNull();
  });

  it("la línea del registro dice cuántas llamadas hizo, o que falló", () => {
    const r = { ok: true, facturasLeidas: 3, pedidos: 2, nuevos: 1, actualizados: 0, deshechos: 0, error: null };
    expect(textoDeLaCopiaDePagos(r)).toContain("3 facturas leídas en 2 llamadas");
    expect(textoDeLaCopiaDePagos({ ...r, ok: false, error: "Error: x" })).toContain("FALLÓ (Error: x)");
    expect(textoDeLaCopiaDePagos(undefined)).toBe("");
  });
});

describe("los pagos de Odoo como filas", () => {
  it("un pago en dos partes cuenta en dos meses (FAC/2026/0202: enero y abril)", () => {
    const filas = pagosDeLasConciliaciones(
      [conc({ odooPartialId: 1, fecha: "2026-01-29", montoFactura: 720.37 }), conc({ odooPartialId: 2, fecha: "2026-04-17", montoFactura: 720.38 })],
      FACTURAS,
      PAGOS_DESDE,
    );
    expect(filas.map((f) => [f.fecha.slice(0, 7), f.monto])).toEqual([
      ["2026-01", 720.37],
      ["2026-04", 720.38],
    ]);
  });

  it("una factura de 2025 pagada en 2026 es cobrado de 2026: el día es el del pago, no el de la factura", () => {
    const [f] = pagosDeLasConciliaciones([conc({ fecha: "2026-01-08" })], FACTURAS, PAGOS_DESDE);
    expect(f!.fecha).toBe("2026-01-08");
  });

  it("un pago sin día no se guarda: no se le inventa un mes", () => {
    expect(pagosDeLasConciliaciones([conc({ fecha: null })], FACTURAS, PAGOS_DESDE)).toEqual([]);
  });

  it("guarda desde octubre de 2025, sin conciliaciones en cero ni de facturas que no conoce", () => {
    const filas = pagosDeLasConciliaciones(
      [
        conc({ odooPartialId: 1, fecha: "2025-09-30" }),
        conc({ odooPartialId: 2, fecha: "2025-10-01" }),
        conc({ odooPartialId: 3, montoFactura: 0 }),
        conc({ odooPartialId: 4, odooMoveId: 99 }),
      ],
      FACTURAS,
      PAGOS_DESDE,
    );
    expect(filas.map((f) => f.idExterno)).toEqual(["2"]);
  });

  it("un pago que paga dos facturas es una fila por factura con el mismo pago", () => {
    const filas = pagosDeLasConciliaciones(
      [conc({ odooPartialId: 1, odooMoveId: 10, montoFactura: 300 }), conc({ odooPartialId: 2, odooMoveId: 11, montoFactura: 200 })],
      FACTURAS,
      PAGOS_DESDE,
    );
    expect(filas.map((f) => [f.facturaId, f.pagoExterno, f.monto])).toEqual([
      ["f10", "7", 300],
      ["f11", "7", 200],
    ]);
  });
});

describe("el pago de Mercury, con el día del depósito", () => {
  const factura = (id: string, extra: Partial<FacturaMercuryDelPago> = {}): FacturaMercuryDelPago => ({
    id,
    mercuryInvoiceId: `inv-${id}`,
    numero: `INV-${id}`,
    invoiceDate: "2026-10-01",
    dueDate: null,
    monto: 1780,
    moneda: "USD",
    estado: "Paid",
    mercuryCustomerId: "c1",
    clienteNombre: "Visual Branding",
    actualizadaEn: "2026-10-01",
    ...extra,
  });
  const entrada = (id: string, extra: Partial<EntradaDelPago> = {}): EntradaDelPago => ({
    id,
    mercuryTransactionId: `tx-${id}`,
    monto: 1760,
    fecha: "2026-10-05",
    quien: "VISUAL BRANDING SA",
    ...extra,
  });

  it("toma el depósito atado por el nombre, con su transacción; sin nombre, por el monto", () => {
    const filas = pagosDeMercury(
      [factura("a"), factura("b", { monto: 900, clienteNombre: "Otra Empresa", invoiceDate: "2026-10-02" })],
      [entrada("1"), entrada("2", { monto: 900, quien: "PAGO ACH 123", fecha: "2026-10-09" })],
      PAGOS_DESDE,
    );
    expect(filas.map((f) => [f.idExterno, f.fecha, f.pagoExterno, f.origen, f.monto])).toEqual([
      ["inv-a", "2026-10-05", "tx-1", "DEPOSITO_POR_NOMBRE", 1780],
      ["inv-b", "2026-10-09", "tx-2", "DEPOSITO_POR_MONTO", 900],
    ]);
  });

  it("sin depósito, el día en que la copia la vio pagada; sin ese día tampoco, ninguna fila", () => {
    const filas = pagosDeMercury(
      [factura("a", { pagadaVistaEn: "2026-10-07", pagadaNoVistaEn: "2026-10-06" }), factura("b"), factura("c", { estado: "Unpaid" })],
      [],
      PAGOS_DESDE,
    );
    expect(filas.map((f) => [f.idExterno, f.fecha, f.pagoExterno, f.origen])).toEqual([["inv-a", "2026-10-07", null, "VISTA_PAGADA"]]);
  });

  it("vista pagada entre dos meses no tiene día: no se le inventa un mes", () => {
    expect(pagosDeMercury([factura("a", { pagadaVistaEn: "2026-11-01", pagadaNoVistaEn: "2026-10-31" })], [], PAGOS_DESDE)).toEqual([]);
  });
});

describe("porQueNoEsCobrado", () => {
  const venta = { montoTotal: 1780, nombreDelCliente: "Visual Branding" };

  it("el pago de una factura de venta es cobrado", () => {
    expect(porQueNoEsCobrado({ tipo: "PAGO", estadoEspejo: "VIGENTE" }, venta, SOCIEDADES)).toBeNull();
  });

  it("el pago de una factura entre sociedades se guarda, pero no es cobrado (FAC/2026/0385 a la LLC, INV-81 a CR)", () => {
    expect(porQueNoEsCobrado({ tipo: "PAGO", estadoEspejo: "VIGENTE" }, { montoTotal: 8387, nombreDelCliente: "Smarteam Consultora LLC" }, SOCIEDADES)).toBe(
      "ENTRE_SOCIEDADES",
    );
    expect(
      porQueNoEsCobrado({ tipo: "PAGO", estadoEspejo: "VIGENTE" }, { montoTotal: 15000, nombreDelCliente: "CR SMARTEAM SOCIEDAD ANONIMA" }, SOCIEDADES),
    ).toBe("ENTRE_SOCIEDADES");
  });

  it("una factura en cero, una nota de crédito y un pago deshecho no son cobrado", () => {
    expect(porQueNoEsCobrado({ tipo: "PAGO", estadoEspejo: "VIGENTE" }, { ...venta, montoTotal: 0 }, SOCIEDADES)).toBe("EN_CERO");
    expect(porQueNoEsCobrado({ tipo: "NOTA_DE_CREDITO", estadoEspejo: "VIGENTE" }, venta, SOCIEDADES)).toBe("NO_ES_UN_PAGO");
    expect(porQueNoEsCobrado({ tipo: "PAGO", estadoEspejo: "DESHECHO" }, venta, SOCIEDADES)).toBe("DESHECHO");
  });
});

/** Cada llamada `.<modelo>.<escritura>(…)` con su argumento entero, contando paréntesis (como odoo/guardas.test.ts). */
function escriturasA(src: string, modelo: string): string[] {
  const re = new RegExp(`\\.${modelo}\\s*\\.(create|createMany|update|updateMany|upsert|delete|deleteMany)\\(`, "g");
  const out: string[] = [];
  for (const m of src.matchAll(re)) {
    let i = (m.index ?? 0) + m[0].length;
    for (let prof = 1; i < src.length && prof > 0; i++) {
      if (src[i] === "(") prof++;
      else if (src[i] === ")") prof--;
    }
    out.push(src.slice(m.index ?? 0, i));
  }
  return out;
}

describe("⛔ la copia de los pagos solo escribe sus pagos, su marca y su resultado", () => {
  /* La edición que la pone en rojo: «ya que estamos, cobrar la cuota cuando el pago calza». El cobro de lo pagado es
     lib/cobranza/libro y nada más; hasta el paso 5 del plan nadie lee los pagos para mostrar nada. */
  const fuente = (rel: string) => readFileSync(join(process.cwd(), rel), "utf8").replace(/\r\n/g, "\n");
  const copia = fuente("lib/cobranza/pagos-de-facturas-copia.ts");

  it("escribe solo en PagoDeFactura, en la marca de lectura de FacturaOdoo y en su fila de CronJobState", () => {
    const escribe = [...copia.matchAll(/prisma\.(\w+)\s*\.(create|createMany|update|updateMany|upsert|delete|deleteMany)\(/g)].map((m) => m[1]);
    expect([...new Set(escribe)].sort()).toEqual(["cronJobState", "facturaOdoo", "pagoDeFactura"]);
    // De FacturaOdoo, solo `pagosLeidosEn`, y solo con updateMany: cualquier otra escritura (update, upsert…) la pone roja.
    const deFacturas = escriturasA(copia, "facturaOdoo");
    expect(deFacturas.length).toBeGreaterThan(0);
    for (const e of deFacturas) {
      expect(e, "solo updateMany").toMatch(/^\.facturaOdoo\s*\.updateMany\(/);
      expect(e.match(/data:\s*\{([^{}]*)\}/)?.[1].trim(), e).toMatch(/^pagosLeidosEn: (ahora|null)$/);
    }
  });

  it("no toca ningún cobro ni el libro, y nunca borra un pago", () => {
    expect(copia).not.toMatch(/prisma\.cobro\b|cambiarEstadoCobro|from\s+["'][^"']*\/libro\/(aplicar|servicio|cobro-a-pedido|ordenar)/);
    expect(copia).not.toMatch(/pagoDeFactura\s*\.\s*(delete|deleteMany)\(/);
  });

  it("a Odoo solo le lee", () => {
    const lector = fuente("lib/cobranza/odoo/pagos.ts");
    const llamadas = [...lector.matchAll(/\bt\.(\w+)\(/g)].map((m) => m[1]);
    expect(new Set(llamadas)).toEqual(new Set(["buscarYLeer"]));
    expect(lector).not.toMatch(/@prisma\/client|from\s+["']@\/lib\/db/);
  });
});
