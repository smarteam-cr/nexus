/**
 * /finanzas/cierre — el cierre del mes (rediseño de Finanzas, 2026-10-03, etapa «Cierre del mes»).
 *
 * Abre en el mes anterior al de hoy (el que toca cerrar) o en el de `?mes=YYYY-MM`. Solo dirección: lee la planilla, así
 * que el gate es el de Costos (`isCostosRole`), y las rutas que escribe lo vuelven a pedir (`guardSupervisionFinanzas`).
 */
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { requireInternalUser } from "@/lib/auth/supabase";
import { isCostosRole } from "@/lib/auth/cobranza-roles";
import { crDateParts } from "@/lib/jobs/time";
import { cargarCierre } from "@/lib/finanzas/cierre-server";
import { mesParaCerrar } from "@/lib/finanzas/cierre";
import { SHELL_DEFAULT } from "@/lib/ui/page-shell";
import CierreClient from "@/components/finanzas/CierreClient";
import ReexpresionDelMes from "@/components/finanzas/ReexpresionDelMes";
import { Alert, SkeletonPanel } from "@/components/ui";
import { cargarReexpresion } from "@/lib/finanzas/reexpresion-server";

export const dynamic = "force-dynamic";

export default async function CierrePage({ searchParams }: { searchParams: Promise<{ mes?: string }> }) {
  const ctx = await requireInternalUser().catch(() => null);
  if (!ctx) redirect("/clients");
  if (!isCostosRole(ctx.role)) redirect("/finanzas/pendientes");
  const hoyISO = crDateParts(new Date()).dateKey;
  const { mes } = await searchParams;
  const periodo = mes && /^\d{4}-(0[1-9]|1[0-2])$/.test(mes) ? mes : mesParaCerrar(hoyISO);
  const d = await cargarCierre(periodo, hoyISO, { conEquipo: true });
  return (
    <div className={`${SHELL_DEFAULT} space-y-6`}>
      <CierreClient d={d} />
      {/* La reexpresión de un mes cerrado con la fuente nueva (plan «Finanzas sin diferencias», paso 7, 2026-12-13):
          se carga aparte (lee el punto de equilibrio entero) para no demorar el cierre. */}
      {d.cierre?.estado === "CERRADO" && (
        <Suspense fallback={<SkeletonPanel minH="min-h-[240px]" header />}>
          <Reexpresion periodo={periodo} hoyISO={hoyISO} />
        </Suspense>
      )}
    </div>
  );
}

/**
 * «Con la fuente nueva», o nada si el mes no se puede reexpresar. Si falla, el cierre sigue y la sección lo dice: no es
 * lo mismo que un mes que no hace falta reexpresar.
 */
async function Reexpresion({ periodo, hoyISO }: { periodo: string; hoyISO: string }) {
  const r = await cargarReexpresion(periodo, hoyISO).then(
    (v) => ({ v, fallo: false }),
    (e: unknown) => {
      console.error("[finanzas/cierre] no se pudo armar la reexpresión", e);
      return { v: null, fallo: true };
    },
  );
  if (r.fallo) {
    return (
      <Alert variant="danger" title="No se pudo armar la reexpresión de este mes">
        El cierre de arriba está bien. Vuelve a abrir la página en un rato.
      </Alert>
    );
  }
  return r.v ? <ReexpresionDelMes v={r.v} /> : null;
}
