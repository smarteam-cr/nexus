/**
 * lib/business-cases/casos-a-la-propuesta.test.ts — los casos aceptados en la preventa como filas y líneas de la
 * propuesta (2026-12-02, DECISIONS «La propuesta toma los casos aceptados…»).
 */
import { describe, expect, it } from "vitest";
import datos from "@/lib/casos-de-uso/actividades-de-los-casos.json";
import { leerActividades } from "@/lib/casos-de-uso/actividades";
import { bibliotecaLigera, horasDeLaVenta, precioMinimo, type ActividadDelCaso } from "@/lib/casos-de-uso/armado";
import { gruposDeInversion, type InversionData } from "@/lib/landing/inversion";
import { sinLoInterno, tieneLoInterno } from "@/lib/landing/inversion-costo";
import {
  CASO_COMPARTIDO,
  debajoDelMinimo,
  enLaMoneda,
  enviarALaPropuesta,
  monedaDeLaPropuesta,
  filasDeLosCasos,
  hayNovedades,
  huellaDelCaso,
  leerTipoDeCambio,
  lineasConLosCasos,
  novedadesDeLosCasos,
  preciosDeLosCasos,
  repartirLasHoras,
  seccionConLosCasos,
  textoDeLasNovedades,
  type FuenteDelCaso,
} from "./casos-a-la-propuesta";

const porId = new Map(bibliotecaLigera(leerActividades(datos).biblioteca).map((a) => [a.id, a]));

const act = (actividadId: string, extra: Partial<ActividadDelCaso> = {}) => ({ actividadId, veces: 1, ...extra });

const fuente = (casoId: string, titulo: string, actividades: FuenteDelCaso["actividades"], extra: Partial<FuenteDelCaso> = {}): FuenteDelCaso => ({
  casoId,
  titulo,
  detalle: `Para qué sirve ${titulo}`,
  hacemos: ["Mapeamos el proceso", "Lo configuramos"],
  logras: ["Ves todo"],
  razon: "Porque hoy no hay proceso.",
  despuesDe: "",
  conexiones: [],
  actividades,
  ...extra,
});

// Dos casos que comparten el kickoff y la entrega (de la venta entera) y «WhatsApp» (sobre lo mismo).
const ventas = fuente("cat-ventas", "Estandarizar el proceso comercial", [
  act("kickoff"),
  act("mapear-el-proceso-actual"),
  act("conectar-un-canal", { sobreQue: "WhatsApp" }),
  act("entregar"),
]);
const servicio = fuente("cat-servicio", "Ordenar el servicio", [
  act("kickoff"),
  act("mapear-el-proceso-actual"),
  act("conectar-un-canal", { sobreQue: "WhatsApp" }),
  act("entregar"),
]);

describe("repartirLasHoras", () => {
  it("lo de la venta entera va aparte, una vez; lo «sobre lo mismo», en el primer caso; la suma es la de la venta", () => {
    const r = repartirLasHoras([ventas, servicio], porId);
    const total = r.porCaso["cat-ventas"] + r.porCaso["cat-servicio"] + r.compartidas.horas;
    expect(total).toBe(horasDeLaVenta([ventas.actividades as ActividadDelCaso[], servicio.actividades as ActividadDelCaso[]], porId));
    // El kickoff (2 h) y la entrega (2 h) no están en ningún caso.
    expect(r.compartidas.horas).toBe(4);
    expect(r.compartidas.nombres).toEqual(["Kickoff", "Entrega del proyecto"]);
    // WhatsApp (2 h) se cobra en el primero que lo trae, no en los dos.
    expect(r.porCaso["cat-ventas"] - r.porCaso["cat-servicio"]).toBe(2);
  });

  it("un caso sin actividades no tiene horas (y su precio queda para el vendedor)", () => {
    const r = repartirLasHoras([fuente("ia-x", "Propio", [])], porId);
    expect(r.porCaso["ia-x"]).toBe(0);
    expect(preciosDeLosCasos([fuente("ia-x", "Propio", [])], r, { usdPorHora: 80, moneda: "USD", tipoDeCambio: null })[0].minimo).toBeNull();
  });
});

describe("la moneda", () => {
  it("en USD no hace falta tipo de cambio; en otra, sin él no hay mínimo", () => {
    expect(enLaMoneda(1234.4, "USD", null)).toBe(1234);
    expect(enLaMoneda(1000, "COP", null)).toBeNull();
    expect(enLaMoneda(1000, "COP", 4150)).toBe(4_150_000);
  });
  it("lee el tipo de cambio como lo escribe Ventas", () => {
    expect(leerTipoDeCambio("4,150")).toBe(4150);
    expect(leerTipoDeCambio("505.5")).toBe(505.5);
    expect(leerTipoDeCambio("")).toBeNull();
    expect(leerTipoDeCambio("a definir")).toBeNull();
    expect(leerTipoDeCambio("400-500")).toBeNull();
  });
});

describe("preciosDeLosCasos", () => {
  it("la línea del arranque primero, después cada caso con su mínimo en la moneda", () => {
    const r = repartirLasHoras([ventas, servicio], porId);
    const p = preciosDeLosCasos([ventas, servicio], r, { usdPorHora: 100, moneda: "COP", tipoDeCambio: 4000 });
    expect(p.map((x) => x.casoId)).toEqual([CASO_COMPARTIDO, "cat-ventas", "cat-servicio"]);
    expect(p[1].minimo).toBe(precioMinimo(r.porCaso["cat-ventas"], { usdPorHora: 100 }) * 4000);
    expect(p[0]).toMatchObject({ concepto: "Arranque y entrega del proyecto", detalle: "Kickoff · Entrega del proyecto" });
  });
});

describe("filasDeLosCasos y la huella", () => {
  const r = repartirLasHoras([ventas, servicio], porId);

  it("cada fila lleva su caso y la huella de la fuente; sin textos, los «Qué hacemos» curados", () => {
    const [f] = filasDeLosCasos([ventas], r.porCaso);
    expect(f).toMatchObject({ title: ventas.titulo, casoId: "cat-ventas", hacemos: ventas.hacemos, logras: ventas.logras, price: "" });
    expect(f.huella).toBe(huellaDelCaso(ventas, r.porCaso["cat-ventas"]));
    expect(f.porQue).toBeUndefined();
  });

  it("la huella cambia si cambian el caso o sus horas, no si se edita la fila", () => {
    const h = huellaDelCaso(ventas, 10);
    expect(huellaDelCaso({ ...ventas, razon: "Otra razón." }, 10)).not.toBe(h);
    expect(huellaDelCaso(ventas, 12)).not.toBe(h);
    expect(huellaDelCaso(ventas, 10)).toBe(h);
  });

  it("usa los textos del agente; «Qué hacemos» solo si vuelve con 4 viñetas como mucho", () => {
    const [f] = filasDeLosCasos([ventas], r.porCaso, { "cat-ventas": { porQue: "Para ti.", porQueAqui: "Va primero.", hacemos: ["Uno"] } });
    expect(f).toMatchObject({ porQue: "Para ti.", porQueAqui: "Va primero.", hacemos: ["Uno"] });
    const [g] = filasDeLosCasos([ventas], r.porCaso, { "cat-ventas": { hacemos: ["1", "2", "3", "4", "5"] } });
    expect(g.hacemos).toEqual(ventas.hacemos);
  });

  it("sin el agente, más de 4 actividades se juntan en 4 viñetas, en orden y sin perder ninguna (Elías, 2 dic)", () => {
    const muchas = { ...ventas, hacemos: ["Mapear el proceso", "Diseñar el pipeline", "Configurar HubSpot", "Importar los datos", "Armar el tablero", "Capacitar al equipo"] };
    const [f] = filasDeLosCasos([muchas], r.porCaso);
    expect(f.hacemos).toEqual([
      "Mapear el proceso y diseñar el pipeline",
      "Configurar HubSpot y importar los datos",
      "Armar el tablero",
      "Capacitar al equipo",
    ]);
    expect(filasDeLosCasos([ventas], r.porCaso)[0].hacemos).toEqual(ventas.hacemos);
  });

  it("una fila enviada antes del tope (más de 4 viñetas) es novedad, y el reenvío la deja en 4", () => {
    const muchas = { ...ventas, hacemos: ["1", "2", "3", "4", "5", "6"] };
    const [vieja] = filasDeLosCasos([muchas], r.porCaso);
    const conQuince = { ...vieja, hacemos: Array.from({ length: 15 }, (_, i) => `Actividad ${i + 1}`), porQue: "Para ti." };
    const preventa = [{ casoId: muchas.casoId, titulo: muchas.titulo, huella: vieja.huella! }];
    const n = novedadesDeLosCasos(preventa, [conQuince]);
    expect(n.largos).toBe(1);
    expect(hayNovedades(n)).toBe(true);
    expect(textoDeLasNovedades(n)).toContain("más de 4 actividades");
    const [reenviada] = filasDeLosCasos([muchas], r.porCaso, undefined, [conQuince]);
    expect(reenviada.hacemos).toHaveLength(4);
    expect(reenviada.porQue).toBe("Para ti.");
  });

  it("sin respuesta del agente conserva el «Por qué» anterior SOLO si la fuente no cambió", () => {
    const [antes] = filasDeLosCasos([ventas], r.porCaso, { "cat-ventas": { porQue: "Para ti." } });
    expect(filasDeLosCasos([ventas], r.porCaso, undefined, [antes])[0].porQue).toBe("Para ti.");
    const cambiado = { ...ventas, razon: "Cambió." };
    expect(filasDeLosCasos([cambiado], r.porCaso, undefined, [antes])[0].porQue).toBeUndefined();
  });

  it("al enviar, las filas de la preventa van primero; las ajenas quedan; la de un título igual es el mismo caso", () => {
    const nuevas = filasDeLosCasos([ventas], r.porCaso);
    const actuales = [
      { title: "Del checklist", detail: "", price: "$1" },
      { title: "estandarizar el proceso comercial", detail: "viejo", price: "" },
      { title: "Uno que se quitó", detail: "", price: "", casoId: "cat-quitado" },
    ];
    expect(seccionConLosCasos(actuales, nuevas, [ventas.titulo]).map((f) => f.title)).toEqual([ventas.titulo, "Del checklist"]);
  });
});

describe("lineasConLosCasos", () => {
  const precios = [
    { casoId: "cat-ventas", concepto: "Ventas", minimo: 5000 },
    { casoId: "cat-servicio", concepto: "Servicio", minimo: 3000 },
  ];

  it("una línea por caso con su mínimo, en orden y antes de las demás; con montos sin moneda, no inventa una", () => {
    const r = lineasConLosCasos({ lineas: [{ concepto: "Otra cosa", monto: "100" }] }, precios);
    expect(r.inversion.moneda).toBeUndefined();
    expect(r.inversion.lineas?.map((l) => [l.concepto, l.monto, l.caso, l.minimo])).toEqual([
      ["Ventas", "5,000", "cat-ventas", "5,000"],
      ["Servicio", "3,000", "cat-servicio", "3,000"],
      ["Otra cosa", "100", undefined, undefined],
    ]);
    expect(r.actualizadas).toBe(2);
  });

  it("adopta la línea vieja con el mismo concepto y conserva el precio que puso el vendedor", () => {
    const r = lineasConLosCasos({ moneda: "COP", lineas: [{ concepto: "ventas", monto: "10,500,650" }] }, [{ casoId: "cat-ventas", concepto: "Ventas", minimo: 20_000_000 }]);
    expect(r.inversion.lineas).toHaveLength(1);
    expect(r.inversion.lineas?.[0]).toMatchObject({ concepto: "Ventas", monto: "10,500,650", caso: "cat-ventas", minimo: "20,000,000" });
    expect(r.bajoElMinimo).toEqual(["Ventas"]);
  });

  it("si el monto era el mínimo anterior, toma el nuevo; si el vendedor lo subió, se queda", () => {
    const base: InversionData = {
      moneda: "USD",
      lineas: [
        { concepto: "Ventas", monto: "5,000", caso: "cat-ventas", minimo: "5,000" },
        { concepto: "Servicio", monto: "9,000", caso: "cat-servicio", minimo: "3,000" },
      ],
    };
    const r = lineasConLosCasos(base, [
      { casoId: "cat-ventas", concepto: "Ventas", minimo: 6000 },
      { casoId: "cat-servicio", concepto: "Servicio", minimo: 4000 },
    ]);
    expect(r.inversion.lineas?.map((l) => l.monto)).toEqual(["6,000", "9,000"]);
    expect(r.bajoElMinimo).toEqual([]);
  });

  it("la línea de un caso que ya no está se va", () => {
    const r = lineasConLosCasos({ lineas: [{ concepto: "Viejo", monto: "1", caso: "cat-viejo" }] }, precios);
    expect(r.inversion.lineas?.map((l) => l.caso)).toEqual(["cat-ventas", "cat-servicio"]);
  });

  it("sin tipo de cambio la línea nueva nace sin monto y no suma", () => {
    const r = lineasConLosCasos({ moneda: "COP" }, [{ casoId: "cat-ventas", concepto: "Ventas", minimo: null }]);
    expect(r.inversion.lineas?.[0]).toMatchObject({ monto: "", minimo: "" });
    expect(gruposDeInversion(r.inversion).servicios.total).toBeNull();
  });

  it("el mínimo y el tipo de cambio no llegan al cliente", () => {
    const r = lineasConLosCasos({ moneda: "COP", tipoDeCambio: "4,000" }, precios);
    expect(tieneLoInterno(r.inversion)).toBe(true);
    const limpio = sinLoInterno(r.inversion);
    expect(tieneLoInterno(limpio)).toBe(false);
    expect(limpio.lineas?.[0]).toMatchObject({ concepto: "Ventas", monto: "5,000", caso: "cat-ventas" });
    expect("tipoDeCambio" in limpio).toBe(false);
  });
});

describe("debajoDelMinimo", () => {
  it("compara lo que se cobra contra el mínimo; sin mínimo no dice nada", () => {
    expect(debajoDelMinimo({ monto: "900", minimo: "1,000" }, "USD")).toBe(true);
    expect(debajoDelMinimo({ monto: "1,000", minimo: "1,000" }, "USD")).toBe(false);
    expect(debajoDelMinimo({ monto: "900" }, "USD")).toBe(false);
    expect(debajoDelMinimo({ monto: "1,200", minimo: "1,000" }, "USD", 950)).toBe(true); // con descuento
  });
});

describe("novedadesDeLosCasos", () => {
  const r = repartirLasHoras([ventas, servicio], porId);
  const preventa = [ventas, servicio].map((f) => ({ casoId: f.casoId, titulo: f.titulo, huella: huellaDelCaso(f, r.porCaso[f.casoId]) }));
  const conPorQue = filasDeLosCasos([ventas, servicio], r.porCaso, {
    "cat-ventas": { porQue: "a" },
    "cat-servicio": { porQue: "b" },
  });

  it("al día: nada que enviar", () => {
    expect(hayNovedades(novedadesDeLosCasos(preventa, conPorQue))).toBe(false);
  });
  it("un caso nuevo, uno quitado, otro orden, uno cambiado y uno sin «Por qué»", () => {
    expect(novedadesDeLosCasos(preventa, conPorQue.slice(0, 1)).nuevos).toEqual([servicio.titulo]);
    expect(novedadesDeLosCasos(preventa.slice(0, 1), conPorQue).quitados).toEqual([servicio.titulo]);
    expect(novedadesDeLosCasos(preventa, [...conPorQue].reverse()).orden).toBe(true);
    const cambiada = [{ ...conPorQue[0], huella: "otra" }, conPorQue[1]];
    expect(novedadesDeLosCasos(preventa, cambiada).cambiados).toEqual([ventas.titulo]);
    const sinPorQue = filasDeLosCasos([ventas, servicio], r.porCaso);
    expect(novedadesDeLosCasos(preventa, sinPorQue).sinPorQue).toBe(2);
  });
  it("editar la fila a mano no es una novedad", () => {
    const editada = [{ ...conPorQue[0], title: "Otro título", porQue: "Mío" }, conPorQue[1]];
    expect(hayNovedades(novedadesDeLosCasos(preventa, editada))).toBe(false);
  });
  it("una fila vieja sin caso, con el título, está por actualizar", () => {
    const n = novedadesDeLosCasos(preventa, [{ title: ventas.titulo, detail: "", price: "" }]);
    expect(n.cambiados).toEqual([ventas.titulo]);
    expect(n.nuevos).toEqual([servicio.titulo]);
    expect(textoDeLasNovedades(n)).toBe("1 caso aceptado que no está en la propuesta · 1 caso cambió en la preventa");
  });
});

describe("lo que cazó la revisión (2026-12-02)", () => {
  const r = repartirLasHoras([ventas, servicio], porId);
  const trae = { fuentes: [ventas, servicio], reparto: r, usdPorHora: 100, lang: "es" as const };

  it("con montos y sin moneda declarada no se escribe ninguna: ni rótulo deducido ni mínimos en dólares", () => {
    const enColones: InversionData = { lineas: [{ concepto: "Otra cosa", monto: "₡1.500.000" }] };
    expect(monedaDeLaPropuesta(enColones)).toBe("CRC");
    const res = enviarALaPropuesta(trae, { items: [] }, enColones);
    expect(res.inversion.moneda).toBeUndefined();
    expect(res.resumen.faltaMoneda).toBe(true);
    expect(res.inversion.lineas?.filter((l) => l.caso).every((l) => !l.monto && !l.minimo)).toBe(true);
    expect(gruposDeInversion(res.inversion).pendientesTotales).toBe(0);
    // «$ 10.500.000» puede ser COP: tampoco se rotula USD.
    expect(enviarALaPropuesta(trae, { items: [] }, { lineas: [{ concepto: "X", monto: "$ 10,500,000" }] }).inversion.moneda).toBeUndefined();
    // Sin nada escrito, nace USD.
    expect(enviarALaPropuesta(trae, { items: [] }, {}).inversion.moneda).toBe("USD");
  });

  it("reenviar conserva el descuento y la línea cotizada con cantidad × precio", () => {
    const base: InversionData = {
      moneda: "USD",
      lineas: [
        { concepto: "A", monto: "5,000", descuento: "20%", caso: "cat-ventas", minimo: "5,000" },
        { concepto: "B", cantidad: "2", precioUnitario: "1,000", caso: "cat-servicio", minimo: "3,000" },
      ],
    };
    const res = lineasConLosCasos(base, [
      { casoId: "cat-ventas", concepto: "A", minimo: 6000 },
      { casoId: "cat-servicio", concepto: "B", minimo: 4000 },
    ]);
    expect(res.inversion.lineas?.[0]).toMatchObject({ monto: "6,000", descuento: "20%" });
    expect(res.inversion.lineas?.[1]).toMatchObject({ cantidad: "2", precioUnitario: "1,000", minimo: "4,000" });
    // Con el descuento, A cobra 4.800 contra un mínimo de 6.000; B cobra 2.000 contra 4.000.
    expect(res.bajoElMinimo).toEqual(["A", "B"]);
  });

  it("la mezcla usa lo que hay AHORA en el editor (lo escrito durante la espera no se pierde)", () => {
    const ahora: InversionData = { moneda: "USD", nota: "escrita durante la espera", lineas: [{ concepto: "Extra", monto: "10" }] };
    const res = enviarALaPropuesta({ ...trae, textos: {} }, { items: [{ title: "Del checklist", detail: "", price: "$1" }] }, ahora);
    expect(res.inversion.nota).toBe("escrita durante la espera");
    expect(res.inversion.lineas?.map((l) => l.concepto)).toContain("Extra");
    expect(res.casos.items.map((f) => f.title)).toEqual([ventas.titulo, servicio.titulo, "Del checklist"]);
  });

  it("si el agente ya lo intentó, el «Por qué» vacío no vuelve a pedirse; si falló (sin textos), sí", () => {
    const preventa = [ventas, servicio].map((f) => ({ casoId: f.casoId, titulo: f.titulo, huella: huellaDelCaso(f, r.porCaso[f.casoId]) }));
    const intentado = enviarALaPropuesta({ ...trae, textos: {} }, { items: [] }, { moneda: "USD" }).casos.items;
    expect(intentado[0].porQue).toBe("");
    expect(hayNovedades(novedadesDeLosCasos(preventa, intentado))).toBe(false);
    const fallo = enviarALaPropuesta(trae, { items: [] }, { moneda: "USD" }).casos.items;
    expect(novedadesDeLosCasos(preventa, fallo).sinPorQue).toBe(2);
  });
});

describe("el total de horas de la venta no cambió con la regla única (revisión)", () => {
  it("12 y 16 horas: los números que daba `horasDeLaVenta` antes de `repartoDeLaVenta`", () => {
    const correo = { ...servicio, actividades: [...servicio.actividades, act("conectar-un-canal", { sobreQue: "Correo", veces: 2 })] };
    expect(horasDeLaVenta([ventas.actividades as ActividadDelCaso[], servicio.actividades as ActividadDelCaso[]], porId)).toBe(12);
    expect(horasDeLaVenta([ventas.actividades as ActividadDelCaso[], correo.actividades as ActividadDelCaso[]], porId)).toBe(16);
    const r = repartirLasHoras([ventas, correo], porId);
    expect(r.porCaso["cat-ventas"] + r.porCaso["cat-servicio"] + r.compartidas.horas).toBe(16);
  });
});
