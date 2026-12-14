/**
 * lib/finanzas/cuenta-dos-veces-server.ts — carga y escribe «Cuenta dos veces» (lib/finanzas/cuenta-dos-veces.ts; plan
 * «Finanzas para 2027», tanda 1.2, 2026-12-14). SERVER-ONLY.
 *
 * Lee las comisiones de aliado y los ingresos variables desde el año que mira la lista (`desdeQueAnioLaLista`, como
 * «Facturas por confirmar»), y las facturas de la copia para nombrar las del par y la nota de crédito.
 *
 * La escritura (`decidirDoble`), en una transacción:
 *  · vuelve a armar el par con lo que hay hoy y exige que la opción elegida sea una de las suyas (si el par cambió, 409);
 *  · borra el registro que sobra (comisión o ingreso variable, como lo borraría la persona en Cobranza) y guarda su copia
 *    entera en `RevisionDeFinanzas.borrado`;
 *  · con una comisión y un ingreso, confirma la clase de las facturas del par (`ClaseConfirmada`, append-only):
 *    «No es venta» si queda el ingreso variable, «Comisión» si queda la comisión;
 *  · con «Son distintas», solo la fila de `RevisionDeFinanzas`: el par no se vuelve a mostrar;
 *  · toma los DOS registros del par (FOR UPDATE, en orden fijo) y, ya con ellos tomados, rechaza si el par ya tiene una
 *    decisión (dos pestañas) o si el que se borra ya lo eligió otra decisión como «el que queda» (una comisión en dos pares).
 * ⛔ No escribe en Odoo, Mercury ni HubSpot.
 */
import "server-only";
import { prisma } from "@/lib/db/prisma";
import { esquemaDesactualizado, modeloDisponible } from "@/lib/db/esquema";
import { CobranzaError } from "@/lib/cobranza/mutations";
import { desdeQueAnioLaLista } from "./clase-de-factura";
import { leerDocumentosDeVenta } from "./clase-de-factura-server";
import { numerosDeLaComision, numerosDelIngreso } from "./numeros-ya-cargados";
import {
  armarCuentaDosVeces,
  claseQueConfirma,
  conservadosDe,
  opcionDelPar,
  type DecisionDeDoble,
  type DecisionTomada,
  type DobleParaRevisar,
} from "./cuenta-dos-veces";

const SIN_SQL = "Falta aplicar el SQL de «Cuenta dos veces» (2026-12-14-cuenta-dos-veces-y-pagos-a-hubspot.sql).";
const dia = (d: Date) => d.toISOString().slice(0, 10);

type ClienteDeRevisiones = Pick<typeof prisma, "revisionDeFinanzas">;

/** El id de la fila borrada, de la copia que guardó la decisión (`{ modelo, fila: { id } }`). */
function idBorrado(borrado: unknown): string | null {
  if (!borrado || typeof borrado !== "object" || !("fila" in borrado)) return null;
  const fila = (borrado as { fila: unknown }).fila;
  return fila && typeof fila === "object" && "id" in fila && typeof (fila as { id: unknown }).id === "string" ? (fila as { id: string }).id : null;
}

/** Las decisiones ya tomadas sobre pares. Sin la tabla, ninguna. */
async function leerDecisiones(db: ClienteDeRevisiones = prisma): Promise<DecisionTomada[]> {
  if (!modeloDisponible(prisma.revisionDeFinanzas)) return [];
  try {
    const filas = await db.revisionDeFinanzas.findMany({
      where: { tipo: { in: ["COMISION_E_INGRESO", "DOS_COMISIONES"] } },
      select: { clave: true, decision: true, borrado: true },
    });
    return filas.map((f) => ({ clave: f.clave, decision: f.decision, borradoId: idBorrado(f.borrado) }));
  } catch (e) {
    if (!esquemaDesactualizado(e)) throw e;
    return [];
  }
}

/** Los pares de hoy. */
export async function cargarCuentaDosVeces(hoyISO: string): Promise<DobleParaRevisar[]> {
  const desde = new Date(`${desdeQueAnioLaLista(hoyISO)}-01-01T00:00:00Z`);
  const hasta = new Date(`${Number(hoyISO.slice(0, 4)) + 2}-01-01T00:00:00Z`);
  const [comisiones, ingresos, documentos, decisiones] = await Promise.all([
    prisma.comisionPartner.findMany({
      where: { fecha: { gte: desde } },
      select: { id: true, partner: true, partnerId: true, monto: true, moneda: true, fecha: true, estado: true, facturaAliado: true, concepto: true },
    }),
    prisma.ingresoVariable.findMany({
      where: { fecha: { gte: desde } },
      select: { id: true, concepto: true, monto: true, moneda: true, fecha: true, referenciaExterna: true },
    }),
    // Las facturas del par pueden ser del año anterior al de la comisión.
    leerDocumentosDeVenta(new Date(`${desde.getUTCFullYear() - 1}-01-01T00:00:00Z`), hasta),
    leerDecisiones(),
  ]);
  return armarCuentaDosVeces({
    comisiones: comisiones.map((c) => ({
      id: c.id,
      partner: c.partner,
      partnerId: c.partnerId,
      monto: Number(c.monto),
      moneda: c.moneda,
      fechaISO: dia(c.fecha),
      estado: c.estado,
      numeros: numerosDeLaComision(c),
    })),
    ingresos: ingresos.map((v) => ({
      id: v.id,
      concepto: v.concepto,
      monto: Number(v.monto),
      moneda: v.moneda,
      fechaISO: dia(v.fecha),
      numeros: numerosDelIngreso(v),
    })),
    documentos: documentos.map((d) => ({ fuente: d.fuente, id: d.id, numero: d.numero, cliente: d.cliente, fechaISO: d.fechaISO, moneda: d.moneda, neto: d.neto })),
    sonDistintas: new Set(decisiones.filter((d) => d.decision === "SON_DISTINTAS").map((d) => d.clave)),
    conservados: conservadosDe(decisiones),
  });
}

/** El clic de una persona sobre un par. Devuelve qué se borró y qué facturas se confirmaron, para el aviso. */
export async function decidirDoble(
  p: { clave: string; decision: DecisionDeDoble; borrar: string | null },
  actor: string,
  hoyISO: string,
): Promise<{ borrado: string | null; facturas: string[] }> {
  if (!modeloDisponible(prisma.revisionDeFinanzas)) throw new CobranzaError(SIN_SQL, 503);
  const par = (await cargarCuentaDosVeces(hoyISO)).find((x) => x.clave === p.clave);
  if (!par) throw new CobranzaError("Ese par ya no está en la lista (alguien lo resolvió o lo cambió): vuelve a abrir la página.", 409);
  const opcion = opcionDelPar(par, p.decision, p.borrar);
  if (!opcion) throw new CobranzaError("Esa opción ya no corresponde a ese par: vuelve a abrir la página.", 409);
  const lado = opcion.borrar ? [par.a, par.b].find((l) => l.id === opcion.borrar)! : null;
  const clase = par.tipo === "COMISION_E_INGRESO" ? claseQueConfirma(opcion.decision) : null;
  try {
    await prisma.$transaction(async (tx) => {
      // Los DOS lados quedan tomados, en orden fijo, y los dos tienen que seguir ahí: si dos personas eligen a la vez
      // opciones opuestas (una borra la comisión, la otra el ingreso), la segunda espera y encuentra el par roto.
      for (const l of [par.a, par.b].sort((x, y) => x.id.localeCompare(y.id))) {
        const filas =
          l.modelo === "COMISION"
            ? await tx.$queryRaw<{ id: string }[]>`SELECT id FROM "ComisionPartner" WHERE id = ${l.id} FOR UPDATE`
            : await tx.$queryRaw<{ id: string }[]>`SELECT id FROM "IngresoVariable" WHERE id = ${l.id} FOR UPDATE`;
        if (!filas.length) throw new CobranzaError(`${l.nombre} ya no existe (alguien resolvió el par): vuelve a abrir la página.`, 409);
      }
      // Con los dos tomados, lo que otra decisión ya dejó escrito: dos pestañas sobre el mismo par, o el registro que se
      // borra elegido como «el que queda» en otro par.
      const tomadas = await leerDecisiones(tx);
      if (tomadas.some((d) => d.clave === par.clave)) throw new CobranzaError("Ese par ya se decidió: vuelve a abrir la página.", 409);
      if (opcion.borrar && conservadosDe(tomadas).has(opcion.borrar)) {
        throw new CobranzaError(`${lado!.nombre} ya se eligió como la que queda en otra revisión: no se borra.`, 409);
      }
      let borrado: { modelo: "COMISION" | "INGRESO"; fila: unknown } | null = null;
      if (lado?.modelo === "COMISION") {
        const fila = await tx.comisionPartner.findUniqueOrThrow({ where: { id: lado.id } });
        await tx.comisionPartner.delete({ where: { id: lado.id } });
        borrado = { modelo: "COMISION", fila };
      } else if (lado?.modelo === "INGRESO") {
        const fila = await tx.ingresoVariable.findUniqueOrThrow({ where: { id: lado.id } });
        await tx.ingresoVariable.delete({ where: { id: lado.id } });
        borrado = { modelo: "INGRESO", fila };
      }
      await tx.revisionDeFinanzas.create({
        data: {
          tipo: par.tipo,
          clave: par.clave,
          decision: opcion.decision,
          // Json: los Decimal y las fechas se guardan como texto; alcanza para volver a cargarlo a mano.
          borrado: borrado ? JSON.parse(JSON.stringify(borrado)) : undefined,
          decididoPor: actor,
        },
      });
      if (clase) {
        for (const f of par.facturas) {
          await tx.claseConfirmada.create({
            data: {
              fuente: f.fuente,
              facturaOdooId: f.fuente === "ODOO" ? f.id : null,
              facturaMercuryId: f.fuente === "MERCURY" ? f.id : null,
              clase,
              confirmadaPor: actor,
            },
          });
        }
      }
    });
  } catch (e) {
    if (esquemaDesactualizado(e)) throw new CobranzaError(SIN_SQL, 503);
    throw e;
  }
  return { borrado: lado?.nombre ?? null, facturas: clase ? par.facturas.map((f) => f.numero) : [] };
}
