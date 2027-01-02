import { apiRequest } from "../apiClient.js";

const BASE = "/api/v1/tenant/punto-venta";

/** { remisiones_activas, control_credito, aviso_remision, version_aviso } */
export async function getConfiguracionPuntoVenta() {
  return apiRequest(`${BASE}/configuracion`);
}

/** Para activarlas se manda la versión del aviso que se aceptó. */
export async function configurarRemisiones({ activas, versionAviso = null }) {
  return apiRequest(`${BASE}/remisiones`, { method: "PUT", body: { activas, version_aviso: versionAviso } });
}

export async function configurarControlCredito(activo) {
  return apiRequest(`${BASE}/control-credito`, { method: "PUT", body: { activo } });
}
