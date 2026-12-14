# Plan: Finanzas ordenada para el presupuesto de 2027

*13 de diciembre de 2026. **Aprobado por Elías el 14 de diciembre**, con sus ajustes ya incorporados (kölbi en colones,
kölbi con y sin continuidad desde abril, RC preguntado a Alex ya, y el orden). Sale de la lectura en producción (solo
lectura) y sigue al plan «Finanzas sin diferencias» (`docs/plan-finanzas-sin-diferencias.md`), cuya fase 1 está entera en
producción (9713cdf2) con el interruptor «Usar las facturas» apagado.*

**Orden de construcción (Elías, 14 dic):** tanda 1, 2, 3, 5 y al final la 4.

**Principio para todo:** Nexus propone y una persona confirma con un clic. Nada se carga con un script.

**Decisiones ya tomadas que este plan respeta:**
- La base para crecer es el servicio facturado.
- La ganancia sobre licencias y las comisiones van en líneas aparte y no cubren el piso.
- Lo recurrente tiene tres tipos: implementación recurrente, hosting y smartflows. Las licencias no son recurrente de servicio.

**Lo que no entra ahora:** los movimientos del BCR y la caja completa (esperan las preguntas 10, 11, 12 y 15 de Alex).

**Cómo se construye:** una tanda a la vez, en la sesión que construyó la fase 1. Cada tanda pasa revisión; yo aplico su
SQL, la junto, la despliego y verifico en producción. Al cerrar cada tanda te digo qué cambió en los números de 2026 y en
lo comprometido de 2027, y qué tienen que revisar Alex o María José y cuánto les toma.

Montos en dólares. Los ejemplos son datos reales de hoy.

---

## Tanda 1 — Que el servicio de 2026 sea verdad

Va antes de que Alex encienda el interruptor. Tamaño: chica. La parte de las comisiones (1.1) ya está en producción
desde el 14 de diciembre (9713cdf2); falta que el interruptor no se pueda encender con propuestas sin confirmar (hoy
avisa y no frena) y los puntos 1.2 a 1.4.

### 1.1 Las comisiones y el MDF no cuentan como servicio

**Hoy:** la factura FAC/2026/0202 de B B Consultores (US$1.275, enero) está en «Facturas por confirmar» y, mientras nadie
la confirme, cuenta como servicio. La misma plata ya está en Comisiones. Lo mismo pasa con 12 facturas más: en total
US$12.679 de comisiones y US$11.347 de MDF (dos de Insider y la de HubSpot de US$6.000) cuentan dos veces. Nexus solo
reconoce una comisión cuando tiene anotado el número de factura, y eso lo tienen 3 comisiones.

**Con el cambio:** Nexus busca el número de la factura también dentro del concepto de cada comisión y del MDF. La
factura sigue en la lista, pero con «Comisión» o «No es venta» como primer botón y el porqué («Está en la comisión de
B B Consultores de enero»). Alex confirma con un clic. **El interruptor no se puede encender mientras quede una de estas
sin confirmar** (decisión 1, abajo). Una prueba se pone en rojo si una factura llega a contar dos veces.

### 1.2 Insider, Fruitpoint y Ferretería Noelito

**Hoy:**
- Insider: INV-26 e INV-27 (US$5.347, junio) cuentan como comisión cobrada de Insider Digital y también como MDF.
- Fruitpoint: hay dos comisiones de US$1.110 en marzo, una por FAC/2026/0220 (cobrada) y otra por FAC/2026/0222 (por
  cobrar), y la nota de crédito 0239 sin aplicar. Parece la misma comisión dos veces.
- Ferretería Noelito: la cuota de diciembre de US$289 no tiene número, y la factura INV-98 (1 dic, US$289) ya existe.
  Cuenta en lo facturado y en lo por facturar.

**Con el cambio:** una lista nueva en Pendientes, «Cuenta dos veces», muestra cada par con la propuesta de Nexus:
- Insider: quedarse con uno de los dos (Alex elige si es comisión o MDF).
- Fruitpoint: anular la comisión por cobrar de FAC/2026/0222.
- Noelito: amarrar la cuota de diciembre a INV-98. «Cobros sin factura» también va a proponer factura para las cuotas
  programadas cuya factura ya existe, no solo para las cobradas.

### 1.3 Fundauna es licencia

**Hoy:** su «Licenciamiento mensual» (₡1.037.001 al mes) cuenta como servicio: US$15.277 en 2026, quinta en el peso por
cliente. En lo por facturar de 2027 suma unos US$18.600 más como servicio.

**Con el cambio:** Nexus propone el contrato de licencia de Fundauna (como el de kölbi), con la parte de servicio en cero
salvo que Alex diga otra cosa. Al confirmarlo, esa plata pasa a licencias.

### 1.4 La tarjeta de pagos a HubSpot

**Hoy:** la tarjeta de licencias del Punto de equilibrio dice que en 2026 se pagaron US$38.439 a HubSpot, y se lee como
el costo de kölbi. Son pagos de Mercury: 18.537 y 16.920 en marzo (pasaron por la cuenta «Licenciamiento de Ministerio de
Economía SV Anual») y 2.982 en enero. El pago que sí parece de kölbi, US$70.524 desde el BAC el 28 de octubre, no sale.

**Con el cambio:** la tarjeta lista cada pago a HubSpot que Nexus ve (Mercury y la copia del banco de Odoo), con su
cuenta, su fecha y «a qué contrato». Nexus propone el contrato (los de marzo, Ministerio de Economía; el del 28 de
octubre, kölbi) y Alex confirma. Un pago sin contrato dice «Sin asignar» y no se suma a ningún cliente.

### Qué cambia en los números

- **2026, servicio con facturas:** de US$519.349 a unos US$480.000 (−24.026 de comisiones y MDF, y hasta −15.277 de
  Fundauna, según cuánto de su factura sea licencia).
- **2027:** lo por facturar baja unos US$18.600 (Fundauna sale del servicio).
- **Con el interruptor apagado no cambia nada visible** hasta que Alex confirme y lo encienda.

### Qué le toca a Alex

- Facturas por confirmar (29): 45 a 60 min.
- «Cuenta dos veces» (3 pares): 10 min.
- El contrato de Fundauna y los pagos a HubSpot (unos 6): 15 min.
- Después, como estaba: «Cobros sin factura» (40, 1,5 a 2,5 h), reexpresar los meses cerrados (1,5 a 3 h) y encender.

---

## Tanda 2 — Kölbi y la ganancia sobre licencias

Tamaño: mediana.

### 2.1 Lo que se le paga al proveedor, por contrato

**Hoy:** el contrato de licencias de kölbi guarda lo que se le cobra (US$161.700 al año en dólares y ₡138,5 M en
colones, con su parte de servicio), pero lo que se le paga a HubSpot está vacío, y solo cabe un proveedor por contrato.
Por eso la ganancia sobre licencias no existe en Nexus y la rentabilidad de kölbi da 96 %.

**Con el cambio:** cada contrato de licencia guarda uno o varios costos (HubSpot, Infobip, WhatsApp), cada uno con monto,
moneda y cada cuántos meses. Alex los llena; Nexus le propone el monto a partir de los pagos asignados en 1.4 (el de
US$70.524 por trimestre para HubSpot). Con eso:
- El Punto de equilibrio muestra «Ganancia sobre licencias» en su propia línea, aparte del servicio y de las comisiones,
  sin cubrir el piso. Con los datos de hoy, unos US$12.900 por trimestre antes de Infobip.
- La rentabilidad de cada cliente le resta a su ingreso la parte de licencia. kölbi deja de dar 96 %.

### 2.2 Cada venta, con el servicio que la cobra

**Hoy:** la lista de ventas sin plan mide por cliente: suma lo facturado a la cuenta en el año contra lo vendido. Lo que se
le facturó a kölbi en 2026 «cubre» la «Extensión de contrato · kölbi Q1» (US$48.000, 7 dic) y la «Renovación de
marketing» (US$19.500, 30 oct), así que no aparecen en ningún lado. Nexus no sabe qué servicio cobra cada venta.

**Con el cambio:** cada venta queda amarrada al servicio (o los servicios) que la cobran. Para las ventas de 2026, Nexus
propone el amarre por cliente, monto y fecha; solo las dudosas piden un clic. Una venta sin servicio amarrado aparece en
la lista aunque su cliente haya facturado mucho. Alex o María José confirman.

**kölbi, el primer trimestre de 2027 (ajuste de Elías, 14 dic):** el contrato está en colones: ₡20.833.333 al mes, con
34,7 % de servicio. A ₡445 por dólar son unos US$46.800 al mes: **US$16.200 de servicio** y US$30.600 de licencia. La
venta «Extensión de contrato · kölbi Q1» de US$48.000 parece ser solo la parte de servicio de esos tres meses
(3 × 16.200 ≈ 48.600), no el total. La propuesta de Nexus sale del contrato en colones y su proporción: tres cuotas de
₡20.833.333, cada una con ₡7.229.166 de servicio y ₡13.604.167 de licencia, la licencia en su línea aparte.
- **No se aplica hasta que Alex confirme qué es la venta de US$48.000.**
- **La «Renovación de marketing» (US$19.500) no se da por servicio** hasta que Alex confirme si es servicio o licencia.

*Nota:* este amarre es la base de la tanda 4; por eso va acá y no allá.

### Qué cambia en los números

- **2026:** la línea de ganancia sobre licencias aparece; el servicio no cambia.
- **2027:** cuando Alex lo confirme, lo comprometido de kölbi entra: unos US$48.600 de servicio y US$91.700 de licencia
  en el primer trimestre (la licencia va aparte y no cubre el piso). La renovación de marketing, según lo que diga Alex.

### Qué le toca a Alex o María José

- Los costos de los contratos de licencia (kölbi y Fundauna): 15 min, con los extractos a mano.
- Amarres dudosos de ventas de 2026: 20 a 40 min (Nexus resuelve solo los que coinciden por cliente, monto y fecha).
- El plan de las dos ventas de kölbi: 10 min.

---

## Tanda 3 — Lo recurrente que sigue solo

Tamaño: mediana.

### 3.1 El tipo de cada servicio

**Hoy:** los servicios usan un tipo pensado para cobranza (implementación, web, soporte, CRM, conector, otro). kölbi
está como «otro»; el hosting de RC («Servicio de Continuidad Operativa Web», US$580) está como «Facturación importada»,
tipo otro, de proyecto; la capacitación de Construtecho (US$320, una sola vez) está como recurrente.

**Con el cambio:** cada servicio dice además qué es para Finanzas: implementación recurrente, hosting, smartflow,
proyecto o licencia. Nexus lo propone con lo que ya sabe (el nombre del servicio, el concepto de las facturas y las
líneas de la venta en HubSpot: «(SAAS)», «Connector», «Continuidad Operativa Web»…) y Alex confirma en una lista. El tipo
de cobranza de hoy se queda como está.

### 3.2 Lo mensual sigue solo

**Hoy:** todo lo mensual se acaba antes de fin de 2027. kölbi no tiene plan (sus últimas cuotas son de septiembre y
octubre de 2026), FACO · Honda tiene 6 cuotas hasta marzo de 2027, el hosting y los conectores terminan en diciembre de
2026, y el único servicio con plan de suscripción dura un mes. Por eso lo por facturar de 2027 da cero de septiembre a
diciembre.

**Con el cambio:** Nexus propone convertir en suscripción de su tipo cada servicio mensual que se sigue facturando: los
dos de kölbi, FACO · Honda, los 6 de hosting (RC, Fomento Urbano, APRECAP, IIA, Electrocaribe, Seléctrica) y los 3
conectores (Ferretería Noelito, AMC, Iberorutas). Al confirmar, el servicio genera su cuota cada mes hasta que alguien lo
termine. Nexus ya tiene el plan de suscripción y lo extiende en cada corte quincenal, que está encendido en producción;
lo que falta es que lo use y que no lo corte la duración del servicio.

### 3.3 Recurrente vendido sin facturar

**Hoy:** cinco smartflows están vendidos en HubSpot y no se facturan ni están en Nexus: Distelsa (US$300 al mes), Grupo
Inve (150), RC (110), Construtecho (100) y Grupo Printer (sin monto). Spectrum vendió uno de US$100 por 6 meses. Nexus no
copia las líneas de las ventas, así que no los ve.

**Con el cambio:** Nexus copia las líneas de cada venta ganada. Una lista «Recurrente vendido sin facturar» muestra cada
uno con su monto y su venta, y Alex decide: «Facturar desde…» (crea la suscripción) o «No se factura» con la razón.

### 3.4 RC Inmobiliaria y ACCCSA no son recurrente para 2027

**Hoy:** el Acuerdo macro de RC (US$2.800 al mes) tiene cuotas hasta marzo de 2027 (US$8.400 en 2027) y su hosting no
tiene plan. La salida se planificó en noviembre con un preaviso de 45 días, así que probablemente termina antes de marzo.
ACCCSA tiene una venta de 2026 por US$25.200 con US$20.638 sin respaldo, y no se le factura desde mayo.

**Con el cambio:** RC y ACCCSA no entran en la propuesta de suscripción. La fecha de término de cada servicio de RC se le
pregunta a Alex **ya** (ajuste de Elías, 14 dic), no al confirmar esta tanda; con su respuesta, las cuotas de RC terminan
ahí. Mientras tanto, lo comprometido de 2027 de este plan no cuenta nada de RC. El servicio de ACCCSA queda terminado en junio, y su venta sale de la lista de ventas sin
plan como «no genera cobro: el contrato terminó en junio» cuando alguien lo confirme.

### Qué cambia en los números

- **2027 comprometido, lo recurrente** (sin RC ni ACCCSA): unos **US$21.400 al mes** de enero a marzo (kölbi 16.200,
  FACO · Honda 4.000, hosting 515 y smartflows 689; marzo, 23.400 por la última cuota de FACO). De abril en adelante,
  **US$21.400 si kölbi sigue y US$5.200 si no** (la tabla está en la tanda 5). Si se facturan los smartflows vendidos sin
  facturar (Distelsa, Grupo Inve y Construtecho), US$550 más al mes.
- **2026:** no cambia lo facturado; la recurrencia por tipo pasa a existir.

### Qué le toca a Alex

- Confirmar el tipo de cada servicio activo (unos 60): 30 a 45 min.
- Confirmar las suscripciones propuestas (unas 11): 15 min.
- «Recurrente vendido sin facturar» (6): 15 min, más averiguar el monto de Grupo Printer.

---

## Tanda 4 — Que ninguna venta quede sin su cobro

Tamaño: grande.

### 4.1 Cada venta ganada propone su cobro

**Hoy:** hay 44 ventas por US$229.515 sin plan de cobro. Nadie es dueño de resolverlas y no hay aviso si se quedan ahí.
Algunas no deberían estar: O4BI (US$10.000) se cobra bajo otra ficha («3-101-941068 S.A»), la de Faco (US$1.000) se cobra
en FACO · Honda, Euro Stone CR (US$3.200) es una ficha duplicada, y «Webmaster + Continuidad web · RCI» (US$7.760) ya se
cobra como el hosting de RC.

**Con el cambio:** cada venta ganada sin servicio amarrado trae la propuesta de Nexus con una de seis salidas:
1. se cobra en 2026;
2. se cobra en 2027, con sus meses;
3. se cobra bajo otra cuenta del mismo cliente (cuál);
4. es licencia;
5. no genera cobro, con su razón;
6. está en disputa.

María José la confirma con un clic (la salida 2 crea el servicio con su plan). Si pasan 7 días sin respuesta, el aviso le
llega también a Alex; a los 15 días entra en una lista «Para la sesión de líderes» en Finanzas › Pendientes, que ve
dirección. Las fichas duplicadas (unos US$14.200) salen marcadas para fusionarlas.

Se aplica a las 44 de hoy, empezando por las 10 más grandes: Coocique (59.000), Tecoloco (27.900), ACCCSA (20.638),
Acuerdo macro de RC (16.480), O4BI (10.000), AMVAC (8.600), Webmaster RCI (7.760), Continuidad CRM de RC (7.200),
DocuSign de RC (7.030) y la re-implementación de TEC · TAE (6.000).

### Qué cambia en los números

- **2027 comprometido:** entran las ventas con plan confirmado (cada una con sus meses). Las que no se cobran o son
  duplicados salen de los US$229.515.
- **2026:** si alguna se cobra en diciembre, entra en lo por facturar.

### Qué le toca a María José

- Las 44 de hoy: 1 a 2 min cada una con la propuesta de Nexus, unas 1 a 1,5 h (las 10 grandes primero, 20 min).
- Desde ahí, cada venta nueva: 1 min cuando llega.

---

## Tanda 5 — Los datos para la estrategia

Tamaño: mediana.

### 5.1 La vista «Datos para la estrategia» en Finanzas

**Hoy:** estos datos existen a medias, repartidos o solo en mis consultas: el servicio por empresa no tiene pantalla, la
concentración no existe, la recurrencia no tiene tipos ni ticket, lo comprometido de 2027 da cero desde septiembre y la
regla de caja no está.

**Con el cambio,** una vista para dirección con, en cada bloque, su botón «Bajar a Excel»:
- **Servicio facturado y cobrado por mes,** por tipo (los cinco de 3.1) y por empresa que factura (CR Smarteam y la LLC;
  Flywheel y Tecoloco cuando tengan fuente). Hoy: CR 286.238 y la LLC 233.111 en 2026.
- **Cobertura del piso de cada mes:** servicio contra gasto y contra el piso de 2027 (US$34.526).
- **Concentración por cliente,** con las unidades de una misma empresa juntas (Cemaco Costa Rica y Ecuador; Grupo FACO).
  Hoy kölbi pesa 19,6 % del servicio (47,1 % con la licencia) y los 10 primeros, 48 %.
- **Recurrencia por tipo:** cuánto factura cada tipo al mes, cuántos clientes recurrentes hay y el ticket promedio. Hoy
  ese dato no existe en Nexus; medido a mano, 11 clientes y US$1.364 al mes (US$574 sin kölbi).
- **Lo comprometido de 2027 mes a mes:** lo recurrente que sigue, las cuotas programadas y las ventas con plan, contra el
  piso, con la brecha de cada mes. **Con un selector «con kölbi / sin kölbi desde abril»** (ajuste de Elías, 14 dic),
  porque todavía no se sabe si kölbi sigue después de marzo. Con los datos de hoy, sin RC, sin la licencia de Fundauna y
  antes de las ventas con plan (tabla abajo).
- **La regla de caja de US$100.000** como aviso: los saldos de hoy por cuenta, con su fecha, y los próximos pagos
  conocidos a HubSpot (los de los contratos de 2.1). Hoy: US$157.278; si el pago trimestral de unos US$70.524 llega antes
  de que kölbi pague, la caja bajaría a unos US$87.000.

### Qué le toca a Alex

- Nada nuevo; mantener los saldos de los bancos al día (como hoy) hasta que entre la caja completa.

---

### Lo comprometido de 2027 con los datos de hoy

Servicio, en dólares a ₡445. **Recurrente:** kölbi a US$16.200 al mes (el contrato del primer trimestre), FACO · Honda,
hosting (Fomento Urbano, APRECAP, IIA, Electrocaribe y Seléctrica) y smartflows (Ferretería Noelito, AMC e Iberorutas),
supuesto que siguen. **Cuotas programadas:** Areya, Cayalá, Cemaco Fase 2, CIPS, Cúprica, la integración Intelisis de FACO,
Kaizen Kapital (US$10.200, dudoso: nunca se le facturó una cuota de 2026) y Plastimex. **Fuera:** RC (US$8.400 de enero
a marzo, espera a Alex), la licencia de Fundauna (US$18.643) y las ventas sin plan (tanda 4). Piso de 2027: US$34.526.

| Mes | Recurrente con kölbi | Recurrente sin kölbi | Cuotas programadas | Total con kölbi | Brecha con kölbi | Total sin kölbi | Brecha sin kölbi |
|---|---|---|---|---|---|---|---|
| Ene | 21.404 | 21.404 | 14.273 | 35.677 | **+1.151** | 35.677 | **+1.151** |
| Feb | 21.404 | 21.404 | 6.083 | 27.487 | −7.039 | 27.487 | −7.039 |
| Mar | 23.404 | 23.404 | 4.100 | 27.504 | −7.022 | 27.504 | −7.022 |
| Abr | 21.404 | 5.204 | 2.000 | 23.404 | −11.122 | 7.204 | −27.322 |
| May | 21.404 | 5.204 | 2.000 | 23.404 | −11.122 | 7.204 | −27.322 |
| Jun | 21.404 | 5.204 | 200 | 21.604 | −12.922 | 5.404 | −29.122 |
| Jul–Dic (cada mes) | 21.404 | 5.204 | 0 | 21.404 | −13.122 | 5.204 | −29.322 |
| **Año** | **258.848** | **113.048** | **28.656** | **287.504** | **−126.808** | **141.704** | **−272.608** |

- Contra un piso de US$414.312 en el año, lo comprometido cubre el 69 % si kölbi sigue y el 34 % si no.
- La licencia de kölbi del primer trimestre (unos US$91.700) va aparte y no cubre el piso.
- Lo que falta cerrar (las 44 ventas sin plan, US$229.515, y las ventas nuevas) es lo que tiene que llenar la brecha.
- Supuestos: FACO · Honda sigue a US$4.000 después de marzo; kölbi, si sigue, al mismo monto del primer trimestre.

## Decisiones aprobadas con el plan (14 dic)

1. **El interruptor espera a las propuestas de comisión y MDF.** Recomiendo que no se pueda encender mientras quede una
   factura con esa propuesta sin confirmar. Así el número nunca sale inflado y se respeta que la persona confirma.
2. **RC termina donde termina su contrato.** Hoy sus cuotas llegan a marzo de 2027 (Acuerdo macro) y el hosting no tiene
   plan. Ajuste de Elías: la fecha de término de cada servicio de RC se le pregunta a Alex ya, y mientras tanto lo
   comprometido de 2027 no cuenta nada de RC.
3. **El amarre de cada venta con su servicio va en la tanda 2** (lo necesita la lista de ventas sin plan por venta), y la
   tanda 4 construye encima las seis salidas y los avisos.
4. **El tipo para Finanzas es un dato nuevo del servicio,** y el tipo de cobranza de hoy se queda. Cambiar el de cobranza
   movería pantallas y reglas que hoy funcionan.

## Qué no queda resuelto con este plan

- La caja completa y los movimientos del BCR (esperan a Alex).
- Los pagos a HubSpot del primer y el segundo trimestre de 2026 (no están en Nexus; salieron del BCR u otra cuenta).
- Las facturas de proveedor de Odoo (HubSpot, Infobip) no se copian; la ganancia sobre licencias depende de lo que Alex
  anote en cada contrato.
- Flywheel y Tecoloco no tienen fuente de facturas.
