import { apiRequest } from "../apiClient.js";

export async function listFacturasRecibidas({ proveedorId } = {}) {
  const query = proveedorId ? `?proveedor_id=${encodeURIComponent(proveedorId)}` : "";
  return apiRequest(`/api/v1/tenant/facturas-recibidas${query}`);
}

export async function getFacturaRecibida(id) {
  return apiRequest(`/api/v1/tenant/facturas-recibidas/${id}`);
}

// Resumen de la factura (leido de la DIAN) antes de registrarla.
export async function consultarFacturaRecibida(cufe) {
  return apiRequest(`/api/v1/tenant/facturas-recibidas/consulta?cufe=${encodeURIComponent(cufe)}`);
}

export async function obtenerXmlFacturaRecibida(id) {
  return apiRequest(`/api/v1/tenant/facturas-recibidas/${id}/xml`);
}

export async function crearFacturaRecibida(payload) {
  return apiRequest("/api/v1/tenant/facturas-recibidas", { method: "POST", body: payload });
}

// Carga masiva, paso 1: el Excel de la DIAN en base64; devuelve las facturas
// a credito que se pueden cargar y cuantas filas se omitieron por motivo.
export async function leerReporteDian(payload) {
  return apiRequest("/api/v1/tenant/facturas-recibidas/reporte-dian", { method: "POST", body: payload });
}

// Carga masiva, paso 2: registra un lote de CUFE (maximo 20) y devuelve el
// resultado de cada uno.
export async function cargarLoteFacturasRecibidas(cufes) {
  return apiRequest("/api/v1/tenant/facturas-recibidas/lote", { method: "POST", body: { cufes } });
}

// Evento en bloque, paso 1: cuantas facturas admiten el evento con esos
// criterios y si el cupo de documentos alcanza.
export async function validarEventoMasivo(criterios) {
  return apiRequest("/api/v1/tenant/facturas-recibidas/eventos-masivos/validar", { method: "POST", body: criterios });
}

// Evento en bloque, paso 2: envia una tanda (maximo 20 facturas) y devuelve
// el resultado de cada una. `opciones`: esperaOcupadoMs y onOcupado (apiRequest).
export async function emitirEventoMasivo(payload, opciones = {}) {
  return apiRequest("/api/v1/tenant/facturas-recibidas/eventos-masivos/emitir", {
    ...opciones,
    method: "POST",
    body: payload,
  });
}

export async function eliminarFacturaRecibida(id) {
  return apiRequest(`/api/v1/tenant/facturas-recibidas/${id}`, { method: "DELETE" });
}

// Trae de la DIAN los eventos que la factura ya tiene por fuera de IngeFact.
export async function sincronizarEventosFacturaRecibida(facturaRecibidaId) {
  return apiRequest(`/api/v1/tenant/facturas-recibidas/${facturaRecibidaId}/sincronizar-eventos`, {
    method: "POST",
  });
}

export async function registrarEventoReceptor(facturaRecibidaId, payload) {
  return apiRequest(`/api/v1/tenant/facturas-recibidas/${facturaRecibidaId}/eventos`, {
    method: "POST",
    body: payload,
  });
}
