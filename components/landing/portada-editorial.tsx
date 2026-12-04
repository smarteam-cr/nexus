/**
 * components/landing/portada-editorial.tsx — LA PORTADA NAVY del aspecto editorial del motor (2026-12-04, el diseño de la
 * integración aprobado en Claude Design, «El documento»). Una portada del motor la ELIGE por su definición
 * (`SectionDef.portada = { forma: "navy" }`), con el mismo esquema de siempre (titulo · headline · subhead · tags): ni el
 * agente ni el chat se enteran.
 *
 *   · arriba, en royal claro, el rótulo: el título escrito del documento o, sin él, «rótulo · cliente»;
 *   · el HALLAZGO como título grande (el `headline`), y la bajada debajo;
 *   · a la derecha, el recuadro amarillo con la fecha, si un chip la trae (`chipDeLaFecha`);
 *   · los chips, cada sistema con su color (lib/landing/chip-de-estado.ts: HubSpot en naranja, lo de Smarteam en blanco).
 * En las vistas de `compactaEn` va compacta: título más chico y sin chips. Sin JS propio: sale igual en el PDF.
 */
import type { LandingContext, PortadaDelDocumento } from "./types";
import { Editable } from "./inline";
import { TagRow } from "./hero-parts";
import { separarLaFecha, tonosDeLosChipsDeSistemas } from "@/lib/landing/chip-de-estado";

export interface DatosDeLaPortada {
  titulo?: string;
  headline?: string;
  subhead?: string;
  tags: string[];
}

export function PortadaEditorial({
  d,
  set,
  portada,
  ctx,
  editable,
  sectionTitle,
  sectionEyebrow,
}: {
  d: DatosDeLaPortada;
  set: (next: Partial<DatosDeLaPortada>) => void;
  portada: PortadaDelDocumento;
  ctx: LandingContext;
  editable?: boolean;
  sectionTitle?: string;
  sectionEyebrow?: string;
}) {
  const compacta = !!ctx.vistaAbierta && !!portada.compactaEn?.includes(ctx.vistaAbierta);
  const titulo = (d.titulo ?? "").trim();
  const hallazgo = (d.headline ?? "").trim();
  // El rótulo de siempre: «Diseño de la integración · Cemaco». Con título escrito, el título (no se esconde nada).
  const rotulo = [(sectionEyebrow ?? "").trim() || (sectionTitle ?? "").trim(), (ctx.clientName ?? "").trim()].filter(Boolean).join(" · ");
  const tags = d.tags ?? [];
  const { fecha, resto } = separarLaFecha(tags, portada.chipDeLaFecha);
  const tonos = tonosDeLosChipsDeSistemas(tags);
  const claseDe = (_t: string, i: number) => `stl-tag--${tonos[i]}`;

  return (
    <div className={`stl-portada${compacta ? " stl-portada--compacta" : ""}`}>
      <div className="stl-portada-fila">
        <div className="stl-portada-texto">
          {editable ? (
            <Editable as="span" className="stl-portada-rotulo" editable value={d.titulo ?? ""} placeholder={rotulo} onCommit={(v) => set({ titulo: v })} />
          ) : (
            <span className="stl-portada-rotulo">{hallazgo && titulo ? titulo : rotulo}</span>
          )}
          {editable ? (
            <Editable as="h1" className="stl-portada-titulo" editable value={d.headline ?? ""} placeholder="El hallazgo en una frase…" onCommit={(v) => set({ headline: v })} />
          ) : (
            <h1 className="stl-portada-titulo">{hallazgo || titulo || sectionTitle}</h1>
          )}
          {(editable || d.subhead) && (
            <Editable as="p" className="stl-portada-bajada" editable={editable} value={d.subhead ?? ""} placeholder="Qué se conecta con qué, y para qué…" onCommit={(v) => set({ subhead: v })} />
          )}
        </div>
        {fecha && (
          <div className="stl-portada-fecha">
            <span>{portada.rotuloDeLaFecha ?? "Fecha comprometida"}</span>
            <b>{fecha}</b>
          </div>
        )}
      </div>
      {editable ? (
        <TagRow tags={tags} editable onChange={(next) => set({ tags: next })} placeholder="Sistema…" claseDe={claseDe} />
      ) : (
        !compacta &&
        resto.length > 0 && (
          <div className="stl-tags">
            {resto.map((t) => (
              <span key={t} className={`stl-tag stl-tag--${tonos[tags.indexOf(t)]}`}>
                {t}
              </span>
            ))}
          </div>
        )
      )}
    </div>
  );
}
