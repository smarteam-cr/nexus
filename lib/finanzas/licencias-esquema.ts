/**
 * lib/finanzas/licencias-esquema.ts — el esquema de la frontera para cargar un contrato con licencias (2026-10-17).
 * Las reglas de fondo están en lib/finanzas/licencias.ts (`problemasDeLicencia`): acá solo la forma.
 *
 * Desde la tanda 2.1 (2026-12-14) un contrato trae una lista de costos. La forma de antes (un solo costo en
 * `costoMonto`/`costoMoneda`/`costoCadaMeses`, la de una pestaña abierta antes del deploy) se sigue aceptando y se lee
 * como el primer costo: así no se pierde en silencio.
 */
import { z } from "zod";
import { FORMATO_DE_MES, MAXIMO_DE_COSTOS, type CostoDeContrato } from "./licencias";

const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const fecha = z.string().regex(FECHA, "Las fechas van como AAAA-MM-DD.").nullable();
const moneda = z.enum(["USD", "CRC"]);

const costo = z.object({
  proveedor: z.string().trim().min(1, "Cada costo dice a qué proveedor se le paga.").max(60),
  monto: z.number().min(0).max(1_000_000_000),
  moneda,
  cadaMeses: z.number().int().min(1).max(36),
  mesesDeCredito: z.number().int().min(0).max(12).nullish(),
  /** Desde y hasta qué mes vale (`AAAA-MM`). Sin fecha, en todos los meses del contrato. */
  desdeMes: z.string().regex(FORMATO_DE_MES, "Los meses van como AAAA-MM.").nullish(),
  hastaMes: z.string().regex(FORMATO_DE_MES, "Los meses van como AAAA-MM.").nullish(),
});

const base = z.object({
  cuentaId: z.string().min(1).max(40),
  moneda,
  montoContrato: z.number().positive().max(1_000_000_000),
  montoServicio: z.number().min(0).max(1_000_000_000),
  proveedor: z.string().trim().min(1).max(60),
  costos: z.array(costo).max(MAXIMO_DE_COSTOS, `Caben hasta ${MAXIMO_DE_COSTOS} costos por contrato.`).optional(),
  costoMonto: z.number().min(0).max(1_000_000_000).nullish(),
  costoMoneda: moneda.nullish(),
  costoCadaMeses: z.number().int().min(1).max(36).nullish(),
  desde: fecha,
  hasta: fecha,
  fuente: z.string().trim().min(1, "Di de dónde salen los números.").max(500),
  notas: z.string().trim().max(2000).nullable(),
});

/**
 * Los costos que se guardan: la lista, o el costo de la forma de antes si no viene lista. `sinListaDeCostos` dice que
 * llegó con la forma de antes (una pestaña abierta desde antes del deploy): al editar, no reemplaza los costos de la tabla.
 */
function conCostos<T extends z.infer<typeof base> | Omit<z.infer<typeof base>, "cuentaId">>(d: T) {
  const { costoMonto, costoMoneda, costoCadaMeses, costos, ...resto } = d;
  const lista: CostoDeContrato[] =
    costos ?? (costoMonto != null ? [{ proveedor: resto.proveedor, monto: costoMonto, moneda: costoMoneda ?? resto.moneda, cadaMeses: costoCadaMeses ?? 1 }] : []);
  return { ...resto, costos: lista, sinListaDeCostos: costos === undefined };
}

export const licenciaSchema = base.transform(conCostos);
/** Para editar: la cuenta no cambia. */
export const licenciaSinCuentaSchema = base.omit({ cuentaId: true }).transform(conCostos);
