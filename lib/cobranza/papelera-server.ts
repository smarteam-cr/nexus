/**
 * La papelera de servicios: mandar, restaurar y listar (la regla pura vive en `papelera.ts`).
 *
 * ⛔ Solo SUPER_ADMIN: las rutas llaman a `guardSupervisionFinanzas` en su primera línea.
 */
import { prisma } from "@/lib/db/prisma";
import type { Prisma } from "@prisma/client";
import { CobranzaError, cerrarAlertasDeCobros } from "./mutations";
import {
  MOTIVO_PAPELERA_MIN,
  porQueNoSeRestaura,
  porQueNoVaALaPapelera,
  type FotoServicio,
} from "./papelera";
import { TIPO_SERVICIO_LABEL } from "./schema";

const iso = (d: Date | null) => (d ? d.toISOString() : null);
const fecha = (s: string | null) => (s ? new Date(s) : null);

export interface ServicioEnPapeleraDTO {
  id: string;
  servicioId: string;
  descripcion: string;
  montoTotal: number;
  moneda: string;
  cobros: number;
  motivo: string;
  borradoPor: string;
  borradoEn: string;
  restauradoPor: string | null;
  restauradoEn: string | null;
}

export async function listarPapelera(cuentaId: string): Promise<ServicioEnPapeleraDTO[]> {
  const filas = await prisma.servicioEnPapelera.findMany({
    where: { cuentaId },
    orderBy: { borradoEn: "desc" },
    select: {
      id: true,
      servicioId: true,
      descripcion: true,
      montoTotal: true,
      moneda: true,
      cobros: true,
      motivo: true,
      borradoPor: true,
      borradoEn: true,
      restauradoPor: true,
      restauradoEn: true,
    },
  });
  return filas.map((f) => ({
    ...f,
    montoTotal: Number(f.montoTotal),
    borradoEn: f.borradoEn.toISOString(),
    restauradoEn: iso(f.restauradoEn),
  }));
}

export async function mandarALaPapelera(servicioId: string, motivo: string, byEmail: string) {
  const limpio = motivo.trim();
  if (limpio.length < MOTIVO_PAPELERA_MIN) {
    throw new CobranzaError(`Cuenta por qué se va (al menos ${MOTIVO_PAPELERA_MIN} caracteres).`, 400);
  }
  return prisma.$transaction(async (tx) => {
    // Las filas bloqueadas: un cobro que se marca cobrado o facturado en medio espera a que esto termine.
    await tx.$queryRaw`SELECT id FROM "ServicioContratado" WHERE id = ${servicioId} FOR UPDATE`;
    await tx.$queryRaw`SELECT id FROM "Cobro" WHERE "servicioId" = ${servicioId} FOR UPDATE`;
    const s = await tx.servicioContratado.findUnique({
      where: { id: servicioId },
      include: {
        cuenta: { select: { id: true, client: { select: { name: true } } } },
        atribucion: { select: { id: true } },
        reglasComision: { select: { id: true }, take: 1 },
        planes: { include: { cuotas: { orderBy: { orden: "asc" } } }, orderBy: { createdAt: "asc" } },
        cobros: {
          include: {
            cobroFacturaOdoos: { select: { id: true }, take: 1 },
            ordenesDelSistema: { select: { id: true }, take: 1 },
            pagosQueEsperan: { select: { id: true }, take: 1 },
          },
          orderBy: { fechaProgramada: "asc" },
        },
      },
    });
    if (!s) throw new CobranzaError("El servicio no existe.", 404);
    const noVa = porQueNoVaALaPapelera({
      cobros: s.cobros.map((c) => ({
        estado: c.estado,
        fechaEmision: c.fechaEmision,
        numeroFactura: c.numeroFactura,
        ligadoAlErp: c.cobroFacturaOdoos.length > 0 || c.ordenesDelSistema.length > 0,
        conPagoComprometido: c.pagosQueEsperan.length > 0,
      })),
      conComision: s.atribucion !== null || s.reglasComision.length > 0,
    });
    if (noVa) throw new CobranzaError(noVa, 409);

    const foto: FotoServicio = {
      version: 1,
      servicio: {
        id: s.id,
        cuentaId: s.cuentaId,
        tipoServicio: s.tipoServicio,
        modalidad: s.modalidad,
        montoTotal: s.montoTotal.toString(),
        moneda: s.moneda,
        fechaInicioFacturacion: iso(s.fechaInicioFacturacion),
        duracionMeses: s.duracionMeses,
        projectId: s.projectId,
        estado: s.estado,
        descripcion: s.descripcion,
        contratoFin: iso(s.contratoFin),
        contratoRenovacion: s.contratoRenovacion,
        desactivacionConfirmadaPor: s.desactivacionConfirmadaPor,
        desactivacionConfirmadaEn: iso(s.desactivacionConfirmadaEn),
        tipoFinanzas: s.tipoFinanzas,
        tipoFinanzasPor: s.tipoFinanzasPor,
        tipoFinanzasEn: iso(s.tipoFinanzasEn),
        createdAt: s.createdAt.toISOString(),
      },
      planes: s.planes.map((p) => ({
        id: p.id,
        template: p.template,
        origen: p.origen,
        numCuotas: p.numCuotas,
        activo: p.activo,
        notas: p.notas,
        desdePeriodo: p.desdePeriodo,
        createdAt: p.createdAt.toISOString(),
        cuotas: p.cuotas.map((q) => ({
          id: q.id,
          orden: q.orden,
          base: q.base,
          valor: q.valor.toString(),
          offsetMeses: q.offsetMeses,
          descripcion: q.descripcion,
          fecha: iso(q.fecha),
          contraEntrega: q.contraEntrega,
        })),
      })),
      cobros: s.cobros.map((c) => ({
        id: c.id,
        planId: c.planId,
        numCuota: c.numCuota,
        periodo: c.periodo,
        fechaProgramada: c.fechaProgramada.toISOString(),
        monto: c.monto.toString(),
        moneda: c.moneda,
        estado: c.estado,
        origen: c.origen,
        fechaEmision: iso(c.fechaEmision),
        facturadoPor: c.facturadoPor,
        facturadoEn: iso(c.facturadoEn),
        fechaCobro: iso(c.fechaCobro),
        confirmadoPor: c.confirmadoPor,
        confirmadoEn: iso(c.confirmadoEn),
        referenciaExterna: c.referenciaExterna,
        numeroFactura: c.numeroFactura,
        numeroFacturaPor: c.numeroFacturaPor,
        numeroFacturaEn: iso(c.numeroFacturaEn),
        sinNumeroFacturaMotivo: c.sinNumeroFacturaMotivo,
        promesaPago: iso(c.promesaPago),
        notas: c.notas,
        contraEntrega: c.contraEntrega,
        entregadoEn: iso(c.entregadoEn),
        entregaConfirmadaPor: c.entregaConfirmadaPor,
        plataformaFactura: c.plataformaFactura,
        sociedadFacturadaId: c.sociedadFacturadaId,
        createdAt: c.createdAt.toISOString(),
      })),
    };
    const nombre = s.descripcion || TIPO_SERVICIO_LABEL[s.tipoServicio] || s.tipoServicio;

    // Antes del delete: después ya no hay a quién cerrarle la alerta (Cobro.servicioId es Cascade).
    await cerrarAlertasDeCobros(
      tx,
      s.cobros.map((c) => c.id),
      "El servicio se mandó a la papelera: este cobro ya no cuenta.",
      byEmail,
    );
    const fila = await tx.servicioEnPapelera.create({
      data: {
        cuentaId: s.cuentaId,
        servicioId: s.id,
        clienteNombre: s.cuenta.client.name,
        descripcion: nombre,
        montoTotal: s.montoTotal,
        moneda: s.moneda,
        cobros: s.cobros.length,
        foto: foto as unknown as Prisma.InputJsonValue,
        motivo: limpio,
        borradoPor: byEmail,
      },
      select: { id: true },
    });
    await tx.servicioContratado.delete({ where: { id: s.id } });
    await tx.bitacoraCobro.create({
      data: {
        cuentaId: s.cuentaId,
        tipo: "NOTA",
        contenido: `${byEmail} mandó a la papelera el servicio «${nombre}» (${s.moneda} ${s.montoTotal.toString()}, ${s.cobros.length} cobro(s) sin cobrar): ${limpio}. Se puede restaurar desde la papelera de la cuenta.`,
        usuarioEmail: byEmail,
      },
    });
    return { papeleraId: fila.id, cuentaId: s.cuentaId };
  });
}

export async function restaurarDeLaPapelera(papeleraId: string, byEmail: string) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "ServicioEnPapelera" WHERE id = ${papeleraId} FOR UPDATE`;
    const fila = await tx.servicioEnPapelera.findUnique({ where: { id: papeleraId } });
    if (!fila) throw new CobranzaError("No está en la papelera.", 404);
    const foto = fila.foto as unknown as FotoServicio;
    /* La cuenta es la de la FILA, no la de la foto: si las fichas se fusionaron, la fila se mudó con la cuenta que sigue
       (lib/clients/fusion-de-empresas.ts `DE_LA_CUENTA`) y la de la foto ya no existe. */
    const cuentaId = fila.cuentaId;
    const [cuenta, yaExiste] = await Promise.all([
      tx.cuentaFinanciera.findUnique({ where: { id: cuentaId }, select: { id: true } }),
      tx.servicioContratado.findUnique({ where: { id: foto.servicio.id }, select: { id: true } }),
    ]);
    const noSe = porQueNoSeRestaura({
      yaRestaurado: fila.restauradoEn !== null,
      cuentaExiste: cuenta !== null,
      servicioYaExiste: yaExiste !== null,
    });
    if (noSe) throw new CobranzaError(noSe, 409);

    // Lo que pudo desaparecer mientras estaba en la papelera vuelve vacío, nunca roto.
    const projectId = foto.servicio.projectId
      ? ((await tx.project.findUnique({ where: { id: foto.servicio.projectId }, select: { id: true } }))?.id ?? null)
      : null;
    const sociedades = new Set(
      (
        await tx.odooPartnerVinculo.findMany({
          where: { id: { in: foto.cobros.map((c) => c.sociedadFacturadaId).filter((x): x is string => !!x) } },
          select: { id: true },
        })
      ).map((x) => x.id),
    );

    const s = foto.servicio;
    await tx.servicioContratado.create({
      data: {
        id: s.id,
        cuentaId,
        tipoServicio: s.tipoServicio as Prisma.ServicioContratadoCreateInput["tipoServicio"],
        modalidad: s.modalidad as Prisma.ServicioContratadoCreateInput["modalidad"],
        montoTotal: s.montoTotal,
        moneda: s.moneda as Prisma.ServicioContratadoCreateInput["moneda"],
        fechaInicioFacturacion: fecha(s.fechaInicioFacturacion),
        duracionMeses: s.duracionMeses,
        projectId,
        estado: s.estado as Prisma.ServicioContratadoCreateInput["estado"],
        descripcion: s.descripcion,
        contratoFin: fecha(s.contratoFin),
        contratoRenovacion: s.contratoRenovacion,
        desactivacionConfirmadaPor: s.desactivacionConfirmadaPor,
        desactivacionConfirmadaEn: fecha(s.desactivacionConfirmadaEn),
        tipoFinanzas: s.tipoFinanzas ?? null,
        tipoFinanzasPor: s.tipoFinanzasPor ?? null,
        tipoFinanzasEn: fecha(s.tipoFinanzasEn ?? null),
        createdAt: new Date(s.createdAt),
      },
    });
    for (const p of foto.planes) {
      await tx.planDePago.create({
        data: {
          id: p.id,
          servicioId: s.id,
          template: p.template as Prisma.PlanDePagoCreateInput["template"],
          origen: p.origen as Prisma.PlanDePagoCreateInput["origen"],
          numCuotas: p.numCuotas,
          activo: p.activo,
          notas: p.notas,
          desdePeriodo: p.desdePeriodo ?? null,
          createdAt: new Date(p.createdAt),
        },
      });
      if (p.cuotas.length) {
        await tx.cuotaPlan.createMany({
          data: p.cuotas.map((q) => ({
            id: q.id,
            planId: p.id,
            orden: q.orden,
            base: q.base as Prisma.CuotaPlanCreateManyInput["base"],
            valor: q.valor,
            offsetMeses: q.offsetMeses,
            descripcion: q.descripcion,
            fecha: fecha(q.fecha),
            contraEntrega: q.contraEntrega,
          })),
        });
      }
    }
    if (foto.cobros.length) {
      await tx.cobro.createMany({
        data: foto.cobros.map((c) => ({
          id: c.id,
          servicioId: s.id,
          cuentaId,
          planId: c.planId,
          numCuota: c.numCuota,
          periodo: c.periodo,
          fechaProgramada: new Date(c.fechaProgramada),
          monto: c.monto,
          moneda: c.moneda as Prisma.CobroCreateManyInput["moneda"],
          estado: c.estado as Prisma.CobroCreateManyInput["estado"],
          origen: c.origen as Prisma.CobroCreateManyInput["origen"],
          fechaEmision: fecha(c.fechaEmision),
          facturadoPor: c.facturadoPor,
          facturadoEn: fecha(c.facturadoEn),
          fechaCobro: fecha(c.fechaCobro),
          confirmadoPor: c.confirmadoPor,
          confirmadoEn: fecha(c.confirmadoEn),
          referenciaExterna: c.referenciaExterna,
          numeroFactura: c.numeroFactura,
          numeroFacturaPor: c.numeroFacturaPor,
          numeroFacturaEn: fecha(c.numeroFacturaEn),
          sinNumeroFacturaMotivo: c.sinNumeroFacturaMotivo,
          promesaPago: fecha(c.promesaPago),
          notas: c.notas,
          contraEntrega: c.contraEntrega,
          entregadoEn: fecha(c.entregadoEn),
          entregaConfirmadaPor: c.entregaConfirmadaPor,
          plataformaFactura: c.plataformaFactura as Prisma.CobroCreateManyInput["plataformaFactura"],
          sociedadFacturadaId: c.sociedadFacturadaId && sociedades.has(c.sociedadFacturadaId) ? c.sociedadFacturadaId : null,
          createdAt: new Date(c.createdAt),
        })),
      });
    }
    await tx.servicioEnPapelera.update({
      where: { id: papeleraId },
      data: { restauradoPor: byEmail, restauradoEn: new Date() },
    });
    await tx.bitacoraCobro.create({
      data: {
        cuentaId,
        tipo: "NOTA",
        contenido: `${byEmail} restauró de la papelera el servicio «${fila.descripcion}» con sus ${foto.cobros.length} cobro(s).${
          s.projectId && !projectId ? " Su proyecto ya no existe: vuelve sin proyecto." : ""
        }`,
        usuarioEmail: byEmail,
      },
    });
    return { cuentaId, servicioId: s.id };
  });
}
