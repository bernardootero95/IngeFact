import { calcularLinea, errorCantidad, excluidoProporcional, formatearCantidad } from "@ingefact/utils";

export function validateMotivo(motivoCodigo) {
  if (!motivoCodigo) return "Selecciona un motivo.";
  return "";
}

export function validateLineaCantidad(cantidad, disponible) {
  const error = errorCantidad(cantidad);
  if (error) return error;
  return Number(cantidad) > disponible ? `No puede superar lo disponible (${formatearCantidad(disponible)}).` : "";
}

export function validateLineasCredito(seleccion) {
  const incluidas = seleccion.filter((linea) => linea.incluida);
  if (incluidas.length === 0) return "Selecciona al menos una línea a acreditar.";
  if (incluidas.some((linea) => Boolean(validateLineaCantidad(linea.cantidad, linea.disponible)))) {
    return "Revisa las cantidades: deben ser mayores a 0, con hasta 3 decimales y sin superar lo disponible.";
  }
  return "";
}

export function calcularTotalesNota(seleccion) {
  let subtotal = 0;
  let totalImpuestos = 0;
  for (const linea of seleccion.filter((l) => l.incluida)) {
    const { facturaLinea } = linea;
    const calculo = calcularLinea({
      cantidad: linea.cantidad,
      precio: facturaLinea.precio_unitario,
      tarifa: facturaLinea.tarifa_impuesto,
      valorExcluido: excluidoProporcional(facturaLinea.valor_impuesto_excluido, facturaLinea.cantidad, linea.cantidad),
    });
    subtotal += calculo.subtotal;
    totalImpuestos += calculo.impuesto;
  }
  return { subtotal, totalImpuestos, total: subtotal + totalImpuestos };
}
