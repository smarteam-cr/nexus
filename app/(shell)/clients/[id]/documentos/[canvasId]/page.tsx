import { notFound } from "next/navigation";
import { prisma } from "@/lib/db/prisma";
import { requireAccessToClient } from "@/lib/auth/access";
import { BackLink } from "@/components/ui";
import DocumentoDeLaEmpresaWorkspace from "@/components/clients/DocumentoDeLaEmpresaWorkspace";
import { esPiezaDeLaEmpresa } from "@/lib/clients/documentos-de-la-empresa-compartir";

export const dynamic = "force-dynamic";

// UN DOCUMENTO DE LA EMPRESA (R3 etapas 2 y 3, 2026-10-27): el editor de un documento de una empresa sin proyecto (el
// diagnóstico y, desde el 4 dic, el diseño de la integración). Solo abre un documento de ESTA empresa (sin proyecto ni
// propuesta); los de un proyecto se abren desde su proyecto.
export default async function DocumentoDeLaEmpresaPage({ params }: { params: Promise<{ id: string; canvasId: string }> }) {
  const { id, canvasId } = await params;
  await requireAccessToClient(id).catch(() => notFound());
  const [cliente, doc] = await Promise.all([
    prisma.client.findUnique({ where: { id }, select: { name: true } }),
    prisma.projectCanvas.findFirst({ where: { id: canvasId, clientId: id, projectId: null, businessCaseId: null }, select: { id: true, slug: true } }),
  ]);
  // Solo las piezas que se arman como documento de la empresa tienen editor acá (PIEZAS_DE_LA_EMPRESA).
  if (!cliente || !doc || !esPiezaDeLaEmpresa(doc.slug)) notFound();
  return (
    <div className="flex flex-col">
      <div className="px-6 pt-4">
        <BackLink href={`/clients/${id}/documentos`}>Documentos de la empresa</BackLink>
      </div>
      <DocumentoDeLaEmpresaWorkspace clientId={id} canvasId={doc.id} clientName={cliente.name} slug={doc.slug} />
    </div>
  );
}
