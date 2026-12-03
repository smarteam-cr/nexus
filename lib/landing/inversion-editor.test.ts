/**
 * lib/landing/inversion-editor.test.ts — «que desde la interfaz funcione excelente» (Elías, 2026-12-02).
 *
 * Correr: `npx vitest run lib/landing/inversion-editor.test.ts --project unit`.
 *
 * Tres promesas:
 *   1. Cada opción del editor es un valor que `inversion.ts` / `iva.ts` sabe leer (un selector que escribe algo que
 *      la lectura ignora es un control mudo).
 *   2. El INVENTARIO es verdad: cada campo que decide lo que se pinta se escribe desde el componente que dice.
 *   3. Mover una línea entre servicios y licencias no le cambia el cobro.
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { RAIZ } from "@/lib/ui/scan-source";
import { cadenciaDe, gruposDeInversion, sinCostoDe, type InversionData } from "./inversion";
import { modoIvaDe } from "./iva";
import {
  CON_PRECIO,
  codigoDeMoneda,
  INVENTARIO,
  moverLinea,
  NO_SE_EDITAN,
  OPCIONES_DE_CADENCIA,
  OPCIONES_DE_COSTO,
  OPCIONES_DE_IVA,
  opcionesDeHub,
  opcionesDeMoneda,
  OTRA_MONEDA,
  SIN_HUB,
  SIN_MONEDA,
  valorDeHub,
} from "./inversion-editor";

const leer = (f: string) => fs.readFileSync(path.join(RAIZ, "components", "landing", f), "utf8");

describe("1 · cada opción es un valor que la lectura entiende", () => {
  it("la cadencia: lo que se elige es lo que `cadenciaDe` lee", () => {
    for (const o of OPCIONES_DE_CADENCIA) expect(cadenciaDe({ recurrencia: o.value })).toBe(o.value);
    expect(OPCIONES_DE_CADENCIA.map((o) => o.value)).toEqual(["unica", "mensual", "anual"]);
  });

  it("el costo: «con precio» borra la key; las otras dos las lee `sinCostoDe`", () => {
    for (const o of OPCIONES_DE_COSTO) {
      if (o.value === CON_PRECIO) continue;
      expect(sinCostoDe({ sinCosto: o.value })).toBe(o.value);
    }
    expect(OPCIONES_DE_COSTO.map((o) => o.value)).toContain(CON_PRECIO);
  });

  it("el IVA: los tres modos", () => {
    for (const o of OPCIONES_DE_IVA) expect(modoIvaDe({ iva: o.value === "sin" ? undefined : o.value })).toBe(o.value);
  });

  it("la moneda: una declarada que no es frecuente sigue en la lista, y se puede escribir otra", () => {
    const vals = opcionesDeMoneda("brl").map((o) => o.value);
    expect(vals[0]).toBe(SIN_MONEDA);
    expect(vals[1]).toBe("BRL");
    expect(vals).toContain("USD");
    expect(vals.at(-1)).toBe(OTRA_MONEDA);
    expect(new Set(vals).size).toBe(vals.length);
    expect(opcionesDeMoneda("USD").filter((o) => o.value === "USD")).toHaveLength(1);
    expect(codigoDeMoneda(" brl ")).toBe("BRL");
    expect(codigoDeMoneda("reales")).toBeNull();
    expect(codigoDeMoneda("")).toBeNull();
  });

  it("el Hub: los seis Hubs y «Sin Hub»; una línea sin `hub` cae en «Sin Hub»", () => {
    const vals = opcionesDeHub().map((o) => o.value);
    expect(vals[0]).toBe(SIN_HUB);
    expect(vals).toContain("sales_hub");
    expect(valorDeHub({ concepto: "Licencia de Zoom" })).toBe(SIN_HUB);
    expect(valorDeHub({ hub: "sales_hub" })).toBe("sales_hub");
  });
});

describe("2 · el inventario es verdad", () => {
  const fuentes: Record<string, string> = {
    "sections-website.tsx": leer("sections-website.tsx"),
    "inversion-costo.tsx": leer("inversion-costo.tsx"),
  };

  it.each(INVENTARIO.map((c) => [c.campo, c] as const))("«%s» se escribe desde el editor", (campo, c) => {
    const src = fuentes[c.donde];
    // `{ ...l, campo: v }` en una línea, `set({ campo: v })` en la sección, `[campo]:` en el monto calculado.
    const escribe = new RegExp(`\\b${campo}\\s*:|\\[campo\\]|set\\(\\{\\s*${campo}\\b`).test(src);
    expect(escribe, `${campo}: el inventario dice que se cambia con «${c.control}» en ${c.donde}, y ahí no se escribe`).toBe(true);
  });

  it("ningún campo está a la vez en el inventario y en «no se editan»", () => {
    for (const c of INVENTARIO) expect(NO_SE_EDITAN[c.campo], c.campo).toBeUndefined();
  });

  it.each(["sections-website.tsx", "inversion-costo.tsx", "sections-forma-de-pago.tsx"])(
    "%s no usa `<select>` nativo: elige con el selector del motor",
    (f) => {
      expect(leer(f)).not.toMatch(/<select\b/);
    },
  );

  it("el selector del motor usa el panel y la mecánica de `<Selector>` (no una lista propia)", () => {
    const src = leer("selector-del-motor.tsx");
    expect(src).toContain("<PanelDeOpciones");
    expect(src).toContain("usePanelFlotante(");
    expect(src).not.toMatch(/coincideBusqueda|normalize\(/);
  });
});

describe("3 · mover una línea entre grupos", () => {
  it("una implementación pasada a licencias sigue siendo cobro único (no hereda el «mensual» de licencias)", () => {
    const d: InversionData = { moneda: "USD", lineas: [{ concepto: "Implementación", monto: "$10,000" }], licencias: [] };
    const movida = moverLinea(d, "lineas", 0);
    expect(movida.lineas).toEqual([]);
    expect(movida.licencias).toHaveLength(1);
    expect(cadenciaDe(movida.licencias![0])).toBe("unica");
    const antes = gruposDeInversion(d);
    const despues = gruposDeInversion(movida);
    expect(despues.licencias.total).toEqual(antes.servicios.total);
    expect(despues.hayRecurrentes).toBe(false);
  });

  it("una licencia pasada a servicios sigue siendo mensual", () => {
    const d: InversionData = { moneda: "USD", lineas: [], licencias: [{ concepto: "Sales Hub", monto: "$100", hub: "sales_hub" }] };
    const movida = moverLinea(d, "licencias", 0);
    expect(cadenciaDe(movida.lineas![0])).toBe("mensual");
    expect(movida.lineas![0].hub).toBe("sales_hub");
    expect(gruposDeInversion(movida).recurrente).toEqual({ min: 100, max: 100 });
  });

  it("⛔ la línea de un caso de la preventa NO se mueve: «Enviar a la propuesta» la volvería a crear y se cobraría dos veces", () => {
    const d: InversionData = { moneda: "USD", lineas: [{ concepto: "Caso", monto: "$5,000", caso: "c1" }], licencias: [] };
    expect(moverLinea(d, "lineas", 0)).toBe(d);
    expect(leer("sections-website.tsx")).toContain("onMover && sePuedeMover(l)");
  });

  it("un índice que no existe no toca nada", () => {
    const d = { lineas: [{ concepto: "A" }] };
    expect(moverLinea(d, "lineas", 5)).toBe(d);
  });
});
