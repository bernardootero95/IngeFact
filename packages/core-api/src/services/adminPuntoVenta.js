import { apiRequest } from "../apiClient.js";

const CATALOGO = "/api/v1/admin/punto-venta";

export async function listPlanesPuntoVenta() {
  return apiRequest(`${CATALOGO}/planes`);
}

/** Crea el plan, o lo actualiza si llega `id`. No cambia lo ya vendido. */
export async function guardarPlanPuntoVenta(payload, id) {
  return apiRequest(`${CATALOGO}/planes${id ? `/${id}` : ""}`, { method: id ? "PUT" : "POST", body: payload });
}

export async function listBolsasPuntoVenta() {
  return apiRequest(`${CATALOGO}/bolsas`);
}

export async function guardarBolsaPuntoVenta(payload, id) {
  return apiRequest(`${CATALOGO}/bolsas${id ? `/${id}` : ""}`, { method: id ? "PUT" : "POST", body: payload });
}

/** Vende, renueva, amplía o corrige el plan de Punto de venta de una empresa. */
export async function cambiarPlanPuntoVentaEmpresa(empresaId, payload) {
  return apiRequest(`/api/v1/admin/empresas/${empresaId}/punto-venta`, { method: "PATCH", body: payload });
}

export async function venderBolsaEmpresa(empresaId, payload) {
  return apiRequest(`/api/v1/admin/empresas/${empresaId}/bolsas`, { method: "POST", body: payload });
}

/** Quién vendió, renovó, amplió, corrigió o suspendió a la empresa, y cuándo. */
export async function listHistorialEmpresa(empresaId) {
  return apiRequest(`/api/v1/admin/empresas/${empresaId}/historial`);
}
