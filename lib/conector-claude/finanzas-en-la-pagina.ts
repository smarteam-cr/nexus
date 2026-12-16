/**
 * lib/conector-claude/finanzas-en-la-pagina.ts — lo que la pestaña «Finanzas» de la página del conector
 * (app/(shell)/claude-connector/finance) dice de cada herramienta de Finanzas: qué responde y cómo se le pregunta. PURO.
 *
 * Las preguntas salen de docs/conector-finanzas-preguntas.md: las de lectura se corrieron contra producción en solo
 * lectura; las de las tres escrituras, no (las prueban las pruebas de integración). La prueba (./como-funciona.test.ts)
 * falla si una herramienta de Finanzas no está acá, si se nombra una que no existe, si una que escribe no está marcada
 * (o al revés) o si una pregunta no está en ese documento.
 *
 * Quién ve cada una NO se escribe acá: la página muestra solo las que la persona ve en Claude (`veLaHerramienta`, la
 * misma regla de la ruta MCP), con el permiso que dice su definición.
 */
import type { IconoInformativo } from "@/lib/ui/iconos-informativos";
import type { GuardaDeFinanzas } from "./finanzas-guardas";

/** Los bloques de las que solo leen, en el orden del documento de las preguntas. */
export const AREAS_DE_FINANZAS = [
  { clave: "cobranza", titulo: "Facturación y cobranza" },
  { clave: "bancos", titulo: "Bancos y flujo" },
  { clave: "mes", titulo: "El mes, los gastos y el crecimiento" },
  { clave: "revision", titulo: "Revisión y pendientes" },
] as const;

export type AreaDeFinanzas = (typeof AREAS_DE_FINANZAS)[number]["clave"];

export interface HerramientaDeFinanzasEnLaPagina {
  /** Como la ve Claude. */
  nombre: string;
  titulo: string;
  icono: IconoInformativo;
  /** Qué responde (o qué guarda), en palabras de Finanzas. */
  responde: string;
  /** Dos o tres, tal como están en docs/conector-finanzas-preguntas.md. */
  preguntas: readonly string[];
  /** Las que solo leen: en qué bloque van. */
  area?: AreaDeFinanzas;
  /** Guarda en Nexus: va marcada `escribe: true` y Claude pide aprobación antes. */
  escribe?: boolean;
}

export const FINANZAS_EN_LA_PAGINA: readonly HerramientaDeFinanzasEnLaPagina[] = [
  {
    nombre: "finanzas_cobros",
    titulo: "Qué facturar y qué cobrar",
    icono: "lista",
    area: "cobranza",
    responde:
      "Lo que toca facturar esta quincena o hasta un día, las facturas por cobrar con lo vencido, quién nos debe y desde cuándo, y las cuentas marcadas incobrables. Son los números de Cobranza; si hay facturas que ninguna cuota explica y siguen sin pagar, te lo avisa aparte, cliente por cliente.",
    preguntas: ["¿Qué tengo que facturar esta quincena?", "¿Cuánto hay por cobrar y cuánto está vencido?", "¿Quién nos debe y desde cuándo?"],
  },
  {
    nombre: "finanzas_cuenta",
    titulo: "El estado de cuenta de un cliente",
    icono: "libro",
    area: "cobranza",
    responde:
      "Sus servicios y cuotas, las facturas con sus pagos, lo vencido, cuánto tarda en pagar, sus licencias, su ingreso de Smarteam (y, con el permiso de la Caja, cuánto pesa en el total) y cuánto deja en comisiones de HubSpot. Si las cuotas y las facturas no coinciden, te lo avisa y te dice qué revisar.",
    preguntas: [
      "¿Cuándo fue lo último que le facturamos a kölbi y cuánto nos debe?",
      "¿Cuánto tarda en pagar Electrocaribe y qué le falta facturar?",
      "¿Cuánto pesa kölbi en nuestros ingresos y cuánto nos deja en comisiones de HubSpot?",
    ],
  },
  {
    nombre: "finanzas_facturas",
    titulo: "Buscar una factura",
    icono: "buscar",
    area: "cobranza",
    responde: "Por número, por cliente o por monto (primero la que calza al centavo), con su estado y sus pagos.",
    preguntas: ["¿De quién es la FAC/2026/0398?", "¿Hay una factura de US$2.812,50?", "¿Qué facturas de RC Inmobiliaria siguen sin pagar?"],
  },
  {
    nombre: "finanzas_vendido_sin_facturar",
    titulo: "Lo vendido que no se está facturando",
    icono: "lista-con-marcas",
    area: "cobranza",
    responde:
      "Las ventas ganadas en HubSpot sin un servicio de Cobranza que las cobre, y lo recurrente vendido que no se volvió un servicio. Son las listas de Pendientes.",
    preguntas: ["¿Qué vendimos que no estamos facturando?", "¿Qué le vendimos a kölbi que no se está facturando?"],
  },
  {
    nombre: "finanzas_bancos",
    titulo: "Los saldos y los movimientos",
    icono: "candado",
    area: "bancos",
    responde:
      "El saldo de cada cuenta de Mercury, BAC y BCR, hoy o a una fecha, en colones y en dólares, y los movimientos de un mes, cada uno marcado: pago de un cliente, traslado entre cuentas propias, pago nuestro o intereses.",
    preguntas: ["¿Cuánto hay en los bancos hoy?", "¿Cuánto teníamos al 1 de enero?", "¿Qué movimientos tuvo Mercury en noviembre?"],
  },
  {
    nombre: "finanzas_flujo",
    titulo: "El flujo de las próximas semanas",
    icono: "pulso",
    area: "bancos",
    responde:
      "Lo que entra y sale por quincena, lo libre al final y el primer faltante; los pagos que vienen, con su día, y los cobros esperados, con los contra entrega aparte. Es «Dónde está la plata».",
    preguntas: [
      "¿Nos alcanza la plata las próximas seis semanas?",
      "¿Qué pagos vienen esta semana?",
      "¿Qué cobros esperamos de aquí a fin de enero?",
    ],
  },
  {
    nombre: "finanzas_mes",
    titulo: "Cómo va o cómo cerró un mes",
    icono: "medidor",
    area: "mes",
    responde:
      "Facturado, cobrado, el gasto, el piso y si lo cubre, lo que pasó a Smart Agro, si el mes está cerrado y el tipo de cambio. Es el Punto de equilibrio.",
    preguntas: ["¿Cómo cerró noviembre?", "¿Cómo va diciembre? ¿Cubrimos el piso?", "¿A cuánto estuvo el dólar en marzo?"],
  },
  {
    nombre: "finanzas_crecimiento",
    titulo: "El crecimiento",
    icono: "capas",
    area: "mes",
    responde:
      "El ingreso de Smarteam del año (servicio facturado más comisiones, sin licencias), el ingreso recurrente por tipo, lo vendido contra lo facturado, los clientes nuevos (y qué ventas no dicen si lo eran, para corregirlas en HubSpot), lo comprometido del año que viene con y sin kölbi, cuánto del ingreso se lleva cada cliente y cómo vamos con la meta del año (y en qué se diferencia del ingreso).",
    preguntas: [
      "¿Cuánto tenemos comprometido para 2027, con y sin kölbi?",
      "¿Qué tan concentrados estamos en pocos clientes?",
      "¿Qué ventas no dicen si el cliente era nuevo?",
    ],
  },
  {
    nombre: "finanzas_gastos",
    titulo: "Los gastos",
    icono: "lista",
    area: "mes",
    responde:
      "Los gastos de un mes o de un rango, por categoría y por proveedor, contra los meses anteriores. La planilla va siempre sumada, sin el salario de nadie (por plataforma, en «La planilla»).",
    preguntas: [
      "¿En qué se nos fue la plata en noviembre?",
      "¿Cuánto gastamos de septiembre a noviembre, mes a mes?",
      "¿Cuánto subió el gasto de diciembre contra noviembre?",
    ],
  },
  {
    nombre: "finanzas_planilla",
    titulo: "La planilla",
    icono: "libro",
    area: "mes",
    responde: "Lo que se pagó de planilla por Ontop y por Deel, mes a mes, con los cargos de cada plataforma.",
    preguntas: ["¿Cuánto pagamos de planilla por Ontop y por Deel?", "¿Cuánto llevamos pagado de planilla desde octubre?"],
  },
  {
    nombre: "finanzas_licencias",
    titulo: "Las licencias que revendemos",
    icono: "capas",
    area: "mes",
    responde:
      "Los contratos de licencias, con su cliente y su parte de servicio, y los pagos a HubSpot del año. El monto de cada contrato y el cliente de cada pago, solo para dirección.",
    preguntas: [
      "¿Qué licencias revendemos y cuánto le pagamos a HubSpot?",
      "¿Cuánto le pagamos a HubSpot este año por las licencias que revendemos?",
    ],
  },
  {
    nombre: "finanzas_revision",
    titulo: "Lo de hoy y lo que no cuadra",
    icono: "ojo",
    area: "revision",
    responde:
      "Lo que te toca hoy y esta semana y cuántos hay en cada lista de Pendientes; las facturas que ninguna cuota explica, los cobros sin factura, las notas de crédito sueltas, lo contado dos veces y las facturas pagadas sin el día del pago, cada cosa con qué hacer y quién la resuelve. Se corrige en Pendientes y en Conciliación.",
    preguntas: ["¿Qué me toca hoy en Finanzas?", "¿Qué no cuadra en Finanzas?", "¿Qué facturas no tienen cuota y qué hago con ellas?"],
  },
  {
    nombre: "finanzas_marcar_incobrable",
    titulo: "Marcar una cuenta incobrable",
    icono: "escudo",
    escribe: true,
    responde:
      "Con el motivo, firmada a tu nombre: la cuenta sale de lo por cobrar, de la caja y de lo comprometido, y su monto va aparte, en «Incobrable». Se deshace igual, o desde la cuenta en Cobranza.",
    preguntas: [
      "Marca como incobrable la cuenta de [cliente]: cerró operaciones y no va a pagar.",
      "Quítale la marca de incobrable a [cliente]: llegamos a un arreglo de pago.",
    ],
  },
  {
    nombre: "finanzas_registrar_extracto_bcr",
    titulo: "Registrar el extracto del BCR",
    icono: "libro",
    escribe: true,
    responde:
      "Los movimientos de un mes de una cuenta del BCR y su saldo final, con los traslados entre cuentas propias marcados. Si el saldo final no cuadra con el inicial más los movimientos, te dice la diferencia y no guarda nada.",
    preguntas: [
      "Registra el extracto del BCR en colones de noviembre: te pego los movimientos y el saldo final.",
      "Este es el extracto del BCR en dólares de octubre; marca los traslados a Mercury.",
    ],
  },
  {
    nombre: "finanzas_cargar_saldo",
    titulo: "Cargar el saldo de un banco",
    icono: "nota",
    escribe: true,
    responde:
      "El saldo de una cuenta del BCR o del BAC en un día que ya pasó, firmado a tu nombre. Si ese día ya tenía otro saldo, te lo muestra y no lo cambia hasta que digas que lo reemplace. Los de Mercury no: los trae la copia diaria.",
    preguntas: [
      "Carga el saldo del BAC en dólares al 1 de enero: [monto].",
      "El 1 de enero el BCR en colones tenía [monto]; cárgalo como cifra provisional.",
    ],
  },
];

/** Quién puede usar una herramienta, por el permiso que pide (./finanzas-guardas.ts). Los Super Admin, siempre. */
export const QUIEN_LA_PUEDE_USAR: Record<GuardaDeFinanzas, string> = {
  cobranza: "quien tiene el permiso de Cobranza",
  cobranzaEditar: "quien tiene el permiso de editar Cobranza",
  caja: "quien tiene «Caja y pagos»",
  cajaEditar: "quien tiene el permiso de cargar los saldos de «Caja y pagos»",
  planilla: "quien tiene el permiso de la planilla",
  gastos: "quien tiene el permiso de Gastos",
};

/** «La usa quien tiene el permiso de editar Cobranza y los Super Admin.» */
export function quienLaPuedeUsar(g: GuardaDeFinanzas): string {
  return `La usa ${QUIEN_LA_PUEDE_USAR[g]} y los Super Admin.`;
}

/** Una herramienta que la persona ve en Claude, como la da el servidor (./finanzas-pestana-server.ts). */
export interface HerramientaQueVe {
  nombre: string;
  guarda: GuardaDeFinanzas;
  escribe: boolean;
}

export type HerramientaDeLaPestana = HerramientaDeFinanzasEnLaPagina & { real: HerramientaQueVe };

export interface LaPestanaDeFinanzas {
  /** Todas las suyas, en el orden de la página. */
  suyas: HerramientaDeLaPestana[];
  /** Las que solo leen, por bloque (sin bloques vacíos). */
  areas: { clave: AreaDeFinanzas; titulo: string; herramientas: HerramientaDeLaPestana[] }[];
  lecturas: HerramientaDeLaPestana[];
  /** Las que guardan: van aparte. Si escribe o no lo dice la definición, no esta página. */
  escrituras: HerramientaDeLaPestana[];
}

/**
 * Lo que muestra la pestaña a esta persona: SOLO las herramientas que ve en Claude. Sin ninguna, `null`: la página la
 * manda a «Cómo funciona».
 */
export function armarLaPestanaDeFinanzas(ve: readonly HerramientaQueVe[]): LaPestanaDeFinanzas | null {
  const porNombre = new Map(ve.map((h) => [h.nombre, h]));
  const suyas: HerramientaDeLaPestana[] = FINANZAS_EN_LA_PAGINA.flatMap((h) => {
    const real = porNombre.get(h.nombre);
    return real ? [{ ...h, real }] : [];
  });
  if (suyas.length === 0) return null;
  const lecturas = suyas.filter((h) => !h.real.escribe);
  const escrituras = suyas.filter((h) => h.real.escribe);
  const areas = AREAS_DE_FINANZAS.map((a) => ({ clave: a.clave, titulo: a.titulo, herramientas: lecturas.filter((h) => h.area === a.clave) })).filter(
    (a) => a.herramientas.length > 0,
  );
  return { suyas, areas, lecturas, escrituras };
}
