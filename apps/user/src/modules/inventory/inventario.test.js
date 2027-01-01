import { describe, expect, it } from "vitest";
import {
  cantidadConSigno,
  diferenciaAjuste,
  errorCosto,
  errorExistencia,
  lineasParaConsultar,
  pideCosto,
  textoCostos,
  textoResultadoAjuste,
  validarAjuste,
} from "./inventario";

const sinEspacios = (texto) => texto.replace(/\s/g, "");

describe("validaciones de inventario", () => {
  it("una existencia puede ser 0, con hasta 3 decimales", () => {
    expect(errorExistencia("0")).toBe("");
    expect(errorExistencia("1.125")).toBe("");
    expect(errorExistencia("")).toMatch(/Escribe/);
    expect(errorExistencia("", { obligatoria: false })).toBe("");
    expect(errorExistencia("-1")).toMatch(/mayor o igual/);
    expect(errorExistencia("1.1234")).toMatch(/3 decimales/);
    expect(errorExistencia("0", { mayorACero: true })).toMatch(/mayor a 0/);
  });

  it("el costo es obligatorio solo cuando se pide", () => {
    expect(errorCosto("")).toMatch(/cuánto te costó/);
    expect(errorCosto("", { obligatorio: false })).toBe("");
    expect(errorCosto("abc")).toMatch(/número/);
    expect(errorCosto("0")).toBe("");
  });
});

describe("ajustes", () => {
  it("el conteo ajusta a lo que hay y los demás suman o restan", () => {
    expect(diferenciaAjuste("conteo", "8", 10)).toBe(-2);
    expect(diferenciaAjuste("conteo", "0.3", 0.1)).toBe(0.2);
    expect(diferenciaAjuste("entrada", "5", 10)).toBe(5);
    expect(diferenciaAjuste("dano", "5", 10)).toBe(-5);
    expect(diferenciaAjuste("conteo", "", 10)).toBeNull();
  });

  it("pide costo solo si entra mercancía", () => {
    expect(pideCosto("entrada", null)).toBe(true);
    expect(pideCosto("conteo", 2)).toBe(true);
    expect(pideCosto("conteo", -2)).toBe(false);
    expect(pideCosto("dano", -2)).toBe(false);
  });

  it("no deja sacar más de lo que hay", () => {
    expect(validarAjuste({ motivo: "dano", cantidad: "11", costo: "" }, 10).cantidad).toBe("Solo hay 10 en existencia.");
    expect(validarAjuste({ motivo: "dano", cantidad: "1", costo: "" }, -2).cantidad).toBe("Solo hay 0 en existencia.");
    expect(validarAjuste({ motivo: "conteo", cantidad: "0", costo: "" }, 10)).toEqual({ cantidad: "", costo: "" });
    expect(validarAjuste({ motivo: "entrada", cantidad: "1", costo: "" }, 10).costo).toMatch(/costó/);
  });

  it("dice qué va a pasar", () => {
    expect(textoResultadoAjuste(-2, 10)).toBe("Salen 2 y quedan 8.");
    expect(textoResultadoAjuste(5, -3)).toBe("Entran 5 y quedan 2.");
    expect(textoResultadoAjuste(0, 10)).toMatch(/coincide/);
  });
});

describe("textos", () => {
  it("agrupa los costos iguales", () => {
    const costos = [
      { cantidad: 10, costo_unitario: 1000 },
      { cantidad: 2, costo_unitario: 1200 },
      { cantidad: 1, costo_unitario: 1000 },
    ];
    expect(sinEspacios(textoCostos(costos))).toBe("11a$1.000y2a$1.200");
    expect(textoCostos([])).toBe("");
  });

  it("muestra el signo", () => {
    expect([cantidadConSigno(1.5), cantidadConSigno(-4)]).toEqual(["+1,5", "−4"]);
  });

  it("solo consulta líneas completas", () => {
    expect(
      lineasParaConsultar([
        { producto_id: "a", cantidad: "2" },
        { producto_id: "b", cantidad: "" },
        { producto_id: null, cantidad: "1" },
      ]),
    ).toEqual([{ producto_id: "a", cantidad: 2 }]);
  });
});
