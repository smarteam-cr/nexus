/**
 * lib/landing/inversion-cadencia.test.ts — cobro único, mensual o anual, y «Bonificado / Sin costo» (2026-12-02, DECISIONS
 * «La propuesta toma los casos aceptados…»). Lo publicado no tiene líneas anuales ni sin costo: su cierre no se mueve.
 */
import { describe, expect, it } from "vitest";
import { cadenciaDe, gruposDeInversion, lineaSinMonto, licenciasDeHubSinMonto, montoDeLinea, sinCostoDe, type InversionData } from "./inversion";
import { fechaCompleta, planDePago, problemaDeLaVigencia } from "./forma-de-pago";
import { antesDeSubir, monedasAjenas } from "@/lib/business-cases/antes-de-subir";

describe("la cadencia de una línea", () => {
  it("único, mensual o anual; lo demás es único", () => {
    expect(cadenciaDe({ recurrencia: "anual" })).toBe("anual");
    expect(cadenciaDe({ recurrencia: "Mensual" })).toBe("mensual");
    expect(cadenciaDe({})).toBe("unica");
    expect(cadenciaDe({ recurrencia: "trimestral" })).toBe("unica");
  });

  it("una anual no se multiplica por 12 con el contrato anual; una mensual sí", () => {
    expect(montoDeLinea({ monto: "1,200", recurrencia: "anual" }, "USD", "anual").rango).toEqual({ min: 1200, max: 1200 });
    expect(montoDeLinea({ monto: "100", recurrencia: "mensual" }, "USD", "anual").rango).toEqual({ min: 1200, max: 1200 });
    // Licencia por usuario: 13 × 300.000 al mes, en un contrato anual = 46.800.000.
    expect(montoDeLinea({ cantidad: "13", precioUnitario: "300,000", recurrencia: "mensual" }, "COP", "anual").rango).toEqual({ min: 46_800_000, max: 46_800_000 });
  });

  it("con contrato mensual, las anuales van en «Por año», aparte de «Por mes»", () => {
    const d: InversionData = {
      moneda: "USD",
      lineas: [{ concepto: "Implementación", monto: "10,000" }],
      licencias: [
        { concepto: "Sales Hub", monto: "500", recurrencia: "mensual" },
        { concepto: "Soporte anual", monto: "2,400", recurrencia: "anual" },
      ],
    };
    const g = gruposDeInversion(d);
    expect(g.unico).toEqual({ min: 10000, max: 10000 });
    expect(g.recurrente).toEqual({ min: 500, max: 500 });
    expect(g.porAno).toEqual({ min: 2400, max: 2400 });
  });

  it("con contrato anual, todo lo que se repite va junto en «Por año»", () => {
    const g = gruposDeInversion({
      moneda: "USD",
      contrato: "anual",
      licencias: [
        { concepto: "Sales Hub", monto: "500", recurrencia: "mensual" },
        { concepto: "Soporte anual", monto: "2,400", recurrencia: "anual" },
      ],
    });
    expect(g.recurrente).toEqual({ min: 8400, max: 8400 });
    expect(g.porAno).toBeNull();
  });

  it("sin líneas anuales (todo lo publicado), «Por año» no existe y el cierre es el de siempre", () => {
    const g = gruposDeInversion({ moneda: "USD", lineas: [{ concepto: "A", monto: "100" }], licencias: [{ concepto: "B", monto: "50" }] });
    expect(g.porAno).toBeNull();
    expect(g.recurrente).toEqual({ min: 50, max: 50 });
  });
});

describe("«Bonificado» y «Sin costo»", () => {
  it("suma cero, no queda pendiente y no frena la subida", () => {
    const l = { hub: "sales_hub", concepto: "Créditos de IA", sinCosto: "bonificado" };
    expect(sinCostoDe(l)).toBe("bonificado");
    expect(montoDeLinea(l, "USD").rango).toEqual({ min: 0, max: 0 });
    expect(lineaSinMonto(l)).toBe(false);
    expect(licenciasDeHubSinMonto({ licencias: [l] })).toEqual([]);
    const g = gruposDeInversion({ moneda: "USD", licencias: [l, { concepto: "Sales Hub", monto: "500" }] });
    expect(g.licencias.pendientes).toBe(0);
    expect(g.recurrente).toEqual({ min: 500, max: 500 });
  });
});

describe("la forma de pago dice cada cuánto", () => {
  it("una línea anual de servicios se lee «/ año»; con contrato anual, todo", () => {
    const p = planDePago({ cuotas: "1" }, { moneda: "USD", lineas: [{ concepto: "Implementación", monto: "1,000" }, { concepto: "Soporte", monto: "1,200", recurrencia: "anual" }] }, "es");
    expect(p.recurrentes.map((r) => r.cada)).toEqual(["año"]);
    const q = planDePago({ cuotas: "1" }, { moneda: "USD", contrato: "anual", lineas: [{ concepto: "Soporte", monto: "100", recurrencia: "mensual" }] }, "es");
    expect(q.recurrentes.map((r) => r.cada)).toEqual(["año"]);
  });
});

describe("las condiciones", () => {
  it("la vigencia con la fecha completa, año incluido", () => {
    expect(fechaCompleta("2026-12-31", "es")).toBe("31 de diciembre de 2026");
    expect(fechaCompleta("2026-12-31", "en")).toBe("December 31, 2026");
    expect(fechaCompleta("fin de mes", "es")).toBe("fin de mes");
  });
  it("sin vigencia o vencida, se avisa", () => {
    expect(problemaDeLaVigencia({}, "2026-12-02")).toMatch(/no dice hasta cuándo/);
    expect(problemaDeLaVigencia({ condiciones: { vigencia: "2026-11-30" } }, "2026-12-02")).toMatch(/ya pasó \(30 de noviembre de 2026\)/);
    expect(problemaDeLaVigencia({ condiciones: { vigencia: "2026-12-31" } }, "2026-12-02")).toBeNull();
  });
});

describe("antes de subir (2026-12-02)", () => {
  const base = [
    { key: "hero", data: { titulo: "Pierdes USD 2,1M al año" } },
    { key: "solucion", data: { activos: ["sales_hub"], columnas: [] } },
    {
      key: "inversion",
      data: {
        moneda: "COP",
        lineas: [{ concepto: "Ventas", monto: "1,000", minimo: "2,000", caso: "cat-ventas" }],
        licencias: [
          { concepto: "Sales Hub", hub: "sales_hub", monto: "300" },
          { concepto: "Marketing Hub", hub: "marketing_hub", monto: "300" },
        ],
      },
    },
    { key: "forma_de_pago", data: { cuotas: "1", condiciones: { vigencia: "2026-11-01" } } },
  ];
  const avisos = antesDeSubir(base, { hoy: "2026-12-02" }).map((a) => a.texto);

  it("un caso por debajo de su mínimo", () => {
    expect(avisos.some((t) => /«Ventas» está por debajo de su precio mínimo/.test(t))).toBe(true);
  });
  it("una licencia de un Hub que no está en «Qué se implementa»", () => {
    expect(avisos).toContain("Marketing Hub se cobra en «Inversión» y no está en «Qué se implementa».");
  });
  it("otra moneda en el impacto", () => {
    expect(avisos).toContain("La portada habla en USD y la propuesta está en COP: deja una sola moneda.");
  });
  it("la vigencia vencida", () => {
    expect(avisos.some((t) => /^Condiciones: la vigencia ya pasó/.test(t))).toBe(true);
  });
  it("«$» solo, «cop» o «pen» en minúscula no son otra moneda", () => {
    expect(monedasAjenas({ a: "Gana $300 y usa el pen drive" }, "COP")).toEqual([]);
    expect(monedasAjenas({ a: "Son 300 dólares" }, "COP")).toEqual(["USD"]);
  });
});

describe("una línea anual fuera de la propuesta (2026-12-02, revisión)", () => {
  it("el margen la compara contra el costo de un año, también con contrato mensual", async () => {
    const { margenDeLinea, cadaCostoDe } = await import("./inversion-costo");
    const l = { monto: "1,200", recurrencia: "anual", costoLista: "600", costoCada: "anual" };
    expect(cadaCostoDe({ recurrencia: "anual" })).toBe("anual");
    const m = margenDeLinea(l, "USD", "mensual");
    expect(m).toMatchObject({ estado: "ok", periodo: "año", costo: 600 });
  });
});

describe("el descuento de servicios con una línea anual (revisión)", () => {
  it("la cuenta por mes como su doceava parte", async () => {
    const { descuentoDeServicios } = await import("@/lib/business-cases/descuento");
    const d = descuentoDeServicios({ moneda: "USD", lineas: [{ concepto: "Soporte", monto: "1,200", recurrencia: "anual" }] });
    expect(d.mensual).toBe(100);
  });
});

describe("la vigencia se cuenta con el día de Costa Rica (revisión)", () => {
  it("a las 19:00 de Costa Rica del 2 de diciembre (01:00 UTC del 3) sigue siendo el 2", async () => {
    const { hoyEnCostaRica } = await import("@/lib/business-cases/antes-de-subir");
    expect(hoyEnCostaRica(Date.parse("2026-12-03T01:00:00Z"))).toBe("2026-12-02");
    expect(hoyEnCostaRica(Date.parse("2026-12-02T06:00:00Z"))).toBe("2026-12-02");
  });
});
