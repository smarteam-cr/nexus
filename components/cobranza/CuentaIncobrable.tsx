"use client";

/**
 * CuentaIncobrable — la marca «Incobrable» en la cuenta de Cobranza (2026-12-15, Finanzas en el conector). Marcada, lo
 * que la cuenta debe sale de lo por cobrar y de lo comprometido (la cola, la proyección, la caja y el punto de
 * equilibrio) y se ve aparte, en la línea «Incobrable» del punto de equilibrio. Se deshace desde acá.
 *
 * Lo dibuja todo el que ve la cuenta cuando está marcada (para que nadie la cobre sin saberlo); marcar y deshacer, solo
 * quien edita Cobranza. El permiso de verdad lo exige la ruta (/api/cobranza/cuentas/[cuentaId]/incobrable), y la regla
 * vive en lib/cobranza/incobrable-server.ts, la misma que usa el conector de Claude.
 */
import { useState } from "react";
import { Alert, ConfirmDialog, Field, Modal, Textarea, useToast } from "@/components/ui";
import { BotonAzul, BotonBlanco } from "@/components/ui/sistema";
import { crDateParts } from "@/lib/jobs/time";
import type { CuentaDetailDTO } from "@/lib/cobranza";
import { fmtFecha } from "./format";

const MOTIVO_MINIMO = 3;

export default function CuentaIncobrable({
  cuentaId,
  incobrable,
  puedeEditar,
  tituloCls,
  onCambio,
}: {
  cuentaId: string;
  incobrable: CuentaDetailDTO["incobrable"];
  puedeEditar: boolean;
  tituloCls: string;
  onCambio: () => void;
}) {
  const toast = useToast();
  const [marcando, setMarcando] = useState(false);
  const [deshaciendo, setDeshaciendo] = useState(false);
  const [motivo, setMotivo] = useState("");
  const [trabajando, setTrabajando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!incobrable && !puedeEditar) return null;

  async function enviar(body: { incobrable: true; motivo: string } | { incobrable: false }) {
    setTrabajando(true);
    setError(null);
    try {
      const r = await fetch(`/api/cobranza/cuentas/${cuentaId}/incobrable`, {
        method: "PUT",
        cache: "no-store",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const j = (await r.json().catch(() => null)) as { error?: string; cambio?: boolean; incobrable?: { por: string } | null } | null;
      if (!r.ok) throw new Error(j?.error ?? "No se pudo guardar.");
      // Otra persona ya la había cambiado: no se guardó nada (ni tu motivo). Se dice, no se celebra.
      if (j?.cambio === false)
        toast.info(
          body.incobrable
            ? `Ya estaba marcada incobrable${j.incobrable?.por ? ` (la marcó ${j.incobrable.por})` : ""}: no se cambió nada.`
            : "Ya se cobraba: no se cambió nada.",
        );
      else toast.success(body.incobrable ? "Cuenta marcada incobrable." : "La cuenta vuelve a cobrarse.");
      setMarcando(false);
      setDeshaciendo(false);
      setMotivo("");
      onCambio();
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo guardar.");
      // El diálogo de deshacer no tiene dónde mostrar el error: se cierra para que se vea el aviso del cajón.
      setDeshaciendo(false);
    } finally {
      setTrabajando(false);
    }
  }

  return (
    <section className="space-y-2">
      <h3 className={tituloCls}>Incobrable</h3>
      {incobrable ? (
        <Alert variant="warning">
          <p>
            Incobrable desde el {fmtFecha(crDateParts(new Date(incobrable.en)).dateKey)}, la marcó {incobrable.por}. Lo que debe
            ya no cuenta como por cobrar ni en la caja: se ve aparte, en la línea «Incobrable» del punto de equilibrio.
          </p>
          <p className="mt-1">Motivo: {incobrable.motivo}</p>
          {puedeEditar && (
            <div className="mt-2">
              <BotonBlanco disabled={trabajando} onClick={() => setDeshaciendo(true)}>
                Deshacer
              </BotonBlanco>
            </div>
          )}
        </Alert>
      ) : (
        <div className="flex items-center justify-between gap-3">
          <p className="text-xs text-fg-muted">
            Si esta cuenta ya no se va a cobrar, márcala: sale de lo por cobrar y de la caja, y su monto se ve aparte.
          </p>
          <BotonBlanco disabled={trabajando} onClick={() => setMarcando(true)}>
            Marcar incobrable
          </BotonBlanco>
        </div>
      )}
      {error && !marcando && <Alert variant="danger">{error}</Alert>}

      <Modal
        open={marcando}
        onClose={() => {
          setMarcando(false);
          setError(null);
        }}
        title="Marcar la cuenta incobrable"
        description="Lo que debe (lo facturado sin cobrar y lo programado) sale de la cola de Cobranza, la proyección, la caja y lo por cobrar del punto de equilibrio, y se ve aparte en su línea «Incobrable». Lo ya cobrado y lo facturado de cada mes no cambian. Queda en la bitácora con tu nombre y se puede deshacer."
        footer={
          <div className="flex justify-end gap-2">
            <BotonBlanco disabled={trabajando} onClick={() => setMarcando(false)}>
              Cancelar
            </BotonBlanco>
            <BotonAzul
              disabled={trabajando || motivo.trim().length < MOTIVO_MINIMO}
              onClick={() => void enviar({ incobrable: true, motivo: motivo.trim() })}
            >
              {trabajando ? "Guardando…" : "Marcar incobrable"}
            </BotonAzul>
          </div>
        }
      >
        <div className="space-y-3">
          {error && <Alert variant="danger">{error}</Alert>}
          <Field label="¿Por qué ya no se va a cobrar?" required>
            <Textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} rows={3} maxLength={500} placeholder="Por ejemplo: el cliente cerró y no responde desde agosto." />
          </Field>
        </div>
      </Modal>

      <ConfirmDialog
        open={deshaciendo}
        onCancel={() => setDeshaciendo(false)}
        onConfirm={() => void enviar({ incobrable: false })}
        title="¿Deshacer la marca de incobrable?"
        description="La cuenta vuelve a cobrarse como antes: lo que debe regresa a la cola, la proyección, la caja y lo por cobrar."
        confirmLabel="Deshacer"
        loading={trabajando}
      />
    </section>
  );
}
