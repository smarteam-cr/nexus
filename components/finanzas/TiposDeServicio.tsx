"use client";

/**
 * components/finanzas/TiposDeServicio.tsx — «El tipo de cada servicio» de Finanzas › Pendientes (plan «Finanzas para
 * 2027», tanda 3.1, 2026-12-14).
 *
 * Para Finanzas, cada servicio es implementación recurrente, hosting, smartflow, proyecto o licencia. Nexus lo propone con
 * la descripción del servicio y las líneas de la venta amarrada; quien edita Cobranza lo confirma (o elige otro) con un
 * clic. Los que Nexus da por seguros se pueden confirmar juntos. El tipo de cobranza del servicio no cambia.
 */
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button, ConfirmDialog, Selector } from "@/components/ui";
import { useToast } from "@/components/ui/Toast";
import { fetchJson, ApiError } from "@/lib/api/fetch-json";
import { fmtMontoLibro } from "@/lib/cobranza/montos";
import { NOMBRE_DEL_TIPO, TIPOS_FINANZAS, type ListaDeTipos, type TipoFinanzas } from "@/lib/finanzas/tipo-de-servicio";

const OPCIONES = TIPOS_FINANZAS.map((t) => ({ value: t, label: NOMBRE_DEL_TIPO[t] }));
/** Cuántas filas se ven sin «Ver todos». */
const A_LA_VISTA = 12;

export default function TiposDeServicio({ lista }: { lista: ListaDeTipos }) {
  const router = useRouter();
  const toast = useToast();
  const [enviando, setEnviando] = useState<string | null>(null);
  const [verTodos, setVerTodos] = useState(false);
  const [juntos, setJuntos] = useState(false);

  async function confirmar(clave: string, confirmaciones: Array<{ servicioId: string; tipo: TipoFinanzas }>) {
    setEnviando(clave);
    try {
      const r = await fetchJson<{ confirmados: number }>("/api/finanzas/tipo-de-servicio", { method: "POST", body: JSON.stringify({ confirmaciones }) });
      toast.success(r.confirmados === 1 ? "Quedó confirmado el tipo." : `Quedaron confirmados ${r.confirmados} tipos.`);
      router.refresh();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "No se pudo guardar.");
    } finally {
      setEnviando(null);
    }
  }

  if (lista.pendientes.length === 0) return null;
  const seguros = lista.pendientes.filter((f) => f.propuesto.seguro);
  const filas = verTodos ? lista.pendientes : lista.pendientes.slice(0, A_LA_VISTA);
  return (
    <section aria-label="El tipo de cada servicio" className="rounded-xl border border-line bg-surface">
      <div className="space-y-1 px-4 pb-2.5 pt-3.5">
        <div className="flex flex-wrap items-baseline gap-x-2.5">
          <h2 className="text-[15px] font-semibold text-fg">El tipo de cada servicio</h2>
          <span className="text-xs text-fg-muted">
            {lista.pendientes.length === 1 ? "1 servicio" : `${lista.pendientes.length} servicios`} por confirmar
            {lista.confirmados ? ` · ${lista.confirmados} ya confirmados` : ""}
          </span>
          {seguros.length > 1 && (
            <Button size="xs" variant="secondary" className="ml-auto" disabled={enviando !== null || !lista.conSql} onClick={() => setJuntos(true)}>
              Confirmar los {seguros.length} seguros
            </Button>
          )}
        </div>
        <p className="text-[13px] leading-[1.45] text-fg-secondary">
          Para Finanzas, cada servicio es implementación recurrente, hosting, smartflow, proyecto o licencia. Nexus lo propone con
          la descripción del servicio y las líneas de su venta; tú lo confirmas o eliges otro. El tipo de Cobranza no cambia.
        </p>
        {!lista.conSql && <p className="text-[13px] text-warn-ink">Falta correr el SQL de la tanda 3: la lista se ve, pero los clics no se guardan todavía.</p>}
      </div>
      {filas.map((f) => (
        <div key={f.servicioId} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-t border-line px-4 py-2.5">
          <div className="flex min-w-0 flex-[1_1_320px] flex-col gap-0.5">
            <span className="text-sm font-semibold text-fg">
              {f.clienteNombre} · <span className="font-normal">{f.servicio}</span>
            </span>
            <span className="text-xs text-fg-secondary">
              Nexus propone <span className="font-semibold text-fg">{NOMBRE_DEL_TIPO[f.propuesto.tipo]}</span>: {f.propuesto.porque}
            </span>
          </div>
          <span className="shrink-0 text-[13px] tabular-nums text-fg-secondary">{fmtMontoLibro(Math.round(f.monto), f.moneda)}</span>
          <Button
            size="xs"
            variant="primary"
            disabled={enviando !== null || !lista.conSql}
            onClick={() => void confirmar(f.servicioId, [{ servicioId: f.servicioId, tipo: f.propuesto.tipo }])}
          >
            {enviando === f.servicioId ? "Guardando…" : "Confirmar"}
          </Button>
          <Selector
            etiqueta={`Elegir otro tipo para «${f.servicio}»`}
            placeholder="Otro tipo"
            disabled={enviando !== null || !lista.conSql}
            opciones={OPCIONES.filter((o) => o.value !== f.propuesto.tipo)}
            onElegir={(t) => void confirmar(f.servicioId, [{ servicioId: f.servicioId, tipo: t as TipoFinanzas }])}
          />
        </div>
      ))}
      {lista.pendientes.length > A_LA_VISTA && (
        <div className="border-t border-line px-4 py-2.5">
          <Button size="xs" variant="link" onClick={() => setVerTodos((x) => !x)}>
            {verTodos ? "Ver menos" : `Ver los ${lista.pendientes.length - A_LA_VISTA} que faltan`}
          </Button>
        </div>
      )}
      {juntos && (
        <ConfirmDialog
          open
          title={`¿Confirmar los ${seguros.length} tipos seguros?`}
          description={
            `Son los servicios cuya descripción no deja dudas (por ejemplo, un conector es smartflow y una continuidad web es hosting). ` +
            `Quedan confirmados con el tipo que propone Nexus. Los demás siguen en la lista, uno por uno.`
          }
          confirmLabel="Confirmar los seguros"
          onConfirm={async () => {
            setJuntos(false);
            await confirmar("seguros", seguros.map((f) => ({ servicioId: f.servicioId, tipo: f.propuesto.tipo })));
          }}
          onCancel={() => setJuntos(false)}
        />
      )}
    </section>
  );
}
