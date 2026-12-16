/**
 * lib/conector-claude/plantillas.test.ts — la herramienta `plantillas` del conector sale de lo MISMO que «+ Nuevo
 * artefacto» (no se desalinea), encuentra por nombres aproximados y `generar_documento` acepta sus nombres.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
// Una segunda plantilla HTML, solo para la prueba que la pide.
const masHtml = vi.hoisted(() => ({ lista: [] as unknown[] }));
// Las plantillas HTML viven en la base (lib/plantillas): acá, una fija. Una prueba unitaria nunca consulta la base.
vi.mock("@/lib/plantillas/plantillas-server", () => ({
  listarPlantillasHtml: async () => [
    { id: "p1", slug: "diseno-de-integracion", nombre: "Diseño de la integración", paraQue: "El mapa.", tipoArtefacto: "integration-design", vigente: { numero: 2, en: new Date(), por: "x" } },
    { id: "p2", slug: "sin-versiones", nombre: "Sin versiones", paraQue: "-", tipoArtefacto: "x", vigente: null },
    ...masHtml.lista,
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
import { buscarPlantillas, plantillaNuevaParaGenerar, plantillaParaGenerar, seCreaNuevaDesdeClaude, seccionesDeLaPlantilla, tiposConPlantillas } from "./plantillas";
import { ANTES_DE_TRAERLA, LEER_PLANTILLA, PLANTILLAS } from "./plantillas-server";
import { KIT_DE_INTERACCIONES } from "@/lib/plantillas/kit";
import { ANTES_DE_LLENARLA } from "./reuniones";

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
        if (p.seGeneraDesdeClaude && seCreaNuevaDesdeClaude(t.tipo, p.id)) {
          // Un documento nuevo (16 dic): por su nombre y por su id, y nunca la confunde con otra.
          generables++;
          for (const pedida of [p.nombre, p.id]) {
            expect(plantillaNuevaParaGenerar(pedida), `${t.tipo}/${pedida}`).toMatchObject({ tipo: { tipo: t.tipo }, plantilla: { id: p.id } });
          }
        } else if (p.seGeneraDesdeClaude) {
          generables++;
          expect(plantillaNuevaParaGenerar(p.id), `${t.tipo}/${p.id} es la del documento de siempre`).toBeNull();
          expect(plantillaParaGenerar(t.tipo, p.nombre), `${t.tipo}/${p.nombre}`).toEqual({ ok: true, id: p.id });
          expect(plantillaParaGenerar(t.tipo, p.id), `${t.tipo}/${p.id}`).toEqual({ ok: true, id: p.id });
        } else {
          expect(plantillaParaGenerar(t.tipo, p.nombre).ok, `${t.tipo}/${p.nombre}`).toBe(false);
        }
      }
    }
    expect(generables).toBeGreaterThan(5);
  });

  it("la Entrega del cierre se genera como el documento de siempre; el informe de avance, como un documento nuevo", () => {
    const entrega = tiposConPlantillas().find((t) => t.tipo === "delivery")!;
    expect(entrega.plantillas.find((p) => p.id === "entrega")).toMatchObject({ seGeneraDesdeClaude: true });
    expect(seCreaNuevaDesdeClaude("delivery", "entrega")).toBe(false);
    expect(entrega.plantillas.find((p) => p.id === "informe-de-avance")).toMatchObject({ seGeneraDesdeClaude: true });
    expect(seCreaNuevaDesdeClaude("delivery", "informe-de-avance")).toBe(true);
  });

  it("⭐ todas las plantillas de «+ Nuevo artefacto» se generan desde Claude, menos las que no son documentos del motor (16 dic)", () => {
    const fuera = tiposConPlantillas()
      .flatMap((t) => t.plantillas.filter((p) => !p.seGeneraDesdeClaude).map((p) => `${t.tipo}/${p.id}`))
      .sort();
    // La exploración y los cuestionarios tienen su herramienta; la Ejecución, su documento de siempre con su runner.
    expect(fuera).toEqual(["exploration/exploracion", "implementation/ejecucion", "questionnaires/cuestionarios"]);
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
    // El id con mayúsculas o tildes también (revisión del 9 dic: lo mandaba a «+ Nuevo artefacto»).
    expect(plantillaParaGenerar("diagnosis", "DIAGNOSTICO-ESENCIAL")).toEqual({ ok: true, id: "diagnostico-esencial" });
    expect(plantillaParaGenerar("diagnosis", "diagnóstico-esencial")).toEqual({ ok: true, id: "diagnostico-esencial" });
  });

  it("la plantilla de otro documento dice dónde se crea esa, con la misma regla que leer_plantilla", () => {
    const deOtro = plantillaParaGenerar("tech-requirements", "Diagnóstico esencial");
    expect(deOtro).toMatchObject({ ok: false, texto: expect.stringContaining("no de este documento") });
    expect(deOtro.ok ? "" : deOtro.texto).toContain("generar_documento");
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

  it("la frase de Elías (9 dic) trae también la plantilla HTML de ese tipo, y dice que el id del motor no sirve en leer_plantilla", async () => {
    const r = await PLANTILLAS.leer(ctx, { nombre: "tráeme el template para diagnóstico de integraciones" });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect((r.datos.plantillasHtml as { plantilla: string; idDelTipo: string }[]).map((p) => [p.plantilla, p.idDelTipo])).toEqual([["diseno-de-integracion", "integration-design"]]);
    expect((r.datos.plantillas as { idDelTipo: string }[])[0].idDelTipo).toBe("integration-design");
    const comoSeCrea = String(r.datos.comoSeCrea);
    expect(comoSeCrea).toContain('leer_plantilla (plantilla: "diseno-de-integracion")');
    expect(comoSeCrea).toContain("idDeLaPlantilla no sirve en leer_plantilla");
    // Lo del motor va como la otra forma, nombrada: nunca «no se genera desde Claude» pegado a la HTML (revisión del 9 dic).
    expect(comoSeCrea).not.toContain("todavía no se genera desde Claude");
    // Las dos formas, con cuál se publica al cliente, y que pregunte si no está claro (North Star, 11 dic).
    expect(comoSeCrea).toContain("el que se publica al cliente");
    expect(comoSeCrea).toContain("¿Lo hace el motor de Nexus");
    // Y lo que Claude haga con eso llega a la plantilla: la HTML que devolvió se lee.
    const leida = await LEER_PLANTILLA.leer(ctx, { plantilla: (r.datos.plantillasHtml as { plantilla: string }[])[0].plantilla });
    expect(leida.ok && leida.datos.instrucciones).toBe("Llénala así.");
  });

  it("un tipo sin plantilla HTML no la trae: el requerimiento técnico y el kickoff siguen como estaban", async () => {
    for (const nombre of ["requerimiento técnico", "template de kickoff"]) {
      const r = await PLANTILLAS.leer(ctx, { nombre });
      expect(r.ok && r.datos.plantillasHtml).toBeUndefined();
      expect(r.ok && String(r.datos.comoSeCrea)).not.toContain("leer_plantilla");
    }
  });
});

describe("antes de traer una plantilla, Claude pregunta para qué (9 dic)", () => {
  const ctx = {} as Parameters<typeof PLANTILLAS.leer>[0];

  it("lo lee donde decide traerla: la lista, la búsqueda por nombre, la de Elías y la descripción de leer_plantilla", async () => {
    expect(ANTES_DE_TRAERLA).toContain("¿La quieres ver como ejemplo, o la llenamos para un cliente? ¿Para cuál?");
    expect(ANTES_DE_TRAERLA).toContain("Si ya nombró la cuenta, no preguntes.");
    const lista = await PLANTILLAS.leer(ctx, {});
    expect(lista.ok && (lista.datos.plantillasHtml as { comoSeUsa: string }[])[0].comoSeUsa).toContain(ANTES_DE_TRAERLA);
    const porNombre = await PLANTILLAS.leer(ctx, { nombre: "diseño de la integración" });
    expect(porNombre.ok && String(porNombre.datos.nota)).toContain(ANTES_DE_TRAERLA);
    const deElias = await PLANTILLAS.leer(ctx, { nombre: "tráeme el template para diagnóstico de integraciones" });
    expect(deElias.ok && String(deElias.datos.comoSeCrea)).toContain(ANTES_DE_TRAERLA);
    expect(LEER_PLANTILLA.descripcion).toContain(ANTES_DE_TRAERLA);
  });
});

describe("antes de llenarla para un cliente, Claude pregunta qué reuniones usar (10 dic)", () => {
  const ctx = {} as Parameters<typeof PLANTILLAS.leer>[0];

  it("lo lee en la lista, la búsqueda por nombre, la de Elías, la descripción de leer_plantilla y lo que esta devuelve", async () => {
    const lista = await PLANTILLAS.leer(ctx, {});
    expect(lista.ok && (lista.datos.plantillasHtml as { comoSeUsa: string }[])[0].comoSeUsa).toContain(ANTES_DE_LLENARLA);
    const porNombre = await PLANTILLAS.leer(ctx, { nombre: "diseño de la integración" });
    expect(porNombre.ok && String(porNombre.datos.nota)).toContain(ANTES_DE_LLENARLA);
    const deElias = await PLANTILLAS.leer(ctx, { nombre: "tráeme el template para diagnóstico de integraciones" });
    expect(deElias.ok && String(deElias.datos.comoSeCrea)).toContain(ANTES_DE_LLENARLA);
    expect(LEER_PLANTILLA.descripcion).toContain(ANTES_DE_LLENARLA);
    // En la primera parte, antes de las instrucciones de la plantilla; en las siguientes no se repite.
    const primera = await LEER_PLANTILLA.leer(ctx, { plantilla: "diseno-de-integracion" });
    expect(primera.ok && primera.datos.antesDeLlenarla).toBe(ANTES_DE_LLENARLA);
    expect(primera.ok && Object.keys(primera.datos).indexOf("antesDeLlenarla")).toBeLessThan(primera.ok ? Object.keys(primera.datos).indexOf("instrucciones") : -1);
    const segunda = await LEER_PLANTILLA.leer(ctx, { plantilla: "diseno-de-integracion", parte: 2 });
    expect(segunda.ok && segunda.datos).not.toHaveProperty("antesDeLlenarla");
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

  it("las siguientes, solo su pedazo; la última no pide otra; juntas dan el HTML entero, con el kit de Nexus al final", async () => {
    const partes = await Promise.all([1, 2, 3].map((parte) => LEER_PLANTILLA.leer(ctx, { plantilla: "diseno-de-integracion", parte })));
    const datos = partes.map((p) => (p.ok ? p.datos : {}));
    expect(datos[1].instrucciones).toBeUndefined();
    expect(datos[2].siguiente).toBeUndefined();
    // 9 dic: sin el kit adentro, las pestañas no andaban en la vista previa de Claude (ahí nadie lo inyecta).
    expect(datos.map((d) => d.html).join("")).toBe("a".repeat(20_000) + "b".repeat(20_000) + "c".repeat(5) + `<script data-kit-de-nexus>${KIT_DE_INTERACCIONES}</script>`);
  });

  it("le dice a Claude que el script del kit va tal cual", async () => {
    const r = await LEER_PLANTILLA.leer(ctx, { plantilla: "diseno-de-integracion" });
    expect(r.ok && String((r.datos.interacciones as { script: string }).script)).toContain("déjalo tal cual");
    expect(LEER_PLANTILLA.descripcion).toContain("script del kit de Nexus");
  });

  it("una parte que no existe lo dice", async () => {
    expect(await LEER_PLANTILLA.leer(ctx, { plantilla: "diseno-de-integracion", parte: 4 })).toEqual({ ok: false, texto: "Esa parte no existe. Tiene 3 partes." });
  });

  // 9 dic: Claude le pasó el id del motor («diseno-integracion») y recibió «No existe.», la respuesta de una cuenta ajena.
  // Ahora la guía va como respuesta correcta (Conexiones con Claude no la cuenta como una falla).
  const guia = async (plantilla: string) => {
    const r = await LEER_PLANTILLA.leer(ctx, { plantilla });
    expect(r.ok && r.datos).toMatchObject({ encontrada: false, buscada: plantilla });
    return r.ok ? String(r.datos.queHacer) : "";
  };

  it("el id del motor, su tipo o la HTML escrita de otra forma responden con el slug que sí sirve", async () => {
    for (const pedida of ["diseno-integracion", "integration-design", "Diseño de la integración", "diseno_de_integracion", "Diseno-Integraciones"]) {
      expect(await guia(pedida)).toContain('leer_plantilla (plantilla: "diseno-de-integracion")');
    }
    expect(await guia("integration-design")).toContain("motor de Nexus");
    // Claude está por traerla: la guía le recuerda preguntar para qué.
    expect(await guia("diseno-integracion")).toContain(ANTES_DE_TRAERLA.replace(/\.$/, ""));
  });

  it("una plantilla o un tipo del motor sin HTML dice cómo se crea, y que se genera desde Claude si es así", async () => {
    // El tipo, por su id: el Diagnóstico se genera desde Claude.
    const diagnostico = await guia("diagnosis");
    expect(diagnostico).toContain("generar_documento");
    expect(diagnostico).toContain("«+ Nuevo artefacto»");
    // Una plantilla por el nombre que da `plantillas` (la misma búsqueda que generar_documento).
    expect(await guia("Kickoff de servicio recurrente")).toContain("generar_documento");
    // La Entrega se genera desde Claude y «+ Nuevo artefacto» no la ofrece: no se manda a buscarla ahí.
    const entrega = await guia("entrega");
    expect(entrega).toContain("generar_documento");
    expect(entrega).not.toContain("«+ Nuevo artefacto»");
  });

  it("«integraciones» no se contradice: las dos herramientas mandan a la misma plantilla HTML (una sola regla)", async () => {
    const r = await PLANTILLAS.leer({} as Parameters<typeof PLANTILLAS.leer>[0], { nombre: "integraciones" });
    const slugs = r.ok ? (r.datos.plantillasHtml as { plantilla: string }[]).map((p) => p.plantilla) : [];
    expect(slugs).toEqual(["diseno-de-integracion"]);
    expect(await guia("integraciones")).toContain(`leer_plantilla (plantilla: "${slugs[0]}")`);
  });

  it("con más de una plantilla HTML, la guía que nombra una dice también las otras", async () => {
    masHtml.lista.push({ id: "p3", slug: "plan-de-adopcion", nombre: "Plan de adopción", paraQue: "-", tipoArtefacto: "adoption-plan", vigente: { numero: 1, en: new Date(), por: "x" } });
    try {
      const t = await guia("diseno-integracion");
      expect(t).toContain('leer_plantilla (plantilla: "diseno-de-integracion")');
      expect(t).toContain('Las otras plantillas HTML: "plan-de-adopcion" («Plan de adopción»)');
    } finally {
      masHtml.lista.length = 0;
    }
  });

  it("lo que no es nada da las HTML que hay", async () => {
    expect(await guia("otra")).toBe(
      'No hay una plantilla HTML «otra». Las plantillas HTML que hay: "diseno-de-integracion" («Diseño de la integración»). Los demás documentos se crean con el motor de Nexus: la herramienta plantillas dice cuáles hay y cómo se crea cada uno.',
    );
  });
});
