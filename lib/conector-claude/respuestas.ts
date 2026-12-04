/**
 * lib/conector-claude/respuestas.ts — las respuestas HTTP de la puerta OAuth del conector: JSON sin caché y, en los
 * metadatos, abiertas a cualquier origen (los lee un cliente que puede vivir en un navegador). PURO.
 */
const SIN_CACHE = { "Cache-Control": "no-store", Pragma: "no-cache" };
export const CORS_DE_LOS_METADATOS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "*",
  "Access-Control-Max-Age": "86400",
};

export const json = (cuerpo: unknown, status = 200, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(cuerpo), { status, headers: { "Content-Type": "application/json", ...SIN_CACHE, ...extra } });

/** Los metadatos: se pueden guardar 5 minutos (Claude los guarda igual). */
export const metadatos = (cuerpo: unknown) =>
  new Response(JSON.stringify(cuerpo), { status: 200, headers: { "Content-Type": "application/json", "Cache-Control": "public, max-age=300", ...CORS_DE_LOS_METADATOS } });

export const preflight = () => new Response(null, { status: 204, headers: CORS_DE_LOS_METADATOS });

/** Lee el cuerpo de un pedido al endpoint de tokens: form-urlencoded (lo de OAuth) o JSON (por si acaso). */
export async function formulario(req: Request): Promise<Record<string, string>> {
  const tipo = req.headers.get("content-type") ?? "";
  const texto = (await req.text()).slice(0, 16_384);
  if (tipo.includes("application/json")) {
    try {
      const o = JSON.parse(texto) as unknown;
      if (!o || typeof o !== "object" || Array.isArray(o)) return {};
      return Object.fromEntries(Object.entries(o as Record<string, unknown>).filter(([, v]) => typeof v === "string")) as Record<string, string>;
    } catch {
      return {};
    }
  }
  return Object.fromEntries(new URLSearchParams(texto));
}
