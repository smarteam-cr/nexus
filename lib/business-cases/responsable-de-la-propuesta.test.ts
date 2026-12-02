/**
 * lib/business-cases/responsable-de-la-propuesta.test.ts — el contacto en Smarteam que ve el cliente, con su correo
 * (decisión de Elías del 2 dic: el correo SÍ se muestra en el link, el PDF y lo subido).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { responsableParaElCliente } from "./responsable-de-la-propuesta";

describe("el contacto en Smarteam que ve el cliente", () => {
  it("lleva nombre y correo", () => {
    expect(responsableParaElCliente({ nombre: "Alex Vanegas", correo: "Alex@SmarteamCR.com " })).toEqual({
      nombre: "Alex Vanegas",
      correo: "alex@smarteamcr.com",
    });
  });

  it("solo cruzan nombre y correo, aunque la fila traiga más", () => {
    const r = responsableParaElCliente({ nombre: "Alex", correo: "alex@smarteamcr.com", roleEnum: "CSL", permissionOverrides: {} });
    expect(Object.keys(r ?? {}).sort()).toEqual(["correo", "nombre"]);
  });

  it("sin nombre no hay contacto; un correo inválido no se muestra", () => {
    expect(responsableParaElCliente(null)).toBeNull();
    expect(responsableParaElCliente({ nombre: "  ", correo: "a@b.com" })).toBeNull();
    expect(responsableParaElCliente({ nombre: "Alex", correo: "no es un correo" })).toEqual({ nombre: "Alex", correo: null });
    expect(responsableParaElCliente({ nombre: "Alex", correo: 'x@y.com" onclick="' })).toEqual({ nombre: "Alex", correo: null });
  });

  it("el chokepoint externo y la banda «Sobre Smarteam» lo usan con su correo", () => {
    const raiz = process.cwd();
    const vista = readFileSync(join(raiz, "lib/external/business-case-view.ts"), "utf8");
    expect(vista).toContain("responsable: responsableParaElCliente(snap.responsable)");
    const banda = readFileSync(join(raiz, "components/landing/sections.tsx"), "utf8");
    expect(banda).toContain("href={`mailto:${ctx.propuesta.responsable.correo}`}");
  });
});
