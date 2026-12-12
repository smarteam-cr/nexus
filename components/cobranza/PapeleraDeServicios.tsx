"use client";

/**
 * La papelera de proyectos de cobro (2026-12-11, cambio 4 de Finanzas). Solo la ve un SUPER_ADMIN; el permiso de verdad
 * lo exigen las rutas (`guardSupervisionFinanzas`). La regla de qué puede ir vive en lib/cobranza/papelera.ts.
 */
import { useCallback, useEffect, useState } from "react";
import { Alert, Button, Field, Modal, Textarea } from "@/components/ui";
import { useToast } from "@/components/ui/Toast";
import { fetchJson, ApiError } from "@/lib/api/fetch-json";
import type { ServicioEnPapeleraDTO } from "@/lib/cobranza/papelera-server";
import { MOTIVO_PAPELERA_MIN } from "@/lib/cobranza/papelera";
import { fmtFecha, fmtMonto } from "./format";

/** El diálogo de «Mandar a la papelera», siempre con el porqué. */
export function MandarALaPapeleraDialog({
  servicio,
  onClose,
  onListo,
}: {
  servicio: { id: string; nombre: string; cobros: number } | null;
  onClose: () => void;
  onListo: () => void;
}) {
  const toast = useToast();
  const [motivo, setMotivo] = useState("");
  const [enviando, setEnviando] = useState(false);
  const corto = motivo.trim().length < MOTIVO_PAPELERA_MIN;

  async function mandar() {
    if (!servicio || corto) return;
    setEnviando(true);
    try {
      await fetchJson(`/api/cobranza/servicios/${servicio.id}/papelera`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ motivo }),
      });
      toast.success("Se fue a la papelera: ya no cuenta en ningún número. Lo puedes restaurar desde la cuenta.");
      setMotivo("");
      onListo();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "No se pudo mandar a la papelera.");
    } finally {
      setEnviando(false);
    }
  }

  return (
    <Modal
      open={servicio !== null}
      onClose={onClose}
      title="¿Mandar este proyecto a la papelera?"
      description={
        servicio
          ? `«${servicio.nombre}»${servicio.cobros ? ` y sus ${servicio.cobros} cobro(s)` : ""} dejan de contar en el punto de equilibrio, la cola, las alertas y la proyección. Queda guardado para restaurarlo.`
          : undefined
      }
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={enviando}>
            Cancelar
          </Button>
          <Button variant="destructive-solid" onClick={mandar} loading={enviando} disabled={corto}>
            Mandar a la papelera
          </Button>
        </>
      }
    >
      <Field label="¿Por qué se va?" hint={`Queda en la bitácora de la cuenta. Al menos ${MOTIVO_PAPELERA_MIN} caracteres.`}>
        <Textarea
          value={motivo}
          onChange={(e) => setMotivo(e.target.value)}
          rows={3}
          placeholder="Ej.: duplicado del proyecto que creó Customer Success"
        />
      </Field>
    </Modal>
  );
}

/** Lo que está en la papelera de la cuenta, con «Restaurar». No se dibuja si está vacía. */
export function PapeleraDeLaCuenta({
  cuentaId,
  version,
  onRestaurado,
}: {
  cuentaId: string;
  /** Cambia cuando algo se manda a la papelera: vuelve a leer. */
  version: number;
  onRestaurado: () => void;
}) {
  const toast = useToast();
  const [items, setItems] = useState<ServicioEnPapeleraDTO[] | null>(null);
  const [restaurando, setRestaurando] = useState<string | null>(null);
  /* Si no se pudo leer, se dice: una papelera vacía y una que no se pudo leer no se ven iguales (puede haber algo que
     restaurar). */
  const [error, setError] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    try {
      const r = await fetchJson<{ items: ServicioEnPapeleraDTO[] }>(`/api/cobranza/cuentas/${cuentaId}/papelera`);
      setItems(r.items);
      setError(null);
    } catch (e) {
      setItems([]);
      setError(e instanceof ApiError ? e.message : "No se pudo leer la papelera de esta cuenta.");
    }
  }, [cuentaId]);

  useEffect(() => {
    void cargar();
  }, [cargar, version]);

  async function restaurar(id: string) {
    setRestaurando(id);
    try {
      await fetchJson(`/api/cobranza/papelera/${id}/restaurar`, { method: "POST" });
      toast.success("Restaurado con su plan y sus cobros.");
      await cargar();
      onRestaurado();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "No se pudo restaurar.");
    } finally {
      setRestaurando(null);
    }
  }

  if (error) {
    return (
      <Alert variant="danger">
        No se pudo leer la papelera de esta cuenta: {error} Si mandaste algo a la papelera, sigue ahí; vuelve a abrir la cuenta
        en un rato.
      </Alert>
    );
  }
  if (!items || items.length === 0) return null;
  return (
    <section className="space-y-2">
      <h3 className="text-[11px] font-semibold text-fg-muted uppercase tracking-widest">Papelera</h3>
      <ul className="space-y-1.5">
        {items.map((p) => (
          <li key={p.id} className="rounded-lg border border-line bg-surface-muted px-3 py-2">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs text-fg font-medium truncate flex-1 min-w-0">{p.descripcion}</span>
              <span className="text-xs text-fg-secondary tabular-nums">{fmtMonto(p.montoTotal, p.moneda)}</span>
              {p.restauradoEn ? (
                <span className="text-[11px] text-fg-muted">
                  Restaurado {fmtFecha(p.restauradoEn)} · {p.restauradoPor}
                </span>
              ) : (
                <Button size="sm" variant="secondary" onClick={() => restaurar(p.id)} loading={restaurando === p.id}>
                  Restaurar
                </Button>
              )}
            </div>
            <p className="mt-1 text-[11px] text-fg-muted">
              {p.cobros} cobro(s) · se fue el {fmtFecha(p.borradoEn)} · {p.borradoPor}: {p.motivo}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}
