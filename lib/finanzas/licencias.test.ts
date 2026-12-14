/**
 * lib/finanzas/licencias.test.ts — las licencias revendidas por contrato (2026-10-17).
 *
 * Correr: `npx vitest run lib/finanzas/licencias.test.ts --project unit`.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it, expect } from "vitest";
import {
  costoMensual,
  egresosDeLicencias,
  MODO_LICENCIAS_POR_DEFECTO,
  parteDeServicio,
  parteDeServicioDe,
  problemasDeLicencia,
  resumenDeLicencias,
  rigeEn,
  type DatosDeLicencia,
  type LicenciaDeContrato,
} from "./licencias";

const KOLBI = "cmv665y0n0000f4ijbo262y3q";

const lic = (p: Partial<LicenciaDeContrato>): LicenciaDeContrato => ({
  id: "l1",
  cuentaId: KOLBI,
  cuentaNombre: "kölbi",
  moneda: "USD",
  montoContrato: 161_700,
  montoServicio: 26_700,
  proveedor: "HubSpot",
  costoMonto: null,
  costoMoneda: null,
  costoCadaMeses: null,
  desde: null,
  hasta: null,
  fuente: "Anexo 1.0",
  notas: null,
  ...p,
});

describe("la parte de servicio de un contrato", () => {
  it("kölbi, como los anexos: cada factura de US$13.475 trae US$2.225 de servicio y cada una de ₡11.541.250, ₡4.000.000", () => {
    const usd = lic({});
    const crc = lic({ id: "l2", moneda: "CRC", montoContrato: 138_495_000, montoServicio: 48_000_000 });
    expect(Math.round(13_475 * parteDeServicio([usd, crc], KOLBI, "USD", "2026-09"))).toBe(2_225);
    expect(Math.round(11_541_250 * parteDeServicio([usd, crc], KOLBI, "CRC", "2026-09"))).toBe(4_000_000);
  });

  it("una cuenta sin contrato con licencias cuenta todo como servicio", () => {
    expect(parteDeServicio([lic({})], "otra", "USD", "2026-09")).toBe(1);
    expect(parteDeServicio([lic({})], KOLBI, "CRC", "2026-09")).toBe(1);
  });

  it("fuera de su vigencia no aplica", () => {
    const l = lic({ desde: "2026-03-01", hasta: "2026-12-31" });
    expect(rigeEn(l, "2026-02")).toBe(false);
    expect(rigeEn(l, "2026-03")).toBe(true);
    expect(rigeEn(l, "2026-12")).toBe(true);
    expect(parteDeServicio([l], KOLBI, "USD", "2027-01")).toBe(1);
  });

  it("nunca sale de 0 a 1", () => {
    expect(parteDeServicioDe({ montoContrato: 0, montoServicio: 5 })).toBe(1);
    expect(parteDeServicioDe({ montoContrato: 100, montoServicio: 150 })).toBe(1);
    expect(parteDeServicioDe({ montoContrato: 100, montoServicio: 0 })).toBe(0);
  });
});

describe("el costo de la licencia, como gasto (con INGRESO_Y_COSTO)", () => {
  it("un pago trimestral se reparte en tres meses", () => {
    expect(costoMensual({ costoMonto: 70_000, costoCadaMeses: 3 })).toBe(23_333.33);
    expect(costoMensual({ costoMonto: null, costoCadaMeses: 3 })).toBeNull();
  });

  it("da una línea por mes de vigencia y ninguna sin costo cargado", () => {
    const con = lic({ costoMonto: 6000, costoMoneda: "USD", costoCadaMeses: 3, desde: "2026-10-01" });
    const sin = lic({ id: "l2", moneda: "CRC" });
    const e = egresosDeLicencias([con, sin], ["2026-09", "2026-10", "2026-11"]);
    expect(e).toEqual([
      { periodo: "2026-10", concepto: "Licencias HubSpot · kölbi", conceptoClave: "licencia-l1", monto: 2000, moneda: "USD" },
      { periodo: "2026-11", concepto: "Licencias HubSpot · kölbi", conceptoClave: "licencia-l1", monto: 2000, moneda: "USD" },
    ]);
  });

  it("si dos contratos rigen el mismo mes para la misma cuenta y moneda, el costo lo pone el primero (no se cuenta dos veces)", () => {
    const propuesta = lic({ id: "propuesta:bc1", costoMonto: 1200, costoMoneda: "USD", costoCadaMeses: 12, desde: "2026-10-01", hasta: "2027-09-30" });
    const aMano = lic({ costoMonto: 6000, costoMoneda: "USD", costoCadaMeses: 3, desde: "2026-08-01" });
    const e = egresosDeLicencias([propuesta, aMano], ["2026-09", "2026-10"]);
    expect(e.map((x) => [x.periodo, x.conceptoClave, x.monto])).toEqual([
      ["2026-10", "licencia-propuesta:bc1", 100],
      ["2026-09", "licencia-l1", 2000],
    ]);
  });

  it("el resumen dice el porcentaje de servicio con un decimal", () => {
    expect(resumenDeLicencias([lic({})])[0]!.pctServicio).toBe(16.5);
  });
});

describe("lo que se puede guardar", () => {
  const base: DatosDeLicencia = {
    cuentaId: KOLBI, moneda: "USD", montoContrato: 100, montoServicio: 20, proveedor: "HubSpot", costoMonto: null, costoMoneda: null,
    costoCadaMeses: null, desde: null, hasta: null, fuente: "Anexo", notas: null,
  };
  it("un contrato bien cargado no tiene problemas", () => expect(problemasDeLicencia(base)).toEqual([]));
  it("el servicio no puede pasar del contrato, el costo va completo y la fuente es obligatoria", () => {
    expect(problemasDeLicencia({ ...base, montoServicio: 200 })).toHaveLength(1);
    expect(problemasDeLicencia({ ...base, costoMonto: 50 })).toEqual(["El costo va completo: cuánto, en qué moneda y cada cuántos meses."]);
    expect(problemasDeLicencia({ ...base, fuente: "  " })).toHaveLength(1);
    // Un texto que no es número llega como NaN desde el formulario: se dice, no se guarda un null.
    expect(problemasDeLicencia({ ...base, montoServicio: Number.NaN })).toEqual(["La parte de servicio no es un número."]);
    expect(problemasDeLicencia({ ...base, desde: "2026-12-01", hasta: "2026-01-01" })).toHaveLength(1);
  });
});

describe("lo que no cambia el día del deploy", () => {
  it("el modo por defecto es contar solo el servicio, como estaba con kölbi", () => {
    expect(MODO_LICENCIAS_POR_DEFECTO).toBe("SOLO_SERVICIO");
  });

  it("el SQL siembra los dos contratos de kölbi con los números de sus anexos", () => {
    const sql = readFileSync(join(__dirname, "..", "..", "scripts", "sql", "2026-10-17-ficha-f-libro-financiero.sql"), "utf8");
    expect(sql).toMatch(new RegExp(`'licencia-kolbi-usd', '${KOLBI}', 'USD', 161700, 26700`));
    expect(sql).toMatch(new RegExp(`'licencia-kolbi-crc', '${KOLBI}', 'CRC', 138495000, 48000000`));
    expect(sql).toMatch(/ON CONFLICT \("id"\) DO NOTHING/);
  });
});

// ── Plan «Finanzas para 2027», tandas 1.3 y 1.4 (2026-12-14) ─────────────────────────────────────────────────────────
import { proponerLicencias, type ServicioParaProponer } from "./licencias";
import { armarPagosAHubspot, clienteQueNombra, esElMismoPago, soloLosPagos, type PagoVisto } from "./pagos-a-hubspot";

describe("el contrato de licencias que propone Nexus (Fundauna)", () => {
  const meses = (desde: string, n: number, monto: number) =>
    Array.from({ length: n }, (_, i) => {
      const d = new Date(`${desde}-01T00:00:00Z`);
      d.setUTCMonth(d.getUTCMonth() + i);
      return { periodo: d.toISOString().slice(0, 7), monto };
    });
  const licencia: ServicioParaProponer = {
    id: "lic",
    descripcion: "Licenciamiento Mensual",
    cuentaId: "fundauna",
    cuentaNombre: "Fundauna",
    moneda: "CRC",
    cuotas: meses("2026-09", 12, 1037001),
  };
  const plataforma: ServicioParaProponer = { ...licencia, id: "saas", descripcion: "Plataforma tipo SaaS", cuotas: meses("2026-09", 3, 1265600) };

  it("propone licencia pura en los meses en que va sola, y dice qué queda mezclado antes", () => {
    const [p, ...resto] = proponerLicencias([licencia, plataforma], [], new Set());
    expect(resto).toEqual([]);
    expect(p!.datos).toMatchObject({ cuentaId: "fundauna", moneda: "CRC", montoContrato: 9333009, montoServicio: 0, desde: "2026-12-01", hasta: "2027-08-01", proveedor: "HubSpot" });
    expect(p!.porque).toContain("de diciembre de 2026 a agosto de 2027, con la parte de servicio en cero");
    expect(p!.porque).toContain("De septiembre de 2026 a noviembre de 2026 la cuenta tiene otro servicio en CRC");
    expect(p!.porque).toContain("₡3.111.003 de licencias");
  });
  it("sin otro servicio, todo el período con la parte de servicio en cero", () => {
    const [p] = proponerLicencias([licencia], [], new Set());
    expect(p!.datos).toMatchObject({ montoContrato: 12444012, montoServicio: 0, desde: "2026-09-01", hasta: "2027-08-01" });
  });
  it("con otro servicio todos los meses, la parte de servicio de ese otro", () => {
    const [p] = proponerLicencias([licencia, { ...plataforma, cuotas: meses("2026-09", 12, 1265600) }], [], new Set());
    expect(p!.datos).toMatchObject({ montoContrato: 12444012 + 12 * 1265600, montoServicio: 12 * 1265600, desde: "2026-09-01" });
  });
  it("una licencia trimestral con un servicio mensual: ninguna proporción sirve, no propone", () => {
    const trimestral = { ...licencia, cuotas: ["2026-03", "2026-06", "2026-09", "2026-12"].map((periodo) => ({ periodo, monto: 9000 })) };
    const mensual = { ...plataforma, cuotas: meses("2026-01", 12, 1000) };
    expect(proponerLicencias([trimestral, mensual], [], new Set())).toEqual([]);
    // El servicio mensual termina en julio: la licencia va sola desde septiembre.
    const [p] = proponerLicencias([trimestral, { ...mensual, cuotas: meses("2026-01", 7, 1000) }], [], new Set());
    expect(p!.datos).toMatchObject({ montoContrato: 18000, montoServicio: 0, desde: "2026-09-01", hasta: "2026-12-01" });
  });
  it("con un servicio suelto en medio, el contrato rige después del último mes que lo tiene", () => {
    const suelto = { ...plataforma, cuotas: [{ periodo: "2026-10", monto: 500 }, { periodo: "2027-01", monto: 500 }] };
    const [p] = proponerLicencias([licencia, suelto], [], new Set());
    expect(p!.datos).toMatchObject({ montoServicio: 0, desde: "2027-02-01", hasta: "2027-08-01", montoContrato: 7 * 1037001 });
  });
  it("con otro servicio en los mismos meses pero en otra proporción, no propone", () => {
    const distinta = { ...plataforma, cuotas: meses("2026-09", 12, 1265600).map((c, i) => ({ ...c, monto: i < 6 ? 1265600 : 300000 })) };
    expect(proponerLicencias([licencia, distinta], [], new Set())).toEqual([]);
  });
  it("no propone si ya hay contrato en esa cuenta y moneda, si dijeron «No es licencia», o si no es licencia", () => {
    expect(proponerLicencias([licencia], [{ cuentaId: "fundauna", moneda: "CRC" }], new Set())).toEqual([]);
    expect(proponerLicencias([licencia], [], new Set(["servicio:lic"]))).toEqual([]);
    expect(proponerLicencias([plataforma], [], new Set())).toEqual([]);
    // Otro contrato en otra moneda no cuenta.
    expect(proponerLicencias([licencia], [{ cuentaId: "fundauna", moneda: "USD" }], new Set())).toHaveLength(1);
  });
});

describe("los pagos a HubSpot con su cliente", () => {
  const clientes = [
    { cuentaId: "mineco", nombre: "Ministerio de Economía" },
    { cuentaId: "kolbi", nombre: "kölbi (Publimark)" },
  ];
  const pago = (id: string, fechaISO: string, monto: number, extra: Partial<PagoVisto> = {}): PagoVisto => ({
    fuente: "MERCURY",
    id,
    fechaISO,
    monto,
    moneda: "USD",
    cuenta: "Mercury Checking ••6736",
    cuentaMercuryId: "b2c6",
    detalle: "HubSpot",
    ...extra,
  });
  const marzo9 = pago("m-16920", "2026-03-09", 16920);
  const marzo3 = pago("m-18536", "2026-03-03", 18536.82);
  const bac = pago("o-70524", "2026-10-28", 70524, { fuente: "BANCO_ODOO", cuenta: "BAC Dolares (USD)", cuentaMercuryId: null });
  const salidaMineco = { id: "s-0982", fechaISO: "2026-03-09", monto: 16920, cuenta: "Mercury Checking ••0982 (Licenciamiento de Ministerio de Economia SV Anual)", cuentaMercuryId: "9a89" };

  it("el nombre de una cuenta de banco nombra al cliente; el de una cuenta genérica, a nadie", () => {
    expect(clienteQueNombra(salidaMineco.cuenta, clientes)?.cuentaId).toBe("mineco");
    expect(clienteQueNombra("BAC Dolares (USD)", clientes)).toBeNull();
    expect(clienteQueNombra("Mercury Checking ••6736", clientes)).toBeNull();
  });
  it("propone solo con evidencia: la salida del mismo monto de la cuenta de Ministerio; los demás, sin asignar", () => {
    const r = armarPagosAHubspot({ mercury: [marzo3, marzo9], odoo: [bac], salidas: [salidaMineco], clientes, contratos: [], asignaciones: new Map() });
    expect(r.pagos.map((p) => [p.id, p.propuesta?.cuentaId ?? null])).toEqual([
      ["m-18536", null],
      ["m-16920", "mineco"],
      ["o-70524", null],
    ]);
    expect(r.pagos[1]!.propuesta!.porque).toContain("El 9 mar salieron US$16.920 de «Mercury Checking ••0982");
    // La propuesta no suma: hasta que alguien elija, todo está sin asignar.
    expect(r).toMatchObject({ total: 105980.82, porCliente: [], sinAsignar: 105980.82 });
  });
  it("lo que salió de la MISMA cuenta que pagó no es evidencia de nada", () => {
    const deLaMisma = { ...salidaMineco, cuentaMercuryId: "b2c6" };
    const r = armarPagosAHubspot({ mercury: [marzo9], odoo: [], salidas: [deLaMisma], clientes, contratos: [], asignaciones: new Map() });
    expect(r.pagos[0]!.propuesta).toBeNull();
  });
  it("con el costo cargado en el contrato, propone ese cliente (±2 %)", () => {
    const r = armarPagosAHubspot({ mercury: [], odoo: [bac], salidas: [], clientes, contratos: [{ cuentaId: "kolbi", costoMonto: 70000, costoMoneda: "USD" }], asignaciones: new Map() });
    expect(r.pagos[0]!.propuesta?.cuentaId).toBe("kolbi");
  });
  it("lo que elige una persona manda y suma a su cliente; «Sin asignar» no suma a nadie", () => {
    const asignaciones = new Map([
      ["o-70524", { cuentaId: "kolbi", por: "alex@x", en: "2026-12-14T10:00:00Z" }],
      ["m-16920", { cuentaId: null, por: "alex@x", en: "2026-12-14T10:00:00Z" }],
    ]);
    const r = armarPagosAHubspot({ mercury: [marzo9], odoo: [bac], salidas: [salidaMineco], clientes, contratos: [], asignaciones });
    expect(r.porCliente).toEqual([{ cuentaId: "kolbi", cliente: "kölbi (Publimark)", monto: 70524 }]);
    expect(r.sinAsignar).toBe(16920);
    expect(r.pagos.find((p) => p.id === "m-16920")!.asignado).toMatchObject({ cuentaId: null, cliente: null });
  });
  it("quien no es dirección ve los pagos y el total, sin cliente ni quién lo eligió", () => {
    const asignaciones = new Map([["m-16920", { cuentaId: "mineco", por: "alex@x", en: "2026-12-14T10:00:00Z" }]]);
    const r = soloLosPagos(armarPagosAHubspot({ mercury: [marzo3, marzo9], odoo: [], salidas: [salidaMineco], clientes, contratos: [], asignaciones }));
    expect(r).toMatchObject({ total: 35456.82, porCliente: [], sinAsignar: 0, clientes: [] });
    expect(r.pagos.map((p) => [p.monto, p.propuesta, p.asignado, p.cuentaId])).toEqual([
      [18536.82, null, null, null],
      [16920, null, null, null],
    ]);
  });
  it("la página le pasa a quien no es dirección solo los pagos", () => {
    const pagina = readFileSync(join(process.cwd(), "app/(shell)/finanzas/equilibrio/page.tsx"), "utf8");
    expect(pagina).toContain("pagosAHubspot={pagosAHubspot && !esDireccion ? soloLosPagos(pagosAHubspot) : pagosAHubspot}");
  });
  it("un pago del banco de Odoo que es el mismo de Mercury no se cuenta dos veces", () => {
    expect(esElMismoPago({ fechaISO: "2026-01-15", monto: 2982 }, { fechaISO: "2026-01-14", monto: 2982 })).toBe(true);
    const r = armarPagosAHubspot({
      mercury: [pago("m-2982", "2026-01-14", 2982)],
      odoo: [pago("o-2982", "2026-01-15", 2982, { fuente: "BANCO_ODOO", cuentaMercuryId: null })],
      salidas: [],
      clientes,
      contratos: [],
      asignaciones: new Map(),
    });
    expect(r.pagos.map((p) => p.id)).toEqual(["m-2982"]);
  });
});
