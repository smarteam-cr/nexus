/**
 * lib/conector-claude/direcciones-server.ts — dónde vive la puerta del conector: el emisor (la raíz pública de Nexus) y
 * el recurso (`<raíz>/api/mcp`). SERVER-ONLY.
 *
 * En producción salen de `APP_URL` (https://nexus.smarteamcr.com, la misma que usa el login), no del pedido: el emisor y
 * el recurso no pueden depender de un encabezado que manda el cliente. Fuera de producción, del origen del pedido: el
 * `.env` de desarrollo dice `APP_URL` = 3004 (la instancia con la base de producción), y la puerta del 3005 terminaba
 * mandando a Claude al 3004.
 */
import "server-only";
import { headers } from "next/headers";
import { getPublicOrigin } from "mcp-handler";
import { direccionesDeNexus, type DireccionesDeNexus } from "./oauth";

function raiz(origenDelPedido: string): string {
  const appUrl = process.env.APP_URL?.trim();
  return process.env.NODE_ENV === "production" && appUrl ? appUrl : origenDelPedido;
}

/** En una ruta, con su pedido. */
export function direccionesDeLaPuerta(req: Request): DireccionesDeNexus {
  return direccionesDeNexus(raiz(getPublicOrigin(req)));
}

/** En una pantalla (sin el `Request`): el origen sale de los encabezados del pedido, igual que `getPublicOrigin`. */
export async function direccionesDeLaPantalla(): Promise<DireccionesDeNexus> {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3005";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") || host.startsWith("127.0.0.1") ? "http" : "https");
  return direccionesDeNexus(raiz(`${proto}://${host}`));
}
