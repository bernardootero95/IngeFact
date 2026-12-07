import fs from "node:fs";

export const REFERENCIAS = JSON.parse(fs.readFileSync(new URL("../fixtures/referencias.json", import.meta.url), "utf8"));

export const CREADO = "2026-11-02T14:00:00Z";
export const hoy = () => new Date().toISOString().slice(0, 10);
export const ahora = () => new Date().toISOString();
export const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

export function sumarDias(fecha, dias) {
  const d = new Date(`${fecha}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

/** Codigo hexadecimal estable (CUFE/CUDE/CUNE demo) a partir de un texto. */
export function codigoDemo(base, largo = 96) {
  let h = 2166136261;
  let hex = "";
  for (let i = 0; i < largo; i++) {
    h = Math.imul(h ^ base.charCodeAt(i % base.length) ^ i, 16777619) >>> 0;
    hex += (h % 16).toString(16);
  }
  return hex;
}

export const qrDian = (codigo) => `https://catalogo-vpfe.dian.gov.co/document/searchqr?documentkey=${codigo}`;

/** Linea de factura/documento con el mismo calculo del backend (IVA sobre el subtotal). */
export function calcularLinea(id, prod, cantidad, precio = prod.precio) {
  const subtotal = cantidad * precio;
  const impuesto = Math.round((subtotal * prod.tarifa_impuesto) / 100);
  return {
    id,
    producto_id: prod.id,
    codigo: prod.codigo,
    descripcion: prod.nombre,
    unidad_medida: prod.unidad_medida,
    cantidad,
    precio_unitario: precio,
    tributo: prod.tributo,
    tarifa_impuesto: prod.tarifa_impuesto,
    subtotal_linea: subtotal,
    valor_impuesto_excluido: 0,
    base_gravable_iva: subtotal,
    impuesto_linea: impuesto,
    total_linea: subtotal + impuesto,
  };
}

export function totales(lineas) {
  const subtotal = lineas.reduce((s, l) => s + l.subtotal_linea, 0);
  const impuestos = lineas.reduce((s, l) => s + l.impuesto_linea, 0);
  return { subtotal, total_impuestos: impuestos, total: subtotal + impuestos };
}

export const noEncontrado = (que) => ({ status: 404, body: { detail: `${que} no encontrado.` } });
export const sinContenido = () => ({ status: 204, body: undefined });
