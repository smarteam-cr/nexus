import { describe, expect, it } from "vitest";
import { DEFINICION_DEL_INGRESO } from "@/lib/finanzas/ingreso-de-smarteam";
import { PALABRAS_DE_FINANZAS, palabrasQueUsa } from "./finanzas-palabras";

describe("qué significa cada palabra de plata de una respuesta de Finanzas", () => {
  it("lo vendido y lo facturado se definen distinto y cada uno dice que no es el otro", () => {
    const r = palabrasQueUsa({ vendidoEnElAnio: { total: "US$1" }, ingresos: { facturado: "US$2" } });
    expect(Object.keys(r)).toEqual(["vendido", "facturado"]);
    expect(r.vendido).toMatch(/HubSpot/);
    expect(r.vendido).toMatch(/NO es lo facturado/);
    expect(r.facturado).toMatch(/NO es lo vendido/);
  });

  it("solo las palabras que aparecen, en el orden de la lista", () => {
    expect(palabrasQueUsa({ cliente: "kölbi", diasPromedioDePago: 30 })).toEqual({});
    const r = palabrasQueUsa({ ingresoDeSmarteam: { total: "US$1" }, porCobrarSegunLasFacturas: {}, cobrado: "US$1", comprometido: {} });
    expect(Object.keys(r)).toEqual(["cobrado", "por cobrar", "comprometido", "ingreso de Smarteam"]);
    expect(r["ingreso de Smarteam"]).toBe(DEFINICION_DEL_INGRESO);
  });

  it("también la reconoce en un texto («por cobrar», «lo recurrente»)", () => {
    expect(Object.keys(palabrasQueUsa({ nota: "Lo recurrente del mes y lo que queda por cobrar." }))).toEqual(["por cobrar", "recurrente"]);
  });

  it("cada palabra tiene su definición, y ninguna se repite", () => {
    const nombres = PALABRAS_DE_FINANZAS.map((p) => p.palabra);
    expect(new Set(nombres).size).toBe(nombres.length);
    for (const p of PALABRAS_DE_FINANZAS) expect(p.significa.length).toBeGreaterThan(40);
  });
});
