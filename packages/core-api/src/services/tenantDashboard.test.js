import { describe, it, expect, vi, beforeEach } from "vitest";

const apiRequest = vi.fn();
vi.mock("../apiClient.js", () => ({ apiRequest: (...args) => apiRequest(...args) }));

import { omitirPasoConfiguracion, restaurarPasoConfiguracion } from "./tenantDashboard.js";

describe("pasos omitidos del checklist", () => {
  beforeEach(() => {
    apiRequest.mockReset();
    apiRequest.mockResolvedValue({ pasos_omitidos: [] });
  });

  it("omitirPasoConfiguracion hace PUT al paso", async () => {
    await omitirPasoConfiguracion("resolucion");
    expect(apiRequest).toHaveBeenCalledWith("/api/v1/tenant/dashboard/pasos-omitidos/resolucion", { method: "PUT" });
  });

  it("restaurarPasoConfiguracion hace DELETE al paso", async () => {
    await restaurarPasoConfiguracion("cliente");
    expect(apiRequest).toHaveBeenCalledWith("/api/v1/tenant/dashboard/pasos-omitidos/cliente", { method: "DELETE" });
  });
});
