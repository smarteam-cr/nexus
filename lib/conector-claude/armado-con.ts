/**
 * lib/conector-claude/armado-con.ts — lo que `subir_documento` responde sobre las reuniones con que Claude armó el
 * documento («Armado con:», 2026-12-09). PURO (la prueba está en ./atajos.test.ts).
 *
 * ⛔ Una reunión que no quedó se nombra solo por el id que mandó Claude: nunca se dice de qué cuenta es ni su título.
 * La subida no se rechaza por eso (Nexus no obstaculiza): el documento entra igual.
 */

/** Cuántas reuniones se pueden decir por subida: holgado (una cuenta grande tiene cientos), y va en el esquema para que Claude lo vea. */
export const TOPE_DE_REUNIONES_USADAS = 200;

export interface ArmadoCon {
  reunionesGuardadas: number;
  reunionesFuera?: string[];
  nota?: string;
}

/** Cuántas quedaron y cuáles no (no son de la cuenta, no existen o todavía no ocurrieron). */
export function armadoCon(guardadas: number, fuera: readonly string[]): ArmadoCon {
  if (!fuera.length) return { reunionesGuardadas: guardadas };
  const una = fuera.length === 1;
  return {
    reunionesGuardadas: guardadas,
    reunionesFuera: [...fuera],
    nota: `${una ? "Una reunión no quedó" : `${fuera.length} reuniones no quedaron`} en «Armado con:» porque no ${una ? "es" : "son"} de esta cuenta, no existe${una ? "" : "n"} o todavía no ${una ? "ocurrió" : "ocurrieron"}. El documento sí se subió.`,
  };
}
