import { beforeEach, describe, expect, it, vi } from "vitest";

const apiRequest = vi.fn();
vi.mock("../apiClient.js", () => ({ apiRequest: (...args) => apiRequest(...args), apiRequestBlob: vi.fn() }));

import { ajustarExistencia, consultarFaltantesInventario, listInventario } from "./inventario.js";

describe("inventario", () => {
  beforeEach(() => apiRequest.mockReset());

  it("lista con filtro, página y búsqueda codificada", async () => {
    await listInventario();
    await listInventario({ search: "café & té", filtro: "bajas", pagina: 2 });
    expect(apiRequest.mock.calls.map(([url]) => url)).toEqual([
      "/api/v1/tenant/inventario?filtro=todos&pagina=1",
      "/api/v1/tenant/inventario?filtro=bajas&pagina=2&search=caf%C3%A9+%26+t%C3%A9",
    ]);
  });

  it("ajusta y consulta faltantes con POST", async () => {
    await ajustarExistencia("p1", { motivo: "conteo", cantidad: 3 });
    await consultarFaltantesInventario([{ producto_id: "p1", cantidad: 2 }]);
    expect(apiRequest.mock.calls).toEqual([
      ["/api/v1/tenant/inventario/p1/ajustes", { method: "POST", body: { motivo: "conteo", cantidad: 3 } }],
      [
        "/api/v1/tenant/inventario/faltantes",
        { method: "POST", body: { lineas: [{ producto_id: "p1", cantidad: 2 }], factura_id: null } },
      ],
    ]);
  });
});
