# Cómo llenar «Diseño de la integración»

Es el mapa de una integración entre HubSpot y los otros sistemas del cliente (ERP, punto de venta, tienda en línea…).
Lo leen cuatro públicos: Ventas (¿es lo que se vendió?), la dirección de Smarteam, el cliente y desarrollo. Por eso tiene
dos pestañas: «Para el negocio» (sin jerga) y «Para quien integra» (objetos, tramas, propiedades y ejemplos de mensajes).

## De dónde sale el contenido
1. **Lo vendido manda.** Empieza por la reunión de handoff del proyecto: lo que ahí se prometió es la línea de la
   sección «El negocio es el centro», con la cita y quién la dijo. Si el diseño se aparta de eso, va en «Cambios frente
   a lo vendido» con quién lo propuso y quién lo decidió; nunca lo cambies en silencio.
2. Después, las reuniones con el cliente (técnicas y de negocio) para el detalle.
3. Pídelas con las herramientas del conector de Nexus: `memoria_de_la_cuenta` para el contexto de la cuenta,
   `reuniones` para ver la lista y `leer_reunion` para leer cada una. No inventes un dato que no esté en ellas: si falta,
   escríbelo como decisión pendiente o como pendiente técnico.

## Cómo se llena
- Lo que trae la plantilla es un EJEMPLO (Almacenes Ceiba, una empresa inventada). Reemplázalo TODO con el caso del
  cliente: textos, tablas, los tres diagramas, los nombres, las fechas y los montos de ejemplo. Quita también la franja
  amarilla de arriba («Ejemplo del formato»).
- **Conserva las marcas** `data-seccion`, `data-nombre`, `data-palabras`, `data-obligatorio` y `data-patron` tal cual,
  aunque cambies el título de una sección: con ellas Nexus compara tu documento con la plantilla.
- **No pueden faltar:** la fecha comprometida (la caja amarilla de la portada) y los sistemas que se conectan (los chips
  de la portada), además de quién valida el diseño (al final de «Para quien integra»).
- Si el cliente lo pide, puedes agregar o quitar secciones. Nexus lo anota para mejorar la plantilla; no hace falta
  justificarlo en el documento.
- Nada de precios, montos del contrato ni horas: el cliente lo lee. Los montos de los ejemplos de una compra sí van.
- Al cliente le hablas de tú (tuteo), claro y sin jerga en la vista para el negocio.

## Reglas del HTML (si no se cumplen, Nexus lo rechaza)
- Un solo archivo HTML, menos de 2 MB. Conserva el aspecto: los mismos estilos y colores (azul marino #051849,
  azul #0B58D3, amarillo #FFD84A) y las letras Plus Jakarta Sans y JetBrains Mono.
- Sin `<script src>`, `<iframe>`, `<object>`, `<embed>`, `<base>` ni `<meta http-equiv="refresh">`.
- **No escribas scripts propios**: en Nexus no corren, ni un `onclick=` en una etiqueta. La interacción la da el kit de
  Nexus, por atributos: las pestañas, con `data-tab="x"` en cada enlace y `data-panel="x"` en la vista que muestra (las
  demás con `hidden`), como ya trae la plantilla; mostrar y ocultar, con `data-alternar="id"`; copiar, con
  `data-copiar-de="id"` (copia el texto visible de ese elemento); un plegable, con `<details>`. Los enlaces a otra página
  no abren dentro de Nexus: escribe la dirección como texto. Ejemplo:
  `<a href="#integra" data-tab="integra">Para quien integra</a>` … `<div data-panel="integra" hidden>…</div>`.
- `<link>` solo a fonts.googleapis.com o fonts.gstatic.com.
- Ninguna imagen ni recurso externo (`src=` o `url(...)` con http). Los diagramas van como SVG o HTML dentro del archivo;
  si necesitas una imagen, sube la imagen como parte del HTML (`data:`).

## Al terminar
Súbelo con `subir_documento` al proyecto del cliente, pasando el id de esta plantilla. Nexus te devuelve lo que cambió
frente a la plantilla y si falta algún dato obligatorio: si falta, complétalo y vuelve a subirlo.
