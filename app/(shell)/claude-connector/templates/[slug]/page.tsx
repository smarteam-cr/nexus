/**
 * /claude-connector/templates/[slug] — Conector de Claude › Plantillas › UNA plantilla HTML (era /templates/[slug], que
 * ahora redirige aquí): cómo se ve la versión vigente (en el marco aislado, como cualquier HTML subido),
 * las instrucciones que se le dan al Claude que la llena, sus secciones y datos obligatorios, LO QUE SE APRENDE de los
 * documentos que partieron de ella (pieza 3: contar, sin IA, qué agregan, quitan, renombran o dejan sin llenar) y la
 * historia de versiones. Subir una versión nueva pide `plantillas.edit`. DECISIONS «Plantillas HTML del conector».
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
import { aprendizajeDeLaPlantilla, type LineaDelAprendizaje } from "@/lib/plantillas/comparar";
import type { EstructuraDelHtml } from "@/lib/plantillas/estructura";
import { comparacionesDeLaPlantilla, SQL_DE_LOS_DOCUMENTOS } from "@/lib/plantillas/documentos-server";
import { esquemaDesactualizado } from "@/lib/db/esquema";
import MarcoAislado from "@/components/plantillas/MarcoAislado";
import SubirVersionDePlantilla from "@/components/plantillas/SubirVersionDePlantilla";
import { PESTANAS_DEL_CONECTOR, RUTA_DEL_CONECTOR } from "@/components/conector-claude/CabeceraDelConector";

export const dynamic = "force-dynamic";

export default async function PlantillaPage({ params }: { params: Promise<{ slug: string }> }) {
  const ctx = await requireInternalUser().catch(() => null);
  if (!ctx) redirect("/para-ti");
  const { slug } = await params;
  if (!slugDePlantilla.safeParse(slug).success) notFound();

  const [plantilla, vigente, puedeEditar, veTodosLosClientes] = await Promise.all([
    plantillaConVersiones(slug),
    versionVigente(slug),
    can(ctx.teamMember, "plantillas", "edit"),
    can(ctx.teamMember, "clientes", "viewAll"),
  ]);
  if (plantilla === null && vigente === null) {
    // Sin el SQL las dos dan null; sin la plantilla, también. Se distingue por la lista.
    return (
      <div className={SHELL_DEFAULT}>
        <PageHeader title="Plantilla" crumbs={migas("Plantilla")} />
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
  // Lo aprendido: los nombres de las secciones salen de la versión vigente; una plantilla retirada no tiene, y se cuenta
  // igual con los títulos que guardó cada comparación. Sin la tabla de documentos, se avisa.
  const comparaciones = await comparacionesDeLaPlantilla(plantilla.id).catch((e) => {
    if (esquemaDesactualizado(e)) return null;
    throw e;
  });
  const aprendizaje = comparaciones
    ? aprendizajeDeLaPlantilla(vigente?.estructura ?? SIN_ESTRUCTURA, comparaciones.map((c) => c.comparacion))
    : [];

  return (
    <div className={SHELL_DEFAULT}>
      <PageHeader
        title={plantilla.nombre}
        description={plantilla.paraQue}
        crumbs={migas(plantilla.nombre)}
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

        <LoAprendido lineas={aprendizaje} documentos={comparaciones?.length ?? null} conTitulos={veTodosLosClientes} />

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

/** Profundidad 2 (§1-UI): Conector de Claude › Plantillas › esta. */
const migas = (nombre: string) => [
  { label: "Conector de Claude", href: RUTA_DEL_CONECTOR },
  { label: PESTANAS_DEL_CONECTOR.plantillas.label, href: PESTANAS_DEL_CONECTOR.plantillas.href },
  { label: nombre },
];

const SIN_ESTRUCTURA: EstructuraDelHtml = { titulo: null, secciones: [], obligatorios: [], texto: "" };

const ROTULO: Record<LineaDelAprendizaje["tipo"], string> = {
  falta: "Falta un dato",
  quitada: "Quitaron",
  "renombrada?": "¿Renombraron?",
  agregada: "Agregaron",
};

/** Lo que se dice de una línea sin los títulos de los documentos (que pueden nombrar al cliente). */
function sinTitulos(l: LineaDelAprendizaje): string {
  if (l.tipo === "agregada") return `En ${l.enCuantos} de ${l.deCuantos} agregaron una sección que la plantilla no tiene.`;
  return l.texto;
}

/**
 * Lo que se aprende de los documentos de la plantilla: una línea por cosa, con en cuántos de cuántos y los títulos tal
 * cual. Se cuenta, no se interpreta (sin IA): decidir si algo entra a la plantilla es de quien la mantiene. Los títulos
 * que escribió cada documento (lo agregado, lo que quizá se renombró) pueden nombrar al cliente: los ve solo quien ve
 * todos los clientes; los demás, la cuenta.
 */
function LoAprendido({ lineas, documentos, conTitulos }: { lineas: LineaDelAprendizaje[]; documentos: number | null; conTitulos: boolean }) {
  return (
    <section className="space-y-2">
      <h2 className="text-sm font-semibold text-fg">Lo que se aprende de los documentos</h2>
      {documentos === null ? (
        <Alert variant="warning">
          Falta aplicar <code className="font-mono text-xs">{SQL_DE_LOS_DOCUMENTOS}</code> en la base: todavía no se guardan los documentos.
        </Alert>
      ) : documentos === 0 ? (
        <p className="text-sm text-fg-muted">Todavía ningún documento partió de esta plantilla. Cuando el Claude de alguien suba uno, aquí se cuenta qué le cambió.</p>
      ) : (
        <div className="space-y-3 rounded-lg border border-line bg-surface p-4">
          <p className="text-xs text-fg-muted">
            {documentos === 1 ? "De 1 documento" : `De ${documentos} documentos`} armados con esta plantilla: la última versión de cada uno,
            comparada con la versión de la plantilla de la que partió (los archivados no cuentan).
            {conTitulos ? "" : " Los títulos que escribió cada documento los ve quien ve todos los clientes."}
          </p>
          {lineas.length ? (
            <ul className="divide-y divide-line">
              {lineas.map((l) => (
                <li key={`${l.tipo}:${l.clave}`} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 py-2 text-sm">
                  <span className="w-28 shrink-0 text-xs font-medium text-fg-muted">{ROTULO[l.tipo]}</span>
                  <span className="min-w-0 flex-1 text-fg">{conTitulos ? l.texto : sinTitulos(l)}</span>
                  {conTitulos && l.titulos.length > (l.tipo === "agregada" ? 1 : 0) && (
                    <span className="basis-full pl-[7.75rem] text-xs text-fg-secondary">En los documentos: {l.titulos.map((t) => `«${t}»`).join(", ")}</span>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-fg-secondary">Todos tienen las mismas secciones que la plantilla y ningún dato sin llenar.</p>
          )}
          <details className="text-xs text-fg-muted">
            <summary className="cursor-pointer">Cómo se cuenta</summary>
            <p className="mt-2">
              Cada sección del documento se empareja con la de la plantilla por su marca, por las palabras de la sección o por el título (la mitad de las
              palabras): si el título cambió para el cliente, no es una diferencia. Lo que solo calza por estar en el mismo lugar con otro título se pregunta
              («¿renombraron?») y no se afirma. Lo agregado se junta cuando el título tiene las mismas palabras (sin tildes, mayúsculas ni palabras como
              «de» o «la»): dos títulos con otras palabras son dos líneas aunque hablen de lo mismo.
            </p>
          </details>
        </div>
      )}
    </section>
  );
}
