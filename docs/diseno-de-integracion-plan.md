# El diseño de la integración — plan

> Planificado el 2026-12-03 en una sesión aparte, a pedido de North Star | Nexus. **Estado: plan para que Elías lo
> apruebe. No hay nada construido.**
>
> Ejemplo del formato (empresa inventada, caso retail como CEMACO; copia en `docs/diseno-de-integracion-ejemplo.html`):
> https://claude.ai/artifact/TPSWB49vaAGCKijUNeqgoy
>
> Material leído: `mapeo hubspot TAE.pdf` (Heiver y Marco) y la conversación con Marco del 3 dic. **Ojo:** el PDF que
> llegó trae solo 2 páginas, el mapeo de campos de Contacto y de Negocio. Las vistas, la persona de ejemplo, las
> tramas y lo demás que Elías describe no vienen ahí (pregunta 8).

## Qué se quiere, en una línea

Que todo proyecto de integración llegue a construirse con un **diseño validado**, y que lo que se aparte de lo vendido
se vea **antes** de construir, no cuando el cliente ya lo nota.

## Por qué

Más del 90 % de los proyectos de Smarteam son integraciones por API entre HubSpot y los sistemas del cliente. Fallan
por tres causas encadenadas:

1. **Lo vendido no llega a la ejecución.** En CEMACO, Marco vendió con el negocio como centro (cada compra es un negocio
   con productos, factura, contacto y empresa) y hasta dibujó la vista 360 en el handoff. Se implementó sin negocios: el
   cliente pidió «facturas», CS cambió el diseño sin consultar a quien vendió, y nadie lo vio a tiempo. El handoff se lee
   una vez y nadie compara el trabajo contra él.
2. **CS no piensa en objetos de HubSpot.** El esqueleto que cuenta Marco: puntos de venta → transacciones → negocio con
   productos, facturas, contacto y empresa → vista 360 → marketing → más transacciones. Qué objetos, cómo se asocian y
   cuál es el centro tiene que estar dibujado antes de construir.
3. **No hay validación interna antes de ejecutar.** Marco, en la conversación: la planificación de una integración
   necesita «con anticipación, una validación interna por proceso».

## Lo que hay hoy (medido en producción el 3 dic, solo lectura)

**El artefacto de integración casi no se usa, y su versión buena nunca se usó.**

- Hay un tipo, «Requerimiento técnico» (`tech-requirements`, `lib/artefactos/tipos.ts:266`), con tres plantillas. La
  de «Mapa de integración» (`components/landing/configs/integracion.defs.ts`, 29 oct) **se creó 0 veces**: ningún
  documento tiene sus secciones (`mapa_integracion`, `alcance_firmado`, `identificador_unico`).
- Lo que sí existe son **88 documentos «Desarrollo»** que el handoff crea solo, sin que nadie los pida, en los proyectos
  con tag `custom_dev` o `insider_one` (`app/api/clients/[id]/analyze/route.ts:3330`). 56 tienen contenido, 3 tienen
  algo editado a mano (los 3 de Wherex, julio), ninguno está terminado y 6 se publicaron (el último, el 30 sep).
- Por qué no se usa:
  - nace solo y en silencio con el nombre «Desarrollo»;
  - la plantilla «Mapa» está a tres clics (Nuevo artefacto › Requerimiento técnico › plantilla) y sale como una copia
    aparte del que ya existe;
  - el handoff nunca la ofrece;
  - solo puede ser de un proyecto (`duenos: ["proyecto"]`): **no existe en la preventa**, que es donde se conversa la
    integración;
  - el diagrama es pobre (abajo).
- **El diagrama de hoy** es el `FlowchartViewer` (React Flow + dagre, en el navegador; DECISIONS «Motor de diagramas
  en las landings»). Dibuja cajas y flechas con metadatos (dirección, sincronización, campos, llave). En producción, la
  arquitectura promedia 4 cajas y 4 flechas. En el PDF sale `DiagramStatic` (`components/landing/diagram-static.tsx`), y
  si nadie movió las cajas, **las pone en círculo**. No cuenta una historia, no tiene carriles ni dice dónde está roto.
- **Ya hay piezas que sirven**:
  - un acomodo propio por carriles, puro y determinista: `lib/procesos/layout.ts` (el mapa de Procesos), con notas de
    dolor colgando de cada paso;
  - lo comprado (`lib/handoff/lo-comprado.ts`, 3 dic): lee la reunión de handoff y cita lo comprado, lo ofrecido sin
    comprar y lo que no coincide;
  - el registro de pedidos fuera de alcance (`PedidoFueraDeAlcance`): quién, cita, estado, quién decidió y su historial.

**El «consentimiento de Customer Success» no existe con ese nombre.** Lo más parecido:

- **«Confirmar resultados» del handoff** (`lib/handoff/resultados-medibles.ts`): es una celda propia del CSE
  (`handoff.confirmarResultados`), guarda quién y cuándo, y la confirmación **se cae sola** si el resultado cambia.
- La validación por parte del Diagnóstico de rendimiento: `validada: {por, en}` y arriba «✓ Validado por Marco · 26 nov».

Ojo con no re-litigar: el 27 oct Elías quitó **la aprobación del cliente** del diagnóstico (commit `a378010e`, por
Cemaco). Esto es otra cosa: una validación **interna**, de Smarteam, antes de construir. El cliente no aprueba nada
aquí.

**La «mesa de alineación» no existe en Nexus.** Es una reunión interna. El plan le da su agenda (etapa 4).

**Quién vendió** sale del trato: `Project.hubspotDealId` → `VentaGanada.vendedorId` (resuelve en 32 de 35 proyectos
con trato). `Project.hubspotOwnerEmail` es el CSE, no quien vendió.

## Qué cambia

1. **Un solo «Diseño de la integración» por integración**, de la empresa, que se arma desde la preventa (Ventas) o
   desde la ficha (CS) y es el mismo en los dos lados. Reemplaza a la plantilla «Mapa» y al «Desarrollo» silencioso.
2. **Dos vistas del mismo diseño**: una para el negocio (Ventas, dirección y el cliente) y otra para quien integra
   (desarrollo).
3. **Diagramas de verdad**, dibujados en SVG en el servidor: el mismo dibujo en la pantalla, en el enlace del cliente y
   en el PDF.
4. **Lo vendido queda escrito arriba** y lo confirma quien vendió. Todo lo que se aparte de eso entra al **registro de
   cambios frente a lo vendido**, con las dos citas y quién lo decidió.
5. **Dos validaciones antes de construir**: la del CSE (un botón) y la interna (Elías, Alex Vanegas o Marco). Si el
   diseño cambia después de validar, la validación se cae sola.
6. **El Diagnóstico de rendimiento funciona igual en la ficha que en la preventa** (es otro arreglo, sección propia).

## El formato

El diseño es UN documento con dos vistas. El ejemplo de Almacenes Ceiba es el estándar: cada sección de abajo está
ahí.

**Arriba, en las dos vistas:**

- **La portada**: qué se conecta con qué, en una frase de negocio («Cada compra de Ana, en un solo lugar») y los
  sistemas como chips.
- **El recorrido del diseño**: Lo vendido → El diseño → Lo valida CS → Validación interna → Se construye, con quién y
  cuándo, y qué falta en el paso en que está.

### Vista para el negocio (Ventas, dirección y el cliente)

| # | Sección | Qué es | La llena |
|---|---|---|---|
| 1 | **Lo que se compró** | La frase que manda (cita de quien vendió, con fecha), qué entra, qué no y para qué | El agente desde el handoff, la reunión de handoff y la propuesta; **lo confirma quien vendió** |
| 2 | **La historia de una compra** | El flujo contado como la historia de una persona de ejemplo, en un diagrama por carriles (un carril por sistema). Lo roto va en rojo | El agente propone la persona y los pasos; el CSE corrige |
| 3 | **El papel de cada sistema** | Qué hace cada uno, en qué dato manda, qué solo copia y cómo está hoy | Agente + CSE |
| 4 | **Palabras que se confunden** | Los conceptos que el cliente mezcla, con el número de la persona de ejemplo (vendido, facturado, devuelto; en el TAE: vendido y recaudado) y dónde vive cada uno en HubSpot | Agente + CSE |
| 5 | **Lo que falta decidir** | Las decisiones del negocio del cliente, aparte de lo técnico: quién decide, para cuándo, qué trama bloquea | Agente + CSE |
| 6 | **Fase 2, el mundo ideal** | Lo que viene después sobre la misma base, para que el diseño de hoy no lo cierre | Agente + quien vendió |
| 7 | **Cómo lo compruebas tú** | Pruebas que el cliente hace solo: qué hace y qué debería ver | Agente + CSE |
| 8 | **Cambios frente a lo vendido** | El registro: qué cambia, qué decía lo vendido, por qué, quién lo propuso y la decisión | Ver «El flujo» |

### Vista para quien integra (desarrollo)

| # | Sección | Qué es |
|---|---|---|
| 9 | **El modelo de objetos** | Diagrama: el objeto central marcado, sus asociaciones con cardinalidad, y en cada objeto si es estándar o personalizado y su llave única |
| 10 | **Las tramas** | Una tabla resumen y, por trama: operación, dirección, disparador, qué pasa si falla, un **diagrama de secuencia**, la tabla de datos (propiedad en HubSpot · origen del dato · transformación, el formato del PDF del TAE), sus reglas y **un ejemplo del mensaje**. Cada trama tiene su estado: listo, en construcción, roto, por validar |
| 11 | **Lo que tienen que entregarnos** | API, credenciales, campos que el cliente debe crear, licencias: quién, para cuándo y estado |
| 12 | **Quién validó** | Quién vendió, quién validó en CS, la validación interna y quién construye, con fecha y versión |

El recorrido de arriba resume la sección 12 en las dos vistas. En Nexus, todos ven las dos vistas completas. En el
enlace del cliente también, pero sin el registro de cambios ni la estimación (pregunta 6). En el PDF salen una detrás
de la otra.

**Lo que se reusa del documento de hoy**: el identificador único pasa a ser la «llave» de cada objeto del modelo; el
mapa campo por campo se reparte por trama (es lo que desarrollo necesita: los campos de un mensaje juntos, no 80 filas
sueltas); «lo que tienen que entregarnos» y el guion de pruebas siguen; el alcance firmado se vuelve «Lo que se
compró» + el registro de cambios.

## El diagrama de verdad

Marco pidió un diagrama, no una lista de tarjetas. Son **tres diagramas**, cada uno con un trabajo:

| Diagrama | Dónde | Qué dibuja | Cómo se acomoda |
|---|---|---|---|
| **La historia** | Vista de negocio | Carriles (uno por sistema y uno por la persona), pasos numerados, flechas, lo roto en rojo punteado con su rótulo, la vuelta al inicio punteada | `lib/procesos/layout.ts`, el acomodo por carriles que ya usa Procesos (puro: columna = cuándo, fila = quién; sus «dolores» son lo roto) |
| **El modelo de objetos** | Vista técnica | Cajas de objeto con su llave, el centro destacado, líneas con cardinalidad (1, N, 0..1) y su verbo («compra», «se vendió en») | Acomodo propio: el centro al medio y los demás alrededor por tipo de asociación. Son 4 a 8 objetos; dagre como respaldo |
| **La secuencia de cada trama** | Vista técnica, una por trama | Columnas por sistema, mensajes numerados de arriba abajo, respuestas punteadas | Acomodo trivial y determinista |

**Con qué se dibuja**: SVG que arma el servidor (un componente de React sin estado y sin `"use client"`), a partir de
un acomodo puro. El mismo SVG sale en la pantalla del CSE, en el enlace del cliente y en el PDF. No depende de JS,
así que Puppeteer lo imprime siempre. Los colores son los literales del motor (§1-WEB: un documento nunca cambia
entre claro y oscuro).

**Cómo se llena**: como ya decidió el motor de diagramas, el agente nunca dibuja. Escribe una **especificación de puro
texto** dentro del schema (sistemas, pasos de la historia con su carril, objetos con su llave, asociaciones con su
cardinalidad, mensajes de cada trama) y un **conversor puro** la vuelve geometría. Así el dibujo se prueba con un test
como el de los carriles, y regenerar una sección no rompe nada.

**Cómo se edita**: en el editor, el CSE no arrastra cajas. Edita la especificación en un panel al lado (pasos, objetos,
asociaciones, mensajes, como filas) y el dibujo se rehace solo. Clic en una caja o una flecha abre su detalle. Arrastrar
y guardar posiciones fue lo que dejó el PDF en círculo.

**Por qué no Mermaid ni React Flow**: Mermaid dibuja en el navegador con JS y no controla el estilo de la marca; React
Flow necesita el navegador y en el PDF sale vacío (por eso existe `DiagramStatic`). Un acomodo propio, como el de
Procesos, es determinista, se prueba y no suma dependencias.

De paso, **arreglo pequeño aparte**: `DiagramStatic` puede usar el acomodo de dagre en vez del círculo cuando no hay
posiciones guardadas. Mejora el PDF de los 88 documentos de hoy.

## Dónde vive y cómo se comparte

- **Es un documento de la empresa** (`ProjectCanvas` con `clientId`, como permite el Diagnóstico desde el 26 nov), no
  de un proyecto. Así existe antes de que haya proyecto: Marco lo empieza en la preventa de un prospecto, y el CSE lo
  encuentra en la ficha el día del handoff, con lo que Ventas ya armó.
- **Se liga al proyecto** cuando lo hay, en una tabla propia del flujo (abajo), no con una llave nueva en las tablas
  del canvas (§1-WEB regla 1).
- Una empresa puede tener **varios** (una integración con el ERP y otra con el e-commerce); cada uno con su nombre.
- **Se abre desde tres lugares** y es el mismo documento: la preventa (pieza «Diseño de la integración»), la ficha del
  cliente (riel del proyecto, donde hoy está «Desarrollo») y el handoff, que lo ofrece cuando el proyecto es de
  integración: «Ya hay un diseño de esta integración, armado en la preventa» o «Arma el diseño de la integración».
- **El handoff deja de crear el «Desarrollo» en silencio** para los proyectos de integración. Los 88 que existen se
  quedan como están (pregunta 3).

## El flujo: de lo vendido a la ejecución

```
Lo vendido ──▶ El diseño ──▶ Lo valida CS ──▶ Validación interna ──▶ Se construye
(quien vendió   (agente      (el CSE, un      (Elías, Alex o       (la fase «Desarrollo /
 lo confirma)    propone,     botón)           Marco)               Integración» del
                 el CSE       ▲                 ▲                    cronograma)
                 corrige)     └─ si el diseño cambia después, la validación se cae sola
```

1. **Lo vendido.** La sección «Lo que se compró» la propone el agente con lo que ya hay: la sección `desarrollo` y
   `alcance_contratado` del handoff, lo comprado de la reunión de handoff (`lib/handoff/lo-comprado.ts`, que hoy no
   llega a este documento) y los casos de uso de la propuesta. Siempre con cita. **Quien vendió la confirma** con un
   botón («Así lo vendí»). Si el diseño nace en la preventa, quien vendió la escribe antes del handoff. Puede subir su
   dibujo (una foto de la pizarra) y el agente lo lee para proponer el modelo de objetos (pregunta 7).
2. **El diseño.** El agente propone las secciones; el CSE las corrige. Cada vez que el agente genera o el CSE guarda,
   el agente **compara el diseño contra lo vendido confirmado** y, si algo se aparta, propone un cambio al registro con
   las dos citas: «Lo vendido decía: el negocio es el centro» / «El diseño dice: las facturas son el centro». El CSE
   también puede anotar uno a mano.
3. **Lo valida CS.** Botón «Valido este diseño», del CSE del proyecto. Guarda quién, cuándo y **qué versión** (deja una
   versión protegida en el historial, `lib/versiones`). Antes de validar se listan como avisos los `⚠️ Por validar`,
   las tramas sin ejemplo de mensaje y las decisiones pendientes: avisan y no frenan (la doctrina del 28 oct). Lo que
   sí frena: un cambio frente a lo vendido sin decidir.
4. **Validación interna.** Lo hace cualquiera de los tres con la celda nueva (abajo). Ve el diseño, el registro de
   cambios y lo que CS validó. Dos botones: «Validado, a construir» o «Devolver con una nota». Su lista de pendientes es
   la agenda de la mesa de alineación (en «Para ti» de cada uno: «Diseños por validar»).
5. **Se construye.** Desarrollo (Alejandro y Breiner) lee la versión validada. Cuando la fase «Desarrollo /
   Integración» del cronograma pasa a «en curso» sin un diseño validado, la fase lo muestra («Se empezó sin el diseño
   validado») y cuenta en la métrica. No se bloquea el cronograma (pregunta 4).

**Si el diseño cambia después de validar** (alguien edita una sección, o se suma un cambio frente a lo vendido), las
dos validaciones se caen y el recorrido vuelve al paso 3, como «Confirmar resultados» del handoff. La versión validada
sigue en el historial y desarrollo ve qué cambió desde ella.

### El registro de cambios frente a lo vendido

Una tabla nueva, **de solo agregar** (como `PresentacionDeDocumento`): ninguna fila se borra ni se edita, las
decisiones se agregan a su historial.

| Campo | Qué guarda |
|---|---|
| qué cambia | una línea |
| lo vendido decía | la cita, con su fuente (handoff, reunión de handoff, propuesta, lo confirmado por quien vendió) |
| el diseño dice | la cita de la sección del diseño |
| por qué | lo que dio el CSE o el agente («el cliente pidió ver sus facturas») |
| lo propuso | persona o agente, y cuándo |
| estado | propuesto · aprobado · rechazado |
| decidió | quién y cuándo, con nota |
| detectado antes de ejecutar | sí/no, calculado contra el inicio de la fase técnica (para la métrica 2) |

**Quién decide un cambio**: primero quien vendió; si no responde en dos días hábiles, cualquiera de la validación
interna (pregunta 5). El vendedor se entera en «Para ti» (pregunta 6: el aviso al vendedor de los pedidos fuera de
alcance está apagado desde el 16 oct; este sería otro, solo para estos cambios, que son pocos).

**Qué no es**: no es un pedido fuera de alcance. Fuera de alcance es algo que el cliente pide **además** de lo
comprado; un cambio frente a lo vendido es **otra forma** de hacer lo comprado. Si al decidir resulta que es algo
nuevo, el botón lo manda a fuera de alcance.

### Las tablas y los permisos

- `DisenoDeIntegracion`: el documento (`canvasId`, único), la empresa, el proyecto si lo hay, el estado del recorrido,
  quién vendió, lo vendido confirmado (por, en, versión), la validación de CS (por, en, versión) y la interna (por, en,
  versión, nota).
- `CambioFrenteALoVendido`: el registro, de solo agregar.
- Un `.sql` aditivo con RLS en las dos. Sin cambios en las tablas del canvas.
- Celdas nuevas en la sección `desarrollo` del registro de permisos:
  - `validarDiseno` (por defecto CSE y CSL);
  - `validarInterno` (por defecto CSL; SUPER_ADMIN la tiene siempre, o sea Elías y Marco, que en producción es
    SUPER_ADMIN y no VENTAS);
  - `confirmarLoVendido` (por defecto VENTAS y quien vendió el trato).

## Qué propone el agente y qué confirma la persona

| Pieza | El agente propone | La persona confirma |
|---|---|---|
| Lo que se compró | La frase que manda, qué entra y qué no, con citas del handoff, la reunión de handoff y la propuesta | Quien vendió: «Así lo vendí» o lo corrige |
| La historia | La persona de ejemplo y sus pasos por carril; qué está roto hoy según las reuniones | El CSE |
| El modelo de objetos | Objetos, centro, asociaciones, llaves, a partir de lo vendido y del dibujo de Ventas | El CSE; desarrollo lo revisa |
| Las tramas | Operación, dirección, datos, ejemplo de mensaje; con `⚠️ Por validar` lo que nadie dijo | El CSE y desarrollo |
| Cambios frente a lo vendido | Detecta la diferencia y la propone con las dos citas | Quien vendió, o la validación interna |
| Lo que falta decidir | Las preguntas de negocio abiertas en las reuniones | El CSE las ordena; el cliente las decide |
| Las validaciones | Nada: no las propone ni las da | El CSE y la validación interna |

La regla de siempre: el agente nunca inventa nombres de campos, propiedades ni volúmenes; lo que no está confirmado
va con `⚠️ Por validar`.

## El Diagnóstico de rendimiento en la ficha del cliente

**Elías tiene razón: en la ficha no se genera, y en producción nunca se generó uno desde ahí.**

- La ficha (La cuenta › Diagnóstico de rendimiento, `components/clients/EscalaDeLaCuenta.tsx`) usa la misma pantalla
  que la preventa, pero **es otro registro**: una exploración propia que cuelga de «Información del cliente» y copia
  los niveles de la preventa.
- **Ubicar los niveles sí funciona** en la ficha: lee las reuniones de toda la empresa por el chokepoint
  (`lib/exploraciones/posicionar-fuentes.ts`).
- **Generar el diagnóstico (el resumen que lee el cliente) nunca funciona**: solo lee las reuniones ligadas a las
  sesiones de esa misma escala (`lib/exploraciones/fuentes.ts:376` y `:485`), y la escala de la ficha no tiene sesiones
  por decisión («la cuenta no tiene sesiones»). Responde 409 antes de crear la corrida (`resumen-de-la-escala-server.ts:559`),
  con un mensaje que habla de sesiones que la ficha no deja agregar. Callejón sin salida.
- **Segundo freno**: en la ficha, «Generar con Nexus» solo aparece con al menos una parte validada
  (`validar-la-escala.ts:214`). Las cuentas con niveles copiados sin validar se quedan en «Vuelve a ubicar».
- **Comprobado sin IA** con `scripts/simular-resumen-de-la-escala.ts` sobre las 3 escalas de cuenta: las tres leen 0
  reuniones aunque la empresa tiene reuniones con transcripción (RC Inmobiliaria 51, Cemaco · Costa Rica 27, Cúprica 9).
- **A quién le pega**: de 169 clientes de cartera, 8 tienen preventa en Nexus. Para los otros 161, la ficha es el único
  lugar donde podría salir el diagnóstico.

| Dónde | Escalas | Con diagnóstico generado |
|---|---|---|
| Ficha del cliente | 3 | **0** |
| Preventa de un cliente | 8 | 4 |
| Preventa de un prospecto | 28 | 4 |

**El arreglo propuesto** (pregunta 9): que en la ficha el resumen lea **las mismas reuniones que ya usa la ubicación**:
primero las elegidas en cualquier exploración de la empresa, después las más recientes con transcripción (sin las
internas), con el mismo tope y siempre por el chokepoint, conservando la verificación de citas y la regla del segundo
dominio. Más: el botón aparece también con niveles sin validar y dice qué validar primero, y el 409 deja de hablar de
sesiones. Es un cambio a una decisión registrada, por eso va como pregunta. Es independiente del diseño de la
integración y puede ir primero.

## Las etapas

| Etapa | Qué se hace | Lo que se ve al terminar |
|---|---|---|
| **0 · Decidir** | Elías contesta las preguntas. Se elige el piloto. Si hay otra versión del documento del TAE, se compara el formato | El plan con las respuestas en este archivo |
| **A · Diagnóstico de rendimiento en la ficha** (aparte, puede ir primero) | El resumen de la ficha lee las reuniones de la empresa; el botón sin el segundo freno | En la ficha de RC Inmobiliaria, «Generar con Nexus» saca el diagnóstico con sus 51 reuniones, igual que en la preventa |
| **1 · El formato y los diagramas** | El tipo nuevo con sus 12 secciones; los tres diagramas en SVG con su acomodo y sus pruebas; el PDF. Sin agente todavía: se llena a mano | El ejemplo de Almacenes Ceiba armado dentro de Nexus, igual al artefacto, en el editor, en el enlace del cliente y en el PDF |
| **2 · Compartido y generado** | Documento de la empresa; la pieza en la preventa y en la ficha; el handoff lo ofrece y deja de crear el «Desarrollo»; el agente genera con sus fuentes | Marco empieza un diseño en la preventa de un prospecto; el día del handoff, el CSE lo abre desde la ficha y es el mismo, con lo que Marco escribió |
| **3 · Lo vendido y los cambios** | «Lo que se compró» con «Así lo vendí»; el registro de cambios; el agente compara y propone; el aviso a quien vendió | Si el CSE cambia el centro a facturas, aparece «Cambio frente a lo vendido» con las dos citas, y Marco lo ve en «Para ti» |
| **4 · Las validaciones** | Los dos botones, las celdas de permiso, la validación que se cae al cambiar, «Diseños por validar» en «Para ti» | El CSE valida; Alex lo ve en su lista y lo valida; si alguien edita después, el recorrido vuelve a «Lo valida CS» |
| **5 · Ejecución y medición** | La marca en la fase técnica del cronograma; las dos métricas en un panel; el arreglo de `DiagramStatic` | El panel dice cuántos proyectos de integración empezaron con el diseño validado y cuántos cambios se vieron antes |

**Piloto**: un proyecto de integración que empiece ahora (en la conversación, Marco nombra John Deere con Maco Honduras
y Centauro), más CEMACO como prueba hacia atrás: con su handoff y sus reuniones, ¿el agente habría marcado el cambio de
negocios a facturas? Si no lo marca, la etapa 3 no está lista.

## Cómo se miden las dos métricas

**Proyecto de integración**: tiene un diseño de la integración, o el tag `custom_dev`/`insider_one`, o su handoff trae
la sección `desarrollo` con contenido.

**Entra a ejecución**: el momento en que la fase «Desarrollo / Integración» de su cronograma pasa a «en curso»
(`TimelinePhase.status` y `statusChangedAt`; ya existe).

1. **Llegan validados.** De los proyectos de integración que entraron a ejecución en el mes, cuántos tenían la
   validación interna vigente (de la versión vigente) antes de ese momento. Hoy: **0 %** (no existe validación).
   Meta propuesta: 80 % al tercer mes.
2. **Cambios vistos a tiempo.** De los cambios frente a lo vendido registrados en el mes, cuántos se detectaron antes
   de la entrada a ejecución de su proyecto. Al lado, para no premiar no registrar nada: cuántos se registraron
   **después** de empezar, y cuántos pedidos fuera de alcance o retrabajos del mismo proyecto aparecen en ejecución.
   Meta propuesta: que lo de después baje mes a mes.

Las dos salen de las tablas nuevas y del cronograma, sin IA. Se ven en el panel de la etapa 5 y en el informe de los
lunes de North Star.

## Preguntas para Elías

1. **¿Qué consentimiento de CS tenías en mente?** Contexto: con ese nombre no hay nada en Nexus. Lo más parecido es
   «Confirmar resultados» del handoff: un botón del CSE que guarda quién y cuándo, y se cae solo si el resultado
   cambia. *Recomiendo* ese patrón para el botón del CSE.
2. **¿El diseño es de la empresa o del proyecto?** Contexto: si es del proyecto, no puede existir en la preventa,
   donde Marco vende la integración. *Recomiendo* de la empresa, ligado al proyecto cuando lo hay, como el Diagnóstico.
3. **¿Qué pasa con los «Desarrollo» que el handoff crea solo?** Contexto: hay 88, casi nadie los toca y 6 se
   publicaron al cliente. *Recomiendo* que el handoff deje de crearlos para los proyectos de integración y los ofrezca
   como diseño; los 88 se quedan como están, sin migrarlos.
4. **¿La validación interna frena la ejecución?** Contexto: frenar el cronograma no frena el trabajo real, solo lo
   saca de Nexus. *Recomiendo* no bloquear: la fase muestra «Se empezó sin el diseño validado», cuenta en la métrica, y
   se revisa en un mes con el número.
5. **¿Quién decide un cambio frente a lo vendido?** *Recomiendo* quien vendió; si no contesta en dos días hábiles,
   cualquiera de la validación interna (Elías, Alex o Marco).
6. **¿El vendedor recibe aviso de los cambios, y el cliente ve el registro?** Contexto: el aviso de pedidos fuera de
   alcance al vendedor se apagó el 16 oct por ruido. *Recomiendo* aviso en «Para ti» solo para estos cambios (son
   pocos), y que el cliente **no** vea el registro: ve el diseño validado.
7. **¿Quien vendió puede subir su dibujo y que el agente lo lea?** Contexto: en CEMACO, Marco dibujó la vista 360 en el
   handoff y se perdió; hoy el handoff solo guarda texto. *Recomiendo* que sí, en «Lo que se compró».
8. **¿Hay otra versión del documento del TAE?** Contexto: el PDF que llegó tiene 2 páginas, el mapeo de campos de
   Contacto y de Negocio («Monto pagado» que empieza en 0). Lo demás que describes (las vistas, la persona, las tramas
   con ejemplo, lo roto, vendido frente a recaudado) no está ahí; el ejemplo lo toma de tu descripción. *Recomiendo*
   mandarla antes de la etapa 1 para comparar.
9. **¿El Diagnóstico de rendimiento de la ficha puede leer las reuniones de la empresa?** Contexto: hoy decide «la
   cuenta no tiene sesiones», y por eso nunca se genera ahí. *Recomiendo* que lea las mismas reuniones que ya usa para
   ubicar los niveles, y hacerlo primero (etapa A), aparte de este plan.
10. **¿Con qué proyecto pilotamos?** *Recomiendo* uno de integración que arranque este mes (John Deere con Maco Honduras
    o Centauro), y CEMACO como prueba hacia atrás del detector.

## Para el roadmap

- **Qué cambió**: nada en el código. Este plan (`docs/diseno-de-integracion-plan.md`) y el ejemplo del formato
  (https://claude.ai/artifact/TPSWB49vaAGCKijUNeqgoy).
- **Hallazgos con número**: la plantilla «Mapa de integración» se usó 0 veces; 88 «Desarrollo» automáticos, 3 editados
  a mano; el Diagnóstico de rendimiento nunca se generó en la ficha (3 de 3 escalas de cuenta en 0); 161 de 169
  clientes de cartera solo podrían tenerlo en la ficha.
- **Sigue**: las respuestas de Elías a las 10 preguntas; después, la etapa A y la etapa 1.
