import { describe, expect, it } from "vitest";
import {
  actualizarConCatalogo,
  agregarProducto,
  armarVenta,
  cambiarLinea,
  carritoVacio,
  cuentaCarrito,
  errorCarrito,
  errorVencimiento,
  erroresLinea,
  motivoSinCreditoCaja,
  resolverPagos,
  sugerirEfectivo,
  valorLinea,
  vendeBajoCosto,
} from "./carrito";

const cafe = { id: "p1", codigo: "CAFE", nombre: "Café", precio: 12000, costo: 9000, existencia: 3 };
const con = (...productos) => productos.reduce(agregarProducto, carritoVacio());
const sinEspacios = (texto) => texto.replace(/\s/g, " ");

describe("cuentas", () => {
  it("cobra en pesos cerrados igual que el servidor", () => {
    expect(valorLinea("2", "12000")).toBe(24000);
    expect(valorLinea("0.125", "5300")).toBe(663); // 662,5
    expect(valorLinea("1.005", "1000")).toBe(1005);
    expect(valorLinea("", "1000")).toBe(0);
  });

  it("descuenta en pesos o en porcentaje, por línea y en toda la venta", () => {
    let carrito = con(cafe, cafe);
    carrito = cambiarLinea(carrito, carrito.lineas[0].clave, { descuento: { tipo: "%", valor: "10" } });
    carrito.descuento = { tipo: "$", valor: "1600" };
    expect(cuentaCarrito(carrito)).toEqual({ subtotal: 21600, descuento: 1600, total: 20000, descuentos: 4000 });
  });
});

describe("carrito", () => {
  it("pasar dos veces el mismo producto suma a su línea", () => {
    const carrito = con(cafe, cafe);
    expect(carrito.lineas).toHaveLength(1);
    expect(carrito.lineas[0].cantidad).toBe("2");
  });

  it("con otro precio queda en otra línea", () => {
    const uno = con(cafe);
    const cambiado = cambiarLinea(uno, uno.lineas[0].clave, { precio: "10000" });
    expect(agregarProducto(cambiado, cafe).lineas).toHaveLength(2);
  });

  it("valida cantidad, precio y descuento", () => {
    const [linea] = con(cafe).lineas;
    expect(erroresLinea({ ...linea, cantidad: "0" }).cantidad).toMatch(/mayor a 0/);
    expect(erroresLinea({ ...linea, precio: "" }).precio).toMatch(/Escribe el precio/);
    expect(erroresLinea({ ...linea, descuento: { tipo: "%", valor: "100" } }).descuento).toMatch(/menor que/);
    expect(errorCarrito(carritoVacio())).toMatch(/Agrega/);
  });

  it("solo bloquea por existencias si la empresa lo eligió", () => {
    const uno = con(cafe);
    const carrito = cambiarLinea(uno, uno.lineas[0].clave, { cantidad: "4" });
    expect(errorCarrito(carrito)).toBe("");
    expect(errorCarrito(carrito, { bloqueaSinExistencias: true })).toBe("No hay suficientes existencias de Café.");
  });

  it("avisa si con el descuento queda por debajo del costo", () => {
    const [linea] = con(cafe).lineas;
    expect(vendeBajoCosto(linea)).toBe(false);
    expect(vendeBajoCosto({ ...linea, descuento: { tipo: "$", valor: "3001" } })).toBe(true);
    expect(vendeBajoCosto({ ...linea, costo: null, precio: "1" })).toBe(false);
  });

  it("al volver toma los precios de hoy, menos los cambiados a mano, y quita lo eliminado", () => {
    const pan = { ...cafe, id: "p2", nombre: "Pan", precio: 1000 };
    const te = { ...cafe, id: "p3", nombre: "Té", precio: 2000 };
    const base = con(cafe, pan, te);
    const carrito = cambiarLinea(base, base.lineas[1].clave, { precio: "900" });
    const nuevo = actualizarConCatalogo(carrito, [{ ...cafe, precio: 13000 }, { ...pan, precio: 1100 }]);
    expect(nuevo.lineas.map((l) => [l.nombre, l.precio])).toEqual([["Café", "13000"], ["Pan", "900"]]);
  });

  it("solo manda el precio si se cambió para esta venta", () => {
    const uno = con(cafe);
    const datos = { tipo: "factura", pagos: [], aCredito: false, vencimiento: "2027-01-01" };
    expect(armarVenta(uno, datos)).toMatchObject({ total: 12000, vencimiento: null, lineas: [{ precio: null }] });
    const cambiado = cambiarLinea(uno, uno.lineas[0].clave, { precio: "10000" });
    expect(armarVenta(cambiado, datos)).toMatchObject({ total: 10000, lineas: [{ precio: 10000 }] });
  });
});

describe("cobro", () => {
  it("vacío es el valor exacto", () => {
    expect(resolverPagos([{ medio: "efectivo", valor: "" }], 12000)).toMatchObject({
      pagos: [{ medio: "efectivo", valor: 12000 }], cambio: 0, error: "",
    });
  });

  it("calcula el cambio solo sobre el efectivo", () => {
    expect(resolverPagos([{ medio: "efectivo", valor: "20000" }], 12000).cambio).toBe(8000);
    expect(resolverPagos([{ medio: "nequi", valor: "20000" }], 12000).error).toMatch(/sin efectivo/);
  });

  it("en un pago mixto el medio vacío completa", () => {
    const r = resolverPagos([{ medio: "nequi", valor: "5000" }, { medio: "efectivo", valor: "" }], 12000);
    expect(r.pagos).toEqual([{ medio: "nequi", valor: 5000 }, { medio: "efectivo", valor: 7000 }]);
  });

  it("dice cuánto falta", () => {
    expect(sinEspacios(resolverPagos([{ medio: "efectivo", valor: "10000" }], 12000).error)).toBe("Faltan $ 2.000.");
  });

  it("a crédito queda debiendo el resto", () => {
    expect(resolverPagos([], 12000, true)).toMatchObject({ pagos: [], debe: 12000, error: "" });
    expect(resolverPagos([{ medio: "efectivo", valor: "2000" }], 12000, true).debe).toBe(10000);
    expect(resolverPagos([{ medio: "efectivo", valor: "12000" }], 12000, true).error).toMatch(/no es a crédito/);
  });

  it("sugiere con qué billetes pueden pagar", () => {
    expect(sugerirEfectivo(12300)).toEqual([14000, 15000, 20000, 50000]);
    expect(sugerirEfectivo(100000)).toEqual([]);
  });

  it("dice por qué no se puede vender a crédito", () => {
    const cliente = { nombre: "Ana" };
    const credito = { activo: true, cupo: 50000, disponible: 10000 };
    const base = { cliente, tipo: "factura", controlCredito: true, credito, debe: 10000 };
    expect(motivoSinCreditoCaja(base)).toBe("");
    expect(motivoSinCreditoCaja({ ...base, debe: 10001 })).toMatch(/Supera el crédito de Ana/);
    expect(motivoSinCreditoCaja({ ...base, credito: { activo: false } })).toMatch(/no tiene crédito/);
    expect(motivoSinCreditoCaja({ ...base, cliente: null })).toMatch(/Elige al cliente/);
    expect(motivoSinCreditoCaja({ ...base, controlCredito: false, tipo: "remision" })).toMatch(/control de crédito/);
    expect(errorVencimiento("2026-12-31", "2027-01-01")).toMatch(/anterior/);
  });
});
