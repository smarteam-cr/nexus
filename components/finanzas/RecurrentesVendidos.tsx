"use client";

/**
 * components/finanzas/RecurrentesVendidos.tsx — «Recurrente vendido sin facturar» de Finanzas › Pendientes (plan
 * «Finanzas para 2027», tanda 3.3, 2026-12-14).
 *
 * Nexus copia las líneas de cada venta ganada de HubSpot y muestra cada smartflow, hosting o servicio recurrente vendido
 * que ningún servicio del cliente factura, con su monto y su venta. Nexus no crea nada solo: quien edita Cobranza decide
 * «Facturar desde…» (crea el servicio con sus cuotas) o «No se factura», con la razón. Lo que ya dijo Alex sale como
 * nota en la fila.
 */
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button, Input, Modal, Textarea } from "@/components/ui";
import { useToast } from "@/components/ui/Toast";
import { fetchJson, ApiError } from "@/lib/api/fetch-json";
import { fmtMontoLibro } from "@/lib/cobranza/montos";
import { NOMBRE_DEL_TIPO } from "@/lib/finanzas/tipo-de-servicio";
import { esPeriodo, mesLargo } from "@/lib/finanzas/suscripciones-propuestas";
import type { ListaDeRecurrentesVendidos, RecurrenteVendido } from "@/lib/finanzas/recurrente-vendido";

const MESES_CORTOS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const diaCorto = (iso: string) => `${Number(iso.slice(8, 10))} ${MESES_CORTOS[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}`;

interface Decidiendo {
  f: RecurrenteVendido;
  decision: "FACTURAR" | "NO_SE_FACTURA";
}

export default function RecurrentesVendidos({ lista }: { lista: ListaDeRecurrentesVendidos }) {
  const router = useRouter();
  const toast = useToast();
  const [enviando, setEnviando] = useState(false);
  const [decidiendo, setDecidiendo] = useState<Decidiendo | null>(null);
  const [verDecididos, setVerDecididos] = useState(false);

  async function decidir(cuerpo: { hubspotLineItemId: string; decision: Decidiendo["decision"]; desdePeriodo?: string; razon?: string }) {
    setEnviando(true);
    try {
      const r = await fetchJson<{ linea: string; servicioId: string | null; cuotas: number }>("/api/finanzas/recurrente-vendido", { method: "POST", body: JSON.stringify(cuerpo) });
      toast.success(
        r.servicioId
          ? `«${r.linea}» quedó en Cobranza${r.cuotas ? ` con ${r.cuotas === 1 ? "1 cuota" : `${r.cuotas} cuotas`}` : ""}.`
          : `Anotado: «${r.linea}» no se factura.`,
      );
      setDecidiendo(null);
      router.refresh();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "No se pudo guardar.");
    } finally {
      setEnviando(false);
    }
  }

  // Con el SQL y sin líneas copiadas, la lista se ve vacía con su porqué: la sincronización de ventas no corrió todavía.
  const sinCopiar = lista.conSql && lista.lineasCopiadas === 0;
  if (lista.pendientes.length === 0 && lista.decididos.length === 0 && !sinCopiar) return null;
  const porMes = lista.pendientes.reduce<Record<string, number>>((t, f) => ({ ...t, [f.moneda]: (t[f.moneda] ?? 0) + f.montoMensual }), {});
  return (
    <section aria-label="Recurrente vendido sin facturar" className="rounded-xl border border-line bg-surface">
      <div className="space-y-1 px-4 pb-2.5 pt-3.5">
        <div className="flex flex-wrap items-baseline gap-x-2.5">
          <h2 className="text-[15px] font-semibold text-fg">Recurrente vendido sin facturar</h2>
          {lista.pendientes.length > 0 && (
            <span className="text-xs text-fg-muted">
              {lista.pendientes.length === 1 ? "1 línea" : `${lista.pendientes.length} líneas`} ·{" "}
              {Object.entries(porMes)
                .map(([m, v]) => fmtMontoLibro(Math.round(v), m))
                .join(" + ")}{" "}
              al mes
            </span>
          )}
        </div>
        <p className="text-[13px] leading-[1.45] text-fg-secondary">
          Smartflows y servicios recurrentes que aparecen en las líneas de una venta ganada y que ningún servicio del cliente
          factura. Nexus no crea nada solo: tú decides si se factura y desde qué mes.
          {lista.yaFacturadas ? ` Otras ${lista.yaFacturadas} líneas recurrentes ya las factura un servicio.` : ""}
        </p>
        {!lista.conSql && <p className="text-[13px] text-warn-ink">Falta correr el SQL de la tanda 3: la lista se ve, pero los clics no se guardan todavía.</p>}
      </div>
      {lista.pendientes.map((f) => (
        <div key={f.hubspotLineItemId} className="flex flex-col gap-1.5 border-t border-line px-4 py-3">
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
            <span className="min-w-0 flex-[1_1_300px] text-sm font-semibold text-fg">
              {f.clienteNombre ?? "Sin cliente en Nexus"} · <span className="font-normal">{f.linea}</span>
            </span>
            <span className="shrink-0 text-[13px] tabular-nums text-fg-secondary">
              {fmtMontoLibro(f.montoMensual, f.moneda)} al mes{f.plazoMeses ? ` · ${f.plazoMeses} meses` : ""}
            </span>
          </div>
          <span className="text-xs text-fg-muted">
            {NOMBRE_DEL_TIPO[f.tipo]} · venta «{f.venta}», ganada el {diaCorto(f.fechaCierre)}
          </span>
          {f.notas.map((n) => (
            <span key={n} className="text-xs text-fg-secondary">
              <span className="font-semibold text-fg">Alex dijo:</span> {n}
            </span>
          ))}
          {!f.conCuenta && <span className="text-xs text-warn-ink">El cliente no tiene cuenta de cobro: dalo de alta en Cobranza antes de facturar.</span>}
          <div className="flex flex-wrap items-center gap-1.5">
            <Button size="xs" variant="primary" disabled={enviando || !lista.conSql || !f.conCuenta} onClick={() => setDecidiendo({ f, decision: "FACTURAR" })}>
              Facturar desde…
            </Button>
            <Button size="xs" variant="secondary" disabled={enviando || !lista.conSql} onClick={() => setDecidiendo({ f, decision: "NO_SE_FACTURA" })}>
              No se factura
            </Button>
          </div>
        </div>
      ))}
      {lista.pendientes.length === 0 && sinCopiar && (
        <p className="border-t border-line px-4 py-3 text-[13px] text-fg-muted">
          Nexus todavía no copió las líneas de las ventas: aparecen después de la próxima sincronización de ventas.
        </p>
      )}

      {lista.decididos.length > 0 && (
        <div className="border-t border-line px-4 py-3">
          <button type="button" className="flex w-full flex-wrap items-baseline gap-x-2 text-left text-[13px]" aria-expanded={verDecididos} onClick={() => setVerDecididos((x) => !x)}>
            <span className="font-semibold text-fg">Ya decididas ({lista.decididos.length})</span>
            <span className="ml-auto text-xs font-semibold text-brand">{verDecididos ? "Ocultar" : "Ver"}</span>
          </button>
          {verDecididos && (
            <ul className="mt-2 flex flex-col">
              {lista.decididos.map((d) => (
                <li key={d.hubspotLineItemId} className="border-t border-line py-2 text-[13px] leading-[1.45] text-fg-secondary first:border-t-0">
                  <span className="font-semibold text-fg">{d.clienteNombre ?? "Sin cliente"}</span> · {d.linea}: {d.texto}{" "}
                  <span className="text-fg-muted">({d.por.split("@")[0]})</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {decidiendo && <Decidir d={decidiendo} enviando={enviando} onCancel={() => setDecidiendo(null)} onEnviar={decidir} />}
    </section>
  );
}

function Decidir({
  d,
  enviando,
  onCancel,
  onEnviar,
}: {
  d: Decidiendo;
  enviando: boolean;
  onCancel: () => void;
  onEnviar: (cuerpo: { hubspotLineItemId: string; decision: Decidiendo["decision"]; desdePeriodo?: string; razon?: string }) => Promise<void>;
}) {
  const { f } = d;
  const factura = d.decision === "FACTURAR";
  const [desde, setDesde] = useState(f.desdeSugerido);
  const [razon, setRazon] = useState("");
  const valido = factura ? esPeriodo(desde) : razon.trim().length > 0;
  return (
    <Modal
      open
      onClose={onCancel}
      title={factura ? `¿Facturar «${f.linea}»?` : `¿«${f.linea}» no se factura?`}
      description={`${f.clienteNombre ?? "Sin cliente"} · venta «${f.venta}»`}
      footer={
        <>
          <Button variant="secondary" onClick={onCancel}>
            Cancelar
          </Button>
          <Button
            variant="primary"
            disabled={enviando || !valido}
            onClick={() => void onEnviar(factura ? { hubspotLineItemId: f.hubspotLineItemId, decision: "FACTURAR", desdePeriodo: desde } : { hubspotLineItemId: f.hubspotLineItemId, decision: "NO_SE_FACTURA", razon: razon.trim() })}
          >
            {enviando ? "Guardando…" : factura ? "Crear el servicio" : "Guardar"}
          </Button>
        </>
      }
    >
      {factura ? (
        <div className="flex flex-col gap-3">
          <p className="text-[13px] leading-[1.45] text-fg-secondary">
            Nexus crea en Cobranza un servicio de {NOMBRE_DEL_TIPO[f.tipo].toLowerCase()} por {fmtMontoLibro(f.montoMensual, f.moneda)} al mes
            {f.plazoMeses ? `, ${f.plazoMeses} cuotas parejas` : ", sin fecha de fin, como suscripción"} desde el mes que elijas, con sus cuotas. Se puede
            editar o borrar en Cobranza como cualquier servicio.
          </p>
          <label className="flex flex-col gap-1">
            <span className="text-[13px] font-medium text-fg">Primer mes que se factura</span>
            <Input type="month" value={desde} onChange={(e) => setDesde(e.target.value)} />
            <span className={esPeriodo(desde) ? "text-xs text-fg-secondary" : "text-xs text-danger-ink"}>
              {esPeriodo(desde) ? `Nexus propone ${mesLargo(f.desdeSugerido)}, el mes que sigue a la venta (o este mes, si ya pasó).` : "Elige un mes."}
            </span>
          </label>
        </div>
      ) : (
        <label className="flex flex-col gap-1.5">
          <span className="text-[13px] font-medium text-fg">¿Por qué no se factura?</span>
          <Textarea value={razon} onChange={(e) => setRazon(e.target.value)} rows={3} maxLength={300} placeholder="Por ejemplo: es una capacitación, no un smartflow." />
        </label>
      )}
    </Modal>
  );
}
