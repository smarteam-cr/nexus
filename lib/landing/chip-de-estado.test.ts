import { describe, expect, it } from "vitest";
import { partirLaCita, separarLaFecha, tonoDelEstado, tonosDeLosChipsDeSistemas } from "./chip-de-estado";

describe("tonoDelEstado", () => {
  it("rojo lo que no funciona o falta, verde lo que ya está, ámbar lo demás", () => {
    expect(tonoDelEstado("Roto: no existe")).toBe("rojo");
    expect(tonoDelEstado("Pendiente")).toBe("rojo");
    expect(tonoDelEstado("No manda nada")).toBe("rojo");
    expect(tonoDelEstado("Entregado")).toBe("verde");
    expect(tonoDelEstado("Listo para recibir")).toBe("verde");
    expect(tonoDelEstado("En construcción")).toBe("ambar");
    expect(tonoDelEstado("Solo el contacto")).toBe("ambar");
    expect(tonoDelEstado("")).toBe("ambar");
  });
  it("«no funciona» gana a «funciona»", () => {
    expect(tonoDelEstado("Hoy no funciona")).toBe("rojo");
    expect(tonoDelEstado("Funciona; sin sincronización")).toBe("verde");
  });
  it("lo bueno negado es rojo y lo que va a medias es ámbar (revisión del 4 dic)", () => {
    expect(tonoDelEstado("No entregado")).toBe("rojo");
    expect(tonoDelEstado("No confirmado")).toBe("rojo");
    expect(tonoDelEstado("No aprobado")).toBe("rojo");
    expect(tonoDelEstado("No hecho")).toBe("rojo");
    expect(tonoDelEstado("Aún no está listo")).toBe("rojo");
    expect(tonoDelEstado("Funciona a medias")).toBe("ambar");
    expect(tonoDelEstado("Entregado en parte")).toBe("ambar");
    expect(tonoDelEstado("Entregado")).toBe("verde");
  });
});

describe("tonosDeLosChipsDeSistemas", () => {
  it("HubSpot naranja, Smarteam blanco y los demás en orden", () => {
    expect(tonosDeLosChipsDeSistemas(["HubSpot · Sales", "POS", "VTEX", "ERP", "API de Smarteam en medio"])).toEqual(["hubspot", "s1", "s2", "s3", "propio"]);
  });
});

describe("separarLaFecha", () => {
  it("saca el chip de la fecha y deja su valor", () => {
    expect(separarLaFecha(["HubSpot", "Comprometido: 15 de enero", "ERP"], "comprometid")).toEqual({ fecha: "15 de enero", resto: ["HubSpot", "ERP"] });
  });
  it("sin patrón, sin coincidencia o con un patrón roto no separa nada", () => {
    expect(separarLaFecha(["HubSpot"], undefined).fecha).toBeNull();
    expect(separarLaFecha(["HubSpot"], "comprometid").fecha).toBeNull();
    expect(separarLaFecha(["HubSpot"], "(").resto).toEqual(["HubSpot"]);
  });
});

describe("partirLaCita", () => {
  it("separa lo citado de quién lo dijo", () => {
    expect(partirLaCita("«Construir la fundación correcta» — José Pablo, Tecnología, octubre 2026.")).toEqual({
      cita: "«Construir la fundación correcta»",
      quien: "José Pablo, Tecnología, octubre 2026.",
    });
  });
  it("sin raya, todo es la cita", () => {
    expect(partirLaCita("Una frase sin autor")).toEqual({ cita: "Una frase sin autor", quien: "" });
  });
});
