/**
 * lib/conector-claude/ruta.test.ts — el candado de producción EN LA RUTA (app/api/mcp/route.ts), no solo en la función
 * que revisa el token: si alguien le cambia lo que le pasa a `tokenDePruebaValido` o le quita el «obligatorio», esto se
 * pone en rojo. No toca la base: la lista de herramientas no lee nada. La persona de prueba no se busca para listar.
 *
 * Fase 1: además, el 401 dice dónde están los metadatos del recurso (RFC 9728), que es lo que hace que Claude abra el
 * login, y un token de OAuth sin conexión no entra.
 */
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
// Sin base: el token de prueba no la lee, y uno de OAuth no encuentra su conexión.
// Con el token de prueba, la persona de prueba es una CSE activa.
vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    conexionDeClaude: { findUnique: async () => null },
    appUser: {
      findUnique: async () => ({ id: "u1", email: "cse@smarteamcr.com", kind: "INTERNAL", teamMember: { id: "tm1", roleEnum: "CSE", deactivatedAt: null } }),
    },
  },
}));

import { GET, POST } from "@/app/api/mcp/route";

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

  it("con el token y la base local, da las doce lecturas de solo lectura y las cuatro que escriben, que piden aprobación", async () => {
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
      "reuniones",
      "buscar_en_reuniones",
      "leer_reunion",
      "verificar_cita",
      "documento",
      "plantillas",
      "leer_plantilla",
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
