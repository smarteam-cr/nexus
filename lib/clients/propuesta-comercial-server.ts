/**
 * lib/clients/propuesta-comercial-server.ts — lee la propuesta comercial de un proyecto. SERVER-ONLY.
 *
 * La regla vive en lib/clients/propuesta-comercial.ts. Acá solo se junta lo que la regla necesita: las propuestas de
 * Nexus de la empresa del proyecto y, si no hay ninguna, los negocios de su empresa en HubSpot. Quien llama ya pasó la
 * guarda de acceso al cliente (la ruta usa `guardAccessToProject`).
 *
 * HubSpot nunca rompe la tarjeta: si falla, la tarjeta dice que no pudo mirar (`hubspotFallo`).
 */
import "server-only";
import { prisma } from "@/lib/db/prisma";
import { negociosConPropuestaAceptada } from "@/lib/hubspot/propuesta-aceptada";
import {
  armarPropuesta,
  elegirPropuestaDeNexus,
  enlaceVigente,
  propuestaDeHubspot,
  propuestaDeNexus,
  type LecturaDeHubspot,
  type PropuestaComercial,
} from "./propuesta-comercial";

export async function cargarPropuestaComercial(
  projectId: string,
  opciones: { puedeVerVentas: boolean },
): Promise<PropuestaComercial | null> {
  const proyecto = await prisma.project.findUnique({
    where: { id: projectId },
    select: { hubspotDealId: true, clientId: true, client: { select: { hubspotCompanyId: true } } },
  });
  if (!proyecto) return null;

  const propuestas = await prisma.businessCase.findMany({
    where: { clientId: proyecto.clientId, status: { not: "ARCHIVED" } },
    select: {
      id: true,
      name: true,
      hubspotDealId: true,
      publishedAt: true,
      approvedAt: true,
      updatedAt: true,
      access: { select: { revokedAt: true, expiresAt: true } },
    },
  });
  const ahora = new Date();
  const elegida = elegirPropuestaDeNexus(
    propuestas.map((p) => ({
      ...p,
      nombre: p.name,
      publicada: !!p.publishedAt,
      enlaceVivo: enlaceVigente(p, ahora),
      aprobada: !!p.approvedAt,
    })),
    proyecto.hubspotDealId,
  );
  // Nunca el enlace del cliente: el botón lleva al editor interno (propuestaDeNexus).
  const { publicada, borrador } = propuestaDeNexus(elegida, opciones.puedeVerVentas);

  const companyId = proyecto.client.hubspotCompanyId;
  let hubspot: LecturaDeHubspot = "sin-empresa";
  if (!publicada && companyId) {
    try {
      hubspot = propuestaDeHubspot(await negociosConPropuestaAceptada(companyId), ahora, proyecto.hubspotDealId);
    } catch (e) {
      console.warn("[propuesta-comercial] HubSpot no respondió:", e instanceof Error ? e.message : e);
      hubspot = "fallo";
    }
  }
  return armarPropuesta({ publicada, borrador, hubspot });
}
