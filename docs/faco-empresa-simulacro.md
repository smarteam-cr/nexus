# FACO arriba de sus unidades — propuesta y simulacro (1 dic 2026)

> Solo lectura contra producción. **Nada aplicado.** Configuración: `scripts/lib/unidades.ts › faco` (paso 1) y
> `scripts/lib/empresas-arriba.ts › faco` (paso 2). Decisiones: DECISIONS «La empresa arriba de sus unidades» y
> «Una empresa con varias unidades». Espera el OK de Elías y las respuestas de abajo.

## Lo medido (producción, 1 dic)

- **HubSpot es UNA empresa.** La de Honda (50330391639) y la de Faco (45945447173) se fusionaron el 8 nov en
  60822951236 (`FusionDeHubspot`). Ninguna ficha tiene 60822951236; las dos ids viejas responden con la misma empresa.
  La copia de HubSpot de las dos fichas está vacía (0 contactos, correos, tickets y negocios): se mira aparte.
- **La gente usa los dos correos.** Casi todos tienen @facocr.com y @hondafaco.com (gvega, mespinoza, pleiton, rjimenez,
  larias, lmonge, equesada…). hondafaco.com dominó hasta septiembre; desde octubre, facocr.com. Ningún dominio separa
  las marcas: las separa el título.
- **Las marcas en los títulos:** Honda («FACO Honda - Recurrente», rjimenez), Usados («FACO Usados - Recurrente»,
  aquesada), Leapmotor («FACO Leapmotors - Recurrente», mmendez; «… | LEAPMOTOR & SMARTEAM» de ene–mar). Lo del grupo
  entero: Integración Intelisis (larias, lmonge, equesada, amairena, AST Soft), «Recurrencia gerencia FACO», marketing
  («FACO Recurrente», malfarom) y las «Capacitación Ventas 1–5» (vendedores de varias marcas).
- **Proyectos:** en Honda, «PLAN DE CONTINUIDAD | HONDA FACO» (SmartLoop, Implementación, y uno en Exploración),
  «FACO · SmartLoop (prueba)» con su preventa. En Faco, «FACO - Integración Intelisis» (Implementación HubSpot) y «FACO»
  (Desarrollo, Exploración, de Alexander), los dos del 28 oct. El SmartLoop atiende a todas las marcas aunque se llame
  «HONDA FACO».

## Lo que quedaría (la propuesta recomendada)

| Ficha | Hoy | Queda | Dominios | Empresa de HubSpot | Proyectos | Reuniones (estado final) |
|---|---|---|---|---|---|---|
| **FACO** (empresa, nueva) | — | tipo Empresa | facocr.com | 45945447173 (= 60822951236) | ninguno | ninguna |
| FACO · Corporativo | «Faco» | unidad | — | — | Integración Intelisis, FACO (Desarrollo) | 26 |
| FACO · Honda | «Honda Costa Rica» | unidad | hondafaco.com, hondacostarica.com | suelta la suya | PLAN DE CONTINUIDAD ×2, SmartLoop (prueba) | 90 |
| FACO · Usados | — | unidad nueva | — | — | ninguno | 9 |
| FACO · Leapmotor | — | unidad nueva | — | — | ninguno | 22 |
| Por decidir | | | | | | 73 |

Estado final = las cinco fichas como quedan después de los dos pasos, con el resolver de hoy (224 reuniones miradas).
Las 6 reuniones de INV1 («Honda CR: Landing Page», «Campaña email marketing Honda», «Revisión de gestión de
segmentación | Honda», «Conexión formulario | Honda», «Revisión soporte Honda», «HONDA FACO | SMARTEAM») vuelven a
FACO · Honda por el título y sus vínculos al Plan de continuidad dejan de cruzar.

Siglas de Corporativo: «Integración», «Intelisis», «Gerencia». Valen solo junto a «FACO» en el título (la marca del
grupo), así que no le quitan reuniones a otros clientes.

### Por decidir (73), en tres grupos

1. **26 internas de Smarteam con «Honda» sin «FACO» en el título** («Revisión Honda», «Tentativo Recurrencia Gerencia
   HONDA», «HONDA HAND-OFF»…). Hoy son de Honda. Con la marca «FACO» compartida, una unidad solo se nombra si el título
   dice «FACO» (la regla de Cemaco, para que «Ecuador» no se lleve reuniones ajenas). El paso 1 no las toca; la
   resolución siguiente las deja sin dueña.
2. **41 del grupo entero o sin marca clara en el título**: «FACO Recurrente» (8), «Capacitación Ventas 1–5 y Recepción» (6),
   «FACO» a secas (5), los RevOps del 10–11 sep, «Kick off | FACO - SMARTEAM», «Informe de avances».
3. **6 que nombran dos marcas**: «HONDA FACO | USADOS | …», «Honda FACO: Leads página Leapmotor», «FACO Honda y
   Leapmotor - Recurrente».

Tres de ellas tienen un vínculo que puso una persona y frenan el `--apply` del paso 1 hasta que se asignen en
`aMano.reuniones`: «FACO Informe de avances de Septiembre» (2 oct), «FACO» (5 oct) y «FACO Recurrente» (29 sep). Las tres
cuelgan de «FACO · SmartLoop (prueba)»; Nexus sugiere FACO · Honda.

### Lo que cuesta

- **121 vínculos reunión–proyecto se sueltan**: 57 de reuniones que quedan por decidir y 64 de reuniones que pasan a una
  unidad sin ese proyecto (las de Usados y Leapmotor dejan el Plan de continuidad y la Integración; las de Honda dejan
  la Integración y «FACO»). Usados y Leapmotor nacen sin proyecto: sus reuniones no alimentan ningún documento hasta
  que tengan uno.
- Filas que se mudan con su reunión: 99 hechos, 19 tareas, 2 pendientes viejos.
- Corporativo deja de escribir en HubSpot (como AE): siguiente paso, encargado y notas hacia HubSpot se apagan en ella.

## Las otras formas que se midieron (estado final)

| Variante | Honda | Corporativo | Usados | Leapmotor | Por decidir | Vínculos que se sueltan |
|---|---|---|---|---|---|---|
| **Recomendada**: 4 unidades, Corporativo con siglas | 90 | 26 | 9 | 22 | 73 | 121 |
| 4 unidades, Corporativo sin siglas | 97* | 0* | 9* | 21* | 65* | — |
| 4 unidades, hondafaco.com sube a la empresa | 89 | 26 | 9 | 22 | 73 (+1 se va a otra ficha) | — |
| 4 unidades, Honda sin «FACO» en el nombre («Honda Costa Rica») | 115 | 0 | 9 | 23 | 76 | — |
| 2 unidades: Honda lleva Usados y Leapmotor como siglas | 125 | 49 | — | — | 46 | 83 |

\* Medido con el paso 1 solo (el dominio todavía en Corporativo); la integración entera quedaba por decidir.

- Subir hondafaco.com no cambia nada y pide tocar el script: se queda en Honda.
- Quitar «FACO» del nombre de Honda recupera solo 9 internas y obliga a quitarle las siglas a Corporativo (sueltas, sin
  la marca, «Integración» se llevaría reuniones de cualquier cliente).
- Dos unidades deja menos por decidir y menos vínculos sueltos, pero «FACO · Honda» sería en realidad «las marcas».

## En qué orden se aplicaría

1. Elías responde las preguntas. Se ajusta `aMano` (las 3 que frenan y lo que decida de los por decidir).
2. `npm run check:invariants` (la foto de antes).
3. Paso 1: `ALLOW_PROD_WRITE=1 SIN_RESPALDO=1 npx tsx scripts/separar-en-unidades.ts --empresa faco --apply`. Renombra las
   dos fichas, crea Usados y Leapmotor, mueve las reuniones con sus vínculos y filas.
4. Paso 2: sumar los ids de Usados y Leapmotor a `empresas-arriba.ts › faco` y quitar Honda de `sueltasAntes`.
   Simulacro (`npx tsx scripts/crear-empresa-de-unidades.ts --empresa faco`): tiene que dar «Ninguna reunión cambia de
   dueño» (el `--apply` se frena con cualquier diferencia).
5. `ALLOW_PROD_WRITE=1 SIN_RESPALDO=1 npx tsx scripts/crear-empresa-de-unidades.ts --empresa faco --apply --con-ok-de-elias`.
6. `npm run check:invariants` otra vez: INV1 sin FACO.

No hace falta SQL ni deploy: el tipo Empresa y las reglas de unidades ya están en producción (TEC, Cemaco y Teamnet).

## Paso 2 hoy (con las dos fichas que existen, solo para validar el plan)

El plan vale: crea «FACO» (tipo Empresa) con facocr.com y la empresa de HubSpot 45945447173, y le quita las dos a Faco.
Marca 80 reuniones que cambiarían porque el paso 1 todavía no corrió; el `--apply` no correría así.

---

## Simulacro del paso 1, completo (`scripts/separar-en-unidades.ts --empresa faco`)

# Separar «FACO» en unidades — SIMULACRO (no escribe)

## 1. Las fichas

| Unidad | Hoy | Queda | Siglas | Dominios | Empresa de HubSpot |
|---|---|---|---|---|---|
| CORP (principal) | «Faco» | «FACO · Corporativo» | Integración, Intelisis, Gerencia | facocr.com | 45945447173 |
| HONDA | «Honda Costa Rica» | «FACO · Honda» |  | hondafaco.com, hondacostarica.com | 50330391639 → (ninguna) |
| USADOS | (nueva) | «FACO · Usados» |  | (los de «FACO · Corporativo») | (ninguna) |
| LEAP | (nueva) | «FACO · Leapmotor» | Leapmotors | (los de «FACO · Corporativo») | (ninguna) |

## 2. Las reuniones: 192, a qué unidad y por qué

Gente aprendida del título de las reuniones: FACO · Honda 33 · FACO · Leapmotor 9 · FACO · Corporativo 5 · FACO · Usados 1.

| Unidad | por el título | por la gente que confirmó el equipo | por la gente | por el dominio | a mano | Total |
|---|---|---|---|---|---|---|
| FACO · Corporativo | 23 | 0 | 3 | 0 | 0 | **26** |
| FACO · Honda | 78 | 0 | 11 | 8 | 0 | **97** |
| FACO · Usados | 9 | 0 | 0 | 0 | 0 | **9** |
| FACO · Leapmotor | 20 | 0 | 1 | 0 | 0 | **21** |
| **Por decidir** | el título nombra a dos: 6 · sin pista: 11 · hay gente de dos unidades: 22 | | | | | **39** |

### Cambian de ficha: 66

- 2025-09-16 · Demo Interna - Honda Faco · sin dueña → **FACO · Honda** (por el título)
- 2025-10-03 · Nicolás  / Alejandra - updates/ alineación conf. - Honda-Faco · sin dueña → **FACO · Honda** (por el título)
- 2025-12-18 · HONDA FACO | PLAN 2026 · FACO · Corporativo → **FACO · Honda** (por el título)
- 2026-01-21 · Capacitación **PRESENCIAL** | LEAPMOTOR & SMARTEAM · FACO · Corporativo → **FACO · Leapmotor** (por el título)
- 2026-01-21 · Capacitación Marketing | Honda & Smarteam · FACO · Corporativo → **FACO · Honda** (por el título)
- 2026-02-06 · Sesión de Alineación | LEAPMOTOR & SMARTEAM · FACO · Corporativo → **FACO · Leapmotor** (por el título)
- 2026-02-09 · Conexión formularios Sitio web con HubSpot  | LEAPMOTOR & SMARTEAM · FACO · Corporativo → **FACO · Leapmotor** (por el título)
- 2026-02-09 · Conexión formularios Sitio web con HubSpot  | LEAPMOTOR & SMARTEAM · FACO · Corporativo → **FACO · Leapmotor** (por el título)
- 2026-02-11 · Creación de landing | FACO Honda · FACO · Corporativo → **FACO · Honda** (por el título)
- 2026-02-11 · Capacitación en Marketing | LEAPMOTOR & SMARTEAM · FACO · Honda → **FACO · Leapmotor** (por el título)
- 2026-02-19 · Capacitación en Marketing (Parte II) | LEAPMOTOR & SMARTEAM · FACO · Honda → **FACO · Leapmotor** (por el título)
- 2026-02-20 · PRESENCIAL | CAPACITACIÓN | USADOS + NUEVOS · FACO · Honda → **FACO · Usados** (por el título)
- 2026-02-25 · Soporte: Propiedad "modelo de interés"- migración | LEAPMOTORS & SMARTEAM · FACO · Corporativo → **FACO · Honda** (por la gente)
- 2026-03-02 · Honda CR: Landing Page · FACO · Corporativo → **FACO · Honda** (por el título)
- 2026-03-02 · Alineación de pendientes | LEAPMOTOR & SMARTEAM · FACO · Corporativo → **FACO · Leapmotor** (por el título)
- 2026-03-02 · Lore y Ale | Migración de propiedades caso Faco-Leapmotor · FACO · Corporativo → **FACO · Leapmotor** (por el título)
- 2026-03-03 · Conexión de formularios de pauta con HubSpot | LEAPMOTOR & SMARTEAM · FACO · Corporativo → **FACO · Leapmotor** (por el título)
- 2026-03-10 · Guía de email marketing | LEAPMOTOR & SMARTEAM · FACO · Corporativo → **FACO · Leapmotor** (por el título)
- 2026-03-12 · Guía de email marketing  [Parte 2] | LEAPMOTOR & SMARTEAM · FACO · Corporativo → **FACO · Leapmotor** (por el título)
- 2026-03-16 · Conexión de cuentas | Leapmotor & Smarteam · FACO · Corporativo → **FACO · Leapmotor** (por el título)
- 2026-03-17 · Guía de email marketing  [Parte 3] | LEAPMOTOR & SMARTEAM · FACO · Corporativo → **FACO · Leapmotor** (por el título)
- 2026-03-19 · Alineación y homologación de cronograma | Leapmotor & Smarteam · FACO · Corporativo → **FACO · Leapmotor** (por el título)
- 2026-03-25 · Campaña email marketing Honda · FACO · Corporativo → **FACO · Honda** (por el título)
- 2026-04-30 · Revisión de gestión de segmentación | Honda & Smarteam · FACO · Corporativo → **FACO · Honda** (por el título)
- 2026-06-02 · **Tentativo Recurrencia Ventas HONDA | FACO · sin dueña → **FACO · Honda** (por el título)
- 2026-07-02 · Conexión formulario | Honda · FACO · Corporativo → **FACO · Honda** (por el título)
- 2026-07-07 · **Tentativo Recurrencia Ventas HONDA | FACO · sin dueña → **FACO · Honda** (por el título)
- 2026-07-20 · Revisión soporte Honda · FACO · Corporativo → **FACO · Honda** (por el título)
- 2026-08-04 · **Tentativo Recurrencia Ventas HONDA | FACO · sin dueña → **FACO · Honda** (por el título)
- 2026-08-18 · HONDA FACO | SMARTEAM · FACO · Corporativo → **FACO · Honda** (por el título)
- 2026-08-21 · FACO | INFORME HUBSPOT · FACO · Corporativo → **FACO · Honda** (por la gente)
- 2026-08-24 · Alexander / Marco | FACO HONDA · sin dueña → **FACO · Honda** (por el título)
- 2026-09-01 · **Tentativo Recurrencia Ventas HONDA | FACO · sin dueña → **FACO · Honda** (por el título)
- 2026-09-22 · FACO: Exploración de Integración · FACO · Honda → **FACO · Corporativo** (por el título)
- 2026-10-02 · FACO - Presentación Plan de Trabajo - Integración · FACO · Honda → **FACO · Corporativo** (por el título)
- 2026-10-06 · FACO Recurrente · FACO · Corporativo → **FACO · Leapmotor** (por la gente)
- 2026-10-06 · **Tentativo Recurrencia Ventas HONDA | FACO · sin dueña → **FACO · Honda** (por el título)
- 2026-10-12 · FACO Usados - Recurrente · FACO · Corporativo → **FACO · Usados** (por el título)
- 2026-10-12 · FACO Honda - Recurrente · FACO · Corporativo → **FACO · Honda** (por el título)
- 2026-10-13 · FACO Leapmotors - Recurrente · FACO · Corporativo → **FACO · Leapmotor** (por el título)
- 2026-10-19 · FACO Usados - Recurrente · FACO · Corporativo → **FACO · Usados** (por el título)
- 2026-10-19 · FACO Honda - Recurrente · FACO · Corporativo → **FACO · Honda** (por el título)
- 2026-10-20 · FACO Leapmotors - Recurrente · FACO · Corporativo → **FACO · Leapmotor** (por el título)
- 2026-10-21 · Contratos de Honda Faco · sin dueña → **FACO · Honda** (por el título)
- 2026-10-26 · FACO Usados - Recurrente · FACO · Corporativo → **FACO · Usados** (por el título)
- 2026-10-26 · FACO Honda - Recurrente · FACO · Corporativo → **FACO · Honda** (por el título)
- 2026-10-27 · FACO Leapmotors - Recurrente · FACO · Corporativo → **FACO · Leapmotor** (por el título)
- 2026-11-02 · FACO Usados - Recurrente · FACO · Corporativo → **FACO · Usados** (por el título)
- 2026-11-02 · FACO Honda - Recurrente · FACO · Corporativo → **FACO · Honda** (por el título)
- 2026-11-03 · **Tentativo Recurrencia Ventas HONDA | FACO · sin dueña → **FACO · Honda** (por el título)
- 2026-11-03 · FACO Leapmotors - Recurrente · FACO · Corporativo → **FACO · Leapmotor** (por el título)
- 2026-11-09 · Integración FACO: Sesión 4 Exploración · FACO · Honda → **FACO · Corporativo** (por el título)
- 2026-11-11 · Integración FACO: Sesión 5 Exploración · FACO · Honda → **FACO · Corporativo** (por el título)
- 2026-11-12 · FACO Usados - Recurrente · FACO · Corporativo → **FACO · Usados** (por el título)
- 2026-11-12 · FACO Honda - Recurrente · FACO · Corporativo → **FACO · Honda** (por el título)
- 2026-11-16 · FACO Honda - Recurrente · FACO · Corporativo → **FACO · Honda** (por el título)
- 2026-11-16 · Integración FACO: Sesión 6 Exploración · FACO · Honda → **FACO · Corporativo** (por el título)
- 2026-11-17 · FACO Leapmotors - Recurrente · FACO · Corporativo → **FACO · Leapmotor** (por el título)
- 2026-11-18 · FACO Usados - Recurrente · FACO · Corporativo → **FACO · Usados** (por el título)
- 2026-11-24 · FACO Leapmotors - Recurrente · FACO · Corporativo → **FACO · Leapmotor** (por el título)
- 2026-11-26 · FACO Usados - Recurrente · FACO · Corporativo → **FACO · Usados** (por el título)
- 2026-11-26 · FACO Honda - Recurrente · FACO · Corporativo → **FACO · Honda** (por el título)
- 2026-11-30 · FACO Usados - Recurrente · FACO · Corporativo → **FACO · Usados** (por el título)
- 2026-12-01 · **Tentativo Recurrencia Ventas HONDA | FACO · sin dueña → **FACO · Honda** (por el título)
- 2032-04-06 · **Tentativo Recurrencia Ventas HONDA | FACO · sin dueña → **FACO · Honda** (por el título)
- 2032-05-04 · **Tentativo Recurrencia Ventas HONDA | FACO · sin dueña → **FACO · Honda** (por el título)

### Por decidir (quedan a la vista en /sessions para asignarlas a mano): 39

- 2026-01-09 · Capacitación pipeline Leapmotor | Honda & Smarteam · el título nombra a dos · hondafaco.com, facocr.com · `gmeet_3em47mcuee1jd24jlhrjk3m450`
- 2026-02-13 · Demo de Funcionalidad: Pipelines Autos Usados **PRESENCIAL**  | LEAPMOTOR & SMARTEAM · el título nombra a dos · hondafaco.com, facocr.com · `gmeet_0v9ejt7q1olq6hv2rc4ru2k2rv`
- 2026-03-02 · HONDA FACO | USADOS | Mijail + Miriam · el título nombra a dos · hondafaco.com, facocr.com · `gmeet_05djq9jrkgnja39aldabf5429t`
- 2026-03-02 · HONDA FACO | USADOS | GONZALO + JOSE PABLO · el título nombra a dos · hondafaco.com, facocr.com · hoy en «PLAN DE CONTINUIDAD | HONDA FACO», «FACO · SmartLoop (prueba)» · `gmeet_12okn7q86jgma4q7i2mtjqr5o3`
- 2026-03-26 · Honda FACO: Leads página Leapmotor · el título nombra a dos · facocr.com · hoy en «FACO - Integración Intelisis» · `gmeet_063fnq52cj5mg6d1orffojli42`
- 2026-05-05 · Alineación de cronograma de ventas para gerencias | FACO & SMARTEAM · sin pista · (solo gente de Smarteam) · hoy en «FACO - Integración Intelisis» · `gmeet_1dnef8ehgvg53eqco4vfrj8p96`
- 2026-07-08 · Alineación y diagnóstico | Faco & Smarteam · hay gente de dos unidades · facocr.com, hondafaco.com · hoy en «PLAN DE CONTINUIDAD | HONDA FACO», «FACO · SmartLoop (prueba)» · `gmeet_0t90n11nuicgb660uqtgdivrr1`
- 2026-08-17 · Revisión de Diagnóstico de Rendimiento | Smarteam · sin pista · facocr.com · hoy en «FACO - Integración Intelisis» · `gmeet_q6p8tbfuo2plu2vlsht7thieqc`
- 2026-09-07 · Sales & Service Handoff | FACO · sin pista · (solo gente de Smarteam) · hoy en «FACO - Integración Intelisis» · `gmeet_38q1n15t23rmj5g910vc0a09qu`
- 2026-09-10 · USADOS: RevOps · hay gente de dos unidades · hondafaco.com, facocr.com · hoy en «PLAN DE CONTINUIDAD | HONDA FACO», «PLAN DE CONTINUIDAD | HONDA FACO», «FACO · SmartLoop (prueba)» · `gmeet_08oqp79qb5hsfem24jpcjbadms`
- 2026-09-10 · LEAPMOTOR: RevOps · hay gente de dos unidades · hondafaco.com, facocr.com · hoy en «PLAN DE CONTINUIDAD | HONDA FACO», «PLAN DE CONTINUIDAD | HONDA FACO», «FACO · SmartLoop (prueba)» · `gmeet_6k5nqm7087pme6a5cmqh8870km`
- 2026-09-10 · NUEVOS: RevOps · hay gente de dos unidades · hondafaco.com, facocr.com · hoy en «PLAN DE CONTINUIDAD | HONDA FACO», «FACO · SmartLoop (prueba)» · `gmeet_3mb8c542hd39lpuuc4jec1t5v9`
- 2026-09-14 · Sobre FACO - proximos pasos · sin pista · (solo gente de Smarteam) · hoy en «FACO», «FACO - Integración Intelisis» · `gmeet_00f953khjdqnepovucpan035no`
- 2026-09-29 · FACO Recurrente · hay gente de dos unidades · hondafaco.com, facocr.com · hoy en «PLAN DE CONTINUIDAD | HONDA FACO», «FACO · SmartLoop (prueba)» · `gmeet_5tc7a050junnp9etb36621ildu_20260929T150000Z`
- 2026-10-02 · FACO capacitación marketing - Creación de campañas en HubSpot · hay gente de dos unidades · facocr.com · hoy en «FACO», «FACO - Integración Intelisis» · `gmeet_76v83mfki8s13q7p404g7jtkfo`
- 2026-10-02 · FACO Informe de avances de Septiembre · hay gente de dos unidades · hondafaco.com, facocr.com · hoy en «PLAN DE CONTINUIDAD | HONDA FACO», «FACO · SmartLoop (prueba)» · `gmeet_030fdhb27muq14mj4mu36r7q1c_20261002T190000Z`
- 2026-10-05 · FACO · hay gente de dos unidades · hondafaco.com, facocr.com · hoy en «PLAN DE CONTINUIDAD | HONDA FACO», «FACO · SmartLoop (prueba)» · `gmeet_0jemeseg3b6vannelcr5rmrgag`
- 2026-10-08 · Randall Vega and Andrés Pinzón · sin pista · facocr.com · hoy en «FACO - Integración Intelisis», «FACO» · `gmeet_vdunkuaaksl739rq4ttsiksu7c`
- 2026-10-12 · FACO: Demo Agente de Prospección · hay gente de dos unidades · hondafaco.com, facocr.com · hoy en «PLAN DE CONTINUIDAD | HONDA FACO» · `gmeet_6umhgkbkr81vr4qq302ug73qgb`
- 2026-10-13 · FACO Recurrente · sin pista · facocr.com · hoy en «FACO», «FACO - Integración Intelisis» · `gmeet_5tc7a050junnp9etb36621ildu_20261013T150000Z`
- 2026-10-14 · Campaña correot 75 años FACO · sin pista · facocr.com · hoy en «FACO» · `gmeet_2vsl0hmg8l40019sibqc31d2vk`
- 2026-10-20 · FACO Recurrente · hay gente de dos unidades · facocr.com · hoy en «FACO» · `gmeet_5tc7a050junnp9etb36621ildu_20261020T150000Z`
- 2026-10-21 · Capacitación FACO Ventas - Recepción · hay gente de dos unidades · facocr.com · hoy en «FACO», «FACO - Integración Intelisis» · `gmeet_78b9hh6osjcl55v2sc8id5ms9t`
- 2026-10-22 · FACO - Capacitación Ventas 1 · hay gente de dos unidades · facocr.com · hoy en «FACO - Integración Intelisis», «FACO» · `gmeet_5ln754o78g473muaubfj9fq3p5`
- 2026-10-22 · FACO - Capacitación Ventas 2 · hay gente de dos unidades · facocr.com · hoy en «FACO - Integración Intelisis», «FACO» · `gmeet_322bgrhd2s0q8i5f8ddq94tf8q`
- 2026-10-22 · FACO - Capacitación Ventas 3 · hay gente de dos unidades · facocr.com · hoy en «FACO - Integración Intelisis», «FACO» · `gmeet_6nge0v2kduf7hg8d08ndba3q6m`
- 2026-10-28 · FACO Recurrente · hay gente de dos unidades · facocr.com · hoy en «FACO», «FACO - Integración Intelisis» · `gmeet_5tc7a050junnp9etb36621ildu_20261027T150000Z`
- 2026-10-29 · FACO - Capacitación Ventas 5 · hay gente de dos unidades · facocr.com · hoy en «FACO» · `gmeet_7771enns7mogcq7npcqibtfuj8`
- 2026-10-29 · FACO - Capacitación Ventas 4 · hay gente de dos unidades · facocr.com · hoy en «FACO», «FACO - Integración Intelisis» · `gmeet_7sturtg632sd5rjtd06tgsreoi`
- 2026-11-03 · FACO Recurrente · hay gente de dos unidades · facocr.com · hoy en «FACO» · `gmeet_5tc7a050junnp9etb36621ildu_20261103T150000Z`
- 2026-11-10 · FACO · sin pista · facocr.com · hoy en «FACO», «FACO - Integración Intelisis» · `gmeet_30a23i7n1a9qnqb7lulv2af2sn`
- 2026-11-12 · FACO Recurrente · hay gente de dos unidades · facocr.com · hoy en «FACO» · `gmeet_5tc7a050junnp9etb36621ildu_20261110T150000Z`
- 2026-11-17 · FACO Recurrente · hay gente de dos unidades · facocr.com · hoy en «FACO», «FACO - Integración Intelisis» · `gmeet_5tc7a050junnp9etb36621ildu_20261117T150000Z`
- 2026-11-18 · Proyecto FACO · sin pista · (solo gente de Smarteam) · hoy en «FACO - Integración Intelisis», «FACO» · `gmeet_60pmuld74v5j0al94fcu9sm71g`
- 2026-11-18 · FACO · sin pista · facocr.com · `gmeet_1igesaaji1rppf85uvdae1j0sr`
- 2026-11-27 · FACO Recurrente · hay gente de dos unidades · facocr.com · hoy en «FACO», «FACO - Integración Intelisis» · `gmeet_5tc7a050junnp9etb36621ildu_20261124T150000Z`
- 2026-11-30 · FACO · sin pista · facocr.com · hoy en «FACO» · `gmeet_5k2rsa1nrldgf5t2rrmcrp3jjr`
- 2026-11-30 · FACO Honda y Leapmotor - Recurrente · el título nombra a dos · facocr.com · `gmeet_6r839edogi0qt3sqe2nr79btuj_20261130T200000Z`
- 2026-12-01 · FACO Recurrente · hay gente de dos unidades · facocr.com · `gmeet_5tc7a050junnp9etb36621ildu_20261201T150000Z`

### El resolver las saca de la empresa (no se tocan: es otra deriva, la mira INV2): 27

- 2025-07-16 · HONDA llamada · hoy «FACO · Honda», diría «POR DECIDIR»
- 2025-07-22 · HONDA HAND-OFF · hoy «FACO · Honda», diría «POR DECIDIR»
- 2025-09-17 · Hand-off Honda | Sales Hub · hoy «FACO · Honda», diría «POR DECIDIR»
- 2025-10-22 · Alejandra / Nicolás | Adelantemos Honda · hoy «FACO · Honda», diría «POR DECIDIR»
- 2025-11-19 · Marco / Nicolás | Consulta Honda · hoy «FACO · Honda», diría «POR DECIDIR»
- 2025-12-15 · Planes y oferta Honda · hoy «FACO · Honda», diría «POR DECIDIR»
- 2025-12-16 · HONDA - Alineación · hoy «FACO · Honda», diría «POR DECIDIR»
- 2026-01-08 · Tentativo Honda · hoy «FACO · Honda», diría «POR DECIDIR»
- 2026-02-25 · Revisión Honda · hoy «FACO · Honda», diría «POR DECIDIR»
- 2026-02-25 · Revisión Honda · hoy «FACO · Honda», diría «POR DECIDIR»
- 2026-03-02 · Honda Migración propiedad (pendiente confirmación del cliente) · hoy «FACO · Honda», diría «POR DECIDIR»
- 2026-03-10 · Revisión Honda · hoy «FACO · Honda», diría «POR DECIDIR»
- 2026-03-12 · Alineación sesiones pendientes de Honda (Leapmotors) · hoy «FACO · Honda», diría «POR DECIDIR»
- 2026-03-16 · Tema Honda Sales- cronograma ventas mini, hablar con feli y seguimiento a marketing (HONDA) · hoy «FACO · Honda», diría «POR DECIDIR»
- 2026-03-27 · Revisión rápida de campaña e.m. | Honda · hoy «FACO · Honda», diría «POR DECIDIR»
- 2026-04-23 · **Tentativo Visita Honda | Expo móvil · hoy «FACO · Honda», diría «POR DECIDIR»
- 2026-04-28 · **Tentativo Recurrencia Gerencia HONDA · hoy «FACO · Honda», diría «POR DECIDIR»
- 2026-04-30 · **Tentativo Recurrencia Gerencia HONDA · hoy «FACO · Honda», diría «POR DECIDIR»
- 2026-05-26 · **Tentativo Recurrencia Gerencia HONDA · hoy «FACO · Honda», diría «POR DECIDIR»
- 2026-05-28 · **Tentativo Recurrencia Gerencia HONDA · hoy «FACO · Honda», diría «POR DECIDIR»
- 2026-06-23 · **Tentativo Recurrencia Gerencia HONDA · hoy «FACO · Honda», diría «POR DECIDIR»
- 2026-06-25 · **Tentativo Recurrencia Gerencia HONDA · hoy «FACO · Honda», diría «POR DECIDIR»
- 2026-07-07 · Revisión Honda · hoy «FACO · Honda», diría «POR DECIDIR»
- 2026-07-13 · PPT´s / AI - Quotes for Costa Rica / Hotels · hoy «POR DECIDIR», diría «POR DECIDIR»
- 2032-03-23 · **Tentativo Recurrencia Gerencia HONDA · hoy «FACO · Honda», diría «POR DECIDIR»
- 2032-04-27 · **Tentativo Recurrencia Gerencia HONDA · hoy «FACO · Honda», diría «POR DECIDIR»
- 2032-05-25 · **Tentativo Recurrencia Gerencia HONDA · hoy «FACO · Honda», diría «POR DECIDIR»

## 3. Proyectos

| Qué | Hoy | Va a | Por qué | ¿Confirmar? |
|---|---|---|---|---|
| FACO `cmvsggjq6018807rlb04ugcxo` | FACO · Corporativo | se queda | sus reuniones son de dos unidades (7 de FACO · Honda, 18 por decidir, 6 de FACO · Usados, 10 de FACO · Leapmotor, 4 de FACO · Corporativo) | sí (se queda) |
| FACO - Integración Intelisis `cmvsggc85015p07rlz719xas2` | FACO · Corporativo | se queda | por el título |  |
| FACO · SmartLoop (prueba) `cmv4mn70n0000swijp51k6wow` | FACO · Honda | se queda | sus reuniones son de dos unidades (49 de FACO · Honda, 8 por decidir, 2 de FACO · Corporativo) | sí (se queda) |
| Información del cliente `cmqt5vio3003107poueq9hdl5` | FACO · Honda | se queda | es de la cuenta: cada ficha tiene la suya |  |
| Información del cliente `cmvsggh7n016t07rla98klcdx` | FACO · Corporativo | se queda | es de la cuenta: cada ficha tiene la suya |  |
| PLAN DE CONTINUIDAD \| HONDA FACO `cmqt5vk0r003u07pobk96wuyg` | FACO · Honda | se queda | por el título |  |
| PLAN DE CONTINUIDAD \| HONDA FACO `cmtrfh744003j08lisrr6e2d6` | FACO · Honda | se queda | por el título |  |

## 4. Propuestas

(ninguno)

## 5. Preventas

| Qué | Hoy | Va a | Por qué | ¿Confirmar? |
|---|---|---|---|---|
| preventa de «FACO · SmartLoop (prueba)» `cmv6ayoru000407qhk15hsvte` | FACO · Honda | se queda | va con su proyecto (FACO · SmartLoop (prueba)) | sí (se queda) |

## 6. Vínculos reunión–proyecto (277 de estas reuniones)

- Se mueven al proyecto equivalente: 0
- Se sueltan: 121 (por-decidir: 57 · sin-equivalente: 64)
  - Alineación y diagnóstico | Faco & Smarteam: PLAN DE CONTINUIDAD | HONDA FACO · por-decidir
  - HONDA FACO | USADOS | GONZALO + JOSE PABLO: PLAN DE CONTINUIDAD | HONDA FACO · por-decidir
  - USADOS: RevOps: PLAN DE CONTINUIDAD | HONDA FACO · por-decidir
  - USADOS: RevOps: PLAN DE CONTINUIDAD | HONDA FACO · por-decidir
  - LEAPMOTOR: RevOps: PLAN DE CONTINUIDAD | HONDA FACO · por-decidir
  - FACO Recurrente: PLAN DE CONTINUIDAD | HONDA FACO · por-decidir
  - FACO - Presentación Plan de Trabajo - Integración: PLAN DE CONTINUIDAD | HONDA FACO · sin-equivalente
  - FACO Informe de avances de Septiembre: PLAN DE CONTINUIDAD | HONDA FACO · por-decidir
  - FACO: Exploración de Integración: PLAN DE CONTINUIDAD | HONDA FACO · sin-equivalente
  - NUEVOS: RevOps: PLAN DE CONTINUIDAD | HONDA FACO · por-decidir
  - LEAPMOTOR: RevOps: PLAN DE CONTINUIDAD | HONDA FACO · por-decidir
  - FACO: PLAN DE CONTINUIDAD | HONDA FACO · por-decidir
  - Alineación y diagnóstico | Faco & Smarteam: FACO · SmartLoop (prueba) · por-decidir
  - HONDA FACO | USADOS | GONZALO + JOSE PABLO: FACO · SmartLoop (prueba) · por-decidir
  - FACO Recurrente: FACO · SmartLoop (prueba) · por-decidir
  - FACO - Presentación Plan de Trabajo - Integración: FACO · SmartLoop (prueba) · sin-equivalente
  - FACO Informe de avances de Septiembre: FACO · SmartLoop (prueba) · por-decidir
  - FACO: Exploración de Integración: FACO · SmartLoop (prueba) · sin-equivalente
  - NUEVOS: RevOps: FACO · SmartLoop (prueba) · por-decidir
  - LEAPMOTOR: RevOps: FACO · SmartLoop (prueba) · por-decidir
  - USADOS: RevOps: FACO · SmartLoop (prueba) · por-decidir
  - FACO: FACO · SmartLoop (prueba) · por-decidir
  - FACO: Demo Agente de Prospección: PLAN DE CONTINUIDAD | HONDA FACO · por-decidir
  - FACO Recurrente: FACO - Integración Intelisis · por-decidir
  - FACO Leapmotors - Recurrente: FACO - Integración Intelisis · sin-equivalente
  - FACO Usados - Recurrente: FACO - Integración Intelisis · sin-equivalente
  - FACO - Capacitación Ventas 3: FACO - Integración Intelisis · por-decidir
  - FACO - Capacitación Ventas 2: FACO - Integración Intelisis · por-decidir
  - FACO - Capacitación Ventas 1: FACO - Integración Intelisis · por-decidir
  - Capacitación FACO Ventas - Recepción: FACO - Integración Intelisis · por-decidir
  - FACO Leapmotors - Recurrente: FACO - Integración Intelisis · sin-equivalente
  - FACO Honda - Recurrente: FACO - Integración Intelisis · sin-equivalente
  - FACO Usados - Recurrente: FACO - Integración Intelisis · sin-equivalente
  - FACO Leapmotors - Recurrente: FACO - Integración Intelisis · sin-equivalente
  - FACO Recurrente: FACO - Integración Intelisis · por-decidir
  - FACO Honda - Recurrente: FACO - Integración Intelisis · sin-equivalente
  - FACO Usados - Recurrente: FACO - Integración Intelisis · sin-equivalente
  - Randall Vega and Andrés Pinzón: FACO - Integración Intelisis · por-decidir
  - FACO Recurrente: FACO - Integración Intelisis · sin-equivalente
  - FACO capacitación marketing - Creación de campañas en HubSpot: FACO - Integración Intelisis · por-decidir
  - Sobre FACO - proximos pasos: FACO - Integración Intelisis · por-decidir
  - Sales & Service Handoff | FACO: FACO - Integración Intelisis · por-decidir
  - FACO | INFORME HUBSPOT: FACO - Integración Intelisis · sin-equivalente
  - HONDA FACO | SMARTEAM: FACO - Integración Intelisis · sin-equivalente
  - Revisión de Diagnóstico de Rendimiento | Smarteam: FACO - Integración Intelisis · por-decidir
  - Revisión soporte Honda: FACO - Integración Intelisis · sin-equivalente
  - Conexión formulario | Honda: FACO - Integración Intelisis · sin-equivalente
  - Alineación de cronograma de ventas para gerencias | FACO & SMARTEAM: FACO - Integración Intelisis · por-decidir
  - Revisión de gestión de segmentación | Honda & Smarteam: FACO - Integración Intelisis · sin-equivalente
  - Honda FACO: Leads página Leapmotor: FACO - Integración Intelisis · por-decidir
  - Campaña email marketing Honda: FACO - Integración Intelisis · sin-equivalente
  - Alineación y homologación de cronograma | Leapmotor & Smarteam: FACO - Integración Intelisis · sin-equivalente
  - FACO Recurrente: FACO · por-decidir
  - Guía de email marketing  [Parte 3] | LEAPMOTOR & SMARTEAM: FACO - Integración Intelisis · sin-equivalente
  - Guía de email marketing  [Parte 3] | LEAPMOTOR & SMARTEAM: FACO · sin-equivalente
  - Conexión de cuentas | Leapmotor & Smarteam: FACO · sin-equivalente
  - FACO Leapmotors - Recurrente: FACO · sin-equivalente
  - Guía de email marketing  [Parte 2] | LEAPMOTOR & SMARTEAM: FACO - Integración Intelisis · sin-equivalente
  - Guía de email marketing  [Parte 2] | LEAPMOTOR & SMARTEAM: FACO · sin-equivalente
  - FACO Honda - Recurrente: FACO · sin-equivalente
  - Guía de email marketing | LEAPMOTOR & SMARTEAM: FACO - Integración Intelisis · sin-equivalente
  - Guía de email marketing | LEAPMOTOR & SMARTEAM: FACO · sin-equivalente
  - Conexión de formularios de pauta con HubSpot | LEAPMOTOR & SMARTEAM: FACO · sin-equivalente
  - FACO Usados - Recurrente: FACO · sin-equivalente
  - Lore y Ale | Migración de propiedades caso Faco-Leapmotor: FACO - Integración Intelisis · sin-equivalente
  - Lore y Ale | Migración de propiedades caso Faco-Leapmotor: FACO · sin-equivalente
  - FACO - Capacitación Ventas 4: FACO · por-decidir
  - Alineación de pendientes | LEAPMOTOR & SMARTEAM: FACO · sin-equivalente
  - FACO - Capacitación Ventas 3: FACO · por-decidir
  - Soporte: Propiedad "modelo de interés"- migración | LEAPMOTORS & SMARTEAM: FACO · sin-equivalente
  - Soporte: Propiedad "modelo de interés"- migración | LEAPMOTORS & SMARTEAM: FACO - Integración Intelisis · sin-equivalente
  - FACO - Capacitación Ventas 2: FACO · por-decidir
  - Creación de landing | FACO Honda: FACO - Integración Intelisis · sin-equivalente
  - Creación de landing | FACO Honda: FACO · sin-equivalente
  - Conexión formularios Sitio web con HubSpot  | LEAPMOTOR & SMARTEAM: FACO - Integración Intelisis · sin-equivalente
  - Conexión formularios Sitio web con HubSpot  | LEAPMOTOR & SMARTEAM: FACO · sin-equivalente
  - FACO - Capacitación Ventas 1: FACO · por-decidir
  - Conexión formularios Sitio web con HubSpot  | LEAPMOTOR & SMARTEAM: FACO · sin-equivalente
  - Capacitación FACO Ventas - Recepción: FACO · por-decidir
  - Sesión de Alineación | LEAPMOTOR & SMARTEAM: FACO - Integración Intelisis · sin-equivalente
  - Sesión de Alineación | LEAPMOTOR & SMARTEAM: FACO · sin-equivalente
  - Capacitación Marketing | Honda & Smarteam: FACO · sin-equivalente
  - FACO Leapmotors - Recurrente: FACO · sin-equivalente
  - Capacitación **PRESENCIAL** | LEAPMOTOR & SMARTEAM: FACO · sin-equivalente
  - FACO Recurrente: FACO · por-decidir
  - FACO Honda - Recurrente: FACO · sin-equivalente
  - FACO Usados - Recurrente: FACO · sin-equivalente
  - Campaña correot 75 años FACO: FACO · por-decidir
  - FACO Leapmotors - Recurrente: FACO · sin-equivalente
  - FACO Recurrente: FACO · por-decidir
  - FACO Honda - Recurrente: FACO · sin-equivalente
  - FACO Usados - Recurrente: FACO · sin-equivalente
  - Randall Vega and Andrés Pinzón: FACO · por-decidir
  - FACO Recurrente: FACO · sin-equivalente
  - FACO capacitación marketing - Creación de campañas en HubSpot: FACO · por-decidir
  - Sobre FACO - proximos pasos: FACO · por-decidir
  - FACO - Capacitación Ventas 4: FACO - Integración Intelisis · por-decidir
  - FACO - Capacitación Ventas 5: FACO · por-decidir
  - FACO Usados - Recurrente: FACO · sin-equivalente
  - FACO Honda - Recurrente: FACO · sin-equivalente
  - FACO Recurrente: FACO · por-decidir
  - Integración FACO: Sesión 4 Exploración: PLAN DE CONTINUIDAD | HONDA FACO · sin-equivalente
  - FACO: FACO · por-decidir
  - FACO: FACO - Integración Intelisis · por-decidir
  - Integración FACO: Sesión 5 Exploración: PLAN DE CONTINUIDAD | HONDA FACO · sin-equivalente
  - FACO Recurrente: FACO · por-decidir
  - FACO Usados - Recurrente: FACO · sin-equivalente
  - FACO Usados - Recurrente: FACO - Integración Intelisis · sin-equivalente
  - FACO Usados - Recurrente: FACO - Integración Intelisis · sin-equivalente
  - FACO Honda - Recurrente: FACO · sin-equivalente
  - Integración FACO: Sesión 6 Exploración: PLAN DE CONTINUIDAD | HONDA FACO · sin-equivalente
  - FACO Recurrente: FACO · por-decidir
  - FACO Recurrente: FACO - Integración Intelisis · por-decidir
  - Proyecto FACO: FACO - Integración Intelisis · por-decidir
  - Proyecto FACO: FACO · por-decidir
  - FACO Usados - Recurrente: FACO · sin-equivalente
  - FACO Leapmotors - Recurrente: FACO · sin-equivalente
  - FACO Leapmotors - Recurrente: FACO - Integración Intelisis · sin-equivalente
  - FACO Recurrente: FACO · por-decidir
  - FACO Recurrente: FACO - Integración Intelisis · por-decidir
  - FACO: FACO · por-decidir
- Pasan a principal: 0
- Se crean (reuniones sin vínculo con el único proyecto de trabajo de su ficha): 0

## 7. Lo que cuelga con `clientId` (tareas, hechos, alertas, handoff…)

| Tabla | Se mueven | Por qué | Se quedan |
|---|---|---|---|
| ActionItem | 2 | con su reunion: 2 | por-decidir: 26 |
| PedidoFueraDeAlcance | 0 |  | por-decidir: 5 |
| Tarea | 19 | con su reunion: 19 | por-decidir: 31 |
| HechoDeReunion | 99 | con su reunion: 99 | por-decidir: 122 |
- PropuestaDeEmpresa: no se mueve — es la propuesta de dueño para la reunión: la decide una persona en /sessions
- AnalisisDeVenta: no se mueve — el de la dueña anterior se suelta (soltarAnalisisDeVentaAjenos, INV57), no se muda

## En resumen

- Fichas que cambian: 4 · reuniones que cambian de dueña: 105 (por decidir: 39) · asignaciones a mano nuevas: 0 + 0 de afuera
- Proyectos que se mueven: 0 · propuestas: 0 · preventas: 0 · filas: 120
- Vínculos: 0 se mueven, 121 se sueltan, 0 pasan a principal, 0 se crean

⚠ 3 reunión(es) por decidir con un vínculo que puso, revisó o excluyó una persona. El --apply NO sigue hasta que una persona las asigne en `aMano.reuniones` (scripts/lib/unidades.ts):
  - "gmeet_030fdhb27muq14mj4mu36r7q1c_20261002T190000Z": «FACO Informe de avances de Septiembre» · «FACO · SmartLoop (prueba)» · sugerida: HONDA (FACO · Honda)
  - "gmeet_0jemeseg3b6vannelcr5rmrgag": «FACO» · «FACO · SmartLoop (prueba)» · sugerida: HONDA (FACO · Honda)
  - "gmeet_5tc7a050junnp9etb36621ildu_20260929T150000Z": «FACO Recurrente» · «FACO · SmartLoop (prueba)» · sugerida: HONDA (FACO · Honda)
