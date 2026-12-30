import {
  validateCliente,
  validateFecha,
  validateLineas,
  validateNotas,
} from "../../invoices/pages/InvoiceFormPage.validation";

// Mismo tope que valida el backend (MAX_LARGO_CONDICIONES en domain/cotizacion.py).
export const MAX_LARGO_CONDICIONES = 1000;

export function validateValidaHasta(validaHasta, fecha) {
  if (!validaHasta) return "Indica hasta cuándo es válida.";
  if (fecha && validaHasta < fecha) return "No puede ser anterior a la fecha de la cotización.";
  return "";
}

export function validateCondiciones(condiciones) {
  if (condiciones.trim().length > MAX_LARGO_CONDICIONES) {
    return `Las condiciones no pueden superar ${MAX_LARGO_CONDICIONES} caracteres.`;
  }
  return "";
}

/** `datos`: { clienteId, fecha, validaHasta, lineas, condiciones, notas }. */
export function validarCotizacion(datos) {
  return {
    cliente: validateCliente(datos.clienteId),
    fecha: validateFecha(datos.fecha),
    validaHasta: validateValidaHasta(datos.validaHasta, datos.fecha),
    lineas: validateLineas(datos.lineas),
    condiciones: validateCondiciones(datos.condiciones),
    notas: validateNotas(datos.notas),
  };
}
