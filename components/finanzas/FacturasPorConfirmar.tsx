"use client";

/**
 * components/finanzas/FacturasPorConfirmar.tsx — la lista «Facturas por confirmar» de Finanzas › Pendientes (plan
 * «Finanzas sin diferencias», paso 4, 2026-12-13).
 *
 * Las facturas que Nexus no clasifica solo (sin cuenta en Nexus, a un aliado sin comisión, o con su número ya en una
 * comisión o un ingreso variable: «toda factura cuenta una vez», 13 dic), con su propuesta y
 * cuatro botones: Servicio, Licencia, Comisión y No es venta. Un clic guarda la clase con quién y cuándo
 * (/api/finanzas/facturas/clase). Mientras nadie confirme, la factura cuenta como servicio.
 * Abajo, plegadas, las que se confirmaron en los últimos 30 días: un clic equivocado se corrige con otro clic.
 */
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui";
import { useToast } from "@/components/ui/Toast";
import { fetchJson, ApiError } from "@/lib/api/fetch-json";
import { CLASES_CONFIRMABLES, NOMBRE_DE_LA_CLASE, type ClaseConfirmable, type FacturaPorConfirmar } from "@/lib/finanzas/clase-de-factura";
import { fmtMontoLibro } from "@/lib/cobranza/montos";

const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const fecha = (iso: string) => `${Number(iso.slice(8, 10))} ${MESES[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}`;

/** Los botones con la propuesta de Nexus primero. */
function enOrden(propuesta: ClaseConfirmable | null): ClaseConfirmable[] {
  return propuesta ? [propuesta, ...CLASES_CONFIRMABLES.filter((c) => c !== propuesta)] : [...CLASES_CONFIRMABLES];
}

function Fila({ f, enviando, confirmar }: { f: FacturaPorConfirmar; enviando: string | null; confirmar: (f: FacturaPorConfirmar, c: ClaseConfirmable) => void }) {
  const actual = f.confirmada?.clase ?? null;
  return (
    <div className="flex flex-wrap items-center gap-x-3.5 gap-y-2.5 border-t border-line px-4 py-3">
      <div className="flex min-w-0 flex-[1_1_300px] flex-col gap-0.5">
        <span className="text-sm font-semibold text-fg">
          {f.esNota ? "Nota de crédito " : ""}
          {f.numero} · {f.cliente}
        </span>
        <span className="text-[13px] leading-[1.45] text-fg-secondary">
          {fecha(f.fechaISO)} · {f.porque}
          {f.confirmada ? ` Confirmada como ${NOMBRE_DE_LA_CLASE[f.confirmada.clase].toLowerCase()} por ${f.confirmada.por}.` : ""}
          {!f.confirmada && f.motivo === "SIN_CUENTA" && (
            <>
              {" "}
              <Link href={f.fuente === "ODOO" ? "/cobranza/odoo" : "/cobranza/mercury"} className="font-medium text-brand hover:text-brand-light">
                Emparejar el cliente
              </Link>
            </>
          )}
        </span>
      </div>
      <span className="shrink-0 text-[13px] tabular-nums text-fg-secondary">{fmtMontoLibro(f.neto, f.moneda)}</span>
      <div className="flex shrink-0 flex-wrap gap-1.5">
        {enOrden(actual ? null : f.propuesta).map((c) => (
          <Button
            key={c}
            size="xs"
            variant={c === (actual ?? f.propuesta) ? "primary" : "secondary"}
            disabled={enviando !== null || c === actual}
            onClick={() => confirmar(f, c)}
          >
            {enviando === `${f.id}:${c}` ? "Guardando…" : NOMBRE_DE_LA_CLASE[c]}
          </Button>
        ))}
      </div>
    </div>
  );
}

export default function FacturasPorConfirmar({ pendientes, confirmadas }: { pendientes: FacturaPorConfirmar[]; confirmadas: FacturaPorConfirmar[] }) {
  const router = useRouter();
  const toast = useToast();
  const [enviando, setEnviando] = useState<string | null>(null);

  async function confirmar(f: FacturaPorConfirmar, clase: ClaseConfirmable) {
    setEnviando(`${f.id}:${clase}`);
    try {
      await fetchJson("/api/finanzas/facturas/clase", { method: "POST", body: JSON.stringify({ fuente: f.fuente, facturaId: f.id, clase }) });
      toast.success(`${f.numero} cuenta como ${NOMBRE_DE_LA_CLASE[clase].toLowerCase()}.`);
      router.refresh();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "No se pudo guardar la clase.");
    } finally {
      setEnviando(null);
    }
  }

  if (pendientes.length === 0 && confirmadas.length === 0) return null;
  return (
    <section aria-label="Facturas por confirmar" className="rounded-xl border border-line bg-surface">
      <div className="space-y-1 px-4 pb-2.5 pt-3.5">
        <div className="flex items-baseline gap-2.5">
          <h2 className="text-[15px] font-semibold text-fg">Facturas por confirmar</h2>
          <span className="text-xs text-fg-muted">{pendientes.length === 1 ? "1 factura" : `${pendientes.length} facturas`}</span>
        </div>
        <p className="text-[13px] leading-[1.45] text-fg-secondary">
          Nexus no pudo decidir solo en qué línea cuentan. Elige la clase de cada una: mientras no la confirmes, cuenta como
          servicio.
        </p>
      </div>
      {pendientes.map((f) => (
        <Fila key={`${f.fuente}:${f.id}`} f={f} enviando={enviando} confirmar={(x, c) => void confirmar(x, c)} />
      ))}
      {confirmadas.length > 0 && (
        <details className="border-t border-line">
          <summary className="cursor-pointer px-4 py-3 text-[13px] font-semibold text-fg-secondary hover:text-fg">
            Confirmadas en los últimos 30 días ({confirmadas.length})
          </summary>
          {confirmadas.map((f) => (
            <Fila key={`${f.fuente}:${f.id}`} f={f} enviando={enviando} confirmar={(x, c) => void confirmar(x, c)} />
          ))}
        </details>
      )}
    </section>
  );
}
