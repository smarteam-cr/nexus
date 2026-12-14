"use client";

/**
 * components/finanzas/CuentaDosVeces.tsx — «Cuenta dos veces» de Finanzas › Pendientes (plan «Finanzas para 2027»,
 * tanda 1.2, 2026-12-14).
 *
 * Dos registros que parecen la misma plata cargada dos veces: una comisión de aliado y un ingreso variable con el mismo
 * número de factura, o dos comisiones del mismo aliado por el mismo monto en el mismo mes. Cada par trae el porqué y la
 * propuesta de Nexus en el primer botón; elegir cuál queda borra el otro (su copia queda guardada), y «Son distintas»
 * lo saca de la lista. Antes de borrar, se confirma en un diálogo.
 */
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button, ConfirmDialog } from "@/components/ui";
import { useToast } from "@/components/ui/Toast";
import { fetchJson, ApiError } from "@/lib/api/fetch-json";
import type { DobleParaRevisar, OpcionDelDoble } from "@/lib/finanzas/cuenta-dos-veces";
import { fmtMontoLibro } from "@/lib/cobranza/montos";

const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const diaCorto = (iso: string) => `${Number(iso.slice(8, 10))} ${MESES[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}`;

interface Pidiendo {
  par: DobleParaRevisar;
  opcion: OpcionDelDoble;
}

export default function CuentaDosVeces({ pares }: { pares: DobleParaRevisar[] }) {
  const router = useRouter();
  const toast = useToast();
  const [enviando, setEnviando] = useState<string | null>(null);
  const [pidiendo, setPidiendo] = useState<Pidiendo | null>(null);

  async function decidir({ par, opcion }: Pidiendo) {
    setEnviando(par.clave);
    try {
      const r = await fetchJson<{ borrado: string | null; facturas: string[] }>("/api/finanzas/cuenta-dos-veces", {
        method: "POST",
        body: JSON.stringify({ clave: par.clave, decision: opcion.decision, borrar: opcion.borrar }),
      });
      toast.success(
        r.borrado
          ? `Se borró ${r.borrado.charAt(0).toLowerCase()}${r.borrado.slice(1)}.${r.facturas.length ? ` ${r.facturas.join(" y ")} quedó confirmada.` : ""}`
          : "Quedó anotado que son distintas.",
      );
      setPidiendo(null);
      router.refresh();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "No se pudo guardar.");
    } finally {
      setEnviando(null);
    }
  }

  if (pares.length === 0) return null;
  const borra = pidiendo?.opcion.borrar ? [pidiendo.par.a, pidiendo.par.b].find((l) => l.id === pidiendo.opcion.borrar) : null;
  return (
    <section aria-label="Cuenta dos veces" className="rounded-xl border border-line bg-surface">
      <div className="space-y-1 px-4 pb-2.5 pt-3.5">
        <div className="flex items-baseline gap-2.5">
          <h2 className="text-[15px] font-semibold text-fg">Cuenta dos veces</h2>
          <span className="text-xs text-fg-muted">{pares.length === 1 ? "1 par" : `${pares.length} pares`}</span>
        </div>
        <p className="text-[13px] leading-[1.45] text-fg-secondary">
          Dos registros que parecen la misma plata cargada dos veces: los dos suman a la caja. Elige cuál queda; el otro se
          borra y su copia queda guardada. Si no es la misma plata, «Son distintas».
        </p>
      </div>
      {pares.map((par) => (
        <div key={par.clave} className="flex flex-wrap items-center gap-x-3.5 gap-y-2.5 border-t border-line px-4 py-3">
          <div className="flex min-w-0 flex-[1_1_360px] flex-col gap-0.5">
            <span className="text-sm font-semibold text-fg">{par.tipo === "COMISION_E_INGRESO" ? "Comisión e ingreso variable" : "Dos comisiones"}</span>
            <span className="text-[13px] leading-[1.45] text-fg-secondary">{par.porque}</span>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-1.5">
            {par.opciones.map((o, i) => (
              <Button
                key={`${o.decision}:${o.borrar ?? ""}`}
                size="xs"
                variant={i === 0 && par.propuesta ? "primary" : "secondary"}
                disabled={enviando !== null}
                onClick={() => (o.borrar ? setPidiendo({ par, opcion: o }) : void decidir({ par, opcion: o }))}
              >
                {enviando === par.clave && !o.borrar ? "Guardando…" : o.texto}
              </Button>
            ))}
          </div>
        </div>
      ))}
      {pidiendo && borra && (
        <ConfirmDialog
          open
          title={`¿Borrar ${borra.nombre.charAt(0).toLowerCase()}${borra.nombre.slice(1)}?`}
          description={
            // El texto del botón dice CUÁL (su factura, su fecha, cobrada o por cobrar): el diálogo lo repite.
            `${pidiendo.opcion.texto}: ${borra.nombre.charAt(0).toLowerCase()}${borra.nombre.slice(1)} del ${diaCorto(borra.fechaISO)}, ` +
            `${fmtMontoLibro(borra.monto, borra.moneda)}${borra.cobrada === null ? "" : borra.cobrada ? ", cobrada" : ", por cobrar"}. ` +
            `Deja de sumar a la caja y a lo cobrado. Su copia queda guardada con tu nombre, por si hay que volver a cargarla.` +
            (pidiendo.par.facturas.length && pidiendo.opcion.decision !== "SE_ANULA"
              ? ` ${pidiendo.par.facturas.map((f) => f.numero).join(" y ")} quedará como «${pidiendo.opcion.decision === "QUEDA_EL_INGRESO" ? "No es venta" : "Comisión"}».`
              : "")
          }
          confirmLabel="Borrar"
          variant="destructive"
          onConfirm={() => decidir(pidiendo)}
          onCancel={() => setPidiendo(null)}
        />
      )}
    </section>
  );
}
