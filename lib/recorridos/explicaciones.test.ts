/**
 * lib/recorridos/explicaciones.test.ts — lo que explica la IA en «Recorrer el diseño» (Elías, 4 dic): el armado del pedido
 * (una sola llamada con el propósito y el contenido vigente de cada sección, sin las marcas internas), la lectura de la
 * respuesta (solo lo pedido, limpio y con tope) y la caché por la huella del contenido (se rehace solo lo que cambió).
 * Puro. La ruta con la base y la IA simulada: lib/artefactos/recorrido.int.test.ts.
 */
import { describe, expect, it } from "vitest";
import { DISENO_INTEGRACION_DEF_BY_KEY } from "@/components/landing/configs/diseno-integracion.defs";
import { CLAVE_DE_LO_QUE_FALTA } from "@/lib/landing/lo-que-falta";
import { tramasDe } from "@/lib/diseno-integracion/secciones";
import { leerCasoDeCemaco } from "@/lib/diseno-integracion/__fixtures__/cemaco";
import {
  CLAVE_DEL_RECORRIDO,
  conExplicaciones,
  contenidoParaExplicar,
  explicacionesGuardadas,
  huellaDeLaSeccion,
  jsonCanonico,
  LARGO_DE_LA_EXPLICACION,
  leerExplicaciones,
  leerRespuestaDelRecorrido,
  pedidoDelRecorrido,
  porExplicar,
  REGLAS_DEL_RECORRIDO,
  seccionDeLaFila,
  sinNombresDeCampo,
  TOPE_DEL_CONTENIDO,
  textoDeLaExplicacion,
  vigentes,
  type SeccionParaExplicar,
} from "./explicaciones";

const caso = leerCasoDeCemaco();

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
  });

  it("⛔ las CINCO tramas de Cemaco llegan nombradas, cada una con su estado, operación, dirección y si falla (no un tercio del JSON)", () => {
    /* La edición que la pone en rojo: volver a mandar el JSON crudo cortado a un tope (llegaban T1 y T2, sin aviso). */
    for (const t of tramasDe(caso.tramas).tramas) {
      expect(pedido).toContain(`- ${t.id}: ${t.nombre} · estado: ${t.estado} · operación: ${t.operacion} · dirección: ${t.direccion}`);
    }
    expect(pedido).toContain("tramas (5):");
    expect(pedido).toContain("T5: Una nota de crédito actualiza el monto del negocio o lo mueve a Perdido");
    expect(pedido).toContain("si falla: ⚠️ Por definir");
    // Sin los mensajes de ejemplo ni el mapeo campo por campo: no son lo que hay que explicar.
    expect(pedido).not.toContain("id_cliente");
    expect(pedido).not.toContain("transformacion");
    expect(pedido).not.toContain("recortado");
  });

  it("el modelo y la historia de Cemaco van resumidos y enteros: cada objeto con su llave y el central, cada paso y cada camino", () => {
    const modelo = contenidoParaExplicar(caso.modelo_de_objetos);
    expect(modelo).toContain("objetos (5):");
    expect(modelo).toContain("- Negocio · tipo: estándar · llave: Número de transacción (único)");
    expect(modelo).toMatch(/- Negocio · .*· central: sí/);
    expect(modelo).toContain("asociaciones (5):");
    expect(modelo).toContain("- Factura contiene Producto · cardinalidad: 1 a N");
    const historia = contenidoParaExplicar(caso.la_historia);
    expect(historia).toContain("persona: Ana");
    expect(historia).toContain("pasos (7):");
    expect(historia).toContain("- paso: 7 · etapa: La siguiente compra · sistema: Ana · Marketing le escribe a Ana con contexto");
    expect(historia).toContain("caminos (7):");
    expect(historia).toContain("- 7 → 1 · próxima visita impulsada por campaña");
  });

  it("una tabla va con sus columnas y una fila por renglón, cada celda recortada", () => {
    const t = contenidoParaExplicar({ intro: "Las etapas.", columnas: [{ titulo: "Etapa" }, { titulo: "Quién la mueve" }], filas: [{ celdas: ["Ganado", "x".repeat(400)] }, { celdas: ["Perdido", "HubSpot"] }] });
    expect(t).toContain("intro: Las etapas.\ncolumnas: Etapa | Quién la mueve\nfilas (2):\n- Ganado | xxx");
    expect(t).toContain("- Perdido | HubSpot");
    expect(t).not.toContain("x".repeat(200));
    // Las columnas sembradas sin filas: se dice que no tiene filas.
    expect(contenidoParaExplicar({ columnas: [{ titulo: "Fecha" }], filas: [] })).toBe("columnas: Fecha\nfilas (0)");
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

  it("el contenido y la guía van recortados, y el corte SE AVISA: un documento enorme no hace un pedido enorme", () => {
    const larga = { otra: "x".repeat(TOPE_DEL_CONTENIDO * 3) };
    const c = contenidoParaExplicar(larga);
    expect(c.length).toBe(TOPE_DEL_CONTENIDO);
    expect(c.endsWith("(recortado: la sección sigue)")).toBe(true);
    const p = pedidoDelRecorrido({ documento: "D", cliente: "C", secciones: [{ ...seccion("tramas", larga), guia: "g".repeat(5000) }] });
    expect(p.length).toBeLessThan(TOPE_DEL_CONTENIDO + 1500);
  });

  it("⛔ si las tramas no caben, se cortan por tramas ENTERAS y se dice cuántas hay en total", () => {
    const una = (caso.tramas.tramas as Record<string, unknown>[])[0];
    const muchas = { intro: "Muchas.", tramas: Array.from({ length: 40 }, (_, i) => ({ ...una, id: `T${i + 1}` })) };
    const c = contenidoParaExplicar(muchas);
    expect(c.length).toBeLessThanOrEqual(TOPE_DEL_CONTENIDO);
    expect(c).toContain("tramas (40):");
    const van = c.split("\n").filter((l) => l.startsWith("- T")).length;
    expect(van).toBeGreaterThan(3);
    expect(van).toBeLessThan(40);
    expect(c).toContain(`de las 40 tramas van solo las primeras ${van}: la sección tiene 40 en total.`);
    // Ninguna va a medias: cada renglón termina con lo último de su trama.
    for (const l of c.split("\n").filter((x) => x.startsWith("- T"))) expect(l).toMatch(/datos que mapea: 6$/);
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
  const completa = JSON.stringify({
    explicaciones: [
      { key: "tramas", texto: "Las cinco tramas llevan los datos del ERP a HubSpot; falta definir qué pasa si fallan." },
      { key: "modelo_de_objetos", texto: "El negocio es el centro del modelo, con su llave única por transacción." },
      { key: "la_historia", texto: "La historia sigue una compra de Ana desde la tienda hasta HubSpot." },
    ],
  });

  it("entera, con texto o cerco alrededor: se lee tal cual", () => {
    expect(leerRespuestaDelRecorrido(`Aquí va:\n\`\`\`json\n${completa}\n\`\`\``)).toEqual({ respuesta: JSON.parse(completa), cortada: false });
    expect(leerRespuestaDelRecorrido("sin json")).toEqual({ respuesta: {}, cortada: false });
  });

  it("⛔ cortada a media entrada: se quedan las que llegaron ENTERAS y la de a medias se descarta (nunca media explicación)", () => {
    /* La edición que la pone en rojo: volver a `parseObject`, que con el cierre perdido devuelve {} y se pierde todo. */
    const corte = completa.indexOf("La historia sigue") + 12;
    const r = leerRespuestaDelRecorrido(completa.slice(0, corte));
    expect(r.cortada).toBe(true);
    expect(leerExplicaciones(r.respuesta, ["tramas", "modelo_de_objetos", "la_historia"])).toEqual({
      tramas: "Las cinco tramas llevan los datos del ERP a HubSpot; falta definir qué pasa si fallan.",
      modelo_de_objetos: "El negocio es el centro del modelo, con su llave única por transacción.",
    });
    // Con un «}» dentro del texto cortado, igual se corta en la última entrada cerrada.
    const conLlave = JSON.stringify({ explicaciones: [{ key: "tramas", texto: "Una explicación que sí llegó entera, completa." }, { key: "otra", texto: "Con una llave } a medias y" }] });
    const r2 = leerRespuestaDelRecorrido(conLlave.slice(0, conLlave.length - 8));
    expect(leerExplicaciones(r2.respuesta, ["tramas", "otra"])).toEqual({ tramas: "Una explicación que sí llegó entera, completa." });
    // Cortada antes de cerrar la primera: nada.
    expect(leerRespuestaDelRecorrido(completa.slice(0, 40))).toEqual({ respuesta: {}, cortada: true });
  });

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

  it("la pantalla y el servidor sacan la MISMA huella de la misma fila: el título que manda y la data del bloque CARD", () => {
    /* La edición que la pone en rojo: que la pantalla o el servidor armen el título o la data por su cuenta (todas las
       secciones quedarían «desfasadas» y el recorrido sin la IA). */
    const fila = { titleOverride: null, label: "tramas", labelDeLaDefinicion: "Las tramas", blocks: [{ blockType: "TEXT", order: 0, data: { otra: 1 } }, { blockType: "CARD", order: 1, data: caso.tramas }] };
    expect(seccionDeLaFila(fila)).toEqual({ titulo: "Las tramas", data: caso.tramas });
    // El servidor pide solo el CARD (sin `blockType`): misma huella.
    expect(huellaDeLaSeccion(seccionDeLaFila({ ...fila, blocks: [{ order: 1, data: caso.tramas }] }))).toBe(huellaDeLaSeccion(seccionDeLaFila(fila)));
    expect(huellaDeLaSeccion(seccionDeLaFila(fila))).toBe(huellaDeLaSeccion(s1));
    expect(seccionDeLaFila({ ...fila, titleOverride: "  Las tramas de Cemaco " }).titulo).toBe("Las tramas de Cemaco");
    expect(seccionDeLaFila({ titleOverride: null, label: "Mi sección", blocks: [] })).toEqual({ titulo: "Mi sección", data: null });
  });

  it("al guardar, suma lo nuevo y quita SOLO lo de secciones que ya no existen (una oculta sigue existiendo); tolera basura", () => {
    const en = "2026-12-04T10:00:00.000Z";
    const antes = conExplicaciones([], { tramas: { huella: "a", texto: "Vieja de tramas.", en }, borrada: { huella: "b", texto: "De una sección que se borró.", en } }, ["tramas", "borrada"]);
    const despues = conExplicaciones(antes, { modelo_de_objetos: { huella: "c", texto: "Del modelo.", en } }, ["tramas", "modelo_de_objetos"]);
    expect(Object.keys(explicacionesGuardadas(despues)).sort()).toEqual(["modelo_de_objetos", "tramas"]);
    expect(despues.filter((e) => e.key === CLAVE_DEL_RECORRIDO)).toHaveLength(1);
    expect(explicacionesGuardadas([{ key: CLAVE_DEL_RECORRIDO, explicaciones: { x: { huella: 1 }, y: "z", w: { huella: "h", texto: "" } } }])).toEqual({});
    expect(explicacionesGuardadas("basura")).toEqual({});
  });
});

describe("sin nombres internos de campos (4 dic: se colaban «el subhead», «el hallazgo»)", () => {
  it("el pedido habla de lo que se ve, no de los campos", () => {
    const portada = seccion("portada", { headline: "Un negocio por compra", subhead: "Las ventas llegan a HubSpot", tags: ["HubSpot", "ERP"] });
    const p = pedidoDelRecorrido({ documento: "D", cliente: "C", secciones: [portada] }).replace(REGLAS_DEL_RECORRIDO, "");
    expect(p).not.toMatch(/headline|subhead|hallazgo|\btags\b|\bchips\b|eyebrow/i);
  });

  it("cambia cada nombre por lo que se ve, sin tocar otras palabras", () => {
    expect(sinNombresDeCampo("El `headline` y el subhead, con sus chips; el hallazgo en una frase.")).toBe(
      "El el título y el la frase de abajo del título, con sus las etiquetas; la frase principal en una frase.",
    );
    expect(sinNombresDeCampo("Factura electrónica")).toBe("Factura electrónica");
  });

  it("la regla lo dice", () => {
    expect(REGLAS_DEL_RECORRIDO).toMatch(/Nunca uses nombres internos de campos/);
  });
});
