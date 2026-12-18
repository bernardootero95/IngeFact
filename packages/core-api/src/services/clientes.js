import { apiRequest, apiRequestBlob } from "../apiClient.js";

export async function listClientes(search) {
  const query = search ? `?search=${encodeURIComponent(search)}` : "";
  return apiRequest(`/api/v1/tenant/clientes${query}`);
}

export async function getCliente(id) {
  return apiRequest(`/api/v1/tenant/clientes/${id}`);
}

export async function createCliente(payload) {
  return apiRequest("/api/v1/tenant/clientes", { method: "POST", body: payload });
}

export async function updateCliente(id, payload) {
  return apiRequest(`/api/v1/tenant/clientes/${id}`, { method: "PATCH", body: payload });
}

export async function deleteCliente(id) {
  return apiRequest(`/api/v1/tenant/clientes/${id}`, { method: "DELETE" });
}

export async function consultarClienteDian(tipoIdentificacion, numeroIdentificacion) {
  const query = `?tipo_identificacion=${encodeURIComponent(tipoIdentificacion)}&numero_identificacion=${encodeURIComponent(numeroIdentificacion)}`;
  return apiRequest(`/api/v1/tenant/clientes/consultar-dian${query}`);
}

/** Plantilla .xlsx con los titulos y las listas de la DIAN. */
export async function descargarPlantillaClientes() {
  return apiRequestBlob("/api/v1/tenant/clientes/importacion/plantilla");
}

/** `archivo` es { nombre_archivo, contenido_base64 }. Dice que se importaria, sin guardar nada. */
export async function revisarImportacionClientes(archivo) {
  return apiRequest("/api/v1/tenant/clientes/importacion/revision", { method: "POST", body: archivo });
}

/** Registra las filas correctas del mismo archivo. */
export async function importarClientes(archivo) {
  return apiRequest("/api/v1/tenant/clientes/importacion", { method: "POST", body: archivo });
}
