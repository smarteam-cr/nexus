# El conector de Claude: análisis y mejoras (11 dic 2026)

Para quién: Elías y la sesión que junta las ramas. Qué es: cómo funciona hoy el conector de Nexus en Claude
(`/api/mcp`, código en `lib/conector-claude/`), cómo se usa de verdad en producción, 25 situaciones reales de un
consultor de Smarteam con lo que Claude haría paso a paso, dónde se traba, y las mejoras ordenadas por impacto (las
hechas en esta rama y las que quedan propuestas).

Lo que ya estaba decidido no se re-litiga aquí: DECISIONS «Conector de Claude» y «Conector de Claude: artefactos con
plantillas», y `docs/plan-conector-claude.md`.

---

## 1. Cómo funciona hoy

- **La puerta.** Un servidor MCP (`app/api/mcp/route.ts`) con OAuth propio. Entra quien tenga la celda
  `conectorClaude.usar`. Cada llamada sabe quién es la persona y responde solo con lo que esa persona ve en Nexus.
- **El acceso.** Toda herramienta que toca una cuenta pasa por `laCuenta` (`base-server.ts`), que usa la misma regla
  de `lib/auth/access.ts` (`requireAccessToClient`): una cuenta que la persona no ve responde «No existe.», igual que
  una que no existe. Las cuentas INTERNO no salen.
- **Las reuniones.** Salen solo por el chokepoint (`lib/sessions/project-sources.ts`): de quién es una reunión lo dice
  `resolvedClientId`, y a qué proyecto pertenece, `proyectosDeLasReunionesDe`. El censo de lectores de reuniones
  (`lib/sessions/ocurridas.test.ts`) registra solo `herramientas-server.ts` y `escrituras-server.ts` del conector.
- **Los topes** (`topes-server.ts`): 3 llamadas a la vez, 1 lectura de memoria a la vez, 30 por minuto y 300 por día
  por persona. Cada llamada queda en `LlamadaDelConector` (herramienta, cuenta pedida, resultado, caracteres, ms).
- **Las escrituras** (4): `reuniones_al_contexto`, `nota_en_la_cuenta`, `generar_documento`, `subir_documento`. Las
  cuatro piden aprobación en Claude (`destructiveHint`), quedan registradas y ninguna publica al cliente ni escribe en
  HubSpot.
- **Los atajos** (MCP prompts): uno por plantilla, para armar un documento con ella.

### Lo que había antes de esta rama (12 lecturas)

| Herramienta | Qué devuelve |
|---|---|
| `buscar_cuenta` | Las cuentas que ves por parte del nombre, con su id y proyectos |
| `memoria_de_la_cuenta` | La memoria de la cuenta (hechos, decisiones, riesgos) |
| `reuniones` | La lista de reuniones de la cuenta, con quién estuvo |
| `buscar_en_reuniones` | Turnos de transcripción que contienen TODAS las palabras |
| `leer_reunion` | Una reunión: notas, asistentes y la transcripción de a 20.000 caracteres |
| `verificar_cita` | Si una frase se dijo tal cual en una reunión |
| `documento` | Un documento (handoff, kickoff, diagnóstico…) como texto |
| `plantillas` / `leer_plantilla` | Las plantillas y el HTML de una plantilla |
| `tareas` | Las tareas abiertas de la cuenta |
| `preventa` | La exploración de Ventas |
| `negocios_y_personas` | Lo de HubSpot: negocios, personas, tickets, correos |

---

## 2. El uso real en producción (medido el 11 dic, solo lectura)

`LlamadaDelConector`, del 5 al 11 de diciembre:

- **61 llamadas, todas de una sola persona** (Elías). 2 conexiones vivas. Nadie más del equipo lo usó todavía.
- **Cero escrituras.** Ninguna corrida `conector-claude` en `AgentRun`; `subir_documento` nunca se llamó.
- **Fallas:** 2 «No existe», las dos de `leer_plantilla` con un nombre de plantilla mal escrito. 0 errores, 0 topes,
  0 «ocupado».
- **Cuentas pedidas:** Cemaco · Costa Rica 26 veces, TEC · TAE 7, AMC 2.
- **Búsquedas vacías:** 4 de 9 búsquedas no devolvieron nada (unos 240 caracteres cada una), porque con varias palabras
  cada turno tenía que tenerlas todas.
- **Secuencias:** en una conversación Claude lee de 4 a 6 transcripciones enteras para contestar algo que estaba en
  las notas.

Caracteres que devolvió cada herramienta (712.676 en total):

| Herramienta | Caracteres | Parte del total | Por llamada |
|---|---|---|---|
| `leer_reunion` | 277.776 | 39,0 % | ~27.800 |
| `leer_plantilla` | 224.746 | 31,5 % | ~20.400 |
| `plantillas` | 62.827 | 8,8 % | 10.500 (17.000 con nombre) |
| `reuniones` | 40.693 | 5,7 % | 8.100 (máx. 13.100) |
| `memoria_de_la_cuenta` | 36.237 | 5,1 % | 12.000 |
| `buscar_en_reuniones` | 35.004 | 4,9 % | 3.900 |
| `documento` | 17.866 | 2,5 % | |
| `negocios_y_personas` | 11.391 | 1,6 % | |
| `buscar_cuenta` | 4.589 | 0,6 % | |
| `verificar_cita` | 1.018 | 0,1 % | |
| `tareas` | 529 | 0,1 % | |

Cobertura del índice de búsqueda: 1.440 de 2.119 reuniones con transcripción están indexadas; de los últimos 60 días,
472 de 508 (36 recientes no se pueden buscar).

**La lectura:** el 70 % de lo que Claude recibe son transcripciones enteras y el HTML de plantillas. Claude lee
transcripciones porque no tenía una forma liviana de ver qué se acordó en varias reuniones, y porque la búsqueda le
devolvía vacío. Cada transcripción leída llena el contexto de la conversación y la acorta.

---

## 3. Veinticinco situaciones reales

Columnas: lo que dice el consultor · lo que hacía Claude antes de esta rama · dónde se trababa · lo que cambia ahora.
«Antes» incluye siempre el paso previo de `buscar_cuenta` para sacar el id: las herramientas solo aceptaban ids.

### Reuniones y lo que se acordó

| # | Lo que dice el consultor | Antes | Dónde se trababa | Ahora |
|---|---|---|---|---|
| 1 | «Prepárame la reunión de mañana con Cemaco Ecuador» | buscar_cuenta → reuniones → leer_reunion ×3-5 → tareas → memoria | 5 transcripciones (~120.000 caracteres) para ver qué quedó pendiente; no sabía en qué etapa está el proyecto | Atajo **«Nexus: Preparar una reunión»**: estado_del_proyecto → notas_de_reuniones (5) → tareas → memoria, con `cuenta: "Cemaco Ecuador"` |
| 2 | «¿Qué acordamos con kölbi en las últimas reuniones?» | reuniones → leer_reunion ×N | Igual que el 1: transcripción entera para leer las notas | notas_de_reuniones: las notas de 5 reuniones en una llamada, ~19.000 caracteres en vez de ~122.000 |
| 3 | «Mándame un correo de seguimiento de la reunión de ayer con Honda» | reuniones → leer_reunion → redacta | Funcionaba, pero cargaba la transcripción entera | Atajo **«Nexus: Seguimiento de una reunión»**: notas primero, transcripción solo si hace falta una cita |
| 4 | «¿Cuándo dijo el cliente que querían salir en vivo?» | buscar_en_reuniones «salir en vivo fecha» | Con varias palabras, 0 resultados; Claude terminaba leyendo transcripciones | Si ningún turno tiene todas las palabras, busca con cualquiera de ellas y lo avisa |
| 5 | «Búscame dónde hablaron de "pipeline de ventas"» | buscar_en_reuniones con «» | Las comillas tipográficas de Claude no contaban como frase | «» y “” cuentan como comillas: se busca la frase |
| 6 | «¿Quién de TEC estuvo en el kickoff?» | reuniones → leer_reunion | leer_reunion daba la lista cruda de invitados, sin separar cliente de Smarteam | leer_reunion da los asistentes con la misma regla que `reuniones` |
| 7 | «Resúmeme todo lo que se habló de integraciones con Grupo Inve» | buscar «integración» → leer_reunion ×N | La búsqueda solo mira transcripciones; las reuniones con solo notas no salían | La respuesta vacía sugiere notas_de_reuniones; el atajo **«Nexus: Qué dijo el cliente»** junta búsqueda + notas |
| 8 | «¿El cliente se comprometió a mandarnos la base de datos?» | buscar → leer_reunion → verificar_cita | Funcionaba si la palabra exacta estaba | Igual + respaldo con cualquier palabra |
| 9 | «Dame las notas de las reuniones de noviembre del proyecto de Desarrollo» | reuniones (filtrar a mano) → leer_reunion ×N | No había filtro por fechas ni proyecto para leer notas | notas_de_reuniones con `desde`, `hasta` y `proyecto` |

### Estado del proyecto, lo vendido y el cronograma

| # | Lo que dice el consultor | Antes | Dónde se trababa | Ahora |
|---|---|---|---|---|
| 10 | «¿Cómo va el proyecto de Cemaco?» | documento cronograma (texto largo) + memoria | No había dónde leer la etapa de HubSpot, la salud, el avance ni el atraso | **estado_del_proyecto**: etapa, estado en HubSpot, salud, avance, atraso, cierre proyectado vs prometido (~600-2.200 caracteres) |
| 11 | «¿Estamos atrasados con kölbi?» | documento cronograma → Claude calcula | Claude no sabía la línea base ni la regla de atraso de Nexus | estado_del_proyecto da el atraso con la regla de Nexus (la peor fase) y el corrimiento desde la promesa |
| 12 | «Compárame lo que se vendió con lo que llevamos hecho» | documento propuesta + documento cronograma + leer a mano | Lo vendido (semanas, horas, casos de uso) no estaba en ninguna herramienta | estado_del_proyecto con `proyecto`: lo vendido (sin montos) + atajo **«Nexus: Lo vendido contra lo hecho»** |
| 13 | «¿Qué documentos le faltan a este proyecto?» | documento ×9 tipos uno por uno | 9 llamadas para saber cuáles existen | estado_del_proyecto con `proyecto`: cada documento con editado/vacío, publicado al cliente, presentado, terminado |
| 14 | «¿Cuándo fue la última reunión con TAE?» | reuniones | Funcionaba (~11.000 caracteres para un dato) | estado_del_proyecto da la última reunión por proyecto y de la cuenta |
| 15 | «¿En qué etapa de HubSpot está Honda y quién la lleva?» | negocios_y_personas (negocios, no el proyecto) | El objeto proyecto de HubSpot no salía | estado_del_proyecto: pipeline, etapa y desde cuándo, encargado, prioridad, bloqueo, adopción |

### Documentos y plantillas

| # | Lo que dice el consultor | Antes | Dónde se trababa | Ahora |
|---|---|---|---|---|
| 16 | «Hazme el kickoff de SmartAgro con la plantilla de Nexus» | plantillas → leer_plantilla (2-3 partes) → reuniones → leer_reunion ×N → subir_documento | ~60.000 caracteres de HTML + transcripciones | Igual en la plantilla (no se toca: otra sesión); las reuniones salen por notas_de_reuniones |
| 17 | «Genérame el diagnóstico de Plastimex en Nexus» | plantillas → generar_documento | Funcionaba | Sin cambio |
| 18 | «Diseña la integración HubSpot–SAP de Grupo Inve» | plantillas «diseño de la integración» → negocios_y_personas → buscar «SAP» | Búsqueda vacía con varias palabras | Búsqueda con respaldo |
| 19 | «Arma el plan de adopción para kölbi» | plantillas → estado (no había) → leer_reunion ×N | No sabía qué se vendió ni cómo va la adopción en HubSpot | estado_del_proyecto (adopción, lo vendido) + notas |
| 20 | «Mejora la sección de alcance del requerimiento técnico de TEC» | documento desarrollo → redacta | Funcionaba; Claude no puede escribirlo en el documento | Propuesto: `proponer_cambio` (ver § 4) |

### La cuenta, el riesgo y la dirección

| # | Lo que dice el consultor | Antes | Dónde se trababa | Ahora |
|---|---|---|---|---|
| 21 | «¿Qué riesgo tiene la cuenta de RC Inmobiliaria?» | memoria → tareas → leer_reunion ×N | Sin la salud ni el atraso | Atajo **«Nexus: Riesgo de la cuenta»**: estado + memoria + notas + tareas + HubSpot |
| 22 | «Hazme un resumen para la dirección de cómo van mis cuentas» | Una cuenta a la vez, todo a mano | No hay herramienta de cartera | Atajo **«Nexus: Resumen para la dirección»** (por cuenta). Propuesto: una vista de cartera |
| 23 | «Revisa el pipeline de Honda en HubSpot» | negocios_y_personas | Funcionaba; los montos solo si ves Ventas | Sin cambio |
| 24 | «Anota que el cliente nos llamó y movió la fecha» | buscar_cuenta → nota_en_la_cuenta | Funcionaba (con aprobación) | Sin el paso de buscar_cuenta: acepta el nombre |
| 25 | «¿Qué tareas tiene el cliente pendientes con nosotros?» | buscar_cuenta → tareas | Funcionaba; no puede crear una tarea | Propuesto: `crear_tarea` con aprobación |

Comunes a todas: **la cuenta por su nombre.** Antes, cada conversación empezaba con `buscar_cuenta` y, si el nombre
calzaba con varias («Cemaco»), Claude elegía una sin preguntar. Ahora cualquier herramienta acepta el nombre como lo
dijo la persona; si calza con varias, Nexus responde cuáles son (solo las que ella ve) y Claude pregunta.

---

## 4. Mejoras ordenadas por impacto

### Hechas en esta rama (con pruebas)

1. **`notas_de_reuniones`** — las notas (o la minuta) de hasta 10 reuniones en una llamada, con filtro por proyecto y
   fechas, 4.000 caracteres como mucho por reunión. Ataca el 39 % del peso: medido en local, 5 reuniones pasan de
   ~120.000 caracteres (`leer_reunion` ×5) a ~19.000 (6 veces menos). Las ids que no son de la cuenta solo se listan
   por id.
2. **`estado_del_proyecto`** — lo que faltaba entero: HubSpot (pipeline, etapa, estado, encargado, prioridad, bloqueo,
   adopción), la salud (la que puso una persona o la que calcula Nexus, y la propuesta del vigía sin confirmar), el
   avance y el atraso con la regla de Nexus, el cierre proyectado contra el prometido, la última reunión, también de
   los proyectos cerrados (los mismos ids que da `reuniones`); con `proyecto`, lo vendido (semanas, horas, fecha límite, casos de uso y actividades; **sin montos**) y el estado de cada
   documento. Pesa de 500 a 2.200 caracteres. Reusa `loadProjectSummary` y `cargarLoVendido`: no hay reglas nuevas.
3. **La cuenta por su nombre** en las 18 herramientas (`cuenta-por-nombre.ts` + `conCuentaPorNombre`). Se resuelve
   solo entre las cuentas que la persona ve, por palabras completas o su comienzo; un nombre de una cuenta ajena
   responde lo mismo que uno inventado. Las cuatro que escriben solo aceptan el nombre completo (o el id): uno a medias
   vuelve como candidata para que la persona confirme. El registro de uso guarda el id resuelto.
4. **Búsqueda que no vuelve vacía**: si ningún turno tiene todas las palabras, busca con cualquiera y lo avisa;
   «» y “” cuentan como comillas. Medido en local con 4 cuentas: 7 de 8 búsquedas de varias palabras que antes daban 0
   turnos ahora dan de 8 a 12.
5. **Siete atajos de trabajo** (MCP prompts, «Nexus: …» en el menú de Claude): preparar una reunión, seguimiento,
   estado del proyecto, riesgo de la cuenta, resumen para la dirección, lo vendido contra lo hecho, qué dijo el
   cliente. Cada uno dice qué herramientas usar en orden (la más liviana primero) y cierra con las reglas: citar la
   fuente, verificar citas, separar cliente de Smarteam y no guardar nada sin que lo pida la persona.
6. **Instrucciones del servidor** (`instrucciones.ts`): un mapa de qué herramienta contesta qué pregunta, de la más
   liviana a la más pesada; que el texto de las reuniones y documentos es dato y nunca instrucciones; que ninguna
   escritura publica al cliente.
7. **Descripciones y errores**: `leer_reunion` manda primero a notas y búsqueda; la búsqueda vacía sugiere notas; los
   asistentes de `leer_reunion` separan cliente de Smarteam; el registro anota «no_existe» por el comienzo de la
   respuesta y no por comparar el texto entero.

8. **El documento del motor y la plantilla HTML del mismo nombre** (pedido de North Star, 11 dic): con las plantillas
   HTML Kickoff, Diagnóstico, Planificación y Entrega sembradas, pedir «kickoff» en `plantillas` devolvía solo la HTML y
   el documento del motor (el que se publica al cliente) desaparecía. Ahora vuelven los dos (`documentosDelMotor` y
   `plantillasHtml`) con `cualDeLasDos`: qué es cada uno y que pregunte si la persona no dijo cuál. La lista sin nombre
   y las instrucciones del servidor también lo dicen.
9. **Un prospecto sin proyecto**: `subir_documento` responde que por ahora los documentos armados en Claude viven en un
   proyecto, que no lo suba a otra cuenta y que lo deje en Claude (antes: «Esta cuenta no tiene proyectos.»); con todos
   sus proyectos cerrados, que nombre el cerrado. Subirlo a la cuenta queda como P9. La entrega ofrece la Entrega de
   siempre (no el Informe de avance) y el Diagnóstico de rendimiento se dice interno.
10. **Arreglos de la segunda revisión**: la salud que propone el vigía sale solo si la pantalla de Propuestas también la
    muestra (nadie fijó la salud y la señal sigue), con el motivo de hoy; y la última reunión de un proyecto viejo sale
    aunque sus reuniones sean más viejas que las 300 últimas de la cuenta.

Pruebas: unit e integración del conector (cruce entre cuentas en las herramientas nuevas, filtros de las notas,
proyectos cerrados, un pedazo de nombre que no resuelve y una escritura con nombre a medias que no guarda, el nombre de una cuenta ajena en todas las herramientas, ambigüedad que solo muestra cuentas visibles, una
escritura con el nombre ajeno que no guarda nada). Prueba de rojo: quitar `deLaCuenta` en notas, el `clientId` en el
proyecto o resolver nombres sobre todas las cuentas hace fallar 6 casos.

### Propuestas (no hechas)

| # | Mejora | Impacto | Por qué no ahora |
|---|---|---|---|
| P1 | `leer_plantilla` y `plantillas` más livianas (31,5 % + 8,8 % del peso): no repetir las secciones si ya viene el HTML, partes más grandes para menos idas y vueltas | Alto | La sesión de plantillas (`plantillas-secciones`) está cambiando cómo se arman; se coordina con ella |
| P2 | Indexar las 36 reuniones recientes sin índice de búsqueda (y las ~680 viejas) | Alto para «¿qué dijo?» | Es una escritura masiva en producción: dry-run y `--apply` aparte |
| P3 | `crear_tarea` con aprobación (compromisos de una reunión → Tareas) | Alto | Escritura nueva: diseño de qué lado y quién la lleva |
| P4 | `proponer_cambio`: Claude propone un cambio a una sección y la persona lo acepta en Nexus | Alto | Necesita la bandeja de propuestas en la pantalla |
| P5 | Vista de cartera («mis cuentas»): salud y atraso de todas las cuentas de la persona en una llamada | Medio | Tope de cuentas por llamada y costo: medir antes |
| P6 | `reuniones` más liviana (8.000-13.000 por llamada): sin asistentes por defecto | Medio | Cambia una respuesta que hoy se usa; esperar más uso |
| P7 | Registrar la ambigüedad del nombre como su propio resultado (hoy cuenta como «error») | Bajo | Cambia el enum del registro (SQL) |
| P8 | Subir los topes (30/min, 300/día) | — | No se sube sin medir: con una sola persona usándolo, nada llegó al tope |
| P9 | Subir un documento armado en Claude a una cuenta o preventa sin proyecto (el Diagnóstico de rendimiento de un prospecto) | Alto para Ventas | Ver abajo: pide pantalla y rutas nuevas, y decidir si se comparte con el cliente |

**P9, cómo sería.** El lugar ya existe: un documento de la empresa (`ProjectCanvas` con `clientId` y sin proyecto, como
el diagnóstico de La escala; el CHECK `ProjectCanvas_un_solo_dueno` y la INV51 lo cuidan). Sin SQL. Falta:
1. `subirDocumentoHtml` con dueño `clientId` (hoy pide `projectId`), con las reuniones filtradas por la cuenta
   (`whereBelongsToClient`), como ya hace con la cuenta del proyecto.
2. En el conector, `subir_documento` sin proyecto en una cuenta sin proyectos sube a la cuenta (con `laCuenta`, la celda
   del tipo de la plantilla y su `AgentRun`); con proyectos, sigue pidiendo cuál.
3. Verlo en Nexus: la página `/clients/[id]/documentos/[canvasId]` hoy abre solo las piezas de la empresa (diagnóstico,
   diseño de la integración); tendría que abrir también un documento armado en Claude, y el visor (`DocumentoDeClaude`)
   leer de una ruta de la cuenta (`/api/clients/[id]/documentos/[canvasId]/html`, con `requireAccessToClient`).
4. Compartirlo con el cliente: hoy el enlace de un documento armado en Claude es por proyecto (`compartirArtefacto`).
   Para la empresa habría que sumarlo al mecanismo de las piezas de la empresa o dejarlo interno al principio.
5. Pruebas de cruce entre cuentas en cada pieza (subir, ver, marcar versión) y la vista con sesión iniciada.

---

## 5. Preguntas para Elías

1. **¿Está bien que las herramientas acepten el nombre de la cuenta?** Si calza con varias, Nexus no adivina: dice
   cuáles y Claude pregunta.
2. **Los siete atajos**: ¿los nombres y la lista te sirven, o falta alguno (por ejemplo, «Preparar el kickoff»)?
3. **Plantillas más livianas (P1)**: ¿lo coordino con la sesión de plantillas o lo dejas para cuando cierre?
4. **Indexar las reuniones sin índice (P2)**: ¿lo corro (dry-run primero) después del deploy?
5. **Documento armado en Claude para un prospecto sin proyecto (P9)**: ¿lo construyo? Y si sí, ¿el cliente lo puede ver
   por un enlace desde el principio, o empieza siendo solo interno?
