/**
 * lib/exploraciones/resumen-de-la-cuenta.test.ts — el cableado del Resumen de la CUENTA (4 dic, etapa A del diseño de la
 * integración). Qué reuniones lee lo prueba `resumen-de-la-cuenta.int.test.ts` contra una base; acá, que la rama esté
 * cableada en el lugar correcto: la cuenta (la única exploración con proyecto que deja pasar `leer`) lee las reuniones de
 * la empresa, y la preventa sigue leyendo SOLO sus sesiones. Si alguien deshace la rama o la invierte (la preventa
 * leería todas las reuniones de la empresa), esto se pone en rojo.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const leer = (...p: string[]) => readFileSync(join(process.cwd(), ...p), "utf8").replace(/\r\n/g, "\n");

describe("⛔ el Resumen de la cuenta lee las reuniones de la empresa; la preventa, sus sesiones", () => {
  const resumen = leer("lib", "exploraciones", "resumen-de-la-escala-server.ts");

  it("con proyecto (la cuenta) lee la empresa; sin proyecto (la preventa), sus sesiones", () => {
    expect(resumen).toMatch(/const \[conTexto, todas\] = fila\.projectId\s*\n\s*\? await reunionesElegidasDeLaEmpresa\(fila\.clientId\)[\s\S]{0,200}transcripcionesDeLaEmpresa\(fila\.clientId,/);
    expect(resumen).toMatch(/: await Promise\.all\(\[\s*\n\s*transcripcionesDeLaExploracion\(\s*\n\s*deLaFila,/);
  });

  it("solo la de un contenedor llega con proyecto: `leer` rechaza la exploración de un proyecto", () => {
    expect(resumen).toMatch(/p\?\.clientId !== fila\.clientId \|\| p\.serviceType !== SENTINEL_SERVICE_TYPE\) return \{ ok: false, status: 409/);
  });

  it("transcripcionesDeLaEmpresa sale por el chokepoint de ESA empresa", () => {
    const fuentes = leer("lib", "exploraciones", "fuentes.ts");
    const cuerpo = fuentes.slice(fuentes.indexOf("export async function transcripcionesDeLaEmpresa"), fuentes.indexOf("export async function reunionesDeLaCuenta"));
    expect(cuerpo).toMatch(/getClientSessions\(clientId, \{ ids: elegidas\.slice\(0, 40\), before: ahora \}\)/);
    expect(cuerpo).toMatch(/getClientSessions\(clientId, \{ take: 60, before: ahora \}\)/);
    // El texto se lee solo de los ids que el chokepoint ya filtró.
    expect(cuerpo).toMatch(/where: \{ id: \{ in: candidatas\.map\(\(s\) => s\.id\) \}, date: \{ lte: ahora \} \}/);
    expect(cuerpo).not.toMatch(/resolvedClientId|sessionProject/);
  });
});
