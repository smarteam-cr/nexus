/**
 * «Recorrer el diseño» (4 dic): la explicación DE RESPALDO de cada tipo de sección (la que se ve mientras llega la de la IA,
 * o si no llega), armada desde lo que dice hoy (con el ejemplo de Almacenes Ceiba, lib/diseno-integracion/ejemplo.ts, y el
 * caso real de Cemaco), y el orden de los pasos por pestaña. Explica en palabras normales: nunca pega el texto de la
 * sección. Puro: sin base ni pantalla.
 */
import { describe, expect, it } from "vitest";
import { DISENO_INTEGRACION_DEF_BY_KEY, DISENO_INTEGRACION_SECTION_DEFS } from "@/components/landing/configs/diseno-integracion.defs";
import { CLAVE_DE_LO_QUE_FALTA } from "@/lib/landing/lo-que-falta";
import { explicarSeccion, pasosDelDocumento, type DefDelPaso } from "@/lib/recorridos/del-documento";
import { EXPLICADORES_DEL_DISENO, explicarHistoria, explicarModelo, explicarTramas } from "./recorrido";
import { HISTORIA_DE_EJEMPLO, MODELO_DE_EJEMPLO, SECUENCIA_DE_EJEMPLO } from "./ejemplo";
import { leerCasoDeCemaco } from "./__fixtures__/cemaco";
import { historiaVacia, modeloVacio, tramasVacias } from "./secciones";

const caso = leerCasoDeCemaco();

const def = (key: string): DefDelPaso => {
  const d = DISENO_INTEGRACION_DEF_BY_KEY[key];
  return { key, label: d.label, sectionType: d.sectionType ?? "", vista: d.vista, ctxDriven: d.ctxDriven, vacia: d.vacia as DefDelPaso["vacia"], tip: d.tip };
};
/** Sin el propósito (el `tip`): solo lo que la sección trae hoy. */
const sinTip = (key: string): DefDelPaso => ({ ...def(key), tip: undefined });
const explicar = (key: string, data: unknown) => explicarSeccion(sinTip(key), data, EXPLICADORES_DEL_DISENO);

const TRAMAS = {
  intro: "",
  tramas: [
    {
      id: "T1",
      nombre: "La venta cerrada crea el negocio",
      estado: "roto",
      operacion: "upsert por id_venta",
      direccion: "POS → HubSpot",
      disparador: "al cerrar la venta",
      si_falla: "⚠️ Por definir",
      participantes: SECUENCIA_DE_EJEMPLO.participantes.join(", "),
      mensajes: SECUENCIA_DE_EJEMPLO.mensajes,
      datos: [],
      reglas: "",
      ejemplo: "",
    },
    { id: "T2", nombre: "La factura se asocia al negocio", estado: "por validar", si_falla: "Reintenta 3 veces y avisa a TI", mensajes: [], datos: [] },
    { id: "T3", nombre: "La devolución resta del monto", estado: "listo", si_falla: "Avisa a TI", mensajes: [], datos: [] },
  ],
};

describe("la explicación de cada sección del diseño", () => {
  it("la historia: cuántos pasos, en cuántas etapas, con quién, por qué sistemas y qué camino está roto", () => {
    const t = explicarHistoria(HISTORIA_DE_EJEMPLO);
    expect(t).toBe(
      "Cuenta 7 pasos en 3 etapas, con Ana como persona de ejemplo. Pasa por POS de las tiendas, ERP y HubSpot. El camino de POS de las tiendas a HubSpot está roto.",
    );
  });

  it("⛔ nombra roto y a medias con la regla del diagrama: «No funciona» es roto y «Parcial» es a medias", () => {
    const caminos = HISTORIA_DE_EJEMPLO.caminos.map((c) => (c.de === "2" && c.a === "4" ? { ...c, estado: "No funciona" } : c.de === "3" && c.a === "4" ? { ...c, estado: "Parcial" } : c));
    const t = explicarHistoria({ ...HISTORIA_DE_EJEMPLO, caminos });
    expect(t).toContain("El camino de POS de las tiendas a HubSpot está roto.");
    expect(t).toContain("Funciona a medias: de ERP a HubSpot.");
  });

  it("el modelo: cuántos objetos, cuál es el centro, los personalizados y las primeras asociaciones", () => {
    expect(explicarModelo(MODELO_DE_EJEMPLO)).toBe(
      "Tiene 6 objetos y el centro es Negocio. Uno es personalizado: Punto de venta. Los une con 6 asociaciones, como Contacto con Negocio (1 a N), Negocio con Factura (1 a 1..N) y 4 más. Falta confirmar la llave de Líneas de pedido.",
    );
  });

  it("las tramas: cuáles hay con su estado, cuántas rotas o por validar, y en cuáles nadie definió qué pasa si fallan", () => {
    expect(explicarTramas(TRAMAS)).toBe(
      "Tiene 3 tramas (T1, T2 y T3), cada una un intercambio entre sistemas. De ellas, 1 está rota y 1 está por validar. En T1 nadie definió qué pasa si falla.",
    );
  });

  it("una tabla: cuántas filas, de qué es cada una y qué dice de cada una", () => {
    const data = {
      intro: "",
      columnas: [{ titulo: "Tema" }, { titulo: "Hoy" }, { titulo: "Con la integración" }],
      filas: [
        { celdas: ["Las ventas", "No llegan", "Un negocio por compra"] },
        { celdas: ["La factura", "Por correo", "En el negocio"] },
        { celdas: ["La vista del cliente", "No existe", "Vista 360"] },
        { celdas: ["Los reportes", "En Excel", "En HubSpot"] },
        { celdas: ["", "", ""] },
      ],
      nota: "",
    };
    expect(explicar("que_cambia", data)).toEqual({
      explicacion: "Tiene 4 filas, una por tema: «Las ventas», «La factura», «La vista del cliente» y 1 más. Para cada una dice «Hoy» y «Con la integración».",
      vacia: false,
    });
  });

  it("una tabla cuya primera columna es una pregunta («Qué») no dice «una por qué»", () => {
    const data = { columnas: [{ titulo: "Qué" }, { titulo: "Para qué" }], filas: [{ celdas: ["Inventario en tiempo real", "Saber qué hay"] }] };
    expect(explicar("fase_2", data).explicacion).toBe("Tiene 1 fila: «Inventario en tiempo real». Para cada una dice «Para qué».");
  });

  it("la prosa: si abre con una cita y cuántos puntos, sin pegar el texto", () => {
    const data = {
      intro: "«Quiero ver cada compra como un negocio, con sus productos» — Marco Salas, Ventas, noviembre 2026. Lo demás es para después. Y otra frase que ya no entra.",
      items: [
        { title: "Entra", detail: "Las ventas de las 14 tiendas y la tienda en línea" },
        { title: "No entra", detail: "El inventario en tiempo real" },
      ],
    };
    expect(explicar("lo_que_se_compro", data).explicacion).toBe("Abre con una cita, con quién la dijo. Reúne 2 puntos, empezando por «Entra» y «No entra».");
    const repetidos = { ...data, items: [...data.items, { title: "Entra", detail: "La tienda en línea" }] };
    expect(explicar("lo_que_se_compro", repetidos).explicacion).toBe("Abre con una cita, con quién la dijo. Reúne 3 puntos: 2 de «Entra» y 1 de «No entra».");
  });

  it("la portada: si tiene la frase que resume el diseño y qué sistemas nombra (sin «Dice:» ni «Chips:»)", () => {
    const data = { titulo: "", headline: "Un negocio por compra, con sus productos y su factura", subhead: "Conecta el POS y el ERP con HubSpot.", tags: ["HubSpot", "POS", "ERP"] };
    expect(explicar("portada", data).explicacion).toBe(
      "Abre con la frase que resume el diseño y una línea de qué se conecta y para qué, y nombra HubSpot, POS y ERP. Revisa que esa frase sea la que el cliente reconocería como lo que compró.",
    );
  });

  it("vacía se dice vacía, y lo que le falta va al final (también con contenido a medias)", () => {
    expect(explicar("la_historia", { intro: "", persona: "Ana", pasos: [], caminos: [] })).toEqual({
      explicacion: "Todavía está vacía. Averigua qué va aquí antes de mostrar el documento.",
      vacia: true,
    });
    expect(explicar("fechas", { columnas: [], filas: [], [CLAVE_DE_LO_QUE_FALTA]: "Nadie dio la fecha comprometida: pregúntasela a Ventas" })).toEqual({
      explicacion: "Todavía está vacía. Antes de mostrarla, conviene resolver esto: Nadie dio la fecha comprometida: pregúntasela a Ventas.",
      vacia: true,
    });
    const aMedias = explicar("modelo_de_objetos", { ...MODELO_DE_EJEMPLO, intro: "", [CLAVE_DE_LO_QUE_FALTA]: "Falta la llave del contacto." });
    expect(aMedias.vacia).toBe(false);
    expect(aMedias.explicacion).toMatch(/^Tiene 6 objetos y el centro es Negocio\..* Antes de mostrarla, conviene resolver esto: Falta la llave del contacto\.$/);
  });

  it("abre con para qué sirve la sección (la primera frase de su tip)", () => {
    const t = explicarSeccion(def("que_cambia"), { columnas: [{ titulo: "Tema" }], filas: [{ celdas: ["Las ventas"] }] }).explicacion;
    expect(t).toBe("Tema por tema, cómo es hoy y cómo queda con la integración. Tiene 1 fila, una por tema: «Las ventas».");
  });

  it("un markdown viejo o una sección sin explicador propio: cuánto texto tiene, sin pegarlo", () => {
    expect(explicarSeccion({ sectionType: "otro" }, { __legacyMd: "## Título\n- **Uno.** Dos. Tres." }).explicacion).toBe(
      "Tiene texto escrito (unas 4 palabras): léelo en el documento y revisa que diga lo que se acordó.",
    );
  });

  it("⛔ con el caso real de Cemaco: ningún paso pega el texto de su sección ni dice «Dice:» o «Chips:»", () => {
    const secciones = [
      ["la_historia", caso.la_historia],
      ["modelo_de_objetos", caso.modelo_de_objetos],
      ["tramas", caso.tramas],
    ] as const;
    for (const [key, data] of secciones) {
      const t = explicarSeccion(def(key), data, EXPLICADORES_DEL_DISENO).explicacion;
      expect(t).not.toMatch(/Dice:|Chips:/);
      expect(t).not.toContain(data.intro);
      expect(t.length).toBeLessThan(600);
    }
    expect(explicarSeccion(def("tramas"), caso.tramas, EXPLICADORES_DEL_DISENO).explicacion).toContain(
      "Tiene 5 tramas (T1, T2, T3, T4 y T5), cada una un intercambio entre sistemas. De ellas, 5 en construcción. En T1, T2, T3, T4 y T5 nadie definió qué pasa si falla. Antes de mostrarla, conviene resolver esto: Nadie definió",
    );
  });

  it("la condición de vacía es la de la definición (la misma con que el motor no pinta la sección)", () => {
    expect(historiaVacia({ persona: "Ana", pasos: [] })).toBe(true);
    expect(modeloVacio({ objetos: [{ nombre: " " }] })).toBe(true);
    expect(tramasVacias({ tramas: [{ id: "T1", estado: "por validar" }] })).toBe(true);
  });
});

describe("los pasos del recorrido", () => {
  const defs = DISENO_INTEGRACION_SECTION_DEFS.map((d) => def(d.key));
  const conAlgo = (key: string) => ({ key, data: { __legacyMd: `Algo de ${key}.` } });

  it("van en el orden de las pestañas: la portada y el negocio primero, después quien integra; sin el cierre (lo pinta el contexto)", () => {
    // El orden vivo mezcla una de cada vista a propósito: el recorrido igual las agrupa por pestaña.
    const vivo = ["portada", "reglas_generales", "lo_que_se_compro", "modelo_de_objetos", "que_cambia", "cierre"];
    const pasos = pasosDelDocumento(
      vivo.map((k) => defs.find((d) => d.key === k)!),
      vivo.map(conAlgo),
    );
    expect(pasos.map((p) => [p.key, p.vista])).toEqual([
      ["portada", "negocio"],
      ["lo_que_se_compro", "negocio"],
      ["que_cambia", "negocio"],
      ["reglas_generales", "tecnica"],
      ["modelo_de_objetos", "tecnica"],
    ]);
  });

  it("se saltan las ocultas; el título es el que se le puso; un documento sin pestañas va en su orden", () => {
    const pasos = pasosDelDocumento(defs, [
      { key: "portada", data: {}, titleOverride: null },
      { key: "que_cambia", data: {}, titleOverride: "Lo que cambia para Cemaco" },
      { key: "fechas", data: {}, hidden: true },
    ]);
    expect(pasos.map((p) => [p.key, p.titulo, p.vacia])).toEqual([
      ["portada", "Diseño de la integración", true],
      ["que_cambia", "Lo que cambia para Cemaco", true],
    ]);
    const sinVistas = pasosDelDocumento(
      [
        { key: "b", label: "B", sectionType: "tabla" },
        { key: "a", label: "A", sectionType: "tabla" },
      ],
      [conAlgo("a"), conAlgo("b")],
    );
    expect(sinVistas.map((p) => [p.key, p.vista])).toEqual([
      ["b", null],
      ["a", null],
    ]);
  });
});
