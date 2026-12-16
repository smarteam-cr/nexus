/**
 * lib/conector-claude/ruta.test.ts — el candado de producción EN LA RUTA (app/api/mcp/route.ts), no solo en la función
 * que revisa el token: si alguien le cambia lo que le pasa a `tokenDePruebaValido` o le quita el «obligatorio», esto se
 * pone en rojo. No toca la base: la lista de herramientas no lee nada. La persona de prueba no se busca para listar.
 *
 * Fase 1: además, el 401 dice dónde están los metadatos del recurso (RFC 9728), que es lo que hace que Claude abra el
 * login, y un token de OAuth sin conexión no entra.
 *
 * Los atajos (2026-12-09): uno por plantilla HTML activa, la versión del protocolo que se negocia, y el completado de la
 * cuenta, que sale solo de las cuentas que ve quien llama (sin las de Smarteam).
 *
 * Finanzas (2026-12-15): una CSE no las ve en la lista y, si llama a una, recibe la negativa en español; un Super Admin
 * las ve todas (las dos que guardan, con aprobación). La pestaña «Finanzas» de la página del conector muestra a cada
 * persona exactamente las que esta lista le da (lib/conector-claude/finanzas-pestana-server.ts).
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { FLUJOS } from "./flujos";

vi.mock("server-only", () => ({}));
// Sin base: el token de prueba no la lee, y uno de OAuth no encuentra su conexión.
// Con el token de prueba, la persona de prueba es una CSE activa (o, con su correo, una Super Admin).
vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    conexionDeClaude: { findUnique: async () => null },
    appUser: {
      findUnique: async ({ where }: { where: { email?: string } }) =>
        where.email === "sa@smarteamcr.com"
          ? { id: "u2", email: "sa@smarteamcr.com", kind: "INTERNAL", teamMember: { id: "tm2", roleEnum: "SUPER_ADMIN", deactivatedAt: null } }
          : where.email === "caja@smarteamcr.com"
            ? // Con «Caja y pagos» marcado por persona (la planilla sumada) y nada más de Finanzas.
              { id: "u3", email: "caja@smarteamcr.com", kind: "INTERNAL", teamMember: { id: "tm3", roleEnum: "CSE", deactivatedAt: null, permissionOverrides: { v: 1, sections: { tesoreria: { read: true } } } } }
            : where.email === "registra@smarteamcr.com"
              ? // Quien registra (ADMIN, como María José): Cobranza y Gastos por su rol, la planilla por persona, sin «Caja y pagos».
                { id: "u4", email: "registra@smarteamcr.com", kind: "INTERNAL", teamMember: { id: "tm4", roleEnum: "ADMIN", deactivatedAt: null, permissionOverrides: { v: 1, sections: { planilla: { read: true } } } } }
              : { id: "u1", email: "cse@smarteamcr.com", kind: "INTERNAL", teamMember: { id: "tm1", roleEnum: "CSE", deactivatedAt: null } },
    },
    // Sin plantillas de rol: cada rol con su permiso de siempre (la CSE, sin Finanzas).
    rolePermission: { aggregate: async () => ({ _max: { updatedAt: null } }), findUnique: async () => null },
    // Una plantilla HTML activa con su versión vigente, y otra sin versión (no da atajo).
    plantillaHtml: {
      findMany: async () => [
        { id: "p1", slug: "diseno-de-integracion", nombre: "Diseño de la integración", paraQue: "El mapa de una integración.", tipoArtefacto: "integration-design", versiones: [{ numero: 2, createdAt: new Date(), creadaPor: "csl@smarteamcr.com" }] },
        { id: "p2", slug: "sin-version", nombre: "Sin versión", paraQue: "—", tipoArtefacto: "integration-design", versiones: [] },
      ],
    },
    llamadaDelConector: { create: async () => ({}) },
  },
}));
// Las cuentas que ve la persona de prueba: la regla real se prueba con filas en herramientas.int.test.ts
// («⛔ el completado de la cuenta en los atajos»).
vi.mock("@/lib/tareas/clientes", async (original) => ({
  ...(await original<typeof import("@/lib/tareas/clientes")>()),
  clientesQueVesParaTareas: async () => {
    const porId = new Map([
      ["c1", { id: "c1", nombre: "Cemaco", kind: "CLIENTE" }],
      ["c2", { id: "c2", nombre: "Cemaco Ecuador", kind: "CLIENTE" }],
      ["c3", { id: "c3", nombre: "Smarteam Cemaco interno", kind: "INTERNO" }],
      ["c4", { id: "c4", nombre: "Wherex", kind: "PROSPECTO" }],
    ]);
    return { todos: false, ids: new Set(porId.keys()), porId };
  },
}));

import type { TeamMember } from "@prisma/client";
import { GET, POST } from "@/app/api/mcp/route";
import { prisma } from "@/lib/db/prisma";
import { herramientasDeFinanzasQueVe, veLaPestanaDeFinanzas } from "@/lib/conector-claude/finanzas-pestana-server";
import { LLAMADAS_A_LA_VEZ, TURNOS_DEL_CONECTOR } from "@/lib/conector-claude/topes-server";

const TOKEN = "t".repeat(48);
const LOCAL = "postgresql://postgres:postgres@localhost:5433/nexus_local";
const PROD = "postgresql://postgres.abc:x@aws-0-us-east-1.pooler.supabase.com:6543/postgres";

function pedirLasHerramientas(token?: string) {
  return POST(
    new Request("http://localhost:3005/api/mcp", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
        "MCP-Protocol-Version": "2025-06-18",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
    }),
  );
}

describe("⛔ la dirección abierta en el navegador", () => {
  const conAccept = (accept: string) => GET(new Request("https://nexus.smarteamcr.com/api/mcp", { headers: { Accept: accept } }));

  it("una persona con el navegador ve la página, no un 401 vacío", async () => {
    const r = await conAccept("text/html,application/xhtml+xml,*/*;q=0.8");
    expect(r.status).toBe(200);
    expect(r.headers.get("content-type")).toContain("text/html");
    expect(await r.text()).toContain("Agregar conector personalizado");
  });

  it("⛔ Claude (el GET del stream) sigue recibiendo el 401 con la dirección de los metadatos", async () => {
    const r = await conAccept("application/json, text/event-stream");
    expect(r.status).toBe(401);
    expect(r.headers.get("www-authenticate")).toContain("resource_metadata=");
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("⛔ /api/mcp solo abre con el token de prueba y la base local", () => {
  it("con la base de producción responde 401, aunque el token esté bien", async () => {
    vi.stubEnv("NEXUS_CONECTOR_TOKEN_DE_PRUEBA", TOKEN);
    vi.stubEnv("DATABASE_URL", PROD);
    expect((await pedirLasHerramientas(TOKEN)).status).toBe(401);
  });

  it("en un build de producción responde 401, aunque la base se vea local", async () => {
    vi.stubEnv("NEXUS_CONECTOR_TOKEN_DE_PRUEBA", TOKEN);
    vi.stubEnv("DATABASE_URL", LOCAL);
    vi.stubEnv("NODE_ENV", "production");
    expect((await pedirLasHerramientas(TOKEN)).status).toBe(401);
  });

  it("sin token, o con otro, responde 401", async () => {
    vi.stubEnv("NEXUS_CONECTOR_TOKEN_DE_PRUEBA", TOKEN);
    vi.stubEnv("DATABASE_URL", LOCAL);
    expect((await pedirLasHerramientas()).status).toBe(401);
    expect((await pedirLasHerramientas(`${TOKEN}x`)).status).toBe(401);
  });

  it("el 401 dice dónde están los metadatos del recurso (así Claude abre el login): en producción, en APP_URL", async () => {
    vi.stubEnv("APP_URL", "https://nexus.smarteamcr.com");
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("DATABASE_URL", PROD);
    const r = await pedirLasHerramientas("un-token-que-no-es-de-nadie");
    expect(r.status).toBe(401);
    const desafio = r.headers.get("www-authenticate") ?? "";
    expect(desafio).toMatch(/^Bearer /);
    expect(desafio).toContain('resource_metadata="https://nexus.smarteamcr.com/.well-known/oauth-protected-resource/api/mcp"');
  });

  it("con el token y la base local, da las dieciséis lecturas de solo lectura y las cuatro que escriben, que piden aprobación", async () => {
    vi.stubEnv("NEXUS_CONECTOR_TOKEN_DE_PRUEBA", TOKEN);
    vi.stubEnv("NEXUS_CONECTOR_PERSONA_DE_PRUEBA", "cse@smarteamcr.com");
    vi.stubEnv("DATABASE_URL", LOCAL);
    const r = await pedirLasHerramientas(TOKEN);
    expect(r.status).toBe(200);
    const texto = await r.text();
    const datos = texto.includes("data:") ? texto.slice(texto.indexOf("data:") + 5).trim().split("\n")[0] : texto;
    const herramientas = (JSON.parse(datos) as { result: { tools: { name: string; annotations?: { readOnlyHint?: boolean } }[] } }).result.tools;
    expect(herramientas.map((h) => h.name)).toEqual([
      "buscar_cuenta",
      "memoria_de_la_cuenta",
      "estado_del_proyecto",
      "reuniones",
      "notas_de_reuniones",
      "buscar_en_reuniones",
      "leer_reunion",
      "verificar_cita",
      "documento",
      "plantillas",
      "leer_plantilla",
      "metodo_de_diagramas",
      "procesos_e_intenciones",
      "tareas",
      "preventa",
      "negocios_y_personas",
      "reuniones_al_contexto",
      "nota_en_la_cuenta",
      "generar_documento",
      "subir_documento",
    ]);
    const escriben = new Set(["reuniones_al_contexto", "nota_en_la_cuenta", "generar_documento", "subir_documento"]);
    for (const h of herramientas) expect(h.annotations?.readOnlyHint, h.name).toBe(!escriben.has(h.name));
  });
});

/* ── Finanzas (2026-12-15) ──────────────────────────────────────────────────────────────────────────────────────────── */

const FINANZAS = [
  "finanzas_cobros",
  "finanzas_cuenta",
  "finanzas_facturas",
  "finanzas_vendido_sin_facturar",
  "finanzas_bancos",
  "finanzas_flujo",
  "finanzas_revision",
  "finanzas_crecimiento",
  "finanzas_mes",
  "finanzas_gastos",
  "finanzas_planilla",
  "finanzas_licencias",
  "finanzas_marcar_incobrable",
  "finanzas_registrar_extracto_bcr",
  "finanzas_cargar_saldo",
];

describe("⛔ Finanzas en el conector: solo quien tiene el permiso de su pantalla", () => {
  const como = (correo: string) => {
    vi.stubEnv("NEXUS_CONECTOR_TOKEN_DE_PRUEBA", TOKEN);
    vi.stubEnv("NEXUS_CONECTOR_PERSONA_DE_PRUEBA", correo);
    vi.stubEnv("DATABASE_URL", LOCAL);
  };

  it("un Super Admin ve las 15 de Finanzas; las tres que guardan piden aprobación", async () => {
    como("sa@smarteamcr.com");
    const r = await pedir("tools/list");
    const herramientas = r.tools as { name: string; annotations?: { readOnlyHint?: boolean } }[];
    const nombres = herramientas.map((h) => h.name);
    expect(nombres.filter((n) => n.startsWith("finanzas_")).sort()).toEqual([...FINANZAS].sort());
    const guardan = new Set(["finanzas_marcar_incobrable", "finanzas_registrar_extracto_bcr", "finanzas_cargar_saldo"]);
    for (const h of herramientas.filter((x) => x.name.startsWith("finanzas_"))) expect(h.annotations?.readOnlyHint, h.name).toBe(!guardan.has(h.name));
  });

  it("una CSE no las ve, y si llama a una recibe la negativa en español (no el «disabled» del SDK)", async () => {
    como("cse@smarteamcr.com");
    const lista = ((await pedir("tools/list")).tools as { name: string }[]).map((h) => h.name);
    expect(lista.filter((n) => n.startsWith("finanzas_"))).toEqual([]);
    for (const nombre of ["finanzas_cobros", "finanzas_marcar_incobrable"]) {
      const r = (await pedir("tools/call", { name: nombre, arguments: nombre === "finanzas_cobros" ? {} : { cliente: "Kaizen Kapital", motivo: "no paga" } })) as {
        isError?: boolean;
        content: { text: string }[];
      };
      expect(r.isError, nombre).toBe(true);
      expect(r.content[0].text, nombre).toMatch(/^No tienes acceso a esto en Nexus\./);
    }
  });

  it("con «Caja y pagos» pero sin Cobranza, Gastos ni la planilla: ve la caja, el mes y el crecimiento, y nada más", async () => {
    como("caja@smarteamcr.com");
    const lista = ((await pedir("tools/list")).tools as { name: string }[]).map((h) => h.name).filter((n) => n.startsWith("finanzas_"));
    expect(lista.sort()).toEqual(["finanzas_bancos", "finanzas_crecimiento", "finanzas_flujo", "finanzas_licencias", "finanzas_mes"]);
    const r = (await pedir("tools/call", { name: "finanzas_planilla", arguments: {} })) as { isError?: boolean; content: { text: string }[] };
    expect(r.isError).toBe(true);
    expect(r.content[0].text).toMatch(/^No tienes acceso a esto en Nexus\..*planilla/i);
  });

  it("quien registra (Cobranza, Gastos y la planilla, sin «Caja y pagos») ve 8, y solo una guarda", async () => {
    como("registra@smarteamcr.com");
    const lista = ((await pedir("tools/list")).tools as { name: string }[]).map((h) => h.name).filter((n) => n.startsWith("finanzas_"));
    expect(lista.sort()).toEqual([
      "finanzas_cobros",
      "finanzas_cuenta",
      "finanzas_facturas",
      "finanzas_gastos",
      "finanzas_marcar_incobrable",
      "finanzas_planilla",
      "finanzas_revision",
      "finanzas_vendido_sin_facturar",
    ]);
  });

  it("la pestaña «Finanzas» de la página del conector muestra a cada persona exactamente lo que esta lista le da", async () => {
    for (const correo of ["sa@smarteamcr.com", "cse@smarteamcr.com", "caja@smarteamcr.com", "registra@smarteamcr.com"]) {
      como(correo);
      const herramientas = (await pedir("tools/list")).tools as { name: string; annotations?: { readOnlyHint?: boolean } }[];
      const deLaRuta = herramientas.filter((h) => h.name.startsWith("finanzas_"));
      const u = await prisma.appUser.findUnique({ where: { email: correo } });
      const tm = (u as unknown as { teamMember: TeamMember }).teamMember;
      const deLaPestana = await herramientasDeFinanzasQueVe(tm);
      expect(deLaPestana.map((h) => h.nombre).sort(), correo).toEqual(deLaRuta.map((h) => h.name).sort());
      for (const h of deLaPestana) expect(h.escribe, `${correo} ${h.nombre}`).toBe(deLaRuta.find((x) => x.name === h.nombre)?.annotations?.readOnlyHint === false);
      // La pestaña se muestra si y solo si ve alguna: la CSE, no.
      expect(await veLaPestanaDeFinanzas(tm), correo).toBe(deLaRuta.length > 0);
    }
  });
});

/* ── Los atajos (2026-12-09) ──────────────────────────────────────────────────────────────────────────────────────── */

async function pedir(method: string, params: Record<string, unknown> = {}, version = "2025-06-18") {
  const r = await POST(
    new Request("http://localhost:3005/api/mcp", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", "MCP-Protocol-Version": version, Authorization: `Bearer ${TOKEN}` },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    }),
  );
  expect(r.status).toBe(200);
  const texto = await r.text();
  const datos = texto.includes("data:") ? texto.slice(texto.indexOf("data:") + 5).trim().split("\n")[0] : texto;
  return (JSON.parse(datos) as { result: Record<string, unknown> }).result;
}

describe("los atajos: uno por plantilla HTML, y la cuenta se completa con las que ve quien llama", () => {
  const conLaBaseLocal = () => {
    vi.stubEnv("NEXUS_CONECTOR_TOKEN_DE_PRUEBA", TOKEN);
    vi.stubEnv("NEXUS_CONECTOR_PERSONA_DE_PRUEBA", "cse@smarteamcr.com");
    vi.stubEnv("DATABASE_URL", LOCAL);
  };

  it("al conectarse declara los atajos y el completado, con la versión del protocolo que pide Claude", async () => {
    conLaBaseLocal();
    for (const version of ["2025-06-18", "2025-11-25"]) {
      const r = await pedir("initialize", { protocolVersion: version, capabilities: {}, clientInfo: { name: "prueba", version: "1" } }, version);
      expect(r.protocolVersion).toBe(version);
      expect(r.capabilities).toMatchObject({ prompts: {}, completions: {}, tools: {} });
    }
  });

  it("lista los flujos y un atajo por plantilla con versión vigente, con la cuenta obligatoria y las instrucciones opcionales", async () => {
    conLaBaseLocal();
    const r = (await pedir("prompts/list")) as { prompts: { name: string; title: string; description: string; arguments: { name: string; required?: boolean }[] }[] };
    expect(r.prompts.map((p) => p.name)).toEqual([...FLUJOS.map((f) => `nexus-${f.clave}`), "plantilla-diseno-de-integracion"]);
    const atajo = r.prompts.find((p) => p.name === "plantilla-diseno-de-integracion")!;
    expect(atajo).toMatchObject({ title: "Plantilla: Diseño de la integración", description: "El mapa de una integración." });
    for (const p of r.prompts) {
      expect(p.arguments.map((a) => [a.name, !!a.required]), p.name).toEqual([
        ["cuenta", true],
        ["instrucciones", false],
      ]);
    }
    const tema = r.prompts.find((p) => p.name === "nexus-que-dijo-el-cliente")!;
    expect(tema.title).toBe("Nexus: Qué dijo el cliente sobre un tema");
  });

  it("un flujo pone su pedido en Claude con la cuenta, y su cuenta se completa con las que ve quien llama", async () => {
    conLaBaseLocal();
    const r = (await pedir("prompts/get", { name: "nexus-preparar-reunion", arguments: { cuenta: "Cemaco", instrucciones: "la del jueves" } })) as { messages: { content: { text: string } }[] };
    expect(r.messages[0].content.text).toContain("cuenta «Cemaco»");
    expect(r.messages[0].content.text).toContain("notas_de_reuniones");
    expect(r.messages[0].content.text).toContain("Lo que pido además: la del jueves");
    const c = (await pedir("completion/complete", { ref: { type: "ref/prompt", name: "nexus-preparar-reunion" }, argument: { name: "cuenta", value: "cemaco" } })) as {
      completion: { values: string[] };
    };
    expect(c.completion.values).toEqual(["Cemaco", "Cemaco Ecuador"]);
  });

  it("el atajo pone el pedido en Claude: trae la plantilla, ubica la cuenta y no sube sin permiso", async () => {
    conLaBaseLocal();
    const r = (await pedir("prompts/get", { name: "plantilla-diseno-de-integracion", arguments: { cuenta: "Cemaco" } })) as { messages: { role: string; content: { type: string; text: string } }[] };
    expect(r.messages).toHaveLength(1);
    expect(r.messages[0].role).toBe("user");
    expect(r.messages[0].content.text).toContain('leer_plantilla (plantilla: "diseno-de-integracion")');
    expect(r.messages[0].content.text).toContain("no lo subas a Nexus hasta que yo te lo diga");
  });

  it("⛔ el completado da solo las cuentas que ve quien llama, sin las de Smarteam", async () => {
    conLaBaseLocal();
    const r = (await pedir("completion/complete", { ref: { type: "ref/prompt", name: "plantilla-diseno-de-integracion" }, argument: { name: "cuenta", value: "cemaco" } })) as {
      completion: { values: string[]; hasMore: boolean };
    };
    expect(r.completion.values).toEqual(["Cemaco", "Cemaco Ecuador"]);
    expect(r.completion.hasMore).toBe(false);
  });

  it("con los turnos del conector ocupados, el completado no espera ni lee: vuelve sin sugerencias", async () => {
    conLaBaseLocal();
    const soltar = await Promise.all(Array.from({ length: LLAMADAS_A_LA_VEZ }, () => TURNOS_DEL_CONECTOR.tomar(0)));
    try {
      const r = (await pedir("completion/complete", { ref: { type: "ref/prompt", name: "plantilla-diseno-de-integracion" }, argument: { name: "cuenta", value: "cemaco" } })) as {
        completion: { values: string[] };
      };
      expect(r.completion.values).toEqual([]);
    } finally {
      for (const s of soltar) s?.();
    }
  });

  it("otro argumento, u otro atajo, no completa nada", async () => {
    conLaBaseLocal();
    const otroArgumento = (await pedir("completion/complete", { ref: { type: "ref/prompt", name: "plantilla-diseno-de-integracion" }, argument: { name: "instrucciones", value: "c" } })) as {
      completion: { values: string[] };
    };
    expect(otroArgumento.completion.values).toEqual([]);
    const otroAtajo = (await pedir("completion/complete", { ref: { type: "ref/prompt", name: "no-existe" }, argument: { name: "cuenta", value: "c" } })) as { completion: { values: string[] } };
    expect(otroAtajo.completion.values).toEqual([]);
  });
});
