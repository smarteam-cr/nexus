/**
 * lib/exploraciones/diagnostico-que-termina.test.ts — el Diagnóstico de rendimiento de la preventa de Cúprica (3 dic): «lo
 * corrí varias veces y nunca se generó… parece que sí hizo la estructura y parece un error».
 *
 * Lo que pasó (medido en producción, solo leyendo): la corrida del Resumen terminó en 2 minutos, pero descartó 37 piezas
 * «sin una cita que esté en la reunión» y guardó una estructura casi vacía. La gente de Cúprica que habla en las reuniones
 * (Naty y Elmer) usa correos `@obst.pe`, y la ficha solo tenía `cuprica.com.pe`: se los tomaba por gente de otra empresa
 * (la regla de Centauro para la gente de HubSpot) y ninguna cita pasaba. Y en la página, «+ Quiénes son o qué hacen» salía
 * 27 veces: dos «+ agregar» hermanos con la misma clave de React.
 *   1. un dominio que solo va a las reuniones de la empresa cuenta como suyo (`candidatosASegundoDominio`, el servidor
 *      descarta los que van a reuniones de otros clientes);
 *   2. sin nadie de la empresa en las reuniones, no se gasta IA: un mensaje que dice qué hacer (`sinNadieDeLaEmpresa`);
 *   3. un Resumen que quedó sin nada después de la verificación no se guarda: la corrida falla con su motivo;
 *   4. la pantalla dice por qué no arrancó, a la vista (no un toast que se va);
 *   5. ningún «+ agregar» comparte su clave con un hermano.
 */
import fs from "node:fs";
import path from "node:path";
import { createElement, Fragment, isValidElement, type ReactNode } from "react";
import { describe, expect, it } from "vitest";
import ResumenDeLaEscalaVista from "@/components/external/test/ResumenDeLaEscalaVista";
import { claveDelAgregar } from "@/lib/external/pagina-del-resumen";
import {
  candidatosASegundoDominio,
  dominioDeOtraEmpresa,
  esDeOtraEmpresa,
  porQueQuedoSinNada,
  quedoSinNada,
  resumenParaLaPagina,
  SIN_CITA_EN_LA_REUNION,
  sinLosCompartidos,
  sinNadieDeLaEmpresa,
  type ResumenGuardado,
} from "./resumen-de-la-escala";

const RAIZ = process.cwd();
const leer = (f: string) => fs.readFileSync(path.join(RAIZ, f), "utf8").replace(/\r\n/g, "\n");

const CASA = new Set(["smarteamcr.com", "gmail.com"]);
/** Los invitados de las reuniones de Cúprica, como están en producción (sin los de Smarteam, que no cambian nada). */
const KICKOFF = ["lmoreno@smarteamcr.com", "elmer.rivera@obst.pe", "gabriel@cuprica.com.pe", "nathaly.matias@obst.pe"];
const VALIDACIONES = ["asalas@smarteamcr.com", "elmer.rivera@obst.pe"];
const SEGUIMIENTO = ["gabriel@cuprica.com.pe", "nathaly.matias@obst.pe", "doris.blas@obst.pe", "mcaro@cuprica.com.pe"];

describe("1 · un segundo dominio de la empresa", () => {
  it("Cúprica: @obst.pe está en tres reuniones y no está registrado → candidato; lo registrado y lo de la casa, no", () => {
    expect(candidatosASegundoDominio([KICKOFF, VALIDACIONES, SEGUIMIENTO], ["cuprica.com.pe"], CASA)).toEqual(["obst.pe"]);
  });

  it("un invitado de un solo día no alcanza (alguien de HubSpot que fue una vez)", () => {
    expect(candidatosASegundoDominio([[...KICKOFF, "mipena@hubspot.com"], SEGUIMIENTO], ["cuprica.com.pe"], CASA)).toEqual(["obst.pe"]);
  });

  it("un correo genérico o de la casa nunca es un dominio de la empresa, aunque esté en todas", () => {
    const conGmail = [["ana@gmail.com", "x@smarteamcr.com"], ["ana@gmail.com"], ["ana@gmail.com"]];
    expect(candidatosASegundoDominio(conGmail, ["cuprica.com.pe"], CASA)).toEqual([]);
  });

  it("con el dominio sumado, Naty deja de ser de otra empresa; sin él, lo es por @obst.pe (la causa del 3 dic)", () => {
    const correos = SEGUIMIENTO;
    expect(dominioDeOtraEmpresa("Naty Matias Ubaldo", correos, ["cuprica.com.pe"], CASA)).toBe("obst.pe");
    expect(esDeOtraEmpresa("Naty Matias Ubaldo", correos, ["cuprica.com.pe"], CASA)).toBe(true);
    expect(dominioDeOtraEmpresa("Naty Matias Ubaldo", correos, ["cuprica.com.pe", "obst.pe"], CASA)).toBeNull();
    expect(esDeOtraEmpresa("Naty Matias Ubaldo", correos, ["cuprica.com.pe", "obst.pe"], CASA)).toBe(false);
    // Centauro sigue igual: la de HubSpot es de otra empresa.
    expect(esDeOtraEmpresa("Michael Pena", ["mipena@hubspot.com", "luis@centauro.com"], ["centauro.com"], CASA)).toBe(true);
  });

  it("⛔ un dominio que también va a reuniones de otros clientes nunca habla por la empresa (invariante 1)", () => {
    expect(sinLosCompartidos(["obst.pe", "hubspot.com"], new Set(["hubspot.com"]))).toEqual(["obst.pe"]);
    // Si no se pudo mirar, ninguno: queda la regla de antes (nadie de afuera cuenta como de la empresa).
    expect(sinLosCompartidos(["obst.pe", "hubspot.com"], null)).toEqual([]);
    expect(sinLosCompartidos([], new Set())).toEqual([]);
  });

  it("el servidor lo mira por el chokepoint, solo cuando con los registrados nadie de la empresa habló, y avisa de los sumados", () => {
    const server = leer("lib/exploraciones/resumen-de-la-escala-server.ts");
    expect(server).toContain("genteCompartidaConOtrosClientes(clientId, { dominios: aMirar, correos: [] })");
    expect(server).toContain("sumados: sinLosCompartidos(candidatos, compartidos?.dominios ?? null)");
    expect(server).toContain("delLadoDelCliente.every((p) => p.dominio !== null)");
    expect(server).toMatch(/const \{ sumados: dominiosSumados, compartidos \} = nadieConLosRegistrados\s*\?\s*await segundosDominios\(/);
    expect(server).toContain("const dominiosDelCliente = [...registrados, ...dominiosSumados];");
    // Las dos reglas que deciden quién es de la empresa miran los mismos dominios.
    expect(server).toContain("dominioDeOtraEmpresa(nombre, correosDe.get(id) ?? [], dominiosDelCliente, noCuentan)");
    expect(server).toContain("const gente = dominiosDelCliente.length");
    expect(server).not.toContain("cliente?.emailDomains ?? []).length");
    expect(server).toContain("avisoDeLosDominios(le.dominiosSumados, fila.client.name)");
  });
});

describe("2 · sin nadie de la empresa en las reuniones, un mensaje antes de gastar IA", () => {
  const sinNadie = [{ delCliente: [] }, { delCliente: [] }];

  it("nombra a quienes hablaron, su dominio y dónde registrarlo", () => {
    const m = sinNadieDeLaEmpresa({
      empresa: "Cúprica",
      reuniones: sinNadie,
      deOtra: [
        { nombre: "Naty Matias Ubaldo", dominio: "obst.pe" },
        { nombre: "elmer rivera cabrera", dominio: "obst.pe" },
        { nombre: "Naty Matias Ubaldo", dominio: "obst.pe" },
      ],
    });
    expect(m).toContain("Nexus no reconoce a nadie de Cúprica en las reuniones: Naty Matias Ubaldo y elmer rivera cabrera usan correos de @obst.pe");
    expect(m).toContain("Configuración (el engrane) › Dominios de email");
    expect(m).toContain("vuelve a generarlo");
  });

  it("nunca sugiere registrar un dominio que va a reuniones de otros clientes: dice que es de otra empresa", () => {
    const m = sinNadieDeLaEmpresa({ empresa: "Cúprica", reuniones: sinNadie, deOtra: [{ nombre: "Michael Pena", dominio: "hubspot.com" }], compartidos: new Set(["hubspot.com"]) });
    expect(m).toContain("Michael Pena es de otra empresa (@hubspot.com también va a reuniones de otros clientes)");
    expect(m).not.toContain("Dominios de email");
    // Con uno propio y uno compartido, solo sugiere el propio.
    const dos = sinNadieDeLaEmpresa({
      empresa: "Cúprica",
      reuniones: sinNadie,
      deOtra: [
        { nombre: "Naty Matias Ubaldo", dominio: "obst.pe" },
        { nombre: "Michael Pena", dominio: "hubspot.com" },
      ],
      compartidos: new Set(["hubspot.com"]),
    });
    expect(dos).toContain("Naty Matias Ubaldo usa correos de @obst.pe");
    expect(dos).not.toContain("hubspot");
  });

  it("si solo habló Smarteam, lo dice así", () => {
    expect(sinNadieDeLaEmpresa({ empresa: "Cúprica", reuniones: sinNadie, deOtra: [] })).toMatch(/^En las reuniones solo habló el equipo de Smarteam/);
  });

  it("con alguien de la empresa en una reunión, o una nota del equipo, se arma como siempre", () => {
    expect(sinNadieDeLaEmpresa({ empresa: "Cúprica", reuniones: [{ delCliente: [] }, { delCliente: ["Naty"] }], deOtra: [] })).toBeNull();
    expect(sinNadieDeLaEmpresa({ empresa: "Cúprica", reuniones: [{ delCliente: [] }, { delCliente: [], delEquipo: { por: null, en: "2026-12-01", nombre: "Ana" } }], deOtra: [] })).toBeNull();
  });

  it("el servidor responde con ese mensaje antes de crear la corrida", () => {
    const server = leer("lib/exploraciones/resumen-de-la-escala-server.ts");
    const preparar = server.slice(server.indexOf("async function prepararElResumen"), server.indexOf("await prisma.$transaction", server.indexOf("async function prepararElResumen")));
    expect(preparar).toContain("if (le.sinLaEmpresa) return { ok: false, status: 409, error: le.sinLaEmpresa };");
  });
});

describe("3 · un Resumen que quedó sin nada no se guarda", () => {
  type Escrito = Parameters<typeof quedoSinNada>[0];
  const deSmarteam = { reunion: "r", fecha: "2026-11-10", turno: 6, hablante: "Liliana", texto: "los 40 prospectos nuevos por semestre", sinCorregir: true };
  const deLaEmpresa = { reunion: "r", fecha: "2026-11-18", turno: 98, hablante: "Naty", texto: "tenemos, imagínate, 80 clientes" };
  const equipo = (o: Record<string, unknown> = {}) => ({ organizacion: [], bien: [], frena: [], retos: [], cifras: [], ...o });
  const escrito = (o: Record<string, unknown> = {}) => ({ negocio: {}, recorrido: [], puntos: [], operativas: [equipo()], ...o }) as unknown as Escrito;
  const pieza = { id: "x", texto: "Algo", citas: [deLaEmpresa] };

  it("Cúprica: solo sobrevivió una cifra que dijo Smarteam → quedó sin nada", () => {
    expect(quedoSinNada(escrito({ operativas: [equipo({ cifras: [{ id: "c1", cifra: "~40", citas: [deSmarteam] }] })] }))).toBe(true);
    expect(quedoSinNada(escrito())).toBe(true);
  });

  it("cualquier pieza con su cita cuenta: el negocio, el recorrido, un punto clave, cada lista de un equipo, una cifra de la empresa", () => {
    expect(quedoSinNada(escrito({ negocio: { tesis: [pieza] } }))).toBe(false);
    expect(quedoSinNada(escrito({ recorrido: [pieza] }))).toBe(false);
    expect(quedoSinNada(escrito({ puntos: [pieza] }))).toBe(false);
    for (const lista of ["organizacion", "bien", "frena", "retos"]) expect(quedoSinNada(escrito({ operativas: [equipo({ [lista]: [pieza] })] }))).toBe(false);
    expect(quedoSinNada(escrito({ operativas: [equipo(), equipo({ cifras: [{ id: "c1", cifra: "80", citas: [deLaEmpresa] }] })] }))).toBe(false);
  });

  it("el motivo dice qué revisar cuando casi todo se cayó por falta de cita", () => {
    const descartados = [
      ...Array.from({ length: 30 }, (_, i) => `un reto de Ventas ${SIN_CITA_EN_LA_REUNION} («${i}…»)`),
      "la cifra de Ventas «~10–20 %»: trae números que no están en lo citado (10, 20)",
    ];
    const m = porQueQuedoSinNada(descartados);
    expect(m).toContain("ninguna parte pasó la verificación y no se cambió nada");
    expect(m).toContain("A 30 de 31 les faltaba una cita de alguien de la empresa");
    expect(porQueQuedoSinNada(["la cifra «2»: trae números que no están en lo citado (2)"])).toContain("Vuelve a intentarlo en un rato.");
  });

  it("el servidor lo mira antes de guardar y deja la corrida en ERROR con el motivo", () => {
    const server = leer("lib/exploraciones/resumen-de-la-escala-server.ts");
    const i = server.indexOf("quedoSinNada(escrito)");
    expect(i).toBeGreaterThan(0);
    expect(i).toBeLessThan(server.indexOf("const { guardado, antes } = await guardar("));
    expect(server.slice(i, i + 400)).toContain('status: "ERROR"');
  });
});

describe("4 · la pantalla dice por qué no arrancó, a la vista", () => {
  it("un aviso fijo arriba del diagnóstico, que se cierra, en vez de un toast", () => {
    const paso = leer("components/exploraciones/PasoEscala.tsx");
    expect(paso).toContain("if (!r.corrida) setFallo({ error: r.error, resumenEn: guardado?.at ?? null });");
    // Se va sola cuando el Resumen cambió desde entonces o mientras corre uno.
    expect(paso).toContain("const noArranco = fallo && !resumen.corriendo && fallo.resumenEn === (guardado?.at ?? null) ? fallo.error : null;");
    expect(paso).not.toContain("if (!r.corrida) toast.error(r.error);");
    expect(paso).toContain('<Alert variant="danger" title="No se generó el diagnóstico" onDismiss={act.cerrarNoArranco}>');
    // En el recuadro de «Falta generar el diagnóstico» y en la cabecera con diagnóstico.
    expect(paso.match(/\{noArranco\}/g)?.length).toBe(2);
  });
});

/** Cada lista de hijos del árbol (sin abrir los componentes): las claves que se repiten entre hermanos. */
function clavesRepetidas(nodo: ReactNode, out: string[] = []): string[] {
  const recorrerHijos = (hijos: ReactNode) => {
    if (Array.isArray(hijos)) {
      const vistas = new Set<string>();
      for (const h of hijos) {
        if (isValidElement(h) && h.key != null) {
          if (vistas.has(h.key)) out.push(h.key);
          vistas.add(h.key);
        }
      }
      for (const h of hijos) clavesRepetidas(h, out);
    } else clavesRepetidas(hijos, out);
  };
  if (Array.isArray(nodo)) recorrerHijos(nodo);
  else if (isValidElement(nodo)) {
    const props = nodo.props as { children?: ReactNode };
    if (props.children !== undefined) recorrerHijos(props.children);
  }
  return out;
}

describe("5 · ningún «+ agregar» comparte su clave con un hermano (los 27 renglones vacíos)", () => {
  it("la clave lleva la lista: «Quiénes son o qué hacen» y «Lo que ya funciona» vacías ya no chocan", () => {
    expect(claveDelAgregar({ piezas: [], nueva: "o1:org:nuevo" })).not.toBe(claveDelAgregar({ piezas: [], nueva: "o1:bien:nuevo" }));
    expect(claveDelAgregar({ piezas: [], nueva: "o1:org:nuevo" })).not.toBe(claveDelAgregar({ piezas: [{ id: "g1", texto: "x", clave: "k" }], nueva: "o1:org:nuevo" }));
  });

  it("el equipo de Cúprica como quedó guardado (todo vacío, una cifra) se pinta sin claves repetidas", () => {
    const CITA = { reunion: "gmeet_k", fecha: "2026-11-10T16:00:00.000Z", turno: 6, hablante: "Liliana Moreno Salgado", texto: "los 40 prospectos nuevos que les ingresa a ustedes por semestre", sinCorregir: true };
    const guardado = {
      v: 2,
      at: "2026-12-02T17:45:19.911Z",
      por: null,
      modelo: "claude-sonnet-4-6",
      agentRunId: null,
      hicimos: { sesiones: [], personas: 0, texto: null },
      datosRojos: [],
      areas: {},
      entendimos: [],
      falta: [],
      negocio: {},
      recorrido: [],
      puntos: [],
      operativas: [
        {
          id: "o1-2693",
          nombre: "Ventas",
          areaId: "1",
          organizacion: [],
          bien: [],
          frena: [],
          retos: [],
          cifras: [{ id: "c1", cifra: "~40", texto: "prospectos nuevos por semestre", estado: "pendiente", nota: null, dimensionId: "1.7", citas: [CITA] }],
          falta: "Falta medir cuánto representa en facturación la cartera de proyectos en seguimiento.",
        },
      ],
      pendientes: [],
    } as unknown as ResumenGuardado;
    const ventas = { areaId: "1", areaNombre: "Ventas", nivel: "D", nivelNombre: "Deficiente", preguntadas: 1, total: 1, dimensiones: [], capas: [], niveles: [] } as unknown as Parameters<typeof resumenParaLaPagina>[1][number];
    const resumen = resumenParaLaPagina(guardado, [ventas], {}, { escalaVersion: "9.2.0" }, { conCitas: true });
    const arbol = ResumenDeLaEscalaVista({
      resumen,
      empresa: "Cúprica",
      pestanas: [{ id: "resumen", nombre: "Resumen", href: "#" }, { id: "1", nombre: "Ventas", href: "#" }],
      edicion: { alElegir: () => undefined, texto: (o) => createElement(Fragment, null, o.valor ?? o.vacio) },
    });
    // Que la prueba mire de verdad: el renglón vacío está en el árbol.
    expect(JSON.stringify(arbol, (_k, v) => (typeof v === "function" ? undefined : v))).toContain("+ Quiénes son o qué hacen");
    expect(clavesRepetidas(arbol)).toEqual([]);
  });
});
