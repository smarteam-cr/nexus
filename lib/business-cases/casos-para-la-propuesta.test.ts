/**
 * lib/business-cases/casos-para-la-propuesta.test.ts — qué lleva la sección «Casos de uso» de una propuesta nueva.
 * Correr: `npx vitest run lib/business-cases/casos-para-la-propuesta.test.ts --project unit`.
 */
import { describe, expect, it } from "vitest";
import { casoPorId } from "@/lib/casos-de-uso/catalogo";
import { coerceToSchema } from "@/lib/ai/section-schema";
import { USE_CASES_DEF } from "@/components/landing/configs/shared-sections.defs";
import { itemsDeLaSeccionDeCasos, preambuloDeCasos } from "./casos-para-la-propuesta";

const sugerido = casoPorId("sistematiza-ventas")!;

describe("la sección de casos de uso", () => {
  it("el checklist primero, después lo de la preventa sin repetir títulos", () => {
    const r = itemsDeLaSeccionDeCasos({
      checklist: [{ title: "Rescate", description: "x", price: "$1" }],
      preventa: [
        { title: "rescate", detail: "y", price: "" },
        { title: "Otro", detail: "z", price: "" },
      ],
      sugeridos: [sugerido],
    });
    expect(r.origen).toBe("checklist");
    expect(r.items.map((i) => i.title)).toEqual(["Rescate", "Otro"]);
  });

  it("solo con la preventa, sus casos", () => {
    const r = itemsDeLaSeccionDeCasos({ checklist: [], preventa: [{ title: "Otro", detail: "z", price: "" }], sugeridos: [sugerido] });
    expect(r).toMatchObject({ origen: "preventa", items: [{ title: "Otro" }] });
  });

  it("sin nada elegido, los sugeridos de la biblioteca, sin precio", () => {
    const r = itemsDeLaSeccionDeCasos({ checklist: [], preventa: [], sugeridos: [sugerido] });
    expect(r.origen).toBe("sugeridos");
    // Desde el 2026-11-30 lleva también «Qué logras» (lo que obtiene, del catálogo); sin `hacemosDe`, sin «Qué hacemos».
    expect(r.items[0]).toEqual({ title: sugerido.titulo, detail: sugerido.promesa, price: "", logras: sugerido.obtienes });
    expect(preambuloDeCasos(r.origen, r.items)).toContain("sin afirmar que el prospecto ya los eligió");
  });

  it("«Qué hacemos» de un sugerido sale de sus actividades; lo de la preventa trae sus listas tal cual", () => {
    const r = itemsDeLaSeccionDeCasos({
      checklist: [],
      preventa: [],
      sugeridos: [sugerido],
      hacemosDe: (id) => (id === sugerido.id ? ["Mapear el proceso de ventas actual"] : []),
    });
    expect(r.items[0].hacemos).toEqual(["Mapear el proceso de ventas actual"]);
    const p = itemsDeLaSeccionDeCasos({
      checklist: [{ title: "Del checklist", description: "x", price: "$1" }],
      preventa: [{ title: "De la preventa", detail: "z", price: "", hacemos: ["Una"], logras: ["Otra"] }],
      sugeridos: [],
    });
    // El checklist (tabla UseCase) no tiene actividades: su fila sale como siempre, sin listas.
    expect(p.items).toEqual([
      { title: "Del checklist", detail: "x", price: "$1" },
      { title: "De la preventa", detail: "z", price: "", hacemos: ["Una"], logras: ["Otra"] },
    ]);
  });

  it("el esquema de la sección conserva «Qué hacemos» y «Qué logras» (el chat y «Mejorar con IA» pasan por él)", () => {
    const item = { title: "Caso", detail: "Para qué", price: "$1", hacemos: ["Una"], logras: ["Otra"] };
    // 2026-12-02: también el caso de la preventa, su huella y su «Por qué» (sin ellos, el chat desligaba el caso).
    const delCaso = { casoId: "cat-x", huella: "abc", porQue: "Porque sí.", porQueAqui: "Va primero." };
    expect(coerceToSchema(USE_CASES_DEF.schema, { items: [{ ...item, ...delCaso }] })).toEqual({ items: [{ ...item, ...delCaso }] });
  });

  it("sin nada, la sección queda vacía y el preámbulo no dice nada", () => {
    const r = itemsDeLaSeccionDeCasos({ checklist: [], preventa: [], sugeridos: [] });
    expect(r).toEqual({ items: [], origen: "ninguno" });
    expect(preambuloDeCasos(r.origen, r.items)).toBeNull();
  });
});

describe("el «Generar» deja «Qué hacemos» con 4 viñetas como mucho", () => {
  it("una fila de la preventa con más de 4 actividades se junta en 4", () => {
    const hacemos = ["Uno", "Dos", "Tres", "Cuatro", "Cinco", "Seis"];
    const r = itemsDeLaSeccionDeCasos({ checklist: [], preventa: [{ title: "Caso", detail: "", price: "", hacemos }], sugeridos: [] });
    expect(r.items[0].hacemos).toHaveLength(4);
  });
});
