/**
 * lib/exploraciones/reunion-mas-reciente.test.ts — la más reciente se decide por fecha real, y un material sumado a mano
 * pide su fecha. Caso: Líneas Hospitalarias (30 nov), el resumen de una demo de agosto sin fecha le ganó a la reunión de
 * Meet del 27 nov. Correr: `npx vitest run lib/exploraciones/reunion-mas-reciente.test.ts --project unit`.
 */
import { describe, expect, it } from "vitest";
import { DocumentoPegadoSchema, DocumentoSubidoSchema, FechaDelMaterialSchema, MENSAJE_SIN_FECHA } from "./esquemas";
import { ultimaReunionLeida } from "./despues-de-la-sesion";
import { fuentesSinFecha, materialComoReunion, reunionMasReciente, SIN_FECHA_NO_ES_LA_MAS_RECIENTE, sinLosMaterialesSinFecha } from "./reunion-mas-reciente";

const meet = { fuente: "S1", fecha: "2026-11-27T15:00:00.000Z" };
// Sin fecha, fuentes.ts le pone el día en que se sumó: más nuevo que la reunión de verdad.
const demoSinFecha = { fuente: "M1", fecha: "2026-11-30T14:00:00.000Z", sinFecha: true as const };

describe("la reunión más reciente, por fecha real", () => {
  it("un material sin fecha no le gana a la reunión de Meet, aunque se haya sumado después", () => {
    expect(reunionMasReciente([demoSinFecha, meet])).toBe(meet);
  });

  it("un material con fecha compite por su fecha", () => {
    const minuta = { fuente: "M2", fecha: "2026-11-28" };
    expect(reunionMasReciente([meet, minuta])).toBe(minuta);
    expect(reunionMasReciente([{ fuente: "M3", fecha: "2026-08-24" }, meet])).toBe(meet);
  });

  it("si solo hay materiales sin fecha, no hay más reciente", () => {
    expect(reunionMasReciente([demoSinFecha])).toBeNull();
    expect(reunionMasReciente([])).toBeNull();
  });

  it("el material sin fecha sale de fuentes.ts con su marca y el rótulo que se lo dice al agente", () => {
    const dia = (f: string) => `día ${f}`;
    const sumado = new Date("2026-11-30T14:00:00.000Z");
    const sin = materialComoReunion({ id: "d1", titulo: "Demo de HubSpot (resumen)", fecha: null, createdAt: sumado }, "M1", dia);
    expect(sin.sinFecha).toBe(true);
    expect(sin.etiqueta).toContain(SIN_FECHA_NO_ES_LA_MAS_RECIENTE);
    // Pasado por la misma regla que agente.ts: la reunión del 27 nov sigue siendo la más reciente.
    expect(reunionMasReciente([sin, meet])).toBe(meet);
    const con = materialComoReunion({ id: "d2", titulo: "Minuta", fecha: "2026-11-28", createdAt: sumado }, "M2", dia);
    expect(con.sinFecha).toBeUndefined();
    expect(con.etiqueta).toBe("Lo que sumó el vendedor (sesión del día 2026-11-28): Minuta");
    expect(reunionMasReciente([con, meet])).toBe(con);
  });

  it("la última reunión leída de la guía no es un material sin fecha", () => {
    const lecturas = {
      "meet:m1": { etiqueta: "Reunión del 27 nov", fecha: "2026-11-27T15:00:00.000Z" },
      "documento:d1": { etiqueta: "Lo que sumó el vendedor: Demo", fecha: "2026-11-30T14:00:00.000Z" },
      "documento:d2": { etiqueta: "Minuta", fecha: "2026-11-20" },
    };
    const sin = sinLosMaterialesSinFecha(lecturas, new Set(["d1"]));
    expect(Object.keys(sin)).toEqual(["meet:m1", "documento:d2"]);
    expect(ultimaReunionLeida(sin, () => null)?.lectura.etiqueta).toBe("Reunión del 27 nov");
    // Sin materiales sin fecha, las lecturas quedan iguales.
    expect(sinLosMaterialesSinFecha(lecturas, new Set())).toEqual(lecturas);
  });

  it("las fuentes sin fecha, para que la alerta técnica no las cite", () => {
    expect([...fuentesSinFecha([meet, demoSinFecha])]).toEqual(["M1"]);
    expect(fuentesSinFecha(undefined).size).toBe(0);
  });
});

describe("la fecha de un material es obligatoria (30 nov)", () => {
  const texto = "Ana: hoy los vendedores anotan todo en Excel y nadie sabe en qué etapa va cada negocio.";

  it("pegado o archivo, sin fecha no pasa y lo dice", () => {
    for (const schema of [DocumentoPegadoSchema, DocumentoSubidoSchema]) {
      const r = schema.safeParse({ titulo: "Demo de HubSpot", texto });
      expect(r.success).toBe(false);
      expect(r.error?.issues.map((i) => i.message)).toContain(MENSAJE_SIN_FECHA);
      expect(schema.safeParse({ titulo: "Demo de HubSpot", texto, fecha: "2026-08-24" }).success).toBe(true);
    }
  });

  it("una fecha vacía, mal escrita o que no existe no pasa", () => {
    for (const f of ["", "24/08/2026", "2026-8-24", "2026-02-31", "hoy", null, 20260824]) {
      expect(FechaDelMaterialSchema.safeParse(f).success, String(f)).toBe(false);
    }
    expect(FechaDelMaterialSchema.safeParse("2028-02-29").success).toBe(true);
  });
});
