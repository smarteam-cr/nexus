/**
 * lib/plantillas/secciones/ficha.ts — «La ficha»: los datos que identifican un proceso o una intención de negocio, en una
 * tabla de dos columnas con los obligatorios marcados (16 dic). PURO.
 *
 * La usan «Proceso» e «Intención de negocio», cada una con su clave, su nombre y su columna: no es un bloque común todavía
 * (un bloque común nuevo entra primero al catálogo de Claude Design). Si se aprueba como bloque, pasa a catalogo.ts.
 */
import { sinTildes } from "../estructura";
import { conObligatorio, despuesDe, tabla, type Obligatorio } from "./html";
import { propia, type Seccion } from "./seccion";

export interface FilaDeFicha {
  dato: string;
  valor: string;
  /** Un dato obligatorio: su clave y cómo se nombra en el aviso. El patrón sale del rótulo del dato. */
  obligatorio?: { clave: string; nombre: string };
}

export function ficha(d: {
  clave: string;
  nombre: string;
  palabras: readonly string[];
  /** El rótulo de la segunda columna («El proceso», «La intención»). */
  columna: string;
  titulo: string;
  bajada: string;
  filas: readonly FilaDeFicha[];
}): Seccion {
  return propia({
    clave: d.clave,
    nombre: d.nombre,
    palabras: d.palabras,
    cabeza: { rotulo: d.nombre, titulo: d.titulo, bajada: d.bajada },
    cuerpo: tabla(
      [{ texto: "Dato", ancho: "24%" }, d.columna],
      d.filas.map((f) => {
        const o: Obligatorio | undefined = f.obligatorio
          ? {
              ...f.obligatorio,
              patron: despuesDe(sinTildes(f.dato).toLowerCase()),
            }
          : undefined;
        // El valor va en un <p>: así un dato sin llenar se lee como hueco y no como el rótulo de la fila.
        return [f.dato, conObligatorio(o, `<p style="margin:0">${f.valor}</p>`)];
      }),
    ),
  });
}
