// Cuentas y reglas del carrito. Las mismas de apps/api/src/core/calculo_venta.py:
// el servidor las repite y rechaza la venta si el total no coincide.
import { errorCantidad, fechaHoyColombia } from "@ingefact/utils";
import { pesos } from "../inventory/inventario";

export const EFECTIVO = "efectivo";
export const CONSUMIDOR_FINAL = "222222222222";

export const carritoVacio = () => ({ id: crypto.randomUUID(), lineas: [], descuento: { tipo: "$", valor: "" }, cliente: null });

const esNumero = (valor) => String(valor ?? "").trim() !== "" && Number.isFinite(Number(valor));
const masDeDosDecimales = (valor) => Number(Number(valor).toFixed(2)) !== Number(valor);

// --- Cuentas --------------------------------------------------------------------

/** En pesos cerrados. Con enteros: 3 decimales de cantidad por 2 de precio. */
export function valorLinea(cantidad, precio) {
  const valor = (Math.round(Number(cantidad) * 1000) * Math.round(Number(precio) * 100)) / 100000;
  return Number.isFinite(valor) ? Math.round(valor) : 0;
}

/** Un descuento escrito en pesos o en porcentaje, llevado a pesos. */
export function descuentoEnPesos({ tipo, valor }, sobre) {
  const numero = esNumero(valor) ? Number(valor) : 0;
  return Math.round(tipo === "%" ? (sobre * numero) / 100 : numero);
}

export function cuentaLinea(linea) {
  const bruto = valorLinea(linea.cantidad, linea.precio);
  const descuento = descuentoEnPesos(linea.descuento, bruto);
  return { bruto, descuento, total: bruto - descuento };
}

export function cuentaCarrito({ lineas, descuento }) {
  const cuentas = lineas.map(cuentaLinea);
  const subtotal = cuentas.reduce((suma, c) => suma + c.total, 0);
  const general = descuentoEnPesos(descuento, subtotal);
  return {
    subtotal,
    descuento: general,
    total: subtotal - general,
    descuentos: general + cuentas.reduce((suma, c) => suma + c.descuento, 0),
  };
}

// --- Validaciones ---------------------------------------------------------------

export function errorPrecio(valor) {
  if (!esNumero(valor) || Number(valor) <= 0) return "Escribe el precio, mayor a 0.";
  return masDeDosDecimales(valor) ? "El precio admite hasta 2 decimales." : "";
}

export function errorDescuento({ valor }, sobre, pesosDescontados) {
  if (String(valor ?? "").trim() === "") return "";
  if (!esNumero(valor) || Number(valor) < 0) return "Escribe un descuento de 0 o más.";
  return pesosDescontados >= sobre && sobre > 0 ? `Debe ser menor que ${pesos(sobre)}.` : "";
}

export function erroresLinea(linea) {
  const { bruto, descuento } = cuentaLinea(linea);
  return {
    cantidad: errorCantidad(linea.cantidad) || (!errorPrecio(linea.precio) && bruto < 1 ? "La cantidad es muy pequeña para cobrarla." : ""),
    precio: errorPrecio(linea.precio),
    descuento: errorDescuento(linea.descuento, bruto, descuento),
  };
}

export const lineaConError = (linea) => Object.values(erroresLinea(linea)).some(Boolean);

export function errorCarrito(carrito, { bloqueaSinExistencias = false } = {}) {
  if (carrito.lineas.length === 0) return "Agrega al menos un producto.";
  if (carrito.lineas.some(lineaConError)) return "Revisa los productos marcados en rojo.";
  const faltante = bloqueaSinExistencias && carrito.lineas.find((l) => faltanExistencias(l, carrito.lineas));
  if (faltante) return `No hay suficientes existencias de ${faltante.nombre}.`;
  const { subtotal, descuento } = cuentaCarrito(carrito);
  return errorDescuento(carrito.descuento, subtotal, descuento);
}

/** Se compara el precio que queda después del descuento de la línea. */
export function vendeBajoCosto(linea) {
  if (!linea.costo || lineaConError(linea)) return false;
  return cuentaLinea(linea).total < valorLinea(linea.cantidad, linea.costo);
}

export function faltanExistencias(linea, lineas) {
  if (linea.existencia === null || linea.existencia === undefined) return false;
  const pedido = lineas
    .filter((l) => l.producto_id === linea.producto_id)
    .reduce((suma, l) => suma + (Number(l.cantidad) || 0), 0);
  return pedido > linea.existencia;
}

// --- Cambios del carrito --------------------------------------------------------

/** El mismo producto al mismo precio suma a su línea. `ultima` es la que se acaba de tocar, para mostrarla. */
export function agregarProducto(carrito, producto) {
  const repetida = carrito.lineas.find((l) => l.producto_id === producto.id && Number(l.precio) === producto.precio);
  if (repetida) {
    const cantidad = String(Number(((Number(repetida.cantidad) || 0) + 1).toFixed(3)));
    return { ...cambiarLinea(carrito, repetida.clave, { cantidad }), ultima: { clave: repetida.clave } };
  }
  const nueva = {
    clave: crypto.randomUUID(),
    producto_id: producto.id,
    codigo: producto.codigo,
    nombre: producto.nombre,
    catalogo: producto.precio,
    precio: producto.precio > 0 ? String(producto.precio) : "",
    costo: producto.costo,
    existencia: producto.existencia,
    cantidad: "1",
    descuento: { tipo: "$", valor: "" },
  };
  return { ...carrito, lineas: [...carrito.lineas, nueva], ultima: { clave: nueva.clave } };
}

export const cambiarLinea = (carrito, clave, cambios) => ({
  ...carrito,
  lineas: carrito.lineas.map((l) => (l.clave === clave ? { ...l, ...cambios } : l)),
});

export const quitarLinea = (carrito, clave) => ({ ...carrito, lineas: carrito.lineas.filter((l) => l.clave !== clave) });

/** Trae los precios y existencias de hoy. Respeta el precio que el cajero cambió para esta venta. */
export function actualizarConCatalogo(carrito, productos) {
  const porId = new Map(productos.map((p) => [p.id, p]));
  return {
    ...carrito,
    lineas: carrito.lineas
      .filter((l) => porId.has(l.producto_id))
      .map((l) => {
        const p = porId.get(l.producto_id);
        const sinCambiar = Number(l.precio) === l.catalogo;
        return {
          ...l,
          nombre: p.nombre,
          catalogo: p.precio,
          precio: sinCambiar && p.precio > 0 ? String(p.precio) : l.precio,
          costo: p.costo,
          existencia: p.existencia,
        };
      }),
  };
}

// --- Cobro ----------------------------------------------------------------------

/**
 * `pagos`: [{ medio, valor }]. Un solo medio puede ir vacío: paga lo que falta
 * (a crédito, vacío es 0). Devuelve lo que entra por cada medio y el cambio.
 */
export function resolverPagos(pagos, total, aCredito = false) {
  const escrito = pagos.reduce((suma, p) => suma + (esNumero(p.valor) ? Number(p.valor) : 0), 0);
  const vacios = pagos.filter((p) => String(p.valor ?? "").trim() === "");
  const resto = aCredito ? 0 : Math.max(total - escrito, 0);
  const valores = pagos.map((p) => ({
    medio: p.medio,
    valor: String(p.valor ?? "").trim() === "" ? (p === vacios[0] ? resto : 0) : Number(p.valor),
  }));
  const recibido = valores.reduce((suma, p) => suma + (Number.isFinite(p.valor) ? p.valor : 0), 0);
  const efectivo = valores.find((p) => p.medio === EFECTIVO)?.valor ?? 0;
  const cambio = aCredito ? 0 : Math.max(recibido - total, 0);
  let error = "";
  if (pagos.some((p) => String(p.valor ?? "").trim() !== "" && (!esNumero(p.valor) || Number(p.valor) < 0))) {
    error = "Escribe valores de 0 o más.";
  } else if (pagos.some((p) => esNumero(p.valor) && masDeDosDecimales(p.valor))) {
    error = "Los valores admiten hasta 2 decimales.";
  } else if (aCredito) {
    error = recibido >= total ? "Si paga todo ahora, la venta no es a crédito." : "";
  } else if (recibido < total) {
    error = `Faltan ${pesos(total - recibido)}.`;
  } else if (cambio > efectivo) {
    error = "Lo pagado sin efectivo supera el total.";
  }
  return {
    pagos: valores.filter((p) => p.valor > 0),
    recibido,
    cambio,
    debe: aCredito ? Math.max(total - recibido, 0) : 0,
    error,
  };
}

const BILLETES = [2000, 5000, 10000, 20000, 50000, 100000];

/** Con cuánto suele pagar el cliente: el siguiente valor que se arma con cada billete. */
export function sugerirEfectivo(total) {
  const opciones = BILLETES.map((billete) => Math.ceil(total / billete) * billete).filter((valor) => valor > total);
  return [...new Set(opciones)].sort((a, b) => a - b).slice(0, 4);
}

export function errorVencimiento(valor, hoy = fechaHoyColombia()) {
  if (!valor) return "Elige hasta cuándo tiene para pagar.";
  return valor < hoy ? "La fecha no puede ser anterior a hoy." : "";
}

/** Por qué no se le puede vender a crédito; "" si se puede. `credito` es null mientras carga. */
export function motivoSinCreditoCaja({ cliente, tipo, controlCredito, credito, debe }) {
  if (!cliente) return "Elige al cliente para vender a crédito.";
  if (!controlCredito) return tipo === "remision" ? "Para vender a crédito con remisión, activa el control de crédito." : "";
  if (!credito) return "";
  if (!credito.activo) return `${cliente.nombre} no tiene crédito autorizado.`;
  return debe > credito.disponible
    ? `Supera el crédito de ${cliente.nombre}: le quedan ${pesos(credito.disponible)} de ${pesos(credito.cupo)}.`
    : "";
}

export function armarVenta(carrito, { tipo, pagos, aCredito, vencimiento }) {
  const { total, descuento } = cuentaCarrito(carrito);
  return {
    id: carrito.id,
    tipo,
    cliente_id: carrito.cliente?.id ?? null,
    lineas: carrito.lineas.map((l) => ({
      producto_id: l.producto_id,
      cantidad: Number(l.cantidad),
      precio: Number(l.precio) === l.catalogo ? null : Number(l.precio),
      descuento: cuentaLinea(l).descuento,
    })),
    descuento,
    pagos,
    a_credito: aCredito,
    vencimiento: aCredito ? vencimiento || null : null,
    total,
  };
}
