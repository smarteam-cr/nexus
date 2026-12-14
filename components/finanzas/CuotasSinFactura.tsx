"use client";

/**
 * components/finanzas/CuotasSinFactura.tsx — «Cobros sin factura» de Finanzas › Pendientes (plan «Finanzas sin
 * diferencias», paso 7, 2026-12-13).
 *
 * Las cuotas que cuentan hoy y no tienen su factura en Odoo ni en Mercury (sin número, o con uno que no está). Con el
 * cambio de fuente salen de lo facturado y lo cobrado, así que cada una se revisa: amarrarla a la factura que propone
 * Nexus (un clic), elegir otra de su cuenta, o marcarla «no tiene factura» (queda como cobrado sin factura, aparte).
 * Abajo, plegadas, las marcadas: un clic equivocado se corrige con «quitar la marca».
 * Desde el 2026-12-14 (plan «Finanzas para 2027», tanda 1.2) también las programadas cuya factura ya existe: con
 * «Amarrar» o «No es esta factura».
 */
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button, Selector } from "@/components/ui";
import { useToast } from "@/components/ui/Toast";
import { fetchJson, ApiError } from "@/lib/api/fetch-json";
import { fmtMontoLibro } from "@/lib/cobranza/montos";
import type { CuotaSinFactura, ListaDeCuotasSinFactura } from "@/lib/finanzas/cuotas-sin-factura";
import { crDateParts } from "@/lib/jobs/time";

const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const fecha = (iso: string) => `${Number(iso.slice(8, 10))} ${MESES[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}`;

function Fila({ c, enviando, accion }: { c: CuotaSinFactura; enviando: string | null; accion: (c: CuotaSinFactura, a: Accion) => void }) {
  const ocupado = enviando !== null;
  const queEs = c.programada ? "Programada: su factura ya existe" : c.cobrada ? "Cobrada" : "Facturada, por cobrar";
  const cuando = c.fechaISO ? ` el ${fecha(c.fechaISO)}` : "";
  const numero = c.programada
    ? ` Cuota de ${MESES[Number(c.periodo.slice(5, 7)) - 1]} ${c.periodo.slice(0, 4)}, sin número todavía.`
    : c.motivo === "NUMERO_QUE_NO_ESTA"
      ? ` Anota el número ${c.numeroQueTiene}, que no está en Odoo ni en Mercury.`
      : " Sin número de factura.";
  return (
    <div className="flex flex-wrap items-center gap-x-3.5 gap-y-2.5 border-t border-line px-4 py-3">
      <div className="flex min-w-0 flex-[1_1_300px] flex-col gap-0.5">
        <span className="text-sm font-semibold text-fg">{c.cuenta}</span>
        <span className="text-[13px] leading-[1.45] text-fg-secondary">
          {queEs}
          {cuando}.{numero}
          {c.propuesta && ` Nexus propone ${c.propuesta.numero} (${fecha(c.propuesta.fechaISO)}, ${fmtMontoLibro(c.propuesta.neto, c.propuesta.moneda)} sin IVA): ${c.propuesta.porque}`}
          {c.marca && ` Marcada «no tiene factura» por ${c.marca.por} el ${fecha(crDateParts(new Date(c.marca.en)).dateKey)}.${c.marca.nota ? ` ${c.marca.nota}` : ""}`}
        </span>
      </div>
      <span className="shrink-0 text-[13px] tabular-nums text-fg-secondary">{fmtMontoLibro(c.monto, c.moneda)}</span>
      <div className="flex shrink-0 flex-wrap items-center gap-1.5">
        {c.marca ? (
          <Button size="xs" variant="secondary" disabled={ocupado} onClick={() => accion(c, { tipo: "QUITAR_MARCA" })}>
            {enviando === `${c.cobroId}:QUITAR_MARCA` ? "Guardando…" : "Quitar la marca"}
          </Button>
        ) : (
          <>
            {c.propuesta && (
              <Button size="xs" variant="primary" disabled={ocupado} onClick={() => accion(c, { tipo: "AMARRAR", numero: c.propuesta!.numero })}>
                {enviando === `${c.cobroId}:AMARRAR` ? "Guardando…" : `Amarrar a ${c.propuesta.numero}`}
              </Button>
            )}
            {c.otras.length > 0 && (
              <Selector
                etiqueta={`Elegir otra factura de ${c.cuenta}`}
                placeholder={c.propuesta ? "Otra factura" : "Elegir la factura"}
                disabled={ocupado}
                opciones={c.otras.map((f) => ({ value: f.numero, label: f.numero, hint: `${fecha(f.fechaISO)} · ${fmtMontoLibro(f.neto, f.moneda)} sin IVA${f.porque ? ` · ${f.porque}` : ""}` }))}
                onElegir={(numero) => accion(c, { tipo: "AMARRAR", numero })}
              />
            )}
            {c.programada ? (
              c.propuesta && (
                <Button size="xs" variant="secondary" disabled={ocupado} onClick={() => accion(c, { tipo: "NO_ES_ESTA", numero: c.propuesta!.numero })}>
                  {enviando === `${c.cobroId}:NO_ES_ESTA` ? "Guardando…" : "No es esta factura"}
                </Button>
              )
            ) : (
              <Button size="xs" variant="secondary" disabled={ocupado} onClick={() => accion(c, { tipo: "SIN_FACTURA" })}>
                {enviando === `${c.cobroId}:SIN_FACTURA` ? "Guardando…" : "No tiene factura"}
              </Button>
            )}
          </>
        )}
      </div>
    </div>
  );
}

type Accion = { tipo: "AMARRAR"; numero: string } | { tipo: "NO_ES_ESTA"; numero: string } | { tipo: "SIN_FACTURA" } | { tipo: "QUITAR_MARCA" };

export default function CuotasSinFactura({ lista }: { lista: ListaDeCuotasSinFactura }) {
  const router = useRouter();
  const toast = useToast();
  const [enviando, setEnviando] = useState<string | null>(null);

  async function accion(c: CuotaSinFactura, a: Accion) {
    setEnviando(`${c.cobroId}:${a.tipo}`);
    try {
      const cuerpo =
        a.tipo === "AMARRAR"
          ? // El número que se vio: si alguien se lo cambió a la cuota mientras tanto, el servidor responde 409.
            { accion: "AMARRAR", cobroId: c.cobroId, numero: a.numero, numeroVisto: c.numeroQueTiene }
          : a.tipo === "NO_ES_ESTA"
            ? { accion: "NO_ES_ESTA", cobroId: c.cobroId, numero: a.numero }
            : { accion: a.tipo, cobroId: c.cobroId };
      await fetchJson("/api/finanzas/cuotas-sin-factura", { method: "POST", body: JSON.stringify(cuerpo) });
      toast.success(
        a.tipo === "AMARRAR"
          ? `La cuota de ${c.cuenta} quedó amarrada a ${a.numero}.`
          : a.tipo === "NO_ES_ESTA"
            ? `Nexus no le vuelve a proponer ${a.numero} a la cuota de ${c.cuenta}.`
            : a.tipo === "SIN_FACTURA"
            ? `La cuota de ${c.cuenta} quedó marcada sin factura.`
            : `Se quitó la marca de la cuota de ${c.cuenta}.`,
      );
      router.refresh();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "No se pudo guardar.");
    } finally {
      setEnviando(null);
    }
  }

  const { pendientes, marcadas } = lista;
  if (pendientes.length === 0 && marcadas.length === 0) return null;
  const conPropuesta = pendientes.filter((c) => c.propuesta).length;
  return (
    <section aria-label="Cobros sin factura" className="rounded-xl border border-line bg-surface">
      <div className="space-y-1 px-4 pb-2.5 pt-3.5">
        <div className="flex items-baseline gap-2.5">
          <h2 className="text-[15px] font-semibold text-fg">Cobros sin factura</h2>
          <span className="text-xs text-fg-muted">
            {pendientes.length === 1 ? "1 cuota" : `${pendientes.length} cuotas`}
            {conPropuesta ? ` · ${conPropuesta} con propuesta` : ""}
          </span>
        </div>
        <p className="text-[13px] leading-[1.45] text-fg-secondary">
          Cuentan hoy en lo facturado y no tienen su factura en Odoo ni en Mercury. Cuando lo facturado salga de las facturas,
          una cuota sin factura deja de contar. Amárrala a su factura, o márcala «no tiene factura»: queda como cobrado sin
          factura, en una línea aparte. También salen las programadas cuya factura ya existe: amárrala, o dile a Nexus que
          no es esa.
        </p>
      </div>
      {pendientes.map((c) => (
        <Fila key={c.cobroId} c={c} enviando={enviando} accion={(x, a) => void accion(x, a)} />
      ))}
      {marcadas.length > 0 && (
        <details className="border-t border-line">
          <summary className="cursor-pointer px-4 py-3 text-[13px] font-semibold text-fg-secondary hover:text-fg">
            Marcadas «no tiene factura» ({marcadas.length})
          </summary>
          {marcadas.map((c) => (
            <Fila key={c.cobroId} c={c} enviando={enviando} accion={(x, a) => void accion(x, a)} />
          ))}
        </details>
      )}
    </section>
  );
}
