import { describe, expect, it } from "vitest";
import { mensajeErrorIngreso } from "./errorIngreso.js";

const error = (status, message = "detalle de la API") => Object.assign(new Error(message), { status });

describe("mensajeErrorIngreso", () => {
  it("solo el 401 culpa a las credenciales", () => {
    expect(mensajeErrorIngreso(error(401))).toMatch(/contraseña incorrectos/);
    for (const otro of [error(429), error(500), error(422), new Error("x"), new TypeError("Failed to fetch")]) {
      expect(mensajeErrorIngreso(otro)).not.toMatch(/contraseña/);
    }
  });

  it("dice qué hacer con demasiados intentos y sin conexión", () => {
    expect(mensajeErrorIngreso(error(429))).toMatch(/Espera un minuto/);
    expect(mensajeErrorIngreso(new TypeError("Failed to fetch"))).toMatch(/conexión/);
  });

  it("muestra el motivo de la API si la empresa está suspendida", () => {
    expect(mensajeErrorIngreso(error(403, "Tu empresa está suspendida."))).toBe("Tu empresa está suspendida.");
  });
});
