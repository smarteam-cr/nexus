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
  costoPropuestoDesdeLosPagos,
  costosDelContrato,
  costoVigenteEn,
  cuentasQueRevendenEn,
  cuentasSinCosto,
  egresosDeLicencias,
  fechasDelCostoCuentan,
  gananciaSobreLicencias,
  mesDelPago,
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
  costos: [],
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
    expect(costoMensual({ monto: 70_000, cadaMeses: 3 })).toBe(23_333.33);
    expect(costoMensual({ monto: Number.NaN, cadaMeses: 3 })).toBeNull();
  });

  it("da una línea por mes de vigencia y ninguna sin costo cargado", () => {
    const con = lic({ costos: [{ proveedor: "HubSpot", monto: 6000, moneda: "USD", cadaMeses: 3 }], desde: "2026-10-01" });
    const sin = lic({ id: "l2", moneda: "CRC" });
    const e = egresosDeLicencias([con, sin], ["2026-09", "2026-10", "2026-11"]);
    expect(e).toEqual([
      { periodo: "2026-10", concepto: "Licencias HubSpot · kölbi", conceptoClave: "licencia-l1", monto: 2000, moneda: "USD" },
      { periodo: "2026-11", concepto: "Licencias HubSpot · kölbi", conceptoClave: "licencia-l1", monto: 2000, moneda: "USD" },
    ]);
  });

  it("si dos contratos rigen el mismo mes para la misma cuenta y moneda, el costo lo pone el primero (no se cuenta dos veces)", () => {
    const propuesta = lic({ id: "propuesta:bc1", costos: [{ proveedor: "HubSpot", monto: 1200, moneda: "USD", cadaMeses: 12 }], desde: "2026-10-01", hasta: "2027-09-30" });
    const aMano = lic({ costos: [{ proveedor: "HubSpot", monto: 6000, moneda: "USD", cadaMeses: 3 }], desde: "2026-08-01" });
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
    cuentaId: KOLBI, moneda: "USD", montoContrato: 100, montoServicio: 20, proveedor: "HubSpot", costos: [],
    desde: null, hasta: null, fuente: "Anexo", notas: null,
  };
  it("un contrato bien cargado no tiene problemas", () => expect(problemasDeLicencia(base)).toEqual([]));
  it("el servicio no puede pasar del contrato, el costo va completo y la fuente es obligatoria", () => {
    expect(problemasDeLicencia({ ...base, montoServicio: 200 })).toHaveLength(1);
    // Desde la tanda 2.1 cada costo es una fila: sin frecuencia, se dice cuál falta y de qué proveedor.
    expect(problemasDeLicencia({ ...base, costos: [{ proveedor: "HubSpot", monto: 50, moneda: "USD", cadaMeses: Number.NaN }] })).toEqual([
      "Elige cada cuántos meses se le paga a HubSpot.",
    ]);
    expect(problemasDeLicencia({ ...base, costos: [{ proveedor: " ", monto: 50, moneda: "EUR", cadaMeses: 40 }] })).toEqual([
      "Cada costo dice a qué proveedor se le paga.",
      "Di en qué moneda se le paga a un proveedor.",
      "Cada cuántos meses se le paga a un proveedor: de 1 a 36.",
    ]);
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
import { armarPagosAHubspot, clienteQueNombra, costosDeHubspot, esElMismoPago, soloLosPagos, type PagoVisto } from "./pagos-a-hubspot";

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
  it("un costo de otro proveedor que vale lo mismo no propone a nadie para un pago a HubSpot", () => {
    const contratos = costosDeHubspot([
      { cuentaId: "otra", costos: [{ proveedor: "WhatsApp", monto: 70000, moneda: "USD" }] },
      { cuentaId: "kolbi", costos: [{ proveedor: " HubSpot ", monto: 70524, moneda: "USD" }, { proveedor: "WhatsApp", monto: 400_000, moneda: "CRC" }] },
    ]);
    expect(contratos).toEqual([{ cuentaId: "kolbi", costoMonto: 70524, costoMoneda: "USD" }]);
    const soloWhatsApp = costosDeHubspot([{ cuentaId: "otra", costos: [{ proveedor: "WhatsApp", monto: 70000, moneda: "USD" }] }]);
    expect(armarPagosAHubspot({ mercury: [], odoo: [bac], salidas: [], clientes, contratos: soloWhatsApp, asignaciones: new Map() }).pagos[0]!.propuesta).toBeNull();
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

// ── Plan «Finanzas para 2027», tanda 2.1 (2026-12-14): uno o varios costos por contrato y la ganancia sobre licencias ──

describe("los costos de cada contrato", () => {
  it("lo cargado en las tres columnas de antes se lee como el primer costo: no se pierde sin copiar nada", () => {
    const viejo = { costoMonto: 70_524, costoMoneda: "USD", costoCadaMeses: 3, proveedor: "HubSpot" };
    expect(costosDelContrato([], viejo)).toEqual([{ proveedor: "HubSpot", monto: 70_524, moneda: "USD", cadaMeses: 3 }]);
    // Con filas, mandan las filas; un costo viejo a medias no se inventa.
    const fila = { proveedor: "Infobip", monto: 900, moneda: "USD", cadaMeses: 1 };
    expect(costosDelContrato([fila], viejo)).toEqual([fila]);
    expect(costosDelContrato([], { ...viejo, costoCadaMeses: null })).toEqual([]);
  });

  it("cada costo es su propio gasto, con su proveedor: el primero conserva la clave de antes", () => {
    const l = lic({
      costos: [
        { proveedor: "HubSpot", monto: 70_524, moneda: "USD", cadaMeses: 3 },
        { proveedor: "Infobip", monto: 900, moneda: "USD", cadaMeses: 1 },
      ],
    });
    expect(egresosDeLicencias([l], ["2027-01"])).toEqual([
      { periodo: "2027-01", concepto: "Licencias HubSpot · kölbi", conceptoClave: "licencia-l1", monto: 23_508, moneda: "USD" },
      { periodo: "2027-01", concepto: "Licencias Infobip · kölbi", conceptoClave: "licencia-l1:2", monto: 900, moneda: "USD" },
    ]);
  });

  it("un cliente con licencia y sin costo en ninguno de sus contratos se cuenta una vez (kölbi tiene dos)", () => {
    const usd = lic({});
    const crc = lic({ id: "l2", moneda: "CRC", montoContrato: 138_495_000, montoServicio: 48_000_000 });
    expect(cuentasSinCosto([usd, crc])).toBe(1);
    // El costo de HubSpot va en el contrato en dólares: con eso el cliente ya tiene costo.
    expect(cuentasSinCosto([{ ...usd, costos: [{ proveedor: "HubSpot", monto: 70_524, moneda: "USD", cadaMeses: 3 }] }, crc])).toBe(0);
  });
});

describe("la ganancia sobre licencias (hoy / con el cambio)", () => {
  const conCosto = lic({ costos: [{ proveedor: "HubSpot", monto: 70_524, moneda: "USD", cadaMeses: 3 }] });
  const crc = lic({ id: "l2", moneda: "CRC", montoContrato: 138_495_000, montoServicio: 48_000_000 });
  const fundauna = lic({ id: "l3", cuentaId: "fundauna", cuentaNombre: "Fundauna", moneda: "CRC", montoContrato: 9_333_009, montoServicio: 0 });
  const meses = ["2026-07", "2026-08", "2026-09"];
  // Lo facturado como licencia de kölbi cada mes: US$11.250 del contrato en dólares y ₡7.541.250 del de colones.
  const facturado = meses.flatMap((periodo) => [
    { cuentaId: KOLBI, cuentaNombre: "kölbi", periodo, monto: 11_250, moneda: "USD" },
    { cuentaId: KOLBI, cuentaNombre: "kölbi", periodo, monto: 7_541_250, moneda: "CRC" },
    { cuentaId: "fundauna", cuentaNombre: "Fundauna", periodo, monto: 1_037_001, moneda: "CRC" },
  ]);
  const aDolares = (monto: number, moneda: string) => (moneda === "CRC" ? monto / 500 : monto);

  it("kölbi: lo facturado como licencia menos US$70.524 por trimestre a HubSpot", () => {
    const g = gananciaSobreLicencias({ licencias: [conCosto, crc, fundauna], facturado, periodos: meses, monedaPresentacion: "USD", convertir: aDolares });
    const kolbi = g.porCuenta.find((c) => c.cuentaId === KOLBI)!;
    expect(kolbi.facturado).toBe(78_997.5);
    expect(kolbi.costo).toBe(70_524);
    expect(kolbi.ganancia).toBe(8_473.5);
    // Fundauna no tiene costo: se lista, pero no suma a la ganancia.
    expect(g.porCuenta.find((c) => c.cuentaId === "fundauna")).toMatchObject({ costo: null, ganancia: null, facturado: 6_222.01 });
    expect(g).toMatchObject({ desde: "2026-07", hasta: "2026-09", facturado: 78_997.5, costo: 70_524, ganancia: 8_473.5, facturadoSinCosto: 6_222.01, sinTasa: 0 });
  });

  it("con dos proveedores en el mismo contrato, la ganancia resta los dos (HubSpot por trimestre y WhatsApp por mes)", () => {
    // kölbi no paga Infobip aparte (Alex, 14 dic): el segundo proveedor es de ejemplo.
    const conDos = lic({
      costos: [
        { proveedor: "HubSpot", monto: 70_524, moneda: "USD", cadaMeses: 3, mesesDeCredito: 2 },
        { proveedor: "WhatsApp", monto: 900, moneda: "USD", cadaMeses: 1 },
      ],
    });
    const g = gananciaSobreLicencias({ licencias: [conDos, crc], facturado, periodos: meses, monedaPresentacion: "USD", convertir: aDolares });
    expect(g.porCuenta.find((c) => c.cuentaId === KOLBI)).toMatchObject({ facturado: 78_997.5, costo: 73_224, ganancia: 5_773.5 });
  });

  it("el crédito del proveedor corre el pago, no la ganancia: la factura de HubSpot de enero de 2027 se paga en marzo", () => {
    expect(mesDelPago({ mesesDeCredito: 2 }, "2027-01")).toBe("2027-03");
    expect(mesDelPago({ mesesDeCredito: 2 }, "2026-11")).toBe("2027-01");
    expect(mesDelPago({ mesesDeCredito: null }, "2026-11")).toBe("2026-11");
    expect(mesDelPago({}, "2026-12")).toBe("2026-12");
  });

  it("un costo con «desde» cuenta solo desde ese mes: lo facturado antes no entra en la ganancia (kölbi, 14 dic)", () => {
    // Hoy (sin meses): el contrato de kölbi no tiene fecha y los US$70.524 por trimestre caen en todos los meses que se
    // miran. Con el cambio: HubSpot desde septiembre, y julio y agosto quedan «sin costo» (no dejan ganancia falsa).
    const sinMes = gananciaSobreLicencias({ licencias: [conCosto, crc], facturado, periodos: meses, monedaPresentacion: "USD", convertir: aDolares });
    expect(sinMes.porCuenta.find((c) => c.cuentaId === KOLBI)).toMatchObject({ facturado: 78_997.5, costo: 70_524, ganancia: 8_473.5, facturadoSinCosto: 0 });
    const desdeSep = lic({ costos: [{ proveedor: "HubSpot", monto: 70_524, moneda: "USD", cadaMeses: 3, desdeMes: "2026-09" }] });
    const g = gananciaSobreLicencias({ licencias: [desdeSep, crc], facturado, periodos: meses, monedaPresentacion: "USD", convertir: aDolares });
    expect(g.porCuenta.find((c) => c.cuentaId === KOLBI)).toMatchObject({ facturado: 78_997.5, costo: 23_508, ganancia: 2_824.5, facturadoSinCosto: 52_665 });
    // En el total también entra lo de Fundauna, que no tiene costo (US$6.222,01).
    expect(g).toMatchObject({ facturado: 26_332.5, costo: 23_508, ganancia: 2_824.5, facturadoSinCosto: 58_887.01 });
    // Con «hasta» en julio: solo julio tiene costo.
    const soloJulio = lic({ costos: [{ proveedor: "HubSpot", monto: 70_524, moneda: "USD", cadaMeses: 3, hastaMes: "2026-07" }] });
    const j = gananciaSobreLicencias({ licencias: [soloJulio, crc], facturado, periodos: meses, monedaPresentacion: "USD", convertir: aDolares });
    expect(j.porCuenta.find((c) => c.cuentaId === KOLBI)).toMatchObject({ costo: 23_508, ganancia: 2_824.5, facturadoSinCosto: 52_665 });
    // Un costo que no vale en ningún mes mirado: la cuenta queda «sin costo», como sin cargar.
    const despues = lic({ costos: [{ proveedor: "HubSpot", monto: 70_524, moneda: "USD", cadaMeses: 3, desdeMes: "2027-01" }] });
    const d = gananciaSobreLicencias({ licencias: [despues, crc], facturado, periodos: meses, monedaPresentacion: "USD", convertir: aDolares });
    expect(d.porCuenta.find((c) => c.cuentaId === KOLBI)).toMatchObject({ costo: null, ganancia: null, facturadoSinCosto: 78_997.5, costoEnOtrosMeses: true });
    expect(d.ganancia).toBe(0);
  });

  it("un costo sin meses da lo mismo que antes del 14 dic, también cuando la cuota se cobra después de que el contrato terminó", () => {
    // La revisión del 14 dic: un contrato de enero a junio, US$800 al mes al proveedor y US$1.000 facturados de febrero a
    // julio (la cuota de junio se cobra en julio). Antes: 6.000 − 4.800 = 1.200. Tiene que seguir dando 1.200.
    const seisMeses = ["2026-01", "2026-02", "2026-03", "2026-04", "2026-05", "2026-06", "2026-07"];
    const fx = seisMeses.slice(1).map((periodo) => ({ cuentaId: "x", cuentaNombre: "X", periodo, monto: 1_000, moneda: "USD" }));
    const conFin = lic({ id: "x1", cuentaId: "x", cuentaNombre: "X", desde: "2026-01-01", hasta: "2026-06-30", costos: [{ proveedor: "HubSpot", monto: 800, moneda: "USD", cadaMeses: 1 }] });
    const g = gananciaSobreLicencias({ licencias: [conFin], facturado: fx, periodos: seisMeses, monedaPresentacion: "USD", convertir: aDolares });
    expect(g.porCuenta[0]).toMatchObject({ facturado: 6_000, costo: 4_800, ganancia: 1_200, facturadoSinCosto: 0 });
    // Una propuesta ganada sin costo que tapa al contrato de abril a junio: el costo no cae esos meses, lo facturado sí
    // cuenta (como antes): 6.000 − 4 × 800.
    const propuesta = lic({ id: "propuesta:x", cuentaId: "x", cuentaNombre: "X", desde: "2026-04-01", hasta: "2026-06-30" });
    const t = gananciaSobreLicencias({ licencias: [propuesta, { ...conFin, hasta: null }], facturado: fx, periodos: seisMeses, monedaPresentacion: "USD", convertir: aDolares });
    expect(t.porCuenta[0]).toMatchObject({ facturado: 6_000, costo: 3_200, ganancia: 2_800, facturadoSinCosto: 0 });
    // Un contrato con costo que ya no rige en ningún mes mirado: la cuenta queda sin costo, como antes.
    const viejo = { ...conFin, desde: "2025-01-01", hasta: "2025-12-31" };
    const v = gananciaSobreLicencias({ licencias: [viejo], facturado: fx, periodos: seisMeses, monedaPresentacion: "USD", convertir: aDolares });
    expect(v.porCuenta[0]).toMatchObject({ costo: null, ganancia: null, facturadoSinCosto: 6_000 });
    // Con meses en el costo, ahí sí cuenta solo lo facturado en ellos: hasta abril, febrero a abril.
    const hastaAbril = { ...conFin, costos: [{ ...conFin.costos[0]!, hastaMes: "2026-04" }] };
    const a = gananciaSobreLicencias({ licencias: [hastaAbril], facturado: fx, periodos: seisMeses, monedaPresentacion: "USD", convertir: aDolares });
    expect(a.porCuenta[0]).toMatchObject({ facturado: 6_000, costo: 3_200, ganancia: -200, facturadoSinCosto: 3_000 });
  });

  it("con las cuotas (lo facturado sin nombre), una cuenta sin costo se nombra por su contrato", () => {
    const sinNombre = facturado.map((f) => ({ cuentaId: f.cuentaId, periodo: f.periodo, monto: f.monto, moneda: f.moneda }));
    const g = gananciaSobreLicencias({ licencias: [lic({}), crc], facturado: sinNombre, periodos: meses, monedaPresentacion: "USD", convertir: aDolares });
    expect(g.porCuenta.map((c) => c.cuentaNombre)).toEqual(["Sin nombre", "kölbi"].sort((a, b) => a.localeCompare(b, "es")));
    expect(g.porCuenta.find((c) => c.cuentaId === KOLBI)).toMatchObject({ cuentaNombre: "kölbi", costo: null, costoEnOtrosMeses: false });
  });

  it("el egreso de la licencia (con «ingreso completo») sale solo en los meses en que vale el costo", () => {
    const desdeSep = lic({ costos: [{ proveedor: "HubSpot", monto: 70_524, moneda: "USD", cadaMeses: 3, desdeMes: "2026-09" }] });
    expect(egresosDeLicencias([desdeSep], meses).map((e) => e.periodo)).toEqual(["2026-09"]);
    expect(egresosDeLicencias([conCosto], meses).map((e) => e.periodo)).toEqual(meses);
  });

  it("hoy, sin costos cargados, no hay ganancia que afirmar: todo es «sin costo»", () => {
    const g = gananciaSobreLicencias({ licencias: [lic({}), crc], facturado, periodos: meses, monedaPresentacion: "USD", convertir: aDolares });
    expect(g.ganancia).toBe(0);
    expect(g.porCuenta.every((c) => c.costo === null)).toBe(true);
  });

  it("un mes sin tasa no suma y se cuenta", () => {
    const g = gananciaSobreLicencias({
      licencias: [conCosto, crc],
      facturado,
      periodos: meses,
      monedaPresentacion: "USD",
      convertir: (m, moneda, periodo) => (moneda === "CRC" && periodo === "2026-09" ? null : aDolares(m, moneda)),
    });
    expect(g.sinTasa).toBe(2);
  });
});

describe("desde y hasta qué mes vale un costo (14 dic)", () => {
  it("sin meses vale siempre; con meses, inclusive de los dos lados", () => {
    expect(costoVigenteEn({}, "2026-01")).toBe(true);
    expect(costoVigenteEn({ desdeMes: null, hastaMes: null }, "2030-12")).toBe(true);
    expect(costoVigenteEn({ desdeMes: "2026-10" }, "2026-09")).toBe(false);
    expect(costoVigenteEn({ desdeMes: "2026-10" }, "2026-10")).toBe(true);
    expect(costoVigenteEn({ desdeMes: "2026-10", hastaMes: "2027-03" }, "2027-03")).toBe(true);
    expect(costoVigenteEn({ desdeMes: "2026-10", hastaMes: "2027-03" }, "2027-04")).toBe(false);
  });

  it("unos meses que empiezan con el contrato no cuentan; unos que lo acortan, sí", () => {
    const contrato = { desde: "2026-03-15", hasta: null };
    expect(fechasDelCostoCuentan({ desdeMes: "2026-03" }, contrato)).toBe(false);
    expect(fechasDelCostoCuentan({}, contrato)).toBe(false);
    expect(fechasDelCostoCuentan({ desdeMes: "2026-10" }, contrato)).toBe(true);
    expect(fechasDelCostoCuentan({ hastaMes: "2027-03" }, contrato)).toBe(true);
    // kölbi: el contrato no tiene fecha, así que cualquier mes del costo dice algo.
    expect(fechasDelCostoCuentan({ desdeMes: "2026-10" }, { desde: null, hasta: null })).toBe(true);
    expect(fechasDelCostoCuentan({ hastaMes: "2026-12" }, { desde: null, hasta: "2026-12-31" })).toBe(false);
  });

  it("un mes mal escrito o al revés no se guarda", () => {
    const base: DatosDeLicencia = {
      cuentaId: KOLBI,
      moneda: "USD",
      montoContrato: 161_700,
      montoServicio: 26_700,
      proveedor: "HubSpot",
      costos: [{ proveedor: "HubSpot", monto: 70_524, moneda: "USD", cadaMeses: 3, desdeMes: "2026-10", hastaMes: "2027-09" }],
      desde: null,
      hasta: null,
      fuente: "Anexo",
      notas: null,
    };
    expect(problemasDeLicencia(base)).toEqual([]);
    expect(problemasDeLicencia({ ...base, costos: [{ ...base.costos[0]!, desdeMes: "2026-13" }] })).toEqual(["Desde qué mes vale lo de HubSpot: elige un mes."]);
    expect(problemasDeLicencia({ ...base, costos: [{ ...base.costos[0]!, desdeMes: "2027-10" }] })).toEqual(["Lo de HubSpot: «desde» va antes de «hasta»."]);
  });

  it("las cuentas que revenden licencias en un mes: con parte de licencia y que rigen ese mes", () => {
    const kolbi = lic({});
    const todoServicio = lic({ id: "l4", cuentaId: "otra", montoServicio: 161_700 });
    const desde2027 = lic({ id: "l5", cuentaId: "fundauna", desde: "2027-01-01" });
    expect([...cuentasQueRevendenEn([kolbi, todoServicio, desde2027], "2026-10")]).toEqual([KOLBI]);
    expect([...cuentasQueRevendenEn([kolbi, todoServicio, desde2027], "2027-02")].sort()).toEqual([KOLBI, "fundauna"].sort());
    // Un contrato que terminó en junio sigue contando en julio: su última cuota puede cobrarse ese mes.
    const terminado = lic({ id: "l6", cuentaId: "termino", hasta: "2026-06-30" });
    expect(cuentasQueRevendenEn([terminado], "2026-07").has("termino")).toBe(true);
  });
});

describe("el costo que propone Nexus desde los pagos a HubSpot", () => {
  it("dos pagos a tres meses: el último, cada tres meses", () => {
    const p = costoPropuestoDesdeLosPagos([
      { fechaISO: "2026-12-10", monto: 70_524, moneda: "USD" },
      { fechaISO: "2026-09-10", monto: 70_100, moneda: "USD" },
    ]);
    expect(p).toMatchObject({ proveedor: "HubSpot", monto: 70_524, moneda: "USD", cadaMeses: 3 });
  });

  it("con un solo pago no sabe cada cuántos meses, y lo dice; sin pagos no propone", () => {
    expect(costoPropuestoDesdeLosPagos([{ fechaISO: "2026-12-10", monto: 70_524, moneda: "USD" }])).toMatchObject({
      cadaMeses: null,
      porque: expect.stringContaining("Con un solo pago Nexus no sabe cada cuántos meses"),
    });
    expect(costoPropuestoDesdeLosPagos([])).toBeNull();
    expect(costoPropuestoDesdeLosPagos([{ fechaISO: "2026-12-10", monto: 5_000, moneda: "CRC" }])).toBeNull();
  });
});
