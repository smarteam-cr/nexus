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

  it("al subir el archivo exportado se guarda ya normalizado y se sugiere «La transcripción»", () => {
    const r = textoDelArchivo("reunion.txt", FIREFLIES);
    expect(r.tipoSugerido).toBe("transcripcion");
    expect(r.texto.startsWith("Elías González Ugalde: No había visto")).toBe(true);
    expect(r.texto).not.toMatch(/Participants|undefined/);
  });
});
