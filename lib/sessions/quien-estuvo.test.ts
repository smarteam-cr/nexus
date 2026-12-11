import { describe, expect, it } from "vitest";
import {
  armarQuienEstuvo,
  calzaConElCorreo,
  conElLadoDe,
  inicialesDe,
  mismoNombre,
  palabrasDelNombre,
  pareceSesionInterna,
  sinNadieDelCliente,
  textoDeLaRespuesta,
  type EntradaDeQuienEstuvo,
  type FilaDeQuienEstuvo,
} from "./quien-estuvo";

const equipo = new Map([
  ["liz@smarteamcr.com", "Liz Navarro"],
  ["eli@smarteamcr.com", "Elías González"],
]);

function fila(correo: string, extra: Partial<FilaDeQuienEstuvo> = {}): FilaDeQuienEstuvo {
  return { correo, esDelEquipo: correo.endsWith("@smarteamcr.com"), respuesta: "ACEPTO", entro: null, minutos: null, nombre: null, ...extra };
}

function entrada(extra: Partial<EntradaDeQuienEstuvo> = {}): EntradaDeQuienEstuvo {
  return {
    filas: [],
    participantes: [],
    organizador: null,
    plataforma: null,
    estadoDeConferencia: null,
    equipo,
    contactos: new Map(),
    dominiosDelEquipo: new Set(["smarteamcr.com"]),
    dominiosDelCliente: new Set(["lineashospitalarias.com"]),
    ...extra,
  };
}

describe("armarQuienEstuvo — Meet con asistencia", () => {
  it("el sync del 11 nov: Liz y alguien de HubSpot entraron, nadie del cliente", () => {
    const q = armarQuienEstuvo(
      entrada({
        estadoDeConferencia: "OCURRIO",
        organizador: "liz@smarteamcr.com",
        filas: [
          fila("liz@smarteamcr.com", { entro: new Date(), minutos: 12 }),
          fila("nferrero@hubspot.com", { entro: new Date(), minutos: 10 }),
          fila("eli@smarteamcr.com", { respuesta: "SIN_RESPONDER" }),
        ],
      }),
    );
    expect(q.resumen).toBe("Estuvieron 2 de 3 · nadie del cliente");
    expect(q.nadieDelCliente).toBe(true);
    expect(q.conAsistencia).toBe(true);
    expect(q.nota).toBeNull();
    const nico = q.personas.find((p) => p.correo === "nferrero@hubspot.com");
    expect(nico).toMatchObject({ lado: "otro", dominio: "hubspot.com", entro: true, minutos: 10 });
    expect(q.personas.find((p) => p.correo === "eli@smarteamcr.com")).toMatchObject({ entro: false, nombre: "Elías González" });
    expect(q.personas[0].organizo).toBe(true);
  });

  it("quien entró sin correo (meet:users/…) cuenta con su nombre", () => {
    const q = armarQuienEstuvo(
      entrada({
        estadoDeConferencia: "OCURRIO",
        filas: [fila("dir.saludencasa@lineashospitalarias.com", { entro: new Date(), minutos: 40 }), fila("meet:users/123", { esDelEquipo: false, respuesta: null, entro: new Date(), minutos: 35, nombre: "Ana del celular" })],
      }),
    );
    expect(q.resumen).toBe("Estuvieron 2 de 2 · 1 del cliente");
    expect(q.personas.find((p) => p.correo === null)).toMatchObject({ nombre: "Ana del celular", entro: true, minutos: 35 });
  });
});

describe("quien entró a Meet sin correo y es un invitado de la reunión, es esa persona (Cemaco, 11 dic)", () => {
  const cemaco = (filas: FilaDeQuienEstuvo[], contactos: [string, string][] = []) =>
    armarQuienEstuvo(
      entrada({
        estadoDeConferencia: "OCURRIO",
        organizador: "liz@smarteamcr.com",
        dominiosDelCliente: new Set(["cemaco.co.cr"]),
        contactos: new Map(contactos.map(([correo, nombre]) => [correo, { nombre, cargo: correo.startsWith("jespinoza") ? "Jefe de TI" : null }])),
        filas,
      }),
    );
  const A_LAS_10 = new Date("2026-12-03T15:00:00Z");
  const sinCorreo = (id: string, nombre: string, minutos = 30, entro = A_LAS_10) => fila(`meet:users/${id}`, { esDelEquipo: false, respuesta: null, entro, minutos, nombre });
  const JOSE: [string, string] = ["jespinoza@cemaco.co.cr", "Jose Pablo Espinoza Rivas"];

  it("el Data Hub: José Pablo entró con su nombre, sin el correo: cuenta como él, entró, y no sale entre los de afuera", () => {
    const q = cemaco([fila("liz@smarteamcr.com", { entro: new Date(), minutos: 45 }), fila("jespinoza@cemaco.co.cr"), sinCorreo("1", "Jose Pablo Espinoza Rivas")], [JOSE]);
    expect(q.resumen).toBe("Estuvieron 2 de 2 · 1 del cliente");
    expect(q.nadieDelCliente).toBe(false);
    expect(q.personas.find((p) => p.correo === "jespinoza@cemaco.co.cr")).toMatchObject({ nombre: "Jose Pablo Espinoza Rivas", cargo: "Jefe de TI", lado: "cliente", entro: true, minutos: 30 });
    expect(q.personas.some((p) => p.correo === null)).toBe(false);
  });

  it("sin tildes, sin mayúsculas y con menos palabras, si es inequívoco: «jose pablo», «José Espinoza»", () => {
    for (const nombre of ["jose pablo", "José  Espinoza", "JOSÉ PABLO ESPINOZA"]) {
      const q = cemaco([fila("liz@smarteamcr.com", { entro: new Date() }), fila("jespinoza@cemaco.co.cr"), sinCorreo("1", nombre)], [JOSE]);
      expect(q.personas.find((p) => p.correo === "jespinoza@cemaco.co.cr")?.entro, nombre).toBe(true);
      expect(q.personas.some((p) => p.correo === null), nombre).toBe(false);
    }
  });

  it("«noel Mondragon» con el nombre del calendario, o solo con el correo (nmondragon@)", () => {
    const delCliente = (q: ReturnType<typeof cemaco>) => q.personas.filter((p) => p.correo !== "liz@smarteamcr.com");
    const conNombre = cemaco([fila("nmondragon@cemaco.co.cr", { nombre: "Noel Mondragon" }), sinCorreo("1", "noel Mondragon")]);
    expect(delCliente(conNombre)).toEqual([expect.objectContaining({ correo: "nmondragon@cemaco.co.cr", entro: true })]);
    const soloCorreo = cemaco([fila("nmondragon@cemaco.co.cr"), sinCorreo("1", "Noel Mondragón")]);
    expect(delCliente(soloCorreo)).toEqual([expect.objectContaining({ correo: "nmondragon@cemaco.co.cr", entro: true })]);
    const conPunto = cemaco([fila("noel.mondragon@cemaco.co.cr"), sinCorreo("1", "Noel Mondragon")]);
    expect(delCliente(conPunto)).toEqual([expect.objectContaining({ correo: "noel.mondragon@cemaco.co.cr", entro: true })]);
  });

  it("⛔ si calza con dos invitados, no se junta: «Jose Pablo» con José Pablo Espinoza y José Pablo Solís", () => {
    const q = cemaco(
      [fila("liz@smarteamcr.com", { entro: new Date() }), fila("jespinoza@cemaco.co.cr"), fila("jsolis@cemaco.co.cr"), sinCorreo("1", "Jose Pablo")],
      [JOSE, ["jsolis@cemaco.co.cr", "José Pablo Solís"]],
    );
    expect(q.personas.find((p) => p.correo === null)).toMatchObject({ nombre: "Jose Pablo", entro: true });
    expect(q.personas.filter((p) => p.correo?.endsWith("@cemaco.co.cr")).map((p) => p.entro)).toEqual([false, false]);
    expect(q.resumen).toBe("Estuvieron 2 de 3");
  });

  it("⛔ si dos participantes calzan con el mismo invitado, no se junta ninguno", () => {
    const q = cemaco([fila("jespinoza@cemaco.co.cr"), sinCorreo("1", "Jose Pablo"), sinCorreo("2", "José Pablo Espinoza")], [JOSE]);
    expect(q.personas.filter((p) => p.correo === null)).toHaveLength(2);
    expect(q.personas.find((p) => p.correo === "jespinoza@cemaco.co.cr")?.entro).toBe(false);
  });

  it("⛔ no se junta con una sola palabra, con otro nombre de pila, ni con un contacto que no está invitado", () => {
    const soloJose = cemaco([fila("jespinoza@cemaco.co.cr"), sinCorreo("1", "Jose")], [JOSE]);
    expect(soloJose.personas.find((p) => p.correo === "jespinoza@cemaco.co.cr")?.entro).toBe(false);
    const otroDePila = cemaco([fila("jespinoza@cemaco.co.cr"), sinCorreo("1", "Pablo Espinoza")], [JOSE]);
    expect(otroDePila.personas.find((p) => p.correo === "jespinoza@cemaco.co.cr")?.entro).toBe(false);
    // El contacto existe en la cuenta, pero no estaba invitado: quien entró con su nombre sigue entre los de afuera.
    const noInvitado = cemaco([fila("liz@smarteamcr.com", { entro: new Date() }), sinCorreo("1", "Jose Pablo Espinoza Rivas")], [JOSE]);
    expect(noInvitado.personas.find((p) => p.correo === null)).toMatchObject({ nombre: "Jose Pablo Espinoza Rivas", lado: "otro" });
  });

  it("⛔ con un invitado que ya entró con su cuenta, no se junta (aunque sea la misma persona desde otro aparato)", () => {
    const q = cemaco([fila("liz@smarteamcr.com", { entro: new Date(), minutos: 40 }), fila("jespinoza@cemaco.co.cr", { entro: new Date(), minutos: 20 }), sinCorreo("1", "Jose Pablo Espinoza Rivas", 35)], [JOSE]);
    expect(q.personas.find((p) => p.correo === null)).toMatchObject({ nombre: "Jose Pablo Espinoza Rivas", entro: true });
    expect(q.resumen).toBe("Estuvieron 3 de 3 · 1 del cliente");
  });

  it("⛔ revisión: un invitado sin nombre conocido cuyo correo podría ser el suyo también cuenta como posible (jsolis@, jpz.personal@)", () => {
    const q = cemaco([fila("liz@smarteamcr.com", { entro: new Date() }), fila("jespinoza@cemaco.co.cr"), fila("jsolis@cemaco.co.cr"), sinCorreo("1", "José Pablo")], [JOSE]);
    expect(q.personas.find((p) => p.correo === null)).toMatchObject({ nombre: "José Pablo" });
    expect(q.personas.find((p) => p.correo === "jespinoza@cemaco.co.cr")?.entro).toBe(false);
    const perez = cemaco([fila("liz@smarteamcr.com", { entro: new Date() }), fila("jperez@cemaco.co.cr"), fila("jpz.personal@gmail.com"), sinCorreo("1", "Juan Pérez")]);
    expect(perez.personas.find((p) => p.correo === "jperez@cemaco.co.cr")?.entro).toBe(false);
    expect(perez.personas.some((p) => p.correo === null)).toBe(true);
    // «andrea.guardado» no es posible para «Ana de Granadino»: la junta con ana.granadino@ sigue.
    const ana = cemaco([fila("liz@smarteamcr.com", { entro: new Date() }), fila("ana.granadino@cemaco.co.cr"), fila("andrea.guardado@cemaco.co.cr"), sinCorreo("1", "Ana de Granadino")]);
    expect(ana.personas.find((p) => p.correo === "ana.granadino@cemaco.co.cr")).toMatchObject({ entro: true, nombre: "Ana de Granadino" });
  });

  it("un «podría ser» no frena un nombre idéntico al del contacto, y lo ya juntado sale de la mesa (STLA, Distelsa, Tecoloco)", () => {
    // Saul Orozco es idéntico al contacto: ssolano@ (sin nombre, empieza con s) no lo frena.
    const saul = cemaco([fila("liz@smarteamcr.com", { entro: new Date() }), fila("sorozco@cemaco.co.cr"), fila("ssolano@cemaco.co.cr"), sinCorreo("1", "Saul Orozco")], [["sorozco@cemaco.co.cr", "Saul Orozco"]]);
    expect(saul.personas.find((p) => p.correo === "sorozco@cemaco.co.cr")?.entro).toBe(true);
    // mhoyos@ «podría ser» María José, pero calza con Miroslava: se junta Miroslava, y en la vuelta siguiente María José.
    const stla = cemaco(
      [fila("liz@smarteamcr.com", { entro: new Date() }), fila("mjgarcia@cemaco.co.cr"), fila("mhoyos@cemaco.co.cr"), sinCorreo("1", "María José García"), sinCorreo("2", "Miroslava Hoyos Quihuis")],
      [["mjgarcia@cemaco.co.cr", "María José García Garcia Mendoza"]],
    );
    expect(stla.personas.filter((p) => p.correo?.endsWith("@cemaco.co.cr")).map((p) => [p.correo, p.entro])).toEqual(
      expect.arrayContaining([
        ["mhoyos@cemaco.co.cr", true],
        ["mjgarcia@cemaco.co.cr", true],
      ]),
    );
    expect(stla.personas.some((p) => p.correo === null)).toBe(false);
    const tecoloco = cemaco([fila("liz@smarteamcr.com", { entro: new Date() }), fila("ana.granadino@cemaco.co.cr"), fila("andrea.guardado@cemaco.co.cr"), sinCorreo("1", "Ana de Granadino"), sinCorreo("2", "Andrea Guardado")]);
    expect(tecoloco.personas.filter((p) => p.correo === null)).toHaveLength(0);
  });

  it("⛔ revisión: con alguien de HubSpot o de Smarteam, solo con el nombre idéntico (si no, un «nadie del cliente» falso)", () => {
    // El rep de HubSpot ya entró con su cuenta: el director del cliente sin cuenta sigue en la lista y frena «nadie del cliente».
    const adentro = cemaco([fila("jlopez@hubspot.com", { entro: new Date() }), fila("liz@smarteamcr.com", { entro: new Date() }), sinCorreo("1", "Jorge López")]);
    expect(adentro.resumen).toBe("Estuvieron 3 de 3");
    // No entró con su cuenta: por inicial y apellido no se junta con alguien que no es del cliente.
    const afuera = cemaco([fila("jlopez@hubspot.com"), fila("liz@smarteamcr.com", { entro: new Date() }), sinCorreo("1", "Jorge López")]);
    expect(afuera.personas.find((p) => p.correo === null)).toMatchObject({ nombre: "Jorge López" });
    expect(afuera.nadieDelCliente).toBe(false);
    // Del equipo: «Juan Carlos» no es «Juan Carlos Vega» (podría ser un cliente); «Elías González» idéntico, sí.
    const equipo = cemaco([fila("liz@smarteamcr.com", { entro: new Date() }), fila("eli@smarteamcr.com"), sinCorreo("1", "Elias Gonzalez")]);
    expect(equipo.personas.find((p) => p.correo === "eli@smarteamcr.com")?.entro).toBe(true);
    const parecido = armarQuienEstuvo(
      entrada({ estadoDeConferencia: "OCURRIO", equipo: new Map([["jcvega@smarteamcr.com", "Juan Carlos Vega"]]), filas: [fila("jcvega@smarteamcr.com"), sinCorreo("1", "Juan Carlos")] }),
    );
    expect(parecido.personas.find((p) => p.correo === "jcvega@smarteamcr.com")?.entro).toBe(false);
    expect(parecido.personas.some((p) => p.correo === null)).toBe(true);
  });

  it("⛔ revisión: ni el segundo apellido suelto, ni la cuarta palabra, ni un apellido de una letra", () => {
    const maria = cemaco([fila("mfvargas@cemaco.co.cr"), sinCorreo("1", "María Rodríguez")], [["mfvargas@cemaco.co.cr", "Maria Fernanda Vargas Rodriguez"]]);
    expect(maria.personas.find((p) => p.correo === "mfvargas@cemaco.co.cr")?.entro).toBe(false);
    const rivas = cemaco([fila("jrivas@cemaco.co.cr"), sinCorreo("1", "José Pablo Espinoza Rivas")]);
    expect(rivas.personas.find((p) => p.correo === "jrivas@cemaco.co.cr")?.entro).toBe(false);
    const ti = cemaco([fila("ti@cemaco.co.cr"), sinCorreo("1", "Tomás I.")]);
    expect(ti.personas.find((p) => p.correo === "ti@cemaco.co.cr")?.entro).toBe(false);
  });

  it("⛔ revisión: sin la asistencia de Meet cerrada no se junta (la reunión movida, o Meet que todavía no decide)", () => {
    for (const estadoDeConferencia of [null, "SIN_ACCESO" as const]) {
      const q = armarQuienEstuvo(
        entrada({ estadoDeConferencia, dominiosDelCliente: new Set(["cemaco.co.cr"]), contactos: new Map([JOSE].map(([c, n]) => [c, { nombre: n, cargo: null }])), filas: [fila("jespinoza@cemaco.co.cr"), sinCorreo("1", "Jose Pablo Espinoza Rivas")] }),
      );
      expect(q.personas.find((p) => p.correo === "jespinoza@cemaco.co.cr")?.entro, String(estadoDeConferencia)).toBeNull();
      expect(q.personas.some((p) => p.correo === null), String(estadoDeConferencia)).toBe(true);
    }
  });

  it("revisión: juntado por el correo, se queda con el nombre que mostró Meet (Ulacit: jvega@ es Juan Carlos Vega Rivera)", () => {
    const q = cemaco([fila("liz@smarteamcr.com", { entro: new Date() }), fila("jvega@cemaco.co.cr"), sinCorreo("1", "Juan Carlos Vega Rivera")]);
    expect(q.personas.find((p) => p.correo === "jvega@cemaco.co.cr")).toMatchObject({ nombre: "Juan Carlos Vega Rivera", entro: true });
  });

  it("revisión: la misma persona en dos filas sin correo (salió y volvió) se junta una vez, con los minutos mayores", () => {
    const q = cemaco([fila("liz@smarteamcr.com", { entro: new Date() }), fila("jespinoza@cemaco.co.cr"), sinCorreo("1", "Jose Pablo Espinoza Rivas", 10), sinCorreo("2", "José Pablo Espinoza Rivas", 25)], [JOSE]);
    expect(q.personas.filter((p) => p.correo !== "liz@smarteamcr.com")).toEqual([expect.objectContaining({ correo: "jespinoza@cemaco.co.cr", entro: true, minutos: 25 })]);
    expect(q.resumen).toBe("Estuvieron 2 de 2 · 1 del cliente");
  });

  it("⛔ 2.ª revisión: con alguien de afuera nunca (ni idéntico): el freno de «nadie del cliente» se queda", () => {
    // Un dominio que la cuenta no tiene (el del grupo) y que no es contacto suyo: «Juan Castro» puede ser del cliente.
    const grupo = cemaco([fila("liz@smarteamcr.com", { entro: new Date() }), fila("jcastro@grupocemaco.com", { nombre: "Juan Castro" }), sinCorreo("1", "Juan Castro")]);
    expect(grupo.personas.find((p) => p.correo === "jcastro@grupocemaco.com")?.entro).toBe(false);
    expect(grupo.nadieDelCliente).toBe(false);
    const hubspot = cemaco([fila("liz@smarteamcr.com", { entro: new Date() }), fila("maria.lopez@hubspot.com"), sinCorreo("1", "Maria Lopez")]);
    expect(hubspot.personas.find((p) => p.correo === "maria.lopez@hubspot.com")?.entro).toBe(false);
    // Idéntico al correo de la agencia, pero jespinoza@ del cliente podría ser: no se junta con ninguno.
    const agencia = cemaco([fila("liz@smarteamcr.com", { entro: new Date() }), fila("jose.pablo@agencia.com"), fila("jespinoza@cemaco.co.cr"), sinCorreo("1", "Jose Pablo")]);
    expect(agencia.personas.filter((p) => p.correo && p.correo !== "liz@smarteamcr.com").map((p) => p.entro)).toEqual([false, false]);
    expect(agencia.nadieDelCliente).toBe(false);
    // Del cliente, idéntico por el correo: sí, desde la primera vuelta.
    const delCliente = cemaco([fila("liz@smarteamcr.com", { entro: new Date() }), fila("laura.chaverri@cemaco.co.cr"), sinCorreo("1", "Laura Chaverri")]);
    expect(delCliente.personas.find((p) => p.correo === "laura.chaverri@cemaco.co.cr")).toMatchObject({ entro: true, nombre: "Laura Chaverri" });
  });

  it("⛔ 2.ª revisión: un contacto sin nombre de verdad se mira por el correo, y uno de una palabra descarta otro nombre de pila", () => {
    const sinNombre = cemaco(
      [fila("liz@smarteamcr.com", { entro: new Date() }), fila("jespinoza@cemaco.co.cr"), fila("jsolis@cemaco.co.cr"), sinCorreo("1", "Jose Pablo")],
      [["jespinoza@cemaco.co.cr", "jespinoza@cemaco.co.cr"], ["jsolis@cemaco.co.cr", "José Pablo Solís"]],
    );
    expect(sinNombre.personas.find((p) => p.correo === "jsolis@cemaco.co.cr")?.entro).toBe(false);
    expect(sinNombre.personas.some((p) => p.correo === null)).toBe(true);
    // El caso de Cemaco con el contacto sin nombre en HubSpot: se junta por el correo y toma el nombre de Meet.
    const cemacoSinNombre = cemaco([fila("liz@smarteamcr.com", { entro: new Date() }), fila("jespinoza@cemaco.co.cr"), sinCorreo("1", "Jose Pablo Espinoza Rivas")], [["jespinoza@cemaco.co.cr", "Contacto sin nombre"]]);
    expect(cemacoSinNombre.personas.find((p) => p.correo === "jespinoza@cemaco.co.cr")).toMatchObject({ entro: true, nombre: "Jose Pablo Espinoza Rivas" });
    const maria = cemaco([fila("liz@smarteamcr.com", { entro: new Date() }), fila("mrodriguez@cemaco.co.cr"), sinCorreo("1", "Mario Rodríguez")], [["mrodriguez@cemaco.co.cr", "María"]]);
    expect(maria.personas.find((p) => p.correo === "mrodriguez@cemaco.co.cr")?.entro).toBe(false);
  });

  it("⛔ 2.ª revisión: un nombre que calza con alguien que ya está adentro no se junta (puede ser él desde otro aparato)", () => {
    const q = armarQuienEstuvo(
      entrada({
        estadoDeConferencia: "OCURRIO",
        dominiosDelCliente: new Set(["cemaco.co.cr"]),
        equipo: new Map([["jpmora@smarteamcr.com", "José Pablo Mora"]]),
        contactos: new Map([["jespinoza@cemaco.co.cr", { nombre: "Jose Pablo Espinoza Rivas", cargo: null }]]),
        filas: [fila("jpmora@smarteamcr.com", { entro: new Date(), minutos: 40 }), fila("jespinoza@cemaco.co.cr"), sinCorreo("1", "Jose Pablo")],
      }),
    );
    expect(q.personas.find((p) => p.correo === "jespinoza@cemaco.co.cr")?.entro).toBe(false);
    expect(q.resumen).toBe("Estuvieron 2 de 2");
    // La laptop y el teléfono con otra cuenta: ni Espinoza ni Solís se dan por entrados con el «Jose Pablo» del teléfono.
    const dos = cemaco(
      [fila("liz@smarteamcr.com", { entro: new Date() }), fila("jespinoza@cemaco.co.cr"), fila("jsolis@cemaco.co.cr"), sinCorreo("1", "Jose Pablo Espinoza Rivas"), sinCorreo("2", "Jose Pablo")],
      [JOSE, ["jsolis@cemaco.co.cr", "José Pablo Solís"]],
    );
    expect(dos.personas.find((p) => p.correo === "jsolis@cemaco.co.cr")?.entro).toBe(false);
  });

  it("2.ª revisión: quien salió y volvió suma sus tramos, sin contar dos veces lo que se superpone", () => {
    const media = new Date(A_LAS_10.getTime() + 30 * 60_000);
    const q = cemaco([fila("liz@smarteamcr.com", { entro: new Date() }), fila("jespinoza@cemaco.co.cr"), sinCorreo("1", "Jose Pablo Espinoza Rivas", 10), sinCorreo("2", "Jose Pablo Espinoza Rivas", 25, media)], [JOSE]);
    expect(q.personas.find((p) => p.correo === "jespinoza@cemaco.co.cr")?.minutos).toBe(35);
  });

  it("⛔ revisión: un grabador con el nombre de alguien no es esa persona", () => {
    const q = cemaco([fila("nmondragon@cemaco.co.cr", { nombre: "Noel Mondragon" }), sinCorreo("1", "Noel Mondragon (Copilot)")]);
    expect(q.personas.find((p) => p.correo === "nmondragon@cemaco.co.cr")?.entro).toBe(false);
  });
});

describe("mismoNombre y calzaConElCorreo", () => {
  const n = palabrasDelNombre;
  it("el más corto, en orden y con el mismo nombre de pila, dentro del más largo; al menos dos palabras", () => {
    expect(n("  José   Pablo  ")).toEqual(["jose", "pablo"]);
    expect(mismoNombre(n("Jose pablo"), n("José Pablo Espinoza Rivas"))).toBe(true);
    expect(mismoNombre(n("Jose Espinoza"), n("José Pablo Espinoza Rivas"))).toBe(true);
    expect(mismoNombre(n("Pablo Espinoza"), n("José Pablo Espinoza Rivas"))).toBe(false);
    expect(mismoNombre(n("Espinoza Jose"), n("José Pablo Espinoza Rivas"))).toBe(false);
    expect(mismoNombre(n("Jose"), n("Jose"))).toBe(false);
    expect(mismoNombre(n("Ana Pérez"), n("Ana Pereira"))).toBe(false);
    expect(mismoNombre(n("Jose Espinoza Rivas"), n("José Pablo Espinoza Rivas"))).toBe(true);
    expect(mismoNombre(n("Jose Rivas"), n("José Pablo Espinoza Rivas"))).toBe(false);
    expect(mismoNombre(n("María Rodríguez"), n("Maria Fernanda Vargas Rodriguez"))).toBe(false);
    expect(mismoNombre(n("Diana Amador"), n("Diana Diana Amador"))).toBe(true);
  });
  it("el correo: nombre.apellido, o la inicial y un apellido", () => {
    expect(calzaConElCorreo(n("Noel Mondragon"), "nmondragon@cemaco.co.cr")).toBe(true);
    expect(calzaConElCorreo(n("José Pablo Espinoza Rivas"), "jespinoza@cemaco.co.cr")).toBe(true);
    expect(calzaConElCorreo(n("Noel Mondragon"), "noel.mondragon@cemaco.co.cr")).toBe(true);
    expect(calzaConElCorreo(n("Noel Mondragon"), "nmora@cemaco.co.cr")).toBe(false);
    expect(calzaConElCorreo(n("Noel"), "noel@cemaco.co.cr")).toBe(false);
    expect(calzaConElCorreo(n("Ana del celular"), "dir.saludencasa@lineashospitalarias.com")).toBe(false);
    expect(calzaConElCorreo(n("José Pablo Espinoza Rivas"), "jrivas@cemaco.co.cr")).toBe(false);
    expect(calzaConElCorreo(n("Juan Carlos Vega Rivera"), "jcarlos@cemaco.co.cr")).toBe(false);
    expect(calzaConElCorreo(n("Heilyn Salas Chavarría"), "hsalas@smartagrocr.com")).toBe(true);
    expect(calzaConElCorreo(n("Tomás I."), "ti@cemaco.co.cr")).toBe(false);
  });
});

describe("armarQuienEstuvo — sin asistencia", () => {
  it("Zoom: solo invitados, y lo dice", () => {
    const q = armarQuienEstuvo(
      entrada({
        plataforma: "ZOOM",
        estadoDeConferencia: null,
        filas: [fila("nferrero@hubspot.com"), fila("dir.saludencasa@lineashospitalarias.com"), fila("eli@smarteamcr.com")],
      }),
    );
    expect(q.resumen).toBe("3 invitados · 1 del cliente");
    expect(q.conAsistencia).toBe(false);
    expect(q.nota).toBe("Fue por Zoom: solo sabemos a quién se invitó, no quién entró.");
    expect(q.personas.every((p) => p.entro === null && p.minutos === null)).toBe(true);
  });

  it("un Zoom con estadoDeConferencia (no debería) no inventa asistencia", () => {
    const q = armarQuienEstuvo(entrada({ plataforma: "TEAMS", estadoDeConferencia: "OCURRIO", filas: [fila("x@ice.go.cr", { entro: new Date(), minutos: 5 })] }));
    expect(q.conAsistencia).toBe(false);
    expect(q.personas[0].entro).toBeNull();
  });

  it("Meet sin mirar todavía: invitados y el aviso", () => {
    const q = armarQuienEstuvo(entrada({ filas: [fila("eli@smarteamcr.com")] }));
    expect(q.resumen).toBe("1 invitado · nadie del cliente");
    expect(q.nota).toMatch(/todavía no dice/);
  });

  it("agregada a mano: los participantes, también uno sin correo", () => {
    const q = armarQuienEstuvo(entrada({ participantes: ["eli@smarteamcr.com", "dir.saludencasa@lineashospitalarias.com", "Don Carlos"] }));
    expect(q.resumen).toBe("3 invitados · 1 del cliente");
    expect(q.personas.find((p) => p.nombre === "Don Carlos")?.lado).toBe("otro");
  });

  it("sin dominios del dueño ni contactos (sin dueño) no afirma «nadie del cliente»", () => {
    const q = armarQuienEstuvo(entrada({ dominiosDelCliente: new Set(), filas: [fila("eli@smarteamcr.com"), fila("ana@empresa.com")] }));
    expect(q.resumen).toBe("2 invitados");
    expect(q.nadieDelCliente).toBe(false);
  });

  it("un contacto de HubSpot del dueño es del cliente aunque use otro dominio", () => {
    const q = armarQuienEstuvo(entrada({ filas: [fila("gerente@gmail.com")], contactos: new Map([["gerente@gmail.com", { nombre: "Gerente", cargo: "Director" }]]) }));
    expect(q.personas[0]).toMatchObject({ lado: "cliente", nombre: "Gerente", cargo: "Director" });
    expect(q.nadieDelCliente).toBe(false);
  });
});

describe("sinNadieDelCliente (el buscador)", () => {
  it("marca la reunión sin nadie con el dominio del cliente", () => {
    const d = new Set(["lineashospitalarias.com"]);
    expect(sinNadieDelCliente(["liz@smarteamcr.com", "nferrero@hubspot.com"], d)).toBe(true);
    expect(sinNadieDelCliente(["liz@smarteamcr.com", "Dir.SaludEnCasa@LineasHospitalarias.com"], d)).toBe(false);
  });
  it("sin dominios del cliente no afirma nada", () => {
    expect(sinNadieDelCliente(["liz@smarteamcr.com"], new Set())).toBe(false);
  });
});

describe("pareceSesionInterna — recomendar que es interna (2026-11-28, el sync del 11 nov de Líneas Hospitalarias)", () => {
  it("Smarteam y HubSpot, nadie del cliente: sí, y dice de dónde son los de afuera", () => {
    const q = armarQuienEstuvo(entrada({ filas: [fila("liz@smarteamcr.com"), fila("nferrero@hubspot.com")] }));
    expect(pareceSesionInterna(q)).toBe(true);
    expect(q.dominiosDeAfuera).toEqual(["hubspot.com"]);
  });
  it("con alguien del cliente invitado, aunque no haya entrado: no", () => {
    const q = armarQuienEstuvo(
      entrada({
        estadoDeConferencia: "OCURRIO",
        filas: [fila("liz@smarteamcr.com", { entro: new Date(), minutos: 12 }), fila("nferrero@hubspot.com", { entro: new Date() }), fila("dir@lineashospitalarias.com")],
      }),
    );
    expect(q.nadieDelCliente).toBe(true);
    expect(pareceSesionInterna(q)).toBe(false);
  });
  it("alguien anotado por su nombre, sin correo (una reunión pegada a mano), puede ser del cliente: no se recomienda", () => {
    /* La edición que la pone en rojo: contar a «Ana Pérez» como «de afuera» (la revisión del 28 nov lo cazó así). */
    const q = armarQuienEstuvo(entrada({ participantes: ["eli@smarteamcr.com", "nferrero@hubspot.com", "Ana Pérez"] }));
    expect(pareceSesionInterna(q)).toBe(false);
    expect(q.nadieDelCliente).toBe(false);
    expect(q.resumen).toBe("3 invitados");
  });

  it("quien entró a Meet sin cuenta también frena la recomendación", () => {
    const q = armarQuienEstuvo(
      entrada({
        estadoDeConferencia: "OCURRIO",
        filas: [fila("liz@smarteamcr.com", { entro: new Date() }), fila("nferrero@hubspot.com", { entro: new Date() }), fila("meet:users/9", { esDelEquipo: false, respuesta: null, entro: new Date(), nombre: "Invitado" })],
      }),
    );
    expect(pareceSesionInterna(q)).toBe(false);
  });

  it("solo el equipo (de puertas adentro), o sin dominios del cliente: no se recomienda", () => {
    expect(pareceSesionInterna(armarQuienEstuvo(entrada({ filas: [fila("liz@smarteamcr.com"), fila("eli@smarteamcr.com")] })))).toBe(false);
    expect(pareceSesionInterna(armarQuienEstuvo(entrada({ dominiosDelCliente: new Set(), filas: [fila("nferrero@hubspot.com")] })))).toBe(false);
  });
});

describe("inicialesDe", () => {
  it("como en Google Calendar", () => {
    expect(inicialesDe({ nombre: "Liz Navarro", correo: "liz@smarteamcr.com" })).toBe("LN");
    expect(inicialesDe({ nombre: null, correo: "nferrero@hubspot.com" })).toBe("N");
    expect(inicialesDe({ nombre: null, correo: null })).toBe("?");
  });
});

describe("conElLadoDe — una sola regla de lado en la página", () => {
  it("alguien del dominio del cliente que no es contacto de HubSpot es «cliente» también abajo", () => {
    const q = armarQuienEstuvo(entrada({ filas: [fila("dir.saludencasa@lineashospitalarias.com")] }));
    const abajo = conElLadoDe([{ email: "Dir.SaludEnCasa@lineashospitalarias.com", nombre: null, cargo: null, lado: "otro" as const }], q);
    expect(abajo[0].lado).toBe("cliente");
  });
});

describe("textoDeLaRespuesta", () => {
  it("en palabras", () => {
    expect(textoDeLaRespuesta("ACEPTO")).toBe("Aceptó");
    expect(textoDeLaRespuesta("RECHAZO")).toBe("No va");
    expect(textoDeLaRespuesta(null)).toBeNull();
  });
});
