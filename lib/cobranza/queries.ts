/**
 * lib/cobranza/queries.ts
 *
 * Lecturas Prisma del módulo Cobranza (server-only). REGLA DE ORO: Prisma.Decimal
 * NO cruza esta frontera — los serializadores de acá abajo lo convierten a number
 * (y las Date a ISO) antes de que nada llegue a un Client Component. Es la única
 * defensa sistemática contra el bug silencioso de "Decimal no es serializable".
 */
import { prisma } from "@/lib/db/prisma";
import { NO_ES_CONTENEDOR_WHERE, proyectoClasificableWhere, proyectoFacturableWhere } from "@/lib/projects/scope";
import { PROYECTO_PAUSADO_WHERE, proyectoPausadoDe, type ProyectoParaPausa, type ProyectoPausadoDTO } from "./proyecto-pausado";
import {
  computeCajaNeta,
  computeRiesgoPago,
  DEFAULT_CREDITO_DIAS,
  diffDays,
  proyectarCostos,
  proyectarGastos,
  proyectarIngresos,
  semaforoCuenta,
  servicioSinCuotasPorDelante,
  sumaPlanExpandido,
  type CajaNeta,
  type CarteraEngineInput,
  type CobroProyeccionInput,
  type CostoProyeccionInput,
  type GastoProyeccionInput,
  type MetricasCartera,
  type ProyeccionIngresos,
  type RiesgoPagoItem,
  type Semaforo,
  type TotalesMoneda,
} from "./engine";
import { Prisma } from "@prisma/client";
import { CS_CLIENT_WHERE } from "@/lib/clients/kind";
import {
  calcularTarjeta,
  cargadoMensualDe,
  cicloDeTarjeta,
  mensualizado,
  type CicloTarjeta,
  type MonedaTarjeta,
} from "./tarjetas";
import { coberturaDe, periodoDe, periodosDeAguinaldo, quincenasDistintas } from "./planilla";
import { quincenasQueFaltanGenerar } from "./planilla-server";
import {
  cuentasSinCosto,
  egresosDeLicencias,
  gananciaSobreLicencias,
  MODO_LICENCIAS_POR_DEFECTO,
  parteDeServicio,
  resumenDeLicencias,
  type GananciaSobreLicencias,
  type LicenciaFacturada,
  type ModoLicencias,
  type ResumenDeLicencia,
} from "@/lib/finanzas/licencias";
import { cargarLicencias } from "@/lib/finanzas/licencias-server";
import { recurrenciaProyectada } from "@/lib/finanzas/recurrencia-proyectada";
import { paseASmartAgroPorMes, type PaseASmartAgro } from "@/lib/finanzas/pase-a-smartagro";
import { combinarLicencias, contratosDeLasPropuestas, resumenDeLoVendido, type ResumenDeLoVendido } from "@/lib/finanzas/lo-vendido";
import { cargarLoVendido } from "@/lib/finanzas/lo-vendido-server";
import { cargarGastosFinancierosDelAnio } from "@/lib/finanzas/gastos-financieros-server";
import {
  detectarInconsistencias,
  type EstadoParaAuditar,
  type Inconsistencia,
  type EnlaceItem,
  type ItemInconsistencia,
} from "@/lib/finanzas/inconsistencias";
import { cruzar } from "@/lib/cobranza/odoo/diferencias";
import { plataformaDelNumero } from "@/lib/cobranza/numero-factura";
import { proponerSemaforo } from "@/lib/cobranza/odoo/espejo";
/**
 * ⚠ La promoción a verde nace APAGADA. 188 facturas están en `in_payment`, un estado que
 * Odoo 17 Community nunca asigna —o esta base viene de Enterprise, o hay un módulo de
 * terceros—. Encenderla sin saber qué significa pondría 188 cobros en verde de golpe, y el
 * verde en Nexus es plata que entró. Se enciende con ODOO_PROMOCION_VERDE=1 cuando esté la
 * respuesta; hasta entonces el espejo muestra la señal pero no propone estado.
 */
const PROMOCION_ODOO_HABILITADA = process.env.ODOO_PROMOCION_VERDE === "1";
import { hubspotCompanyUrl, hubspotDealUrl } from "@/lib/hubspot/urls";
import {
  calendarioDePersona,
  type CalendarioDePersona,
  type MovimientoDeSalario,
  type PagoRegistrado,
} from "./calendario-planilla";
import {
  retencionDe,
  sugerenciaParaLaProxima,
  totalesPorMoneda,
  totalesPorPartner,
  type ComisionParaProyectar,
  type CorteDeMoneda,
  type TotalPorPartner,
} from "./comisiones-partner";
import { clasificarVentasPorServicio } from "@/lib/ventas/clasificar-huecos";
import { cargarGruposDeEmpresa } from "@/lib/ventas/grupo-de-empresa-server";
import { cargarAmarres } from "@/lib/ventas/amarre-de-ventas-server";
import { cargarLicenciasDeLasVentas } from "@/lib/ventas/licencia-de-la-venta-server";
import { ESTADOS_CON_SERVICIO } from "@/lib/ventas/amarre-de-ventas";
import { respaldoPorServicio } from "@/lib/ventas/ventas-sin-cobro";
import { VENTA_QUE_CUENTA } from "@/lib/ventas/regla-de-lo-vendido";
import { costosConPersonalJunto } from "@/lib/finanzas/caja/personal";
import { auditarRespaldoDeFactura } from "@/lib/ventas/respaldo-de-factura";
import {
  calcularEquilibrio,
  convertir,
  costosDelPiso,
  sumarPorClienteEnPresentacion,
  tipoIngresoDeCobro,
  type CobroDeCliente,
  type CostoVigente,
  type EgresoDeMes,
  type IngresoDeMes,
  type MonedaEq,
  type ReporteEquilibrio,
  type TasaDeMes,
  type VentanaEquilibrio,
} from "@/lib/finanzas/equilibrio";
import { normalizePartner } from "./schema";
import {
  agruparPorCadencia,
  bucketDeCadencia,
  bucketSiguiente,
  labelDeFrecuencia,
  type PagoDeAliado,
  type TotalDeBucket,
} from "./partners";
import { calcularAguinaldo, type AguinaldoResultado } from "@/lib/finanzas/aguinaldo";
import { ingresosNoVentaDelAnio, pendientesDeClasificar } from "./ingresos-no-venta";
import { facturadoEnOdooSinCuenta, porCobrarEnMercurySinEmparejar } from "@/lib/finanzas/facturado-sin-cuenta";
import { areaDeQuienVendio } from "@/lib/finanzas/panorama";
import { CATEGORIAS_SIN_SALARIO } from "@/lib/finanzas/gastos";
import { esFaltanteDePlanilla, huellasPorMes, mandaLaTasaConfirmada, type HuellaDelMes, type NumerosDelCierre } from "@/lib/finanzas/cierre";
import { cargarTasasDelAnio, tasaFirme } from "@/lib/finanzas/tipo-cambio-server";
import {
  leerDecisionAliados,
  leerDecisionFuente,
  leerDecisionLicencias,
  type DecisionAliados,
  type DecisionFuente,
  type DecisionLicencias,
  type FuenteDelFacturado,
} from "@/lib/finanzas/decisiones-server";
import { cobradoConDiaAproximadoQueCuenta, ingresosDeLasFacturas, pagadoSinFechaQueCuenta, PRIMER_ANIO_CON_FACTURAS } from "@/lib/finanzas/fuente-del-facturado";
import { normalizarNumero } from "@/lib/finanzas/clase-de-factura";
import { vencimientoDe } from "@/lib/cobranza/odoo/espejo";
import { cambioDelMesCerrado, huellaConDocumentos } from "@/lib/finanzas/reexpresion";
import { leerUltimasReexpresiones } from "@/lib/finanzas/reexpresion-del-reporte";
import { calidadDeMesDeNexus, costoParaEgreso, egresoDesdeNexus, egresosDeNexus } from "@/lib/finanzas/egresos-nexus";
import { crDateParts } from "@/lib/jobs/time";
import type { ComparacionConExcel } from "@/lib/finanzas/cobranza-contra-excel";
import { cargarEnLaCalleContraExcel, type PorCobrarParaExcel } from "@/lib/finanzas/cobranza-contra-excel-server";
import { esquemaDesactualizado } from "@/lib/db/esquema";
import {
  devengarComisiones,
  POLITICA_PAGO_COMISION,
  POLITICA_PAGO_COMISION_LABEL,
  type ComisionDevengada,
  type DevengoResultado,
  type VentaSinComisionar,
  type ReglaComision,
} from "./comisiones";

// ── DTOs serializables (lo ÚNICO que sale de este módulo hacia la UI) ───────────

export interface CobroDTO {
  id: string;
  servicioId: string;
  numCuota: number | null;
  periodo: string;
  fechaProgramada: string; // ISO date
  monto: number;
  moneda: string;
  estado: string;
  origen: string;
  fechaEmision: string | null;
  facturadoPor: string | null;
  facturadoEn: string | null;
  fechaCobro: string | null;
  confirmadoPor: string | null;
  confirmadoEn: string | null;
  referenciaExterna: string | null;
  /** El número de la factura (etapa 7), quién lo puso, o por qué no hay. null en los facturados de antes. */
  numeroFactura: string | null;
  numeroFacturaPor: string | null;
  sinNumeroFacturaMotivo: string | null;
  /** Etapa 12: dónde se emitió la factura y a qué sociedad, si quien la marcó lo dijo. null en los de antes. */
  plataformaFactura: string | null;
  sociedadFacturadaNombre: string | null;
  promesaPago: string | null; // ISO date — fecha en que el cliente prometió pagar
  notas: string | null;
  /** Se paga contra entrega: no se vence hasta que alguien confirma la entrega. */
  contraEntrega: boolean;
  entregadoEn: string | null;
  entregaConfirmadaPor: string | null;
  /**
   * La factura de Odoo que le corresponde, si la hay. **Es un espejo, no una fuente**: nada de
   * acá cambia el estado del cobro (INV25).
   *
   * ⚠ El apareo se calcula con `cruzar()` de lib/cobranza/odoo/diferencias.ts — el MISMO
   * módulo que arma la lista de diferencias. Si el cronograma usara su propia regla, las dos
   * pantallas se contradirían y ninguna de las dos sería creíble.
   */
  facturaOdoo: {
    numero: string;
    invoiceDate: string;
    montoNeto: number;
    montoTotal: number;
    moneda: string;
    paymentState: string;
    /** Qué propone Odoo sobre este cobro. `estadoPropuesto` es null mientras la promoción esté apagada. */
    senal: string;
    sinConciliar: boolean;
    estadoPropuesto: string | null;
    nota: string;
    /**
     * Cuántas cuotas cubre esta factura (etapa 8): 1 = la suya sola. Más de 1 = una factura
     * compartida, apareada por el número anotado en cada cuota. ⚠ No es un pago parcial, y por eso
     * no propone semáforo: Odoo informa el pago de la factura entera, no el de cada cuota.
     */
    cuotas: number;
  } | null;
  /**
   * El cobro tiene anotado un número con forma de Odoo, su cuenta factura por Odoo, y ninguna factura
   * de su cuenta en el espejo le corresponde. El porqué (no existe, es de otro cliente, está
   * anulada…) lo dice «Lo que no cuadra», pero solo cuando el espejo ya tuvo tiempo de leerla.
   */
  numeroSinFacturaOdoo: boolean;
}

export interface CuotaPlanDTO {
  orden: number;
  base: string;
  valor: number;
  offsetMeses: number;
  descripcion: string | null;
  /** El día de la cuota en el calendario, si lo tiene (manda sobre `offsetMeses`). */
  fecha: string | null;
  contraEntrega: boolean;
}

export interface PlanDTO {
  id: string;
  template: string;
  origen: string;
  numCuotas: number | null;
  notas: string | null;
  /** Solo SUSCRIPCION: desde qué mes genera cuotas (tanda 3.2). null = desde el inicio. */
  desdePeriodo: string | null;
  cuotas: CuotaPlanDTO[];
}

export interface ServicioDTO {
  id: string;
  tipoServicio: string;
  modalidad: string;
  montoTotal: number;
  moneda: string;
  fechaInicioFacturacion: string | null;
  duracionMeses: number | null;
  projectId: string | null;
  projectName: string | null;
  /** El proyecto del servicio (o, sin proyecto, uno del cliente) está pausado: avisar antes de facturar (2026-10-06). */
  proyectoPausado?: ProyectoPausadoDTO | null;
  anchorActual: string | null; // anchorStartDate ACTUAL del project (para badge de divergencia)
  estado: string;
  descripcion: string | null;
  /** El fin escrito del contrato recurrente (AAAA-MM-DD) y su renovación (lib/cobranza/contratos.ts, 2026-11-13). */
  contratoFin: string | null;
  contratoRenovacion: string | null;
  planActivo: PlanDTO | null;
  cobros: CobroDTO[];
}

export interface BitacoraDTO {
  id: string;
  tipo: string;
  contenido: string;
  usuarioEmail: string | null;
  createdAt: string;
  /**
   * El cobro del que habla la entrada; null = nota general de la cuenta. ⚠ Hasta el 2026-09-12 no
   * viajaba: 45 de las 66 entradas lo tenían (las de la promesa de pago y las de revertir un cobro) y
   * llegaban a la pantalla despegadas de su factura.
   */
  cobroId: string | null;
}

export interface CuentaDetailDTO {
  id: string;
  clientId: string;
  clienteNombre: string;
  tipo: string;
  viaCobro: string;
  moneda: string;
  diaCobroAncla: number | null;
  creditoDias: number | null;
  estadoCuenta: string;
  excluidaOperacion: boolean;
  responsableCobroTerceros: string | null;
  correoCobro: string | null;
  razonSocial: string | null;
  cedulaJuridica: string | null;
  notas: string | null;
  estadoActualizadoPor: string | null;
  estadoActualizadoEn: string | null;
  /**
   * La cuenta INCOBRABLE (2026-12-15, lib/cobranza/incobrable-server.ts): cuándo, quién y por qué. null = se cobra como
   * siempre. Marcada, sale de la cola, la proyección, la caja y lo por cobrar del punto de equilibrio.
   */
  incobrable: { en: string; por: string; motivo: string } | null;
  servicios: ServicioDTO[];
  bitacora: BitacoraDTO[];
  /** Proyectos activos reales del cliente (para el select de ServicioForm). */
  proyectos: Array<{ id: string; name: string; anchorStartDate: string | null }>;
}

export interface CarteraRow {
  clientId: string;
  clienteNombre: string;
  cuentaId: string | null; // null = cliente con proyecto activo SIN cuenta ("sin configurar")
  tipo: string | null;
  moneda: string | null;
  estadoCuenta: string | null;
  excluidaOperacion: boolean;
  /** Marcada incobrable (lib/cobranza/incobrable-server.ts): su semáforo queda gris, ya no se le cobra. */
  incobrable?: boolean;
  tieneProyectoReal: boolean; // false = empresa creada/importada en Cobranza sin proyecto en Nexus
  tiposServicio: string[];
  ultimoCobro: string | null; // max fechaCobro
  proximoCobro: string | null; // min fechaProgramada no cobrada
  proximoMonto: number | null;
  semaforo: Semaforo;
}

export interface AlertaDTO {
  id: string;
  cuentaId: string;
  clienteNombre: string;
  cobroId: string | null;
  /** La clave con que el corte la deduplica. El feed la lee para separar la recurrencia que se apaga (etapa 14) del backlog de datos. */
  dedupeKey: string;
  tipo: string;
  urgencia: string;
  mensaje: string;
  evidencia: unknown;
  occurrences: number;
  firstDetectedAt: string;
  lastDetectedAt: string;
  estado: string;
  vistaPor: string | null;
  resueltaPor: string | null;
  posponerHasta: string | null; // snooze vigente = la alerta no aparece en el feed
  /** La cuota de la alerta es de un proyecto pausado (2026-10-06). Se calcula al leer, no se guarda en la alerta. */
  proyectoPausado?: ProyectoPausadoDTO | null;
}

// ── Serializadores (Decimal → number, Date → ISO) ───────────────────────────────

const iso = (d: Date | null | undefined): string | null => (d ? d.toISOString() : null);
const isoDay = (d: Date | null | undefined): string | null =>
  d ? d.toISOString().slice(0, 10) : null;
const dayUTC = (isoDate: string) => new Date(`${isoDate}T00:00:00.000Z`);
const num = (d: Prisma.Decimal | null | undefined): number | null =>
  d == null ? null : Number(d);

type CobroRow = {
  id: string;
  servicioId: string;
  numCuota: number | null;
  periodo: string;
  fechaProgramada: Date;
  monto: Prisma.Decimal;
  moneda: string;
  estado: string;
  origen: string;
  fechaEmision: Date | null;
  facturadoPor: string | null;
  facturadoEn: Date | null;
  fechaCobro: Date | null;
  confirmadoPor: string | null;
  confirmadoEn: Date | null;
  referenciaExterna: string | null;
  numeroFactura: string | null;
  numeroFacturaPor: string | null;
  sinNumeroFacturaMotivo: string | null;
  plataformaFactura: string | null;
  /** Etapa 12: a quién se le facturó. Opcional: solo lo trae la consulta del detalle de la cuenta. */
  sociedadFacturada?: { odooPartnerNombre: string } | null;
  promesaPago: Date | null;
  notas: string | null;
  contraEntrega?: boolean;
  entregadoEn?: Date | null;
  entregaConfirmadaPor?: string | null;
};

function serializeCobro(c: CobroRow, odoo?: FacturasDeOdooPorCobro): CobroDTO {
  return {
    id: c.id,
    servicioId: c.servicioId,
    numCuota: c.numCuota,
    periodo: c.periodo,
    fechaProgramada: isoDay(c.fechaProgramada)!,
    monto: num(c.monto)!,
    moneda: c.moneda,
    estado: c.estado,
    origen: c.origen,
    fechaEmision: isoDay(c.fechaEmision),
    facturadoPor: c.facturadoPor,
    facturadoEn: iso(c.facturadoEn),
    fechaCobro: isoDay(c.fechaCobro),
    confirmadoPor: c.confirmadoPor,
    confirmadoEn: iso(c.confirmadoEn),
    facturaOdoo: odoo?.porCobro.get(c.id) ?? null,
    numeroSinFacturaOdoo: odoo?.numeroSinPar.has(c.id) ?? false,
    referenciaExterna: c.referenciaExterna,
    numeroFactura: c.numeroFactura,
    numeroFacturaPor: c.numeroFacturaPor,
    sinNumeroFacturaMotivo: c.sinNumeroFacturaMotivo,
    plataformaFactura: c.plataformaFactura,
    sociedadFacturadaNombre: c.sociedadFacturada?.odooPartnerNombre ?? null,
    promesaPago: isoDay(c.promesaPago),
    notas: c.notas,
    contraEntrega: c.contraEntrega ?? false,
    entregadoEn: isoDay(c.entregadoEn ?? null),
    entregaConfirmadaPor: c.entregaConfirmadaPor ?? null,
  };
}

// ── Base: clientes con proyecto REAL (filtro canónico del Portfolio) ────────────

/**
 * Devuelve los clientId de clientes con al menos un proyecto FACTURABLE.
 *
 * El criterio ya no está copiado de lib/portfolio/load.ts: los dos importan el mismo
 * fragmento de lib/projects/scope.ts. `CS_CLIENT_WHERE` se suma acá y NO se mete en el
 * fragmento porque es una regla del CLIENTE (qué empresa cuenta como cartera), no del
 * proyecto — y el fragmento tiene que servir también donde el cliente ya viene filtrado.
 *
 * Qué deja afuera además de lo de siempre: los proyectos marcados internos y los
 * desarrollos/sitios que son HERMANOS de una implementación (ahí cobra el hermano, no
 * ellos). Los que van solos —el caso Judesur— siguen entrando igual.
 */
async function clientIdsConProyectoReal(): Promise<Map<string, { name: string }>> {
  const projects = await prisma.project.findMany({
    where: proyectoFacturableWhere({ client: { ...CS_CLIENT_WHERE } }),
    select: { clientId: true, client: { select: { name: true } } },
  });
  const map = new Map<string, { name: string }>();
  for (const p of projects) {
    if (!map.has(p.clientId)) map.set(p.clientId, { name: p.client.name });
  }
  return map;
}

/**
 * Universo del panel de Cobranza: clientes con proyecto REAL ∪ clientes con
 * CuentaFinanciera (empresas creadas a mano o importadas — pueden no tener
 * proyecto en Nexus). Lo consumen loadCartera Y buildCarteraEngineInput: si se
 * cambia el criterio, cambia en AMBAS o el panel y el digest divergen.
 */
async function universoCobranza(): Promise<Map<string, { name: string; tieneProyectoReal: boolean }>> {
  const conProyecto = await clientIdsConProyectoReal();
  const conCuenta = await prisma.cuentaFinanciera.findMany({
    select: { clientId: true, client: { select: { name: true } } },
  });
  const map = new Map<string, { name: string; tieneProyectoReal: boolean }>();
  for (const [clientId, { name }] of conProyecto) {
    map.set(clientId, { name, tieneProyectoReal: true });
  }
  for (const c of conCuenta) {
    if (!map.has(c.clientId)) map.set(c.clientId, { name: c.client.name, tieneProyectoReal: false });
  }
  return map;
}

// ── Panel de cartera ────────────────────────────────────────────────────────────

export async function loadCartera(todayISO: string): Promise<CarteraRow[]> {
  const clientes = await universoCobranza();

  const cuentas = await prisma.cuentaFinanciera.findMany({
    where: { clientId: { in: [...clientes.keys()] } },
    select: {
      id: true,
      clientId: true,
      tipo: true,
      moneda: true,
      estadoCuenta: true,
      excluidaOperacion: true,
      incobrableEn: true,
      creditoDias: true,
      servicios: { select: { tipoServicio: true, estado: true } },
      cobros: {
        select: {
          estado: true,
          fechaProgramada: true,
          fechaCobro: true,
          fechaEmision: true,
          monto: true,
          contraEntrega: true,
          entregadoEn: true,
        },
        orderBy: { fechaProgramada: "asc" },
      },
    },
  });
  const cuentaByClient = new Map(cuentas.map((c) => [c.clientId, c]));

  const rows: CarteraRow[] = [];
  for (const [clientId, { name, tieneProyectoReal }] of clientes) {
    const cuenta = cuentaByClient.get(clientId);
    if (!cuenta) {
      rows.push({
        clientId,
        clienteNombre: name,
        cuentaId: null,
        tipo: null,
        moneda: null,
        estadoCuenta: null,
        excluidaOperacion: false,
        tieneProyectoReal,
        tiposServicio: [],
        ultimoCobro: null,
        proximoCobro: null,
        proximoMonto: null,
        semaforo: "gris",
      });
      continue;
    }
    if (cuenta.excluidaOperacion) continue; // Colby: fuera del panel

    const cobrados = cuenta.cobros.filter((c) => c.estado === "COBRADO" && c.fechaCobro);
    const ultimo = cobrados.length
      ? cobrados.reduce((max, c) => (c.fechaCobro! > max ? c.fechaCobro! : max), cobrados[0].fechaCobro!)
      : null;
    const proximo = cuenta.cobros.find((c) => c.estado !== "COBRADO");

    rows.push({
      clientId,
      clienteNombre: name,
      cuentaId: cuenta.id,
      tipo: cuenta.tipo,
      moneda: cuenta.moneda,
      estadoCuenta: cuenta.estadoCuenta,
      excluidaOperacion: false,
      incobrable: cuenta.incobrableEn !== null,
      tieneProyectoReal,
      tiposServicio: [...new Set(cuenta.servicios.filter((s) => s.estado === "ACTIVO").map((s) => s.tipoServicio))],
      ultimoCobro: isoDay(ultimo),
      proximoCobro: proximo ? isoDay(proximo.fechaProgramada) : null,
      proximoMonto: proximo ? num(proximo.monto) : null,
      // Incobrable: ya no se le cobra, así que no se pinta en rojo (lo que debía se ve en su línea del punto de equilibrio).
      semaforo: cuenta.incobrableEn !== null ? "gris" : semaforoCuenta(
        cuenta.cobros.map((c) => ({
          estado: c.estado,
          fechaProgramadaISO: isoDay(c.fechaProgramada)!,
          fechaEmisionISO: isoDay(c.fechaEmision),
          contraEntrega: c.contraEntrega,
          entregadoEnISO: isoDay(c.entregadoEn),
        })),
        todayISO,
        cuenta.creditoDias ?? undefined,
      ),
    });
  }

  // Orden: cuentas CONFIGURADAS primero (peor semáforo arriba, como el Sheet);
  // las "sin configurar" son backlog de setup y van al final. (Las cuentas sin
  // cobros son GRIS — vacío ≠ al día — y ordenan junto a las programadas.)
  const peso: Record<Semaforo, number> = { rojo: 0, amarillo: 1, azul: 2, gris: 3, verde: 4 };
  rows.sort(
    (a, b) =>
      Number(a.cuentaId === null) - Number(b.cuentaId === null) ||
      peso[a.semaforo] - peso[b.semaforo] ||
      a.clienteNombre.localeCompare(b.clienteNombre),
  );
  return rows;
}

// ── Detalle de cuenta ───────────────────────────────────────────────────────────

/** La marca de incobrable de una cuenta, o null. Las tres columnas van juntas (CHECK del SQL del 2026-12-15). */
export function incobrableDe(c: { incobrableEn: Date | null; incobrablePor: string | null; incobrableMotivo: string | null }) {
  return c.incobrableEn && c.incobrablePor ? { en: c.incobrableEn.toISOString(), por: c.incobrablePor, motivo: c.incobrableMotivo ?? "" } : null;
}

export async function getCuentaDetail(cuentaId: string): Promise<CuentaDetailDTO | null> {
  const cuenta = await prisma.cuentaFinanciera.findUnique({
    where: { id: cuentaId },
    include: {
      client: { select: { name: true } },
      servicios: {
        orderBy: { createdAt: "asc" },
        include: {
          project: { select: { ...PROYECTO_PARA_PAUSA_SELECT, timeline: { select: { anchorStartDate: true } } } },
          planes: { where: { activo: true }, include: { cuotas: { orderBy: { orden: "asc" } } }, take: 1 },
          cobros: {
            orderBy: [{ fechaProgramada: "asc" }, { numCuota: "asc" }],
            include: { sociedadFacturada: { select: { odooPartnerNombre: true } } },
          },
        },
      },
      bitacora: { orderBy: { createdAt: "desc" }, take: 50 },
    },
  });
  if (!cuenta) return null;

  /* Proyectos del cliente para el select de ServicioForm. Usa el criterio ANCHO
     (clasificable), no el facturable del panel: es a propósito. Acá una persona está
     eligiendo a mano a qué proyecto colgarle un servicio, y angostar la lista le sacaría
     opciones sin explicarle por qué. Si mañana se quiere que el picker avise "este es
     hermano de una implementación, cobra el otro", eso es un aviso en la UI, no un filtro
     silencioso — y es tema de la tanda de cobranza. */
  /**
   * ── La factura de Odoo al lado de cada cobro ────────────────────────────────────
   * Se aparea AL VUELO con `cruzar()`, el mismo módulo que arma la lista de diferencias, en
   * vez de leer los vínculos confirmados de `CobroFacturaOdoo`. Dos razones:
   *
   *  1. Que las dos pantallas no puedan contradecirse. Si el cronograma tuviera su propia
   *     regla de apareo, una diría «este cobro ya está facturado» y la otra lo listaría como
   *     «cobro sin factura», y ninguna sería creíble.
   *  2. Que funcione desde el minuto en que alguien empareja el cliente, sin un segundo paso
   *     de confirmación por cada uno de los 347 documentos.
   *
   * ⛔ Nada de esto escribe: el cobro conserva su estado y su `confirmadoPor` (INV25). El
   * espejo dice qué ve Odoo; el semáforo lo sigue moviendo una persona.
   */
  const facturasPorCobro = await aparearFacturasDeOdoo(cuenta.id, cuenta.client.name, cuenta.servicios, cuenta.viaCobro);
  // Los proyectos pausados del cliente, para los servicios sin proyecto (lib/cobranza/proyecto-pausado.ts).
  const pausadosDelCliente = cuenta.servicios.some((s) => !s.project)
    ? ((await cargarPausadosPorCliente([cuenta.clientId])).get(cuenta.clientId) ?? [])
    : [];

  const proyectos = await prisma.project.findMany({
    where: proyectoClasificableWhere({ clientId: cuenta.clientId }),
    select: { id: true, name: true, timeline: { select: { anchorStartDate: true } } },
    orderBy: { createdAt: "desc" },
  });

  return {
    id: cuenta.id,
    clientId: cuenta.clientId,
    clienteNombre: cuenta.client.name,
    tipo: cuenta.tipo,
    viaCobro: cuenta.viaCobro,
    moneda: cuenta.moneda,
    creditoDias: cuenta.creditoDias,
    diaCobroAncla: cuenta.diaCobroAncla,
    estadoCuenta: cuenta.estadoCuenta,
    excluidaOperacion: cuenta.excluidaOperacion,
    responsableCobroTerceros: cuenta.responsableCobroTerceros,
    correoCobro: cuenta.correoCobro,
    razonSocial: cuenta.razonSocial,
    cedulaJuridica: cuenta.cedulaJuridica,
    notas: cuenta.notas,
    estadoActualizadoPor: cuenta.estadoActualizadoPor,
    estadoActualizadoEn: iso(cuenta.estadoActualizadoEn),
    incobrable: incobrableDe(cuenta),
    servicios: cuenta.servicios.map((s) => ({
      id: s.id,
      tipoServicio: s.tipoServicio,
      modalidad: s.modalidad,
      montoTotal: num(s.montoTotal)!,
      moneda: s.moneda,
      fechaInicioFacturacion: isoDay(s.fechaInicioFacturacion),
      duracionMeses: s.duracionMeses,
      projectId: s.projectId,
      projectName: s.project?.name ?? null,
      proyectoPausado: proyectoPausadoDe(s.project, pausadosDelCliente),
      anchorActual: isoDay(s.project?.timeline?.anchorStartDate ?? null),
      estado: s.estado,
      descripcion: s.descripcion,
      contratoFin: isoDay(s.contratoFin),
      contratoRenovacion: s.contratoRenovacion,
      planActivo: s.planes[0]
        ? {
            id: s.planes[0].id,
            template: s.planes[0].template,
            origen: s.planes[0].origen,
            numCuotas: s.planes[0].numCuotas,
            notas: s.planes[0].notas,
            desdePeriodo: s.planes[0].desdePeriodo,
            cuotas: s.planes[0].cuotas.map((q) => ({
              orden: q.orden,
              base: q.base,
              valor: num(q.valor)!,
              offsetMeses: q.offsetMeses,
              descripcion: q.descripcion,
              fecha: isoDay(q.fecha),
              contraEntrega: q.contraEntrega,
            })),
          }
        : null,
      cobros: s.cobros.map((c) => serializeCobro(c, facturasPorCobro)),
    })),
    bitacora: cuenta.bitacora.map((b) => ({
      id: b.id,
      tipo: b.tipo,
      contenido: b.contenido,
      usuarioEmail: b.usuarioEmail,
      createdAt: iso(b.createdAt)!,
      cobroId: b.cobroId,
    })),
    proyectos: proyectos.map((p) => ({
      id: p.id,
      name: p.name,
      anchorStartDate: isoDay(p.timeline?.anchorStartDate ?? null),
    })),
  };
}

// ── Alertas ─────────────────────────────────────────────────────────────────────

export async function loadAlertas(filters?: {
  estados?: string[];
  urgencia?: string;
  cuentaId?: string;
}): Promise<AlertaDTO[]> {
  const alertas = await prisma.alertaCobro.findMany({
    where: {
      ...(filters?.estados?.length
        ? { estado: { in: filters.estados as never } }
        : {}),
      ...(filters?.urgencia ? { urgencia: filters.urgencia as never } : {}),
      ...(filters?.cuentaId ? { cuentaId: filters.cuentaId } : {}),
      // Snooze: pospuesta a futuro = fuera del feed hasta que la fecha llegue.
      // upsertAlertas NO toca posponerHasta en el merge → el snooze sobrevive
      // a los cortes; la alerta vuelve sola sin cambiar de estado. Única excepción:
      // la alerta del cobro sube a PROMESA_INCUMPLIDA, o de «falta facturar» a
      // COBRO_VENCIDO (lib/cobranza/alertas-merge.ts).
      OR: [{ posponerHasta: null }, { posponerHasta: { lte: new Date() } }],
    },
    orderBy: [{ urgencia: "asc" }, { lastDetectedAt: "desc" }],
    take: 200,
    include: { cuenta: { select: { clientId: true, client: { select: { name: true } } } } },
  });
  // El proyecto pausado de cada cuota con alerta: `cobroId` no es una relación, así que va en una consulta aparte.
  const cobroIds = [...new Set(alertas.map((a) => a.cobroId).filter((id): id is string => !!id))];
  const cobros = cobroIds.length
    ? await prisma.cobro.findMany({
        where: { id: { in: cobroIds } },
        select: { id: true, cuenta: { select: { clientId: true } }, servicio: { select: { project: { select: PROYECTO_PARA_PAUSA_SELECT } } } },
      })
    : [];
  const pausados = await cargarPausadosPorCliente(cobros.filter((c) => !c.servicio.project).map((c) => c.cuenta.clientId));
  const pausadoDe = new Map(
    cobros.map((c) => [c.id, proyectoPausadoDe(c.servicio.project, pausados.get(c.cuenta.clientId) ?? [])] as const),
  );
  return alertas.map((a) => ({
    id: a.id,
    cuentaId: a.cuentaId,
    clienteNombre: a.cuenta.client.name,
    cobroId: a.cobroId,
    dedupeKey: a.dedupeKey,
    tipo: a.tipo,
    urgencia: a.urgencia,
    mensaje: a.mensaje,
    evidencia: a.evidencia,
    occurrences: a.occurrences,
    firstDetectedAt: iso(a.firstDetectedAt)!,
    lastDetectedAt: iso(a.lastDetectedAt)!,
    estado: a.estado,
    vistaPor: a.vistaPor,
    resueltaPor: a.resueltaPor,
    posponerHasta: iso(a.posponerHasta),
    proyectoPausado: a.cobroId ? (pausadoDe.get(a.cobroId) ?? null) : null,
  }));
}

// ── Snapshot / digest ───────────────────────────────────────────────────────────

export interface SnapshotDTO {
  id: string;
  capturedAt: string;
  resumen: unknown;
  triggeredBy: string | null;
}

export async function getLatestSnapshot(): Promise<SnapshotDTO | null> {
  const snap = await prisma.snapshotCartera.findFirst({ orderBy: { capturedAt: "desc" } });
  if (!snap) return null;
  return {
    id: snap.id,
    capturedAt: iso(snap.capturedAt)!,
    resumen: snap.resumen,
    triggeredBy: snap.triggeredBy,
  };
}

export interface SnapshotSerieDTO {
  id: string;
  capturedAt: string;
  metricas: MetricasCartera;
}

/**
 * Serie histórica para las vistas de tendencia: solo snapshots CON métricas
 * (los pre-fase-3 tienen metricas null y no son comparables — sin backfill,
 * la historia arranca del primer corte que las capturó). Ascendente para
 * graficar directo; default un año de cortes quincenales.
 */
export async function loadSnapshotSeries(limit = 52): Promise<SnapshotSerieDTO[]> {
  const snaps = await prisma.snapshotCartera.findMany({
    where: { metricas: { not: Prisma.DbNull } },
    orderBy: { capturedAt: "desc" },
    take: limit,
    select: { id: true, capturedAt: true, metricas: true },
  });
  return snaps.reverse().map((s) => ({
    id: s.id,
    capturedAt: iso(s.capturedAt)!,
    metricas: s.metricas as unknown as MetricasCartera,
  }));
}

/**
 * Riesgo de pago en vivo (no depende de cortes): MISMA fuente que el digest y
 * el reporter — buildCarteraEngineInput → computeRiesgoPago (regla V1).
 */
export async function loadRiesgo(todayISO: string): Promise<RiesgoPagoItem[]> {
  const cartera = await buildCarteraEngineInput();
  return computeRiesgoPago(cartera, { todayISO });
}

// ── Input del engine (lo comparten el digest y cualquier recomputación) ─────────

/**
 * Arma el CarteraEngineInput para computeAlertSet. Clientes SIN cuenta usan un
 * cuentaId sustituto `client:{clientId}`: sus alertas CUENTA_SIN_DATOS viajan al
 * snapshot/digest pero NO se persisten como AlertaCobro (no hay FK destino) —
 * upsertAlertas las salta; el panel ya las muestra como fila "sin configurar".
 *
 * Con `cuentaId` arma solo esa cuenta (el cierre de alertas al generar cobros o guardar un plan).
 * ⚠ El universo se sigue leyendo entero a propósito: de ahí sale `tieneProyectoReal`, que decide
 * la urgencia de CUENTA_SIN_DATOS. Una versión «rápida» que lo adivinara podría subir esa urgencia
 * en la base, y el merge nunca la vuelve a bajar.
 */
export async function buildCarteraEngineInput(opts: { cuentaId?: string } = {}): Promise<CarteraEngineInput> {
  const clientes = await universoCobranza(); // MISMO universo que loadCartera (panel y digest no divergen)
  const cuentas = await prisma.cuentaFinanciera.findMany({
    where: { clientId: { in: [...clientes.keys()] }, ...(opts.cuentaId ? { id: opts.cuentaId } : {}) },
    select: {
      id: true,
      clientId: true,
      excluidaOperacion: true,
      incobrableEn: true,
      estadoCuenta: true,
      creditoDias: true,
      servicios: {
        select: {
          id: true,
          descripcion: true,
          estado: true,
          fechaInicioFacturacion: true,
          montoTotal: true,
          duracionMeses: true,
          modalidad: true,
          project: { select: { timeline: { select: { anchorStartDate: true } } } },
          planes: {
            where: { activo: true },
            take: 1,
            select: {
              template: true,
              numCuotas: true,
              cuotas: {
                orderBy: { orden: "asc" },
                select: { orden: true, base: true, valor: true, offsetMeses: true, descripcion: true },
              },
            },
          },
        },
      },
      cobros: {
        select: {
          id: true,
          servicioId: true,
          estado: true,
          origen: true,
          fechaProgramada: true,
          monto: true,
          moneda: true,
          fechaCobro: true,
          fechaEmision: true,
          promesaPago: true,
          contraEntrega: true,
          entregadoEn: true,
        },
      },
    },
  });
  const cuentaByClient = new Map(cuentas.map((c) => [c.clientId, c]));

  const input: CarteraEngineInput = { cuentas: [] };
  for (const [clientId, { name, tieneProyectoReal }] of clientes) {
    const cuenta = cuentaByClient.get(clientId);
    if (!cuenta) {
      if (opts.cuentaId) continue; // se pidió una cuenta: los demás clientes no son parte de la respuesta
      input.cuentas.push({
        cuentaId: `client:${clientId}`,
        clienteNombre: name,
        excluidaOperacion: false,
        tieneCuenta: false,
        tieneProyectoReal,
        servicios: [],
        cobros: [],
      });
      continue;
    }
    input.cuentas.push({
      cuentaId: cuenta.id,
      clienteNombre: name,
      excluidaOperacion: cuenta.excluidaOperacion,
      incobrable: cuenta.incobrableEn !== null,
      tieneCuenta: true,
      tieneProyectoReal,
      estadoCuenta: cuenta.estadoCuenta,
      creditoDias: cuenta.creditoDias,
      servicios: cuenta.servicios.map((s) => {
        const plan = s.planes[0] ?? null;
        const montoTotal = num(s.montoTotal);
        // Suma de la expansión del plan activo (alerta MONTOS_DESCUADRADOS).
        const sumaPlan =
          plan && montoTotal != null
            ? sumaPlanExpandido(
                { montoTotal, duracionMeses: s.duracionMeses },
                {
                  template: plan.template as "PAREJO" | "ENTRADA_Y_RESTO" | "SUSCRIPCION" | "PERSONALIZADO",
                  numCuotas: plan.numCuotas,
                  cuotas: plan.cuotas.map((q) => ({
                    orden: q.orden,
                    base: q.base as "PORCENTAJE" | "MONTO_FIJO",
                    valor: num(q.valor)!,
                    offsetMeses: q.offsetMeses,
                    descripcion: q.descripcion,
                  })),
                },
              )
            : null;
        return {
          servicioId: s.id,
          descripcion: s.descripcion,
          estado: s.estado,
          fechaInicioFacturacion: isoDay(s.fechaInicioFacturacion),
          anchorActualISO: isoDay(s.project?.timeline?.anchorStartDate ?? null),
          montoTotal,
          planTemplate: plan?.template ?? null,
          sumaPlan,
          modalidad: s.modalidad,
        };
      }),
      cobros: cuenta.cobros.map((c) => ({
        cobroId: c.id,
        servicioId: c.servicioId,
        estado: c.estado,
        origen: c.origen,
        fechaProgramadaISO: isoDay(c.fechaProgramada)!,
        monto: num(c.monto)!,
        moneda: c.moneda,
        fechaCobroISO: isoDay(c.fechaCobro),
        fechaEmisionISO: isoDay(c.fechaEmision),
        promesaPagoISO: isoDay(c.promesaPago),
        contraEntrega: c.contraEntrega,
        entregadoEnISO: isoDay(c.entregadoEn),
      })),
    });
  }
  return input;
}

// ── Proyección de ingresos ──────────────────────────────────────────────────────

/**
 * Las cuentas cuya plata pendiente se espera: dentro de la operación (no Colby) y no marcadas incobrables
 * (lib/cobranza/incobrable-server.ts). Lo comparten la cola, la proyección y la caja (lib/finanzas/caja/caja-server.ts):
 * si una cambia el universo y otra no, divergen.
 */
export const CUENTA_QUE_SE_COBRA = { excluidaOperacion: false, incobrableEn: null } satisfies Prisma.CuentaFinancieraWhereInput;

/**
 * Proyección "plata que viene": todos los cobros NO cobrados de cuentas dentro
 * de la operación → proyectarIngresos (vencidos en riesgo APARTE + buckets por
 * quincena/mes con CRC y USD separados). Decimal/Date se serializan ACÁ (regla
 * de oro del archivo) — el engine recibe tipos planos.
 */
export async function loadProyeccion(todayISO: string): Promise<ProyeccionIngresos> {
  const cobros = await prisma.cobro.findMany({
    where: { estado: { not: "COBRADO" }, cuenta: CUENTA_QUE_SE_COBRA },
    select: {
      id: true,
      cuentaId: true,
      estado: true,
      fechaProgramada: true,
      fechaEmision: true,
      monto: true,
      moneda: true,
      contraEntrega: true,
      entregadoEn: true,
      cuenta: { select: { creditoDias: true, client: { select: { name: true } } } },
    },
  });
  const input: CobroProyeccionInput[] = cobros.map((c) => ({
    cobroId: c.id,
    cuentaId: c.cuentaId,
    clienteNombre: c.cuenta.client.name,
    estado: c.estado,
    fechaProgramadaISO: isoDay(c.fechaProgramada)!,
    monto: num(c.monto)!,
    moneda: c.moneda,
    // Criterio único de vencido (2026-07-24): sin estos dos, la proyección volvía
    // a clasificar por fecha sola y contradecía a la cola de cobros.
    fechaEmisionISO: isoDay(c.fechaEmision),
    creditoDias: c.cuenta.creditoDias ?? DEFAULT_CREDITO_DIAS,
    contraEntrega: c.contraEntrega,
    entregadoEnISO: isoDay(c.entregadoEn),
  }));
  return proyectarIngresos(input, { todayISO });
}

// ── Cola de cobros (landing del módulo) ─────────────────────────────────────────

/** Una fila accionable de la cola: un cobro pendiente con su contexto plano.
 *  `id` (no `cobroId`) a propósito: satisface estructuralmente los props mínimos
 *  de los diálogos compartidos (RegistrarPago/Promesa/Borrador) igual que CobroDTO. */
export interface ColaCobroRow {
  id: string;
  servicioId: string;
  cuentaId: string;
  clientId: string;
  clienteNombre: string;
  servicioTipo: string;
  servicioDescripcion: string | null;
  numCuota: number | null;
  periodo: string;
  fechaProgramada: string; // ISO date
  diasAtraso: number; // diffDays(fechaProgramada, hoy) — positivo = ya pasó
  monto: number;
  moneda: string;
  estado: string; // PROGRAMADO | POR_COBRAR | SIN_DATO (COBRADO excluido)
  origen: string; // PLAN | CATCH_UP | MANUAL
  promesaPago: string | null;
  fechaEmision: string | null;
  /** El número de la factura, o por qué no hay (etapa 7). Sin ninguno de los dos, la fila ofrece «Agregar número». */
  numeroFactura: string | null;
  sinNumeroFacturaMotivo: string | null;
  /** Contra entrega: no se vence hasta que se confirma la entrega (`esperaLaEntrega`). */
  contraEntrega: boolean;
  entregadoEn: string | null;
  /** Resuelto (cuenta.creditoDias ?? DEFAULT_CREDITO_DIAS) — nunca null acá,
   *  para que el recálculo cliente-side del semáforo (ColaCobros.tsx) sea
   *  consistente con el servidor sin tener que importar el default. */
  creditoDias: number;
  /**
   * NACIONAL | INTERNACIONAL — de qué lado se factura la cuenta. Viaja en la fila
   * porque la plataforma de facturación depende de él (Odoo lo nacional, Mercury lo
   * internacional) y la cola es donde se decide qué se procesa en cada pasada; sin
   * esto hay que abrir cuenta por cuenta para saberlo.
   */
  tipoCuenta: string;
  /** El proyecto de la cuota está pausado: avisar antes de facturar (lib/cobranza/proyecto-pausado.ts, 2026-10-06). */
  proyectoPausado: ProyectoPausadoDTO | null;
}

/** Lo que hace falta de un proyecto para saber si está pausado y con quién hablar. */
const PROYECTO_PARA_PAUSA_SELECT = {
  id: true,
  name: true,
  status: true,
  hubspotStatus: true,
  healthStatusOverride: true,
  hubspotOwnerName: true,
} as const;

/**
 * Los proyectos de cada cliente que deciden el aviso de pausa de las cuotas sin proyecto: los pausados y los activos
 * (con uno en marcha, no se avisa: `proyectoPausadoDe`). Sin el contenedor «Información del cliente», que no es un
 * proyecto. Una sola consulta para toda la lista.
 */
export async function cargarPausadosPorCliente(clientIds: ReadonlyArray<string>): Promise<Map<string, ProyectoParaPausa[]>> {
  const ids = [...new Set(clientIds)];
  if (ids.length === 0) return new Map();
  const filas = await prisma.project.findMany({
    where: { AND: [{ clientId: { in: ids } }, NO_ES_CONTENEDOR_WHERE, { esPrueba: false }, { OR: [...PROYECTO_PAUSADO_WHERE.OR, { status: "active" }] }] },
    select: { ...PROYECTO_PARA_PAUSA_SELECT, clientId: true },
    orderBy: { name: "asc" },
  });
  const porCliente = new Map<string, ProyectoParaPausa[]>();
  for (const { clientId, ...p } of filas) {
    if (!clientId) continue;
    porCliente.set(clientId, [...(porCliente.get(clientId) ?? []), p]);
  }
  return porCliente;
}

/**
 * Todos los cobros PENDIENTES de cuentas dentro de la operación, planos y listos
 * para accionar (la cola agrupa/ordena client-side con las reglas del engine).
 * El `where` es ESPEJO de loadProyeccion — si cambia el universo de uno, cambia
 * el del otro o la cola y la proyección divergen.
 */
export async function loadColaCobros(todayISO: string): Promise<ColaCobroRow[]> {
  const cobros = await prisma.cobro.findMany({
    where: { estado: { not: "COBRADO" }, cuenta: CUENTA_QUE_SE_COBRA },
    select: {
      id: true,
      servicioId: true,
      cuentaId: true,
      numCuota: true,
      periodo: true,
      fechaProgramada: true,
      monto: true,
      moneda: true,
      estado: true,
      origen: true,
      promesaPago: true,
      fechaEmision: true,
      numeroFactura: true,
      sinNumeroFacturaMotivo: true,
      contraEntrega: true,
      entregadoEn: true,
      servicio: { select: { tipoServicio: true, descripcion: true, project: { select: PROYECTO_PARA_PAUSA_SELECT } } },
      cuenta: {
        select: { clientId: true, creditoDias: true, tipo: true, client: { select: { name: true } } },
      },
    },
    orderBy: { fechaProgramada: "asc" },
  });
  const pausados = await cargarPausadosPorCliente(cobros.filter((c) => !c.servicio.project).map((c) => c.cuenta.clientId));
  return cobros.map((c) => {
    const fecha = isoDay(c.fechaProgramada)!;
    return {
      id: c.id,
      servicioId: c.servicioId,
      cuentaId: c.cuentaId,
      clientId: c.cuenta.clientId,
      clienteNombre: c.cuenta.client.name,
      servicioTipo: c.servicio.tipoServicio,
      servicioDescripcion: c.servicio.descripcion,
      numCuota: c.numCuota,
      periodo: c.periodo,
      fechaProgramada: fecha,
      diasAtraso: diffDays(fecha, todayISO),
      monto: num(c.monto)!,
      moneda: c.moneda,
      estado: c.estado,
      origen: c.origen,
      promesaPago: isoDay(c.promesaPago),
      fechaEmision: isoDay(c.fechaEmision),
      numeroFactura: c.numeroFactura,
      sinNumeroFacturaMotivo: c.sinNumeroFacturaMotivo,
      contraEntrega: c.contraEntrega,
      entregadoEn: isoDay(c.entregadoEn),
      creditoDias: c.cuenta.creditoDias ?? DEFAULT_CREDITO_DIAS,
      tipoCuenta: c.cuenta.tipo,
      proyectoPausado: proyectoPausadoDe(c.servicio.project, pausados.get(c.cuenta.clientId) ?? []),
    };
  });
}

// ── Ingresos variables ──────────────────────────────────────────────────────────
// "Entradas de dinero que NO son el flujo constante de cobranza quincenal": un
// trabajo puntual fuera de plan, o una cuenta rescatada — el proyecto trabado que
// se destraba, la deuda vieja que finalmente entra.
//
// Es una VISTA DERIVADA de los cobros que ya existen, sin tabla propia: así el
// número no puede discrepar del de Cobranza, y registrar uno sigue siendo el
// mismo "Registrar pago" de siempre (cero caminos de escritura nuevos).

/**
 * Días de atraso a partir de los cuales un cobro que finalmente entró cuenta como
 * RESCATE y no como "pagó tarde". 60 días ≈ dos ciclos de cobro completos: a esa
 * altura la plata ya se había dado por difícil.
 */
export const RESCATE_UMBRAL_DIAS = 60;

export interface IngresoVariableRow {
  id: string;
  /** null = ingreso general, sin cliente (solo posible en los REGISTRADOS). */
  clientId: string | null;
  clienteNombre: string | null;
  concepto: string;
  fechaCobro: string; // ISO — cuándo entró la plata
  /** Solo los derivados de un cobro la tienen. */
  fechaProgramada: string | null;
  /** Días entre lo programado y lo cobrado. null en los registrados a mano. */
  diasAtraso: number | null;
  monto: number;
  moneda: string;
  /**
   * REGISTRADO = fila propia de IngresoVariable (se carga desde esta pantalla).
   * MANUAL / RESCATE = DERIVADOS de un Cobro ya existente (solo lectura acá).
   */
  tipo: "REGISTRADO" | "MANUAL" | "RESCATE";
  notas: string | null;
  /** Solo en REGISTRADO: quién lo cargó. */
  registradoPor: string | null;
  /**
   * Solo en REGISTRADO: qué clase de plata que no es venta (CATEGORIAS_INGRESO_NO_VENTA).
   * null = sin clasificar. En los derivados siempre null: vienen de un cobro, son venta.
   */
  categoria: string | null;
  /** Solo en REGISTRADO: el número del documento o del depósito (INV-26). */
  referenciaExterna: string | null;
}

export interface IngresosVariablesDTO {
  filas: IngresoVariableRow[];
  /**
   * true = la base todavía no tiene la categoría ni la referencia (falta
   * scripts/sql/2026-09-12-10-ingreso-no-venta.sql). La pantalla lo dice en vez de caerse.
   */
  esquemaAtrasado: boolean;
}

/** Lo que se lee de un `IngresoVariable` sin contar las columnas de la etapa 10. */
const SELECT_INGRESO_VARIABLE = {
  id: true,
  concepto: true,
  monto: true,
  moneda: true,
  fecha: true,
  notas: true,
  registradoPor: true,
  clientId: true,
  client: { select: { name: true } },
} satisfies Prisma.IngresoVariableSelect;

/**
 * Las filas de `IngresoVariable`, con su categoría y su referencia.
 *
 * ⚠ Si el código llega antes que scripts/sql/2026-09-12-10-ingreso-no-venta.sql, relee sin esas dos
 * columnas y lo marca: Ingresos variables y el reporte de equilibrio siguen andando y lo avisan.
 * Cualquier otro error sube.
 */
async function leerIngresosVariables(
  where: Prisma.IngresoVariableWhereInput,
): Promise<{
  filas: Array<Prisma.IngresoVariableGetPayload<{ select: typeof SELECT_INGRESO_VARIABLE }> & {
    categoria: string | null;
    referenciaExterna: string | null;
  }>;
  esquemaAtrasado: boolean;
}> {
  const orderBy: Prisma.IngresoVariableOrderByWithRelationInput[] = [{ fecha: "desc" }, { createdAt: "desc" }];
  try {
    const filas = await prisma.ingresoVariable.findMany({
      where,
      select: { ...SELECT_INGRESO_VARIABLE, categoria: true, referenciaExterna: true },
      orderBy,
    });
    return { filas, esquemaAtrasado: false };
  } catch (e) {
    if (!esquemaDesactualizado(e)) throw e;
    const filas = await prisma.ingresoVariable.findMany({ where, select: SELECT_INGRESO_VARIABLE, orderBy });
    return { filas: filas.map((f) => ({ ...f, categoria: null, referenciaExterna: null })), esquemaAtrasado: true };
  }
}

/**
 * TODO lo que entró fuera del ciclo quincenal, de DOS orígenes que no se solapan:
 *
 *  1. `IngresoVariable` (REGISTRADO) — filas propias, cargadas desde la pantalla.
 *     Es la única vía para un ingreso SIN servicio contratado detrás, o sin
 *     cliente. No pueden ser un `Cobro`: ese exige servicioId + cuentaId.
 *     ⚠ Desde la etapa 10 NO SON VENTA: el reporte de equilibrio las suma a la caja
 *     y a nada más.
 *  2. `Cobro` ya COBRADO que entró fuera de ritmo (solo lectura acá):
 *     - `origen = MANUAL`: pago fuera de plan sobre un servicio existente.
 *     - atraso > RESCATE_UMBRAL_DIAS: salió de un plan pero entró muchísimo después.
 *
 * ⚠ NO hay doble conteo por construcción: un `IngresoVariable` nunca es un `Cobro`
 * y viceversa. La regla para la persona (dicha en la UI): si la plata vino de una
 * venta o de un servicio contratado, se registra en Cobranza; acá va la que no es venta.
 */
export async function loadIngresosVariables(todayISO: string): Promise<IngresosVariablesDTO> {
  void todayISO; // la ventana la define fechaCobro de cada fila, no el día de hoy

  const { filas: registrados, esquemaAtrasado } = await leerIngresosVariables({});

  const cobros = await prisma.cobro.findMany({
    where: { estado: "COBRADO", fechaCobro: { not: null }, cuenta: { excluidaOperacion: false } },
    select: {
      id: true,
      origen: true,
      fechaCobro: true,
      fechaProgramada: true,
      monto: true,
      moneda: true,
      notas: true,
      servicio: { select: { tipoServicio: true, descripcion: true } },
      cuenta: { select: { clientId: true, client: { select: { name: true } } } },
    },
    orderBy: { fechaCobro: "desc" },
  });

  const filas: IngresoVariableRow[] = registrados.map((r) => ({
    id: r.id,
    clientId: r.clientId,
    clienteNombre: r.client?.name ?? null,
    concepto: r.concepto,
    fechaCobro: isoDay(r.fecha)!,
    fechaProgramada: null,
    diasAtraso: null,
    monto: num(r.monto)!,
    moneda: r.moneda,
    tipo: "REGISTRADO",
    notas: r.notas,
    registradoPor: r.registradoPor,
    categoria: r.categoria,
    referenciaExterna: r.referenciaExterna,
  }));

  for (const c of cobros) {
    const cobro = isoDay(c.fechaCobro)!;
    const programada = isoDay(c.fechaProgramada)!;
    const atraso = diffDays(programada, cobro);
    const esManual = c.origen === "MANUAL";
    const esRescate = atraso > RESCATE_UMBRAL_DIAS;
    if (!esManual && !esRescate) continue;
    filas.push({
      id: c.id,
      clientId: c.cuenta.clientId,
      clienteNombre: c.cuenta.client.name,
      concepto: c.servicio.descripcion ?? c.servicio.tipoServicio,
      fechaCobro: cobro,
      fechaProgramada: programada,
      diasAtraso: atraso,
      monto: num(c.monto)!,
      moneda: c.moneda,
      // Un cobro manual con mucho atraso cuenta como MANUAL: su origen es el
      // hecho más fuerte (nunca estuvo en el ciclo).
      tipo: esManual ? "MANUAL" : "RESCATE",
      notas: c.notas,
      registradoPor: null,
      categoria: null,
      referenciaExterna: null,
    });
  }

  // Orden único por fecha de entrada, mezclando ambos orígenes.
  filas.sort((a, b) => (a.fechaCobro < b.fechaCobro ? 1 : a.fechaCobro > b.fechaCobro ? -1 : 0));
  return { filas, esquemaAtrasado };
}

// ── Comisiones de PARTNER (ingreso — superficie ADMIN, gate cobranza.read) ──────
// NO lleva los guards de costos: es plata que ENTRA, igual que IngresoVariable.
// ⚠ Este loader JAMÁS devuelve comisiones de VENDEDOR. Un `loadComisiones()` que
// trajera las dos metería montos de remuneración en el payload RSC del ADMIN
// aunque la UI no los pintara.

export interface ComisionPartnerDTO {
  id: string;
  partner: string;
  /** El aliado configurado, si ya existe. null = pago sin aliado dado de alta. */
  partnerId: string | null;
  concepto: string | null;
  monto: number;
  moneda: string;
  fecha: string;
  clientId: string | null;
  clienteNombre: string | null;
  notas: string | null;
  registradoPor: string;
  createdAt: string;
  /**
   * ⚠ SIN ESTO LA PANTALLA ERA CIEGA. El estado existe en la tabla desde el 2026-08-17,
   * pero este DTO nunca lo empezó a llevar: el «Total acumulado» sumaba plata que entró
   * junto con plata que todavía se espera —incluida la proyección de noviembre— sin
   * decirlo, y no había forma de ofrecer un botón para confirmar un cobro porque la fila
   * ni siquiera sabía en qué estado estaba.
   */
  estado: string;
  /** Lo que el aliado reporta antes de la retención. null = no se sabe. */
  montoBruto: number | null;
  /** true = nadie confirmó este número; es una estimación, no una medición. */
  montoEsProyeccion: boolean;
  /** true = el monto lo arma la copia de HubSpot Partner (U25); una edición a mano lo apaga. */
  montoDesdePartner: boolean;
  /** Lo que decía el estimado antes de pasar a real. null = nunca pasó, o nadie lo cambió. */
  montoEstimado: number | null;
  /** La referencia de la factura del aliado, si alguien la registró. */
  facturaAliado: string | null;
  /** Quién dio el monto por real con la factura. null = sigue estimado, o lo confirmó el banco. */
  montoRealPor: string | null;
  /**
   * Lo que se llevó el procesador, DERIVADO del bruto y el neto. null = sin bruto
   * cargado, o sea que no se sabe — que no es lo mismo que cero.
   */
  retencion: { monto: number; pct: number } | null;
  /** Cuándo entró la plata. null mientras esté POR_COBRAR. */
  fechaCobro: string | null;
  /** Quién firmó que entró (INV20). null mientras nadie la haya confirmado. */
  confirmadoPor: string | null;
}

export interface PartnerComercialDTO {
  id: string;
  nombre: string;
  clave: string;
  frecuenciaMeses: number;
  frecuenciaLabel: string;
  activo: boolean;
  notas: string | null;
  cuantasComisiones: number;
}

/**
 * El historial de UN aliado, agrupado a SU cadencia (no mes a mes: estos pagos
 * llegan cada N meses y una grilla mensual sale llena de huecos).
 */
export interface HistorialPartnerDTO {
  partnerId: string | null;
  nombre: string;
  /** null = el aliado no está configurado todavía; se cae a mensual para agrupar. */
  frecuenciaMeses: number | null;
  frecuenciaLabel: string;
  periodos: TotalDeBucket[];
  /**
   * Dónde cae el próximo período según la cadencia, y CUÁNTO sugerir.
   *
   * El monto sale de la última comisión CONFIRMADA de ese aliado — un hecho, no un
   * promedio: la comisión sube con cuentas nuevas y baja con churn, y promediar suaviza
   * justo la señal que importa. `montoSugerido: null` = todavía no hay ninguna
   * confirmada, y entonces no se sugiere nada.
   */
  proximo: {
    clave: string;
    etiqueta: string;
    montoSugerido: number | null;
    moneda: string | null;
    /** La fecha de la comisión de la que sale la sugerencia, para poder discutirla. */
    segun: string | null;
  } | null;
}

export interface ComisionesPartnerDTO {
  comisiones: ComisionPartnerDTO[];
  /**
   * Lo que se ganó con cada aliado, PARTIDO en lo que entró y lo que se espera, y por
   * moneda separada. Antes era un total solo, que mezclaba las dos cosas.
   */
  porPartner: TotalPorPartner[];
  /** El corte general, también por moneda. CRC y USD nunca se suman. */
  totales: CorteDeMoneda[];
  /** Los aliados configurados, para el bloque de administración. */
  partners: PartnerComercialDTO[];
  /** El historial por aliado, a la cadencia de cada uno. */
  historial: HistorialPartnerDTO[];
}

export async function loadComisionesPartner(): Promise<ComisionesPartnerDTO> {
  const [filas, partnersRaw] = await Promise.all([
    prisma.comisionPartner.findMany({
      include: { client: { select: { name: true } } },
      orderBy: [{ fecha: "desc" }, { partner: "asc" }],
    }),
    prisma.partnerComercial.findMany({ orderBy: [{ nombre: "asc" }] }),
  ]);

  const comisiones: ComisionPartnerDTO[] = filas.map((c) => ({
    id: c.id,
    partner: c.partner,
    partnerId: c.partnerId,
    concepto: c.concepto,
    monto: num(c.monto)!,
    moneda: c.moneda,
    fecha: isoDay(c.fecha)!,
    clientId: c.clientId,
    clienteNombre: c.client?.name ?? null,
    notas: c.notas,
    registradoPor: c.registradoPor,
    createdAt: iso(c.createdAt)!,
    estado: c.estado,
    montoBruto: num(c.montoBruto),
    montoEsProyeccion: c.montoEsProyeccion,
    montoDesdePartner: c.montoDesdePartner,
    montoEstimado: num(c.montoEstimado),
    facturaAliado: c.facturaAliado,
    montoRealPor: c.montoRealPor,
    retencion: retencionDe(num(c.monto)!, num(c.montoBruto)),
    fechaCobro: isoDay(c.fechaCobro),
    confirmadoPor: c.confirmadoPor,
  }));

  // La agregación vive en lib/cobranza/comisiones-partner.ts, que es puro y SÍ tiene
  // pruebas: acá estaba escrita a mano, sin un solo caso, y por eso nadie notó que
  // sumaba lo cobrado junto con lo esperado.
  const porPartner = totalesPorPartner(comisiones);
  const totales = totalesPorMoneda(comisiones);

  const partners: PartnerComercialDTO[] = partnersRaw.map((p) => ({
    id: p.id,
    nombre: p.nombre,
    clave: p.clave,
    frecuenciaMeses: p.frecuenciaMeses,
    frecuenciaLabel: labelDeFrecuencia(p.frecuenciaMeses),
    activo: p.activo,
    notas: p.notas,
    cuantasComisiones: comisiones.filter((c) => c.partnerId === p.id).length,
  }));

  return { comisiones, porPartner, totales, partners, historial: armarHistorial(comisiones, partnersRaw) };
}

/**
 * El historial por aliado, cada uno a SU cadencia.
 *
 * ⚠ Agrupa por `partnerId` CUANDO EXISTE y cae a la clave normalizada solo si el
 * pago todavía no está ligado. Al revés —agrupando siempre por el string, como
 * estaba— renombrar un aliado le huerfanizaba TODO el historial: las filas
 * seguían con el nombre viejo, la config no matcheaba, la cadencia se perdía y
 * la pantalla ofrecía «configurar» con el nombre viejo, creando un duplicado.
 * Lo cazó la revisión adversarial de G3.
 *
 * Un aliado SIN configurar cae a cadencia mensual para poder agrupar algo, y el
 * DTO lo dice (`frecuenciaMeses: null`) en vez de aparentar que alguien la eligió.
 */
function armarHistorial(
  comisiones: ComisionPartnerDTO[],
  partners: Array<{ id: string; nombre: string; clave: string; frecuenciaMeses: number }>,
): HistorialPartnerDTO[] {
  const porClave = new Map(partners.map((p) => [p.clave, p]));
  const porId = new Map(partners.map((p) => [p.id, p]));

  // `pagos` es lo que agrupa por cadencia; `paraProyectar` lleva ADEMÁS el estado, que
  // la sugerencia necesita para no basarse en una proyección. Van por separado para no
  // meterle un campo a `PagoDeAliado`, que es el tipo compartido de partners.ts.
  const grupos = new Map<
    string,
    { nombre: string; pagos: PagoDeAliado[]; paraProyectar: ComisionParaProyectar[] }
  >();
  for (const c of comisiones) {
    // El vínculo duro manda; el nombre es el fallback de lo no ligado.
    const cfg = (c.partnerId ? porId.get(c.partnerId) : null) ?? porClave.get(normalizePartner(c.partner)) ?? null;
    const clave = cfg?.clave ?? normalizePartner(c.partner);
    let g = grupos.get(clave);
    if (!g) {
      g = { nombre: cfg?.nombre ?? c.partner, pagos: [], paraProyectar: [] };
      grupos.set(clave, g);
    }
    g.pagos.push({ fecha: c.fecha, monto: c.monto, moneda: c.moneda });
    g.paraProyectar.push({ fecha: c.fecha, monto: c.monto, moneda: c.moneda, estado: c.estado });
  }

  const out: HistorialPartnerDTO[] = [];
  for (const [clave, g] of grupos) {
    const cfg = porClave.get(clave) ?? null;
    const frecuencia = cfg?.frecuenciaMeses ?? null;
    const periodos = agruparPorCadencia(g.pagos, frecuencia ?? 1);
    // El próximo se calcula desde el bucket MÁS NUEVO con pago. Sin cadencia
    // configurada no se dice nada: adivinar el ritmo desde 1-2 pagos sería
    // exactamente la fabricación que este módulo evita.
    const ultimaFecha = g.pagos.map((p) => p.fecha).sort().at(-1);
    const sugerencia = sugerenciaParaLaProxima(g.paraProyectar);
    const proximo =
      frecuencia && ultimaFecha
        ? (() => {
            const sig = bucketSiguiente(bucketDeCadencia(ultimaFecha, frecuencia), frecuencia);
            return {
              clave: sig.clave,
              etiqueta: sig.etiqueta,
              montoSugerido: sugerencia?.monto ?? null,
              moneda: sugerencia?.moneda ?? null,
              segun: sugerencia?.desde ?? null,
            };
          })()
        : null;
    out.push({
      partnerId: cfg?.id ?? null,
      nombre: g.nombre,
      frecuenciaMeses: frecuencia,
      frecuenciaLabel: frecuencia ? labelDeFrecuencia(frecuencia) : "Sin frecuencia configurada",
      periodos,
      proximo,
    });
  }
  return out.sort((a, b) => a.nombre.localeCompare(b.nombre));
}

// ── Costos recurrentes + caja neta (fase 4 — SUPER_ADMIN-only) ──────────────────
// ⚠ PRIVACIDAD: estos DTOs llevan salarios estimados. Consumidos SOLO por routes
// con `guardCostosAccess` y por el branch condicional de app/cobranza/page.tsx
// (isCostosRole). JAMÁS importarlos desde un panel/endpoint visible para ADMIN.

export interface CostoRecurrenteDTO {
  id: string;
  categoria: string;
  nombre: string;
  monto: number; // all-in estimado canónico
  moneda: string;
  frecuencia: string;
  teamMemberId: string | null;
  teamMemberName: string | null; // join solo para mostrar
  montoBase: number | null;
  factorCargas: number | null;
  activo: boolean;
  finalizadoEl: string | null; // baja definitiva (≠ pausa); null = vigente
  notas: string | null;
  /** Presupuesto estimado (2026-11-13), en la moneda y la frecuencia del costo. null = sin presupuesto. */
  presupuesto: number | null;
  createdAt: string;
  updatedAt: string;
}

/**
 * Los costos recurrentes. `sinSalarios` (rediseño de Finanzas, 2026-10-03): solo herramientas y fijos de operación, para
 * las pantallas de quien registra. ⛔ El filtro va EN LA CONSULTA, no después: un salario no sale de la base para esas
 * pantallas ni por error.
 */
export async function loadCostos(opciones: { sinSalarios?: boolean } = {}): Promise<CostoRecurrenteDTO[]> {
  const filas = await prisma.costoRecurrente.findMany({
    where: opciones.sinSalarios ? { categoria: { in: [...CATEGORIAS_SIN_SALARIO] } } : undefined,
    include: { teamMember: { select: { name: true } } },
    orderBy: [{ categoria: "asc" }, { nombre: "asc" }],
  });
  return filas.map((c) => ({
    id: c.id,
    categoria: c.categoria,
    nombre: c.nombre,
    monto: num(c.monto)!,
    moneda: c.moneda,
    frecuencia: c.frecuencia,
    teamMemberId: c.teamMemberId,
    teamMemberName: c.teamMember?.name ?? null,
    montoBase: num(c.montoBase),
    factorCargas: num(c.factorCargas),
    activo: c.activo,
    finalizadoEl: isoDay(c.finalizadoEl),
    notas: c.notas,
    presupuesto: num(c.presupuesto),
    createdAt: iso(c.createdAt)!,
    updatedAt: iso(c.updatedAt)!,
  }));
}

// ── Gastos puntuales + movimientos de costos ────────────────────────────────────

export interface GastoPuntualDTO {
  id: string;
  nombre: string;
  monto: number;
  moneda: string;
  fecha: string; // YYYY-MM-DD
  tags: string[];
  notas: string | null;
  /** Quién lo anotó (2026-10-03). null = se anotó antes de que se guardara. */
  registradoPor: string | null;
  /** Las reglas de gasto (2026-11-13, lib/finanzas/reglas-de-gasto.ts). null = sin clasificar. */
  tipo: string | null;
  rubro: string | null;
  avisoPrevio: boolean;
  /** La factura (número o enlace), quién la anotó y cuándo. null = falta. */
  comprobante: string | null;
  comprobantePor: string | null;
  comprobanteEn: string | null;
  /** El fijo en que se volvió («se repite»). ⛔ Solo si ese fijo no es un salario: si no, null. */
  pasoAFijo: { id: string; nombre: string } | null;
  createdAt: string;
}

/** Los gastos puntuales; con `periodo` ("YYYY-MM"), solo los de ese mes (rediseño de Finanzas, 2026-10-03). */
export async function loadGastos(opciones: { periodo?: string; sinFacturaDesde?: string } = {}): Promise<GastoPuntualDTO[]> {
  const rango = opciones.periodo ? rangoDelMes(opciones.periodo) : null;
  const filas = await prisma.gastoPuntual.findMany({
    where: {
      ...(rango ? { fecha: { gte: rango.desde, lt: rango.hasta } } : {}),
      // Las facturas que faltan (2026-11-13): los gastos sin comprobante desde ese día (lib/finanzas/reglas-de-gasto.ts).
      ...(opciones.sinFacturaDesde ? { comprobante: null, fecha: { gte: new Date(`${opciones.sinFacturaDesde}T00:00:00Z`) } } : {}),
    },
    include: { pasoAFijo: { select: { id: true, nombre: true, categoria: true } } },
    orderBy: [{ fecha: "desc" }, { createdAt: "desc" }],
  });
  return filas.map((g) => ({
    id: g.id,
    nombre: g.nombre,
    monto: num(g.monto)!,
    moneda: g.moneda,
    fecha: isoDay(g.fecha)!,
    tags: g.tags,
    notas: g.notas,
    registradoPor: g.registradoPor,
    tipo: g.tipo,
    rubro: g.rubro,
    avisoPrevio: g.avisoPrevio,
    comprobante: g.comprobante,
    comprobantePor: g.comprobantePor,
    comprobanteEn: iso(g.comprobanteEn),
    pasoAFijo:
      g.pasoAFijo && (CATEGORIAS_SIN_SALARIO as readonly string[]).includes(g.pasoAFijo.categoria)
        ? { id: g.pasoAFijo.id, nombre: g.pasoAFijo.nombre }
        : null,
    createdAt: iso(g.createdAt)!,
  }));
}

/** El primer día del mes y el primero del siguiente, en UTC (las fechas de la base son días). */
function rangoDelMes(periodo: string): { desde: Date; hasta: Date } {
  const [y, m] = periodo.split("-").map(Number) as [number, number];
  return { desde: new Date(Date.UTC(y, m - 1, 1)), hasta: new Date(Date.UTC(m === 12 ? y + 1 : y, m === 12 ? 0 : m, 1)) };
}

export interface CostoMovimientoDTO {
  id: string;
  costoId: string | null; // null = el costo se borró (la historia sobrevive)
  tipo: string;
  nombre: string;
  categoria: string;
  moneda: string;
  frecuencia: string;
  monto: number;
  montoAnterior: number | null;
  fechaEfectiva: string; // YYYY-MM-DD
  usuarioEmail: string | null;
  notas: string | null;
  createdAt: string;
}

export async function loadMovimientosCostos(): Promise<CostoMovimientoDTO[]> {
  const filas = await prisma.costoMovimiento.findMany({
    orderBy: [{ fechaEfectiva: "desc" }, { createdAt: "desc" }],
  });
  return filas.map((m) => ({
    id: m.id,
    costoId: m.costoId,
    tipo: m.tipo,
    nombre: m.nombre,
    categoria: m.categoria,
    moneda: m.moneda,
    frecuencia: m.frecuencia,
    monto: num(m.monto)!,
    montoAnterior: num(m.montoAnterior),
    fechaEfectiva: isoDay(m.fechaEfectiva)!,
    usuarioEmail: m.usuarioEmail,
    notas: m.notas,
    createdAt: iso(m.createdAt)!,
  }));
}

export interface CajaNetaDTO extends CajaNeta {
  /** Burn mensual estimado de los costos activos — lo consumen ambos paneles. */
  totalMensualCostos: TotalesMoneda;
  /** Gastos puntuales FUTUROS que caen dentro del horizonte (ya incluidos en el
   *  lado sale de los buckets) — para el banner de honestidad del panel. */
  gastosPlanificados: { count: number; totales: TotalesMoneda };
}

/**
 * ÚNICO compositor de la caja neta: entra (loadProyeccion) + sale (costos activos
 * → proyectarCostos + gastos futuros → proyectarGastos) con LOS MISMOS opts por
 * construcción (defaults del engine) → keys de bucket idénticas para
 * computeCajaNeta. Los gastos PASADOS (fecha < hoy) NO viajan a la caja neta —
 * son solo registro/reporting en el tab.
 *
 * ⚠ `personalJunto` (segunda revisión del 2026-11-13): para quien entra con «Caja y pagos» y NO ve la planilla. Lo que
 * sale por quincena va separado en colones y dólares con los salarios adentro, y restándole lo que la caja muestra aparte
 * quedaba la planilla en dólares de la quincena (el salario de una persona, si cobra sola en dólares). Con la bandera,
 * los salarios de cada corte van juntos en una sola moneda (`costosConPersonalJunto`, lib/finanzas/caja/personal.ts),
 * como en «Dónde está la plata». La ruta y la página la prenden para quien no tiene la celda de planilla.
 */
export async function loadCajaNeta(todayISO: string, opciones: { personalJunto?: boolean } = {}): Promise<CajaNetaDTO> {
  const [entra, filasCostos, filasGastos, tc] = await Promise.all([
    loadProyeccion(todayISO),
    prisma.costoRecurrente.findMany({
      where: { activo: true },
      select: {
        id: true,
        nombre: true,
        categoria: true,
        monto: true,
        moneda: true,
        frecuencia: true,
        activo: true,
        finalizadoEl: true,
      },
    }),
    prisma.gastoPuntual.findMany({
      where: { fecha: { gte: dayUTC(todayISO) } }, // el pasado no entra al neto
      select: { id: true, nombre: true, monto: true, moneda: true, fecha: true },
    }),
    // El tipo de cambio de la caja (venta BCCR del último día): solo hace falta para juntar la planilla.
    opciones.personalJunto ? prisma.tipoCambioDia.findFirst({ orderBy: { fecha: "desc" }, select: { venta: true } }) : Promise.resolve(null),
  ]);
  const costos: CostoProyeccionInput[] = filasCostos.map((c) => ({
    costoId: c.id,
    nombre: c.nombre,
    categoria: c.categoria,
    monto: num(c.monto)!,
    moneda: c.moneda,
    frecuencia: c.frecuencia,
    activo: c.activo,
    finalizadoEl: isoDay(c.finalizadoEl),
  }));
  const gastos: GastoProyeccionInput[] = filasGastos.map((g) => ({
    gastoId: g.id,
    nombre: g.nombre,
    monto: num(g.monto)!,
    moneda: g.moneda,
    fechaISO: isoDay(g.fecha)!,
  }));
  const sale = opciones.personalJunto
    ? costosConPersonalJunto(
        proyectarCostos(costos.filter((c) => c.categoria !== "SALARIO"), { todayISO }),
        proyectarCostos(costos.filter((c) => c.categoria === "SALARIO"), { todayISO }),
        tc ? num(tc.venta) : null,
      )
    : proyectarCostos(costos, { todayISO });
  const saleGastos = proyectarGastos(gastos, { todayISO });
  const bucketizados = saleGastos.buckets.reduce((n, b) => n + b.gastos.length, 0);
  return {
    ...computeCajaNeta(entra, sale, saleGastos),
    totalMensualCostos: sale.totalMensual,
    gastosPlanificados: { count: bucketizados, totales: saleGastos.totalFuturo },
  };
}

// ── Tarjetas de crédito (SUPER_ADMIN-only) ──────────────────────────────────────
// ⚠ PRIVACIDAD: el DTO trae los costos asignados a cada tarjeta, y un costo
// asignado puede ser un SALARIO (con su nombre y su monto). Se consume SOLO
// desde la ruta con `guardCostosAccess` y desde la página con `isCostosRole`.

/** Un costo asignado a la tarjeta, en la forma mínima que pinta el panel. */
export interface TarjetaCostoDTO {
  id: string;
  nombre: string;
  categoria: string;
  monto: number;
  moneda: string;
  frecuencia: string;
  activo: boolean;
  finalizadoEl: string | null;
  /** Ya mensualizado (un ANUAL va /12) — lo que suma para el cargo del mes. */
  montoMensual: number;
}

export interface TarjetaDTO {
  id: string;
  alias: string;
  emisor: string | null;
  /** SOLO los últimos 4. El número completo no existe en esta base. */
  ultimos4: string | null;
  moneda: string;
  limite: number | null;
  titularTeamMemberId: string | null;
  titularNombre: string | null;
  diaCorte: number | null;
  diaPago: number | null;
  saldoUsado: number | null;
  saldoAlDia: string | null;
  saldoPorEmail: string | null;
  activa: boolean;
  notas: string | null;

  // ── Derivados. UNA sola definición, en lib/cobranza/tarjetas.ts ──
  /** Suma mensualizada de los costos asignados EN LA MONEDA DE LA TARJETA. */
  cargadoMensual: number;
  /** Cuántos costos quedaron afuera de esa suma por estar en otra moneda. */
  cargadoEnOtraMoneda: number;
  /** límite − saldo. null = falta un dato; jamás se aproxima con los cargos. */
  disponible: number | null;
  usoPorcentaje: number | null;
  noCabeElProximoMes: boolean;
  faltaDato: "limite" | "saldo" | "ambos" | null;
  /**
   * Cuándo corta, cuándo vence el pago y cuántos días faltan. null = falta
   * `diaCorte` o `diaPago`, y la pantalla lo DICE — jamás se asume un día.
   * La fecha de pago va rotulada como ESTIMACIÓN (ver `CicloTarjeta.estimado`).
   */
  ciclo: CicloTarjeta | null;

  costos: TarjetaCostoDTO[];
  /**
   * Cuántos cortes (estados de cuenta transcritos) tiene: se borran con ella, y la confirmación de «Eliminar» lo dice
   * (2026-10-05). `null` = no se contó: solo se cuenta para quien supervisa, que es quien puede eliminarla.
   */
  cortes: number | null;
  createdAt: string;
  updatedAt: string;
}

/** `hoyISO` entra por parámetro (fecha de Costa Rica, la resuelve el llamador):
 *  el motor de tarjetas no puede leer el reloj — ver lib/cobranza/tarjetas.ts. */
/**
 * Las tarjetas. `sinSalarios` (rediseño de Finanzas, 2026-10-03): cada tarjeta trae solo sus costos que no son salarios,
 * para las pantallas de quien registra. El filtro va en la consulta.
 * `conCortes` (2026-10-05): cuenta sus cortes, para la confirmación de «Eliminar». Solo el número, nunca un monto.
 */
export async function loadTarjetas(hoyISO: string, opciones: { sinSalarios?: boolean; conCortes?: boolean } = {}): Promise<TarjetaDTO[]> {
  // Solo cuántos cortes hay por tarjeta (`groupBy`): ni un monto ni una fecha de un corte sale de acá.
  const cortesDe = opciones.conCortes
    ? new Map(
        (await prisma.corteTarjeta.groupBy({ by: ["tarjetaId"], _count: { _all: true } })).map((g) => [g.tarjetaId, g._count._all]),
      )
    : null;
  const filas = await prisma.tarjetaCredito.findMany({
    include: {
      titular: { select: { name: true } },
      costos: {
        where: opciones.sinSalarios ? { costo: { categoria: { in: [...CATEGORIAS_SIN_SALARIO] } } } : undefined,
        include: {
          costo: {
            select: {
              id: true,
              nombre: true,
              categoria: true,
              monto: true,
              moneda: true,
              frecuencia: true,
              activo: true,
              finalizadoEl: true,
            },
          },
        },
      },
    },
    orderBy: [{ activa: "desc" }, { alias: "asc" }],
  });

  return filas.map((t) => {
    const moneda = t.moneda as MonedaTarjeta;
    const costos: TarjetaCostoDTO[] = t.costos.map((p) => ({
      id: p.costo.id,
      nombre: p.costo.nombre,
      categoria: p.costo.categoria,
      monto: num(p.costo.monto)!,
      moneda: p.costo.moneda,
      frecuencia: p.costo.frecuencia,
      activo: p.costo.activo,
      finalizadoEl: isoDay(p.costo.finalizadoEl),
      montoMensual: mensualizado(num(p.costo.monto)!, p.costo.frecuencia),
    }));

    const cargado = cargadoMensualDe(costos, moneda);
    const limite = num(t.limite);
    const saldoUsado = num(t.saldoUsado);
    const calc = calcularTarjeta({ limite, saldoUsado, cargadoMensual: cargado.total });

    return {
      id: t.id,
      alias: t.alias,
      emisor: t.emisor,
      ultimos4: t.ultimos4,
      moneda: t.moneda,
      limite,
      titularTeamMemberId: t.titularTeamMemberId,
      titularNombre: t.titular?.name ?? null,
      diaCorte: t.diaCorte,
      diaPago: t.diaPago,
      saldoUsado,
      saldoAlDia: isoDay(t.saldoAlDia),
      saldoPorEmail: t.saldoPorEmail,
      activa: t.activa,
      notas: t.notas,
      cargadoMensual: cargado.total,
      cargadoEnOtraMoneda: cargado.enOtraMoneda,
      disponible: calc.disponible,
      usoPorcentaje: calc.usoPorcentaje,
      noCabeElProximoMes: calc.noCabeElProximoMes,
      faltaDato: calc.faltaDato,
      ciclo: cicloDeTarjeta(hoyISO, t.diaCorte, t.diaPago),
      costos,
      cortes: cortesDe ? (cortesDe.get(t.id) ?? 0) : null,
      createdAt: iso(t.createdAt)!,
      updatedAt: iso(t.updatedAt)!,
    };
  });
}

// ── Libro de planilla (SUPER_ADMIN-only) ────────────────────────────────────────
// ⚠ PRIVACIDAD: esto es lo que se le PAGÓ a cada persona. Pesa lo mismo que un
// salario de CostoRecurrente — se consume SOLO desde la ruta con
// `guardCostosAccess` y desde la página con `isCostosRole`.

/** Una comisión liquidada JUNTO a esta quincena (la escribe F3 al liquidar). */
export interface PagoComisionDTO {
  id: string;
  monto: number;
  moneda: string;
  base: number;
  porcentaje: number;
  /** Snapshot por cobro: de qué cliente y de qué cobro salió cada colón. */
  detalle: unknown;
}

export interface PagoPlanillaDTO {
  id: string;
  sujetoTeamMemberId: string | null;
  /** Snapshot: la fila se lee sola aunque la persona se dé de baja. */
  sujetoNombre: string;
  periodo: string;
  quincena: number;
  fechaProgramada: string;
  /** Congelado al crear la fila. NO se deriva del costo (ver el modelo). */
  monto: number;
  moneda: string;
  estado: string;
  fechaPago: string | null;
  confirmadoPor: string | null;
  confirmadoEn: string | null;
  notas: string | null;
  comisiones: PagoComisionDTO[];
  /** base + comisiones: lo que efectivamente recibió esa quincena. */
  totalConComisiones: number;
  createdAt: string;
}

export interface LibroPlanillaDTO {
  pagos: PagoPlanillaDTO[];
  /** "N de M quincenas registradas" — se declara, no se rellena. */
  cobertura: { registradas: number; posibles: number; texto: string };
  /** Los períodos que abarca el libro hoy, del más viejo al más nuevo. */
  periodos: string[];
  /**
   * Las quincenas que faltan generar hasta la de hoy: sin ninguna fila o a medias (lib/cobranza/planilla-server.ts). Las
   * calcula el servidor con el catálogo de salarios: es la misma lista que completa «Completar las que faltan».
   */
  porGenerar: Array<{ periodo: string; quincena: 1 | 2 }>;
}

/**
 * El libro completo. Sin paginar a propósito: son ~17 personas × 24 quincenas al
 * año, y agrupar por mes en el cliente es más simple que un cursor que después
 * hay que mantener sincronizado con la vista agrupada.
 */
/** El calendario anual de UNA persona, ya resuelto. */
export interface CalendarioPersonaDTO extends CalendarioDePersona {
  teamMemberId: string;
  nombre: string;
  /** El salario mensual vigente HOY. null = ya no está activa. */
  salarioActual: number | null;
  moneda: string;
}

/**
 * El año de planilla, persona por persona: lo que se pagó y lo que falta pagar.
 *
 * ── DE DÓNDE SALE CADA MITAD ────────────────────────────────────────────────────
 *  · El PASADO, del libro (`PagoPlanilla`). Cada fila tiene su monto congelado desde
 *    que se creó, así que un aumento no reescribe lo que ya se pagó.
 *  · El FUTURO, de los movimientos del catálogo (`CostoMovimiento`), que llevan la
 *    fecha EFECTIVA de cada cambio. No se escribe nada: la proyección se recalcula.
 *
 * ⚠ Los movimientos se atan a la persona por `costoId → CostoRecurrente.teamMemberId`,
 * NO por el nombre. El nombre del costo cambia cuando cambia el puesto —"Alexander
 * Vanegas · Desarrollo" pasó a "· CSL" el mismo mes— y emparejar por ahí partiría el
 * historial de esa persona en dos.
 */
export async function loadCalendarioPlanilla(
  anio: number,
  hoyISO: string,
): Promise<CalendarioPersonaDTO[]> {
  const desde = `${anio}-01`;
  const hasta = `${anio}-12`;

  const [pagos, salarios] = await Promise.all([
    prisma.pagoPlanilla.findMany({
      where: { periodo: { gte: desde, lte: hasta }, sujetoTeamMemberId: { not: null } },
      orderBy: [{ periodo: "asc" }, { quincena: "asc" }],
      select: {
        id: true,
        sujetoTeamMemberId: true, sujetoNombre: true, periodo: true, quincena: true,
        fechaProgramada: true, monto: true, moneda: true, estado: true, fechaPago: true,
      },
    }),
    // Los costos de SALARIO con su bitácora. Se traen TODOS —también los dados de
    // baja— porque una persona que se fue en agosto tiene medio año de calendario.
    prisma.costoRecurrente.findMany({
      where: { categoria: "SALARIO", teamMemberId: { not: null } },
      select: {
        teamMemberId: true, nombre: true, monto: true, moneda: true,
        activo: true, finalizadoEl: true,
        teamMember: { select: { name: true } },
        movimientos: {
          select: { tipo: true, fechaEfectiva: true, monto: true, montoAnterior: true, moneda: true },
        },
      },
    }),
  ]);

  const movsPorPersona = new Map<string, MovimientoDeSalario[]>();
  const metaPorPersona = new Map<string, { nombre: string; monto: number; moneda: string; vigente: boolean }>();
  for (const sal of salarios) {
    const id = sal.teamMemberId!;
    const previos = movsPorPersona.get(id) ?? [];
    movsPorPersona.set(id, [
      ...previos,
      ...sal.movimientos.map((m) => ({
        tipo: m.tipo,
        fechaEfectiva: isoDay(m.fechaEfectiva)!,
        monto: num(m.monto)!,
        montoAnterior: num(m.montoAnterior),
        moneda: m.moneda as string,
      })),
    ]);
    const vigente = sal.activo && sal.finalizadoEl === null;
    const yaTenia = metaPorPersona.get(id);
    // Si alguien tiene dos costos de salario (uno viejo dado de baja y el nuevo), manda
    // el vigente para el titular; los movimientos de los dos se juntan igual.
    if (!yaTenia || vigente) {
      metaPorPersona.set(id, {
        nombre: sal.teamMember?.name ?? sal.nombre,
        monto: num(sal.monto)!,
        moneda: sal.moneda as string,
        vigente,
      });
    }
  }

  const pagosPorPersona = new Map<string, PagoRegistrado[]>();
  const nombrePorPersona = new Map<string, string>();
  for (const p of pagos) {
    const id = p.sujetoTeamMemberId!;
    nombrePorPersona.set(id, p.sujetoNombre);
    const previos = pagosPorPersona.get(id) ?? [];
    previos.push({
      id: p.id,
      periodo: p.periodo,
      quincena: p.quincena,
      fechaProgramada: isoDay(p.fechaProgramada)!,
      monto: num(p.monto)!,
      moneda: p.moneda as string,
      estado: p.estado,
      fechaPago: isoDay(p.fechaPago),
    });
    pagosPorPersona.set(id, previos);
  }

  // La unión: quien tiene pagos del año, y quien tiene salario aunque todavía no se le
  // haya generado ninguna quincena (una persona que entró este mes).
  const ids = new Set([...pagosPorPersona.keys(), ...metaPorPersona.keys()]);

  const out: CalendarioPersonaDTO[] = [...ids].map((id) => {
    const meta = metaPorPersona.get(id);
    const cal = calendarioDePersona(
      pagosPorPersona.get(id) ?? [],
      movsPorPersona.get(id) ?? [],
      anio,
      hoyISO,
    );
    return {
      ...cal,
      teamMemberId: id,
      nombre: meta?.nombre ?? nombrePorPersona.get(id) ?? "(sin nombre)",
      salarioActual: meta?.vigente ? meta.monto : null,
      moneda: meta?.moneda ?? cal.quincenas.find((q) => q.monto !== null)?.moneda ?? "USD",
    };
  });

  // Los activos primero, después los que se fueron; dentro de cada grupo, por nombre.
  return out.sort(
    (a, b) =>
      Number(b.salarioActual !== null) - Number(a.salarioActual !== null) ||
      a.nombre.localeCompare(b.nombre),
  );
}

export async function loadLibroPlanilla(hoyISO: string = crDateParts(new Date()).dateKey): Promise<LibroPlanillaDTO> {
  const porGenerar = quincenasQueFaltanGenerar(hoyISO);
  const filas = await prisma.pagoPlanilla.findMany({
    include: {
      comisiones: {
        select: { id: true, monto: true, moneda: true, base: true, porcentaje: true, detalle: true },
      },
    },
    orderBy: [{ periodo: "desc" }, { quincena: "asc" }, { sujetoNombre: "asc" }],
  });

  const pagos: PagoPlanillaDTO[] = filas.map((p) => {
    const comisiones: PagoComisionDTO[] = p.comisiones.map((c) => ({
      id: c.id,
      monto: num(c.monto)!,
      moneda: c.moneda,
      base: num(c.base)!,
      porcentaje: num(c.porcentaje)!,
      detalle: c.detalle,
    }));
    const monto = num(p.monto)!;
    // Solo suman las comisiones de la MISMA moneda que el pago: CRC y USD no se
    // mezclan ni acá ni en ningún lado (regla transversal del módulo).
    const extra = comisiones
      .filter((c) => c.moneda === p.moneda)
      .reduce((a, c) => a + c.monto, 0);
    return {
      id: p.id,
      sujetoTeamMemberId: p.sujetoTeamMemberId,
      sujetoNombre: p.sujetoNombre,
      periodo: p.periodo,
      quincena: p.quincena,
      fechaProgramada: isoDay(p.fechaProgramada)!,
      monto,
      moneda: p.moneda,
      estado: p.estado,
      fechaPago: isoDay(p.fechaPago),
      confirmadoPor: p.confirmadoPor,
      confirmadoEn: iso(p.confirmadoEn),
      notas: p.notas,
      comisiones,
      totalConComisiones: Math.round((monto + extra) * 100) / 100,
      createdAt: iso(p.createdAt)!,
    };
  });

  const periodos = [...new Set(pagos.map((p) => p.periodo))].sort();
  // ⚠ El numerador son QUINCENAS DISTINTAS, no filas (una fila es persona ×
  // quincena). El porqué y el bug que esto cierra están en `quincenasDistintas`.
  return {
    pagos,
    cobertura: coberturaDe(quincenasDistintas(pagos), periodos),
    periodos,
    porGenerar: await porGenerar,
  };
}

/**
 * El aguinaldo de cada persona para `anio`, DERIVADO del libro. No hay tabla de
 * aguinaldos: es una vista, y se recalcula sola cuando el libro cambia.
 *
 * ⚠ PRIVACIDAD: son remuneraciones. Misma superficie SUPER_ADMIN que el libro.
 */
export async function loadAguinaldo(anio: number, hoyISO: string): Promise<AguinaldoResultado> {
  const periodos = periodosDeAguinaldo(anio);
  const [filas, salarios] = await Promise.all([
    prisma.pagoPlanilla.findMany({
      where: { estado: "PAGADO", periodo: { in: periodos } },
      include: { comisiones: { select: { monto: true, moneda: true } } },
    }),
    // ⚠ Solo para DECIR quién no aparece. Hoy una persona con salario activo y
    // sin ninguna quincena en el libro simplemente no se pinta — no sale en cero
    // ni con aviso: desaparece, y el total se lee como si estuviera completo.
    // El monto del costo NO se usa para estimarle un aguinaldo: sin libro no hay
    // nada observado que dividir, y ponerle un número sería fabricarlo.
    prisma.costoRecurrente.findMany({
      where: { categoria: "SALARIO" },
      select: { teamMemberId: true, nombre: true, moneda: true, activo: true, finalizadoEl: true },
    }),
  ]);
  const salariosActivos = salarios.filter((s) => s.activo && !s.finalizadoEl);

  return calcularAguinaldo(
    filas.map((p) => ({
      sujetoTeamMemberId: p.sujetoTeamMemberId,
      sujetoNombre: p.sujetoNombre,
      periodo: p.periodo,
      fechaProgramada: isoDay(p.fechaProgramada)!,
      estado: p.estado,
      monto: num(p.monto)!,
      moneda: p.moneda,
      // Solo las comisiones de la MISMA moneda que la quincena: convertirlas
      // exigiría un tipo de cambio que este sistema no tiene.
      comisiones: p.comisiones
        .filter((c) => c.moneda === p.moneda)
        .reduce((a, c) => a + num(c.monto)!, 0),
    })),
    anio,
    hoyISO,
    salariosActivos.map((s) => ({
      teamMemberId: s.teamMemberId,
      nombre: s.nombre,
      moneda: s.moneda,
    })),
    // Todos, con su baja: para sacar a quien salió del equipo dentro del período (F-20).
    salarios.map((s) => ({ teamMemberId: s.teamMemberId, nombre: s.nombre, finalizadoEl: isoDay(s.finalizadoEl) })),
  );
}

// ── Comisiones de VENDEDOR (remuneración — SUPER_ADMIN-only) ────────────────────
// ⚠ PRIVACIDAD: lo que se le paga a una persona por vender. MISMA superficie que
// los salarios: solo `guardCostosAccess`. Es el otro lado de la línea que separa
// esto de `loadComisionesPartner` — el ingreso lo ve ADMIN, la remuneración no.

export interface ReglaComisionDTO {
  id: string;
  teamMemberId: string;
  vendedorNombre: string;
  clientId: string | null;
  clienteNombre: string | null;
  /** El eje MÁS específico: esta regla es de ESE deal. null = no lo es. */
  servicioId: string | null;
  servicioNombre: string | null;
  porcentaje: number;
  vigenteDesde: string;
  vigenteHasta: string | null;
  notas: string | null;
}

export interface ComisionLiquidadaDTO {
  id: string;
  teamMemberId: string | null;
  vendedorNombre: string;
  periodo: string;
  base: number;
  porcentaje: number;
  monto: number;
  moneda: string;
  cobroIds: string[];
  pagoPlanillaId: string | null;
  liquidadoPor: string;
  liquidadoEn: string;
  notas: string | null;
}

/**
 * Una comisión devengada más la quincena en la que la POLÍTICA dice que se paga.
 *
 * La sugerencia se resuelve acá y no en el panel para que la pantalla, el body
 * que manda y lo que se persiste sean el MISMO valor: si el panel la calculara
 * por su cuenta, la comisión terminaría enganchada a la quincena que dijo el
 * navegador. `quincenaSugerida` es null cuando esa quincena todavía no existe en
 * el libro, y entonces `motivoSinQuincena` lo DICE en vez de callarlo.
 */
export interface DevengadaConQuincena extends ComisionDevengada {
  quincenaSugerida: {
    id: string;
    periodo: string;
    quincena: number;
    fechaProgramada: string;
    estado: string;
  } | null;
  motivoSinQuincena: string | null;
}

export interface ComisionesVendedorDTO {
  reglas: ReglaComisionDTO[];
  /** Lo DEVENGADO: derivado de los cobros COBRADO, se recalcula solo. */
  devengadas: DevengadaConQuincena[];
  /** Lo LIQUIDADO: filas congeladas, con su snapshot. */
  liquidadas: ComisionLiquidadaDTO[];
  /** Totales de lo devengado por moneda. CRC y USD nunca se suman. */
  totalesDevengado: Record<string, number>;
  /** Qué política resolvió las sugerencias, para poder decirlo en pantalla. */
  politicaPago: { clave: string; label: string };
  /**
   * Las ventas COBRADAS que no están produciendo comisión, con su motivo.
   * ⚠ Obligatorio en pantalla, no decorativo: con la atribución vacía el
   * devengado da cero, y un cero mudo se lee como «no se le debe nada a nadie»
   * cuando la verdad es «falta decir quién vendió».
   */
  sinComisionar: VentaSinComisionar[];
}

/**
 * Trae las reglas, devenga sobre los cobros COBRADO y lista lo ya liquidado.
 *
 * El universo de cobros es TODO lo COBRADO con `fechaCobro`: sin ese dato no se
 * sabe en qué período cae ni qué regla estaba vigente, así que un cobro sin
 * fecha de pago simplemente no devenga (no se aproxima con la programada).
 */
export async function loadComisionesVendedor(): Promise<ComisionesVendedorDTO> {
  const [reglasRaw, liquidadasRaw] = await Promise.all([
    prisma.reglaComisionVendedor.findMany({
      include: {
        vendedor: { select: { name: true } },
        client: { select: { name: true } },
        servicio: { select: { tipoServicio: true, descripcion: true } },
      },
      orderBy: [{ vigenteDesde: "desc" }],
    }),
    prisma.comisionVendedor.findMany({ orderBy: [{ periodo: "desc" }, { liquidadoEn: "desc" }] }),
  ]);

  const reglas: ReglaComisionDTO[] = reglasRaw.map((r) => ({
    id: r.id,
    teamMemberId: r.teamMemberId,
    vendedorNombre: r.vendedor.name,
    clientId: r.clientId,
    servicioId: r.servicioId,
    servicioNombre: r.servicio ? (r.servicio.descripcion?.trim() || r.servicio.tipoServicio) : null,
    clienteNombre: r.client?.name ?? null,
    porcentaje: num(r.porcentaje)!,
    vigenteDesde: isoDay(r.vigenteDesde)!,
    vigenteHasta: isoDay(r.vigenteHasta),
    notas: r.notas,
  }));

  const liquidadas: ComisionLiquidadaDTO[] = liquidadasRaw.map((c) => ({
    id: c.id,
    teamMemberId: c.teamMemberId,
    vendedorNombre: c.vendedorNombre,
    periodo: c.periodo,
    base: num(c.base)!,
    porcentaje: num(c.porcentaje)!,
    monto: num(c.monto)!,
    moneda: c.moneda,
    cobroIds: c.cobroIds,
    pagoPlanillaId: c.pagoPlanillaId,
    liquidadoPor: c.liquidadoPor,
    liquidadoEn: iso(c.liquidadoEn)!,
    notas: c.notas,
  }));

  const politicaPago = {
    clave: POLITICA_PAGO_COMISION,
    label: POLITICA_PAGO_COMISION_LABEL[POLITICA_PAGO_COMISION],
  };

  // ⚠ Sin reglas ya NO se corta acá. Antes se devolvía vacío y listo; con la
  // atribución por venta, «hay cobros y no hay nada configurado» es EL estado
  // inicial, y ese cero mudo es justo lo que hay que explicar. Se traen igual los
  // cobros para poder decir cuántas ventas quedan sin atribuir y por cuánta plata.
  const { devengadas: crudas, sinComisionar } = await devengarDesdeCobros(reglas, liquidadas);
  const devengadas = await conQuincenaSugerida(crudas);

  const totalesDevengado: Record<string, number> = {};
  for (const d of devengadas) {
    totalesDevengado[d.moneda] = Math.round(((totalesDevengado[d.moneda] ?? 0) + d.monto) * 100) / 100;
  }

  return { reglas, devengadas, liquidadas, totalesDevengado, politicaPago, sinComisionar };
}

/**
 * Cuelga de cada devengada la quincena en la que la política dice que se paga.
 *
 * Una sola query para todas: se resuelven los pares (período, quincena) que la
 * política pide y se buscan juntos. La moneda tiene que coincidir — pagarle a
 * alguien una comisión en USD junto a una quincena en colones sería convertir,
 * y este módulo no convierte.
 */
async function conQuincenaSugerida(
  devengadas: ComisionDevengada[],
): Promise<DevengadaConQuincena[]> {
  if (devengadas.length === 0) return [];

  // El objetivo YA lo decidió `devengarComisiones`: el grupo ES el pago (persona
  // × quincena × moneda), así que acá no se vuelve a aplicar la política — si se
  // aplicara dos veces, un cambio de política dejaría al grupo y a su quincena
  // apuntando a meses distintos.
  const objetivos = devengadas.map((d) => ({
    d,
    objetivo: { periodo: d.periodo, quincena: d.quincena },
  }));

  const candidatas = await prisma.pagoPlanilla.findMany({
    where: {
      OR: objetivos.map(({ d, objetivo }) => ({
        sujetoTeamMemberId: d.teamMemberId,
        periodo: objetivo.periodo,
        quincena: objetivo.quincena,
      })),
    },
    select: {
      id: true,
      sujetoTeamMemberId: true,
      periodo: true,
      quincena: true,
      fechaProgramada: true,
      moneda: true,
      estado: true,
    },
  });

  const porClave = new Map(
    candidatas.map((q) => [`${q.sujetoTeamMemberId}::${q.periodo}::${q.quincena}`, q]),
  );

  return objetivos.map(({ d, objetivo }) => {
    const fila = porClave.get(`${d.teamMemberId}::${objetivo.periodo}::${objetivo.quincena}`);
    if (!fila) {
      return {
        ...d,
        quincenaSugerida: null,
        motivoSinQuincena: `La quincena de ${objetivo.periodo} (Q${objetivo.quincena}) todavía no está generada en el historial de planilla.`,
      };
    }
    if (fila.moneda !== d.moneda) {
      return {
        ...d,
        quincenaSugerida: null,
        motivoSinQuincena: `Esa quincena está en ${fila.moneda} y la comisión en ${d.moneda}. Nexus no convierte monedas.`,
      };
    }
    // ⚠ Una quincena PAGADA es plata que ya salió: colgarle una comisión después
    // haría que el historial de planilla afirme que ese monto salió con ese pago
    // y que el aguinaldo lo cuente. Ni se sugiere (y la mutación además lo frena).
    if (fila.estado === "PAGADO") {
      return {
        ...d,
        quincenaSugerida: null,
        motivoSinQuincena: `La quincena de ${objetivo.periodo} (Q${objetivo.quincena}) ya se pagó: no se le puede colgar una comisión después.`,
      };
    }
    return {
      ...d,
      quincenaSugerida: {
        id: fila.id,
        periodo: fila.periodo,
        quincena: fila.quincena,
        fechaProgramada: isoDay(fila.fechaProgramada)!,
        estado: fila.estado,
      },
      motivoSinQuincena: null,
    };
  });
}

/** Los cobros COBRADO cruzados con las reglas, menos lo ya liquidado. */
async function devengarDesdeCobros(
  reglas: ReglaComision[],
  liquidadas: ComisionLiquidadaDTO[],
): Promise<DevengoResultado> {
  const cobros = await prisma.cobro.findMany({
    where: { estado: "COBRADO", fechaCobro: { not: null } },
    select: {
      id: true,
      fechaCobro: true,
      monto: true,
      moneda: true,
      cuenta: { select: { clientId: true, client: { select: { name: true } } } },
      // ⚠ El puente al DEAL ya existía y estaba desperdiciado: `servicioId` es FK
      // OBLIGATORIA de Cobro, o sea que cada peso que entra YA sabe de qué venta
      // viene. Lo único que faltaba era saber quién ganó esa venta.
      servicioId: true,
      servicio: {
        select: {
          tipoServicio: true,
          descripcion: true,
          atribucion: {
            select: {
              comisiona: true,
              teamMemberId: true,
              vendedor: { select: { name: true } },
            },
          },
        },
      },
    },
  });

  const yaLiquidados = new Set(liquidadas.flatMap((c) => c.cobroIds));

  return devengarComisiones(
    cobros.map((c) => ({
      id: c.id,
      clientId: c.cuenta.clientId,
      clienteNombre: c.cuenta.client?.name ?? "(sin nombre)",
      fechaCobro: isoDay(c.fechaCobro)!,
      monto: num(c.monto)!,
      moneda: c.moneda,
      servicioId: c.servicioId,
      servicioNombre: c.servicio.descripcion?.trim() || c.servicio.tipoServicio,
      vendedorTeamMemberId: c.servicio.atribucion?.teamMemberId ?? null,
      vendedorNombre: c.servicio.atribucion?.vendedor?.name ?? null,
      // Sin fila de atribución `comisiona` da true, pero eso NO habilita nada por
      // accidente: el motor exige además un vendedor, y ahí no hay ninguno.
      comisiona: c.servicio.atribucion?.comisiona ?? true,
    })),
    reglas,
    yaLiquidados,
  );
}

// ── Reporte anual de equilibrio (SUPER_ADMIN) ───────────────────────────────────
// ⚠ PRIVACIDAD: mezcla ingresos con planilla y estructura de costos, así que toma la
// sensibilidad MÁXIMA de lo que junta: se consume SOLO desde rutas con
// `guardCostosAccess` y desde la página con `isCostosRole`. Consecuencia asumida y
// escrita en DECISIONS: un ADMIN no lo ve, aunque sea quien registra las facturaciones.

/** Cómo se imputó cada plata a su mes. Viaja con el reporte para poder rotularlo. */
export interface ImputacionReporte {
  /**
   * Cobros COBRADO sin `fechaCobro`, imputados por su período de facturación.
   * Si este número es alto, la curva de "cobrado" NO es una curva de caja y la
   * pantalla tiene que decirlo — por eso viaja, en vez de resolverse en silencio.
   */
  cobradosSinFechaDeCobro: number;
  /** Cuántos cobros COBRADO hay en el año (el denominador del anterior). */
  cobradosTotales: number;
  /** Meses del libro de planilla con una sola quincena registrada. */
  mesesPlanillaIncompleta: string[];
}

export interface ReporteAnualDTO extends ReporteEquilibrio {
  imputacion: ImputacionReporte;
  /** Todo lo que no cuadra, en una sola lista y ordenado por la plata que mueve. */
  inconsistencias: Inconsistencia[];
  /** Lo que está en la calle según el último Excel de Alex, por moneda, con la diferencia explicada. */
  cobranzaContraExcel: ComparacionConExcel;
  /**
   * Los meses cerrados (Finanzas › Cierre del mes, 2026-10-03): el día del cierre y si cambió después. Desde 2026-10-06
   * lo decide la huella (un gasto, una factura o una quincena del mes; cobrar no). `cambio` null = cierre sin huella.
   */
  cierres: Array<{ periodo: string; cerradoEn: string; cerradoPor: string | null; cambio: boolean | null }>;
  /**
   * De dónde salen lo facturado y lo cobrado (2026-12-13, plan «Finanzas sin diferencias», paso 8): la decisión firmada y
   * la que se usó en este reporte (`activa`: la decisión, salvo que el llamador pida la otra para medir).
   */
  fuenteDelFacturado: DecisionFuente & {
    activa: FuenteDelFacturado;
    /** Con FACTURAS: lo pagado sin un pago con su día (en la moneda del reporte), que no entra en lo cobrado. */
    pagadoSinFecha: number;
    /** Con FACTURAS: de lo cobrado, lo que va en un día aproximado (el vencimiento de la factura, 15 dic). Sí entra. */
    cobradoConDiaAproximado: number;
    /** Con FACTURAS: cuántos montos (netos, saldos y pagos) no se sumaron por falta de tipo de cambio. */
    sinTasa: number;
  };
  /** Las comisiones de aliados confirmadas de cada mes, por moneda: la huella con documentos las suma (la reexpresión también). */
  comisionesDelMes?: Record<string, Record<string, number>>;
  /** Con la fuente en FACTURAS, lo facturado y lo cobrado de cada mes con las cuotas (para el antes y después). */
  conCuotas?: Array<{ facturado: number; cobrado: number }>;
  /**
   * Los meses marcados con ajustes contables pendientes (2026-11-13, lib/sociedades/ajustes-contables.ts), abiertos o
   * cerrados, con su nota: su resultado no se lee como pérdida real.
   */
  ajustesContables?: Array<{ periodo: string; nota: string | null }>;
  /**
   * La recurrencia que el plan ya dice y el motor todavía no cargó (2026-12-11, lib/finanzas/recurrencia-proyectada.ts),
   * por mes y en la moneda del reporte. NO está en `pendienteFacturar`: la pantalla la suma a la línea «Por facturar» y
   * la nombra aparte. Ausente en un reporte armado antes del cambio.
   */
  recurrenciaProyectada?: Record<string, number>;
  /**
   * Lo que CR Smarteam le pasó a Smart Agro, por mes y en la moneda del reporte (lib/finanzas/pase-a-smartagro.ts). Es
   * inversión en la sociedad hermana: NO está en los egresos ni en el punto de equilibrio. Ausente = sin datos.
   */
  paseASmartAgro?: PaseASmartAgro;
  /** La huella de cada mes del año (lib/finanzas/cierre.ts): la que guarda el cierre y contra la que se compara después. */
  huellas: Record<string, HuellaDelMes>;
  /**
   * Los meses con el tipo de cambio FIRME: el del Banco Central con todos sus días (2026-10-05) o, en un mes sin días
   * del BCCR o con días que faltan, uno que confirmó una persona desde el cierre. El resto es provisorio.
   */
  tasasConfirmadas: string[];
  /**
   * Los meses cuya tasa sale del Banco Central (completa o no). Los otros usan la cargada a mano en `TipoCambioMes`,
   * incluido un mes al que al BCCR le faltan días y una persona confirmó la tasa: manda la suya (2026-10-05).
   */
  mesesConTasaDelBccr: string[];
  /**
   * Si lo que pagan los aliados cuenta para cubrir el piso, decidido por dirección desde el punto de equilibrio.
   * null = sin decidir: manda `PARTNERSHIP_CUBRE_EL_PISO` (y `criterios.partnershipCubreElPiso` dice cuál rigió).
   */
  decisionAliados: DecisionAliados | null;
  /**
   * Las licencias revendidas (2026-10-17, lib/finanzas/licencias.ts): cómo se contaron (`modo`), si dirección lo decidió
   * y los contratos cargados. `sinCosto` = clientes con licencia sin lo que se le paga al proveedor en ninguno de sus
   * contratos: con INGRESO_Y_COSTO cuentan el ingreso entero sin su gasto, y su ganancia sobre licencias no se sabe.
   */
  licencias: {
    modo: ModoLicencias;
    decision: DecisionLicencias | null;
    contratos: ResumenDeLicencia[];
    /** Cuántas cuentas revenden licencias sin ningún costo cargado (`cuentasSinCosto`). */
    sinCosto: number;
    /** Lo vendido según las propuestas ganadas (lib/finanzas/lo-vendido.ts): cuáles entran como contrato y por qué no. */
    dePropuestas: ResumenDeLoVendido;
    /**
     * La ganancia sobre licencias del año hasta el mes en curso (tanda 2.1 del plan «Finanzas para 2027»): lo facturado
     * como licencia menos lo que se le paga a los proveedores. Su propia línea: no cubre el piso. Opcional: un reporte
     * armado antes de la tanda 2 no la trae.
     */
    ganancia?: GananciaSobreLicencias;
  };
}

/**
 * Los egresos del año como los lee el reporte de equilibrio: el libro de egresos del Excel, la planilla por quincena y la
 * reserva de aguinaldo. Vive aparte de `loadReporteAnual` para que el cierre del mes (lib/finanzas/cierre-server.ts) mida
 * la calidad de cada mes con la MISMA lista, sin leer los ingresos.
 *
 * ⭐ Desde `EGRESOS_DESDE_NEXUS` (octubre de 2026, rediseño de Finanzas) el gasto que no es planilla sale de Nexus —los
 * recurrentes sin salarios y los gastos del mes—, no del Excel (lib/finanzas/egresos-nexus.ts). Esos meses traen su
 * calidad ya decidida en `calidadDada`: completos con la planilla y el aviso de que los gastos están todos.
 */
export async function cargarEgresosDelAnio(anio: number, hoyISO: string, divisor = 12) {
  const periodos = Array.from({ length: 12 }, (_, i) => `${anio}-${String(i + 1).padStart(2, "0")}`);
  const deNexus = periodos.filter(egresoDesdeNexus);
  const [filasEgreso, filasPlanilla, aguinaldo, costosNexus, gastosNexus, cierresNexus, financieros] = await Promise.all([
    prisma.egresoMensual.findMany({
      where: { periodo: { in: periodos } },
      select: { periodo: true, categoria: true, concepto: true, conceptoClave: true, monto: true, moneda: true, monedaInferida: true },
    }),
    prisma.pagoPlanilla.findMany({
      where: { periodo: { in: periodos } },
      select: { periodo: true, quincena: true, monto: true, moneda: true, fechaPago: true, fechaProgramada: true },
    }),
    loadAguinaldo(anio, hoyISO),
    deNexus.length === 0
      ? Promise.resolve([])
      : prisma.costoRecurrente.findMany({
          where: { categoria: { in: [...CATEGORIAS_SIN_SALARIO] } },
          select: {
            id: true, nombre: true, categoria: true, monto: true, moneda: true, frecuencia: true, activo: true, finalizadoEl: true, createdAt: true,
            // La historia, para que cada mes cuente con lo que valía ese mes (lib/finanzas/egresos-nexus.ts). Sin los
            // movimientos cuya foto es un salario: un costo que antes fue salario no reconstruye su pasado de salario.
            movimientos: {
              where: { categoria: { in: [...CATEGORIAS_SIN_SALARIO] } },
              select: { tipo: true, fechaEfectiva: true, monto: true },
              orderBy: { createdAt: "asc" },
            },
          },
        }),
    deNexus.length === 0
      ? Promise.resolve([])
      : prisma.gastoPuntual.findMany({
          where: { fecha: { gte: dayUTC(`${deNexus[0]}-01`), lt: dayUTC(`${anio + 1}-01-01`) } },
          select: { fecha: true, monto: true, moneda: true },
        }),
    deNexus.length === 0
      ? Promise.resolve([])
      : prisma.cierreMes.findMany({
          where: { periodo: { in: deNexus } },
          select: { periodo: true, estado: true, gastosListosPor: true },
        }),
    // Los gastos financieros confirmados (2026-10-17): comisiones de Stripe, transferencias internacionales y banco.
    cargarGastosFinancierosDelAnio(anio),
  ]);

  const periodoHoy = periodoDe(hoyISO);
  /** Un mes que todavía no ocurrió trae dato de PLAN, no medido. */
  const calidadDe = (periodo: string) => (periodo > periodoHoy ? ("PLANIFICADO" as const) : ("MEDIDO" as const));

  // Del Excel, solo los meses que todavía salen de él: desde el corte manda Nexus.
  const egresos: EgresoDeMes[] = filasEgreso.filter((f) => !egresoDesdeNexus(f.periodo)).map((f) => ({
    periodo: f.periodo,
    rubro: f.categoria as EgresoDeMes["rubro"],
    concepto: f.concepto,
    conceptoClave: f.conceptoClave,
    monto: num(f.monto)!,
    moneda: f.moneda as MonedaEq,
    calidad: calidadDe(f.periodo),
    monedaInferida: f.monedaInferida,
  }));

  // Planilla: una línea por (mes, quincena, moneda). La quincena es parte de la clave
  // del concepto justamente para que falte visiblemente cuando falta.
  // El día de la quincena (2026-10-05): el del pago, o el programado si todavía no se pagó. Con eso se convierte con la
  // tasa de ese día; si las personas se pagaron en días distintos, el último.
  const planillaAcc = new Map<string, { periodo: string; quincena: number; moneda: string; monto: number; fechaISO: string }>();
  for (const p of filasPlanilla) {
    const k = `${p.periodo}|${p.quincena}|${p.moneda}`;
    const fecha = isoDay(p.fechaPago ?? p.fechaProgramada)!;
    const prev = planillaAcc.get(k);
    if (prev) {
      prev.monto = Math.round((prev.monto + num(p.monto)!) * 100) / 100;
      if (fecha > prev.fechaISO) prev.fechaISO = fecha;
    } else planillaAcc.set(k, { periodo: p.periodo, quincena: p.quincena, moneda: p.moneda, monto: num(p.monto)!, fechaISO: fecha });
  }
  for (const p of planillaAcc.values()) {
    egresos.push({
      periodo: p.periodo,
      rubro: "PLANILLA",
      concepto: `Planilla ${p.quincena}ª quincena`,
      conceptoClave: `planilla-q${p.quincena}`,
      monto: p.monto,
      moneda: p.moneda as MonedaEq,
      calidad: calidadDe(p.periodo),
      fechaISO: p.fechaISO,
    });
  }

  // Reserva de aguinaldo: el proyectado del año ÷ 12, en cada mes. Por moneda separada
  // (el aguinaldo nunca se convierte en su propio módulo; acá la conversión, si hace
  // falta, la hace el reporte con la tasa del BCCR, como todo lo demás: decisión de Alex del
  // 2026-10-16, que deja sin efecto el ₡450 fijo del 14-oct.
  for (const [moneda, total] of Object.entries(aguinaldo.totalesProyectado)) {
    if (!total) continue;
    const mensual = Math.round((total / divisor) * 100) / 100;
    for (const periodo of periodos) {
      egresos.push({
        periodo,
        rubro: "RESERVA_AGUINALDO",
        concepto: "Reserva de aguinaldo",
        conceptoClave: "reserva-aguinaldo",
        monto: mensual,
        moneda: moneda as MonedaEq,
        calidad: "ESTIMADO",
      });
    }
  }

  // Los gastos financieros que una persona confirmó, movimiento por movimiento, con el día de cada uno. Son MEDIDOS:
  // salieron del banco. Rubro ocasional: un mes sin ellos no queda incompleto.
  for (const f of financieros) {
    egresos.push({ ...f, rubro: "FINANCIERO", moneda: f.moneda as MonedaEq, calidad: "MEDIDO" });
  }

  // Los meses de Nexus: recurrentes sin salarios y gastos del mes, con su calidad ya decidida.
  egresos.push(
    ...egresosDeNexus(
      deNexus,
      costosNexus.map((c) =>
        costoParaEgreso({
          id: c.id,
          nombre: c.nombre,
          categoria: c.categoria as "HERRAMIENTA" | "FIJO_OPERACION",
          monto: num(c.monto)!,
          moneda: c.moneda as MonedaEq,
          frecuencia: c.frecuencia,
          activo: c.activo,
          finalizadoEl: isoDay(c.finalizadoEl),
          // El día de alta en hora de Costa Rica, no en UTC (lo resuelve `costoParaEgreso`).
          createdAt: c.createdAt,
          movimientos: c.movimientos.map((m) => ({ tipo: m.tipo, fechaEfectiva: isoDay(m.fechaEfectiva)!, monto: num(m.monto)! })),
        }),
      ),
      gastosNexus.map((g) => ({ fecha: isoDay(g.fecha)!, monto: num(g.monto)!, moneda: g.moneda as MonedaEq })),
      calidadDe,
    ),
  );
  const cierreNexus = new Map(cierresNexus.map((c) => [c.periodo, c]));
  const calidadDada = new Map(
    deNexus.map((p) => {
      const quincenas = new Set([...planillaAcc.values()].filter((x) => x.periodo === p).map((x) => x.quincena));
      const c = cierreNexus.get(p);
      return [p, calidadDeMesDeNexus(quincenas, !!c?.gastosListosPor || c?.estado === "CERRADO")] as const;
    }),
  );

  return { egresos, filasEgreso, planillaAcc, calidadDada };
}

/**
 * El reporte anual de equilibrio, armado desde la base.
 *
 * Este loader NO calcula: lee, serializa a los tipos del módulo puro y delega en
 * `calcularEquilibrio`. Toda la aritmética —incluida la única conversión de moneda del
 * sistema— vive en `lib/finanzas/equilibrio.ts`, que se puede testear sin base.
 *
 * De dónde sale cada rubro del egreso:
 *  · PLANILLA          `PagoPlanilla`, la ÚNICA serie mensual real que ya existía.
 *                      Va por QUINCENA (dos "conceptos" por mes) para que un mes con
 *                      una sola quincena salga PARCIAL en vez de parecer barato.
 *  · RESERVA_AGUINALDO derivada del aguinaldo proyectado ÷ 12, repartida en los doce
 *                      meses. Siempre ESTIMADO: es un devengo, no plata que se movió.
 *  · el resto          `EgresoMensual`, el libro que siembra el Excel.
 */
export async function loadReporteAnual(
  anio: number,
  hoyISO: string,
  opciones?: {
    monedaPresentacion?: MonedaEq;
    ventana?: VentanaEquilibrio;
    divisorAguinaldo?: number;
    /** Default `PARTNERSHIP_CUBRE_EL_PISO`. Existe para poder medir el otro criterio. */
    partnershipCubreElPiso?: boolean;
    /** Default: la decisión de dirección (`fuente-del-facturado`). Existe para medir con la otra. */
    fuente?: FuenteDelFacturado;
    /**
     * El mismo reporte sin estas cuentas de cobro: sin sus cuotas, sus facturas ligadas a la cuenta ni su recurrencia
     * (2026-12-15, «lo comprometido sin kölbi» del conector de Claude: lo de un cliente con la MISMA regla que la pantalla).
     */
    sinLasCuentas?: ReadonlySet<string>;
  },
): Promise<ReporteAnualDTO> {
  const periodos = Array.from({ length: 12 }, (_, i) => `${anio}-${String(i + 1).padStart(2, "0")}`);
  const desde = dayUTC(`${anio}-01-01`);
  const hasta = dayUTC(`${anio}-12-31`);
  const inicioDelOtroAnio = dayUTC(`${anio + 1}-01-01`);
  const divisor = opciones?.divisorAguinaldo ?? 12;

  const [
    { egresos, planillaAcc, calidadDada },
    filasCobro,
    filasComision,
    tasasDelAnio,
    costosActivos,
    filasVenta,
    filasNoVenta,
    filasCierre,
    decisionAliados,
    licenciasAMano,
    decisionLicencias,
    loVendido,
    decisionFuente,
    reexpresiones,
  ] = await Promise.all([
    cargarEgresosDelAnio(anio, hoyISO, divisor),
    prisma.cobro.findMany({
      // Por período, o porque se facturó o se cobró en el año: lo facturado va al mes de emisión y
      // lo cobrado al mes en que entró, así que un cobro de otro período puede ser plata de este
      // año. Al 2026-09-13 no hay ninguno; sin el OR, el primero desaparecería sin aviso.
      where: {
        OR: [
          { periodo: { in: periodos } },
          { fechaEmision: { gte: desde, lt: inicioDelOtroAnio } },
          { fechaCobro: { gte: desde, lt: inicioDelOtroAnio } },
          // Facturado antes de este año y sin cobrar: sigue en la calle (`porCobrarDeAniosAnteriores`).
          // Sin esto, el 1 de enero una factura de diciembre sin pagar desaparecía de «Cuentas por cobrar».
          { fechaEmision: { lt: desde }, estado: { not: "COBRADO" } },
        ],
      },
      select: {
        periodo: true,
        monto: true,
        moneda: true,
        estado: true,
        fechaProgramada: true,
        fechaEmision: true,
        fechaCobro: true,
        contraEntrega: true,
        entregadoEn: true,
        // Con la fuente en FACTURAS, una cuota programada cuyo número ya está en Odoo o Mercury cuenta por su factura.
        numeroFactura: true,
        servicio: { select: { tipoServicio: true } },
        // `incobrableEn`: lo que esa cuenta debe va a su línea aparte (INCOBRABLE), no a lo por cobrar ni por facturar.
        cuenta: { select: { creditoDias: true, incobrableEn: true } },
        // Solo para poner cada cobro por cobrar al lado de su factura del Excel de Alex.
        id: true,
        cuentaId: true,
      },
    }),
    prisma.comisionPartner.findMany({
      where: { fecha: { gte: desde, lte: hasta } },
      select: { fecha: true, monto: true, moneda: true, estado: true, montoEsProyeccion: true },
    }),
    // El tipo de cambio (2026-10-05): la venta del BCCR de cada día y, por mes, su promedio; los meses sin días traídos,
    // con la tasa cargada a mano en `TipoCambioMes` (lib/finanzas/tipo-cambio-server.ts).
    cargarTasasDelAnio(anio, hoyISO),
    // Los costos VIGENTES hoy: la fuente del piso vigente, que es el titular del
    // reporte. Es el catálogo que una persona mantiene al día — a diferencia del libro
    // de pagos, que va detrás de la realidad (ver DECISIONS §El piso de hoy).
    prisma.costoRecurrente.findMany({
      where: { activo: true, finalizadoEl: null },
      select: { nombre: true, categoria: true, monto: true, moneda: true, frecuencia: true },
    }),
    // Lo vendido, para poder ver el desfase entre vender, facturar y cobrar. De TODOS los pipelines (2026-11-13, pedido
    // de Finanzas: «también lo que vende Customer Success»): el espejo trae los ganados de cualquier pipeline
    // (lib/ventas/sync-ganadas.ts) y cada trato es una fila, así que nada se cuenta dos veces. Con quién lo vendió, para
    // el desglose por área.
    prisma.ventaGanada.findMany({
      where: { ...VENTA_QUE_CUENTA, fechaCierre: { gte: desde, lte: hasta } },
      select: { fechaCierre: true, monto: true, moneda: true, montoConvertidoHubspot: true, vendedor: { select: { roleEnum: true } } },
    }),
    // La plata que entró y no es venta (etapa 10). Solo columnas anteriores a la etapa: el reporte no
    // se cae si el código llega antes que scripts/sql/2026-09-12-10-ingreso-no-venta.sql.
    prisma.ingresoVariable.findMany({
      where: { fecha: { gte: desde, lte: hasta } },
      select: { fecha: true, monto: true, moneda: true },
    }),
    // Los meses cerrados, para decir cuáles ya dio por buenos quien supervisa y si cambiaron después.
    prisma.cierreMes.findMany({
      where: { periodo: { in: periodos }, estado: "CERRADO" },
      select: { periodo: true, cerradoEn: true, cerradoPor: true, numeros: true },
    }),
    // Lo que dirección decidió sobre los aliados (null = sin decidir: manda la constante del código).
    leerDecisionAliados(),
    // Las licencias revendidas por contrato y cómo se cuentan (2026-10-17).
    cargarLicencias(),
    leerDecisionLicencias(),
    // Lo vendido según las propuestas ganadas (2026-10-18, lib/finanzas/lo-vendido.ts). Sin filtro de año: un contrato
    // ganado el año pasado puede seguir rigiendo en éste.
    cargarLoVendido(),
    // De dónde salen lo facturado y lo cobrado (2026-12-13, plan «Finanzas sin diferencias», paso 8): sin decidir, las cuotas.
    leerDecisionFuente(),
    // La última reexpresión de cada mes: desde ella, «cambió después del cierre» se mide contra ella (plan, punto 8.5).
    leerUltimasReexpresiones(periodos),
  ]);
  /* Las facturas valen desde 2026: los pagos se copian desde octubre de 2025, y un año anterior saldría casi sin cobrado
     (lo pagado antes no tiene su día). Un año anterior sigue con las cuotas aunque la decisión diga FACTURAS. */
  const fuente: FuenteDelFacturado =
    opciones?.fuente ?? (decisionFuente.fuente === "FACTURAS" && anio >= PRIMER_ANIO_CON_FACTURAS ? "FACTURAS" : "CUOTAS");
  /* Las propuestas ganadas con el dato completo reemplazan a la carga a mano en los meses que cubren; lo demás sigue con
     la carga a mano. No cambia qué cuenta como ingreso: aplica la misma regla (`modoLicencias`). */
  const licencias = combinarLicencias(licenciasAMano, contratosDeLasPropuestas(loVendido));
  const modoLicencias: ModoLicencias = decisionLicencias?.modo ?? MODO_LICENCIAS_POR_DEFECTO;

  // ── Ingresos ────────────────────────────────────────────────────────────────
  const ingresos: IngresoDeMes[] = [];
  /** Las filas de cuotas programadas con número de factura, con ese número (normalizado): con FACTURAS, si el número está
   *  en Odoo o Mercury, la cuota ya cuenta por su factura y no va a lo por facturar. */
  const numeroDeLaProgramada = new Map<IngresoDeMes, string>();
  /** Lo facturado del año y sin cobrar, cobro por cobro: lo que se compara con el Excel de Alex. */
  const porCobrarDelAnio: PorCobrarParaExcel[] = [];
  let cobradosSinFecha = 0;
  let cobradosTotales = 0;
  /** Lo facturado como licencia (la parte que no es servicio) con las cuotas: la ganancia sobre licencias (tanda 2.1). */
  const licenciaDeLasCuotas: LicenciaFacturada[] = [];
  /** Las cuentas incobrables con alguna cuota en el reporte: con las facturas, el saldo de sus documentos tampoco se cobra. */
  const cuentasIncobrables = new Set<string>();
  for (const c of filasCobro) {
    if (opciones?.sinLasCuentas?.has(c.cuentaId)) continue;
    // Como qué y en qué mes lo decide `tipoIngresoDeCobro`, no el estado: facturado es tener
    // factura. El reloj del dinero es `fechaCobro`; cuando falta, el cobro se imputa por su
    // período —que es lo único que hay— y se CUENTA, para poder rotularlo.
    const t = tipoIngresoDeCobro(
      {
        estado: c.estado,
        periodo: c.periodo,
        fechaProgramadaISO: c.fechaProgramada.toISOString().slice(0, 10),
        fechaEmisionISO: isoDay(c.fechaEmision),
        fechaCobroISO: isoDay(c.fechaCobro),
        creditoDias: c.cuenta.creditoDias,
        contraEntrega: c.contraEntrega,
        entregadoEnISO: isoDay(c.entregadoEn),
      },
      hoyISO,
      { anioDeLaFactura: true },
    );
    // Facturado o cobrado en otro año: es plata de ese año, no de este. Salvo lo facturado ANTES, que el motor junta
    // aparte sin sumarlo al año: sin cobrar (`porCobrarDeAniosAnteriores`) o cobrado este año (`cobradoDeAniosAnteriores`).
    const deAntesSinCobrar = t.tipo === "POR_COBRAR" && t.periodo < periodos[0]!;
    const deAntesCobradoEsteAnio = !!t.deFacturaDeOtroAnio && t.periodo < periodos[0]! && (isoDay(c.fechaCobro) ?? "") >= `${anio}-01-01`;
    if (!periodos.includes(t.periodo) && !deAntesSinCobrar && !deAntesCobradoEsteAnio) continue;
    if (t.tipo === "COBRADO" && periodos.includes(t.periodo)) {
      cobradosTotales++;
      if (t.sinFechaDeCobro) cobradosSinFecha++;
    }
    if (t.tipo === "POR_COBRAR" && periodos.includes(t.periodo) && c.fechaEmision) {
      porCobrarDelAnio.push({
        cobroId: c.id,
        cuentaId: c.cuentaId,
        moneda: c.moneda,
        monto: num(c.monto)!,
        fechaEmision: isoDay(c.fechaEmision)!,
        ...(c.cuenta.incobrableEn !== null ? { incobrable: true } : {}),
      });
    }
    const parte = parteDeServicio(licencias, c.cuentaId, c.moneda, c.periodo);
    if (parte < 1 && (t.tipo === "COBRADO" || t.tipo === "POR_COBRAR") && periodos.includes(t.periodo)) {
      licenciaDeLasCuotas.push({ cuentaId: c.cuentaId, periodo: t.periodo, monto: num(c.monto)! * (1 - parte), moneda: c.moneda });
    }
    /* La cuenta incobrable (2026-12-15): lo facturado sin cobrar y lo programado van a su línea aparte. Lo facturado
       sigue contando como facturado (`facturada`); lo cobrado no cambia. */
    const incobrable = c.cuenta.incobrableEn !== null && (t.tipo === "POR_COBRAR" || t.tipo === "PROGRAMADO");
    const fila: IngresoDeMes = {
      periodo: t.periodo,
      tipo: incobrable ? "INCOBRABLE" : t.tipo,
      ...(incobrable ? { facturada: t.tipo === "POR_COBRAR" } : {}),
      /* Con SOLO_SERVICIO, de un contrato con licencias cuenta solo su parte de servicio; con INGRESO_Y_COSTO, todo (y el
         costo de la licencia sale como gasto, abajo). lib/finanzas/licencias.ts. */
      monto: modoLicencias === "SOLO_SERVICIO" ? Math.round(num(c.monto)! * parte * 100) / 100 : num(c.monto)!,
      moneda: c.moneda as MonedaEq,
      tipoServicio: c.servicio.tipoServicio,
      enPlazo: t.enPlazo,
      // Con la tasa del día en que entró la plata o en que se facturó. Lo programado no tiene día: va con la del mes.
      fechaISO: t.tipo === "COBRADO" ? (isoDay(c.fechaCobro) ?? undefined) : t.tipo === "POR_COBRAR" ? (isoDay(c.fechaEmision) ?? undefined) : undefined,
    };
    ingresos.push(fila);
    if (t.tipo === "PROGRAMADO" && normalizarNumero(c.numeroFactura)) numeroDeLaProgramada.set(fila, normalizarNumero(c.numeroFactura));
    if (c.cuenta.incobrableEn !== null) cuentasIncobrables.add(c.cuentaId);
  }

  for (const c of filasComision) {
    const iso = isoDay(c.fecha)!;
    ingresos.push({
      periodo: periodoDe(iso),
      tipo: "COMISION_PARTNER",
      monto: num(c.monto)!,
      moneda: c.moneda as MonedaEq,
      tipoServicio: null,
      // Una comisión con monto confirmado SUMA a los ingresos del mes aunque no se haya cobrado
      // (es plata devengada, igual que una factura sin cobrar), pero solo la COBRADA cuenta como
      // caja. Una ESTIMACIÓN no suma a nada: el motor la declara aparte (H12).
      cobrada: c.estado === "COBRADO",
      esProyeccion: c.montoEsProyeccion,
      fechaISO: iso,
    });
  }

  // Lo registrado en Ingresos variables NO es venta: el motor lo suma a la caja y a nada más.
  // Fila por fila, para que cada una lleve su día y se convierta con la tasa de ese día.
  ingresos.push(
    ...filasNoVenta.flatMap((f) => {
      const fila = { fechaISO: isoDay(f.fecha)!, monto: num(f.monto)!, moneda: f.moneda as MonedaEq };
      return ingresosNoVentaDelAnio([fila], anio, hoyISO).map((i) => ({ ...i, fechaISO: fila.fechaISO }));
    }),
  );

  const tasas: TasaDeMes[] = tasasDelAnio.tasas;

  // ── Con la fuente en FACTURAS ───────────────────────────────────────────────
  // Los documentos del año hacen falta para contar con las facturas, y para la huella de un mes que se cerró con las
  // facturas. Con las cuotas la reexpresión no manda (`cambioDelMesCerrado`): no hacen falta por ella.
  const cierresConFacturas = filasCierre.some((c) => (c.numeros as unknown as NumerosDelCierre | null)?.fuente === "FACTURAS");
  const monedaPresentacion = opciones?.monedaPresentacion ?? "USD";
  // Import dinámico a propósito: documentos-server lleva `server-only` (y su cadena también), y este archivo lo cargan las
  // pruebas unitarias y scripts sin el shim. Solo se carga cuando hace falta.
  // Sin las cuentas que se piden quitar (lo comprometido sin kölbi): sus documentos salen antes de sumar los meses, o lo
  // facturado y lo cobrado del mes las seguirían contando.
  const documentos =
    fuente === "FACTURAS" || cierresConFacturas
      ? await (await import("@/lib/finanzas/documentos-server")).cargarDocumentosDelAnio(anio, hoyISO, monedaPresentacion, opciones?.sinLasCuentas)
      : null;
  /* Con las facturas, lo facturado, lo cobrado y lo por cobrar del año salen de los documentos: de las cuotas quedan lo
     programado (por facturar) y lo por cobrar de años anteriores. Una cuota programada cuyo número de factura ya está en
     Odoo o Mercury sale: su factura ya cuenta (si no, estaría dos veces). Las comisiones y lo que no es venta no cambian. */
  const conLicencias = modoLicencias === "INGRESO_Y_COSTO";
  const numerosDeDocumentos = new Set(documentos?.documentos.map((d) => normalizarNumero(d.numero)) ?? []);
  const ingresosConFacturas =
    fuente === "FACTURAS" && documentos
      ? [
          ...ingresos.filter((i) => {
            if (i.tipo === "COBRADO" || (i.tipo === "POR_COBRAR" && periodos.includes(i.periodo))) return false;
            // Lo incobrable ya facturado del año: su factura lo trae (como saldo incobrable).
            if (i.tipo === "INCOBRABLE" && i.facturada && periodos.includes(i.periodo)) return false;
            const numero = numeroDeLaProgramada.get(i);
            return !(numero && numerosDeDocumentos.has(numero));
          }),
          ...ingresosDeLasFacturas({
            documentos,
            conLicencias,
            vencimientos: await vencimientosDeLosDocumentos(documentos.documentos.filter((d) => d.porCobrar > 0)),
            hoyISO,
            incobrables: await cuentasIncobrablesDe(documentos.documentos, cuentasIncobrables),
          }),
        ]
      : null;

  // La huella de cada mes para el cierre (2026-10-06): las facturas por fecha de EMISIÓN, cobradas o no, para que cobrar
  // no la mueva. Las mismas filas que el reporte: los cobros traen todo lo emitido en el año.
  const huellasDeCuotas = huellasPorMes({
    egresos,
    facturas: filasCobro.map((c) => ({ fechaEmisionISO: isoDay(c.fechaEmision), monto: num(c.monto)!, moneda: c.moneda })),
    comisiones: filasComision.map((c) => ({ fechaISO: isoDay(c.fecha)!, monto: num(c.monto)!, moneda: c.moneda, esProyeccion: c.montoEsProyeccion })),
  });
  /* Las comisiones confirmadas de cada mes, por moneda: entran en la huella con documentos (la del reporte y la de la
     reexpresión) como en la de las cuotas, para que confirmar una comisión de un mes cerrado lo marque como cambiado. */
  const comisionesDelMes: Record<string, Record<string, number>> = {};
  for (const c of filasComision) {
    if (c.montoEsProyeccion) continue;
    const delMes = (comisionesDelMes[isoDay(c.fecha)!.slice(0, 7)] ??= {});
    delMes[c.moneda] = Math.round(((delMes[c.moneda] ?? 0) + num(c.monto)!) * 100) / 100;
  }
  /** Con las facturas, la de cada mes es la de sus documentos (la que guarda la reexpresión), con los mismos gastos. */
  const huellaDeDocumentos = (p: string): HuellaDelMes | undefined =>
    documentos ? huellaConDocumentos(p, documentos.documentos, huellasDeCuotas.get(p)?.gastos ?? {}, comisionesDelMes[p] ?? {}) : undefined;
  const huellas = fuente === "FACTURAS" ? new Map(periodos.map((p) => [p, huellaDeDocumentos(p)!])) : huellasDeCuotas;

  const mesesPlanillaIncompleta = periodos.filter((p) => {
    const quincenas = new Set([...planillaAcc.values()].filter((x) => x.periodo === p).map((x) => x.quincena));
    return quincenas.size === 1;
  });

  // ── Los costos vigentes: la fuente del piso de HOY ──────────────────────────
  // Solo los recurrentes de Nexus (`costosDelPiso`). ⛔ Hasta el 2026-10-05 se le sumaba la tarjeta del último mes del
  // Excel de egresos: desactualizada, y contada dos veces (lo que se paga con tarjeta ya es un recurrente). Decisión de
  // Elías: desde octubre el gasto sale de Nexus. Los meses del Excel no cambian: siguen saliendo de `filasEgreso`.
  const costosVigentes: CostoVigente[] = costosDelPiso(
    costosActivos.map((c) => ({ nombre: c.nombre, categoria: c.categoria, monto: num(c.monto)!, moneda: c.moneda as MonedaEq, frecuencia: c.frecuencia })),
  );

  // El costo de las licencias revendidas, solo si se cuenta el ingreso entero. Va DESPUÉS de las huellas del cierre: es
  // un estimado que depende de una decisión, no un gasto que alguien registró, y cambiar la decisión no «cambia» un mes
  // cerrado.
  if (modoLicencias === "INGRESO_Y_COSTO") {
    for (const e of egresosDeLicencias(licencias, periodos)) {
      egresos.push({ ...e, rubro: "LICENCIA", moneda: e.moneda as MonedaEq, calidad: "ESTIMADO" });
    }
  }

  const opcionesDelMotor: Parameters<typeof calcularEquilibrio>[2] = {
    anio,
    hoyISO,
    monedaPresentacion,
    ventana: opciones?.ventana ?? "SOLO_MEDIDOS",
    tasas,
    tasasDiarias: tasasDelAnio.tasasDiarias,
    divisorAguinaldo: divisor,
    calidadDada,
    costosVigentes,
    partnershipCubreElPiso: opciones?.partnershipCubreElPiso ?? decisionAliados?.cuentan,
    // Cuando HubSpot ya convirtió, se usa SU número: es el que ve el vendedor en el
    // portal, y una segunda conversión con otra tasa haría que la misma venta valiera
    // distinto en dos pantallas. Sin monto, la venta no aporta —cero sería mentir.
    // Los que NO traen monto se cuentan aparte: sin eso, el vendido del año se lee como
    // un total cuando en realidad es un PISO. Hoy son 12 de los 31 de venta compartida.
    ventasSinMonto: filasVenta.filter((v) => v.montoConvertidoHubspot === null && v.monto === null).length,
    ventas: filasVenta
      .filter((v) => v.montoConvertidoHubspot !== null || v.monto !== null)
      .map((v) => ({
        periodo: isoDay(v.fechaCierre)!.slice(0, 7),
        monto: v.montoConvertidoHubspot !== null ? num(v.montoConvertidoHubspot)! : num(v.monto)!,
        moneda: (v.montoConvertidoHubspot !== null ? "USD" : (v.moneda as MonedaEq)) as MonedaEq,
        origen: areaDeQuienVendio(v.vendedor?.roleEnum),
      })),
  };
  const reporte = calcularEquilibrio(egresos, ingresosConFacturas ?? ingresos, opcionesDelMotor);

  /* La ganancia sobre licencias (tanda 2.1): con la fuente elegida. Con las facturas, la parte de licencia de cada
     documento (ya en la moneda del reporte); con las cuotas, la de cada cuota facturada. Los meses: hasta el mes en curso
     (el costo es un estimado parejo por mes y un mes que no llegó no tiene nada facturado). */
  const tasaDelMes = new Map(tasas.map((t) => [t.periodo, t]));
  const ganancia = gananciaSobreLicencias({
    licencias,
    facturado:
      fuente === "FACTURAS" && documentos
        ? documentos.documentos.flatMap((d) =>
            d.cuentaId && d.facturado && d.facturado.licencias !== 0
              ? [{ cuentaId: d.cuentaId, cuentaNombre: d.cliente, periodo: d.fechaISO.slice(0, 7), monto: d.facturado.licencias, moneda: monedaPresentacion }]
              : [],
          )
        : licenciaDeLasCuotas,
    periodos: periodos.filter((p) => p <= hoyISO.slice(0, 7)),
    monedaPresentacion,
    convertir: (monto, moneda, periodo) => convertir(monto, moneda as MonedaEq, monedaPresentacion, tasaDelMes.get(periodo) ?? null)?.monto ?? null,
  });
  /* Con las facturas, lo de las cuotas se sigue calculando: el antes y después y la reexpresión comparan contra eso. */
  const conCuotas = ingresosConFacturas
    ? calcularEquilibrio(egresos, ingresos, opcionesDelMotor).meses.map((m) => ({ facturado: m.facturado, cobrado: m.cobrado }))
    : undefined;

  // ── La lista para sentarse con el CFO ───────────────────────────────────────
  // Se arma acá y no en el motor puro porque mira cosas que el reporte no toca: ventas,
  // vínculos con HubSpot, servicios sin plan de cobro. El motor sigue contestando "cuánto
  // cuesta y cuánto entra"; esto contesta "qué falta arreglar".
  //
  // La comparación con el Excel de Alex va en paralelo y no puede tumbar el reporte: si falla, devuelve
  // su propio estado de error.
  /* Los meses con ajustes contables pendientes (2026-11-13): marca de una persona en el cierre, abierto o cerrado. */
  const filasAjustes = await prisma.cierreMes.findMany({
    where: { periodo: { in: periodos }, ajustesContablesPendientes: true },
    select: { periodo: true, ajustesContablesNota: true },
  });

  const [estadoParaAuditar, cobranzaContraExcel] = await Promise.all([
    armarEstadoParaAuditar(anio, hoyISO, reporte, cobradosSinFecha, cobradosTotales, divisor, fuente === "FACTURAS"),
    cargarEnLaCalleContraExcel(porCobrarDelAnio, hoyISO),
  ]);
  const inconsistencias = detectarInconsistencias(estadoParaAuditar);

  return {
    ...reporte,
    imputacion: {
      cobradosSinFechaDeCobro: cobradosSinFecha,
      cobradosTotales,
      mesesPlanillaIncompleta,
    },
    inconsistencias,
    cobranzaContraExcel,
    tasasConfirmadas: periodos.filter((p) => tasaFirme(tasasDelAnio.porMes.get(p))),
    mesesConTasaDelBccr: periodos.filter((p) => {
      const t = tasasDelAnio.porMes.get(p);
      return !!t?.bccr && !mandaLaTasaConfirmada(t.bccr, t.manual?.registradoPor);
    }),
    decisionAliados,
    fuenteDelFacturado: {
      ...decisionFuente,
      activa: fuente,
      // Lo que con las facturas no entra en lo cobrado ni en lo sumado: se dice, no se esconde.
      pagadoSinFecha: fuente === "FACTURAS" && documentos ? pagadoSinFechaQueCuenta(documentos, conLicencias) : 0,
      cobradoConDiaAproximado: fuente === "FACTURAS" && documentos ? cobradoConDiaAproximadoQueCuenta(documentos, conLicencias) : 0,
      sinTasa: fuente === "FACTURAS" && documentos ? documentos.sinTasa : 0,
    },
    comisionesDelMes,
    conCuotas,
    licencias: {
      modo: modoLicencias,
      decision: decisionLicencias,
      contratos: resumenDeLicencias(licencias),
      sinCosto: cuentasSinCosto(licencias),
      dePropuestas: resumenDeLoVendido(loVendido),
      ganancia,
    },
    cierres: filasCierre.map((c) => {
      const guardados = c.numeros as unknown as NumerosDelCierre | null;
      return {
        periodo: c.periodo,
        cerradoEn: c.cerradoEn ? crDateParts(c.cerradoEn).dateKey : "",
        // El email de quien lo cerró: con eso el gasto del mes se lee «real, confirmado por …» (lib/finanzas/panorama.ts).
        cerradoPor: c.cerradoPor,
        // En moneda original: se sabe en cualquier moneda del reporte. Contra la última reexpresión si es posterior al
        // cierre y se mira con las facturas; si no, contra el cierre, con la huella de la fuente con la que se cerró
        // (`cambioDelMesCerrado`).
        cambio: cambioDelMesCerrado({
          guardados,
          cerradoEn: c.cerradoEn,
          fuente,
          reexpresion: reexpresiones.get(c.periodo) ?? null,
          huellaDeCuotas: huellasDeCuotas.get(c.periodo),
          huellaDeDocumentos: huellaDeDocumentos(c.periodo),
        }),
      };
    }),
    huellas: Object.fromEntries(periodos.map((p) => [p, huellas.get(p) ?? { gastos: {}, facturas: {} }])),
    ajustesContables: filasAjustes.map((f) => ({ periodo: f.periodo, nota: f.ajustesContablesNota })),
    recurrenciaProyectada: await cargarRecurrenciaProyectada(periodos, hoyISO, tasas, reporte.monedaPresentacion, modoLicencias === "SOLO_SERVICIO" ? licencias : null, opciones?.sinLasCuentas),
    paseASmartAgro: await cargarPaseASmartAgro(periodos, tasas, reporte.monedaPresentacion),
  };
}

/**
 * Las cuentas incobrables entre las de los documentos con saldo: las que ya salieron de las cuotas y las que solo tienen
 * facturas (una cuenta sin cuotas en el año). Una consulta, solo si hay documentos con saldo.
 */
async function cuentasIncobrablesDe(
  docs: ReadonlyArray<{ cuentaId: string | null; porCobrar: number }>,
  yaSabidas: ReadonlySet<string>,
): Promise<Set<string>> {
  const ids = [...new Set(docs.flatMap((d) => (d.cuentaId && d.porCobrar > 0 && !yaSabidas.has(d.cuentaId) ? [d.cuentaId] : [])))];
  const otras = ids.length
    ? await prisma.cuentaFinanciera.findMany({ where: { id: { in: ids }, incobrableEn: { not: null } }, select: { id: true } })
    : [];
  return new Set([...yaSabidas, ...otras.map((c) => c.id)]);
}

/**
 * Cuándo vence cada documento con saldo, por id, con la regla de Cobranza (`vencimientoDe`): la fecha de la factura más
 * los días de crédito de su cuenta (15 sin cuenta o sin dato). NO la fecha de vencimiento de Odoo: casi siempre es el día
 * de la factura, y la copia de Odoo la descarta por eso (lib/cobranza/odoo/espejo.ts).
 */
async function vencimientosDeLosDocumentos(
  docs: ReadonlyArray<{ id: string; fechaISO: string; cuentaId: string | null }>,
): Promise<Map<string, string>> {
  const cuentaIds = [...new Set(docs.flatMap((d) => (d.cuentaId ? [d.cuentaId] : [])))];
  const cuentas = cuentaIds.length
    ? await prisma.cuentaFinanciera.findMany({ where: { id: { in: cuentaIds } }, select: { id: true, creditoDias: true } })
    : [];
  const credito = new Map(cuentas.map((c) => [c.id, c.creditoDias]));
  return new Map(docs.map((d) => [d.id, vencimientoDe(d.fechaISO, d.cuentaId ? credito.get(d.cuentaId) : null)]));
}

/**
 * La recurrencia por cargar de las suscripciones activas, por mes del año y en la moneda del reporte. Con la tasa del
 * mes, o la última conocida si el mes todavía no la tiene (como el pipeline en lib/finanzas/meta-server.ts); sin
 * ninguna, ese monto no entra. Con `SOLO_SERVICIO`, de un contrato con licencias cuenta solo su parte de servicio.
 */
async function cargarRecurrenciaProyectada(
  periodos: readonly string[],
  hoyISO: string,
  tasas: readonly TasaDeMes[],
  moneda: MonedaEq,
  licenciasSoloServicio: Parameters<typeof parteDeServicio>[0] | null,
  sinLasCuentas?: ReadonlySet<string>,
): Promise<Record<string, number>> {
  const ultimo = periodos[periodos.length - 1]!;
  if (ultimo < hoyISO.slice(0, 7)) return {};
  const servicios = await prisma.servicioContratado.findMany({
    // Una cuenta incobrable no proyecta recurrencia: no se le va a cobrar (lib/cobranza/incobrable-server.ts).
    where: { estado: "ACTIVO", planes: { some: { activo: true, template: "SUSCRIPCION" } }, cuenta: { incobrableEn: null } },
    select: {
      cuentaId: true, montoTotal: true, moneda: true, fechaInicioFacturacion: true, duracionMeses: true, contratoFin: true,
      cuenta: { select: { diaCobroAncla: true } },
      cobros: { where: { numCuota: { not: null } }, select: { numCuota: true }, orderBy: { numCuota: "desc" }, take: 1 },
      planes: { where: { activo: true, template: "SUSCRIPCION" }, orderBy: { createdAt: "desc" }, take: 1, select: { desdePeriodo: true } },
    },
  });
  const porTasa = new Map(tasas.map((t) => [t.periodo, t]));
  const ultimaTasa = [...tasas].sort((a, b) => b.periodo.localeCompare(a.periodo))[0] ?? null;
  const out: Record<string, number> = {};
  for (const s of servicios) {
    if (sinLasCuentas?.has(s.cuentaId)) continue;
    const cuotas = recurrenciaProyectada(
      [{
        montoMensual: num(s.montoTotal)!,
        moneda: s.moneda,
        fechaInicioFacturacion: isoDay(s.fechaInicioFacturacion),
        duracionMeses: s.duracionMeses,
        contratoFin: isoDay(s.contratoFin),
        diaCobroAncla: s.cuenta.diaCobroAncla,
        ultimaCuotaCargada: s.cobros[0]?.numCuota ?? null,
        desdePeriodo: s.planes[0]?.desdePeriodo ?? null,
      }],
      { hoyISO, hastaPeriodo: ultimo },
    );
    for (const c of cuotas) {
      if (!periodos.includes(c.periodo)) continue;
      const parte = licenciasSoloServicio ? parteDeServicio(licenciasSoloServicio, s.cuentaId, c.moneda, c.periodo) : 1;
      const r = convertir(c.monto * parte, c.moneda, moneda, porTasa.get(c.periodo) ?? ultimaTasa);
      if (!r) continue;
      out[c.periodo] = Math.round(((out[c.periodo] ?? 0) + r.monto) * 100) / 100;
    }
  }
  return out;
}

/**
 * Los movimientos de Smarteam con Smart Agro del año (lib/finanzas/pase-a-smartagro.ts): los de los libros de cualquier
 * sociedad de Smarteam con Smart Agro de contraparte, vigentes. Sin la sociedad «smartagro» en el catálogo, nada.
 * ⭐ Cualquier sociedad y no solo la principal (2026-12-11, respuesta de Alex Arrieta): lo que Smarteam LLC paga desde
 * Mercury por Smart Agro (la compra de insumos a ABC Circle) va en los libros de la LLC, y también es inversión.
 */
async function cargarPaseASmartAgro(
  periodos: readonly string[],
  tasas: readonly TasaDeMes[],
  moneda: MonedaEq,
): Promise<PaseASmartAgro> {
  const desde = new Date(`${periodos[0]}-01T00:00:00Z`);
  const ultimo = periodos[periodos.length - 1]!;
  const [a, m] = ultimo.split("-").map(Number) as [number, number];
  const hasta = new Date(Date.UTC(a, m, 1));
  const movs = await prisma.movimientoEntreSociedades.findMany({
    where: {
      estado: "VIGENTE",
      fecha: { gte: desde, lt: hasta },
      sociedad: { clave: { not: "smartagro" } },
      contraparte: { clave: "smartagro" },
    },
    select: { fecha: true, monto: true, moneda: true },
  });
  const porTasa = new Map(tasas.map((t) => [t.periodo, t]));
  const ultimaTasa = [...tasas].sort((x, y) => y.periodo.localeCompare(x.periodo))[0] ?? null;
  return paseASmartAgroPorMes(
    movs
      .filter((x) => x.moneda === "CRC" || x.moneda === "USD")
      .map((x) => ({ fechaISO: isoDay(x.fecha)!, monto: num(x.monto)!, moneda: x.moneda as "CRC" | "USD" })),
    periodos,
    (monto, de, periodo) => convertir(monto, de, moneda, porTasa.get(periodo) ?? ultimaTasa)?.monto ?? null,
  );
}

/**
 * La planilla del piso de hoy contra lo último que se pagó en un mes con las dos quincenas anotadas, en la moneda del
 * reporte. undefined = el reporte no trae piso vigente (sin costos vigentes no hay contra qué comparar).
 */
function planillaDelPiso(reporte: ReporteEquilibrio): EstadoParaAuditar["planilla"] {
  const costoMensual = reporte.pisoVigente?.porRubro.PLANILLA;
  if (costoMensual === undefined || costoMensual <= 0) return undefined;
  const ultimo = [...reporte.meses]
    .reverse()
    .find((m) => !m.futuro && m.egresosPorRubro.PLANILLA > 0 && !m.faltantes.some(esFaltanteDePlanilla));
  return {
    costoMensual,
    ultimoPagado: ultimo ? { periodo: etiquetaMesLarga(ultimo.periodo), monto: ultimo.egresosPorRubro.PLANILLA } : null,
  };
}

const MESES_LARGOS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const etiquetaMesLarga = (periodo: string) => MESES_LARGOS[Number(periodo.slice(5, 7)) - 1] ?? periodo;

/**
 * Junta de la base todo lo que hace falta para auditar. Es una función aparte porque son
 * seis lecturas que no tienen nada que ver con el equilibrio: mezclarlas en el loader
 * haría creer que el reporte depende de ellas, y no — si esto fallara, el reporte sigue.
 */
async function armarEstadoParaAuditar(
  anio: number,
  hoyISO: string,
  reporte: ReporteEquilibrio,
  cobradosSinFecha: number,
  cobradosTotales: number,
  divisorAguinaldo: number,
  /**
   * La fuente de lo facturado son las facturas (2026-12-13): lo facturado en Odoo a clientes sin cuenta y lo de Mercury
   * sin emparejar ya están en los números, y lo cobrado sale de los pagos con su día. Esas tres líneas no salen.
   */
  conFacturas = false,
): Promise<EstadoParaAuditar> {
  const desde = dayUTC(`${anio}-01-01`);
  const hasta = dayUTC(`${anio}-12-31`);
  const inicioDelOtroAnio = dayUTC(`${anio + 1}-01-01`);

  const [ventas, comisiones, serviciosCandidatos, cuentasSinEmpresa, cobrosDelAnio, cuentas, ventasTodas, portal, grupos] =
    await Promise.all([
    prisma.ventaGanada.findMany({
      where: { estado: "GANADA", fechaCierre: { gte: desde, lte: hasta } },
      select: {
        // hubspotDealId y hubspotCompanyId son lo que hace COMPROBABLE la lista: sin
        // ellos cada línea obliga a ir a buscar el trato a mano en el portal.
        id: true, hubspotDealId: true, hubspotCompanyId: true,
        nombre: true, monto: true, moneda: true, montoConvertidoHubspot: true,
        pipelineId: true, clientId: true, clienteVia: true, excluida: true, noGeneraCobroEn: true, fechaCierre: true,
        client: { select: { name: true } },
      },
    }),
    prisma.comisionPartner.findMany({
      // Una «sin comisión» (real en cero: el aliado dijo que ese período no hay) no se espera,
      // así que tampoco vence. Espejo de `sinComision` en lib/cobranza/comisiones-partner.ts.
      where: { estado: "POR_COBRAR", fecha: { gte: desde, lte: hasta }, NOT: { monto: 0, montoEsProyeccion: false } },
      select: { partner: true, monto: true, fecha: true },
    }),
    // Servicios activos sin cuotas por delante (etapa 14): los que nunca generaron un cobro y los
    // recurrentes sin plan. A la regla le alcanza con la última cuota; el filtro fino es
    // `servicioSinCuotasPorDelante`, la misma regla que la alerta del feed.
    prisma.servicioContratado.findMany({
      where: {
        estado: "ACTIVO",
        OR: [{ cobros: { none: {} } }, { modalidad: "RECURRENTE", planes: { none: { activo: true } } }],
      },
      select: {
        estado: true, montoTotal: true, moneda: true, tipoServicio: true, modalidad: true,
        fechaInicioFacturacion: true, descripcion: true,
        planes: { where: { activo: true }, take: 1, select: { template: true } },
        cobros: { orderBy: { fechaProgramada: "desc" }, take: 1, select: { fechaProgramada: true } },
        cuenta: { select: { client: { select: { id: true, name: true, hubspotCompanyId: true } } } },
      },
    }),
    prisma.client.findMany({
      // `comparteDominioConId`: una ficha que comparte dominio no tiene empresa a propósito (el TEC · AE); ligarla la rompería.
      where: { cuentaFinanciera: { isNot: null }, hubspotCompanyId: null, comparteDominioConId: null },
      select: { id: true, name: true },
    }),
    // Cobro por cobro y no agrupado: cada uno se imputa con `tipoIngresoDeCobro`, igual que en el
    // reporte, y se convierte con la tasa de SU mes. El `groupBy` por estado dejaba afuera los
    // PROGRAMADO que ya tienen factura (ALMOTEC, Teamnet, IIA…) y metía los POR_COBRAR sin factura.
    prisma.cobro.findMany({
      where: {
        OR: [
          { periodo: { startsWith: `${anio}-` } },
          { fechaEmision: { gte: desde, lt: inicioDelOtroAnio } },
          { fechaCobro: { gte: desde, lt: inicioDelOtroAnio } },
          /* Las cuotas cargadas de los años que vienen: respaldan una venta de este año aunque se facturen después. */
          { periodo: { gte: `${anio + 1}-01` }, estado: { not: "COBRADO" }, fechaEmision: null },
        ],
      },
      select: {
        cuentaId: true,
        servicioId: true,
        periodo: true,
        monto: true,
        moneda: true,
        estado: true,
        fechaProgramada: true,
        fechaEmision: true,
        fechaCobro: true,
      },
    }),
    prisma.cuentaFinanciera.findMany({
      select: { id: true, clientId: true, client: { select: { name: true, hubspotCompanyId: true } } },
    }),
    // Todas las ventas ganadas, de TODOS los años: un cliente que compró en 2023 y sigue
    // facturando en 2026 no es un hueco, y solo se puede saber mirando fuera del año.
    prisma.ventaGanada.findMany({
      where: { ...VENTA_QUE_CUENTA },
      select: { nombre: true, clientId: true },
    }),
    // El portal del SISTEMA (el CRM de Smarteam). Un hubspotCompanyId/dealId solo tiene
    // sentido dentro de su portal: sin esto no se puede armar un link que no dé 404.
    prisma.hubspotAccount.findFirst({ where: { isSystem: true }, select: { hubspotPortalId: true } }),
    // Las unidades de las empresas con unidades: sus ventas se respaldan con lo de todas sus cuentas (2026-12-13).
    cargarGruposDeEmpresa(),
  ]);

  // Lo facturado por cliente, para poder medir el hueco por MONTO y no por un sí/no.
  const clienteDeCuenta = new Map(cuentas.map((c) => [c.id, c.clientId]));
  const nombreDeCliente = new Map(cuentas.map((c) => [c.clientId, c.client?.name ?? "(sin nombre)"]));
  const clientesPorId = new Map(cuentas.map((c) => [c.clientId, c.client]));
  // ⚠ Acá arriba y no junto a su primer uso aparente: el callback de enlaces que recibe
  // `auditarRespaldoDeFactura` se EJECUTA durante esa llamada, así que declararlo más
  // abajo daba un ReferenceError de zona muerta que tsc no ve (es una closure que "podría"
  // llamarse después). Lo cazó la primera corrida contra la base.
  const portalId = portal?.hubspotPortalId ?? null;
  const money = (n: number) => "$" + n.toLocaleString("es-CR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const cobrosDeCliente: CobroDeCliente[] = [];
  /* Lo cargado sin facturar respalda la venta, no es un hueco (2026-10-18). Desde la tanda 2.2 se suma por SERVICIO, más
     abajo (`respaldoPorServicio`); acá solo se aparta de lo facturado del cliente. */
  for (const c of cobrosDelAnio) {
    const cli = clienteDeCuenta.get(c.cuentaId);
    if (!cli) continue;
    // El crédito de la cuenta no hace falta: acá solo importa si está facturado, no si vence.
    const t = tipoIngresoDeCobro(
      {
        estado: c.estado,
        periodo: c.periodo,
        fechaProgramadaISO: c.fechaProgramada.toISOString().slice(0, 10),
        fechaEmisionISO: isoDay(c.fechaEmision),
        fechaCobroISO: isoDay(c.fechaCobro),
      },
      hoyISO,
      { anioDeLaFactura: true },
    );
    if (t.tipo === "PROGRAMADO" && t.periodo >= `${anio}-01`) continue;
    if (!t.periodo.startsWith(`${anio}-`)) continue;
    cobrosDeCliente.push({
      clave: cli,
      tipo: t.tipo,
      periodo: t.periodo,
      monto: num(c.monto)!,
      moneda: c.moneda,
      concepto: nombreDeCliente.get(cli) ?? "(sin nombre)",
    });
  }
  // Sin tasa no se inventa una: el monto NO se suma y queda listado en «Meses sin tipo de cambio».
  const porCliente = sumarPorClienteEnPresentacion(cobrosDeCliente, {
    monedaPresentacion: reporte.monedaPresentacion,
    tasas: reporte.fx.tasas,
  });
  const facturadoPorCliente = porCliente.facturado;
  const cobradoPorCliente = porCliente.cobrado;

  // Por qué un cliente que factura puede no tener venta: la venta quedó a nombre de otra empresa del
  // grupo. (Que compró por un pipeline que no cuenta ya no puede pasar: la regla única cuenta todos.)
  const respaldo = auditarRespaldoDeFactura(
    [...facturadoPorCliente.entries()].map(([clientId, facturado]) => ({
      clientId,
      nombre: nombreDeCliente.get(clientId) ?? "(sin nombre)",
      facturado,
      cobrado: cobradoPorCliente.get(clientId) ?? 0,
    })),
    ventasTodas.map((v) => ({
      nombre: v.nombre,
      clientId: v.clientId,
      // Todas las que llegan acá cuentan como vendidas (la regla única: cualquier pipeline).
      esVentaPropia: true,
    })),
    (clientId) => {
      const cli = clientesPorId.get(clientId);
      const empresa = hubspotCompanyUrl(portalId, cli?.hubspotCompanyId);
      return [
        { etiqueta: "Cliente en Nexus", url: `/clients/${clientId}` },
        ...(empresa ? [{ etiqueta: "Empresa", url: empresa }] : []),
      ];
    },
  );

  /* Cada venta contra los servicios que la cobran (tanda 2.2 del plan «Finanzas para 2027», 2026-12-14), la misma regla
     que Cobranza › Seguimiento (`cargarVentasSinCobro`): una venta sin servicio amarrado es un hueco aunque su cliente
     facture mucho. Lo facturado y lo programado por cliente de arriba siguen para «Clientes que facturan sin venta».
     Solo las que cuentan como venta (`VENTA_QUE_CUENTA`, como Seguimiento y Pendientes): un duplicado excluido de HubSpot
     competiría por el servicio de la buena y la dejaría dudosa. */
  const { amarres, servicios: serviciosDelAmarre, clientesConLicencias } = await cargarAmarres({
    ventas: ventas.filter((v) => !v.excluida).map((v) => ({
      id: v.id,
      nombre: v.nombre,
      fechaCierre: isoDay(v.fechaCierre)!,
      clientId: v.clientId,
      monto: num(v.monto),
      moneda: v.moneda,
      montoConvertidoHubspot: num(v.montoConvertidoHubspot),
      noGeneraCobro: v.noGeneraCobroEn !== null,
    })),
    monedaPresentacion: reporte.monedaPresentacion,
    tasas: reporte.fx.tasas,
    grupos,
  });
  // La licencia que el cliente le paga a HubSpot no es hueco (2026-12-14): la misma regla que Seguimiento y Pendientes.
  const { licencias } = await cargarLicenciasDeLasVentas({
    ventas: ventas.filter((v) => !v.excluida).map((v) => ({ id: v.id, nombre: v.nombre, pipelineId: v.pipelineId, clientId: v.clientId })),
    clientesConLicencias,
    grupos,
    amarres,
    descripcionDe: (id) => serviciosDelAmarre.get(id)?.descripcion ?? null,
  });
  const resumen = clasificarVentasPorServicio(
    ventas.map((v) => {
      const a = amarres.get(v.id);
      return {
        hubspotDealId: v.hubspotDealId,
        nombre: v.nombre,
        fechaCierre: isoDay(v.fechaCierre)!,
        monto: v.montoConvertidoHubspot !== null ? num(v.montoConvertidoHubspot) : num(v.monto),
        pipelineId: v.pipelineId,
        clientId: v.clientId,
        excluida: v.excluida,
        sospechaPrueba: false,
        // «No genera cobro» (Cobranza › Seguimiento): sigue en el vendido, no es un hueco. La misma regla que la lista.
        noGeneraCobro: v.noGeneraCobroEn !== null,
        parteQueNoSeCobra: licencias.get(v.id)?.directa ?? 0,
        servicioIds: a && ESTADOS_CON_SERVICIO.has(a.estado) ? a.servicioIds : [],
      };
    }),
    respaldoPorServicio(
      cobrosDelAnio.map((c) => ({
        servicioId: c.servicioId,
        estado: c.estado,
        periodo: c.periodo,
        fechaProgramada: c.fechaProgramada.toISOString().slice(0, 10),
        fechaEmision: isoDay(c.fechaEmision),
        fechaCobro: isoDay(c.fechaCobro),
        monto: num(c.monto)!,
        moneda: c.moneda as MonedaEq,
      })),
      { anio, hoyISO, monedaPresentacion: reporte.monedaPresentacion, tasas: reporte.fx.tasas },
    ),
    // Sin filtro de pipeline: la regla única de lo vendido (lib/ventas/regla-de-lo-vendido.ts).
    { anio },
  );
  const idDeDeal = new Map(ventas.map((v) => [v.hubspotDealId, v.id]));
  const amarreEnLaNota = (dealId: string): string | null => {
    const a = amarres.get(idDeDeal.get(dealId) ?? "");
    if (!a) return null;
    if (a.estado === "ESPERA_A_ALEX") return `espera a Alex: ${a.pregunta?.texto ?? "¿qué es esta venta?"}`;
    if (a.estado === "DUDOSA" && a.propuesta) {
      return `sin servicio amarrado · Nexus propone «${serviciosDelAmarre.get(a.propuesta.servicioId)?.descripcion ?? "un servicio sin descripción"}»`;
    }
    if (a.estado === "SIN_SERVICIO") return "sin servicio que la cobre";
    return null;
  };

  // TODAS las descubiertas, no las peores ocho. La lista es la agenda de trabajo: con
  // "y 12 más" nadie puede ir cerrando de a una, que es lo único que la cierra.
  const porDealId = new Map(ventas.map((v) => [v.hubspotDealId, v]));
  const enlacesDeVenta = (dealId: string, companyId: string | null | undefined): EnlaceItem[] => {
    const out: EnlaceItem[] = [];
    const trato = hubspotDealUrl(portalId, dealId);
    if (trato) out.push({ etiqueta: "Trato en HubSpot", url: trato });
    const empresa = hubspotCompanyUrl(portalId, companyId);
    if (empresa) out.push({ etiqueta: "Empresa", url: empresa });
    return out;
  };
  const itemDeVenta = (v: (typeof resumen.ventas)[number]): ItemInconsistencia => {
    const cruda = porDealId.get(v.hubspotDealId);
    const cliente = cruda?.client?.name;
    return {
      texto: v.nombre,
      monto: v.descubierto > 0 ? v.descubierto : undefined,
      nota: [
        `cerrada el ${v.fechaCierre}`,
        v.monto !== null ? `vendida por ${money(v.monto)}` : "sin monto en HubSpot",
        cliente ? `cliente: ${cliente}` : "sin cliente en Nexus",
        ...(v.descubierto > 0 ? [amarreEnLaNota(v.hubspotDealId)].filter((x): x is string => !!x) : []),
      ].join(" · "),
      enlaces: enlacesDeVenta(v.hubspotDealId, cruda?.hubspotCompanyId),
    };
  };
  const descubiertas = resumen.ventas
    .filter((v) => v.descubierto > 0)
    .sort((a, b) => b.descubierto - a.descubierto)
    .map(itemDeVenta);

  // El desvío de cambio solo se puede medir donde HubSpot ya convirtió y la moneda no es
  // la de presentación: ahí conviven dos tasas y conviene que se vea.
  //
  // ⚠ Cada venta se valúa con la tasa de SU mes, no con una del año. Antes se usaba
  // `tasas[0]`, que además de ser "la primera que devolvió Postgres" aplicaba una sola
  // tasa a tratos de cualquier mes: con tasas distintas por mes, eso inventa desvíos
  // donde no los hay y esconde los reales.
  const tasaPorPeriodo = new Map(reporte.fx.tasas.map((t) => [t.periodo, t.crcPorUsd]));
  const ultimaTasa = reporte.fx.tasas[reporte.fx.tasas.length - 1]?.crcPorUsd ?? null;
  const desvios = ventas
    .filter((v) => v.moneda !== reporte.monedaPresentacion && v.monto !== null && v.montoConvertidoHubspot !== null)
    .map((v) => {
      const tasa = tasaPorPeriodo.get(isoDay(v.fechaCierre)!.slice(0, 7)) ?? ultimaTasa;
      return {
        concepto: v.nombre,
        segunNexus: tasa ? Math.round((num(v.monto)! / tasa) * 100) / 100 : 0,
        segunHubspot: num(v.montoConvertidoHubspot)!,
      };
    })
    .filter((d) => d.segunNexus > 0 && Math.abs(d.segunHubspot - d.segunNexus) > 1);

  const avisoTarjeta = reporte.calidad.avisos.find((a) => a.codigo === "TARJETA_SOLAPA_HERRAMIENTAS");
  const avisoMoneda = reporte.calidad.avisos.find((a) => a.codigo === "MONEDA_INFERIDA");
  const reservaNexus = reporte.equilibrio.reservaAguinaldoMensual;

  // La plata del año que entró sin ser venta y no dice qué es (etapa 10). Cada fila con la tasa de SU
  // mes, igual que lo facturado de cada cliente. Sin el SQL de la categoría, null: la lista lo dice.
  const tasaDeMes = new Map(reporte.fx.tasas.map((t) => [t.periodo, t]));
  const noVenta = await leerIngresosVariables({ fecha: { gte: desde, lte: hasta } });
  const ingresosSinCategoria = noVenta.esquemaAtrasado
    ? null
    : pendientesDeClasificar(
        noVenta.filas.map((f) => ({
          fechaISO: isoDay(f.fecha)!,
          monto: num(f.monto)!,
          moneda: f.moneda as MonedaEq,
          concepto: f.concepto,
          categoria: f.categoria,
          referenciaExterna: f.referenciaExterna,
          clienteNombre: f.client?.name ?? null,
        })),
        (monto, moneda, periodo) =>
          convertir(monto, moneda, reporte.monedaPresentacion, tasaDeMes.get(periodo) ?? null)?.monto ?? null,
        [{ etiqueta: "Ingresos variables", url: "/finanzas/ingresos-variables" }],
      );

  // ⭐ Lo que Odoo facturó en el año a clientes sin cuenta en Nexus (2026-09-29). El tablero se arma con los cobros
  // de Nexus, así que esas facturas no entran a «Facturado»: acá se miden para que la lista lo diga con su monto.
  // Cada factura con la tasa de SU mes. ⚠ No puede tumbar el reporte: si la copia de Odoo no se puede leer, la
  // línea no sale y queda dicho en el log.
  const facturasSinCuenta = conFacturas
    ? null
    : await prisma.facturaOdoo
        .findMany({
          where: { estadoEspejo: "VIGENTE", cuentaId: null, moveType: "out_invoice", invoiceDate: { gte: desde, lt: inicioDelOtroAnio } },
          select: { odooPartnerId: true, odooPartnerNombre: true, invoiceDate: true, montoNeto: true, moneda: true, moveType: true, state: true, paymentState: true },
        })
        .catch((e: unknown) => {
          console.error("[equilibrio] no se pudo leer la copia de Odoo para medir lo facturado sin cuenta:", e);
          return null;
        });
  const facturadoSinCuenta = facturasSinCuenta
    ? facturadoEnOdooSinCuenta(
        facturasSinCuenta.map((f) => ({ ...f, invoiceDate: isoDay(f.invoiceDate)!, montoNeto: num(f.montoNeto)! })),
        anio,
        (monto, moneda, periodo) =>
          moneda === "CRC" || moneda === "USD"
            ? (convertir(monto, moneda, reporte.monedaPresentacion, tasaDeMes.get(periodo) ?? null)?.monto ?? null)
            : null,
      )
    : undefined;

  // ⭐ Lo que Mercury tiene sin pagar de clientes sin emparejar (rediseño de Finanzas, 2026-10-03). Misma regla de no
  // tumbar el reporte: si la copia de Mercury no se puede leer, la línea no sale.
  const mercurySinEmparejar = conFacturas
    ? undefined
    : await Promise.all([
        prisma.facturaMercury.findMany({
          where: { estadoEspejo: "VIGENTE", invoiceDate: { gte: desde, lt: inicioDelOtroAnio }, estado: { notIn: ["Paid", "Cancelled"] } },
          select: { mercuryCustomerId: true, clienteNombre: true, invoiceDate: true, monto: true, moneda: true, estado: true },
        }),
        prisma.clienteMercury.findMany({
          where: { OR: [{ cuentaId: { not: null } }, { ignorado: true }] },
          select: { mercuryCustomerId: true },
        }),
      ])
        .then(([facturas, resueltos]) => {
          const fuera = new Set(resueltos.map((c) => c.mercuryCustomerId));
          return porCobrarEnMercurySinEmparejar(
            facturas
              .filter((f) => !fuera.has(f.mercuryCustomerId))
              .map((f) => ({ ...f, invoiceDate: isoDay(f.invoiceDate)!, monto: num(f.monto)! })),
            anio,
            (monto, moneda, periodo) =>
              moneda === "CRC" || moneda === "USD"
                ? (convertir(monto, moneda, reporte.monedaPresentacion, tasaDeMes.get(periodo) ?? null)?.monto ?? null)
                : null,
          );
        })
        .catch((e: unknown) => {
          console.error("[equilibrio] no se pudo leer la copia de Mercury para medir lo que está sin emparejar:", e);
          return undefined;
        });

  // Servicios sin cuotas por delante (etapa 14). El monto va en la moneda del reporte con la tasa del
  // mes en curso; sin tasa no se inventa una: el ítem sale sin monto y no suma. En un recurrente es
  // lo de UN mes, que es lo que se deja de facturar cada mes.
  const tasaDelMesEnCurso = tasaDeMes.get(hoyISO.slice(0, 7)) ?? null;
  const serviciosSinCuotas = serviciosCandidatos.flatMap((sv) => {
    const sinCuotas = servicioSinCuotasPorDelante(
      { estado: sv.estado, modalidad: sv.modalidad, planTemplate: sv.planes[0]?.template ?? null },
      sv.cobros.map((c) => c.fechaProgramada.toISOString().slice(0, 10)),
      hoyISO,
    );
    if (!sinCuotas) return [];
    const montoServicio = num(sv.montoTotal) ?? 0;
    const monto = convertir(montoServicio, sv.moneda as MonedaEq, reporte.monedaPresentacion, tasaDelMesEnCurso)?.monto;
    return [{ sv, sinCuotas, montoServicio, monto }];
  });

  return {
    anio,
    hoyISO,
    facturadoTotal: reporte.indicadores.facturadoTotal,
    mesesParciales: reporte.meses
      .filter((m) => m.estado === "PARCIAL" && m.faltantes.length > 0)
      .map((m) => ({ periodo: m.periodo, faltantes: m.faltantes, futuro: m.futuro })),
    ventas: {
      vendido: resumen.vendido,
      enPlan: { cuantas: resumen.porClase.EN_PLAN.cuantas, monto: resumen.enPlan },
      sinCobranza: { cuantas: resumen.porClase.SIN_COBRANZA.cuantas, monto: resumen.porClase.SIN_COBRANZA.descubierto },
      parcial: { cuantas: resumen.porClase.PARCIAL.cuantas, monto: resumen.porClase.PARCIAL.descubierto },
      sinCliente: {
        cuantas: resumen.porClase.SIN_CLIENTE.cuantas,
        monto: resumen.porClase.SIN_CLIENTE.descubierto,
        // QUÉ empresas son. El nombre del trato lleva el de la empresa, y el enlace a la
        // ficha de HubSpot es lo que permite darla de alta sin adivinar cuál era.
        items: resumen.ventas.filter((v) => v.clase === "SIN_CLIENTE").map(itemDeVenta),
      },
      sinMonto: {
        cuantas: ventas.filter((v) => v.monto === null).length,
        // Sin `.slice(15)`: son las ventas que cuentan como CERO en el vendido del año.
        items: ventas
          .filter((v) => v.monto === null)
          .map((v) => ({
            texto: v.nombre,
            nota: `cerrada el ${isoDay(v.fechaCierre)} · ${v.client?.name ?? "sin cliente en Nexus"}`,
            enlaces: enlacesDeVenta(v.hubspotDealId, v.hubspotCompanyId),
          })),
      },
      resueltasPorNombre: {
        cuantas: ventas.filter((v) => v.clienteVia === "nombre").length,
        items: ventas
          .filter((v) => v.clienteVia === "nombre")
          .map((v) => ({
            texto: v.nombre,
            nota: `atribuida a ${v.client?.name ?? "(?)"} por el NOMBRE del trato, no por la empresa`,
            enlaces: enlacesDeVenta(v.hubspotDealId, v.hubspotCompanyId),
          })),
      },
      descubiertas,
    },
    comisionesVencidas: comisiones.map((c) => ({
      partner: c.partner,
      monto: num(c.monto)!,
      fecha: isoDay(c.fecha)!,
    })),
    serviciosSinCobros: {
      cuantas: serviciosSinCuotas.length,
      monto: Math.round(serviciosSinCuotas.reduce((n, s) => n + (s.monto ?? 0), 0) * 100) / 100,
      // ⚠ Estos NO salen de HubSpot: un ServicioContratado no tiene trato. Salen de la
      // cartera de cobranza —lo que alguien configuró como vendido— y lo que les falta es
      // el plan de cobro. Por eso el enlace va al cliente en Nexus, que es donde se
      // arregla, y a su empresa en HubSpot solo como contexto.
      items: serviciosSinCuotas.map(({ sv, sinCuotas, montoServicio, monto }) => ({
        texto: sv.cuenta.client?.name ?? "(servicio sin cliente)",
        monto,
        nota: [
          `${sv.tipoServicio} · ${sv.modalidad}`,
          sv.moneda,
          sinCuotas.motivo === "sin-cobros"
            ? sv.fechaInicioFacturacion
              ? `arranca ${isoDay(sv.fechaInicioFacturacion)}`
              : "SIN fecha de arranque — por eso no generó cobros"
            : sinCuotas.recurrencia.ultimaCuotaISO === null || sinCuotas.recurrencia.diasHastaUltima === null
              ? "recurrente sin ninguna cuota ni plan que la genere"
              : sinCuotas.recurrencia.apagada
                ? `sin cuotas desde el ${sinCuotas.recurrencia.ultimaCuotaISO} y sin plan: ${montoServicio} ${sv.moneda} por mes que ya no se facturan`
                : `última cuota el ${sinCuotas.recurrencia.ultimaCuotaISO} y sin plan: se apaga en ${sinCuotas.recurrencia.diasHastaUltima} día(s)`,
          monto === undefined ? "sin tipo de cambio del mes: no suma" : "",
          sv.descripcion ?? "",
        ]
          .filter(Boolean)
          .join(" · "),
        enlaces: [
          ...(sv.cuenta.client?.id
            ? [{ etiqueta: "Cliente en Nexus", url: `/clients/${sv.cuenta.client.id}` }]
            : []),
          ...(hubspotCompanyUrl(portalId, sv.cuenta.client?.hubspotCompanyId)
            ? [{ etiqueta: "Empresa", url: hubspotCompanyUrl(portalId, sv.cuenta.client?.hubspotCompanyId)! }]
            : []),
        ],
      })),
    },
    cuentasSinEmpresa: {
      cuantas: cuentasSinEmpresa.length,
      items: cuentasSinEmpresa.map((c) => ({
        texto: c.name,
        enlaces: [{ etiqueta: "Cliente en Nexus", url: `/clients/${c.id}` }],
      })),
    },
    facturaDeGrupo: respaldo.deGrupo,
    cobradosSinFecha: { cuantas: conFacturas ? 0 : cobradosSinFecha, total: cobradosTotales },
    periodosSinTasa: [
      ...new Set([...reporte.fx.periodosSinTasa, ...porCliente.noConvertidos.map((n) => n.periodo)]),
    ].sort(),
    facturadoSinTasa: porCliente.noConvertidos,
    monedaInferida: avisoMoneda?.conceptos ?? [],
    desviosDeCambio: desvios,
    tarjetaYHerramientas: { hay: !!avisoTarjeta, periodos: avisoTarjeta?.periodos ?? [] },
    // Los dos criterios de reparto sobre EL MISMO total: en doce meses o en diez.
    // ⚠ El segundo NO es "el número del Excel", aunque el Excel use ese criterio: la hoja
    // parte de un total anual distinto al de Nexus (le proyecta a una persona un aguinaldo
    // que el libro de planilla no respalda). Comparar los dos repartos del MISMO total es
    // una comparación honesta; llamarlo "lo que dice el Excel" sería afirmar un número que
    // no medimos.
    aguinaldo:
      reservaNexus > 0
        ? {
            segunNexus: reservaNexus,
            segunExcel: Math.round(((reservaNexus * divisorAguinaldo) / 10) * 100) / 100,
          }
        : null,
    ingresosSinCategoria,
    facturadoEnOdooSinCuenta: facturadoSinCuenta,
    porCobrarEnMercurySinEmparejar: mercurySinEmparejar,
    planilla: planillaDelPiso(reporte),
  };
}


interface FacturasDeOdooPorCobro {
  porCobro: Map<string, CobroDTO["facturaOdoo"]>;
  /** Cobros con un número de Odoo anotado que no encontró su factura entre las de la cuenta. */
  numeroSinPar: Set<string>;
}

/**
 * Aparea los cobros de UNA cuenta con las facturas que Odoo le emitió.
 *
 * ⚠ Una cuenta sin facturas espejadas no tiene pares, y eso es lo correcto hasta que se empareje:
 * mostrar una factura de otro cliente sería peor que no mostrar ninguna. Lo que sí sale igual es qué
 * cobros tienen anotado un número de Odoo que no está entre las facturas de la cuenta.
 */
async function aparearFacturasDeOdoo(
  cuentaId: string,
  cuentaNombre: string,
  servicios: ReadonlyArray<{ id: string; descripcion: string | null; tipoServicio: string; cobros: ReadonlyArray<CobroRow> }>,
  viaCobro: string,
): Promise<FacturasDeOdooPorCobro> {
  const out = new Map<string, CobroDTO["facturaOdoo"]>();
  /* `select` explícito: una columna nueva del espejo (`montoMonedaCompania`, etapa 4) no puede
     tumbar el cronograma si el código llega a producción antes que su SQL. */
  const facturasDb = await prisma.facturaOdoo.findMany({
    where: { cuentaId, estadoEspejo: "VIGENTE" },
    select: {
      id: true,
      odooMoveId: true,
      numero: true,
      cuentaId: true,
      odooPartnerId: true,
      odooPartnerNombre: true,
      invoiceDate: true,
      montoNeto: true,
      montoTotal: true,
      montoResidual: true,
      montoImpuesto: true,
      moneda: true,
      moveType: true,
      paymentState: true,
      state: true,
    },
  });
  const cobros = servicios.flatMap((s) =>
    s.cobros.map((c) => ({
      id: c.id,
      cuentaId,
      cuentaNombre,
      periodo: c.periodo,
      fechaProgramada: isoDay(c.fechaProgramada)!,
      monto: num(c.monto)!,
      moneda: c.moneda,
      estado: c.estado,
      fechaEmision: isoDay(c.fechaEmision),
      /* Etapa 8: el número manda. Sin él, el cruce vuelve a adivinar por monto. */
      numeroFactura: c.numeroFactura,
      /* Etapa 12: la plataforma anotada en la factura manda sobre la de la cuenta. */
      plataformaFactura: c.plataformaFactura,
      servicioId: s.id,
      servicio: s.descripcion ?? s.tipoServicio,
    })),
  );
  const facturas = facturasDb.map((f) => ({
    id: f.id,
    odooMoveId: f.odooMoveId,
    numero: f.numero,
    cuentaId: f.cuentaId,
    odooPartnerId: f.odooPartnerId,
    odooPartnerNombre: f.odooPartnerNombre,
    invoiceDate: isoDay(f.invoiceDate)!,
    montoNeto: num(f.montoNeto)!,
    montoTotal: num(f.montoTotal)!,
    montoResidual: num(f.montoResidual)!,
    montoImpuesto: num(f.montoImpuesto)!,
    moneda: f.moneda,
    moveType: f.moveType,
    paymentState: f.paymentState,
    state: f.state,
  }));

  const porId = new Map(facturas.map((f) => [f.id, f]));
  const estadoDe = new Map(cobros.map((c) => [c.id, c.estado]));
  const cruce = cruzar(cobros, facturas);
  /* Solo los números con forma de Odoo: uno de Mercury no va a aparecer en este espejo nunca, y
     decir «no está» sobre él sería un aviso que no se puede cerrar.
     ⚠ Y solo en cuentas que facturan por Odoo, el mismo filtro de «Lo que no cuadra»: el aviso manda
     a buscar el porqué ahí, y en una cuenta de Mercury o QuickBooks esa lista no lo va a tener nunca. */
  const numeroSinPar = new Set(
    viaCobro === "ODOO"
      ? cruce.conNumeroSinPar.filter((c) => plataformaDelNumero(c.numeroFactura) === "ODOO").map((c) => c.id)
      : [],
  );

  /* Los pares exactos y los de monto distinto: los dos muestran la factura. Un monto que no
     coincide es JUSTAMENTE lo que hay que ver al lado del cobro, no algo a esconder. */
  const asignar = (cobroId: string, facturaId: string, cuotas: number) => {
    const f = porId.get(facturaId);
    if (!f) return;
    const p = proponerSemaforo(
      (estadoDe.get(cobroId) ?? "PROGRAMADO") as Parameters<typeof proponerSemaforo>[0],
      f.paymentState,
      { promocionHabilitada: PROMOCION_ODOO_HABILITADA },
    );
    /* ⚠ Una factura compartida no propone semáforo por cuota. «Pagada» es la factura entera, y
       «pago parcial» no dice cuál de las cuotas se pagó: proponer verde en cada una sería inventarlo. */
    const compartida = cuotas > 1;
    const nota = p.divergencia ? `${p.nota} (${p.divergencia})` : p.nota;
    out.set(cobroId, {
      numero: f.numero,
      invoiceDate: f.invoiceDate,
      montoNeto: f.montoNeto,
      montoTotal: f.montoTotal,
      moneda: f.moneda,
      paymentState: f.paymentState,
      senal: p.senal,
      sinConciliar: p.sinConciliar,
      estadoPropuesto: compartida ? null : p.estadoPropuesto,
      nota: compartida ? `${nota} La factura cubre ${cuotas} cuotas: su estado de pago es el de la factura entera.` : nota,
      cuotas,
    });
  };
  for (const par of cruce.pares) asignar(par.cobroId, par.facturaId, par.cuotas);
  for (const d of cruce.montosDistintos) for (const id of d.cobroIds) asignar(id, d.facturaId, d.cuotas);
  return { porCobro: out, numeroSinPar };
}
