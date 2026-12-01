/**
 * scripts/lib/unidades.ts — LAS EMPRESAS QUE SE SEPARAN EN UNIDADES, una entrada por empresa (2026-11-07).
 *
 * Lo lee scripts/separar-en-unidades.ts (`--empresa tec`). Plan: docs/empresas-con-dominio-compartido-plan.md, parte 2;
 * DECISIONS «Una empresa con varias unidades». Una empresa nueva es una entrada más: la ficha principal (la del dominio
 * y la empresa de HubSpot) y sus unidades, con su nombre, sus siglas y sus dominios propios si los tiene.
 *
 * `aMano`: lo que decidió una persona después de ver el simulacro (id → clave de la unidad). Es lo único que el
 * `--apply` mueve cuando ni el título ni la gente lo deciden: un proyecto o una propuesta que Nexus propone «por la
 * gente de sus reuniones» se queda donde está hasta que alguien lo ponga acá.
 */
import type { SeparacionEnUnidades } from "@/lib/sessions/separar-en-unidades";

/** FACO (1 dic): la ficha «Faco» de hoy (facocr.com) y la de «Honda Costa Rica» (hondafaco.com). */
const FACO = "cmvsggc1u015o07rlu0r4u46r";
const HONDA_FACO = "cmpc0e6pi00c2xgijxhc4o92z";
const HONDA_DOMINIOS = ["hondafaco.com", "hondacostarica.com"];
const HONDA_SUELTA =
  "la suya (50330391639) y la de Faco (45945447173) se fusionaron el 8 nov en 60822951236: responden con la misma empresa, que sube a «FACO»";

export const EMPRESAS_EN_UNIDADES: Readonly<Record<string, SeparacionEnUnidades>> = {
  /**
   * El TEC (decidido el 29 oct): la vieja «TEC» es TAE, con los dominios y la empresa de HubSpot del ITCR; «TEC- AE»
   * (creada el 22 jul, vacía) es AE, comparte el dominio y suelta su empresa de HubSpot, que está fusionada en la del
   * ITCR. Lo mismo que hacía scripts/separar-tec.ts. El proyecto de AE y la propuesta «AE - Smartloop» van a AE por su
   * título; la preventa, con su propuesta.
   */
  tec: {
    empresa: "TEC",
    principal: { clave: "TAE", id: "cmpc0dmsq001kxgijrw1y0bzd", nombre: "TEC · TAE", siglas: ["TAE"], esperaDominio: "itcr.ac.cr" },
    unidades: [
      {
        clave: "AE",
        id: "cmrw92hc7005h07n14cdkxe6e",
        nombre: "TEC · AE",
        siglas: ["AE"],
        soltarEmpresaDeHubspot:
          "la suya (56463266574) está fusionada en la del ITCR y responde con sus datos; la del ITCR es de TAE (R7b)",
      },
    ],
  },

  /**
   * CEMACO (decisión 6 del 7 nov): «Cemaco Internacional» es Costa Rica, la principal (`cemaco.co.cr`, la empresa de
   * HubSpot). Ecuador nace con sus dominios propios: sus reuniones («SUKASA + CEMACO + COMOHOGAR | …») las separa el
   * dominio. La del 30 oct, con gente de los dos países, queda por decidir. El proyecto de Desarrollo «CEMACO » y la
   * propuesta «CRM + ERP» se proponen a Costa Rica por su gente, y los confirma Elías.
   * Siglas: «CR» y «EC», que valen en un título junto a la marca («Cemaco CR |»): «CR» suelto está en 27 títulos de otros.
   */
  cemaco: {
    empresa: "CEMACO",
    principal: { clave: "CR", id: "cmu0qg14g000107n3bwavv7i6", nombre: "Cemaco · Costa Rica", siglas: ["CR"], esperaDominio: "cemaco.co.cr" },
    unidades: [{ clave: "EC", nombre: "Cemaco · Ecuador", siglas: ["EC"], dominios: ["sukasa.com", "comohogar.com"] }],
    /* Elías, 9 nov, después del simulacro: las cuatro de sep–oct sin gente del cliente (solo Smarteam o HubSpot) son de
       Costa Rica, de antes de Ecuador; «Platiquemos sobre HubSpot» del 30 oct (5 de Cemaco CR, 3 de Sukasa, 1 de
       Comohogar) abre el diagnóstico de Ecuador y va a Ecuador. Los proyectos, la propuesta y las preventas se quedan. */
    aMano: {
      reuniones: {
        gmeet_1lrm115rdcu302o3mj0spsmadl: "CR", // CEMACO INTERNACIONAL | DESPEGANDO CON HUBSPOT (24 sep)
        gmeet_7f1memgvvbn0jtbgpskp13chbf: "CR", // Sales & Service Handoff | CEMACO (1 oct)
        gmeet_64rql2qsju8i8hla0jhijtl8qe: "CR", // Alineación CEMACO (5 oct)
        gmeet_67m38r5gluopkmr9dfk33bh88h: "CR", // Caso CEMACO (19 oct)
        gmeet_6f5eocn45660qts2s8jpkeu4la: "EC", // Platiquemos sobre HubSpot | SUKASA + CEMACO + COMOHOGAR (30 oct)
      },
    },
  },

  /**
   * FACO (PROPUESTA del 1 dic, ⛔ SIN el OK de Elías para aplicar; simulacro en docs/faco-empresa-simulacro.md). Elías,
   * 1 dic: «las unidades son Honda Y Leapmotor, que son las 2 marcas que distribuye FACO. Eso de usados pertenece a Honda»;
   * lo de todo el grupo se queda en «Faco» («Faco, quita lo de corporativo»). Es el PASO 1: reparte las reuniones; el
   * paso 2 (scripts/lib/empresas-arriba.ts › faco) crea «Grupo FACO» arriba y le sube facocr.com y la empresa de HubSpot.
   * - «Faco» (facocr.com, Integración Intelisis y el proyecto «FACO») conserva su nombre y es la unidad de lo del grupo
   *   (gerencia, TI, marketing, capacitaciones). Sus siglas «Integración», «Intelisis» y «Gerencia» valen solo junto a
   *   «FACO» en el título: la marca del grupo (categorize.ts › siglasQueValenEnElTitulo).
   * - «Honda Costa Rica» pasa a «FACO · Honda» (comparte la marca, como «Cemaco · Sukasa»), con la sigla «Usados». Se
   *   queda hondafaco.com y hondacostarica.com (su sitio). Suelta su empresa de HubSpot: la suya (50330391639) y la de
   *   Faco (45945447173) se fusionaron el 8 nov en 60822951236 (FusionDeHubspot) y responden con la misma.
   * - «FACO · Leapmotor» nace nueva, sin dominio propio (toda la gente es @facocr.com): la separa el título.
   */
  faco: {
    empresa: "FACO",
    principal: { clave: "FACO", id: FACO, nombre: "Faco", siglas: ["Integración", "Intelisis", "Gerencia"], esperaDominio: "facocr.com" },
    unidades: [
      { clave: "HONDA", id: HONDA_FACO, nombre: "FACO · Honda", siglas: ["Usados"], dominios: HONDA_DOMINIOS, soltarEmpresaDeHubspot: HONDA_SUELTA },
      { clave: "LEAP", id: "cmx58mjde0000rcij3pa5gdn4", nombre: "FACO · Leapmotor", siglas: ["Leapmotors"] }, // creada por el paso 1 (1 dic)
    ],
    /* Elías, 1 dic, aprobó el reparto recomendado: lo del grupo, las que nombran Honda y Leapmotor a la vez y
       «NUEVOS: RevOps» a Faco; «LEAPMOTOR: RevOps» a Leapmotor; las 3 vinculadas al SmartLoop a FACO · Honda. */
    aMano: {
      reuniones: {
        gmeet_4ubm3nq9leujk4dg0rei4c0k4r: "LEAP", // Soporte: Propiedad «modelo de interés» | LEAPMOTORS (25 feb; lo pidió el simulacro del paso 2)
        gmeet_0v9ejt7q1olq6hv2rc4ru2k2rv: "FACO", // Demo Pipelines Autos Usados | LEAPMOTOR (13 feb; nombra las dos marcas)
        gmeet_3em47mcuee1jd24jlhrjk3m450: "FACO", // Capacitación pipeline Leapmotor | Honda & Smarteam (2026-01-09)
        gmeet_063fnq52cj5mg6d1orffojli42: "FACO", // Honda FACO: Leads página Leapmotor (2026-03-26)
        gmeet_1dnef8ehgvg53eqco4vfrj8p96: "FACO", // Alineación de cronograma de ventas para gerencias | FACO & SMARTEAM (2026-05-05)
        gmeet_0t90n11nuicgb660uqtgdivrr1: "FACO", // Alineación y diagnóstico | Faco & Smarteam (2026-07-08)
        gmeet_q6p8tbfuo2plu2vlsht7thieqc: "FACO", // Revisión de Diagnóstico de Rendimiento | Smarteam (2026-08-17)
        gmeet_38q1n15t23rmj5g910vc0a09qu: "FACO", // Sales & Service Handoff | FACO (2026-09-07)
        gmeet_6k5nqm7087pme6a5cmqh8870km: "LEAP", // LEAPMOTOR: RevOps (2026-09-10)
        gmeet_3mb8c542hd39lpuuc4jec1t5v9: "FACO", // NUEVOS: RevOps (2026-09-10)
        gmeet_00f953khjdqnepovucpan035no: "FACO", // Sobre FACO - proximos pasos (2026-09-14)
        gmeet_5tc7a050junnp9etb36621ildu_20260929T150000Z: "HONDA", // FACO Recurrente (2026-09-29)
        gmeet_76v83mfki8s13q7p404g7jtkfo: "FACO", // FACO capacitación marketing - Creación de campañas en HubSpot (2026-10-02)
        gmeet_030fdhb27muq14mj4mu36r7q1c_20261002T190000Z: "HONDA", // FACO Informe de avances de Septiembre (2026-10-02)
        gmeet_0jemeseg3b6vannelcr5rmrgag: "HONDA", // FACO (2026-10-05)
        gmeet_vdunkuaaksl739rq4ttsiksu7c: "FACO", // Randall Vega and Andrés Pinzón (2026-10-08)
        gmeet_6umhgkbkr81vr4qq302ug73qgb: "FACO", // FACO: Demo Agente de Prospección (2026-10-12)
        gmeet_5tc7a050junnp9etb36621ildu_20261013T150000Z: "FACO", // FACO Recurrente (2026-10-13)
        gmeet_2vsl0hmg8l40019sibqc31d2vk: "FACO", // Campaña correot 75 años FACO (2026-10-14)
        gmeet_5tc7a050junnp9etb36621ildu_20261020T150000Z: "FACO", // FACO Recurrente (2026-10-20)
        gmeet_78b9hh6osjcl55v2sc8id5ms9t: "FACO", // Capacitación FACO Ventas - Recepción (2026-10-21)
        gmeet_5ln754o78g473muaubfj9fq3p5: "FACO", // FACO - Capacitación Ventas 1 (2026-10-22)
        gmeet_322bgrhd2s0q8i5f8ddq94tf8q: "FACO", // FACO - Capacitación Ventas 2 (2026-10-22)
        gmeet_6nge0v2kduf7hg8d08ndba3q6m: "FACO", // FACO - Capacitación Ventas 3 (2026-10-22)
        gmeet_5tc7a050junnp9etb36621ildu_20261027T150000Z: "FACO", // FACO Recurrente (2026-10-28)
        gmeet_7771enns7mogcq7npcqibtfuj8: "FACO", // FACO - Capacitación Ventas 5 (2026-10-29)
        gmeet_7sturtg632sd5rjtd06tgsreoi: "FACO", // FACO - Capacitación Ventas 4 (2026-10-29)
        gmeet_5tc7a050junnp9etb36621ildu_20261103T150000Z: "FACO", // FACO Recurrente (2026-11-03)
        gmeet_30a23i7n1a9qnqb7lulv2af2sn: "FACO", // FACO (2026-11-10)
        gmeet_5tc7a050junnp9etb36621ildu_20261110T150000Z: "FACO", // FACO Recurrente (2026-11-12)
        gmeet_5tc7a050junnp9etb36621ildu_20261117T150000Z: "FACO", // FACO Recurrente (2026-11-17)
        gmeet_60pmuld74v5j0al94fcu9sm71g: "FACO", // Proyecto FACO (2026-11-18)
        gmeet_1igesaaji1rppf85uvdae1j0sr: "FACO", // FACO (2026-11-18)
        gmeet_5tc7a050junnp9etb36621ildu_20261124T150000Z: "FACO", // FACO Recurrente (2026-11-27)
        gmeet_5k2rsa1nrldgf5t2rrmcrp3jjr: "FACO", // FACO (2026-11-30)
        gmeet_6r839edogi0qt3sqe2nr79btuj_20261130T200000Z: "FACO", // FACO Honda y Leapmotor - Recurrente (2026-11-30)
        gmeet_5tc7a050junnp9etb36621ildu_20261201T150000Z: "FACO", // FACO Recurrente (2026-12-01)
        gmeet_10ja3jnas7o5vo4cf208c0oaic: "FACO", // Capacitación FACO - Email Marketing (2026-12-02)
      },
    },
  },
};
