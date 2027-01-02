import { calcularLinea, precioSinImpuesto } from "@ingefact/utils";

/** Cómo queda el precio escrito: antes de impuestos, el impuesto y lo que paga el cliente. */
export function resumenPrecio({ precio, incluyeIva, tarifa, valorExcluido }) {
  if (!incluyeIva) {
    const { subtotal, impuesto, total } = calcularLinea({ cantidad: 1, precio, tarifa, valorExcluido });
    return { base: subtotal, impuesto, total };
  }
  const total = Number(precio) || 0;
  const base = precioSinImpuesto({ precioVenta: total, tarifa, valorExcluido });
  return { base, impuesto: Number((total - base).toFixed(2)), total };
}

/** El mismo precio, escrito de la otra forma. */
export function precioAlCambiarIva({ base, total }, incluyeIva) {
  const precio = incluyeIva ? total : base;
  return precio > 0 ? String(precio) : "";
}
