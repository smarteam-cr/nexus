"use client";

/**
 * PIEZA 8 · Preguntas frecuentes: lo que solo algunos necesitan. Cerradas al llegar; cada pregunta es un botón que abre
 * su respuesta. El chevrón gira 180° en 160 ms (sin giro con movimiento reducido).
 *
 * La respuesta cerrada sigue en la página con `hidden="until-found"`: Ctrl+F la encuentra y el navegador la abre
 * (evento `beforematch`), y `aria-controls` siempre apunta a algo que existe. En el servidor sale `hidden` a secas y el
 * efecto la pasa a `until-found`; el envoltorio no lleva relleno ni `display`, para que cerrada no ocupe lugar.
 */
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { FILA_DE_PREGUNTA, TARJETA } from "./medidas";

export interface PreguntaFrecuente {
  pregunta: string;
  respuesta: ReactNode;
}

export default function PreguntasFrecuentes({ preguntas }: { preguntas: readonly PreguntaFrecuente[] }) {
  return (
    <div className={cn(TARJETA, "overflow-hidden")}>
      {preguntas.map((p, i) => (
        <Pregunta key={p.pregunta} {...p} conDivisor={i > 0} />
      ))}
    </div>
  );
}

function Pregunta({ pregunta, respuesta, conDivisor }: PreguntaFrecuente & { conDivisor: boolean }) {
  const [abierta, setAbierta] = useState(false);
  const id = useId();
  const respuestaRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = respuestaRef.current;
    if (!el) return;
    if (!abierta) el.setAttribute("hidden", "until-found");
    const alEncontrarla = () => setAbierta(true);
    el.addEventListener("beforematch", alEncontrarla);
    return () => el.removeEventListener("beforematch", alEncontrarla);
  }, [abierta]);

  return (
    <div className={cn(conDivisor && "border-t border-line")}>
      <h3>
        <button
          type="button"
          aria-expanded={abierta}
          aria-controls={id}
          onClick={() => setAbierta((a) => !a)}
          className={cn(FILA_DE_PREGUNTA, "transition-colors hover:bg-surface-hover")}
        >
          {pregunta}
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
            className={cn(
              "flex-none text-fg-muted transition-transform duration-[160ms] ease-[cubic-bezier(.22,1,.36,1)] motion-reduce:transition-none",
              abierta && "rotate-180",
            )}
          >
            <path d="M6 9l6 6 6-6" />
          </svg>
        </button>
      </h3>
      <div id={id} ref={respuestaRef} hidden={!abierta}>
        <div className="flex flex-col gap-[10px] px-[20px] pb-[18px] text-[13.5px] leading-[20px] text-fg-secondary">{respuesta}</div>
      </div>
    </div>
  );
}
