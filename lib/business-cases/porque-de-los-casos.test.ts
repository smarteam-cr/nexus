/**
 * lib/business-cases/porque-de-los-casos.test.ts — el «Por qué» de cada caso, para el cliente (2026-12-02).
 */
import { describe, expect, it } from "vitest";
import type Anthropic from "@anthropic-ai/sdk";
import { leerElPorQue, NOMBRE_DE_LA_HERRAMIENTA_DEL_PORQUE, pedidoDelPorQue, sinCifrasAjenas, type ContextoDelPorQue } from "./porque-de-los-casos";

const ctx: ContextoDelPorQue = {
  empresa: "Líneas Hospitalarias",
  lang: "es",
  casos: [
    {
      casoId: "cat-ventas",
      titulo: "Estandarizar el proceso comercial",
      detalle: "Tu equipo vende con un mismo proceso.",
      hacemos: ["Mapeamos tu proceso", "Documentamos el Context Home"],
      logras: ["Ves el pipeline sin preguntar"],
      razon: "El equipo nuevo de 10 personas arranca sin proceso.",
      despuesDe: "",
      conexiones: [],
    },
  ],
};

const respuesta = (casos: unknown[]): Pick<Anthropic.Messages.Message, "content"> => ({
  content: [{ type: "tool_use", id: "t", name: NOMBRE_DE_LA_HERRAMIENTA_DEL_PORQUE, input: { casos } } as Anthropic.Messages.ToolUseBlock],
});

describe("pedidoDelPorQue", () => {
  it("una sola herramienta forzada, con los ids de los casos, en tuteo y sin precios", () => {
    const p = pedidoDelPorQue(ctx);
    expect(p.tool_choice).toEqual({ type: "tool", name: NOMBRE_DE_LA_HERRAMIENTA_DEL_PORQUE });
    expect(JSON.stringify(p.tools)).toContain("cat-ventas");
    expect(p.system).toMatch(/TÚ/);
    expect(p.system).toMatch(/Sin precios/);
    expect(p.system).toMatch(/Context Home/); // le explica la jerga que no debe usar
  });
});

describe("leerElPorQue", () => {
  it("toma lo que escribió para el caso, y los «Qué hacemos» si vienen uno por uno", () => {
    const r = leerElPorQue(
      respuesta([
        {
          casoId: "cat-ventas",
          porQue: "Tu equipo de 10 personas arranca con un proceso claro.",
          porQueAqui: "Es la base de todo lo demás.",
          hacemos: ["Mapeamos cómo vendes hoy", "Escribimos la guía con tu cliente ideal y tu forma de vender"],
        },
      ]),
      ctx,
    );
    expect(r["cat-ventas"]).toEqual({
      porQue: "Tu equipo de 10 personas arranca con un proceso claro.",
      porQueAqui: "Es la base de todo lo demás.",
      hacemos: ["Mapeamos cómo vendes hoy", "Escribimos la guía con tu cliente ideal y tu forma de vender"],
    });
  });

  it("descarta un caso que no pidió, «Qué hacemos» con más de 4 viñetas, dinero y cifras que no leyó", () => {
    const r = leerElPorQue(
      respuesta([
        { casoId: "cat-otro", porQue: "x", porQueAqui: "y", hacemos: [] },
        {
          casoId: "cat-ventas",
          porQue: "Pierdes 30% de los leads. Tu equipo de 10 personas arranca ordenado. Cuesta USD 5.000.",
          porQueAqui: "",
          hacemos: ["Uno", "Dos", "Tres", "Cuatro", "Cinco"],
        },
      ]),
      ctx,
    );
    expect(Object.keys(r)).toEqual(["cat-ventas"]);
    expect(r["cat-ventas"]).toEqual({ porQue: "Tu equipo de 10 personas arranca ordenado." });
  });

  it("sin la herramienta, nada", () => {
    expect(leerElPorQue({ content: [{ type: "text", text: "hola", citations: null } as Anthropic.Messages.TextBlock] }, ctx)).toEqual({});
  });
});

describe("sinCifrasAjenas", () => {
  it("deja las oraciones con cifras que leyó y quita las otras y las de dinero", () => {
    const conocidos = new Set(["10"]);
    expect(sinCifrasAjenas("Son 10 personas. Son 12 personas. Vale $300.", conocidos)).toBe("Son 10 personas.");
  });
});
