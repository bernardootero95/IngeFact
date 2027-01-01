// Logica pura de Compras: cuentas en vivo, validaciones y textos. Los valores
// que quedan guardados los calcula el backend (domain/compra.py).
import { errorCantidad, fechaHoyColombia, formatearCantidad } from "@ingefact/utils";
import { errorCosto, fecha as formatearFecha, pesos } from "../inventory/inventario";

export const ESTADOS = {
  borrador: { label: "Borrador", classes: "bg-amber-50 text-amber-700" },
  confirmada: { label: "Confirmada", classes: "bg-brand-50 text-brand-600" },
  anulada: { label: "Anulada", classes: "bg-neutralCustom-100 text-neutralCustom-600" },
};

const REGIMEN_NO_RESPONSABLE_IVA = "49";
const TRIBUTO_IVA = "01";
export const TARIFAS_IVA = ["0", "5", "19"];

/** Una empresa no responsable de IVA no lo descuenta: hace parte de lo que le cuesta. */
export const ivaEsCosto = (empresa) => empresa?.regimen_fiscal === REGIMEN_NO_RESPONSABLE_IVA;

/** Un día del calendario ("2026-12-01"), sin que la zona horaria lo corra al anterior. */
export const dia = (valor) => formatearFecha(`${valor}T12:00:00-05:00`);

export const numeroDe = (compra) => compra.numero || "Sin número";

// --- Líneas escritas a mano ----------------------------------------------------

export const LINEA_VACIA = { producto_id: "", cantidad: "1", porEmpaque: "1", costo: "", tarifa: "0" };

export const tarifaDe = (producto) =>
  producto?.tributo === TRIBUTO_IVA ? String(Number(producto.tarifa_impuesto)) : "0";

const numero = (valor) => (Number.isFinite(Number(valor)) ? Number(valor) : 0);
const centavos = (valor) => Math.round((valor + Number.EPSILON) * 100) / 100;

export function calcularLinea({ cantidad, porEmpaque, costo, tarifa }, { conIva, ivaEnCosto }) {
  const bruto = centavos(numero(cantidad) * numero(costo));
  const factor = numero(tarifa) / 100;
  const subtotal = conIva ? centavos(bruto / (1 + factor)) : bruto;
  const iva = conIva ? centavos(bruto - subtotal) : centavos(bruto * factor);
  const unidades = Number((numero(cantidad) * numero(porEmpaque)).toFixed(3));
  return {
    subtotal,
    iva,
    unidades,
    precioUnitario: unidades > 0 ? subtotal / unidades : 0,
    costoUnitario: unidades > 0 ? (subtotal + (ivaEnCosto ? iva : 0)) / unidades : 0,
  };
}

export function totalizar(lineas, opciones) {
  const calculadas = lineas.map((linea) => calcularLinea(linea, opciones));
  const subtotal = centavos(calculadas.reduce((suma, l) => suma + l.subtotal, 0));
  const iva = centavos(calculadas.reduce((suma, l) => suma + l.iva, 0));
  return { subtotal, iva, total: centavos(subtotal + iva) };
}

// --- Validaciones ----------------------------------------------------------------

export const errorFecha = (valor) =>
  !valor ? "Escribe la fecha de la factura." : valor > fechaHoyColombia() ? "La fecha no puede ser futura." : "";

export function erroresLinea(linea) {
  return {
    producto_id: linea.producto_id ? "" : "Elige el producto.",
    cantidad: errorCantidad(linea.cantidad),
    porEmpaque: errorCantidad(linea.porEmpaque),
    costo: errorCosto(linea.costo),
  };
}

export const hayErrores = (errores) => Object.values(errores).some(Boolean);

/** Línea de una factura electrónica: falta decir qué producto propio es. */
export function erroresAsignacion({ producto_id, porEmpaque, sinInventario }) {
  if (sinInventario) return { producto_id: "", porEmpaque: "" };
  return {
    producto_id: producto_id ? "" : "Elige qué producto tuyo es.",
    porEmpaque: errorCantidad(porEmpaque),
  };
}

// --- Comparación de precios ------------------------------------------------------

/** Compara lo de hoy con `anterior` (lo que responde precios-anteriores). */
export function comparar(anterior, { precioUnitario, costoUnitario }) {
  if (!anterior || !(precioUnitario > 0)) return null;
  // Lo escrito en el inventario es un costo; lo de otra compra, un precio sin IVA.
  const actual = anterior.origen === "compra" ? precioUnitario : costoUnitario;
  const variacion = anterior.precio > 0 ? Number((((actual - anterior.precio) / anterior.precio) * 100).toFixed(1)) : null;
  return { ...anterior, variacion };
}

const porcentaje = (valor) => `${Math.abs(valor).toLocaleString("es-CO", { maximumFractionDigits: 1 })} %`;

export function textoComparacion(comparacion) {
  const { variacion, origen, precio, proveedor, fecha } = comparacion;
  const antes =
    origen === "compra"
      ? `antes ${pesos(precio)} sin IVA con ${proveedor}, ${dia(fecha)}`
      : `el costo que escribiste en Inventario era ${pesos(precio)}`;
  if (variacion === null) return { cambio: "Antes fue gratis", sentido: "igual", antes };
  if (variacion === 0) return { cambio: "Mismo precio", sentido: "igual", antes };
  return variacion > 0
    ? { cambio: `Subió ${porcentaje(variacion)}`, sentido: "subio", antes }
    : { cambio: `Bajó ${porcentaje(variacion)}`, sentido: "bajo", antes };
}

/** Cuántos productos subieron y bajaron en una compra. */
export function resumenDePrecios(comparaciones) {
  const variaciones = comparaciones.filter(Boolean).map((c) => c.variacion ?? 0);
  return { subieron: variaciones.filter((v) => v > 0).length, bajaron: variaciones.filter((v) => v < 0).length };
}

/** "12 × 24 = 288 unidades", o solo la cantidad si se compró por unidad. */
export function textoUnidades(cantidad, porEmpaque) {
  if (Number(porEmpaque) === 1) return formatearCantidad(cantidad);
  const unidades = Number((Number(cantidad) * Number(porEmpaque)).toFixed(3));
  return `${formatearCantidad(cantidad)} × ${formatearCantidad(porEmpaque)} = ${formatearCantidad(unidades)}`;
}

export const opcionesDeProducto = (productos) =>
  productos.map((p) => ({ code: p.id, value: [p.nombre, p.codigo, p.codigo_barras].filter(Boolean).join(" · ") }));
