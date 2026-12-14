/**
 * lib/finanzas/clase-de-factura.ts — la clase de cada factura (plan «Finanzas sin diferencias», paso 4, 2026-12-13). PURO.
 *
 * En la copia no hay líneas de producto: una factura no dice sola si es servicio, licencia o comisión, y leer el detalle
 * de Odoo no la clasifica (`lib/cobranza/detalle-de-factura.ts`). La clase sale de lo que Nexus ya sabe de la cuenta,
 * en este orden (el primero que aplica gana):
 *
 *  1. Lo que confirmó una persona (`ClaseConfirmada`, con los botones de «Facturas por confirmar»).
 *  2. En cero → no es venta.
 *  3. El cliente es una sociedad de Smarteam (los alias de `SociedadPropia`) → no es venta: entre sociedades.
 *  4. Su número está en una comisión de aliado (`ComisionPartner.facturaAliado`, o escrito entero en su `concepto`) o en
 *     un ingreso variable (Cobranza › Ingresos variables: el MDF de un aliado, un reembolso; su referencia o su concepto)
 *     → por confirmar, con «Comisión» o «No es venta» en el primer botón y el porqué («Está en la comisión de B B
 *     Consultores de enero de 2026»). Esa plata ya la cargó una persona en otro lado, y Nexus propone y una persona
 *     confirma con un clic (Elías, 13 dic: «toda factura cuenta una vez»). Hasta entonces la de `facturaAliado` salía sola
 *     como comisión, y las demás (las cargadas desde las respuestas de Alex traen el número en el concepto, «Comisión ·
 *     factura FAC/2026/0202») contaban solo como servicio: US$24.026 de 2026 que con las facturas contaban dos veces.
 *  5. El cliente se llama como un aliado y la factura no está en ninguna comisión → por confirmar («¿comisión?»).
 *  6. Sin cuenta en Nexus → por confirmar. Si otra factura del mismo cliente en la fuente es de una comisión (o de un
 *     ingreso variable), la propuesta es esa: es lo dudoso, sin el número exacto.
 *  7. La cuenta tiene un contrato de licencia vigente en el mes de la factura y en su moneda → servicio + licencia, con
 *     la proporción del contrato (`parteDeServicioDe`).
 *  8. Lo demás → servicio.
 *
 * Un número se compara ENTERO (`numerosEnElTexto` + `normalizarNumero`): «INV-2» no es «INV-26» ni «FAC/2026/02021».
 *
 * Mientras nadie confirme, una factura por confirmar CUENTA COMO SERVICIO (`parteDeServicio` = 1) y se rotula: el total
 * del mes es verdad desde el primer día, y lo único pendiente es en qué línea va. La excepción es la de la regla 4: esa
 * plata ya está en una comisión o un ingreso variable, y cuenta dos veces hasta que alguien la confirme. Por eso hay que
 * confirmarlas antes de usar las facturas, e INV67 se pone en rojo si lo facturado ya sale de ellas.
 *
 * Una nota de crédito se clasifica con las mismas reglas y resta en la línea de su clase.
 */
import { normalizarTexto, sociedadPorTexto, type SociedadPropiaDTO } from "@/lib/sociedades/sociedades";
import { parteDeServicioDe, rigeEn, type LicenciaDeContrato } from "./licencias";

/** La clase con que cuenta una factura. */
export type ClaseDeFactura = "SERVICIO" | "SERVICIO_Y_LICENCIA" | "LICENCIA" | "COMISION" | "NO_ES_VENTA" | "POR_CONFIRMAR";

/** Lo que una persona puede confirmar con un clic (los cuatro botones). */
export type ClaseConfirmable = "SERVICIO" | "LICENCIA" | "COMISION" | "NO_ES_VENTA";
export const CLASES_CONFIRMABLES: readonly ClaseConfirmable[] = ["SERVICIO", "LICENCIA", "COMISION", "NO_ES_VENTA"];

export const NOMBRE_DE_LA_CLASE: Record<ClaseDeFactura, string> = {
  SERVICIO: "Servicio",
  SERVICIO_Y_LICENCIA: "Servicio + licencia",
  LICENCIA: "Licencia",
  COMISION: "Comisión",
  NO_ES_VENTA: "No es venta",
  POR_CONFIRMAR: "Por confirmar",
};

/** Por qué no es venta: lo decidió Nexus (en cero, entre sociedades) o una persona. */
export type MotivoNoEsVenta = "EN_CERO" | "ENTRE_SOCIEDADES" | "CONFIRMADO";

/** Por qué Nexus no la clasificó solo: sin cuenta, a un aliado, o su número ya está en una comisión o un ingreso variable. */
export type MotivoPorConfirmar = "SIN_CUENTA" | "A_UN_ALIADO" | "EN_UNA_COMISION" | "EN_INGRESO_VARIABLE";

export type FuenteDeFactura = "ODOO" | "MERCURY";

export interface FacturaParaClasificar {
  fuente: FuenteDeFactura;
  numero: string;
  /** `YYYY-MM` de la fecha de la factura: el mes en que rige la licencia. */
  periodo: string;
  moneda: string;
  /** Sin IVA, en la moneda de la factura. Solo se mira si es cero. */
  monto: number;
  cuentaId: string | null;
  /** El cliente como lo da la fuente («Smarteam Consultora LLC»). */
  nombreDelCliente: string;
  /** El cliente en la fuente (`claveDelCliente`): el contacto de Odoo o el cliente de Mercury. Null si no lo trae. */
  clienteClave: string | null;
}

export interface ClaseQueConfirmoUnaPersona {
  clase: ClaseConfirmable;
  por: string;
  /** ISO. */
  en: string;
}

export interface ContextoDeLasClases {
  sociedades: ReadonlyArray<Pick<SociedadPropiaDTO, "id" | "alias">>;
  /**
   * Los números de las facturas de las comisiones de aliado (`facturaAliado` y los escritos en el concepto), con
   * `normalizarNumero` → la comisión, para el porqué («la comisión de B B Consultores de enero de 2026»).
   */
  facturasDeComisiones: ReadonlyMap<string, string>;
  /**
   * Número → los aliados de las comisiones que lo nombran (`numerosYaCargados`). Opcional: sin él, el porqué no compara
   * el nombre de la factura con el del aliado.
   */
  aliadosDeLasComisiones?: ReadonlyMap<string, readonly string[]>;
  /** Los números de los ingresos variables (su referencia y los escritos en el concepto) → el ingreso, para el porqué. */
  facturasDeIngresosVariables: ReadonlyMap<string, string>;
  /** Los clientes (`claveDelCliente`) con alguna factura de una comisión o de un ingreso variable: la propuesta de lo dudoso. */
  clientesConComisiones: ReadonlySet<string>;
  clientesConIngresosVariables: ReadonlySet<string>;
  /** Los aliados (`PartnerComercial`), con su nombre para mostrar. */
  aliados: ReadonlyArray<{ nombre: string }>;
  licencias: ReadonlyArray<Pick<LicenciaDeContrato, "cuentaId" | "moneda" | "desde" | "hasta" | "montoContrato" | "montoServicio">>;
}

export interface Clasificacion {
  clase: ClaseDeFactura;
  /** La parte que es servicio de Smarteam (0 a 1). Por confirmar = 1: cuenta como servicio mientras nadie confirme. */
  parteDeServicio: number;
  /** Por qué tiene esa clase, en palabras de la pantalla. */
  porque: string;
  motivoNoEsVenta: MotivoNoEsVenta | null;
  motivoPorConfirmar: MotivoPorConfirmar | null;
  /** Lo que propone Nexus para una por confirmar: el botón que va primero. */
  propuesta: ClaseConfirmable | null;
  confirmada: ClaseQueConfirmoUnaPersona | null;
}

/** El número de una factura para compararlo: sin espacios y en mayúscula («fac/2026/0222 » = «FAC/2026/0222»). */
export function normalizarNumero(numero: string | null | undefined): string {
  return (numero ?? "").replace(/\s+/g, "").toUpperCase();
}

/** El cliente de una factura en su fuente, para juntar las facturas del mismo cliente: `ODOO:56`, `MERCURY:<id>`. */
export function claveDelCliente(fuente: FuenteDeFactura, id: string | number | null | undefined): string | null {
  return id === null || id === undefined || id === "" ? null : `${fuente}:${id}`;
}

// Las dos formas de número que hay (lib/cobranza/numero-factura.ts): Odoo `PREFIJO/AÑO/SECUENCIA` y Mercury `INV-N`
// o `INV-N-M`. Sin letras ni dígitos pegados a los lados: un número se toma entero o no se toma. La parte `-M` va pegada:
// en «INV-82 - 15 nov» el guion con espacios separa una fecha, no continúa el número (la revisión del 13 dic).
const NUMERO_EN_TEXTO = /(?<![\p{L}\p{N}])(?:[a-z]{2,6}\s*\/\s*\d{4}\s*\/\s*\d{3,}|inv\s*-\s*\d+(?:-\d+)*)(?![\p{L}\p{N}])/giu;

/**
 * Los números de factura escritos en un texto, enteros y con `normalizarNumero` («Comisión · factura FAC/2026/0202» →
 * FAC/2026/0202). Solo los que tienen la forma de Odoo o de Mercury: «15-feb» o «quincena 15-08» no son números.
 */
export function numerosEnElTexto(texto: string | null | undefined): string[] {
  return [...(texto ?? "").matchAll(NUMERO_EN_TEXTO)].map((m) => normalizarNumero(m[0]));
}

/** Las palabras de un nombre que sirven para compararlo: de 4 letras o más y que no son solo números. */
const palabrasDelNombre = (nombre: string) => normalizarTexto(nombre).split(" ").filter((p) => p.length >= 4 && !/^\d+$/.test(p));

/**
 * Si la factura es a un nombre que no comparte ninguna palabra con el de ningún aliado de las comisiones que la nombran,
 * el aviso para el porqué (INV-82: la factura es a «Navis One Lab LLC» y está en la comisión de Cooby). Vacío si alguno
 * coincide o si no hay a quién comparar.
 */
export function otroNombre(nombreDelCliente: string, aliados: readonly string[] | undefined): string {
  if (!aliados?.length || !nombreDelCliente.trim()) return "";
  const deLaFactura = new Set(palabrasDelNombre(nombreDelCliente));
  if (aliados.some((a) => palabrasDelNombre(a).some((p) => deLaFactura.has(p)))) return "";
  return ` Ojo: la factura es a ${nombreDelCliente} y la comisión es de ${[...new Set(aliados)].join(" y ")}; confirma que es la misma plata.`;
}

/** El aliado que nombra el cliente de la factura, palabra por palabra («HubSpot, Inc.» nombra a «HubSpot»). */
export function aliadoQueNombra(nombreDelCliente: string, aliados: ReadonlyArray<{ nombre: string }>): string | null {
  const texto = ` ${normalizarTexto(nombreDelCliente)} `;
  let mejor: { nombre: string; largo: number } | null = null;
  for (const a of aliados) {
    const clave = normalizarTexto(a.nombre);
    // Un nombre de tres letras o menos aparece en cualquier razón social: no alcanza para preguntar.
    if (clave.length < 4 || !texto.includes(` ${clave} `)) continue;
    if (!mejor || clave.length > mejor.largo) mejor = { nombre: a.nombre, largo: clave.length };
  }
  return mejor?.nombre ?? null;
}

const base = { motivoNoEsVenta: null, motivoPorConfirmar: null, propuesta: null, confirmada: null } as const;

function deLaPersona(c: ClaseQueConfirmoUnaPersona): Clasificacion {
  const parte = c.clase === "SERVICIO" ? 1 : 0;
  return {
    ...base,
    clase: c.clase,
    parteDeServicio: parte,
    porque: `Lo confirmó ${c.por}.`,
    motivoNoEsVenta: c.clase === "NO_ES_VENTA" ? "CONFIRMADO" : null,
    confirmada: c,
  };
}

/** La clase de una factura. Ver el orden en la cabecera. */
export function clasificarFactura(
  f: FacturaParaClasificar,
  ctx: ContextoDeLasClases,
  confirmada: ClaseQueConfirmoUnaPersona | null = null,
): Clasificacion {
  if (confirmada) return deLaPersona(confirmada);
  if (Math.round(f.monto * 100) === 0) {
    return { ...base, clase: "NO_ES_VENTA", parteDeServicio: 0, porque: "Está en cero.", motivoNoEsVenta: "EN_CERO" };
  }
  if (sociedadPorTexto([f.nombreDelCliente], ctx.sociedades)) {
    return {
      ...base,
      clase: "NO_ES_VENTA",
      parteDeServicio: 0,
      porque: "Es a una empresa de Smarteam: es entre sociedades.",
      motivoNoEsVenta: "ENTRE_SOCIEDADES",
    };
  }
  const numero = normalizarNumero(f.numero);
  const enIngreso = ctx.facturasDeIngresosVariables.get(numero);
  const enComision = ctx.facturasDeComisiones.get(numero);
  if (enIngreso !== undefined || enComision !== undefined) {
    // En los dos a la vez (Insider: su MDF también está en una comisión) es un doble de los datos: se dicen los dos y se
    // propone el ingreso variable, que una persona cargó como plata que no es venta.
    return {
      ...base,
      clase: "POR_CONFIRMAR",
      parteDeServicio: 1,
      porque:
        enIngreso !== undefined && enComision !== undefined
          ? `Está en ${enIngreso} y en ${enComision}: si es la misma plata, está cargada dos veces y sobra una; la factura no es venta.`
          : enIngreso !== undefined
            ? `Está en ${enIngreso}: si es la misma plata, no es venta.`
            : `Está en ${enComision}: si es la misma plata, es una comisión.${otroNombre(f.nombreDelCliente, ctx.aliadosDeLasComisiones?.get(numero))}`,
      motivoPorConfirmar: enIngreso !== undefined ? "EN_INGRESO_VARIABLE" : "EN_UNA_COMISION",
      propuesta: enIngreso !== undefined ? "NO_ES_VENTA" : "COMISION",
    };
  }
  const aliado = aliadoQueNombra(f.nombreDelCliente, ctx.aliados);
  if (aliado) {
    return {
      ...base,
      clase: "POR_CONFIRMAR",
      parteDeServicio: 1,
      porque: `Es a ${aliado}, un aliado, y no está en ninguna comisión: ¿es una comisión?`,
      motivoPorConfirmar: "A_UN_ALIADO",
      propuesta: "COMISION",
    };
  }
  if (!f.cuentaId) {
    const cliente = f.clienteClave;
    const deComision = !!cliente && ctx.clientesConComisiones.has(cliente);
    const deIngreso = !deComision && !!cliente && ctx.clientesConIngresosVariables.has(cliente);
    return {
      ...base,
      clase: "POR_CONFIRMAR",
      parteDeServicio: 1,
      porque: deComision
        ? `«${f.nombreDelCliente}» no tiene cuenta en Nexus y otra factura suya es de una comisión de aliado: ¿es una comisión?`
        : deIngreso
          ? `«${f.nombreDelCliente}» no tiene cuenta en Nexus y otra factura suya está en Ingresos variables: ¿no es venta?`
          : `«${f.nombreDelCliente}» no tiene cuenta en Nexus.`,
      motivoPorConfirmar: "SIN_CUENTA",
      propuesta: deComision ? "COMISION" : deIngreso ? "NO_ES_VENTA" : "SERVICIO",
    };
  }
  const licencia = ctx.licencias.find((l) => l.cuentaId === f.cuentaId && l.moneda === f.moneda && rigeEn(l, f.periodo));
  if (licencia) {
    const parte = parteDeServicioDe(licencia);
    return {
      ...base,
      clase: "SERVICIO_Y_LICENCIA",
      parteDeServicio: parte,
      porque: `La cuenta tiene un contrato de licencia en ${f.moneda}: ${Math.round(parte * 1000) / 10} % es servicio.`,
    };
  }
  return { ...base, clase: "SERVICIO", parteDeServicio: 1, porque: "La cuenta no tiene contrato de licencia." };
}

/**
 * Desde qué año lista Pendientes las facturas por confirmar. El año que se cierra sigue en la lista de enero a marzo:
 * el 4 de enero, las de diciembre que nadie confirmó todavía se pueden confirmar para cerrar el año (la revisión del
 * 13 dic: sin esto, el 1 de enero desaparecían y quedaban como servicio para siempre).
 */
export function desdeQueAnioLaLista(hoyISO: string): number {
  const anio = Number(hoyISO.slice(0, 4));
  return Number(hoyISO.slice(5, 7)) <= 3 ? anio - 1 : anio;
}

/**
 * Las propuestas que frenan el interruptor de la fuente de lo facturado (decisión 1 del plan «Finanzas para 2027»,
 * 2026-12-14): una factura por confirmar con propuesta «Comisión» o «No es venta». Con las facturas como fuente, la que
 * nadie confirma cuenta como venta mientras tanto: es la plata que se contaría dos veces (o que no es venta). Las de
 * propuesta «Servicio» no frenan: ya cuentan como lo que Nexus cree que son.
 */
export const frenaLaFuente = (propuesta: ClaseConfirmable | null) => propuesta === "COMISION" || propuesta === "NO_ES_VENTA";

/**
 * El primer año que el interruptor cuenta con las facturas. «Facturas por confirmar» mira el año en curso (y el anterior
 * hasta marzo), pero las que FRENAN el interruptor se listan desde este año: en mayo de 2027 una de 2026 con propuesta
 * «Comisión» sin confirmar seguiría contando como venta de 2026.
 */
export const PRIMER_ANIO_DE_LAS_FACTURAS = 2026;

export function propuestasQueFrenan(pendientes: ReadonlyArray<{ propuesta: ClaseConfirmable | null }>): { comision: number; noEsVenta: number; total: number } {
  const comision = pendientes.filter((p) => p.propuesta === "COMISION").length;
  const noEsVenta = pendientes.filter((p) => p.propuesta === "NO_ES_VENTA").length;
  return { comision, noEsVenta, total: comision + noEsVenta };
}

/** El porqué en palabras de la pantalla, o null si nada frena: lo dicen la ruta (409) y el cuadro del interruptor. */
export function porqueFrenaLaFuente(f: { comision: number; noEsVenta: number; total: number }): string | null {
  if (f.total === 0) return null;
  const partes = [
    f.comision ? `${f.comision} con propuesta «Comisión»` : null,
    f.noEsVenta ? `${f.noEsVenta} con propuesta «No es venta»` : null,
  ].filter(Boolean);
  return (
    `${f.total === 1 ? "Falta 1 factura" : `Faltan ${f.total} facturas`} por confirmar en Finanzas › Pendientes (${partes.join(" y ")}). ` +
    `Mientras nadie las confirme, con las facturas contarían como venta.`
  );
}

/** Una fila de «Facturas por confirmar» (Finanzas › Pendientes). */
export interface FacturaPorConfirmar {
  fuente: FuenteDeFactura;
  id: string;
  numero: string;
  cliente: string;
  esNota: boolean;
  fechaISO: string;
  moneda: string;
  /** Sin IVA, con signo, en la moneda de la factura. */
  neto: number;
  /** Lo que decidió Nexus antes de que una persona confirme (también en las ya confirmadas). */
  porque: string;
  motivo: MotivoPorConfirmar | null;
  propuesta: ClaseConfirmable | null;
  /** La clase que confirmó una persona (en las ya confirmadas). */
  confirmada: ClaseQueConfirmoUnaPersona | null;
}

/** Las clases que cuentan como venta (servicio o licencia). */
const CLASES_DE_VENTA: ReadonlySet<ClaseDeFactura> = new Set<ClaseDeFactura>(["SERVICIO", "SERVICIO_Y_LICENCIA", "LICENCIA"]);

/**
 * Las facturas que cuentan dos veces (INV67, «toda factura cuenta una vez»): cuentan como venta y su número está además
 * en una comisión o en un ingreso variable (`yaCargadas`: número → dónde). Una por confirmar cuenta como servicio
 * mientras nadie la confirme: es doble si lo facturado ya sale de las facturas (`contarLasPorConfirmar`); con las
 * cuotas, es lo que hay que confirmar antes del clic. `clasificarFactura` deja esas por confirmar (regla 4) con la
 * propuesta correcta; lo demás es una persona que la confirmó como venta, o una regla que se rompa.
 */
export function facturasQueCuentanDosVeces<T extends { numero: string; clasificacion: Pick<Clasificacion, "clase"> }>(
  docs: readonly T[],
  yaCargadas: ReadonlyMap<string, string>,
  { contarLasPorConfirmar }: { contarLasPorConfirmar: boolean },
): Array<T & { tambienEn: string; porConfirmar: boolean }> {
  const out: Array<T & { tambienEn: string; porConfirmar: boolean }> = [];
  for (const d of docs) {
    const donde = yaCargadas.get(normalizarNumero(d.numero));
    if (!donde) continue;
    const porConfirmar = d.clasificacion.clase === "POR_CONFIRMAR";
    if (CLASES_DE_VENTA.has(d.clasificacion.clase) || (porConfirmar && contarLasPorConfirmar)) out.push({ ...d, tambienEn: donde, porConfirmar });
  }
  return out;
}

/** Las cuatro líneas de lo facturado. Lo por confirmar va en servicio (y se cuenta aparte en `porConfirmar`). */
export interface LineasDeVenta {
  servicio: number;
  licencias: number;
  comisiones: number;
  noEsVenta: number;
}

export const LINEAS_EN_CERO: LineasDeVenta = { servicio: 0, licencias: 0, comisiones: 0, noEsVenta: 0 };

/** Cómo se reparte un monto de una factura entre las líneas, según su clase. */
export function repartirEnLineas(c: Pick<Clasificacion, "clase" | "parteDeServicio">, monto: number): LineasDeVenta {
  switch (c.clase) {
    case "NO_ES_VENTA":
      return { ...LINEAS_EN_CERO, noEsVenta: monto };
    case "COMISION":
      return { ...LINEAS_EN_CERO, comisiones: monto };
    case "LICENCIA":
      return { ...LINEAS_EN_CERO, licencias: monto };
    case "SERVICIO_Y_LICENCIA": {
      const servicio = Math.round(monto * c.parteDeServicio * 100) / 100;
      return { ...LINEAS_EN_CERO, servicio, licencias: Math.round((monto - servicio) * 100) / 100 };
    }
    default:
      return { ...LINEAS_EN_CERO, servicio: monto };
  }
}
