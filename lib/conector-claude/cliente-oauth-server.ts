/**
 * lib/conector-claude/cliente-oauth-server.ts — quién es el cliente de OAuth que pide entrar (fase 1 del conector,
 * docs/plan-conector-claude.md › 2.2). SERVER-ONLY.
 *
 * Dos caminos, los dos de una lista cerrada (las reglas puras en ./oauth.ts):
 *  - los dos ids fijos del registro automático (sin guardar nada);
 *  - la identidad publicada de Claude (Client ID Metadata Document): el `client_id` es una URL de claude.ai o
 *    claude.com, se baja el documento y se valida que diga su propio id y sus direcciones de vuelta.
 *
 * ⛔ Contra pedidos a direcciones internas (SSRF): solo se baja de los hosts de Claude por https, sin seguir
 * redirecciones, con 5 segundos y 64 kB como mucho. Se guarda 5 minutos en memoria (la spec pide respetar la caché).
 */
import "server-only";
import { clienteDelRegistro, esIdentidadPublicadaDeClaude, leerDocumentoDelCliente, type ClienteConocido } from "./oauth";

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

async function bajarDocumento(clientId: string): Promise<ClienteConocido | null> {
  // ⛔ Sin seguir redirecciones: una que apunte adentro del servidor no se sigue (`redirect: "error"` hace fallar el pedido).
  const r = await fetch(clientId, {
    redirect: "error",
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(TIEMPO_MAXIMO_MS),
    cache: "no-store",
  });
  if (!r.ok) return null;
  const texto = await leerConTope(r);
  if (texto === null) return null;
  try {
    return leerDocumentoDelCliente(clientId, JSON.parse(texto));
  } catch {
    return null;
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
  let cliente: ClienteConocido | null = null;
  try {
    cliente = await bajarDocumento(id);
  } catch (e) {
    console.warn("[conector] no se pudo bajar la identidad de Claude:", e instanceof Error ? e.message : String(e));
  }
  // Un fallo se guarda menos: si Claude estaba caído, se reintenta al minuto.
  cache.set(id, { hasta: Date.now() + (cliente ? VIDA_EN_CACHE_MS : 60_000), cliente });
  return cliente;
}

/** Para las pruebas: vacía lo guardado. */
export function olvidarLosClientes() {
  cache.clear();
}
