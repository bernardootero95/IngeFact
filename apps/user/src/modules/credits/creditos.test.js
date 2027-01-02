import { describe, expect, it } from "vitest";
import { errorAbono, errorCupo, errorFechaAbono, errorPlazo, motivoSinCredito, sumarDias, textoVencimiento } from "./creditos";

describe("sumarDias", () => {
  it("cruza de mes y de año", () => {
    expect(sumarDias("2026-12-15", 30)).toBe("2027-01-14");
    expect(sumarDias("2027-02-28", 1)).toBe("2027-03-01");
  });
});

describe("validaciones", () => {
  it("el cupo es mayor a 0", () => {
    for (const malo of ["", "0", "-1", "abc", "10.005"]) expect(errorCupo(malo)).not.toBe("");
    expect(errorCupo("500000")).toBe("");
  });

  it("el plazo son días enteros hasta un año", () => {
    for (const malo of ["", "0", "1.5", "366"]) expect(errorPlazo(malo)).not.toBe("");
    expect(errorPlazo("30")).toBe("");
  });

  it("el abono no supera la deuda", () => {
    expect(errorAbono("5000", 5000)).toBe("");
    expect(errorAbono("5001", 5000)).toMatch(/más de lo que debe/);
    expect(errorAbono("24000", 23999.99)).toBe("");
    expect(errorAbono("", 5000)).not.toBe("");
  });

  it("la fecha del abono no es futura", () => {
    expect(errorFechaAbono("2027-01-02", "2027-01-01")).toMatch(/futura/);
    expect(errorFechaAbono("2027-01-01", "2027-01-01")).toBe("");
    expect(errorFechaAbono("")).not.toBe("");
  });
});

it("textoVencimiento", () => {
  expect(textoVencimiento(0)).toBe("");
  expect(textoVencimiento(1)).toBe("Vencida hace 1 día");
  expect(textoVencimiento(8)).toBe("Vencida hace 8 días");
});

it("motivoSinCredito", () => {
  const credito = { nombre: "Ana", activo: true, cupo: 1000, disponible: 400 };
  expect(motivoSinCredito(credito, 400)).toBeNull();
  expect(motivoSinCredito(credito, 401)).toMatch(/supera el crédito de Ana/);
  expect(motivoSinCredito({ ...credito, activo: false }, 1)).toMatch(/no tiene crédito/);
});
