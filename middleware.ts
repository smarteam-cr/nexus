/**
 * middleware.ts
 *
 * Gate global de la app. Permite el paso si hay sesión Supabase Auth válida.
 *
 * Rutas siempre públicas: la landing, las rutas del flujo de auth Supabase, y
 * las rutas de OAuth de HubSpot (integración separada de la autenticación de
 * Nexus — HubSpot OAuth conecta una HubspotAccount, no loguea al usuario).
 */
import { NextRequest, NextResponse } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { COOKIE_VER_COMO, MENSAJE_SOLO_LECTURA, bloqueaEscritura } from "@/lib/auth/ver-como";
import { destinoTrasLogin } from "@/lib/auth/destino-tras-login";
import { COOKIE_DEL_PEDIDO, RUTA_DE_LA_COOKIE, VIDA_DEL_PEDIDO_S, pedidoGuardado } from "@/lib/conector-claude/pedido-guardado";

// Rutas públicas exactas
//   - /sw.js → Service Worker de notificaciones (asset público, sin secretos). Debe servirse
//     siempre 200 (si el gate lo redirige a login, el SW no registra). El matcher excluye
//     estáticos por extensión pero NO .js, así que se permite acá explícitamente.
//   - /api/health → smoke check del deploy (scripts/deploy.sh + healthcheck de
//     docker-compose lo consultan con curl SIN sesión). No expone secretos:
//     sha del build + estado de DB/pool en números.
//   - /api/hubspot/webhooks → los avisos de HubSpot (U10, 2026-10-25). HubSpot no tiene sesión: la ruta
//     verifica la firma v3 con el secreto de la app ANTES de guardar nada (lib/hubspot/webhooks.ts).
//   - /api/mcp → Nexus como conector de Claude (docs/plan-conector-claude.md). Claude no tiene la cookie: la ruta
//     exige su propio token antes de leer nada (app/api/mcp/route.ts) y sin él responde 401.
//   - La puerta OAuth del conector (fase 1, lib/conector-claude/oauth.ts): los metadatos (RFC 9728 y 8414), el registro
//     cerrado, el canje y la revocación. Claude no tiene la cookie: el canje se autentica con el código y PKCE, o con el
//     refresh_token. `/oauth/authorize` (la pantalla de permiso) y su decisión SÍ piden el login (abajo).
const PUBLIC_PATHS = [
  "/",
  "/sw.js",
  "/api/health",
  "/api/hubspot/webhooks",
  "/api/mcp",
  "/.well-known/oauth-protected-resource",
  "/.well-known/oauth-protected-resource/api/mcp",
  "/.well-known/oauth-authorization-server",
  "/oauth/register",
  "/oauth/token",
  "/oauth/revoke",
];

// Prefijos siempre públicos:
//   - /api/auth/hubspot/*  → flujo OAuth HubSpot (integración, no auth de usuario)
//   - /api/auth/callback   → callback OAuth HubSpot
//   - /auth/*              → rutas de Supabase Auth (google, callback, signout)
//   - /external/*          → landing del cliente externo (Fase 1 módulo externo).
//                            La página verifica token+contraseña vía
//                            /external/verify-access. Requiere acceso público
//                            porque el cliente final no tiene sesión Supabase.
//   - /api/external/*      → endpoints públicos del cliente externo (verify,
//                            futuro: lecturas del landing). Cada endpoint hace
//                            su propia validación (token+pass o JWT externo).
/* ⛔ `/api/auth/hubspot` y `/api/auth/callback` YA NO están acá. Eran públicas y el `state` del
   OAuth iba sin firma: cualquiera, sin sesión, podía reemplazar la cuenta de HubSpot del sistema
   por su propio portal (auditoría 2026-09-03). HubSpot vuelve al callback por una redirección
   top-level, y la cookie de sesión (SameSite=Lax) viaja en ella: exigir sesión no rompe el flujo.
   Ver lib/hubspot/oauth-state.ts. */
const PUBLIC_PREFIXES = [
  "/auth/",
  "/external/",
  "/api/external/",
];

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (PUBLIC_PATHS.includes(pathname)) return NextResponse.next();
  if (PUBLIC_PREFIXES.some((p) => pathname.startsWith(p))) return NextResponse.next();

  // Bypass puntual: Puppeteer (lib/print/pdf-runner.ts, mismo contenedor) navega acá
  // server-to-server y no tiene cookies de sesión Supabase. La autorización REAL
  // la hace la propia página validando `?pdfToken=` contra PrintJobToken (efímero,
  // 60s) — el middleware solo evita el redirect a "/", no autoriza nada. Sin
  // el query param, la ruta sigue exigiendo sesión normal (bloque de abajo).
  //
  // `/print/doc/` es la ruta GENÉRICA (un tipo de documento por segmento): este prefijo no
  // crece cuando se suma un tipo nuevo, que es medio punto de haberla unificado.
  const esRutaDeImpresion = pathname.startsWith("/print/doc/");
  if (esRutaDeImpresion && request.nextUrl.searchParams.has("pdfToken")) {
    return NextResponse.next();
  }

  // «Ver como» (lib/auth/ver-como.ts): mirando como otra persona, Nexus es SOLO LECTURA. Se corta acá, antes de
  // cualquier handler, para que ninguna escritura —un «leído», una corrida de IA, un cambio de etapa— quede a nombre
  // de la persona mirada. La cookie sola no da acceso a nada: la identidad la decide requireUser.
  if (bloqueaEscritura(request.method, pathname, request.cookies.has(COOKIE_VER_COMO))) {
    return NextResponse.json({ error: MENSAJE_SOLO_LECTURA, soloLectura: true }, { status: 403 });
  }

  // Importante: el middleware tiene que RETORNAR la response que Supabase
  // pueda haber modificado (token refresh setea cookies nuevas).
  let response = NextResponse.next({ request });

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!supabaseUrl || !supabaseAnon) {
    // Sin Supabase configurado no se puede autenticar — redirect a la landing
    // con error visible para que el deploy se diagnostique rápido.
    return NextResponse.redirect(new URL("/?error=oauth_init", request.url));
  }

  const supabase = createServerClient(supabaseUrl, supabaseAnon, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, options),
        );
      },
    },
  });
  const { data } = await supabase.auth.getUser();

  if (data.user) return response;

  // Al login, recordando a dónde iba (2026-11-19, el QR de una trivia): tras iniciar sesión vuelve ahí. Solo pantallas
  // (GET fuera de /api) y solo rutas de esta app (lib/auth/destino-tras-login.ts).
  const login = new URL("/", request.url);
  // El pedido del conector de Claude viaja en los parámetros, que el login no recuerda: se guardan en una cookie corta y
  // /oauth/continue los trae de vuelta (lib/conector-claude/pedido-guardado.ts).
  const pedidoDeClaude = request.method === "GET" && pathname === "/oauth/authorize" ? pedidoGuardado(request.nextUrl.search) : null;
  const destino = pedidoDeClaude ? "/oauth/continue" : request.method === "GET" ? destinoTrasLogin(pathname) : null;
  if (destino) login.searchParams.set("next", destino);
  const redireccion = NextResponse.redirect(login);
  if (pedidoDeClaude) {
    redireccion.cookies.set(COOKIE_DEL_PEDIDO, pedidoDeClaude, {
      httpOnly: true,
      sameSite: "lax",
      path: RUTA_DE_LA_COOKIE,
      maxAge: VIDA_DEL_PEDIDO_S,
      secure: process.env.NODE_ENV === "production",
    });
  }
  return redireccion;
}

export const config = {
  matcher: [
    /*
     * Aplica el middleware a todas las rutas excepto:
     * - _next/static (archivos estáticos)
     * - _next/image (optimización de imágenes)
     * - favicon.ico
     * - assets estáticos de public/ por extensión (png/jpg/svg/fonts/etc.) — si no,
     *   el gate redirige p.ej. /logo-smarteam.png a login y el cliente externo
     *   (sin sesión) no puede cargar el logo de marca.
     */
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:png|jpg|jpeg|gif|svg|webp|avif|ico|woff|woff2|ttf|otf)$).*)",
  ],
};
