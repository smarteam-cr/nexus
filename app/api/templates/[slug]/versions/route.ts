/**
 * POST /api/templates/[slug]/versions — sube una versión nueva de una plantilla HTML (la que usan todos desde ese momento).
 * Pide `plantillas.edit` (CSL y SUPER_ADMIN por defecto). Lo que no pasa la revisión de lo mínimo seguro, o no trae
 * secciones marcadas, vuelve con 422 y cada problema en palabras (lib/plantillas/plantillas-server.ts).
 */
import { NextRequest, NextResponse } from "next/server";
import { guardPermission } from "@/lib/auth/api-guards";
import { VersionNueva, slugDePlantilla } from "@/lib/plantillas/schema";
import { plantillaConVersiones, subirVersionDePlantilla, VersionRechazada } from "@/lib/plantillas/plantillas-server";

type Params = Promise<{ slug: string }>;

export async function POST(req: NextRequest, { params }: { params: Params }) {
  const guard = await guardPermission("plantillas", "edit");
  if (guard instanceof NextResponse) return guard;
  const slug = slugDePlantilla.safeParse((await params).slug);
  if (!slug.success) return NextResponse.json({ error: "No existe." }, { status: 404 });
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Cuerpo inválido." }, { status: 400 });
  }
  const parsed = VersionNueva.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Datos inválidos." }, { status: 400 });
  // Solo versiones de una plantilla que existe: crear una plantilla nueva es de la semilla, no de esta ruta.
  if (!(await plantillaConVersiones(slug.data))) return NextResponse.json({ error: "No existe." }, { status: 404 });
  try {
    const r = await subirVersionDePlantilla({
      slug: slug.data,
      html: parsed.data.html,
      instrucciones: parsed.data.instrucciones,
      nota: parsed.data.nota ?? null,
      porEmail: guard.teamMember.email,
    });
    return NextResponse.json({ numero: r.numero });
  } catch (e) {
    if (e instanceof VersionRechazada) return NextResponse.json({ error: "La versión no entra.", problemas: e.problemas }, { status: 422 });
    throw e;
  }
}
