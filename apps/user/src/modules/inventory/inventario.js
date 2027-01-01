// Logica pura de Inventario: textos, filtros y validaciones. El backend
// calcula existencias y costos (application/kardex_inventario.py).
import { formatearCantidad } from "@ingefact/utils";

export const FILTROS = [
  { id: "todos", label: "Controlados", cuenta: "productos" },
  { id: "bajas", label: "Por agotarse", cuenta: "bajas" },
  { id: "agotados", label: "Agotados", cuenta: "agotados" },
  { id: "sin_control", label: "Sin control", cuenta: "sin_control" },
];

export const NIVEL = {
  bien: { label: "Disponible", classes: "bg-brand-50 text-brand-600" },
  baja: { label: "Por agotarse", classes: "bg-amber-50 text-amber-700" },
  agotado: { label: "Agotado", classes: "bg-fiscal-danger/10 text-fiscal-danger" },
  sin_control: { label: "Sin control", classes: "bg-neutralCustom-100 text-neutralCustom-600" },
};

export const MOTIVOS = [
  { value: "conteo", label: "Conteo: escribir lo que hay de verdad" },
  { value: "entrada", label: "Entrada de mercancía" },
  { value: "dano", label: "Salida por daño" },
  { value: "perdida", label: "Salida por pérdida" },
  { value: "consumo", label: "Salida por consumo propio" },
  { value: "devolucion_proveedor", label: "Salida por devolución al proveedor" },
];

const formatoPesos = new Intl.NumberFormat("es-CO", {
  style: "currency",
  currency: "COP",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
  trailingZeroDisplay: "stripIfInteger",
});
export const pesos = (valor) => formatoPesos.format(valor);

const formatoFecha = new Intl.DateTimeFormat("es-CO", { dateStyle: "medium", timeZone: "America/Bogota" });
const formatoFechaHora = new Intl.DateTimeFormat("es-CO", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "America/Bogota",
});
export const fecha = (valor) => formatoFecha.format(new Date(valor));
export const fechaHora = (valor) => formatoFechaHora.format(new Date(valor));

const esNumero = (valor) => String(valor).trim() !== "" && Number.isFinite(Number(valor));
const conMasDecimales = (valor, decimales) => Number(Number(valor).toFixed(decimales)) !== Number(valor);

/** Cantidad que puede ser 0: una existencia, un conteo o un mínimo. */
export function errorExistencia(valor, { obligatoria = true, mayorACero = false } = {}) {
  if (String(valor ?? "").trim() === "") return obligatoria ? "Escribe la cantidad." : "";
  if (!esNumero(valor) || Number(valor) < 0) return "La cantidad debe ser un número mayor o igual a 0.";
  if (mayorACero && Number(valor) === 0) return "La cantidad debe ser mayor a 0.";
  return conMasDecimales(valor, 3) ? "La cantidad admite hasta 3 decimales." : "";
}

export function errorCosto(valor, { obligatorio = true } = {}) {
  if (String(valor ?? "").trim() === "") return obligatorio ? "Escribe cuánto te costó cada unidad." : "";
  return !esNumero(valor) || Number(valor) < 0 ? "El costo debe ser un número mayor o igual a 0." : "";
}

/** Cuánto entra (positivo) o sale (negativo) con el ajuste; null si aún no hay una cantidad válida. */
export function diferenciaAjuste(motivo, cantidad, existencia) {
  if (errorExistencia(cantidad)) return null;
  const numero = Number(cantidad);
  const diferencia = motivo === "conteo" ? numero - existencia : motivo === "entrada" ? numero : -numero;
  return Number(diferencia.toFixed(3));
}

/** El costo solo se pregunta si entra mercancía; en un conteo es opcional. */
export const pideCosto = (motivo, diferencia) => motivo === "entrada" || (motivo === "conteo" && diferencia > 0);

export function validarAjuste({ motivo, cantidad, costo }, existencia) {
  const diferencia = diferenciaAjuste(motivo, cantidad, existencia);
  const errores = {
    cantidad: errorExistencia(cantidad, { mayorACero: motivo !== "conteo" }),
    costo: pideCosto(motivo, diferencia) ? errorCosto(costo, { obligatorio: motivo === "entrada" }) : "",
  };
  if (!errores.cantidad && motivo !== "conteo" && diferencia < 0 && -diferencia > existencia) {
    errores.cantidad = `Solo hay ${formatearCantidad(Math.max(existencia, 0))} en existencia.`;
  }
  return errores;
}

export function textoResultadoAjuste(diferencia, existencia) {
  if (diferencia === null) return "";
  if (diferencia === 0) return "El conteo coincide: no hay nada que ajustar.";
  const quedan = formatearCantidad(Number((existencia + diferencia).toFixed(3)));
  return `${diferencia > 0 ? "Entran" : "Salen"} ${formatearCantidad(Math.abs(diferencia))} y quedan ${quedan}.`;
}

export const cantidadConSigno = (cantidad) => `${cantidad > 0 ? "+" : "−"}${formatearCantidad(Math.abs(cantidad))}`;

/** "2 a $ 1.000 y 3 a $ 1.200": de qué costos salió (o volvió) un movimiento. */
export function textoCostos(costos) {
  const porCosto = new Map();
  for (const { cantidad, costo_unitario: costo } of costos) porCosto.set(costo, (porCosto.get(costo) ?? 0) + cantidad);
  const partes = [...porCosto].map(([costo, cantidad]) => `${formatearCantidad(cantidad)} a ${pesos(costo)}`);
  return partes.length > 1 ? `${partes.slice(0, -1).join(", ")} y ${partes.at(-1)}` : (partes[0] ?? "");
}

/** Lo que se puede consultar de la factura que se está armando. */
export function lineasParaConsultar(lineas) {
  return lineas
    .filter((l) => l.producto_id && esNumero(l.cantidad) && Number(l.cantidad) > 0)
    .map((l) => ({ producto_id: l.producto_id, cantidad: Number(l.cantidad) }));
}
