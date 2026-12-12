/**
 * lib/plantillas/schema.ts — lo que entra por las fronteras de las plantillas HTML (la ruta de versiones y el conector).
 */
import { z } from "zod";
import { TOPE_DEL_HTML } from "./revisar-html";

export const slugDePlantilla = z
  .string()
  .trim()
  .min(2)
  .max(80)
  .regex(/^[a-z0-9-]+$/, "El id de la plantilla va en minúsculas, con guiones.");

/** Una versión nueva de una plantilla, desde Conector de Claude › Plantillas. El tope real es en bytes (revisar-html); acá, en caracteres. */
export const VersionNueva = z.object({
  html: z.string().min(1, "Falta el HTML.").max(TOPE_DEL_HTML, "El HTML pasa de 2 MB."),
  instrucciones: z.string().trim().min(1, "Faltan las instrucciones.").max(20_000, "Las instrucciones pasan de 20.000 caracteres."),
  nota: z.string().trim().max(500).optional().nullable(),
});
