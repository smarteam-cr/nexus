/**
 * lib/conector-claude/como-funciona.ts — LO QUE EL CONECTOR SABE HACER, en palabras de Customer Success, para la pestaña
 * «Cómo funciona» de la página del conector (app/(shell)/claude-connector). PURO.
 *
 * Cada grupo nombra las herramientas que lo hacen. La prueba (./como-funciona.test.ts) lee las definiciones del conector
 * (`definir({ nombre: "…" })` en lib/conector-claude/*.ts) y falla si una herramienta no está en ningún grupo o si un
 * grupo nombra una que no existe: una herramienta nueva no puede quedar sin explicar, ni la página prometer una que se fue.
 *
 * La página lo pinta con la plantilla de las páginas informativas (components/pagina-informativa): los grupos que guardan
 * van juntos bajo «Guarda en Nexus, con tu aprobación», en ámbar, y cada grupo lleva su ícono.
 */
import type { IconoInformativo } from "@/lib/ui/iconos-informativos";

export interface LoQuePuedeHacer {
  titulo: string;
  /** El ícono de su tarjeta. */
  icono: IconoInformativo;
  texto: string;
  /** Los nombres de las herramientas que lo hacen, como los ve Claude. */
  herramientas: readonly string[];
  /** Guarda algo en Nexus: la herramienta va marcada como que escribe, y Claude te pide aprobación antes de usarla. */
  guarda?: boolean;
}

export const LO_QUE_PUEDE_HACER: readonly LoQuePuedeHacer[] = [
  {
    titulo: "Buscar tus cuentas",
    icono: "buscar",
    texto: "Encuentra la cuenta por su nombre o parte de él. Si hay más de una parecida, te pregunta cuál.",
    herramientas: ["buscar_cuenta"],
  },
  {
    titulo: "Leer lo que Nexus sabe de una cuenta",
    icono: "libro",
    texto:
      "La memoria de la cuenta, sus tareas abiertas, la preventa, los negocios y las personas, y sus documentos (handoff, kickoff, diagnóstico, cronograma, la propuesta…), con lo publicado y lo que el cliente respondió.",
    herramientas: ["memoria_de_la_cuenta", "tareas", "preventa", "negocios_y_personas", "documento"],
  },
  {
    titulo: "Leer sus reuniones",
    icono: "conversacion",
    texto:
      "Las reuniones que ya ocurrieron, con quién estaba y de qué trató cada una; las notas de varias a la vez (lo acordado, sin leer la transcripción); leer una entera, buscar algo dentro de todas y comprobar que una cita está en la reunión.",
    herramientas: ["reuniones", "notas_de_reuniones", "leer_reunion", "buscar_en_reuniones", "verificar_cita"],
  },
  {
    titulo: "Decirte cómo va un proyecto",
    icono: "pulso",
    texto:
      "La etapa y el estado en HubSpot, la salud, el avance y el atraso del cronograma, el cierre proyectado contra el prometido, la última reunión y la próxima sesión. De un proyecto, además, lo vendido (semanas, horas y casos de uso, sin montos) y qué documentos tienen contenido o se publicaron al cliente.",
    herramientas: ["estado_del_proyecto"],
  },
  {
    titulo: "Proponer qué reuniones usar y preguntarte",
    icono: "lista-con-marcas",
    texto:
      "Antes de armar un documento te muestra las reuniones candidatas (las del cliente aparte de las de puertas adentro, con su fecha y de qué trataron), marca las que propone y te pregunta «¿Uso estas o eliges otras?». Solo lee: decides tú.",
    // Lo hace con `reuniones` (en «Leer sus reuniones»): es cómo se le pide que trabaje (./atajos.ts), no una herramienta.
    herramientas: [],
  },
  {
    titulo: "Elegir reuniones para el contexto de un documento",
    icono: "capas",
    texto:
      "Suma o quita reuniones del «Contexto adicional» de un documento del proyecto, como lo harías en Nexus. Las reuniones no se borran: solo entran o salen de ese contexto.",
    herramientas: ["reuniones_al_contexto"],
    guarda: true,
  },
  {
    titulo: "Armar documentos con las plantillas y subirlos",
    icono: "subir-archivo",
    texto:
      "Trae una plantilla de Nexus, la llena con el contexto de la cuenta y te la muestra. Cuando le dices, la sube al proyecto como una versión de un documento: nunca pisa la anterior. Nexus la compara con la plantilla y te dice qué cambió y qué dato falta.",
    herramientas: ["plantillas", "leer_plantilla", "subir_documento"],
    guarda: true,
  },
  {
    titulo: "Generar con la IA de Nexus",
    icono: "varita",
    texto:
      "Lo mismo que el botón «Generar»: kickoff, diagnóstico, planificación, requerimiento técnico o entrega, con las reuniones elegidas y lo que Nexus sabe. Tarda unos minutos y queda como borrador para revisar en Nexus. Si el documento ya existe, te pregunta antes de reescribirlo.",
    herramientas: ["generar_documento"],
    guarda: true,
  },
  {
    titulo: "Dejar una nota en la cuenta",
    icono: "nota",
    texto: "Una nota en La cuenta › Notas, marcada como hecha por Claude. Solo en Nexus: nunca en HubSpot.",
    herramientas: ["nota_en_la_cuenta"],
    guarda: true,
  },
  // Finanzas (2026-12-15, ./finanzas-server.ts): cada una pide el permiso de su pantalla; quien no lo tiene no la ve.
  {
    titulo: "Facturación y cobranza (Finanzas)",
    icono: "lista",
    texto:
      "Solo con el permiso de Finanzas. Qué toca facturar esta quincena o mañana, qué facturas están por cobrar, quién nos debe y desde cuándo, lo último facturado a un cliente (con la parte de servicio y la de licencia), lo vendido que no se está facturando y las cuentas incobrables. Son los números de Cobranza y de Pendientes.",
    herramientas: ["finanzas_cobros", "finanzas_cuenta", "finanzas_vendido_sin_facturar", "finanzas_incobrables"],
  },
  {
    titulo: "Bancos y saldos (Finanzas)",
    icono: "candado",
    texto:
      "Solo con el permiso de «Caja y pagos». El saldo de cada cuenta de Mercury, BAC y BCR, hoy o a una fecha, en colones y en dólares, y los movimientos de un mes, cada uno marcado: pago de un cliente, traslado entre cuentas propias o pago nuestro.",
    herramientas: ["finanzas_bancos"],
  },
  {
    titulo: "Revisar lo que no cuadra (Finanzas)",
    icono: "ojo",
    texto:
      "Solo con el permiso de editar Cobranza. Cobros sin factura, notas de crédito que no rebajan ninguna factura, lo que parece contado o cobrado dos veces y las facturas pagadas sin el día del pago. Son las listas de Pendientes y Conciliación: ahí se corrige.",
    herramientas: ["finanzas_revision"],
  },
  {
    titulo: "Crecimiento, planilla y licencias (Finanzas)",
    icono: "medidor",
    texto:
      "Solo con el permiso de «Caja y pagos» (la planilla, con el de la planilla). El ingreso recurrente por tipo, lo vendido en el año y cuánto a clientes que ya lo eran, las comisiones de HubSpot, cómo va el punto de equilibrio este mes, la planilla de Ontop y de Deel, y las licencias revendidas con el cliente de cada pago.",
    herramientas: ["finanzas_crecimiento", "finanzas_planilla", "finanzas_licencias"],
  },
  {
    titulo: "Marcar una cuenta incobrable (Finanzas)",
    icono: "escudo",
    texto:
      "Solo con el permiso de editar Cobranza. Marca la cuenta con el motivo, firmada a tu nombre: sale de lo por cobrar y de lo comprometido y su monto va aparte. Se deshace igual, o desde la cuenta en Cobranza.",
    herramientas: ["finanzas_marcar_incobrable"],
    guarda: true,
  },
  {
    titulo: "Registrar el extracto del BCR (Finanzas)",
    icono: "libro",
    texto:
      "Solo con el permiso de cargar los saldos de «Caja y pagos». Los movimientos de un mes y el saldo final, con los traslados entre cuentas propias marcados. Si el saldo final no cuadra con el inicial más los movimientos, te dice la diferencia y no guarda nada.",
    herramientas: ["finanzas_registrar_extracto_bcr"],
    guarda: true,
  },
];

/**
 * Cuántas cuentas toca cada pedido: una. Toda herramienta que recibe una cuenta pide UNA y empieza por `laCuenta`
 * (./base-server.ts); ninguna junta dos cuentas en la misma respuesta. Si eso cambia, cambia esta cifra de la portada.
 * Las de Finanzas son la excepción a propósito: leen la cartera entera, como la pantalla de Cobranza, y solo las ve
 * quien tiene su permiso.
 */
export const CUENTAS_POR_PEDIDO = 1;

/** Las preguntas frecuentes de «Cómo te conectas»: la página y su esqueleto las leen de acá. */
export const PREGUNTAS_AL_CONECTARTE = {
  noAparece: "¿No aparece Nexus en Conectores?",
  cuentaPersonal: "¿Usas una cuenta personal de Claude?",
} as const;

/** La nota al lado del título «Cómo te conectas» (la página y su esqueleto). */
export const NOTA_DE_COMO_TE_CONECTAS = "Con tu cuenta de Claude de Smarteam:";

/** Todas las herramientas que nombra la página. */
export function herramientasExplicadas(): string[] {
  return LO_QUE_PUEDE_HACER.flatMap((g) => g.herramientas);
}
