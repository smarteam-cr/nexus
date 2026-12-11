/**
 * /templates — dirección vieja de las plantillas HTML del conector (5 dic). Desde el 11 dic viven en «Conector de Claude ›
 * Plantillas»: redirige para no romper los enlaces guardados.
 */
import { redirect } from "next/navigation";
import { PESTANAS_DEL_CONECTOR } from "@/components/conector-claude/CabeceraDelConector";

export default function PlantillasViejaPage() {
  redirect(PESTANAS_DEL_CONECTOR.plantillas.href);
}
