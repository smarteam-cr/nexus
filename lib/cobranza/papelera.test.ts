import { describe, expect, it } from "vitest";
import { porQueNoSeRestaura, porQueNoVaALaPapelera } from "./papelera";

const programado = { estado: "PROGRAMADO", fechaEmision: null, numeroFactura: null };

describe("porQueNoVaALaPapelera", () => {
  it("un servicio activo con cobros programados sí va (a diferencia de Eliminar, no pide Finalizado)", () => {
    expect(porQueNoVaALaPapelera({ cobros: [programado, programado] })).toBeNull();
    expect(porQueNoVaALaPapelera({ cobros: [] })).toBeNull();
  });
  it("un cobro cobrado lo frena", () => {
    expect(porQueNoVaALaPapelera({ cobros: [programado, { ...programado, estado: "COBRADO" }] })).toMatch(/cobro ya cobrado/);
  });
  it("una factura emitida, con número o ligada a Odoo lo frena", () => {
    expect(porQueNoVaALaPapelera({ cobros: [{ ...programado, fechaEmision: "2026-12-01" }] })).toMatch(/factura/);
    expect(porQueNoVaALaPapelera({ cobros: [{ ...programado, numeroFactura: "INV-1" }] })).toMatch(/factura/);
    expect(porQueNoVaALaPapelera({ cobros: [{ ...programado, ligadoAlErp: true }] })).toMatch(/factura/);
  });
  it("un pago comprometido o la comisión lo frenan", () => {
    expect(porQueNoVaALaPapelera({ cobros: [{ ...programado, conPagoComprometido: true }] })).toMatch(/pago comprometido/);
    expect(porQueNoVaALaPapelera({ cobros: [programado], conComision: true })).toMatch(/Comisiones/);
  });
});

describe("porQueNoSeRestaura", () => {
  const ok = { yaRestaurado: false, cuentaExiste: true, servicioYaExiste: false };
  it("se restaura una vez, en una cuenta que existe, sin pisar otro servicio", () => {
    expect(porQueNoSeRestaura(ok)).toBeNull();
    expect(porQueNoSeRestaura({ ...ok, yaRestaurado: true })).toMatch(/Ya se restauró/);
    expect(porQueNoSeRestaura({ ...ok, cuentaExiste: false })).toMatch(/cuenta/);
    expect(porQueNoSeRestaura({ ...ok, servicioYaExiste: true })).toMatch(/ya está/);
  });
});
