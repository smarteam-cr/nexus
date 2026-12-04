/**
 * lib/artefactos/contexto-de-la-copia.test.ts — LO QUE GUARDA «Reuniones» al tildar y destildar en una copia (`conLasElegidas`,
 * revisión del 4 dic): qué va al proyecto, qué a la empresa, qué no entra nunca por esa vía.
 */
import { describe, expect, it } from "vitest";
import {
  conLasElegidas,
  conReunionesDeLaCopia,
  conReunionesDeLaEmpresaDeLaCopia,
  reunionesDeLaCopia,
  reunionesDeLaEmpresaDeLaCopia,
} from "./contexto-de-la-copia";

const conDoc = [{ key: "__doc", label: "__doc", brief: "Enfócate en el POS" }];

describe("conLasElegidas", () => {
  it("las del proyecto van a `__contexto` y no toca lo demás del Json", () => {
    const r = conLasElegidas(conDoc, { pedidas: ["p1", "p2"], delProyecto: new Set(["p1", "p2"]), delCliente: new Set() });
    expect(reunionesDeLaCopia(r.sections)).toEqual(["p1", "p2"]);
    expect(reunionesDeLaEmpresaDeLaCopia(r.sections)).toEqual([]);
    expect(r.sections.find((e) => e.key === "__doc")).toEqual(conDoc[0]);
    expect(r.reuniones).toEqual(["p1", "p2"]);
  });

  it("⭐ una de la empresa que se destildó y se vuelve a tildar se guarda (es del cliente aunque no del proyecto)", () => {
    const sumada = conReunionesDeLaEmpresaDeLaCopia([], ["e1"]);
    const destildada = conLasElegidas(sumada, { pedidas: [], delProyecto: new Set(), delCliente: new Set() });
    expect(reunionesDeLaEmpresaDeLaCopia(destildada.sections)).toEqual([]);
    const otraVez = conLasElegidas(destildada.sections, { pedidas: ["e1"], delProyecto: new Set(), delCliente: new Set(["e1"]) });
    expect(reunionesDeLaEmpresaDeLaCopia(otraVez.sections)).toEqual(["e1"]);
    expect(otraVez.reuniones).toEqual(["e1"]);
  });

  it("⛔ una id que no es del proyecto ni del cliente (otra empresa, o sin dueño: eso es «Sumar») no entra por acá", () => {
    const r = conLasElegidas([], { pedidas: ["ajena", "sin-duenio", "p1"], delProyecto: new Set(["p1"]), delCliente: new Set() });
    expect(r.reuniones).toEqual(["p1"]);
    expect(JSON.stringify(r.sections)).not.toMatch(/ajena|sin-duenio/);
  });

  it("una que es de los dos lados va una sola vez, como del proyecto; una de la empresa reasignada se cae", () => {
    const antes = conReunionesDeLaEmpresaDeLaCopia(conReunionesDeLaCopia([], []), ["ambas", "reasignada"]);
    const r = conLasElegidas(antes, { pedidas: ["ambas", "reasignada", "ambas"], delProyecto: new Set(["ambas"]), delCliente: new Set() });
    expect(reunionesDeLaCopia(r.sections)).toEqual(["ambas"]);
    expect(reunionesDeLaEmpresaDeLaCopia(r.sections)).toEqual([]);
    expect(r.reuniones).toEqual(["ambas"]);
  });
});
