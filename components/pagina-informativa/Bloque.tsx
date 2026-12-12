/**
 * Un bloque de una página informativa: su título (h2) y, al lado, una nota corta opcional; debajo, lo que lleva.
 */
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { CABEZA_DE_BLOQUE, NOTA_DE_BLOQUE, TITULO_DE_BLOQUE } from "./medidas";

export default function Bloque({
  id,
  titulo,
  nota,
  children,
  className,
}: {
  /** El id del título, para que el bloque se anuncie con él. */
  id: string;
  titulo: string;
  nota?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section aria-labelledby={id} className={cn("flex flex-col gap-[14px]", className)}>
      <div className={CABEZA_DE_BLOQUE}>
        <h2 id={id} className={TITULO_DE_BLOQUE}>
          {titulo}
        </h2>
        {nota && <p className={NOTA_DE_BLOQUE}>{nota}</p>}
      </div>
      {children}
    </section>
  );
}
