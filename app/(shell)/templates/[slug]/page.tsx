/**
 * /templates/[slug] — dirección vieja de una plantilla HTML del conector (5 dic). Desde el 11 dic vive en «Conector de
 * Claude › Plantillas»: redirige con el mismo slug para no romper los enlaces guardados.
 */
import { redirect } from "next/navigation";
import { PESTANAS_DEL_CONECTOR } from "@/components/conector-claude/CabeceraDelConector";

export default async function PlantillaViejaPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  redirect(`${PESTANAS_DEL_CONECTOR.plantillas.href}/${encodeURIComponent(slug)}`);
}
