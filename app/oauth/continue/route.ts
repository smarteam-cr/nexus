/**
 * GET /oauth/continue — después del login, de vuelta a la pantalla de permiso del conector de Claude con el pedido que
 * el portero guardó (middleware.ts › `COOKIE_DEL_PEDIDO`). Detrás del login.
 *
 * La cookie trae solo los parámetros del pedido, que /oauth/authorize vuelve a validar enteros: la dirección a la que se
 * vuelve la arma esta ruta, nunca la cookie.
 */
import { NextResponse, type NextRequest } from "next/server";
import { COOKIE_DEL_PEDIDO, RUTA_DE_LA_COOKIE, pedidoGuardado } from "@/lib/conector-claude/pedido-guardado";
import { direccionesDeLaPuerta } from "@/lib/conector-claude/direcciones-server";

export const dynamic = "force-dynamic";

export function GET(req: NextRequest) {
  const query = pedidoGuardado(req.cookies.get(COOKIE_DEL_PEDIDO)?.value);
  const res = NextResponse.redirect(new URL(query ? `/oauth/authorize?${query}` : "/para-ti", direccionesDeLaPuerta(req).emisor), 303);
  res.cookies.delete({ name: COOKIE_DEL_PEDIDO, path: RUTA_DE_LA_COOKIE });
  return res;
}
