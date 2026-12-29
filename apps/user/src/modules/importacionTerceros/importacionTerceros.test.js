import { describe, expect, it } from "vitest";
import { textoExistentes, tituloResultado, tituloRevision, validarArchivo } from "./importacionTerceros.js";

const CLIENTES = { singular: "cliente", plural: "clientes" };
const PROVEEDORES = { singular: "proveedor", plural: "proveedores" };

describe("importacion de terceros", () => {
  it("valida el archivo antes de subirlo", () => {
    expect(validarArchivo(CLIENTES, null)).toBe("Elige el archivo de clientes.");
    expect(validarArchivo(PROVEEDORES, null)).toBe("Elige el archivo de proveedores.");
    expect(validarArchivo(CLIENTES, { name: "clientes.csv", size: 10 })).toMatch(/xlsx/);
    expect(validarArchivo(CLIENTES, { name: "clientes.xlsx", size: 6 * 1024 * 1024 })).toMatch(/5 MB/);
    expect(validarArchivo(CLIENTES, { name: "Clientes.XLSX", size: 1024 })).toBe("");
  });

  it("titula la revision segun lo que se puede importar", () => {
    expect(tituloRevision(CLIENTES, { nuevos: [{}], con_error: [] })).toBe("1 cliente para importar");
    expect(tituloRevision(PROVEEDORES, { nuevos: [{}, {}], con_error: [{}] })).toBe("2 proveedores para importar");
    expect(tituloRevision(CLIENTES, { nuevos: [], con_error: [{}] })).toMatch(/ninguna fila/i);
    expect(tituloRevision(PROVEEDORES, { nuevos: [], con_error: [] })).toMatch(/no hay proveedores nuevos/i);
  });

  it("usa singular y plural en el resultado", () => {
    expect(tituloResultado(CLIENTES, 0)).toBe("No se importaron clientes nuevos");
    expect(tituloResultado(PROVEEDORES, 1)).toBe("Se importó 1 proveedor");
    expect(tituloResultado(CLIENTES, 3)).toBe("Se importaron 3 clientes");
    expect(textoExistentes(CLIENTES, 0)).toBe("");
    expect(textoExistentes(PROVEEDORES, 1)).toMatch(/^1 proveedor ya estaba/);
    expect(textoExistentes(CLIENTES, 2)).toMatch(/^2 clientes ya estaban/);
  });
});
