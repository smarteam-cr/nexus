"use client";

/**
 * components/finanzas/equilibrio/VentanaDeMeses.tsx — las flechas grandes a los dos lados de un gráfico del punto de
 * equilibrio, y debajo, qué meses se están viendo (2026-12-11, Elías: «debería poder verse hacia atrás, ver todo el año
 * anterior y así, como que hayan flechitas o algo»).
 *
 * Las flechas chicas del filtro de fechas corrían la ventana de a un mes y estaban lejos del gráfico: nadie las vio, y
 * un año atrás eran doce clics. Estas corren una ventana entera (`pasoDeLaVentana`) y viven en el propio gráfico; «Mes
 * a mes» y «Contra el gasto» comparten la ventana, así que mover una mueve las dos.
 *
 * Los meses de los que Nexus no tiene libros (antes de enero de 2026) se dicen acá, para que un hueco no se lea como
 * «no se facturó nada» (lib/finanzas/panorama.ts › mesSinLibros).
 */
import type { ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/cn";
import { pasoDeLaVentana, textoDelRango, type RangoDeMeses } from "@/lib/finanzas/panorama";

/** Lo que necesita un gráfico para moverse por los meses: lo arma PuntoDeEquilibrio, una sola vez para los dos. */
export interface NavegacionDeMeses {
  rango: RangoDeMeses;
  puedeIrAtras: boolean;
  puedeIrAdelante: boolean;
  /** Se están trayendo los meses de otro año. */
  cargando: boolean;
  /** Corre la ventana `n` meses (negativo = atrás). */
  onMover: (n: number) => void;
  /** Los meses vistos que ya pasaron sin libros en Nexus. null = ninguno. */
  sinLibros: RangoDeMeses | null;
  /** Vuelve a «12 meses seguidos» desde hoy. undefined = ya se está ahí. */
  onVolverAHoy?: () => void;
}

function Flecha({ lado, paso, disabled, onClick }: { lado: "atras" | "adelante"; paso: number; disabled: boolean; onClick: () => void }) {
  const texto = paso === 1 ? (lado === "atras" ? "Un mes antes" : "Un mes después") : lado === "atras" ? `${paso} meses antes` : `${paso} meses después`;
  return (
    <button
      type="button"
      aria-label={texto}
      title={disabled ? (lado === "atras" ? "No hay meses más viejos para pedir" : "No hay meses más adelante para pedir") : texto}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "flex w-9 shrink-0 items-center justify-center self-stretch rounded-lg border border-line bg-surface text-fg-secondary transition-colors",
        "hover:border-brand hover:bg-surface-hover hover:text-brand focus-visible:outline-2 focus-visible:outline-brand",
        "disabled:cursor-not-allowed disabled:border-dashed disabled:text-fg-muted disabled:opacity-40 disabled:hover:bg-surface",
      )}
    >
      {lado === "atras" ? <ChevronLeft aria-hidden className="h-6 w-6" /> : <ChevronRight aria-hidden className="h-6 w-6" />}
    </button>
  );
}

export default function VentanaDeMeses({ nav, children }: { nav?: NavegacionDeMeses; children: ReactNode }) {
  if (!nav) return <>{children}</>;
  const paso = pasoDeLaVentana(nav.rango);
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-stretch gap-2">
        <Flecha lado="atras" paso={paso} disabled={!nav.puedeIrAtras || nav.cargando} onClick={() => nav.onMover(-paso)} />
        <div className="min-w-0 flex-1">{children}</div>
        <Flecha lado="adelante" paso={paso} disabled={!nav.puedeIrAdelante || nav.cargando} onClick={() => nav.onMover(paso)} />
      </div>
      <p className="flex flex-wrap items-baseline justify-center gap-x-2 gap-y-0.5 text-center text-xs text-fg-muted" aria-live="polite">
        <span>
          Estás viendo <b className="font-semibold text-fg-secondary">{textoDelRango(nav.rango)}</b>
        </span>
        {nav.cargando && <span>· trayendo los meses de otro año…</span>}
        {nav.onVolverAHoy && (
          <button type="button" onClick={nav.onVolverAHoy} className="font-semibold text-brand hover:underline">
            Volver a hoy
          </button>
        )}
      </p>
      {nav.sinLibros && (
        <p className="text-center text-xs leading-[17px] text-fg-muted">
          {textoDelRango(nav.sinLibros)}: Nexus solo tiene lo vendido (y la planilla, donde la hay). La facturación, los cobros y el gasto
          se llevan en Nexus desde enero de 2026; esos meses van sin línea, no en cero.
        </p>
      )}
    </div>
  );
}
