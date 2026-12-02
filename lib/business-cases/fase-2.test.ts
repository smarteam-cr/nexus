import { describe, expect, it } from "vitest";
import { casosParaLaFase2, filaDeLaFase2, totalDeLaFase2, type CasoParaLaFase2 } from "./fase-2";
import { BC_TEMPLATES } from "@/components/landing/configs/templates.defs";
import { inversionDelDocumento } from "@/lib/landing/forma-de-pago";
import { CASOS_FASE_2_DEF } from "@/components/landing/configs/shared-sections.defs";
import { hiddenKeysFrom, patchSectionEntry } from "@/lib/business-cases/section-briefs";

const erp: CasoParaLaFase2 = { casoId: "integracion-erp", titulo: "Integrar el ERP", resuelve: "La factura queda en el negocio.", usd: 1240 };

describe("Fase 2: siguiente etapa recomendada", () => {
  it("un caso del catálogo trae su precio mínimo en la moneda de la propuesta", () => {
    expect(filaDeLaFase2(erp, "USD", null)).toEqual({ title: "Integrar el ERP", detail: "La factura queda en el negocio.", price: "1,240", casoId: "integracion-erp" });
    expect(filaDeLaFase2(erp, "COP", 3500).price).toBe("4,340,000");
  });

  it("sin tipo de cambio o sin horas, el precio queda vacío: no se inventa", () => {
    expect(filaDeLaFase2(erp, "COP", null).price).toBe("");
    expect(filaDeLaFase2({ ...erp, usd: 0 }, "USD", null).price).toBe("");
  });

  it("el total suma sus casos y cuenta aparte lo que no es un monto", () => {
    expect(totalDeLaFase2([{ price: "1,240" }, { price: "2,200" }], "USD")).toEqual({ texto: "$3,440", pendientes: 0 });
    expect(totalDeLaFase2([{ price: "1,240" }, { price: "A definir" }, { price: "" }], "USD")).toEqual({ texto: "$1,240", pendientes: 1 });
    expect(totalDeLaFase2([], "USD")).toEqual({ texto: "", pendientes: 0 });
  });

  it("va después de «Casos de uso incluidos» y antes de la Inversión", () => {
    const keys = BC_TEMPLATES.hubspot_v1.sections.map((d) => d.key);
    expect(keys.indexOf("casos_fase_2")).toBe(keys.indexOf("casos_de_uso") + 1);
    expect(keys.indexOf("casos_fase_2")).toBeLessThan(keys.indexOf("inversion"));
  });

  it("no entra a la Inversión ni a la forma de pago: esas leen solo la sección `inversion`", () => {
    const inversion = { moneda: "USD", lineas: [{ concepto: "Implementación", monto: "9,000" }] };
    const conFase2 = inversionDelDocumento([
      { key: "inversion", data: inversion },
      { key: "casos_fase_2", data: { items: [{ title: "ERP", detail: "", price: "50,000" }] } },
    ]);
    expect(conFase2).toEqual(inversionDelDocumento([{ key: "inversion", data: inversion }]));
  });

  it("el selector no ofrece un caso que ya está en «Casos de uso incluidos» (por id o por título)", () => {
    const tablero: CasoParaLaFase2 = { casoId: "tablero-direccion", titulo: "Armar el tablero de gerencia", resuelve: "", usd: 1520 };
    const secciones = [{ key: "casos_de_uso", data: { items: [{ title: "Algo", casoId: "cat-integracion-erp" }, { title: "Armar el tablero de gerencia " }] } }];
    expect(casosParaLaFase2([erp, tablero], secciones)).toEqual([]);
    expect(casosParaLaFase2([erp, tablero], [])).toEqual([erp, tablero]);
  });

  it("se oculta como cualquier otra sección: tiene ojo, se guarda por su clave y lo oculto no se sube", () => {
    // El ojo del editor sale salvo `noHide` o `soloInterna` (LandingView): la Fase 2 no declara ninguno.
    expect(CASOS_FASE_2_DEF.noHide).toBeUndefined();
    expect(CASOS_FASE_2_DEF.defaultHidden).toBeUndefined();
    // El PATCH de la sección escribe `hidden` en el Json del canvas (la crea si una versión vieja no la tenía), y
    // «Subir al cliente» descarta lo que `hiddenKeysFrom` marca.
    const oculta = patchSectionEntry([{ key: "casos_de_uso", label: "Casos de uso" }], "casos_fase_2", { hidden: true });
    expect(hiddenKeysFrom(oculta).has("casos_fase_2")).toBe(true);
    const otraVez = patchSectionEntry(oculta, "casos_fase_2", { hidden: false });
    expect(hiddenKeysFrom(otraVez).has("casos_fase_2")).toBe(false);
  });
});
