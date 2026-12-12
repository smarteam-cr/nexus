/**
 * /api/cobranza/servicios/[servicioId]/papelera — mandar un proyecto de cobro a la papelera (lib/cobranza/papelera.ts).
 *   POST { motivo } → el servicio, su plan y sus cobros salen de todo cálculo; la foto queda para restaurarlo.
 * ⛔ Solo SUPER_ADMIN (decisión de la revisión de Finanzas del 2026-12-11).
 */
import { NextRequest, NextResponse } from "next/server";
import { guardSupervisionFinanzas } from "@/lib/auth/api-guards";
import { CobranzaError } from "@/lib/cobranza/mutations";
import { mandarALaPapelera } from "@/lib/cobranza/papelera-server";
import { papeleraPostSchema } from "@/lib/cobranza/schema";

type Params = { params: Promise<{ servicioId: string }> };

export async function POST(req: NextRequest, { params }: Params) {
  const guard = await guardSupervisionFinanzas();
  if (guard instanceof NextResponse) return guard;
  const { servicioId } = await params;
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return NextResponse.json({ error: "JSON inválido" }, { status: 400 });
  }
  const parsed = papeleraPostSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Input inválido" }, { status: 400 });
  }
  try {
    return NextResponse.json({ ok: true, ...(await mandarALaPapelera(servicioId, parsed.data.motivo, guard.user.email)) });
  } catch (e) {
    if (e instanceof CobranzaError) return NextResponse.json({ error: e.message }, { status: e.status });
    throw e;
  }
}
