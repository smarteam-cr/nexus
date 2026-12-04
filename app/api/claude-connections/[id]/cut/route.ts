/**
 * POST /api/claude-connections/[id]/cut — «Cortar» una conexión del Claude de una persona con Nexus (fase 1 del conector,
 * docs/plan-conector-claude.md › 2.2). Desde la próxima llamada, Claude recibe 401.
 *
 * ⛔ Pide la celda del conector (`conectorClaude.usar`). Cada persona corta las suyas; quien gestiona el equipo
 * (`equipo.manage`, y SUPER_ADMIN) corta cualquiera. Con «Ver como», el middleware ya cortó la escritura.
 */
import { NextResponse } from "next/server";
import { guardPermission } from "@/lib/auth/api-guards";
import { can } from "@/lib/auth/permissions/engine";
import { cortarConexion } from "@/lib/conector-claude/conexiones-server";

export const runtime = "nodejs";

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const guard = await guardPermission("conectorClaude", "usar");
  if (guard instanceof NextResponse) return guard;
  const { id } = await params;
  if (!/^[a-z0-9]{10,40}$/i.test(id)) return NextResponse.json({ error: "No existe esa conexión." }, { status: 404 });
  const veTodas = await can(guard.teamMember, "equipo", "manage");
  const cortada = await cortarConexion({ conexionId: id, quien: { appUserId: guard.user.id, email: guard.user.email }, veTodas });
  if (!cortada) return NextResponse.json({ error: "No existe esa conexión, o ya estaba cortada." }, { status: 404 });
  return NextResponse.json({ ok: true });
}
