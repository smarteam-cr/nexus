/**
 * /api/cobranza/cuentas/[cuentaId]/papelera — los proyectos de cobro de la cuenta que están en la papelera.
 *   GET → la lista, del más nuevo al más viejo, con quién, cuándo y por qué.
 * ⛔ Solo SUPER_ADMIN.
 */
import { NextResponse } from "next/server";
import { guardSupervisionFinanzas } from "@/lib/auth/api-guards";
import { listarPapelera } from "@/lib/cobranza/papelera-server";

type Params = { params: Promise<{ cuentaId: string }> };

export async function GET(_req: Request, { params }: Params) {
  const guard = await guardSupervisionFinanzas();
  if (guard instanceof NextResponse) return guard;
  const { cuentaId } = await params;
  return NextResponse.json({ items: await listarPapelera(cuentaId) });
}
