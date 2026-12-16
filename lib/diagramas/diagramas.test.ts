import { describe, expect, it } from "vitest";
import { CASOS_QUE_SE_PIDEN, VERSION_DEL_METODO, metodoPara } from "./metodo";
import { avisosDeLosDiagramas, coberturaDelDocumento, diagramaHecho, idDeProceso, leerDiagramas } from "./revisar";
import { problemasDelProceso } from "./dibujo";
import { plantillaArmada } from "@/lib/plantillas/semillas";

const svg = (marcas = "") => `<svg role="img" viewBox="0 0 1088 400" width="100%"><rect/>${marcas}</svg>`;
const traba = '<g data-marca="traba"><circle/></g>';
const cambio = '<g data-marca="cambio"><circle/></g>';
const figura = (attrs: string, cuerpo = svg()) => `<figure ${attrs}><div>${cuerpo}</div><figcaption class="leyenda-fila">x</figcaption></figure>`;

describe("el método de diagramas", () => {
  it("entero trae las siete partes, con su versión y su fecha", () => {
    const m = metodoPara();
    expect(m.version).toBe(VERSION_DEL_METODO);
    expect(m.partes).toHaveLength(7);
    expect(m.texto).toContain(`versión ${VERSION_DEL_METODO}`);
    expect(m.texto).toContain("La lista de revisión");
  });

  it("por caso, solo lo que aplica (lo común siempre)", () => {
    const intencion = metodoPara("intencion");
    expect(intencion.partes.some((p) => p.includes("tres columnas"))).toBe(true);
    expect(intencion.partes.some((p) => p.includes("carriles"))).toBe(false);
    expect(intencion.partes.some((p) => p.includes("HTML que Nexus lee"))).toBe(true);
    const hoy = metodoPara("proceso-hoy");
    expect(hoy.partes.some((p) => p.includes("carriles"))).toBe(true);
    expect(hoy.partes.some((p) => p.includes("tres columnas"))).toBe(false);
    for (const c of CASOS_QUE_SE_PIDEN) expect(metodoPara(c).partes.some((p) => p.includes("lista de revisión"))).toBe(true);
  });

  it("⛔ sin comillas invertidas ni ${ en el texto (va en una plantilla de JS y se lee como markdown)", () => {
    expect(metodoPara().texto).not.toMatch(/`|\$\{/);
  });
});

describe("leer los diagramas de un documento", () => {
  it("lee el caso, la versión, a qué pertenece y sus marcas", () => {
    const html = figura('data-diagrama="proceso-hoy" data-metodo="1" data-proceso="registro"', svg(traba + traba));
    const [d] = leerDiagramas(html);
    expect(d).toMatchObject({
      caso: "proceso-hoy",
      metodo: 1,
      proceso: "registro",
      conSvg: true,
      trabas: 2,
      cambios: 0,
      copia: false,
    });
    expect(diagramaHecho(d)).toBe(true);
    expect(avisosDeLosDiagramas(html)).toEqual([]);
  });

  it("un diagrama sin SVG, con huecos, sin proceso o copia no cuenta como hecho", () => {
    expect(diagramaHecho(leerDiagramas(figura('data-diagrama="proceso-hoy" data-metodo="1" data-proceso="x"', "<p>pendiente</p>"))[0])).toBe(false);
    expect(diagramaHecho(leerDiagramas(figura('data-diagrama="proceso-hoy" data-metodo="1" data-proceso="x"', svg("[[ el mapa ]]")))[0])).toBe(false);
    expect(diagramaHecho(leerDiagramas(figura('data-diagrama="proceso-hoy" data-metodo="1"'))[0])).toBe(false);
    expect(diagramaHecho(leerDiagramas(figura('data-diagrama="proceso-hoy" data-metodo="1" data-proceso="x" data-copia="lado-a-lado"'))[0])).toBe(false);
    expect(diagramaHecho(leerDiagramas(figura('data-diagrama="intencion" data-metodo="1" data-intencion="R1"'))[0])).toBe(true);
  });

  it("avisa lo que no sigue el método, sin rechazar", () => {
    const html = [
      figura('data-diagrama="flujo"'),
      figura('data-diagrama="proceso-hoy" data-proceso="a"', svg(traba.repeat(6) + cambio)),
      figura('data-diagrama="proceso-futuro" data-metodo="1" data-proceso="b"', svg(traba)),
      figura('data-diagrama="intencion" data-metodo="1"'),
    ].join("\n");
    const avisos = avisosDeLosDiagramas(html).join(" | ");
    expect(avisos).toContain("«flujo» no es un caso del método");
    expect(avisos).toContain('suma data-metodo="1"');
    expect(avisos).toContain("6 trabas");
    expect(avisos).toContain("en el de hoy solo van las trabas");
    expect(avisos).toContain("en el futuro solo van los cambios");
    expect(avisos).toContain("no dice de qué intención es");
    expect(avisos).toContain("procesos distintos");
  });

  it("la cobertura de un documento: hoy y futuro por proceso, sin contar las copias", () => {
    const html = [
      figura('data-diagrama="proceso-hoy" data-metodo="1" data-proceso="registro"', svg(traba)),
      figura('data-diagrama="proceso-futuro" data-metodo="1" data-proceso="registro"', svg(cambio)),
      figura('data-diagrama="proceso-hoy" data-metodo="1" data-proceso="otro" data-copia="lado-a-lado"'),
      figura('data-diagrama="intencion" data-metodo="1" data-intencion="R1"'),
    ].join("\n");
    const c = coberturaDelDocumento(html);
    expect([...c.procesos.entries()]).toEqual([["registro", { hoy: true, futuro: true }]]);
    expect([...c.intenciones]).toEqual(["R1"]);
  });

  it("el id de un proceso sale de su nombre", () => {
    expect(idDeProceso("Registro y unificación del cliente")).toBe("registro-y-unificacion-del-cliente");
    expect(idDeProceso("  Venta en tienda: cotización, factura ")).toBe("venta-en-tienda-cotizacion-factura");
  });

  it("los diagramas de ejemplo de las plantillas siguen el método y ligan su proceso o su intención", () => {
    const proceso = plantillaArmada("proceso")!.html;
    expect(avisosDeLosDiagramas(proceso)).toEqual([]);
    expect([...coberturaDelDocumento(proceso).procesos.entries()]).toEqual([["admision-de-un-estudiante-nuevo", { hoy: true, futuro: true }]]);
    expect(leerDiagramas(proceso).filter((d) => d.copia)).toHaveLength(2);
    const intencion = plantillaArmada("intencion-de-negocio")!.html;
    expect(avisosDeLosDiagramas(intencion)).toEqual([]);
    expect([...coberturaDelDocumento(intencion).intenciones]).toEqual(["R1"]);
  });

  it("el lápiz rechaza lo que el método no permite", () => {
    const carriles = [{ id: "a", nombre: "Un carril con un nombre muy largo de verdad" }];
    const problemas = problemasDelProceso({
      carriles,
      pasos: [
        { id: "p", tipo: "paso", texto: "Un paso con demasiadas palabras para una caja", carril: "a", col: 6, traba: { n: 1, texto: "Una traba larga de más de veinticuatro" } },
      ],
    }).join(" | ");
    expect(problemas).toContain("columna 6");
    expect(problemas).toContain("6 palabras o 40 caracteres");
    expect(problemas).toContain("5 palabras o 24 caracteres");
    expect(problemas).toContain("2 renglones de 14");
  });
});
