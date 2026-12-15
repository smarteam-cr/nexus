"use client";

/**
 * components/finanzas/VentasSinServicio.tsx — «Ventas sin servicio que las cobre» de Finanzas › Pendientes (plan
 * «Finanzas para 2027», tanda 2.2, 2026-12-14).
 *
 * Cada venta ganada del año que no tiene un servicio que la cobre, aunque su cliente facture mucho. Nexus propone el
 * servicio cuando cliente, monto y fecha se parecen; una persona confirma con «Amarrar» o lo descarta con «No es este
 * servicio», o elige otro. Las de un cliente que revende licencias esperan a dirección: «¿los US$48.000 son solo el
 * servicio de enero a marzo?». Con «Sí» y la cuota del contrato, Nexus muestra el plan de los tres meses y quien edita
 * Cobranza lo crea con un clic. Aparte, plegadas, las que Nexus amarró solo. La venta de un cliente cuyo contrato ya
 * terminó (ACCCSA, en junio: tanda 3.4) se marca «no genera cobro» con un clic, y sus servicios quedan terminados.
 *
 * La licencia de cada venta (2026-12-14): las pendientes van en tres grupos (servicio, licencia que revendemos y «¿licencia
 * o servicio?»), y las que son licencia que el cliente le paga a HubSpot salen a un grupo plegado: no son ventas sin plan
 * (Smarteam cobra la comisión). Cada una dice por qué y se corrige con un clic; una mixta dice cuánto es cada cosa.
 */
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button, ConfirmDialog, Input, Modal, Segmentado, Selector, Textarea } from "@/components/ui";
import { useToast } from "@/components/ui/Toast";
import { fetchJson, ApiError } from "@/lib/api/fetch-json";
import { fmtMontoLibro } from "@/lib/cobranza/montos";
import { RESPUESTAS_DE, TEXTO_DE_LA_RESPUESTA, type RespuestaALaPregunta } from "@/lib/ventas/amarre-de-ventas";
import type { ListaDeVentasSinServicio, VentaSinServicio } from "@/lib/ventas/ventas-sin-servicio";
import { DECISIONES_DE_LICENCIA, TEXTO_DE_LA_DECISION, type DecisionDeLicencia, type GrupoDeLaVenta } from "@/lib/ventas/licencia-de-la-venta";
import { numeroDelCampo } from "@/lib/finanzas/licencias-formulario";
import { mesLargo } from "@/lib/finanzas/suscripciones-propuestas";

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const MESES_CORTOS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const diaCorto = (iso: string) => `${Number(iso.slice(8, 10))} ${MESES_CORTOS[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}`;
const mes = (p: string) => `${MESES[Number(p.slice(5, 7)) - 1]} de ${p.slice(0, 4)}`;

const QUE_PASA: Record<VentaSinServicio["estado"], string> = {
  DUDOSA: "Hay un servicio parecido, pero Nexus no está seguro.",
  SIN_SERVICIO: "Ningún servicio del cliente se le parece. Amárrala a uno, carga su plan en Cobranza o descártala en Seguimiento si no genera cobro.",
  ESPERA_A_ALEX: "El cliente revende licencias: la venta no se amarra hasta que dirección diga qué es.",
  SIN_CLIENTE: "La empresa no está en Nexus: hay que darla de alta en Cobranza.",
  AMARRADA: "",
  AMARRADA_POR_NEXUS: "",
  NO_GENERA_COBRO: "",
};

/** Los grupos de las pendientes, en este orden. La licencia que el cliente le paga a HubSpot va aparte, plegada. */
const GRUPOS: ReadonlyArray<Exclude<GrupoDeLaVenta, "DIRECTA">> = ["SERVICIO", "REVENTA", "POR_DECIDIR"];
const TITULO_DEL_GRUPO: Record<GrupoDeLaVenta, string> = {
  SERVICIO: "Servicio",
  REVENTA: "Licencia que revendemos",
  POR_DECIDIR: "¿Licencia o servicio?",
  DIRECTA: "La paga el cliente a HubSpot",
};
const AYUDA_DEL_GRUPO: Record<GrupoDeLaVenta, string> = {
  SERVICIO: "Lo cobra Smarteam con un servicio de Cobranza.",
  REVENTA: "Smarteam factura la licencia: necesita su plan de cobro, como el servicio.",
  POR_DECIDIR: "Nexus no sabe si se vendió la licencia o el servicio. Mientras nadie lo decida, cuenta entera como sin plan.",
  DIRECTA: "",
};
const AVISO_DE_LA_DECISION: Record<DecisionDeLicencia, string> = {
  SERVICIO: "queda como servicio.",
  LICENCIA_DIRECTA: "su licencia la paga el cliente a HubSpot: no cuenta como sin plan.",
  LICENCIA_REVENTA: "su licencia la revendemos.",
};

interface Respondiendo {
  v: VentaSinServicio;
  respuesta: RespuestaALaPregunta;
}

export default function VentasSinServicio({ lista, responde }: { lista: ListaDeVentasSinServicio; /** Quien mira es dirección: contesta las preguntas. */ responde: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const [enviando, setEnviando] = useState<string | null>(null);
  const [respondiendo, setRespondiendo] = useState<Respondiendo | null>(null);
  const [creando, setCreando] = useState<VentaSinServicio | null>(null);
  const [terminando, setTerminando] = useState<VentaSinServicio | null>(null);
  /** La venta cuya respuesta de dirección se está corrigiendo (muestra otra vez las respuestas). */
  const [cambiando, setCambiando] = useState<string | null>(null);
  const [verAmarradas, setVerAmarradas] = useState(false);
  const [verPagaElCliente, setVerPagaElCliente] = useState(false);
  /** La venta cuya licencia se está corrigiendo (muestra los tres botones). */
  const [corrigiendo, setCorrigiendo] = useState<string | null>(null);

  async function enviar<T>(clave: string, url: string, cuerpo: unknown, exito: (r: T) => string): Promise<boolean> {
    setEnviando(clave);
    try {
      const r = await fetchJson<T>(url, { method: "POST", body: JSON.stringify(cuerpo) });
      toast.success(exito(r));
      router.refresh();
      return true;
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "No se pudo guardar.");
      return false;
    } finally {
      setEnviando(null);
    }
  }
  const amarrar = (ventaId: string, servicioId: string, decision: "AMARRA" | "NO_ES") =>
    enviar<{ venta: string; servicio: string }>(`${ventaId}:${servicioId}`, "/api/finanzas/amarre-de-ventas", { ventaId, servicioId, decision }, (r) =>
      decision === "AMARRA" ? `«${r.venta}» quedó amarrada a «${r.servicio}».` : `Nexus no vuelve a proponer «${r.servicio}» para «${r.venta}».`,
    );

  const decidirLicencia = async (ventaId: string, decision: DecisionDeLicencia) => {
    const ok = await enviar<{ venta: string }>(`l:${ventaId}`, "/api/finanzas/amarre-de-ventas/licencia", { ventaId, decision }, (r) => `«${r.venta}»: ${AVISO_DE_LA_DECISION[decision]}`);
    if (ok) setCorrigiendo(null);
  };

  if (lista.pendientes.length === 0 && lista.amarradasPorNexus.length === 0 && lista.pagaElCliente.length === 0) return null;
  const total = lista.pendientes.reduce((t, v) => t + v.descubierto, 0);
  const totalPagaElCliente = lista.pagaElCliente.reduce((t, v) => t + (v.monto ?? 0), 0);
  return (
    <section aria-label="Ventas sin servicio que las cobre" className="rounded-xl border border-line bg-surface">
      <div className="space-y-1 px-4 pb-2.5 pt-3.5">
        <div className="flex flex-wrap items-baseline gap-x-2.5">
          <h2 className="text-[15px] font-semibold text-fg">Ventas sin servicio que las cobre</h2>
          {lista.pendientes.length > 0 && (
            <span className="text-xs text-fg-muted">
              {lista.pendientes.length === 1 ? "1 venta" : `${lista.pendientes.length} ventas`} · {fmtMontoLibro(Math.round(total), "USD")} sin cobro
            </span>
          )}
        </div>
        <p className="text-[13px] leading-[1.45] text-fg-secondary">
          Cada venta ganada del año contra el servicio que la cobra: una venta sin servicio aparece aunque su cliente facture
          mucho. Nexus propone el servicio cuando el cliente, el monto y la fecha se parecen; tú confirmas.
        </p>
        {!lista.conSql && (
          <p className="text-[13px] text-warn-ink">Falta correr el SQL de la tanda 2: la lista se ve, pero los clics no se guardan todavía.</p>
        )}
        {!lista.conSqlDeLicencias && (
          <p className="text-[13px] text-warn-ink">Falta correr el SQL de la licencia de cada venta: se ve lo que propone Nexus, pero corregirlo no se guarda todavía.</p>
        )}
      </div>
      {GRUPOS.map((g) => {
        const delGrupo = lista.pendientes.filter((v) => v.licencia.grupo === g);
        if (!delGrupo.length) return null;
        const suma = delGrupo.reduce((t, v) => t + v.descubierto, 0);
        return (
          <div key={g}>
            <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5 border-t border-line bg-surface-muted px-4 py-2">
              <h3 className="text-[13px] font-semibold text-fg">{TITULO_DEL_GRUPO[g]}</h3>
              <span className="text-xs text-fg-muted">
                {delGrupo.length === 1 ? "1 venta" : `${delGrupo.length} ventas`} · {fmtMontoLibro(Math.round(suma), "USD")} sin cobro
              </span>
              <span className="w-full text-xs text-fg-secondary">{AYUDA_DEL_GRUPO[g]}</span>
            </div>
      {delGrupo.map((v) => (
        <div key={v.id} className="flex flex-col gap-2 border-t border-line px-4 py-3">
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
            <span className="min-w-0 flex-[1_1_300px] text-sm font-semibold text-fg">{v.nombre}</span>
            <span className="shrink-0 text-[13px] tabular-nums text-fg-secondary">{fmtMontoLibro(Math.round(v.descubierto), "USD")}</span>
          </div>
          <span className="text-xs text-fg-muted">
            {v.clienteNombre ?? "Sin cliente en Nexus"} · ganada el {diaCorto(v.fechaCierre)} · vendida por {fmtMontoLibro(Math.round(v.monto), "USD")}
          </span>
          <LicenciaDeLaFila
            v={v}
            responde={responde}
            enviando={enviando !== null}
            guardando={enviando === `l:${v.id}`}
            corrigiendo={corrigiendo === v.id}
            onCorregir={() => setCorrigiendo(v.id)}
            onCancelar={() => setCorrigiendo(null)}
            onDecidir={(d) => void decidirLicencia(v.id, d)}
          />

          {v.estado === "ESPERA_A_ALEX" && v.pregunta ? (
            <div className="flex flex-col gap-1.5 rounded-lg bg-surface-muted px-3 py-2">
              <span className="text-[13px] font-semibold text-fg">Espera a Alex: {v.pregunta.texto}</span>
              <span className="text-xs text-fg-secondary">{QUE_PASA.ESPERA_A_ALEX}</span>
              {responde ? (
                <div className="flex flex-wrap gap-1.5">
                  {RESPUESTAS_DE[v.pregunta.tipo].map((r) => (
                    <Button key={r} size="xs" variant={r === RESPUESTAS_DE[v.pregunta!.tipo][0] ? "primary" : "secondary"} disabled={enviando !== null} onClick={() => setRespondiendo({ v, respuesta: r })}>
                      {TEXTO_DE_LA_RESPUESTA[r]}
                    </Button>
                  ))}
                </div>
              ) : (
                <span className="text-xs text-fg-muted">Lo contesta dirección.</span>
              )}
            </div>
          ) : (
            <>
              {v.contratoTerminado && (
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-lg bg-surface-muted px-3 py-2 text-[13px]">
                  <span className="min-w-0 flex-[1_1_320px] leading-[1.45] text-fg-secondary">
                    <span className="font-semibold text-fg">El contrato terminó:</span> {v.contratoTerminado.motivo} La venta no genera cobro.
                  </span>
                  <Button size="xs" variant="primary" disabled={enviando !== null} onClick={() => setTerminando(v)}>
                    {enviando === `t:${v.id}` ? "Guardando…" : v.contratoTerminado.boton}
                  </Button>
                </div>
              )}
              {v.respuesta && (
                <span className="text-xs text-fg-secondary">
                  Dirección dijo: {v.respuesta.texto} <span className="text-fg-muted">({v.respuesta.por.split("@")[0]})</span>
                  {/* Mientras la venta no tiene servicio, dirección puede corregir lo que dijo (gana la respuesta más nueva). */}
                  {responde && v.pregunta && v.estado !== "AMARRADA" && cambiando !== v.id && (
                    <>
                      {" · "}
                      <Button size="xs" variant="link" disabled={enviando !== null} onClick={() => setCambiando(v.id)}>
                        Cambiar la respuesta
                      </Button>
                    </>
                  )}
                </span>
              )}
              {responde && v.pregunta && v.respuesta && cambiando === v.id && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {RESPUESTAS_DE[v.pregunta.tipo].map((r) => (
                    <Button key={r} size="xs" variant="secondary" disabled={enviando !== null} onClick={() => setRespondiendo({ v, respuesta: r })}>
                      {TEXTO_DE_LA_RESPUESTA[r]}
                    </Button>
                  ))}
                  <Button size="xs" variant="link" onClick={() => setCambiando(null)}>
                    Cancelar
                  </Button>
                </div>
              )}
              {v.plan && (
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-lg bg-surface-muted px-3 py-2 text-[13px]">
                  <span className="min-w-0 flex-[1_1_320px] leading-[1.45] text-fg-secondary">
                    <span className="font-semibold text-fg">{v.estado === "AMARRADA" ? "El plan quedó a medias:" : "Nexus propone el plan:"}</span>{" "}
                    {v.plan.meses.length} cuotas de {fmtMontoLibro(v.plan.cuotaMensual, v.plan.moneda)}, de {mes(v.plan.meses[0]!)} a{" "}
                    {mes(v.plan.meses[v.plan.meses.length - 1]!)}. Cada mes, {fmtMontoLibro(v.plan.servicioPorMes, v.plan.moneda)} de servicio (
                    {Math.round(v.plan.parteDeServicio * 1000) / 10} %) y {fmtMontoLibro(v.plan.licenciaPorMes, v.plan.moneda)} de licencia, en su
                    línea aparte.
                  </span>
                  <Button size="xs" variant="primary" disabled={enviando !== null} onClick={() => setCreando(v)}>
                    {v.estado === "AMARRADA" ? "Terminar el plan" : "Crear el plan"}
                  </Button>
                </div>
              )}
              {/* Con un plan propuesto, el servicio que Nexus ve en Cobranza sigue a la vista: si ya está cargado, se amarra a ese. */}
              {!(v.plan && !v.propuesta) && !(v.plan && v.estado === "AMARRADA") && (
                <span className="text-xs text-fg-secondary">
                  {v.propuesta ? (
                    <>
                      <span className="font-semibold text-fg">Nexus propone {v.propuesta.porque.startsWith("«") ? "" : `«${v.propuesta.texto}»: `}</span>
                      {v.propuesta.porque}
                    </>
                  ) : (
                    QUE_PASA[v.estado]
                  )}
                </span>
              )}
              {v.estado !== "SIN_CLIENTE" && !(v.plan && v.estado === "AMARRADA") && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {v.propuesta && (
                    <>
                      <Button size="xs" variant="primary" disabled={enviando !== null} onClick={() => void amarrar(v.id, v.propuesta!.servicioId, "AMARRA")}>
                        {enviando === `${v.id}:${v.propuesta.servicioId}` ? "Guardando…" : "Amarrar"}
                      </Button>
                      <Button size="xs" variant="secondary" disabled={enviando !== null} onClick={() => void amarrar(v.id, v.propuesta!.servicioId, "NO_ES")}>
                        No es este servicio
                      </Button>
                    </>
                  )}
                  {v.opciones.length > 0 && (
                    <Selector
                      etiqueta={`Elegir el servicio que cobra «${v.nombre}»`}
                      placeholder={v.propuesta ? "Otro servicio" : "Elegir el servicio"}
                      disabled={enviando !== null}
                      opciones={v.opciones.filter((o) => o.value !== v.propuesta?.servicioId)}
                      onElegir={(servicioId) => void amarrar(v.id, servicioId, "AMARRA")}
                    />
                  )}
                </div>
              )}
            </>
          )}
        </div>
      ))}
          </div>
        );
      })}

      {lista.pagaElCliente.length > 0 && (
        <div className="border-t border-line px-4 py-3">
          <button type="button" className="flex w-full flex-wrap items-baseline gap-x-2 text-left text-[13px]" aria-expanded={verPagaElCliente} onClick={() => setVerPagaElCliente((x) => !x)}>
            <span className="font-semibold text-fg">
              La paga el cliente a HubSpot (Smarteam cobra la comisión) · {lista.pagaElCliente.length} · {fmtMontoLibro(Math.round(totalPagaElCliente), "USD")}
            </span>
            <span className="text-xs text-fg-muted">no son ventas sin plan: la comisión entra por las comisiones de HubSpot</span>
            <span className="ml-auto text-xs font-semibold text-brand">{verPagaElCliente ? "Ocultar" : "Ver"}</span>
          </button>
          {verPagaElCliente && (
            <ul className="mt-2 flex flex-col">
              {lista.pagaElCliente.map((x) => (
                <li key={x.id} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-t border-line py-2 text-[13px] first:border-t-0">
                  <span className="min-w-0 flex-[1_1_320px] leading-[1.45] text-fg-secondary">
                    <span className="font-semibold text-fg">{x.nombre}</span>
                    {x.clienteNombre ? ` · ${x.clienteNombre}` : ""}
                    {x.monto !== null ? ` · ${fmtMontoLibro(Math.round(x.monto), "USD")}` : ""}
                    <span className="block text-xs">
                      {x.decididoPor ? x.porque : `Nexus: ${x.porque}`}
                    </span>
                  </span>
                  <span className="flex flex-wrap gap-1.5">
                    {!x.decididoPor && (!x.laDecideDireccion || responde) && (
                      <Button size="xs" variant="primary" disabled={enviando !== null} onClick={() => void decidirLicencia(x.id, "LICENCIA_DIRECTA")}>
                        {enviando === `l:${x.id}` ? "Guardando…" : "Confirmar"}
                      </Button>
                    )}
                    <Button size="xs" variant="secondary" disabled={enviando !== null} onClick={() => void decidirLicencia(x.id, "SERVICIO")}>
                      {TEXTO_DE_LA_DECISION.SERVICIO}
                    </Button>
                    <Button size="xs" variant="secondary" disabled={enviando !== null} onClick={() => void decidirLicencia(x.id, "LICENCIA_REVENTA")}>
                      {TEXTO_DE_LA_DECISION.LICENCIA_REVENTA}
                    </Button>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {lista.amarradasPorNexus.length > 0 && (
        <div className="border-t border-line px-4 py-3">
          <button type="button" className="flex w-full flex-wrap items-baseline gap-x-2 text-left text-[13px]" aria-expanded={verAmarradas} onClick={() => setVerAmarradas((x) => !x)}>
            <span className="font-semibold text-fg">Amarradas por Nexus ({lista.amarradasPorNexus.length})</span>
            <span className="text-xs text-fg-muted">mismo cliente, monto y fecha, con un solo servicio posible</span>
            <span className="ml-auto text-xs font-semibold text-brand">{verAmarradas ? "Ocultar" : "Ver"}</span>
          </button>
          {verAmarradas && (
            <ul className="mt-2 flex flex-col">
              {lista.amarradasPorNexus.map((a) => (
                <li key={a.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-line py-2 text-[13px] first:border-t-0">
                  <span className="min-w-0 flex-[1_1_320px] leading-[1.45] text-fg-secondary">
                    <span className="font-semibold text-fg">{a.nombre}</span>
                    {a.clienteNombre ? ` · ${a.clienteNombre}` : ""}
                    {a.monto !== null ? ` · ${fmtMontoLibro(Math.round(a.monto), "USD")}` : ""} → {a.servicio}
                  </span>
                  <Button size="xs" variant="secondary" disabled={enviando !== null} onClick={() => void amarrar(a.id, a.servicioId, "NO_ES")}>
                    No es este servicio
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {respondiendo && (
        <Responder
          r={respondiendo}
          enviando={enviando !== null}
          onCancel={() => setRespondiendo(null)}
          onEnviar={async (cuerpo) => {
            const ok = await enviar<{ venta: string }>(`r:${respondiendo.v.id}`, "/api/finanzas/amarre-de-ventas/respuesta", { ventaId: respondiendo.v.id, ...cuerpo }, (x) => `Quedó anotado qué es «${x.venta}».`);
            if (ok) {
              setRespondiendo(null);
              setCambiando(null);
            }
          }}
        />
      )}
      {creando?.plan && (
        <ConfirmDialog
          open
          title={creando.estado === "AMARRADA" ? `¿Terminar el plan de «${creando.nombre}»?` : `¿Crear el plan de «${creando.nombre}»?`}
          description={
            creando.estado === "AMARRADA"
              ? `El servicio que Nexus creó para esta venta quedó sin su plan o sin sus cuotas. Nexus le pone las ${creando.plan.meses.length} cuotas de ` +
                `${fmtMontoLibro(creando.plan.cuotaMensual, creando.plan.moneda)}, de ${mes(creando.plan.meses[0]!)} a ${mes(creando.plan.meses[creando.plan.meses.length - 1]!)}, sin crear otro servicio.`
              : `Nexus crea en Cobranza un servicio de ${fmtMontoLibro(creando.plan.cuotaMensual * creando.plan.meses.length, creando.plan.moneda)} con ` +
                `${creando.plan.meses.length} cuotas de ${fmtMontoLibro(creando.plan.cuotaMensual, creando.plan.moneda)}, de ${mes(creando.plan.meses[0]!)} a ` +
                `${mes(creando.plan.meses[creando.plan.meses.length - 1]!)}, y lo amarra a la venta. La parte de licencia la separa el contrato de licencias de ` +
                `la cuenta. Si la cuenta ya tiene un servicio o cuotas en esos meses, Nexus no crea otro: amárrala a ese. Se puede editar o borrar en Cobranza como cualquier servicio.`
          }
          confirmLabel={creando.estado === "AMARRADA" ? "Terminar el plan" : "Crear el plan"}
          onConfirm={async () => {
            const v = creando;
            setCreando(null);
            await enviar<{ cuotas: number }>(`p:${v.id}`, "/api/finanzas/amarre-de-ventas/plan", { ventaId: v.id }, (r) => `Quedó el plan con ${r.cuotas === 1 ? "una cuota" : `${r.cuotas} cuotas`}.`);
          }}
          onCancel={() => setCreando(null)}
        />
      )}
      {terminando?.contratoTerminado && (
        <ConfirmDialog
          open
          title={`¿«${terminando.nombre}» no genera cobro?`}
          description={
            `${terminando.contratoTerminado.motivo} La venta sale de esta lista y de Seguimiento con ese motivo (sigue contando como vendida). ` +
            `Los servicios activos de ${terminando.clienteNombre ?? "la cuenta"} que empezaron hasta ${mesLargo(terminando.contratoTerminado.mes)} ` +
            `quedan terminados, sin pasar por la papelera. Uno con cuotas sin cobrar no se termina, y uno que empezó después tampoco: ` +
            `al guardar, Nexus te dice cuáles terminó y cuáles siguen. Para reactivar uno, hazlo en Cobranza.`
          }
          confirmLabel="Sí, no genera cobro"
          onConfirm={async () => {
            const v = terminando;
            setTerminando(null);
            await enviar<{ venta: string; terminados: string[]; siguenActivos: string[] }>(
              `t:${v.id}`,
              "/api/finanzas/amarre-de-ventas/contrato-terminado",
              { ventaId: v.id },
              (r) =>
                `«${r.venta}» no genera cobro.` +
                (r.terminados.length ? ` ${r.terminados.length === 1 ? "Quedó terminado 1 servicio" : `Quedaron terminados ${r.terminados.length} servicios`}.` : "") +
                (r.siguenActivos.length ? ` Siguen activos, con cuotas sin cobrar: ${r.siguenActivos.join(", ")}.` : ""),
            );
          }}
          onCancel={() => setTerminando(null)}
        />
      )}
    </section>
  );
}

/**
 * Qué es la venta, en una línea: el grupo y su porqué, cuánto es cada cosa si es mixta, y los tres botones para corregirlo
 * (a la vista cuando Nexus no sabe; detrás de «Corregir» cuando sí).
 */
function LicenciaDeLaFila({
  v,
  responde,
  enviando,
  guardando,
  corrigiendo,
  onCorregir,
  onCancelar,
  onDecidir,
}: {
  v: VentaSinServicio;
  /** Quien mira es dirección: en un cliente que revende, o sin cliente, solo dirección dice «La paga el cliente a HubSpot». */
  responde: boolean;
  enviando: boolean;
  guardando: boolean;
  corrigiendo: boolean;
  onCorregir: () => void;
  onCancelar: () => void;
  onDecidir: (d: DecisionDeLicencia) => void;
}) {
  const l = v.licencia;
  const porDecidir = l.grupo === "POR_DECIDIR";
  // La propuesta de Nexus primero; lo que ya decidió una persona no se ofrece otra vez.
  const opciones = [...DECISIONES_DE_LICENCIA]
    .sort((a, b) => Number(b === l.propuesta) - Number(a === l.propuesta))
    .filter((d) => d !== l.decision && (d !== "LICENCIA_DIRECTA" || !l.laDecideDireccion || responde));
  const botones = (
    <div className="flex flex-wrap items-center gap-1.5">
      {l.partes && <span className="w-full text-xs text-fg-muted">Lo que elijas vale para la venta entera.</span>}
      {opciones.map((d) => (
        <Button key={d} size="xs" variant={d === l.propuesta ? "primary" : "secondary"} disabled={enviando} onClick={() => onDecidir(d)}>
          {guardando && d === l.propuesta ? "Guardando…" : TEXTO_DE_LA_DECISION[d]}
        </Button>
      ))}
      {!porDecidir && (
        <Button size="xs" variant="link" onClick={onCancelar}>
          Cancelar
        </Button>
      )}
      {l.laDecideDireccion && !responde && (
        <span className="text-xs text-fg-muted">
          Si la paga directo a HubSpot, lo dice dirección: {v.clienteNombre ? "el cliente le compra licencias a Smarteam." : "la venta todavía no tiene cliente en Nexus."}
        </span>
      )}
    </div>
  );
  const quien = l.decididoPor ? "" : "Nexus: ";
  return (
    <div className={porDecidir ? "flex flex-col gap-1.5 rounded-lg bg-surface-muted px-3 py-2" : "flex flex-col gap-1.5"}>
      <span className="text-xs text-fg-secondary">
        {porDecidir ? (
          <span className="font-semibold text-fg">¿Licencia o servicio? </span>
        ) : (
          <span className="font-semibold text-fg">{TITULO_DEL_GRUPO[l.grupo]}. </span>
        )}
        {l.porque ? `${quien}${l.porque}` : ""}
        {l.partes && (
          <>
            {" "}
            De lo vendido, {fmtMontoLibro(Math.round(l.partes.servicio), "USD")} es servicio
            {l.partes.reventa > 0 ? ` y ${fmtMontoLibro(Math.round(l.partes.reventa), "USD")} licencia que revendemos` : ""}
            {l.partes.directa > 0 ? ` y ${fmtMontoLibro(Math.round(l.partes.directa), "USD")} licencia que el cliente le paga a HubSpot (no se cobra)` : ""}.
          </>
        )}
        {!porDecidir && !corrigiendo && (
          <>
            {" "}
            <Button size="xs" variant="link" disabled={enviando} onClick={onCorregir}>
              Corregir
            </Button>
          </>
        )}
      </span>
      {(porDecidir || corrigiendo) && botones}
    </div>
  );
}

/** La respuesta de dirección. Con «Sí, es solo el servicio» pide lo que factura el contrato al mes (Nexus lo estima). */
function Responder({
  r,
  enviando,
  onCancel,
  onEnviar,
}: {
  r: Respondiendo;
  enviando: boolean;
  onCancel: () => void;
  onEnviar: (cuerpo: { respuesta: RespuestaALaPregunta; cuotaMensual: number | null; moneda: "USD" | "CRC" | null; nota: string | null }) => Promise<void>;
}) {
  const conCuota = r.respuesta === "SOLO_EL_SERVICIO";
  // Al corregir una respuesta, arranca con lo que dirección ya había dicho; si no, con lo que estima Nexus.
  const antes = r.v.respuesta?.cuotaMensual && r.v.respuesta.moneda ? { monto: r.v.respuesta.cuotaMensual, moneda: r.v.respuesta.moneda } : null;
  const sugerida = r.v.cuotaSugerida;
  const inicial = antes ?? sugerida;
  const [cuota, setCuota] = useState(inicial ? String(inicial.monto) : "");
  const [moneda, setMoneda] = useState<"USD" | "CRC">(inicial?.moneda === "USD" ? "USD" : "CRC");
  const [nota, setNota] = useState(r.v.respuesta?.nota ?? "");
  const leida = cuota.trim() ? numeroDelCampo(cuota) : null;
  const valida = !conCuota || (leida !== null && Number.isFinite(leida) && leida > 0);
  return (
    <Modal
      open
      onClose={onCancel}
      title={TEXTO_DE_LA_RESPUESTA[r.respuesta]}
      description={r.v.pregunta?.texto}
      footer={
        <>
          <Button variant="secondary" onClick={onCancel}>
            Cancelar
          </Button>
          <Button
            variant="primary"
            disabled={enviando || !valida}
            onClick={() => void onEnviar({ respuesta: r.respuesta, cuotaMensual: conCuota ? leida : null, moneda: conCuota ? moneda : null, nota: nota.trim() || null })}
          >
            {enviando ? "Guardando…" : "Guardar la respuesta"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        {conCuota && (
          <>
            <p className="text-[13px] leading-[1.45] text-fg-secondary">
              ¿Cuánto factura el contrato cada mes, servicio y licencia juntos y sin IVA (como todos los cobros de Nexus)? Con eso
              Nexus arma las tres cuotas y separa la licencia con el contrato de licencias de la cuenta.
              {sugerida ? ` Nexus estima ${fmtMontoLibro(sugerida.monto, sugerida.moneda)} desde la venta y la última tasa: corrígelo con el del contrato.` : ""}
            </p>
            <div className="grid grid-cols-[2fr_1fr] gap-3">
              <label className="flex flex-col gap-1">
                <span className="text-[13px] font-medium text-fg">Lo que factura al mes, sin IVA</span>
                <Input value={cuota} onChange={(e) => setCuota(e.target.value)} />
                {leida !== null && (
                  <span className={Number.isFinite(leida) ? "text-xs text-fg-secondary" : "text-xs text-danger-ink"}>
                    {Number.isFinite(leida) ? `Se guarda: ${fmtMontoLibro(leida, moneda)}` : "No se entiende el número."}
                  </span>
                )}
              </label>
              <div className="flex flex-col gap-1">
                <span className="text-[13px] font-medium text-fg">Moneda</span>
                <Segmentado
                  etiqueta="Moneda de la cuota"
                  opciones={[
                    { clave: "CRC", etiqueta: "Colones" },
                    { clave: "USD", etiqueta: "Dólares" },
                  ]}
                  valor={moneda}
                  onCambio={setMoneda}
                />
              </div>
            </div>
          </>
        )}
        <label className="flex flex-col gap-1.5">
          <span className="text-[13px] font-medium text-fg">Nota (opcional)</span>
          <Textarea value={nota} onChange={(e) => setNota(e.target.value)} rows={2} maxLength={300} />
        </label>
      </div>
    </Modal>
  );
}
