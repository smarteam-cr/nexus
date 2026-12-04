/**
 * Los datos de las tres secciones nuevas del diseño de la integración (lib/diseno-integracion/secciones.ts): lo que llega
 * de la base, de una foto o del agente se lee siempre con la forma completa y con texto en cada hoja, y el esquema que lee
 * el agente declara EXACTAMENTE las keys que pintan las secciones (un renderer, un contrato).
 */
import { describe, expect, it } from "vitest";
import {
  historiaDe,
  historiaVacia,
  idDeUnaTramaNueva,
  modeloDe,
  modeloVacio,
  participantesDeLaTrama,
  reglasDeLaTrama,
  rotuloDelEstado,
  textoDeLasTramas,
  tonoDelEstado,
  tramaConContenido,
  tramaNueva,
  tramasDe,
  tramasVacias,
} from "./secciones";
import { HISTORIA_DE_EJEMPLO, MODELO_DE_EJEMPLO, SECUENCIA_DE_EJEMPLO } from "./ejemplo";
import { DISENO_INTEGRACION_DEF_BY_KEY, HISTORIA_SCHEMA, MODELO_SCHEMA, TRAMAS_SCHEMA } from "@/components/landing/configs/diseno-integracion.defs";

type Esquema = { properties: Record<string, { type: string; items?: { properties: Record<string, unknown> } }> };
const keysDe = (o: object) => Object.keys(o).sort();
const propsDe = (e: Esquema, lista: string) => Object.keys(e.properties[lista].items!.properties).sort();

describe("leer el data de una sección", () => {
  it("el ejemplo de Ceiba pasa tal cual", () => {
    expect(historiaDe(HISTORIA_DE_EJEMPLO)).toEqual({ intro: "", ...HISTORIA_DE_EJEMPLO });
    expect(modeloDe(MODELO_DE_EJEMPLO)).toEqual({ intro: "", ...MODELO_DE_EJEMPLO });
  });

  it("lo que no es texto se vuelve texto vacío, y lo que no es lista, lista vacía", () => {
    const h = historiaDe({ persona: 7, pasos: [{ n: 1, titulo: { x: 1 } }, null, "basura"], caminos: "no" });
    expect(h.persona).toBe("7");
    expect(h.pasos).toEqual([{ n: "1", zona: "", sistema: "", titulo: "", detalle: "" }]);
    expect(h.caminos).toEqual([]);
    expect(modeloDe(null)).toEqual({ intro: "", objetos: [], asociaciones: [] });
    expect(tramasDe(undefined)).toEqual({ intro: "", tramas: [] });
  });

  it("una trama sale completa aunque venga a medias", () => {
    const d = tramasDe({ tramas: [{ id: "T1", mensajes: [{ de: "POS" }], datos: [{ propiedad: "Negocio · id_venta" }] }] });
    expect(d.tramas[0]).toEqual({
      id: "T1",
      nombre: "",
      estado: "",
      operacion: "",
      direccion: "",
      disparador: "",
      si_falla: "",
      participantes: "",
      reglas: "",
      ejemplo: "",
      mensajes: [{ de: "POS", a: "", texto: "", respuesta: "" }],
      datos: [{ propiedad: "Negocio · id_venta", origen: "", transformacion: "" }],
    });
  });
});

describe("⛔ el esquema del agente y las secciones hablan de las mismas keys", () => {
  it("la historia", () => {
    const e = HISTORIA_SCHEMA as unknown as Esquema;
    expect(keysDe(e.properties)).toEqual(keysDe(historiaDe({})));
    expect(propsDe(e, "pasos")).toEqual(keysDe(HISTORIA_DE_EJEMPLO.pasos[0]));
    expect(propsDe(e, "caminos")).toEqual(keysDe(HISTORIA_DE_EJEMPLO.caminos[0]));
  });

  it("el modelo", () => {
    const e = MODELO_SCHEMA as unknown as Esquema;
    expect(keysDe(e.properties)).toEqual(keysDe(modeloDe({})));
    expect(propsDe(e, "objetos")).toEqual(keysDe(MODELO_DE_EJEMPLO.objetos[0]));
    expect(propsDe(e, "asociaciones")).toEqual(keysDe(MODELO_DE_EJEMPLO.asociaciones[0]));
  });

  it("las tramas", () => {
    const e = TRAMAS_SCHEMA as unknown as Esquema;
    expect(keysDe(e.properties)).toEqual(keysDe(tramasDe({})));
    const trama = e.properties.tramas.items!.properties as Esquema["properties"];
    expect(keysDe(trama)).toEqual(keysDe(tramaNueva([])));
    expect(Object.keys(trama.mensajes.items!.properties).sort()).toEqual(keysDe(SECUENCIA_DE_EJEMPLO.mensajes[0]));
  });
});

describe("las tramas", () => {
  it("los participantes salen de la lista con comas, sin repetir ni vacíos", () => {
    expect(participantesDeLaTrama({ participantes: " POS, API de Smarteam ,, hubspot, HubSpot " })).toEqual(["POS", "API de Smarteam", "hubspot"]);
  });

  it("las reglas, una por línea y sin viñetas", () => {
    expect(reglasDeLaTrama({ reglas: "- Se reintenta 3 veces\n\n• La llave es el DPI\r\n2. Sin duplicados" })).toEqual([
      "Se reintenta 3 veces",
      "La llave es el DPI",
      "Sin duplicados",
    ]);
  });

  it("el estado da el tono del chip; lo que no se reconoce queda por validar", () => {
    expect(tonoDelEstado("listo")).toBe("listo");
    expect(tonoDelEstado("En construcción")).toBe("construccion");
    expect(tonoDelEstado("roto")).toBe("roto");
    expect(tonoDelEstado("⚠️ Por validar")).toBe("por-validar");
    expect(tonoDelEstado("")).toBe("por-validar");
    // La misma regla que las tablas: lo bueno negado no es «listo», ni lo que va a medias.
    expect(tonoDelEstado("Aún no está listo")).toBe("roto");
    expect(tonoDelEstado("Funciona a medias")).toBe("construccion");
    expect(tonoDelEstado("Listo, por validar con el cliente")).toBe("por-validar");
    expect(rotuloDelEstado("en construcción")).toBe("En construcción");
    expect(rotuloDelEstado("")).toBe("Por validar");
  });

  it("una trama nueva toma un id libre", () => {
    expect(idDeUnaTramaNueva([])).toBe("T1");
    expect(idDeUnaTramaNueva([{ id: "T1" }, { id: "T3" }])).toBe("T4");
    expect(idDeUnaTramaNueva([{ id: "T2" }, { id: "T3" }])).toBe("T4");
    expect(tramaNueva([{ id: "T1" }]).estado).toBe("por validar");
  });

  it("«Copiar las tramas» lleva lo que desarrollo necesita, en orden", () => {
    const texto = textoDeLasTramas(
      tramasDe({
        tramas: [
          {
            id: "T1",
            nombre: "La venta crea el negocio",
            estado: "listo",
            direccion: "POS → HubSpot",
            mensajes: SECUENCIA_DE_EJEMPLO.mensajes.slice(0, 1),
            datos: [{ propiedad: "Negocio · id_venta", origen: "POS · numero", transformacion: "Ninguna" }],
            reglas: "Upsert por id_venta",
            ejemplo: '{ "id_venta": "48213" }',
          },
        ],
      }),
    );
    expect(texto.split("\n")).toEqual([
      "T1 · La venta crea el negocio (Listo)",
      "Dirección: POS → HubSpot",
      "Secuencia:",
      "  1. POS → API de Smarteam: POST /ventas: la venta cerrada",
      "Datos (propiedad en HubSpot | origen | transformación):",
      "  Negocio · id_venta | POS · numero | Ninguna",
      "Reglas:",
      "  - Upsert por id_venta",
      "Ejemplo:",
      '{ "id_venta": "48213" }',
    ]);
  });
});

describe("una sección de diagrama sin nada que dibujar no se publica (ni su título)", () => {
  it("la historia: con la persona escrita o un paso sin título, sigue vacía; con un paso con título, no", () => {
    expect(historiaVacia({ persona: "Ana", intro: "Una frase", pasos: [{ n: "1", zona: "", sistema: "", titulo: "", detalle: "" }] })).toBe(true);
    expect(historiaVacia(HISTORIA_DE_EJEMPLO)).toBe(false);
  });

  it("el modelo: un objeto agregado sin nombre (nace «estándar») no cuenta", () => {
    expect(modeloVacio({ objetos: [{ nombre: "", tipo: "estándar" }], asociaciones: [{ de: "", a: "", cardinalidad_de: "1", cardinalidad_a: "N" }] })).toBe(true);
    expect(modeloVacio(MODELO_DE_EJEMPLO)).toBe(false);
  });

  it("las tramas: una recién agregada (T1, «por validar» y nada más) no cuenta", () => {
    expect(tramasVacias({ tramas: [tramaNueva([])] })).toBe(true);
    expect(tramaConContenido({ ...tramaNueva([]), nombre: "La venta crea el negocio" })).toBe(true);
    expect(tramaConContenido({ ...tramaNueva([]), mensajes: [{ de: "POS", a: "", texto: "", respuesta: "" }] })).toBe(true);
    expect(tramasVacias({ tramas: [{ ...tramaNueva([]), reglas: "Una regla" }] })).toBe(false);
  });

  it("cada definición usa la misma condición que su componente", () => {
    expect(DISENO_INTEGRACION_DEF_BY_KEY.la_historia.vacia).toBe(historiaVacia);
    expect(DISENO_INTEGRACION_DEF_BY_KEY.modelo_de_objetos.vacia).toBe(modeloVacio);
    expect(DISENO_INTEGRACION_DEF_BY_KEY.tramas.vacia).toBe(tramasVacias);
  });
});
