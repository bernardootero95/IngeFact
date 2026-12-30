import { apiRequest, apiRequestBlob } from "../apiClient.js";

const BASE = "/api/v1/tenant/cotizaciones";

export const listCotizaciones = () => apiRequest(BASE);

/** { maximo, usadas, disponibles }: cotizaciones sin facturar que admite el plan. */
export const getLimiteCotizaciones = () => apiRequest(`${BASE}/limite`);

export const getCotizacion = (id) => apiRequest(`${BASE}/${id}`);

export const crearCotizacion = (payload) => apiRequest(BASE, { method: "POST", body: payload });

export const actualizarCotizacion = (id, payload) => apiRequest(`${BASE}/${id}`, { method: "PUT", body: payload });

export const eliminarCotizacion = (id) => apiRequest(`${BASE}/${id}`, { method: "DELETE" });

export const duplicarCotizacion = (id) => apiRequest(`${BASE}/${id}/duplicar`, { method: "POST" });

/** Le asigna numero: desde ahi se puede descargar, enviar y facturar, pero no editar. */
export const emitirCotizacion = (id) => apiRequest(`${BASE}/${id}/emitir`, { method: "POST" });

/** `estado`: "aceptada" | "rechazada" | "emitida" (deshace la respuesta). */
export const responderCotizacion = (id, estado) =>
  apiRequest(`${BASE}/${id}/respuesta`, { method: "POST", body: { estado } });

/** Crea y devuelve el borrador de la factura con los valores cotizados. */
export const facturarCotizacion = (id) => apiRequest(`${BASE}/${id}/facturar`, { method: "POST" });

export const obtenerPdfCotizacion = (id) => apiRequestBlob(`${BASE}/${id}/cotizacion.pdf`);

/** Sin `correo`, va al correo registrado del cliente. */
export const enviarCotizacionPorCorreo = (id, correo) =>
  apiRequest(`${BASE}/${id}/enviar-correo`, { method: "POST", body: correo ? { correo } : undefined });
