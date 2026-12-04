/**
 * Las firmas sin candados (lib/firmas/firmas.ts) y su huella (lib/firmas/huella.ts): lo que falta al firmar en palabras
 * simples, la entry `__firmas` sin tocar las demás, y la caída sola cuando cambia el contenido.
 */
import { describe, expect, it } from "vitest";
import { CLAVE_DE_LOS_COMENTARIOS } from "@/lib/recorridos/comentarios";
import {
  aceptoLoQueFalta,
  CLAVE_DE_LAS_FIRMAS,
  conFirma,
  estadoDeLasFirmas,
  firmasDe,
  loQueFaltaAlFirmar,
  sinFirma,
  type Firma,
} from "./firmas";
import { huellaDelContenido, type SeccionParaLaHuella } from "./huella";

const firma = (papel: Firma["papel"], huella: string, sinCumplir: string[] = []): Firma => ({
  papel,
  por: papel === "tecnica" ? "Alejandro" : "Elías",
  porEmail: "x@smarteamcr.com",
  en: "2026-12-04T10:00:00.000Z",
  huella,
  sinCumplir,
});

const SECCIONES: SeccionParaLaHuella[] = [
  { key: "portada", titleOverride: null, hidden: false, data: [["CARD", null, { headline: "Un negocio por compra", tags: ["HubSpot"] }]] },
  { key: "tramas", titleOverride: null, hidden: false, data: [["CARD", null, { intro: "", tramas: [{ id: "T1" }] }]] },
];

describe("lo que falta al firmar, en palabras simples", () => {
  const nada = estadoDeLasFirmas([], "h1");

  it("Validado sin nada antes: sin el CSE, sin la técnica de Alejandro y sin el recorrido", () => {
    expect(loQueFaltaAlFirmar("validado", nada, false)).toEqual([
      "Valido sin la firma del CSE",
      "Valido sin la firma técnica de Alejandro",
      "Valido sin haber hecho el recorrido",
    ]);
  });

  it("con las firmas de antes vigentes y el recorrido hecho, no falta nada; la técnica no espera a Validado", () => {
    const antes = estadoDeLasFirmas([firma("cse", "h1"), firma("tecnica", "h1")], "h1");
    expect(loQueFaltaAlFirmar("validado", antes, true)).toEqual([]);
    expect(loQueFaltaAlFirmar("tecnica", estadoDeLasFirmas([firma("cse", "h1")], "h1"), true)).toEqual([]);
    expect(loQueFaltaAlFirmar("cse", nada, false)).toEqual(["Firmo sin haber hecho el recorrido"]);
  });

  it("una firma que se cayó no cuenta como firmada", () => {
    const caida = estadoDeLasFirmas([firma("cse", "vieja"), firma("tecnica", "h1")], "h1");
    expect(loQueFaltaAlFirmar("validado", caida, true)).toEqual(["Valido sin la firma del CSE"]);
  });

  it("lo aceptado tiene que cubrir lo que falta hoy", () => {
    expect(aceptoLoQueFalta(["a", "b"], ["b", "a", "c"])).toBe(true);
    expect(aceptoLoQueFalta(["a", "b"], ["a"])).toBe(false);
    expect(aceptoLoQueFalta([], [])).toBe(true);
  });
});

describe("las firmas en el Json del canvas", () => {
  it("una por papel, en su entry, sin tocar las demás; firmar de nuevo reemplaza", () => {
    const otras = [{ key: CLAVE_DE_LOS_COMENTARIOS, label: CLAVE_DE_LOS_COMENTARIOS, comentarios: [] }];
    let s = conFirma(otras, firma("validado", "h1", ["Valido sin la firma técnica de Alejandro"]));
    s = conFirma(s, firma("cse", "h1"));
    s = conFirma(s, firma("cse", "h2"));
    expect(s.filter((e) => e.key !== CLAVE_DE_LAS_FIRMAS)).toEqual(otras);
    expect(firmasDe(s).map((f) => [f.papel, f.huella, f.sinCumplir])).toEqual([
      ["cse", "h2", []],
      ["validado", "h1", ["Valido sin la firma técnica de Alejandro"]],
    ]);
    expect(firmasDe(sinFirma(s, "cse")).map((f) => f.papel)).toEqual(["validado"]);
    expect(firmasDe([{ key: CLAVE_DE_LAS_FIRMAS, firmas: [{ papel: "otro", huella: "x", en: "y" }, null] }])).toEqual([]);
  });

  it("⭐ se caen solas cuando cambia el contenido: la huella de hoy ya no es la de la firma", () => {
    const h = huellaDelContenido(SECCIONES);
    const firmas = [firma("cse", h), firma("tecnica", h)];
    expect(estadoDeLasFirmas(firmas, h).map((e) => e.vigente)).toEqual([true, true, false]);

    const editado = huellaDelContenido([SECCIONES[0], { ...SECCIONES[1], data: [["CARD", null, { intro: "", tramas: [{ id: "T1" }, { id: "T2" }] }]] }]);
    expect(editado).not.toBe(h);
    expect(estadoDeLasFirmas(firmas, editado).map((e) => [e.papel, !!e.firma, e.vigente])).toEqual([
      ["cse", true, false],
      ["tecnica", true, false],
      ["validado", false, false],
    ]);
  });

  it("la huella cambia con el contenido, el título, lo oculto y el orden; no con el orden de las keys ni con lo que falta", () => {
    const h = huellaDelContenido(SECCIONES);
    const reordenadasLasKeys = SECCIONES.map((s) =>
      s.key === "portada" ? { ...s, data: [["CARD", null, { tags: ["HubSpot"], headline: "Un negocio por compra", __falta: "Falta la fecha." }]] } : s,
    );
    expect(huellaDelContenido(reordenadasLasKeys)).toBe(h);
    expect(huellaDelContenido([{ ...SECCIONES[0], titleOverride: "Otro" }, SECCIONES[1]])).not.toBe(h);
    expect(huellaDelContenido([{ ...SECCIONES[0], hidden: true }, SECCIONES[1]])).not.toBe(h);
    expect(huellaDelContenido([SECCIONES[1], SECCIONES[0]])).not.toBe(h);
  });

  it("⛔ el rótulo de arriba (eyebrow) lo ve el cliente: cambiarlo tumba las firmas; sin rótulo propio, la huella de siempre", () => {
    const h = huellaDelContenido(SECCIONES);
    expect(huellaDelContenido([{ ...SECCIONES[0], eyebrowOverride: "La frase que manda" }, SECCIONES[1]])).not.toBe(h);
    expect(huellaDelContenido([{ ...SECCIONES[0], eyebrowOverride: "  " }, SECCIONES[1]])).toBe(h);
    expect(huellaDelContenido([{ ...SECCIONES[0], eyebrowOverride: null }, SECCIONES[1]])).toBe(h);
  });
});
