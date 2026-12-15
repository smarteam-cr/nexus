/**
 * lib/finanzas/pendientes.test.ts — Finanzas › Pendientes, la entrada de quien registra (rediseño 2026-10-03).
 *
 * Correr: `npx vitest run lib/finanzas --project unit`.
 */
import { describe, it, expect } from "vitest";
import { armarPendientes, type DatosDePendientes } from "./pendientes";
import { armarListaDeTipos, proponerTipo, tipoPorTexto, type ServicioDeLaListaDeTipos } from "./tipo-de-servicio";

const vacio: DatosDePendientes = {
  porFacturar: { n: 0, montos: [] },
  promesas: { n: 0, montos: [], clientes: [] },
  pagosDetectados: { n: 0, montos: [] },
  comisionesVencidas: 0,
  porEmparejar: { odoo: 0, mercury: 0 },
  diferencias: 0,
  decisiones: 0,
  gastosDelMes: null,
  devueltos: [],
};

describe("armarPendientes", () => {
  it("sin nada que hacer, ninguna tarea (las decisiones de quien supervisa no son tareas de quien registra)", () => {
    expect(armarPendientes({ ...vacio, decisiones: 28 })).toEqual([]);
  });

  it("con los números de hoy (2026-10-03): primero lo de hoy, después lo de la semana", () => {
    const tareas = armarPendientes({
      ...vacio,
      pagosDetectados: { n: 5, montos: [{ moneda: "USD", monto: 4691 }] },
      porFacturar: { n: 15, montos: [{ moneda: "USD", monto: 24181.66 }] },
      promesas: { n: 12, montos: [{ moneda: "USD", monto: 20795 }], clientes: ["Construtecho", "Iberorutas", "JUDESUR", "Honda"] },
      comisionesVencidas: 3,
      porEmparejar: { odoo: 0, mercury: 30 },
      diferencias: 112,
    });
    expect(tareas.map((t) => t.clave)).toEqual(["pagos", "facturar", "promesas", "comisiones", "emparejar", "diferencias"]);
    expect(tareas.filter((t) => t.cuando === "hoy").map((t) => t.clave)).toEqual(["pagos", "facturar", "promesas", "comisiones"]);
    expect(tareas[1]!.titulo).toBe("Facturar 15 cuotas que ya tocan");
    expect(tareas[2]!.detalle).toContain("Construtecho, Iberorutas, JUDESUR y otros");
    expect(tareas[4]!.detalle).toContain("30 de Mercury");
  });

  it("los gastos del mes son tarea hasta que se avisa que están todos", () => {
    const g = { periodo: "2026-10", etiqueta: "octubre", anotados: 2, listos: false };
    expect(armarPendientes({ ...vacio, gastosDelMes: g }).map((t) => t.clave)).toEqual(["gastos"]);
    expect(armarPendientes({ ...vacio, gastosDelMes: { ...g, listos: true } })).toEqual([]);
  });

  it("en singular cuando es uno", () => {
    const [t] = armarPendientes({ ...vacio, comisionesVencidas: 1 });
    expect(t!.titulo).toBe("Confirmar 1 comisión de aliado");
  });
});

// ── El tipo de cada servicio (tanda 3.1, 2026-12-14) ───────────────────────────────────────────────────────────────────

describe("el tipo de cada servicio para Finanzas", () => {
  it("lo dice la descripción: licencia antes que todo, después conector, hosting y acompañamiento mensual", () => {
    expect(tipoPorTexto("Licenciamiento mensual HubSpot")?.tipo).toBe("LICENCIA");
    expect(tipoPorTexto("conectores-saas: Smartflow Noelito")?.tipo).toBe("SMARTFLOW");
    expect(tipoPorTexto("(SAAS) SmartConnect DocuSign")?.tipo).toBe("SMARTFLOW");
    expect(tipoPorTexto("continuidad-web: Hosting APRECAP")?.tipo).toBe("HOSTING");
    expect(tipoPorTexto("Continuidad CRM | HubSpot")?.tipo).toBe("IMPLEMENTACION_RECURRENTE");
    expect(tipoPorTexto("Revenue Operations FACO")?.tipo).toBe("IMPLEMENTACION_RECURRENTE");
    expect(tipoPorTexto("Implementación Sales Hub")).toBeNull();
  });

  it("sin pista en la descripción, mira las líneas de la venta, después Cobranza; siempre propone algo", () => {
    const base = { tipoServicio: "OTRO", modalidad: "PROYECTO", descripcion: "Fase 2" };
    expect(proponerTipo({ ...base, lineas: [{ nombre: "Smarteam SAP ↔ HubSpot Connector", descripcion: null, frecuencia: "monthly" }] })).toMatchObject({ tipo: "SMARTFLOW", seguro: false });
    expect(proponerTipo({ ...base, lineas: [{ nombre: "Acompañamiento", descripcion: null, frecuencia: "monthly" }] })).toMatchObject({ tipo: "IMPLEMENTACION_RECURRENTE", seguro: false });
    expect(proponerTipo({ ...base, tipoServicio: "CONECTOR" })).toMatchObject({ tipo: "SMARTFLOW", seguro: true });
    expect(proponerTipo({ ...base, modalidad: "RECURRENTE" })).toMatchObject({ tipo: "IMPLEMENTACION_RECURRENTE", seguro: false });
    expect(proponerTipo(base)).toMatchObject({ tipo: "PROYECTO", seguro: false });
    expect(proponerTipo({ ...base, descripcion: "implementaciones-crm: Onboarding Sales" })).toMatchObject({ tipo: "PROYECTO", seguro: true });
  });

  it("la lista deja afuera lo confirmado y pone primero lo seguro", () => {
    const s = (id: string, p: Partial<ServicioDeLaListaDeTipos>): ServicioDeLaListaDeTipos => ({ id, clienteNombre: `Cliente ${id}`, tipoServicio: "OTRO", modalidad: "PROYECTO", descripcion: null, monto: 100, moneda: "USD", tipoFinanzas: null, ...p });
    const l = armarListaDeTipos([s("a", { modalidad: "RECURRENTE" }), s("b", { descripcion: "continuidad-web: Hosting" }), s("c", { tipoFinanzas: "HOSTING" })], true);
    expect(l.confirmados).toBe(1);
    expect(l.pendientes.map((f) => [f.servicioId, f.propuesto.tipo, f.propuesto.seguro])).toEqual([
      ["b", "HOSTING", true],
      ["a", "IMPLEMENTACION_RECURRENTE", false],
    ]);
  });
});
