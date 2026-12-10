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

/**
 * Lo que se escapó al rehacer TAE después del deploy (9 dic, corrida cmxgy8gmh000i07p27q93f1l9): el punto 4 y «Lo que lo
 * causa» de Marketing, tal cual.
 */
const SE_ESCAPO_EN_TAE: readonly [string, string][] = [
  ["el punto clave 4", "Durante cerca de dos meses la conexión CAPI estuvo mal hecha; Meta no contó con datos suficientes en ese período."],
  // La meta tiene a la conexión de sujeto: el reto del negocio es lo que esa data le daría («calibrar las campañas»).
  ["«Lo que lo causa» de Marketing", "Conseguir que la conexión CAPI acumule suficiente data válida para calibrar Meta"],
];

/** Las otras formas de «quedó mal hecho», pegadas a una conexión con un sistema, al CRM o a lo que se arma en él: caen. */
const MAL_HECHO_DEL_PROYECTO: readonly string[] = [
  "La integración con el sistema de matrícula quedó mal",
  "La sincronización con el ERP no quedó bien",
  "La conexión con el CRM está mal implementada",
  "El pipeline de HubSpot quedó mal armado",
  "Los workflows de HubSpot están hechos mal",
  "Los workflows de HubSpot estuvieron mal dos meses",
  "Lograr que la integración con HubSpot envíe los pagos parciales",
  // La IA puede reformular la meta de TAE con una palabra en medio.
  "Conseguir que la nueva conexión CAPI acumule data",
  // El mismo hecho de TAE dicho de otra forma (revisión del 9 dic).
  "En marzo, la conexión CAPI estuvo mal hecha",
  "La conexión CAPI funcionó mal durante dos meses",
  "La conexión CAPI se implementó mal",
  "La conexión CAPI quedó mal diseñada",
  "La conexión CAPI no estuvo bien hecha",
  "La conexión CAPI quedó mal cada semana",
  "Una conexión CAPI mal hecha dejó a Meta sin datos",
  "Los workflows de HubSpot quedaron mal diseñados",
  "El CRM quedó mal armado",
  // Tercera revisión del 9 dic. Otros tiempos: la IA suele contar en imperfecto lo que reescribe.
  "Durante dos meses la conexión CAPI estaba mal hecha",
  "HubSpot estaba mal implementado",
  "La conexión CAPI quedaba mal",
  "La conexión CAPI ha estado mal hecha",
  "La conexión CAPI había quedado mal hecha",
  "La conexión CAPI se había hecho mal",
  "La conexión CAPI no se hizo bien",
  // La causa, como se escribe «Lo que lo causa».
  "Como la conexión CAPI estuvo mal hecha, Meta no contó con datos suficientes",
  "Por una conexión CAPI mal hecha, Meta pasó dos meses sin datos",
  "Con la conexión CAPI mal hecha, Meta no tuvo datos durante dos meses",
  "Debido a la conexión CAPI mal hecha, Meta no tuvo datos",
  "La conexión CAPI, que estuvo mal hecha, dejó a Meta sin datos",
  // Relleno que no niega, y una fecha delante.
  "La conexión CAPI también estuvo mal hecha",
  "La conexión CAPI ya estaba mal hecha",
  "La conexión CAPI estuvo dos meses mal hecha",
  "La conexión CAPI, durante dos meses, estuvo mal hecha",
  "En marzo, HubSpot quedó mal armado",
  "Al inicio, HubSpot quedó mal implementado",
  // Cómo se nombra una integración.
  "La integración de HubSpot con el ERP quedó mal hecha",
  "La conexión entre HubSpot y Meta estuvo mal hecha",
  "La integración con Odoo quedó mal hecha",
  "El píxel de Meta quedó mal instalado",
  "La API de conversiones de Meta estuvo mal hecha",
  "La configuración de la CAPI estuvo mal hecha",
  "La conexión de los formularios con HubSpot quedó mal hecha",
  "El pipeline de admisiones en HubSpot quedó mal armado",
  "La conexión CAPI quedó mal mapeada",
  // La meta de TAE sin el verbo de logro o sin el artículo.
  "Que la conexión CAPI acumule suficiente data válida para calibrar Meta",
  "Lograr que CAPI acumule data válida",
];

/** «Mal hecho» o «lograr que» sin una integración ni el CRM, o la consecuencia en el negocio: pasan. */
const MAL_HECHO_DEL_NEGOCIO: readonly string[] = [
  "Meta sin datos suficientes para calibrar",
  "Calibrar las campañas de Meta con las matrículas reales",
  "Los pedidos mal hechos se devuelven a bodega",
  "Las cotizaciones quedan mal hechas y hay que rehacerlas",
  "El inventario quedó mal contado tras el cierre",
  "Lograr que la conexión con los clientes mejore después de la venta",
  "Conseguir que cada asesor registre sus llamadas",
  "Los datos del CRM están mal: los ingresos no cuadran con lo pagado",
  // Las de la revisión del 9 dic: el «mal» es de otra cosa de la frase, el sistema no es el sujeto, o la integración es de gente.
  "La tienda no tiene integración con el ERP, así que el inventario está mal todas las semanas",
  "Sin integración con el ERP, el inventario quedó mal contado tras el cierre",
  "Los clientes dicen que la API está mal documentada",
  "Los datos del CRM están mal porque la API del banco no reporta los pagos parciales",
  "Los datos del CRM quedaron mal tras la importación que hizo el área de TI",
  "La conexión CAPI no estuvo mal",
  "La sincronización entre Ventas y Admisiones está mal y se pierden matrículas",
  "La integración de las dos sedes quedó mal planteada tras la fusión",
  "Lograr que la integración entre Ventas y Marketing sea fluida",
  "Hacer que la integración de los nuevos asesores dure menos de un mes",
  "Las oportunidades en el CRM quedaron mal calificadas por los asesores",
  "Muchos leads quedaron mal asignados en HubSpot y nadie los llamó",
  "Las campañas quedaron mal armadas, y el CRM muestra 11 matrículas cuando hay 85",
  "Los asesores dejan las oportunidades en HubSpot mal hechas",
  "La automatización de la planta quedó mal calibrada",
  "Los reportes de HubSpot no quedaron bien para la junta",
  "Lograr que el CRM refleje los pagos",
  "Conseguir que la API de pagos responda en menos de un segundo",
  // Segunda revisión del 9 dic. El sistema queda cerca pero no es el sujeto (la coma no corta: `paraComparar` la borra).
  "Sin integración con el ERP, el inventario quedó mal todas las semanas",
  "Sin CRM, el seguimiento quedó mal",
  "Sin HubSpot, el seguimiento quedó mal hecho",
  "Como no tenían CRM, los reportes quedaron mal hechos",
  "Según HubSpot, las matrículas estuvieron mal en octubre",
  "Según el CRM, las ventas quedaron mal",
  // «Tu CRM»: el Resumen le habla al cliente de tú.
  "Los datos de tu CRM quedaron mal tras la importación",
  "Los datos del nuevo CRM quedaron mal",
  "Los datos de la conexión CAPI quedaron mal",
  // El pipeline de ventas es el embudo; la automatización de una planta es de la empresa.
  "El pipeline de ventas estuvo mal todo el trimestre",
  "La automatización de la planta quedó mal y la línea se detuvo dos días",
  // Negar el problema no lo afirma.
  "La conexión CAPI no estuvo mal hecha, el problema fue el presupuesto",
  "El CRM nunca quedó mal",
  "El CRM jamás estuvo mal",
  // La integración o la sincronización con gente o con empresas.
  "La sincronización con Admisiones quedó mal",
  "La integración con los colegios aliados estuvo mal hecha",
  "Lograr que la integración con los colegios aliados traiga más matrículas",
  "Garantizar que la integración con la empresa adquirida no afecte a los clientes",
  "Asegurar que la sincronización con Admisiones no pierda matrículas",
  // Un operador de fibra: la conexión es su negocio.
  "La conexión de fibra quedó mal hecha en tres barrios",
  // Tercera revisión del 9 dic. Lo que el sistema muestra es el dato, la consecuencia.
  "Los números que arroja HubSpot estuvieron mal todo el trimestre",
  "Las cifras que reporta el CRM estuvieron mal dos meses",
  "Lo que muestra el CRM quedó mal en octubre",
  "Los datos que envía la conexión CAPI quedaron mal",
  // Lo que hizo la gente en el sistema.
  "El CRM quedó mal calificado por los asesores",
  "HubSpot quedó mal llenado por Ventas",
  // «La meta» de ventas, un sistema de salud, una plataforma o una API que no son nuestros.
  "Lograr que la conexión entre la meta y la comisión motive a los asesores",
  "La conexión con la meta de ventas quedó mal planteada",
  "Lograr que la integración al sistema de salud llegue a más pacientes",
  "Garantizar que la integración con la plataforma de Mercado Libre venda más",
  "Lograr que la integración con la API de los bancos reduzca el tiempo de aprobación",
  "Su API funciona mal en horas pico",
  "Los workflows quedaron mal definidos tras la reorganización",
  "Dicen que el inventario quedó mal tras el cierre",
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

  it.each(SE_ESCAPO_EN_TAE)("cae %s que se escapó al rehacer TAE", (_, texto) => {
    expect(hablaDelProyecto(texto)).not.toBeNull();
  });

  it.each(MAL_HECHO_DEL_PROYECTO.map((t) => [t]))("cae «%s»", (texto) => {
    expect(hablaDelProyecto(texto)).not.toBeNull();
  });

  it.each(MAL_HECHO_DEL_NEGOCIO.map((t) => [t]))("no cae «%s»", (texto) => {
    expect(hablaDelProyecto(texto)).toBeNull();
  });

  it("el punto 4 cae por su texto y no por su título, como lo mira la lectura (título y texto como frases aparte)", () => {
    expect(hablaDelProyecto("Meta sin datos suficientes para calibrar")).toBeNull();
    expect(hablaDelProyecto(SE_ESCAPO_EN_TAE[0][1])).toBe("conexion capi estuvo mal hecha");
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
