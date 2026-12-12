/**
 * lib/conector-claude/cuenta-por-nombre.test.ts — la cuenta por su nombre (./cuenta-por-nombre.ts). Puro: sin base. Que no
 * cruza de cuenta con filas reales lo mira lib/conector-claude/herramientas.int.test.ts.
 */
import { describe, expect, it } from "vitest";
import { calzaParaBuscar, calzaPorPalabras, cuentaPorNombre, mensajeDeNinguna, mensajeDeVarias, normalizarNombre, pareceUnId, TOPE_DE_CANDIDATAS } from "./cuenta-por-nombre";

const QUE_VE = [
  { id: "cmaaaaaaaaaaaaaaaaaaaaaa1", nombre: "Cemaco · Costa Rica" },
  { id: "cmaaaaaaaaaaaaaaaaaaaaaa2", nombre: "Cemaco · Ecuador" },
  { id: "cmaaaaaaaaaaaaaaaaaaaaaa3", nombre: "kölbi" },
  { id: "cmaaaaaaaaaaaaaaaaaaaaaa4", nombre: "TEC · TAE" },
  { id: "cmaaaaaaaaaaaaaaaaaaaaaa5", nombre: "TEC · AE" },
];

describe("¿tiene forma de id?", () => {
  it("un cuid sí; un nombre (con espacios, sin números o corto) no", () => {
    expect(pareceUnId("cmiv0x2h40001l504abcd1234")).toBe(true);
    expect(pareceUnId("fx-cliente-de-prueba-01")).toBe(true);
    expect(pareceUnId("Cemaco Ecuador")).toBe(false);
    expect(pareceUnId("Wherex")).toBe(false);
    expect(pareceUnId("Honda-Costa-Rica")).toBe(false);
    expect(pareceUnId("3M")).toBe(false);
  });
});

describe("la cuenta por su nombre, entre las que ve", () => {
  it("⛔ con forma de id no busca por nombre: pasa tal cual (y laCuenta responde «No existe.» a uno ajeno)", () => {
    expect(cuentaPorNombre("cmzzzzzzzzzzzzzzzzzzzzzz9", QUE_VE)).toEqual({ tipo: "id" });
  });

  it("el nombre completo, sin tildes, mayúsculas ni signos", () => {
    expect(cuentaPorNombre("cemaco costa rica", QUE_VE)).toEqual({ tipo: "una", cuenta: QUE_VE[0] });
    expect(cuentaPorNombre("KOLBI", QUE_VE)).toEqual({ tipo: "una", cuenta: QUE_VE[2] });
  });

  it("todas las palabras pedidas en el nombre: una sola, esa", () => {
    expect(cuentaPorNombre("Cemaco Ecuador", QUE_VE)).toEqual({ tipo: "una", cuenta: QUE_VE[1] });
  });

  it("varias que calzan: las devuelve todas, sin elegir", () => {
    expect(cuentaPorNombre("Cemaco", QUE_VE)).toEqual({ tipo: "varias", cuentas: [QUE_VE[0], QUE_VE[1]] });
  });

  it("el nombre exacto gana aunque otra lo contenga («TEC · AE» está dentro de «TEC · TAE» por letras)", () => {
    expect(cuentaPorNombre("TEC AE", QUE_VE)).toEqual({ tipo: "una", cuenta: QUE_VE[4] });
  });

  it("⛔ por palabras, no por letras: un pedazo del medio de una palabra no calza (revisión del 11 dic)", () => {
    const conMuni = [...QUE_VE, { id: "cmaaaaaaaaaaaaaaaaaaaaaa6", nombre: "Municipalidad de Palmares" }];
    expect(cuentaPorNombre("pali", conMuni)).toEqual({ tipo: "ninguna" });
    expect(cuentaPorNombre("muni palm", conMuni)).toEqual({ tipo: "una", cuenta: conMuni[5] });
    // Sin «TEC · AE» en la lista, «TEC AE» no cae en «TEC · TAE».
    expect(cuentaPorNombre("TEC AE", QUE_VE.filter((c) => c.nombre !== "TEC · AE"))).toEqual({ tipo: "ninguna" });
    expect(calzaPorPalabras("cem ecu", "Cemaco · Ecuador")).toBe(true);
    expect(calzaPorPalabras("maco", "Cemaco · Ecuador")).toBe(false);
  });

  it("⛔ para escribir (exacto), solo el nombre completo: una que calza a medias vuelve como candidata", () => {
    expect(cuentaPorNombre("Cemaco Ecuador", QUE_VE, { exacto: true })).toEqual({ tipo: "una", cuenta: QUE_VE[1] });
    expect(cuentaPorNombre("kolbi", QUE_VE, { exacto: true })).toEqual({ tipo: "una", cuenta: QUE_VE[2] });
    expect(cuentaPorNombre("Cemaco Ecu", QUE_VE, { exacto: true })).toEqual({ tipo: "varias", cuentas: [QUE_VE[1]] });
    expect(mensajeDeVarias("Cemaco Ecu", [QUE_VE[1]])).toContain("no es el nombre exacto");
  });

  it("buscar (buscar_cuenta y el completado) encuentra con signos y por palabras", () => {
    expect(calzaParaBuscar("Cemaco Ecuador", "Cemaco · Ecuador")).toBe(true);
    expect(calzaParaBuscar("maco", "Cemaco · Ecuador")).toBe(true);
    expect(calzaParaBuscar("cemaco peru", "Cemaco · Ecuador")).toBe(false);
  });

  it("⛔ una que no ve (no está en la lista) no calza: ninguna", () => {
    expect(cuentaPorNombre("Construtecho", QUE_VE)).toEqual({ tipo: "ninguna" });
    expect(cuentaPorNombre("  ·  ", QUE_VE)).toEqual({ tipo: "ninguna" });
  });
});

describe("lo que se le responde a Claude", () => {
  it("con varias: cuáles con su id, y que pregunte", () => {
    const m = mensajeDeVarias("Cemaco", [QUE_VE[0], QUE_VE[1]]);
    expect(m).toContain("«Cemaco · Costa Rica» (id cmaaaaaaaaaaaaaaaaaaaaaa1)");
    expect(m).toContain("Pregúntale a la persona cuál");
  });

  it("con muchas, nombra las primeras y dice cuántas más", () => {
    const muchas = Array.from({ length: TOPE_DE_CANDIDATAS + 3 }, (_, i) => ({ id: `c${i}`, nombre: `Grupo ${i}` }));
    expect(mensajeDeVarias("Grupo", muchas)).toContain("y 3 más");
  });

  it("con ninguna: empieza por «No existe.», como una cuenta que no ve", () => {
    expect(mensajeDeNinguna("Construtecho", "No existe.")).toMatch(/^No existe\. No veo ninguna cuenta tuya que se llame «Construtecho»/);
  });

  it("normaliza", () => {
    expect(normalizarNombre("  Cemaco · Costa Rica ")).toBe("cemaco costa rica");
  });
});
