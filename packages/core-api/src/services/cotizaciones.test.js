import { describe, it, expect, vi, beforeEach } from "vitest";

const apiRequest = vi.fn();
vi.mock("../apiClient.js", () => ({
  apiRequest: (...args) => apiRequest(...args),
  apiRequestBlob: vi.fn(),
}));

import { emitirCotizacion, enviarCotizacionPorCorreo, facturarCotizacion, responderCotizacion } from "./cotizaciones.js";

const BASE = "/api/v1/tenant/cotizaciones/1";

describe("cotizaciones", () => {
  beforeEach(() => apiRequest.mockReset());

  it("emitir y facturar hacen POST a su accion", async () => {
    await emitirCotizacion("1");
    await facturarCotizacion("1");
    expect(apiRequest).toHaveBeenNthCalledWith(1, `${BASE}/emitir`, { method: "POST" });
    expect(apiRequest).toHaveBeenNthCalledWith(2, `${BASE}/facturar`, { method: "POST" });
  });

  it("responder envia el estado", async () => {
    await responderCotizacion("1", "aceptada");
    expect(apiRequest).toHaveBeenCalledWith(`${BASE}/respuesta`, { method: "POST", body: { estado: "aceptada" } });
  });

  it("enviar por correo sin destinatario no manda cuerpo", async () => {
    await enviarCotizacionPorCorreo("1");
    expect(apiRequest).toHaveBeenCalledWith(`${BASE}/enviar-correo`, { method: "POST", body: undefined });
  });
});
