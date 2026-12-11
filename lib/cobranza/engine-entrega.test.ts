/**
 * Cuotas con fecha propia y pagos contra entrega (2026-12-11, cambio 5 de Finanzas).
 * Lo de antes no cambia: sin `fechaISO` ni `contraEntrega` el motor da lo mismo (lo cuida el golden).
 */
import { describe, expect, it } from "vitest";
import {
  computeAlertSet,
  cuotasConEntregaCambiada,
  materializeCobros,
  reconcileCobros,
  semaforoCobro,
  type CarteraEngineInput,
  type PlanEngineInput,
  type ServicioEngineInput,
} from "./engine";

const servicio: ServicioEngineInput = {
  id: "s1",
  montoTotal: 6000,
  moneda: "USD",
  fechaInicioFacturacion: "2026-12-01",
  duracionMeses: null,
  diaCobroAncla: 15,
};

describe("cuotas con fecha propia", () => {
  it("cuatro pagos de 25% en un mismo mes, cada uno en su semana (CEMACO)", () => {
    const plan: PlanEngineInput = {
      template: "PERSONALIZADO",
      numCuotas: null,
      cuotas: ["2027-01-08", "2027-01-15", "2027-01-22", "2027-01-29"].map((fechaISO, i) => ({
        orden: i + 1,
        base: "PORCENTAJE" as const,
        valor: 25,
        offsetMeses: 0,
        fechaISO,
      })),
    };
    const drafts = materializeCobros(servicio, plan, { todayISO: "2026-12-11" });
    expect(drafts.map((d) => [d.numCuota, d.periodo, d.fechaProgramadaISO, d.monto])).toEqual([
      [1, "2027-01", "2027-01-08", 1500],
      [2, "2027-01", "2027-01-15", 1500],
      [3, "2027-01", "2027-01-22", 1500],
      [4, "2027-01", "2027-01-29", 1500],
    ]);
  });

  it("meses salteados: la fecha manda sobre +meses y sobre el día de cobro", () => {
    const plan: PlanEngineInput = {
      template: "PERSONALIZADO",
      numCuotas: null,
      cuotas: [
        { orden: 1, base: "PORCENTAJE", valor: 50, offsetMeses: 0 },
        { orden: 2, base: "PORCENTAJE", valor: 50, offsetMeses: 1, fechaISO: "2027-03-03" },
      ],
    };
    const drafts = materializeCobros(servicio, plan, { todayISO: "2026-12-11" });
    expect(drafts.map((d) => [d.periodo, d.fechaProgramadaISO])).toEqual([
      ["2026-12", "2026-12-15"],
      ["2027-03", "2027-03-03"],
    ]);
  });

  it("la cuota contra entrega lo dice en el borrador, y la que no, no trae la clave", () => {
    const plan: PlanEngineInput = {
      template: "PERSONALIZADO",
      numCuotas: null,
      cuotas: [
        { orden: 1, base: "PORCENTAJE", valor: 50, offsetMeses: 0 },
        { orden: 2, base: "PORCENTAJE", valor: 50, offsetMeses: 2, contraEntrega: true },
      ],
    };
    const [a, b] = materializeCobros(servicio, plan, { todayISO: "2026-12-11" });
    expect("contraEntrega" in a!).toBe(false);
    expect(b!.contraEntrega).toBe(true);
  });

  it("reconciliar: en un cobro que existe manda su marca; regenerar no la pone ni la quita", () => {
    const draft = { numCuota: 2, periodo: "2027-02", fechaProgramadaISO: "2027-02-15", monto: 3000, contraEntrega: true as const };
    const existente = {
      id: "c2",
      numCuota: 2,
      estado: "PROGRAMADO",
      origen: "PLAN",
      fechaEmision: null,
      fechaProgramadaISO: "2027-02-15",
      monto: 3000,
    };
    // El plan la marca y el cobro no: no se toca (la marca del plan llega por `cuotasConEntregaCambiada`).
    expect(reconcileCobros([draft], [existente]).untouched).toEqual(["c2"]);
    // Marcada a mano en el cobro y el plan no la marca: el corte de la noche no se la quita.
    const { contraEntrega: _, ...sinEntrega } = draft;
    void _;
    expect(reconcileCobros([sinEntrega], [{ ...existente, contraEntrega: true }]).untouched).toEqual(["c2"]);
    // Si además cambió el monto, se actualiza sin la clave `contraEntrega`.
    expect(reconcileCobros([{ ...sinEntrega, monto: 3100 }], [{ ...existente, contraEntrega: true }]).toUpdate).toEqual([
      { id: "c2", fechaProgramadaISO: "2027-02-15", monto: 3100, periodo: "2027-02" },
    ]);
  });

  it("guardar el plan lleva a los cobros solo las marcas que la persona cambió", () => {
    const antes = new Map([[1, false], [2, true], [3, false]]);
    const ahora = [
      { orden: 1, contraEntrega: true }, // la marcó
      { orden: 2, contraEntrega: false }, // la desmarcó
      { orden: 3 }, // igual
      { orden: 4 }, // nueva sin marca: nada
      { orden: 5, contraEntrega: true }, // nueva marcada
    ];
    expect(cuotasConEntregaCambiada(antes, ahora)).toEqual([
      [true, [1, 5]],
      [false, [2]],
    ]);
    expect(cuotasConEntregaCambiada(new Map(), [{ orden: 1 }])).toEqual([]);
    // El plan pasa de Personalizado a Parejo (sin cuotas propias): la que era contra entrega deja de serlo.
    expect(cuotasConEntregaCambiada(new Map([[1, false], [2, true]]), [])).toEqual([[false, [2]]]);
  });
});

describe("contra entrega: el tiempo no lo vence", () => {
  const HOY = "2026-12-11";
  it("facturado hace meses y sin entrega: azul, no rojo (Librería Internacional)", () => {
    const c = { estado: "POR_COBRAR", fechaProgramadaISO: "2026-10-02", fechaEmisionISO: "2026-10-02" };
    expect(semaforoCobro(c, HOY, 30)).toBe("rojo");
    expect(semaforoCobro({ ...c, contraEntrega: true }, HOY, 30)).toBe("azul");
  });
  it("sin factura y sin entrega: gris aunque la fecha pasó", () => {
    const c = { estado: "PROGRAMADO", fechaProgramadaISO: "2026-10-02", fechaEmisionISO: null };
    expect(semaforoCobro({ ...c, contraEntrega: true }, HOY, 30)).toBe("gris");
  });
  it("con la entrega confirmada, el crédito corre desde la entrega", () => {
    const c = { estado: "POR_COBRAR", fechaProgramadaISO: "2026-10-02", fechaEmisionISO: "2026-10-02", contraEntrega: true };
    expect(semaforoCobro({ ...c, entregadoEnISO: "2026-12-01" }, HOY, 30)).toBe("azul");
    expect(semaforoCobro({ ...c, entregadoEnISO: "2026-11-01" }, HOY, 30)).toBe("rojo");
  });

  it("ni FACTURACION_ATRASADA ni COBRO_VENCIDO mientras espera la entrega", () => {
    const cartera = (extra: object): CarteraEngineInput => ({
      cuentas: [
        {
          cuentaId: "k1",
          clienteNombre: "Librería",
          excluidaOperacion: false,
          tieneCuenta: true,
          creditoDias: 30,
          servicios: [
            { servicioId: "s1", descripcion: null, estado: "ACTIVO", fechaInicioFacturacion: "2026-08-01", anchorActualISO: null },
          ],
          cobros: [
            { cobroId: "c1", servicioId: "s1", estado: "POR_COBRAR", origen: "PLAN", fechaProgramadaISO: "2026-10-02", monto: 2500, fechaEmisionISO: "2026-10-02", ...extra },
            { cobroId: "c2", servicioId: "s1", estado: "PROGRAMADO", origen: "PLAN", fechaProgramadaISO: "2026-11-02", monto: 2500, ...extra },
          ],
        },
      ],
    });
    const tipos = (x: object) =>
      computeAlertSet(cartera(x), { todayISO: HOY })
        .filter((a) => a.tipo === "COBRO_VENCIDO" || a.tipo === "FACTURACION_ATRASADA")
        .map((a) => a.tipo)
        .sort();
    expect(tipos({})).toEqual(["COBRO_VENCIDO", "FACTURACION_ATRASADA"]);
    expect(tipos({ contraEntrega: true })).toEqual([]);
  });
});
