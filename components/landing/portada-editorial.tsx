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
 *
 * SOLO EN EL EDITOR, abajo, la franja de pasos (`pasos`, 4 dic: Lo vendido · El diseño · Lo valida CS · Validación interna ·
 * Se construye), como en el diseño aprobado. Llega YA ARMADA (el motor no sabe de firmas): la pinta tal cual, con el paso
 * actual resaltado. Nunca en el enlace del cliente ni en el PDF (`franjaVisible`), ni en la portada compacta.
 */
import type { LandingContext, PasoDeLaPortada, PortadaDelDocumento } from "./types";
import { Editable } from "./inline";
import { TagRow } from "./hero-parts";
import { separarLaFecha, tonosDeLosChipsDeSistemas } from "@/lib/landing/chip-de-estado";

export interface DatosDeLaPortada {
  titulo?: string;
  headline?: string;
  subhead?: string;
  tags: string[];
}

const MARCA_DEL_PASO: Record<PasoDeLaPortada["estado"], string> = { hecho: "✓", actual: "●", pendiente: "○" };

/** ¿Se pinta la franja? Solo editando, fuera del PDF, en la portada entera y con pasos. */
export function franjaVisible({ editable, pdfMode, compacta, pasos }: { editable?: boolean; pdfMode?: boolean; compacta?: boolean; pasos?: readonly PasoDeLaPortada[] }): boolean {
  return !!editable && !pdfMode && !compacta && !!pasos?.length;
}

/** La franja de los pasos: una columna por paso (rótulo en mayúsculas, quién, y cómo está). Hex del motor (`.stl-portada-pasos`). */
export function FranjaDePasos({ pasos }: { pasos: readonly PasoDeLaPortada[] }) {
  return (
    <ol className="stl-portada-pasos" aria-label="Los pasos del diseño">
      {pasos.map((p) => (
        <li
          key={p.n}
          className={`stl-portada-paso stl-portada-paso--${p.estado}${p.aviso ? " stl-portada-paso--aviso" : ""}`}
          aria-current={p.estado === "actual" ? "step" : undefined}
        >
          <span className="stl-portada-paso-rotulo">
            {p.n} · {p.rotulo}
          </span>
          <b className="stl-portada-paso-quien">{p.quien}</b>
          <span className="stl-portada-paso-estado">
            {MARCA_DEL_PASO[p.estado]} {p.detalle}
          </span>
        </li>
      ))}
    </ol>
  );
}

export function PortadaEditorial({
  d,
  set,
  portada,
  ctx,
  editable,
  sectionTitle,
  sectionEyebrow,
  pasos,
}: {
  d: DatosDeLaPortada;
  set: (next: Partial<DatosDeLaPortada>) => void;
  portada: PortadaDelDocumento;
  ctx: LandingContext;
  editable?: boolean;
  sectionTitle?: string;
  sectionEyebrow?: string;
  /** Solo el editor: la franja de pasos, ya armada. */
  pasos?: readonly PasoDeLaPortada[];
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
      {franjaVisible({ editable, pdfMode: ctx.pdfMode, compacta, pasos }) && <FranjaDePasos pasos={pasos!} />}
    </div>
  );
}
