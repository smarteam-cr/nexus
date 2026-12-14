"use client";

/**
 * components/finanzas/equilibrio/LaRespuesta.tsx — arriba del punto de equilibrio, la pregunta del CEO: ¿alcanza lo que
 * se factura para cubrir lo que cuesta operar? (rediseño para RevOps, CFO y CEO, 2026-10-05).
 *
 * Tres piezas: la barra que compara lo facturado por mes con el piso de hoy (con y sin aliados), el margen a la fecha
 * desarmado en su cuenta —con el porqué de «preliminar» al pasar el mouse—, y lo que viene hasta fin de año.
 * Todos los números salen de lib/finanzas/lectura-equilibrio.ts: acá no se calcula plata.
 *
 * 2026-11-13: la meta de la barra es el mínimo con colchón que elige quien mira (arranca en 15 %; antes era un +10 %
 * fijo), y cada número lleva su ⓘ con qué mide y de dónde sale (lib/finanzas/explicaciones.ts).
 */
import { cn } from "@/lib/cn";
import { fmtMontoLibro } from "@/lib/cobranza/montos";
import { fmtDiaMes, fmtFecha } from "@/components/cobranza/format";
import { usePanelFlotante } from "@/components/ui";
import { EXPLICACIONES_EQUILIBRIO as E } from "@/lib/finanzas/explicaciones";
import { pisoConColchon } from "@/lib/finanzas/panorama";
import type { SaldosDeBancos } from "@/lib/finanzas/caja/saldos-de-bancos";
import type { GananciaSobreLicencias, ModoLicencias } from "@/lib/finanzas/licencias";
import QueMide from "../QueMide";
import {
  nombreDelMes,
  rangoDeMeses,
  type DesgloseDelMargen,
  type LoQueViene,
  type PorQueEsPreliminar,
  type RespuestaDelAnio,
} from "@/lib/finanzas/lectura-equilibrio";

export interface CriterioDeAliados {
  /** Si cuentan, tal como rigió en este reporte. */
  cuentan: boolean;
  /** Quién lo decidió y cuándo; null = sin decidir (rige el valor por defecto). */
  decidido: { por: string; en: string } | null;
}

export default function LaRespuesta({
  anio,
  moneda,
  colchonPct,
  respuesta,
  margen,
  preliminar,
  viene,
  aliados,
  saldosDeBancos,
  licencias = null,
  onSimular,
  onDecidirAliados,
}: {
  anio: number;
  moneda: string;
  /** El colchón que eligió quien mira: la meta de la barra es el piso con este colchón. */
  colchonPct: number;
  respuesta: RespuestaDelAnio | null;
  margen: DesgloseDelMargen | null;
  preliminar: PorQueEsPreliminar;
  viene: LoQueViene | null;
  aliados: CriterioDeAliados;
  /** Lo que hay hoy en los bancos. undefined = no va (otro año que el en curso); null = no se pudo leer. */
  saldosDeBancos?: SaldosDeBancos | null;
  /** La ganancia sobre licencias (tanda 2.1): su propia línea, debajo del margen. null = no hay que decir. */
  licencias?: { ganancia: GananciaSobreLicencias; modo: ModoLicencias } | null;
  onSimular: () => void;
  /** Ausente = quien mira no decide (solo dirección): no hay botón. */
  onDecidirAliados?: () => void;
}) {
  const usd = (n: number) => fmtMontoLibro(Math.round(n), moneda);

  return (
    <section data-recorrido="fin.equilibrio.indicadores" aria-label="La respuesta" className="flex flex-col gap-3">
      <div className="flex flex-col gap-0.5">
        <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-fg-muted">La respuesta</span>
        <h2 className="text-lg font-semibold text-fg">¿Alcanza lo que se factura para cubrir lo que cuesta operar?</h2>
      </div>
      <div className="flex flex-wrap items-stretch gap-3">
        <article className="flex min-w-0 flex-[2_1_560px] flex-col gap-4 rounded-xl border border-line bg-surface p-5">
          {respuesta ? <Barra respuesta={respuesta} anio={anio} colchonPct={colchonPct} usd={usd} /> : <p className="text-sm text-fg-muted">Todavía no terminó ningún mes de {anio}.</p>}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-line pt-3 text-xs text-fg-secondary">
            <span>
              Los aliados <strong className="font-semibold text-fg">{aliados.cuentan ? "cuentan" : "no cuentan"}</strong> para cubrir el piso
              {aliados.decidido
                ? ` · lo decidió ${aliados.decidido.por} el ${fmtFecha(aliados.decidido.en)}`
                : " · sin firma en esta base: rige lo que decidió dirección"}
            </span>
            {onDecidirAliados && (
              <button type="button" onClick={onDecidirAliados} className="font-semibold text-brand hover:text-brand-light">
                {aliados.decidido ? "Cambiar" : "Decidirlo"}
              </button>
            )}
          </div>
        </article>

        <div className="flex min-w-0 flex-[1_1_320px] flex-col gap-3">
          <Margen margen={margen} preliminar={preliminar} usd={usd} saldos={saldosDeBancos} licencias={licencias} />
          {viene && (
            <article className="flex flex-1 flex-col gap-1 rounded-xl border border-line bg-surface p-4">
              <span className="inline-flex items-center gap-1 text-xs text-fg-muted">
                Lo que viene · {rangoDeMeses(viene.meses)}
                <QueMide explicacion={E.loQueViene} titulo="Lo que viene" />
              </span>
              <span className="text-[22px] font-bold leading-7 text-fg">{usd(viene.facturadoYProgramado)}</span>
              <span className="text-xs leading-[17px] text-fg-secondary">
                Facturado y programado, contra un piso de {usd(viene.pisoDelPeriodo)}
                {viene.meses.length > 1 ? ` en ${viene.meses.length === 3 ? "el trimestre" : "esos meses"}` : ""}:{" "}
                <strong className={cn("font-semibold", viene.falta > 0 ? "text-warn-ink" : "text-success-ink")}>
                  {viene.falta > 0 ? `faltan ${usd(viene.falta)}` : `sobran ${usd(-viene.falta)}`}
                </strong>
                .
              </span>
              <button type="button" onClick={onSimular} className="mt-1 self-start text-[13px] font-semibold text-brand hover:text-brand-light">
                Simular {viene.meses.length === 3 ? "el trimestre" : "lo que queda"}
              </button>
            </article>
          )}
        </div>
      </div>
    </section>
  );
}

/** La barra: lo facturado por mes (y con los aliados) contra el piso de hoy y el mínimo con colchón. */
function Barra({ respuesta: r, anio, colchonPct, usd }: { respuesta: RespuestaDelAnio; anio: number; colchonPct: number; usd: (n: number) => string }) {
  const meta = colchonPct > 0 ? pisoConColchon(r.piso, colchonPct) : null;
  const tope = Math.ceil((Math.max(r.piso, meta ?? 0, r.promedioConAliados) * 1.15) / 5000) * 5000;
  const pct = (v: number) => `${((v / tope) * 100).toFixed(2)}%`;
  const hayAliados = r.promedioConAliados > r.promedioFacturado;
  return (
    <>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1.5">
        <span className="inline-flex items-center gap-1.5 text-[15px] font-semibold text-fg">
          Facturado por mes en {anio} contra el piso de hoy
          <QueMide explicacion={E.promedioFacturado} titulo="Facturado por mes" />
        </span>
        <span className="text-xs text-fg-muted">promedio de {rangoDeMeses(r.meses)} · sin IVA</span>
      </div>
      <div className="relative h-[92px]" aria-hidden>
        <span className="absolute top-0 -translate-x-1/2 whitespace-nowrap text-xs font-semibold text-fg" style={{ left: pct(r.piso) }}>
          Piso {usd(r.piso)}
        </span>
        <div className="absolute inset-x-0 top-[30px] h-[30px] rounded-md bg-surface-hover" />
        <div className="absolute left-0 top-[30px] h-[30px] rounded-l-md" style={{ width: pct(r.promedioFacturado), background: "var(--serie-1)" }} />
        {hayAliados && (
          <div
            className="absolute top-[30px] h-[30px] rounded-r-md"
            style={{ left: `calc(${pct(r.promedioFacturado)} + 2px)`, width: `calc(${pct(r.promedioConAliados - r.promedioFacturado)} - 2px)`, background: "var(--serie-5)" }}
          />
        )}
        <div className="absolute top-[22px] h-[46px] border-l-2 border-fg" style={{ left: pct(r.piso) }} />
        {meta !== null && (
          <>
            <div className="absolute top-[26px] h-[38px] border-l-2 border-dotted border-fg-muted" style={{ left: pct(meta) }} />
            <span className="absolute top-[70px] -translate-x-1/2 whitespace-nowrap text-xs text-fg-muted" style={{ left: pct(meta) }}>
              Con colchón +{colchonPct} % {usd(meta)}
            </span>
          </>
        )}
      </div>
      <div className="flex flex-wrap gap-x-5 gap-y-2 text-[13px] text-fg-secondary">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm" style={{ background: "var(--serie-1)" }} />
          Facturado: <strong className="text-fg">{usd(r.promedioFacturado)}</strong>
        </span>
        {hayAliados && (
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm" style={{ background: "var(--serie-5)" }} />
            Con lo que pagaron los aliados: <strong className="text-fg">{usd(r.promedioConAliados)}</strong>
          </span>
        )}
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3 border-l-2 border-fg" />
          Mínimo exacto (piso): lo que cuesta operar un mes con los costos de hoy
          <QueMide explicacion={E.piso} titulo="Mínimo exacto (piso)" />
        </span>
        {meta !== null && (
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 border-l-2 border-dotted border-fg-muted" />
            Mínimo con colchón del {colchonPct} %
            <QueMide explicacion={E.pisoColchon} titulo="Mínimo con colchón" />
          </span>
        )}
      </div>
      <p className="max-w-[760px] text-sm leading-[21px] text-fg [text-wrap:pretty]">
        {r.faltaSinAliados > 0 ? (
          <>
            Sin los aliados, {anio} factura <strong>{usd(r.faltaSinAliados)} por mes menos</strong> de lo que cuesta operar hoy.
            {hayAliados &&
              (r.sobraConAliados >= 0
                ? ` Con lo que pagaron los aliados en ${r.mesesConAliados.map(nombreDelMes).join(" y ")}, sobran ${usd(r.sobraConAliados)}.`
                : ` Ni con lo que pagaron los aliados alcanza: faltan ${usd(-r.sobraConAliados)} por mes.`)}
          </>
        ) : (
          <>
            {anio} factura <strong>{usd(r.promedioFacturado - r.piso)} por mes más</strong> de lo que cuesta operar hoy, sin contar a los aliados.
          </>
        )}
      </p>
    </>
  );
}

/** El margen a la fecha con su cuenta, y por qué es preliminar al pasar el mouse por la marca. */
function Margen({
  margen,
  preliminar,
  usd,
  saldos,
  licencias,
}: {
  margen: DesgloseDelMargen | null;
  preliminar: PorQueEsPreliminar;
  usd: (n: number) => string;
  saldos: SaldosDeBancos | null | undefined;
  licencias: { ganancia: GananciaSobreLicencias; modo: ModoLicencias } | null;
}) {
  const { abierto, setAbierto, cerrar, alternar, pos, rootRef, btnRef, panelRef } = usePanelFlotante({ side: "bottom", align: "end", selectorDeItems: "a" });
  const abrir = () => {
    if (!abierto) alternar();
  };
  return (
    <article className="flex flex-1 flex-col gap-2 rounded-xl border border-line bg-surface p-4">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1 text-xs text-fg-muted">
          Margen a la fecha{margen ? ` · ${rangoDeMeses(margen.meses)}` : ""}
          <QueMide explicacion={E.margen} titulo="Margen a la fecha" />
        </span>
        {preliminar.razones.length > 0 && (
          <div ref={rootRef} onMouseEnter={abrir} onMouseLeave={cerrar}>
            <button
              ref={btnRef}
              type="button"
              onClick={() => (abierto ? setAbierto(false) : alternar())}
              onFocus={abrir}
              aria-expanded={abierto}
              aria-describedby={abierto ? "por-que-preliminar" : undefined}
              className={cn(
                "inline-flex cursor-help items-center gap-1 rounded-full border py-px pl-2 pr-1.5 text-[11px] font-semibold",
                preliminar.preliminar ? "border-warn-line bg-warn-surface text-warn-ink" : "border-success-line bg-success-surface text-success-ink",
              )}
            >
              {preliminar.preliminar ? "Preliminar" : "✓ Firme"}
              <svg aria-hidden viewBox="0 0 24 24" className="h-[13px] w-[13px]" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="9" />
                <path d="M12 11v5M12 8h.01" />
              </svg>
            </button>
            {abierto && pos && (
              <div
                ref={panelRef}
                id="por-que-preliminar"
                role="tooltip"
                className="fixed z-50 flex w-[340px] max-w-[calc(100vw-24px)] flex-col gap-2 overflow-y-auto rounded-[10px] border border-line bg-surface px-4 py-3.5 text-[13px] leading-[19px] text-fg-secondary shadow-xl"
                style={pos}
              >
                <span className="font-semibold text-fg">{preliminar.preliminar ? "¿Por qué es preliminar?" : "¿De dónde sale?"}</span>
                {preliminar.razones.map((t) => (
                  <span key={t}>· {t}</span>
                ))}
                {preliminar.cuando && <span className="border-t border-line pt-2 text-fg">{preliminar.cuando}</span>}
              </div>
            )}
          </div>
        )}
      </div>
      {margen ? (
        <>
          <span className="text-[22px] font-bold leading-7 text-fg">{usd(margen.margen)}</span>
          <dl className="flex flex-col gap-[3px] text-xs leading-[17px] text-fg-secondary">
            <div className="flex justify-between gap-3">
              <dt>Ingresos</dt>
              <dd className="tabular-nums">{usd(margen.ingresos)}</dd>
            </div>
            {margen.aliados > 0 && (
              <div className="text-fg-muted">
                facturado {usd(margen.facturado)} + aliados {usd(margen.aliados)}
              </div>
            )}
            <div className="flex justify-between gap-3">
              <dt>Gasto de {margen.meses.length === 1 ? "ese mes" : `esos ${margen.meses.length} meses`}</dt>
              <dd className="tabular-nums">− {usd(margen.gasto)}</dd>
            </div>
            {margen.aliados > 0 && (
              <div className="flex justify-between gap-3 border-t border-line pt-1">
                <dt>Sin los aliados</dt>
                <dd className={cn("font-semibold tabular-nums", margen.sinAliados < 0 ? "text-warn-ink" : "text-fg")}>
                  {margen.sinAliados < 0 ? `− ${usd(-margen.sinAliados)}` : usd(margen.sinAliados)}
                </dd>
              </div>
            )}
          </dl>
        </>
      ) : (
        <span className="text-sm text-fg-muted">Ningún mes tiene el gasto completo todavía: no hay margen que afirmar.</span>
      )}
      {/* La ganancia sobre licencias (plan «Finanzas para 2027», tanda 2.1): su propia línea, aparte del servicio y de las
          comisiones. No cubre el piso. Con «ingreso completo» ya está adentro del margen, y solo se separa. */}
      {licencias && licencias.ganancia.porCuenta.some((c) => c.costo !== null) && (
        <div className="flex justify-between gap-3 border-t border-line pt-1.5 text-xs leading-[17px] text-fg-muted">
          <span>
            {licencias.modo === "INGRESO_Y_COSTO" ? "De eso, ganancia sobre licencias" : "Aparte: ganancia sobre licencias"}
            {licencias.modo === "INGRESO_Y_COSTO" ? "" : " · no cubre el piso"}
          </span>
          <span className="tabular-nums">{usd(licencias.ganancia.ganancia)}</span>
        </div>
      )}
      {/* Fuera del margen: lo que hay hoy en los bancos no espera a que un mes tenga el gasto completo. */}
      {saldos !== undefined && <LoQueHayEnCaja saldos={saldos} />}
    </article>
  );
}

/**
 * «Lo que hay en caja» (2026-12-13, plan «Finanzas sin diferencias»): la suma de los saldos de los bancos, con la fecha
 * de cada uno. Ya no es lo que entró menos lo que salió: los movimientos del banco todavía no están completos y esa
 * resta no cuadraba con el banco. Una cuenta sin saldo se nombra; nunca suma cero.
 */
function LoQueHayEnCaja({ saldos }: { saldos: SaldosDeBancos | null }) {
  const fila = (valor: string, aviso: boolean) => (
    <dl className="flex justify-between gap-3">
      <dt className="inline-flex items-center gap-1">
        Lo que hay en caja <QueMide explicacion={E.caja} titulo="Lo que hay en caja" />
      </dt>
      <dd className={cn("tabular-nums", aviso && "text-warn-ink")}>{valor}</dd>
    </dl>
  );
  const marco = "flex flex-col gap-0.5 border-t border-line pt-2 text-xs leading-[17px] text-fg-secondary";
  if (!saldos || saldos.cuentas.length === 0) {
    return (
      <div className={marco}>
        {fila(saldos ? "Sin cuentas" : "No se pudo leer", true)}
        <p className="text-fg-muted">
          {saldos ? "Carga las cuentas y sus saldos en Caja y pagos." : "No se pudieron leer los saldos de los bancos. Recarga la página."}
        </p>
      </div>
    );
  }
  const dosMonedas = [
    saldos.porMoneda.CRC !== 0 ? fmtMontoLibro(Math.round(saldos.porMoneda.CRC), "CRC") : null,
    saldos.porMoneda.USD !== 0 || saldos.porMoneda.CRC === 0 ? fmtMontoLibro(Math.round(saldos.porMoneda.USD), "USD") : null,
  ]
    .filter(Boolean)
    .join(" + ");
  const total = !saldos.fechas ? "Sin saldos" : saldos.enDolares !== null ? fmtMontoLibro(Math.round(saldos.enDolares), "USD") : dosMonedas;
  /* Parcial: falta una cuenta, falta la tasa o hay saldos viejos. El total no puede verse firme en ninguno de los tres. */
  const parcial = saldos.sinSaldo.length > 0 || saldos.enDolares === null || saldos.viejos.length > 0;
  const cuando = saldos.fechas
    ? saldos.fechas.desdeISO === saldos.fechas.hastaISO
      ? `Al ${fmtDiaMes(saldos.fechas.desdeISO)}`
      : `Del ${fmtDiaMes(saldos.fechas.desdeISO)} al ${fmtDiaMes(saldos.fechas.hastaISO)}`
    : "Ninguna cuenta tiene saldo";
  const cuentas = saldos.cuentas.length === 1 ? "1 cuenta" : `${saldos.cuentas.length} cuentas`;
  return (
    <div className={marco}>
      {fila(parcial && saldos.fechas ? `${total} · parcial` : total, parcial)}
      <details className="text-fg-muted">
        <summary className="cursor-pointer">
          {cuando} · {cuentas}
        </summary>
        <ul className="mt-1 flex flex-col gap-[2px]">
          {saldos.cuentas.map((c) => (
            <li key={c.id} className="flex justify-between gap-3">
              <span className="min-w-0 truncate">{c.nombre}</span>
              <span className="shrink-0 tabular-nums">
                {c.saldo === null ? (
                  <span className="text-warn-ink">sin saldo</span>
                ) : (
                  <>
                    {fmtMontoLibro(Math.round(c.saldo), c.moneda)}
                    <span className={cn(c.viejo && "text-warn-ink")}> · {fmtDiaMes(c.fechaISO)}</span>
                  </>
                )}
              </span>
            </li>
          ))}
        </ul>
        {saldos.tasa && saldos.porMoneda.CRC !== 0 && (
          <p className="mt-1">
            Los colones, a ₡{saldos.tasa.crcPorUsd.toLocaleString("es-CR")} (venta del BCCR del {fmtDiaMes(saldos.tasa.fechaISO)}).
          </p>
        )}
      </details>
      {saldos.sinSaldo.length > 0 && <p className="text-warn-ink">Sin saldo: {saldos.sinSaldo.join(", ")}.</p>}
      {saldos.viejos.length > 0 && <p className="text-warn-ink">Saldo de hace días: {saldos.viejos.join(", ")}.</p>}
      {saldos.enDolares === null && saldos.fechas && <p className="text-warn-ink">Sin tipo de cambio: los colones no se pasan a dólares.</p>}
      <p className="text-fg-muted">Es lo que dicen los saldos de los bancos: los movimientos todavía no están completos.</p>
    </div>
  );
}
