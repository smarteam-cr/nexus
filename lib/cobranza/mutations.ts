/**
 * lib/cobranza/mutations.ts
 *
 * Escrituras Prisma del módulo Cobranza (server-only). Los endpoints validan con
 * Zod (lib/cobranza/schema.ts) ANTES de llamar acá. Dos CHOKEPOINTS medulares:
 *  - generateCobros: única materialización de cobros (engine → transacción).
 *  - cambiarEstadoCobro: única escritura de Cobro.estado. INV3 vive acá — marcar
 *    COBRADO exige el email del guard (confirmadoPor); revertir limpia la tripleta.
 *    La red dura del invariante está en scripts/check-invariants.ts.
 */
import { prisma } from "@/lib/db/prisma";
import { rechazoSiLaFichaEsEmpresa } from "@/lib/clients/empresa-server";
import type { Prisma } from "@prisma/client";
import {
  catchUpYaNoVencidos,
  computeAlertSet,
  cuotasConEntregaCambiada,
  materializeCobros,
  reconcileCobros,
  splitCatchUp,
  sumaPlanExpandido,
  ultimaCuotaCargada,
  ultimaCuotaAntesDe,
  type AlertaDraft,
  type CarteraEngineInput,
  type CobroDraft,
  type CobroExistente,
  type ReconcileResult,
  type PlanEngineInput,
  type ServicioEngineInput,
} from "./engine";
import { crDateParts } from "@/lib/jobs/time";
import { huellaDelCronograma as huellaPura } from "./plan-vs-cobros";
import { decidirReversion } from "./reversion-cobro";
import { porQueNoSeBorraElServicio } from "./borrar-servicio";
import { arrancaConProduccion } from "./paso-a-produccion";
import { TIPO_SERVICIO_LABEL } from "./schema";
import { decidirNumeroFactura, mensajeNumeroEnOtraCuenta, normalizarNumeroFactura } from "./numero-factura";
import { resolverSociedad, type DecisionDeSociedad } from "./sociedades";
import { cambiarViaCobroTx } from "./via-cobro";
import { viaDeLaCuentaNueva } from "./via-por-tipo";
import { decidirCambioDeNombre } from "./nombre-de-empresa";
import { mensajeReferenciaYaEsCobro, normalizarReferenciaExterna } from "./ingresos-no-venta";
import { esquemaDesactualizado } from "@/lib/db/esquema";
import { FAMILIA_DEL_COBRO, filasQueLeImportan, resolverMergeAlerta } from "./alertas-merge";
import { cambioDeOrigenDelMonto, montoEsProyeccionPara, OrigenDelMontoError } from "./comisiones-partner";
import {
  alertasQueYaNoAplican,
  cuentasEvaluadas,
  mensajeCobroConfirmado,
  RESUELTA_POR_SISTEMA,
  TIPOS_DEL_MOTOR,
} from "./alertas-cierre";
import type { z } from "zod";
import type {
  cuentaCreateSchema,
  cuentaPatchSchema,
  servicioCreateSchema,
  servicioPatchSchema,
  planPutSchema,
  cobroPatchSchema,
  cobroManualSchema,
  alertaPatchSchema,
  bitacoraCreateSchema,
  costoCreateSchema,
  costoPatchSchema,
  gastoCreateSchema,
  gastoPatchSchema,
  ingresoVariableCreateSchema,
  ingresoVariablePatchSchema,
  tarjetaCreateSchema,
  tarjetaPatchSchema,
  tarjetaSaldoSchema,
  tarjetaCostoSchema,
  planillaGenerarSchema,
  planillaPagarSchema,
  pagoPlanillaPatchSchema,
  comisionPartnerCreateSchema,
  comisionPartnerEstadoSchema,
  comisionPartnerPatchSchema,
  reglaComisionCreateSchema,
  reglaComisionPatchSchema,
  liquidarComisionSchema,
  partnerCreateSchema,
  partnerPatchSchema,
} from "./schema";
import { montoQuincena } from "./engine";
import { periodoDe, quincenaDe, quincenasDelPeriodo } from "./planilla";
import { salarioVigenteEn, type MovimientoDeSalario } from "./calendario-planilla";
import { cargarSalariosPorPersona, quincenasQueFaltanGenerar, salarioDeLaPersonaEn } from "./planilla-server";
import { buildCarteraEngineInput, loadComisionesVendedor } from "./queries";
import { huellaDeBorrado, huellaEditadaPorOtro, mismaPersona } from "@/lib/finanzas/revision";
import { etiquetaMes } from "@/lib/finanzas/gastos";
import { ESTADO_COBRO_LABEL, normalizePartner } from "./schema";

export class CobranzaError extends Error {
  constructor(
    message: string,
    public status: number = 400,
  ) {
    super(message);
  }
}

const dayUTC = (isoDate: string) => new Date(`${isoDate}T00:00:00.000Z`);
const isoDay = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);

// ── Cuenta ──────────────────────────────────────────────────────────────────────

/**
 * Get-or-create: "Configurar cuenta" es ensure-and-open, no un alta estricta —
 * si el cliente ya tiene cuenta (p.ej. un click previo con la tabla stale, u otra
 * PC), se devuelve la existente SIN pisarla con los defaults del body.
 */
export async function createCuenta(
  data: z.infer<typeof cuentaCreateSchema>,
): Promise<{ cuenta: { id: string }; created: boolean }> {
  const existente = await prisma.cuentaFinanciera.findUnique({ where: { clientId: data.clientId } });
  if (existente) return { cuenta: existente, created: false };
  /* La EMPRESA arriba de sus unidades no factura (2026-11-26): la cuenta de cobro es de cada unidad. */
  const enLaEmpresa = await rechazoSiLaFichaEsEmpresa(data.clientId);
  if (enLaEmpresa) throw new CobranzaError(enLaEmpresa.error, enLaEmpresa.status);
  try {
    const cuenta = await prisma.cuentaFinanciera.create({
      data: {
        clientId: data.clientId,
        tipo: data.tipo,
        /* Si no viene, la propone la clasificación: nacional → Odoo, internacional → Mercury (2026-09-29). */
        viaCobro: viaDeLaCuentaNueva(data.tipo, data.viaCobro),
        moneda: data.moneda,
        terminosPago: data.terminosPago,
        diaCobroAncla: data.diaCobroAncla ?? null,
        notas: data.notas ?? null,
      },
    });
    return { cuenta, created: true };
  } catch (e: unknown) {
    // Carrera de doble click: otro request la creó entre el find y el create.
    if ((e as { code?: string }).code === "P2002") {
      const ganadora = await prisma.cuentaFinanciera.findUnique({ where: { clientId: data.clientId } });
      if (ganadora) return { cuenta: ganadora, created: false };
    }
    throw e;
  }
}

export async function updateCuenta(
  cuentaId: string,
  data: z.infer<typeof cuentaPatchSchema>,
  byEmail: string,
) {
  // Cambio manual de estadoCuenta → triple columna de curaduría (idioma health override).
  const tocaEstado = data.estadoCuenta !== undefined;
  /* ⚠ La vía de cobro va por su chokepoint y no con el resto: la ficha la manda en CADA guardado
     (CuentaDrawer), y escribirla tal cual pisaba quién la había marcado «Está en Mercury» cada vez que
     alguien corregía un correo.
     ⚠ Y el nombre tampoco va con el resto: es de la EMPRESA (`Client.name`), no de la cuenta. */
  const { viaCobro, nombre, ...resto } = data;
  return prisma.$transaction(async (tx) => {
    const cuenta = await tx.cuentaFinanciera.update({
      where: { id: cuentaId },
      data: {
        ...resto,
        ...(tocaEstado ? { estadoActualizadoPor: byEmail, estadoActualizadoEn: new Date() } : {}),
      },
      select: { id: true },
    });
    if (viaCobro !== undefined) {
      await cambiarViaCobroTx(tx, { cuentaId, nueva: viaCobro, actor: byEmail, motivo: "la cambió en la ficha de la cuenta." });
    }
    const nombreCambio = nombre === undefined ? false : await cambiarNombreDeLaEmpresaTx(tx, { cuentaId, nombre, actor: byEmail });
    return { ...cuenta, nombreCambio };
  });
}

/**
 * Corregir el nombre de la empresa desde la ficha de su cuenta (revisión con Alex, 2026-09-29). Qué se puede lo
 * decide `decidirCambioDeNombre` (pura); acá se lee, se escribe y se anota, en la transacción que guarda la ficha.
 *
 * ⚠ Es `Client.name`: cambia en todo Nexus —cartera, proyectos, reuniones, propuestas—, no solo en Cobranza. Por eso
 * queda en la bitácora de la cuenta con quién lo cambió y cuál era el anterior. Devuelve si cambió: la ruta avisa al
 * menú de clientes y vuelve a repartir las reuniones, que se atribuyen por el nombre.
 * ⛔ HubSpot no lo pisa: ninguna copia de HubSpot escribe `Client.name` (medido el 2026-09-29).
 */
async function cambiarNombreDeLaEmpresaTx(
  tx: Prisma.TransactionClient,
  input: { cuentaId: string; nombre: string; actor: string },
): Promise<boolean> {
  const cuenta = await tx.cuentaFinanciera.findUnique({
    where: { id: input.cuentaId },
    select: { clientId: true, client: { select: { name: true } } },
  });
  if (!cuenta) throw new CobranzaError("La cuenta no existe", 404);
  const otras = await tx.client.findMany({ where: { id: { not: cuenta.clientId } }, select: { name: true } });
  const d = decidirCambioDeNombre(cuenta.client.name, input.nombre, otras.map((o) => o.name));
  if (d.tipo === "RECHAZO") throw new CobranzaError(d.motivo, 409);
  if (d.tipo === "IGUAL") return false;
  await tx.client.update({ where: { id: cuenta.clientId }, data: { name: d.nombre }, select: { id: true } });
  /* `ACTUALIZACION_IA` («Sistema» en la ficha), como el cambio de vía: es un dato de configuración. */
  await tx.bitacoraCobro.create({
    data: {
      cuentaId: input.cuentaId,
      tipo: "ACTUALIZACION_IA",
      contenido: `Nombre de la empresa cambiado de «${d.anterior}» a «${d.nombre}» por ${input.actor}, en la ficha de la cuenta.`,
      usuarioEmail: input.actor,
    },
  });
  return true;
}

// ── Servicio ────────────────────────────────────────────────────────────────────

export async function createServicio(cuentaId: string, data: z.infer<typeof servicioCreateSchema>) {
  // Default del ancla: si viene projectId sin fechaInicioFacturacion, se LEE (una
  // vez) del anchorStartDate del cronograma del proyecto — copia editable, no sync.
  let fechaInicio: Date | null = data.fechaInicioFacturacion
    ? dayUTC(data.fechaInicioFacturacion)
    : null;
  if (!fechaInicio && data.projectId && arrancaConProduccion(data.tipoServicio, data.modalidad)) {
    /* Un conector o un servicio recurrente arranca cuando pasa a producción (2026-11-13, lib/cobranza/paso-a-produccion.ts),
       no cuando arrancó el cronograma: sin la confirmación queda sin fecha (sin cuotas) hasta que alguien la registre. */
    const fila = await prisma.cobroDelProyecto.findUnique({ where: { projectId: data.projectId }, select: { produccionDesde: true } });
    fechaInicio = fila?.produccionDesde ?? null;
  } else if (!fechaInicio && data.projectId) {
    const tl = await prisma.projectTimeline.findUnique({
      where: { projectId: data.projectId },
      select: { anchorStartDate: true },
    });
    fechaInicio = tl?.anchorStartDate ?? null;
  }
  return prisma.servicioContratado.create({
    data: {
      cuentaId,
      tipoServicio: data.tipoServicio,
      modalidad: data.modalidad,
      montoTotal: data.montoTotal,
      moneda: data.moneda,
      fechaInicioFacturacion: fechaInicio,
      duracionMeses: data.duracionMeses ?? null,
      projectId: data.projectId ?? null,
      descripcion: data.descripcion ?? null,
      contratoFin: data.contratoFin ? dayUTC(data.contratoFin) : null,
      contratoRenovacion: data.contratoRenovacion ?? null,
    },
  });
}

export async function updateServicio(servicioId: string, data: z.infer<typeof servicioPatchSchema>) {
  const { fechaInicioFacturacion, contratoFin, ...rest } = data;
  return prisma.servicioContratado.update({
    where: { id: servicioId },
    data: {
      ...rest,
      ...(fechaInicioFacturacion !== undefined
        ? { fechaInicioFacturacion: fechaInicioFacturacion ? dayUTC(fechaInicioFacturacion) : null }
        : {}),
      ...(contratoFin !== undefined ? { contratoFin: contratoFin ? dayUTC(contratoFin) : null } : {}),
    },
  });
}

/**
 * Cierra las alertas de cobros que van a dejar de existir.
 *
 * ── ⚠⚠ POR QUÉ ES NECESARIO ─────────────────────────────────────────────────────
 * `AlertaCobro.cobroId` NO es llave foránea: borrar un cobro deja su alerta viva apuntando a
 * un id que ya no existe. La alerta sigue en el feed, con su mensaje viejo, y el drill-down
 * no lleva a ningún lado.
 *
 * Hoy hay CERO huérfanas, pero no por diseño: la rama que borra cobros estuvo inerte porque
 * filtraba por origen PLAN/CATCH_UP y los 202 cobros de la base son IMPORTACION. Ese filtro se
 * sacó el 2026-09-02, así que el defecto está armado y dispara en el próximo borrado.
 *
 * ⛔ Se CIERRA, no se borra: la supresión de 7 días de `upsertAlertas` usa las filas cerradas
 * para no resucitar lo mismo en el corte siguiente, y una alerta que estuvo abierta 40 días y
 * la resolvió alguien con nombre es la traza del trabajo de cobranza.
 *
 * ⛔ Y SOLO las de cobros que mueren… o que se acaban de confirmar como cobrados
 * (`cambiarEstadoCobroTx`, 2026-09-12): un cobro COBRADO no tiene ninguna alerta que el motor
 * vuelva a producir. Cerrar la de un cobro que sigue vivo con otra firma se tragaba en silencio una
 * alerta legítima nueva durante una semana entera; por eso la confirmación cierra con
 * `RESUELTA_POR_SISTEMA`, que la supresión de 7 días no cuenta (lib/cobranza/alertas-cierre.ts).
 */
export async function cerrarAlertasDeCobros(
  db: ClienteDb,
  cobroIds: readonly string[],
  motivo: string,
  byEmail: string,
): Promise<number> {
  if (cobroIds.length === 0) return 0;
  const r = await db.alertaCobro.updateMany({
    where: { cobroId: { in: [...cobroIds] }, estado: { in: ["ABIERTA", "VISTA"] } },
    data: { estado: "RESUELTA", resueltaEn: new Date(), resueltaPor: byEmail, mensaje: motivo },
  });
  return r.count;
}

/**
 * Cierra las alertas vivas que el motor ya no produce: la situación que las abrió dejó de pasar, o
 * son copias de otra fila viva. Qué se cierra lo decide `alertasQueYaNoAplican`
 * (lib/cobranza/alertas-cierre.ts); acá solo se escribe.
 *
 * ⚠ `set` es el set COMPLETO de `computeAlertSet` sobre `cartera`. Lo llaman el corte, el refresco
 * de cada noche y `cerrarAlertasPorClave`.
 *
 * Fila por fila y solo si sigue viva: si alguien la resolvió a mano entre la lectura y la
 * escritura, queda como la dejó esa persona.
 */
export async function cerrarAlertasQueYaNoAplican(
  cartera: CarteraEngineInput,
  set: readonly AlertaDraft[],
): Promise<number> {
  const evaluadas = cuentasEvaluadas(cartera);
  if (evaluadas.size === 0) return 0;
  const vivas = await prisma.alertaCobro.findMany({
    where: { estado: { in: ["ABIERTA", "VISTA"] }, cuentaId: { in: [...evaluadas] }, tipo: { in: [...TIPOS_DEL_MOTOR] } },
    select: { id: true, dedupeKey: true, tipo: true, urgencia: true, cobroId: true, lastDetectedAt: true, cuentaId: true, mensaje: true },
  });
  let cerradas = 0;
  for (const c of alertasQueYaNoAplican(vivas, set, evaluadas)) {
    const r = await prisma.alertaCobro.updateMany({
      where: { id: c.id, estado: { in: ["ABIERTA", "VISTA"] } },
      data: { estado: "RESUELTA", resueltaEn: new Date(), resueltaPor: RESUELTA_POR_SISTEMA, mensaje: c.mensaje },
    });
    cerradas += r.count;
  }
  return cerradas;
}

/**
 * Lo mismo para UNA cuenta, apenas cambia algo que puede haber hecho desaparecer una alerta:
 * generar cobros, soltar facturas o guardar un plan. Es lo que cierra la INCONSISTENCIA_CICLO de un
 * catch-up que ya se facturó o que el plan corrió al futuro, y el «plan descuadrado» de un plan que
 * ya cuadra, sin esperar a la noche.
 *
 * ⚠ No frena lo que la persona pidió: corre después de que su cambio ya quedó guardado, y si falla
 * solo avisa en el log. Un 500 acá le diría que no se guardó algo que sí se guardó, y el refresco de
 * la noche hace el mismo cierre (y ese sí se pone en rojo si falla).
 */
export async function cerrarAlertasPorClave(cuentaId: string, todayISO: string): Promise<number> {
  try {
    const cartera = await buildCarteraEngineInput({ cuentaId });
    return await cerrarAlertasQueYaNoAplican(cartera, computeAlertSet(cartera, { todayISO }));
  } catch (e) {
    console.error(
      `[cobranza] no se pudieron cerrar las alertas que ya no aplican de la cuenta ${cuentaId} (las cierra el refresco de la noche): ${e instanceof Error ? e.message : String(e)}`,
    );
    return 0;
  }
}

export async function deleteServicio(servicioId: string, byEmail = "sistema") {
  const borrado = await prisma.$transaction(async (tx) => {
    /* La regla y el borrado en una sola transacción y con las filas bloqueadas: un cobro que se marca cobrado o
       facturado en medio, o una cuota nueva, espera a que esto termine y no se va en la cascada sin que nadie lo mire. */
    await tx.$queryRaw`SELECT id FROM "ServicioContratado" WHERE id = ${servicioId} FOR UPDATE`;
    await tx.$queryRaw`SELECT id FROM "Cobro" WHERE "servicioId" = ${servicioId} FOR UPDATE`;
    const s = await tx.servicioContratado.findUnique({
      where: { id: servicioId },
      select: {
        estado: true,
        atribucion: { select: { id: true } },
        reglasComision: { select: { id: true }, take: 1 },
        cobros: {
          select: {
            id: true,
            estado: true,
            fechaEmision: true,
            numeroFactura: true,
            cobroFacturaOdoos: { select: { id: true }, take: 1 },
            ordenesDelSistema: { select: { id: true }, take: 1 },
          },
        },
      },
    });
    if (!s) throw new CobranzaError("El servicio no existe", 404);
    const motivo = porQueNoSeBorraElServicio({
      estado: s.estado,
      cobros: s.cobros,
      ligadoAlErp: s.cobros.some((c) => c.cobroFacturaOdoos.length > 0 || c.ordenesDelSistema.length > 0),
      conComision: s.atribucion !== null || s.reglasComision.length > 0,
    });
    if (motivo) throw new CobranzaError(motivo, 409);
    /* ⚠ Las alertas se cierran ANTES del delete: `Cobro.servicioId` es Cascade, así que después
       los ids ya no existen y no hay a quién cerrarle nada. Era el segundo camino que dejaba
       huérfanas, y el que nadie estaba mirando. */
    await cerrarAlertasDeCobros(
      tx,
      s.cobros.map((c) => c.id),
      "El servicio se eliminó: este cobro ya no existe.",
      byEmail,
    );
    const fila = await tx.servicioContratado.delete({ where: { id: servicioId } });
    const quePago = `${fila.moneda} ${fila.montoTotal.toString()}`;
    const conCobros = s.cobros.length > 0 ? `, con ${s.cobros.length} cobro(s) sin cobrar` : "";
    await tx.bitacoraCobro.create({
      data: {
        cuentaId: fila.cuentaId,
        tipo: "ACTUALIZACION_IA",
        contenido: `Servicio «${fila.descripcion || TIPO_SERVICIO_LABEL[fila.tipoServicio] || fila.tipoServicio}» (${quePago}) eliminado por ${byEmail}${conCobros}.`,
        usuarioEmail: byEmail,
      },
    });
    return fila;
  });
  // Lo de la cuenta que dependía del servicio y no cuelga de un cobro (sin datos, montos descuadrados).
  await cerrarAlertasPorClave(borrado.cuentaId, crDateParts(new Date()).dateKey);
  return borrado;
}

// ── Plan de pago (1 activo por servicio, transaccional) ─────────────────────────

export async function setPlanActivo(
  servicioId: string,
  data: z.infer<typeof planPutSchema>,
  /** Solo SUSCRIPCION: desde qué mes genera cuotas (tanda 3.2). Ausente = el del plan que reemplaza, si también era suscripción. */
  opciones: { desdePeriodo?: string | null } = {},
) {
  // PAREJO sin numCuotas exige duracionMeses en el servicio (el Zod no ve el servicio).
  if (data.template === "PAREJO" && !data.numCuotas) {
    const servicio = await prisma.servicioContratado.findUnique({
      where: { id: servicioId },
      select: { duracionMeses: true },
    });
    if (!servicio?.duracionMeses) {
      throw new CobranzaError(
        "Cuotas parejas necesita el número de cuotas (o que el servicio tenga duración en meses).",
      );
    }
  }
  const guardado = await prisma.$transaction(async (tx) => {
    /* La marca «contra entrega» de cada cuota, antes de cambiar el plan: la que la persona cambió se lleva a sus cobros
       (abajo). Las que no cambió no se tocan: en el cobro manda la marca puesta a mano (ver `ReconcileResult`). */
    const antes = await tx.cuotaPlan.findMany({
      where: { plan: { servicioId, activo: true } },
      select: { orden: true, contraEntrega: true },
    });
    const entregaAntes = new Map(antes.map((c) => [c.orden, c.contraEntrega]));
    /* Una suscripción confirmada desde un mes lo conserva cuando alguien la edita: sin él, el motor rellenaría los meses
       que se facturaron por fuera de Cobranza (tanda 3.2). */
    const anterior = await tx.planDePago.findFirst({
      where: { servicioId, activo: true },
      orderBy: { createdAt: "desc" },
      select: { template: true, desdePeriodo: true },
    });
    const desdePeriodo =
      data.template !== "SUSCRIPCION"
        ? null
        : opciones.desdePeriodo !== undefined
          ? opciones.desdePeriodo
          : anterior?.template === "SUSCRIPCION"
            ? anterior.desdePeriodo
            : null;
    await tx.planDePago.updateMany({ where: { servicioId, activo: true }, data: { activo: false } });
    const plan = await tx.planDePago.create({
      data: {
        servicioId,
        template: data.template,
        numCuotas: data.numCuotas ?? null,
        notas: data.notas ?? null,
        desdePeriodo,
      },
    });
    if (data.cuotas.length > 0) {
      await tx.cuotaPlan.createMany({
        data: data.cuotas.map((c) => ({
          planId: plan.id,
          orden: c.orden,
          base: c.base,
          valor: c.valor,
          offsetMeses: c.offsetMeses,
          descripcion: c.descripcion ?? null,
          fecha: c.fecha ? dayUTC(c.fecha) : null,
          contraEntrega: c.contraEntrega ?? false,
        })),
      });
    }
    const { cuentaId } = await tx.servicioContratado.findUniqueOrThrow({ where: { id: servicioId }, select: { cuentaId: true } });
    for (const [contraEntrega, ordenes] of cuotasConEntregaCambiada(entregaAntes, data.template === "PERSONALIZADO" ? data.cuotas : [])) {
      /* Al quitar la marca se borra también la entrega: si después alguien la vuelve a marcar, la entrega se confirma de
         nuevo (no reaparece una vieja). Queda en la bitácora, como el botón del cronograma. */
      const { count } = await tx.cobro.updateMany({
        where: { servicioId, numCuota: { in: ordenes }, estado: { not: "COBRADO" } },
        data: contraEntrega ? { contraEntrega } : { contraEntrega, entregadoEn: null, entregaConfirmadaPor: null },
      });
      if (count > 0) {
        await tx.bitacoraCobro.create({
          data: {
            cuentaId,
            tipo: "NOTA",
            contenido: `Al guardar el plan, ${count === 1 ? "la cuota" : "las cuotas"} ${ordenes.join(", ")} ${contraEntrega ? "pasaron a ser contra entrega" : "dejaron de ser contra entrega"}.`,
          },
        });
      }
    }
    return { plan, cuentaId };
  });
  /* Un plan que ahora cuadra ya no es «plan descuadrado». Después de la transacción: el plan ya
     quedó guardado pase lo que pase con el cierre. */
  await cerrarAlertasPorClave(guardado.cuentaId, crDateParts(new Date()).dateKey);
  return guardado.plan;
}

// ── CHOKEPOINT: materialización de cobros ───────────────────────────────────────

export interface GenerateResult {
  created: number;
  updated: number;
  deleted: number;
  catchUp: number;
  untouched: number;
}

/**
 * Todo lo que se puede saber ANTES de escribir: las lecturas, las cuatro validaciones y el
 * cómputo puro del motor.
 *
 * ── POR QUÉ ESTÁ PARTIDO ────────────────────────────────────────────────────────
 * El corte ya existía en el código —lecturas y funciones puras primero, una sola
 * `$transaction` después—, solo que no tenía nombre. Ponérselo permite **mostrar lo que va a
 * pasar antes de que pase**: el diálogo que pide confirmación pinta exactamente esto.
 *
 * ⛔ NO se hace con un flag `dryRun: boolean` en `generateCobros`. Un booleano que decide si
 * una función escribe o no es la clase de bandera que alguien invierte por accidente, y el
 * accidente acá borra cobros.
 *
 * ⚠ Tira igual que antes: 404 sin servicio, 400 sin plan activo, 400 sin fecha de inicio, y
 * **409 si el plan no suma el total del servicio**. Quien quiera el detalle sin la excepción
 * tiene que atraparla — es a propósito: son las mismas reglas, no una copia relajada.
 */
export interface PlanDeMaterializacion {
  servicio: {
    id: string;
    cuentaId: string;
    moneda: ServicioEngineInput["moneda"];
    /** Las filas crudas de los cobros: hacen falta para snapshotear antes de tocar nada. */
    cobros: Array<{
      id: string;
      numCuota: number | null;
      periodo: string;
      monto: number;
      estado: string;
      origen: string;
      fechaProgramadaISO: string;
      fechaEmisionISO: string | null;
      facturadoPor: string | null;
      referenciaExterna: string | null;
      /** El número de la factura: es el que queda en la fila de evidencia si se la suelta. */
      numeroFactura: string | null;
      promesaPagoISO: string | null;
    }>;
  };
  planId: string;
  servicioInput: ServicioEngineInput;
  planInput: PlanEngineInput;
  existentes: CobroExistente[];
  drafts: CobroDraft[];
  rec: ReconcileResult;
  regulares: CobroDraft[];
  catchUp: CobroDraft[];
}

export async function planificarCobros(servicioId: string, todayISO: string): Promise<PlanDeMaterializacion> {
  const servicio = await prisma.servicioContratado.findUnique({
    where: { id: servicioId },
    include: {
      cuenta: { select: { id: true, diaCobroAncla: true } },
      planes: { where: { activo: true }, include: { cuotas: { orderBy: { orden: "asc" } } }, take: 1 },
      cobros: true,
    },
  });
  if (!servicio) throw new CobranzaError("El servicio no existe.", 404);
  const plan = servicio.planes[0];
  if (!plan) throw new CobranzaError("El servicio no tiene un plan de pago activo. Configúralo primero.");
  if (!servicio.fechaInicioFacturacion) {
    throw new CobranzaError(
      "El servicio no tiene fecha de inicio de facturación — no se generan cobros (pendiente de datos).",
    );
  }

  const servicioInput: ServicioEngineInput = {
    id: servicio.id,
    montoTotal: Number(servicio.montoTotal),
    moneda: servicio.moneda as ServicioEngineInput["moneda"],
    fechaInicioFacturacion: isoDay(servicio.fechaInicioFacturacion),
    duracionMeses: servicio.duracionMeses,
    diaCobroAncla: servicio.cuenta.diaCobroAncla,
  };
  const planInput: PlanEngineInput = {
    template: plan.template as PlanEngineInput["template"],
    numCuotas: plan.numCuotas,
    // La clave solo aparece cuando se usa: lo de siempre sale idéntico.
    ...(plan.desdePeriodo ? { desdePeriodo: plan.desdePeriodo } : {}),
    cuotas: plan.cuotas.map((c) => ({
      orden: c.orden,
      base: c.base as "PORCENTAJE" | "MONTO_FIJO",
      valor: Number(c.valor),
      offsetMeses: c.offsetMeses,
      descripcion: c.descripcion,
      fechaISO: isoDay(c.fecha),
      contraEntrega: c.contraEntrega,
    })),
  };
  const existentes: CobroExistente[] = servicio.cobros.map((c) => ({
    id: c.id,
    numCuota: c.numCuota,
    estado: c.estado,
    origen: c.origen,
    fechaEmision: isoDay(c.fechaEmision),
    fechaProgramadaISO: isoDay(c.fechaProgramada)!,
    monto: Number(c.monto),
    contraEntrega: c.contraEntrega,
  }));

  // Guardarraíl de montos (fase 3): un plan descuadrado puede GUARDARSE (sigue
  // editable y la alerta MONTOS_DESCUADRADOS avisa), pero NO se materializa —
  // cobros que no suman el total del servicio jamás cuadran después. SUSCRIPCION
  // y planes inválidos devuelven null y pasan (materializeCobros ya los maneja);
  // el rolling del digest es inmune por la misma razón.
  const sumaPlan = sumaPlanExpandido(
    { montoTotal: servicioInput.montoTotal, duracionMeses: servicioInput.duracionMeses },
    planInput,
  );
  if (sumaPlan != null && Math.abs(sumaPlan - servicioInput.montoTotal) > 0.01) {
    throw new CobranzaError(
      `El plan suma ${sumaPlan.toLocaleString("es-CR")} pero el servicio vale ${servicioInput.montoTotal.toLocaleString("es-CR")} ${servicioInput.moneda} — cuadra el plan antes de generar cobros.`,
      409,
    );
  }

  /* La suscripción llega por lo menos hasta la última cuota cargada: sin eso la de diciembre de IIA
     o Noelito se leía como sobrante y se borraba (engine.ts `OpcionesDeExpansion`). */
  const drafts = materializeCobros(servicioInput, planInput, {
    todayISO,
    ultimaCuotaCargada: ultimaCuotaCargada(existentes),
    // Con «desde» (tanda 3.2), las cuotas numeradas de antes siguen; los meses de antes sin cuota no se inventan.
    ...(plan.desdePeriodo ? { ultimaCuotaAntesDelDesde: ultimaCuotaAntesDe(servicio.cobros, plan.desdePeriodo) } : {}),
  });
  const rec = reconcileCobros(drafts, existentes);
  const { regulares, catchUp } = splitCatchUp(rec.toCreate, todayISO);

  return {
    servicio: {
      id: servicio.id,
      cuentaId: servicio.cuenta.id,
      moneda: servicioInput.moneda,
      cobros: servicio.cobros.map((c) => ({
        id: c.id,
        numCuota: c.numCuota,
        periodo: c.periodo,
        monto: Number(c.monto),
        estado: c.estado,
        origen: c.origen,
        fechaProgramadaISO: isoDay(c.fechaProgramada)!,
        fechaEmisionISO: isoDay(c.fechaEmision),
        facturadoPor: c.facturadoPor,
        referenciaExterna: c.referenciaExterna,
        numeroFactura: c.numeroFactura,
        promesaPagoISO: isoDay(c.promesaPago),
      })),
    },
    planId: plan.id,
    servicioInput,
    planInput,
    existentes,
    drafts,
    rec,
    regulares,
    catchUp,
  };
}

/**
 * La huella del cronograma que se le mostró a la persona.
 *
 * ⚠ Existe porque entre que el diálogo se abre y que alguien lo confirma pueden pasar horas —
 * un almuerzo, otra pestaña, o el sync de Odoo marcando una factura. Sin esto se confirmaría un
 * preview que ya no describe la realidad, y se soltarían facturas que hoy no corresponden.
 *
 * Lleva el plan y, por cada cobro, lo único que decide qué se puede tocar: estado, monto y si
 * tiene factura. NO lleva `updatedAt`, así que un guardado que no cambió nada de eso no
 * invalida el diálogo — se trata de cazar cambios reales, no cualquier escritura.
 */
export function huellaDelCronograma(p: PlanDeMaterializacion): string {
  /* Un envoltorio de una línea: la regla —y sobre todo QUÉ entra en la foto— vive en el módulo
     puro, donde se puede probar que cambiar el día de cobro la mueve. Acá solo se traduce la
     forma de la base a la del motor. */
  return huellaPura(
    p.planId,
    p.servicioInput,
    p.servicio.cobros.map((c) => ({
      id: c.id,
      estado: c.estado,
      monto: c.monto,
      fechaEmision: c.fechaEmisionISO,
    })),
  );
}

/**
 * Materializa/reconcilia los Cobros del servicio desde su plan activo. Idempotente:
 * re-ejecutar sin cambios de plan = 0 mutaciones (el botón del demo se puede apretar
 * dos veces). Los catch-up (períodos ya pasados) nacen origen=CATCH_UP + alerta
 * INCONSISTENCIA_CICLO para que Alex confirme. Deja rastro en BitacoraCobro.
 */
export async function generateCobros(
  servicioId: string,
  byEmail: string,
  todayISO: string,
): Promise<GenerateResult> {
  const p = await planificarCobros(servicioId, todayISO);
  const { servicio, planId, rec, regulares, catchUp } = p;
  /* Los catch-up que el plan ya corrió al futuro (Kaizen, 2026-09-11) vuelven a ser cuotas del plan.
     Sin esto quedaban con la etiqueta «catch-up» y su alerta pidiendo confirmar cuotas de 2027. */
  const yaNoSonCatchUp = catchUpYaNoVencidos(p.existentes, rec, todayISO);

  await prisma.$transaction(async (tx) => {
    const mkData = (d: (typeof regulares)[number], origen: "PLAN" | "CATCH_UP") => ({
      servicioId: servicio.id,
      cuentaId: servicio.cuentaId,
      planId,
      numCuota: d.numCuota,
      periodo: d.periodo,
      fechaProgramada: dayUTC(d.fechaProgramadaISO),
      monto: d.monto,
      moneda: servicio.moneda,
      origen,
      notas: d.descripcion ?? null,
      contraEntrega: d.contraEntrega ?? false,
    });
    if (regulares.length) await tx.cobro.createMany({ data: regulares.map((d) => mkData(d, "PLAN")) });
    if (catchUp.length) await tx.cobro.createMany({ data: catchUp.map((d) => mkData(d, "CATCH_UP")) });
    for (const u of rec.toUpdate) {
      await tx.cobro.update({
        where: { id: u.id },
        data: {
          fechaProgramada: dayUTC(u.fechaProgramadaISO),
          monto: u.monto,
          periodo: u.periodo,
        },
      });
    }
    if (yaNoSonCatchUp.length) {
      // Solo si nadie lo tocó entre la lectura y la transacción: uno facturado conserva su historia.
      await tx.cobro.updateMany({
        where: { id: { in: yaNoSonCatchUp }, origen: "CATCH_UP", estado: "PROGRAMADO", fechaEmision: null },
        data: { origen: "PLAN" },
      });
    }
    if (rec.toDelete.length) {
      /* Antes del delete, por la misma razón: después ya no hay a quién cerrarle la alerta. */
      await cerrarAlertasDeCobros(
        tx,
        rec.toDelete,
        "El acuerdo de pago cambió y este cobro dejó de existir.",
        byEmail,
      );
      await tx.cobro.deleteMany({ where: { id: { in: rec.toDelete } } });
    }

    if (regulares.length || catchUp.length || rec.toUpdate.length || rec.toDelete.length || yaNoSonCatchUp.length) {
      await tx.bitacoraCobro.create({
        data: {
          cuentaId: servicio.cuentaId,
          tipo: "ACTUALIZACION_IA",
          contenido:
            `Materialización de cobros por ${byEmail}: ${regulares.length + catchUp.length} nuevos (${catchUp.length} catch-up), ${rec.toUpdate.length} ajustados, ${rec.toDelete.length} eliminados` +
            (yaNoSonCatchUp.length
              ? `, ${yaNoSonCatchUp.length} catch-up que el plan corrió al futuro vuelven a ser cuotas del plan.`
              : "."),
        },
      });
    }
  });

  if (catchUp.length > 0) await alertarCatchUp(servicioId, servicio.cuentaId);
  /* Cierra lo que dejó de pasar en la cuenta: el catch-up que ya no lo es, el cobro borrado por
     otra vía, el plan que ya cuadra. Después de `alertarCatchUp`, que abre las de los catch-up nuevos. */
  await cerrarAlertasPorClave(servicio.cuentaId, todayISO);

  return {
    created: regulares.length + catchUp.length,
    updated: rec.toUpdate.length,
    deleted: rec.toDelete.length,
    catchUp: catchUp.length,
    untouched: rec.untouched.length,
  };
}

// ── CHOKEPOINT INV3: cambio de estado de un cobro ───────────────────────────────

/**
 * ÚNICA función que escribe Cobro.estado. Reglas:
 *  - estado=COBRADO exige byEmail (guard) → setea confirmadoPor/confirmadoEn +
 *    fechaCobro (default hoy). INV3: jamás COBRADO sin confirmadoPor.
 *  - Salir de COBRADO exige motivo (400 sin él), limpia la tripleta (confirmadoPor/En +
 *    fechaCobro) y deja en la bitácora quién lo había confirmado y quién lo revierte
 *    (lib/cobranza/reversion-cobro.ts).
 *  - Marcar facturado (fechaEmision de null a fecha) exige el número de la factura o la marca
 *    «no tengo el número» con motivo; un número que ya está en otra cuenta da 409; revertir la
 *    factura limpia el número y su autoría (lib/cobranza/numero-factura.ts).
 *  - A quién y dónde se facturó (etapa 12) nunca se infiere: la sociedad tiene que ser de la cuenta,
 *    y en una cuenta que factura con dos sociedades por esa plataforma hay que decir cuál. Revertir
 *    la factura las limpia (lib/cobranza/sociedades.ts `resolverSociedad`).
 *  - fechaProgramada/monto SOLO editables mientras el cobro está PROGRAMADO (409).
 */
/**
 * El cliente de Prisma o el de una transacción. Existe para que este chokepoint pueda correr
 * DENTRO de una `$transaction` sin duplicar sus reglas.
 *
 * ⚠ Sin esto, liberar varias facturas y regenerar los cobros serían N+1 escrituras sueltas: si
 * el proceso muere en el medio quedan facturas revertidas, cobros sin regenerar, y un estado
 * que no es representable ni en el diálogo que lo pidió ni en un rollback.
 */
export type ClienteDb = Prisma.TransactionClient | typeof prisma;

/**
 * La versión transaccional del chokepoint. `cambiarEstadoCobro` es un envoltorio de una línea.
 *
 * ⛔ Toda regla vive acá y en ningún otro lado: INV3 (COBRADO exige `confirmadoPor`), el 409 de
 * la comisión ya liquidada, el 409 de editar monto o fecha fuera de PROGRAMADO, la limpieza de
 * la autoría al revertir y la bitácora de la promesa de pago. Escribir una
 * segunda función que toque `Cobro.estado` sería tener dos versiones de esas reglas.
 */
export async function cambiarEstadoCobroTx(
  db: ClienteDb,
  cobroId: string,
  patch: z.infer<typeof cobroPatchSchema>,
  byEmail: string,
) {
  const cobro = await db.cobro.findUnique({ where: { id: cobroId } });
  if (!cobro) throw new CobranzaError("El cobro no existe.", 404);

  if ((patch.fechaProgramada !== undefined || patch.monto !== undefined) && cobro.estado !== "PROGRAMADO") {
    throw new CobranzaError(
      "La fecha programada y el monto solo se editan mientras el cobro está PROGRAMADO.",
      409,
    );
  }

  /* Salir de COBRADO: la regla vive en reversion-cobro.ts y se decide ANTES de escribir nada.
     Un 400 por falta de motivo no puede dejar medio cambio aplicado. */
  const reversion = decidirReversion(
    {
      estado: cobro.estado,
      confirmadoPor: cobro.confirmadoPor,
      confirmadoEnISO: isoDay(cobro.confirmadoEn),
      fechaCobroISO: isoDay(cobro.fechaCobro),
      fechaEmisionISO: isoDay(cobro.fechaEmision),
      facturadoPor: cobro.facturadoPor,
      referenciaExterna: cobro.referenciaExterna,
    },
    { estado: patch.estado, fechaEmisionISO: patch.fechaEmision, reversion: patch.reversion },
    byEmail,
    ESTADO_COBRO_LABEL,
  );
  if (reversion.tipo === "rechazo") throw new CobranzaError(reversion.mensaje, reversion.status);

  /* El número de la factura: la regla vive en numero-factura.ts y también se decide ANTES de
     escribir. El diálogo de «Sacar de Cobrado» lo manda dentro de `reversion`; vacío ahí = no lo
     toca. Dos números distintos en el mismo pedido no se resuelven eligiendo uno en silencio. */
  const numeroDeLaReversion = normalizarNumeroFactura(patch.reversion?.numeroFactura) ?? undefined;
  if (
    patch.numeroFactura !== undefined &&
    numeroDeLaReversion !== undefined &&
    normalizarNumeroFactura(patch.numeroFactura) !== numeroDeLaReversion
  ) {
    throw new CobranzaError("Llegaron dos números de factura distintos en el mismo cambio.", 400);
  }
  const numero = decidirNumeroFactura(
    {
      fechaEmisionISO: isoDay(cobro.fechaEmision),
      numeroFactura: cobro.numeroFactura ?? null,
      numeroFacturaPor: cobro.numeroFacturaPor ?? null,
      sinNumeroFacturaMotivo: cobro.sinNumeroFacturaMotivo ?? null,
    },
    {
      fechaEmisionISO: patch.fechaEmision,
      numeroFactura: patch.numeroFactura !== undefined ? patch.numeroFactura : numeroDeLaReversion,
      sinNumeroFacturaMotivo: patch.sinNumeroFacturaMotivo,
    },
    byEmail,
  );
  if (numero.tipo === "rechazo") throw new CobranzaError(numero.mensaje, numero.status);
  /* ⚠ Un documento le cobra a un solo cliente. En la MISMA cuenta el número sí se repite —una
     factura que cubre varias cuotas—, así que no es un unique de la base: es esta pregunta, con el
     mismo `db` que la escritura. Lo vigila INV33 por si alguien escribe por fuera. */
  if (numero.tipo === "escribir" && numero.numeroNuevo) {
    const enOtraCuenta = await db.cobro.findFirst({
      where: { numeroFactura: numero.numeroNuevo, cuentaId: { not: cobro.cuentaId } },
      select: { cuenta: { select: { client: { select: { name: true } } } } },
    });
    if (enOtraCuenta) {
      throw new CobranzaError(mensajeNumeroEnOtraCuenta(numero.numeroNuevo, enOtraCuenta.cuenta.client.name), 409);
    }
  }

  /* A quién y dónde se facturó (etapa 12): la regla vive en sociedades.ts y se decide ANTES de escribir.
     Las sociedades se leen solo si el pedido las toca, o si revierte una factura que las tenía anotadas. */
  let sociedad: DecisionDeSociedad = { tipo: "sin-cambios" };
  const tocaSociedad =
    patch.plataformaFactura !== undefined ||
    patch.sociedadFacturadaId !== undefined ||
    /* `!!` y no `!== null`: un cobro leído sin estas columnas las trae undefined, y eso no es «tenía sociedad». */
    (patch.fechaEmision === null && (!!cobro.plataformaFactura || !!cobro.sociedadFacturadaId));
  if (tocaSociedad) {
    /* Las de la cuenta, y la que el cobro tenía aunque ya no sea de la cuenta: hay que poder nombrarla. */
    const dondeBuscar: Prisma.OdooPartnerVinculoWhereInput[] = [{ cuentaId: cobro.cuentaId }];
    if (cobro.sociedadFacturadaId) dondeBuscar.push({ id: cobro.sociedadFacturadaId });
    const sociedades = await db.odooPartnerVinculo.findMany({
      where: { OR: dondeBuscar },
      select: { id: true, plataforma: true, odooPartnerNombre: true, odooPartnerId: true, cuentaId: true },
    });
    /* El documento del espejo con el número del cobro, solo cuando hay con qué compararlo: una sociedad con
       ficha de Odoo. Un número de otro cliente de Odoo no se anota a esta sociedad. */
    const elegida = patch.sociedadFacturadaId ? sociedades.find((s) => s.id === patch.sociedadFacturadaId) : undefined;
    const numeroFinal = numero.tipo === "escribir" ? numero.numeroFactura : cobro.numeroFactura;
    const documento =
      elegida && elegida.odooPartnerId !== null && numeroFinal
        ? await db.facturaOdoo.findFirst({
            where: { numero: numeroFinal, estadoEspejo: "VIGENTE" },
            select: { numero: true, odooPartnerId: true, odooPartnerNombre: true },
          })
        : null;
    sociedad = resolverSociedad(
      {
        cuentaId: cobro.cuentaId,
        fechaEmisionISO: isoDay(cobro.fechaEmision),
        plataformaFactura: cobro.plataformaFactura,
        sociedadFacturadaId: cobro.sociedadFacturadaId,
      },
      { fechaEmisionISO: patch.fechaEmision, plataformaFactura: patch.plataformaFactura, sociedadFacturadaId: patch.sociedadFacturadaId },
      sociedades.map((s) => ({
        id: s.id,
        plataforma: s.plataforma,
        nombre: s.odooPartnerNombre,
        odooPartnerId: s.odooPartnerId,
        cuentaId: s.cuentaId,
      })),
      byEmail,
      documento,
    );
    if (sociedad.tipo === "rechazo") throw new CobranzaError(sociedad.mensaje, sociedad.status);
  }

  const data: Prisma.CobroUpdateInput = {};
  if (patch.fechaProgramada !== undefined) data.fechaProgramada = dayUTC(patch.fechaProgramada);
  if (patch.monto !== undefined) data.monto = patch.monto;
  if (patch.fechaEmision !== undefined) {
    const nuevaFecha = patch.fechaEmision ? dayUTC(patch.fechaEmision) : null;
    data.fechaEmision = nuevaFecha;
    // Auditoría de "Marcar facturado" (Tanda B) — mismo espíritu que COBRADO/
    // confirmadoPor, patrón nuevo y paralelo (no toca la tripleta de COBRADO).
    if (nuevaFecha !== null && cobro.fechaEmision === null) {
      // null → seteada: se marca facturado ahora — exige autoría.
      if (!byEmail) throw new CobranzaError("Marcar facturado exige confirmación de un usuario.", 400);
      data.facturadoPor = byEmail;
      data.facturadoEn = new Date();
    } else if (nuevaFecha === null && cobro.fechaEmision !== null) {
      // seteada → null: se revierte (error de captura) — limpia la tripleta.
      data.facturadoPor = null;
      data.facturadoEn = null;
    }
    // fecha A → fecha B (edición, no un toggle): la autoría original no cambia.
  }
  /* ⚠ La única excepción a «la autoría original no cambia»: la marca la había puesto un cargador
     (`import:…`) y quien saca el cobro de verde es quien acaba de mirar la factura real. La firma
     vieja no se pierde: queda citada en la bitácora de la reversión. */
  if (reversion.tipo === "revertir" && reversion.refirmarFacturado) {
    data.facturadoPor = byEmail;
    data.facturadoEn = new Date();
  }
  /* Número y marca van juntos con su firma: quien los pone firma, y revertir la factura limpia los
     cuatro (el número viejo queda en la bitácora de abajo). INV34. */
  if (numero.tipo === "escribir") {
    data.numeroFactura = numero.numeroFactura;
    data.sinNumeroFacturaMotivo = numero.sinNumeroFacturaMotivo;
    data.numeroFacturaPor = numero.firmar ? byEmail : null;
    data.numeroFacturaEn = numero.firmar ? new Date() : null;
  }
  if (sociedad.tipo === "escribir") {
    data.plataformaFactura = sociedad.plataformaFactura;
    data.sociedadFacturada = sociedad.sociedadFacturadaId
      ? { connect: { id: sociedad.sociedadFacturadaId } }
      : { disconnect: true };
  }
  // ReconciliationPort v1: referencia externa opcional (número de depósito o transferencia).
  if (patch.referenciaExterna !== undefined) data.referenciaExterna = patch.referenciaExterna;
  if (patch.notas !== undefined) data.notas = patch.notas;

  // Promesa de pago (fase 3): fecha en que el cliente prometió pagar. No aplica
  // sobre un COBRADO (ya llegó) y NO se limpia al cobrar (trazabilidad de si
  // cumplió). Es MARCA, no descuento (decisión de Alex, 2026-09-12): no cambia el
  // semáforo ni las métricas, y tampoco toca las alertas del cobro.
  if (patch.promesaPago !== undefined) {
    /* ⚠ El 409 solo si de verdad se está poniendo una promesa. Mandar `null` sobre un COBRADO
       que nunca tuvo promesa no es un error: es un no-op, y rechazarlo hacía que liberar una
       factura dependiera del orden en que se validan cosas que no se están cambiando. */
    if (cobro.estado === "COBRADO" && patch.promesaPago) {
      throw new CobranzaError("El cobro ya está COBRADO — la promesa no aplica.", 409);
    }
    data.promesaPago = patch.promesaPago ? dayUTC(patch.promesaPago) : null;
  }

  if (patch.estado !== undefined && patch.estado !== cobro.estado) {
    if (patch.estado === "COBRADO") {
      if (!byEmail) throw new CobranzaError("Marcar COBRADO exige confirmación de un usuario.", 400);
      data.estado = "COBRADO";
      data.confirmadoPor = byEmail;
      data.confirmadoEn = new Date();
      data.fechaCobro = patch.fechaCobro ? dayUTC(patch.fechaCobro) : new Date();
    } else {
      data.estado = patch.estado;
      if (cobro.estado === "COBRADO") {
        // ⚠ ÚNICA concesión al chokepoint por las comisiones de vendedor: si la
        // comisión de este cobro YA se liquidó, revertirlo dejaría una comisión
        // pagada sobre plata que Nexus dice que nunca entró. La comisión
        // devengada es derivada y se recalcula sola; la LIQUIDADA está congelada
        // y hay que deshacerla a mano primero.
        // Es un count server-side y el mensaje NO lleva montos: quien revierte
        // un cobro es ADMIN y las comisiones de vendedor son SUPER_ADMIN-only.
        const liquidadas = await db.comisionVendedor.count({
          where: { cobroIds: { has: cobroId } },
        });
        if (liquidadas > 0) {
          throw new CobranzaError(
            "Este cobro ya entró en una comisión liquidada. Hay que deshacer la liquidación antes de revertirlo.",
            409,
          );
        }
        // Revertir un COBRADO limpia la confirmación (queda rastro en updatedAt/bitácora).
        data.confirmadoPor = null;
        data.confirmadoEn = null;
        data.fechaCobro = null;
      }
    }
  } else if (patch.fechaCobro !== undefined) {
    data.fechaCobro = patch.fechaCobro ? dayUTC(patch.fechaCobro) : null;
  }

  const updated = await db.cobro.update({ where: { id: cobroId }, data });

  /* La bitácora de la reversión, con el MISMO cliente de base que el cambio: si `db` es una
     transacción, o quedan los dos o no queda ninguno. Un cobro sacado de verde sin su rastro es
     el estado que esta regla existe para que no se pueda representar. */
  if (reversion.tipo === "revertir") {
    await db.bitacoraCobro.create({
      data: {
        cuentaId: cobro.cuentaId,
        cobroId,
        tipo: "NOTA",
        contenido: reversion.bitacora,
        usuarioEmail: byEmail,
      },
    });
  }

  /* Cada alta, cambio o baja del número deja su línea, con el mismo `db`: un número sin rastro de
     quién lo puso es lo que esta regla existe para no permitir. */
  if (numero.tipo === "escribir") {
    await db.bitacoraCobro.create({
      data: {
        cuentaId: cobro.cuentaId,
        cobroId,
        tipo: "NOTA",
        contenido: numero.bitacora,
        usuarioEmail: byEmail,
      },
    });
  }
  /* Y a quién se facturó, con el mismo `db`: la elección de una sociedad sin rastro de quién la hizo
     es lo que esta regla existe para no permitir. */
  if (sociedad.tipo === "escribir") {
    await db.bitacoraCobro.create({
      data: {
        cuentaId: cobro.cuentaId,
        cobroId,
        tipo: "NOTA",
        contenido: sociedad.bitacora,
        usuarioEmail: byEmail,
      },
    });
  }

  /* Un cobro confirmado no tiene nada que alertar: se cierran sus alertas con el mismo `db` que la
     confirmación, o quedan las dos cosas o ninguna. Hasta el 2026-09-12 se quedaban abiertas: 9
     alertas vivas hablaban de cobros ya cobrados. Firmado por el sistema, así la supresión de 7 días
     no las cuenta si el cobro vuelve a salir de Cobrado (lib/cobranza/alertas-cierre.ts). */
  if (patch.estado === "COBRADO" && cobro.estado !== "COBRADO") {
    await cerrarAlertasDeCobros(db, [cobroId], mensajeCobroConfirmado(byEmail), RESUELTA_POR_SISTEMA);
  }

  /**
   * ⚠ `!== undefined` NO alcanza: hay que comparar contra lo que había. Liberar una factura
   * manda `promesaPago: null` fijo para todos los cobros, y sin esta comparación cada uno
   * escribía «Promesa de pago retirada.» en la bitácora del cliente aunque nunca hubiera
   * habido promesa — en la misma bitácora que se lee para reconstruir qué pasó con la plata.
   *
   * ⛔ Registrar una promesa NO toca las alertas del cobro (decisión de Alex, 2026-09-12). Hasta
   * entonces las posponía hasta la fecha prometida y quitarla les borraba el posponer: medido ese
   * día, 18 de las 20 alertas pospuestas tenían justo la fecha de su promesa. Una factura vencida
   * con promesa sigue vencida y su alerta sigue a la vista. Y quitar la promesa ya no despierta en
   * silencio una alerta que alguien pospuso a mano por otro motivo. Lo vigila
   * lib/cobranza/promesa.test.ts.
   */
  const promesaAntes = cobro.promesaPago ? isoDay(cobro.promesaPago) : null;
  const promesaAhora = patch.promesaPago ?? null;
  if (patch.promesaPago !== undefined && promesaAhora !== promesaAntes) {
    await db.bitacoraCobro.create({
      data: {
        cuentaId: cobro.cuentaId,
        cobroId,
        tipo: "NOTA",
        contenido: patch.promesaPago
          ? `Promesa de pago registrada: el cliente prometió pagar el ${patch.promesaPago}.`
          : "Promesa de pago retirada.",
        usuarioEmail: byEmail,
      },
    });
  }

  return updated;
}

/**
 * El chokepoint de siempre para quien no trae transacción. Mismo comportamiento, misma firma.
 *
 * ⚠ Abre su propia transacción. Sin ella, sacar un cobro de COBRADO eran dos escrituras sueltas
 * —el cambio y su bitácora— y un corte en el medio dejaba el verde borrado sin rastro de quién lo
 * había confirmado, que es justo lo que la reversión existe para no perder. Lo mismo vale para la
 * promesa y su bitácora.
 */
export async function cambiarEstadoCobro(
  cobroId: string,
  patch: z.infer<typeof cobroPatchSchema>,
  byEmail: string,
) {
  return prisma.$transaction((tx) => cambiarEstadoCobroTx(tx, cobroId, patch, byEmail));
}

/**
 * «Usar el monto de la factura» (2026-10-06): la cuota toma el monto neto de SU factura de Odoo. Es la ÚNICA salida al
 * 409 de «el monto solo se edita mientras el cobro está PROGRAMADO» del chokepoint, y por eso vive al lado y es angosta:
 *  · toca el monto y nada más (ni el estado, ni la factura, ni las fechas);
 *  · el monto no lo manda nadie: es el de la factura, que el llamador ya validó contra el número anotado en el cobro;
 *  · si el cobro entró en una comisión de vendedor LIQUIDADA, no se toca (la comisión quedó congelada sobre el monto
 *    viejo): mismo 409 que revertir;
 *  · deja su línea en la bitácora del cobro, con el monto anterior y quién lo cambió, en la misma transacción.
 * Pedido de Alex (2026-10-05, ACCCSA): «el monto correcto es 712,50», el de la factura. ⛔ Nexus nunca escribe en Odoo.
 */
export async function alinearMontoConFacturaTx(
  db: ClienteDb,
  cobroId: string,
  factura: { numero: string; montoNeto: number },
  byEmail: string,
  sistema: "Odoo" | "Mercury" = "Odoo",
): Promise<{ antes: number; ahora: number }> {
  const cobro = await db.cobro.findUnique({ where: { id: cobroId }, select: { id: true, cuentaId: true, monto: true, moneda: true } });
  if (!cobro) throw new CobranzaError("El cobro no existe.", 404);
  const antes = Number(cobro.monto);
  const ahora = Math.round(factura.montoNeto * 100) / 100;
  if (!(ahora > 0)) throw new CobranzaError("La factura no tiene un monto que se pueda usar.", 409);
  if (Math.round(antes * 100) === Math.round(ahora * 100)) return { antes, ahora };
  const liquidadas = await db.comisionVendedor.count({ where: { cobroIds: { has: cobroId } } });
  if (liquidadas > 0) {
    throw new CobranzaError(
      "Este cobro ya entró en una comisión liquidada: su monto quedó congelado ahí. Hay que deshacer la liquidación antes de corregirlo.",
      409,
    );
  }
  await db.cobro.update({ where: { id: cobroId }, data: { monto: ahora } });
  const fmt = (n: number) => n.toLocaleString("es-CR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  await db.bitacoraCobro.create({
    data: {
      cuentaId: cobro.cuentaId,
      cobroId,
      tipo: "NOTA",
      contenido: `Monto corregido con el de la factura ${factura.numero} de ${sistema}: ${cobro.moneda} ${fmt(antes)} → ${fmt(ahora)}.`,
      usuarioEmail: byEmail,
    },
  });
  return { antes, ahora };
}

/** Los campos de una cuota que toca «lo que Nexus ordena solo» (lib/cobranza/libro/ordenar-server.ts). Fechas ISO. */
export interface FotoDeLaCuota {
  numeroFactura: string | null;
  numeroFacturaPor: string | null;
  numeroFacturaEn: string | null;
  sinNumeroFacturaMotivo: string | null;
  fechaEmision: string | null;
  facturadoPor: string | null;
  facturadoEn: string | null;
  monto: number;
  estado: string;
}

/** La foto de una cuota leída de la base. */
export function fotoDeLaCuota(c: {
  numeroFactura: string | null;
  numeroFacturaPor: string | null;
  numeroFacturaEn: Date | null;
  sinNumeroFacturaMotivo: string | null;
  fechaEmision: Date | null;
  facturadoPor: string | null;
  facturadoEn: Date | null;
  monto: Prisma.Decimal | number;
  estado: string;
}): FotoDeLaCuota {
  return {
    numeroFactura: c.numeroFactura,
    numeroFacturaPor: c.numeroFacturaPor,
    numeroFacturaEn: c.numeroFacturaEn?.toISOString() ?? null,
    sinNumeroFacturaMotivo: c.sinNumeroFacturaMotivo,
    fechaEmision: c.fechaEmision?.toISOString() ?? null,
    facturadoPor: c.facturadoPor,
    facturadoEn: c.facturadoEn?.toISOString() ?? null,
    monto: Number(c.monto),
    estado: c.estado,
  };
}

/**
 * «Deshacer» de lo que Nexus ordenó solo (2026-10-22): la cuota vuelve EXACTAMENTE a la foto de antes —número, su firma,
 * fecha de emisión y monto—. Es la otra excepción angosta al chokepoint, al lado de `alinearMontoConFacturaTx`, porque el
 * chokepoint no deja quitar un número sin poner la marca (regla 5 de numero-factura.ts) y lo que se deshace es una
 * escritura del sistema, no la de una persona:
 *  · solo si la cuota sigue como Nexus la dejó (`despues`): si alguien la tocó, o se cobró después, es 409 y se corrige a
 *    mano en la cuenta. Deshacer el número de una cuota que el sistema cobró sola le quitaría la evidencia (INV25);
 *  · el monto vuelve solo si no entró en una comisión liquidada (mismo 409 que `alinearMontoConFacturaTx`);
 *  · deja su línea en la bitácora, con quién lo deshizo.
 */
export async function deshacerOrdenDelSistemaTx(
  db: ClienteDb,
  cobroId: string,
  foto: { antes: FotoDeLaCuota; despues: FotoDeLaCuota },
  texto: string,
  byEmail: string,
): Promise<void> {
  const c = await db.cobro.findUnique({ where: { id: cobroId } });
  if (!c) throw new CobranzaError("La cuota ya no existe.", 404);
  const ahora = fotoDeLaCuota(c);
  const { antes, despues } = foto;
  const igual = (a: FotoDeLaCuota, b: FotoDeLaCuota) =>
    a.numeroFactura === b.numeroFactura && a.fechaEmision === b.fechaEmision && Math.round(a.monto * 100) === Math.round(b.monto * 100) && a.estado === b.estado;
  if (!igual(ahora, despues)) {
    throw new CobranzaError(
      "Esa cuota cambió desde que Nexus la ordenó (alguien la editó, o se cobró): corrígela a mano desde «Abrir la cuenta».",
      409,
    );
  }
  if (Math.round(antes.monto * 100) !== Math.round(despues.monto * 100)) {
    const liquidadas = await db.comisionVendedor.count({ where: { cobroIds: { has: cobroId } } });
    if (liquidadas > 0) {
      throw new CobranzaError("Esta cuota ya entró en una comisión liquidada: su monto quedó congelado ahí.", 409);
    }
  }
  const fecha = (iso: string | null) => (iso ? new Date(iso) : null);
  await db.cobro.update({
    where: { id: cobroId },
    data: {
      numeroFactura: antes.numeroFactura,
      numeroFacturaPor: antes.numeroFacturaPor,
      numeroFacturaEn: fecha(antes.numeroFacturaEn),
      sinNumeroFacturaMotivo: antes.sinNumeroFacturaMotivo,
      fechaEmision: fecha(antes.fechaEmision),
      facturadoPor: antes.facturadoPor,
      facturadoEn: fecha(antes.facturadoEn),
      monto: antes.monto,
    },
  });
  await db.bitacoraCobro.create({
    data: {
      cuentaId: c.cuentaId,
      cobroId,
      tipo: "NOTA",
      contenido: `${byEmail} deshizo lo que Nexus había ordenado solo: ${texto} La cuota vuelve a como estaba y Nexus no lo vuelve a ordenar.`,
      usuarioEmail: byEmail,
    },
  });
}

// ── Liberar una factura y recuadrar el cronograma ───────────────────────────────

export interface DecisionDeLiberacion {
  cobroId: string;
  /** Qué hacer con el documento. Ausente = el cobro no tenía factura: no hay nada que hacer. */
  decision?: "CANCELAR" | "REVERTIR";
  plataforma?: "MERCURY" | "ODOO" | "OTRA";
  motivo?: string;
}

export interface ResultadoLiberacion extends GenerateResult {
  liberados: number;
  alertasCerradas: number;
  /** Las líneas de trabajo que quedaron hacia el ERP. Nexus no las puede resolver solo. */
  solicitudes: Array<{ plataforma: string; decision: string; numero: string | null; monto: number }>;
}

/**
 * Suelta las facturas que el acuerdo nuevo ya no justifica y regenera el cronograma, **todo en
 * una sola transacción**.
 *
 * ── POR QUÉ NO SON N LLAMADAS DEL CLIENTE ───────────────────────────────────────
 * Es lo que la pantalla haría naturalmente: un PATCH por cobro y después un POST de generar.
 * Si el navegador se cierra después del segundo, quedan dos facturas sueltas, el resto de los
 * cobros sin regenerar, cero solicitudes al ERP y cero auditoría — un estado que **no es
 * representable ni en el diálogo que lo pidió ni en un rollback**. El fallo aceptable acá es
 * «no pasó nada».
 *
 * ── LO QUE SUELTA CADA LIBERACIÓN ───────────────────────────────────────────────
 * Quita la factura Y devuelve a PROGRAMADO. Hacen falta las dos: `esIntocable` mira el estado
 * y la fecha de emisión por separado, y ese es el nudo por el que «Revertir factura» —que solo
 * limpia la fecha— nunca desbloqueó nada.
 *
 * Y suelta la promesa de pago: una promesa sobre un monto que el acuerdo nuevo ya no pide marca
 * una fecha para una cifra que no existe.
 *
 * ⛔ NO escribe en el ERP. La factura la anula una persona; lo que queda de este lado es la
 * fila de `FacturaLiberada`, que es a la vez la evidencia y la línea de trabajo.
 */
export async function liberarYRegenerar(
  servicioId: string,
  decisiones: readonly DecisionDeLiberacion[],
  byEmail: string,
  todayISO: string,
  huellaEsperada?: string,
  corregirViaCobro = false,
): Promise<ResultadoLiberacion> {
  /* ⚠ PRIMERO se planifica, y recién después se libera. Las cuatro validaciones —incluido el
     409 de «el plan no suma el total del servicio»— no dependen de los cobros, así que
     validando antes es IMPOSIBLE el escenario «solté tres facturas y después la generación
     abortó por un plan descuadrado». */
  const previo = await planificarCobros(servicioId, todayISO);

  if (huellaEsperada && huellaDelCronograma(previo) !== huellaEsperada) {
    throw new CobranzaError(
      "El cronograma cambió desde que abriste esto. Vuelve a revisarlo antes de confirmar.",
      409,
    );
  }

  /* ⚠ Dos entradas para el MISMO cobro pasaban las cuatro validaciones porque las dos leen la
     misma fotografía: la segunda ya no encontraba el cobro bloqueado, pero nada la miraba.
     Quedaban dos líneas de trabajo hacia el ERP por el mismo documento, con instrucciones que
     se contradicen (uno lo anula, el otro le emite nota de crédito). */
  const repetido = decisiones.find((d, i) => decisiones.findIndex((o) => o.cobroId === d.cobroId) !== i);
  if (repetido) {
    throw new CobranzaError("Un mismo cobro no puede soltarse dos veces en la misma operación.", 400);
  }

  const porId = new Map(previo.servicio.cobros.map((c) => [c.id, c]));
  for (const d of decisiones) {
    const c = porId.get(d.cobroId);
    if (!c) throw new CobranzaError("Uno de los cobros a liberar no pertenece a este servicio.", 400);
    if (c.estado === "COBRADO") {
      throw new CobranzaError(
        `El cobro #${c.numCuota ?? "?"} está COBRADO: la plata entró. Revertir un cobro es otra decisión y se hace desde el cronograma.`,
        409,
      );
    }
    if (c.origen === "MANUAL") {
      throw new CobranzaError(
        `El cobro #${c.numCuota ?? "?"} se creó a mano: regenerar no lo iba a tocar, así que liberarlo no cambia nada.`,
        409,
      );
    }
    if (c.fechaEmisionISO === null && c.estado === "PROGRAMADO") {
      throw new CobranzaError(`El cobro #${c.numCuota ?? "?"} no está bloqueado: el motor ya lo ajusta solo.`, 409);
    }
    /* ⚠ La factura manda: con documento emitido hay que decir qué hacer con él, y sin documento
       no hay nada que decir. Al revés —exigir siempre una decisión— se escribía una línea de
       trabajo hacia el ERP por una factura que no existe, imposible de cerrar. */
    if (c.fechaEmisionISO !== null && (!d.decision || !d.plataforma)) {
      throw new CobranzaError(
        `El cobro #${c.numCuota ?? "?"} tiene factura emitida: hay que decir qué hacer con ella y dónde está.`,
        400,
      );
    }
  }

  const cuenta = await prisma.cuentaFinanciera.findUnique({
    where: { id: previo.servicio.cuentaId },
    select: { viaCobro: true, client: { select: { name: true } } },
  });
  const clienteNombre = cuenta?.client.name ?? "Cliente";

  /**
   * ⚠ La corrección del default mentiroso. `viaCobro` nace en ODOO y 16 cuentas internacionales
   * lo arrastran sin que nadie lo haya elegido — Wherex entre ellas, que factura por Mercury.
   * Acá alguien acaba de mirar la factura y decir dónde vive de verdad; se aprovecha para que el
   * dato deje de mentir, en vez de volver a preguntar lo mismo la próxima vez.
   *
   * ⛔ Solo si TODAS las decisiones coinciden. Si un servicio tiene facturas en dos plataformas,
   * la vía de la cuenta es una pregunta más grande que esta pantalla, y elegir una a dedo sería
   * cambiar un default equivocado por otro.
   */
  const plataformas = new Set(
    decisiones.map((d) => d.plataforma).filter((p): p is NonNullable<typeof p> => !!p),
  );
  const corregirVia =
    corregirViaCobro && plataformas.size === 1 && cuenta && !plataformas.has(cuenta.viaCobro)
      ? [...plataformas][0]
      : null;

  const solicitudes: ResultadoLiberacion["solicitudes"] = [];
  let alertasCerradas = 0;

  /**
   * ⚠ Con `timeout` explícito. El default de Prisma son 5 s, y esto encadena ~5 idas y vueltas
   * por factura soltada (evidencia + el chokepoint entero) más una por cada cobro ajustado. Con
   * el universo de hoy —2 servicios, 3 cobros— sobra; con un servicio largo o un mal minuto del
   * pooler, no. Falla cerrada (P2028 hace rollback de todo, que es el «todo o nada» que esta
   * función promete), pero caerse por reloj es un 500 opaco para quien apretó confirmar.
   */
  const res = await prisma.$transaction(async (tx) => {
    /* 1. La evidencia PRIMERO: se snapshotea antes de que `cambiarEstadoCobroTx` limpie la
          autoría. Si se hiciera después, `facturadoPor` ya sería null — que es exactamente el
          dato que esta tabla existe para no perder. */
    for (const d of decisiones) {
      const c = porId.get(d.cobroId)!;
      /* ⛔ Sin factura NO se escribe línea de trabajo. Soltar un cobro que salió de PROGRAMADO
         sin que nadie marcara la factura no le pide nada a nadie en ningún ERP: el rastro queda
         en la bitácora, que es donde va lo que pasó de este lado. */
      if (c.fechaEmisionISO === null) continue;
      const { decision, plataforma } = d;
      /* Ya lo validó el bucle de arriba. La guarda no es defensa contra el usuario: es para que
         el día que alguien mueva esa validación, esto reviente acá en vez de escribir una fila
         de evidencia a medias — que es el único dato que queda de una factura que hay que
         anular. Por eso una guarda y no un `!`. */
      if (!decision || !plataforma) {
        throw new CobranzaError(`Falta decir qué hacer con la factura del cobro #${c.numCuota ?? "?"}.`, 400);
      }
      await tx.facturaLiberada.create({
        data: {
          cuentaId: previo.servicio.cuentaId,
          servicioId: previo.servicio.id,
          cobroId: c.id,
          clienteNombre,
          numCuota: c.numCuota,
          periodo: c.periodo,
          monto: c.monto,
          moneda: previo.servicioInput.moneda,
          fechaEmision: c.fechaEmisionISO ? dayUTC(c.fechaEmisionISO) : null,
          /* ⚠ El número de la FACTURA, no la referencia del pago. La columna se llama así desde
             antes de que el cobro tuviera número propio; renombrarla pediría SQL con el código
             viejo corriendo. Hasta la etapa 7 se copiaba `referenciaExterna`, que en un cobro
             facturado y no cobrado —justo el que se suelta— casi nunca tenía nada. */
          referenciaExterna: c.numeroFactura,
          facturadoPor: c.facturadoPor,
          plataforma,
          decision,
          motivo: d.motivo ?? null,
          liberadaPor: byEmail,
        },
      });
      solicitudes.push({ plataforma, decision, numero: c.numeroFactura, monto: c.monto });
    }

    /* 2. Soltar, por el chokepoint: así no hay una segunda versión de sus reglas. */
    for (const d of decisiones) {
      await cambiarEstadoCobroTx(tx, d.cobroId, { estado: "PROGRAMADO", fechaEmision: null, promesaPago: null }, byEmail);
    }

    /* 3. Recién ahora se reconcilia, sobre el estado POST-liberación. Se relee de la
          transacción en vez de usar la fotografía previa: los liberados acaban de dejar de ser
          intocables, y reconciliar contra la foto vieja los volvería a saltear. */
    const existentes: CobroExistente[] = (
      await tx.cobro.findMany({
        where: { servicioId },
        select: { id: true, numCuota: true, estado: true, origen: true, fechaEmision: true, fechaProgramada: true, monto: true },
      })
    ).map((c) => ({
      id: c.id,
      numCuota: c.numCuota,
      estado: c.estado,
      origen: c.origen,
      fechaEmision: isoDay(c.fechaEmision),
      fechaProgramadaISO: isoDay(c.fechaProgramada)!,
      monto: Number(c.monto),
    }));
    const rec = reconcileCobros(previo.drafts, existentes);
    const { regulares, catchUp } = splitCatchUp(rec.toCreate, todayISO);
    // Misma regla que `generateCobros`: el catch-up que el plan corrió al futuro vuelve a PLAN.
    const yaNoSonCatchUp = catchUpYaNoVencidos(existentes, rec, todayISO);

    const mkData = (d: CobroDraft, origen: "PLAN" | "CATCH_UP") => ({
      servicioId,
      cuentaId: previo.servicio.cuentaId,
      planId: previo.planId,
      numCuota: d.numCuota,
      periodo: d.periodo,
      fechaProgramada: dayUTC(d.fechaProgramadaISO),
      monto: d.monto,
      moneda: previo.servicioInput.moneda,
      origen,
      notas: d.descripcion ?? null,
      contraEntrega: d.contraEntrega ?? false,
    });
    if (regulares.length) await tx.cobro.createMany({ data: regulares.map((d) => mkData(d, "PLAN")) });
    if (catchUp.length) await tx.cobro.createMany({ data: catchUp.map((d) => mkData(d, "CATCH_UP")) });
    for (const u of rec.toUpdate) {
      await tx.cobro.update({
        where: { id: u.id },
        data: {
          fechaProgramada: dayUTC(u.fechaProgramadaISO),
          monto: u.monto,
          periodo: u.periodo,
        },
      });
    }
    if (yaNoSonCatchUp.length) {
      await tx.cobro.updateMany({
        where: { id: { in: yaNoSonCatchUp }, origen: "CATCH_UP", estado: "PROGRAMADO", fechaEmision: null },
        data: { origen: "PLAN" },
      });
    }
    if (rec.toDelete.length) {
      alertasCerradas = await cerrarAlertasDeCobros(
        tx,
        rec.toDelete,
        "El acuerdo de pago cambió y este cobro dejó de existir.",
        byEmail,
      );
      await tx.cobro.deleteMany({ where: { id: { in: rec.toDelete } } });
    }

    /* Por el chokepoint de la vía: firma quién y cuándo, y la línea de la bitácora sale igual que en la
       ficha y en «Está en Mercury». Relee la vía adentro de la transacción: si otra pestaña ya la cambió,
       no escribe nada. */
    if (corregirVia) {
      await cambiarViaCobroTx(tx, {
        cuentaId: previo.servicio.cuentaId,
        nueva: corregirVia,
        actor: byEmail,
        motivo: "al cuadrar el cronograma confirmó que ahí viven las facturas de este servicio.",
      });
    }

    await tx.bitacoraCobro.create({
      data: {
        cuentaId: previo.servicio.cuentaId,
        tipo: "ACTUALIZACION_IA",
        /* La bitácora distingue los dos casos: soltar una factura le pide algo a una persona
           en el ERP; soltar un cobro sin factura no le pide nada a nadie. Meterlos en el mismo
           conteo hacía que la bitácora reclamara trabajo que no existe. */
        contenido:
          `Acuerdo de pago recuadrado por ${byEmail}: ` +
          (solicitudes.length
            ? `${solicitudes.length} factura(s) liberada(s) (${solicitudes.map((x) => x.decision.toLowerCase()).join(", ")})`
            : "sin facturas que anular") +
          (decisiones.length > solicitudes.length
            ? `, ${decisiones.length - solicitudes.length} cobro(s) soltado(s) sin factura emitida`
            : "") +
          `, ${regulares.length + catchUp.length} cobro(s) nuevo(s), ${rec.toUpdate.length} ajustado(s), ${rec.toDelete.length} eliminado(s).`,
        usuarioEmail: byEmail,
      },
    });

    return {
      created: regulares.length + catchUp.length,
      updated: rec.toUpdate.length,
      deleted: rec.toDelete.length,
      catchUp: catchUp.length,
      untouched: rec.untouched.length,
    };
  }, { timeout: 30_000, maxWait: 10_000 });

  /* ⚠ Fuera de la transacción, igual que en `generateCobros` y por la misma razón: `upsertAlertas`
     deduplica leyendo lo recién creado. Faltaba, y los cobros de períodos vencidos que este
     camino crea nacían sin nadie que los tuviera que confirmar. */
  if (res.catchUp > 0) await alertarCatchUp(servicioId, previo.servicio.cuentaId);
  // Lo que dejó de pasar en la cuenta con el acuerdo nuevo se cierra ya, no a la noche.
  const cerradasPorClave = await cerrarAlertasPorClave(previo.servicio.cuentaId, todayISO);

  return { ...res, liberados: decisiones.length, alertasCerradas: alertasCerradas + cerradasPorClave, solicitudes };
}

// ── Pago manual: un cobro que no salió de un plan ───────────────────────────────

/**
 * Registra un pago MANUAL: crea un Cobro origen=MANUAL (numCuota=null → intocable
 * por reconcileCobros, sobrevive a re-generate) sobre un servicio EXISTENTE, y lo
 * marca COBRADO por el chokepoint `cambiarEstadoCobro` (INV3: confirmadoPor del
 * guard). No hay pago flotante — el schema exige servicioId + cuentaId.
 */
export async function createCobroManual(
  input: z.infer<typeof cobroManualSchema>,
  byEmail: string,
) {
  const servicio = await prisma.servicioContratado.findUnique({
    where: { id: input.servicioId },
    select: { id: true, cuentaId: true },
  });
  if (!servicio) throw new CobranzaError("El servicio no existe.", 404);

  const periodo = input.periodo ?? input.fechaCobro.slice(0, 7);
  const cobro = await prisma.cobro.create({
    data: {
      servicioId: servicio.id,
      cuentaId: servicio.cuentaId,
      planId: null,
      numCuota: null, // MANUAL: reconcileCobros nunca lo toca
      periodo,
      fechaProgramada: dayUTC(input.fechaCobro),
      monto: input.monto,
      moneda: input.moneda,
      origen: "MANUAL",
      // estado default PROGRAMADO — el chokepoint lo pasa a COBRADO abajo.
      notas: "Pago manual",
    },
  });

  // Chokepoint INV3: única vía que escribe estado=COBRADO (setea confirmadoPor).
  await cambiarEstadoCobro(
    cobro.id,
    { estado: "COBRADO", fechaCobro: input.fechaCobro, referenciaExterna: input.referenciaExterna ?? null },
    byEmail,
  );

  await addBitacora(
    servicio.cuentaId,
    {
      tipo: "NOTA",
      contenido: `Pago manual registrado: ${input.monto.toLocaleString("es-CR")} ${input.moneda} (${input.fechaCobro})${input.referenciaExterna ? ` · ref. ${input.referenciaExterna}` : ""}.`,
      cobroId: cobro.id,
    },
    byEmail,
  );

  return cobro;
}

// ── Alertas: upsert con dedup (clon del runner del watchdog CS) ─────────────────

/*
 * `upsertAlertas` persiste drafts de alerta con dedup:
 *  - fila viva (ABIERTA/VISTA) → merge (occurrences++, lastDetectedAt, mensaje). Quién es «la
 *    fila viva» y qué se le cambia lo decide `resolverMergeAlerta` (lib/cobranza/alertas-merge.ts):
 *    las cuatro alertas del ciclo de un cobro comparten UNA fila, que sube; las demás van por clave
 *    y su urgencia solo ESCALA hacia arriba.
 *  - misma key RESUELTA/DESCARTADA hace <7 días → se suprime (no re-nag).
 *  - si no → fila nueva.
 * Drafts con cuentaId sustituto "client:*" (clientes sin cuenta) se SALTAN — no
 * hay FK destino; viajan solo en el snapshot/digest.
 */

/**
 * La alerta que pide confirmar los cobros de períodos ya vencidos.
 *
 * ⚠ Vive fuera de la transacción a propósito: `upsertAlertas` deduplica leyendo lo recién
 * creado, así que adentro no vería nada.
 *
 * ⚠⚠ Y es una función y no un bloque suelto porque **hay dos caminos que crean catch-up**:
 * «Generar cobros» y recuadrar el acuerdo desde el diálogo. El segundo se escribió sin esto y
 * los cobros nacían mudos: nadie los tenía que confirmar hasta el corte quincenal siguiente —
 * hasta 15 días de un cobro vencido sin que nada lo pidiera. Por el botón viejo, la misma
 * alerta salía en el acto.
 */
async function alertarCatchUp(servicioId: string, cuentaId: string): Promise<void> {
  const cobrosCatchUp = await prisma.cobro.findMany({
    where: { servicioId, origen: "CATCH_UP", estado: "PROGRAMADO" },
    select: { id: true, fechaProgramada: true, monto: true },
  });
  if (cobrosCatchUp.length === 0) return;
  const cliente = await prisma.cuentaFinanciera.findUnique({
    where: { id: cuentaId },
    select: { client: { select: { name: true } } },
  });
  await upsertAlertas(
    cobrosCatchUp.map((c) => ({
      dedupeKey: `INCONSISTENCIA_CICLO:${cuentaId}:${c.id}`,
      tipo: "INCONSISTENCIA_CICLO" as const,
      urgencia: "MEDIA" as const,
      cuentaId,
      cobroId: c.id,
      mensaje: `${cliente?.client.name ?? "Cliente"}: cobro de catch-up generado por desfase de arranque (${isoDay(c.fechaProgramada)}) — pendiente de tu confirmación.`,
      evidencia: { servicioId, fechaProgramada: isoDay(c.fechaProgramada), monto: Number(c.monto) },
    })),
  );
}

export async function upsertAlertas(drafts: AlertaDraft[]): Promise<{ created: number; merged: number; suppressed: number }> {
  let created = 0;
  let merged = 0;
  let suppressed = 0;
  const hace7d = new Date(Date.now() - 7 * 86_400_000);

  for (const d of drafts) {
    if (d.cuentaId.startsWith("client:")) continue; // sin cuenta → solo snapshot/digest

    /* Una fila por cobro, que sube (lib/cobranza/alertas-merge.ts): las cuatro alertas del ciclo de
       un cobro buscan su fila por el cobro, no por la clave; las demás, por la clave como siempre. */
    const { dedupeKey, cobroDeLaFamilia } = filasQueLeImportan(d);
    const vivas = await prisma.alertaCobro.findMany({
      where: {
        estado: { in: ["ABIERTA", "VISTA"] },
        OR: [
          { dedupeKey },
          ...(cobroDeLaFamilia ? [{ cobroId: cobroDeLaFamilia, tipo: { in: [...FAMILIA_DEL_COBRO] } }] : []),
        ],
      },
      select: { id: true, dedupeKey: true, tipo: true, urgencia: true, cobroId: true, lastDetectedAt: true },
    });
    const decision = resolverMergeAlerta(d, vivas);
    if (decision.accion === "fundir") {
      await prisma.alertaCobro.update({
        where: { id: decision.id },
        data: {
          occurrences: { increment: 1 },
          lastDetectedAt: new Date(),
          tipo: decision.tipo,
          dedupeKey: decision.dedupeKey,
          mensaje: decision.mensaje,
          urgencia: decision.urgencia,
          evidencia: (decision.evidencia ?? undefined) as Prisma.InputJsonValue | undefined,
          /* ⚠ La ÚNICA escritura automática de `posponerHasta`: la alerta subió de situación (a
             PROMESA_INCUMPLIDA, o de «falta facturar» a COBRO_VENCIDO), así que lo que alguien vio o
             pospuso era otra situación. Fuera de esos casos el merge no toca ni el estado ni el
             posponer, y el «Posponer» manual sigue valiendo entre cortes. Lo vigila
             lib/cobranza/promesa.test.ts. */
          ...(decision.reabrir
            ? { estado: "ABIERTA" as const, vistaEn: null, vistaPor: null, posponerHasta: null }
            : {}),
        },
      });
      merged++;
      continue;
    }

    const cerradaReciente = await prisma.alertaCobro.findFirst({
      where: {
        dedupeKey: d.dedupeKey,
        estado: { in: ["RESUELTA", "DESCARTADA"] },
        updatedAt: { gte: hace7d },
        /* ⚠ Solo lo que cerró una persona. Lo que cerró el sistema (la situación desapareció, el
           cobro se confirmó) y vuelve a pasar es una alerta nueva: un cobro sacado de Cobrado por
           error no puede pasar una semana sin su vencido (lib/cobranza/alertas-cierre.ts, regla 5). */
        OR: [{ resueltaPor: null }, { resueltaPor: { not: RESUELTA_POR_SISTEMA } }],
      },
    });
    if (cerradaReciente) {
      suppressed++;
      continue;
    }

    await prisma.alertaCobro.create({
      data: {
        cuentaId: d.cuentaId,
        cobroId: d.cobroId ?? null,
        tipo: d.tipo,
        urgencia: d.urgencia,
        mensaje: d.mensaje,
        evidencia: (d.evidencia ?? undefined) as Prisma.InputJsonValue | undefined,
        dedupeKey: d.dedupeKey,
      },
    });
    created++;
  }
  return { created, merged, suppressed };
}

export async function patchAlerta(
  alertaId: string,
  patch: z.infer<typeof alertaPatchSchema>,
  byEmail: string,
) {
  const data: Prisma.AlertaCobroUpdateInput = {};
  if (patch.estado !== undefined) {
    data.estado = patch.estado as never;
    if (patch.estado === "VISTA") {
      data.vistaEn = new Date();
      data.vistaPor = byEmail;
    }
    if (patch.estado === "RESUELTA" || patch.estado === "DESCARTADA") {
      data.resueltaEn = new Date();
      data.resueltaPor = byEmail;
    }
    if (patch.estado === "ABIERTA") {
      data.vistaEn = null;
      data.vistaPor = null;
      data.resueltaEn = null;
      data.resueltaPor = null;
    }
  }
  // Snooze manual: posponer NO cambia el estado — la alerta sale del feed
  // (filtro en loadAlertas) y vuelve sola cuando la fecha llega.
  if (patch.posponerHasta !== undefined) {
    data.posponerHasta = patch.posponerHasta ? dayUTC(patch.posponerHasta) : null;
  }
  return prisma.alertaCobro.update({ where: { id: alertaId }, data });
}

// ── Bitácora ────────────────────────────────────────────────────────────────────

export async function addBitacora(
  cuentaId: string,
  data: z.infer<typeof bitacoraCreateSchema>,
  byEmail: string,
) {
  return prisma.bitacoraCobro.create({
    data: {
      cuentaId,
      cobroId: data.cobroId ?? null,
      tipo: data.tipo,
      contenido: data.contenido,
      usuarioEmail: byEmail,
    },
  });
}

// ── Costos recurrentes (fase 4 — SUPER_ADMIN-only) ──────────────────────────────
// ⚠ PRIVACIDAD: llamadas SOLO desde routes con guardCostosAccess. Reglas duras:
//  - Los mensajes de CobranzaError de costos NO llevan montos (van a logs/toasts).
//  - El CRUD de costos JAMÁS escribe en BitacoraCobro (ADMIN-visible) ni en
//    ninguna otra superficie visible para no-SUPER_ADMIN.
//  - Sin tracking de pago: un costo no tiene estado "pagado" ni semáforo.

const round4 = (n: number) => Math.round(n * 10_000) / 10_000;
const decimalONull = (d: Prisma.Decimal | null) => (d == null ? null : Number(d));
const hoyCR = () => crDateParts(new Date()).dateKey;

type MovimientoTipo = "ALTA" | "BAJA" | "REACTIVACION" | "PAUSA" | "CAMBIO_MONTO" | "ELIMINACION";

/**
 * Escribe un CostoMovimiento (historia append-only) con SNAPSHOT autosuficiente
 * del costo — SOLO desde las mutations de costos, en la MISMA transacción. Nunca
 * toca BitacoraCobro ni ninguna superficie no-SUPER_ADMIN.
 */
async function registrarMovimiento(
  tx: Prisma.TransactionClient,
  m: {
    costoId: string;
    tipo: MovimientoTipo;
    snapshot: {
      nombre: string;
      categoria: Prisma.CostoMovimientoCreateInput["categoria"];
      moneda: Prisma.CostoMovimientoCreateInput["moneda"];
      frecuencia: Prisma.CostoMovimientoCreateInput["frecuencia"];
      monto: Prisma.Decimal | number;
    };
    fechaEfectivaISO: string;
    usuarioEmail: string | null;
    notas?: string | null;
    montoAnterior?: number | null;
  },
) {
  await tx.costoMovimiento.create({
    data: {
      costoId: m.costoId,
      tipo: m.tipo,
      nombre: m.snapshot.nombre,
      categoria: m.snapshot.categoria,
      moneda: m.snapshot.moneda,
      frecuencia: m.snapshot.frecuencia,
      monto: m.snapshot.monto,
      montoAnterior: m.montoAnterior ?? null,
      fechaEfectiva: dayUTC(m.fechaEfectivaISO),
      usuarioEmail: m.usuarioEmail,
      notas: m.notas ?? null,
    },
  });
}

/**
 * `alCrear` (2026-11-13): algo más que tiene que pasar en la MISMA transacción que el alta, con el id del costo nuevo. Lo
 * usa «este gasto se repite» (lib/finanzas/gastos-reglas-server.ts) para atar el gasto a su fijo: si una de las dos
 * escrituras falla, no queda el fijo sin el gasto atado (y un segundo clic no crea otro).
 */
export async function createCosto(
  data: z.infer<typeof costoCreateSchema>,
  usuarioEmail: string,
  alCrear?: (tx: Prisma.TransactionClient, costoId: string) => Promise<void>,
) {
  if (data.teamMemberId) {
    const persona = await prisma.teamMember.findUnique({
      where: { id: data.teamMemberId },
      select: { id: true },
    });
    if (!persona) throw new CobranzaError("La persona vinculada no existe.", 400);
  }
  const finalizado = data.finalizadoEl != null;
  return prisma.$transaction(async (tx) => {
    const costo = await tx.costoRecurrente.create({
      data: {
        categoria: data.categoria,
        nombre: data.nombre,
        monto: data.monto,
        moneda: data.moneda,
        frecuencia: data.frecuencia,
        teamMemberId: data.teamMemberId ?? null,
        montoBase: data.montoBase ?? null,
        factorCargas: data.factorCargas != null ? round4(data.factorCargas) : null,
        activo: data.activo ?? true,
        notas: data.notas ?? null,
        presupuesto: data.presupuesto ?? null,
        finalizadoEl: finalizado ? dayUTC(data.finalizadoEl!) : null,
      },
    });
    // Un costo que nace finalizado (carga histórica de una baja) registra BAJA;
    // uno vigente registra ALTA (retroactiva si viene fechaEfectiva).
    await registrarMovimiento(tx, {
      costoId: costo.id,
      tipo: finalizado ? "BAJA" : "ALTA",
      snapshot: costo,
      fechaEfectivaISO: finalizado ? data.finalizadoEl! : (data.fechaEfectiva ?? hoyCR()),
      usuarioEmail,
      notas: data.motivoMovimiento ?? null,
    });
    if (alCrear) await alCrear(tx, costo.id);
    return { id: costo.id };
  });
}

export async function updateCosto(
  costoId: string,
  data: z.infer<typeof costoPatchSchema>,
  usuarioEmail: string,
) {
  const actual = await prisma.costoRecurrente.findUnique({ where: { id: costoId } });
  if (!actual) throw new CobranzaError("El costo no existe.", 404);

  // Cross-field sobre la fila MERGEADA (un partial puede traer teamMemberId sin
  // categoria, o base sin factor): la validación de forma la hizo Zod; acá se
  // valida la COHERENCIA del resultado final.
  const merged = {
    categoria: data.categoria ?? actual.categoria,
    teamMemberId: data.teamMemberId !== undefined ? data.teamMemberId : actual.teamMemberId,
    montoBase: data.montoBase !== undefined ? data.montoBase : decimalONull(actual.montoBase),
    factorCargas:
      data.factorCargas !== undefined ? data.factorCargas : decimalONull(actual.factorCargas),
  };
  const esSalario = merged.categoria === "SALARIO";
  if (!esSalario) {
    // Salir de SALARIO fuerza a soltar persona y helper base+factor.
    merged.teamMemberId = null;
    merged.montoBase = null;
    merged.factorCargas = null;
  }
  if ((merged.montoBase == null) !== (merged.factorCargas == null)) {
    throw new CobranzaError("Base y factor van juntos (o ninguno).", 400);
  }
  if (merged.teamMemberId) {
    const persona = await prisma.teamMember.findUnique({
      where: { id: merged.teamMemberId },
      select: { id: true },
    });
    if (!persona) throw new CobranzaError("La persona vinculada no existe.", 400);
  }

  // Detectar transiciones que generan movimientos (antes de escribir).
  const montoAnterior = Number(actual.monto);
  const montoCambia = data.monto !== undefined && data.monto !== montoAnterior;
  const activoCambia = data.activo !== undefined && data.activo !== actual.activo;
  const finalizadoActualISO = isoDay(actual.finalizadoEl);
  const finalizadoNuevoISO = data.finalizadoEl !== undefined ? data.finalizadoEl : undefined; // string|null|undefined
  const bajaSet =
    finalizadoNuevoISO !== undefined &&
    finalizadoNuevoISO !== null &&
    finalizadoNuevoISO !== finalizadoActualISO;
  const bajaLimpia =
    finalizadoNuevoISO !== undefined && finalizadoNuevoISO === null && finalizadoActualISO !== null;

  return prisma.$transaction(async (tx) => {
    const costo = await tx.costoRecurrente.update({
      where: { id: costoId },
      data: {
        ...(data.categoria !== undefined ? { categoria: data.categoria } : {}),
        ...(data.nombre !== undefined ? { nombre: data.nombre } : {}),
        ...(data.monto !== undefined ? { monto: data.monto } : {}),
        ...(data.moneda !== undefined ? { moneda: data.moneda } : {}),
        ...(data.frecuencia !== undefined ? { frecuencia: data.frecuencia } : {}),
        teamMemberId: merged.teamMemberId,
        montoBase: merged.montoBase,
        factorCargas: merged.factorCargas != null ? round4(merged.factorCargas) : null,
        ...(data.activo !== undefined ? { activo: data.activo } : {}),
        ...(data.notas !== undefined ? { notas: data.notas } : {}),
        ...(data.presupuesto !== undefined ? { presupuesto: data.presupuesto } : {}),
        ...(finalizadoNuevoISO !== undefined
          ? { finalizadoEl: finalizadoNuevoISO ? dayUTC(finalizadoNuevoISO) : null }
          : {}),
      },
    });
    const hoy = hoyCR();
    // CUÁNDO OCURRIÓ DE VERDAD. `createCosto` ya aceptaba `fechaEfectiva` y esta
    // mutación la ignoraba: el Zod la recibía, el PATCH la mandaba y acá se caía en
    // silencio, así que TODO cambio de monto quedaba fechado el día en que alguien lo
    // tecleó. Un aumento que arranca el 31 de agosto anotado con fecha de hoy le suma
    // el mes entero al costo de agosto — y ese número es el que sostiene el punto de
    // equilibrio. Sin fecha declarada se sigue usando hoy, que es el caso común.
    const cuando = data.fechaEfectiva ?? hoy;
    const emit = (tipo: MovimientoTipo, fechaEfectivaISO: string, extra?: { montoAnterior?: number; notas?: string | null }) =>
      registrarMovimiento(tx, {
        costoId: costo.id,
        tipo,
        snapshot: costo,
        fechaEfectivaISO,
        usuarioEmail,
        notas: extra?.notas ?? null,
        montoAnterior: extra?.montoAnterior ?? null,
      });
    // Un PATCH puede disparar varios movimientos (cambió monto Y pausó).
    if (montoCambia) await emit("CAMBIO_MONTO", cuando, { montoAnterior });
    if (activoCambia) await emit(data.activo ? "REACTIVACION" : "PAUSA", cuando);
    if (bajaSet) await emit("BAJA", finalizadoNuevoISO!, { notas: data.motivoMovimiento ?? null });
    if (bajaLimpia) await emit("REACTIVACION", cuando, { notas: data.motivoMovimiento ?? null });
    return { id: costo.id };
  });
}

export async function deleteCosto(costoId: string, usuarioEmail: string) {
  const actual = await prisma.costoRecurrente.findUnique({ where: { id: costoId } });
  if (!actual) throw new CobranzaError("El costo no existe.", 404);
  // ELIMINACION se registra ANTES del delete; el FK SetNull deja el movimiento
  // con costoId null (el snapshot lo hace autosuficiente).
  await prisma.$transaction(async (tx) => {
    await registrarMovimiento(tx, {
      costoId,
      tipo: "ELIMINACION",
      snapshot: actual,
      fechaEfectivaISO: hoyCR(),
      usuarioEmail,
    });
    await tx.costoRecurrente.delete({ where: { id: costoId } });
  });
}

// ── Comisiones de PARTNER (ingreso — superficie ADMIN) ──────────────────────────
// Lo que Smarteam GANA de un aliado. Llamadas desde routes con
// `guardCobranzaAccess`, NO con el de costos: es plata que entra.
// `registradoPor` sale del guard (trazabilidad, mismo espíritu que confirmadoPor).

export async function createComisionPartner(
  data: z.infer<typeof comisionPartnerCreateSchema>,
  byEmail: string,
) {
  if (data.clientId) {
    const cliente = await prisma.client.findUnique({
      where: { id: data.clientId },
      select: { id: true },
    });
    if (!cliente) throw new CobranzaError("El cliente vinculado no existe.", 400);
  }
  if (data.estado === "COBRADO" && data.monto === 0) {
    throw new CobranzaError(
      "Una comisión cobrada no puede ser cero. Si el aliado dijo que este período no hay comisión, regístrala por cobrar con el monto real en cero.",
      400,
    );
  }
  const c = await prisma.comisionPartner.create({
    data: {
      partner: data.partner,
      // ⚠ Sin esta línea la columna NUNCA se escribía desde la UI: el Zod la
      // aceptaba y el panel la mandaba, pero acá se caía en silencio y el único
      // escritor era el seed. Lo cazó la revisión adversarial de G3.
      partnerId: data.partnerId ?? null,
      concepto: data.concepto ?? null,
      monto: data.monto,
      moneda: data.moneda,
      fecha: dayUTC(data.fecha),
      clientId: data.clientId ?? null,
      notas: data.notas ?? null,
      registradoPor: byEmail,
      // El estado se puede declarar al anotar: una comisión que ya entró nace COBRADO
      // (con su confirmación, INV20) y una que se espera nace POR_COBRAR.
      // `confirmadoPor` sale del guard, NUNCA del body.
      // ⚠ Y la que se espera nace ESTIMADA. Sin esta línea la columna quedaba en su default
      // (false) y el reporte de equilibrio contaba una comisión que nadie cobró con el mismo
      // peso que la plata en el banco. Salvo que quien la anota diga que el monto es el real
      // (la factura o el aviso del aliado, 2026-10-21): entonces lleva su firma y su factura.
      montoEsProyeccion: montoEsProyeccionPara(data.estado, data.montoReal),
      ...(data.estado !== "COBRADO" && data.montoReal
        ? {
            facturaAliado: data.facturaAliado?.trim() || null,
            montoRealPor: byEmail,
            montoRealEn: new Date(),
          }
        : {}),
      ...(data.estado === "COBRADO"
        ? {
            estado: "COBRADO" as const,
            fechaCobro: dayUTC(data.fechaCobro ?? data.fecha),
            confirmadoPor: byEmail,
            confirmadoEn: new Date(),
          }
        : { estado: "POR_COBRAR" as const }),
    },
  });
  return { id: c.id };
}

/**
 * EL ÚNICO ESCRITOR del estado de cobro de una comisión de aliado.
 *
 * Molde: `pagarQuincena`. Por qué es un chokepoint y no un campo más del PATCH:
 * `estado = COBRADO` es una afirmación con consecuencia monetaria —significa "esta
 * plata entró"— y INV20 exige que alguien la firme. Cuando un estado así tiene dos
 * escritores, el invariante se rompe por el que nadie está mirando; ya pasó con los
 * cobros que entraron por script.
 *
 * Volver a POR_COBRAR limpia fecha y confirmación: si no, quedaría una comisión que
 * dice "todavía no entró" con la firma de quien confirmó que sí.
 */
export async function cambiarEstadoComisionPartner(
  comisionId: string,
  data: z.infer<typeof comisionPartnerEstadoSchema>,
  byEmail: string,
) {
  if (!byEmail) {
    throw new CobranzaError("Mover el estado de una comisión exige confirmación de un usuario.", 400);
  }
  const actual = await prisma.comisionPartner.findUnique({
    where: { id: comisionId },
    select: { id: true, estado: true, monto: true, montoEsProyeccion: true, montoRealEn: true, montoEstimado: true, montoDesdePartner: true },
  });
  if (!actual) throw new CobranzaError("La comisión no existe.", 404);
  if (data.estado === "COBRADO" && data.monto === undefined && Number(actual.monto) === 0) {
    throw new CobranzaError(
      "Esta comisión está en cero: no hay nada que cobrar. Si el aliado sí pagó, escribe el monto que entró.",
      400,
    );
  }
  if (actual.estado === data.estado) {
    throw new CobranzaError(
      data.estado === "COBRADO" ? "Esa comisión ya está cobrada." : "Esa comisión ya está por cobrar.",
      409,
    );
  }

  await prisma.comisionPartner.update({
    where: { id: comisionId },
    data: {
      estado: data.estado,
      // El monto real entra JUNTO con la confirmación. Lo que estaba registrado antes de
      // que la plata llegara era una proyección; firmarla sin poder corregirla sería
      // firmar un número que se sabe falso.
      ...(data.monto !== undefined ? { monto: data.monto } : {}),
      ...(data.montoBruto !== undefined ? { montoBruto: data.montoBruto } : {}),
      // Confirmar es, por definición, dejar de proyectar: alguien miró el banco. Y al
      // revertir vuelve a serlo — el número que queda es el que nadie confirmó —, salvo
      // que alguien haya registrado la factura del aliado (2026-10-21): ese monto sigue
      // siendo el real aunque la plata no haya entrado.
      montoEsProyeccion: montoEsProyeccionPara(data.estado, actual.montoRealEn !== null),
      // Lo que decía el estimado, para ver cuánto se movió. Se guarda al cobrar una
      // estimada con otro monto; se limpia si vuelve a ser estimada.
      ...(data.estado === "COBRADO" &&
      actual.montoEsProyeccion &&
      actual.montoEstimado === null &&
      data.monto !== undefined &&
      data.monto !== Number(actual.monto)
        ? { montoEstimado: actual.monto }
        : {}),
      ...(data.estado === "POR_COBRAR" && actual.montoRealEn === null ? { montoEstimado: null } : {}),
      ...(data.estado === "COBRADO"
        ? {
            // El refine del schema garantiza que la fecha viene: marcarla cobrada sin
            // ella la metería en la caja de un mes que nadie eligió.
            fechaCobro: dayUTC(data.fechaCobro!),
            confirmadoPor: byEmail,
            confirmadoEn: new Date(),
          }
        : { fechaCobro: null, confirmadoPor: null, confirmadoEn: null }),
      ...(data.notas !== undefined ? { notas: data.notas } : {}),
      // U25: confirmar con otro monto es escribirlo a mano; desde ahí el estimado de Partner no la vuelve a tocar.
      ...(actual.montoDesdePartner && data.monto !== undefined && data.monto !== Number(actual.monto)
        ? { montoDesdePartner: false }
        : {}),
    },
  });
  return { id: comisionId };
}

/**
 * Editar una comisión. Los datos descriptivos se cambian libremente; el MONTO y la
 * FECHA de una comisión ya COBRADA, no.
 *
 * ⚠ POR QUÉ SE BLOQUEA EN VEZ DE AUDITARSE. `estado = COBRADO` significa "esta plata
 * entró" y lleva la firma de quien lo afirmó (INV20). Dejar que este PATCH le cambie el
 * monto por debajo deja la firma apuntando a una cifra que ya no existe: el invariante
 * sigue verde y la afirmación es falsa. Corregir un monto confirmado tiene que pasar por
 * donde se confirmó — revertir a POR_COBRAR (que limpia fecha y firma) y volver a
 * confirmar con el número bueno. Es la misma disciplina de un cobro, y no hace falta
 * ninguna tabla de auditoría nueva: el rastro ES el ciclo de confirmación.
 */
export async function updateComisionPartner(
  comisionId: string,
  data: z.infer<typeof comisionPartnerPatchSchema>,
  byEmail: string,
) {
  const actual = await prisma.comisionPartner.findUnique({
    where: { id: comisionId },
    select: { id: true, estado: true, monto: true, fecha: true, montoEsProyeccion: true, montoDesdePartner: true },
  });
  if (!actual) throw new CobranzaError("La comisión no existe.", 404);
  const cambiaElMonto = data.monto !== undefined && Number(data.monto) !== Number(actual.monto);
  if (actual.estado === "COBRADO") {
    const cambiaFecha = data.fecha !== undefined && data.fecha !== isoDay(actual.fecha);
    if (cambiaElMonto || cambiaFecha) {
      throw new CobranzaError(
        "Esta comisión ya está confirmada como cobrada. Para corregir el monto o la fecha, reviértela a «por cobrar» y vuelve a confirmarla con el número bueno — así queda claro quién firmó qué.",
        409,
      );
    }
  }
  // Estimado → real (llegó la factura del aliado) o al revés. La regla es pura y tiene
  // pruebas; acá solo se traduce su negativa a un 409 para la persona.
  let origen;
  try {
    origen = cambioDeOrigenDelMonto(
      { estado: actual.estado, monto: Number(actual.monto), montoEsProyeccion: actual.montoEsProyeccion },
      { montoReal: data.montoReal, facturaAliado: data.facturaAliado },
      byEmail,
      new Date(),
    );
  } catch (e) {
    if (e instanceof OrigenDelMontoError) throw new CobranzaError(e.message, 409);
    throw e;
  }
  await prisma.comisionPartner.update({
    where: { id: comisionId },
    data: {
      ...origen,
      ...(data.partner !== undefined ? { partner: data.partner } : {}),
      ...(data.partnerId !== undefined ? { partnerId: data.partnerId ?? null } : {}),
      ...(data.concepto !== undefined ? { concepto: data.concepto } : {}),
      ...(data.monto !== undefined ? { monto: data.monto } : {}),
      ...(data.moneda !== undefined ? { moneda: data.moneda } : {}),
      ...(data.fecha !== undefined ? { fecha: dayUTC(data.fecha) } : {}),
      ...(data.clientId !== undefined ? { clientId: data.clientId } : {}),
      ...(data.notas !== undefined ? { notas: data.notas } : {}),
      // U25: el estimado de HubSpot lo arma Partner hasta que una persona escribe otro monto; desde ahí manda ella
      // y el job `comisiones-hubspot-estimado` no la vuelve a tocar (lib/cobranza/comision-hubspot.ts).
      ...(actual.montoDesdePartner && cambiaElMonto ? { montoDesdePartner: false } : {}),
    },
  });
  return { id: comisionId };
}

export async function deleteComisionPartner(comisionId: string) {
  const actual = await prisma.comisionPartner.findUnique({
    where: { id: comisionId },
    select: { id: true },
  });
  if (!actual) throw new CobranzaError("La comisión no existe.", 404);
  await prisma.comisionPartner.delete({ where: { id: comisionId } });
}

// ── Tarjetas de crédito (SUPER_ADMIN-only) ──────────────────────────────────────
// ⚠ Llamadas SOLO desde routes con guardCostosAccess. Una tarjeta NO emite
// `CostoMovimiento`: esa bitácora es la historia de un COSTO, y meter acá las
// altas y bajas de tarjetas la ensuciaría con eventos de otra naturaleza. La
// auditoría que sí lleva es la del saldo (`saldoPorEmail`/`saldoAlDia`), que es
// el único dato que una persona AFIRMA.
// ⚠ Y sin semáforo ni alertas: la prohibición transversal de costos sigue en pie
// aunque una tarjeta sí tenga fecha de corte.

export async function createTarjeta(data: z.infer<typeof tarjetaCreateSchema>) {
  if (data.titularTeamMemberId) {
    const persona = await prisma.teamMember.findUnique({
      where: { id: data.titularTeamMemberId },
      select: { id: true },
    });
    if (!persona) throw new CobranzaError("La persona titular no existe.", 400);
  }
  const tarjeta = await prisma.tarjetaCredito.create({
    data: {
      alias: data.alias,
      emisor: data.emisor ?? null,
      ultimos4: data.ultimos4 ?? null,
      moneda: data.moneda,
      limite: data.limite ?? null,
      titularTeamMemberId: data.titularTeamMemberId ?? null,
      diaCorte: data.diaCorte ?? null,
      diaPago: data.diaPago ?? null,
      activa: data.activa ?? true,
      notas: data.notas ?? null,
    },
  });
  return { id: tarjeta.id };
}

export async function updateTarjeta(tarjetaId: string, data: z.infer<typeof tarjetaPatchSchema>) {
  const actual = await prisma.tarjetaCredito.findUnique({
    where: { id: tarjetaId },
    select: { id: true },
  });
  if (!actual) throw new CobranzaError("La tarjeta no existe.", 404);

  if (data.titularTeamMemberId) {
    const persona = await prisma.teamMember.findUnique({
      where: { id: data.titularTeamMemberId },
      select: { id: true },
    });
    if (!persona) throw new CobranzaError("La persona titular no existe.", 400);
  }

  // ⚠ El saldo NO se toca desde acá: tiene su propia mutación porque exige
  // fecha de corte y autoría. Un PATCH genérico podría moverlo sin ninguna de
  // las dos y el disponible pasaría a ser un número sin respaldo.
  await prisma.tarjetaCredito.update({
    where: { id: tarjetaId },
    data: {
      ...(data.alias !== undefined ? { alias: data.alias } : {}),
      ...(data.emisor !== undefined ? { emisor: data.emisor } : {}),
      ...(data.ultimos4 !== undefined ? { ultimos4: data.ultimos4 } : {}),
      ...(data.moneda !== undefined ? { moneda: data.moneda } : {}),
      ...(data.limite !== undefined ? { limite: data.limite } : {}),
      ...(data.titularTeamMemberId !== undefined
        ? { titularTeamMemberId: data.titularTeamMemberId }
        : {}),
      ...(data.diaCorte !== undefined ? { diaCorte: data.diaCorte } : {}),
      ...(data.diaPago !== undefined ? { diaPago: data.diaPago } : {}),
      ...(data.activa !== undefined ? { activa: data.activa } : {}),
      ...(data.notas !== undefined ? { notas: data.notas } : {}),
    },
  });
  return { id: tarjetaId };
}

export async function deleteTarjeta(tarjetaId: string) {
  const actual = await prisma.tarjetaCredito.findUnique({
    where: { id: tarjetaId },
    select: { id: true },
  });
  if (!actual) throw new CobranzaError("La tarjeta no existe.", 404);
  // El puente cae por CASCADE: borrar la tarjeta no borra ningún costo, solo el
  // vínculo. Los costos siguen vivos y contando en el burn, que es lo correcto.
  await prisma.tarjetaCredito.delete({ where: { id: tarjetaId } });
}

/**
 * Registrar el saldo usado, con su fecha de corte y quién lo afirma. Es la
 * ÚNICA verdad del disponible: Nexus no lo deriva de los costos asignados.
 */
export async function registrarSaldoTarjeta(
  tarjetaId: string,
  data: z.infer<typeof tarjetaSaldoSchema>,
  usuarioEmail: string,
) {
  if (!usuarioEmail) {
    throw new CobranzaError("Registrar el saldo exige confirmación de un usuario.", 400);
  }
  const actual = await prisma.tarjetaCredito.findUnique({
    where: { id: tarjetaId },
    select: { id: true },
  });
  if (!actual) throw new CobranzaError("La tarjeta no existe.", 404);

  await prisma.tarjetaCredito.update({
    where: { id: tarjetaId },
    data: {
      saldoUsado: data.saldoUsado,
      saldoAlDia: dayUTC(data.saldoAlDia),
      saldoPorEmail: usuarioEmail,
    },
  });
  return { id: tarjetaId };
}

/** Asignar o quitar un costo recurrente de la tarjeta (la tabla puente). */
export async function asignarCostoATarjeta(
  tarjetaId: string,
  data: z.infer<typeof tarjetaCostoSchema>,
) {
  const [tarjeta, costo] = await Promise.all([
    prisma.tarjetaCredito.findUnique({ where: { id: tarjetaId }, select: { id: true } }),
    prisma.costoRecurrente.findUnique({ where: { id: data.costoId }, select: { id: true } }),
  ]);
  if (!tarjeta) throw new CobranzaError("La tarjeta no existe.", 404);
  if (!costo) throw new CobranzaError("El costo no existe.", 404);

  if (data.asignar) {
    // Idempotente: re-asignar lo ya asignado no es un error, es un no-op.
    await prisma.tarjetaCreditoCosto.upsert({
      where: { tarjetaId_costoId: { tarjetaId, costoId: data.costoId } },
      create: { tarjetaId, costoId: data.costoId },
      update: {},
    });
  } else {
    await prisma.tarjetaCreditoCosto.deleteMany({ where: { tarjetaId, costoId: data.costoId } });
  }
  return { id: tarjetaId };
}

// ── Libro de planilla (SUPER_ADMIN-only) ────────────────────────────────────────
// ⚠ Llamadas SOLO desde routes con guardCostosAccess.

/**
 * Materializa las dos filas de una quincena para TODOS los salarios activos.
 *
 * ⚠ CREATE-ONLY: nunca update, nunca delete. Si alguien sube un salario a mitad
 * de mes, un `toUpdate` reescribiría la Q2 pendiente al monto nuevo con la Q1 ya
 * pagada al viejo — y Q1+Q2 no daría ningún salario. Re-generar una quincena ya
 * generada es un NO-OP (`skipDuplicates` sobre el @@unique), no un error.
 *
 * La lista de personas se deriva ACÁ y no viene del cliente: así nadie puede
 * pedir que se materialice a alguien que ya no está en planilla.
 *
 * El monto sale de `montoQuincena` UNA vez y queda congelado como snapshot —
 * desde ese momento la fila es la verdad, no el costo.
 */
export async function generarQuincena(
  data: z.infer<typeof planillaGenerarSchema>,
): Promise<{ creadas: number; yaExistian: number; sinPersona: number }> {
  const quincenas = quincenasDelPeriodo(data.periodo);
  const dia = quincenas.find((q) => q.quincena === data.quincena);
  if (!dia) throw new CobranzaError("Período o quincena inválidos.", 400);

  const salarios = await prisma.costoRecurrente.findMany({
    where: { categoria: "SALARIO", activo: true, finalizadoEl: null },
    select: {
      nombre: true,
      monto: true,
      moneda: true,
      teamMemberId: true,
      teamMember: { select: { name: true } },
    },
  });

  // Un salario sin persona ligada no puede entrar: el @@unique del libro es
  // (persona, período, quincena), y con NULL los duplicados no colisionan — se
  // crearían filas repetidas en cada corrida. Se reportan para que alguien ate
  // ese costo a su TeamMember, en vez de meterlos a medias.
  const conPersona = salarios.filter((s) => s.teamMemberId !== null);
  const sinPersona = salarios.length - conPersona.length;

  const filas = conPersona.map((s) => ({
    sujetoTeamMemberId: s.teamMemberId!,
    sujetoNombre: s.teamMember?.name ?? s.nombre,
    periodo: data.periodo,
    quincena: data.quincena,
    fechaProgramada: dayUTC(dia.fechaProgramada),
    monto: montoQuincena(Number(s.monto), data.quincena),
    moneda: s.moneda,
  }));

  const res = await prisma.pagoPlanilla.createMany({ data: filas, skipDuplicates: true });
  return { creadas: res.count, yaExistian: filas.length - res.count, sinPersona };
}

/**
 * CHOKEPOINT del libro (INV18, espejo de INV3): marcar una quincena PAGADA exige
 * `byEmail` y deja `confirmadoPor`/`confirmadoEn`. Ninguna otra ruta escribe
 * `estado = PAGADO`.
 *
 * `fechaPago` default hoy: la plata suele salir días antes de que alguien la
 * registre, así que la fecha real se puede escribir hacia atrás.
 *
 * ⚠ Acá va a engancharse la liquidación de comisiones de esa persona (F3),
 * DENTRO de esta misma transacción — por eso ya es una `$transaction` aunque hoy
 * tenga un solo write: agregar el segundo no debe cambiar la forma.
 */
export async function pagarQuincena(
  pagoId: string,
  data: z.infer<typeof planillaPagarSchema>,
  byEmail: string,
) {
  if (!byEmail) {
    throw new CobranzaError("Marcar pagada una quincena exige confirmación de un usuario.", 400);
  }
  const actual = await prisma.pagoPlanilla.findUnique({ where: { id: pagoId } });
  if (!actual) throw new CobranzaError("La quincena no existe.", 404);
  if (actual.estado === "PAGADO") {
    throw new CobranzaError("Esa quincena ya está pagada.", 409);
  }

  return prisma.$transaction(async (tx) => {
    await tx.pagoPlanilla.update({
      where: { id: pagoId },
      data: {
        estado: "PAGADO",
        fechaPago: data.fechaPago ? dayUTC(data.fechaPago) : dayUTC(hoyCR()),
        confirmadoPor: byEmail,
        confirmadoEn: new Date(),
        ...(data.notas !== undefined ? { notas: data.notas } : {}),
      },
    });
    return { id: pagoId };
  });
}

/**
 * Editar una quincena PENDIENTE (corregir el monto sugerido antes de pagarla).
 * Un PAGADO es intocable: frena con 409 en vez de reescribir historia.
 */
export async function updatePagoPlanilla(
  pagoId: string,
  data: z.infer<typeof pagoPlanillaPatchSchema>,
) {
  const actual = await prisma.pagoPlanilla.findUnique({
    where: { id: pagoId },
    select: { estado: true },
  });
  if (!actual) throw new CobranzaError("La quincena no existe.", 404);
  if (actual.estado === "PAGADO") {
    throw new CobranzaError("Una quincena PAGADA no se edita.", 409);
  }
  await prisma.pagoPlanilla.update({
    where: { id: pagoId },
    data: {
      ...(data.monto !== undefined ? { monto: data.monto } : {}),
      ...(data.notas !== undefined ? { notas: data.notas } : {}),
    },
  });
  return { id: pagoId };
}

/**
 * Corregir una quincena YA PAGADA (2026-10-07, Alex: «pude editar solo una vez; cometí un error en uno y no pude volver
 * a editarlo»). Anotar una quincena desde el calendario la deja pagada, y una pagada era intocable: un dedazo quedaba
 * para siempre. Ahora se corrige el monto (y, si hace falta, la fecha de pago) y la corrección queda escrita en la fila
 * misma —quién, cuándo, de cuánto a cuánto— al final de sus notas. Sigue PAGADA y a nombre de quien la pagó (INV18):
 * esto corrige un dato, no vuelve a pagar. El aguinaldo y el punto de equilibrio leen el libro y se recalculan solos.
 */
export async function corregirQuincenaPagada(
  pagoId: string,
  data: { monto: number; fechaPago?: string },
  byEmail: string,
): Promise<{ id: string }> {
  if (!byEmail) throw new CobranzaError("Corregir una quincena pagada exige un usuario.", 400);
  const actual = await prisma.pagoPlanilla.findUnique({
    where: { id: pagoId },
    select: { estado: true, monto: true, moneda: true, fechaPago: true, notas: true },
  });
  if (!actual) throw new CobranzaError("La quincena no existe.", 404);
  if (actual.estado !== "PAGADO") {
    throw new CobranzaError("Esa quincena no está pagada: se corrige con «Corregir» del libro o desde la casilla.", 409);
  }
  const monto = Math.round(data.monto * 100) / 100;
  const antes = Number(actual.monto);
  const fechaAntes = actual.fechaPago ? actual.fechaPago.toISOString().slice(0, 10) : null;
  const fechaNueva = data.fechaPago ?? fechaAntes;
  if (monto === antes && fechaNueva === fechaAntes) return { id: pagoId };

  const cambios = [
    monto !== antes ? `monto ${antes.toFixed(2)} → ${monto.toFixed(2)} ${actual.moneda}` : null,
    fechaNueva !== fechaAntes ? `fecha de pago ${fechaAntes ?? "—"} → ${fechaNueva}` : null,
  ].filter(Boolean);
  const linea = `Corregida por ${byEmail} el ${hoyCR()}: ${cambios.join(", ")}.`;
  await prisma.pagoPlanilla.update({
    where: { id: pagoId },
    data: {
      monto,
      ...(fechaNueva && fechaNueva !== fechaAntes ? { fechaPago: dayUTC(fechaNueva) } : {}),
      notas: actual.notas ? `${actual.notas}\n${linea}` : linea,
    },
  });
  return { id: pagoId };
}

/**
 * «Completar las que faltan» (2026-10-06): genera de una vez las quincenas que no están en el libro —los huecos del
 * último año hasta la de hoy (`quincenasPorGenerar`)—. Pedido de Alex (2026-10-05): «hay meses que no están con
 * monto»: el libro se cortó en la 1.ª quincena de agosto y «Generar» solo creaba la de hoy.
 *
 * ⭐ Cada quincena con el salario que REGÍA en ella (`salarioVigenteEn`, los movimientos del catálogo con su fecha
 * efectiva), no con el de hoy: un aumento de septiembre no puede subir la quincena de agosto. Quien no estaba en esa
 * quincena (baja, pausa, o todavía no había entrado) no lleva fila. Una persona sin ningún movimiento en el catálogo
 * (sembrada sin bitácora) va con su salario actual, como hacía `generarQuincena`.
 *
 * Mismo contrato que `generarQuincena`: CREATE-ONLY y PENDIENTE. Nada queda pagado: lo marca una persona, con su fecha.
 * `soloLaDeHoy`: la que usa el job diario, para que la quincena en curso exista sin que nadie apriete nada.
 *
 * ⭐ Una quincena que quedó A MEDIAS también falta (2026-10-12, lib/cobranza/planilla-server.ts): completarla agrega a
 * quien no está, y la fila que ya existe no se toca (`skipDuplicates` sobre persona + período + quincena).
 */
export async function completarQuincenas(
  hoyISO: string,
  opciones: { soloLaDeHoy?: boolean } = {},
): Promise<{ quincenas: Array<{ periodo: string; quincena: 1 | 2; creadas: number }>; sinSalario: number }> {
  /* Por persona (lib/cobranza/planilla-server.ts). Un salario sin persona no entra, como en `generarQuincena`. */
  const { personas, sinSalario } = await cargarSalariosPorPersona();
  const lista = opciones.soloLaDeHoy ? [{ periodo: periodoDe(hoyISO), quincena: quincenaDe(hoyISO) }] : await quincenasQueFaltanGenerar(hoyISO, personas);
  if (lista.length === 0) return { quincenas: [], sinSalario: 0 };

  const quincenas: Array<{ periodo: string; quincena: 1 | 2; creadas: number }> = [];
  for (const q of lista) {
    const dia = quincenasDelPeriodo(q.periodo).find((x) => x.quincena === q.quincena);
    if (!dia) continue;
    const filas = [...personas.entries()].flatMap(([id, p]) => {
      const salario = salarioDeLaPersonaEn(p, dia.fechaProgramada);
      if (!salario) return [];
      return [
        {
          sujetoTeamMemberId: id,
          sujetoNombre: p.nombre,
          periodo: q.periodo,
          quincena: q.quincena,
          fechaProgramada: dayUTC(dia.fechaProgramada),
          monto: montoQuincena(salario.monto, q.quincena),
          moneda: salario.moneda as "CRC" | "USD",
        },
      ];
    });
    const res = filas.length > 0 ? await prisma.pagoPlanilla.createMany({ data: filas, skipDuplicates: true }) : { count: 0 };
    quincenas.push({ periodo: q.periodo, quincena: q.quincena, creadas: res.count });
  }
  return { quincenas, sinSalario };
}

/**
 * Anotar desde el calendario una quincena que FALTA (2026-10-06, pedido de Alex: «editar los espacios en blanco para
 * que Nexus recalcule»). Una quincena que ya pasó y no está en el libro se anota con el monto que escribe quien
 * supervisa, y queda PAGADA en la fecha de esa quincena, a su nombre (decisión de Elías: está anotando algo que ya se
 * pagó). El aguinaldo y el punto de equilibrio se recalculan solos: los dos leen el libro.
 *
 * Lo que NO decide el cliente: la moneda (la del salario que regía en esa quincena) ni el nombre (el de la persona).
 * Una quincena que todavía no llega no se anota acá. Pagarla pasa por `pagarQuincena`, el chokepoint de INV18.
 *
 * ⭐ Una quincena en la que el catálogo dice que NO ESTABA también se anota (2026-10-14, F-11 de Alex): Alexander
 * Vanegas tiene una baja el 16 de agosto y una reactivación el 22 de septiembre, y sí cobró esas quincenas. Lo que se
 * pagó manda sobre el catálogo. Va con la moneda de su último salario y queda escrito en la fila que el catálogo decía
 * otra cosa. Solo se rechaza a quien no tiene ningún salario en el catálogo.
 */
export async function anotarQuincenaPagada(
  data: { teamMemberId: string; periodo: string; quincena: 1 | 2; monto: number },
  byEmail: string,
  hoyISO: string,
): Promise<{ id: string }> {
  const dia = quincenasDelPeriodo(data.periodo).find((q) => q.quincena === data.quincena);
  if (!dia) throw new CobranzaError("Período o quincena inválidos.", 400);
  if (dia.fechaProgramada > hoyISO) {
    throw new CobranzaError("Esa quincena todavía no llegó: se anota cuando se pague.", 409);
  }
  const [persona, salarios, existe] = await Promise.all([
    prisma.teamMember.findUnique({ where: { id: data.teamMemberId }, select: { name: true } }),
    prisma.costoRecurrente.findMany({
      where: { categoria: "SALARIO", teamMemberId: data.teamMemberId },
      select: {
        monto: true,
        moneda: true,
        activo: true,
        finalizadoEl: true,
        movimientos: { select: { tipo: true, fechaEfectiva: true, monto: true, montoAnterior: true, moneda: true } },
      },
    }),
    prisma.pagoPlanilla.findFirst({
      where: { sujetoTeamMemberId: data.teamMemberId, periodo: data.periodo, quincena: data.quincena },
      select: { id: true },
    }),
  ]);
  if (!persona) throw new CobranzaError("Esa persona no existe.", 404);
  if (existe) throw new CobranzaError("Esa quincena ya está anotada: recarga la página.", 409);
  const movimientos: MovimientoDeSalario[] = salarios.flatMap((s) =>
    s.movimientos.map((m) => ({
      tipo: m.tipo,
      fechaEfectiva: m.fechaEfectiva.toISOString().slice(0, 10),
      monto: Number(m.monto),
      montoAnterior: m.montoAnterior === null ? null : Number(m.montoAnterior),
      moneda: m.moneda as string,
    })),
  );
  const actual = salarios.find((s) => s.activo && s.finalizadoEl === null);
  const vigente =
    movimientos.length > 0
      ? salarioVigenteEn(movimientos, dia.fechaProgramada)
      : actual
        ? { monto: Number(actual.monto), moneda: actual.moneda as string }
        : null;
  /* Sin salario en esa quincena: la moneda del último movimiento hasta esa fecha (o del primero, o del costo). */
  const ordenados = [...movimientos].sort((a, b) => a.fechaEfectiva.localeCompare(b.fechaEfectiva));
  const monedaDeRespaldo =
    ordenados.filter((m) => m.fechaEfectiva <= dia.fechaProgramada).at(-1)?.moneda ?? ordenados[0]?.moneda ?? (salarios[0]?.moneda as string | undefined);
  if (!vigente && !monedaDeRespaldo) {
    throw new CobranzaError("Esa persona no tiene salario en el catálogo: dale de alta el salario en Salarios y vuelve.", 409);
  }
  const moneda = vigente?.moneda ?? monedaDeRespaldo!;

  let id: string;
  try {
    const fila = await prisma.pagoPlanilla.create({
      data: {
        sujetoTeamMemberId: data.teamMemberId,
        sujetoNombre: persona.name,
        periodo: data.periodo,
        quincena: data.quincena,
        fechaProgramada: dayUTC(dia.fechaProgramada),
        monto: Math.round(data.monto * 100) / 100,
        moneda: moneda as "CRC" | "USD",
      },
      select: { id: true },
    });
    id = fila.id;
  } catch (e) {
    // Otra pestaña (o el job de las 6:00) la creó entre la lectura y el create: la llave única lo frena.
    if ((e as { code?: string }).code === "P2002") {
      throw new CobranzaError("Esa quincena ya está anotada: recarga la página.", 409);
    }
    throw e;
  }
  await pagarQuincena(
    id,
    {
      fechaPago: dia.fechaProgramada,
      ...(vigente ? {} : { notas: "Anotada aunque el catálogo de salarios decía que no estaba en planilla en esta quincena." }),
    },
    byEmail,
  );
  return { id };
}

/**
 * «Pagar la quincena» (2026-10-06): todas las filas PENDIENTES de una quincena, con la misma fecha. Cada una pasa por
 * `pagarQuincena`, el chokepoint de INV18: esto no escribe `PAGADO` por su cuenta, solo ahorra un clic por persona.
 * Si una falla, las anteriores quedan pagadas (cada una es su propia transacción) y el error dice cuántas alcanzó.
 */
export async function pagarQuincenaCompleta(
  data: { periodo: string; quincena: 1 | 2; fechaPago?: string; notas?: string | null },
  byEmail: string,
): Promise<{ pagadas: number }> {
  const pendientes = await prisma.pagoPlanilla.findMany({
    where: { periodo: data.periodo, quincena: data.quincena, estado: "PENDIENTE" },
    select: { id: true },
    orderBy: { sujetoNombre: "asc" },
  });
  if (pendientes.length === 0) throw new CobranzaError("Esa quincena no tiene nada pendiente de pagar.", 409);
  let pagadas = 0;
  for (const p of pendientes) {
    try {
      await pagarQuincena(p.id, { fechaPago: data.fechaPago, notas: data.notas }, byEmail);
      pagadas++;
    } catch (e) {
      if (e instanceof CobranzaError && pagadas > 0) {
        throw new CobranzaError(`Se pagaron ${pagadas} de ${pendientes.length}; la siguiente no: ${e.message}`, e.status);
      }
      throw e;
    }
  }
  return { pagadas };
}

/** Borrar una quincena PENDIENTE (se generó de más). Un PAGADO no se borra. */
export async function deletePagoPlanilla(pagoId: string) {
  const actual = await prisma.pagoPlanilla.findUnique({
    where: { id: pagoId },
    select: { estado: true },
  });
  if (!actual) throw new CobranzaError("La quincena no existe.", 404);
  if (actual.estado === "PAGADO") {
    throw new CobranzaError("Una quincena PAGADA no se borra.", 409);
  }
  await prisma.pagoPlanilla.delete({ where: { id: pagoId } });
}

// ── Gastos puntuales (fase 4.5 — SUPER_ADMIN-only) ──────────────────────────────
// Misma línea dura que los costos: sin tracking de pago, sin fuga de montos.

// ── Ingresos variables ──────────────────────────────────────────────────────────
// Entradas fuera del ciclo quincenal SIN servicio contratado detrás. No pasan por
// `cambiarEstadoCobro` porque NO son cobros: no hay factura, ni crédito, ni
// semáforo, ni INV3 que sostener. `registradoPor` deja la trazabilidad (mismo
// espíritu que confirmadoPor).
// ⚠ Desde la etapa 10 lo registrado acá NO ES VENTA (lib/cobranza/ingresos-no-venta.ts).

/** El 503 cuando el código llegó antes que scripts/sql/2026-09-12-10-ingreso-no-venta.sql. */
const FALTA_SQL_INGRESO_NO_VENTA =
  "La base todavía no tiene la categoría ni la referencia de los ingresos: falta aplicar scripts/sql/2026-09-12-10-ingreso-no-venta.sql. No se guardó nada.";

/**
 * Normaliza la referencia y frena la plata contada dos veces: si el mismo número ya es la factura de
 * un cobro, esa plata ya está en lo facturado. El orden inverso (marcar facturado con un número ya
 * cargado acá) no pasa por esta función: lo vigila INV35.
 */
async function referenciaSinDobleConteo(texto: string | null | undefined): Promise<string | null> {
  const referencia = normalizarReferenciaExterna(texto);
  if (!referencia) return null;
  const cobro = await prisma.cobro.findFirst({
    where: { numeroFactura: referencia },
    select: { cuenta: { select: { client: { select: { name: true } } } } },
  });
  if (cobro) throw new CobranzaError(mensajeReferenciaYaEsCobro(referencia, cobro.cuenta.client.name), 409);
  return referencia;
}

export async function createIngresoVariable(
  data: z.infer<typeof ingresoVariableCreateSchema>,
  byEmail: string,
) {
  const referenciaExterna = await referenciaSinDobleConteo(data.referenciaExterna);
  try {
    return await prisma.ingresoVariable.create({
      data: {
        concepto: data.concepto,
        monto: data.monto,
        moneda: data.moneda,
        fecha: dayUTC(data.fecha),
        clientId: data.clientId ?? null,
        notas: data.notas ?? null,
        categoria: data.categoria ?? null,
        referenciaExterna,
        registradoPor: byEmail,
      },
      select: { id: true },
    });
  } catch (e) {
    if (esquemaDesactualizado(e)) throw new CobranzaError(FALTA_SQL_INGRESO_NO_VENTA, 503);
    throw e;
  }
}

export async function updateIngresoVariable(
  ingresoId: string,
  data: z.infer<typeof ingresoVariablePatchSchema>,
) {
  const referenciaExterna =
    data.referenciaExterna !== undefined ? await referenciaSinDobleConteo(data.referenciaExterna) : undefined;
  try {
    return await prisma.ingresoVariable.update({
      where: { id: ingresoId },
      data: {
        ...(data.concepto !== undefined ? { concepto: data.concepto } : {}),
        ...(data.monto !== undefined ? { monto: data.monto } : {}),
        ...(data.moneda !== undefined ? { moneda: data.moneda } : {}),
        ...(data.fecha !== undefined ? { fecha: dayUTC(data.fecha) } : {}),
        ...(data.clientId !== undefined ? { clientId: data.clientId ?? null } : {}),
        ...(data.notas !== undefined ? { notas: data.notas ?? null } : {}),
        ...(data.categoria !== undefined ? { categoria: data.categoria ?? null } : {}),
        ...(referenciaExterna !== undefined ? { referenciaExterna } : {}),
      },
      select: { id: true },
    });
  } catch (e) {
    // Sin el SQL, un 404 mandaría a buscar un ingreso que sí existe.
    if (esquemaDesactualizado(e)) throw new CobranzaError(FALTA_SQL_INGRESO_NO_VENTA, 503);
    throw new CobranzaError("No se encontró el ingreso", 404);
  }
}

export async function deleteIngresoVariable(ingresoId: string) {
  try {
    return await prisma.ingresoVariable.delete({ where: { id: ingresoId }, select: { id: true } });
  } catch {
    throw new CobranzaError("No se encontró el ingreso", 404);
  }
}

/** `registradoPor` (2026-10-03): quién lo anota, para que quien supervisa pueda revisarlo. */
export async function createGasto(data: z.infer<typeof gastoCreateSchema>, registradoPor: string | null = null) {
  return prisma.gastoPuntual.create({
    data: {
      nombre: data.nombre,
      monto: data.monto,
      moneda: data.moneda,
      fecha: dayUTC(data.fecha),
      tags: data.tags,
      notas: data.notas ?? null,
      tipo: data.tipo ?? null,
      rubro: data.rubro ?? null,
      avisoPrevio: data.avisoPrevio ?? false,
      registradoPor,
    },
    select: { id: true },
  });
}

/** Lo que contesta la ruta cuando el gasto es de un mes cerrado (o se lo quiere mover a uno). */
export function mensajeDeMesCerrado(periodo: string): string {
  const mes = etiquetaMes(periodo, true);
  return `${mes.charAt(0).toUpperCase()}${mes.slice(1)} está cerrado: no se le cambian ni se le borran gastos. Para cambiar algo, quien supervisa Finanzas tiene que reabrir el mes.`;
}

/**
 * ⛔ Un gasto de un mes CERRADO no se edita ni se borra, y no se mueve a un mes cerrado (2026-10-05). Antes solo la
 * pantalla (Gastos del mes) escondía los botones: las dos rutas (/api/finanzas/gastos/[id] y /api/cobranza/gastos/[id])
 * dejaban cambiar los números de un mes que ya se cerró. Para cambiarlo, quien supervisa reabre el mes. 409.
 * El mes de un gasto es el de su `fecha` (el mismo corte que usa el cierre, lib/finanzas/cierre-server.ts).
 */
async function frenarSiElMesEstaCerrado(fechas: readonly Date[]): Promise<void> {
  const periodos = [...new Set(fechas.map((f) => f.toISOString().slice(0, 7)))];
  const cerrado = await prisma.cierreMes.findFirst({
    where: { periodo: { in: periodos }, estado: "CERRADO" },
    select: { periodo: true },
    orderBy: { periodo: "asc" },
  });
  if (cerrado) throw new CobranzaError(mensajeDeMesCerrado(cerrado.periodo), 409);
}

/**
 * `editadoPor` (2026-10-05): quién lo edita. Si el gasto ya estaba revisado («Está bien») y lo edita alguien que no es
 * quien lo anotó ni quien lo revisó, vuelve a la revisión aunque lo que cambió no entre en la huella (etiquetas,
 * notas), y la revisión dice quién lo cambió (`corregidoPor`/`corregidoEn` de su fila; lib/finanzas/revision.ts).
 * Un gasto devuelto no se toca: ya está esperando que lo miren.
 * ⛔ Ni el mes del gasto ni el de su nueva fecha pueden estar cerrados (`frenarSiElMesEstaCerrado`).
 */
export async function updateGasto(gastoId: string, data: z.infer<typeof gastoPatchSchema>, editadoPor: string) {
  const [gasto, revision] = await Promise.all([
    prisma.gastoPuntual.findUnique({ where: { id: gastoId }, select: { registradoPor: true, fecha: true } }),
    prisma.revisionRegistro.findUnique({
      where: { tipo_registroId: { tipo: "GASTO", registroId: gastoId } },
      select: { estado: true, huella: true, revisadoPor: true },
    }),
  ]);
  if (!gasto) throw new CobranzaError("El gasto no existe.", 404);
  await frenarSiElMesEstaCerrado(data.fecha !== undefined ? [gasto.fecha, dayUTC(data.fecha)] : [gasto.fecha]);
  /** La huella de su revisión, si lo edita otra persona y hay que devolverlo a la revisión; null si no. */
  const huellaARehacer =
    revision?.estado === "BIEN" && !mismaPersona(editadoPor, gasto.registradoPor) && !mismaPersona(editadoPor, revision.revisadoPor)
      ? revision.huella
      : null;
  try {
    await prisma.$transaction([
      prisma.gastoPuntual.update({
        where: { id: gastoId },
        data: {
          ...(data.nombre !== undefined ? { nombre: data.nombre } : {}),
          ...(data.monto !== undefined ? { monto: data.monto } : {}),
          ...(data.moneda !== undefined ? { moneda: data.moneda } : {}),
          ...(data.fecha !== undefined ? { fecha: dayUTC(data.fecha) } : {}),
          ...(data.tags !== undefined ? { tags: data.tags } : {}),
          ...(data.notas !== undefined ? { notas: data.notas } : {}),
          ...(data.tipo !== undefined ? { tipo: data.tipo } : {}),
          ...(data.rubro !== undefined ? { rubro: data.rubro } : {}),
          ...(data.avisoPrevio !== undefined ? { avisoPrevio: data.avisoPrevio } : {}),
        },
        select: { id: true },
      }),
      ...(huellaARehacer !== null
        ? [
            prisma.revisionRegistro.update({
              where: { tipo_registroId: { tipo: "GASTO", registroId: gastoId } },
              data: { huella: huellaEditadaPorOtro(huellaARehacer), corregidoPor: editadoPor, corregidoEn: new Date() },
            }),
          ]
        : []),
    ]);
    return { id: gastoId };
  } catch {
    throw new CobranzaError("El gasto no existe.", 404);
  }
}

/**
 * `borradoPor` (2026-10-05): quién lo borra. Un gasto que quien supervisa ya revisó no se borra sin rastro: la fila de
 * su revisión se queda con la foto del gasto (qué era, el monto, la fecha, quién lo anotó) y quién lo borró y cuándo,
 * y le aparece en la revisión hasta que lo marque como visto (lib/finanzas/revision.ts). Si lo borra la misma persona
 * que lo revisó, nace visto. Un gasto sin revisar se borra como siempre: nadie lo había mirado.
 * ⛔ El de un mes cerrado no se borra (`frenarSiElMesEstaCerrado`): 409, sin tocar nada.
 */
export async function deleteGasto(gastoId: string, borradoPor: string) {
  const [g, revision] = await Promise.all([
    prisma.gastoPuntual.findUnique({
      where: { id: gastoId },
      select: { nombre: true, monto: true, moneda: true, fecha: true, registradoPor: true, createdAt: true },
    }),
    prisma.revisionRegistro.findUnique({
      where: { tipo_registroId: { tipo: "GASTO", registroId: gastoId } },
      select: { estado: true, comentario: true, revisadoPor: true },
    }),
  ]);
  if (!g) throw new CobranzaError("El gasto no existe.", 404);
  await frenarSiElMesEstaCerrado([g.fecha]);
  const ahora = new Date();
  try {
    await prisma.$transaction([
      prisma.gastoPuntual.delete({ where: { id: gastoId } }),
      ...(revision
        ? [
            prisma.revisionRegistro.update({
              where: { tipo_registroId: { tipo: "GASTO", registroId: gastoId } },
              data: {
                // BIEN: lo que dice si está «sin ver» son las fechas (borrado después de la última revisión).
                estado: "BIEN",
                huella: huellaDeBorrado({
                  nombre: g.nombre,
                  monto: Number(g.monto),
                  moneda: g.moneda,
                  fecha: g.fecha.toISOString().slice(0, 10),
                  registradoPor: g.registradoPor,
                  registradoEn: crDateParts(g.createdAt).dateKey,
                  estadoAntes: revision.estado,
                  comentarioAntes: revision.comentario,
                }),
                corregidoPor: borradoPor,
                corregidoEn: ahora,
                ...(mismaPersona(borradoPor, revision.revisadoPor) ? { revisadoEn: ahora } : {}),
              },
            }),
          ]
        : []),
    ]);
  } catch {
    throw new CobranzaError("El gasto no existe.", 404);
  }
}

// ── Comisiones de VENDEDOR (remuneración — SUPER_ADMIN-only) ───────────────────
// Se persisten DOS cosas y ninguna es la comisión devengada: la REGLA (el % que
// le toca a alguien) y, al liquidar, la comisión CONGELADA. Lo devengado se
// deriva de los cobros COBRADO en cada lectura — ver lib/cobranza/comisiones.ts.

export async function createReglaComision(data: z.infer<typeof reglaComisionCreateSchema>) {
  return prisma.reglaComisionVendedor.create({
    data: {
      teamMemberId: data.teamMemberId,
      clientId: data.clientId ?? null,
      porcentaje: data.porcentaje,
      vigenteDesde: dayUTC(data.vigenteDesde),
      vigenteHasta: data.vigenteHasta ? dayUTC(data.vigenteHasta) : null,
      notas: data.notas ?? null,
    },
    select: { id: true },
  });
}

export async function updateReglaComision(
  reglaId: string,
  data: z.infer<typeof reglaComisionPatchSchema>,
) {
  try {
    return await prisma.reglaComisionVendedor.update({
      where: { id: reglaId },
      data: {
        ...(data.teamMemberId !== undefined ? { teamMemberId: data.teamMemberId } : {}),
        ...(data.clientId !== undefined ? { clientId: data.clientId ?? null } : {}),
        ...(data.porcentaje !== undefined ? { porcentaje: data.porcentaje } : {}),
        ...(data.vigenteDesde !== undefined ? { vigenteDesde: dayUTC(data.vigenteDesde) } : {}),
        ...(data.vigenteHasta !== undefined
          ? { vigenteHasta: data.vigenteHasta ? dayUTC(data.vigenteHasta) : null }
          : {}),
        ...(data.notas !== undefined ? { notas: data.notas ?? null } : {}),
      },
      select: { id: true },
    });
  } catch {
    throw new CobranzaError("La regla no existe.", 404);
  }
}

/**
 * Borrar una regla NO toca lo ya liquidado: esas filas llevan su propio snapshot
 * de porcentaje y monto justamente para sobrevivir a esto. Lo que sí cambia es
 * lo DEVENGADO de acá en adelante, que es lo que se espera al borrarla.
 */
export async function deleteReglaComision(reglaId: string) {
  try {
    await prisma.reglaComisionVendedor.delete({ where: { id: reglaId } });
  } catch {
    throw new CobranzaError("La regla no existe.", 404);
  }
}

/**
 * Liquidar lo devengado de una persona en un período y una moneda.
 *
 * ⚠ El monto NO viene del cliente: se RECALCULA con el mismo cálculo puro que
 * pintó la pantalla. Si el navegador pudiera mandarlo, la comisión sería lo que
 * dijo el navegador y no lo que dicen los cobros.
 *
 * Congela un snapshot autosuficiente (patrón `CostoMovimiento`): la fila se lee
 * sola aunque después cambien la regla, el cobro o la persona.
 */
export async function liquidarComision(
  data: z.infer<typeof liquidarComisionSchema>,
  byEmail: string,
) {
  if (!byEmail) throw new CobranzaError("Liquidar exige confirmación de un usuario.", 400);

  const { devengadas } = await loadComisionesVendedor();
  const d = devengadas.find(
    (x) =>
      x.teamMemberId === data.teamMemberId &&
      x.periodo === data.periodo &&
      x.quincena === data.quincena &&
      x.moneda === data.moneda,
  );
  if (!d) {
    throw new CobranzaError(
      "No hay nada devengado para esa persona en ese período y esa moneda. Puede que ya se haya liquidado.",
      409,
    );
  }

  // La quincena a la que se engancha tiene que ser de la MISMA persona: pagarle
  // la comisión de alguien junto al salario de otro sería un error mudo.
  if (data.pagoPlanillaId) {
    const pago = await prisma.pagoPlanilla.findUnique({
      where: { id: data.pagoPlanillaId },
      select: { sujetoTeamMemberId: true, moneda: true, estado: true },
    });
    if (!pago) throw new CobranzaError("La quincena no existe.", 404);
    if (pago.sujetoTeamMemberId !== data.teamMemberId) {
      throw new CobranzaError("Esa quincena es de otra persona.", 409);
    }
    if (pago.moneda !== data.moneda) {
      throw new CobranzaError(
        "La quincena está en otra moneda. Nexus no convierte: la comisión se paga en la moneda en que entró.",
        409,
      );
    }
    // ⚠ Una quincena PAGADA es plata que YA salió del banco. Colgarle una
    // comisión después haría que el historial de planilla muestre salario +
    // comisión con fecha de pago de ese día —afirmando que esa plata salió— y
    // que el aguinaldo la cuente. Se frena acá; la UI ni siquiera la sugiere.
    if (pago.estado === "PAGADO") {
      throw new CobranzaError(
        "Esa quincena ya se pagó: no se le puede colgar una comisión después. Liquídala suelta o engánchala a una quincena pendiente.",
        409,
      );
    }
  }

  // ⚠ IDEMPOTENCIA. `devengarComisiones` ya excluye lo liquidado, pero eso se
  // leyó ANTES: dos clicks seguidos (o dos pestañas) leen ambos el mismo
  // devengado y crean DOS comisiones por los mismos cobros. La regla que se
  // hace cumplir acá no es "una por período" —un cobro que llega tarde puede
  // liquidarse aparte, y eso es legítimo— sino la de verdad: **ningún cobro se
  // paga dos veces**.
  return prisma.$transaction(async (tx) => {
    const yaPagados = await tx.comisionVendedor.findFirst({
      where: { cobroIds: { hasSome: d.cobroIds } },
      select: { id: true },
    });
    if (yaPagados) {
      throw new CobranzaError(
        "Alguno de esos cobros ya entró en una comisión liquidada. Refresca la pantalla: puede que se haya liquidado en otra pestaña.",
        409,
      );
    }
    return tx.comisionVendedor.create({
      data: {
        teamMemberId: data.teamMemberId,
        vendedorNombre: d.vendedorNombre,
        periodo: d.periodo,
        base: d.base,
        porcentaje: d.porcentaje,
        monto: d.monto,
        // `data.moneda` viene del Zod (el enum), no del derivado: son el mismo
        // valor porque el `find` de arriba matchea por moneda.
        moneda: data.moneda,
        cobroIds: d.cobroIds,
        detalle: d.detalle as unknown as Prisma.InputJsonValue,
        pagoPlanillaId: data.pagoPlanillaId ?? null,
        liquidadoPor: byEmail,
        notas: data.notas ?? null,
      },
      select: { id: true },
    });
  });
}

/**
 * Deshacer una liquidación. Los cobros vuelven a devengar solos (el derivado se
 * recalcula) y, con eso, el freno 409 del revert se suelta — que es exactamente
 * el camino que ese 409 le pide a quien quiere revertir un cobro.
 */
export async function deshacerLiquidacion(comisionId: string) {
  try {
    await prisma.comisionVendedor.delete({ where: { id: comisionId } });
  } catch {
    throw new CobranzaError("La liquidación no existe.", 404);
  }
}

// ── Aliados comerciales (configuración de un INGRESO — superficie ADMIN) ────────
// El aliado con su CADENCIA. Va acá y no bajo `costos/` porque es lo que Smarteam
// GANA: mismo guard que `ComisionPartner` (`guardCobranzaAccess`), no el de costos.

export async function createPartner(data: z.infer<typeof partnerCreateSchema>) {
  const clave = normalizePartner(data.nombre);
  const existente = await prisma.partnerComercial.findUnique({ where: { clave } });
  if (existente) {
    throw new CobranzaError(`Ya existe un aliado con ese nombre: «${existente.nombre}».`, 409);
  }
  return prisma.partnerComercial.create({
    data: {
      nombre: data.nombre,
      clave,
      frecuenciaMeses: data.frecuenciaMeses,
      activo: data.activo ?? true,
      notas: data.notas ?? null,
    },
    select: { id: true },
  });
}

/**
 * Editar un aliado. Renombrarlo RECALCULA la clave — es lo que hace que dos
 * grafías del mismo aliado no convivan. Si la clave nueva ya es de otro, se
 * frena con 409 en vez de reventar con el unique de la base.
 */
export async function updatePartner(
  partnerId: string,
  data: z.infer<typeof partnerPatchSchema>,
) {
  if (data.nombre !== undefined) {
    const clave = normalizePartner(data.nombre);
    const choca = await prisma.partnerComercial.findUnique({ where: { clave } });
    if (choca && choca.id !== partnerId) {
      throw new CobranzaError(`Ese nombre ya lo usa otro aliado: «${choca.nombre}».`, 409);
    }
  }
  // El 404 se decide MIRANDO, no adivinando desde un catch: un catch pelado
  // convertía cualquier fallo —una colisión de clave en una carrera, por
  // ejemplo— en «El aliado no existe», que manda a buscar el problema al lugar
  // equivocado. Lo marcó la revisión adversarial.
  const existe = await prisma.partnerComercial.findUnique({
    where: { id: partnerId },
    select: { id: true },
  });
  if (!existe) throw new CobranzaError("El aliado no existe.", 404);

  return prisma.partnerComercial.update({
    where: { id: partnerId },
    data: {
      ...(data.nombre !== undefined
        ? { nombre: data.nombre, clave: normalizePartner(data.nombre) }
        : {}),
      ...(data.frecuenciaMeses !== undefined ? { frecuenciaMeses: data.frecuenciaMeses } : {}),
      ...(data.activo !== undefined ? { activo: data.activo } : {}),
      ...(data.notas !== undefined ? { notas: data.notas ?? null } : {}),
    },
    select: { id: true },
  });
}

/**
 * Borrar un aliado NO borra sus pagos: la FK es SetNull y `ComisionPartner.partner`
 * (el string) sigue siendo el snapshot de lo que se escribió. Se pierde la
 * cadencia, no la plata — y el historial vuelve a leerse mes a mes, que es la
 * degradación correcta.
 */
export async function deletePartner(partnerId: string) {
  try {
    await prisma.partnerComercial.delete({ where: { id: partnerId } });
  } catch {
    throw new CobranzaError("El aliado no existe.", 404);
  }
}
