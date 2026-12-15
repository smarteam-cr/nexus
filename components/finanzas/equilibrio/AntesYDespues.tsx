/**
 * components/finanzas/equilibrio/AntesYDespues.tsx — «Antes y después» en el punto de equilibrio (plan «Finanzas sin
 * diferencias», paso 6, 2026-12-13): lo facturado y lo cobrado de cada mes de hoy (las cuotas) y con facturas, con las
 * cinco piezas de la diferencia y cada cuota o factura por su nombre. Solo lectura: Alex lo revisa antes del cambio.
 *
 * Sin estado: las tablas y el detalle de cada mes (plegado, con `<details>`) se arman en el servidor.
 */
import { NOMBRE_DE_LA_PIEZA, PIEZAS, type AntesYDespues as Datos, type LineaDelDetalle, type MesAntesYDespues } from "@/lib/finanzas/antes-y-despues";

const miles = (n: number) => String(Math.round(Math.abs(n))).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
const usd = (x: number) => (Math.round(x) === 0 ? "0" : `${x < 0 ? "−" : ""}${miles(x)}`);
const conSigno = (x: number) => (Math.round(x) === 0 ? "0" : `${x > 0 ? "+" : "−"}${miles(x)}`);
const MESES = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];
const mes = (p: string) => MESES[Number(p.slice(5, 7)) - 1] ?? p;

const TH = "px-3 py-2 text-right text-[11px] font-medium uppercase tracking-widest text-fg-muted";
const TD = "px-3 py-2 text-right text-xs tabular-nums text-fg";

function Lineas({ titulo, total, lineas }: { titulo: string; total: number; lineas: LineaDelDetalle[] }) {
  if (!lineas.length) return null;
  return (
    <div className="space-y-1">
      <h3 className="text-xs font-semibold text-fg">
        {titulo} <span className="font-normal text-fg-muted">({conSigno(total)})</span>
      </h3>
      <ul className="space-y-0.5">
        {lineas.map((l, i) => (
          <li key={i} className="flex gap-3 text-xs text-fg-secondary">
            <span className="min-w-0 flex-1">{l.texto}</span>
            <span className="shrink-0 tabular-nums">{conSigno(l.monto)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function DetalleDelMes({ m }: { m: MesAntesYDespues }) {
  const f = m.facturado;
  const conAlgo = PIEZAS.some((p) => f.detalle[p].length) || m.cobrado.sinFecha.length || m.cobrado.diaAproximado.length;
  if (!conAlgo) return null;
  return (
    <details className="border-t border-line">
      <summary className="cursor-pointer px-4 py-2.5 text-[13px] font-semibold text-fg-secondary hover:text-fg">
        {mes(m.periodo)}: lo facturado {conSigno(f.diferencia)}, lo cobrado {conSigno(m.cobrado.diferencia)}
      </summary>
      <div className="space-y-3 px-4 pb-4">
        {PIEZAS.map((p) => (
          <Lineas key={p} titulo={`${p} · ${NOMBRE_DE_LA_PIEZA[p]}`} total={f.piezas[p]} lineas={f.detalle[p]} />
        ))}
        <Lineas titulo="Pagado sin fecha (lo cobrado)" total={m.cobrado.pagadoSinFecha} lineas={m.cobrado.sinFecha} />
        <Lineas titulo="Cobrado en un día aproximado: el vencimiento o la fecha de la factura" total={m.cobrado.conDiaAproximado} lineas={m.cobrado.diaAproximado} />
      </div>
    </details>
  );
}

export default function AntesYDespues({ datos, conFacturas = false }: { datos: Datos; conFacturas?: boolean }) {
  const t = datos.total;
  return (
    <section aria-label="Antes y después" className="rounded-xl border border-line bg-surface">
      <div className="space-y-1 px-4 pb-3 pt-3.5">
        <h2 className="text-sm font-semibold text-fg">Antes y después: lo facturado y lo cobrado con facturas</h2>
        <p className="text-[13px] leading-[1.45] text-fg-secondary">
          {conFacturas
            ? "Lo facturado y lo cobrado de arriba ya salen de las facturas de Odoo y Mercury y de sus pagos. La columna «Con cuotas» es lo que dirían las cuotas. "
            : "Hoy, lo facturado y lo cobrado salen de las cuotas. Con el cambio de fuente van a salir de las facturas de Odoo y Mercury y de sus pagos. "}
          Las cinco piezas explican la diferencia de cada mes y suman exacto.
          {conFacturas ? " " : " Es solo para revisar: ningún número de esta página cambia hasta que se encienda la fuente nueva. "}
          En dólares,{" "}
          {datos.conLicencias ? "con las licencias enteras" : "solo la parte de servicio (sin licencias)"}.
        </p>
      </div>
      <div className="overflow-x-auto border-t border-line">
        <table className="w-full min-w-[820px]">
          <thead className="border-b border-line bg-surface-muted">
            <tr>
              <th className={`${TH} text-left`}>Lo facturado</th>
              <th className={TH}>{conFacturas ? "Con cuotas" : "Hoy"}</th>
              <th className={TH}>Con facturas</th>
              <th className={TH}>Diferencia</th>
              {PIEZAS.map((p) => (
                <th key={p} className={TH} title={NOMBRE_DE_LA_PIEZA[p]}>
                  {p}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {datos.meses.map((m) => (
              <tr key={m.periodo} className="border-b border-line">
                <td className={`${TD} text-left`}>{mes(m.periodo)}</td>
                <td className={TD}>{usd(m.facturado.hoy)}</td>
                <td className={TD}>{usd(m.facturado.conFacturas)}</td>
                <td className={`${TD} font-semibold`}>{conSigno(m.facturado.diferencia)}</td>
                {PIEZAS.map((p) => (
                  <td key={p} className={`${TD} text-fg-secondary`}>
                    {conSigno(m.facturado.piezas[p])}
                  </td>
                ))}
              </tr>
            ))}
            <tr className="bg-surface-muted font-semibold">
              <td className={`${TD} text-left`}>Año</td>
              <td className={TD}>{usd(t.facturado.hoy)}</td>
              <td className={TD}>{usd(t.facturado.conFacturas)}</td>
              <td className={TD}>{conSigno(t.facturado.diferencia)}</td>
              {PIEZAS.map((p) => (
                <td key={p} className={TD}>
                  {conSigno(t.facturado.piezas[p])}
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
      <p className="px-4 py-2.5 text-xs leading-[1.5] text-fg-muted">
        {PIEZAS.map((p) => `${p} · ${NOMBRE_DE_LA_PIEZA[p]}`).join(" · ")}. E lleva también el redondeo y el tipo de cambio
        contra el reporte de hoy.
      </p>

      <div className="overflow-x-auto border-t border-line">
        <table className="w-full min-w-[620px]">
          <thead className="border-b border-line bg-surface-muted">
            <tr>
              <th className={`${TH} text-left`}>Lo cobrado</th>
              <th className={TH}>{conFacturas ? "Con cuotas" : "Hoy"}</th>
              <th className={TH}>Con el día de cada pago</th>
              <th className={TH} title="De lo cobrado con facturas, lo que va en el vencimiento o la fecha de la factura: Mercury no dijo qué día se pagó">
                De eso, día aproximado
              </th>
              <th className={TH}>Pagado sin fecha</th>
              <th className={TH}>Diferencia</th>
            </tr>
          </thead>
          <tbody>
            {datos.meses.map((m) => (
              <tr key={m.periodo} className="border-b border-line">
                <td className={`${TD} text-left`}>{mes(m.periodo)}</td>
                <td className={TD}>{usd(m.cobrado.hoy)}</td>
                <td className={TD}>{usd(m.cobrado.conFacturas)}</td>
                <td className={`${TD} text-fg-secondary`}>{usd(m.cobrado.conDiaAproximado)}</td>
                <td className={`${TD} text-fg-secondary`}>{usd(m.cobrado.pagadoSinFecha)}</td>
                <td className={`${TD} font-semibold`}>{conSigno(m.cobrado.diferencia)}</td>
              </tr>
            ))}
            <tr className="bg-surface-muted font-semibold">
              <td className={`${TD} text-left`}>Año</td>
              <td className={TD}>{usd(t.cobrado.hoy)}</td>
              <td className={TD}>{usd(t.cobrado.conFacturas)}</td>
              <td className={TD}>{usd(t.cobrado.conDiaAproximado)}</td>
              <td className={TD}>{usd(t.cobrado.pagadoSinFecha)}</td>
              <td className={TD}>{conSigno(t.cobrado.diferencia)}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p className="px-4 py-2.5 text-xs leading-[1.5] text-fg-muted">
        Lo cobrado con facturas va en el día de cada pago. Lo que Odoo o Mercury dan por pagado sin un pago con su día va en
        «pagado sin fecha», en el mes de su factura: no se le inventa un mes. La diferencia no lo cuenta. Una factura de
        Mercury pagada sin depósito y que Nexus nunca vio sin pagar va en su vencimiento (o en su fecha, si no tiene o si
        vencía después de que Nexus la vio pagada): es cobrado, pero su día es aproximado («de eso, día aproximado»).
      </p>

      {datos.meses.map((m) => (
        <DetalleDelMes key={m.periodo} m={m} />
      ))}
    </section>
  );
}
