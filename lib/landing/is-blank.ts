/**
 * lib/landing/is-blank.ts — "¿esta sección tiene algo que mostrar?".
 *
 * En modo lectura (la vista del cliente y el PDF) una sección en blanco se OMITE: mostrar
 * el encabezado de una sección vacía es peor que no mostrarla. Vivía dentro de
 * `LandingView.tsx` sin un solo test; salió a `lib/` porque tiene una trampa que costó cara
 * y conviene poder ejercitarla.
 *
 * ── LA TRAMPA ────────────────────────────────────────────────────────────────
 * El chequeo NO corre sobre lo que se guardó, sino sobre el merge con el `empty` de la
 * definición. Y cualquier valor que no sea string/array/objeto —un número, un booleano—
 * cae al `false` final. Combinando las dos cosas: **un solo campo de presentación con
 * default vuelve la sección permanentemente NO-vacía**, y se imprime entera con todos sus
 * textos en blanco.
 *
 * Pasó en tres lugares a la vez:
 *   · `anchoRecurrente: "normal"` — un flag de LAYOUT en el `empty` de la sección de
 *     inversión de la propuesta web → esa sección no se omitía nunca.
 *   · `logoScale` — un NÚMERO en la portada: alcanzaba con que alguien ajustara el tamaño
 *     del logo para que una portada sin escribir reapareciera con el titular vacío.
 *   · `__lang` — metadato del idioma, mismo efecto.
 *
 * Y el vector real por el que eso llega al cliente: el botón "Limpiar" escribe ese mismo
 * `empty` y le dice al CSE *"Sección vaciada (el cliente no la verá)"*. Para esas secciones
 * el mensaje era FALSO — el CSE creía haberla borrado y salía igual.
 *
 * Por eso `NO_CONTENIDO`: son claves de presentación y metadatos, nunca contenido. Que
 * tengan valor no significa que la sección tenga algo que decir.
 */

/**
 * Claves que NO cuentan como contenido. Agregar una acá es decir "esto describe CÓMO se
 * ve la sección, no QUÉ dice" — si la duda existe, no va.
 */
export const NO_CONTENIDO = new Set([
  "logoScale", // tamaño del logo del cliente (número)
  "anchoRecurrente", // LEGACY: ancho del card recurrente, retirado el 2026-08-14. Se queda
  // en la lista porque el dato sobrevive en secciones viejas y sigue sin ser contenido.
  "buttonTarget", // en qué pestaña abre el CTA
  "__lang", // idioma del documento
  // De qué módulo de la biblioteca salió una sección insertada (solo el id, lib/landing/modulos-biblioteca.ts).
  // Sobrevive a «Limpiar» porque está fuera del schema: sin esta entrada, una sección vaciada quedaría
  // no-blank solo por la marca y se publicaría como un hueco con título.
  "__moduloId",
  // Las piezas de la sección (2026-10-23, lib/landing/partes.ts): en qué orden van el subtítulo, la intro y el cuerpo,
  // y cuáles se quitaron. Una sección vacía con las piezas reordenadas sigue vacía.
  "__partes",
  // La forma de las «Acciones coherentes» de un diagnóstico nuevo (2026-10-28, lib/canvas/acciones-del-enfoque.ts): dice
  // CÓMO se pinta la tabla, no QUÉ dice. Sin esta entrada, una sección sin acciones quedaría no-blank por la marca.
  "__forma",
  // El radar de la escala de rendimiento del diagnóstico (2026-12-03): sin dimensiones escritas, la sección está vacía.
  "__radar",
  // Moneda de la sección de inversión. El `<select>` la escribe apenas el CSE lo toca, así
  // que una sección donde SOLO eligió la moneda quedaría no-blank y se publicaría diciendo
  // "Montos en CRC" y nada más. Describe CÓMO se muestran los montos, no QUÉ dice.
  "moneda",
  // Slug del Hub de una línea de licencia (sección de Inversión). Es IDENTIDAD de la línea
  // —de dónde sale su ícono—, no algo que el cliente lea: una línea cuyo concepto, monto y
  // detalle quedaron vacíos no puede mantener viva a la sección solo porque conserva su slug.
  // Es la misma trampa de `anchoRecurrente`, con la que "Limpiar" mentía.
  "hub",
  // Alto del iframe de una sección personalizada. Está acá porque el CSE puede ajustarlo
  // en una sección cuyo HTML nunca pegó (o después de "Limpiar"): sin esta entrada, esa
  // sección vacía se publicaría y el cliente vería un hueco con título.
  "altoEmbed",
  // Los tres de la tabla de inversión dinámica. Son PRESENTACIÓN y ninguno sobrevive solo:
  // una línea apagada, una clasificada como mensual, o una sección donde solo se eligió el
  // plazo del contrato no tienen una palabra que mostrarle a nadie. Misma trampa de
  // `anchoRecurrente`, con la que el botón "Limpiar" mentía.
  "activa",
  "recurrencia",
  "contrato",
  // Cómo se presentan los montos ante el IVA de Costa Rica (`sin` · `mas` · `incluido`,
  // lib/landing/iva.ts). Es el mismo tipo de dato que `contrato`: dice CÓMO se leen los montos,
  // no QUÉ se cobra. Una sección donde solo se eligió el IVA no tiene nada que mostrar.
  "iva",
  // Lo que «Enviar a la propuesta» deja en la Inversión y en «Casos de uso» (2026-12-02,
  // lib/business-cases/casos-a-la-propuesta.ts): de qué caso es una línea o una fila, su precio mínimo, el tipo de cambio
  // con que se convirtió y la huella de lo enviado. Identidad y trabajo interno: ninguno dice nada por sí solo.
  "caso",
  "casoId",
  "minimo",
  "tipoDeCambio",
  "huella",
  // Apagador del aviso de la primera fase del cronograma ("puede ajustar el plan"). Una
  // sección donde SOLO se apagó el aviso no tiene una palabra que mostrarle a nadie: sin
  // esta entrada se publicaría el encabezado del plan sin una sola fase, y "Limpiar" volvería
  // a mentir — la misma trampa de `anchoRecurrente`.
  "avisoFase1",
  // Las PROPUESTAS de la IA que el cliente nunca ve (Entrega: el impacto y los objetivos). Una
  // sección que solo tiene propuestas sin aceptar no tiene nada que mostrarle: sin estas entradas
  // el cliente veía el título de la sección y nada debajo (2026-10-07).
  "kpisPropuestos",
  "objetivosPropuestos",
  // El porqué de una sección vacía (2026-10-29, lib/landing/por-que-vacia.ts): un aviso para el EQUIPO de que el agente no
  // encontró con qué llenarla. Sin esta entrada, la sección vacía con su porqué se publicaría como un título sin nada abajo.
  "__porQueVacia",
  // Lo que le falta a la sección (lib/landing/lo-que-falta.ts, 4 dic): un aviso del equipo, como el de arriba.
  "__falta",
]);

/** Una sección está "en blanco" si todos sus strings y arrays lo están. */
export function isBlank(v: unknown): boolean {
  if (v == null) return true;
  if (typeof v === "string") return v.trim() === "";
  if (Array.isArray(v)) return v.every(isBlank);
  if (typeof v === "object") {
    return Object.entries(v as Record<string, unknown>).every(
      ([k, val]) => NO_CONTENIDO.has(k) || isBlank(val),
    );
  }
  // Números y booleanos NO son contenido por sí solos, pero tampoco se puede decir que una
  // sección con un número real (una métrica, un precio) esté vacía. Se conserva el criterio
  // histórico —no vacío— y la excepción se declara por CLAVE arriba, que es lo que se puede
  // razonar leyendo la definición de la sección.
  return false;
}
