/**
 * La papelera guarda y restaura el servicio columna por columna (lib/cobranza/papelera-server.ts). Si mañana se suma una
 * columna a Cobro, al servicio, al plan o a la cuota y nadie la agrega a la foto, restaurar la devuelve vacía y nada
 * avisa (lo encontró la revisión del 11 dic). Esta prueba lee el esquema y falla si una columna o una tabla que cuelga de
 * esos modelos no está cubierta.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";

const raiz = process.cwd();
const esquema = readFileSync(join(raiz, "prisma/schema.prisma"), "utf8").replace(/\r\n/g, "\n");
const codigo = readFileSync(join(raiz, "lib/cobranza/papelera-server.ts"), "utf8").replace(/\r\n/g, "\n");
const iFoto = codigo.indexOf("const foto: FotoServicio");
const iRestaurar = codigo.indexOf("export async function restaurarDeLaPapelera");
const laFoto = codigo.slice(iFoto, codigo.indexOf("const nombre =", iFoto));
const laRestauracion = codigo.slice(iRestaurar);

const MODELOS = new Set([...esquema.matchAll(/^model (\w+) \{/gm)].map((m) => m[1]!));

function camposDe(modelo: string) {
  const cuerpo = new RegExp(`^model ${modelo} \\{([\\s\\S]*?)^\\}`, "m").exec(esquema)![1]!;
  const columnas: string[] = [];
  const colgantes: string[] = [];
  for (const linea of cuerpo.split("\n")) {
    const [nombre, tipo] = linea.trim().split(/\s+/);
    if (!nombre || !tipo || nombre.startsWith("//") || nombre.startsWith("@@")) continue;
    const base = tipo.replace(/[?[\]]/g, "");
    if (!MODELOS.has(base)) columnas.push(nombre);
    else if (!linea.includes("@relation(fields")) colgantes.push(nombre);
  }
  return { columnas, colgantes };
}

/** Las columnas que la base pone sola al restaurar. */
const LAS_PONE_LA_BASE = new Set(["updatedAt"]);
/** Las columnas que la restauración pone por su cuenta (no salen de la foto). */
const LAS_PONE_LA_RESTAURACION: Record<string, string[]> = {
  ServicioContratado: ["cuentaId"],
  PlanDePago: ["servicioId"],
  CuotaPlan: ["planId"],
  Cobro: ["servicioId", "cuentaId"],
};

/**
 * Lo que cuelga de estos modelos: o viaja en la foto, o su existencia impide mandar el servicio a la papelera
 * (`porQueNoVaALaPapelera`): borrarlo por cascada perdería una factura, una comisión o un pago comprometido.
 */
const COLGANTES: Record<string, string> = {
  "ServicioContratado.planes": "viaja en la foto",
  "ServicioContratado.cobros": "viaja en la foto",
  "PlanDePago.cuotas": "viaja en la foto",
  "PlanDePago.cobros": "viaja en la foto (los cobros del servicio)",
  "ServicioContratado.atribucion": "frena la papelera (comisión)",
  "ServicioContratado.reglasComision": "frena la papelera (comisión)",
  "Cobro.cobroFacturaOdoos": "frena la papelera (ligado al ERP)",
  "Cobro.ordenesDelSistema": "frena la papelera (ligado al ERP)",
  "Cobro.pagosQueEsperan": "frena la papelera (pago comprometido)",
};

test.each(["ServicioContratado", "PlanDePago", "CuotaPlan", "Cobro"])("%s: cada columna viaja en la foto y vuelve al restaurar", (modelo) => {
  const { columnas } = camposDe(modelo);
  const propias = LAS_PONE_LA_RESTAURACION[modelo] ?? [];
  const faltanEnLaFoto = columnas.filter((c) => !LAS_PONE_LA_BASE.has(c) && !(modelo !== "ServicioContratado" && propias.includes(c)) && !new RegExp(`\\b${c}:`).test(laFoto));
  const faltanAlRestaurar = columnas.filter((c) => !LAS_PONE_LA_BASE.has(c) && !new RegExp(`\\b${c}[:,]`).test(laRestauracion));
  expect(faltanEnLaFoto, `Súmalas a la foto en lib/cobranza/papelera-server.ts (mandarALaPapelera) y a FotoServicio`).toEqual([]);
  expect(faltanAlRestaurar, `Súmalas a restaurarDeLaPapelera`).toEqual([]);
});

test("todo lo que cuelga del servicio y sus cobros viaja en la foto o frena la papelera", () => {
  const sinRegla = ["ServicioContratado", "PlanDePago", "CuotaPlan", "Cobro"].flatMap((m) =>
    camposDe(m)
      .colgantes.map((c) => `${m}.${c}`)
      .filter((k) => !(k in COLGANTES)),
  );
  expect(sinRegla, "Decide si viaja en la foto o si frena la papelera (porQueNoVaALaPapelera), y anótalo en COLGANTES").toEqual([]);
});
