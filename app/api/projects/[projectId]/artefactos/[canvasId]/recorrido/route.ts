/**
 * POST /api/projects/[projectId]/artefactos/[canvasId]/recorrido — LAS EXPLICACIONES DE «RECORRER EL DISEÑO» (Elías, 4 dic):
 * en 2 a 4 frases por sección, qué significa para este cliente, por qué importa y qué conviene revisar o preguntar
 * (lib/artefactos/recorrido-server.ts). La pantalla lo pide al abrir el recorrido y, mientras tanto, muestra el respaldo
 * sin IA. Es POST y no GET porque puede gastar IA (lo que no cambió sale de la caché, sin gastar).
 *
 * Pide el acceso al proyecto y la celda de leer con IA un documento (`asistente.read`, la del chat sobre un documento: el
 * registro no tiene una celda de lectura por tipo, y la de generar dejaría sin explicación a quien solo lo revisa). Sin la
 * celda, 403: la pantalla se queda con el respaldo. La copia se busca por proyecto Y por id (anti-IDOR): la de otro proyecto,
 * o la de un tipo que no se recorre, responde 404. El cuerpo trae, opcional, `huellas`: la huella de cada sección como la ve la
 * pantalla (`seccionDeLaFila` + `huellaDeLaSeccion`); la que no coincide con la base no se explica (`desfasadas`).
 */
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { guardAccessToProject, guardPermission } from "@/lib/auth/api-guards";
import { cuerpoInvalido } from "@/lib/api/cuerpo-invalido";
import { triggeredByEmail } from "@/lib/agents/triggered-by";
import { explicacionesDelRecorrido } from "@/lib/artefactos/recorrido-server";

type Params = Promise<{ projectId: string; canvasId: string }>;

const parametros = z.strictObject({ projectId: z.string().min(1).max(64), canvasId: z.string().min(1).max(64) });
const cuerpo = z.strictObject({
  huellas: z
    .record(z.string().min(1).max(200), z.string().min(1).max(64))
    .refine((h) => Object.keys(h).length <= 200, "Demasiadas secciones.")
    .optional(),
});

export async function POST(req: NextRequest, { params }: { params: Params }) {
  const ids = parametros.safeParse(await params);
  if (!ids.success) return cuerpoInvalido(ids.error);
  const { projectId, canvasId } = ids.data;
  const guard = await guardAccessToProject(projectId);
  if (guard instanceof NextResponse) return guard;
  const permiso = await guardPermission("asistente", "read");
  if (permiso instanceof NextResponse) return permiso;
  const texto = await req.text().catch(() => "");
  let crudo: unknown = {};
  try {
    crudo = texto.trim() ? JSON.parse(texto) : {};
  } catch {
    crudo = null;
  }
  const parsed = cuerpo.safeParse(crudo);
  if (!parsed.success) return cuerpoInvalido(parsed.error);

  const r = await explicacionesDelRecorrido({ projectId, canvasId, clientId: guard.clientId, email: await triggeredByEmail(), huellas: parsed.data.huellas });
  if (!r) return NextResponse.json({ error: "Ese documento no es de este proyecto." }, { status: 404 });
  return NextResponse.json(r);
}
