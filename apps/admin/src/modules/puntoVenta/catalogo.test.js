import { describe, expect, it } from "vitest";
import { BOLSA_CATALOGO, PLAN, errorDe, payloadDe, valoresDe } from "./catalogo";

const campo = (config, id) => config.campos.find((c) => c.id === id);

describe("formularios del catálogo", () => {
  it("un plan nuevo abre con una caja, una sede y a la venta", () => {
    expect(valoresDe(PLAN)).toMatchObject({ nombre: "", max_cajas: "1", max_sedes: "1", activo: true });
  });

  it("valida enteros, positivos y opcionales", () => {
    expect(errorDe(campo(PLAN, "documentos_mes"), "0")).not.toBe("");
    expect(errorDe(campo(PLAN, "documentos_mes"), "1.5")).not.toBe("");
    expect(errorDe(campo(PLAN, "precio_anual"), "-1")).not.toBe("");
    expect(errorDe(campo(PLAN, "precio_anual"), "0")).toBe("");
    expect(errorDe(campo(PLAN, "descripcion"), " ")).toBe("");
    expect(errorDe(campo(BOLSA_CATALOGO, "nombre"), " ")).not.toBe("");
  });

  it("manda números y textos limpios", () => {
    const form = valoresDe(BOLSA_CATALOGO, { nombre: " B ", cantidad: 500, precio: 20000, activo: false });
    expect(payloadDe(BOLSA_CATALOGO, form)).toEqual({ nombre: "B", cantidad: 500, precio: 20000, activo: false });
  });
});
