import { describe, expect, it } from "vitest";
import { conRecurrenciaProyectada, recurrenciaProyectada, reporteConRecurrenciaProyectada, type SuscripcionParaProyectar } from "./recurrencia-proyectada";
import {
  armarSuscripciones,
  mesesDeLaFactura,
  mesesFacturados,
  montoMensualDe,
  problemaAlConfirmar,
  type DecisionSobreLaSuscripcion,
  type FacturaParaSuscripcion,
  type ServicioParaSuscripcion,
} from "./suscripciones-propuestas";

const base: SuscripcionParaProyectar = {
  montoMensual: 2000,
  moneda: "USD",
  fechaInicioFacturacion: "2026-09-15",
  duracionMeses: 12,
  contratoFin: null,
  diaCobroAncla: null,
  ultimaCuotaCargada: 7, // cargada hasta marzo de 2027 (hoy + 3)
};

describe("recurrenciaProyectada", () => {
  it("proyecta desde la cuota que sigue a la última cargada hasta el fin del contrato", () => {
    const out = recurrenciaProyectada([base], { hoyISO: "2026-12-11", hastaPeriodo: "2027-12" });
    // Cuotas 8..12 = abr–ago de 2027; la 13 (15-sep) cae el día del fin y no se cobra.
    expect(out.map((c) => c.periodo)).toEqual(["2027-04", "2027-05", "2027-06", "2027-07", "2027-08"]);
    expect(out.every((c) => c.monto === 2000 && c.moneda === "USD")).toBe(true);
  });

  it("sin fin de contrato llega hasta el último mes pedido", () => {
    const out = recurrenciaProyectada([{ ...base, duracionMeses: null }], { hoyISO: "2026-12-11", hastaPeriodo: "2027-12" });
    expect(out.at(-1)?.periodo).toBe("2027-12");
    expect(out).toHaveLength(9);
  });

  it("el fin escrito en el contrato manda sobre la duración", () => {
    const out = recurrenciaProyectada([{ ...base, contratoFin: "2027-06-01" }], { hoyISO: "2026-12-11", hastaPeriodo: "2027-12" });
    expect(out.map((c) => c.periodo)).toEqual(["2027-04", "2027-05"]);
  });

  it("no proyecta meses que ya pasaron ni lo ya cargado", () => {
    const out = recurrenciaProyectada([{ ...base, ultimaCuotaCargada: null, duracionMeses: null }], { hoyISO: "2026-12-11", hastaPeriodo: "2027-01" });
    expect(out.map((c) => c.periodo)).toEqual(["2026-12", "2027-01"]);
  });

  it("con «desde» (tanda 3.2) no proyecta los meses anteriores al primer mes de la suscripción", () => {
    // Un servicio que lo continúa desde abril de 2027, sin cuotas cargadas: nada en enero, febrero ni marzo.
    const out = recurrenciaProyectada([{ ...base, ultimaCuotaCargada: null, duracionMeses: null, fechaInicioFacturacion: "2026-12-15", desdePeriodo: "2027-04" }], {
      hoyISO: "2026-12-14",
      hastaPeriodo: "2027-06",
    });
    expect(out.map((c) => c.periodo)).toEqual(["2027-04", "2027-05", "2027-06"]);
  });

  it("sin inicio o sin monto no inventa nada", () => {
    expect(recurrenciaProyectada([{ ...base, fechaInicioFacturacion: null }], { hoyISO: "2026-12-11", hastaPeriodo: "2027-12" })).toEqual([]);
    expect(recurrenciaProyectada([{ ...base, montoMensual: 0 }], { hoyISO: "2026-12-11", hastaPeriodo: "2027-12" })).toEqual([]);
  });
});

describe("conRecurrenciaProyectada: un solo «Por facturar»", () => {
  it("suma lo proyectado del mes, y sin nada que sumar devuelve el mismo mes", () => {
    const m = { periodo: "2027-03", pendienteFacturar: 5000, facturado: 0 };
    expect(conRecurrenciaProyectada(m, { "2027-03": 2000 }).pendienteFacturar).toBe(7000);
    expect(conRecurrenciaProyectada(m, { "2027-04": 2000 })).toBe(m);
    expect(conRecurrenciaProyectada(m, undefined)).toBe(m);
  });
  it("el reporte entero: la meta lee lo mismo que el gráfico", () => {
    const r = { meses: [{ periodo: "2027-01", pendienteFacturar: 100 }, { periodo: "2027-02", pendienteFacturar: 0 }], recurrenciaProyectada: { "2027-02": 50 } };
    expect(reporteConRecurrenciaProyectada(r).meses.map((m) => m.pendienteFacturar)).toEqual([100, 50]);
    const sin = { meses: r.meses };
    expect(reporteConRecurrenciaProyectada(sin)).toBe(sin);
    // Una sola vez: aplicarlo de nuevo no suma dos veces, y el total del año lo lleva.
    const conTotal = { ...r, indicadores: { pendienteFacturarTotal: 100 } };
    const una = reporteConRecurrenciaProyectada(conTotal);
    expect(una.indicadores.pendienteFacturarTotal).toBe(150);
    expect(una.meses[1]).toMatchObject({ pendienteFacturar: 50, recurrenciaProyectada: 50 });
    const dos = reporteConRecurrenciaProyectada(una);
    expect(dos.meses.map((m) => m.pendienteFacturar)).toEqual([100, 50]);
    expect(dos.indicadores.pendienteFacturarTotal).toBe(150);
  });
});

// ── Lo mensual que sigue solo (tanda 3.2, 2026-12-14) ──────────────────────────────────────────────────────────────────

const HOY_T3 = "2026-12-14";
const cuotas = (desde: string, n: number, monto: number) =>
  Array.from({ length: n }, (_, i) => {
    const [a, m] = desde.split("-").map(Number) as [number, number];
    const t = a * 12 + (m - 1) + i;
    return { numCuota: i + 1, periodo: `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, "0")}`, monto };
  });
const svc = (over: Partial<ServicioParaSuscripcion> = {}): ServicioParaSuscripcion => ({
  id: "s-amc",
  cuentaId: "c-amc",
  clienteNombre: "AMC",
  descripcion: "conectores-saas: Smartflow AMC",
  estado: "ACTIVO",
  modalidad: "RECURRENTE",
  montoTotal: 3000,
  moneda: "USD",
  fechaInicioFacturacion: "2026-01-05",
  duracionMeses: 12,
  tipo: "SMARTFLOW",
  planActivo: "PAREJO",
  cobros: cuotas("2026-01", 12, 250),
  ...over,
});
const armar = (servicios: ServicioParaSuscripcion[], extra: { facturas?: Map<string, FacturaParaSuscripcion[]>; decisiones?: DecisionSobreLaSuscripcion[]; revende?: string[] } = {}) =>
  armarSuscripciones({
    servicios,
    facturas: extra.facturas ?? new Map(),
    decisiones: extra.decisiones ?? [],
    revendeLicencias: (c) => (extra.revende ?? []).includes(c),
    hoyISO: HOY_T3,
    conSql: true,
  });

describe("armarSuscripciones", () => {
  it("propone que siga solo desde el mes que sigue a la última cuota, en un servicio que lo continúa si no cobra su total cada mes", () => {
    // AMC: 12 cuotas de US$250 de enero a diciembre de 2026, plan parejo de US$3.000: en 2027 se queda sin cuotas.
    const l = armar([svc()]);
    expect(l.propuestas).toHaveLength(1);
    const p = l.propuestas[0]!;
    expect(p).toMatchObject({ desde: "2027-01", montoMensual: 250, estado: "PROPUESTA", enElMismoServicio: false, mesesAtrasados: [] });
    expect(p.porqueDesde).toContain("diciembre de 2026");
    // Si el servicio ya cobra su monto cada mes, la suscripción queda en el mismo.
    expect(armar([svc({ montoTotal: 250 })]).propuestas[0]?.enElMismoServicio).toBe(true);
  });

  it("deja fuera lo que no es recurrente, lo que ya es suscripción, lo que ya no se factura y lo que no está activo", () => {
    expect(armar([svc({ tipo: "PROYECTO" })]).propuestas).toEqual([]);
    expect(armar([svc({ planActivo: "SUSCRIPCION" })]).propuestas).toEqual([]);
    expect(armar([svc({ estado: "PAUSADO" })]).propuestas).toEqual([]);
    // Club de Amantes: la última cuota fue en octubre y no hay facturas después: no se sigue facturando.
    expect(armar([svc({ cobros: cuotas("2026-01", 10, 250) })]).propuestas).toEqual([]);
  });

  it("RC Inmobiliaria queda fuera: «nada de RC en 2027»", () => {
    const l = armar([svc({ clienteNombre: "RC Inmobiliaria", descripcion: "continuidad-web: Hosting RC" })]);
    expect(l.propuestas).toEqual([]);
    expect(l.fuera[0]?.porque).toContain("nada de RC en 2027");
  });

  it("FACO · Honda espera a Alex y no se puede confirmar hasta que dirección conteste", () => {
    const honda = svc({ id: "s-faco", clienteNombre: "Honda Costa Rica", descripcion: "continuidad-crm: RevOps FACO", tipo: "IMPLEMENTACION_RECURRENTE", montoTotal: 4000, cobros: cuotas("2026-04", 12, 4000) });
    const sinRespuesta = armar([honda]).propuestas[0]!;
    expect(sinRespuesta).toMatchObject({ estado: "ESPERA_A_ALEX", pregunta: "¿sigue después de marzo?", desde: "2027-04", enElMismoServicio: true });
    expect(problemaAlConfirmar(sinRespuesta, "2027-04", "2027-03", HOY_T3)).toContain("Espera a Alex");

    const si = { servicioId: "s-faco", decision: "SIGUE_DESPUES" as const, desdePeriodo: null, nuevoServicioId: null, nota: null, por: "alex@x", en: "2026-12-14T10:00:00Z" };
    const conRespuesta = armar([honda], { decisiones: [si] }).propuestas[0]!;
    expect(conRespuesta.estado).toBe("PROPUESTA");
    expect(conRespuesta.respuesta?.texto).toBe("Sí, sigue");
    expect(problemaAlConfirmar(conRespuesta, "2027-04", "2027-03", HOY_T3)).toBeNull();

    // «No sigue» lo saca de la lista.
    const no = { ...si, decision: "NO_SIGUE" as const, en: "2026-12-14T11:00:00Z" };
    const l = armar([honda], { decisiones: [si, no] });
    expect(l.propuestas).toEqual([]);
    expect(l.decididas[0]?.texto).toBe("Dirección dijo que no sigue");
  });

  it("kölbi espera sin botón aunque su contrato de licencias no esté cargado, y una cuenta que revende licencias también", () => {
    const kolbi = svc({ id: "s-k", cuentaId: "c-k", clienteNombre: "kölbi", descripcion: "Facturación importada de Odoo (USD)", tipo: "IMPLEMENTACION_RECURRENTE", cobros: cuotas("2026-02", 9, 16000) });
    const p = armar([kolbi]).propuestas[0]!;
    expect(p.estado).toBe("ESPERA_SIN_BOTON");
    expect(p.notas.join(" ")).toContain("Crear el plan");
    expect(problemaAlConfirmar(p, p.desde, "2026-10", HOY_T3)).toContain("revende licencias");
    expect(armar([svc({ clienteNombre: "Otra" })], { revende: ["c-amc"] }).propuestas[0]?.estado).toBe("ESPERA_SIN_BOTON");
  });

  it("con las cuotas atrasadas y un solo mensual en la cuenta, cuenta los meses facturados; a mes vencido corre un mes (Electrocaribe)", () => {
    // Electrocaribe: hosting de US$45 desde febrero, con 5 cuotas cargadas y 10 meses facturados (la de cada mes al mes siguiente).
    const electro = svc({ id: "s-e", cuentaId: "c-e", clienteNombre: "Electrocaribe", descripcion: "continuidad-web: Hosting", tipo: "HOSTING", montoTotal: 540, fechaInicioFacturacion: "2026-02-10", cobros: cuotas("2026-02", 5, 45) });
    const facturas: FacturaParaSuscripcion[] = Array.from({ length: 10 }, (_, i) => ({ fecha: `2026-${String(i + 3).padStart(2, "0")}-01`, monto: 45, moneda: "USD", notaDeCredito: false }));
    const p = armar([electro], { facturas: new Map([["c-e", facturas]]) }).propuestas[0]!;
    // Febrero + 10 meses + 1 (mes vencido) = enero de 2027.
    expect(p.desde).toBe("2027-01");
    expect(p.porqueDesde).toContain("10 meses facturados");
    expect(p.notas.join(" ")).toContain("mes vencido");
    expect(p.mesesAtrasados).toEqual([]);
  });

  it("los meses entre la última cuota y hoy quedan como atrasados (Seléctrica)", () => {
    const selectrica = svc({ id: "s-s", cuentaId: "c-s", clienteNombre: "Seléctrica", descripcion: "continuidad-web: Hosting", tipo: "HOSTING", montoTotal: 540, fechaInicioFacturacion: "2026-01-10", cobros: cuotas("2026-01", 9, 45) });
    const facturas: FacturaParaSuscripcion[] = [{ fecha: "2026-11-20", monto: 45, moneda: "USD", notaDeCredito: false }];
    const p = armar([selectrica], { facturas: new Map([["c-s", facturas]]) }).propuestas[0]!;
    expect(p.desde).toBe("2026-10");
    expect(p.mesesAtrasados).toEqual(["2026-10", "2026-11"]);
  });

  it("una decisión saca el servicio de la lista; la más nueva manda", () => {
    const d = (decision: DecisionSobreLaSuscripcion["decision"], en: string): DecisionSobreLaSuscripcion => ({ servicioId: "s-amc", decision, desdePeriodo: decision === "SIGUE_SOLA" ? "2027-01" : null, nuevoServicioId: "s-nuevo", nota: null, por: "maria@x", en });
    const l = armar([svc()], { decisiones: [d("SIGUE_SOLA", "2026-12-14T10:00:00Z")] });
    expect(l.propuestas).toEqual([]);
    expect(l.decididas[0]?.texto).toBe("Sigue sola desde enero de 2027, en un servicio que lo continúa");
    expect(armar([svc()], { decisiones: [d("NO_ES_MENSUAL", "2026-12-14T10:00:00Z")] }).decididas[0]?.texto).toBe("No es mensual");
  });
});

describe("las cuentas de lo mensual", () => {
  it("el mensual es el monto que más se repite en las últimas tres cuotas; sin cuotas, el total entre la duración", () => {
    expect(montoMensualDe({ cobros: [{ numCuota: 1, periodo: "2026-10", monto: 300 }, { numCuota: 2, periodo: "2026-11", monto: 250 }, { numCuota: 3, periodo: "2026-12", monto: 250 }], montoTotal: 3000, duracionMeses: 12 })).toBe(250);
    expect(montoMensualDe({ cobros: [], montoTotal: 3600, duracionMeses: 12 })).toBe(300);
  });

  it("una factura vale tantos meses como múltiplos del mensual (Iberorutas: cuatro meses juntos)", () => {
    expect(mesesDeLaFactura(600, 150)).toBe(4);
    expect(mesesDeLaFactura(151, 150)).toBe(1);
    expect(mesesDeLaFactura(200, 150)).toBeNull();
    expect(mesesFacturados([{ fecha: "2026-12-01", monto: 600, moneda: "USD", notaDeCredito: false }, { fecha: "2026-12-05", monto: 150, moneda: "USD", notaDeCredito: true }], 150, "USD", "2026-08-15")).toEqual({ meses: 3, ultima: "2026-12-01" });
  });

  it("al confirmar: el mes válido, no más de un año adelante y nunca un mes que ya tiene cuota", () => {
    const p = armar([svc()]).propuestas[0]!;
    expect(problemaAlConfirmar(p, "2027-01", "2026-12", HOY_T3)).toBeNull();
    expect(problemaAlConfirmar(p, "2026-12", "2026-12", HOY_T3)).toContain("cuotas hasta diciembre de 2026");
    expect(problemaAlConfirmar(p, "2028-02", "2026-12", HOY_T3)).toContain("más de un año");
    expect(problemaAlConfirmar(p, "2027-13", "2026-12", HOY_T3)).toContain("AAAA-MM");
    expect(problemaAlConfirmar(undefined, "2027-01", null, HOY_T3)).toContain("recarga");
    // Ni antes de lo que Nexus contó cobrado, ni de hace más de un año (un enero de 2025 por error).
    expect(problemaAlConfirmar(p, "2026-11", null, HOY_T3)).toContain("cobraría dos veces");
    expect(problemaAlConfirmar(p, "2025-01", null, HOY_T3)).toContain("hace más de un año");
    expect(problemaAlConfirmar(p, "2027-03", "2026-12", HOY_T3)).toBeNull();
  });

  it("una suscripción confirmada en el mismo servicio sigue en «Ya decididos» (su plan ya es de suscripción)", () => {
    const sigue: DecisionSobreLaSuscripcion = { servicioId: svc().id, decision: "SIGUE_SOLA", desdePeriodo: "2027-01", nuevoServicioId: null, nota: null, por: "maria@x", en: "2026-12-14T10:00:00Z" };
    const l = armar([svc({ planActivo: "SUSCRIPCION" })], { decisiones: [sigue] });
    expect(l.propuestas).toHaveLength(0);
    expect(l.decididas[0]?.texto).toContain("Sigue sola desde");
    // Una suscripción de antes, sin clic aquí, no se propone ni se muestra.
    expect(armar([svc({ planActivo: "SUSCRIPCION" })])).toMatchObject({ propuestas: [], decididas: [] });
  });
});
