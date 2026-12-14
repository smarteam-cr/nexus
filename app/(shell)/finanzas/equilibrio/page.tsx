/**
 * /finanzas/equilibrio — el punto de equilibrio, para revisar entre RevOps, el CFO y el CEO (rediseño 2026-10-05).
 * SOLO SUPER_ADMIN, mismo gate autónomo que /finanzas/costos.
 *
 * Por qué acá y no como un tab más de /cobranza: el reporte junta ingresos con planilla y estructura de costos, así que
 * hereda el candado de lo más sensible que mezcla. Los paneles SUPER_ADMIN ya se habían mudado a /finanzas/* por esa
 * misma razón, y esta carpeta es la que el escaneo estructural de privacidad vigila.
 */
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { requireInternalUser } from "@/lib/auth/supabase";
import { isCostosRole } from "@/lib/auth/cobranza-roles";
import { puedePorPersona } from "@/lib/auth/salarios-por-persona";
import { loadReporteAnual } from "@/lib/cobranza";
import { TIPO_SERVICIO_LABEL } from "@/lib/cobranza/schema";
import { prisma } from "@/lib/db/prisma";
import { crDateParts } from "@/lib/jobs/time";
import { cargarPagosAHubspot } from "@/lib/finanzas/pagos-a-hubspot-server";
import { soloLosPagos } from "@/lib/finanzas/pagos-a-hubspot";
import { cargarLicenciasPropuestas } from "@/lib/finanzas/licencias-propuestas-server";
import type { LicenciaPropuesta } from "@/lib/finanzas/licencias";
import { cuantasFrenanLaFuente } from "@/lib/finanzas/clase-de-factura-server";
import { porqueFrenaLaFuente } from "@/lib/finanzas/clase-de-factura";
import { SHELL_DEFAULT } from "@/lib/ui/page-shell";
import PuntoDeEquilibrio from "@/components/finanzas/equilibrio/PuntoDeEquilibrio";
import MetaDelAnio from "@/components/finanzas/MetaDelAnio";
import { cargarMetaYPorFacturar } from "@/lib/finanzas/meta-server";
import { reporteConRecurrenciaProyectada } from "@/lib/finanzas/recurrencia-proyectada";
import { sinSalariosPorPersona } from "@/lib/finanzas/equilibrio-sin-salarios";
import { cargarSaldosDeBancos } from "@/lib/finanzas/caja/caja-server";
import { cargarAntesYDespues, type HoyDelReporte } from "@/lib/finanzas/antes-y-despues-server";
import AntesYDespues from "@/components/finanzas/equilibrio/AntesYDespues";
import { ETIQUETAS_CON_FACTURAS } from "@/lib/finanzas/fuente-del-facturado";
import { Alert, SkeletonPanel } from "@/components/ui";

export const dynamic = "force-dynamic";

export default async function FinanzasEquilibrioPage() {
  const ctx = await requireInternalUser().catch(() => null);
  // Super Admin, o quien tenga «Caja y pagos» en su permiso por persona (2026-11-13, María José): la planilla va sumada.
  if (!ctx || !(isCostosRole(ctx.role) || puedePorPersona(ctx.role, ctx.teamMember, { section: "tesoreria", action: "read" }))) redirect("/clients");
  /* Dirección decide y actualiza; «Caja y pagos» solo lee (2026-11-13): los botones que no puede usar no se muestran. */
  const esDireccion = isCostosRole(ctx.role);
  /* Quien no ve salarios recibe el reporte sin nombres ni montos de costo sueltos (lib/finanzas/equilibrio-sin-salarios.ts). */
  const veSalarios = puedePorPersona(ctx.role, ctx.teamMember, { section: "planilla", action: "read" });

  // "Hoy" = día calendario de Costa Rica: decide qué mes es futuro y, con eso, qué
  // meses entran al promedio del equilibrio.
  const todayISO = crDateParts(new Date()).dateKey;
  const anio = Number(todayISO.slice(0, 4));
  /* El año que viene también (2026-12-11, revisión con Marco y Alex): los gráficos siguen de diciembre a enero sin
     cortarse. Si falla, la página abre igual con el año en curso. */
  /* «Lo que hay en caja» son los saldos de los bancos (2026-12-13, plan «Finanzas sin diferencias»): si no se pueden
     leer, la página abre igual y la tarjeta lo dice. */
  /* Lo que frena «Usar las facturas» (decisión 1 del plan «Finanzas para 2027»): solo lo ve quien puede apretarlo. Si
     no se puede leer, el cuadro no frena y la ruta decide igual. */
  /* Los pagos a HubSpot con su cliente y los contratos que propone Nexus (plan «Finanzas para 2027», tandas 1.3 y 1.4):
     si fallan, la tarjeta de licencias sale sin ellos. Las propuestas, solo para quien puede confirmarlas. */
  const [completo, siguienteCompleto, pagosAHubspot, saldosDeBancos, frenan, licenciasPropuestas] = await Promise.all([
    loadReporteAnual(anio, todayISO),
    loadReporteAnual(anio + 1, todayISO).catch(() => null),
    cargarPagosAHubspot(anio).catch((e: unknown) => {
      console.error("[equilibrio] no se pudieron leer los pagos a HubSpot", e);
      return null;
    }),
    cargarSaldosDeBancos(todayISO).catch((e: unknown) => {
      console.error("[equilibrio] no se pudieron leer los saldos de los bancos", e);
      return null;
    }),
    esDireccion
      ? cuantasFrenanLaFuente(todayISO, new Date()).catch((e: unknown) => {
          console.error("[equilibrio] no se pudieron contar las facturas por confirmar", e);
          return null;
        })
      : Promise.resolve(null),
    esDireccion
      ? cargarLicenciasPropuestas().catch((e: unknown): LicenciaPropuesta[] => {
          console.error("[equilibrio] no se pudieron armar los contratos que propone Nexus", e);
          return [];
        })
      : Promise.resolve([] as LicenciaPropuesta[]),
  ]);
  const reporte = veSalarios ? completo : sinSalariosPorPersona(completo);
  const siguiente = siguienteCompleto ? (veSalarios ? siguienteCompleto : sinSalariosPorPersona(siguienteCompleto)) : null;
  // La meta del año y de qué está hecha la línea de «por facturar» (iniciativa C de docs/roadmap.md): lee el reporte.
  const meta = await cargarMetaYPorFacturar(todayISO, reporteConRecurrenciaProyectada(reporte));

  // Quién firmó la decisión de los aliados y quién cerró cada mes (el gasto «real, confirmado por…», 2026-11-13), por
  // su nombre de pila.
  const firmas = [reporte.decisionAliados?.decididoPor, reporte.fuenteDelFacturado.decididoPor, ...reporte.cierres.map((c) => c.cerradoPor)].filter(
    (e): e is string => !!e,
  );
  const miembros = firmas.length
    ? await prisma.teamMember.findMany({
        where: { OR: firmas.map((e) => ({ email: { equals: e, mode: "insensitive" as const } })) },
        select: { email: true, name: true },
      })
    : [];
  const nombres = Object.fromEntries(miembros.map((m) => [m.email.toLowerCase(), m.name.split(" ")[0] || m.email]));

  return (
    <div className={SHELL_DEFAULT}>
      <PuntoDeEquilibrio
        initialReporte={reporte}
        initialSiguiente={siguiente}
        hoyISO={todayISO}
        etiquetasDeServicio={{ ...TIPO_SERVICIO_LABEL, ...ETIQUETAS_CON_FACTURAS }}
        nombres={nombres}
        pagosAHubspot={pagosAHubspot && !esDireccion ? soloLosPagos(pagosAHubspot) : pagosAHubspot}
        licenciasPropuestas={licenciasPropuestas}
        saldosDeBancos={saldosDeBancos}
        frenaLaFuente={frenan ? porqueFrenaLaFuente(frenan) : null}
        esDireccion={esDireccion}
      />
      <div className="mt-6">
        <MetaDelAnio datos={meta} conLinea puedeEditar={esDireccion} />
      </div>
      {/* El antes y después de lo facturado y lo cobrado con facturas (2026-12-13, plan «Finanzas sin diferencias», paso
          6): solo lectura, con los números de hoy del mismo reporte. Se carga aparte para no demorar la página. */}
      <Suspense fallback={<SkeletonPanel minH="min-h-[320px]" header className="mt-6" />}>
        <AntesYDespuesDelAnio anio={anio} hoyISO={todayISO} reporte={completo} conFacturas={reporte.fuenteDelFacturado.activa === "FACTURAS"} />
      </Suspense>
    </div>
  );
}

/** El antes y después. Si falla, la página sigue y la sección lo dice. */
async function AntesYDespuesDelAnio({
  anio,
  hoyISO,
  reporte,
  conFacturas,
}: {
  anio: number;
  hoyISO: string;
  reporte: HoyDelReporte;
  conFacturas: boolean;
}) {
  const datos = await cargarAntesYDespues(anio, hoyISO, reporte).catch((e: unknown) => {
    console.error("[equilibrio] no se pudo armar el antes y después", e);
    return null;
  });
  if (!datos) {
    return (
      <Alert variant="danger" title="No se pudo armar el antes y después de lo facturado" className="mt-6">
        Lo de arriba está bien. Vuelve a abrir la página en un rato.
      </Alert>
    );
  }
  return (
    <div className="mt-6">
      <AntesYDespues datos={datos} conFacturas={conFacturas} />
    </div>
  );
}
