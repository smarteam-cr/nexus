"use client";

/**
 * components/finanzas/equilibrio/FuenteDelFacturado.tsx — el interruptor de la fuente de lo facturado (plan «Finanzas sin
 * diferencias», paso 8, 2026-12-13): de dónde salen lo facturado y lo cobrado del punto de equilibrio, las cuotas o las
 * facturas. Dirección lo cambia con un clic y lo vuelve atrás con el mismo clic, sin deploy; va firmado
 * (/api/finanzas/decisiones, solo Super Admin). Quien solo lee ve la fuente y quién la eligió. Va debajo de la cabecera
 * del punto de equilibrio, que vuelve a traer los números después del clic (`onCambio`).
 *
 * Con las facturas, dice lo que no entra: lo pagado sin el día del pago y lo que no tiene tipo de cambio. Y lo que entra
 * con un día aproximado (el vencimiento de una factura de Mercury pagada sin ningún día, 15 dic).
 */
import { useState } from "react";
import Link from "next/link";
import { Button, Modal, Textarea } from "@/components/ui";
import { useToast } from "@/components/ui/Toast";
import { ApiError, fetchJson } from "@/lib/api/fetch-json";
import { fmtFecha } from "@/components/cobranza/format";
import { fmtMontoLibro } from "@/lib/cobranza/montos";
import { crDateParts } from "@/lib/jobs/time";

type Fuente = "CUOTAS" | "FACTURAS";

const QUE_CAMBIA =
  "Cambia lo facturado, lo cobrado y lo por cobrar de cada mes del punto de equilibrio desde 2026, y con eso el margen, la meta comparada con lo facturado, el cierre de los meses que se cierren desde ahora y la lectura mensual de la rentabilidad. Con el mismo clic, la barra de la meta del año y el ingreso de cada cuenta en la rentabilidad de Customer Success leen las mismas facturas, y dan el mismo número. La barra de la meta recalcula también los años anteriores con la misma regla: la base de la meta del año que viene puede bajar. Lo por facturar sigue saliendo de las cuotas, sin las que ya tienen su factura. La caja y la proyección siguen con las cuotas, y los meses del margen que ya tienen foto no cambian hasta volver a tomarla.";

export default function FuenteDelFacturado({
  fuente,
  activa,
  anio,
  moneda,
  pagadoSinFecha,
  cobradoConDiaAproximado = 0,
  sinTasa,
  decididoPor,
  decididoEn,
  puedeCambiar,
  frena = null,
  onCambio,
}: {
  /** La decisión de dirección. */
  fuente: Fuente;
  /** La que usa el año que se mira: un año anterior a 2026 sigue con las cuotas. */
  activa: Fuente;
  anio: number;
  moneda: string;
  /** Con las facturas: lo pagado sin el día del pago, que no entra en lo cobrado. */
  pagadoSinFecha: number;
  /** Con las facturas: de lo cobrado, lo que va con el día aproximado (el vencimiento de la factura). */
  cobradoConDiaAproximado?: number;
  /** Con las facturas: cuántos montos (netos, saldos y pagos) no se sumaron por falta de tipo de cambio. */
  sinTasa: number;
  /** El nombre de pila de quien la cambió, o null si nadie la cambió todavía. */
  decididoPor: string | null;
  /** ISO, o null. */
  decididoEn: string | null;
  puedeCambiar: boolean;
  /**
   * Por qué no se puede pasar a las facturas todavía (decisión 1 del plan «Finanzas para 2027»: quedan facturas con
   * propuesta «Comisión» o «No es venta» sin confirmar), o null. Volver a las cuotas no se frena nunca. La ruta lo vuelve
   * a mirar al guardar.
   */
  frena?: string | null;
  /** Después del clic: vuelve a traer los números con la fuente nueva. */
  onCambio: () => Promise<void>;
}) {
  const toast = useToast();
  const [abierto, setAbierto] = useState(false);
  const [nota, setNota] = useState("");
  const [guardando, setGuardando] = useState(false);
  const otra: Fuente = fuente === "FACTURAS" ? "CUOTAS" : "FACTURAS";

  async function cambiar() {
    setGuardando(true);
    try {
      await fetchJson("/api/finanzas/decisiones", {
        method: "POST",
        body: JSON.stringify({ clave: "fuente-del-facturado", valor: otra, nota: nota.trim() || null }),
      });
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "No se pudo cambiar la fuente.");
      setGuardando(false);
      return;
    }
    // Ya quedó guardada: si fallan los números nuevos, se dice eso, no que no se cambió.
    setAbierto(false);
    setNota("");
    try {
      await onCambio();
      toast.success(otra === "FACTURAS" ? "Listo: lo facturado y lo cobrado salen de las facturas." : "Listo: lo facturado y lo cobrado vuelven a salir de las cuotas.");
    } catch {
      toast.error("La fuente se cambió, pero no se pudieron traer los números nuevos: vuelve a abrir la página.");
    } finally {
      setGuardando(false);
    }
  }

  const firma = decididoPor && decididoEn ? ` Lo eligió ${decididoPor} el ${fmtFecha(crDateParts(new Date(decididoEn)).dateKey)}.` : "";
  const avisos: string[] = [];
  if (activa === "FACTURAS" && pagadoSinFecha > 0)
    avisos.push(`${fmtMontoLibro(pagadoSinFecha, moneda)} pagados sin el día del pago no entran en lo cobrado de ningún mes.`);
  if (activa === "FACTURAS" && cobradoConDiaAproximado > 0)
    avisos.push(
      `${fmtMontoLibro(cobradoConDiaAproximado, moneda)} de lo cobrado van en un día aproximado: el vencimiento (o la fecha) de facturas de Mercury pagadas sin depósito, porque Mercury no dice qué día se pagaron.`,
    );
  if (activa === "FACTURAS" && sinTasa > 0)
    avisos.push(`${sinTasa === 1 ? "Un monto" : `${sinTasa} montos`} de facturas sin el tipo de cambio de su mes no ${sinTasa === 1 ? "está sumado" : "están sumados"}.`);
  return (
    <section aria-label="De dónde sale lo facturado" className="flex flex-wrap items-center gap-3 rounded-xl border border-line bg-surface px-4 py-3">
      <div className="flex min-w-0 flex-1 flex-col gap-1 text-[13px] leading-[19px] text-fg-secondary">
        <p>
          <span className="font-semibold text-fg">
            Lo facturado y lo cobrado salen {fuente === "FACTURAS" ? "de las facturas de Odoo y Mercury" : "de las cuotas"}.
          </span>
          {firma}
          {fuente === "FACTURAS" && activa === "FACTURAS" ? " Lo cobrado va en el día de cada pago." : ""}
          {fuente === "FACTURAS" && activa === "CUOTAS" ? ` ${anio} sigue con las cuotas: los pagos de las facturas se copian desde octubre de 2025.` : ""}
        </p>
        {avisos.map((a) => (
          <p key={a} className="text-fg-muted">
            {a}
          </p>
        ))}
      </div>
      {puedeCambiar && (
        <Button variant={fuente === "FACTURAS" ? "secondary" : "primary"} size="sm" onClick={() => setAbierto(true)}>
          {otra === "FACTURAS" ? "Usar las facturas" : "Volver a las cuotas"}
        </Button>
      )}
      {abierto && (
        <Modal
          open
          onClose={() => setAbierto(false)}
          title={otra === "FACTURAS" ? "¿Usar las facturas para lo facturado y lo cobrado?" : "¿Volver a las cuotas?"}
          description={QUE_CAMBIA}
          footer={
            <>
              <Button variant="secondary" onClick={() => setAbierto(false)}>
                Cancelar
              </Button>
              <Button variant="primary" onClick={() => void cambiar()} disabled={guardando || (otra === "FACTURAS" && !!frena)}>
                {guardando ? "Guardando…" : otra === "FACTURAS" ? "Usar las facturas" : "Volver a las cuotas"}
              </Button>
            </>
          }
        >
          <div className="flex flex-col gap-2.5">
            <p className="text-[13px] leading-[19px] text-fg-secondary">
              {otra === "FACTURAS"
                ? "Los números serán los de la columna «con facturas» del antes y después, más abajo. Las facturas por confirmar con propuesta «Servicio» cuentan como servicio hasta que alguien las confirme. Se vuelve atrás con el mismo botón, sin esperar a nadie."
                : "Los números vuelven a ser los de las cuotas, como antes. Se puede volver a las facturas con el mismo botón."}
            </p>
            {otra === "FACTURAS" && frena && (
              <p className="rounded-md border border-line bg-surface-muted px-3 py-2 text-[13px] leading-[19px] text-fg">
                {frena}{" "}
                <Link href="/finanzas/pendientes" className="font-medium text-brand hover:underline">
                  Ir a Pendientes
                </Link>
              </p>
            )}
            <label className="flex flex-col gap-1.5">
              <span className="text-[13px] font-medium text-fg">Por qué (opcional)</span>
              <Textarea value={nota} onChange={(e) => setNota(e.target.value)} rows={2} maxLength={1000} />
            </label>
          </div>
        </Modal>
      )}
    </section>
  );
}
