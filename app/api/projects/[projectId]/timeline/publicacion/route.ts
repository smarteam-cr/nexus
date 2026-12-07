/**
 * GET /api/projects/[projectId]/timeline/publicacion — ¿el cliente ve la versión al día del cronograma?
 *
 * La línea de arriba del cronograma la vuelve a pedir después de cada guardado (el autoguardado, el estado de una
 * tarea, una particularidad, la página del cliente), sin recargar el cronograma entero. Compara el contenido: la foto
 * publicada contra lo que congelaría «Publicar» ahora (lib/timeline/cambios-sin-publicar.ts). El GET del cronograma
 * trae lo mismo al cargar. Solo lectura; interno (guardAccessToProject).
 *
 *   → { estado: "sin-publicar" | "al-dia" | "desactualizado", publicadoEn, queCambio, conFotoAnterior }
 *   → 404 si el proyecto no tiene cronograma.
 */
import { NextRequest, NextResponse } from "next/server";
import { guardAccessToProject } from "@/lib/auth/api-guards";
import { publicacionDelCronograma } from "@/lib/timeline/publicacion-server";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  const guard = await guardAccessToProject(projectId);
  if (guard instanceof NextResponse) return guard;

  const publicacion = await publicacionDelCronograma(projectId);
  if (!publicacion) return NextResponse.json({ error: "Este proyecto no tiene cronograma." }, { status: 404 });
  return NextResponse.json(publicacion);
}
