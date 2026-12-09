/**
 * Qué propuso Nexus en el Diagnóstico de rendimiento, quién lo validó y qué hace «Generar con Nexus» (26 nov; 9 dic: lo
 * propuesto entra al diagnóstico y se valida al publicar, un clic lee y escribe).
 */
import { describe, expect, it } from "vitest";
import {
  aplicarOperaciones,
  contenidoVacio,
  fusionarPropuestas,
  idDelItem,
  propuestaVacia,
  type DestinoDePropuesta,
  type EstadoDeExploracion,
  type EstimadoGuardado,
  type ItemPropuesto,
  type Operacion,
  type Validez,
} from "./contenido";
import { CambiosSchema, leerContenido, VALIDADOR_ESTRICTO } from "./esquemas";
import { posicionesDelMapa } from "./mapa";
import {
  cuentaDeLaValidacion,
  enlaceDeLoSinDato,
  estadoDeLaParte,
  franjaDeArriba,
  fraseDeLaValidacion,
  lineaDeLaValidacion,
  marcaDelRiel,
  nombreDeQuienValido,
  paraValidar,
  partesQueCuentan,
  partesPropuestasPorNexus,
  porQueQuedoAtras,
  queHaceGenerar,
  alClienteSegun,
  validacionDelArea,
} from "./validar-la-escala";

const VALIDEZ: Validez = {
  dimensiones: new Set(["1.1", "1.2", "1.3", "1.4", "2.1"]),
  criterios: new Set(),
  areas: new Set(["1", "2"]),
  ediciones: new Set(),
  escalaVersion: "8.6.0",
};
const MARCO = { por: "marco.perez@smarteam.test", en: "2026-11-26T15:00:00.000Z" };
const aplicar = (e: EstadoDeExploracion, ops: Operacion[], quien = MARCO) => aplicarOperaciones(e, ops, VALIDEZ, VALIDADOR_ESTRICTO, quien);

function estado(parcial: Partial<EstadoDeExploracion> = {}): EstadoDeExploracion {
  return {
    contenido: contenidoVacio(),
    propuesta: propuestaVacia(),
    areas: ["1"],
    edicion: null,
    perfilCierre: "con equipo",
    perfilDespues: "continua",
    responsableEmail: null,
    archivada: false,
    ...parcial,
  };
}

function item(destino: DestinoDePropuesta, valor: unknown): ItemPropuesto {
  return { id: idDelItem(destino, valor), destino, valor, fuentes: [{ id: "S1", etiqueta: "Reunión del martes", cita: "lo dijo" }], corridaId: "run-1", en: "2026-11-20T00:00:00.000Z" };
}
const nivel = (dimensionId: string, v: EstimadoGuardado) => item({ tipo: "nivel", dimensionId }, v);

/** Las áreas de la escala, en corto: dos áreas, la 1 con cuatro partes (la 1.4 no aplica) y la 2 con una. */
const AREAS = [
  { id: "1", dimensiones: [{ id: "1.1", aplica: true }, { id: "1.2", aplica: true }, { id: "1.3", aplica: true }, { id: "1.4", aplica: false }] },
  { id: "2", dimensiones: [{ id: "2.1", aplica: true }] },
];

/** Lo que ve la pantalla: el mapa, las partes que cuentan, lo que hay que validar y la cuenta. */
function pantalla(e: EstadoDeExploracion) {
  const pendientes = e.propuesta.items;
  const posiciones = posicionesDelMapa(e, pendientes);
  const partes = partesQueCuentan(AREAS, e.areas, posiciones);
  // Como el lienzo: lo pendiente que no es una hipótesis de nivel (las hipótesis salen del mapa).
  const revisables = pendientes.filter((it) => !(it.destino.tipo === "nivel" && ["test", "hipotesis"].includes((it.valor as EstimadoGuardado).fuente)));
  return {
    posiciones,
    partes,
    items: paraValidar({ partes, posiciones, revisablesDeLaEscala: revisables }),
    cuenta: cuentaDeLaValidacion({ partes, posiciones, confirmado: e.contenido.chequeo, pendientes: revisables }),
  };
}

describe("el estado de cada parte: propuesta (sin rótulo), validada o sin dato", () => {
  it("lo que propuso Nexus y nadie usó está por validar; lo confirmado, validado; sin nada, sin dato", () => {
    const e = estado({
      contenido: { ...contenidoVacio(), chequeo: { "1.1": { nivel: "F", fuente: "reunion" } } },
      propuesta: fusionarPropuestas(estado(), [nivel("1.2", { nivel: "I", fuente: "hipotesis" })]),
    });
    const { posiciones } = pantalla(e);
    expect(estadoDeLaParte(posiciones["1.1"])).toBe("validada");
    expect(estadoDeLaParte(posiciones["1.2"])).toBe("propuesta");
    expect(estadoDeLaParte(posiciones["1.3"])).toBe("sinDato");
  });

  it("lo que dijo el cliente encima de una hipótesis ya usada vuelve a estar por validar", () => {
    const e = estado({
      contenido: { ...contenidoVacio(), chequeo: { "1.1": { nivel: "I", fuente: "hipotesis" } } },
      propuesta: fusionarPropuestas(estado(), [nivel("1.1", { nivel: "F", fuente: "reunion" })]),
    });
    expect(estadoDeLaParte(pantalla(e).posiciones["1.1"])).toBe("propuesta");
  });
});

describe("qué falta validar", () => {
  const e = estado({
    areas: ["1"],
    contenido: { ...contenidoVacio(), chequeo: { "1.1": { nivel: "F", fuente: "reunion", validada: MARCO } } },
    propuesta: fusionarPropuestas(estado(), [
      nivel("1.3", { nivel: "D", fuente: "reunion" }),
      nivel("1.2", { nivel: "I", fuente: "hipotesis" }),
      item({ tipo: "area", areaId: "2" }, { enJuego: true, razon: "Paga Service Hub" }),
    ]),
  });

  it("cuentan las partes que aplican de las áreas en juego o con algo; la que no aplica, no", () => {
    expect(pantalla(e).partes).toEqual(["1.1", "1.2", "1.3"]);
  });

  it("se recorre en el orden de la escala, y después lo demás de la pieza, sin repetir", () => {
    const ids = pantalla(e).items.map((it) => (it.destino.tipo === "nivel" ? it.destino.dimensionId : it.destino.tipo));
    expect(ids).toEqual(["1.2", "1.3", "area"]);
  });

  it("9 dic: «2 de 3 partes propuestas por Nexus · se validan al publicar · 1 por revisar», y el riel dice 3 con su porqué", () => {
    const { cuenta } = pantalla(e);
    expect(cuenta).toMatchObject({ porValidar: 2, alPublicar: 2, validadas: 1, sinDato: 0, conAlgo: 3, otras: 1 });
    expect(lineaDeLaValidacion(cuenta)).toEqual({ texto: "2 de 3 partes propuestas por Nexus · se validan al publicar · 1 por revisar", completa: false });
    expect(marcaDelRiel(cuenta)).toEqual({ corto: "3", largo: "2 partes propuestas por Nexus y 1 cambio por revisar", estado: "pendiente" });
  });

  it("lo nuevo debajo de lo validado (que no pesa más) no entra al diagnóstico: queda por revisar, publicar no lo toca", () => {
    const debajo = estado({
      contenido: { ...contenidoVacio(), chequeo: { "1.1": { nivel: "F", fuente: "reunion", validada: MARCO } } },
      propuesta: fusionarPropuestas(estado(), [nivel("1.1", { nivel: "I", fuente: "reunion" }), nivel("1.2", { nivel: "D", fuente: "reunion" })]),
    });
    const { cuenta, posiciones } = pantalla(debajo);
    expect(posiciones["1.1"]).toMatchObject({ origen: "confirmado" });
    expect(cuenta).toMatchObject({ porValidar: 2, alPublicar: 1 });
    expect(lineaDeLaValidacion(cuenta)?.texto).toBe("1 de 2 partes propuestas por Nexus · se validan al publicar · 1 por revisar");
  });

  it("con todas las partes validadas y solo otro cambio, «Falta revisar 1 cambio que propuso Nexus»", () => {
    const solo = estado({
      contenido: { ...contenidoVacio(), chequeo: { "1.1": { nivel: "F", fuente: "reunion" }, "1.2": { nivel: "F", fuente: "reunion" }, "1.3": { nivel: "F", fuente: "reunion" } } },
      propuesta: fusionarPropuestas(estado(), [item({ tipo: "area", areaId: "2" }, { enJuego: true, razon: "Paga Service Hub" })]),
    });
    expect(lineaDeLaValidacion(pantalla(solo).cuenta)?.texto).toBe("Falta revisar 1 cambio que propuso Nexus");
    expect(marcaDelRiel(pantalla(solo).cuenta).largo).toBe("1 cambio por revisar");
  });

  it("sin nada propuesto ni validado no hay línea, y el riel queda vacío", () => {
    const c = pantalla(estado()).cuenta;
    expect(lineaDeLaValidacion(c)).toBeNull();
    expect(marcaDelRiel(c)).toMatchObject({ corto: "", estado: "vacia" });
  });
});

describe("quién validó", () => {
  it("usar lo que propuso Nexus guarda quién y cuándo, y la línea lo dice cuando no falta nada", () => {
    const h = nivel("1.2", { nivel: "I", fuente: "hipotesis" });
    const r = aplicar(estado({ propuesta: fusionarPropuestas(estado(), [h]) }), [{ op: "usar", itemId: h.id }]);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.estado.contenido.chequeo["1.2"]).toEqual({ nivel: "I", fuente: "hipotesis", validada: MARCO });
    const { cuenta } = pantalla(r.estado);
    expect(cuenta).toMatchObject({ porValidar: 0, validadas: 1, sinDato: 2, quienes: [MARCO.por], ultima: MARCO.en });
    expect(lineaDeLaValidacion(cuenta)).toEqual({ texto: "Niveles validados por Marco · 26 nov", completa: true });
    expect(marcaDelRiel(cuenta)).toEqual({ corto: "✓", largo: "Todo validado · 2 sin dato", estado: "generada" });
  });

  it("marcar el nivel a mano también lo guarda; la persona que manda el cambio no lo puede inventar", () => {
    const r = aplicar(estado(), [{ op: "nivel", dimensionId: "1.1", estimado: { nivel: "E", fuente: "vendedor", validada: { por: "otra@x.test", en: "2020-01-01T00:00:00.000Z" } } }]);
    expect(r.ok && r.estado.contenido.chequeo["1.1"].validada).toEqual(MARCO);
  });

  it("deshacer un uso devuelve lo de antes, sin la marca de quien lo usó", () => {
    const h = nivel("1.2", { nivel: "I", fuente: "hipotesis" });
    const usado = aplicar(estado({ propuesta: fusionarPropuestas(estado(), [h]) }), [{ op: "usar", itemId: h.id }]);
    if (!usado.ok) throw new Error(usado.error);
    const deshecho = aplicar(usado.estado, [{ op: "deshacerUso", ids: [h.id] }]);
    expect(deshecho.ok).toBe(true);
    if (!deshecho.ok) return;
    expect(deshecho.estado.contenido.chequeo["1.2"]).toBeUndefined();
    expect(deshecho.estado.propuesta.items.map((it) => it.id)).toContain(h.id);
  });

  it("«copia» (lo medido que se copia de la preventa) no pasa el esquema de la pantalla: nadie se salta la marca", () => {
    const r = CambiosSchema.parse({ version: 1, operaciones: [{ op: "nivel", dimensionId: "1.1", estimado: { nivel: "F", fuente: "vendedor" }, copia: true }] });
    expect(r.operaciones[0]).not.toHaveProperty("copia");
    // Lo que sí entra por el servidor, tal cual: con la marca de allá (o sin ninguna).
    const allá = { por: "ana.rojas@smarteam.test", en: "2026-11-01T00:00:00.000Z" };
    const copiado = aplicar(estado(), [{ op: "nivel", dimensionId: "1.1", estimado: { nivel: "F", fuente: "reunion", validada: allá }, copia: true }]);
    expect(copiado.ok && copiado.estado.contenido.chequeo["1.1"].validada).toEqual(allá);
  });

  it("la marca sobrevive a leer lo guardado", () => {
    const c = leerContenido({ chequeo: { "1.1": { nivel: "F", fuente: "reunion", validada: MARCO } } });
    expect(c.chequeo["1.1"].validada).toEqual(MARCO);
  });

  it("con varias personas, las nombra (la más reciente primero); lo de antes de la marca valida sin nombre", () => {
    const base = { partes: ["1.1", "1.2", "1.3"], pendientes: [] };
    const posiciones = posicionesDelMapa(
      estado({ contenido: { ...contenidoVacio(), chequeo: { "1.1": { nivel: "F", fuente: "reunion" }, "1.2": { nivel: "F", fuente: "reunion" }, "1.3": { nivel: "F", fuente: "reunion" } } } }),
      [],
    );
    const varias = cuentaDeLaValidacion({
      ...base,
      posiciones,
      confirmado: { "1.1": { validada: MARCO }, "1.2": { validada: { por: "ana.rojas@smarteam.test", en: "2026-11-27T10:00:00.000Z" } }, "1.3": {} },
    });
    expect(lineaDeLaValidacion(varias)?.texto).toBe("Niveles validados por Ana y Marco · 27 nov");
    expect(lineaDeLaValidacion(varias, "ana.rojas@smarteam.test")?.texto).toBe("Niveles validados por ti y Marco · 27 nov");
    const sinMarca = cuentaDeLaValidacion({ ...base, posiciones, confirmado: {} });
    expect(lineaDeLaValidacion(sinMarca)?.texto).toBe("Niveles validados");
  });

  it("el nombre sale del correo", () => {
    expect(nombreDeQuienValido("marco.perez@smarteam.test")).toBe("Marco");
    expect(nombreDeQuienValido("lucia_v@x.test")).toBe("Lucia");
    expect(nombreDeQuienValido("Yo@x.test", "yo@x.test")).toBe("ti");
  });
});

describe("la cuenta de cada área", () => {
  it("«1 validada · 1 propuesta por Nexus · 1 sin dato»; con `de`, «1 de 3 validadas»", () => {
    const e = estado({
      contenido: { ...contenidoVacio(), chequeo: { "1.1": { nivel: "F", fuente: "reunion" } } },
      propuesta: fusionarPropuestas(estado(), [nivel("1.2", { nivel: "I", fuente: "hipotesis" })]),
    });
    const c = validacionDelArea(AREAS[0].dimensiones, pantalla(e).posiciones);
    expect(c).toEqual({ validadas: 1, porValidar: 1, porRevisar: 0, sinDato: 1 });
    expect(fraseDeLaValidacion(c)).toBe("1 validada · 1 propuesta por Nexus · 1 sin dato");
    expect(fraseDeLaValidacion(c, 3)).toBe("1 de 3 validadas · 1 propuesta por Nexus · 1 sin dato");
    expect(fraseDeLaValidacion({ validadas: 2, porValidar: 3, sinDato: 0 })).toBe("2 validadas · 3 propuestas por Nexus");
  });

  it("lo nuevo debajo de lo validado es «por revisar», como en la línea de arriba: publicar no lo valida (revisión del 9 dic)", () => {
    const e = estado({
      contenido: { ...contenidoVacio(), chequeo: { "1.1": { nivel: "F", fuente: "reunion" } } },
      propuesta: fusionarPropuestas(estado(), [nivel("1.1", { nivel: "E", fuente: "reunion" }), nivel("1.2", { nivel: "I", fuente: "reunion" })]),
    });
    const c = validacionDelArea(AREAS[0].dimensiones, pantalla(e).posiciones);
    expect(c).toEqual({ validadas: 0, porValidar: 1, porRevisar: 1, sinDato: 1 });
    expect(fraseDeLaValidacion(c)).toBe("0 validadas · 1 propuesta por Nexus · 1 por revisar · 1 sin dato");
  });
});

describe("«Generar con Nexus»: un clic lee lo nuevo y escribe el diagnóstico (9 dic)", () => {
  const alDia = { estado: "alDia" as const, boton: { fuerte: false } };
  const resumen = { hay: true, corriendo: false, detenida: false, atrasado: false };

  it("una cuenta con niveles copiados de la preventa, nunca leída y sin diagnóstico: lee y escribe en el mismo clic", () => {
    expect(queHaceGenerar({ linea: { estado: "sinUbicar", boton: { fuerte: true } }, conAlgo: true, resumen: { ...resumen, hay: false } })).toMatchObject({
      accion: "generar",
      ubicar: true,
      fuerte: true,
    });
  });

  it("con Nexus leyendo o escribiendo, espera", () => {
    expect(queHaceGenerar({ linea: { estado: "ubicando", boton: { fuerte: false } }, conAlgo: true, resumen }).accion).toBe("esperar");
    expect(queHaceGenerar({ linea: alDia, conAlgo: true, resumen: { ...resumen, corriendo: true } }).accion).toBe("esperar");
  });

  it("con algo que la escala no leyó, lee y escribe (aunque el diagnóstico esté atrasado)", () => {
    expect(queHaceGenerar({ linea: { estado: "nuevas", boton: { fuerte: true } }, conAlgo: true, resumen: { ...resumen, atrasado: true } })).toMatchObject({ ubicar: true, fuerte: true });
    // Una reunión que cambió de clase también se vuelve a leer.
    expect(queHaceGenerar({ linea: { estado: "resumenAtrasado", boton: { fuerte: true } }, conAlgo: true, resumen }).ubicar).toBe(true);
  });

  it("⛔ nada espera a que alguien valide: lo que hace no mira lo propuesto (no hay `porValidar` que pasarle)", () => {
    const que = queHaceGenerar({ linea: { estado: "nuevas", boton: { fuerte: true } }, conAlgo: true, resumen });
    // Antes del 9 dic, con algo por validar, lo nuevo por leer no se destacaba.
    expect(que).toMatchObject({ accion: "generar", ubicar: true, fuerte: true });
  });

  it("sin nada nuevo que leer: escribe el diagnóstico que falta, o el que quedó atrás, sin gastar una lectura", () => {
    expect(queHaceGenerar({ linea: alDia, conAlgo: true, resumen: { ...resumen, hay: false } })).toMatchObject({ ubicar: false, fuerte: true, queHace: "Escribe el diagnóstico con lo que hay" });
    expect(queHaceGenerar({ linea: alDia, conAlgo: true, resumen: { ...resumen, atrasado: true } })).toMatchObject({ ubicar: false, queHace: "Vuelve a escribir el diagnóstico con lo que hay" });
    expect(queHaceGenerar({ linea: { estado: "resumenAtrasado", boton: { fuerte: false } }, conAlgo: true, resumen }).ubicar).toBe(false);
    expect(queHaceGenerar({ linea: alDia, conAlgo: true, resumen: { ...resumen, detenida: true } })).toMatchObject({ accion: "generar", ubicar: false });
  });

  it("sin nada en la escala no escribe un diagnóstico vacío: lee primero; al día, vuelve a leer y escribir sin destacarse", () => {
    expect(queHaceGenerar({ linea: alDia, conAlgo: false, resumen: { ...resumen, hay: false } })).toMatchObject({ ubicar: true, fuerte: true });
    // Todo al día (revisión del 9 dic): vuelve a leer, y escribe otra vez solo si la lectura propone algo.
    expect(queHaceGenerar({ linea: alDia, conAlgo: true, resumen })).toMatchObject({ accion: "generar", ubicar: true, fuerte: false, soloSiPropone: true });
    expect(queHaceGenerar({ linea: alDia, conAlgo: false, resumen: { ...resumen, hay: false } }).soloSiPropone).toBeUndefined();
  });
});

describe("arriba del diagnóstico (27 nov: la misma información, mejor ordenada; 9 dic: el botón siempre en la franja)", () => {
  it("sin diagnóstico, siempre el recuadro de «Falta generar el diagnóstico», haga lo que haga el botón", () => {
    expect(franjaDeArriba({ hayResumen: false, accion: "generar", ubicar: false, fuerte: true, atrasado: false })).toBe("sinDiagnostico");
    expect(franjaDeArriba({ hayResumen: false, accion: "generar", ubicar: true, fuerte: false, atrasado: true })).toBe("sinDiagnostico");
    expect(franjaDeArriba({ hayResumen: false, accion: "esperar", ubicar: false, fuerte: false, atrasado: false })).toBe("sinDiagnostico");
  });
  it("con diagnóstico: lo nuevo por leer es una franja, quedar atrás la amarilla; trabajando o al día, nada", () => {
    expect(franjaDeArriba({ hayResumen: true, accion: "generar", ubicar: false, fuerte: true, atrasado: true })).toBe("atras");
    expect(franjaDeArriba({ hayResumen: true, accion: "generar", ubicar: true, fuerte: true, atrasado: false })).toBe("nuevo");
    expect(franjaDeArriba({ hayResumen: true, accion: "generar", ubicar: true, fuerte: false, atrasado: false })).toBeNull();
    // Mientras Nexus trabaja lo dice su progreso, no una franja.
    expect(franjaDeArriba({ hayResumen: true, accion: "esperar", ubicar: false, fuerte: false, atrasado: true })).toBeNull();
  });
  it("⛔ con lo propuesto sin validar y el diagnóstico atrás, la franja amarilla ofrece escribirlo otra vez", () => {
    const que = queHaceGenerar({ linea: { estado: "alDia", boton: { fuerte: false } }, conAlgo: true, resumen: { hay: true, corriendo: false, detenida: false, atrasado: true } });
    expect(que).toMatchObject({ accion: "generar", ubicar: false, fuerte: true });
    expect(franjaDeArriba({ hayResumen: true, ...que, atrasado: true })).toBe("atras");
  });

  it("lo propuesto de un equipo que el cliente no ve no se cuenta como «se valida al publicar» (revisión del 9 dic)", () => {
    expect(alClienteSegun(undefined)("2.1")).toBe(true);
    expect(alClienteSegun(["1"])("1.2")).toBe(true);
    expect(alClienteSegun(["1"])("2.1")).toBe(false);
    expect(alClienteSegun(["1"])("12.1")).toBe(false);
    const posiciones = {
      "1.2": { origen: "propuesto" as const, pendiente: nivel("1.2", { nivel: "I", fuente: "reunion" }) },
      "2.1": { origen: "propuesto" as const, pendiente: nivel("2.1", { nivel: "I", fuente: "reunion" }) },
    } as unknown as Parameters<typeof cuentaDeLaValidacion>[0]["posiciones"];
    const base = { partes: ["1.2", "2.1"], posiciones, confirmado: {}, pendientes: [] };
    expect(cuentaDeLaValidacion(base).alPublicar).toBe(2);
    expect(cuentaDeLaValidacion({ ...base, alCliente: alClienteSegun(["1"]) })).toMatchObject({ porValidar: 2, alPublicar: 1 });
  });

  it("con muchas, nombra las primeras y dice cuántas más (después de generar es lo normal)", () => {
    const dims = Array.from({ length: 6 }, (_, i) => ({ id: `9.${i + 1}`, nombre: `Parte ${i + 1}`, aplica: true }));
    const posiciones = Object.fromEntries(dims.map((d) => [d.id, { origen: "propuesto" as const, pendiente: nivel(d.id, { nivel: "I", fuente: "reunion" }) }]));
    expect(partesPropuestasPorNexus([{ nombre: "Ventas", dimensiones: dims }], dims.map((d) => d.id), posiciones)).toBe(
      "Propuestas por Nexus, ya en el diagnóstico: Ventas › Parte 1, Ventas › Parte 2, Ventas › Parte 3 y 3 más. Se validan al publicar.",
    );
  });

  it("nombra las partes que propuso Nexus y ya están en el diagnóstico (se validan al publicar); sin ninguna, nada", () => {
    const areas = [
      { nombre: "Ventas", dimensiones: [{ id: "v1", nombre: "Seguimiento", aplica: true }, { id: "v2", nombre: "Pronóstico", aplica: true }, { id: "v3", nombre: "No aplica", aplica: false }] },
      { nombre: "Servicio", dimensiones: [{ id: "s1", nombre: "Tickets", aplica: true }, { id: "s2", nombre: "Encuestas", aplica: true }] },
    ];
    const pendiente = { id: "x" };
    const posiciones = {
      v1: { origen: "propuesto", pendiente },
      v2: { origen: "confirmado" },
      v3: { origen: "propuesto", pendiente },
      // Lo validado con algo nuevo debajo: se ve lo validado, no es de lo que publicar valida.
      s1: { origen: "confirmado", pendiente, porRevisar: true },
      s2: { origen: "propuesto", pendiente },
    } as unknown as Parameters<typeof partesPropuestasPorNexus>[2];
    expect(partesPropuestasPorNexus(areas, ["v1", "v2", "v3", "s1", "s2"], posiciones)).toBe(
      "Propuestas por Nexus, ya en el diagnóstico: Ventas › Seguimiento, Servicio › Encuestas. Se validan al publicar.",
    );
    expect(partesPropuestasPorNexus(areas, ["v2", "s1"], posiciones)).toBeNull();
    expect(partesPropuestasPorNexus(areas, ["v1"], posiciones)).toBe("Propuesta por Nexus, ya en el diagnóstico: Ventas › Seguimiento. Se valida al publicar.");
  });
  it("el porqué de la franja amarilla, del más fuerte al más suave", () => {
    const nada = { detenida: false, escalaCambio: false, notas: 0, formatoViejo: false, lineaAtrasada: null };
    expect(porQueQuedoAtras({ ...nada, detenida: true, escalaCambio: true })).toBe("Nexus se detuvo antes de terminar.");
    expect(porQueQuedoAtras({ ...nada, escalaCambio: true, notas: 2 })).toBe("Los niveles se movieron después de generarlo.");
    expect(porQueQuedoAtras({ ...nada, notas: 1 })).toBe("Llegó una respuesta o nota que todavía no leyó.");
    expect(porQueQuedoAtras({ ...nada, notas: 3 })).toBe("Llegaron 3 respuestas o notas que todavía no leyó.");
    expect(porQueQuedoAtras({ ...nada, formatoViejo: true })).toMatch(/^Está en el formato del 9 nov/);
    expect(porQueQuedoAtras({ ...nada, lineaAtrasada: "El Resumen no leyó 2 reuniones nuevas." })).toBe("El Resumen no leyó 2 reuniones nuevas.");
    expect(porQueQuedoAtras(nada)).toBe("Hay algo nuevo que todavía no leyó.");
  });
  it("lo sin dato invita a responderlo; sin nada, no hay enlace", () => {
    expect(enlaceDeLoSinDato(0)).toBeNull();
    expect(enlaceDeLoSinDato(1)).toBe("1 sin dato: respóndela para afinar el resultado");
    expect(enlaceDeLoSinDato(9)).toBe("9 sin dato: respóndelas para afinar el resultado");
  });
});
