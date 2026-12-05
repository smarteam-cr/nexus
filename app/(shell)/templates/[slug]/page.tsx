/**
 * /templates/[slug] — UNA plantilla HTML: cómo se ve la versión vigente (en el marco aislado, como cualquier HTML subido),
 * las instrucciones que se le dan al Claude que la llena, sus secciones y datos obligatorios, y la historia de versiones.
 * Subir una versión nueva pide `plantillas.edit`. DECISIONS «Plantillas HTML del conector».
 */
import { notFound, redirect } from "next/navigation";
import { Alert, PageHeader } from "@/components/ui";
import { requireInternalUser } from "@/lib/auth/supabase";
import { can } from "@/lib/auth/permissions/engine";
import { SHELL_DEFAULT } from "@/lib/ui/page-shell";
import { SQL_DE_LAS_PLANTILLAS, plantillaConVersiones, versionVigente } from "@/lib/plantillas/plantillas-server";
import { slugDePlantilla } from "@/lib/plantillas/schema";
import { fechaCorta } from "@/lib/plantillas/fechas";
import { htmlParaElMarco, scriptsDelHtml } from "@/lib/plantillas/aislado";
import MarcoAislado from "@/components/plantillas/MarcoAislado";
import SubirVersionDePlantilla from "@/components/plantillas/SubirVersionDePlantilla";

export const dynamic = "force-dynamic";

export default async function PlantillaPage({ params }: { params: Promise<{ slug: string }> }) {
  const ctx = await requireInternalUser().catch(() => null);
  if (!ctx) redirect("/para-ti");
  const { slug } = await params;
  if (!slugDePlantilla.safeParse(slug).success) notFound();

  const [plantilla, vigente, puedeEditar] = await Promise.all([
    plantillaConVersiones(slug),
    versionVigente(slug),
    can(ctx.teamMember, "plantillas", "edit"),
  ]);
  if (plantilla === null && vigente === null) {
    // Sin el SQL las dos dan null; sin la plantilla, también. Se distingue por la lista.
    return (
      <div className={SHELL_DEFAULT}>
        <PageHeader title="Plantilla" backHref="/templates" backLabel="Plantillas" />
        <Alert variant="warning" title="Esta plantilla no está disponible">
          No existe, o falta aplicar <code className="font-mono text-xs">{SQL_DE_LAS_PLANTILLAS}</code> en la base.
        </Alert>
      </div>
    );
  }
  if (!plantilla) notFound();

  const secciones = vigente?.estructura.secciones.filter((s) => s.clave) ?? [];
  const obligatorios = vigente?.estructura.obligatorios ?? [];
  // Sus scripts corren en cada documento que parta de ella (por su huella, lib/plantillas/aislado.ts): se muestran para revisarlos.
  const scripts = vigente ? scriptsDelHtml(vigente.version.html) : [];
  const marco = vigente ? htmlParaElMarco(vigente.version.html, { todosSusScripts: true }) : null;

  return (
    <div className={SHELL_DEFAULT}>
      <PageHeader
        title={plantilla.nombre}
        description={plantilla.paraQue}
        backHref="/templates"
        backLabel="Plantillas"
        action={
          puedeEditar && plantilla.activa ? <SubirVersionDePlantilla slug={plantilla.slug} instruccionesVigentes={vigente?.version.instrucciones ?? ""} /> : undefined
        }
      />
      <div className="space-y-6">
        {!plantilla.activa ? (
          <Alert variant="info" title="Esta plantilla está retirada">
            Ni esta lista ni el conector la ofrecen, y no recibe versiones nuevas. Sus versiones quedan para los documentos que partieron de ella.
          </Alert>
        ) : vigente && marco ? (
          <section className="space-y-4">
            <h2 className="text-sm font-semibold text-fg">
              Versión {vigente.version.numero} · la que usan todos desde el {fechaCorta(vigente.version.en)}
            </h2>
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-2 rounded-lg border border-line bg-surface p-4">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-fg-muted">Secciones que se comparan</h3>
                <ul className="space-y-1 text-sm text-fg-secondary">
                  {secciones.map((s) => (
                    <li key={s.clave}>
                      <span className="text-fg">{s.nombre ?? s.titulo}</span>
                      {s.nivel === 1 ? <span className="text-xs text-fg-muted"> · vista</span> : null}
                    </li>
                  ))}
                </ul>
              </div>
              <div className="space-y-2 rounded-lg border border-line bg-surface p-4">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-fg-muted">Datos que no pueden faltar</h3>
                {obligatorios.length ? (
                  <ul className="space-y-1 text-sm text-fg">
                    {obligatorios.map((o) => (
                      <li key={o.clave}>{o.nombre}</li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-fg-muted">Esta versión no marca ninguno.</p>
                )}
              </div>
            </div>
            <details className="rounded-lg border border-line bg-surface p-4">
              <summary className="cursor-pointer text-sm font-medium text-fg">Instrucciones para el Claude que la llena</summary>
              <pre className="mt-3 whitespace-pre-wrap font-sans text-sm text-fg-secondary">{vigente.version.instrucciones}</pre>
            </details>
            <details className="rounded-lg border border-line bg-surface p-4">
              <summary className="cursor-pointer text-sm font-medium text-fg">
                {scripts.length ? `Sus scripts (${scripts.length}): corren en cada documento que parta de esta versión` : "No trae scripts"}
              </summary>
              {scripts.length ? (
                <div className="mt-3 space-y-3">
                  <p className="text-xs text-fg-muted">
                    Solo corren si llegan tal cual a un documento; uno que el Claude de alguien agregue o cambie no corre. Revisa que no lean
                    el documento para mandarlo a otro lado.
                  </p>
                  {scripts.map((s, i) => (
                    <pre key={i} className="max-h-64 overflow-auto rounded bg-surface-muted p-3 font-mono text-xs text-fg-secondary">
                      {s.trim()}
                    </pre>
                  ))}
                </div>
              ) : null}
            </details>
            <MarcoAislado srcDoc={marco.srcDoc} titulo={`Plantilla ${plantilla.nombre}, versión ${vigente.version.numero}`} />
          </section>
        ) : (
          <Alert variant="info" title="Esta plantilla todavía no tiene versiones" />
        )}

        <section className="space-y-2">
          <h2 className="text-sm font-semibold text-fg">Versiones</h2>
          <ul className="divide-y divide-line rounded-lg border border-line bg-surface">
            {plantilla.versiones.map((v) => (
              <li key={v.id} className="flex flex-wrap items-baseline justify-between gap-2 px-4 py-2 text-sm">
                <span className="text-fg">
                  Versión {v.numero}
                  {v.nota ? <span className="text-fg-secondary"> · {v.nota}</span> : null}
                </span>
                <span className="flex items-baseline gap-3 text-xs text-fg-muted">
                  {fechaCorta(v.createdAt)} · {v.creadaPor}
                  <a className="text-brand hover:underline" href={`/api/templates/${plantilla.slug}/versions/${v.numero}`}>
                    Descargar
                  </a>
                </span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
