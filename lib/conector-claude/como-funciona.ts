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
    titulo: "Mapear procesos y dibujar sus diagramas",
    icono: "capas",
    texto:
      "Te dice qué procesos e intenciones de una cuenta tienen diagrama (el de hoy, el de cómo va a funcionar o los dos) y cuáles no. Para dibujar, pide el método de Nexus y lo sigue al pie de la letra: dos personas sacan el mismo diagrama, con el mismo estilo. Sirve igual para un cliente que para un proceso interno de Smarteam.",
    herramientas: ["procesos_e_intenciones", "metodo_de_diagramas"],
  },
  {
    titulo: "Generar con la IA de Nexus",
    icono: "varita",
    texto:
      "Lo mismo que el botón «Generar»: kickoff, diagnóstico, planificación, requerimiento técnico o entrega, con las reuniones elegidas y lo que Nexus sabe. Y con cualquier otra plantilla de «+ Nuevo artefacto» (plan de adopción, hoja de ruta, diseño de la integración, informe de avance…), crea el documento nuevo en el proyecto y lo genera. Tarda unos minutos y queda como borrador para revisar en Nexus. Si el documento ya existe, te pregunta antes de reescribirlo.",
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
      "Con el permiso de Cobranza (lo vendido sin facturar y la revisión, con el de editarla). Qué toca facturar esta quincena o mañana, qué facturas están por cobrar, quién nos debe y desde cuándo, las cuentas incobrables, el estado de cuenta de un cliente (servicios, cuotas, facturas con sus pagos, lo vencido, cuánto tarda en pagar, licencias y comisiones de aliados), buscar una factura por número, cliente o monto, y lo vendido que no se está facturando. Son los números de Cobranza y de Pendientes.",
    herramientas: ["finanzas_cobros", "finanzas_cuenta", "finanzas_facturas", "finanzas_vendido_sin_facturar"],
  },
  {
    titulo: "Bancos y saldos (Finanzas)",
    icono: "candado",
    texto:
      "Solo con el permiso de «Caja y pagos». El saldo de cada cuenta de Mercury, BAC y BCR, hoy o a una fecha, en colones y en dólares; los movimientos de un mes, cada uno marcado (pago de un cliente, traslado entre cuentas propias o pago nuestro); y el flujo de las próximas semanas: lo que entra y sale por quincena, los pagos de estas dos semanas, los cobros esperados (los contra entrega aparte) y las licencias de HubSpot con sus meses de crédito.",
    herramientas: ["finanzas_bancos", "finanzas_flujo"],
  },
  {
    titulo: "Revisar lo que no cuadra (Finanzas)",
    icono: "ojo",
    texto:
      "Solo con el permiso de editar Cobranza. Lo que te toca hoy y esta semana en Finanzas y cuántos hay en cada lista de Pendientes; cobros sin factura, notas de crédito que no rebajan ninguna factura, lo que parece contado o cobrado dos veces y las facturas pagadas sin el día del pago. Son las listas de Pendientes y Conciliación: ahí se corrige.",
    herramientas: ["finanzas_revision"],
  },
  {
    titulo: "El mes, el crecimiento y los gastos (Finanzas)",
    icono: "medidor",
    texto:
      "Solo con el permiso de «Caja y pagos» (los gastos, con el de Gastos; la planilla por persona, con el de la planilla). El resumen de un mes: facturado, cobrado, gasto, piso, comisiones de aliados, lo que pasó a Smart Agro, si está cerrado y el tipo de cambio. El ingreso recurrente por tipo, lo vendido contra lo facturado, lo comprometido del año que viene con y sin kölbi, la concentración por cliente, los gastos por categoría y por proveedor contra los meses anteriores, la planilla de Ontop y de Deel, y las licencias revendidas (el cliente de cada pago a HubSpot, solo para dirección).",
    herramientas: ["finanzas_mes", "finanzas_crecimiento", "finanzas_gastos", "finanzas_planilla", "finanzas_licencias"],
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
  {
    titulo: "Cargar el saldo de un banco (Finanzas)",
    icono: "libro",
    texto:
      "Solo con el permiso de cargar los saldos de «Caja y pagos». El saldo de una cuenta del BCR o del BAC en un día que ya pasó (el 1 de enero, por ejemplo), firmado a tu nombre. Si ese día ya tenía otro saldo, te lo muestra y no lo cambia hasta que digas que lo reemplace. Los de Mercury no: los trae la copia diaria.",
    herramientas: ["finanzas_cargar_saldo"],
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
