import { describe, expect, it } from "vitest";
import { deResponsable, ventasSinCobro, type CobroParaRespaldo, type VentaParaRevisar } from "./ventas-sin-cobro";
import {
  amarrarVentas,
  cobraLosMeses,
  revendeLicencias,
  cuotaMensualEstimada,
  planDelTrimestre,
  preguntaDe,
  trimestreDeLaVenta,
  type ClicDeAmarre,
  type RespuestaDeDireccion,
  type ServicioParaAmarrar,
  type VentaParaAmarrar,
} from "./amarre-de-ventas";
import { armarVentasSinServicio, contratoTerminadoDe } from "./ventas-sin-servicio";
import {
  clasificarLicencias,
  esLineaDeLicencia,
  licenciaDeLaVenta,
  partesDeLaVenta,
  PIPELINE_SHARED_SELLING,
  type LineaParaLicencia,
  type VentaParaLicencia,
} from "./licencia-de-la-venta";
import { PIPELINES } from "./pipelines";

const PIPE = "default";
const HOY = "2026-11-13";

const venta = (id: string, p: Partial<VentaParaRevisar> = {}): VentaParaRevisar => ({
  id,
  hubspotDealId: `deal-${id}`,
  nombre: `Venta ${id}`,
  fechaCierre: "2026-09-01",
  monto: 5000,
  moneda: "USD",
  montoConvertidoHubspot: null,
  pipelineId: PIPE,
  clientId: `c-${id}`,
  clienteNombre: `Cliente ${id}`,
  excluida: false,
  noGeneraCobro: false,
  responsableCobroEmail: null,
  ...p,
});

const cobro = (clientId: string, p: Partial<CobroParaRespaldo> = {}): CobroParaRespaldo => ({
  clientId,
  estado: "POR_COBRAR",
  periodo: "2026-09",
  fechaProgramada: "2026-09-15",
  fechaEmision: "2026-09-15",
  fechaCobro: null,
  monto: 5000,
  moneda: "USD",
  ...p,
});

const medir = (ventas: VentaParaRevisar[], cobros: CobroParaRespaldo[] = []) =>
  ventasSinCobro({ anio: 2026, hoyISO: HOY, monedaPresentacion: "USD", tasas: [], ventas, cobros });

describe("los negocios ganados sin cobro (punto 11, 2026-11-13)", () => {
  it("una venta sin nada cargado es pendiente de quien cobra por defecto", () => {
    const [v] = medir([venta("a")]);
    expect(v).toMatchObject({ id: "a", clase: "SIN_COBRANZA", descubierto: 5000, responsable: "mzamora@smarteamcr.com", reasignada: false });
  });

  it("sale sola de la lista cuando lo facturado del cliente la cubre", () => {
    expect(medir([venta("a")], [cobro("c-a")])).toEqual([]);
  });

  it("⭐ las cuotas cargadas sin facturar también la cubren: está en cobranza, la persigue la cola", () => {
    expect(medir([venta("a")], [cobro("c-a", { estado: "PROGRAMADO", fechaEmision: null, periodo: "2026-12", fechaProgramada: "2026-12-15" })])).toEqual([]);
  });

  it("cargado de menos: queda lo que falta, como PARCIAL", () => {
    const [v] = medir([venta("a")], [cobro("c-a", { monto: 1500 })]);
    expect(v).toMatchObject({ clase: "PARCIAL", descubierto: 3500 });
  });

  it("«no genera cobro», o «no es una venta», no es pendiente", () => {
    expect(medir([venta("a", { noGeneraCobro: true }), venta("b", { excluida: true })])).toEqual([]);
  });

  it("⭐ la regla única de lo vendido: una venta de cualquier pipeline pide su cobro (2026-11-13)", () => {
    const [v] = medir([venta("a", { pipelineId: "pipeline-nuevo-de-customer-success" })]);
    expect(v).toMatchObject({ id: "a", clase: "SIN_COBRANZA", descubierto: 5000 });
  });

  it("solo el año de hoy: una venta del año pasado no entra", () => {
    expect(medir([venta("a", { fechaCierre: "2025-12-20" })])).toEqual([]);
  });

  it("la empresa que no está en Nexus también se persigue (SIN_CLIENTE)", () => {
    const [v] = medir([venta("a", { clientId: null, clienteNombre: null })]);
    expect(v.clase).toBe("SIN_CLIENTE");
  });

  it("reasignada: le toca a esa persona y a nadie más", () => {
    const xs = medir([venta("a", { responsableCobroEmail: "avanegas@smarteamcr.com" }), venta("b")]);
    expect(deResponsable(xs, "AVanegas@smarteamcr.com").map((v) => v.id)).toEqual(["a"]);
    expect(deResponsable(xs, "mzamora@smarteamcr.com").map((v) => v.id)).toEqual(["b"]);
    expect(xs.find((v) => v.id === "a")?.reasignada).toBe(true);
  });

  it("manda el monto convertido de HubSpot, como en el reporte", () => {
    const [v] = medir([venta("a", { monto: 3_000_000, moneda: "CRC", montoConvertidoHubspot: 6000 })]);
    expect(v.monto).toBe(6000);
  });
});

// ── Plan «Finanzas para 2027», tanda 2.2 (2026-12-14): cada venta, con el servicio que la cobra ────────────────────────

const KOLBI = "c-kolbi";
const paraAmarrar = (id: string, p: Partial<VentaParaAmarrar> = {}): VentaParaAmarrar => ({
  id,
  nombre: `Venta ${id}`,
  fechaCierre: "2026-09-01",
  clientId: `c-${id}`,
  monto: 5000,
  moneda: "USD",
  montoPresentacion: 5000,
  noGeneraCobro: false,
  ...p,
});
const servicio = (id: string, clientId: string, p: Partial<ServicioParaAmarrar> = {}): ServicioParaAmarrar => ({
  id,
  clientId,
  cuentaId: `cu-${clientId}`,
  descripcion: `Servicio ${id}`,
  moneda: "USD",
  montoTotal: 5000,
  sumaDeCuotas: 5000,
  totalPresentacion: 5000,
  cuotasPresentacion: 5000,
  arranque: "2026-09-15",
  parteDeServicio: 1,
  ...p,
});
const amarrar = (p: Partial<Parameters<typeof amarrarVentas>[0]> & Pick<Parameters<typeof amarrarVentas>[0], "ventas" | "servicios">) =>
  amarrarVentas({ clics: [], respuestas: [], clientesConLicencias: new Set(), ...p });

describe("el amarre de cada venta con su servicio", () => {
  it("cliente, monto (±2 %) y fecha coinciden con un único servicio: Nexus la amarra solo", () => {
    const a = amarrar({ ventas: [paraAmarrar("a")], servicios: [servicio("s1", "c-a", { montoTotal: 5080, sumaDeCuotas: 5080, totalPresentacion: 5080 })] }).get("a")!;
    expect(a).toMatchObject({ estado: "AMARRADA_POR_NEXUS", servicioIds: ["s1"] });
  });

  it("vale lo mismo pero arranca lejos del cierre: dudosa, con la propuesta y el porqué", () => {
    const a = amarrar({ ventas: [paraAmarrar("a")], servicios: [servicio("s1", "c-a", { arranque: "2025-11-01" })] }).get("a")!;
    expect(a.estado).toBe("DUDOSA");
    expect(a.propuesta).toMatchObject({ servicioId: "s1" });
    expect(a.propuesta!.porque).toContain("lejos del cierre");
  });

  it("un servicio que calza con dos ventas no se amarra solo con ninguna", () => {
    const r = amarrar({ ventas: [paraAmarrar("a", { clientId: "c" }), paraAmarrar("b", { clientId: "c" })], servicios: [servicio("s1", "c")] });
    expect(r.get("a")!.estado).toBe("DUDOSA");
    expect(r.get("b")!.estado).toBe("DUDOSA");
  });

  it("dos servicios que calzan: dudosa, que elija una persona", () => {
    const r = amarrar({ ventas: [paraAmarrar("a")], servicios: [servicio("s1", "c-a"), servicio("s2", "c-a")] }).get("a")!;
    expect(r.estado).toBe("DUDOSA");
    expect(r.propuesta!.porque).toContain("2 servicios del cliente coinciden");
  });

  it("lo que decide una persona manda: «No es este servicio» la saca de la propuesta, y vale el clic más nuevo", () => {
    const clics: ClicDeAmarre[] = [
      { ventaId: "a", servicioId: "s1", decision: "AMARRA", por: "mj@x", en: "2026-12-14T10:00:00Z" },
      { ventaId: "a", servicioId: "s1", decision: "NO_ES", por: "mj@x", en: "2026-12-14T11:00:00Z" },
    ];
    const r = amarrar({ ventas: [paraAmarrar("a")], servicios: [servicio("s1", "c-a")], clics }).get("a")!;
    expect(r.estado).toBe("SIN_SERVICIO");
    const otra = amarrar({ ventas: [paraAmarrar("a")], servicios: [servicio("s1", "c-a")], clics: [clics[0]!] }).get("a")!;
    expect(otra).toMatchObject({ estado: "AMARRADA", servicioIds: ["s1"], amarradaPor: "mj@x" });
  });

  it("una empresa con unidades cuenta entera (13 dic): el único de otra ficha que calza se amarra; si solo se parece, se propone", () => {
    const grupos = new Map([["c-a", "g"], ["c-b", "g"]]);
    const r = amarrar({ ventas: [paraAmarrar("a")], servicios: [servicio("s1", "c-b")], grupos }).get("a")!;
    expect(r).toMatchObject({ estado: "AMARRADA_POR_NEXUS", servicioIds: ["s1"] });
    expect(r.porque).toContain("otra ficha de la misma empresa");
    const lejos = amarrar({ ventas: [paraAmarrar("a")], servicios: [servicio("s1", "c-b", { arranque: "2025-11-01" })], grupos }).get("a")!;
    expect(lejos.estado).toBe("DUDOSA");
    expect(lejos.propuesta!.porque).toContain("otra ficha de la misma empresa");
    // Sin grupo, el servicio de otra empresa ni se mira.
    expect(amarrar({ ventas: [paraAmarrar("a")], servicios: [servicio("s1", "c-b")] }).get("a")!.estado).toBe("SIN_SERVICIO");
  });

  it("sin cliente o «no genera cobro» no se amarran", () => {
    const r = amarrar({ ventas: [paraAmarrar("a", { clientId: null }), paraAmarrar("b", { noGeneraCobro: true })], servicios: [] });
    expect(r.get("a")!.estado).toBe("SIN_CLIENTE");
    expect(r.get("b")!.estado).toBe("NO_GENERA_COBRO");
  });

  it("un amarre a un servicio que ya no existe (borrado o en la papelera) no cuenta: la venta vuelve a estar sin servicio", () => {
    const clics: ClicDeAmarre[] = [{ ventaId: "a", servicioId: "s-borrado", decision: "AMARRA", por: "mj@x", en: "2026-12-14T10:00:00Z" }];
    expect(amarrar({ ventas: [paraAmarrar("a")], servicios: [], clics }).get("a")!.estado).toBe("SIN_SERVICIO");
    // Si vuelve de la papelera con su id, el amarre vuelve con él.
    expect(amarrar({ ventas: [paraAmarrar("a")], servicios: [servicio("s-borrado", "c-a")], clics }).get("a")!.estado).toBe("AMARRADA");
  });
});

describe("kölbi: las ventas de un cliente que revende licencias esperan a Alex", () => {
  const q1 = paraAmarrar("q1", { nombre: "EXTENSIÓN DE CONTRATO | KOLBI Q1", fechaCierre: "2026-12-07", clientId: KOLBI, monto: 48_000, montoPresentacion: 48_000 });
  const mkt = paraAmarrar("mkt", { nombre: "KOLBI | RENOVACIÓN MARKETING", fechaCierre: "2026-10-30", clientId: KOLBI, monto: 19_500, montoPresentacion: 19_500 });
  const crc = servicio("crc", KOLBI, { moneda: "CRC", montoTotal: 62_500_000, sumaDeCuotas: 62_500_000, totalPresentacion: 140_449, cuotasPresentacion: 140_449, arranque: "2027-01-01", parteDeServicio: 0.347 });

  it("la pregunta sale del nombre: el trimestre que nombra, del año que sigue si ya pasó", () => {
    expect(trimestreDeLaVenta(q1.nombre, q1.fechaCierre)).toEqual({ anio: 2027, meses: ["2027-01", "2027-02", "2027-03"] });
    expect(trimestreDeLaVenta("Algo Q4", "2026-10-01")).toEqual({ anio: 2026, meses: ["2026-10", "2026-11", "2026-12"] });
    expect(preguntaDe(q1).texto).toBe("¿Los US$48.000 son solo el servicio de enero a marzo de 2027?");
    expect(preguntaDe(mkt)).toEqual({ tipo: "SERVICIO_O_LICENCIA", texto: "¿Los US$19.500 son servicio o licencia?" });
  });

  it("sin la respuesta, ni se amarra ni se propone: «Espera a Alex», aunque haya un servicio que calce", () => {
    const r = amarrar({ ventas: [q1, mkt], servicios: [crc], clientesConLicencias: new Set([KOLBI]) });
    expect(r.get("q1")).toMatchObject({ estado: "ESPERA_A_ALEX", propuesta: null, servicioIds: [] });
    expect(r.get("mkt")!.estado).toBe("ESPERA_A_ALEX");
  });

  it("con «Sí, es solo el servicio» y ₡20.833.333 al mes: el plan de enero a marzo, con la licencia aparte", () => {
    const respuesta: RespuestaDeDireccion = {
      ventaId: "q1", pregunta: "SOLO_EL_SERVICIO", respuesta: "SOLO_EL_SERVICIO", cuotaMensual: 20_833_333, moneda: "CRC", nota: null, por: "alex@x", en: "2026-12-15T10:00:00Z",
    };
    const r = amarrar({ ventas: [q1], servicios: [], respuestas: [respuesta], clientesConLicencias: new Set([KOLBI]), parteDeServicioDe: () => 0.347 }).get("q1")!;
    expect(r.estado).toBe("SIN_SERVICIO");
    expect(r.plan).toEqual({ moneda: "CRC", cuotaMensual: 20_833_333, meses: ["2027-01", "2027-02", "2027-03"], parteDeServicio: 0.347, servicioPorMes: 7_229_166.55, licenciaPorMes: 13_604_166.45 });
    // Ya respondida, la parte de servicio del servicio creado calza con la venta: Nexus la amarra solo.
    const conServicio = amarrar({ ventas: [q1], servicios: [{ ...crc, totalPresentacion: 140_449, cuotasPresentacion: 140_449 }], respuestas: [respuesta], clientesConLicencias: new Set([KOLBI]) }).get("q1")!;
    expect(conServicio.estado).toBe("AMARRADA_POR_NEXUS");
  });

  it("otra ficha de la misma empresa revende licencias: la venta también espera, aunque el único servicio que calza sea el de esa ficha", () => {
    const grupos = new Map([[KOLBI, "g-ice"], ["c-ice-movil", "g-ice"]]);
    const venta = paraAmarrar("m", { clientId: "c-ice-movil" });
    const r = amarrar({ ventas: [venta], servicios: [servicio("s1", KOLBI)], clientesConLicencias: new Set([KOLBI]), grupos }).get("m")!;
    expect(r).toMatchObject({ estado: "ESPERA_A_ALEX", servicioIds: [], propuesta: null });
    expect(r.pregunta!.tipo).toBe("SERVICIO_O_LICENCIA");
  });

  it("dirección dice «es licencia» u «otra cosa»: Nexus ya no la amarra solo, la propone para que una persona confirme", () => {
    const resp = (respuesta: RespuestaDeDireccion["respuesta"]): RespuestaDeDireccion => ({
      ventaId: "mkt", pregunta: "SERVICIO_O_LICENCIA", respuesta, cuotaMensual: null, moneda: null, nota: null, por: "alex@x", en: "2026-12-15T10:00:00Z",
    });
    const s = servicio("s-mkt", KOLBI, { montoTotal: 19_500, sumaDeCuotas: 19_500, totalPresentacion: 19_500, cuotasPresentacion: 19_500, arranque: "2026-11-01" });
    const base = { ventas: [mkt], servicios: [s], clientesConLicencias: new Set([KOLBI]) };
    expect(amarrar({ ...base, respuestas: [resp("SERVICIO")] }).get("mkt")!.estado).toBe("AMARRADA_POR_NEXUS");
    const licencia = amarrar({ ...base, respuestas: [resp("LICENCIA")] }).get("mkt")!;
    expect(licencia).toMatchObject({ estado: "DUDOSA", propuesta: { servicioId: "s-mkt" } });
    expect(licencia.propuesta!.porque).toContain("Dirección dijo «es licencia»");
    expect(amarrar({ ...base, respuestas: [resp("OTRA_COSA")] }).get("mkt")!.estado).toBe("DUDOSA");
  });

  it("el plan se ofrece para crearlo o para terminar el que Nexus dejó a medias; amarrada por una persona, no", () => {
    const respuesta: RespuestaDeDireccion = {
      ventaId: "q1", pregunta: "SOLO_EL_SERVICIO", respuesta: "SOLO_EL_SERVICIO", cuotaMensual: 20_833_333, moneda: "CRC", nota: null, por: "alex@x", en: "2026-12-15T10:00:00Z",
    };
    const base = { ventas: [q1], respuestas: [respuesta], clientesConLicencias: new Set([KOLBI]), parteDeServicioDe: () => 0.347 };
    const clic = (deNexus: boolean): ClicDeAmarre => ({ ventaId: "q1", servicioId: "crc", decision: "AMARRA", por: "mj@x", en: "2026-12-16T10:00:00Z", deNexus });
    const aMedias = amarrar({ ...base, servicios: [{ ...crc, sumaDeCuotas: 0, cuotasPresentacion: 0 }], clics: [clic(true)] }).get("q1")!;
    expect(aMedias).toMatchObject({ estado: "AMARRADA", servicioIds: ["crc"] });
    expect(aMedias.plan).not.toBeNull();
    expect(amarrar({ ...base, servicios: [crc], clics: [clic(false)] }).get("q1")!.plan).toBeNull();
    // El plan de Nexus ya entero (plan activo y sus tres cuotas): no se ofrece «Terminar el plan».
    expect(amarrar({ ...base, servicios: [{ ...crc, conPlan: true, cuotas: 3 }], clics: [clic(true)] }).get("q1")!.plan).toBeNull();
    expect(amarrar({ ...base, servicios: [{ ...crc, conPlan: true, cuotas: 2 }], clics: [clic(true)] }).get("q1")!.plan).not.toBeNull();
  });

  it("la regla de la espera es una sola: el cliente con contrato, o cualquier ficha de su empresa", () => {
    const revende = revendeLicencias(new Set(["kolbi-cr"]), new Map([["kolbi-cr", "ice"], ["kolbi-movil", "ice"], ["otra", "otro-grupo"]]));
    expect([revende("kolbi-cr"), revende("kolbi-movil"), revende("otra"), revende("suelta")]).toEqual([true, true, false, false]);
    expect(revendeLicencias(new Set(["a"]))("a")).toBe(true);
  });

  it("qué servicio de la cuenta ya cobra los meses del plan (crear otro los cobraría dos veces)", () => {
    const plan = { meses: ["2027-01", "2027-02", "2027-03"], cuotaMensual: 20_833_333 };
    const s = (x: Partial<Parameters<typeof cobraLosMeses>[0]>) => cobraLosMeses({ inicio: null, duracionMeses: null, montoTotal: 1, cuotasEnLosMeses: 0, ...x }, plan);
    expect(s({ cuotasEnLosMeses: 1, inicio: "2026-03" })).toBe(true);
    expect(s({ inicio: "2027-02", duracionMeses: 3 })).toBe(true);
    expect(s({ inicio: "2027-04", duracionMeses: 3 })).toBe(false);
    // Un contrato con plazo que arrancó antes y todavía cubre enero; el de 2026 (12 meses) no.
    expect(s({ inicio: "2026-10", duracionMeses: 6 })).toBe(true);
    expect(s({ inicio: "2026-01", duracionMeses: 12 })).toBe(false);
    // La suscripción abierta de kölbi (el contrato del año, desde marzo de 2026) no es la extensión.
    expect(s({ inicio: "2026-03", duracionMeses: null, montoTotal: 69_247_499.8 })).toBe(false);
    // Sin fecha: cuenta si vale lo mismo que el plan o que una cuota (cargado a mano, esperando la confirmación).
    expect(s({ montoTotal: 62_499_999 })).toBe(true);
    expect(s({ montoTotal: 20_833_333 })).toBe(true);
    expect(s({ montoTotal: 69_247_499.8 })).toBe(false);
  });

  it("la cuota que Nexus estima para proponérsela a Alex: la venta en tres meses, dividida por la parte de servicio", () => {
    expect(planDelTrimestre(q1, { respuesta: "OTRA_COSA", cuotaMensual: 1, moneda: "CRC" }, 0.347)).toBeNull();
    // US$48.000 / 3 / 0,3466 a ₡445: unos ₡20,5 millones (el contrato dice ₡20.833.333).
    expect(cuotaMensualEstimada({ nombre: q1.nombre, fechaCierre: q1.fechaCierre, montoPresentacion: 48_000 }, 0.346583, (usd) => usd * 445)).toBe(20_543_420);
  });
});

describe("la lista de ventas sin servicio (hoy / con el cambio)", () => {
  // kölbi factura mucho en 2026 por su contrato viejo: medida por cliente, la extensión de Q1 no aparecía.
  const q1 = venta("q1", { nombre: "EXTENSIÓN DE CONTRATO | KOLBI Q1", fechaCierre: "2026-12-07", clientId: KOLBI, monto: 48_000 });
  const viejo = cobro(KOLBI, { servicioId: "s-viejo", monto: 134_750 });

  it("hoy (por cliente) no aparece; con el cambio (por servicio) sí, entera, con «Espera a Alex»", () => {
    expect(medir([q1], [viejo])).toEqual([]);
    const amarres = amarrar({ ventas: [paraAmarrar("q1", { nombre: q1.nombre, fechaCierre: q1.fechaCierre, clientId: KOLBI, monto: 48_000, montoPresentacion: 48_000 })], servicios: [], clientesConLicencias: new Set([KOLBI]) });
    const lista = ventasSinCobro({ anio: 2026, hoyISO: "2026-12-14", monedaPresentacion: "USD", tasas: [], ventas: [q1], cobros: [viejo], amarres });
    expect(lista).toHaveLength(1);
    expect(lista[0]).toMatchObject({ id: "q1", clase: "SIN_COBRANZA", descubierto: 48_000, amarre: { estado: "ESPERA_A_ALEX", pregunta: "¿Los US$48.000 son solo el servicio de enero a marzo de 2027?" } });
  });

  it("amarrada a su servicio, se respalda con lo que ese servicio factura y sale de la lista", () => {
    const a = venta("a");
    const amarres = amarrar({ ventas: [paraAmarrar("a")], servicios: [servicio("s1", "c-a")] });
    expect(ventasSinCobro({ anio: 2026, hoyISO: HOY, monedaPresentacion: "USD", tasas: [], ventas: [a], cobros: [cobro("c-a", { servicioId: "s1" })], amarres })).toEqual([]);
    // Lo facturado por OTRO servicio del mismo cliente no la cubre.
    const otro = ventasSinCobro({ anio: 2026, hoyISO: HOY, monedaPresentacion: "USD", tasas: [], ventas: [a], cobros: [cobro("c-a", { servicioId: "s9" })], amarres: amarrar({ ventas: [paraAmarrar("a")], servicios: [] }) });
    expect(otro[0]).toMatchObject({ clase: "SIN_COBRANZA", descubierto: 5000, amarre: { estado: "SIN_SERVICIO" } });
  });

  it("Pendientes arma cada venta con su propuesta, sus servicios para elegir y las que Nexus amarró solo", () => {
    const servicios = new Map([
      ["s1", { id: "s1", descripcion: "Onboarding", clientId: "c-a", moneda: "USD", montoTotal: 5000, arranque: "2025-11-01" }],
      ["s2", { id: "s2", descripcion: "Soporte", clientId: "c-b", moneda: "USD", montoTotal: 5000, arranque: "2026-09-15" }],
    ]);
    const amarres = amarrar({
      ventas: [paraAmarrar("a"), paraAmarrar("b")],
      servicios: [servicio("s1", "c-a", { arranque: "2025-11-01" }), servicio("s2", "c-b")],
    });
    const lista = ventasSinCobro({ anio: 2026, hoyISO: HOY, monedaPresentacion: "USD", tasas: [], ventas: [venta("a"), venta("b")], cobros: [cobro("c-b", { servicioId: "s2" })], amarres });
    const r = armarVentasSinServicio({ lista, amarres, servicios, ventas: [{ id: "b", nombre: "Venta b", clienteNombre: "Cliente b", montoUsd: 5000 }], conSql: true });
    expect(r.pendientes.map((v) => [v.id, v.estado, v.propuesta?.texto, v.opciones.map((o) => o.value)])).toEqual([["a", "DUDOSA", "Onboarding", ["s1"]]]);
    expect(r.amarradasPorNexus).toEqual([expect.objectContaining({ id: "b", servicioId: "s2", servicio: "Soporte" })]);
  });

  it("la venta de ACCCSA trae «el contrato terminó en junio» para marcarla con un clic (tanda 3.4); las demás no", () => {
    const acccsa = venta("acccsa", { clienteNombre: "ACCCSA", nombre: "ACCCSA - CONTRATO 2026", monto: 25_200, fechaCierre: "2026-01-19" });
    const lista = ventasSinCobro({ anio: 2026, hoyISO: "2026-12-14", monedaPresentacion: "USD", tasas: [], ventas: [acccsa, venta("a")], cobros: [], amarres: amarrar({ ventas: [paraAmarrar("acccsa"), paraAmarrar("a")], servicios: [] }) });
    const r = armarVentasSinServicio({ lista, amarres: amarrar({ ventas: [paraAmarrar("acccsa"), paraAmarrar("a")], servicios: [] }), servicios: new Map(), ventas: [], conSql: true });
    expect(r.pendientes.find((v) => v.id === "acccsa")?.contratoTerminado).toMatchObject({ mes: "2026-06", boton: "No genera cobro: el contrato terminó en junio" });
    expect(r.pendientes.find((v) => v.id === "a")?.contratoTerminado).toBeNull();
    expect(contratoTerminadoDe("ACCCSA Costa Rica")?.motivo).toContain("junio de 2026");
    expect(contratoTerminadoDe("Grupo ACCC")).toBeNull();
    expect(contratoTerminadoDe(null)).toBeNull();
    // Una venta de ACCCSA cerrada después de junio (una renovación) no es del contrato que terminó.
    expect(contratoTerminadoDe("ACCCSA", "2026-06-30")).not.toBeNull();
    expect(contratoTerminadoDe("ACCCSA", "2027-02-10")).toBeNull();
  });
});

// ── La licencia de cada venta (2026-12-14): servicio, licencia que revendemos o licencia que el cliente le paga a HubSpot ──
const paraLicencia = (nombre: string, p: Partial<VentaParaLicencia> = {}): VentaParaLicencia => ({ id: nombre, nombre, pipelineId: "default", revende: false, lineas: [], ...p });
const linea = (nombre: string, monto: number, p: Partial<LineaParaLicencia> = {}): LineaParaLicencia => ({ nombre, descripcion: null, monto, cantidad: 1, precio: monto, moneda: "USD", ...p });
const grupo = (nombre: string, p: Partial<VentaParaLicencia> = {}) => {
  const l = licenciaDeLaVenta(paraLicencia(nombre, p));
  return [l.grupo, l.directa, l.reventa, l.propuesta];
};

describe("la licencia de cada venta (2026-12-14)", () => {
  it("por el nombre, con las ventas reales de la lista del 14 dic", () => {
    // Hoy salen como ventas sin plan; con el cambio, las de una señal clara van a «La paga el cliente a HubSpot».
    expect(grupo("KAIZEN KAPITAL | HUBS NUEVOS", { pipelineId: PIPELINE_SHARED_SELLING })).toEqual(["DIRECTA", 1, 0, null]);
    expect(grupo("SERVICE PRO + SALES ENT | SFERA LEGAL")).toEqual(["DIRECTA", 1, 0, null]);
    expect(grupo("Intercert - MHP")).toEqual(["DIRECTA", 1, 0, null]);
    expect(grupo("Selvatura - Licencias SALES PRO")).toEqual(["DIRECTA", 1, 0, null]);
    // El mismo nombre de un cliente que le compra las licencias a Smarteam: la revendemos.
    expect(grupo("KOLBI ICE | SALES HUB", { revende: true })).toEqual(["REVENTA", 0, 1, null]);
    expect(grupo("Fundauna - MKT+Sales+Service+Creditos", { revende: true })).toEqual(["REVENTA", 0, 1, null]);
    // …o si un servicio de Cobranza ya la cobra (Spectrum «MKT + SALES», 7.000 contra 6.999 programados).
    const spectrum = licenciaDeLaVenta(paraLicencia("Spectrum - MKT + SALES", { cobradaPor: "Licencias Spectrum" }));
    expect([spectrum.grupo, spectrum.reventa, spectrum.porque]).toEqual(["REVENTA", 1, expect.stringContaining("«Licencias Spectrum»")]);
    // Implementar un hub es servicio, también en inglés.
    expect(grupo("Secure Title - Implementación Sales Hub")).toEqual(["SERVICIO", 0, 0, null]);
    expect(grupo("Euro Stone CR - Re implementación Sales Pro")).toEqual(["SERVICIO", 0, 0, null]);
    expect(grupo("MARKETING HUB | IMPLEMENTATION | CICADEX")).toEqual(["SERVICIO", 0, 0, null]);
    expect(grupo("PLASTIMEX | POTENCIANDO EL USO DE HUBSPOT CRM")).toEqual(["SERVICIO", 0, 0, null]);
    expect(grupo("EXTENSIÓN DE CONTRATO | KOLBI Q1", { revende: true })).toEqual(["SERVICIO", 0, 0, null]);
  });

  it("revisión del 15 dic: un nombre que solo nombra un hub no se da por licencia, y el trabajo por horas es servicio", () => {
    // Puede ser la licencia o el trabajo sobre ese hub: por decidir, con la propuesta; cuenta entera.
    expect(grupo("BLUESAT - SERVICE HUB")).toEqual(["POR_DECIDIR", 0, 0, "LICENCIA_DIRECTA"]);
    expect(grupo("Spectrum - Service Hub")).toEqual(["POR_DECIDIR", 0, 0, "LICENCIA_DIRECTA"]);
    // De un cliente que revende o amarrada, se cobra: la revendemos (cuenta entera igual).
    expect(grupo("KOLBI | SERVICE HUB", { revende: true })).toEqual(["REVENTA", 0, 1, null]);
    // Trabajo de Smarteam con nombre de hub: servicio.
    for (const n of ["Mantenimiento Sales Hub", "Bolsa de horas Service Hub", "Retainer Marketing Hub", "Auditoría Sales Hub", "Horas adicionales - Sales Pro", "Acompañamiento Marketing Hub", "Optimización Service Hub", "Diagnóstico Sales Hub", "Chatbot Service Hub"]) {
      expect(grupo(n)).toEqual(["SERVICIO", 0, 0, null]);
    }
  });

  it("revisión del 15 dic: el nivel en español también es la licencia", () => {
    expect(grupo("Grupo X - Marketing Hub Profesional")).toEqual(["DIRECTA", 1, 0, null]);
    expect(grupo("Grupo X - Service Hub Empresarial")).toEqual(["DIRECTA", 1, 0, null]);
    // Sin «Hub», el nivel en español es el de un servicio.
    expect(grupo("Grupo X - Plan de Marketing Profesional")[0]).toBe("SERVICIO");
    expect(grupo("Grupo X - Data Empresarial")[0]).toBe("SERVICIO");
  });

  it("revisión del 15 dic: una venta sin cliente en Nexus queda por decidir (no se sabe si revende) y la decide dirección", () => {
    expect(grupo("Nueva Empresa SA - Sales Hub Pro", { sinCliente: true })).toEqual(["POR_DECIDIR", 0, 0, null]);
    expect(licenciaDeLaVenta(paraLicencia("Nueva Empresa SA - Sales Hub Pro", { sinCliente: true })).laDecideDireccion).toBe(true);
    expect(licenciaDeLaVenta(paraLicencia("KOLBI | SERVICE HUB", { revende: true })).laDecideDireccion).toBe(true);
    expect(licenciaDeLaVenta(paraLicencia("Intercert - MHP")).laDecideDireccion).toBe(false);
    const conLineas = licenciaDeLaVenta(paraLicencia("Nueva Empresa SA", { sinCliente: true, lineas: [linea("Sales Hub Professional", 3_000)] }));
    expect([conLineas.grupo, conLineas.directa, conLineas.fuente]).toEqual(["POR_DECIDIR", 0, "LINEAS"]);
    // Amarrada a un servicio, aunque no tenga cliente, la factura Smarteam.
    expect(grupo("Nueva Empresa SA - Sales Hub Pro", { sinCliente: true, cobradaPor: "Licencias" })).toEqual(["REVENTA", 0, 1, null]);
  });

  it("lo que Nexus no sabe queda por decidir y cuenta entero como sin plan", () => {
    expect(grupo("Coocique | CRM", { pipelineId: PIPELINE_SHARED_SELLING })).toEqual(["POR_DECIDIR", 0, 0, null]);
    expect(grupo("Grupo Printer - WhatsApp", { pipelineId: PIPELINE_SHARED_SELLING })).toEqual(["POR_DECIDIR", 0, 0, "SERVICIO"]);
    expect(grupo("Hotel Alta - Upgrade + Refresh", { pipelineId: PIPELINE_SHARED_SELLING })).toEqual(["POR_DECIDIR", 0, 0, null]);
    expect(grupo("Ministerio de economía | Renovación")).toEqual(["POR_DECIDIR", 0, 0, null]);
    expect(grupo("KOLBI | RENOVACIÓN MARKETING", { revende: true })).toEqual(["POR_DECIDIR", 0, 0, "LICENCIA_REVENTA"]);
    // Fuera de Shared Selling, un nombre sin licencias es servicio.
    expect(grupo("Coocique | CRM")).toEqual(["SERVICIO", 0, 0, null]);
    expect(PIPELINES.find((p) => p.label === "HubSpot Shared Selling")?.id).toBe(PIPELINE_SHARED_SELLING);
  });

  it("con las líneas de HubSpot manda lo que suman las de licencia; una mixta se parte", () => {
    const lineas = [linea("Sales Hub Professional", 3_000), linea("Implementación Sales Hub", 7_000)];
    expect(esLineaDeLicencia(lineas[0]!)).toBe(true);
    expect(esLineaDeLicencia(lineas[1]!)).toBe(false);
    expect(esLineaDeLicencia(linea("Smarteam SAP ↔ HubSpot Connector", 300))).toBe(false);
    const mixta = licenciaDeLaVenta(paraLicencia("Kaizen | HUBS NUEVOS", { lineas }));
    expect([mixta.grupo, mixta.directa, mixta.fuente]).toEqual(["SERVICIO", 0.3, "LINEAS"]);
    expect(partesDeLaVenta(10_000, mixta)).toEqual({ servicio: 7_000, reventa: 0, directa: 3_000 });
    expect(licenciaDeLaVenta(paraLicencia("x", { lineas, revende: true }))).toMatchObject({ grupo: "REVENTA", reventa: 0.3, directa: 0 });
    // Amarrada a un servicio de Cobranza: con líneas también la revendemos (no se pasa sola al grupo plegado, 15 dic).
    const amarrada = licenciaDeLaVenta(paraLicencia("Spectrum - MKT + SALES", { cobradaPor: "Licencias Spectrum", lineas: [linea("Marketing Hub Professional", 7_000)] }));
    expect([amarrada.grupo, amarrada.reventa, amarrada.directa, amarrada.porque]).toEqual(["REVENTA", 1, 0, expect.stringContaining("«Licencias Spectrum»")]);
    // Ninguna línea de licencia: servicio, aunque el nombre hable de un hub. Con una sola línea, en singular.
    expect(licenciaDeLaVenta(paraLicencia("BLUESAT - SERVICE HUB", { lineas: [linea("Horas de consultoría", 6_000)] }))).toMatchObject({
      grupo: "SERVICIO", fuente: "LINEAS", porque: "Su línea en HubSpot no es una licencia.",
    });
    expect(licenciaDeLaVenta(paraLicencia("x", { lineas: [linea("Horas", 1), linea("Soporte", 2)] })).porque).toBe("Ninguna de sus 2 líneas en HubSpot es una licencia.");
    // Una línea de catálogo con un hub sin nivel sí es licencia.
    expect(esLineaDeLicencia(linea("Service Hub", 1))).toBe(true);
    // Líneas sin monto: no dicen nada, manda el nombre.
    expect(licenciaDeLaVenta(paraLicencia("Intercert - MHP", { lineas: [linea("Service Hub", 0, { monto: null, precio: null })] }))).toMatchObject({ grupo: "DIRECTA", fuente: "NOMBRE" });
  });

  it("la corrección de una persona manda (vale la más nueva) y vale para la venta entera, con líneas o sin ellas", () => {
    const d = (decision: "SERVICIO" | "LICENCIA_DIRECTA" | "LICENCIA_REVENTA", en: string) => ({ ventaId: "Coocique | CRM", decision, nota: null, por: "alex@smarteam.test", en });
    const coocique = paraLicencia("Coocique | CRM", { pipelineId: PIPELINE_SHARED_SELLING });
    expect(licenciaDeLaVenta(coocique, [d("SERVICIO", "2026-12-15T10:00:00Z"), d("LICENCIA_DIRECTA", "2026-12-15T11:00:00Z")])).toMatchObject({ grupo: "DIRECTA", directa: 1, fuente: "PERSONA" });
    expect(licenciaDeLaVenta(coocique, [d("LICENCIA_DIRECTA", "2026-12-15T10:00:00Z"), d("SERVICIO", "2026-12-15T11:00:00Z")])).toMatchObject({ grupo: "SERVICIO", directa: 0 });
    const conLineas = { ...coocique, lineas: [linea("Sales Hub Professional", 3_000), linea("Implementación", 7_000)] };
    expect(licenciaDeLaVenta(conLineas, [d("LICENCIA_REVENTA", "2026-12-15T10:00:00Z")])).toMatchObject({ grupo: "REVENTA", reventa: 1 });
    // «Marketing Hub Professional Onboarding» se lee como servicio, pero es la tarifa que se le paga a HubSpot: la persona
    // dice que la paga el cliente y sale entera (antes quedaban los US$3.000 de servicio para siempre).
    const onboarding = { ...coocique, lineas: [linea("Marketing Hub Professional Onboarding", 3_000)] };
    expect(licenciaDeLaVenta(onboarding).grupo).toBe("SERVICIO");
    expect(licenciaDeLaVenta(onboarding, [d("LICENCIA_DIRECTA", "2026-12-15T10:00:00Z")])).toMatchObject({ grupo: "DIRECTA", directa: 1 });
    // Lo que decidió una persona sin líneas no cambia de alcance cuando llegan.
    expect(licenciaDeLaVenta(conLineas, [d("LICENCIA_DIRECTA", "2026-12-15T10:00:00Z")])).toMatchObject({ grupo: "DIRECTA", directa: 1 });
    expect(clasificarLicencias([coocique, paraLicencia("Intercert - MHP")], [d("SERVICIO", "2026-12-15T10:00:00Z")]).get("Intercert - MHP")?.grupo).toBe("DIRECTA");
  });

  it("hoy / con el cambio: la venta de licencia del cliente sale de las pendientes a su grupo plegado; de una mixta solo cuenta el servicio", () => {
    const kaizen = venta("kaizen", { nombre: "KAIZEN KAPITAL | HUBS NUEVOS", monto: 15_500 });
    const mixta = venta("mixta", { nombre: "Kaizen - Onboarding", monto: 10_000 });
    const amarres = amarrar({ ventas: [paraAmarrar("kaizen"), paraAmarrar("mixta")], servicios: [] });
    const hoy = ventasSinCobro({ anio: 2026, hoyISO: "2026-12-14", monedaPresentacion: "USD", tasas: [], ventas: [kaizen, mixta], cobros: [], amarres });
    expect(hoy.map((v) => [v.id, v.descubierto])).toEqual([["kaizen", 15_500], ["mixta", 10_000]]);

    const licencias = clasificarLicencias(
      [paraLicencia("KAIZEN KAPITAL | HUBS NUEVOS", { id: "kaizen" }), paraLicencia("Kaizen - Onboarding", { id: "mixta", lineas: [linea("Sales Hub Professional", 3_000), linea("Implementación", 7_000)] })],
      [],
    );
    const conLaLicencia = [kaizen, mixta].map((v) => ({ ...v, parteQueNoSeCobra: licencias.get(v.id)!.directa }));
    const lista = ventasSinCobro({ anio: 2026, hoyISO: "2026-12-14", monedaPresentacion: "USD", tasas: [], ventas: conLaLicencia, cobros: [], amarres });
    expect(lista.map((v) => [v.id, v.monto, v.descubierto])).toEqual([["mixta", 10_000, 7_000]]);

    const r = armarVentasSinServicio({
      lista,
      amarres,
      servicios: new Map(),
      ventas: [
        { id: "kaizen", nombre: kaizen.nombre, clienteNombre: "KAIZEN KAPITAL", montoUsd: 15_500, fechaCierre: "2026-09-29", noGeneraCobro: false },
        { id: "mixta", nombre: mixta.nombre, clienteNombre: "KAIZEN KAPITAL", montoUsd: 10_000, fechaCierre: "2026-10-01", noGeneraCobro: false },
      ],
      conSql: true,
      licencias,
      conSqlDeLicencias: false,
    });
    expect(r.pendientes.map((v) => [v.id, v.licencia.grupo, v.licencia.partes])).toEqual([["mixta", "SERVICIO", { servicio: 7_000, reventa: 0, directa: 3_000 }]]);
    expect(r.pagaElCliente).toEqual([expect.objectContaining({ id: "kaizen", monto: 15_500, fuente: "NOMBRE", decididoPor: null })]);
    expect(r.conSqlDeLicencias).toBe(false);
    // Sin licencias (como antes del cambio), todas son servicio y no hay grupo plegado.
    const antes = armarVentasSinServicio({ lista: hoy, amarres, servicios: new Map(), ventas: [], conSql: true });
    expect([antes.pendientes.map((v) => v.licencia.grupo), antes.pagaElCliente]).toEqual([["SERVICIO", "SERVICIO"], []]);
  });
});
