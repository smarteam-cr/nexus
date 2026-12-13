# Plan: que Finanzas deje de tener diferencias

*Plan escrito el 13 de diciembre de 2026 solo leyendo: no se cambió nada en Nexus, en producción, en Odoo, en Mercury
ni en HubSpot. Los números salen de consultas a la base de producción hechas ese día en modo solo lectura y del código
de `main` (commit b717e297). Sigue al informe [Por qué Finanzas no cuadra](por-que-finanzas-no-cuadra.md). Montos en
dólares, redondeados. No hay salarios por persona.*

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
  su mes.
- **Octubre y noviembre dan más**: son facturas sin cuota que se pagaron (US$3.497 y US$17.714) y que hoy no son cobrado
  de nadie.

**Conclusión:** lo cobrado con facturas solo es verdad si Nexus trae de Odoo el día de cada pago y, de Mercury, el del
depósito. Es el primer paso de la construcción. Ya existe el lector: `lib/cobranza/odoo/fechas-de-pago.ts` sigue la
conciliación hasta la línea del pago, pero hoy se usa solo a pedido y guarda el último día, no cada pago. Mientras falte
la fecha, la factura pagada aparece en «pagadas sin fecha». No se le inventa un mes.

### 4. Cómo se clasifica cada factura

En la copia no hay líneas de producto: una factura no dice sola si es servicio, licencia o comisión. El detalle se puede
leer de Odoo a pedido, y el código dice expresamente que no se clasifica solo (`lib/cobranza/detalle-de-factura.ts`). Por
eso la clase sale de lo que Nexus ya sabe de la cuenta. Así quedan las 283 facturas de 2026 (sin contar notas de
crédito):

| Clase | Cuándo lo decide Nexus solo | 2026 |
|---|---|---|
| **No es venta: entre sociedades** | El cliente es una empresa de Smarteam. | 2 facturas: INV-81 (US$15.000) y FAC/2026/0385 (US$8.387) |
| **No es venta: en cero** | Monto cero. | 1: FAC/2026/0393 de Cemaco |
| **Comisión de aliado** | El número de la factura está en una comisión de aliado (`ComisionPartner.facturaAliado`). Cuenta una vez, como comisión. | 3: FAC/2026/0222 Fruitpoint, INV-88 Duorentan y FAC/2026/0411 Alpiña |
| **Servicio + licencia** | La cuenta tiene un contrato de licencia vigente en el mes de la factura y en su moneda. Se parte con la proporción del contrato. | 22: Publimark y McCann (kölbi) |
| **Servicio** | La factura tiene cuenta y la cuenta no tiene contrato de licencia. | 231 |
| **Por confirmar** | Todo lo demás. | 24 |

Las 24 por confirmar son de dos tipos:

- **23 facturas sin cuenta en Nexus, por US$29.268.** Son de clientes que no existen en Nexus: Atom Chat, Insider
  Digital, Navis, Agrikova, Finca Muelle, CTA, Carrillo, B B Consultores, entre otros.
- **1 factura a HubSpot, Inc.** (FAC/2026/0370, US$6.000, pagada en parte) que no está amarrada a ninguna comisión.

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

### 5. Qué pasa con lo que hoy depende de la cuota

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
| **Cierre y huella** | La huella de «facturas» son las cuotas con emisión, por el monto entero. | Los documentos del mes (ver el punto 7). |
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

### 6. Las dos reglas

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

### 7. Los meses cerrados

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

### 8. DECISIONS que cambian y quién firma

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
| «Comisiones de aliado: estimado, real de la factura y cero» (11141) | La factura a un aliado y su comisión cuentan una sola vez. | Alex |
| «Mercury: el día del pago cuando no hay depósito» (11340) | Ese día pasa a ser el día del cobro en el reporte. | Alex |
| «Lo que no cuadra, por documento» (11376) | La factura sin cuota ya cuenta: cambia el texto. Hay una lista nueva de cuotas con factura que no se encuentra. | Elías |
| «Cobranza — el estado de cuenta compartido» (15887) | El cliente ve sus facturas, no solo sus cuotas. | Alex |
| «Las sociedades de Smarteam y lo que se deben» (16028) | La empresa sale de la factura. | Alex |
| «La caja y los pagos…» (16083) | La caja futura suma las facturas por cobrar sin cuota. | Alex |
| «La carga de Customer Success y la rentabilidad por cuenta» (5929) y «Rentabilidad es de dirección…» (6010) | La rentabilidad lee los documentos. | Marco |

También cambian el GLOSSARY (facturado, cobrado, por facturar, amarrada) y el RUNBOOK (la copia de pagos de Odoo).

### 9. Los pasos de construcción

Cada paso es una rama con sus pruebas y se puede desplegar solo. Hasta el paso 7 nada cambia lo que se ve, salvo las
listas nuevas.

1. **Las dos reglas.** La tasa futura (con la última tasa antes del año) y `PARTNERSHIP_CUBRE_EL_PISO = false`, con su
   línea de DECISIONS. Es independiente del resto y se puede hacer primero.
2. **Los pagos de las facturas.**
   - Una tabla nueva, `PagoDeFactura`: documento, fuente, día, monto, moneda e id en Odoo o Mercury. SQL aditivo con
     RLS.
   - La copia horaria de Odoo suma leer las conciliaciones de cada factura, reusando el camino de `fechasDePagoEnOdoo`
     pero guardando cada pago con su monto.
   - De Mercury se guarda el día del depósito que ya se busca.
   - La primera carga, octubre de 2025 a hoy, la hace la misma copia, sola. No es un script.
3. **La clase de cada factura.**
   - La función `clasificarFactura`, pura y con pruebas.
   - Una tabla nueva para lo que confirma una persona.
   - La lista «Facturas por confirmar» en Finanzas › Pendientes.
4. **Una sola función de documentos.** `documentosDelAnio`, en `lib/finanzas/`, devuelve por mes lo facturado por
   clase, lo cobrado (de `PagoDeFactura`), el saldo por cobrar y lo pagado sin fecha. Es la única que lee facturas para
   el reporte, la meta, la huella, la rentabilidad y el Excel.
5. **«Antes y después» en el punto de equilibrio.** Dos columnas por mes, en solo lectura, con las cinco piezas de la
   diferencia y cada factura o cuota por su nombre. Es la tabla del punto 2 en vivo, para que Alex la revise antes del
   cambio.
6. **Las listas que preparan el cambio.**
   - «Cobros sin factura»: las 35, con su propuesta.
   - «Cuotas con factura que no encuentro».
   - La reexpresión de los meses cerrados (punto 7), con su tabla y su pantalla.
7. **El cambio.**
   - Una decisión nueva en la página (`DecisionFinanzas`, «fuente del facturado» = FACTURAS), firmada por Alex.
   - Con ella, el reporte, la proyección, por facturar, la caja, la meta, la huella y la rentabilidad leen de la función
     del paso 4.
   - Si algo sale mal, Alex vuelve a CUOTAS con el mismo clic, sin deploy.
8. **El resto de lo que lo usa.**
   - El estado de cuenta.
   - Los textos de «Lo que no cuadra».
   - La hoja 6 del Excel (y se borran sus notas).
   - Las sociedades por factura.
9. **Los documentos.** DECISIONS (punto 8), GLOSSARY y RUNBOOK.

### 10. Las pruebas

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
- **Meses cerrados:** reexpresar no toca `CierreMes.numeros`; la huella nueva se compara contra la reexpresión.
- **Fijas nuevas:** el mundo `fx-` suma facturas, notas y pagos, y se hace una fija nueva del reporte con documentos. Las
  fijas que ya existen no se regeneran.
- **Integración** (`nexus_test`): la función de documentos con filas reales, y que el clic de Alex cambie la fuente en
  todas las pantallas a la vez.
- **`check:invariants`:** uno nuevo, «toda factura de 2026 cuenta una sola vez y tiene clase o está por confirmar».

### 11. Cómo se verifica en producción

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

Después del clic de Alex:

- el punto de equilibrio, la meta, la caja y Pendientes muestran los números nuevos;
- `check:invariants` en verde;
- Alex reexpresa los meses cerrados, uno por uno o todos juntos.

### 12. Cómo sabemos que funcionó: tres números, medidos hoy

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

**La señal propia de la fase 1:** el facturado de cada mes de 2026 es igual a la hoja 1 del Excel, la meta es igual al
reporte, y no hay ninguna factura de 2026 sin contar ni pagada sin fecha.

### 13. Preguntas que solo pueden contestar Alex o Marco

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

**Para Marco:**

1. **La meta del año.** ¿Se mide con las licencias revendidas o solo con servicio? Hoy suma la factura entera y además
   las facturas entre sociedades (US$23.387).
2. **La rentabilidad por cliente.** ¿Con lo facturado o con lo cobrado?
3. **Comisiones de vendedores.** Siguen saliendo del cobro de las cuotas en la fase 1. ¿Una factura sin cuota que se
   cobra debe generar comisión? Hoy no la genera.

**Para los dos:** la firma de la regla nueva, «lo facturado y lo cobrado salen de las facturas».

---

## Fase 2 — Que nada nazca sin su cobro (esqueleto)

Cada venta propone su plan de cobro, con aviso a Alex a los 7 días y la lista de líderes a los 15. Cada factura sin
cuota propone su arreglo. Lo recurrente pasa a suscripción en tres tipos: implementación recurrente, hosting web y
smartflows. Las licencias no cuentan como recurrente.

## Fase 3 — Que un mes cerrado no se mueva (esqueleto)

Un mes cerrado no cambia: lo nuevo entra como ajuste en el mes abierto, y Alex también confirma el ingreso al cerrar.
Una alerta no se cierra sin una acción. Una página muestra las reglas de dinero, firmadas y sin firmar.
