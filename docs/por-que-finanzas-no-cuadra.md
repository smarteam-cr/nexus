# Por qué Finanzas no cuadra

*Lectura del 12 de diciembre de 2026, hecha solo para mirar: no se cambió nada en Nexus, en producción, en Odoo, en
Mercury ni en HubSpot. Los números salen de consultas a la base de producción hechas ese día en modo solo lectura, del
código de `main` (commit 8c7d628b) y de su historia de git. Lo que no existe se dice así. No hay salarios por persona.*

**En pocas palabras.** Nexus copia sola lo que pasa en Odoo, Mercury y HubSpot, pero no arma sola lo que se espera
cobrar. Cada venta necesita que una persona cree su cuenta, su servicio y su plan de cuotas. Si nadie lo hace, las
facturas de esa venta no tienen dónde pegarse y terminan en las listas de pendientes. Esa carga la hicieron pocas
personas, a ratos y, en buena parte, Elías con scripts. Además, el número de un mes cerrado puede seguir cambiando:
cerrar no congela nada y varias reglas se aplican hacia atrás. Las tres conclusiones están al final.

Cómo leer las firmas: una escritura firmada «import:…» o «script» la hizo un script; esas firmas no dicen quién lo
corrió, pero en Nexus los scripts los corre Elías (con Claude). «Automático» es lo que hacen solas las copias de Odoo
o Mercury.

---

## 1. Qué pasa cuando se gana una venta en HubSpot

Paso a paso, lo que hace Nexus hoy:

1. **Todos los días, desde las 6 de la mañana**, una tarea programada (`ventas-ganadas-daily`) copia los negocios
   ganados de HubSpot a una tabla de Nexus (`VentaGanada`). Hoy hay 389 copiados.
2. **Ahí termina lo automático.** La copia no crea nada en Cobranza: ni la cuenta del cliente, ni el servicio vendido,
   ni el plan de pago, ni las cuotas (`lib/ventas/sync-ganadas.ts` solo escribe en `VentaGanada`). La cuenta, el
   servicio y el plan se crean a mano en la pantalla de Cobranza o con un script.
3. **El paso automático que se pensó no existe.** El esquema tiene un origen de plan «AUTO_HANDOFF», para que el plan
   naciera solo desde la venta, y el propio esquema dice que «v1 no lo usa». En producción hay **0 planes** con ese
   origen. Tampoco hay ninguna cuota creada desde una factura de Odoo: el origen «ODOO» existe y tiene 0 cuotas.
4. **El aviso.** Desde el 13 de noviembre, en «Para ti» de María José aparece «Carga el cobro de N negocios ganados».
   Desde el 15 de noviembre ella es la responsable por defecto de todas las ventas sin cobro
   (`lib/cobranza/responsables.ts`). Si no lo hace, no pasa nada más: no hay correo, no sube a nadie, y las alertas de
   Cobranza no tienen un tipo «venta sin plan». La alerta «cuenta sin datos» solo mira clientes con proyecto.

**Cómo está hoy.** 46 ventas ganadas de 2026 no tienen su cobro completo en Cobranza, por **US$264.815**. Todas están a
nombre de María José y ninguna se reasignó.

- 15 no tienen nada en Cobranza.
- 27 tienen solo una parte: sus cuotas suman menos que la venta.
- 4 son de un cliente que no existe en Nexus.

| Mes en que se ganó (2026) | Ventas | US$ |
|---|---|---|
| Enero | 6 | 30.793 |
| Febrero | 5 | 13.370 |
| Marzo | 7 | 17.760 |
| Mayo | 7 | 21.186 |
| Junio | 4 | 12.983 |
| Julio | 5 | 12.874 |
| Agosto | 1 | 10.000 |
| Septiembre | 1 | 24.000 |
| Octubre | 5 | 29.880 |
| Noviembre | 5 | 91.969 |

Lo que más pesa es noviembre: cinco ventas por casi US$92.000 que no están en Cobranza o están a medias. Y hay ventas
de enero que, once meses después, todavía no tienen su cobro cargado completo.

## 2. ¿Nexus amarra sola una factura de Odoo o Mercury a su cuota?

**Sí, pero solo a una cuota que ya existe.** Cada hora Nexus copia las facturas de Odoo y de Mercury. Para cada factura
busca una cuota de Cobranza:

- primero, por el número de factura;
- si no lo encuentra, por el monto exacto, siempre que haya **una sola** cuota posible en 45 días para un lado o el otro.

Si la encuentra, le pone el número de factura. Si además la factura ya está pagada y conciliada, marca la cuota como
cobrada, firmada «sistema:odoo» o «sistema:mercury» (`lib/cobranza/libro/hechos.ts`).

**Lo que no hace nunca:** crear una cuota, cambiar un monto o elegir entre dos cuotas posibles. Si la factura no calza,
se queda en la lista de lo que no cuadra.

Desde octubre, lo automático puso 52 números de factura (más lo que ordenó la limpieza del 22 de octubre) y marcó 24
cuotas como cobradas. Las personas pusieron más números: Elías 104, María José 36, Dinia 34 y Alex 4.

**Por qué tantas facturas quedan fuera.** La factura solo se pega si la cuota existe, y para la mayoría de los
servicios la cuota no existe:

- **60 de los 97 servicios no tienen un plan activo.** Sus cuotas son las que se importaron una sola vez: de la hoja de
  Alex (24 de julio) o de facturas ya emitidas («Facturación importada del libro de Alex», 14 de septiembre;
  «Facturación importada de Odoo», 13 al 16 de octubre). Sin plan, Nexus no crea las cuotas de los meses que siguen.
  Cuando Odoo emite la factura de diciembre de un soporte mensual, no hay una cuota de diciembre donde pegarla.
- **Solo hay 1 plan de suscripción en toda la base**, el «Acuerdo macro» de RC Inmobiliaria. Es el único tipo de plan
  cuyas cuotas Nexus puede alargar sola, y lo hace solo en el corte quincenal (`COBRANZA_CRON_ENABLED`), que el roadmap
  todavía pide prender; no pude ver si está prendido en producción. Todo lo que se cobra mes a mes sin fecha de término
  (soportes, webs, conectores) está cargado como un plan con un número fijo de cuotas, o sin plan. Cuando esas cuotas
  se acaban, el cliente sigue pagando y Nexus deja de esperarlo.
- **Hay planes rehechos muchas veces.** Real Shipping tiene 11 planes (10 desactivados), el RevOps de FACO tiene 8 (7
  desactivados) y Seléctrica tiene 4. El RevOps de FACO de US$24.000 está cargado 3 veces, y dos de esas cargas tienen
  0 cuotas. Cada vez que se rehace un plan, sus cuotas cambian de fecha o de monto, y una factura que ya calzaba puede
  dejar de calzar. Pasó esta semana: al moverse la cuota de octubre de Multiquímica, su factura INV-99 quedó sin cuota.

**Las 34 facturas del grupo B** (conciliación del 11 de diciembre, `docs/conciliacion-2026-12-11.md`; unos US$117.000
según el simulacro de ese día), por motivo:

**a) El cliente solo tiene «facturación importada», que no genera cuotas nuevas (3).** kölbi FAC/2026/0375 (₡11,5
millones, McCann) y 0398 (₡20,8 millones, Publimark); JUDESUR 0382 (₡6,2 millones).

**b) Servicio mensual cuyas cuotas se acabaron, mientras Odoo o Mercury siguen facturando (11).**
- ACCCSA 0281: soporte de US$500 cargado como proyecto de 2 cuotas; la última fue en marzo.
- Electrocaribe 0333, 0387 y 0394: web de US$45 al mes, sin plan; sus 7 cuotas llegan hasta julio.
- FACO · Honda 0340: soporte de US$500 con un plan de 6 meses que terminó en agosto.
- Real Shipping INV-16 (US$1.000): cuotas hasta julio.
- RC Inmobiliaria 0384, 0390 y 0413 (US$580): «Facturación importada de Odoo» hasta septiembre.
- Seléctrica 0388: plan de 8 cuotas que terminó en agosto.
- Discover PR INV-79: plan de 3 cuotas que terminó en octubre.

**c) Hay servicio, pero ninguna cuota calza: trabajo extra o un reparto distinto del plan (12).**
- TEC · AE 0200 y 0298: el servicio es de US$8.100 en 4 cuotas hasta mayo; las facturas son de 1.620 y 4.860.
- MTS 0217 y 0280: sesiones de ATOM de US$440; el servicio es de 840 en 2 cuotas hasta abril.
- CAV INV-17 (US$8.028) e INV-80 (1.880); Noelito INV-25 (1.000); Apptividad INV-32 (1.350); Amvac 0397 (605,84).
- ALFA INV-12, que además tiene un servicio de prueba («sasdasd») con plan y sin cuotas.
- RC 0386: US$2.812,50 contra un plan de suscripción de 2.800.
- Servica 0231: la factura dice ₡90 y eran dólares (error de moneda).

**d) Posiblemente de más o anuladas (8).** kölbi 0210 (su nota de crédito 0246 parece anularla), IIA 0212 y 0380,
Multiquímica INV-56 e INV-74, Discover INV-63 y Visual Branding INV-73 e INV-83.

**Hoy (12 de diciembre)** quedan **66 facturas sin cuota**, de 160 facturas de Odoo y 94 de Mercury que entran en la
comparación. El 11 de diciembre eran 68. Salieron Multiquímica INV-56 e INV-74 y Carrillo (cargados ayer), y entró la
INV-99 de Multiquímica. Por grupo de la conciliación: A 5, A con duda 7, B 27 más 6 «de más», C 17 y D 4.

## 3. Cuánto llegó solo por las conexiones y cuánto se cargó a mano

**Lo que llega solo son copias** fieles de lo que dicen los otros sistemas: 444 facturas de Odoo, 108 de Mercury, 779
movimientos de Mercury, 207 movimientos del banco de Odoo, 108 movimientos entre sociedades, 90 saldos de Mercury, 389
ventas ganadas de HubSpot y 1.439 días de tipo de cambio. Ninguna de estas copias crea nada en Cobranza, que es lo que
se espera cobrar y cuándo.

**Lo que forma Cobranza se cargó entero a mano o por script.** Ninguna cuenta nació de una conexión.

| Qué | Cuántos | De dónde salió |
|---|---|---|
| Cuentas de cliente | 71 | 44 de la hoja de Alex (julio, por script). Las otras 27 (6 marcadas «manual» y 21 sin fuente) las crearon, entre otros, Dinia (6, septiembre y octubre), María José (1, el 23 de noviembre) y Elías por script (kölbi, Patagonia, Ministerio, Intercert y RC en octubre; Carrillo el 12 de diciembre) |
| Servicios | 97 | Por mes: julio 54, agosto 1, septiembre 23, octubre 11, noviembre 5 y diciembre 3 |
| Cuotas | 332 | La tabla de abajo |

| Cómo nació la cuota | Cuotas | Monto |
|---|---|---|
| Importada una sola vez (la hoja de Alex o facturas ya emitidas) | 232 (70 %) | US$458.911 y ₡70,9 millones |
| Generada por un plan que creó una persona | 78 | US$111.006 y ₡15,2 millones |
| Puesta al día de un plan («catch-up») | 22 | US$39.385 y ₡1,0 millones |
| Creada a mano, una por una | 0 | — |
| Creada desde una factura de Odoo | 0 | — |

De las 232 importadas, 197 entraron en julio, 7 en septiembre, 27 en octubre y 1 en diciembre.

**Quién dio cada cuota por cobrada** (202 cuotas cobradas):

| Quién | Cuotas | Monto |
|---|---|---|
| La importación inicial (script) | 76 | US$129.179 |
| Alex | 36 | US$83.855 y ₡0,7 millones |
| Elías | 30 | US$144.135 y ₡34,6 millones |
| Automático (Odoo 18 y Mercury 6) | 24 | US$42.561 y ₡34,6 millones |
| Dinia | 21 | US$17.843 y ₡2,3 millones |
| María José | 15 | US$16.520 y ₡2,3 millones |

Las 76 de la importación llegaron ya marcadas como cobradas desde la hoja. El 12 de septiembre se revisaron 83 cobros
pintados de verde por esa carga, y al menos 3 nunca se habían depositado (según el commit de ese día).

**Gastos, planilla y comisiones:**

- **Gastos del mes:** 286 del import de egresos de 2026 (agosto), 9 de Elías en agosto y 25 de Elías a mano el 16 de
  octubre (enero a marzo). Gastos puntuales: 20 del import de herramientas de Mercury (13 de octubre) y 10 del script de
  planilla (11 de diciembre).
- **Costos recurrentes:** Elías 37 movimientos (12 de julio), import 35 (agosto), Alex unos 37 (agosto a octubre),
  script de herramientas 46 (octubre), script de planilla 15 (diciembre) y María José 1.
- **Planilla:** 172 pagos importados (diciembre de 2025 a agosto de 2026, cargados en agosto). Alex confirmó 129 pagos:
  77 en octubre, 35 en noviembre y 17 en diciembre.
- **Gastos financieros:** Alex cargó 81 el 23 de octubre, en un solo día, y 3 en diciembre.
- **Comisiones de aliados:** 7 del import de comisiones de 2026 (US$194.753); 14 de Elías el 11 y 12 de diciembre (8 en
  dólares por US$11.109 y 6 en colones por ₡1,9 millones), y 1 estimada desde HubSpot (US$52.684).

**Por persona y por mes** (escrituras con firma; las copias automáticas no cuentan):

- **Elías, casi todo por script.** En julio, la hoja de Alex (44 cuentas, 54 servicios, 197 cuotas). En agosto, los
  imports de egresos, planilla y comisiones. El 14 de septiembre, la facturación del libro de Alex. Del 13 al 17 de
  octubre, la facturación de Odoo (27 cuotas), kölbi y otras cuentas, 25 gastos de enero a marzo y 46 costos de
  herramientas. El 11 y 12 de diciembre, las respuestas de Alex: planilla, 14 comisiones de aliados, Carrillo y lo
  demás. A mano: 104 números de factura y 30 cobros.
- **Alex:** de agosto a diciembre; el detalle está en la pregunta 4.
- **Dinia:** en septiembre, 105 notas en la bitácora, 36 facturados, 22 números de factura y 17 cobros. En octubre, 81
  notas hasta el 8. Después, nada.
- **María José:** 9 escrituras en octubre y 10 en noviembre. Del 1 al 9 de diciembre: 88 notas, 36 facturados, 34
  números de factura, 31 alertas vistas y 10 cobros.

## 4. Con qué frecuencia trabajan Alex y María José en Finanzas

**Uso.** Nexus mide qué secciones se abren desde el 16 de octubre; antes de esa fecha no hay medida.

| | Días con uso | Veces que abrió Finanzas | Ritmo | Último día |
|---|---|---|---|---|
| Alex | 35 | 146 | De 2 a 5 días por semana | 11 de diciembre |
| María José | 31 (desde el 21 de octubre) | 156 | De 2 a 5 días por semana | 10 de diciembre |

Para comparar: Elías abrió Finanzas 17 días, Marco Salas 12 y Alejandro Salas 1.

**Escrituras de Alex** (lo que cambió datos):

| Mes | Qué hizo |
|---|---|
| Agosto | 28 notas en la bitácora, 22 cobros, 11 costos, 8 alertas y 4 facturados |
| Septiembre | 32 notas, 11 cobros, 9 facturados, 4 costos, 3 alertas, 2 facturas liberadas y 1 diferencia |
| Octubre | 81 gastos financieros (en un día), 60 pagos de planilla, 43 notas, 25 diferencias, 15 revisiones, 12 costos, 9 cierres (en una noche), 3 números, 3 facturados, gastos listos y la decisión de aliados |
| Noviembre | 35 pagos de planilla (en un día, el 9), 27 alertas resueltas (el 24), 6 revisiones, la decisión de licencias (el 11) y el cierre de octubre (el 9) |
| Diciembre | 103 alertas resueltas (el 1 y el 8), 34 pagos de planilla, 15 revisiones, 4 saldos, 4 notas, 3 gastos financieros, 3 cobros, 1 comisión y el cierre de noviembre con gastos listos (el 8) |

**Última vez de cada uno:**

- **Alex:** el 11 de diciembre a las 18:54 marcó cuotas como cobradas. Su última sesión larga fue el 8 de diciembre en la
  tarde: confirmó la planilla, marcó los gastos listos y cerró noviembre en el mismo minuto, anotó 4 saldos y resolvió
  alertas.
- **María José:** el 9 de diciembre a las 15:27 marcó alertas como vistas. Del 1 al 9 de diciembre marcó facturas,
  puso números de factura, cobró cuotas y anotó en la bitácora.

**El patrón.** Alex abre Finanzas seguido, pero escribe en bloques de pocos días al mes: cerró nueve meses en una noche
(16 de octubre), cargó 81 gastos financieros en un día (23 de octubre), confirmó 35 pagos de planilla en un día (9 de
noviembre) y resolvió 103 alertas en dos días de diciembre. María José escribió poco en octubre y noviembre (unas diez
cosas por mes) y empezó a escribir en serio el 1 de diciembre. Dinia, la otra persona que cargaba Cobranza, dejó de
escribir el 8 de octubre. En Nexus no hay rastro de que alguien tomara lo suyo hasta diciembre.

## 5. Las listas de pendientes

En Finanzas hay cuatro listas: las **alertas de cobranza**, **Finanzas › Pendientes** (que junta varias cosas), las
**ventas sin cobro** (pregunta 1) y la **conciliación** con Odoo y Mercury (facturas sin cuota y diferencias).

**Solo las alertas tienen historia.** Las demás listas se calculan al abrir la pantalla y Nexus no guarda cuántas
filas tenían cada día. Para ellas solo hay puntos sueltos de informes anteriores.

**Alertas de cobranza.** Hoy hay 34 abiertas: 19 cobros vencidos (17 vistos y 2 sin ver), 10 cuentas sin datos (la más
vieja, del 24 de julio) y 5 promesas de pago incumplidas.

| Mes (2026) | Nacieron | Se resolvieron (quién) | Abiertas al final del mes |
|---|---|---|---|
| Julio | 41 | — | 41 |
| Agosto | 0 | 8 (Alex) | 33 |
| Septiembre | 58 | 48 (automático 43, Alex 3, Dinia 2) | 43 |
| Octubre | 52 | 29 (automático) | 66 |
| Noviembre | 60 | 43 (Alex 27, automático 14, María José 2) | 83 |
| Diciembre, al 12 | 65 | 114 (Alex 103, automático 9, María José 2) | 34 |

La lista creció cada mes hasta noviembre (de 41 a 83) y bajó en diciembre porque Alex resolvió 103 a mano. **Pero las
alertas que se resuelven a mano vuelven**, porque resolver una alerta no cobra la cuota: si sigue vencida, en la
siguiente revisión nace otra alerta igual.

- De lo que Alex resolvió el 24 de noviembre volvieron 8 de 9 cobros vencidos, 4 de 5 promesas y las 2 cuentas sin
  datos.
- De lo que resolvió el 1 de diciembre volvieron 16 de 20 cobros vencidos, 4 de otros 4, 5 de 6 promesas y las 5
  cuentas sin datos.
- Lo único que no volvió fueron las alertas de «facturación atrasada».
- De las alertas vivas hoy, 16 de los 19 cobros vencidos y las 5 promesas ya se habían «resuelto» antes.

**Finanzas › Pendientes, hoy:**

- cobrar 5 pagos (US$1.509);
- facturar 13 cuotas (US$20.600; 2 son de BLUESAT, que está en pausa);
- 9 promesas de pago vencidas (US$19.850: Construtecho, Iberorutas, AMC y otras);
- 2 conectores en mora (Noelito e Iberorutas);
- 3 comisiones de aliados por confirmar;
- emparejar 9 clientes (5 de Odoo y 4 de Mercury);
- **120 diferencias con Odoo y Mercury**;
- anotar los gastos de diciembre (hay 1 anotado);
- 1 factura de gasto (US$289,65).

**Conciliación.** 68 facturas sin cuota el 11 de diciembre y 66 hoy (pregunta 2). «Lo que no cuadra» tenía 156 filas
el 21 de octubre; hoy Pendientes muestra 120 diferencias. No es la misma medida, así que no se puede decir con
seguridad si bajó.

**Ventas sin cobro.** 46 por US$264.815 (pregunta 1). No hay forma de saber cuántas había cada mes.

## 6. Cómo funciona el cierre de mes

**Qué es cerrar.** Es que quien supervisa diga «estos números están bien». Nexus guarda quién cerró, cuándo, los
números de ese momento (gastos, facturado, cobrado, ingresos) y una huella de los gastos y las facturas del mes.
**No congela nada**: después del cierre se puede seguir agregando, corrigiendo o borrando todo. Si cambia un gasto, una
factura o una quincena de un mes cerrado, el punto de equilibrio lo marca como «cambió después del cierre». Un cobro no
cuenta como cambio. Se puede reabrir un mes con un motivo; nunca se ha hecho.

**Qué confirma Alex.** Para cerrar, Nexus exige cuatro cosas (`lib/finanzas/cierre.ts`):

1. la planilla del mes, con sus dos quincenas marcadas como pagadas;
2. los gastos: desde octubre, el aviso de quien registra («ya anoté todos»);
3. el tipo de cambio: el del Banco Central con todos los días del mes o, si faltan días, uno confirmado por una persona;
4. la revisión al día: nada del mes por revisar ni devuelto.

Muestra, pero **no exige**: la conciliación, los pagos que Odoo o Mercury ya dan por pagados, las cuotas por facturar y
las comisiones vencidas. El propio código explica por qué: «hoy son más de cien filas y el mes no se cerraría nunca».
Los pasos del calendario de Finanzas (la reunión de gerencia, el IVA, los balances) se marcan a mano y tampoco frenan.
En resumen, Alex confirma que el **gasto** está completo; el **ingreso** (lo facturado y cobrado) se cierra sin que
nadie confirme que esté completo.

**Cuándo se cerró cada mes.** Alex cerró de enero a septiembre en una sola sentada, el 16 de octubre entre las 19:00 y
las 22:00. Octubre lo cerró el 9 de noviembre y noviembre el 8 de diciembre, con los gastos listos y el cierre en el
mismo minuto y 5 pasos del calendario marcados. Nunca se reabrió ninguno.

**Por qué cambiaron los meses cerrados.** Por dos razones.

**Primera: se cargaron datos con fecha de meses ya cerrados.** La huella de facturas de hoy, comparada con la del
cierre:

| Mes | Diferencia hoy contra el cierre | Qué entró después |
|---|---|---|
| Enero | +US$1.275,50 | Una comisión de aliado que cargó Elías el 12 de diciembre |
| Febrero | +US$0,50 | — |
| Marzo | +US$2.220,50 | Comisión de aliado (12 de diciembre); además Construtecho, US$4.560 facturados por María José el 8 de diciembre |
| Abril | +US$0,50 | — |
| Mayo | 0 | — |
| Junio | +US$6.793,91 | Comisiones de aliados (US$5.794, 12 de diciembre) y FACO · Honda (2 × US$500, automático, 22 de octubre) |
| Julio | +US$3.913,23 | Wherex (US$2.975, Elías, 17 de octubre) |
| Agosto | 0 | — |
| Septiembre | +₡28.500 y +US$2.450,33 | Comisión de aliado (₡28.500) y AMC (US$2.450, Elías, 17 de octubre) |
| Octubre | +₡1.604.442 y +US$3.261,67 | 4 comisiones de aliados (₡1,6 millones); APRECAP, CAV e IIA (US$1.065) y Multiquímica (US$1.627), facturados por María José el 1 y 2 de diciembre |
| Noviembre | +₡1.017.000 y +US$59.086,68 | La comisión de HubSpot (US$53.060), que cambió el 8 de diciembre, después del cierre; 2 comisiones de aliados; Plastimex (US$3.150, María José, 8 de diciembre) y Carrillo (₡915.000, Elías, 12 de diciembre) |

En facturas cambiaron 9 de los 11 meses (febrero y abril, por 50 centavos). El gasto que se muestra hoy también es
distinto del guardado en 10 de los 11, casi siempre por menos de US$200 (octubre, por US$1.913: de 37.803 a 39.716).
Ningún mes cerrado quedó igual.

**Segunda: hay reglas que mueven el número hacia atrás, aunque nadie cargue nada en ese mes.** El facturado que se guardó
al cerrar, contra el que Nexus muestra hoy para el mismo mes:

| Mes | Al cerrar (US$) | Hoy (US$) |
|---|---|---|
| Enero | 63.282 | 62.383 |
| Febrero | 30.372 | 29.473 |
| Marzo | 37.574 | 40.624 |
| Abril | 74.350 | 32.227 |
| Mayo | 29.275 | 18.025 |
| Junio | 18.409 | 18.409 |
| Julio | 48.715 | 40.440 |
| Agosto | 63.737 | 32.170 |
| Septiembre | 195.865 | 51.965 |
| Octubre | 86.962 | 82.939 |
| Noviembre | 25.202 | 32.024 |

Tres reglas lo mueven:

- **Lo cobrado cuenta en el mes del pago** y lo facturado sin cobrar, en el mes de la factura. Cuando se cobra en
  diciembre una factura de abril, sale de abril y entra en diciembre. Como un cobro no cuenta como cambio, el mes
  cerrado no avisa.
- **Las licencias cuentan solo como servicio.** Lo decidió Alex el 11 de noviembre, y se aplica a todos los meses,
  también a los que ya estaban cerrados. Septiembre bajó de US$195.865 a US$51.965. No lo medí cuota por cuota, pero
  el tamaño coincide con la parte de licencia de kölbi, unos US$200.000 en 2026 según el diagnóstico de Finanzas.
- **El tipo de cambio:** los colones se convierten con la tasa de cada mes.

## 7. Qué se construyó desde julio

Medido en la historia de git de las carpetas de Cobranza y Finanzas (código, pantallas, scripts y SQL).

**El tamaño.** Desde el 10 de julio: **272 commits**, unas 152.000 líneas escritas y 17.000 borradas. Hoy Cobranza y
Finanzas suman 33 páginas (5 de ellas solo redirigen a otra), 121 rutas de API, unos 40 scripts (27 de una sola
corrida) y 39 archivos SQL. Las pruebas suman unas 31.000 líneas.

| Mes | Commits | Lo principal |
|---|---|---|
| Julio | 26 | Nace Cobranza (10 de julio): cola de cobros, proyección, borrador de cobro con IA, promesas de pago. El 16, Costos y caja pasan a una sección nueva, Finanzas. El 23 se carga la hoja de Alex |
| Agosto | 47 | El libro de planilla, las tarjetas, el aguinaldo y las comisiones (15 commits el 16 de agosto). El primer punto de equilibrio (18 de agosto). La copia de las ventas ganadas de HubSpot (19 de agosto) |
| Septiembre | 108 | La copia de Odoo (2 de septiembre). «Nada sale de cobrado sin firma» (12). El libro de Alex comparado fila por fila (13). Carga de una empresa desde lo que Odoo le facturó, como kölbi (30) |
| Octubre | 71 | La copia de Mercury (2). El rediseño por persona: Pendientes, Conciliación, Supervisión, Cierre (4 y 5). «Odoo y Mercury mandan» (16). Lo pagado se cobra solo (18). «Lo que no cuadra» se ordena solo (21 y 22). El modelo de comisiones con Marco (21) |
| Noviembre | 13 | Commits grandes: el 13 de noviembre entraron 28 pedidos en un día (estado de cuenta, metas y bonos, gastos fijos y variables, sociedades, la caja, un responsable por cobro) |
| Diciembre, al 12 | 7 | Siete cambios de la revisión con Marco y Alex (11). Tres simulacros sin aplicar (11). El diagnóstico 2027 (12) |

**Lo que se rehízo más de una vez:**

- **«Lo que no cuadra»**, unas 8 veces. Su archivo principal tiene 32 commits en 15 días distintos: tres pestañas,
  marca por grupo, marca fila por fila, versión para Mercury, todo dentro de Conciliación, orden automático, por
  documento en vez de por fila, y con las líneas del banco.
- **El punto de equilibrio**, unas 7 veces. El 5 de octubre se rehízo entero (el viejo tenía 19 commits y se borró con
  6 componentes); después vinieron las licencias fuera, las facturas del año, la meta, el panorama y, el 11 de
  diciembre, 12 meses seguidos sin corte de año.
- **La carga del histórico y la hoja de Alex**, unas 6 veces, entre el 23 de julio y el 11 de diciembre. El 13 de
  septiembre se construyeron «Plan de cobranza» y «Excel vs Odoo» y se borraron el mismo día («no era lo pedido»;
  1.441 líneas). El 16 de octubre Alex dijo que no iba a seguir llenando hojas de Google.
- **El menú de Finanzas**, 6 veces. El menú por persona del 4 de octubre se deshizo el 8 para los Super Admin, y el
  18 de octubre pasó de 20 a 14 entradas.
- **De dónde sale el gasto**, 5 veces: costos a mano (julio), la hoja de egresos de Alex (agosto), Nexus desde octubre
  (4 de octubre), la tarjeta de Mercury para herramientas (12 de octubre) y reglas de gasto fijo y variable (13 de
  noviembre).
- **Qué es «vencido»**, 5 veces. El 24 de julio había dos pantallas con dos totales vencidos distintos: US$80.959 y
  US$60.997.
- **Lo pagado**, 5 veces en una semana (16 al 22 de octubre): en lote con firma de una persona, lista con firma, solo
  cada mañana, cada hora, y el cambio por un error al tratar Mercury como si fuera el banco.
- **Las comisiones de vendedores** (unas 5), **las de aliados** (4), **el cierre** (4) y **el tipo de cambio** (4).

**Lo que quedó a medias:**

- **El corte quincenal automático está apagado** (`COBRANZA_CRON_ENABLED`). El roadmap dice que sin él los Reportes y
  algunas alertas son «una foto del 24 jul». No pude ver la configuración de producción.
- **Pagar comisiones desde Nexus.** El modelo se cerró el 21 de octubre, pero la página solo explica y simula.
- **Tablas creadas que nadie llena.** En producción hoy tienen 0 filas: los pagos de aguinaldo, la atribución de
  ventas, los cortes de tarjeta, el vínculo cuota–factura de Odoo y los pagos comprometidos de la caja.
- **Conexiones declaradas que no existen:** HubSpot y Odoo como fuente de cuentas, y Gmail y las reuniones como canal
  de cobro. Si alguien las llama, responden que no están hechas.
- **Las mejoras de integración** de Odoo, Mercury y Stripe (día del pago, «en proceso de pago», cuenta de destino): no
  se construyeron, salvo tres.
- **Lo del 11 de diciembre:** los dos SQL (papelera y cuotas contra entrega) se aplicaron en producción ese mismo día,
  y de los cuatro scripts se aplicaron las respuestas de Alex, la planilla desde diciembre y el paso a recurrencia de
  kölbi y FACO · Honda (11 y 12 de diciembre). Sigue en simulacro la conciliación del grupo B.
- **Lo del 13 de noviembre** (sociedades, caja, responsables, paso a producción) no se probó con una sesión real,
  según DECISIONS.
- **Los huecos del diagnóstico de hoy:** 2027 sin tasa, 183 cuotas sin sociedad, las licencias de kölbi sin costo ni
  línea propia, 2025 fuera de Nexus y la meta de US$12.000 recurrentes sin definición.

**Lo que casi no se usa:**

- En los datos: 0 cuotas creadas a mano una por una, 0 cuotas creadas desde Odoo, 0 planes automáticos desde la venta,
  1 sola suscripción y las 5 tablas vacías de arriba.
- En el código, casi sin cambios desde que se crearon: Caja neta (2 commits, el último el 5 de octubre; convive con la
  Caja nueva), Supervisión (3 commits, 4 y 5 de octubre), Reportes de cobranza (2), Historial de comisiones (1),
  Importar (sin cambios desde el 1 de octubre) y los dos agentes de IA de julio (borrador de cobro y reporte de
  finanzas, sin cambios desde el 1 de octubre). Sociedades, Metas, Caja y Paso a producción son del 13 de noviembre y
  tienen 1 o 2 commits; Paso a producción no está en el menú.
- Nexus solo mide el uso de Finanzas entera, no de cada página: no se puede decir cuánta gente abre cada pantalla.

## 8. Reglas de dinero: cuáles se decidieron y cuáles no

**a) Decididas por escrito, con nombre y fecha:**

| Regla | Quién | Cuándo |
|---|---|---|
| 5 días de gracia para facturar | Alex | Julio |
| Todo se mide en dólares | Elías | 23 de julio y 15 de agosto |
| La comisión de un vendedor se paga el siguiente día 30 | Alex y Elías | 16 de agosto |
| La cadencia de cobro de cada aliado | Elías | 16 de agosto |
| El método del punto de equilibrio | Elías | 17 de agosto y 5 de octubre |
| Shared Selling cuenta como venta propia | Elías | 19 de agosto |
| Lo facturado es lo que tiene factura | Alex | 12 de septiembre |
| La promesa de pago solo marca; no cambia la fecha de la cuota | Alex | 12 de septiembre |
| La tasa del Banco Central | Elías y Alex | 5 y 16 de octubre |
| Los aliados no cubren el piso | Alex | 16 de octubre |
| Aguinaldo dividido entre 12 | Alex | 16 de octubre |
| Stripe cobra 2,9 % más US$0,30 | Alex | 16 de octubre (solo en un comentario del código) |
| Lo pagado se da por cobrado solo | Alex lo pidió, Elías lo decidió | 16 y 18 de octubre |
| El punto de equilibrio cuenta solo las facturas del año | Elías | 18 de octubre |
| Comisión de aliado en cero | Alex y María José | 21 de octubre |
| Modelo de comisiones nuevo (por ahora solo se simula) | Elías y Marco | 21 de octubre |
| Las licencias cuentan solo como servicio | Alex | 11 de noviembre |
| Quien salió no suma al aguinaldo | Alex | 12 de noviembre |
| Qué es gasto fijo y qué es variable | Elías | 13 de noviembre |
| Smart Agro es inversión | Marco y Alex | 11 de diciembre |
| Cobro contra entrega | Revisión con Marco y Alex | 11 de diciembre |
| El grupo C de la conciliación son aliados | Alex | 11 de diciembre |

Una se contradice: **«los aliados cubren el piso»**. En la base, Alex decidió que **no** (16 de octubre, sin nota). El
código trae «sí» por defecto (`PARTNERSHIP_CUBRE_EL_PISO = true`) y `docs/DECISIONS.md` dice que lo decidieron Marco y
Claudia. Hoy manda lo de Alex, pero el papel dice otra cosa. Las dos decisiones guardadas en la base (aliados y
licencias) no tienen nota que explique el porqué.

**b) Escritas en los documentos, sin una persona del negocio que las haya decidido:**

- qué es un cobro «vencido» (dice «decisión de Finanzas», 24 de julio, sin nombre);
- el crédito por defecto de 15 días;
- los montos sin IVA (vienen así del importador);
- usar el monto de la factura cuando no coincide con la cuota;
- en qué mes cuenta lo facturado;
- que colones y dólares nunca se suman;
- los detalles de la tasa: un mes futuro usa la última tasa conocida, pero el código solo busca tasas desde el 25 de
  diciembre del año anterior (`lib/finanzas/tipo-cambio-server.ts`), así que hoy 2027 sale sin tasa;
- qué es «recurrente» (dice «por confirmar con Marco»);
- que una licencia dura 12 meses;
- los ingresos variables;
- el estimado de HubSpot como 20 % del ingreso recurrente;
- que una venta sin cobro se mide por monto;
- qué venta «no genera cobro»;
- qué cuenta como vendido;
- el margen del 10 al 15 %;
- que el pago del aguinaldo no suma al gasto del mes;
- las ventanas de tiempo de «Lo pagado», Mercury, «Lo que no cuadra» y la conciliación;
- cómo se comparan los gastos contra Mercury;
- el orden en que se paga cuando no alcanza la caja;
- a qué sociedad va cada cobro según la vía de pago;
- por qué vía cobra una cuenta nueva;
- los traslados entre sociedades;
- conector en mora a los 30 días;
- cuenta en riesgo a los 15 días o más de atraso.

**c) Solo en el código, sin documento:**

- la ventana de 45 días para pegar una factura a su cuota;
- las ventanas de «Lo que no cuadra» (180, 45, 15 y 120 días);
- la comisión bancaria de Mercury (3 %, entre US$20 y US$60, en 150 días);
- que lo recurrente sin fecha de término se proyecta hasta el borde del gráfico;
- que las ventas más grandes se cubren primero;
- que una cuenta nueva nace en colones y en Odoo;
- el «rescate» a partir de 60 días;
- los ₡505 de SICOP.

**Las que más mueven los números:**

- si los aliados cubren el piso (unos US$188.000);
- cómo se cuentan las licencias (unos US$200.000);
- que una venta sin cobro se mida por monto (US$265.000 en la lista de hoy);
- la tasa de 2027: sin ella, el piso de 2027 sale en US$21.632 en vez de US$33.773;
- qué es recurrente;
- qué es vencido;
- en qué mes cuenta lo facturado;
- el IVA.

## 9. El historial de 2025 de Odoo

**Se hizo a medias.** La copia de Odoo empezó el 2 de septiembre de 2026 y nunca filtró por año: trajo todo lo que Odoo
tiene. Lo que Odoo tiene es esto:

- de junio de 2021 a junio de 2022;
- de septiembre a diciembre de 2024;
- de abril a diciembre de 2025: 71 facturas y 7 notas de crédito.

**Lo que faltó no está en Odoo:** 2023 entero, enero a agosto de 2024 y enero a marzo de 2025. Se midió contra Odoo en
vivo el 30 de septiembre (`docs/odoo-decisiones.md`). Mercury solo tiene facturas desde el 3 de noviembre de 2025 (108).

2025 en Odoo, por mes, neto:

| Mes de 2025 | US$ | Colones |
|---|---|---|
| Abril | 1.834 | ₡1,23 millones |
| Mayo | 1.468 | ₡0,34 millones |
| Junio | 8.501 | ₡0,1 millones |
| Julio | 4.253 | — |
| Agosto | 5.382 | — |
| Septiembre | 24.383 | — |
| Octubre | 3.720 | ₡4,2 millones |
| Noviembre | 53.459 | ₡0,9 millones |
| Diciembre | 32.495 | — |

Con eso se hizo, el 30 de septiembre, la pantalla «Facturación por cliente», que muestra la copia de Odoo por cliente.
**No se cargó nada de 2025 en Cobranza ni en el punto de equilibrio:** hoy hay 0 cuotas de 2025. Comparar lo cobrado en
2025 contra lo vendido sigue en «Más adelante» del roadmap. El diagnóstico de Finanzas suma unos US$148.000 facturados
en Odoo y Mercury en 2025 contra US$423.000 vendidos, y esa brecha no se puede explicar desde Nexus porque falta el
primer trimestre.

## 10. Qué deja de funcionar si una sola persona deja de cargar datos

**Lo que sigue andando solo:** las copias de Odoo y Mercury cada hora, la de HubSpot una vez al día y el tipo de cambio.
También sigue el amarre de facturas a cuotas que **ya existen** y el cobro automático de lo pagado y conciliado.

**Lo que se para, según quién falte:**

- **Si María José no carga:** las ventas nuevas no entran a Cobranza. Sus facturas no tienen dónde pegarse y caen en
  «sin cuota», la proyección de cobro no las cuenta y la lista de ventas sin cobro crece. El único aviso es el de su
  propio «Para ti»; no le llega a nadie más. También dependen de ella marcar facturado y el número de factura cuando no
  hay cuota, decir qué venta «no genera cobro» y emparejar clientes de Odoo y Mercury.
- **Si Alex no carga:** ningún mes se cierra, porque la planilla pagada, los gastos listos y la revisión son suyos.
  Tampoco se cargan los gastos financieros ni se confirma la tasa cuando al Banco Central le faltan días.
- **Si Elías no corre scripts:** las cargas grandes de este año fueron suyas: la hoja de julio, la facturación de
  septiembre y octubre, las comisiones de aliados y las respuestas de Alex del 11 y 12 de diciembre. Nada de eso tiene
  un responsable distinto de él.

**Ya pasó.** Dinia dejó de escribir el 8 de octubre y María José empezó en serio el 1 de diciembre. Las ventas de
octubre y noviembre, ganadas en ese hueco (10 ventas, US$121.849), son hoy casi la mitad de lo que falta cargar.

---

## Las tres conclusiones

**1. Cobranza no se llena sola, y lo automático solo puede pegar facturas a cuotas que alguien ya creó.** El 70 % de
las cuotas es una importación de una sola vez, 60 de los 97 servicios no tienen plan activo y hay una sola suscripción
en toda la base. Cada mes Odoo y Mercury facturan cosas que no tienen cuota, y la lista de lo que no cuadra se vuelve a
llenar: ordenarla a mano es correr en una banda sin fin. Desde julio se hicieron 272 commits en Finanzas y Cobranza, y lo
que más se rehízo fue la pantalla para ver las diferencias («Lo que no cuadra», 32 commits en 15 días), no la pieza que
evita que nazcan. Esa pieza, la que iba a crear el plan desde la venta («AUTO_HANDOFF»), no existe, y hoy hay 46
ventas por US$264.815 esperando a que una persona las cargue.

**2. La carga depende de pocas personas, a ratos, sin un dueño que cierre el circuito.** Lo grande lo cargó Elías por
script, en julio, septiembre, octubre y diciembre. Dinia dejó de escribir el 8 de octubre y nadie tomó lo suyo hasta
que María José empezó el 1 de diciembre. Alex trabaja en bloques de pocos días. Los avisos llegan a un solo lugar («Para
ti» de María José) y no suben a nadie. Resolver alertas sin cobrar la cuota no sirve: de los 19 cobros vencidos con
alerta hoy, 16 ya se habían «resuelto» antes.

**3. El número de un mes no queda quieto, y varias reglas que lo mueven no las decidió nadie del negocio.** Cerrar no
congela nada, y el ingreso se cierra sin que nadie confirme que esté completo. Después del cierre se cargaron datos con
fecha de meses cerrados (por ejemplo, las comisiones de aliados del 12 de diciembre, en seis meses distintos), y hay
reglas que mueven todo hacia atrás: lo cobrado cuenta en el mes del pago y las licencias salieron el 11 de noviembre.
Septiembre se cerró con US$195.865 facturados y hoy muestra US$51.965, y ningún mes cerrado quedó igual. Y reglas que
mueven cientos de miles de dólares (qué es una venta sin cobro, qué es recurrente, en qué mes cuenta lo facturado, qué
es vencido) están escritas sin que nadie del negocio las haya firmado. Además, no hay 2025 en Cobranza para comparar.
