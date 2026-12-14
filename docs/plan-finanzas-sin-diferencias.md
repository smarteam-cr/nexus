# Plan: que Finanzas deje de tener diferencias

*Plan escrito el 13 de diciembre de 2026 solo leyendo: no se cambió nada en Nexus, en producción, en Odoo, en Mercury
ni en HubSpot. Los números salen de consultas a la base de producción hechas ese día en modo solo lectura y del código
de `main` (commit b717e297). Sigue al informe [Por qué Finanzas no cuadra](por-que-finanzas-no-cuadra.md). Montos en
dólares, redondeados. No hay salarios por persona. Ampliado el mismo día con tres reglas de lo cobrado (punto 3), la
caja (punto 4) y las salidas de la propuesta de cobro (fase 2).*

*Lo que cambió el mismo 13 de diciembre, aparte de este plan:*

- *La sociedad «Flywheel» se llama «Flywheel Centroamérica», y el nombre se queda. Que la cuenta de cobro de ACCCSA
  cobrara por ella se deshizo el mismo día: vuelve a cobrar por CR Smarteam. No mueve ningún total de este plan.*
- *FACO no se fusionó: «ventas sin cobro» pasa a medir una empresa con sus unidades entera (rama
  `claude/respuestas-alex`, commit 521080f9, sin desplegar). Medido en producción en solo lectura: la lista baja de 46
  ventas por US$264.815 a 44 por US$229.515. Salen el RevOps de FACO (US$24.000) y la re-implementación de TEC · AE
  (US$8.100); «FACO - Integración Intelisis» baja de US$4.200 a US$1.000 sin cobro.*
- *ACCCSA sigue la regla de este plan: la empresa sale de la factura (Odoo es CR Smarteam y Mercury es la LLC). Si Alex
  responde que Flywheel factura por su cuenta (pregunta 17), esa fuente de facturas se agrega después.*

**En pocas palabras.** Hoy lo facturado y lo cobrado de cada mes salen de las cuotas que alguien cargó en Cobranza, no
de las facturas que se emitieron: una factura sin cuota no cuenta y una cuota sin factura sí cuenta. La fase 1 lo da
vuelta. Lo facturado sale de las facturas de Odoo y Mercury, lo cobrado sale de sus pagos y las cuotas quedan solo
para lo que se espera facturar.

Con las facturas, el servicio facturado de 2026 da **US$516.055**, contra los **US$471.633** de hoy. La diferencia
del año sale de dos cosas:

- **suman** las facturas de clientes que no tienen cuota, menos sus notas de crédito: unos US$116.000;
- **restan** las cuotas que hoy cuentan como facturadas y no tienen una factura en las copias: unos US$76.000.

Mes a mes las diferencias son más grandes, porque hoy un cobro cuenta en el mes en que se cobró y, con facturas,
cuenta en el mes de la factura.

La caja también cambia. Hoy «lo que quedó en caja» (**US$319.334**) es una resta de registros de Nexus, sin saldo de
arranque y sin ningún banco. Los bancos tenían unos **US$147.082** el 8 de diciembre. Con el cambio, la caja es el saldo
real de cada cuenta. El punto 4 explica la diferencia por partes: con lo que Nexus ve hoy quedan entre US$236.000 y
US$281.000 sin explicar, casi todo en el Banco de Costa Rica, que no está en Odoo.

**El principio de todo el programa** (de Elías): Nexus propone y una persona confirma con un clic. Nada se carga con
un script que corre él. En la fase 1 eso quiere decir tres cosas:

- lo que viene de Odoo y Mercury entra solo, porque es copia y no juicio;
- lo que Nexus no puede decidir con certeza aparece en una lista, con su propuesta y un botón;
- el cambio de fuente lo enciende Alex Arrieta (Finanzas) con un clic en la página, no un deploy.

---

## Fase 1 — Que el facturado y el cobrado de 2026 sean verdad

### 1. Los cambios, con un ejemplo real cada uno

| Cambio | Hoy pasa esto | Con el cambio pasaría esto |
|---|---|---|
| **Lo facturado sale de las facturas** | El hosting web de Electrocaribe se factura todos los meses por US$45. La última factura amarrada a una cuota es FAC/2026/0315, de julio. Las de septiembre (FAC/2026/0333) y noviembre (FAC/2026/0387 y 0394) no cuentan en ningún lado. Lo mismo pasa con una grande: FAC/2026/0375 a McCann Erickson (₡11.541.250, unos US$25.270, de octubre y ya pagada) no tiene cuota y no cuenta. | Toda factura publicada cuenta en el mes de su fecha, tenga cuota o no: Electrocaribe suma US$45 en septiembre y US$90 en noviembre, y McCann suma en octubre, con su parte de licencia aparte. |
| **Lo facturado va en el mes de la factura** | FAC/2026/0343, 0344 y 0345 a McCann (US$8.847 cada una) son de septiembre y se cobraron en octubre. Hoy cuentan como facturadas en **octubre**, porque una cuota cobrada cuenta en el mes del pago. | Cuentan como facturadas en **septiembre** y como cobradas en **octubre**. |
| **Lo cobrado sale del pago** | La fecha del cobro es la que una persona anota en la cuota. Si una factura se paga en dos partes, cuenta según las cuotas, no según los pagos. Ejemplo: INV-30, de US$6.333, tiene una cuota cobrada en junio y otra en julio. | Cada pago cuenta en el día en que entró, como lo registra la conciliación de Odoo (que hace una persona en Odoo) o el depósito de Mercury. |
| **Las cuotas quedan para lo esperado** | Hay cuotas con fecha de emisión cuya factura no existe en las copias, y cuentan como facturadas. La factura INV-78 de MSC, de US$3.360, cubre dos cuotas de US$1.680: una anota «INV-78» y la otra «IINV-78» (mal escrito), así que esa segunda no está amarrada a nada. Fundauna tiene una cuota de US$2.307 sin número en noviembre. | Una cuota no suma nunca a lo facturado ni a lo cobrado: solo dice qué se espera facturar. Nexus propone amarrar «IINV-78» a INV-78 y una persona lo confirma con un clic. |
| **La empresa sale de la factura** | La empresa se decide por la cuenta (`sociedadDeLaCuenta`). ACCCSA cobra por Odoo, pero 5 de sus facturas de 2026 salieron por Mercury, y hoy se atribuyen a la sociedad de la cuenta. | Una factura de Odoo es de CR Smarteam y una de Mercury es de la LLC. Las 5 de ACCCSA en Mercury van a la LLC. |
| **Lo facturado en tres líneas** | La parte de licencia se quita de cada cuota según el mes de la cuota y no se muestra en ningún lado. La factura FAC/2026/0411 a Alpiña (₡153.000) es la de una comisión de aliado: la comisión cuenta y la factura queda en la lista de «sin cuota». | Tres líneas: servicio, licencias revendidas y comisiones de aliados. Las licencias de kölbi, que se facturan a Publimark y McCann, dan US$269.679 en 2026. La factura de Alpiña se reconoce como la de su comisión y cuenta una sola vez. |
| **Las comisiones no cubren el piso** | En producción ya no lo cubren: Alex lo decidió en la página el 16 de octubre. Pero el valor por defecto del código dice que sí, y DECISIONS dice que es «hasta que Marco y Claudia contesten». En una base sin esa decisión (la local o la de pruebas), noviembre muestra ingresos de unos US$86.561 (32.024 facturados + 54.537 de comisiones de aliados) en vez de US$32.024. | El código, DECISIONS y la base dicen lo mismo: las comisiones suben la rentabilidad, pero no cubren el gasto fijo. |
| **El dinero propio no es cobrado** | Hoy nada se cuela en lo cobrado, porque sale de las cuotas. Pero el 11 de diciembre CR le pasó US$10.970 a la LLC en Mercury «para pagar planillas Ontop», y en 2026 son US$65.407 de CR a Mercury. Si lo cobrado saliera de los depósitos sin esta regla, contarían como venta. | Un pago entre empresas o cuentas propias es un traslado: no es cobrado y en la caja se anula entre las dos cuentas. Nexus lo propone y una persona lo confirma. |
| **Un pago parcial cuenta por lo que entró** | Multiquímica pagó el 15 de octubre US$5.007 por dos facturas, y el 4 de diciembre US$3.380 que no calzan con ninguna. Las cuotas dicen otra fecha y los 3.380 no cuentan en ningún lado. | Cada pago se reparte entre las facturas que paga, con su día. Lo que falta queda por cobrar y lo que no calza queda «por asignar», a la vista. |
| **La caja es el saldo de los bancos** | «Lo que quedó en caja» es entradas menos gasto: US$319.334. Los bancos tenían US$147.082 el 8 de diciembre. | La caja es la suma de los saldos de cada cuenta, y lo que entró y salió explica cada saldo. |
| **Los meses futuros usan la última tasa** | El piso de 2027 sale en **US$21.632,15**. De 43 costos fijos solo entran 38, porque los 5 en colones no tienen tasa de 2027. `cargarTasasDelAnio` solo busca tasas desde el 1 de enero de ese año. | El piso de 2027 sale en unos **US$33.773**, el mismo de hoy (US$33.772,68). La última tasa conocida vale para todo mes por venir, también en el año siguiente. |

### 2. 2026 de las dos formas: lo facturado

«Hoy» es lo que muestra el punto de equilibrio: cuotas, solo la parte de servicio. «Con facturas» son las facturas
publicadas y vigentes de clientes, por fecha de factura, sin IVA (`montoNeto` de Odoo, `monto` de Mercury), con las
notas de crédito restando en su mes. Las de colones se pasan con el promedio del tipo de cambio de su mes y no incluyen
la parte de licencia. No incluye las comisiones de aliados (que siguen aparte), las facturas entre sociedades
(US$23.387) ni las anuladas en Mercury.

| Mes | Hoy | Con facturas | Diferencia |
|---|---|---|---|
| Enero | 62.383 | 43.758 | −18.625 |
| Febrero | 29.473 | 41.289 | +11.816 |
| Marzo | 40.624 | 40.087 | −537 |
| Abril | 32.227 | 17.934 | −14.293 |
| Mayo | 18.025 | 24.871 | +6.846 |
| Junio | 18.409 | 26.149 | +7.740 |
| Julio | 40.440 | 65.623 | +25.183 |
| Agosto | 32.170 | 40.854 | +8.684 |
| Septiembre | 51.965 | 75.512 | +23.547 |
| Octubre | 82.939 | 65.151 | −17.788 |
| Noviembre | 32.024 | 47.688 | +15.664 |
| Diciembre (al 13) | 30.954 | 27.139 | −3.815 |
| **Año** | **471.633** | **516.055** | **+44.422** |

**De dónde sale la diferencia de cada mes.** Son cinco piezas, y suman exacto (con signo: lo que sube «con facturas»
va positivo):

- **A · Cuotas sin factura.** Cuotas que hoy cuentan y no tienen factura en las copias. Restan.
- **B · Facturas sin cuota.** Menos sus notas de crédito. Suman.
- **C · Cobros de facturas de otro mes.** Lo cobrado este mes de facturas de otro mes. Resta: hoy cuenta en el mes del
  cobro y con facturas va al mes de la factura. Aquí están los adelantos (cobrados antes del mes de su factura).
- **D · Facturas cobradas en otro mes.** Facturas de este mes que se cobraron en otro. Suman.
- **E · Montos distintos.** La factura y su cuota no dicen lo mismo, más redondeo.

| Mes | A | B | C | D | E |
|---|---|---|---|---|---|
| Enero | −18.870 | +3.395 | −3.150 | 0 | 0 |
| Febrero | −5.353 | +10.682 | 0 | +6.487 | 0 |
| Marzo | −22.660 | +12.848 | −2.635 | +11.809 | +101 |
| Abril | −2.040 | +1.230 | −16.023 | +2.695 | −155 |
| Mayo | −2.832 | +7.137 | −5.775 | +8.405 | −89 |
| Junio | 0 | +11.486 | −8.397 | +4.650 | +1 |
| Julio | −11.150 | +10.333 | −4.650 | +35.495 | −4.845 |
| Agosto | 0 | +6.900 | −15.588 | +17.343 | +29 |
| Septiembre | −7.311 | +1.387 | −25.048 | +54.539 | −20 |
| Octubre | −1.680 | +23.691 | −52.824 | +11.612 | +1.413 |
| Noviembre | −4.057 | +30.166 | −14.444 | +4.065 | −66 |
| Diciembre | 0 | −3.023 | −4.130 | 0 | +3.338 |
| **Año** | **−75.953** | **+116.232** | **−152.664** | **+157.100** | **−293** |

C y D casi se anulan en el año: mueven plata entre meses, no la crean. La diferencia del año es B − A.

Qué hay detrás, mes por mes:

- **Enero.**
  - Cobros importados sin número de factura: Grupo Inve US$12.500, Club de Amantes del Vino US$3.373 y Global Supply
    US$1.867.
  - Un adelanto de US$3.150: se cobró en enero y se facturó después.
  - Tres facturas sin cuota.
- **Febrero.**
  - Siete facturas sin cuota (US$14.402), menos notas de crédito (US$3.720).
  - Facturas de febrero cobradas en marzo o después.
  - Un cobro sin número (Club de Amantes del Vino).
- **Marzo.**
  - Cobros importados sin número:
    - Grupo Inve, otros US$12.500;
    - ALFA+ US$2.700;
    - Corrugando US$2.100;
    - Ecoquintas US$1.880;
    - TEC · AE US$1.620.
  - Seis facturas sin cuota.
  - El error de Publimark (FAC/2026/0232 por «USD 11.541.250», que eran colones) y su anulación caen en el mismo mes y
    se cancelan.
- **Abril.**
  - Cobros de abril de facturas de marzo (US$16.023).
  - TEC · AE sin número (US$1.620).
- **Mayo y junio.**
  - Facturas sin cuota: en junio once, por US$26.805, menos US$15.319 de notas de crédito.
  - Adelantos: US$3.550 en mayo y US$8.397 en junio.
- **Julio.**
  - Cobros sin número: Teamnet US$8.000 (cuatro cuotas) y Real Shipping US$3.000.
  - Facturas de julio que se cobraron después (US$35.495).
  - Los US$4.845 de E son facturas pagadas en varias cuotas de meses distintos (INV-30, INV-36 y FAC/2026/0311), que
    esta medición no separa del todo.
- **Agosto y septiembre.** Lo de septiembre es casi todo D: las tres de McCann (US$26.541) y otras facturas de
  septiembre se cobraron en octubre. A septiembre le salen:
  - Ecoquintas, US$3.180 sin número;
  - Librería Internacional, US$2.656 sin número, cargada como «catch-up»;
  - US$1.475 con un número que no existe.
- **Octubre.**
  - Facturas sin cuota (11, entre ellas McCann FAC/2026/0375).
  - Cobros de octubre de facturas de septiembre (US$52.824).
  - Los US$1.413 de E:
    - MSC: la factura INV-78 (US$3.360) cubre dos cuotas de US$1.680; la que anota bien el número suma aquí y la
      otra, «IINV-78», está en A;
    - Librería Internacional: la cuota de US$2.655,50 trae el IVA y la factura FAC/2026/0365, sin IVA, es de US$2.350.
- **Noviembre.**
  - Facturas sin cuota (13, por US$30.166).
  - Dos cuotas sin factura: Fundauna, US$2.307 sin número, y Distribuidora Larce, US$1.750 con el consecutivo de
    Hacienda en lugar del número de Odoo.
- **Diciembre.**
  - Notas de crédito (US$7.489).
  - Los US$3.338 de E son facturas más grandes que su cuota: Fundauna FAC/2026/0412 (unos US$5.168 contra una cuota de
    US$2.328) y Blue Sat FAC/2026/0400 y 0401 (US$950 contra US$700 cada una).

Lo que pidió revisar la sesión principal, en estos números:

- **Notas de crédito y anuladas.** Restan en su mes, en B. Las 70 anuladas y notas de crédito de 2026 están en la copia
  de Odoo. Hay casos raros que debe mirar una persona: ACCCSA tiene una factura de US$2.100 anulada (FAC/2026/0205) y
  tres notas de crédito de US$2.100 (FAC/2026/0245, NC/2026/0003 y NC/2026/0004).
- **Facturas de más.** Las pruebas de Alex (FAC/2026/0267, de US$1) cuentan igual que una real, salvo que se anulen en
  Odoo.
- **Licencias de kölbi.** No entran en ninguna de las dos columnas: se quitan con el contrato (`LicenciaRevendida`,
  34,7 % de servicio en colones y 16,5 % en dólares). Con el cambio se quitan según el mes de la factura (hoy, según el
  mes de la cuota) y se muestran en su propia línea: US$186.540 de Publimark y US$83.139 de McCann.
- **Colones.** Hoy una cuota en colones se pasa a dólares con la tasa del mes en que cuenta; con facturas, con la del mes
  de la factura. Es parte de E: menos de US$300 en el año.
- **IVA.** Las facturas cuentan sin IVA. Las cuotas no siempre: la de Librería Internacional trae el IVA (ver octubre).
- **Facturas de 2025 cobradas en 2026.** Hoy ninguna cuota con número de una factura de 2025 tiene un cobro en 2026.
  Pero algunos de los cobros sin número de enero a marzo parecen serlo: Global Supply cobró US$1.867 en enero, y
  FAC/2025/0180, de diciembre de 2025, es por ese monto y está pagada. Con el cambio, esas cuentan como facturadas en
  2025 y cobradas en 2026.
- **Adelantos.** Están en C: US$3.150 en enero, 410 en marzo, 90 en abril, 3.550 en mayo, 8.397 en junio y 65 en
  agosto.

### 3. 2026 de las dos formas: lo cobrado

«Hoy» son las cuotas cobradas, por fecha de cobro. «Con facturas» son las facturas pagadas, por el día del pago. La
copia de Odoo **no guarda el día del pago** y la de Mercury solo guarda el día en que Nexus la vio pagada. Por eso la
fecha se tomó así:

1. la de la cuota que anota el número de la factura;
2. si no hay, el día en que la copia vio el cambio a pagada (Mercury desde septiembre; Odoo desde el 13 de septiembre);
3. si tampoco hay, quedó «sin fecha».

| Mes | Hoy | Con facturas (con fecha) | Pagadas sin fecha (por mes de factura) | Diferencia |
|---|---|---|---|---|
| Enero | 62.383 | 43.513 | 1.275 (1 factura) | −18.870 |
| Febrero | 27.606 | 18.863 | 6.477 (4) | −8.743 |
| Marzo | 34.514 | 10.894 | 11.238 (3) | −23.620 |
| Abril | 28.397 | 26.051 | 90 (1) | −2.346 |
| Mayo | 14.475 | 11.733 | 4.349 (3) | −2.742 |
| Junio | 14.799 | 9.233 | 5.794 (3) | −5.566 |
| Julio | 37.315 | 31.163 | 10.288 (4) | −6.152 |
| Agosto | 29.720 | 29.715 | — | −5 |
| Septiembre | 43.935 | 40.319 | 925 (1) | −3.616 |
| Octubre | 65.555 | 69.408 | 289 (1) | +3.853 |
| Noviembre | 20.999 | 30.244 | 580 (1) | +9.245 |
| Diciembre (al 13) | 6.310 | 6.310 | 580 (1) | 0 |
| **Año** | **386.009** | **327.446** | **41.885 (23)** | **−58.563** |

Por qué:

- **De enero a julio da menos**, por dos razones:
  - Los cobros importados sin número (la misma columna A): enero baja exactamente esos US$18.870.
  - 23 facturas pagadas de 2026 (US$41.885) no tienen fecha en Nexus.
- **Hay además 28 facturas de octubre a diciembre de 2025** (US$54.544 de servicio) que están pagadas, pero no se sabe
  cuándo. Las que se pagaron en enero o febrero de 2026 son cobrado de 2026 que hoy no aparece en ninguna de las dos
  columnas.
- **Junio baja y julio sube** porque una factura pagada en dos cuotas se midió con una sola fecha. INV-30 (US$3.167 en
  junio y US$3.167 en julio) e INV-36 (US$1.680 y US$1.680) quedaron enteras en julio. Con el cambio, cada pago cuenta en
  su mes (las dos son de Mercury: desde el paso 3, que reparte los depósitos entre las facturas).
- **Octubre y noviembre dan más**: son facturas sin cuota que se pagaron (US$3.497 y US$17.714) y que hoy no son cobrado
  de nadie.

**Conclusión:** lo cobrado con facturas solo es verdad si Nexus trae de Odoo el día de cada pago y, de Mercury, el del
depósito. Es el primer paso de la construcción. Ya existe el lector: `lib/cobranza/odoo/fechas-de-pago.ts` sigue la
conciliación hasta la línea del pago, pero hoy se usa solo a pedido y guarda el último día, no cada pago. Mientras falte
la fecha, la factura pagada aparece en «pagadas sin fecha». No se le inventa un mes.

#### Las tres reglas de lo cobrado (de Elías, 13 de diciembre)

Ninguna cambia los totales de la tabla de arriba: la tabla ya deja fuera las dos facturas entre sociedades, ya cuenta
cada pago en su mes y ya toma como pagada una factura «pagada sin conciliar». Lo que cambian es cómo se construye.

**Regla 1 · El dinero que se mueve entre las propias empresas o cuentas no es cobrado.**

Cómo lo distingue hoy Nexus:

- `MovimientoEntreSociedades` sale solo de los libros de CR Smarteam en Odoo (`lib/sociedades/entre-sociedades.ts`).
  Una línea es de otra empresa propia por su cuenta contable (por ejemplo «Cuentas por Cobrar Flywheel»), y es un
  traslado entre cuentas de CR cuando va contra la cuenta de transferencia interna. Los libros de la LLC no se leen. Se
  usa solo en Finanzas › Sociedades y en el pase a Smart Agro.
- En Mercury, `esEntradaDeCliente` (`lib/cobranza/mercury/espejo.ts`) descarta los traslados entre cuentas de Mercury,
  lo de tarjeta y lo que trae «smarteam» en el nombre. Se usa solo para fechar el cobro de una factura de Mercury.

¿Se cuela hoy algo en lo cobrado? **No.** Lo cobrado sale de las cuotas, y ninguna cuenta de cobro es de Smarteam,
Flywheel ni Smart Agro. Donde sí se cuela es en la meta del año: INV-81 (US$15.000, la LLC le factura a CR) y
FAC/2026/0385 (US$8.387, CR le factura a la LLC), US$23.387 (punto 2).

Con el cambio importa, porque lo cobrado pasa a salir de pagos y en 2026 se movió mucho dinero propio:

| Movimiento en 2026 | Monto | Dónde se ve |
|---|---|---|
| CR → la LLC en Mercury, 7 transferencias (nómina, Ontop, la tarjeta de Mercury; la del 28 de octubre, US$14.970, paga INV-81) | US$65.407 | Mercury, «CR SMARTEAM SOCIEDAD ANONIMA» |
| Entradas a Mercury con el nombre de la propia LLC («SMARTEAM CONSULT»), 8 | US$53.562 | Mercury. **No se sabe si son traslados o pagos de clientes** (pregunta 12) |
| La LLC → CR, 3 | US$10.000 | Mercury y BAC dólares |
| Entre cuentas de Mercury | ±US$105.769: se anulan | Mercury |
| Entre cuentas de CR (BAC, BCR, VISA), 68 líneas | ₡58,8 M y US$176.520 de un lado; ₡37,1 M y US$199.024 del otro | libros de CR |
| CR → Flywheel, como cuenta por cobrar | US$47.077 y ₡545.000 | libros de CR |
| CR y la LLC → Smart Agro | US$7.664 y ₡1,8 M | libros de CR |

Dos problemas encontrados:

- **Un pago a un proveedor registrado como traslado.** El 13 de noviembre, dos pagos de licencias a HubSpot (US$6.556,50
  y US$2.160) se registraron en Odoo contra la cuenta de transferencia interna, y Nexus los lista como «traslado dentro
  de CR». Si la regla mirara solo la cuenta contable, los sacaría de la caja como si fueran dinero propio.
- **Mitades sin su par.** De las 68 líneas de traslado dentro de CR, 56 no tienen su otra mitad en Odoo: el BCR no es un
  diario de Odoo (DECISIONS «La caja y los pagos»). Nexus no puede confirmar que esa plata llegó a otra cuenta propia.

La regla con el cambio:

1. Un pago cuenta como cobrado solo si paga una factura de venta. Una factura entre sociedades no es venta (punto 5), así
   que su pago tampoco: los US$14.970 del 28 de octubre pagan INV-81 y no cuentan.
2. Un depósito o una línea del banco sin factura no es cobrado nunca. Va a la caja con su clase.
3. Nexus propone «traslado propio» cuando la contraparte es una empresa propia, por el nombre o por la otra mitad, y una
   persona lo confirma. Un pago a un tercero (HubSpot, Hacienda) nunca se propone como traslado, aunque Odoo lo tenga
   contra la cuenta de transferencia.
4. Lo que Nexus no puede decidir («SMARTEAM CONSULT») va a la lista «Movimientos por confirmar».

**Regla 2 · Una factura pagada en varias partes cuenta como cobrada por lo que entró. El resto queda pendiente.**

Multiquímica paga por partes y sus facturas no calzan con sus cuotas. Sus facturas son de la LLC (Mercury), pero el
dinero entra al BAC dólares de CR.

Hoy pasa esto:

| Factura de Mercury | Monto | La cuota en Nexus | Lo que dice el banco |
|---|---|---|---|
| INV-37 | 3.400 | cobrada el 28 jul | depósito en Mercury el 28 jul por 3.400 |
| INV-38 | 3.400 | cobrada el 9 sep | no está en las copias (es de antes del 25 de octubre) |
| INV-55 | 1.627 | cobrada el 17 sep | no está en las copias |
| INV-52 | 3.400 | cobrada el 29 oct | 15 oct: **un solo depósito de 5.007** en el BAC dólares = 3.400 + 1.626,67 − 20 de comisión del banco. Por los montos, INV-52 e INV-56 (las dos que Mercury marcó pagadas el 29 oct, sin depósito) |
| INV-56 | 1.626,67 | cobrada el 29 oct | (el mismo depósito) |
| INV-61 | 3.400 | cobrada el 21 oct | 21 oct: **3.380** en el BAC (3.400 − 20) |
| INV-74 | 1.626,66 | por cobrar | — |
| INV-76 | 3.400 | — | anulada el 15 nov |
| INV-99 (1 dic) | 3.253,34 | **no tiene cuota** | — |
| — | — | — | 4 dic: **3.380** en el BAC, **sin conciliar**. No calza con ninguna factura abierta |

- Quien dice cuándo se cobró es la cuota, no el banco: INV-52 e INV-56 cuentan el 29 de octubre, dos semanas después de
  que entró el dinero.
- INV-99 no cuenta en ningún lado: ni facturada ni por cobrar.
- Los US$3.380 del 4 de diciembre no son cobrado de nadie.
- En Odoo, los depósitos del 15 y del 21 de octubre se registraron contra FAC/2026/0385 (CR a la LLC): CR recibió dinero
  de facturas de la LLC, y eso es deuda entre las dos empresas.

Con el cambio pasaría esto:

- Cada depósito es un pago con su monto y las facturas que paga. El de 5.007 se reparte: 3.400 a INV-52 y 1.626,67 a
  INV-56, y los 20 van a gasto financiero como comisión del banco. Nexus lo propone porque los montos calzan; una
  persona lo confirma con un clic.
- Los 3.380 del 4 de diciembre quedan **«por asignar»**, a la vista, con las facturas candidatas. Una opción: INV-99
  entera (3.253,34) y 126,66 a cuenta de INV-74, que queda pagada en parte con unos US$1.500 pendientes. Otra: el cliente
  pagó el monto de INV-76, la anulada, y hay que avisarle. Nexus no lo decide.
- INV-99 cuenta como facturada en diciembre (US$3.253) desde que existe, tenga cuota o no.
- Lo cobrado de Multiquímica en 2026 da el mismo total, US$16.854, pero repartido distinto: US$11.827 con el día del
  banco (28 jul, 15 oct y 21 oct) y US$5.027 de INV-38 e INV-55 en «pagadas sin fecha», hasta que la copia completa del
  banco o una persona dé el día. Aparte, US$3.380 por asignar en diciembre.

En Odoo ya existe el estado «pagada en parte»: 4 facturas de 2026 (FAC/2026/0330, 0370, 0379 y 0382). Sus saldos son
chicos (₡14.091, US$20, ₡500 y ₡124.167) y parecen comisiones o retenciones del banco. Con el cambio, Nexus propone
cerrarlos como gasto financiero con un clic, en vez de dejarlos por cobrar para siempre.

**Regla 3 · Lo cobrado de Costa Rica y la conciliación del banco en Odoo.**

En Odoo, una factura pasa a «pagada sin conciliar» (`in_payment`) cuando se registra el pago, y a «pagada» (`paid`)
cuando ese pago se cruza con el extracto del banco. Qué depende hoy de esa conciliación:

- **Que una factura de Odoo cuente como pagada: nada.** Nexus toma `in_payment` como pagada desde la decisión 2 del 16
  de octubre (`PAGADA_EN_ODOO`, `lib/cobranza/libro/hechos.ts`).
- **El día del pago: tampoco.** `fechasDePagoEnOdoo` toma la fecha del asiento del pago registrado, no la del extracto.
- **Las comisiones de aliados, HubSpot incluido: nada de Odoo.** Las marca una persona en Comisiones de aliados, sin
  mirar el banco.
- **La copia del banco sí depende.** `MovimientoBancoOdoo` guarda solo lo que ve sin conciliar, desde el 25 de octubre.
  Una línea que Alex concilia antes de que pase la copia no entra nunca. Ejemplo: los ₡11.000.000 que salieron del BAC
  colones el 30 de noviembre a una cuenta ••3383 están en los libros de CR, pero no en la copia del banco.

Medido hoy, facturas de clientes de Odoo de 2026, sin IVA:

| Estado en Odoo | US$ | Detalle |
|---|---|---|
| Pagada y conciliada | 411.095 | |
| **Pagada sin conciliar** | **13.721** (3 % de lo pagado) | 5 facturas: FAC/2026/0196 (US$60, enero), 0211 y 0223 a Publimark (US$6.738 cada una, febrero y marzo), 0274 (US$120, abril) y 0326 (US$65, agosto). De septiembre a diciembre, ninguna |
| Pagada en parte | 20.191 (el monto entero) | las 4 de arriba |
| Sin pagar | 115.759 | |

- Entradas del banco sin conciliar en 2026: una sola, los US$3.380 de Multiquímica del 4 de diciembre (regla 2).
- Salidas sin conciliar en 2026: VISA colones de abril a septiembre (unos ₡2,2 M), VISA dólares (US$1.403) y, en
  diciembre, BAC colones ₡538.935 y BAC dólares US$24.030. No son cobrado, pero sí son caja (punto 4).
- **El BCR no está en Odoo como diario.** Lo que entra al BCR solo aparece en Odoo si alguien registra a mano el pago
  contra la factura. Por eso no se puede medir cuánto de lo cobrado entró por el BCR.
- **La comisión de HubSpot de noviembre** está como cobrada por US$53.060,02 el 15 de noviembre. El banco dice
  US$52.684,30 el 12 de noviembre (BAC dólares, conciliada), y además cobró US$40 por recibirla. Hoy cuenta US$375,72 de
  más y tres días tarde.

Con el cambio:

- Una factura de Odoo cuenta como cobrada cuando se registra el pago (`in_payment` o `paid`), con el día del pago, como
  hoy. Conciliar no mueve ningún mes: si mañana Alex concilia FAC/2026/0211, nada cambia.
- «Pagadas sin conciliar» pasa a ser una lista de Finanzas › Pendientes, con cuánto tiempo llevan así.
- Una comisión de aliado cuenta por la línea del banco que la recibe: su monto y su día. Nexus propone el cruce
  (HubSpot, monto parecido, días cerca) y una persona lo confirma.
- Para eso, la copia del banco tiene que guardar también lo conciliado (paso 3).

### 4. La caja: el saldo real de cada cuenta

**Hoy.** «Lo que quedó en caja» del punto de equilibrio (`components/finanzas/equilibrio/LaRespuesta.tsx`) es
`cajaAlDia − egresosDeCajaTotal` (`lib/finanzas/lectura-equilibrio.ts`, línea 106). Suma solo los meses completos, de
enero a noviembre (`margenDeMesesCompletos`, `lib/finanzas/equilibrio.ts`):

| Pieza | US$ | De dónde sale |
|---|---|---|
| Entradas | **598.340** | Cuotas cobradas, por `fechaCobro`, solo la parte de servicio y sin IVA (379.699) + comisiones de aliados cobradas, por su `fecha` (207.315) + ingresos que no son venta: los fondos de mercadeo de Insider y de HubSpot (11.327). Cada una con la tasa de su día. |
| Gasto pagado | **279.006** | Planilla por periodo (231.643) + herramientas (22.008) + fijos de operación (25.068) + gastos financieros (287), sin la reserva de aguinaldo (17.130). De enero a septiembre sale del Excel (`EgresoMensual`) y desde octubre del catálogo de costos de Nexus: es el costo del mes, no lo que salió del banco (un costo anual pesa un doceavo cada mes). |
| Lo que quedó en caja | **319.334** | La resta. Sin saldo de arranque y sin ningún movimiento de banco. |

No entran: el saldo del 1 de enero, la parte de licencia que se cobra y lo que se le paga a HubSpot por ella (la
decisión «solo servicio» de Alex, del 11 de noviembre), el IVA, los impuestos, lo que sale a Smart Agro y a Flywheel, ni
los traslados.

**Con el cambio.** La caja es la suma de los saldos reales de cada cuenta. Lo que entró y salió explica cómo se llegó a
cada saldo, línea por línea y con su clase. Un traslado entre cuentas propias se ve en las dos y se anula en el total.
Sí cuentan como salida las licencias pagadas a HubSpot, el IVA y los demás impuestos, y lo que se pasa a Smart Agro y a
Flywheel.

**Qué saldo real tiene Nexus hoy** (`CuentaDeBanco` y `SaldoDeCuenta`; la tabla de saldos existe desde el 13 de
noviembre):

| Cuenta | Saldo del 8 dic | US$ (a 445,79) | Desde cuándo y de dónde |
|---|---|---|---|
| Banco de Costa Rica, colones | ₡23.126.343 | 51.878 | un solo saldo, del 8 dic, cargado a mano por Alex |
| «Cuenta en dólares» (sin empresa asignada) | US$73.065 | 73.065 | un solo saldo, del 8 dic, a mano |
| BAC colones (CR) | ₡1.811.853 | 4.064 | un solo saldo, del 8 dic, a mano |
| BAC dólares (CR) | US$15.962 | 15.962 | un solo saldo, del 8 dic, a mano |
| Mercury Checking ••6736 (LLC) | US$2.112 | 2.112 | uno por día desde el 13 nov, de Mercury (el 12 dic: US$12.294) |
| Mercury Savings ••8685 (LLC) | US$1 | 1 | uno por día desde el 13 nov |
| Mercury Checking ••0982 (licencia del Ministerio de Economía de El Salvador) | US$0 | 0 | uno por día desde el 13 nov |
| **Total** | | **147.082** | Calza con los unos US$147.000 que mostró Alex |

Lo que no existe en Nexus:

- **Ningún saldo al 1 de enero, de ninguna cuenta.** El de Mercury se puede reconstruir con sus movimientos (US$18.753),
  y la reconstrucción cuadra: da los US$3.528 del 30 de noviembre y los US$2.112 del 8 de diciembre que dice Mercury.
- **Ninguna cuenta de ahorro**, salvo Mercury Savings, con US$1. Si el ahorro está en otra cuenta, Nexus no la tiene.
  Puede ser la ••3383, a la que salieron ₡11.000.000 del BAC el 30 de noviembre como traslado propio (pregunta 10).
- **Los movimientos del BCR y de la «Cuenta en dólares».** No están en Odoo como diario ni en ninguna copia.
- **Los movimientos del BAC antes del 25 de octubre**, y los que se concilian antes de que pase la copia.

**La diferencia, por partes.** Nexus dice 319.334; los bancos, 147.082: Nexus está 172.253 arriba. Esto es lo que se
puede medir hoy, en las dos direcciones. No está cuadrado a la fuerza: lo que falta queda como «sin explicar».

| # | Parte | Frente a Nexus, el saldo real… | US$ | Cómo se midió |
|---|---|---|---|---|
| | **Lo que quedó en caja según Nexus** | | **319.334** | |
| 1 | Saldo de arranque del 1 de enero | sube | +18.753, solo Mercury. BCR y BAC: no existe | movimientos de Mercury |
| 2 | Parte de licencia de lo cobrado a kölbi (Publimark y McCann): entró al banco y Nexus la quita | sube | +211.633 | cuotas cobradas de enero a noviembre × (1 − % de servicio) |
| 3 | IVA de las facturas de Odoo pagadas: entró al banco y Nexus cuenta sin IVA | sube | +55.741 | `FacturaOdoo.montoImpuesto` |
| 4 | Licencias pagadas a HubSpot | baja | −79.241 seguros (BAC dólares: 70.524 el 28 oct, 6.556,50 y 2.160 el 13 nov). Hasta −44.790 más desde Mercury (35.457 en marzo), si no son la suscripción propia que ya está en herramientas | copia del banco y Mercury |
| 5 | Lo que CR le pasó a Flywheel, como cuenta por cobrar | baja | −48.200 (US$47.077 y ₡545.000; el más grande, US$28.300 el 5 de enero) | libros de CR |
| 6 | Pase a Smart Agro, de enero a noviembre | baja | −8.311 | `paseASmartAgro` |
| 7 | Impuestos pagados a Hacienda | baja | −18.749 medidos: solo el pago del 10 de noviembre (₡8.428.064). Los otros meses salen del BCR | copia del banco |
| 8 | Del 1 al 8 de diciembre (Nexus llega a noviembre y el saldo es del 8 de diciembre) | baja | −22.761 medidos: BAC dólares +4.035 y −24.050, BAC colones −1.330, Mercury −1.416. Falta el BCR | copia del banco y Mercury |
| 9 | Tasa de cambio: los colones guardados valen más en dólares (497,94 en enero; 445,79 el 8 de diciembre) | sube | sin medir: con ₡25 millones serían unos +5.900 | — |
| 10 | Pagos de facturas de 2025 que entraron en 2026 | sube | sin medir: hasta 54.544 (28 facturas de octubre a diciembre de 2025, pagadas sin fecha, punto 3) | — |
| 11 | Adelantos de clientes | — | 0: ninguna cuota de diciembre o después se cobró antes de diciembre | cuotas |
| 12 | Traslados entre cuentas propias | 0 en el total | Se anulan, si las dos cuentas están en el total. Las de Flywheel y Smart Agro no están: son las partes 5 y 6 | — |
| | **Lo que daría con lo medido** | | **428.199** (383.409 si todo lo de HubSpot en Mercury es licencia) | |
| | **Saldo real del 8 de diciembre** | | **147.082** | |
| | **Sin explicar** | | **281.117** (236.327) | |

Lo sin explicar es lo que salió por donde Nexus no ve. Lo más probable, sin poder medirlo: lo que salió del BCR y de la
«Cuenta en dólares» (los pagos a HubSpot por las licencias de kölbi antes de octubre, los impuestos de los otros meses)
y gastos que no están en el catálogo (viajes, contratistas, eventos pagados desde Mercury). Para cerrarlo hacen falta el
saldo de cada cuenta al 1 de enero y los movimientos del BCR (preguntas 10 y 11).

**Un mes real: noviembre de 2026.**

*Hoy pasa esto.* Noviembre suma +34.724 a «lo que quedó en caja»: 20.999 de cuotas cobradas + 53.287 de comisiones de
aliados − 39.562 de gasto (41.143 menos 1.581 de aguinaldo). Nexus no sabe que en noviembre CR le pagó US$8.716,50 a
HubSpot por licencias, ₡8.428.064 a Hacienda (unos US$18.749), le pasó US$23.500 a la LLC y mandó ₡11.000.000 a la
cuenta ••3383.

*Con el cambio pasaría esto.* Noviembre se ve cuenta por cuenta. Mercury (la LLC), que Nexus ya tiene completo:

| Mercury ••6736 y ••8685 | US$ |
|---|---|
| Saldo al 1 de noviembre | 4.841 |
| Entró de CR (traslado propio: 3.975 el 12 nov y 19.467 el 27 nov) | +23.442 |
| Entró de clientes y otros (Corp para Promo, Área y Ambientación, Navis One Lab, devolución de Mercury) | +8.688 |
| Salió a Wells Fargo, 2 pagos (¿la planilla de Ontop? pregunta 12) | −27.024 |
| Pago de la tarjeta de Mercury | −3.884 |
| Otras salidas (Bersot, comisiones de Mercury) | −2.535 |
| **Saldo al 30 de noviembre** | **3.528**, lo mismo que dice Mercury |

BAC dólares (CR), con lo que vio la copia (21 líneas):

- +52.684,30 de HubSpot, la comisión (12 nov), menos US$40 del banco. Hoy Nexus cuenta 53.060,02 el 15 de noviembre.
- −8.716,50 de licencias a HubSpot (13 nov). Hoy no cuentan en ningún lado, y Odoo las tiene como traslado (regla 1).
- −23.500 a la LLC (4.000 el 10 nov y 19.500 el 26 nov). Es el mismo dinero que entra a Mercury: en el total se anula,
  salvo las comisiones de las transferencias.
- −43.100 a la cuenta …462944 (13 y 16 nov) y −16.480 a la cuenta …484085 (10 y 13 nov): Odoo los registra como
  traslados propios, sin la otra mitad. ¿Son el BCR? (pregunta 10). Los US$10.000 que vinieron de …462944 el 11 de
  noviembre están en los libros de CR, pero no en la copia.
- +2.373 de FACO («Pago FACO fact: 351») y +655,40 de una sociedad, por SINPE.

BAC colones (CR): ₡8.428.064 a Hacienda y ₡124.614 a la CCSS (10 nov), ₡1.479.104 de B B Consultores (2 nov). Y faltan
líneas: los ₡11.000.000 del 30 de noviembre, ₡3.521.790 y ₡7.237.225 a otra cuenta de CR y ₡5.000.000 que entraron de
la cuenta …330763 están en los libros de CR, pero no en la copia del banco.

BCR colones y «Cuenta en dólares»: sin movimientos en Nexus. Con el cambio, hasta que estén, Nexus muestra su saldo y
«movimientos: no disponibles», nunca un cero.

### 5. Cómo se clasifica cada factura

En la copia no hay líneas de producto: una factura no dice sola si es servicio, licencia o comisión. El detalle se puede
leer de Odoo a pedido, y el código dice expresamente que no se clasifica solo (`lib/cobranza/detalle-de-factura.ts`). Por
eso la clase sale de lo que Nexus ya sabe de la cuenta. Así quedan las 283 facturas de 2026 (sin contar notas de
crédito):

| Clase | Cuándo lo decide Nexus solo | 2026 |
|---|---|---|
| **No es venta: entre sociedades** | El cliente es una empresa de Smarteam. | 2 facturas: INV-81 (US$15.000) y FAC/2026/0385 (US$8.387) |
| **No es venta: en cero** | Monto cero. | 1: FAC/2026/0393 de Cemaco |
| **Comisión de aliado** | El número de la factura está en una comisión de aliado (`ComisionPartner.facturaAliado`). Cuenta una vez, como comisión. Desde el 13 dic ya no la decide sola: queda por confirmar con «Comisión» primero (ver «Arreglo del 13 de diciembre», abajo). | 3: FAC/2026/0222 Fruitpoint, INV-88 Duorentan y FAC/2026/0411 Alpiña |
| **Servicio + licencia** | La cuenta tiene un contrato de licencia vigente en el mes de la factura y en su moneda. Se parte con la proporción del contrato. | 22: Publimark y McCann (kölbi) |
| **Servicio** | La factura tiene cuenta y la cuenta no tiene contrato de licencia. | 231 |
| **Por confirmar** | Todo lo demás. | 24 |

Las 24 por confirmar son de dos tipos:

- **23 facturas sin cuenta en Nexus, por US$29.268.** Son de clientes que no existen en Nexus: Atom Chat, Insider
  Digital, Navis, Agrikova, Finca Muelle, CTA, Carrillo, B B Consultores, entre otros.
- **1 factura a HubSpot, Inc.** (FAC/2026/0370, US$6.000, pagada en parte) que no está amarrada a ninguna comisión.

**Arreglo del 13 de diciembre: toda factura cuenta una vez** (rama `claude/finanzas-fase-1`, después de la tanda F). La
regla de la comisión solo miraba `facturaAliado`, que tienen 3 comisiones; las cargadas desde las respuestas de Alex
traen el número en el concepto («Comisión · factura FAC/2026/0202»). Esas facturas, y las del MDF ya cargado en
Ingresos variables, contaban como servicio además de en su comisión o su ingreso variable: con las facturas, dos veces.
Elías pidió que siga el principio «Nexus propone y una persona confirma con un clic». Ahora, antes de la regla del aliado:

- su número está en una **comisión** (`facturaAliado` o escrito en el concepto) o en un **ingreso variable** (la
  referencia o escrito en el concepto) → **por confirmar**, con «Comisión» o «No es venta» en el primer botón y el
  porqué: «Está en la comisión de B B Consultores Artavia de enero de 2026: si es la misma plata, es una comisión.» Si
  está en las dos (Insider), se dicen las dos y se propone «No es venta»;
- también las tres de `facturaAliado` (FAC/2026/0222, INV-88 y FAC/2026/0411), que desde la tanda C salían solas como
  comisión: ahora piden el clic, con «Comisión» primero;
- el número se compara **entero** (`numerosEnElTexto`): FAC/2026/03831 no nombra a FAC/2026/0383, ni INV-266 a INV-26;
- lo **dudoso** (sin el número exacto) sigue por confirmar, y si otra factura del mismo cliente en la fuente es de una
  comisión (o de un ingreso variable), el primer botón es «Comisión» (o «No es venta»);
- mientras nadie la confirme, cuenta como servicio, como toda por confirmar. Por eso **hay que confirmarlas antes del
  clic de «Usar las facturas»** (lo dice el cuadro del clic) y las vigila **INV67** («toda factura cuenta una vez»,
  `lib/invariantes/facturas.ts`, en `check:invariants` y `invariants-daily`): rojo si una factura confirmada como
  servicio o licencia está en una comisión o un ingreso variable con su número, y, con lo facturado saliendo de las
  facturas, también si sigue por confirmar. Con las cuotas, el verde dice cuántas faltan. Mira las mismas fechas que la
  lista, y la lista muestra siempre, entre las confirmadas, las que una persona confirmó como venta estando en una
  comisión o un ingreso variable: todo rojo se corrige con un clic;
- el número se busca también dentro de `facturaAliado` y de la referencia del ingreso variable («Factura FAC/2026/0202»),
  y un guion con espacios no lo continúa («INV-82 - 15 nov» es INV-82).

Medido el 13 de diciembre en solo lectura (producción sigue con las cuotas):

- **Por confirmar:** 32 (eran 29; se suman las tres de `facturaAliado`). Por propuesta:
  - 12 con su número en una comisión, «Comisión» primero: FAC/2026/0202, 0220, 0222, 0297, 0358, 0371, 0374, 0378,
    0389 y 0411, INV-82 e INV-88;
  - 3 con su número en Ingresos variables, «No es venta» primero: INV-26 e INV-27 (Insider, también en una comisión) y
    FAC/2026/0370 (HubSpot);
  - 10 dudosas con «Comisión» primero: INV-11 e INV-21 (Atom Chat, comisiones de quincena sin número), INV-44 (Navis),
    la nota FAC/2026/0239 de Fruitpoint (−US$1.110) y tres pares que se anulan (Fruitpoint 0219/0240 y 0296/NC 0008,
    CTA 0372/NC 0029);
  - 7 con «Servicio» primero: US$9.370 de servicio real (Larce, Plastimex y CIPS) y un par de US$1 que se anula.
- **Servicio de 2026 con las facturas:** hoy US$522.053 (las por confirmar cuentan como servicio). Si una persona
  acepta cada propuesta, **US$495.323**; comisiones US$15.383 y no es venta US$34.734. Lo cobrado de servicio baja de
  US$344.711 a US$319.549: los pagos del MDF dejan de contar como cobrado.
- **INV67 en producción:** verde, «15 por confirmar están en una comisión o un ingreso variable: confirmarlas antes de
  usar las facturas».

**El clic.** En Finanzas › Pendientes aparece una lista nueva, «Facturas por confirmar». Cada fila trae:

- la propuesta de Nexus, con su porqué (por ejemplo, «el nombre se parece a la cuenta Carrillo y Asociados» o «es a
  HubSpot: ¿comisión?»);
- cuatro botones: **Servicio**, **Licencia**, **Comisión** y **No es venta**;
- si falta, la cuenta, elegida con el buscador.

Un clic guarda la clase con quién y cuándo. Mientras nadie confirme, la factura **cuenta como servicio** y se rotula
«por confirmar»: el total del mes es verdad desde el primer día, y lo único pendiente es en qué línea va.

Dos reglas para no contar dos veces:

1. Una factura a un aliado cuya comisión ya está cargada cuenta **una vez**, en comisiones: la factura y la comisión son
   la misma plata.
2. Las comisiones de HubSpot no tienen una factura amarrada en Nexus: siguen saliendo de Comisiones de aliados, como
   hoy.

### 6. Qué pasa con lo que hoy depende de la cuota

La regla que impide contar dos veces: **una cuota nunca suma a lo facturado ni a lo cobrado**. Solo dice qué se espera
facturar. Una cuota está **amarrada** cuando su número de factura existe en las copias. INV33 ya impide que un número
esté en dos cuentas.

| Lo que lo usa | Hoy | Con el cambio |
|---|---|---|
| **Punto de equilibrio** (`loadReporteAnual`) | Facturado y cobrado salen de las cuotas. | Salen de las facturas, por una sola función nueva que también usan la meta, la huella, la rentabilidad y el Excel. |
| **Proyección y caja** (`loadProyeccion`, `cargarCaja`) | Cuotas no cobradas. Una factura impaga sin cuota no aparece. | Las cuotas sin amarrar (lo que falta facturar) más el saldo de toda factura impaga, tenga cuota o no. Una cuota amarrada deja de proyectarse y se proyecta el saldo de su factura. |
| **«Por facturar»** (Pendientes, reporte, meta) | Cuotas sin fecha de emisión. | Cuotas sin amarrar. Una cuota con fecha de emisión cuyo número no existe va a una lista nueva, «Cuotas con factura que no encuentro», con la factura probable propuesta. |
| **«Lo que no cuadra»** | «Factura sin cobro» se lista y el texto dice «Nexus no las cuenta». | Se sigue listando, pero ya cuenta; el texto pasa a decir que falta su cuota para la proyección. El arreglo lo propone la fase 2. |
| **Estado de cuenta del cliente** | Solo cuotas. El cliente no ve la factura FAC/2026/0394 de Electrocaribe, impaga. | Las facturas de su cuenta con su saldo, más las próximas cuotas sin factura. Solo facturas con cuenta confirmada (pregunta a Alex). |
| **Reportes y Excel para Finanzas** | La hoja 1 (facturación) sale de facturas y la hoja 6 (equilibrio), de cuotas, con notas que explican por qué no coinciden. | Las dos salen de lo mismo y se borran esas notas. |
| **Cierre y huella** | La huella de «facturas» son las cuotas con emisión, por el monto entero. | Los documentos del mes (ver el punto 8). |
| **Meta del año** | Ya sale de facturas, pero suma las facturas entre sociedades (US$23.387) y la factura de un aliado junto con su comisión. | La misma función del reporte, sin esas dos cosas. |
| **Rentabilidad por cliente** | Cuotas, y Odoo de respaldo. Ese respaldo no excluye las anuladas. | Los documentos de la cuenta (firma Marco). |
| **Sociedades** | Por cuenta. | Por factura. Lo proyectado sigue por cuenta. |
| **Ventas sin cobro, comisiones de vendedores y metas de gerencia** | Cuotas. | **Siguen con cuotas en la fase 1.** Una factura sin cuota no respalda ninguna venta ni genera comisión a un vendedor: lo resuelve la fase 2, cuando cada factura proponga su cuota. |

**Antes de encender el cambio hay que revisar 35 cuotas.** Son cobros de 2026 sin número de factura, por US$70.897, casi
todos importados entre enero y julio. Nexus encuentra una factura probable (misma cuenta, mismo monto, de los seis meses
anteriores) para 10 de ellas: 5 son de 2025. Para las otras **25 (US$59.708)** no encuentra ninguna. Si no tienen
factura, con el cambio salen de lo facturado y de lo cobrado. Por eso, antes de encender, una persona las revisa en la
lista «Cobros sin factura»:

- amarrar a la factura propuesta (un clic);
- elegir otra factura;
- o «no tiene factura»: queda como cobrado sin factura, en una línea aparte, visible. No se pierde en silencio.

### 7. Las dos reglas

**Las comisiones de HubSpot y de los aliados no cubren el piso.** Lo decidieron Marco y Alex. La base ya lo dice: la
decisión `aliados-cubren-piso` = NO, firmada por Alex el 16 de octubre. Falta alinear dos cosas:

- `PARTNERSHIP_CUBRE_EL_PISO` pasa de `true` a `false` en `lib/finanzas/equilibrio.ts`, y su comentario deja de hablar
  de «Marco y Claudia»;
- la línea de DECISIONS (§«El reporte anual de equilibrio», línea 3021) cambia en el mismo commit, porque el centinela
  compara las dos.

En producción no cambia ningún número. Cambia el comportamiento de una base sin la decisión, y cambia lo que dice el
documento.

**Los meses futuros usan la última tasa conocida, también en el año siguiente.** La regla ya existe para los meses que
faltan del año en curso (`tasasDeMesDesdeDias`, lib/finanzas/tipo-cambio.ts). Lo que falla es la carga:
`cargarTasasDelAnio` (lib/finanzas/tipo-cambio-server.ts, línea 272) solo busca días desde el 1 de enero del año que se
mira. En 2027 no encuentra ninguno y los costos en colones quedan fuera del piso. El arreglo es sumarle a esa búsqueda
el último día conocido antes del año.

Resultado medido hoy:

| Año | Piso | Costos que entran |
|---|---|---|
| 2026 | US$33.772,68 | 43 |
| 2027, hoy | US$21.632,15 | 38 |
| 2027, con el arreglo | unos US$33.773 | 43 |

### 8. Los meses cerrados

De enero a noviembre están cerrados, y ya hoy ninguno muestra el número con que se cerró (informe, pregunta 6). El
cambio de fuente los mueve todos:

| Mes | Al cerrar | Hoy | Con facturas |
|---|---|---|---|
| Enero | 63.282 | 62.383 | 43.758 |
| Febrero | 30.372 | 29.473 | 41.289 |
| Marzo | 37.574 | 40.624 | 40.087 |
| Abril | 74.350 | 32.227 | 17.934 |
| Mayo | 29.275 | 18.025 | 24.871 |
| Junio | 18.409 | 18.409 | 26.149 |
| Julio | 48.715 | 40.440 | 65.623 |
| Agosto | 63.737 | 32.170 | 40.854 |
| Septiembre | 195.865 | 51.965 | 75.512 |
| Octubre | 86.962 | 82.939 | 65.151 |
| Noviembre | 25.202 | 32.024 | 47.688 |

**La propuesta: una reexpresión firmada, nunca en silencio.**

1. Los números guardados al cerrar (`CierreMes.numeros`) **no se tocan nunca**.
2. Al instalar el cambio, Nexus calcula para cada mes cerrado su número con la fuente nueva y la lista de lo que lo
   mueve. Son las cinco piezas del punto 2, con cada factura y cada cuota por su nombre.
3. En el cierre de cada mes aparece «Reexpresar con la fuente nueva». Alex mira la lista y confirma con un clic. Queda
   guardado quién, cuándo, el motivo («cambio de fuente: facturas»), los números de antes y de después, y una huella
   nueva hecha con documentos.
4. Mientras Alex no confirme, el mes muestra el número nuevo con el rótulo «fuente nueva, sin confirmar: +X contra el
   cierre».
5. Desde la reexpresión, «cambió después del cierre» compara contra la reexpresión, no contra el cierre viejo.

Se descartó mostrar los meses cerrados con la fuente vieja y los abiertos con la nueva: el año mezclaría dos
definiciones y nada cuadraría con Odoo. La fase 3 parte de aquí: desde la reexpresión confirmada, un mes cerrado ya no
se mueve, y lo que llegue después entra como ajuste en el mes abierto.

### 9. DECISIONS que cambian y quién firma

Firma quiere decir que esa persona confirma la regla de dinero. Lo que es solo de cómo funciona Nexus lo aprueba Elías.

| Sección de DECISIONS (línea) | Qué cambia | Firma |
|---|---|---|
| *Nueva:* «Lo facturado y lo cobrado salen de las facturas» | La regla de esta fase: qué cuenta, en qué mes, las cuatro clases y que una cuota nunca suma. | Alex y Marco |
| «El reporte anual de equilibrio, y el tipo de cambio que sí existe (2026-08-17)» (2841) | La fuente de facturado y cobrado. La línea de `PARTNERSHIP_CUBRE_EL_PISO` (3021) pasa a `false`. | Alex y Marco (la de aliados ya está firmada: falta escribirla) |
| «Cobranza — nada sale de verde sin una firma (2026-09-12)» (3232) | Lo cobrado lo da la conciliación de Odoo, que ya hace una persona en Odoo, y el pago de Mercury. La firma en Nexus queda para lo que no viene de un banco. | Alex |
| «Cobranza — la factura tiene número desde que nace (2026-09-12)» (3260) | Una cuota con fecha de emisión sin factura en las copias deja de contar como facturada. | Alex |
| «Finanzas — la plata que no es venta tiene casillero (2026-09-12)» (3288) | Las facturas entre sociedades y en cero son «no es venta». | Alex |
| «El tipo de cambio del BCCR, día por día (2026-10-05)» (5337) y «Finanzas: el punto de equilibrio sin corte de año…» (19844) | La última tasa conocida vale también para el año siguiente. | Alex |
| «Planilla al día y "Usar el monto de la factura"» (5749) | La huella del cierre se arma con documentos. | Alex |
| «El libro financiero: lo pagado, las licencias revendidas…» (9560) y «Licencias y servicios separados…» (9844) | La parte de licencia se aplica a la factura, según el mes de la factura, y se muestra como línea propia. | Alex |
| «Lo pagado se cobra solo…» (10226) y «Lo pagado: por qué una factura pagada en Odoo seguía pendiente» (10288) | El puente sigue (para la cuota y el estado de cuenta), pero el reporte ya no depende de él. | Elías |
| *Nueva:* «La caja es el saldo de los bancos» | La caja es la suma de los saldos de cada cuenta, con su saldo de arranque. Lo que entró y salió explica cada saldo, con su clase. Los traslados propios se anulan; salen las licencias de HubSpot, los impuestos, Smart Agro y Flywheel. Una cuenta sin movimientos lo dice, no muestra cero. | Alex y Marco |
| *Nueva:* «Lo cobrado de un pago» | Un pago cuenta como cobrado solo si paga una factura de venta, por lo que entró y el día en que entró. Un pago entre empresas o cuentas propias no es cobrado. Lo que no calza queda «por asignar». Conciliar en Odoo no mueve lo cobrado. | Alex |
| «El banco de Odoo sin conciliar se revisa en Nexus (2026-10-26, U15)» (11206) | La copia guarda también lo conciliado, con la cuenta de la contrapartida, para explicar la caja. | Elías |
| «Comisiones de aliado: estimado, real de la factura y cero» (11141) | La factura a un aliado y su comisión cuentan una sola vez. La comisión cobrada es la línea del banco que la recibe: su monto y su día. | Alex |
| «Mercury: el día del pago cuando no hay depósito» (11340) | Ese día pasa a ser el día del cobro en el reporte. | Alex |
| «Lo que no cuadra, por documento» (11376) | La factura sin cuota ya cuenta: cambia el texto. Hay una lista nueva de cuotas con factura que no se encuentra. | Elías |
| «Cobranza — el estado de cuenta compartido» (15887) | El cliente ve sus facturas, no solo sus cuotas. | Alex |
| «Las sociedades de Smarteam y lo que se deben» (16028) | La empresa sale de la factura. Un pago a un tercero registrado contra la cuenta de transferencia no es un traslado. Un cliente que paga una factura de la LLC en una cuenta de CR (Multiquímica) deja una deuda entre las dos empresas. | Alex |
| «La caja y los pagos…» (16083) | La caja de hoy es el saldo de cada cuenta con sus movimientos, no una resta de registros. La caja futura suma las facturas por cobrar sin cuota. | Alex |
| «La carga de Customer Success y la rentabilidad por cuenta» (5929) y «Rentabilidad es de dirección…» (6010) | La rentabilidad lee los documentos. | Marco |

También cambian el GLOSSARY (facturado, cobrado, por facturar, amarrada) y el RUNBOOK (la copia de pagos de Odoo).

### 10. Los pasos de construcción

Cada paso es una rama con sus pruebas y se puede desplegar solo. Hasta el paso 8 nada cambia lo que se ve, salvo las
listas nuevas.

1. **Las dos reglas.** La tasa futura (con la última tasa antes del año) y `PARTNERSHIP_CUBRE_EL_PISO = false`, con su
   línea de DECISIONS. Es independiente del resto y se puede hacer primero.
2. **Los pagos de las facturas.**
   - Una tabla nueva, `PagoDeFactura`: documento, fuente, día, monto aplicado, moneda e id en Odoo o Mercury. Un pago que
     paga varias facturas es una fila por factura, con el mismo id de pago; una factura pagada en partes tiene una fila
     por parte. SQL aditivo con RLS.
   - La copia horaria de Odoo suma leer las conciliaciones de cada factura, reusando el camino de `fechasDePagoEnOdoo`
     pero guardando cada pago con su monto (hoy guarda solo el último día).
   - De Mercury se guarda el día del depósito que ya se busca.
   - Límite de este paso (13 dic): Mercury solo da el monto y el estado de la factura, así que un pago en partes no se
     lee. INV-30 e INV-36 quedan como un pago entero en el día en que la factura quedó pagada hasta el reparto de los
     depósitos entre las facturas (paso 3). En Odoo cada parte es su conciliación y sí se lee.
   - Un pago de una factura que no es venta (entre sociedades, en cero) se guarda, pero no es cobrado (regla 1).
   - La primera carga, octubre de 2025 a hoy, la hace la misma copia, sola. No es un script.
3. **Los bancos, completos** (para la caja y para las reglas 1 a 3).
   - La copia del banco de Odoo guarda todas las líneas de BAC y de las VISA, conciliadas o no, con la cuenta contable
     de su contrapartida. Hoy guarda solo lo que ve sin conciliar.
   - Cada línea de banco y cada movimiento de Mercury lleva una clase: pago de cliente, comisión de aliado, traslado
     propio, otra empresa propia, licencia de HubSpot, impuesto, gasto, Smart Agro o por confirmar. Nexus la propone;
     una persona confirma lo dudoso en «Movimientos por confirmar».
   - Un depósito que paga facturas se reparte entre ellas; uno que no calza queda en «Pagos por asignar» (Multiquímica,
     4 de diciembre).
   - El saldo de arranque de cada cuenta (al 1 de enero de 2026) lo carga Alex en la pantalla que ya existe para los
     saldos a mano.
   - BCR colones y la «Cuenta en dólares»: sus movimientos entran como Alex decida (pregunta 11). Mientras tanto, la
     cuenta muestra su saldo y «movimientos: no disponibles».
4. **La clase de cada factura.**
   - La función `clasificarFactura`, pura y con pruebas.
   - Una tabla nueva para lo que confirma una persona.
   - La lista «Facturas por confirmar» en Finanzas › Pendientes. De enero a marzo sigue mostrando las del año que se
     cierra, para que Alex confirme lo de diciembre antes de cerrar el año.
   - Los contratos de licencia son los mismos que usa el punto de equilibrio: los de las propuestas ganadas primero y
     después la carga a mano. Medido el 13 de diciembre: hoy ninguna propuesta cambia la clase de una factura.
   - En la copia de Odoo una nota de crédito no está amarrada a su factura, así que se clasifica sola. Hoy las tres notas
     de clientes con factura de comisión (Fruitpoint: FAC/2026/0239, FAC/2026/0240 y NC/2026/0008) quedan por confirmar.
     Si alguna vez una nota de una comisión sale «servicio», tiene que verla el invariante «toda factura cuenta una
     vez» (paso 7). Ese invariante es INV67 desde el 13 dic, y mira el número: una nota sin número que nombre su factura
     (FAC/2026/0239) no la ve. Para esas está la propuesta «Comisión» en el primer botón.
5. **Una sola función de documentos, y la caja.**
   - `documentosDelAnio`, en `lib/finanzas/`, devuelve por mes lo facturado por clase, lo cobrado (de `PagoDeFactura`),
     el saldo por cobrar, lo pagado sin fecha y lo pagado sin conciliar. Es la única que lee facturas para el reporte, la
     meta, la huella, la rentabilidad y el Excel.
   - Medido el 13 de diciembre en solo lectura: lo facturado de 2026 reproduce la tabla del punto 2 mes por mes, con las
     licencias en US$269.679 y lo que no es venta en US$23.387. Octubre suma US$6.000 más: FAC/2026/0370, a HubSpot,
     está por confirmar y cuenta como servicio hasta que una persona la confirme. Por confirmar quedan 24 facturas y 5
     notas de crédito.
   - `cajaDelAnio` devuelve, por cuenta y por mes, el saldo de arranque, lo que entró y salió por clase, el saldo al
     cierre y lo que falta para cuadrar con el saldo real.
6. **«Antes y después» en el punto de equilibrio.** En solo lectura, con cada factura o cuota por su nombre:
   - lo facturado y lo cobrado: dos columnas por mes y las cinco piezas de la diferencia. Es la tabla del punto 2 en
     vivo;
   - la caja: la de hoy, la de los bancos y las partes de la diferencia, como la tabla del punto 4.
   Alex lo revisa antes del cambio.
   - Hecho el 13 de diciembre (tanda D), sin la caja, que espera el paso 3. Medido en solo lectura: lo facturado de 2026
     es US$471.633 hoy y US$519.349 con las facturas (+47.716): cuotas sin factura −75.958, facturas sin cuota
     +116.800, lo que cambia de mes ∓152.736 y montos distintos +6.875. El redondeo contra el reporte de hoy da cero en
     todos los meses.
   - Lo cobrado con facturas sale en cero en todos los meses hasta que la copia de los pagos (paso 2) corra en
     producción. Lo pagado sin fecha se cuenta en la proporción de la factura que es venta (sin las licencias cuando el
     reporte las saca) y va en su columna, fuera de la diferencia.
7. **Las listas que preparan el cambio.**
   - «Cobros sin factura»: las 35, con su propuesta.
   - «Cuotas con factura que no encuentro».
   - «Movimientos por confirmar», «Pagos por asignar» y «Pagadas sin conciliar».
   - «Pagos retenidos» (decidido el 13 dic con el principio de Elías): cuando el freno de la copia de los pagos retiene
     un lote (muchos pagos dejaron de venir de golpe), Alex ve las facturas retenidas y confirma con un clic «deshacer
     estos pagos» o «dejarlos vigentes», con quién y cuándo. Mientras tanto quedan vigentes e INV66 avisa. Sin script.
   - La reexpresión de los meses cerrados (punto 8), con su tabla y su pantalla.
   - Hecho el 13 de diciembre (tanda D):
     - «Cobros sin factura» y «Cuotas con factura que no encuentro» son una sola lista en Pendientes, con el porqué de
       cada una. Medido: 40 cuotas de 2026 por US$75.958: 36 sin número (35 cobradas y una por cobrar) y 4 con un número que no está en Odoo
       ni en Mercury (`INVOICE NO.INV-48`, `IINV-78`…). La propuesta es la factura de la misma cuenta y moneda con el
       número anotado adentro, o con el monto (sin o con IVA, ±US$1) más cercano en fecha; con un empate no propone.
       El número anotado se propone antes que el monto, así una cuota sin número no le quita a otra la factura que esa
       nombra. Una factura propuesta va a una sola cuota, pero a mano se puede elegir también una que ya anota otra
       cuota (una factura puede cubrir varias). «Amarrar» pasa por el único escritor del número (`cambiarEstadoCobroTx`,
       con la cuota bloqueada) y responde 409 si la cuota cambió de número desde que se abrió la lista. «No tiene factura» es una tabla propia (`CuotaSinFactura`, append-only),
       porque la marca vieja `sinNumeroFacturaMotivo` quiere decir «no tengo el número»; solo se marca una cuota que
       cuenta (cobrada, emitida o con número), que ya frena la papelera.
     - «Pagos retenidos»: la copia marca con `retenidoEn` lo que el freno retiene, y cada lote (la fuente y la hora en que
       se retuvo) se decide por separado. Lo decide dirección (la ruta pide `guardSupervisionFinanzas`); quien edita
       Cobranza ve la lista sin los botones. «Dejarlos vigentes» (`mantenerVigente`) protege el pago mientras su factura
       no traiga ningún pago: si trae otro (la conciliación rehecha con otro id), el viejo se deshace como siempre, y la
       marca se apaga si la fuente lo vuelve a dar. «Deshacer estos pagos» los deja DESHECHO. Cada decisión es una fila
       de `DecisionDePagoRetenido` (append-only, con quién y cuándo), y un «dejarlos vigentes» equivocado se deshace
       después desde lo decidido («Deshacerlos») sin borrar la firma de quien los dejó vigentes. Un lote con pagos
       todavía mantenidos se sigue listando pasados los 30 días. INV66 dice dónde está el clic.
     - La reexpresión: en el cierre de cada mes cerrado, «Con la fuente nueva» muestra al cerrar, hoy y con facturas,
       con las cinco piezas, y «Reexpresar con la fuente nueva» guarda una fila en `ReexpresionDelMes` con el antes, el
       después, la huella con documentos, quién y cuándo. Nunca toca `CierreMes.numeros`. No se puede confirmar hasta
       que las copias de los pagos de Odoo y de Mercury terminaron bien una vez: antes, lo cobrado con facturas sale en
       cero. Que el aviso de «cambió después del cierre» compare contra la reexpresión es del paso 8.
     - Quedan para después: «Movimientos por confirmar» y «Pagos por asignar» (necesitan el paso 3) y «Pagadas sin
       conciliar».
     - SQL: `scripts/sql/2026-12-13-listas-del-cambio.sql`, antes del deploy.
8. **El cambio.**
   - Una decisión nueva en la página (`DecisionFinanzas`, «fuente del facturado» = FACTURAS), firmada por Alex.
   - Con ella, el reporte, la proyección, por facturar, la caja, la meta, la huella y la rentabilidad leen de las
     funciones del paso 5.
   - Si algo sale mal, Alex vuelve a CUOTAS con el mismo clic, sin deploy.
   - **Hecho en la tanda E (13 dic, rama `claude/finanzas-fase-1`), en parte.** El clic está (`fuente-del-facturado`, en
     la barra debajo del título del punto de equilibrio; sin fila, CUOTAS; pasar a FACTURAS pide las dos copias de los
     pagos al día, como la reexpresión) y con él cambian, desde 2026, el reporte (lo facturado, lo cobrado y lo por
     cobrar, con la regla de la columna «con facturas»; lo vencido con la regla de Cobranza, la fecha de la factura más
     el crédito de la cuenta), la huella de los meses que se cierren desde ese día (`numeros.fuente`, con las comisiones
     confirmadas) y la rentabilidad que lee el reporte. Una cuota programada cuyo número ya está en Odoo o Mercury sale
     de lo por facturar. El antes y después y la reexpresión siguen comparando contra las cuotas. Con las facturas,
     «Cambió después del cierre» se mide contra la última reexpresión; con las cuotas, contra el cierre. «Lo que no
     cuadra» deja de pedir que se sume lo que ya está en los números (lo facturado en Odoo sin cuenta, lo de Mercury sin
     emparejar, los cobros sin fecha) y un mes cerrado con las facturas no ofrece reexpresar. Con las cuotas, el reporte
     y el antes y después dan lo mismo que en 78477d1e byte a byte (2026 en dólares y colones, 2027), medido en solo
     lectura. Lo pagado sin el
     día del pago no entra en lo cobrado y la barra lo dice: medido el 13 dic, US$60.375 de 2026. **Quedan con las
     cuotas, por decisión de Elías** («las cuotas quedan solo para lo que esperamos facturar»): lo por facturar y la
     proyección; la caja espera a Alex (paso 3). «La cobranza, en cada moneda» sale en la moneda del reporte (la tarjeta
     lo dice). RUNBOOK › «La fuente de lo facturado».
   - **Hecho en la tanda F (13 dic, rama `claude/finanzas-fase-1`).** Con el mismo clic, la meta, la rentabilidad por
     cliente y el Excel para Finanzas leen las facturas (`cargarFacturadoPorAnio`, la misma regla y la misma tasa del
     mes que el reporte). Medido el 13 dic en solo lectura:
     - la meta: lo de Odoo y Mercury de 2026 da US$519.349, lo mismo que lo facturado del reporte (diferencia 0). Baja de
       US$815.119 porque deja afuera las licencias (US$269.679, no cuentan), lo que no es venta (US$23.387) y las
       facturas de comisiones (US$2.703). 2025, la base de la meta de 2027, pasa de US$148.401 a US$114.651 (US$33.750
       de licencias) y el crecimiento pedido, de 1450 % a 1906 %. 2021, 2022 y 2024 no cambian. Las comisiones de
       aliados siguen la regla del reporte (una estimación cuenta solo si ya se cobró) y difieren en US$10 de las del
       reporte (US$210.008 contra US$210.018): las 6 comisiones en colones de 2026 (₡1,89 M) van con la tasa del mes en
       la meta y con la del día en el reporte;
     - la rentabilidad de septiembre a noviembre: las cuentas suman US$176.468 con las facturas (US$295.590 con las
       cuotas, que cuentan la cuota entera con las licencias); con los US$16.633 de 12 facturas que no son de ninguna
       cuenta, da lo facturado del reporte en esos meses (US$193.101). Esos tres meses tienen foto: no cambian hasta
       volver a tomarla;
     - lo cobrado en 2026 por facturas de 2025: US$9.492 (7 facturas, todo servicio; 8.017 en enero). Con las cuotas, el
       reporte no muestra nada aparte hoy (`cobradoDeAniosAnteriores` vacío);
     - el Excel con `--fuente facturas`: la hoja 6 da US$519.349 facturado y US$344.711 cobrado; el pie de la hoja 1
       difiere de sus líneas en 8 meses por las facturas reversadas y sus notas en meses distintos (la hoja no suma
       ninguna de las dos; las líneas cuentan cada una en su mes);
     - con las cuotas, la meta y la rentabilidad (enero a noviembre de 2026, y octubre y noviembre de 2025) dan lo mismo
       que el código de main, cuenta por cuenta. Con las facturas, el año da US$462.268 en las cuentas y US$30.286 en 27
       facturas que no son de ninguna (US$492.554, lo facturado de enero a noviembre); una cuenta queda en negativo en el
       año (US$550, una nota de crédito). La rentabilidad del año y la meta tardan unos 5 s cada una.
     - **Trae un SQL**: `2026-12-13-foto-del-margen-con-facturas.sql`, la regla de la foto del margen que acepta «Facturas».
       Va antes del clic (no antes del deploy): sin él, la foto del mes falla con la fuente en las facturas. La columna de
       Rentabilidad y la lectura con IA dicen «Facturado» y «facturó» con las facturas.
9. **El resto de lo que lo usa.**
   - El estado de cuenta.
   - Los textos de «Lo que no cuadra».
   - La hoja 6 del Excel (y se borran sus notas).
   - El Excel de conciliación (`lib/cobranza/libro/facturas-sin-cobro.ts`) tiene su propia regla de «no es venta». Pasa a
     usar `clasificarFactura` con lo confirmado: hoy FAC/2026/0370 a HubSpot sale «no es venta» ahí y «por confirmar» en
     Pendientes, y lo que Alex confirma con el clic no llega al Excel.
   - Las sociedades por factura.
10. **Los documentos.** DECISIONS (punto 9), GLOSSARY y RUNBOOK.

### 11. Las pruebas

- **Clasificar** (`clasificarFactura`): cada clase. La factura de un aliado con su comisión. Una sin cuenta queda por
  confirmar. Lo confirmado por una persona gana sobre la propuesta.
- **Los documentos del mes:**
  - la nota de crédito resta en su mes;
  - una anulada con su nota en el mismo mes da cero;
  - las de colones van con la tasa de su mes;
  - todo va sin IVA;
  - las facturas desaparecidas de la copia y las anuladas de Mercury no cuentan;
  - un pago en dos partes cuenta en dos meses;
  - una factura de 2025 pagada en 2026 es cobrado de 2026;
  - una pagada sin fecha no se inventa un mes.
- **Nada dos veces:**
  - una factura con cuota cuenta una vez;
  - una cuota sin factura no suma;
  - las facturas entre sociedades no cuentan;
  - la meta y el reporte dan lo mismo;
  - la proyección no cuenta la cuota amarrada y sí el saldo de la factura.
- **Las dos reglas:** 2027 usa la última tasa de 2026 y el piso no pierde costos; el valor por defecto de aliados con su
  centinela contra DECISIONS.
- **Las tres reglas de lo cobrado:**
  - un depósito de una empresa propia no es cobrado, y un pago a HubSpot registrado contra la cuenta de transferencia no
    es un traslado;
  - el pago de una factura entre sociedades no es cobrado;
  - un depósito que paga dos facturas se reparte, y la comisión del banco va a gasto financiero;
  - un depósito sin factura que calce queda por asignar y no suma a lo cobrado;
  - una factura pagada en partes cuenta lo que entró y deja el resto por cobrar;
  - conciliar en Odoo una factura `in_payment` no mueve ningún mes;
  - una comisión de aliado cuenta por el monto y el día de su línea de banco.
- **La caja:**
  - el saldo de cada cuenta es su arranque más sus movimientos, y Mercury reproduce el saldo de cada día;
  - un traslado entre dos cuentas propias suma cero en el total;
  - una cuenta sin movimientos se muestra como tal, nunca en cero;
  - lo que no tiene clase queda por confirmar y se ve en el total.
- **Meses cerrados:** reexpresar no toca `CierreMes.numeros`; la huella nueva se compara contra la reexpresión.
- **Fijas nuevas:** el mundo `fx-` suma facturas, notas y pagos, y se hace una fija nueva del reporte con documentos. Las
  fijas que ya existen no se regeneran.
- **Integración** (`nexus_test`): la función de documentos con filas reales, y que el clic de Alex cambie la fuente en
  todas las pantallas a la vez.
- **`check:invariants`:** uno nuevo, «toda factura de 2026 cuenta una sola vez y tiene clase o está por confirmar».

### 12. Cómo se verifica en producción

Después del deploy y antes del clic de Alex, todo en solo lectura:

1. «Antes y después» reproduce la tabla del punto 2 con menos de US$100 de diferencia por mes, salvo lo que haya entrado
   después del 13 de diciembre (y lo que eso explique).
2. Lo facturado por mes (servicio + licencias + comisiones con factura + no es venta aparte) es igual a la hoja 1 del
   Excel de Finanzas.
3. Lo cobrado por mes es igual a los pagos de Odoo y Mercury de la hoja 2, sin los cobros de Nexus que no tienen factura.
4. Las facturas de Electrocaribe de septiembre y noviembre aparecen, y también McCann FAC/2026/0375 en octubre.
5. La meta del año da lo mismo que el reporte.
6. El piso de 2027 sale en unos US$33.773.
7. «Pagadas sin fecha» de 2026 está vacía (o cada una tiene su porqué).
8. `CierreMes.numeros` de enero a noviembre está igual que antes del deploy.
9. La caja de Mercury da, para cada día desde el 13 de noviembre, el saldo que dice Mercury (medido hoy: cuadra el 30 de
   noviembre y el 8 de diciembre).
10. Con los saldos de arranque que cargue Alex, la caja de BAC dólares y BAC colones desde el 25 de octubre cuadra con el
    saldo que él carga, con menos de US$100 de diferencia o con la diferencia explicada.
11. Los US$3.380 de Multiquímica del 4 de diciembre aparecen en «Pagos por asignar», y los pagos a HubSpot del 13 de
    noviembre como licencias, no como traslado.

Después del clic de Alex:

- el punto de equilibrio, la meta, la caja y Pendientes muestran los números nuevos;
- `check:invariants` en verde;
- Alex reexpresa los meses cerrados, uno por uno o todos juntos.

### 13. Cómo sabemos que funcionó: tres números, medidos hoy

Los dos primeros los mueve la fase 2 y el tercero la fase 3. Se miden ahora como línea de base, con la regla de este
plan.

**1 · Facturas de clientes sin cuota, por mes de factura.** Las que hoy siguen sin cuota, sin aliados, entre sociedades,
anuladas ni en cero. La lista de «Lo que no cuadra» cuenta con otras reglas (66 el 12 de diciembre).

| Mes | Ene | Feb | Mar | Abr | May | Jun | Jul | Ago | Sep | Oct | Nov | Dic (al 13) |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Facturas | 3 | 6 | 6 | 2 | 4 | 5 | 4 | 0 | 5 | 11 | 13 | 4 |
| US$ (servicio) | 3.395 | 12.302 | 12.848 | 3.330 | 4.789 | 13.834 | 10.288 | 0 | 3.883 | 31.058 | 28.318 | 4.466 |

En total son 63 facturas por US$128.511. La meta es que ninguna factura pase 7 días sin cuota.

**2 · Ventas ganadas con más de 7 días sin plan, por mes de cierre.** Nexus no amarra una venta a su plan (no hay ese
vínculo), así que se midió con una aproximación: un plan de la misma empresa creado desde 30 días antes del cierre. De
enero a julio todas llegaron tarde: sus planes se cargaron después, sobre todo con la carga del histórico de julio.
Diciembre va a la mitad.

| Mes | Ene | Feb | Mar | Abr | May | Jun | Jul | Ago | Sep | Oct | Nov | Dic |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Ventas | 14 | 12 | 8 | 8 | 17 | 10 | 8 | 5 | 14 | 13 | 7 | 2 |
| Con más de 7 días sin plan | 14 | 12 | 8 | 8 | 17 | 10 | 8 | 4 | 5 | 10 | 6 | 1 |
| Todavía sin plan | 12 | 11 | 7 | 6 | 12 | 6 | 3 | 1 | 5 | 5 | 6 | 1 |

Septiembre fue el mejor mes: 9 de 14 a tiempo. La meta es cero con más de 7 días.

**3 · Cambios en meses cerrados, por mes.** Filas que entraron o cambiaron después del cierre con fecha de ese mes. La
diferencia en dinero de cada mes está en la pregunta 6 del informe: en facturas cambiaron 9 de 11 meses y en gastos, 10
de 11.

| Mes cerrado | Cerrado el | Números de factura anotados | Cuotas facturadas | Comisiones de aliados | Cobros confirmados (US$) | Planilla | Total |
|---|---|---|---|---|---|---|---|
| Enero | 16 oct | 4 | 0 | 1 | 0 | 0 | 5 |
| Febrero | 16 oct | 4 | 0 | 0 | 0 | 0 | 4 |
| Marzo | 16 oct | 7 | 1 | 2 | 5 (3.950) | 0 | 15 |
| Abril | 16 oct | 7 | 0 | 0 | 0 | 0 | 7 |
| Mayo | 16 oct | 8 | 0 | 0 | 1 (510) | 0 | 9 |
| Junio | 16 oct | 8 | 2 | 3 | 0 | 0 | 13 |
| Julio | 16 oct | 6 | 1 | 0 | 0 | 0 | 7 |
| Agosto | 16 oct | 1 | 0 | 0 | 4 (3.896) | 0 | 5 |
| Septiembre | 16 oct | 8 | 1 | 1 | 2 (1.880) | 0 | 12 |
| Octubre | 9 nov | 4 | 4 | 4 | 5 (33.477) | 1 | 18 |
| Noviembre | 8 dic | 3 | 2 | 2 | 0 | 0 | 7 |

Ningún gasto puntual ni egreso se creó después del cierre con fecha de un mes cerrado. Los cambios de gasto del informe
vienen de editar o recalcular lo que ya estaba (por ejemplo, un costo fijo o el tipo de cambio); no se separó cuál. La meta es cero: lo nuevo entra como
ajuste en el mes abierto.

**Para volver a medirlos:** `npx tsx scripts/medir-finanzas-sin-diferencias.ts` (solo lectura). La regla del script es
la de la clase de cada factura y un plan por venta, así que no da exactamente la línea de base de arriba: medido el
13 dic con el script, 61 facturas sin cuota por US$131.807 (60 con más de 7 días, 16 de clientes sin cuenta en Nexus);
104 ventas con más de 7 días sin plan y 57 todavía sin plan; y los cambios en meses cerrados iguales a la tabla, salvo
una comisión más en julio y otra en noviembre.

**La señal propia de la fase 1:** el facturado de cada mes de 2026 es igual a la hoja 1 del Excel, la meta es igual al
reporte, no hay ninguna factura de 2026 sin contar ni pagada sin fecha, y la caja de Nexus es la suma de los saldos de
los bancos. Hoy: US$319.334 contra US$147.082.

### 14. Preguntas que solo pueden contestar Alex o Marco

**Para Alex:**

1. **Los cobros sin factura.** Las 25 cuotas cobradas sin número para las que Nexus no encuentra factura suman US$59.708
   (sobre todo de enero a marzo y julio: Grupo Inve, Teamnet, Real Shipping, ALFA+, Corrugando, Ecoquintas, TEC · AE).
   ¿Tienen factura? ¿En qué sistema? Si no la tienen, ¿cuentan como cobrado sin factura?
2. **Las notas de crédito.** ¿Restan en su mes, como en la contabilidad (la propuesta), o en el mes de la factura que
   anulan? En su mes, una nota nueva no mueve un mes cerrado.
3. **ACCCSA.** Una factura de US$2.100 anulada (FAC/2026/0205) y tres notas de crédito de US$2.100 (FAC/2026/0245,
   NC/2026/0003 y NC/2026/0004). ¿Son tres rebajas o una sola? Hoy restan US$6.300 por una factura de US$2.100.
4. **La factura a HubSpot.** FAC/2026/0370 (US$6.000, pagada en parte): ¿es parte de la comisión de HubSpot que ya está
   en Comisiones de aliados, o es otra cosa?
5. **Facturas más grandes que su cuota.** Fundauna FAC/2026/0412 (unos US$5.168 contra US$2.328) y Blue Sat
   FAC/2026/0400 y 0401 (US$950 contra US$700): ¿la factura incluye algo que la cuota no tiene?
6. **Mercury sin depósito.** Cuando no se encuentra el depósito, ¿vale como día del cobro el día en que Nexus vio la
   factura pagada?
7. **El estado de cuenta.** ¿El cliente ve todas sus facturas, también las que no tienen cuota? ¿Y una factura cuya
   cuenta todavía no está confirmada?
8. **Las facturas sin cuenta.** Para las 23 facturas a clientes que no existen en Nexus (US$29.268): ¿se crea la cuenta
   o quedan como «servicio sin cuenta»?
9. **La reexpresión.** ¿Prefieres confirmar los meses cerrados uno por uno o todos juntos?
10. **Las cuentas y sus saldos.** ¿Cuál era el saldo de cada cuenta al 1 de enero de 2026 (o al 31 de diciembre de 2025),
    y cuál el 8 de diciembre? ¿La «Cuenta en dólares» es la del BCR? ¿En qué cuenta está el ahorro? ¿Qué son las
    cuentas ••3383 (₡11.000.000 el 30 de noviembre), …462944, …484085 y …330763, que Odoo registra como traslados
    propios? ¿Hay alguna cuenta que no esté entre las siete de Nexus?
11. **El BCR.** No es un diario de Odoo y Nexus no ve sus movimientos. ¿Se puede sumar como diario en Odoo, o prefieres
    subir su extracto del mes? Sin eso, la mitad de la caja no se puede explicar.
12. **El dinero propio en Mercury.** Las 8 entradas a nombre de «SMARTEAM CONSULT» (US$53.562; la más grande, US$26.678
    el 29 de enero), ¿son traslados de otra cuenta de la LLC o pagos de clientes? Y las salidas a Wells Fargo (US$78.232
    de julio a noviembre) y a Deel (US$78.317 de enero a julio), ¿son la planilla?
13. **Flywheel.** CR le pasó US$47.077 y ₡545.000 en 2026 como cuenta por cobrar (US$28.300 el 5 de enero). ¿Es un
    préstamo que vuelve o un gasto de Smarteam? ¿Flywheel tiene cuentas que deban entrar a la caja?
14. **Multiquímica.** ¿A qué factura van los US$3.380 del 4 de diciembre? ¿Y por qué paga facturas de la LLC en el BAC
    de CR?
15. **HubSpot.** Los cargos de HubSpot en Mercury (US$44.790 de enero a noviembre, 35.457 en marzo), ¿son licencias
    revendidas o la suscripción propia? ¿Desde qué cuenta se pagaron las licencias de kölbi antes de octubre? Los dos
    pagos del 13 de noviembre (US$6.556,50 y US$2.160), ¿por qué están contra la cuenta de transferencia? Y la comisión
    de noviembre, ¿vale lo del banco (US$52.684,30, el 12) o lo anotado (US$53.060,02, el 15)?
16. **Lo pagado sin conciliar.** Las 5 facturas pagadas sin conciliar (US$13.721, de enero a agosto), ¿por qué siguen
    así? ¿Entraron al BCR? Y los saldos chicos de las 4 pagadas en parte, ¿son comisiones o retenciones del banco que se
    cierran como gasto?
17. **ACCCSA y Flywheel.** El contrato de ACCCSA está a nombre de Flywheel Centroamérica, y sus facturas de 2026
    salieron por Odoo (CR Smarteam) y 5 por Mercury (la LLC). Nexus las atribuye así, por la factura: la cuenta de
    cobro de ACCCSA volvió a CR Smarteam el 13 de diciembre. ¿Flywheel factura por su cuenta? Si es así, ¿desde dónde,
    para que Nexus copie esas facturas como una fuente más?

**Para Marco:**

1. **La meta del año.** ¿Se mide con las licencias revendidas o solo con servicio? Hoy suma la factura entera y además
   las facturas entre sociedades (US$23.387).
2. **La rentabilidad por cliente.** ¿Con lo facturado o con lo cobrado?
3. **Comisiones de vendedores.** Siguen saliendo del cobro de las cuotas en la fase 1. ¿Una factura sin cuota que se
   cobra debe generar comisión? Hoy no la genera.

**Para los dos:** la firma de las reglas nuevas: «lo facturado y lo cobrado salen de las facturas» y «la caja es el
saldo de los bancos».

---

## Fase 2 — Que nada nazca sin su cobro (esqueleto)

Cada venta propone su plan de cobro, con aviso a Alex a los 7 días y la lista de líderes a los 15. Cada factura sin
cuota propone su arreglo. Lo recurrente pasa a suscripción en tres tipos: implementación recurrente, hosting web y
smartflows. Las licencias no cuentan como recurrente.

**Las salidas de la propuesta de cobro** (de Elías, 13 de diciembre). Toda venta termina en una de seis, y ninguna queda
sin salida:

1. se cobra en 2026;
2. se cobra en 2027, con sus meses;
3. se cobra bajo otra cuenta del mismo cliente, y dice cuál. Ejemplo: el RevOps de FACO de US$24.000 hoy aparece sin
   cobro, pero se cobra en la cuenta FACO · Honda;
4. es licencia;
5. no genera cobro, con su razón;
6. está en disputa.

**Servicio y licencia desde las líneas de la venta en HubSpot.** Cuando el negocio de HubSpot tiene líneas de detalle
(line items), la propuesta las usa para separar servicio y licencia. Hoy Nexus **no las copia**: el schema no tiene una
tabla de líneas. Solo existe una ruta que las lee en vivo de HubSpot (`app/api/clients/[id]/deal-line-items/route.ts`),
y ninguna pantalla la llama (búsqueda en `app`, `components`, `lib` y `hooks`). Habría que traerlas: una copia de las
líneas de cada negocio ganado (nombre, SKU, cantidad, precio y monto), junto a la venta. Un negocio sin líneas queda como
hoy: una persona dice qué parte es licencia.

La salida 3 ya tiene su primera pieza: «ventas sin cobro» mide una empresa con sus unidades entera (521080f9, sin
desplegar), y con eso el RevOps de FACO deja de salir sin cobro. Si Alex responde que Flywheel factura por su cuenta
(pregunta 17), la propuesta de cobro tiene que poder decir además «se cobra en Flywheel», y las facturas de Flywheel
entran como una fuente más: hoy Flywheel no tiene empresa en Odoo. Mientras tanto ACCCSA cobra por CR Smarteam y la
empresa sale de la factura.

## Fase 3 — Que un mes cerrado no se mueva (esqueleto)

Un mes cerrado no cambia: lo nuevo entra como ajuste en el mes abierto, y Alex también confirma el ingreso al cerrar.
Una alerta no se cierra sin una acción. Una página muestra las reglas de dinero, firmadas y sin firmar.
