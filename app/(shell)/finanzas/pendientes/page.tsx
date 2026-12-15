/**
 * /finanzas/pendientes — la pantalla de entrada de quien registra (rediseño de Finanzas, 2026-10-03).
 *
 * Lo que le toca hoy, juntado de todo el módulo, cada cosa con el botón que lleva a donde se hace. No muestra lo que la
 * persona ya registró: revisarlo es de quien supervisa (Supervisión). Mismo gate que Cobranza (`cobranza.read`).
 * Todo se lee acá, en el servidor: es una lista para leer y elegir, no una pantalla de trabajo.
 */
import Link from "next/link";
import { redirect } from "next/navigation";
import { requireInternalUser } from "@/lib/auth/supabase";
import { can } from "@/lib/auth/permissions/engine";
import { crDateParts } from "@/lib/jobs/time";
import { medirPendientes } from "@/lib/finanzas/pendientes-server";
import { nombreDeQuienSupervisa } from "@/lib/finanzas/vista-server";
import { armarPendientes, type TareaPendiente } from "@/lib/finanzas/pendientes";
import { buttonVariants } from "@/components/ui/button-variants";
import { Alert, EmptyState, PageHeader } from "@/components/ui";
import YaLoCorregi from "@/components/finanzas/YaLoCorregi";
import LaCajaDeHoy from "@/components/finanzas/caja/LaCajaDeHoy";
import { puedePorPersona } from "@/lib/auth/salarios-por-persona";
import { cargarCaja, resumirCaja, type ResumenDeCaja } from "@/lib/finanzas/caja/caja-server";
import { cargarFacturasPorConfirmar, type FacturasPorConfirmar as ListaPorConfirmar } from "@/lib/finanzas/clase-de-factura-server";
import FacturasPorConfirmar from "@/components/finanzas/FacturasPorConfirmar";
import { cargarCuotasSinFactura } from "@/lib/finanzas/cuotas-sin-factura-server";
import type { ListaDeCuotasSinFactura } from "@/lib/finanzas/cuotas-sin-factura";
import CuotasSinFactura from "@/components/finanzas/CuotasSinFactura";
import { cargarPagosRetenidos, type PagosRetenidos as DatosRetenidos } from "@/lib/cobranza/pagos-retenidos-server";
import PagosRetenidos from "@/components/finanzas/PagosRetenidos";
import { cargarCuentaDosVeces } from "@/lib/finanzas/cuenta-dos-veces-server";
import type { DobleParaRevisar } from "@/lib/finanzas/cuenta-dos-veces";
import CuentaDosVeces from "@/components/finanzas/CuentaDosVeces";
import { cargarVentasSinServicio } from "@/lib/ventas/ventas-sin-servicio-server";
import type { ListaDeVentasSinServicio } from "@/lib/ventas/ventas-sin-servicio";
import VentasSinServicio from "@/components/finanzas/VentasSinServicio";
import { cargarListaDeTipos, cargarRecurrentesVendidos, cargarSuscripcionesPropuestas } from "@/lib/finanzas/lo-recurrente-server";
import type { ListaDeTipos } from "@/lib/finanzas/tipo-de-servicio";
import type { ListaDeSuscripciones } from "@/lib/finanzas/suscripciones-propuestas";
import type { ListaDeRecurrentesVendidos } from "@/lib/finanzas/recurrente-vendido";
import TiposDeServicio from "@/components/finanzas/TiposDeServicio";
import SuscripcionesPropuestas from "@/components/finanzas/SuscripcionesPropuestas";
import RecurrentesVendidos from "@/components/finanzas/RecurrentesVendidos";
import { isCostosRole } from "@/lib/auth/cobranza-roles";
import { SHELL_DEFAULT } from "@/lib/ui/page-shell";

export const dynamic = "force-dynamic";

const BOTON_BLANCO =
  "shrink-0 rounded-lg border border-line bg-surface px-3 py-1.5 text-[13px] font-semibold text-fg-secondary hover:bg-surface-hover";

function Bloque({ titulo, tareas }: { titulo: string; tareas: TareaPendiente[] }) {
  if (tareas.length === 0) return null;
  return (
    <section aria-label={titulo} className="rounded-xl border border-line bg-surface">
      <div className="flex items-baseline gap-2.5 px-4 pb-2.5 pt-3.5">
        <h2 className="text-[15px] font-semibold text-fg">{titulo}</h2>
        <span className="text-xs text-fg-muted">{tareas.length === 1 ? "1 cosa" : `${tareas.length} cosas`}</span>
      </div>
      {tareas.map((t) => (
        <div key={t.clave} className="flex flex-wrap items-center gap-x-3.5 gap-y-2.5 border-t border-line px-4 py-3">
          <span aria-hidden className="w-4 text-center text-[13px] text-warning">
            ●
          </span>
          <div className="flex min-w-0 flex-[1_1_300px] flex-col gap-0.5">
            <span className="text-sm font-semibold text-fg">{t.titulo}</span>
            <span className="text-[13px] leading-[1.45] text-fg-secondary">{t.detalle}</span>
          </div>
          {t.plata && <span className="shrink-0 text-[13px] tabular-nums text-fg-secondary">{t.plata}</span>}
          <Link href={t.href} className={BOTON_BLANCO}>
            {t.accion}
          </Link>
        </div>
      ))}
    </section>
  );
}

export default async function PendientesPage() {
  const ctx = await requireInternalUser().catch(() => null);
  if (!ctx || !(await can(ctx.teamMember, "cobranza", "read"))) redirect("/clients");
  const todayISO = crDateParts(new Date()).dateKey;
  /* Lo devuelto es de quien lo registró; un Super Admin que abre Pendientes ve todo lo devuelto. */
  const quien = ctx.role === "SUPER_ADMIN" ? null : ctx.user.email;
  /* La revisión diaria de la caja (2026-11-13): solo para quien tiene «Caja y pagos» en su permiso por persona. Si falla
     (el SQL de la caja sin correr, por ejemplo), Pendientes sigue sin ese bloque. */
  const veLaCaja = puedePorPersona(ctx.role, ctx.teamMember, { section: "tesoreria", action: "read" });
  /* Las facturas por confirmar (plan «Finanzas sin diferencias», paso 4): para quien puede editar Cobranza, que es quien
     confirma con un clic. Sin el SQL de la clase, la lista sale igual (sin nada confirmado). Si la carga falla, Pendientes
     sigue, con el error en el registro y un aviso en la página: no se puede decir «nada pendiente» sin saberlo. */
  const confirmaClases = await can(ctx.teamMember, "cobranza", "write");
  /* Las listas que preparan el cambio de fuente (plan, paso 7, 2026-12-13): «Cobros sin factura» y «Pagos retenidos»,
     para la misma gente. Si una falla, Pendientes sigue con el aviso de esa lista. */
  const conError = <T,>(cual: string) => (e: unknown): T | null => {
    console.error(`[finanzas/pendientes] no se pudo cargar «${cual}»:`, e);
    return null;
  };
  /* «Cuenta dos veces» (plan «Finanzas para 2027», tanda 1.2, 2026-12-14): para la misma gente, con su aviso si falla.
     «Ventas sin servicio que las cobre» (tanda 2.2): la misma gente amarra; dirección contesta qué es una venta de licencias.
     «Lo recurrente que sigue solo» (tanda 3): el tipo de cada servicio, las suscripciones propuestas y lo recurrente
     vendido sin facturar, para la misma gente; dirección contesta lo que espera a Alex. */
  const [datos, supervisor, caja, porConfirmar, sinFactura, retenidos, dobles, sinServicio, suscripciones, recurrentes, tipos] = await Promise.all([
    medirPendientes(todayISO, quien),
    nombreDeQuienSupervisa(),
    veLaCaja ? cargarCaja(todayISO).then(resumirCaja).catch((): ResumenDeCaja | null => null) : Promise.resolve(null),
    confirmaClases
      ? cargarFacturasPorConfirmar(todayISO, new Date()).catch((e: unknown): ListaPorConfirmar | null => {
          console.error("[finanzas/pendientes] no se pudo cargar «Facturas por confirmar»:", e);
          return null;
        })
      : Promise.resolve(null),
    confirmaClases ? cargarCuotasSinFactura(todayISO).catch(conError<ListaDeCuotasSinFactura>("Cobros sin factura")) : Promise.resolve(null),
    confirmaClases ? cargarPagosRetenidos().catch(conError<DatosRetenidos>("Pagos retenidos")) : Promise.resolve(null),
    confirmaClases ? cargarCuentaDosVeces(todayISO).catch(conError<DobleParaRevisar[]>("Cuenta dos veces")) : Promise.resolve(null),
    confirmaClases ? cargarVentasSinServicio(todayISO).catch(conError<ListaDeVentasSinServicio>("Ventas sin servicio")) : Promise.resolve(null),
    confirmaClases ? cargarSuscripcionesPropuestas(todayISO).catch(conError<ListaDeSuscripciones>("Lo mensual que sigue solo")) : Promise.resolve(null),
    confirmaClases ? cargarRecurrentesVendidos(todayISO).catch(conError<ListaDeRecurrentesVendidos>("Recurrente vendido sin facturar")) : Promise.resolve(null),
    confirmaClases ? cargarListaDeTipos().catch(conError<ListaDeTipos>("El tipo de cada servicio")) : Promise.resolve(null),
  ]);
  const tareas = armarPendientes(datos);
  const hoy = tareas.filter((t) => t.cuando === "hoy");
  const semana = tareas.filter((t) => t.cuando === "semana");
  const devueltos = datos.devueltos ?? [];

  return (
    <div className={`${SHELL_DEFAULT} space-y-5`}>
      <PageHeader recorrido="finanzas-pendientes"
        title="Pendientes"
        description="Lo que te toca en finanzas, lo más urgente primero. Cada cosa te lleva a la página donde se hace."
        action={
          <Link data-recorrido="fin.pendientes.pago" href="/cobranza?pago=1" className={buttonVariants({ variant: "primary", size: "lg" })}>
            Registrar pago
          </Link>
        }
      />

      <div className="flex flex-wrap items-start gap-5">
        <div data-recorrido="fin.pendientes.lista" className="flex min-w-0 flex-[2_1_560px] flex-col gap-5">
          {tareas.length === 0 &&
          devueltos.length === 0 &&
          !porConfirmar?.pendientes.length &&
          !sinFactura?.pendientes.length &&
          !retenidos?.pagos.length &&
          !dobles?.length &&
          !sinServicio?.pendientes.length &&
          !sinServicio?.amarradasPorNexus.length &&
          !suscripciones?.propuestas.length &&
          !recurrentes?.pendientes.length &&
          !tipos?.pendientes.length &&
          !(confirmaClases && (!porConfirmar || !sinFactura || !retenidos || !dobles || !sinServicio || !suscripciones || !recurrentes || !tipos)) ? (
            <EmptyState
              title="No tienes nada pendiente en finanzas"
              description="Todo lo que tocaba facturar, registrar y conciliar está al día."
            />
          ) : (
            <>
              <Bloque titulo="Para hoy" tareas={hoy} />
              <Bloque titulo="Esta semana" tareas={semana} />
            </>
          )}

          {dobles && <CuentaDosVeces pares={dobles} />}
          {confirmaClases && !dobles && (
            <Alert variant="danger" title="No se pudo revisar qué cuenta dos veces">
              Vuelve a abrir la página en un rato. Si sigue igual, avísale a quien mantiene Nexus.
            </Alert>
          )}
          {sinServicio && <VentasSinServicio lista={sinServicio} responde={isCostosRole(ctx.role)} />}
          {confirmaClases && !sinServicio && (
            <Alert variant="danger" title="No se pudieron cargar las ventas sin servicio">
              Vuelve a abrir la página en un rato. Si sigue igual, avísale a quien mantiene Nexus.
            </Alert>
          )}
          {suscripciones && <SuscripcionesPropuestas lista={suscripciones} responde={isCostosRole(ctx.role)} />}
          {confirmaClases && !suscripciones && (
            <Alert variant="danger" title="No se pudo cargar lo mensual que sigue solo">
              Vuelve a abrir la página en un rato. Si sigue igual, avísale a quien mantiene Nexus.
            </Alert>
          )}
          {recurrentes && <RecurrentesVendidos lista={recurrentes} />}
          {confirmaClases && !recurrentes && (
            <Alert variant="danger" title="No se pudo cargar lo recurrente vendido sin facturar">
              Vuelve a abrir la página en un rato. Si sigue igual, avísale a quien mantiene Nexus.
            </Alert>
          )}
          {porConfirmar && <FacturasPorConfirmar pendientes={porConfirmar.pendientes} confirmadas={porConfirmar.confirmadas} />}
          {confirmaClases && !porConfirmar && (
            <Alert variant="danger" title="No se pudieron cargar las facturas por confirmar">
              Vuelve a abrir la página en un rato. Si sigue igual, avísale a quien mantiene Nexus.
            </Alert>
          )}
          {/* Los ve quien edita Cobranza; los decide dirección (la ruta pide guardSupervisionFinanzas). */}
          {retenidos && <PagosRetenidos datos={retenidos} decide={isCostosRole(ctx.role)} />}
          {confirmaClases && !retenidos && (
            <Alert variant="danger" title="No se pudieron cargar los pagos retenidos">
              Vuelve a abrir la página en un rato. Si sigue igual, avísale a quien mantiene Nexus.
            </Alert>
          )}
          {sinFactura && <CuotasSinFactura lista={sinFactura} />}
          {confirmaClases && !sinFactura && (
            <Alert variant="danger" title="No se pudieron cargar los cobros sin factura">
              Vuelve a abrir la página en un rato. Si sigue igual, avísale a quien mantiene Nexus.
            </Alert>
          )}
          {/* El tipo de cada servicio va al final: es una lista larga que se confirma una vez, no algo de todos los días. */}
          {tipos && <TiposDeServicio lista={tipos} />}
          {confirmaClases && !tipos && (
            <Alert variant="danger" title="No se pudo cargar el tipo de cada servicio">
              Vuelve a abrir la página en un rato. Si sigue igual, avísale a quien mantiene Nexus.
            </Alert>
          )}

          <section data-recorrido="fin.pendientes.devuelto" aria-label={`Devuelto por ${supervisor}`} className={devueltos.length ? "rounded-xl border border-warn-line bg-warn-surface" : "rounded-xl border border-dashed border-line bg-surface-muted p-4"}>
            {devueltos.length === 0 ? (
              <div className="space-y-1">
                <h2 className="text-[15px] font-semibold text-fg">Devuelto por {supervisor}</h2>
                <p className="text-[13px] text-fg-muted">
                  Nada devuelto. Si {supervisor} te devuelve algo para corregir, aparece acá con su comentario y el botón
                  para ir a arreglarlo.
                </p>
              </div>
            ) : (
              <>
                <h2 className="px-4 pb-2 pt-3.5 text-[15px] font-semibold text-fg">Devuelto por {supervisor}</h2>
                {devueltos.map((d) => (
                  <div
                    key={`${d.tipo}:${d.registroId}`}
                    className="flex flex-wrap items-center gap-x-3.5 gap-y-2 border-t border-warn-line px-4 py-3"
                  >
                    <div className="flex min-w-0 flex-[1_1_300px] flex-col gap-0.5">
                      <span className="text-sm font-semibold text-fg">{d.texto}</span>
                      <span className="text-[13px] text-warn-ink">
                        {d.por}: «{d.comentario}»
                      </span>
                    </div>
                    <Link href={d.href} className={BOTON_BLANCO}>
                      Ir a corregirlo
                    </Link>
                    <YaLoCorregi tipo={d.tipo} registroId={d.registroId} supervisor={supervisor} />
                  </div>
                ))}
              </>
            )}
          </section>
        </div>

        <aside className="flex min-w-0 flex-[1_1_280px] flex-col gap-4">
          {caja && <LaCajaDeHoy r={caja} />}
          {datos.decisiones > 0 && (
            <section data-recorrido="fin.pendientes.esperan" aria-label={`Esperan a ${supervisor}`} className="space-y-2 rounded-xl border border-line bg-surface-muted p-4">
              <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-fg-muted">Esperan a {supervisor}</span>
              <p className="text-[13px] leading-[1.45] text-fg-secondary">
                {datos.decisiones === 1 ? "1 diferencia es" : `${datos.decisiones} diferencias son`} preguntas de negocio,
                como «¿entró esta plata?». Las decide {supervisor}: no tienes que hacer nada con ellas.
              </p>
              <Link href="/finanzas/conciliacion" className="text-[13px] font-semibold text-brand hover:text-brand-light">
                Verlas en Conciliación
              </Link>
            </section>
          )}
        </aside>
      </div>
    </div>
  );
}
