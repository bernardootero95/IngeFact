import { describe, expect, it } from "vitest";
import {
  calcularLinea,
  comparar,
  dia,
  errorFecha,
  erroresAsignacion,
  erroresLinea,
  hayErrores,
  ivaEsCosto,
  resumenDePrecios,
  tarifaDe,
  textoComparacion,
  textoUnidades,
  totalizar,
} from "./compras";

const linea = { producto_id: "a", cantidad: "12", porEmpaque: "24", costo: "24000", tarifa: "19" };
const sinEspacios = (texto) => texto.replace(/\s/g, "");

describe("cuentas de una compra", () => {
  it("lleva las cajas a unidades y el costo a cada una", () => {
    expect(calcularLinea(linea, { conIva: false, ivaEnCosto: false })).toEqual({
      subtotal: 288000, iva: 54720, unidades: 288, precioUnitario: 1000, costoUnitario: 1000,
    });
    expect(calcularLinea(linea, { conIva: false, ivaEnCosto: true }).costoUnitario).toBe(1190);
  });
  it("saca el IVA cuando el costo ya lo trae", () => {
    const r = calcularLinea({ ...linea, cantidad: "1", porEmpaque: "1", costo: "1190" }, { conIva: true, ivaEnCosto: false });
    expect([r.subtotal, r.iva, r.costoUnitario]).toEqual([1000, 190, 1000]);
  });
  it("no se rompe con campos a medio escribir", () => {
    const r = calcularLinea({ cantidad: "", porEmpaque: "", costo: "abc", tarifa: "19" }, {});
    expect([r.subtotal, r.iva, r.costoUnitario]).toEqual([0, 0, 0]);
  });
  it("totaliza", () => {
    expect(totalizar([linea, { ...linea, tarifa: "0" }], {})).toEqual({ subtotal: 576000, iva: 54720, total: 630720 });
  });
  it("el IVA es costo solo para no responsables", () => {
    expect(ivaEsCosto({ regimen_fiscal: "49" })).toBe(true);
    expect(ivaEsCosto({ regimen_fiscal: "48" })).toBe(false);
    expect(ivaEsCosto(null)).toBe(false);
  });
  it("propone la tarifa del producto solo si es IVA", () => {
    expect(tarifaDe({ tributo: "01", tarifa_impuesto: "19.00" })).toBe("19");
    expect(tarifaDe({ tributo: "04", tarifa_impuesto: 8 })).toBe("0");
  });
});

describe("validaciones", () => {
  it("pide producto, cantidades y costo; el costo puede ser 0", () => {
    expect(hayErrores(erroresLinea(linea))).toBe(false);
    expect(erroresLinea({ ...linea, costo: "0" }).costo).toBe("");
    expect(Object.values(erroresLinea({ cantidad: "0", porEmpaque: "", costo: "" })).every(Boolean)).toBe(true);
  });
  it("la fecha no puede ser futura", () => {
    expect(errorFecha("")).toMatch(/Escribe/);
    expect(errorFecha("2999-01-01")).toMatch(/futura/);
    expect(errorFecha("2026-01-01")).toBe("");
  });
  it("un flete no necesita producto", () => {
    expect(hayErrores(erroresAsignacion({ producto_id: "", porEmpaque: "", sinInventario: true }))).toBe(false);
    expect(hayErrores(erroresAsignacion({ producto_id: "", porEmpaque: "1" }))).toBe(true);
  });
});

describe("comparación de precios", () => {
  const anterior = { origen: "compra", precio: 1000, proveedor: "Andina", fecha: "2026-12-01" };
  it("dice si subió, bajó o sigue igual", () => {
    const con = (precioUnitario) => textoComparacion(comparar(anterior, { precioUnitario, costoUnitario: 0 }));
    expect(con(1100)).toMatchObject({ sentido: "subio" });
    expect(sinEspacios(con(1100).cambio)).toBe("Subió10%");
    expect(sinEspacios(con(1100).antes)).toBe("antes$1.000sinIVAconAndina,1/12/2026");
    expect(sinEspacios(con(987.5).cambio)).toBe("Bajó1,3%");
    expect(con(1000).cambio).toBe("Mismo precio");
  });
  it("contra el inventario compara el costo, no el precio sin IVA", () => {
    const c = comparar({ origen: "inventario", precio: 1190 }, { precioUnitario: 1000, costoUnitario: 1190 });
    expect(c.variacion).toBe(0);
  });
  it("sin anterior, sin costo todavía o si antes fue gratis", () => {
    expect(comparar(undefined, { precioUnitario: 10 })).toBeNull();
    expect(comparar(anterior, { precioUnitario: 0 })).toBeNull();
    expect(textoComparacion(comparar({ ...anterior, precio: 0 }, { precioUnitario: 5 })).sentido).toBe("igual");
  });
  it("cuenta cuántos cambiaron", () => {
    expect(resumenDePrecios([{ variacion: 3 }, { variacion: -1 }, { variacion: 0 }, null, { variacion: null }])).toEqual({
      subieron: 1, bajaron: 1,
    });
  });
});

describe("textos", () => {
  it("un día no se corre por la zona horaria", () => {
    expect(sinEspacios(dia("2026-12-01"))).toBe("1/12/2026");
  });
  it("explica las unidades solo si viene por empaque", () => {
    expect(textoUnidades(12, 24)).toBe("12 × 24 = 288");
    expect(textoUnidades("3", "1")).toBe("3");
  });
});
