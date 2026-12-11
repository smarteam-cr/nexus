/**
 * scripts/planilla-desde-diciembre.ts — LA PLANILLA NUEVA, MIDIENDO ANTES (2026-12-11, cambio 7 de Finanzas).
 *
 * ── POR QUÉ EXISTE ──────────────────────────────────────────────────────────
 * En la revisión con Marco y Alex Arrieta se acordó:
 *   · Andrés Pinzón, Liz Navarro y Alejandro Rodríguez dejan de ser costo fijo mensual. Su liquidación y su comisión
 *     son pagos ÚNICOS (un gasto puntual en su mes), no un salario que se proyecta.
 *   · Desde el 15 de diciembre de 2026 cambian salarios: Alejandra Ortega a 1.500 USD; Breiner Salas, Alejandro Salas,
 *     Heiver y Juan Carlos con montos que todavía no están (este script NO los inventa: sin monto, no aplica).
 *   · El punto de equilibrio se recalcula desde esa fecha SIN tocar los meses cerrados.
 * Y Alex respondió el mismo día (2026-12-11): las cargas son solo los 22 USD por persona de Ontop; en Costa Rica es
 * transferencia sin cargas, salvo quienes facturan servicios profesionales (Breiner y Alejandro Salas), a quienes se les
 * suma el 13 %. Los salarios que da son salarios BASE. Y las fechas reales de salida (26 y 27 de noviembre).
 *
 * Usa las MISMAS mutaciones que la pantalla de Costos (`updateCosto`) y que el libro de planilla
 * (`corregirQuincenaPagada`): cada cambio deja su `CostoMovimiento` con la fecha en que ocurre de verdad, y el motor
 * proyecta con eso. Nada de esto toca un mes cerrado: si una fecha cae en un mes con cierre CERRADO, el script se niega.
 *
 * ── UNA SALIDA EN UN MES CERRADO ────────────────────────────────────────────
 * `--salida` recibe el ÚLTIMO DÍA REAL. Si su mes está cerrado, la baja se fecha el primer día del primer mes abierto
 * (hoy, el 1 de diciembre) y el día real queda escrito en las notas del costo y en el motivo del movimiento. Por qué no
 * el día real: el aguinaldo saca de su reserva a quien salió DENTRO de la ventana (F-20, lib/finanzas/aguinaldo.ts) y la
 * ventana de 2026 cierra en noviembre. Con la baja el 26 o el 27 de noviembre, el aguinaldo de 2026 los saca y la
 * «Reserva de aguinaldo» baja en TODOS los meses de 2026, cerrados incluidos: noviembre cambiaría. Con la baja en
 * diciembre, noviembre queda igual, y para el piso y la planilla de 2027 da lo mismo (no son costo fijo desde diciembre).
 *
 * ── USO ────────────────────────────────────────────────────────────────────
 * Cada cambio va como argumento, con el nombre del costo (o de la persona) tal como sale en Costos:
 *   --salida  "Nombre=AAAA-MM-DD"            el último día real (ver arriba); sirve también para corregir una baja ya dada
 *   --baja    "Nombre=AAAA-MM-DD"            el último día que cuenta como costo fijo (un mes cerrado no se acepta)
 *   --carga   "Nombre=+22" | "Nombre=x1.13" | "Nombre=0"
 *                                            lo que se le suma a la base: un fijo por mes (Ontop), un factor (servicios
 *                                            profesionales) o nada (transferencia). Guarda base y factor, y el monto
 *                                            ALL-IN que usa el motor. Vale desde --desde-cargas.
 *   --salario "Nombre=MONTO"                 el salario BASE mensual nuevo, desde --desde; el all-in le suma su carga
 *   --corregir-quincena "Nombre=AAAA-MM/Q=MONTO"   una quincena ya pagada con otro monto (la de salida, por ejemplo)
 *   --pago-unico "Concepto=MONTO MONEDA AAAA-MM-DD"   una liquidación o comisión: gasto puntual de ese día
 *   --desde AAAA-MM-DD                       desde cuándo valen los salarios nuevos (default 2026-12-15)
 *   --desde-cargas AAAA-MM-DD                desde cuándo valen las cargas (default: el primer día del primer mes abierto)
 *   --firma <correo>                         quien corrige las quincenas (obligatorio con --corregir-quincena y --apply)
 * Un valor que no es número o fecha (ej. «MONTO») se muestra como pendiente y frena el --apply.
 *
 * Al final imprime el piso de enero de 2027 antes y después (los costos vigentes, como `loadReporteAnual(2027)`).
 *
 * Simulacro (lee producción, no escribe): el comando sin --apply.
 * Aplicar (con el sí de Elías y los valores completos): el mismo comando con ALLOW_PROD_WRITE=1 y --apply.
 */
import "dotenv/config";
import "./lib/permitir-server-only";
import { imprimirDestino, resolverApply } from "./lib/guard";

const QUIERE_ESCRIBIR = process.argv.includes("--apply");
/* Sin --apply, la base no se puede escribir ni por error (`pg` lee PGOPTIONS al abrir cada conexión). */
if (!QUIERE_ESCRIBIR) {
  process.env.PGOPTIONS = [process.env.PGOPTIONS, "-c default_transaction_read_only=on"].filter(Boolean).join(" ");
}

const APPLY = resolverApply({ tablas: ["CostoRecurrente", "CostoMovimiento", "GastoPuntual", "PagoPlanilla"] });
const QUIEN = "planilla-desde-diciembre (script)";
const FUENTE = "Alex Arrieta, 2026-12-11";

function valores(flag: string): string[] {
  const out: string[] = [];
  process.argv.forEach((a, i) => {
    if (a === flag && process.argv[i + 1]) out.push(process.argv[i + 1]!);
  });
  return out;
}
const unico = (flag: string) => valores(flag)[0] ?? null;
const esFecha = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s);
const sinTildes = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
const partir = (s: string) => {
  const i = s.lastIndexOf("=");
  return i < 0 ? [s.trim(), ""] : [s.slice(0, i).trim(), s.slice(i + 1).trim()];
};
const r2 = (n: number) => Math.round(n * 100) / 100;
const r4 = (n: number) => Math.round(n * 10000) / 10000;
const iso = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : null);

/** La carga de una persona: un fijo por mes (Ontop) o un factor (servicios profesionales). «0» = sin carga. */
type Carga = { tipo: "fijo"; valor: number } | { tipo: "factor"; valor: number };
function leerCarga(txt: string): Carga | null {
  const t = txt.replace(/\s/g, "").replace(",", ".");
  if (t === "0" || t === "x1") return { tipo: "factor", valor: 1 };
  if (/^\+\d+(\.\d+)?$/.test(t)) return { tipo: "fijo", valor: Number(t.slice(1)) };
  if (/^x\d+(\.\d+)?$/i.test(t)) return { tipo: "factor", valor: Number(t.slice(1)) };
  return null;
}
const allIn = (base: number, c: Carga) => r2(c.tipo === "fijo" ? base + c.valor : base * c.valor);
const describirCarga = (c: Carga) => (c.tipo === "fijo" ? `+${c.valor}/mes` : c.valor === 1 ? "sin carga" : `×${c.valor}`);

async function main() {
  const { prisma } = await import("@/lib/db/prisma");
  const { updateCosto, corregirQuincenaPagada } = await import("@/lib/cobranza/mutations");
  imprimirDestino();
  const desde = unico("--desde") ?? "2026-12-15";
  if (!esFecha(desde)) throw new Error("--desde va como AAAA-MM-DD");
  const firma = unico("--firma");

  const costos = await prisma.costoRecurrente.findMany({
    where: { categoria: "SALARIO" },
    select: {
      id: true,
      nombre: true,
      monto: true,
      moneda: true,
      activo: true,
      notas: true,
      finalizadoEl: true,
      montoBase: true,
      factorCargas: true,
      teamMember: { select: { name: true } },
    },
  });
  const cerrados = new Set(
    (await prisma.cierreMes.findMany({ where: { estado: "CERRADO" }, select: { periodo: true } })).map((c) => c.periodo),
  );
  const enMesCerrado = (f: string) => cerrados.has(f.slice(0, 7));
  /** El primer día del primer mes abierto desde `f` (inclusive). */
  const primerDiaAbiertoDesde = (f: string) => {
    let [a, m] = f.slice(0, 7).split("-").map(Number) as [number, number];
    for (let i = 0; i < 36; i++) {
      const p = `${a}-${String(m).padStart(2, "0")}`;
      if (!cerrados.has(p)) return `${p}-01`;
      m++;
      if (m > 12) {
        m = 1;
        a++;
      }
    }
    throw new Error("No hay un mes abierto en los próximos tres años.");
  };
  const desdeCargas = unico("--desde-cargas") ?? primerDiaAbiertoDesde(new Date().toISOString().slice(0, 10));
  if (!esFecha(desdeCargas)) throw new Error("--desde-cargas va como AAAA-MM-DD");

  const coincide = (c: (typeof costos)[number], q: string) =>
    sinTildes(c.teamMember?.name ?? "") === q || sinTildes(c.nombre) === q;
  const contiene = (c: (typeof costos)[number], q: string) =>
    sinTildes(c.nombre).includes(q) || sinTildes(c.teamMember?.name ?? "").includes(q);
  /** Los salarios vigentes que coinciden con el nombre (exacto primero). */
  const buscar = (nombre: string) => {
    const q = sinTildes(nombre);
    const vivos = costos.filter((c) => !c.finalizadoEl);
    const exactos = vivos.filter((c) => coincide(c, q));
    return exactos.length ? exactos : vivos.filter((c) => contiene(c, q));
  };
  /** Todos los salarios, con baja o sin ella (para corregir una salida ya dada). Si hay uno vigente, ese. */
  const buscarConBajas = (nombre: string) => {
    const vivos = buscar(nombre);
    if (vivos.length) return vivos;
    const q = sinTildes(nombre);
    const exactos = costos.filter((c) => coincide(c, q));
    return exactos.length ? exactos : costos.filter((c) => contiene(c, q));
  };

  const pendientes: string[] = [];
  const errores: string[] = [];
  /* Se puede volver a correr: lo que ya quedó hecho en una corrida anterior (cortada a la mitad, o repetida) se salta, no
     se duplica. Cada paso escribe solo; si el tercero falla, los dos primeros ya están y la segunda corrida los salta. */
  const yaHechos: string[] = [];
  type Paso = { titulo: string; hacer: () => Promise<void> };
  const pasos: Paso[] = [];

  /* Lo que el piso verá cuando todo esté aplicado: costoId → monto all-in nuevo, o null si sale del piso. */
  const pisoNuevo = new Map<string, number | null>();
  /* Las personas que salen en esta corrida (para su aguinaldo de 2027, ver el final). */
  const salenAhora: string[] = [];

  /* ── Salidas con su día real ──────────────────────────────────────────────── */
  for (const arg of valores("--salida")) {
    const [nombre, dia] = partir(arg) as [string, string];
    const c = buscarConBajas(nombre);
    if (c.length !== 1) {
      errores.push(`--salida «${nombre}»: ${c.length === 0 ? "no hay un salario con ese nombre" : `ambiguo (${c.map((x) => x.nombre).join(" · ")})`}`);
      continue;
    }
    const costo = c[0]!;
    if (!esFecha(dia)) {
      pendientes.push(`Salida de ${costo.nombre}: falta el último día (${dia || "vacío"}).`);
      continue;
    }
    const baja = enMesCerrado(dia) ? primerDiaAbiertoDesde(dia) : dia;
    const lineaNota = `Último día real: ${dia} (${FUENTE}).${baja !== dia ? ` La baja se fecha el ${baja} porque ${dia.slice(0, 7)} está cerrado.` : ""}`;
    const notasNuevas = costo.notas?.includes(`Último día real: ${dia}`) ? costo.notas : [costo.notas, lineaNota].filter(Boolean).join("\n");
    if (!costo.finalizadoEl) salenAhora.push(costo.teamMember?.name ?? costo.nombre);
    pisoNuevo.set(costo.id, null);
    if (iso(costo.finalizadoEl) === baja && notasNuevas === costo.notas) {
      yaHechos.push(`Salida de ${costo.nombre}: baja el ${baja} con su último día anotado.`);
      continue;
    }
    pasos.push({
      titulo: `SALIDA    ${costo.nombre} · último día ${dia} · baja ${iso(costo.finalizadoEl) ?? "—"} → ${baja}${baja !== dia ? " (mes cerrado)" : ""}`,
      hacer: async () => {
        await updateCosto(
          costo.id,
          {
            finalizadoEl: baja,
            notas: notasNuevas,
            motivoMovimiento: `Sale de la planilla. ${lineaNota} Liquidación y comisión van como pago único.`,
          },
          QUIEN,
        );
      },
    });
  }

  /* ── Bajas (la forma de antes: el día es la baja) ─────────────────────────── */
  for (const arg of valores("--baja")) {
    const [nombre, fecha] = partir(arg) as [string, string];
    const c = buscar(nombre);
    const hecha =
      c.length === 0 && esFecha(fecha)
        ? costos.filter((x) => x.finalizadoEl && iso(x.finalizadoEl) === fecha && contiene(x, sinTildes(nombre)))
        : [];
    if (hecha.length === 1) {
      yaHechos.push(`Baja de ${hecha[0]!.nombre} el ${fecha}.`);
      pisoNuevo.set(hecha[0]!.id, null);
      continue;
    }
    if (c.length !== 1) {
      errores.push(`--baja «${nombre}»: ${c.length === 0 ? "no hay un salario vigente con ese nombre" : `ambiguo (${c.map((x) => x.nombre).join(" · ")})`}`);
      continue;
    }
    const costo = c[0]!;
    if (!esFecha(fecha)) {
      pendientes.push(`Baja de ${costo.nombre}: falta el último día (${fecha || "vacío"}).`);
      continue;
    }
    if (enMesCerrado(fecha)) {
      errores.push(`Baja de ${costo.nombre} el ${fecha}: ese mes está CERRADO. Usa --salida, que la fecha en el primer mes abierto.`);
      continue;
    }
    salenAhora.push(costo.teamMember?.name ?? costo.nombre);
    pisoNuevo.set(costo.id, null);
    pasos.push({
      titulo: `BAJA      ${costo.nombre} · ${costo.moneda} ${costo.monto.toString()}/mes · deja de contar después del ${fecha}`,
      hacer: async () => {
        await updateCosto(costo.id, { finalizadoEl: fecha, motivoMovimiento: "Sale de la planilla fija (revisión de Finanzas del 2026-12-11). Liquidación y comisión van como pago único." }, QUIEN);
      },
    });
  }

  /* ── Cargas y salarios base, por persona ──────────────────────────────────── */
  if (valores("--carga").length && enMesCerrado(desdeCargas)) errores.push(`Las cargas desde el ${desdeCargas}: ese mes está CERRADO.`);
  const cargaDe = new Map<string, Carga>();
  const salarioDe = new Map<string, number>();
  const porId = new Map(costos.map((c) => [c.id, c]));
  for (const arg of valores("--carga")) {
    const [nombre, txt] = partir(arg) as [string, string];
    const c = buscar(nombre);
    if (c.length !== 1) {
      errores.push(`--carga «${nombre}»: ${c.length === 0 ? "no hay un salario vigente con ese nombre" : `ambiguo (${c.map((x) => x.nombre).join(" · ")})`}`);
      continue;
    }
    const carga = leerCarga(txt);
    if (!carga) {
      pendientes.push(`Carga de ${c[0]!.nombre}: «${txt || "vacío"}» no es +FIJO, xFACTOR ni 0.`);
      continue;
    }
    cargaDe.set(c[0]!.id, carga);
  }
  for (const arg of valores("--salario")) {
    const [nombre, montoTxt] = partir(arg) as [string, string];
    const c = buscar(nombre);
    if (c.length !== 1) {
      errores.push(`--salario «${nombre}»: ${c.length === 0 ? "no hay un salario vigente con ese nombre" : `ambiguo (${c.map((x) => x.nombre).join(" · ")})`}`);
      continue;
    }
    const costo = c[0]!;
    const monto = Number(montoTxt.replace(/[.,](?=\d{3}\b)/g, ""));
    if (!montoTxt || !Number.isFinite(monto) || monto <= 0) {
      pendientes.push(`Salario de ${costo.nombre}: falta el monto (hoy ${costo.moneda} ${costo.monto.toString()}/mes).`);
      continue;
    }
    if (enMesCerrado(desde)) {
      errores.push(`Salario de ${costo.nombre} desde el ${desde}: ese mes está CERRADO.`);
      continue;
    }
    salarioDe.set(costo.id, monto);
  }
  for (const id of new Set([...cargaDe.keys(), ...salarioDe.keys()])) {
    const costo = porId.get(id)!;
    const montoHoy = Number(costo.monto);
    const baseHoy = costo.montoBase != null ? Number(costo.montoBase) : montoHoy;
    const factorHoy = costo.factorCargas != null ? Number(costo.factorCargas) : null;
    /* La carga: la que se pide ahora o, si no, la que ya tiene guardada (un factor). Sin ninguna, sin carga. */
    const carga: Carga = cargaDe.get(id) ?? (factorHoy != null ? { tipo: "factor", valor: factorHoy } : { tipo: "factor", valor: 1 });
    let ultimo = montoHoy;
    let fin = montoHoy;
    const c = cargaDe.get(id);
    if (c) {
      const monto = allIn(baseHoy, c);
      const factor = r4(monto / baseHoy);
      if (costo.montoBase != null && Number(costo.montoBase) === baseHoy && factorHoy === factor && montoHoy === monto) {
        yaHechos.push(`Carga de ${costo.nombre}: ya es ${describirCarga(c)} (${costo.moneda} ${monto}/mes).`);
      } else {
        pasos.push({
          titulo: `CARGA     ${costo.nombre} · base ${costo.moneda} ${baseHoy} ${describirCarga(c)} → ${montoHoy} → ${monto}/mes desde el ${desdeCargas}`,
          hacer: async () => {
            await updateCosto(
              id,
              { montoBase: baseHoy, factorCargas: factor, monto, fechaEfectiva: desdeCargas, motivoMovimiento: `Carga: ${describirCarga(c)} (${FUENTE}).` },
              QUIEN,
            );
          },
        });
      }
      ultimo = monto;
      fin = monto;
    }
    const base = salarioDe.get(id);
    if (base != null) {
      const monto = allIn(base, carga);
      const factor = r4(monto / base);
      if (costo.montoBase != null && Number(costo.montoBase) === base && montoHoy === monto) {
        yaHechos.push(`Salario de ${costo.nombre}: ya es base ${costo.moneda} ${base} (${monto}/mes con su carga).`);
      } else {
        pasos.push({
          titulo: `SALARIO   ${costo.nombre} · base ${costo.moneda} ${baseHoy} → ${base} (${describirCarga(carga)}) · ${ultimo} → ${monto}/mes desde el ${desde}`,
          hacer: async () => {
            await updateCosto(
              id,
              { montoBase: base, factorCargas: factor, monto, fechaEfectiva: desde, motivoMovimiento: `Salario base nuevo (${FUENTE}).` },
              QUIEN,
            );
          },
        });
      }
      fin = monto;
    }
    if (!pisoNuevo.has(id)) pisoNuevo.set(id, fin);
  }

  /* ── Quincenas pagadas con otro monto ─────────────────────────────────────── */
  for (const arg of valores("--corregir-quincena")) {
    const [nombreYQ, montoTxt] = partir(arg) as [string, string];
    const m = /^(.*)=(\d{4}-\d{2})\/([12])$/.exec(nombreYQ);
    const monto = Number(montoTxt);
    if (!m || !Number.isFinite(monto) || monto < 0) {
      pendientes.push(`--corregir-quincena «${arg}»: va como «Nombre=AAAA-MM/Q=MONTO».`);
      continue;
    }
    const [, nombre, periodo, q] = m as unknown as [string, string, string, string];
    if (cerrados.has(periodo)) {
      errores.push(`Quincena ${periodo}/${q} de ${nombre}: ese mes está CERRADO.`);
      continue;
    }
    const filas = (await prisma.pagoPlanilla.findMany({ where: { periodo, quincena: Number(q) }, select: { id: true, sujetoNombre: true, monto: true, moneda: true, estado: true, notas: true } })).filter(
      (p) => sinTildes(p.sujetoNombre) === sinTildes(nombre) || sinTildes(p.sujetoNombre).includes(sinTildes(nombre)),
    );
    if (filas.length !== 1) {
      errores.push(`Quincena ${periodo}/${q} de «${nombre}»: ${filas.length === 0 ? "no está en el libro" : "ambigua"}.`);
      continue;
    }
    const fila = filas[0]!;
    if (fila.estado !== "PAGADO") {
      errores.push(`Quincena ${periodo}/${q} de ${fila.sujetoNombre}: no está pagada (se corrige desde el libro).`);
      continue;
    }
    if (Number(fila.monto) === monto) {
      yaHechos.push(`Quincena ${periodo}/${q} de ${fila.sujetoNombre}: ya es ${fila.moneda} ${monto}.`);
      continue;
    }
    const nota = `Pago de salida (no es salario de la quincena), según ${FUENTE}.`;
    pasos.push({
      titulo: `QUINCENA  ${fila.sujetoNombre} · ${periodo}/${q} · ${fila.moneda} ${fila.monto.toString()} → ${monto} (pago de salida)`,
      hacer: async () => {
        if (!firma) throw new Error("--corregir-quincena necesita --firma <correo>.");
        await corregirQuincenaPagada(fila.id, { monto }, firma);
        const despues = await prisma.pagoPlanilla.findUnique({ where: { id: fila.id }, select: { notas: true } });
        if (!despues?.notas?.includes(nota)) {
          await prisma.pagoPlanilla.update({ where: { id: fila.id }, data: { notas: [despues?.notas, nota].filter(Boolean).join("\n") } });
        }
      },
    });
  }

  /* ── Pagos únicos ─────────────────────────────────────────────────────────── */
  for (const arg of valores("--pago-unico")) {
    const [concepto, resto] = partir(arg) as [string, string];
    const [montoTxt = "", moneda = "", fecha = ""] = resto.split(/\s+/);
    const monto = Number(montoTxt);
    if (!Number.isFinite(monto) || monto <= 0 || (moneda !== "USD" && moneda !== "CRC") || !esFecha(fecha)) {
      pendientes.push(`Pago único «${concepto}»: falta el monto, la moneda (USD o CRC) o el día (${resto || "vacío"}).`);
      continue;
    }
    if (enMesCerrado(fecha)) {
      errores.push(`Pago único «${concepto}» el ${fecha}: ese mes está CERRADO.`);
      continue;
    }
    const yaEsta = await prisma.gastoPuntual.findFirst({
      where: { nombre: concepto, fecha: new Date(`${fecha}T00:00:00.000Z`), monto, moneda, tags: { has: "pago-unico" } },
      select: { id: true },
    });
    if (yaEsta) {
      yaHechos.push(`Pago único «${concepto}» el ${fecha}.`);
      continue;
    }
    pasos.push({
      titulo: `PAGO ÚNICO ${concepto} · ${moneda} ${monto} el ${fecha} (gasto puntual, no se proyecta)`,
      hacer: async () => {
        await prisma.gastoPuntual.create({
          data: {
            nombre: concepto,
            monto,
            moneda,
            fecha: new Date(`${fecha}T00:00:00.000Z`),
            tags: ["planilla", "pago-unico"],
            notas: `Liquidación o comisión de salida (${FUENTE}).`,
            registradoPor: QUIEN,
          },
        });
      },
    });
  }

  console.log(`\nMeses cerrados (no se tocan): ${[...cerrados].sort().join(", ") || "ninguno"}`);
  if (yaHechos.length) {
    console.log(`\nYa hecho en una corrida anterior, se salta (${yaHechos.length}):`);
    for (const y of yaHechos) console.log(`   · ${y}`);
  }
  console.log(`\nLo que se haría (${pasos.length}):`);
  for (const p of pasos) console.log(`   ${p.titulo}`);
  if (pendientes.length) {
    console.log(`\nPendiente de un dato (${pendientes.length}):`);
    for (const p of pendientes) console.log(`   · ${p}`);
  }
  if (errores.length) {
    console.log(`\n⛔ No se puede (${errores.length}):`);
    for (const e of errores) console.log(`   · ${e}`);
  }

  await imprimirPisoDeEnero(pisoNuevo, salenAhora);

  if (!APPLY) {
    console.log("\nSimulacro: no se escribió nada.");
    return;
  }
  if (pendientes.length || errores.length) {
    console.error("\n⛔ No se aplica con datos pendientes o errores: completa los valores y vuelve a correrlo.");
    process.exit(1);
  }
  if (valores("--corregir-quincena").length && !firma) {
    console.error("\n⛔ --corregir-quincena necesita --firma <correo> (queda escrito en la fila).");
    process.exit(1);
  }
  for (const p of pasos) {
    await p.hacer();
    console.log(`✓ ${p.titulo}`);
  }
}

/**
 * EL PISO DE ENERO DE 2027, ANTES Y DESPUÉS. La cuenta de la pantalla (`pisoVigente` sobre `costosDelPiso`, los costos
 * vigentes) con los salarios cambiados en memoria, con el tipo de cambio del mes de hoy. ⚠ No sale de
 * `loadReporteAnual(2027)`: 2027 todavía no tiene tipo de cambio y ese reporte deja afuera los salarios en colones.
 * La reserva de aguinaldo es la de 2027 (lo proyectado ÷ 12, convertido con el mismo tipo de cambio), menos el aguinaldo
 * de quien sale en esta corrida (F-20 lo saca de 2027). Los cambios de salario no la mueven: el aguinaldo se proyecta con
 * lo pagado en el libro, no con el catálogo. Arriba, el piso de hoy tal como lo da la pantalla (el reporte de 2026),
 * para comprobar que la cuenta es la misma.
 */
async function imprimirPisoDeEnero(pisoNuevo: Map<string, number | null>, salenAhora: string[]) {
  const { prisma } = await import("@/lib/db/prisma");
  const { loadReporteAnual, loadAguinaldo } = await import("@/lib/cobranza/queries");
  const { cargarTasasDelAnio } = await import("@/lib/finanzas/tipo-cambio-server");
  const { costosDelPiso, pisoVigente, convertir, DIVISOR_AGUINALDO_NEXUS } = await import("@/lib/finanzas/equilibrio");
  const hoy = new Date().toISOString().slice(0, 10);
  const anio = Number(hoy.slice(0, 4));
  const r = await loadReporteAnual(anio, hoy, { monedaPresentacion: "USD" });
  const tasas = (await cargarTasasDelAnio(anio, hoy)).tasas;
  const tasa = tasas.find((t) => t.periodo === hoy.slice(0, 7)) ?? [...tasas].sort((a, b) => b.periodo.localeCompare(a.periodo))[0] ?? null;
  const vigentes = await prisma.costoRecurrente.findMany({
    where: { activo: true, finalizadoEl: null },
    select: { id: true, nombre: true, categoria: true, monto: true, moneda: true, frecuencia: true },
  });
  const armar = (cambiar: boolean) =>
    costosDelPiso(
      vigentes.flatMap((c) => {
        const nuevo = cambiar && pisoNuevo.has(c.id) ? pisoNuevo.get(c.id)! : Number(c.monto);
        return nuevo == null ? [] : [{ nombre: c.nombre, categoria: c.categoria as "SALARIO" | "HERRAMIENTA" | "FIJO_OPERACION", monto: nuevo, moneda: c.moneda as "USD" | "CRC", frecuencia: c.frecuencia }];
      }),
    );
  const aUsd = (monto: number, moneda: string) => convertir(monto, moneda as "USD" | "CRC", "USD", tasa)?.monto ?? 0;
  const ag = await loadAguinaldo(anio + 1, hoy);
  const reserva = r2(Object.entries(ag.totalesProyectado).reduce((n, [moneda, total]) => n + aUsd(total, moneda), 0) / DIVISOR_AGUINALDO_NEXUS);
  const menos = r2(
    ag.personas
      .filter((x) => salenAhora.some((n) => n.localeCompare(x.nombre, "es", { sensitivity: "base" }) === 0))
      .reduce((n, p) => n + aUsd(p.aguinaldoProyectado, p.moneda), 0) / DIVISOR_AGUINALDO_NEXUS,
  );
  if (r.pisoVigente) {
    const hoyReplica = pisoVigente(armar(false), { monedaPresentacion: "USD", tasa, reservaAguinaldoMensual: r.pisoVigente.porRubro.RESERVA_AGUINALDO });
    console.log(`
El piso de hoy en la pantalla: ${r.pisoVigente.base.toFixed(2)} USD${Math.abs(hoyReplica.base - r.pisoVigente.base) > 0.5 ? ` (⚠ la réplica da ${hoyReplica.base}: la cuenta de abajo es aproximada)` : " (la réplica da lo mismo)"}.`);
  }
  const antes = pisoVigente(armar(false), { monedaPresentacion: "USD", tasa, reservaAguinaldoMensual: reserva });
  const despues = pisoVigente(armar(true), { monedaPresentacion: "USD", tasa, reservaAguinaldoMensual: Math.max(0, r2(reserva - menos)) });
  console.log(`El piso de enero de ${anio + 1} (USD, tipo de cambio de ${tasa?.periodo ?? "—"}, reserva de aguinaldo de ${anio + 1}):`);
  const linea = (p: typeof antes) =>
    `${p.base.toFixed(2)}  (planilla ${p.porRubro.PLANILLA.toFixed(2)} · herramientas ${p.porRubro.HERRAMIENTA.toFixed(2)} · fijos ${p.porRubro.FIJO_OPERACION.toFixed(2)} · reserva de aguinaldo ${p.porRubro.RESERVA_AGUINALDO.toFixed(2)})`;
  console.log(`   antes   ${linea(antes)}`);
  console.log(`   después ${linea(despues)}`);
  console.log(`   cambio  ${(despues.base - antes.base).toFixed(2)}${antes.noConvertidos.length ? ` · ⚠ ${antes.noConvertidos.length} costos sin tipo de cambio` : ""}`);
}

main()
  .catch(async (e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    const { prisma } = await import("@/lib/db/prisma");
    await prisma.$disconnect();
  });
