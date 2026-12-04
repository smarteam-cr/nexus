"use client";

/**
 * components/landing/diseno-integracion/PestanasDeLaVista.tsx — las dos pestañas de un documento con vistas («Para el
 * negocio» / «Para quien integra»), arriba del documento. Las usan el editor del CSE y el enlace del cliente; el PDF no
 * las lleva (pinta las dos vistas una detrás de la otra). Es parte del documento: clases `.stl-di-*` con los colores
 * literales del motor, no tokens de la app (por eso no es el `<Tabs>` de components/ui, que usa los tokens).
 *
 * El patrón de pestañas (WAI-ARIA, el mismo que `<Tabs>`): solo la elegida entra en el orden del Tab, las flechas
 * izquierda/derecha (e Inicio/Fin) cambian de pestaña y le pasan el foco, y cada pestaña controla el panel de abajo
 * (`idDelPanel`: quien la usa le pone ese id y `role="tabpanel"` al documento, con `idDeLaPestana`).
 */
import { useRef, type KeyboardEvent } from "react";
import { VISTAS, type Vista } from "@/lib/diseno-integracion/vistas";

/** El id de la pestaña de una vista: el panel lo nombra en su `aria-labelledby`. */
export const idDeLaPestana = (idDelPanel: string, v: Vista) => `${idDelPanel}-${v}`;

export function PestanasDeLaVista({ vista, onCambio, idDelPanel }: { vista: Vista; onCambio: (v: Vista) => void; idDelPanel: string }) {
  const botones = useRef(new Map<Vista, HTMLButtonElement>());
  const ir = (v: Vista) => {
    onCambio(v);
    botones.current.get(v)?.focus();
  };
  const alTeclado = (e: KeyboardEvent<HTMLDivElement>) => {
    const i = VISTAS.findIndex((v) => v.id === vista);
    const destino =
      e.key === "ArrowRight" ? VISTAS[(i + 1) % VISTAS.length]
      : e.key === "ArrowLeft" ? VISTAS[(i - 1 + VISTAS.length) % VISTAS.length]
      : e.key === "Home" ? VISTAS[0]
      : e.key === "End" ? VISTAS[VISTAS.length - 1]
      : null;
    if (!destino) return;
    e.preventDefault();
    ir(destino.id);
  };
  return (
    <div className="stl">
      <div className="stl-di-vistas" role="tablist" aria-label="Vista del documento" onKeyDown={alTeclado}>
        {VISTAS.map((v) => {
          const activa = vista === v.id;
          return (
            <button
              key={v.id}
              ref={(el) => {
                if (el) botones.current.set(v.id, el);
                else botones.current.delete(v.id);
              }}
              id={idDeLaPestana(idDelPanel, v.id)}
              type="button"
              role="tab"
              aria-selected={activa}
              aria-controls={idDelPanel}
              tabIndex={activa ? 0 : -1}
              className={`stl-di-vista${activa ? " stl-di-vista--activa" : ""}`}
              onClick={() => onCambio(v.id)}
            >
              {v.nombre}
              <small>{v.paraQuien}</small>
            </button>
          );
        })}
      </div>
    </div>
  );
}
