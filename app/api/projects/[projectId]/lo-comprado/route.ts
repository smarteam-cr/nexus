/**
 * /api/projects/[projectId]/lo-comprado — lo que el cliente compró según la reunión de handoff Sales→Service, y en qué no
 * coincide el handoff escrito (2026-12-03, caso Cúprica; lib/handoff/lo-comprado.ts).
 *
 *   GET  → { loComprado, alDia, avisar, limita }  Lo guardado. NO llama a la IA: abrir un documento no paga nada.
 *   POST { documento } → lo mismo, leyendo de nuevo si no está al día (una llamada corta a Haiku, que se guarda).
 *
 * Lo pinta el aviso de arriba del diagnóstico, la Planificación y el cronograma: lee con GET y, si lo guardado no está
 * al día, pide POST. POST pide la celda `generate` del documento que se mira (quien no puede generarlo no gasta IA con
 * solo mirarlo) y, como toda escritura, el middleware la corta en «Ver como»: nunca queda una corrida a nombre de otro.
 */
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { guardAccessToProject, guardPermission } from "@/lib/auth/api-guards";
import { triggeredByEmail } from "@/lib/agents/triggered-by";
import { loCompradoDelProyecto, loCompradoGuardado } from "@/lib/handoff/lo-comprado-server";
import { hayQueAvisar, limitaALosGeneradores, type LoComprado } from "@/lib/handoff/lo-comprado";

type Params = { params: Promise<{ projectId: string }> };

const Pedido = z.object({ documento: z.enum(["diagnosis", "planning", "timeline"]) });
const SECCION = { diagnosis: "diagnostico", planning: "planificacion", timeline: "cronograma" } as const;

const respuesta = (loComprado: LoComprado | null, alDia: boolean) =>
  NextResponse.json({ loComprado, alDia, avisar: hayQueAvisar(loComprado), limita: limitaALosGeneradores(loComprado) });

export async function GET(_req: NextRequest, { params }: Params) {
  const { projectId } = await params;
  if (!z.string().cuid().safeParse(projectId).success) return NextResponse.json({ error: "Proyecto inválido" }, { status: 400 });
  const guard = await guardAccessToProject(projectId);
  if (guard instanceof NextResponse) return guard;
  const { loComprado, alDia } = await loCompradoGuardado(projectId);
  return respuesta(loComprado, alDia);
}

export async function POST(req: NextRequest, { params }: Params) {
  const { projectId } = await params;
  if (!z.string().cuid().safeParse(projectId).success) return NextResponse.json({ error: "Proyecto inválido" }, { status: 400 });
  const body = Pedido.safeParse(await req.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "Falta el documento" }, { status: 400 });
  const guard = await guardAccessToProject(projectId);
  if (guard instanceof NextResponse) return guard;
  const permiso = await guardPermission(SECCION[body.data.documento], "generate");
  if (permiso instanceof NextResponse) return permiso;
  const loComprado = await loCompradoDelProyecto(projectId, { triggeredByEmail: await triggeredByEmail().catch(() => null) });
  // Si la IA falló, puede volver la lectura buena anterior (para los generadores): al día solo si es la de ahora.
  const { alDia } = await loCompradoGuardado(projectId);
  return respuesta(loComprado, alDia && loComprado !== null);
}
