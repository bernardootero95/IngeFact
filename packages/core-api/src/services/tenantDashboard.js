import { apiRequest } from "../apiClient.js";

export async function getTenantDashboardKpis() {
  return apiRequest("/api/v1/tenant/dashboard");
}

export async function getTenantDashboardActividad() {
  return apiRequest("/api/v1/tenant/dashboard/actividad");
}

/** Marca un paso del checklist de primeros pasos como omitido. Devuelve { pasos_omitidos }. */
export async function omitirPasoConfiguracion(paso) {
  return apiRequest(`/api/v1/tenant/dashboard/pasos-omitidos/${encodeURIComponent(paso)}`, { method: "PUT" });
}

/** Deshace la omisión de un paso. Devuelve { pasos_omitidos }. */
export async function restaurarPasoConfiguracion(paso) {
  return apiRequest(`/api/v1/tenant/dashboard/pasos-omitidos/${encodeURIComponent(paso)}`, { method: "DELETE" });
}
