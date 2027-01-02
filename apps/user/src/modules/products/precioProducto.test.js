import { describe, expect, it } from "vitest";
import { precioAlCambiarIva, resumenPrecio } from "./precioProducto";

describe("resumenPrecio", () => {
  it("con el precio final, discrimina el IVA", () => {
    expect(resumenPrecio({ precio: "2500", incluyeIva: true, tarifa: 19 })).toEqual({ base: 2100.84, impuesto: 399.16, total: 2500 });
  });

  it("con el precio sin IVA, lo suma", () => {
    expect(resumenPrecio({ precio: "1000", incluyeIva: false, tarifa: 19 })).toEqual({ base: 1000, impuesto: 190, total: 1190 });
  });

  it("sin impuesto es el mismo de las dos formas", () => {
    for (const incluyeIva of [true, false]) {
      expect(resumenPrecio({ precio: "900", incluyeIva })).toEqual({ base: 900, impuesto: 0, total: 900 });
    }
  });
});

describe("precioAlCambiarIva", () => {
  it("no cambia lo que paga el cliente", () => {
    const resumen = resumenPrecio({ precio: "1000", incluyeIva: false, tarifa: 19 });
    expect(precioAlCambiarIva(resumen, true)).toBe("1190");
    expect(precioAlCambiarIva(resumen, false)).toBe("1000");
    expect(precioAlCambiarIva(resumenPrecio({ precio: "", incluyeIva: true }), false)).toBe("");
  });
});
