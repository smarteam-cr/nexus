"use client";

/**
 * components/finanzas/SuscripcionesPropuestas.tsx — «Lo mensual que sigue solo» de Finanzas › Pendientes (plan «Finanzas
 * para 2027», tanda 3.2, 2026-12-14).
 *
 * Cada servicio mensual que se sigue facturando y que, sin un plan de suscripción, se queda sin cuotas cuando se acaba su
 * duración. Nexus propone dejarlo como suscripción desde el mes que sigue a su última cuota; quien edita Cobranza confirma
 * con «Que siga sola desde…» (puede cambiar el mes) y desde ahí Nexus crea su cuota cada mes hasta que alguien termine el
 * servicio. Lo que espera a Alex (FACO · Honda: ¿sigue después de marzo?) no se puede confirmar hasta que dirección
 * conteste, y lo de kölbi espera sin botón: su plan sale de «Crear el plan» en las ventas sin servicio.
 */
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button, Input, Modal, Textarea } from "@/components/ui";
import { useToast } from "@/components/ui/Toast";
import { fetchJson, ApiError } from "@/lib/api/fetch-json";
import { fmtMontoLibro } from "@/lib/cobranza/montos";
import { NOMBRE_DEL_TIPO } from "@/lib/finanzas/tipo-de-servicio";
import { esPeriodo, mesLargo, type ListaDeSuscripciones, type SuscripcionPropuesta } from "@/lib/finanzas/suscripciones-propuestas";

interface Resultado {
  servicio: string;
  desde: string | null;
  cuotas: number;
  nuevoServicioId: string | null;
  aviso: string | null;
}

export default function SuscripcionesPropuestas({ lista, responde }: { lista: ListaDeSuscripciones; /** Quien mira es dirección: contesta las preguntas. */ responde: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const [enviando, setEnviando] = useState<string | null>(null);
  const [confirmando, setConfirmando] = useState<SuscripcionPropuesta | null>(null);
  const [verDecididas, setVerDecididas] = useState(false);

  async function enviar<T>(clave: string, url: string, cuerpo: unknown, exito: (r: T) => string, aviso?: (r: T) => string | null): Promise<boolean> {
    setEnviando(clave);
    try {
      const r = await fetchJson<T>(url, { method: "POST", body: JSON.stringify(cuerpo) });
      toast.success(exito(r));
      const a = aviso?.(r);
      if (a) toast.info(a);
      router.refresh();
      return true;
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "No se pudo guardar.");
      return false;
    } finally {
      setEnviando(null);
    }
  }

  if (lista.propuestas.length === 0 && lista.decididas.length === 0) return null;
  const porMes = lista.propuestas.reduce<Record<string, number>>((t, p) => ({ ...t, [p.moneda]: (t[p.moneda] ?? 0) + p.montoMensual }), {});
  return (
    <section aria-label="Lo mensual que sigue solo" className="rounded-xl border border-line bg-surface">
      <div className="space-y-1 px-4 pb-2.5 pt-3.5">
        <div className="flex flex-wrap items-baseline gap-x-2.5">
          <h2 className="text-[15px] font-semibold text-fg">Lo mensual que sigue solo</h2>
          {lista.propuestas.length > 0 && (
            <span className="text-xs text-fg-muted">
              {lista.propuestas.length === 1 ? "1 servicio" : `${lista.propuestas.length} servicios`} ·{" "}
              {Object.entries(porMes)
                .map(([m, v]) => fmtMontoLibro(Math.round(v), m))
                .join(" + ")}{" "}
              al mes
            </span>
          )}
        </div>
        <p className="text-[13px] leading-[1.45] text-fg-secondary">
          Servicios mensuales que se siguen facturando pero se quedan sin cuotas cuando se acaba su duración. Con «Que siga sola»,
          Nexus crea su cuota cada mes hasta que alguien termine el servicio en Cobranza.
        </p>
        {!lista.conSql && <p className="text-[13px] text-warn-ink">Falta correr el SQL de la tanda 3: la lista se ve, pero los clics no se guardan todavía.</p>}
      </div>
      {lista.propuestas.map((p) => (
        <div key={p.servicioId} className="flex flex-col gap-1.5 border-t border-line px-4 py-3">
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
            <span className="min-w-0 flex-[1_1_300px] text-sm font-semibold text-fg">
              {p.clienteNombre} · <span className="font-normal">{p.servicio}</span>
            </span>
            <span className="shrink-0 text-[13px] tabular-nums text-fg-secondary">{fmtMontoLibro(p.montoMensual, p.moneda)} al mes</span>
          </div>
          <span className="text-xs text-fg-secondary">
            {NOMBRE_DEL_TIPO[p.tipo]} · Nexus propone que siga sola desde <span className="font-semibold text-fg">{mesLargo(p.desde)}</span>: {p.porqueDesde}
            {p.enElMismoServicio ? "" : " Como el servicio no cobra ese monto cada mes, se crea uno que lo continúa; el de hoy no cambia."}
          </span>
          {p.mesesAtrasados.length > 0 && (
            <span className="text-xs text-warn-ink">
              {p.mesesAtrasados.length === 1 ? `${mesLargo(p.mesesAtrasados[0]!)} ya pasó` : `De ${mesLargo(p.mesesAtrasados[0]!)} a ${mesLargo(p.mesesAtrasados[p.mesesAtrasados.length - 1]!)} ya pasaron`}{" "}
              sin cuota: al confirmar quedan como cuotas atrasadas por facturar. Si ya se facturaron de otra forma, elige un mes posterior.
            </span>
          )}
          {p.notas.map((n) => (
            <span key={n} className="text-xs text-fg-muted">
              {n}
            </span>
          ))}
          {p.respuesta && (
            <span className="text-xs text-fg-secondary">
              Dirección dijo: {p.respuesta.texto} <span className="text-fg-muted">({p.respuesta.por.split("@")[0]})</span>
            </span>
          )}

          {p.estado === "ESPERA_SIN_BOTON" ? (
            <span className="text-xs font-semibold text-fg">Espera a Alex: su plan se arma con «Crear el plan» en las ventas sin servicio.</span>
          ) : p.estado === "ESPERA_A_ALEX" ? (
            <div className="flex flex-col gap-1.5 rounded-lg bg-surface-muted px-3 py-2">
              <span className="text-[13px] font-semibold text-fg">Espera a Alex: {p.pregunta}</span>
              {responde ? (
                <div className="flex flex-wrap gap-1.5">
                  {(["SIGUE_DESPUES", "NO_SIGUE"] as const).map((r) => (
                    <Button
                      key={r}
                      size="xs"
                      variant={r === "SIGUE_DESPUES" ? "primary" : "secondary"}
                      disabled={enviando !== null || !lista.conSql}
                      onClick={() =>
                        void enviar<{ servicio: string }>(`r:${p.servicioId}`, "/api/finanzas/suscripciones/respuesta", { servicioId: p.servicioId, respuesta: r }, (x) =>
                          r === "SIGUE_DESPUES" ? `Anotado: «${x.servicio}» sigue. Ya se puede confirmar.` : `Anotado: «${x.servicio}» no sigue.`,
                        )
                      }
                    >
                      {r === "SIGUE_DESPUES" ? "Sí, sigue" : "No sigue"}
                    </Button>
                  ))}
                </div>
              ) : (
                <span className="text-xs text-fg-muted">Lo contesta dirección. Mientras tanto no se puede confirmar.</span>
              )}
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-1.5">
              <Button size="xs" variant="primary" disabled={enviando !== null || !lista.conSql} onClick={() => setConfirmando(p)}>
                Que siga sola desde…
              </Button>
              <Button
                size="xs"
                variant="secondary"
                disabled={enviando !== null || !lista.conSql}
                onClick={() =>
                  void enviar<Resultado>(`n:${p.servicioId}`, "/api/finanzas/suscripciones", { servicioId: p.servicioId, decision: "NO_ES_MENSUAL" }, (x) => `Nexus no vuelve a proponer «${x.servicio}».`)
                }
              >
                No es mensual
              </Button>
            </div>
          )}
        </div>
      ))}

      {lista.decididas.length + lista.fuera.length > 0 && (
        <div className="border-t border-line px-4 py-3">
          <button type="button" className="flex w-full flex-wrap items-baseline gap-x-2 text-left text-[13px]" aria-expanded={verDecididas} onClick={() => setVerDecididas((x) => !x)}>
            <span className="font-semibold text-fg">Ya decididos ({lista.decididas.length + lista.fuera.length})</span>
            <span className="text-xs text-fg-muted">los que siguen solos, los que no son mensuales y los que dirección dejó fuera</span>
            <span className="ml-auto text-xs font-semibold text-brand">{verDecididas ? "Ocultar" : "Ver"}</span>
          </button>
          {verDecididas && (
            <ul className="mt-2 flex flex-col">
              {lista.decididas.map((d) => (
                <li key={d.servicioId} className="border-t border-line py-2 text-[13px] leading-[1.45] text-fg-secondary first:border-t-0">
                  <span className="font-semibold text-fg">{d.clienteNombre}</span> · {d.servicio}: {d.texto} <span className="text-fg-muted">({d.por.split("@")[0]})</span>
                </li>
              ))}
              {lista.fuera.map((f) => (
                <li key={`${f.clienteNombre}:${f.servicio}`} className="border-t border-line py-2 text-[13px] leading-[1.45] text-fg-secondary first:border-t-0">
                  <span className="font-semibold text-fg">{f.clienteNombre}</span> · {f.servicio}: {f.porque}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {confirmando && (
        <QueSigaSola
          p={confirmando}
          enviando={enviando !== null}
          onCancel={() => setConfirmando(null)}
          onEnviar={async (desde, nota) => {
            const ok = await enviar<Resultado>(
              `s:${confirmando.servicioId}`,
              "/api/finanzas/suscripciones",
              { servicioId: confirmando.servicioId, decision: "SIGUE_SOLA", desdePeriodo: desde, nota },
              (x) =>
                `«${x.servicio}» sigue sola desde ${x.desde ? mesLargo(x.desde) : "el mes elegido"}` +
                (x.cuotas ? `: ${x.cuotas === 1 ? "quedó 1 cuota nueva" : `quedaron ${x.cuotas} cuotas nuevas`}.` : "."),
              (x) => x.aviso,
            );
            if (ok) setConfirmando(null);
          }}
        />
      )}
    </section>
  );
}

/** «Que siga sola desde…»: el mes que propone Nexus, que se puede cambiar, y una nota opcional. */
function QueSigaSola({ p, enviando, onCancel, onEnviar }: { p: SuscripcionPropuesta; enviando: boolean; onCancel: () => void; onEnviar: (desde: string, nota: string | null) => Promise<void> }) {
  const [desde, setDesde] = useState(p.desde);
  const [nota, setNota] = useState("");
  const valido = esPeriodo(desde);
  return (
    <Modal
      open
      onClose={onCancel}
      title={`¿«${p.servicio}» sigue sola?`}
      description={`${p.clienteNombre} · ${fmtMontoLibro(p.montoMensual, p.moneda)} al mes`}
      footer={
        <>
          <Button variant="secondary" onClick={onCancel}>
            Cancelar
          </Button>
          <Button variant="primary" disabled={enviando || !valido} onClick={() => void onEnviar(desde, nota.trim() || null)}>
            {enviando ? "Guardando…" : "Que siga sola"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <p className="text-[13px] leading-[1.45] text-fg-secondary">
          Desde el mes que elijas, Nexus crea una cuota de {fmtMontoLibro(p.montoMensual, p.moneda)} cada mes, sin fecha de fin, hasta que
          alguien termine el servicio en Cobranza.{" "}
          {p.enElMismoServicio
            ? "La suscripción queda en el mismo servicio: sus cuotas de antes no cambian."
            : "Como el servicio de hoy no cobra ese monto cada mes, Nexus crea uno que lo continúa desde ese mes; el de hoy no cambia."}
        </p>
        <label className="flex flex-col gap-1">
          <span className="text-[13px] font-medium text-fg">Primer mes de la suscripción</span>
          <Input type="month" value={desde} onChange={(e) => setDesde(e.target.value)} />
          <span className={valido ? "text-xs text-fg-secondary" : "text-xs text-danger-ink"}>
            {valido ? `Nexus propone ${mesLargo(p.desde)}: ${p.porqueDesde}` : "Elige un mes."}
          </span>
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="text-[13px] font-medium text-fg">Nota (opcional)</span>
          <Textarea value={nota} onChange={(e) => setNota(e.target.value)} rows={2} maxLength={300} />
        </label>
      </div>
    </Modal>
  );
}
