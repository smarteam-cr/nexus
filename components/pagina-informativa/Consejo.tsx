/**
 * PIEZA 7 · Un consejo: un atajo que conviene saber, con su enlace. Uno por página como mucho. Se distingue del aviso
 * (PIEZA 6, el <Alert variant="info"> de components/ui) por el rayo y porque el texto va en fg.
 */
import type { ReactNode } from "react";
import Icono from "./Icono";
import { CAJA_DEL_CONSEJO } from "./medidas";

export default function Consejo({ children }: { children: ReactNode }) {
  return (
    <p className={CAJA_DEL_CONSEJO}>
      <Icono nombre="rayo" className="mt-[1px] flex-none text-brand" />
      <span>{children}</span>
    </p>
  );
}

/** El enlace dentro de un consejo o de una regla. */
export const ENLACE_INFORMATIVO = "font-semibold text-brand hover:underline";
