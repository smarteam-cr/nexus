/**
 * lib/cs/cartera.ts — arma las cuentas de la cartera desde la base y les aplica las reglas
 * (2026-10-04). SERVIDOR.
 *
 * Las reglas viven en `lib/cs/cartera-reglas.ts` (puro, con pruebas). Acá solo se junta lo que
 * cada cuenta necesita, en pocas consultas por lote:
 *  · los proyectos (la cartera de `loadPortfolio` + los cerrados hace poco, para el cruce de uso),
 *  · el crudo de HubSpot Partner, las señales de HubSpot (tickets, último contacto),
 *  · la última reunión (por la regla única de pertenencia), las alertas vivas,
 *  · la facturación (Cobranza) y las licencias cargadas a mano.
 *
 * La misma función arma UNA cuenta para la ficha (`cargarCuentas([id])`): el índice y la ficha no
 * pueden contar historias distintas de la misma cuenta.
 */
import "server-only";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { loadPortfolio, type PortfolioRow } from "@/lib/portfolio/load";
import { CS_CLIENT_WHERE } from "@/lib/clients/kind";
import { esPipelineIdDeCs, PROYECTO_DE_PIPELINE_CS_WHERE } from "@/lib/projects/scope";
import { resolvePipeline } from "@/lib/projects/kind";
import { etapaDeNexusPorNombre } from "@/lib/clients/que-sigue-del-proyecto";
import { belongsToClient, whereBelongsToClient } from "@/lib/sessions/project-sources";
import { buildInternalDomainsSet } from "@/lib/sessions/categorize";
import { motivoApagado } from "@/lib/jobs/requisitos";
import { leerPartner } from "./lectura-partner";
import { resumirFacturacion, type CobroDeLaCuenta } from "./facturacion-de-la-cuenta";
import { normalizarMoneda } from "./formato";
import {
  DIAS_DE_REUNIONES_PARA_CONTACTO,
  VENTANA_TRAS_CIERRE,
  adopcionPorHub,
  alertaDeLaCuenta,
  alertasParaRevisar,
  carteraEnUnaLinea,
  cierreDeLaAlerta,
  consumoDeLaCartera,
  entregaDeProyectos,
  equipo,
  listaParaLlamar,
  cuentasParaBuscar,
  cseVigente,
  nivelDePartner,
  oportunidades,
  primeros90Dias,
  renovacionesProximas,
  ultimoContactoDeLaCuenta,
  type AlertaCerrada,
  type CuentaDeCartera,
  type ProyectoDeCuenta,
  type UsoAnterior,
} from "./cartera-reglas";
import type { CierreAnterior } from "./alertas-reglas";
import { filasDeLaCartera } from "./clasificacion";
import { leerClasificaciones } from "./clasificacion-server";
import { leerAjustes } from "./ajustes-de-salud-server";
import { leerMotivosDelEquipo, leerPrioridades } from "./prioridad-de-cuenta-server";
import { prioridadesVisibles, type PrioridadGuardada } from "./prioridad-de-cuenta";
import { datosDeMarcha } from "./proyecto-en-marcha-server";
import { alertaApagadaPorMarcha, bloqueadoEnHubspot, marchaDelProyecto } from "./proyecto-en-marcha";
import { leerVistas } from "./vistas-de-cartera-server";
import { cargarConfigCarga } from "@/lib/carga/queries";
import { esCuentaDePrueba } from "@/lib/documentacion/equipo";
import { esDelEquipoTecnico } from "@/lib/hubspot/encargados";
import { DE_LA_PREVENTA } from "@/lib/exploraciones/marco";
import { esExcliente } from "./exclientes";
import { cuentasExcliente } from "./exclientes-server";

import { cuentasSinCse, DIAS_DE_REUNIONES_PARA_PROPONER, type CseDelEquipo, type CuentaSinCse } from "./sin-cse";

const DIA_MS = 86_400_000;

const ymd = (d: Date) => d.toISOString().slice(0, 10);

/** «Hoy» en Costa Rica (UTC−6), que es donde se lee la pantalla. */
export function hoyEnCostaRica(ahora = new Date()): string {
  return ymd(new Date(ahora.getTime() - 6 * 3_600_000));
}

/**
 * El último puntaje de uso que dio HubSpot por registro de Partner Clients, de la copia semanal.
 * Solo se pide para las cuentas que hoy vienen sin puntaje (`CuentaDeCartera.usoAnterior`).
 */
export async function ultimoUsoConocido(partnerIds: string[]): Promise<Map<string, UsoAnterior>> {
  const out = new Map<string, UsoAnterior>();
  if (partnerIds.length === 0) return out;
  const filas = await prisma.partnerUsageSnapshot.findMany({
    where: { hubspotPartnerClientId: { in: partnerIds }, uusScore: { not: null } },
    orderBy: { weekKey: "desc" },
    select: { hubspotPartnerClientId: true, uusScore: true, capturedAt: true },
  });
  for (const f of filas) {
    if (!out.has(f.hubspotPartnerClientId) && f.uusScore !== null) {
      out.set(f.hubspotPartnerClientId, { uso: Math.round(f.uusScore), fecha: ymd(f.capturedAt) });
    }
  }
  return out;
}

function esBloqueado(hubspotStatus: string | null, etapa: string | null): boolean {
  return bloqueadoEnHubspot({ estadoHubspot: hubspotStatus, etapaHubspot: etapa });
}

/**
 * Quienes están dados de baja en Nexus, por correo. HubSpot los puede seguir teniendo como dueños de
 * proyectos activos; para Éxito del cliente esos proyectos no tienen CSE (nadie los lleva).
 */
export async function cseDeBajaPorCorreo(): Promise<Map<string, string>> {
  const filas = await prisma.teamMember.findMany({ where: { deactivatedAt: { not: null } }, select: { email: true, name: true } });
  return new Map(filas.map((m) => [m.email.toLowerCase(), m.name]));
}

function proyectoDesdeFila(
  r: PortfolioRow,
  ops:
    | {
        hubspotStatus: string | null;
        hubspotBlockReason: string | null;
        hubspotBlockDetail: string | null;
        hubspotPipelineId?: string | null;
        hubspotServiceId?: string | null;
        hubspotCreatedAt?: Date | null;
      }
    | undefined,
  deBaja: ReadonlyMap<string, string>,
): ProyectoDeCuenta {
  const s = r.summary;
  const atrasado = s.scheduleAlarmsActive && (s.overduePhases > 0 || s.overdueTasks > 0);
  return {
    id: r.projectId,
    nombre: r.projectName,
    etapa: r.stageLabel ?? s.stage?.label ?? null,
    // La etapa que el equipo mueve en HubSpot manda: «Continuidad» es un servicio recurrente y «Adopción» es
    // adopción aunque Nexus infiera otra. Sin una que se reconozca (Bloqueado), la que infiere Nexus.
    /* Un servicio recurrente (SmartLoop, 2026-10-17) está en operación continua aunque su etapa se llame
       «Implementación» o «Adopción»: esas son las etapas de su CICLO, no las de una implementación. Sin esto la
       clasificación lo leía como «proyecto en curso» y no como «servicio recurrente». */
    etapaClave: resolvePipeline(ops?.hubspotPipelineId ?? null)?.servicioRecurrente
      ? "OPERACION_CONTINUA"
      : (etapaDeNexusPorNombre(r.stageLabel) ?? s.stage?.effective ?? null),
    ...cseVigente(r.cseName, r.cseEmail, deBaja),
    activo: true,
    // Lo que mira la regla de quién lleva la cuenta (lib/cuentas/encargado.ts): un proyecto de Desarrollo no la define.
    deCs: ops ? esPipelineIdDeCs(ops.hubspotPipelineId) : true,
    deHubspot: ops ? !!ops.hubspotServiceId : true,
    creadoAt: ops?.hubspotCreatedAt?.toISOString() ?? null,
    bloqueado: esBloqueado(ops?.hubspotStatus ?? null, r.stageLabel),
    motivoBloqueo: ops?.hubspotBlockReason ?? null,
    detalleBloqueo: ops?.hubspotBlockDetail ?? null,
    atraso: atrasado ? { dias: Math.max(1, s.worstDaysLate), fase: s.worstOverduePhase?.name ?? null } : null,
    cierre: { prometido: s.closing.promisedISO, proyectado: s.closing.projectedISO, corrimientoDias: s.closing.driftDays },
    avance: s.progress.tasksTotal > 0 ? s.progress.pct : null,
    salud: s.health.resolved,
    cerradoEn: null,
  };
}

/**
 * El último contacto de cada cliente, con la regla de `ultimoContactoDeLaCuenta`: las reuniones de la
 * cuenta (regla ÚNICA de pertenencia) de los últimos meses, sin las de puertas adentro, y lo que
 * registró HubSpot. Una consulta para todos los clientes; devuelve con qué preguntar por cada uno.
 */
async function leerContactos(
  ids: readonly string[],
  ahora: Date,
): Promise<(clientId: string, ultimoHubspot: Date | null) => string | null> {
  const desde = new Date(ahora.getTime() - DIAS_DE_REUNIONES_PARA_CONTACTO * DIA_MS);
  const [reuniones, categorias] = await Promise.all([
    prisma.firefliesSession.findMany({
      where: { OR: ids.flatMap((id) => whereBelongsToClient(id).OR), date: { lte: ahora, gte: desde } },
      select: { resolvedClientId: true, manualClientId: true, date: true, participants: true, organizerEmail: true },
    }),
    // Los dominios propios, como en el vigía (lib/cs/watchdog-cuenta.ts): las categorías internas.
    prisma.sessionCategory.findMany({ select: { domains: true, kind: true } }),
  ]);
  const propios = buildInternalDomainsSet(categorias);
  return (clientId, ultimoHubspot) =>
    ultimoContactoDeLaCuenta(
      reuniones.filter((s) => belongsToClient(s, clientId)),
      ultimoHubspot,
      propios,
    );
}

/** El último contacto de UN cliente: para la cuenta de respaldo de la ficha (lib/cs/load-account.ts). */
export async function ultimoContactoDeUnCliente(clientId: string, ultimoHubspot: Date | null): Promise<string | null> {
  const de = await leerContactos([clientId], new Date());
  return de(clientId, ultimoHubspot);
}

/**
 * Las cuentas, ya armadas. `clientIds` = las que se quieren (null = toda la cartera que deja ver
 * `clientWhere`). La cartera es: clientes con proyecto activo de cartera, más los clientes con
 * suscripción activa en HubSpot Partner aunque hoy no tengan proyecto (renuevan igual).
 *
 * Con `incluirSinServicio` (2026-10-07) vienen además los clientes SIN nada activo, marcados `enCartera: false`:
 * son los que la clasificación llama «sin servicio activo» o «excliente», y los que la CSL quiere encontrar
 * («alto potencial sin servicio activo»). Las preguntas de la cartera (a quién llamar, qué renueva…) siguen
 * mirando solo las que están en la cartera.
 */
export async function cargarCuentas(
  clientWhere: Prisma.ClientWhereInput | null,
  opciones: { clientIds?: string[]; filas?: PortfolioRow[]; incluirSinServicio?: boolean } = {},
): Promise<CuentaDeCartera[]> {
  const ahora = new Date();
  const hoy = hoyEnCostaRica(ahora);
  // `AND` y no un spread: el where de acceso puede traer su propio `OR` y pisaría al de cartera.
  const filtroCliente: Prisma.ClientWhereInput = {
    AND: [
      CS_CLIENT_WHERE,
      ...(clientWhere ? [clientWhere] : []),
      ...(opciones.clientIds ? [{ id: { in: opciones.clientIds } }] : []),
    ],
  };

  const filas = (opciones.filas ?? (await loadPortfolio(filtroCliente))).filter((r) => r.status === "active");
  const conPartner = await prisma.clientPartnerSnapshot.findMany({
    where: { client: filtroCliente },
    select: { clientId: true, hubspotPartnerClientId: true, properties: true },
  });
  const partnerPorCliente = new Map(conPartner.map((s) => [s.clientId as string, leerPartner(s.properties)]));
  const registroPorCliente = new Map(conPartner.map((s) => [s.clientId as string, s.hubspotPartnerClientId]));

  const conAlgoActivo = [
    ...filas.map((r) => r.clientId),
    ...conPartner.filter((s) => partnerPorCliente.get(s.clientId as string)?.activa).map((s) => s.clientId as string),
  ];
  // Un excliente confirmado no está en la cartera aunque le quede un proyecto o una suscripción activa (2026-10-17,
  // lib/cs/exclientes.ts): sale de «A quién llamar», de las lecturas y de las alertas. Se ve en «Fuera de la cartera».
  const exclientes = await cuentasExcliente([...new Set(conAlgoActivo)]);
  const deLaCartera = new Set(conAlgoActivo.filter((id) => !exclientes.has(id)));
  const sinServicio = opciones.incluirSinServicio
    ? (await prisma.client.findMany({ where: filtroCliente, select: { id: true } })).map((c) => c.id)
    : [];
  const ids = [...new Set([...deLaCartera, ...sinServicio])];
  if (ids.length === 0) return [];

  // Las cuentas que hoy vienen sin puntaje de uso: se busca el último que dio HubSpot.
  const sinUso = ids
    .filter((id) => partnerPorCliente.has(id) && partnerPorCliente.get(id)?.uso === null)
    .map((id) => registroPorCliente.get(id) as string);
  const [clientes, ops, cerrados, senales, contactoDe, alertas, cuentasFin, manuales, deBaja, usoAnterior, cierres, preventas, clasificaciones, ajustes, prioridades, paraMarcha] = await Promise.all([
    prisma.client.findMany({ where: { id: { in: ids } }, select: { id: true, name: true, company: true, tamUsd: true, tamFuente: true } }),
    prisma.project.findMany({
      where: { id: { in: filas.map((r) => r.projectId) } },
      select: { id: true, hubspotStatus: true, hubspotBlockReason: true, hubspotBlockDetail: true, hubspotPipelineId: true, hubspotServiceId: true, hubspotCreatedAt: true },
    }),
    // Los proyectos de CS cerrados hace poco: solo para el cruce «el uso cae desde que se cerró».
    // Nexus no guarda la fecha de cierre: la del último cambio es la aproximación (lo dice la UI).
    prisma.project.findMany({
      where: {
        ...PROYECTO_DE_PIPELINE_CS_WHERE,
        clientId: { in: ids },
        status: { in: ["inactive", "completed"] },
        updatedAt: { gte: new Date(ahora.getTime() - VENTANA_TRAS_CIERRE * DIA_MS) },
      },
      select: { id: true, name: true, clientId: true, updatedAt: true },
    }),
    prisma.clientCsSignals.findMany({
      where: { clientId: { in: ids } },
      select: { clientId: true, lastEngagementAt: true, openTicketCount: true, ticketsSupported: true },
    }),
    // El último contacto: reuniones CON el cliente (regla ÚNICA de pertenencia) o HubSpot.
    leerContactos(ids, ahora),
    prisma.csAlert.findMany({
      where: { clientId: { in: ids }, status: { in: ["OPEN", "SEEN"] } },
      orderBy: { lastDetectedAt: "desc" },
      select: {
        id: true, clientId: true, severity: true, category: true, title: true, reason: true, suggestedAction: true,
        status: true, agentRunId: true, lastDetectedAt: true, dedupeKey: true, evidence: true, projectId: true, project: { select: { name: true } },
      },
    }),
    prisma.cuentaFinanciera.findMany({
      where: { clientId: { in: ids } },
      select: {
        clientId: true,
        creditoDias: true,
        // Para la clasificación: los servicios recurrentes que siguen activos.
        servicios: { where: { modalidad: "RECURRENTE", estado: "ACTIVO" }, select: { id: true } },
        cobros: {
          select: { estado: true, fechaProgramada: true, fechaEmision: true, fechaCobro: true, promesaPago: true, monto: true, moneda: true, contraEntrega: true, entregadoEn: true },
        },
      },
    }),
    prisma.licenciaCliente.findMany({
      where: { clientId: { in: ids } },
      select: { clientId: true, hub: true, plan: true, fechaRenovacion: true, montoMensual: true, moneda: true },
    }),
    cseDeBajaPorCorreo(),
    ultimoUsoConocido(sinUso),
    // Para la clasificación: el último proyecto de cartera cerrado (cualquier fecha), las preventas abiertas y lo
    // que ya confirmó la CSL.
    prisma.project.groupBy({
      by: ["clientId"],
      where: { ...PROYECTO_DE_PIPELINE_CS_WHERE, clientId: { in: ids }, status: { in: ["inactive", "completed"] } },
      _max: { updatedAt: true },
    }),
    prisma.exploracionDeVenta.findMany({ where: { clientId: { in: ids }, archivadaEn: null, ...DE_LA_PREVENTA }, select: { clientId: true } }),
    leerClasificaciones(ids),
    // El color corregido a mano y el «en espera del cliente» (2026-10-09).
    leerAjustes(ids),
    // La marca de prioridad (2026-10-29). Sin la tabla, ninguna cuenta la tiene.
    leerPrioridades(ids),
    // ¿Cada proyecto activo está en marcha? (2026-10-29): uno sin arrancar o bloqueado no pinta riesgo ni muestra alertas.
    datosDeMarcha(filas.map((r) => r.projectId)),
  ]);
  const marchaPorProyecto = new Map([...paraMarcha].map(([id, d]) => [id, marchaDelProyecto(d, hoy)]));
  // Lo que apaga la regla (`alertaApagadaPorMarcha`) no se muestra: el barrido del vigía y scripts/cerrar-alertas-de-
  // proyectos-detenidos.ts lo cierran. Lo que no apaga (una queja, una alerta de la cuenta con otro proyecto en marcha)
  // sigue a la vista aunque el vigía se la haya colgado a un proyecto detenido.
  const fueraDeMarcha = new Set([...marchaPorProyecto].filter(([, m]) => m.estado !== "en-marcha").map(([id]) => id));
  const conProyectoEnMarcha = new Set(filas.filter((r) => !fueraDeMarcha.has(r.projectId)).map((r) => r.clientId));
  const ultimoCierrePorCliente = new Map(cierres.map((c) => [c.clientId, c._max.updatedAt ? ymd(c._max.updatedAt) : null]));
  const conPreventa = new Set(preventas.map((p) => p.clientId));

  const opsPorProyecto = new Map(ops.map((o) => [o.id, o]));
  const senalPorCliente = new Map(senales.map((s) => [s.clientId, s]));
  // Una alerta que volvió muestra cómo se cerró la vez anterior.
  const cierreAnterior = await cierresAnteriores(alertas.map((a) => a.dedupeKey));

  return clientes
    .map((cl): CuentaDeCartera => {
      const proyectos: ProyectoDeCuenta[] = [
        ...filas
          .filter((r) => r.clientId === cl.id)
          .map((r) => ({ ...proyectoDesdeFila(r, opsPorProyecto.get(r.projectId), deBaja), marcha: marchaPorProyecto.get(r.projectId) ?? null })),
        ...cerrados
          .filter((p) => p.clientId === cl.id)
          .map((p) => ({
            id: p.id,
            nombre: p.name,
            etapa: null,
            cseNombre: null,
            cseEmail: null,
            activo: false,
            bloqueado: false,
            motivoBloqueo: null,
            detalleBloqueo: null,
            atraso: null,
            cierre: { prometido: null, proyectado: null, corrimientoDias: null },
            avance: null,
            salud: "SALUDABLE",
            cerradoEn: ymd(p.updatedAt),
          })),
      ];
      const senal = senalPorCliente.get(cl.id);
      // Una reunión de puertas adentro sobre el cliente NO es contacto con él (Elías, 2026-10-05).
      const ultimoContacto = contactoDe(cl.id, senal?.lastEngagementAt ?? null);
      const fin = cuentasFin.find((c) => c.clientId === cl.id);
      const cobros: CobroDeLaCuenta[] = (fin?.cobros ?? []).map((c) => ({
        estado: c.estado,
        fechaProgramada: ymd(c.fechaProgramada),
        fechaEmision: c.fechaEmision ? ymd(c.fechaEmision) : null,
        fechaCobro: c.fechaCobro ? ymd(c.fechaCobro) : null,
        promesaPago: c.promesaPago ? ymd(c.promesaPago) : null,
        monto: Number(c.monto),
        moneda: c.moneda,
        contraEntrega: c.contraEntrega,
        entregadoEn: c.entregadoEn ? ymd(c.entregadoEn) : null,
      }));
      return {
        clientId: cl.id,
        nombre: cl.company || cl.name,
        partner: partnerPorCliente.get(cl.id) ?? null,
        usoAnterior: usoAnterior.get(registroPorCliente.get(cl.id) ?? "") ?? null,
        proyectos,
        ultimoContacto,
        ticketsAbiertos: senal?.ticketsSupported ? senal.openTicketCount : null,
        // Las alertas de un excliente no se muestran (lib/cs/exclientes.ts).
        alertas: alertas
          .filter((a) => a.clientId === cl.id && !esExcliente(clasificaciones.porCliente.get(cl.id)) && !alertaApagadaPorMarcha({ category: a.category, proyectoFuera: !!a.projectId && fueraDeMarcha.has(a.projectId), cuentaConMarcha: conProyectoEnMarcha.has(cl.id) }))
          .map((a) => ({ ...alertaDeLaCuenta(a), antes: cierreAnterior.get(a.dedupeKey) ?? null })),
        facturacion: resumirFacturacion(cobros, hoy, fin?.creditoDias ?? null),
        licenciasManuales: manuales
          .filter((m) => m.clientId === cl.id)
          .map((m) => ({
            hub: m.hub,
            plan: m.plan,
            fechaRenovacion: m.fechaRenovacion ? ymd(m.fechaRenovacion) : null,
            montoMensual: m.montoMensual,
            // Texto libre hasta el 2026-10-05: «usd» y «USD» eran dos monedas.
            moneda: normalizarMoneda(m.moneda),
          })),
        enCartera: deLaCartera.has(cl.id),
        serviciosRecurrentes: fin?.servicios.length ?? 0,
        ultimoCierre: ultimoCierrePorCliente.get(cl.id) ?? null,
        preventaViva: conPreventa.has(cl.id),
        tamUsd: cl.tamUsd === null ? null : Number(cl.tamUsd),
        tamFuente: cl.tamFuente,
        clasificacion: clasificaciones.porCliente.get(cl.id) ?? null,
        ajustes: ajustes.porCliente.get(cl.id) ?? null,
        prioritaria: prioridades.porCliente.get(cl.id) ?? null,
      };
    })
    .sort((a, b) => a.nombre.localeCompare(b.nombre));
}

/** De dónde salen los datos de la pantalla, con su fecha: la CSL tiene que saber qué tan viejo es. */
export interface FuentesDeCartera {
  partner: { at: string | null; apagado: string | null };
  puntos: { at: string | null };
  senales: { at: string | null; apagado: string | null };
  reuniones: { at: string | null };
  vigia: { encendido: boolean; motivo: string | null; ultimaCorrida: string | null };
  /** Si el vigía pudo leer los correos de los clientes en su última corrida que lo supo (2026-10-09). */
  correos: { conPermiso: boolean | null };
}

export async function cargarFuentes(cuentas: readonly CuentaDeCartera[]): Promise<FuentesDeCartera> {
  const ids = cuentas.map((c) => c.clientId);
  const [partner, senales, reunion, ajustes, corrida] = await Promise.all([
    prisma.clientPartnerSnapshot.aggregate({ where: { clientId: { in: ids } }, _max: { fetchedAt: true } }),
    prisma.clientCsSignals.aggregate({ where: { clientId: { in: ids } }, _max: { fetchedAt: true } }),
    prisma.firefliesSession.aggregate({
      where: { OR: ids.flatMap((id) => whereBelongsToClient(id).OR), date: { lte: new Date() } },
      _max: { date: true },
    }),
    prisma.csSettings.findUnique({ where: { id: "cs" }, select: { watchdogEnabled: true } }),
    prisma.agentRun.findFirst({ where: { agentSlug: "cs-watchdog", status: "DONE" }, orderBy: { createdAt: "desc" }, select: { createdAt: true } }),
  ]);
  // El permiso de correos lo dice la última corrida del vigía que pudo saberlo (las de antes del 2026-10-09 no lo dicen).
  const conCorreos = await prisma.agentRun
    .findMany({
      where: { agentSlug: "cs-watchdog", status: "DONE", output: { contains: "correosConPermiso" } },
      orderBy: { createdAt: "desc" },
      take: 10,
      select: { output: true },
    })
    .catch(() => []);
  const permisoDeCorreos = (() => {
    for (const r of conCorreos) {
      try {
        const v = (JSON.parse(r.output ?? "{}") as { correosConPermiso?: unknown }).correosConPermiso;
        if (typeof v === "boolean") return v;
      } catch {
        /* una salida vieja o rota no dice nada */
      }
    }
    return null;
  })();
  /* Encendido = el interruptor de la base, que desde el 2026-10-05 (D14) frena TODAS las vías. Sin
     la variable del cron el barrido diario no corre, pero el vigía sigue corriendo al abrir cada
     cliente y a mano: decir «apagado» por la variable era mentir. El motivo del cron queda en `motivo`. */
  const apagadoEnAjustes = !!ajustes && !ajustes.watchdogEnabled;
  const motivoVigia = apagadoEnAjustes
    ? "Apagado desde los ajustes de Éxito del cliente."
    : motivoApagado("cs-watchdog-daily", process.env);
  return {
    partner: { at: partner._max.fetchedAt?.toISOString() ?? null, apagado: motivoApagado("cs-partner-daily", process.env) },
    puntos: { at: nivelDePartner(cuentas, hoyEnCostaRica()).actualizadoEn },
    senales: { at: senales._max.fetchedAt?.toISOString() ?? null, apagado: motivoApagado("cs-signals-daily", process.env) },
    reuniones: { at: reunion._max.date?.toISOString() ?? null },
    vigia: { encendido: !apagadoEnAjustes, motivo: motivoVigia, ultimaCorrida: corrida?.createdAt.toISOString() ?? null },
    correos: { conPermiso: permisoDeCorreos },
  };
}

/** Todo lo que pinta el índice, ya calculado (el navegador solo filtra). */
export async function cargarCarteraDeLaCsl(clientWhere: Prisma.ClientWhereInput | null) {
  const hoy = hoyEnCostaRica();
  // Las vistas guardadas, la meta de recurrentes por CSE y el id de cada persona (para su 1:1 en la carga).
  const [vistas, configCarga, delEquipo] = await Promise.all([
    leerVistas().catch(() => ({ vistas: [], faltaLaTabla: true })),
    cargarConfigCarga().catch(() => null),
    prisma.teamMember.findMany({
      where: { deactivatedAt: null },
      select: { id: true, email: true, name: true, roleEnum: true },
      orderBy: { name: "asc" },
    }),
  ]);
  // Todas las cuentas para la clasificación y el buscador; las preguntas de la cartera, solo las que están en ella.
  const todas = await cargarCuentas(clientWhere, { incluirSinServicio: true });
  const cuentas = todas.filter((c) => c.enCartera !== false);
  const fuentes = await cargarFuentes(cuentas);
  const llamar = listaParaLlamar(cuentas, hoy);
  const adopcion = adopcionPorHub(cuentas);
  return {
    hoy,
    totalCuentas: cuentas.length,
    conProyecto: cuentas.filter((c) => c.proyectos.some((p) => p.activo)).length,
    gestionadas: cuentas.filter((c) => c.partner?.gestionada && c.partner.activa).length,
    linea: carteraEnUnaLinea(cuentas, hoy),
    entrega: entregaDeProyectos(cuentas),
    llamar,
    /** Todas las cuentas, para el buscador del índice (las pestañas solo traen las que aparecen en alguna pregunta). */
    cuentas: cuentasParaBuscar(todas, hoy),
    /** La pestaña «Cartera»: TODOS los clientes, con su clasificación (lo confirmado y lo que propone Nexus). */
    cartera: filasDeLaCartera(todas, hoy),
    /** false = el SQL de la clasificación todavía no corrió: se ven las propuestas, pero no se puede confirmar. */
    clasificacionLista: !(await leerClasificaciones(todas.slice(0, 1).map((c) => c.clientId))).faltaLaTabla,
    /** Las vistas guardadas de la pestaña «Cartera» (compartidas). */
    vistas: vistas.vistas,
    vistasListas: !vistas.faltaLaTabla,
    /** Cuántas recurrentes lleva bien un CSE (los supuestos de la carga). */
    metaRecurrentes: configCarga?.config.metaRecurrentes ?? { min: 6, max: 7 },
    /** El id de cada persona del equipo por correo, para abrir su 1:1 en la carga. */
    idsDelEquipo: Object.fromEntries(delEquipo.map((m) => [m.email.toLowerCase(), m.id])) as Record<string, string>,
    /** A quién se le puede pasar una cuenta: el equipo activo (sin las cuentas de prueba ni el equipo técnico). */
    equipoParaPase: delEquipo.filter((m) => !esCuentaDePrueba(m.name) && !esDelEquipoTecnico(m.roleEnum)).map((m) => ({ email: m.email, name: m.name })),
    /** false = el SQL de las correcciones del color todavía no corrió: se ve el color de Nexus, sin corregir. */
    ajustesListos: !(await leerAjustes(todas.slice(0, 1).map((c) => c.clientId))).faltaLaTabla,
    /** Las marcas de prioridad, por cuenta: las lee la columna «Prioritaria» de todos los listados. */
    prioritarias: prioridadesVisibles(new Map(todas.flatMap((c): Array<[string, PrioridadGuardada]> => (c.prioritaria ? [[c.clientId, c.prioritaria]] : [])))),
    /** Los motivos que creó el equipo: el menú de la columna los ofrece junto a los fijos. */
    motivosDePrioridad: await leerMotivosDelEquipo(),
    renovaciones: renovacionesProximas(cuentas, hoy, 120),
    adopcion,
    primeros90: primeros90Dias(cuentas, hoy),
    consumo: consumoDeLaCartera(cuentas),
    oportunidades: oportunidades(cuentas),
    equipo: equipo(cuentas, hoy),
    /** Las cuentas con proyectos activos sin CSE y a quién propone Nexus (lo confirma la CSL con el pase de cuenta). */
    sinCse: await proponerCseParaLasCuentas(
      cuentas,
      delEquipo.filter((m) => !esCuentaDePrueba(m.name) && !esDelEquipoTecnico(m.roleEnum)).map((m) => ({ email: m.email, nombre: m.name, esCse: m.roleEnum === "CSE" })),
    ),
    nivel: nivelDePartner(cuentas, hoy),
    fuentes,
    /** Las abiertas, por cuenta: la vista «Alertas» de «A quién llamar». */
    alertasAbiertas: alertasParaRevisar(todas, hoy),
    /** Las cerradas de los últimos `DIAS_DE_CERRADAS` días: salen de la lista, pero se consultan. */
    alertasCerradas: await alertasCerradas(todas.filter((c) => !esExcliente(c.clasificacion)).map((c) => c.clientId)),

  };
}

export type CarteraDeLaCsl = Awaited<ReturnType<typeof cargarCarteraDeLaCsl>>;

/**
 * Las cuentas con proyectos activos sin CSE, con la propuesta de `lib/cs/sin-cse.ts`. Las reuniones son las del
 * cliente (regla ÚNICA de pertenencia) que ya ocurrieron en los últimos 90 días; solo se leen los participantes.
 */
async function proponerCseParaLasCuentas(
  cuentas: readonly CuentaDeCartera[],
  equipoActivo: readonly CseDelEquipo[],
  ahora = new Date(),
): Promise<CuentaSinCse[]> {
  const conHueco = cuentas.filter((c) => c.proyectos.some((p) => p.activo && !p.cseNombre));
  if (conHueco.length === 0) return [];
  const desde = new Date(ahora.getTime() - DIAS_DE_REUNIONES_PARA_PROPONER * DIA_MS);
  const reuniones = await prisma.firefliesSession.findMany({
    where: { OR: conHueco.flatMap((c) => whereBelongsToClient(c.clientId).OR), date: { lte: ahora, gte: desde } },
    select: { resolvedClientId: true, manualClientId: true, participants: true },
  });
  const porCuenta = new Map(
    conHueco.map((c) => [c.clientId, reuniones.filter((r) => belongsToClient(r, c.clientId)).map((r) => r.participants)]),
  );
  return cuentasSinCse(conHueco, equipoActivo, porCuenta);
}

/** Cuántos días se pueden consultar las alertas cerradas desde el índice. */
export const DIAS_DE_CERRADAS = 30;

/**
 * Las alertas cerradas (resueltas o descartadas) de las cuentas que se ven, de los últimos
 * `DIAS_DE_CERRADAS` días: la lista principal ya no las muestra, pero se pueden consultar.
 */
export async function alertasCerradas(clientIds: readonly string[], ahora = new Date()): Promise<AlertaCerrada[]> {
  if (clientIds.length === 0) return [];
  const filas = await prisma.csAlert.findMany({
    where: {
      clientId: { in: [...clientIds] },
      status: { in: ["RESOLVED", "DISMISSED"] },
      resolvedAt: { gte: new Date(ahora.getTime() - DIAS_DE_CERRADAS * DIA_MS) },
    },
    orderBy: { resolvedAt: "desc" },
    take: 300,
    select: {
      id: true, clientId: true, severity: true, title: true, reason: true, agentRunId: true, status: true,
      resolvedAt: true, resolvedByEmail: true, resolutionNote: true,
      client: { select: { name: true, company: true } }, project: { select: { name: true } },
    },
  });
  return filas.flatMap((a) => {
    const cierre = cierreDeLaAlerta(a);
    if (!cierre) return [];
    return [{
      id: a.id,
      clientId: a.clientId,
      cuenta: a.client.company || a.client.name,
      severidad: a.severity,
      titulo: a.title,
      razon: a.reason,
      proyecto: a.project?.name ?? null,
      delAgente: !!a.agentRunId,
      estado: cierre.estado,
      cerradaEn: cierre.fecha,
      quien: cierre.quien,
      nota: cierre.nota,
    }];
  });
}

/** Por llave: cómo se cerró la última alerta cerrada de cada una (para mostrarla junto a la que volvió). */
export async function cierresAnteriores(llaves: readonly string[]): Promise<Map<string, CierreAnterior>> {
  const out = new Map<string, CierreAnterior>();
  if (llaves.length === 0) return out;
  const filas = await prisma.csAlert.findMany({
    where: { dedupeKey: { in: [...new Set(llaves)] }, status: { in: ["RESOLVED", "DISMISSED"] } },
    orderBy: { resolvedAt: "desc" },
    select: { dedupeKey: true, status: true, resolvedAt: true, resolvedByEmail: true, resolutionNote: true },
  });
  for (const f of filas) {
    if (out.has(f.dedupeKey)) continue;
    const cierre = cierreDeLaAlerta(f);
    if (cierre) out.set(f.dedupeKey, cierre);
  }
  return out;
}
