/**
 * lib/finanzas/lo-recurrente-escritura-server.ts — los clics de «Lo recurrente que sigue solo» en Finanzas › Pendientes
 * (plan «Finanzas para 2027», tanda 3, 2026-12-14). Server-only. Nexus propone; aquí se guarda lo que confirma una persona.
 *
 *  · `confirmarTipos` (3.1): el tipo para Finanzas de uno o varios servicios.
 *  · `decidirSuscripcion` (3.2): «Que siga sola desde…» o «No es mensual». Con el monto mensual, la suscripción queda en el
 *    mismo servicio (su plan pasa a ser de suscripción desde ese mes y deja de tener duración); si no, se crea un servicio
 *    que lo continúa. Antes de escribir, el motor dice qué pasaría: si borraría alguna cuota, no se confirma.
 *  · `responderSuscripcion` (3.2): dirección contesta la pregunta de una propuesta que espera a Alex.
 *  · `decidirRecurrenteVendido` (3.3): «Facturar desde…» crea el servicio de la línea vendida (suscripción, o cuotas
 *    parejas si se vendió por un plazo) con sus cuotas; «No se factura» guarda la razón.
 * Un candado por servicio o por línea: dos clics no crean dos servicios ni dos planes.
 *
 * ⛔ No escribe en Odoo, Mercury ni HubSpot. Sin el SQL de la tanda 3, 503 con el nombre del archivo.
 */
import "server-only";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { esquemaDesactualizado } from "@/lib/db/esquema";
import { CobranzaError, cerrarAlertasDeCobros, generateCobros } from "@/lib/cobranza/mutations";
import { materializeCobros, reconcileCobros, ultimaCuotaAntesDe, ultimaCuotaCargada, type CobroExistente } from "@/lib/cobranza/engine";
import { conSqlDeLaTanda3, cargarRecurrentesVendidos, cargarSuscripcionesPropuestas } from "./lo-recurrente-server";
import { NOMBRE_DEL_TIPO, esTipoFinanzas, type TipoFinanzas } from "./tipo-de-servicio";
import { esPeriodo, mesLargo, montoMensualDe, problemaAlConfirmar, sumarMeses } from "./suscripciones-propuestas";
import { TIPO_DE_COBRANZA } from "./recurrente-vendido";

const SQL = "2026-12-14-lo-recurrente-que-sigue-solo.sql";
const sinSql = () => new CobranzaError(`Falta correr el SQL de la tanda 3 (${SQL}). Avísale a quien mantiene Nexus.`, 503);

async function conSql<T>(f: () => Promise<T>): Promise<T> {
  if (!conSqlDeLaTanda3()) throw sinSql();
  try {
    return await f();
  } catch (e) {
    if (esquemaDesactualizado(e)) throw sinSql();
    throw e;
  }
}

const dia = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);
const nombreDe = (s: { descripcion: string | null }) => s.descripcion?.trim() || "Servicio sin descripción";

// ── 3.1 ─────────────────────────────────────────────────────────────────────────

export async function confirmarTipos(confirmaciones: ReadonlyArray<{ servicioId: string; tipo: TipoFinanzas }>, actor: string): Promise<{ confirmados: number }> {
  return conSql(async () => {
    const ahora = new Date();
    const por = actor.toLowerCase();
    const hechos = await prisma.$transaction(
      confirmaciones.map((c) =>
        prisma.servicioContratado.updateMany({ where: { id: c.servicioId }, data: { tipoFinanzas: c.tipo, tipoFinanzasPor: por, tipoFinanzasEn: ahora } }),
      ),
    );
    const confirmados = hechos.reduce((t, r) => t + r.count, 0);
    if (confirmados === 0) throw new CobranzaError("Ninguno de esos servicios existe ya.", 404);
    return { confirmados };
  });
}

// ── 3.2 ─────────────────────────────────────────────────────────────────────────

export interface ResultadoDeSuscripcion {
  servicio: string;
  desde: string | null;
  cuotas: number;
  /** El servicio que la continúa, si se creó uno. */
  nuevoServicioId: string | null;
  /** Si las cuotas no se pudieron crear ahora (las crea el corte siguiente). */
  aviso: string | null;
}

async function servicioConCobros(servicioId: string) {
  const s = await prisma.servicioContratado.findUnique({
    where: { id: servicioId },
    select: {
      id: true, cuentaId: true, descripcion: true, estado: true, tipoServicio: true, modalidad: true, montoTotal: true, moneda: true,
      fechaInicioFacturacion: true, duracionMeses: true, contratoFin: true, projectId: true, tipoFinanzas: true,
      cuenta: { select: { diaCobroAncla: true } },
      cobros: { select: { id: true, numCuota: true, periodo: true, estado: true, origen: true, fechaEmision: true, fechaProgramada: true, monto: true, contraEntrega: true } },
    },
  });
  if (!s) throw new CobranzaError("El servicio ya no existe.", 404);
  return s;
}

/** Lo que haría el motor con la suscripción en el mismo servicio: cuántas cuotas borraría y cuántas crearía. */
function previaEnElMismoServicio(s: Awaited<ReturnType<typeof servicioConCobros>>, desde: string, hoyISO: string) {
  const existentes: CobroExistente[] = s.cobros.map((c) => ({
    id: c.id,
    numCuota: c.numCuota,
    estado: c.estado,
    origen: c.origen,
    fechaEmision: dia(c.fechaEmision),
    fechaProgramadaISO: dia(c.fechaProgramada)!,
    monto: Number(c.monto),
    contraEntrega: c.contraEntrega,
  }));
  const drafts = materializeCobros(
    {
      id: s.id,
      montoTotal: Number(s.montoTotal),
      moneda: s.moneda,
      fechaInicioFacturacion: dia(s.fechaInicioFacturacion),
      duracionMeses: null,
      diaCobroAncla: s.cuenta.diaCobroAncla,
    },
    { template: "SUSCRIPCION", numCuotas: null, cuotas: [], desdePeriodo: desde },
    { todayISO: hoyISO, ultimaCuotaCargada: ultimaCuotaCargada(existentes), ultimaCuotaAntesDelDesde: ultimaCuotaAntesDe(s.cobros, desde) },
  );
  return reconcileCobros(drafts, existentes);
}

const lock = (tx: Prisma.TransactionClient, clave: string) => tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${clave}::text))::text AS ok`;

async function ultimaDecisionDe(tx: Prisma.TransactionClient, servicioId: string) {
  return tx.decisionDeSuscripcion.findFirst({ where: { servicioId }, orderBy: { decididoEn: "desc" }, select: { decision: true } });
}

export async function decidirSuscripcion(
  data: { servicioId: string; decision: "SIGUE_SOLA" | "NO_ES_MENSUAL"; desdePeriodo?: string | null; nota?: string | null },
  actor: string,
  hoyISO: string,
): Promise<ResultadoDeSuscripcion> {
  return conSql(async () => {
    const por = actor.toLowerCase();
    const lista = await cargarSuscripcionesPropuestas(hoyISO);
    const prop = lista.propuestas.find((p) => p.servicioId === data.servicioId);
    const s = await servicioConCobros(data.servicioId);
    const nota = data.nota?.trim() || null;

    if (data.decision === "NO_ES_MENSUAL") {
      if (!prop) throw new CobranzaError("Nexus ya no propone este servicio: recarga la página.", 409);
      // Una propuesta que espera a Alex (Honda) o sin botón (kölbi) no se decide desde aquí: la pantalla tampoco lo deja.
      if (prop.estado !== "PROPUESTA") throw new CobranzaError(problemaAlConfirmar(prop, prop.desde, null, hoyISO) ?? "Esta propuesta todavía no se puede decidir.", 409);
      await prisma.decisionDeSuscripcion.create({ data: { servicioId: s.id, decision: "NO_ES_MENSUAL", nota, decididoPor: por } });
      return { servicio: nombreDe(s), desde: null, cuotas: 0, nuevoServicioId: null, aviso: null };
    }

    const desde = data.desdePeriodo ?? prop?.desde ?? "";
    const ultimaCuota = s.cobros.reduce<string | null>((m, c) => (m === null || c.periodo > m ? c.periodo : m), null);
    const problema = problemaAlConfirmar(prop, desde, ultimaCuota, hoyISO);
    if (problema) throw new CobranzaError(problema, 409);
    const p = prop!;
    if (s.estado !== "ACTIVO") throw new CobranzaError("El servicio ya no está activo.", 409);
    if (!s.fechaInicioFacturacion) throw new CobranzaError("El servicio no tiene fecha de inicio: cárgala en Cobranza antes.", 409);
    const tipo: TipoFinanzas = esTipoFinanzas(s.tipoFinanzas) ? s.tipoFinanzas : p.tipo;
    const tipoNuevo = esTipoFinanzas(s.tipoFinanzas) ? {} : { tipoFinanzas: tipo, tipoFinanzasPor: por, tipoFinanzasEn: new Date() };
    const notaDelPlan = `Sigue sola desde ${mesLargo(desde)}: lo confirmó ${por} en Finanzas › Pendientes.`;

    if (p.enElMismoServicio) {
      if (desde < s.fechaInicioFacturacion.toISOString().slice(0, 7)) throw new CobranzaError("El primer mes no puede ser antes del inicio del servicio.", 409);
      // Lo que haría el motor: confirmar solo agrega cuotas desde el «desde». Si además borrara, movería o crearía una de
      // antes, no se confirma aquí (el diálogo promete que las cuotas de antes no cambian).
      const previa = previaEnElMismoServicio(s, desde, hoyISO);
      const antesDelDesde = previa.toCreate.filter((c) => c.periodo < desde);
      if (previa.toDelete.length || previa.toUpdate.length || antesDelDesde.length) {
        const que = previa.toDelete.length
          ? `borraría ${previa.toDelete.length === 1 ? "una cuota programada" : `${previa.toDelete.length} cuotas programadas`}`
          : previa.toUpdate.length
            ? `cambiaría ${previa.toUpdate.length === 1 ? "una cuota programada" : `${previa.toUpdate.length} cuotas programadas`}`
            : `crearía ${antesDelDesde.length === 1 ? "una cuota" : `${antesDelDesde.length} cuotas`} de antes de ${mesLargo(desde)} (${antesDelDesde.map((c) => c.periodo).join(", ")})`;
        throw new CobranzaError(`Con la suscripción, el motor ${que} de este servicio. Revísalo en Cobranza antes de confirmar.`, 409);
      }
      // Un fin escrito antes del «desde» cortaría la suscripción (la proyección y Seguimiento lo leen): se borra en el clic.
      const finAntes = s.contratoFin && s.contratoFin < new Date(`${desde}-01T00:00:00.000Z`);
      await prisma.$transaction(async (tx) => {
        await lock(tx, `suscripcion:${s.id}`);
        const d = await ultimaDecisionDe(tx, s.id);
        if (d?.decision === "SIGUE_SOLA") throw new CobranzaError("Este servicio ya sigue solo.", 409);
        const activo = await tx.planDePago.findFirst({ where: { servicioId: s.id, activo: true, template: "SUSCRIPCION" }, select: { id: true } });
        if (activo) throw new CobranzaError("Este servicio ya tiene un plan de suscripción.", 409);
        // Sin duración: la suscripción sigue hasta que alguien termine el servicio (la proyección la cortaba ahí).
        await tx.servicioContratado.update({ where: { id: s.id }, data: { duracionMeses: null, ...(finAntes ? { contratoFin: null } : {}), ...tipoNuevo } });
        await tx.planDePago.updateMany({ where: { servicioId: s.id, activo: true }, data: { activo: false } });
        await tx.planDePago.create({ data: { servicioId: s.id, template: "SUSCRIPCION", numCuotas: null, notas: notaDelPlan, desdePeriodo: desde } });
        await tx.decisionDeSuscripcion.create({ data: { servicioId: s.id, decision: "SIGUE_SOLA", desdePeriodo: desde, nota, decididoPor: por } });
      });
      return { servicio: nombreDe(s), desde, nuevoServicioId: null, ...(await cuotasDe(s.id, por, hoyISO)) };
    }

    /* Un servicio que lo continúa desde `desde`, por el mensual. El original no cambia de monto (lo leen los amarres y las
       comisiones), pero termina antes del «desde»: sin cuotas por cobrar queda terminado; con cuotas, se le escribe el fin
       (el último día del mes anterior al «desde») y sigue activo hasta cobrarlas. */
    const mensual = p.montoMensual;
    const [aDesde, mDesde] = desde.split("-").map(Number) as [number, number];
    const finDelOriginal = new Date(Date.UTC(aDesde, mDesde - 1, 0));
    const conPendientes = s.cobros.some((c) => c.estado === "PROGRAMADO" || c.estado === "POR_COBRAR" || c.estado === "SIN_DATO");
    const original = conPendientes
      ? !s.contratoFin || s.contratoFin > finDelOriginal
        ? { contratoFin: finDelOriginal }
        : {}
      : { estado: "FINALIZADO" as const, contratoFin: s.contratoFin && s.contratoFin <= finDelOriginal ? s.contratoFin : finDelOriginal };
    const choca = await prisma.servicioContratado.findMany({
      where: { cuentaId: s.cuentaId, moneda: s.moneda, estado: { not: "FINALIZADO" }, id: { not: s.id } },
      select: { descripcion: true, montoTotal: true, duracionMeses: true, cobros: { where: { periodo: { gte: desde } }, select: { numCuota: true, periodo: true, monto: true } } },
    });
    const yaCobra = choca.filter((x) => x.cobros.length && Math.abs(montoMensualDe({ cobros: x.cobros.map((c) => ({ ...c, monto: Number(c.monto) })), montoTotal: Number(x.montoTotal), duracionMeses: x.duracionMeses }) - mensual) <= mensual * 0.02);
    if (yaCobra.length) {
      throw new CobranzaError(`La cuenta ya tiene «${nombreDe(yaCobra[0]!)}», que cobra ${mensual} al mes desde ${mesLargo(desde)}. Si es la continuación, no hace falta crear otra.`, 409);
    }
    const diaDelMes = String(Math.min(28, s.fechaInicioFacturacion.getUTCDate())).padStart(2, "0");
    const nuevoServicioId = await prisma.$transaction(async (tx) => {
      await lock(tx, `suscripcion:${s.id}`);
      const d = await ultimaDecisionDe(tx, s.id);
      if (d?.decision === "SIGUE_SOLA") throw new CobranzaError("Este servicio ya sigue solo.", 409);
      const cambios = { ...tipoNuevo, ...original };
      if (Object.keys(cambios).length) await tx.servicioContratado.update({ where: { id: s.id }, data: cambios });
      const nuevo = await tx.servicioContratado.create({
        data: {
          cuentaId: s.cuentaId,
          tipoServicio: s.tipoServicio,
          modalidad: "RECURRENTE",
          montoTotal: mensual,
          moneda: s.moneda,
          fechaInicioFacturacion: new Date(`${desde}-${diaDelMes}T00:00:00.000Z`),
          duracionMeses: null,
          projectId: s.projectId,
          descripcion: `${nombreDe(s)} (sigue sola desde ${mesLargo(desde)})`.slice(0, 500),
          tipoFinanzas: tipo,
          tipoFinanzasPor: por,
          tipoFinanzasEn: new Date(),
        },
        select: { id: true },
      });
      await tx.planDePago.create({ data: { servicioId: nuevo.id, template: "SUSCRIPCION", numCuotas: null, notas: notaDelPlan } });
      await tx.decisionDeSuscripcion.create({ data: { servicioId: s.id, decision: "SIGUE_SOLA", desdePeriodo: desde, nuevoServicioId: nuevo.id, nota, decididoPor: por } });
      return nuevo.id;
    });
    return { servicio: nombreDe(s), desde, nuevoServicioId, ...(await cuotasDe(nuevoServicioId, por, hoyISO)) };
  });
}

/** Las cuotas de la suscripción recién confirmada. Si fallan, el plan queda y el corte siguiente las crea. */
async function cuotasDe(servicioId: string, por: string, hoyISO: string): Promise<{ cuotas: number; aviso: string | null }> {
  try {
    const g = await generateCobros(servicioId, por, hoyISO);
    return { cuotas: g.created, aviso: null };
  } catch (e) {
    console.error("[suscripcion] no se pudieron crear las cuotas", servicioId, e);
    return { cuotas: 0, aviso: "El plan quedó guardado, pero sus cuotas no se pudieron crear ahora: las crea el corte siguiente, o «Generar cobros» en Cobranza." };
  }
}

export async function responderSuscripcion(
  data: { servicioId: string; respuesta: "SIGUE_DESPUES" | "NO_SIGUE"; nota?: string | null },
  actor: string,
  hoyISO: string,
): Promise<{ servicio: string }> {
  return conSql(async () => {
    const lista = await cargarSuscripcionesPropuestas(hoyISO);
    const prop = lista.propuestas.find((p) => p.servicioId === data.servicioId);
    if (!prop || !prop.pregunta) throw new CobranzaError("Esta propuesta no espera ninguna respuesta: recarga la página.", 409);
    if (prop.estado === "ESPERA_SIN_BOTON") throw new CobranzaError("Esta cuenta revende licencias: su plan se arma con «Crear el plan» en «Ventas sin servicio que las cobre».", 409);
    await prisma.decisionDeSuscripcion.create({ data: { servicioId: prop.servicioId, decision: data.respuesta, nota: data.nota?.trim() || null, decididoPor: actor.toLowerCase() } });
    return { servicio: prop.servicio };
  });
}

// ── 3.3 ─────────────────────────────────────────────────────────────────────────

export async function decidirRecurrenteVendido(
  data: { hubspotLineItemId: string; decision: "FACTURAR" | "NO_SE_FACTURA"; desdePeriodo?: string | null; razon?: string | null },
  actor: string,
  hoyISO: string,
): Promise<{ linea: string; servicioId: string | null; cuotas: number }> {
  return conSql(async () => {
    const por = actor.toLowerCase();
    const lista = await cargarRecurrentesVendidos(hoyISO);
    const fila = lista.pendientes.find((f) => f.hubspotLineItemId === data.hubspotLineItemId);
    if (!fila) throw new CobranzaError("Esa línea ya no está en la lista (ya se decidió o ya la factura un servicio): recarga la página.", 409);

    if (data.decision === "NO_SE_FACTURA") {
      const razon = data.razon?.trim();
      if (!razon) throw new CobranzaError("Escribe por qué no se factura.", 400);
      await prisma.decisionDeRecurrenteVendido.create({
        data: { hubspotLineItemId: fila.hubspotLineItemId, ventaId: fila.ventaId, decision: "NO_SE_FACTURA", razon, decididoPor: por },
      });
      return { linea: fila.linea, servicioId: null, cuotas: 0 };
    }

    const desde = data.desdePeriodo ?? fila.desdeSugerido;
    const mesHoy = hoyISO.slice(0, 7);
    if (!esPeriodo(desde)) throw new CobranzaError("El mes tiene que ser AAAA-MM.", 400);
    if (desde < sumarMeses(mesHoy, -12) || desde > sumarMeses(mesHoy, 12)) throw new CobranzaError("El primer mes tiene que estar dentro de un año, para atrás o para adelante.", 400);
    if (fila.moneda !== "USD" && fila.moneda !== "CRC") throw new CobranzaError(`La línea está en ${fila.moneda}: Cobranza solo factura en dólares o colones.`, 409);
    const moneda: "USD" | "CRC" = fila.moneda;
    const venta = await prisma.ventaGanada.findUnique({ where: { id: fila.ventaId }, select: { client: { select: { cuentaFinanciera: { select: { id: true } } } } } });
    const cuentaId = venta?.client?.cuentaFinanciera?.id;
    if (!cuentaId) throw new CobranzaError("El cliente de esta venta no tiene cuenta de cobro: dalo de alta en Cobranza antes de facturar.", 409);

    const plazo = fila.plazoMeses;
    const servicioId = await prisma.$transaction(async (tx) => {
      await lock(tx, `recurrente-vendido:${fila.hubspotLineItemId}`);
      const previa = await tx.decisionDeRecurrenteVendido.findFirst({ where: { hubspotLineItemId: fila.hubspotLineItemId }, orderBy: { decididoEn: "desc" }, select: { id: true } });
      if (previa) throw new CobranzaError("Alguien ya decidió esta línea: recarga la página.", 409);
      const s = await tx.servicioContratado.create({
        data: {
          cuentaId,
          tipoServicio: TIPO_DE_COBRANZA[fila.tipo],
          modalidad: "RECURRENTE",
          montoTotal: plazo ? Math.round(fila.montoMensual * plazo * 100) / 100 : fila.montoMensual,
          moneda,
          fechaInicioFacturacion: new Date(`${desde}-01T00:00:00.000Z`),
          duracionMeses: plazo,
          descripcion: `${fila.linea} (venta «${fila.venta}»)`.slice(0, 500),
          tipoFinanzas: fila.tipo,
          tipoFinanzasPor: por,
          tipoFinanzasEn: new Date(),
        },
        select: { id: true },
      });
      await tx.planDePago.create({
        data: plazo
          ? { servicioId: s.id, template: "PAREJO", numCuotas: plazo, notas: `${plazo} cuotas de la línea vendida, desde ${mesLargo(desde)} (${NOMBRE_DEL_TIPO[fila.tipo]}).` }
          : { servicioId: s.id, template: "SUSCRIPCION", numCuotas: null, notas: `Suscripción de la línea vendida, desde ${mesLargo(desde)} (${NOMBRE_DEL_TIPO[fila.tipo]}).` },
      });
      await tx.decisionDeRecurrenteVendido.create({
        data: { hubspotLineItemId: fila.hubspotLineItemId, ventaId: fila.ventaId, decision: "FACTURAR", desdePeriodo: desde, servicioId: s.id, decididoPor: por },
      });
      return s.id;
    });
    // Las cuotas, como en Cobranza. Si fallan, se deshace el servicio con su decisión: la línea vuelve a la lista.
    try {
      const g = await generateCobros(servicioId, por, hoyISO);
      return { linea: fila.linea, servicioId, cuotas: g.created };
    } catch (e) {
      // Sin dejar alertas sueltas: las de las cuotas que alcanzaron a crearse se cierran (`AlertaCobro.cobroId` no es FK).
      await prisma
        .$transaction(async (tx) => {
          const cobros = await tx.cobro.findMany({ where: { servicioId }, select: { id: true } });
          await cerrarAlertasDeCobros(tx, cobros.map((c) => c.id), "Se deshizo «Facturar desde…»: el servicio no se creó.", por);
          await tx.decisionDeRecurrenteVendido.deleteMany({ where: { servicioId } });
          await tx.servicioContratado.delete({ where: { id: servicioId } });
        })
        .catch((x) => console.error("[recurrente-vendido] no se pudo deshacer el servicio a medias", servicioId, x));
      throw e;
    }
  });
}
