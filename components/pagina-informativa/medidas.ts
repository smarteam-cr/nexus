/**
 * Las medidas que comparten las piezas de una página informativa y su esqueleto de carga (sistema «Nexus · interfaz
 * interna», plantilla aprobada el 2026-12-12 en Claude Design: https://claude.ai/artifact/9qvNZvkY847fnAerYvPeTM).
 * Van en px exactos, como las da el diseño: si se cambian acá, cambian en todas las páginas y en sus esqueletos.
 */

/** El fondo de la página: gris azulado detrás de las tarjetas. Se suma al `SHELL_*` de la página y de su loading.tsx. */
export const FONDO_DE_PAGINA = "flex-1 bg-page";

/** Entre los bloques de la página. */
export const PILA_DE_LA_PAGINA = "flex flex-col gap-[20px]";

/** La tarjeta: blanca, borde casi invisible, esquinas de 20 px; la separa del fondo la sombra suave. */
export const TARJETA = "rounded-[20px] border border-line bg-surface shadow-card";

/** El título de un bloque (h2). */
export const TITULO_DE_BLOQUE = "text-[18px] leading-[26px] font-semibold tracking-[-0.01em] text-fg-title";

/** El título de una tarjeta (h3). */
export const TITULO_DE_TARJETA = "text-[15px] leading-[21px] font-semibold text-fg-title";

/** El texto de una tarjeta. */
export const TEXTO_DE_TARJETA = "text-[13.5px] leading-[20px] text-fg-secondary";

/** La casilla de 36 px que lleva el ícono de una tarjeta. El color lo pone el tono. */
export const CASILLA_DEL_ICONO = "flex size-[36px] flex-none items-center justify-center rounded-[10px]";

/** Las grillas que se acomodan solas al ancho: cuántas columnas entran con el mínimo de cada tarjeta. */
export const GRILLA_DE_PASOS = "grid gap-[16px] grid-cols-[repeat(auto-fit,minmax(min(260px,100%),1fr))]";
export const GRILLA_DE_TARJETAS = "grid gap-[16px] grid-cols-[repeat(auto-fit,minmax(min(300px,100%),1fr))]";
export const GRILLA_DE_REGLAS = "grid gap-[16px] grid-cols-[repeat(auto-fit,minmax(min(420px,100%),1fr))]";
export const GRILLA_DE_LO_QUE_NO_HACE = "grid gap-[12px] grid-cols-[repeat(auto-fit,minmax(min(240px,100%),1fr))]";
export const GRILLA_DE_CIFRAS_DE_REGLA = "grid gap-[12px] grid-cols-[repeat(auto-fit,minmax(min(200px,100%),1fr))]";

/* Las cajas de cada pieza: las usan la pieza y el esqueleto, para que la silueta gris calce con lo que llega. */

/** La portada: el degradado del hero, el único de la página. */
export const CAJA_DE_LA_PORTADA =
  "flex flex-wrap items-center gap-[32px] rounded-[24px] bg-linear-105 from-hero-from via-hero-mid via-52% to-hero-to px-[32px] py-[28px]";
/** La columna del texto de la portada (rótulo, título y cuerpo). */
export const TEXTO_DE_LA_PORTADA = "flex min-w-0 flex-[999_1_520px] flex-col gap-[10px]";
/** El rótulo de la portada («Qué es»). */
export const ROTULO_DE_LA_PORTADA = "text-[10.5px] leading-[14px] font-semibold uppercase tracking-[0.14em] text-fg-muted";
/** La grilla de las cifras de la portada; las columnas las pone cuántas hay. */
export const CIFRAS_DE_LA_PORTADA = "grid flex-[1_1_400px] gap-[16px]";

/** Las columnas de las cifras de la portada según cuántas hay (de 1 a 3). */
export const COLUMNAS_DE_CIFRAS = ["", "grid-cols-1", "grid-cols-2", "grid-cols-3"] as const;

/** La tarjeta de una capacidad y el subtítulo de su grupo («Solo lee: no cambia nada»). */
export const TARJETA_DE_CAPACIDAD = `${TARJETA} flex flex-col gap-[10px] p-[20px]`;
export const SUBTITULO_DE_GRUPO = "flex items-center gap-[8px] text-[13px] leading-[19px] font-semibold text-fg-secondary";

/** Los ejemplos de una capacidad (cómo se le pide): una caja sobre el fondo de la página, debajo del texto. */
export const CAJA_DE_EJEMPLOS = "flex flex-col gap-[6px] rounded-[12px] bg-page px-[12px] py-[10px]";
/** El rótulo de los ejemplos y la nota de una tarjeta (quién la puede usar, por ejemplo). */
export const ROTULO_DE_EJEMPLOS = "text-[11.5px] leading-[16px] font-semibold text-fg-muted";
export const NOTA_DE_TARJETA = "text-[12.5px] leading-[18px] text-fg-muted";

/** La tarjeta de un paso y el círculo con su número. */
export const TARJETA_DE_PASO = `${TARJETA} flex items-start gap-[14px] p-[20px]`;
export const CIRCULO_DEL_PASO =
  "flex size-[30px] flex-none items-center justify-center rounded-full border border-info-line bg-info-surface text-[14px] font-semibold text-brand-ink";

/** La nota corta al lado del título de un bloque. */
export const NOTA_DE_BLOQUE = "text-[13px] leading-[19px] text-fg-muted";
/** La fila del título de un bloque con su nota. */
export const CABEZA_DE_BLOQUE = "flex flex-wrap items-baseline gap-x-[12px] gap-y-[4px]";

/** La tarjeta de «Lo que no hace» y el círculo de cada ✕. */
export const TARJETA_DE_LO_QUE_NO_HACE = `${TARJETA} flex flex-col gap-[14px] px-[24px] py-[20px]`;
export const CIRCULO_DEL_NO =
  "flex size-[24px] flex-none items-center justify-center rounded-full bg-surface-hover text-[12px] font-semibold text-fg-muted";

/** La tarjeta de una regla, la de una regla con cifras y la caja de cada cifra. */
export const TARJETA_DE_REGLA = `${TARJETA} flex items-start gap-[14px] p-[20px]`;
export const TARJETA_DE_REGLA_CON_CIFRAS = `${TARJETA} flex flex-col gap-[16px] px-[24px] py-[20px]`;
export const CASILLA_NEUTRA = `${CASILLA_DEL_ICONO} bg-surface-hover text-fg-muted`;
export const CAJA_DE_CIFRA_DE_REGLA = "rounded-[14px] bg-page px-[16px] py-[14px]";

/** La franja del consejo. */
export const CAJA_DEL_CONSEJO =
  "flex items-start gap-[10px] rounded-[14px] border border-info-line bg-info-surface px-[16px] py-[12px] text-[13.5px] leading-[20px] text-fg";

/** La fila de una pregunta frecuente (el botón; en el esqueleto, su texto). */
export const FILA_DE_PREGUNTA =
  "flex min-h-[48px] w-full items-center justify-between gap-[12px] px-[20px] py-[14px] text-left text-[14px] leading-[20px] font-semibold text-fg";
