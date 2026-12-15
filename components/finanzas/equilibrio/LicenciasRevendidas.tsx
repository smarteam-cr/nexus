"use client";

/**
 * components/finanzas/equilibrio/LicenciasRevendidas.tsx — las licencias revendidas en el punto de equilibrio (plan «Un
 * solo libro financiero», etapa «Servicio y licencia», 2026-10-17).
 *
 * Qué contratos revenden licencias, qué parte de cada uno es servicio de Smarteam, cuánto se le paga al proveedor, y
 * cómo cuentan en el equilibrio: solo el servicio (Alex, 16-oct) o el ingreso entero con la licencia como gasto (Marco,
 * 16-oct). Lo decide dirección acá mismo. La regla: lib/finanzas/licencias.ts. Reemplaza el aviso fijo de kölbi.
 *
 * Desde la tanda 2.1 del plan «Finanzas para 2027» (2026-12-14): cada contrato tiene uno o varios costos (HubSpot,
 * Infobip, WhatsApp), Nexus propone el de HubSpot desde los pagos asignados al cliente, y la ganancia sobre licencias
 * (lo facturado como licencia menos lo que se le paga al proveedor) se ve por cliente, aparte del servicio.
 */
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Alert, Button, Drawer, Input, ListSkeleton, Modal, Select, Selector, Textarea } from "@/components/ui";
import { useToast } from "@/components/ui/Toast";
import { cn } from "@/lib/cn";
import { ApiError, fetchJson } from "@/lib/api/fetch-json";
import { fmtMontoLibro } from "@/lib/cobranza/montos";
import {
  costoPropuestoDesdeLosPagos,
  MAXIMO_DE_COSTOS,
  parteDeServicioDe,
  problemasDeLicencia,
  PROVEEDORES_SUGERIDOS,
  type GananciaSobreLicencias,
  type LicenciaDeContrato,
  type ModoLicencias,
  type ResumenDeLicencia,
} from "@/lib/finanzas/licencias";
import {
  conDesdeDelContrato,
  costoDeLaPropuesta,
  costoNuevo,
  datosDelFormulario,
  FORMULARIO_VACIO,
  formularioDeContrato,
  FRECUENCIAS_DEL_COSTO,
  monedaDelCosto,
  numeroDelCampo,
  type CostoDelFormulario,
  type FormularioDeLicencia,
} from "@/lib/finanzas/licencias-formulario";
import { MESES_DEL_CONTRATO, type ResumenDeLoVendido } from "@/lib/finanzas/lo-vendido";
import type { LicenciaPropuesta } from "@/lib/finanzas/licencias";
import type { PagoAHubspot, PagosAHubspotDelAnio } from "@/lib/finanzas/pagos-a-hubspot";

export interface LicenciasDelReporte {
  modo: ModoLicencias;
  decision: { modo: ModoLicencias; decididoPor: string; decididoEn: string } | null;
  contratos: ResumenDeLicencia[];
  /** Los clientes con licencia que no tienen lo que se le paga al proveedor en ninguno de sus contratos. */
  sinCosto: number;
  /** La ganancia sobre licencias del año hasta el mes en curso (tanda 2.1). Un reporte armado antes no la trae. */
  ganancia?: GananciaSobreLicencias;
  /** Lo vendido según las propuestas ganadas. Opcional: un reporte armado antes de 2026-10-18 no lo trae. */
  dePropuestas?: ResumenDeLoVendido;
}

const BOTON = "shrink-0 rounded-lg border border-line bg-surface px-3 py-1.5 text-[13px] font-semibold text-fg-secondary hover:bg-surface-hover";

const QUE_ES: Record<ModoLicencias, string> = {
  SOLO_SERVICIO: "Cuenta solo el servicio: de lo facturado a estos contratos entra la parte de servicio, y la licencia ni suma ni resta.",
  INGRESO_Y_COSTO: "Cuenta todo lo facturado como ingreso, y lo que se le paga al proveedor sale como gasto (rubro «licencias revendidas»).",
};

export default function LicenciasRevendidas({
  licencias,
  pagosAHubspot = null,
  propuestas = [],
  anio,
  nombres,
  puedeEditar = true,
  onCambio,
}: {
  licencias: LicenciasDelReporte;
  /**
   * Los pagos a HubSpot del año, cada uno con su cliente (plan «Finanzas para 2027», tanda 1.4): la evidencia de lo que se
   * paga por las licencias. null = no se pudieron leer, o no es el año en curso.
   */
  pagosAHubspot?: PagosAHubspotDelAnio | null;
  /** Los contratos que propone Nexus (tanda 1.3). Solo llegan a quien puede confirmarlos. */
  propuestas?: LicenciaPropuesta[];
  anio: number;
  nombres: Record<string, string>;
  /** false = solo lectura (quien entra con «Caja y pagos»): sin decidir ni editar contratos, que son de dirección. */
  puedeEditar?: boolean;
  /** Se cargó, editó o decidió algo: el reporte se vuelve a armar. */
  onCambio: () => void;
}) {
  /** null = cerrado; "" = la lista de contratos; un id = ese contrato abierto para editar. */
  const [editando, setEditando] = useState<string | null>(null);
  const [decidiendo, setDecidiendo] = useState(false);
  const firmo = licencias.decision ? (nombres[licencias.decision.decididoPor.toLowerCase()] ?? licencias.decision.decididoPor) : null;

  return (
    <section aria-label="Licencias revendidas" className="flex flex-col rounded-xl border border-line bg-surface">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2.5 px-5 pb-3 pt-4">
        <div className="flex min-w-0 flex-[1_1_360px] flex-col gap-0.5">
          <h2 className="text-lg font-semibold text-fg">Licencias revendidas</h2>
          <span className="text-xs text-fg-muted">
            {QUE_ES[licencias.modo]}{" "}
            {licencias.decision ? `Lo decidió ${firmo}.` : "Nadie lo decidió todavía: rige lo que estaba con kölbi."}
          </span>
        </div>
        {puedeEditar && (
          <>
            <button type="button" className={BOTON} onClick={() => setDecidiendo(true)}>
              {licencias.decision ? "Cambiar cómo cuentan" : "Decidir cómo cuentan"}
            </button>
            <button type="button" className={BOTON} onClick={() => setEditando("")}>
              Contratos
            </button>
          </>
        )}
      </div>

      {licencias.contratos.length === 0 ? (
        <p className="border-t border-line px-5 py-3 text-[13px] text-fg-muted">
          Ningún contrato cargado: todo lo facturado cuenta como servicio. Carga los que revenden licencias en «Contratos».
        </p>
      ) : (
        <ul>
          {licencias.contratos.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center gap-x-3.5 gap-y-1 border-t border-line px-5 py-2.5 text-[13px]">
              <span className="min-w-0 flex-[1_1_220px] font-semibold text-fg">
                {c.cuentaNombre} · {c.moneda}
              </span>
              <span className="text-fg-secondary">{c.pctServicio.toLocaleString("es-CR")} % servicio</span>
              <span className="text-fg-secondary">
                {c.costos.length > 0 ? (
                  c.costos
                    .map(
                      (k) =>
                        (k.mensual === null ? `${k.proveedor}: ${fmtMontoLibro(k.monto, k.moneda)}` : `${k.proveedor}: ${fmtMontoLibro(k.mensual, k.moneda)} al mes`) +
                        (k.desdeMes ? ` desde ${mesLargo(k.desdeMes)}` : "") +
                        (k.hastaMes ? ` hasta ${mesLargo(k.hastaMes)}` : "") +
                        (k.mesesDeCredito ? ` (se paga ${k.mesesDeCredito === 1 ? "un mes" : `${k.mesesDeCredito} meses`} después de la factura)` : ""),
                    )
                    .join(" · ")
                ) : licencias.contratos.some((o) => o.cuentaId === c.cuentaId && o.id !== c.id && o.costos.length > 0) ? (
                  // kölbi tiene un contrato en dólares y otro en colones: lo que se le paga a HubSpot va en uno solo.
                  <span className="text-fg-muted">el costo va en el otro contrato de la cuenta</span>
                ) : (
                  <span className="text-warn-ink">sin lo que se le paga a {c.proveedor}</span>
                )}
              </span>
              <span className="text-xs text-fg-muted">{c.fuente}</span>
              {/* Los que salen de una propuesta ganada no se editan acá: se corrigen en la Inversión de la propuesta. */}
              {puedeEditar && !c.id.startsWith("propuesta:") && (
                <button type="button" className={cn(BOTON, "ml-auto")} onClick={() => setEditando(c.id)}>
                  Editar
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      {licencias.sinCosto > 0 && (
        <div className="border-t border-line px-5 py-3">
          <Alert variant="warning" title={`${licencias.sinCosto === 1 ? "Un cliente" : `${licencias.sinCosto} clientes`} sin lo que se le paga al proveedor`}>
            {licencias.modo === "INGRESO_Y_COSTO"
              ? "Cuentan el ingreso entero sin su gasto: el margen sale más alto de lo que es. Carga el costo en «Contratos»."
              : "Sin eso no se sabe cuánto deja la licencia: no entra en la ganancia sobre licencias. Carga el costo en «Contratos»; Nexus lo propone desde los pagos a HubSpot que tengan ese cliente."}
          </Alert>
        </div>
      )}
      {licencias.modo === "INGRESO_Y_COSTO" && licencias.ganancia && <MesesSinCostoEnElMargen g={licencias.ganancia} />}
      {licencias.ganancia && licencias.ganancia.porCuenta.length > 0 && <GananciaDeLasLicencias g={licencias.ganancia} modo={licencias.modo} />}
      {puedeEditar && propuestas.length > 0 && <ContratosQuePropone propuestas={propuestas} onCambio={onCambio} />}
      {licencias.dePropuestas && licencias.dePropuestas.ganadas > 0 && <LoVendidoDeLasPropuestas resumen={licencias.dePropuestas} />}
      {pagosAHubspot && pagosAHubspot.pagos.length > 0 && <PagosAHubspotDelAnioLista datos={pagosAHubspot} anio={anio} puedeEditar={puedeEditar} />}

      {editando !== null && (
        <EditorDeContratos
          pagos={pagosAHubspot}
          abrirCon={editando || null}
          onClose={() => setEditando(null)}
          onCambio={() => {
            onCambio();
          }}
        />
      )}
      {decidiendo && (
        <DecidirLicencias
          actual={licencias.modo}
          onClose={() => setDecidiendo(false)}
          onDecidido={() => {
            setDecidiendo(false);
            onCambio();
          }}
        />
      )}
    </section>
  );
}

/**
 * Lo vendido según las propuestas ganadas (lib/finanzas/lo-vendido.ts): cuánto es servicio, cuánto licencia y el margen
 * de las que factura Smarteam. Las que traen el dato completo ya están en la lista de contratos de arriba (dicen
 * «Propuesta…» como fuente); las demás dicen por qué no entran, y siguen con la carga a mano.
 */
function LoVendidoDeLasPropuestas({ resumen }: { resumen: ResumenDeLoVendido }) {
  const [abierto, setAbierto] = useState(false);
  return (
    <div className="border-t border-line px-5 py-3">
      <button
        type="button"
        className="flex w-full flex-wrap items-baseline gap-x-2 text-left text-[13px]"
        aria-expanded={abierto}
        onClick={() => setAbierto((v) => !v)}
      >
        <span className="font-semibold text-fg">Lo vendido según las propuestas ganadas</span>
        <span className="text-xs text-fg-muted">
          {resumen.ganadas === 1 ? "1 ganada" : `${resumen.ganadas} ganadas`} · {resumen.conLicencias} con licencias ·{" "}
          {resumen.entran === 1 ? "1 entra" : `${resumen.entran} entran`} como contrato
        </span>
        <span className="ml-auto text-xs font-semibold text-brand">{abierto ? "Ocultar" : "Ver"}</span>
      </button>
      {abierto && (
        <ul className="mt-2 flex flex-col">
          {resumen.propuestas.map((p) => (
            <li key={p.businessCaseId} className="flex flex-wrap items-baseline gap-x-3.5 gap-y-0.5 border-t border-line py-2 text-[13px]">
              <span className="min-w-0 flex-[1_1_220px]">
                <span className="font-semibold text-fg">{p.clienteNombre}</span>
                <span className="text-fg-muted"> · {p.nombre} · ganada el {p.fechaCierre}</span>
              </span>
              <span className="text-fg-secondary">Servicio {fmtMontoLibro(p.servicioEnElContrato, p.moneda)}</span>
              <span className="text-fg-secondary">Licencias {fmtMontoLibro(p.licenciasEnElContrato, p.moneda)}</span>
              {p.margenEnElContrato !== null && (
                <span className="text-fg-secondary">Margen {fmtMontoLibro(p.margenEnElContrato, p.moneda)}</span>
              )}
              <span className={cn("basis-full text-xs", p.entra ? "text-fg-muted" : "text-warn-ink")}>
                {p.entra ? "Entra como contrato: reemplaza a la carga a mano en sus meses." : p.porQueNoEntra}
              </span>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-1 text-xs text-fg-muted">
        Cuenta {MESES_DEL_CONTRATO} meses desde el cierre. Una propuesta entra solo si Ventas anotó el precio de lista de cada licencia que factura Smarteam.
      </p>
    </div>
  );
}

/** La decisión de dirección: cómo cuentan las licencias. Va firmada (/api/finanzas/decisiones, solo Super Admin). */
export function DecidirLicencias({ actual, onClose, onDecidido }: { actual: ModoLicencias; onClose: () => void; onDecidido: () => void }) {
  const toast = useToast();
  const [modo, setModo] = useState<ModoLicencias>(actual);
  const [nota, setNota] = useState("");
  const [guardando, setGuardando] = useState(false);
  async function guardar() {
    setGuardando(true);
    try {
      await fetchJson("/api/finanzas/decisiones", {
        method: "POST",
        body: JSON.stringify({ clave: "licencias-en-equilibrio", valor: modo, nota: nota.trim() || null }),
      });
      toast.success(modo === "SOLO_SERVICIO" ? "Decidido: de las licencias cuenta solo el servicio." : "Decidido: cuenta todo lo facturado y la licencia sale como gasto.");
      onDecidido();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "No se pudo guardar la decisión.");
    } finally {
      setGuardando(false);
    }
  }
  const opcion = (v: ModoLicencias, t: string) => (
    <label className={cn("flex cursor-pointer items-start gap-2.5 rounded-lg border p-3", modo === v ? "border-brand bg-info-surface" : "border-line")}>
      <input type="radio" name="licencias" checked={modo === v} onChange={() => setModo(v)} className="mt-0.5" />
      <span className="flex flex-col gap-0.5">
        <span className="text-sm font-semibold text-fg">{t}</span>
        <span className="text-[13px] leading-[19px] text-fg-secondary">{QUE_ES[v]}</span>
      </span>
    </label>
  );
  return (
    <Modal
      open
      onClose={onClose}
      title="¿Cómo cuentan las licencias revendidas?"
      description="Cambia lo facturado, el gasto y el margen de los contratos con licencias. La caja no cambia: lo que entró, entró."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancelar
          </Button>
          <Button variant="primary" onClick={() => void guardar()} disabled={guardando}>
            {guardando ? "Guardando…" : "Guardar la decisión"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-2.5">
        {opcion("SOLO_SERVICIO", "Solo el servicio (Alex, 16-oct)")}
        {opcion("INGRESO_Y_COSTO", "Ingreso completo y la licencia como gasto (Marco, 16-oct)")}
        <label className="flex flex-col gap-1.5">
          <span className="text-[13px] font-medium text-fg">Por qué (opcional)</span>
          <Textarea value={nota} onChange={(e) => setNota(e.target.value)} rows={2} maxLength={1000} />
        </label>
      </div>
    </Modal>
  );
}

const MES_LARGO = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const mesLargo = (p: string) => `${MES_LARGO[Number(p.slice(5, 7)) - 1]} de ${p.slice(0, 4)}`;

/**
 * Con «ingreso completo», lo facturado como licencia en meses en que el costo de su cliente no vale (antes de su «desde»)
 * entra al margen sin su gasto. La alerta de arriba solo ve los clientes sin ningún costo: ésta, los que tienen uno que no
 * cubre todos los meses (revisión del 14 dic).
 */
function MesesSinCostoEnElMargen({ g }: { g: GananciaSobreLicencias }) {
  const cuentas = g.porCuenta.filter((c) => c.costo !== null && c.facturadoSinCosto > 0);
  if (!cuentas.length) return null;
  const monto = cuentas.reduce((t, c) => t + c.facturadoSinCosto, 0);
  return (
    <div className="border-t border-line px-5 py-3">
      <Alert variant="warning" title="Meses sin costo dentro del margen">
        {fmtMontoLibro(monto, g.moneda)} facturados como licencia ({cuentas.map((c) => c.cuentaNombre).join(", ")}) son de meses en
        que su costo no vale: con «ingreso completo» entran al margen sin su gasto, y el margen sale más alto de lo que es. Revisa
        desde qué mes vale cada costo en «Contratos».
      </Alert>
    </div>
  );
}

/**
 * La ganancia sobre licencias por cliente (tanda 2.1): lo facturado como licencia menos lo que se le paga al proveedor,
 * del año hasta el mes en curso. Aparte del servicio y de las comisiones: no cubre el piso.
 */
function GananciaDeLasLicencias({ g, modo }: { g: GananciaSobreLicencias; modo: ModoLicencias }) {
  const periodo = g.desde && g.hasta ? (g.desde === g.hasta ? mesLargo(g.desde) : `${MES_LARGO[Number(g.desde.slice(5, 7)) - 1]} a ${mesLargo(g.hasta)}`) : "";
  return (
    <div className="border-t border-line px-5 py-3">
      <div className="flex flex-col gap-0.5">
        <span className="text-[13px] font-semibold text-fg">
          Ganancia sobre licencias{periodo ? `, de ${periodo}` : ""}: {fmtMontoLibro(g.ganancia, g.moneda)}
        </span>
        <span className="text-xs text-fg-muted">
          Lo facturado como licencia menos lo que se le paga al proveedor, repartido parejo por mes: cada mes, solo con los
          costos que valen ese mes. Va aparte del servicio y de las comisiones: no cubre el piso.
          {modo === "INGRESO_Y_COSTO"
            ? ` Con «ingreso completo» ya está adentro del margen: esta línea solo lo separa.${g.facturadoSinCosto > 0 ? " Lo facturado en meses sin costo también está adentro, sin su gasto." : ""}`
            : ""}
          {g.facturadoSinCosto > 0 ? ` ${fmtMontoLibro(g.facturadoSinCosto, g.moneda)} facturados como licencia no entran: son de meses sin costo cargado.` : ""}
          {g.sinTasa > 0 ? ` ${g.sinTasa === 1 ? "Un monto" : `${g.sinTasa} montos`} sin tipo de cambio de su mes no suman.` : ""}
        </span>
      </div>
      <ul className="mt-2 flex flex-col">
        {g.porCuenta.map((c) => (
          <li key={c.cuentaId} className="flex flex-wrap items-baseline gap-x-3.5 gap-y-0.5 border-t border-line py-2 text-[13px] first:border-t-0">
            <span className="min-w-0 flex-[1_1_200px] font-semibold text-fg">{c.cuentaNombre}</span>
            <span className="text-fg-secondary">
              Facturado como licencia {fmtMontoLibro(c.facturado, g.moneda)}
              {c.costo !== null && c.facturadoSinCosto > 0 ? ` (${fmtMontoLibro(c.facturadoSinCosto, g.moneda)} de meses sin costo no entran)` : ""}
            </span>
            {c.costo === null ? (
              c.costoEnOtrosMeses ? (
                <span className="text-fg-muted">su costo cargado no vale en estos meses</span>
              ) : (
                <span className="text-warn-ink">sin costo cargado</span>
              )
            ) : (
              <>
                <span className="text-fg-secondary">Al proveedor {fmtMontoLibro(c.costo, g.moneda)}</span>
                <span className="font-semibold text-fg">Deja {fmtMontoLibro(c.ganancia, g.moneda)}</span>
              </>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ── El editor de contratos ─────────────────────────────────────────────────────────────────────────────────────── */

function EditorDeContratos({
  abrirCon,
  pagos,
  onClose,
  onCambio,
}: {
  abrirCon: string | null;
  /** Los pagos a HubSpot del año, con su cliente: de ahí propone Nexus el costo. */
  pagos: PagosAHubspotDelAnio | null;
  onClose: () => void;
  onCambio: () => void;
}) {
  const toast = useToast();
  const [datos, setDatos] = useState<{ contratos: LicenciaDeContrato[]; cuentas: Array<{ cuentaId: string; nombre: string }> } | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** null = la lista; "nuevo" = un contrato nuevo; un id = editar ese. */
  const [abierto, setAbierto] = useState<string | null>(null);
  const [f, setF] = useState<FormularioDeLicencia>(FORMULARIO_VACIO);
  const [guardando, setGuardando] = useState(false);

  const cargar = async () => {
    try {
      setDatos(await fetchJson("/api/cobranza/licencias"));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "No se pudieron cargar los contratos.");
    }
  };
  useEffect(() => {
    void cargar();
  }, []);

  const abrir = (l: LicenciaDeContrato | null) => {
    setAbierto(l ? l.id : "nuevo");
    setF(l ? formularioDeContrato(l) : FORMULARIO_VACIO);
  };

  // «Editar» desde la fila del contrato: al llegar la lista, se abre ese contrato (una vez).
  const [yaAbrio, setYaAbrio] = useState(false);
  useEffect(() => {
    if (yaAbrio || !abrirCon || !datos) return;
    setYaAbrio(true);
    const l = datos.contratos.find((x) => x.id === abrirCon);
    if (l) abrir(l);
  }, [abrirCon, datos, yaAbrio]);

  const problemas = abierto ? problemasDeLicencia(datosDelFormulario(f)) : [];
  // Lo que propone Nexus para el costo: los pagos a HubSpot que una persona asignó a esta cuenta (tanda 1.4).
  const propuestoDeLosPagos = f.cuentaId
    ? costoPropuestoDesdeLosPagos((pagos?.pagos ?? []).filter((p) => p.asignado?.cuentaId === f.cuentaId).map((p) => ({ fechaISO: p.fechaISO, monto: p.monto, moneda: p.moneda })))
    : null;
  // Si otro contrato de la cuenta (el de la otra moneda) ya tiene el costo de ese proveedor, no se propone: los pagos son
  // de la cuenta, no del contrato, y cargarlo en los dos lo contaría dos veces en la ganancia sobre licencias.
  const yaCargadoEn = propuestoDeLosPagos
    ? (datos?.contratos ?? []).find(
        (l) => l.cuentaId === f.cuentaId && l.id !== abierto && l.costos.some((c) => c.proveedor.trim().toLowerCase() === propuestoDeLosPagos.proveedor.toLowerCase()),
      )
    : undefined;
  const propuesto = yaCargadoEn ? null : propuestoDeLosPagos;
  const cambiarCosto = (i: number, cambio: Partial<CostoDelFormulario>) =>
    setF((x) => ({ ...x, costos: x.costos.map((c, j) => (j === i ? { ...c, ...cambio } : c)) }));
  const pct = (() => {
    const d = datosDelFormulario(f);
    return d.montoContrato > 0 && Number.isFinite(d.montoServicio) ? Math.round(parteDeServicioDe(d) * 1000) / 10 : null;
  })();

  const guardar = async () => {
    if (abierto === "nuevo" && !f.cuentaId) {
      toast.error("Elige la cuenta.");
      return;
    }
    setGuardando(true);
    try {
      const d = datosDelFormulario(f);
      if (abierto === "nuevo") await fetchJson("/api/cobranza/licencias", { method: "POST", body: JSON.stringify(d) });
      else {
        const { cuentaId: _cuenta, ...resto } = d;
        void _cuenta;
        await fetchJson(`/api/cobranza/licencias/${abierto}`, { method: "PATCH", body: JSON.stringify(resto) });
      }
      toast.success("Guardado. El punto de equilibrio se vuelve a armar.");
      setAbierto(null);
      await cargar();
      onCambio();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "No se pudo guardar.");
    } finally {
      setGuardando(false);
    }
  };

  const archivar = async (l: LicenciaDeContrato) => {
    try {
      await fetchJson(`/api/cobranza/licencias/${l.id}`, { method: "DELETE" });
      toast.success(`Archivado: ${l.cuentaNombre} (${l.moneda}) vuelve a contar todo como servicio.`);
      await cargar();
      onCambio();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "No se pudo archivar.");
    }
  };

  /** Con `monedaDelMonto`, debajo del campo va el número que se va a guardar: «70.000» no puede leerse como 70 sin que se vea. */
  const campo = (k: Exclude<keyof FormularioDeLicencia, "costos">, etiqueta: string, ayuda?: string, tipo = "text", monedaDelMonto?: string) => {
    const leido = monedaDelMonto !== undefined && f[k].trim() !== "" ? numeroDelCampo(f[k]) : null;
    return (
      <label className="flex flex-col gap-1">
        <span className="text-[13px] font-medium text-fg">{etiqueta}</span>
        <Input
          type={tipo}
          value={f[k]}
          // «Rige desde» mueve con él el «desde» que Nexus propuso en cada costo.
          onChange={(e) => setF((x) => (k === "desde" ? conDesdeDelContrato(x, e.target.value) : { ...x, [k]: e.target.value }))}
        />
        {leido !== null && (
          <span className={cn("text-xs", Number.isFinite(leido) ? "text-fg-secondary" : "text-danger-ink")}>
            {Number.isFinite(leido) ? `Se guarda: ${fmtMontoLibro(leido, monedaDelMonto ?? null)}` : "No se entiende el número."}
          </span>
        )}
        {ayuda && <span className="text-xs text-fg-muted">{ayuda}</span>}
      </label>
    );
  };

  return (
    <Drawer open onClose={onClose} size="lg" title="Contratos con licencias revendidas">
      {error && <Alert variant="danger" title="No se pudieron cargar">{error}</Alert>}
      {!datos && !error && <ListSkeleton rows={3} />}
      {datos && abierto === null && (
        <div className="space-y-3">
          <p className="text-sm text-fg-secondary">
            Uno por cuenta y moneda. Los números van sin IVA y salen del contrato (el anexo, la propuesta). Lo que se le paga al
            proveedor se usa si dirección decide contar el ingreso completo.
          </p>
          {datos.contratos.map((l) => (
            <div key={l.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-line px-3 py-2 text-[13px]">
              <span className="min-w-0 flex-[1_1_200px] font-semibold text-fg">
                {l.cuentaNombre} · {l.moneda}
              </span>
              <span className="text-fg-secondary">
                servicio {fmtMontoLibro(l.montoServicio, l.moneda)} de {fmtMontoLibro(l.montoContrato, l.moneda)}
              </span>
              <button type="button" className={BOTON} onClick={() => abrir(l)}>
                Editar
              </button>
              <button type="button" className={BOTON} onClick={() => void archivar(l)}>
                Archivar
              </button>
            </div>
          ))}
          <Button variant="primary" size="sm" onClick={() => abrir(null)}>
            Cargar un contrato
          </Button>
        </div>
      )}
      {datos && abierto !== null && (
        <div className="space-y-3">
          {abierto === "nuevo" ? (
            <label className="flex flex-col gap-1">
              <span className="text-[13px] font-medium text-fg">Cuenta</span>
              <Select value={f.cuentaId} onChange={(e) => setF((x) => ({ ...x, cuentaId: e.target.value }))}>
                <option value="">Elige la cuenta…</option>
                {datos.cuentas.map((c) => (
                  <option key={c.cuentaId} value={c.cuentaId}>
                    {c.nombre}
                  </option>
                ))}
              </Select>
            </label>
          ) : (
            <p className="text-sm font-semibold text-fg">{datos.contratos.find((l) => l.id === abierto)?.cuentaNombre}</p>
          )}
          <label className="flex flex-col gap-1">
            <span className="text-[13px] font-medium text-fg">Moneda en que se le factura</span>
            <Select value={f.moneda} onChange={(e) => {
                const moneda = e.target.value as "USD" | "CRC";
                // Un costo «en la otra moneda» que pasa a ser la del contrato vuelve a «la del contrato».
                setF((x) => ({ ...x, moneda, costos: x.costos.map((c) => (c.moneda === moneda ? { ...c, moneda: "" } : c)) }));
              }}>
              <option value="USD">Dólares</option>
              <option value="CRC">Colones</option>
            </Select>
          </label>
          <div className="grid grid-cols-2 gap-3">
            {campo("montoContrato", "Total del contrato", "Sin IVA.", "text", f.moneda)}
            {campo("montoServicio", "De eso, servicio de Smarteam", pct === null ? undefined : `${pct.toLocaleString("es-CR")} % del contrato.`, "text", f.moneda)}
          </div>
          <label className="flex flex-col gap-1">
            <span className="text-[13px] font-medium text-fg">Proveedor de la licencia</span>
            <Input list="proveedores-licencia" value={f.proveedor} onChange={(e) => setF((x) => ({ ...x, proveedor: e.target.value }))} />
            <datalist id="proveedores-licencia">
              {PROVEEDORES_SUGERIDOS.map((p) => (
                <option key={p} value={p} />
              ))}
            </datalist>
          </label>
          <div className="space-y-2 rounded-lg border border-line p-3">
            <div className="flex flex-col gap-0.5">
              <span className="text-[13px] font-semibold text-fg">Lo que se le paga a cada proveedor</span>
              <span className="text-xs text-fg-muted">
                Una fila por proveedor (HubSpot, Infobip, WhatsApp). Una fila sin monto no se guarda. Si la cuenta tiene un
                contrato en dólares y otro en colones, cárgalo en uno solo.
              </span>
            </div>
            {yaCargadoEn && propuestoDeLosPagos && (
              <span className="text-xs text-fg-secondary">
                El costo de {propuestoDeLosPagos.proveedor} ya está cargado en el contrato en {yaCargadoEn.moneda === "CRC" ? "colones" : yaCargadoEn.moneda === "USD" ? "dólares" : yaCargadoEn.moneda} de esta cuenta: no lo cargues también aquí.
              </span>
            )}
            {propuesto && (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-lg bg-surface-muted px-3 py-2 text-[13px]">
                <span className="min-w-0 flex-[1_1_300px] leading-[1.45] text-fg-secondary">
                  <span className="font-semibold text-fg">
                    Nexus propone {propuesto.proveedor}: {fmtMontoLibro(propuesto.monto, propuesto.moneda)}
                    {propuesto.cadaMeses ? ` cada ${propuesto.cadaMeses === 1 ? "mes" : `${propuesto.cadaMeses} meses`}` : ""}.
                  </span>{" "}
                  {propuesto.porque}
                </span>
                <Button
                  size="xs"
                  variant="secondary"
                  onClick={() =>
                    setF((x) => {
                      const fila = costoDeLaPropuesta(propuesto, x);
                      const i = x.costos.findIndex((c) => c.proveedor.trim().toLowerCase() === propuesto.proveedor.toLowerCase());
                      // Reemplaza la fila de ese proveedor (o una vacía); si no hay, la suma. Los meses que la persona ya
                      // eligió en esa fila se quedan: la propuesta sabe el monto, no desde cuándo.
                      const vacia = x.costos.findIndex((c) => c.monto.trim() === "");
                      const donde = i >= 0 ? i : vacia;
                      const con = (c: CostoDelFormulario) => ({ ...fila, desdeMes: c.desdeMes || fila.desdeMes, hastaMes: c.hastaMes });
                      return { ...x, costos: donde >= 0 ? x.costos.map((c, j) => (j === donde ? con(c) : c)) : [...x.costos, fila] };
                    })
                  }
                >
                  Usar la propuesta
                </Button>
              </div>
            )}
            {f.costos.map((c, i) => (
              <div key={i} className="grid grid-cols-[1.2fr_1.2fr_1fr_1fr_0.8fr_auto] items-end gap-2">
                <label className="flex flex-col gap-1">
                  <span className="text-xs font-medium text-fg">Proveedor</span>
                  <Input list="proveedores-licencia" value={c.proveedor} onChange={(e) => cambiarCosto(i, { proveedor: e.target.value })} />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-xs font-medium text-fg">Lo que se le paga</span>
                  <Input value={c.monto} onChange={(e) => cambiarCosto(i, { monto: e.target.value })} />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-xs font-medium text-fg">Moneda</span>
                  <Select value={c.moneda} onChange={(e) => cambiarCosto(i, { moneda: e.target.value as CostoDelFormulario["moneda"] })}>
                    <option value="">La del contrato ({f.moneda === "CRC" ? "colones" : "dólares"})</option>
                    <option value={f.moneda === "CRC" ? "USD" : "CRC"}>{f.moneda === "CRC" ? "Dólares" : "Colones"}</option>
                  </Select>
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-xs font-medium text-fg">Cada cuánto</span>
                  <Select value={c.cadaMeses} onChange={(e) => cambiarCosto(i, { cadaMeses: e.target.value })}>
                    {c.cadaMeses === "" && <option value="">Elige…</option>}
                    {FRECUENCIAS_DEL_COSTO.map((o) => (
                      <option key={o.meses} value={String(o.meses)}>
                        {o.etiqueta}
                      </option>
                    ))}
                    {c.cadaMeses !== "" && !FRECUENCIAS_DEL_COSTO.some((o) => String(o.meses) === c.cadaMeses) && (
                      <option value={c.cadaMeses}>Cada {c.cadaMeses} meses</option>
                    )}
                  </Select>
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-xs font-medium text-fg" title="Los meses que da el proveedor para pagar cada factura. Vacío si no se sabe.">
                    Meses de crédito
                  </span>
                  <Input inputMode="numeric" value={c.mesesDeCredito} onChange={(e) => cambiarCosto(i, { mesesDeCredito: e.target.value })} />
                </label>
                <Button
                  size="xs"
                  variant="secondary"
                  aria-label={`Quitar el costo de ${c.proveedor || "este proveedor"}`}
                  onClick={() => setF((x) => ({ ...x, costos: x.costos.length > 1 ? x.costos.filter((_, j) => j !== i) : [costoNuevo(x.proveedor, x.desde)] }))}
                >
                  Quitar
                </Button>
                <div className="col-span-6 grid grid-cols-[1fr_1fr_2fr] items-end gap-2">
                  <label className="flex flex-col gap-1">
                    <span className="text-xs font-medium text-fg">Vale desde (mes)</span>
                    <Input type="month" value={c.desdeMes} onChange={(e) => cambiarCosto(i, { desdeMes: e.target.value })} />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="text-xs font-medium text-fg">Hasta (mes)</span>
                    <Input type="month" value={c.hastaMes} onChange={(e) => cambiarCosto(i, { hastaMes: e.target.value })} />
                  </label>
                  <span className="pb-2 text-xs text-fg-muted">
                    {c.desdeMes || c.hastaMes
                      ? "La ganancia de cada mes usa solo los costos que valen ese mes."
                      : "Sin meses, cuenta en todos los meses del contrato. Si se le paga desde un mes, elígelo."}
                  </span>
                </div>
                {c.monto.trim() !== "" && (
                  <span className={cn("col-span-6 text-xs", Number.isFinite(numeroDelCampo(c.monto) ?? Number.NaN) ? "text-fg-secondary" : "text-danger-ink")}>
                    {Number.isFinite(numeroDelCampo(c.monto) ?? Number.NaN)
                      ? `Se guarda: ${fmtMontoLibro(numeroDelCampo(c.monto), monedaDelCosto(c, f))}`
                      : "No se entiende el número."}
                  </span>
                )}
              </div>
            ))}
            {f.costos.length < MAXIMO_DE_COSTOS && (
              <Button size="xs" variant="secondary" onClick={() => setF((x) => ({ ...x, costos: [...x.costos, costoNuevo("", x.desde)] }))}>
                Sumar otro proveedor
              </Button>
            )}
          </div>
          <div className="grid grid-cols-2 gap-3">
            {campo("desde", "Rige desde", "Vacío = desde siempre.", "date")}
            {campo("hasta", "Hasta", "Vacío = sin fin.", "date")}
          </div>
          {campo("fuente", "De dónde salen los números", "El anexo y la página, la propuesta.")}
          <label className="flex flex-col gap-1">
            <span className="text-[13px] font-medium text-fg">Notas</span>
            <Textarea rows={2} value={f.notas} onChange={(e) => setF((x) => ({ ...x, notas: e.target.value }))} />
          </label>
          {problemas.length > 0 && (
            <ul className="list-disc pl-5 text-xs text-warn-ink">
              {problemas.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          )}
          <div className="flex gap-2">
            <Button variant="primary" size="sm" onClick={() => void guardar()} disabled={guardando || problemas.length > 0}>
              {guardando ? "Guardando…" : "Guardar"}
            </Button>
            <Button variant="secondary" size="sm" onClick={() => setAbierto(null)}>
              Volver
            </Button>
          </div>
        </div>
      )}
    </Drawer>
  );
}

const MESES_CORTOS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const fechaCorta = (iso: string) => `${Number(iso.slice(8, 10))} ${MESES_CORTOS[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}`;

/**
 * Los contratos que propone Nexus (plan «Finanzas para 2027», tanda 1.3): «Confirmar» los guarda como cualquier contrato
 * (POST /api/cobranza/licencias); «No es licencia» no se vuelve a proponer. Solo dirección.
 */
function ContratosQuePropone({ propuestas, onCambio }: { propuestas: LicenciaPropuesta[]; onCambio: () => void }) {
  const router = useRouter();
  const toast = useToast();
  const [enviando, setEnviando] = useState<string | null>(null);
  async function decidir(p: LicenciaPropuesta, confirmar: boolean) {
    setEnviando(p.clave);
    try {
      if (confirmar) await fetchJson("/api/cobranza/licencias", { method: "POST", body: JSON.stringify(p.datos) });
      else await fetchJson("/api/finanzas/licencias-propuestas", { method: "POST", body: JSON.stringify({ servicioId: p.servicioId }) });
      toast.success(confirmar ? `Quedó el contrato de licencias de ${p.cuentaNombre}.` : `Nexus no vuelve a proponer «${p.servicioDescripcion}».`);
      onCambio();
      router.refresh();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "No se pudo guardar.");
    } finally {
      setEnviando(null);
    }
  }
  return (
    <div className="border-t border-line px-5 py-3">
      <span className="text-[13px] font-semibold text-fg">Nexus propone</span>
      <ul className="mt-1.5 flex flex-col gap-2.5">
        {propuestas.map((p) => (
          <li key={p.clave} className="flex flex-wrap items-center gap-x-3.5 gap-y-1.5 text-[13px]">
            <span className="min-w-0 flex-[1_1_360px] leading-[1.45] text-fg-secondary">
              <span className="font-semibold text-fg">
                {p.cuentaNombre} · {p.datos.moneda}:
              </span>{" "}
              {p.porque}
            </span>
            <div className="flex shrink-0 gap-1.5">
              <Button size="xs" variant="primary" disabled={enviando !== null} onClick={() => void decidir(p, true)}>
                {enviando === p.clave ? "Guardando…" : "Confirmar el contrato"}
              </Button>
              <Button size="xs" variant="secondary" disabled={enviando !== null} onClick={() => void decidir(p, false)}>
                No es licencia
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * Los pagos a HubSpot del año (plan «Finanzas para 2027», tanda 1.4): cada uno con la cuenta de donde salió, la fecha y
 * el cliente. La propuesta de Nexus se confirma con un clic; sin propuesta, «Sin asignar» hasta que alguien elija. Un
 * pago sin asignar no se le suma a ningún cliente.
 */
function PagosAHubspotDelAnioLista({ datos, anio, puedeEditar }: { datos: PagosAHubspotDelAnio; anio: number; puedeEditar: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const [enviando, setEnviando] = useState<string | null>(null);
  const opciones = datos.clientes.map((c) => ({ value: c.cuentaId, label: c.nombre }));
  async function asignar(p: PagoAHubspot, cuentaId: string | null) {
    setEnviando(p.id);
    try {
      await fetchJson("/api/finanzas/pagos-a-hubspot", { method: "POST", body: JSON.stringify({ fuente: p.fuente, movimientoId: p.id, cuentaId }) });
      const cliente = cuentaId ? (datos.clientes.find((c) => c.cuentaId === cuentaId)?.nombre ?? "ese cliente") : null;
      toast.success(cliente ? `El pago del ${fechaCorta(p.fechaISO)} quedó para ${cliente}.` : `El pago del ${fechaCorta(p.fechaISO)} quedó sin asignar.`);
      router.refresh();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "No se pudo guardar.");
    } finally {
      setEnviando(null);
    }
  }
  const resumen = [
    ...datos.porCliente.map((c) => `${c.cliente} ${fmtMontoLibro(c.monto, "USD")}`),
    ...(datos.sinAsignar > 0 ? [`sin asignar ${fmtMontoLibro(datos.sinAsignar, "USD")}`] : []),
  ].join(" · ");
  return (
    <div className="border-t border-line px-5 py-3">
      <div className="flex flex-col gap-0.5">
        <span className="text-[13px] font-semibold text-fg">
          Pagos a HubSpot en {anio}: {fmtMontoLibro(datos.total, "USD")} en {datos.pagos.length === 1 ? "un pago" : `${datos.pagos.length} pagos`}
        </span>
        <span className="text-xs text-fg-muted">
          De Mercury y del banco en Odoo, en dólares, de US$1.000 o más.
          {puedeEditar &&
            ` Cada uno con su cliente: sirve para comprobar el costo cargado de cada contrato. Un pago sin asignar no se le suma a ningún cliente.${resumen ? ` Hoy: ${resumen}.` : ""}`}
        </span>
      </div>
      <ul className="mt-2 flex flex-col">
        {datos.pagos.map((p) => (
          <li key={p.id} className="flex flex-wrap items-center gap-x-3.5 gap-y-1.5 border-t border-line py-2 text-[13px] first:border-t-0">
            <span className="w-[90px] shrink-0 tabular-nums text-fg-secondary">{fechaCorta(p.fechaISO)}</span>
            <span className="w-[110px] shrink-0 text-right font-semibold tabular-nums text-fg">{fmtMontoLibro(p.monto, p.moneda)}</span>
            <span className="min-w-0 flex-[1_1_260px] leading-[1.45] text-fg-secondary">
              {p.cuenta}
              {!puedeEditar ? null : p.asignado ? (
                <span className="text-fg">
                  {" "}
                  · {p.asignado.cliente ?? "Sin asignar"} <span className="text-fg-muted">(lo eligió {p.asignado.por.split("@")[0]})</span>
                </span>
              ) : p.propuesta ? (
                <span>
                  {" "}
                  · Nexus propone <span className="font-semibold text-fg">{p.propuesta.cliente}</span>: {p.propuesta.porque}
                </span>
              ) : (
                <span className="text-warn-ink"> · Sin asignar: Nexus no tiene con qué proponer un cliente.</span>
              )}
            </span>
            {puedeEditar && (
              <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                {!p.asignado && p.propuesta && (
                  <Button size="xs" variant="primary" disabled={enviando !== null} onClick={() => void asignar(p, p.propuesta!.cuentaId)}>
                    {enviando === p.id ? "Guardando…" : `Es de ${p.propuesta.cliente}`}
                  </Button>
                )}
                <Selector
                  etiqueta={`Elegir el cliente del pago del ${fechaCorta(p.fechaISO)}`}
                  placeholder={p.asignado ? "Cambiar" : "Elegir el cliente"}
                  disabled={enviando !== null}
                  opciones={opciones}
                  onElegir={(cuentaId) => void asignar(p, cuentaId)}
                />
                {!(p.asignado && p.asignado.cuentaId === null) && (
                  <Button size="xs" variant="secondary" disabled={enviando !== null} onClick={() => void asignar(p, null)}>
                    Sin asignar
                  </Button>
                )}
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
