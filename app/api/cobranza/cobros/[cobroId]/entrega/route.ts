/**
 * /api/cobranza/cobros/[cobroId]/entrega — pago contra entrega (lib/cobranza/entrega.ts).
 *   POST { entregadoEn?: "YYYY-MM-DD" | null, contraEntrega?: boolean }
 * Marca el cobro como contra entrega, confirma el día de la entrega o la deshace. Deja bitácora.
 */
import { NextRequest, NextResponse } from "next/server";
import { guardCobranzaEditor } from "@/lib/auth/api-guards";
import { CobranzaError } from "@/lib/cobranza/mutations";
import { cambiarEntrega } from "@/lib/cobranza/entrega";
import { entregaCobroSchema } from "@/lib/cobranza/schema";
import { crDateParts } from "@/lib/jobs/time";

type Params = { params: Promise<{ cobroId: string }> };

export async function POST(req: NextRequest, { params }: Params) {
  const guard = await guardCobranzaEditor();
  if (guard instanceof NextResponse) return guard;
  const { cobroId } = await params;

  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return NextResponse.json({ error: "JSON inválido" }, { status: 400 });
  }
  const parsed = entregaCobroSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Input inválido" }, { status: 400 });
  }

  try {
    const r = await cambiarEntrega(cobroId, parsed.data, guard.user.email, crDateParts(new Date()).dateKey);
    return NextResponse.json({ ok: true, ...r });
  } catch (e) {
    if (e instanceof CobranzaError) return NextResponse.json({ error: e.message }, { status: e.status });
    throw e;
  }
}
