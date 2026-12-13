/**
 * lib/cobranza/odoo/pagos.test.ts — las conciliaciones de cada factura de Odoo, pedidas en lote, y qué facturas se leen
 * en cada copia (2026-12-13).
 */
import { describe, expect, it } from "vitest";
import type { OdooDominio, OdooTransport } from "./transporte";
import { facturasPorLeer, HORAS_PARA_RELEER_PAGOS, leerConciliacionesDeOdoo } from "./pagos";

/** Un Odoo de mentira que contesta `id in [...]` y `move_id in [...]`, y cuenta los pedidos. */
function odooFalso(datos: { lineas: Record<string, unknown>[]; parciales: Record<string, unknown>[]; contrapartidas: Record<string, unknown>[] }) {
  let pedidos = 0;
  const enLista = (dominio: OdooDominio, campo: string) => {
    const regla = (dominio as unknown[]).find((x) => Array.isArray(x) && x[0] === campo) as [string, string, number[]] | undefined;
    return new Set(regla?.[2] ?? []);
  };
  const t: OdooTransport = {
    async buscarYLeer(modelo, dominio) {
      pedidos++;
      if (modelo === "account.partial.reconcile") {
        const ids = enLista(dominio, "id");
        return datos.parciales.filter((p) => ids.has(Number(p.id)));
      }
      if (enLista(dominio, "move_id").size) {
        const moves = enLista(dominio, "move_id");
        return datos.lineas.filter((l) => moves.has(Number((l.move_id as unknown[])[0])));
      }
      const ids = enLista(dominio, "id");
      return datos.contrapartidas.filter((p) => ids.has(Number(p.id)));
    },
    async contar() {
      return 0;
    },
    async agrupar() {
      return [];
    },
  };
  return { t, pedidos: () => pedidos };
}

describe("leerConciliacionesDeOdoo", () => {
  it("pide en lote (3 pedidos), da cada conciliación con su monto y su día, y no da las diferencias de cambio", async () => {
    const { t, pedidos } = odooFalso({
      lineas: [
        { id: 11, move_id: [1, "FAC/1"], matched_credit_ids: [101, 102, 103] },
        { id: 21, move_id: [2, "FAC/2"], matched_credit_ids: [201] },
        { id: 31, move_id: [3, "FAC/3"], matched_credit_ids: [] },
      ],
      parciales: [
        { id: 101, debit_amount_currency: 300, credit_amount_currency: 300, credit_move_id: [1001, "PBNK"] },
        { id: 102, debit_amount_currency: 0, credit_amount_currency: 0, credit_move_id: [1002, "DIF"] }, // diferencia de cambio
        { id: 103, debit_amount_currency: 200, credit_amount_currency: 200, credit_move_id: [1003, "RINV"] },
        { id: 201, debit_amount_currency: 500, credit_amount_currency: 222500, credit_move_id: [2001, "BNK"] },
      ],
      contrapartidas: [
        { id: 1001, date: "2026-08-12", move_id: [7, "PBNK1/2026/0001"], payment_id: [5, "P1"], statement_line_id: false, move_type: "entry", journal_id: [8, "BAC Dolares (USD)"] },
        { id: 1003, date: "2026-08-20", move_id: [8, "RINV/2026/0001"], payment_id: false, statement_line_id: false, move_type: "out_refund", journal_id: [1, "Facturas"] },
        { id: 2001, date: "2026-09-03", move_id: [9, "BNK/2026/0009"], payment_id: false, statement_line_id: [77, "x"], move_type: "entry", journal_id: [6, "BAC Colones"] },
      ],
    });
    const r = await leerConciliacionesDeOdoo(t, [1, 2, 3]);
    expect(r.pedidos).toBe(3);
    expect(pedidos()).toBe(3);
    expect([...r.vistas].sort()).toEqual([1, 2, 3]);
    expect(r.conciliaciones.map((c) => [c.odooMoveId, c.odooPartialId, c.montoFactura, c.fecha, c.tipo, c.odooPagoMoveId, c.diario])).toEqual([
      [1, 101, 300, "2026-08-12", "PAGO", 7, "BAC Dolares (USD)"],
      [1, 103, 200, "2026-08-20", "NOTA_DE_CREDITO", 8, "Facturas"],
      [2, 201, 500, "2026-09-03", "PAGO", 9, "BAC Colones"],
    ]);
  });

  it("de más de 200 facturas pide por lotes, y una factura sin línea por cobrar no queda como vista", async () => {
    const ids = Array.from({ length: 250 }, (_, i) => i + 1);
    const { t } = odooFalso({ lineas: [{ id: 1, move_id: [1, "FAC/1"], matched_credit_ids: [] }], parciales: [], contrapartidas: [] });
    const r = await leerConciliacionesDeOdoo(t, ids);
    expect(r.pedidos).toBe(2); // una lectura de líneas por lote; sin conciliaciones no hay más pedidos
    expect([...r.vistas]).toEqual([1]);
  });
  it("una factura con una pieza que Odoo no devolvió no queda como vista: la copia no deshace sus pagos", async () => {
    // FAC/1: su conciliación 101 no vino (permiso, lectura cortada). FAC/2: su contrapartida no vino. FAC/3: vino sin
    // día. FAC/4: entera. Solo de FAC/4 se puede concluir que un pago que no está se deshizo.
    const { t } = odooFalso({
      lineas: [
        { id: 11, move_id: [1, "FAC/1"], matched_credit_ids: [101] },
        { id: 21, move_id: [2, "FAC/2"], matched_credit_ids: [201] },
        { id: 31, move_id: [3, "FAC/3"], matched_credit_ids: [301] },
        { id: 41, move_id: [4, "FAC/4"], matched_credit_ids: [401] },
      ],
      parciales: [
        { id: 201, debit_amount_currency: 100, credit_amount_currency: 100, credit_move_id: [2001, "P2"] },
        { id: 301, debit_amount_currency: 100, credit_amount_currency: 100, credit_move_id: [3001, "P3"] },
        { id: 401, debit_amount_currency: 100, credit_amount_currency: 100, credit_move_id: [4001, "P4"] },
      ],
      contrapartidas: [
        { id: 3001, date: false, move_id: [30, "P3"], payment_id: [3, "P3"], statement_line_id: false, move_type: "entry", journal_id: [8, "BAC"] },
        { id: 4001, date: "2026-11-02", move_id: [40, "P4"], payment_id: [4, "P4"], statement_line_id: false, move_type: "entry", journal_id: [8, "BAC"] },
      ],
    });
    const r = await leerConciliacionesDeOdoo(t, [1, 2, 3, 4]);
    expect([...r.vistas]).toEqual([4]);
  });
});

describe("facturasPorLeer", () => {
  const AHORA = new Date("2026-12-13T15:00:00Z");
  const hace = (h: number) => new Date(AHORA.getTime() - h * 3_600_000);

  it("lee las que no tienen la marca (nuevas o que cambiaron) y las que no se leen hace más de un día", () => {
    const facturas = [
      { odooMoveId: 1, pagosLeidosEn: null },
      { odooMoveId: 2, pagosLeidosEn: hace(1) },
      { odooMoveId: 4, pagosLeidosEn: hace(HORAS_PARA_RELEER_PAGOS + 1) },
    ];
    expect(facturasPorLeer(facturas, AHORA).map((f) => f.odooMoveId)).toEqual([1, 4]);
  });

  it("una copia sin cambios, con todo leído hace poco, no le pide nada a Odoo", () => {
    expect(facturasPorLeer([{ odooMoveId: 1, pagosLeidosEn: hace(2) }], AHORA)).toEqual([]);
  });
});
