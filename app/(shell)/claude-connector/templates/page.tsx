/**
 * /claude-connector/templates — «Conector de Claude › Plantillas»: las plantillas HTML que Nexus le entrega al Claude de
 * cada persona por el conector (piloto del 5 dic; DECISIONS «Plantillas HTML del conector»), cada una con una
 * previsualización de su versión vigente. Era /templates (que ahora redirige aquí). Verlas es de todo interno; subir una
 * versión nueva pide `plantillas.edit` (en la página de cada una). Sin el SQL, avisa qué falta y no consulta nada.
 *
 * La previsualización es el MISMO marco aislado de la página de la plantilla (lib/plantillas/aislado.ts: la CSP y los
 * scripts de la plantilla por su huella, como allá), achicado y sin poder tocarlo.
 */
import Link from "next/link";
import { redirect } from "next/navigation";
import { Alert, EmptyState } from "@/components/ui";
import { requireInternalUser } from "@/lib/auth/supabase";
import { can } from "@/lib/auth/permissions/engine";
import { SHELL_DEFAULT } from "@/lib/ui/page-shell";
import { SQL_DE_LAS_PLANTILLAS, htmlDeLasVigentes, listarPlantillasHtml } from "@/lib/plantillas/plantillas-server";
import { fechaCorta } from "@/lib/plantillas/fechas";
import { htmlParaElMarco } from "@/lib/plantillas/aislado";
import { tituloDelAtajo } from "@/lib/conector-claude/atajos";
import { veLaPestanaDeFinanzas } from "@/lib/conector-claude/finanzas-pestana-server";
import { MiniaturaAislada } from "@/components/plantillas/MarcoAislado";
import CabeceraDelConector, { PESTANAS_DEL_CONECTOR } from "@/components/conector-claude/CabeceraDelConector";

export const dynamic = "force-dynamic";

const QUE_SON =
  "Las plantillas que tu Claude trae de Nexus para armar un documento: la llena con el contexto de la cuenta, la ajustas con libertad y la subes al proyecto. Nexus compara lo subido con la plantilla para mejorarla.";

export default async function PlantillasDelConectorPage() {
  const ctx = await requireInternalUser().catch(() => null);
  if (!ctx) redirect("/para-ti");
  // El HTML vigente de todas, en una sola lectura, para las previsualizaciones (cada una pesa lo que pesa la plantilla,
  // hasta 2 MB: con muchas plantillas grandes, aquí se mide primero).
  const [plantillas, htmls, puedeUsar, puedeEditar, conFinanzas] = await Promise.all([
    listarPlantillasHtml(),
    htmlDeLasVigentes(),
    can(ctx.teamMember, "conectorClaude", "usar"),
    can(ctx.teamMember, "plantillas", "edit"),
    veLaPestanaDeFinanzas(ctx.teamMember),
  ]);

  return (
    <div className={SHELL_DEFAULT}>
      <div className="space-y-6">
        <CabeceraDelConector conConexiones={puedeUsar} conFinanzas={conFinanzas} />
        <p className="max-w-3xl text-sm text-fg-secondary">
          {QUE_SON}
          {puedeEditar ? " Para subir una versión nueva, entra a la plantilla." : ""}
        </p>
        {plantillas === null ? (
          <Alert variant="warning" title="Las plantillas todavía no están disponibles">
            Falta aplicar <code className="font-mono text-xs">{SQL_DE_LAS_PLANTILLAS}</code> en la base.
          </Alert>
        ) : plantillas.length === 0 ? (
          <EmptyState title="Todavía no hay plantillas" description="La primera se siembra con scripts/sembrar-plantillas-html.ts." />
        ) : (
          <ul className="space-y-3">
            {plantillas.map((p) => {
              const html = p.vigente ? htmls?.get(p.id) : undefined;
              const marco = html ? htmlParaElMarco(html, { todosSusScripts: true }) : null;
              return (
                <li key={p.id}>
                  <Link
                    href={`${PESTANAS_DEL_CONECTOR.plantillas.href}/${p.slug}`}
                    className="flex flex-col gap-4 rounded-lg border border-line bg-surface p-4 transition-colors hover:bg-surface-hover sm:flex-row"
                  >
                    {marco ? (
                      <MiniaturaAislada srcDoc={marco.srcDoc} titulo={`Previsualización de ${p.nombre}`} />
                    ) : (
                      <div className="flex h-[240px] w-[384px] max-w-full shrink-0 items-center justify-center rounded-md border border-dashed border-line bg-surface-muted text-xs text-fg-muted">
                        Sin versiones todavía
                      </div>
                    )}
                    <div className="min-w-0 flex-1 space-y-2">
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <span className="text-sm font-semibold text-fg">{p.nombre}</span>
                        <span className="text-xs text-fg-muted">
                          {p.vigente ? `Versión ${p.vigente.numero} · ${fechaCorta(p.vigente.en)}` : "Sin versiones"}
                        </span>
                      </div>
                      <p className="text-sm text-fg-secondary">{p.paraQue}</p>
                      {/* El atajo existe solo para las que tienen versión (lib/conector-claude/atajos-server.ts). */}
                      {p.vigente && (
                        <p className="text-xs text-fg-muted">
                          En Claude: el atajo «{tituloDelAtajo(p.nombre)}», o pídele que arme «{p.nombre}» para una cuenta.
                        </p>
                      )}
                      <span className="inline-block text-xs font-medium text-brand">
                        {puedeEditar ? "Ver la plantilla y subir una versión →" : "Ver la plantilla →"}
                      </span>
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
