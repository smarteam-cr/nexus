/**
 * lib/cobranza/pagos-de-facturas-copia.int.test.ts — la copia de los pagos de las facturas (`PagoDeFactura`), contra una
 * base REAL (con el SQL de verdad: sus CHECK y su índice único) y un Odoo falso: la primera carga, la copia que no le
 * pide nada a Odoo, el pago que Odoo deshace, el freno de los deshechos en masa, la factura que sale del espejo, el
 * fallo que no lanza, la copia horaria entera que relee la factura que cambió, el día del depósito de Mercury y, sin
 * ningún día, su vencimiento (aproximado, 15 dic).
 * Correr con la base local: `npm run test:int`.
 */
import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));

import { prisma } from "@/lib/db/prisma";
import type { OdooDominio, OdooTransport } from "@/lib/cobranza/odoo/transporte";
import { CLAVE_PAGOS_DE_ODOO, copiarPagosDeOdoo, copiarPagosDeMercury } from "./pagos-de-facturas-copia";
import { cargarPagosRetenidos, decidirPagosRetenidos, deshacerLosQueSeDejaronVigentes } from "./pagos-retenidos-server";
import { CobranzaError } from "./mutations";
import { sincronizarOdoo } from "./odoo/sync";
import { cargarDocumentosDelAnio } from "@/lib/finanzas/documentos-server";
import { cobradoConDiaAproximadoQueCuenta } from "@/lib/finanzas/fuente-del-facturado";

const AHORA = new Date("2026-12-13T15:00:00Z");
const enHoras = (h: number) => new Date(AHORA.getTime() + h * 3_600_000);

/** Un Odoo falso con las conciliaciones de cada factura; cuenta los pedidos. */
function odooFalso(porFactura: Record<number, Array<{ partial: number; monto: number; fecha: string; pago: number; tipo?: "PAGO" | "NOTA" }>>) {
  const pedidos: string[] = [];
  const enLista = (dominio: OdooDominio, campo: string) =>
    new Set(((dominio as unknown[]).find((x) => Array.isArray(x) && x[0] === campo) as [string, string, number[]] | undefined)?.[2] ?? []);
  const todas = Object.entries(porFactura).flatMap(([move, cs]) => cs.map((c) => ({ ...c, move: Number(move) })));
  const t: OdooTransport = {
    async buscarYLeer(modelo, dominio) {
      pedidos.push(modelo);
      if (modelo === "account.partial.reconcile") {
        const ids = enLista(dominio, "id");
        return todas
          .filter((c) => ids.has(c.partial))
          .map((c) => ({ id: c.partial, debit_amount_currency: c.monto, credit_amount_currency: c.monto, credit_move_id: [c.partial * 10, "x"] }));
      }
      const moves = enLista(dominio, "move_id");
      if (moves.size) {
        return [...moves]
          .filter((m) => porFactura[m])
          .map((m) => ({ id: m * 100, move_id: [m, `FAC/${m}`], matched_credit_ids: porFactura[m]!.map((c) => c.partial) }));
      }
      const ids = enLista(dominio, "id");
      return todas
        .filter((c) => ids.has(c.partial * 10))
        .map((c) => ({
          id: c.partial * 10,
          date: c.fecha,
          move_id: [c.pago, `PAGO/${c.pago}`],
          payment_id: c.tipo === "NOTA" ? false : [c.pago, "P"],
          statement_line_id: false,
          move_type: c.tipo === "NOTA" ? "out_refund" : "entry",
          journal_id: [8, "BAC Dolares (USD)"],
        }));
    },
    async contar() {
      return 0;
    },
    async agrupar() {
      return [];
    },
  };
  return { t, pedidos };
}

const odooQueFalla: OdooTransport = {
  async buscarYLeer() {
    throw new Error("Odoo no contesta");
  },
  async contar() {
    return 0;
  },
  async agrupar() {
    return [];
  },
};

async function factura(odooMoveId: number, extra: Record<string, unknown> = {}) {
  return prisma.facturaOdoo.create({
    data: {
      odooMoveId, numero: `FAC/2026/${odooMoveId}`, moveType: "out_invoice", state: "posted", paymentState: "paid",
      invoiceDate: new Date("2026-01-15T00:00:00Z"), montoNeto: 1000, montoTotal: 1000, montoResidual: 0, montoImpuesto: 0,
      montoTotalSigned: 1000, moneda: "USD", odooPartnerId: 1, odooPartnerNombre: "Cliente", sincronizadoEn: AHORA, ...extra,
    },
  });
}

/** Lo que hace la copia de las facturas cuando una cambia: le borra la marca de los pagos leídos. */
const cambio = (...odooMoveIds: number[]) =>
  prisma.facturaOdoo.updateMany({ where: { odooMoveId: { in: odooMoveIds } }, data: { pagosLeidosEn: null } });

const filas = async () =>
  (await prisma.pagoDeFactura.findMany({ orderBy: { idExterno: "asc" } })).map((p) => [
    p.idExterno, p.fecha.toISOString().slice(0, 10), Number(p.monto), p.tipo, p.pagoExterno, p.estadoEspejo,
  ]);

describe("la copia de los pagos de Odoo", () => {
  it("la primera carga guarda cada pago desde octubre de 2025, y la copia siguiente no le pide nada a Odoo", async () => {
    const a = await factura(1);
    await factura(2, { paymentState: "partial", montoResidual: 500 });
    await factura(3, { paymentState: "not_paid", montoResidual: 1000 });
    const { t, pedidos } = odooFalso({
      1: [{ partial: 11, monto: 600, fecha: "2026-01-29", pago: 70 }, { partial: 12, monto: 400, fecha: "2026-04-17", pago: 71 }],
      2: [{ partial: 21, monto: 500, fecha: "2025-09-30", pago: 72 }],
    });
    const r = await copiarPagosDeOdoo(t, AHORA);
    expect(r).toMatchObject({ ok: true, facturasLeidas: 2, pedidos: 3, pagosLeidos: 2, nuevos: 2, error: null });
    expect(await filas()).toEqual([
      ["11", "2026-01-29", 600, "PAGO", "70", "VIGENTE"],
      ["12", "2026-04-17", 400, "PAGO", "71", "VIGENTE"],
    ]);
    expect((await prisma.pagoDeFactura.findFirst({ where: { idExterno: "11" } }))!.facturaOdooId).toBe(a.id);
    // La de 2025 se leyó y no se guarda: tampoco se vuelve a leer en cada copia.
    expect((await prisma.facturaOdoo.findMany({ where: { pagosLeidosEn: null } })).map((f) => f.odooMoveId)).toEqual([3]);

    pedidos.length = 0;
    const otra = await copiarPagosDeOdoo(t, enHoras(1));
    expect(otra).toMatchObject({ ok: true, facturasLeidas: 0, pedidos: 0 });
    expect(pedidos).toEqual([]);
    const state = await prisma.cronJobState.findUnique({ where: { id: CLAVE_PAGOS_DE_ODOO } });
    expect(state?.lastResult).toMatchObject({ ok: true, pedidos: 0 });
  });

  it("relee la que cambió: un pago que Odoo deshizo queda DESHECHO (no se borra) y una nota de crédito se guarda como tal", async () => {
    await factura(1);
    await copiarPagosDeOdoo(odooFalso({ 1: [{ partial: 11, monto: 600, fecha: "2026-01-29", pago: 70 }, { partial: 12, monto: 400, fecha: "2026-04-17", pago: 71 }] }).t, AHORA);
    const { t } = odooFalso({ 1: [{ partial: 11, monto: 600, fecha: "2026-01-29", pago: 70 }, { partial: 13, monto: 400, fecha: "2026-05-02", pago: 73, tipo: "NOTA" }] });
    await cambio(1);
    const r = await copiarPagosDeOdoo(t, enHoras(1));
    expect(r).toMatchObject({ ok: true, facturasLeidas: 1, nuevos: 1, deshechos: 1 });
    expect(await filas()).toEqual([
      ["11", "2026-01-29", 600, "PAGO", "70", "VIGENTE"],
      ["12", "2026-04-17", 400, "PAGO", "71", "DESHECHO"],
      ["13", "2026-05-02", 400, "NOTA_DE_CREDITO", "73", "VIGENTE"],
    ]);
  });

  it("una que Odoo desconcilió entera vuelve a «no pagada»: se relee y su pago queda DESHECHO", async () => {
    await factura(1);
    await copiarPagosDeOdoo(odooFalso({ 1: [{ partial: 11, monto: 1000, fecha: "2026-03-02", pago: 70 }] }).t, AHORA);
    await prisma.facturaOdoo.update({ where: { odooMoveId: 1 }, data: { paymentState: "not_paid", montoResidual: 1000 } });
    await cambio(1);
    const r = await copiarPagosDeOdoo(odooFalso({ 1: [] }).t, enHoras(1));
    expect(r).toMatchObject({ ok: true, facturasLeidas: 1, deshechos: 1 });
    expect(await filas()).toEqual([["11", "2026-03-02", 1000, "PAGO", "70", "DESHECHO"]]);
  });

  it("si Odoo no devuelve la factura, no se deshace ninguno de sus pagos", async () => {
    await factura(1);
    await copiarPagosDeOdoo(odooFalso({ 1: [{ partial: 11, monto: 1000, fecha: "2026-03-02", pago: 70 }] }).t, AHORA);
    await cambio(1);
    const r = await copiarPagosDeOdoo(odooFalso({}).t, enHoras(1));
    expect(r).toMatchObject({ ok: true, facturasLeidas: 1, deshechos: 0 });
    expect(await filas()).toEqual([["11", "2026-03-02", 1000, "PAGO", "70", "VIGENTE"]]);
  });

  it("⛔ el freno: si de golpe dejan de venir muchos pagos sin reemplazo, esos no se deshacen, pero lo demás se copia", async () => {
    const ids = [1, 2, 3, 4, 5, 6];
    for (const id of [...ids, 7]) await factura(id);
    await copiarPagosDeOdoo(odooFalso(Object.fromEntries(ids.map((id) => [id, [{ partial: id * 10, monto: 1000, fecha: "2026-03-02", pago: 70 + id }]]))).t, AHORA);
    // En la relectura del día los seis vuelven sin pagos (una lectura mala, o un desconciliado de verdad) y la 7 trae su
    // primer pago. Se leen por antigüedad, con su marca puesta: la que el freno retiene la tiene que perder.
    const lectura = odooFalso({ ...Object.fromEntries(ids.map((id) => [id, []])), 7: [{ partial: 70, monto: 1000, fecha: "2026-03-05", pago: 99 }] });
    const r = await copiarPagosDeOdoo(lectura.t, enHoras(21));
    expect(r.ok).toBe(false);
    expect(r.error).toContain("Freno: 6 pagos dejaron de venir de golpe (de 6 vigentes)");
    expect(r.error).toContain("FAC/2026/1, FAC/2026/2");
    expect(r).toMatchObject({ nuevos: 1, deshechos: 0 });
    expect(await prisma.pagoDeFactura.count({ where: { estadoEspejo: "VIGENTE" } })).toBe(7);
    // Las retenidas quedan sin marca, para releerse cada hora; la 7 se leyó bien.
    expect((await prisma.facturaOdoo.findMany({ where: { pagosLeidosEn: null }, orderBy: { odooMoveId: "asc" } })).map((f) => f.odooMoveId)).toEqual(ids);
    expect((await prisma.cronJobState.findUnique({ where: { id: CLAVE_PAGOS_DE_ODOO } }))?.lastResult).toMatchObject({
      ok: false,
      ultimaBuena: AHORA.toISOString(),
    });
    // La hora siguiente relee solo las retenidas y vuelve a frenar (INV66 se pone en rojo a las 3 horas).
    expect(await copiarPagosDeOdoo(lectura.t, enHoras(22))).toMatchObject({ ok: false, facturasLeidas: 6, deshechos: 0 });
  });

  it("el freno se mide contra todos los pagos vigentes: seis desconciliadas entre 140 pagos se deshacen", async () => {
    const ids = [1, 2, 3, 4, 5, 6];
    for (const id of ids) await factura(id);
    await copiarPagosDeOdoo(odooFalso(Object.fromEntries(ids.map((id) => [id, [{ partial: id * 10, monto: 1000, fecha: "2026-03-02", pago: 70 + id }]]))).t, AHORA);
    // Otras 134 facturas con su pago, leídas hace poco: no se releen esta hora.
    for (let i = 0; i < 134; i++) {
      const f = await factura(1000 + i, { pagosLeidosEn: AHORA });
      await prisma.pagoDeFactura.create({
        data: { fuente: "ODOO", idExterno: `otro-${i}`, facturaOdooId: f.id, pagoExterno: "1", fecha: new Date("2026-03-02T00:00:00Z"), monto: 1000, moneda: "USD", tipo: "PAGO", origen: "CONCILIACION", sincronizadoEn: AHORA },
      });
    }
    await cambio(...ids);
    const r = await copiarPagosDeOdoo(odooFalso(Object.fromEntries(ids.map((id) => [id, []]))).t, enHoras(1));
    expect(r).toMatchObject({ ok: true, facturasLeidas: 6, deshechos: 6 });
  });

  it("desconciliar y volver a conciliar una transferencia que paga seis facturas no traba la copia ni duplica pagos", async () => {
    const ids = [1, 2, 3, 4, 5, 6];
    for (const id of ids) await factura(id);
    const conPartes = (base: number) => odooFalso(Object.fromEntries(ids.map((id) => [id, [{ partial: base + id, monto: 1000, fecha: "2026-03-02", pago: 70 }]])));
    await copiarPagosDeOdoo(conPartes(100).t, AHORA);
    await cambio(...ids);
    const r = await copiarPagosDeOdoo(conPartes(200).t, enHoras(1));
    expect(r).toMatchObject({ ok: true, nuevos: 6, deshechos: 6 });
    expect(await prisma.pagoDeFactura.count({ where: { estadoEspejo: "VIGENTE" } })).toBe(6);
  });

  it("una factura que sale del espejo deshace sus pagos; si vuelve, la copia los rehace", async () => {
    await factura(1);
    const { t } = odooFalso({ 1: [{ partial: 11, monto: 1000, fecha: "2026-03-02", pago: 70 }] });
    await copiarPagosDeOdoo(t, AHORA);
    await prisma.facturaOdoo.update({ where: { odooMoveId: 1 }, data: { estadoEspejo: "DESAPARECIDA" } });
    expect(await copiarPagosDeOdoo(t, enHoras(1))).toMatchObject({ ok: true, deshechos: 1 });
    expect(await filas()).toEqual([["11", "2026-03-02", 1000, "PAGO", "70", "DESHECHO"]]);
    await prisma.facturaOdoo.update({ where: { odooMoveId: 1 }, data: { estadoEspejo: "VIGENTE" } });
    await cambio(1);
    expect(await copiarPagosDeOdoo(t, enHoras(2))).toMatchObject({ ok: true, actualizados: 1 });
    expect(await filas()).toEqual([["11", "2026-03-02", 1000, "PAGO", "70", "VIGENTE"]]);
  });

  it("si Odoo falla no lanza, deja el error y no marca nada como leído (la copia siguiente lo reintenta)", async () => {
    await factura(1);
    const r = await copiarPagosDeOdoo(odooQueFalla, AHORA);
    expect(r.ok).toBe(false);
    expect(r.error).toContain("Odoo no contesta");
    expect(await prisma.facturaOdoo.count({ where: { pagosLeidosEn: null } })).toBe(1);
    expect((await prisma.cronJobState.findUnique({ where: { id: CLAVE_PAGOS_DE_ODOO } }))?.lastResult).toMatchObject({ ok: false });
  });
});

describe("la copia horaria de Odoo, entera", () => {
  it("guarda los pagos en la primera copia y relee la factura que cambió en la siguiente", async () => {
    /* La edición que la pone en rojo: dejar de borrar la marca de los pagos leídos en la escritura del cambio (sync.ts).
       Sin eso, una factura desconciliada esperaría hasta la relectura del día siguiente con su pago vigente. */
    let factura: Record<string, unknown> = {
      id: 1234, name: "FAC/2026/0087", move_type: "out_invoice", state: "posted", payment_state: "paid",
      invoice_date: "2026-07-15", invoice_date_due: "2026-07-30", amount_untaxed: 2000, amount_total: 2260,
      amount_residual: 0, amount_tax: 260, amount_total_signed: 2260, currency_id: [2, "USD"],
      partner_id: [35, "ACCCSA REVISTA & PUBLICACIONES S.A."], write_date: "2026-07-16 14:22:03",
    };
    let conciliada = true;
    const t: OdooTransport = {
      async buscarYLeer(modelo, dominio) {
        if (modelo === "account.move") return [factura];
        if (modelo === "account.partial.reconcile") {
          return [{ id: 11, debit_amount_currency: 2260, credit_amount_currency: 2260, credit_move_id: [110, "PBNK"] }];
        }
        if (modelo !== "account.move.line") return [];
        const campos = (dominio as unknown[]).map((x) => (Array.isArray(x) ? x[0] : null));
        if (campos.includes("move_id")) return [{ id: 99, move_id: [1234, "FAC/2026/0087"], matched_credit_ids: conciliada ? [11] : [] }];
        return [{ id: 110, date: "2026-08-04", move_id: [70, "PBNK1/2026/0070"], payment_id: [5, "P"], statement_line_id: false, move_type: "entry", journal_id: [8, "BAC"] }];
      },
      async contar() {
        return 0;
      },
      async agrupar() {
        return [];
      },
    };
    const primera = await sincronizarOdoo({ disparadaPor: "test", transporte: t });
    expect(primera.ok).toBe(true);
    expect(primera.pagos).toMatchObject({ ok: true, nuevos: 1 });
    expect(await filas()).toEqual([["11", "2026-08-04", 2260, "PAGO", "70", "VIGENTE"]]);

    factura = { ...factura, payment_state: "not_paid", amount_residual: 2260, write_date: "2026-12-13 14:00:00" };
    conciliada = false;
    const segunda = await sincronizarOdoo({ disparadaPor: "test", transporte: t });
    expect(segunda.pagos).toMatchObject({ ok: true, facturasLeidas: 1, deshechos: 1 });
    expect(await filas()).toEqual([["11", "2026-08-04", 2260, "PAGO", "70", "DESHECHO"]]);
  });
});

describe("la copia de los pagos de Mercury", () => {
  it("guarda el día del depósito; si la factura deja de estar pagada, su pago queda DESHECHO", async () => {
    const f = await prisma.facturaMercury.create({
      data: {
        mercuryInvoiceId: "inv-1", numero: "INV-90", invoiceDate: new Date("2026-10-01T00:00:00Z"), monto: 1780, moneda: "USD", estado: "Paid",
        mercuryCustomerId: "c1", clienteNombre: "Visual Branding", creadaEnMercury: AHORA, actualizadaEnMercury: AHORA, sincronizadoEn: AHORA,
      },
    });
    await prisma.movimientoMercury.create({
      data: {
        mercuryTransactionId: "tx-1", mercuryAccountId: "acc-1", monto: 1760, estado: "sent", tipo: "externalTransfer",
        contraparteNombre: "VISUAL BRANDING SA", creadoEnMercury: new Date("2026-10-05T16:00:00Z"),
        posteadoEn: new Date("2026-10-05T16:00:00Z"), sincronizadoEn: AHORA,
      },
    });
    const r = await copiarPagosDeMercury(AHORA);
    expect(r).toMatchObject({ ok: true, nuevos: 1, pedidos: 0 });
    const p = await prisma.pagoDeFactura.findFirstOrThrow({ where: { facturaMercuryId: f.id } });
    expect([p.fuente, p.idExterno, p.fecha.toISOString().slice(0, 10), Number(p.monto), p.pagoExterno, p.origen]).toEqual([
      "MERCURY", "inv-1", "2026-10-05", 1780, "tx-1", "DEPOSITO_POR_NOMBRE",
    ]);
    expect((await copiarPagosDeMercury(enHoras(1))).nuevos).toBe(0);

    await prisma.facturaMercury.update({ where: { id: f.id }, data: { estado: "Unpaid" } });
    expect(await copiarPagosDeMercury(enHoras(2))).toMatchObject({ ok: true, deshechos: 1 });
    expect((await prisma.pagoDeFactura.findFirstOrThrow({ where: { facturaMercuryId: f.id } })).estadoEspejo).toBe("DESHECHO");
  });

  it("una factura que sigue pagada conserva su pago aunque el cruce le pase su depósito a otra igual", async () => {
    const datos = (id: string, numero: string, invoiceDate: string) => ({
      mercuryInvoiceId: id, numero, invoiceDate: new Date(`${invoiceDate}T00:00:00Z`), monto: 1780, moneda: "USD", estado: "Paid",
      mercuryCustomerId: "c1", clienteNombre: "Visual Branding", creadaEnMercury: AHORA, actualizadaEnMercury: AHORA, sincronizadoEn: AHORA,
    });
    const f1 = await prisma.facturaMercury.create({ data: datos("inv-1", "INV-90", "2026-10-01") });
    await prisma.movimientoMercury.create({
      data: {
        mercuryTransactionId: "tx-1", mercuryAccountId: "acc-1", monto: 1780, estado: "sent", tipo: "externalTransfer",
        contraparteNombre: "VISUAL BRANDING SA", creadoEnMercury: new Date("2026-10-05T16:00:00Z"),
        posteadoEn: new Date("2026-10-05T16:00:00Z"), sincronizadoEn: AHORA,
      },
    });
    await copiarPagosDeMercury(AHORA);
    // Aparece otra factura igual, anterior: el cruce le da a ella el depósito y la primera se queda sin día.
    await prisma.facturaMercury.create({ data: datos("inv-0", "INV-89", "2026-09-30") });
    expect(await copiarPagosDeMercury(enHoras(1))).toMatchObject({ ok: true, deshechos: 0 });
    // Conserva el pago entero: su depósito, su día y su origen (el día aproximado no lo pisa, revisión del 15 dic).
    const conservado = await prisma.pagoDeFactura.findFirstOrThrow({ where: { facturaMercuryId: f1.id } });
    expect([conservado.estadoEspejo, conservado.origen, conservado.pagoExterno, conservado.fecha.toISOString().slice(0, 10)]).toEqual([
      "VIGENTE", "DEPOSITO_POR_NOMBRE", "tx-1", "2026-10-05",
    ]);
  });

  it("sin el SQL del día aproximado (el CHECK de antes), la copia no falla y no escribe esos pagos", async () => {
    await prisma.facturaMercury.create({
      data: {
        mercuryInvoiceId: "inv-12", numero: "INV-12", invoiceDate: new Date("2026-03-02T00:00:00Z"), dueDate: new Date("2026-03-03T00:00:00Z"), monto: 900,
        moneda: "USD", estado: "Paid", mercuryCustomerId: "c9", clienteNombre: "Ministerio de Economía", creadaEnMercury: AHORA, actualizadaEnMercury: AHORA,
        sincronizadoEn: AHORA,
      },
    });
    /* El CHECK como estaba antes de scripts/sql/2026-12-15-pago-con-dia-aproximado.sql. Al terminar se devuelve el que
       había, leído de la base (no una lista escrita aquí: otro SQL puede sumarle valores); y el arranque de test:int lo
       vuelve a poner si algo falla a medio camino. */
    const [{ def: elDeHoy }] = await prisma.$queryRaw<{ def: string }[]>`
      SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint WHERE conname = 'PagoDeFactura_origen' AND conrelid = '"PagoDeFactura"'::regclass`;
    const conCheck = (check: string) =>
      prisma.$executeRawUnsafe(`ALTER TABLE "PagoDeFactura" DROP CONSTRAINT IF EXISTS "PagoDeFactura_origen", ADD CONSTRAINT "PagoDeFactura_origen" ${check}`);
    await conCheck(`CHECK ("origen" IN ('CONCILIACION', 'DEPOSITO_POR_NOMBRE', 'DEPOSITO_POR_MONTO', 'VISTA_PAGADA'))`);
    try {
      expect(await copiarPagosDeMercury(AHORA)).toMatchObject({ ok: true, error: null, nuevos: 0 });
      expect(await prisma.pagoDeFactura.count()).toBe(0);
    } finally {
      await conCheck(elDeHoy!);
    }
    // Con el SQL, la copia siguiente lo escribe (la respuesta de la base no se guarda de una copia a otra).
    expect(await copiarPagosDeMercury(enHoras(1))).toMatchObject({ ok: true, nuevos: 1 });
    expect((await prisma.pagoDeFactura.findFirstOrThrow()).origen).toBe("VENCIMIENTO");
  });

  it("una factura que sale del espejo deshace su pago", async () => {
    const f = await prisma.facturaMercury.create({
      data: {
        mercuryInvoiceId: "inv-1", numero: "INV-90", invoiceDate: new Date("2026-10-01T00:00:00Z"), monto: 1780, moneda: "USD", estado: "Paid",
        mercuryCustomerId: "c1", clienteNombre: "Visual Branding", creadaEnMercury: AHORA, actualizadaEnMercury: AHORA, sincronizadoEn: AHORA,
        pagadaVistaEn: new Date("2026-10-07T15:00:00Z"),
      },
    });
    expect(await copiarPagosDeMercury(AHORA)).toMatchObject({ ok: true, nuevos: 1 });
    await prisma.facturaMercury.update({ where: { id: f.id }, data: { estadoEspejo: "DESAPARECIDA" } });
    expect(await copiarPagosDeMercury(enHoras(1))).toMatchObject({ ok: true, deshechos: 1 });
  });

  it("dos facturas iguales del mismo día se cruzan siempre en el mismo orden: el depósito va a la de id menor", async () => {
    const datos = (id: string, numero: string) => ({
      mercuryInvoiceId: id, numero, invoiceDate: new Date("2026-10-01T00:00:00Z"), monto: 1780, moneda: "USD", estado: "Paid",
      mercuryCustomerId: "c1", clienteNombre: "Visual Branding", creadaEnMercury: AHORA, actualizadaEnMercury: AHORA, sincronizadoEn: AHORA,
    });
    const b = await prisma.facturaMercury.create({ data: { id: "zz-b", ...datos("inv-b", "INV-92") } });
    const a = await prisma.facturaMercury.create({ data: { id: "aa-a", ...datos("inv-a", "INV-91") } });
    await prisma.movimientoMercury.create({
      data: {
        mercuryTransactionId: "tx-1", mercuryAccountId: "acc-1", monto: 1780, estado: "sent", tipo: "externalTransfer",
        contraparteNombre: "VISUAL BRANDING SA", creadoEnMercury: new Date("2026-10-05T16:00:00Z"),
        posteadoEn: new Date("2026-10-05T16:00:00Z"), sincronizadoEn: AHORA,
      },
    });
    await copiarPagosDeMercury(AHORA);
    expect((await prisma.pagoDeFactura.findMany({ where: { pagoExterno: "tx-1" } })).map((p) => p.facturaMercuryId)).toEqual([a.id]);
    // La otra no se lleva el depósito: va en su día aproximado (15 dic), sin transacción.
    expect((await prisma.pagoDeFactura.findMany({ where: { facturaMercuryId: b.id } })).map((p) => [p.origen, p.pagoExterno])).toEqual([["VENCIMIENTO", null]]);
  });

  it("Elías, 15 dic: una pagada sin depósito que la copia nunca vio sin pagar va en su vencimiento; si llega el depósito, manda el depósito", async () => {
    const minec = await prisma.facturaMercury.create({
      data: {
        mercuryInvoiceId: "inv-10", numero: "INV-10", invoiceDate: new Date("2026-01-26T00:00:00Z"), dueDate: new Date("2026-01-27T00:00:00Z"), monto: 23_687.25,
        moneda: "USD", estado: "Paid", mercuryCustomerId: "c9", clienteNombre: "Ministerio de Economía", creadaEnMercury: AHORA, actualizadaEnMercury: AHORA,
        sincronizadoEn: AHORA,
      },
    });
    // Una que la copia vio pagada entre dos meses sigue sin día.
    await prisma.facturaMercury.create({
      data: {
        mercuryInvoiceId: "inv-11", numero: "INV-11", invoiceDate: new Date("2026-10-01T00:00:00Z"), dueDate: new Date("2026-10-02T00:00:00Z"), monto: 500,
        moneda: "USD", estado: "Paid", mercuryCustomerId: "c9", clienteNombre: "Ministerio de Economía", creadaEnMercury: AHORA, actualizadaEnMercury: AHORA,
        sincronizadoEn: AHORA, pagadaVistaEn: new Date("2026-11-01T15:00:00Z"), pagadaNoVistaEn: new Date("2026-10-31T15:00:00Z"),
      },
    });
    expect(await copiarPagosDeMercury(AHORA)).toMatchObject({ ok: true, nuevos: 1 });
    const p = await prisma.pagoDeFactura.findFirstOrThrow({ where: { facturaMercuryId: minec.id } });
    expect([p.fecha.toISOString().slice(0, 10), Number(p.monto), p.origen, p.pagoExterno, p.estadoEspejo]).toEqual(["2026-01-27", 23_687.25, "VENCIMIENTO", null, "VIGENTE"]);

    // Lo cobrado con facturas lo cuenta en enero y dice que el día es aproximado; ya no queda «pagado sin fecha».
    const docs = await cargarDocumentosDelAnio(2026, "2026-12-13");
    expect(docs.meses[0]).toMatchObject({ cobrado: { servicio: 23_687.25 } });
    expect(cobradoConDiaAproximadoQueCuenta(docs, true)).toBe(23_687.25);
    expect(docs.meses[0]!.pagadoSinFecha).toBe(0);
    expect(docs.meses[9]!.pagadoSinFecha).toBe(500);

    await prisma.movimientoMercury.create({
      data: {
        mercuryTransactionId: "tx-10", mercuryAccountId: "acc-1", monto: 23_687.25, estado: "sent", tipo: "externalTransfer",
        contraparteNombre: "MINISTERIO DE ECONOMIA", creadoEnMercury: new Date("2026-02-10T16:00:00Z"),
        posteadoEn: new Date("2026-02-10T16:00:00Z"), sincronizadoEn: AHORA,
      },
    });
    await copiarPagosDeMercury(enHoras(1));
    const conDeposito = await prisma.pagoDeFactura.findFirstOrThrow({ where: { facturaMercuryId: minec.id } });
    expect([conDeposito.fecha.toISOString().slice(0, 10), conDeposito.origen, conDeposito.pagoExterno]).toEqual(["2026-02-10", "DEPOSITO_POR_NOMBRE", "tx-10"]);
  });
});

describe("«Pagos retenidos»: lo que el freno retuvo y el clic de una persona (plan, paso 7)", () => {
  const ids = [1, 2, 3, 4, 5, 6];
  /** Seis facturas pagadas, y una relectura en la que vuelven sin pagos: el freno las retiene. */
  async function retener() {
    for (const id of ids) await factura(id);
    await copiarPagosDeOdoo(odooFalso(Object.fromEntries(ids.map((id) => [id, [{ partial: id * 10, monto: 1000, fecha: "2026-03-02", pago: 70 + id }]]))).t, AHORA);
    const vacia = odooFalso(Object.fromEntries(ids.map((id) => [id, []])));
    await cambio(...ids);
    expect(await copiarPagosDeOdoo(vacia.t, enHoras(1))).toMatchObject({ ok: false, deshechos: 0 });
    return vacia;
  }

  it("la copia marca lo retenido una vez (la marca no se corre cada hora) y la lista lo muestra", async () => {
    const vacia = await retener();
    const marcados = await prisma.pagoDeFactura.findMany({ where: { retenidoEn: { not: null } } });
    expect(marcados).toHaveLength(6);
    expect(marcados.every((p) => p.retenidoEn!.getTime() === enHoras(1).getTime() && p.estadoEspejo === "VIGENTE")).toBe(true);
    await copiarPagosDeOdoo(vacia.t, enHoras(2));
    expect((await prisma.pagoDeFactura.findMany({ where: { retenidoEn: enHoras(1) } }))).toHaveLength(6);
    const lista = await cargarPagosRetenidos(enHoras(2));
    expect(lista.pagos.map((p) => p.numero).sort()).toEqual(ids.map((id) => `FAC/2026/${id}`).sort());
    expect(lista.pagos[0]).toMatchObject({ fuente: "ODOO", monto: 1000, fecha: "2026-03-02", cliente: "Cliente" });
  });

  it("«dejarlos vigentes»: siguen vigentes, la copia vuelve a estar bien y ya no los retiene; si Odoo los vuelve a dar, la marca se apaga", async () => {
    const vacia = await retener();
    const retenidos = (await cargarPagosRetenidos(enHoras(1))).pagos.map((p) => p.id);
    expect(await decidirPagosRetenidos(retenidos, "DEJAR_VIGENTE", "alex@smarteam.test", enHoras(1))).toEqual({ pagos: 6 });
    const filasDecididas = await prisma.pagoDeFactura.findMany();
    expect(filasDecididas.every((p) => p.mantenerVigente && p.retenidoEn === null)).toBe(true);
    const firmas = await prisma.decisionDePagoRetenido.findMany();
    expect(firmas).toHaveLength(6);
    expect(firmas.every((f) => f.decision === "DEJAR_VIGENTE" && f.decididaPor === "alex@smarteam.test" && f.decididaEn.getTime() === enHoras(1).getTime())).toBe(true);
    // La hora siguiente: Odoo sigue sin darlos, pero ya no se deshacen ni frenan.
    expect(await copiarPagosDeOdoo(vacia.t, enHoras(2))).toMatchObject({ ok: true, deshechos: 0, error: null });
    expect(await prisma.pagoDeFactura.count({ where: { estadoEspejo: "VIGENTE" } })).toBe(6);
    expect(await prisma.facturaOdoo.count({ where: { pagosLeidosEn: null } })).toBe(0);
    expect((await cargarPagosRetenidos(enHoras(2))).decididos).toMatchObject([{ decision: "DEJAR_VIGENTE", por: "alex@smarteam.test", pagos: 6 }]);
    // Odoo los vuelve a dar: ya no hace falta mantenerlos.
    await cambio(...ids);
    await copiarPagosDeOdoo(odooFalso(Object.fromEntries(ids.map((id) => [id, [{ partial: id * 10, monto: 1000, fecha: "2026-03-02", pago: 70 + id }]]))).t, enHoras(3));
    expect(await prisma.pagoDeFactura.count({ where: { mantenerVigente: true } })).toBe(0);
    // Y si después Odoo los desconcilia de a uno, se deshacen como siempre.
    await cambio(1);
    expect(await copiarPagosDeOdoo(odooFalso({ 1: [] }).t, enHoras(4))).toMatchObject({ ok: true, deshechos: 1 });
  });

  it("uno dejado vigente se deshace si su factura trae otro pago, y el resto se puede deshacer después con «Deshacerlos»", async () => {
    const vacia = await retener();
    const retenidos = (await cargarPagosRetenidos(enHoras(1))).pagos.map((p) => p.id);
    await decidirPagosRetenidos(retenidos, "DEJAR_VIGENTE", "alex@smarteam.test", enHoras(1));
    expect((await cargarPagosRetenidos(enHoras(1))).decididos[0]!.siguenVigentes).toHaveLength(6);
    // El contador rehízo la conciliación de la 1 (otro id): el pago viejo se deshace, no cuenta dos veces.
    await cambio(1);
    await copiarPagosDeOdoo(odooFalso({ ...Object.fromEntries(ids.map((id) => [id, []])), 1: [{ partial: 99, monto: 1000, fecha: "2026-03-09", pago: 199 }] }).t, enHoras(2));
    expect(await filas()).toContainEqual(["10", "2026-03-02", 1000, "PAGO", "71", "DESHECHO"]);
    expect(await filas()).toContainEqual(["99", "2026-03-09", 1000, "PAGO", "199", "VIGENTE"]);
    expect((await prisma.pagoDeFactura.findFirstOrThrow({ where: { idExterno: "10" } })).mantenerVigente).toBe(false);
    // «Deshacerlos»: los otros cinco, firmados; la lista se arma de nuevo y un clic viejo da 409.
    const siguen = (await cargarPagosRetenidos(enHoras(2))).decididos.find((d) => d.decision === "DEJAR_VIGENTE")!.siguenVigentes;
    expect(siguen).toHaveLength(5);
    expect(await deshacerLosQueSeDejaronVigentes(siguen, "marco@smarteam.test", enHoras(3))).toEqual({ pagos: 5 });
    const deshechos = await prisma.pagoDeFactura.findMany({ where: { id: { in: siguen } } });
    expect(deshechos.every((p) => p.estadoEspejo === "DESHECHO" && !p.mantenerVigente)).toBe(true);
    // Append-only: la firma de quien los dejó vigentes sigue, y la de quien los deshizo se suma.
    const firmas = await prisma.decisionDePagoRetenido.findMany({ where: { pagoId: { in: siguen } }, orderBy: { decididaEn: "asc" } });
    expect(firmas.map((f) => `${f.decision}|${f.decididaPor}`)).toEqual([
      ...Array(5).fill("DEJAR_VIGENTE|alex@smarteam.test"),
      ...Array(5).fill("DESHACER|marco@smarteam.test"),
    ]);
    const decididos = (await cargarPagosRetenidos(enHoras(3))).decididos;
    expect(decididos.find((d) => d.decision === "DEJAR_VIGENTE")).toMatchObject({ por: "alex@smarteam.test", pagos: 6, siguenVigentes: [] });
    expect(decididos.find((d) => d.decision === "DESHACER")).toMatchObject({ por: "marco@smarteam.test", pagos: 5 });
    const e = await deshacerLosQueSeDejaronVigentes(siguen, "marco@smarteam.test", enHoras(3)).catch((x: unknown) => x);
    expect((e as CobranzaError).status).toBe(409);
    expect(await copiarPagosDeOdoo(vacia.t, enHoras(4))).toMatchObject({ ok: true });
  });

  it("«deshacer estos pagos»: quedan DESHECHO con quién y cuándo, y la copia sigue bien", async () => {
    const vacia = await retener();
    const retenidos = (await cargarPagosRetenidos(enHoras(1))).pagos.map((p) => p.id);
    await decidirPagosRetenidos(retenidos, "DESHACER", "alex@smarteam.test", enHoras(1));
    const filasDecididas = await prisma.pagoDeFactura.findMany();
    expect(filasDecididas.every((p) => p.estadoEspejo === "DESHECHO" && p.retenidoEn === null)).toBe(true);
    expect(await prisma.decisionDePagoRetenido.count({ where: { decision: "DESHACER", decididaPor: "alex@smarteam.test" } })).toBe(6);
    expect(await copiarPagosDeOdoo(vacia.t, enHoras(2))).toMatchObject({ ok: true, deshechos: 0 });
    expect((await cargarPagosRetenidos(enHoras(2))).pagos).toEqual([]);
  });

  it("si la lista cambió entre que se abrió y el clic, responde 409 y no toca nada", async () => {
    await retener();
    const retenidos = (await cargarPagosRetenidos(enHoras(1))).pagos.map((p) => p.id);
    const otro = await prisma.pagoDeFactura.findFirstOrThrow({ where: { id: retenidos[0] } });
    await prisma.pagoDeFactura.update({ where: { id: otro.id }, data: { retenidoEn: null } });
    const e = await decidirPagosRetenidos(retenidos, "DESHACER", "alex@smarteam.test", enHoras(1)).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(CobranzaError);
    expect((e as CobranzaError).status).toBe(409);
    expect(await prisma.pagoDeFactura.count({ where: { estadoEspejo: "DESHECHO" } })).toBe(0);
    expect(await prisma.decisionDePagoRetenido.count()).toBe(0);
  });

  it("un lote dejado vigente se sigue listando pasados los 30 días mientras tenga pagos mantenidos; uno deshecho, no", async () => {
    await retener();
    const retenidos = (await cargarPagosRetenidos(enHoras(1))).pagos.map((p) => p.id);
    await decidirPagosRetenidos(retenidos.slice(0, 3), "DEJAR_VIGENTE", "alex@smarteam.test", enHoras(1));
    await decidirPagosRetenidos(retenidos.slice(3), "DESHACER", "alex@smarteam.test", enHoras(1));
    // Uno de los tres se deshace después: el lote viejo se sigue viendo entero (3 pagos), con dos por deshacer.
    await deshacerLosQueSeDejaronVigentes([retenidos[0]!], "marco@smarteam.test", enHoras(2));
    const despues = (await cargarPagosRetenidos(enHoras(31 * 24))).decididos;
    expect(despues).toHaveLength(1);
    expect(despues[0]).toMatchObject({ decision: "DEJAR_VIGENTE", por: "alex@smarteam.test", pagos: 3 });
    expect([...despues[0]!.siguenVigentes].sort()).toEqual([retenidos[1], retenidos[2]].sort());
    // Sin pagos mantenidos, el lote viejo ya no se lista.
    await deshacerLosQueSeDejaronVigentes([retenidos[1]!, retenidos[2]!], "marco@smarteam.test", enHoras(3));
    expect((await cargarPagosRetenidos(enHoras(31 * 24))).decididos).toEqual([]);
  });

  it("un lote viejo cuyos pagos volvió a decidir otro lote no se lista: sale el lote que los mantiene", async () => {
    const vacia = await retener();
    const primeros = (await cargarPagosRetenidos(enHoras(1))).pagos.map((p) => p.id);
    await decidirPagosRetenidos(primeros, "DEJAR_VIGENTE", "alex@smarteam.test", enHoras(1));
    // Odoo los vuelve a dar (la marca se apaga) y después vuelven a faltar: el freno los retiene de nuevo.
    await cambio(...ids);
    await copiarPagosDeOdoo(odooFalso(Object.fromEntries(ids.map((id) => [id, [{ partial: id * 10, monto: 1000, fecha: "2026-03-02", pago: 70 + id }]]))).t, enHoras(2));
    await cambio(...ids);
    expect(await copiarPagosDeOdoo(vacia.t, enHoras(3))).toMatchObject({ ok: false });
    const segundos = (await cargarPagosRetenidos(enHoras(3))).pagos.map((p) => p.id);
    expect([...segundos].sort()).toEqual([...primeros].sort());
    await decidirPagosRetenidos(segundos, "DEJAR_VIGENTE", "marco@smarteam.test", enHoras(3));
    const despues = (await cargarPagosRetenidos(enHoras(31 * 24))).decididos;
    expect(despues).toHaveLength(1);
    expect(despues[0]).toMatchObject({ por: "marco@smarteam.test", pagos: 6 });
    expect(despues[0]!.siguenVigentes).toHaveLength(6);
  });
});
