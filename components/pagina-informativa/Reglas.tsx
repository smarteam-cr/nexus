/**
 * PIEZA 5 · Las reglas: cómo se comporta y por qué se puede confiar. Una tarjeta por regla, con ícono neutro (una regla
 * no es una sugerencia ni un riesgo). La regla que trae números los muestra como cifras (<ReglaConCifras>), y sus valores
 * salen de las constantes del código.
 */
import type { ReactNode } from "react";
import type { IconoInformativo } from "@/lib/ui/iconos-informativos";
import { cn } from "@/lib/cn";
import Cifra, { type DatoDeCifra } from "./Cifra";
import Icono from "./Icono";
import {
  CAJA_DE_CIFRA_DE_REGLA,
  CASILLA_NEUTRA,
  GRILLA_DE_CIFRAS_DE_REGLA,
  GRILLA_DE_REGLAS,
  TARJETA_DE_REGLA,
  TARJETA_DE_REGLA_CON_CIFRAS,
  TEXTO_DE_TARJETA,
  TITULO_DE_TARJETA,
} from "./medidas";

/** La grilla de las tarjetas de regla (dos columnas en una pantalla normal). */
export function ListaDeReglas({ children }: { children: ReactNode }) {
  return <ul className={GRILLA_DE_REGLAS}>{children}</ul>;
}

export function TarjetaDeRegla({ icono, titulo, children }: { icono: IconoInformativo; titulo: string; children: ReactNode }) {
  return (
    <li className={TARJETA_DE_REGLA}>
      <span className={CASILLA_NEUTRA}>
        <Icono nombre={icono} />
      </span>
      <div className="flex flex-col gap-[4px]">
        <h3 className={TITULO_DE_TARJETA}>{titulo}</h3>
        <p className={TEXTO_DE_TARJETA}>{children}</p>
      </div>
    </li>
  );
}

/** Una regla con números: la tarjeta a todo el ancho, las cifras en cajas y el texto debajo. */
export function ReglaConCifras({
  icono,
  titulo,
  cifras,
  children,
}: {
  icono: IconoInformativo;
  titulo: string;
  cifras: readonly DatoDeCifra[];
  children: ReactNode;
}) {
  return (
    <div className={TARJETA_DE_REGLA_CON_CIFRAS}>
      <div className="flex items-center gap-[14px]">
        <span className={CASILLA_NEUTRA}>
          <Icono nombre={icono} />
        </span>
        <h3 className={TITULO_DE_TARJETA}>{titulo}</h3>
      </div>
      <dl className={GRILLA_DE_CIFRAS_DE_REGLA}>
        {cifras.map((c) => (
          <Cifra key={c.texto} {...c} className={cn("gap-[2px]", CAJA_DE_CIFRA_DE_REGLA)} />
        ))}
      </dl>
      <p className={TEXTO_DE_TARJETA}>{children}</p>
    </div>
  );
}
