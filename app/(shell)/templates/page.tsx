/**
 * /templates — LAS PLANTILLAS HTML que Nexus le entrega al Claude de cada persona por el conector (piloto del 5 dic;
 * DECISIONS «Plantillas HTML del conector»). Verlas es de todo interno; subir una versión nueva pide `plantillas.edit`
 * (en la página de cada una). Sin el SQL, avisa qué falta y no consulta nada.
 */
import Link from "next/link";
import { redirect } from "next/navigation";
import { Alert, EmptyState, PageHeader } from "@/components/ui";
import { requireInternalUser } from "@/lib/auth/supabase";
import { SHELL_DEFAULT } from "@/lib/ui/page-shell";
import { SQL_DE_LAS_PLANTILLAS, listarPlantillasHtml } from "@/lib/plantillas/plantillas-server";
import { fechaCorta } from "@/lib/plantillas/fechas";

export const dynamic = "force-dynamic";

const DESCRIPCION =
  "Las plantillas que tu Claude trae de Nexus para armar un documento: la llena con el contexto de la cuenta, la ajustas con libertad y la subes al proyecto. Nexus compara lo subido con la plantilla para mejorarla.";

export default async function PlantillasPage() {
  const ctx = await requireInternalUser().catch(() => null);
  if (!ctx) redirect("/para-ti");
  const plantillas = await listarPlantillasHtml();

  return (
    <div className={SHELL_DEFAULT}>
      <PageHeader title="Plantillas" description={DESCRIPCION} />
      {plantillas === null ? (
        <Alert variant="warning" title="Las plantillas todavía no están disponibles">
          Falta aplicar <code className="font-mono text-xs">{SQL_DE_LAS_PLANTILLAS}</code> en la base.
        </Alert>
      ) : plantillas.length === 0 ? (
        <EmptyState title="Todavía no hay plantillas" description="La primera se siembra con scripts/sembrar-plantillas-html.ts." />
      ) : (
        <ul className="space-y-2">
          {plantillas.map((p) => (
            <li key={p.id}>
              <Link
                href={`/templates/${p.slug}`}
                className="block rounded-lg border border-line bg-surface px-4 py-3 transition-colors hover:bg-surface-hover"
              >
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="text-sm font-semibold text-fg">{p.nombre}</span>
                  <span className="text-xs text-fg-muted">
                    {p.vigente ? `Versión ${p.vigente.numero} · ${fechaCorta(p.vigente.en)}` : "Sin versiones"}
                  </span>
                </div>
                <p className="mt-1 text-sm text-fg-secondary">{p.paraQue}</p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
