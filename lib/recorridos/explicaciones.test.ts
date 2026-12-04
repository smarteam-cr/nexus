/**
 * lib/recorridos/explicaciones.test.ts — lo que explica la IA en «Recorrer el diseño» (Elías, 4 dic): el armado del pedido
 * (una sola llamada con el propósito y el contenido vigente de cada sección, sin las marcas internas), la lectura de la
 * respuesta (solo lo pedido, limpio y con tope) y la caché por la huella del contenido (se rehace solo lo que cambió).
 * Puro. La ruta con la base y la IA simulada: lib/artefactos/recorrido.int.test.ts.
 */
import { describe, expect, it } from "vitest";
import { DISENO_INTEGRACION_DEF_BY_KEY } from "@/components/landing/configs/diseno-integracion.defs";
import { CLAVE_DE_LO_QUE_FALTA } from "@/lib/landing/lo-que-falta";
import caso from "@/lib/diseno-integracion/__fixtures__/cemaco.json";
import {
  CLAVE_DEL_RECORRIDO,
  conExplicaciones,
  contenidoParaExplicar,
  explicacionesGuardadas,
  huellaDeLaSeccion,
  jsonCanonico,
  LARGO_DE_LA_EXPLICACION,
  leerExplicaciones,
  pedidoDelRecorrido,
  porExplicar,
  REGLAS_DEL_RECORRIDO,
  TOPE_DEL_CONTENIDO,
  textoDeLaExplicacion,
  vigentes,
  type SeccionParaExplicar,
} from "./explicaciones";

const seccion = (key: string, data: unknown, titulo?: string): SeccionParaExplicar => {
  const d = DISENO_INTEGRACION_DEF_BY_KEY[key];
  return { key, titulo: titulo ?? d.label, proposito: d.tip ?? "", guia: d.brief ?? "", data };
};

describe("el pedido a la IA", () => {
  const tramas = seccion("tramas", caso.tramas);
  const vacia = seccion("fechas", { columnas: [{ titulo: "Fecha" }], filas: [], [CLAVE_DE_LO_QUE_FALTA]: "Nadie dio la fecha: pregúntasela a Ventas" });
  const pedido = pedidoDelRecorrido({ documento: "Diseño de la integración", cliente: "Cemaco · Costa Rica", secciones: [tramas, vacia] });

  it("va todo en UN mensaje: el documento, el cliente y cada sección con su key, su título, para qué sirve y su contenido", () => {
    expect(pedido).toContain("Documento: Diseño de la integración");
    expect(pedido).toContain("Cliente: Cemaco · Costa Rica");
    expect(pedido).toContain("Secciones a explicar (2):");
    expect(pedido).toContain("### key: tramas\nTítulo: Las tramas\nPara qué sirve: Cada trama con su operación");
    expect(pedido).toContain("Cómo se escribe (guía; sus ejemplos son de otros clientes): LAS TRAMAS");
    expect(pedido).toContain('"id":"T1"');
  });

  it("lo que le falta va aparte, y la marca interna no viaja en el contenido", () => {
    expect(pedido).toContain("Lo que le falta: Nadie definió qué pasa cuando falla");
    expect(pedido).toContain("Lo que le falta: Nadie dio la fecha: pregúntasela a Ventas");
    expect(contenidoParaExplicar(caso.tramas)).not.toContain("__falta");
  });

  it("una sección vacía se dice vacía (las columnas sembradas no son contenido)", () => {
    expect(contenidoParaExplicar({ columnas: [{ titulo: "" }], filas: [], intro: " " })).toBe("(vacía)");
    expect(pedido).toContain("### key: fechas\nTítulo: Las fechas");
    expect(contenidoParaExplicar(null)).toBe("(vacía)");
  });

  it("el contenido y la guía van recortados: un documento enorme no hace un pedido enorme", () => {
    const larga = { intro: "x".repeat(TOPE_DEL_CONTENIDO * 3) };
    expect(contenidoParaExplicar(larga).length).toBe(TOPE_DEL_CONTENIDO);
    const p = pedidoDelRecorrido({ documento: "D", cliente: "C", secciones: [{ ...seccion("tramas", larga), guia: "g".repeat(5000) }] });
    expect(p.length).toBeLessThan(TOPE_DEL_CONTENIDO + 1500);
  });

  it("⛔ las reglas: 2 a 4 frases, solo lo que dice la sección y lo que le falta, sin inventar ni contradecir, y JSON", () => {
    expect(REGLAS_DEL_RECORRIDO).toContain("2 a 4 frases cortas y simples");
    expect(REGLAS_DEL_RECORRIDO).toContain("Explica SOLO lo que la sección dice y lo que le falta");
    expect(REGLAS_DEL_RECORRIDO).toContain("nunca la contradigas");
    expect(REGLAS_DEL_RECORRIDO).toContain("sus ejemplos son de otros clientes");
    expect(REGLAS_DEL_RECORRIDO).toContain('{"explicaciones":[{"key":"<la key>","texto":"<la explicación>"}]}');
  });
});

describe("la respuesta de la IA", () => {
  it("se queda con lo pedido, limpio: sin markdown ni viñetas, sin repetidos, y descarta lo vacío", () => {
    const r = leerExplicaciones(
      {
        explicaciones: [
          { key: "tramas", texto: "**Estas son** las cinco tramas:\n- cada una mueve datos del ERP a HubSpot. Falta definir qué pasa si fallan." },
          { key: "tramas", texto: "Otra para la misma, que no cuenta porque ya hay una." },
          { key: "otra", texto: "Una sección que no se pidió no entra nunca." },
          { key: "fechas", texto: "  " },
          { key: "portada" },
          "basura",
        ],
      },
      ["tramas", "fechas", "portada"],
    );
    expect(r).toEqual({ tramas: "Estas son las cinco tramas: cada una mueve datos del ERP a HubSpot. Falta definir qué pasa si fallan." });
    expect(leerExplicaciones({}, ["tramas"])).toEqual({});
    expect(leerExplicaciones(null, ["tramas"])).toEqual({});
  });

  it("una explicación larga se corta en la última frase entera que cabe", () => {
    const larga = `${"Una frase que explica algo de la sección. ".repeat(30)}`;
    const t = textoDeLaExplicacion(larga)!;
    expect(t.length).toBeLessThanOrEqual(LARGO_DE_LA_EXPLICACION);
    expect(t.endsWith(".")).toBe(true);
    expect(textoDeLaExplicacion("corta")).toBeNull();
  });
});

describe("la caché por la huella del contenido", () => {
  const s1 = seccion("tramas", caso.tramas);
  const s2 = seccion("modelo_de_objetos", caso.modelo_de_objetos);
  const conHuella = (s: SeccionParaExplicar) => ({ key: s.key, huella: huellaDeLaSeccion(s) });

  it("la huella no depende del orden de las claves, y cambia con el contenido, el título o lo que le falta", () => {
    const h = huellaDeLaSeccion(s1);
    const reordenado = JSON.parse(jsonCanonico(caso.tramas)) as unknown;
    expect(huellaDeLaSeccion({ titulo: s1.titulo, data: reordenado })).toBe(h);
    expect(huellaDeLaSeccion({ titulo: s1.titulo, data: { intro: "b", tramas: [] } })).not.toBe(huellaDeLaSeccion({ titulo: s1.titulo, data: { tramas: [], intro: "a" } }));
    expect(huellaDeLaSeccion({ titulo: "Las tramas de Cemaco", data: caso.tramas })).not.toBe(h);
    expect(huellaDeLaSeccion({ titulo: s1.titulo, data: { ...caso.tramas, [CLAVE_DE_LO_QUE_FALTA]: "otra cosa" } })).not.toBe(h);
    expect(jsonCanonico({ b: 1, a: [{ d: 2, c: undefined }] })).toBe('{"a":[{"d":2}],"b":1}');
  });

  it("sin caché se explica todo; con la caché al día, nada; si una sección cambia, solo esa", () => {
    const secciones = [conHuella(s1), conHuella(s2)];
    expect(porExplicar(secciones, {})).toEqual(["tramas", "modelo_de_objetos"]);

    const en = "2026-12-04T10:00:00.000Z";
    const json = conExplicaciones(
      [{ key: "tramas", label: "Las tramas", hidden: false }, { key: "__comentarios", label: "__comentarios", comentarios: [] }],
      { tramas: { huella: secciones[0].huella, texto: "Explica las tramas.", en }, modelo_de_objetos: { huella: secciones[1].huella, texto: "Explica el modelo.", en } },
      ["tramas", "modelo_de_objetos"],
    );
    // Toca solo su entry: las demás siguen igual.
    expect(json.filter((e) => e.key !== CLAVE_DEL_RECORRIDO)).toEqual([{ key: "tramas", label: "Las tramas", hidden: false }, { key: "__comentarios", label: "__comentarios", comentarios: [] }]);
    const guardadas = explicacionesGuardadas(json);
    expect(porExplicar(secciones, guardadas)).toEqual([]);
    expect(vigentes(secciones, guardadas)).toEqual({ tramas: "Explica las tramas.", modelo_de_objetos: "Explica el modelo." });

    // Alguien edita el modelo: solo el modelo se vuelve a explicar, y su explicación vieja ya no vale.
    const editado = conHuella(seccion("modelo_de_objetos", { ...caso.modelo_de_objetos, intro: "Otra intro." }));
    expect(porExplicar([secciones[0], editado], guardadas)).toEqual(["modelo_de_objetos"]);
    expect(vigentes([secciones[0], editado], guardadas)).toEqual({ tramas: "Explica las tramas." });
  });

  it("al guardar, suma lo nuevo y quita lo de secciones que ya no están; tolera basura", () => {
    const en = "2026-12-04T10:00:00.000Z";
    const antes = conExplicaciones([], { tramas: { huella: "a", texto: "Vieja de tramas.", en }, borrada: { huella: "b", texto: "De una sección que se borró.", en } }, ["tramas", "borrada"]);
    const despues = conExplicaciones(antes, { modelo_de_objetos: { huella: "c", texto: "Del modelo.", en } }, ["tramas", "modelo_de_objetos"]);
    expect(Object.keys(explicacionesGuardadas(despues)).sort()).toEqual(["modelo_de_objetos", "tramas"]);
    expect(despues.filter((e) => e.key === CLAVE_DEL_RECORRIDO)).toHaveLength(1);
    expect(explicacionesGuardadas([{ key: CLAVE_DEL_RECORRIDO, explicaciones: { x: { huella: 1 }, y: "z", w: { huella: "h", texto: "" } } }])).toEqual({});
    expect(explicacionesGuardadas("basura")).toEqual({});
  });
});
