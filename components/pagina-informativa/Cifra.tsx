/**
 * Una cifra grande y liviana con su texto debajo (sistema: `numero` 34/300 en brand-ink, cifras tabulares). Va dentro
 * de un <dl>: el texto es el término y la cifra su valor, aunque la cifra se vea arriba.
 */
import { cn } from "@/lib/cn";

export interface DatoDeCifra {
  valor: string | number;
  texto: string;
}

export default function Cifra({ valor, texto, className }: DatoDeCifra & { className?: string }) {
  return (
    <div className={cn("flex flex-col", className)}>
      <dt className="order-2 text-[12.5px] leading-[17px] text-fg-secondary">{texto}</dt>
      <dd className="order-1 text-[34px] leading-[38px] font-light tracking-[-0.02em] text-brand-ink tabular-nums">{valor}</dd>
    </div>
  );
}
