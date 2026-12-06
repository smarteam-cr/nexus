/**
 * GET /api/templates/[slug]/versions/[numero] — el HTML de una versión de una plantilla, para DESCARGARLO (todo interno).
 * Nunca se sirve como página de Nexus: va como archivo adjunto en texto plano, así un script del HTML no corre con el
 * origen de Nexus (DECISIONS «Plantillas HTML del conector»: el HTML se ve solo dentro del marco aislado).
 */
import { NextResponse } from "next/server";
import { guardInternalUser } from "@/lib/auth/api-guards";
import { prisma } from "@/lib/db/prisma";
import { slugDePlantilla } from "@/lib/plantillas/schema";

type Params = Promise<{ slug: string; numero: string }>;

export async function GET(_req: Request, { params }: { params: Params }) {
  const guard = await guardInternalUser();
  if (guard instanceof NextResponse) return guard;
  const p = await params;
  const slug = slugDePlantilla.safeParse(p.slug);
  const numero = Number(p.numero);
  if (!slug.success || !Number.isInteger(numero) || numero < 1) return NextResponse.json({ error: "No existe." }, { status: 404 });
  const v = await prisma.versionDePlantilla.findFirst({ where: { numero, plantilla: { slug: slug.data } }, select: { html: true } });
  if (!v) return NextResponse.json({ error: "No existe." }, { status: 404 });
  return new NextResponse(v.html, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Content-Disposition": `attachment; filename="${slug.data}-v${numero}.html"`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
}
