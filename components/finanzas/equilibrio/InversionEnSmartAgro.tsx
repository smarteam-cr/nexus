"use client";

/**
 * Lo que Smarteam (CR Smarteam y Smarteam LLC) le pasó a Smart Agro, aparte del gasto (2026-12-11, cambio 6 de Finanzas). Es inversión en la
 * sociedad hermana: no entra a los egresos ni al punto de equilibrio. La regla: lib/finanzas/pase-a-smartagro.ts.
 */
import Link from "next/link";
import { fmtMontoLibro } from "@/lib/cobranza/montos";
import { nombreDelMes } from "@/lib/finanzas/lectura-equilibrio";
import type { PaseDelMes } from "@/lib/finanzas/pase-a-smartagro";
import { totalDelPase } from "@/lib/finanzas/pase-a-smartagro";

export default function InversionEnSmartAgro({
  periodos,
  porMes,
  moneda,
  sinConvertir,
}: {
  /** Los meses que se están mirando (el mismo rango de los gráficos). */
  periodos: readonly string[];
  porMes: Record<string, PaseDelMes>;
  moneda: string;
  sinConvertir: number;
}) {
  const total = totalDelPase(porMes, periodos);
  const conAlgo = periodos.filter((p) => (porMes[p]?.salio ?? 0) > 0 || (porMes[p]?.volvio ?? 0) > 0);
  const tope = Math.max(1, ...conAlgo.map((p) => porMes[p]!.salio));
  const m = (v: number) => fmtMontoLibro(v, moneda);

  return (
    <section aria-label="Inversión en Smart Agro" className="flex flex-col gap-3">
      <div className="flex flex-col gap-0.5">
        <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-fg-muted">Inversión en Smart Agro</span>
        <h2 className="text-lg font-semibold text-fg">Lo que se le pasó a Smart Agro, aparte del gasto de operar</h2>
      </div>
      <article className="flex flex-col gap-4 rounded-xl border border-line bg-surface p-5">
        <div className="flex flex-wrap gap-x-6 gap-y-2 text-[13px] text-fg-secondary">
          <span>
            Salió en estos meses: <strong className="tabular-nums text-fg">{m(total.salio)}</strong>
          </span>
          {total.volvio > 0 && (
            <span>
              Volvió: <strong className="tabular-nums text-fg">{m(total.volvio)}</strong> · neto{" "}
              <strong className="tabular-nums text-fg">{m(total.neto)}</strong>
            </span>
          )}
        </div>
        {conAlgo.length === 0 ? (
          <p className="text-[13px] text-fg-muted">En estos meses no hay nada anotado hacia Smart Agro.</p>
        ) : (
          <ul className="flex flex-col gap-1.5">
            {conAlgo.map((p) => {
              const d = porMes[p]!;
              return (
                <li key={p} className="grid grid-cols-[7rem_1fr_auto] items-center gap-3 text-[13px]">
                  <span className="text-fg-secondary">{nombreDelMes(p)} {p.slice(2, 4)}</span>
                  <span className="h-2 rounded-full bg-surface-muted">
                    <span className="block h-2 rounded-full bg-brand" style={{ width: `${((d.salio / tope) * 100).toFixed(2)}%` }} />
                  </span>
                  <span className="tabular-nums text-fg">
                    {m(d.salio)}
                    {d.volvio > 0 && <span className="text-fg-muted"> · volvió {m(d.volvio)}</span>}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
        <p className="text-[12px] leading-[18px] text-fg-muted">
          No cuenta como gasto ni mueve el punto de equilibrio: es plata que Smarteam pone por su sociedad hermana. Sale de
          la cuenta por cobrar de Smart Agro en Odoo y de lo anotado a mano en{" "}
          <Link href="/finanzas/companies" className="font-medium text-brand hover:underline">
            Sociedades
          </Link>
          {" "}(ahí se anota un pago que no está en Odoo, como el de la mercadería de Corea).
          {sinConvertir > 0 && ` ${sinConvertir} movimiento(s) sin tipo de cambio no se sumaron.`}
        </p>
      </article>
    </section>
  );
}
