"use client";

/**
 * components/finanzas/ReexpresionDelMes.tsx — «Con la fuente nueva» en el cierre de un mes cerrado (plan «Finanzas sin
 * diferencias», punto 8 y paso 7, 2026-12-13).
 *
 * Lo facturado y lo cobrado del mes como se cerró, como se ve hoy y con las facturas, con las cinco piezas que lo mueven
 * y cada cuota o factura por su nombre. «Reexpresar con la fuente nueva» lo confirma con un clic: queda quién, cuándo y
 * los números de antes y de después. Los números con que se cerró no cambian.
 */
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button, ConfirmDialog } from "@/components/ui";
import { useToast } from "@/components/ui/Toast";
import { fetchJson, ApiError } from "@/lib/api/fetch-json";
import { NOMBRE_DE_LA_PIEZA, PIEZAS } from "@/lib/finanzas/antes-y-despues";
import type { VistaDeLaReexpresion } from "@/lib/finanzas/reexpresion";
import { crDateParts } from "@/lib/jobs/time";

const miles = (n: number) => String(Math.round(Math.abs(n))).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
const usd = (x: number) => `${x < 0 ? "−" : ""}US$ ${miles(x)}`;
const conSigno = (x: number) => (Math.round(x) === 0 ? "0" : `${x > 0 ? "+" : "−"}${miles(x)}`);
const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const fecha = (iso: string) => `${Number(iso.slice(8, 10))} ${MESES[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}`;

const TH = "px-3 py-2 text-right text-[11px] font-medium uppercase tracking-widest text-fg-muted";
const TD = "px-3 py-2 text-right text-xs tabular-nums text-fg";

export default function ReexpresionDelMes({ v }: { v: VistaDeLaReexpresion }) {
  const router = useRouter();
  const toast = useToast();
  const [pidiendo, setPidiendo] = useState(false);

  async function reexpresar() {
    try {
      await fetchJson("/api/finanzas/cierre/reexpresion", {
        method: "POST",
        body: JSON.stringify({ periodo: v.periodo, facturado: v.conFacturas.facturado, cobrado: v.conFacturas.cobrado }),
      });
      toast.success("El mes quedó reexpresado con la fuente nueva.");
      setPidiendo(false);
      router.refresh();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "No se pudo reexpresar el mes.");
      setPidiendo(false);
    }
  }

  const c = v.confirmada;
  const filas: Array<{ nombre: string; clave: "facturado" | "cobrado" }> = [
    { nombre: "Lo facturado", clave: "facturado" },
    { nombre: "Lo cobrado", clave: "cobrado" },
  ];
  return (
    <section aria-label="Con la fuente nueva" className="rounded-xl border border-line bg-surface">
      <div className="space-y-1 px-4 pb-3 pt-3.5">
        <div className="flex flex-wrap items-baseline gap-2.5">
          <h2 className="text-sm font-semibold text-fg">Con la fuente nueva</h2>
          <span className="text-xs text-fg-muted">
            {v.alDia
              ? `Reexpresado por ${c!.por} el ${fecha(crDateParts(new Date(c!.en)).dateKey)}`
              : `Fuente nueva, sin confirmar: ${conSigno(v.contraElCierre.facturado)} contra el cierre`}
          </span>
        </div>
        <p className="text-[13px] leading-[1.45] text-fg-secondary">
          Con lo facturado y lo cobrado de las facturas de Odoo y Mercury, este mes cambia. Los números con que se
          cerró no se tocan: la reexpresión queda al lado, con quién la confirmó y cuándo.
          {c && !v.alDia && ` La última reexpresión (${c.por}, ${fecha(crDateParts(new Date(c.en)).dateKey)}) decía ${usd(c.despues.facturado)} facturado y ${usd(c.despues.cobrado)} cobrado: el mes cambió desde entonces.`}
        </p>
      </div>
      <div className="overflow-x-auto border-t border-line">
        <table className="w-full min-w-[560px]">
          <thead className="border-b border-line bg-surface-muted">
            <tr>
              <th className={`${TH} text-left`}>En dólares</th>
              <th className={TH}>Al cerrar</th>
              <th className={TH}>Con cuotas</th>
              <th className={TH}>Con facturas</th>
              <th className={TH}>Contra el cierre</th>
            </tr>
          </thead>
          <tbody>
            {filas.map((f) => (
              <tr key={f.clave} className="border-b border-line last:border-b-0">
                <td className={`${TD} text-left`}>{f.nombre}</td>
                <td className={TD}>{usd(v.alCerrar[f.clave])}</td>
                <td className={TD}>{usd(v.hoy[f.clave])}</td>
                <td className={`${TD} font-semibold`}>{usd(v.conFacturas[f.clave])}</td>
                <td className={TD}>{conSigno(v.contraElCierre[f.clave])}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {v.conFacturas.pagadoSinFecha > 0 && (
        <p className="px-4 py-2 text-xs text-fg-muted">
          Aparte, {usd(v.conFacturas.pagadoSinFecha)} de facturas de este mes que Odoo o Mercury dan por pagadas sin un pago
          con su día: no se cuentan como cobrado de ningún mes.
        </p>
      )}
      {v.conFacturas.conDiaAproximado > 0 && (
        <p className="px-4 py-2 text-xs text-fg-muted">
          De lo cobrado con facturas, {usd(v.conFacturas.conDiaAproximado)} van en un día aproximado: el vencimiento (o la
          fecha) de facturas de Mercury pagadas sin depósito, porque Mercury no dice qué día se pagaron.
        </p>
      )}
      <details className="border-t border-line">
        <summary className="cursor-pointer px-4 py-2.5 text-[13px] font-semibold text-fg-secondary hover:text-fg">
          Lo que mueve lo facturado de hoy a la fuente nueva
        </summary>
        <div className="space-y-3 px-4 pb-4">
          {PIEZAS.filter((p) => v.detalle[p].length).map((p) => (
            <div key={p} className="space-y-1">
              <h3 className="text-xs font-semibold text-fg">
                {p} · {NOMBRE_DE_LA_PIEZA[p]} <span className="font-normal text-fg-muted">({conSigno(v.piezas[p])})</span>
              </h3>
              <ul className="space-y-0.5">
                {v.detalle[p].map((l, i) => (
                  <li key={i} className="flex gap-3 text-xs text-fg-secondary">
                    <span className="min-w-0 flex-1">{l.texto}</span>
                    <span className="shrink-0 tabular-nums">{conSigno(l.monto)}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
          {PIEZAS.every((p) => !v.detalle[p].length) && <p className="text-xs text-fg-muted">Nada: lo facturado es igual de las dos formas.</p>}
        </div>
      </details>
      {!v.alDia && (
        <div className="flex flex-wrap items-center gap-3 border-t border-line px-4 py-3">
          <Button size="sm" variant="primary" disabled={!!v.noSePuede} onClick={() => setPidiendo(true)}>
            Reexpresar con la fuente nueva
          </Button>
          {v.noSePuede && <span className="text-xs text-fg-muted">{v.noSePuede}</span>}
        </div>
      )}
      <ConfirmDialog
        open={pidiendo}
        onCancel={() => setPidiendo(false)}
        onConfirm={reexpresar}
        title="¿Reexpresar este mes con la fuente nueva?"
        description={`Queda guardado que lo confirmaste: lo facturado pasa de ${usd(v.alCerrar.facturado)} a ${usd(v.conFacturas.facturado)} y lo cobrado de ${usd(v.alCerrar.cobrado)} a ${usd(v.conFacturas.cobrado)}, por el cambio de fuente a las facturas. Los números con que se cerró no cambian.`}
        confirmLabel="Reexpresar"
      />
    </section>
  );
}
