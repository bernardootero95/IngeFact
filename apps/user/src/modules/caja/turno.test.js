import { describe, expect, it } from "vitest";
import { rutaInicio } from "../../utils/rutaInicio";
import { errorEfectivo, errorMotivo, errorMovimiento } from "./turno";
import { esperaDian, estadoDe, textoDiferencia } from "./ventas";

const pesos = (v) => `$${v}`;

describe("turno", () => {
  it("el conteo puede ser 0 pero no quedar vacío", () => {
    expect(errorEfectivo("0")).toBe("");
    expect(errorEfectivo("")).toMatch(/Escribe/);
    expect(errorEfectivo("-1")).toMatch(/Escribe/);
    expect(errorEfectivo("1.234")).toMatch(/2 decimales/);
  });

  it("no deja sacar más efectivo del que hay", () => {
    expect(errorMovimiento("salida", "5001", 5000)).toMatch(/En la caja hay/);
    expect(errorMovimiento("entrada", "5001", 5000)).toBe("");
    expect(errorMovimiento("salida", "0", 5000)).toMatch(/mayor a 0/);
    expect(errorMotivo("  ")).toMatch(/motivo/);
  });

  it("dice si sobra o falta", () => {
    expect([0, 500, -500].map((d) => textoDiferencia(d, pesos))).toEqual(["La caja cuadra.", "Sobran $500.", "Faltan $500."]);
  });
});

it("la remisión no tiene estado en la DIAN", () => {
  expect(estadoDe({ estado_dian: null }).label).toBe("No va a la DIAN");
  expect([esperaDian({ estado_dian: "enviada" }), esperaDian({ estado_dian: "rechazada" }), esperaDian(null)]).toEqual([true, false, false]);
});

it("pos.ingefact.com abre en la caja", () => {
  expect(rutaInicio("pos.ingefact.com")).toBe("/caja");
  expect(rutaInicio("app.ingefact.com")).toBe("/dashboard");
});
