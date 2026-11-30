import { describe, expect, it } from "vitest";
import { comprimirConversacion } from "./conversacion";
import { esDeFireflies, normalizarFireflies } from "./formato-fireflies";
import { normalizarSubtitulos, textoDelArchivo } from "./reunion-a-mano";

/**
 * lib/sessions/formato-fireflies.test.ts — la exportación de Fireflies (2026-11-30, Líneas Hospitalarias: la reunión del
 * 27 nov daba 0 turnos y el Resumen de La escala descartó todas sus piezas «sin una cita que esté en la reunión»).
 * La forma es la de la exportación real; el texto, uno de ejemplo.
 */
const FIREFLIES = [
  "Propuesta CRM | Empresa/Smarteam",
  "",
  "undefined undefined",
  "Recorded on Nov 27, 2026 via , 47m",
  "",
  "Participants",
  "",
  "HubSpot",
  "Nicolas Ferrero, Lead Account Executive",
  "",
  "CR Smarteam S.A",
  "Alexander Vanegas, Customer Success Lead",
  "David Acevedo, Director Comercial SC",
  "Elías González Ugalde, Revenue & Operations Lead",
  "",
  "Other",
  "Fireflies.Ai Notetaker Alexand",
  "",
  "Transcript",
  "",
  "0:00 | Elías",
  "No había visto que ya estaba aquí. Hola.",
  "",
  "9:52 | Alexander",
  "Hola, David. Cómo estás?",
  "",
  "9:55 | David",
  "Hola. Buen día. Hoy registramos las visitas en un Excel y se nos pierden.",
  "",
  "9:59 | David",
  "Son unas cuarenta por semana.",
  "",
  "1:02:15 | Nicolas",
  "Desde HubSpot les mandamos la propuesta.",
].join("\n");

describe("normalizarFireflies", () => {
  it("pasa «m:ss | Nombre» + el texto abajo a «Nombre: texto», con el nombre completo de la lista de participantes", () => {
    /* La edición que la pone en rojo: no reconocer «0:00 | Elías» (la reunión real daba 0 turnos). */
    expect(normalizarFireflies(FIREFLIES).split("\n")).toEqual([
      "Elías González Ugalde: No había visto que ya estaba aquí. Hola.",
      "Alexander Vanegas: Hola, David. Cómo estás?",
      "David Acevedo: Hola. Buen día. Hoy registramos las visitas en un Excel y se nos pierden. Son unas cuarenta por semana.",
      "Nicolas Ferrero: Desde HubSpot les mandamos la propuesta.",
    ]);
  });

  it("la cabecera (título, «undefined undefined», «Recorded on», los participantes, el notetaker) no es ningún turno", () => {
    const turnos = comprimirConversacion(FIREFLIES, Number.POSITIVE_INFINITY).turnos;
    expect(turnos.map((t) => t.hablante)).toEqual(["Elías González Ugalde", "Alexander Vanegas", "David Acevedo", "Nicolas Ferrero"]);
    expect(turnos.some((t) => /undefined|Recorded on|Participants|Notetaker/i.test(t.texto))).toBe(false);
    expect(turnos[2]).toMatchObject({ n: 3, hablante: "David Acevedo" });
  });

  it("un nombre de pila que dos personas comparten queda como lo escribió Fireflies", () => {
    const dos = ["Participants", "Ana Pérez, Gerente", "Ana Mora, Directora", "Transcript", "0:01 | Ana", "Hola a todos.", "0:05 | Luis", "Buenas."].join("\n");
    expect(normalizarFireflies(dos)).toBe("Ana: Hola a todos.\nLuis: Buenas.");
  });

  it("los formatos que ya andan salen iguales: Meet/Gemini, «Nombre: texto» y los subtítulos ya pasados", () => {
    const meet = ["Reunión - Transcripción", "00:00:00", "Ana Pérez: Buen día a todos.", "00:00:05", "Luis Mora: Hola, Ana. Arranquemos."].join("\n");
    expect(esDeFireflies(meet)).toBe(false);
    expect(normalizarFireflies(meet)).toBe(meet);
    const vtt = normalizarSubtitulos(["WEBVTT", "", "00:00:01.000 --> 00:00:04.000", "<v Ana Pérez>Buen día a todos.</v>", "", "00:00:05.000 --> 00:00:07.000", "<v Luis>Hola.</v>"].join("\n"));
    expect(normalizarFireflies(vtt)).toBe(vtt);
    // Una sola línea con «0:00 | …» no alcanza para decir que es de Fireflies.
    expect(esDeFireflies("Agenda\n0:00 | Bienvenida\nAna: hola")).toBe(false);
  });

  it("una transcripción de Meet con una agenda con horas adentro NO se toma por Fireflies (revisión del 30 nov)", () => {
    /* La edición que la pone en rojo: decidir solo por «dos líneas m:ss | algo» (se borraba lo de antes de la agenda y la
       reunión entera quedaba como un turno de «Demo de HubSpot»). */
    const conAgenda = [
      "Ana Pérez: Buen día. Repasemos la agenda.",
      "9:00 | Bienvenida",
      "9:30 | Demo de HubSpot",
      "Luis Mora: Perfecto, arranquemos con la bienvenida.",
      "Ana Pérez: Hoy registramos todo en Excel.",
      "Luis Mora: Entonces les muestro el CRM.",
    ].join("\n");
    expect(esDeFireflies(conAgenda)).toBe(false);
    expect(normalizarFireflies(conAgenda)).toBe(conAgenda);
    expect(comprimirConversacion(conAgenda, Number.POSITIVE_INFINITY).turnos.map((t) => t.hablante)).toEqual(["Ana Pérez", "Luis Mora", "Ana Pérez", "Luis Mora"]);
  });

  it("un participante sin cargo cuenta: con dos «David» en la lista, el turno queda como «David» (no se le pone el apellido de otro)", () => {
    const dos = ["Participants", "David Acevedo, Director Comercial", "David Solano", "Transcript", "0:01 | David", "Hola a todos.", "0:05 | Ana", "Buenas."].join("\n");
    expect(normalizarFireflies(dos).split("\n")[0]).toBe("David: Hola a todos.");
  });

  it("los grupos de empresa de la lista («CR Smarteam S.A», «HubSpot») no son personas", () => {
    const conGrupo = ["Participants", "CR Smarteam S.A", "Alexander Vanegas, Customer Success Lead", "Transcript", "0:01 | CR", "Hola.", "0:02 | Alexander", "Buenas."].join("\n");
    expect(normalizarFireflies(conGrupo).split("\n")).toEqual(["CR: Hola.", "Alexander Vanegas: Buenas."]);
  });

  it("«0:05 | Ana Pérez: Buen día» en la misma línea también se lee (no queda vacío)", () => {
    const enLinea = ["0:05 | Ana Pérez: Buen día a todos.", "0:09 | Luis: Hola, Ana.", "Sigamos con la demo."].join("\n");
    expect(normalizarFireflies(enLinea).split("\n")).toEqual(["Ana Pérez: Buen día a todos.", "Luis: Hola, Ana. Sigamos con la demo."]);
  });

  it("al subir el archivo exportado se guarda ya normalizado y se sugiere «La transcripción»", () => {
    const r = textoDelArchivo("reunion.txt", FIREFLIES);
    expect(r.tipoSugerido).toBe("transcripcion");
    expect(r.texto.startsWith("Elías González Ugalde: No había visto")).toBe(true);
    expect(r.texto).not.toMatch(/Participants|undefined/);
  });
});
