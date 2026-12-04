/**
 * POST /oauth/authorize/decision — «Permitir» o «No permitir» de la pantalla de permiso del conector de Claude
 * (app/oauth/authorize/page.tsx). Detrás del login (middleware.ts).
 *
 * ⛔ No confía en nada de lo que llega: vuelve a validar el pedido entero (el cliente, la vuelta, PKCE, el recurso), a
 * mirar a la persona de la sesión REAL (sin «Ver como») y su celda, y exige que el formulario venga de Nexus mismo (el
 * encabezado `Origin`, contra un sitio que quiera «Permitir» por la persona). Al permitir nace la conexión con su código
 * de un solo uso y se vuelve a Claude con el código, el `state` y el `iss`.
 */
import { NextResponse } from "next/server";
import { getSupabaseUser } from "@/lib/supabase/server";
import { clienteConocido } from "@/lib/conector-claude/cliente-oauth-server";
import { crearCodigo } from "@/lib/conector-claude/conexiones-server";
import { direccionesDeLaPuerta } from "@/lib/conector-claude/direcciones-server";
import { urlDeVuelta, validarPedido, type ParametrosDelPedido } from "@/lib/conector-claude/oauth";
import { personaPorCorreo } from "@/lib/conector-claude/persona-server";
import { CLAVES_DEL_PEDIDO as CLAVES } from "@/lib/conector-claude/pedido-guardado";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";


const texto = (t: string, status: number) => new NextResponse(t, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });

export async function POST(req: Request) {
  const d = direccionesDeLaPuerta(req);
  if (req.headers.get("origin") !== new URL(d.emisor).origin) return texto("El permiso se da desde la pantalla de Nexus.", 403);

  // El formulario va como application/x-www-form-urlencoded: solo texto, nunca un archivo.
  const f = new URLSearchParams((await req.text()).slice(0, 16_384));
  const p: ParametrosDelPedido = {};
  for (const k of CLAVES) {
    const v = f.getAll(k);
    if (v.length > 1) return texto(`El pedido trae «${k}» dos veces.`, 400);
    if (v.length) p[k] = v[0];
  }
  const v = validarPedido(p, await clienteConocido(p.client_id), d);
  if (!v.ok && "mostrar" in v) return texto(v.mostrar, 400);
  if (!v.ok) return NextResponse.redirect(urlDeVuelta(v.volverA, { error: v.error, error_description: v.descripcion, state: v.state }, d.emisor), 303);
  const { pedido } = v;

  if (f.get("decision") !== "si") {
    return NextResponse.redirect(urlDeVuelta(pedido.redirectUri, { error: "access_denied", error_description: "La persona no lo permitió.", state: pedido.state }, d.emisor), 303);
  }

  const usuario = await getSupabaseUser();
  const persona = usuario?.email ? await personaPorCorreo(usuario.email) : null;
  if (!persona) return texto("Tu usuario no puede conectar Claude todavía.", 403);

  const code = await crearCodigo(persona.appUser.id, pedido);
  console.info(`[conector] permiso dado: persona=${persona.appUser.id} cliente=${pedido.nombreDelCliente}`);
  return NextResponse.redirect(urlDeVuelta(pedido.redirectUri, { code, state: pedido.state }, d.emisor), 303);
}
