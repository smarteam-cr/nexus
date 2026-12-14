/**
 * lib/finanzas/cuenta-dos-veces.ts — «Cuenta dos veces» (Finanzas › Pendientes; plan «Finanzas para 2027», tanda 1,
 * 2026-12-14). PURO: sin Prisma, sin red, sin reloj.
 *
 * Dos registros de Nexus que parecen la misma plata cargada dos veces, cada par con la propuesta de Nexus y el clic de
 * una persona:
 *  · COMISION_E_INGRESO: una comisión de aliado y un ingreso variable que nombran la misma factura. Los dos suman a la
 *    caja. El caso que lo abrió: INV-26 e INV-27 (US$5.347, junio) están en la comisión de Insider Digital y en el fondo
 *    de mercadeo (MDF) de Insider. Nexus propone quedarse con el ingreso variable, como propone «No es venta» para la
 *    factura (lib/finanzas/clase-de-factura.ts, regla 4: en los dos, gana el ingreso variable); la persona elige.
 *  · DOS_COMISIONES: dos comisiones del mismo aliado, en la misma moneda, por el mismo monto y en el mismo mes. Fruitpoint,
 *    marzo de 2026: US$1.110 por FAC/2026/0220 (cobrada) y US$1.110 por FAC/2026/0222 (por cobrar), con la nota de crédito
 *    FAC/2026/0239 del mismo día que anula una de las facturas. Si una está cobrada y la otra no, Nexus propone anular la
 *    por cobrar: la plata que entró es la que vale. Si las dos están igual, no propone cuál.
 * Elegir cuál queda borra el otro registro, con su copia entera en `RevisionDeFinanzas.borrado` (se puede volver a cargar a
 * mano). Con COMISION_E_INGRESO, el mismo clic confirma las facturas del par («No es venta» si queda el ingreso
 * variable, «Comisión» si queda la comisión): es la misma respuesta, y así no hay que darla dos veces.
 * «Son distintas» no borra nada: el par deja de mostrarse.
 *
 * Lo que NO está acá, a propósito: una cuota programada cuya factura ya existe (Ferretería Noelito, diciembre) se
 * propone en «Cobros sin factura», donde ya está el clic de amarrarla (su «No es esta factura» se guarda en la misma
 * tabla, tipo CUOTA_Y_FACTURA, con `claveDeCuotaYFactura` de lib/finanzas/cuotas-sin-factura.ts); y una factura cuyo número está en la comisión de otro nombre (INV-82, a Navis One Lab, en
 * la comisión de Cooby) se confirma en «Facturas por confirmar», donde su porqué lo dice.
 */
import { normalizarNumero } from "./clase-de-factura";
import { normalizarTexto } from "@/lib/sociedades/sociedades";
import { fmtMontoLibro } from "@/lib/cobranza/montos";

export type TipoDeDoble = "COMISION_E_INGRESO" | "DOS_COMISIONES" | "CUOTA_Y_FACTURA";
export type DecisionDeDoble = "QUEDA_LA_COMISION" | "QUEDA_EL_INGRESO" | "SE_ANULA" | "SON_DISTINTAS";
export const DECISIONES_DE_DOBLE: readonly DecisionDeDoble[] = ["QUEDA_LA_COMISION", "QUEDA_EL_INGRESO", "SE_ANULA", "SON_DISTINTAS"];

export interface ComisionParaRevisar {
  id: string;
  partner: string;
  partnerId: string | null;
  monto: number;
  moneda: string;
  /** `YYYY-MM-DD`. */
  fechaISO: string;
  estado: "POR_COBRAR" | "COBRADO";
  /** Los números de factura que nombra (`numerosDeLaComision`, lib/finanzas/numeros-ya-cargados.ts). */
  numeros: readonly string[];
}

export interface IngresoParaRevisar {
  id: string;
  concepto: string;
  monto: number;
  moneda: string;
  fechaISO: string;
  /** `numerosDelIngreso`. */
  numeros: readonly string[];
}

/** Una factura o nota de la copia, para nombrar las del par y la nota de crédito que anula una. */
export interface DocumentoParaRevisar {
  fuente: "ODOO" | "MERCURY";
  id: string;
  numero: string;
  cliente: string;
  fechaISO: string;
  moneda: string;
  /** Sin IVA, con signo. */
  neto: number;
}

export interface LadoDelDoble {
  modelo: "COMISION" | "INGRESO";
  id: string;
  /** «La comisión de Insider Digital» / «El ingreso variable «Fondo de mercadeo…»». */
  nombre: string;
  monto: number;
  moneda: string;
  fechaISO: string;
  /** Solo las comisiones: cobrada o por cobrar. */
  cobrada: boolean | null;
}

export interface OpcionDelDoble {
  decision: DecisionDeDoble;
  /** El id del registro que se borra; null en SON_DISTINTAS. */
  borrar: string | null;
  /** El texto del botón. */
  texto: string;
}

export interface DobleParaRevisar {
  tipo: Exclude<TipoDeDoble, "CUOTA_Y_FACTURA">;
  clave: string;
  a: LadoDelDoble;
  b: LadoDelDoble;
  /** Los números de factura que los dos nombran (vacío en DOS_COMISIONES con números distintos). */
  numeros: string[];
  /** Las facturas de la copia con esos números: las que el clic confirma en COMISION_E_INGRESO. */
  facturas: Array<{ fuente: "ODOO" | "MERCURY"; id: string; numero: string }>;
  porque: string;
  /** La que propone Nexus, o null si no sabe cuál (dos comisiones en el mismo estado). */
  propuesta: OpcionDelDoble | null;
  /** Los botones, la propuesta primero. Siempre incluye «Son distintas». */
  opciones: OpcionDelDoble[];
}

const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const MESES_LARGOS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const fecha = (iso: string) => `${Number(iso.slice(8, 10))} ${MESES[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}`;
const DIA = 86_400_000;
const dias = (a: string, b: string) => Math.abs(Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / DIA;
/** Hasta cuánto difieren dos montos para ser «el mismo» (US$1, o 1 en la moneda). */
const TOLERANCIA = 1;
/** Una nota de crédito se nombra si es del mismo cliente, por el mismo monto, a este máximo de días de las comisiones. */
const DIAS_DE_LA_NOTA = 31;

export const claveDeComisionEIngreso = (comisionId: string, ingresoId: string) => `comision:${comisionId}|ingreso:${ingresoId}`;
export const claveDeDosComisiones = (a: string, b: string) => {
  const [x, y] = [a, b].sort();
  return `comisiones:${x}|${y}`;
};

/** El monto con su moneda, para el porqué: «US$1.110», «₡1.037.001», «−US$1.110». */
export function montoEnPalabras(monto: number, moneda: string): string {
  return fmtMontoLibro(monto, moneda);
}

/** El aliado de una comisión, para juntar las del mismo: su id, o su nombre comparable si no tiene alta. */
const aliadoDe = (c: ComisionParaRevisar) => c.partnerId ?? `nombre:${normalizarTexto(c.partner)}`;

const ladoComision = (c: ComisionParaRevisar): LadoDelDoble => ({
  modelo: "COMISION",
  id: c.id,
  nombre: `La comisión de ${c.partner}`,
  monto: c.monto,
  moneda: c.moneda,
  fechaISO: c.fechaISO,
  cobrada: c.estado === "COBRADO",
});
const ladoIngreso = (v: IngresoParaRevisar): LadoDelDoble => ({
  modelo: "INGRESO",
  id: v.id,
  nombre: `El ingreso variable «${v.concepto}»`,
  monto: v.monto,
  moneda: v.moneda,
  fechaISO: v.fechaISO,
  cobrada: null,
});
/** «la comisión de Fruitpoint (2 mar 2026, US$1.110, cobrada)». */
const comoSeVe = (l: LadoDelDoble) =>
  `${l.nombre.charAt(0).toLowerCase()}${l.nombre.slice(1)} (${fecha(l.fechaISO)}, ${montoEnPalabras(l.monto, l.moneda)}${l.cobrada === null ? "" : l.cobrada ? ", cobrada" : ", por cobrar"})`;

export function armarCuentaDosVeces(e: {
  comisiones: readonly ComisionParaRevisar[];
  ingresos: readonly IngresoParaRevisar[];
  documentos: readonly DocumentoParaRevisar[];
  /** Las claves de los pares que una persona dijo que son distintos. */
  sonDistintas: ReadonlySet<string>;
  /**
   * Los registros que otra decisión eligió como «el que queda»: no se ofrece borrarlos (una comisión puede estar en dos
   * pares, y borrarla en el segundo dejaría la factura del primero confirmada como «Comisión» sin comisión).
   */
  conservados?: ReadonlySet<string>;
}): DobleParaRevisar[] {
  const conservados = e.conservados ?? new Set<string>();
  /** Saca las opciones que borrarían un registro conservado y lo dice en el porqué. */
  const sinLosConservados = (par: DobleParaRevisar): DobleParaRevisar => {
    const tocados = [par.a, par.b].filter((l) => conservados.has(l.id));
    if (!tocados.length) return par;
    const opciones = par.opciones.filter((o) => !o.borrar || !conservados.has(o.borrar));
    const propuesta = par.propuesta && opciones.includes(par.propuesta) ? par.propuesta : null;
    const dichos = tocados.map((l) => `${l.nombre.charAt(0).toLowerCase()}${l.nombre.slice(1)}`).join(" y ");
    return {
      ...par,
      propuesta,
      opciones,
      porque: `${par.porque} Ojo: ${dichos} ya se eligió como la que queda en otra revisión; por eso no se ofrece borrarla.`,
    };
  };
  const porNumero = new Map<string, DocumentoParaRevisar[]>();
  for (const d of e.documentos) {
    const n = normalizarNumero(d.numero);
    porNumero.set(n, [...(porNumero.get(n) ?? []), d]);
  }
  const facturasDe = (numeros: readonly string[]) =>
    numeros.flatMap((n) => (porNumero.get(n) ?? []).map((d) => ({ fuente: d.fuente, id: d.id, numero: d.numero })));
  const out: DobleParaRevisar[] = [];

  // 1. Una comisión y un ingreso variable que nombran la misma factura.
  for (const c of e.comisiones) {
    for (const v of e.ingresos) {
      const numeros = c.numeros.filter((n) => v.numeros.includes(n));
      if (!numeros.length) continue;
      const clave = claveDeComisionEIngreso(c.id, v.id);
      if (e.sonDistintas.has(clave)) continue;
      const a = ladoComision(c);
      const b = ladoIngreso(v);
      const quedaIngreso: OpcionDelDoble = { decision: "QUEDA_EL_INGRESO", borrar: c.id, texto: "Queda el ingreso variable" };
      const quedaComision: OpcionDelDoble = { decision: "QUEDA_LA_COMISION", borrar: v.id, texto: "Queda la comisión" };
      // Solo es «la misma plata» si coinciden la moneda, el monto y las facturas: borrar uno borra el registro ENTERO, y
      // una comisión de US$8.000 que nombra tres facturas no es un MDF de US$2.600 que nombra una de ellas.
      const soloDeLaComision = c.numeros.filter((n) => !v.numeros.includes(n));
      const soloDelIngreso = v.numeros.filter((n) => !c.numeros.includes(n));
      const diferencias = [
        ...(c.moneda !== v.moneda || Math.abs(c.monto - v.monto) > TOLERANCIA
          ? [`no son el mismo monto (${montoEnPalabras(c.monto, c.moneda)} y ${montoEnPalabras(v.monto, v.moneda)})`]
          : []),
        ...(soloDeLaComision.length ? [`la comisión nombra además ${soloDeLaComision.join(" y ")}`] : []),
        ...(soloDelIngreso.length ? [`el ingreso nombra además ${soloDelIngreso.join(" y ")}`] : []),
      ];
      const esLaMisma = diferencias.length === 0;
      out.push({
        tipo: "COMISION_E_INGRESO",
        clave,
        a,
        b,
        numeros,
        facturas: facturasDe(numeros),
        porque:
          `${numeros.join(" y ")} está en ${comoSeVe(a)} y en ${comoSeVe(b)}: las dos suman a la caja. ` +
          (esLaMisma
            ? `Nexus propone quedarse con el ingreso variable, que no es venta, y la factura queda como «No es venta». ` +
              `Si fue una comisión, quédate con la comisión y la factura queda como «Comisión».`
            : `Ojo: ${diferencias.join("; ")}. Borrar uno lo borra entero, así que Nexus no propone cuál queda: corrige ` +
              `primero el que sobra en Cobranza, o elige si de verdad es la misma plata.`),
        propuesta: esLaMisma ? quedaIngreso : null,
        opciones: [quedaIngreso, quedaComision, { decision: "SON_DISTINTAS", borrar: null, texto: "Son distintas" }],
      });
    }
  }

  // 2. Dos comisiones del mismo aliado, moneda y monto, en el mismo mes.
  const grupos = new Map<string, ComisionParaRevisar[]>();
  for (const c of e.comisiones) {
    if (!(c.monto > 0)) continue;
    const k = `${aliadoDe(c)}|${c.moneda}|${c.fechaISO.slice(0, 7)}`;
    grupos.set(k, [...(grupos.get(k) ?? []), c]);
  }
  for (const grupo of grupos.values()) {
    const enOrden = [...grupo].sort((x, y) => x.fechaISO.localeCompare(y.fechaISO) || x.id.localeCompare(y.id));
    for (let i = 0; i < enOrden.length; i++) {
      for (let j = i + 1; j < enOrden.length; j++) {
        const x = enOrden[i]!;
        const y = enOrden[j]!;
        if (Math.abs(x.monto - y.monto) > TOLERANCIA) continue;
        const clave = claveDeDosComisiones(x.id, y.id);
        if (e.sonDistintas.has(clave)) continue;
        const a = ladoComision(x);
        const b = ladoComision(y);
        const nombra = (c: ComisionParaRevisar) => (c.numeros.length ? ` por ${c.numeros.join(" y ")}` : "");
        // El botón dice cuál borra: su factura (o su fecha) y si está cobrada; dos botones iguales se prestan a borrar la buena.
        const cual = (c: ComisionParaRevisar) =>
          `${c.numeros.length ? `de ${c.numeros.join(" y ")}` : `del ${fecha(c.fechaISO)}`} (${c.estado === "COBRADO" ? "cobrada" : "por cobrar"})`;
        const anularX: OpcionDelDoble = { decision: "SE_ANULA", borrar: x.id, texto: `Anular la ${cual(x)}` };
        const anularY: OpcionDelDoble = { decision: "SE_ANULA", borrar: y.id, texto: `Anular la ${cual(y)}` };
        // Iguales en todo (sin números, misma fecha y estado): da lo mismo cuál, y un solo botón lo dice.
        const anulables = cual(x) === cual(y) ? [{ ...anularY, texto: "Anular una de las dos (son iguales)" }] : [anularX, anularY];
        // La nota de crédito que anula una de las facturas: mismo cliente que alguna factura del par, mismo monto en
        // negativo, cerca de las dos comisiones. Solo se nombra: no decide nada.
        const delPar = [...x.numeros, ...y.numeros].flatMap((n) => porNumero.get(n) ?? []);
        const clientes = new Set(delPar.map((d) => normalizarTexto(d.cliente)));
        const nota = e.documentos.find(
          (d) =>
            d.neto < 0 &&
            clientes.has(normalizarTexto(d.cliente)) &&
            Math.abs(-d.neto - x.monto) <= TOLERANCIA &&
            dias(d.fechaISO, x.fechaISO) <= DIAS_DE_LA_NOTA,
        );
        // Nexus propone anular la por cobrar solo con evidencia de que es la misma: una factura en común o la nota de
        // crédito. Sin eso, dos clientes referidos del mismo mes son dos comisiones de verdad.
        const enComun = x.numeros.some((n) => y.numeros.includes(n));
        const porCobrar = [x, y].filter((c) => c.estado === "POR_COBRAR");
        const conEvidencia = enComun || !!nota;
        const propuesta: OpcionDelDoble | null =
          porCobrar.length === 1 && conEvidencia ? (anulables.find((o) => o.borrar === porCobrar[0]!.id) ?? null) : null;
        const sinLaPropuesta = anulables.filter((o) => o.borrar !== propuesta?.borrar);
        out.push({
          tipo: "DOS_COMISIONES",
          clave,
          a,
          b,
          numeros: x.numeros.filter((n) => y.numeros.includes(n)),
          facturas: [],
          porque:
            `${x.partner} tiene dos comisiones de ${montoEnPalabras(x.monto, x.moneda)} en ${MESES_LARGOS[Number(x.fechaISO.slice(5, 7)) - 1]} de ${x.fechaISO.slice(0, 4)}: ` +
            `${comoSeVe(a)}${nombra(x)} y ${comoSeVe(b)}${nombra(y)}.` +
            (nota
              ? ` La nota de crédito ${nota.numero} (${fecha(nota.fechaISO)}, ${montoEnPalabras(nota.neto, nota.moneda)}) es del mismo cliente y por el mismo monto: anula una de las facturas.`
              : "") +
            (propuesta
              ? " Parece la misma comisión dos veces: Nexus propone anular la por cobrar, porque la plata que entró es la que vale."
              : porCobrar.length === 1
                ? " No nombran una factura en común ni hay una nota de crédito: pueden ser dos comisiones de verdad, y Nexus no sabe cuál sobra."
                : " Las dos están igual: Nexus no sabe cuál sobra."),
          propuesta,
          opciones: [...(propuesta ? [propuesta] : []), ...sinLaPropuesta, { decision: "SON_DISTINTAS", borrar: null, texto: "Son distintas" }],
        });
      }
    }
  }
  return out.map(sinLosConservados).sort((p, q) => p.a.fechaISO.localeCompare(q.a.fechaISO) || p.clave.localeCompare(q.clave));
}

/** Una decisión ya tomada sobre un par, como la guarda RevisionDeFinanzas. */
export interface DecisionTomada {
  clave: string;
  decision: string;
  /** El id del registro que se borró (de su copia), o null. */
  borradoId: string | null;
}

/** Los ids de una clave de par: `comision:A|ingreso:B` o `comisiones:A|B`. */
export function idsDeLaClave(clave: string): string[] {
  return clave
    .replace(/^comisiones:/, "")
    .split("|")
    .map((p) => p.replace(/^(comision|ingreso):/, ""))
    .filter(Boolean);
}

/** Los registros que una decisión eligió conservar: los del par menos el borrado. «Son distintas» no conserva nada. */
export function conservadosDe(decisiones: readonly DecisionTomada[]): Set<string> {
  const out = new Set<string>();
  for (const d of decisiones) {
    if (d.decision === "SON_DISTINTAS" || !d.borradoId) continue;
    for (const id of idsDeLaClave(d.clave)) if (id !== d.borradoId) out.add(id);
  }
  return out;
}

/**
 * La clase que el clic le confirma a las facturas del par, o null si no les confirma ninguna. Solo COMISION_E_INGRESO:
 * elegir qué registro queda es decir qué es esa plata.
 */
export function claseQueConfirma(decision: DecisionDeDoble): "NO_ES_VENTA" | "COMISION" | null {
  if (decision === "QUEDA_EL_INGRESO") return "NO_ES_VENTA";
  if (decision === "QUEDA_LA_COMISION") return "COMISION";
  return null;
}

/**
 * La opción elegida, si es una del par tal como está hoy: el clic llega con lo que la persona vio, y si el par cambió
 * (se borró un lado, se editó un número o un monto) no se aplica.
 */
export function opcionDelPar(par: DobleParaRevisar, decision: DecisionDeDoble, borrar: string | null): OpcionDelDoble | null {
  return par.opciones.find((o) => o.decision === decision && o.borrar === borrar) ?? null;
}
