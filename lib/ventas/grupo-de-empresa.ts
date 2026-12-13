/**
 * lib/ventas/grupo-de-empresa.ts — LAS VENTAS DE UNA EMPRESA CON UNIDADES SE CUBREN CON LO FACTURADO DE TODAS SUS
 * UNIDADES (2026-12-13, decisión de Elías). PURO: sin Prisma, sin red, sin reloj.
 *
 * Una empresa con unidades es una ficha `EMPRESA` y sus unidades le cuelgan por `Client.comparteDominioConId`
 * (DECISIONS «La empresa arriba de sus unidades»). Una venta puede quedar en una unidad que no tiene cuenta de cobro,
 * o en la empresa misma, mientras la plata se factura en la cuenta de otra unidad. Caso real: el RevOps de FACO
 * (US$24.000) cuelga de «Faco», sin cuenta, y se cobra en la cuenta de FACO · Honda. Elías decidió no fusionar las
 * fichas: la cobertura de ventas compara la empresa entera, ventas contra cobros, como un solo grupo.
 *
 * El grupo de una ficha es su empresa (`comparteDominioConId`); el de la empresa, ella misma. Una ficha sin unidades
 * no tiene grupo y se compara sola, como siempre. Que nada se cuente dos veces lo sigue cuidando `clasificarVentas`:
 * cada venta usa primero lo de su ficha y después lo que sobra en el grupo, y lo que la cubre se descuenta.
 */

export interface FichaDeGrupo {
  id: string;
  /** La empresa de esta unidad. null = la ficha no cuelga de nadie. */
  comparteDominioConId: string | null;
}

/**
 * ficha → la llave de su grupo, solo para las fichas que están en un grupo (las unidades y su empresa). Una ficha que
 * no aparece se compara sola.
 */
export function gruposDeEmpresa(fichas: readonly FichaDeGrupo[]): Map<string, string> {
  const padre = new Map<string, string>();
  for (const f of fichas) if (f.comparteDominioConId && f.comparteDominioConId !== f.id) padre.set(f.id, f.comparteDominioConId);
  /* La cabeza se busca subiendo hasta la ficha que no cuelga de nadie: una ficha colgada de otra que también cuelga (hoy
     no hay ninguna) cae en el mismo grupo sin importar el orden en que llegan. Un ciclo se corta en la última vista. */
  const cabeza = (id: string): string => {
    const vistas = new Set<string>([id]);
    let actual = id;
    for (let p = padre.get(actual); p && !vistas.has(p); p = padre.get(actual)) {
      vistas.add(p);
      actual = p;
    }
    return actual;
  };
  const grupos = new Map<string, string>();
  for (const id of padre.keys()) {
    const c = cabeza(id);
    grupos.set(id, c);
    grupos.set(c, c);
  }
  return grupos;
}
