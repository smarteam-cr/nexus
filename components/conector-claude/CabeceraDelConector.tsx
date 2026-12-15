/**
 * components/conector-claude/CabeceraDelConector.tsx — la cabecera de la página «Conector de Claude»: el título y sus
 * pestañas («Cómo funciona», «Plantillas», «Mis conexiones», «Finanzas»). Cada pestaña es una ruta (/claude-connector/…)
 * y la pinta su page.tsx, así el detalle de una plantilla puede tener su propia cabecera con migas. «Mis conexiones» solo
 * aparece para quien tiene la celda del conector (`conectorClaude.usar`), y «Finanzas» para quien ve al menos una
 * herramienta de Finanzas en Claude (lib/conector-claude/finanzas-pestana-server.ts); cada página lo vuelve a mirar.
 */
import { PageHeader, Tabs } from "@/components/ui";

export const RUTA_DEL_CONECTOR = "/claude-connector";

export const PESTANAS_DEL_CONECTOR = {
  comoFunciona: { key: "how-it-works", label: "Cómo funciona", href: `${RUTA_DEL_CONECTOR}/how-it-works` },
  plantillas: { key: "templates", label: "Plantillas", href: `${RUTA_DEL_CONECTOR}/templates` },
  conexiones: { key: "connections", label: "Mis conexiones", href: `${RUTA_DEL_CONECTOR}/connections` },
  finanzas: { key: "finance", label: "Finanzas", href: `${RUTA_DEL_CONECTOR}/finance` },
} as const;

const DESCRIPCION =
  "Tu Claude de Smarteam trabajando con lo que tú ves en Nexus: lee tus cuentas y sus reuniones, arma documentos con las plantillas de Nexus y, con tu aprobación, los sube al proyecto.";

export default function CabeceraDelConector({ conConexiones, conFinanzas }: { conConexiones: boolean; conFinanzas: boolean }) {
  const p = PESTANAS_DEL_CONECTOR;
  const items = [p.comoFunciona, p.plantillas, ...(conConexiones ? [p.conexiones] : []), ...(conFinanzas ? [p.finanzas] : [])];
  return (
    <div className="space-y-4">
      <PageHeader title="Conector de Claude" description={DESCRIPCION} />
      <Tabs aria-label="Secciones del conector de Claude" items={items} />
    </div>
  );
}
