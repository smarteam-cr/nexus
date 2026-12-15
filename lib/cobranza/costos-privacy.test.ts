/**
 * lib/cobranza/costos-privacy.test.ts — TESTS PERMANENTES DE PRIVACIDAD (fase 4).
 *
 * Los costos recurrentes (salarios estimados) son la información más sensible
 * del sistema: SOLO SUPER_ADMIN. RLS no protege del interno (Prisma conecta con
 * rol BYPASSRLS) — la barrera son los guards, y estos tests son lo que FRENA un
 * merge que la rompa (un comentario "NUNCA include acá" no frena nada).
 *
 * Tres niveles (condición explícita del usuario, 2026-07-11):
 *   P1 — guardCostosAccess devuelve 403 para TODO rol que no sea SUPER_ADMIN.
 *   P2 — los 5 handlers reales de costos/caja-neta responden 403 como ADMIN
 *        SIN tocar Prisma (el mock de prisma LANZA si algo lo toca).
 *   P3 — estructurales: toda route bajo costos y caja-neta invoca el guard en
 *        cada handler; TEAM_MEMBER_SAFE_SELECT es un allowlist escalar sin la
 *        relación costosRecurrentes; las routes de team no usan `include`.
 */
import { describe, expect, it, vi, beforeEach } from "vitest";
import { NextResponse, type NextRequest } from "next/server";
import fs from "node:fs";
import path from "node:path";
import { TeamRole } from "@prisma/client";

// ── Mocks (hoisted) ─────────────────────────────────────────────────────────
const { requireInternalUserMock, prismaTouched } = vi.hoisted(() => ({
  requireInternalUserMock: vi.fn(),
  prismaTouched: [] as string[],
}));

// Identidad mockeada: el test controla qué rol "está logueado".
// La ruta del historial de comisiones (2026-10-06) importa un módulo `server-only`: en el test no hay servidor.
vi.mock("server-only", () => ({}));

vi.mock("@/lib/auth/supabase", () => {
  class UnauthorizedError extends Error {}
  class ForbiddenError extends Error {}
  class NotImplementedError extends Error {}
  return {
    UnauthorizedError,
    ForbiddenError,
    NotImplementedError,
    requireUser: vi.fn(),
    requireInternalUser: requireInternalUserMock,
    requireExternalUser: vi.fn(),
  };
});

// Prisma-que-lanza: si un handler llega a la DB con un rol no autorizado, el
// test explota con la propiedad tocada — prueba que el guard corta ANTES.
vi.mock("@/lib/db/prisma", () => ({
  prisma: new Proxy(
    {},
    {
      get(_target, prop) {
        prismaTouched.push(String(prop));
        throw new Error(
          `PRIVACIDAD ROTA: un handler tocó prisma.${String(prop)} sin pasar el guard`,
        );
      },
    },
  ),
}));

import { guardCostosAccess } from "@/lib/auth/api-guards";
import { COSTOS_ROLES } from "@/lib/auth/cobranza-roles";
import { TEAM_MEMBER_SAFE_SELECT } from "@/lib/cache/team";
import * as costosRoute from "@/app/api/cobranza/costos/route";
import * as costoIdRoute from "@/app/api/cobranza/costos/[costoId]/route";
import * as cajaNetaRoute from "@/app/api/cobranza/caja-neta/route";
import * as gastosRoute from "@/app/api/cobranza/gastos/route";
import * as gastoIdRoute from "@/app/api/cobranza/gastos/[gastoId]/route";
import * as movimientosRoute from "@/app/api/cobranza/costos/movimientos/route";
import * as tarjetasRoute from "@/app/api/cobranza/costos/tarjetas/route";
import * as tarjetaIdRoute from "@/app/api/cobranza/costos/tarjetas/[tarjetaId]/route";
import * as tarjetaSaldoRoute from "@/app/api/cobranza/costos/tarjetas/[tarjetaId]/saldo/route";
import * as tarjetaCostosRoute from "@/app/api/cobranza/costos/tarjetas/[tarjetaId]/costos/route";
import * as planillaRoute from "@/app/api/cobranza/costos/pagos-planilla/route";
import * as planillaIdRoute from "@/app/api/cobranza/costos/pagos-planilla/[pagoId]/route";
import * as planillaPagarRoute from "@/app/api/cobranza/costos/pagos-planilla/[pagoId]/pagar/route";
import * as planillaCorregirRoute from "@/app/api/cobranza/costos/pagos-planilla/[pagoId]/corregir/route";
import * as aguinaldoRoute from "@/app/api/cobranza/costos/aguinaldo/route";
import * as comVendedorRoute from "@/app/api/cobranza/costos/comisiones-vendedor/route";
import * as comVendedorIdRoute from "@/app/api/cobranza/costos/comisiones-vendedor/[reglaId]/route";
import * as comVendedorLiquidarRoute from "@/app/api/cobranza/costos/comisiones-vendedor/liquidar/route";
import * as comVendedorCuotaRoute from "@/app/api/cobranza/costos/comisiones-vendedor/cuotas/[cuotaId]/route";

const MENSAJE_GUARD = "Los costos y la caja neta son solo para dirección (Super Admin).";

function loginAs(role: TeamRole) {
  requireInternalUserMock.mockResolvedValue({
    user: { id: "user-test", email: "test@smarteam.cr", kind: "INTERNAL" },
    teamMember: { id: "tm-test", name: "Test", email: "test@smarteam.cr", roleEnum: role },
    role,
  });
}

beforeEach(() => {
  requireInternalUserMock.mockReset();
  prismaTouched.length = 0;
});

// ── P1 · Guard por rol ──────────────────────────────────────────────────────
describe("P1 · guardCostosAccess — 403 para todo rol que no sea SUPER_ADMIN", () => {
  // Derivado del enum: un rol NUEVO agregado a TeamRole queda cubierto solo.
  const rolesSinAcceso = Object.values(TeamRole).filter((r) => r !== "SUPER_ADMIN");

  it("la tabla cubre el enum completo (ADMIN incluido)", () => {
    expect(rolesSinAcceso).toContain("ADMIN");
    expect(rolesSinAcceso.length).toBe(Object.values(TeamRole).length - 1);
  });

  for (const role of rolesSinAcceso) {
    it(`${role} → NextResponse 403 sin datos en el body`, async () => {
      loginAs(role);
      const guard = await guardCostosAccess();
      expect(guard).toBeInstanceOf(NextResponse);
      const res = guard as NextResponse;
      expect(res.status).toBe(403);
      const body = await res.json();
      // Solo el mensaje — ni montos, ni ids, ni bundle de usuario.
      expect(Object.keys(body)).toEqual(["error"]);
      expect(body.error).toBe(MENSAJE_GUARD);
    });
  }

  it("SUPER_ADMIN → bundle (pasa)", async () => {
    loginAs("SUPER_ADMIN");
    const guard = await guardCostosAccess();
    expect(guard).not.toBeInstanceOf(NextResponse);
    expect((guard as { role: TeamRole }).role).toBe("SUPER_ADMIN");
  });

  it("COSTOS_ROLES es exactamente ['SUPER_ADMIN'] (fuente única)", () => {
    expect([...COSTOS_ROLES]).toEqual(["SUPER_ADMIN"]);
  });
});

// ── P2 · Handlers reales cableados ──────────────────────────────────────────
describe("P2 · los 28 handlers responden 403 como ADMIN sin tocar Prisma", () => {
  const req = (method: string) =>
    new Request("http://test.local/api/cobranza", {
      method,
      headers: { "content-type": "application/json" },
      body: method === "GET" ? undefined : JSON.stringify({}),
    }) as unknown as NextRequest;
  const params = { params: Promise.resolve({ costoId: "clx-test-costo-id" }) };
  const gastoParams = { params: Promise.resolve({ gastoId: "clx-test-gasto-id" }) };
  const tarjetaParams = { params: Promise.resolve({ tarjetaId: "clx-test-tarjeta-id" }) };
  const pagoParams = { params: Promise.resolve({ pagoId: "clx-test-pago-id" }) };
  const reglaParams = { params: Promise.resolve({ reglaId: "clx-test-regla-id" }) };
  const cuotaParams = { params: Promise.resolve({ cuotaId: "clx-test-cuota-id" }) };

  const superficies: Array<[string, () => Promise<Response>]> = [
    ["GET /api/cobranza/costos", () => costosRoute.GET()],
    ["POST /api/cobranza/costos", () => costosRoute.POST(req("POST"))],
    ["PATCH /api/cobranza/costos/[costoId]", () => costoIdRoute.PATCH(req("PATCH"), params)],
    ["DELETE /api/cobranza/costos/[costoId]", () => costoIdRoute.DELETE(req("DELETE"), params)],
    ["GET /api/cobranza/caja-neta", () => cajaNetaRoute.GET()],
    ["GET /api/cobranza/gastos", () => gastosRoute.GET()],
    ["POST /api/cobranza/gastos", () => gastosRoute.POST(req("POST"))],
    ["PATCH /api/cobranza/gastos/[gastoId]", () => gastoIdRoute.PATCH(req("PATCH"), gastoParams)],
    ["DELETE /api/cobranza/gastos/[gastoId]", () => gastoIdRoute.DELETE(req("DELETE"), gastoParams)],
    ["GET /api/cobranza/costos/movimientos", () => movimientosRoute.GET()],
    // Tarjetas de crédito: límite, saldo y con qué se paga cada costo. Cuelgan de
    // `costos/` justamente para entrar al escaneo estructural de P3.
    ["GET /api/cobranza/costos/tarjetas", () => tarjetasRoute.GET()],
    ["POST /api/cobranza/costos/tarjetas", () => tarjetasRoute.POST(req("POST"))],
    [
      "PATCH /api/cobranza/costos/tarjetas/[tarjetaId]",
      () => tarjetaIdRoute.PATCH(req("PATCH"), tarjetaParams),
    ],
    [
      "DELETE /api/cobranza/costos/tarjetas/[tarjetaId]",
      () => tarjetaIdRoute.DELETE(req("DELETE"), tarjetaParams),
    ],
    [
      "PUT /api/cobranza/costos/tarjetas/[tarjetaId]/saldo",
      () => tarjetaSaldoRoute.PUT(req("PUT"), tarjetaParams),
    ],
    [
      "POST /api/cobranza/costos/tarjetas/[tarjetaId]/costos",
      () => tarjetaCostosRoute.POST(req("POST"), tarjetaParams),
    ],
    // Libro de planilla: lo que se le PAGÓ a cada persona. Pesa lo mismo que un
    // salario, así que cuelga de `costos/` con el mismo guard.
    ["GET /api/cobranza/costos/pagos-planilla", () => planillaRoute.GET()],
    ["POST /api/cobranza/costos/pagos-planilla", () => planillaRoute.POST(req("POST"))],
    [
      "PATCH /api/cobranza/costos/pagos-planilla/[pagoId]",
      () => planillaIdRoute.PATCH(req("PATCH"), pagoParams),
    ],
    [
      "DELETE /api/cobranza/costos/pagos-planilla/[pagoId]",
      () => planillaIdRoute.DELETE(req("DELETE"), pagoParams),
    ],
    [
      "PUT /api/cobranza/costos/pagos-planilla/[pagoId]/pagar",
      () => planillaPagarRoute.PUT(req("PUT"), pagoParams),
    ],
    // Corregir una quincena YA pagada (2026-10-07).
    [
      "PATCH /api/cobranza/costos/pagos-planilla/[pagoId]/corregir",
      () => planillaCorregirRoute.PATCH(req("PATCH"), pagoParams),
    ],
    // Aguinaldo: derivado del libro, así que expone remuneraciones igual.
    [
      "GET /api/cobranza/costos/aguinaldo",
      () =>
        aguinaldoRoute.GET(
          new Request("http://test.local/api/cobranza/costos/aguinaldo?anio=2026") as unknown as NextRequest,
        ),
    ],
    // Comisiones de VENDEDOR: es remuneración, mismo peso que un salario. Las de
    // PARTNER (un ingreso) viven fuera de `costos/` con `guardCobranzaAccess` y
    // por eso NO están en esta lista.
    ["GET /api/cobranza/costos/comisiones-vendedor", () => comVendedorRoute.GET()],
    ["POST /api/cobranza/costos/comisiones-vendedor", () => comVendedorRoute.POST(req("POST"))],
    [
      "PATCH /api/cobranza/costos/comisiones-vendedor/[reglaId]",
      () => comVendedorIdRoute.PATCH(req("PATCH"), reglaParams),
    ],
    [
      "DELETE /api/cobranza/costos/comisiones-vendedor/[reglaId]",
      () => comVendedorIdRoute.DELETE(req("DELETE"), reglaParams),
    ],
    [
      "POST /api/cobranza/costos/comisiones-vendedor/liquidar",
      () => comVendedorLiquidarRoute.POST(req("POST")),
    ],
    // «¿Se pagó?» de una cuota del historial de comisiones (2026-10-06).
    [
      "PATCH /api/cobranza/costos/comisiones-vendedor/cuotas/[cuotaId]",
      () => comVendedorCuotaRoute.PATCH(req("PATCH"), cuotaParams),
    ],
    [
      "DELETE /api/cobranza/costos/comisiones-vendedor/liquidar",
      () =>
        comVendedorLiquidarRoute.DELETE(
          new Request(
            "http://test.local/api/cobranza/costos/comisiones-vendedor/liquidar?comisionId=clx-x",
            { method: "DELETE" },
          ) as unknown as NextRequest,
        ),
    ],
  ];

  for (const [nombre, invocar] of superficies) {
    it(`${nombre} → 403 (nunca 404) y cero queries`, async () => {
      loginAs("ADMIN");
      const res = await invocar();
      expect(res.status).toBe(403);
      const body = await res.json();
      expect(body).toEqual({ error: MENSAJE_GUARD });
      expect(prismaTouched).toEqual([]);
    });
  }
});

// ── P3 · Estructurales (anti-futuro) ────────────────────────────────────────
describe("P3 · estructurales", () => {
  const raiz = process.cwd();

  function routesBajo(dir: string): string[] {
    const abs = path.join(raiz, dir);
    if (!fs.existsSync(abs)) return [];
    const encontradas: string[] = [];
    const walk = (d: string) => {
      for (const entry of fs.readdirSync(d, { withFileTypes: true })) {
        const p = path.join(d, entry.name);
        if (entry.isDirectory()) walk(p);
        else if (entry.name === "route.ts") encontradas.push(p);
      }
    };
    walk(abs);
    return encontradas;
  }

  it("toda route bajo costos/gastos/caja-neta invoca guardCostosAccess en CADA handler", () => {
    const rutas = [
      ...routesBajo("app/api/cobranza/costos"),
      ...routesBajo("app/api/cobranza/gastos"),
      ...routesBajo("app/api/cobranza/caja-neta"),
    ];
    // Si alguien borra/renombra las carpetas, esto avisa en vez de pasar vacío.
    expect(rutas.length).toBeGreaterThanOrEqual(6);

    for (const ruta of rutas) {
      const src = fs.readFileSync(ruta, "utf8");
      const handlers = [...src.matchAll(/export async function (GET|POST|PUT|PATCH|DELETE)/g)];
      expect(handlers.length, `${ruta} sin handlers exportados`).toBeGreaterThan(0);
      for (let i = 0; i < handlers.length; i++) {
        const desde = handlers[i].index!;
        const hasta = i + 1 < handlers.length ? handlers[i + 1].index! : src.length;
        const cuerpo = src.slice(desde, hasta);
        expect(
          cuerpo.includes("guardCostosAccess("),
          `${path.relative(raiz, ruta)} — handler ${handlers[i][1]} SIN guardCostosAccess`,
        ).toBe(true);
      }
    }
  });

  it("TEAM_MEMBER_SAFE_SELECT: allowlist escalar exacto, sin relaciones", () => {
    const esperado = [
      "id",
      "name",
      "email",
      "area",
      "roleEnum",
      "photoUrl",
      "canViewAllClients",
      "canViewAllExpiresAt",
      "deactivatedAt",
      "deactivatedReason",
      "createdAt",
      "updatedAt",
    ];
    expect(Object.keys(TEAM_MEMBER_SAFE_SELECT).sort()).toEqual([...esperado].sort());
    // Todo valor es `true` plano: sin select/include anidado que cuele una relación.
    for (const v of Object.values(TEAM_MEMBER_SAFE_SELECT)) expect(v).toBe(true);
    // Las relaciones de TeamMember, explícitamente fuera.
    for (const relacion of [
      "costosRecurrentes",
      "appUser",
      "clientAssignments",
      "grantedAssignments",
      "externalAccessesCreated",
    ]) {
      expect(relacion in TEAM_MEMBER_SAFE_SELECT, `${relacion} no va en el select`).toBe(false);
    }
  });

  it("las routes de team usan el select seguro y jamás `include`", () => {
    for (const rel of ["app/api/team/route.ts", "app/api/team/[id]/route.ts"]) {
      const src = fs.readFileSync(path.join(raiz, rel), "utf8");
      expect(/\binclude\s*:/.test(src), `${rel} usa include`).toBe(false);
      expect(src.includes("costosRecurrentes"), `${rel} menciona la relación de costos`).toBe(
        false,
      );
      expect(src.includes("TEAM_MEMBER_SAFE_SELECT"), `${rel} no usa el select seguro`).toBe(true);
    }
  });

  it("policies.sql tiene deny-all RESTRICTIVE para las tablas sensibles de costos", () => {
    const sql = fs.readFileSync(path.join(raiz, "prisma/policies.sql"), "utf8");
    // Un merge que agregue una tabla de costos sin su policy RLS ROMPE esto
    // (RLS es la única capa ante el anon externo — Prisma bypassa para el interno).
    // ⚠ `ComisionPartner` NO va en esta lista a propósito: es un INGRESO y su
    // superficie es la de ADMIN, igual que `IngresoVariable` — ninguno lleva
    // deny-all. Agregarlo acá "por si acaso" rompería el gate de Alex.
    for (const tabla of [
      "CostoRecurrente",
      "GastoPuntual",
      "CostoMovimiento",
      "TarjetaCredito",
      "TarjetaCreditoCosto",
      "PagoPlanilla",
      "ReglaComisionVendedor",
      "ComisionVendedor",
      "CuotaComisionVendedor",
      // La caja y los pagos (2026-11-13): saldos de banco, pagos comprometidos y la revisión diaria.
      "CuentaDeBanco",
      "SaldoDeCuenta",
      "PagoComprometido",
      "RevisionDeCaja",
    ]) {
      const re = new RegExp(
        `CREATE POLICY deny_all_non_superuser ON "${tabla}"[\\s\\S]*?AS RESTRICTIVE`,
      );
      expect(re.test(sql), `${tabla} sin deny_all_non_superuser RESTRICTIVE en policies.sql`).toBe(
        true,
      );
    }
  });
});

// ── P2b · La excepción POR PERSONA (2026-10-06, Dinia) ──────────────────────
// Comisiones de vendedor y aguinaldo se abren a una persona con SU override de /team, nunca con el rol. Todo lo demás
// de salarios sigue cerrado para ella, y quien no tiene el override sigue en P2 (403, cero consultas).
describe("P2b · comisiones de vendedor y aguinaldo por persona", () => {
  const conOverride = (sections: Record<string, Record<string, boolean>>) =>
    requireInternalUserMock.mockResolvedValue({
      user: { id: "user-dinia", email: "dinia@smarteam.cr", kind: "INTERNAL" },
      teamMember: { id: "tm-dinia", name: "Dinia", email: "dinia@smarteam.cr", roleEnum: "ADMIN", permissionOverrides: { v: 1, sections } },
      role: "ADMIN",
    });
  const pasa = (g: unknown) => !(g instanceof NextResponse);

  it("con «ver comisiones» pasa a leerlas, no a editarlas, y la planilla sigue cerrada", async () => {
    conOverride({ comisionesVendedor: { read: true } });
    expect(pasa(await guardCostosAccess({ porPersona: { section: "comisionesVendedor", action: "read" } }))).toBe(true);
    expect(pasa(await guardCostosAccess({ porPersona: { section: "comisionesVendedor", action: "write" } }))).toBe(false);
    expect(pasa(await guardCostosAccess())).toBe(false);
    expect(pasa(await guardCostosAccess({ porPersona: { section: "aguinaldo", action: "read" } }))).toBe(false);
    expect(prismaTouched).toEqual([]);
  });

  it("con «editar comisiones» lee y edita; con «aguinaldo» ve el aguinaldo", async () => {
    conOverride({ comisionesVendedor: { write: true }, aguinaldo: { read: true } });
    expect(pasa(await guardCostosAccess({ porPersona: { section: "comisionesVendedor", action: "read" } }))).toBe(true);
    expect(pasa(await guardCostosAccess({ porPersona: { section: "comisionesVendedor", action: "write" } }))).toBe(true);
    expect(pasa(await guardCostosAccess({ porPersona: { section: "aguinaldo", action: "read" } }))).toBe(true);
  });

  it("con «planilla» ve y edita la planilla y los salarios, pero no comisiones ni aguinaldo, y la caja neta sigue cerrada", async () => {
    conOverride({ planilla: { read: true, write: true } });
    expect(pasa(await guardCostosAccess({ porPersona: { section: "planilla", action: "read" } }))).toBe(true);
    expect(pasa(await guardCostosAccess({ porPersona: { section: "planilla", action: "write" } }))).toBe(true);
    expect(pasa(await guardCostosAccess({ porPersona: { section: "comisionesVendedor", action: "read" } }))).toBe(false);
    expect(pasa(await guardCostosAccess({ porPersona: { section: "aguinaldo", action: "read" } }))).toBe(false);
    expect(pasa(await guardCostosAccess())).toBe(false);
    expect(prismaTouched).toEqual([]);
  });

  it("las rutas de planilla y de salarios piden la excepción de planilla; tarjetas, caja neta y equilibrio no", () => {
    const src = (r: string) => fs.readFileSync(path.join(process.cwd(), r), "utf8");
    const conPlanilla = [
      "app/api/cobranza/costos/route.ts",
      "app/api/cobranza/costos/[costoId]/route.ts",
      "app/api/cobranza/costos/movimientos/route.ts",
      "app/api/cobranza/costos/pagos-planilla/route.ts",
      "app/api/cobranza/costos/pagos-planilla/[pagoId]/route.ts",
      "app/api/cobranza/costos/pagos-planilla/[pagoId]/pagar/route.ts",
      "app/api/cobranza/costos/pagos-planilla/[pagoId]/corregir/route.ts",
      "app/api/cobranza/costos/pagos-planilla/anotar/route.ts",
      "app/api/cobranza/costos/pagos-planilla/completar/route.ts",
      "app/api/cobranza/costos/pagos-planilla/pagar-quincena/route.ts",
    ];
    for (const r of conPlanilla) {
      const s = src(r);
      const handlers = (s.match(/export async function (GET|POST|PUT|PATCH|DELETE)/g) ?? []).length;
      expect(s.match(/porPersona: \{ section: "planilla"/g)?.length, r).toBe(handlers);
      // Lo que escribe pide «editar»; solo un GET puede pedir «ver».
      for (const m of s.matchAll(/export async function (GET|POST|PUT|PATCH|DELETE)[\s\S]*?porPersona: \{ section: "planilla", action: "(read|write)"/g)) {
        expect(m[2], `${r} ${m[1]}`).toBe(m[1] === "GET" ? "read" : "write");
      }
    }
    expect(src("app/api/cobranza/costos/tarjetas/route.ts")).not.toMatch(/porPersona/);
    // La caja neta y el equilibrio se abren SOLO con «Caja y pagos» (2026-11-13, María José): planilla sumada, solo leer.
    for (const r of ["app/api/cobranza/caja-neta/route.ts", "app/api/cobranza/costos/equilibrio/route.ts"]) {
      const s = src(r);
      expect([...s.matchAll(/porPersona: \{ section: "(\w+)", action: "(\w+)"/g)].map((m) => `${m[1]}.${m[2]}`), r).toEqual(["tesoreria.read"]);
    }
  });

  it("con «Caja y pagos» ve la caja y el equilibrio, pero ni la planilla ni los costos (2026-11-13, María José)", async () => {
    conOverride({ tesoreria: { read: true } });
    expect(pasa(await guardCostosAccess({ porPersona: { section: "tesoreria", action: "read" } }))).toBe(true);
    expect(pasa(await guardCostosAccess({ porPersona: { section: "tesoreria", action: "write" } }))).toBe(false);
    expect(pasa(await guardCostosAccess({ porPersona: { section: "planilla", action: "read" } }))).toBe(false);
    expect(pasa(await guardCostosAccess())).toBe(false);
    conOverride({ tesoreria: { write: true } });
    expect(pasa(await guardCostosAccess({ porPersona: { section: "tesoreria", action: "read" } }))).toBe(true);
    expect(pasa(await guardCostosAccess({ porPersona: { section: "tesoreria", action: "write" } }))).toBe(true);
    expect(prismaTouched).toEqual([]);
  });

  it("un override en false o de otra sección no abre nada", async () => {
    conOverride({ comisionesVendedor: { read: false }, gastos: { read: true, write: true } });
    expect(pasa(await guardCostosAccess({ porPersona: { section: "comisionesVendedor", action: "read" } }))).toBe(false);
  });

  it("las rutas de comisiones y aguinaldo piden la excepción con la acción que corresponde", () => {
    const src = (r: string) => fs.readFileSync(path.join(process.cwd(), r), "utf8");
    const lee = /guardCostosAccess\(\{ porPersona: \{ section: "comisionesVendedor", action: "read" \} \}\)/;
    const escribe = /guardCostosAccess\(\{ porPersona: \{ section: "comisionesVendedor", action: "write" \} \}\)/;
    const general = src("app/api/cobranza/costos/comisiones-vendedor/route.ts");
    expect(general.slice(general.indexOf("function GET"), general.indexOf("function POST"))).toMatch(lee);
    expect(general.slice(general.indexOf("function POST"))).toMatch(escribe);
    for (const r of ["app/api/cobranza/costos/comisiones-vendedor/[reglaId]/route.ts", "app/api/cobranza/costos/comisiones-vendedor/liquidar/route.ts"]) {
      expect(src(r)).not.toMatch(lee);
      expect(src(r).match(new RegExp(escribe, "g"))?.length).toBe(2);
    }
    // Responder «¿Se pagó?» es editar.
    expect(src("app/api/cobranza/costos/comisiones-vendedor/cuotas/[cuotaId]/route.ts")).toMatch(escribe);
    expect(src("app/api/cobranza/costos/aguinaldo/route.ts")).toMatch(/porPersona: \{ section: "aguinaldo", action: "read" \}/);
  });
});

// ── P4 · Páginas de Finanzas (Pieza 1, tanda 2026-07) ───────────────────────
// ESCANEO, no lista hardcodeada: antes eran dos paths literales y una hoja nueva
// de costos nacía sin vigilancia. Ahora TODA página bajo app/(shell)/finanzas/**
// está obligada a gatear con isCostosRole antes de cargar nada, salvo las que se
// declaren explícitamente como NO-costos en la allowlist de abajo — agregar una
// pasa a ser una decisión visible en el diff, no un olvido.
describe("P4 · las páginas de Finanzas gatean ANTES de cargar datos", () => {
  const raiz = process.cwd();
  const baseFinanzas = path.join(raiz, "app", "(shell)", "finanzas");

  /**
   * Rutas de Finanzas que NO son de costos y por lo tanto NO llevan isCostosRole
   * (su gate es `cobranza.read`, la superficie de ADMIN). Clave = ruta relativa a
   * app/(shell)/finanzas.
   */
  const NO_COSTOS: Record<string, string> = {
    "modelo-de-comisiones":
      "el modelo de comisiones (2026-10-21): entra el equipo comercial y la carga se filtra por quien mira (alcanceDeComisiones, lib/finanzas/modelo-comisiones/quien-ve.ts). Lo vigila quien-ve.test.ts: el alcance se decide antes de cargar",
    "ingresos-variables":
      "son INGRESOS (cobros ya registrados), no costos: su gate es cobranza.read, la superficie de ADMIN",
    "comisiones-partner":
      "es lo que Smarteam GANA de un aliado: un INGRESO con gate cobranza.read. Ponerle el guard de costos dejaría afuera a Alex, que es quien las registra. Lo que Smarteam PAGA a sus vendedores es otra pantalla (costos/comisiones-vendedor) y sí lleva isCostosRole",
    // ── Rediseño de Finanzas (2026-10-03, docs/finanzas-rediseno-plan.md) ──
    "": "la puerta de Finanzas: solo redirige a la pantalla de entrada de cada vista, no carga datos; gate cobranza.read",
    pendientes:
      "la entrada de quien registra (ADMIN): cobros por facturar, promesas, conciliación y comisiones de aliados. Ni un costo ni un salario; gate cobranza.read. El resumen de la caja (2026-11-13) solo se lee con «Caja y pagos» por persona, y trae la planilla sumada",
    conciliacion:
      "lo que no cuadra entre los cobros y las facturas de Odoo y Mercury: INGRESOS, la misma superficie que Cobranza › Odoo; gate cobranza.read",
    reportes:
      "proyección, reportes y corte quincenal de COBRANZA, que eran pestañas de /cobranza; gate cobranza.read",
    gastos:
      "gastos del mes SIN salarios: gastos puntuales, recurrentes que no son salario y el TOTAL de la planilla; gate gastos.read. Lo vigila P5",
    recurrentes:
      "costos recurrentes SIN salarios, pedidos con la categoría filtrada en la consulta; gate gastos.read. Lo vigila P5",
    tarjetas:
      "tarjetas con sus costos SIN salarios, filtrados en la consulta; gate gastos.read. Lo vigila P5",
    // ── Tipo de cambio del BCCR (2026-10-05) ──
    "tipo-de-cambio":
      "el tipo de cambio del BCCR día por día: una tasa publicada, ni un costo ni un salario (como TipoCambioMes en policies.sql); gate cobranza.read",
  };

  /**
   * Blanquea comentarios y literales de string CONSERVANDO los offsets (mismo
   * largo, mismos saltos de línea) para que los índices sigan siendo comparables.
   *
   * ⚠ POR QUÉ EXISTE: sin esto el escaneo se satisfacía con el COMENTARIO de
   * cabecera. Las 3 hojas de categoría mencionan «isCostosRole(role)» en su
   * docstring, así que `includes` daba true y `indexOf` apuntaba a la línea 3 —
   * o sea que una página que MENCIONA el gate sin invocarlo pasaba verde, y el
   * orden gate-antes-de-load quedaba medido contra el comentario. Se verificó
   * borrando el guard real de una copia: el test seguía en verde.
   * Es exactamente lo que el header de este archivo advierte: un comentario no
   * frena nada; lo que frena es el test — pero solo si mira el CÓDIGO.
   */
  function soloCodigo(src: string): string {
    const out = src.split("");
    const blanquear = (desde: number, hasta: number) => {
      for (let k = desde; k < hasta && k < out.length; k++) {
        if (out[k] !== "\n") out[k] = " ";
      }
    };
    let i = 0;
    while (i < src.length) {
      const c = src[i];
      const d = src[i + 1];
      if (c === "/" && d === "/") {
        const fin = src.indexOf("\n", i);
        blanquear(i, fin === -1 ? src.length : fin);
        i = fin === -1 ? src.length : fin;
      } else if (c === "/" && d === "*") {
        const fin = src.indexOf("*/", i + 2);
        const hasta = fin === -1 ? src.length : fin + 2;
        blanquear(i, hasta);
        i = hasta;
      } else if (c === '"' || c === "'" || c === "`") {
        // Un string puede contener "isCostosRole(" y mentir igual que un comentario.
        let j = i + 1;
        while (j < src.length && src[j] !== c) {
          if (src[j] === "\\") j++;
          j++;
        }
        blanquear(i + 1, j);
        i = j + 1;
      } else {
        i++;
      }
    }
    return out.join("");
  }

  it("el escaneo mira el CÓDIGO, no los comentarios (meta-guard)", () => {
    const mentiroso = [
      "/** Gate AUTÓNOMO isCostosRole(role) — solo dirección. */",
      'const nota = "isCostosRole(ctx.role)";',
      "export default async function P() {",
      "  const costos = await loadCostos();",
      "}",
    ].join("\n");
    // Ni el comentario ni el string deben contar como invocación.
    expect(soloCodigo(mentiroso).includes("isCostosRole(")).toBe(false);
    // Y el código real sí sobrevive al blanqueo.
    expect(soloCodigo("if (!isCostosRole(ctx.role)) redirect();").includes("isCostosRole(")).toBe(
      true,
    );
  });

  function paginasDeFinanzas(dir: string, rel = ""): string[] {
    const out: string[] = [];
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) out.push(...paginasDeFinanzas(path.join(dir, e.name), r));
      else if (e.name === "page.tsx") out.push(rel);
    }
    return out;
  }

  const rutas = paginasDeFinanzas(baseFinanzas);

  /**
   * Páginas de costos que TODAVÍA no cargan datos (un caparazón): igual tienen que invocar isCostosRole, pero no hay
   * load* que ordenar. Clave = ruta relativa a app/(shell)/finanzas. Sacarla de acá en la misma tanda que empiece a
   * leer datos: desde ahí el orden gate-antes-de-load vuelve a vigilarse.
   */
  const SIN_DATOS_TODAVIA: Record<string, string> = {
  };

  /**
   * Hojas viejas de Costos que solo redirigen a su página nueva (2026-10-18). No cargan nada, pero el gate sigue ANTES
   * del redirect: quien no es de costos no se entera ni de adónde iba.
   */
  const SOLO_REDIRIGEN: Record<string, string> = {
    costos: "/finanzas/recurrentes",
    "costos/fijos": "/finanzas/recurrentes",
    "costos/herramientas": "/finanzas/recurrentes",
    "costos/tarjetas": "/finanzas/tarjetas",
  };

  it("el escaneo encuentra las páginas de Finanzas (guard del propio test)", () => {
    // Si alguien mueve o borra la carpeta, el test avisa en vez de pasar vacío.
    expect(rutas.length, "no se encontró ninguna page.tsx bajo finanzas/").toBeGreaterThanOrEqual(5);
    expect(rutas).toContain("costos");
    expect(rutas).toContain("caja-neta");
  });

  for (const rel of rutas) {
    const esDeCostos = !(rel in NO_COSTOS);
    if (!esDeCostos) continue;

    it(`finanzas/${rel}: isCostosRole corta antes de cualquier load*`, () => {
      const abs = path.join(baseFinanzas, rel, "page.tsx");
      // Comentarios y strings blanqueados: mencionar el gate no es invocarlo.
      const src = soloCodigo(fs.readFileSync(abs, "utf8"));
      expect(src.includes("isCostosRole("), `finanzas/${rel} no invoca isCostosRole`).toBe(true);

      const idxGate = src.indexOf("isCostosRole(");
      // `load[A-Z]…` cubre los futuros (loadTarjetas, loadMovimientosCostos…);
      // exige mayúscula para no matchear `loading`. Desde el rediseño de Finanzas
      // (2026-10-03) también cuentan los `cargar…`/`contar…`/`medir…` y las lecturas
      // directas `prisma.…`: una página puede leer datos sin llamarlos «load».
      const llamadasLoad = [...src.matchAll(/\b(?:load|cargar|contar|medir)[A-Z]\w*\(|\bprisma\./g)];
      if (rel in SOLO_REDIRIGEN) {
        expect(llamadasLoad.length, `finanzas/${rel} solo redirige: no carga datos`).toBe(0);
        const original = fs.readFileSync(abs, "utf8");
        expect(original.indexOf(`redirect("${SOLO_REDIRIGEN[rel]}")`), `finanzas/${rel} redirige después del gate`).toBeGreaterThan(original.indexOf("isCostosRole("));
        return;
      }
      if (rel in SIN_DATOS_TODAVIA) {
        expect(llamadasLoad.length, `finanzas/${rel} ya carga datos: sácala de SIN_DATOS_TODAVIA`).toBe(0);
        return;
      }
      expect(llamadasLoad.length, `finanzas/${rel} no llama a ningún load*`).toBeGreaterThan(0);
      for (const m of llamadasLoad) {
        expect(
          m.index! > idxGate,
          `finanzas/${rel} — ${m[0]} aparece ANTES del gate isCostosRole`,
        ).toBe(true);
      }
    });
  }
});

// ── P5 · Gastos SIN salarios (rediseño de Finanzas, 2026-10-03) ──────────────
// Quien registra (ADMIN, permiso `gastos`) anota los gastos del mes, los recurrentes que no son salarios y las tarjetas.
// Son rutas y páginas NUEVAS, separadas de las de Costos: las de Costos siguen siendo solo de Super Admin (P1-P4 intactos).
// Lo que estas pruebas frenan es que una de las nuevas lea un salario o se olvide de su guard.
describe("P5 · gastos sin salarios: guard propio y nunca un salario", () => {
  const raiz = process.cwd();
  const apiBase = path.join(raiz, "app", "api", "finanzas");
  const paginasBase = path.join(raiz, "app", "(shell)", "finanzas");

  function rutasBajo(dir: string): string[] {
    if (!fs.existsSync(dir)) return [];
    const out: string[] = [];
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const abs = path.join(dir, e.name);
      if (e.isDirectory()) out.push(...rutasBajo(abs));
      else if (e.name === "route.ts") out.push(abs);
    }
    return out;
  }
  const rutas = ["gastos", "recurrentes", "tarjetas"].flatMap((d) => rutasBajo(path.join(apiBase, d)));
  const paginas = ["gastos", "recurrentes", "tarjetas"].map((d) => path.join(paginasBase, d, "page.tsx"));

  it("el escaneo encuentra las rutas (guard del propio test)", () => {
    expect(rutas.length).toBeGreaterThanOrEqual(7);
  });

  for (const abs of rutas) {
    const rel = path.relative(raiz, abs).replace(/\\/g, "/");
    it(`${rel}: cada handler arranca con guardGastosAccess o guardGastosEditor`, () => {
      const src = fs.readFileSync(abs, "utf8");
      const handlers = [...src.matchAll(/export async function (GET|POST|PATCH|PUT|DELETE)\b[\s\S]*?\n}/g)];
      expect(handlers.length, `${rel} no exporta handlers`).toBeGreaterThan(0);
      for (const h of handlers) {
        const cuerpo = h[0];
        const primerAwait = cuerpo.indexOf("await ");
        expect(
          /await guardGastos(Access|Editor)\(\)/.test(cuerpo.slice(primerAwait, primerAwait + 40)),
          `${rel} ${h[1]}: lo primero no es el guard de gastos`,
        ).toBe(true);
      }
      // El guard de Costos abriría salarios a quien no debe: estas rutas no lo usan, ni lo necesitan.
      expect(src).not.toMatch(/guardCostosAccess/);
    });
  }

  for (const abs of [...rutas, ...paginas]) {
    const rel = path.relative(raiz, abs).replace(/\\/g, "/");
    it(`${rel}: si pide costos o tarjetas, los pide sin salarios`, () => {
      // Sin comentarios: un docblock que NOMBRA la llamada no es la llamada.
      const src = fs.readFileSync(abs, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
      for (const m of src.matchAll(/\b(loadCostos|loadTarjetas)\(((?:[^()]|\([^()]*\))*)\)/g)) {
        expect(m[2], `${rel}: ${m[1]}(${m[2]}) sin { sinSalarios: true }`).toMatch(/sinSalarios:\s*true/);
      }
      expect(src, `${rel} nombra la categoría Salario`).not.toMatch(/"SALARIO"/);
    });
  }

  it("lib/finanzas/gastos-server.ts no nombra la categoría Salario y filtra por la lista sin salarios", () => {
    const src = fs.readFileSync(path.join(raiz, "lib", "finanzas", "gastos-server.ts"), "utf8");
    expect(src).not.toMatch(/"SALARIO"/);
    expect(src).toMatch(/CATEGORIAS_SIN_SALARIO/);
    expect(src).toMatch(/loadCostos\(\{ sinSalarios: true \}\)/);
  });
});

// ── P6 · Supervisión de Finanzas: el cierre, la revisión y las decisiones (auditoría 2026-10-05) ──────────────────────
// Leen la planilla o firman por dirección: su barrera es `guardSupervisionFinanzas`. Cambiarla por el guard de Cobranza
// (ADMIN) abriría la planilla y el cierre a quien registra.
describe("P6 · el cierre, la revisión y las decisiones: guardSupervisionFinanzas en cada handler", () => {
  const raiz = process.cwd();
  const RUTAS = [
    "app/api/finanzas/cierre/route.ts",
    "app/api/finanzas/cierre/tipo-cambio/route.ts",
    "app/api/finanzas/revision/route.ts",
    "app/api/finanzas/decisiones/route.ts",
    // 2026-12-13 (plan «Finanzas sin diferencias», paso 7): la reexpresión de un mes cerrado lee el punto de equilibrio y
    // firma por dirección; la decisión sobre los pagos retenidos hace contar (o no) un pago como cobrado.
    "app/api/finanzas/cierre/reexpresion/route.ts",
    "app/api/finanzas/pagos-retenidos/route.ts",
  ];

  for (const rel of RUTAS) {
    it(`${rel}: lo primero de cada handler es guardSupervisionFinanzas`, () => {
      const abs = path.join(raiz, rel);
      expect(fs.existsSync(abs), `${rel} no existe: si se movió, mover también esta lista`).toBe(true);
      const src = fs.readFileSync(abs, "utf8");
      const handlers = [...src.matchAll(/export async function (GET|POST|PATCH|PUT|DELETE)\b[\s\S]*?\n}/g)];
      expect(handlers.length, `${rel} no exporta handlers`).toBeGreaterThan(0);
      for (const h of handlers) {
        const cuerpo = h[0];
        const primerAwait = cuerpo.indexOf("await ");
        expect(
          /^await guardSupervisionFinanzas\(\)/.test(cuerpo.slice(primerAwait)),
          `${rel} ${h[1]}: lo primero no es guardSupervisionFinanzas()`,
        ).toBe(true);
      }
      // Ningún otro guard de acceso: el de Cobranza o el de Gastos dejarían pasar a quien registra.
      expect(src, `${rel} usa otro guard`).not.toMatch(/\bguard(Cobranza|Gastos|Costos)\w*\(/);
    });
  }
});

// ── P6b · El amarre de ventas (Finanzas 2027, tanda 2.2, 2026-12-14): quién hace cada clic ──
// Amarrar y crear el plan del trimestre escriben en Cobranza: piden quien la edita. Decir qué es una venta de un cliente
// que revende licencias es de dirección, como los contratos de licencias: guardCostosAccess (hoy, solo SUPER_ADMIN).
describe("P6b · el amarre de ventas: el guard de cada ruta, lo primero de cada handler", () => {
  const raiz = process.cwd();
  const RUTAS: Array<[string, string]> = [
    ["app/api/finanzas/amarre-de-ventas/route.ts", "guardCobranzaEditor"],
    ["app/api/finanzas/amarre-de-ventas/plan/route.ts", "guardCobranzaEditor"],
    ["app/api/finanzas/amarre-de-ventas/respuesta/route.ts", "guardCostosAccess"],
    // Tanda 3 (2026-12-14): lo recurrente que sigue solo.
    ["app/api/finanzas/amarre-de-ventas/contrato-terminado/route.ts", "guardCobranzaEditor"],
    ["app/api/finanzas/tipo-de-servicio/route.ts", "guardCobranzaEditor"],
    ["app/api/finanzas/suscripciones/route.ts", "guardCobranzaEditor"],
    ["app/api/finanzas/suscripciones/respuesta/route.ts", "guardCostosAccess"],
    ["app/api/finanzas/recurrente-vendido/route.ts", "guardCobranzaEditor"],
    // La licencia de cada venta (2026-12-14): corregir si es servicio, la paga el cliente a HubSpot o la revendemos.
    ["app/api/finanzas/amarre-de-ventas/licencia/route.ts", "guardCobranzaEditor"],
  ];

  for (const [rel, guard] of RUTAS) {
    it(`${rel}: lo primero de cada handler es ${guard}`, () => {
      const abs = path.join(raiz, rel);
      expect(fs.existsSync(abs), `${rel} no existe: si se movió, mover también esta lista`).toBe(true);
      const src = fs.readFileSync(abs, "utf8");
      const handlers = [...src.matchAll(/export async function (GET|POST|PATCH|PUT|DELETE)\b[\s\S]*?\n}/g)];
      expect(handlers.length, `${rel} no exporta handlers`).toBeGreaterThan(0);
      for (const h of handlers) {
        const cuerpo = h[0];
        const primerAwait = cuerpo.indexOf("await ");
        expect(cuerpo.slice(primerAwait).startsWith(`await ${guard}()`), `${rel} ${h[1]}: lo primero no es ${guard}()`).toBe(true);
      }
    });
  }
});

// ── P7 · Recurrentes y tarjetas sin salarios: «que no sea un salario» ANTES de tocar nada (auditoría 2026-10-05) ──
// El guard de gastos deja pasar a quien registra; lo que impide que edite, borre o asigne un SALARIO por id es
// `asegurarCostoSinSalario` / `asegurarCostosSinSalario` (lib/finanzas/gastos-server.ts). Sin esa llamada, conocer el id
// de un salario alcanzaría para cambiarlo.
describe("P7 · recurrentes y tarjetas: asegurar que no es un salario antes de cada mutación", () => {
  const raiz = process.cwd();
  const RUTAS: Array<[string, string]> = [
    ["app/api/finanzas/recurrentes/[costoId]/route.ts", "asegurarCostoSinSalario"],
    ["app/api/finanzas/tarjetas/[tarjetaId]/costos/route.ts", "asegurarCostosSinSalario"],
  ];

  for (const [rel, asegurar] of RUTAS) {
    it(`${rel}: cada handler llama ${asegurar} antes de la mutación`, () => {
      const abs = path.join(raiz, rel);
      expect(fs.existsSync(abs), `${rel} no existe: si se movió, mover también esta lista`).toBe(true);
      const src = fs.readFileSync(abs, "utf8");
      // Las mutaciones son lo que importa de lib/cobranza/mutations (updateCosto, deleteCosto, asignarCostoATarjeta…).
      const importadas = /import \{([^}]*)\} from "@\/lib\/cobranza\/mutations"/.exec(src)?.[1] ?? "";
      const mutaciones = importadas.split(",").map((s) => s.trim()).filter(Boolean);
      expect(mutaciones.length, `${rel} no importa ninguna mutación`).toBeGreaterThan(0);

      const handlers = [...src.matchAll(/export async function (GET|POST|PATCH|PUT|DELETE)\b[\s\S]*?\n}/g)];
      expect(handlers.length, `${rel} no exporta handlers`).toBeGreaterThan(0);
      for (const h of handlers) {
        const cuerpo = h[0];
        const idxAsegurar = cuerpo.indexOf(`await ${asegurar}(`);
        expect(idxAsegurar, `${rel} ${h[1]}: no llama ${asegurar}`).toBeGreaterThan(-1);
        for (const m of mutaciones) {
          const idxMutacion = cuerpo.indexOf(`${m}(`);
          if (idxMutacion === -1) continue;
          expect(idxAsegurar < idxMutacion, `${rel} ${h[1]}: ${m} corre antes de ${asegurar}`).toBe(true);
        }
      }
    });
  }
});
