/**
 * lib/plantillas/secciones — LA BIBLIOTECA DE SECCIONES de las plantillas HTML del conector (11 dic; DECISIONS «Las
 * plantillas del conector se arman con secciones comunes»). Lo que las semillas componen: los bloques comunes del catálogo
 * de Claude Design (https://claude.ai/artifact/95fWCsz6aLa6umZYe9LD42), los chips, las piezas de HTML y el envoltorio de
 * una sección propia. Una semilla no escribe a mano ni un chip ni una sección: los pide aquí.
 */
export { BLOQUES, type ClaveDeBloque, type DefDeBloque } from "./catalogo";
export { AVANCE, ESTADO_DE_PROPIEDAD, ORIGEN, avance, bloquea, estadoDePropiedad, origen, sistema, type Avance, type Origen } from "./chips";
export { arquitectura, conexiones } from "./sistemas";
export { aprobacion, cargaDeDatos, decisiones } from "./con-el-cliente";
export { automatizaciones, formularios, pipelines, propiedades } from "./configuracion";
export { nivelEnLaEscala, objetivos, proximosPasos, COLOR_DE_NIVEL } from "./medida";
export { FECHA, conObligatorio, despuesDe, fechaDespuesDe, mono, nota, rayas, subRotulo, tabla, tarjetas, type Obligatorio } from "./html";
export { propia, type Cabeza, type Portada, type Seccion } from "./seccion";
export { ESTILOS } from "./estilos";
export { ficha, type FilaDeFicha } from "./ficha";
