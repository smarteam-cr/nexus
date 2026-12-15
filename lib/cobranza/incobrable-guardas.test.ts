/**
 * lib/cobranza/incobrable-guardas.test.ts — ⛔ dónde se saca a una cuenta incobrable (2026-12-15).
 *
 * Una cuenta marcada incobrable sale de lo por cobrar en varios cargadores a la vez: si uno deja de filtrarla, las
 * pantallas dejan de coincidir entre sí, y ninguna prueba de motor lo ve (cada cargador lee la base por su cuenta).
 * Escaneo del TEXTO: cada guarda tiene que seguir escrita. Si una falla, se restituye la guarda, no se relaja la prueba.
 * La regla y el porqué: DECISIONS «Finanzas en el conector de Claude».
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const leer = (ruta: string) => readFileSync(join(process.cwd(), ruta), "utf8").replace(/\r\n/g, "\n");

describe("⛔ la cuenta incobrable sale de lo por cobrar en cada cargador", () => {
  it("el universo de la cola, la proyección y la caja no la tiene", () => {
    const queries = leer("lib/cobranza/queries.ts");
    expect(queries).toMatch(/export const CUENTA_QUE_SE_COBRA = \{ excluidaOperacion: false, incobrableEn: null \}/);
    // La proyección y la cola.
    expect(queries.match(/cuenta: CUENTA_QUE_SE_COBRA/g)?.length ?? 0).toBeGreaterThanOrEqual(2);
    // La caja.
    expect(leer("lib/finanzas/caja/caja-server.ts")).toMatch(/cuenta: CUENTA_QUE_SE_COBRA/);
  });

  it("la recurrencia proyectada y lo por facturar de la meta tampoco", () => {
    expect(leer("lib/cobranza/queries.ts")).toMatch(/template: "SUSCRIPCION" \} \}, cuenta: \{ incobrableEn: null \}/);
    expect(leer("lib/finanzas/meta-server.ts")).toMatch(/cuenta: \{ incobrableEn: null \}/);
  });

  it("no abre alertas de cobro (y por eso el cierre le cierra las vivas)", () => {
    expect(leer("lib/cobranza/engine.ts")).toMatch(/if \(cuenta\.incobrable\) continue;/);
  });

  it("con «Usar las facturas» no se cuenta dos veces: la cuota facturada sale y el saldo de la factura va a INCOBRABLE", () => {
    expect(leer("lib/cobranza/queries.ts")).toMatch(/if \(i\.tipo === "INCOBRABLE" && i\.facturada && periodos\.includes\(i\.periodo\)\) return false;/);
    expect(leer("lib/finanzas/fuente-del-facturado.ts")).toMatch(/if \(d\.cuentaId && p\.incobrables\?\.has\(d\.cuentaId\)\) \{\n\s*fila\(periodo, "INCOBRABLE"/);
  });
});
