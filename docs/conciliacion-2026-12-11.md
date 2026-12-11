# Conciliación de las facturas de 2026 sin su cobro en Nexus

**11 de diciembre de 2026 · simulacro: no se escribió nada en Nexus, ni en Odoo, ni en Mercury.** Lo revisan Elías y Alex
Arrieta antes de aplicar nada.

Una factura de Odoo o de Mercury «tiene su cobro» cuando una cuota de Nexus anota su número. De 160 facturas vivas de
Odoo en 2026, **45 no lo tienen**; de 94 de Mercury, **23**. Abajo va cada una en su grupo, con su porqué.

## En corto

| Grupo | Qué es | Facturas | Qué hay que hacer |
|---|---|---|---|
| A | Una cuota de Nexus es la suya: solo le falta el número | 5 | Revisarlas y aplicar el script (anota el número, nada más) |
| A con duda | Hay una cuota que podría ser la suya, pero algo lo tiene que decidir una persona | 7 | Una por una (ver el porqué) |
| B | El cliente tiene servicio en Nexus, pero falta la cuota (8 parecen **de más**) | 34 | Crear la cuota, o anular la factura que sobra |
| C | No hay servicio en Nexus: falta la empresa, su cuenta o el servicio | 18 | Crear cuenta y servicio |
| D | No es venta: HubSpot (aliados), entre empresas de Smarteam, o en cero | 4 | Nada: no van a lo facturado |

## Por qué pasa: no hay una sola causa, hay tres

Lo medí antes de culpar al número: **no es que desde octubre nadie cargue el número, ni que Odoo cambiara el formato**.
De las cuotas facturadas en octubre, 25 de 26 tienen su número; en noviembre, 18 de 18. Solo Distribuidora Larce tiene
anotado el consecutivo de Hacienda (`00100001010000000357`) en lugar del número de Odoo (FAC/2026/0383).

1. **Facturas que se repiten cada mes en Odoo, sin la cuota que las espera en Nexus.** Es casi toda la plata de
   octubre y noviembre:
   - **Cuentas que solo tienen la «Facturación importada».** kölbi y JUDESUR se cargaron entre el 14 de septiembre y el
     13 de octubre con las facturas que había ese día. Esa carga no genera cuotas nuevas, así que cada factura posterior
     queda sin cobro: McCann 0375 (₡11,5 M), Publimark 0398 (₡20,8 M) y JUDESUR 0382 (₡6,2 M).
   - **Servicios cuya serie de cuotas se terminó** mientras Odoo sigue facturando:
     - RC Inmobiliaria: los US$580 de cada mes, desde octubre.
     - Electrocaribe: las cuotas llegan hasta julio.
     - Seléctrica: hasta agosto.
     - Honda: el soporte de US$500, hasta agosto.
     - ACCCSA.
2. **Clientes facturados que no existen en Nexus.**
   - En Odoo: B B Consultores Artavia, Fruitpoint, Agrikova, la Asociación Solidarista de Finca Muelle, Consorcio
     Técnico Agrícola, la Municipalidad de Carrillo y Alpiña.
   - En Mercury: Atom Chat, Insider Digital, Navis One Lab y Duorentan.
3. **Mercury: facturas mensuales de más.** El 1 de diciembre se emitieron facturas nuevas y se anotaron en las cuotas
   de octubre y noviembre. Pero las facturas mensuales de esos meses ya existían:
   - Multiquimica: INV-56 y INV-74.
   - Visual Branding: INV-73 e INV-83.
   - Discover Puerto Rico: INV-63 e INV-79.

   ⚠ **INV-56 de Multiquimica (US$1.627) ya está pagada**, y la cuota de octubre anota INV-99 (la del 1 de diciembre,
   sin pagar). Si INV-99 cubre octubre, se le estaría cobrando dos veces. Hay que mirarlo en Mercury antes de cobrar
   INV-99.

De enero a septiembre quedan pocas, y son otras:
- **Esperan a una persona en «Lo pagado».** Corrugando 0221, Servica 0268 y Ecoquintas 0216 y 0292 están pagadas y
  cobradas, y solo les falta el número. «Lo pagado» las lista, pero pegar el número lo confirma una persona y nadie lo
  hizo.
- **Choques:** cobradas en Nexus, sin pagar en Odoo (Juanva 0197 y 0230, TEC 0272).

**Una corrección a lo que se creía:** «3-101-721431 SOCIEDAD ANONIMA» no es una factura que no sea de clientes. Esa
cédula es la de **RC Inmobiliaria** (Odoo ya la tiene emparejada); por eso sus facturas van en B.

## A · Una cuota de Nexus es la suya: solo le falta el número — 5 facturas · USD 8 839,00

| Factura | Fecha | Cliente | Monto sin IVA | Allá | La cuota de Nexus | Por qué |
|---|---|---|---|---|---|---|
| FAC/2026/0216 | 2026-02-16 | Ecoquintas | USD 3 180,00 | pagada | 2026-02 USD 1 300,00 (cobrado) + 2026-03 USD 1 880,00 (cobrado) | Es las 2 cuotas de 2026-02, 2026-03 (mismo monto y fecha cercana): solo le falta el número. |
| FAC/2026/0221 | 2026-03-04 | Corrugando | USD 2 100,00 | pagada | 2026-03 USD 2 100,00 (cobrado) | Es la cuota de 2026-03 (mismo monto y fecha cercana): solo le falta el número. |
| FAC/2026/0268 | 2026-04-09 | Grupo Servica | USD 90,00 | pagada | 2026-03 USD 90,00 (cobrado) | Es la cuota de 2026-03 (mismo monto y fecha cercana): solo le falta el número. |
| FAC/2026/0292 | 2026-06-08 | Ecoquintas | USD 3 180,00 | pagada | 2026-05 USD 1 880,00 (cobrado) + 2026-05 USD 1 300,00 (cobrado) | Es las 2 cuotas de 2026-05 (mismo monto y fecha cercana): solo le falta el número. |
| INV-98 | 2026-12-01 | Ferreteria Noelito | USD 289,00 | sin pagar | 2026-12 USD 289,00 (programado) | Es la cuota de 2026-12 (mismo monto y fecha cercana): solo le falta el número. |

## A con duda · Hay una cuota que podría ser la suya, pero lo decide una persona — 7 facturas · USD 16 340,00

| Factura | Fecha | Cliente | Monto sin IVA | Allá | La cuota de Nexus | Por qué |
|---|---|---|---|---|---|---|
| FAC/2026/0197 | 2026-01-16 | Transportes Juanva | USD 500,00 | sin pagar | 2026-01 USD 500,00 (cobrado) | Podría ser la cuota de 2026-01, pero calzan 2 combinaciones de cuotas distintas: elegir cuál es adivinar; esa cuota calza también con otra factura de esta lista; choque: en Nexus está cobrada y allá la factura está sin pagar. |
| FAC/2026/0230 | 2026-03-23 | Transportes Juanva | USD 500,00 | sin pagar | 2026-02 USD 500,00 (cobrado) | Podría ser la cuota de 2026-02, pero calzan 2 combinaciones de cuotas distintas: elegir cuál es adivinar; esa cuota calza también con otra factura de esta lista; choque: en Nexus está cobrada y allá la factura está sin pagar. |
| FAC/2026/0272 | 2026-04-22 | TEC · AE | USD 3 240,00 | sin pagar | 2026-04 USD 1 620,00 (cobrado) + 2026-03 USD 1 620,00 (cobrado) | Podría ser las 2 cuotas de 2026-04, 2026-03, pero calzan 3 combinaciones de cuotas distintas: elegir cuál es adivinar; choque: en Nexus está cobrada y allá la factura está sin pagar. |
| INV-33 | 2026-07-10 | Teamnet | USD 4 000,00 | pagada | 2026-07 USD 2 000,00 (cobrado) + 2026-07 USD 2 000,00 (cobrado) | Podría ser las 2 cuotas de 2026-07, pero esas cuotas calzan también con otra factura de esta lista. |
| INV-34 | 2026-07-10 | Teamnet | USD 4 000,00 | pagada | 2026-07 USD 2 000,00 (cobrado) + 2026-07 USD 2 000,00 (cobrado) | Podría ser las 2 cuotas de 2026-07, pero esas cuotas calzan también con otra factura de esta lista. |
| FAC/2026/0346 | 2026-09-10 | Librería Internacional | USD 2 350,00 | pagada | 2026-09 USD 2 655,50 (cobrado) | Podría ser la cuota de 2026-09, pero la cuota se cargó con el IVA (USD 2 655,50 contra USD 2 350,00 sin IVA): corregir el monto. |
| FAC/2026/0383 | 2026-10-30 | Distribuidora Larce | USD 1 750,00 | pagada | 2026-10 USD 1 750,00 (cobrado, anota 00100001010000000357) | Podría ser la cuota de 2026-10, pero la cuota anota un número que no es de ninguna factura viva de Odoo ni de Mercury (00100001010000000357): hay que cambiarlo; la factura no está emparejada con la cuenta de Distribuidora Larce: primero emparejar al cliente. |

## B · El cliente tiene servicio en Nexus, pero falta el cobro — 34 facturas · USD 53 432,00 + CRC 38 546 133,71

| Factura | Fecha | Cliente | Monto sin IVA | Allá | La cuota de Nexus | Por qué |
|---|---|---|---|---|---|---|
| FAC/2026/0200 | 2026-01-20 | TEC · AE | USD 1 620,00 | sin pagar | — | Tiene servicio (implementaciones-cr:ae-i-tec · AE I TEC), pero ninguna cuota calza: falta crear el cobro. |
| FAC/2026/0210 | 2026-02-12 | kölbi | USD 13 475,00 | sin pagar | — | ¿De más? La cuota de 2026-02 por el mismo monto ya anota FAC/2026/0209: o esta factura sobra (duplicada o reemplazada), o la cuota anota la equivocada. |
| FAC/2026/0212 | 2026-02-12 | IIA | USD 60,00 | pagada | — | ¿De más? La cuota de 2026-02 por el mismo monto ya anota FAC/2026/0208: o esta factura sobra (duplicada o reemplazada), o la cuota anota la equivocada. |
| INV-12 | 2026-02-17 | ALFA+ (LISJ) | USD 3 600,00 | sin pagar | — | Tiene servicio (sasdasd · implementaciones-internacionale:alfa-i-nicaragua · Alfa I Nicaragua), pero ninguna cuota calza: falta crear el cobro. |
| FAC/2026/0217 | 2026-02-23 | MTS MULTISERVICIOS | USD 440,00 | pagada | — | Tiene servicio (soportes-cr:mts-multiservicios-sesion-atom · MTS Multiservicios - Sesión ATOM), pero ninguna cuota calza: falta crear el cobro. |
| INV-17 | 2026-03-05 | Club de Amantes del Vino | USD 8 028,00 | pagada | — | Tiene servicio (implementaciones-internacionale:cav · CAV · Optimización de CRM), pero ninguna cuota calza: falta crear el cobro. |
| FAC/2026/0231 | 2026-03-24 | Grupo Servica | CRC 90,00 | sin pagar | — | Tiene servicio (soportes-cr:servica-i-cambio-de-logo · Servica I Cambio de Logo), pero ninguna cuota calza (las cercanas están en otra moneda): falta crear el cobro. |
| FAC/2026/0280 | 2026-05-05 | MTS MULTISERVICIOS | USD 440,00 | sin pagar | — | Tiene servicio (soportes-cr:mts-multiservicios-sesion-atom · MTS Multiservicios - Sesión ATOM), pero ninguna cuota calza: falta crear el cobro. |
| FAC/2026/0281 | 2026-05-05 | ACCCSA | USD 500,00 | pagada | — | Las cuotas por este monto llegan hasta 2026-03 (FAC/2026/0235) y para 2026-05 no hay: falta la cuota (o alargar el servicio). |
| INV-25 | 2026-05-29 | Ferreteria Noelito | USD 1 000,00 | pagada | — | Tiene servicio (implementaciones-internacionale:ferreteria-noelito · Ferreteria Noelito · conectores-saas:ferreteria-noelito-i-hub-sap · Ferreteria Noelito I Hub & SAP), pero ninguna cuota calza: falta crear el cobro. |
| FAC/2026/0298 | 2026-06-15 | TEC · AE | USD 4 860,00 | sin pagar | — | Tiene servicio (implementaciones-cr:ae-i-tec · AE I TEC), pero ninguna cuota calza: falta crear el cobro. |
| INV-32 | 2026-07-09 | Apptividad | USD 1 350,00 | pagada | — | Tiene servicio (implementaciones-internacionale:apptividad · Apptividad), pero ninguna cuota calza: falta crear el cobro. |
| FAC/2026/0333 | 2026-09-02 | Electrocaribe | USD 45,00 | pagada | — | Las cuotas por este monto llegan hasta 2026-07 (FAC/2026/0315) y para 2026-09 no hay: falta la cuota (o alargar el servicio). |
| FAC/2026/0340 | 2026-09-04 | FACO · Honda | USD 500,00 | pagada | — | Las cuotas por este monto llegan hasta 2026-08 (FAC/2026/0325) y para 2026-09 no hay: falta la cuota (o alargar el servicio). |
| INV-16 | 2026-10-01 | Real Shipping & Trade | USD 1 000,00 | sin pagar | — | Las cuotas por este monto llegan hasta 2026-07 (INV-101) y para 2026-10 no hay: falta la cuota (o alargar el servicio). |
| INV-56 | 2026-10-09 | Multiquimica | USD 1 627,00 | pagada | — | ¿De más? La cuota de 2026-10 por el mismo monto ya anota INV-99: o esta factura sobra (duplicada o reemplazada), o la cuota anota la equivocada. |
| INV-63 | 2026-10-17 | Discover Puerto Rico | USD 1 233,33 | sin pagar | — | ¿De más? La cuota de 2026-10 por el mismo monto ya anota INV-100: o esta factura sobra (duplicada o reemplazada), o la cuota anota la equivocada. |
| FAC/2026/0375 | 2026-10-21 | kölbi | CRC 11 541 249,95 | pagada | — | La cuenta solo tiene la «Facturación importada», que no genera cuotas nuevas: falta el servicio real o el cobro a mano. |
| FAC/2026/0380 | 2026-10-28 | IIA | USD 60,00 | pagada | — | ¿De más? La cuota de 2026-10 por el mismo monto ya anota FAC/2026/0381: o esta factura sobra (duplicada o reemplazada), o la cuota anota la equivocada. |
| FAC/2026/0382 | 2026-10-29 | JUDESUR | CRC 6 208 333,59 | pagada en parte | — | La cuenta solo tiene la «Facturación importada», que no genera cuotas nuevas: falta el servicio real o el cobro a mano. |
| FAC/2026/0384 | 2026-10-30 | RC Inmobiliaria | USD 580,00 | pagada | — | Las cuotas por este monto llegan hasta 2026-09 (FAC/2026/0342) y para 2026-10 no hay: falta la cuota (o alargar el servicio). |
| INV-73 | 2026-11-02 | Visual Branding | USD 1 780,00 | sin pagar | — | ¿De más? La cuota de 2026-11 por el mismo monto ya anota INV-95: o esta factura sobra (duplicada o reemplazada), o la cuota anota la equivocada. |
| INV-83 | 2026-11-03 | Visual Branding | USD 1 780,00 | sin pagar | — | ¿De más? La cuota de 2026-11 por el mismo monto ya anota INV-95: o esta factura sobra (duplicada o reemplazada), o la cuota anota la equivocada. |
| FAC/2026/0386 | 2026-11-05 | RC Inmobiliaria | USD 2 812,50 | pagada | — | Tiene servicio (ACUERDO MACRO DE EVOLUCIÓN CONTINUA), pero ninguna cuota calza: falta crear el cobro. |
| INV-74 | 2026-11-09 | Multiquimica | USD 1 627,00 | sin pagar | — | ¿De más? La cuota de 2026-11 por el mismo monto ya anota INV-99: o esta factura sobra (duplicada o reemplazada), o la cuota anota la equivocada. |
| FAC/2026/0387 | 2026-11-11 | Electrocaribe | USD 45,00 | pagada | — | Las cuotas por este monto llegan hasta 2026-07 (FAC/2026/0315) y para 2026-11 no hay: falta la cuota (o alargar el servicio). |
| FAC/2026/0388 | 2026-11-12 | Seléctrica | USD 45,00 | sin pagar | — | Las cuotas por este monto llegan hasta 2026-08 (FAC/2026/0341) y para 2026-11 no hay: falta la cuota (o alargar el servicio). |
| INV-79 | 2026-11-17 | Discover Puerto Rico | USD 1 233,33 | sin pagar | — | Las cuotas por este monto llegan hasta 2026-10 (INV-100) y para 2026-11 no hay: falta la cuota (o alargar el servicio). |
| FAC/2026/0390 | 2026-11-18 | RC Inmobiliaria | USD 580,00 | pagada | — | Las cuotas por este monto llegan hasta 2026-09 (FAC/2026/0342) y para 2026-11 no hay: falta la cuota (o alargar el servicio). |
| INV-80 | 2026-11-22 | Club de Amantes del Vino | USD 1 880,00 | sin pagar | — | Tiene servicio (implementaciones-internacionale:cav · CAV · Optimización de CRM), pero ninguna cuota calza: falta crear el cobro. |
| FAC/2026/0394 | 2026-11-23 | Electrocaribe | USD 45,00 | sin pagar | — | Las cuotas por este monto llegan hasta 2026-07 (FAC/2026/0315) y para 2026-11 no hay: falta la cuota (o alargar el servicio). |
| FAC/2026/0397 | 2026-11-27 | Amvac Latam | USD 605,84 | sin pagar | — | Tiene servicio (sitios-web-cr:amvac · Amvac), pero ninguna cuota calza: falta crear el cobro. |
| FAC/2026/0398 | 2026-11-27 | kölbi | CRC 20 796 460,17 | sin pagar | — | La cuenta solo tiene la «Facturación importada», que no genera cuotas nuevas: falta el servicio real o el cobro a mano. |
| FAC/2026/0413 | 2026-12-08 | RC Inmobiliaria | USD 580,00 | pagada | — | Las cuotas por este monto llegan hasta 2026-09 (FAC/2026/0342) y para 2026-12 no hay: falta la cuota (o alargar el servicio). |

## C · No hay servicio en Nexus (falta la cuenta o el servicio) — 18 facturas · USD 17 693,14 + CRC 2 802 942,00

| Factura | Fecha | Cliente | Monto sin IVA | Allá | La cuota de Nexus | Por qué |
|---|---|---|---|---|---|---|
| FAC/2026/0202 | 2026-01-28 | B B CONSULTORES ARTAVIA SOCIEDAD ANONIMA | USD 1 275,00 | pagada | — | El cliente no existe en Nexus: falta la empresa, su cuenta de cobro y el servicio. |
| INV-11 | 2026-02-04 | Atom Chat INC | USD 2 796,75 | pagada | — | El cliente no existe en Nexus: falta la empresa, su cuenta de cobro y el servicio. |
| FAC/2026/0220 | 2026-03-02 | FRUITPOINT DE COSTA RICA SOCIEDAD DE RESPONSABILIDAD LIMITADA | USD 1 110,00 | pagada | — | El cliente no existe en Nexus: falta la empresa, su cuenta de cobro y el servicio. |
| FAC/2026/0222 | 2026-03-04 | FRUITPOINT DE COSTA RICA SOCIEDAD DE RESPONSABILIDAD LIMITADA | USD 1 110,00 | sin pagar | — | El cliente no existe en Nexus: falta la empresa, su cuenta de cobro y el servicio. |
| INV-21 | 2026-05-14 | Atom Chat INC | USD 2 849,25 | pagada | — | El cliente no existe en Nexus: falta la empresa, su cuenta de cobro y el servicio. |
| INV-26 | 2026-06-05 | INSIDER DIGITAL SOCIEDAD ANONIMA DE CAPITAL VARIABLE / IDI220418NB4 | USD 5 226,00 | pagada | — | El cliente no existe en Nexus: falta la empresa, su cuenta de cobro y el servicio. |
| FAC/2026/0297 | 2026-06-15 | FRUITPOINT DE COSTA RICA SOCIEDAD DE RESPONSABILIDAD LIMITADA | USD 447,00 | pagada | — | El cliente no existe en Nexus: falta la empresa, su cuenta de cobro y el servicio. |
| INV-27 | 2026-06-30 | INSIDER DIGITAL SOCIEDAD ANONIMA DE CAPITAL VARIABLE / IDI220418NB4 | USD 120,91 | pagada | — | El cliente no existe en Nexus: falta la empresa, su cuenta de cobro y el servicio. |
| INV-44 | 2026-07-23 | Navis One Lab LLC I EIN: 33-4173770 | USD 938,23 | pagada | — | El cliente no existe en Nexus: falta la empresa, su cuenta de cobro y el servicio. |
| FAC/2026/0358 | 2026-09-25 | AGRIKOVA SOCIEDAD ANONIMA | CRC 28 500,00 | pagada | — | El cliente no existe en Nexus: falta la empresa, su cuenta de cobro y el servicio. |
| FAC/2026/0371 | 2026-10-14 | ASOCIACION SOLIDARISTA DE EMPLEADOS DE FINCA MUELLE Y AFINES | CRC 153 000,00 | pagada | — | El cliente no existe en Nexus: falta la empresa, su cuenta de cobro y el servicio. |
| FAC/2026/0374 | 2026-10-21 | Consorcio Técnico Agrícola, CTA Soluciones S.A | CRC 142 500,00 | pagada | — | El cliente no existe en Nexus: falta la empresa, su cuenta de cobro y el servicio. |
| FAC/2026/0378 | 2026-10-28 | B B CONSULTORES ARTAVIA SOCIEDAD ANONIMA | CRC 1 308 942,00 | pagada | — | El cliente no existe en Nexus: falta la empresa, su cuenta de cobro y el servicio. |
| INV-82 | 2026-10-29 | Navis One Lab LLC I EIN: 33-4173770 | USD 570,00 | pagada | — | El cliente no existe en Nexus: falta la empresa, su cuenta de cobro y el servicio. |
| FAC/2026/0389 | 2026-11-12 | ASOCIACION SOLIDARISTA DE EMPLEADOS DE FINCA MUELLE Y AFINES | CRC 102 000,00 | pagada | — | El cliente no existe en Nexus: falta la empresa, su cuenta de cobro y el servicio. |
| INV-88 | 2026-11-20 | DUORENTAN SOCIEDAD ANÓNIMAI159475 | USD 1 250,00 | sin pagar | — | El cliente no existe en Nexus: falta la empresa, su cuenta de cobro y el servicio. |
| FAC/2026/0399 | 2026-11-30 | MUNICIPALIDAD DE CARRILLO GUANACASTE | CRC 915 000,00 | sin pagar | — | El cliente no existe en Nexus: falta la empresa, su cuenta de cobro y el servicio. |
| FAC/2026/0411 | 2026-12-02 | ALPIÑA DE COSTA RICA SOCIEDAD ANONIMA | CRC 153 000,00 | sin pagar | — | El cliente no existe en Nexus: falta la empresa, su cuenta de cobro y el servicio. |

## D · No es venta: aliados, entre empresas o en cero — 4 facturas · USD 29 387,00

| Factura | Fecha | Cliente | Monto sin IVA | Allá | La cuota de Nexus | Por qué |
|---|---|---|---|---|---|---|
| FAC/2026/0370 | 2026-10-12 | HubSpot, Inc | USD 6 000,00 | pagada en parte | — | Es a un aliado (HubSpot, Inc): la comisión va a «Aliados», no a lo facturado a clientes. |
| INV-81 | 2026-10-28 | CR Smarteam S.A - 3101813655 | USD 15 000,00 | sin pagar | — | Es entre empresas: la factura es a CR Smarteam, una sociedad de Smarteam. |
| FAC/2026/0385 | 2026-11-03 | Smarteam Consultora LLC | USD 8 387,00 | pagada | — | Es entre empresas: la factura es a Smarteam Consultora LLC, una sociedad de Smarteam. |
| FAC/2026/0393 | 2026-11-23 | Cemaco · Costa Rica | USD 0,00 | pagada | — | Factura en cero: no mueve plata. |

## Pagadas en Odoo o Mercury con su cobro todavía sin cobrar — 4 facturas

| Factura | Fecha | Cliente | Monto sin IVA | Allá | La cuota de Nexus | Por qué no se cobró sola |
|---|---|---|---|---|---|---|
| FAC/2026/0332 | 2026-08-26 | kölbi | USD 13 475,00 | pagada | 2026-08 USD 13 475,00 (por_cobrar) | Una persona la sacó de Cobrado alguna vez: el sistema no la vuelve a cobrar solo. Se cobra a mano en «Lo pagado». |
| FAC/2026/0334 | 2026-09-03 | kölbi | USD 13 475,00 | pagada | 2026-09 USD 13 475,00 (por_cobrar) | Una persona la sacó de Cobrado alguna vez: el sistema no la vuelve a cobrar solo. Se cobra a mano en «Lo pagado». |
| FAC/2026/0365 | 2026-10-02 | Librería Internacional | USD 2 350,00 | pagada | 2026-10 USD 2 655,50 (programado) | Está en «Lo pagado» esperando a una persona: La cuota está cargada con el IVA y la factura sin IVA es menor: corrige el monto con «Usar el monto de la factura» en «Lo que no cuadra». |
| INV-60 | 2026-10-15 | Ferreteria Noelito | USD 289,00 | pagada | 2026-10 USD 289,00 (programado) | «Lo pagado» la pegó, pero no sabe el día del pago: no hay un depósito en Mercury que calce (tarjeta o pago por fuera) y la copia no sabe en qué mes pasó a pagada. Se cobra a mano en «Lo pagado» con la fecha. |

Lo que dice cada una, en simple:

- **Publimark 0332 y 0334 (kölbi, US$13.475 cada una).** Estuvieron cobradas en Nexus. El 16 de octubre Elías las
  devolvió a «Por cobrar» porque Alex, revisando el estado de cuenta del BAC, dijo que seguían pendientes. Hoy Odoo
  las da pagadas. Como una persona dijo que no había entrado, el sistema no las vuelve a cobrar solo (así está hecho a
  propósito). **Alex:** si el pago ya entró, se cobran a mano en Conciliación › «Lo pagado».
- **Desarrollos Culturales 0365 (Librería Internacional).** La cuota se cargó con el IVA (US$2.655,50) y la factura sin
  IVA es de US$2.350. Una cuota con el monto mal nunca se cobra sola. Se corrige con «Usar el monto de la factura» en
  «Lo que no cuadra» y después se confirma en «Lo pagado».
- **INV-60 de Ferretería Noelito (Mercury).** No hay un depósito en Mercury que calce, porque se pagó con tarjeta o por
  fuera, así que «Lo pagado» no sabe qué día se pagó. Se cobra a mano con la fecha.

## Cuánto cambiaría lo facturado por mes en el punto de equilibrio (US$, al tipo de cambio del mes)

Lo seguro (A) casi no mueve lo facturado: esas cuotas ya están cobradas, y lo cobrado cuenta en el mes del pago. Lo que falta está en B y en C. Octubre pasaría de unos US$77.000 a unos US$117.000, y noviembre de US$28.000 a US$82.000, si se crean las cuotas de B.

Las facturas de B y C se cuentan en el mes de la factura; si ya están pagadas, el punto de equilibrio las pondría en el mes del pago. B no cuenta las «¿de más?».

| Mes | Facturado hoy | + A (lo seguro) | + B (si se crean los cobros) | + C (si se crean cuenta y servicio) | Con A y B |
|---|---|---|---|---|---|
| ene | 62 383 | — | +1 620 | +1 275 | 64 003 |
| feb | 29 473 | — | +4 040 | +2 797 | 33 513 |
| mar | 40 624 | — | +8 028 | +2 220 | 48 652 |
| abr | 32 227 | — | — | — | 32 227 |
| may | 18 025 | — | +1 940 | +2 849 | 19 965 |
| jun | 18 409 | — | +4 860 | +5 794 | 23 269 |
| jul | 40 440 | — | +1 350 | +938 | 41 790 |
| ago | 34 395 | — | — | — | 34 395 |
| sep | 54 190 | — | +545 | +63 | 54 735 |
| oct | 76 862 | — | +40 443 | +4 083 | 117 306 |
| nov | 28 352 | — | +53 510 | +3 512 | 81 862 |
| dic | 34 207 | +289 | +580 | +343 | 35 076 |

## Cuántas facturas por mes y por grupo

| Mes | A | A con duda | B | C | D |
|---|---|---|---|---|---|
| ene | — | 1 | 1 | 1 | — |
| feb | 1 | — | 4 | 1 | — |
| mar | 1 | 1 | 2 | 2 | — |
| abr | 1 | 1 | — | — | — |
| may | — | — | 3 | 1 | — |
| jun | 1 | — | 1 | 3 | — |
| jul | — | 2 | 1 | 1 | — |
| sep | — | 1 | 2 | 1 | — |
| oct | — | 1 | 7 | 4 | 2 |
| nov | — | — | 12 | 3 | 2 |
| dic | 1 | — | 1 | 1 | — |

De las 5 del grupo A, 3 ya están en «Lo pagado» esperando a que una persona las confirme.

## Cómo se aplica lo seguro (grupo A), cuando Alex y Elías lo aprueben

El script solo escribe el grupo A:
- anota el número de la factura en su cuota;
- si la cuota no estaba facturada, le pone la fecha de la factura;
- nunca cambia un estado ni un monto;
- cada cuota queda con su línea en la bitácora y la firma de quien lo corre;
- respalda las tablas antes de escribir.

Primero el simulacro (lo que se ve en este documento), en la carpeta del proyecto:

```powershell
npx tsx scripts/conciliacion-facturas-2026.ts
```

Para aplicar, con la firma de una persona del equipo:

```powershell
$env:ALLOW_PROD_WRITE="1"; npx tsx scripts/conciliacion-facturas-2026.ts --apply --firma alguien@smarteamcr.com
```

Lo de «A con duda», B y C no lo escribe ningún script: cada fila pide una decisión, como crear una cuota, anular una
factura o crear la cuenta.

La regla vive en `lib/cobranza/libro/facturas-sin-cobro.ts`, con sus pruebas. Es más ancha que la de «Lo pagado», a
propósito:
- acepta hasta 1 unidad de diferencia en el monto;
- acepta hasta 62 días entre la factura y la cuota;
- combina de 2 a 5 cuotas.

Lo hace porque una persona mira cada fila antes de aplicar, y lo único que se escribe es el número.
