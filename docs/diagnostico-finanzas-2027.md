# Diagnóstico de Finanzas para el plan 2027

**12 de diciembre de 2026 · solo lectura.** No se cambió nada en Nexus, Odoo, Mercury ni HubSpot. Las medidas salen de
la base de producción en modo solo lectura y de las copias que Nexus guarda de Odoo, Mercury y HubSpot. Se pueden
repetir con `npx tsx scripts/diagnostico-finanzas-2027.ts`.

**Para qué:** Marco pidió un presupuesto para crecer 2X o 3X. Alex Arrieta necesita seis números confiables para
armarlo: lo facturado, lo cobrado, el gasto, el punto de equilibrio, el ingreso recurrente y las ventas sin plan de
cobro. Todo va en dólares, salvo donde dice otra cosa. Los colones se convierten con la tasa del BCCR del mes.

## En corto

- **2026 se puede usar, con arreglos.** Nexus tiene casi todo el año, pero le faltan cuotas por unos US$117.000
  facturados que no se cargaron (octubre y noviembre sobre todo) y US$265.000 de ventas ganadas sin plan de cobro.
- **2025 no está en Nexus.** La cobranza de Nexus empieza en enero de 2026 y el gasto también (la planilla, en
  diciembre de 2025). Los US$148.000 «facturados en 2025» salen de sumar Odoo y Mercury a mano, y esas dos fuentes no
  cubren el año entero. Para 2025 manda la contabilidad de Alex.
- **El piso de hoy es US$33.773 al mes. La proyección de 2027 que dice US$21.632 está mal:** 2027 todavía no tiene
  tipo de cambio y Nexus deja fuera todo lo que está en colones, entre eso cinco salarios. Se arregla con un cambio
  chico en Nexus.
- **La decisión que más pesa no es de datos.** Las comisiones de HubSpot fueron US$188.000 cobrados en 2026, cerca de
  un tercio de lo que entró. Hoy no cuentan para cubrir el piso, por decisión de Alex del 16 de octubre. Para un plan
  2X o 3X, Alex y Marco tienen que decir si esa plata financia el gasto fijo o no.

## 1 · Qué trae cada conexión

| Conexión | Qué trae | Desde cuándo | Qué tan completo | Funciona |
|---|---|---|---|---|
| **Odoo** (CR Smarteam, colones y dólares) | Facturas y notas de crédito publicadas, con su pago | La copia trae todo lo que tiene Odoo: 2021-06 a 2022-06, y de 2024-09 en adelante. **No hay nada entre julio de 2022 y agosto de 2024, ni entre diciembre de 2024 y marzo de 2025** | 2026: completo (201 facturas y 31 notas de crédito). 2025: 79 facturas, de abril a diciembre | Sí: 400 corridas desde el 14 de noviembre, ninguna falló. Última: ayer a las 7 p. m. |
| **Mercury** (Smarteam LLC, dólares) | Facturas, clientes y movimientos de 4 cuentas | Facturas desde noviembre de 2025. Movimientos: la cuenta principal desde noviembre de 2025, la operativa desde enero de 2026 | Completo desde que existe. **Lo que la LLC facturó antes de noviembre de 2025 no está en Mercury** | Sí: 5 caídas por tiempo de espera en 400 corridas desde el 14 de noviembre, y todas se recuperaron solas |
| **HubSpot** (ventas ganadas) | Tratos ganados de todos los pipelines, con su monto y su empresa | Desde 2021 | 2025: 92 ventas por US$423.027 (8 sin monto, 13 sin empresa en Nexus). 2026: 117 ventas por US$714.206 (23 sin monto, 6 sin empresa) | Sí: una vez al día. Última: ayer a las 6 a. m. |
| **Tipo de cambio** (BCCR) | La tasa de cada día | Desde 2023 | Completo hasta ayer. **2027 no tiene tasa** (ver el punto 4) | Sí |
| **El Salvador** (Tecoloco) | Nada | — | Nexus no tiene esa sociedad ni una conexión con su facturación | No existe |

Lo que esto significa para el presupuesto:
- **2025 no se puede reconstruir desde las conexiones.** A Odoo le falta enero–marzo y a Mercury, enero–octubre.
- Una factura de Odoo de marzo de 2026 a Publimark (FAC/2026/0232) se emitió en dólares por 11,5 millones (eran
  colones). Ya se anuló con la nota FAC/2026/0243, así que no afecta, pero ensucia cualquier suma cruda de Odoo.

## 2 · Cómo calcula Nexus cada número, y lo que deja fuera

Los números 1 a 4 salen del mismo cálculo que la pantalla **Finanzas › Punto de equilibrio**.

| # | Número | De dónde lo saca Nexus | Qué deja fuera |
|---|---|---|---|
| 1 | **Facturado por mes** | Las cuotas de Cobranza que tienen fecha de factura, en el mes de la factura (o en el del pago, si ya se pagó). El desglose es por tipo de servicio (implementación, web, soporte, CRM, conector, otro) | Las **facturas de Odoo o Mercury sin cuota** en Nexus (34 del grupo B de la conciliación). **La parte de licencia** de los contratos que la declaran (hoy solo kölbi): Nexus cuenta solo la parte de servicio. **Las comisiones de aliados**, que van aparte. Todo lo de 2025 |
| 2 | **Cobrado, por cobrar, vencido y días de cobro** | Las mismas cuotas: cobrado en el mes en que entró la plata; por cobrar = facturado y sin cobrar; vencido = pasó el crédito del cliente. Los días de cobro salen de la fecha de factura y la de pago de cada cuota | Lo que Odoo y Mercury tienen por cobrar sin cuota en Nexus. Las facturas de 2025 que siguen sin pagar |
| 3 | **Gasto real por mes** | La planilla del libro de pagos (cada quincena pagada) + la reserva de aguinaldo (el total del año ÷ 12) + herramientas y gastos fijos (enero a septiembre, de la hoja de egresos de Alex; desde octubre, de Nexus) + gastos financieros confirmados | Lo que no pasó por el libro: las liquidaciones del 30 de noviembre (US$7.351,73). Antes de diciembre, la carga de Ontop y el 13 % de servicios profesionales. Lo que se le pasa a Smart Agro (es inversión, a propósito). Todo 2025 salvo la planilla de diciembre |
| 4 | **Punto de equilibrio** | El **piso de hoy**: los costos vigentes (salarios, herramientas y fijos) + la reserva de aguinaldo, con la tasa del mes. Al lado, el promedio de los meses completos | Las contrataciones que todavía no existen. En 2027, todo lo que está en colones (ver el punto 4) |
| 5 | **Ingreso recurrente** | No hay un número único en pantalla. Lo más cercano: las cuotas de los servicios marcados «recurrente» y la recurrencia que falta cargar («Por facturar») | Los servicios mensuales que están marcados como «proyecto». Las comisiones de HubSpot, que también llegan cada trimestre |
| 6 | **Ventas ganadas sin plan de cobro** | Cobranza › Seguimiento. Cada venta del año se compara por monto con lo facturado y lo programado de su cliente; lo que no está respaldado, queda «descubierto» | Las ventas que alguien marcó como «no genera cobro» |

## 3 · Lo que da cada número hoy, y qué tan confiable es

### 1 · Facturado por mes (2026) — aproximado

| Mes | Facturado (servicio) | Comisiones de aliados (aparte) |
|---|---|---|
| ene | 62.383 | 1.275 |
| feb | 29.473 | 41.553 |
| mar | 40.624 | 2.220 |
| abr | 32.227 | 0 |
| may | 18.025 | 48.771 |
| jun | 18.409 | 5.794 |
| jul | 40.440 | 938 |
| ago | 32.170 | 50.430 |
| sep | 51.965 | 63 |
| oct | 82.939 | 4.094 |
| nov | 32.024 | 54.537 |
| dic (hasta hoy) | 30.954 | 344 |
| **Año** | **471.633** | **210.018** |

- **Servicio por tipo en el año:** implementación 272.909 · otro 135.708 (casi todo kölbi) · web 40.960 · soporte
  13.191 · CRM 5.920 · conector 2.945.
- **Licencias:**
  - Nexus ya las saca del facturado, pero solo las de kölbi, porque es el único contrato que declara cuánto es
    licencia y cuánto servicio.
  - En 2026 Odoo le facturó a kölbi US$134.750 y ₡69,2 millones. De eso, cerca de US$200.000 es licencia de HubSpot e
    Infobip. **No suma al facturado y no se ve como línea aparte.**
  - Su costo no está cargado.
- **Comisiones:**
  - HubSpot son US$188.168, todas cobradas: cerca de US$41.000 a US$53.000 por trimestre.
  - El resto son aliados chicos (Atom Chat, Cooby, Insider, Fruitpoint y los de Costa Rica cargados hoy).
  - Hay una estimación de US$52.684 de HubSpot para febrero de 2027 que todavía no suma a nada.
- **Por qué es aproximado:** faltan las cuotas del grupo B de la conciliación. Si se cargan, octubre pasa de unos
  US$83.000 a unos US$123.000 y noviembre de US$32.000 a unos US$85.000. El año quedaría en unos **US$590.000**.

**2025: todavía no se puede sacar desde Nexus.** Odoo y Mercury suman unos US$148.000 (US$130.771 en dólares de
Odoo, unos ₡6,8 millones y US$4.225 de Mercury). Pero Odoo no tiene enero–marzo y Mercury no existe antes de noviembre.

### 2 · Cobrado, por cobrar, vencido y días de cobro (2026) — aproximado

- **Cobrado en el año:** US$386.009. Por mes: 62.383 · 27.606 · 34.514 · 28.397 · 14.475 · 14.799 · 37.315 · 29.720 ·
  43.935 · 65.555 · 20.999 · 6.310.
- **Facturado y sin cobrar:** US$85.625, de los que **US$60.296 ya están vencidos**.
- **% de cobranza:** 81,8 % de lo facturado y 86,5 % de lo que ya debía estar pagado.
- **Días de cobro** (de la factura al pago, 181 cuotas): **24 días en promedio**, la mitad en 12 días o menos, y el
  10 % más lento pasa de 60 días. 20 cuotas tienen el pago antes que la factura (pagos por adelantado o fechas mal
  puestas).
- **Por qué es aproximado:** Odoo y Mercury dicen que se debe bastante más que los US$85.625 de Nexus.

  | Fuente | Sin pagar |
  |---|---|
  | Odoo, facturas de 2026 | US$68.321 + ₡27,1 millones (unos US$53.000) |
  | Odoo, 9 facturas de 2025 | US$15.391, todas vencidas y fuera de Nexus |
  | Mercury | US$76.694, incluidas unas 8 facturas mensuales que parecen de más (INV-99 de Multiquímica, Visual Branding, Discover Puerto Rico) |

  La diferencia es casi toda el grupo B de la conciliación y las facturas de más de Mercury.

### 3 · Gasto real por mes (2026) — confiable de enero a noviembre, con tres arreglos chicos

| Mes | Gasto total | Planilla | Reserva de aguinaldo |
|---|---|---|---|
| ene | 18.988 | 13.031 | 1.504 |
| feb | 17.856 | 13.243 | 1.519 |
| mar | 17.977 | 13.366 | 1.543 |
| abr | 24.248 | 17.756 | 1.559 |
| may | 24.079 | 17.790 | 1.567 |
| jun | 24.149 | 17.792 | 1.566 |
| jul | 26.808 | 20.989 | 1.572 |
| ago | 29.349 | 23.585 | 1.575 |
| sep | 31.824 | 26.075 | 1.576 |
| oct | 39.716 | 33.099 | 1.568 |
| nov | 41.143 | 34.917 | 1.581 |
| dic (incompleto) | 25.637 | 18.579 | 1.588 |

- **Por qué subió de US$19.000 a US$41.000:** es la planilla. El libro pasó de 18 pagos al mes en enero a 34 en
  noviembre, o sea de unas 9 personas a unas 17. Herramientas y fijos se mantuvieron en unos US$4.400 al mes.
- **Noviembre está inflado frente a lo que viene:** incluye a las tres personas que salieron. Sin ellas, la planilla
  vigente es US$27.568 al mes.
- **Los arreglos que faltan:**
  - las liquidaciones del 30 de noviembre (US$7.351,73), que no están en noviembre, ya cerrado;
  - la carga de Ontop y el 13 %, que el libro no tenía antes de diciembre: unos US$550 al mes de menos;
  - el aguinaldo, que se ve como reserva mensual y no en el mes en que se paga.
- **2025: no está en Nexus.** Solo la planilla de diciembre de 2025 (US$11.092). Para 2025, la contabilidad de Alex.

### 4 · Punto de equilibrio — confiable para hoy; la proyección de 2027 está mal

- **Piso de hoy: US$33.773 al mes.**

  | Parte | US$ al mes |
  |---|---|
  | Planilla | 27.568 |
  | Herramientas | 2.533 |
  | Fijos | 2.111 |
  | Reserva de aguinaldo | 1.560 |

  Con colchón: US$37.150 (+10 %) y US$38.839 (+15 %). Ya incluye los cambios de planilla cargados ayer con las
  respuestas de Alex (salidas, Ontop, 13 %, el aumento de Alejandra).
- **Promedio del gasto de enero a noviembre:** US$26.922 al mes. Es más bajo porque el equipo creció durante el año;
  para 2027 manda el piso de hoy, no el promedio.
- **La proyección de 2027 (US$21.632) está mal:**
  - 2027 todavía no tiene tipo de cambio, así que Nexus deja fuera todo lo que está en colones, empezando por cinco
    salarios por ₡5,3 millones al mes, unos US$10.400.
  - Los meses de 2027 muestran un gasto de unos US$6.000, porque no hay planilla pagada por adelantado.
  - La regla que ya usa Nexus en otros lados (un mes futuro usa la última tasa conocida) no se aplica acá.
- **Contra lo facturado:**
  - Con servicio solamente, 2026 tuvo tres meses que no cubrieron el gasto: mayo (−6.054), junio (−5.740) y noviembre
    (−9.120).
  - Con las comisiones de aliados, todos los meses lo cubren.
  - Lo que entró al banco en los once meses (cobrado + comisiones + otros ingresos) fue US$598.340, contra
    US$279.006 de gasto pagado.

### 5 · Ingreso recurrente — todavía no se puede sacar bien

Lo que hoy está marcado como «recurrente» en Nexus:

| Mes | Facturado recurrente (dólares) | Más colones (kölbi) | Clientes |
|---|---|---|---|
| ene | 150 | — | 3 |
| feb | 20.363 | — | 4 |
| mar | 20.363 | ₡11,5 M | 4 |
| abr–may | 13.625 | — | 4 |
| jun | 15.410 | — | 7 |
| jul | 14.524 | ₡23,1 M | 6 |
| ago | 14.329 | — | 4 |
| sep | 20.279 | ₡34,6 M | 8 |
| oct | 15.129 | — | 6 |
| nov | 4.354 | — | 3 |
| dic | 5.710 | — | 6 |

**De qué clientes viene** (promedio de septiembre a noviembre):
- **kölbi**, casi todo: unos US$9.000 al mes más los colones. Incluye la parte de licencia; servicio puro es cerca del
  20 %.
- FACO · Honda: US$2.667.
- Club de Amantes del Vino: US$940.
- Ferretería Noelito: US$289.
- Webs chicas: menos de US$200 cada una.

**Por qué no se puede usar todavía:**
- **Faltan recurrentes marcados como proyecto:**
  - RC Inmobiliaria (US$580 al mes);
  - Electrocaribe y Seléctrica, cuyas cuotas terminan en julio y agosto aunque Odoo sigue facturando;
  - el soporte de Honda (US$500);
  - ACCCSA.
- **La caída de noviembre es de carga, no de clientes:** las facturas de kölbi de noviembre (McCann y Publimark) no
  tienen cuota en Nexus.
- **El ingreso recurrente más grande no está en esta cuenta:** las comisiones de HubSpot, unos US$15.700 al mes
  promedio.
- **Falta una definición:** la meta «Ingresos recurrentes de US$12.000» espera que Marco diga qué se mide.

### 6 · Ventas ganadas sin plan de cobro (2026) — confiable

**46 ventas, US$264.815 sin respaldo en cobranza.** Coincide con lo que ya se sabía.

| Situación | Ventas | Sin respaldo |
|---|---|---|
| Cliente sin nada cargado en Cobranza | 15 | 158.015 |
| Cliente con algo cargado, pero menos que lo vendido | 27 | 94.840 |
| La empresa no existe en Nexus (AMVAC, Grupo HL…) | 4 | 11.960 |

- **Las más grandes:**

  | Venta | Sin respaldo (US$) |
  |---|---|
  | Coocique CRM | 59.000 |
  | Tecoloco | 27.900 |
  | Grupo FACO RevOps | 24.000 |
  | ACCCSA contrato 2026 | 20.638 de 25.200 |
  | RC Inmobiliaria acuerdo macro | 16.480 |
  | REMPRO | 10.000 |
  | AMVAC | 8.600 |
  | TEC · TAE (dos ventas) | 14.100 |

- **Por mes de cierre:** noviembre concentra US$91.969, porque son ventas recientes.
- **Por qué no aparecen en «Por facturar»:** «Por facturar» suma solo las cuotas que ya existen. Una venta sin
  servicio ni plan no tiene cuotas, así que no aparece en ninguna línea del punto de equilibrio. Solo se ve en
  Cobranza › Seguimiento.
- **2025:** Nexus dice que US$387.497 de lo vendido en 2025 no tiene respaldo, pero es porque no tiene ningún cobro de
  2025. Ese número no sirve.

### Lo vendido contra lo facturado

**2025: US$423.000 vendidos contra unos US$148.000 en Odoo y Mercury. Es sobre todo falta de datos.**
- Odoo no tiene facturas de enero a marzo, y la LLC facturó antes de noviembre por algún medio que no es Mercury.
- Hay clientes con ventas de 2025 y ni una factura en Odoo ni en Mercury:
  - Kaizen Kapital (US$33.600);
  - Grupo Printer (US$13.000);
  - Aditec (US$7.000);
  - Mr Wings (US$6.500);
  - Plastimex (US$7.920).
- **Septiembre de 2025 es un caso aparte:** de los US$103.581 vendidos, US$75.000 son «Grupo Inve · Sales Enterprise
  from SFDC». Grupo Inve tiene solo US$12.500 facturados en Mercury en dos años. Puede ser licencia o una venta
  facturada desde otro lado (Guatemala).
- **Shared Selling sí se factura:** las ventas del pipeline «HubSpot Shared Selling» son servicio de Smarteam, no
  licencia. Ministerio de Economía se facturó exacto (US$23.687), y Multiquímica, Club de Amantes del Vino, Visual Branding o
  MSC Payroll tienen sus facturas en Mercury.

**2026: US$714.000 vendidos contra US$472.000 facturados. No es solo tiempo:**

| Pedazo de la diferencia | Monto (US$) |
|---|---|
| Ventas sin plan de cobro (punto 6) | 265.000 |
| Facturado sin cuota en Nexus (grupo B), que el facturado de Nexus no ve | unos 117.000 |
| El resto: tiempo (ventas de fin de 2025 facturadas en 2026, como kölbi e Iberorutas) y licencias de kölbi que se venden pero no cuentan como servicio | — |

## 4 · Los huecos, de más a menos peso en el presupuesto

| # | Hueco | Cuánto pesa | Cómo se arregla | Quién |
|---|---|---|---|---|
| 1 | **¿Las comisiones de HubSpot cubren el gasto fijo?** Hoy no (decisión del 16 de octubre) | US$188.000 al año, unos US$15.700 al mes: casi la mitad del piso | **Decisión** | Alex y Marco |
| 2 | **Ventas ganadas sin plan de cobro** | US$265.000 en 46 ventas | **Datos:** cargar servicio y plan en Cobranza › Seguimiento, o marcarlas «no genera cobro» con su razón. Tecoloco necesita además la sociedad de El Salvador | Customer Success y Alex |
| 3 | **Facturas sin cuota (grupo B)**, y cuentas «importadas» que no generan cuotas nuevas (kölbi, JUDESUR) | Unos US$117.000 de 2026 que no se ven como facturados | **Datos:** crear las 34 cuotas con el script de la conciliación y darles a kölbi y JUDESUR un plan que siga. **Decisión:** anular en Mercury las 8 facturas de más | Alex (Elías aplica) |
| 4 | **Proyección de 2027 sin tipo de cambio** | El piso de 2027 se ve en US$21.632 en lugar de US$33.773 | **Cambio en Nexus:** los meses futuros usan la última tasa conocida, como ya hace el pipeline | Nexus (unas horas) |
| 5 | **2025 no está en Nexus** | Sin 2025 no hay línea base para «2X»: no se puede decir 2X de qué | **Decisión:** usar la contabilidad de Alex para 2025 (recomendado) o cargar en Nexus solo los totales de cada mes. Preguntas abajo | Alex |
| 6 | **Recurrente mal marcado**, y la meta de US$12.000 sin definición | El ingreso recurrente se ve en US$4.000–20.000 al mes, según el mes | **Datos:** marcar como recurrentes RC, Electrocaribe, Seléctrica, el soporte de Honda y ACCCSA, con su plan. **Decisión:** qué cuenta como recurrente (¿HubSpot?, ¿licencias?) | Alex y Marco |
| 7 | **Licencias sin costo y sin línea propia** | Unos US$200.000 de kölbi que entran y salen sin verse. Si hay otros clientes con licencias revendidas, más | **Datos:** cargar el costo de las licencias de kölbi y cualquier otro contrato con licencias. **Cambio en Nexus** (chico): mostrar la licencia como línea aparte | Alex |
| 8 | **Quién factura cada cosa (CR, LLC, El Salvador)** | No se puede partir el ingreso por empresa: 183 cuotas facturadas no tienen sociedad, y 148 no dicen si son de Odoo o de Mercury | **Cambio en Nexus:** deducir la sociedad de la factura que anota la cuota (Odoo = CR, Mercury = LLC). **Datos:** crear la sociedad de El Salvador | Nexus y Alex |
| 9 | **Planilla: lo que quedó pendiente** | Unos US$7.350 de noviembre y montos de cuatro personas | **Datos:** cargar los salarios nuevos de Breiner, Alejandro Salas, Heiver y Juan Carlos cuando Alex los tenga, y la vía de pago de Caroline y María José (2 salarios sin base ni carga). **Decisión:** si las liquidaciones del 30 de noviembre van como ajuste del cierre de noviembre | Alex |
| 10 | **Clientes duplicados** | Ventas que no encuentran su cobro. Ejemplo: «FACO · Integración Intelisis» (US$4.200) cuelga de «Faco», que no tiene cuenta | **Datos:** fusionar Faco con FACO · Honda o Grupo FACO, y Eurostone con Euro Stone CR (las dos tienen cuenta de cobro), con el script de fusión y el visto bueno de Elías | Elías y Alex |
| 11 | **Los meses cerrados cambiaron después del cierre** | Los 11 meses cerrados de 2026 marcan cambios, por lo cargado ayer y hoy (aliados, Multiquímica, Publimark) | **Datos:** que Alex revise y vuelva a dar por buenos los meses | Alex |
| 12 | **Lo que se le pasa a Smart Agro desde la LLC** | US$5.626 en 2026 | Ya está anotado y se ve en la tarjeta «Lo que se le pasa a Smart Agro» desde el 11 de diciembre. Falta decidir cuánto es inversión y cuánto préstamo | Alex y Marco |

### Preguntas para Alex (no las supuse)

1. ¿Dónde se facturó **enero–marzo de 2025** en Costa Rica? Odoo no tiene nada entre diciembre de 2024 y abril de
   2025.
2. ¿Dónde facturaba **la LLC antes de noviembre de 2025**, cuando se abrió Mercury?
3. **Grupo Inve, «Sales Enterprise from SFDC», US$75.000 (septiembre de 2025):** ¿es licencia, servicio, o se facturó
   desde otra empresa?
4. ¿Hay **otros clientes con licencias revendidas** además de kölbi? ¿Cuánto cuestan las de kölbi y cada cuánto se
   pagan?
5. **Kaizen Kapital, Grupo Printer, Aditec, Mr Wings y Plastimex** tienen ventas de 2025 y ninguna factura en Odoo ni
   en Mercury. ¿Se facturaron por otro lado, o no se facturaron?
6. Para 2027, ¿la **comisión trimestral de HubSpot** se presupuesta como ingreso fijo? ¿Cuánto esperas por trimestre?
7. **Tecoloco:** ¿qué empresa factura en El Salvador y en qué moneda? Hace falta para crear su sociedad en Nexus.

## 5 · Qué arreglar primero (una o dos semanas)

La meta: que Alex abra **Finanzas › Punto de equilibrio** y saque 2027 de ahí, sin hojas a mano.

**Semana 1 — que 2026 cuadre:**
1. **Una reunión de 30 minutos de Alex y Marco** con tres decisiones: si HubSpot cubre el piso (hueco 1), qué es
   «recurrente» (hueco 6) y si 2025 se toma de la contabilidad (hueco 5).
2. **Dos cambios chicos en Nexus:** la tasa de los meses futuros (hueco 4) y la sociedad deducida de la factura (hueco
   8). Con eso, la proyección de 2027 muestra el piso verdadero y el ingreso se parte por empresa.
3. **Cargar el grupo B** (34 cuotas, unos US$117.000) y **anular las 8 facturas de más** de Mercury. El script ya
   existe; Elías lo aplica con el sí de Alex.

**Semana 2 — que lo que viene esté a la vista:**
4. **Las 10 ventas más grandes sin plan** (unos US$190.000 de los 265.000): Coocique, Tecoloco, Grupo FACO, ACCCSA,
   RC Inmobiliaria, REMPRO, AMVAC, TEC · TAE, Faco y Sfera Legal. Cada una con su servicio y su plan de cuotas, o
   marcada «no genera cobro». Con eso aparecen en «Por facturar» de 2027.
5. **Marcar los recurrentes** (RC, Electrocaribe, Seléctrica, Honda, ACCCSA, kölbi con un plan que siga) y cargar el
   costo de las licencias de kölbi.
6. **Fusionar los duplicados** (Faco y Eurostone) y cargar los salarios pendientes.

Después de esto, Alex tiene en Nexus el piso de 2027 bien convertido, lo comprometido de 2027 (recurrencia +
cuotas de lo vendido) y el promedio real de 2026. **Lo que Nexus no da:** el escenario 2X o 3X (contrataciones nuevas,
más ventas). Para eso, el paso siguiente es decidir si se arma en Nexus o en la hoja de Alex sobre estos números.
