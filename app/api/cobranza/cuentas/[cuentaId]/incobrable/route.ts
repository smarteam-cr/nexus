/**
 * /api/cobranza/cuentas/[cuentaId]/incobrable — marcar o desmarcar la cuenta como incobrable (2026-12-15).
 *   PUT { incobrable: true, motivo } → la marca: sale de lo por cobrar y de lo comprometido, y se ve aparte en el punto
 *                                      de equilibrio.
 *   PUT { incobrable: false }        → la deshace: la cuenta vuelve a cobrarse como antes.
 *
 * Escribir: guardCobranzaEditor (el mismo permiso que pide el conector de Claude para hacerlo), que firma la marca y la
 * línea de la bitácora. La regla vive en lib/cobranza/incobrable-server.ts, compartida con el conector.
 */
import { NextRequest, NextResponse } from "next/server";
import { guardCobranzaEditor } from "@/lib/auth/api-guards";
import { CobranzaError } from "@/lib/cobranza/mutations";
import { incobrableSchema, marcarIncobrable } from "@/lib/cobranza/incobrable-server";
import { leerCuerpo } from "@/lib/finanzas/rutas";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ cuentaId: string }> };

export async function PUT(req: NextRequest, { params }: Params) {
  const guard = await guardCobranzaEditor();
  if (guard instanceof NextResponse) return guard;
  const { cuentaId } = await params;
  const data = await leerCuerpo(req, incobrableSchema);
  if (data instanceof NextResponse) return data;
  try {
    return NextResponse.json(await marcarIncobrable(cuentaId, data, guard.user.email));
  } catch (e) {
    if (e instanceof CobranzaError) return NextResponse.json({ error: e.message }, { status: e.status });
    throw e;
  }
}
