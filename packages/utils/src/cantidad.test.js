import { describe, expect, it } from "vitest";
import { errorCantidad, formatearCantidad } from "./cantidad.js";

describe("errorCantidad", () => {
  it("acepta enteros y hasta 3 decimales", () => {
    for (const valida of ["1", "0.125", 2.5, "1000", "0.001"]) expect(errorCantidad(valida)).toBe("");
  });

  it("rechaza vacío, cero, negativos, texto y más de 3 decimales", () => {
    for (const invalida of ["", "0", "-1", "abc", 0]) expect(errorCantidad(invalida)).toContain("mayor a 0");
    expect(errorCantidad("0.1255")).toContain("3 decimales");
  });
});

describe("formatearCantidad", () => {
  it("sin ceros de relleno y con coma decimal", () => {
    expect(formatearCantidad("2.000")).toBe("2");
    expect(formatearCantidad(0.125)).toBe("0,125");
    expect(formatearCantidad(1500)).toBe("1.500");
    expect(formatearCantidad(1 - 0.9)).toBe("0,1");
  });
});
