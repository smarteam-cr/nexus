/**
 * Lo propuesto entra al diagnóstico (9 dic, Elías con TEC · TAE: «se genera con todo y se aprueba el entregable final»).
 * Lo que se revisa con la marca «Propuesto por Nexus» es EXACTAMENTE lo que queda al publicar, y las partes sin una pista
 * del cliente siguen sin nivel.
 */
import fs from "node:fs";
import path from "node:path";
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
  type Validez,
} from "./contenido";
import { firmaDelArea } from "./descripcion-de-la-escala";
import { VALIDADOR_ESTRICTO } from "./esquemas";
import {
  conLoPropuesto,
  marcasDeLoPropuesto,
  loPropuestoQueEntra,
  queValidaAlPublicar,
  sonLasMismasPropuestas,
} from "./lo-propuesto-en-el-diagnostico";

const VALIDEZ: Validez = {
  dimensiones: new Set(["1.1", "1.2", "1.3", "1.4", "2.1"]),
  criterios: new Set(),
  areas: new Set(["1", "2"]),
  ediciones: new Set(),
  escalaVersion: "8.6.0",
};
const AREAS = [
  { id: "1", dimensiones: [{ id: "1.1", aplica: true }, { id: "1.2", aplica: true }, { id: "1.3", aplica: true }, { id: "1.4", aplica: false }] },
  { id: "2", dimensiones: [{ id: "2.1", aplica: true }] },
];
const MARCO = { por: "marco.perez@smarteam.test", en: "2026-12-09T15:00:00.000Z" };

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

function item(
  destino: DestinoDePropuesta,
  valor: unknown,
  fuentes: ItemPropuesto["fuentes"] = [{ id: "S1", etiqueta: "Reunión del 3 dic", cita: "las oportunidades se anotan en un Excel" }],
): ItemPropuesto {
  return { id: idDelItem(destino, valor), destino, valor, fuentes, corridaId: "run-1", en: "2026-12-09T00:00:00.000Z" };
}
const nivel = (dimensionId: string, v: EstimadoGuardado, fuentes?: ItemPropuesto["fuentes"]) => item({ tipo: "nivel", dimensionId }, v, fuentes);

/** Una exploración con lo validado (1.1), lo propuesto (1.2 y 1.3), algo nuevo debajo de lo validado y una parte sin dato. */
function escenario() {
  const p12 = nivel("1.2", { nivel: "I", fuente: "reunion", porQue: "Lo anotan a mano" });
  const p13 = nivel("1.3", { nivel: "D", fuente: "hipotesis" }, [{ id: "S2", etiqueta: "Guía de la preventa" }]);
  // Mismo peso que lo validado: se ve lo validado, la sugerencia queda por revisar (no entra).
  const debajo = nivel("1.1", { nivel: "E", fuente: "reunion" });
  const area = item({ tipo: "area", areaId: "2" }, { enJuego: true, razon: "Paga Service Hub" });
  const e = estado({
    contenido: { ...contenidoVacio(), chequeo: { "1.1": { nivel: "F", fuente: "reunion", evidencia: "lo dijo Ana", validada: MARCO } } },
    propuesta: fusionarPropuestas(estado(), [p13, debajo, p12, area]),
  });
  return { e, p12, p13, debajo, area };
}

describe("lo escrito a mano se firma con lo que el diagnóstico tiene (revisión del 9 dic)", () => {
  // Lo que hace aplicarCambios (servidor.ts): firmar con el chequeo armado con lo propuesto.
  const firmarCon = (x: EstadoDeExploracion) => conLoPropuesto(x, loPropuestoQueEntra(x, AREAS, VALIDEZ), VALIDEZ, VALIDADOR_ESTRICTO).estado.contenido.chequeo;
  const entorno = (x: EstadoDeExploracion) => ({ ...x, escalaVersion: VALIDEZ.escalaVersion });

  it("la descripción a mano lleva la firma del diagnóstico armado: validar lo propuesto no la deja vieja, descartarlo sí", () => {
    const { e, p12, p13 } = escenario();
    const r = aplicarOperaciones(e, [{ op: "descripcionDeLaEscala", areaId: "1", texto: "Ventas anota en un Excel." }], VALIDEZ, VALIDADOR_ESTRICTO, MARCO, { firmarCon });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const firma = r.estado.contenido.descripcionesDeLaEscala?.["1"]?.firma;
    expect(firma).toBe(firmaDelArea(firmarCon(e), "1", entorno(e)));
    expect(firma).not.toBe(firmaDelArea(e.contenido.chequeo, "1", entorno(e)));

    // Validar las dos propuestas: lo validado queda igual a lo que se firmó.
    const validado = aplicarOperaciones(r.estado, [{ op: "usarVarias", items: [p12, p13].map((it) => ({ itemId: it.id })) }], VALIDEZ, VALIDADOR_ESTRICTO, MARCO);
    if (!validado.ok) throw new Error(validado.error);
    expect(firmaDelArea(firmarCon(validado.estado), "1", entorno(validado.estado))).toBe(firma);

    // Descartar una: el diagnóstico cambió y la firma ya no coincide.
    const descartado = aplicarOperaciones(r.estado, [{ op: "descartar", itemIds: [p12.id] }], VALIDEZ, VALIDADOR_ESTRICTO, MARCO);
    if (!descartado.ok) throw new Error(descartado.error);
    expect(firmaDelArea(firmarCon(descartado.estado), "1", entorno(descartado.estado))).not.toBe(firma);
  });

  it("sin `firmarCon`, como antes: con lo validado", () => {
    const { e } = escenario();
    const r = aplicarOperaciones(e, [{ op: "descripcionDeLaEscala", areaId: "1", texto: "Texto." }], VALIDEZ, VALIDADOR_ESTRICTO, MARCO);
    if (!r.ok) throw new Error(r.error);
    expect(r.estado.contenido.descripcionesDeLaEscala?.["1"]?.firma).toBe(firmaDelArea(e.contenido.chequeo, "1", entorno(e)));
  });
});

describe("qué propuesto entra al diagnóstico", () => {
  it("las partes que el mapa dibuja con lo propuesto, en el orden de la escala; lo de debajo de lo validado y lo que no es un nivel, no", () => {
    const { e, p12, p13 } = escenario();
    expect(loPropuestoQueEntra(e, AREAS, VALIDEZ).map((it) => it.id)).toEqual([p12.id, p13.id]);
  });

  it("⛔ sin una pista del cliente no hay nivel: la parte sin nada propuesto sigue sin nivel", () => {
    const { e } = escenario();
    const { estado: armado } = conLoPropuesto(e, loPropuestoQueEntra(e, AREAS, VALIDEZ), VALIDEZ, VALIDADOR_ESTRICTO);
    expect(armado.contenido.chequeo["2.1"]).toBeUndefined();
    expect(armado.contenido.chequeo["1.4"]).toBeUndefined();
  });

  it("lo propuesto entra sin la marca de quién lo validó; lo validado conserva la suya; lo demás del estado no cambia", () => {
    const { e, p12, p13 } = escenario();
    const r = conLoPropuesto(e, loPropuestoQueEntra(e, AREAS, VALIDEZ), VALIDEZ, VALIDADOR_ESTRICTO);
    expect(r.usadas.map((it) => it.id)).toEqual([p12.id, p13.id]);
    expect(r.estado.contenido.chequeo["1.2"]).toMatchObject({ nivel: "I", fuente: "reunion" });
    expect(r.estado.contenido.chequeo["1.2"].validada).toBeUndefined();
    expect(r.estado.contenido.chequeo["1.3"]).toMatchObject({ nivel: "D", fuente: "hipotesis" });
    expect(r.estado.contenido.chequeo["1.1"]).toEqual(e.contenido.chequeo["1.1"]);
    // Nada se usó de verdad: lo propuesto sigue propuesto, y no queda nada que deshacer.
    expect(r.estado.propuesta).toBe(e.propuesta);
    expect(r.estado.contenido.usadas).toEqual(e.contenido.usadas);
    expect(e.contenido.chequeo["1.2"]).toBeUndefined();
  });

  it("⛔ lo que se revisó es lo que queda al publicar: validar da los mismos niveles, ahora con quién y cuándo", () => {
    const { e } = escenario();
    const propuestas = loPropuestoQueEntra(e, AREAS, VALIDEZ);
    const revisado = conLoPropuesto(e, propuestas, VALIDEZ, VALIDADOR_ESTRICTO).estado.contenido.chequeo;
    const publicado = aplicarOperaciones(e, [{ op: "usarVarias", items: propuestas.map((it) => ({ itemId: it.id })) }], VALIDEZ, VALIDADOR_ESTRICTO, MARCO);
    expect(publicado.ok).toBe(true);
    if (!publicado.ok) return;
    const chequeo = publicado.estado.contenido.chequeo;
    for (const id of ["1.1", "1.2", "1.3"]) {
      const { validada, ...sinMarca } = chequeo[id];
      expect(validada, id).toBeTruthy();
      const { validada: _antes, ...revisadoSinMarca } = revisado[id];
      void _antes;
      expect(sinMarca, id).toEqual(revisadoSinMarca);
    }
    expect(chequeo["1.2"].validada).toEqual(MARCO);
    // El Resumen y las descripciones escritas con lo propuesto siguen vigentes después de publicar: la firma no mira la marca.
    expect(firmaDelArea(chequeo, "1")).toBe(firmaDelArea(revisado, "1"));
    // Lo de debajo de lo validado no se tocó: sigue propuesto.
    expect(publicado.estado.propuesta.items.some((it) => it.destino.tipo === "nivel" && it.destino.dimensionId === "1.1")).toBe(true);
  });

  it("lo que la operación no acepta no entra ni se cuenta (publicar tampoco lo valida)", () => {
    const malo = nivel("1.2", { nivel: "Z", fuente: "reunion" } as unknown as EstimadoGuardado);
    const e = estado({ propuesta: { ...propuestaVacia(), items: [malo] } });
    const r = conLoPropuesto(e, [malo], VALIDEZ, VALIDADOR_ESTRICTO);
    expect(r.usadas).toEqual([]);
    expect(r.estado.contenido.chequeo["1.2"]).toBeUndefined();
  });

  it("sin nada propuesto, el estado es el mismo", () => {
    const e = estado({ contenido: { ...contenidoVacio(), chequeo: { "1.1": { nivel: "F", fuente: "reunion" } } } });
    expect(conLoPropuesto(e, [], VALIDEZ, VALIDADOR_ESTRICTO)).toEqual({ estado: e, usadas: [] });
  });
});

describe("la marca «Propuesto por Nexus» (solo adentro)", () => {
  it("por parte: la sugerencia, la primera fuente con cita y el porqué", () => {
    const { p12, p13 } = escenario();
    const marcas = marcasDeLoPropuesto([p12, p13]);
    expect(marcas["1.2"]).toEqual({ itemId: p12.id, cita: { id: "S1", etiqueta: "Reunión del 3 dic", cita: "las oportunidades se anotan en un Excel" }, porQue: "Lo anotan a mano" });
    // Sin una fuente con cita: el porqué que dio el agente (o nada).
    expect(marcas["1.3"]).toMatchObject({ itemId: p13.id, cita: null });
  });
});

describe("«Publicar» valida exactamente lo que dijo", () => {
  it("las mismas sugerencias en cualquier orden, sí; una de más, de menos o repetida, no", () => {
    expect(sonLasMismasPropuestas(["a", "b"], ["b", "a"])).toBe(true);
    expect(sonLasMismasPropuestas(["a"], ["a", "b"])).toBe(false);
    expect(sonLasMismasPropuestas(["a", "b", "c"], ["a", "b"])).toBe(false);
    expect(sonLasMismasPropuestas(["a", "a"], ["a", "b"])).toBe(false);
    // Una pantalla vieja (sin la lista) solo publica si no hay nada propuesto.
    expect(sonLasMismasPropuestas(undefined, [])).toBe(true);
    expect(sonLasMismasPropuestas(undefined, ["a"])).toBe(false);
  });

  it("dice cuántas partes valida; sin ninguna, nada", () => {
    expect(queValidaAlPublicar(0)).toBeNull();
    expect(queValidaAlPublicar(1)).toBe("Publicar valida la parte que propuso Nexus.");
    expect(queValidaAlPublicar(8)).toBe("Publicar valida las 8 partes que propuso Nexus.");
  });
});

describe("⛔ guardas del texto (revisión del 9 dic)", () => {
  const RAIZ = path.resolve(__dirname, "../..");
  const leer = (rel: string) => fs.readFileSync(path.join(RAIZ, rel), "utf8");
  const archivos = (dir: string): string[] =>
    fs.existsSync(path.join(RAIZ, dir))
      ? fs.readdirSync(path.join(RAIZ, dir), { withFileTypes: true }).flatMap((d) =>
          d.isDirectory() ? archivos(path.join(dir, d.name)) : /\.(ts|tsx)$/.test(d.name) ? [path.join(dir, d.name)] : [],
        )
      : [];

  it("lo que ve el cliente nunca se arma con lo propuesto: ni la página pública ni la foto", () => {
    // La superficie del cliente no llega a las piezas que pintan lo propuesto.
    for (const f of [...archivos("app/external"), ...archivos("components/external"), ...archivos("lib/external")].filter((f) => !/\.test\.tsx?$/.test(f)))
      expect(leer(f), f).not.toMatch(/escalaAlPublicar|paginaParaElCse|diagnosticoConLoPropuesto|conLoPropuesto/);
    // La puerta del cliente arma la página sin lo propuesto; solo «Publicar» usa la que lo trae.
    const server = leer("lib/exploraciones/escala-para-el-cliente-server.ts");
    expect(server).toContain("return (await armarLaPagina(exploracionId, { publica: true }))?.pagina ?? null;");
    const usos = [...archivos("lib"), ...archivos("app"), ...archivos("components")].filter(
      (f) => !/\.test\.tsx?$/.test(f) && /escalaAlPublicar\(/.test(leer(f)) && !f.endsWith("escala-para-el-cliente-server.ts"),
    );
    expect(usos.map((f) => f.split(path.sep).join("/"))).toEqual(["lib/exploraciones/acceso-a-la-escala.ts"]);
    // Con algo validado al publicar, la foto se saca de lo validado (sin la marca).
    expect(leer("lib/exploraciones/acceso-a-la-escala.ts")).toContain("const pagina = propuestas.length ? await escalaParaElCliente(exploracionId) : alPublicar.pagina;");
  });

  it("el Resumen y la descripción de cada área se escriben con lo propuesto adentro", () => {
    expect(leer("lib/exploraciones/resumen-de-la-escala-server.ts")).toContain("diagnosticoConLoPropuesto(vig.general, estadoDesdeFila(fila))");
    expect(leer("lib/exploraciones/descripcion-de-la-escala-server.ts")).toContain("diagnosticoConLoPropuesto(vig.general, estadoDesdeFila(fila))");
  });
});
