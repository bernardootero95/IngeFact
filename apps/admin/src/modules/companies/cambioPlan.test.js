import { describe, expect, it } from "vitest";
import {
  AMPLIACION,
  BOLSA,
  CORRECCION,
  DOCUMENTOS,
  NUEVO,
  PUNTO_VENTA,
  RENOVACION,
  accionesDisponibles,
  erroresDe,
  fechaFinSugerida,
  payloadCambio,
  planesElegibles,
  precioFinal,
  precioSugerido,
  unAnioDespues,
  valoresIniciales,
  vendidoEnElPeriodo,
} from "./cambioPlan";

const HOY = "2027-01-15";
const documentos = {
  max_documentos: 500,
  fecha_inicio: "2026-10-01",
  fecha_fin: "2027-09-30",
  dias_para_vencer: 258,
};
const PEQUENA = { id: "p1", nombre: "Pequeña", documentos_mes: 600, precio_anual: 420000, activo: true };
const MEDIANA = { id: "p2", nombre: "Mediana", documentos_mes: 2000, precio_anual: 1000000, activo: true };
const VIEJA = { id: "p0", nombre: "Vieja", documentos_mes: 9000, precio_anual: 1, activo: false };
const planes = [PEQUENA, MEDIANA, VIEJA];
const puntoVenta = { ...documentos, max_documentos: 600, plan_id: "p1" };

describe("acciones", () => {
  it("sin paquete solo se vende; vencido no se amplía ni recibe bolsas", () => {
    expect(accionesDisponibles(DOCUMENTOS, null)).toEqual([NUEVO]);
    expect(accionesDisponibles(DOCUMENTOS, documentos)).toEqual([RENOVACION, AMPLIACION, CORRECCION]);
    expect(accionesDisponibles(PUNTO_VENTA, puntoVenta)).toContain(BOLSA);
    expect(accionesDisponibles(PUNTO_VENTA, { ...puntoVenta, dias_para_vencer: -1 })).toEqual([RENOVACION, CORRECCION]);
  });
});

describe("valores iniciales", () => {
  it("renovar Documentos parte de hoy y dura un año", () => {
    expect(valoresIniciales(DOCUMENTOS, RENOVACION, documentos, HOY)).toMatchObject({
      maxDocumentos: "500",
      fechaInicio: HOY,
      fechaFin: "2028-01-15",
    });
  });

  it("ampliar y corregir conservan las fechas", () => {
    for (const accion of [AMPLIACION, CORRECCION]) {
      expect(valoresIniciales(DOCUMENTOS, accion, documentos, HOY)).toMatchObject({
        fechaInicio: "2026-10-01",
        fechaFin: "2027-09-30",
      });
    }
  });

  it("un plan de Punto de venta dura 12 meses exactos y al renovar antes no pierde días", () => {
    expect(fechaFinSugerida(PUNTO_VENTA, HOY)).toBe("2028-01-14");
    expect(fechaFinSugerida(PUNTO_VENTA, HOY, puntoVenta)).toBe("2028-09-30");
    expect(fechaFinSugerida(PUNTO_VENTA, HOY, { ...puntoVenta, fecha_fin: "2026-12-01" })).toBe("2028-01-14");
    expect(unAnioDespues("2028-02-29")).toBe("2029-02-28");
  });
});

describe("precio", () => {
  const sugerido = (producto, accion, valores, extra = {}) =>
    precioSugerido({ producto, accion, valores, planes, bolsas: [{ id: "b", precio: 20000 }], ...extra });

  it("usa la calculadora, el plan o la bolsa; al ampliar, la diferencia", () => {
    expect(sugerido(DOCUMENTOS, NUEVO, { maxDocumentos: "50" })).toBe(92000);
    expect(sugerido(DOCUMENTOS, AMPLIACION, { maxDocumentos: "900" })).toBeNull();
    expect(sugerido(PUNTO_VENTA, NUEVO, { planId: "p1" })).toBe(420000);
    expect(sugerido(PUNTO_VENTA, AMPLIACION, { planId: "p2" }, { paquete: puntoVenta })).toBe(580000);
    expect(sugerido(PUNTO_VENTA, BOLSA, { bolsaId: "b" })).toBe(20000);
  });

  it("el precio escrito manda, incluso 0", () => {
    expect(precioFinal({ precio: "" }, 420000)).toBe(420000);
    expect(precioFinal({ precio: "0" }, 420000)).toBe(0);
  });
});

describe("planesElegibles", () => {
  it("al ampliar solo los mayores a la venta; al corregir, también el actual aunque no se venda", () => {
    expect(planesElegibles(planes, AMPLIACION, puntoVenta)).toEqual([MEDIANA]);
    expect(planesElegibles(planes, NUEVO, null)).toEqual([PEQUENA, MEDIANA]);
    expect(planesElegibles(planes, CORRECCION, { ...puntoVenta, plan_id: "p0" })).toEqual(planes);
  });
});

describe("erroresDe", () => {
  const base = valoresIniciales(DOCUMENTOS, AMPLIACION, documentos, HOY);

  it("ampliar exige el total nuevo y el precio", () => {
    expect(Object.keys(erroresDe(DOCUMENTOS, AMPLIACION, base, { paquete: documentos, hoy: HOY }))).toEqual([
      "maxDocumentos",
      "precio",
    ]);
    const bien = { ...base, maxDocumentos: "800", precio: "0" };
    expect(erroresDe(DOCUMENTOS, AMPLIACION, bien, { paquete: documentos, hoy: HOY })).toEqual({});
  });

  it("valida fechas, plan y números", () => {
    const valores = { ...valoresIniciales(PUNTO_VENTA, NUEVO, null, HOY), fechaFin: HOY };
    expect(erroresDe(PUNTO_VENTA, NUEVO, valores, { sugerido: 1, hoy: HOY })).toEqual({
      planId: "Elige un plan.",
      fechaFin: "Debe ser posterior al inicio.",
    });
    expect(erroresDe(DOCUMENTOS, CORRECCION, { ...base, maxDocumentos: "1.5" }, { paquete: documentos })).toHaveProperty(
      "maxDocumentos",
    );
  });
});

describe("payloadCambio", () => {
  it("la venta lleva el precio confirmado y la corrección no lleva precio", () => {
    const valores = { ...valoresIniciales(PUNTO_VENTA, NUEVO, null, HOY), planId: "p1" };
    expect(payloadCambio(PUNTO_VENTA, NUEVO, valores, 420000)).toEqual({
      plan_id: "p1",
      fecha_inicio: HOY,
      fecha_fin: "2028-01-14",
      precio: 420000,
    });
    const correccion = payloadCambio(
      DOCUMENTOS,
      CORRECCION,
      valoresIniciales(DOCUMENTOS, CORRECCION, documentos, HOY),
      null,
    );
    expect(correccion).toEqual({
      tipo: CORRECCION,
      max_documentos: 500,
      fecha_inicio: "2026-10-01",
      fecha_fin: "2027-09-30",
    });
    expect(payloadCambio(PUNTO_VENTA, BOLSA, { bolsaId: "b", precio: "15000" }, 20000)).toEqual({
      bolsa_id: "b",
      precio: 15000,
    });
  });
});

it("lo vendido suma la venta y sus ampliaciones del periodo, sin bolsas", () => {
  const venta = (extra) => ({ producto: PUNTO_VENTA, es_bolsa: false, fecha_inicio: "2026-10-01", precio: 100, ...extra });
  const ventas = [
    venta(),
    venta({ precio: 50 }),
    venta({ es_bolsa: true }),
    venta({ fecha_inicio: "2025-10-01" }),
    venta({ producto: DOCUMENTOS }),
  ];
  expect(vendidoEnElPeriodo(PUNTO_VENTA, puntoVenta, ventas)).toBe(150);
  expect(vendidoEnElPeriodo(PUNTO_VENTA, puntoVenta, [])).toBeNull();
});
