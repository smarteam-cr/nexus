/**
 * lib/ventas/amarre-de-ventas-escritura-server.ts — los clics sobre el amarre de una venta (plan «Finanzas para 2027»,
 * tanda 2.2, 2026-12-14). Server-only. La regla, pura, vive en `amarre-de-ventas.ts`; la lectura, en
 * `amarre-de-ventas-server.ts`.
 *
 *  · `decidirAmarre`: una persona amarra la venta a un servicio («Amarrar») o descarta lo que propone Nexus («No es este
 *    servicio»). Se guarda una fila por clic; vale la más nueva de cada par venta–servicio.
 *  · `responderSobreLaVenta`: dirección dice qué es una venta de un cliente que revende licencias («¿los US$48.000 son
 *    solo el servicio de enero a marzo?»). Hasta esa respuesta, la venta no se amarra ni se ofrece confirmarla.
 *  · `decidirLicenciaDeLaVenta`: una persona corrige qué es la licencia de una venta (servicio, la paga el cliente a
 *    HubSpot o la revendemos). Sin su SQL (2026-12-14-licencia-de-cada-venta.sql), 503.
 *  · `crearElPlanDelTrimestre`: con «Sí, es solo el servicio» y la cuota del contrato, quien edita Cobranza crea el servicio
 *    de esos tres meses (cuotas parejas) y queda amarrado. La parte de licencia la separa el contrato de licencias de la
 *    cuenta, como en cualquier cuota: sin un contrato que rija esos meses en esa moneda, no se crea. Tampoco si la cuenta
 *    ya tiene un servicio o cuotas en esos meses (se cobraría dos veces). Si el plan o las cuotas fallan, se deshace el
 *    servicio; y si ni eso se pudo, el segundo clic termina el que quedó a medias.
 *
 * ⛔ No escribe en Odoo, Mercury ni HubSpot. Sin el SQL de la tanda 2, 503 con el nombre del archivo.
 */
import "server-only";
import { prisma } from "@/lib/db/prisma";
import { esquemaDesactualizado, modeloDisponible } from "@/lib/db/esquema";
import { CobranzaError, generateCobros, setPlanActivo } from "@/lib/cobranza/mutations";
import { VENTA_QUE_CUENTA } from "@/lib/ventas/regla-de-lo-vendido";
import { cargarLicenciasDelReporte } from "@/lib/finanzas/lo-vendido-server";
import { parteDeServicio, rigeEn, type LicenciaDeContrato } from "@/lib/finanzas/licencias";
import { cargarGruposDeEmpresa } from "./grupo-de-empresa-server";
import { datosDeNoGeneraCobro } from "@/lib/cobranza/seguimiento-server";
import { contratoTerminadoDe } from "./ventas-sin-servicio";
import type { DecisionDeLicencia } from "./licencia-de-la-venta";
import { quienRevendeLicencias } from "./licencia-de-la-venta-server";
import { NOTA_DEL_PLAN, cobraLosMeses, planDelTrimestre, preguntaDe, revendeLicencias, RESPUESTAS_DE, type PreguntaSobreLaVenta, type RespuestaALaPregunta } from "./amarre-de-ventas";

const SQL = "2026-12-14-costos-de-licencia-y-amarre-de-ventas.sql";
const sinSql = () => new CobranzaError(`Falta correr el SQL de la tanda 2 (${SQL}). Avísale a quien mantiene Nexus.`, 503);

function exigirTablas() {
  if (!modeloDisponible(prisma.amarreDeVenta) || !modeloDisponible(prisma.respuestaSobreLaVenta)) throw sinSql();
}

async function conSql<T>(f: () => Promise<T>): Promise<T> {
  exigirTablas();
  try {
    return await f();
  } catch (e) {
    if (esquemaDesactualizado(e)) throw sinSql();
    throw e;
  }
}

/** La venta (que cuente como vendida) con su cliente y su cuenta de cobro, o 404. */
async function ventaConCuenta(ventaId: string) {
  const v = await prisma.ventaGanada.findFirst({
    where: { id: ventaId, ...VENTA_QUE_CUENTA },
    select: { id: true, nombre: true, fechaCierre: true, monto: true, moneda: true, clientId: true, client: { select: { cuentaFinanciera: { select: { id: true } } } } },
  });
  if (!v) throw new CobranzaError("Esa venta ya no está entre las ganadas.", 404);
  return { ...v, cuentaId: v.client?.cuentaFinanciera?.id ?? null };
}

/**
 * ¿La venta espera a dirección? Si su cliente, otra ficha de su empresa o el dueño del servicio al que se amarra revende
 * licencias (un contrato, a mano o de una propuesta ganada: los mismos del punto de equilibrio). La misma regla que la
 * lista (`amarrarVentas`).
 */
async function esperaADireccion(clientIds: ReadonlyArray<string | null>, licencias: readonly LicenciaDeContrato[]): Promise<boolean> {
  const cuentasConLicencias = [...new Set(licencias.map((l) => l.cuentaId))];
  if (!cuentasConLicencias.length) return false;
  const [cuentas, grupos] = await Promise.all([
    prisma.cuentaFinanciera.findMany({ where: { id: { in: cuentasConLicencias } }, select: { clientId: true } }),
    cargarGruposDeEmpresa(),
  ]);
  const revende = revendeLicencias(new Set(cuentas.map((c) => c.clientId)), grupos);
  return clientIds.some((c) => !!c && revende(c));
}

/** La respuesta más nueva de dirección sobre la venta. */
const ultimaRespuesta = (ventaId: string) =>
  prisma.respuestaSobreLaVenta.findFirst({ where: { ventaId }, orderBy: { respondidoEn: "desc" } });

export async function decidirAmarre(
  d: { ventaId: string; servicioId: string; decision: "AMARRA" | "NO_ES"; nota?: string | null },
  actor: string,
): Promise<{ venta: string; servicio: string }> {
  return conSql(async () => {
    const v = await ventaConCuenta(d.ventaId);
    const s = await prisma.servicioContratado.findUnique({ where: { id: d.servicioId }, select: { id: true, descripcion: true, cuenta: { select: { clientId: true } } } });
    // «No es este servicio» sobre uno que ya no existe se anota igual: el amarre a un servicio borrado ya no cuenta.
    if (!s && d.decision === "AMARRA") throw new CobranzaError("Ese servicio ya no existe.", 404);
    if (s && d.decision === "AMARRA") {
      if (!v.clientId) throw new CobranzaError("La venta no tiene cliente en Nexus: primero hay que ligarla a su empresa.", 409);
      const duenio = s.cuenta.clientId;
      if (duenio !== v.clientId) {
        const grupos = await cargarGruposDeEmpresa();
        const g = grupos.get(v.clientId);
        if (!g || grupos.get(duenio) !== g) {
          throw new CobranzaError("Ese servicio es de otro cliente: una venta solo se amarra a un servicio de su empresa.", 409);
        }
      }
      if ((await esperaADireccion([v.clientId, duenio], await cargarLicenciasDelReporte())) && !(await ultimaRespuesta(v.id))) {
        // La regla de la tanda: ni se aplica ni se ofrece confirmar hasta que dirección diga qué es la venta.
        throw new CobranzaError("Esta venta espera a dirección: primero hay que decir si es servicio o licencia.", 409);
      }
    }
    await prisma.amarreDeVenta.create({
      data: { ventaId: v.id, servicioId: d.servicioId, decision: d.decision, nota: d.nota?.trim() || null, decididoPor: actor },
    });
    return { venta: v.nombre, servicio: s?.descripcion?.trim() || (s ? "el servicio sin descripción" : "un servicio que ya no existe") };
  });
}

export async function responderSobreLaVenta(
  d: { ventaId: string; respuesta: RespuestaALaPregunta; cuotaMensual?: number | null; moneda?: string | null; nota?: string | null },
  actor: string,
): Promise<{ venta: string; pregunta: string }> {
  return conSql(async () => {
    const v = await ventaConCuenta(d.ventaId);
    if (!(await esperaADireccion([v.clientId], await cargarLicenciasDelReporte()))) {
      throw new CobranzaError("Ese cliente no revende licencias: la venta no espera a nadie.", 409);
    }
    const p = preguntaDe({ nombre: v.nombre, fechaCierre: v.fechaCierre.toISOString().slice(0, 10), monto: v.monto === null ? null : Number(v.monto), moneda: v.moneda });
    const pregunta: PreguntaSobreLaVenta = p.tipo;
    if (!RESPUESTAS_DE[pregunta].includes(d.respuesta)) throw new CobranzaError("Esa respuesta no corresponde a la pregunta.", 400);
    const conCuota = d.respuesta === "SOLO_EL_SERVICIO" && pregunta === "SOLO_EL_SERVICIO";
    if (conCuota && (!d.cuotaMensual || !d.moneda)) {
      throw new CobranzaError("Escribe lo que factura el contrato cada mes y su moneda: con eso Nexus arma las tres cuotas.", 400);
    }
    await prisma.respuestaSobreLaVenta.create({
      data: {
        ventaId: v.id,
        pregunta,
        respuesta: d.respuesta,
        cuotaMensual: conCuota ? d.cuotaMensual! : null,
        moneda: conCuota ? d.moneda! : null,
        nota: d.nota?.trim() || null,
        respondidoPor: actor,
      },
    });
    return { venta: v.nombre, pregunta: p.texto };
  });
}

const MESES_LARGOS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const mesLargo = (periodo: string) => `${MESES_LARGOS[Number(periodo.slice(5, 7)) - 1]} de ${periodo.slice(0, 4)}`;
const NOMBRE_DE_LA_MONEDA: Record<string, string> = { CRC: "colones", USD: "dólares" };
const UN_MINUTO = 60_000;

/**
 * El servicio de los tres meses que nombra la venta, con su plan y sus cuotas, amarrado a la venta. Un candado por venta:
 * dos clics no crean dos servicios. Si la venta ya tiene el servicio que creó este mismo clic antes (el plan quedó a
 * medias), lo termina en vez de crear otro.
 */
export async function crearElPlanDelTrimestre(ventaId: string, actor: string, todayISO: string): Promise<{ servicioId: string; cuotas: number }> {
  return conSql(async () => {
    const v = await ventaConCuenta(ventaId);
    if (!v.cuentaId) throw new CobranzaError("El cliente de esta venta no tiene cuenta de cobro.", 409);
    const r = await ultimaRespuesta(v.id);
    if (!r) throw new CobranzaError("Esta venta espera a dirección.", 409);
    const licencias = await cargarLicenciasDelReporte();
    const fechaCierre = v.fechaCierre.toISOString().slice(0, 10);
    const moneda = r.moneda;
    const borrador = moneda
      ? planDelTrimestre(
          { nombre: v.nombre, fechaCierre },
          { respuesta: r.respuesta as RespuestaALaPregunta, cuotaMensual: r.cuotaMensual === null ? null : Number(r.cuotaMensual), moneda },
          1,
        )
      : null;
    if (!borrador) throw new CobranzaError("Dirección no dijo que es solo el servicio de un trimestre, con su cuota: no hay plan que crear.", 409);
    if (borrador.moneda !== "USD" && borrador.moneda !== "CRC") throw new CobranzaError("La cuota tiene que ser en dólares o colones.", 400);
    const monedaDelPlan: "USD" | "CRC" = borrador.moneda;
    const cuentaId = v.cuentaId;
    const primerMes = borrador.meses[0]!;
    const ultimoMes = borrador.meses[borrador.meses.length - 1]!;
    // La parte de licencia la separa el contrato: sin uno que rija esos meses en esa moneda, la cuota entera contaría como servicio.
    const sinContrato = borrador.meses.filter((m) => !licencias.some((l) => l.cuentaId === cuentaId && l.moneda === monedaDelPlan && rigeEn(l, m)));
    if (sinContrato.length) {
      throw new CobranzaError(
        `Ningún contrato de licencias de la cuenta rige en ${NOMBRE_DE_LA_MONEDA[monedaDelPlan] ?? monedaDelPlan} en ${sinContrato.map(mesLargo).join(", ")}: ` +
          "sin él, la cuota entera contaría como servicio. Revisa las fechas y la moneda del contrato en Finanzas › Punto de equilibrio › Licencias revendidas.",
        409,
      );
    }
    // El tipo y la modalidad, los del último servicio de la cuenta en esa moneda (el contrato que se extiende).
    const parecido = await prisma.servicioContratado.findFirst({
      where: { cuentaId, moneda: monedaDelPlan },
      orderBy: { createdAt: "desc" },
      select: { tipoServicio: true, modalidad: true },
    });
    const parte = parteDeServicio(licencias, cuentaId, monedaDelPlan, primerMes);
    const { servicioId, nuevo } = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${`amarre-de-venta:${v.id}`}::text))::text AS ok`;
      // Y uno por cuenta: dos ventas de la misma cuenta no crean a la vez dos servicios para los mismos meses (cada una
      // miraría `chocan` antes de que la otra termine). Siempre en este orden, venta y después cuenta.
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${`plan-del-trimestre:${cuentaId}`}::text))::text AS ok`;
      // Vale el clic más nuevo de cada par, de los servicios que existen: si alguno quedó en «Amarrar», la venta ya tiene servicio.
      const clics = await tx.amarreDeVenta.findMany({ where: { ventaId: v.id }, orderBy: { decididoEn: "asc" }, select: { servicioId: true, decision: true, nota: true, decididoEn: true } });
      const ultimo = new Map(clics.map((c) => [c.servicioId, c]));
      const amarrados = [...ultimo.values()].filter((c) => c.decision === "AMARRA");
      const vivos = amarrados.length
        ? new Set((await tx.servicioContratado.findMany({ where: { id: { in: amarrados.map((c) => c.servicioId) } }, select: { id: true } })).map((s) => s.id))
        : new Set<string>();
      const amarradosVivos = amarrados.filter((c) => vivos.has(c.servicioId));
      if (amarradosVivos.length) {
        // El que dejó este mismo botón a medias se termina; el que eligió una persona, no se toca. Uno de hace menos de un
        // minuto puede ser otro clic que todavía está poniendo las cuotas (van fuera de este candado): no se pisa.
        const deNexus = amarradosVivos.length === 1 && amarradosVivos[0]!.nota === NOTA_DEL_PLAN ? amarradosVivos[0]! : null;
        if (deNexus && Date.now() - deNexus.decididoEn.getTime() < UN_MINUTO) {
          throw new CobranzaError("Nexus está creando el plan de esta venta: recarga en un minuto.", 409);
        }
        if (deNexus) return { servicioId: deNexus.servicioId, nuevo: false };
        throw new CobranzaError("Esta venta ya está amarrada a un servicio.", 409);
      }
      // Ya hay en la cuenta, en esa moneda, algo que cobra esos meses: crear otro los cobraría dos veces.
      const candidatos = await tx.servicioContratado.findMany({
        where: { cuentaId, moneda: monedaDelPlan, estado: { not: "FINALIZADO" } },
        select: {
          descripcion: true, montoTotal: true, fechaInicioFacturacion: true, duracionMeses: true,
          cobros: { where: { periodo: { in: borrador.meses } }, select: { id: true }, take: 1 },
        },
      });
      const chocan = candidatos.filter((s) =>
        cobraLosMeses(
          { inicio: s.fechaInicioFacturacion?.toISOString().slice(0, 7) ?? null, duracionMeses: s.duracionMeses, montoTotal: Number(s.montoTotal), cuotasEnLosMeses: s.cobros.length },
          { meses: borrador.meses, cuotaMensual: borrador.cuotaMensual },
        ),
      );
      if (chocan.length) {
        const nombres = chocan.slice(0, 3).map((s) => `«${s.descripcion?.trim() || "un servicio sin descripción"}»`);
        throw new CobranzaError(
          `La cuenta ya tiene en Cobranza, en ${NOMBRE_DE_LA_MONEDA[monedaDelPlan] ?? monedaDelPlan}, ${nombres.join(", ")}${chocan.length > 3 ? ` y ${chocan.length - 3} más` : ""}, ` +
            `que cobraría entre ${mesLargo(primerMes)} y ${mesLargo(ultimoMes)}. Si es el de esta venta, amárrala a ese en vez de crear otro; si no, ` +
            "revisa sus fechas en Cobranza.",
          409,
        );
      }
      const s = await tx.servicioContratado.create({
        data: {
          cuentaId,
          tipoServicio: parecido?.tipoServicio ?? "OTRO",
          modalidad: parecido?.modalidad ?? "RECURRENTE",
          montoTotal: Math.round(borrador.cuotaMensual * borrador.meses.length * 100) / 100,
          moneda: monedaDelPlan,
          fechaInicioFacturacion: new Date(`${borrador.meses[0]}-01T00:00:00.000Z`),
          duracionMeses: borrador.meses.length,
          descripcion: `${v.nombre} (de ${borrador.meses[0]} a ${borrador.meses[borrador.meses.length - 1]}; la licencia, ${Math.round((1 - parte) * 1000) / 10} %, va aparte)`.slice(0, 500),
        },
        select: { id: true },
      });
      await tx.amarreDeVenta.create({
        data: { ventaId: v.id, servicioId: s.id, decision: "AMARRA", nota: NOTA_DEL_PLAN, decididoPor: actor },
      });
      return { servicioId: s.id, nuevo: true };
    });
    // Los mismos pasos que Cobranza: plan parejo y sus cuotas (con su rastro en la bitácora). Van fuera de la transacción
    // porque cada uno abre la suya; si fallan, se deshace el servicio recién creado (con su amarre).
    try {
      const conPlan = await prisma.planDePago.findFirst({ where: { servicioId, activo: true }, select: { id: true } });
      if (!nuevo && conPlan && (await prisma.cobro.count({ where: { servicioId } })) >= borrador.meses.length) {
        throw new CobranzaError("El plan de esta venta ya está creado, con sus cuotas.", 409);
      }
      if (!conPlan) {
        await setPlanActivo(servicioId, { template: "PAREJO", numCuotas: borrador.meses.length, cuotas: [], notas: `Plan de ${v.nombre}, creado desde el amarre de la venta.` });
      }
      const g = await generateCobros(servicioId, actor, todayISO);
      return { servicioId, cuotas: g.created };
    } catch (e) {
      if (nuevo) {
        // Si deshacerlo también falla, el próximo clic encuentra el servicio a medias y lo termina.
        await prisma
          .$transaction([prisma.amarreDeVenta.deleteMany({ where: { ventaId: v.id, servicioId } }), prisma.servicioContratado.delete({ where: { id: servicioId } })])
          .catch((x) => console.error("[amarre] no se pudo deshacer el servicio a medias", servicioId, x));
      }
      throw e;
    }
  });
}

/**
 * El contrato del cliente ya terminó, según dirección (`CONTRATOS_TERMINADOS`: ACCCSA, en junio de 2026; plan «Finanzas
 * para 2027», tanda 3.4). Con un clic de quien edita Cobranza, la venta queda «no genera cobro» con ese motivo (sale de
 * las ventas sin servicio y de Seguimiento, y sigue en lo vendido) y los servicios activos de la cuenta quedan terminados
 * ese mes. Uno con cuotas sin cobrar no se termina: se dice cuál, para mirarlo en Cobranza.
 */
export async function marcarContratoTerminado(ventaId: string, actor: string): Promise<{ venta: string; terminados: string[]; siguenActivos: string[] }> {
  const v = await prisma.ventaGanada.findFirst({
    where: { id: ventaId, ...VENTA_QUE_CUENTA },
    select: { id: true, nombre: true, fechaCierre: true, noGeneraCobroEn: true, client: { select: { name: true, cuentaFinanciera: { select: { id: true } } } } },
  });
  if (!v) throw new CobranzaError("Esa venta ya no está entre las ganadas.", 404);
  const c = contratoTerminadoDe(v.client?.name ?? null, v.fechaCierre.toISOString().slice(0, 10));
  if (!c) throw new CobranzaError("Nexus no sabe que el contrato de esta venta haya terminado (o la venta es de después).", 409);
  const [a, m] = c.mes.split("-").map(Number) as [number, number];
  const ultimoDia = new Date(Date.UTC(a, m, 0));
  const cuentaId = v.client?.cuentaFinanciera?.id ?? null;
  return prisma.$transaction(async (tx) => {
    if (!v.noGeneraCobroEn) await tx.ventaGanada.update({ where: { id: v.id }, data: datosDeNoGeneraCobro(c.motivo, actor, new Date()) });
    const servicios = cuentaId
      ? await tx.servicioContratado.findMany({
          // Solo los que empezaron hasta el último mes del contrato: uno de una venta posterior no es de este contrato.
          where: { cuentaId, estado: "ACTIVO", OR: [{ fechaInicioFacturacion: null }, { fechaInicioFacturacion: { lte: ultimoDia } }] },
          select: {
            id: true, descripcion: true, contratoFin: true,
            cobros: { orderBy: { periodo: "desc" }, select: { periodo: true, estado: true } },
          },
        })
      : [];
    const terminados: string[] = [];
    const siguenActivos: string[] = [];
    for (const s of servicios) {
      const nombre = s.descripcion?.trim() || "Servicio sin descripción";
      if (s.cobros.some((x) => x.estado === "PROGRAMADO" || x.estado === "POR_COBRAR" || x.estado === "SIN_DATO")) {
        siguenActivos.push(nombre);
        continue;
      }
      // El fin no queda antes de la última cuota que el servicio ya tuvo (el stand de ACCCSA se facturó en julio).
      const ultimaCuota = s.cobros[0]?.periodo;
      const finDeLaUltima = ultimaCuota && ultimaCuota > c.mes ? new Date(Date.UTC(Number(ultimaCuota.slice(0, 4)), Number(ultimaCuota.slice(5, 7)), 0)) : null;
      await tx.servicioContratado.update({ where: { id: s.id }, data: { estado: "FINALIZADO", contratoFin: s.contratoFin ?? finDeLaUltima ?? ultimoDia } });
      terminados.push(nombre);
    }
    return { venta: v.nombre, terminados, siguenActivos };
  });
}

const SQL_DE_LICENCIAS = "2026-12-14-licencia-de-cada-venta.sql";

/**
 * ¿«La paga el cliente a HubSpot» la decide dirección en esta venta? Si no tiene cliente (no se sabe si revende), o si su
 * cliente le compra licencias a Smarteam: un contrato de licencias (a mano o de una propuesta ganada), un servicio de
 * licencias en Cobranza, u otra ficha de su empresa. La misma regla que la lista (`quienRevendeLicencias`).
 */
async function laDecideDireccion(clientId: string | null): Promise<boolean> {
  if (!clientId) return true;
  const licencias = await cargarLicenciasDelReporte();
  const cuentas = [...new Set(licencias.map((l) => l.cuentaId))];
  const [conContrato, grupos] = await Promise.all([
    cuentas.length ? prisma.cuentaFinanciera.findMany({ where: { id: { in: cuentas } }, select: { clientId: true } }) : Promise.resolve([]),
    cargarGruposDeEmpresa(),
  ]);
  return (await quienRevendeLicencias(conContrato.map((c) => c.clientId), grupos))(clientId);
}

/**
 * Una persona corrige qué es la licencia de una venta (2026-12-14): «Es servicio», «La paga el cliente a HubSpot» (no es
 * una venta sin plan: Smarteam cobra la comisión) o «La revendemos». Una fila por clic; vale la más nueva de la venta, y
 * para la venta entera (lib/ventas/licencia-de-la-venta.ts).
 * «La paga el cliente a HubSpot» en la venta de un cliente que revende, o de una sin cliente, la decide solo dirección
 * (`esDireccion`): saca la venta de las pendientes y su monto de «Ventas sin cobranza», y es dirección quien dice qué es
 * licencia ahí (las preguntas de la tanda 2.2). 403 para los demás.
 */
export async function decidirLicenciaDeLaVenta(
  input: { ventaId: string; decision: DecisionDeLicencia; nota?: string | null },
  actor: string,
  esDireccion: boolean,
): Promise<{ venta: string; decision: DecisionDeLicencia }> {
  const sinTabla = () => new CobranzaError(`Falta correr el SQL de la licencia de cada venta (${SQL_DE_LICENCIAS}). Avísale a quien mantiene Nexus.`, 503);
  if (!modeloDisponible(prisma.decisionDeLicenciaDeVenta)) throw sinTabla();
  const v = await prisma.ventaGanada.findFirst({ where: { id: input.ventaId, ...VENTA_QUE_CUENTA }, select: { id: true, nombre: true, clientId: true } });
  if (!v) throw new CobranzaError("Esa venta ya no está entre las ganadas.", 404);
  if (input.decision === "LICENCIA_DIRECTA" && !esDireccion && (await laDecideDireccion(v.clientId))) {
    throw new CobranzaError(
      v.clientId
        ? "Ese cliente le compra licencias a Smarteam: si esta la paga directo a HubSpot, lo decide dirección."
        : "La venta todavía no tiene cliente en Nexus: si la paga directo a HubSpot, lo decide dirección.",
      403,
    );
  }
  try {
    await prisma.decisionDeLicenciaDeVenta.create({
      data: { ventaId: v.id, decision: input.decision, nota: input.nota?.trim() || null, decididoPor: actor.trim().toLowerCase() },
    });
  } catch (e) {
    if (esquemaDesactualizado(e)) throw sinTabla();
    throw e;
  }
  return { venta: v.nombre, decision: input.decision };
}
