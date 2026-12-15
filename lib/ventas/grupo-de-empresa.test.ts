/**
 * Las ventas de una empresa con unidades se cubren con lo facturado de todas sus unidades (2026-12-13). El caso real:
 * Grupo FACO es la empresa; Faco, FACO · Honda y FACO · Leapmotor son sus unidades. El RevOps (US$24.000) y la
 * integración Intelisis (US$4.200) cuelgan de «Faco», que no tiene cuenta, y se cobran en la de FACO · Honda.
 */
import { describe, expect, it } from "vitest";
import { clasificarVentas, type VentaParaClasificar } from "./clasificar-huecos";
import { readFileSync } from "node:fs";
import { gruposDeEmpresa } from "./grupo-de-empresa";
import { ventasSinCobro, type CobroParaRespaldo, type VentaParaRevisar } from "./ventas-sin-cobro";

const EMPRESA = "grupo-faco";
const FACO = "faco";
const HONDA = "faco-honda";
const LEAPMOTOR = "faco-leapmotor";
const SUELTA = "ferreteria";

const FICHAS = [
  { id: EMPRESA, comparteDominioConId: null },
  { id: FACO, comparteDominioConId: EMPRESA },
  { id: HONDA, comparteDominioConId: EMPRESA },
  { id: LEAPMOTOR, comparteDominioConId: EMPRESA },
  { id: SUELTA, comparteDominioConId: null },
];
const GRUPOS = gruposDeEmpresa(FICHAS);

const venta = (nombre: string, clientId: string | null, monto: number): VentaParaClasificar => ({
  hubspotDealId: `d-${nombre}`,
  nombre,
  fechaCierre: "2026-09-16",
  monto,
  pipelineId: "default",
  clientId,
  excluida: false,
  sospechaPrueba: false,
});

describe("gruposDeEmpresa", () => {
  it("las unidades y la empresa comparten la llave; la ficha suelta no tiene grupo", () => {
    for (const f of [FACO, HONDA, LEAPMOTOR, EMPRESA]) expect(GRUPOS.get(f)).toBe(EMPRESA);
    expect(GRUPOS.has(SUELTA)).toBe(false);
  });

  it("una ficha colgada de otra que también cuelga cae en el grupo de arriba, en cualquier orden", () => {
    const cadena = [
      { id: "c", comparteDominioConId: "b" },
      { id: "b", comparteDominioConId: "a" },
    ];
    for (const fichas of [cadena, [...cadena].reverse()]) {
      const g = gruposDeEmpresa(fichas);
      expect([g.get("a"), g.get("b"), g.get("c")]).toEqual(["a", "a", "a"]);
    }
  });

  it("una ficha que se apunta a sí misma no arma un grupo", () => {
    expect(gruposDeEmpresa([{ id: "x", comparteDominioConId: "x" }]).size).toBe(0);
  });
});

describe("clasificarVentas con grupos", () => {
  it("lo vendido en una unidad sin cuenta se cubre con lo facturado en la cuenta de otra unidad", () => {
    const r = clasificarVentas(
      [venta("FACO | REVOPS | CRM", FACO, 24_000), venta("FACO - Integración Intelisis", FACO, 4_200)],
      [{ clientId: HONDA, facturado: 30_000 }],
      { anio: 2026, grupos: GRUPOS },
    );
    expect(r.hueco).toBe(0);
    expect(r.ventas.map((x) => x.clase)).toEqual(["CON_COBRANZA", "CON_COBRANZA"]);
    // La venta sigue colgando de su ficha: el grupo es solo la llave de la comparación.
    expect(r.ventas.every((x) => x.clientId === FACO)).toBe(true);
  });

  it("sin grupos, la misma venta sale sin cobro (lo que pasaba antes)", () => {
    const r = clasificarVentas([venta("FACO | REVOPS | CRM", FACO, 24_000)], [{ clientId: HONDA, facturado: 30_000 }], { anio: 2026 });
    expect(r.ventas[0]!.clase).toBe("SIN_COBRANZA");
    expect(r.hueco).toBe(24_000);
  });

  it("una venta que cuelga de la empresa misma también entra al grupo", () => {
    const r = clasificarVentas([venta("Grupo FACO | Acuerdo", EMPRESA, 5_000)], [{ clientId: LEAPMOTOR, facturado: 5_000 }], { anio: 2026, grupos: GRUPOS });
    expect(r.ventas[0]!.clase).toBe("CON_COBRANZA");
  });

  it("nada se cuenta dos veces: lo que cubre una venta no cubre otra del grupo", () => {
    const r = clasificarVentas(
      [venta("RevOps", FACO, 24_000), venta("Soporte Honda", HONDA, 6_000)],
      [
        { clientId: HONDA, facturado: 20_000 },
        { clientId: LEAPMOTOR, facturado: 5_000, programado: 2_000 },
      ],
      { anio: 2026, grupos: GRUPOS },
    );
    // 25.000 facturados + 2.000 en plan contra 30.000 vendidos: faltan 3.000, una sola vez. El soporte se cubre con lo
    // de Honda; al RevOps le quedan los 14.000 que sobran en Honda, los 5.000 de Leapmotor y los 2.000 en plan.
    expect(r.hueco).toBe(3_000);
    expect(r.ventas.find((x) => x.nombre === "Soporte Honda")!.clase).toBe("CON_COBRANZA");
    expect(r.ventas.find((x) => x.nombre === "RevOps")).toMatchObject({ clase: "PARCIAL", enPlan: 2_000, descubierto: 3_000 });
  });

  it("una venta que su propia ficha ya cubría no queda descubierta por una hermana más grande", () => {
    // El caso de la revisión: Honda vende 6.000 y factura 6.000 en su ficha; el RevOps de Faco (24.000) se factura en
    // Honda por 19.000. Lo que falta (5.000) es del RevOps, no de la venta que Honda ya cobró.
    const r = clasificarVentas(
      [venta("RevOps", FACO, 24_000), venta("Plan de continuidad Honda", HONDA, 6_000)],
      [{ clientId: HONDA, facturado: 25_000 }],
      { anio: 2026, grupos: GRUPOS },
    );
    expect(r.ventas.find((x) => x.nombre === "Plan de continuidad Honda")).toMatchObject({ clase: "CON_COBRANZA", descubierto: 0 });
    expect(r.ventas.find((x) => x.nombre === "RevOps")).toMatchObject({ clase: "PARCIAL", descubierto: 5_000 });
    expect(r.hueco).toBe(5_000);
  });

  it("de lo que sobra en una hermana se usa primero lo facturado y después lo programado", () => {
    const r = clasificarVentas(
      [venta("RevOps", FACO, 10_000)],
      [{ clientId: HONDA, facturado: 10_000, programado: 10_000 }],
      { anio: 2026, grupos: GRUPOS },
    );
    expect(r.ventas[0]).toMatchObject({ clase: "CON_COBRANZA", enPlan: 0, descubierto: 0 });
    const soloPlan = clasificarVentas([venta("RevOps", FACO, 10_000)], [{ clientId: HONDA, facturado: 0, programado: 10_000 }], { anio: 2026, grupos: GRUPOS });
    expect(soloPlan.ventas[0]).toMatchObject({ clase: "EN_PLAN", enPlan: 10_000, descubierto: 0 });
  });

  it("una ficha repetida en lo cargado no cubre dos veces", () => {
    const r = clasificarVentas(
      [venta("RevOps", FACO, 10_000)],
      [
        { clientId: HONDA, facturado: 6_000 },
        { clientId: HONDA, facturado: 6_000 },
      ],
      { anio: 2026, grupos: GRUPOS },
    );
    expect(r.ventas[0]!.descubierto).toBe(4_000);
  });

  it("la plata de otra ficha suelta no cubre al grupo, ni la del grupo a la suelta", () => {
    const r = clasificarVentas(
      [venta("RevOps", FACO, 24_000), venta("Ferretería CRM", SUELTA, 10_000)],
      [
        { clientId: SUELTA, facturado: 50_000 },
        { clientId: HONDA, facturado: 1_000 },
      ],
      { anio: 2026, grupos: GRUPOS },
    );
    expect(r.ventas.find((x) => x.nombre === "Ferretería CRM")!.clase).toBe("CON_COBRANZA");
    expect(r.ventas.find((x) => x.nombre === "RevOps")).toMatchObject({ clase: "PARCIAL", descubierto: 23_000 });
  });

  it("una ficha suelta da lo mismo con grupos que sin ellos", () => {
    const ventas = [venta("A", SUELTA, 10_000), venta("B", SUELTA, 4_000)];
    const cobranza = [{ clientId: SUELTA, facturado: 8_000, programado: 3_000 }];
    const con = clasificarVentas(ventas, cobranza, { anio: 2026, grupos: GRUPOS });
    const sin = clasificarVentas(ventas, cobranza, { anio: 2026 });
    expect(con).toEqual(sin);
  });
});

describe("ventasSinCobro con grupos (Cobranza › Seguimiento)", () => {
  const ventaFaco = (id: string, monto: number): VentaParaRevisar => ({
    id,
    hubspotDealId: `deal-${id}`,
    nombre: id,
    fechaCierre: "2026-09-16",
    monto,
    moneda: "USD",
    montoConvertidoHubspot: null,
    pipelineId: "default",
    clientId: FACO,
    clienteNombre: "Faco",
    excluida: false,
    noGeneraCobro: false,
    responsableCobroEmail: null,
  });
  const cobroHonda = (monto: number, p: Partial<CobroParaRespaldo> = {}): CobroParaRespaldo => ({
    clientId: HONDA,
    estado: "POR_COBRAR",
    periodo: "2026-10",
    fechaProgramada: "2026-10-15",
    fechaEmision: "2026-10-15",
    fechaCobro: null,
    monto,
    moneda: "USD",
    ...p,
  });
  const medir = (grupos?: Map<string, string>) =>
    ventasSinCobro({
      anio: 2026,
      hoyISO: "2026-12-13",
      monedaPresentacion: "USD",
      tasas: [],
      ventas: [ventaFaco("RevOps", 24_000), ventaFaco("Intelisis", 4_200)],
      cobros: [cobroHonda(20_000), cobroHonda(8_200, { estado: "COBRADO", fechaCobro: "2026-11-02" })],
      grupos,
    });

  it("las ventas de Faco salen de la lista cuando FACO · Honda las factura", () => {
    expect(medir()).toHaveLength(2);
    expect(medir(GRUPOS)).toEqual([]);
  });
});

describe("los dos que miden la cobertura usan los mismos grupos", () => {
  /* Cobranza › Seguimiento y la auditoría de Finanzas tienen que dar la misma lista: los dos cargan los grupos con el
     mismo cargador y se los pasan a la clasificación. Si uno lo pierde, el RevOps de FACO vuelve a una sola de las dos.
     Desde la tanda 2.2 (2026-12-14) cada venta se mide contra sus servicios: los grupos van al amarre (`cargarAmarres`),
     que con ellos acepta el servicio de otra ficha de la misma empresa. */
  const leer = (f: string) => readFileSync(f, "utf-8").replace(/\r\n/g, "\n"); // CRLF en Windows: KNOWN-ERRORS
  it("Seguimiento y la auditoría cargan los grupos con cargarGruposDeEmpresa", () => {
    for (const f of ["lib/cobranza/seguimiento-server.ts", "lib/cobranza/queries.ts"]) expect(leer(f)).toMatch(/cargarGruposDeEmpresa\(\)/);
    expect(leer("lib/cobranza/seguimiento-server.ts")).toMatch(/ventasSinCobro\(\{[\s\S]*?\n    grupos,\n/);
    for (const f of ["lib/cobranza/seguimiento-server.ts", "lib/cobranza/queries.ts"]) expect(leer(f)).toMatch(/cargarAmarres\(\{[\s\S]*?\n    grupos,\n  \}\);/);
    expect(leer("lib/ventas/amarre-de-ventas-server.ts")).toMatch(/amarrarVentas\(\{[\s\S]*?\n    grupos: p\.grupos,\n/);
    expect(leer("lib/ventas/ventas-sin-cobro.ts")).toMatch(/\{ anio, grupos: input\.grupos \}/);
  });

  it("los dos descuentan la licencia que el cliente le paga a HubSpot con la misma carga (14 dic, revisión del 15 dic)", () => {
    // Si uno pierde el descuento, «Ventas sin cobranza» de Finanzas y Seguimiento se separan sin aviso.
    for (const f of ["lib/cobranza/seguimiento-server.ts", "lib/cobranza/queries.ts"]) {
      const t = leer(f);
      expect(t, f).toMatch(/cargarLicenciasDeLasVentas\(\{[\s\S]*?\n    grupos,\n    amarres[\s\S]*?descripcionDe: [\s\S]*?\n  \}\);/);
      expect(t, f).toMatch(/parteQueNoSeCobra: licencias\.get\(v\.id\)\?\.directa \?\? 0,/);
    }
  });
});
