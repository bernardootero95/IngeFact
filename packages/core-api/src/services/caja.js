import { apiRequest } from "../apiClient.js";

const BASE = "/api/v1/tenant/caja";

/** Turno abierto y qué se puede vender hoy. `motivo_sin_factura` y `motivo_sin_venta` explican por qué no. */
export async function getEstadoCaja() {
  return apiRequest(BASE);
}

export async function listTurnos(pagina = 1) {
  return apiRequest(`${BASE}/turnos?pagina=${pagina}`);
}

export async function getTurno(id) {
  return apiRequest(`${BASE}/turnos/${id}`);
}

export async function abrirTurno(base) {
  return apiRequest(`${BASE}/turnos`, { method: "POST", body: { base } });
}

/** `payload`: { id, tipo: entrada | salida, valor, motivo }. El `id` lo genera la pantalla: repetirlo no lo duplica. */
export async function registrarMovimientoCaja(payload) {
  return apiRequest(`${BASE}/movimientos`, { method: "POST", body: payload });
}

/** `payload`: { contado, nota }. */
export async function cerrarTurno(payload) {
  return apiRequest(`${BASE}/cierre`, { method: "POST", body: payload });
}

/** Si el texto es un código o código de barras, ese producto viene primero y con `exacto`. */
export async function buscarProductosCaja(search = "") {
  return apiRequest(`${BASE}/productos?search=${encodeURIComponent(search)}`);
}

/** Cómo están hoy los productos del carrito (los eliminados no vienen). */
export async function consultarProductosVigentes(ids) {
  return apiRequest(`${BASE}/productos/vigentes`, { method: "POST", body: { ids } });
}

/** `precio` con IVA. Cambia el producto en todas partes y queda en el historial. */
export async function actualizarPrecioCaja(productoId, precio) {
  return apiRequest(`${BASE}/productos/${productoId}/precio`, { method: "PUT", body: { precio } });
}

export async function listCambiosPrecio(pagina = 1) {
  return apiRequest(`${BASE}/cambios-precio?pagina=${pagina}`);
}

/** `filtro`: todas | factura | remision | por_enviar | por_corregir. */
export async function listVentas({ filtro = "todas", search, turnoId, pagina = 1 } = {}) {
  const query = new URLSearchParams({ filtro, pagina: String(pagina) });
  if (search) query.set("search", search);
  if (turnoId) query.set("turno_id", turnoId);
  return apiRequest(`${BASE}/ventas?${query}`);
}

export async function getVenta(id) {
  return apiRequest(`${BASE}/ventas/${id}`);
}

/** El `id` lo genera la pantalla: si se repite el envío, devuelve la misma venta. */
export async function crearVenta(payload) {
  return apiRequest(`${BASE}/ventas`, { method: "POST", body: payload });
}

export async function reenviarVenta(id, clienteId = null) {
  return apiRequest(`${BASE}/ventas/${id}/reenviar`, { method: "POST", body: { cliente_id: clienteId } });
}
