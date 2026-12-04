"use client";

/**
 * components/external/DocumentoDeLaEmpresaClientView.tsx — un documento de la EMPRESA tal como lo ve la empresa (R3 etapa
 * 3, 2026-10-27): el diagnóstico y, desde el 4 dic, el diseño de la integración. Motor `LandingView` en lectura con el
 * adaptador DEL TIPO (`adaptadorDelTipo(pieza)`, components/artefactos/adaptadores.ts), el mismo del editor interno
 * (components/clients/DocumentoDeLaEmpresaWorkspace.tsx) y del PDF: quien lo escribe ve exactamente lo que la empresa abre.
 * Un documento con vistas lleva arriba sus dos pestañas, como en el editor.
 */
import { useId, useState } from "react";
import LandingView from "@/components/landing/LandingView";
import { adaptadorDelTipo } from "@/components/artefactos/adaptadores";
import { PestanasDeLaVista, idDeLaPestana } from "@/components/landing/diseno-integracion/PestanasDeLaVista";
import { configDeLaVista, tieneVistas, type Vista } from "@/lib/diseno-integracion/vistas";
import type { DocumentoDeLaEmpresaViewData } from "@/lib/external/documento-de-la-empresa-view";

export default function DocumentoDeLaEmpresaClientView({ data }: { data: DocumentoDeLaEmpresaViewData }) {
  const [vista, setVista] = useState<Vista>("negocio");
  const idDelPanel = useId();
  const adaptador = adaptadorDelTipo(data.pieza);
  // El chokepoint ya filtró las piezas que no se saben pintar: esto no debería pasar, y si pasa no se pinta nada ajeno.
  if (!adaptador) return null;
  const completa = adaptador.config(data.rows.map((s) => s.key));
  const conVistas = tieneVistas(completa.sections);
  const config = conVistas ? configDeLaVista(completa, vista) : completa;
  const built = adaptador.sections(data.rows);
  const sections = data.rows.map((s, i) => ({
    key: s.key,
    data: built[i]?.data ?? null,
    titleOverride: s.titleOverride,
    eyebrowOverride: s.eyebrowOverride,
  }));
  return (
    <>
      <div {...(conVistas ? { id: idDelPanel, role: "tabpanel", "aria-labelledby": idDeLaPestana(idDelPanel, vista) } : {})}>
        <LandingView
          config={config}
          ctx={{
            clientName: data.clientName,
            clientLogoUrl: data.clientLogoUrl,
            clientLogoDarkUrl: data.clientLogoDarkUrl,
            clientLogoScale: data.clientLogoScale,
            smarteamLogoUrl: data.smarteamLogoUrl,
            brandLogos: data.brandLogos,
            // Sin proyecto no hay resultados del handoff: los objetivos del diagnóstico se leen como están escritos.
            ...adaptador.ctx?.(sections),
            vistaAbierta: conVistas ? vista : undefined,
          }}
          sections={sections}
          mode="read"
          // Las pestañas, debajo de la portada (el diseño aprobado del 4 dic).
          trasLaPortada={conVistas ? <PestanasDeLaVista vista={vista} onCambio={setVista} idDelPanel={idDelPanel} /> : undefined}
        />
      </div>
    </>
  );
}
