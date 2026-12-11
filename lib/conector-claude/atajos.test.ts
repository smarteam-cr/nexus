/**
 * lib/conector-claude/atajos.test.ts — los atajos del conector (./atajos.ts) y lo que subir_documento dice de las
 * reuniones (./armado-con.ts). Puro: sin base.
 */
import { describe, expect, it } from "vitest";
import { TOPE_AL_COMPLETAR, mensajeDelAtajo, nombreDelAtajo, tituloDelAtajo, valoresAlCompletar } from "./atajos";
import { armadoCon } from "./armado-con";

const DISENO = { slug: "diseno-de-integracion", nombre: "Diseño de la integración" };

describe("el atajo de una plantilla", () => {
  it("se llama «plantilla-…» y su título empieza por «Plantilla:», para que «plantilla» los liste juntos", () => {
    expect(nombreDelAtajo(DISENO.slug)).toBe("plantilla-diseno-de-integracion");
    expect(tituloDelAtajo(DISENO.nombre)).toBe("Plantilla: Diseño de la integración");
  });

  it("pide traer ESA plantilla, ubicar la cuenta y no subir hasta que la persona lo diga, con las reuniones usadas", () => {
    const m = mensajeDelAtajo(DISENO, { cuenta: "  Cemaco " });
    expect(m).toContain("Arma «Diseño de la integración» con la plantilla de Nexus para la cuenta «Cemaco».");
    expect(m).toContain('leer_plantilla (plantilla: "diseno-de-integracion")');
    expect(m).toContain("buscar_cuenta («Cemaco»)");
    expect(m).toContain("no lo subas a Nexus hasta que yo te lo diga");
    expect(m).toContain("pasa en reuniones los ids de las reuniones que usaste");
    expect(m).not.toContain("Además:");
  });

  it("antes de armarlo, muestra las reuniones candidatas y pregunta cuáles usar, salvo que la persona ya lo haya dicho (10 dic)", () => {
    const m = mensajeDelAtajo(DISENO, { cuenta: "Cemaco" });
    expect(m).toContain("Antes de armarlo, muéstrame las reuniones candidatas");
    expect(m).toContain("las del cliente aparte de las de puertas adentro");
    expect(m).toContain("Pregúntame «¿Uso estas o eliges otras?», salvo que ya te haya dicho cuáles.");
    // Ya no las junta solo.
    expect(m).not.toContain("juntar tú mismo");
  });

  it("suma lo que pide la persona, y la cuenta no rompe las comillas del pedido", () => {
    const m = mensajeDelAtajo(DISENO, { cuenta: "«kölbi»", instrucciones: "  Solo la parte del ERP. " });
    expect(m).toContain("para la cuenta «kölbi».");
    expect(m.endsWith("Además: Solo la parte del ERP.")).toBe(true);
  });
});

describe("el completado de la cuenta", () => {
  it("sin repetir, hasta 100, y dice si quedaron más", () => {
    expect(valoresAlCompletar(["Cemaco", "Cemaco", "Cemaco Ecuador"])).toEqual({ values: ["Cemaco", "Cemaco Ecuador"], total: 2, hasMore: false });
    const muchas = Array.from({ length: 130 }, (_, i) => `Cuenta ${i}`);
    const r = valoresAlCompletar(muchas);
    expect(r.values).toHaveLength(TOPE_AL_COMPLETAR);
    expect(r).toMatchObject({ total: 130, hasMore: true });
  });
});

describe("lo que subir_documento dice de las reuniones", () => {
  it("si quedaron todas, solo cuántas", () => {
    expect(armadoCon(3, [])).toEqual({ reunionesGuardadas: 3 });
  });

  it("⛔ las que no quedaron, por el id que mandó Claude y sin decir de quién son; el documento sí se subió", () => {
    expect(armadoCon(1, ["r-2"])).toEqual({
      reunionesGuardadas: 1,
      reunionesFuera: ["r-2"],
      nota: "Una reunión no quedó en «Armado con:» porque no es de esta cuenta, no existe o todavía no ocurrió. El documento sí se subió.",
    });
    expect(armadoCon(0, ["a", "b"]).nota).toBe("2 reuniones no quedaron en «Armado con:» porque no son de esta cuenta, no existen o todavía no ocurrieron. El documento sí se subió.");
  });
});
