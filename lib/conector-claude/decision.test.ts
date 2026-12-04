/**
 * lib/conector-claude/decision.test.ts — «Permitir» y «No permitir» (app/oauth/authorize/decision/route.ts): el clic
 * tiene que venir de la pantalla de Nexus, el pedido se vuelve a validar entero, y la conexión nace a nombre de la
 * persona de la sesión REAL. Con la sesión, la persona y la base simuladas.
 */
import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const sesion = vi.hoisted(() => ({ email: "elias@smarteamcr.com" as string | null }));
const crearCodigo = vi.hoisted(() => vi.fn(async () => "codigo-nuevo"));
const personaPorCorreo = vi.hoisted(() => vi.fn(async (email: string) => (email === "elias@smarteamcr.com" ? { appUser: { id: "app-elias" }, teamMember: { id: "tm" } } : null)));
vi.mock("@/lib/supabase/server", () => ({ getSupabaseUser: async () => (sesion.email ? { email: sesion.email } : null) }));
vi.mock("@/lib/conector-claude/conexiones-server", () => ({ crearCodigo }));
vi.mock("@/lib/conector-claude/persona-server", () => ({ personaPorCorreo }));

import { POST } from "@/app/oauth/authorize/decision/route";

const RAIZ = "https://nexus.smarteamcr.com";
const CHALLENGE = createHash("sha256").update("v".repeat(50)).digest("base64url");
const VUELTA = "https://claude.ai/api/mcp/auth_callback";

function decidir(decision: "si" | "no", cambios: Record<string, string> = {}, origin = RAIZ) {
  const cuerpo = new URLSearchParams({
    client_id: "nexus-claude",
    redirect_uri: VUELTA,
    response_type: "code",
    code_challenge: CHALLENGE,
    code_challenge_method: "S256",
    state: "st",
    resource: `${RAIZ}/api/mcp`,
    decision,
    ...cambios,
  });
  return POST(new Request(`${RAIZ}/oauth/authorize/decision`, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded", origin }, body: cuerpo.toString() }));
}

beforeEach(() => {
  vi.stubEnv("APP_URL", RAIZ);
  vi.stubEnv("NODE_ENV", "production");
  sesion.email = "elias@smarteamcr.com";
  crearCodigo.mockClear();
});
afterEach(() => vi.unstubAllEnvs());

describe("⛔ la decisión de la pantalla de permiso", () => {
  it("«Permitir» crea el código a nombre de la sesión real y vuelve a Claude con code, state e iss", async () => {
    const r = await decidir("si");
    expect(r.status).toBe(303);
    const u = new URL(r.headers.get("location")!);
    expect(`${u.origin}${u.pathname}`).toBe(VUELTA);
    expect(Object.fromEntries(u.searchParams)).toEqual({ code: "codigo-nuevo", state: "st", iss: RAIZ });
    expect(crearCodigo).toHaveBeenCalledWith("app-elias", expect.objectContaining({ clientId: "nexus-claude", redirectUri: VUELTA, codeChallenge: CHALLENGE }));
  });

  it("desde otra página (otro Origin, o sin él) no se permite nada", async () => {
    expect((await decidir("si", {}, "https://evil.example")).status).toBe(403);
    expect((await decidir("si", {}, "")).status).toBe(403);
    expect(crearCodigo).not.toHaveBeenCalled();
  });

  it("un pedido alterado en el navegador no vuelve a ninguna parte", async () => {
    const r = await decidir("si", { redirect_uri: "https://evil.example/cb" });
    expect(r.status).toBe(400);
    expect(r.headers.get("location")).toBeNull();
    expect(crearCodigo).not.toHaveBeenCalled();
  });

  it("un parámetro repetido se rechaza", async () => {
    const cuerpo = `client_id=nexus-claude&client_id=otro&decision=si`;
    const r = await POST(new Request(`${RAIZ}/oauth/authorize/decision`, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded", origin: RAIZ }, body: cuerpo }));
    expect(r.status).toBe(400);
  });

  it("«No permitir» vuelve con access_denied y no crea nada", async () => {
    const r = await decidir("no");
    expect(new URL(r.headers.get("location")!).searchParams.get("error")).toBe("access_denied");
    expect(crearCodigo).not.toHaveBeenCalled();
  });

  it("sin sesión, o una persona que no puede, no crea nada", async () => {
    sesion.email = null;
    expect((await decidir("si")).status).toBe(403);
    sesion.email = "otra@smarteamcr.com";
    expect((await decidir("si")).status).toBe(403);
    expect(crearCodigo).not.toHaveBeenCalled();
  });
});
