/**
 * /integrations/claude-connections — «Conexiones con Claude»: quién conectó su Claude a Nexus, cuándo lo usó por última
 * vez, qué leyó, y «Cortar» (fase 1 del conector, docs/plan-conector-claude.md › 2.2).
 *
 * ⛔ Pide la celda del conector (`conectorClaude.usar`): sin ella, a Integraciones. Cada persona ve sus conexiones y sus
 * lecturas; quien gestiona el equipo (`equipo.manage`, y SUPER_ADMIN) ve las de todos. De una lectura se muestra el
 * nombre de la cuenta solo si Claude la LEYÓ (resultado «ok»): una frenada por el tope o por «ocupado» se anota antes
 * de mirar el acceso, y una que respondió «No existe» puede ser de otra persona.
 */
import { redirect } from "next/navigation";
import { requireInternalUser } from "@/lib/auth/supabase";
import { can } from "@/lib/auth/permissions/engine";
import { prisma } from "@/lib/db/prisma";
import { esquemaDesactualizado, modeloDisponible } from "@/lib/db/esquema";
import { Alert, PageHeader } from "@/components/ui";
import { SHELL_DEFAULT } from "@/lib/ui/page-shell";
import { conexionesVisibles } from "@/lib/conector-claude/conexiones-server";
import { direccionesDeLaPantalla } from "@/lib/conector-claude/direcciones-server";
import ConexionesConClaude, { type ConexionParaLaTabla, type LecturaParaLaTabla } from "@/components/conector-claude/ConexionesConClaude";

export const dynamic = "force-dynamic";

const ULTIMAS_LECTURAS = 50;

async function datos(appUserId: string, veTodas: boolean): Promise<{ conexiones: ConexionParaLaTabla[]; lecturas: LecturaParaLaTabla[] } | null> {
  if (!modeloDisponible(prisma.conexionDeClaude) || !modeloDisponible(prisma.llamadaDelConector)) return null;
  try {
    const [conexiones, filas] = await Promise.all([
      conexionesVisibles({ appUserId, veTodas }),
      prisma.llamadaDelConector.findMany({
        where: veTodas ? {} : { appUserId },
        orderBy: { createdAt: "desc" },
        take: ULTIMAS_LECTURAS,
        select: { id: true, herramienta: true, cuentaPedida: true, resultado: true, caracteres: true, ms: true, createdAt: true, appUser: { select: { email: true, teamMember: { select: { name: true } } } } },
      }),
    ]);
    const leyo = (f: { cuentaPedida: string | null; resultado: string }) => !!f.cuentaPedida && f.resultado === "ok";
    const leidas = [...new Set(filas.filter(leyo).map((f) => f.cuentaPedida as string))];
    const nombres = new Map((leidas.length ? await prisma.client.findMany({ where: { id: { in: leidas } }, select: { id: true, name: true } }) : []).map((c) => [c.id, c.name]));
    return {
      conexiones: conexiones.map((c) => ({ ...c, creada: c.creada.toISOString(), ultimoUso: c.ultimoUso?.toISOString() ?? null, cortada: c.cortada?.toISOString() ?? null })),
      lecturas: filas.map((f) => ({
        id: f.id,
        persona: f.appUser.teamMember?.name ?? f.appUser.email,
        herramienta: f.herramienta,
        cuenta: leyo(f) ? (nombres.get(f.cuentaPedida as string) ?? null) : null,
        resultado: f.resultado,
        caracteres: f.caracteres,
        ms: f.ms,
        cuando: f.createdAt.toISOString(),
      })),
    };
  } catch (e) {
    if (esquemaDesactualizado(e)) return null;
    throw e;
  }
}

export default async function ConexionesConClaudePage() {
  const ctx = await requireInternalUser().catch(() => null);
  if (!ctx) redirect("/");
  if (!(await can(ctx.teamMember, "conectorClaude", "usar"))) redirect("/integrations");
  const veTodas = await can(ctx.teamMember, "equipo", "manage");
  const d = await datos(ctx.user.id, veTodas);
  const { recurso } = await direccionesDeLaPantalla();

  return (
    <div className={`flex-1 overflow-y-auto ${SHELL_DEFAULT}`}>
      <div className="space-y-6">
        <PageHeader
          title="Conexiones con Claude"
          description={
            veTodas
              ? "Quién conectó su Claude a Nexus y qué hizo. Claude lee solo lo que cada persona ve en Nexus, una cuenta por vez, y guarda solo con su aprobación."
              : "Tus conexiones de Claude con Nexus y lo que hizo. Claude lee solo lo que tú ves en Nexus, una cuenta por vez, y guarda solo con tu aprobación."
          }
          backHref="/integrations"
          backLabel="Integraciones"
        />
        <div className="space-y-1 rounded-lg border border-line bg-surface-muted px-4 py-3">
          <p className="text-xs text-fg-muted">La dirección para agregar Nexus en Claude (Configuración › Conectores › Agregar un conector personalizado):</p>
          <p className="font-mono text-sm text-fg">{recurso}</p>
        </div>
        {d ? (
          <ConexionesConClaude conexiones={d.conexiones} lecturas={d.lecturas} conPersona={veTodas} />
        ) : (
          <Alert variant="warning" title="Falta el SQL del conector">
            Esta base todavía no tiene las tablas del conector (scripts/sql/2026-12-03-conector-de-claude.sql). Hasta que se apliquen, Claude no puede
            conectarse.
          </Alert>
        )}
      </div>
    </div>
  );
}
