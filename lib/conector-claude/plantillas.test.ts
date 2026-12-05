/**
 * lib/conector-claude/plantillas.test.ts — la herramienta `plantillas` del conector sale de lo MISMO que «+ Nuevo
 * artefacto» (no se desalinea), encuentra por nombres aproximados y `generar_documento` acepta sus nombres.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { plantillasDelTipo, tiposCreablesPorClase } from "@/lib/artefactos/tipos";
import { seccionesDeUnaCopia, templateDelTipo } from "@/lib/artefactos/catalogo";
import { entregableDe } from "@/lib/entregables/registro";
import { templateDeLaPlantilla } from "@/lib/entregables/plantillas";
import { buscarPlantillas, plantillaParaGenerar, seccionesDeLaPlantilla, tiposConPlantillas } from "./plantillas";
import { PLANTILLAS } from "./plantillas-server";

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
});
