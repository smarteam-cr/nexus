/**
 * lib/exploraciones/lo-propuesto-en-el-diagnostico.ts — LO PROPUESTO ENTRA AL DIAGNÓSTICO (9 dic, Elías probando TEC · TAE:
 * «hay que generar con toda la información y aprobar el entregable final, no validar adentro primero»). PURO y client-safe.
 *
 * El Diagnóstico de rendimiento se arma, se revisa y se publica con lo validado Y con lo que propuso Nexus: en cada parte,
 * el nivel que dibuja el mapa (`posicionesDelMapa`: lo validado, salvo que lo propuesto pese más; la misma regla del radar
 * de «Comparar áreas»). Adentro, lo propuesto lleva la marca «Propuesto por Nexus» con su cita; PUBLICAR lo valida de una
 * vez (acceso-a-la-escala.ts › `publicarLaEscala`), así que lo que el cliente ve es exactamente lo que se revisó.
 *
 * Sin una pista del cliente no hay nivel (DECISIONS «Preventa: sin una pista del cliente, no hay diagnóstico»): lo que entra
 * es solo lo propuesto vigente (`propuestaVigente` + `destinoValido`), así que las partes sin dato siguen sin nivel.
 *
 * Un solo cálculo para todo lo que lee el diagnóstico por dentro: la página interna, el Resumen, la descripción de cada área
 * y lo que dice «Publicar». La página pública (`escalaParaElCliente`) sigue leyendo solo lo validado: su foto se saca
 * después de validar.
 */
import { aplicarOperaciones, destinoValido, propuestaVigente, type EstadoDeExploracion, type FuenteCitada, type ItemPropuesto, type Validador, type Validez } from "./contenido";
import { posicionesDelMapa, type PosicionEnElMapa } from "./mapa";
import { entraPorLoPropuesto, partesQueCuentan } from "./validar-la-escala";

interface AreaConPartes {
  id: string;
  dimensiones: readonly { id: string; aplica: boolean }[];
}

/**
 * Lo propuesto que está en el diagnóstico: en cada parte que cuenta, la sugerencia de Nexus cuyo nivel es el que se dibuja
 * (origen «propuesto»). Lo propuesto que queda debajo de lo validado (algo nuevo con el mismo peso, `porRevisar`) no está:
 * se ve lo validado, y esa sugerencia sigue en «Validar (N)» para quien quiera mirarla. En el orden de la escala.
 */
export function propuestasDelDiagnostico(partes: readonly string[], posiciones: Readonly<Record<string, PosicionEnElMapa>>): ItemPropuesto[] {
  return partes.flatMap((id) => {
    const p = posiciones[id];
    return entraPorLoPropuesto(p) ? [p.pendiente] : [];
  });
}

/** Lo propuesto del diagnóstico de una exploración, con lo pendiente que todavía tiene dónde ir. */
export function loPropuestoQueEntra(estado: EstadoDeExploracion, areas: readonly AreaConPartes[], validez: Validez): ItemPropuesto[] {
  const pendientes = propuestaVigente(estado).filter((it) => destinoValido(it.destino, validez));
  const posiciones = posicionesDelMapa(estado, pendientes);
  return propuestasDelDiagnostico(partesQueCuentan(areas, estado.areas, posiciones), posiciones);
}

/**
 * El estado con lo propuesto como si se hubiera usado: lo que se arma y se revisa, y lo que va a quedar al publicar. Pasa
 * por la MISMA operación con que publicar lo valida (`usarVarias`), así que el nivel, la fuente y la frase son los que van a
 * quedar. Solo cambia lo confirmado de esas partes, sin la marca de quién la validó (nadie la validó todavía): lo demás del
 * estado (lo propuesto, lo leído, las notas) queda como estaba. `usadas`: las que entraron de verdad (una que la operación
 * no acepta no entra, ni acá ni al publicar), las que «Publicar» cuenta y valida.
 */
export function conLoPropuesto(
  estado: EstadoDeExploracion,
  propuestas: readonly ItemPropuesto[],
  validez: Validez,
  validador: Validador,
): { estado: EstadoDeExploracion; usadas: ItemPropuesto[] } {
  if (!propuestas.length) return { estado, usadas: [] };
  const r = aplicarOperaciones(estado, [{ op: "usarVarias", items: propuestas.map((it) => ({ itemId: it.id })) }], validez, validador);
  if (!r.ok) return { estado, usadas: [] };
  const chequeo = { ...estado.contenido.chequeo };
  const usadas: ItemPropuesto[] = [];
  for (const it of propuestas) {
    if (it.destino.tipo !== "nivel") continue;
    const usado = r.estado.contenido.chequeo[it.destino.dimensionId];
    // `usarVarias` saca de lo propuesto lo que usó: si sigue ahí, no entró.
    if (!usado || r.estado.propuesta.items.some((x) => x.id === it.id)) continue;
    const sinMarca = { ...usado };
    delete sinMarca.validada;
    chequeo[it.destino.dimensionId] = sinMarca;
    usadas.push(it);
  }
  return { estado: { ...estado, contenido: { ...estado.contenido, chequeo } }, usadas };
}

/** Lo que dice la marca «Propuesto por Nexus» de una parte (solo adentro): de dónde sale, con su cita. */
export interface MarcaDeLaPropuesta {
  /** La sugerencia: «Validar» la usa sola, sin publicar. */
  itemId: string;
  /** La frase que lo respalda y de dónde es («Reunión del 3 dic: …»), si la hay. */
  cita: FuenteCitada | null;
  porQue: string | null;
}

/** La marca de cada parte propuesta, por su id. */
export function marcasDeLoPropuesto(propuestas: readonly ItemPropuesto[]): Record<string, MarcaDeLaPropuesta> {
  const out: Record<string, MarcaDeLaPropuesta> = {};
  for (const it of propuestas) {
    if (it.destino.tipo !== "nivel") continue;
    const v = it.valor as { porQue?: unknown } | null;
    out[it.destino.dimensionId] = {
      itemId: it.id,
      cita: it.fuentes.find((f) => !!f.cita) ?? null,
      porQue: typeof v?.porQue === "string" && v.porQue.trim() ? v.porQue : (it.razon ?? null),
    };
  }
  return out;
}

/**
 * ¿Lo que la pantalla dice que publicar valida es exactamente lo propuesto de hoy? (las mismas sugerencias, sin importar el
 * orden). Si Nexus propuso algo más mientras se revisaba, o alguien validó o descartó una, no: publicar no valida algo que
 * la persona no vio.
 */
export function sonLasMismasPropuestas(vistas: readonly string[] | null | undefined, hoy: readonly string[]): boolean {
  const a = new Set(vistas ?? []);
  if (a.size !== (vistas ?? []).length) return false;
  return a.size === hoy.length && hoy.every((id) => a.has(id));
}

/** «Valida 1 parte que propuso Nexus» / «Valida 8 partes que propuso Nexus». */
export function queValidaAlPublicar(n: number): string | null {
  if (!n) return null;
  return n === 1 ? "Publicar valida la parte que propuso Nexus." : `Publicar valida las ${n} partes que propuso Nexus.`;
}
