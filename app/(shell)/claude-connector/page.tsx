/**
 * /claude-connector — la puerta de «Conector de Claude»: lleva a su primera pestaña, «Cómo funciona». Las pestañas son
 * rutas (components/conector-claude/CabeceraDelConector.tsx) porque el detalle de una plantilla vive debajo de
 * «Plantillas» con su propia cabecera.
 */
import { redirect } from "next/navigation";
import { PESTANAS_DEL_CONECTOR } from "@/components/conector-claude/CabeceraDelConector";

export default function ConectorDeClaudePage() {
  redirect(PESTANAS_DEL_CONECTOR.comoFunciona.href);
}
