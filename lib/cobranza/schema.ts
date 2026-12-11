/**
 * lib/cobranza/schema.ts
 *
 * Schemas Zod de las fronteras HTTP del módulo Cobranza + ESPEJOS client-safe de
 * los enums Prisma (arrays const — patrón lib/marketing/schema.ts) para que los
 * Client Components (selects, badges) no importen @prisma/client.
 */
import { z } from "zod";
import { FRECUENCIA_PARTNER_MIN, FRECUENCIA_PARTNER_MAX } from "./partners";
import { MOTIVO_REVERSION_MIN } from "./reversion-cobro";
import { MOTIVO_SIN_NUMERO_MAX, NUMERO_FACTURA_MAX } from "./numero-factura";
import { CATEGORIAS_INGRESO_NO_VENTA, REFERENCIA_EXTERNA_MAX } from "./ingresos-no-venta";
import { GASTO_RUBROS, GASTO_TIPOS } from "@/lib/finanzas/clases-de-gasto";

// ── Espejos client-safe de los enums (mantener en sync con prisma/schema.prisma) ──

export const COBRANZA_TIPOS_CUENTA = ["NACIONAL", "INTERNACIONAL"] as const;
export const COBRANZA_VIAS_COBRO = ["MERCURY", "ODOO", "OTRA"] as const;
export const COBRANZA_MONEDAS = ["CRC", "USD"] as const;
export const COBRANZA_TERMINOS_PAGO = ["ANTICIPADO", "VENCIDO"] as const;
export const COBRANZA_ESTADOS_CUENTA = [
  "PENDIENTE_DATOS",
  "PENDIENTE_CONTRATO",
  "ACTIVA",
  "CON_ATRASO",
  "SUSPENDIDA",
] as const;
export const COBRANZA_TIPOS_SERVICIO = [
  "SUSCRIPCION",
  "IMPLEMENTACION",
  "WEB",
  "SOPORTE",
  "CRM",
  "CONECTOR",
  "OTRO",
] as const;
export const COBRANZA_MODALIDADES = ["RECURRENTE", "PROYECTO"] as const;
export const COBRANZA_ESTADOS_SERVICIO = ["ACTIVO", "FINALIZADO", "PAUSADO"] as const;
export const COBRANZA_PLAN_TEMPLATES = [
  "PAREJO",
  "ENTRADA_Y_RESTO",
  "SUSCRIPCION",
  "PERSONALIZADO",
] as const;
export const COBRANZA_CUOTA_BASES = ["PORCENTAJE", "MONTO_FIJO"] as const;
export const COBRANZA_ESTADOS_COBRO = ["PROGRAMADO", "POR_COBRAR", "COBRADO", "SIN_DATO"] as const;
export const COBRANZA_TIPOS_ALERTA = [
  "COBRO_PROXIMO",
  "FACTURACION_ATRASADA",
  "COBRO_VENCIDO",
  "CUENTA_SIN_DATOS",
  "INCONSISTENCIA_CICLO",
  "ARRANQUE_CAMBIADO",
  "MONTOS_DESCUADRADOS",
  "PROMESA_INCUMPLIDA",
  "SYNC_ODOO_FALLIDO",
  "FACTURA_SIN_COBRO",
] as const;
/**
 * ⚠ Este espejo NO existia: el origen viajaba como `string` con un comentario, y el
 * comentario de queries.ts estaba desactualizado (le faltaba IMPORTACION, que son los 202
 * cobros de la base). Se crea al agregar ODOO para que el proximo valor no se pierda igual.
 */
export const COBRANZA_ORIGENES_COBRO = ["PLAN", "CATCH_UP", "MANUAL", "IMPORTACION", "ODOO"] as const;
/**
 * Con qué señal se emparejó un cliente de Odoo con una cuenta. Se guarda para poder
 * auditar DESPUÉS: si un día una factura aparece colgada de la cuenta equivocada, lo
 * primero que hay que saber es si el vínculo lo propuso el monto o lo eligió alguien.
 */
export const COBRANZA_ODOO_VIAS = ["CEDULA", "MONTO", "NOMBRE", "MANUAL"] as const;

export const COBRANZA_URGENCIAS = ["ALTA", "MEDIA", "BAJA"] as const;
export const COBRANZA_ALERTA_ESTADOS = ["ABIERTA", "VISTA", "RESUELTA", "DESCARTADA"] as const;
export const BITACORA_TIPOS = ["LLAMADA", "CORREO", "NOTA"] as const; // ACTUALIZACION_IA solo la escribe el sistema
export const COBRANZA_IMPORT_ESTADOS = ["BORRADOR", "EN_REVISION", "APLICADO", "DESCARTADO"] as const;
export const COBRANZA_IMPORT_FILA_ESTADOS = ["VALIDA", "REVISAR", "APLICADA", "OMITIDA"] as const;

// Labels legibles para la UI (tuteo/español operativo).
export const TIPO_CUENTA_LABEL: Record<string, string> = {
  NACIONAL: "Nacional",
  INTERNACIONAL: "Internacional",
};
export const ESTADO_CUENTA_LABEL: Record<string, string> = {
  PENDIENTE_DATOS: "Pendiente de datos",
  PENDIENTE_CONTRATO: "Pendiente de contrato",
  ACTIVA: "Activa",
  CON_ATRASO: "Con atraso",
  SUSPENDIDA: "Suspendida",
};
export const TIPO_SERVICIO_LABEL: Record<string, string> = {
  SUSCRIPCION: "Suscripción",
  IMPLEMENTACION: "Implementación",
  WEB: "Web",
  SOPORTE: "Soporte",
  CRM: "CRM",
  CONECTOR: "Conector",
  OTRO: "Otro",
};
export const PLAN_TEMPLATE_LABEL: Record<string, string> = {
  PAREJO: "Cuotas parejas",
  ENTRADA_Y_RESTO: "Entrada + resto",
  SUSCRIPCION: "Suscripción mensual",
  PERSONALIZADO: "Personalizado",
};
// Ejemplo corto y concreto por plantilla (voseo) — plata real de la sesión con Alex.
export const PLAN_TEMPLATE_HELP: Record<string, string> = {
  PAREJO: "Ej.: $4.000 en 4 cuotas de $1.000, una por mes.",
  ENTRADA_Y_RESTO: "Ej.: paga $3.000 de entrada y después $500 × 4.",
  SUSCRIPCION: "El monto total se interpreta como monto mensual; el horizonte de cobros se extiende solo en cada corte.",
  PERSONALIZADO:
    "Ej.: 70% de entrada por descuento y 30% al terminar la implementación (caso Actividad). Cada cuota puede llevar su fecha (meses salteados o varias en un mes, como 4 pagos semanales de 25%) y marcarse contra entrega: no se vence hasta que se confirme la entrega.",
};
export const ESTADO_COBRO_LABEL: Record<string, string> = {
  PROGRAMADO: "Programado",
  POR_COBRAR: "Por cobrar",
  COBRADO: "Cobrado",
  SIN_DATO: "Sin dato",
};
export const TIPO_ALERTA_LABEL: Record<string, string> = {
  COBRO_PROXIMO: "Falta facturar",
  FACTURACION_ATRASADA: "Facturación atrasada",
  COBRO_VENCIDO: "Cobro vencido",
  CUENTA_SIN_DATOS: "Cuenta sin datos",
  INCONSISTENCIA_CICLO: "Inconsistencia de ciclo",
  ARRANQUE_CAMBIADO: "Arranque cambiado",
  MONTOS_DESCUADRADOS: "Montos descuadrados",
  PROMESA_INCUMPLIDA: "Promesa incumplida",
};
export const IMPORT_ESTADO_LABEL: Record<string, string> = {
  BORRADOR: "Borrador",
  EN_REVISION: "En revisión",
  APLICADO: "Aplicado",
  DESCARTADO: "Descartado",
};
export const IMPORT_FILA_ESTADO_LABEL: Record<string, string> = {
  VALIDA: "Válida",
  REVISAR: "Revisar",
  APLICADA: "Aplicada",
  OMITIDA: "Omitida",
};

// ── Zod: fronteras HTTP ─────────────────────────────────────────────────────────

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha inválida (esperado YYYY-MM-DD)");
// isoDate valida el FORMATO; este refine valida que la fecha EXISTA de verdad
// (2026-02-30 pasa el regex pero no es un día real) — roundtrip UTC.
const isoDateReal = isoDate.refine((s) => {
  const d = new Date(`${s}T00:00:00.000Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}, "Fecha inexistente");
/**
 * El id de una fila de Nexus. **NO usar `idDeBase`.**
 *
 * ⚠ El schema de Prisma declara `@default(cuid())` en todas partes, pero eso solo rige para
 * las filas que CREÓ la app. Las 14 personas más viejas de `TeamMember` entraron por siembra
 * con UUID —el de Elías es `58d8027e-d4c9-4c55-bbf0-ffa70341085d`— y `.cuid()` las rechazaba
 * con el mensaje en inglés **"Invalid cuid"**: literalmente el error que veía Alexander al
 * intentar guardar un salario. Para las 6 personas con id cuid la misma pantalla funcionaba,
 * y por eso el bug parecía intermitente y sin patrón.
 *
 * ⚠ Y el formato nunca fue una protección real: quien recibe el id lo BUSCA en la base
 * (`if (!persona) throw …`), que es la única validación que decide algo. Validar la forma
 * solo podía producir falsos negativos sobre datos legítimos — que es exactamente lo que hizo.
 *
 * Acepta cuid (`cmrhe8jxd0016m4ii354vkufa`) y uuid (con guiones). Ver `ids-de-base.test.ts`.
 */
export const idDeBase = z
  .string()
  .trim()
  .regex(/^[A-Za-z0-9_-]{1,64}$/, "Id inválido");

const monto = z.number().positive("El monto debe ser positivo").multipleOf(0.01, "Máximo 2 decimales");
// Dominio ya NORMALIZADO (lowercase, sin @, sin protocolo — lo normaliza import-core).
const dominio = z
  .string()
  .regex(/^[a-z0-9][a-z0-9.-]*\.[a-z]{2,}$/, "Dominio inválido (esperado ej. empresa.com)");

export const cuentaCreateSchema = z.object({
  clientId: idDeBase,
  tipo: z.enum(COBRANZA_TIPOS_CUENTA).default("NACIONAL"),
  // ⚠ Sin default (2026-09-29): si no viene, la propone la clasificación —nacional → Odoo, internacional →
  // Mercury— en `viaDeLaCuentaNueva` (via-por-tipo.ts). Con `.default("ODOO")` toda internacional nacía en Odoo.
  viaCobro: z.enum(COBRANZA_VIAS_COBRO).optional(),
  moneda: z.enum(COBRANZA_MONEDAS).default("CRC"),
  terminosPago: z.enum(COBRANZA_TERMINOS_PAGO).default("ANTICIPADO"),
  diaCobroAncla: z.number().int().min(1).max(31).nullish(),
  // Días de crédito tras facturar (Reloj 2 del semáforo). Vacío = default global
  // (DEFAULT_CREDITO_DIAS en engine.ts). Rango 1-365 para que Colby (90) entre cómodo.
  creditoDias: z.number().int().min(1).max(365).nullish(),
  notas: z.string().max(4000).nullish(),
});

export const cuentaPatchSchema = z
  .object({
    tipo: z.enum(COBRANZA_TIPOS_CUENTA),
    viaCobro: z.enum(COBRANZA_VIAS_COBRO),
    moneda: z.enum(COBRANZA_MONEDAS),
    terminosPago: z.enum(COBRANZA_TERMINOS_PAGO),
    diaCobroAncla: z.number().int().min(1).max(31).nullable(),
    creditoDias: z.number().int().min(1).max(365).nullable(),
    estadoCuenta: z.enum(COBRANZA_ESTADOS_CUENTA),
    excluidaOperacion: z.boolean(),
    responsableCobroTerceros: z.string().max(500).nullable(),
    correoCobro: z.string().email("Correo inválido").max(200).nullable(),
    // Identidad legal (distinta del nombre comercial) — ver DECISIONS.md.
    razonSocial: z.string().max(200).nullable(),
    cedulaJuridica: z.string().max(200).nullable(),
    notas: z.string().max(4000).nullable(),
    // ⭐ El nombre de la EMPRESA (`Client.name`), no una columna de la cuenta (2026-09-29): Finanzas lo corrige
    // desde la ficha de la cuenta. `updateCuenta` lo saca del resto y lo escribe por su propio camino, con su regla
    // (lib/cobranza/nombre-de-empresa.ts) y su línea en la bitácora.
    nombre: z
      .string()
      .trim()
      .min(2, "Escribe el nombre de la empresa (al menos dos letras)")
      .max(200, "El nombre es demasiado largo (máximo 200 letras)"),
  })
  .partial();

export const servicioCreateSchema = z.object({
  tipoServicio: z.enum(COBRANZA_TIPOS_SERVICIO),
  modalidad: z.enum(COBRANZA_MODALIDADES),
  montoTotal: monto,
  moneda: z.enum(COBRANZA_MONEDAS),
  fechaInicioFacturacion: isoDate.nullish(), // sin valor + projectId → se lee del anchor
  duracionMeses: z.number().int().min(1).max(120).nullish(),
  projectId: idDeBase.nullish(),
  descripcion: z.string().max(500).nullish(),
  // El contrato recurrente (2026-11-13, lib/cobranza/contratos.ts): no mueve cuotas, avisa a Customer Success.
  contratoFin: isoDate.nullish(),
  contratoRenovacion: z.enum(["automatica", "manual", "no-renueva"]).nullish(),
});

export const servicioPatchSchema = z
  .object({
    tipoServicio: z.enum(COBRANZA_TIPOS_SERVICIO),
    modalidad: z.enum(COBRANZA_MODALIDADES),
    montoTotal: monto,
    moneda: z.enum(COBRANZA_MONEDAS),
    fechaInicioFacturacion: isoDate.nullable(),
    duracionMeses: z.number().int().min(1).max(120).nullable(),
    projectId: idDeBase.nullable(),
    estado: z.enum(COBRANZA_ESTADOS_SERVICIO),
    descripcion: z.string().max(500).nullable(),
    contratoFin: isoDate.nullable(),
    contratoRenovacion: z.enum(["automatica", "manual", "no-renueva"]).nullable(),
  })
  .partial();

// ── Seguimiento (2026-11-13): responsables, descartes, conectores y paso a producción ──

const correo = z.string().trim().toLowerCase().email().max(200);

/** Una venta ganada sin cobro: reasignarla, descartarla con una razón o devolverla a la lista. Una cosa por vez. */
export const ventaSeguimientoSchema = z.union([
  z.strictObject({ responsable: correo.nullable() }),
  z.strictObject({ descartar: z.string().trim().min(5, "Escribe la razón (al menos 5 letras).").max(300) }),
  z.strictObject({ devolver: z.literal(true) }),
]);

/** Confirmar (true) o deshacer (false) la desactivación de un conector en mora. */
export const desactivacionSchema = z.strictObject({ desactivar: z.boolean() });

/** Los responsables de un proyecto. null = el por defecto. */
export const responsablesProyectoSchema = z
  .strictObject({ confirma: correo.nullable(), cobra: correo.nullable() })
  .partial()
  .refine((v) => v.confirma !== undefined || v.cobra !== undefined, "Nada que guardar.");

/** El paso a producción: el día (no puede ser futuro: se confirma lo que ya pasó), o null para deshacerlo. */
export const pasoAProduccionSchema = z.strictObject({ desde: isoDate.nullable() });

const cuotaPlanSchema = z.object({
  orden: z.number().int().min(1),
  base: z.enum(COBRANZA_CUOTA_BASES),
  valor: z.number().positive(),
  offsetMeses: z.number().int().min(0).max(120),
  descripcion: z.string().max(300).nullish(),
  /** El día de la cuota en el calendario: manda sobre `offsetMeses` (meses salteados, varias en un mes). */
  fecha: isoDateReal.nullish(),
  /** Se paga contra entrega: no se vence por el paso del tiempo. */
  contraEntrega: z.boolean().optional(),
});

/**
 * PUT del plan activo. Refinamientos por template:
 *  - PAREJO: numCuotas ≥ 1 O el servicio tiene duracionMeses (eso se valida en la
 *    mutación, que ve el servicio).
 *  - ENTRADA_Y_RESTO: exige cuota orden 1 PORCENTAJE 0<valor<100 + numCuotas ≥ 1.
 *  - PERSONALIZADO: cuotas no vacías, órdenes únicos.
 *  - SUSCRIPCION: sin requisitos extra (montoTotal = mensual).
 */
export const planPutSchema = z
  .object({
    template: z.enum(COBRANZA_PLAN_TEMPLATES),
    numCuotas: z.number().int().min(1).max(120).nullish(),
    cuotas: z.array(cuotaPlanSchema).max(60).default([]),
    notas: z.string().max(2000).nullish(),
  })
  .superRefine((val, ctx) => {
    if (val.template === "ENTRADA_Y_RESTO") {
      const entrada = val.cuotas.find((c) => c.orden === 1);
      if (!entrada || entrada.base !== "PORCENTAJE" || entrada.valor <= 0 || entrada.valor >= 100) {
        ctx.addIssue({
          code: "custom",
          message: "Entrada + resto necesita una cuota 1 de tipo porcentaje entre 0 y 100.",
          path: ["cuotas"],
        });
      }
      if (!val.numCuotas) {
        ctx.addIssue({ code: "custom", message: "Indica en cuántas cuotas va el resto.", path: ["numCuotas"] });
      }
    }
    if (val.template === "PERSONALIZADO") {
      if (val.cuotas.length === 0) {
        ctx.addIssue({ code: "custom", message: "Personalizado necesita al menos una cuota.", path: ["cuotas"] });
      }
      const ordenes = val.cuotas.map((c) => c.orden);
      if (new Set(ordenes).size !== ordenes.length) {
        ctx.addIssue({ code: "custom", message: "Los órdenes de cuota deben ser únicos.", path: ["cuotas"] });
      }
    }
  });

/**
 * PATCH de un cobro. fechaProgramada/monto solo se aceptan si el cobro está
 * PROGRAMADO (lo valida la mutación, que ve el estado actual). COBRADO exige
 * confirmación (la mutación setea confirmadoPor desde el guard — INV3). Salir de
 * COBRADO exige `reversion.motivo` (lo valida la mutación, que ve el estado actual).
 * Marcar facturado exige `numeroFactura` o `sinNumeroFacturaMotivo` (lo valida la mutación con
 * lib/cobranza/numero-factura.ts: depende de si el cobro ya tenía fecha de emisión).
 */
/** Mandar un proyecto de cobro a la papelera (lib/cobranza/papelera.ts): siempre con el porqué. */
export const papeleraPostSchema = z.strictObject({
  motivo: z.string().trim().min(10, "Cuenta por qué se va (al menos 10 caracteres).").max(1000),
});

/** La entrega de un cobro contra entrega (lib/cobranza/entrega.ts). */
export const entregaCobroSchema = z
  .strictObject({ entregadoEn: isoDateReal.nullable(), contraEntrega: z.boolean() })
  .partial()
  .refine((v) => v.entregadoEn !== undefined || v.contraEntrega !== undefined, "Nada que guardar.");

export const cobroPatchSchema = z
  .object({
    estado: z.enum(COBRANZA_ESTADOS_COBRO),
    fechaProgramada: isoDate,
    monto,
    fechaEmision: isoDate.nullable(),
    fechaCobro: isoDate.nullable(),
    // ReconciliationPort v1: número de depósito o transferencia al confirmar COBRADO. El de la
    // factura ya no va acá: va en `numeroFactura`, al marcar facturado.
    referenciaExterna: z.string().max(200).nullable(),
    /* El número de la factura. Se normaliza en la mutación («INV - 40» → «INV-40»); el tope va sobre
       lo tecleado, con holgura para los espacios que la normalización quita. */
    numeroFactura: z.string().trim().max(NUMERO_FACTURA_MAX * 2).nullable(),
    /* «No tengo el número», con el motivo. El mínimo lo pide la mutación: un 400 que dice cuántos
       caracteres faltan, igual en la pantalla y en el servidor. */
    sinNumeroFacturaMotivo: z.string().trim().max(MOTIVO_SIN_NUMERO_MAX).nullable(),
    /* Etapa 12: dónde se emitió la factura y a qué sociedad. La regla la aplica la mutación
       (lib/cobranza/sociedades.ts `resolverSociedad`): nunca se infiere, lo dice quien marca facturado. */
    plataformaFactura: z.enum(COBRANZA_VIAS_COBRO).nullable(),
    sociedadFacturadaId: idDeBase.nullable(),
    // Promesa de pago: marca la factura con esa fecha, sin sacarla del vencido (null = quitarla).
    promesaPago: isoDate.nullable(),
    notas: z.string().max(2000).nullable(),
    /**
     * Sacar un cobro de COBRADO (lib/cobranza/reversion-cobro.ts). El motivo va a la bitácora
     * del cobro junto con quién lo había confirmado.
     *
     * `numeroFactura` va a la columna del cobro, con la misma regla y la misma firma que el de
     * arriba (desde la etapa 7; hasta entonces iba solo al texto de la bitácora). Vacío = no toca
     * el número. Nunca a `referenciaExterna` ni a `notas`: esas guardan de dónde vino cada cobro
     * importado, y pisarlas borraría la única pista de su origen.
     */
    reversion: z.object({
      motivo: z
        .string()
        .trim()
        .min(MOTIVO_REVERSION_MIN, `Cuenta por qué sale de Cobrado (al menos ${MOTIVO_REVERSION_MIN} caracteres).`)
        .max(1000),
      numeroFactura: z.string().trim().max(60).nullable().optional(),
    }),
  })
  .partial();

/**
 * Pago manual: registrar un pago que NO salió de un plan. Crea un Cobro
 * origen=MANUAL sobre un servicio EXISTENTE y lo marca COBRADO (por el chokepoint
 * cambiarEstadoCobro — INV3). El schema exige servicioId: no hay pago flotante.
 */
export const cobroManualSchema = z.object({
  servicioId: idDeBase,
  monto,
  moneda: z.enum(COBRANZA_MONEDAS),
  fechaCobro: isoDate, // cuándo entró la plata (la UI la capa a hoy)
  periodo: z
    .string()
    .regex(/^\d{4}-\d{2}$/, "Período inválido (esperado YYYY-MM)")
    .optional(),
  referenciaExterna: z.string().max(200).nullable().optional(),
});

export const alertaPatchSchema = z
  .object({
    estado: z.enum(COBRANZA_ALERTA_ESTADOS),
    // Snooze manual: la alerta desaparece del feed hasta esta fecha (null = quitar snooze).
    posponerHasta: isoDate.nullable(),
  })
  .partial()
  .refine((v) => v.estado !== undefined || v.posponerHasta !== undefined, {
    message: "Indica el estado o la fecha de posposición.",
  });

// ── Reporte de finanzas (agente reporter, fase 3) ──────────────────────────────

export const REPORTE_VOCES = ["operativa", "ejecutiva"] as const;
export const reporteFinanzasSchema = z.object({
  voz: z.enum(REPORTE_VOCES),
});

export const bitacoraCreateSchema = z.object({
  tipo: z.enum(BITACORA_TIPOS),
  contenido: z.string().min(1).max(4000),
  cobroId: idDeBase.nullish(),
});

// ── Ingresos variables ─────────────────────────────────────────────────────────
// Entrada de dinero fuera del ciclo quincenal que NO cuelga de un servicio
// contratado. `clientId` es OPCIONAL a propósito: el ingreso puede relacionarse
// con un cliente o ser general (ver el comentario del modelo en schema.prisma).

export const ingresoVariableCreateSchema = z.object({
  concepto: z.string().trim().min(1, "El concepto es requerido").max(160),
  monto,
  moneda: z.enum(COBRANZA_MONEDAS),
  fecha: isoDateReal,
  // null / ausente = ingreso general, sin cliente.
  clientId: idDeBase.nullable().optional(),
  notas: z.string().trim().max(2000).nullable().optional(),
  // Etapa 10: lo registrado acá no es venta. null / ausente = sin clasificar, y el reporte de
  // equilibrio lo lista en «Lo que no cuadra» (el nombre del fondo de aliado está pendiente).
  categoria: z.enum(CATEGORIAS_INGRESO_NO_VENTA).nullable().optional(),
  // Número del documento o del depósito. Se normaliza al guardar, por eso el tope crudo es holgado.
  referenciaExterna: z.string().trim().max(REFERENCIA_EXTERNA_MAX * 2).nullable().optional(),
});

export const ingresoVariablePatchSchema = ingresoVariableCreateSchema.partial();

// ── Comisiones de PARTNER (ingreso — superficie ADMIN, gate cobranza.read) ─────
// Lo que Smarteam GANA de un aliado comercial (HubSpot, Atom Chat, Cooby…).
// ⚠ NUNCA comparte ruta, endpoint ni loader con las de VENDEDOR, que son
// remuneración de una persona y viven en la superficie SUPER_ADMIN.

/**
 * "HubSpot " y "hubspot" son el MISMO partner. Se normaliza para agrupar, pero
 * el nombre que se GUARDA es el que escribió la persona (con sus mayúsculas):
 * lo que se compara es la clave, no lo que se muestra.
 */
export { FRECUENCIA_PARTNER_MIN, FRECUENCIA_PARTNER_MAX } from "./partners";

export function normalizePartner(raw: string): string {
  return raw
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * El ALIADO con su cadencia. Su frecuencia es del aliado y no del pago (decisión
 * de Elías): HubSpot paga cada 3 meses y eso no cambia pago a pago. El rango
 * espeja el CHECK de la base — dos frenos para el mismo hecho, a propósito: uno
 * atrapa la UI y el otro lo que entre por un script.
 */
const partnerBase = z.object({
  nombre: z.string().trim().min(1, "El nombre es requerido").max(80),
  frecuenciaMeses: z
    .number()
    .int("La frecuencia va en meses enteros")
    .min(FRECUENCIA_PARTNER_MIN, "Mínimo 1 mes")
    .max(FRECUENCIA_PARTNER_MAX, "Máximo 12 meses"),
  activo: z.boolean().optional(),
  notas: z.string().trim().max(2000).nullable().optional(),
});

export const partnerCreateSchema = partnerBase;
export const partnerPatchSchema = partnerBase.partial();

/**
 * El monto de una comisión de aliado acepta CERO (2026-10-21, feedback #17): un trimestre en
 * que el aliado no generó comisión es un dato, y sin la fila el historial muestra un hueco.
 * Negativo no: espejo del CHECK `ComisionPartner_monto_no_negativo`. Cobrar sigue pidiendo
 * un monto positivo (`comisionPartnerEstadoSchema`): cobrar cero no es un cobro.
 */
const montoComision = z
  .number()
  .nonnegative("El monto no puede ser negativo")
  .multipleOf(0.01, "Máximo 2 decimales");

const comisionPartnerBase = z.object({
  partner: z.string().trim().min(1, "El partner es requerido").max(80),
  // El aliado configurado. null = todavía no está dado de alta; el pago se
  // registra igual (`partner` como string es el snapshot) y se puede ligar
  // después. Forzarlo obligaría a configurar antes de poder anotar la plata.
  partnerId: idDeBase.nullable().optional(),
  concepto: z.string().trim().max(160).nullable().optional(),
  monto: montoComision,
  /**
   * true = el monto es el REAL (factura o aviso del aliado); false = es un estimado.
   * Ausente = no se toca. La regla vive en `cambioDeOrigenDelMonto` (comisiones-partner.ts).
   */
  montoReal: z.boolean().optional(),
  /** La referencia de la factura del aliado. Solo se guarda con el monto real. */
  facturaAliado: z.string().trim().max(120).nullable().optional(),
  moneda: z.enum(COBRANZA_MONEDAS),
  fecha: isoDateReal,
  // null / ausente = el aliado no está en la cartera como Client. No se inventa.
  clientId: idDeBase.nullable().optional(),
  notas: z.string().trim().max(2000).nullable().optional(),
});

/** Espejo client-safe de ComisionPartnerEstado (sync con prisma/schema.prisma). */
export const COMISION_PARTNER_ESTADOS = ["POR_COBRAR", "COBRADO"] as const;

export const COMISION_PARTNER_ESTADO_LABEL: Record<string, string> = {
  POR_COBRAR: "Por cobrar",
  COBRADO: "Cobrada",
};

/**
 * Al CREAR se puede declarar el estado: se anota una comisión que ya entró (COBRADO)
 * o una que se espera (POR_COBRAR, el default). `confirmadoPor` JAMÁS entra por Zod —
 * sale del guard, en la mutación.
 */
export const comisionPartnerCreateSchema = comisionPartnerBase.extend({
  estado: z.enum(COMISION_PARTNER_ESTADOS).optional(),
  fechaCobro: isoDateReal.nullable().optional(),
});

/**
 * ⚠ El PATCH excluye `estado`, `fechaCobro` y los campos de confirmación: el estado
 * solo se mueve por `cambiarEstadoComisionPartner`. Es la lección de la comisión de
 * vendedor — cuando un estado con consecuencia monetaria tiene DOS escritores, el
 * invariante se viola por el que nadie está mirando.
 */
export const comisionPartnerPatchSchema = comisionPartnerBase.partial();

/**
 * El cambio de estado de una comisión de aliado. Marcarla COBRADA exige la fecha en
 * que entró la plata: sin ella, la comisión aparecería en la caja de un mes que nadie
 * eligió. Volver a POR_COBRAR limpia fecha y confirmación (mismo revert que un Cobro).
 */
export const comisionPartnerEstadoSchema = z
  .object({
    estado: z.enum(COMISION_PARTNER_ESTADOS),
    fechaCobro: isoDateReal.nullable().optional(),
    /**
     * El monto NETO que de verdad entró, para corregirlo en el mismo acto de confirmar.
     *
     * ⚠ VIAJA ACÁ Y NO POR EL PATCH A PROPÓSITO. Lo que se registra antes de que la
     * plata llegue es una PROYECCIÓN —los $51.000 redondos de agosto y noviembre eran
     * eso—, y lo que entra nunca es ese número: fueron ~$50.847 menos la retención del
     * procesador, que solo se sabe después. Confirmar el estado sin poder tocar el monto
     * obliga a firmar una cifra que se sabe falsa, y esa firma es la de INV20.
     *
     * Ausente = el monto registrado ya era el bueno.
     */
    monto: monto.optional(),
    /**
     * Lo que el aliado reporta ANTES de la retención del procesador. Opcional: la
     * decisión es que el neto es obligatorio —es la plata que entró— y el bruto se
     * carga cuando se sabe. Con los dos, la retención se DERIVA; sin él, se declara
     * que no se conoce en vez de asumir cero.
     */
    montoBruto: monto.nullable().optional(),
    notas: z.string().trim().max(2000).nullable().optional(),
  })
  .refine((d) => d.estado !== "COBRADO" || !!d.fechaCobro, {
    message: "Para marcarla cobrada hace falta la fecha en que entró la plata.",
    path: ["fechaCobro"],
  });
export type ComisionPartnerEstadoInput = z.infer<typeof comisionPartnerEstadoSchema>;

// ── Costos recurrentes (fase 4 — SUPER_ADMIN-only) ─────────────────────────────
// Espejos client-safe de los enums Prisma (mantener en sync con schema.prisma).
// La superficie completa de costos/caja-neta está gateada por COSTOS_ROLES
// (lib/auth/cobranza-roles.ts) — estos arrays/labels solo nombran categorías,
// no llevan datos.

export const COSTOS_CATEGORIAS = ["SALARIO", "HERRAMIENTA", "FIJO_OPERACION"] as const;
export const COSTOS_FRECUENCIAS = ["MENSUAL", "ANUAL"] as const;
// Las clases de gasto puntual y en qué fue (2026-11-13): viven en un módulo sin zod, que leen también las pantallas.
export { GASTO_RUBROS, GASTO_TIPOS } from "@/lib/finanzas/clases-de-gasto";

export const CATEGORIA_COSTO_LABEL: Record<string, string> = {
  SALARIO: "Salario",
  HERRAMIENTA: "Herramienta",
  FIJO_OPERACION: "Fijo de operación",
};
export const FRECUENCIA_COSTO_LABEL: Record<string, string> = {
  MENSUAL: "Mensual",
  ANUAL: "Anual",
};

/** Multiplicador EDITABLE del usuario (ej. 1.35) — NO es una tasa fiscal nuestra.
 *  Sin multipleOf flotante (falsos negativos); la mutación redondea a 4 decimales. */
const factorCargas = z
  .number()
  .positive("El factor debe ser positivo")
  .max(9.9999, "Factor demasiado grande (máx 9.9999)");

const costoBase = z.object({
  categoria: z.enum(COSTOS_CATEGORIAS),
  nombre: z.string().trim().min(1, "El nombre es requerido").max(120),
  // El ALL-IN canónico SIEMPRE viaja (directo, o ya calculado base×factor en el client).
  monto,
  moneda: z.enum(COBRANZA_MONEDAS),
  frecuencia: z.enum(COSTOS_FRECUENCIAS),
  teamMemberId: idDeBase.nullable().optional(),
  montoBase: monto.nullable().optional(),
  factorCargas: factorCargas.nullable().optional(),
  activo: z.boolean().optional(),
  notas: z.string().trim().max(2000).nullable().optional(),
  // Presupuesto estimado (2026-11-13): en la moneda y la frecuencia del costo. null = sin presupuesto. Solo se compara.
  presupuesto: monto.nullable().optional(),
  // Baja DEFINITIVA (≠ pausa): la mutación emite un movimiento BAJA con esta fecha
  // y el motor excluye el costo pasada la fecha. null = reactivar. (fase 4.5)
  finalizadoEl: isoDateReal.nullable().optional(),
  // Fecha efectiva del movimiento que genera este cambio (ALTA retroactiva al
  // crear, o la fecha de la baja); default hoy en la mutación. NO se persiste en
  // CostoRecurrente — solo alimenta CostoMovimiento.
  fechaEfectiva: isoDateReal.optional(),
  // Motivo libre del movimiento ("renuncia", "desvinculación", "contratación").
  motivoMovimiento: z.string().trim().max(500).nullable().optional(),
});

export const costoCreateSchema = costoBase
  .refine((d) => d.categoria === "SALARIO" || d.teamMemberId == null, {
    message: "Solo un costo de salario liga persona del equipo",
    path: ["teamMemberId"],
  })
  .refine((d) => (d.montoBase == null) === (d.factorCargas == null), {
    message: "Base y factor van juntos (o ninguno)",
    path: ["factorCargas"],
  });

// Los cross-field del PATCH se re-validan en updateCosto sobre la fila MERGEADA
// (con un partial, `categoria` puede venir ausente y `teamMemberId` presente).
export const costoPatchSchema = costoBase.partial();

// ── Gastos puntuales (fase 4.5 — SUPER_ADMIN-only) ─────────────────────────────
// Vocabulario ABIERTO de tags: se normaliza a slug al escribir (sin catálogo).
// La función es client-safe (la usa el preview del TagsInput) — mismo resultado
// en el form y en el server para que lo que ves sea lo que se guarda.

/** "Evento San José!" → "evento-san-jose". Vacío tras normalizar = descartar. */
export function normalizeGastoTag(raw: string): string {
  return raw
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "") // sin diacríticos (marcas combinantes)
    .toLowerCase()
    .replace(/[\s_]+/g, "-") // espacios/underscore → guion
    .replace(/[^a-z0-9-]/g, "") // solo alfanumérico + guion
    .replace(/-+/g, "-") // colapsar guiones
    .slice(0, 40)
    .replace(/^-+|-+$/g, ""); // sin guiones al borde
}

/** Normaliza + dedupe + tope de 8 tags. */
export function normalizeGastoTags(raw: string[]): string[] {
  const out: string[] = [];
  for (const t of raw) {
    const n = normalizeGastoTag(t);
    if (n && !out.includes(n)) out.push(n);
  }
  return out.slice(0, 8);
}

const gastoTags = z.array(z.string().max(60)).max(32).transform(normalizeGastoTags).default([]);

const gastoBase = z.object({
  nombre: z.string().trim().min(1, "El nombre es requerido").max(120),
  monto,
  moneda: z.enum(COBRANZA_MONEDAS),
  fecha: isoDateReal, // día del gasto (pasado = ejecutado; futuro = planificado)
  tags: gastoTags,
  notas: z.string().trim().max(2000).nullable().optional(),
  // Las reglas de gasto (2026-11-13, lib/finanzas/reglas-de-gasto.ts). Opcionales: un gasto sin clasificar es «otro».
  tipo: z.enum(GASTO_TIPOS).nullable().optional(),
  rubro: z.enum(GASTO_RUBROS).nullable().optional(),
  avisoPrevio: z.boolean().optional(),
});

export const gastoCreateSchema = gastoBase;
export const gastoPatchSchema = gastoBase.partial();

// ── Tarjetas de crédito (SUPER_ADMIN-only) ─────────────────────────────────────
// Disponible = límite − saldo, y el saldo lo escribe una persona con su fecha de
// corte. Lo que Nexus suma de los costos asignados es REFERENCIA y nunca calcula
// el saldo (ver la doctrina completa en lib/cobranza/tarjetas.ts).

const diaDelMes = z.number().int().min(1, "Día inválido").max(31, "Día inválido");

const tarjetaBase = z.object({
  alias: z.string().trim().min(1, "El alias es requerido").max(80),
  emisor: z.string().trim().max(80).nullable().optional(),
  // ⚠ EXACTAMENTE cuatro dígitos. Este regex es la frontera que impide que el
  // número COMPLETO de una tarjeta entre a la base — no es una validación de
  // formato, es la regla de cumplimiento escrita donde se puede hacer cumplir.
  ultimos4: z
    .string()
    .trim()
    .regex(/^\d{4}$/, "Son exactamente los últimos 4 dígitos, nunca el número completo")
    .nullable()
    .optional(),
  moneda: z.enum(COBRANZA_MONEDAS),
  limite: monto.nullable().optional(),
  titularTeamMemberId: idDeBase.nullable().optional(),
  diaCorte: diaDelMes.nullable().optional(),
  diaPago: diaDelMes.nullable().optional(),
  activa: z.boolean().optional(),
  notas: z.string().trim().max(2000).nullable().optional(),
});

export const tarjetaCreateSchema = tarjetaBase;
export const tarjetaPatchSchema = tarjetaBase.partial();

/**
 * Registrar el saldo usado. Los dos campos van JUNTOS y son obligatorios: un
 * saldo sin fecha de corte no dice nada (¿de cuándo es?) y una fecha sin saldo
 * tampoco. El `saldoPorEmail` lo pone el server desde el guard, nunca el body.
 * Acepta 0 (una tarjeta al día tiene saldo cero, y eso es un dato).
 */
export const tarjetaSaldoSchema = z.object({
  saldoUsado: z
    .number()
    .min(0, "El saldo no puede ser negativo")
    .multipleOf(0.01, "Máximo 2 decimales"),
  saldoAlDia: isoDateReal,
});

/** Asignar o quitar un costo recurrente de una tarjeta (la tabla puente). */
export const tarjetaCostoSchema = z.object({
  costoId: idDeBase,
  asignar: z.boolean(),
});

// ── Libro de planilla (SUPER_ADMIN-only) ───────────────────────────────────────
// Lo que se PAGÓ de verdad, quincena por quincena. Es otra cosa que la hoja
// «Planillas», que muestra el all-in ESTIMADO de CostoRecurrente para el burn.

export const PLANILLA_ESTADOS = ["PENDIENTE", "PAGADO"] as const;

export const ESTADO_PLANILLA_LABEL: Record<string, string> = {
  PENDIENTE: "Pendiente",
  PAGADO: "Pagado",
};

const periodoPlanilla = z
  .string()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/, "El período va en formato YYYY-MM");

const quincenaPlanilla = z.union([z.literal(1), z.literal(2)], {
  message: "La quincena es 1 (1–15) o 2 (16–fin)",
});

/**
 * Generar las quincenas de un período. NO recibe la lista de personas: se deriva
 * server-side de los salarios ACTIVOS, para que el cliente no pueda pedir que se
 * materialice a alguien que ya no está.
 * La materialización es CREATE-ONLY (ver `generarQuincena`).
 */
export const planillaGenerarSchema = z.object({
  periodo: periodoPlanilla,
  quincena: quincenaPlanilla,
});

/**
 * Marcar una quincena como PAGADA. `fechaPago` opcional (default hoy, capada a
 * hoy en la UI): la plata suele salir días antes de que alguien la registre.
 */
export const planillaPagarSchema = z.object({
  fechaPago: isoDateReal.optional(),
  notas: z.string().trim().max(2000).nullable().optional(),
});

/**
 * Pagar una quincena ENTERA (2026-10-06): todas sus filas pendientes, con la misma fecha. Cada fila pasa por el
 * chokepoint de siempre (`pagarQuincena`, INV18): esto solo evita doce clics.
 */
export const planillaPagarQuincenaSchema = planillaGenerarSchema.merge(planillaPagarSchema);

/**
 * Anotar desde el calendario una quincena que falta, ya pagada (2026-10-06). Sin moneda ni nombre: los pone el servidor
 * (la moneda del salario que regía, el nombre de la persona).
 */
export const planillaAnotarSchema = planillaGenerarSchema.extend({
  teamMemberId: idDeBase,
  monto,
});

/**
 * Editar una quincena. Solo mientras está PENDIENTE — un PAGADO es intocable
 * (la mutación lo frena con 409). Sin `estado` a propósito: pagar tiene su
 * propia ruta, que es el chokepoint de INV18.
 */
/**
 * Corregir una quincena YA PAGADA (2026-10-07): el monto y, si hace falta, la fecha de pago. La corrección queda escrita
 * en las notas de la fila (`corregirQuincenaPagada`).
 */
export const planillaCorregirSchema = z.object({
  monto,
  fechaPago: isoDateReal.optional(),
});

export const pagoPlanillaPatchSchema = z.object({
  monto: monto.optional(),
  notas: z.string().trim().max(2000).nullable().optional(),
});

// ── Comisiones de VENDEDOR (remuneración — SUPER_ADMIN-only) ───────────────────
// Lo que Smarteam le PAGA a quien vendió, como % de lo COBRADO. La comisión
// devengada NO se escribe acá: es una vista derivada (lib/cobranza/comisiones.ts).
// Lo único que se persiste es la REGLA y, al liquidar, la comisión congelada.
// ⚠ Nunca comparte ruta, endpoint ni loader con las de PARTNER, que son ingreso.

/**
 * En PUNTOS PORCENTUALES: 13 = 13%, como lo dice la gente. > 0 porque una regla
 * al 0% no es una regla, es no tener comisión — y eso se expresa borrándola.
 * Techo 100: nadie cobra de comisión más de lo que entró.
 */
const porcentajeComision = z
  .number()
  .gt(0, "El porcentaje tiene que ser mayor a 0")
  .max(100, "El porcentaje no puede pasar de 100")
  .multipleOf(0.0001, "Máximo 4 decimales");

const reglaComisionBase = z.object({
  teamMemberId: idDeBase,
  // null / ausente = la regla GENERAL, para todos los clientes. La del cliente
  // le gana (ver `reglaParaCobro`).
  clientId: idDeBase.nullable().optional(),
  porcentaje: porcentajeComision,
  vigenteDesde: isoDateReal,
  // null = vigente sin fecha de fin.
  vigenteHasta: isoDateReal.nullable().optional(),
  notas: z.string().trim().max(2000).nullable().optional(),
});

/**
 * ⚠ El refine va acá y no en el `.partial()`: un rango invertido guardado en
 * silencio deja una regla que nunca aplica y una comisión que nadie devenga —
 * el fallo más caro de este modelo, porque no rompe nada, solo no paga.
 */
export const reglaComisionCreateSchema = reglaComisionBase.refine(
  (r) => !r.vigenteHasta || r.vigenteHasta >= r.vigenteDesde,
  { message: "La vigencia termina antes de empezar", path: ["vigenteHasta"] },
);

export const reglaComisionPatchSchema = reglaComisionBase
  .partial()
  .refine((r) => !r.vigenteDesde || !r.vigenteHasta || r.vigenteHasta >= r.vigenteDesde, {
    message: "La vigencia termina antes de empezar",
    path: ["vigenteHasta"],
  });

/**
 * Liquidar lo devengado de una persona en un período y una moneda. NO recibe el
 * monto ni los cobros: los recalcula el server con el mismo cálculo puro que
 * pintó la pantalla. Si el cliente pudiera mandar el monto, la comisión sería lo
 * que dijo el navegador y no lo que dicen los cobros.
 */
export const liquidarComisionSchema = z.object({
  teamMemberId: idDeBase,
  /**
   * ⚠ El período de PAGO, no el de devengo (cambió el 2026-08-16 con la regla de
   * Alexander). Junto con `quincena` identifica al grupo: una política que pague
   * dos veces al mes produce dos grupos en el mismo período y sin la quincena se
   * liquidaría el equivocado.
   */
  periodo: periodoPlanilla,
  quincena: z.union([z.literal(1), z.literal(2)]),
  moneda: z.enum(COBRANZA_MONEDAS),
  // Opcional: engancharla a la quincena con la que se paga. Se puede liquidar
  // sin pago todavía (el schema lo permite y la FK es nullable).
  pagoPlanillaId: idDeBase.nullable().optional(),
  notas: z.string().trim().max(2000).nullable().optional(),
});

// ── Crear empresa (AccountSource "manual" — puerto 1) ───────────────────────────

export const crearEmpresaSchema = z.object({
  nombre: z.string().trim().min(2).max(200),
  dominio: dominio.nullish(),
  correoCobro: z.string().email("Correo inválido").max(200).nullish(),
  tipo: z.enum(COBRANZA_TIPOS_CUENTA).default("NACIONAL"),
  // ⚠ Sin default, igual que `cuentaCreateSchema`: la vía que no viene la propone el tipo (via-por-tipo.ts).
  viaCobro: z.enum(COBRANZA_VIAS_COBRO).optional(),
  moneda: z.enum(COBRANZA_MONEDAS).default("CRC"),
  terminosPago: z.enum(COBRANZA_TERMINOS_PAGO).default("ANTICIPADO"),
  diaCobroAncla: z.number().int().min(1).max(31).nullish(),
  creditoDias: z.number().int().min(1).max(365).nullish(),
  notas: z.string().max(4000).nullish(),
  /**
   * Etapa 12: la persona vio las empresas parecidas y dijo cuál es. Se le abre la cuenta a ESA, sin crear
   * otra. Tiene que ser un cliente: una cuenta de cobro colgada de un prospecto no aparece en la cartera.
   */
  empresaExistenteId: idDeBase.nullish(),
  /**
   * La persona vio las parecidas y dijo que no es ninguna. Sin esto, con parecidas, el alta da 409 y las
   * devuelve. ⚠ No alcanza si una comparte el DOMINIO: dos empresas distintas no comparten dominio.
   */
  noEsNingunaParecida: z.boolean().optional(),
});

// ── Importador CSV (AccountSource "sheet" — puerto 1) ───────────────────────────

/** Campos canónicos del importador — el mapeo asigna una columna del CSV a cada uno. */
export const IMPORT_CAMPOS_CANONICOS = [
  "clienteNombre",
  "dominio",
  "correoCobro",
  "razonSocial",
  "cedulaJuridica",
  "idExterno",
  "tipo",
  "viaCobro",
  "moneda",
  "terminosPago",
  "diaCobroAncla",
  "suscripcionMonto",
  "suscripcionMoneda",
  "suscripcionInicio",
  "notas",
] as const;
export type ImportCampoCanonico = (typeof IMPORT_CAMPOS_CANONICOS)[number];

export const IMPORT_CAMPO_LABEL: Record<ImportCampoCanonico, string> = {
  clienteNombre: "Nombre del cliente (obligatorio)",
  dominio: "Dominio (ej. empresa.com)",
  correoCobro: "Correo de cobro",
  razonSocial: "Razón social",
  cedulaJuridica: "Cédula jurídica",
  idExterno: "Id externo (columna id del sheet)",
  tipo: "Tipo (nacional / internacional)",
  viaCobro: "Vía de cobro (Mercury / Odoo / QuickBooks)",
  moneda: "Moneda (CRC / USD)",
  terminosPago: "Términos (anticipado / vencido)",
  diaCobroAncla: "Día de cobro (1–31)",
  suscripcionMonto: "Monto mensual de suscripción",
  suscripcionMoneda: "Moneda de la suscripción",
  suscripcionInicio: "Inicio de la suscripción (fecha)",
  notas: "Notas",
};

/** { campoCanonico: nombreColumnaCSV | null } — todas opcionales salvo que el apply exige clienteNombre. */
export const importMapeoSchema = z
  .object({
    clienteNombre: z.string().max(200).nullable(),
    dominio: z.string().max(200).nullable(),
    correoCobro: z.string().max(200).nullable(),
    razonSocial: z.string().max(200).nullable(),
    cedulaJuridica: z.string().max(200).nullable(),
    idExterno: z.string().max(200).nullable(),
    tipo: z.string().max(200).nullable(),
    viaCobro: z.string().max(200).nullable(),
    moneda: z.string().max(200).nullable(),
    terminosPago: z.string().max(200).nullable(),
    diaCobroAncla: z.string().max(200).nullable(),
    suscripcionMonto: z.string().max(200).nullable(),
    suscripcionMoneda: z.string().max(200).nullable(),
    suscripcionInicio: z.string().max(200).nullable(),
    notas: z.string().max(200).nullable(),
  })
  .partial();

/**
 * Payload CANÓNICO de una fila (post-mapeo + normalización de import-core; este
 * schema valida lo ya normalizado — la coerción de formatos locales vive en
 * lib/cobranza/import-core.ts).
 */
export const importFilaCanonicaSchema = z.object({
  clienteNombre: z.string().trim().min(2, "Nombre muy corto").max(200),
  dominio: dominio.nullish(),
  correoCobro: z.string().email("Correo inválido").max(200).nullish(),
  razonSocial: z.string().max(200).nullish(),
  cedulaJuridica: z.string().max(200).nullish(),
  idExterno: z.string().max(200).nullish(),
  tipo: z.enum(COBRANZA_TIPOS_CUENTA).nullish(),
  viaCobro: z.enum(COBRANZA_VIAS_COBRO).nullish(),
  moneda: z.enum(COBRANZA_MONEDAS).nullish(),
  terminosPago: z.enum(COBRANZA_TERMINOS_PAGO).nullish(),
  diaCobroAncla: z.number().int().min(1, "Día 1–31").max(31, "Día 1–31").nullish(),
  suscripcionMonto: monto.nullish(),
  suscripcionMoneda: z.enum(COBRANZA_MONEDAS).nullish(),
  suscripcionInicio: isoDate.nullish(),
  notas: z.string().max(4000).nullish(),
});
export type ImportFilaCanonica = z.infer<typeof importFilaCanonicaSchema>;

// ── Reporte anual de equilibrio ─────────────────────────────────────────────────

/** Las dos ventanas del promedio (espejo de VentanaEquilibrio, client-safe). */
export const VENTANAS_EQUILIBRIO = ["SOLO_MEDIDOS", "INCLUIR_PLANIFICADOS"] as const;

export const VENTANA_EQUILIBRIO_LABEL: Record<string, string> = {
  SOLO_MEDIDOS: "Solo meses medidos",
  INCLUIR_PLANIFICADOS: "Incluyendo meses planificados",
};

/**
 * Query del reporte anual. Todo opcional con default: la pantalla se abre sin
 * parámetros y muestra el año en curso con la ventana conservadora.
 * `anio` llega como string desde la URL — de ahí el coerce.
 */
export const reporteEquilibrioQuerySchema = z.object({
  anio: z.coerce.number().int().min(2000, "Año fuera de rango").max(2100, "Año fuera de rango").optional(),
  ventana: z.enum(VENTANAS_EQUILIBRIO).optional(),
  moneda: z.enum(COBRANZA_MONEDAS).optional(),
});
export type ReporteEquilibrioQuery = z.infer<typeof reporteEquilibrioQuerySchema>;

/**
 * Los años que se le pueden pedir al reporte de equilibrio (revisión del 2026-11-13): los dos anteriores al de hoy —los
 * que ofrece la pantalla—, el de hoy y el que viene. Un año viejo no tiene tipo de cambio, y sin tasa el reporte junta
 * montos sueltos que nadie mira; abrirlo no le sirve a nadie y solo agranda lo que viaja.
 */
export function anioDelReportePermitido(anio: number, hoyISO: string): boolean {
  const hoy = Number(hoyISO.slice(0, 4));
  return Number.isInteger(anio) && anio >= hoy - 2 && anio <= hoy + 1;
}

/**
 * El tipo de cambio de un mes. `fuente` es OBLIGATORIA y no un `.optional()` de
 * cortesía: un número de conversión sin procedencia no se puede auditar ni discutir,
 * y este es el único dato del módulo que autoriza a mezclar dos monedas.
 */
export const tipoCambioUpsertSchema = z.object({
  periodo: z
    .string()
    .trim()
    .regex(/^\d{4}-(0[1-9]|1[0-2])$/, "El período va como YYYY-MM"),
  // El rango espeja el CHECK de la base a propósito: uno atrapa la UI y el otro lo
  // que entre por un script. Un 5.13 en vez de 513 pasa desapercibido de otro modo.
  crcPorUsd: z.number().gt(50, "Tasa fuera de rango").lt(5000, "Tasa fuera de rango"),
  fuente: z.string().trim().min(3, "Di de dónde sale la tasa").max(200),
  notas: z.string().max(2000).nullish(),
});
export type TipoCambioUpsert = z.infer<typeof tipoCambioUpsertSchema>;

/* ── Emparejado con Odoo ─────────────────────────────────────────────────────
 *
 * El id de partner es un ENTERO de Odoo, no un cuid: viene de `res.partner.id` y
 * no lo genera Nexus. Se valida como entero positivo y nada más — inventarle un
 * formato rechazaría ids legítimos el día que Odoo pase de 4 a 5 dígitos.
 */
export const odooPartnerIdSchema = z.number().int().positive("Id de partner de Odoo inválido");

/**
 * Confirmar que un cliente de Odoo es una cuenta de Nexus.
 *
 * `aprenderCedula` viene en true por defecto porque es lo que hace que el trabajo
 * manual no haya que repetirlo: hoy solo 2 de 49 cuentas tienen cédula cargada.
 * ⛔ Aun en true, la mutación NUNCA pisa una cédula que ya existe.
 */
export const odooVinculoConfirmarSchema = z.object({
  odooPartnerId: odooPartnerIdSchema,
  cuentaId: idDeBase,
  via: z.enum(COBRANZA_ODOO_VIAS),
  aprenderCedula: z.boolean().default(true),
});
export type OdooVinculoConfirmar = z.infer<typeof odooVinculoConfirmarSchema>;

/**
 * «Este partner de Odoo no es cliente nuestro». Odoo tiene 82 clientes y Nexus 49
 * cuentas: la diferencia es historia, no un hueco que haya que llenar. Sin esta
 * acción, esas ~33 filas vuelven en cada sesión y a la tercera nadie mira la lista.
 */
export const odooVinculoIgnorarSchema = z.object({
  odooPartnerId: odooPartnerIdSchema,
  ignorado: z.boolean().default(true),
});
export type OdooVinculoIgnorar = z.infer<typeof odooVinculoIgnorarSchema>;

/** Deshacer un vínculo. La cédula aprendida NO se borra: el dato quedó bueno igual. */
export const odooVinculoDesvincularSchema = z.object({ odooPartnerId: odooPartnerIdSchema });
export type OdooVinculoDesvincular = z.infer<typeof odooVinculoDesvincularSchema>;

/**
 * «Está en Mercury» (via: MERCURY) y su «Deshacer» (via: ODOO), desde Emparejar (2026-09-25). Cambia la
 * vía de cobro de la cuenta en todo Cobranza, por `cambiarViaCobroTx`. QuickBooks no tiene botón: se
 * elige en la ficha de la cuenta.
 */
export const odooCuentaViaSchema = z.object({
  cuentaId: idDeBase,
  via: z.enum(["MERCURY", "ODOO"]),
});
export type OdooCuentaVia = z.infer<typeof odooCuentaViaSchema>;

/**
 * Etapa 12: una sociedad que le factura a una cuenta por FUERA de Odoo (Mercury o QuickBooks). Las de Odoo no
 * se agregan acá: se vinculan en el emparejado, con su ficha.
 * ⚠ La cédula es opcional y NO es única: una misma cédula factura con varios nombres.
 */
export const sociedadAgregarSchema = z.object({
  plataforma: z.enum(["MERCURY", "OTRA"]),
  nombre: z.string().trim().min(2, "Escribe el nombre como sale en la factura").max(200),
  cedula: z.string().trim().max(40).nullish(),
});
export type SociedadAgregar = z.infer<typeof sociedadAgregarSchema>;

/**
 * Etapa 13: lo que Alex pide cargar del libro. Por grupo (un nombre en factura), la cuenta que eligió, si los
 * totales traen IVA y qué facturas tildó; y qué anotaciones van a la bitácora de su cobro. La regla la aplica
 * `decidirCarga` (lib/cobranza/libro-alex-aplicar.ts) contra el plan de ese momento.
 * ⛔ No tiene lugar para un estado ni una fecha de cobro: lo que entra, entra por cobrar.
 */
export const libroAplicarSchema = z.object({
  grupos: z
    .array(
      z.object({
        clave: z.string().min(1).max(300),
        cuentaId: idDeBase,
        iva: z.enum(["SIN_IVA", "CON_IVA"]).nullable(),
        facturas: z.array(z.string().min(1).max(80)).min(1).max(500),
      }),
    )
    .max(300),
  anotaciones: z.array(z.string().min(1).max(200)).max(1000),
});

/** El código de una línea de «Lo que no cuadra» (ODOO-NOTA-SIN-APLICAR…): letras, números y guiones. */
const codigoDeLinea = z
  .string()
  .trim()
  .regex(/^[A-Z0-9-]{3,64}$/, "Línea inválida");

/**
 * «Está bien así» sobre una o varias filas de UNA línea de la lista de diferencias con Odoo, con el mismo motivo
 * (2026-09-25). Cada fila viaja con la huella que la persona VIO: si cambió antes del clic, esa no se marca y se avisa.
 * Reemplaza a la marca por grupo, que la pantalla dejó de usar ese día.
 *
 * ⚠ El motivo es OBLIGATORIO y de al menos 5 caracteres. Una marca sin razón escrita es indistinguible de un clic para
 * sacarse la fila de encima, y a los tres meses nadie sabe si estaba bien o si alguien la escondió.
 */
export const odooMarcarFilasSchema = z.object({
  linea: codigoDeLinea,
  motivo: z.string().trim().min(5, "Escribe por qué se desestima (al menos 5 letras)").max(1000),
  filas: z
    .array(
      z.object({
        clave: z.string().min(1).max(300),
        /* Una fila que junta todas las facturas de un año puede llevar decenas de documentos, cada uno con sus números. */
        huella: z.string().min(1).max(200_000),
      }),
    )
    .min(1)
    .max(500),
});
export type OdooMarcarFilas = z.infer<typeof odooMarcarFilasSchema>;

/** «Deshacer» de «Está bien así»: las marcas de una fila (una por documento). No se borran: se firman. */
export const odooDeshacerMarcasSchema = z.object({ ids: z.array(idDeBase).min(1).max(500) });
export type OdooDeshacerMarcas = z.infer<typeof odooDeshacerMarcasSchema>;

/**
 * Cerrar a mano una factura soltada que se emitió fuera de Odoo. ⚠ Es una AFIRMACIÓN sobre un
 * sistema que Nexus no puede ver: nada la verifica, así que queda con nombre y fecha.
 *
 * ⚠ Desde el 2026-09-25 pide MOTIVO: hasta ese día era opcional y la pantalla nunca lo pedía, y 4 facturas quedaron
 * cerradas sin que se pudiera saber por qué. `linea` es la línea donde se cerró, que queda con su marca.
 */
export const odooResolverLiberacionSchema = z.object({
  liberacionId: idDeBase,
  linea: codigoDeLinea,
  nota: z.string().trim().min(5, "Escribe cómo se anuló (al menos 5 letras)").max(500),
});
export type OdooResolverLiberacion = z.infer<typeof odooResolverLiberacionSchema>;

/** «Deshacer» de «Ya está anulada»: la factura soltada vuelve a la lista, y queda quién la reabrió. */
export const odooReabrirLiberacionSchema = z.object({ liberacionId: idDeBase });
export type OdooReabrirLiberacion = z.infer<typeof odooReabrirLiberacionSchema>;

/** «Usar el monto de la factura» (2026-10-06): la cuota toma el monto neto de su factura de Odoo. El monto lo pone el servidor. */
export const odooUsarMontoFacturaSchema = z.object({ cobroId: idDeBase, facturaId: idDeBase });
export type OdooUsarMontoFactura = z.infer<typeof odooUsarMontoFacturaSchema>;

/** «Deshacer» de lo que Nexus ordenó solo (2026-10-22): una orden entera, por su grupo. */
export const deshacerOrdenSchema = z.object({ accion: z.literal("deshacer"), grupo: z.string().uuid() });

/* ── Soltar facturas al recuadrar el acuerdo ─────────────────────────────────
 *
 * ⚠ Sin default entre CANCELAR y REVERTIR: la persona elige factura por factura, porque
 * depende de si el documento ya salió al cliente. Un default acá sería el sistema decidiendo
 * algo que solo sabe quien lo emitió.
 */
export const odooLiberarDecisionSchema = z.object({
  cobroId: idDeBase,
  /**
   * ⚠ OPCIONAL, y no por comodidad. Un cobro puede estar bloqueado **sin factura emitida** (salió
   * de PROGRAMADO y nadie marcó la factura): ahí no hay documento que anular ni revertir, y
   * exigir una de las dos mandaba a alguien a buscar en el ERP algo que no existe — el mismo
   * defecto que la Fase 4 cerró en el aviso. El servidor lo exige solo cuando hay factura.
   */
  decision: z.enum(["CANCELAR", "REVERTIR"]).optional(),
  /**
   * En qué sistema vive el documento. Se CONFIRMA, no se hereda: `CuentaFinanciera.viaCobro`
   * trae ODOO por defecto y 16 cuentas internacionales lo arrastran sin que nadie lo haya
   * elegido — incluida una que factura por Mercury.
   */
  plataforma: z.enum(COBRANZA_VIAS_COBRO).optional(),
  motivo: z.string().trim().max(500).optional(),
});

export const liberarPostSchema = z.object({
  liberar: z.array(odooLiberarDecisionSchema).max(50).default([]),
  /**
   * La huella del cronograma que se le mostró a la persona. Si cambió desde que abrió el
   * diálogo, la operación se rechaza con 409 en vez de ejecutar sobre algo que ya no es.
   */
  huella: z.string().trim().length(32).optional(),
  /**
   * Corregir además la vía de cobro de la CUENTA con lo que se eligió acá.
   *
   * ⚠ Explícito, y por defecto NO. La pregunta del diálogo es «¿dónde se emitió ESTA factura?»,
   * en pasado y por documento; contestar «Mercury» sobre una factura vieja no significa que la
   * cuenta facture por Mercury hoy. Deducirlo cambiaba en silencio el default de toda la cuenta
   * y mandaba las liberaciones siguientes a la plataforma equivocada.
   */
  corregirViaCobro: z.boolean().default(false),
});
export type LiberarPost = z.infer<typeof liberarPostSchema>;
