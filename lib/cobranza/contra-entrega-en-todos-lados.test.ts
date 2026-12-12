/**
 * Un cobro contra entrega que espera la entrega no está vencido EN NINGÚN LADO (2026-12-11, cambio 5 de Finanzas).
 *
 * La revisión encontró seis lugares que calculaban «vencido» por su cuenta y no miraban la marca: el estado de cuenta
 * que ve el cliente, la proyección, las métricas del corte, el estado de pago del proyecto, la facturación de la cuenta
 * de Customer Success y los conectores en mora. Cada caso de abajo es UNA misma cuota (factura del 2 oct, 30 días de
 * crédito, hoy 11 dic): sin la marca, vencida; con la marca y sin entrega, no; con la entrega confirmada, el plazo corre
 * desde la entrega. Si alguien suma un lugar nuevo que calcule el vencimiento, va acá.
 */
import { expect, test } from "vitest";
import { computeMetricasCartera, proyectarIngresos } from "./engine";
import { clasificarCobro } from "./antiguedad";
import { armarEstadoDeCuenta } from "./estado-de-cuenta";
import { estadoDePago, primeraCuotaVencida } from "./estado-de-pago";
import { moraDe } from "./conectores-en-mora";
import { resumirFacturacion } from "@/lib/cs/facturacion-de-la-cuenta";

const HOY = "2026-12-11";
const EMISION = "2026-10-02";
const PROGRAMADA = "2026-10-01";

type Entrega = { contraEntrega?: boolean; entregadoEn?: string | null };
const SIN_MARCA: Entrega = {};
const ESPERA: Entrega = { contraEntrega: true, entregadoEn: null };
/** Entregado el 1 dic: el crédito de 30 días corre hasta el 31 dic, así que hoy todavía no vence. */
const ENTREGADO: Entrega = { contraEntrega: true, entregadoEn: "2026-12-01" };

const vencidaEnElEstadoDeCuenta = (e: Entrega) =>
  armarEstadoDeCuenta(
    [
      {
        estado: "FACTURADO",
        periodo: "2026-10",
        fechaProgramada: PROGRAMADA,
        fechaEmision: EMISION,
        fechaCobro: null,
        numeroFactura: "F-1",
        monto: 1000,
        moneda: "USD",
        tipoServicio: "IMPLEMENTACION",
        ...e,
      },
    ],
    { hoy: HOY, creditoDias: 30, monedaDeLaCuenta: "USD" },
  ).porPagar[0].estado === "vencida";

const vencidaEnLaProyeccion = (e: Entrega) =>
  proyectarIngresos(
    [
      {
        cobroId: "c1",
        cuentaId: "k1",
        clienteNombre: "Librería",
        estado: "FACTURADO",
        fechaProgramadaISO: PROGRAMADA,
        monto: 1000,
        moneda: "USD",
        fechaEmisionISO: EMISION,
        creditoDias: 30,
        contraEntrega: e.contraEntrega,
        entregadoEnISO: e.entregadoEn,
      },
    ],
    { todayISO: HOY },
  ).vencidos.totales.USD > 0;

const vencidaEnLasMetricas = (e: Entrega) =>
  computeMetricasCartera(
    {
      cuentas: [
        {
          cuentaId: "k1",
          clienteNombre: "Librería",
          excluidaOperacion: false,
          tieneCuenta: true,
          creditoDias: 30,
          servicios: [],
          cobros: [
            {
              cobroId: "c1",
              servicioId: "s1",
              estado: "FACTURADO",
              origen: "PLAN",
              fechaProgramadaISO: PROGRAMADA,
              monto: 1000,
              moneda: "USD",
              fechaEmisionISO: EMISION,
              contraEntrega: e.contraEntrega,
              entregadoEnISO: e.entregadoEn,
            },
          ],
        },
      ],
    } as Parameters<typeof computeMetricasCartera>[0],
    { todayISO: HOY, desdeUltimoCorteISO: null, proximoCorteISO: "2026-12-18" },
  ).moneda.USD.totalVencido > 0;

const servicio = (e: Entrega) => ({
  id: "s1",
  nombre: "Implementación",
  projectId: null,
  estado: "ACTIVO",
  creditoDias: 30,
  cobros: [{ numCuota: 1, estado: "FACTURADO", fechaProgramada: PROGRAMADA, fechaEmision: EMISION, fechaCobro: null, ...e }],
});
const vencidaEnElEstadoDePago = (e: Entrega) => estadoDePago([servicio(e)], HOY).clave !== "al-dia";
const primeraVencidaEnElEstadoDePago = (e: Entrega) => primeraCuotaVencida(servicio(e), HOY) !== null;

const vencidaEnLaFacturacionDeCs = (e: Entrega) =>
  (resumirFacturacion(
    [{ estado: "FACTURADO", fechaProgramada: PROGRAMADA, fechaEmision: EMISION, fechaCobro: null, promesaPago: null, monto: 1000, moneda: "USD", ...e }],
    HOY,
    30,
  )?.vencidas.cantidad ?? 0) > 0;

const enMoraElConector = (e: Entrega) =>
  moraDe({ creditoDias: 30, cobros: [{ estado: "FACTURADO", fechaEmision: EMISION, promesaPago: null, ...e }] }, HOY).cuotas > 0;

const LUGARES: Array<[string, (e: Entrega) => boolean]> = [
  ["el estado de cuenta del cliente", vencidaEnElEstadoDeCuenta],
  ["la proyección de ingresos", vencidaEnLaProyeccion],
  ["las métricas del corte", vencidaEnLasMetricas],
  ["el estado de pago del proyecto", vencidaEnElEstadoDePago],
  ["la regla de los 15 días (primera cuota)", primeraVencidaEnElEstadoDePago],
  ["la facturación de la cuenta (Customer Success)", vencidaEnLaFacturacionDeCs],
  ["los conectores en mora", enMoraElConector],
];

test.each(LUGARES)("%s: sin la marca, la cuota del 2 oct está vencida (lo de siempre)", (_lugar, vencida) => {
  expect(vencida(SIN_MARCA)).toBe(true);
});

test.each(LUGARES)("%s: contra entrega sin entregar no vence por tiempo", (_lugar, vencida) => {
  expect(vencida(ESPERA)).toBe(false);
});

test.each(LUGARES)("%s: con la entrega del 1 dic, el crédito corre desde la entrega", (_lugar, vencida) => {
  expect(vencida(ENTREGADO)).toBe(false);
});

test("sin facturar y esperando la entrega, Customer Success no la cuenta como «sin facturar atrasada»", () => {
  const f = (e: Entrega) =>
    resumirFacturacion(
      [{ estado: "PROGRAMADO", fechaProgramada: PROGRAMADA, fechaEmision: null, fechaCobro: null, promesaPago: null, monto: 1000, moneda: "USD", ...e }],
      HOY,
      30,
    )!.sinFacturarAtrasadas.cantidad;
  expect(f(SIN_MARCA)).toBe(1);
  expect(f(ESPERA)).toBe(0);
});

test("el estado de cuenta del cliente: la fecha de vencimiento y los días salen de la entrega", () => {
  const fila = (e: Entrega, hoy: string) =>
    armarEstadoDeCuenta(
      [
        {
          estado: "FACTURADO",
          periodo: "2026-10",
          fechaProgramada: PROGRAMADA,
          fechaEmision: EMISION,
          fechaCobro: null,
          numeroFactura: "F-1",
          monto: 1000,
          moneda: "USD",
          tipoServicio: "IMPLEMENTACION",
          ...e,
        },
      ],
      { hoy, creditoDias: 30, monedaDeLaCuenta: "USD" },
    ).porPagar[0]!;
  // Esperando la entrega: sin fecha, «al entregar».
  expect(fila(ESPERA, HOY)).toMatchObject({ vence: null, alEntregar: true, estado: "porVencer", diasVencida: null });
  // Entregada el 1 dic: vence el 31 dic; el 5 ene lleva 5 días vencida (no 65).
  expect(fila(ENTREGADO, HOY)).toMatchObject({ vence: "2026-12-31", estado: "porVencer" });
  expect(fila(ENTREGADO, HOY).alEntregar).toBeUndefined();
  expect(fila(ENTREGADO, "2027-01-05")).toMatchObject({ estado: "vencida", diasVencida: 5 });
  // Sin la marca, lo de siempre: vence el 1 nov.
  expect(fila(SIN_MARCA, HOY)).toMatchObject({ vence: "2026-11-01", estado: "vencida", diasVencida: 40 });
});

test("la antigüedad de un contra entrega entregado tarde corre desde la entrega, no desde la fecha programada", () => {
  /* Programada el 5 oct, entregada y facturada el 5 dic, 30 días: vence el 4 ene. El 5 ene cae en 31-60, igual que una
     cuota normal programada el 5 dic (la antigüedad cuenta desde que tocaba facturar), y no en +90. */
  const c = { estado: "FACTURADO", fechaProgramada: "2026-10-05", fechaEmision: "2026-12-05", monto: 1000, moneda: "USD", creditoDias: 30, contraEntrega: true, entregadoEn: "2026-12-05" };
  expect(clasificarCobro(c, "2027-01-05")).toBe("d31_60");
  expect(clasificarCobro({ ...c, contraEntrega: false, entregadoEn: null, fechaProgramada: "2026-12-05" }, "2027-01-05")).toBe("d31_60");
  const metricas = computeMetricasCartera(
    {
      cuentas: [
        {
          cuentaId: "k1",
          clienteNombre: "Librería",
          excluidaOperacion: false,
          tieneCuenta: true,
          creditoDias: 30,
          servicios: [],
          cobros: [
            {
              cobroId: "c1",
              servicioId: "s1",
              estado: "FACTURADO",
              origen: "PLAN",
              fechaProgramadaISO: "2026-10-05",
              monto: 1000,
              moneda: "USD",
              fechaEmisionISO: "2026-12-05",
              contraEntrega: true,
              entregadoEnISO: "2026-12-05",
            },
          ],
        },
      ],
    } as Parameters<typeof computeMetricasCartera>[0],
    { todayISO: "2027-01-05", desdeUltimoCorteISO: null, proximoCorteISO: "2027-01-12" },
  );
  expect(metricas.moneda.USD.aging.d31_60).toBe(1000);
  expect(metricas.moneda.USD.aging.d90mas).toBe(0);
});
