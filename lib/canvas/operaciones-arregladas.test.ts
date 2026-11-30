/**
 * lib/canvas/operaciones-arregladas.test.ts — LOS CUATRO FALLOS DE PRODUCCIÓN, COMO TESTS.
 *
 * El 2026-08-22 Elías probó el chat sobre varios canvas y cada pedido falló al aplicar. Los cuatro
 * síntomas eran distintos y la causa era casi siempre la misma: el vocabulario no podía expresar
 * lo que se le pedía, y lo decía tarde —después de que la persona aprobó— o no lo decía en
 * absoluto.
 *
 * Cada `describe` de acá es uno de esos pedidos, con el error textual que se vio en pantalla.
 * Si alguno vuelve a ponerse rojo, es que el chat volvió a prometer algo que no puede cumplir.
 */
import { describe, it, expect } from "vitest";
import {
  aplicarOperacionesDeDocumento,
  describirOperacionesDeDocumento,
  prepararOperacionesDeDocumento,
  validarOperacionDeDocumento,
  verificarOperacionesDeDocumento,
  type SeccionActual,
} from "./operaciones-de-documento";
import { USE_CASES_DEF } from "@/components/landing/configs/shared-sections.defs";

const TODO_PERMITIDO = { puedeOcultar: true, puedeCrear: true };

/** El cuadro «Del hoy al nuevo sistema» del kickoff, con su schema REAL (dos listas de textos). */
const COMPARACION: SeccionActual = {
  id: "s1",
  key: "hoy_vs_sistema",
  label: "Del hoy al nuevo sistema",
  data: { subhead: "De tres herramientas a una", hoy: ["Todo en Excel"], conSistema: ["Un solo sistema"] },
  schema: {
    type: "object",
    properties: {
      subhead: { type: "string" },
      hoy: { type: "array", items: { type: "string" } },
      conSistema: { type: "array", items: { type: "string" } },
    },
  },
  oculta: false,
  esCreada: false,
  movible: true,
  rotulosDeListas: { hoy: "Hoy", conSistema: "Con el sistema" },
};

/** «El plan, cumplido» de Entrega, con su schema REAL: la lista se llama `metrics`, no `items`. */
const CUMPLIMIENTO: SeccionActual = {
  id: "s2",
  key: "cumplimiento",
  label: "El plan, cumplido",
  data: {
    metrics: [
      { value: "1 de 10", label: "Fases del plan cerradas" },
      { value: "33 de 94", label: "Tareas completadas" },
    ],
  },
  schema: {
    type: "object",
    properties: {
      metrics: {
        type: "array",
        items: { type: "object", properties: { value: { type: "string" }, label: { type: "string" } } },
      },
    },
  },
  oculta: false,
  esCreada: false,
  movible: true,
};

describe("① «agregá 2 ítems más a cada lado» — la comparación del kickoff", () => {
  /* Lo que pasó: 4 cambios acordados, 0 aplicados.
     «texto» no es un campo de esa lista · «sistema» no es una lista de esa sección */

  it("⭐ agregar a una lista de TEXTOS ahora se puede — antes era imposible por construcción", () => {
    /* El ejecutor asumía que toda lista era de objetos: los campos permitidos salían de
       `items.properties`, que en una lista de textos no existe. Con cualquier `valores` rechazaba;
       con `valores:{}` metía un objeto vacío en el array de strings y el motor lo borraba al
       pintar, en silencio, mientras el chat decía «aplicado».
       La edición que lo pone en rojo: borrar la rama `items?.type === "string"`. */
    const r = aplicarOperacionesDeDocumento(
      [COMPARACION],
      [
        { op: "seccion.item.agregar", key: "hoy_vs_sistema", lista: "hoy", valor: "Sin trazabilidad" },
        { op: "seccion.item.agregar", key: "hoy_vs_sistema", lista: "conSistema", valor: "Todo auditable" },
      ],
      TODO_PERMITIDO,
    );
    expect(r.rechazadas, JSON.stringify(r.rechazadas)).toHaveLength(0);
    const escrito = r.plan.find((e) => e.tipo === "data");
    const data = escrito && escrito.tipo === "data" ? (escrito.data as Record<string, string[]>) : null;
    expect(data?.hoy).toEqual(["Todo en Excel", "Sin trazabilidad"]);
    expect(data?.conSistema).toEqual(["Un solo sistema", "Todo auditable"]);
  });

  it("⛔ y nunca inserta un objeto vacío: `valores` sobre una lista de textos se rechaza diciendo cómo", () => {
    const r = aplicarOperacionesDeDocumento(
      [COMPARACION],
      [{ op: "seccion.item.agregar", key: "hoy_vs_sistema", lista: "hoy", valores: { texto: "X" } }],
      TODO_PERMITIDO,
    );
    expect(r.rechazadas).toHaveLength(1);
    expect(r.rechazadas[0].motivo).toContain("lista de textos");
    expect(r.rechazadas[0].motivo, "el motivo tiene que decir DÓNDE va el texto").toContain("valor");
  });

  it("⭐ la línea dice A CUÁL columna va el bullet, con el nombre que se lee en pantalla", () => {
    /* Pedido explícito de Elías: «me especifique cuáles van en una lista y cuáles en otra (hoy vs
       con el sistema)». Con las keys crudas, los dos renglones se leían igual.
       La edición que lo pone en rojo: volver a interpolar `o.lista` pelado. */
    const [uno, dos] = describirOperacionesDeDocumento(
      [COMPARACION],
      [
        { op: "seccion.item.agregar", key: "hoy_vs_sistema", lista: "hoy", valor: "Sin trazabilidad" },
        { op: "seccion.item.agregar", key: "hoy_vs_sistema", lista: "conSistema", valor: "Todo auditable" },
      ],
    );
    expect(uno).toContain("«Hoy»");
    expect(dos).toContain("«Con el sistema»");
    expect(uno, "la key cruda no se le muestra a nadie").not.toContain("conSistema");
  });
});

describe("② «borrá lo de 1 de 10 fases» — «Se quita «undefined» de items»", () => {
  it("⭐⭐ el ancla la calcula la app: borrar sin que el modelo la emita AHORA funciona", () => {
    /* ⛔ Era el bug más grave: el tipo exigía `ancla`, la herramienta del modelo no la declaraba, y
       nadie la calculaba. `item.borrar` e `item.mover` se rechazaban SIEMPRE, en los diez
       documentos, con un mensaje que culpaba a un reordenamiento que nunca pasó.
       La edición que lo pone en rojo: sacar el enriquecimiento de `prepararOperacionesDeDocumento`. */
    const prep = prepararOperacionesDeDocumento(
      [CUMPLIMIENTO],
      [{ op: "seccion.item.borrar", key: "cumplimiento", lista: "metrics", posicion: 0 }],
      TODO_PERMITIDO,
    );
    expect(prep.rechazadas, JSON.stringify(prep.rechazadas)).toHaveLength(0);
    expect(prep.aceptadas[0], "la app tiene que haber puesto el ancla").toHaveProperty("ancla");

    const r = aplicarOperacionesDeDocumento([CUMPLIMIENTO], prep.aceptadas, TODO_PERMITIDO);
    expect(r.rechazadas, "y con el ancla puesta el editor la acepta").toHaveLength(0);
  });

  it("⛔ ninguna línea puede volver a decir «undefined»", () => {
    /* Se leyó tal cual en pantalla: «Se quita «undefined» de items de «El plan, cumplido»».
       La edición que lo pone en rojo: interpolar `o.ancla` sin respaldo. */
    const lineas = describirOperacionesDeDocumento(
      [CUMPLIMIENTO],
      [
        { op: "seccion.item.borrar", key: "cumplimiento", lista: "metrics", posicion: 0 },
        { op: "seccion.item.mover", key: "cumplimiento", lista: "metrics", posicion: 0, a: 1 },
        { op: "seccion.campo", key: "cumplimiento", campo: "metrics.0.label" } as never,
      ],
    );
    for (const l of lineas) expect(l, l).not.toContain("undefined");
    /* ⚠ ACTUALIZADO 2026-08-23, con el motivo. Sin ancla, la línea ya no cae directo a «el ítem
       N»: primero LEE el texto que hoy está en esa posición, que es lo que una persona necesita
       para decidir. El respaldo por posición sigue existiendo y es lo que se prueba abajo — pero
       solo cuando la posición no resuelve, que es cuando de verdad no hay nada que nombrar.
       Lo que este test protege no cambió: ninguna línea puede decir «undefined». */
    expect(lineas[0], "la línea nombra el ítem por su texto vivo").toContain("«1 de 10»");
    expect(
      describirOperacionesDeDocumento(
        [CUMPLIMIENTO],
        [{ op: "seccion.item.borrar", key: "cumplimiento", lista: "metrics", posicion: 99 }],
      )[0],
      "sin texto que leer, la línea cae a la posición en vez de a `undefined`",
    ).toContain("ítem 100");
  });

  it("⭐ el nombre equivocado de una lista se descubre ANTES de acordar, no al aplicar", () => {
    /* «items» no es una lista de esa sección → la persona aprobó cuatro renglones y recién ahí se
       enteró. Con el dry-run, la operación ni siquiera llega a la cajita.
       La edición que lo pone en rojo: sacar el dry-run de `prepararOperacionesDeDocumento`. */
    const prep = prepararOperacionesDeDocumento(
      [CUMPLIMIENTO],
      [{ op: "seccion.item.borrar", key: "cumplimiento", lista: "items", posicion: 0 }],
      TODO_PERMITIDO,
    );
    expect(prep.aceptadas).toHaveLength(0);
    expect(prep.rechazadas[0].motivo).toContain("no es una lista de esa sección");
  });
});

describe("lo degenerado no entra al acuerdo", () => {
  it("⛔ una operación sin sus campos se rechaza con lo que le falta", () => {
    /* La herramienta declara `required: ["op"]`, así que `{op:"seccion.item.borrar"}` es una
       entrada válida para Anthropic: entraba al acuerdo, se persistía en el hilo y se pintaba
       como un cambio aprobable. La edición que lo pone en rojo: sacar una fila de la tabla. */
    expect(validarOperacionDeDocumento({ op: "seccion.item.borrar" })).toMatchObject({ ok: false });
    expect(validarOperacionDeDocumento({ op: "seccion.campo", key: "x", campo: "intro" })).toMatchObject({
      ok: false,
    });
    expect(validarOperacionDeDocumento({ op: "fase.duracion", key: "x" })).toMatchObject({
      ok: false,
      motivo: expect.stringContaining("no es una operación de documento"),
    });
  });

  it("un campo de texto SÍ puede quedar vacío a propósito — borrar una bajada es un cambio", () => {
    expect(
      validarOperacionDeDocumento({ op: "seccion.campo", key: "x", campo: "subhead", valor: "" }),
    ).toMatchObject({ ok: true });
  });

  it("⛔ vaciar una sección que se dibuja desde el proyecto se rechaza, no escribe una string", () => {
    /* Con schema sin properties, el molde caía al `return ""` y se guardaba la STRING VACÍA como
       data de la sección: data corrupta que los normalizadores tapan al pintar.
       La edición que lo pone en rojo: sacar el chequeo del molde. */
    const derivada: SeccionActual = {
      id: "s3", key: "cronograma", label: "El plan", data: {}, schema: {},
      oculta: false, esCreada: false, movible: true,
    };
    const r = aplicarOperacionesDeDocumento([derivada], [{ op: "seccion.vaciar", key: "cronograma" }], TODO_PERMITIDO);
    expect(r.plan).toHaveLength(0);
    expect(r.rechazadas[0].motivo).toContain("se dibuja desde el proyecto");
  });
});

/**
 * «Casos de uso incluidos» de la propuesta de Líneas Hospitalarias, 2026-11-30. Elías le pidió al chat
 * «rellena esta sección con la info» y la respuesta fue, textual: «No registré 18 de los cambios:
 * «items.0.hacemos» no es una lista de esa sección · «items.0.logras» no es una lista de esa sección …».
 * La ruta era la correcta: el ejecutor solo sabía llegar a listas de primer nivel.
 * La edición que lo pone en rojo: volver a leer la lista con `data[o.lista]`.
 */
describe("las listas adentro de un ítem se llenan por su ruta", () => {
  const CASOS: SeccionActual = {
    id: "s9",
    key: "casos_de_uso",
    label: "Casos de uso incluidos",
    // Generada antes del deploy: los casos todavía no traen sus listas.
    data: {
      items: [
        { title: "Estandarizar el proceso comercial", detail: "Un mismo proceso.", price: "10,500,650" },
        { title: "Montar el proceso de marketing", detail: "Sabes de dónde viene cada lead.", price: "" },
      ],
    },
    schema: USE_CASES_DEF.schema,
    oculta: false,
    esCreada: false,
    movible: true,
  };
  const LOTE = [
    { op: "seccion.item.agregar", key: "casos_de_uso", lista: "items.0.hacemos", valor: "Mapear el proceso de ventas actual" },
    { op: "seccion.item.agregar", key: "casos_de_uso", lista: "items.0.hacemos", valor: "Diseñar el proceso de ventas en HubSpot" },
    { op: "seccion.item.agregar", key: "casos_de_uso", lista: "items.0.logras", valor: "Ningún lead se pierde." },
    { op: "seccion.item.agregar", key: "casos_de_uso", lista: "items.1.logras", valor: "Sabes cuánto te cuesta cada canal." },
  ];

  it("⭐ el dry-run las acepta y aplicarlas escribe cada lista en su caso", () => {
    const prep = prepararOperacionesDeDocumento([CASOS], LOTE, TODO_PERMITIDO);
    expect(prep.rechazadas.map((r) => r.motivo).join(" · ")).not.toContain("no es una lista de esa sección");
    expect(prep.aceptadas).toHaveLength(4);
    const r = aplicarOperacionesDeDocumento([CASOS], prep.aceptadas, TODO_PERMITIDO);
    expect(r.rechazadas, JSON.stringify(r.rechazadas)).toHaveLength(0);
    const escrito = r.plan.find((e) => e.tipo === "data");
    const items = (escrito && escrito.tipo === "data" ? (escrito.data as { items: Record<string, unknown>[] }) : null)?.items;
    expect(items?.[0].hacemos).toEqual(["Mapear el proceso de ventas actual", "Diseñar el proceso de ventas en HubSpot"]);
    expect(items?.[0].logras).toEqual(["Ningún lead se pierde."]);
    expect(items?.[1].logras).toEqual(["Sabes cuánto te cuesta cada canal."]);
    // Lo demás del caso no se toca, y el original tampoco (el ejecutor trabaja sobre una copia).
    expect(items?.[0].price).toBe("10,500,650");
    expect(((CASOS.data as { items: Record<string, unknown>[] }).items)[0]).not.toHaveProperty("hacemos");
  });

  it("quitar y mover también llegan a la lista anidada, y la línea la nombra por su campo y su caso", () => {
    const conListas: SeccionActual = {
      ...CASOS,
      data: { items: [{ title: "Caso", detail: "", price: "", hacemos: ["Uno", "Dos", "Tres"] }] },
    };
    const prep = prepararOperacionesDeDocumento(
      [conListas],
      [
        { op: "seccion.item.borrar", key: "casos_de_uso", lista: "items.0.hacemos", posicion: 1 },
        { op: "seccion.item.mover", key: "casos_de_uso", lista: "items.0.hacemos", posicion: 2, a: 0 },
      ],
      TODO_PERMITIDO,
    );
    expect(prep.rechazadas, JSON.stringify(prep.rechazadas)).toHaveLength(0);
    const r = aplicarOperacionesDeDocumento([conListas], prep.aceptadas, TODO_PERMITIDO);
    const escrito = r.plan.find((e) => e.tipo === "data");
    const items = (escrito && escrito.tipo === "data" ? (escrito.data as { items: Record<string, unknown>[] }) : null)?.items;
    expect(items?.[0].hacemos).toEqual(["Tres", "Uno"]);
    const [linea] = describirOperacionesDeDocumento([conListas], prep.aceptadas);
    expect(linea).toContain("«Dos»");
    // El caso se nombra por su título: aprobar dieciocho líneas con «ítem 1» no es decidir.
    expect(linea).toContain("de «Caso»");
    expect(linea).not.toContain("items.0.hacemos");
  });

  it("⛔ si el mismo pedido quita un caso, lo agregado al siguiente sigue a SU caso, no a su número", () => {
    /* «quita el primer caso y agrega X a Qué hacemos del segundo»: el modelo nombra `items.1` contra
       el documento de antes; borrado el primero, ese número ya es el tercero. Antes caía ahí, en
       silencio. La edición que lo pone en rojo: sacar `reubicarLista` del ejecutor. */
    const tres: SeccionActual = {
      ...CASOS,
      data: { items: [{ title: "Uno", detail: "", price: "" }, { title: "Dos", detail: "", price: "" }, { title: "Tres", detail: "", price: "" }] },
    };
    const prep = prepararOperacionesDeDocumento(
      [tres],
      [
        { op: "seccion.item.borrar", key: "casos_de_uso", lista: "items", posicion: 0 },
        { op: "seccion.item.agregar", key: "casos_de_uso", lista: "items.1.hacemos", valor: "Para el dos" },
      ],
      TODO_PERMITIDO,
    );
    expect(prep.rechazadas, JSON.stringify(prep.rechazadas)).toHaveLength(0);
    const r = aplicarOperacionesDeDocumento([tres], prep.aceptadas, TODO_PERMITIDO);
    const escrito = r.plan.find((e) => e.tipo === "data");
    const items = (escrito && escrito.tipo === "data" ? (escrito.data as { items: Record<string, unknown>[] }) : null)?.items;
    expect(items?.map((i) => i.title)).toEqual(["Dos", "Tres"]);
    expect(items?.[0].hacemos).toEqual(["Para el dos"]);
    expect(items?.[1]).not.toHaveProperty("hacemos");
  });

  it("⛔ si alguien reordena o quita el caso entre acordar y aplicar, lo sigue o se rechaza, nunca cae en otro", () => {
    const prep = prepararOperacionesDeDocumento(
      [CASOS],
      [{ op: "seccion.item.agregar", key: "casos_de_uso", lista: "items.0.hacemos", valor: "Mapear" }],
      TODO_PERMITIDO,
    );
    const [a, b] = (CASOS.data as { items: Record<string, unknown>[] }).items;
    const reordenada: SeccionActual = { ...CASOS, data: { items: [b, a] } };
    const r = aplicarOperacionesDeDocumento([reordenada], prep.aceptadas, TODO_PERMITIDO);
    const escrito = r.plan.find((e) => e.tipo === "data");
    const items = (escrito && escrito.tipo === "data" ? (escrito.data as { items: Record<string, unknown>[] }) : null)?.items;
    expect(items?.[1].hacemos).toEqual(["Mapear"]);
    expect(items?.[0]).not.toHaveProperty("hacemos");
    const sinElCaso: SeccionActual = { ...CASOS, data: { items: [b] } };
    const r2 = aplicarOperacionesDeDocumento([sinElCaso], prep.aceptadas, TODO_PERMITIDO);
    expect(r2.rechazadas[0]?.motivo).toContain("ya no está donde estaba");
  });

  const itemsEscritos = (r: ReturnType<typeof aplicarOperacionesDeDocumento>) => {
    const e = r.plan.find((x) => x.tipo === "data");
    return (e && e.tipo === "data" ? (e.data as { items: Record<string, unknown>[] }) : null)?.items;
  };

  it("crear un caso arriba y llenarle la lista en el mismo pedido llena el NUEVO", () => {
    const prep = prepararOperacionesDeDocumento(
      [CASOS],
      [
        { op: "seccion.item.agregar", key: "casos_de_uso", lista: "items", posicion: 0, valores: { title: "Nuevo" } },
        { op: "seccion.item.agregar", key: "casos_de_uso", lista: "items.0.hacemos", valor: "Para el nuevo" },
      ],
      TODO_PERMITIDO,
    );
    expect(prep.rechazadas, JSON.stringify(prep.rechazadas)).toHaveLength(0);
    const items = itemsEscritos(aplicarOperacionesDeDocumento([CASOS], prep.aceptadas, TODO_PERMITIDO));
    expect(items?.[0].title).toBe("Nuevo");
    expect(items?.[0].hacemos).toEqual(["Para el nuevo"]);
    expect(items?.[1]).not.toHaveProperty("hacemos");
  });

  it("renombrar el caso y llenarle la lista en el mismo pedido entra, y al releer no avisa en falso", () => {
    const prep = prepararOperacionesDeDocumento(
      [CASOS],
      [
        { op: "seccion.campo", key: "casos_de_uso", campo: "items.0.title", valor: "Otro título" },
        { op: "seccion.item.agregar", key: "casos_de_uso", lista: "items.0.hacemos", valor: "Mapear" },
      ],
      TODO_PERMITIDO,
    );
    expect(prep.rechazadas, JSON.stringify(prep.rechazadas)).toHaveLength(0);
    const r = aplicarOperacionesDeDocumento([CASOS], prep.aceptadas, TODO_PERMITIDO);
    const items = itemsEscritos(r);
    expect(items?.[0]).toMatchObject({ title: "Otro título", hacemos: ["Mapear"] });
    expect(verificarOperacionesDeDocumento([{ ...CASOS, data: { items } }], prep.aceptadas)).toEqual([]);
  });

  it("la línea nombra el caso al que VA el cambio, aunque alguien haya reordenado antes de aprobar", () => {
    const prep = prepararOperacionesDeDocumento(
      [CASOS],
      [{ op: "seccion.item.agregar", key: "casos_de_uso", lista: "items.0.hacemos", valor: "Mapear" }],
      TODO_PERMITIDO,
    );
    const [a, b] = (CASOS.data as { items: Record<string, unknown>[] }).items;
    const [linea] = describirOperacionesDeDocumento([{ ...CASOS, data: { items: [b, a] } }], prep.aceptadas);
    expect(linea).toContain("de «Estandarizar el proceso comercial»");
  });

  it("⛔ un espacio de más en el nombre de la lista no esquiva el «solo corregir»", () => {
    const soloCorregir: SeccionActual = { ...CASOS, listasSoloEdicion: ["items.0.hacemos"] };
    const r = aplicarOperacionesDeDocumento(
      [soloCorregir],
      [{ op: "seccion.item.agregar", key: "casos_de_uso", lista: " items.0.hacemos ", valor: "x" }],
      TODO_PERMITIDO,
    );
    expect(r.rechazadas[0]?.motivo).toContain("no se le agregan ítems");
  });

  it("al releer, una lista anidada que no quedó se avisa en vez de callarse", () => {
    const [o] = prepararOperacionesDeDocumento(
      [CASOS],
      [{ op: "seccion.item.agregar", key: "casos_de_uso", lista: "items.0.hacemos", valor: "Mapear" }],
      TODO_PERMITIDO,
    ).aceptadas;
    expect(verificarOperacionesDeDocumento([CASOS], [o])[0]).toContain("no quedó");
  });

  it("⛔ una lista anidada que no existe se sigue rechazando: ni un campo inventado ni un caso que no está", () => {
    const prep = prepararOperacionesDeDocumento(
      [CASOS],
      [
        { op: "seccion.item.agregar", key: "casos_de_uso", lista: "items.0.inventada", valor: "x" },
        { op: "seccion.item.agregar", key: "casos_de_uso", lista: "items.0.title", valor: "x" },
        { op: "seccion.item.agregar", key: "casos_de_uso", lista: "items.7.hacemos", valor: "x" },
      ],
      TODO_PERMITIDO,
    );
    expect(prep.aceptadas).toHaveLength(0);
    expect(prep.rechazadas.map((r) => r.motivo)).toEqual([
      "«items.0.inventada» no es una lista de esa sección",
      "«items.0.title» no es una lista de esa sección",
      "«items.7.hacemos» está adentro de un ítem que no existe",
    ]);
  });
});
