// Cantidad de una línea de venta: hasta 3 decimales (0,125 kg). Mismas reglas
// que apps/api/src/domain/cantidad.py.
export const DECIMALES_CANTIDAD = 3;

/** Mensaje de error de una cantidad escrita, o "" si es válida. */
export function errorCantidad(cantidad) {
  const numero = Number(cantidad);
  if (!cantidad || Number.isNaN(numero) || numero <= 0) return "La cantidad debe ser mayor a 0.";
  if (Number(numero.toFixed(DECIMALES_CANTIDAD)) !== numero)
    return `La cantidad admite hasta ${DECIMALES_CANTIDAD} decimales.`;
  return "";
}

/** 2 → "2"; 0.125 → "0,125"; 1500 → "1.500". */
export function formatearCantidad(cantidad) {
  return Number(cantidad).toLocaleString("es-CO", { maximumFractionDigits: DECIMALES_CANTIDAD, useGrouping: "always" });
}
