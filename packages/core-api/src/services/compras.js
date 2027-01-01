import { apiRequest } from "../apiClient.js";

const BASE = "/api/v1/tenant/compras";

/** Compras a proveedores (viene con Punto de venta). `estado`: borrador | confirmada | anulada. */
export async function listCompras({ search, estado, pagina = 1 } = {}) {
  const query = new URLSearchParams({ pagina: String(pagina) });
  if (search) query.set("search", search);
  if (estado) query.set("estado", estado);
  return apiRequest(`${BASE}?${query}`);
}

export async function getCompra(id) {
  return apiRequest(`${BASE}/${id}`);
}

/** `payload`: { proveedor_id, numero, fecha, costos_con_iva, notas, lineas: [{ producto_id, cantidad, unidades_por_empaque, costo, tarifa_iva }] }. */
export async function crearCompra(payload) {
  return apiRequest(BASE, { method: "POST", body: payload });
}

export async function actualizarCompra(id, payload) {
  return apiRequest(`${BASE}/${id}`, { method: "PUT", body: payload });
}

/** Lee la factura del proveedor en la DIAN y la deja en borrador. */
export async function crearCompraPorCufe(cufe) {
  return apiRequest(`${BASE}/por-cufe`, { method: "POST", body: { cufe } });
}

/** En una compra por CUFE, qué producto propio es cada línea: [{ id, producto_id, unidades_por_empaque, sin_inventario }]. */
export async function asignarProductosCompra(id, payload) {
  return apiRequest(`${BASE}/${id}/productos`, { method: "PUT", body: payload });
}

export async function eliminarCompra(id) {
  return apiRequest(`${BASE}/${id}`, { method: "DELETE" });
}

/** Entra la mercancía al inventario. Después ya no se edita: se anula. */
export async function confirmarCompra(id) {
  return apiRequest(`${BASE}/${id}/confirmar`, { method: "POST" });
}

export async function anularCompra(id, motivo) {
  return apiRequest(`${BASE}/${id}/anular`, { method: "POST", body: { motivo } });
}

/** El último precio de cada producto hasta esa fecha, para avisar si subió o bajó. */
export async function consultarPreciosAnteriores(productoIds, fecha) {
  return apiRequest(`${BASE}/precios-anteriores`, { method: "POST", body: { producto_ids: productoIds, fecha } });
}

export async function getPreciosProducto(productoId) {
  return apiRequest(`${BASE}/precios/${productoId}`);
}
