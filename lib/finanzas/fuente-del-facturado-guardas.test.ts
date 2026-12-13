/**
 * Escaneo estructural del clic de la fuente de lo facturado (2026-12-13): pasar a las facturas sin las copias de los
 * pagos dejaría lo cobrado del año en cero. Si la guarda desaparece del texto de la ruta, esto falla: se restituye la
 * guarda, no se relaja el regex.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const RUTA = readFileSync(join(process.cwd(), "app/api/finanzas/decisiones/route.ts"), "utf8").replace(/\r\n/g, "\n");

describe("⛔ el clic de la fuente pide las copias de los pagos", () => {
  it("la ruta niega FACTURAS sin pagosCopiados() y responde 409", () => {
    expect(RUTA).toMatch(/import \{ pagosCopiados \} from "@\/lib\/finanzas\/reexpresion-server"/);
    expect(RUTA).toMatch(/if \(data\.valor === "FACTURAS" && !\(await pagosCopiados\(\)\)\)\s*\n\s*throw new CobranzaError\([^;]*, 409\);/);
  });
  it("la ruta sigue siendo solo de dirección", () => {
    expect(RUTA).toMatch(/const guard = await guardSupervisionFinanzas\(\);\s*\n\s*if \(guard instanceof NextResponse\) return guard;/);
  });
});
