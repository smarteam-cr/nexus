"use client";

/**
 * components/cobranza/CuentaDrawer.tsx
 *
 * Drawer de detalle de una CuentaFinanciera: (a) form de la cuenta (cambiar
 * estadoCuenta pide confirmación y queda registrado), (b) servicios contratados
 * (cards expandibles con plan + cronograma + generar), (c) alta de servicio,
 * (d) bitácora de gestión. Patrón Drawer de components/marketing/*Client.
 */
import { useCallback, useEffect, useState } from "react";
import { Drawer, ConfirmDialog, Spinner } from "@/components/ui";
import { useMe } from "@/hooks/useMe";
import { MandarALaPapeleraDialog, PapeleraDeLaCuenta } from "./PapeleraDeServicios";
import { useToast } from "@/components/ui/Toast";
import { fetchJson, ApiError } from "@/lib/api/fetch-json";
import type { CuentaDetailDTO, ServicioDTO } from "@/lib/cobranza";
import { porQueNoSeBorraElServicio } from "@/lib/cobranza/borrar-servicio";
import {
  COBRANZA_TIPOS_CUENTA,
  COBRANZA_VIAS_COBRO,
  COBRANZA_MONEDAS,
  COBRANZA_ESTADOS_CUENTA,
  BITACORA_TIPOS,
  TIPO_CUENTA_LABEL,
  ESTADO_CUENTA_LABEL,
  TIPO_SERVICIO_LABEL,
  PLAN_TEMPLATE_LABEL,
} from "@/lib/cobranza/schema";
import {
  fmtFecha,
  fmtMonto,
  VIA_COBRO_LABEL,
  MODALIDAD_LABEL,
  MODALIDAD_CORTA,
  ESTADO_SERVICIO_LABEL,
  BITACORA_TIPO_LABEL,
  INPUT_CLS,
  SELECT_CLS,
  LABEL_CLS,
} from "./format";
import { DEFAULT_CREDITO_DIAS } from "@/lib/cobranza/engine";
import { BLOQUEO_LABEL, planDeCambios } from "@/lib/cobranza/plan-vs-cobros";
import { viaSegunTipo } from "@/lib/cobranza/via-por-tipo";
import { materializeCobros, ultimaCuotaAntesDe, ultimaCuotaCargada } from "@/lib/cobranza/engine";
import ServicioForm from "./ServicioForm";
import CronogramaCobros from "./CronogramaCobros";
import SociedadesQueFacturan from "./SociedadesQueFacturan";
import CompartirEstadoDeCuenta from "./CompartirEstadoDeCuenta";
import CuentaIncobrable from "./CuentaIncobrable";
import SociedadQueCobra from "@/components/sociedades/SociedadQueCobra";

interface GenerateResult {
  created: number;
  updated: number;
  deleted: number;
  catchUp: number;
  untouched: number;
}

interface CuentaForm {
  /**
   * El nombre de la EMPRESA, el de todo Nexus (2026-09-29, pedido de Alex: Finanzas no tenía dónde corregirlo). Se
   * manda solo si cambió, como la vía: guardar la ficha por otra cosa no lo toca.
   */
  nombre: string;
  nombreInicial: string;
  tipo: string;
  /** El tipo con que se abrió el formulario: con él se sabe si la vía era la que proponía su clasificación. */
  tipoInicial: string;
  viaCobro: string;
  /**
   * La vía con que se abrió el formulario. ⚠ La vía se manda SOLO si la persona la cambió (2026-09-25): si
   * «Está en Mercury» o «Cuadrar cronograma» la cambiaron con la ficha abierta, guardar un correo mandaba la
   * vía vieja y la pisaba, con la firma de quien guardó.
   */
  viaCobroInicial: string;
  moneda: string;
  diaCobroAncla: string;
  creditoDias: string;
  estadoCuenta: string;
  excluidaOperacion: boolean;
  responsableCobroTerceros: string;
  correoCobro: string;
  razonSocial: string;
  cedulaJuridica: string;
  notas: string;
}

function formFrom(c: CuentaDetailDTO): CuentaForm {
  return {
    nombre: c.clienteNombre,
    nombreInicial: c.clienteNombre,
    tipo: c.tipo,
    tipoInicial: c.tipo,
    viaCobro: c.viaCobro,
    viaCobroInicial: c.viaCobro,
    moneda: c.moneda,
    diaCobroAncla: c.diaCobroAncla != null ? String(c.diaCobroAncla) : "",
    creditoDias: c.creditoDias != null ? String(c.creditoDias) : "",
    estadoCuenta: c.estadoCuenta,
    excluidaOperacion: c.excluidaOperacion,
    responsableCobroTerceros: c.responsableCobroTerceros ?? "",
    correoCobro: c.correoCobro ?? "",
    razonSocial: c.razonSocial ?? "",
    cedulaJuridica: c.cedulaJuridica ?? "",
    notas: c.notas ?? "",
  };
}

const SECTION_TITLE_CLS =
  "text-[11px] font-semibold text-fg-muted uppercase tracking-widest";

export default function CuentaDrawer({
  cuentaId,
  todayISO,
  puedeEditar,
  onClose,
}: {
  cuentaId: string | null;
  todayISO: string;
  /**
   * `cobranza.write`, resuelto en el servidor. Decide qué se DIBUJA; el permiso de verdad lo
   * sigue exigiendo cada endpoint. Que la pantalla lo respete no es seguridad — es no ofrecerle
   * a alguien un botón que le va a rebotar.
   */
  puedeEditar: boolean;
  onClose: () => void;
}) {
  const toast = useToast();
  const [detail, setDetail] = useState<CuentaDetailDTO | null>(null);
  const [form, setForm] = useState<CuentaForm | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmEstado, setConfirmEstado] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [generando, setGenerando] = useState<string | null>(null);
  const [servicioABorrar, setServicioABorrar] = useState<ServicioDTO | null>(null);
  /* La papelera es de dirección (SUPER_ADMIN): la ruta lo exige; acá solo no se ofrece el botón a quien le rebotaría. */
  const me = useMe();
  const esSuperAdmin = me?.isSuperAdmin === true;
  const [servicioAPapelera, setServicioAPapelera] = useState<ServicioDTO | null>(null);
  const [versionPapelera, setVersionPapelera] = useState(0);
  const [bitTipo, setBitTipo] = useState<string>("NOTA");
  const [bitContenido, setBitContenido] = useState("");
  const [bitBusy, setBitBusy] = useState(false);

  // Solo mostramos el detail si corresponde al cuentaId abierto (evita el flash
  // de la cuenta anterior al reabrir el drawer con otra cuenta).
  const cuenta = detail && detail.id === cuentaId ? detail : null;

  const load = useCallback(
    async (resetForm: boolean) => {
      if (!cuentaId) return;
      try {
        const d = await fetchJson<{ cuenta: CuentaDetailDTO }>(`/api/cobranza/cuentas/${cuentaId}`);
        setDetail(d.cuenta);
        if (resetForm) setForm(formFrom(d.cuenta));
        else setForm((prev) => prev ?? formFrom(d.cuenta));
      } catch (e) {
        toast.error(e instanceof ApiError ? e.message : "No se pudo cargar la cuenta.");
      }
    },
    [cuentaId, toast],
  );

  useEffect(() => {
    if (!cuentaId) return;
    // Reset de UI al abrir otra cuenta (el form se repuebla en el load).
    setExpandedId(null);
    load(true);
  }, [cuentaId, load]);

  /**
   * El primer servicio abre EXPANDIDO.
   *
   * ⚠ Casi todas las cuentas tienen un solo servicio, y ahí ese clic no decide nada: obligaba
   * a un paso extra para ver lo único que hay. Y lo que esconde es justo lo que se viene a
   * mirar — las cuotas, los cobros, y el aviso de que el plan y los cobros no coinciden.
   *
   * ⛔ Solo el PRIMERO, no todos: una cuenta con cinco servicios abiertos es una pared.
   *
   * Depende de `cuenta?.id` y no de `cuenta`, así que corre una vez por cuenta abierta. Si
   * dependiera del objeto, cada recarga tras guardar volvería a expandir lo que la persona
   * acaba de cerrar.
   */
  useEffect(() => {
    if (!cuenta?.id) return;
    setExpandedId((prev) => prev ?? cuenta.servicios[0]?.id ?? null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cuenta?.id]);

  function closeDrawer() {
    setExpandedId(null);
    setEditingId(null);
    setAdding(false);
    setForm(null);
    onClose();
  }

  // ── (a) Cuenta ────────────────────────────────────────────────────────────────

  async function saveCuenta() {
    if (!cuentaId || !form || saving) return;
    setSaving(true);
    try {
      await fetchJson(`/api/cobranza/cuentas/${cuentaId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(form.nombre.trim() !== form.nombreInicial ? { nombre: form.nombre.trim() } : {}),
          tipo: form.tipo,
          ...(form.viaCobro !== form.viaCobroInicial ? { viaCobro: form.viaCobro } : {}),
          moneda: form.moneda,
          diaCobroAncla: form.diaCobroAncla.trim() ? Number(form.diaCobroAncla) : null,
          creditoDias: form.creditoDias.trim() ? Number(form.creditoDias) : null,
          estadoCuenta: form.estadoCuenta,
          excluidaOperacion: form.excluidaOperacion,
          responsableCobroTerceros: form.responsableCobroTerceros.trim() || null,
          correoCobro: form.correoCobro.trim().toLowerCase() || null,
          razonSocial: form.razonSocial.trim() || null,
          cedulaJuridica: form.cedulaJuridica.trim() || null,
          notas: form.notas.trim() || null,
        }),
      });
      toast.success("Cuenta actualizada.");
      await load(true);
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "No se pudo guardar la cuenta.");
    } finally {
      setSaving(false);
    }
  }

  function onGuardarCuenta() {
    if (!cuenta || !form) return;
    if (form.estadoCuenta !== cuenta.estadoCuenta) setConfirmEstado(true);
    else saveCuenta();
  }

  // ── (b) Servicios ─────────────────────────────────────────────────────────────

  async function generarCobros(servicioId: string) {
    if (generando) return;
    setGenerando(servicioId);
    try {
      const d = await fetchJson<{ result: GenerateResult }>(
        `/api/cobranza/servicios/${servicioId}/generar`,
        { method: "POST" },
      );
      const r = d.result;
      const partes = [
        `${r.created} nuevo${r.created !== 1 ? "s" : ""} (${r.catchUp} catch-up)`,
        `${r.updated} ajustado${r.updated !== 1 ? "s" : ""}`,
      ];
      if (r.deleted > 0) partes.push(`${r.deleted} eliminado${r.deleted !== 1 ? "s" : ""}`);
      toast.success(`Cobros generados: ${partes.join(", ")}.`);
      await load(false);
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "No se pudieron generar los cobros.");
    } finally {
      setGenerando(null);
    }
  }

  async function borrarServicio(servicioId: string) {
    try {
      await fetchJson(`/api/cobranza/servicios/${servicioId}`, { method: "DELETE" });
      toast.success("Servicio eliminado.");
      setServicioABorrar(null);
      await load(false);
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "No se pudo eliminar el servicio.");
    }
  }

  // ── (d) Bitácora ──────────────────────────────────────────────────────────────

  async function addBitacora() {
    if (!cuentaId || !bitContenido.trim() || bitBusy) return;
    setBitBusy(true);
    try {
      await fetchJson(`/api/cobranza/cuentas/${cuentaId}/bitacora`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tipo: bitTipo, contenido: bitContenido.trim() }),
      });
      setBitContenido("");
      await load(false);
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "No se pudo registrar la entrada.");
    } finally {
      setBitBusy(false);
    }
  }

  return (
    <>
      <Drawer
        open={!!cuentaId}
        onClose={closeDrawer}
        size="xl"
        title={cuenta ? cuenta.clienteNombre : "Cuenta financiera"}
        description="Servicios contratados, datos de cobro y bitácora."
      >
        {!cuenta || !form ? (
          <div className="flex items-center justify-center py-16">
            <Spinner />
          </div>
        ) : (
          <div className="space-y-8">
            {/* ── El enlace del estado de cuenta para el cliente (pedido 17, 2026-11-13). Arriba y en una línea: es lo que
                 se le pide a la cuenta cuando su persona de finanzas pregunta cuánto debe. Solo quien edita Cobranza. ── */}
            {puedeEditar && <CompartirEstadoDeCuenta key={cuenta.id} cuentaId={cuenta.id} tituloCls={SECTION_TITLE_CLS} />}

            {/* ── Incobrable (2026-12-15): marcada, arriba, para que nadie la cobre sin saberlo. Sin marcar, el botón va
                 al final de los datos de la cuenta (abajo). ── */}
            {cuenta.incobrable && (
              <CuentaIncobrable
                cuentaId={cuenta.id}
                incobrable={cuenta.incobrable}
                puedeEditar={puedeEditar}
                tituloCls={SECTION_TITLE_CLS}
                onCambio={() => void load(false)}
              />
            )}

            {/* ── Servicios contratados y sus facturas ──
                 VA PRIMERO desde el 2026-08-04: es lo que se consulta todos los días
                 (qué hay que facturar, cómo va cada cuota). Los datos de la cuenta se
                 configuran una vez al dar de alta y estaban ocupando el tope. */}
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className={SECTION_TITLE_CLS}>Servicios contratados</h3>
                {/* ⚠ Decirlo UNA vez arriba, en vez de esconder cada botón sin explicación. Un
                    control que desaparece sin decir por qué se lee como que la pantalla está
                    rota. */}
                {!puedeEditar && (
                  <span className="text-[11px] text-fg-muted">Solo lectura: tu rol no edita Cobranza</span>
                )}
                {puedeEditar && !adding && (
                  <button
                    type="button"
                    onClick={() => {
                      setAdding(true);
                      setEditingId(null);
                    }}
                    className="text-[11px] font-medium text-brand hover:opacity-80"
                  >
                    + Agregar servicio
                  </button>
                )}
              </div>

              {cuenta.servicios.length === 0 && !adding && (
                <p className="text-xs text-fg-muted rounded-lg border border-dashed border-line px-3 py-4 text-center">
                  Sin servicios todavía. Agrega el primero para armar el plan de pago.
                </p>
              )}

              {cuenta.servicios.map((s) => (
                <ServicioCard
                  key={s.id}
                  servicio={s}
                  todayISO={todayISO}
                  expanded={expandedId === s.id}
                  onToggle={() => setExpandedId(expandedId === s.id ? null : s.id)}
                  editing={editingId === s.id}
                  onEdit={() => {
                    setEditingId(s.id);
                    setAdding(false);
                    setExpandedId(s.id);
                  }}
                  onCancelEdit={() => setEditingId(null)}
                  onSaved={async () => {
                    setEditingId(null);
                    await load(false);
                  }}
                  onGenerar={() => generarCobros(s.id)}
                  onEliminar={() => setServicioABorrar(s)}
                  onPapelera={esSuperAdmin ? () => setServicioAPapelera(s) : undefined}
                  generando={generando === s.id}
                  onRefresh={() => load(false)}
                  cuenta={cuenta}
                  puedeEditar={puedeEditar}
                />
              ))}

              {adding && (
                <div className="rounded-xl border border-brand/30 bg-surface p-3">
                  <p className="text-xs font-semibold text-fg mb-2">Nuevo servicio</p>
                  <ServicioForm
                    cuentaId={cuenta.id}
                    servicio={null}
                    proyectos={cuenta.proyectos}
                    monedaCuenta={cuenta.moneda}
                    viaCobroDeLaCuenta={cuenta.viaCobro}
                    cuentaEsInternacional={cuenta.tipo === "INTERNACIONAL"}
                    onSaved={async () => {
                      setAdding(false);
                      await load(false);
                    }}
                    onCancel={() => setAdding(false)}
                  />
                </div>
              )}
            </section>

            {/* ── La sociedad de Smarteam que cobra (2026-11-13): casi siempre la de su vía; Smart Agro se elige acá. ── */}
            <SociedadQueCobra key={`soc-${cuenta.id}`} cuentaId={cuenta.id} puedeEditar={puedeEditar} tituloCls={SECTION_TITLE_CLS} />

            {/* ── Sociedades que facturan (etapa 12): una empresa puede facturar con varias. Antes de los
                 datos de la cuenta, porque es lo que se mira al marcar facturado. ── */}
            <SociedadesQueFacturan
              key={cuenta.id}
              cuentaId={cuenta.id}
              puedeEditar={puedeEditar}
              tituloCls={SECTION_TITLE_CLS}
            />

            {/* ── Datos de la cuenta (configuración: se toca al dar de alta) ── */}
            <section className="space-y-3">
              <h3 className={SECTION_TITLE_CLS}>Datos de la cuenta</h3>
              {/* ⭐ El nombre de la empresa, editable desde acá (2026-09-29). Es el de todo Nexus, y por eso se dice:
                  no es una etiqueta de Cobranza. */}
              <div>
                <label className={LABEL_CLS}>Nombre de la empresa</label>
                <input
                  value={form.nombre}
                  onChange={(e) => setForm({ ...form, nombre: e.target.value })}
                  placeholder="Nombre comercial"
                  maxLength={200}
                  disabled={!puedeEditar}
                  className={INPUT_CLS}
                />
                <p className="mt-1 text-[10px] text-fg-muted">
                  Es el nombre con que la empresa aparece en todo Nexus: cartera, proyectos y reuniones. La razón social
                  y la cédula, las de la factura, van abajo.
                  {form.nombre.trim() !== form.nombreInicial && form.nombre.trim().length >= 2 && (
                    <span className="text-warn-ink"> Al guardar pasa de «{form.nombreInicial}» a «{form.nombre.trim()}», y queda anotado en la bitácora.</span>
                  )}
                </p>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={LABEL_CLS}>Razón social</label>
                  <input
                    value={form.razonSocial}
                    onChange={(e) => setForm({ ...form, razonSocial: e.target.value })}
                    placeholder="Nombre legal de la empresa"
                    className={INPUT_CLS}
                  />
                </div>
                <div>
                  <label className={LABEL_CLS}>Cédula jurídica</label>
                  <input
                    value={form.cedulaJuridica}
                    onChange={(e) => setForm({ ...form, cedulaJuridica: e.target.value })}
                    placeholder="Ej. 3-101-XXXXXX"
                    className={INPUT_CLS}
                  />
                </div>
                <div>
                  <label className={LABEL_CLS}>Tipo</label>
                  <select
                    value={form.tipo}
                    onChange={(e) => setForm({ ...form, tipo: e.target.value })}
                    className={SELECT_CLS}
                  >
                    {COBRANZA_TIPOS_CUENTA.map((t) => (
                      <option key={t} value={t}>{TIPO_CUENTA_LABEL[t] ?? t}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={LABEL_CLS}>Vía de cobro</label>
                  <select
                    value={form.viaCobro}
                    onChange={(e) => setForm({ ...form, viaCobro: e.target.value })}
                    className={SELECT_CLS}
                  >
                    {COBRANZA_VIAS_COBRO.map((t) => (
                      <option key={t} value={t}>{VIA_COBRO_LABEL[t] ?? t}</option>
                    ))}
                  </select>
                  {/* ⭐ La clasificación PROPONE la vía (2026-09-29): nacional → Odoo, internacional → Mercury. En una
                      cuenta que ya existe no se cambia sola —puede tener cobros y su cliente de Odoo vinculado—: se
                      avisa al cambiarle el tipo, y la persona decide con un clic. Una cuenta nueva sí nace con la vía
                      de su tipo (via-por-tipo.ts). */}
                  {form.tipo !== form.tipoInicial && form.viaCobro !== viaSegunTipo(form.tipo) && (
                    <p className="mt-1 text-[10px] text-warn-ink">
                      Una cuenta {(TIPO_CUENTA_LABEL[form.tipo] ?? form.tipo).toLowerCase()} normalmente factura por{" "}
                      {VIA_COBRO_LABEL[viaSegunTipo(form.tipo)]}, y esta dice {VIA_COBRO_LABEL[form.viaCobro] ?? form.viaCobro}.{" "}
                      <button
                        type="button"
                        className="underline hover:no-underline"
                        onClick={() => setForm({ ...form, viaCobro: viaSegunTipo(form.tipo) })}
                      >
                        Pasarla a {VIA_COBRO_LABEL[viaSegunTipo(form.tipo)]}
                      </button>
                    </p>
                  )}
                </div>
                <div>
                  <label className={LABEL_CLS}>Moneda</label>
                  <select
                    value={form.moneda}
                    onChange={(e) => setForm({ ...form, moneda: e.target.value })}
                    className={SELECT_CLS}
                  >
                    {COBRANZA_MONEDAS.map((t) => (
                      <option key={t} value={t}>{t}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={LABEL_CLS}>Crédito (días)</label>
                  <input
                    type="number"
                    min={1}
                    max={365}
                    value={form.creditoDias}
                    onChange={(e) => setForm({ ...form, creditoDias: e.target.value })}
                    placeholder={`Vacío = default (${DEFAULT_CREDITO_DIAS} días)`}
                    className={INPUT_CLS}
                  />
                  <p className="mt-1 text-[10px] text-fg-muted">
                    Días que tiene el cliente para pagar desde que se emite la factura. Normal: 15.
                    Colby: 90.
                  </p>
                </div>
                <div>
                  <label className={LABEL_CLS}>Día de cobro ancla (1–31)</label>
                  <input
                    type="number"
                    min={1}
                    max={31}
                    value={form.diaCobroAncla}
                    onChange={(e) => setForm({ ...form, diaCobroAncla: e.target.value })}
                    placeholder="1–31 · vacío = día del arranque"
                    className={INPUT_CLS}
                  />
                  <p className="mt-1 text-[10px] text-fg-muted">
                    Día del mes en que se cobra. Si lo dejas vacío, cada servicio usa el día de su
                    fecha de arranque.
                  </p>
                </div>
                <div>
                  <label className={LABEL_CLS}>Estado de la cuenta</label>
                  <select
                    value={form.estadoCuenta}
                    onChange={(e) => setForm({ ...form, estadoCuenta: e.target.value })}
                    className={SELECT_CLS}
                  >
                    {COBRANZA_ESTADOS_CUENTA.map((t) => (
                      <option key={t} value={t}>{ESTADO_CUENTA_LABEL[t] ?? t}</option>
                    ))}
                  </select>
                  {cuenta.estadoActualizadoPor && (
                    <p className="mt-1 text-[10px] text-fg-muted">
                      Actualizado por {cuenta.estadoActualizadoPor}
                      {cuenta.estadoActualizadoEn ? ` · ${fmtFecha(cuenta.estadoActualizadoEn)}` : ""}
                    </p>
                  )}
                </div>
              </div>
              {form.viaCobro === "OTRA" && (
                <div>
                  <label className={LABEL_CLS}>Responsable del cobro (terceros)</label>
                  <input
                    value={form.responsableCobroTerceros}
                    onChange={(e) => setForm({ ...form, responsableCobroTerceros: e.target.value })}
                    placeholder="¿Quién cobra por fuera?"
                    className={INPUT_CLS}
                  />
                </div>
              )}
              <div>
                <label className={LABEL_CLS}>Correo de cobro</label>
                <input
                  value={form.correoCobro}
                  onChange={(e) => setForm({ ...form, correoCobro: e.target.value })}
                  placeholder="pagos@empresa.com"
                  className={INPUT_CLS}
                />
                <p className="mt-1 text-[10px] text-fg-muted">
                  Destino del borrador de cobro (&quot;Abrir en correo&quot;).
                </p>
              </div>
              <div>
                <label className={LABEL_CLS}>Notas</label>
                <textarea
                  value={form.notas}
                  onChange={(e) => setForm({ ...form, notas: e.target.value })}
                  rows={2}
                  placeholder="Contexto de cobro de esta cuenta…"
                  className={INPUT_CLS}
                />
              </div>
              <div className="flex items-center justify-between gap-3">
                <label className="flex items-center gap-2 text-xs text-fg-secondary cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.excluidaOperacion}
                    onChange={(e) => setForm({ ...form, excluidaOperacion: e.target.checked })}
                    className="accent-current"
                  />
                  Excluir de la operación (sale del panel y de las alertas)
                </label>
                <button
                  type="button"
                  onClick={onGuardarCuenta}
                  disabled={saving}
                  className="flex-shrink-0 text-xs font-medium px-3 py-1.5 rounded-lg border border-brand/30 text-brand bg-brand/10 hover:bg-brand/20 transition-colors disabled:opacity-50"
                >
                  {saving ? "Guardando…" : "Guardar cambios"}
                </button>
              </div>
            </section>

            {!cuenta.incobrable && (
              <CuentaIncobrable
                cuentaId={cuenta.id}
                incobrable={null}
                puedeEditar={puedeEditar}
                tituloCls={SECTION_TITLE_CLS}
                onCambio={() => void load(false)}
              />
            )}

            {esSuperAdmin && (
              <PapeleraDeLaCuenta cuentaId={cuenta.id} version={versionPapelera} onRestaurado={() => load(false)} />
            )}

            {/* ── (d) Bitácora ── */}
            <section className="space-y-3">
              <h3 className={SECTION_TITLE_CLS}>Bitácora</h3>
              <div className="flex items-start gap-2">
                <select
                  value={bitTipo}
                  onChange={(e) => setBitTipo(e.target.value)}
                  className="text-xs border border-line rounded-lg px-2 py-2 bg-surface text-fg focus:outline-none focus:border-brand flex-shrink-0"
                >
                  {BITACORA_TIPOS.map((t) => (
                    <option key={t} value={t}>{BITACORA_TIPO_LABEL[t] ?? t}</option>
                  ))}
                </select>
                <input
                  value={bitContenido}
                  onChange={(e) => setBitContenido(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") addBitacora();
                  }}
                  placeholder="Registra una llamada, correo o nota…"
                  className={INPUT_CLS}
                />
                <button
                  type="button"
                  onClick={addBitacora}
                  disabled={bitBusy || !bitContenido.trim()}
                  className="flex-shrink-0 text-xs font-medium px-3 py-2 rounded-lg border border-line text-fg-secondary hover:bg-surface-hover transition-colors disabled:opacity-40"
                >
                  {bitBusy ? "Guardando…" : "Agregar"}
                </button>
              </div>
              {cuenta.bitacora.length === 0 ? (
                <p className="text-xs text-fg-muted">Sin entradas todavía.</p>
              ) : (
                <ul className="space-y-2">
                  {cuenta.bitacora.map((b) => {
                    /* La entrada pegada a su factura: la promesa o la reversión de un cobro dicen de
                       cuál cuota hablan. Si el cobro ya no existe, la nota queda sin etiqueta. */
                    const cobro = b.cobroId
                      ? cuenta.servicios.flatMap((s) => s.cobros).find((c) => c.id === b.cobroId)
                      : undefined;
                    return (
                      <li key={b.id} className="rounded-lg border border-line bg-surface px-3 py-2">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-[10px] font-medium px-1.5 py-0.5 rounded border border-line text-fg-muted">
                            {BITACORA_TIPO_LABEL[b.tipo] ?? b.tipo}
                          </span>
                          {cobro && (
                            <span
                              title="Esta entrada es de ese cobro"
                              className="text-[10px] font-medium px-1.5 py-0.5 rounded border border-line bg-surface-muted text-fg-secondary"
                            >
                              {cobro.numCuota != null ? `cuota #${cobro.numCuota} · ` : ""}
                              {cobro.periodo}
                            </span>
                          )}
                          <span className="text-[10px] text-fg-muted">{fmtFecha(b.createdAt)}</span>
                          {b.usuarioEmail && (
                            <span className="text-[10px] text-fg-muted">· {b.usuarioEmail}</span>
                          )}
                        </div>
                        <p className="text-xs text-fg-secondary mt-1 whitespace-pre-wrap">{b.contenido}</p>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </div>
        )}
      </Drawer>

      <ConfirmDialog
        open={confirmEstado}
        z="z-[60]"
        variant="default"
        title="¿Cambiar el estado de la cuenta?"
        description={
          form && cuenta
            ? `La cuenta pasa de "${ESTADO_CUENTA_LABEL[cuenta.estadoCuenta] ?? cuenta.estadoCuenta}" a "${ESTADO_CUENTA_LABEL[form.estadoCuenta] ?? form.estadoCuenta}". El cambio queda registrado a tu nombre.`
            : undefined
        }
        confirmLabel="Cambiar estado"
        onCancel={() => setConfirmEstado(false)}
        onConfirm={async () => {
          setConfirmEstado(false);
          await saveCuenta();
        }}
      />

      <ConfirmDialog
        open={servicioABorrar !== null}
        z="z-[60]"
        title="¿Eliminar este servicio?"
        description={
          servicioABorrar
            ? `«${servicioABorrar.descripcion || servicioABorrar.projectName || "Servicio"}» sale de la cuenta${
                servicioABorrar.cobros.length > 0
                  ? ` con ${servicioABorrar.cobros.length === 1 ? "su cobro pendiente" : `sus ${servicioABorrar.cobros.length} cobros pendientes`}`
                  : ""
              }. No se puede deshacer.`
            : undefined
        }
        confirmLabel="Eliminar servicio"
        onCancel={() => setServicioABorrar(null)}
        onConfirm={async () => {
          if (servicioABorrar) await borrarServicio(servicioABorrar.id);
        }}
      />

      <MandarALaPapeleraDialog
        servicio={
          servicioAPapelera
            ? {
                id: servicioAPapelera.id,
                nombre: servicioAPapelera.descripcion || servicioAPapelera.projectName || "Servicio",
                cobros: servicioAPapelera.cobros.length,
              }
            : null
        }
        onClose={() => setServicioAPapelera(null)}
        onListo={async () => {
          setServicioAPapelera(null);
          setVersionPapelera((v) => v + 1);
          await load(false);
        }}
      />
    </>
  );
}

// ── Card expandible de un servicio (plan + cronograma + acciones) ───────────────

function ServicioCard({
  servicio,
  cuenta,
  todayISO,
  expanded,
  onToggle,
  editing,
  onEdit,
  onCancelEdit,
  onSaved,
  onGenerar,
  onEliminar,
  onPapelera,
  generando,
  onRefresh,
  puedeEditar,
}: {
  puedeEditar: boolean;
  servicio: ServicioDTO;
  cuenta: CuentaDetailDTO;
  todayISO: string;
  expanded: boolean;
  onToggle: () => void;
  editing: boolean;
  onEdit: () => void;
  onCancelEdit: () => void;
  onSaved: () => Promise<void>;
  onGenerar: () => void;
  onEliminar: () => void;
  /** Solo SUPER_ADMIN: mandar el proyecto a la papelera (lib/cobranza/papelera.ts). */
  onPapelera?: () => void;
  generando: boolean;
  onRefresh: () => void;
}) {
  const plan = servicio.planActivo;
  const noSeBorra = porQueNoSeBorraElServicio(servicio);
  const arranqueMovido =
    servicio.anchorActual !== null &&
    servicio.fechaInicioFacturacion !== null &&
    servicio.anchorActual !== servicio.fechaInicioFacturacion;

  return (
    <div className="rounded-xl border border-line bg-surface">
      <button
        type="button"
        onClick={onToggle}
        className="w-full flex items-center gap-2 px-3 py-2.5 text-left hover:bg-surface-hover transition-colors rounded-xl"
      >
        <span className="text-[10px] font-medium px-1.5 py-0.5 rounded border border-line text-fg-secondary flex-shrink-0">
          {TIPO_SERVICIO_LABEL[servicio.tipoServicio] ?? servicio.tipoServicio}
        </span>
        <span
          title={MODALIDAD_LABEL[servicio.modalidad] ?? servicio.modalidad}
          className={`text-[10px] font-medium px-1.5 py-0.5 rounded border flex-shrink-0 ${
            servicio.modalidad === "RECURRENTE"
              ? "text-brand bg-brand-soft border-line"
              : "text-fg-secondary bg-surface-muted border-line"
          }`}
        >
          {MODALIDAD_CORTA[servicio.modalidad] ?? servicio.modalidad}
        </span>
        <span className="text-xs text-fg font-medium truncate flex-1 min-w-0">
          {servicio.descripcion || servicio.projectName || MODALIDAD_LABEL[servicio.modalidad] || servicio.modalidad}
        </span>
        <span className="text-xs text-fg-secondary tabular-nums flex-shrink-0">
          {fmtMonto(servicio.montoTotal, servicio.moneda)}
          {plan?.template === "SUSCRIPCION" ? "/mes" : ""}
        </span>
        <span
          className={`text-[10px] font-medium px-1.5 py-0.5 rounded border flex-shrink-0 ${
            servicio.estado === "ACTIVO"
              ? "text-emerald-600 bg-emerald-500/10 border-emerald-500/30"
              : "text-fg-muted bg-surface-muted border-line"
          }`}
        >
          {ESTADO_SERVICIO_LABEL[servicio.estado] ?? servicio.estado}
        </span>
        <svg
          className={`w-3.5 h-3.5 text-fg-muted flex-shrink-0 transition-transform ${expanded ? "rotate-180" : ""}`}
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
        >
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
        </svg>
      </button>

      {expanded && (
        <div className="border-t border-line px-3 py-3 space-y-3">
          {editing ? (
            <ServicioForm
              cuentaId={cuenta.id}
              servicio={servicio}
              proyectos={cuenta.proyectos}
              monedaCuenta={cuenta.moneda}
              viaCobroDeLaCuenta={cuenta.viaCobro}
              cuentaEsInternacional={cuenta.tipo === "INTERNACIONAL"}
              onSaved={onSaved}
              onCancel={onCancelEdit}
              onGenerar={onGenerar}
              generando={generando}
            />
          ) : (
            <>
              <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
                <div>
                  <span className="text-fg-muted">Proyecto: </span>
                  <span className="text-fg-secondary">{servicio.projectName ?? "—"}</span>
                </div>
                <div>
                  <span className="text-fg-muted">Modalidad: </span>
                  <span className="text-fg-secondary">
                    {MODALIDAD_LABEL[servicio.modalidad] ?? servicio.modalidad}
                  </span>
                </div>
                <div>
                  <span className="text-fg-muted">Inicio facturación: </span>
                  <span className="text-fg-secondary">{fmtFecha(servicio.fechaInicioFacturacion)}</span>
                </div>
                <div>
                  <span className="text-fg-muted">Duración: </span>
                  <span className="text-fg-secondary">
                    {servicio.duracionMeses != null ? `${servicio.duracionMeses} meses` : "—"}
                  </span>
                </div>
              </div>

              {arranqueMovido && (
                <p className="text-[11px] text-amber-600 bg-amber-500/10 border border-amber-500/30 rounded-lg px-2.5 py-1.5">
                  El arranque del cronograma cambió a {fmtFecha(servicio.anchorActual)} y difiere de la
                  facturación configurada ({fmtFecha(servicio.fechaInicioFacturacion)}). Revisa si hay que ajustar.
                </p>
              )}

              <p className="text-xs text-fg-secondary">
                <span className="text-fg-muted">Plan: </span>
                {plan ? (
                  <>
                    {PLAN_TEMPLATE_LABEL[plan.template] ?? plan.template}
                    {plan.numCuotas ? ` · ${plan.numCuotas} cuota${plan.numCuotas !== 1 ? "s" : ""}` : ""}
                    {plan.template === "PERSONALIZADO" ? ` · ${plan.cuotas.length} cuota${plan.cuotas.length !== 1 ? "s" : ""} definidas` : ""}
                    {plan.notas ? ` · ${plan.notas}` : ""}
                  </>
                ) : (
                  "sin plan configurado — edita el servicio para definirlo"
                )}
              </p>

              {/* Las cuotas del plan, con su monto. Antes solo se veía "N cuotas definidas",
                  asi que despues de editar un plan NO habia un solo numero en pantalla que
                  cambiara: por eso Alexander guardo seis veces creyendo que no tomaba. */}
              {plan && plan.cuotas.length > 0 && (
                <p className="text-[11px] text-fg-muted tabular-nums">
                  <span className="text-fg-muted">Cuotas del plan: </span>
                  {plan.cuotas.map((q, i) => (
                    <span key={q.orden}>
                      {i > 0 ? " · " : ""}
                      <span className="text-fg-secondary">#{q.orden}</span> {fmtMonto(q.valor, servicio.moneda)}
                    </span>
                  ))}
                </p>
              )}

              <DesfaseDelCronograma
                plan={plan}
                servicio={servicio}
                diaCobroAncla={cuenta.diaCobroAncla}
                todayISO={todayISO}
              />

              <div className="flex items-center gap-2">
                {puedeEditar && (
                  <>
                    <button
                      type="button"
                      onClick={onEdit}
                      className="text-[11px] font-medium px-2.5 py-1 rounded-md border border-line text-fg-secondary hover:bg-surface-hover transition-colors"
                    >
                      Editar servicio
                    </button>
                    <button
                      type="button"
                      onClick={onGenerar}
                      disabled={generando || !plan}
                      title={!plan ? "Configura el plan primero" : undefined}
                      className="text-[11px] font-medium px-2.5 py-1 rounded-md border border-brand/30 text-brand bg-brand/10 hover:bg-brand/20 transition-colors disabled:opacity-40"
                    >
                      {generando ? "Generando…" : "Generar cobros"}
                    </button>
                    {servicio.estado === "FINALIZADO" &&
                      (noSeBorra ? (
                        <span className="text-[11px] text-fg-muted">{noSeBorra}</span>
                      ) : (
                        <button
                          type="button"
                          onClick={onEliminar}
                          className="text-[11px] font-medium px-2.5 py-1 rounded-md border border-line text-destructive hover:bg-surface-hover transition-colors"
                        >
                          Eliminar servicio
                        </button>
                      ))}
                  </>
                )}
                {onPapelera && (
                  <button
                    type="button"
                    onClick={onPapelera}
                    title="Solo dirección: deja de contar en todos los números y se puede restaurar"
                    className="ml-auto text-[11px] font-medium px-2.5 py-1 rounded-md border border-line text-destructive hover:bg-surface-hover transition-colors"
                  >
                    Mandar a la papelera
                  </button>
                )}
              </div>

              <CronogramaCobros
                cobros={servicio.cobros}
                todayISO={todayISO}
                onRefresh={onRefresh}
                puedeEditar={puedeEditar}
                creditoDias={cuenta.creditoDias ?? DEFAULT_CREDITO_DIAS}
                proyectoPausado={servicio.proyectoPausado ?? null}
              />
            </>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * El aviso de que el cronograma que se está mirando todavía es de un plan anterior.
 *
 * ⚠ Este es el arreglo del bug que reportó Alexander. Guardar el plan NO regenera los cobros
 * —es deliberado: reescribir un cobro ya facturado no puede pasar solo— pero nadie lo decía.
 * El plan de Wherex quedó en 2 cuotas por $5.100 y el cronograma siguió mostrando 4 por
 * $8.500, con un toast verde. Guardó seis veces.
 *
 * ── POR QUÉ ES UNA LISTA Y NO UN PÁRRAFO ────────────────────────────────────────
 * La primera versión eran tres párrafos de prosa y se leía enredado: decía "lo que falta es
 * llevarlo a los cobros" y dos renglones después "Generar cobros NO alcanza". Las dos frases
 * eran ciertas y juntas no se entendían.
 *
 * Ahora es una fila por diferencia —qué cuota, qué dice cada lado, qué la bloquea— y UNA sola
 * frase de cierre. Y esa frase se calcula, no se elige: dice cuántas arregla el botón. Ver
 * `lib/cobranza/plan-vs-cobros.ts`.
 */
function DesfaseDelCronograma({
  plan,
  servicio,
  diaCobroAncla,
  todayISO,
}: {
  plan: ServicioDTO["planActivo"];
  servicio: ServicioDTO;
  diaCobroAncla: number | null;
  todayISO: string;
}) {
  if (!plan || !servicio.fechaInicioFacturacion) return null;

  /* ⚠ Se compara contra lo que el motor VA A ESCRIBIR, no contra las cuotas guardadas. Las
     plantillas PAREJO y SUSCRIPCION ignoran esas filas y calculan el monto solas, y
     ENTRADA_Y_RESTO las trata como porcentaje: comparar contra las crudas daba falso positivo
     en tres de las cuatro. `materializeCobros` es puro, así que corre acá sin ir al servidor. */
  let d;
  try {
    const drafts = materializeCobros(
      {
        id: servicio.id,
        montoTotal: servicio.montoTotal,
        moneda: servicio.moneda === "CRC" ? "CRC" : "USD",
        fechaInicioFacturacion: servicio.fechaInicioFacturacion,
        duracionMeses: servicio.duracionMeses,
        diaCobroAncla,
      },
      {
        template: plan.template === "PAREJO" || plan.template === "ENTRADA_Y_RESTO" || plan.template === "SUSCRIPCION" ? plan.template : "PERSONALIZADO",
        numCuotas: plan.numCuotas,
        ...(plan.desdePeriodo ? { desdePeriodo: plan.desdePeriodo } : {}),
        cuotas: plan.cuotas.map((q) => ({
          orden: q.orden,
          base: q.base === "PORCENTAJE" ? "PORCENTAJE" : "MONTO_FIJO",
          valor: q.valor,
          offsetMeses: q.offsetMeses,
          descripcion: q.descripcion ?? undefined,
          fechaISO: q.fecha,
          contraEntrega: q.contraEntrega,
        })),
      },
      // Igual que el servidor: la suscripción no anuncia como «sobrante» la cuota cargada más allá del horizonte.
      {
        todayISO,
        ultimaCuotaCargada: ultimaCuotaCargada(servicio.cobros),
        ...(plan.desdePeriodo ? { ultimaCuotaAntesDelDesde: ultimaCuotaAntesDe(servicio.cobros, plan.desdePeriodo) } : {}),
      },
    );
    d = planDeCambios(
      drafts,
      servicio.cobros.map((c) => ({
        id: c.id,
        numCuota: c.numCuota,
        periodo: c.periodo,
        monto: c.monto,
        estado: c.estado,
        fechaEmision: c.fechaEmision,
        origen: c.origen,
        fechaProgramadaISO: c.fechaProgramada,
        promesaPago: c.promesaPago,
      })),
    );
  } catch {
    /* Un plan que el motor no puede materializar ya tiene su propio error al generar; acá
       callar es mejor que pintar un aviso que no se puede accionar. */
    return null;
  }
  if (!d.hay) return null;

  const m = (n: number) => fmtMonto(n, servicio.moneda);
  const pendientes = d.bloqueados.filter((b) => !b.coincide);
  const soltables = pendientes.filter((b) => b.liberable).length;
  const cierre =
    pendientes.length === 0
      ? "Generar cobros deja el cronograma alineado."
      : soltables === 0
        ? `Generar cobros no alcanza: ${pendientes.length} cobro(s) están bloqueados y no se pueden soltar desde acá.`
        : `Generar cobros deja el cronograma en ${m(d.sumaSiNoSeLibera)}. Soltando ${soltables} factura(s) queda en ${m(d.sumaSiSeLibera)}.`;

  return (
    <div className="rounded-lg border border-warn-line bg-warn-surface px-3 py-2 space-y-1.5">
      <p className="text-[11px] text-warn-ink">
        <strong className="font-medium">El cronograma no coincide con el acuerdo.</strong>
        <span className="text-warn-ink/80 tabular-nums">
          {"  "}El acuerdo pide {m(d.sumaDelPlan)}
          {/* ⚠ Los dos números salen de `planDeCambios`. Sumar acá los cobros a mano metía los
              manuales sin cuota —que el motor ni mira— y los pintaba con la moneda del
              servicio aunque fueran de otra. */}
          {"   "}Hoy hay {m(d.sumaDeLosCobros)}
        </span>
        {d.fueraDelAcuerdo > 0 && (
          /* Se cuentan y no se suman: pueden estar en otra moneda. Pero se nombran, porque si
             no, la diferencia entre lo que dice el cronograma y este número no se explica. */
          <span className="text-warn-ink/60">
            {"  "}(+{d.fueraDelAcuerdo} cobro{d.fueraDelAcuerdo === 1 ? "" : "s"} fuera del acuerdo,
            que regenerar no toca)
          </span>
        )}
      </p>

      <ul className="space-y-0.5">
        {/* ⚠ Faltaban. Con un acuerdo cuyas cuotas todavía no se materializaron, `crear` es lo
            ÚNICO que tiene filas y la caja salía con el titular, los dos totales y la lista
            vacía — el aviso más inútil posible: dice que algo no cuadra y no dice qué. */}
        {d.crear.map((x) => (
          <li key={`cr-${x.numCuota}`} className="text-[11px] text-warn-ink/90 flex flex-wrap gap-x-2">
            <span className="tabular-nums font-medium w-6">#{x.numCuota}</span>
            <span className="flex-1 min-w-0 tabular-nums">
              falta generarlo ({m(x.monto)}) — {fmtFecha(x.fechaProgramadaISO)}
            </span>
          </li>
        ))}
        {d.ajustar.map((x) => (
          <li key={`aj-${x.numCuota}`} className="text-[11px] text-warn-ink/90 flex flex-wrap gap-x-2">
            <span className="tabular-nums font-medium w-6">#{x.numCuota}</span>
            <span className="flex-1 min-w-0 tabular-nums">
              se ajusta de {m(x.deMonto)} a {m(x.aMonto)}
            </span>
          </li>
        ))}
        {d.borrar.map((x) => (
          <li key={`bo-${x.numCuota}`} className="text-[11px] text-warn-ink/90 flex flex-wrap gap-x-2">
            <span className="tabular-nums font-medium w-6">#{x.numCuota}</span>
            <span className="flex-1 min-w-0 tabular-nums">se elimina ({m(x.monto)}) — el acuerdo ya no lo pide</span>
          </li>
        ))}
        {pendientes.map((x) => (
          <li key={`bl-${x.numCuota}`} className="text-[11px] text-warn-ink/90 flex flex-wrap gap-x-2">
            <span className="tabular-nums font-medium w-6">#{x.numCuota}</span>
            <span className="flex-1 min-w-0 tabular-nums">
              {x.montoSegunPlan === null
                ? `el acuerdo ya no lo pide (${m(x.monto)})`
                : `el acuerdo dice ${m(x.montoSegunPlan)}, el cobro ${m(x.monto)}`}
            </span>
            {/* ⚠ El motivo real. Antes acá decía «ya facturado» también para cobros SIN
                factura, y mandaba a revertir algo que no existe. */}
            <span className="text-warn-ink/60">{BLOQUEO_LABEL[x.motivo]}</span>
          </li>
        ))}
      </ul>

      <p className="text-[11px] text-warn-ink">{cierre}</p>
    </div>
  );
}
