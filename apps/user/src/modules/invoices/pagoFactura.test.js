import { describe, expect, it } from "vitest";
import { estadoDian, filtrarPorEstados } from "./pagoFactura";

const FACTURAS = [
  { id: 1, estado: "borrador", pago: null },
  { id: 2, estado: "aceptada", pago: { estado: "vencida" } },
  { id: 3, estado: "anulada", pago: { estado: "anulada" } },
  { id: 4, estado: "aceptada", pago: { estado: "pagada" } },
];
const ids = (filtros) => filtrarPorEstados(FACTURAS, filtros).map((f) => f.id);

it("la anulada sigue aceptada ante la DIAN", () => {
  expect(estadoDian("anulada")).toBe("aceptada");
  expect(estadoDian("rechazada")).toBe("rechazada");
});

describe("filtrarPorEstados", () => {
  it("cruza el estado de la DIAN con el de pago", () => {
    expect(ids({})).toEqual([1, 2, 3, 4]);
    expect(ids({ dian: "aceptada" })).toEqual([2, 3, 4]);
    expect(ids({ dian: "aceptada", pago: "vencida" })).toEqual([2]);
    expect(ids({ pago: "anulada" })).toEqual([3]);
    expect(ids({ dian: "borrador", pago: "pagada" })).toEqual([]);
  });
});
