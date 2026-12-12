/**
 * PIEZA 2 · Lo que la persona hace, en orden: una tarjeta por paso con su número en un círculo. Lo que se toca en la
 * pantalla va en negrita (<Fuerte>). Debajo, si hace falta, una nota con ícono (<PieDeLosPasos>).
 */
import type { ReactNode } from "react";
import type { IconoInformativo } from "@/lib/ui/iconos-informativos";
import Icono from "./Icono";
import { CIRCULO_DEL_PASO, GRILLA_DE_PASOS, TARJETA_DE_PASO } from "./medidas";

export default function PasosNumerados({ pasos }: { pasos: readonly ReactNode[] }) {
  return (
    <ol className={GRILLA_DE_PASOS}>
      {pasos.map((paso, i) => (
        <li key={i} className={TARJETA_DE_PASO}>
          <span aria-hidden="true" className={CIRCULO_DEL_PASO}>
            {i + 1}
          </span>
          <p className="mt-[4px] text-[14px] leading-[21px] text-fg-secondary">{paso}</p>
        </li>
      ))}
    </ol>
  );
}

/** Lo que se toca en la pantalla, dentro de un paso. */
export function Fuerte({ children }: { children: ReactNode }) {
  return <strong className="font-semibold text-fg">{children}</strong>;
}

/** Una nota corta debajo de los pasos, con su ícono. */
export function PieDeLosPasos({ icono, children }: { icono: IconoInformativo; children: ReactNode }) {
  return (
    <p className="flex items-center gap-[8px] text-[13px] leading-[19px] text-fg-muted">
      <Icono nombre={icono} tamano={16} className="flex-none" />
      {children}
    </p>
  );
}
