import { describe, expect, it } from "vitest";
import {
  configuracionCompleta,
  consumoPlan,
  nombreMesAnterior,
  pasoResuelto,
  pasosConfiguracion,
  pasosOmitiblesPendientes,
  pasosOmitidos,
  textoDiasPlan,
  textoVariacion,
  variacion,
} from "./dashboardResumen";

const empresaCon = (suscripcion, extra = {}) => ({ id: "e1", razon_social: "Demo", suscripcion, ...extra });

const suscripcion = (over = {}) => ({
  max_documentos: 100,
  documentos_usados: 40,
  fecha_fin: "2027-06-30",
  dias_para_vencer: 200,
  estado_plan: "vigente",
  ...over,
});

describe("variacion", () => {
  it("calcula el porcentaje redondeado y la tendencia", () => {
    expect(variacion(12, 10)).toEqual({ porcentaje: 20, tendencia: "sube" });
    expect(variacion(5, 10)).toEqual({ porcentaje: -50, tendencia: "baja" });
    expect(variacion(10, 10)).toEqual({ porcentaje: 0, tendencia: "igual" });
    expect(variacion(1, 3)).toEqual({ porcentaje: -67, tendencia: "baja" });
  });

  it("es null si el mes anterior fue 0", () => {
    expect(variacion(5, 0)).toBeNull();
    expect(variacion(0, 0)).toBeNull();
  });
});

describe("textoVariacion", () => {
  it("antepone + a las subidas", () => {
    expect(textoVariacion({ porcentaje: 20 }, "octubre")).toBe("+20 % vs. octubre");
    expect(textoVariacion({ porcentaje: -5 }, "octubre")).toBe("-5 % vs. octubre");
    expect(textoVariacion(null, "octubre")).toBeNull();
  });
});

describe("nombreMesAnterior", () => {
  it("en enero devuelve diciembre", () => {
    expect(nombreMesAnterior(new Date(2026, 0, 15))).toBe("diciembre");
    expect(nombreMesAnterior(new Date(2026, 10, 23))).toBe("octubre");
  });
});

describe("consumoPlan", () => {
  it("es null sin plan", () => {
    expect(consumoPlan(empresaCon(null))).toBeNull();
  });

  it("vigente y holgado queda en tono normal", () => {
    expect(consumoPlan(empresaCon(suscripcion()))).toMatchObject({
      usados: 40,
      max: 100,
      disponibles: 60,
      porcentaje: 40,
      tono: "normal",
    });
  });

  it("con pocos documentos o pocos dias queda en aviso", () => {
    expect(consumoPlan(empresaCon(suscripcion({ documentos_usados: 95 }))).tono).toBe("aviso");
    expect(consumoPlan(empresaCon(suscripcion({ dias_para_vencer: 10 }))).tono).toBe("aviso");
  });

  it("sin cupo o vencido queda en critico y no pasa del 100 %", () => {
    const sinCupo = consumoPlan(empresaCon(suscripcion({ documentos_usados: 105, estado_plan: "sin_cupo" })));
    expect(sinCupo).toMatchObject({ tono: "critico", porcentaje: 100, disponibles: 0 });
    expect(consumoPlan(empresaCon(suscripcion({ estado_plan: "vencido" }))).tono).toBe("critico");
  });
});

describe("textoDiasPlan", () => {
  it("cubre vencido, hoy, mañana y dias", () => {
    expect(textoDiasPlan(-3)).toBe("Plan vencido");
    expect(textoDiasPlan(0)).toBe("Vence hoy");
    expect(textoDiasPlan(1)).toBe("Vence mañana");
    expect(textoDiasPlan(45)).toBe("Vence en 45 días");
    expect(textoDiasPlan(null)).toBeNull();
  });
});

describe("pasosConfiguracion", () => {
  it("marca cada paso segun la empresa y los KPIs", () => {
    const pasos = pasosConfiguracion(
      { id_alegra: "abc" },
      { resolucion_configurada: true, clientes_registrados: 2, productos_registrados: 0, tiene_facturas: false },
    );
    expect(pasos.map((p) => [p.id, p.hecho])).toEqual([
      ["alegra", true],
      ["resolucion", true],
      ["cliente", true],
      ["producto", false],
      ["factura", false],
    ]);
    expect(configuracionCompleta(pasos)).toBe(false);
  });

  it("todo hecho es configuracion completa", () => {
    const pasos = pasosConfiguracion(
      { id_alegra: "abc" },
      { resolucion_configurada: true, clientes_registrados: 1, productos_registrados: 1, tiene_facturas: true },
    );
    expect(configuracionCompleta(pasos)).toBe(true);
  });

  it("sin datos todo queda pendiente", () => {
    expect(configuracionCompleta(pasosConfiguracion(null, null))).toBe(false);
  });
});

describe("pasos omitidos", () => {
  const kpisVacios = { resolucion_configurada: false, clientes_registrados: 0, productos_registrados: 0, tiene_facturas: false };

  it("la habilitacion no se puede omitir y los pasos de facturacion si", () => {
    const pasos = pasosConfiguracion(null, kpisVacios);
    expect(pasos.find((p) => p.id === "alegra").omitible).toBe(false);
    expect(pasos.filter((p) => p.omitible).map((p) => p.id)).toEqual(["resolucion", "cliente", "producto", "factura"]);
  });

  it("solo aceptacion: habilitada y el resto omitido queda completa", () => {
    const pasos = pasosConfiguracion(
      { id_alegra: "abc" },
      { ...kpisVacios, pasos_omitidos: ["resolucion", "cliente", "producto", "factura"] },
    );
    expect(configuracionCompleta(pasos)).toBe(true);
    expect(pasosOmitidos(pasos)).toHaveLength(4);
  });

  it("sin habilitacion no queda completa aunque se omita todo lo demas", () => {
    const pasos = pasosConfiguracion(null, { ...kpisVacios, pasos_omitidos: ["resolucion", "cliente", "producto", "factura"] });
    expect(configuracionCompleta(pasos)).toBe(false);
    expect(pasosOmitiblesPendientes(pasos)).toEqual([]);
  });

  it("un paso omitido no bloquea los siguientes", () => {
    const pasos = pasosConfiguracion(
      { id_alegra: "abc" },
      { ...kpisVacios, clientes_registrados: 1, pasos_omitidos: ["resolucion"] },
    );
    expect(pasos.map(pasoResuelto)).toEqual([true, true, true, false, false]);
    expect(pasosOmitiblesPendientes(pasos).map((p) => p.id)).toEqual(["producto", "factura"]);
  });

  it("un paso hecho cuenta como hecho aunque se hubiera omitido", () => {
    const pasos = pasosConfiguracion({ id_alegra: "abc" }, { ...kpisVacios, clientes_registrados: 1, pasos_omitidos: ["cliente"] });
    const cliente = pasos.find((p) => p.id === "cliente");
    expect(cliente.hecho).toBe(true);
    expect(cliente.omitido).toBe(false);
  });

  it("ignora 'alegra' si llegara como omitido", () => {
    const pasos = pasosConfiguracion(null, { ...kpisVacios, pasos_omitidos: ["alegra"] });
    expect(pasos[0].omitido).toBe(false);
  });
});

describe("pasosConfiguracion con Punto de venta", () => {
  const pdv = { punto_venta: suscripcion() };
  const ids = (empresa, kpis) => pasosConfiguracion(empresa, kpis).map((p) => p.id);

  it("pide la resolución de la caja además de la de la oficina", () => {
    const empresa = empresaCon(suscripcion(), pdv);
    expect(ids(empresa, { resolucion_caja_configurada: false })).toEqual([
      "alegra", "resolucion", "resolucion_caja", "cliente", "producto", "factura",
    ]);
  });

  it("con solo Punto de venta no pide nada de la oficina", () => {
    expect(ids(empresaCon(null, pdv), { resolucion_caja_configurada: true })).toEqual([
      "alegra", "resolucion_caja", "cliente", "producto",
    ]);
  });
});

it("consumoPlan de Punto de venta trae bolsas y renovación del cupo", () => {
  const empresa = empresaCon(null, {
    punto_venta: suscripcion({ plan_nombre: "Pequeña", mes_renueva: "2027-02-15", bolsas_disponibles: 500, documentos_usados: 85 }),
  });
  expect(consumoPlan(empresa, "punto_venta")).toMatchObject({
    disponibles: 15, bolsas: 500, renueva: "2027-02-15", plan: "Pequeña", tono: "aviso",
  });
});
