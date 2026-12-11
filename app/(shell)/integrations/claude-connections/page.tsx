/**
 * /integrations/claude-connections — dirección vieja de «Conexiones con Claude» (fase 1 del conector). Desde el 11 dic es
 * la pestaña «Mis conexiones» de Conector de Claude: redirige para no romper los enlaces (la página pública del conector
 * y la tarjeta de Claude en Integraciones ya apuntan a la nueva).
 */
import { redirect } from "next/navigation";
import { PESTANAS_DEL_CONECTOR } from "@/components/conector-claude/CabeceraDelConector";

export default function ConexionesViejaPage() {
  redirect(PESTANAS_DEL_CONECTOR.conexiones.href);
}
