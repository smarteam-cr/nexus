import { requireAccessToClient } from "@/lib/auth/access";
import { UnauthorizedError, ForbiddenError, requireInternalUser } from "@/lib/auth/supabase";
import { elegirProyectoParaQuienMira } from "@/lib/clients/proyecto-inicial-server";
import { can } from "@/lib/auth/permissions/engine";
import { espacioDe } from "@/lib/clients/kind";
import EspacioPropuestas from "@/components/clients/EspacioPropuestas";
import EspacioSesiones from "@/components/clients/EspacioSesiones";
import UnidadesDeNegocio from "@/components/clients/UnidadesDeNegocio";
import { redirect, notFound } from "next/navigation";
import { prisma } from "@/lib/db/prisma";
import { ensureStrategyProject } from "@/lib/canvas/strategy-project";
import { proyectosDelRiel } from "@/lib/projects/scope";
import { personaDelProyecto } from "@/lib/cuentas/encargado";
import { nombresDelEquipo } from "@/lib/cuentas/encargado-server";
import WorkspaceClient, { type SeededCanvas } from "./WorkspaceClient";
import { canvasNotOf, onlyEnabled } from "@/lib/pieces/canvas-query";
import { loadCanvasesConContenido, loadCanvasesTocados } from "@/lib/pieces/piece-content";
import { piezaDesactualizadaPorHandoff } from "@/lib/pieces/piece-staleness";
import { ultimoCambioDelHandoff } from "@/lib/handoff/congelado-server";
import { conteoDeNovedadesDelProyecto } from "@/lib/seguimiento/novedades-server";
import { hayPropuestaParaRevisar } from "@/lib/timeline/borrador";
import { leerAutoriaDeLasPropuestas } from "@/lib/timeline/leer-autoria";
import { cuentaTienePlanGeneral } from "@/lib/plan-general/leer";

/**
 * Los canvases del proyecto inicial, CON su señal de contenido. La señal viaja desde el
 * primer pintado a propósito: sin ella todas las filas del desplegable arrancaban
 * "vacía" (ámbar) y el CTA salía "Generar" sólido sobre piezas llenas, hasta que llegaba
 * el refetch del listado y todo saltaba de estado. El criterio es UNO solo
 * (lib/pieces/piece-content.ts), el mismo que usa /api/projects/[id]/canvases.
 */
async function seedCanvases(projectId: string): Promise<SeededCanvas[]> {
  const canvases = await prisma.projectCanvas.findMany({
    where: { projectId, ...canvasNotOf("handoff"), ...onlyEnabled },
    orderBy: [{ order: "asc" }, { createdAt: "asc" }],
    // tipoArtefacto/terminadoEn/order/createdAt: las copias de un tipo y su orden (etapa V3, docs/artefactos-plan.md).
    select: { id: true, slug: true, name: true, isDefault: true, sections: true, contentUpdatedAt: true, tipoArtefacto: true, titulo: true, terminadoEn: true, order: true, createdAt: true },
  });
  const [conContenido, handoffCambioAt] = await Promise.all([
    loadCanvasesConContenido(projectId, canvases),
    // Misma señal de vejez que /api/projects/[id]/canvases (la misma función): si una sola la
    // calculara, la fila arrancaría sin aviso y lo estrenaría al llegar el refetch.
    ultimoCambioDelHandoff(projectId),
  ]);
  const tocados = await loadCanvasesTocados(canvases.filter((c) => !conContenido.has(c.id)));
  // El número de novedades del riel (etapa 6): la misma función que el listado, por la misma razón.
  const novedades = await conteoDeNovedadesDelProyecto(
    projectId,
    canvases.filter((c) => c.slug && conContenido.has(c.id)).map((c) => c.slug!),
  );
  return canvases.map((c) => ({
    id: c.id,
    slug: c.slug,
    name: c.name,
    isDefault: c.isDefault,
    tipoArtefacto: c.tipoArtefacto,
    titulo: c.titulo,
    terminadoEn: c.terminadoEn?.toISOString() ?? null,
    order: c.order,
    createdAt: c.createdAt.toISOString(),
    sections: (c.sections as Array<{ key: string; label: string }> | null) ?? [],
    hasContent: conContenido.has(c.id),
    tocado: tocados.has(c.id),
    novedades: (c.slug && novedades[c.slug]) || 0,
    stale: piezaDesactualizadaPorHandoff(
      { slug: c.slug, contentUpdatedAt: c.contentUpdatedAt, hasContent: conContenido.has(c.id) },
      handoffCambioAt,
    ),
  }));
}

export default async function ClientPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const sp = await searchParams;

  try {
    await requireAccessToClient(id);
  } catch (e) {
    if (e instanceof UnauthorizedError) redirect("/");
    if (e instanceof ForbiddenError) redirect("/clients?error=no_access");
    throw e;
  }

  /* ── QUÉ ES esta empresa. Se pregunta ANTES que nada, y no es un detalle de orden ──────
     La CATEGORÍA decide qué espacio se abre (`ESPACIO_POR_CATEGORIA`, lib/clients/kind.ts).
     Las que no son cartera —prospectos, aliados, nosotros— no tienen proyectos, así que todo
     lo que sigue no solo sobraría: `ensureStrategyProject` **escribe**, y le estaba creando un
     "proyecto de estrategia" a un prospecto que no compró nada. Salir temprano es lo que lo
     evita; filtrar al final habría dejado el efecto igual. */
  const empresa = await prisma.client.findUnique({
    where: { id },
    select: { id: true, name: true, kind: true, hubspotCompanyId: true, comparteDominioConId: true },
  });
  if (!empresa) notFound();

  const espacio = espacioDe(empresa.kind);

  if (espacio === "propuestas") {
    /* El gate es de VENTAS y no de esta pantalla: quien llegó hasta acá ya tiene acceso a la
       empresa. Lo único que decide es si la propuesta se puede ABRIR — /business-cases/[id]
       redirige sin `ventas.read`, y un link que rebota se lee como que la app está rota. */
    const ctx = await requireInternalUser().catch(() => null);
    const puedeVerVentas = ctx ? await can(ctx.teamMember, "ventas", "read") : false;
    return (
      <EspacioPropuestas
        clientId={id}
        clientName={empresa.name}
        puedeVerVentas={puedeVerVentas}
      />
    );
  }

  if (espacio === "sesiones") {
    return <EspacioSesiones clientId={id} clientName={empresa.name} kind={empresa.kind} />;
  }

  /* La EMPRESA arriba de sus unidades (2026-11-26): su página es «Unidades de negocio», sin trabajo propio. */
  if (espacio === "unidades") {
    return (
      <div className="mx-auto w-full max-w-5xl px-6 py-6">
        <UnidadesDeNegocio clientId={id} />
      </div>
    );
  }

  const [projects, hubspotAccount, equipo] = await Promise.all([
    prisma.project.findMany({
      where: { clientId: id },
      orderBy: { createdAt: "asc" },
      select: {
        id: true,
        name: true,
        status: true,
        projectType: true,
        serviceType: true,
        tags: true,
        hubspotServiceId: true,
        // Los tres hechos que declaran de qué CLASE es el proyecto. Se traen aunque el
        // rail no los muestre: `esProyectoNavegable` los pide, y pedirlos siempre es lo
        // que impide que este filtro vuelva a divergir del de la pestaña inicial.
        hubspotPipelineId: true,
        proyectoInterno: true,
        hermanoCsProjectId: true,
        // El alta a medio hacer y su diagnóstico. Van en el mismo row porque el cartel que
        // los muestra vive en el rail: pedirlos aparte sería una query por proyecto para un
        // caso que en el 99% de las filas no dispara nada.
        altaEstado: true,
        esPrueba: true,
        // Con varios proyectos, la ficha abre en el que le corresponde a quien mira (lib/clients/proyecto-inicial.ts):
        // el encargado, el tipo (pipeline), de qué venta nació y qué tan vivo está. El nombre del encargado lo dice la
        // línea «Esta cuenta tiene otro proyecto».
        hubspotOwnerEmail: true,
        hubspotOwnerName: true,
        hubspotDealId: true,
        hubspotStatus: true,
        hubspotPipelineStageLabel: true,
        // Con `hubspotStatus`, lo que `esProyectoCerradoNavegable` le pasa a `decidirCierre`.
        hubspotPipelineStageId: true,
        hubspotUltimaActividad: true,
        createdAt: true,
        altaError: true,
        altaUltimoIntentoAt: true,
        altaActorEmail: true,
        altaIntentos: true,
        // Tanda M — si el handoff dejó una propuesta de cronograma sin revisar. Mismo
        // criterio que el alta: va en el mismo row para no pagar una query por proyecto.
        // E2b P7: y la corrida que la dejó, para decir quién y cuándo.
        timeline: { select: { pendingProposal: true, pendingProposalRunId: true } },
      },
    }),
    prisma.hubspotAccount.findFirst({
      where: { clientId: id },
      select: { id: true },
    }),
    nombresDelEquipo(),
  ]);

  /* El rail de proyectos. MISMO criterio que la pestaña inicial del layout —importado, no
     copiado—: cuando estaban copiados, uno filtraba en SQL y el otro en JavaScript y
     trataban distinto a los proyectos con `serviceType` NULL, así que el layout podía
     elegir como pestaña inicial un proyecto que este rail no mostraba. */
  // Una ficha que comparte dominio copia sus proyectos de la empresa de su dueña (lib/hubspot/entidades-en-la-copia.ts).
  const hasHubspot = !!hubspotAccount || !!empresa.hubspotCompanyId || !!empresa.comparteDominioConId;
  const paraFiltro = {
    hubspotCompanyId: empresa.hubspotCompanyId,
    tieneHubspotAccount: !!hubspotAccount,
  };
  // Los del riel, por la misma función que el conector de Claude (lib/projects/scope.ts › proyectosDelRiel).
  const delRiel = proyectosDelRiel(projects, paraFiltro);
  const navegables = delRiel.activos
    // El borrador vacío que espera sus tareas no es una propuesta que revisar (revisión de E2a).
    .map(({ timeline, ...p }) => ({
      fila: { ...p, encargado: personaDelProyecto(p, equipo), timelineProposalPending: hayPropuestaParaRevisar(timeline?.pendingProposal ?? null) },
      timeline,
    }));
  /* E2b P7: quién dejó la propuesta y cuándo, en UNA lectura en lote y solo de las filas que la
     muestran (sin ninguna, no hay consulta). */
  const conPropuesta = navegables.filter(({ fila }) => fila.timelineProposalPending);
  const autorias = await leerAutoriaDeLasPropuestas(
    conPropuesta.map(({ timeline }) => ({
      token: timeline?.pendingProposalRunId ?? null,
      guardado: timeline?.pendingProposal ?? null,
    })),
  );
  const autoriaPorProyecto = new Map(conPropuesta.map(({ fila }, i) => [fila.id, autorias[i]]));
  const visibleProjects = navegables.map(({ fila }) => ({
    ...fila,
    timelineProposalAutoria: autoriaPorProyecto.get(fila.id) ?? null,
  }));
  /* Los que TERMINARON en HubSpot (2026-11-06, Spectrum): van al riel, en «Cerrados», para volver a sus documentos.
     Aparte de `visibleProjects` a propósito: la pestaña inicial, «Esta cuenta tiene otro proyecto», Notas y Tareas
     siguen mirando solo los activos. Sin propuesta de cronograma que avisar: el proyecto ya terminó. */
  const closedProjects = delRiel.cerrados
    .map((p) => {
      const { timeline, ...fila } = p; // la propuesta guardada no viaja al navegador
      void timeline;
      return { ...fila, encargado: personaDelProyecto(fila, equipo), timelineProposalPending: false, timelineProposalAutoria: null };
    });

  // Garantizar que el proyecto de estrategia existe (se crea al primer acceso)
  const strategyRef = await ensureStrategyProject(id);

  // SEMBRAR los canvases del proyecto inicial (patrón cobranza: server carga → client
  // siembra). Sin esto, ProjectCanvasPanel re-fetcheaba /canvases al montar y volvía a
  // pintar el WorkspaceSkeleton entero — el "segundo skeleton" que se veía tras el
  // loading.tsx. Solo aplica si el tab inicial es un proyecto REAL (el tab de
  // estrategia/procesos no usa el panel); el mismo criterio que el layout: ?tab válido
  // gana, si no el único proyecto activo.
  const tabParam = typeof sp.tab === "string" ? sp.tab : undefined;
  const initialProjectId =
    tabParam && (visibleProjects.some((p) => p.id === tabParam) || closedProjects.some((p) => p.id === tabParam))
      ? tabParam
      : /* El mismo criterio que el layout: con uno real, ése; con varios, el que le corresponde a quien mira
           (lib/clients/proyecto-inicial.ts). */
        await (async () => {
          const ctx = await requireInternalUser().catch(() => null);
          return (await elegirProyectoParaQuienMira(visibleProjects, { email: ctx?.teamMember.email, rol: ctx?.role })).id;
        })();
  const initialCanvases = initialProjectId ? await seedCanvases(initialProjectId) : null;
  /* «Plan general» va en el riel solo si algún proyecto tiene loops (lib/plan-general). Con el SQL del 2026-11-19 sin
     aplicar la consulta falla: la ficha abre igual, sin la fila. */
  const conPlanGeneral = await cuentaTienePlanGeneral(id).catch(() => false);

  return (
    <WorkspaceClient
      clientId={id}
      projects={visibleProjects}
      closedProjects={closedProjects}
      hasHubspot={hasHubspot}
      strategyProjectId={strategyRef.projectId}
      strategyCanvasId={strategyRef.canvasId}
      initialCanvases={initialCanvases}
      initialCanvasesProjectId={initialProjectId}
      conPlanGeneral={conPlanGeneral}
    />
  );
}
