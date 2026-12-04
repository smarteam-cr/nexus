/**
 * lib/conector-claude/cliente-oauth-server.ts — quién es el cliente de OAuth que pide entrar (fase 1 del conector,
 * docs/plan-conector-claude.md › 2.2). SERVER-ONLY.
 *
 * Dos caminos, los dos de una lista cerrada (las reglas puras en ./oauth.ts):
 *  - los dos ids fijos del registro automático (sin guardar nada);
 *  - la identidad publicada de Claude (Client ID Metadata Document): el `client_id` es una URL de claude.ai, claude.com
 *    o anthropic.com, se baja el documento y se valida que diga su propio id y sus direcciones de vuelta.
 *
 * Si el documento NO SE PUEDE BAJAR (Cloudflare le pone un desafío de navegador a pedidos de servidor en claude.ai, o
 * está caído), se acepta igual, pero SOLO con las vueltas de Claude en la nube (https://claude.ai/api/mcp/auth_callback):
 * el código va a parar al servidor de Claude y a ningún otro lado, así que quien pide no puede ser otro. Una vuelta local
 * (Claude Code) exige el documento: a la computadora de la persona le puede responder cualquier programa. Un documento
 * que SÍ se bajó y no cuadra (otro id, otras vueltas) se rechaza.
 *
 * ⛔ Contra pedidos a direcciones internas (SSRF): solo se baja de los hosts de Claude por https, sin seguir
 * redirecciones, con 5 segundos y 64 kB como mucho. Se guarda 5 minutos en memoria (la spec pide respetar la caché).
 */
import "server-only";
import { VUELTAS_DE_CLAUDE, clienteDelRegistro, esIdentidadPublicadaDeClaude, leerDocumentoDelCliente, type ClienteConocido } from "./oauth";

const TIEMPO_MAXIMO_MS = 5_000;
const TAMANO_MAXIMO = 64 * 1024;
const VIDA_EN_CACHE_MS = 5 * 60_000;

const cache = new Map<string, { hasta: number; cliente: ClienteConocido | null }>();

/** El cuerpo como texto, cortando apenas pasa del tope (no se baja entero para medirlo). null si pasa. */
async function leerConTope(r: Response): Promise<string | null> {
  if (!r.body) return null;
  const lector = r.body.getReader();
  const partes: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await lector.read();
    if (done) break;
    total += value.byteLength;
    if (total > TAMANO_MAXIMO) {
      await lector.cancel().catch(() => undefined);
      return null;
    }
    partes.push(value);
  }
  return new TextDecoder().decode(Buffer.concat(partes));
}

type Bajada = { estado: "ok"; cliente: ClienteConocido } | { estado: "no-cuadra" } | { estado: "no-se-pudo"; motivo: string };

async function bajarDocumento(clientId: string): Promise<Bajada> {
  let r: Response;
  try {
    // ⛔ Sin seguir redirecciones: una que apunte adentro del servidor no se sigue (`redirect: "error"` hace fallar el pedido).
    r = await fetch(clientId, {
      redirect: "error",
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(TIEMPO_MAXIMO_MS),
      cache: "no-store",
    });
  } catch (e) {
    return { estado: "no-se-pudo", motivo: e instanceof Error ? e.message : String(e) };
  }
  if (!r.ok) return { estado: "no-se-pudo", motivo: `HTTP ${r.status}` };
  if (!(r.headers.get("content-type") ?? "").includes("json")) return { estado: "no-se-pudo", motivo: `no es JSON (${r.headers.get("content-type")})` };
  let texto: string | null;
  try {
    texto = await leerConTope(r);
  } catch (e) {
    // Se cortó a mitad del cuerpo (el tiempo, la red): no se pudo, como si no hubiera respondido.
    return { estado: "no-se-pudo", motivo: e instanceof Error ? e.message : String(e) };
  }
  if (texto === null) return { estado: "no-cuadra" };
  try {
    const cliente = leerDocumentoDelCliente(clientId, JSON.parse(texto));
    return cliente ? { estado: "ok", cliente } : { estado: "no-cuadra" };
  } catch {
    return { estado: "no-cuadra" };
  }
}

/** El cliente, si es uno de Claude; si no, null. Nunca lanza. */
export async function clienteConocido(clientId: string | undefined): Promise<ClienteConocido | null> {
  const id = clientId?.trim() ?? "";
  if (!id) return null;
  const fijo = clienteDelRegistro(id);
  if (fijo) return fijo;
  if (!esIdentidadPublicadaDeClaude(id)) return null;
  const guardado = cache.get(id);
  if (guardado && guardado.hasta > Date.now()) return guardado.cliente;
  const b = await bajarDocumento(id);
  let cliente: ClienteConocido | null = null;
  if (b.estado === "ok") cliente = b.cliente;
  else if (b.estado === "no-se-pudo") {
    // Solo las vueltas de Claude en la nube: el código no puede ir a otro lado (ver el encabezado).
    console.warn(`[conector] no se pudo bajar la identidad de Claude (${id}): ${b.motivo}. Se acepta solo con la vuelta de claude.ai.`);
    cliente = { clientId: id, vueltas: VUELTAS_DE_CLAUDE, sinDocumento: true };
  } else console.warn(`[conector] la identidad publicada no cuadra: ${id}`);
  // Lo que no se pudo bajar se guarda menos: se reintenta al minuto.
  cache.set(id, { hasta: Date.now() + (b.estado === "ok" ? VIDA_EN_CACHE_MS : 60_000), cliente });
  return cliente;
}

/** Para las pruebas: vacía lo guardado. */
export function olvidarLosClientes() {
  cache.clear();
}
