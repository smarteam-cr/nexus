/**
 * components/landing/diseno-integracion/DiagramaSvg.tsx — EL DIBUJO de un diagrama del diseño de la integración: la
 * geometría de `lib/diseno-integracion/diagramas.ts` como SVG. Sin estado, sin efectos y sin `"use client"`: el mismo
 * dibujo sale en el editor, en el enlace del cliente y en el PDF (Puppeteer no espera a ningún JS).
 *
 * Colores LITERALES del motor de documentos (ARCHITECTURE §1-WEB: un documento nunca cambia entre claro y oscuro).
 */
import type { FC } from "react";
import type { Caja, EstadoDelCamino, Geometria, Tono } from "@/lib/diseno-integracion/diagramas";

const TONOS: Record<Tono, { fondo: string; borde: string; texto: string; numero: string }> = {
  persona: { fondo: "#FFFFFF", borde: "#051849", texto: "#051849", numero: "#E8481C" },
  hubspot: { fondo: "#FDEBE5", borde: "#E0562F", texto: "#051849", numero: "#E8481C" },
  centro: { fondo: "#051849", borde: "#E0562F", texto: "#FFFFFF", numero: "#E8481C" },
  "sistema-1": { fondo: "#E3F3F0", borde: "#127A6C", texto: "#051849", numero: "#E8481C" },
  "sistema-2": { fondo: "#E7EDFB", borde: "#2F5FD0", texto: "#051849", numero: "#E8481C" },
  "sistema-3": { fondo: "#FDF1DC", borde: "#9A5B00", texto: "#051849", numero: "#E8481C" },
  "sistema-4": { fondo: "#E6F4EA", borde: "#2E7D4F", texto: "#051849", numero: "#E8481C" },
  "sistema-5": { fondo: "#EEF1F6", borde: "#4A5A7A", texto: "#051849", numero: "#E8481C" },
  neutro: { fondo: "#FFFFFF", borde: "#051849", texto: "#051849", numero: "#E8481C" },
};

export const COLOR_DEL_CAMINO: Record<EstadoDelCamino, string> = {
  ok: "#3B4668",
  roto: "#B42318",
  "a-medias": "#9A5B00",
  vuelta: "#0B58D3",
};

export const colorDelTono = (t: Tono) => TONOS[t];

const LETRA = "'Plus Jakarta Sans', system-ui, 'Segoe UI', sans-serif";
const CODIGO = "'JetBrains Mono', ui-monospace, Menlo, monospace";

/** Las líneas de una caja, centradas en alto: las del título (la primera, o las dos de un título largo) en negrita. */
function TextoDeLaCaja({ c }: { c: Caja }) {
  const t = TONOS[c.tono];
  const alto = 17;
  const titulo = c.titulo ?? 1;
  const y0 = c.y + c.h / 2 - ((c.lineas.length - 1) * alto) / 2 + 5;
  const centrado = c.tono !== "centro" && !c.codigo?.length;
  const x = centrado ? c.x + c.w / 2 : c.x + 14;
  return (
    <>
      {c.lineas.map((l, i) => (
        <text
          key={i}
          x={x}
          y={y0 + i * alto}
          textAnchor={centrado ? "middle" : "start"}
          fontFamily={c.codigo?.includes(i) ? CODIGO : LETRA}
          fontSize={i < titulo ? 13.5 : c.codigo?.includes(i) ? 11.5 : 12}
          fontWeight={i < titulo ? 700 : 400}
          fill={i < titulo || c.tono === "centro" ? t.texto : "#3B4668"}
        >
          {l}
        </text>
      ))}
    </>
  );
}

export const DiagramaSvg: FC<{ g: Geometria; titulo: string; idMarcador: string }> = ({ g, titulo, idMarcador }) => {
  if (!g.cajas.length) return null;
  const estados: EstadoDelCamino[] = ["ok", "roto", "a-medias", "vuelta"];
  return (
    <svg viewBox={`0 0 ${g.ancho} ${g.alto}`} width={g.ancho} height={g.alto} role="img" aria-label={titulo} style={{ display: "block" }}>
      {/* El ancho lo decide el CSS (`.stl-di-lienzo svg`): en pantalla, el natural con desplazamiento de lado en su lienzo;
          en el PDF, el de la hoja. */}
      <defs>
        {estados.map((e) => (
          <marker key={e} id={`${idMarcador}-${e}`} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M0,0 L10,5 L0,10 z" fill={COLOR_DEL_CAMINO[e]} />
          </marker>
        ))}
      </defs>
      {g.bandas.map((b, i) => (
        <rect key={`b${i}`} x={b.x} y={b.y} width={b.w} height={b.h} rx={12} fill={b.hubspot ? "#FFF8F5" : "#F7F9FC"} stroke={b.hubspot ? "#F6DED5" : "#E3E8F1"} />
      ))}
      {g.lineas.map((l, i) => (
        <polyline
          key={`l${i}`}
          points={l.puntos.map((p) => `${p.x},${p.y}`).join(" ")}
          fill="none"
          stroke={COLOR_DEL_CAMINO[l.estado]}
          strokeWidth={l.flecha ? 1.8 : 1.4}
          strokeDasharray={l.punteada ? (l.estado === "vuelta" ? "3 5" : "6 5") : undefined}
          strokeLinejoin="round"
          markerEnd={l.flecha ? `url(#${idMarcador}-${l.estado})` : undefined}
        />
      ))}
      {g.cajas.map((c) => {
        const t = TONOS[c.tono];
        return (
          <g key={c.id}>
            <rect x={c.x} y={c.y} width={c.w} height={c.h} rx={10} fill={t.fondo} stroke={t.borde} strokeWidth={c.tono === "centro" ? 2 : 1.5} strokeDasharray={c.punteada ? "5 3" : undefined} />
            <TextoDeLaCaja c={c} />
            {c.numero ? (
              <g>
                <circle cx={c.x + 6} cy={c.y + 6} r={10} fill={t.numero} />
                <text x={c.x + 6} y={c.y + 10} textAnchor="middle" fontFamily={LETRA} fontSize={11} fontWeight={700} fill="#FFFFFF">
                  {c.numero}
                </text>
              </g>
            ) : null}
          </g>
        );
      })}
      {g.rotulos.map((r, i) => (
        <text
          key={`r${i}`}
          x={r.x}
          y={r.y}
          textAnchor={r.ancla}
          fontFamily={LETRA}
          fontSize={r.tipo === "zona" ? 11 : r.tipo === "cardinalidad" ? 12 : 12}
          fontWeight={r.tipo === "zona" || r.tipo === "cardinalidad" || (r.estado && r.estado !== "ok") ? 700 : 400}
          letterSpacing={r.tipo === "zona" ? 0.8 : undefined}
          fill={r.tipo === "cardinalidad" ? "#0B58D3" : r.tipo === "zona" ? "#5F6A88" : r.estado && r.estado !== "ok" ? COLOR_DEL_CAMINO[r.estado] : r.tipo === "mensaje" ? "#051849" : "#5F6A88"}
          stroke="#FFFFFF"
          strokeWidth={r.tipo === "zona" ? 0 : 3}
          paintOrder="stroke"
        >
          {r.texto}
        </text>
      ))}
    </svg>
  );
};

/** La leyenda de colores por sistema (va arriba del diagrama de la historia y de la secuencia). */
export const LeyendaDeSistemas: FC<{ g: Geometria }> = ({ g }) => {
  if (g.leyenda.length < 2) return null;
  return (
    <div className="stl-di-leyenda">
      {g.leyenda.map((l) => {
        const t = TONOS[l.tono];
        return (
          <span key={l.sistema} className="stl-di-leyenda-item">
            <i style={{ background: t.fondo, borderColor: t.borde }} />
            {l.sistema}
          </span>
        );
      })}
    </div>
  );
};
