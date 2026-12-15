/**
 * lib/ventas/clasificar-huecos.ts
 *
 * Aritmética PURA del espejo de ventas: cero Prisma, cero red, cero `new Date()`.
 * Contesta dos preguntas sobre un año de ventas ganadas:
 *   · ¿cuánto se vendió?
 *   · ¿qué ventas nunca llegaron a cobranza? — el hueco
 *
 * ⚠ EL HUECO SE MIDE POR MONTO, NO POR CLIENTE. La primera versión de esta cuenta
 * preguntaba "¿este cliente tiene algún cobro?" y con eso ACCCSA —que vendió $26.200 y
 * tiene $4.560 cargados— caía entero en la columna "con cobranza", escondiendo $21.640.
 * El hueco medido así daba $71.066 cuando el real es ≥ $102.240. Un booleano por cliente
 * no puede contestar una pregunta de plata.
 *
 * ⚠ LO CARGADO SIN FACTURAR TAMBIÉN RESPALDA (2026-10-18). Hasta ese día una venta con su plan de
 * cobro ya cargado —las cuotas en Cobranza, esperando su fecha para facturarse— contaba como
 * «sin respaldo en cobranza». Medido ese día: de US$239.386 «sin cobranza», US$69.009 eran
 * cuotas que ya estaban cargadas (FACO, Kaizen Kapital, Areyá, Almotec…). Marco esperaba unos
 * US$90.000 y Nexus decía US$218.000 el 16-oct. Ahora esas cuotas cubren la venta y la venta
 * queda «en el plan» (`EN_PLAN`): está en cobranza, le falta facturarse. No es un hueco.
 *
 * ⚠ UNA EMPRESA CON UNIDADES SE COMPARA ENTERA (2026-12-13). Con `grupos`, las ventas de todas las unidades (y de la
 * empresa misma) se comparan contra lo facturado y lo programado de todas sus cuentas (lib/ventas/grupo-de-empresa.ts):
 * primero con lo de su ficha, después con lo que sobra en las demás. Cada venta conserva su `clientId`.
 *
 * ⚠ DESDE LA TANDA 2.2 DEL PLAN «FINANZAS PARA 2027» (2026-12-14) LA LISTA MIDE CADA VENTA CONTRA SUS SERVICIOS
 * (`clasificarVentasPorServicio`): una venta se respalda con lo facturado y lo programado de los servicios que la cobran
 * (lib/ventas/amarre-de-ventas.ts), y una venta sin servicio amarrado queda entera descubierta aunque su cliente facture
 * mucho (kölbi Q1, US$48.000). `clasificarVentas` (por cliente) queda para medir el criterio de antes.
 */
import { TOLERANCIA_DEL_AMARRE } from "./amarre-de-ventas";

/** Una venta ganada, en la forma mínima que hace falta para clasificar. */
export interface VentaParaClasificar {
  hubspotDealId: string;
  nombre: string;
  /** "YYYY-MM-DD" */
  fechaCierre: string;
  /** Ya convertido a la moneda de presentación por el llamador. null = no se pudo. */
  monto: number | null;
  pipelineId: string;
  clientId: string | null;
  excluida: boolean;
  sospechaPrueba: boolean;
  /**
   * Alguien dijo en Cobranza › Seguimiento que esta venta no genera cobro (una continuidad, un add-on, una renovación que
   * se cobra en otro contrato). Sigue siendo venta: cuenta en el vendido. Solo no se le busca respaldo en cobranza ni
   * consume lo facturado del cliente. Ausente = false. ≠ `excluida`, que dice que no es una venta.
   */
  noGeneraCobro?: boolean;
  /**
   * La parte de la venta (0 a 1) que es licencia que el cliente le paga a HubSpot (lib/ventas/licencia-de-la-venta.ts,
   * 2026-12-14): Smarteam solo cobra la comisión, así que esa parte no se respalda ni es hueco. Sigue en el vendido. 1 =
   * la venta entera, que queda como `NO_GENERA_COBRO`. Ausente = 0.
   */
  parteQueNoSeCobra?: number;
}

/** Lo que cobranza tiene cargado de un cliente, ya sumado por el llamador. */
export interface CobranzaDeCliente {
  clientId: string;
  /** Suma de lo facturado (cobrado + por cobrar) de ese cliente en el año. */
  facturado: number;
  /**
   * Las cuotas cargadas que todavía no tienen factura, del año en adelante. Respaldan la venta
   * DESPUÉS de lo facturado: primero se usa la plata que ya se facturó. Ausente = 0.
   */
  programado?: number;
}

export type ClaseHueco =
  | "CON_COBRANZA" // la venta está cubierta por facturación de ese cliente
  | "EN_PLAN" // cubierta, pero en parte por cuotas cargadas que todavía no se facturan
  | "PARCIAL" // el cliente factura, pero menos de lo que vendió
  | "SIN_COBRANZA" // el cliente existe y no tiene nada cargado
  | "SIN_CLIENTE" // la venta no resuelve a ningún cliente de Nexus
  | "SIN_CONVERTIR" // no se pudo pasar a la moneda de presentación
  | "NO_GENERA_COBRO" // venta de verdad que no lleva cobro propio (decidido en Seguimiento, o una licencia que el cliente le paga a HubSpot)
  | "EXCLUIDA"; // no es una venta: prueba o duplicado

export interface VentaClasificada extends VentaParaClasificar {
  clase: ClaseHueco;
  /** Cuánto de esta venta NO está respaldado por facturación ni por cuotas cargadas. 0 si está cubierta. */
  descubierto: number;
  /** Cuánto la cubren cuotas cargadas que todavía no se facturan (lo que falta facturar). */
  enPlan: number;
}

export interface ResumenVentas {
  anio: number;
  /** Solo las que cuentan: ni excluidas, ni de pipelines fuera de `pipelinesQueCuentan` (sin ella, todos cuentan). */
  vendido: number;
  cuantas: number;
  /** Ventas que el filtro de pipeline dejó afuera, para poder declararlas. */
  /**
   * Los que quedaron fuera del alcance por su pipeline. `sinMonto` es cuántos de ellos
   * no traen monto en HubSpot: sin él, `monto` es un PISO y no el total, y decir "31
   * tratos por $211.020" sonaría a que están los 31 adentro.
   */
  fueraDePipeline: { cuantas: number; monto: number; sinMonto: number };
  excluidas: { cuantas: number; monto: number };
  sinConvertir: { cuantas: number; monto: number };
  /** El hueco, medido por MONTO. */
  hueco: number;
  /** Lo que respaldan cuotas cargadas que todavía no se facturan, en todas las ventas. No es hueco. */
  enPlan: number;
  porClase: Record<ClaseHueco, { cuantas: number; monto: number; descubierto: number }>;
  ventas: VentaClasificada[];
  porMes: Array<{ periodo: string; vendido: number; cuantas: number }>;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** La clase de una venta con cliente, según lo que le quedó descubierto y lo que la cubre en plan. */
function claseDeCubierta(descubierto: number, enPlan: number, tieneAlgoCargado: boolean): ClaseHueco {
  return descubierto > 0 ? (tieneAlgoCargado ? "PARCIAL" : "SIN_COBRANZA") : enPlan > 0 ? "EN_PLAN" : "CON_COBRANZA";
}

const CLASES: ClaseHueco[] = [
  "CON_COBRANZA",
  "EN_PLAN",
  "PARCIAL",
  "SIN_COBRANZA",
  "SIN_CLIENTE",
  "SIN_CONVERTIR",
  "NO_GENERA_COBRO",
  "EXCLUIDA",
];

/** Lo que respalda una venta: lo facturado que la cubre, lo programado que la cubre, y si su respaldo tiene algo cargado. */
interface Respaldo {
  cubierto: number;
  enPlan: number;
  tieneAlgoCargado: boolean;
}

/**
 * El núcleo de las dos formas de medir: recorre las ventas de la más grande a la más chica, cuenta lo vendido y le pide a
 * `respaldar` lo que cubre cada venta con cliente. Lo que cubre se descuenta ahí: dos ventas no se cubren con la misma
 * plata.
 */
function clasificarCon(
  ventas: readonly VentaParaClasificar[],
  cuentan: ReadonlySet<string> | null,
  respaldar: (v: VentaParaClasificar & { monto: number; clientId: string }) => Respaldo,
) {
  const clasificadas: VentaClasificada[] = [];
  const fuera = { cuantas: 0, monto: 0, sinMonto: 0 };
  const excluidas = { cuantas: 0, monto: 0 };
  const sinConvertir = { cuantas: 0, monto: 0 };
  const porMes = new Map<string, { vendido: number; cuantas: number }>();
  let vendido = 0;
  let cuantas = 0;

  // Las más grandes primero: si un cliente tiene varias ventas y no alcanza la
  // facturación para todas, es más honesto que la grande quede cubierta y la chica
  // descubierta que al revés — el descubierto total es el mismo, pero la lista de
  // huecos queda encabezada por lo que de verdad falta mirar.
  const orden = [...ventas].sort((a, b) => (b.monto ?? 0) - (a.monto ?? 0));

  for (const v of orden) {
    if (v.excluida) {
      excluidas.cuantas++;
      excluidas.monto = round2(excluidas.monto + (v.monto ?? 0));
      clasificadas.push({ ...v, clase: "EXCLUIDA", descubierto: 0, enPlan: 0 });
      continue;
    }
    if (cuentan && !cuentan.has(v.pipelineId)) {
      fuera.cuantas++;
      if (v.monto === null) fuera.sinMonto++;
      fuera.monto = round2(fuera.monto + (v.monto ?? 0));
      continue; // fuera del alcance: no entra a ninguna clase ni al vendido
    }
    if (v.monto === null) {
      sinConvertir.cuantas++;
      clasificadas.push({ ...v, clase: "SIN_CONVERTIR", descubierto: 0, enPlan: 0 });
      continue;
    }

    vendido = round2(vendido + v.monto);
    cuantas++;
    const mes = v.fechaCierre.slice(0, 7);
    const g = porMes.get(mes) ?? { vendido: 0, cuantas: 0 };
    porMes.set(mes, { vendido: round2(g.vendido + v.monto), cuantas: g.cuantas + 1 });

    // Venta de verdad sin cobro propio: suma al vendido y no se le busca respaldo. Tampoco consume lo facturado del
    // cliente: si lo hiciera, otra venta del mismo cliente quedaría descubierta por una plata que nunca iba a cubrirla.
    // Lo mismo con una licencia que el cliente le paga a HubSpot: entera, no lleva cobro; en parte, solo se respalda el resto.
    const parte = Math.min(1, Math.max(0, v.parteQueNoSeCobra ?? 0));
    if (v.noGeneraCobro || parte >= 1) {
      clasificadas.push({ ...v, clase: "NO_GENERA_COBRO", descubierto: 0, enPlan: 0 });
      continue;
    }
    const cobrable = round2(v.monto * (1 - parte));
    if (!v.clientId) {
      clasificadas.push({ ...v, clase: "SIN_CLIENTE", descubierto: cobrable, enPlan: 0 });
      continue;
    }
    const r = respaldar({ ...v, monto: cobrable, clientId: v.clientId });
    const descubierto = round2(cobrable - r.cubierto - r.enPlan);
    clasificadas.push({ ...v, clase: claseDeCubierta(descubierto, r.enPlan, r.tieneAlgoCargado), descubierto, enPlan: r.enPlan });
  }
  return { clasificadas, fuera, excluidas, sinConvertir, porMes, vendido, cuantas };
}

/** El resumen de lo clasificado. */
function resumir(anio: number, c: ReturnType<typeof clasificarCon>): ResumenVentas {
  const porClase = Object.fromEntries(
    CLASES.map((k) => [k, { cuantas: 0, monto: 0, descubierto: 0 }]),
  ) as ResumenVentas["porClase"];
  for (const v of c.clasificadas) {
    const g = porClase[v.clase];
    g.cuantas++;
    g.monto = round2(g.monto + (v.monto ?? 0));
    g.descubierto = round2(g.descubierto + v.descubierto);
  }
  return {
    anio,
    vendido: c.vendido,
    cuantas: c.cuantas,
    fueraDePipeline: c.fuera,
    excluidas: c.excluidas,
    sinConvertir: c.sinConvertir,
    hueco: round2(c.clasificadas.reduce((n, v) => n + v.descubierto, 0)),
    enPlan: round2(c.clasificadas.reduce((n, v) => n + v.enPlan, 0)),
    porClase,
    ventas: c.clasificadas,
    porMes: [...c.porMes.entries()]
      .map(([periodo, g]) => ({ periodo, ...g }))
      .sort((a, b) => a.periodo.localeCompare(b.periodo)),
  };
}

/** Lo que cobra un servicio, ya sumado por el llamador en la moneda de presentación. */
export interface CobranzaDeServicio {
  /** Lo facturado (cobrado + por cobrar) en el año. */
  facturado: number;
  /** Las cuotas cargadas sin factura, del año en adelante. */
  programado: number;
}

/** Una venta con los servicios que la cobran (`AmarreDeUnaVenta.servicioIds`). */
export interface VentaConServicios extends VentaParaClasificar {
  servicioIds: readonly string[];
}

/**
 * Clasifica las ventas de un año midiendo CADA VENTA contra los servicios que la cobran (tanda 2.2, 2026-12-14). Primero
 * lo facturado de sus servicios, después lo programado; lo que cubre se descuenta del servicio (dos ventas amarradas al
 * mismo servicio no se cubren con la misma plata). Una venta sin servicio queda entera descubierta. Sin grupos: el amarre
 * ya dice qué servicio la cobra, sea de la ficha que sea.
 */
export function clasificarVentasPorServicio(
  ventas: readonly VentaConServicios[],
  cobranza: ReadonlyMap<string, CobranzaDeServicio>,
  opciones: { anio: number },
): ResumenVentas {
  const restante = new Map([...cobranza].map(([id, c]) => [id, c.facturado]));
  const restanteProgramado = new Map([...cobranza].map(([id, c]) => [id, c.programado]));
  const serviciosDe = new Map(ventas.map((v) => [v.hubspotDealId, v.servicioIds]));
  const c = clasificarCon(ventas, null, (v) => {
    const servicios = [...new Set(serviciosDe.get(v.hubspotDealId) ?? [])];
    let cubierto = 0;
    for (const s of servicios) {
      const disponible = Math.max(0, restante.get(s) ?? 0);
      const toma = Math.min(disponible, v.monto - cubierto);
      restante.set(s, round2(disponible - toma));
      cubierto = round2(cubierto + toma);
    }
    let enPlan = 0;
    for (const s of servicios) {
      const disponible = Math.max(0, restanteProgramado.get(s) ?? 0);
      const toma = round2(Math.min(disponible, v.monto - cubierto - enPlan));
      restanteProgramado.set(s, round2(disponible - toma));
      enPlan = round2(enPlan + toma);
    }
    /* El amarre da por «vale lo mismo» un 2 % o un dólar de diferencia: entre la venta y lo que cobran sus servicios, eso
       es redondeo, no un hueco (Cicadex se vendió en 8.200 y su servicio cobra 8.199,96; medido el 14 dic). */
    const falta = round2(v.monto - cubierto - enPlan);
    if (falta > 0 && cubierto + enPlan > 0 && falta <= Math.max(1, v.monto * TOLERANCIA_DEL_AMARRE)) {
      if (cubierto > 0) cubierto = round2(cubierto + falta);
      else enPlan = round2(enPlan + falta);
    }
    const tieneAlgoCargado = servicios.some((s) => (cobranza.get(s)?.facturado ?? 0) > 0 || (cobranza.get(s)?.programado ?? 0) > 0);
    return { cubierto, enPlan, tieneAlgoCargado };
  });
  return resumir(opciones.anio, c);
}

/**
 * Clasifica las ventas de un año y mide el hueco contra lo que cobranza tiene, por CLIENTE (el criterio de antes de la
 * tanda 2.2; la lista de ventas sin plan usa `clasificarVentasPorServicio`).
 *
 * `pipelinesQueCuentan` es OPCIONAL desde el 2026-11-13: sin ella cuentan los ganados de todos los pipelines, que es la
 * regla única de lo vendido (lib/ventas/regla-de-lo-vendido.ts) y lo que pasan los llamadores de producción. Queda como
 * parámetro para medir otro criterio; lo que quede afuera se DECLARA (`fueraDePipeline`), no se esconde.
 */
export function clasificarVentas(
  ventas: readonly VentaParaClasificar[],
  cobranza: readonly CobranzaDeCliente[],
  opciones: {
    anio: number;
    pipelinesQueCuentan?: readonly string[];
    /**
     * ficha → la llave de su grupo (`gruposDeEmpresa`). Una venta de un grupo se respalda primero con lo de SU ficha, como
     * siempre; lo que le falte, con lo que sobra en las demás fichas del grupo. Sin ella (o con una ficha que no está),
     * cada ficha se compara sola.
     */
    grupos?: ReadonlyMap<string, string>;
  },
): ResumenVentas {
  const facturadoDe = new Map(cobranza.map((c) => [c.clientId, c.facturado]));
  // Lo que ya "consumió" cada cliente: una venta se respalda con la facturación que
  // queda, no con la total — si no, dos ventas del mismo cliente se cubrirían las dos
  // con la misma plata.
  const restante = new Map(cobranza.map((c) => [c.clientId, c.facturado]));
  /* Lo cargado sin facturar, con la misma regla: dos ventas no se cubren con las mismas cuotas. */
  const programadoDe = new Map(cobranza.map((c) => [c.clientId, c.programado ?? 0]));
  const restanteProgramado = new Map(cobranza.map((c) => [c.clientId, c.programado ?? 0]));

  const cuentan = opciones.pipelinesQueCuentan ? new Set(opciones.pipelinesQueCuentan) : null;
  const c = clasificarCon(ventas, cuentan, (v) => {
    // Primero lo facturado; lo que falta, con las cuotas cargadas que todavía no se facturan.
    const disponible = Math.max(0, restante.get(v.clientId) ?? 0);
    const cubierto = Math.min(disponible, v.monto);
    restante.set(v.clientId, round2(disponible - cubierto));
    const enPlanDisponible = Math.max(0, restanteProgramado.get(v.clientId) ?? 0);
    const enPlan = round2(Math.min(enPlanDisponible, v.monto - cubierto));
    restanteProgramado.set(v.clientId, round2(enPlanDisponible - enPlan));
    const tieneAlgoCargado = (facturadoDe.get(v.clientId) ?? 0) > 0 || (programadoDe.get(v.clientId) ?? 0) > 0;
    return { cubierto, enPlan, tieneAlgoCargado };
  });
  const clasificadas = c.clasificadas;

  /* Segunda vuelta, solo para las empresas con unidades (2026-12-13): lo que a una venta no le alcanzó con lo de su
     ficha se cubre con lo que SOBRÓ en las demás fichas de su grupo, primero lo facturado y después lo programado, la
     más grande primero. Así una venta que su ficha ya cubría nunca queda descubierta por una hermana, y cada peso
     sigue cubriendo una sola venta. Una ficha sin grupo no pasa por acá. */
  const grupos = opciones.grupos;
  if (grupos && grupos.size > 0) {
    const sobraFacturado = new Map<string, number>();
    const sobraProgramado = new Map<string, number>();
    const cargadoDelGrupo = new Set<string>();
    const yaSumada = new Set<string>(); // una ficha repetida en `cobranza` no suma su sobra dos veces
    for (const c of cobranza) {
      const g = grupos.get(c.clientId);
      if (!g || yaSumada.has(c.clientId)) continue;
      yaSumada.add(c.clientId);
      sobraFacturado.set(g, round2((sobraFacturado.get(g) ?? 0) + Math.max(0, restante.get(c.clientId) ?? 0)));
      sobraProgramado.set(g, round2((sobraProgramado.get(g) ?? 0) + Math.max(0, restanteProgramado.get(c.clientId) ?? 0)));
      if (c.facturado > 0 || (c.programado ?? 0) > 0) cargadoDelGrupo.add(g);
    }
    for (const v of clasificadas) {
      const g = v.clientId ? grupos.get(v.clientId) : undefined;
      if (!g || (v.clase !== "PARCIAL" && v.clase !== "SIN_COBRANZA" && v.clase !== "EN_PLAN" && v.clase !== "CON_COBRANZA")) continue;
      if (v.descubierto > 0) {
        const facturado = Math.min(sobraFacturado.get(g) ?? 0, v.descubierto);
        sobraFacturado.set(g, round2((sobraFacturado.get(g) ?? 0) - facturado));
        const programado = round2(Math.min(sobraProgramado.get(g) ?? 0, v.descubierto - facturado));
        sobraProgramado.set(g, round2((sobraProgramado.get(g) ?? 0) - programado));
        v.descubierto = round2(v.descubierto - facturado - programado);
        v.enPlan = round2(v.enPlan + programado);
      }
      v.clase = claseDeCubierta(v.descubierto, v.enPlan, cargadoDelGrupo.has(g));
    }
  }

  return resumir(opciones.anio, c);
}

/**
 * ¿El nombre de un trato huele a prueba? MARCA, no excluye: la persona decide.
 *
 * ⚠ Los límites de palabra no son decoración: sin ellos "Protesta S.A." contiene "test"
 * y una venta real queda marcada como basura. Lo cazó su propio test.
 */
export function huelaAPrueba(nombre: string): boolean {
  return /\b(prueba|pruebas|test|testing|demo interno)\b/i.test(nombre);
}
