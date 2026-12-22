import { describe, expect, it } from "vitest";
import {
  AMPLIACION,
  CORRECCION,
  IGUAL,
  RENOVACION,
  camposAlElegir,
  errorAmpliacion,
  esEditable,
  hoyColombia,
  planPayload,
  unAnioDespues,
} from "./cambioPlan.js";

const PLAN = { maxDocumentos: 500, fechaInicio: "2026-01-10", fechaFin: "2027-01-10" };

describe("cambio de paquete", () => {
  it("renovar propone hoy y un año; las demás parten del plan guardado", () => {
    expect(camposAlElegir(RENOVACION, PLAN, "2026-12-22")).toEqual({
      maxDocumentos: 500,
      precioPaquete: "",
      fechaInicio: "2026-12-22",
      fechaFin: "2027-12-22",
    });
    expect(camposAlElegir(CORRECCION, PLAN)).toEqual({ ...PLAN, precioPaquete: "" });
  });

  it("usa la fecha de Colombia y resuelve el 29 de febrero", () => {
    expect(hoyColombia(new Date("2026-12-23T02:00:00Z"))).toBe("2026-12-22");
    expect(unAnioDespues("2028-02-29")).toBe("2029-02-28");
  });

  it("dejar igual no envía nada y corregir nunca lleva precio", () => {
    const form = { ...PLAN, precioPaquete: "90000" };
    expect(planPayload(IGUAL, form)).toBeNull();
    expect(planPayload(CORRECCION, form)).toEqual({
      tipo: "correccion",
      max_documentos: 500,
      fecha_inicio: "2026-01-10",
      fecha_fin: "2027-01-10",
    });
    expect(planPayload(RENOVACION, form)).toMatchObject({ tipo: "renovacion", precio: 90000 });
    expect(planPayload(null, { ...form, precioPaquete: "" })).not.toHaveProperty("tipo");
  });

  it("ampliar exige más documentos y el precio", () => {
    expect(errorAmpliacion("maxDocumentos", "500", PLAN)).toMatch(/mayor a los 500/);
    expect(errorAmpliacion("maxDocumentos", "800", PLAN)).toBe("");
    expect(errorAmpliacion("precioPaquete", "", PLAN)).toMatch(/0 = sin factura/);
    expect(errorAmpliacion("precioPaquete", "0", PLAN)).toBe("");
  });

  it("solo deja editar lo que aplica a cada opción", () => {
    expect(esEditable(IGUAL, "maxDocumentos")).toBe(false);
    expect(esEditable(RENOVACION, "fechaInicio")).toBe(false);
    expect(esEditable(AMPLIACION, "precioPaquete")).toBe(true);
    expect(esEditable(CORRECCION, "precioPaquete")).toBe(false);
    expect(esEditable(null, "fechaInicio")).toBe(true);
  });
});
