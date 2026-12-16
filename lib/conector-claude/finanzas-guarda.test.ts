/**
 * lib/conector-claude/finanzas-guarda.test.ts — ⛔ ninguna herramienta de Finanzas del conector se salta la guarda de su
 * pantalla (2026-12-15).
 *
 * Dos pruebas que se rompen por razones distintas:
 *  - En el TEXTO: toda definición con nombre `finanzas_…` es un `definirDeFinanzas({` con su `guarda`, y nada de
 *    Finanzas se define con el `definir` de siempre (que no mira permisos).
 *  - Al CORRER: sin el permiso, cada herramienta de Finanzas registrada responde la negativa y no toca la base; con el
 *    permiso, sí llega a leer (la guarda no es un «no» para todos).
 * Lo que ve cada persona en la lista de Claude lo prueba ./ruta.test.ts.
 */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import type { TeamMember } from "@prisma/client";
import { beforeEach, describe, expect, it, vi } from "vitest";

const estado = vi.hoisted(() => ({ permitido: false, tocadas: [] as string[], pedidas: [] as string[] }));

vi.mock("server-only", () => ({}));
// Una base que anota qué se tocó y nunca responde: sin el permiso, no se tiene que tocar nada.
vi.mock("@/lib/db/prisma", () => {
  const delegado = (modelo: string) =>
    new Proxy(
      {},
      {
        get: (_t, metodo) =>
          typeof metodo === "string" && metodo !== "then"
            ? () => {
                estado.tocadas.push(`${modelo}.${metodo}`);
                return Promise.reject(new Error(`la prueba no tiene base: ${modelo}.${metodo}`));
              }
            : undefined,
      },
    );
  return { prisma: new Proxy({}, { get: (_t, modelo) => (typeof modelo === "string" && modelo !== "then" ? delegado(modelo) : undefined) }) };
});
// El reporte del punto de equilibrio: uno de mentira con un salario por persona, para ver quién lo recibe sin sumar.
vi.mock("@/lib/cobranza", async (original) => ({
  ...(await original<typeof import("@/lib/cobranza")>()),
  loadReporteAnual: async () => ({ marca: "completo", salarios: [{ persona: "Alguien", monto: 2500 }] }),
}));
vi.mock("@/lib/finanzas/equilibrio-sin-salarios", () => ({
  sinSalariosPorPersona: (r: Record<string, unknown>) => ({ ...r, marca: "sin salarios", salarios: [] }),
}));
vi.mock("@/lib/finanzas/recurrencia-proyectada", () => ({ reporteConRecurrenciaProyectada: (r: unknown) => r }));
vi.mock("@/lib/auth/permissions/engine", async (original) => ({
  ...(await original<typeof import("@/lib/auth/permissions/engine")>()),
  can: async (_tm: unknown, seccion: string, accion: string) => {
    estado.pedidas.push(`${seccion}.${accion}`);
    return estado.permitido;
  },
}));

import { HERRAMIENTAS_DEL_CONECTOR } from "./registro-server";
import { reporteComoLaPantalla } from "./finanzas-server";
import { puedeEnFinanzas } from "./finanzas-acceso-server";
import { INICIO_DE_LA_NEGATIVA, PREFIJO_DE_FINANZAS, type GuardaDeFinanzas } from "./finanzas-guardas";
import type { ContextoDeNexus } from "@/lib/operaciones/contexto-server";

const CARPETA = join(process.cwd(), "lib", "conector-claude");
const GUARDAS: readonly GuardaDeFinanzas[] = ["cobranza", "cobranzaEditar", "caja", "cajaEditar", "planilla", "gastos"];

/** Cada definición del texto: con qué se define, su nombre y su guarda. */
function definicionesEnElTexto(): { archivo: string; con: string; nombre: string; guarda: string | null }[] {
  const out: { archivo: string; con: string; nombre: string; guarda: string | null }[] = [];
  for (const f of readdirSync(CARPETA)) {
    if (!f.endsWith(".ts") || f.endsWith(".test.ts")) continue;
    const texto = readFileSync(join(CARPETA, f), "utf8").replace(/\r\n/g, "\n");
    for (const b of texto.split(/(?=\bdefinir(?:DeFinanzas)?\(\{)/)) {
      const m = /^(definir(?:DeFinanzas)?)\(\{\s*nombre:\s*"([a-z_]+)"/.exec(b);
      if (!m) continue;
      // La guarda, entre las propiedades de arriba (antes de la descripción y la entrada).
      const cabeza = b.split(/\n\s*(?:entrada|descripcion):/)[0];
      out.push({ archivo: f, con: m[1], nombre: m[2], guarda: /\n\s*guarda:\s*"([a-zA-Z]+)",/.exec(cabeza)?.[1] ?? null });
    }
  }
  return out;
}

const persona = { id: "tm1", email: "alguien@smarteamcr.com", roleEnum: "CSE", permissionOverrides: null } as unknown as TeamMember;
const ctx = { persona, ahora: new Date("2026-12-15T15:00:00Z") } as unknown as ContextoDeNexus;
const deFinanzas = () => HERRAMIENTAS_DEL_CONECTOR.filter((h) => h.nombre.startsWith(PREFIJO_DE_FINANZAS));

beforeEach(() => {
  estado.permitido = false;
  estado.tocadas.length = 0;
  estado.pedidas.length = 0;
});

describe("⛔ qué permiso pide cada herramienta (foto fija: cambiarla es una decisión, no un ajuste)", () => {
  it("cada herramienta lleva la guarda de la pantalla de donde salen sus números", () => {
    expect(Object.fromEntries(deFinanzas().map((h) => [h.nombre, h.guarda]))).toEqual({
      finanzas_cobros: "cobranza",
      finanzas_cuenta: "cobranza",
      finanzas_facturas: "cobranza",
      finanzas_vendido_sin_facturar: "cobranzaEditar",
      finanzas_revision: "cobranzaEditar",
      finanzas_marcar_incobrable: "cobranzaEditar",
      finanzas_bancos: "caja",
      finanzas_flujo: "caja",
      finanzas_crecimiento: "caja",
      finanzas_mes: "caja",
      finanzas_licencias: "caja",
      finanzas_registrar_extracto_bcr: "cajaEditar",
      finanzas_cargar_saldo: "cajaEditar",
      finanzas_planilla: "planilla",
      finanzas_gastos: "gastos",
    });
  });

  it("Cobranza y Gastos piden su celda; editar Cobranza pide leer y escribir", async () => {
    estado.permitido = true;
    await puedeEnFinanzas(persona, "cobranza");
    expect(estado.pedidas).toEqual(["cobranza.read"]);
    estado.pedidas.length = 0;
    await puedeEnFinanzas(persona, "cobranzaEditar");
    expect(estado.pedidas).toEqual(["cobranza.read", "cobranza.write"]);
    estado.pedidas.length = 0;
    await puedeEnFinanzas(persona, "gastos");
    expect(estado.pedidas).toEqual(["gastos.read"]);
  });

  it("la Caja y la planilla piden su permiso por persona, no el de Cobranza", async () => {
    estado.permitido = true; // Todas las celdas de la matriz, sí: no alcanza.
    for (const g of ["caja", "cajaEditar", "planilla"] as const) expect(await puedeEnFinanzas(persona, g), g).toBe(false);
    const conCaja = { ...persona, permissionOverrides: { v: 1, sections: { tesoreria: { read: true } } } } as unknown as TeamMember;
    expect(await puedeEnFinanzas(conCaja, "caja")).toBe(true);
    expect(await puedeEnFinanzas(conCaja, "cajaEditar")).toBe(false);
    expect(await puedeEnFinanzas(conCaja, "planilla")).toBe(false);
    const conPlanilla = { ...persona, permissionOverrides: { v: 1, sections: { planilla: { read: true } } } } as unknown as TeamMember;
    expect(await puedeEnFinanzas(conPlanilla, "planilla")).toBe(true);
    expect(await puedeEnFinanzas(conPlanilla, "caja")).toBe(false);
  });
});

describe("⛔ las herramientas de Finanzas, en el texto", () => {
  const defs = definicionesEnElTexto();
  const finanzas = defs.filter((d) => d.nombre.startsWith(PREFIJO_DE_FINANZAS));

  it("las encuentra (si da cero, cambió la forma de definirlas y esta guarda no ve nada)", () => {
    expect(finanzas.length).toBeGreaterThanOrEqual(15);
  });

  it("toda herramienta de Finanzas se define con definirDeFinanzas y una guarda que existe", () => {
    for (const d of finanzas) {
      expect(d.con, `${d.archivo} › ${d.nombre}: se define con ${d.con}, que no mira permisos`).toBe("definirDeFinanzas");
      expect(GUARDAS, `${d.archivo} › ${d.nombre}: sin guarda o con una que no existe`).toContain(d.guarda);
    }
  });

  it("definirDeFinanzas solo se usa para herramientas de Finanzas", () => {
    for (const d of defs.filter((x) => x.con === "definirDeFinanzas")) expect(d.nombre.startsWith(PREFIJO_DE_FINANZAS), d.nombre).toBe(true);
  });
});

describe("⛔ las herramientas de Finanzas, al correr", () => {
  it("todas las registradas llevan su guarda, y son las mismas del texto", () => {
    const registradas = deFinanzas();
    for (const h of registradas) expect(GUARDAS, h.nombre).toContain(h.guarda);
    const delTexto = definicionesEnElTexto().filter((d) => d.nombre.startsWith(PREFIJO_DE_FINANZAS)).map((d) => d.nombre);
    expect(registradas.map((h) => h.nombre).sort()).toEqual([...delTexto].sort());
  });

  it("sin el permiso, cada una responde la negativa y no toca la base", async () => {
    for (const h of deFinanzas()) {
      estado.tocadas.length = 0;
      const r = await h.leer(ctx, {} as never);
      expect(r.ok, h.nombre).toBe(false);
      expect(!r.ok && r.texto.startsWith(INICIO_DE_LA_NEGATIVA), `${h.nombre}: ${!r.ok ? r.texto : "respondió datos"}`).toBe(true);
      expect(estado.tocadas, h.nombre).toEqual([]);
    }
  });

  it("con el permiso, la guarda deja pasar y la herramienta lee la base", async () => {
    estado.permitido = true;
    const h = deFinanzas().find((x) => x.nombre === "finanzas_cobros")!;
    await expect(h.leer(ctx, { que: "incobrables" } as never)).rejects.toThrow(/no tiene base/);
    expect(estado.tocadas).toContain("cuentaFinanciera.findMany");
  });

  it("la de la planilla no se abre con el permiso de Cobranza: pide el de la planilla", async () => {
    estado.permitido = true; // cobranza.read y cobranza.write, sí; la planilla por persona, no (es CSE sin marcas).
    const h = deFinanzas().find((x) => x.nombre === "finanzas_planilla")!;
    const r = await h.leer(ctx, {} as never);
    expect(!r.ok && r.texto.startsWith(INICIO_DE_LA_NEGATIVA)).toBe(true);
    expect(estado.tocadas).toEqual([]);
  });
});

describe("⛔ los salarios de cada persona, solo para quien los ve en Nexus", () => {
  const conMarcas = (sections: Record<string, Record<string, boolean>>) =>
    ({ persona: { ...persona, permissionOverrides: { v: 1, sections } }, ahora: new Date("2026-12-15T15:00:00Z") }) as unknown as ContextoDeNexus;

  it("con «Caja y pagos» y sin la planilla: el punto de equilibrio llega con la planilla sumada", async () => {
    const ctxCaja = conMarcas({ tesoreria: { read: true } });
    const { reporte, veSalarios } = await reporteComoLaPantalla(ctxCaja, 2026, "2026-12-15");
    expect(veSalarios).toBe(false);
    expect(reporte).toMatchObject({ marca: "sin salarios", salarios: [] });
  });

  it("con la planilla marcada: el mismo reporte que su pantalla, con los salarios", async () => {
    const { reporte, veSalarios } = await reporteComoLaPantalla(conMarcas({ tesoreria: { read: true }, planilla: { read: true } }), 2026, "2026-12-15");
    expect(veSalarios).toBe(true);
    expect(reporte).toMatchObject({ marca: "completo" });
  });

  it("con «Caja y pagos» y sin la planilla: la de la planilla responde la negativa, y la del mes sí pasa la guarda", async () => {
    const ctxCaja = conMarcas({ tesoreria: { read: true } });
    const planilla = deFinanzas().find((x) => x.nombre === "finanzas_planilla")!;
    const r = await planilla.leer(ctxCaja, {} as never);
    expect(!r.ok && r.texto.startsWith(INICIO_DE_LA_NEGATIVA)).toBe(true);
    const mes = deFinanzas().find((x) => x.nombre === "finanzas_mes")!;
    // Pasa la guarda y llega a leer: el reporte de mentira no trae meses, así que se cae más adelante, no en la guarda.
    const r2 = await mes.leer(ctxCaja, {} as never).catch((e: unknown) => ({ ok: false as const, texto: String(e) }));
    expect(!r2.ok && r2.texto.startsWith(INICIO_DE_LA_NEGATIVA)).toBe(false);
  });
});

describe("⛔ lo de una persona, dentro de las herramientas que lo leen (escaneo del texto)", () => {
  const texto = readFileSync(join(CARPETA, "finanzas-server.ts"), "utf8").replace(/\r\n/g, "\n");

  it("el cliente de cada pago a HubSpot, solo para dirección (como la pantalla de licencias)", () => {
    expect(texto).toMatch(/const pagos = isCostosRole\(ctx\.persona\.roleEnum\) \? pagosCompletos : soloLosPagos\(pagosCompletos\);/);
  });

  it("los movimientos de un banco: sin la planilla, las salidas no van una por una; sin Cobranza, las entradas tampoco", () => {
    expect(texto).toMatch(/veLaPlanilla: await puedeEnFinanzas\(ctx\.persona, "planilla"\),\n\s*veLaCobranza: await puedeEnFinanzas\(ctx\.persona, "cobranza"\),/);
    expect(texto).toMatch(/const sePuedeListar = \(f: Fila\) => f\.tipo === "TRASLADO" \|\| f\.tipo === "INTERES" \|\| \(f\.monto < 0 \? ve\.veLaPlanilla : ve\.veLaCobranza\);/);
  });

  it("los contratos de licencias de una cuenta, solo con el permiso de la Caja", () => {
    expect(texto).toMatch(/const conLicencias = await puedeEnFinanzas\(ctx\.persona, "caja"\);/);
    expect(texto).toMatch(/conLicencias \? cargarLicencias\(\) : Promise\.resolve\(\[\]\)/);
  });
});

describe("⛔ lo cliente por cliente y lo de dirección, dentro de las herramientas (escaneo del texto)", () => {
  const texto = readFileSync(join(CARPETA, "finanzas-server.ts"), "utf8").replace(/\r\n/g, "\n");
  const cuerpo = (desde: string, hasta: string) => texto.slice(texto.indexOf(desde), texto.indexOf(hasta, texto.indexOf(desde)));

  it("crecimiento: kölbi en lo comprometido y la concentración piden Cobranza", () => {
    expect(cuerpo("async function comprometidoDelAnio(", "async function concentracionDelAnio(")).toMatch(/if \(!\(await puedeEnFinanzas\(ctx\.persona, "cobranza"\)\)\)/);
    expect(cuerpo("async function concentracionDelAnio(", "async function ventasContraFacturado(")).toMatch(
      /if \(!\(await puedeEnFinanzas\(ctx\.persona, "cobranza"\)\)\) return \{ ok: false, texto: negativaDeFinanzas\("cobranza"\) \};/,
    );
  });

  it("flujo: los cobros uno por uno, solo con Cobranza", () => {
    expect(texto).toMatch(/const conCobranza = await puedeEnFinanzas\(ctx\.persona, "cobranza"\);/);
    expect(texto).toMatch(/conCobranza \? loadColaCobros\(hoy\) : Promise\.resolve\(null\),\n\s*conCobranza \? loadProyeccion\(hoy\) : Promise\.resolve\(null\),/);
  });

  it("el monto de cada contrato de licencias, solo para dirección (como la pantalla): en la cuenta, el flujo y las licencias", () => {
    // La cuenta y la herramienta de licencias: con la Caja, el % de servicio.
    expect(texto.match(/\.\.\.\(isCostosRole\(ctx\.persona\.roleEnum\)\n\s*\? \{ contrato: monto\(l\.montoContrato, l\.moneda\)/g)?.length).toBe(2);
    // El flujo: los contratos sin el pago a HubSpot, con su monto solo para dirección.
    expect(texto).toMatch(/const direccion = isCostosRole\(ctx\.persona\.roleEnum\);/);
    expect(texto).toMatch(/direccion \? `\$\{l\.cuentaNombre\} \(contrato de \$\{monto\(l\.montoContrato/);
  });

  it("cuenta: la rentabilidad (sale de la planilla), solo con el permiso de rentabilidad; las licencias, solo con la Caja", () => {
    expect(texto).toMatch(/const conRentabilidad = veRentabilidad\(ctx\.persona\.roleEnum\);/);
    expect(texto).toMatch(/conRentabilidad \? cargarMargenDeLaCuenta\(/);
    expect(texto).toMatch(/conLicencias \? cargarLicencias\(\) : Promise\.resolve\(\[\]\)/);
  });

  it("el ingreso de Smarteam: cliente por cliente pide Cobranza; la parte de un cliente en el total, la Caja", () => {
    // El resumen del crecimiento (la herramienta pide la Caja): las cuentas que más dejan de HubSpot, solo con Cobranza.
    expect(texto).toMatch(/const \[ingreso, conCobranza\] = await Promise\.all\(\[cargarIngresoDelAnio\(anio, hoy, reporte\), puedeEnFinanzas\(ctx\.persona, "cobranza"\)\]\);/);
    expect(texto).toMatch(/\.\.\.\(conCobranza\n\s*\? \{\n\s*lasCuentasQueMasDejan: ingreso\.clientes/);
    // La cuenta (la herramienta pide Cobranza): la parte del total y las comisiones del año, solo con la Caja.
    expect(texto).toMatch(/conLicencias \? reporteComoLaPantalla\(ctx, anio, hoy\)\.then\(\(r\): MesesConComisiones => r\.reporte\) : Promise\.resolve\(null\),/);
    expect(texto).toMatch(/\.\.\.\(conLicencias && suIngreso\n\s*\? \{\n\s*parte: `\$\{suIngreso\.parte\} % del ingreso de Smarteam/);
    // Las facturas que no se suman dos veces: con su cliente, solo con Cobranza (el resumen lo pregunta con la Caja).
    expect(texto).toMatch(/noSeSumanDosVeces: yaCargadasEnPalabras\(ingreso, conCobranza\)/);
    // La meta (con la Caja): las cuentas que dejaron de tener recurrencia, por nombre, solo con Cobranza.
    expect(cuerpo("async function metaDelAnio(", "async function rentabilidadDeLasCuentas(")).toMatch(/\.\.\.\(conCobranza\n\s*\? \{ cuentas: seCorto\.slice/);
    // Los nombres de esas cuentas ni se leen sin Cobranza.
    expect(cuerpo("async function metaDelAnio(", "async function rentabilidadDeLasCuentas(")).toMatch(/seCorto\.length && conCobranza\n\s*\? \(await prisma\.cuentaFinanciera\.findMany/);
    // La rentabilidad de las cuentas: además de la Caja de la herramienta, la regla de su pantalla (solo dirección), primero.
    expect(cuerpo("async function rentabilidadDeLasCuentas(", "async function ventasSinTipoDelAnio(")).toMatch(/^[^]*?\{\n\s*if \(!veRentabilidad\(ctx\.persona\.roleEnum\)\) \{\n\s*return \{ ok: false/);
    expect(cuerpo("function yaCargadasEnPalabras(", "async function concentracionDelAnio(")).toMatch(/\.\.\.\(clientePorCliente\n\s*\? \{\n\s*facturas: i\.yaCargadas\.facturas/);
  });

  it("lo vendido trato por trato, con su monto, solo con el permiso de ver Ventas (como el monto de un negocio)", () => {
    // La cuenta: las ventas ni se leen sin el permiso.
    expect(texto).toMatch(/const conVentas = await veLosMontosDeLasVentas\(ctx\.persona\);/);
    expect(texto).toMatch(/conVentas\n\s*\? prisma\.ventaGanada\.findMany\(/);
    expect(texto).toMatch(/\.\.\.\(!conVentas\n\s*\? \{ vendidoEnHubspot: "Lo vendido en HubSpot trato por trato/);
    // Las ventas sin tipo: Cobranza y Ventas, las dos.
    const sinTipo = cuerpo("async function ventasSinTipoDelAnio(", "const sin = ventasSinTipo(");
    expect(sinTipo).toMatch(/if \(!\(await puedeEnFinanzas\(ctx\.persona, "cobranza"\)\)\) return \{ ok: false, texto: negativaDeFinanzas\("cobranza"\) \};/);
    expect(sinTipo).toMatch(
      /if \(!\(await veLosMontosDeLasVentas\(ctx\.persona\)\)\) return \{ ok: false, texto: NEGATIVA_DE_LAS_VENTAS \};/,
    );
    const acceso = readFileSync(join(CARPETA, "finanzas-acceso-server.ts"), "utf8");
    expect(acceso).toMatch(/export async function veLosMontosDeLasVentas\(tm: TeamMember\): Promise<boolean> \{\s*return can\(tm, "ventas", "read"\);/);
  });

  it("revisión: lo devuelto de todos, solo Super Admin (como la página)", () => {
    expect(texto).toMatch(/const quien = ctx\.persona\.roleEnum === "SUPER_ADMIN" \? null : ctx\.persona\.email;/);
  });
});

describe("⛔ toda lectura de Finanzas dice de qué fecha son sus datos (escaneo del texto)", () => {
  it("definirDeFinanzas suma datosAl (y qué significa cada palabra de plata) a cada lectura que sale bien, y a ninguna escritura", () => {
    const texto = readFileSync(join(CARPETA, "finanzas-acceso-server.ts"), "utf8").replace(/\r\n/g, "\n");
    // Una sola rama que agrega, la de las lecturas que salieron bien; después, lo demás sale como vino.
    expect(texto).toMatch(
      /if \(r\.ok && !h\.escribe\) \{\n\s+const palabras = palabrasQueUsa\(r\.datos\);\n\s+return \{\n\s+\.\.\.r,\n\s+datos: \{ \.\.\.r\.datos, datosAl: await frescuraDeFinanzas\(ctx\.ahora\), \.\.\.\(Object\.keys\(palabras\)\.length \? \{ queSignificaCadaPalabra: palabras \} : \{\}\) \},\n\s+\};\n\s+\}\n\s+return r;/,
    );
  });
});

describe("lo comprometido sin kölbi es el mismo reporte sin sus cuentas (`sinLasCuentas`)", () => {
  const leer = (ruta: string) => readFileSync(join(CARPETA, "..", "..", ruta), "utf8").replace(/\r\n/g, "\n");

  it("las cuotas, la recurrencia y las facturas salen de las tres fuentes del reporte, antes de sumar", () => {
    const queries = leer("lib/cobranza/queries.ts");
    expect(queries).toMatch(/if \(opciones\?\.sinLasCuentas\?\.has\(c\.cuentaId\)\) continue;/);
    expect(queries).toMatch(/cargarDocumentosDelAnio\(anio, hoyISO, monedaPresentacion, opciones\?\.sinLasCuentas\)/);
    expect(queries).toMatch(/cargarRecurrenciaProyectada\([^)]*opciones\?\.sinLasCuentas\)/);
    expect(queries).toMatch(/if \(sinLasCuentas\?\.has\(s\.cuentaId\)\) continue;/);
    // Las facturas, antes de armar los meses: quitarlas después dejaba sus montos en lo facturado del mes.
    const documentos = leer("lib/finanzas/documentos-server.ts");
    expect(documentos).toMatch(/const documentos = sinLasCuentas\?\.size \? leidos\.filter\(\(d\) => !d\.cuentaId \|\| !sinLasCuentas\.has\(d\.cuentaId\)\) : leidos;\n\s*return armarDocumentosDelAnio\(\{ anio, moneda, documentos,/);
  });
});
