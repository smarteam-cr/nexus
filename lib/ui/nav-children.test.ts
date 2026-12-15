/**
 * lib/ui/nav-children.test.ts — visibilidad y estado activo de los HIJOS del flyout.
 *
 * El hueco que dejaba `nav-gates.test.ts`: ese congela quién ve cada ítem de PRIMER
 * nivel, pero `canSeeNavItem` no mira `children` y el filtro de hijos vivía inline en
 * el JSX del Sidebar — o sea, nadie verificaba que un hijo `costosOnly` no se le
 * escape a un ADMIN.
 *
 * Prueba las funciones PURAS que el Sidebar y el flyout consumen de verdad
 * (`visibleNavChildren`, `isChildActive`). Si el test re-implementara la regla no
 * probaría nada: es exactamente el modo en que un productor y su consumidor divergen
 * sin que nadie lo vea.
 */
import { describe, it, expect } from "vitest";
import {
  APP_NAV,
  visibleNavChildren,
  isChildActive,
  groupNavChildren,
} from "@/components/layout/nav-config";

const finanzas = APP_NAV.find((i) => i.key === "finanzas")!;
const hrefs = (ctx: { isCostos: boolean }) => visibleNavChildren(finanzas, ctx).map((c) => c.href);

describe("visibleNavChildren — el filtro costosOnly del Sidebar", () => {
  it("la entrada Finanzas existe y tiene hijos (guard del fixture)", () => {
    expect(finanzas).toBeDefined();
    expect((finanzas.children ?? []).length).toBeGreaterThan(0);
  });

  it("un rol de Costos ve todos los hijos menos los de quien registra, en el orden de la config", () => {
    const visibles = visibleNavChildren(finanzas, { isCostos: true });
    expect(visibles.map((c) => c.href)).toEqual((finanzas.children ?? []).filter((c) => !c.soloQuienRegistra).map((c) => c.href));
  });

  it("2026-10-18: Super Admin no ve Pendientes, ni Comisiones de vendedor ni Aguinaldo sueltos (están en Planilla)", () => {
    const hrefs = visibleNavChildren(finanzas, { isCostos: true }).map((c) => c.href);
    expect(hrefs).not.toContain("/finanzas/pendientes");
    expect(hrefs).not.toContain("/finanzas/costos/comisiones-vendedor");
    expect(hrefs).not.toContain("/finanzas/costos/aguinaldo");
    expect(hrefs).toContain("/finanzas/costos/planillas/calendario");
    // Reportes en tres (más Caja neta): sin Rentabilidad, Tipo de cambio ni Integraciones sueltos.
    expect(hrefs).not.toContain("/customer-success/rentabilidad");
    expect(hrefs).not.toContain("/finanzas/tipo-de-cambio");
    expect(hrefs).not.toContain("/finanzas/integraciones");
  });

  it("2026-10-18: Odoo, Mercury, el libro de Alex e Integraciones iluminan Conciliación; Tipo de cambio, el Punto de equilibrio", () => {
    const hijo = (href: string) => (finanzas.children ?? []).find((c) => c.href === href)!;
    for (const ruta of ["/cobranza/odoo", "/cobranza/mercury", "/cobranza/importar", "/finanzas/integraciones"]) {
      expect(isChildActive(hijo("/finanzas/conciliacion"), ruta), ruta).toBe(true);
      expect(isChildActive(hijo("/cobranza"), ruta), ruta).toBe(false);
    }
    expect(isChildActive(hijo("/finanzas/equilibrio"), "/finanzas/tipo-de-cambio")).toBe(true);
    expect(isChildActive(hijo("/cobranza"), "/cobranza")).toBe(true);
  });

  it("sin rol de Costos NO se filtra ningún hijo marcado costosOnly", () => {
    // Con el permiso de gastos (el que trae ADMIN): lo que queda es exactamente lo que NO es costosOnly.
    const conGastos = { v: 1 as const, sections: { gastos: { read: true } } };
    const visibles = visibleNavChildren(finanzas, { isCostos: false, permissions: conGastos });
    expect(visibles.every((c) => !c.costosOnly)).toBe(true);
    // Las de remuneración (comisiones de vendedor, aguinaldo) piden su permiso por persona, y los reportes de cobranza,
    // Cobranza: con solo gastos no aparecen.
    const PIDEN_OTRO_PERMISO = ["planilla", "comisionesVendedor", "aguinaldo", "tesoreria", "cobranza"];
    expect(visibles.map((c) => c.href)).toEqual(
      (finanzas.children ?? [])
        .filter((c) => !c.costosOnly && !(c.permiso && PIDEN_OTRO_PERMISO.includes(c.permiso.section)))
        .map((c) => c.href),
    );
  });

  it("comisiones de vendedor y aguinaldo: quien registra las ve solo con su permiso por persona (2026-10-06, Dinia)", () => {
    const REM = ["/finanzas/costos/planillas/calendario", "/finanzas/costos/comisiones-vendedor", "/finanzas/costos/aguinaldo"];
    const sinPermiso = visibleNavChildren(finanzas, {
      isCostos: false,
      vista: "REGISTRA",
      permissions: { v: 1 as const, sections: { gastos: { read: true } } },
    }).map((c) => c.href);
    for (const h of REM) expect(sinPermiso).not.toContain(h);
    const conPermiso = visibleNavChildren(finanzas, {
      isCostos: false,
      vista: "REGISTRA",
      permissions: {
        v: 1 as const,
        sections: { gastos: { read: true }, planilla: { read: true }, comisionesVendedor: { read: true }, aguinaldo: { read: true } },
      },
    }).map((c) => c.href);
    for (const h of REM) expect(conPermiso).toContain(h);
  });

  it("la caja, el equilibrio y la caja neta: quien registra los ve solo con «Caja y pagos» por persona (2026-11-13)", () => {
    const REPORTES = ["/finanzas/caja", "/finanzas/equilibrio", "/finanzas/caja-neta"];
    const sinPermiso = visibleNavChildren(finanzas, { isCostos: false, vista: "REGISTRA", permissions: { v: 1 as const, sections: { gastos: { read: true } } } }).map((c) => c.href);
    for (const h of REPORTES) expect(sinPermiso).not.toContain(h);
    const conCaja = visibleNavChildren(finanzas, { isCostos: false, vista: "REGISTRA", permissions: { v: 1 as const, sections: { tesoreria: { read: true } } } }).map((c) => c.href);
    for (const h of REPORTES) expect(conCaja).toContain(h);
    // Y la caja no abre la planilla de cada persona ni los reportes de cobranza (piden Cobranza).
    expect(conCaja).not.toContain("/finanzas/costos/planillas/calendario");
    expect(conCaja).not.toContain("/finanzas/reportes");
  });

  it("los reportes de cobranza: quien tiene Cobranza los ve en Registra y en Supervisa (2026-12-15, María José)", () => {
    const conCobranza = { v: 1 as const, sections: { cobranza: { read: true, write: true }, gastos: { read: true } } };
    for (const vista of ["REGISTRA", "SUPERVISA"] as const) {
      const hs = visibleNavChildren(finanzas, { isCostos: false, vista, permissions: conCobranza }).map((c) => c.href);
      expect(hs, vista).toContain("/finanzas/reportes");
    }
    // Sin Cobranza, no; y los demás reportes de dirección siguen sin aparecer.
    const sinCobranza = visibleNavChildren(finanzas, { isCostos: false, vista: "REGISTRA", permissions: { v: 1 as const, sections: { gastos: { read: true } } } }).map((c) => c.href);
    expect(sinCobranza).not.toContain("/finanzas/reportes");
    const registra = visibleNavChildren(finanzas, { isCostos: false, vista: "REGISTRA", permissions: conCobranza }).map((c) => c.href);
    for (const h of ["/finanzas/equilibrio", "/finanzas/companies", "/finanzas/goals", "/finanzas/modelo-de-comisiones"]) expect(registra).not.toContain(h);
    // Un Super Admin lo sigue viendo en sus dos vistas, sin mirar sus permisos.
    for (const vista of ["SUPERVISA", "DIRECCION"] as const) {
      expect(visibleNavChildren(finanzas, { isCostos: true, vista }).map((c) => c.href), vista).toContain("/finanzas/reportes");
    }
  });

  it("sin el permiso de gastos no aparecen Gastos del mes, Recurrentes ni Tarjetas", () => {
    const hs = visibleNavChildren(finanzas, { isCostos: false, vista: "REGISTRA" }).map((c) => c.href);
    const DE_GASTOS = ["/finanzas/gastos", "/finanzas/recurrentes", "/finanzas/tarjetas"];
    for (const h of DE_GASTOS) expect(hs, `${h} aparece sin el permiso de gastos`).not.toContain(h);
    // Y con el permiso aparecen los tres: si una ruta cambiara de nombre, el «no aparece» de arriba pasaría en vacío.
    const conGastos = { v: 1 as const, sections: { gastos: { read: true } } };
    const conPermiso = visibleNavChildren(finanzas, { isCostos: false, vista: "REGISTRA", permissions: conGastos }).map((c) => c.href);
    for (const h of DE_GASTOS) expect(conPermiso, `${h} no aparece ni con el permiso de gastos`).toContain(h);
  });

  it("Cobranza la ve cualquier rol con el gate del padre; el resto de Finanzas no", () => {
    expect(hrefs({ isCostos: false })).toContain("/cobranza");
    expect(hrefs({ isCostos: false })).not.toContain("/finanzas/caja-neta");
    expect(hrefs({ isCostos: true })).toContain("/finanzas/caja-neta");
    // Metas y bonos (2026-11-13): es de dirección, como los demás reportes.
    expect(hrefs({ isCostos: false })).not.toContain("/finanzas/goals");
    expect(hrefs({ isCostos: true })).toContain("/finanzas/goals");
  });

  it("un ítem sin children devuelve lista vacía (no revienta)", () => {
    const clients = APP_NAV.find((i) => i.key === "clients")!;
    expect(visibleNavChildren(clients, { isCostos: true })).toEqual([]);
  });

  it("ningún hijo costosOnly está en el panel de quien registra", () => {
    // Quien registra (ADMIN) no es rol de Costos: un costosOnly en su vista sería un ítem que su propio panel promete y
    // el filtro le saca — el encabezado de su bloque quedaría prometiendo de más.
    for (const c of finanzas.children ?? []) {
      if (!c.costosOnly) continue;
      expect(c.vistas?.includes("REGISTRA") ?? true, `${c.href} es costosOnly y está en la vista REGISTRA`).toBe(false);
    }
  });

  it("higiene: los href de un mismo flyout son únicos", () => {
    for (const item of APP_NAV) {
      const hs = (item.children ?? []).map((c) => c.href);
      expect(new Set(hs).size, `${item.key} repite un href`).toBe(hs.length);
    }
  });
});

describe("groupNavChildren — los bloques con encabezado del flyout", () => {
  it("agrupa runs CONSECUTIVOS, respetando el orden de la config", () => {
    const bloques = groupNavChildren([
      { href: "/a", section: "Uno" },
      { href: "/b", section: "Uno" },
      { href: "/c", section: "Dos" },
      { href: "/d" },
    ]);
    expect(bloques.map((b) => b.section)).toEqual(["Uno", "Dos", undefined]);
    expect(bloques[0].items.map((i) => i.href)).toEqual(["/a", "/b"]);
    expect(bloques[2].items.map((i) => i.href)).toEqual(["/d"]);
  });

  it("una sección repetida NO se re-agrupa: se ven dos bloques (la señal correcta)", () => {
    const bloques = groupNavChildren([
      { href: "/a", section: "Uno" },
      { href: "/b", section: "Dos" },
      { href: "/c", section: "Uno" },
    ]);
    expect(bloques.map((b) => b.section)).toEqual(["Uno", "Dos", "Uno"]);
  });

  it("lista vacía → cero bloques", () => {
    expect(groupNavChildren([])).toEqual([]);
  });

  it("NINGÚN encabezado queda huérfano cuando se filtra un bloque entero", () => {
    // Es la razón de ser de `section` como pertenencia: el filtrado corre ANTES
    // del agrupado, así que una sección sin hijos visibles simplemente no existe.
    const bloques = groupNavChildren(visibleNavChildren(finanzas, { isCostos: false }));
    for (const b of bloques) expect(b.items.length).toBeGreaterThan(0);
    expect(bloques.map((b) => b.section)).not.toContain("Costos y gastos");
  });

  // ── El panel de cada vista (rediseño de Finanzas, 2026-10-03, lib/finanzas/vista.ts) ──
  const conGastos = { v: 1 as const, sections: { gastos: { read: true } } };
  const panel = (vista: "REGISTRA" | "SUPERVISA" | "DIRECCION", isCostos: boolean) =>
    groupNavChildren(visibleNavChildren(finanzas, { isCostos, vista, permissions: conGastos }));

  it("quien registra con Cobranza: suma el bloque Reportes, solo con los reportes de cobranza", () => {
    const conCobranza = { v: 1 as const, sections: { gastos: { read: true }, cobranza: { read: true } } };
    const bloques = groupNavChildren(visibleNavChildren(finanzas, { isCostos: false, vista: "REGISTRA", permissions: conCobranza }));
    const reportes = bloques.find((b) => b.section === "Reportes");
    expect(reportes?.items.map((i) => i.href)).toEqual(["/finanzas/reportes"]);
  });

  it("quien registra: Mi día · Ingresos · Costos y gastos (sin planilla) · Cuadre, sin reportes", () => {
    const bloques = panel("REGISTRA", false);
    expect(bloques.map((b) => b.section)).toEqual(["Mi día", "Ingresos", "Costos y gastos", "Cuadre"]);
    expect(bloques[2].items.map((i) => i.href)).toEqual(["/finanzas/gastos", "/finanzas/recurrentes", "/finanzas/tarjetas"]);
    expect(bloques[0].items.map((i) => i.href)).toEqual(["/finanzas/pendientes"]);
    const hrefs = bloques.flatMap((b) => b.items.map((i) => i.href));
    expect(hrefs).not.toContain("/finanzas/equilibrio");
    expect(hrefs).not.toContain("/finanzas/costos/planillas/calendario");
  });

  it("Super Admin ve todo Finanzas menos lo de quien registra, en las dos vistas (2026-10-08 y 2026-10-18)", () => {
    // La vista elige adónde entra «Finanzas»; no esconde áreas del menú a un Super Admin. Desde el 2026-10-18 solo le
    // saca lo que es de quien registra (`soloQuienRegistra`), que para él ya está dentro de Planilla.
    const todos = (finanzas.children ?? []).filter((c) => !c.soloQuienRegistra).map((c) => c.href);
    for (const vista of ["SUPERVISA", "DIRECCION"] as const) {
      expect(panel(vista, true).flatMap((b) => b.items.map((i) => i.href)), vista).toEqual(todos);
    }
    // Lo que antes escondía la vista: la Planilla en Dirección.
    expect(panel("DIRECCION", true).flatMap((b) => b.items.map((i) => i.href))).toContain("/finanzas/costos/planillas/calendario");
  });

  it("todo hijo de Finanzas dice en qué vistas va (un hijo sin `vistas` aparecería en las tres)", () => {
    for (const c of finanzas.children ?? []) expect(c.vistas, `${c.href} no declara sus vistas`).toBeDefined();
  });

  it("higiene: un typo en `section` crearía un bloque extra — hoy hay exactamente 7", () => {
    const secciones = (finanzas.children ?? []).map((c) => c.section).filter(Boolean);
    expect(new Set(secciones)).toEqual(new Set(["Mi día", "Mi área", "Ingresos", "Costos y gastos", "Cuadre", "Reportes", "Modelos"]));
  });
});

describe("isChildActive — el predicado de activo del flyout", () => {
  it("por default matchea por prefijo", () => {
    expect(isChildActive({ href: "/cobranza" }, "/cobranza")).toBe(true);
    expect(isChildActive({ href: "/cobranza" }, "/cobranza/importar")).toBe(true);
    expect(isChildActive({ href: "/cobranza" }, "/finanzas/costos")).toBe(false);
  });

  it("`match` agrega prefijos extra", () => {
    const child = { href: "/a", match: ["/a", "/b"] as const };
    expect(isChildActive(child, "/b/algo")).toBe(true);
    expect(isChildActive(child, "/c")).toBe(false);
  });

  it("`exact` exige igualdad — lo necesita una hoja que es padre de otras", () => {
    const resumen = { href: "/finanzas/costos", exact: true };
    expect(isChildActive(resumen, "/finanzas/costos")).toBe(true);
    // Sin `exact` esto daría true y el Resumen quedaría activo en sus hojas hijas.
    expect(isChildActive(resumen, "/finanzas/costos/herramientas")).toBe(false);
  });

  it("ningún hijo de Finanzas queda activo en la ruta de otro", () => {
    for (const child of finanzas.children ?? []) {
      const otros = (finanzas.children ?? []).filter((c) => c.href !== child.href);
      for (const otro of otros) {
        expect(
          isChildActive(child, otro.href),
          `${child.href} se marca activo en ${otro.href}`,
        ).toBe(false);
      }
    }
  });
});
