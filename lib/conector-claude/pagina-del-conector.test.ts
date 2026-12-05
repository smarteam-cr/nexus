/**
 * lib/conector-claude/pagina-del-conector.test.ts — a una persona con el navegador se le muestra qué es la dirección; a
 * Claude, nunca (./pagina-del-conector.ts).
 */
import { describe, expect, it } from "vitest";
import { esUnNavegador, paginaDelConector } from "./pagina-del-conector";

const get = (h: Record<string, string>) => new Request("https://nexus.smarteamcr.com/api/mcp", { headers: h });

describe("la página del conector", () => {
  it("un navegador (pide HTML, sin token) la ve", () => {
    expect(esUnNavegador(get({ accept: "text/html,application/xhtml+xml,*/*;q=0.8" }))).toBe(true);
  });

  it("⛔ Claude no: con token, pidiendo el stream, o por POST", () => {
    expect(esUnNavegador(get({ accept: "text/html", authorization: "Bearer x" }))).toBe(false);
    expect(esUnNavegador(get({ accept: "text/event-stream" }))).toBe(false);
    expect(esUnNavegador(get({ accept: "application/json, text/event-stream" }))).toBe(false);
    expect(esUnNavegador(new Request("https://nexus.smarteamcr.com/api/mcp", { method: "POST", headers: { accept: "text/html" } }))).toBe(false);
  });

  it("dice la dirección, cómo se agrega y lleva a «Conexiones con Claude»", () => {
    const html = paginaDelConector({ emisor: "https://nexus.smarteamcr.com", recurso: "https://nexus.smarteamcr.com/api/mcp" });
    expect(html).toContain("https://nexus.smarteamcr.com/api/mcp");
    expect(html).toContain("Agregar conector personalizado");
    // El plan Team de Smarteam: quien administra, una vez; cada persona, Conectar.
    expect(html).toContain("Configuración de la organización › Conectores");
    expect(html).toContain("OAuth con registro automático");
    expect(html).toContain("Personalizar › Conectores");
    expect(html).toContain('href="https://nexus.smarteamcr.com/integrations/claude-connections"');
  });
});
