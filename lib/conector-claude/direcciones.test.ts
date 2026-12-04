/**
 * lib/conector-claude/direcciones.test.ts — de dónde salen el emisor y el recurso de la puerta (./direcciones-server.ts).
 * ⛔ En producción, de `APP_URL`: un encabezado que manda el cliente (X-Forwarded-Host) no puede cambiar para quién se
 * emiten ni se verifican los tokens. Fuera de producción, del origen del pedido (el 3005 no apunta al 3004).
 */
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ host: "localhost:3005" }) }));

import { direccionesDeLaPantalla, direccionesDeLaPuerta } from "./direcciones-server";

const pedido = (url: string, h: Record<string, string> = {}) => new Request(url, { headers: h });

afterEach(() => vi.unstubAllEnvs());

describe("⛔ las direcciones de la puerta", () => {
  it("en producción mandan APP_URL, aunque el pedido diga otro host", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("APP_URL", "https://nexus.smarteamcr.com");
    const d = direccionesDeLaPuerta(pedido("http://localhost:3004/api/mcp", { "x-forwarded-host": "evil.example", "x-forwarded-proto": "https" }));
    expect(d).toEqual({ emisor: "https://nexus.smarteamcr.com", recurso: "https://nexus.smarteamcr.com/api/mcp" });
  });

  it("fuera de producción, el origen del pedido (el .env de desarrollo dice 3004)", async () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("APP_URL", "http://localhost:3004");
    expect(direccionesDeLaPuerta(pedido("http://localhost:3005/api/mcp")).recurso).toBe("http://localhost:3005/api/mcp");
    expect((await direccionesDeLaPantalla()).emisor).toBe("http://localhost:3005");
  });

  it("en una pantalla de producción, también APP_URL", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("APP_URL", "https://nexus.smarteamcr.com/");
    expect((await direccionesDeLaPantalla()).emisor).toBe("https://nexus.smarteamcr.com");
  });
});
