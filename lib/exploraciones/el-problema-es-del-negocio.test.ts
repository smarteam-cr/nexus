/**
 * lib/exploraciones/el-problema-es-del-negocio.test.ts — el diagnóstico de rendimiento habla del problema del NEGOCIO, nunca
 * del proyecto con Smarteam (9 dic, Elías con TEC · TAE), y el primer pedido del Resumen ya se pide corto (en TEC se cortaba
 * por largo las cuatro veces). Correr: `npx vitest run lib/exploraciones/el-problema-es-del-negocio.test.ts --project unit`.
 *
 * Las piezas «que caen» son las del diagnóstico real de TEC · TAE (no publicado), leídas de producción el 9 dic. Las «que
 * no caen» son de negocio: las de TAE que están bien y las que una empresa cuenta de sus propios sistemas o de su gente.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parseObject } from "@/lib/ai/section-schema";
import { FASES_DEL_RESUMEN } from "./corrida-del-resumen";
import { EL_PORQUE_HABLA_DEL_NEGOCIO, EL_PROBLEMA_ES_DEL_NEGOCIO, NUNCA_EL_PROYECTO } from "./el-problema-es-del-negocio";
import {
  AVISO_DE_LA_RESPUESTA_LARGA,
  delNegocioDe,
  escribirElResumen,
  esElReintentoPorLargo,
  hablaDelProyecto,
  HABLA_DEL_PROYECTO,
  juntarConLoEditado,
  leerElResumen,
  leerLasPiezas,
  pedidoDeLasPiezas,
  pedidoDelArreglo,
  pedidoDelResumen,
  problemasDeLaCifra,
  paraMirarElProyecto,
  quitarLoQueNoPasa,
  REGLA_DE_LAS_REUNIONES_DE_TRABAJO,
  type ContextoDelResumen,
  type PiezaDelResumen,
  type ResumenGuardado,
  type ReunionParaElResumen,
} from "./resumen-de-la-escala";

const RAIZ = process.cwd();
const leer = (f: string) => fs.readFileSync(path.join(RAIZ, f), "utf8").replace(/\r\n/g, "\n");

// ── Las piezas de TEC · TAE ──────────────────────────────────────────────────────────────────────────────────────

/** Las del diagnóstico real de TAE que hablan del proyecto: ninguna sale como está. */
const DEL_PROYECTO_EN_TAE: readonly [string, string][] = [
  ["el titular", "El pipeline se lleva como siempre. Las capacitaciones no se han aplicado en Ventas."],
  ["el reto principal de Admisiones", "El pipeline de ventas sigue operando a mano porque la integración no funciona"],
  ["el punto clave 1", "Pipeline de ventas operado a mano desde el inicio. Desde que inició la implementación, ventas nunca logró que el pipeline se moviera automático."],
  ["el punto clave 5", "La conexión CAPI estuvo caída dos meses en el período clave"],
  ["la fricción de la captación", "Conexión CAPI estuvo mal configurada"],
  ["un reto de Marketing", "Restablecer y mantener la conexión CAPI para que Meta reciba datos correctos"],
  ["un pendiente", "La jefatura creía que el pipeline sí había funcionado en algún momento; quien coordina ventas dice que nunca se conectó bien"],
  // El «por qué» de Marketing que escribió el simulacro del 9 dic, ya con la regla en el pedido: se le escapó.
  ["el «por qué» del simulacro", "Marketing está en Inicial porque sus campañas no tienen datos reales de matrículas, la conexión CAPI con Meta se restableció recientemente"],
];

/** Las de negocio: las de TAE que están bien, las que pide Elías y las de los sistemas o la gente de la empresa. */
const DEL_NEGOCIO: readonly string[] = [
  "Las campañas reportan 11 matrículas. Hay entre 85 y 90.",
  "Los ingresos del CRM no reflejan lo pagado.",
  "Ventas arma los reportes a mano. La gerencia no tiene datos reales.",
  "El TAE lleva el pipeline de Ventas a mano y la gerencia no tiene datos reales de nada.",
  "Gestiona campañas en Meta y Google, conexión CAPI y base de datos de contactos",
  "El sistema de matrícula no envía señal de pago parcial al CRM",
  "El lead cae a Atom y se asigna a una ejecutiva; a veces no llega",
  "Recibir todos los leads que genera marketing sin que se pierdan antes de asignarse",
  // Lo que una empresa cuenta de sus propios sistemas o de su gente.
  "La tienda en línea no tiene integración con el ERP",
  "Capacitar a cada asesor nuevo toma tres meses",
  "No hay personal capacitado para cotizar proyectos grandes",
  "Los reclamos por la conexión de fibra caída tardan en cerrarse",
  "La adopción de mascotas se registra en papel",
  "La puesta en marcha de cada cliente tarda tres semanas",
  // Las que tumbaba la primera versión (revisión del 9 dic): «no se ha aplicado» solo, el participio, un equipo de la empresa.
  "Las promociones no se han aplicado en las tiendas",
  "El presupuesto de marketing no se ha usado",
  "Tienen implementado SAP en las bodegas",
  "No hay un proceso de seguimiento implementado",
  "Los cambios de precio implementados tardan dos semanas",
  "Los equipos nuevos quedan sin configurar",
  "La adopción de la app por los clientes es baja",
  "La salida en vivo del noticiero se atrasa",
  "La capacitación aplica solo a los asesores nuevos",
];

/** El mismo problema dicho con otras palabras (no salen de la corrida de TAE): también cae. */
const DEL_PROYECTO_CON_OTRAS_PALABRAS: readonly string[] = [
  "La integración con el sistema de matrícula no está funcionando",
  "La sincronización con el ERP no ha funcionado nunca",
  "Ventas sigue sin usar el CRM después de las capacitaciones",
  "Las capacitaciones no han tenido impacto en Ventas",
  "El conector se rompió en octubre",
  "La conexión CAPI dejó de enviar datos a Meta",
  "Los asesores todavía no usan el CRM",
  "Los workflows de HubSpot no funcionan",
  "Ventas no usa lo que se configuró",
  "El reporte está vacío desde el arranque del proyecto",
  "La adopción del CRM es baja en Ventas",
];

describe("hablaDelProyecto: lo que cuenta el estado de la implementación no le llega al cliente", () => {
  it.each(DEL_PROYECTO_EN_TAE)("cae %s de TAE", (_, texto) => {
    expect(hablaDelProyecto(texto)).not.toBeNull();
  });

  it.each(DEL_NEGOCIO.map((t) => [t]))("no cae «%s»", (texto) => {
    expect(hablaDelProyecto(texto)).toBeNull();
  });

  it.each(DEL_PROYECTO_CON_OTRAS_PALABRAS.map((t) => [t]))("cae «%s»", (texto) => {
    expect(hablaDelProyecto(texto)).not.toBeNull();
  });

  it("dice qué la delata, para el motivo que lee quien corrige", () => {
    expect(hablaDelProyecto("Las capacitaciones no se han aplicado en Ventas.")).toBe("capacitaciones … no se han");
    expect(hablaDelProyecto("El pipeline sigue a mano porque la integración no funciona")).toBe("integracion … no funciona");
  });

  it("lo que mira es cada frase: un tema en una y un estado en otra no se juntan", () => {
    expect(hablaDelProyecto("Hubo capacitaciones de servicio al cliente. El equipo usa el CRM a diario.")).toBeNull();
    expect(hablaDelProyecto("Hubo capacitaciones de servicio al cliente, pero el equipo no las usa.")).not.toBeNull();
  });

  it("si la empresa VENDE implementaciones o capacitaciones, esas palabras son de su negocio", () => {
    const vendeImplementaciones = "Implementaciones de software para bancos";
    expect(hablaDelProyecto("Las implementaciones a clientes tardan tres meses")).not.toBeNull();
    expect(hablaDelProyecto("Las implementaciones a clientes tardan tres meses", vendeImplementaciones)).toBeNull();
    // Lo que es estado del proyecto lo es siempre, venda lo que venda.
    expect(hablaDelProyecto("Falta configurar el pipeline de Ventas", vendeImplementaciones)).not.toBeNull();
    expect(delNegocioDe({ vende: [{ texto: "Capacitaciones in company" }], etiquetas: [{ texto: "Empresas medianas" }], tesis: [{ texto: "Las capacitaciones no se usan" }] })).toBe(
      "Capacitaciones in company. Empresas medianas",
    );
  });

  it("una integración o el CRM nunca son del negocio, aunque la empresa venda software con API", () => {
    expect(hablaDelProyecto("La integración con HubSpot falla y los leads no llegan", "Plataforma de pagos con API para comercios")).not.toBeNull();
  });

  it("sin reuniones de trabajo no se mira: en la preventa, el CRM mal configurado es un dolor del prospecto", () => {
    expect(paraMirarElProyecto([R1], {})).toBe("");
    expect(paraMirarElProyecto([{ ...R1, deTrabajo: undefined }], {})).toBeNull();
    expect(hablaDelProyecto("Tienen HubSpot pero está mal configurado", null)).toBeNull();
  });
});

// ── La lectura, el arreglo y la auditoría ───────────────────────────────────────────────────────────────────────────

/** Una reunión de trabajo inventada con la forma de las de TAE. */
const R1: ReunionParaElResumen = {
  id: "gmeet_seguimiento",
  clave: "R1",
  fecha: "2026-12-01T15:00:00.000Z",
  equipo: "Ventas",
  deTrabajo: true,
  delCliente: ["Ana Rojas"],
  turnos: [
    { n: 88, hablante: "Ana Rojas", texto: "yo armo el reporte a mano cada semana porque si no no le podría presentar un reporte a la jefatura" },
    { n: 120, hablante: "Ana Rojas", texto: "la verdad es que hoy no tengo datos reales de nada, todo lo saco a mano" },
    { n: 130, hablante: "Ana Rojas", texto: "las capacitaciones que nos dieron todavía no las hemos aplicado en ventas, seguimos igual que antes" },
    { n: 140, hablante: "Ana Rojas", texto: "la integración con el sistema de matrícula no funciona, entonces el negocio no se mueve solo" },
  ],
};

const CTX: ContextoDelResumen = {
  empresa: "Instituto de prueba",
  reuniones: [R1],
  instrucciones: "",
  areas: [{ id: "1", nombre: "Ventas", nivel: "Inicial", arriba: null, abajo: null, loQueMasFrena: null, dimensiones: [{ id: "1.2", nombre: "Comunicación", capa: "Base operativa", nivel: "Inicial", porExplorar: false }], contexto: null }],
};

const REGLAS = { personas: ["Ana Rojas"], parse: parseObject, firmas: {} };
const responde = (x: unknown) => ({ content: [{ type: "text" as const, text: JSON.stringify(x), citations: null }] });
const C = (turno: number, texto: string) => ({ reunion: "R1", turno, texto });
const A_MANO = C(88, "yo armo el reporte a mano cada semana porque si no no le podría presentar un reporte");
const SIN_DATOS = C(120, "hoy no tengo datos reales de nada, todo lo saco a mano");
const CAPACITACIONES = C(130, "las capacitaciones que nos dieron todavía no las hemos aplicado en ventas");
const INTEGRACION = C(140, "la integración con el sistema de matrícula no funciona, entonces el negocio no se mueve solo");

describe("en el Resumen: se pide corregida, y si el arreglo no la salva, no sale", () => {
  const e = leerElResumen(
    responde({
      negocio: {
        tesis: [{ texto: "El pipeline se lleva como siempre. Las capacitaciones no se han aplicado en Ventas.", citas: [CAPACITACIONES] }],
        portada: [{ texto: "El Instituto lleva el pipeline de Ventas a mano y la gerencia no tiene datos reales de nada.", citas: [A_MANO, SIN_DATOS] }],
      },
      areas: [
        {
          nombre: "Ventas",
          area: "1",
          organizacion: [],
          bien: [],
          frena: [{ texto: "El pipeline sigue a mano porque la integración no funciona", citas: [INTEGRACION] }],
          retos: [{ texto: "Armar el reporte semanal sin hacerlo a mano", dimension: null, citas: [A_MANO] }],
          cifras: [],
          falta: null,
        },
      ],
      puntos: [{ titulo: "Sin datos reales para decidir", texto: "Desde que inició la implementación, Ventas saca todo a mano.", area: "1", citas: [SIN_DATOS] }],
      // El «por qué» que se escapó en el simulacro del 9 dic, y un pendiente: sin cita, no hay arreglo.
      porque: [{ area: "1", texto: "Ventas está en Inicial porque la conexión con el CRM se restableció hace poco." }],
      pendientes: [{ tipo: "sin-dato", area: null, texto: "Confirmar desde cuándo la integración con matrícula no funciona.", citas: [] }],
    }),
    CTX,
    REGLAS,
  );

  it("las piezas que hablan del proyecto se caen y van al arreglo con el motivo; las de negocio pasan", () => {
    expect(e.negocio.tesis).toBeUndefined();
    expect(e.negocio.portada?.map((p) => p.texto)).toEqual(["El Instituto lleva el pipeline de Ventas a mano y la gerencia no tiene datos reales de nada."]);
    expect(e.operativas[0].frena).toEqual([]);
    expect(e.operativas[0].retos.map((p) => p.texto)).toEqual(["Armar el reporte semanal sin hacerlo a mano"]);
    expect(e.puntos).toEqual([]);
    expect(e.areas["1"].porque).toBeNull();
    expect(e.pendientes).toEqual([]);
    const lugares = e.piezasPorArreglar.map((p) => [p.lugar, p.problema.startsWith(HABLA_DEL_PROYECTO)]);
    expect(lugares).toEqual([
      ["negocio:tesis", true],
      ["o1:frena", true],
      ["puntos", true],
    ]);
  });

  it("el arreglo que todavía habla del proyecto no sale; el que escribe la consecuencia en el negocio, sí", () => {
    const [tesis, frena] = e.piezasPorArreglar;
    const a = leerLasPiezas(
      responde({ piezas: [{ i: 0, texto: "Ventas arma los reportes a mano. La gerencia no tiene datos reales." }, { i: 1, texto: "La integración con el sistema de matrícula todavía no funciona" }] }),
      [{ ...tesis, citas: [A_MANO, SIN_DATOS].map((c) => ({ ...c, hablante: "Ana Rojas", fecha: R1.fecha })) }, frena],
      CTX,
      REGLAS,
    );
    expect(a.piezas.map((p) => p.texto)).toEqual(["Ventas arma los reportes a mano. La gerencia no tiene datos reales."]);
    expect(a.descartados.join(" ")).toContain(HABLA_DEL_PROYECTO);
  });

  it("una cifra con el rótulo del proyecto se pide corregida («meses con la conexión caída»)", () => {
    const problemas = problemasDeLaCifra({ cifra: "2", texto: "meses con la conexión CAPI caída", nota: null, citas: [] }, "");
    expect(problemas[0]).toContain(HABLA_DEL_PROYECTO);
  });

  it("lo que llega guardado hablando del proyecto se quita antes de guardar (la auditoría)", () => {
    // Lo guardado cita por el id de la reunión.
    const cita = { ...SIN_DATOS, reunion: R1.id, hablante: "Ana Rojas", fecha: R1.fecha };
    const r = quitarLoQueNoPasa(
      {
        negocio: {},
        recorrido: [],
        operativas: [],
        pendientes: [{ id: "p1", tipo: "hipotesis", texto: "Confirmar por qué la integración con matrícula nunca se conectó bien", areaId: null, citas: [] }],
        puntos: [
          { id: "k1", titulo: "Sin datos reales para decidir", texto: "Desde que inició la implementación, Ventas saca todo a mano.", areaId: "1", citas: [cita] },
          { id: "k2", titulo: "Sin datos reales para decidir", texto: "La gerencia no tiene datos reales: todo sale a mano.", areaId: "1", citas: [cita] },
        ],
      },
      [R1],
    );
    expect(r.resumen.puntos?.map((p) => p.id)).toEqual(["k2"]);
    expect(r.resumen.pendientes).toEqual([]);
    expect(r.quitados.every((q) => q.problema.startsWith(HABLA_DEL_PROYECTO))).toBe(true);
  });

  it("la auditoría mira el título y el texto de un punto como frases aparte, igual que la lectura", () => {
    const cita = { ...SIN_DATOS, reunion: R1.id, hablante: "Ana Rojas", fecha: R1.fecha };
    const r = quitarLoQueNoPasa(
      { negocio: {}, recorrido: [], operativas: [], pendientes: [], puntos: [{ id: "k1", titulo: "Integración con facturación", texto: "Los pedidos fallan al pasar a facturación.", areaId: "1", citas: [cita] }] },
      [R1],
    );
    expect(r.quitados.filter((q) => q.problema.startsWith(HABLA_DEL_PROYECTO))).toEqual([]);
  });

  it("en la preventa (sin reuniones de trabajo) los dolores del prospecto con su CRM o sus integraciones pasan", () => {
    const preventa: ContextoDelResumen = { ...CTX, reuniones: [{ ...R1, deTrabajo: undefined }] };
    const p = leerElResumen(
      responde({
        areas: [{ nombre: "Ventas", area: "1", organizacion: [], bien: [], frena: [{ texto: "El pipeline sigue a mano porque la integración no funciona", citas: [INTEGRACION] }], retos: [], cifras: [], falta: null }],
        porque: [{ area: "1", texto: "Ventas está en Inicial porque el CRM está mal configurado." }],
      }),
      preventa,
      REGLAS,
    );
    expect(p.operativas[0].frena.map((x) => x.texto)).toEqual(["El pipeline sigue a mano porque la integración no funciona"]);
    expect(p.areas["1"].porque?.texto).toBe("Ventas está en Inicial porque el CRM está mal configurado.");
  });

  it("lo que vende sin su cita no exime: «Cursos de capacitación» inventado no deja pasar «no aplica lo capacitado»", () => {
    const sinCita = leerElResumen(
      responde({
        negocio: { vende: [{ texto: "Cursos de capacitación ejecutiva.", citas: [] }] },
        areas: [{ nombre: "Ventas", area: "1", organizacion: [], bien: [], frena: [], retos: [{ texto: "Armar el reporte semanal sin hacerlo a mano", dimension: null, citas: [A_MANO] }], cifras: [], falta: null }],
        porque: [{ area: "1", texto: "Ventas está en Inicial porque no aplica lo capacitado." }],
      }),
      CTX,
      REGLAS,
    );
    expect(sinCita.areas["1"].porque).toBeNull();
  });
});

// ── El titular de antes ─────────────────────────────────────────────────────────────────────────────────────────

describe("al rehacer, el titular de antes vuelve solo si habla del negocio", () => {
  const guardado = (tesis: PiezaDelResumen[]): ResumenGuardado => ({
    v: 2,
    at: "2026-12-09T18:00:00.000Z",
    por: "marco@smarteamcr.com",
    modelo: "claude-sonnet-4-6",
    agentRunId: "run",
    hicimos: { sesiones: [], personas: 1, texto: null },
    datosRojos: [],
    areas: {},
    entendimos: [],
    falta: [],
    negocio: tesis.length ? { tesis } : {},
    recorrido: [],
    operativas: [],
    pendientes: [],
  });
  const cita = (c: { reunion: string; turno: number; texto: string }) => ({ ...c, reunion: R1.id, hablante: "Ana Rojas", fecha: R1.fecha });

  it("el de TAE no vuelve: queda vacío y se avisa que hay que escribirlo antes de publicar", () => {
    const antes = guardado([{ id: "n1", texto: "El pipeline se lleva como siempre. Las capacitaciones no se han aplicado en Ventas.", citas: [cita(CAPACITACIONES)] }]);
    const j = juntarConLoEditado(guardado([]), antes, [R1]);
    expect(j.negocio?.tesis).toBeUndefined();
    expect(j.avisos?.join(" ")).toContain("la de antes habla del proyecto con Smarteam. Escríbela antes de publicar.");
  });

  it("uno de negocio vuelve, como desde el 21 nov", () => {
    const antes = guardado([{ id: "n1", texto: "Ventas arma los reportes a mano.", citas: [cita(A_MANO)] }]);
    const j = juntarConLoEditado(guardado([]), antes, [R1]);
    expect(j.negocio?.tesis?.map((p) => p.texto)).toEqual(["Ventas arma los reportes a mano."]);
    expect(j.avisos?.join(" ")).toContain("quedó la de antes");
  });
});

// ── Los pedidos ──────────────────────────────────────────────────────────────────────────────────────────────────

describe("la regla va en el pedido del Resumen, en cada arreglo y en el «por qué» del agente que ubica", () => {
  it("el pedido del Resumen la trae junto a la regla 0, y la de las reuniones de trabajo dice que el avance no es un hallazgo", () => {
    const p = pedidoDelResumen(CTX);
    const reglas = String(p.system);
    expect(reglas).toContain(EL_PROBLEMA_ES_DEL_NEGOCIO);
    expect(reglas.indexOf("0 EL PROBLEMA PRINCIPAL Y EL PESO")).toBeLessThan(reglas.indexOf(EL_PROBLEMA_ES_DEL_NEGOCIO));
    expect(REGLA_DE_LAS_REUNIONES_DE_TRABAJO).toContain("el avance del proyecto, lo que se capacitó ni lo que todavía no se usa");
    expect(String(p.messages[0].content)).toContain(REGLA_DE_LAS_REUNIONES_DE_TRABAJO);
  });

  it("los cinco pedidos que corrigen o completan piezas la traen (que un arreglo no la vuelva a meter)", () => {
    const fuente = leer("lib/exploraciones/resumen-de-la-escala.ts");
    for (const nombre of ["REGLAS_DE_LAS_ETAPAS", "REGLAS_DE_LAS_PIEZAS", "REGLAS_DE_LA_ETAPA_QUE_FALTA", "REGLAS_DEL_ARREGLO", "REGLAS_DEL_PISO"]) {
      const desde = fuente.indexOf(`const ${nombre} = \``);
      expect(desde, nombre).toBeGreaterThan(0);
      expect(fuente.slice(desde, fuente.indexOf("`;", desde)), nombre).toContain("${NUNCA_EL_PROYECTO}");
    }
    expect(String(pedidoDeLasPiezas([{ lugar: "negocio:tesis", texto: "x", citas: [], problema: HABLA_DEL_PROYECTO }]).system)).toContain(NUNCA_EL_PROYECTO);
    expect(String(pedidoDelArreglo([]).system)).toContain(NUNCA_EL_PROYECTO);
  });

  it("el «por qué» de cada nivel del agente que ubica la trae, desde un módulo sin imports (el bundle de instrumentation.ts)", () => {
    expect(leer("lib/exploraciones/agente-pedido.ts")).toContain("Sin identificadores de la escala. ${EL_PORQUE_HABLA_DEL_NEGOCIO}`");
    expect(EL_PORQUE_HABLA_DEL_NEGOCIO).toContain("nunca del estado del proyecto con Smarteam");
    expect(leer("lib/exploraciones/el-problema-es-del-negocio.ts")).not.toMatch(/^import /m);
  });
});

// ── Pedirlo corto desde el primer intento ───────────────────────────────────────────────────────────────────────────

describe("el primer pedido ya se pide corto, y el reintento por largo se dice como es", () => {
  it("el pedido dice desde el primer intento lo que decía el reintento: una línea por pieza y solo el JSON", () => {
    const reglas = String(pedidoDelResumen(CTX).system);
    expect(reglas).toContain("ESCRIBE CORTO Y SOLO EL JSON: una línea por pieza");
    expect(reglas).toContain("0 EL PROBLEMA PRINCIPAL Y EL PESO (antes de escribir nada, y sin escribirlo)");
  });

  it("el reintento por largo se reconoce; el de una respuesta que no se pudo leer, no", async () => {
    expect(esElReintentoPorLargo(pedidoDelResumen(CTX))).toBe(false);
    expect(esElReintentoPorLargo(pedidoDelResumen(CTX, AVISO_DE_LA_RESPUESTA_LARGA))).toBe(true);
    const usage = { input_tokens: 1, output_tokens: 1 } as never;
    for (const [primera, larga] of [
      ["max_tokens", true],
      ["end_turn", false],
    ] as const) {
      const vistos: boolean[] = [];
      await escribirElResumen({ ctx: CTX, personas: [], firmas: {} }, async (p) => {
        if (p.max_tokens === 16000) vistos.push(esElReintentoPorLargo(p));
        return { ...responde({}), usage, stop_reason: vistos.length === 1 ? primera : "end_turn" } as never;
      });
      expect(vistos).toEqual([false, larga]);
    }
  });

  it("la pantalla dice que la primera versión salió larga, no que no se pudo leer", () => {
    expect(FASES_DEL_RESUMEN.escribiendoMasCorto).toBe("La primera versión salió demasiado larga: Nexus la está escribiendo más corta…");
    const servidor = leer("lib/exploraciones/resumen-de-la-escala-server.ts");
    expect(servidor).toContain("const otraVez = esElReintentoPorLargo(pedido) ? FASES_DEL_RESUMEN.escribiendoMasCorto : FASES_DEL_RESUMEN.escribiendoOtraVez;");
    expect(servidor).toContain("alPrimeraSenal: principal ? () => fase(vez > 1 ? otraVez : FASES_DEL_RESUMEN.escribiendo) : undefined,");
  });
});
