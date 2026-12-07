/**
 * lib/canvas/kickoff-foto.test.ts — ¿la foto del kickoff que ve el cliente es la de hoy? (7 dic 2026)
 *
 * La barra del kickoff comparaba fechas (`contentUpdatedAt`); ahora compara lo que el cliente ve. Lo que se prueba:
 * un cambio visible cuenta (un bloque, un proceso validado en Procesos, la portada sin cronograma a la vista), y lo
 * que el cliente no ve no (lo oculto, la portada cuando el cronograma se ve, el orden de las claves del JSONB).
 */
import { describe, expect, it } from "vitest";
import { jsonCanonico, kickoffDistintoDeLoPublicado, kickoffSinSubir, type ComoLoVeElCliente } from "./kickoff-foto";

const foto = () => ({
  sections: [
    { id: "s1", key: "bienvenida", label: "Bienvenida", titleOverride: null, eyebrowOverride: null, order: 0, blocks: [{ id: "b1", blockType: "TEXT", content: "Hola", data: null }] },
    { id: "s2", key: "alcance", label: "Alcance", titleOverride: null, eyebrowOverride: null, order: 1, blocks: [{ id: "b2", blockType: "TEXT", content: "CRM", data: { x: 1 } }] },
  ],
  procesos: [{ id: "p1", nombre: "Ventas", pasos: ["Lead", "Cierre"] }],
  portada: { semanas: 8, fases: 3, arranqueISO: "2026-11-02T15:00:00.000Z" },
});
const visible: ComoLoVeElCliente = { ocultas: [], cronogramaALaVista: false };

describe("kickoffDistintoDeLoPublicado", () => {
  it("igual: no hay cambios, aunque el JSONB devuelva las claves en otro orden", () => {
    const a = foto();
    const b = JSON.parse(jsonCanonico(foto())) as unknown;
    const invertida = { portada: a.portada, procesos: a.procesos, sections: a.sections };
    expect(kickoffDistintoDeLoPublicado(invertida, b, visible)).toBe(false);
  });

  it("un bloque editado cuenta", () => {
    const hoy = foto();
    hoy.sections[1].blocks[0].content = "CRM + Service";
    expect(kickoffDistintoDeLoPublicado(foto(), hoy, visible)).toBe(true);
  });

  it("un proceso validado en Procesos (no estampa contentUpdatedAt) cuenta", () => {
    const hoy = foto();
    hoy.procesos.push({ id: "p2", nombre: "Servicio", pasos: ["Ticket"] });
    expect(kickoffDistintoDeLoPublicado(foto(), hoy, visible)).toBe(true);
  });

  it("lo oculto no cuenta: una sección, un proceso o todos los procesos", () => {
    const hoy = foto();
    hoy.sections[1].blocks[0].content = "otra cosa";
    hoy.procesos[0].nombre = "otro";
    expect(kickoffDistintoDeLoPublicado(foto(), hoy, { ocultas: ["s2", "p1"], cronogramaALaVista: false })).toBe(false);
    expect(kickoffDistintoDeLoPublicado(foto(), hoy, { ocultas: ["s2", "procesos"], cronogramaALaVista: false })).toBe(false);
  });

  it("la portada cuenta solo si el cronograma no se ve dentro del kickoff", () => {
    const hoy = foto();
    hoy.portada.semanas = 10;
    expect(kickoffDistintoDeLoPublicado(foto(), hoy, visible)).toBe(true);
    expect(kickoffDistintoDeLoPublicado(foto(), hoy, { ocultas: [], cronogramaALaVista: true })).toBe(false);
  });

  it("una foto de antes del 20 oct (sin portada) con el cronograma a la vista no marca cambios", () => {
    const vieja: Record<string, unknown> = foto();
    delete vieja.portada;
    expect(kickoffDistintoDeLoPublicado(vieja, foto(), { ocultas: [], cronogramaALaVista: true })).toBe(false);
  });

  it("la portada se compara por DÍA de arranque: la misma fecha a otra hora no cuenta, otro día sí", () => {
    const hoy = foto();
    hoy.portada.arranqueISO = "2026-11-02T06:00:00.000Z";
    expect(kickoffDistintoDeLoPublicado(foto(), hoy, visible)).toBe(false);
    hoy.portada.arranqueISO = "2026-11-09T06:00:00.000Z";
    expect(kickoffDistintoDeLoPublicado(foto(), hoy, visible)).toBe(true);
  });

  it("una fila de portada vacía es igual que ninguna (fotos de antes del 20 oct)", () => {
    const vieja: Record<string, unknown> = foto();
    delete vieja.portada;
    const hoy: Record<string, unknown> = foto();
    hoy.portada = { semanas: null, fases: null, arranqueISO: null };
    expect(kickoffDistintoDeLoPublicado(vieja, hoy, visible)).toBe(false);
  });
});

describe("kickoffSinSubir (la barra del kickoff)", () => {
  const ayer = new Date("2026-12-06T12:00:00.000Z");
  const hoyMismo = new Date("2026-12-07T12:00:00.000Z");
  const base = { ocultas: [] as string[], cronogramaALaVista: false };

  it("con foto publicada decide el CONTENIDO, no la fecha: editar y dejarlo igual no enciende la barra", () => {
    expect(kickoffSinSubir({ ...base, foto: foto(), hoy: foto(), publicadoEn: ayer, editadoEn: hoyMismo })).toBe(false);
  });

  it("…y un cambio que no estampó la fecha (un proceso validado en Procesos) sí la enciende", () => {
    const hoy = foto();
    hoy.procesos.push({ id: "p2", nombre: "Servicio", pasos: ["Ticket"] });
    expect(kickoffSinSubir({ ...base, foto: foto(), hoy, publicadoEn: hoyMismo, editadoEn: ayer })).toBe(true);
  });

  it("sin foto (nunca se subió): la regla de fechas", () => {
    expect(kickoffSinSubir({ ...base, foto: null, hoy: foto(), publicadoEn: null, editadoEn: ayer })).toBe(true);
    expect(kickoffSinSubir({ ...base, foto: null, hoy: foto(), publicadoEn: null, editadoEn: null })).toBe(false);
  });

  it("si no se pudo armar la foto de hoy, vuelve a la regla de fechas en vez de apagar la barra", () => {
    expect(kickoffSinSubir({ ...base, foto: foto(), hoy: null, publicadoEn: ayer, editadoEn: hoyMismo })).toBe(true);
    expect(kickoffSinSubir({ ...base, foto: foto(), hoy: null, publicadoEn: hoyMismo, editadoEn: ayer })).toBe(false);
  });
});
