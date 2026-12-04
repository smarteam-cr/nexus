"use client";

/**
 * components/artefactos/FaltaDeLaSeccion.tsx — EL RECUADRO DE LO QUE LE FALTA A UNA SECCIÓN (el diseño de la integración,
 * Elías, 4 dic; lib/landing/lo-que-falta.ts). Va arriba de la sección, solo en el editor: lo que la IA no encontró en las
 * fuentes, y un botón para contarle lo que sabes y regenerar SOLO esa sección (la misma puerta de generar la copia, con
 * `seccion`). El cliente no lo ve: el enlace y el PDF sacan el `__falta` de la data. Lo que escribe la persona queda en
 * las notas de la copia (la próxima regeneración entera lo lee). «Ya lo completé» lo quita sin regenerar, como el aviso de
 * la sección vacía; en una sección propia (una duplicada, `custom:`) la IA no escribe, así que solo se ofrece quitarlo.
 *
 * Vive DENTRO del documento del motor (tema claro siempre, también en modo oscuro), así que sus colores son literales, como
 * el aviso de la sección vacía de LandingView, y no los tokens de la app.
 */
import { useState } from "react";

const AMBAR = { fondo: "#fffbeb", borde: "#f59e0b", texto: "#78350f", boton: "#b45309" } as const;

const PILDORA = {
  fontSize: 12,
  fontWeight: 600,
  color: AMBAR.boton,
  background: "#ffffff",
  border: `1px solid ${AMBAR.borde}`,
  borderRadius: 999,
  padding: "4px 10px",
  whiteSpace: "nowrap",
} as const;

export default function FaltaDeLaSeccion({
  falta,
  ocupado,
  onRegenerar,
  onQuitar,
}: {
  falta: string;
  /** Hay una corrida en curso: no se ofrece otra. */
  ocupado: boolean;
  /** Regenera solo esta sección con lo que escribió la persona (puede venir vacío). Devuelve si arrancó. Sin él (una
   *  sección que la IA no escribe), no se ofrece. */
  onRegenerar?: (contexto: string) => Promise<boolean>;
  /** Quita el aviso sin tocar lo escrito (la persona lo completó a mano). */
  onQuitar?: () => void;
}) {
  const [abierto, setAbierto] = useState(false);
  const [contexto, setContexto] = useState("");
  const [enviando, setEnviando] = useState(false);
  const regenerar = async () => {
    if (!onRegenerar) return;
    setEnviando(true);
    const ok = await onRegenerar(contexto.trim());
    setEnviando(false);
    if (ok) {
      setAbierto(false);
      setContexto("");
    }
  };
  return (
    <div
      role="note"
      style={{
        fontSize: 13,
        color: AMBAR.texto,
        background: AMBAR.fondo,
        border: `1px solid ${AMBAR.borde}`,
        borderRadius: 8,
        padding: "10px 14px",
        marginBottom: 12,
        lineHeight: 1.45,
      }}
    >
      <div style={{ display: "flex", alignItems: "flex-start", gap: 12, flexWrap: "wrap" }}>
        <span style={{ flex: "1 1 260px" }}>
          <strong style={{ fontWeight: 600 }}>Falta · solo lo ve el equipo.</strong> {falta}
        </span>
        {!abierto && (
          <span style={{ display: "inline-flex", gap: 6, flexWrap: "wrap" }}>
            {onRegenerar && (
              <button
                type="button"
                disabled={ocupado}
                onClick={() => setAbierto(true)}
                style={{ ...PILDORA, cursor: ocupado ? "not-allowed" : "pointer", opacity: ocupado ? 0.6 : 1 }}
              >
                Agregar contexto y regenerar
              </button>
            )}
            {onQuitar && (
              <button
                type="button"
                disabled={ocupado}
                onClick={onQuitar}
                title="Quita este aviso sin tocar lo que escribiste en la sección"
                style={{ ...PILDORA, background: "transparent", cursor: ocupado ? "not-allowed" : "pointer", opacity: ocupado ? 0.6 : 1 }}
              >
                Ya lo completé
              </button>
            )}
          </span>
        )}
      </div>
      {abierto && (
        <div style={{ marginTop: 10, display: "flex", flexDirection: "column", gap: 8 }}>
          <label style={{ fontSize: 12, fontWeight: 600 }}>
            Lo que sabes de esto (la IA lo suma a las fuentes y reescribe solo esta sección)
            <textarea
              value={contexto}
              onChange={(e) => setContexto(e.target.value)}
              rows={3}
              maxLength={2000}
              placeholder="Ej.: las facturas las emite el ERP (SAP Business One) y HubSpot solo las muestra."
              style={{
                display: "block",
                width: "100%",
                marginTop: 4,
                fontSize: 13,
                fontWeight: 400,
                color: "#1f2937",
                background: "#ffffff",
                border: `1px solid ${AMBAR.borde}`,
                borderRadius: 6,
                padding: "6px 8px",
                resize: "vertical",
              }}
            />
          </label>
          <p style={{ margin: 0, fontSize: 12 }}>
            Reescribe la sección entera, también lo que corregiste a mano en ella; lo de antes queda en las versiones. Lo que
            escribas queda en las notas de este documento, para las próximas veces.
          </p>
          <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
            <button
              type="button"
              onClick={() => setAbierto(false)}
              style={{ fontSize: 12, fontWeight: 600, color: AMBAR.texto, background: "transparent", border: 0, cursor: "pointer" }}
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={ocupado || enviando}
              onClick={() => void regenerar()}
              style={{
                fontSize: 12,
                fontWeight: 600,
                color: "#ffffff",
                background: AMBAR.boton,
                border: 0,
                borderRadius: 999,
                padding: "6px 12px",
                cursor: ocupado || enviando ? "not-allowed" : "pointer",
                opacity: ocupado || enviando ? 0.6 : 1,
              }}
            >
              {enviando ? "Empezando…" : "Regenerar esta sección"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
