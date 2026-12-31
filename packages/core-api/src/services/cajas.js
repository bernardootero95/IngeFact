import { apiRequest } from "../apiClient.js";

/** Cajas de Punto de venta de la empresa (vacío si no tiene ese paquete). */
export async function listCajas() {
  return apiRequest("/api/v1/tenant/cajas");
}

/** Lanza un error con `status: 404` si la caja aún no tiene resolución. */
export async function getResolucionCaja(cajaId) {
  return apiRequest(`/api/v1/tenant/cajas/${cajaId}/resolucion`);
}

export async function guardarResolucionCaja(cajaId, payload) {
  return apiRequest(`/api/v1/tenant/cajas/${cajaId}/resolucion`, { method: "PUT", body: payload });
}

export async function validarResolucionCaja(cajaId) {
  return apiRequest(`/api/v1/tenant/cajas/${cajaId}/resolucion/validar`, { method: "POST" });
}
