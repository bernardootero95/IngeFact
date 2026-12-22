import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { configureApiClient, apiRequest, publicRequest } from "./apiClient.js";

function jsonResponse(status, body) {
  return {
    status,
    ok: status >= 200 && status < 300,
    text: async () => (body === undefined ? "" : JSON.stringify(body)),
    json: async () => body,
  };
}

describe("apiRequest", () => {
  let fetchMock;
  let onTokensRefreshed;
  let onSessionExpired;

  beforeEach(() => {
    fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    onTokensRefreshed = vi.fn();
    onSessionExpired = vi.fn();
    configureApiClient({
      apiUrl: "http://api.test",
      getAccessToken: () => "access-token",
      getRefreshToken: () => "refresh-token",
      onTokensRefreshed,
      onSessionExpired,
    });
  });

  it("adjunta el Authorization header y devuelve el body parseado", async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, { ok: true }));
    const result = await apiRequest("/api/v1/empresas");
    expect(result).toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledWith(
      "http://api.test/api/v1/empresas",
      expect.objectContaining({
        headers: expect.objectContaining({ Authorization: "Bearer access-token" }),
      }),
    );
  });

  it("lanza un error legible cuando la respuesta no es ok", async () => {
    fetchMock.mockResolvedValue(jsonResponse(400, { detail: "NIT invalido" }));
    await expect(apiRequest("/api/v1/empresas")).rejects.toThrow("NIT invalido");
  });

  it("adjunta el status HTTP al error para que el caller distinga 404 de otros errores", async () => {
    fetchMock.mockResolvedValue(jsonResponse(404, { detail: "No encontrado" }));
    await expect(apiRequest("/api/v1/tenant/resolucion")).rejects.toMatchObject({ status: 404 });
  });

  it("reintenta una vez tras refrescar el token si la primera respuesta es 401", async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse(401))
      .mockResolvedValueOnce(jsonResponse(200, { access_token: "new-token", refresh_token: "new-refresh" }))
      .mockResolvedValueOnce(jsonResponse(200, { ok: true }));

    const result = await apiRequest("/api/v1/empresas");

    expect(result).toEqual({ ok: true });
    expect(onTokensRefreshed).toHaveBeenCalledWith({ access_token: "new-token", refresh_token: "new-refresh" });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("dispara onSessionExpired si el refresh tambien falla", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(401)).mockResolvedValueOnce(jsonResponse(401));

    await expect(apiRequest("/api/v1/empresas")).rejects.toThrow("Sesion expirada.");
    expect(onSessionExpired).toHaveBeenCalled();
  });

  it("varias requests con 401 a la vez comparten un solo canje del refresh token", async () => {
    let tokenVigente = "viejo";
    fetchMock.mockImplementation(async (url, options) => {
      if (url.endsWith("/auth/refresh")) {
        await new Promise((r) => setTimeout(r, 10));
        return jsonResponse(200, { access_token: "nuevo-access", refresh_token: "nuevo-refresh" });
      }
      return options.headers.Authorization === `Bearer ${tokenVigente}` ? jsonResponse(200, { ok: true }) : jsonResponse(401);
    });
    configureApiClient({
      apiUrl: "http://api.test",
      getAccessToken: () => "vencido",
      getRefreshToken: () => "refresh-token",
      onTokensRefreshed: () => {
        tokenVigente = "vencido";
      },
      onSessionExpired,
    });

    const resultados = await Promise.all([1, 2, 3, 4, 5].map(() => apiRequest("/api/v1/empresas")));

    expect(resultados).toEqual(Array(5).fill({ ok: true }));
    expect(fetchMock.mock.calls.filter(([url]) => url.endsWith("/auth/refresh"))).toHaveLength(1);
    expect(onSessionExpired).not.toHaveBeenCalled();
  });

  it("si otra pestana ya roto el refresh token, reintenta con el nuevo en vez de cerrar la sesion", async () => {
    let guardado = "token-a";
    fetchMock.mockImplementation(async (url, options) => {
      if (url.endsWith("/auth/refresh")) {
        const { refresh_token } = JSON.parse(options.body);
        if (refresh_token === "token-a") {
          guardado = "token-b"; // la otra pestana gano el canje
          return jsonResponse(401);
        }
        return jsonResponse(200, { access_token: "nuevo-access", refresh_token: "token-c" });
      }
      return options.headers.Authorization === "Bearer nuevo-access" ? jsonResponse(200, { ok: true }) : jsonResponse(401);
    });
    let access = "vencido";
    configureApiClient({
      apiUrl: "http://api.test",
      getAccessToken: () => access,
      getRefreshToken: () => guardado,
      onTokensRefreshed: (tokens) => {
        access = tokens.access_token;
        guardado = tokens.refresh_token;
      },
      onSessionExpired,
    });

    await expect(apiRequest("/api/v1/empresas")).resolves.toEqual({ ok: true });
    expect(onSessionExpired).not.toHaveBeenCalled();
  });
});

describe("publicRequest", () => {
  let fetchMock;

  beforeEach(() => {
    fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    configureApiClient({ apiUrl: "http://api.test" });
  });

  it("no adjunta Authorization ni reintenta ante un 401", async () => {
    fetchMock.mockResolvedValue(jsonResponse(401, { detail: "Token invalido" }));

    await expect(publicRequest("/api/v1/auth/refresh", { method: "POST", body: {} })).rejects.toThrow(
      "Token invalido",
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBeUndefined();
  });
});

describe("apiRequest con otro envío a la DIAN en curso", () => {
  const ocupado = () => ({
    ...jsonResponse(409, { detail: "Hay otro envío" }),
    headers: new Headers({ "X-Ingefact-Error": "envio_en_curso" }),
  });
  let fetchMock;

  beforeEach(() => {
    vi.useFakeTimers();
    fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    configureApiClient({ apiUrl: "http://api.test", getAccessToken: () => "t", getRefreshToken: () => "r" });
  });
  afterEach(() => vi.useRealTimers());

  it("espera su turno, avisa y termina bien", async () => {
    fetchMock.mockResolvedValueOnce(ocupado()).mockResolvedValueOnce(jsonResponse(200, { ok: true }));
    const onOcupado = vi.fn();
    const promesa = apiRequest("/x", { method: "POST", body: { a: 1 }, onOcupado });
    await vi.runAllTimersAsync();
    expect(await promesa).toEqual({ ok: true });
    expect(onOcupado).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[1]).toEqual(fetchMock.mock.calls[0]);
  });

  it("se rinde al agotar la espera", async () => {
    fetchMock.mockImplementation(async () => ocupado());
    const promesa = expect(apiRequest("/x", { esperaOcupadoMs: 2000 })).rejects.toThrow("Hay otro envío");
    await vi.runAllTimersAsync();
    await promesa;
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it("no repite un 409 de negocio", async () => {
    fetchMock.mockResolvedValue({ ...jsonResponse(409, { detail: "Ya enviada" }), headers: new Headers() });
    await expect(apiRequest("/x")).rejects.toThrow("Ya enviada");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
