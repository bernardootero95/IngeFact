import { describe, expect, it } from "vitest";
import { detalleMovimiento, tituloMovimiento } from "./historial";

const detalle = {
  producto: "punto_venta",
  plan: "Mediana",
  max_documentos: 2000,
  fecha_inicio: "2027-01-01",
  fecha_fin: "2027-12-31",
  precio: 580000,
  antes: { plan: "Pequeña", max_documentos: 600, fecha_inicio: "2027-01-01", fecha_fin: "2027-12-31" },
};

describe("historial", () => {
  it("dice qué se hizo y con qué paquete", () => {
    expect(tituloMovimiento({ accion: "plan_ampliado", detalle })).toBe("Amplió el paquete · Punto de venta");
    expect(tituloMovimiento({ accion: "empresa_suspendida", detalle: {} })).toBe("Suspendió la empresa");
  });

  it("muestra lo nuevo y, de lo anterior, solo lo que cambió", () => {
    const [ahora, antes] = detalleMovimiento({ accion: "plan_ampliado", detalle });
    expect(ahora).toMatch(/^Mediana · 2\.000 documentos al mes · 01\/01\/2027 – 31\/12\/2027 · /);
    expect(antes).toBe("Antes: 600 documentos al mes");
  });

  it("una bolsa y una suspensión no hablan de vigencia", () => {
    const bolsa = { producto: "punto_venta", plan: "Bolsa de 500", max_documentos: 500, precio: 20000 };
    expect(detalleMovimiento({ accion: "bolsa_vendida", detalle: bolsa })[0]).toMatch(/^Bolsa de 500 · \$/);
    expect(detalleMovimiento({ accion: "empresa_suspendida", detalle: {} })).toEqual([]);
  });
});
