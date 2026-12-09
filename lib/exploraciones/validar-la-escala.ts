/**
 * lib/exploraciones/validar-la-escala.ts — QUÉ FALTA VALIDAR del Diagnóstico de rendimiento, y quién lo validó. PURO y
 * client-safe.
 *
 * 26 nov (Elías): la pantalla interna no se explica. Quien la abre sabe que Nexus la precargó y que le toca validarla, así
 * que la pantalla dice qué falta validar. Un solo vocabulario para cada parte (dimensión) de la escala:
 *   · lo que propuso Nexus y nadie usó todavía va SIN rótulo (`propuesta`);
 *   · «✓ validado» cuando alguien lo usó (`validada`: está en lo confirmado, `contenido.chequeo`);
 *   · «sin dato» cuando nadie lo dijo (`sinDato`).
 * El trazo del radar (aro lleno = lo dijo el cliente, punteado = lo dedujo Nexus) sigue diciendo de dónde sale: eso es la
 * clase (`evidencia` / `hipotesis`) y no cambia acá.
 *
 * Una parte confirmada con algo nuevo encima (lo que dijo el cliente sobre una hipótesis ya usada: `porRevisar`) vuelve a
 * estar por validar. Lo mismo que «Validar (N)» recorre una por una y lo que «Usar todas» usa: `paraValidar`.
 *
 * 9 dic (Elías con TEC · TAE: «se genera con toda la información y se aprueba el entregable final»): validar deja de ser un
 * paso previo. Lo propuesto ENTRA al diagnóstico (./lo-propuesto-en-el-diagnostico.ts) con la marca «Propuesto por Nexus»,
 * y «Publicar» lo valida de una vez. La pantalla dice cuántas partes son («8 de 12 partes propuestas por Nexus · se validan
 * al publicar»); «Validar (N)» sigue para revisarlas una por una antes, si alguien quiere. Un solo botón de la IA,
 * «Generar con Nexus» (`queHaceGenerar`): lee lo nuevo, propone los niveles y escribe el diagnóstico, en un clic.
 *
 * Quién validó (26 nov, sin SQL): lo confirmado guarda `validada: { por, en }` cuando una persona lo usa o marca el nivel
 * (contenido.ts › `conQuienLaValido`). Lo confirmado antes de eso no lo tiene: cuenta como validado, sin nombre.
 */
import type { EstimadoGuardado, ItemPropuesto } from "./contenido";
import { diaCorto } from "./fechas";
import type { PosicionEnElMapa } from "./mapa";

export type EstadoDeLaParte = "propuesta" | "validada" | "sinDato";

/**
 * La parte está en el diagnóstico por lo que propuso Nexus, y publicar la valida (9 dic): lo propuesto es lo que dibuja el
 * mapa. LA regla, una sola vez: la usan la línea de arriba, la frase de cada área, la lista de partes propuestas y el
 * servidor (lo-propuesto-en-el-diagnostico.ts › `propuestasDelDiagnostico`). Lo propuesto debajo de lo validado
 * (`porRevisar`) no entra: queda «por revisar».
 */
export function entraPorLoPropuesto(p: Pick<PosicionEnElMapa, "origen" | "pendiente"> | undefined | null): p is Pick<PosicionEnElMapa, "origen"> & {
  pendiente: ItemPropuesto;
} {
  return p?.origen === "propuesto" && !!p.pendiente;
}

/** El estado de una parte con lo que dibuja el mapa. */
export function estadoDeLaParte(p: Pick<PosicionEnElMapa, "origen" | "porRevisar"> | undefined | null): EstadoDeLaParte {
  if (!p) return "sinDato";
  return p.origen === "propuesto" || p.porRevisar ? "propuesta" : "validada";
}

/** El rótulo de una parte, en el vocabulario de la pantalla: lo propuesto va sin rótulo. */
export function rotuloDeLaParte(e: EstadoDeLaParte): string | null {
  return e === "validada" ? "✓ validado" : e === "sinDato" ? "sin dato" : null;
}

interface AreaParaValidar {
  id: string;
  dimensiones: readonly { id: string; aplica: boolean }[];
}

/**
 * Las partes que cuentan: las que aplican de las áreas en juego y de las que tienen algo (las mismas que se resumen debajo
 * de la página: `areasDelResumen`), en el orden de la escala.
 */
export function partesQueCuentan(areas: readonly AreaParaValidar[], enJuego: readonly string[], posiciones: Readonly<Record<string, PosicionEnElMapa>>): string[] {
  return areas
    .filter((a) => enJuego.includes(a.id) || a.dimensiones.some((d) => d.aplica && posiciones[d.id]))
    .flatMap((a) => a.dimensiones.filter((d) => d.aplica).map((d) => d.id));
}

/**
 * Lo que hay que validar, en orden: cada parte con algo propuesto (por la escala, área por área) y después lo demás que
 * Nexus propuso en esta pieza (áreas, qué explorar a fondo, con qué se mide). `revisablesDeLaEscala`: lo pendiente de la
 * pieza que no es una hipótesis de nivel (las hipótesis salen del mapa, como en el radar).
 */
export function paraValidar(o: {
  partes: readonly string[];
  posiciones: Readonly<Record<string, PosicionEnElMapa>>;
  revisablesDeLaEscala: readonly ItemPropuesto[];
}): ItemPropuesto[] {
  const vistos = new Set<string>();
  const out: ItemPropuesto[] = [];
  const sumar = (it: ItemPropuesto | null | undefined) => {
    if (!it || vistos.has(it.id)) return;
    vistos.add(it.id);
    out.push(it);
  };
  // Las partes, en el orden de la escala: la hipótesis que se dibuja (nadie la usó) o lo nuevo con evidencia encima.
  for (const id of o.partes) {
    const p = o.posiciones[id];
    if (estadoDeLaParte(p) === "propuesta") sumar(p?.pendiente);
  }
  // Lo demás de la pieza (y un nivel de una parte que no cuenta, si lo hubiera), sin repetir.
  for (const it of o.revisablesDeLaEscala) sumar(it);
  return out;
}

export interface QuienValido {
  /** El correo de quien validó (null: no quedó registrado, o lo hizo un script). */
  por: string | null;
  en: string;
}

export interface CuentaDeLaValidacion {
  /** Partes con algo propuesto por Nexus que nadie validó. */
  porValidar: number;
  /**
   * De esas, las que el diagnóstico dibuja con lo propuesto (origen «propuesto»), en un equipo que ve el cliente: las que
   * «Publicar» valida (9 dic). Las demás quedan por revisar: lo validado con algo nuevo debajo que no pesa más (se ve lo
   * validado y la sugerencia espera), o lo de un equipo que el cliente no ve.
   */
  alPublicar: number;
  validadas: number;
  sinDato: number;
  /** Las partes que tienen algo: validadas + por validar («Faltan 4 de 12»). */
  conAlgo: number;
  /** Lo demás que propuso Nexus en esta pieza y no es el nivel de una parte. */
  otras: number;
  /** Quiénes validaron (sin repetir, el más reciente primero) y la última vez. Sin registro, vacío. */
  quienes: string[];
  ultima: string | null;
}

export function cuentaDeLaValidacion(o: {
  partes: readonly string[];
  posiciones: Readonly<Record<string, PosicionEnElMapa>>;
  /** Lo confirmado (`contenido.chequeo`): de ahí sale quién validó cada parte. */
  confirmado: Readonly<Record<string, Pick<EstimadoGuardado, "validada">>>;
  pendientes: readonly ItemPropuesto[];
  /** Si la parte es de un equipo que ve el cliente (`alClienteSegun`). Sin él, todas: publicar valida solo esas. */
  alCliente?: (dimensionId: string) => boolean;
}): CuentaDeLaValidacion {
  let porValidar = 0;
  let alPublicar = 0;
  let validadas = 0;
  let sinDato = 0;
  const marcas: QuienValido[] = [];
  for (const id of o.partes) {
    const e = estadoDeLaParte(o.posiciones[id]);
    if (e === "propuesta") {
      porValidar++;
      if (entraPorLoPropuesto(o.posiciones[id]) && (o.alCliente?.(id) ?? true)) alPublicar++;
    } else if (e === "sinDato") sinDato++;
    else {
      validadas++;
      const v = o.confirmado[id]?.validada;
      if (v?.en && !Number.isNaN(Date.parse(v.en))) marcas.push(v);
    }
  }
  const partes = new Set(o.partes);
  const otras = o.pendientes.filter((it) => !(it.destino.tipo === "nivel" && partes.has(it.destino.dimensionId))).length;
  marcas.sort((a, b) => Date.parse(b.en) - Date.parse(a.en));
  const quienes = [...new Set(marcas.map((m) => m.por).filter((x): x is string => !!x))];
  return { porValidar, alPublicar, validadas, sinDato, conAlgo: porValidar + validadas, otras, quienes, ultima: marcas[0]?.en ?? null };
}

/** «marco.perez@smarteam…» → «Marco»; el tuyo, «ti». */
export function nombreDeQuienValido(correo: string, miCorreo?: string | null): string {
  if (miCorreo && correo.toLowerCase() === miCorreo.toLowerCase()) return "ti";
  const local = correo.split("@")[0] ?? correo;
  const primero = local.split(/[._-]+/).find(Boolean) ?? local;
  return primero.charAt(0).toUpperCase() + primero.slice(1);
}

const enLista = (xs: readonly string[]) => (xs.length <= 1 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} y ${xs[xs.length - 1]}`);

/**
 * La línea de arriba del diagnóstico (9 dic): «8 de 12 partes propuestas por Nexus · se validan al publicar», o «Niveles
 * validados por Marco · 26 nov» cuando no queda nada propuesto (27 nov, Elías: «¿qué es lo de validado?»: dice qué se
 * validó). Lo propuesto que no está en el diagnóstico (algo nuevo debajo de lo validado, otros cambios de la pieza) va como
 * «N por revisar»: publicar no lo toca. Lo «sin dato» va aparte, como enlace a «Para completar el diagnóstico»
 * (`c.sinDato`). null: todavía no hay nada (ni propuesto ni validado).
 */
export function lineaDeLaValidacion(c: CuentaDeLaValidacion, miCorreo?: string | null): { texto: string; completa: boolean } | null {
  const porRevisar = c.porValidar - c.alPublicar + c.otras;
  if (!c.conAlgo && !c.otras) return null;
  if (c.alPublicar > 0 || porRevisar > 0) {
    const revisar = porRevisar ? `${porRevisar} por revisar` : "";
    if (!c.alPublicar) return { texto: `Falta revisar ${porRevisar} ${porRevisar === 1 ? "cambio" : "cambios"} que propuso Nexus`, completa: false };
    return {
      texto: `${c.alPublicar} de ${c.conAlgo} ${c.conAlgo === 1 ? "parte propuesta" : "partes propuestas"} por Nexus · se validan al publicar${revisar ? ` · ${revisar}` : ""}`,
      completa: false,
    };
  }
  if (!c.quienes.length) return { texto: `Niveles validados${c.ultima ? ` · ${diaCorto(c.ultima)}` : ""}`, completa: true };
  const nombres = [...new Set(c.quienes.slice(0, 3).map((q) => nombreDeQuienValido(q, miCorreo)))];
  const mas = c.quienes.length > 3 ? ` y ${c.quienes.length - 3} más` : "";
  return { texto: `Niveles validados por ${enLista(nombres)}${mas}${c.ultima ? ` · ${diaCorto(c.ultima)}` : ""}`, completa: true };
}

/** El enlace a «Para completar el diagnóstico»: «9 sin dato: respóndelas para afinar el resultado». null sin nada sin dato. */
export function enlaceDeLoSinDato(sinDato: number): string | null {
  if (!sinDato) return null;
  return `${sinDato} sin dato: ${sinDato === 1 ? "respóndela" : "respóndelas"} para afinar el resultado`;
}

/** Lo que dice la fila del diagnóstico en el menú de la izquierda: cuánto propuso Nexus, o ✓ cuando no queda nada. */
export function marcaDelRiel(c: CuentaDeLaValidacion): { corto: string; largo: string; estado: "pendiente" | "generada" | "vacia" } {
  const n = c.porValidar + c.otras;
  if (n > 0) {
    const revisar = c.porValidar - c.alPublicar + c.otras;
    const propuestas = c.alPublicar ? `${c.alPublicar} ${c.alPublicar === 1 ? "parte propuesta" : "partes propuestas"} por Nexus` : "";
    const otras = revisar ? `${revisar} ${revisar === 1 ? "cambio" : "cambios"} por revisar` : "";
    return { corto: String(n), largo: [propuestas, otras].filter(Boolean).join(" y "), estado: "pendiente" };
  }
  if (c.validadas > 0) return { corto: "✓", largo: c.sinDato ? `Todo validado · ${c.sinDato} sin dato` : "Todo validado", estado: "generada" };
  return { corto: "", largo: "Todavía sin nada", estado: "vacia" };
}

// ── «Generar con Nexus»: un solo botón de la IA, un solo proceso ─────────────────────────────────────────────────────

export type AccionDeNexus = "generar" | "esperar";

/**
 * Qué hace «Generar con Nexus» / «Actualizar con Nexus» (9 dic; antes `queHaceActualizar`, que hacía cumplir el orden
 * ubicar → validar → rehacer el Resumen con un clic por paso). Ahora es UN proceso: lee lo nuevo, propone los niveles y
 * escribe el diagnóstico con todo (lo validado y lo propuesto), y el servidor encadena los dos pasos
 * (agente.ts › `luegoElDiagnostico`). Nada espera a que alguien valide: lo propuesto entra con su marca y se valida al
 * publicar.
 *   1. Nexus ya está leyendo o escribiendo: espera.
 *   2. Hay algo que la escala no leyó (reuniones, notas del equipo, una reunión que cambió de clase): lee y escribe
 *      (`ubicar`).
 *   3. El diagnóstico falta, quedó atrás de los niveles o de lo que se contó, o su corrida se detuvo, y no hay nada nuevo
 *      que leer: solo lo escribe otra vez (no gasta una lectura que no trae nada).
 *   4. Todo al día: vuelve a leer todo y a escribirlo, sin destacarse.
 * Nada se publica solo: el cliente sigue viendo lo último que se publicó.
 */
export function queHaceGenerar(o: {
  /** La línea de la ubicación (`lineaDeLaEscala`): su estado y si su botón era el destacado. */
  linea: { estado: "ubicando" | "sinReuniones" | "sinUbicar" | "nuevas" | "resumenAtrasado" | "alDia"; boton: { fuerte: boolean } };
  /** El diagnóstico tiene algo (validado o propuesto). */
  conAlgo: boolean;
  resumen: {
    hay: boolean;
    corriendo: boolean;
    /** Se detuvo sin terminar (no late): se puede volver a pedir. */
    detenida: boolean;
    /** Los niveles o lo contado cambió después de escribirlo, o está en un formato viejo. */
    atrasado: boolean;
  };
}): { accion: AccionDeNexus; ubicar: boolean; fuerte: boolean; queHace: string; soloSiPropone?: boolean } {
  if (o.linea.estado === "ubicando") return { accion: "esperar", ubicar: false, fuerte: false, queHace: "Nexus está leyendo lo nuevo" };
  if (o.resumen.corriendo) return { accion: "esperar", ubicar: false, fuerte: false, queHace: "Nexus está escribiendo el diagnóstico" };
  const hayQueLeer = o.linea.estado === "sinUbicar" || o.linea.estado === "nuevas" || (o.linea.estado === "resumenAtrasado" && o.linea.boton.fuerte);
  if (hayQueLeer) return { accion: "generar", ubicar: true, fuerte: true, queHace: "Lee lo nuevo, propone los niveles y escribe el diagnóstico" };
  const escribir = o.resumen.detenida || (!o.resumen.hay && o.conAlgo) || (o.resumen.hay && (o.resumen.atrasado || o.linea.estado === "resumenAtrasado"));
  if (escribir) return { accion: "generar", ubicar: false, fuerte: true, queHace: o.resumen.hay ? "Vuelve a escribir el diagnóstico con lo que hay" : "Escribe el diagnóstico con lo que hay" };
  /* Todo al día (revisión del 9 dic): vuelve a leer, y el diagnóstico se escribe otra vez solo si la lectura propone algo.
     Sin eso, un clic «por las dudas» pagaba un diagnóstico igual al que ya estaba. */
  if (o.resumen.hay) return { accion: "generar", ubicar: true, fuerte: false, queHace: "Vuelve a leer todo; si encuentra algo nuevo, escribe otra vez el diagnóstico", soloSiPropone: true };
  return { accion: "generar", ubicar: true, fuerte: true, queHace: "Vuelve a leer todo y a escribir el diagnóstico" };
}

/**
 * Si una parte es de un equipo que ve el cliente, con la regla de la página (`areasParaElCliente`): con equipos elegidos en
 * «Qué equipos ve», solo esos; sin elegir, los que están en juego (las partes que se cuentan ya lo están). «Publicar» valida
 * solo lo de esos equipos (`escalaAlPublicar`), y la línea de arriba dice lo mismo (revisión del 9 dic).
 */
export function alClienteSegun(elegidas: readonly string[] | undefined): (dimensionId: string) => boolean {
  return (id) => !elegidas || elegidas.includes(id.slice(0, id.indexOf(".")));
}

/**
 * Lo propuesto por Nexus que está en el diagnóstico, por su nombre («Ventas › Seguimiento de oportunidades»): arriba del
 * diagnóstico, para que se sepa qué valida «Publicar» (9 dic; antes decía que eso no entraba hasta validarlo). null si no
 * queda ninguna.
 */
export function partesPropuestasPorNexus(
  areas: readonly { nombre: string; dimensiones: readonly { id: string; nombre: string; aplica: boolean }[] }[],
  partes: readonly string[],
  posiciones: Readonly<Record<string, Pick<PosicionEnElMapa, "origen" | "pendiente">>>,
): string | null {
  const cuentan = new Set(partes);
  const nombres = areas.flatMap((a) =>
    a.dimensiones.filter((d) => d.aplica && cuentan.has(d.id) && entraPorLoPropuesto(posiciones[d.id])).map((d) => `${a.nombre} › ${d.nombre}`),
  );
  if (!nombres.length) return null;
  const n = nombres.length;
  // Después de generar es lo normal tener muchas: se nombran las primeras (la marca de cada tarjeta dice el resto).
  const lista = n > MAX_NOMBRADAS ? `${nombres.slice(0, MAX_NOMBRADAS - 1).join(", ")} y ${n - (MAX_NOMBRADAS - 1)} más` : nombres.join(", ");
  return `${n === 1 ? "Propuesta" : "Propuestas"} por Nexus, ya en el diagnóstico: ${lista}. ${n === 1 ? "Se valida" : "Se validan"} al publicar.`;
}

/** Cuántas partes propuestas se nombran arriba del diagnóstico antes de «y N más». */
const MAX_NOMBRADAS = 4;

/**
 * Cuántas partes de un área (las que aplican) están validadas, propuestas por Nexus (en el diagnóstico, se validan al
 * publicar: `porValidar`), por revisar (algo nuevo debajo de lo validado, que publicar no valida) o sin dato. Las mismas
 * reglas que la línea de arriba (`cuentaDeLaValidacion`).
 */
export function validacionDelArea(
  dimensiones: readonly { id: string; aplica: boolean }[],
  posiciones: Readonly<Record<string, PosicionEnElMapa>>,
): { validadas: number; porValidar: number; porRevisar: number; sinDato: number } {
  const c = { validadas: 0, porValidar: 0, porRevisar: 0, sinDato: 0 };
  for (const d of dimensiones) {
    if (!d.aplica) continue;
    const e = estadoDeLaParte(posiciones[d.id]);
    if (e === "validada") c.validadas++;
    else if (e === "sinDato") c.sinDato++;
    else if (entraPorLoPropuesto(posiciones[d.id])) c.porValidar++;
    else c.porRevisar++;
  }
  return c;
}

/**
 * «8 validadas · 2 propuestas por Nexus · 1 por revisar · 1 sin dato» (con `de`, «8 de 12 validadas…»): una sola redacción
 * para lo interno. Hasta el 9 dic decía «2 por validar»: lo propuesto ya está en el diagnóstico y se valida al publicar.
 */
export function fraseDeLaValidacion(c: { validadas: number; porValidar: number; porRevisar?: number; sinDato: number }, de?: number): string {
  const validadas = `${c.validadas}${de !== undefined ? ` de ${de}` : ""} ${c.validadas === 1 && de === undefined ? "validada" : "validadas"}`;
  const propuestas = c.porValidar ? `${c.porValidar} ${c.porValidar === 1 ? "propuesta" : "propuestas"} por Nexus` : null;
  const porRevisar = c.porRevisar ? `${c.porRevisar} por revisar` : null;
  return [validadas, propuestas, porRevisar, c.sinDato ? `${c.sinDato} sin dato` : null].filter(Boolean).join(" · ");
}

// ── Arriba del diagnóstico: qué franja se ve (27 nov, Elías: «la misma información, mejor ordenada») ─────────────────

/**
 * Por qué el diagnóstico quedó atrás, en palabras: lo que la franja amarilla dice al lado de «Actualizar con Nexus». Validar
 * lo propuesto ya no lo deja atrás (9 dic): el diagnóstico se escribió con eso mismo.
 */
export function porQueQuedoAtras(o: {
  detenida: boolean;
  escalaCambio: boolean;
  /** Notas o respuestas que llegaron después de que el Resumen empezó a leer. */
  notas: number;
  formatoViejo: boolean;
  /** El texto de la línea de la ubicación cuando ella dice que el Resumen quedó atrás (reuniones nuevas, cortadas…). */
  lineaAtrasada: string | null;
}): string {
  if (o.detenida) return "Nexus se detuvo antes de terminar.";
  if (o.escalaCambio) return "Los niveles se movieron después de generarlo.";
  if (o.notas > 0) return o.notas === 1 ? "Llegó una respuesta o nota que todavía no leyó." : `Llegaron ${o.notas} respuestas o notas que todavía no leyó.`;
  if (o.formatoViejo) return "Está en el formato del 9 nov: actualizarlo lo pasa al resumen ejecutivo y conserva lo que escribiste.";
  return o.lineaAtrasada ?? "Hay algo nuevo que todavía no leyó.";
}

/**
 * Qué va debajo de la línea de estado, arriba de la página (con el botón al lado, siempre: 9 dic):
 *   · «sinDiagnostico»: todavía no hay diagnóstico. Un solo recuadro con el botón y el estado adentro.
 *   · «nuevo»: hay algo que la escala no leyó (franja con lo nuevo).
 *   · «atras»: el diagnóstico quedó atrás de los niveles o de lo contado (franja amarilla con el porqué).
 *   · null: nada urgente, o Nexus está trabajando (lo dice su progreso); «Actualizar con Nexus» va al final de la línea de
 *     estado, sin destacarse.
 */
export type FranjaDeArriba = "sinDiagnostico" | "atras" | "nuevo" | null;
export function franjaDeArriba(o: { hayResumen: boolean; accion: AccionDeNexus; ubicar: boolean; fuerte: boolean; atrasado: boolean }): FranjaDeArriba {
  if (!o.hayResumen) return "sinDiagnostico";
  if (o.accion === "esperar") return null;
  if (o.fuerte) return o.ubicar ? "nuevo" : "atras";
  if (o.atrasado) return "atras";
  return null;
}
