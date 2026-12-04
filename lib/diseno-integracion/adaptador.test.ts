/**
 * El adaptador del diseño de la integración (components/canvas/diseno-integracion-landing-adapter.ts): UNO para el editor,
 * el enlace y el PDF (ARCHITECTURE §1-WEB punto 6), y las pestañas filtran por la vista de la definición.
 *
 * Las tres superficies no se pueden montar acá (son React con la base), así que se prueba lo que las hace iguales: las tres
 * llegan a ESTAS funciones —el registro de adaptadores por tipo para el editor y el enlace, el mapa de impresión para el
 * PDF— y con las mismas filas dan la misma config y el mismo `data`.
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  buildDisenoIntegracionConfig,
  buildDisenoIntegracionSections,
  DISENO_INTEGRACION_HERO,
} from "@/components/canvas/diseno-integracion-landing-adapter";
import { adaptadorDelTipo } from "@/components/artefactos/adaptadores";
import { DISENO_INTEGRACION_SECTION_DEFS } from "@/components/landing/configs/diseno-integracion.defs";
import { TIPO_DISENO_DE_INTEGRACION, tipoDeArtefacto } from "@/lib/artefactos/tipos";
import { impresionDeLaCopia, printDocDeLaEmpresa, printDocType, tipoQueImprimeLaCopia } from "@/lib/print/doc-types";
import { configDeLaVista } from "./vistas";
import { HISTORIA_DE_EJEMPLO } from "./ejemplo";
import { historiaVacia, modeloVacio, tramasVacias } from "./secciones";

const RAIZ = process.cwd();
const leer = (rel: string) => fs.readFileSync(path.join(RAIZ, rel), "utf8");
const KEYS = DISENO_INTEGRACION_SECTION_DEFS.map((d) => d.key);
const fila = (key: string, data: unknown, extra: Partial<{ titleOverride: string | null }> = {}) => ({
  key,
  titleOverride: extra.titleOverride ?? null,
  eyebrowOverride: null,
  blocks: [{ blockType: "CARD", content: null, data }],
});

describe("un solo adaptador para el editor, el enlace y el PDF", () => {
  it("el registro por tipo (editor y enlace) entrega ESTAS funciones, con la paleta de marca", () => {
    const a = adaptadorDelTipo(TIPO_DISENO_DE_INTEGRACION);
    expect(a?.config).toBe(buildDisenoIntegracionConfig);
    expect(a?.sections).toBe(buildDisenoIntegracionSections);
    expect(a?.palette).toBe("brand");
  });

  it("el editor y el enlace eligen el adaptador por la pieza del documento, no uno fijo", () => {
    for (const rel of [
      "components/clients/DocumentoDeLaEmpresaWorkspace.tsx",
      "components/external/DocumentoDeLaEmpresaClientView.tsx",
      // Una copia en un proyecto (4 dic): su editor y su enlace, con las dos pestañas.
      "components/artefactos/ArtefactoWorkspace.tsx",
      "components/external/ArtefactoClientView.tsx",
    ]) {
      const src = leer(rel);
      expect(src, rel).toContain("adaptadorDelTipo(");
      expect(src, `${rel} volvió a fijar el adaptador del diagnóstico`).not.toContain("buildDiagnosticoConfig");
    }
  });

  it("el PDF usa los mismos builders, con su tipo de impresión de la empresa", () => {
    const mapa = leer("components/print/PrintDocView.tsx");
    const i = mapa.indexOf("const ADAPTADORES");
    const bloque = mapa.slice(i, mapa.indexOf("};", i));
    expect(bloque).toContain('"integration-design": { config: buildDisenoIntegracionConfig, sections: buildDisenoIntegracionSections }');
    const tipo = printDocDeLaEmpresa(TIPO_DISENO_DE_INTEGRACION);
    expect(tipo?.id).toBe("integration-design");
    expect(tipo?.scope).toBe("company-document");
    expect(printDocType("integration-design")).toBe(tipo);
    // Una copia en un proyecto imprime con su propio tipo (autoriza por el proyecto), con los mismos builders.
    expect(bloque).toContain('"project-integration-design": { config: buildDisenoIntegracionConfig, sections: buildDisenoIntegracionSections }');
    expect(impresionDeLaCopia(TIPO_DISENO_DE_INTEGRACION)).toBe("project-integration-design");
    expect(printDocType("project-integration-design")).toMatchObject({ scope: "project-piece", pieceSlug: null, palette: "brand" });
    expect(tipoQueImprimeLaCopia("project-integration-design")).toBe(TIPO_DISENO_DE_INTEGRACION);
    expect(impresionDeLaCopia("tech-requirements")).toBe("integration");
    expect(tipoQueImprimeLaCopia("integration")).toBe("tech-requirements");
    expect(impresionDeLaCopia("roadmap")).toBe("roadmap");
    // El diagnóstico de la empresa salió gratis por el mismo camino.
    expect(printDocDeLaEmpresa("diagnosis")?.id).toBe("company-diagnosis");
    expect(printDocDeLaEmpresa("planning")).toBeNull();
  });

  it("filas → data: la CARD tal cual, y la portada con su título de la fila si la data no lo trae", () => {
    const rows = [fila("portada", { subhead: "POS y ERP con HubSpot" }, { titleOverride: "Un negocio por compra" }), fila("la_historia", HISTORIA_DE_EJEMPLO)];
    const built = buildDisenoIntegracionSections(rows);
    expect(built[1]).toEqual({ key: "la_historia", data: HISTORIA_DE_EJEMPLO });
    expect((built[0].data as { headline?: string }).headline).toBe("Un negocio por compra");
    expect(DISENO_INTEGRACION_HERO).toBe(tipoDeArtefacto(TIPO_DISENO_DE_INTEGRACION)?.estructurales[0]);
  });
});

describe("la config y sus dos vistas", () => {
  it("la config entera (la del PDF) lleva la portada, el negocio, quien integra y el cierre, en ese orden", () => {
    const config = buildDisenoIntegracionConfig([...KEYS].reverse());
    const keys = config.sections.map((s) => s.key);
    expect(keys[0]).toBe("portada");
    expect(keys[keys.length - 1]).toBe("cierre");
    expect(keys.length).toBe(KEYS.length);
  });

  it("cada pestaña filtra por la vista de la DEFINICIÓN; la portada va en las dos", () => {
    const config = buildDisenoIntegracionConfig(KEYS);
    expect(configDeLaVista(config, "negocio").sections.map((s) => s.key)).toEqual([
      "portada",
      "lo_que_se_compro",
      "que_cambia",
      "la_historia",
      "papel_de_cada_sistema",
      "palabras_que_se_confunden",
      "que_hace_cada_quien",
      "lo_que_falta_decidir",
      "fechas",
      "fase_2",
      "como_lo_compruebas",
    ]);
    expect(configDeLaVista(config, "tecnica").sections.map((s) => s.key)).toEqual([
      "portada",
      "reglas_generales",
      "modelo_de_objetos",
      "etapas_del_pipeline",
      "tramas",
      "lo_que_tienen_que_entregarnos",
      "pendientes_tecnicos",
      "cierre",
    ]);
  });

  it("una sección creada después de las tramas sale en «Para quien integra», en el editor y en el enlace por igual", () => {
    const creada = "custom:tabla:11111111-1111-4111-8111-111111111111";
    const orden = [...KEYS.slice(0, KEYS.indexOf("tramas") + 1), creada, ...KEYS.slice(KEYS.indexOf("tramas") + 1)];
    const config = buildDisenoIntegracionConfig(orden);
    expect(config.sections.map((s) => s.key)).toContain(creada);
    expect(configDeLaVista(config, "tecnica").sections.map((s) => s.key)).toContain(creada);
    expect(configDeLaVista(config, "negocio").sections.map((s) => s.key)).not.toContain(creada);
  });
});

describe("la config que pinta las tres superficies", () => {
  it("lleva la `vacia` de las secciones de diagrama (declararla en la def y no copiarla la dejaría muerta)", () => {
    const porKey = new Map(buildDisenoIntegracionConfig(KEYS).sections.map((s) => [s.key, s]));
    expect(porKey.get("la_historia")?.vacia).toBe(historiaVacia);
    expect(porKey.get("modelo_de_objetos")?.vacia).toBe(modeloVacio);
    expect(porKey.get("tramas")?.vacia).toBe(tramasVacias);
  });
});
