"use client";

/**
 * components/landing/selector-del-motor.tsx — el select del EDITOR de un documento (2026-12-02).
 *
 * Es `<Selector>` (components/ui) con otro botón: el panel es el MISMO (`PanelDeOpciones`, buscador, grupos, marcas,
 * teclado) y la mecánica de abrir y cerrar también (`usePanelFlotante`). Lo único propio es el botón, que es una
 * píldora del motor (`.stl-inv-recur`): el documento es tema claro con hex literal y nunca flipea, así que un botón
 * con los tokens de la app se vería oscuro sobre la hoja blanca en modo oscuro.
 *
 * Solo existe en edición: en la vista del cliente y en el PDF no se monta (el cliente lee el valor, no lo elige).
 */
import { PanelDeOpciones, type OpcionDeLista } from "@/components/ui/PanelDeOpciones";
import { usePanelFlotante } from "@/components/ui/usePanelFlotante";

export function SelectorDelMotor({
  opciones,
  valor,
  onElegir,
  etiqueta,
  placeholder = "— elegir —",
  minimoParaBuscar = 8,
}: {
  opciones: OpcionDeLista[];
  valor: string;
  onElegir: (value: string) => void;
  /** El `aria-label` del botón y de la lista. */
  etiqueta: string;
  placeholder?: string;
  minimoParaBuscar?: number;
}) {
  const { abierto, setAbierto, alternar, pos, rootRef, btnRef, panelRef } = usePanelFlotante({
    selectorDeItems: '[role="option"]:not([disabled])',
  });
  const elegida = opciones.find((o) => o.value === valor);
  return (
    <div ref={rootRef} className="stl-sel">
      <button
        ref={btnRef}
        type="button"
        className="stl-inv-recur stl-sel-btn"
        aria-haspopup="listbox"
        aria-expanded={abierto}
        aria-label={etiqueta}
        title={etiqueta}
        onClick={alternar}
      >
        {elegida?.label ?? placeholder}
        <span aria-hidden="true" className="stl-sel-flecha">▾</span>
      </button>
      {abierto && pos && (
        <PanelDeOpciones
          panelRef={panelRef}
          pos={pos}
          etiqueta={etiqueta}
          opciones={opciones}
          seleccion={elegida ? [elegida.value] : []}
          conBuscador={opciones.length >= minimoParaBuscar}
          placeholderBusqueda="Buscar…"
          onElegir={(o) => {
            onElegir(o.value);
            setAbierto(false);
            btnRef.current?.focus();
          }}
          ancho={240}
        />
      )}
    </div>
  );
}
