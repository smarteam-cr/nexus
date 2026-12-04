/**
 * /api/projects/[projectId]/artefactos/[canvasId]/comentarios — los COMENTARIOS POR SECCIÓN de una copia (Elías, 4 dic: el
 * recorrido del Diseño de la integración; lib/recorridos/comentarios.ts). GET los lista; POST deja uno en una sección;
 * DELETE (`?id=`) borra uno. Se aplican con «Regenerar con mis comentarios» (POST /generar con `comentarios: true`).
 *
 * Leer pide el acceso al proyecto; escribir, además, la celda de generar del tipo (la de `desarrollo` en el diseño de la
 * integración): un comentario es una instrucción para la IA. La copia se busca por proyecto Y por id (anti-IDOR): la de otro
 * proyecto responde 404. Guardar no toca `contentUpdatedAt` (lib/artefactos/comentarios-server.ts).
 */
import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { guardAccessToProject, guardPermission } from "@/lib/auth/api-guards";
import { cuerpoInvalido } from "@/lib/api/cuerpo-invalido";
import { prisma } from "@/lib/db/prisma";
import { copiaDelProyecto } from "@/lib/artefactos/contexto-server";
import { cambiarComentarios } from "@/lib/artefactos/comentarios-server";
import { comentariosDe, conComentario, LARGO_DEL_COMENTARIO, sinComentario } from "@/lib/recorridos/comentarios";

type Params = Promise<{ projectId: string; canvasId: string }>;

const cuerpo = z.strictObject({
  seccion: z.string().min(1).max(120),
  texto: z.string().trim().min(2).max(LARGO_DEL_COMENTARIO * 2),
});

const noEsCopia = () => NextResponse.json({ error: "Ese documento no es de este proyecto." }, { status: 404 });

/** La copia y el permiso para escribirle (después del acceso al proyecto, que cada handler pide primero). */
async function paraEscribir(projectId: string, canvasId: string) {
  const copia = await copiaDelProyecto(projectId, canvasId);
  if (!copia) return noEsCopia();
  const quien = await guardPermission(copia.tipo.permiso as Parameters<typeof guardPermission>[0], "generate" as never);
  if (quien instanceof NextResponse) return quien;
  return { copia, quien };
}

export async function GET(_req: NextRequest, { params }: { params: Params }) {
  const { projectId, canvasId } = await params;
  const acceso = await guardAccessToProject(projectId);
  if (acceso instanceof NextResponse) return acceso;
  const copia = await copiaDelProyecto(projectId, canvasId);
  if (!copia) return noEsCopia();
  const puede = await guardPermission(copia.tipo.permiso as Parameters<typeof guardPermission>[0], "generate" as never);
  return NextResponse.json({ comentarios: comentariosDe(copia.sections), puedeComentar: !(puede instanceof NextResponse) });
}

export async function POST(req: NextRequest, { params }: { params: Params }) {
  const { projectId, canvasId } = await params;
  const acceso = await guardAccessToProject(projectId);
  if (acceso instanceof NextResponse) return acceso;
  const r = await paraEscribir(projectId, canvasId);
  if (r instanceof NextResponse) return r;
  const parsed = cuerpo.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return cuerpoInvalido(parsed.error);
  const existe = await prisma.canvasSection.findFirst({ where: { canvasId, key: parsed.data.seccion }, select: { id: true } });
  if (!existe) return NextResponse.json({ error: "Ese documento no tiene esa sección." }, { status: 400 });

  const comentarios = await cambiarComentarios(canvasId, (sections) =>
    conComentario(sections, {
      id: randomUUID(),
      seccion: parsed.data.seccion,
      texto: parsed.data.texto,
      por: r.quien.teamMember?.name?.trim() || r.quien.user.email || "",
      en: new Date().toISOString(),
    }),
  );
  return NextResponse.json({ comentarios }, { status: 201 });
}

export async function DELETE(req: NextRequest, { params }: { params: Params }) {
  const { projectId, canvasId } = await params;
  const acceso = await guardAccessToProject(projectId);
  if (acceso instanceof NextResponse) return acceso;
  const r = await paraEscribir(projectId, canvasId);
  if (r instanceof NextResponse) return r;
  const id = z.string().min(1).max(80).safeParse(req.nextUrl.searchParams.get("id"));
  if (!id.success) return cuerpoInvalido(id.error);
  if (!comentariosDe(r.copia.sections).some((c) => c.id === id.data)) return NextResponse.json({ error: "Ese comentario ya no está." }, { status: 404 });
  const comentarios = await cambiarComentarios(canvasId, (sections) => sinComentario(sections, id.data));
  return NextResponse.json({ comentarios });
}
