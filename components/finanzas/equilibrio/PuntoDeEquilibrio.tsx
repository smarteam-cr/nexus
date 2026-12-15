"use client";

/**
 * components/finanzas/equilibrio/PuntoDeEquilibrio.tsx — el punto de equilibrio para revisar entre RevOps, el CFO y el
 * CEO (rediseño 2026-10-05, diseño aprobado en el lienzo «Rediseño de Finanzas»).
 *
 * Se lee como la reunión: arriba la respuesta (¿alcanza lo que se factura para lo que cuesta operar?), después el año
 * mes a mes, de la venta a la caja, qué tan firmes son los números, y al final lo que hay que decidir, con quién lo
 * decide. Todo sale del mismo reporte anual (`loadReporteAnual`); lo que la página contesta se arma en
 * lib/finanzas/lectura-equilibrio.ts y la agenda en lib/finanzas/agenda-equilibrio.ts.
 *
 * Reemplaza a EquilibrioClient (indicadores que se tocaban en tres pasos, la tabla editable y la lista de
 * inconsistencias al pie): el escenario editable pasó a «¿Y si…?» de lo que queda del año, y la lista, a la agenda y al
 * detalle de cada punto.
 *
 * 2026-11-13 (pedidos de Finanzas 2, 3, 5, 10 y 27): el filtro de fechas de los gráficos (año y meses), el colchón del
 * piso (dos líneas: el mínimo exacto y el mínimo con colchón), el gasto de cada mes con su firmeza (real al cerrar,
 * proyectado desde el día 1) y «Contra el gasto»: lo facturado y lo cobrado al lado de lo que costó operar.
 *
 * 2026-12-11 (revisión con Marco y Alex, cambios 1 y 2): los gráficos van por MESES SEGUIDOS, sin corte de año. La
 * página trae el año en curso y el siguiente; las flechas corren la ventana y, si llega a un año que no está, lo pide.
 * Los números de arriba (la respuesta, el piso, la agenda) siguen siendo del año que se elige. «Por facturar» suma la
 * recurrencia que el contrato ya dice (`recurrenciaProyectada`), y lo vendido sin calendario de cobro se dice debajo.
 */
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import FuenteDelFacturado from "./FuenteDelFacturado";
import {
  aniosDelRango,
  gastosDelAnio,
  mesesDelRango,
  moverRango,
  pisoConColchon,
  rangoDePreset,
  rangoEnLosBordes,
  rangoSeguido,
  tramoSinLibros,
  type GastoDelMes,
  type PresetDeRango,
  type RangoDeMeses,
} from "@/lib/finanzas/panorama";
import type { FilaMes } from "@/lib/finanzas/equilibrio";
import type { EstadoDeMes } from "@/lib/finanzas/lectura-equilibrio";
import Link from "next/link";
import { Alert, Button, EmptyState, PageHeader } from "@/components/ui";
import { useToast } from "@/components/ui/Toast";
import { ApiError, fetchJson } from "@/lib/api/fetch-json";
import { avisoDeActualizacion, type FuenteActualizada } from "@/lib/finanzas/actualizar-tablero";
import type { ReporteAnualDTO } from "@/lib/cobranza";
import { fmtMontoLibro } from "@/lib/cobranza/montos";
import InversionEnSmartAgro from "./InversionEnSmartAgro";
import {
  desgloseDelMargen,
  estadoDelMes,
  loQueViene,
  nombreDelMes,
  pisoDe,
  porQueEsPreliminar,
  respuestaDelAnio,
} from "@/lib/finanzas/lectura-equilibrio";
import { armarAgenda } from "@/lib/finanzas/agenda-equilibrio";
import LaRespuesta from "./LaRespuesta";
import MesAMes from "./MesAMes";
import ContraElGasto from "./ContraElGasto";
import FiltroDeFechas from "./FiltroDeFechas";
import type { NavegacionDeMeses } from "./VentanaDeMeses";
import { useColchon } from "./useColchon";
import DeLaVentaALaCaja from "./DeLaVentaALaCaja";
import Firmeza from "./Firmeza";
import ParaDecidir from "./ParaDecidir";
import RendimientoCobranza from "./RendimientoCobranza";
import LicenciasRevendidas, { DecidirLicencias } from "./LicenciasRevendidas";
import { DecidirAliados, DetalleDeLinea, DetalleDelMes, SimularLoQueQueda } from "./PanelesDelEquilibrio";
import { Drawer } from "@/components/ui";
import { reporteConRecurrenciaProyectada } from "@/lib/finanzas/recurrencia-proyectada";
import type { SaldosDeBancos } from "@/lib/finanzas/caja/saldos-de-bancos";
import type { PagosAHubspotDelAnio } from "@/lib/finanzas/pagos-a-hubspot";
import type { LicenciaPropuesta } from "@/lib/finanzas/licencias";

/** Un mes de la línea seguida, con lo que se lee de él en su propio reporte anual. */
interface MesDeLaLinea {
  m: FilaMes;
  estado: EstadoDeMes;
  gasto: GastoDelMes;
  /** La recurrencia por cargar de ese mes (lib/finanzas/recurrencia-proyectada.ts). */
  proyectado: number;
}

/** Los estados de cada mes de un reporte, con sus cierres y sus ajustes contables. */
function estadosDe(rep: ReporteAnualDTO, hoyISO: string): EstadoDeMes[] {
  const cierrePorMes = new Map(rep.cierres.map((c) => [c.periodo, c]));
  const ajustesPorMes = new Map((rep.ajustesContables ?? []).map((a) => [a.periodo, a]));
  return rep.meses.map((m) => estadoDelMes(m, cierrePorMes.get(m.periodo), hoyISO, ajustesPorMes.get(m.periodo)));
}

export default function PuntoDeEquilibrio({
  initialReporte,
  initialSiguiente = null,
  hoyISO,
  etiquetasDeServicio,
  nombres,
  pagosAHubspot = null,
  licenciasPropuestas = [],
  saldosDeBancos = null,
  frenaLaFuente = null,
  esDireccion = false,
}: {
  initialReporte: ReporteAnualDTO;
  /** El reporte del año que viene, para que los gráficos sigan de diciembre a enero sin cortarse. null = no se pudo. */
  initialSiguiente?: ReporteAnualDTO | null;
  hoyISO: string;
  /** «IMPLEMENTACION» → «Implementación». Se resuelve en el servidor para no traer el esquema al navegador. */
  etiquetasDeServicio: Record<string, string>;
  /** Email → nombre de pila, para firmar decisiones. */
  nombres: Record<string, string>;
  /** Los pagos a HubSpot del año, cada uno con su cliente (lib/finanzas/pagos-a-hubspot.ts). null = no se pudieron leer. */
  pagosAHubspot?: PagosAHubspotDelAnio | null;
  /** Los contratos de licencias que propone Nexus (`proponerLicencias`). */
  licenciasPropuestas?: LicenciaPropuesta[];
  /** Lo que hay hoy en los bancos (Caja y pagos), para «Lo que hay en caja» del año en curso. null = no se pudo leer. */
  saldosDeBancos?: SaldosDeBancos | null;
  /** Por qué no se puede pasar a las facturas todavía (`porqueFrenaLaFuente`), o null si nada lo frena. */
  frenaLaFuente?: string | null;
  /**
   * Dirección (Super Admin): actualiza las fuentes, decide aliados y licencias y edita los contratos. Quien entra con
   * «Caja y pagos» solo lee: esos botones no se muestran (sus rutas son de Super Admin).
   */
  esDireccion?: boolean;
}) {
  const toast = useToast();
  /* Los reportes traídos, por año: el elegido manda arriba; los gráficos usan todos los que toca su rango. */
  const [reportes, setReportes] = useState<Record<number, ReporteAnualDTO>>(() => ({
    [initialReporte.anio]: initialReporte,
    ...(initialSiguiente ? { [initialSiguiente.anio]: initialSiguiente } : {}),
  }));
  const [anioElegido, setAnioElegido] = useState(initialReporte.anio);
  /* Lo que se lee: cada reporte con la recurrencia del contrato sin cargar ya sumada a «Por facturar», UNA vez, para que
     el gráfico, la tabla, el detalle, lo que viene y de la venta a la caja digan lo mismo (revisión del 11 dic). */
  const vistos = useMemo(
    () => Object.fromEntries(Object.entries(reportes).map(([a, rep]) => [a, reporteConRecurrenciaProyectada(rep)])) as Record<number, ReporteAnualDTO>,
    [reportes],
  );
  const r = vistos[anioElegido] ?? reporteConRecurrenciaProyectada(initialReporte);
  const setReporte = (rep: ReporteAnualDTO) => setReportes((prev) => ({ ...prev, [rep.anio]: rep }));
  const [actualizando, setActualizando] = useState(false);
  const [mesAbierto, setMesAbierto] = useState<string | null>(null);
  const [simulando, setSimulando] = useState(false);
  const [lineaAbierta, setLineaAbierta] = useState<string | null>(null);
  const [decidiendo, setDecidiendo] = useState(false);
  const [decidiendoLicencias, setDecidiendoLicencias] = useState(false);
  const [viendoExcel, setViendoExcel] = useState(false);
  const [colchonPct, setColchonPct] = useColchon();
  const [preset, setPreset] = useState<PresetDeRango | null>("seguidos");
  const [rangoAMano, setRangoAMano] = useState<RangoDeMeses | null>(null);
  const [cargandoAnio, setCargandoAnio] = useState(false);
  const moneda = r.monedaPresentacion;
  const anioDeHoy = Number(hoyISO.slice(0, 4));
  /* El que viene, el en curso y los dos anteriores: antes de 2026 el gasto no está en Nexus, pero el resto sí. Es lo
     que la ruta deja pedir (`anioDelReportePermitido`). */
  const anios = [anioDeHoy + 1, anioDeHoy, anioDeHoy - 1, anioDeHoy - 2];
  const primerMes = `${anioDeHoy - 2}-01`;
  const ultimoMes = `${anioDeHoy + 1}-12`;
  const rango = rangoEnLosBordes(preset ? rangoDePreset(preset, r.anio, hoyISO) : (rangoAMano ?? rangoSeguido(hoyISO)), primerMes, ultimoMes);

  /**
   * Trae los años que faltan para dibujar un rango. Sin ellos, esos meses simplemente no se ven hasta que lleguen.
   * `yaTraidos`: lo que hay, si se acaba de cambiar (el estado de este render todavía tiene lo de antes).
   */
  const traerAnios = async (necesarios: number[], yaTraidos: Record<number, ReporteAnualDTO> = reportes) => {
    const faltan = necesarios.filter((a) => !yaTraidos[a] && anios.includes(a));
    if (faltan.length === 0) return;
    setCargandoAnio(true);
    try {
      const traidos = await Promise.all(faltan.map((a) => fetchJson<{ reporte: ReporteAnualDTO }>(`/api/cobranza/costos/equilibrio?anio=${a}`)));
      setReportes((prev) => ({ ...prev, ...Object.fromEntries(traidos.map((d) => [d.reporte.anio, d.reporte])) }));
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "No se pudieron traer los meses de otro año.");
    } finally {
      setCargandoAnio(false);
    }
  };

  /** Otro año para los números de arriba: lo trae si falta y deja los gráficos en ese año entero. */
  const cambiarAnio = async (anio: number) => {
    if (anio === r.anio) return;
    await traerAnios([anio]);
    setAnioElegido(anio);
    setPreset("anio");
    setRangoAMano(null);
  };

  /** Cambia lo que miran los gráficos y trae los años que toque. */
  const mirar = (siguiente: { preset: PresetDeRango | null; rango: RangoDeMeses | null }) => {
    setPreset(siguiente.preset);
    setRangoAMano(siguiente.rango);
    const nuevo = rangoEnLosBordes(siguiente.preset ? rangoDePreset(siguiente.preset, r.anio, hoyISO) : (siguiente.rango ?? rangoSeguido(hoyISO)), primerMes, ultimoMes);
    void traerAnios(aniosDelRango(nuevo));
  };

  /** «Actualizar»: vuelve a traer HubSpot, Odoo y Mercury y recarga el reporte, sin recargar la página. */
  const actualizar = async () => {
    setActualizando(true);
    try {
      const d = await fetchJson<{ reporte: ReporteAnualDTO; fuentes: FuenteActualizada[] }>("/api/cobranza/costos/equilibrio/actualizar", { method: "POST" });
      /* Lo actualizado es el año en curso: los otros años traídos se sueltan y se vuelven a pedir al mirarlos. */
      const soloElActualizado = { [d.reporte.anio]: d.reporte };
      setReportes(soloElActualizado);
      setAnioElegido(d.reporte.anio);
      void traerAnios(aniosDelRango(rango), soloElActualizado);
      const aviso = avisoDeActualizacion(d.fuentes);
      if (aviso.todoBien) toast.success(`Al día. ${aviso.texto}`);
      else toast.error(`Se recargó, pero no todo se pudo actualizar. ${aviso.texto}`);
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "No se pudo actualizar.");
    } finally {
      setActualizando(false);
    }
  };

  /**
   * Después de cambiar la fuente de lo facturado: vale para todos los años, así que se sueltan los traídos y se vuelven a
   * pedir. El refresh rehace lo que arma el servidor debajo (el antes y después).
   */
  const router = useRouter();
  const recargarTodos = async () => {
    const d = await fetchJson<{ reporte: ReporteAnualDTO }>(`/api/cobranza/costos/equilibrio?anio=${r.anio}`);
    const soloEste = { [d.reporte.anio]: d.reporte };
    setReportes(soloEste);
    void traerAnios(aniosDelRango(rango), soloEste);
    router.refresh();
  };

  /** Después de decidir lo de los aliados: el reporte se vuelve a armar con la decisión (sin copiar nada de afuera). */
  const recargar = async () => {
    try {
      const d = await fetchJson<{ reporte: ReporteAnualDTO }>(`/api/cobranza/costos/equilibrio?anio=${r.anio}`);
      setReporte(d.reporte);
    } catch {
      /* Si falla, queda lo que había: la decisión ya está guardada y se ve al recargar. */
    }
  };

  const lectura = useMemo(() => {
    const cerradosFirmes = new Set(r.cierres.filter((c) => c.cambio !== true).map((c) => c.periodo));
    const delBccr = new Set(r.mesesConTasaDelBccr);
    // La tasa cargada a mano que comparten los meses sin días del Banco Central (el ₡500 de antes), si es una sola.
    const manuales = [...new Set(r.fx.tasas.filter((t) => !delBccr.has(t.periodo)).map((t) => t.crcPorUsd))];
    const cierrePorMes = new Map(r.cierres.map((c) => [c.periodo, c]));
    /* Los meses con ajustes contables pendientes (2026-11-13): su resultado se lee como contable, no como pérdida. */
    const ajustesPorMes = new Map((r.ajustesContables ?? []).map((a) => [a.periodo, a]));
    const estados = r.meses.map((m) => estadoDelMes(m, cierrePorMes.get(m.periodo), hoyISO, ajustesPorMes.get(m.periodo)));
    const respuesta = respuestaDelAnio(r, hoyISO);
    return {
      respuesta,
      margen: desgloseDelMargen(r),
      preliminar: porQueEsPreliminar(r, hoyISO, cerradosFirmes, new Set(r.tasasConfirmadas), manuales.length === 1 ? manuales[0]! : null, delBccr),
      viene: loQueViene(r, hoyISO),
      estados,
      agenda: armarAgenda({
        inconsistencias: r.inconsistencias,
        aliadosDecidido: r.decisionAliados !== null,
        aliadosDecidenElResultado: respuesta ? respuesta.promedioFacturado < respuesta.piso && respuesta.promedioConAliados >= respuesta.piso : null,
        mesesParaCerrar: r.meses.filter((_, i) => estados[i]!.clave === "sinCerrar").map((m) => m.periodo),
        licencias: { decidido: r.licencias.decision !== null, contratos: r.licencias.contratos.length },
      }),
    };
  }, [r, hoyISO]);

  const { piso } = pisoDe(r);
  const pisoColchon = pisoConColchon(piso, colchonPct);
  /* El gasto de cada mes con su firmeza: real si se cerró (con quién), registrado, o proyectado desde el día 1. */
  const gastos = useMemo(
    () =>
      gastosDelAnio(r.meses, {
        hoyISO,
        piso: r.pisoVigente,
        cierres: r.cierres.map((c) => ({ ...c, cerradoPor: c.cerradoPor ? (nombres[c.cerradoPor.toLowerCase()] ?? c.cerradoPor) : null })),
      }),
    [r, hoyISO, nombres],
  );
  /* La línea seguida: los meses de todos los años traídos, en orden, cada uno leído con su propio reporte (sus cierres,
     su piso de hoy para proyectar el gasto). El año elegido reusa lo ya calculado arriba. */
  const lineaDeMeses = useMemo<MesDeLaLinea[]>(
    () =>
      Object.values(vistos)
        .sort((a, b) => a.anio - b.anio)
        .flatMap((rep) => {
          const estados = rep.anio === r.anio ? lectura.estados : estadosDe(rep, hoyISO);
          const gastosRep =
            rep.anio === r.anio
              ? gastos
              : gastosDelAnio(rep.meses, {
                  hoyISO,
                  piso: rep.pisoVigente,
                  cierres: rep.cierres.map((c) => ({ ...c, cerradoPor: c.cerradoPor ? (nombres[c.cerradoPor.toLowerCase()] ?? c.cerradoPor) : null })),
                });
          return rep.meses.map((m, i) => ({ m, estado: estados[i]!, gasto: gastosRep[i]!, proyectado: m.recurrenciaProyectada ?? 0 }));
        }),
    [vistos, r.anio, lectura.estados, gastos, hoyISO, nombres],
  );
  const enRango = mesesDelRango(
    lineaDeMeses.map((x) => x.m),
    rango,
  ).map(({ i }) => lineaDeMeses[i]!);
  /* En los gráficos, «Por facturar» suma la recurrencia que el contrato ya dice y todavía no está cargada. */
  const mesesVistos = enRango.map(({ m }) => m);
  const estadosVistos = enRango.map(({ estado }) => estado);
  const gastosVistos = enRango.map(({ gasto }) => gasto);
  const proyectadoVisto = Math.round(enRango.reduce((s, x) => s + x.proyectado, 0) * 100) / 100;
  /* Lo que se le pasó a Smart Agro en los meses vistos, juntando los años traídos (no es gasto: va aparte). */
  const paseASmartAgro = Object.values(reportes).reduce(
    (acc, rep) => ({
      porMes: { ...acc.porMes, ...(rep.paseASmartAgro?.porMes ?? {}) },
      sinConvertir: acc.sinConvertir + (rep.paseASmartAgro?.sinConvertir ?? 0),
    }),
    { porMes: {} as NonNullable<ReporteAnualDTO["paseASmartAgro"]>["porMes"], sinConvertir: 0 },
  );
  /* Lo vendido que todavía no tiene calendario de cobro (la línea de la agenda «Ventas ganadas que no están en
     cobranza»): no está en «Por facturar» hasta que Cobranza le arme las cuotas. */
  const sinCalendario = r.inconsistencias.find((l) => l.codigo === "VENTAS_SIN_COBRANZA") ?? null;
  const puedeIrAtras = rango.desde > primerMes;
  const puedeIrAdelante = rango.hasta < ultimoMes;
  /* Las flechas grandes de «Mes a mes» y «Contra el gasto» (2026-12-11, Elías: «ver todo el año anterior»): una ventana
     entera por clic, lo que se ve dicho debajo, y de vuelta a hoy con un clic. Las dos usan la misma ventana. */
  const navegacion: NavegacionDeMeses = {
    rango,
    puedeIrAtras,
    puedeIrAdelante,
    cargando: cargandoAnio,
    onMover: (n) => mirar({ preset: null, rango: moverRango(rango, n) }),
    sinLibros: tramoSinLibros(mesesVistos),
    onVolverAHoy: preset === "seguidos" ? undefined : () => mirar({ preset: "seguidos", rango: null }),
  };
  const sinDatos = r.indicadores.egresosTotales === 0 && r.indicadores.facturadoTotal === 0;
  const iMes = mesAbierto ? lineaDeMeses.findIndex((x) => x.m.periodo === mesAbierto) : -1;
  const linea = lineaAbierta ? (r.inconsistencias.find((l) => l.codigo === lineaAbierta) ?? null) : null;
  const queda = r.meses
    .filter((m) => m.periodo >= hoyISO.slice(0, 7))
    .map((m) => ({ periodo: m.periodo, facturado: m.facturado + m.pendienteFacturar, estimadoAliados: m.partnershipProyectado }));
  const aliados = {
    cuentan: r.criterios.partnershipCubreElPiso,
    decidido: r.decisionAliados ? { por: nombres[r.decisionAliados.decididoPor.toLowerCase()] ?? r.decisionAliados.decididoPor, en: r.decisionAliados.decididoEn } : null,
  };
  const avisoDeArriba = lectura.preliminar.razones.filter((t) => !t.startsWith("Solo cuenta"));
  // Los meses que ya pasaron con la tasa cargada a mano: se dicen en «Lo que todavía no está» (2026-10-05).
  const delBccr = new Set(r.mesesConTasaDelBccr);
  const tasasManuales = r.fx.tasas.filter((t) => t.periodo <= hoyISO.slice(0, 7) && !delBccr.has(t.periodo));
  const sinTasaDelBccr = {
    meses: tasasManuales.map((t) => t.periodo),
    tasa: new Set(tasasManuales.map((t) => t.crcPorUsd)).size === 1 ? tasasManuales[0]!.crcPorUsd : null,
  };

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        recorrido="finanzas-equilibrio"
        title={`Punto de equilibrio · ${r.anio}`}
        description="Si lo que se factura alcanza para lo que cuesta operar, cómo se convierte la venta en plata y qué tan firmes son los números. Para revisarlo entre RevOps, el CFO y el CEO."
        action={
          <div className="flex items-center gap-2">
            {/* El Tipo de cambio vive dentro del Punto de equilibrio desde el 2026-10-18: es con lo que se convierte todo acá. */}
            <Link
              href="/finanzas/tipo-de-cambio"
              className="inline-flex rounded-lg border border-line bg-surface px-3 py-1.5 text-[13px] font-semibold text-fg-secondary hover:bg-surface-hover"
              title="La venta del BCCR día por día, con la que se pasan los colones a dólares en este reporte."
            >
              Tipo de cambio
            </Link>
            {esDireccion && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => void actualizar()}
                disabled={actualizando}
                title="Vuelve a traer ahora las ventas ganadas de HubSpot, las facturas de Odoo y lo de Mercury, que normalmente se copian una vez por día. Los cobros, el gasto y la planilla ya se leen al abrir."
              >
                {actualizando ? "Actualizando…" : "Actualizar"}
              </Button>
            )}
          </div>
        }
      />
      {/* De dónde salen lo facturado y lo cobrado (2026-12-13, plan «Finanzas sin diferencias», paso 8): el clic de
          dirección. Sin decidir, las cuotas. */}
      <FuenteDelFacturado
        fuente={r.fuenteDelFacturado.fuente}
        activa={r.fuenteDelFacturado.activa}
        anio={r.anio}
        moneda={moneda}
        pagadoSinFecha={r.fuenteDelFacturado.pagadoSinFecha}
        cobradoConDiaAproximado={r.fuenteDelFacturado.cobradoConDiaAproximado}
        sinTasa={r.fuenteDelFacturado.sinTasa}
        decididoPor={r.fuenteDelFacturado.decididoPor ? (nombres[r.fuenteDelFacturado.decididoPor.toLowerCase()] ?? r.fuenteDelFacturado.decididoPor) : null}
        decididoEn={r.fuenteDelFacturado.decididoEn}
        puedeCambiar={esDireccion}
        frena={frenaLaFuente}
        onCambio={recargarTodos}
      />

      {sinDatos ? (
        <EmptyState
          title={`Todavía no hay datos de ${r.anio}`}
          description="El reporte se arma con el gasto (el Excel de egresos hasta septiembre de 2026, Nexus desde octubre), la planilla y los cobros del año."
        />
      ) : (
        <>
          {r.fx.periodosSinTasa.length > 0 && (
            <Alert variant="warning" title="Falta el tipo de cambio de algunos meses">
              {r.fx.periodosSinTasa.map(nombreDelMes).join(", ")}: lo que está en la otra moneda no está sumado. Se pone en el cierre de cada mes.
            </Alert>
          )}
          {lectura.preliminar.preliminar && (
            <div role="status" className="flex flex-wrap items-center gap-x-3.5 gap-y-2 rounded-[10px] border border-warn-line bg-warn-surface px-3.5 py-2.5 text-[13px] leading-[19px] text-warn-ink">
              <span className="min-w-0 flex-[1_1_520px]">
                <span className="font-semibold">● Números preliminares.</span> {avisoDeArriba.join(" ")}
              </span>
              <a href="#firmeza" className="font-semibold underline">
                Qué falta
              </a>
            </div>
          )}

          <LaRespuesta
            anio={r.anio}
            moneda={moneda}
            colchonPct={colchonPct}
            respuesta={lectura.respuesta}
            margen={lectura.margen}
            preliminar={lectura.preliminar}
            viene={lectura.viene}
            aliados={aliados}
            saldosDeBancos={r.anio === Number(hoyISO.slice(0, 4)) ? saldosDeBancos : undefined}
            licencias={r.licencias.ganancia ? { ganancia: r.licencias.ganancia, modo: r.licencias.modo } : null}
            onSimular={() => setSimulando(true)}
            onDecidirAliados={esDireccion ? () => setDecidiendo(true) : undefined}
          />
          <FiltroDeFechas
            anio={r.anio}
            anios={anios}
            rango={rango}
            preset={preset}
            cargando={cargandoAnio}
            primerMes={primerMes}
            ultimoMes={ultimoMes}
            puedeIrAtras={puedeIrAtras}
            puedeIrAdelante={puedeIrAdelante}
            onAnio={(a) => void cambiarAnio(a)}
            onPreset={(p) => mirar({ preset: p, rango: null })}
            onRango={(nuevo) => mirar({ preset: null, rango: nuevo })}
            onMover={(n) => mirar({ preset: null, rango: moverRango(rango, n) })}
          />
          <MesAMes
            meses={mesesVistos}
            estados={estadosVistos}
            gastos={gastosVistos}
            piso={piso}
            pisoColchon={pisoColchon}
            colchonPct={colchonPct}
            onColchon={setColchonPct}
            moneda={moneda}
            etiquetasDeServicio={etiquetasDeServicio}
            onAbrirMes={setMesAbierto}
            navegacion={navegacion}
          />
          {(proyectadoVisto > 0 || (sinCalendario?.montoEnJuego ?? 0) > 0) && (
            <div className="-mt-3 flex flex-wrap items-start gap-x-4 gap-y-1.5 rounded-lg border border-line bg-surface-muted px-3.5 py-2.5 text-[13px] leading-[19px] text-fg-secondary">
              {proyectadoVisto > 0 && (
                <span className="min-w-0 flex-[1_1_320px]">
                  <b className="text-fg">Por facturar incluye {fmtMontoLibro(proyectadoVisto, moneda)} de recurrencia</b> en estos meses: mensualidades que
                  el contrato ya dice y que Cobranza todavía no cargó (carga solo tres meses por delante).
                </span>
              )}
              {sinCalendario && (sinCalendario.montoEnJuego ?? 0) > 0 && (
                <span className="min-w-0 flex-[1_1_320px]">
                  <b className="text-fg">
                    {fmtMontoLibro(sinCalendario.montoEnJuego!, moneda)} vendidos en {r.anio} todavía no tienen calendario de cobro
                  </b>{" "}
                  ({sinCalendario.items.length} {sinCalendario.items.length === 1 ? "venta" : "ventas"}): no están en «Por facturar» hasta que Cobranza les
                  arme las cuotas.{" "}
                  <button type="button" onClick={() => setLineaAbierta(sinCalendario.codigo)} className="font-semibold text-brand hover:underline">
                    Ver cuáles
                  </button>
                </span>
              )}
            </div>
          )}
          <ContraElGasto
            meses={mesesVistos}
            gastos={gastosVistos}
            piso={piso}
            pisoColchon={pisoColchon}
            colchonPct={colchonPct}
            hoyISO={hoyISO}
            moneda={moneda}
            onAbrirMes={setMesAbierto}
            navegacion={navegacion}
          />
          <InversionEnSmartAgro
            periodos={mesesVistos.map((m) => m.periodo)}
            porMes={paseASmartAgro.porMes}
            moneda={moneda}
            sinConvertir={paseASmartAgro.sinConvertir}
          />
          <DeLaVentaALaCaja
            moneda={moneda}
            hoyISO={hoyISO}
            indicadores={r.indicadores}
            meses={r.meses}
            incobrableDeAniosAnteriores={r.incobrableDeAniosAnteriores}
            porServicio={r.ingresosPorServicio}
            inconsistencias={r.inconsistencias}
            etiquetasDeServicio={etiquetasDeServicio}
            onAbrirLinea={setLineaAbierta}
          />
          <Firmeza
            moneda={moneda}
            hoyISO={hoyISO}
            cobranza={r.cobranzaPorMoneda}
            excel={r.cobranzaContraExcel}
            piso={r.pisoVigente}
            meses={r.meses}
            inconsistencias={r.inconsistencias}
            sinTasaDelBccr={sinTasaDelBccr}
            conFacturas={r.fuenteDelFacturado.activa === "FACTURAS"}
            onVerExcel={() => setViendoExcel(true)}
            onAbrirLinea={setLineaAbierta}
          />
          <LicenciasRevendidas
            licencias={r.licencias}
            pagosAHubspot={r.anio === Number(hoyISO.slice(0, 4)) ? pagosAHubspot : null}
            propuestas={licenciasPropuestas}
            anio={r.anio}
            nombres={nombres}
            puedeEditar={esDireccion}
            onCambio={() => void recargar()}
          />
          <ParaDecidir
            agenda={lectura.agenda}
            moneda={moneda}
            onAbrirLinea={setLineaAbierta}
            onDecidirAliados={esDireccion ? () => setDecidiendo(true) : undefined}
            onDecidirLicencias={esDireccion ? () => setDecidiendoLicencias(true) : undefined}
          />
        </>
      )}

      <DetalleDelMes
        m={iMes >= 0 ? lineaDeMeses[iMes]!.m : null}
        estado={iMes >= 0 ? lineaDeMeses[iMes]!.estado : null}
        moneda={moneda}
        etiquetasDeServicio={etiquetasDeServicio}
        anterior={iMes > 0 ? lineaDeMeses[iMes - 1]!.m.periodo : null}
        siguiente={iMes >= 0 && iMes < lineaDeMeses.length - 1 ? lineaDeMeses[iMes + 1]!.m.periodo : null}
        onIr={setMesAbierto}
        onClose={() => setMesAbierto(null)}
      />
      {simulando && queda.length > 0 && <SimularLoQueQueda open base={queda} piso={piso} moneda={moneda} onClose={() => setSimulando(false)} />}
      <DetalleDeLinea linea={linea} moneda={moneda} onClose={() => setLineaAbierta(null)} />
      {esDireccion && decidiendo && (
        <DecidirAliados
          open
          actual={r.criterios.partnershipCubreElPiso}
          onClose={() => setDecidiendo(false)}
          onDecidido={() => {
            setDecidiendo(false);
            void recargar();
          }}
        />
      )}
      {esDireccion && decidiendoLicencias && (
        <DecidirLicencias
          actual={r.licencias.modo}
          onClose={() => setDecidiendoLicencias(false)}
          onDecidido={() => {
            setDecidiendoLicencias(false);
            void recargar();
          }}
        />
      )}
      <Drawer open={viendoExcel} onClose={() => setViendoExcel(false)} size="xl" title={`La cobranza de ${r.anio} contra el Excel de Alex`}>
        <RendimientoCobranza anio={r.anio} cobranza={r.cobranzaPorMoneda} deAniosAnteriores={r.porCobrarDeAniosAnteriores} excel={r.cobranzaContraExcel} />
      </Drawer>
    </div>
  );
}
