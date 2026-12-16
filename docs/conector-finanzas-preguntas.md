# Finanzas en el conector de Claude: las preguntas de prueba

Para qué sirve: comprobar que el conector responde lo que alguien de Finanzas le pregunta, con los mismos números que
las pantallas de Nexus. Son preguntas reales de Alex (CFO), Marco (CEO) y María José. Cada una dice qué herramienta
debería usar Claude y qué tiene que traer la respuesta.

**Cómo se corrió (15 dic 2026):** cada herramienta, en el mismo proceso que el servidor, contra la base de PRODUCCIÓN.
La conexión iba en solo lectura (`default_transaction_read_only=on`): la base rechaza cualquier escritura. Se corrió
como una persona Super Admin. Las 42 preguntas respondieron. En las 14 que tienen una cifra de pantalla para comparar,
la cifra se calculó con el cargador de esa pantalla y salió **igual** en todas. El guion fue un archivo temporal y no
queda en el repo; las respuestas completas quedaron fuera del repo.

Producción todavía no tiene las columnas de «incobrable» (el SQL de esta rama). En la corrida se leyeron como vacías:
nadie está marcado incobrable.

Las tres escrituras (marcar incobrable, el extracto del BCR y el saldo de un banco) no se probaron contra producción.
Las prueban las pruebas de integración contra la base local (`lib/cobranza/incobrable.int.test.ts` y
`lib/finanzas/caja/extracto.int.test.ts`) y la guarda de permisos.

Marcas del resultado:

- ✅ **= pantalla**: la cifra del conector es la misma que calcula el cargador de esa pantalla.
- ✅ **leída**: respondió bien y se leyó a ojo. Su número sale de un cargador ya comparado en otra pregunta, o no hay
  una pantalla con la cifra.
- ⚠ **con aviso**: respondió bien, pero los datos tienen algo que Alex tiene que mirar (abajo, «Lo que encontró la
  prueba»).

## Facturación y cobranza

| # | Quién | Pregunta | Herramienta | Qué debe responder | Resultado |
|---|---|---|---|---|---|
| 1 | Alex | ¿Qué tengo que facturar esta quincena? | `finanzas_cobros` (que: por_facturar) | Las cuotas sin factura hasta el fin de la quincena, por cliente, y cuáles están atrasadas | ✅ leída: 15 cuotas, US$24.934; 12 atrasadas, US$17.800 |
| 2 | Alex | ¿Qué facturo mañana? | `finanzas_cobros` (por_facturar, hasta: mañana) | Lo mismo, hasta mañana | ✅ leída |
| 3 | Alex | ¿Cuánto hay por cobrar y cuánto está vencido? | `finanzas_cobros` (por_cobrar) | Facturas por cobrar, total y vencido, del mes y de todo | ✅ = pantalla: US$78.406,50 y ₡3.217.601 (Cobranza › cola) |
| 4 | Alex | ¿Quién nos debe y desde cuándo? | `finanzas_cobros` (quien_debe) | Cliente por cliente: vencido, por vencer, falta facturar, desde cuándo y último contacto | ✅ = pantalla: vencido US$57.453,16 y ₡1.265.600 (Cobranza › Quién nos debe) |
| 5 | Alex | ¿Qué cuentas están marcadas incobrables? | `finanzas_cobros` (incobrables) | Las marcadas, quién y cuándo, y lo que quedó sin cobrar | ✅ leída: ninguna (en producción falta el SQL) |
| 6 | Alex | ¿Cómo está RC Inmobiliaria? | `finanzas_cuenta` | Estado de cuenta por moneda, servicios con tipo y plan, facturas con pagos, días de pago, rentabilidad | ⚠ con aviso: la cuota de nov dice FAC/2026/0409, que Odoo anuló |
| 7 | Alex | ¿Cuándo fue lo último que le facturamos a kölbi y cuánto nos debe? | `finanzas_cuenta` | La última factura (FAC/2026/0398, ₡20.796.460,17) y lo por cobrar según las facturas | ⚠ con aviso: las cuotas dicen que no debe nada; Odoo, ₡20,8 millones |
| 8 | María José | ¿Cuánto tarda en pagar Electrocaribe y qué le falta facturar? | `finanzas_cuenta` | Días promedio de pago (3) y las facturas sin cuota | ⚠ con aviso: 4 facturas de US$45 sin cuota desde septiembre |
| 9 | María José | ¿De quién es la FAC/2026/0398? | `finanzas_facturas` (numero) | Cliente, montos, estado y pagos | ✅ = pantalla: PUBLIMARK (kölbi), ₡20.796.460,17 (la copia de Odoo) |
| 10 | María José | ¿Qué facturas tiene Insider este año? | `finanzas_facturas` (cliente, desde) | Las 3 de Mercury, con estado y pagos | ⚠ con aviso: sus clientes de Mercury no están emparejados con una cuenta |
| 11 | Alex | ¿Hay una factura de US$2.812,50? | `finanzas_facturas` (monto) | Primero la que calza al centavo (FAC/2026/0386, RC Inmobiliaria) | ✅ leída (se ajustó: ver abajo) |
| 12 | María José | ¿Qué facturas de RC Inmobiliaria siguen sin pagar? | `finanzas_facturas` (soloPorCobrar) | Ninguna según Odoo | ✅ leída: ninguna (la 0409 se anuló) |
| 13 | Alex | ¿Qué vendimos que no estamos facturando? | `finanzas_vendido_sin_facturar` | Ventas ganadas sin servicio que las cobre y lo recurrente vendido sin facturar | ✅ leída: 66 ventas, US$582.335,67 |
| 39 | Marco | ¿Cuánto nos deben y quiénes son los que más deben? | `finanzas_cobros` (quien_debe) | Lo mismo que la 4 | ✅ leída |
| 41 | María José | ¿Qué comisiones de aliados tiene kölbi? | `finanzas_cuenta` | Las comisiones de la cuenta | ✅ leída: kölbi no tiene comisiones de aliados |
| 43 | Alex | ¿Qué le vendimos a kölbi que no se está facturando? | `finanzas_vendido_sin_facturar` (cliente) | Solo las ventas de kölbi sin servicio | ✅ leída: 3 ventas, US$175.500 (una es la extensión de enero a marzo de 2027) |

## Bancos y flujo

| # | Quién | Pregunta | Herramienta | Qué debe responder | Resultado |
|---|---|---|---|---|---|
| 14 | Alex | ¿Cuánto hay en los bancos hoy? | `finanzas_bancos` | El saldo de cada cuenta, en colones y en dólares, y la fecha de cada saldo | ✅ = pantalla: US$92.898,86 y ₡24.938.195,76 (Dónde está la plata) |
| 15 | Alex | ¿Cuánto teníamos al 1 de enero? | `finanzas_bancos` (al: 2026-01-01) | Que no hay saldos de ese día, y el primero que hay de cada cuenta | ✅ leída: los primeros son del 13 nov (Mercury) y del 8 dic (BCR y BAC) |
| 16 | María José | ¿Qué movimientos del BCR de noviembre son traslados? | `finanzas_bancos` (banco: BCR) | Que «BCR» calza con dos cuentas y cuáles son | ✅ leída: pide elegir la cuenta (lo esperado) |
| 17 | Alex | ¿Qué movimientos tuvo Mercury en noviembre? | `finanzas_bancos` (banco, mes) | Cada movimiento marcado: cliente, traslado, pago nuestro, intereses | ✅ leída |
| 18 | Alex | ¿Nos alcanza la plata las próximas seis semanas? | `finanzas_flujo` | Lo que entra y sale por quincena, lo libre al final y el primer faltante | ✅ = pantalla: hoy y libre iguales; sin faltante (Dónde está la plata) |
| 19 | Alex | ¿Qué pagos vienen esta semana? | `finanzas_flujo` (semanas: 2) | Los pagos de la semana con su día y por qué | ✅ leída: planilla de la quincena y la comisión de salida de Andrés |
| 20 | Marco | ¿Qué cobros esperamos de aquí a fin de enero? | `finanzas_flujo` (semanas: 7) | Los cobros por fecha; los contra entrega aparte | ✅ leída: 45 cuotas, US$47.274,34 y ₡4.026.003; 4 contra entrega de Cemaco (US$6.000) |
| 42 | Alex | ¿Cuánto teníamos en el BAC en dólares al 1 de diciembre? | `finanzas_bancos` (al) | Que no hay saldo de ese día y cuál es el primero | ✅ leída |

## El mes, los gastos y el crecimiento

| # | Quién | Pregunta | Herramienta | Qué debe responder | Resultado |
|---|---|---|---|---|---|
| 21 | Marco | ¿Cómo cerró noviembre? | `finanzas_mes` (mes) | Facturado, cobrado, gasto real, piso, si lo cubre, cierre | ✅ = pantalla: facturado US$32.023,61, cobrado US$20.999,08 (Punto de equilibrio) |
| 22 | Marco | ¿Cómo va diciembre? ¿Cubrimos el piso? | `finanzas_mes` | Lo mismo de este mes, con el gasto proyectado | ✅ = pantalla: facturado US$30.953,63, piso US$33.678,75 |
| 23 | Marco | ¿Cuánto se le pasó a Smart Agro en octubre? | `finanzas_mes` (mes) | Lo que salió y volvió, y que no es gasto | ✅ = pantalla: salió US$2.709,11, volvió US$9,84 |
| 24 | Alex | ¿A cuánto estuvo el dólar en marzo? | `finanzas_mes` (mes) | El tipo de cambio del mes y su fuente | ✅ = pantalla: ₡472,15 |
| 25 | Alex | ¿Está cerrado octubre? ¿Cambió algo después? | `finanzas_mes` (mes) | Quién y cuándo lo cerró, y si cambió algo después | ✅ = pantalla: cerrado el 9 nov por Alex; sí cambió algo después |
| 26 | Alex | ¿En qué se nos fue la plata en noviembre? | `finanzas_gastos` (mes) | Planilla sumada, recurrentes por categoría, gastos por proveedor, tarjetas por comercio | ✅ = pantalla: planilla US$21.806,33 y ₡5.918.000; recurrentes US$4.644,58 (Gastos del mes) |
| 27 | Alex | ¿Cuánto gastamos de septiembre a noviembre, mes a mes? | `finanzas_gastos` (desde, hasta) | El total del rango y cada mes | ✅ leída |
| 28 | Marco | ¿Cuáles fueron los gastos más grandes de octubre? | `finanzas_gastos` (mes) | Los más grandes primero | ✅ leída: en octubre hay un solo gasto anotado (Meta Ads, US$289,65) |
| 29 | Marco | ¿Cuánto subió el gasto de diciembre contra noviembre? | `finanzas_gastos` | La variación por bloque, con su % | ✅ leída |
| 30 | Alex | ¿Cuánto pagamos de planilla por Ontop y por Deel? | `finanzas_planilla` | Mes por mes por plataforma, con los cargos de la plataforma | ✅ leída |
| 31 | Alex | ¿Qué licencias revendemos y cuánto le pagamos a HubSpot? | `finanzas_licencias` | Los contratos de kölbi y los pagos a HubSpot del año | ✅ leída: pagos de 2026, US$117.679,32 |
| 44 | Alex | ¿Cuánto llevamos pagado de planilla desde octubre? | `finanzas_planilla` (desde: 2026-10) | Mes por mes desde octubre, por plataforma | ✅ leída: Ontop US$17.183,49 en octubre, US$27.023,70 en noviembre y US$7.062,87 en diciembre; Deel, nada |
| 45 | Marco | ¿Cuánto le pagamos a HubSpot este año por las licencias que revendemos? | `finanzas_licencias` | Los pagos a HubSpot del año, con su total | ✅ leída: 6 pagos, US$117.679,32 |
| 35 | Marco | ¿Cuánto es el ingreso recurrente y cuánto nos dejó HubSpot en comisiones? | `finanzas_crecimiento` | Recurrente del mes por tipo, comisiones de HubSpot por mes | ✅ leída: recurrente US$3.114 |
| 36 | Marco | ¿Cuánto tenemos comprometido para 2027, con y sin kölbi? | `finanzas_crecimiento` (comprometido) | Facturado y programado contra el piso, con y sin kölbi | ⚠ con aviso = pantalla: US$64.670,72 contra un piso de US$411.932,28; kölbi no tiene cuotas en 2027 |
| 37 | Marco | ¿Qué tan concentrados estamos en pocos clientes? | `finanzas_crecimiento` (concentracion) | La parte de los 1, 3, 5 y 10 primeros, por servicio y con licencias | ✅ leída: kölbi se lleva el 19 % del servicio (46 % con licencias) |
| 38 | Marco | ¿Cuánto vendimos cada mes contra lo facturado? | `finanzas_crecimiento` (ventas_por_mes) | Mes a mes, sin restarlos | ✅ = pantalla: vendido US$714.205,67 |
| 40 | Alex | ¿Cuánto vendimos a clientes nuevos este año? | `finanzas_crecimiento` | Nuevos y ya clientes, con la regla de las comisiones | ✅ leída: nuevos US$375.935 (31 ventas) |

## Revisión y pendientes

| # | Quién | Pregunta | Herramienta | Qué debe responder | Resultado |
|---|---|---|---|---|---|
| 32 | Alex | ¿Qué no cuadra en Finanzas? | `finanzas_revision` | Cobros sin factura, notas de crédito sueltas, dos veces, pagadas sin fecha | ✅ leída |
| 33 | María José | ¿Qué me toca hoy en Finanzas? | `finanzas_revision` (pendientes) | Las tareas de hoy y de la semana y cuántos hay en cada lista | ✅ = pantalla: 9 tareas (Pendientes) |
| 34 | María José | ¿Qué cuotas están cobradas sin factura? | `finanzas_revision` (cobros_sin_factura) | La lista con su monto | ✅ leída |

## Quién ve qué (pruebas automáticas)

| Prueba | Dónde | Qué comprueba |
|---|---|---|
| Sin permiso de Finanzas | `lib/conector-claude/ruta.test.ts` | Una CSE no ve ninguna herramienta `finanzas_*` en la lista. Si llama a una, recibe «No tienes acceso a esto en Nexus.» |
| Caja sin planilla | `lib/conector-claude/ruta.test.ts` | Con «Caja y pagos» y nada más, ve solo bancos, flujo, mes, crecimiento y licencias. La planilla le responde que no |
| Salarios por persona | `lib/conector-claude/finanzas-guarda.test.ts` | Con «Caja y pagos» y sin la planilla, el punto de equilibrio llega con la planilla sumada; con la planilla, completo |
| Ninguna sin guarda | `lib/conector-claude/finanzas-guarda.test.ts` | Toda herramienta de Finanzas se define con su guarda; sin permiso responde que no y no toca la base |

## Lo que encontró la prueba

**Corregido en el conector antes de entregarlo:**

- **El flujo decía «no hay contratos de licencias de HubSpot».** Los dos contratos de kölbi existen, pero no tienen
  cargado lo que se le paga a HubSpot ni sus meses de crédito. Ahora la respuesta lo dice así.
- **El flujo de seis semanas mostraba solo hasta el 31 de diciembre** sin decirlo: la caja proyecta por quincena
  hasta fin de año. Ahora lo avisa; de ahí en adelante, solo los cobros esperados.
- **«Ingresos del mes» decía que sumaba lo de los aliados**, y hoy el punto de equilibrio no lo suma: la regla
  «los aliados cubren el piso» está apagada. La nota ahora dice qué suma.
- **La concentración mostraba la razón social** («PUBLIMARK SOCIEDAD ANONIMA»). Ahora muestra el nombre de la cuenta
  («kölbi»).
- **Buscar por monto era muy holgado**: «US$2.812,50» traía también las de US$2.800. Ahora la holgura es del 0,1 % y
  van primero las que calzan al centavo.

**Para que Alex lo mire (datos, no el conector):**

- **kölbi:** Odoo tiene la FAC/2026/0398 (₡20.796.460,17) por cobrar, pero sus cuotas dicen que no debe nada: esa
  factura y otras cuatro no tienen cuota. Además, la FAC/2026/0232 aparece en la copia de Odoo como «US$11.541.250»:
  la moneda está mal. La respuesta ahora avisa cuando las cuotas y las facturas no coinciden.
- **RC Inmobiliaria:** la cuota de noviembre (US$2.800) sigue «facturada, sin cobrar» con la FAC/2026/0409, que Odoo
  anuló con la NC/2026/0030. Lo por cobrar de la cuenta probablemente está de más. La respuesta ahora lo avisa.
- **Electrocaribe:** las cuotas terminan en julio, y desde septiembre se le facturan US$45 al mes sin cuota.
- **Lo comprometido de 2027 «sin kölbi» da lo mismo que «con kölbi»:** kölbi se factura desde Odoo sin plan de pago,
  así que ninguna de sus cuotas de 2027 está en lo comprometido. La respuesta lo dice. Para que cuente, hay que cargarle
  las cuotas de 2027 (la extensión del contrato de enero a marzo es la venta de US$48.000 sin servicio).
- **Insider:** sus facturas de Mercury no tienen cuenta en Nexus (el cliente de Mercury no está emparejado).
- **Saldos de los bancos:** no hay saldos del 1 de enero. Los primeros son del 13 nov (Mercury) y del 8 dic (BCR y
  BAC). Alex los carga con `finanzas_cargar_saldo` o en la Caja.

## Lo que el conector todavía no sabe

- **Qué cambió después de cerrar un mes**: el cierre guarda solo si cambió algo (sí o no), no qué fue. La respuesta
  manda a Finanzas › Cierre del mes.
- **Los días que tarda un cliente en pagar y la concentración por cliente** no salen en ninguna pantalla. El conector
  los arma con las cuotas, las facturas y las comisiones de Nexus y lo dice en cada respuesta. La comisión de HubSpot
  de cada cliente es un estimado (HubSpot paga el trimestre en un solo monto). Lo comprometido sin kölbi sí sale de la
  pantalla: es el mismo reporte del punto de equilibrio sin las cuentas de kölbi.
- **Los pagos a HubSpot en la proyección de la caja**: la caja todavía no los cuenta. El flujo los muestra aparte, y
  solo cuando el contrato tiene cargado su costo.
- **Los casos de uso activos que se facturan y su precio promedio** (la meta de 2027): ninguna cuota ni servicio dice a
  qué caso de uso corresponde, y no hay casos cargados. La respuesta lo dice y da lo más cercano (el promedio por cuenta
  recurrente); medirlo pide decidir cómo se amarra un cobro a un caso.
- **El ingreso de Smarteam de 2025**: la copia de facturas de ese año está incompleta. La respuesta dice que no se mide
  y da la medida más cercana (lo facturado del Punto de equilibrio, desde las cuotas).

## Después de las dos revisiones (15 dic, otra corrida en solo lectura)

Se repitieron contra producción las 12 preguntas que tocan lo que cambió (5, 6, 7, 12, 18, 20, 22, 26, 27, 35, 36 y
41). Las comparaciones con las pantallas siguen iguales: la caja de hoy (US$92.898,86 y ₡24.938.195,76, sin
faltante), diciembre (facturado US$30.953,63 contra un piso de US$33.678,75), los gastos de noviembre (planilla
US$21.806,33 y ₡5.918.000, recurrentes US$4.644,58) y lo comprometido de 2027 (US$64.670,72 contra US$411.932,28).

Lo que cambió en las respuestas:

- **Lo comprometido sin kölbi** ahora es el mismo reporte de la pantalla sin las cuentas de kölbi. En 2027 da lo mismo
  con y sin kölbi (no tiene cuotas ni facturas ligadas en esos meses), y lo avisa.
- **Las facturas de RC Inmobiliaria por cobrar** (pregunta 12) ya no traen la FAC/2026/0409: Odoo la revirtió con una
  nota de crédito, y eso no es deuda. La cuota de noviembre sigue por cobrar en Cobranza, y `finanzas_cuenta` lo avisa.
- **Diciembre** (pregunta 22) da el estado con las palabras de la pantalla («En curso») y no da un resultado del mes
  hasta que la pantalla lo da.
- **Los cobros esperados** (pregunta 20) se fechan como en «Dónde está la plata»: 50 cuotas hasta fin de enero, por
  US$54.524,34 y ₡4.026.003. Cuatro son de Cemaco contra entrega (US$1.500 cada una): la caja las cuenta en su fecha, y
  la lista las marca «entra cuando se entregue».
- **El estado de cuenta** (preguntas 6, 7 y 41) trae las facturas de este año y el anterior. Lo que se le paga a HubSpot
  por cada contrato y la rentabilidad salen solo para dirección.
- **Los gastos de un rango** (pregunta 27) se comparan contra la misma cantidad de meses antes (septiembre a noviembre,
  contra junio a agosto), con los proveedores más grandes de cada moneda.
- **Sin kölbi desde un mes** («¿cuánto tenemos comprometido para 2027 sin kölbi desde abril?»): `finanzas_crecimiento`
  con `sinKolbiDesde: "2027-04"` lo suma Nexus. Hoy da lo mismo que con kölbi (US$64.670,72; faltan US$347.261,56).
- **Los pendientes de hoy** traen el recuadro «Esperan a…» de la página: 26 diferencias son preguntas de negocio que
  decide dirección en Conciliación.
- **Las licencias**, como su pantalla: con la Caja, cada contrato con su cliente, su % de servicio y lo que se le paga al
  proveedor; el monto del contrato y el cliente de cada pago a HubSpot, solo para dirección.
- **Quién ve qué, con las personas reales** (los permisos de producción, en solo lectura): Alex, Marco y Elías (Super
  Admin) ven las 15. María José ve 8 (Cobranza, la planilla y los gastos; no tiene «Caja y pagos»). Dinia ve 7
  (Cobranza y los gastos). Nadie más ve ninguna. Con Gastos y sin la planilla (Dinia), la respuesta de gastos de
  noviembre no trae ningún nombre del equipo.

## La pestaña «Finanzas» del conector (15 dic)

La pestaña Finanzas de «Conector de Claude» (`/claude-connector/finance`) saca de aquí sus preguntas de ejemplo, y la
prueba `lib/conector-claude/como-funciona.test.ts` falla si una pregunta de la pestaña no está en este documento. Las
tres herramientas que tenían una sola pregunta (lo vendido sin facturar, la planilla y las licencias) sumaron una cada
una, corrida en solo lectura contra producción: la 43, la 44 y la 45, en sus tablas.

Las tres escrituras se le piden así. Estas no se corren contra producción: las prueban las pruebas de integración.

| Herramienta | Cómo se le pide | Qué hace |
|---|---|---|
| `finanzas_marcar_incobrable` | Marca como incobrable la cuenta de [cliente]: cerró operaciones y no va a pagar. | La marca con el motivo, firmada a tu nombre, después de pedirte aprobación |
| `finanzas_marcar_incobrable` | Quítale la marca de incobrable a [cliente]: llegamos a un arreglo de pago. | Deshace la marca, también con aprobación |
| `finanzas_registrar_extracto_bcr` | Registra el extracto del BCR en colones de noviembre: te pego los movimientos y el saldo final. | Te muestra los totales y, si cuadra, lo guarda con tu aprobación |
| `finanzas_registrar_extracto_bcr` | Este es el extracto del BCR en dólares de octubre; marca los traslados a Mercury. | Lo mismo, con los traslados entre cuentas propias marcados |
| `finanzas_cargar_saldo` | Carga el saldo del BAC en dólares al 1 de enero: [monto]. | Te confirma la cuenta, el día y el monto, y lo guarda con tu aprobación |
| `finanzas_cargar_saldo` | El 1 de enero el BCR en colones tenía [monto]; cárgalo como cifra provisional. | Lo mismo, con la nota «cifra provisional» |

## El ingreso de Smarteam (16 dic)

Desde el 16 dic, Nexus da UN número de lo que gana Smarteam: el **ingreso de Smarteam**, que es lo facturado como
servicio (las facturas, sin las licencias que se le pagan a HubSpot) más las comisiones de aliados confirmadas. Toda
respuesta con un ingreso trae esa definición y en qué se diferencian las otras medidas. Las corrió cada persona con sus
permisos reales, en solo lectura contra producción.

| # | Quién | Pregunta | Herramienta | Qué tiene que traer | Resultado |
|---|---|---|---|---|---|
| 46 | Marco | ¿Cuánto pesa kölbi en nuestros ingresos y cuánto nos deja en comisiones de HubSpot? | `finanzas_cuenta` | Su parte del ingreso de Smarteam con la definición, las otras medidas al lado y su comisión de HubSpot | ✅ leída: 24,5 % (US$185.308,96 de US$756.395,91): US$128.812,89 de servicio y US$56.496,07 de comisión de HubSpot, estimada. Solo servicio, 23,6 %; con licencias, 51,8 %. HubSpot proyecta hoy US$4.701,60 al mes, según la copia de Partner del 15 dic |
| 47 | Marco | ¿Qué tan concentrados estamos en pocos clientes? | `finanzas_crecimiento` (concentracion) | Los primeros por ingreso de Smarteam, con su servicio, su comisión y las otras partes | ✅ leída: el primero (kölbi) 24,5 %, los 5 primeros 39,6 %, los 10 primeros 50,2 %; aparte, 15 facturas (US$21.255,27) que no se suman dos veces porque su plata ya está en una comisión o un fondo de mercadeo |
| 48 | Marco | ¿Cuánto fue el ingreso de Smarteam este año? | `finanzas_crecimiento` | El total, el servicio, las comisiones y lo que no entra | ✅ leída: US$756.395,91 = US$546.378,04 de servicio + US$210.017,87 de comisiones (US$188.168,35 de HubSpot); las licencias, US$320.459,47, no entran; con el ingreso de cada mes |
| 49 | Alex | ¿Cuánto fue el ingreso de Smarteam de noviembre? | `finanzas_mes` | El del mes y en qué se diferencia de «ingresos del mes» | ✅ leída: US$100.747,38 = US$46.210,76 de servicio + US$54.536,62 de comisiones. El Punto de equilibrio dice US$32.023,61 (las cuotas, sin las comisiones), y la respuesta dice de dónde sale cada uno |
| 50 | María José | ¿Cuánto pesa kölbi en nuestros ingresos? | `finanzas_cuenta` | Su ingreso; la parte del total no, porque pide la Caja | ✅ leída: US$185.308,96, y «su parte del total pide el permiso de la Caja» |

## Las ventas sin tipo y la meta de los casos de uso (16 dic)

| # | Quién | Pregunta | Herramienta | Qué tiene que traer | Resultado |
|---|---|---|---|---|---|
| 51 | Elías | ¿Qué ventas no dicen si el cliente era nuevo? | `finanzas_crecimiento` (ventas_sin_tipo) | Cuántas, cuáles (de la más grande a la más chica), qué cuenta Nexus mientras tanto y por qué, el dueño, el enlace al trato y cómo se corrige | ⚠ con aviso: 117 de 117 ventas ganadas de 2026 (94 con monto). La primera, «KOLBI ICE \| SALES HUB», US$108.000: Nexus la cuenta como cliente nuevo porque es la primera venta de kölbi. Por dueño: Andrés Pinzón 54 y Brandon Centeno 6, que ya no están en el equipo; Marco Salas 49, y cinco más. De a 40, con «saltar» para las siguientes |
| 52 | Elías | ¿Cuánto vendimos a clientes nuevos este año? | `finanzas_crecimiento` | Lo vendido (no lo facturado), partido, con cuántas no dicen el tipo | ✅ leída: dice que es lo VENDIDO por la fecha de cierre y que 94 de 94 ventas con monto no tienen el tipo (antes decía 90 de 94: contaba aparte las 4 sin empresa) |
| 53 | Elías | ¿Cuántos casos de uso activos facturamos y a qué precio promedio? | `finanzas_crecimiento` | Que no se mide, por qué, lo más cercano y qué hace falta para medirlo | ✅ leída: no se mide (ninguna cuota dice de qué caso de uso es y Nexus tiene 0 casos de uso cargados). Lo más cercano: 7 cuentas recurrentes, US$3.114 en cuotas de diciembre, US$444,86 en promedio por cuenta. Medirlo pide una decisión de dirección |

## Cuando los números no cuadran (16 dic)

| # | Quién | Pregunta | Herramienta | Qué tiene que traer | Resultado |
|---|---|---|---|---|---|
| 54 | Alex | ¿Cuánto nos debe kölbi? | `finanzas_cuenta` | Lo que dice cada lado, la diferencia, qué facturas la explican, qué revisar y quién | ⚠ con aviso: «No cuadra. Según las cuotas de Cobranza no debe nada; según Odoo y Mercury, debe US$137.453,41»: tres facturas sin pagar que ninguna cuota explica (FAC/2026/0415, ₡34,6 millones; FAC/2026/0398, ₡20,8 millones; FAC/2026/0210, US$13.475), con los tres caminos para corregirlas y María José como responsable. Ya no lista la FAC/2026/0232 («US$11.541.250») ni la FAC/2026/0229: están anuladas en Odoo |
| 55 | María José | ¿Qué facturas no tienen cuota y qué hago con ellas? | `finanzas_revision` (facturas_sin_cuota) | Las de Odoo y las de Mercury, de la que más mueve a la que menos, con su cuenta de Nexus, los pasos y quién | ⚠ con aviso: 21 de Odoo (US$25.168,34 y ₡67.071.341,98) y 15 de Mercury (US$18.664,66 por cobrar). Cada fila de Odoo dice su cuenta («kölbi» para McCann y Publimark) |
| 56 | Alex | ¿Qué no cuadra en Finanzas? | `finanzas_revision` | Cada línea con qué hacer y quién la resuelve | ✅ leída: las facturas sin cuota van primero; cada línea de Conciliación trae su «qué hacer», sus pasos y su responsable (María José para lo de Cobranza; dirección para lo que es una decisión) |
| 57 | Marco | ¿Cuánto vendimos cada mes contra lo facturado? | `finanzas_crecimiento` (ventas_por_mes) | Cada número dice si es vendido o facturado, y qué significa cada palabra | ✅ leída: además de la nota, la respuesta trae `queSignificaCadaPalabra` con vendido («lo ganado en HubSpot… NO es lo facturado»), facturado y cobrado. Toda lectura de Finanzas lo trae, solo con las palabras que usa |
| 58 | Alex | ¿Cuánto nos deben en total? | `finanzas_cobros` (quien_debe) | Lo de las cuotas y, aparte, lo que deben las facturas que ninguna cuota explica (la regla de Conciliación), por cliente, con qué revisar y quién | ✅ leída: las cuotas dicen US$57.393,16 vencido y US$20.653,34 por vencer (y ₡3,2 millones); aparte, 34 facturas sin cuota y sin pagar por US$201.513,96 (las que Conciliación tiene pendientes sin cobro o sin cuenta, desde 2025): kölbi US$137.453,41 (3), Insider Services Colombia US$12.776,99 y ADITEC US$9.405,31 (sin cuenta en Nexus), TEC · AE US$4.860… y, en una lista aparte, 4 por US$2.723,42 que ya están en una comisión de aliado o un ingreso variable. María José las revisa. Hasta el ciclo 11 contaba 40 por US$202.917,57 y hasta la segunda revisión, 38 por US$204.237,38, con reglas distintas de la de Conciliación |
| 59 | María José | ¿Cuánto hay por cobrar y cuánto está vencido? | `finanzas_cobros` (por_cobrar) | El mismo aviso junto al total de las cuotas | ✅ leída: US$78.046,50 y ₡3.217.601 de las cuotas, más el aviso de las facturas sin cuota (US$201.513,96 el 16 dic) |
| 60 | Marco | ¿Cuánto nos debe kölbi? (por cobros) | `finanzas_cobros` (quien_debe, cliente) | Aunque las cuotas digan cero, el aviso con lo que deben sus facturas | ✅ leída: las cuotas, nada; las facturas sin cuota, US$137.453,41 en 3, desde el 12 feb |
| 61 | Marco | ¿Cuánto pesó kölbi en 2025? | `finanzas_crecimiento` (concentracion, 2025) | Que el ingreso de Smarteam de 2025 no se mide, por qué y lo más cercano | ✅ leída: «la copia de 2025 está incompleta y daría un número más bajo que el real»; lo más cercano, lo facturado del Punto de equilibrio (cuotas, con licencias, sin comisiones). Antes daba un número más bajo, sin aviso |
| 62 | Alex | ¿Cómo cerró noviembre de 2025? | `finanzas_mes` (2025-11) | El Punto de equilibrio del mes, y que el ingreso de Smarteam no se mide para 2025 | ✅ leída |
| 63 | Marco | ¿Cuánto le vendimos a kölbi este año? | `finanzas_cuenta` | Lo vendido en HubSpot este año y el anterior, aparte de lo facturado y rotulado | ✅ leída: US$175.500 en 3 ventas de 2026 (la mayor, «KOLBI ICE \| SALES HUB», US$108.000), ninguna en 2025; las tres sin tipo en HubSpot. Antes la cuenta solo tenía lo facturado y la respuesta los confundía |
| 64 | María José | ¿Cuánto le vendimos a kölbi? | `finanzas_cuenta` | Que lo vendido trato por trato pide el permiso de ver Ventas, como el monto de un negocio | ✅ leída: «lo ve quien tiene el permiso de ver Ventas: esta persona no lo tiene»; lo facturado y lo que debe, como siempre |
| 65 | Alex | ¿Ganamos o perdimos plata en noviembre? | `finanzas_mes` | Los dos resultados, cada uno con lo que mide, y por qué el del Punto de equilibrio no cuenta las comisiones | ✅ leída: el Punto de equilibrio, −US$9.032,15 (lo facturado de las cuotas contra el gasto); contando las comisiones de aliados confirmadas, +US$45.504,47. No cuentan para el piso porque lo decidió dirección (Alex Arrieta, 16 oct). Antes solo salía el −US$9.032 |
| 66 | María José | ¿Cuánto nos debe Transportes Juanva? | `finanzas_cuenta` | Lo mismo que Conciliación, y la otra causa de la diferencia dicha | ✅ leída: «Según las cuotas no debe nada; según Odoo y Mercury, debe US$1.500. De eso, US$500 son una factura que ninguna cuota explica (FAC/2025/0189, la misma que lista Conciliación); el resto, US$1.000, son facturas con su cuota que Nexus da por cobrada y Odoo no». Antes listaba tres facturas por US$1.500 como sin cuota |
| 67 | María José | ¿Cuánto nos debe TEC · AE? | `finanzas_cuenta` | Igual | ✅ leída: debe US$12.960 según las facturas: US$4.860 de una sin cuota (FAC/2026/0298) y US$8.100 de facturas con su cuota cobrada en Nexus. Antes decía US$9.720 sin cuota |
| 68 | Marco | ¿Cómo vamos con la meta de 2027? | `finanzas_crecimiento` (meta) | La meta, quién la definió, cuánto hay que crecer contra un año que sirva de base, cuánto por mes, qué falta con la recurrencia y el pipeline, y en qué se diferencia del ingreso | ✅ leída: US$2.300.000 en 2027 (la definió Elías el 18 oct, «entre facturación y comisiones»); US$191.666,67 al mes; «98 % más que los US$1.164.363,24 con que cerraría 2026 (2 veces)»; con la recurrencia de hoy entran US$188.853,20 y el pipeline ponderado suma US$55.550: faltan US$2.055.596,80. Avisa que la pantalla compara contra 2025 («1450 %») con una copia incompleta, y que con el ingreso de Smarteam la meta sería 3 veces. Avisa que kölbi (US$10.330 al mes), Teamnet (US$1.000) y Club de Amantes del Vino (US$627) aportan US$11.957 al mes al promedio de la recurrencia y ya no tienen cuota recurrente: si se fueron, la recurrencia sería US$3.781 al mes; si siguen, falta cargar sus cuotas. El aporte es el que contó el promedio, sin licencia y en dólares (la primera versión sumaba las cuotas enteras: US$26.950 y ₡34,6 millones de kölbi, el doble de toda la recurrencia). Antes el conector no sabía de la meta |
| 69 | Alex Vanegas, María José | ¿Cómo vamos con la meta? | `finanzas_crecimiento` (meta) | La negativa: la meta está en el Punto de equilibrio | ✅ «No tienes acceso…: pide el permiso de ver el punto de equilibrio (Caja y pagos)» |
| 70 | Marco | ¿Qué clientes nos dejan más margen? | `finanzas_crecimiento` (rentabilidad) | Las 10 que más y las 10 que menos dejan en el trimestre (lo cobrado menos lo que costaron sus horas), con la cuenta que trae la licencia marcada | ✅ kölbi encabeza (99 %), marcada: sus fotos de septiembre a noviembre traen la licencia. Las que menos: Cemaco · Costa Rica (−US$1.242) y Club de Amantes del Vino (−US$263), hasta la revisión: la lista dejaba fuera las cuentas con horas y sin ingreso. Ahora las que menos son SmartAgro (−US$2.070), Grupo Inve (−US$1.526), TEC · TAE (−US$1.297) y Cemaco · Costa Rica (−US$1.242), sin repetir ninguna de las que más dejan. Antes no había cómo preguntarlo |
| 71 | Alex Vanegas, María José | La misma | `finanzas_crecimiento` (rentabilidad) | La negativa: la rentabilidad es solo de dirección, como su pantalla | ✅ «No tienes acceso» |
