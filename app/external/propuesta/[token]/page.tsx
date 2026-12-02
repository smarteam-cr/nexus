/**
 * /external/propuesta/[token] — la propuesta. Desde el 2026-09-10, su única puerta.
 *
 * Sin login y sin contraseña: la URL ES el secreto (token de 256 bits). Mismo modelo que
 * /external/doc/[token] (documentos de Roles), y el que Ventas pidió para bajar la
 * fricción del envío de propuestas. El modo con contraseña se retiró (el porqué, en
 * lib/business-cases/access-url.ts), así que esta página ya no redirige a ningún lado: los
 * enlaces viejos con contraseña son los que llegan acá.
 *
 * Toda la seguridad vive en `resolveBusinessCaseAccess` (chokepoint fail-closed): re-chequea
 * token, revocación, publicación y caducidad en CADA render. `force-dynamic` no es
 * decoración: sin él Next cachea el segmento dinámico y **revocar el link no surtiría efecto**.
 *
 * ⚠ El `Referrer-Policy: no-referrer` de esta superficie NO vive acá: es un header declarado
 * en `next.config.ts` para todo `/external/:path*`. Importa acá más que en ninguna otra
 * página del módulo, porque esta pinta el landing completo y el logo del cliente sale de
 * Supabase Storage (otro origen) — sin la política, el `Referer` de esa imagen se llevaría el
 * token puesto a un tercero. Se probó primero con `metadata.referrer` y hubo que sacarlo: el
 * `<meta>` que emite Next lo hoistea React 19 en la hidratación y rompe el recorrido de una
 * página con formulario ("Hydration failed", reportado sobre el <main> del shell). El header
 * no depende de ningún timing y aplica desde el primer byte.
 *
 * `noindex` porque la URL circula por correo y no tiene otra puerta que la proteja.
 */
import type { Metadata } from "next";
import { cache } from "react";
import { notFound } from "next/navigation";
import BusinessCaseLanding from "@/components/external/BusinessCaseLanding";
import PropuestaCaducada from "@/components/external/PropuestaCaducada";
import ExternalShell from "@/components/external/ExternalShell";
import { getBrandLogos } from "@/lib/external/smarteam-logo";
import { resolveBusinessCaseAccess } from "@/lib/external/business-case-view";

export const dynamic = "force-dynamic";

/* Una sola lectura por render: la metadata y la página piden lo mismo (`cache` de React dura lo que la petición). */
const accesoDe = cache(resolveBusinessCaseAccess);

/**
 * La vista previa del link (2026-12-02, Elías): al compartirlo por WhatsApp o correo salía la descripción de Nexus
 * («planifica y ejecuta tu implementación de HubSpot con IA»). Ahora dice de quién es la propuesta: «Propuesta Smarteam
 * para Líneas Hospitalarias». Antes el título era genérico a propósito (que la pestaña no dijera de qué empresa es);
 * Elías decidió lo contrario para el enlace que se comparte. Nunca montos: solo el nombre del cliente. Un enlace que no
 * abre (revocado, sin publicar, caducado) sigue diciendo solo «Smarteam».
 */
export async function generateMetadata({ params }: { params: Promise<{ token: string }> }): Promise<Metadata> {
  const generica: Metadata = { title: "Smarteam", description: "Propuesta de Smarteam", robots: { index: false, follow: false } };
  const { token } = await params;
  const state = await accesoDe(token).catch(() => null);
  if (state?.kind !== "ok") return generica;
  const cliente = (state.data.clientName ?? "").trim();
  const title = cliente ? `Propuesta Smarteam para ${cliente}` : "Propuesta Smarteam";
  const description = "La propuesta de Smarteam, partner Elite de HubSpot: el plan, los casos de uso y la inversión.";
  return {
    ...generica,
    title,
    description,
    openGraph: { title, description, siteName: "Smarteam", type: "website" },
    twitter: { card: "summary", title, description },
  };
}

export default async function PropuestaPublicaPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const [state, brandLogos] = await Promise.all([
    accesoDe(token),
    getBrandLogos(),
  ]);

  // Un 404 neutro: no distingue token inválido de revocado ni de no publicado.
  if (state.kind === "denied") notFound();

  if (state.kind === "expired") {
    return (
      <ExternalShell smarteamLogoUrl={brandLogos.smarteam}>
        <PropuestaCaducada contactEmail={state.contactEmail} />
      </ExternalShell>
    );
  }

  return (
    <BusinessCaseLanding
      data={state.data}
      approval={state.approval}
      approveToken={token}
      brandLogos={brandLogos}
    />
  );
}
