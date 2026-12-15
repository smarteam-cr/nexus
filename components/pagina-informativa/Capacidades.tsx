/**
 * PIEZA 3 · Qué puede hacer: una tarjeta con ícono por cada cosa que hace, agrupadas por lo que le importa a quien lee.
 * El tono dice si solo lee (azul, como lo activo del sistema) o si cambia algo y pide aprobación antes (ámbar: atención).
 * El tono va siempre con una palabra: el subtítulo del grupo lo dice («Solo lee…», «Guarda…»).
 *
 * Una tarjeta puede llevar, debajo del texto, una nota corta (quién la puede usar) y ejemplos de cómo se le pide (la
 * pestaña «Finanzas» del conector, 2026-12-15): el resto de la tarjeta no cambia.
 */
import type { ReactNode } from "react";
import type { IconoInformativo } from "@/lib/ui/iconos-informativos";
import { cn } from "@/lib/cn";
import Icono from "./Icono";
import {
  CAJA_DE_EJEMPLOS,
  CASILLA_DEL_ICONO,
  GRILLA_DE_TARJETAS,
  NOTA_DE_TARJETA,
  ROTULO_DE_EJEMPLOS,
  SUBTITULO_DE_GRUPO,
  TARJETA_DE_CAPACIDAD,
  TEXTO_DE_TARJETA,
  TITULO_DE_TARJETA,
} from "./medidas";

export type TonoDeCapacidad = "lee" | "guarda";

const TONO: Record<TonoDeCapacidad, { casilla: string; marca: string; icono: IconoInformativo }> = {
  lee: { casilla: "bg-info-surface text-brand", marca: "text-brand", icono: "ojo" },
  guarda: { casilla: "bg-warn-surface text-warn-ink", marca: "text-warn-ink", icono: "escudo" },
};

/** Un grupo: su subtítulo con el ícono del tono y la grilla de tarjetas. */
export function GrupoDeCapacidades({
  tono,
  titulo,
  children,
  className,
}: {
  tono: TonoDeCapacidad;
  titulo: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col gap-[14px]", className)}>
      <p className={SUBTITULO_DE_GRUPO}>
        <Icono nombre={TONO[tono].icono} tamano={16} className={cn("flex-none", TONO[tono].marca)} />
        {titulo}
      </p>
      <ul className={GRILLA_DE_TARJETAS}>{children}</ul>
    </div>
  );
}

/** Una cosa que hace. `nombres` son los nombres con que la ven otros (las herramientas en Claude), en etiquetas. */
export function TarjetaDeCapacidad({
  tono,
  icono,
  titulo,
  texto,
  nombres = [],
  rotuloDeNombres,
  nota,
  ejemplos = [],
  rotuloDeEjemplos = "Pregúntale, por ejemplo:",
}: {
  tono: TonoDeCapacidad;
  icono: IconoInformativo;
  titulo: string;
  texto: ReactNode;
  nombres?: readonly string[];
  rotuloDeNombres?: string;
  /** Una línea corta debajo del texto (p. ej., quién la puede usar). */
  nota?: ReactNode;
  /** Cómo se le pide, con las palabras de quien la usa. */
  ejemplos?: readonly string[];
  rotuloDeEjemplos?: string;
}) {
  return (
    <li className={TARJETA_DE_CAPACIDAD}>
      <div className="flex items-center gap-[12px]">
        <span className={cn(CASILLA_DEL_ICONO, TONO[tono].casilla)}>
          <Icono nombre={icono} />
        </span>
        <h3 className={TITULO_DE_TARJETA}>{titulo}</h3>
      </div>
      <p className={TEXTO_DE_TARJETA}>{texto}</p>
      {nota && <p className={NOTA_DE_TARJETA}>{nota}</p>}
      {ejemplos.length > 0 && (
        <div className={CAJA_DE_EJEMPLOS}>
          <p className={ROTULO_DE_EJEMPLOS}>{rotuloDeEjemplos}</p>
          <ul className="flex flex-col gap-[4px]">
            {ejemplos.map((e) => (
              <li key={e} className="text-[13px] leading-[19px] text-fg">
                «{e}»
              </li>
            ))}
          </ul>
        </div>
      )}
      {nombres.length > 0 && (
        <div className="mt-auto flex flex-wrap items-center gap-[6px]">
          {rotuloDeNombres && <span className="text-[11.5px] text-fg-muted">{rotuloDeNombres}</span>}
          {nombres.map((n) => (
            <span
              key={n}
              className="inline-flex items-center rounded-full bg-surface-hover px-[8px] py-[2px] font-mono text-[11.5px] leading-[16px] font-medium text-fg-secondary"
            >
              {n}
            </span>
          ))}
        </div>
      )}
    </li>
  );
}
