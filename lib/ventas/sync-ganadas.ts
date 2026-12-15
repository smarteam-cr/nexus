/**
 * lib/ventas/sync-ganadas.ts
 *
 * Trae los tratos GANADOS de HubSpot y los espeja en `VentaGanada`. Es el dato que Nexus
 * no tenía: cuánto se vendió y —sobre todo— CUÁNDO. La fecha de venta no existe en
 * ninguna otra parte del sistema (`fechaInicioFacturacion` es la fecha del primer cobro
 * importado, no la del contrato).
 *
 * ── REGLAS DE ROBUSTEZ, todas por un motivo MEDIDO ──────────────────────────────
 *
 *  · LOCK EN DB (patrón `lib/cs/partner-sync.ts`): el cron, un botón y un script comparten
 *    UNA corrida a la vez entre las DOS máquinas que comparten esta base.
 *
 *  · GUARDA DE SANIDAD: si la búsqueda trae menos del 50% de lo que ya conocíamos, la
 *    corrida se marca parcial y NO reclasifica nada. Un 429 de HubSpot no puede vaciar el
 *    año de ventas.
 *
 *  · NUNCA se borra una fila. Un trato que dejó de volver se marca DESAPARECIDA; uno que
 *    volvió a una etapa abierta, REABIERTA. Borrar haría que el vendido de un año cerrado
 *    cambiara sin dejar rastro.
 *
 *  · BITÁCORA DE MONTO, que es el riesgo REAL: se midió que 0 de 121 tratos con cierre en
 *    2026 fueron reabiertos, pero 27 de 49 tienen el `amount` editado después de ganarse
 *    (DISTELSA pasó por 7 versiones, de $7.600 a $3.600). El vendido del año es un número
 *    vivo: sin bitácora se mueve solo.
 *
 *  · MONEDA NATIVA. Se guarda el monto tal como está en HubSpot más el convertido que
 *    HubSpot calcula, este último SOLO como control. Convertir es trabajo del reporte, con
 *    `TipoCambioMes`, como todo el resto del módulo.
 *
 *  · EL CLIENTE SE RESUELVE POR EMPRESA, y si falla, por el NOMBRE del trato — pero eso
 *    queda registrado en `clienteVia` porque es un HALLAZGO, no un éxito: significa que la
 *    venta cuelga de otra empresa que la que factura. Pasa por dos motivos reales: hay
 *    empresas duplicadas en HubSpot (el trato de AMVAC apunta a una company distinta de la
 *    que Nexus guarda) y hay grupos donde la venta se registra en la madre y la
 *    facturación en la hija (Analisalab bajo Grupo Inve, Corrugando bajo ACCCSA, y el TEC
 *    con sus sub-escuelas).
 */
import { prisma } from "@/lib/db/prisma";
import { Prisma } from "@prisma/client";
import { getSystemHubspotClient } from "@/lib/hubspot/client";
import { cargarRepartoDeEmpresas } from "@/lib/sessions/reparto-de-la-empresa-server";
import { leerDuenos } from "@/lib/hubspot/duenos";
import { huelaAPrueba } from "./clasificar-huecos";
import { copiarLineasDeVentas } from "./lineas-de-venta";
import { estadoAlDejarDeVolver, labelDePipeline, sigueGanado } from "./pipelines";
import { PROPIEDAD_COMPARTIDA, PROPIEDAD_TIPO_DE_NEGOCIO, compartidaAlFirmar, tipoDeNegocioDe, type CompartidaAlFirmar, type ValorEnLaHistoria } from "./tipo-de-negocio";

// Se re-exportan para no romper a quien ya las importaba de acá; viven en ./pipelines.
export { ETAPAS_GANADAS, ETAPAS_PERDIDAS, PIPELINES_VENTA_PROPIA } from "./pipelines";

const LOCK_KEY = "ventas-ganadas-sync-lock";
const LOCK_TIMEOUT_MS = 15 * 60 * 1000;

const PROPIEDADES = [
  "dealname",
  "amount",
  "amount_in_home_currency",
  "deal_currency_code",
  "closedate",
  "pipeline",
  "dealstage",
  "hs_date_entered_closedwon",
  // Quién vendió (2026-10-08): lo vendido por persona, para las metas y las comisiones.
  "hubspot_owner_id",
  // Qué es el negocio y con quién se compartió (2026-10-21, ./tipo-de-negocio.ts): el modelo de comisiones.
  PROPIEDAD_TIPO_DE_NEGOCIO,
  PROPIEDAD_COMPARTIDA,
];

export interface SyncVentasResult {
  /** true = otra corrida (esta u otra máquina) tiene el lock; no se hizo nada. */
  locked?: boolean;
  /** true = la búsqueda trajo sospechosamente poco; no se reclasificó nada. */
  parcial?: boolean;
  traidas: number;
  altas: number;
  actualizadas: number;
  sinCambio: number;
  cambios: number;
  /** Ventas espejadas SIN monto en HubSpot: existen, pero no se sabe cuánto valen. */
  sinMonto: number;
  reclasificadas: number;
  /** Las líneas de las ventas copiadas o actualizadas, y las borradas porque ya no están en su trato (tanda 3.3). */
  lineas?: { copiadas: number; borradas: number };
  errores: string[];
}

async function tomarLock(now: Date): Promise<boolean> {
  await prisma.cronJobState
    .upsert({ where: { id: LOCK_KEY }, update: {}, create: { id: LOCK_KEY } })
    .catch((e) => {
      if ((e as { code?: string })?.code !== "P2002") throw e;
    });
  const claimed = await prisma.cronJobState.updateMany({
    where: {
      id: LOCK_KEY,
      OR: [{ lastRunAt: null }, { lastRunAt: { lt: new Date(now.getTime() - LOCK_TIMEOUT_MS) } }],
    },
    data: { lastRunAt: now },
  });
  return claimed.count === 1;
}

async function soltarLock(): Promise<void> {
  await prisma.cronJobState.updateMany({ where: { id: LOCK_KEY }, data: { lastRunAt: null } }).catch(() => {});
}

const norm = (x: string) =>
  x
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]/g, "");

const numOrNull = (v: string | null | undefined): number | null => {
  if (v == null || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

const fechaOrNull = (v: string | null | undefined): Date | null => {
  if (!v) return null;
  const t = /^\d{10,}$/.test(v) ? Number(v) : Date.parse(v);
  return Number.isFinite(t) ? new Date(t) : null;
};

/** Solo el DÍA, en UTC: la fecha de cierre es una fecha de calendario, no un instante. */
const soloDia = (d: Date) => new Date(`${d.toISOString().slice(0, 10)}T00:00:00.000Z`);

/**
 * Sincroniza los tratos ganados con cierre en el rango pedido.
 *
 * `desde`/`hasta` en "YYYY-MM-DD". Por defecto, el año en curso — pero el backfill
 * histórico pasa un rango largo.
 */
export async function syncVentasGanadas(opciones: {
  desde: string;
  hasta: string;
  /** Solo mira y reporta: no escribe una fila. */
  dryRun?: boolean;
}): Promise<SyncVentasResult> {
  const now = new Date();
  const res: SyncVentasResult = {
    traidas: 0,
    altas: 0,
    actualizadas: 0,
    sinCambio: 0,
    cambios: 0,
    sinMonto: 0,
    reclasificadas: 0,
    errores: [],
  };

  if (!opciones.dryRun && !(await tomarLock(now))) return { ...res, locked: true };

  try {
    const hs = await getSystemHubspotClient();

    // ── 1. Traer los ganados del rango ────────────────────────────────────────
    const crudos: Array<{ id: string; p: Record<string, string | null> }> = [];
    let after: string | undefined;
    do {
      const r = await hs.apiRequest({
        method: "POST",
        path: "/crm/v3/objects/deals/search",
        body: {
          filterGroups: [
            {
              filters: [
                // ⭐ Los ganados de CUALQUIER pipeline (2026-11-13, pedido de Finanzas: «Vendido suma todos los
                // pipelines, también lo que vende Customer Success»). Antes se pedía por la lista de etapas ganadas
                // transcrita en ./pipelines.ts, y un pipeline nuevo —uno de Customer Success, por ejemplo— no entraba
                // nunca, sin que nada avisara. `hs_is_closed_won` lo calcula HubSpot con la etapa de cada pipeline.
                // Medido el 2026-11-13: los dos filtros traen los mismos 111 ganados de 2026 (hoy hay tres pipelines
                // y los tres estaban en la lista).
                { propertyName: "hs_is_closed_won", operator: "EQ", value: "true" },
                {
                  propertyName: "closedate",
                  operator: "BETWEEN",
                  // ⚠ EN MILIS, NO EN "YYYY-MM-DD". `closedate` es un instante, y con la
                  // fecha pelada HubSpot lee la medianoche: "2026-12-31" dejaba fuera TODO
                  // el 31 de diciembre. No es teórico — así se perdió un trato real de 2023
                  // (Seléctrica, cerrado el 31-dic a las 20:17), que al no volver en la
                  // búsqueda se marcaba REABIERTA y salía del vendido del año.
                  value: String(Date.parse(`${opciones.desde}T00:00:00.000Z`)),
                  highValue: String(Date.parse(`${opciones.hasta}T23:59:59.999Z`)),
                },
              ],
            },
          ],
          properties: PROPIEDADES,
          limit: 100,
          after,
        },
      });
      if (!r.ok) throw new Error(`HubSpot ${r.status}: ${(await r.text()).slice(0, 200)}`);
      const data = (await r.json()) as {
        results?: Array<{ id: string; properties: Record<string, string | null> }>;
        paging?: { next?: { after?: string } };
      };
      for (const d of data.results ?? []) crudos.push({ id: d.id, p: d.properties });
      after = data.paging?.next?.after;
    } while (after);
    res.traidas = crudos.length;

    // ── 2. La empresa de cada trato ───────────────────────────────────────────
    const companyDe = new Map<string, string>();
    for (let i = 0; i < crudos.length; i += 100) {
      const lote = crudos.slice(i, i + 100);
      const r = await hs.apiRequest({
        method: "POST",
        path: "/crm/v4/associations/deals/companies/batch/read",
        body: { inputs: lote.map((d) => ({ id: d.id })) },
      });
      if (!r.ok) {
        res.errores.push(`asociaciones lote ${i / 100 + 1}: HTTP ${r.status}`);
        continue;
      }
      const data = (await r.json()) as {
        results?: Array<{
          from: { id: string };
          to: Array<{ toObjectId: string; associationTypes?: Array<{ label?: string | null; typeId?: number }> }>;
        }>;
      };
      for (const x of data.results ?? []) {
        // ⚠ La empresa que manda es la que HubSpot marca PRIMARY, no la primera del
        // arreglo. Un trato asociado a dos empresas (grupo y filial) quedaba atribuido a
        // la que el API devolviera primero — orden que nadie garantiza.
        const primaria = x.to?.find((t) =>
          t.associationTypes?.some((a) => a.typeId === 5 || /primary/i.test(a.label ?? "")),
        );
        const elegida = primaria ?? x.to?.[0];
        if (elegida) companyDe.set(x.from.id, String(elegida.toObjectId));
      }
    }

    // ── 3. Los clientes de Nexus, para resolver ───────────────────────────────
    const reparto = await cargarRepartoDeEmpresas();
    const clientes = await prisma.client.findMany({
      select: { id: true, name: true, hubspotCompanyId: true },
    });
    const porCompany = new Map(clientes.filter((c) => c.hubspotCompanyId).map((c) => [c.hubspotCompanyId!, c]));
    const porNombre = new Map<string, typeof clientes>();
    for (const c of clientes) {
      // ⚠ La CASA no entra al mapa. Los tratos suelen llevar "SMARTEAM" en el nombre
      // ("ACCCSA + SMARTEAM | CONTRATO 2026", $25.200): si alguna vez se rompiera la
      // asociación a la empresa, esa venta se atribuiría a Smarteam misma en vez de
      // quedar sin resolver — y una venta mal atribuida es peor que una sin atribuir,
      // porque nadie la busca.
      if (/smarteam/i.test(c.name)) continue;
      const k = norm(c.name);
      if (k.length >= 6) porNombre.set(k, [...(porNombre.get(k) ?? []), c]);
    }
    // ⚠ De más específico a más genérico. Recorriendo el Map en su orden de inserción
    // ganaba el PRIMERO que calzara, y ese orden lo decide la consulta: entre "INVE" e
    // "INVE Analisalab" resolvía cualquiera de los dos según el día.
    const nombresPorLargo = [...porNombre.entries()].sort((a, b) => b[0].length - a[0].length);
    const resolverCliente = (dealId: string, dealName: string) => {
      const comp = companyDe.get(dealId);
      const directo = comp ? porCompany.get(comp) : undefined;
      if (directo) return { id: directo.id, via: "company", comp: comp ?? null };
      // El cliente nombrado dentro del trato: la venta de la madre que factura la hija.
      const completo = norm(dealName);
      for (const [k, arr] of nombresPorLargo) {
        if (completo.includes(k)) return { id: arr[0]!.id, via: "nombre", comp: comp ?? null };
      }
      return { id: null, via: null, comp: comp ?? null };
    };

    // ── 3b. Quién vendió: el dueño del trato, traducido a la persona de Nexus por su correo ──
    // También quien ya se fue del equipo: la venta sigue siendo suya. Si no se pueden leer los
    // dueños, la venta se guarda igual, sin vendedor, y se dice.
    let vendedorDe: (ownerId: string | null) => string | null = () => null;
    let duenosLeidos = false;
    try {
      const { porOwner } = await leerDuenos(hs);
      const equipo = await prisma.teamMember.findMany({ select: { id: true, email: true } });
      const porCorreo = new Map(equipo.map((m) => [m.email.trim().toLowerCase(), m.id]));
      vendedorDe = (ownerId) => {
        const email = ownerId ? porOwner.get(ownerId)?.email : null;
        return email ? (porCorreo.get(email) ?? null) : null;
      };
      duenosLeidos = true;
    } catch (e) {
      res.errores.push(`dueños de HubSpot: ${e instanceof Error ? e.message : String(e)} — las ventas quedan sin vendedor.`);
    }

    /** Ids ya dados de alta en esta corrida — vale también en seco. */
    const dadasDeAlta = new Set<string>();

    // ── 4. Guarda de sanidad ──────────────────────────────────────────────────
    // Las CONOCIDAS del rango: solo para la guarda y para saber cuáles dejaron de venir.
    const conocidas = await prisma.ventaGanada.findMany({
      where: { fechaCierre: { gte: new Date(`${opciones.desde}T00:00:00.000Z`), lte: new Date(`${opciones.hasta}T00:00:00.000Z`) } },
      select: {
        id: true,
        hubspotDealId: true,
        nombre: true,
        monto: true,
        fechaCierre: true,
        estado: true,
        clientId: true,
        hubspotOwnerId: true,
        vendedorId: true,
        tipoDeNegocio: true,
        compartidaConHubspotOwnerId: true,
        compartidaConId: true,
        compartidaDespuesDeLaFirma: true,
      },
    });
    // ⚠ Y las que ya existen de los tratos que ACABAN de llegar, sin filtrar por fecha.
    // Sin esto, un trato al que le editaron la fecha de cierre y cruzó de año no se
    // encuentra entre las del rango, el sync intenta crearlo de nuevo y choca contra el
    // índice único de `hubspotDealId` — la corrida entera se cae. No es hipotético: ya se
    // midió que a cuatro tratos de 2026 les movieron el cierre mientras estaban abiertos.
    const yaExistentes = await prisma.ventaGanada.findMany({
      where: { hubspotDealId: { in: crudos.map((d) => d.id) } },
      select: {
        id: true,
        hubspotDealId: true,
        nombre: true,
        monto: true,
        fechaCierre: true,
        estado: true,
        clientId: true,
        hubspotOwnerId: true,
        vendedorId: true,
        tipoDeNegocio: true,
        compartidaConHubspotOwnerId: true,
        compartidaConId: true,
        compartidaDespuesDeLaFirma: true,
      },
    });
    const parcial = conocidas.length > 0 && crudos.length < conocidas.length * 0.5;
    if (parcial) {
      res.errores.push(
        `La búsqueda trajo ${crudos.length} tratos contra ${conocidas.length} conocidos (menos del 50%): no se reclasifica nada.`,
      );
    }

    // ── 4b. Con quién se compartió, al firmar ─────────────────────────────────
    // Solo los tratos que tienen la marca hoy o la tenían guardada: la historia de la propiedad dice qué valor tenía al
    // entrar a ganado. Si no se puede leer, esos campos no se tocan (undefined) y se dice.
    const compartidaDe = new Map<string, CompartidaAlFirmar>();
    let compartidasLeidas = true;
    {
      const guardadas = new Set(yaExistentes.filter((v) => v.compartidaConHubspotOwnerId).map((v) => v.hubspotDealId));
      const conMarca = crudos.filter((d) => (d.p[PROPIEDAD_COMPARTIDA] ?? "").trim() || guardadas.has(d.id));
      for (let i = 0; i < conMarca.length; i += 50) {
        const lote = conMarca.slice(i, i + 50);
        const r = await hs.apiRequest({
          method: "POST",
          path: "/crm/v3/objects/deals/batch/read",
          body: { properties: [PROPIEDAD_COMPARTIDA], propertiesWithHistory: [PROPIEDAD_COMPARTIDA], inputs: lote.map((d) => ({ id: d.id })) },
        });
        if (!r.ok) {
          res.errores.push(`historia de «venta compartida con» lote ${i / 50 + 1}: HTTP ${r.status} — esas ventas quedan como estaban`);
          compartidasLeidas = false;
          continue;
        }
        const data = (await r.json()) as {
          results?: Array<{ id: string; properties: Record<string, string | null>; propertiesWithHistory?: Record<string, ValorEnLaHistoria[]> }>;
        };
        const ganadaEnDe = new Map(lote.map((d) => [d.id, fechaOrNull(d.p.hs_date_entered_closedwon)]));
        for (const x of data.results ?? []) {
          compartidaDe.set(x.id, compartidaAlFirmar(x.properties[PROPIEDAD_COMPARTIDA], x.propertiesWithHistory?.[PROPIEDAD_COMPARTIDA] ?? [], ganadaEnDe.get(x.id) ?? null));
        }
      }
    }

    // ── 5. Upsert + bitácora ──────────────────────────────────────────────────
    const previas = new Map(yaExistentes.map((v) => [v.hubspotDealId, v]));
    /* ⚠ Las que no cambiaron se estampan JUNTAS al final, no de a una (2026-09-29). Casi todas las ventas de una
       corrida son «sin cambio», y escribirlas de a una eran ~90 idas y vueltas a la base para estampar una fecha: lo
       mismo que se midió en la copia de Odoo (347 escrituras, 63 s). Importa desde que la corrida también la pide
       una persona con «Actualizar» en el punto de equilibrio, mirando la pantalla. */
    const sinCambio: string[] = [];
    for (const d of crudos) {
      const nombre = (d.p.dealname ?? "").trim() || `(trato ${d.id})`;
      const fecha = fechaOrNull(d.p.closedate);
      const monto = numOrNull(d.p.amount);
      // Sin FECHA no se puede espejar: sin ella la venta no cae en ningún año y el
      // reporte no sabría dónde ponerla. Sin MONTO sí se espeja, con el monto en null:
      // la venta existe, lo que falta es el número, y decirlo es mejor que esconderla.
      if (!fecha) {
        res.errores.push(`${nombre}: sin fecha de cierre legible — no se espeja.`);
        continue;
      }
      if (monto === null) res.sinMonto++;
      const resuelto = resolverCliente(d.id, nombre);
      /* De una empresa con unidades (2026-11-26): a la unidad que nombra el trato, o se queda en la empresa. Una venta que
         YA es de una ficha de esa empresa no se mueve sola: Cobranza, lo vendido y las comisiones la leen ahí (revisión
         del 26 nov: «Cemaco Internacional - CRM» pasaba de Costa Rica, que cobra, a la empresa, que no). */
      const yaEra = previas.get(d.id)?.clientId ?? null;
      const cli = resuelto.id ? { ...resuelto, id: reparto.destinoSinMoverLoRepartido(resuelto.id, yaEra, { titulo: nombre, correos: [] }) } : resuelto;
      // Sin marca hoy ni guardada, no se compartió. Con marca y la historia sin leer, no se toca (undefined).
      const tieneMarca = !!(d.p[PROPIEDAD_COMPARTIDA] ?? "").trim() || !!previas.get(d.id)?.compartidaConHubspotOwnerId;
      const compartida: CompartidaAlFirmar | undefined = compartidaDe.get(d.id) ?? (tieneMarca && !compartidasLeidas ? undefined : { ownerId: null, despuesDeLaFirma: false });
      const datos = {
        nombre,
        fechaCierre: soloDia(fecha),
        ganadaEn: fechaOrNull(d.p.hs_date_entered_closedwon),
        monto: monto === null ? null : new Prisma.Decimal(monto),
        moneda: (d.p.deal_currency_code ?? "USD").trim() || "USD",
        montoConvertidoHubspot:
          numOrNull(d.p.amount_in_home_currency) !== null
            ? new Prisma.Decimal(numOrNull(d.p.amount_in_home_currency)!)
            : null,
        pipelineId: d.p.pipeline ?? "",
        pipelineLabel: labelDePipeline(d.p.pipeline ?? ""),
        etapaId: d.p.dealstage ?? "",
        estado: "GANADA" as const,
        clientId: cli.id,
        clienteVia: cli.via,
        hubspotCompanyId: cli.comp,
        hubspotOwnerId: (d.p.hubspot_owner_id ?? "").trim() || null,
        // Sin la tabla de dueños no se toca el vendedor que ya tenía (undefined = no se escribe).
        vendedorId: duenosLeidos ? vendedorDe((d.p.hubspot_owner_id ?? "").trim() || null) : undefined,
        tipoDeNegocio: tipoDeNegocioDe(d.p[PROPIEDAD_TIPO_DE_NEGOCIO]),
        compartidaConHubspotOwnerId: compartida ? compartida.ownerId : undefined,
        compartidaConId: compartida && duenosLeidos ? vendedorDe(compartida.ownerId) : undefined,
        compartidaDespuesDeLaFirma: compartida ? compartida.despuesDeLaFirma : undefined,
        sospechaPrueba: huelaAPrueba(nombre),
        sincronizadoEn: now,
      };

      const previa = previas.get(d.id);
      if (!previa) {
        // ⚠ En seco no hay fila que meter en `previas`, así que sin este set un trato
        // repetido en la paginación se contaba dos veces como alta. El dry-run es
        // justamente lo que alguien lee para decidir si aplicar: no puede exagerar.
        if (dadasDeAlta.has(d.id)) continue;
        dadasDeAlta.add(d.id);
        res.altas++;
        if (!opciones.dryRun) {
          const creada = await prisma.ventaGanada.create({ data: { hubspotDealId: d.id, ...datos } });
          // Entra al mapa apenas se crea: la búsqueda paginada de HubSpot puede devolver
          // el mismo trato dos veces si algo cambia entre páginas, y sin esto el segundo
          // pasaje intentaría crearlo de nuevo contra el índice único.
          previas.set(d.id, {
            id: creada.id,
            hubspotDealId: d.id,
            nombre,
            monto: datos.monto,
            fechaCierre: datos.fechaCierre,
            estado: "GANADA",
            clientId: cli.id,
            hubspotOwnerId: datos.hubspotOwnerId,
            vendedorId: datos.vendedorId ?? null,
            tipoDeNegocio: datos.tipoDeNegocio,
            compartidaConHubspotOwnerId: datos.compartidaConHubspotOwnerId ?? null,
            compartidaConId: datos.compartidaConId ?? null,
            compartidaDespuesDeLaFirma: datos.compartidaDespuesDeLaFirma ?? false,
          });
          await prisma.ventaGanadaCambio.create({
            data: { ventaId: creada.id, hubspotDealId: d.id, nombre, tipo: "ALTA", nuevo: String(monto ?? "(sin monto)") },
          });
        }
        continue;
      }

      // Qué se movió desde la última corrida. Es lo que hace que el vendido del año
      // deje de cambiar en silencio.
      const deltas: Array<{ tipo: "MONTO" | "FECHA_CIERRE" | "ESTADO" | "CLIENTE"; anterior: string; nuevo: string }> = [];
      const montoPrev = previa.monto === null ? null : Number(previa.monto);
      if (montoPrev !== monto) {
        deltas.push({ tipo: "MONTO", anterior: String(montoPrev ?? "(sin monto)"), nuevo: String(monto ?? "(sin monto)") });
      }
      const fechaPrev = previa.fechaCierre.toISOString().slice(0, 10);
      const fechaNueva = datos.fechaCierre.toISOString().slice(0, 10);
      if (fechaPrev !== fechaNueva) {
        deltas.push({ tipo: "FECHA_CIERRE", anterior: fechaPrev, nuevo: fechaNueva });
      }
      if (previa.estado !== "GANADA") {
        deltas.push({ tipo: "ESTADO", anterior: previa.estado, nuevo: "GANADA" });
      }
      if ((previa.clientId ?? "") !== (cli.id ?? "")) {
        deltas.push({ tipo: "CLIENTE", anterior: previa.clientId ?? "(ninguno)", nuevo: cli.id ?? "(ninguno)" });
      }

      // El vendedor no va a la bitácora (es de quién es la venta, no cuánto vale), pero sí se
      // actualiza: la primera corrida después de sumarlo lo completa en todas las del año.
      const cambiaVendedor =
        (previa.hubspotOwnerId ?? null) !== datos.hubspotOwnerId ||
        (duenosLeidos && (previa.vendedorId ?? null) !== datos.vendedorId) ||
        // Lo mismo con qué es el negocio y con quién se compartió (2026-10-21): no va a la bitácora.
        (previa.tipoDeNegocio ?? null) !== datos.tipoDeNegocio ||
        (datos.compartidaConHubspotOwnerId !== undefined && (previa.compartidaConHubspotOwnerId ?? null) !== datos.compartidaConHubspotOwnerId) ||
        (datos.compartidaConId !== undefined && (previa.compartidaConId ?? null) !== datos.compartidaConId) ||
        (datos.compartidaDespuesDeLaFirma !== undefined && previa.compartidaDespuesDeLaFirma !== datos.compartidaDespuesDeLaFirma);
      if (deltas.length === 0 && cambiaVendedor) {
        res.actualizadas++;
        if (!opciones.dryRun) await prisma.ventaGanada.update({ where: { id: previa.id }, data: datos });
        continue;
      }
      if (deltas.length === 0) {
        res.sinCambio++;
        if (!opciones.dryRun) sinCambio.push(previa.id);
        continue;
      }
      res.actualizadas++;
      res.cambios += deltas.length;
      if (!opciones.dryRun) {
        await prisma.ventaGanada.update({ where: { id: previa.id }, data: datos });
        for (const x of deltas) {
          await prisma.ventaGanadaCambio.create({
            data: { ventaId: previa.id, hubspotDealId: d.id, nombre, tipo: x.tipo, anterior: x.anterior, nuevo: x.nuevo },
          });
        }
      }
    }

    if (sinCambio.length > 0) {
      await prisma.ventaGanada.updateMany({ where: { id: { in: sinCambio } }, data: { sincronizadoEn: now } });
    }

    // ── 5b. Las líneas de cada venta (tanda 3.3 del plan «Finanzas para 2027») ──
    // Las usan «Recurrente vendido sin facturar» y la propuesta del tipo de cada servicio en Finanzas › Pendientes. Un
    // error al copiarlas no frena la sincronización de las ventas: queda anotado. Además de los tratos de esta corrida
    // (el año en curso), las ventas ganadas de los últimos dos años: es lo que mira la lista, y en enero las del año
    // anterior siguen al día. Unos pocos lotes de 100 por corrida; solo lee de HubSpot.
    if (!opciones.dryRun) {
      const ventasDeLosTratos = new Map<string, string>();
      for (const d of crudos) {
        const v = previas.get(d.id);
        if (v) ventasDeLosTratos.set(d.id, v.id);
      }
      try {
        const hace2 = new Date(Date.UTC(now.getUTCFullYear() - 2, now.getUTCMonth(), 1));
        const anteriores = await prisma.ventaGanada.findMany({
          where: { estado: "GANADA", fechaCierre: { gte: hace2 }, hubspotDealId: { notIn: [...ventasDeLosTratos.keys()] } },
          select: { id: true, hubspotDealId: true },
        });
        for (const v of anteriores) ventasDeLosTratos.set(v.hubspotDealId, v.id);
      } catch (e) {
        res.errores.push(`líneas de venta, ventas anteriores: ${e instanceof Error ? e.message : String(e)}`);
      }
      try {
        const l = await copiarLineasDeVentas(hs, ventasDeLosTratos, now);
        res.lineas = { copiadas: l.copiadas, borradas: l.borradas };
        res.errores.push(...l.errores);
      } catch (e) {
        res.errores.push(`líneas de venta: ${e instanceof Error ? e.message : String(e)}`);
      }
    }

    // ── 6. Los que ya no volvieron ────────────────────────────────────────────
    // Segunda pasada: preguntar por los que conocíamos y no vinieron. Un trato puede
    // haberse reabierto, perdido, o desaparecido — y en los tres casos la fila se
    // MARCA, nunca se borra.
    let huboFalloAlReclasificar = false;
    if (!parcial) {
      const vistos = new Set(crudos.map((d) => d.id));
      const ausentes = conocidas.filter((v) => !vistos.has(v.hubspotDealId) && v.estado === "GANADA");
      for (let i = 0; i < ausentes.length; i += 100) {
        const lote = ausentes.slice(i, i + 100);
        const r = await hs.apiRequest({
          method: "POST",
          path: "/crm/v3/objects/deals/batch/read",
          body: { properties: ["dealstage", "dealname", "hs_is_closed_won", "hs_is_closed"], inputs: lote.map((v) => ({ id: v.hubspotDealId })) },
        });
        // ⚠ Un lote que falla NO significa "esos tratos ya no existen". Antes el catch
        // era `{ results: [] }`, así que un 429 o un 502 marcaba las 100 ventas del lote
        // como DESAPARECIDA —borrándolas del vendido del año— sin registrar un error.
        // Ahora el lote se saltea, se anota y la corrida queda parcial.
        if (!r.ok) {
          res.errores.push(`reclasificación lote ${i / 100 + 1}: HTTP ${r.status} — ${lote.length} venta(s) sin revisar`);
          huboFalloAlReclasificar = true;
          continue;
        }
        const data = (await r.json()) as {
          results?: Array<{ id: string; properties: Record<string, string | null> }>;
        };
        const vivos = new Map((data.results ?? []).map((x) => [x.id, x.properties]));
        for (const v of lote) {
          const p = vivos.get(v.hubspotDealId);
          // ⚠ "No vino en la búsqueda" NO es "cambió de estado". El trato puede seguir
          // ganado y haberse caído del rango por su fecha, o por la consistencia eventual
          // del índice de búsqueda de HubSpot. Preguntarle a HubSpot en qué etapa está y
          // creerle a ESO es la única lectura honesta: si sigue en una etapa ganada, la
          // fila se queda como está. Marcarla REABIERTA decía lo contrario de la verdad.
          if (sigueGanado(p)) continue;
          const nuevoEstado = estadoAlDejarDeVolver(p);
          res.reclasificadas++;
          if (!opciones.dryRun) {
            await prisma.ventaGanada.update({ where: { id: v.id }, data: { estado: nuevoEstado, sincronizadoEn: now } });
            await prisma.ventaGanadaCambio.create({
              data: {
                ventaId: v.id,
                hubspotDealId: v.hubspotDealId,
                nombre: v.nombre,
                tipo: "ESTADO",
                anterior: "GANADA",
                nuevo: nuevoEstado,
              },
            });
          }
        }
      }
    }

    return { ...res, parcial: parcial || huboFalloAlReclasificar || undefined };
  } finally {
    if (!opciones.dryRun) await soltarLock();
  }
}
