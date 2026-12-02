/**
 * Las reglas de Elías del 2026-12-02 para los casos de uso que sugiere la preventa (Líneas Hospitalarias):
 * lib/casos-de-uso/reglas-de-la-sugerencia.ts y su uso en el agente que sugiere (agente-pedido.ts › leerLosCasos), la
 * lista de la escala (casosPorLaEscala) y la operación que aplica una versión nueva (contenido.ts › usar).
 */
import { describe, expect, it } from "vitest";
import type Anthropic from "@anthropic-ai/sdk";
import { CATALOGO_DE_CASOS, casoPorId } from "./catalogo";
import { casosParaLasAreas, titulosDelCaso } from "./en-la-preventa";
import {
  conElNombreDelVendedor,
  cupoDeCasos,
  esElDemoDeHubspot,
  esPasoDeOtroEnLaLista,
  herramientasNoHabladas,
  justificaConLaPropuesta,
  MAX_CASOS_DE_LA_PREVENTA,
  renombrarCaso,
  reunionesConElDemoPrimero,
  ROTULO_DEL_DEMO,
} from "./reglas-de-la-sugerencia";
import { REGLAS_DEL_TITULO } from "./orden";
import { leerLosCasos, pedidoDeCasos, type ContextoDeCasos } from "@/lib/exploraciones/agente-pedido";
import {
  aplicarOperaciones,
  contenidoVacio,
  idDelItem,
  propuestaVacia,
  type CasoDeUsoElegido,
  type DestinoDePropuesta,
  type EstadoDeExploracion,
  type ItemPropuesto,
  type Validez,
} from "@/lib/exploraciones/contenido";
import { VALIDADOR_ESTRICTO } from "@/lib/exploraciones/esquemas";

const AHORA = "2026-12-02T15:00:00.000Z";
const respuesta = (input: unknown) => ({ content: [{ type: "tool_use", id: "t", name: "proponer_casos", input }] }) as unknown as Anthropic.Messages.Message;

/** Un caso propio que devolvería el agente, con lo mínimo para quedar. */
const propio = (titulo: string, o: Record<string, unknown> = {}) => ({
  areaId: "1",
  catalogo: "",
  titulo,
  descripcion: "Ventas ve en una sola ficha lo que compra cada clínica.",
  razon: "Hoy la información de cada clínica vive en hojas de cálculo.",
  paso: 1,
  porQue: "Lo contaron en la reunión de diagnóstico.",
  capa: "proceso",
  ...o,
});

const CTX: ContextoDeCasos = {
  empresa: "Líneas Hospitalarias",
  edicion: "escala general",
  areas: [
    { id: "1", nombre: "Ventas", dimensiones: [{ id: "1.1", nombre: "Proceso" }] },
    { id: "2", nombre: "Marketing", dimensiones: [{ id: "2.1", nombre: "Proceso" }] },
    { id: "3", nombre: "Servicio", dimensiones: [{ id: "3.1", nombre: "Proceso" }] },
  ],
  exploracion: "Usan el ERP Seven para los pedidos. Se habló de conectarlo por su API.",
  yaEstan: [],
  descartados: [],
  catalogo: casosParaLasAreas(["1", "2", "3"]),
};

describe("el tope de 6 casos (regla 2)", () => {
  it("el cupo es lo que falta para 6, nunca negativo", () => {
    expect(MAX_CASOS_DE_LA_PREVENTA).toBe(6);
    expect(cupoDeCasos(0)).toBe(6);
    expect(cupoDeCasos(4)).toBe(2);
    expect(cupoDeCasos(6)).toBe(0);
    expect(cupoDeCasos(9)).toBe(0);
  });

  it("de una respuesta con más casos que el cupo, quedan solo los que caben", () => {
    const casos = ["Integrar", "Medir", "Ordenar", "Registrar", "Cotizar", "Atender", "Cobrar"].map((v, i) =>
      propio(`${v} lo de las clínicas en HubSpot`, { areaId: ["1", "2", "3"][i % 3], paso: i + 1 }),
    );
    expect(leerLosCasos(respuesta({ casos }), CTX, "r").items).toHaveLength(6);
    const conCuatro = leerLosCasos(respuesta({ casos }), { ...CTX, ocupados: 4 }, "r");
    expect(conCuatro.items).toHaveLength(2);
    expect(conCuatro.descartadas).toBe(5);
  });

  it("el pedido dice cuántos caben y que es un techo, no una meta", () => {
    const sistema = pedidoDeCasos({ ...CTX, ocupados: 5 }).system as string;
    expect(sistema).toContain("Como máximo 1 caso nuevo en total");
    expect(sistema).toContain("Es un techo, no una meta");
    expect(sistema).toContain("Nada de casos de relleno");
  });
});

describe("nada de herramientas que no se nombraron (regla 3)", () => {
  it("una app del marketplace o un conector que nadie nombró se detecta; si se nombró, no", () => {
    const loQueSeSabe = "Se habló de conectar el ERP Seven por su API.";
    expect(herramientasNoHabladas("Instalar la app del marketplace de Seven", loQueSeSabe)).toEqual(["marketplace", "app"]);
    expect(herramientasNoHabladas("Con un conector de Zapier", loQueSeSabe)).toEqual(["conector", "Zapier"]);
    expect(herramientasNoHabladas("Integrar los pedidos del ERP por API con un middleware", loQueSeSabe)).toEqual([]);
    expect(herramientasNoHabladas("Instalar la app del marketplace", "Ya usan la app del marketplace de Shopify")).toEqual([]);
    // «aplicación» sola no es una herramienta («la aplicación del proceso»): solo «aplicación de HubSpot/del marketplace».
    expect(herramientasNoHabladas("La aplicación del proceso comercial", "")).toEqual([]);
    // «app» sola es un canal que el cliente ya usa, no una herramienta inventada.
    expect(herramientasNoHabladas("Las conversaciones de la app de WhatsApp Business no quedan en HubSpot", "Atienden por WhatsApp.")).toEqual([]);
    expect(herramientasNoHabladas("Instalar la app de HubSpot para Seven", "")).toEqual(["app"]);
  });

  it("un caso propio con una app inventada se descarta", () => {
    const r = leerLosCasos(
      respuesta({ casos: [propio("Integrar el ERP Seven con HubSpot", { descripcion: "Con la app del marketplace, los pedidos de Seven llegan a HubSpot." })] }),
      CTX,
      "r",
    );
    expect(r.items).toHaveLength(0);
    expect(r.descartadas).toBe(1);
  });

  it("uno del catálogo vuelve al título y la descripción de su ficha", () => {
    const erp = casoPorId("integracion-erp")!;
    const r = leerLosCasos(
      respuesta({
        casos: [
          {
            ...propio("Integrar el ERP Seven con la app del marketplace"),
            catalogo: "integracion-erp",
            descripcion: "Una app del marketplace conecta Seven con HubSpot.",
          },
        ],
      }),
      CTX,
      "r",
    );
    expect(r.items).toHaveLength(1);
    const caso = r.items[0].valor as CasoDeUsoElegido;
    expect(caso.titulo).toBe(erp.titulo);
    expect(caso.tituloDelCatalogo).toBeUndefined();
    expect(caso.descripcion).toBe(erp.promesa);
  });

  it("el pedido lo dice, y los ejemplos del título ya no premian una app ni un paso suelto", () => {
    const sistema = pedidoDeCasos(CTX).system as string;
    expect(sistema).toContain("Nada de herramientas, apps del marketplace, conectores");
    expect(sistema).toContain("integración por API");
    expect(REGLAS_DEL_TITULO).not.toContain("- «Medir cuánto cuesta cada venta por canal»");
    expect(REGLAS_DEL_TITULO).toContain("por API");
  });
});

describe("sin razonamiento circular (regla 4)", () => {
  it("se detecta justificar con el presupuesto, la inversión o la propuesta que alguien aprueba", () => {
    expect(justificaConLaPropuesta("La junta necesita ver el costo por canal para aprobar el presupuesto.")).toBe(true);
    expect(justificaConLaPropuesta("Sirve para justificar esta inversión ante la gerencia.")).toBe(true);
    expect(justificaConLaPropuesta("Que el directorio apruebe esta propuesta.")).toBe(true);
    expect(justificaConLaPropuesta("Hoy nadie sabe qué canal trae a las clínicas que compran.")).toBe(false);
    expect(justificaConLaPropuesta("Controlar el presupuesto de cada campaña.")).toBe(false);
    // Necesidades reales del cliente, no razonamiento circular (revisión del 2026-12-02).
    expect(justificaConLaPropuesta("No pueden justificar la inversión en pauta.")).toBe(false);
    expect(justificaConLaPropuesta("Cada propuesta comercial la aprueba el gerente a mano.")).toBe(false);
  });

  it("un caso que se justifica así se descarta", () => {
    const r = leerLosCasos(
      respuesta({ casos: [propio("Medir cuánto cuesta cada venta por canal", { razon: "La junta aprueba el presupuesto de marketing con este dato." })] }),
      CTX,
      "r",
    );
    expect(r.items).toHaveLength(0);
  });
});

describe("un caso es un resultado; lo que es paso de otro va como actividad (regla 1)", () => {
  it("los tres pasos del catálogo apuntan a casos que requieren", () => {
    const conPaso = CATALOGO_DE_CASOS.filter((c) => c.esPasoDe?.length);
    expect(conPaso.map((c) => c.id).sort()).toEqual(["alinea-marketing-ventas", "atribucion", "playbooks-secuencias"]);
    for (const c of conPaso) {
      for (const id of c.esPasoDe!) {
        expect(casoPorId(id), `${c.id} → ${id}`).toBeDefined();
        expect(c.requiere ?? [], `${c.id} es paso de ${id}, que no está en requiere`).toContain(id);
      }
    }
  });

  it("con su caso en la lista es paso; sin él, puede ir solo", () => {
    const cadencia = casoPorId("playbooks-secuencias")!;
    expect(esPasoDeOtroEnLaLista(cadencia, new Set(["cat-sistematiza-ventas"]))).toBe(true);
    expect(esPasoDeOtroEnLaLista(cadencia, new Set(["sistematiza-ventas"]))).toBe(true);
    expect(esPasoDeOtroEnLaLista(cadencia, new Set(["cat-sistematiza-marketing"]))).toBe(false);
  });

  it("el agente no lo sugiere aparte si su caso viene en la misma respuesta o ya está en la lista", () => {
    const comercial = { ...propio("Estandarizar el proceso comercial de tus líneas hospitalarias"), catalogo: "sistematiza-ventas" };
    const cadencia = { ...propio("Automatizar la cadencia de seguimiento a clínicas e IPS", { paso: 2 }), catalogo: "playbooks-secuencias" };
    const juntos = leerLosCasos(respuesta({ casos: [cadencia, comercial] }), CTX, "r");
    expect(juntos.items.map((it) => (it.destino as { useCaseId: string }).useCaseId)).toEqual(["cat-sistematiza-ventas"]);
    const yaEsta = leerLosCasos(respuesta({ casos: [cadencia] }), { ...CTX, enLaLista: [{ id: "cat-sistematiza-ventas", titulo: "Estandarizar" }] }, "r");
    expect(yaEsta.items).toHaveLength(0);
    const sola = leerLosCasos(respuesta({ casos: [cadencia] }), CTX, "r");
    expect(sola.items).toHaveLength(1);
  });

  it("si su caso se cae por otra regla, el paso queda: no se pierden los dos", () => {
    const comercialCircular = {
      ...propio("Estandarizar el proceso comercial de tus líneas hospitalarias", { razon: "La junta aprueba el presupuesto con esto." }),
      catalogo: "sistematiza-ventas",
    };
    const cadencia = { ...propio("Automatizar la cadencia de seguimiento a clínicas e IPS", { paso: 2 }), catalogo: "playbooks-secuencias" };
    const r = leerLosCasos(respuesta({ casos: [comercialCircular, cadencia] }), CTX, "r");
    expect(r.items.map((it) => (it.destino as { useCaseId: string }).useCaseId)).toEqual(["cat-playbooks-secuencias"]);
  });

  it("el pedido lo explica con los tres ejemplos de Líneas Hospitalarias", () => {
    const sistema = pedidoDeCasos(CTX).system as string;
    expect(sistema).toContain("UN RESULTADO QUE EL CLIENTE COMPRA, CON UN EQUIPO QUE LO USA");
    expect(sistema).toMatch(/leads de Marketing a Ventas/);
    expect(sistema).toMatch(/cadencias o secuencias/);
  });
});

describe("el demo de HubSpot pesa más (regla 5)", () => {
  it("se reconoce por alguien de HubSpot entre los participantes o por «demo» en el título", () => {
    expect(esElDemoDeHubspot({ titulo: "Líneas Hospitalarias | Smarteam", participantes: ["ana@hubspot.com", "luis@lineas.co"] })).toBe(true);
    expect(esElDemoDeHubspot({ titulo: "Demo HubSpot - Líneas Hospitalarias" })).toBe(true);
    expect(esElDemoDeHubspot({ titulo: "Demostración de HubSpot Sales Hub" })).toBe(true);
    // «demo» sola no: la de otro producto no es lo que mostró HubSpot.
    expect(esElDemoDeHubspot({ titulo: "Demo del portal de Smarteam" })).toBe(false);
    expect(esElDemoDeHubspot({ titulo: "Diagnóstico de Ventas", participantes: ["luis@lineas.co"] })).toBe(false);
    expect(esElDemoDeHubspot({ titulo: "Democratizar los datos" })).toBe(false);
  });

  it("va primero aunque sea más viejo que las demás, y las otras siguen por fecha", () => {
    const reuniones = [
      { id: "d", titulo: "Demo HubSpot", fecha: "2026-08-24" },
      ...Array.from({ length: 7 }, (_, i) => ({ id: `r${i}`, titulo: `Seguimiento ${i}`, fecha: `2026-11-1${i}` })),
    ];
    const leidas = reunionesConElDemoPrimero(reuniones, new Map(), 6);
    expect(leidas).toHaveLength(6);
    expect(leidas[0]).toEqual({ reunion: reuniones[0], demo: true });
    expect(leidas.slice(1).map((x) => x.reunion.id)).toEqual(["r6", "r5", "r4", "r3", "r2"]);
    expect(reunionesConElDemoPrimero(reuniones.slice(1), new Map(), 6).every((x) => !x.demo)).toBe(true);
  });

  it("el agente que sugiere lee las reuniones y el pedido dice que el demo pesa más", () => {
    const p = pedidoDeCasos({ ...CTX, reuniones: `- ${ROTULO_DEL_DEMO} Demo HubSpot (24 ago 2026): les gustó el pipeline.` });
    expect(p.system as string).toContain("es el demo que HubSpot le hizo al prospecto");
    expect(p.messages[0].content as string).toContain("=== LAS REUNIONES DE LA PREVENTA");
    // Sin reuniones, ni el bloque ni la regla.
    expect(pedidoDeCasos(CTX).messages[0].content as string).not.toContain("=== LAS REUNIONES DE LA PREVENTA");
  });

  it("una herramienta nombrada en las reuniones sí vale", () => {
    const r = leerLosCasos(
      respuesta({ casos: [propio("Integrar los pedidos de Seven con HubSpot", { descripcion: "Con el conector de Seven, los pedidos llegan a la ficha." })] }),
      { ...CTX, reuniones: "- Diagnóstico (1 sep 2026): Seven ya tiene un conector para HubSpot." },
      "r",
    );
    expect(r.items).toHaveLength(1);
  });
});

describe("renombrar un caso (regla 6)", () => {
  const DEL_AGENTE: CasoDeUsoElegido = { titulo: "Integrar el ERP Seven con HubSpot", areaId: "1", descripcion: "d", razon: "r" };

  it("guarda el título de la primera vez y, en uno del catálogo, el del catálogo al lado", () => {
    const una = renombrarCaso(DEL_AGENTE, "  Integrar los pedidos de Seven por API ", AHORA)!;
    expect(una.titulo).toBe("Integrar los pedidos de Seven por API");
    expect(una.renombrado).toEqual({ antes: "Integrar el ERP Seven con HubSpot", en: AHORA });
    const dos = renombrarCaso(una, "Conectar Seven por API", AHORA)!;
    expect(dos.renombrado!.antes).toBe("Integrar el ERP Seven con HubSpot");
    expect(renombrarCaso(una, "Integrar los pedidos de Seven por API", AHORA)).toBeNull();
    expect(renombrarCaso(una, "   ", AHORA)).toBeNull();
    const delCatalogo = renombrarCaso<CasoDeUsoElegido>({ titulo: "Integrar tu ERP con HubSpot", areaId: "1" }, "Integrar Seven por API", AHORA, "Integrar tu ERP con HubSpot")!;
    expect(delCatalogo.tituloDelCatalogo).toBe("Integrar tu ERP con HubSpot");
  });

  it("el agente lo sigue viendo como el mismo caso, con los dos nombres", () => {
    const renombrado = renombrarCaso(DEL_AGENTE, "Conectar Seven por API", AHORA)!;
    expect(titulosDelCaso("ia-1", renombrado)).toEqual(expect.arrayContaining(["Conectar Seven por API", "Integrar el ERP Seven con HubSpot"]));
  });

  it("una versión nueva (la personalización) no le pisa el nombre; sin renombrar, sí trae el suyo", () => {
    const renombrado = renombrarCaso(DEL_AGENTE, "Conectar Seven por API", AHORA)!;
    const nueva: CasoDeUsoElegido = { ...DEL_AGENTE, personalizado: { en: AHORA, cambios: ["Sin importar datos."] } };
    expect(conElNombreDelVendedor(renombrado, nueva)).toMatchObject({ titulo: "Conectar Seven por API", renombrado: renombrado.renombrado, personalizado: nueva.personalizado });
    expect(conElNombreDelVendedor(DEL_AGENTE, nueva)).toBe(nueva);
    expect(conElNombreDelVendedor(undefined, nueva)).toBe(nueva);
  });

  it("de punta a punta: renombrar, usar la versión personalizada y deshacer el nombre", () => {
    const VALIDEZ: Validez = { dimensiones: new Set(["1.1"]), criterios: new Set(), areas: new Set(["1"]), ediciones: new Set(), escalaVersion: "9" };
    const quien = { por: "vendedor@smarteam.cr", en: AHORA };
    const destino: DestinoDePropuesta = { tipo: "casoDeUso", useCaseId: "ia-1" };
    const nueva: CasoDeUsoElegido = { ...DEL_AGENTE, personalizado: { en: AHORA, cambios: ["Sin importar datos."] } };
    const item: ItemPropuesto = { id: idDelItem(destino, nueva), destino, valor: nueva, fuentes: [], corridaId: "r", en: AHORA };
    const inicio: EstadoDeExploracion = {
      contenido: { ...contenidoVacio(), chequeo: { "1.1": { nivel: "I", fuente: "reunion" } }, casosDeUso: { "ia-1": DEL_AGENTE } },
      propuesta: { ...propuestaVacia(), items: [item] },
      areas: ["1"],
      edicion: null,
      perfilCierre: null,
      perfilDespues: null,
      responsableEmail: null,
      archivada: false,
    };
    const aplicar = (e: EstadoDeExploracion, ops: Parameters<typeof aplicarOperaciones>[1]) => {
      const r = aplicarOperaciones(e, ops, VALIDEZ, VALIDADOR_ESTRICTO, quien);
      if (!r.ok) throw new Error(r.error);
      return r.estado;
    };
    const renombrado = renombrarCaso(DEL_AGENTE, "Conectar Seven por API", AHORA)!;
    const e1 = aplicar(inicio, [{ op: "casoDeUso", useCaseId: "ia-1", valor: renombrado }]);
    expect(e1.contenido.casosDeUso["ia-1"].titulo).toBe("Conectar Seven por API");
    const e2 = aplicar(e1, [{ op: "usar", itemId: item.id, valor: nueva }]);
    expect(e2.contenido.casosDeUso["ia-1"]).toMatchObject({ titulo: "Conectar Seven por API", personalizado: nueva.personalizado });
    // Deshacer el nombre (Ctrl+Z) es escribir el caso de antes: vuelve el título del agente.
    const e3 = aplicar(e1, [{ op: "casoDeUso", useCaseId: "ia-1", valor: DEL_AGENTE }]);
    expect(e3.contenido.casosDeUso["ia-1"].titulo).toBe("Integrar el ERP Seven con HubSpot");
  });
});
