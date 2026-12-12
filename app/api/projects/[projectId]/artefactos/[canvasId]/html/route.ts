/**
 * GET  /api/projects/[projectId]/artefactos/[canvasId]/html?version=N — un DOCUMENTO ARMADO EN CLAUDE (piloto de
 *      plantillas HTML, 5 dic; DECISIONS «Plantillas HTML del conector»): la versión pedida (la última sin `version`) lista
 *      para el marco aislado, con sus versiones, la plantilla de la que partió, lo que cambió frente a ella, cuál ve el
 *      cliente y con qué reuniones se armó («Armado con:», solo las de la cuenta del proyecto).
 * POST /api/projects/[projectId]/artefactos/[canvasId]/html  { numero } — «Mostrar esta versión al cliente»: desde ese
 *      momento el enlace muestra esa (lo que sube Claude no le llega solo). 409 con `huecos` si quedan datos sin llenar
 *      en lo que vería el cliente (lo interno no cuenta: no le llega).
 *
 * Con el acceso al proyecto, como abrir o compartir cualquier documento suyo. 404 si el documento no es de ese proyecto
 * o no es de este tipo (`documentoDelProyecto`, el mismo filtro que el conector).
 */
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { guardAccessToProject } from "@/lib/auth/api-guards";
import { esquemaDesactualizado } from "@/lib/db/esquema";
import { triggeredByEmail } from "@/lib/agents/triggered-by";
import { cuerpoInvalido } from "@/lib/api/cuerpo-invalido";
import { documentoDelProyecto, documentoParaVer, mostrarAlCliente, NoSePuedePresentar, SQL_DE_LOS_DOCUMENTOS } from "@/lib/plantillas/documentos-server";
import { diferenciaEnPalabras } from "@/lib/plantillas/comparar";

type Params = Promise<{ projectId: string; canvasId: string }>;

const consulta = z.object({ version: z.coerce.number().int().min(1).max(100_000).optional() });
const cuerpo = z.strictObject({ numero: z.number().int().min(1).max(100_000) });

const faltaElSql = () => NextResponse.json({ error: `Falta correr ${SQL_DE_LOS_DOCUMENTOS} en esta base.` }, { status: 503 });
const noEncontrado = () => NextResponse.json({ error: "Documento no encontrado." }, { status: 404 });

export async function GET(req: NextRequest, { params }: { params: Params }) {
  const { projectId, canvasId } = await params;
  const guard = await guardAccessToProject(projectId);
  if (guard instanceof NextResponse) return guard;
  const q = consulta.safeParse({ version: req.nextUrl.searchParams.get("version") ?? undefined });
  if (!q.success) return NextResponse.json({ error: "Versión inválida." }, { status: 400 });
  try {
    if (!(await documentoDelProyecto(projectId, canvasId))) return noEncontrado();
    const d = await documentoParaVer(canvasId, q.data.version);
    if (!d) return NextResponse.json({ error: "Este documento no tiene versiones." }, { status: 404 });
    return NextResponse.json({
      numero: d.numero,
      srcDoc: d.srcDoc,
      bloqueado: d.bloqueado,
      alCliente: d.alCliente,
      compartido: d.compartido,
      scriptsQueNoCorren: d.scriptsQueNoCorren,
      plantilla: d.plantilla,
      diferencias: d.comparacion?.diferencias.map((x) => ({ tipo: x.tipo, texto: diferenciaEnPalabras(x) })) ?? null,
      faltan: d.comparacion?.faltan.map((f) => f.nombre) ?? null,
      versiones: d.versiones.map((v) => ({ numero: v.numero, en: v.en.toISOString(), por: v.por, bytes: v.bytes })),
      reuniones: d.reuniones.map((r) => ({ id: r.id, titulo: r.titulo, en: r.en.toISOString() })),
      paraElCliente: d.paraElCliente,
    });
  } catch (e) {
    if (esquemaDesactualizado(e)) return faltaElSql();
    throw e;
  }
}

export async function POST(req: NextRequest, { params }: { params: Params }) {
  const { projectId, canvasId } = await params;
  const guard = await guardAccessToProject(projectId);
  if (guard instanceof NextResponse) return guard;
  const parsed = cuerpo.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return cuerpoInvalido(parsed.error);
  try {
    // Solo uno vivo: un documento archivado no se comparte.
    if (!(await documentoDelProyecto(projectId, canvasId, { vivo: true }))) return noEncontrado();
    if (!(await mostrarAlCliente(canvasId, parsed.data.numero, await triggeredByEmail()))) {
      return NextResponse.json({ error: "Esa versión no existe." }, { status: 404 });
    }
    return NextResponse.json({ ok: true, alCliente: parsed.data.numero });
  } catch (e) {
    // Quedan huecos en lo que vería el cliente: no se le muestra, y se dice cuáles (12 dic).
    if (e instanceof NoSePuedePresentar) return NextResponse.json({ error: e.motivo, huecos: e.huecos }, { status: 409 });
    if (esquemaDesactualizado(e)) return faltaElSql();
    throw e;
  }
}
