let getAccessToken = () => null;
let getRefreshToken = () => null;
let onTokensRefreshed = () => {};
let onSessionExpired = () => {};

/**
 * Cada app (admin/user) conecta este cliente con su propio store de sesión --
 * core-api no conoce Zustand ni localStorage directamente.
 */
export function configureApiClient({
  apiUrl,
  getAccessToken: getAccess,
  getRefreshToken: getRefresh,
  onTokensRefreshed: onRefreshed,
  onSessionExpired: onExpired,
}) {
  baseUrl = apiUrl;
  getAccessToken = getAccess;
  getRefreshToken = getRefresh;
  onTokensRefreshed = onRefreshed || onTokensRefreshed;
  onSessionExpired = onExpired || onSessionExpired;
}

let baseUrl = null;

async function parseBody(response) {
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

async function doFetch(path, options) {
  const accessToken = getAccessToken();
  const headers = {
    "Content-Type": "application/json",
    ...options.headers,
    ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
  };
  return fetch(`${baseUrl}${path}`, { ...options, headers });
}

async function canjear(refreshToken) {
  const response = await fetch(`${baseUrl}/api/v1/auth/refresh`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ refresh_token: refreshToken }),
  });
  if (!response.ok) return false;

  const tokens = await response.json();
  onTokensRefreshed(tokens);
  return true;
}

async function refrescar() {
  const enviado = getRefreshToken();
  if (!enviado) return false;
  if (await canjear(enviado)) return true;

  // Otra pestana pudo rotar el token justo antes (comparten localStorage):
  // si el guardado ya no es el que mandamos, se intenta una vez con el nuevo.
  const actual = getRefreshToken();
  return Boolean(actual && actual !== enviado && (await canjear(actual)));
}

// El refresh token es de un solo uso: si varias requests reciben 401 a la vez
// (p. ej. un Promise.all al vencer el access token), todas esperan el MISMO
// canje. Si cada una canjeara por su cuenta, el backend tomaria la segunda
// como reuso de un token robado y cerraria todas las sesiones.
let refrescoEnCurso = null;

function tryRefresh() {
  refrescoEnCurso ??= refrescar().finally(() => {
    refrescoEnCurso = null;
  });
  return refrescoEnCurso;
}

/**
 * Llama a un endpoint publico (login, refresh, logout, forgot/reset-password):
 * no adjunta Authorization ni reintenta -- un 401 aqui significa credencial/
 * token invalido, no "access token expirado", asi que reintentar via refresh
 * seria un loop sin sentido.
 */
export async function publicRequest(path, { method = "GET", body } = {}) {
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  const data = await parseBody(response);
  if (!response.ok) {
    const message = (data && (data.detail || data.message)) || `Error ${response.status}`;
    const error = new Error(typeof message === "string" ? message : JSON.stringify(message));
    error.status = response.status;
    throw error;
  }
  return data;
}

// El backend procesa un envio a la DIAN por empresa a la vez. Si esta ocupado
// responde esta cabecera ANTES de hacer nada, asi que repetir es seguro.
const CABECERA_CODIGO = "X-Ingefact-Error";
const CODIGOS_OCUPADO = ["envio_en_curso", "envios_saturados"];
// Menor que PAUSA_ENTRE_TANDAS_MS (evento en bloque): asi siempre cae un
// intento en la pausa y un envio masivo no bloquea a los demas usuarios.
export const REINTENTO_OCUPADO_MS = 700;
const ESPERA_OCUPADO_MS = 60_000;

const esperar = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const estaOcupado = (response) =>
  !response.ok && CODIGOS_OCUPADO.includes(response.headers?.get(CABECERA_CODIGO));

async function fetchEsperandoTurno(path, options, { esperaOcupadoMs = ESPERA_OCUPADO_MS, onOcupado }) {
  const limite = Date.now() + esperaOcupadoMs;
  let response = await doFetch(path, options);
  while (estaOcupado(response) && Date.now() < limite) {
    onOcupado?.();
    await esperar(REINTENTO_OCUPADO_MS);
    response = await doFetch(path, options);
  }
  return response;
}

/**
 * Llama a la API FastAPI. Si el access token expiró (401), intenta refrescar
 * la sesión una vez y reintenta la request original antes de rendirse. Si hay
 * otro envío a la DIAN en curso, espera su turno hasta `esperaOcupadoMs` y
 * avisa con `onOcupado`.
 */
export async function apiRequest(path, { method = "GET", body, headers, esperaOcupadoMs, onOcupado } = {}) {
  const options = { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined };
  const espera = { esperaOcupadoMs, onOcupado };
  let response = await fetchEsperandoTurno(path, options, espera);

  if (response.status === 401) {
    const refreshed = await tryRefresh();
    if (!refreshed) {
      onSessionExpired();
      throw new Error("Sesion expirada.");
    }
    response = await fetchEsperandoTurno(path, options, espera);
  }

  const data = await parseBody(response);
  if (!response.ok) {
    const message = (data && (data.detail || data.message)) || `Error ${response.status}`;
    const error = new Error(typeof message === "string" ? message : JSON.stringify(message));
    error.status = response.status;
    throw error;
  }
  return data;
}

/**
 * Igual que apiRequest (auth + reintento de un solo refresh en 401), pero
 * para respuestas binarias (ej. un PDF) -- parseBody() leeria el cuerpo como
 * texto y corromperia los bytes, aqui se devuelve un Blob directo.
 */
export async function apiRequestBlob(path, { method = "GET" } = {}) {
  let response = await doFetch(path, { method, headers: {} });

  if (response.status === 401) {
    const refreshed = await tryRefresh();
    if (!refreshed) {
      onSessionExpired();
      throw new Error("Sesion expirada.");
    }
    response = await doFetch(path, { method, headers: {} });
  }

  if (!response.ok) {
    const data = await parseBody(response);
    const message = (data && (data.detail || data.message)) || `Error ${response.status}`;
    const error = new Error(typeof message === "string" ? message : JSON.stringify(message));
    error.status = response.status;
    throw error;
  }
  return response.blob();
}
