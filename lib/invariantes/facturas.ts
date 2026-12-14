/**
 * lib/invariantes/facturas.ts — toda factura cuenta una vez (2026-12-13, plan «Finanzas sin diferencias», paso 7).
 */
import { cumple, viola, type Invariante } from "./contrato";
import { PRIMER_ANIO_CON_FACTURAS } from "@/lib/finanzas/fuente-del-facturado";
import { desdeQueAnioLaLista, facturasQueCuentanDosVeces } from "@/lib/finanzas/clase-de-factura";
import { crDateParts } from "@/lib/jobs/time";
import { numerosYaCargados } from "@/lib/finanzas/numeros-ya-cargados";

/** Cuántas se nombran en el mensaje; el resto se cuenta. */
const TOPE = 8;

/**
 * INV67 · Ninguna factura cuenta a la vez como venta (servicio o licencia) y en una comisión de aliado o un ingreso
 * variable que la nombran por su número.
 *
 * La misma plata no puede sumar dos veces: si la factura FAC/2026/0202 es la de una comisión cargada, cuenta en
 * comisiones y no además en lo facturado. La clase de la factura no la decide sola: la deja por confirmar con «Comisión»
 * o «No es venta» en el primer botón (lib/finanzas/clase-de-factura.ts, regla 4), y mientras nadie la confirme cuenta como
 * servicio. Por eso:
 *  - una CONFIRMADA como servicio o licencia (o una regla que se rompa) es rojo siempre;
 *  - una POR CONFIRMAR es rojo solo si lo facturado ya sale de las facturas (el clic de «Usar las facturas»): ahí cuenta
 *    dos veces de verdad. Con las cuotas es la lista de lo que hay que confirmar antes del clic, y el verde la cuenta.
 * Mira las mismas facturas que la lista de «Facturas por confirmar» (`desdeQueAnioLaLista`, nunca antes de
 * `PRIMER_ANIO_CON_FACTURAS`) hasta el año en curso, con la clase que les da Nexus hoy: todo rojo se puede corregir con
 * un clic en esa lista (la revisión del 13 dic). Un número que está en una comisión Y en un ingreso variable es la misma
 * plata cargada dos veces, fuera de las facturas: no es rojo de este invariante, pero se nombra en su línea.
 *
 * ⚠ Los números los lee con `db`; las facturas y la fuente, con el cliente de Prisma del servidor
 * (`leerDocumentosDeVenta`, `leerDecisionFuente`), que es el mismo en el gate y en el job. Se importan adentro y solo si
 * hay números: sin comisiones ni ingresos variables que nombren una factura (la base falsa de las pruebas) no se cargan.
 */
export const INV67: Invariante = {
  id: "67",
  nombre: "ninguna factura cuenta a la vez como venta y como comisión o ingreso variable",
  async correr(db, ahora) {
    const { deComisiones, deIngresosVariables } = await numerosYaCargados(db);
    const yaCargadas = new Map(deComisiones);
    for (const [n, donde] of deIngresosVariables) yaCargadas.set(n, yaCargadas.has(n) ? `${donde} y en ${yaCargadas.get(n)}` : donde);
    if (!yaCargadas.size) return cumple("✓ INV67: ninguna comisión ni ingreso variable nombra una factura");
    const enLosDos = [...deIngresosVariables.keys()].filter((n) => deComisiones.has(n));
    const nota = enLosDos.length
      ? `. Aparte: ${enLosDos.join(", ")} ${enLosDos.length === 1 ? "está" : "están"} en una comisión y en un ingreso variable a la vez: si es la misma plata, está cargada dos veces y se borra uno de los dos`
      : "";

    const [{ leerDocumentosDeVenta }, { leerDecisionFuente }] = await Promise.all([
      import("@/lib/finanzas/clase-de-factura-server"),
      import("@/lib/finanzas/decisiones-server"),
    ]);
    const hoy = crDateParts(ahora).dateKey;
    const desde = new Date(Date.UTC(Math.max(desdeQueAnioLaLista(hoy), PRIMER_ANIO_CON_FACTURAS), 0, 1));
    const hasta = new Date(Date.UTC(Math.max(Number(hoy.slice(0, 4)), PRIMER_ANIO_CON_FACTURAS) + 1, 0, 1));
    const [docs, { fuente }] = await Promise.all([leerDocumentosDeVenta(desde, hasta), leerDecisionFuente()]);
    const conLasFacturas = fuente === "FACTURAS";
    const dobles = facturasQueCuentanDosVeces(docs, yaCargadas, { contarLasPorConfirmar: conLasFacturas });
    if (!dobles.length) {
      const porConfirmar = conLasFacturas ? 0 : facturasQueCuentanDosVeces(docs, yaCargadas, { contarLasPorConfirmar: true }).length;
      const pendientes = porConfirmar
        ? `; ${porConfirmar} por confirmar están en una comisión o un ingreso variable: confirmarlas antes de usar las facturas`
        : "";
      return cumple(
        `✓ INV67: ninguna factura desde ${desde.getUTCFullYear()} cuenta dos veces (${yaCargadas.size} números en comisiones o ingresos variables${pendientes})${nota}`,
      );
    }
    const nombradas = dobles.slice(0, TOPE).map((d) => {
      const como = d.porConfirmar
        ? "sigue por confirmar y cuenta como servicio"
        : `cuenta como «${d.clasificacion.clase}»${d.clasificacion.confirmada ? ` (la confirmó ${d.clasificacion.confirmada.por})` : ""}`;
      return `${d.numero} (${d.cliente}, ${d.moneda} ${d.neto}) ${como} y está en ${d.tambienEn}`;
    });
    const resto = dobles.length > TOPE ? `; y ${dobles.length - TOPE} más` : "";
    return viola(
      `✗ INV67 VIOLADO: ${dobles.length} factura(s) cuentan dos veces: ${nombradas.join("; ")}${resto}${nota}.\n    Remedio: las ` +
        "que siguen por confirmar, confirmarlas en Finanzas › Pendientes › «Facturas por confirmar» (el primer botón ya " +
        "propone «Comisión» o «No es venta»), o volver a las cuotas hasta confirmarlas. Las confirmadas como servicio o " +
        "licencia, corregir el clic en la misma lista (entre las confirmadas, que las muestra siempre). Si la comisión o el " +
        "ingreso variable nombran la factura equivocada, corregir el número ahí. Si nadie la confirmó y no está por " +
        "confirmar, se rompió una regla de lib/finanzas/clase-de-factura.ts.",
    );
  },
};
