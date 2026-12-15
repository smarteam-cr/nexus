import { describe, expect, it } from "vitest";
import { problemasDeLicencia, type LicenciaDeContrato } from "./licencias";
import { conDesdeDelContrato, costoDeLaPropuesta, costoNuevo, datosDelFormulario, FORMULARIO_VACIO, formularioDeContrato } from "./licencias-formulario";
import { licenciaSinCuentaSchema } from "./licencias-esquema";

/** El contrato de kölbi en dólares, como está en la base el 2026-10-19 (sin costo cargado). */
const KOLBI: LicenciaDeContrato = {
  id: "licencia-kolbi-usd",
  cuentaId: "cuenta-kolbi",
  cuentaNombre: "kölbi",
  moneda: "USD",
  montoContrato: 161700,
  montoServicio: 26700,
  proveedor: "HubSpot",
  costos: [],
  desde: null,
  hasta: null,
  fuente: "kölbi, Anexo 1.0, p. 17",
  notas: "Licencias HubSpot + Infobip US$135.000.",
};

describe("el formulario de un contrato con licencias", () => {
  it("abrir y guardar sin tocar nada deja el contrato igual y sin costo", () => {
    const d = datosDelFormulario(formularioDeContrato(KOLBI));
    expect(problemasDeLicencia(d)).toEqual([]);
    expect(d).toMatchObject({ montoContrato: 161700, montoServicio: 26700, costos: [] });
  });

  it("prueba 33: escribir solo «70.000» en «Lo que se le paga» se puede guardar, en la moneda del contrato, cada mes y con el crédito de HubSpot", () => {
    const f0 = formularioDeContrato(KOLBI);
    const f = { ...f0, costos: [{ ...f0.costos[0]!, monto: "70.000" }] };
    const d = datosDelFormulario(f);
    expect(problemasDeLicencia(d)).toEqual([]);
    // Alex, 14 dic: HubSpot da dos meses después de cada factura. Nexus lo propone en el campo; la persona lo cambia.
    expect(d.costos).toEqual([{ proveedor: "HubSpot", monto: 70000, moneda: "USD", cadaMeses: 1, mesesDeCredito: 2, desdeMes: null, hastaMes: null }]);
  });

  it("la moneda y la frecuencia elegidas se respetan; sin crédito escrito, no se sabe (null)", () => {
    const d = datosDelFormulario({
      ...formularioDeContrato(KOLBI),
      costos: [{ proveedor: "WhatsApp", monto: "1.500.000", moneda: "CRC", cadaMeses: "12", mesesDeCredito: "", desdeMes: "", hastaMes: "" }],
    });
    expect(d.costos).toEqual([{ proveedor: "WhatsApp", monto: 1500000, moneda: "CRC", cadaMeses: 12, mesesDeCredito: null, desdeMes: null, hastaMes: null }]);
  });

  it("un costo guardado vuelve tal cual: la moneda igual a la del contrato se ve como «la del contrato»", () => {
    // Lo de kölbi según Alex (14 dic): US$70.524 a HubSpot por trimestre, con dos meses de crédito.
    const conCosto = {
      ...KOLBI,
      costos: [
        { proveedor: "HubSpot", monto: 70_524, moneda: "USD", cadaMeses: 3, mesesDeCredito: 2, desdeMes: "2026-10", hastaMes: null },
        { proveedor: "WhatsApp", monto: 400_000, moneda: "CRC", cadaMeses: 1, mesesDeCredito: null, desdeMes: null, hastaMes: "2027-06" },
      ],
    };
    const f = formularioDeContrato(conCosto);
    expect(f.costos).toEqual([
      { proveedor: "HubSpot", monto: "70524", moneda: "", cadaMeses: "3", mesesDeCredito: "2", desdeMes: "2026-10", hastaMes: "" },
      { proveedor: "WhatsApp", monto: "400000", moneda: "CRC", cadaMeses: "1", mesesDeCredito: "", desdeMes: "", hastaMes: "2027-06" },
    ]);
    expect(datosDelFormulario(f).costos).toEqual(conCosto.costos);
  });

  it("los meses de crédito van de 0 a 12, enteros", () => {
    const f0 = formularioDeContrato(KOLBI);
    const con = (mesesDeCredito: string) => problemasDeLicencia(datosDelFormulario({ ...f0, costos: [{ ...f0.costos[0]!, monto: "70524", mesesDeCredito }] }));
    expect(con("0")).toEqual([]);
    expect(con("13")).toEqual(["Los meses de crédito de HubSpot: de 0 a 12."]);
    expect(con("1,5")).toEqual(["Los meses de crédito de HubSpot: de 0 a 12."]);
  });

  it("un monto que no es un número no se guarda como cero", () => {
    const f0 = formularioDeContrato(KOLBI);
    const d = datosDelFormulario({ ...f0, costos: [{ ...f0.costos[0]!, monto: "mucho" }] });
    expect(problemasDeLicencia(d)).toContain("Lo que se le paga a HubSpot no es un número.");
  });

  it("un contrato nuevo sin costo no manda moneda ni frecuencia", () => {
    const d = datosDelFormulario({ ...FORMULARIO_VACIO, cuentaId: "c", montoContrato: "1000", montoServicio: "300", fuente: "anexo" });
    expect(problemasDeLicencia(d)).toEqual([]);
    expect(d.costos).toEqual([]);
  });

  it("la propuesta de Nexus sin frecuencia deja «cada cuánto» sin elegir: no se puede guardar hasta elegirlo", () => {
    const f0 = formularioDeContrato(KOLBI);
    const fila = costoDeLaPropuesta({ proveedor: "HubSpot", monto: 70_524, moneda: "USD", cadaMeses: null, porque: "" }, f0);
    expect(fila).toEqual({ proveedor: "HubSpot", monto: "70524", moneda: "", cadaMeses: "", mesesDeCredito: "2", desdeMes: "", hastaMes: "" });
    expect(problemasDeLicencia(datosDelFormulario({ ...f0, costos: [fila] }))).toEqual(["Elige cada cuántos meses se le paga a HubSpot."]);
    // En un contrato en colones, el pago en dólares queda en dólares.
    expect(costoDeLaPropuesta({ proveedor: "HubSpot", monto: 70_524, moneda: "USD", cadaMeses: 3, porque: "" }, { moneda: "CRC", desde: "" })).toMatchObject({ moneda: "USD", cadaMeses: "3" });
    // Con «Rige desde», la propuesta trae su primer mes como «desde».
    expect(costoDeLaPropuesta({ proveedor: "HubSpot", monto: 70_524, moneda: "USD", cadaMeses: 3, porque: "" }, { moneda: "USD", desde: "2027-01-01" })).toMatchObject({ desdeMes: "2027-01" });
  });

  it("desde y hasta qué mes vale: Nexus propone el primer mes del contrato y lo mueve con su «Rige desde» (14 dic)", () => {
    // Un costo nuevo en un contrato que rige desde enero de 2027 propone enero; sin «Rige desde», vacío (kölbi hoy).
    expect(costoNuevo("HubSpot", "2027-01-01")).toMatchObject({ desdeMes: "2027-01", hastaMes: "" });
    expect(costoNuevo("HubSpot", "")).toMatchObject({ desdeMes: "" });
    // Cambiar el «Rige desde» mueve el mes propuesto; el que la persona cambió se queda.
    const f = { ...FORMULARIO_VACIO, desde: "2027-01-01", costos: [costoNuevo("HubSpot", "2027-01-01"), { ...costoNuevo("WhatsApp", "2027-01-01"), desdeMes: "2027-03" }] };
    const g = conDesdeDelContrato(f, "2027-02-15");
    expect(g.desde).toBe("2027-02-15");
    expect(g.costos.map((c) => c.desdeMes)).toEqual(["2027-02", "2027-03"]);
    // Un costo guardado sin mes, en un contrato con «Rige desde», muestra ese mes (vale lo mismo: el contrato no rige antes).
    const guardado = formularioDeContrato({ ...KOLBI, desde: "2026-03-01", costos: [{ proveedor: "HubSpot", monto: 70_524, moneda: "USD", cadaMeses: 3 }] });
    expect(guardado.costos[0]).toMatchObject({ desdeMes: "2026-03", hastaMes: "" });
    // kölbi sin «Rige desde»: el costo sin mes sigue sin mes (vale en todos los meses, como antes).
    expect(formularioDeContrato({ ...KOLBI, costos: [{ proveedor: "HubSpot", monto: 70_524, moneda: "USD", cadaMeses: 3 }] }).costos[0]).toMatchObject({ desdeMes: "" });
    // Lo que se guarda: los meses elegidos; vacío = null.
    const d = datosDelFormulario({ ...formularioDeContrato(KOLBI), costos: [{ ...costoNuevo(), monto: "70.524", cadaMeses: "3", desdeMes: "2026-10", hastaMes: "" }] });
    expect(d.costos[0]).toMatchObject({ desdeMes: "2026-10", hastaMes: null });
    expect(problemasDeLicencia(d)).toEqual([]);
  });

  it("la frontera rechaza un mes mal escrito", () => {
    const comun = { moneda: "USD", montoContrato: 161_700, montoServicio: 26_700, proveedor: "HubSpot", desde: null, hasta: null, fuente: "Contrato", notas: null };
    const costo = { proveedor: "HubSpot", monto: 70_524, moneda: "USD", cadaMeses: 3 };
    expect(licenciaSinCuentaSchema.safeParse({ ...comun, costos: [{ ...costo, desdeMes: "2026-10" }] }).success).toBe(true);
    expect(licenciaSinCuentaSchema.safeParse({ ...comun, costos: [{ ...costo, desdeMes: "2026-10-01" }] }).success).toBe(false);
    expect(licenciaSinCuentaSchema.safeParse({ ...comun, costos: [{ ...costo, hastaMes: "octubre" }] }).success).toBe(false);
  });

  it("un guardado con la forma de antes (sin la lista de costos) se marca: al editar no reemplaza los costos de la tabla", () => {
    const comun = { moneda: "USD", montoContrato: 161_700, montoServicio: 26_700, proveedor: "HubSpot", desde: null, hasta: null, fuente: "Contrato", notas: null };
    const vieja = licenciaSinCuentaSchema.parse({ ...comun, costoMonto: 9_000, costoMoneda: "USD", costoCadaMeses: 3 });
    expect(vieja).toMatchObject({ sinListaDeCostos: true, costos: [{ proveedor: "HubSpot", monto: 9_000, moneda: "USD", cadaMeses: 3 }] });
    const nueva = licenciaSinCuentaSchema.parse({ ...comun, costos: [{ proveedor: "HubSpot", monto: 70_524, moneda: "USD", cadaMeses: 3, mesesDeCredito: 2 }] });
    expect(nueva.sinListaDeCostos).toBe(false);
  });
});
