/**
 * PIEZA 1 · La portada de una página informativa: qué es, en una frase grande y dos o tres de cuerpo, y hasta tres cifras
 * que salen del código (nunca escritas a mano). El degradado es el del hero del sistema: es el único de la página.
 */
import type { ReactNode } from "react";
import Cifra, { type DatoDeCifra } from "./Cifra";
import { CAJA_DE_LA_PORTADA, CIFRAS_DE_LA_PORTADA, COLUMNAS_DE_CIFRAS, ROTULO_DE_LA_PORTADA, TEXTO_DE_LA_PORTADA } from "./medidas";

export default function Portada({
  id,
  rotulo,
  titulo,
  children,
  cifras = [],
}: {
  /** El id del título. */
  id: string;
  /** El rótulo de arriba («Qué es»); se ve en mayúscula. */
  rotulo: string;
  titulo: string;
  /** El cuerpo: dos o tres frases. */
  children: ReactNode;
  cifras?: readonly [DatoDeCifra?, DatoDeCifra?, DatoDeCifra?];
}) {
  const conCifras = cifras.filter((c): c is DatoDeCifra => !!c);
  return (
    <section aria-labelledby={id} className={CAJA_DE_LA_PORTADA}>
      <div className={TEXTO_DE_LA_PORTADA}>
        <p className={ROTULO_DE_LA_PORTADA}>{rotulo}</p>
        <h2 id={id} className="text-[24px] leading-[31px] font-semibold tracking-[-0.015em] text-fg-title">
          {titulo}
        </h2>
        <p className="max-w-[680px] text-[14.5px] leading-[22px] text-fg-secondary">{children}</p>
      </div>
      {conCifras.length > 0 && (
        <dl className={`${CIFRAS_DE_LA_PORTADA} ${COLUMNAS_DE_CIFRAS[conCifras.length]}`}>
          {conCifras.map((c) => (
            <Cifra key={c.texto} {...c} className="gap-[4px]" />
          ))}
        </dl>
      )}
    </section>
  );
}
