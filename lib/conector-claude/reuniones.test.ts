/**
 * lib/conector-claude/reuniones.test.ts — lo que `reuniones` le dice a Claude de cada reunión (2026-12-10): de qué trató
 * (solo de lo guardado), quién es quién, los proyectos y los días de los filtros.
 */
import { describe, expect, it } from "vitest";
import { armarQuienEstuvo, type FilaDeQuienEstuvo } from "@/lib/sessions/quien-estuvo";
import { ANTES_DE_LLENARLA, TOPE_DE_LA_LINEA, TOPE_POR_LADO, asistentesParaClaude, deQueTrato, enUnaLinea, finDelDia, inicioDelDia, nombresDeProyectos, conCualquieraDeLasPalabras, consultaParaBuscar, notasConTope, TOPE_DE_NOTAS_POR_REUNION } from "./reuniones";

describe("de qué trató una reunión, en una línea y solo de lo guardado", () => {
  it("las notas de Gemini: la línea que sigue a «Resumen», sin lo que viene después del tabulador vertical", () => {
    const overview =
      "Cemaco | Data Hub\nInvitado      \nArchivos adjuntos \nRegistros de la reunión   \n\n\nResumen\nActualización de HubSpot y pruebas de integración con ajustes pendientes\u000b\u000bActualización de Datos\u000bSe avanzó.";
    expect(deQueTrato({ titulo: "Cemaco | Data Hub", summary: { overview }, minuta: "Otra cosa." })).toBe("Actualización de HubSpot y pruebas de integración con ajustes pendientes");
  });

  it("el formato «Notas rápidas» (sin «Resumen»): la primera línea después del título, saltando el relleno", () => {
    const overview =
      "Califica la nueva pestaña Notas rápidas respondiendo una encuesta breve.\n\nCemaco | Data Hub\n\n\n     \n\nRevisión técnica de integraciones con HubSpot\n\nArquitectura y alcance\nLa integración unifica clientes.";
    expect(deQueTrato({ titulo: "Cemaco | Data Hub", summary: { overview }, minuta: null })).toBe("Revisión técnica de integraciones con HubSpot");
  });

  it("sin notas que se entiendan, la primera oración de la minuta; sin nada guardado, null", () => {
    expect(deQueTrato({ titulo: "Cemaco | ", summary: null, minuta: "Se revisó la vista 360. Quedó pendiente la carga." })).toBe("Se revisó la vista 360.");
    // Un overview de otro formato (Fireflies) sin «Resumen» ni el título: no se adivina.
    expect(deQueTrato({ titulo: "Cemaco | ", summary: { overview: "Párrafo libre de Fireflies." }, minuta: "La minuta manda." })).toBe("La minuta manda.");
    expect(deQueTrato({ titulo: "Cemaco | ", summary: null, minuta: null })).toBeNull();
    expect(deQueTrato({ titulo: "Cemaco | ", summary: { overview: "   " }, minuta: "  " })).toBeNull();
  });

  it("los íconos de Google se van y los guiones del texto quedan; las notas en inglés también (el lector de material-cronograma)", () => {
    const overview = "Resumen\n\uE001 Cemaco Internacional - CRM: revisión de la integración\u000bDetalle";
    expect(deQueTrato({ titulo: "Cemaco | Data Hub", summary: { overview }, minuta: null })).toBe("Cemaco Internacional - CRM: revisión de la integración");
    expect(deQueTrato({ titulo: "Weekly", summary: { overview: "Weekly\nInvited\n\nSummary\nThe team reviewed the ERP sync." }, minuta: null })).toBe("The team reviewed the ERP sync.");
  });

  it("si después de «Resumen» viene otro encabezado, o Gemini dice que no resumió, no se adivina: va la minuta", () => {
    expect(deQueTrato({ titulo: "X", summary: { overview: "Resumen\n\nDecisiones\nSe acordó la fecha." }, minuta: "Se revisó el alcance." })).toBe("Se revisó el alcance.");
    const sinResumen = "Resumen\nNo se generó ningún resumen para esta reunión porque no hubo suficiente conversación en un idioma admitido.";
    expect(deQueTrato({ titulo: "X", summary: { overview: sinResumen }, minuta: null })).toBeNull();
  });

  it("se corta en una palabra si se pasa del tope, sin markdown", () => {
    const largo = `**Se revisó** ${"la integración del ERP con HubSpot ".repeat(10)}`;
    const linea = enUnaLinea(largo);
    expect(linea.length).toBeLessThanOrEqual(TOPE_DE_LA_LINEA);
    expect(linea.endsWith("…")).toBe(true);
    expect(linea.startsWith("Se revisó la integración")).toBe(true);
    expect(linea).not.toContain("*");
  });
});

describe("quién es quién entre los asistentes", () => {
  const base = { plataforma: null, contactos: new Map([["ana@cemaco.co.cr", { nombre: "Ana Pérez", cargo: "Jefa de TI" }]]), dominiosDelEquipo: new Set(["smarteamcr.com"]), dominiosDelCliente: new Set(["cemaco.co.cr"]) };
  const equipo = new Map([["liliana@smarteamcr.com", "Liliana Moreno"]]);

  it("Smarteam por su nombre, el cliente con su cargo y los demás con su correo; sin asistencia, el resumen de invitados", () => {
    const q = armarQuienEstuvo({
      ...base,
      filas: [],
      participantes: ["liliana@smarteamcr.com", "ana@cemaco.co.cr", "pedro@cemaco.co.cr", "josue@delphostec.com"],
      organizador: "liliana@smarteamcr.com",
      estadoDeConferencia: null,
      equipo,
    });
    expect(asistentesParaClaude(q)).toEqual({
      resumen: "4 invitados · 2 del cliente",
      smarteam: ["Liliana Moreno"],
      cliente: ["Ana Pérez (Jefa de TI)", "pedro@cemaco.co.cr"],
      otros: ["josue@delphostec.com"],
    });
  });

  it("con la asistencia de Meet, dice quién no entró; un lado vacío no va", () => {
    const fila = (correo: string, entro: boolean): FilaDeQuienEstuvo => ({ correo, esDelEquipo: correo.endsWith("@smarteamcr.com"), respuesta: "ACEPTO", entro: entro ? new Date() : null, minutos: entro ? 30 : null, nombre: null });
    const q = armarQuienEstuvo({
      ...base,
      filas: [fila("liliana@smarteamcr.com", true), fila("ana@cemaco.co.cr", false)],
      participantes: [],
      organizador: "liliana@smarteamcr.com",
      estadoDeConferencia: "OCURRIO",
      equipo,
    });
    expect(asistentesParaClaude(q)).toEqual({ resumen: "Estuvo 1 de 2 · nadie del cliente", smarteam: ["Liliana Moreno"], cliente: ["Ana Pérez (Jefa de TI), no entró"] });
  });

  it("nombra hasta ocho por lado y cuenta los demás", () => {
    const muchos = Array.from({ length: TOPE_POR_LADO + 3 }, (_, i) => `p${i}@cemaco.co.cr`);
    const q = armarQuienEstuvo({ ...base, filas: [], participantes: muchos, organizador: null, estadoDeConferencia: null, equipo });
    const a = asistentesParaClaude(q);
    expect(a.cliente).toHaveLength(TOPE_POR_LADO + 1);
    expect(a.cliente?.at(-1)).toBe("y 3 más");
  });
});

describe("los proyectos y los días de los filtros", () => {
  it("los nombres en una frase; sin proyecto, null (la herramienta dice «de la cuenta»)", () => {
    expect(nombresDeProyectos(["CEMACO "])).toBe("CEMACO");
    expect(nombresDeProyectos(["CEMACO", "Cemaco Internacional - CRM"])).toBe("CEMACO y Cemaco Internacional - CRM");
    expect(nombresDeProyectos(["A", "B", "C"])).toBe("A, B y C");
    expect(nombresDeProyectos([])).toBeNull();
  });

  it("un día de Costa Rica (UTC-6) va de las 06:00 UTC a las 06:00 UTC del siguiente", () => {
    expect(inicioDelDia("2026-11-16").toISOString()).toBe("2026-11-16T06:00:00.000Z");
    expect(finDelDia("2026-11-16").toISOString()).toBe("2026-11-17T06:00:00.000Z");
    // Las 18:30 del 16 en Costa Rica (00:30 del 17 en UTC) es del 16.
    const deNoche = new Date("2026-11-17T00:30:00.000Z");
    expect(deNoche >= inicioDelDia("2026-11-16") && deNoche < finDelDia("2026-11-16")).toBe(true);
  });
});

describe("antes de llenar una plantilla, Claude pregunta qué reuniones usar (10 dic)", () => {
  it("las candidatas por proyecto o serie, las del cliente aparte, con su fecha y una propuesta; si ya las dijo, no pregunta", () => {
    expect(ANTES_DE_LLENARLA).toContain("¿Uso estas o eliges otras?");
    expect(ANTES_DE_LLENARLA).toContain("por proyecto o por serie");
    expect(ANTES_DE_LLENARLA).toContain("las del cliente aparte de las de puertas adentro");
    expect(ANTES_DE_LLENARLA).toContain("con su fecha");
    expect(ANTES_DE_LLENARLA).toContain("propones usar");
    expect(ANTES_DE_LLENARLA).toContain("Si ya dijo qué reuniones usar, no preguntes.");
  });
});

describe("buscar en las reuniones (2026-12-11)", () => {
  it("las comillas de Claude («…», “…”) pasan a las rectas, que la búsqueda entiende como frase", () => {
    expect(consultaParaBuscar("«integración con el ERP»")).toBe('"integración con el ERP"');
    expect(consultaParaBuscar("“pipeline”  de   ventas")).toBe('"pipeline" de ventas');
  });

  it("el segundo intento busca cualquiera de las palabras sueltas", () => {
    expect(conCualquieraDeLasPalabras("presupuesto embudo marketing")).toBe("presupuesto or embudo or marketing");
    expect(conCualquieraDeLasPalabras("ERP de la empresa")).toBe("ERP or empresa");
  });

  it("no aplica a una frase, a un «or» ya escrito, a una exclusión ni a una sola palabra", () => {
    expect(conCualquieraDeLasPalabras("«integración con el ERP»")).toBeNull();
    expect(conCualquieraDeLasPalabras("erp or sap")).toBeNull();
    expect(conCualquieraDeLasPalabras("erp -sap")).toBeNull();
    expect(conCualquieraDeLasPalabras("presupuesto")).toBeNull();
    expect(conCualquieraDeLasPalabras("el de la")).toBeNull();
  });
});

describe("las notas de una reunión con su tope", () => {
  it("cortas, enteras", () => {
    expect(notasConTope({ texto: "Decisiones: X.", esencial: 14 })).toEqual({ notas: "Decisiones: X.", recortada: false });
  });

  it("largas, cortadas en un salto de línea y marcadas", () => {
    const linea = "Una línea de las notas de la reunión con algo de detalle.\n";
    const r = notasConTope({ texto: linea.repeat(200), esencial: 100 });
    expect(r.recortada).toBe(true);
    expect(r.notas.length).toBeLessThanOrEqual(TOPE_DE_NOTAS_POR_REUNION + 4);
    expect(r.notas.endsWith("\n[…]")).toBe(true);
  });
});
