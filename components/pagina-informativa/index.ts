/**
 * components/pagina-informativa — la plantilla de las páginas internas que solo explican algo (cómo funciona una
 * herramienta, qué hace, sus reglas). Diseño aprobado el 2026-12-12 en Claude Design, con el sistema «Nexus · interfaz
 * interna»: https://claude.ai/artifact/9qvNZvkY847fnAerYvPeTM (la mesa «Las piezas de la plantilla» tiene cada pieza
 * con sus medidas). La usa hoy «Conector de Claude › Cómo funciona».
 *
 * Una página toma solo las piezas que necesita, en este orden: la cabecera de siempre (PageHeader y pestañas), 1 · Portada,
 * 2 · PasosNumerados, 3 · Qué puede hacer (GrupoDeCapacidades + TarjetaDeCapacidad), 4 · LoQueNoHace, 5 · Reglas
 * (ListaDeReglas + TarjetaDeRegla, ReglaConCifras); y donde hagan falta, 6 · el aviso (el <Alert variant="info"> de
 * components/ui, pegado a lo que condiciona), 7 · Consejo y 8 · PreguntasFrecuentes.
 *
 * El contenedor: el `SHELL_*` de la página con FONDO_DE_PAGINA, y adentro PILA_DE_LA_PAGINA (medidas.ts); el loading.tsx
 * usa las mismas constantes.
 */
export { default as Bloque } from "./Bloque";
export { default as Cifra, type DatoDeCifra } from "./Cifra";
export { default as Consejo, ENLACE_INFORMATIVO } from "./Consejo";
export { default as Icono } from "./Icono";
export { default as LoQueNoHace } from "./LoQueNoHace";
export { default as PasosNumerados, Fuerte, PieDeLosPasos } from "./PasosNumerados";
export { default as Portada } from "./Portada";
export { default as PreguntasFrecuentes, type PreguntaFrecuente } from "./PreguntasFrecuentes";
export { GrupoDeCapacidades, TarjetaDeCapacidad, type TonoDeCapacidad } from "./Capacidades";
export { ListaDeReglas, ReglaConCifras, TarjetaDeRegla } from "./Reglas";
export * from "./medidas";
