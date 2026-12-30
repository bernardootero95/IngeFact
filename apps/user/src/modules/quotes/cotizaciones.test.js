import { describe, it, expect } from "vitest";
import { accionesDe, mensajeEliminar, sumarDias } from "./cotizaciones";
import { validarCotizacion, validateCondiciones, validateValidaHasta } from "./pages/QuoteFormPage.validation";

describe("accionesDe", () => {
  it("un borrador se edita y se emite, pero no se comparte ni se factura", () => {
    expect(accionesDe("borrador")).toMatchObject({ editar: true, emitir: true, compartir: false, facturar: false });
  });

  it("se factura si esta emitida, vencida o aceptada; no si fue rechazada o ya tiene factura", () => {
    const facturables = ["borrador", "emitida", "aceptada", "rechazada", "vencida", "facturada"].filter(
      (estado) => accionesDe(estado).facturar,
    );
    expect(facturables).toEqual(["emitida", "aceptada", "vencida"]);
  });

  it("una facturada no se elimina ni cambia de respuesta", () => {
    expect(accionesDe("facturada")).toMatchObject({ eliminar: false, responder: false, deshacerRespuesta: false });
  });
});

it("avisa que eliminar una emitida no devuelve el cupo", () => {
  expect(mensajeEliminar("borrador")).not.toContain("límite");
  expect(mensajeEliminar("emitida")).toContain("límite");
});

it("sumarDias cruza de año y respeta febrero", () => {
  expect(sumarDias("2026-12-29", 15)).toBe("2027-01-13");
  expect(sumarDias("2028-02-28", 1)).toBe("2028-02-29");
});

describe("validacion", () => {
  it("la validez es obligatoria y no puede ser anterior a la fecha", () => {
    expect(validateValidaHasta("", "2026-12-29")).toBeTruthy();
    expect(validateValidaHasta("2026-12-28", "2026-12-29")).toBeTruthy();
    expect(validateValidaHasta("2026-12-29", "2026-12-29")).toBe("");
  });

  it("limita las condiciones a 1000 caracteres", () => {
    expect(validateCondiciones("a".repeat(1000))).toBe("");
    expect(validateCondiciones("a".repeat(1001))).toBeTruthy();
  });

  it("una cotizacion completa no tiene errores", () => {
    const errores = validarCotizacion({
      clienteId: "c",
      fecha: "2026-12-29",
      validaHasta: "2027-01-13",
      lineas: [{ producto_id: "p", cantidad: "1", precio_unitario: "1000" }],
      condiciones: "",
      notas: "",
    });
    expect(Object.values(errores).every((e) => e === "")).toBe(true);
  });
});
