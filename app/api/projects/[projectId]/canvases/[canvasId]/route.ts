import { NextRequest, NextResponse } from "next/server";
import {
  guardAccessToProject,
  guardProjectCanvasDelete,
  denyHandoffCanvasEditForCse,
} from "@/lib/auth/api-guards";
import { prisma } from "@/lib/db/prisma";
import { cuerpoInvalido } from "@/lib/api/cuerpo-invalido";
import { z } from "zod";
import { CLAVE_DE_LAS_FIRMAS } from "@/lib/firmas/firmas";
import { CLAVE_DE_LOS_COMENTARIOS } from "@/lib/recorridos/comentarios";
import { CLAVE_DEL_RECORRIDO } from "@/lib/recorridos/explicaciones";

type Params = Promise<{ projectId: string; canvasId: string }>;

/* A-19 (auditoría 2026-09-03): `sections` es el Json de ProjectCanvas.sections
   ([{key,label,brief?,previousBrief?,hidden?}] + la entry reservada __doc) y lo leen después los
   agentes. Se exige la forma —entradas planas de escalares acotados— para que un body
   arbitrario no quede escrito tal cual en la base. */
const entradaDeSeccion = z
  .object({ key: z.string().min(1).max(200) })
  .catchall(z.union([z.string().max(20_000), z.number(), z.boolean(), z.null()]));
const putCanvasSchema = z.strictObject({
  name: z.string().trim().min(1).max(200).optional(),
  sections: z.array(entradaDeSeccion).max(300).optional(),
});

/* Las entries que este PUT no escribe: las firmas y los comentarios tienen su ruta, con su celda (revisión del 4 dic).
   Reescribiendo el Json entero, alguien sin permiso de firmar las borraba sin rastro: se conservan las guardadas. Las
   explicaciones del recorrido (`__recorrido`, 4 dic) tampoco: las escribe solo la IA por su ruta; desde acá se podría
   dejar un texto cualquiera con la huella de una sección y el recorrido lo mostraría como explicación. */
const NO_SE_ESCRIBEN_ACA: ReadonlySet<string> = new Set([CLAVE_DE_LAS_FIRMAS, CLAVE_DE_LOS_COMENTARIOS, CLAVE_DEL_RECORRIDO]);

// PUT: update canvas name or sections
export async function PUT(req: NextRequest, { params }: { params: Params }) {
  const { projectId, canvasId } = await params;
  const guard = await guardAccessToProject(projectId);
  if (guard instanceof NextResponse) return guard;

  // El canvas debe ser de ESTE proyecto; y el Handoff no lo edita el CSE (ni renombrarlo
  // para escapar al check por nombre, ni reescribir sus secciones).
  const target = await prisma.projectCanvas.findUnique({
    where: { id: canvasId },
    select: { projectId: true, name: true, sections: true },
  });
  if (!target || target.projectId !== projectId) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }
  const denied = await denyHandoffCanvasEditForCse(target.name);
  if (denied) return denied;

  const parsed = putCanvasSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return cuerpoInvalido(parsed.error);
  const body = parsed.data;

  const data: Record<string, unknown> = {};
  if (body.name) data.name = body.name;
  if (body.sections !== undefined) {
    const guardadas = (Array.isArray(target.sections) ? target.sections : []).filter(
      (e) => !!e && typeof e === "object" && NO_SE_ESCRIBEN_ACA.has(String((e as { key?: unknown }).key)),
    );
    data.sections = [...body.sections.filter((e) => !NO_SE_ESCRIBEN_ACA.has(e.key)), ...guardadas];
  }

  if (Object.keys(data).length === 0) {
    return NextResponse.json({ error: "nothing to update" }, { status: 400 });
  }

  // Tampoco renombrar OTRO canvas a "Handoff" para shadowear el real.
  if (typeof data.name === "string") {
    const deniedRename = await denyHandoffCanvasEditForCse(data.name);
    if (deniedRename) return deniedRename;
  }

  const canvas = await prisma.projectCanvas.update({
    where: { id: canvasId },
    data,
    select: { id: true, name: true, isDefault: true, sections: true },
  });

  return NextResponse.json(canvas);
}

// DELETE: borra un canvas del proyecto. Irreversible — cascadea a secciones y bloques.
// Por eso pide la celda `proyectos.deleteCanvas` (solo CSL/SUPER_ADMIN por default) y no
// solo acceso al cliente: borrar UNA tarea del cronograma ya exigía capacidad, el
// contenedor no podía estar más suelto que su contenido.
export async function DELETE(_req: NextRequest, { params }: { params: Params }) {
  const { projectId, canvasId } = await params;
  const guard = await guardProjectCanvasDelete(projectId);
  if (guard instanceof NextResponse) return guard;

  const canvas = await prisma.projectCanvas.findUnique({
    where: { id: canvasId },
    select: { isDefault: true, projectId: true, name: true },
  });

  if (!canvas || canvas.projectId !== projectId) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }
  // El Handoff es isDefault:false → el check de abajo no lo frena; el CSE no lo borra.
  const denied = await denyHandoffCanvasEditForCse(canvas.name);
  if (denied) return denied;
  if (canvas.isDefault) {
    return NextResponse.json({ error: "cannot delete default canvas" }, { status: 400 });
  }

  // Move cards off-canvas before deleting
  await prisma.clientContextCard.updateMany({
    where: { canvasId },
    data: { canvasId: null, canvasSection: null, canvasOrder: null },
  });

  await prisma.projectCanvas.delete({ where: { id: canvasId } });

  return NextResponse.json({ ok: true });
}
