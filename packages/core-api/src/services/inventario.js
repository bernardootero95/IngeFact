import { apiRequest, apiRequestBlob } from "../apiClient.js";

const BASE = "/api/v1/tenant/inventario";

/** Existencias (viene con Punto de venta). `filtro`: todos | bajas | agotados | sin_control. */
export async function listInventario({ search, filtro = "todos", pagina = 1 } = {}) {
  const query = new URLSearchParams({ filtro, pagina: String(pagina) });
  if (search) query.set("search", search);
  return apiRequest(`${BASE}?${query}`);
}

export async function getExistencia(productoId) {
  return apiRequest(`${BASE}/${productoId}`);
}

export async function listMovimientosInventario(productoId, pagina = 1) {
  return apiRequest(`${BASE}/${productoId}/movimientos?pagina=${pagina}`);
}

/** `payload`: { cantidad, costo_unitario, minima }. */
export async function iniciarExistencia(productoId, payload) {
  return apiRequest(`${BASE}/${productoId}/inicio`, { method: "POST", body: payload });
}

/** `payload`: { motivo, cantidad, costo_unitario, nota }. En un conteo, `cantidad` es lo que hay. */
export async function ajustarExistencia(productoId, payload) {
  return apiRequest(`${BASE}/${productoId}/ajustes`, { method: "POST", body: payload });
}

export async function cambiarExistenciaMinima(productoId, minima) {
  return apiRequest(`${BASE}/${productoId}/minima`, { method: "PUT", body: { minima } });
}

/** Deja de controlar las existencias; el historial se conserva. */
export async function dejarDeControlarExistencia(productoId) {
  return apiRequest(`${BASE}/${productoId}`, { method: "DELETE" });
}

export async function getConfiguracionInventario() {
  return apiRequest(`${BASE}/configuracion`);
}

export async function guardarConfiguracionInventario(payload) {
  return apiRequest(`${BASE}/configuracion`, { method: "PUT", body: payload });
}

/** `lineas`: [{ producto_id, cantidad }]. Responde lo que no alcanza y si eso impide enviar. */
export async function consultarFaltantesInventario(lineas, facturaId = null) {
  return apiRequest(`${BASE}/faltantes`, { method: "POST", body: { lineas, factura_id: facturaId } });
}

/** Excel con los productos que aún no manejan existencias. */
export async function descargarPlantillaInventario() {
  return apiRequestBlob(`${BASE}/importacion/plantilla`);
}

export async function revisarImportacionInventario(archivo) {
  return apiRequest(`${BASE}/importacion/revision`, { method: "POST", body: archivo });
}

export async function importarInventario(archivo) {
  return apiRequest(`${BASE}/importacion`, { method: "POST", body: archivo });
}
