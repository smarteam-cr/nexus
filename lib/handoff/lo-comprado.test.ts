/**
 * lib/handoff/lo-comprado.test.ts — LO COMPRADO, según la reunión de handoff (2026-12-03, caso Cúprica).
 *
 * Lo que se rompe en silencio: que el kickoff pase por reunión de handoff, que una cita inventada limite a los
 * generadores, que un hub que el proyecto no tiene se cuele en «sin comprar», y que el bloque cambie los mensajes de
 * los proyectos sin reunión de handoff.
 */
import { describe, expect, it } from "vitest";
import {
  bloqueDeLaReunionDeHandoffParaElHandoff,
  bloqueDeLoComprado,
  citaEnLaReunion,
  conLoComprado,
  esReunionDeHandoff,
  hayQueAvisar,
  leerLoComprado,
  leerLoCompradoGuardado,
  palabrasDeLasReuniones,
  pedidoDeLoComprado,
  primerObjeto,
  etiquetasQueCuentan,
  hubsSinComprarVerificados,
  limitaALosGeneradores,
  sinMontos,
  quitarMontos,
  reunionesDeHandoff,
  textoEnteroDeLaReunion,
  type LoComprado,
} from "./lo-comprado";

/** Un pedazo real (recortado) de la reunión de handoff de Cúprica, con sus muletillas. */
const REUNION_CUPRICA =
  "Marco Salas: que esto es como para ferias. Vamos a ver. Liliana Moreno Salgado: Pero ese no lo no Marco Salas: Ellos no no lo contrataron. " +
  "Ellos la otra semana van para una feria y yo les dije si si firmaban la semana pasada. " +
  "Marco Salas: En general, esto fue lo que yo les había propuesto de los tres loops, ¿verdad? Este, simultáneos, pero contrataron el primero, que son 8 semanas.";

const REUNIONES = [{ id: "s1", titulo: "Cuprica | Sales & Service Handoff", fecha: "2026-11-10", texto: REUNION_CUPRICA }];

describe("esReunionDeHandoff", () => {
  it("reconoce la reunión de handoff por su título, con o sin guion y con traspaso", () => {
    expect(esReunionDeHandoff("Cuprica | Sales & Service Handoff ")).toBe(true);
    expect(esReunionDeHandoff("Hand-off Ventas → CS")).toBe(true);
    expect(esReunionDeHandoff("Traspaso de la cuenta")).toBe(true);
  });
  it("el kickoff, el review de un handoff y una reunión neutra NO son la reunión de handoff", () => {
    expect(esReunionDeHandoff("[Cuprica] Kickoff")).toBe(false);
    // «review» va antes en el orden de las reglas: es un avance.
    expect(esReunionDeHandoff("Review del handoff")).toBe(false);
    expect(esReunionDeHandoff("Cuprica | Seguimiento Semanal")).toBe(false);
  });
  it("se queda con las dos más recientes, la más nueva primero", () => {
    const r = reunionesDeHandoff([
      { title: "Handoff 1", date: 1 },
      { title: "Kickoff", date: 5 },
      { title: "Handoff 3", date: 3 },
      { title: "Handoff 2", date: 2 },
    ]);
    expect(r.map((x) => x.title)).toEqual(["Handoff 3", "Handoff 2"]);
  });
});

describe("el bloque del agente del handoff", () => {
  it("sin reunión de handoff es vacío: el mensaje queda como antes", () => {
    expect(bloqueDeLaReunionDeHandoffParaElHandoff([])).toBe("");
  });
  it("con reunión, la pone como fuente principal y lo demás solo nutre", () => {
    const b = bloqueDeLaReunionDeHandoffParaElHandoff(["TEXTO DE LA REUNIÓN"]);
    expect(b).toContain("FUENTE PRINCIPAL DE LO VENDIDO");
    expect(b).toContain("solo NUTRE");
    expect(b).toContain("ofrecido, no comprado");
    expect(b).toContain("TEXTO DE LA REUNIÓN");
  });
});

describe("citaEnLaReunion", () => {
  const t = palabrasDeLasReuniones([REUNION_CUPRICA]);
  it("acepta la cita sin las muletillas y con las palabras repetidas de la transcripción", () => {
    expect(citaEnLaReunion("Ellos no lo contrataron. Ellos la otra semana van para una feria", t)).toBe(true);
    expect(citaEnLaReunion("esto fue lo que yo les había propuesto de los tres loops, simultáneos, pero contrataron el primero", t)).toBe(true);
  });
  it("⛔ nunca se salta una negación: «no lo contrataron» no respalda «lo contrataron»", () => {
    expect(citaEnLaReunion("Ellos lo contrataron. Ellos la otra semana van para una feria", t)).toBe(false);
    // La negación repetida («no no») sí se salta.
    expect(citaEnLaReunion("Pero ese no lo no Marco Salas: Ellos no lo contrataron", t)).toBe(true);
  });
  it("⛔ ni una negación justo antes del principio, ni «nadie»", () => {
    // La transcripción dice «Ellos no no lo contrataron»: «lo contrataron, ellos la otra semana…» no puede pasar.
    expect(citaEnLaReunion("lo contrataron. Ellos la otra semana van para una feria", t)).toBe(false);
    const nadie = palabrasDeLasReuniones(["Marco: nadie contrató el loop de ferias para este año, se queda para después"]);
    expect(citaEnLaReunion("contrató el loop de ferias para este año", nadie)).toBe(false);
  });
  it("rechaza una frase que no está y una demasiado corta", () => {
    expect(citaEnLaReunion("contrataron los tres loops con landing pages para ferias", t)).toBe(false);
    expect(citaEnLaReunion("no lo contrataron", t)).toBe(false);
  });
});

describe("leerLoComprado", () => {
  const respuesta = JSON.stringify({
    comprado: [{ texto: "Smart Loop 1 · CRM & Sales Foundation (8 semanas)", cita: "contrataron el primero, que son 8 semanas" }],
    ofrecidoSinComprar: [
      { texto: "Smart Loop 2 · ferias y landing pages", cita: "Ellos no no lo contrataron. Ellos la otra semana van para una feria" },
      { texto: "Algo inventado", cita: "esto nunca se dijo en ninguna parte de la reunión" },
    ],
    noCoincide: [{ enElHandoff: "Los 3 loops incluidos", enLaReunion: "Solo el primero", cita: "pero contrataron el primero, que son 8 semanas" }],
    hubsSinComprar: [
      { clave: "marketing_hub", cita: "esto fue lo que yo les había propuesto de los tres loops, pero contrataron el primero" },
      { clave: "content_hub", cita: "una frase que no está en la reunión para nada" },
      { clave: "service_hub", cita: "contrataron el primero, que son 8 semanas" },
    ],
  });

  it("lee lo comprado con sus citas verificadas y descarta hubs que el proyecto no tiene", () => {
    const lc = leerLoComprado("```json\n" + respuesta + "\n```", {
      huella: "h",
      reuniones: REUNIONES,
      hubs: ["sales_hub", "marketing_hub", "content_hub"],
      conHandoff: true,
    });
    expect(lc.estado).toBe("leido");
    if (lc.estado !== "leido") return;
    expect(lc.comprado[0].citaVerificada).toBe(true);
    expect(lc.ofrecidoSinComprar.map((i) => i.citaVerificada)).toEqual([true, false]);
    expect(lc.noCoincide).toHaveLength(1);
    // service_hub no es del proyecto: se descarta. content_hub queda, pero sin frase verificada no cuenta.
    expect(lc.hubsSinComprar.map((h) => [h.clave, h.citaVerificada])).toEqual([
      ["marketing_hub", true],
      ["content_hub", false],
    ]);
    expect(hubsSinComprarVerificados(lc)).toEqual(["marketing_hub"]);
    expect(etiquetasQueCuentan(["sales_hub", "marketing_hub", "content_hub"], lc)).toEqual(["sales_hub", "content_hub"]);
    expect(lc.reuniones).toEqual([{ id: "s1", titulo: "Cuprica | Sales & Service Handoff", fecha: "2026-11-10" }]);
  });

  it("sin handoff escrito no hay nada que no coincida", () => {
    const lc = leerLoComprado(respuesta, { huella: "h", reuniones: REUNIONES, hubs: [], conHandoff: false });
    expect(lc.estado === "leido" && lc.noCoincide).toEqual([]);
  });

  it("una respuesta rota no tira: queda vacía", () => {
    const lc = leerLoComprado("no es JSON", { huella: "h", reuniones: REUNIONES, hubs: [], conHandoff: true });
    expect(lc.estado === "leido" && lc.comprado).toEqual([]);
    expect(hayQueAvisar(lc)).toBe(false);
  });

  it("lo guardado se vuelve a leer igual, y lo roto da null", () => {
    const lc = leerLoComprado(respuesta, { huella: "h", reuniones: REUNIONES, hubs: ["marketing_hub"], conHandoff: true });
    expect(leerLoCompradoGuardado(JSON.parse(JSON.stringify(lc)))).toEqual(lc);
    expect(leerLoCompradoGuardado({ estado: "leido" })).toBeNull();
    expect(leerLoCompradoGuardado({ estado: "sin-reunion", huella: "x" })).toEqual({ estado: "sin-reunion", huella: "x" });
    // Una lectura vieja guardaba los hubs como claves sueltas: se leen, pero sin frase no cuentan.
    const vieja = leerLoCompradoGuardado({ ...JSON.parse(JSON.stringify(lc)), hubsSinComprar: ["marketing_hub"] });
    expect(hubsSinComprarVerificados(vieja)).toEqual([]);
  });
});

describe("textoEnteroDeLaReunion", () => {
  it("lleva las notas Y lo que se dijo: la frase que decide puede estar solo en la transcripción", () => {
    const t = textoEnteroDeLaReunion("### Sesión: Handoff\nResumen corto", "Marco: ellos no lo contrataron");
    expect(t).toContain("Resumen corto");
    expect(t).toContain("**Lo que se dijo (transcripción):**\nMarco: ellos no lo contrataron");
  });
  it("si no entra, corta el medio de la transcripción y deja el principio y el final", () => {
    const t = textoEnteroDeLaReunion("notas", `INICIO ${"x".repeat(5000)} FINAL`, 1000);
    expect(t.length).toBeLessThanOrEqual(1000);
    expect(t).toContain("INICIO");
    expect(t).toContain("FINAL");
    expect(t).toContain("se corta el medio");
  });
  it("sin transcripción, las notas; sin nada, vacío", () => {
    expect(textoEnteroDeLaReunion("solo notas", null)).toBe("solo notas");
    expect(textoEnteroDeLaReunion(null, null)).toBe("");
  });
});

describe("sinMontos", () => {
  it("saca los montos y las condiciones de pago, y deja lo comprado", () => {
    expect(sinMontos("Smart Loop 1 · CRM & Sales Foundation por 3800")).toBe("Smart Loop 1 · CRM & Sales Foundation");
    expect(sinMontos("Smart Loop 1 (US$3,800) en 8 semanas")).toBe("Smart Loop 1 en 8 semanas");
    expect(sinMontos("Licencias Sales Hub, pago anual anticipado con 15% de descuento")).toBe("Licencias Sales Hub");
    expect(sinMontos("Descuento del 15%")).toBe("");
    // Números que no son plata se quedan.
    expect(sinMontos("6 licencias de Sales y vista 360 del cliente en 8 semanas")).toBe("6 licencias de Sales y vista 360 del cliente en 8 semanas");
  });
  it("el bloque de los generadores no lleva montos", () => {
    const lc: LoComprado = {
      estado: "leido",
      huella: "h",
      reuniones: [{ id: "s1", titulo: "Handoff", fecha: "2026-11-10" }],
      comprado: [{ texto: "Smart Loop 1 por 3800", cita: "c", citaVerificada: true }],
      ofrecidoSinComprar: [{ texto: "Descuento del 15%", cita: "c", citaVerificada: true }],
      noCoincide: [],
      hubsSinComprar: [],
      conHandoff: true,
    };
    const b = bloqueDeLoComprado(lc, "diagnosis");
    expect(b).toContain("- Smart Loop 1");
    expect(b).not.toMatch(/3800|descuento/i);
  });
});

describe("primerObjeto", () => {
  it("toma el primer objeto balanceado, con llaves dentro de las cadenas", () => {
    expect(primerObjeto('antes {"a":"x}y","b":{"c":1}} después {"z":2}')).toEqual({ a: "x}y", b: { c: 1 } });
    expect(primerObjeto("nada")).toBeNull();
  });
});

describe("el pedido", () => {
  it("lleva la reunión, las etiquetas y el handoff, con Haiku", () => {
    const p = pedidoDeLoComprado({ cliente: "cuprica", proyecto: "Cuprica | SALES HUB", reuniones: REUNIONES, handoff: "Los 3 loops", hubs: [{ clave: "marketing_hub", nombre: "Marketing Hub" }] });
    expect(p.model).toBe("claude-haiku-4-5");
    const c = p.messages[0].content;
    expect(c).toContain("LA REUNIÓN DE HANDOFF «Cuprica | Sales & Service Handoff» (2026-11-10)");
    expect(c).toContain("marketing_hub: Marketing Hub");
    expect(c).toContain("HANDOFF ESCRITO (para comparar con la reunión)");
  });
});

describe("el bloque de los generadores", () => {
  const leido: LoComprado = {
    estado: "leido",
    huella: "h",
    reuniones: [{ id: "s1", titulo: "Cuprica | Sales & Service Handoff", fecha: "2026-11-10" }],
    comprado: [{ texto: "Smart Loop 1 · CRM & Sales Foundation", cita: "c", citaVerificada: true }],
    ofrecidoSinComprar: [
      { texto: "Smart Loop 2 · ferias y landing pages", cita: "c", citaVerificada: true },
      { texto: "Algo sin respaldo", cita: "c", citaVerificada: false },
    ],
    noCoincide: [],
    hubsSinComprar: [],
    conHandoff: true,
  };

  it("dice lo comprado y lo ofrecido sin comprar, solo con citas verificadas, y la regla de cada documento", () => {
    const d = bloqueDeLoComprado(leido, "diagnosis");
    expect(d).toContain("LO QUE EL CLIENTE COMPRÓ (LÍMITE");
    expect(d).toContain("- Smart Loop 1 · CRM & Sales Foundation");
    expect(d).toContain("- Smart Loop 2 · ferias y landing pages");
    expect(d).not.toContain("Algo sin respaldo");
    expect(d).toContain("no entra como reto, objetivo ni acción");
    expect(bloqueDeLoComprado(leido, "timeline")).toContain("No armes fases ni tareas");
    expect(bloqueDeLoComprado(leido, "planning")).toContain("no entra al plan");
  });

  it("sin reunión, sin lectura o sin nada verificado es vacío: los mensajes quedan como antes", () => {
    expect(bloqueDeLoComprado(null, "diagnosis")).toBe("");
    expect(limitaALosGeneradores(leido)).toBe(true);
    expect(limitaALosGeneradores({ ...leido, comprado: [], ofrecidoSinComprar: [] })).toBe(false);
    expect(bloqueDeLoComprado({ estado: "sin-reunion", huella: "h" }, "diagnosis")).toBe("");
    expect(bloqueDeLoComprado({ ...leido, comprado: [], ofrecidoSinComprar: [leido.ofrecidoSinComprar[1]] }, "diagnosis")).toBe("");
  });

  it("se suma al bloque de lo vendido del cronograma sin tocarlo", () => {
    expect(conLoComprado("LO VENDIDO", "")).toBe("LO VENDIDO");
    expect(conLoComprado(null, "")).toBeNull();
    expect(conLoComprado("LO VENDIDO", "COMPRADO")).toBe("LO VENDIDO\n\nCOMPRADO");
    expect(conLoComprado(null, "COMPRADO", "\n\n")).toBe("\n\nCOMPRADO");
  });

  it("avisa cuando el handoff no coincide, cuando hay hubs sin comprar y cuando no hay reunión", () => {
    expect(hayQueAvisar(leido)).toBe(false);
    expect(hayQueAvisar({ ...leido, noCoincide: [{ enElHandoff: "3 loops", enLaReunion: "1", cita: "c", citaVerificada: true }] })).toBe(true);
    // Sin una frase de la reunión que la respalde, una diferencia sola no avisa (la transcripción puede estar confundida).
    expect(hayQueAvisar({ ...leido, noCoincide: [{ enElHandoff: "6 licencias", enLaReunion: "3", cita: "c", citaVerificada: false }] })).toBe(false);
    expect(hayQueAvisar({ ...leido, hubsSinComprar: [{ clave: "content_hub", cita: "c", citaVerificada: true }] })).toBe(true);
    expect(hayQueAvisar({ ...leido, hubsSinComprar: [{ clave: "content_hub", cita: "c", citaVerificada: false }] })).toBe(false);
    // Sin reunión de handoff no hay aviso: Desarrollo, Web y los proyectos viejos no la tienen.
    expect(hayQueAvisar({ estado: "sin-reunion", huella: "h" })).toBe(false);
    expect(hayQueAvisar(null)).toBe(false);
  });
});

describe("⛔ quitarMontos: los montos DICHOS de viva voz (revisión del 4 dic)", () => {
  it.each([
    ["Marco: lo cerramos en 5 mil dólares al mes y el POS manda.", "Marco: lo cerramos y el POS manda."],
    ["unos 2 millones de colones por la implementación", "unos por la implementación"],
    ["el fee es de 3.800 mensuales, con el ERP", "el fee es, con el ERP"],
    ["nos dijo que 15k.", "nos dijo que."],
    ["la licencia cuesta 50 por usuario", "la licencia cuesta"],
    ["el precio quedó en 12 mil", "el precio quedó"],
    ["Lo cerramos por US$3,800 al mes y el POS manda el DPI.", "Lo cerramos y el POS manda el DPI."],
    // Los compuestos y los verbos de precio (revisión del 4 dic, segunda vuelta).
    ["lo cerramos en cinco mil quinientos dólares al mes, con el ERP", "lo cerramos, con el ERP"],
    ["son 3 mil 800 dólares", "son"],
    ["el proyecto vale 15 mil", "el proyecto vale"],
    ["la implementación sale en 12 mil", "la implementación sale"],
    ["unos treinta y cinco mil dólares de setup", "unos"],
    ["la licencia cuesta 2,000.", "la licencia cuesta."],
    ["el fee es de 3.800 y el POS manda", "el fee es y el POS manda"],
  ])("«%s» → «%s»", (dicho, queda) => {
    expect(quitarMontos(dicho)).toBe(queda);
  });

  it.each(["Q15,000 de setup", "S/ 1.500 al mes", "5000 euros", "10 mil pesos", "3,5 millones de quetzales", "cinco mil dólares", "dos millones de colones", "quinientos dólares mensuales", "USD 5k más IVA", "₡150.000", "son 15k al mes", "€500", "cinco mil quinientos dólares al mes", "son 3 mil 800 dólares", "veintidós mil colones", "dos y medio millones de pesos"])(
    "quetzales, soles, pesos, euros, en palabras y la «k»: «%s» no deja ningún número ni moneda",
    (dicho) => {
      expect(quitarMontos(dicho)).not.toMatch(/\d|d[oó]lares|colones|quetzales|pesos|euros|€|₡|USD|S\//i);
    },
  );

  it.each([
    "son como 15k contactos en la base",
    "pagan 3 meses por adelantado",
    "el 15 de marzo de 2026 cerramos",
    "cerramos el 15 de marzo",
    "tienen 10 mil registros y 50.000 contactos",
    "2 millones de registros al año",
    "la versión 2.3 de la API; en el Q4 2026",
    "unas 15 mil facturas al mes, 15 mil al mes",
    "HubSpot 2024 y SAP B1 10.0",
    "tres pipelines y 6 licencias de Sales",
    // Años y números que no son plata, aunque vengan detrás de una palabra de cobro.
    "Lo cerramos en 2025, con el ERP.",
    "el presupuesto 2026.",
    "el setup 2 y 3 los hace TI",
    "la cotización 3 y la 4 las vimos",
    "sale en 2 semanas",
    "el precio de uno y otro cambia",
    "son 15 mil facturas al mes",
  ])("no se come lo que no es plata (fechas, volúmenes, versiones): «%s»", (texto) => {
    expect(quitarMontos(texto)).toBe(texto);
  });
});
