import { describe, expect, it } from "vitest";
import {
  estadoConciliacion,
  filtrarDocumentos,
  mesActualColombia,
  mesCorto,
  mesLargo,
  payloadFacturaAlegra,
  validarFacturaAlegra,
  variacion,
} from "./conciliacion.js";

describe("conciliacion", () => {
  it("formatea los meses", () => {
    expect(mesCorto("2026-11")).toBe("nov 26");
    expect(mesLargo("2026-01")).toBe("Enero 2026");
  });

  it("usa el mes de Colombia aunque en UTC ya sea el siguiente", () => {
    // 1 de diciembre 02:00 UTC = 30 de noviembre 21:00 en Bogota.
    expect(mesActualColombia(new Date("2026-12-01T02:00:00Z"))).toBe("2026-11");
  });

  it("clasifica el estado de la conciliacion", () => {
    expect(estadoConciliacion({ diferencia_documentos: null })).toBe("pendiente");
    expect(estadoConciliacion({ diferencia_documentos: 0 })).toBe("cuadra");
    expect(estadoConciliacion({ diferencia_documentos: 3 })).toBe("alegra_mas");
    expect(estadoConciliacion({ diferencia_documentos: -1 })).toBe("alegra_menos");
  });

  it("calcula la variacion solo si hay base", () => {
    expect(variacion(150, 100)).toBe(50);
    expect(variacion(50, 0)).toBeNull();
    expect(variacion(-50, -100)).toBe(50);
  });

  it("valida y arma el payload de la factura de Alegra", () => {
    expect(validarFacturaAlegra({ documentos: "12.5", valor: "-1", notas: "" })).toEqual({
      documentos: expect.any(String),
      valor: expect.any(String),
    });
    expect(validarFacturaAlegra({ documentos: "", valor: "", servidor: "", notas: "" })).toEqual({});
    expect(validarFacturaAlegra({ servidor: "abc" })).toEqual({ servidor: expect.any(String) });
    expect(payloadFacturaAlegra({ documentos: " 10 ", valor: "", servidor: "35000", notas: "  " })).toEqual({
      documentos_facturados: 10,
      valor_facturado: null,
      costo_servidor: 35000,
      notas: null,
    });
  });

  it("filtra documentos por tipo y texto sin tildes", () => {
    const docs = [
      { tipo: "factura", numero: "SETP1", razon_social: "Panadería Ñuñoa", nit: "900", codigo_unico: "abc" },
      { tipo: "evento", numero: "030 · F1", razon_social: "Beta", nit: "800", codigo_unico: "def" },
    ];
    expect(filtrarDocumentos(docs, { texto: "panaderia" })).toHaveLength(1);
    expect(filtrarDocumentos(docs, { tipo: "evento" })[0].razon_social).toBe("Beta");
    expect(filtrarDocumentos(docs, { texto: "DEF" })).toHaveLength(1);
  });
});
