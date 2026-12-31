import { describe, expect, it } from "vitest";
import { calcularResultado } from "../pricing/pricingCalculator";
import { MARGEN_MINIMO_PCT, margenDocumentos, margenPuntoVenta, precioMinimoPuntoVenta } from "./margen";

describe("margen de Punto de venta", () => {
  it("los planes aprobados cumplen el mínimo", () => {
    expect(margenPuntoVenta(420000, 600 * 12)).toBeCloseTo(46, 0);
    expect(margenPuntoVenta(1000000, 2000 * 12)).toBeCloseTo(36.4, 1);
    expect(margenPuntoVenta(3000000, 7000 * 12)).toBeCloseTo(30.8, 1);
  });

  it("las bolsas de 500 y 1.000 cumplen; la de 5.000 por $150.000 no", () => {
    expect(margenPuntoVenta(20000, 500)).toBeCloseTo(35, 5);
    expect(margenPuntoVenta(35000, 1000)).toBeCloseTo(30, 5);
    expect(margenPuntoVenta(150000, 5000)).toBeLessThan(MARGEN_MINIMO_PCT);
  });

  it("el precio mínimo deja justo el margen mínimo", () => {
    expect(precioMinimoPuntoVenta(1000)).toBe(35000);
    expect(margenPuntoVenta(precioMinimoPuntoVenta(24000), 24000)).toBeGreaterThanOrEqual(MARGEN_MINIMO_PCT);
  });

  it("sin precio o sin documentos no hay margen", () => {
    expect(margenPuntoVenta(0, 100)).toBeNull();
    expect(margenDocumentos(100, 0)).toBeNull();
  });
});

it("el margen de Documentos es el de la calculadora", () => {
  const { precio, margenNetoPct } = calcularResultado(1200);
  expect(margenDocumentos(precio, 1200)).toBeCloseTo(margenNetoPct, 5);
});
