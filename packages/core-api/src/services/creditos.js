import { apiRequest } from "../apiClient.js";

const BASE = "/api/v1/tenant/creditos";

/** Clientes con crédito autorizado o que deben (viene con Punto de venta). `filtro`: todos | deben | vencidos. */
export async function listCreditos({ search, filtro = "todos", pagina = 1 } = {}) {
  const query = new URLSearchParams({ filtro, pagina: String(pagina) });
  if (search) query.set("search", search);
  return apiRequest(`${BASE}?${query}`);
}

export async function getCreditoCliente(clienteId) {
  return apiRequest(`${BASE}/clientes/${clienteId}`);
}

/** `payload`: { activo, cupo, plazo_dias }. */
export async function autorizarCredito(clienteId, payload) {
  return apiRequest(`${BASE}/clientes/${clienteId}`, { method: "PUT", body: payload });
}

/** `payload`: { id, valor, medio, fecha, nota }. El `id` lo genera la pantalla: repetir el envío no lo duplica. */
export async function registrarAbono(clienteId, payload) {
  return apiRequest(`${BASE}/clientes/${clienteId}/abonos`, { method: "POST", body: payload });
}

export async function anularAbono(abonoId, motivo) {
  return apiRequest(`${BASE}/abonos/${abonoId}/anular`, { method: "POST", body: { motivo } });
}
