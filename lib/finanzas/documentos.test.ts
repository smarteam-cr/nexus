/**
 * lib/finanzas/documentos.test.ts — los documentos del año (plan «Finanzas sin diferencias», punto 11 › «Los documentos
 * del mes», «Nada dos veces» y «Las tres reglas de lo cobrado» que tocan los pagos guardados).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { TasaDeMes } from "./equilibrio";
import { armarDocumentosDelAnio, porQueNoEsCobrado, sinIva, type DocumentoDeVenta, type PagoDeUnDocumento } from "./documentos";

const TASAS = new Map<string, TasaDeMes>([
  ["2026-01", { periodo: "2026-01", crcPorUsd: 500, fuente: "BCCR" }],
  ["2026-02", { periodo: "2026-02", crcPorUsd: 400, fuente: "BCCR" }],
  ["2026-03", { periodo: "2026-03", crcPorUsd: 500, fuente: "BCCR" }],
  ["2026-04", { periodo: "2026-04", crcPorUsd: 500, fuente: "BCCR" }],
]);

const SERVICIO = { clase: "SERVICIO", parteDeServicio: 1, porque: "", motivoNoEsVenta: null, confirmada: null } as const;

function doc(id: string, extra: Partial<DocumentoDeVenta> = {}): DocumentoDeVenta {
  return {
    fuente: "ODOO",
    id,
    numero: `FAC/2026/${id}`,
    cliente: "Cliente",
    cuentaId: "c1",
    esNota: false,
    fechaISO: "2026-01-15",
    moneda: "USD",
    neto: 1000,
    total: 1130,
    porCobrar: 0,
    pagado: 1000,
    sinConciliar: false,
    clasificacion: SERVICIO,
    ...extra,
  };
}

const pago = (documentoId: string, fechaISO: string, monto: number, extra: Partial<PagoDeUnDocumento> = {}): PagoDeUnDocumento => ({
  documentoId,
  fechaISO,
  monto,
  tipo: "PAGO",
  estadoEspejo: "VIGENTE",
  ...extra,
});

const armar = (documentos: DocumentoDeVenta[], pagos: PagoDeUnDocumento[] = [], anio = 2026) =>
  armarDocumentosDelAnio({ anio, moneda: "USD", documentos, pagos, tasas: TASAS });
const mes = (r: ReturnType<typeof armar>, n: number) => r.meses[n - 1];

describe("lo facturado", () => {
  it("va en el mes de la factura y sin IVA (las tres de McCann de septiembre se facturan en septiembre)", () => {
    const r = armar([doc("1")], [pago("1", "2026-02-10", 1130)]);
    expect(mes(r, 1).facturado.servicio).toBe(1000);
    expect(mes(r, 2).facturado.servicio).toBe(0);
    expect(mes(r, 2).cobrado.servicio).toBe(1000);
  });

  it("la nota de crédito resta en su mes", () => {
    const r = armar([doc("1"), doc("nc", { esNota: true, fechaISO: "2026-02-03", neto: -300, total: -339, pagado: 0 })]);
    expect(mes(r, 1).facturado.servicio).toBe(1000);
    expect(mes(r, 2).facturado.servicio).toBe(-300);
    expect(r.total.facturado.servicio).toBe(700);
  });

  it("una anulada con su nota en el mismo mes da cero (el error de Publimark de marzo)", () => {
    const r = armar([doc("232", { fechaISO: "2026-03-05", pagado: 0 }), doc("nc", { esNota: true, fechaISO: "2026-03-06", neto: -1000, total: -1130, pagado: 0 })]);
    expect(mes(r, 3).facturado.servicio).toBe(0);
  });

  it("las de colones van con la tasa de su mes; sin tasa no se suman y se cuentan", () => {
    const r = armar([
      doc("1", { moneda: "CRC", neto: 500_000, total: 565_000, pagado: 0, porCobrar: 500_000 }),
      doc("2", { moneda: "CRC", neto: 400_000, total: 452_000, fechaISO: "2026-02-10", pagado: 0 }),
      doc("3", { moneda: "CRC", neto: 1_000_000, total: 1_130_000, fechaISO: "2026-07-10", pagado: 0 }),
    ]);
    expect(mes(r, 1).facturado.servicio).toBe(1000);
    expect(mes(r, 1).porCobrar).toBe(1000);
    expect(mes(r, 2).facturado.servicio).toBe(1000);
    expect(mes(r, 7).facturado.servicio).toBe(0);
    expect(r.sinTasa).toBe(1);
  });

  it("separa servicio, licencias, comisiones y lo que no es venta; lo por confirmar va en servicio y se cuenta aparte", () => {
    const r = armar([
      doc("lic", { clasificacion: { ...SERVICIO, clase: "SERVICIO_Y_LICENCIA", parteDeServicio: 0.25 } }),
      doc("com", { clasificacion: { ...SERVICIO, clase: "COMISION", parteDeServicio: 0 } }),
      doc("soc", { clasificacion: { ...SERVICIO, clase: "NO_ES_VENTA", parteDeServicio: 0, motivoNoEsVenta: "ENTRE_SOCIEDADES" } }),
      doc("pc", { neto: 200, total: 226, clasificacion: { ...SERVICIO, clase: "POR_CONFIRMAR" } }),
    ]);
    expect(mes(r, 1).facturado).toEqual({ servicio: 450, licencias: 750, comisiones: 1000, noEsVenta: 1000 });
    expect(mes(r, 1).porConfirmar).toBe(200);
  });
});

describe("lo cobrado", () => {
  it("un pago en dos partes cuenta en dos meses, por lo que entró y sin IVA (INV-30)", () => {
    const r = armar([doc("30", { fuente: "MERCURY", neto: 6333, total: 6333, pagado: 6333 })], [pago("30", "2026-02-20", 3000), pago("30", "2026-03-10", 3333)]);
    expect(mes(r, 2).cobrado.servicio).toBe(3000);
    expect(mes(r, 3).cobrado.servicio).toBe(3333);
    expect(r.total.pagadoSinFecha).toBe(0);
  });

  it("una factura de 2025 pagada en 2026 es cobrado de 2026 y no facturado de 2026 (Global Supply FAC/2025/0180)", () => {
    const r = armar([doc("180", { numero: "FAC/2025/0180", fechaISO: "2025-12-18", neto: 1867, total: 2109.71, pagado: 1867 })], [pago("180", "2026-01-12", 2109.71)]);
    expect(mes(r, 1).cobrado.servicio).toBe(1867);
    expect(r.total.facturado.servicio).toBe(0);
    expect(r.documentos.map((d) => [d.numero, d.facturado, d.cobradoEnElAnio])).toEqual([["FAC/2025/0180", null, 1867]]);
  });

  it("una pagada sin pago guardado no se inventa un mes: es «pagado sin fecha» en el mes de su factura", () => {
    const r = armar([doc("1", { fechaISO: "2026-03-02" }), doc("2", { fechaISO: "2026-03-09", neto: 500, total: 565, pagado: 500 })], [pago("2", "2026-03-20", 282.5)]);
    expect(mes(r, 3).pagadoSinFecha).toBe(1250); // 1000 de la 1 y 250 de la 2, pagada en parte con fecha
    expect(r.meses.reduce((s, m) => s + m.cobrado.servicio, 0)).toBe(250);
  });

  it("lo saldado con una nota de crédito cubre lo pagado pero no es cobrado", () => {
    const r = armar([doc("1")], [pago("1", "2026-01-20", 565, { tipo: "NOTA_DE_CREDITO" }), pago("1", "2026-01-25", 565)]);
    expect(mes(r, 1).cobrado.servicio).toBe(500);
    expect(mes(r, 1).pagadoSinFecha).toBe(0);
  });

  it("un pago deshecho no cuenta, y la factura vuelve a quedar sin fecha", () => {
    const r = armar([doc("1")], [pago("1", "2026-01-20", 1130, { estadoEspejo: "DESHECHO" })]);
    expect(mes(r, 1).cobrado.servicio).toBe(0);
    expect(mes(r, 1).pagadoSinFecha).toBe(1000);
  });

  it("el pago de una factura entre sociedades se guarda, pero no es cobrado (FAC/2026/0385)", () => {
    const soc = { ...SERVICIO, clase: "NO_ES_VENTA" as const, parteDeServicio: 0, motivoNoEsVenta: "ENTRE_SOCIEDADES" as const };
    const r = armar([doc("385", { neto: 8387, total: 8387, pagado: 8387, clasificacion: soc })], [pago("385", "2026-10-30", 8387)]);
    expect(mes(r, 10).cobrado).toEqual({ servicio: 0, licencias: 0, comisiones: 0 });
    expect(mes(r, 10).pagosQueNoSonCobrado).toBe(8387);
    expect(r.total.pagadoSinFecha).toBe(0);
  });

  it("lo que no es venta nunca es por cobrar ni pagado sin fecha (INV-81, de la LLC a CR, impaga)", () => {
    const soc = { ...SERVICIO, clase: "NO_ES_VENTA" as const, parteDeServicio: 0, motivoNoEsVenta: "ENTRE_SOCIEDADES" as const };
    const r = armar([
      doc("81", { fuente: "MERCURY", numero: "INV-81", neto: 15000, total: 15000, porCobrar: 15000, pagado: 0, clasificacion: soc }),
      doc("82", { fuente: "MERCURY", numero: "INV-82", neto: 300, total: 300, porCobrar: 0, pagado: 300, clasificacion: soc }),
    ]);
    expect(r.total.porCobrar).toBe(0);
    expect(r.total.pagadoSinFecha).toBe(0);
    expect(r.total.facturado.noEsVenta).toBe(15300);
  });

  it("lo cobrado se reparte como su factura: la parte de licencia va a licencias", () => {
    const lic = { ...SERVICIO, clase: "SERVICIO_Y_LICENCIA" as const, parteDeServicio: 0.347 };
    const r = armar([doc("375", { neto: 1000, total: 1000, clasificacion: lic })], [pago("375", "2026-01-30", 1000)]);
    expect(mes(r, 1).cobrado).toEqual({ servicio: 347, licencias: 653, comisiones: 0 });
  });

  it("una pagada sin conciliar con el banco ya es cobrado; se cuenta aparte, en el mes del pago", () => {
    const r = armar([doc("1", { sinConciliar: true })], [pago("1", "2026-02-02", 1130)]);
    expect(mes(r, 2).cobrado.servicio).toBe(1000);
    expect(mes(r, 2).pagadoSinConciliar).toBe(1000);
  });

  it("los colones cobrados van con la tasa del mes del PAGO", () => {
    const r = armar([doc("1", { moneda: "CRC", neto: 400_000, total: 400_000, pagado: 400_000 })], [pago("1", "2026-02-05", 400_000)]);
    expect(mes(r, 2).cobrado.servicio).toBe(1000);
  });

  it("un pago con el día aproximado (el vencimiento, 15 dic) es cobrado en ese día y se cuenta aparte; ya no queda sin fecha", () => {
    const minec = doc("10", { fuente: "MERCURY", numero: "INV-10", fechaISO: "2026-01-26", neto: 23_687.25, total: 23_687.25, pagado: 23_687.25 });
    const hoy = armar([minec]);
    expect([mes(hoy, 1).cobrado.servicio, mes(hoy, 1).pagadoSinFecha]).toEqual([0, 23_687.25]);
    const r = armar([minec, doc("2")], [pago("10", "2026-01-27", 23_687.25, { aproximado: true }), pago("2", "2026-01-20", 1130)]);
    expect(mes(r, 1)).toMatchObject({ cobrado: { servicio: 24_687.25 }, cobradoConDiaAproximado: { servicio: 23_687.25, licencias: 0, comisiones: 0 }, pagadoSinFecha: 0 });
    expect(r.total.cobradoConDiaAproximado.servicio).toBe(23_687.25);
    expect(r.documentos.find((d) => d.id === "10")?.conDiaAproximado).toEqual([{ periodo: "2026-01", servicio: 23_687.25, licencias: 0 }]);
    expect(r.documentos.find((d) => d.id === "2")?.conDiaAproximado).toEqual([]);
  });
});

describe("porQueNoEsCobrado y sinIva", () => {
  const venta = { clase: "SERVICIO" as const, motivoNoEsVenta: null };
  it("solo un pago vigente de una factura de venta es cobrado", () => {
    expect(porQueNoEsCobrado({ tipo: "PAGO", estadoEspejo: "VIGENTE" }, venta)).toBeNull();
    expect(porQueNoEsCobrado({ tipo: "PAGO", estadoEspejo: "DESHECHO" }, venta)).toBe("DESHECHO");
    expect(porQueNoEsCobrado({ tipo: "NOTA_DE_CREDITO", estadoEspejo: "VIGENTE" }, venta)).toBe("NO_ES_UN_PAGO");
    expect(porQueNoEsCobrado({ tipo: "PAGO", estadoEspejo: "VIGENTE" }, { clase: "NO_ES_VENTA", motivoNoEsVenta: "EN_CERO" })).toBe("EN_CERO");
    expect(porQueNoEsCobrado({ tipo: "PAGO", estadoEspejo: "VIGENTE" }, { clase: "NO_ES_VENTA", motivoNoEsVenta: "ENTRE_SOCIEDADES" })).toBe("ENTRE_SOCIEDADES");
    expect(porQueNoEsCobrado({ tipo: "PAGO", estadoEspejo: "VIGENTE" }, { clase: "NO_ES_VENTA", motivoNoEsVenta: "CONFIRMADO" })).toBe("NO_ES_VENTA");
    expect(porQueNoEsCobrado({ tipo: "PAGO", estadoEspejo: "VIGENTE" }, { clase: "POR_CONFIRMAR", motivoNoEsVenta: null })).toBeNull();
  });

  it("pasa lo aplicado a sin IVA con la proporción de su factura; una en cero no aporta", () => {
    expect(sinIva({ neto: 1000, total: 1130 }, 1130)).toBeCloseTo(1000);
    expect(sinIva({ neto: -1000, total: -1130 }, 565)).toBeCloseTo(500);
    expect(sinIva({ neto: 0, total: 0 }, 100)).toBe(0);
  });
});

describe("⛔ una sola fuente: los documentos no leen cuotas ni escriben nada", () => {
  const raiz = process.cwd();
  const puro = readFileSync(join(raiz, "lib/finanzas/documentos.ts"), "utf8");
  const servidor = readFileSync(join(raiz, "lib/finanzas/documentos-server.ts"), "utf8");
  const clases = readFileSync(join(raiz, "lib/finanzas/clase-de-factura-server.ts"), "utf8");

  it("la función pura no toca la base", () => {
    expect(puro).not.toMatch(/from "@\/lib\/db|prisma/);
  });

  it("los documentos no leen cuotas: una cuota nunca suma a lo facturado ni a lo cobrado", () => {
    for (const src of [puro, servidor, clases]) expect(src).not.toMatch(/prisma\.cobro\b/);
  });

  it("la carga de los documentos solo lee", () => {
    expect(servidor).not.toMatch(/\.(create|createMany|update|updateMany|upsert|delete|deleteMany)\(/);
  });

  it("el clic pide permiso de escritura de Cobranza, y Pendientes solo carga la lista para quien lo tiene", () => {
    const ruta = readFileSync(join(raiz, "app/api/finanzas/facturas/clase/route.ts"), "utf8");
    const handlers = [...ruta.matchAll(/export async function (GET|POST|PUT|PATCH|DELETE)\([^)]*\) \{\s*const guard = await (\w+)\(\);/g)];
    expect(handlers.map((h) => [h[1], h[2]])).toEqual([["POST", "guardCobranzaEditor"]]);
    const pagina = readFileSync(join(raiz, "app/(shell)/finanzas/pendientes/page.tsx"), "utf8");
    expect(pagina).toMatch(/const confirmaClases = await can\(ctx\.teamMember, "cobranza", "write"\);/);
    expect(pagina).toMatch(/confirmaClases\s*\?\s*cargarFacturasPorConfirmar\(/);
  });

  it("la clase usa los mismos contratos de licencia que el punto de equilibrio y lee los recibos de venta", () => {
    const clase = readFileSync(join(raiz, "lib/finanzas/clase-de-factura-server.ts"), "utf8");
    expect(clase).toMatch(/licencias: combinarLicencias\(aMano, contratosDeLasPropuestas\(loVendido\)\)/);
    expect(clase).toMatch(/moveType: \{ in: \["out_invoice", "out_receipt", "out_refund"\] \}/);
  });

  it("la clase solo escribe su propia tabla, con una fila nueva", () => {
    const escrituras = [...clases.matchAll(/prisma\.(\w+)\s*\.(create|createMany|update|updateMany|upsert|delete|deleteMany)\(/g)].map((m) => `${m[1]}.${m[2]}`);
    expect(escrituras).toEqual(["claseConfirmada.create"]);
  });
});
