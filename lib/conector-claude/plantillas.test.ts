/**
 * lib/conector-claude/plantillas.test.ts — la herramienta `plantillas` del conector sale de lo MISMO que «+ Nuevo
 * artefacto» (no se desalinea), encuentra por nombres aproximados y `generar_documento` acepta sus nombres.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
// Las plantillas HTML viven en la base (lib/plantillas): acá, una fija. Una prueba unitaria nunca consulta la base.
vi.mock("@/lib/plantillas/plantillas-server", () => ({
  listarPlantillasHtml: async () => [
    { id: "p1", slug: "diseno-de-integracion", nombre: "Diseño de la integración", paraQue: "El mapa.", tipoArtefacto: "integration-design", vigente: { numero: 2, en: new Date(), por: "x" } },
    { id: "p2", slug: "sin-versiones", nombre: "Sin versiones", paraQue: "-", tipoArtefacto: "x", vigente: null },
  ],
  versionVigente: async (slug: string) =>
    slug !== "diseno-de-integracion"
      ? null
      : {
          plantilla: { id: "p1", slug, nombre: "Diseño de la integración", paraQue: "El mapa.", tipoArtefacto: "integration-design" },
          version: { id: "v2", numero: 2, html: "a".repeat(20_000) + "b".repeat(20_000) + "c".repeat(5), instrucciones: "Llénala así.", nota: null, en: new Date(), por: "x" },
          estructura: {
            titulo: null,
            texto: "",
            secciones: [
              { clave: "portada", titulo: "[[El hallazgo]]", nivel: 1, nombre: "Portada" },
              { clave: null, titulo: "Sin marca", nivel: 2 },
              { clave: "decisiones", titulo: "Cuatro decisiones", nivel: 2, nombre: "Decisiones" },
            ],
            obligatorios: [{ clave: "fecha", nombre: "la fecha comprometida", patron: null, lleno: false }],
          },
        },
}));

import { plantillasDelTipo, tiposCreablesPorClase } from "@/lib/artefactos/tipos";
import { seccionesDeUnaCopia, templateDelTipo } from "@/lib/artefactos/catalogo";
import { entregableDe } from "@/lib/entregables/registro";
import { templateDeLaPlantilla } from "@/lib/entregables/plantillas";
import { buscarPlantillas, plantillaParaGenerar, seccionesDeLaPlantilla, tiposConPlantillas } from "./plantillas";
import { LEER_PLANTILLA, PLANTILLAS } from "./plantillas-server";

describe("⛔ sale de «+ Nuevo artefacto», no de una lista aparte", () => {
  it("los mismos tipos, en el mismo orden, con las mismas plantillas (y después las del documento de siempre que esa lista no trae)", () => {
    const deLaPantalla = tiposCreablesPorClase().flatMap((c) =>
      c.tipos.map((t) => {
        const ids = plantillasDelTipo(t.id).map((p) => p.id);
        const deSiempre = (entregableDe(t.id)?.plantillas ?? []).map((p) => p.id).filter((id) => !ids.includes(id));
        return [t.id, [...ids, ...deSiempre]];
      }),
    );
    expect(tiposConPlantillas().map((t) => [t.tipo, t.plantillas.map((p) => p.id)])).toEqual(deLaPantalla);
  });

  it("las secciones de cada plantilla son las de su template (o las de su copia), en orden, con su rótulo", () => {
    for (const t of tiposConPlantillas()) {
      for (const p of t.plantillas) {
        const deSiempre = !plantillasDelTipo(t.tipo).some((x) => x.id === p.id);
        let esperadas: string[];
        if (deSiempre) esperadas = templateDeLaPlantilla(p.id).sections.map((s) => s.key);
        else {
          try {
            esperadas = templateDelTipo(t.tipo, p.id).sections.map((s) => s.key);
          } catch {
            esperadas = seccionesDeUnaCopia(t.tipo, p.id).map((s) => s.key);
          }
        }
        if (!esperadas.length) continue;
        expect(seccionesDeLaPlantilla(t.tipo, p.id).map((s) => s.clave), `${t.tipo}/${p.id}`).toEqual(esperadas);
      }
    }
  });

  it("⛔ cada plantilla marcada generable, generar_documento la acepta por su nombre y por su id; las demás, no", () => {
    let generables = 0;
    for (const t of tiposConPlantillas()) {
      for (const p of t.plantillas) {
        if (p.seGeneraDesdeClaude) {
          generables++;
          expect(plantillaParaGenerar(t.tipo, p.nombre), `${t.tipo}/${p.nombre}`).toEqual({ ok: true, id: p.id });
          expect(plantillaParaGenerar(t.tipo, p.id), `${t.tipo}/${p.id}`).toEqual({ ok: true, id: p.id });
        } else {
          expect(plantillaParaGenerar(t.tipo, p.nombre).ok, `${t.tipo}/${p.nombre}`).toBe(false);
        }
      }
    }
    expect(generables).toBeGreaterThan(5);
  });

  it("la Entrega del cierre aparece y se genera; el informe de avance, no desde Claude", () => {
    const entrega = tiposConPlantillas().find((t) => t.tipo === "delivery")!;
    expect(entrega.plantillas.find((p) => p.id === "entrega")).toMatchObject({ seGeneraDesdeClaude: true });
    expect(entrega.plantillas.find((p) => p.id === "informe-de-avance")).toMatchObject({ seGeneraDesdeClaude: false });
  });
});

describe("el buscador entiende nombres aproximados", () => {
  it("«diagnóstico de integraciones» lleva al Diseño de la integración (recomendado) y al Requerimiento técnico", () => {
    const r = buscarPlantillas("tráeme el template para diagnóstico de integraciones");
    expect(r[0]).toMatchObject({ tipo: "integration-design", plantilla: "diseno-integracion" });
    expect(r.slice(1, 4).map((x) => x.tipo)).toEqual(["tech-requirements", "tech-requirements", "tech-requirements"]);
  });

  it("otros nombres de todos los días", () => {
    expect(buscarPlantillas("template de kickoff recurrente")[0]).toMatchObject({ tipo: "kickoff", plantilla: "kickoff-recurrente" });
    expect(buscarPlantillas("plan de adopcion")[0]?.tipo).toBe("adoption-plan");
    expect(buscarPlantillas("campaña")[0]).toMatchObject({ plantilla: "planificacion-campana" });
    expect(buscarPlantillas("hoja de ruta con backlog")[0]).toMatchObject({ plantilla: "hoja-de-ruta-completa" });
    expect(buscarPlantillas("DIAGNOSTICO")[0]?.tipo).toBe("diagnosis");
  });

  it("«API» o «ERP» solos llevan a las de integración", () => {
    expect(buscarPlantillas("la plantilla de API")[0]?.tipo).toBe("integration-design");
    expect(buscarPlantillas("template para el ERP").slice(0, 4).map((x) => x.tipo)).toContain("tech-requirements");
  });

  it("lo que no se parece a nada: vacío", () => {
    expect(buscarPlantillas("xyzw qwerty")).toEqual([]);
    expect(buscarPlantillas("de la")).toEqual([]);
  });
});

describe("generar_documento acepta los nombres que devuelve plantillas", () => {
  it("por el nombre (con o sin tildes) o por el id", () => {
    const esencial = entregableDe("diagnosis")!.plantillas.find((p) => p.id === "diagnostico-esencial")!;
    expect(plantillaParaGenerar("diagnosis", esencial.nombre)).toEqual({ ok: true, id: "diagnostico-esencial" });
    expect(plantillaParaGenerar("diagnosis", "diagnostico ESENCIAL")).toEqual({ ok: true, id: "diagnostico-esencial" });
    expect(plantillaParaGenerar("diagnosis", "diagnostico-esencial")).toEqual({ ok: true, id: "diagnostico-esencial" });
  });

  it("el requerimiento técnico de siempre, por los dos nombres con que aparece («Integraciones» y «Requerimiento técnico»)", () => {
    expect(plantillaParaGenerar("tech-requirements", "Integraciones")).toEqual({ ok: true, id: "integraciones" });
    expect(plantillaParaGenerar("tech-requirements", "Requerimiento técnico")).toEqual({ ok: true, id: "integraciones" });
    expect(plantillaParaGenerar("tech-requirements", "Mapa de integración")).toMatchObject({ ok: false, texto: expect.stringContaining("+ Nuevo artefacto") });
  });

  it("una plantilla de otro tipo (que se crea en Nexus) lo dice; una que no existe, lista las que hay", () => {
    expect(plantillaParaGenerar("tech-requirements", "Diseño de la integración")).toMatchObject({ ok: false, texto: expect.stringContaining("+ Nuevo artefacto") });
    expect(plantillaParaGenerar("diagnosis", "Otra cosa")).toMatchObject({ ok: false, texto: expect.stringContaining("Las que hay") });
  });
});

describe("la herramienta", () => {
  const ctx = {} as Parameters<typeof PLANTILLAS.leer>[0];

  it("sin nombre, la lista; con nombre, la recomendada primero con sus secciones y cómo se crea", async () => {
    const lista = await PLANTILLAS.leer(ctx, {});
    expect(lista.ok && (lista.datos.tipos as unknown[]).length).toBe(tiposConPlantillas().length);
    const r = await PLANTILLAS.leer(ctx, { nombre: "diagnóstico de integraciones" });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const [primera, ...otras] = r.datos.plantillas as { masParecida?: boolean; recomendadaPorNexus: boolean; tipo: string; secciones?: { clave: string; loQuePide: string | null }[] }[];
    expect(primera).toMatchObject({ masParecida: true, recomendadaPorNexus: true, tipo: "Diseño de la integración" });
    expect(primera.secciones!.length).toBeGreaterThan(3);
    expect(primera.secciones!.some((s) => s.loQuePide)).toBe(true);
    // Solo la más parecida lleva sus secciones: la respuesta no pesa cuatro plantillas.
    expect(otras.every((o) => o.secciones === undefined)).toBe(true);
    expect(JSON.stringify(r.datos).length).toBeLessThan(20_000);
    expect(String(r.datos.comoSeCrea)).toContain("+ Nuevo artefacto");
    // «Más parecida» no es «recomendada»: una campaña no la recomienda Nexus.
    const campana = await PLANTILLAS.leer(ctx, { nombre: "campaña" });
    expect(campana.ok && (campana.datos.plantillas as { recomendadaPorNexus: boolean }[])[0].recomendadaPorNexus).toBe(false);
  });

  it("las plantillas HTML van aparte (solo las que tienen versión) y, pedidas por su nombre, solas", async () => {
    const lista = await PLANTILLAS.leer(ctx, {});
    expect(lista.ok && (lista.datos.plantillasHtml as { plantilla: string; version: number }[])).toEqual([
      expect.objectContaining({ plantilla: "diseno-de-integracion", version: 2 }),
    ]);
    const r = await PLANTILLAS.leer(ctx, { nombre: "plantilla del diseño de integraciones" });
    expect(r.ok && r.datos.plantillas).toBeUndefined();
    expect(r.ok && (r.datos.plantillasHtml as { plantilla: string }[]).map((p) => p.plantilla)).toEqual(["diseno-de-integracion"]);
  });
});

describe("leer_plantilla", () => {
  const ctx = {} as Parameters<typeof LEER_PLANTILLA.leer>[0];

  it("la primera parte trae las instrucciones, las secciones marcadas y los obligatorios, y dice que hay más", async () => {
    const r = await LEER_PLANTILLA.leer(ctx, { plantilla: "diseno-de-integracion" });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.datos).toMatchObject({ plantilla: "diseno-de-integracion", version: 2, parte: 1, de: 3, instrucciones: "Llénala así." });
    expect(r.datos.secciones).toEqual([
      { seccion: "portada", nombre: "Portada", vista: true },
      { seccion: "decisiones", nombre: "Decisiones", vista: false },
    ]);
    expect(r.datos.datosQueNoPuedenFaltar).toEqual([{ dato: "fecha", nombre: "la fecha comprometida" }]);
    expect(r.datos.html).toBe("a".repeat(20_000));
    expect(String(r.datos.siguiente)).toContain("parte 2");
  });

  it("las siguientes, solo su pedazo; la última no pide otra; juntas dan el HTML entero", async () => {
    const partes = await Promise.all([1, 2, 3].map((parte) => LEER_PLANTILLA.leer(ctx, { plantilla: "diseno-de-integracion", parte })));
    const datos = partes.map((p) => (p.ok ? p.datos : {}));
    expect(datos[1].instrucciones).toBeUndefined();
    expect(datos[2].siguiente).toBeUndefined();
    expect(datos.map((d) => d.html).join("")).toBe("a".repeat(20_000) + "b".repeat(20_000) + "c".repeat(5));
  });

  it("una parte que no existe lo dice, y una plantilla que no existe es «No existe.»", async () => {
    expect(await LEER_PLANTILLA.leer(ctx, { plantilla: "diseno-de-integracion", parte: 4 })).toEqual({ ok: false, texto: "Esa parte no existe. Tiene 3 partes." });
    expect(await LEER_PLANTILLA.leer(ctx, { plantilla: "otra" })).toEqual({ ok: false, texto: "No existe." });
  });
});
