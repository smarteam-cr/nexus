/**
 * /api/cobranza/papelera/[papeleraId]/restaurar — devolver un proyecto de cobro de la papelera, con los mismos ids.
 *   POST → lo recrea con su plan y sus cobros y deja la línea en la bitácora.
 * ⛔ Solo SUPER_ADMIN.
 */
import { NextResponse } from "next/server";
import { guardSupervisionFinanzas } from "@/lib/auth/api-guards";
import { CobranzaError } from "@/lib/cobranza/mutations";
import { restaurarDeLaPapelera } from "@/lib/cobranza/papelera-server";

type Params = { params: Promise<{ papeleraId: string }> };

export async function POST(_req: Request, { params }: Params) {
  const guard = await guardSupervisionFinanzas();
  if (guard instanceof NextResponse) return guard;
  const { papeleraId } = await params;
  try {
    return NextResponse.json({ ok: true, ...(await restaurarDeLaPapelera(papeleraId, guard.user.email)) });
  } catch (e) {
    if (e instanceof CobranzaError) return NextResponse.json({ error: e.message }, { status: e.status });
    throw e;
  }
}
