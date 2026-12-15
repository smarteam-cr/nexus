/**
 * lib/ventas/clasificar-huecos.test.ts
 *
 * El riesgo de este módulo no es sumar: es esconder plata. La primera versión de esta
 * cuenta preguntaba "¿el cliente tiene algún cobro?" y con eso una venta de $26.200 con
 * $4.560 cargados caía entera en "cubierta", escondiendo $21.640. Casi todos los casos de
 * acá abajo existen para que esa clase de error no vuelva.
 *
 * ÍNDICE
 *   A. lo vendido — qué cuenta y qué se declara aparte
 *   B. el hueco se mide por MONTO, no por cliente
 *   C. varias ventas del mismo cliente no se cubren con la misma plata
 *   D. bordes: sin cliente, sin convertir, excluidas
 *   E. lo cargado sin facturar respalda la venta (2026-10-18)
 *   F. cada venta contra los servicios que la cobran (tanda 2.2 de «Finanzas para 2027», 2026-12-14)
 */
import { describe, expect, it } from "vitest";
import {
  clasificarVentas,
  clasificarVentasPorServicio,
  huelaAPrueba,
  type CobranzaDeCliente,
  type VentaParaClasificar,
} from "./clasificar-huecos";

const VENTAS = "default";
const OTRO = "81ee3345-shared-selling";

const v = (
  nombre: string,
  monto: number | null,
  extra: Partial<VentaParaClasificar> = {},
): VentaParaClasificar => ({
  hubspotDealId: `d-${nombre}`,
  nombre,
  fechaCierre: "2026-03-15",
  monto,
  pipelineId: VENTAS,
  clientId: null,
  excluida: false,
  sospechaPrueba: false,
  ...extra,
});

const cob = (clientId: string, facturado: number): CobranzaDeCliente => ({ clientId, facturado });
const OPTS = { anio: 2026, pipelinesQueCuentan: [VENTAS] };

// ── A ───────────────────────────────────────────────────────────────────────────

describe("A · lo vendido", () => {
  it("A1 suma solo los pipelines que cuentan, y DECLARA lo que dejó afuera", () => {
    const r = clasificarVentas(
      [v("propia", 1000), v("shared", 5000, { pipelineId: OTRO })],
      [],
      OPTS,
    );
    expect(r.vendido).toBe(1000);
    expect(r.cuantas).toBe(1);
    // Lo de afuera no desaparece: queda contado para poder decirlo en pantalla.
    expect(r.fueraDePipeline).toEqual({ cuantas: 1, monto: 5000, sinMonto: 0 });
  });

  it("A1b el monto de lo dejado afuera es un PISO: los tratos sin monto cuentan como cero", () => {
    // Decir "31 tratos por $211.020" cuando 12 no traen monto suena a que están los 31
    // adentro. El contador deja ver que la cifra es el piso y no el total.
    const r = clasificarVentas(
      [v("con monto", 5000, { pipelineId: OTRO }), v("sin monto", null, { pipelineId: OTRO })],
      [],
      OPTS,
    ).fueraDePipeline;
    expect(r).toEqual({ cuantas: 2, monto: 5000, sinMonto: 1 });
  });

  it("A2 el desglose por mes usa la fecha de CIERRE de la venta", () => {
    const r = clasificarVentas(
      [v("ene", 100, { fechaCierre: "2026-01-31" }), v("mar", 200, { fechaCierre: "2026-03-01" })],
      [],
      OPTS,
    );
    expect(r.porMes).toEqual([
      { periodo: "2026-01", vendido: 100, cuantas: 1 },
      { periodo: "2026-03", vendido: 200, cuantas: 1 },
    ]);
  });

  it("A3 una venta excluida no suma al vendido, no es hueco, y se cuenta aparte", () => {
    const r = clasificarVentas(
      [v("prueba", 5000, { excluida: true }), v("real", 100, { clientId: "c1" })],
      [cob("c1", 100)],
      OPTS,
    );
    expect(r.vendido).toBe(100);
    expect(r.excluidas).toEqual({ cuantas: 1, monto: 5000 });
    // La excluida no aporta hueco: descartarla no es lo mismo que no haberla facturado.
    expect(r.hueco).toBe(0);
  });
});

// ── B ───────────────────────────────────────────────────────────────────────────

describe("B · el hueco se mide por MONTO", () => {
  it("B1 EL CASO ACCCSA: un cliente que factura MENOS de lo que vendió deja hueco", () => {
    // Vendió 26.200 y tiene 4.560 cargados. Con un booleano por cliente esto daba
    // "cubierto" y escondía 21.640 — el error que motivó todo este archivo.
    const r = clasificarVentas([v("ACCCSA", 26_200, { clientId: "c1" })], [cob("c1", 4_560)], OPTS);
    expect(r.ventas[0]!.clase).toBe("PARCIAL");
    expect(r.ventas[0]!.descubierto).toBe(21_640);
    expect(r.hueco).toBe(21_640);
  });

  it("B2 un cliente que factura de más queda cubierto y el hueco es cero", () => {
    const r = clasificarVentas([v("chico", 1000, { clientId: "c1" })], [cob("c1", 5000)], OPTS);
    expect(r.ventas[0]!.clase).toBe("CON_COBRANZA");
    expect(r.hueco).toBe(0);
  });

  it("B3 un cliente SIN nada cargado deja la venta entera descubierta", () => {
    const r = clasificarVentas([v("nada", 3000, { clientId: "c1" })], [], OPTS);
    expect(r.ventas[0]!.clase).toBe("SIN_COBRANZA");
    expect(r.ventas[0]!.descubierto).toBe(3000);
  });

  it("B4 la diferencia entre SIN_COBRANZA y PARCIAL es si el cliente factura algo", () => {
    // Los dos dejan hueco, pero no son el mismo problema: uno es "falta cargar la
    // cuenta entera", el otro es "falta una parte". La pantalla los trata distinto.
    const r = clasificarVentas(
      [v("a", 1000, { clientId: "c1" }), v("b", 1000, { clientId: "c2" })],
      [cob("c2", 400)],
      OPTS,
    );
    const porNombre = new Map(r.ventas.map((x) => [x.nombre, x]));
    expect(porNombre.get("a")!.clase).toBe("SIN_COBRANZA");
    expect(porNombre.get("b")!.clase).toBe("PARCIAL");
    expect(r.hueco).toBe(1600); // 1000 + 600
  });
});

// ── C ───────────────────────────────────────────────────────────────────────────

describe("C · dos ventas del mismo cliente", () => {
  it("C1 no se cubren las dos con la misma plata", () => {
    // 1200 de facturación no puede respaldar 1000 + 800: la segunda queda a medias.
    const r = clasificarVentas(
      [v("primera", 1000, { clientId: "c1" }), v("segunda", 800, { clientId: "c1" })],
      [cob("c1", 1200)],
      OPTS,
    );
    expect(r.hueco).toBe(600); // 1800 vendidos − 1200 facturados
  });

  it("C2 la venta MÁS GRANDE se cubre primero, para que el hueco listado sea el chico", () => {
    const r = clasificarVentas(
      [v("chica", 200, { clientId: "c1" }), v("grande", 1000, { clientId: "c1" })],
      [cob("c1", 1000)],
      OPTS,
    );
    const porNombre = new Map(r.ventas.map((x) => [x.nombre, x]));
    expect(porNombre.get("grande")!.clase).toBe("CON_COBRANZA");
    expect(porNombre.get("chica")!.descubierto).toBe(200);
    expect(r.hueco).toBe(200);
  });

  it("C3 el hueco total es el mismo sin importar el orden de entrada", () => {
    const a = clasificarVentas(
      [v("x", 700, { clientId: "c1" }), v("y", 500, { clientId: "c1" })],
      [cob("c1", 900)],
      OPTS,
    );
    const b = clasificarVentas(
      [v("y", 500, { clientId: "c1" }), v("x", 700, { clientId: "c1" })],
      [cob("c1", 900)],
      OPTS,
    );
    expect(a.hueco).toBe(300);
    expect(b.hueco).toBe(300);
  });
});

// ── D ───────────────────────────────────────────────────────────────────────────

describe("D · bordes", () => {
  it("D1 una venta sin cliente cuenta al vendido y queda descubierta entera", () => {
    // Es plata vendida de verdad: que Nexus no sepa de quién es no la borra del año.
    const r = clasificarVentas([v("huerfana", 8100)], [], OPTS);
    expect(r.vendido).toBe(8100);
    expect(r.ventas[0]!.clase).toBe("SIN_CLIENTE");
    expect(r.hueco).toBe(8100);
  });

  it("D2 una venta que no se pudo convertir NO entra al vendido y se declara", () => {
    // Sin tipo de cambio del mes no se aproxima: se dice que no se pudo.
    const r = clasificarVentas([v("colones", null), v("dolares", 500)], [], OPTS);
    expect(r.vendido).toBe(500);
    expect(r.sinConvertir.cuantas).toBe(1);
    expect(r.ventas.find((x) => x.nombre === "colones")!.clase).toBe("SIN_CONVERTIR");
  });

  it("D3 sin ventas devuelve un resumen válido en cero, no NaN", () => {
    const r = clasificarVentas([], [], OPTS);
    expect(r.vendido).toBe(0);
    expect(r.hueco).toBe(0);
    expect(r.porMes).toEqual([]);
  });

  it("D4 las clases siempre están todas, aunque vengan en cero", () => {
    // Una clase que desaparece del objeto obliga a la UI a chequear undefined y ahí
    // nace el "0" que en realidad era "no se midió".
    const r = clasificarVentas([v("sola", 100)], [], OPTS);
    expect(Object.keys(r.porClase).sort()).toEqual([
      "CON_COBRANZA",
      "EN_PLAN",
      "EXCLUIDA",
      "NO_GENERA_COBRO",
      "PARCIAL",
      "SIN_CLIENTE",
      "SIN_COBRANZA",
      "SIN_CONVERTIR",
    ]);
  });

  it("D5 el vendido es la suma de lo clasificado que cuenta", () => {
    const r = clasificarVentas(
      [
        v("a", 1000, { clientId: "c1" }),
        v("b", 500),
        v("c", 5000, { pipelineId: OTRO }),
        v("d", 300, { excluida: true }),
      ],
      [cob("c1", 1000)],
      OPTS,
    );
    expect(r.vendido).toBe(1500);
    expect(r.hueco).toBe(500);
  });
});

// ── E ───────────────────────────────────────────────────────────────────────────

describe("E · lo cargado sin facturar respalda la venta", () => {
  const conPlan = (clientId: string, facturado: number, programado: number): CobranzaDeCliente => ({ clientId, facturado, programado });

  it("E1 una venta con todas sus cuotas cargadas y sin facturar NO es un hueco: queda EN_PLAN", () => {
    // FACO, 2026-10-18: US$18.000 vendidos el 16-sep, las cuotas en Cobranza, ninguna facturada todavía.
    const r = clasificarVentas([v("faco", 18000, { clientId: "faco" })], [conPlan("faco", 0, 18000)], OPTS);
    expect(r.ventas[0]).toMatchObject({ clase: "EN_PLAN", descubierto: 0, enPlan: 18000 });
    expect(r.hueco).toBe(0);
    expect(r.enPlan).toBe(18000);
  });

  it("E2 primero cubre lo facturado y después lo cargado: el resto sigue siendo hueco", () => {
    const r = clasificarVentas([v("a", 10000, { clientId: "c1" })], [conPlan("c1", 3000, 4000)], OPTS);
    expect(r.ventas[0]).toMatchObject({ clase: "PARCIAL", descubierto: 3000, enPlan: 4000 });
    expect(r.hueco).toBe(3000);
  });

  it("E3 dos ventas no se cubren con las mismas cuotas cargadas", () => {
    const r = clasificarVentas(
      [v("grande", 5000, { clientId: "c1" }), v("chica", 2000, { clientId: "c1" })],
      [conPlan("c1", 0, 5000)],
      OPTS,
    );
    const porNombre = new Map(r.ventas.map((x) => [x.nombre, x]));
    expect(porNombre.get("grande")).toMatchObject({ clase: "EN_PLAN", descubierto: 0 });
    expect(porNombre.get("chica")).toMatchObject({ clase: "PARCIAL", descubierto: 2000, enPlan: 0 });
  });

  it("E4 cubierta entera por lo facturado sigue siendo CON_COBRANZA, aunque haya cuotas cargadas", () => {
    const r = clasificarVentas([v("a", 1000, { clientId: "c1" })], [conPlan("c1", 1000, 9000)], OPTS);
    expect(r.ventas[0]).toMatchObject({ clase: "CON_COBRANZA", descubierto: 0, enPlan: 0 });
  });

  it("E5 sin `programado` se comporta como antes", () => {
    const r = clasificarVentas([v("a", 1000, { clientId: "c1" })], [cob("c1", 400)], OPTS);
    expect(r.ventas[0]).toMatchObject({ clase: "PARCIAL", descubierto: 600, enPlan: 0 });
  });
});

// ── F ───────────────────────────────────────────────────────────────────────────

describe("F · la regla única y «no genera cobro» (2026-11-13)", () => {
  it("F1 sin `pipelinesQueCuentan` cuentan los ganados de todos los pipelines (la regla de lo vendido)", () => {
    const r = clasificarVentas([v("propia", 1000), v("shared", 5000, { pipelineId: OTRO }), v("cs", 300, { pipelineId: "pipeline-nuevo-de-cs" })], [], {
      anio: 2026,
    });
    expect(r.vendido).toBe(6300);
    expect(r.cuantas).toBe(3);
    expect(r.fueraDePipeline).toEqual({ cuantas: 0, monto: 0, sinMonto: 0 });
  });

  it("F2 «no genera cobro» SIGUE en el vendido y no es un hueco; «excluida» sale del vendido", () => {
    const r = clasificarVentas(
      [v("continuidad", 4000, { clientId: "c1", noGeneraCobro: true }), v("prueba", 9000, { clientId: "c1", excluida: true })],
      [],
      { anio: 2026 },
    );
    expect(r.vendido).toBe(4000);
    expect(r.hueco).toBe(0);
    expect(r.ventas.find((x) => x.nombre === "continuidad")).toMatchObject({ clase: "NO_GENERA_COBRO", descubierto: 0 });
    expect(r.porClase.NO_GENERA_COBRO).toEqual({ cuantas: 1, monto: 4000, descubierto: 0 });
    expect(r.excluidas).toEqual({ cuantas: 1, monto: 9000 });
  });

  it("F3 una venta sin cobro no se come lo facturado del cliente: la otra venta queda cubierta", () => {
    const r = clasificarVentas(
      [v("addon", 5000, { clientId: "c1", noGeneraCobro: true }), v("implementacion", 2000, { clientId: "c1" })],
      [cob("c1", 2000)],
      { anio: 2026 },
    );
    expect(r.ventas.find((x) => x.nombre === "implementacion")).toMatchObject({ clase: "CON_COBRANZA", descubierto: 0 });
  });
});

describe("huelaAPrueba", () => {
  it("marca los nombres de test y deja pasar las ventas reales", () => {
    expect(huelaAPrueba("Negocio para prueba (Nexus)")).toBe(true);
    expect(huelaAPrueba("TEST - integración")).toBe(true);
    expect(huelaAPrueba("AMVAC | CRECIMIENTO WEB")).toBe(false);
    expect(huelaAPrueba("Protesta S.A.")).toBe(false);
  });
});

describe("F. cada venta contra los servicios que la cobran", () => {
  const conServicios = (nombre: string, monto: number, servicioIds: string[]) => ({ ...v(nombre, monto, { clientId: "c1" }), servicioIds });

  it("una venta sin servicio queda entera descubierta aunque su cliente facture mucho", () => {
    const r = clasificarVentasPorServicio([conServicios("kölbi Q1", 48_000, [])], new Map([["viejo", { facturado: 250_000, programado: 0 }]]), { anio: 2026 });
    expect(r.ventas[0]).toMatchObject({ clase: "SIN_COBRANZA", descubierto: 48_000 });
  });

  it("dos ventas amarradas al mismo servicio no se cubren con la misma plata: la grande primero", () => {
    const r = clasificarVentasPorServicio(
      [conServicios("chica", 2_000, ["s1"]), conServicios("grande", 8_000, ["s1"])],
      new Map([["s1", { facturado: 9_000, programado: 0 }]]),
      { anio: 2026 },
    );
    expect(r.ventas.map((x) => [x.nombre, x.clase, x.descubierto])).toEqual([
      ["grande", "CON_COBRANZA", 0],
      ["chica", "PARCIAL", 1_000],
    ]);
  });

  it("una venta amarrada a dos servicios suma lo de los dos, primero lo facturado y después lo programado", () => {
    const r = clasificarVentasPorServicio(
      [conServicios("a", 10_000, ["s1", "s2"])],
      new Map([["s1", { facturado: 4_000, programado: 0 }], ["s2", { facturado: 1_000, programado: 3_000 }]]),
      { anio: 2026 },
    );
    expect(r.ventas[0]).toMatchObject({ clase: "PARCIAL", descubierto: 2_000, enPlan: 3_000 });
    expect(r.hueco).toBe(2_000);
  });

  it("la diferencia que el amarre da por igual (2 % o un dólar) es redondeo, no un hueco", () => {
    // Cicadex: vendida en 8.200, su servicio cobra 8.199,96. Spectrum: 7.000 contra 6.999 programados.
    const r = clasificarVentasPorServicio(
      [{ ...v("Cicadex", 8_200, { clientId: "c1" }), servicioIds: ["s1"] }, { ...v("Spectrum", 7_000, { clientId: "c2" }), servicioIds: ["s2"] }],
      new Map([["s1", { facturado: 8_199.96, programado: 0 }], ["s2", { facturado: 0, programado: 6_999 }]]),
      { anio: 2026 },
    );
    expect(r.ventas.map((x) => [x.nombre, x.clase, x.descubierto])).toEqual([
      ["Cicadex", "CON_COBRANZA", 0],
      ["Spectrum", "EN_PLAN", 0],
    ]);
    // Más que eso sí es hueco.
    const corto = clasificarVentasPorServicio([{ ...v("a", 8_200, { clientId: "c1" }), servicioIds: ["s1"] }], new Map([["s1", { facturado: 7_900, programado: 0 }]]), { anio: 2026 });
    expect(corto.ventas[0]).toMatchObject({ clase: "PARCIAL", descubierto: 300 });
  });
});

describe("G. la licencia que el cliente le paga a HubSpot no es hueco (2026-12-14)", () => {
  it("entera: sigue en lo vendido, no se respalda ni consume lo facturado; en parte, solo se respalda lo demás", () => {
    const r = clasificarVentasPorServicio(
      [
        { ...v("Kaizen | HUBS NUEVOS", 15_500, { clientId: "c1", parteQueNoSeCobra: 1 }), servicioIds: ["s1"] },
        // 10.000 vendidos, 3.000 de licencia del cliente: se cobran 7.000 y su servicio factura 5.000.
        { ...v("Onboarding con Sales Hub", 10_000, { clientId: "c1", parteQueNoSeCobra: 0.3 }), servicioIds: ["s1"] },
        { ...v("Sin cliente, mitad licencia", 4_000, { parteQueNoSeCobra: 0.5 }), servicioIds: [] },
      ],
      new Map([["s1", { facturado: 5_000, programado: 0 }]]),
      { anio: 2026 },
    );
    expect(r.vendido).toBe(29_500);
    expect(r.ventas.map((x) => [x.nombre, x.clase, x.descubierto])).toEqual([
      ["Kaizen | HUBS NUEVOS", "NO_GENERA_COBRO", 0],
      ["Onboarding con Sales Hub", "PARCIAL", 2_000],
      ["Sin cliente, mitad licencia", "SIN_CLIENTE", 2_000],
    ]);
    expect(r.hueco).toBe(4_000);
  });

  it("sin la parte (o en 0), todo como antes", () => {
    const antes = clasificarVentasPorServicio([{ ...v("a", 8_000, { clientId: "c1" }), servicioIds: [] }], new Map(), { anio: 2026 });
    const conCero = clasificarVentasPorServicio([{ ...v("a", 8_000, { clientId: "c1", parteQueNoSeCobra: 0 }), servicioIds: [] }], new Map(), { anio: 2026 });
    const enCorto = (r: typeof antes) => [r.vendido, r.hueco, r.ventas.map((x) => [x.clase, x.descubierto, x.enPlan])];
    expect(enCorto(conCero)).toEqual(enCorto(antes));
    expect(clasificarVentas([v("b", 6_000, { clientId: "c2", parteQueNoSeCobra: 0.5 })], [cob("c2", 1_000)], { anio: 2026 }).ventas[0]).toMatchObject({ clase: "PARCIAL", descubierto: 2_000 });
  });
});
