/**
 * PIEZA 4 · Lo que no hace: los límites que el código garantiza, dichos de una vez. Nunca una promesa de algo que viene.
 * Neutro y no rojo: no es un error, es cómo funciona.
 */
import type { ReactNode } from "react";
import { CIRCULO_DEL_NO, GRILLA_DE_LO_QUE_NO_HACE, TARJETA_DE_LO_QUE_NO_HACE, TITULO_DE_BLOQUE } from "./medidas";

export default function LoQueNoHace({
  id,
  titulo = "Lo que no hace",
  items,
}: {
  id: string;
  titulo?: string;
  items: readonly ReactNode[];
}) {
  return (
    <section aria-labelledby={id} className={TARJETA_DE_LO_QUE_NO_HACE}>
      <h2 id={id} className={TITULO_DE_BLOQUE}>
        {titulo}
      </h2>
      <ul className={GRILLA_DE_LO_QUE_NO_HACE}>
        {items.map((item, i) => (
          <li key={i} className="flex items-center gap-[10px] text-[14px] leading-[21px] text-fg">
            <span aria-hidden="true" className={CIRCULO_DEL_NO}>
              ✕
            </span>
            {item}
          </li>
        ))}
      </ul>
    </section>
  );
}
