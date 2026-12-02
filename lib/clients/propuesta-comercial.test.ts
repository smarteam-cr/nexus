import { describe, expect, it } from "vitest";
import {
  armarPropuesta,
  elegirNegocio,
  elegirPropuestaDeNexus,
  enlaceVigente,
  propuestaDeNexus,
  enlaceSeguro,
  propuestaDeHubspot,
  type NegocioConPropuesta,
  type PropuestaDeNexusCandidata,
} from "./propuesta-comercial";

const HOY = new Date("2026-12-02T12:00:00Z");

const negocio = (o: Partial<NegocioConPropuesta> & { id: string }): NegocioConPropuesta => ({
  nombre: o.id,
  etapa: null,
  cierre: null,
  ganado: false,
  cerrado: false,
  enlace: null,
  ...o,
});

describe("elegirNegocio: ganado más reciente > abierto más próximo > nada", () => {
  it("gana el ganado más reciente, aunque haya abiertos más cerca de hoy", () => {
    const r = elegirNegocio(
      [
        negocio({ id: "ganado-viejo", ganado: true, cerrado: true, cierre: "2025-03-01" }),
        negocio({ id: "ganado-nuevo", ganado: true, cerrado: true, cierre: "2026-06-01" }),
        negocio({ id: "abierto", cierre: "2026-12-03" }),
      ],
      HOY,
    );
    expect(r?.id).toBe("ganado-nuevo");
  });

  it("sin ganados, el abierto con la fecha de cierre más cercana a hoy (antes o después)", () => {
    const r = elegirNegocio(
      [
        negocio({ id: "lejos", cierre: "2027-06-01" }),
        negocio({ id: "vencido-ayer", cierre: "2026-12-01" }),
        negocio({ id: "sin-fecha" }),
        negocio({ id: "en-un-mes", cierre: "2027-01-02" }),
      ],
      HOY,
    );
    expect(r?.id).toBe("vencido-ayer");
  });

  it("un abierto sin fecha cuenta, pero al final", () => {
    expect(elegirNegocio([negocio({ id: "sin-fecha" })], HOY)?.id).toBe("sin-fecha");
  });

  it("los perdidos no cuentan: solo perdidos = nada", () => {
    expect(elegirNegocio([negocio({ id: "perdido", cerrado: true, cierre: "2026-11-30" })], HOY)).toBeNull();
    expect(elegirNegocio([], HOY)).toBeNull();
  });
});

describe("propuestaDeHubspot", () => {
  it("un ganado sin enlace no tapa al abierto que sí lo tiene", () => {
    const r = propuestaDeHubspot(
      [
        negocio({ id: "ganado", ganado: true, cerrado: true, cierre: "2026-10-01" }),
        negocio({ id: "abierto", cierre: "2026-12-10", enlace: "https://app-na1.hubspotdocuments.com/documents/1" }),
      ],
      HOY,
    );
    expect("negocio" in r && r.negocio.id).toBe("abierto");
  });

  it("sin ningún enlace, nombra el negocio que la regla elegiría", () => {
    const r = propuestaDeHubspot([negocio({ id: "ganado", ganado: true, cerrado: true, cierre: "2026-10-01" })], HOY);
    expect("sinEnlace" in r && r.sinEnlace?.id).toBe("ganado");
  });
});

describe("enlaceSeguro", () => {
  it("solo http(s)", () => {
    expect(enlaceSeguro(" https://app-na1.hubspotdocuments.com/x ")).toBe("https://app-na1.hubspotdocuments.com/x");
    expect(enlaceSeguro("javascript:alert(1)")).toBeNull();
    expect(enlaceSeguro("ver el correo")).toBeNull();
  });
});

describe("elegirPropuestaDeNexus", () => {
  const bc = (o: Partial<PropuestaDeNexusCandidata> & { id: string }): PropuestaDeNexusCandidata => ({
    nombre: o.id,
    hubspotDealId: null,
    publicada: false,
    enlaceVivo: false,
    aprobada: false,
    publishedAt: null,
    updatedAt: new Date("2026-11-01"),
    ...o,
  });

  it("la publicada gana al borrador más reciente; la aprobada a la publicada", () => {
    const borrador = bc({ id: "borrador", updatedAt: new Date("2026-12-01") });
    const publicada = bc({ id: "publicada", publicada: true, enlaceVivo: true, publishedAt: new Date("2026-11-20") });
    const aprobada = bc({ id: "aprobada", publicada: true, enlaceVivo: true, aprobada: true, publishedAt: new Date("2026-10-01") });
    expect(elegirPropuestaDeNexus([borrador, publicada], null)?.id).toBe("publicada");
    expect(elegirPropuestaDeNexus([borrador, publicada, aprobada], null)?.id).toBe("aprobada");
  });

  it("si alguna es del negocio del proyecto, solo esas cuentan", () => {
    const otra = bc({ id: "otra", publicada: true, enlaceVivo: true, publishedAt: new Date("2026-11-20") });
    const delNegocio = bc({ id: "del-negocio", hubspotDealId: "D1" });
    expect(elegirPropuestaDeNexus([otra, delNegocio], "D1")?.id).toBe("del-negocio");
    expect(elegirPropuestaDeNexus([otra, delNegocio], "D9")?.id).toBe("otra");
  });

  it("sin propuestas, nada", () => {
    expect(elegirPropuestaDeNexus([], null)).toBeNull();
  });
});

describe("armarPropuesta: publicada de Nexus > aceptada de HubSpot > borrador de Nexus > nada", () => {
  const publicada = { fuente: "nexus", nombre: "P", estado: "publicada", aprobada: false, href: "/external/propuesta/t" } as const;
  const borrador = { fuente: "nexus", nombre: "B", estado: "activa", aprobada: false, href: "/business-cases/b" } as const;
  const enHubspot = propuestaDeHubspot(
    [negocio({ id: "Cuprica | SALES HUB", ganado: true, cerrado: true, cierre: "2026-11-09", enlace: "https://app-na1.hubspotdocuments.com/d" })],
    HOY,
  );

  it("la publicada de Nexus gana a todo", () => {
    expect(armarPropuesta({ publicada, borrador: null, hubspot: enHubspot })).toBe(publicada);
  });

  it("la aceptada de HubSpot gana al borrador de Nexus, y lo nombra (Cuprica)", () => {
    const r = armarPropuesta({ publicada: null, borrador, hubspot: enHubspot });
    expect(r.fuente).toBe("hubspot");
    expect(r.fuente === "hubspot" && r.borradorEnNexus).toEqual({ nombre: "B", href: "/business-cases/b" });
  });

  it("sin enlace en HubSpot, o si HubSpot falla, queda el borrador", () => {
    expect(armarPropuesta({ publicada: null, borrador, hubspot: { sinEnlace: null } })).toBe(borrador);
    expect(armarPropuesta({ publicada: null, borrador, hubspot: "fallo" })).toBe(borrador);
  });

  it("sin nada: dice si HubSpot falló o qué negocio no tiene el enlace", () => {
    expect(armarPropuesta({ publicada: null, borrador: null, hubspot: "fallo" })).toEqual({ fuente: "ninguna", negocioSinEnlace: null, hubspotFallo: true });
    const sinEnlace = propuestaDeHubspot([negocio({ id: "N", ganado: true, cerrado: true, etapa: "Ganado" })], HOY);
    expect(armarPropuesta({ publicada: null, borrador: null, hubspot: sinEnlace })).toEqual({
      fuente: "ninguna",
      negocioSinEnlace: { nombre: "N", etapa: "Ganado" },
      hubspotFallo: false,
    });
  });
});

describe("propuestaDeHubspot con el negocio del proyecto", () => {
  const ventas = negocio({ id: "sales-hub", ganado: true, cerrado: true, cierre: "2026-11-09", enlace: "https://h/sales" });
  const desarrollo = negocio({ id: "desarrollo", ganado: true, cerrado: true, cierre: "2026-06-01", enlace: "https://h/dev" });

  it("el negocio del proyecto gana al ganado más reciente de la empresa", () => {
    const r = propuestaDeHubspot([ventas, desarrollo], HOY, "desarrollo");
    expect("negocio" in r && r.negocio.id).toBe("desarrollo");
  });

  it("si el del proyecto no tiene el enlace, vuelve la regla de la empresa", () => {
    const sinEnlace = { ...desarrollo, enlace: null };
    const r = propuestaDeHubspot([ventas, sinEnlace], HOY, "desarrollo");
    expect("negocio" in r && r.negocio.id).toBe("sales-hub");
  });

  it("sin ningún enlace, nombra el negocio del proyecto", () => {
    const r = propuestaDeHubspot([{ ...ventas, enlace: null }, { ...desarrollo, enlace: null }], HOY, "desarrollo");
    expect("sinEnlace" in r && r.sinEnlace?.id).toBe("desarrollo");
  });
});

describe("enlaceVigente", () => {
  const ayer = new Date("2026-12-01T12:00:00Z");
  const base = { publishedAt: ayer, approvedAt: null, access: { revokedAt: null, expiresAt: null } };

  it("publicada con acceso sin revocar ni vencer", () => {
    expect(enlaceVigente(base, HOY)).toBe(true);
  });
  it("sin publicar, sin acceso o revocada: no", () => {
    expect(enlaceVigente({ ...base, publishedAt: null }, HOY)).toBe(false);
    expect(enlaceVigente({ ...base, access: null }, HOY)).toBe(false);
    expect(enlaceVigente({ ...base, access: { revokedAt: ayer, expiresAt: null } }, HOY)).toBe(false);
  });
  it("vencida no, salvo que el cliente la haya aprobado", () => {
    const vencida = { ...base, access: { revokedAt: null, expiresAt: ayer } };
    expect(enlaceVigente(vencida, HOY)).toBe(false);
    expect(enlaceVigente({ ...vencida, approvedAt: ayer }, HOY)).toBe(true);
  });
});

describe("propuestaDeNexus: el botón va al editor interno, nunca al enlace del cliente", () => {
  const elegida = { id: "bc1", nombre: "P", enlaceVivo: true, aprobada: false };

  it("con ventas.read, al editor; sin el permiso, sin botón", () => {
    expect(propuestaDeNexus(elegida, true).publicada?.href).toBe("/business-cases/bc1");
    expect(propuestaDeNexus(elegida, false).publicada?.href).toBeNull();
  });
  it("sin enlace vigente es el borrador", () => {
    const r = propuestaDeNexus({ ...elegida, enlaceVivo: false }, true);
    expect(r.publicada).toBeNull();
    expect(r.borrador?.estado).toBe("activa");
  });
  it("nunca devuelve el enlace externo", () => {
    const r = propuestaDeNexus(elegida, true);
    expect(r.publicada?.href).not.toContain("/external/");
  });
});
