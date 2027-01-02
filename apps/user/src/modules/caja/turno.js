// Validaciones del turno.
import { pesos } from "../inventory/inventario";

const esNumero = (valor) => String(valor ?? "").trim() !== "" && Number.isFinite(Number(valor));

/** Un conteo de efectivo: puede ser 0. */
export function errorEfectivo(valor) {
  if (!esNumero(valor) || Number(valor) < 0) return "Escribe cuánto efectivo hay, 0 o más.";
  return Number(Number(valor).toFixed(2)) !== Number(valor) ? "El valor admite hasta 2 decimales." : "";
}

export function errorMovimiento(tipo, valor, disponible) {
  if (!esNumero(valor) || Number(valor) <= 0) return "Escribe el valor, mayor a 0.";
  if (Number(Number(valor).toFixed(2)) !== Number(valor)) return "El valor admite hasta 2 decimales.";
  return tipo === "salida" && Number(valor) > disponible ? `En la caja hay ${pesos(disponible)} en efectivo.` : "";
}

export const errorMotivo = (texto) => (texto.trim() ? "" : "Escribe el motivo.");
