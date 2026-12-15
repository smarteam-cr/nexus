/**
 * lib/cobranza/pagos-de-facturas-copia.ts — la copia de los pagos de las facturas (`PagoDeFactura`, 2026-12-13, plan
 * «Finanzas sin diferencias», paso 2).
 *
 * La corren las copias horarias, al final de cada corrida buena y con su misma sesión: la de Odoo
 * (`copiarPagosDeOdoo`, desde lib/cobranza/odoo/sync.ts) y la de Mercury (`copiarPagosDeMercury`, desde
 * lib/cobranza/mercury/sync.ts). La primera carga (de octubre de 2025 a hoy) la hace la primera copia después del
 * deploy, sola: todas las facturas empiezan sin `pagosLeidosEn`.
 *
 * ── POR QUÉ NO VUELVE LENTA LA COPIA HORARIA ──────────────────────────────────────
 * Odoo: se leen solo las facturas sin marca de lectura (las nuevas, y las que cambiaron: la copia de las facturas les
 * borra la marca en la misma escritura del cambio) y, una vez por día, las demás (`facturasPorLeer`). Medido el 2026-12-13 contra Odoo, en solo lectura: la primera carga son 336 facturas en 6
 * llamadas y 3,7 s; una copia sin cambios, ninguna llamada. Mercury: no le pide nada a Mercury, lee lo que su copia ya
 * dejó en la base.
 *
 * ── CUÁNDO SE DESHACE UN PAGO (nunca se borra) ─────────────────────────────────────
 * - Odoo: su factura se leyó entera (`vistas`) y el pago ya no vino: el contador desconcilió.
 * - Mercury: su factura dejó de estar pagada. Una que sigue pagada y esta vez no trae día (su depósito se lo llevó otra
 *   factura igual) conserva su pago: se deshace lo que dejó de estar pagado, no lo que no supimos fechar.
 * - Las dos: su factura salió del espejo (borrada o vuelta a borrador). Si vuelve, la copia lo rehace.
 * ⛔ EL FRENO: si de golpe se deshacen muchos sin reemplazo (`esBorradoMasivo` contra todos los vigentes de la fuente),
 *   esos no se deshacen: quedan vigentes (un pago de más, no un año sin cobrado), su factura queda sin marca para que se
 *   relea cada hora, la corrida no cuenta como buena y el error nombra las facturas. Lo demás se copia igual: el freno no
 *   traba la copia entera. Una lectura mala de Odoo no pasa de ahí; un desconciliado de verdad espera a una persona.
 *
 * ⚠ NUNCA lanza: un fallo de los pagos no puede tumbar la copia de las facturas, que alimenta el cobro de lo pagado. El
 * resultado (bueno o malo) queda en `CronJobState` «odoo-pagos-copia» y «mercury-pagos-copia», y lo vigila INV66.
 * ⛔ Solo lectura hacia Odoo y Mercury. ⛔ No toca ningún `Cobro`: hasta el paso 5 nadie lee esta tabla para mostrar nada.
 *
 * Sin `server-only`, por lo mismo que sync.ts: la corre el scheduler y se tiene que poder correr desde un script.
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { crDateParts } from "@/lib/jobs/time";
import { esEntradaDeCliente } from "@/lib/cobranza/mercury/espejo";
import { pagosDeMercury } from "@/lib/cobranza/mercury/pagos";
import { esBorradoMasivo } from "@/lib/cobranza/odoo/espejo";
import { facturasPorLeer, leerConciliacionesDeOdoo, pagosDeLasConciliaciones } from "@/lib/cobranza/odoo/pagos";
import type { OdooTransport } from "@/lib/cobranza/odoo/transporte";
import {
  aceptaElOrigenAproximado,
  CLAVE_PAGOS_DE_MERCURY,
  CLAVE_PAGOS_DE_ODOO,
  cambiosDePagos,
  sinAproximadoSobreUnDiaMejor,
  deshechosSinReemplazo,
  PAGOS_DESDE,
  type CambiosDePagos,
  type FuenteDePago,
  type PagoGuardado,
  type PagoLeido,
} from "@/lib/cobranza/pagos-de-facturas";

/** Las filas de `CronJobState` con el resultado de la última copia de los pagos (viven en el módulo puro, sin imports). */
export { CLAVE_PAGOS_DE_MERCURY, CLAVE_PAGOS_DE_ODOO };

/** Las facturas de Odoo que se pagan: las de venta y los recibos. Una nota de crédito no se paga, se aplica. */
const TIPOS_QUE_SE_PAGAN = ["out_invoice", "out_receipt"];

export interface ResultadoDePagos {
  ok: boolean;
  /** ISO de esta corrida. */
  at: string;
  /** ISO de la última corrida que terminó bien (sobrevive a los fallos). */
  ultimaBuena: string | null;
  /** Facturas cuyos pagos se leyeron en esta corrida. */
  facturasLeidas: number;
  /** Llamadas a Odoo (0 en Mercury: lee de la base). */
  pedidos: number;
  /** Pagos que dio la fuente, desde `PAGOS_DESDE`. */
  pagosLeidos: number;
  nuevos: number;
  actualizados: number;
  deshechos: number;
  duracionMs: number;
  error: string | null;
}

const dia = (iso: string) => new Date(`${iso}T00:00:00Z`);
const iso = (d: Date) => d.toISOString().slice(0, 10);
const diaCR = (d: Date) => crDateParts(d).dateKey;

function resultadoVacio(ahora: Date, previo: unknown): ResultadoDePagos {
  const r = previo as Partial<ResultadoDePagos> | null;
  return {
    ok: false,
    at: ahora.toISOString(),
    ultimaBuena: r?.ultimaBuena ?? (r?.ok ? (r.at ?? null) : null),
    facturasLeidas: 0,
    pedidos: 0,
    pagosLeidos: 0,
    nuevos: 0,
    actualizados: 0,
    deshechos: 0,
    duracionMs: 0,
    error: null,
  };
}

async function leerPrevio(clave: string): Promise<unknown> {
  const fila = await prisma.cronJobState.findUnique({ where: { id: clave }, select: { lastResult: true } }).catch(() => null);
  return fila?.lastResult ?? null;
}

async function guardar(clave: string, res: ResultadoDePagos, t0: number): Promise<ResultadoDePagos> {
  res.duracionMs = Date.now() - t0;
  const lastResult = res as unknown as Prisma.InputJsonValue;
  await prisma.cronJobState
    .upsert({ where: { id: clave }, create: { id: clave, lastResult }, update: { lastResult } })
    .catch((e) => console.error(`[pagos] no se pudo guardar el resultado de ${clave}:`, e instanceof Error ? e.message : e));
  return res;
}

function guardados(
  filas: Array<{
    id: string; idExterno: string; facturaOdooId: string | null; facturaMercuryId: string | null; pagoExterno: string | null;
    fecha: Date; monto: Prisma.Decimal; moneda: string; tipo: string; origen: string; diario: string | null; estadoEspejo: string;
    mantenerVigente: boolean;
  }>,
): PagoGuardado[] {
  return filas.map((f) => ({
    id: f.id,
    idExterno: f.idExterno,
    facturaId: (f.facturaOdooId ?? f.facturaMercuryId)!,
    pagoExterno: f.pagoExterno,
    fecha: iso(f.fecha),
    monto: Number(f.monto),
    moneda: f.moneda,
    tipo: f.tipo as PagoLeido["tipo"],
    origen: f.origen as PagoLeido["origen"],
    diario: f.diario,
    estadoEspejo: f.estadoEspejo,
    mantenerVigente: f.mantenerVigente,
  }));
}

const SELECT_GUARDADO = {
  id: true, idExterno: true, facturaOdooId: true, facturaMercuryId: true, pagoExterno: true, fecha: true, monto: true,
  moneda: true, tipo: true, origen: true, diario: true, estadoEspejo: true, mantenerVigente: true,
} as const;

/** Lo que retuvo el freno: los pagos que no se deshicieron, sus facturas y contra cuántos vigentes se midió. */
interface Retenidos {
  pagos: string[];
  facturas: Set<string>;
  vigentes: number;
}

/**
 * Escribe los cambios. ⛔ El freno se mira ANTES de escribir: si de golpe se deshacen muchos pagos sin que su factura
 * traiga otro (una lectura que vino vacía, no un contador que desconcilió y volvió a conciliar), esos no se deshacen y
 * se devuelven. Se mide contra todos los pagos vigentes de la fuente, no contra los de las facturas de esta hora.
 */
async function escribir(
  fuente: FuenteDePago,
  c: CambiosDePagos,
  previos: readonly PagoGuardado[],
  leidos: readonly PagoLeido[],
  ahora: Date,
  res: ResultadoDePagos,
): Promise<Retenidos> {
  const retenidos: Retenidos = { pagos: [], facturas: new Set(), vigentes: 0 };
  const sinReemplazo = deshechosSinReemplazo(c, previos, leidos);
  if (sinReemplazo.length) {
    retenidos.vigentes = await prisma.pagoDeFactura.count({ where: { fuente, estadoEspejo: "VIGENTE" } });
    if (esBorradoMasivo(sinReemplazo.length, retenidos.vigentes)) {
      const facturaDe = new Map(previos.map((p) => [p.id, p.facturaId]));
      retenidos.pagos = sinReemplazo;
      retenidos.facturas = new Set(sinReemplazo.map((id) => facturaDe.get(id)!));
    }
  }
  const factura = (id: string) => (fuente === "ODOO" ? { facturaOdooId: id } : { facturaMercuryId: id });
  const datos = (p: PagoLeido) => ({
    ...factura(p.facturaId),
    pagoExterno: p.pagoExterno,
    fecha: dia(p.fecha),
    monto: p.monto,
    moneda: p.moneda,
    tipo: p.tipo,
    origen: p.origen,
    diario: p.diario,
    estadoEspejo: "VIGENTE",
    deshechoEn: null,
    // La fuente lo da: ni retenido ni hace falta mantenerlo (2026-12-13, «Pagos retenidos»).
    retenidoEn: null,
    mantenerVigente: false,
    sincronizadoEn: ahora,
  });
  if (c.crear.length) {
    res.nuevos = (
      await prisma.pagoDeFactura.createMany({ data: c.crear.map((p) => ({ fuente, idExterno: p.idExterno, ...datos(p) })), skipDuplicates: true })
    ).count;
  }
  for (const a of c.actualizar) {
    await prisma.pagoDeFactura.update({ where: { id: a.id }, data: datos(a.pago) });
    res.actualizados++;
  }
  const deshacer = c.deshacer.filter((id) => !retenidos.pagos.includes(id));
  if (deshacer.length) {
    res.deshechos = (
      await prisma.pagoDeFactura.updateMany({
        // Si dirección dijo «dejarlos vigentes» entre la lectura y esta escritura, el que no tiene reemplazo se respeta.
        where: { id: { in: deshacer }, estadoEspejo: "VIGENTE", NOT: { id: { in: sinReemplazo }, mantenerVigente: true } },
        data: { estadoEspejo: "DESHECHO", deshechoEn: ahora, retenidoEn: null, mantenerVigente: false, sincronizadoEn: ahora },
      })
    ).count;
  }
  /* «Pagos retenidos» (2026-12-13, plan, paso 7): lo que el freno retuvo queda marcado para que una persona decida en
     Finanzas › Pendientes (la primera vez que se retuvo: la marca no se corre cada hora). Lo que la fuente vuelve a dar
     ya no está retenido ni hace falta mantenerlo: los que cambiaron se limpian al reescribirse (`datos`), y estos son
     los que vinieron iguales. */
  if (retenidos.pagos.length) {
    // Solo lo que sigue retenible: lo que alguien decidió mientras la copia corría no vuelve a la lista.
    await prisma.pagoDeFactura.updateMany({
      where: { id: { in: retenidos.pagos }, retenidoEn: null, estadoEspejo: "VIGENTE", mantenerVigente: false },
      data: { retenidoEn: ahora },
    });
  }
  const vistos = new Set(leidos.map((l) => l.idExterno));
  const yaNoRetenidos = previos.filter((p) => vistos.has(p.idExterno)).map((p) => p.id);
  if (yaNoRetenidos.length) {
    await prisma.pagoDeFactura.updateMany({
      where: { id: { in: yaNoRetenidos }, OR: [{ retenidoEn: { not: null } }, { mantenerVigente: true }] },
      data: { retenidoEn: null, mantenerVigente: false },
    });
  }
  return retenidos;
}

/** El error de una corrida con pagos retenidos: cuántos, contra cuántos y de qué facturas (sus números). */
function errorDelFreno(r: Retenidos, numeroDe: ReadonlyMap<string, string>): string {
  const numeros = [...r.facturas].map((id) => numeroDe.get(id) ?? id).sort();
  const lista = numeros.slice(0, 10).join(", ") + (numeros.length > 10 ? ` y ${numeros.length - 10} más` : "");
  return (
    `Freno: ${r.pagos.length} pagos dejaron de venir de golpe (de ${r.vigentes} vigentes) y no se deshicieron, por si es ` +
    `una lectura mala. Facturas: ${lista}. Lo demás se copió.`
  );
}

/**
 * Deshace los pagos vigentes de las facturas que salieron del espejo (borradas o vueltas a borrador). Sin freno propio:
 * la copia de las facturas ya frena un borrado en masa antes de marcarlas, y con ese freno puesto esta copia ni corre.
 */
async function deshacerLosDeFacturasFuera(fuente: FuenteDePago, ahora: Date): Promise<number> {
  const where: Prisma.PagoDeFacturaWhereInput =
    fuente === "ODOO"
      ? { fuente, estadoEspejo: "VIGENTE", facturaOdoo: { estadoEspejo: { not: "VIGENTE" } } }
      : { fuente, estadoEspejo: "VIGENTE", facturaMercury: { estadoEspejo: { not: "VIGENTE" } } };
  return (
    await prisma.pagoDeFactura.updateMany({
      where,
      data: { estadoEspejo: "DESHECHO", deshechoEn: ahora, retenidoEn: null, mantenerVigente: false, sincronizadoEn: ahora },
    })
  ).count;
}

/** Los pagos de las facturas de Odoo. Nunca lanza. */
export async function copiarPagosDeOdoo(t: OdooTransport, ahora: Date): Promise<ResultadoDePagos> {
  const t0 = Date.now();
  const res = resultadoVacio(ahora, await leerPrevio(CLAVE_PAGOS_DE_ODOO));
  try {
    const facturas = await prisma.facturaOdoo.findMany({
      where: {
        estadoEspejo: "VIGENTE",
        moveType: { in: TIPOS_QUE_SE_PAGAN },
        /* Las que tienen algo pagado, y las que lo tenían: una factura que Odoo desconcilió entera vuelve a «no pagada»
           y sus pagos se tienen que deshacer. */
        OR: [{ paymentState: { not: "not_paid" } }, { pagos: { some: { estadoEspejo: "VIGENTE" } } }],
      },
      select: { id: true, odooMoveId: true, numero: true, moneda: true, pagosLeidosEn: true },
    });
    const porLeer = facturasPorLeer(facturas, ahora);
    let retenidos: Retenidos | null = null;
    res.facturasLeidas = porLeer.length;
    if (porLeer.length) {
      const lectura = await leerConciliacionesDeOdoo(t, porLeer.map((f) => f.odooMoveId));
      res.pedidos = lectura.pedidos;
      const deOdoo = new Map(porLeer.map((f) => [f.odooMoveId, f]));
      const leidos = pagosDeLasConciliaciones(lectura.conciliaciones, deOdoo, PAGOS_DESDE);
      res.pagosLeidos = leidos.length;
      const previos = guardados(
        await prisma.pagoDeFactura.findMany({
          where: { fuente: "ODOO", facturaOdooId: { in: porLeer.map((f) => f.id) } },
          select: SELECT_GUARDADO,
        }),
      );
      /* Solo de las facturas que Odoo devolvió enteras se concluye que un pago que no está se deshizo. */
      const leidas = new Set(porLeer.filter((f) => lectura.vistas.has(f.odooMoveId)).map((f) => f.id));
      retenidos = await escribir("ODOO", cambiosDePagos(previos, leidos, leidas), previos, leidos, ahora, res);
      const frenadas = retenidos.facturas;
      /* Al final: si algo falló antes, quedan sin marca y la copia siguiente las vuelve a leer. Las que el freno retuvo
         quedan sin marca a propósito: se releen cada hora hasta que el freno las suelte. */
      await prisma.facturaOdoo.updateMany({
        where: { id: { in: porLeer.filter((f) => !frenadas.has(f.id)).map((f) => f.id) } },
        data: { pagosLeidosEn: ahora },
      });
      if (frenadas.size) await prisma.facturaOdoo.updateMany({ where: { id: { in: [...frenadas] } }, data: { pagosLeidosEn: null } });
    }
    res.deshechos += await deshacerLosDeFacturasFuera("ODOO", ahora);
    if (retenidos?.pagos.length) {
      res.error = errorDelFreno(retenidos, new Map(facturas.map((f) => [f.id, f.numero])));
      console.error("[odoo/pagos]", res.error);
    } else {
      res.ok = true;
      res.ultimaBuena = res.at;
    }
  } catch (e) {
    res.error = e instanceof Error ? `${e.name}: ${e.message}` : String(e);
    console.error("[odoo/pagos] la copia de los pagos falló:", res.error);
  }
  return guardar(CLAVE_PAGOS_DE_ODOO, res, t0);
}

/**
 * ¿La base acepta el origen «VENCIMIENTO» (el día aproximado, 15 dic)? Lo dice el CHECK "PagoDeFactura_origen" de
 * scripts/sql/2026-12-15-pago-con-dia-aproximado.sql. Sin él, guardar ese pago rompería la copia entera: esas facturas
 * siguen como antes, pagadas sin el día del pago. Se pregunta en cada copia (una consulta al catálogo por hora): con la
 * respuesta guardada, volver atrás el SQL con el servidor encendido rompería la copia hasta reiniciar.
 */
async function aceptaElDiaAproximado(): Promise<boolean> {
  const filas = await prisma.$queryRaw<{ def: string }[]>`
    SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint
    WHERE conname = 'PagoDeFactura_origen' AND conrelid = '"PagoDeFactura"'::regclass`.catch((e: unknown) => {
    console.warn("[mercury/pagos] no se pudo leer si la base acepta el día aproximado; esta copia va sin él:", e instanceof Error ? e.message : e);
    return null;
  });
  return aceptaElOrigenAproximado(filas ? filas.map((f) => f.def) : null);
}

/**
 * Los pagos de las facturas de Mercury: el día del depósito que ya se busca para cobrar (lib/cobranza/mercury/pagos.ts).
 * Se recalcula entero en cada copia, sin pedirle nada a Mercury: un depósito nuevo puede cambiar a qué factura se ata
 * otro. Nunca lanza.
 */
export async function copiarPagosDeMercury(ahora: Date): Promise<ResultadoDePagos> {
  const t0 = Date.now();
  const res = resultadoVacio(ahora, await leerPrevio(CLAVE_PAGOS_DE_MERCURY));
  try {
    const [facturasDb, movimientosDb, previosDb] = await Promise.all([
      prisma.facturaMercury.findMany({
        where: { estadoEspejo: "VIGENTE" },
        select: {
          id: true, mercuryInvoiceId: true, numero: true, invoiceDate: true, dueDate: true, monto: true, moneda: true, estado: true,
          mercuryCustomerId: true, clienteNombre: true, actualizadaEnMercury: true, pagadaVistaEn: true, pagadaNoVistaEn: true,
          createdAt: true,
        },
        /* Con desempate: dos facturas del mismo día se cruzan siempre en el mismo orden, y el pago no cambia de una hora a
           otra. */
        orderBy: [{ invoiceDate: "asc" }, { id: "asc" }],
      }),
      prisma.movimientoMercury.findMany({
        where: { estadoEspejo: "VIGENTE", monto: { gt: 0 } },
        select: {
          id: true, mercuryTransactionId: true, monto: true, estado: true, tipo: true, contraparteNombre: true, conTarjeta: true,
          posteadoEn: true, creadoEnMercury: true,
        },
        orderBy: [{ creadoEnMercury: "asc" }, { id: "asc" }],
      }),
      prisma.pagoDeFactura.findMany({ where: { fuente: "MERCURY" }, select: SELECT_GUARDADO }),
    ]);
    /* Las mismas facturas y entradas que arma el libro para cobrar (lib/cobranza/libro/aplicar.ts › `cargarEntrada`). */
    const facturas = facturasDb.map((f) => ({
      id: f.id, mercuryInvoiceId: f.mercuryInvoiceId, numero: f.numero, invoiceDate: iso(f.invoiceDate), dueDate: f.dueDate ? iso(f.dueDate) : null,
      monto: Number(f.monto), moneda: f.moneda, estado: f.estado, mercuryCustomerId: f.mercuryCustomerId, clienteNombre: f.clienteNombre,
      actualizadaEn: diaCR(f.actualizadaEnMercury),
      pagadaVistaEn: f.pagadaVistaEn ? diaCR(f.pagadaVistaEn) : null, pagadaNoVistaEn: f.pagadaNoVistaEn ? diaCR(f.pagadaNoVistaEn) : null,
      copiadaEn: diaCR(f.createdAt),
    }));
    const entradas = movimientosDb
      .filter((m) => esEntradaDeCliente({ monto: Number(m.monto), estado: m.estado, tipo: m.tipo, contraparteNombre: m.contraparteNombre, conTarjeta: m.conTarjeta }))
      .map((m) => ({
        id: m.id, mercuryTransactionId: m.mercuryTransactionId, monto: Number(m.monto), fecha: diaCR(m.posteadoEn ?? m.creadoEnMercury),
        quien: m.contraparteNombre ?? "",
      }));
    /* El día aproximado no pisa un pago que ya tiene un día mejor: si otra factura igual se lleva su depósito, la factura
       conserva el que tenía, como antes del 15 dic. */
    const leidos = sinAproximadoSobreUnDiaMejor(
      pagosDeMercury(facturas, entradas, PAGOS_DESDE, { conVencimiento: await aceptaElDiaAproximado() }),
      previosDb.map((p) => ({ facturaId: p.facturaMercuryId, origen: p.origen, vigente: p.estadoEspejo === "VIGENTE" })),
    );
    res.facturasLeidas = facturas.length;
    res.pagosLeidos = leidos.length;
    const previos = guardados(previosDb);
    /* Se deshace el pago de la que dejó de estar pagada. Una que sigue pagada y esta vez no trajo día conserva el suyo:
       el cruce puede pasarle su depósito a otra factura igual del mismo cliente, y eso no la despaga. */
    const leidas = new Set(facturas.filter((f) => f.estado !== "Paid").map((f) => f.id));
    const retenidos = await escribir("MERCURY", cambiosDePagos(previos, leidos, leidas), previos, leidos, ahora, res);
    res.deshechos += await deshacerLosDeFacturasFuera("MERCURY", ahora);
    /* Mercury se recalcula entero cada hora: lo retenido vuelve a frenar en la copia siguiente, sin marca que borrar. */
    if (retenidos.pagos.length) {
      res.error = errorDelFreno(retenidos, new Map(facturas.map((f) => [f.id, f.numero])));
      console.error("[mercury/pagos]", res.error);
    } else {
      res.ok = true;
      res.ultimaBuena = res.at;
    }
  } catch (e) {
    res.error = e instanceof Error ? `${e.name}: ${e.message}` : String(e);
    console.error("[mercury/pagos] la copia de los pagos falló:", res.error);
  }
  return guardar(CLAVE_PAGOS_DE_MERCURY, res, t0);
}
