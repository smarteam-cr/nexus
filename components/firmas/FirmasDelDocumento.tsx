"use client";

/**
 * components/firmas/FirmasDelDocumento.tsx — las tres firmas de un documento, sin candados (lib/firmas/firmas.ts): CSE,
 * Técnica y Validado. Cada una dice quién y cuándo, lo que aceptó que faltaba, y si se cayó porque el documento cambió
 * después. Firmar es un botón que dice lo que significa; si falta algo, se acepta en un clic y queda escrito.
 *
 * Se vuelve a leer cuando cambia el documento (`cambio`): así una firma que se cayó se ve caída sin recargar. Lo leído se
 * avisa hacia arriba (`onFirmas`, `onFranja`): el workspace arma con eso la franja de pasos de la portada del editor.
 */
import { useCallback, useEffect, useState } from "react";
import { Button, ConfirmDialog } from "@/components/ui";
import { useToast } from "@/components/ui/Toast";
import { cn } from "@/lib/cn";
import {
  LO_QUE_SIGNIFICA_FIRMAR,
  loQueFaltaAlFirmar,
  PAPELES,
  type EstadoDeLaFirma,
  type PapelDeLaFirma,
} from "@/lib/firmas/firmas";
import type { DatosDeLaFranja } from "@/lib/diseno-integracion/pasos-de-la-portada";

const fecha = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString("es", { day: "numeric", month: "short" });
};

interface Respuesta {
  firmas?: EstadoDeLaFirma[];
  puede?: Partial<Record<PapelDeLaFirma, boolean>>;
  falta?: string[];
  error?: string;
  franja?: DatosDeLaFranja | null;
}

export default function FirmasDelDocumento({
  projectId,
  canvasId,
  hizoElRecorrido,
  cambio,
  onFirmas,
  onFranja,
}: {
  projectId: string;
  canvasId: string;
  /** ¿Quien mira recorrió el documento en esta visita? Si no, al firmar lo acepta. */
  hizoElRecorrido: boolean;
  /** Cualquier valor que cambie cuando cambia el documento. */
  cambio: unknown;
  /** Cada vez que cambian las firmas (al leer y al firmar). Conviene pasar un `setState`: estable. */
  onFirmas?: (firmas: EstadoDeLaFirma[]) => void;
  /** Lo que el servidor juntó para la franja de pasos (solo al leer). */
  onFranja?: (franja: DatosDeLaFranja | null) => void;
}) {
  const url = `/api/projects/${projectId}/artefactos/${canvasId}/firmas`;
  const toast = useToast();
  const [firmas, setFirmas] = useState<EstadoDeLaFirma[]>([]);
  const [puede, setPuede] = useState<Partial<Record<PapelDeLaFirma, boolean>>>({});
  const [porFirmar, setPorFirmar] = useState<{ papel: PapelDeLaFirma; falta: string[] } | null>(null);

  const leer = useCallback(
    () =>
      fetch(url)
        .then((r) => (r.ok ? r.json() : null) as Promise<Respuesta | null>)
        .then((j) => {
          if (!j?.firmas) return;
          setFirmas(j.firmas);
          setPuede(j.puede ?? {});
          onFranja?.(j.franja ?? null);
        })
        .catch(() => {}),
    [url, onFranja],
  );
  useEffect(() => {
    onFirmas?.(firmas);
  }, [firmas, onFirmas]);
  // Al abrir y cuando cambia el documento (con un respiro: una edición escribe en varios pasos).
  useEffect(() => {
    const t = window.setTimeout(() => void leer(), 800);
    return () => window.clearTimeout(t);
  }, [leer, cambio]);

  const firmar = async (papel: PapelDeLaFirma, aceptado: string[]) => {
    const r = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ papel, aceptado, recorrido: hizoElRecorrido }),
    }).catch(() => null);
    const j = (await r?.json().catch(() => null)) as Respuesta | null;
    if (r?.status === 409 && j?.falta) {
      if (j.firmas) setFirmas(j.firmas);
      setPorFirmar({ papel, falta: j.falta });
      toast.info("Cambió lo que falta para firmar. Revísalo.");
      return;
    }
    if (!r?.ok || !j?.firmas) {
      toast.error(j?.error ?? "No se pudo firmar. Inténtalo de nuevo.");
      return;
    }
    setFirmas(j.firmas);
    toast.success("Firmado.");
  };

  const alFirmar = (papel: PapelDeLaFirma) => {
    const falta = loQueFaltaAlFirmar(papel, firmas, hizoElRecorrido);
    if (falta.length) setPorFirmar({ papel, falta });
    else void firmar(papel, []);
  };

  if (!firmas.length) return null;

  return (
    <section className="rounded-lg border border-line bg-surface px-3 py-2.5" aria-labelledby={`firmas-${canvasId}`}>
      <h2 id={`firmas-${canvasId}`} className="text-sm font-semibold text-fg">
        Firmas
      </h2>
      <ul className="mt-2 grid gap-2 md:grid-cols-3">
        {PAPELES.map((p) => {
          const e = firmas.find((x) => x.papel === p.id);
          const f = e?.firma ?? null;
          return (
            <li key={p.id} className="flex flex-col gap-1 rounded-md border border-line bg-surface-muted px-3 py-2 text-xs">
              <span className="flex items-baseline justify-between gap-2">
                <span className="font-semibold text-fg">{p.nombre}</span>
                <span
                  className={cn(
                    "rounded-full px-2 py-0.5 text-[11px] font-medium",
                    e?.vigente ? "bg-success-surface text-success-ink" : f ? "bg-warn-surface text-warn-ink" : "text-fg-muted",
                  )}
                >
                  {e?.vigente ? "Firmado" : f ? "Se cayó" : "Sin firmar"}
                </span>
              </span>
              <span className="text-fg-muted">{p.quien}</span>
              {f && (
                <span className="text-fg-secondary">
                  {f.por} · {fecha(f.en)}
                  {!e?.vigente && ". El documento cambió después: ya no vale, vuelve a firmar."}
                </span>
              )}
              {f && f.sinCumplir.length > 0 && (
                <ul className="space-y-0.5 text-warn-ink">
                  {f.sinCumplir.map((s) => (
                    <li key={s}>{s}</li>
                  ))}
                </ul>
              )}
              {puede[p.id] && !e?.vigente && (
                <Button size="xs" variant="secondary" className="mt-1 h-auto whitespace-normal text-left" onClick={() => alFirmar(p.id)}>
                  {LO_QUE_SIGNIFICA_FIRMAR}
                </Button>
              )}
            </li>
          );
        })}
      </ul>
      <ConfirmDialog
        open={!!porFirmar}
        title="¿Firmas así?"
        description={
          <span className="block space-y-2">
            <span className="block">Puedes firmar igual. Queda escrito en tu firma, a la vista de todos:</span>
            <span className="block space-y-1">
              {porFirmar?.falta.map((s) => (
                <span key={s} className="block font-medium text-fg">
                  {s}
                </span>
              ))}
            </span>
          </span>
        }
        confirmLabel="Firmar así"
        onCancel={() => setPorFirmar(null)}
        onConfirm={async () => {
          const p = porFirmar;
          setPorFirmar(null);
          if (p) await firmar(p.papel, p.falta);
        }}
      />
    </section>
  );
}
