"use client";

/**
 * components/finanzas/PagosRetenidos.tsx — «Pagos retenidos» de Finanzas › Pendientes (plan «Finanzas sin diferencias»,
 * paso 7, 2026-12-13).
 *
 * Cuando el freno de la copia de los pagos retiene un lote (muchos pagos dejaron de venir de golpe de Odoo o Mercury),
 * los pagos siguen vigentes e INV66 avisa. Acá se ve cada lote (la fuente y la hora en que se retuvo), con sus facturas,
 * y dirección lo decide con un clic: «Deshacer estos pagos» (el contador los desconcilió de verdad) o «Dejarlos vigentes»
 * (fue una lectura mala). Queda quién y cuándo. Abajo, plegado, lo decidido en los últimos 30 días, con la salida de un
 * «dejarlos vigentes» equivocado. Quien no es de dirección ve la lista sin los botones.
 */
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button, ConfirmDialog } from "@/components/ui";
import { useToast } from "@/components/ui/Toast";
import { fetchJson, ApiError } from "@/lib/api/fetch-json";
import { fmtMontoLibro } from "@/lib/cobranza/montos";
import type { DecisionDelFreno, PagoRetenido, PagosRetenidos as Datos } from "@/lib/cobranza/pagos-retenidos";
import { crDateParts } from "@/lib/jobs/time";

/** El día de Costa Rica de un instante (una firma de las 19:00 no puede salir con la fecha de mañana). */
const diaCR = (iso: string) => crDateParts(new Date(iso)).dateKey;

const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const fecha = (iso: string) => `${Number(iso.slice(8, 10))} ${MESES[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}`;
const FUENTE = { ODOO: "Odoo", MERCURY: "Mercury" } as const;
const pagos = (n: number) => (n === 1 ? "1 pago" : `${n} pagos`);

type Decision = DecisionDelFreno | "DESHACER_LOS_VIGENTES";
interface Pidiendo {
  decision: Decision;
  ids: string[];
  fuente: string;
}

/** Los lotes: lo que retuvo el freno de una fuente en una misma copia. Cada uno con sus facturas. */
function porLote(lista: PagoRetenido[]) {
  const lotes = new Map<string, { fuente: PagoRetenido["fuente"]; retenidoEn: string; facturas: Map<string, { numero: string; cliente: string; pagos: PagoRetenido[] }> }>();
  for (const p of lista) {
    const k = `${p.fuente}|${p.retenidoEn}`;
    const lote = lotes.get(k) ?? { fuente: p.fuente, retenidoEn: p.retenidoEn, facturas: new Map() };
    const f = lote.facturas.get(p.numero) ?? { numero: p.numero, cliente: p.cliente, pagos: [] };
    f.pagos.push(p);
    lote.facturas.set(p.numero, f);
    lotes.set(k, lote);
  }
  return [...lotes.entries()].map(([clave, l]) => ({ clave, ...l, facturas: [...l.facturas.values()], ids: [...l.facturas.values()].flatMap((f) => f.pagos.map((p) => p.id)) }));
}

export default function PagosRetenidos({ datos, decide }: { datos: Datos; decide: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const [pidiendo, setPidiendo] = useState<Pidiendo | null>(null);

  async function decidir(p: Pidiendo) {
    try {
      await fetchJson("/api/finanzas/pagos-retenidos", { method: "POST", body: JSON.stringify({ decision: p.decision, pagoIds: p.ids }) });
      toast.success(p.decision === "DEJAR_VIGENTE" ? "Los pagos quedaron vigentes." : "Los pagos quedaron deshechos.");
      setPidiendo(null);
      router.refresh();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "No se pudo guardar la decisión.");
      setPidiendo(null);
      // La lista cambió: se trae la de ahora, así el próximo clic no vuelve a chocar.
      if (e instanceof ApiError && e.status === 409) router.refresh();
    }
  }

  if (datos.pagos.length === 0 && datos.decididos.length === 0) return null;
  const lotes = porLote(datos.pagos);
  const facturas = lotes.reduce((n, l) => n + l.facturas.length, 0);
  return (
    <section aria-label="Pagos retenidos" className={datos.pagos.length ? "rounded-xl border border-warn-line bg-warn-surface" : "rounded-xl border border-line bg-surface"}>
      <div className="space-y-1 px-4 pb-2.5 pt-3.5">
        <div className="flex items-baseline gap-2.5">
          <h2 className="text-[15px] font-semibold text-fg">Pagos retenidos</h2>
          <span className="text-xs text-fg-muted">
            {pagos(datos.pagos.length)} · {facturas === 1 ? "1 factura" : `${facturas} facturas`}
          </span>
        </div>
        {datos.pagos.length > 0 ? (
          <p className="text-[13px] leading-[1.45] text-fg-secondary">
            Odoo o Mercury dejaron de dar estos pagos de golpe. Nexus no los deshizo por si es una lectura mala: siguen contando
            como pagados. Si de verdad ya no están (los desconciliaron), deshazlos. Si siguen ahí, déjalos vigentes.
            {!decide && " Lo decide dirección: mientras tanto siguen contando como pagados."}
          </p>
        ) : (
          <p className="text-[13px] leading-[1.45] text-fg-secondary">No hay pagos retenidos. Lo decidido en los últimos 30 días queda abajo.</p>
        )}
      </div>
      {lotes.map((l) => (
        <div key={l.clave} className="border-t border-line">
          <p className="px-4 pt-2.5 text-xs font-semibold text-fg-secondary">
            {FUENTE[l.fuente]} · retenidos desde el {fecha(diaCR(l.retenidoEn))} · {pagos(l.ids.length)}
          </p>
          {l.facturas.map((f) => (
            <div key={f.numero} className="flex flex-wrap items-center gap-x-3.5 gap-y-1 px-4 py-1.5">
              <span className="min-w-0 flex-[1_1_300px] text-sm text-fg">
                <span className="font-semibold">{f.numero}</span> · {f.cliente}
              </span>
              <span className="shrink-0 text-[13px] tabular-nums text-fg-secondary">
                {f.pagos.map((p) => `${fmtMontoLibro(p.monto, p.moneda)} el ${fecha(p.fecha)}`).join(" · ")}
              </span>
            </div>
          ))}
          {decide && (
            <div className="flex flex-wrap gap-2 px-4 pb-3 pt-1.5">
              <Button size="sm" variant="secondary" onClick={() => setPidiendo({ decision: "DEJAR_VIGENTE", ids: l.ids, fuente: FUENTE[l.fuente] })}>
                Dejarlos vigentes
              </Button>
              <Button size="sm" variant="destructive" onClick={() => setPidiendo({ decision: "DESHACER", ids: l.ids, fuente: FUENTE[l.fuente] })}>
                Deshacer estos pagos
              </Button>
            </div>
          )}
        </div>
      ))}
      {datos.decididos.length > 0 && (
        <details className="border-t border-line">
          <summary className="cursor-pointer px-4 py-3 text-[13px] font-semibold text-fg-secondary hover:text-fg">
            Lo decidido: los últimos 30 días y lo que sigue vigente ({datos.decididos.length})
          </summary>
          <ul className="space-y-1.5 px-4 pb-3">
            {datos.decididos.map((d) => (
              <li key={`${d.en}|${d.por}|${d.decision}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-fg-secondary">
                <span className="min-w-0 flex-1">
                  {fecha(diaCR(d.en))}: {d.por} {d.decision === "DESHACER" ? "deshizo" : "dejó vigentes"} {pagos(d.pagos)} (
                  {d.facturas.slice(0, 8).join(", ")}
                  {d.facturas.length > 8 ? ` y ${d.facturas.length - 8} más` : ""}).
                </span>
                {decide && d.siguenVigentes.length > 0 && (
                  <Button size="xs" variant="ghost" onClick={() => setPidiendo({ decision: "DESHACER_LOS_VIGENTES", ids: d.siguenVigentes, fuente: "Odoo o Mercury" })}>
                    Deshacerlos
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </details>
      )}
      <ConfirmDialog
        open={pidiendo !== null}
        onCancel={() => setPidiendo(null)}
        onConfirm={() => decidir(pidiendo!)}
        title={pidiendo?.decision === "DEJAR_VIGENTE" ? "¿Dejar estos pagos vigentes?" : "¿Deshacer estos pagos?"}
        description={
          !pidiendo
            ? ""
            : pidiendo.decision === "DEJAR_VIGENTE"
              ? `${pagos(pidiendo.ids.length)} de ${pidiendo.fuente} siguen contando como pagados aunque ${pidiendo.fuente} no los dé. Si la factura trae otro pago, o ${pidiendo.fuente} los vuelve a dar, todo sigue como siempre.`
              : `${pagos(pidiendo.ids.length)} dejan de contar como pagados. Si ${pidiendo.fuente} los vuelve a dar, Nexus los vuelve a contar solo.`
        }
        confirmLabel={pidiendo?.decision === "DEJAR_VIGENTE" ? "Dejarlos vigentes" : "Deshacer los pagos"}
        variant={pidiendo?.decision === "DEJAR_VIGENTE" ? "default" : "destructive"}
      />
    </section>
  );
}
