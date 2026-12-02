/**
 * lib/hubspot/propuesta-aceptada.ts — los negocios de una empresa con su «Propuesta aceptada (enlace)». SERVER-ONLY.
 *
 * Solo LEE. Lo usa la tarjeta «Propuesta comercial» del resumen del proyecto (lib/clients/propuesta-comercial-server.ts)
 * cuando la propuesta no está en Nexus. La propiedad es del portal de Smarteam, grupo «Información del negocio»: su
 * nombre interno es `propuesta_aceptada__enlace_` (leído del esquema de deals el 2 dic 2026).
 *
 * Cacheado 10 min por empresa (ARCHITECTURE §7.3): el resumen se abre muchas veces y el enlace cambia una vez por
 * venta. Devuelve tipos propios (§7.5). Lanza si HubSpot falla: quien llama degrada (§7.4); un error NO se cachea.
 */
import "server-only";
import { unstable_cache } from "next/cache";
import { getSystemHubspotClient } from "./client";
import { dealPipelineMeta } from "./deals";
import { enlaceSeguro, type NegocioConPropuesta } from "@/lib/clients/propuesta-comercial";

export const PROPIEDAD_PROPUESTA_ACEPTADA = "propuesta_aceptada__enlace_";

/** El tag por empresa, por si algún día un webhook quiere refrescarla al instante. */
export const tagDePropuestaAceptada = (companyId: string) => `hubspot-company:${companyId}:propuesta`;

async function leerNegocios(companyId: string): Promise<NegocioConPropuesta[]> {
  const hs = await getSystemHubspotClient();
  const assoc = await hs.apiRequest({
    method: "GET",
    path: `/crm/v3/objects/companies/${encodeURIComponent(companyId)}/associations/deals?limit=100`,
  });
  if (assoc.status === 404) return [];
  if (!assoc.ok) throw new Error(`HubSpot ${assoc.status} al leer los negocios de la empresa`);
  const ids = (((await assoc.json()) as { results?: { id: string }[] }).results ?? []).map((r) => r.id);
  if (ids.length === 0) return [];

  const [res, meta] = await Promise.all([
    hs.apiRequest({
      method: "POST",
      path: "/crm/v3/objects/deals/batch/read",
      body: {
        inputs: ids.slice(0, 100).map((id) => ({ id })),
        properties: ["dealname", "closedate", "hs_is_closed_won", "hs_is_closed", "pipeline", "dealstage", PROPIEDAD_PROPUESTA_ACEPTADA],
      },
    }),
    dealPipelineMeta(hs),
  ]);
  if (!res.ok) throw new Error(`HubSpot ${res.status} al leer los negocios`);
  const data = (await res.json()) as { results?: { id: string; properties: Record<string, string | null | undefined> }[] };

  return (data.results ?? []).map((d) => {
    const p = d.properties;
    const pipeline = p.pipeline ?? null;
    const etapa = pipeline && p.dealstage ? (meta.stages.get(pipeline)?.get(p.dealstage) ?? null) : null;
    const ganado = p.hs_is_closed_won === "true";
    const crudo = p[PROPIEDAD_PROPUESTA_ACEPTADA]?.trim() || null;
    return {
      id: d.id,
      nombre: p.dealname?.trim() || "Negocio sin nombre",
      etapa,
      cierre: p.closedate ?? null,
      ganado,
      cerrado: ganado || p.hs_is_closed === "true",
      enlace: crudo ? enlaceSeguro(crudo) : null,
    };
  });
}

/** Los negocios de la empresa con su enlace. Lanza si HubSpot falla. */
export function negociosConPropuestaAceptada(companyId: string): Promise<NegocioConPropuesta[]> {
  return unstable_cache(() => leerNegocios(companyId), ["hubspot-propuesta-aceptada", companyId], {
    revalidate: 600,
    tags: [tagDePropuestaAceptada(companyId)],
  })();
}
