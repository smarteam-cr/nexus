/**
 * /claude-connector/connections — «Conector de Claude › Mis conexiones»: quién conectó su Claude a Nexus, cuándo lo usó
 * por última vez, qué leyó, y «Cortar». Era /integrations/claude-connections (fase 1 del conector,
 * docs/plan-conector-claude.md › 2.2), que ahora redirige aquí; los datos salen de
 * lib/conector-claude/pantalla-de-conexiones-server.ts.
 *
 * ⛔ Pide la celda del conector (`conectorClaude.usar`): sin ella, a «Cómo funciona» (que dice cómo pedirla). Cada
 * persona ve sus conexiones y sus lecturas; quien gestiona el equipo (`equipo.manage`, y SUPER_ADMIN) ve las de todos.
 */
import { redirect } from "next/navigation";
import { requireInternalUser } from "@/lib/auth/supabase";
import { can } from "@/lib/auth/permissions/engine";
import { Alert } from "@/components/ui";
import { SHELL_DEFAULT } from "@/lib/ui/page-shell";
import { datosDeLasConexiones, SQL_DEL_CONECTOR } from "@/lib/conector-claude/pantalla-de-conexiones-server";
import { direccionesDeLaPantalla } from "@/lib/conector-claude/direcciones-server";
import { veLaPestanaDeFinanzas } from "@/lib/conector-claude/finanzas-pestana-server";
import ConexionesConClaude from "@/components/conector-claude/ConexionesConClaude";
import CabeceraDelConector, { PESTANAS_DEL_CONECTOR } from "@/components/conector-claude/CabeceraDelConector";

export const dynamic = "force-dynamic";

export default async function MisConexionesPage() {
  const ctx = await requireInternalUser().catch(() => null);
  if (!ctx) redirect("/");
  if (!(await can(ctx.teamMember, "conectorClaude", "usar"))) redirect(PESTANAS_DEL_CONECTOR.comoFunciona.href);
  const [veTodas, conFinanzas] = await Promise.all([can(ctx.teamMember, "equipo", "manage"), veLaPestanaDeFinanzas(ctx.teamMember)]);
  const d = await datosDeLasConexiones(ctx.user.id, veTodas);
  const { recurso } = await direccionesDeLaPantalla();

  return (
    <div className={SHELL_DEFAULT}>
      <div className="space-y-6">
        <CabeceraDelConector conConexiones conFinanzas={conFinanzas} />
        <p className="max-w-3xl text-sm text-fg-secondary">
          {veTodas
            ? "Quién conectó su Claude a Nexus y qué hizo. Claude lee solo lo que cada persona ve en Nexus, una cuenta por vez, y guarda solo con su aprobación."
            : "Tus conexiones de Claude con Nexus y lo que hizo. Claude lee solo lo que tú ves en Nexus, una cuenta por vez, y guarda solo con tu aprobación."}
        </p>
        <div className="space-y-1 rounded-lg border border-line bg-surface-muted px-4 py-3">
          <p className="text-xs text-fg-muted">La dirección del conector (cómo se agrega en Claude, en «Cómo funciona»):</p>
          <p className="font-mono text-sm text-fg">{recurso}</p>
        </div>
        {d ? (
          <ConexionesConClaude conexiones={d.conexiones} lecturas={d.lecturas} conPersona={veTodas} />
        ) : (
          <Alert variant="warning" title="Falta el SQL del conector">
            Esta base todavía no tiene las tablas del conector ({SQL_DEL_CONECTOR}). Hasta que se apliquen, Claude no puede conectarse.
          </Alert>
        )}
      </div>
    </div>
  );
}
