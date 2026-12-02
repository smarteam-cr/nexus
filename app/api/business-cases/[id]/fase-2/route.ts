/**
 * GET /api/business-cases/[id]/fase-2 — los casos del catálogo con su precio mínimo en dólares, para elegir los de
 * «Fase 2: siguiente etapa recomendada» en el editor (lib/business-cases/fase-2.ts). Solo lectura, sin IA. La moneda
 * y el tipo de cambio los pone el editor con los de la Inversión del mismo documento.
 *
 * Gateado con guardSalesAccess, como el resto de la propuesta.
 */
import { NextRequest, NextResponse } from "next/server";
import { guardSalesAccess } from "@/lib/auth/api-guards";
import { catalogoParaLaFase2 } from "@/lib/business-cases/fase-2-server";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const guard = await guardSalesAccess();
  if (guard instanceof NextResponse) return guard;
  const r = await catalogoParaLaFase2(id);
  if (!r) return NextResponse.json({ error: "Esa propuesta no existe" }, { status: 404 });
  return NextResponse.json(r);
}
