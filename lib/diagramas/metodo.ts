/**
 * lib/diagramas/metodo.ts — EL MÉTODO DE DIAGRAMAS de Nexus (16 dic; DECISIONS «Nexus tiene el método, Claude dibuja»). PURO.
 *
 * Nexus no dibuja los diagramas de procesos e intenciones: guarda el método (qué diagrama va en cada caso, las medidas, las
 * formas, cómo se marcan las trabas y los cambios, el HTML que Nexus lee y la lista para revisarlo) y el Claude de cada
 * persona lo pide con la herramienta `metodo_de_diagramas` antes de dibujar. Así dos personas sacan el mismo diagrama.
 *
 * Nació de lo que ya funcionaba: los carriles, las marcas y el «Comparar» del mapa de Procesos (lib/procesos/mapa.ts), los
 * colores de los sistemas y los chips de las plantillas del conector (lib/plantillas/secciones), y HubSpot al centro de la
 * arquitectura. Se probó con CEMACO y con una segunda persona que dibujó el mismo mapa solo con este texto.
 *
 * ⛔ Cambiar una regla es cambiar de versión (`VERSION_DEL_METODO`): cada diagrama dice con cuál se hizo (`data-metodo`), y
 * ./revisar.ts mide los guardados contra la suya. Sin comillas invertidas en el texto (va en una plantilla de JS): el código
 * va como bloque con sangría.
 */

export const VERSION_DEL_METODO = 1;
export const FECHA_DEL_METODO = "2026-12-16";

/** Los casos del método: el valor de `data-diagrama`. «lado-a-lado» no es un diagrama propio: son los dos, juntos. */
export const CASOS_DE_DIAGRAMA = ["proceso-hoy", "proceso-futuro", "intencion"] as const;
export type CasoDeDiagrama = (typeof CASOS_DE_DIAGRAMA)[number];
export const CASOS_QUE_SE_PIDEN = [...CASOS_DE_DIAGRAMA, "lado-a-lado"] as const;
export type CasoQueSePide = (typeof CASOS_QUE_SE_PIDEN)[number];

/** Los topes que el método pone y ./revisar.ts mide. */
export const TOPES = {
  carriles: 6,
  columnas: 6,
  pasos: 12,
  trabas: 5,
  cambios: 8,
} as const;

/** Los colores del método (los mismos de las plantillas del conector). */
export const COLORES = {
  navy: "#051849",
  flecha: "#8A93AC",
  rotuloDeFlecha: "#5F6A88",
  traba: "#B42318",
  cambio: "#0B58D3",
  supuesto: "#9A5B00",
  hubspot: { borde: "#E0562F", fondo: "#FDEBE5" },
  sistemas: [
    { borde: "#127A6C", fondo: "#E3F3F0" },
    { borde: "#2F5FD0", fondo: "#E7EDFB" },
    { borde: "#9A5B00", fondo: "#FDF1DC" },
    { borde: "#6B3FA0", fondo: "#F1EAFB" },
  ],
} as const;

interface Parte {
  titulo: string;
  /** A qué casos aplica; sin casos, a todos. */
  casos?: readonly CasoQueSePide[];
  texto: string;
}

const PARTES: readonly Parte[] = [
  {
    titulo: "1. Qué diagrama va en cada caso",
    texto: `| Caso | Cuándo | Diagrama | Dónde va |
|---|---|---|---|
| proceso-hoy | Cómo funciona hoy un proceso | Carriles, con las trabas en rojo | Plantilla «Proceso» › pestaña «Hoy» |
| proceso-futuro | Cómo va a funcionar | Los mismos carriles, con los cambios en azul | Plantilla «Proceso» › «Cómo va a funcionar» |
| lado-a-lado | Comparar los dos | Una tabla carril por carril y los dos mapas a la misma escala, uno encima del otro | Plantilla «Proceso» › «Lado a lado» |
| intencion | Lo que el cliente quiere lograr (un Customer 360, por ejemplo) | Tres columnas: de dónde sale cada dato → cómo se une → qué ve cada equipo | Plantilla «Intención de negocio» › «La intención» |

Sirve igual para los procesos de un cliente y para los de Smarteam: lo que cambia es la cuenta donde se guarda. Fuera de esta versión: la secuencia de mensajes entre sistemas y el modelo de objetos se dibujan como en el Diseño de la integración.`,
  },
  {
    titulo: "2. Antes de dibujar",
    texto: `1. Pide a procesos_e_intenciones la lista de la cuenta: de ahí sale el id que va en data-proceso o data-intencion, y si ya hay un diagrama (se actualiza, no se rehace: sube una versión nueva del mismo documento).
2. Si la cuenta tiene el mapa del proceso en Nexus (documento con tipo procesos), parte de él: los mismos pasos, las mismas trabas y el mismo origen de cada paso. No inventes pasos.
3. Escribe primero las tablas: los pasos (quién, qué, con qué sistema, qué pasa al siguiente), las decisiones y las trabas o los cambios. El diagrama sale de esas tablas, nunca al revés.
4. Comprueba con verificar_cita cada frase del cliente en que se apoye una traba o un cambio.`,
  },
  {
    titulo: "3. Proceso: carriles (hoy y cómo va a funcionar)",
    casos: ["proceso-hoy", "proceso-futuro", "lado-a-lado"],
    texto: `### Los carriles
- Un carril por cada uno que actúa, en este orden: arriba, el cliente final (en un proceso interno de Smarteam, quien lo pide); después, los equipos, en el orden en que entran al proceso; abajo, los sistemas; HubSpot siempre último.
- Cada carril lleva un rol, no una persona («Tienda y asesores», no «María»). Los sistemas van por su nombre comercial («NAF (ERP)»).
- Hoy y el futuro llevan los mismos carriles, en el mismo orden. Un carril sin pasos lleva «No participa» (gris, en cursiva).
- Un sistema lleva carril solo si hace un paso él solo (una integración, un proceso automático). El sistema con que trabaja una persona va en la tabla de pasos («Con qué»), no en el diagrama.
- Máximo 6 carriles.
- El rótulo del carril: hasta 2 renglones de 14 caracteres (se corta sin partir palabras), centrado en el alto del carril, 16 px entre renglones.
- «No participa»: en x=152, centrado en el alto del carril, 13 px en cursiva, gris #8A93AC.

### Las medidas (SVG)
- viewBox="0 0 1088 H", width="100%", style="display:block;min-width:760px;font-family:'Plus Jakarta Sans',system-ui,sans-serif".
- El rótulo del carril va de x=0 a x=128: fondo #EEF1F6, texto de 13 px en 700, navy #051849, en x=16, centrado en el alto del carril. Un carril de sistema lleva una franja de 5 px de su color en x=0.
- Columna i (de 0 a 5): empieza en x = 140 + 156·i. La caja va en x + 12, mide 132×64 y tiene radio 10. Su centro queda en cx = 218 + 156·i.
- Carril k: mide 132 de alto, más 90 por cada fila extra. Arriba del primero quedan 8 px. La caja va 34 px debajo del borde de arriba del carril (más 90 por cada fila extra). Los carriles alternan el fondo #FFFFFF y #F7F9FC, con una línea #D9E0EC entre uno y otro.
- H = 8 + la suma de los carriles + 8.
- La columna es el orden: cada paso va una columna a la derecha del anterior. Dos pasos comparten columna solo si son los dos caminos de una decisión (en filas del mismo carril) o si pasan a la vez en carriles distintos.
- Máximo 6 columnas y 12 pasos. Si no alcanza, en este orden: (1) junta pasos seguidos del mismo carril («Crea al cliente y marca publicidad»); (2) lo que se hace aparte del camino de cada caso va en la columna del paso que lo dispara o en la siguiente, en su carril, con flecha punteada «Aparte»; (3) si aún no cabe, el proceso se parte en dos diagramas seguidos, cada uno con data-parte="1" y data-parte="2", y el primero termina en una píldora blanca «Sigue en la parte 2». La tabla de pasos sigue con todos, y lo que juntaste se dice en una nota debajo de ella.

### Las formas
| Forma | Cuándo | Cómo |
|---|---|---|
| Inicio | Lo que dispara el proceso | Píldora (rx 32) blanca, borde navy de 2 |
| Fin | Cómo termina | Píldora navy #051849, texto blanco, también en un carril de sistema |
| Paso de una persona | Lo hace alguien de un carril de personas | Caja blanca, borde #9AA8C4 de 1,5 |
| Paso de un sistema | Lo hace un sistema, solo | Caja con el borde (1,5) y el fondo de su sistema |
| Decisión | Una pregunta con dos salidas | Hexágono plano, fondo #FFF6D6, borde #C9A227; el texto es una pregunta «¿…?» |
| Espera | Algo que se queda esperando | Caja #F3F6FB, borde #8A93AC punteado (4 3) |

Los moldes (columna 2 de un carril que empieza en y=140):

    <rect x="464" y="174" width="132" height="64" rx="10" fill="#FFFFFF" stroke="#9AA8C4" stroke-width="1.5"/>
    <polygon points="478,174 582,174 596,206 582,238 478,238 464,206" fill="#FFF6D6" stroke="#C9A227" stroke-width="1.5"/>
    <rect x="152" y="42" width="132" height="64" rx="32" fill="#FFFFFF" stroke="#051849" stroke-width="2"/>
    <rect x="932" y="42" width="132" height="64" rx="32" fill="#051849" stroke="#051849" stroke-width="2"/>
    <g data-marca="traba"><circle cx="596" cy="174" r="11" fill="#B42318" stroke="#FFFFFF" stroke-width="2"/><text x="596" y="178" text-anchor="middle" font-size="12" font-weight="800" fill="#FFFFFF">1</text></g>
    <text x="530" y="254" text-anchor="middle" font-size="11.5" font-weight="700" fill="#B42318">Sin criterio claro</text>
    <marker id="punta-hoy" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="#8A93AC"/></marker>

Colores de los sistemas, en el orden de sus carriles de arriba abajo: #127A6C sobre #E3F3F0, #2F5FD0 sobre #E7EDFB, #9A5B00 sobre #FDF1DC y #6B3FA0 sobre #F1EAFB. HubSpot siempre #E0562F sobre #FDEBE5. Un sistema lleva el mismo color en todos los diagramas del documento.

### El texto
- Un verbo en presente y lo que hace: «Crea al cliente en NAF». Máximo 6 palabras y 40 caracteres: las dos cosas.
- Hasta 3 renglones de 16 caracteres como máximo: cada renglón se llena con palabras enteras hasta 16 y la que no cabe pasa al siguiente. 13 px en 600, navy, centrado, 16 px entre renglones. El primer renglón va en y = centro de la caja − (renglones − 1)·8 + 4,5.
- Sin jerga ni siglas sin explicar. El sistema se lee en el carril, no dentro de la caja.

### Las flechas
- Gris #8A93AC, de 1,5, en ángulo recto, de izquierda a derecha, con punta.
- Para cambiar de carril: sale por la derecha, baja o sube en el hueco que sigue (x = el borde derecho de la caja + 12) y entra por la izquierda. Si ese camino cruza una caja, baja o sube en el hueco de antes de la llegada.
- Una decisión sigue por la derecha con «Sí». La otra salida sale por arriba o por abajo, hacia el carril del paso que sigue, con «No». Si la decisión tiene una traba debajo, esa salida no va por abajo.
- Las palabras de una flecha («Sí», «No», «Aparte») van en 11 px y 700, gris #5F6A88: en una salida por la derecha, 6 px a la derecha del borde y 6 px arriba de la línea (14 px debajo si la flecha sube enseguida a otro carril: arriba la taparía); en una salida por arriba o por abajo, 6 px a la derecha de la línea y a 14 px de la caja (la base del texto).
- Dos flechas pueden llegar al mismo punto de una caja; nunca se cruzan dos rótulos.
- Punteada (5 4) solo para lo que no es el camino de cada caso: una vuelta atrás, un regreso entre sistemas o algo que se hace aparte. Siempre con su rótulo. Un regreso sube hasta 14 px del borde de abajo del carril de llegada, corre por ahí y entra a la caja por abajo.

### Las marcas de «hoy»: dónde se traba
- Un círculo rojo #B42318 de radio 11, borde blanco de 2, con el número en blanco (12 px, 800), centrado en la esquina de arriba a la derecha de la caja (también en una píldora o un hexágono: la esquina del rectángulo que los contiene), dentro de un grupo con data-marca="traba".
- Debajo de la caja, a 16 px, la traba en rojo: 11,5 px y 700, centrada, en 5 palabras y 24 caracteres como máximo, con un número si lo hay («81.000 repetidos»).
- Máximo 5 trabas dibujadas, numeradas de izquierda a derecha y, en la misma columna, de arriba abajo. Cada número tiene su fila en «Dónde se traba».
- Si hay más de 5, se dibujan en este orden: primero la que mueve la medida del proceso; después, las demás en el orden del flujo. Una traba que se resuelve en otro proceso o en una intención no se dibuja: va en la tabla con «—», sin número, diciendo dónde se ve.
- El rojo es solo para las trabas.
- Lo que nadie confirmó lleva el borde ámbar #9A5B00 punteado (5 4) y, arriba a la izquierda, la pastilla «Supuesto» (ámbar sobre #FDF1DC). También va a «Lo que falta confirmar».

### Las marcas del futuro: lo que cambia
- Un círculo azul #0B58D3, igual al rojo y en la misma esquina, con el número del cambio, en un grupo con data-marca="cambio".
- Arriba a la izquierda, la pastilla «Nuevo» o «Cambia» (azul #0B58D3 sobre #E7EDFB, 10,5 px, 700). Sin pastilla, el paso queda igual que hoy.
- Máximo 8 cambios, numerados de izquierda a derecha y, en la misma columna, de arriba abajo. Cada número tiene su fila en «Qué cambia», con lo que reemplaza, dónde vive en HubSpot y quién lo hace. Un cambio que es una flecha lleva su círculo al principio del rótulo de la flecha.
- Lo que se va no se dibuja: va en «Lo que deja de hacerse» y, en «Lado a lado», tachado en gris.
- Lo que falta confirmar, en ámbar punteado. Lo de la Fase 2, con borde gris punteado y la pastilla «Fase 2».

### La leyenda
Debajo del diagrama, en figcaption class="leyenda-fila", solo lo que se usó, en este orden y con estas palabras exactas. Cada una es un span con su muestra (un i de 12×12) y su texto:
- «Empieza»: muestra blanca con borde navy y radio 6.
- «Termina»: muestra navy, radio 6.
- «Lo hace una persona»: blanca con borde #9AA8C4.
- «Lo hace NAF (ERP)» (una por cada sistema con carril, con su nombre): su fondo y su borde.
- «Una decisión»: fondo #FFF6D6, borde #C9A227.
- «Una espera»: fondo #F3F6FB, borde #8A93AC punteado.
- «Dónde se traba»: un círculo rojo #B42318 sin número.
- «Lo que cambia frente a hoy»: un círculo azul #0B58D3 sin número.
- «Supuesto: falta confirmarlo»: blanca con borde ámbar punteado.
- «Fase 2»: blanca con borde gris punteado.
- «Aparte o de regreso»: una raya punteada gris de 18×0.`,
  },
  {
    titulo: "4. Lado a lado",
    casos: ["lado-a-lado"],
    texto: `- Primero, una tabla carril por carril (Carril · Hoy · Cómo va a funcionar), con los números rojos y azules del mapa como círculos pequeños.
- Después, la tabla «En números»: pasos, decisiones a mano, dónde se traba, sistemas, la medida y lo que se va (tachado en gris).
- Al final, los dos mapas, a la misma escala, uno encima del otro: primero hoy y después el futuro, con un subtítulo sobre cada uno. Las copias llevan data-copia="lado-a-lado" y un sufijo propio en sus id.`,
  },
  {
    titulo: "5. Intención de negocio: tres columnas",
    casos: ["intencion"],
    texto: `- viewBox="0 0 1088 H". Tres columnas de 280 de ancho en x = 16, 404 y 792. Arriba de cada una, el rótulo en mayúsculas (11 px, 800, #5F6A88): «De dónde sale», «Cómo se une» y «Qué ve cada equipo».
- De dónde sale: una tarjeta por fuente, con el borde y el fondo de su sistema (radio 10), el nombre en 14 px y 800, y debajo los datos que trae, uno por renglón («· Facturas y artículos»). Si los datos de un mismo sistema viajan distinto (unos van y vuelven, otros solo llegan), el sistema se parte en dos tarjetas del mismo color. Lo de la Fase 2, con borde gris punteado y la pastilla «Fase 2».
- Cómo se une: una sola tarjeta de HubSpot (#E0562F sobre #FDEBE5, borde de 2, radio 12) con su nombre en 20 px; la llave en una pastilla navy con letra amarilla #FFD84A («La llave: la cédula»); la regla en una frase («Si la cédula ya existe, actualiza; si no, crea»); y, bajo «Dónde cae cada dato», una caja blanca por objeto de HubSpot con su nombre y para qué sirve. Un objeto sin confirmar, con borde ámbar punteado. La tarjeta crece con su contenido: ningún objeto toca su borde.
- Qué ve cada equipo: una tarjeta blanca con borde navy por equipo: el nombre y, en 2 renglones como máximo, lo que ve.
- Las flechas, horizontales y grises: de cada fuente al centro, con lo que viaja y cuándo en 2 o 3 renglones de 15 caracteres como máximo (10,5 px, 700, #5F6A88, centrados en el hueco entre columnas, encima de la flecha); con dos puntas si el dato va y vuelve. Del centro, una flecha a cada equipo.
- La leyenda, con estas palabras y en este orden, solo lo que se usó: «De dónde sale (cada sistema con su color)», «HubSpot: donde se une», «Qué ve cada equipo», «Va y vuelve» (una raya gris continua), «Fase 2» y «Sin confirmar» (borde ámbar punteado).`,
  },
  {
    titulo: "6. El HTML que Nexus lee",
    texto: `    <figure data-diagrama="proceso-hoy" data-metodo="1" data-proceso="registro-y-unificacion-del-cliente">
      <div style="overflow-x:auto;background:#ffffff;border:1px solid #D9E0EC;border-radius:12px">
        <svg role="img" aria-label="(el título y los pasos, en una frase)" viewBox="0 0 1088 H" width="100%">…</svg>
      </div>
      <figcaption class="leyenda-fila">…</figcaption>
    </figure>

- data-diagrama: proceso-hoy, proceso-futuro o intencion. data-metodo: la versión de este método que seguiste.
- data-proceso: el id del proceso que da procesos_e_intenciones (si el proceso todavía no está, uno nuevo con su nombre en minúsculas, sin tildes y con guiones). En una intención va data-intencion con el id del resultado («R1»). El título y la bajada no van dentro del figure: son los de la sección de la plantilla.
- Los id de dentro del SVG (la punta de flecha) llevan un sufijo distinto por diagrama: dos diagramas del mismo documento no comparten id.
- Sin scripts, sin imágenes externas y sin foreignObject.`,
  },
  {
    titulo: "7. La lista de revisión (antes de entregar)",
    texto: `Como quien lo pidió: ¿lo entiendo en un minuto mirando el diagrama?
1. El título dice qué proceso es y la bajada, para qué sirve.
2. En una pantalla de computadora se ve entero, sin moverse de lado.
3. Cada caja dice una acción con un verbo, sin jerga.
4. Quién hace cada paso se ve por el carril, y los carriles son los mismos hoy y en el futuro.
5. Las trabas se ven a la primera y son 5 o menos; los cambios, 8 o menos.
6. La leyenda está y trae solo lo que se usó.

Como quien tiene que actuar: ¿sé qué cambiar, quién es el dueño y cómo se mide?
1. El dueño tiene nombre y cargo. Si nadie lo confirmó, va como «Supuesto» y está en «Lo que falta confirmar».
2. La medida tiene su indicador, su número de hoy y su meta.
3. Cada traba numerada tiene su fila en «Dónde se traba», con a quién le cuesta y su origen.
4. Cada cambio numerado tiene su fila en «Qué cambia», con lo que reemplaza, dónde vive en HubSpot y quién lo hace.
5. Todo lo supuesto está en «Lo que falta confirmar», con quién decide.
6. Los mismos carriles y los mismos colores hoy, en el futuro y en «Lado a lado».
7. Cada frase del cliente está comprobada con verificar_cita y va en lo marcado como solo para el equipo.
8. Lo que se juntó para caber en seis columnas está dicho en la nota de la tabla de pasos.`,
  },
];

/** El método entero, o lo que aplica a un caso (las partes comunes siempre van). */
export function metodoPara(caso?: CasoQueSePide | null): {
  version: number;
  fecha: string;
  texto: string;
  partes: string[];
} {
  const partes = PARTES.filter((p) => !caso || !p.casos || p.casos.includes(caso));
  const cabeza = `# Método de diagramas de Nexus · versión ${VERSION_DEL_METODO} (${FECHA_DEL_METODO})${caso ? ` · para «${caso}»` : ""}\n\nNexus no dibuja: tú dibujas, siguiendo esto al pie de la letra, para que dos personas saquen el mismo diagrama. El diagrama va como SVG dentro del HTML de la plantilla «Proceso» o «Intención de negocio».`;
  return {
    version: VERSION_DEL_METODO,
    fecha: FECHA_DEL_METODO,
    texto: [cabeza, ...partes.map((p) => `## ${p.titulo}\n\n${p.texto}`)].join("\n\n"),
    partes: partes.map((p) => p.titulo),
  };
}
