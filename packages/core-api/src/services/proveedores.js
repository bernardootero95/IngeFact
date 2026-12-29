import { apiRequest, apiRequestBlob } from "../apiClient.js";

export async function listProveedores(search) {
  const query = search ? `?search=${encodeURIComponent(search)}` : "";
  return apiRequest(`/api/v1/tenant/proveedores${query}`);
}

export async function getProveedor(id) {
  return apiRequest(`/api/v1/tenant/proveedores/${id}`);
}

export async function createProveedor(payload) {
  return apiRequest("/api/v1/tenant/proveedores", { method: "POST", body: payload });
}

export async function updateProveedor(id, payload) {
  return apiRequest(`/api/v1/tenant/proveedores/${id}`, { method: "PATCH", body: payload });
}

export async function deleteProveedor(id) {
  return apiRequest(`/api/v1/tenant/proveedores/${id}`, { method: "DELETE" });
}

export async function consultarProveedorDian(tipoIdentificacion, numeroIdentificacion) {
  const query = `?tipo_identificacion=${encodeURIComponent(tipoIdentificacion)}&numero_identificacion=${encodeURIComponent(numeroIdentificacion)}`;
  return apiRequest(`/api/v1/tenant/proveedores/consultar-dian${query}`);
}

/** Plantilla .xlsx con los titulos y las listas de la DIAN. */
export async function descargarPlantillaProveedores() {
  return apiRequestBlob("/api/v1/tenant/proveedores/importacion/plantilla");
}

/** `archivo` es { nombre_archivo, contenido_base64 }. Dice que se importaria, sin guardar nada. */
export async function revisarImportacionProveedores(archivo) {
  return apiRequest("/api/v1/tenant/proveedores/importacion/revision", { method: "POST", body: archivo });
}

/** Registra las filas correctas del mismo archivo. */
export async function importarProveedores(archivo) {
  return apiRequest("/api/v1/tenant/proveedores/importacion", { method: "POST", body: archivo });
}
