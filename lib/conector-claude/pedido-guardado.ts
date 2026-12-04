/**
 * lib/conector-claude/pedido-guardado.ts — el pedido de OAuth del conector de Claude, guardado mientras la persona
 * inicia sesión. PURO (lo usan el portero, middleware.ts, y /oauth/continue).
 *
 * Por qué: el portero manda al login recordando solo la RUTA (lib/auth/destino-tras-login.ts no acepta parámetros, a
 * propósito), y el pedido de Claude viaja en los parámetros. Se guardan en una cookie corta (10 minutos, solo para
 * /oauth) y se filtran a las claves de OAuth: lo que vuelve es siempre `/oauth/authorize?<esas claves>`, que se vuelve a
 * validar entero.
 */
export const COOKIE_DEL_PEDIDO = "nexus-pedido-de-claude";
export const VIDA_DEL_PEDIDO_S = 600;
/** Solo viaja a las rutas de la puerta. */
export const RUTA_DE_LA_COOKIE = "/oauth";

/** Las claves del pedido de OAuth: las únicas que viajan del login a la pantalla de permiso y de ahí a «Permitir». */
export const CLAVES_DEL_PEDIDO = ["client_id", "redirect_uri", "response_type", "code_challenge", "code_challenge_method", "state", "scope", "resource"] as const;
const CLAVES = new Set<string>(CLAVES_DEL_PEDIDO);
const LARGO_MAXIMO = 4_000;

/** Las claves de OAuth del pedido, re-armadas; null si no queda nada o es demasiado largo. */
export function pedidoGuardado(query: string | null | undefined): string | null {
  if (!query || query.length > LARGO_MAXIMO) return null;
  const entrada = new URLSearchParams(query.startsWith("?") ? query.slice(1) : query);
  const salida = new URLSearchParams();
  for (const [k, v] of entrada) if (CLAVES.has(k)) salida.append(k, v);
  const s = salida.toString();
  return s && s.length <= LARGO_MAXIMO ? s : null;
}
