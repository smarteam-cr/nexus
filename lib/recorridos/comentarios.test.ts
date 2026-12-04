/**
 * Los comentarios por sección (lib/recorridos/comentarios.ts): viven en la entry `__comentarios` del Json del canvas, sin
 * tocar las demás entries; los aplicados quedan con su fecha y no vuelven a entrar.
 */
import { describe, expect, it } from "vitest";
import { parseSectionEntries } from "@/lib/business-cases/section-briefs";
import {
  CLAVE_DE_LOS_COMENTARIOS,
  comentariosDe,
  conAplicados,
  conComentario,
  instruccionDeLosComentarios,
  LARGO_DEL_COMENTARIO,
  pendientes,
  pendientesPorSeccion,
  sinComentario,
  TOPE_DE_COMENTARIOS,
} from "./comentarios";

const OTRAS = [
  { key: "__doc", label: "__doc", brief: "Sin precios." },
  { key: "__contexto", label: "__contexto", reuniones: ["s1"] },
];
const nuevo = (id: string, seccion: string, texto = `comentario ${id}`) => ({ id, seccion, texto, por: "Elías", en: "2026-12-04T10:00:00.000Z" });

describe("los comentarios en el Json del canvas", () => {
  it("se agregan en su entry sin tocar las demás, y la entry tiene la forma de toda entry", () => {
    const s1 = conComentario(OTRAS, nuevo("a", "que_cambia"));
    const s2 = conComentario(s1, nuevo("b", "tramas", "  falta   la trama\r\n\r\n\r\nde devoluciones "));
    expect(s2.filter((e) => e.key !== CLAVE_DE_LOS_COMENTARIOS)).toEqual(OTRAS);
    expect(parseSectionEntries(s2).map((e) => e.key)).toContain(CLAVE_DE_LOS_COMENTARIOS);
    expect(comentariosDe(s2)).toEqual([
      { ...nuevo("a", "que_cambia"), aplicadoEn: null },
      { ...nuevo("b", "tramas"), texto: "falta la trama\n\nde devoluciones", aplicadoEn: null },
    ]);
  });

  it("tolera basura: sin entry, entry rota o comentarios sin forma", () => {
    expect(comentariosDe(null)).toEqual([]);
    expect(comentariosDe([{ key: CLAVE_DE_LOS_COMENTARIOS, comentarios: "x" }])).toEqual([]);
    expect(comentariosDe([{ key: CLAVE_DE_LOS_COMENTARIOS, comentarios: [null, { id: "a" }, { id: "b", seccion: "x", texto: " " }, nuevo("c", "x")] }])).toEqual([
      { ...nuevo("c", "x"), aplicadoEn: null },
    ]);
  });

  it("se borran uno a uno", () => {
    const s = conComentario(conComentario(OTRAS, nuevo("a", "x")), nuevo("b", "y"));
    expect(comentariosDe(sinComentario(s, "a")).map((c) => c.id)).toEqual(["b"]);
  });

  it("aplicar marca la fecha (no borra), y los aplicados no vuelven a estar pendientes", () => {
    let s = conComentario(conComentario(conComentario(OTRAS, nuevo("a", "x")), nuevo("b", "y")), nuevo("c", "x"));
    s = conAplicados(s, ["a", "c"], "2026-12-04T12:00:00.000Z");
    const todos = comentariosDe(s);
    expect(todos.map((c) => [c.id, c.aplicadoEn])).toEqual([
      ["a", "2026-12-04T12:00:00.000Z"],
      ["b", null],
      ["c", "2026-12-04T12:00:00.000Z"],
    ]);
    expect(pendientes(todos).map((c) => c.id)).toEqual(["b"]);
    // Aplicar otra vez no le cambia la fecha a uno ya aplicado.
    expect(comentariosDe(conAplicados(s, ["a"], "2027-01-01T00:00:00.000Z"))[0].aplicadoEn).toBe("2026-12-04T12:00:00.000Z");
  });

  it("los pendientes por sección, en el orden en que se comentó cada una", () => {
    const s = [nuevo("a", "tramas"), nuevo("b", "que_cambia"), nuevo("c", "tramas")].reduce<unknown>((acc, c) => conComentario(acc, c), []);
    const m = pendientesPorSeccion(comentariosDe(s));
    expect([...m.keys()]).toEqual(["tramas", "que_cambia"]);
    expect(m.get("tramas")?.map((c) => c.id)).toEqual(["a", "c"]);
  });

  it("el texto tiene tope, y pasado el tope de comentarios salen los aplicados más viejos, nunca los pendientes", () => {
    const largo = comentariosDe(conComentario([], nuevo("a", "x", "y".repeat(LARGO_DEL_COMENTARIO + 50))))[0].texto;
    expect(largo.length).toBe(LARGO_DEL_COMENTARIO);
    expect(largo.endsWith("…")).toBe(true);

    let s: unknown = [];
    for (let i = 0; i < TOPE_DE_COMENTARIOS; i++) s = conComentario(s, nuevo(`v${i}`, "x"));
    s = conAplicados(s, ["v0", "v1"], "2026-12-04T12:00:00.000Z");
    s = conComentario(s, nuevo("nuevo", "x"));
    const ids = comentariosDe(s).map((c) => c.id);
    expect(ids.length).toBe(TOPE_DE_COMENTARIOS);
    expect(ids).not.toContain("v0");
    expect(ids).toContain("v1");
    expect(ids).toContain("nuevo");
  });

  it("la instrucción para la IA: un comentario por línea, con quién lo dijo", () => {
    expect(instruccionDeLosComentarios([{ texto: "El ERP no manda\nen las facturas", por: "Alejandro" }, { texto: "Falta la T3", por: "" }])).toBe(
      "- El ERP no manda en las facturas (Alejandro)\n- Falta la T3",
    );
  });
});
