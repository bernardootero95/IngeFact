import { describe, expect, it } from "vitest";
import { textoExistentes, tituloResultado, tituloRevision, validarArchivoClientes } from "./importacionClientes.js";

describe("importacion de clientes", () => {
  it("valida el archivo antes de subirlo", () => {
    expect(validarArchivoClientes(null)).toMatch(/elige/i);
    expect(validarArchivoClientes({ name: "clientes.csv", size: 10 })).toMatch(/xlsx/);
    expect(validarArchivoClientes({ name: "clientes.xlsx", size: 6 * 1024 * 1024 })).toMatch(/5 MB/);
    expect(validarArchivoClientes({ name: "Clientes.XLSX", size: 1024 })).toBe("");
  });

  it("titula la revision segun lo que se puede importar", () => {
    expect(tituloRevision({ nuevos: [{}], con_error: [] })).toBe("1 cliente para importar");
    expect(tituloRevision({ nuevos: [{}, {}], con_error: [{}] })).toBe("2 clientes para importar");
    expect(tituloRevision({ nuevos: [], con_error: [{}] })).toMatch(/ninguna fila/i);
    expect(tituloRevision({ nuevos: [], con_error: [] })).toMatch(/no hay clientes nuevos/i);
  });

  it("usa singular y plural en el resultado", () => {
    expect(tituloResultado(0)).toMatch(/no se importaron/i);
    expect(tituloResultado(1)).toBe("Se importó 1 cliente");
    expect(tituloResultado(3)).toBe("Se importaron 3 clientes");
    expect(textoExistentes(0)).toBe("");
    expect(textoExistentes(1)).toMatch(/^1 cliente ya estaba/);
    expect(textoExistentes(2)).toMatch(/^2 clientes ya estaban/);
  });
});
