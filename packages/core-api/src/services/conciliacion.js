import { apiRequest, apiRequestBlob } from "../apiClient.js";

const BASE = "/api/v1/admin/conciliacion";

/** Documentos emitidos, finanzas y lo facturado por Alegra de los ultimos `meses`. */
export async function getHistoricoConciliacion(meses = 12) {
  return apiRequest(`${BASE}/historico?meses=${encodeURIComponent(meses)}`);
}

/** Detalle de un mes "AAAA-MM": resumen, totales por empresa y cada documento. */
export async function getDetalleConciliacion(mes) {
  return apiRequest(`${BASE}/${encodeURIComponent(mes)}`);
}

/** Guarda lo que dice la factura de Alegra del mes (campos vacios = null). */
export async function guardarConciliacion(mes, datos) {
  return apiRequest(`${BASE}/${encodeURIComponent(mes)}`, { method: "PUT", body: datos });
}

export async function descargarExcelConciliacion(mes) {
  return apiRequestBlob(`${BASE}/${encodeURIComponent(mes)}/excel`);
}
