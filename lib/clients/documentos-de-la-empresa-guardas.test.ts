/**
 * lib/clients/documentos-de-la-empresa-guardas.test.ts — las dos puertas de un documento de la EMPRESA que no pasan por la
 * ficha (2026-12-04): el PDF (`lib/print/load-doc.ts`) y el enlace del cliente (`lib/external/documento-de-la-empresa-view.ts`).
 * Escaneo del texto, como los de lib/auth/*guards*.test.ts: cada revisión tiene que seguir escrita, porque si una se borra
 * nada más se pone en rojo de inmediato (la base de pruebas no corre en el CI). Lo que hacen de verdad, contra una base,
 * lo prueban lib/print/load-doc.int.test.ts y lib/clients/documentos-de-la-empresa-compartir.int.test.ts.
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const leer = (rel: string) => fs.readFileSync(path.join(process.cwd(), rel), "utf8").replace(/\r\n/g, "\n");

/** El cuerpo de una función (o de un bloque) desde su firma hasta la primera línea que cierra en la columna dada. */
function cuerpo(src: string, firma: string, cierre = "\n}\n"): string {
  const i = src.indexOf(firma);
  expect(i, `no está «${firma}»`).toBeGreaterThanOrEqual(0);
  return src.slice(i, src.indexOf(cierre, i) + cierre.length);
}

describe("el PDF de un documento de la empresa", () => {
  const src = leer("lib/print/load-doc.ts");

  it("busca el documento SOLO entre los de una empresa y de la pieza del tipo pedido", () => {
    const f = cuerpo(src, "async function documentoDeLaEmpresaParaImprimir(");
    expect(f).toContain("slug: tipo.slugDeLaEmpresa");
    expect(f).toContain("projectId: null");
    expect(f).toContain("businessCaseId: null");
    expect(f).toContain("clientId: { not: null }");
    expect(f).toMatch(/if \(!tipo\.slugDeLaEmpresa \|\|/);
  });

  it("el permiso pide el acceso a la empresa DEL DOCUMENTO, después de encontrarlo", () => {
    const rama = cuerpo(src, 'if (tipo.scope === "company-document") {', "\n  }\n");
    const busca = rama.indexOf("documentoDeLaEmpresaParaImprimir(tipo, docId)");
    const guard = rama.indexOf("guardAccessToClient(doc.clientId)");
    expect(busca).toBeGreaterThanOrEqual(0);
    expect(guard).toBeGreaterThan(busca);
    expect(rama).toContain("if (!doc) return { ok: false, status: 404 }");
    expect(rama).toMatch(/if \(guard instanceof NextResponse\) return \{ ok: false/);
  });

  it("el cargador usa el mismo buscador, así lo que imprime es lo que el permiso revisó", () => {
    expect(cuerpo(src, "async function cargarDocumentoDeLaEmpresa(")).toContain("documentoDeLaEmpresaParaImprimir(tipo, canvasId)");
  });
});

describe("el enlace de un documento de la empresa", () => {
  const f = cuerpo(leer("lib/external/documento-de-la-empresa-view.ts"), "export async function documentoDeLaEmpresaParaElToken(");

  it("abre solo una pieza de la empresa, de la MISMA empresa del enlace, sin proyecto ni propuesta, y con foto", () => {
    expect(f).toContain("if (!esPiezaDeLaEmpresa(c.slug)) return null;");
    expect(f).toContain("c.clientId !== acceso.clientId");
    expect(f).toContain("c.projectId !== null");
    expect(f).toContain("c.businessCaseId !== null");
    expect(f).toContain("if (!acceso || acceso.revokedAt) return null;");
    expect(f).toMatch(/if \(!foto \|\| !Array\.isArray\(foto\.sections\)\) return null;/);
  });
});
