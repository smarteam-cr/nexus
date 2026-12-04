/**
 * lib/diseno-integracion/diagramas.test.ts — los tres diagramas del diseño de la integración: misma especificación, mismo
 * dibujo, y ninguna línea que atraviese una caja (el defecto que hacía ilegibles los mapas de hoy en el PDF). Con el
 * ejemplo de Almacenes Ceiba y con el caso REAL de Cemaco (`__fixtures__/cemaco.json`, 4 dic: la línea Producto–Factura
 * cruzaba el Negocio y su «contiene» tapaba el texto; los títulos de la historia salían con «…» y los rótulos de las
 * flechas cortas pisaban las cajas o se salían del dibujo).
 */
import { describe, expect, it } from "vitest";
import {
  adentroDelDibujo,
  bordeHacia,
  cajaDelRotulo,
  geometriaDeLaHistoria,
  geometriaDeLaSecuencia,
  geometriaDelModelo,
  numeroDelPasoNuevo,
  numerosRepetidos,
  partirConTope,
  seTocan,
  tonosDeLosSistemas,
  type Caja,
  type Geometria,
} from "./diagramas";
import { HISTORIA_DE_EJEMPLO, MODELO_DE_EJEMPLO, SECUENCIA_DE_EJEMPLO } from "./ejemplo";
import { historiaDe, modeloDe } from "./secciones";
import { leerCasoDeCemaco } from "./__fixtures__/cemaco";

const caso = leerCasoDeCemaco();

/** ¿Algún punto del tramo cae ADENTRO de la caja (no en su borde)? Muestrea cada 2 px. */
function cruza(a: { x: number; y: number }, b: { x: number; y: number }, c: Caja): boolean {
  const largo = Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y));
  const pasos = Math.max(1, Math.ceil(largo / 2));
  for (let i = 0; i <= pasos; i++) {
    const x = a.x + ((b.x - a.x) * i) / pasos;
    const y = a.y + ((b.y - a.y) * i) / pasos;
    if (x > c.x + 1 && x < c.x + c.w - 1 && y > c.y + 1 && y < c.y + c.h - 1) return true;
  }
  return false;
}

/** Los rótulos (no los de zona) que pisan una caja con CUALQUIER parte de su texto (no solo el punto de anclaje). */
function rotulosSobreCajas(g: Geometria): string[] {
  return g.rotulos
    .filter((r) => r.tipo !== "zona")
    .filter((r) => g.cajas.some((c) => seTocan(cajaDelRotulo(r), c)))
    .map((r) => r.texto);
}

/** Los rótulos que se salen del dibujo (se leerían cortados). */
const rotulosAfuera = (g: Geometria): string[] => g.rotulos.filter((r) => !adentroDelDibujo(cajaDelRotulo(r), g.ancho, g.alto)).map((r) => r.texto);

function lineasQueCruzanCajas(g: Geometria): number {
  let n = 0;
  for (const l of g.lineas)
    for (let i = 0; i + 1 < l.puntos.length; i++) for (const c of g.cajas) if (cruza(l.puntos[i], l.puntos[i + 1], c)) n++;
  return n;
}

describe("la historia de una compra", () => {
  const g = geometriaDeLaHistoria(HISTORIA_DE_EJEMPLO);

  it("una caja por paso, una zona por etapa y una flecha por camino", () => {
    expect(g.cajas).toHaveLength(7);
    expect(g.bandas).toHaveLength(3);
    expect(g.lineas).toHaveLength(8);
    expect(g.rotulos.filter((r) => r.tipo === "zona").map((r) => r.texto)).toEqual(["LA COMPRA", "EL NEGOCIO, EN HUBSPOT", "LA SIGUIENTE COMPRA"]);
  });

  it("lo roto va en rojo y punteado, con su rótulo; la vuelta, punteada aparte", () => {
    const rotos = g.lineas.filter((l) => l.estado === "roto");
    expect(rotos).toHaveLength(1);
    expect(rotos[0].punteada).toBe(true);
    expect(g.rotulos.some((r) => r.estado === "roto" && r.texto === "Roto: hoy no llega")).toBe(true);
    expect(g.lineas.filter((l) => l.estado === "vuelta")).toHaveLength(1);
  });

  it("ninguna flecha atraviesa una caja, y ningún rótulo se monta sobre una", () => {
    expect(lineasQueCruzanCajas(g)).toBe(0);
    expect(rotulosSobreCajas(g)).toEqual([]);
  });

  it("todo queda adentro del dibujo", () => {
    for (const c of g.cajas) {
      expect(c.x).toBeGreaterThanOrEqual(0);
      expect(c.y).toBeGreaterThanOrEqual(0);
      expect(c.x + c.w).toBeLessThanOrEqual(g.ancho);
      expect(c.y + c.h).toBeLessThanOrEqual(g.alto);
    }
    for (const l of g.lineas) for (const p of l.puntos) expect(p.x).toBeGreaterThanOrEqual(0);
  });

  it("HubSpot tiene siempre su tono y la persona el suyo; la leyenda los nombra en orden", () => {
    expect(g.cajas.find((c) => c.numero === "4")?.tono).toBe("hubspot");
    expect(g.cajas.find((c) => c.numero === "1")?.tono).toBe("persona");
    expect(g.leyenda.map((l) => l.sistema)).toEqual(["Ana", "POS de las tiendas", "ERP", "HubSpot"]);
  });

  it("la misma especificación da el mismo dibujo", () => {
    expect(geometriaDeLaHistoria(HISTORIA_DE_EJEMPLO)).toEqual(g);
  });

  it("sin pasos no dibuja nada, y un camino a un paso que no existe se ignora", () => {
    expect(geometriaDeLaHistoria({ persona: "", pasos: [], caminos: [] }).cajas).toHaveLength(0);
    const r = geometriaDeLaHistoria({
      persona: "",
      pasos: [{ n: "1", zona: "Uno", sistema: "A", titulo: "Paso", detalle: "" }],
      caminos: [{ de: "1", a: "9", estado: "", rotulo: "" }],
    });
    expect(r.lineas).toHaveLength(0);
  });
});

describe("la historia, con lo que deja el editor", () => {
  const paso = (n: string, zona: string, titulo = `Paso ${n}`) => ({ n, zona, sistema: "POS", titulo, detalle: "" });

  it("los pasos sin etapa caen en UNA sola zona, «Sin etapa»", () => {
    const g = geometriaDeLaHistoria({ persona: "", pasos: ["1", "2", "3", "4"].map((n) => paso(n, "")), caminos: [] });
    expect(g.bandas).toHaveLength(1);
    expect(g.rotulos.filter((r) => r.tipo === "zona").map((r) => r.texto)).toEqual(["SIN ETAPA"]);
    // Cuatro pasos en una zona: tres en el primer renglón y el cuarto abajo, dentro de la misma franja.
    expect(new Set(g.cajas.map((c) => c.y)).size).toBe(2);
    for (const c of g.cajas) expect(c.y + c.h).toBeLessThanOrEqual(g.bandas[0].y + g.bandas[0].h);
    // Con una etapa escrita y otra vacía, dos zonas, no una por paso.
    const mezcla = geometriaDeLaHistoria({ persona: "", pasos: [paso("1", "La compra"), paso("2", ""), paso("3", " "), paso("4", "")], caminos: [] });
    expect(mezcla.bandas).toHaveLength(2);
  });

  it("dos pasos con el mismo número: las flechas van al primero, y las cajas no repiten id", () => {
    const g = geometriaDeLaHistoria({
      persona: "",
      pasos: [paso("1", "A", "uno"), paso("3", "A", "tres"), paso("3", "A", "nuevo")],
      caminos: [{ de: "1", a: "3", estado: "", rotulo: "" }],
    });
    expect(new Set(g.cajas.map((c) => c.id)).size).toBe(3);
    const tres = g.cajas.find((c) => c.lineas[0] === "tres")!;
    const flecha = g.lineas[0].puntos;
    expect(flecha[flecha.length - 1].x).toBe(tres.x);
    expect(numerosRepetidos([paso("1", "A"), paso("3", "A"), paso("3", "A"), paso("3", "A", "")])).toEqual(["3"]);
  });

  it("un paso nuevo nace con el número siguiente al mayor (quitar el 2 de 1, 2 y 3 no hace nacer otro 3)", () => {
    expect(numeroDelPasoNuevo([{ n: "1" }, { n: "3" }])).toBe("4");
    expect(numeroDelPasoNuevo([])).toBe("1");
    expect(numeroDelPasoNuevo([{ n: "" }, { n: "x" }])).toBe("3");
  });
});

/** El ancho útil del PDF: la hoja (1000) menos los márgenes del documento y del lienzo. */
const ANCHO_DEL_PDF = 934;

describe("ningún diagrama se achica hasta no leerse en el PDF", () => {
  it("una historia de 9 pasos en 2 etapas parte la etapa en renglones y cabe sin achicarse", () => {
    const pasos = Array.from({ length: 9 }, (_, i) => ({ n: String(i + 1), zona: i < 5 ? "La compra" : "Después", sistema: i % 2 ? "POS" : "HubSpot", titulo: `Paso ${i + 1}`, detalle: "" }));
    const caminos = pasos.slice(1).map((p, i) => ({ de: String(i + 1), a: p.n, estado: "", rotulo: "" }));
    const g = geometriaDeLaHistoria({ persona: "", pasos, caminos: [...caminos, { de: "9", a: "1", estado: "", rotulo: "" }] });
    expect(g.ancho).toBeLessThanOrEqual(ANCHO_DEL_PDF);
    expect(g.bandas).toHaveLength(2);
    expect(lineasQueCruzanCajas(g)).toBe(0);
  });

  it("una trama con 5 sistemas junta las columnas en vez de crecer; la letra de 12 queda en 11 o más", () => {
    const sistemas = ["POS", "API de Smarteam", "Cola de mensajes", "ERP", "HubSpot"];
    const mensajes = sistemas.slice(1).map((a, i) => ({ de: sistemas[i], a, texto: "manda la venta cerrada con sus líneas", respuesta: "" }));
    const g = geometriaDeLaSecuencia({ participantes: sistemas, mensajes });
    expect(g.ancho).toBeLessThanOrEqual(ANCHO_DEL_PDF);
    expect(g.cajas.map((c) => c.lineas[0])).toEqual(sistemas);
    expect(12 * Math.min(1, ANCHO_DEL_PDF / g.ancho)).toBeGreaterThanOrEqual(11);
  });

  it("el modelo de objetos deja la letra de 12 en 11 o más", () => {
    expect(12 * Math.min(1, ANCHO_DEL_PDF / geometriaDelModelo(MODELO_DE_EJEMPLO).ancho)).toBeGreaterThanOrEqual(11);
  });
});

describe("el modelo de objetos", () => {
  const g = geometriaDelModelo(MODELO_DE_EJEMPLO);

  it("el objeto central va al medio, con su tono", () => {
    const centro = g.cajas.find((c) => c.tono === "centro")!;
    expect(centro.lineas[0]).toBe("Negocio · estándar");
    expect(centro.x + centro.w / 2).toBe(g.ancho / 2);
  });

  it("una línea por asociación entre objetos dibujados, con la cardinalidad en cada punta", () => {
    expect(g.cajas).toHaveLength(6);
    expect(g.lineas).toHaveLength(6);
    expect(g.rotulos.filter((r) => r.tipo === "cardinalidad")).toHaveLength(12);
  });

  it("el objeto personalizado va punteado y las llaves en letra de código", () => {
    const pv = g.cajas.find((c) => c.lineas[0].startsWith("Punto de venta"))!;
    expect(pv.punteada).toBe(true);
    // Un título largo va en dos líneas, y la llave sigue en letra de código.
    expect(pv.lineas.slice(0, pv.titulo)).toEqual(["Punto de venta", "personalizado"]);
    expect(pv.codigo).toContain(pv.lineas.findIndex((l) => l.startsWith("llave:")));
  });

  it("ninguna línea atraviesa una caja, y ningún rótulo se monta sobre una", () => {
    expect(lineasQueCruzanCajas(g)).toBe(0);
    expect(rotulosSobreCajas(g)).toEqual([]);
  });

  it("sin «centro» marcado, el que más asociaciones tiene", () => {
    const sinMarca = { ...MODELO_DE_EJEMPLO, objetos: MODELO_DE_EJEMPLO.objetos.map((o) => ({ ...o, centro: "" })) };
    expect(geometriaDelModelo(sinMarca).cajas[0].lineas[0]).toBe("Negocio · estándar");
  });

  it("con 8 objetos alrededor (sin búsqueda entera) tampoco hay líneas que atraviesen cajas, y tarda poco", () => {
    const nombres = ["Negocio", "Contacto", "Empresa", "Factura", "Producto", "Ticket", "Tienda", "Campaña", "Cita"];
    const objetos = nombres.map((nombre, i) => ({ nombre, tipo: "estándar", llave: "", campos: "", ejemplo: "", centro: i === 0 ? "sí" : "" }));
    const asociaciones = [
      ...nombres.slice(1, 5).map((a) => ({ de: "Negocio", a, cardinalidad_de: "N", cardinalidad_a: "1", verbo: "tiene" })),
      { de: "Factura", a: "Producto", cardinalidad_de: "1", cardinalidad_a: "N", verbo: "contiene" },
      { de: "Contacto", a: "Empresa", cardinalidad_de: "N", cardinalidad_a: "1", verbo: "pertenece a" },
      { de: "Ticket", a: "Contacto", cardinalidad_de: "N", cardinalidad_a: "1", verbo: "abre" },
      { de: "Tienda", a: "Negocio", cardinalidad_de: "1", cardinalidad_a: "N", verbo: "vende" },
      { de: "Campaña", a: "Contacto", cardinalidad_de: "N", cardinalidad_a: "N", verbo: "llega a" },
      { de: "Cita", a: "Contacto", cardinalidad_de: "N", cardinalidad_a: "1", verbo: "agenda" },
    ];
    const t0 = performance.now();
    const g = geometriaDelModelo({ objetos, asociaciones });
    expect(performance.now() - t0).toBeLessThan(500);
    expect(g.cajas).toHaveLength(9);
    expect(lineasQueCruzanCajas(g)).toBe(0);
  });

  it("bordeHacia da un punto del borde", () => {
    const a: Caja = { id: "a", x: 0, y: 0, w: 100, h: 50, tono: "neutro", lineas: [] };
    const b: Caja = { id: "b", x: 300, y: 0, w: 100, h: 50, tono: "neutro", lineas: [] };
    expect(bordeHacia(a, b)).toEqual({ x: 100, y: 25 });
  });
});

describe("la secuencia de una trama", () => {
  const g = geometriaDeLaSecuencia(SECUENCIA_DE_EJEMPLO);

  it("una columna por sistema, su línea de vida y un mensaje por fila", () => {
    expect(g.cajas.map((c) => c.lineas[0])).toEqual(["POS", "API de Smarteam", "HubSpot"]);
    const mensajes = g.lineas.filter((l) => l.flecha);
    expect(mensajes).toHaveLength(7);
    expect(g.lineas.filter((l) => !l.flecha)).toHaveLength(3);
    expect(mensajes.filter((l) => l.punteada)).toHaveLength(2);
    expect(g.rotulos[0].texto).toBe("1 · POST /ventas: la venta cerrada");
  });

  it("los mensajes bajan en orden", () => {
    const ys = g.lineas.filter((l) => l.flecha).map((l) => l.puntos[0].y);
    expect([...ys].sort((a, b) => a - b)).toEqual(ys);
  });

  it("un participante que solo aparece en un mensaje se suma al final", () => {
    const r = geometriaDeLaSecuencia({ participantes: ["A"], mensajes: [{ de: "A", a: "B", texto: "hola", respuesta: "" }] });
    expect(r.cajas.map((c) => c.lineas[0])).toEqual(["A", "B"]);
  });
});

describe("las piezas chicas", () => {
  it("partirConTope corta por palabras y marca lo que no cupo", () => {
    expect(partirConTope("uno dos tres cuatro", 9, 2)).toEqual(["uno dos", "tres…"]);
    expect(partirConTope("", 9, 2)).toEqual([]);
  });

  it("tonosDeLosSistemas: HubSpot y la persona con el suyo, los demás en orden", () => {
    const t = tonosDeLosSistemas(["Ana", "POS", "HubSpot", "ERP", "POS"], "Ana");
    expect([...t.values()]).toEqual(["persona", "sistema-1", "hubspot", "sistema-2"]);
  });
});

describe("el caso real de Cemaco", () => {
  describe("el modelo de objetos (5 objetos, Negocio al centro)", () => {
    const g = geometriaDelModelo(modeloDe(caso.modelo_de_objetos));
    const centroDe = (nombre: string) => {
      const c = g.cajas.find((x) => x.lineas[0].startsWith(nombre))!;
      return { x: c.x + c.w / 2, y: c.y + c.h / 2 };
    };

    it("el Negocio va al medio y los cinco objetos se dibujan", () => {
      expect(g.cajas).toHaveLength(5);
      expect(g.cajas[0].lineas[0]).toBe("Negocio · estándar");
      expect(g.sinLugar).toEqual([]);
    });

    it("⛔ ninguna línea atraviesa un objeto (la de Producto–Factura cruzaba el Negocio)", () => {
      expect(lineasQueCruzanCajas(g)).toBe(0);
    });

    it("⛔ ningún rótulo pisa un objeto ni se sale del dibujo («contiene» tapaba el texto del Negocio)", () => {
      expect(rotulosSobreCajas(g)).toEqual([]);
      expect(rotulosAfuera(g)).toEqual([]);
      expect(g.rotulos.filter((r) => r.tipo === "cardinalidad")).toHaveLength(10);
      expect(g.rotulos.filter((r) => r.tipo === "verbo").map((r) => r.texto)).toEqual(expect.arrayContaining(["contiene", "genera", "pertenece a"]));
    });

    it("un objeto queda junto al que se asocia: el Producto, pegado a la Factura", () => {
      const p = centroDe("Producto");
      const f = centroDe("Factura");
      expect(Math.hypot(p.x - f.x, p.y - f.y)).toBeLessThanOrEqual(200);
    });

    it("ningún par de líneas se cruza", () => {
      const tramos = g.lineas.map((l) => [l.puntos[0], l.puntos[1]] as const);
      const o = (p: { x: number; y: number }, q: { x: number; y: number }, r: { x: number; y: number }) => Math.sign((q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x));
      let cruces = 0;
      for (let i = 0; i < tramos.length; i++)
        for (let j = i + 1; j < tramos.length; j++) {
          const [a, b] = tramos[i];
          const [c, d] = tramos[j];
          if (o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0) cruces++;
        }
      expect(cruces).toBe(0);
    });
  });

  describe("la historia (7 pasos en 4 etapas, con la vuelta)", () => {
    const h = historiaDe(caso.la_historia);
    const g = geometriaDeLaHistoria(h);

    it("⛔ los títulos usan dos líneas antes de cortarse: ninguno sale con «…»", () => {
      for (const c of g.cajas) {
        const titulo = c.lineas.slice(0, c.titulo ?? 1).join(" ");
        expect(titulo).not.toContain("…");
      }
      const ana = g.cajas.find((c) => c.numero === "1")!;
      expect(ana.lineas.slice(0, ana.titulo)).toEqual(["Ana compra en Bebemundo", "Escazú"]);
      expect(g.cajas.find((c) => c.numero === "4")!.lineas.slice(0, 2).join(" ")).toBe("HubSpot busca o crea el contacto de Ana");
    });

    it("las cajas de un renglón miden lo mismo, y crecen si el texto lo pide", () => {
      const porY = new Map<number, Set<number>>();
      for (const c of g.cajas) porY.set(c.y, new Set([...(porY.get(c.y) ?? []), c.h]));
      for (const altos of porY.values()) expect(altos.size).toBe(1);
      expect(Math.max(...g.cajas.map((c) => c.h))).toBeGreaterThan(76);
      // Todo adentro de su franja y del dibujo.
      for (const c of g.cajas) {
        expect(c.y + c.h).toBeLessThanOrEqual(g.alto);
        expect(g.bandas.some((b) => c.y >= b.y && c.y + c.h <= b.y + b.h)).toBe(true);
      }
    });

    it("⛔ ningún rótulo de flecha pisa un paso ni se sale del dibujo («cédula + artículos», la vuelta cortada a la izquierda)", () => {
      expect(rotulosSobreCajas(g)).toEqual([]);
      expect(rotulosAfuera(g)).toEqual([]);
      expect(lineasQueCruzanCajas(g)).toBe(0);
      // La vuelta sale entera, en un renglón.
      expect(g.rotulos.some((r) => r.texto === "próxima visita impulsada por campaña")).toBe(true);
      // Las flechas cortas parten su rótulo en renglones que caben en el hueco.
      const corto = g.rotulos.filter((r) => ["factura +", "productos", "asociados"].includes(r.texto));
      expect(corto).toHaveLength(3);
    });

    it("cabe en el ancho del PDF sin achicarse", () => {
      expect(g.ancho).toBeLessThanOrEqual(ANCHO_DEL_PDF);
    });
    it("⛔ una palabra que no cabe en una flecha corta no se corta con «…»: el rótulo sube encima de las cajas, entero", () => {
      /* La edición que la pone en rojo: volver a partir el rótulo solo al ancho del hueco (salía «actualizac…»). */
      const conLarga = historiaDe({ ...caso.la_historia, caminos: (caso.la_historia.caminos as Record<string, string>[]).map((c, i) => (i === 0 ? { ...c, rotulo: "actualización de inventario" } : c)) });
      const g2 = geometriaDeLaHistoria(conLarga);
      const delCamino = g2.rotulos.filter((r) => r.tipo === "camino");
      expect(delCamino.filter((r) => r.texto.includes("…"))).toEqual([]);
      const suyo = delCamino.filter((r) => /actualización|inventario/.test(r.texto));
      expect(suyo.map((r) => r.texto).join(" ")).toBe("actualización de inventario");
      // Encima de las dos cajas que une (los pasos 1 y 2), centrado en la flecha.
      const [uno, dos] = ["1", "2"].map((n) => g2.cajas.find((c) => c.numero === n)!);
      for (const r of suyo) expect(cajaDelRotulo(r).y + cajaDelRotulo(r).h).toBeLessThanOrEqual(Math.min(uno.y, dos.y));
      expect(rotulosSobreCajas(g2)).toEqual([]);
      expect(rotulosAfuera(g2)).toEqual([]);
    });
  });
});
